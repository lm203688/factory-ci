import React, { useEffect, useState } from 'react';
import {
  Animated,
  Easing,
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
import * as W from './src/wellhead.js';
import { publishResult, takePending } from './src/aios.js';
import { startWellHeadDemo } from './src/demo.js';
import { getTokens } from './src/shell/tokens.js';

const T = getTokens('water');
const STORE_KEY = 'wellhead:v1';

const PIPES = [
  { id: 'pvc40', name: 'PVC Sch 40' },
  { id: 'pvc80', name: 'PVC Sch 80' },
  { id: 'pe11', name: 'PE DR 11' },
];
const PUMPS = Object.keys(W.PUMPS).map((id) => ({ id, name: W.PUMPS[id].label }));

const num = (v, fallback) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

// Capture-build only. simctl recordVideo emits a frame only when the screen
// content changes, so a mostly-static demo records at 2-3 fps (a slideshow).
// A barely visible moving hairline keeps the display refreshing every frame,
// which is what makes the review recording look like a real screen recording.
// It is never rendered in the submitted build (demo flag is capture-only).
function DemoPulse() {
  const v = React.useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.loop(
      Animated.timing(v, {
        toValue: 1,
        duration: 2000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    ).start();
  }, [v]);
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: 0,
        bottom: 0,
        width: 120,
        height: 1,
        backgroundColor: 'rgba(255,255,255,0.06)',
        transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [-120, 402] }) }],
      }}
    />
  );
}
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

function Chips({ label, items, value, onPick, wrap }) {
  return (
    <View style={styles.chipBlock}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.chipWrap, wrap ? null : styles.chipRow]}>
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

// 井筒剖面：动水位线、泵位置、地面与出水管，全部按井深归一化定位
function WellSection({ wellDepth, level, setting }) {
  const depth = Math.max(1, wellDepth || 200);
  const pct = (ft) => `${Math.max(0, Math.min(100, (ft / depth) * 100))}%`;
  return (
    <View style={styles.section}>
      <View style={styles.wellHead}>
        <Text style={styles.wellLabel}>well head</Text>
        <View style={styles.discharge} />
        <Text style={styles.wellLabel}>to house</Text>
      </View>
      <View style={styles.casing}>
        <View style={[styles.waterColumn, { top: pct(level) }]} />
        <View style={[styles.levelLine, { top: pct(level) }]} />
        <Text style={[styles.levelTxt, { top: pct(level) }]}>{fixed(level, 0)} ft</Text>
        {setting > 0 ? (
          <View style={[styles.pumpBlock, { top: pct(setting) }]}>
            <Text style={styles.pumpTxt}>pump</Text>
          </View>
        ) : null}
        <Text style={[styles.depthTxt, { bottom: 2 }]}>{fixed(depth, 0)} ft TD</Text>
      </View>
      <View style={styles.sectionLegend}>
        <Text style={styles.legendItem}>{`drawdown level ${fixed(level, 0)} ft`}</Text>
        <Text style={styles.legendItem}>pump set {fixed(setting || 0, 0)} ft</Text>
      </View>
    </View>
  );
}

// 泵曲线 vs 系统曲线：两条按流量采样的柱，交点所在那一档高亮
function PumpChart({ input, curveId, point }) {
  const curve = W.pumpCurve(curveId);
  const qMax = W.pumpZeroFlow(curve);
  const steps = 10;
  const scale = curve.shutoffHeadFt;
  const cols = [];
  for (let i = 0; i <= steps; i++) {
    const q = (qMax * i) / steps;
    const pumpH = W.pumpHeadFt(curve, q);
    const sysH = W.systemHeadFn(input)(q);
    cols.push({ q, pumpH, sysH });
  }
  const hit = point && point.feasible ? cols.reduce((best, c) => (Math.abs(c.q - point.qGpm) < Math.abs(best.q - point.qGpm) ? c : best), cols[0]) : null;
  return (
    <View style={styles.section}>
      <View style={styles.chart}>
        {cols.map((c, i) => (
          <View key={`c${i}`} style={styles.chartCol}>
            <View style={styles.chartBars}>
              <View style={[styles.chartBarPump, { height: `${Math.min(100, (c.pumpH / scale) * 100)}%` }]} />
              <View style={[styles.chartBarSys, { height: `${Math.min(100, (c.sysH / scale) * 100)}%` }]} />
            </View>
            {hit && hit.q === c.q ? <View style={styles.chartDot} /> : <View style={styles.chartDotEmpty} />}
          </View>
        ))}
      </View>
      <View style={styles.sectionLegend}>
        <Text style={styles.legendItem}>orange: pump curve · teal: system curve</Text>
        <Text style={styles.legendItem}>{`0 → ${fixed(qMax, 0)} gpm`}</Text>
      </View>
    </View>
  );
}

function Tabs({ tab, setTab }) {
  const items = [
    { id: 'head', name: 'Head' },
    { id: 'flow', name: 'Flow' },
    { id: 'tank', name: 'Tank' },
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
  const [tab, setTab] = useState('head');

  const [level, setLevel] = useState('120');
  const [rise, setRise] = useState('10');
  const [pressure, setPressure] = useState('40');
  const [pipeType, setPipeType] = useState('pvc40');
  const [pipeSize, setPipeSize] = useState('1');
  const [pipeLen, setPipeLen] = useState('220');
  const [pumpId, setPumpId] = useState('p15');
  const [demand, setDemand] = useState('5');
  const [tankGal, setTankGal] = useState('44');
  const [cutIn, setCutIn] = useState('30');
  const [cutOut, setCutOut] = useState('50');
  const [precharge, setPrecharge] = useState('28');
  const [setting, setSetting] = useState('205');
  const [wellDepth, setWellDepth] = useState('260');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORE_KEY);
        if (raw) {
          const p = JSON.parse(raw);
          if (p.level) setLevel(p.level);
          if (p.rise) setRise(p.rise);
          if (p.pressure) setPressure(p.pressure);
          if (p.pipeType) setPipeType(p.pipeType);
          if (p.pipeSize) setPipeSize(p.pipeSize);
          if (p.pipeLen) setPipeLen(p.pipeLen);
          if (p.pumpId) setPumpId(p.pumpId);
          if (p.tankGal) setTankGal(p.tankGal);
          if (p.cutIn) setCutIn(p.cutIn);
          if (p.cutOut) setCutOut(p.cutOut);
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
      JSON.stringify({ level, rise, pressure, pipeType, pipeSize, pipeLen, pumpId, tankGal, cutIn, cutOut })
    ).catch(() => {});
  }, [level, rise, pressure, pipeType, pipeSize, pipeLen, pumpId, tankGal, cutIn, cutOut, loaded]);

  useEffect(() => {
    const pending = takePending();
    if (!pending) return;
    const p = pending.params || pending;
    if (p && p.pumpingLevel !== undefined && p.pumpingLevel !== '') setLevel(String(p.pumpingLevel));
    if (p && p.pressure !== undefined && p.pressure !== '') setPressure(String(p.pressure));
    if (p && p.pumpId !== undefined && p.pumpId !== '') setPumpId(String(p.pumpId));
  }, []);

  useEffect(() => {
    if (process.env.EXPO_PUBLIC_DEMO !== '1') return;
    startWellHeadDemo({
      setTab,
      setLevel,
      setRise,
      setPressure,
      setPipeLen,
      setPumpId,
      setSetting,
      setWellDepth,
      setTankGal,
      setCutIn,
      setCutOut,
    });
  }, []);

  useEffect(() => {
    const sizes = W.PIPE_IDS[pipeType] ? Object.keys(W.PIPE_IDS[pipeType]) : [];
    if (sizes.length && !sizes.includes(pipeSize)) setPipeSize(sizes[0]);
  }, [pipeType, pipeSize]);

  const input = {
    pumpingLevelFt: num(level, 120),
    riseFt: num(rise, 0),
    pressurePsi: num(pressure, 40),
    pipeType,
    pipeSize,
    pipeLengthFt: num(pipeLen, num(level, 120) + num(rise, 0)),
    demandGpm: num(demand, 5),
  };

  let calc = null;
  let err = '';
  try {
    calc = W.analyze({
      ...input,
      pumpId,
      tankGal: num(tankGal, 0) > 0 ? num(tankGal, 0) : undefined,
      cutInPsi: num(cutIn, 30),
      cutOutPsi: num(cutOut, 50),
      prechargePsi: num(precharge, num(cutIn, 30) - 2),
      settingDepthFt: num(setting, 0) > 0 ? num(setting, 0) : undefined,
      wellDepthFt: num(wellDepth, 0) > 0 ? num(wellDepth, 0) : undefined,
    });
  } catch (e) {
    err = e.message || 'check the levels, pressure and pipe';
  }

  useEffect(() => {
    if (calc) {
      publishResult({
        title: 'Total dynamic head',
        value: `${fixed(calc.tdhFt, 0)} ft`,
        caption: `${fixed(calc.qGpm, 1)} gpm · ${fixed(calc.pressureFt, 0)} ft from pressure`,
      });
    }
  }, [calc && calc.tdhFt, calc && calc.qGpm]);

  const sizes = W.PIPE_IDS[pipeType] ? Object.keys(W.PIPE_IDS[pipeType]) : [];
  const tankBad = calc && calc.tank && calc.tank.cyclesPerHour > 6;
  let suggested = null;
  if (calc && calc.tank) {
    try {
      suggested = W.requiredTankGal({
        pumpGpm: calc.qGpm,
        demandGpm: num(demand, 5),
        maxCycles: 6,
        prechargePsi: num(precharge, num(cutIn, 30) - 2),
        cutInPsi: num(cutIn, 30),
        cutOutPsi: num(cutOut, 50),
      });
    } catch (e) {
      suggested = null;
    }
  }

  const explain = () => {
    if (err) return 'Enter the pumping water level, the rise to the discharge point, the tank pressure and the pipe run. The head a pump must produce is lift plus pressure plus friction, never just the depth.';
    if (tab === 'flow') {
      if (!calc) return 'Fill the Head tab first.';
      if (!calc.qGpm) return 'The static head is already above this pump shutoff head: on this curve there is no operating point, so nothing flows. Go up a series or drop the pressure setting.';
      const gapv = calc.qGpm - num(demand, 5);
      return `On this curve the pump settles at ${fixed(calc.qGpm, 1)} gpm at ${fixed(calc.tdhFt, 0)} ft of head, which is ${gapv >= 0 ? `${fixed(gapv, 1)} gpm above` : `${fixed(-gapv, 1)} gpm short of`} the ${fixed(num(demand, 5), 1)} gpm demand. ${calc.frictionShare > 0.12 ? `Friction is already ${fixed(calc.frictionShare * 100, 0)}% of the total head, so the pipe is costing you flow: one size up usually pays for itself.` : 'Friction is a modest share of the head here, so the pump series and the pressure setting are what set the flow.'}`;
    }
    if (tab === 'tank') {
      if (!calc || !calc.tank) return 'Set a tank volume in the Tank tab to see drawdown and cycling.';
      const cyc = calc.tank.cyclesPerHour;
      return `A ${fixed(calc.tank.tankGal, 0)} gal tank between ${fixed(calc.tank.cutInPsi, 0)} and ${fixed(calc.tank.cutOutPsi, 0)} psi gives ${fixed(calc.tank.drawdownGal, 1)} gal of drawdown. At ${fixed(calc.qGpm, 1)} gpm against ${fixed(num(demand, 5), 1)} gpm draw, the pump runs and rests often enough to start ${fixed(cyc, 1)} times an hour. ${cyc > 6 ? `That is hard on the motor: about ${fixed(suggested ? suggested.tankGal : 0, 0)} gal of tank, or a wider pressure band, brings it under six.` : 'That is inside the usual six-per-hour target, so the tank is sized right for this pump.'}`;
    }
    if (calc) {
      return `Lift is ${fixed(calc.liftFt, 1)} ft and the ${fixed(num(pressure, 40), 0)} psi switch adds ${fixed(calc.pressureFt, 1)} ft of head, then ${fixed(calc.frictionFt, 1)} ft of friction on ${fixed(num(pipeLen, 0), 0)} ft of ${pipeSize} in pipe. Total ${fixed(calc.tdhFt, 0)} ft. ${calc.qGpm ? `Against this system the ${W.PUMPS[pumpId].label} settles at ${fixed(calc.qGpm, 1)} gpm.` : 'This head is past the pump shutoff, so it would run dry.'}`;
    }
    return 'Fill the fields to see the working.';
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      {process.env.EXPO_PUBLIC_DEMO === '1' ? <DemoPulse /> : null}
      <View style={styles.header}>
        <Text style={styles.title}>WellHead</Text>
        <Text style={styles.subtitle}>Well pump head, operating point, pressure tank</Text>
      </View>
      <Tabs tab={tab} setTab={setTab} />
      <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
        {tab === 'head' ? (
          <View>
            <View style={styles.card}>
              <Field label="Pumping (drawdown) water level" value={level} onChange={setLevel} suffix="ft" hint="Level while the pump is running, not the static level" />
              <Field label="Rise to the discharge point" value={rise} onChange={setRise} suffix="ft" hint="Height from the well head up to where the water lands" />
              <Field label="Pressure switch setting" value={pressure} onChange={setPressure} suffix="psi" hint="Cut-in pressure of the system, not the tank precharge" />
              <Chips label="Pipe" items={PIPES} value={pipeType} onPick={setPipeType} />
              <Chips label="Pipe size" items={sizes.map((s) => ({ id: s, name: `${s} in` }))} value={pipeSize} onPick={setPipeSize} wrap />
              <Field label="Pipe length, pump to discharge" value={pipeLen} onChange={setPipeLen} suffix="ft" hint="Drop pipe plus the run to the house" />
              <Chips label="Pump series" items={PUMPS} value={pumpId} onPick={setPumpId} wrap />
            </View>
            {err ? (
              <View style={styles.card}>
                <Text style={styles.errorTxt}>{err}</Text>
              </View>
            ) : (
              <View>
                <Big
                  value={fixed(calc.tdhFt, 0)}
                  unit="ft TDH"
                  hint={`${fixed(calc.si.tdhM, 1)} m · lift ${fixed(calc.liftFt, 0)} + pressure ${fixed(calc.pressureFt, 0)} + friction ${fixed(calc.frictionFt, 0)}`}
                  tone={calc.frictionShare > 0.2 ? 'warn' : undefined}
                />
                <WellSection wellDepth={num(wellDepth, 260)} level={calc.pumpingLevelFt} setting={num(setting, 0)} />
                <View style={styles.card}>
                  <Row k="Lift, level plus rise" v={`${fixed(calc.liftFt, 0)} ft`} note={`${fixed(calc.pumpingLevelFt, 0)} ft water + ${fixed(num(rise, 0), 0)} ft rise`} />
                  <Row k="Pressure head" v={`${fixed(calc.pressureFt, 0)} ft`} note={`${fixed(num(pressure, 0), 0)} psi × 2.309`} />
                  <Row k="Friction at this flow" v={`${fixed(calc.frictionFt, 1)} ft`} note={`${pipeSize} in ${pipeType}, ${fixed(num(pipeLen, 0), 0)} ft`} accent={calc.frictionShare > 0.12} />
                  <Row k="Friction share of head" v={`${fixed(calc.frictionShare * 100, 0)} %`} note="over 12% means the pipe is costing flow" />
                </View>
              </View>
            )}
          </View>
        ) : null}

        {tab === 'flow' ? (
          <View>
            {calc ? (
              <View>
                <Big
                  value={fixed(calc.qGpm, 1)}
                  unit="gpm"
                  hint={`${fixed(calc.si.qLpm, 0)} L/min · ${fixed(calc.si.qM3h, 1)} m³/h at ${fixed(calc.tdhFt, 0)} ft`}
                  tone={calc.qGpm < num(demand, 5) ? 'bad' : undefined}
                />
                <PumpChart input={{ ...input }} curveId={pumpId} point={{ qGpm: calc.qGpm, feasible: calc.qGpm > 0 }} />
                <View style={styles.card}>
                  <Bar
                    label={`Flow against ${fixed(num(demand, 5), 1)} gpm demand`}
                    ratio={calc.qGpm / Math.max(1, num(demand, 5))}
                    value={`${fixed(calc.qGpm, 1)} gpm`}
                    tone={calc.qGpm < num(demand, 5) ? 'bad' : undefined}
                  />
                  <Row k="Pump series" v={W.PUMPS[pumpId].label} note={`shutoff ${fixed(W.PUMPS[pumpId].shutoffHeadFt, 0)} ft · run-out ${fixed(W.pumpZeroFlow(pumpId), 0)} gpm`} />
                  <Row k="Head at this flow" v={`${fixed(calc.pumpHeadFt, 0)} ft`} note="pump curve meets the system curve here" />
                  <Row k="Water horsepower" v={`${fixed(calc.waterHp, 2)} HP`} note={`${fixed(calc.qGpm, 1)} gpm × ${fixed(calc.tdhFt, 0)} ft ÷ 3960`} />
                  <Row k="Pressure at the switch" v={`${fixed(calc.si.pressureKpa, 0)} kPa`} note={`${fixed(num(pressure, 0), 0)} psi`} />
                </View>
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Try the next series up</Text>
                  <Text style={styles.checkTxt}>
                    A bigger series moves the orange curve up, so the intersection slides right: more flow at the same head.
                    Before spending on a pump, though, check the friction line — a pipe one size up shifts the intersection
                    further for a fraction of the cost.
                  </Text>
                </View>
              </View>
            ) : (
              <View style={styles.card}>
                <Text style={styles.errorTxt}>{err || 'Check the head inputs first'}</Text>
              </View>
            )}
          </View>
        ) : null}

        {tab === 'tank' ? (
          <View>
            <View style={styles.card}>
              <Field label="Tank volume" value={tankGal} onChange={setTankGal} suffix="gal" hint="Total tank size on the label, not the drawdown" />
              <Field label="Cut-in pressure" value={cutIn} onChange={setCutIn} suffix="psi" hint="Pressure switch settings; a wider band draws more water" />
              <Field label="Cut-out pressure" value={cutOut} onChange={setCutOut} suffix="psi" />
              <Field label="Precharge" value={precharge} onChange={setPrecharge} suffix="psi" hint="Should sit 2 psi under cut-in" />
              <Field label="House demand while the pump rests" value={demand} onChange={setDemand} suffix="gpm" hint="A couple of fixtures open, not the whole house" />
              <Field label="Pump setting depth" value={setting} onChange={setSetting} suffix="ft" hint="Must stay 10 ft under the pumping level" />
              <Field label="Well depth" value={wellDepth} onChange={setWellDepth} suffix="ft" hint="Used for the casing sketch and the bottom clearance check" />
            </View>
            {calc && calc.tank ? (
              <View>
                <Big
                  value={fixed(calc.tank.cyclesPerHour, 1)}
                  unit="starts / hour"
                  hint={`${fixed(calc.tank.drawdownGal, 1)} gal drawdown · ${fixed(calc.tank.fraction * 100, 0)}% of the tank`}
                  tone={tankBad ? 'bad' : calc.tank.cyclesPerHour > 4 ? 'warn' : undefined}
                />
                <View style={styles.card}>
                  <Row k="Drawdown" v={`${fixed(calc.tank.drawdownGal, 1)} gal`} note={`${fixed(calc.si.drawdownL, 0)} L usable between switch points`} />
                  <Row k="Precharge used" v={`${fixed(calc.tank.prechargePsi, 0)} psi`} note={`cut-in ${fixed(calc.tank.cutInPsi, 0)} / cut-out ${fixed(calc.tank.cutOutPsi, 0)}`} />
                  <Row k="Run time per cycle" v={`${fixed(calc.tank.drawdownGal / Math.max(0.1, calc.qGpm - num(demand, 5)), 1)} min`} note="pump on, filling the tank" />
                  <Row k="Rest time per cycle" v={`${fixed(calc.tank.drawdownGal / Math.max(0.1, num(demand, 5)), 1)} min`} note="pump off, house drawing down" />
                  {suggested ? (
                    <Row k="Tank for six starts/hour" v={`${fixed(suggested.tankGal, 0)} gal`} note={`needs ${fixed(suggested.drawdownNeededGal, 1)} gal drawdown`} accent />
                  ) : null}
                </View>
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>What to check on site</Text>
                  {calc.warnings.length === 0 ? (
                    <Text style={styles.checkTxt}>
                      No warnings from these numbers. Still check the precharge with a gauge, the switch settings against the
                      pump curve, and that the pump stays submerged at the lowest expected water level.
                    </Text>
                  ) : (
                    calc.warnings.map((w) => (
                      <Text key={w} style={styles.warnTxt}>
                        • {w}
                      </Text>
                    ))
                  )}
                </View>
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Hand this to the installer</Text>
                  <Text style={styles.checkTxt}>
                    {`${fixed(calc.tdhFt, 0)} ft TDH at ${fixed(calc.qGpm, 1)} gpm on a ${W.PUMPS[pumpId].label} pump, ${pipeSize} in ${pipeType} over ${fixed(num(pipeLen, 0), 0)} ft.`}
                    {calc.tank ? ` ${fixed(calc.tank.tankGal, 0)} gal tank, ${fixed(calc.tank.cutInPsi, 0)}–${fixed(calc.tank.cutOutPsi, 0)} psi: ${fixed(calc.tank.cyclesPerHour, 1)} starts an hour.` : ''}
                  </Text>
                </View>
              </View>
            ) : (
              <View style={styles.card}>
                <Text style={styles.errorTxt}>{err || 'Set a tank volume to see drawdown'}</Text>
              </View>
            )}
          </View>
        ) : null}

        <View style={styles.aiCard}>
          <Text style={styles.cardTitle}>Why this number</Text>
          <Text style={styles.aiTxt}>{explain()}</Text>
          <Text style={styles.aiFoot}>
            Generated on device from this screen's own numbers. Nothing is uploaded. Check the pump curve against the
            manufacturer's sheet and the well test before buying anything.
          </Text>
        </View>
        <Text style={styles.disclaimer}>
          Estimator for well pump head, flow and pressure-tank cycling. The pump curves here are representative series
          shapes, not any manufacturer's published curve. Confirm with the pump maker's sheet, the well test data and
          local code before installing.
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
  tabTxtOn: { color: '#2A1204' },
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
  chipRow: { flexWrap: 'nowrap' },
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
  chipTxtOn: { color: '#2A1204', fontWeight: '700' },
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
  wellHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  wellLabel: { color: T.color.muted, fontSize: T.type.label },
  discharge: { flex: 1, height: 2, backgroundColor: T.color.accent, marginHorizontal: 8 },
  casing: {
    height: 150,
    borderWidth: 1,
    borderColor: T.color.border,
    borderTopWidth: 3,
    borderTopColor: T.color.accent,
    backgroundColor: T.color.bg,
    overflow: 'hidden',
    justifyContent: 'flex-start',
  },
  waterColumn: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(56, 189, 248, 0.16)',
  },
  levelLine: { position: 'absolute', left: 0, right: 0, height: 2, backgroundColor: T.color.legendLine || '#38BDF8' },
  levelTxt: { position: 'absolute', right: 6, color: '#8FD4F0', fontSize: T.type.label },
  pumpBlock: {
    position: 'absolute',
    left: '40%',
    width: 54,
    paddingVertical: 6,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: T.color.accent,
    backgroundColor: T.color.surface,
    alignItems: 'center',
  },
  pumpTxt: { color: T.color.accent, fontSize: 10, fontWeight: '700' },
  depthTxt: { position: 'absolute', right: 6, color: T.color.muted, fontSize: T.type.label },
  sectionLegend: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  legendItem: { color: T.color.muted, fontSize: T.type.label },
  chart: { flexDirection: 'row', height: 110, alignItems: 'flex-end', marginTop: 4 },
  chartCol: { flex: 1, alignItems: 'center', height: '100%', justifyContent: 'flex-end' },
  chartBars: { flexDirection: 'row', alignItems: 'flex-end', height: '100%', width: '100%', justifyContent: 'center' },
  chartBarPump: { width: 5, backgroundColor: T.color.accent, marginRight: 1, borderTopLeftRadius: 1, borderTopRightRadius: 1 },
  chartBarSys: { width: 5, backgroundColor: '#38BDF8', borderTopLeftRadius: 1, borderTopRightRadius: 1 },
  chartDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: T.color.text, marginTop: 4 },
  chartDotEmpty: { width: 6, height: 6, marginTop: 4 },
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
  barLabel: { color: T.color.muted, fontSize: T.type.label },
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

