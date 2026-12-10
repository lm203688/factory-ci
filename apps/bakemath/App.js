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
import B from './src/bake.js';
import { publishResult, takePending } from './src/aios.js';
import { getTokens } from './src/shell/tokens.js';

const T = getTokens('lite');

function Num({ label, value, onChange, suffix, placeholder }) {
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
    </View>
  );
}

function Big({ value, unit, caption }) {
  return (
    <View style={styles.bigWrap}>
      <Text style={styles.big}>
        {value}
        <Text style={styles.bigUnit}> {unit}</Text>
      </Text>
      {caption ? <Text style={styles.caption}>{caption}</Text> : null}
    </View>
  );
}

export default function App() {
  const [tab, setTab] = useState('timing');

  const [doughTemp, setDoughTemp] = useState('30');
  const [baseHours, setBaseHours] = useState('5');
  const [startClock, setStartClock] = useState('9');

  const [kitchenTemp, setKitchenTemp] = useState('22');

  const [targetWeight, setTargetWeight] = useState('1000');
  const [hydration, setHydration] = useState('75');
  const [saltPct, setSaltPct] = useState('2');
  const [starterPct, setStarterPct] = useState('20');

  const [ddt, setDdt] = useState('24');
  const [flourTemp, setFlourTemp] = useState('22');
  const [roomTemp, setRoomTemp] = useState('22');

  let timing = null;
  let timingErr = '';
  try {
    const hours = B.timeAtTemp(Number(baseHours), 26, Number(doughTemp));
    const folds = B.foldSchedule(0, hours, 30, 4);
    timing = {
      hours,
      factor: B.rateFactor(Number(doughTemp), 26),
      finish: B.formatClock(hours + Number(startClock), 0),
      folds: folds.map((f) => B.formatClock(f + Number(startClock), 0)),
    };
  } catch (e) {
    timingErr = e.message;
  }

  let starter = null;
  let starterErr = '';
  try {
    const peak = B.starterPeakHours(Number(kitchenTemp));
    const feeds = B.feedSchedule(0, peak, 3).map((h) => B.formatClock(h, Number(startClock)));
    starter = { peak, feeds };
  } catch (e) {
    starterErr = e.message;
  }

  let formula = null;
  let formulaErr = '';
  try {
    formula = B.scaleToDoughWeight(Number(targetWeight), Number(hydration), Number(saltPct), Number(starterPct));
  } catch (e) {
    formulaErr = e.message;
  }

  let water = null;
  let waterErr = '';
  try {
    water = B.waterTempForDDT(Number(ddt), Number(flourTemp), Number(roomTemp), 13);
  } catch (e) {
    waterErr = e.message;
  }

  // Siri / 快捷指令带进来的参数：启动后消费一次，落到对应的屏
  useEffect(() => {
    const pending = takePending();
    if (!pending || !pending.params) return;
    const p = pending.params;
    if (pending.intent === 'ProofTimeIntent') {
      if (p.doughTempC) setDoughTemp(String(p.doughTempC));
      if (p.baseHours) setBaseHours(String(p.baseHours));
      setTab('timing');
    }
    if (pending.intent === 'StarterPeakIntent') {
      if (p.kitchenTempC) setKitchenTemp(String(p.kitchenTempC));
      setTab('starter');
    }
    if (pending.intent === 'DDTIntent') {
      if (p.targetDoughTempC) setDdt(String(p.targetDoughTempC));
      if (p.flourTempC) setFlourTemp(String(p.flourTempC));
      if (p.roomTempC) setRoomTemp(String(p.roomTempC));
      setTab('formula');
    }
  }, []);

  // 把当前屏的主结果写到小组件（防抖 800ms，打字过程中不刷）
  useEffect(() => {
    let payload = null;
    if (tab === 'timing' && timing) {
      payload = {
        title: 'Ready at',
        value: timing.finish,
        caption: `${timing.hours.toFixed(1)} h at ${doughTemp} °C`,
      };
    } else if (tab === 'starter' && starter) {
      payload = {
        title: 'Peak in',
        value: `${starter.peak.toFixed(1)} h`,
        caption: `Kitchen at ${kitchenTemp} °C`,
      };
    } else if (tab === 'formula' && formula) {
      payload = {
        title: 'Dough',
        value: `${formula.total} g`,
        caption: `${formula.flour} g flour · ${formula.water} g water`,
      };
    }
    if (!payload) return undefined;
    const timer = setTimeout(() => publishResult(payload), 800);
    return () => clearTimeout(timer);
  }, [
    tab,
    timing ? timing.finish : '',
    starter ? starter.peak : 0,
    formula ? formula.total : 0,
    doughTemp,
    kitchenTemp,
  ]);

  const tabs = [
    { key: 'timing', label: 'Proof' },
    { key: 'starter', label: 'Starter' },
    { key: 'formula', label: 'Formula' },
  ];

  return (
    <SafeAreaView style={styles.page}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <Text style={styles.title}>BakeMath</Text>
        <Text style={styles.sub}>Proof timing by temperature · one-time purchase</Text>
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
        {tab === 'timing' ? (
          <View style={styles.stack}>
            <View style={styles.card}>
              <Num label="Dough temperature" value={doughTemp} onChange={setDoughTemp} suffix="°C" />
              <Num label="Baseline at 26 °C" value={baseHours} onChange={setBaseHours} suffix="h" />
              <Num label="Start time (hour, 0–23)" value={startClock} onChange={setStartClock} suffix="h" />
            </View>

            {timing ? (
              <View>
                <Big value={timing.hours.toFixed(1)} unit="h" caption={`At ${doughTemp} °C the dough runs at ${timing.factor}x. Ready around ${timing.finish}.`} />
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Stretch & fold</Text>
                  {timing.folds.length ? (
                    timing.folds.map((f, i) => (
                      <Text key={`${f}-${i}`} style={styles.row}>
                        Fold {i + 1} — {f}
                      </Text>
                    ))
                  ) : (
                    <Text style={styles.muted}>Bulk is too short for folds; shape early instead.</Text>
                  )}
                </View>
                <Text style={styles.note}>
                  Time is a planning aid, not a readiness test. Judge by poke feel, 50–70% rise, and visible bubbles.
                </Text>
              </View>
            ) : (
              <Text style={styles.warn}>{timingErr}</Text>
            )}
          </View>
        ) : null}

        {tab === 'starter' ? (
          <View style={styles.stack}>
            <View style={styles.card}>
              <Num label="Kitchen temperature" value={kitchenTemp} onChange={setKitchenTemp} suffix="°C" />
            </View>

            {starter ? (
              <View>
                <Big value={starter.peak.toFixed(1)} unit="h" caption={`From feeding to peak at ${kitchenTemp} °C. Refrigerated (4 °C) takes about ${B.coldRetardHours(5, 26).toFixed(0)} h.`} />
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Next feeds</Text>
                  {starter.feeds.map((f, i) => (
                    <Text key={`${f}-${i}`} style={styles.row}>
                      Feed {i + 1} — {f}
                    </Text>
                  ))}
                </View>
                <Text style={styles.note}>
                  Peak is when the starter is domed, jiggly, and just starting to flatten. Feed at peak, not after it collapses.
                </Text>
              </View>
            ) : (
              <Text style={styles.warn}>{starterErr}</Text>
            )}
          </View>
        ) : null}

        {tab === 'formula' ? (
          <View style={styles.stack}>
            <View style={styles.card}>
              <Num label="Target dough weight" value={targetWeight} onChange={setTargetWeight} suffix="g" />
              <Num label="Hydration" value={hydration} onChange={setHydration} suffix="%" />
              <Num label="Salt" value={saltPct} onChange={setSaltPct} suffix="%" />
              <Num label="Starter (100% hydration)" value={starterPct} onChange={setStarterPct} suffix="%" />
            </View>

            {formula ? (
              <View style={styles.card}>
                {[
                  ['Flour', formula.flour],
                  ['Water', formula.water],
                  ['Salt', formula.salt],
                  ['Starter', formula.starter],
                ].map(([k, v]) => (
                  <View key={k} style={styles.ing}>
                    <Text style={styles.ingName}>{k}</Text>
                    <Text style={styles.ingVal}>{v} g</Text>
                  </View>
                ))}
                <View style={styles.ing}>
                  <Text style={styles.ingName}>Total</Text>
                  <Text style={styles.ingVal}>{formula.total} g</Text>
                </View>
              </View>
            ) : (
              <Text style={styles.warn}>{formulaErr}</Text>
            )}

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Water temperature (DDT)</Text>
              <Num label="Target dough temp" value={ddt} onChange={setDdt} suffix="°C" />
              <Num label="Flour temp" value={flourTemp} onChange={setFlourTemp} suffix="°C" />
              <Num label="Room temp" value={roomTemp} onChange={setRoomTemp} suffix="°C" />
              {water !== null ? (
                <Text style={styles.water}>Use water at {water} °C (mixer friction 13 °C included).</Text>
              ) : (
                <Text style={styles.warn}>{waterErr}</Text>
              )}
            </View>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: T.color.bg },
  header: { paddingHorizontal: T.space.page, paddingTop: 10 },
  title: { fontSize: T.type.display - 8, fontWeight: '800', color: T.color.text, letterSpacing: -1 },
  sub: { fontSize: T.type.label + 1, color: T.color.muted, marginTop: 2 },
  tabBar: { flexDirection: 'row', paddingHorizontal: T.space.page, gap: 8, marginTop: 14 },
  tab: {
    paddingVertical: 9,
    paddingHorizontal: 16,
    borderRadius: T.radius.chip,
    borderWidth: 1,
    borderColor: T.color.border,
  },
  tabOn: { backgroundColor: T.color.accent, borderColor: T.color.accent },
  tabText: { color: T.color.muted, fontSize: T.type.body - 1 },
  tabTextOn: { color: '#07110E', fontWeight: '700' },
  body: { padding: T.space.page, paddingBottom: 56 },
  stack: { gap: T.space.gap },
  card: {
    borderColor: T.color.border,
    borderWidth: 1,
    borderRadius: T.radius.card,
    padding: T.space.row,
    gap: 12,
    marginTop: T.space.gap,
  },
  cardTitle: { fontSize: T.type.title - 4, fontWeight: '700', color: T.color.text },
  field: { gap: 6 },
  label: { fontSize: T.type.label, color: T.color.muted, textTransform: 'uppercase', letterSpacing: 0.8 },
  inputRow: { flexDirection: 'row', alignItems: 'center' },
  input: {
    flex: 1,
    backgroundColor: '#0B0F13',
    borderColor: T.color.border,
    borderWidth: 1,
    borderRadius: T.radius.button,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: T.type.body + 4,
    color: T.color.text,
  },
  suffix: { width: 46, textAlign: 'right', color: T.color.muted, fontSize: T.type.label + 1 },
  bigWrap: { marginTop: T.space.gap },
  big: { fontSize: T.type.display, fontWeight: '800', color: T.color.accent, letterSpacing: -2 },
  bigUnit: { fontSize: T.type.title, color: T.color.text },
  caption: { fontSize: T.type.label + 1, color: T.color.muted, marginTop: 4, lineHeight: 18 },
  row: { fontSize: T.type.body, color: T.color.text, fontFamily: T.type.mono },
  ing: { flexDirection: 'row', justifyContent: 'space-between' },
  ingName: { fontSize: T.type.body, color: T.color.muted },
  ingVal: { fontSize: T.type.body, color: T.color.text, fontFamily: T.type.mono },
  water: { fontSize: T.type.body, color: T.color.accent },
  note: { fontSize: T.type.label, color: T.color.muted, lineHeight: 18, marginTop: 10 },
  muted: { fontSize: T.type.label + 1, color: T.color.muted },
  warn: { color: T.color.warn, fontSize: T.type.label + 1, marginTop: 10 },
});
