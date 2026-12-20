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
import C from './src/chipmath.js';
import { publishResult, takePending } from './src/aios.js';
import { getTokens } from './src/shell/tokens.js';

const T = getTokens('dense');
const STORE_KEY = 'chipmath:v1';

const MATERIAL_KEYS = Object.keys(C.MATERIALS);
const SHANK_KEYS = Object.keys(C.SHANK);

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

function StatRow({ k, v, note }) {
  return (
    <View style={styles.statRow}>
      <Text style={styles.statKey}>{k}</Text>
      <Text style={styles.statVal}>{v}</Text>
      {note ? <Text style={styles.statNote}>{note}</Text> : null}
    </View>
  );
}

export default function App() {
  const [tab, setTab] = useState('speeds');

  const [material, setMaterial] = useState('aluminum');
  const [diameter, setDiameter] = useState('0.5');
  const [flutes, setFlutes] = useState('3');
  const [sfm, setSfm] = useState('');
  const [chipLoad, setChipLoad] = useState('0.005');
  const [ae, setAe] = useState('0.25');
  const [ap, setAp] = useState('0.5');
  const [machineMax, setMachineMax] = useState('12000');

  const [threadMode, setThreadMode] = useState('metric');
  const [threadSize, setThreadSize] = useState('6');
  const [threadPitch, setThreadPitch] = useState('1.0');
  const [pointAngle, setPointAngle] = useState('118');

  const [overhang, setOverhang] = useState('2');
  const [shank, setShank] = useState('carbide');
  const [force, setForce] = useState('');

  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORE_KEY);
        if (raw) {
          const p = JSON.parse(raw);
          if (p.material) setMaterial(p.material);
          if (p.machineMax) setMachineMax(p.machineMax);
          if (p.shank) setShank(p.shank);
        }
      } catch (e) {
        // unreadable store: keep defaults, never block the calculation
      }
      setLoaded(true);
    })();
  }, []);

  useEffect(() => {
    if (!loaded) return;
    AsyncStorage.setItem(STORE_KEY, JSON.stringify({ material, machineMax, shank })).catch(() => {});
  }, [material, machineMax, shank, loaded]);

  const sfmRange = C.MATERIALS[material].sfm;
  const activeSfm = sfm === '' ? Math.round((sfmRange[0] + sfmRange[1]) / 2) : Number(sfm);

  let speeds = null;
  let speedsErr = '';
  try {
    const d = Number(diameter);
    const z = Number(flutes);
    const cl = Number(chipLoad);
    const rpmRaw = C.rpmFromSurfaceSpeed(activeSfm, d);
    const clamped = C.clampRpm(rpmRaw, 0, Number(machineMax));
    const rpm = clamped.rpm;
    const realSfm = C.surfaceSpeed(rpm, d);
    const vf = C.feedRateIpm(rpm, cl, z);
    const q = C.mrrIn3Min(Number(ae), Number(ap), vf);
    const hp = C.spindleHp(q, material);
    const angle = C.engagementAngleDeg(Number(ae), d);
    const forceLbf = C.cuttingForceLbf(q, material, vf);
    speeds = { rpm, clamped: clamped.clamped, realSfm, vf, q, hp, angle, forceLbf, fr: C.feedPerRev(cl, z) };
  } catch (e) {
    speedsErr = e.message;
  }

  let thread = null;
  let threadErr = '';
  try {
    const drill = C.tapDrill(Number(threadSize), Number(threadPitch), threadMode);
    const tip = C.drillTipDepth(Number(threadSize), Number(pointAngle));
    const unit = threadMode === 'metric' ? 'mm' : 'in';
    thread = { drill, tip, unit };
  } catch (e) {
    threadErr = e.message;
  }

  let rigid = null;
  let rigidErr = '';
  try {
    const f = force === '' && speeds ? speeds.forceLbf : Number(force);
    const delta = C.toolDeflection(f, Number(overhang), Number(diameter), shank);
    rigid = { force: f, delta, thou: C.round(delta * 1000, 2) };
  } catch (e) {
    rigidErr = e.message;
  }

  useEffect(() => {
    const pending = takePending();
    if (!pending || !pending.params) return;
    const p = pending.params;
    if (pending.intent === 'SpeedsIntent') {
      if (p.sfm) setSfm(String(p.sfm));
      if (p.diameterIn) setDiameter(String(p.diameterIn));
      if (p.flutes) setFlutes(String(p.flutes));
      if (p.chipLoadIn) setChipLoad(String(p.chipLoadIn));
      setTab('speeds');
    }
    if (pending.intent === 'TapDrillIntent') {
      if (p.size) setThreadSize(String(p.size));
      if (p.pitch) setThreadPitch(String(p.pitch));
      if (p.mode) setThreadMode(String(p.mode));
      setTab('threads');
    }
  }, []);

  useEffect(() => {
    let payload = null;
    if (tab === 'speeds' && speeds) {
      payload = {
        title: 'Spindle',
        value: `${speeds.rpm} rpm`,
        caption: `${speeds.vf} ipm · ${C.MATERIALS[material].label}`,
      };
    } else if (tab === 'threads' && thread) {
      payload = {
        title: 'Tap drill',
        value: `${thread.drill} ${thread.unit}`,
        caption: `${threadMode} · ${pointAngle}° point`,
      };
    } else if (tab === 'rigid' && rigid) {
      payload = { title: 'Deflection', value: `${rigid.thou} thou`, caption: `${overhang} in overhang` };
    }
    if (!payload) return undefined;
    const timer = setTimeout(() => publishResult(payload), 800);
    return () => clearTimeout(timer);
  }, [tab, speeds ? speeds.rpm : 0, thread ? thread.drill : 0, rigid ? rigid.delta : 0, material, overhang, pointAngle, threadMode]);

  const tabs = [
    { key: 'speeds', label: 'Speeds' },
    { key: 'threads', label: 'Threads' },
    { key: 'rigid', label: 'Rigidity' },
  ];

  return (
    <SafeAreaView style={styles.page}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <Text style={styles.title}>ChipMath</Text>
        <Text style={styles.sub}>Feeds, speeds and hole math · no account, no limits</Text>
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
        {tab === 'speeds' ? (
          <View>
            <View style={styles.card}>
              <Text style={styles.label}>Workpiece material</Text>
              <View style={styles.row}>
                {MATERIAL_KEYS.map((k) => (
                  <TouchableOpacity
                    key={k}
                    onPress={() => {
                      setMaterial(k);
                      setSfm('');
                    }}
                    style={[styles.chip, material === k ? styles.chipOn : null]}
                  >
                    <Text style={[styles.chipText, material === k ? styles.chipTextOn : null]}>
                      {C.MATERIALS[k].label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={styles.footnote}>
                Carbide surface speed for this material: {sfmRange[0]}–{sfmRange[1]} sfpm. Leave the field blank to use
                the middle of the range, or type your tool maker's number.
              </Text>
            </View>

            <View style={styles.card}>
              <Field label="Tool diameter" value={diameter} suffix="in" onChange={setDiameter} />
              <Field label="Flutes" value={flutes} onChange={setFlutes} />
              <Field
                label="Surface speed"
                value={sfm}
                suffix="sfpm"
                onChange={setSfm}
                hint={sfm === '' ? `Using ${activeSfm} sfpm (mid range)` : 'Manual override in use'}
              />
              <Field label="Chip load per tooth" value={chipLoad} suffix="in" onChange={setChipLoad} />
              <Field label="Radial depth ae" value={ae} suffix="in" onChange={setAe} />
              <Field label="Axial depth ap" value={ap} suffix="in" onChange={setAp} />
              <Field label="Machine max spindle" value={machineMax} suffix="rpm" onChange={setMachineMax} />
            </View>

            {speeds ? (
              <View>
                <Result
                  big={speeds.rpm}
                  unit="rpm"
                  hint={
                    speeds.clamped === 'high'
                      ? `Surface speed asks for more than the machine can spin; capped at ${machineMax} rpm, real speed ${speeds.realSfm} sfpm.`
                      : `At ${speeds.realSfm} sfpm: feed ${speeds.vf} ipm, ${speeds.fr} in/rev.`
                  }
                />
                <View style={styles.card}>
                  <StatRow k="Feed rate" v={`${speeds.vf} ipm`} />
                  <StatRow k="Engagement angle" v={`${speeds.angle}°`} note="θ = arccos(1 − 2·ae/D)" />
                  <StatRow k="Material removal" v={`${speeds.q} in³/min`} note="Q = ae · ap · vf" />
                  <StatRow k="Spindle power" v={`${speeds.hp} hp`} note="Q · kc / 0.8; tool and fixture losses not included" />
                  <StatRow k="Cutting force est." v={`${speeds.forceLbf} lbf`} note="Feeds the Rigidity tab" />
                </View>
              </View>
            ) : (
              <Text style={styles.warn}>{speedsErr || 'Fill in tool and cut data to calculate.'}</Text>
            )}
          </View>
        ) : null}

        {tab === 'threads' ? (
          <View>
            <View style={styles.card}>
              <Text style={styles.label}>Thread system</Text>
              <View style={styles.row}>
                {[
                  { key: 'metric', label: 'Metric (mm)' },
                  { key: 'inch', label: 'Inch, 75% thread' },
                ].map((m) => (
                  <TouchableOpacity
                    key={m.key}
                    onPress={() => setThreadMode(m.key)}
                    style={[styles.chip, threadMode === m.key ? styles.chipOn : null]}
                  >
                    <Text style={[styles.chipText, threadMode === m.key ? styles.chipTextOn : null]}>{m.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Field
                label="Major diameter"
                value={threadSize}
                suffix={threadMode === 'metric' ? 'mm' : 'in'}
                onChange={setThreadSize}
              />
              <Field
                label={threadMode === 'metric' ? 'Pitch' : 'Threads per inch'}
                value={threadPitch}
                suffix={threadMode === 'metric' ? 'mm' : 'tpi'}
                onChange={setThreadPitch}
              />
              <Field label="Drill point angle" value={pointAngle} suffix="deg" onChange={setPointAngle} />
              <Text style={styles.footnote}>
                Metric: drill = D − pitch. Inch: drill = D − 1.299/TPI at 75% thread height. 118° is the common jobber
                point; 135° is standard for harder alloys.
              </Text>
            </View>

            {thread ? (
              <View>
                <Result
                  big={thread.drill}
                  unit={thread.unit}
                  hint={`Tap drill for ${threadMode === 'metric' ? 'M' : ''}${threadSize} × ${threadPitch}. The point cone adds ${thread.tip} ${thread.unit} of depth, so drill deeper than the thread you need.`}
                />
              </View>
            ) : (
              <Text style={styles.warn}>{threadErr || 'Enter thread size and pitch.'}</Text>
            )}
          </View>
        ) : null}

        {tab === 'rigid' ? (
          <View>
            <View style={styles.card}>
              <Field label="Tool diameter" value={diameter} suffix="in" onChange={setDiameter} />
              <Field label="Overhang (stick-out)" value={overhang} suffix="in" onChange={setOverhang} />
              <Field
                label="Cutting force"
                value={force}
                suffix="lbf"
                onChange={setForce}
                hint={speeds ? `Blank = use ${speeds.forceLbf} lbf from the Speeds tab` : 'Blank = no force available yet'}
              />
              <Text style={styles.label}>Shank material</Text>
              <View style={styles.row}>
                {SHANK_KEYS.map((k) => (
                  <TouchableOpacity
                    key={k}
                    onPress={() => setShank(k)}
                    style={[styles.chip, shank === k ? styles.chipOn : null]}
                  >
                    <Text style={[styles.chipText, shank === k ? styles.chipTextOn : null]}>{C.SHANK[k].label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {rigid ? (
              <View>
                <Result
                  big={rigid.thou}
                  unit="thou"
                  hint={`${rigid.delta} in at ${rigid.force} lbf. Under 1–2 thou keeps a finish pass honest; roughing will deflect more and sing.`}
                />
                <View style={styles.card}>
                  <StatRow k="Deflection" v={`${rigid.delta} in`} note="δ = F·L³/(3·E·I), I = π·D⁴/64" />
                  <StatRow k="Shank modulus" v={`${C.SHANK[shank].e.toExponential(1)} psi`} note={C.SHANK[shank].label} />
                  <StatRow
                    k="Overhang / diameter"
                    v={`${C.round(Number(overhang) / Number(diameter), 1)} : 1`}
                    note="Past 4:1 chatter risk climbs fast"
                  />
                </View>
              </View>
            ) : (
              <Text style={styles.warn}>{rigidErr || 'Enter diameter and overhang.'}</Text>
            )}
          </View>
        ) : null}

        <Text style={styles.disclaimer}>
          A machining calculator, not a process sheet. Numbers assume a rigid setup, a sharp tool and sound material.
          Cut a test part at reduced parameters before committing to production.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: T.color.bg },
  header: { paddingHorizontal: T.space.page, paddingTop: 8 },
  title: { fontSize: T.type.display, fontWeight: '700', color: T.color.text },
  sub: { fontSize: T.type.label, color: T.color.muted, marginTop: 2 },
  tabBar: { flexDirection: 'row', paddingHorizontal: T.space.page, gap: 8, marginTop: 10 },
  tab: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: T.radius.chip,
    borderWidth: 1,
    borderColor: T.color.border,
  },
  tabOn: { backgroundColor: T.color.accent, borderColor: T.color.accent },
  tabText: { color: T.color.muted, fontSize: T.type.body - 1 },
  tabTextOn: { color: '#0B0F14', fontWeight: '700' },
  body: { padding: T.space.page, paddingBottom: 48, gap: T.space.gap },
  card: {
    backgroundColor: T.color.surface,
    borderColor: T.color.border,
    borderWidth: 1,
    borderRadius: T.radius.card,
    padding: T.space.row,
    gap: 10,
  },
  field: { gap: 6 },
  label: { fontSize: T.type.label, color: T.color.muted, textTransform: 'uppercase', letterSpacing: 0.6 },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: {
    flex: 1,
    backgroundColor: T.color.bg,
    borderColor: T.color.border,
    borderWidth: 1,
    borderRadius: T.radius.button,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: T.type.body + 2,
    color: T.color.text,
  },
  suffix: { fontSize: T.type.label + 1, color: T.color.muted, minWidth: 40 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: T.radius.chip,
    borderWidth: 1,
    borderColor: T.color.border,
    backgroundColor: T.color.bg,
  },
  chipOn: { backgroundColor: T.color.accent, borderColor: T.color.accent },
  chipText: { fontSize: T.type.label + 1, color: T.color.text },
  chipTextOn: { color: '#0B0F14', fontWeight: '700' },
  result: {
    backgroundColor: T.color.surface,
    borderColor: T.color.accent,
    borderWidth: 1,
    borderRadius: T.radius.card,
    padding: T.space.row + 4,
    gap: 6,
  },
  bigNumber: { fontSize: 44, fontWeight: '700', color: T.color.text, fontFamily: T.type.mono },
  bigUnit: { fontSize: T.type.title, color: T.color.accent },
  hint: { fontSize: T.type.label + 1, color: T.color.muted, lineHeight: 18 },
  statRow: { gap: 2 },
  statKey: { fontSize: T.type.label, color: T.color.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  statVal: { fontSize: T.type.body + 3, color: T.color.text, fontWeight: '600', fontFamily: T.type.mono },
  statNote: { fontSize: T.type.label - 1, color: T.color.muted },
  footnote: { fontSize: T.type.label, color: T.color.muted, lineHeight: 17 },
  warn: { color: T.color.warn, fontSize: T.type.label + 1 },
  disclaimer: { fontSize: T.type.label, color: T.color.muted, lineHeight: 18, marginTop: 12 },
});
