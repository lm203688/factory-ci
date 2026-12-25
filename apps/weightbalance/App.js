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
import * as W from './src/weightbalance.js';
import TEMPLATES from './src/templates.json';
import { publishResult, takePending } from './src/aios.js';
import { getTokens } from './src/shell/tokens.js';

const T = getTokens('sky');
const STORE_KEY = 'weightbalance:v1';
const TYPES_KEY = 'weightbalance:types:v1';

const num = (v, fallback) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const fixed = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '--');

const TEMPLATE_TYPES = TEMPLATES.types || [];
const DEMO = TEMPLATE_TYPES.find((t) => t.id === 'demo') || TEMPLATE_TYPES[0];

function Field({ label, value, onChange, suffix, hint, editable = true }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.inputRow}>
        {editable ? (
          <TextInput
            style={styles.input}
            value={value}
            onChangeText={onChange}
            keyboardType="numbers-and-punctuation"
            placeholder="0"
            placeholderTextColor={T.color.muted}
          />
        ) : (
          <Text style={styles.readonly}>{value}</Text>
        )}
        {suffix ? <Text style={styles.suffix}>{suffix}</Text> : null}
      </View>
      {hint ? <Text style={styles.footnote}>{hint}</Text> : null}
    </View>
  );
}

function Big({ value, unit, label, tone }) {
  return (
    <View style={styles.bigBlock}>
      <Text style={styles.bigLabel}>{label}</Text>
      <View style={styles.bigRow}>
        <Text style={[styles.bigValue, tone ? { color: tone } : null]}>{value}</Text>
        {unit ? <Text style={styles.bigUnit}>{unit}</Text> : null}
      </View>
    </View>
  );
}

function Row({ k, v, accent, danger }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowK}>{k}</Text>
      <Text
        style={[
          styles.rowV,
          accent ? { color: T.color.accent } : null,
          danger ? { color: T.color.danger } : null,
        ]}
      >
        {v}
      </Text>
    </View>
  );
}

function Tabs({ tab, setTab }) {
  const items = [
    { id: 'load', name: 'Load sheet' },
    { id: 'envelope', name: 'Envelope' },
    { id: 'burn', name: 'Fuel burn' },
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

/** Envelope chart drawn with plain Views: limit lines sampled into dots, plus the load point and burn trace. */
function EnvelopeChart({ type, point, trace, height = 240 }) {
  const dom = useMemo(() => {
    const fwdArms = type.fwd.map((p) => p[1]);
    const aftArms = type.aft.map((p) => p[1]);
    const armLo = Math.min(...fwdArms, point ? point.cgIn : 999) - 2;
    const armHi = Math.max(...aftArms, point ? point.cgIn : 0) + 2;
    const wLo = Math.max(0, Math.min(type.fwd[0][0] * 0.6, point ? point.weightLb : 99999) - 100);
    const wHi = Math.max(type.maxGrossLb + 100, point ? point.weightLb : 0);
    return { armLo, armHi, wLo, wHi };
  }, [type, point]);

  const x = (arm) => ((arm - dom.armLo) / (dom.armHi - dom.armLo)) * 100;
  const y = (w) => (1 - (w - dom.wLo) / (dom.wHi - dom.wLo)) * 100;

  const samples = (line, n = 26) => {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const w = dom.wLo + ((dom.wHi - dom.wLo) * i) / n;
      pts.push({ w, arm: W.limitAt(line, w) });
    }
    return pts;
  };

  const fwdPts = samples(type.fwd);
  const aftPts = samples(type.aft);

  return (
    <View style={[styles.chart, { height }]}>
      {[0, 25, 50, 75, 100].map((g) => (
        <View key={`g${g}`} style={[styles.gridLine, { top: `${g}%` }]} />
      ))}
      <View style={[styles.grossLine, { top: `${y(type.maxGrossLb)}%` }]} />
      {fwdPts.map((p, i) => (
        <View key={`f${i}`} style={[styles.dotLine, { left: `${x(p.arm)}%`, top: `${y(p.w)}%` }]} />
      ))}
      {aftPts.map((p, i) => (
        <View key={`a${i}`} style={[styles.dotLine, styles.dotAft, { left: `${x(p.arm)}%`, top: `${y(p.w)}%` }]} />
      ))}
      {trace && trace.length
        ? trace.map((p, i) => (
            <View
              key={`t${i}`}
              style={[
                styles.dotTrace,
                p.inside === false ? styles.dotTraceBad : null,
                { left: `${x(p.cgIn)}%`, top: `${y(p.weightLb)}%` },
              ]}
            />
          ))
        : null}
      {point ? (
        <View
          style={[
            styles.dotNow,
            point.inside === false ? styles.dotNowBad : null,
            { left: `${x(point.cgIn)}%`, top: `${y(point.weightLb)}%` },
          ]}
        />
      ) : null}
      <Text style={[styles.chartTag, { top: 4, left: 6 }]}>W {Math.round(dom.wHi)}</Text>
      <Text style={[styles.chartTag, { bottom: 4, left: 6 }]}>W {Math.round(dom.wLo)}</Text>
      <Text style={[styles.chartTag, { bottom: 4, right: 6 }]}>CG {fixed(dom.armHi, 0)} in</Text>
    </View>
  );
}

export default function App() {
  const [tab, setTab] = useState('load');
  const [typeId, setTypeId] = useState(DEMO.id);
  const [customTypes, setCustomTypes] = useState([]);

  const [emptyW, setEmptyW] = useState('1500');
  const [emptyArm, setEmptyArm] = useState('39');
  const [pilotW, setPilotW] = useState('170');
  const [paxW, setPaxW] = useState('170');
  const [rearW, setRearW] = useState('0');
  const [bagW, setBagW] = useState('60');
  const [fuelGal, setFuelGal] = useState('56');

  const [newName, setNewName] = useState('');
  const [newMax, setNewMax] = useState('2550');
  const [newFwdW, setNewFwdW] = useState('1950');
  const [newFwdArm, setNewFwdArm] = useState('35');
  const [newFwdArmTop, setNewFwdArmTop] = useState('41');
  const [newAftArm, setNewAftArm] = useState('47.3');
  const [newMac, setNewMac] = useState('60');
  const [newLemac, setNewLemac] = useState('35');
  const [newFuelArm, setNewFuelArm] = useState('48');
  const [loaded, setLoaded] = useState(false);
  const [showEditor, setShowEditor] = useState(false);

  const type = useMemo(() => {
    if (typeId === 'custom') {
      return {
        id: 'custom',
        label: newName || 'My aircraft',
        maxGrossLb: num(newMax, 2550),
        fwd: [
          [num(newFwdW, 1950), num(newFwdArm, 35)],
          [num(newMax, 2550), num(newFwdArmTop, 41)],
        ],
        aft: [[num(newMax, 2550), num(newAftArm, 47.3)]],
        macIn: num(newMac, 0) || null,
        lemacIn: num(newLemac, 0) || null,
        arms: { pilot: 37, pax: 37, rear: 73, bag: 95, fuel: num(newFuelArm, 48) },
        provenance: 'reference',
      };
    }
    return customTypes.find((t) => t.id === typeId) || DEMO;
  }, [typeId, customTypes, newName, newMax, newFwdW, newFwdArm, newFwdArmTop, newAftArm, newMac, newLemac, newFuelArm]);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORE_KEY);
        if (raw) {
          const p = JSON.parse(raw);
          if (p.emptyW) setEmptyW(p.emptyW);
          if (p.emptyArm) setEmptyArm(p.emptyArm);
          if (p.pilotW) setPilotW(p.pilotW);
          if (p.paxW) setPaxW(p.paxW);
          if (p.rearW !== undefined) setRearW(p.rearW);
          if (p.bagW) setBagW(p.bagW);
          if (p.fuelGal) setFuelGal(p.fuelGal);
          if (p.typeId) setTypeId(p.typeId);
        }
        const rawTypes = await AsyncStorage.getItem(TYPES_KEY);
        if (rawTypes) setCustomTypes(JSON.parse(rawTypes));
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
      JSON.stringify({ emptyW, emptyArm, pilotW, paxW, rearW, bagW, fuelGal, typeId })
    ).catch(() => {});
  }, [emptyW, emptyArm, pilotW, paxW, rearW, bagW, fuelGal, typeId, loaded]);

  useEffect(() => {
    if (!loaded) return;
    AsyncStorage.setItem(TYPES_KEY, JSON.stringify(customTypes)).catch(() => {});
  }, [customTypes, loaded]);

  useEffect(() => {
    const pending = takePending();
    if (!pending) return;
    const p = pending.params || pending;
    if (p.emptyWeight !== undefined && p.emptyWeight !== '') setEmptyW(String(p.emptyWeight));
    if (p.emptyArm !== undefined && p.emptyArm !== '') setEmptyArm(String(p.emptyArm));
    if (p.pilot !== undefined && p.pilot !== '') setPilotW(String(p.pilot));
    if (p.passenger !== undefined && p.passenger !== '') setPaxW(String(p.passenger));
    if (p.baggage !== undefined && p.baggage !== '') setBagW(String(p.baggage));
    if (p.fuelGal !== undefined && p.fuelGal !== '') setFuelGal(String(p.fuelGal));
  }, []);

  const fuelLb = num(fuelGal, 0) * W.LB_PER_GAL_AVGAS;

  let calc = null;
  let err = '';
  try {
    calc = W.analyze({
      type,
      empty: { weightLb: num(emptyW, 0), armIn: num(emptyArm, 0) },
      items: [
        { label: 'pilot', weightLb: num(pilotW, 0), armIn: type.arms.pilot },
        { label: 'front pax', weightLb: num(paxW, 0), armIn: type.arms.pax },
        { label: 'rear pax', weightLb: num(rearW, 0), armIn: type.arms.rear },
        { label: 'baggage', weightLb: num(bagW, 0), armIn: type.arms.bag },
      ],
      fuel: { weightLb: fuelLb, armIn: type.arms.fuel },
      burnLb: fuelLb,
      steps: 10,
    });
  } catch (e) {
    err = e.message || 'check empty weight, arms and limits';
  }

  const cgNow = calc ? calc.cgIn : null;
  const wNow = calc ? calc.totalWeightLb : null;
  const insideNow = calc ? calc.check.inside : null;

  useEffect(() => {
    if (cgNow == null) return;
    publishResult({
      title: 'Center of gravity',
      value:
        calc && calc.percentMac != null ? `${fixed(calc.percentMac, 1)}% MAC` : `${fixed(cgNow, 2)} in`,
      caption: `${fixed(wNow, 0)} lb · ${insideNow ? 'inside envelope' : 'outside envelope'}`,
    });
  }, [cgNow, wNow, insideNow]);

  const saveType = () => {
    if (!newName.trim()) {
      setShowEditor(true);
      return;
    }
    const t = {
      id: `t${Date.now()}`,
      label: newName.trim(),
      maxGrossLb: num(newMax, 2550),
      fwd: [
        [num(newFwdW, 1950), num(newFwdArm, 35)],
        [num(newMax, 2550), num(newFwdArmTop, 41)],
      ],
      aft: [[num(newMax, 2550), num(newAftArm, 47.3)]],
      macIn: num(newMac, 0) || null,
      lemacIn: num(newLemac, 0) || null,
      arms: { pilot: 37, pax: 37, rear: 73, bag: 95, fuel: num(newFuelArm, 48) },
      provenance: 'reference',
    };
    setCustomTypes((list) => [...list, t]);
    setTypeId(t.id);
    setNewName('');
    setShowEditor(false);
  };

  const explain = () => {
    if (err) {
      return 'Enter the empty weight and its arm from your POH, then the loads. Every figure here is yours to verify; this app does not carry approved data.';
    }
    if (!calc) return 'Fill the load sheet to see the working.';
    const c = calc.check;
    if (tab === 'envelope') {
      if (c.inside) {
        return `At ${fixed(calc.totalWeightLb, 0)} lb the CG sits at ${fixed(calc.cgIn, 2)} in${
          calc.percentMac != null ? ` (${fixed(calc.percentMac, 1)}% MAC)` : ''
        }. The forward limit at this weight is ${fixed(c.fwdLimit, 2)} in and the aft limit ${fixed(
          c.aftLimit,
          2
        )} in, so you have ${fixed(c.fwdMargin, 2)} in forward and ${fixed(c.aftMargin, 2)} in aft to give away.`;
      }
      const parts = [];
      if (c.failures.includes('overGross')) parts.push(`${fixed(-c.weightMargin, 0)} lb over gross`);
      if (c.failures.includes('cgAheadOfForwardLimit'))
        parts.push(`${fixed(-c.fwdMargin, 2)} in ahead of the forward limit`);
      if (c.failures.includes('cgBehindAftLimit'))
        parts.push(`${fixed(-c.aftMargin, 2)} in behind the aft limit`);
      const fixText =
        calc.fix.needed && calc.fix.kind === 'shift'
          ? `Moving about ${fixed(calc.fix.weightLbToMove, 0)} lb ${calc.fix.direction} across a ${fixed(
              calc.fix.deltaArmIn,
              0
            )} in arm difference brings the CG back to the limit.`
          : calc.fix.needed
          ? `Taking out ${fixed(calc.fix.weightLbToRemove, 0)} lb gets you back under gross.`
          : '';
      return `This load is outside the envelope: ${parts.join(', ')}. ${fixText}`;
    }
    if (tab === 'burn') {
      const end = calc.trace[calc.trace.length - 1];
      if (!end) return 'Add fuel to trace the burn.';
      const drift = calc.cgIn - end.cgIn;
      return `Burning ${fixed(fuelLb, 0)} lb from the fuel station moves the CG ${fixed(
        Math.abs(drift),
        2
      )} in ${drift > 0 ? 'forward' : 'aft'} and lands at ${fixed(end.weightLb, 0)} lb / ${fixed(
        end.cgIn,
        2
      )} in. ${
        end.inside === false
          ? 'That point is outside the envelope, so a full-tank takeoff can be legal while an empty-tank landing is not.'
          : 'The whole burn stays inside the envelope.'
      }`;
    }
    return `Empty ${fixed(num(emptyW, 0), 0)} lb at ${fixed(num(emptyArm, 0), 2)} in plus ${fixed(
      num(pilotW, 0) + num(paxW, 0) + num(rearW, 0) + num(bagW, 0),
      0
    )} lb of people and baggage plus ${fixed(fuelLb, 0)} lb of fuel gives ${fixed(
      calc.totalWeightLb,
      0
    )} lb and ${fixed(calc.cgIn, 2)} in. ${
      calc.check.inside
        ? 'The load is inside the envelope; check it again against your POH figures.'
        : 'The load leaves the envelope — fix it before you fly.'
    }`;
  };

  const typeList = [
    { id: DEMO.id, label: `${DEMO.label} (demo)` },
    ...customTypes.map((t) => ({ id: t.id, label: t.label })),
    { id: 'custom', label: '+ New from POH' },
  ];

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <Text style={styles.title}>WeightBalance</Text>
        <Text style={styles.subtitle}>Loading sheet, envelope and fuel-burn CG</Text>
      </View>
      <Tabs tab={tab} setTab={setTab} />
      <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
        {tab === 'load' ? (
          <View>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Aircraft</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll}>
                {typeList.map((it) => (
                  <TouchableOpacity
                    key={it.id}
                    onPress={() => {
                      setTypeId(it.id);
                      if (it.id === 'custom') setShowEditor(true);
                    }}
                    style={[styles.chip, typeId === it.id ? styles.chipOn : null]}
                  >
                    <Text style={[styles.chipTxt, typeId === it.id ? styles.chipTxtOn : null]}>
                      {it.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              {type.provenance !== 'poh-verified' ? (
                <Text style={styles.provenance}>
                  {type.provenance === 'demo'
                    ? 'Demo limits only — not flyable. Enter your own POH numbers below.'
                    : 'Reference limits — verify every figure against your POH before flight.'}
                </Text>
              ) : null}
              <Row k="Max gross" v={`${fixed(type.maxGrossLb, 0)} lb`} />
              <Row
                k="Forward limit"
                v={`${fixed(W.limitAt(type.fwd, type.fwd[0][0]), 1)} → ${fixed(
                  W.limitAt(type.fwd, type.maxGrossLb),
                  1
                )} in`}
              />
              <Row k="Aft limit" v={`${fixed(W.limitAt(type.aft, type.maxGrossLb), 1)} in`} />
              {type.macIn != null ? (
                <Row k="MAC / LEMAC" v={`${fixed(type.macIn, 1)} / ${fixed(type.lemacIn, 0)} in`} />
              ) : null}
            </View>

            {showEditor || typeId === 'custom' ? (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>New aircraft from your POH</Text>
                <Field label="Name" value={newName} onChange={setNewName} hint="Model as printed on your airspeed indicator" />
                <Field label="Max gross weight" value={newMax} onChange={setNewMax} suffix="lb" />
                <Field
                  label="Forward limit at"
                  value={newFwdW}
                  onChange={setNewFwdW}
                  suffix="lb"
                  hint="Lower breakpoint of the forward limit line"
                />
                <Field label="Forward arm there" value={newFwdArm} onChange={setNewFwdArm} suffix="in" />
                <Field label="Forward arm at max gross" value={newFwdArmTop} onChange={setNewFwdArmTop} suffix="in" />
                <Field
                  label="Aft limit arm"
                  value={newAftArm}
                  onChange={setNewAftArm}
                  suffix="in"
                  hint="Constant aft limit; if yours slopes, enter the tightest value"
                />
                <Field label="MAC" value={newMac} onChange={setNewMac} suffix="in" hint="Blank if your POH does not publish it" />
                <Field label="LEMAC" value={newLemac} onChange={setNewLemac} suffix="in" />
                <Field label="Fuel station arm" value={newFuelArm} onChange={setNewFuelArm} suffix="in" />
                <TouchableOpacity style={styles.primary} onPress={saveType}>
                  <Text style={styles.primaryTxt}>Save this aircraft</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Empty weight</Text>
              <Field
                label="Empty weight"
                value={emptyW}
                onChange={setEmptyW}
                suffix="lb"
                hint="From the latest weight and balance report, not the book value"
              />
              <Field label="Empty weight arm" value={emptyArm} onChange={setEmptyArm} suffix="in" />
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Loads</Text>
              <Field label="Pilot" value={pilotW} onChange={setPilotW} suffix={`lb @ ${fixed(type.arms.pilot, 0)} in`} />
              <Field label="Front passenger" value={paxW} onChange={setPaxW} suffix={`lb @ ${fixed(type.arms.pax, 0)} in`} />
              <Field label="Rear passengers" value={rearW} onChange={setRearW} suffix={`lb @ ${fixed(type.arms.rear, 0)} in`} />
              <Field label="Baggage" value={bagW} onChange={setBagW} suffix={`lb @ ${fixed(type.arms.bag, 0)} in`} />
              <Field
                label="Fuel"
                value={fuelGal}
                onChange={setFuelGal}
                suffix={`gal @ ${fixed(type.arms.fuel, 0)} in`}
                hint={`${fixed(fuelLb, 0)} lb at ${W.LB_PER_GAL_AVGAS} lb/gal`}
              />
            </View>

            {err ? <Text style={styles.error}>{err}</Text> : null}
          </View>
        ) : null}

        {tab === 'envelope' && calc ? (
          <View>
            <View style={styles.card}>
              <Big
                label="Center of gravity"
                value={calc.percentMac != null ? fixed(calc.percentMac, 1) : fixed(calc.cgIn, 2)}
                unit={calc.percentMac != null ? '% MAC' : 'in'}
                tone={calc.check.inside ? T.color.ok : T.color.danger}
              />
              <EnvelopeChart
                type={type}
                point={{ weightLb: calc.totalWeightLb, cgIn: calc.cgIn, inside: calc.check.inside }}
              />
              <Row k="Total weight" v={`${fixed(calc.totalWeightLb, 0)} lb`} />
              <Row k="Total moment" v={`${fixed(calc.totalMomentLbIn, 0)} lb·in`} />
              <Row k="CG arm" v={`${fixed(calc.cgIn, 2)} in`} />
              <Row k="Forward limit here" v={`${fixed(calc.check.fwdLimit, 2)} in`} />
              <Row k="Aft limit here" v={`${fixed(calc.check.aftLimit, 2)} in`} />
              <Row
                k="Forward margin"
                v={`${fixed(calc.check.fwdMargin, 2)} in`}
                accent={calc.check.fwdMargin >= 0}
                danger={calc.check.fwdMargin < 0}
              />
              <Row
                k="Aft margin"
                v={`${fixed(calc.check.aftMargin, 2)} in`}
                accent={calc.check.aftMargin >= 0}
                danger={calc.check.aftMargin < 0}
              />
              <Row k="Weight margin" v={`${fixed(calc.check.weightMargin, 0)} lb`} danger={calc.check.weightMargin < 0} />
              {calc.fix.needed ? (
                <Text style={styles.fix}>
                  {calc.fix.kind === 'shift'
                    ? `Move about ${fixed(calc.fix.weightLbToMove, 0)} lb ${calc.fix.direction} to reach the ${
                        calc.fix.direction === 'forward' ? 'forward' : 'aft'
                      } limit.`
                    : `Offload ${fixed(calc.fix.weightLbToRemove, 0)} lb to get under max gross.`}
                </Text>
              ) : null}
            </View>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Where the moment comes from</Text>
              {calc.stations.map((s) => (
                <Row
                  key={s.label}
                  k={`${s.label} · ${fixed(s.armIn, 0)} in`}
                  v={`${fixed(s.weightLb, 0)} lb → ${fixed(s.momentLbIn, 0)}`}
                />
              ))}
            </View>
          </View>
        ) : null}

        {tab === 'burn' && calc ? (
          <View>
            <View style={styles.card}>
              <Big
                label="CG at end of the burn"
                value={
                  calc.trace.length
                    ? fixed(
                        calc.trace[calc.trace.length - 1].percentMac != null
                          ? calc.trace[calc.trace.length - 1].percentMac
                          : calc.trace[calc.trace.length - 1].cgIn,
                        2
                      )
                    : '--'
                }
                unit={
                  calc.trace.length && calc.trace[calc.trace.length - 1].percentMac != null ? '% MAC' : 'in'
                }
                tone={
                  calc.trace.length && calc.trace[calc.trace.length - 1].inside === false
                    ? T.color.danger
                    : T.color.ok
                }
              />
              <EnvelopeChart
                type={type}
                point={{ weightLb: calc.totalWeightLb, cgIn: calc.cgIn, inside: calc.check.inside }}
                trace={calc.trace}
              />
              {calc.trace.map((p) => (
                <Row
                  key={`b${p.burnedLb}`}
                  k={`Burned ${fixed(p.burnedLb, 0)} lb`}
                  v={`${fixed(p.weightLb, 0)} lb · ${fixed(p.cgIn, 2)} in`}
                  danger={p.inside === false}
                />
              ))}
            </View>
          </View>
        ) : null}

        {tab !== 'load' && !calc ? <Text style={styles.error}>Fill the load sheet first.</Text> : null}

        <View style={styles.card}>
          <Text style={styles.explainTitle}>Why</Text>
          <Text style={styles.explain}>{explain()}</Text>
        </View>

        <Text style={styles.disclaimer}>
          Not an approved AFM/POH replacement. Every limit, arm and empty weight is yours to verify against
          the aircraft's POH before flight. SI values are reference only.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: T.color.bg },
  header: { paddingHorizontal: T.space.page, paddingTop: 12, paddingBottom: 8 },
  title: { color: T.color.text, fontSize: T.type.display, fontWeight: '700', letterSpacing: -0.5 },
  subtitle: { color: T.color.muted, fontSize: T.type.label, marginTop: 2 },
  tabBar: { maxHeight: 44, paddingLeft: T.space.page },
  tabChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: T.radius.chip,
    borderWidth: 1,
    borderColor: T.color.border,
    marginRight: 8,
    backgroundColor: T.color.surface,
  },
  tabChipOn: { backgroundColor: T.color.accent, borderColor: T.color.accent },
  tabTxt: { color: T.color.text, fontSize: T.type.label, fontWeight: '600' },
  tabTxtOn: { color: '#04121E' },
  body: { flex: 1 },
  bodyContent: { padding: T.space.page, paddingBottom: 40 },
  card: {
    backgroundColor: T.color.surface,
    borderRadius: T.radius.card,
    borderWidth: 1,
    borderColor: T.color.border,
    padding: T.space.row,
    marginBottom: T.space.gap,
  },
  cardTitle: {
    color: T.color.muted,
    fontSize: T.type.label,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  field: { marginBottom: 10 },
  label: { color: T.color.text, fontSize: T.type.label, marginBottom: 4 },
  inputRow: { flexDirection: 'row', alignItems: 'center' },
  input: {
    flex: 1,
    backgroundColor: T.color.bg,
    borderWidth: 1,
    borderColor: T.color.border,
    borderRadius: T.radius.button,
    color: T.color.text,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: T.type.body,
  },
  readonly: { flex: 1, color: T.color.text, fontSize: T.type.body, paddingVertical: 8 },
  suffix: { color: T.color.muted, fontSize: T.type.label, marginLeft: 8, minWidth: 56 },
  footnote: { color: T.color.muted, fontSize: 10, marginTop: 3 },
  chipScroll: { marginBottom: 8 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: T.radius.chip,
    borderWidth: 1,
    borderColor: T.color.border,
    marginRight: 6,
    backgroundColor: T.color.bg,
  },
  chipOn: { borderColor: T.color.accent },
  chipTxt: { color: T.color.muted, fontSize: T.type.label },
  chipTxtOn: { color: T.color.accent },
  provenance: { color: T.color.warn, fontSize: 10, marginBottom: 8, lineHeight: 15 },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 5,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: T.color.border,
  },
  rowK: { color: T.color.muted, fontSize: T.type.label, flex: 1 },
  rowV: { color: T.color.text, fontSize: T.type.body, fontVariant: ['tabular-nums'] },
  bigBlock: { marginBottom: 8 },
  bigLabel: { color: T.color.muted, fontSize: T.type.label, letterSpacing: 1, textTransform: 'uppercase' },
  bigRow: { flexDirection: 'row', alignItems: 'baseline' },
  bigValue: { color: T.color.text, fontSize: T.type.display, fontWeight: '700', fontVariant: ['tabular-nums'] },
  bigUnit: { color: T.color.muted, fontSize: T.type.label, marginLeft: 6 },
  chart: {
    position: 'relative',
    backgroundColor: T.color.bg,
    borderRadius: T.radius.button,
    borderWidth: 1,
    borderColor: T.color.border,
    marginVertical: 10,
    overflow: 'hidden',
  },
  gridLine: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: T.color.border },
  grossLine: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: T.color.muted, opacity: 0.5 },
  dotLine: {
    position: 'absolute',
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: T.color.accent,
    marginLeft: -2,
    marginTop: -2,
  },
  dotAft: { backgroundColor: T.color.warn },
  dotTrace: {
    position: 'absolute',
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: T.color.muted,
    marginLeft: -2.5,
    marginTop: -2.5,
  },
  dotTraceBad: { backgroundColor: T.color.danger },
  dotNow: {
    position: 'absolute',
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: T.color.ok,
    borderWidth: 2,
    borderColor: T.color.text,
    marginLeft: -6,
    marginTop: -6,
  },
  dotNowBad: { backgroundColor: T.color.danger },
  chartTag: { position: 'absolute', color: T.color.muted, fontSize: 10 },
  fix: { color: T.color.warn, fontSize: T.type.body, marginTop: 10, lineHeight: 20 },
  error: { color: T.color.danger, fontSize: T.type.body, marginBottom: 10 },
  primary: {
    backgroundColor: T.color.accent,
    borderRadius: T.radius.button,
    paddingVertical: 11,
    alignItems: 'center',
    marginTop: 4,
  },
  primaryTxt: { color: '#04121E', fontSize: T.type.body, fontWeight: '700' },
  explainTitle: {
    color: T.color.muted,
    fontSize: T.type.label,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  explain: { color: T.color.text, fontSize: T.type.body, lineHeight: 21 },
  disclaimer: { color: T.color.muted, fontSize: T.type.label, marginTop: 6, lineHeight: 17 },
});
