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
import * as S from './src/slingload.js';
import { publishResult, takePending } from './src/aios.js';
import { getTokens } from './src/shell/tokens.js';

const T = getTokens('dense');
const STORE_KEY = 'slingload:v1';

const LEGS = [
  { id: '1', name: '1 leg' },
  { id: '2', name: '2 legs' },
  { id: '3', name: '3 legs' },
  { id: '4', name: '4 legs' },
];
const ANGLES = [
  { id: '90', name: '90° vertical' },
  { id: '75', name: '75°' },
  { id: '60', name: '60°' },
  { id: '45', name: '45°' },
  { id: '30', name: '30°' },
];
const HITCHES = [
  { id: 'vertical', name: 'Vertical' },
  { id: 'choker', name: 'Choker' },
  { id: 'basket', name: 'Basket' },
];
const SLINGS = [
  { id: 'wireRope', name: 'Wire rope 6×19' },
  { id: 'syntheticWeb', name: 'Web sling' },
  { id: 'chain80', name: 'Chain gr. 80' },
];
const UNITS = [
  { id: 'lb', name: 'lb' },
  { id: 'kg', name: 'kg' },
];

const num = (v, fallback) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const fixed = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '--');

function Field({ label, value, onChange, suffix, hint }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          value={value}
          onChangeText={onChange}
          keyboardType="numbers-and-punctuation"
          placeholder="0"
          placeholderTextColor={T.color.muted}
        />
        {suffix ? <Text style={styles.suffix}>{suffix}</Text> : null}
      </View>
      {hint ? <Text style={styles.footnote}>{hint}</Text> : null}
    </View>
  );
}

function Chips({ label, items, value, onPick }) {
  return (
    <View style={styles.chipBlock}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.chipWrap}>
        {items.map((it) => (
          <TouchableOpacity
            key={it.id}
            onPress={() => onPick(it.id)}
            style={[styles.chip, value === it.id ? styles.chipOn : null]}
          >
            <Text style={[styles.chipTxt, value === it.id ? styles.chipTxtOn : null]}>{it.name}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

function Big({ value, unit, hint, tone }) {
  return (
    <View style={[styles.result, tone === 'warn' ? styles.resultWarn : null, tone === 'bad' ? styles.resultBad : null]}>
      <Text style={styles.bigNumber}>
        {value}
        <Text style={styles.bigUnit}> {unit}</Text>
      </Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

function Row({ k, v, note, accent, danger }) {
  return (
    <View style={styles.statRow}>
      <Text style={styles.statKey}>{k}</Text>
      <View style={styles.statValWrap}>
        <Text style={[styles.statVal, accent ? styles.statValAccent : null, danger ? styles.statValDanger : null]}>{v}</Text>
        {note ? <Text style={styles.statNote}>{note}</Text> : null}
      </View>
    </View>
  );
}

function Bar({ label, ratio, value, tone }) {
  const clamped = Math.max(0, Math.min(1.25, ratio || 0));
  return (
    <View style={styles.barRow}>
      <View style={styles.barHead}>
        <Text style={styles.barLabel}>{label}</Text>
        <Text style={[styles.barValue, tone === 'bad' ? styles.statValDanger : null]}>{value}</Text>
      </View>
      <View style={styles.barTrack}>
        <View
          style={[
            styles.barFill,
            { width: `${Math.min(100, clamped * 80)}%` },
            tone === 'bad' ? styles.barFillBad : tone === 'warn' ? styles.barFillWarn : null,
          ]}
        />
        <View style={styles.barLimit} />
      </View>
    </View>
  );
}

// 吊装三角示意：吊钩在上，两腿向下张开，负载块顶面随角度改变受力箭头长度
function SlingTriangle({ angle, legs, maxTension, over }) {
  const a = Math.max(5, Math.min(90, angle || 90));
  const spread = Math.round(120 * Math.cos((a * Math.PI) / 180));
  const tensionH = Math.round(Math.min(46, 6 + (maxTension || 0) / 60));
  return (
    <View style={styles.section}>
      <View style={styles.hookWrap}>
        <Text style={styles.hook}>⌐</Text>
        <Text style={styles.hookLabel}>{fixed(a, 0)}° from horizontal</Text>
      </View>
      <View style={styles.legWrap}>
        <View style={[styles.legLine, { transform: [{ rotate: `${a > 90 ? 0 : (90 - a) / 2}deg` }], width: 2 + legs }]} />
        <View style={[styles.legLine, { transform: [{ rotate: `${a > 90 ? 0 : -(90 - a) / 2}deg` }], width: 2 + legs, marginLeft: spread }]} />
      </View>
      <View style={styles.loadBlock}>
        <Text style={styles.loadTxt}>{legs} leg{legs === 1 ? '' : 's'}</Text>
        <View style={[styles.tensionArrow, { height: tensionH }, over ? styles.tensionArrowBad : null]} />
        <Text style={[styles.tensionTxt, over ? styles.statValDanger : null]}>{fixed(maxTension, 0)} lb</Text>
      </View>
      <View style={styles.sectionLegend}>
        <Text style={styles.legendItem}>{spread > 0 ? `legs open ≈ ${spread} px` : 'legs vertical'}</Text>
        <Text style={styles.legendItem}>{over ? 'over rated capacity' : 'inside rated capacity'}</Text>
      </View>
    </View>
  );
}

function Tabs({ tab, setTab }) {
  const items = [
    { id: 'rig', name: 'Rig' },
    { id: 'tension', name: 'Tension' },
    { id: 'checks', name: 'Checks' },
  ];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabBar}>
      {items.map((it) => (
        <TouchableOpacity
          key={it.id}
          onPress={() => setTab(it.id)}
          style={[styles.tabChip, tab === it.id ? styles.tabChipOn : null]}
        >
          <Text style={[styles.tabTxt, tab === it.id ? styles.tabTxtOn : null]}>{it.name}</Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
}

export default function App() {
  const [tab, setTab] = useState('rig');

  const [weight, setWeight] = useState('4000');
  const [unit, setUnit] = useState('lb');
  const [legs, setLegs] = useState('2');
  const [angle, setAngle] = useState('60');
  const [hitch, setHitch] = useState('vertical');
  const [slingType, setSlingType] = useState('wireRope');
  const [size, setSize] = useState('3/8');
  const [dist1, setDist1] = useState('0');
  const [dist2, setDist2] = useState('0');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORE_KEY);
        if (raw) {
          const p = JSON.parse(raw);
          if (p.weight) setWeight(p.weight);
          if (p.unit) setUnit(p.unit);
          if (p.legs) setLegs(p.legs);
          if (p.angle) setAngle(p.angle);
          if (p.hitch) setHitch(p.hitch);
          if (p.slingType) setSlingType(p.slingType);
          if (p.size) setSize(p.size);
        }
      } catch (e) {
        // unreadable store: keep defaults, never block a calculation
      }
      setLoaded(true);
    })();
  }, []);

  useEffect(() => {
    if (!loaded) return;
    AsyncStorage.setItem(
      STORE_KEY,
      JSON.stringify({ weight, unit, legs, angle, hitch, slingType, size })
    ).catch(() => {});
  }, [weight, unit, legs, angle, hitch, slingType, size, loaded]);

  useEffect(() => {
    const pending = takePending();
    if (!pending) return;
    const p = pending.params || pending;
    if (p && p.weight !== undefined && p.weight !== '') setWeight(String(p.weight));
    if (p && p.legs !== undefined && p.legs !== '') setLegs(String(p.legs));
    if (p && p.angle !== undefined && p.angle !== '') setAngle(String(p.angle));
    if (p && p.type !== undefined && p.type !== '') setSlingType(String(p.type));
  }, []);

  useEffect(() => {
    const sizesNow = S.WLL_TABLES[slingType] ? Object.keys(S.WLL_TABLES[slingType]) : [];
    if (sizesNow.length && !sizesNow.includes(size)) setSize(sizesNow[0]);
  }, [slingType, size]);

  const weightLb = unit === 'kg' ? num(weight, 0) / 0.45359237 : num(weight, 0);

  let calc = null;
  let err = '';
  try {
    calc = S.evaluate({
      weightLb,
      legs: num(legs, 2),
      angle: num(angle, 60),
      hitch,
      slingType,
      size,
      cog: num(dist1, 0) + num(dist2, 0) > 0 ? { dist1: num(dist1, 0), dist2: num(dist2, 0) } : undefined,
    });
  } catch (e) {
    err = e.message || 'check the weight, leg count and angle';
  }

  useEffect(() => {
    if (calc) {
      publishResult({
        title: 'Max leg tension',
        value: `${fixed(calc.maxTension, 0)} lb`,
        caption: `${calc.legs} legs · ${fixed(calc.angle, 0)}° · ${calc.hitch}`,
      });
    }
  }, [calc && calc.maxTension, legs, angle, hitch]);

  const over = calc && calc.pass === false;

  const explain = () => {
    if (err) return 'Enter the load weight, how many legs share it and the angle each leg makes with the horizontal. A leg at 60° already carries about 15% more than its share of the weight.';
    if (tab === 'tension') {
      if (!calc) return 'Fill the Rig tab first.';
      if (calc.pass === null) {
        return `Each leg of this ${calc.legs}-leg hitch pulls ${fixed(calc.maxTension, 0)} lb at ${fixed(calc.angle, 0)}°. Pick the sling type and size to compare against the rated capacity, or read the suggestion below.`;
      }
      const head = calc.pass ? 'inside the rating' : 'over the rating';
      return `${head}: the controlling leg pulls ${fixed(calc.maxTension, 0)} lb, the ${calc.hitch} rating for that size is ${fixed(calc.wllHitched, 0)} lb, so ${fixed(calc.utilization * 100, 0)}% used. ${calc.angle < 45 ? 'The angle is the problem here: every degree below 45 adds tension quickly, so a longer sling or a spreader bar pays for itself.' : calc.angle < 60 ? 'Angle is workable but tight; check both legs after the load is lifted and settled.' : 'The angle is healthy; the limit here is the sling rating, not the geometry.'}`;
    }
    if (tab === 'checks') {
      if (!calc) return 'Fill the Rig tab first.';
      const cg = calc.cogUsed
        ? `The CoG sits ${fixed(num(dist1, 0), 1)} ft from one pick point and ${fixed(num(dist2, 0), 1)} ft from the other, so the near leg takes ${fixed((calc.tensions[0] / (calc.tensions[0] + calc.tensions[1])) * 100, 0)}% of the load.`
        : 'With the CoG centred, the legs share the load evenly.';
      return `${cg} ${calc.totalHorizontal > 0 ? `Both legs also pull inward with ${fixed(calc.totalHorizontal, 0)} lb combined; the load or a spreader must resist that.` : 'Vertical legs produce no inward squeeze.'}`;
    }
    if (calc) {
      const share = calc.legLoads[0];
      return `The load is split into ${fixed(share, 0)} lb per leg first, then divided by sin ${fixed(calc.angle, 0)}° (${fixed(calc.angleEfficiency, 3)}), which gives the ${fixed(calc.maxTension, 0)} lb tension. ${calc.hitch !== 'vertical' ? `The ${calc.hitch} hitch then changes the rating, not the tension: rated capacity becomes ${fixed(calc.wllHitched || 0, 0)} lb.` : 'A vertical hitch leaves the rating unchanged.'}`;
    }
    return 'Fill the fields to see the working.';
  };

  const sizes = S.WLL_TABLES[slingType] ? Object.keys(S.WLL_TABLES[slingType]) : [];

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <Text style={styles.title}>SlingLoad</Text>
        <Text style={styles.subtitle}>Sling tension, hitch derating, CoG split</Text>
      </View>
      <Tabs tab={tab} setTab={setTab} />
      <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
        {tab === 'rig' ? (
          <View>
            <View style={styles.card}>
              <Field label="Load weight" value={weight} onChange={setWeight} suffix={unit} hint={unit === 'kg' ? 'Converted to lb for the rigging tables' : 'Tag weight, not an estimate from the seat of the pants'} />
              <Chips label="Weight unit" items={UNITS} value={unit} onPick={setUnit} />
              <Chips label="How many legs share the load" items={LEGS} value={legs} onPick={setLegs} />
              <Chips label="Leg angle from horizontal" items={ANGLES} value={angle} onPick={setAngle} />
              <Field label="Custom angle" value={angle} onChange={setAngle} suffix="deg" hint="Type any angle; 45° is where tension stops being comfortable" />
              <Chips label="Hitch" items={HITCHES} value={hitch} onPick={setHitch} />
            </View>
            {err ? (
              <View style={styles.card}>
                <Text style={styles.errorTxt}>{err}</Text>
              </View>
            ) : (
              <View>
                <Big
                  value={fixed(calc.maxTension, 0)}
                  unit="lb per leg"
                  hint={`${fixed(S.lbToKg(calc.maxTension), 0)} kg · ${fixed(S.lbToKn(calc.maxTension), 2)} kN · ${calc.legs} legs at ${fixed(calc.angle, 0)}°`}
                  tone={calc.angle < 45 ? 'warn' : undefined}
                />
                <SlingTriangle angle={calc.angle} legs={calc.legs} maxTension={calc.maxTension} over={over} />
                <View style={styles.card}>
                  <Row k="Load per leg" v={`${fixed(calc.legLoads[0], 0)} lb`} note="before the angle correction" />
                  <Row k="Angle efficiency" v={fixed(calc.angleEfficiency, 3)} note={`sin ${fixed(calc.angle, 0)}°`} accent={calc.angle < 45} />
                  <Row k="Total tension" v={`${fixed(calc.totalTension, 0)} lb`} note="sum of all legs, for the hook and master link" />
                </View>
              </View>
            )}
          </View>
        ) : null}

        {tab === 'tension' ? (
          <View>
            <View style={styles.card}>
              <Chips label="Sling" items={SLINGS} value={slingType} onPick={setSlingType} />
              <Chips label="Size" items={sizes.map((s) => ({ id: s, name: s }))} value={size} onPick={setSize} />
            </View>
            {calc ? (
              <View>
                <Big
                  value={calc.utilization === null ? '--' : fixed(calc.utilization * 100, 0)}
                  unit="% of rated"
                  hint={calc.pass === null ? 'no sling selected' : `${fixed(calc.wllHitched, 0)} lb rated · ${calc.pass ? 'inside' : 'over'}`}
                  tone={calc.pass === false ? 'bad' : calc.utilization !== null && calc.utilization > 0.9 ? 'warn' : undefined}
                />
                <View style={styles.card}>
                  {calc.tensions.map((t, i) => (
                    <Bar
                      key={`leg${i}`}
                      label={calc.tensions.length === 1 ? 'Single leg' : `Leg ${i + 1}`}
                      ratio={calc.wllHitched ? t / calc.wllHitched : 0}
                      value={`${fixed(t, 0)} lb`}
                      tone={calc.pass === false ? 'bad' : t / (calc.wllHitched || 1) > 0.9 ? 'warn' : undefined}
                    />
                  ))}
                </View>
                <View style={styles.card}>
                  <Row k="Rated WLL, vertical" v={`${fixed(calc.wll, 0)} lb`} note={`${slingType} ${size}`} />
                  <Row k="Hitch factor" v={`×${fixed(calc.hitchFactor, 2)}`} note={`${calc.hitch} hitch changes the rating only`} />
                  <Row k="Rated WLL, this hitch" v={`${fixed(calc.wllHitched, 0)} lb`} accent />
                  <Row k="Controlling leg" v={`${fixed(calc.maxTension, 0)} lb`} note={`leg ${calc.tensions.indexOf(calc.maxTension) + 1} of ${calc.tensions.length}`} />
                  <Row k="Inward squeeze" v={`${fixed(calc.totalHorizontal, 0)} lb`} note={calc.totalHorizontal > 0 ? 'load or spreader must resist it' : 'none, legs are vertical'} />
                  {calc.sizeSuggestion ? (
                    <Row
                      k="Smallest size that holds"
                      v={calc.sizeSuggestion}
                      note={`for ${fixed(calc.maxTension / calc.hitchFactor, 0)} lb vertical, ${calc.hitch}`}
                      accent
                    />
                  ) : null}
                </View>
              </View>
            ) : (
              <View style={styles.card}>
                <Text style={styles.errorTxt}>{err || 'Check the rig inputs first'}</Text>
              </View>
            )}
          </View>
        ) : null}

        {tab === 'checks' ? (
          <View>
            <View style={styles.card}>
              <Field label="Distance, CoG to pick point 1" value={dist1} onChange={setDist1} suffix="ft" hint="Leave both at 0 when the CoG is centred" />
              <Field label="Distance, CoG to pick point 2" value={dist2} onChange={setDist2} suffix="ft" hint="Two-point split only applies to 2-leg hitches" />
            </View>
            {calc ? (
              <View>
                <Big
                  value={calc.pass === null ? '--' : calc.pass ? 'IN' : 'OVER'}
                  unit={calc.pass === null ? '' : 'rating'}
                  hint={`${fixed(calc.maxTension, 0)} lb on the controlling leg · ${calc.warnings.length} note${calc.warnings.length === 1 ? '' : 's'}`}
                  tone={calc.pass === false ? 'bad' : calc.pass ? undefined : 'warn'}
                />
                <View style={styles.card}>
                  {calc.tensions.map((t, i) => (
                    <Row
                      key={`cg${i}`}
                      k={`Leg ${i + 1} tension`}
                      v={`${fixed(t, 0)} lb`}
                      note={i === 0 ? `${fixed(calc.legLoads[0], 0)} lb share` : `${fixed(calc.legLoads[1], 0)} lb share`}
                      accent={t === calc.maxTension}
                    />
                  ))}
                </View>
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>What to check on site</Text>
                  {calc.warnings.length === 0 ? (
                    <Text style={styles.checkTxt}>No geometry warnings from this setup. Still verify the sling tag, the hook latch and the load's own lifting points.</Text>
                  ) : (
                    calc.warnings.map((w) => (
                      <Text key={w} style={styles.warnTxt}>
                        • {w}
                      </Text>
                    ))
                  )}
                </View>
                <View style={styles.card}>
                  <Row k="Weight, SI" v={`${fixed(calc.si.weightKg, 0)} kg`} />
                  <Row k="Max tension, SI" v={`${fixed(calc.si.maxTensionKn, 2)} kN`} note={`${fixed(calc.si.maxTensionKg, 0)} kg`} />
                  {calc.si.wllKn ? <Row k="Rated capacity, SI" v={`${fixed(calc.si.wllKn, 2)} kN`} /> : null}
                  <Row k="Squeeze, SI" v={`${fixed(calc.si.horizontalN, 0)} N`} />
                </View>
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Hand this to the signal operator</Text>
                  <Text style={styles.checkTxt}>
                    {`${fixed(calc.weightLb, 0)} lb on ${calc.legs} leg${calc.legs === 1 ? '' : 's'} at ${fixed(calc.angle, 0)}°, ${calc.hitch} hitch. Controlling leg ${fixed(calc.maxTension, 0)} lb`}
                    {calc.pass === null
                      ? ', rated capacity not checked yet.'
                      : `, ${calc.pass ? 'inside' : 'over'} the ${fixed(calc.wllHitched, 0)} lb rating for ${slingType} ${size}.`}
                    {calc.totalHorizontal > 0 ? ` Inward squeeze ${fixed(calc.totalHorizontal, 0)} lb.` : ''}
                  </Text>
                </View>
              </View>
            ) : (
              <View style={styles.card}>
                <Text style={styles.errorTxt}>{err || 'Check the rig inputs first'}</Text>
              </View>
            )}
          </View>
        ) : null}

        <View style={styles.aiCard}>
          <Text style={styles.cardTitle}>Why this number</Text>
          <Text style={styles.aiTxt}>{explain()}</Text>
          <Text style={styles.aiFoot}>
            Generated on device from this screen's own numbers. Nothing is uploaded. Verify the sling tag and the ASME
            B30.9 rating before the lift, not after.
          </Text>
        </View>
        <Text style={styles.disclaimer}>
          Tension and capacity aid for ASME B30.9 practice. Not a substitute for the sling tag, the manufacturer's
          rating table, the lift plan or the judgement of a qualified rigger.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: T.color.bg },
  header: { paddingHorizontal: T.space.page, paddingTop: 10, paddingBottom: 6 },
  title: { color: T.color.text, fontSize: T.type.title, fontWeight: '700', letterSpacing: 0.3 },
  subtitle: { color: T.color.muted, fontSize: T.type.label, marginTop: 3 },
  tabBar: { maxHeight: 46, paddingLeft: T.space.page },
  tabChip: {
    marginRight: 8,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: T.radius.chip,
    backgroundColor: T.color.surface,
    borderWidth: 1,
    borderColor: T.color.border,
  },
  tabChipOn: { backgroundColor: T.color.accent, borderColor: T.color.accent },
  tabTxt: { color: T.color.text, fontSize: T.type.label, fontWeight: '600' },
  tabTxtOn: { color: '#06121C' },
  body: { flex: 1 },
  bodyContent: { padding: T.space.page, paddingBottom: 48 },
  card: {
    backgroundColor: T.color.surface,
    borderColor: T.color.border,
    borderWidth: 1,
    borderRadius: T.radius.card,
    padding: T.space.row,
    marginBottom: T.space.gap,
  },
  cardTitle: { color: T.color.text, fontSize: T.type.body, fontWeight: '700', marginBottom: 6 },
  field: { marginBottom: T.space.gap },
  label: { color: T.color.muted, fontSize: T.type.label, marginBottom: 4 },
  inputRow: { flexDirection: 'row', alignItems: 'center' },
  input: {
    flex: 1,
    color: T.color.text,
    fontSize: T.type.body,
    backgroundColor: T.color.bg,
    borderWidth: 1,
    borderColor: T.color.border,
    borderRadius: T.radius.button,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  suffix: { color: T.color.muted, fontSize: T.type.label, marginLeft: 8 },
  footnote: { color: T.color.muted, fontSize: T.type.label, marginTop: 4, lineHeight: 16 },
  chipBlock: { marginBottom: T.space.gap },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap' },
  chip: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: T.radius.chip,
    borderWidth: 1,
    borderColor: T.color.border,
    backgroundColor: T.color.bg,
    marginRight: 8,
    marginBottom: 8,
  },
  chipOn: { backgroundColor: T.color.accent, borderColor: T.color.accent },
  chipTxt: { color: T.color.text, fontSize: T.type.label },
  chipTxtOn: { color: '#06121C', fontWeight: '700' },
  result: {
    backgroundColor: T.color.surface,
    borderColor: T.color.border,
    borderWidth: 1,
    borderRadius: T.radius.card,
    paddingVertical: 16,
    paddingHorizontal: T.space.row,
    marginBottom: T.space.gap,
  },
  resultWarn: { borderColor: T.color.warn },
  resultBad: { borderColor: T.color.danger },
  bigNumber: { color: T.color.text, fontSize: T.type.display, fontWeight: '700' },
  bigUnit: { color: T.color.muted, fontSize: T.type.body, fontWeight: '500' },
  hint: { color: T.color.muted, fontSize: T.type.label, marginTop: 4 },
  section: { marginBottom: T.space.gap },
  hookWrap: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  hook: { color: T.color.accent, fontSize: 26, fontWeight: '700' },
  hookLabel: { color: T.color.muted, fontSize: T.type.label },
  legWrap: { flexDirection: 'row', justifyContent: 'center', height: 34, alignItems: 'center' },
  legLine: { height: 34, backgroundColor: T.color.border, borderRadius: 1 },
  loadBlock: {
    alignSelf: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: T.color.border,
    borderRadius: T.radius.card,
    paddingVertical: 8,
    paddingHorizontal: 18,
    backgroundColor: T.color.bg,
  },
  loadTxt: { color: T.color.muted, fontSize: T.type.label, marginBottom: 6 },
  tensionArrow: { width: 10, backgroundColor: T.color.accent, borderRadius: 2 },
  tensionArrowBad: { backgroundColor: T.color.danger },
  tensionTxt: { color: T.color.text, fontSize: T.type.label, fontWeight: '700', marginTop: 6 },
  sectionLegend: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  legendItem: { color: T.color.muted, fontSize: T.type.label },
  statRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: T.color.border,
  },
  statKey: { color: T.color.muted, fontSize: T.type.label, flex: 1 },
  statValWrap: { alignItems: 'flex-end', flex: 1.2 },
  statVal: { color: T.color.text, fontSize: T.type.body, fontWeight: '600' },
  statValAccent: { color: T.color.accent },
  statValDanger: { color: T.color.danger },
  statNote: { color: T.color.muted, fontSize: T.type.label, marginTop: 2, textAlign: 'right' },
  barRow: { marginBottom: 12 },
  barHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  barLabel: { color: T.color.label || T.color.muted, fontSize: T.type.label },
  barValue: { color: T.color.text, fontSize: T.type.body, fontWeight: '600' },
  barTrack: {
    height: 10,
    backgroundColor: T.color.bg,
    borderWidth: 1,
    borderColor: T.color.border,
    borderRadius: 6,
    overflow: 'hidden',
    justifyContent: 'center',
  },
  barFill: { height: 8, backgroundColor: T.color.accent, borderRadius: 4 },
  barFillWarn: { backgroundColor: T.color.warn },
  barFillBad: { backgroundColor: T.color.danger },
  barLimit: {
    position: 'absolute',
    left: '80%',
    width: 1,
    height: 10,
    backgroundColor: T.color.muted,
  },
  checkTxt: { color: T.color.text, fontSize: T.type.body, lineHeight: 22 },
  warnTxt: { color: T.color.warn, fontSize: T.type.body, lineHeight: 22, marginBottom: 4 },
  errorTxt: { color: T.color.danger, fontSize: T.type.body },
  aiCard: {
    backgroundColor: T.color.surface,
    borderColor: T.color.accent,
    borderWidth: 1,
    borderRadius: T.radius.card,
    padding: T.space.row,
    marginTop: T.space.gap,
  },
  aiTxt: { color: T.color.text, fontSize: T.type.body, lineHeight: 22 },
  aiFoot: { color: T.color.muted, fontSize: T.type.label, marginTop: 8, lineHeight: 16 },
  disclaimer: { color: T.color.muted, fontSize: T.type.label, marginTop: T.space.gap, lineHeight: 18 },
});
