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
import N from './src/necload.js';
import { publishResult, takePending } from './src/aios.js';
import { getTokens } from './src/shell/tokens.js';
import { syncSpotlight } from './src/spotlight';

const T = getTokens('dense');
const STORE_KEY = 'necload:v1';
const SERVICE_CHOICES = [100, 125, 150, 200, 225];

// 铭牌伏安取常见住宅档位；用户可改，预置只是省打字
const APPLIANCE_PRESETS = [
  { name: 'Range', va: 8000 },
  { name: 'Cooktop', va: 6000 },
  { name: 'Wall oven', va: 5000 },
  { name: 'Dryer', va: 5500 },
  { name: 'Water heater', va: 4500 },
  { name: 'Dishwasher', va: 1500 },
  { name: 'Microwave', va: 1500 },
  { name: 'EV charger 40 A', va: 9600 },
];

const HVAC_CHOICES = [
  ['ac', 'A/C'],
  ['heatpump', 'Heat pump'],
  ['electricHeat', 'Electric heat'],
  ['none', 'None'],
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

export default function App() {
  const [tab, setTab] = useState('dwelling');

  const [area, setArea] = useState('2000');
  const [circuits, setCircuits] = useState('2');
  const [laundry, setLaundry] = useState(true);

  const [hvacType, setHvacType] = useState('ac');
  const [acVa, setAcVa] = useState('5000');
  const [compressorVa, setCompressorVa] = useState('4800');
  const [auxVa, setAuxVa] = useState('10000');
  const [heatVa, setHeatVa] = useState('15000');
  const [units, setUnits] = useState('1');

  const [appliances, setAppliances] = useState([
    { name: 'Range', va: '8000' },
    { name: 'Dryer', va: '5500' },
    { name: 'Water heater', va: '4500' },
  ]);

  const [existing, setExisting] = useState(200);
  const [dwellings, setDwellings] = useState([]);
  const [dwellingName, setDwellingName] = useState('');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORE_KEY);
        if (raw) {
          const p = JSON.parse(raw);
          if (p.area) setArea(p.area);
          if (p.circuits) setCircuits(p.circuits);
          if (typeof p.laundry === 'boolean') setLaundry(p.laundry);
          if (p.hvacType) setHvacType(p.hvacType);
          if (p.acVa) setAcVa(p.acVa);
          if (p.compressorVa) setCompressorVa(p.compressorVa);
          if (p.auxVa) setAuxVa(p.auxVa);
          if (p.heatVa) setHeatVa(p.heatVa);
          if (p.units) setUnits(p.units);
          if (Array.isArray(p.appliances) && p.appliances.length) setAppliances(p.appliances);
          if (p.existing) setExisting(Number(p.existing));
          if (Array.isArray(p.dwellings)) setDwellings(p.dwellings);
        }
      } catch (e) {
        // 读不到就用默认值，不阻塞计算
      }
      setLoaded(true);
    })();
  }, []);

  // 只把用户当前选择的那套设备交给内核：A/C 档就不该把默认的热泵数字算进去
  const hvac =
    hvacType === 'ac'
      ? { type: 'ac', acVa }
      : hvacType === 'heatpump'
      ? { type: 'heatpump', compressorVa, auxVa }
      : hvacType === 'electricHeat'
      ? { type: 'electricHeat', heatVa, units }
      : { type: 'none' };

  let result = null;
  let calcError = null;
  try {
    result = N.sizeService({
      areaSqFt: area,
      smallApplianceCircuits: circuits,
      laundryCircuit: laundry,
      appliances: appliances.map((a) => ({ name: a.name, va: a.va })),
      hvac,
    });
  } catch (e) {
    calcError = e.message;
  }

  // 落盘 + 小组件 + Spotlight 索引
  useEffect(() => {
    if (!loaded) return;
    const payload = { area, circuits, laundry, hvacType, acVa, compressorVa, auxVa, heatVa, units, appliances, existing, dwellings };
    AsyncStorage.setItem(STORE_KEY, JSON.stringify(payload)).catch(() => {});
    if (result) {
      publishResult({ title: 'Service size', value: `${result.recommendedService || '—'} A`, caption: `${result.amps} A calculated · ${result.totalVa} VA` });
      syncSpotlight({ dwellings, serviceAmps: result.recommendedService, totalVa: result.totalVa });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [area, circuits, laundry, hvacType, acVa, compressorVa, auxVa, heatVa, units, appliances, existing, dwellings, loaded]);

  // Siri / 快捷指令带进来的参数：只消费一次
  useEffect(() => {
    const pending = takePending();
    if (!pending) return;
    const p = pending.params || pending;
    if (p.areaSqFt) setArea(String(p.areaSqFt));
    if (p.smallApplianceCircuits) setCircuits(String(p.smallApplianceCircuits));
    if (p.hvacVa) {
      setHvacType('ac');
      setAcVa(String(p.hvacVa));
    }
    if (p.serviceAmps) setExisting(Number(p.serviceAmps));
    setTab('result');
  }, []);

  function updateAppliance(i, patch) {
    setAppliances((prev) => prev.map((a, idx) => (idx === i ? { ...a, ...patch } : a)));
  }
  function removeAppliance(i) {
    setAppliances((prev) => prev.filter((_, idx) => idx !== i));
  }
  function addPreset(p) {
    setAppliances((prev) => [...prev, { name: p.name, va: String(p.va) }]);
  }

  function saveDwelling() {
    if (!result) return;
    const name = dwellingName.trim() || `Dwelling ${dwellings.length + 1}`;
    const entry = {
      id: `d${Date.now()}`,
      name,
      areaSqFt: result.areaSqFt,
      hvacType,
      recommendedService: result.recommendedService,
      amps: result.amps,
      totalVa: result.totalVa,
      generalVa: result.generalVa,
      applianceVa: result.applianceVa,
      hvacVa: result.hvacVa,
    };
    setDwellings((prev) => [entry, ...prev].slice(0, 12));
    setDwellingName('');
    setTab('saved');
  }
  function removeDwelling(id) {
    setDwellings((prev) => prev.filter((d) => d.id !== id));
  }

  const spare = result ? N.spareCapacity(result, existing) : null;

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <Text style={styles.title}>NECLoad</Text>
        <Text style={styles.sub}>220.82 dwelling load and service sizing</Text>
      </View>

      <View style={styles.tabs}>
        {[
          ['dwelling', 'Dwelling'],
          ['appliances', 'Appliances'],
          ['result', 'Result'],
          ['saved', 'Saved'],
        ].map(([key, label]) => (
          <TouchableOpacity key={key} onPress={() => setTab(key)} style={[styles.tab, tab === key && styles.tabOn]}>
            <Text style={[styles.tabText, tab === key && styles.tabTextOn]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        {tab === 'dwelling' && (
          <>
            <View style={styles.row}>
              <Field label="Floor area" value={area} onChange={setArea} suffix="ft²" />
              <Field label="Small-appliance circuits" value={circuits} onChange={setCircuits} />
            </View>

            <View style={styles.card}>
              <View style={styles.cardHead}>
                <Text style={styles.cardTitle}>Laundry circuit</Text>
                <TouchableOpacity onPress={() => setLaundry((v) => !v)} style={[styles.pill, laundry && styles.pillOn]}>
                  <Text style={[styles.pillText, laundry && styles.pillTextOn]}>{laundry ? 'Included 1500 VA' : 'Not present'}</Text>
                </TouchableOpacity>
              </View>
            </View>

            <Text style={styles.section}>Heating / cooling</Text>
            <View style={styles.chips}>
              {HVAC_CHOICES.map(([key, label]) => (
                <TouchableOpacity
                  key={key}
                  onPress={() => setHvacType(key)}
                  style={[styles.chip, hvacType === key && styles.chipOn]}
                >
                  <Text style={[styles.chipText, hvacType === key && styles.chipTextOn]}>{label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {hvacType === 'ac' && (
              <View style={[styles.row, styles.hvacRow]}>
                <Field label="A/C nameplate" value={acVa} onChange={setAcVa} suffix="VA" />
              </View>
            )}
            {hvacType === 'heatpump' && (
              <>
                <View style={[styles.row, styles.hvacRow]}>
                  <Field label="Compressor" value={compressorVa} onChange={setCompressorVa} suffix="VA" />
                  <Field label="Aux / strip heat" value={auxVa} onChange={setAuxVa} suffix="VA" />
                </View>
                <Text style={styles.small}>Heat pump: compressor at 100%, aux heat at 65% — the largest of the four 220.82(C) options wins.</Text>
              </>
            )}
            {hvacType === 'electricHeat' && (
              <View style={[styles.row, styles.hvacRow]}>
                <Field label="Heat nameplate" value={heatVa} onChange={setHeatVa} suffix="VA" />
                <Field label="Units" value={units} onChange={setUnits} />
              </View>
            )}
            {hvacType === 'none' && (
              <Text style={styles.small}>No heating or A/C entered — the service will be sized without it, which is rarely the right answer.</Text>
            )}

            {result ? (
              <View style={styles.preview}>
                <Text style={styles.previewLabel}>Service size</Text>
                <Text style={styles.previewValue}>
                  {result.recommendedService || '>400'}
                  <Text style={styles.previewUnit}> A</Text>
                </Text>
                <Text style={styles.previewHint}>
                  {result.amps} A calculated · {result.totalVa} VA · {result.headroomPct}% headroom
                </Text>
              </View>
            ) : (
              <Text style={styles.warnBox}>{calcError}</Text>
            )}
          </>
        )}

        {tab === 'appliances' && (
          <>
            {appliances.map((a, i) => (
              <View key={`${a.name}-${i}`} style={styles.card}>
                <View style={styles.cardHead}>
                  <Text style={styles.cardTitle}>{a.name || 'Appliance'}</Text>
                  <TouchableOpacity onPress={() => removeAppliance(i)}>
                    <Text style={styles.remove}>Remove</Text>
                  </TouchableOpacity>
                </View>
                <View style={styles.row}>
                  <Field label="Name" value={a.name} onChange={(v) => updateAppliance(i, { name: v })} />
                  <Field label="Nameplate" value={a.va} onChange={(v) => updateAppliance(i, { va: v })} suffix="VA" />
                </View>
              </View>
            ))}

            <Text style={styles.section}>Add from presets</Text>
            <View style={styles.chips}>
              {APPLIANCE_PRESETS.map((p) => (
                <TouchableOpacity key={p.name} onPress={() => addPreset(p)} style={styles.chip}>
                  <Text style={styles.chipText}>{p.name}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <TouchableOpacity
              onPress={() => setAppliances((prev) => [...prev, { name: 'New appliance', va: '0' }])}
              style={styles.ghostBtn}
            >
              <Text style={styles.ghostText}>+ Blank appliance</Text>
            </TouchableOpacity>

            <View style={styles.preview}>
              <Text style={styles.previewLabel}>Fastened-in-place load</Text>
              <Text style={styles.previewValue}>
                {(result ? result.applianceVa : 0).toLocaleString()}
                <Text style={styles.previewUnit}> VA</Text>
              </Text>
              <Text style={styles.previewHint}>Nameplate at 100%, per 220.82(B).</Text>
            </View>
          </>
        )}

        {tab === 'result' && (
          <>
            {!result ? (
              <Text style={styles.warnBox}>{calcError}</Text>
            ) : (
              <>
                <View style={styles.hero}>
                  <Text style={styles.heroLabel}>Recommended service</Text>
                  <Text style={styles.heroValue}>
                    {result.recommendedService || '—'}
                    <Text style={styles.heroUnit}> A</Text>
                  </Text>
                  <Text style={styles.heroHint}>
                    {result.amps} A calculated · {result.totalVa} VA · {result.headroomPct === null ? 'over 400 A' : `${result.headroomPct}% headroom`}
                  </Text>
                </View>

                <View style={styles.grid}>
                  <View style={styles.cell}>
                    <Text style={styles.cellLabel}>General</Text>
                    <Text style={styles.cellValue}>{result.generalVa} VA</Text>
                  </View>
                  <View style={styles.cell}>
                    <Text style={styles.cellLabel}>After 35%</Text>
                    <Text style={styles.cellValue}>{result.generalDemand} VA</Text>
                  </View>
                  <View style={styles.cell}>
                    <Text style={styles.cellLabel}>Appliances</Text>
                    <Text style={styles.cellValue}>{result.applianceVa} VA</Text>
                  </View>
                  <View style={styles.cell}>
                    <Text style={styles.cellLabel}>Heating / A/C</Text>
                    <Text style={styles.cellValue}>{result.hvacVa} VA</Text>
                  </View>
                </View>

                <Text style={styles.section}>Breakdown</Text>
                {result.breakdown.map((b) => (
                  <View key={b.key} style={styles.line}>
                    <Text style={styles.lineLabel}>{b.label}</Text>
                    <Text style={styles.lineValue}>{b.demandVa === null ? `${b.va} VA` : `${b.demandVa} VA`}</Text>
                  </View>
                ))}

                {result.warnings.map((w) => (
                  <Text key={w} style={styles.note}>• {w}</Text>
                ))}

                <Text style={styles.section}>Spare capacity on an existing service</Text>
                <View style={styles.chips}>
                  {SERVICE_CHOICES.map((amp) => (
                    <TouchableOpacity
                      key={amp}
                      onPress={() => setExisting(amp)}
                      style={[styles.chip, existing === amp && styles.chipOn]}
                    >
                      <Text style={[styles.chipText, existing === amp && styles.chipTextOn]}>{amp} A</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <View style={[styles.spareBox, spare.overloaded && styles.spareBoxBad]}>
                  <Text style={styles.spareValue}>
                    {spare.overloaded ? 'Over capacity' : `${spare.spareAmps} A spare`}
                  </Text>
                  <Text style={styles.spareHint}>
                    {spare.serviceAmps} A = {spare.capacityVa.toLocaleString()} VA · used {spare.usedVa.toLocaleString()} VA · spare {spare.spareVa.toLocaleString()} VA
                  </Text>
                </View>

                <View style={styles.saveBox}>
                  <TextInput
                    style={styles.nameInput}
                    value={dwellingName}
                    onChangeText={setDwellingName}
                    placeholder="Name this dwelling (e.g. Remodel 1998 ranch)"
                    placeholderTextColor={T.color.muted}
                  />
                  <TouchableOpacity onPress={saveDwelling} style={styles.saveBtn}>
                    <Text style={styles.saveText}>Save</Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.disclaimer}>
                  Estimate only, following the NEC 220.82 optional method for a single dwelling at 120/240 V. Not a stamped electrical design — local amendments, the AHJ, conductor ampacity and surge loads govern. Independent tool; not affiliated with, endorsed by, or sponsored by NFPA.
                </Text>
              </>
            )}
          </>
        )}

        {tab === 'saved' && (
          <>
            {dwellings.length === 0 ? (
              <Text style={styles.empty}>No saved dwellings yet. Run a calculation, then save it from the Result tab.</Text>
            ) : (
              dwellings.map((d) => (
                <View key={d.id} style={styles.card}>
                  <View style={styles.cardHead}>
                    <Text style={styles.cardTitle}>{d.name}</Text>
                    <TouchableOpacity onPress={() => removeDwelling(d.id)}>
                      <Text style={styles.remove}>Remove</Text>
                    </TouchableOpacity>
                  </View>
                  <Text style={styles.small}>
                    {d.recommendedService} A service · {d.amps} A load · {Number(d.totalVa).toLocaleString()} VA
                  </Text>
                  <Text style={styles.small}>
                    {d.areaSqFt} ft² · general {Number(d.generalVa).toLocaleString()} VA · appliances {Number(d.applianceVa).toLocaleString()} VA · HVAC {Number(d.hvacVa).toLocaleString()} VA
                  </Text>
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
  header: { paddingHorizontal: T.space.page, paddingTop: 8, paddingBottom: 12 },
  title: { color: T.color.text, fontSize: 28, fontWeight: '700', letterSpacing: 0.3 },
  sub: { color: T.color.muted, fontSize: 12, marginTop: 4 },
  tabs: { flexDirection: 'row', paddingHorizontal: T.space.page, gap: 6, paddingBottom: 8 },
  tab: { paddingVertical: 7, paddingHorizontal: 12, borderRadius: T.radius.chip, backgroundColor: T.color.surface, borderWidth: 1, borderColor: T.color.border },
  tabOn: { backgroundColor: T.color.accent, borderColor: T.color.accent },
  tabText: { color: T.color.muted, fontSize: 12, fontWeight: '600' },
  tabTextOn: { color: '#0B0F14' },
  body: { padding: T.space.page, paddingBottom: 40 },
  card: { backgroundColor: T.color.surface, borderRadius: T.radius.card, borderWidth: 1, borderColor: T.color.border, padding: T.space.row, marginBottom: T.space.gap },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  cardTitle: { color: T.color.text, fontSize: 14, fontWeight: '600' },
  remove: { color: T.color.danger, fontSize: 12 },
  row: { flexDirection: 'row', gap: T.space.gap },
  hvacRow: { marginTop: 10 },
  field: { flex: 1 },
  label: { color: T.color.muted, fontSize: 10, marginBottom: 4, textTransform: 'uppercase', letterSpacing: 0.6 },
  inputRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: T.color.surface, borderRadius: 8, borderWidth: 1, borderColor: T.color.border, paddingHorizontal: 10 },
  input: { flex: 1, color: T.color.text, fontSize: 16, paddingVertical: 7 },
  suffix: { color: T.color.muted, fontSize: 11 },
  small: { color: T.color.muted, fontSize: 11, marginTop: 6, lineHeight: 17 },
  section: { color: T.color.muted, fontSize: 11, marginTop: 14, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { backgroundColor: T.color.surface, borderRadius: T.radius.chip, borderWidth: 1, borderColor: T.color.border, paddingVertical: 7, paddingHorizontal: 11 },
  chipOn: { backgroundColor: T.color.accent, borderColor: T.color.accent },
  chipText: { color: T.color.text, fontSize: 11 },
  chipTextOn: { color: '#0B0F14', fontWeight: '700' },
  pill: { backgroundColor: T.color.surface, borderRadius: T.radius.chip, borderWidth: 1, borderColor: T.color.border, paddingVertical: 6, paddingHorizontal: 10 },
  pillOn: { borderColor: T.color.ok },
  pillText: { color: T.color.muted, fontSize: 11 },
  pillTextOn: { color: T.color.ok },
  ghostBtn: { marginTop: 12, paddingVertical: 10, alignItems: 'center', borderRadius: 10, borderWidth: 1, borderColor: T.color.border },
  ghostText: { color: T.color.muted, fontSize: 12 },
  preview: { marginTop: 18, backgroundColor: T.color.surface, borderRadius: T.radius.card, borderWidth: 1, borderColor: T.color.border, padding: 16, alignItems: 'center' },
  previewLabel: { color: T.color.muted, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.8 },
  previewValue: { color: T.color.text, fontSize: 30, fontWeight: '700', marginTop: 4 },
  previewUnit: { fontSize: 14, color: T.color.muted, fontWeight: '500' },
  previewHint: { color: T.color.muted, fontSize: 11, marginTop: 6, textAlign: 'center' },
  hero: { backgroundColor: T.color.surface, borderRadius: T.radius.card, borderWidth: 1, borderColor: T.color.border, padding: 18, alignItems: 'center' },
  heroLabel: { color: T.color.muted, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.9 },
  heroValue: { color: T.color.text, fontSize: 42, fontWeight: '700', marginTop: 2 },
  heroUnit: { fontSize: 16, color: T.color.muted, fontWeight: '500' },
  heroHint: { color: T.color.muted, fontSize: 11, marginTop: 4, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  cell: { width: '48%', backgroundColor: T.color.surface, borderRadius: 10, borderWidth: 1, borderColor: T.color.border, padding: 10 },
  cellLabel: { color: T.color.muted, fontSize: 10, textTransform: 'uppercase', letterSpacing: 0.6 },
  cellValue: { color: T.color.text, fontSize: 16, fontWeight: '700', marginTop: 3 },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: 10, paddingVertical: 5, borderBottomWidth: 1, borderBottomColor: T.color.border },
  lineLabel: { flex: 1, color: T.color.muted, fontSize: 11, lineHeight: 16 },
  lineValue: { color: T.color.text, fontSize: 12, fontWeight: '600' },
  note: { color: T.color.warn, fontSize: 11, marginTop: 8, lineHeight: 17 },
  spareBox: { marginTop: 10, backgroundColor: T.color.surface, borderRadius: 10, borderWidth: 1, borderColor: T.color.ok, padding: 12 },
  spareBoxBad: { borderColor: T.color.danger },
  spareValue: { color: T.color.text, fontSize: 18, fontWeight: '700' },
  spareHint: { color: T.color.muted, fontSize: 11, marginTop: 4, lineHeight: 16 },
  saveBox: { flexDirection: 'row', gap: 8, marginTop: 18 },
  nameInput: { flex: 1, backgroundColor: T.color.surface, borderRadius: 8, borderWidth: 1, borderColor: T.color.border, color: T.color.text, paddingHorizontal: 12, paddingVertical: 9, fontSize: 13 },
  saveBtn: { backgroundColor: T.color.accent, borderRadius: 8, paddingHorizontal: 16, justifyContent: 'center' },
  saveText: { color: '#0B0F14', fontWeight: '700', fontSize: 13 },
  disclaimer: { color: T.color.muted, fontSize: 10, lineHeight: 16, marginTop: 16 },
  empty: { color: T.color.muted, fontSize: 12, lineHeight: 19 },
  warnBox: { color: T.color.danger, fontSize: 12, marginTop: 12, lineHeight: 18 },
});
