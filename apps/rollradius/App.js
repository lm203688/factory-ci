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
import * as R from './src/rollradius.js';
import { publishResult, takePending } from './src/aios.js';
import { getTokens } from './src/shell/tokens.js';

const T = getTokens('dense');
const STORE_KEY = 'rollradius:v1';
const FACTORS = [0.96, 0.97, 0.98];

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
          autoCapitalize="characters"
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
      <View style={styles.statValWrap}>
        <Text style={styles.statVal}>{v}</Text>
        {note ? <Text style={styles.statNote}>{note}</Text> : null}
      </View>
    </View>
  );
}

// 轮胎断面示意：名义直径 vs 有效滚动直径 + 接地弧
function TireSection({ nominalIn, effectiveIn }) {
  const ratio = nominalIn > 0 ? Math.max(0.6, Math.min(1, effectiveIn / nominalIn)) : 0.97;
  return (
    <View style={styles.section}>
      <View style={styles.sectionTrack}>
        <View style={[styles.sectionFill, { width: `${Math.round(ratio * 100)}%` }]} />
        <View style={styles.contactMark}>
          <Text style={styles.contactTxt}>{fixed(effectiveIn, 2)}"</Text>
        </View>
      </View>
      <View style={styles.sectionLegend}>
        <Text style={styles.legendItem}>free {fixed(nominalIn, 2)}"</Text>
        <Text style={styles.legendItem}>rolling {fixed(effectiveIn, 2)}"</Text>
        <Text style={styles.legendItem}>contact arc</Text>
      </View>
    </View>
  );
}

function Tabs({ tab, setTab }) {
  const items = [
    { id: 'radius', name: 'Rolling radius' },
    { id: 'speed', name: 'Speed error' },
    { id: 'gear', name: 'Gearing' },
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
  const [tab, setTab] = useState('radius');

  const [size, setSize] = useState('235/75R16');
  const [factor, setFactor] = useState(0.97);
  const [loadIndex, setLoadIndex] = useState('');

  const [oldSize, setOldSize] = useState('245/70R17');
  const [newSize, setNewSize] = useState('235/75R16');
  const [indicated, setIndicated] = useState('70');

  const [measFt, setMeasFt] = useState('1000');
  const [measRevs, setMeasRevs] = useState('640');

  const [gearRatio, setGearRatio] = useState('1.00');
  const [finalDrive, setFinalDrive] = useState('3.73');
  const [mph, setMph] = useState('65');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORE_KEY);
        if (raw) {
          const p = JSON.parse(raw);
          if (p.size) setSize(p.size);
          if (p.factor) setFactor(Number(p.factor));
          if (p.gearRatio) setGearRatio(String(p.gearRatio));
          if (p.finalDrive) setFinalDrive(String(p.finalDrive));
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
      JSON.stringify({ size, factor, gearRatio, finalDrive })
    ).catch(() => {});
  }, [size, factor, gearRatio, finalDrive, loaded]);

  useEffect(() => {
    const pending = takePending();
    if (!pending) return;
    const p = pending.params || pending;
    if (p && p.size) setSize(String(p.size).toUpperCase());
    if (p && p.oldSize) setOldSize(String(p.oldSize).toUpperCase());
    if (p && p.newSize) setNewSize(String(p.newSize).toUpperCase());
    if (p && (p.oldSize || p.newSize)) setTab('speed');
  }, []);

  let calc = null;
  let err = '';
  try {
    calc = R.evaluate({
      size,
      factor,
      loadIndex: loadIndex ? num(loadIndex, null) : null,
    });
  } catch (e) {
    err = e.message || 'check the size code';
  }

  let speedo = null;
  try {
    speedo = R.speedoError(oldSize, newSize, {
      factor,
      indicated: num(indicated, 60),
      unit: 'mph',
    });
  } catch (e) {
    speedo = null;
  }

  let measured = null;
  try {
    measured = R.sizeFromMeasured(num(measFt, 0) * 0.3048, num(measRevs, 0));
  } catch (e) {
    measured = null;
  }

  let gear = null;
  try {
    const diaIn = calc ? calc.effectiveDiaMm / R.MM_PER_INCH : 0;
    gear = {
      diaIn,
      rpm: R.engineRpm({
        speedMph: num(mph, 60),
        gearRatio: num(gearRatio, 1),
        finalDrive: num(finalDrive, 3.73),
        diaIn,
      }),
      rpmAt70: R.engineRpm({
        speedMph: 70,
        gearRatio: num(gearRatio, 1),
        finalDrive: num(finalDrive, 3.73),
        diaIn,
      }),
      mphPer1000: R.speedFromRpm({
        rpm: 1000,
        gearRatio: num(gearRatio, 1),
        finalDrive: num(finalDrive, 3.73),
        diaIn,
      }),
    };
  } catch (e) {
    gear = null;
  }

  useEffect(() => {
    if (calc) {
      publishResult({
        title: 'Revs per mile',
        value: `${Math.round(calc.revsPerMile)}`,
        caption: size.toUpperCase(),
      });
    }
  }, [calc && calc.revsPerMile, size]);

  const explain = () => {
    if (err) return 'Enter a size the way it is printed on the sidewall, for example 235/75R16 or 35x12.50R17.';
    if (tab === 'speed' && speedo) {
      const dir = speedo.pct >= 0 ? 'higher' : 'lower';
      return `Going from ${oldSize.toUpperCase()} to ${newSize.toUpperCase()} turns ${fixed(
        speedo.revsNew,
        1
      )} rev/mi instead of ${fixed(speedo.revsOld, 1)}. The speedometer now reads ${fixed(
        Math.abs(speedo.pct),
        1
      )} % ${dir === 'higher' ? 'low' : 'high'}: at ${fixed(speedo.indicated, 0)} indicated you are actually doing ${fixed(
        speedo.actual,
        1
      )} mph.`;
    }
    if (tab === 'radius' && calc) {
      return `${size.toUpperCase()} frees ${fixed(calc.size.overallDiaIn, 2)}" but rolls at ${fixed(
        calc.effectiveDiaMm / R.MM_PER_INCH,
        2
      )}" with the ${factor} deflection factor, so ${fixed(calc.revsPerMile, 1)} rev/mi is what the ABS and speedometer see.`;
    }
    if (tab === 'gear' && gear) {
      return `${fixed(gear.rpm, 0)} rpm at ${mph} mph in this gear; 70 mph cruise sits at ${fixed(
        gear.rpmAt70,
        0
      )} rpm and 1000 rpm equals ${fixed(gear.mphPer1000, 1)} mph.`;
    }
    return 'Fill the fields to see the working.';
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <Text style={styles.title}>RollRadius</Text>
        <Text style={styles.subtitle}>Rolling radius, revs per mile, speed error, gearing</Text>
      </View>
      <Tabs tab={tab} setTab={setTab} />
      <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
        {tab === 'radius' ? (
          <View>
            <View style={styles.card}>
              <Field label="Tire size" value={size} onChange={setSize} hint="Metric, LT, flotation or inch code" />
              <Text style={styles.label}>Deflection factor</Text>
              <View style={styles.chipRow}>
                {FACTORS.map((f) => (
                  <TouchableOpacity
                    key={f}
                    onPress={() => setFactor(f)}
                    style={[styles.chip, factor === f ? styles.chipOn : null]}
                  >
                    <Text style={[styles.chipTxt, factor === f ? styles.chipTxtOn : null]}>{f}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Field label="Load index (optional)" value={loadIndex} onChange={setLoadIndex} />
            </View>
            {err ? (
              <View style={styles.card}>
                <Text style={styles.errorTxt}>{err}</Text>
              </View>
            ) : (
              <View>
                <Big
                  value={fixed(calc.revsPerMile, 1)}
                  unit="rev/mi"
                  hint={`${fixed(calc.revsPerKm, 1)} rev/km · nominal ${fixed(calc.nominalRevsPerMile, 1)}`}
                />
                <TireSection
                  nominalIn={calc.size.overallDiaIn}
                  effectiveIn={calc.effectiveDiaMm / R.MM_PER_INCH}
                />
                <View style={styles.card}>
                  <Row k="Free diameter" v={`${fixed(calc.size.overallDiaIn, 2)} in`} note={`${fixed(calc.nominalDiaMm, 1)} mm`} />
                  <Row
                    k="Rolling diameter"
                    v={`${fixed(calc.effectiveDiaMm / R.MM_PER_INCH, 2)} in`}
                    note={`${fixed(calc.effectiveDiaMm, 1)} mm`}
                  />
                  <Row k="Rolling circumference" v={`${fixed(calc.circumferenceMm / R.MM_PER_INCH, 2)} in`} note={`${fixed(calc.circumferenceMm, 0)} mm`} />
                  <Row k="Sidewall" v={`${fixed(calc.size.sidewallMm / R.MM_PER_INCH, 2)} in`} note={`section ${fixed(calc.size.sectionWidthIn, 2)} in`} />
                  <Row k="Rim width window" v={`${calc.rimWidthRange.minIn}–${calc.rimWidthRange.maxIn} in`} />
                  {calc.loadCapacity ? (
                    <Row
                      k={`Load index ${calc.loadCapacity.index}`}
                      v={`${fixed(calc.loadCapacity.kg, 0)} kg`}
                      note={`${fixed(calc.loadCapacity.kg * 2.20462, 0)} lb per tire${calc.loadCapacity.exact ? '' : ' (interpolated)'}`}
                    />
                  ) : null}
                </View>
              </View>
            )}
          </View>
        ) : null}

        {tab === 'speed' ? (
          <View>
            <View style={styles.card}>
              <Field label="OEM size (speedometer was set for)" value={oldSize} onChange={setOldSize} />
              <Field label="New size on the vehicle" value={newSize} onChange={setNewSize} />
              <Field label="Indicated speed" value={indicated} onChange={setIndicated} suffix="mph" />
            </View>
            {speedo ? (
              <View>
                <Big
                  value={`${speedo.pct >= 0 ? '+' : ''}${fixed(speedo.pct, 1)}`}
                  unit="%"
                  hint={`at ${fixed(speedo.indicated, 0)} indicated you are doing ${fixed(speedo.actual, 1)} mph`}
                  tone={Math.abs(speedo.pct) > 3 ? 'warn' : undefined}
                />
                <View style={styles.card}>
                  <Row k="Revs/mi OEM" v={fixed(speedo.revsOld, 1)} />
                  <Row k="Revs/mi new" v={fixed(speedo.revsNew, 1)} />
                  <Row k="Actual at 70" v={`${fixed(70 * speedo.ratio, 1)} mph`} note={`${fixed((70 * speedo.ratio - 70), 1)} mph vs speedo`} />
                  <Row k="Correction needed" v={`${speedo.pct >= 0 ? 'calibrate down' : 'calibrate up'} ${fixed(Math.abs(speedo.pct), 1)} %`} />
                </View>
              </View>
            ) : (
              <View style={styles.card}>
                <Text style={styles.errorTxt}>Check both size codes</Text>
              </View>
            )}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Calibration run</Text>
              <Field label="Distance driven" value={measFt} onChange={setMeasFt} suffix="ft" />
              <Field label="Driveshaft / wheel revolutions" value={measRevs} onChange={setMeasRevs} />
              {measured ? (
                <View>
                  <Row k="Measured diameter" v={`${fixed(measured.diaIn, 2)} in`} note={`${fixed(measured.diaMm, 1)} mm`} />
                  <Row k="Measured circumference" v={`${fixed(measured.circumferenceMm / R.MM_PER_INCH, 2)} in`} />
                  <Row k="Measured revs/mi" v={fixed(measured.revsPerMile, 1)} note={`${fixed(measured.revsPerKm, 1)} rev/km`} />
                  {calc ? (
                    <Row
                      k="Versus current size"
                      v={`${fixed(((measured.revsPerMile / calc.revsPerMile) - 1) * 100, 1)} %`}
                    />
                  ) : null}
                </View>
              ) : (
                <Text style={styles.footnote}>Enter distance and revolutions to back out the real rolling radius.</Text>
              )}
            </View>
          </View>
        ) : null}

        {tab === 'gear' ? (
          <View>
            <View style={styles.card}>
              <Field label="Gear ratio" value={gearRatio} onChange={setGearRatio} hint="1.00 for direct drive" />
              <Field label="Final drive" value={finalDrive} onChange={setFinalDrive} />
              <Field label="Road speed" value={mph} onChange={setMph} suffix="mph" />
            </View>
            {gear ? (
              <View>
                <Big value={fixed(gear.rpm, 0)} unit="rpm" hint={`${mph} mph · tire ${fixed(gear.diaIn, 2)} in rolling`} />
                <View style={styles.card}>
                  <Row k="At 70 mph" v={`${fixed(gear.rpmAt70, 0)} rpm`} />
                  <Row k="At 55 mph" v={`${fixed((gear.rpmAt70 / 70) * 55, 0)} rpm`} />
                  <Row k="1000 rpm equals" v={`${fixed(gear.mphPer1000, 1)} mph`} />
                  <Row k="Engine rpm per mph" v={fixed(gear.rpmAt70 / 70, 0)} note="in this gear" />
                </View>
              </View>
            ) : (
              <View style={styles.card}>
                <Text style={styles.errorTxt}>Fix the tire size on the first tab</Text>
              </View>
            )}
          </View>
        ) : null}

        <View style={styles.aiCard}>
          <Text style={styles.cardTitle}>Why this number</Text>
          <Text style={styles.aiTxt}>{explain()}</Text>
          <Text style={styles.aiFoot}>
            Generated on device from this screen's own numbers. Recheck against the tire maker's rev-per-mile data
            before changing a speedometer or gearing.
          </Text>
        </View>
        <Text style={styles.disclaimer}>
          Estimation tool built on tire geometry. Not a substitute for the vehicle maker's fitment, load or gearing
          tables.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: T.color.bg },
  header: { paddingHorizontal: T.space.page, paddingTop: 10, paddingBottom: 6 },
  title: { color: T.color.text, fontSize: T.type.title, fontWeight: '700' },
  subtitle: { color: T.color.muted, fontSize: T.type.label, marginTop: 3 },
  tabBar: { maxHeight: 44, paddingLeft: T.space.page },
  tabChip: {
    marginRight: T.space.gap,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: T.radius.chip,
    backgroundColor: T.color.surface,
    borderWidth: 1,
    borderColor: T.color.border,
  },
  tabChipOn: { backgroundColor: T.color.accent, borderColor: T.color.accent },
  tabTxt: { color: T.color.text, fontSize: T.type.label, fontWeight: '600' },
  tabTxtOn: { color: '#0B0F14' },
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
    paddingVertical: 8,
  },
  suffix: { color: T.color.muted, fontSize: T.type.label, marginLeft: 8 },
  footnote: { color: T.color.muted, fontSize: T.type.label, marginTop: 4 },
  chipRow: { flexDirection: 'row', marginBottom: T.space.gap },
  chip: {
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: T.radius.chip,
    borderWidth: 1,
    borderColor: T.color.border,
    backgroundColor: T.color.bg,
    marginRight: 8,
  },
  chipOn: { backgroundColor: T.color.accent, borderColor: T.color.accent },
  chipTxt: { color: T.color.text, fontSize: T.type.label },
  chipTxtOn: { color: '#0B0F14', fontWeight: '700' },
  result: {
    backgroundColor: T.color.surface,
    borderColor: T.color.border,
    borderWidth: 1,
    borderRadius: T.radius.card,
    paddingVertical: 14,
    paddingHorizontal: T.space.row,
    marginBottom: T.space.gap,
  },
  resultWarn: { borderColor: T.color.warn },
  bigNumber: { color: T.color.text, fontSize: T.type.display, fontWeight: '700' },
  bigUnit: { color: T.color.muted, fontSize: T.type.body, fontWeight: '500' },
  hint: { color: T.color.muted, fontSize: T.type.label, marginTop: 4 },
  section: { marginBottom: T.space.gap },
  sectionTrack: {
    height: 30,
    borderRadius: 15,
    backgroundColor: T.color.surface,
    borderWidth: 1,
    borderColor: T.color.border,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  sectionFill: { height: 30, backgroundColor: '#2B3646' },
  contactMark: {
    position: 'absolute',
    right: 8,
    top: 6,
    paddingHorizontal: 6,
    borderRadius: 4,
    backgroundColor: 'rgba(255,176,32,0.85)',
  },
  contactTxt: { color: '#1A1204', fontSize: 10, fontWeight: '700' },
  sectionLegend: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  legendItem: { color: T.color.muted, fontSize: T.type.label },
  statRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingVertical: 7,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: T.color.border,
  },
  statKey: { color: T.color.muted, fontSize: T.type.label, flex: 1 },
  statValWrap: { alignItems: 'flex-end', flex: 1.2 },
  statVal: { color: T.color.text, fontSize: T.type.body, fontWeight: '600' },
  statNote: { color: T.color.muted, fontSize: T.type.label, marginTop: 2 },
  errorTxt: { color: T.color.danger, fontSize: T.type.body },
  aiCard: {
    backgroundColor: T.color.surface,
    borderColor: T.color.accent,
    borderWidth: 1,
    borderRadius: T.radius.card,
    padding: T.space.row,
    marginTop: T.space.gap,
  },
  aiTxt: { color: T.color.text, fontSize: T.type.body, lineHeight: 21 },
  aiFoot: { color: T.color.muted, fontSize: T.type.label, marginTop: 8, lineHeight: 16 },
  disclaimer: { color: T.color.muted, fontSize: T.type.label, marginTop: T.space.gap, lineHeight: 18 },
});
