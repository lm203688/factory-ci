import React, { useEffect, useMemo, useState } from 'react';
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
import { DeviceMotion } from 'expo-sensors';
import * as K from './src/arcinput.js';
import { getTokens } from './src/shell/tokens.js';
import { publishResult, takePending, setSpotlightJson } from './src/aios.js';

const T = getTokens('dense');
const STORE_KEY = 'arcinput:v1';
const RUNS_KEY = 'arcinput:runs:v1';
const MAX_RUNS = 8;

const PROCESSES = [
  { id: 'smaw', name: 'SMAW', note: 'Stick' },
  { id: 'gmaw', name: 'GMAW', note: 'MIG' },
  { id: 'fcaw', name: 'FCAW', note: 'Flux-core' },
  { id: 'saw', name: 'SAW', note: 'Sub-arc' },
  { id: 'gtaw', name: 'GTAW', note: 'TIG' },
];

const DENSITIES = [
  { id: 'steel', label: 'Steel', value: K.DENSITY.steel },
  { id: 'stainless', label: 'Stainless', value: K.DENSITY.stainless },
  { id: 'aluminum', label: 'Aluminum', value: K.DENSITY.aluminum },
  { id: 'titanium', label: 'Titanium', value: K.DENSITY.titanium },
  { id: 'nickel', label: 'Nickel', value: K.DENSITY.nickel },
];

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
}

function fmt(v, digits = 3) {
  if (!Number.isFinite(v)) return '—';
  return v.toFixed(digits);
}

function Field({ label, value, onChange, suffix, placeholder, hint }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          value={value}
          onChangeText={onChange}
          keyboardType="decimal-pad"
          placeholder={placeholder || '0'}
          placeholderTextColor={T.color.muted}
        />
        {suffix ? <Text style={styles.suffix}>{suffix}</Text> : null}
      </View>
      {hint ? <Text style={styles.footnote}>{hint}</Text> : null}
    </View>
  );
}

function Chip({ label, active, onPress }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      style={[styles.chip, active ? styles.chipActive : null]}
    >
      <Text style={[styles.chipText, active ? styles.chipTextActive : null]}>{label}</Text>
    </TouchableOpacity>
  );
}

function StatRow({ k, v, note }) {
  return (
    <View style={styles.statRow}>
      <Text style={styles.statKey}>{k}</Text>
      <Text style={styles.statVal}>{v}</Text>
      {note ? <Text style={styles.statNote}>{note}</Text> : null}
    </View>
  );
}

function Section({ title, children }) {
  return (
    <View style={styles.card}>
      {title ? <Text style={styles.sectionTitle}>{title}</Text> : null}
      {children}
    </View>
  );
}

// 首屏专有图形：焊缝截面 + 热影响区。板厚由输入推导，热输入越高 HAZ 带越宽。
function WeldGraphic({ heatInput, plateMm }) {
  const widthPct = Math.min(64, 12 + Math.max(0, heatInput || 0) * 26);
  return (
    <View style={styles.graphWrap}>
      <View style={styles.plateTop} />
      <View style={styles.plateBottom} />
      <View style={[styles.haz, { width: `${widthPct}%` }]} />
      <View style={styles.bead} />
      <Text style={styles.graphCaption}>
        {Number.isFinite(heatInput) ? `HAZ band tracks ${fmt(heatInput, 2)} kJ/mm` : 'HAZ band tracks heat input'}
      </Text>
    </View>
  );
}

function LimitBar({ limit }) {
  if (!limit) return null;
  const pct = Math.max(0, Math.min(1, limit.ratio));
  const tone =
    limit.status === 'over' ? T.color.danger : limit.status === 'near' ? T.color.warn : T.color.ok;
  return (
    <View style={styles.barWrap}>
      <View style={styles.barTrack}>
        <View style={[styles.barFill, { width: `${pct * 100}%`, backgroundColor: tone }]} />
      </View>
      <Text style={[styles.barLabel, { color: tone }]}>
        {limit.status === 'over'
          ? `${fmt(Math.abs(limit.headroom), 2)} over limit`
          : `${fmt(limit.headroom, 2)} kJ/mm headroom`}
      </Text>
    </View>
  );
}

export default function App() {
  const [tab, setTab] = useState('heat');

  const [process, setProcess] = useState('smaw');
  const [volts, setVolts] = useState('25');
  const [amps, setAmps] = useState('200');
  const [speed, setSpeed] = useState('200');
  const [speedUnit, setSpeedUnit] = useState('mm');
  const [plate, setPlate] = useState('10');

  const [showFiller, setShowFiller] = useState(false);
  const [wire, setWire] = useState('1.2');
  const [wfs, setWfs] = useState('5');
  const [density, setDensity] = useState('steel');
  const [price, setPrice] = useState('8');
  const [labor, setLabor] = useState('60');
  const [operatorFactor, setOperatorFactor] = useState('0.25');

  const [maxHeat, setMaxHeat] = useState('1.5');
  const [ce, setCe] = useState('0.42');
  const [interpassMin, setInterpassMin] = useState('100');
  const [interpassMax, setInterpassMax] = useState('150');
  const [measured, setMeasured] = useState('120');

  const [loaded, setLoaded] = useState(false);
  const [tilt, setTilt] = useState(null);
  const [tiltLive, setTiltLive] = useState(false);
  const [runs, setRuns] = useState([]);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORE_KEY);
        if (raw) {
          const p = JSON.parse(raw);
          if (p.process) setProcess(p.process);
          if (p.maxHeat) setMaxHeat(String(p.maxHeat));
          if (p.ce) setCe(String(p.ce));
          if (p.density) setDensity(p.density);
        }
        const rawRuns = await AsyncStorage.getItem(RUNS_KEY);
        if (rawRuns) {
          const list = JSON.parse(rawRuns);
          if (Array.isArray(list)) setRuns(list);
        }
      } catch (e) {
        // unreadable store: keep defaults; never block a calculation
      }
      // Siri / Shortcuts entry: params are applied once, then cleared by takePending
      try {
        const pending = await takePending();
        const p = pending && pending.params ? pending.params : null;
        if (p) {
          if (p.voltage) setVolts(String(p.voltage));
          if (p.current) setAmps(String(p.current));
          if (p.travelSpeed) setSpeed(String(p.travelSpeed));
          if (p.process && PROCESSES.some((x) => x.id === String(p.process).toLowerCase())) {
            setProcess(String(p.process).toLowerCase());
          }
          if (p.targetHeatInput) setMaxHeat(String(p.targetHeatInput));
          if (p.limit) setMaxHeat(String(p.limit));
          setTab('heat');
        }
      } catch (e) {
        // no native bridge (e.g. Expo Go): the app still works
      }
      setLoaded(true);
    })();
  }, []);

  const saveRun = () => {
    const data = computed.data;
    if (!data) return;
    const run = {
      id: String(Date.now()),
      ts: Date.now(),
      process,
      voltage: num(volts),
      current: num(amps),
      speedMmMin: num(speedMmMin),
      heatInput: data.heatInputKJmm,
    };
    const next = [run, ...runs].slice(0, MAX_RUNS);
    setRuns(next);
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
    AsyncStorage.setItem(RUNS_KEY, JSON.stringify(next)).catch(() => {});
    (async () => {
      try {
        await setSpotlightJson(
          next.map((r) => ({
            kind: 'heatinputrun',
            id: r.id,
            summary: `${r.process.toUpperCase()} ${fmt(r.voltage, 1)} V / ${fmt(r.current, 0)} A → ${fmt(r.heatInput, 3)} kJ/mm`,
          }))
        );
      } catch (e) {
        // spotlight bridge missing: history is still local
      }
    })();
  };

  const loadRun = (r) => {
    setProcess(r.process);
    setVolts(String(r.voltage));
    setAmps(String(r.current));
    setSpeed(r.speedMmMin < 1 ? String(r.speedMmMin) : String(Math.round(r.speedMmMin)));
    setSpeedUnit('mm');
    setTab('heat');
  };

  useEffect(() => {
    if (!loaded) return;
    AsyncStorage.setItem(
      STORE_KEY,
      JSON.stringify({ process, maxHeat, ce, density, tab })
    ).catch(() => {});
  }, [process, maxHeat, ce, density, tab, loaded]);

  useEffect(() => {
    let sub = null;
    if (tiltLive) {
      DeviceMotion.setUpdateInterval(200);
      sub = DeviceMotion.addListener((m) => {
        const rot = m && m.rotation;
        if (rot && Number.isFinite(rot.beta)) setTilt((rot.beta * 180) / Math.PI);
      });
    } else {
      setTilt(null);
    }
    return () => {
      if (sub) sub.remove();
    };
  }, [tiltLive]);

  const speedMmMin = useMemo(
    () => (speedUnit === 'ipm' ? num(speed) * 25.4 : num(speed)),
    [speed, speedUnit]
  );

  const computed = useMemo(() => {
    const input = {
      process,
      voltage: num(volts),
      current: num(amps),
      travelSpeed: speedMmMin,
    };
    const ceVal = num(ce);
    if (Number.isFinite(ceVal) && ceVal >= 0) input.ce = ceVal;
    if (num(maxHeat) > 0) input.maxHeatInput = num(maxHeat);
    if (showFiller) {
      input.wireDiameter = num(wire);
      input.wfs = num(wfs);
      input.density = DENSITIES.find((d) => d.id === density).value;
      if (num(price) >= 0) input.fillerPricePerKg = num(price);
      if (num(labor) >= 0) input.laborPerHour = num(labor);
      const of = num(operatorFactor);
      if (of > 0 && of <= 1) input.operatorFactor = of;
    }
    try {
      return { data: K.evaluate(input), error: null };
    } catch (e) {
      return { data: null, error: e.message };
    }
  }, [process, volts, amps, speedMmMin, maxHeat, ce, showFiller, wire, wfs, density, price, labor, operatorFactor]);

  const interpass = useMemo(() => {
    try {
      return K.interpassCheck(num(measured), num(interpassMin), num(interpassMax));
    } catch (e) {
      return null;
    }
  }, [measured, interpassMin, interpassMax]);

  const d = computed.data;

  // Widget surface: the latest calculated value, nothing else
  useEffect(() => {
    if (!loaded || !d) return;
    const v = d.heatInputKJmm;
    if (!Number.isFinite(v)) return;
    (async () => {
      try {
        await publishResult({
          title: `${process.toUpperCase()} heat input`,
          value: `${fmt(v, 3)} kJ/mm`,
        });
      } catch (e) {
        // widget bridge missing: silent
      }
    })();
  }, [loaded, d, process]);

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <Text style={styles.title}>ArcInput</Text>
        <Text style={styles.sub}>Heat input, limit headroom, filler per meter</Text>
      </View>

      <View style={styles.tabs}>
        {[
          ['heat', 'Heat input'],
          ['wps', 'WPS limit'],
          ['angle', 'Torch angle'],
        ].map(([id, label]) => (
          <Chip key={id} label={label} active={tab === id} onPress={() => setTab(id)} />
        ))}
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollBody}>
        {tab === 'heat' ? (
          <>
            <Section title="Process">
              <View style={styles.chipRow}>
                {PROCESSES.map((p) => (
                  <Chip key={p.id} label={`${p.name} · ${p.note}`} active={process === p.id} onPress={() => setProcess(p.id)} />
                ))}
              </View>
              <Text style={styles.footnote}>
                Efficiency {(K.defaultEfficiency(process) * 100).toFixed(1)}% — typical mid-range for {process.toUpperCase()} (SMAW 75–85%, GMAW/FCAW 80–90%, SAW 90–100%, GTAW 60–75%). Override in your WPS if it differs.
              </Text>
            </Section>

            <Section title="Arc">
              <View style={styles.twoCol}>
                <Field label="Voltage" value={volts} onChange={setVolts} suffix="V" />
                <Field label="Current" value={amps} onChange={setAmps} suffix="A" />
              </View>
              <View style={styles.twoCol}>
                <Field
                  label="Travel speed"
                  value={speed}
                  onChange={setSpeed}
                  suffix={speedUnit === 'ipm' ? 'ipm' : 'mm/min'}
                />
                <View style={styles.field}>
                  <Text style={styles.label}>Speed unit</Text>
                  <View style={styles.chipRow}>
                    <Chip label="mm/min" active={speedUnit === 'mm'} onPress={() => setSpeedUnit('mm')} />
                    <Chip label="ipm" active={speedUnit === 'ipm'} onPress={() => setSpeedUnit('ipm')} />
                  </View>
                </View>
              </View>
              <Field label="Plate thickness (graphic only)" value={plate} onChange={setPlate} suffix="mm" hint="Used for the cross-section drawing, not for the calculation." />
            </Section>

            <Section title="Result">
              <WeldGraphic heatInput={d ? d.heatInputKJmm : NaN} plateMm={num(plate)} />
              {computed.error ? (
                <Text style={styles.error}>{computed.error}</Text>
              ) : (
                <>
                  <Text style={styles.bigNumber}>
                    {fmt(d.heatInputKJmm, 3)}
                    <Text style={styles.bigUnit}> kJ/mm</Text>
                  </Text>
                  <Text style={styles.hint}>
                    arc energy {fmt(d.arcEnergyKJmm, 3)} kJ/mm × η {d.eta.toFixed(2)}
                  </Text>
                  <LimitBar limit={d.limit} />
                  <View style={styles.statBlock}>
                    <StatRow k="kJ/in" v={fmt(d.heatInputKJin, 3)} />
                    <StatRow k="kJ/cm" v={fmt(d.heatInputKJcm, 3)} />
                    <StatRow k="J/mm" v={fmt(d.heatInputJmm, 1)} />
                    <StatRow k="Travel speed" v={`${fmt(num(speed), 1)} ${speedUnit === 'ipm' ? 'ipm' : 'mm/min'}`} note={`= ${fmt(d.travelIpm, 2)} ipm`} />
                  </View>
                </>
              )}
            </Section>

            <View style={styles.saveRow}>
              <TouchableOpacity style={styles.saveBtn} onPress={saveRun}>
                <Text style={styles.saveText}>{saved ? 'Saved' : 'Save this run'}</Text>
              </TouchableOpacity>
              {runs.length ? (
                <Text style={styles.footnote}>{runs.length} saved</Text>
              ) : (
                <Text style={styles.footnote}>Keeps the last {MAX_RUNS}</Text>
              )}
            </View>

            {runs.length ? (
              <Section title="Recent runs">
                {runs.map((r) => (
                  <TouchableOpacity key={r.id} style={styles.runRow} onPress={() => loadRun(r)}>
                    <Text style={styles.runMain}>
                      {r.process.toUpperCase()} {fmt(r.voltage, 1)} V / {fmt(r.current, 0)} A
                    </Text>
                    <Text style={styles.runVal}>{fmt(r.heatInput, 3)} kJ/mm</Text>
                  </TouchableOpacity>
                ))}
                <Text style={styles.footnote}>
                  Tap a run to load its inputs. Saved runs are indexed for Spotlight so they show up in Search.
                </Text>
              </Section>
            ) : null}

            <TouchableOpacity style={styles.linkBtn} onPress={() => setShowFiller((v) => !v)}>
              <Text style={styles.linkText}>{showFiller ? 'Hide filler & cost' : 'Filler & cost (wire, deposition, per meter)'}</Text>
            </TouchableOpacity>

            {showFiller ? (
              <Section title="Filler">
                <View style={styles.twoCol}>
                  <Field label="Wire diameter" value={wire} onChange={setWire} suffix="mm" />
                  <Field label="Wire feed speed" value={wfs} onChange={setWfs} suffix="m/min" />
                </View>
                <View style={styles.chipRow}>
                  {DENSITIES.map((x) => (
                    <Chip key={x.id} label={x.label} active={density === x.id} onPress={() => setDensity(x.id)} />
                  ))}
                </View>
                <View style={styles.twoCol}>
                  <Field label="Filler price" value={price} onChange={setPrice} suffix="$/kg" />
                  <Field label="Labor rate" value={labor} onChange={setLabor} suffix="$/h" />
                </View>
                <Field
                  label="Operator factor"
                  value={operatorFactor}
                  onChange={setOperatorFactor}
                  suffix="0–1"
                  hint="Arc time ÷ operator factor = paid time. 0.25 means 5 min arc is 20 min on the clock."
                />
                {d && Number.isFinite(d.depositionKgH) ? (
                  <View style={styles.statBlock}>
                    <StatRow k="Deposition" v={`${fmt(d.depositionKgH, 2)} kg/h`} />
                    <StatRow k="Filler per meter" v={`${fmt(d.fillerPerMeterKg, 3)} kg/m`} />
                    <StatRow k="Arc time" v={`${fmt(d.arcTimePerMeterMin, 1)} min/m`} note={`paid ${fmt(d.arcTimePerMeterMin / Math.max(0.01, num(operatorFactor)), 1)} min/m`} />
                    <StatRow k="Cost per meter" v={`$${fmt(d.costPerMeter, 2)}`} />
                  </View>
                ) : null}
              </Section>
            ) : null}

            {d && d.preheat ? (
              <Section title="Carbon equivalent & preheat">
                <StatRow k="CE (IIW)" v={fmt(num(ce), 3)} />
                <StatRow k="Preheat band" v={d.preheat.band === 'none' ? 'normally none (≥ 5 °C)' : `${d.preheat.minC}–${d.preheat.maxC} °C`} />
                <Text style={styles.footnote}>{d.preheat.note}</Text>
              </Section>
            ) : null}

            <Text style={styles.disclaimer}>
              Numbers only. Heat input and limits must follow your WPS and the applicable code; this app does not perform or replace procedure qualification. Efficiency factors are typical published ranges and can be overridden.
            </Text>
          </>
        ) : null}

        {tab === 'wps' ? (
          <>
            <Section title="Limit from the WPS">
              <Field
                label="Maximum heat input"
                value={maxHeat}
                onChange={setMaxHeat}
                suffix="kJ/mm"
                hint="Leave 0 to hide the limit bar. The bar turns amber at 90% and red when over."
              />
              <View style={styles.chipRow}>
                {['1.0', '1.5', '2.0', '2.5'].map((v) => (
                  <Chip key={v} label={`${v} kJ/mm`} active={maxHeat === v} onPress={() => setMaxHeat(v)} />
                ))}
              </View>
              {d && d.limit ? <Text style={styles.hint}>Current run: {fmt(d.heatInputKJmm, 3)} kJ/mm → {d.limit.status} ({fmt(d.limit.ratio * 100, 0)}% of limit)</Text> : null}
            </Section>

            <Section title="Interpass check">
              <View style={styles.twoCol}>
                <Field label="WPS min" value={interpassMin} onChange={setInterpassMin} suffix="°C" />
                <Field label="WPS max" value={interpassMax} onChange={setInterpassMax} suffix="°C" />
              </View>
              <Field label="Measured interpass" value={measured} onChange={setMeasured} suffix="°C" />
              {interpass ? (
                <Text
                  style={[
                    styles.hint,
                    { color: interpass.status === 'in' ? T.color.ok : interpass.status === 'above' ? T.color.danger : T.color.warn },
                  ]}
                >
                  {interpass.status === 'in'
                    ? 'In range — keep the next pass inside the window.'
                    : interpass.status === 'below'
                    ? `${fmt(Math.abs(interpass.delta), 0)} °C below minimum — let it cool less / reheat before the next pass.`
                    : `${fmt(interpass.delta, 0)} °C above maximum — wait for it to cool before the next pass.`}
                </Text>
              ) : null}
            </Section>

            <Section title="Carbon equivalent">
              <Field label="CE (IIW)" value={ce} onChange={setCe} hint="CE = C + Mn/6 + (Cr+Mo+V)/5 + (Ni+Cu)/15. Enter the value from your mill cert." />
              {d && d.preheat ? <Text style={styles.footnote}>{d.preheat.note}</Text> : null}
            </Section>

            <Text style={styles.disclaimer}>
              A limit entered here is only arithmetic: the app compares your number with the WPS number you typed. It does not decide whether a procedure is qualified.
            </Text>
          </>
        ) : null}

        {tab === 'angle' ? (
          <>
            <Section title="Torch angle">
              <Text style={styles.hint}>
                Optional reference: hold the phone against the stinger to read the travel angle. It never feeds the heat-input calculation.
              </Text>
              <Text style={styles.angleRead}>{tilt === null ? '—' : `${tilt.toFixed(1)}°`}</Text>
              <View style={styles.chipRow}>
                <Chip label={tiltLive ? 'Stop sensor' : 'Start sensor'} active={tiltLive} onPress={() => setTiltLive((v) => !v)} />
              </View>
              <Text style={styles.footnote}>Uses the device motion sensor only; nothing leaves the phone. If the sensor is unavailable the rest of the app works unchanged.</Text>
            </Section>
            <Text style={styles.disclaimer}>
              Angle is a convenience readout. Follow the procedure for the actual torch angles.
            </Text>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: T.color.bg },
  header: { paddingHorizontal: T.space.page, paddingTop: 12, paddingBottom: 6 },
  title: { color: T.color.text, fontSize: T.type.title, fontWeight: '700' },
  sub: { color: T.color.muted, fontSize: T.type.label, marginTop: 4 },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: T.space.page, paddingVertical: 8, gap: 8 },
  tab: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: T.radius.chip, borderWidth: 1, borderColor: T.color.border },
  scroll: { flex: 1 },
  scrollBody: { padding: T.space.page, paddingBottom: 56, gap: T.space.gap },
  card: { backgroundColor: T.color.surface, borderColor: T.color.border, borderWidth: 1, borderRadius: T.radius.card, padding: T.space.row, gap: 10 },
  sectionTitle: { color: T.color.text, fontSize: T.type.title - 2, fontWeight: '700' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingVertical: 7, paddingHorizontal: 11, borderRadius: T.radius.chip, borderWidth: 1, borderColor: T.color.border, backgroundColor: T.color.surface },
  chipActive: { backgroundColor: T.color.accent, borderColor: T.color.accent },
  chipText: { color: T.color.text, fontSize: T.type.label, fontWeight: '600' },
  chipTextActive: { color: '#0B0F14' },
  twoCol: { flexDirection: 'row', gap: 10 },
  field: { flex: 1, gap: 4 },
  label: { color: T.color.muted, fontSize: T.type.label },
  inputRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: T.color.border, borderRadius: T.radius.button, paddingHorizontal: 10, backgroundColor: T.color.bg },
  input: { flex: 1, color: T.color.text, fontSize: T.type.body, paddingVertical: 9 },
  suffix: { color: T.color.muted, fontSize: T.type.label, marginLeft: 6 },
  footnote: { color: T.color.muted, fontSize: T.type.label, lineHeight: 16 },
  hint: { color: T.color.muted, fontSize: T.type.body, lineHeight: 20 },
  error: { color: T.color.danger, fontSize: T.type.body },
  bigNumber: { color: T.color.text, fontSize: T.type.display, fontWeight: '700' },
  bigUnit: { color: T.color.muted, fontSize: T.type.title, fontWeight: '500' },
  statBlock: { gap: 6, marginTop: 6 },
  statRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  statKey: { color: T.color.muted, fontSize: T.type.label, flex: 1 },
  statVal: { color: T.color.text, fontSize: T.type.body, fontWeight: '600' },
  statNote: { color: T.color.muted, fontSize: T.type.label },
  barWrap: { gap: 6, marginTop: 4 },
  barTrack: { height: 8, borderRadius: 4, backgroundColor: T.color.border, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4 },
  barLabel: { fontSize: T.type.label, fontWeight: '700' },
  graphWrap: { height: 118, backgroundColor: '#0B0F14', borderRadius: T.radius.card, borderWidth: 1, borderColor: T.color.border, overflow: 'hidden', justifyContent: 'center', marginBottom: 8 },
  plateTop: { position: 'absolute', top: 22, left: '10%', right: '10%', height: 24, backgroundColor: '#2C3542', borderRadius: 2 },
  plateBottom: { position: 'absolute', bottom: 22, left: '10%', right: '10%', height: 24, backgroundColor: '#232B36', borderRadius: 2 },
  haz: { position: 'absolute', alignSelf: 'center', top: 30, bottom: 30, backgroundColor: 'rgba(255,140,40,0.28)', borderLeftWidth: 1, borderRightWidth: 1, borderColor: 'rgba(255,140,40,0.55)' },
  bead: { position: 'absolute', alignSelf: 'center', top: 48, bottom: 48, width: 14, backgroundColor: '#FFB020', borderRadius: 7 },
  graphCaption: { position: 'absolute', bottom: 6, right: 10, color: T.color.muted, fontSize: T.type.label },
  angleRead: { color: T.color.text, fontSize: T.type.display, fontWeight: '700' },
  linkBtn: { paddingVertical: 6 },
  linkText: { color: T.color.accent, fontSize: T.type.body, fontWeight: '600' },
  saveRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  saveBtn: { backgroundColor: T.color.accent, borderRadius: T.radius.button, paddingVertical: 10, paddingHorizontal: 16 },
  saveText: { color: '#0B0F14', fontSize: T.type.body, fontWeight: '700' },
  runRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: T.color.border },
  runMain: { color: T.color.text, fontSize: T.type.body, flex: 1 },
  runVal: { color: T.color.accent, fontSize: T.type.body, fontWeight: '700' },
  disclaimer: { color: T.color.muted, fontSize: T.type.label, lineHeight: 18, marginTop: 4 },
});
