import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import { DeviceMotion } from 'expo-sensors';
import B from './src/bendsheet.js';
import { publishResult, takePending } from './src/aios.js';
import { askAi } from './modules/applemf';
import { getTokens } from './src/shell/tokens.js';

const T = getTokens('dense');

const ANGLES = [10, 22.5, 30, 45, 60];
const SADDLE_OUTER = [11.25, 22.5, 30];

const fmt = (v) => B.formatInches(v);
const deg = (v) => {
  const n = Number(v);
  if (Number.isInteger(n)) return String(n);
  return n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
};

function Num({ label, value, onChange, suffix, placeholder, keyboard }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          value={value}
          onChangeText={onChange}
          keyboardType={keyboard || 'decimal-pad'}
          placeholder={placeholder || '0'}
          placeholderTextColor={T.color.muted}
          autoCapitalize="none"
        />
        {suffix ? <Text style={styles.suffix}>{suffix}</Text> : null}
      </View>
    </View>
  );
}

function Chip({ label, on, onPress }) {
  return (
    <TouchableOpacity style={[styles.chip, on ? styles.chipOn : null]} onPress={onPress}>
      <Text style={[styles.chipText, on ? styles.chipTextOn : null]}>{label}</Text>
    </TouchableOpacity>
  );
}

function Toggle({ label, value, onPress }) {
  return (
    <TouchableOpacity style={styles.toggle} onPress={onPress}>
      <Text style={styles.toggleLabel}>{label}</Text>
      <View style={[styles.pill, value ? styles.pillOn : null]}>
        <Text style={[styles.pillText, value ? styles.pillTextOn : null]}>{value ? 'On' : 'Off'}</Text>
      </View>
    </TouchableOpacity>
  );
}

function Big({ value, unit, caption }) {
  return (
    <View style={styles.bigWrap}>
      <Text style={styles.big}>
        {value}
        {unit ? <Text style={styles.bigUnit}> {unit}</Text> : null}
      </Text>
      {caption ? <Text style={styles.caption}>{caption}</Text> : null}
    </View>
  );
}

function Row({ k, v, strong }) {
  return (
    <View style={styles.rowLine}>
      <Text style={styles.rowKey}>{k}</Text>
      <Text style={[styles.rowVal, strong ? styles.rowValStrong : null]}>{v}</Text>
    </View>
  );
}

function Plain({ text }) {
  if (!text) return null;
  return (
    <View style={styles.plainWrap}>
      <Text style={styles.plainLabel}>In plain words</Text>
      <Text style={styles.plain}>{text}</Text>
    </View>
  );
}

function AngleMeter({ reading, onZero, onUse, off }) {
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Live angle from the phone</Text>
      <Text style={styles.muted}>
        Lay the phone on the pipe and bend until the reading matches your target. It never feeds a second set of
        numbers.
      </Text>
      <Text style={styles.meter}>{reading === null ? '—' : `${reading.toFixed(1)}°`}</Text>
      <View style={styles.btnRow}>
        <TouchableOpacity style={styles.btnSmall} onPress={onZero}>
          <Text style={styles.btnText}>Zero here</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.btnSmall} onPress={onUse}>
          <Text style={styles.btnText}>Use reading</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.btnSmall} onPress={off}>
          <Text style={styles.btnText}>Stop</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

export default function App() {
  const [tab, setTab] = useState('offset');
  const [showCard, setShowCard] = useState(false);

  const [depth, setDepth] = useState('4.5');
  const [angle, setAngle] = useState('30');
  const [start, setStart] = useState('');

  const [height, setHeight] = useState('3');
  const [outerAngle, setOuterAngle] = useState('22.5');

  const [totalAngle, setTotalAngle] = useState('90');
  const [radius, setRadius] = useState('32');
  const [shots, setShots] = useState('12');

  const [stub, setStub] = useState('12');
  const [takeUp, setTakeUp] = useState('5');

  const [sensorOn, setSensorOn] = useState(false);
  const [zeroAt, setZeroAt] = useState(null);
  const [pitch, setPitch] = useState(null);
  const [plain, setPlain] = useState('');
  const subRef = useRef(null);

  // 倾角计：只读角度，不参与算术
  useEffect(() => {
    if (!sensorOn) {
      if (subRef.current) {
        subRef.current.remove();
        subRef.current = null;
      }
      return undefined;
    }
    let cancelled = false;
    DeviceMotion.setUpdateInterval(200);
    try {
      subRef.current = DeviceMotion.addListener(({ rotation }) => {
        if (cancelled || !rotation) return;
        setPitch((rotation.beta || 0) * 180 / Math.PI);
      });
    } catch (e) {
      setSensorOn(false);
    }
    return () => {
      cancelled = true;
      if (subRef.current) {
        subRef.current.remove();
        subRef.current = null;
      }
    };
  }, [sensorOn]);

  const reading = useMemo(() => {
    if (pitch === null) return null;
    if (zeroAt === null) return Math.abs(pitch);
    return Math.abs(pitch - zeroAt);
  }, [pitch, zeroAt]);

  const startVal = start.trim() === '' ? 0 : Number(start);

  let off = null;
  let offErr = '';
  try {
    off = B.offsetMarks({ depth: Number(depth), angle: Number(angle), start: startVal });
  } catch (e) {
    offErr = e.message;
  }

  let sad = null;
  let sadErr = '';
  try {
    sad = B.saddle3Marks({ height: Number(height), outerAngle: Number(outerAngle), start: startVal });
  } catch (e) {
    sadErr = e.message;
  }

  let seg = null;
  let segErr = '';
  try {
    seg = B.segmentBend({ totalAngle: Number(totalAngle), radius: Number(radius), shots: Number(shots) });
  } catch (e) {
    segErr = e.message;
  }

  let stubRes = null;
  let stubErr = '';
  try {
    stubRes = B.stub90({ stub: Number(stub), takeUp: Number(takeUp) });
  } catch (e) {
    stubErr = e.message;
  }

  // Intent 带参数进门：只落到对应屏，算术仍走内核
  useEffect(() => {
    const pending = takePending();
    if (!pending || !pending.params) return;
    const p = pending.params;
    if (pending.intent === 'OffsetIntent') {
      if (p.depth) setDepth(String(p.depth));
      if (p.angle) setAngle(String(p.angle));
      if (p.start) setStart(String(p.start));
      setTab('offset');
    }
    if (pending.intent === 'SaddleIntent') {
      if (p.height) setHeight(String(p.height));
      if (p.outerAngle) setOuterAngle(String(p.outerAngle));
      setTab('saddle');
    }
    if (pending.intent === 'SegmentIntent') {
      if (p.totalAngle) setTotalAngle(String(p.totalAngle));
      if (p.radius) setRadius(String(p.radius));
      if (p.shots) setShots(String(p.shots));
      setTab('segment');
    }
  }, []);

  // 小组件只回显内核算出的那一个数
  useEffect(() => {
    let payload = null;
    if (tab === 'offset' && off) {
      payload = {
        title: showCard ? 'Between marks (card)' : 'Between marks',
        value: showCard && off.cardBetweenMarks !== null ? fmt(off.cardBetweenMarks) : fmt(off.betweenMarks),
        caption: `${angle}° offset · ${fmt(off.shrink)} shrink`,
      };
    } else if (tab === 'saddle' && sad) {
      payload = {
        title: 'Saddle marks',
        value: `${fmt(sad.mark2)} / ${fmt(sad.mark3)}`,
        caption: `${outerAngle}° outer · ${fmt(sad.shrink)} shrink`,
      };
    } else if (tab === 'segment' && seg) {
      payload = {
        title: 'Per shot',
        value: `${deg(seg.perShotAngle)}°`,
        caption: `${fmt(seg.spacingAlongPipe)} along the pipe`,
      };
    }
    if (!payload) return undefined;
    const timer = setTimeout(() => publishResult(payload), 800);
    return () => clearTimeout(timer);
  }, [tab, showCard, depth, angle, start, height, outerAngle, totalAngle, radius, shots]);

  // Foundation Models 只做“翻译”，不产生新数字
  useEffect(() => {
    let base = '';
    if (tab === 'offset' && off) {
      base = `Offset ${depth} in at ${angle} degrees: marks ${fmt(off.mark1)} and ${fmt(off.mark2)}, ${fmt(
        off.betweenMarks
      )} apart, run shrinks by ${fmt(off.shrink)}.`;
    } else if (tab === 'saddle' && sad) {
      base = `Three point saddle ${height} in high with ${outerAngle} degree outer and ${deg(
        sad.centerAngle
      )} degree center: marks ${fmt(sad.mark1)}, ${fmt(sad.mark2)}, ${fmt(sad.mark3)}, shrink ${fmt(sad.shrink)}.`;
    } else if (tab === 'segment' && seg) {
      base = `${totalAngle} degree bend at ${radius} in radius in ${seg.shots} shots: ${deg(
        seg.perShotAngle
      )} degrees per shot, ${fmt(seg.spacingAlongPipe)} along the pipe.`;
    }
    if (!base) {
      setPlain('');
      return undefined;
    }
    setPlain(base);
    let cancelled = false;
    const timer = setTimeout(async () => {
      const text = await askAi(
        `Rewrite this conduit bending result as one short sentence for an electrician. Keep every number exactly: ${base}`,
        'You only reword the numbers you are given. Never invent multipliers, angles, pipe sizes, or code advice.'
      );
      if (!cancelled && text && text.trim()) setPlain(text.trim());
    }, 900);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [tab, depth, angle, start, height, outerAngle, totalAngle, radius, shots]);

  const tabs = [
    { key: 'offset', label: 'Offset' },
    { key: 'saddle', label: 'Saddle' },
    { key: 'segment', label: 'Segment' },
  ];

  return (
    <SafeAreaView style={styles.page}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <Text style={styles.title}>BendSheet</Text>
        <Text style={styles.sub}>Exact trims vs the card · one-time purchase</Text>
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

      <ScrollView style={styles.scroll} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {tab === 'offset' ? (
          <View style={styles.stack}>
            <View style={styles.card}>
              <Num label="Offset depth" value={depth} onChange={setDepth} suffix="in" />
              <Text style={styles.label}>Bend angle</Text>
              <View style={styles.chips}>
                {ANGLES.map((a) => (
                  <Chip key={a} label={`${a}°`} on={String(a) === angle} onPress={() => setAngle(String(a))} />
                ))}
              </View>
              <Num label="Or type any angle" value={angle} onChange={setAngle} suffix="°" />
              <Num
                label="First mark from the end (optional)"
                value={start}
                onChange={setStart}
                suffix="in"
                placeholder="blank = 0"
              />
              <Toggle
                label="Show the card value as the big number"
                value={showCard}
                onPress={() => setShowCard((v) => !v)}
              />
            </View>

            {off ? (
              <View>
                <Big
                  value={showCard && off.cardBetweenMarks !== null ? fmt(off.cardBetweenMarks) : fmt(off.betweenMarks)}
                  unit="between marks"
                  caption={
                    off.cardBetweenMarks === null
                      ? 'No card value for this angle: exact trigonometry only.'
                      : `Exact ${fmt(off.betweenMarks)} vs card ${fmt(off.cardBetweenMarks)} (${
                          off.deltaBetween > 0 ? '+' : ''
                        }${fmt(off.deltaBetween)}). Card shrink ${fmt(off.cardShrink)}.`
                  }
                />
                <Plain text={plain} />
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Marks along the pipe</Text>
                  <Row k="Mark 1" v={fmt(off.mark1)} strong />
                  <Row k="Mark 2" v={fmt(off.mark2)} strong />
                  <Row k="Exact spacing" v={fmt(off.betweenMarks)} />
                  <Row k="Card spacing" v={off.cardBetweenMarks === null ? '—' : fmt(off.cardBetweenMarks)} />
                  <Row k="Exact shrink" v={fmt(off.shrink)} />
                  <Row k="Card shrink" v={off.cardShrink === null ? '—' : fmt(off.cardShrink)} />
                  <Row k="Multiplier (csc)" v={off.multiplier.toFixed(4)} />
                </View>
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>On the bender</Text>
                  <Text style={styles.row}>1 · First bend on the arrow, second on the star (hand bender).</Text>
                  <Text style={styles.row}>2 · Both bends the same way, same angle, same plane.</Text>
                  <Text style={styles.row}>3 · Cut the run shorter by the shrink above, not by the spacing.</Text>
                </View>
              </View>
            ) : (
              <Text style={styles.warn}>{offErr}</Text>
            )}
          </View>
        ) : null}

        {tab === 'saddle' ? (
          <View style={styles.stack}>
            <View style={styles.card}>
              <Num label="Obstruction height" value={height} onChange={setHeight} suffix="in" />
              <Text style={styles.label}>Outer bend angle (center = 2×)</Text>
              <View style={styles.chips}>
                {SADDLE_OUTER.map((a) => (
                  <Chip
                    key={a}
                    label={`${a}°`}
                    on={String(a) === outerAngle}
                    onPress={() => setOuterAngle(String(a))}
                  />
                ))}
              </View>
              <Num label="Or type the outer angle" value={outerAngle} onChange={setOuterAngle} suffix="°" />
              <Num
                label="First mark from the end (optional)"
                value={start}
                onChange={setStart}
                suffix="in"
                placeholder="blank = 0"
              />
            </View>

            {sad ? (
              <View>
                <Big
                  value={`${fmt(sad.betweenMarks)} ×2`}
                  unit=""
                  caption={`Center bend ${deg(sad.centerAngle)}°, outer ${sad.outerAngle}°. Card rule says ${fmt(
                    sad.cardBetweenMarks
                  )} each side (2.5× height); exact geometry says ${fmt(sad.betweenMarks)}.`}
                />
                <Plain text={plain} />
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Marks along the pipe</Text>
                  <Row k="Mark 1 (outer)" v={fmt(sad.mark1)} strong />
                  <Row k="Mark 2 (center)" v={fmt(sad.mark2)} strong />
                  <Row k="Mark 3 (outer)" v={fmt(sad.mark3)} strong />
                  <Row k="Exact spacing" v={fmt(sad.betweenMarks)} />
                  <Row k="Card spacing" v={fmt(sad.cardBetweenMarks)} />
                  <Row k="Delta vs card" v={`${sad.deltaBetween > 0 ? '+' : ''}${fmt(sad.deltaBetween)}`} />
                  <Row k="Exact shrink" v={fmt(sad.shrink)} />
                  <Row k="Card shrink (3/16 per inch)" v={fmt(sad.cardShrink)} />
                </View>
                <Text style={styles.note}>
                  Two answers, labelled on purpose: the card rule is a field shortcut, the exact column is the geometry
                  it rounds. If your foreman quotes 2.5×, use the card number; nothing here hides which one you used.
                </Text>
              </View>
            ) : (
              <Text style={styles.warn}>{sadErr}</Text>
            )}
          </View>
        ) : null}

        {tab === 'segment' ? (
          <View style={styles.stack}>
            <View style={styles.card}>
              <Num label="Total bend angle" value={totalAngle} onChange={setTotalAngle} suffix="°" />
              <Num label="Bend radius" value={radius} onChange={setRadius} suffix="in" />
              <Num label="Number of shots" value={shots} onChange={setShots} suffix="n" />
            </View>

            {seg ? (
              <View>
                <Big
                  value={`${deg(seg.perShotAngle)}°`}
                  unit="per shot"
                  caption={`Developed length ${fmt(seg.developedLength)}`}
                />
                <Plain text={plain} />
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Spacing</Text>
                  <Row k="Along the pipe" v={fmt(seg.spacingAlongPipe)} strong />
                  <Row k="Straight-line chord" v={fmt(seg.chordBetweenMarks)} />
                  <Row k="Developed length" v={fmt(seg.developedLength)} />
                  <Row k="Shots" v={String(seg.shots)} />
                </View>
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>90° stub check</Text>
                  <Num label="Target stub" value={stub} onChange={setStub} suffix="in" />
                  <Num label="Your bender take-up" value={takeUp} onChange={setTakeUp} suffix="in" />
                  {stubRes ? (
                    <Text style={styles.water}>Mark at {fmt(stubRes.mark)} from the end.</Text>
                  ) : (
                    <Text style={styles.warn}>{stubErr}</Text>
                  )}
                  <Text style={styles.muted}>
                    Take-up is yours, not ours: 1/2&quot; hand benders are usually 5 in, 3/4&quot; 6 in, 1&quot; 8 in —
                    check the shoe before you trust it.
                  </Text>
                </View>
              </View>
            ) : (
              <Text style={styles.warn}>{segErr}</Text>
            )}
          </View>
        ) : null}

        {sensorOn || reading !== null ? (
          <AngleMeter
            reading={reading}
            onZero={() => setZeroAt(pitch)}
            onUse={() => {
              if (reading !== null) setAngle(String(Number(reading.toFixed(1))));
            }}
            off={() => {
              setSensorOn(false);
              setPitch(null);
            }}
          />
        ) : (
          <TouchableOpacity style={styles.btn} onPress={() => setSensorOn(true)}>
            <Text style={styles.btnText}>Measure the bend angle</Text>
          </TouchableOpacity>
        )}

        <Text style={styles.note}>
          Field geometry only. Pick the conduit and the bender per your local code and the manufacturer’s
          instructions; this app does not size conduits, judge fill, or approve an installation.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: T.color.bg, alignItems: 'center' },
  header: { paddingHorizontal: T.space.page, paddingTop: 10, width: '100%', maxWidth: 760 },
  title: { fontSize: T.type.display - 10, fontWeight: '800', color: T.color.text, letterSpacing: -1 },
  sub: { fontSize: T.type.label + 1, color: T.color.muted, marginTop: 3 },
  tabBar: { flexDirection: 'row', paddingHorizontal: T.space.page, gap: 8, marginTop: 14, width: '100%', maxWidth: 760 },
  tab: {
    paddingVertical: 9,
    paddingHorizontal: 16,
    borderRadius: T.radius.chip,
    borderWidth: 1,
    borderColor: T.color.border,
    backgroundColor: T.color.surface,
  },
  tabOn: { backgroundColor: T.color.accent, borderColor: T.color.accent },
  tabText: { color: T.color.muted, fontSize: T.type.body - 2 },
  tabTextOn: { color: '#0B0F14', fontWeight: '700' },
  scroll: { width: '100%', maxWidth: 760, flex: 1 },
  body: { padding: T.space.page, paddingBottom: 56 },
  stack: { gap: T.space.gap },
  card: {
    backgroundColor: T.color.surface,
    borderColor: T.color.border,
    borderWidth: 1,
    borderRadius: T.radius.card,
    padding: T.space.row,
    gap: 10,
    marginTop: T.space.gap,
  },
  cardTitle: { fontSize: T.type.title - 8, fontWeight: '700', color: T.color.text },
  field: { gap: 6 },
  label: { fontSize: T.type.label, color: T.color.muted, textTransform: 'uppercase', letterSpacing: 0.9 },
  inputRow: { flexDirection: 'row', alignItems: 'center' },
  input: {
    flex: 1,
    backgroundColor: T.color.bg,
    borderColor: T.color.border,
    borderWidth: 1,
    borderRadius: T.radius.button,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: T.type.body + 3,
    color: T.color.text,
    fontFamily: T.type.mono,
  },
  suffix: { width: 56, textAlign: 'right', color: T.color.muted, fontSize: T.type.label + 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: T.radius.chip,
    borderWidth: 1,
    borderColor: T.color.border,
    backgroundColor: T.color.bg,
  },
  chipOn: { backgroundColor: T.color.accent, borderColor: T.color.accent },
  chipText: { color: T.color.muted, fontSize: T.type.body - 3 },
  chipTextOn: { color: '#0B0F14', fontWeight: '700' },
  toggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  toggleLabel: { fontSize: T.type.body - 2, color: T.color.muted, flex: 1 },
  pill: {
    minWidth: 60,
    alignItems: 'center',
    paddingVertical: 6,
    borderRadius: T.radius.chip,
    borderWidth: 1,
    borderColor: T.color.border,
    backgroundColor: T.color.bg,
  },
  pillOn: { backgroundColor: T.color.ok, borderColor: T.color.ok },
  pillText: { fontSize: T.type.label + 1, color: T.color.muted },
  pillTextOn: { color: '#0B0F14', fontWeight: '700' },
  bigWrap: { marginTop: T.space.gap },
  big: { fontSize: T.type.display - 2, fontWeight: '800', color: T.color.accent, letterSpacing: -1, fontFamily: T.type.mono },
  bigUnit: { fontSize: T.type.title - 4, color: T.color.text },
  caption: { fontSize: T.type.label + 2, color: T.color.muted, marginTop: 6, lineHeight: 19 },
  rowLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: T.color.border,
  },
  rowKey: { fontSize: T.type.body - 2, color: T.color.muted },
  rowVal: { fontSize: T.type.body - 1, color: T.color.text, fontFamily: T.type.mono },
  rowValStrong: { color: T.color.accent, fontWeight: '700' },
  row: { fontSize: T.type.body - 2, color: T.color.text, fontFamily: T.type.mono, lineHeight: 21 },
  water: { fontSize: T.type.body - 1, color: T.color.accent },
  meter: { fontSize: T.type.display - 14, fontWeight: '800', color: T.color.accent, fontFamily: T.type.mono },
  btnRow: { flexDirection: 'row', gap: 8 },
  btn: {
    paddingVertical: 11,
    paddingHorizontal: 16,
    borderRadius: T.radius.button,
    borderWidth: 1,
    borderColor: T.color.border,
    backgroundColor: T.color.bg,
    alignItems: 'center',
    marginTop: 8,
  },
  btnSmall: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: T.radius.button,
    borderWidth: 1,
    borderColor: T.color.border,
    backgroundColor: T.color.bg,
    alignItems: 'center',
  },
  btnText: { color: T.color.text, fontSize: T.type.label + 2, fontWeight: '600' },
  note: { fontSize: T.type.label, color: T.color.muted, lineHeight: 18, marginTop: 10 },
  plainWrap: { marginTop: 12, borderLeftWidth: 3, borderLeftColor: T.color.accent, paddingLeft: 10 },
  plainLabel: {
    fontSize: T.type.label - 1,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: T.color.accent,
    marginBottom: 4,
  },
  plain: { fontSize: T.type.label + 1, color: T.color.text, lineHeight: 20 },
  muted: { fontSize: T.type.label + 2, color: T.color.muted, lineHeight: 19 },
  warn: { color: T.color.danger, fontSize: T.type.label + 2, marginTop: 10 },
});
