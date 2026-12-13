import React, { useEffect, useState } from 'react';
import {
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import S from './src/solar.js';
import { publishResult, takePending } from './src/aios.js';
import { getTokens } from './src/shell/tokens.js';
import { syncSpotlight } from './src/spotlight';

const T = getTokens('lite');
const STORE_KEY = 'solarsizer:v1';

const PRESETS = [
  { name: 'LED light', w: 10, h: 5 },
  { name: 'Fridge (12 V)', w: 60, h: 8, duty: 0.66 },
  { name: 'Laptop', w: 45, h: 4 },
  { name: 'Ceiling fan', w: 35, h: 6 },
  { name: 'Water pump', w: 300, h: 0.5 },
  { name: 'Starlink', w: 50, h: 24 },
  { name: 'Chest freezer', w: 90, h: 8, duty: 0.4 },
];

function Field({ label, value, onChange, suffix }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          value={value}
          onChangeText={onChange}
          keyboardType="decimal-pad"
          placeholder="0"
          placeholderTextColor={T.color.muted}
        />
        {suffix ? <Text style={styles.suffix}>{suffix}</Text> : null}
      </View>
    </View>
  );
}

function Result({ big, unit, hint }) {
  return (
    <View style={styles.result}>
      <Text style={styles.bigNumber}>
        {big}
        <Text style={styles.bigUnit}> {unit}</Text>
      </Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

export default function App() {
  const [tab, setTab] = useState('loads');

  const [loads, setLoads] = useState([
    { name: 'Fridge (12 V)', w: '60', qty: '1', h: '8', duty: 0.66 },
    { name: 'LED light', w: '10', qty: '4', h: '5', duty: 1 },
  ]);

  const [psh, setPsh] = useState('3.5');
  const [autonomy, setAutonomy] = useState('2');
  const [volts, setVolts] = useState('24');
  const [dod, setDod] = useState(0.5);

  const [sites, setSites] = useState([]);
  const [siteName, setSiteName] = useState('');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORE_KEY);
        if (raw) {
          const p = JSON.parse(raw);
          if (Array.isArray(p.loads) && p.loads.length) setLoads(p.loads);
          if (p.psh) setPsh(p.psh);
          if (p.autonomy) setAutonomy(p.autonomy);
          if (p.volts) setVolts(p.volts);
          if (p.dod) setDod(p.dod);
          if (Array.isArray(p.sites)) setSites(p.sites);
        }
      } catch (e) {
        // 读不到就用默认值，不阻塞计算
      }
      setLoaded(true);
    })();
  }, []);

  const numericLoads = loads.map((l) => ({
    name: l.name,
    w: Number(l.w),
    qty: Number(l.qty),
    h: Number(l.h),
    duty: l.duty === undefined ? 1 : Number(l.duty),
  }));

  const result = S.sizeSystem({ loads: numericLoads, psh: Number(psh), autonomy: Number(autonomy), volts: Number(volts), dod });

  // 保存后的落盘 + Spotlight 索引
  useEffect(() => {
    if (!loaded) return;
    const payload = { loads, psh, autonomy, volts, dod, sites };
    AsyncStorage.setItem(STORE_KEY, JSON.stringify(payload)).catch(() => {});
    syncSpotlight({ sites, dailyWh: result.dailyWh, arrayWatts: result.arrayWatts });
  }, [loads, psh, autonomy, volts, dod, sites, loaded]);

  // Siri / 快捷指令带进来的参数：只消费一次
  useEffect(() => {
    const pending = takePending();
    if (!pending || !pending.params) return;
    const p = pending.params;
    if (pending.intent === 'SizeArrayIntent') {
      if (p.dailyWh) setLoads([{ name: 'Daily load', w: String(p.dailyWh), qty: '1', h: '1', duty: 1 }]);
      if (p.psh) setPsh(String(p.psh));
      setTab('system');
    }
    if (pending.intent === 'BatteryBankIntent') {
      if (p.dailyWh) setLoads([{ name: 'Daily load', w: String(p.dailyWh), qty: '1', h: '1', duty: 1 }]);
      if (p.autonomyDays) setAutonomy(String(p.autonomyDays));
      setTab('system');
    }
    if (pending.intent === 'ControllerIntent') {
      if (p.arrayWatts) setLoads([{ name: 'Array', w: String(p.arrayWatts), qty: '1', h: '1', duty: 1 }]);
      if (p.volts) setVolts(String(p.volts));
      setTab('system');
    }
  }, []);

  // 当前主结果写进小组件（防抖 800ms）
  useEffect(() => {
    if (result.dailyWh <= 0) return undefined;
    const payload = {
      title: 'Off-grid size',
      value: `${result.arrayWatts} W`,
      caption: `${result.dailyWh} Wh/day · ${result.batteryKwh} kWh · ${result.controllerAmps} A`,
    };
    const timer = setTimeout(() => publishResult(payload), 800);
    return () => clearTimeout(timer);
  }, [result.arrayWatts, result.dailyWh, result.batteryKwh, result.controllerAmps]);

  function updateLoad(i, patch) {
    setLoads((prev) => prev.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  }

  function addPreset(p) {
    setLoads((prev) => [
      ...prev,
      { name: p.name, w: String(p.w), qty: '1', h: String(p.h), duty: p.duty === undefined ? 1 : p.duty },
    ]);
  }

  function removeLoad(i) {
    setLoads((prev) => prev.filter((_, idx) => idx !== i));
  }

  function saveSite() {
    const name = siteName.trim() || `Site ${sites.length + 1}`;
    const entry = {
      id: `${Date.now()}`,
      name,
      dailyWh: result.dailyWh,
      arrayWatts: result.arrayWatts,
      batteryKwh: result.batteryKwh,
      batteryAh: result.batteryAh,
      controllerAmps: result.controllerAmps,
      inverterWatts: result.inverterWatts,
    };
    setSites((prev) => [entry, ...prev].slice(0, 12));
    setSiteName('');
    setTab('sites');
  }

  function removeSite(id) {
    setSites((prev) => prev.filter((s) => s.id !== id));
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <Text style={styles.title}>SolarSizer</Text>
        <Text style={styles.sub}>Off-grid array, battery and controller sizing</Text>
      </View>

      <View style={styles.tabs}>
        {[
          ['loads', 'Loads'],
          ['system', 'System'],
          ['sites', 'Sites'],
        ].map(([key, label]) => (
          <TouchableOpacity key={key} onPress={() => setTab(key)} style={[styles.tab, tab === key && styles.tabOn]}>
            <Text style={[styles.tabText, tab === key && styles.tabTextOn]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        {tab === 'loads' && (
          <>
            {loads.map((l, i) => (
              <View key={`${l.name}-${i}`} style={styles.card}>
                <View style={styles.cardHead}>
                  <Text style={styles.cardTitle}>{l.name || 'Load'}</Text>
                  <TouchableOpacity onPress={() => removeLoad(i)}>
                    <Text style={styles.remove}>Remove</Text>
                  </TouchableOpacity>
                </View>
                <View style={styles.row}>
                  <Field label="Watts" value={l.w} onChange={(v) => updateLoad(i, { w: v })} suffix="W" />
                  <Field label="Qty" value={l.qty} onChange={(v) => updateLoad(i, { qty: v })} />
                  <Field label="Hours/day" value={l.h} onChange={(v) => updateLoad(i, { h: v })} suffix="h" />
                </View>
                <Text style={styles.small}>
                  {S.deviceWh({ w: Number(l.w), qty: Number(l.qty), h: Number(l.h), duty: l.duty === undefined ? 1 : Number(l.duty) }).toFixed(0)} Wh/day
                  {l.duty !== undefined && l.duty < 1 ? ` · duty ${Math.round(l.duty * 100)}%` : ''}
                </Text>
              </View>
            ))}

            <Text style={styles.section}>Add from presets</Text>
            <View style={styles.chips}>
              {PRESETS.map((p) => (
                <TouchableOpacity key={p.name} onPress={() => addPreset(p)} style={styles.chip}>
                  <Text style={styles.chipText}>{p.name}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <TouchableOpacity
              onPress={() => setLoads((prev) => [...prev, { name: 'New load', w: '0', qty: '1', h: '0', duty: 1 }])}
              style={styles.ghostBtn}
            >
              <Text style={styles.ghostText}>+ Blank load</Text>
            </TouchableOpacity>

            <Result big={result.dailyWh} unit="Wh/day" hint={`${result.peakWatts} W if everything runs at once`} />
          </>
        )}

        {tab === 'system' && (
          <>
            <View style={styles.row}>
              <Field label="Worst-month sun" value={psh} onChange={setPsh} suffix="h" />
              <Field label="Autonomy" value={autonomy} onChange={setAutonomy} suffix="d" />
            </View>
            <View style={styles.row}>
              <Field label="System voltage" value={volts} onChange={setVolts} suffix="V" />
              <View style={styles.field}>
                <Text style={styles.label}>Battery chemistry</Text>
                <View style={styles.segment}>
                  {[
                    [0.5, 'Lead 50%'],
                    [0.8, 'LiFePO4 80%'],
                  ].map(([v, label]) => (
                    <TouchableOpacity key={label} onPress={() => setDod(v)} style={[styles.seg, dod === v && styles.segOn]}>
                      <Text style={[styles.segText, dod === v && styles.segTextOn]}>{label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            </View>

            <View style={styles.grid}>
              <View style={styles.cell}>
                <Text style={styles.cellLabel}>Array</Text>
                <Text style={styles.cellValue}>{result.arrayWatts} W</Text>
              </View>
              <View style={styles.cell}>
                <Text style={styles.cellLabel}>Battery</Text>
                <Text style={styles.cellValue}>{result.batteryAh} Ah</Text>
              </View>
              <View style={styles.cell}>
                <Text style={styles.cellLabel}>Bank</Text>
                <Text style={styles.cellValue}>{result.batteryKwh} kWh</Text>
              </View>
              <View style={styles.cell}>
                <Text style={styles.cellLabel}>Controller</Text>
                <Text style={styles.cellValue}>{result.controllerAmps} A</Text>
              </View>
              <View style={styles.cell}>
                <Text style={styles.cellLabel}>Inverter</Text>
                <Text style={styles.cellValue}>{result.inverterWatts} W</Text>
              </View>
              <View style={styles.cell}>
                <Text style={styles.cellLabel}>Runtime</Text>
                <Text style={styles.cellValue}>{result.autonomyDays} d</Text>
              </View>
            </View>

            {result.notes.map((n) => (
              <Text key={n} style={styles.note}>• {n}</Text>
            ))}

            <View style={styles.saveBox}>
              <TextInput
                style={styles.nameInput}
                value={siteName}
                onChangeText={setSiteName}
                placeholder="Name this site (e.g. Cabin 24 V)"
                placeholderTextColor={T.color.muted}
              />
              <TouchableOpacity onPress={saveSite} style={styles.saveBtn}>
                <Text style={styles.saveText}>Save</Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.disclaimer}>
              Estimate only. Not a stamped electrical design — check local code, conductor ampacity and surge loads before buying.
            </Text>
          </>
        )}

        {tab === 'sites' && (
          <>
            {sites.length === 0 ? (
              <Text style={styles.empty}>No saved sites yet. Size a system, then save it from the System tab.</Text>
            ) : (
              sites.map((s) => (
                <View key={s.id} style={styles.card}>
                  <View style={styles.cardHead}>
                    <Text style={styles.cardTitle}>{s.name}</Text>
                    <TouchableOpacity onPress={() => removeSite(s.id)}>
                      <Text style={styles.remove}>Remove</Text>
                    </TouchableOpacity>
                  </View>
                  <Text style={styles.small}>
                    {s.arrayWatts} W array · {s.batteryKwh} kWh ({s.batteryAh} Ah) · {s.controllerAmps} A controller · {s.inverterWatts} W inverter
                  </Text>
                  <Text style={styles.small}>{s.dailyWh} Wh/day</Text>
                </View>
              ))
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: T.color.bg },
  header: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12 },
  title: { color: T.color.text, fontSize: 30, fontWeight: '700', letterSpacing: 0.4 },
  sub: { color: T.color.muted, fontSize: 13, marginTop: 4 },
  tabs: { flexDirection: 'row', paddingHorizontal: 16, gap: 8, paddingBottom: 8 },
  tab: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, backgroundColor: T.color.surface },
  tabOn: { backgroundColor: T.color.accent },
  tabText: { color: T.color.muted, fontSize: 13, fontWeight: '600' },
  tabTextOn: { color: '#0B0F14' },
  body: { padding: 16, paddingBottom: 40 },
  card: { backgroundColor: T.color.surface, borderRadius: 14, padding: 14, marginBottom: 12 },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  cardTitle: { color: T.color.text, fontSize: 15, fontWeight: '600' },
  remove: { color: T.color.danger, fontSize: 12 },
  row: { flexDirection: 'row', gap: 10 },
  field: { flex: 1 },
  label: { color: T.color.muted, fontSize: 11, marginBottom: 4, textTransform: 'uppercase', letterSpacing: 0.6 },
  inputRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: T.color.surface, borderRadius: 10, paddingHorizontal: 10 },
  input: { flex: 1, color: T.color.text, fontSize: 17, paddingVertical: 8 },
  suffix: { color: T.color.muted, fontSize: 12 },
  small: { color: T.color.muted, fontSize: 12, marginTop: 6 },
  section: { color: T.color.muted, fontSize: 12, marginTop: 6, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: T.color.surface, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 12 },
  chipText: { color: T.color.text, fontSize: 12 },
  ghostBtn: { marginTop: 12, paddingVertical: 10, alignItems: 'center', borderRadius: 12, borderWidth: 1, borderColor: T.color.border },
  ghostText: { color: T.color.muted, fontSize: 13 },
  result: { marginTop: 18, backgroundColor: T.color.surface, borderRadius: 16, padding: 18, alignItems: 'center' },
  bigNumber: { color: T.color.text, fontSize: 34, fontWeight: '700' },
  bigUnit: { fontSize: 16, color: T.color.muted, fontWeight: '500' },
  hint: { color: T.color.muted, fontSize: 12, marginTop: 6, textAlign: 'center' },
  segment: { flexDirection: 'row', gap: 6 },
  seg: { flex: 1, paddingVertical: 9, borderRadius: 9, backgroundColor: T.color.surface, alignItems: 'center' },
  segOn: { backgroundColor: T.color.accent },
  segText: { color: T.color.muted, fontSize: 11 },
  segTextOn: { color: '#0B0F14', fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 },
  cell: { width: '47%', backgroundColor: T.color.surface, borderRadius: 12, padding: 12 },
  cellLabel: { color: T.color.muted, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6 },
  cellValue: { color: T.color.text, fontSize: 21, fontWeight: '700', marginTop: 4 },
  note: { color: T.color.warn, fontSize: 12, marginTop: 10, lineHeight: 18 },
  saveBox: { flexDirection: 'row', gap: 8, marginTop: 18 },
  nameInput: { flex: 1, backgroundColor: T.color.surface, borderRadius: 10, color: T.color.text, paddingHorizontal: 12, paddingVertical: 10 },
  saveBtn: { backgroundColor: T.color.accent, borderRadius: 10, paddingHorizontal: 18, justifyContent: 'center' },
  saveText: { color: '#0B0F14', fontWeight: '700' },
  disclaimer: { color: T.color.muted, fontSize: 11, lineHeight: 17, marginTop: 16 },
  empty: { color: T.color.muted, fontSize: 13, lineHeight: 20 },
});
