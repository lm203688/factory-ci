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
import * as N from './src/nacmath.js';
import { publishResult, takePending } from './src/aios.js';
import { getTokens } from './src/shell/tokens.js';

const T = getTokens('lite');
const STORE_KEY = 'nacmath:v1';

const AWG_KEYS = ['12', '14', '16', '18'];

function Field({ label, value, onChange, suffix, hint }) {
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
      {hint ? <Text style={styles.footnote}>{hint}</Text> : null}
    </View>
  );
}

function Big({ value, unit, hint, tone }) {
  return (
    <View style={[styles.result, tone === 'warn' ? styles.resultWarn : null]}>
      <Text style={styles.bigNumber}>
        {value}
        <Text style={styles.bigUnit}> {unit}</Text>
      </Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

function Row({ k, v, note }) {
  return (
    <View style={styles.statRow}>
      <Text style={styles.statKey}>{k}</Text>
      <Text style={styles.statVal}>{v}</Text>
      {note ? <Text style={styles.statNote}>{note}</Text> : null}
    </View>
  );
}

function Stepper({ label, value, onChange }) {
  const dec = () => onChange(String(Math.max(0, Number(value || 0) - 1)));
  const inc = () => onChange(String(Number(value || 0) + 1));
  return (
    <View style={styles.stepper}>
      <Text style={styles.stepperLabel}>{label}</Text>
      <View style={styles.stepperRow}>
        <TouchableOpacity onPress={dec} style={styles.stepBtn}>
          <Text style={styles.stepTxt}>-</Text>
        </TouchableOpacity>
        <Text style={styles.stepVal}>{value === '' ? '0' : value}</Text>
        <TouchableOpacity onPress={inc} style={styles.stepBtn}>
          <Text style={styles.stepTxt}>+</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

export default function App() {
  const [tab, setTab] = useState('circuit');

  const [awg, setAwg] = useState('14');
  const [feet, setFeet] = useState('250');
  const [branches, setBranches] = useState('2');
  const [qty, setQty] = useState({ horn: 0, strobe: 4, combo: 8, speaker: 0, relay: 1 });

  const [standbyMa, setStandbyMa] = useState('85');
  const [standbyHours, setStandbyHours] = useState('24');
  const [alarmMa, setAlarmMa] = useState('640');
  const [alarmMinutes, setAlarmMinutes] = useState('5');

  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORE_KEY);
        if (raw) {
          const p = JSON.parse(raw);
          if (p.awg) setAwg(String(p.awg));
          if (p.standbyHours) setStandbyHours(String(p.standbyHours));
        }
      } catch (e) {
        // unreadable store: keep defaults, never block a calculation
      }
      setLoaded(true);
    })();
  }, []);

  useEffect(() => {
    if (!loaded) return;
    AsyncStorage.setItem(STORE_KEY, JSON.stringify({ awg, standbyHours })).catch(() => {});
  }, [awg, standbyHours, loaded]);

  useEffect(() => {
    const pending = takePending();
    if (!pending || !pending.params) return;
    const p = pending.params;
    if (pending.intent === 'CircuitIntent') {
      if (p.feet) setFeet(String(p.feet));
      if (p.awg && AWG_KEYS.indexOf(String(p.awg)) >= 0) setAwg(String(p.awg));
      setTab('circuit');
    }
    if (pending.intent === 'BatteryIntent') {
      if (p.standbyMa) setStandbyMa(String(p.standbyMa));
      if (p.hours) setStandbyHours(String(p.hours));
      setTab('battery');
    }
  }, []);

  const devices = N.DEVICE_LIBRARY.map((d) => ({
    kind: d.kind,
    label: d.label,
    qty: Number(qty[d.kind] || 0),
    mA: d.mA,
    inrushMa: d.inrushMa,
  }));

  let circuit = null;
  let circuitErr = '';
  try {
    circuit = N.nacCircuit({ awg: Number(awg), feet: Number(feet), branches: Number(branches), devices });
  } catch (e) {
    circuitErr = e.message;
  }

  let batt = null;
  let battErr = '';
  try {
    batt = N.battery({
      standbyMa: Number(standbyMa),
      standbyHours: Number(standbyHours),
      alarmMa: Number(alarmMa),
      alarmMinutes: Number(alarmMinutes),
    });
  } catch (e) {
    battErr = e.message;
  }

  useEffect(() => {
    let payload = null;
    if (tab === 'circuit' && circuit) {
      payload = {
        title: 'NAC drop',
        value: `${circuit.dropV.toFixed(2)} V (${circuit.dropPct.toFixed(1)} %)`,
        caption: `${awg} AWG / ${feet} ft / ${branches} branch`,
      };
    } else if (tab === 'battery' && batt) {
      payload = {
        title: 'Battery',
        value: `${batt.recommendedAh} Ah`,
        caption: `${standbyHours} h standby / ${alarmMinutes} min alarm`,
      };
    }
    if (!payload) return undefined;
    const timer = setTimeout(() => publishResult(payload), 800);
    return () => clearTimeout(timer);
  }, [
    tab,
    circuit ? circuit.dropV : -1,
    batt ? batt.recommendedAh : -1,
    awg,
    feet,
    branches,
    standbyHours,
    alarmMinutes,
  ]);

  const tabs = [
    { key: 'circuit', label: 'NAC circuit' },
    { key: 'battery', label: 'Battery' },
    { key: 'library', label: 'Reference' },
  ];

  return (
    <SafeAreaView style={styles.page}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <Text style={styles.title}>NacMath</Text>
        <Text style={styles.sub}>NAC voltage drop and battery standby, from the datasheet numbers</Text>
      </View>

      <View style={styles.tabBar}>
        {tabs.map((t) => (
          <TouchableOpacity
            key={t.key}
            onPress={() => setTab(t.key)}
            style={[styles.tab, tab === t.key ? styles.tabOn : null]}
          >
            <Text style={[styles.tabText, tab === t.key ? styles.tabTextOn : null]}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {tab === 'circuit' ? (
          <View>
            <View style={styles.card}>
              <Text style={styles.label}>Wire size</Text>
              <View style={styles.row}>
                {AWG_KEYS.map((k) => (
                  <TouchableOpacity
                    key={k}
                    onPress={() => setAwg(k)}
                    style={[styles.chip, awg === k ? styles.chipOn : null]}
                  >
                    <Text style={[styles.chipText, awg === k ? styles.chipTextOn : null]}>{k} AWG</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Field
                label="One-way run length"
                value={feet}
                suffix="ft"
                onChange={setFeet}
                hint={`${N.awgInfo(Number(awg)).label}: ${N.awgInfo(Number(awg)).ohmsPer1000ft} ohm per 1000 ft, counted out and back`}
              />
              <Field
                label="Parallel branches"
                value={branches}
                suffix="runs"
                onChange={setBranches}
                hint="Two home runs off the same circuit split the current and halve the drop"
              />
            </View>

            <View style={styles.card}>
              <Text style={styles.label}>Appliances on the circuit</Text>
              {N.DEVICE_LIBRARY.map((d) => (
                <Stepper
                  key={d.kind}
                  label={`${d.label} · ${d.mA} mA`}
                  value={qty[d.kind] === undefined ? '' : String(qty[d.kind])}
                  onChange={(v) => setQty({ ...qty, [d.kind]: Number(v) || 0 })}
                />
              ))}
              <Text style={styles.footnote}>
                These are typical 24 V figures for layout only. The number that goes on the submittal is the one printed
                on the device datasheet or the panel's compatibility list.
              </Text>
            </View>

            {circuit ? (
              <View>
                <Big
                  value={circuit.dropV.toFixed(2)}
                  unit="V drop"
                  tone={circuit.pass ? undefined : 'warn'}
                  hint={`${circuit.dropPct.toFixed(1)} % of the ${N.SYSTEM_VOLTS} V system. Allowed ${circuit.limitV} V. ${circuit.verdict}`}
                />
                <View style={styles.card}>
                  <Row k="Circuit load" v={`${circuit.runMa} mA`} note={`${circuit.amps} A across all appliances`} />
                  <Row k="Loop resistance" v={`${circuit.loopOhms} ohm`} note="2 x ohm/ft x run, before splitting" />
                  <Row
                    k="Drop per branch"
                    v={`${(circuit.dropV / Math.max(1, Number(branches))).toFixed(2)} V`}
                    note={`${branches} parallel run(s)`}
                  />
                  <Row k="Allowed drop" v={`${circuit.limitV} V at 10 %`} note="NFPA 72 style allowance on a 24 V NAC" />
                  <Row k="Inrush on this list" v={`${circuit.inrushMa} mA`} note="Only counted when the datasheet lists it" />
                </View>
              </View>
            ) : (
              <Text style={styles.warn}>{circuitErr || 'Enter the run and the appliance counts.'}</Text>
            )}
          </View>
        ) : null}

        {tab === 'battery' ? (
          <View>
            <View style={styles.card}>
              <Field
                label="Standby load"
                value={standbyMa}
                suffix="mA"
                onChange={setStandbyMa}
                hint="Panel idle current plus any 24 V devices that stay powered"
              />
              <Field label="Standby hours" value={standbyHours} suffix="h" onChange={setStandbyHours} />
              <Text style={styles.label}>Standby window</Text>
              <View style={styles.row}>
                {['24', '60', '72'].map((h) => (
                  <TouchableOpacity
                    key={h}
                    onPress={() => setStandbyHours(h)}
                    style={[styles.chip, standbyHours === h ? styles.chipOn : null]}
                  >
                    <Text style={[styles.chipText, standbyHours === h ? styles.chipTextOn : null]}>{h} h</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <View style={styles.card}>
              <Field
                label="Alarm load"
                value={alarmMa}
                suffix="mA"
                onChange={setAlarmMa}
                hint="Everything that sounds at once: horns, strobes and the panel in alarm"
              />
              <Field label="Alarm minutes" value={alarmMinutes} suffix="min" onChange={setAlarmMinutes} />
              <Text style={styles.label}>Alarm window</Text>
              <View style={styles.row}>
                {['5', '10', '15'].map((m) => (
                  <TouchableOpacity
                    key={m}
                    onPress={() => setAlarmMinutes(m)}
                    style={[styles.chip, alarmMinutes === m ? styles.chipOn : null]}
                  >
                    <Text style={[styles.chipText, alarmMinutes === m ? styles.chipTextOn : null]}>{m} min</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {batt ? (
              <View>
                <Big
                  value={`${batt.recommendedAh}`}
                  unit="Ah battery"
                  tone={batt.recommendedAh === batt.nextStandardAh ? undefined : 'warn'}
                  hint={batt.verdict}
                />
                <View style={styles.card}>
                  <Row k="Standby amp-hours" v={`${batt.standbyAh} Ah`} note="standby mA x hours" />
                  <Row k="Alarm amp-hours" v={`${batt.alarmAh} Ah`} note="alarm mA x minutes / 60" />
                  <Row k="Derated requirement" v={`${batt.requiredAh} Ah`} note="x 1.25 for battery derating" />
                  <Row k="End-of-life margin" v={`${batt.withMarginAh} Ah`} note="x 1.2 so the battery still passes at year 5" />
                  <Row k="Smallest stock size" v={`${batt.nextStandardAh} Ah`} note="From 4 / 7 / 12 / 26 / 40 / 60 Ah" />
                  <Row k="Recommended" v={`${batt.recommendedAh} Ah`} note="The size that still meets the margin" />
                </View>
              </View>
            ) : (
              <Text style={styles.warn}>{battErr || 'Enter the standby and alarm loads.'}</Text>
            )}
          </View>
        ) : null}

        {tab === 'library' ? (
          <View>
            <View style={styles.card}>
              <Text style={styles.label}>Copper drop, ohm per 1000 ft</Text>
              {AWG_KEYS.map((k) => (
                <Row
                  key={k}
                  k={N.awgInfo(Number(k)).label}
                  v={`${N.awgInfo(Number(k)).ohmsPer1000ft} ohm`}
                  note={`${((N.awgInfo(Number(k)).ohmsPer1000ft * 2 / 1000) * 250).toFixed(2)} ohm loop on a 250 ft run`}
                />
              ))}
            </View>
            <View style={styles.card}>
              <Text style={styles.label}>Typical 24 V appliance currents</Text>
              {N.DEVICE_LIBRARY.map((d) => (
                <Row key={d.kind} k={d.label} v={`${d.mA} mA`} note="Editorial default, datasheet wins" />
              ))}
            </View>
            <View style={styles.card}>
              <Text style={styles.label}>Sizing constants</Text>
              <Row k="System voltage" v={`${N.SYSTEM_VOLTS} V`} note="Nominal 24 V NAC" />
              <Row k="Drop allowance" v={`${N.DROP_LIMIT_PCT} %`} note="The appliance minimum operating voltage decides" />
              <Row k="Battery derating" v={`${N.DERATE}x`} note="Applied before sizing" />
              <Row k="Aging margin" v={`${N.AGING}x`} note="End-of-life capacity loss" />
              <Row k="Stock sizes" v={`${N.STANDARD_BATTERY_AH.join(' / ')} Ah`} note="What supply houses actually stock" />
            </View>
          </View>
        ) : null}

        <Text style={styles.disclaimer}>
          Layout math, not a stamped submittal. NFPA 72, the panel listing and the appliance datasheets govern the
          installed system. Confirm the minimum operating voltage of each appliance before you accept a drop figure.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: T.color.bg },
  header: { paddingHorizontal: T.space.page, paddingTop: 8 },
  title: { fontSize: T.type.display, fontWeight: '700', color: T.color.text },
  sub: { fontSize: T.type.label + 1, color: T.color.muted, marginTop: 2 },
  tabBar: { flexDirection: 'row', paddingHorizontal: T.space.page, gap: 8, marginTop: 12 },
  tab: {
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: T.radius.chip,
    borderWidth: 1,
    borderColor: T.color.border,
  },
  tabOn: { backgroundColor: T.color.accent, borderColor: T.color.accent },
  tabText: { color: T.color.muted, fontSize: T.type.body - 3 },
  tabTextOn: { color: '#06110E', fontWeight: '700' },
  body: { padding: T.space.page, paddingBottom: 56, gap: T.space.gap },
  card: {
    backgroundColor: T.color.surface,
    borderColor: T.color.border,
    borderWidth: 1,
    borderRadius: T.radius.card,
    padding: T.space.row,
    gap: 12,
  },
  field: { gap: 6 },
  label: { fontSize: T.type.label, color: T.color.muted, textTransform: 'uppercase', letterSpacing: 0.7 },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: {
    flex: 1,
    backgroundColor: '#181F26',
    borderColor: T.color.border,
    borderWidth: 1,
    borderRadius: T.radius.button,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: T.type.body + 1,
    color: T.color.text,
  },
  suffix: { fontSize: T.type.label + 1, color: T.color.muted, minWidth: 44 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingVertical: 9,
    paddingHorizontal: 13,
    borderRadius: T.radius.chip,
    borderWidth: 1,
    borderColor: T.color.border,
    backgroundColor: '#181F26',
  },
  chipOn: { backgroundColor: T.color.accent, borderColor: T.color.accent },
  chipText: { fontSize: T.type.label + 1, color: T.color.text },
  chipTextOn: { color: '#06110E', fontWeight: '700' },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderColor: T.color.border,
    borderWidth: 1,
    borderRadius: T.radius.button,
    backgroundColor: '#181F26',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  stepperLabel: { fontSize: T.type.label + 1, color: T.color.text, flex: 1 },
  stepperRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepBtn: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: T.color.border,
  },
  stepTxt: { color: T.color.text, fontSize: T.type.body, fontWeight: '700' },
  stepVal: { color: T.color.text, fontFamily: T.type.mono, fontSize: T.type.body + 1, minWidth: 26, textAlign: 'center' },
  result: {
    backgroundColor: '#0F1A18',
    borderColor: T.color.accent,
    borderWidth: 1,
    borderRadius: T.radius.card,
    padding: T.space.row + 6,
    gap: 6,
  },
  resultWarn: { borderColor: T.color.warn },
  bigNumber: { fontSize: T.type.display, fontWeight: '700', color: T.color.text, fontFamily: T.type.mono },
  bigUnit: { fontSize: T.type.title, color: T.color.accent },
  hint: { fontSize: T.type.label + 1, color: T.color.muted, lineHeight: 19 },
  statRow: { gap: 3 },
  statKey: { fontSize: T.type.label, color: T.color.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  statVal: { fontSize: T.type.body + 2, color: T.color.text, fontWeight: '600', fontFamily: T.type.mono },
  statNote: { fontSize: T.type.label, color: T.color.muted, lineHeight: 16 },
  footnote: { fontSize: T.type.label, color: T.color.muted, lineHeight: 18 },
  warn: { color: T.color.warn, fontSize: T.type.label + 1, lineHeight: 18 },
  disclaimer: { fontSize: T.type.label, color: T.color.muted, lineHeight: 18, marginTop: 10 },
});
