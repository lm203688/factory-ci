import React, { useEffect, useState } from 'react';
import {
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as S from './src/snowload.js';
import { publishResult, takePending } from './src/aios.js';
import { getTokens } from './src/shell/tokens.js';

const T = getTokens('lite');
const STORE_KEY = 'snowload:v1';

const TERRAINS = [
  { id: 'A', name: 'City core' },
  { id: 'B', name: 'Urban / suburban' },
  { id: 'C', name: 'Open, scattered' },
  { id: 'D', name: 'Open water / flat' },
  { id: 'ABOVE_TREELINE', name: 'Above treeline' },
  { id: 'ALASKA_TREES_2MI', name: 'AK, no trees 2 mi' },
];
const EXPOSURES = [
  { id: 'fully', name: 'Fully exposed' },
  { id: 'partially', name: 'Partly exposed' },
  { id: 'sheltered', name: 'Sheltered' },
];
const THERMALS = [
  { id: 'heated', name: 'Heated' },
  { id: 'coldVentilated', name: 'Cold ventilated' },
  { id: 'unheated', name: 'Unheated' },
  { id: 'freezer', name: 'Below freezing' },
  { id: 'heatedGreenhouse', name: 'Heated greenhouse' },
];
const RISKS = ['I', 'II', 'III', 'IV'];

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
    <View style={[styles.result, tone === 'warn' ? styles.resultWarn : null]}>
      <Text style={styles.bigNumber}>
        {value}
        <Text style={styles.bigUnit}> {unit}</Text>
      </Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

function Row({ k, v, note, accent }) {
  return (
    <View style={styles.statRow}>
      <Text style={styles.statKey}>{k}</Text>
      <View style={styles.statValWrap}>
        <Text style={[styles.statVal, accent ? styles.statValAccent : null]}>{v}</Text>
        {note ? <Text style={styles.statNote}>{note}</Text> : null}
      </View>
    </View>
  );
}

// 屋面剖面示意：坡度角 + 漂移堆体
function RoofProfile({ theta, driftFt, full }) {
  const t = Math.max(0, Math.min(75, theta || 0));
  const rise = Math.round(Math.min(60, driftFt * 6));
  return (
    <View style={styles.section}>
      <View style={styles.roofLine}>
        <Text style={styles.roofTxt}>{fixed(t, 1)}°</Text>
        <View style={styles.roofSlope} />
        <View style={[styles.driftBlob, { height: 14 + rise }]}>
          <Text style={styles.driftTxt}>{driftFt > 0 ? `${fixed(driftFt, 1)} ft` : 'no drift'}</Text>
        </View>
      </View>
      <View style={styles.sectionLegend}>
        <Text style={styles.legendItem}>{t < 2.38 ? 'flat: §7.6.1 not triggered' : t > 30.26 ? 'steep: §7.6.1 not triggered' : 'in the unbalanced band'}</Text>
        <Text style={styles.legendItem}>{full ? 'full-height drift' : 'drift below hc'}</Text>
      </View>
    </View>
  );
}

function Tabs({ tab, setTab }) {
  const items = [
    { id: 'design', name: 'Design load' },
    { id: 'drift', name: 'Drift' },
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
  const [tab, setTab] = useState('design');

  const [pg, setPg] = useState('40');
  const [pitch, setPitch] = useState('4');
  const [terrain, setTerrain] = useState('B');
  const [exposure, setExposure] = useState('partially');
  const [thermal, setThermal] = useState('heated');
  const [risk, setRisk] = useState('II');
  const [slippery, setSlippery] = useState(false);

  const [leeward, setLeeward] = useState('100');
  const [windward, setWindward] = useState('20');
  const [clearHeight, setClearHeight] = useState('0');

  const [span, setSpan] = useState('30');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORE_KEY);
        if (raw) {
          const p = JSON.parse(raw);
          if (p.pg) setPg(p.pg);
          if (p.pitch) setPitch(p.pitch);
          if (p.terrain) setTerrain(p.terrain);
          if (p.exposure) setExposure(p.exposure);
          if (p.thermal) setThermal(p.thermal);
          if (p.risk) setRisk(p.risk);
          if (p.slippery !== undefined) setSlippery(!!p.slippery);
          if (p.leeward) setLeeward(p.leeward);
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
      JSON.stringify({ pg, pitch, terrain, exposure, thermal, risk, slippery, leeward })
    ).catch(() => {});
  }, [pg, pitch, terrain, exposure, thermal, risk, slippery, leeward, loaded]);

  useEffect(() => {
    const pending = takePending();
    if (!pending) return;
    const p = pending.params || pending;
    if (p && p.pg !== undefined && p.pg !== '') setPg(String(p.pg));
    if (p && p.pitch !== undefined && p.pitch !== '') setPitch(String(p.pitch));
    if (p && p.fetch !== undefined && p.fetch !== '') {
      setLeeward(String(p.fetch));
      setTab('drift');
    }
  }, []);

  let calc = null;
  let err = '';
  try {
    calc = S.evaluate({
      pg: num(pg, NaN),
      pitch: num(pitch, 0),
      terrain,
      exposure,
      thermal,
      risk,
      slippery,
      eaveToRidge: num(span, 0),
    });
  } catch (e) {
    err = e.message || 'check ground load and slope';
  }

  let drift = null;
  try {
    drift = S.stepDrift(num(pg, 0), num(leeward, 0), num(windward, 0), num(clearHeight, 0));
  } catch (e) {
    drift = null;
  }

  const theta = calc ? calc.theta : S.pitchToDegrees(num(pitch, 0));

  useEffect(() => {
    if (calc) {
      publishResult({
        title: 'Balanced snow load',
        value: `${fixed(calc.balanced, 0)} psf`,
        caption: `pg ${fixed(calc.pg, 0)} · ${fixed(calc.theta, 1)}°`,
      });
    }
  }, [calc && calc.balanced, pg, pitch]);

  const explain = () => {
    if (err) return 'Enter the ground snow load for the site. It comes from the ASCE 7 hazard map or your building department, not from an average winter.';
    if (tab === 'drift' && drift) {
      return `Drift governs from the ${drift.governing} side: ${fixed(drift.hd, 2)} ft at ${fixed(drift.gamma, 1)} pcf gives ${fixed(drift.pd, 0)} psf over ${fixed(drift.width, 1)} ft. ${drift.fullHeight ? 'hd hits the clear height, so the drift is treated as full height and the width is capped at 8 ft.' : 'That is below the clear height, so the triangular shape applies.'}`;
    }
    if (tab === 'checks' && calc) {
      const who = calc.pm > calc.ps ? 'the minimum load' : 'the sloped load';
      return `The balanced case is set by ${who}: ${fixed(calc.balanced, 0)} psf. ${calc.rainSurcharge > 0 ? 'The 5 psf rain-on-snow adder is in, because pg is 20 psf or less and the slope is under W/50.' : 'No rain-on-snow adder applies here.'} ${calc.unbalancedRequired ? 'The slope sits in the 1/2:12 to 7:12 band, so §7.6.1 asks for the unbalanced case as well.' : 'Slope is outside the unbalanced band, so the balanced case is the only one required.'}`;
    }
    if (calc) {
      return `${fixed(calc.pg, 0)} psf ground load with Ce ${fixed(calc.ce, 2)}, Ct ${fixed(calc.ct, 2)} and Is ${fixed(calc.is, 1)} gives pf ${fixed(calc.pf, 1)} psf; at ${fixed(calc.theta, 1)}° Cs is ${fixed(calc.cs, 2)}, so ${fixed(calc.ps, 1)} psf.`;
    }
    return 'Fill the fields to see the working.';
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <Text style={styles.title}>SnowLoad</Text>
        <Text style={styles.subtitle}>ASCE 7-16 ch. 7 · balanced, drift, checks</Text>
      </View>
      <Tabs tab={tab} setTab={setTab} />
      <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
        {tab === 'design' ? (
          <View>
            <View style={styles.card}>
              <Field label="Ground snow load pg" value={pg} onChange={setPg} suffix="psf" hint="From the hazard map or the AHJ, not a local average" />
              <Field label="Roof slope" value={pitch} onChange={setPitch} suffix="in 12" hint="4 means 4:12, about 18.4°" />
              <Chips label="Terrain category" items={TERRAINS} value={terrain} onPick={setTerrain} />
              <Chips label="Exposure" items={EXPOSURES} value={exposure} onPick={setExposure} />
              <Chips label="Thermal condition" items={THERMALS} value={thermal} onPick={setThermal} />
              <View style={styles.switchRow}>
                <Text style={styles.label}>Slippery surface (metal, membrane)</Text>
                <Switch
                  value={slippery}
                  onValueChange={setSlippery}
                  trackColor={{ true: T.color.accent, false: T.color.border }}
                />
              </View>
            </View>
            {err ? (
              <View style={styles.card}>
                <Text style={styles.errorTxt}>{err}</Text>
              </View>
            ) : (
              <View>
                <Big
                  value={fixed(calc.balanced, 0)}
                  unit="psf"
                  hint={`${fixed(S.psfToKPa(calc.balanced), 2)} kPa · slope ${fixed(calc.theta, 1)}°`}
                  tone={calc.pm > calc.ps ? 'warn' : undefined}
                />
                <RoofProfile theta={calc.theta} driftFt={drift ? drift.hd : 0} full={drift ? drift.fullHeight : false} />
                <View style={styles.card}>
                  <Row k="Flat roof pf" v={`${fixed(calc.pf, 1)} psf`} note="Eq. 7.3-1" />
                  <Row k="Slope factor Cs" v={fixed(calc.cs, 3)} note={`breakpoint ${fixed(S.slopeBreakpoint(calc.ct, calc.slippery), 1)}°`} />
                  <Row k="Sloped load ps" v={`${fixed(calc.ps, 1)} psf`} note="Eq. 7.4-1" />
                  <Row k="Minimum load pm" v={`${fixed(calc.pm, 0)} psf`} note={calc.pm > 0 ? '§7.3.4, slope under 15°' : 'not required above 15°'} accent={calc.pm > calc.ps} />
                  <Row k="Ce / Ct / Is" v={`${fixed(calc.ce, 2)} / ${fixed(calc.ct, 2)} / ${fixed(calc.is, 1)}`} />
                  <Row k="Unbalanced case" v={calc.unbalancedRequired ? 'required' : 'not required'} note="§7.6.1, 2.38° to 30.26°" accent={calc.unbalancedRequired} />
                </View>
              </View>
            )}
          </View>
        ) : null}

        {tab === 'drift' ? (
          <View>
            <View style={styles.card}>
              <Field label="Upwind fetch, leeward" value={leeward} onChange={setLeeward} suffix="ft" hint="Length of the snow source upwind of the step" />
              <Field label="Upwind fetch, windward" value={windward} onChange={setWindward} suffix="ft" hint="Leave 0 when there is no windward source" />
              <Field label="Clear height at the step" value={clearHeight} onChange={setClearHeight} suffix="ft" hint="0 when the step is taller than the drift" />
            </View>
            {drift ? (
              <View>
                <Big
                  value={fixed(drift.hd, 2)}
                  unit="ft"
                  hint={`${drift.governing} governs · ${fixed(drift.gamma, 1)} pcf · ${fixed(S.pcfToKgM3(drift.gamma), 0)} kg/m³`}
                />
                <View style={styles.card}>
                  <Row k="Leeward hd" v={`${fixed(drift.hdLeeward, 2)} ft`} note={drift.governing === 'leeward' ? 'governing' : 'lower of the two'} />
                  <Row k="Windward hd (0.75×)" v={`${fixed(drift.hdWindward, 2)} ft`} note={drift.governing === 'windward' ? 'governing' : 'lower of the two'} />
                  <Row k="Drift load pd" v={`${fixed(drift.pd, 0)} psf`} note={`${fixed(S.psfToKPa(drift.pd), 2)} kPa, snow density Eq. 7.7-1`} />
                  <Row k="Height used" v={`${fixed(drift.height, 2)} ft`} note={drift.fullHeight ? 'capped at the clear height' : 'full drift height'} />
                  <Row k="Width" v={`${fixed(drift.width, 1)} ft`} note={drift.fullHeight ? '4 hd, min 8 ft, full-height case' : '4 hd'} />
                </View>
                <Text style={styles.footnote}>
                  Use this triangular load on top of the balanced load at the step, parapet or eave overhang. The shape is
                  zero at the far end and pd at the drift, not a uniform strip.
                </Text>
              </View>
            ) : (
              <View style={styles.card}>
                <Text style={styles.errorTxt}>Check the ground load and fetches</Text>
              </View>
            )}
          </View>
        ) : null}

        {tab === 'checks' ? (
          <View>
            <View style={styles.card}>
              <Field label="Eave to ridge, W" value={span} onChange={setSpan} suffix="ft" hint="Only for the rain-on-snow test, θ < W/50" />
              <Chips label="Risk category" items={RISKS.map((r) => ({ id: r, name: `Cat ${r}` }))} value={risk} onPick={setRisk} />
            </View>
            {calc ? (
              <View>
                <Big
                  value={fixed(calc.balanced, 0)}
                  unit="psf"
                  hint={`${fixed(calc.pf, 1)} pf · ${calc.rainSurcharge > 0 ? '+5 rain-on-snow' : 'no rain adder'} · min ${fixed(calc.pm, 0)}`}
                  tone={calc.rainSurcharge > 0 ? 'warn' : undefined}
                />
                <View style={styles.card}>
                  <Row k="Rain-on-snow surcharge" v={calc.rainSurcharge > 0 ? '+5 psf' : '0'} note={`pg ${fixed(calc.pg, 0)}, θ ${fixed(calc.theta, 1)}°, W/50 ${fixed(num(span, 0) / 50, 2)}°`} accent={calc.rainSurcharge > 0} />
                  <Row k="Minimum load pm" v={`${fixed(calc.pm, 0)} psf`} note={calc.pm > 0 ? 'governs when it exceeds ps' : 'not required above 15°'} />
                  <Row k="Controlling case" v={calc.pm > calc.ps ? 'pm' : 'ps'} note="before the rain adder" />
                  <Row k="Balanced, SI" v={`${fixed(calc.si.balanced, 2)} kPa`} />
                  <Row k="pf, SI" v={`${fixed(calc.si.pf, 2)} kPa`} />
                  {drift ? <Row k="Drift pd, SI" v={`${fixed(calc.si.pdKPa, 2)} kPa`} note={`hd ${fixed(calc.si.hdM, 2)} m, width ${fixed(calc.si.widthM, 1)} m`} /> : null}
                  <Row k="Slope" v={`${fixed(calc.theta, 1)}° · ${fixed(S.degreesToPitch(calc.theta), 1)} in 12`} />
                </View>
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>What to hand in</Text>
                  <Text style={styles.checkTxt}>
                    {`Balanced ${fixed(calc.balanced, 0)} psf`}
                    {calc.unbalancedRequired ? `, plus the §7.6.1 unbalanced case` : ''}
                    {drift ? `, plus a drift of ${fixed(drift.pd, 0)} psf over ${fixed(drift.width, 1)} ft` : ''}
                    {`. Surface: ${slippery ? 'slippery' : 'non-slippery'}, ${thermal}, Cat ${risk}.`}
                  </Text>
                </View>
              </View>
            ) : (
              <View style={styles.card}>
                <Text style={styles.errorTxt}>{err || 'Check the design inputs first'}</Text>
              </View>
            )}
          </View>
        ) : null}

        <View style={styles.aiCard}>
          <Text style={styles.cardTitle}>Why this number</Text>
          <Text style={styles.aiTxt}>{explain()}</Text>
          <Text style={styles.aiFoot}>
            Generated on device from this screen's own numbers. Check the figures against the adopted code for the
            project before sealing a drawing.
          </Text>
        </View>
        <Text style={styles.disclaimer}>
          Calculation aid for ASCE 7-16 chapter 7. Not a substitute for the adopted code, the local amendment or a
          licensed engineer's judgment on load combinations.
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
  tabTxtOn: { color: '#04120E' },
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
  chipTxtOn: { color: '#04120E', fontWeight: '700' },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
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
  bigNumber: { color: T.color.text, fontSize: T.type.display, fontWeight: '700' },
  bigUnit: { color: T.color.muted, fontSize: T.type.body, fontWeight: '500' },
  hint: { color: T.color.muted, fontSize: T.type.label, marginTop: 4 },
  section: { marginBottom: T.space.gap },
  roofLine: { flexDirection: 'row', alignItems: 'flex-end' },
  roofTxt: { color: T.color.text, fontSize: T.type.body, fontWeight: '700', marginRight: 8, marginBottom: 4 },
  roofSlope: { flex: 1, height: 2, backgroundColor: T.color.border, marginBottom: 6, marginRight: 6 },
  driftBlob: {
    width: 46,
    backgroundColor: 'rgba(0,209,160,0.22)',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 4,
    borderWidth: 1,
    borderColor: T.color.accent,
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: 3,
  },
  driftTxt: { color: T.color.accent, fontSize: 10, fontWeight: '700' },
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
  statNote: { color: T.color.muted, fontSize: T.type.label, marginTop: 2, textAlign: 'right' },
  checkTxt: { color: T.color.text, fontSize: T.type.body, lineHeight: 22 },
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
