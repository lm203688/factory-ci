import React, { useEffect, useMemo, useState } from 'react';
import {
  Dimensions,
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
import * as S from './src/sprayrate.js';
import { getTokens } from './src/shell/tokens.js';
import { publishResult, takePending } from './src/aios.js';
import { setSpotlightJson } from './modules/aios-shared';

const T = getTokens('dense');
const STORE_KEY = 'sprayrate:v1';
const CHART_W = Dimensions.get('window').width - T.space.page * 2 - T.space.row * 2;
const CHART_H = 132;

const SPACINGS = [
  { id: '15', label: '15 in' },
  { id: '20', label: '20 in' },
  { id: '30', label: '30 in' },
];
const PRESSURES = [
  { id: '30', label: '30 psi' },
  { id: '40', label: '40 psi' },
  { id: '60', label: '60 psi' },
];
const TANKS = [
  { id: '200', label: '200 gal' },
  { id: '300', label: '300 gal' },
  { id: '400', label: '400 gal' },
];
const DEFAULT_MIX = [
  { key: 'm1', productId: 'ams-spray-grade', rate: '12', unit: 'lb/100gal' },
  { key: 'm2', productId: 'glyphosate-41sl', rate: '48', unit: 'floz/ac' },
  { key: 'm3', productId: 'coc-adjuvant', rate: '96', unit: 'floz/100gal' },
];

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
}

function fmt(v, d = 1) {
  return Number.isFinite(v) ? v.toFixed(d) : '—';
}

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

function Chip({ label, active, onPress, dense }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      style={[styles.chip, dense ? styles.chipTight : null, active ? styles.chipActive : null]}>
      <Text style={[styles.chipText, active ? styles.chipTextActive : null]}>{label}</Text>
    </TouchableOpacity>
  );
}

function StatRow({ k, v, note, tone }) {
  return (
    <View style={styles.statRow}>
      <Text style={styles.statKey}>{k}</Text>
      <View style={styles.statRight}>
        <Text style={[styles.statVal, tone === 'warn' ? styles.warn : null, tone === 'danger' ? styles.danger : null]}>{v}</Text>
        {note ? <Text style={styles.statNote}>{note}</Text> : null}
      </View>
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

// 首屏专有图形：喷杆 + 雾滴扇形 + 压力-流量工作点。扇形宽度随压力变化，工作点标在曲线上。
function BoomDiagram({ nozzle, psi, count }) {
  const drawn = Math.min(12, Math.max(6, count || 8));
  const spread = Math.max(14, Math.min(34, 10 + psi * 0.28));
  return (
    <View style={styles.boomWrap}>
      <View style={styles.boomBar} />
      <View style={styles.nozzleRow}>
        {Array.from({ length: drawn }).map((_, i) => (
          <View key={`nz-${i}`} style={styles.nozzleCell}>
            <View style={styles.nozzleTip} />
            <View style={[styles.fan, { borderLeftWidth: spread / 2, borderRightWidth: spread / 2 }]} />
          </View>
        ))}
      </View>
      <Text style={styles.boomCaption}>
        {`${count} nozzle(s) on the boom · ${nozzle ? nozzle.color : '—'} tips · ${fmt(psi, 0)} psi`}
      </Text>
    </View>
  );
}

function FlowCurve({ nozzle, psi }) {
  if (!nozzle) return null;
  const lo = 20;
  const hi = 70;
  const pts = [];
  for (let p = lo; p <= hi; p += 2.5) {
    pts.push({ p, q: S.flowAtPressure({ gpmRated: nozzle.gpm40, psi: p }) });
  }
  const qMax = pts[pts.length - 1].q;
  const x = (p) => ((p - lo) / (hi - lo)) * CHART_W;
  const y = (q) => CHART_H - (q / qMax) * (CHART_H - 12) - 6;
  const cur = { p: psi, q: S.flowAtPressure({ gpmRated: nozzle.gpm40, psi }) };
  return (
    <View style={[styles.chartWrap, { width: CHART_W, height: CHART_H }]}>
      <View style={[styles.windowBand, { left: x(S.PRESSURE_WINDOW.min), width: x(S.PRESSURE_WINDOW.max) - x(S.PRESSURE_WINDOW.min) }]} />
      {pts.slice(0, -1).map((a, i) => {
        const b = pts[i + 1];
        const x1 = x(a.p);
        const y1 = y(a.q);
        const x2 = x(b.p);
        const y2 = y(b.q);
        const len = Math.sqrt((x2 - x1) ** 2 + (y2 - y1) ** 2);
        const ang = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
        // 旋转以 view 中心为原点，所以定位到线段中点再回退半个长度
        return (
          <View
            key={`seg-${i}`}
            style={[
              styles.seg,
              { left: (x1 + x2) / 2 - len / 2, top: (y1 + y2) / 2 - 1, width: len, transform: [{ rotate: `${ang}deg` }] },
            ]}
          />
        );
      })}
      <View style={[styles.point, { left: x(Math.min(hi, Math.max(lo, cur.p))) - 5, top: y(cur.q) - 5 }]} />
      <Text style={styles.chartCaption}>{`${fmt(cur.q, 3)} GPM at ${fmt(cur.p, 0)} psi · window ${S.PRESSURE_WINDOW.min}–${S.PRESSURE_WINDOW.max} psi shaded`}</Text>
    </View>
  );
}

export default function App() {
  const [tab, setTab] = useState('nozzle');
  const [nozzleKey, setNozzleKey] = useState('04');
  const [psi, setPsi] = useState('40');
  const [spacing, setSpacing] = useState('20');
  const [mph, setMph] = useState('8');
  const [targetGpa, setTargetGpa] = useState('15');
  const [boomFt, setBoomFt] = useState('60');
  const [tankGal, setTankGal] = useState('200');
  const [acres, setAcres] = useState('12');
  const [acresSprayed, setAcresSprayed] = useState('6');
  const [mix, setMix] = useState(DEFAULT_MIX);
  const [loaded, setLoaded] = useState(false);
  const [flash, setFlash] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORE_KEY);
        if (raw) {
          const p = JSON.parse(raw);
          if (p.nozzleKey) setNozzleKey(p.nozzleKey);
          if (typeof p.psi === 'string') setPsi(p.psi);
          if (typeof p.spacing === 'string') setSpacing(p.spacing);
          if (typeof p.mph === 'string') setMph(p.mph);
          if (typeof p.targetGpa === 'string') setTargetGpa(p.targetGpa);
          if (typeof p.boomFt === 'string') setBoomFt(p.boomFt);
          if (typeof p.tankGal === 'string') setTankGal(p.tankGal);
          if (typeof p.acres === 'string') setAcres(p.acres);
          if (Array.isArray(p.mix) && p.mix.length) setMix(p.mix);
        }
        const pending = takePending();
        const q = pending && pending.params ? pending.params : pending;
        if (q) {
          if (q.nozzleKey) setNozzleKey(String(q.nozzleKey).replace(/[^0-9]/g, '') || '04');
          if (q.psi) setPsi(String(q.psi));
          if (q.spacingIn) setSpacing(String(q.spacingIn));
          if (q.mph) setMph(String(q.mph));
          if (q.targetGpa) setTargetGpa(String(q.targetGpa));
          if (q.tankGal) setTankGal(String(q.tankGal));
          if (q.acresToSpray) setAcres(String(q.acresToSpray));
          if (q.products) setTab('mix');
          else setTab(q.targetGpa || q.tankGal ? 'tank' : 'nozzle');
        }
      } catch (e) {
        // first launch or unreadable store: defaults are fine
      }
      setLoaded(true);
    })();
  }, []);

  useEffect(() => {
    if (!loaded) return;
    AsyncStorage.setItem(STORE_KEY, JSON.stringify({ nozzleKey, psi, spacing, mph, targetGpa, boomFt, tankGal, acres, mix })).catch(() => {});
  }, [nozzleKey, psi, spacing, mph, targetGpa, boomFt, tankGal, acres, mix, loaded]);

  const nozzle = S.ISO_NOZZLES.find((n) => n.key === nozzleKey) || S.ISO_NOZZLES[5];
  const psiIn = num(psi);
  const spacingIn = num(spacing);
  const mphIn = num(mph);
  const boomIn = num(boomFt) > 0 ? num(boomFt) : 60;
  const tankIn = num(tankGal) > 0 ? num(tankGal) : 200;
  const gpaTargetIn = num(targetGpa);

  const draft = useMemo(() => {
    const out = { error: null };
    const okPsi = Number.isFinite(psiIn) && psiIn > 0;
    const okSpacing = Number.isFinite(spacingIn) && spacingIn > 0;
    const okMph = Number.isFinite(mphIn) && mphIn > 0;
    const okTarget = Number.isFinite(gpaTargetIn) && gpaTargetIn > 0;
    try {
      if (okPsi) out.gpm = S.flowAtPressure({ gpmRated: nozzle.gpm40, psi: psiIn });
      if (okPsi && okSpacing && okMph) {
        out.gpa = S.gpaFromNozzle({ gpm: out.gpm, spacingIn, mph: mphIn });
        out.lha = S.gpaToLPerHa(out.gpa);
        out.acresPerMinute = (mphIn * 88 * boomIn) / 43560;
      }
      if (okSpacing) out.count = S.boomNozzleCount({ boomWidthFt: boomIn, spacingIn });
      if (Number.isFinite(out.gpm) && out.count > 0) {
        out.total = S.totalFlowGpm({ gpmPerNozzle: out.gpm, nozzleCount: out.count });
        out.boomFlowPerMinute = out.total;
        out.tankMinutes = out.total > 0 ? tankIn / out.total : NaN;
      }
      if (okTarget && okSpacing && okMph) {
        out.targetGpm = S.gpmNeeded({ gpa: gpaTargetIn, spacingIn, mph: mphIn });
        out.sel = S.selectNozzle({ targetGpa: gpaTargetIn, mph: mphIn, spacingIn });
      }
      if (okTarget && okSpacing && Number.isFinite(out.gpm)) {
        out.speedForTarget = S.speedForGpa({ gpa: gpaTargetIn, gpm: out.gpm, spacingIn });
      }
      if (okTarget && Number.isFinite(out.targetGpm)) {
        out.psiForTarget = S.pressureForFlow({ gpmRated: nozzle.gpm40, gpm: out.targetGpm });
      }
    } catch (e) {
      out.error = e.message;
    }
    return out;
  }, [nozzle, psiIn, spacingIn, mphIn, boomIn, tankIn, gpaTargetIn]);

  const products = useMemo(
    () =>
      mix
        .map((m) => {
          const lib = S.productById(m.productId);
          if (!lib) return null;
          return {
            name: lib.name,
            form: lib.form,
            chemClass: lib.chemClass,
            rate: num(m.rate),
            unit: m.unit || lib.rate.unit,
            productId: m.productId,
          };
        })
        .filter(Boolean),
    [mix]
  );

  const tankCalc = useMemo(() => {
    const out = { error: null };
    const gpa = draft.gpa;
    if (!Number.isFinite(gpa) || gpa <= 0) {
      return { error: 'Enter a tip, pressure, spacing and speed to get a carrier rate.' };
    }
    out.gpa = gpa;
    try {
      out.perTank = S.acresPerTank({ tankGal: tankIn, gpa });
    } catch (e) {
      out.error = e.message;
    }
    const usable = products.filter((p) => Number.isFinite(p.rate) && p.rate > 0);
    const acresIn = num(acres);
    if (Number.isFinite(acresIn) && acresIn > 0 && Number.isFinite(out.perTank)) {
      try {
        out.tanks = S.tanksNeeded({ acres: acresIn, gpa, tankGal: tankIn });
        out.split = S.tankSplit({ acres: acresIn, gpa, tankGal: tankIn });
      } catch (e) {
        out.error = e.message;
      }
      try {
        out.full = S.mixForAcres({ acres: Math.min(acresIn, out.perTank), gpa, products: usable });
      } catch (e) {
        out.error = e.message;
      }
    }
    const sprayedIn = num(acresSprayed);
    if (Number.isFinite(sprayedIn)) {
      try {
        out.topUp = S.refillTopUp({ tankGal: tankIn, gpa, acresSprayed: sprayedIn, products: usable });
      } catch (e) {
        out.error = e.message;
      }
    }
    return out;
  }, [draft.gpa, tankIn, acres, acresSprayed, products]);

  const mixPlan = useMemo(() => {
    try {
      return { data: S.mixSequence(products), error: null };
    } catch (e) {
      return { data: null, error: e.message };
    }
  }, [products]);

  useEffect(() => {
    if (!loaded || !Number.isFinite(draft.gpa)) return;
    (async () => {
      try {
        await publishResult({
          title: 'SprayMath',
          value: `${fmt(draft.gpa, 1)} GPA · ${nozzle.color} @ ${fmt(psiIn, 0)} psi`,
        });
      } catch (e) {
        // widget bridge missing: silent
      }
    })();
  }, [loaded, draft.gpa, nozzle.color, psiIn]);

  const saveMix = () => {
    if (!products.length) return;
    const d = mixPlan.data;
    setFlash('Saved');
    setTimeout(() => setFlash(''), 1500);
    (async () => {
      try {
        await setSpotlightJson([
          {
            kind: 'spraymix',
            id: String(Date.now()),
            summary: `${products.length} products · ${d && d.needsJarTest ? 'jar test' : 'no jar test'} · ${fmt(draft.gpa, 1)} GPA`,
          },
        ]);
      } catch (e) {
        // spotlight bridge missing: the mix is still on screen
      }
    })();
  };

  const setMixRow = (idx, key, value) => {
    setMix((prev) => prev.map((m, i) => (i === idx ? { ...m, [key]: value } : m)));
  };
  const addMixRow = () => {
    const used = new Set(mix.map((m) => m.productId));
    const next = S.PRODUCT_LIBRARY.find((p) => !used.has(p.id));
    if (!next) return;
    setMix((prev) => [...prev, { key: `m${Date.now()}`, productId: next.id, rate: String(next.rate.typical), unit: next.rate.unit }]);
  };
  const removeMixRow = (idx) => {
    setMix((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
  };

  const sel = draft.sel;
  const pressureOk = psiIn >= S.PRESSURE_WINDOW.min && psiIn <= S.PRESSURE_WINDOW.max;

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <Text style={styles.title}>SprayMath</Text>
        <Text style={styles.sub}>GPA, nozzle choice and tank mix — before the pump runs</Text>
      </View>

      <View style={styles.tabs}>
        {[
          ['nozzle', 'Nozzle'],
          ['tank', 'Tank'],
          ['mix', 'Mix order'],
        ].map(([id, label]) => (
          <Chip key={id} label={label} active={tab === id} onPress={() => setTab(id)} />
        ))}
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollBody}>
        {tab === 'nozzle' ? (
          <>
            <Section title="Output">
              <Text style={styles.bigNumber}>{Number.isFinite(draft.gpa) ? fmt(draft.gpa, 1) : '—'}</Text>
              <Text style={styles.bigUnit}>{`GPA · ${Number.isFinite(draft.lha) ? fmt(draft.lha, 0) : '—'} L/ha`}</Text>
              {draft.error ? <Text style={styles.error}>{draft.error}</Text> : null}
              <BoomDiagram nozzle={nozzle} psi={Number.isFinite(psiIn) ? psiIn : 40} count={draft.count || 0} />
            </Section>

            <Section title="Nozzle">
              <Text style={styles.footnote}>ISO 10625 colour code, rated flow at 40 psi. Tap the colour you have on the boom.</Text>
              <View style={styles.chipRow}>
                {S.ISO_NOZZLES.map((n) => (
                  <Chip
                    key={n.key}
                    dense
                    label={`${n.key} ${n.color}`}
                    active={nozzleKey === n.key}
                    onPress={() => setNozzleKey(n.key)}
                  />
                ))}
              </View>
              <View style={styles.chipRow}>
                {PRESSURES.map((p) => (
                  <Chip key={p.id} dense label={p.label} active={psi === p.id} onPress={() => setPsi(p.id)} />
                ))}
              </View>
              <Field label="Running pressure" value={psi} onChange={setPsi} suffix="psi" />
              <FlowCurve nozzle={nozzle} psi={Number.isFinite(psiIn) ? psiIn : 40} />
              {pressureOk ? null : (
                <Text style={styles.error}>{`Outside the 30–60 psi working window: coarse droplets below, drift and wear above.`}</Text>
              )}
            </Section>

            <Section title="Speed and spacing">
              <View style={styles.chipRow}>
                {SPACINGS.map((s) => (
                  <Chip key={s.id} dense label={s.label} active={spacing === s.id} onPress={() => setSpacing(s.id)} />
                ))}
              </View>
              <View style={styles.twoCol}>
                <Field label="Nozzle spacing" value={spacing} onChange={setSpacing} suffix="in" />
                <Field label="Ground speed" value={mph} onChange={setMph} suffix="mph" />
              </View>
              <Field label="Boom width" value={boomFt} onChange={setBoomFt} suffix="ft" hint="Used for nozzle count and pump flow only." />
              <View style={styles.statBlock}>
                <StatRow k="Flow per nozzle" v={`${fmt(draft.gpm, 3)} GPM`} />
                <StatRow k="Nozzles on boom" v={`${draft.count || 0}`} />
                <StatRow k="Pump flow needed" v={`${fmt(draft.total, 2)} GPM`} note={`${fmt(draft.boomFlowPerMinute, 2)} GPM total`} />
                <StatRow k="Acres per minute" v={`${fmt(draft.acresPerMinute, 2)}`} />
                <StatRow k="Tank lasts" v={Number.isFinite(draft.tankMinutes) ? `${fmt(draft.tankMinutes, 0)} min` : '—'} />
              </View>
            </Section>

            <Section title="Hit a target GPA">
              <View style={styles.twoCol}>
                <Field label="Target GPA" value={targetGpa} onChange={setTargetGpa} suffix="GPA" />
              </View>
              <View style={styles.statBlock}>
                <StatRow k="Flow needed" v={`${fmt(draft.targetGpm, 3)} GPM`} />
                <StatRow k="Speed to hold it" v={Number.isFinite(draft.speedForTarget) ? `${fmt(draft.speedForTarget, 1)} mph` : '—'} />
                <StatRow
                  k={`Pressure to hold it (${nozzle.key})`}
                  v={Number.isFinite(draft.psiForTarget) ? `${fmt(draft.psiForTarget, 1)} psi` : '—'}
                  tone={Number.isFinite(draft.psiForTarget) && (draft.psiForTarget < S.PRESSURE_WINDOW.min || draft.psiForTarget > S.PRESSURE_WINDOW.max) ? 'warn' : null}
                />
                <StatRow
                  k="Best ISO tip"
                  v={sel && sel.best ? `${sel.best.key} ${sel.best.color} @ ${fmt(sel.best.psi, 0)} psi` : 'none in window'}
                  note={sel && sel.closest ? `closest ${sel.closest.key} would need ${fmt(sel.closest.psi, 0)} psi (${sel.closest.side})` : null}
                  tone={sel && !sel.best ? 'danger' : null}
                />
              </View>
              <Text style={styles.footnote}>
                Pressure follows the square-root law on the rated tip. Changing tips is the honest fix; twisting pressure past the
                window only trades one problem for another.
              </Text>
            </Section>

            <Text style={styles.disclaimer}>
              Numbers are arithmetic on the tip rating you selected. Check one boom section against a timed jar before you trust the
              whole tank.
            </Text>
          </>
        ) : null}

        {tab === 'tank' ? (
          <>
            <Section title="Tank">
              <View style={styles.chipRow}>
                {TANKS.map((t) => (
                  <Chip key={t.id} dense label={t.label} active={tankGal === t.id} onPress={() => setTankGal(t.id)} />
                ))}
              </View>
              <View style={styles.twoCol}>
                <Field label="Tank size" value={tankGal} onChange={setTankGal} suffix="gal" />
                <Field label="Acres to spray" value={acres} onChange={setAcres} suffix="ac" />
              </View>
              <View style={styles.statBlock}>
                <StatRow k="Carrier rate" v={`${fmt(tankCalc.gpa, 1)} GPA`} note={`${fmt(draft.lha, 0)} L/ha`} />
                <StatRow k="One tank covers" v={Number.isFinite(tankCalc.perTank) ? `${fmt(tankCalc.perTank, 2)} ac` : '—'} />
                <StatRow k="Tanks for the job" v={tankCalc.tanks != null ? `${tankCalc.tanks}` : '—'} />
                <StatRow
                  k="Split"
                  v={
                    tankCalc.split
                      ? tankCalc.split.fullTanks > 0
                        ? `${tankCalc.split.fullTanks} full + ${fmt(tankCalc.split.lastWaterGal, 0)} gal`
                        : `${fmt(tankCalc.split.lastWaterGal, 0)} gal in one load`
                      : '—'
                  }
                  note={tankCalc.split ? `last load covers ${fmt(tankCalc.split.lastAcres, 1)} ac · ${fmt(tankCalc.split.totalWaterGal, 0)} gal total` : null}
                />
              </View>
            </Section>

            <Section title="Load sheet for these acres">
              {tankCalc.error ? <Text style={styles.error}>{tankCalc.error}</Text> : null}
              {tankCalc.full ? (
                <>
                  <StatRow k="Water" v={`${fmt(tankCalc.full.waterGal, 0)} gal`} />
                  {tankCalc.full.items.map((it, i) => (
                    <StatRow key={`full-${i}`} k={it.name} v={`${fmt(it.amount, 2)} ${it.unit}`} />
                  ))}
                  <Text style={styles.footnote}>
                    Dry products take up volume: this sheet fills to the tank mark with water first, then adds product. Do not top to
                    the mark after the powders are in.
                  </Text>
                </>
              ) : (
                <Text style={styles.hint}>Enter acres and a carrier rate to get a load sheet.</Text>
              )}
            </Section>

            <Section title="Top up after spraying">
              <Field label="Acres already sprayed from this tank" value={acresSprayed} onChange={setAcresSprayed} suffix="ac" />
              {tankCalc.topUp ? (
                <View style={styles.statBlock}>
                  <StatRow k="Water to add" v={`${fmt(tankCalc.topUp.waterToAddGal, 0)} gal`} />
                  <StatRow k="Covers next" v={`${fmt(tankCalc.topUp.acresAdded, 2)} ac`} />
                  {tankCalc.topUp.items.map((it, i) => (
                    <StatRow key={`top-${i}`} k={it.name} v={`${fmt(it.amount, 2)} ${it.unit}`} />
                  ))}
                </View>
              ) : null}
              <Text style={styles.footnote}>
                Refill math adds product only for the water that is actually going back in, so a partly used tank does not get a
                full-strength load by accident.
              </Text>
            </Section>

            <Text style={styles.disclaimer}>
              Product amounts follow the rates you typed, not any label. Read the label on the jug in your hand; this sheet does not
              replace it.
            </Text>
          </>
        ) : null}

        {tab === 'mix' ? (
          <>
            <Section title="Products in the tank">
              {mix.map((m, idx) => {
                const lib = S.productById(m.productId);
                return (
                  <View key={m.key} style={styles.mixRow}>
                    <View style={styles.mixHead}>
                      <Text style={styles.mixName}>{lib ? lib.name : '—'}</Text>
                      {mix.length > 1 ? (
                        <TouchableOpacity onPress={() => removeMixRow(idx)}>
                          <Text style={styles.remove}>remove</Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                    <Text style={styles.mixForm}>{lib ? S.FORM_LABELS[lib.form] : ''}</Text>
                    <Field label="Rate" value={m.rate} onChange={(v) => setMixRow(idx, 'rate', v)} suffix={m.unit} />
                    {lib ? (
                      <Text style={styles.footnote}>{`planning range ${lib.rate.min}–${lib.rate.max} ${lib.rate.unit}`}</Text>
                    ) : null}
                  </View>
                );
              })}
              <TouchableOpacity style={styles.addBtn} onPress={addMixRow}>
                <Text style={styles.addText}>+ add product</Text>
              </TouchableOpacity>
            </Section>

            <Section title="Add in this order">
              {mixPlan.error ? <Text style={styles.error}>{mixPlan.error}</Text> : null}
              {mixPlan.data && mixPlan.data.steps.length ? (
                mixPlan.data.steps.map((s) => (
                  <View key={`step-${s.step}`} style={styles.stepRow}>
                    <Text style={styles.stepNo}>{`${s.step}`}</Text>
                    <View style={styles.stepBody}>
                      <Text style={styles.stepName}>{s.name}</Text>
                      <Text style={styles.stepGroup}>{s.group}</Text>
                    </View>
                  </View>
                ))
              ) : (
                <Text style={styles.hint}>Add at least one product.</Text>
              )}
              <Text style={styles.footnote}>
                Water conditioner first, then dry formulations, suspensions, emulsifiable concentrates, soluble liquids, adjuvants
                and oils last. Half-fill with water, keep agitation on, add each product only after the previous one is fully mixed.
              </Text>
            </Section>

            {mixPlan.data && mixPlan.data.needsJarTest ? (
              <Section title="Jar test first">
                <Text style={styles.warnText}>This combination needs a jar test before it goes in the tank.</Text>
                {mixPlan.data.warnings.map((w, i) => (
                  <Text key={`w-${i}`} style={styles.footnote}>{`· ${w}`}</Text>
                ))}
              </Section>
            ) : (
              <Section title="Jar test">
                <Text style={styles.hint}>No jar-test flag on this combination.</Text>
                {mixPlan.data ? mixPlan.data.warnings.map((w, i) => <Text key={`w2-${i}`} style={styles.footnote}>{`· ${w}`}</Text>) : null}
              </Section>
            )}

            <Section title="Rate check">
              {products.map((p) => {
                const chk = S.checkRateAgainstReference({ productId: p.productId, rate: p.rate, unit: p.unit });
                return (
                  <View key={`chk-${p.productId}`} style={styles.statRow}>
                    <Text style={styles.statKey}>{p.name}</Text>
                    <Text style={[styles.statVal, chk.inRange === false ? styles.warn : null]}>
                      {chk.inRange === false ? 'outside plan' : chk.inRange ? 'in plan' : 'not checked'}
                    </Text>
                  </View>
                );
              })}
              <Text style={styles.footnote}>
                Planning ranges are for tank sizing only. The label on the jug always wins; state or crop restrictions can be tighter
                than the label.
              </Text>
            </Section>

            <View style={styles.saveRow}>
              <TouchableOpacity style={styles.saveBtn} onPress={saveMix}>
                <Text style={styles.saveText}>Save mix</Text>
              </TouchableOpacity>
              <Text style={styles.footnote}>{flash}</Text>
            </View>

            <Text style={styles.disclaimer}>
              Not a spray recommendation. Mixing order and jar-test flags are handling mechanics, not agronomy: confirm rates,
              surfactants and intervals against the label and your state extension guidance before you fill the tank.
            </Text>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: T.color.bg },
  header: { paddingHorizontal: T.space.page, paddingTop: 14, paddingBottom: 6 },
  title: { color: T.color.text, fontSize: T.type.title, fontWeight: '700' },
  sub: { color: T.color.muted, fontSize: T.type.label, marginTop: 4 },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: T.space.page, paddingVertical: 10, gap: 8 },
  chip: { paddingVertical: 8, paddingHorizontal: 13, borderRadius: T.radius.chip, borderWidth: 1, borderColor: T.color.border },
  chipTight: { paddingVertical: 6, paddingHorizontal: 10 },
  chipActive: { backgroundColor: T.color.accent, borderColor: T.color.accent },
  chipText: { color: T.color.text, fontSize: T.type.body, fontWeight: '600' },
  chipTextActive: { color: '#0B0F14' },
  scroll: { flex: 1 },
  scrollBody: { padding: T.space.page, paddingBottom: 56, gap: T.space.gap },
  card: {
    backgroundColor: T.color.surface,
    borderColor: T.color.border,
    borderWidth: 1,
    borderRadius: T.radius.card,
    padding: T.space.row,
    gap: 10,
  },
  sectionTitle: { color: T.color.text, fontSize: T.type.body, fontWeight: '700' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  twoCol: { flexDirection: 'row', gap: 10, alignItems: 'flex-end' },
  field: { flex: 1, gap: 4 },
  label: { color: T.color.muted, fontSize: T.type.label },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: T.color.border,
    borderRadius: T.radius.button,
    paddingHorizontal: 10,
  },
  input: { flex: 1, color: T.color.text, fontSize: T.type.body, paddingVertical: 9 },
  suffix: { color: T.color.muted, fontSize: T.type.label, marginLeft: 6 },
  footnote: { color: T.color.muted, fontSize: T.type.label, lineHeight: 16 },
  hint: { color: T.color.muted, fontSize: T.type.body, lineHeight: 20 },
  error: { color: T.color.danger, fontSize: T.type.body, lineHeight: 20 },
  warn: { color: T.color.warn },
  danger: { color: T.color.danger },
  warnText: { color: T.color.warn, fontSize: T.type.body, fontWeight: '700', lineHeight: 20 },
  bigNumber: { color: T.color.text, fontSize: T.type.display, fontWeight: '700' },
  bigUnit: { color: T.color.accent, fontSize: T.type.body, fontWeight: '700', marginTop: -6 },
  boomWrap: { alignSelf: 'stretch', marginTop: 6 },
  boomBar: { height: 4, backgroundColor: '#2C3542', borderRadius: 2, marginHorizontal: 6 },
  nozzleRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 },
  nozzleCell: { alignItems: 'center', width: 18 },
  nozzleTip: { width: 6, height: 8, backgroundColor: '#4DA3FF', borderRadius: 2 },
  fan: {
    width: 0,
    height: 0,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopWidth: 26,
    borderTopColor: 'rgba(77,163,255,0.28)',
  },
  boomCaption: { color: T.color.muted, fontSize: T.type.label, textAlign: 'center', marginTop: 8 },
  chartWrap: { alignSelf: 'center', marginTop: 4 },
  windowBand: { position: 'absolute', top: 0, bottom: 18, backgroundColor: 'rgba(77,163,255,0.10)' },
  seg: { position: 'absolute', height: 2, backgroundColor: 'rgba(232,237,244,0.55)' },
  point: { position: 'absolute', width: 10, height: 10, borderRadius: 5, backgroundColor: T.color.accent },
  chartCaption: { position: 'absolute', bottom: 0, left: 0, right: 0, color: T.color.muted, fontSize: T.type.label, textAlign: 'center' },
  statBlock: { gap: 6, marginTop: 6 },
  statRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  statKey: { color: T.color.muted, fontSize: T.type.label, flex: 1 },
  statRight: { alignItems: 'flex-end' },
  statVal: { color: T.color.text, fontSize: T.type.body, fontWeight: '600' },
  statNote: { color: T.color.muted, fontSize: T.type.label },
  mixRow: { gap: 6, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: T.color.border },
  mixHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  mixName: { color: T.color.text, fontSize: T.type.body, fontWeight: '700' },
  mixForm: { color: T.color.accent, fontSize: T.type.label },
  remove: { color: T.color.danger, fontSize: T.type.label },
  addBtn: { paddingVertical: 8 },
  addText: { color: T.color.accent, fontSize: T.type.body, fontWeight: '700' },
  stepRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: T.color.border },
  stepNo: {
    color: '#0B0F14',
    backgroundColor: T.color.accent,
    width: 20,
    height: 20,
    borderRadius: 10,
    textAlign: 'center',
    fontSize: T.type.label,
    fontWeight: '700',
    overflow: 'hidden',
  },
  stepBody: { flex: 1, gap: 2 },
  stepName: { color: T.color.text, fontSize: T.type.body, fontWeight: '600' },
  stepGroup: { color: T.color.muted, fontSize: T.type.label },
  saveRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  saveBtn: { backgroundColor: T.color.accent, borderRadius: T.radius.button, paddingVertical: 10, paddingHorizontal: 16 },
  saveText: { color: '#0B0F14', fontSize: T.type.body, fontWeight: '700' },
  disclaimer: { color: T.color.muted, fontSize: T.type.label, lineHeight: 18, marginTop: 4 },
});
