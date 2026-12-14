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
import S from './src/pool.js';
import { parseReadings } from './src/poolvision.js';
import { captureReadings, scannerStatus } from 'visionocr';
import { askAi, aiAvailability } from 'applemf';
import { syncSpotlight } from './src/spotlight.js';
import { publishResult, takePending } from './src/aios.js';
import { getTokens } from './src/shell/tokens.js';

const T = getTokens('ledger');
const STORE_KEY = 'poolcycle:v1';

const SHAPES = [
  { key: 'rectangle', label: 'Rectangle' },
  { key: 'round', label: 'Round' },
  { key: 'oval', label: 'Oval' },
];

const TABS = [
  { key: 'cycle', label: 'Cycle' },
  { key: 'sanitize', label: 'Sanitize' },
  { key: 'dilute', label: 'Dilute' },
];

function num(v) {
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}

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

function Big({ value, unit, hint }) {
  return (
    <View style={styles.big}>
      <Text style={styles.bigNumber}>
        {value}
        <Text style={styles.bigUnit}> {unit}</Text>
      </Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

function Row({ label, value }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

export default function App() {
  const [tab, setTab] = useState('cycle');

  const [shape, setShape] = useState('rectangle');
  const [lengthFt, setLengthFt] = useState('20');
  const [widthFt, setWidthFt] = useState('40');
  const [depthFt, setDepthFt] = useState('5');
  const [gpm, setGpm] = useState('62');
  const [turnovers, setTurnovers] = useState('1.5');
  const [watts, setWatts] = useState('1000');
  const [rate, setRate] = useState('0.16');

  const [cya, setCya] = useState('40');
  const [fc, setFc] = useState('2');
  const [cc, setCc] = useState('0');
  const [ph, setPh] = useState('');

  const [cyaNow, setCyaNow] = useState('120');
  const [cyaTarget, setCyaTarget] = useState('40');

  const [pools, setPools] = useState([]);
  const [log, setLog] = useState([]);
  const [poolName, setPoolName] = useState('Backyard');
  const [scanMsg, setScanMsg] = useState('');
  const [explain, setExplain] = useState('');
  const [explainBusy, setExplainBusy] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          setPools(parsed.pools || []);
          setLog(parsed.log || []);
          try {
            syncSpotlight({ pools: parsed.pools || [], log: parsed.log || [] });
          } catch (e) {
            // index rebuild on launch is optional
          }
        }
      } catch (e) {
        // storage is best effort; a failed read must not block the calculator
      }
      const pending = takePending ? takePending() : null;
      if (pending && pending.intent) applyIntent(pending);
    })();
  }, []);

  function applyIntent(pending) {
    const p = pending.params || {};
    if (pending.intent === 'CycleIntent') {
      setTab('cycle');
      if (p.lengthFt) setLengthFt(String(p.lengthFt));
      if (p.widthFt) setWidthFt(String(p.widthFt));
      if (p.avgDepthFt) setDepthFt(String(p.avgDepthFt));
      if (p.flowGpm) setGpm(String(p.flowGpm));
    } else if (pending.intent === 'SanitizerIntent') {
      setTab('sanitize');
      if (p.cyaPpm) setCya(String(p.cyaPpm));
      if (p.freeChlorinePpm) setFc(String(p.freeChlorinePpm));
    } else if (pending.intent === 'DilutionIntent') {
      setTab('dilute');
      if (p.cyaPpm) setCyaNow(String(p.cyaPpm));
      if (p.targetCyaPpm) setCyaTarget(String(p.targetCyaPpm));
    }
  }

  let volume = null;
  try {
    volume = S.volumeGallons({
      shape,
      lengthFt: num(lengthFt),
      widthFt: num(widthFt),
      diameterFt: num(widthFt),
      avgDepthFt: num(depthFt),
    });
  } catch (e) {
    volume = null;
  }

  let cycle = null;
  if (volume && num(gpm) > 0 && num(watts) > 0) {
    try {
      const energy = S.pumpEnergy(volume.gallons, num(gpm), num(watts), num(turnovers), num(rate));
      cycle = {
        hours: energy.hours,
        kwh: energy.kwh,
        cost: energy.cost,
        gpmFor8h: S.turnoverGpm(volume.gallons, 8),
      };
    } catch (e) {
      cycle = null;
    }
  }

  let sanitize = null;
  try {
    const st = S.sanitizerStatus(num(cya), num(fc));
    const shock = S.shockLevel(num(cc), num(cya));
    sanitize = {
      ...st,
      needsShock: shock.needsShock,
      combinedChlorine: shock.combinedChlorine,
      breakpointFc: shock.breakpointFc,
    };
  } catch (e) {
    sanitize = null;
  }

  let dilute = null;
  try {
    dilute = S.dilutionFraction(num(cyaNow), num(cyaTarget));
  } catch (e) {
    dilute = null;
  }

  useEffect(() => {
    if (!publishResult) return;
    let payload = null;
    if (tab === 'cycle' && cycle && volume) {
      payload = {
        title: 'Pump runtime',
        value: `${cycle.hours} h`,
        detail: `${volume.gallons} gal · ${cycle.kwh} kWh · $${cycle.cost}`,
      };
    } else if (tab === 'sanitize' && sanitize) {
      payload = {
        title: 'Free chlorine target',
        value: `${sanitize.targetFc} ppm`,
        detail: `CYA ${sanitize.cya} · min ${sanitize.minFc} · SLAM ${sanitize.slamFc}`,
      };
    } else if (tab === 'dilute' && dilute) {
      payload = {
        title: 'Water to replace',
        value: `${dilute.drainPercent}%`,
        detail: `CYA ${dilute.currentCya} → ${dilute.targetCya} ppm`,
      };
    }
    if (payload) publishResult(payload);
  }, [tab, cycle ? cycle.hours : null, sanitize ? sanitize.targetFc : null, dilute ? dilute.drainPercent : null]);

  async function persist(nextPools, nextLog) {
    setPools(nextPools);
    setLog(nextLog);
    try {
      await AsyncStorage.setItem(STORE_KEY, JSON.stringify({ pools: nextPools, log: nextLog }));
    } catch (e) {
      // keeping the in-memory copy is enough for this session
    }
    try {
      syncSpotlight({ pools: nextPools, log: nextLog });
    } catch (e) {
      // spotlight indexing is best effort and must not block saving
    }
  }

  async function savePool() {
    if (!volume) return;
    const entry = {
      id: `pool-${Date.now()}`,
      name: poolName || 'Pool',
      shape,
      lengthFt: num(lengthFt),
      widthFt: num(widthFt),
      avgDepthFt: num(depthFt),
      gallons: volume.gallons,
      gpm: num(gpm),
    };
    await persist([...pools, entry].slice(-20), log);
  }

  async function saveTest() {
    if (!sanitize) return;
    const entry = {
      id: `test-${Date.now()}`,
      name: poolName || 'Pool',
      cyaPpm: num(cya),
      freeChlorinePpm: num(fc),
      combinedChlorinePpm: num(cc),
      ph: num(ph) > 0 ? num(ph) : null,
      targetFc: sanitize.targetFc,
      at: new Date().toISOString(),
    };
    await persist(pools, [...log, entry].slice(-30));
  }

  async function scanScreen() {
    const status = scannerStatus();
    if (!status.camera) {
      setScanMsg('No camera on this device — type the readings from your kit instead.');
      return;
    }
    setScanMsg('Opening the camera…');
    const res = await captureReadings();
    if (!res || !res.ok) {
      setScanMsg(
        res && res.reason === 'cancelled'
          ? 'Scan cancelled — nothing was changed.'
          : 'Could not read that screen. Steady the phone, fill the frame with the display, or type the numbers.'
      );
      return;
    }
    const parsed = parseReadings(res.lines);
    if (!parsed.ok) {
      setScanMsg('No numbers found on that screen — try again with the display filling the frame.');
      return;
    }
    const parts = [];
    if (parsed.fc !== null) {
      setFc(String(parsed.fc));
      parts.push(`FC ${parsed.fc}`);
    }
    if (parsed.cc !== null) {
      setCc(String(parsed.cc));
      parts.push(`CC ${parsed.cc}`);
    }
    if (parsed.cya !== null) {
      setCya(String(parsed.cya));
      parts.push(`CYA ${parsed.cya}`);
    }
    if (parsed.ph !== null) {
      setPh(String(parsed.ph));
      parts.push(`pH ${parsed.ph}`);
    }
    setScanMsg(
      `Read ${parts.join(' · ')}${parsed.usedFallback ? ' (classified by range — check each field)' : ''}. Confirm before saving.`
    );
  }

  async function explainResult() {
    if (!sanitize) return;
    const avail = aiAvailability();
    if (!avail || !avail.available) {
      setExplain('On-device model not available on this iPhone. The numbers above are already calculated.');
      return;
    }
    setExplainBusy(true);
    const prompt = [
      'Pool readings:',
      `CYA ${sanitize.cya} ppm,`,
      `free chlorine ${sanitize.freeChlorine} ppm,`,
      `combined chlorine ${sanitize.combinedChlorine} ppm.`,
      `Computed targets: minimum ${sanitize.minFc} ppm, target ${sanitize.targetFc} ppm, SLAM ${sanitize.slamFc} ppm.`,
      sanitize.gapToTarget > 0 ? `Short by ${sanitize.gapToTarget} ppm.` : 'At or above target.',
      sanitize.needsShock ? `Shock level ${sanitize.breakpointFc} ppm.` : 'No shock needed.',
    ].join(' ');
    try {
      const text = await askAi(
        prompt,
        'Explain this reading to a pool owner in one sentence under 30 words. Use only the numbers given. Do not state chemical weights, volumes of product, brand names or prices.'
      );
      setExplain(text || 'The model returned nothing — the numbers above are the answer.');
    } catch (e) {
      setExplain('The model could not answer just now. The numbers above are already calculated on this device.');
    }
    setExplainBusy(false);
  }

  const verdictText = sanitize    ? sanitize.state === 'at_target'
      ? 'At target'
      : sanitize.state === 'between_min_and_target'
      ? 'Between minimum and target'
      : sanitize.state === 'below_minimum'
      ? 'Below minimum'
      : 'Above SLAM level'
    : '';

  return (
    <SafeAreaView style={styles.page}>
      <StatusBar barStyle="dark-content" />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.appName}>PoolCycle</Text>
        <Text style={styles.tagline}>Volume, pump hours and chlorine targets — no dose tables.</Text>

        <View style={styles.tabs}>
          {TABS.map((t) => (
            <TouchableOpacity
              key={t.key}
              style={[styles.tab, tab === t.key && styles.tabOn]}
              onPress={() => setTab(t.key)}
            >
              <Text style={[styles.tabText, tab === t.key && styles.tabTextOn]}>{t.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {tab === 'cycle' ? (
          <View>
            <View style={styles.chips}>
              {SHAPES.map((s) => (
                <TouchableOpacity
                  key={s.key}
                  style={[styles.chip, shape === s.key && styles.chipOn]}
                  onPress={() => setShape(s.key)}
                >
                  <Text style={[styles.chipText, shape === s.key && styles.chipTextOn]}>{s.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            {shape === 'round' ? (
              <Field label="Diameter" value={widthFt} onChange={setWidthFt} suffix="ft" />
            ) : (
              <>
                <Field label={shape === 'oval' ? 'Long axis' : 'Length'} value={lengthFt} onChange={setLengthFt} suffix="ft" />
                <Field label={shape === 'oval' ? 'Short axis' : 'Width'} value={widthFt} onChange={setWidthFt} suffix="ft" />
              </>
            )}
            <Field label="Average depth" value={depthFt} onChange={setDepthFt} suffix="ft" />
            <Field label="Pump flow" value={gpm} onChange={setGpm} suffix="gpm" />
            <Field label="Turnovers per day" value={turnovers} onChange={setTurnovers} suffix="x" />
            <Field label="Pump draw" value={watts} onChange={setWatts} suffix="W" />
            <Field label="Electricity" value={rate} onChange={setRate} suffix="$/kWh" />

            {volume ? (
              <View style={styles.card}>
                <Big
                  value={volume.gallons.toLocaleString()}
                  unit="gal"
                  hint={`${volume.areaSqFt} ft² · ${volume.depthFt} ft avg depth`}
                />
                {cycle ? (
                  <>
                    <Row label="Pump runtime" value={`${cycle.hours} h`} />
                    <Row label="Turnovers" value={`${num(turnovers)}x`} />
                    <Row label="Energy per cycle" value={`${cycle.kwh} kWh`} />
                    <Row label="Cost per cycle" value={`$${cycle.cost}`} />
                    <Row label="Flow for an 8 h cycle" value={`${cycle.gpmFor8h} gpm`} />
                  </>
                ) : (
                  <Text style={styles.warn}>Enter a pump flow and watts above zero to size the runtime.</Text>
                )}
                {cycle && cycle.hours > 12 ? (
                  <Text style={styles.warn}>
                    {cycle.hours} h is long for a residential pump — check filter pressure and flow first.
                  </Text>
                ) : null}
                <TouchableOpacity style={styles.action} onPress={savePool}>
                  <Text style={styles.actionText}>Save pool</Text>
                </TouchableOpacity>
              </View>
            ) : null}
          </View>
        ) : null}

        {tab === 'sanitize' ? (
          <View>
            <TouchableOpacity style={styles.scan} onPress={scanScreen}>
              <Text style={styles.scanText}>Scan test screen</Text>
            </TouchableOpacity>
            {scanMsg ? <Text style={styles.scanMsg}>{scanMsg}</Text> : null}
            <Field label="CYA (stabilizer)" value={cya} onChange={setCya} suffix="ppm" />
            <Field label="Free chlorine" value={fc} onChange={setFc} suffix="ppm" />
            <Field label="Combined chlorine" value={cc} onChange={setCc} suffix="ppm" />
            <Field label="pH (info only)" value={ph} onChange={setPh} suffix="pH" />

            {sanitize ? (
              <View style={styles.card}>
                <Big value={sanitize.targetFc} unit="ppm FC" hint="target for this CYA" />
                <Row label="Minimum" value={`${sanitize.minFc} ppm`} />
                <Row label="SLAM level" value={`${sanitize.slamFc} ppm`} />
                <Row label="Your reading" value={`${sanitize.freeChlorine} ppm`} />
                <Row label="Verdict" value={verdictText} />
                {num(ph) > 0 ? (
                  <Row
                    label="pH"
                    value={
                      num(ph) >= 7.2 && num(ph) <= 7.8
                        ? `${num(ph)} · in range`
                        : `${num(ph)} · outside 7.2–7.8, chlorine works less well`
                    }
                  />
                ) : null}
                {sanitize.gapToTarget > 0 ? (
                  <Text style={styles.hint}>
                    Raise free chlorine by {sanitize.gapToTarget} ppm to reach the target for CYA {sanitize.cya}.
                  </Text>
                ) : null}
                {sanitize.needsShock ? (
                  <Text style={styles.warn}>
                    Combined chlorine {sanitize.combinedChlorine} ppm — shock to {sanitize.breakpointFc} ppm FC and hold
                    until combined chlorine reads 0.5 or less.
                  </Text>
                ) : null}
                {sanitize.warnings && sanitize.warnings.length
                  ? sanitize.warnings.map((w, i) => (
                      <Text key={i} style={styles.warn}>
                        {w}
                      </Text>
                    ))
                  : null}
                <Text style={styles.note}>
                  Target and SLAM come from the CYA ratios. This app does not print chemical weights — read the dose
                  from the product label.
                </Text>
                <TouchableOpacity style={styles.scan} onPress={explainResult} disabled={explainBusy}>
                  <Text style={styles.scanText}>{explainBusy ? 'Explaining…' : 'Explain in words'}</Text>
                </TouchableOpacity>
                {explain ? <Text style={styles.explain}>{explain}</Text> : null}
                <TouchableOpacity style={styles.action} onPress={saveTest}>
                  <Text style={styles.actionText}>Save test</Text>
                </TouchableOpacity>
              </View>
            ) : null}
          </View>
        ) : null}

        {tab === 'dilute' ? (
          <View>
            <Field label="CYA now" value={cyaNow} onChange={setCyaNow} suffix="ppm" />
            <Field label="Target CYA" value={cyaTarget} onChange={setCyaTarget} suffix="ppm" />
            {dilute ? (
              <View style={styles.card}>
                <Big value={dilute.drainPercent} unit="% of water" hint="replace to reach the target" />
                <Row label="Current CYA" value={`${dilute.currentCya} ppm`} />
                <Row label="Target CYA" value={`${dilute.targetCya} ppm`} />
                <Row
                  label="Gallons to replace"
                  value={volume ? `${Math.round(volume.gallons * dilute.drainFraction)} gal` : 'enter a pool size first'}
                />
                <Text style={styles.note}>
                  Drain and refill in steps and re-test CYA between steps: dilution is proportional, not additive.
                </Text>
                <TouchableOpacity style={styles.action} onPress={savePool}>
                  <Text style={styles.actionText}>Save pool</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <Text style={styles.warn}>Target CYA must be lower than current CYA.</Text>
            )}
          </View>
        ) : null}

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Saved pools and tests</Text>
          <Field label="Pool name" value={poolName} onChange={setPoolName} />
          {pools.length === 0 && log.length === 0 ? (
            <Text style={styles.hint}>Nothing saved yet. Save a pool or a test above.</Text>
          ) : null}
          {pools.slice(-3).map((p) => (
            <Row key={p.id} label={p.name} value={`${p.gallons} gal · ${p.gpm} gpm`} />
          ))}
          {log.slice(-3).map((l) => (
            <Row key={l.id} label={new Date(l.at).toLocaleDateString()} value={`FC ${l.freeChlorinePpm} · CYA ${l.cyaPpm} · target ${l.targetFc}`} />
          ))}
        </View>

        <Text style={styles.footer}>
          Estimates only. Volume, turnover and chlorine ratios follow published pool math; chemical doses belong on the
          product label. Scans are read on this iPhone and never stored or uploaded. Not a substitute for a water test
          or a pool professional.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: T.color.bg },
  content: { padding: T.space.page, paddingBottom: 48 },
  appName: { fontSize: T.type.display, fontWeight: '700', color: T.color.text },
  tagline: { fontSize: T.type.body, color: T.color.muted, marginTop: 4, marginBottom: T.space.gap },
  tabs: { flexDirection: 'row', marginBottom: T.space.gap },
  tab: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: T.radius.chip,
    borderWidth: 1,
    borderColor: T.color.border,
    backgroundColor: T.color.surface,
    marginRight: 8,
  },
  tabOn: { backgroundColor: T.color.accent, borderColor: T.color.accent },
  tabText: { fontSize: T.type.label + 1, color: T.color.muted, fontWeight: '600' },
  tabTextOn: { color: '#FFFFFF' },
  chips: { flexDirection: 'row', marginBottom: T.space.gap },
  chip: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: T.radius.chip,
    borderWidth: 1,
    borderColor: T.color.border,
    marginRight: 8,
    backgroundColor: T.color.surface,
  },
  chipOn: { borderColor: T.color.accent },
  chipText: { fontSize: T.type.label, color: T.color.muted },
  chipTextOn: { color: T.color.accent, fontWeight: '600' },
  field: { marginBottom: T.space.row },
  label: { fontSize: T.type.label, color: T.color.muted, marginBottom: 4, letterSpacing: 0.4 },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: T.color.border,
    borderRadius: T.radius.card / 2,
    backgroundColor: T.color.surface,
    paddingHorizontal: 12,
  },
  input: { flex: 1, paddingVertical: 10, fontSize: T.type.title, color: T.color.text },
  suffix: { fontSize: T.type.label, color: T.color.muted },
  card: {
    marginTop: T.space.gap,
    padding: T.space.page,
    borderRadius: T.radius.card,
    borderWidth: 1,
    borderColor: T.color.border,
    backgroundColor: T.color.surface,
  },
  cardTitle: { fontSize: T.type.title, color: T.color.text, fontWeight: '600', marginBottom: 8 },
  big: { marginBottom: 8 },
  bigNumber: { fontSize: T.type.display, fontWeight: '700', color: T.color.text },
  bigUnit: { fontSize: T.type.title, color: T.color.muted, fontWeight: '500' },
  hint: { fontSize: T.type.body, color: T.color.muted, marginTop: 2 },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderTopWidth: 1,
    borderTopColor: T.color.border,
  },
  rowLabel: { fontSize: T.type.body, color: T.color.muted },
  rowValue: { fontSize: T.type.body, color: T.color.text, fontWeight: '600' },
  warn: { fontSize: T.type.body, color: T.color.warn, marginTop: 8 },
  note: { fontSize: T.type.label, color: T.color.muted, marginTop: 8, lineHeight: 18 },
  action: {
    marginTop: T.space.gap,
    backgroundColor: T.color.accent,
    borderRadius: T.radius.button,
    paddingVertical: 12,
    alignItems: 'center',
  },
  actionText: { color: '#FFFFFF', fontSize: T.type.body, fontWeight: '700' },
  scan: {
    marginBottom: T.space.gap,
    borderWidth: 1,
    borderColor: T.color.accent,
    borderRadius: T.radius.button,
    paddingVertical: 12,
    alignItems: 'center',
    backgroundColor: T.color.surface,
  },
  scanText: { color: T.color.accent, fontSize: T.type.body, fontWeight: '700' },
  scanMsg: { fontSize: T.type.label, color: T.color.muted, marginBottom: T.space.gap, lineHeight: 18 },
  explain: { fontSize: T.type.body, color: T.color.text, marginTop: 8, lineHeight: 22 },
  footer: { fontSize: T.type.label, color: T.color.muted, marginTop: T.space.page * 2, lineHeight: 18 },
});
