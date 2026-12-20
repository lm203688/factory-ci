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
import * as C from './src/conduitmath.js';
import { publishResult, takePending } from './src/aios.js';
import { getTokens } from './src/shell/tokens.js';

const T = getTokens('lite');
const STORE_KEY = 'conduitmath:v1';

const SIZE_KEYS = C.SIZES.map((s) => s.id);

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
      <Text style={styles.statVal}>{v}</Text>
      {note ? <Text style={styles.statNote}>{note}</Text> : null}
    </View>
  );
}

export default function App() {
  const [tab, setTab] = useState('stub');

  const [sizeId, setSizeId] = useState('emt050');
  const [radius, setRadius] = useState('4.0');
  const [takeUp, setTakeUp] = useState('5.0');
  const [stubTarget, setStubTarget] = useState('12');

  const [rise, setRise] = useState('10');
  const [angle, setAngle] = useState(30);

  const [obstacleH, setObstacleH] = useState('6');
  const [obstacleW, setObstacleW] = useState('8');
  const [segTotal, setSegTotal] = useState('180');
  const [segMax, setSegMax] = useState('');

  const [loaded, setLoaded] = useState(false);

  const size = C.sizeById(sizeId);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORE_KEY);
        if (raw) {
          const p = JSON.parse(raw);
          if (p.sizeId) setSizeId(p.sizeId);
          if (p.radius) setRadius(p.radius);
        }
      } catch (e) {
        // unreadable store: keep defaults, never block the calculation
      }
      setLoaded(true);
    })();
  }, []);

  useEffect(() => {
    if (!loaded) return;
    AsyncStorage.setItem(STORE_KEY, JSON.stringify({ sizeId, radius })).catch(() => {});
  }, [sizeId, radius, loaded]);

  useEffect(() => {
    const pending = takePending();
    if (!pending || !pending.params) return;
    const p = pending.params;
    if (pending.intent === 'OffsetIntent') {
      if (p.rise) setRise(String(p.rise));
      if (p.theta) setAngle(Number(p.theta));
      setTab('offset');
    }
    if (pending.intent === 'StubIntent') {
      if (p.target) setStubTarget(String(p.target));
      setTab('stub');
    }
  }, []);

  const R = Number(radius) || 0;

  let stub = null;
  let stubErr = '';
  try {
    stub = C.stub90({ target: Number(stubTarget), radius: R, takeUp: Number(takeUp) });
  } catch (e) {
    stubErr = e.message;
  }

  let off = null;
  let offErr = '';
  try {
    off = C.offset({ rise: Number(rise), theta: angle, radius: R });
  } catch (e) {
    offErr = e.message;
  }

  let sad = null;
  let sadErr = '';
  try {
    sad = C.saddle3({ height: Number(obstacleH), width: Number(obstacleW), theta: angle });
  } catch (e) {
    sadErr = e.message;
  }

  let seg = null;
  let segErr = '';
  try {
    seg = C.segmentBend({
      totalAngle: Number(segTotal),
      maxPerPass: segMax === '' ? Math.min(30, size.maxBendPerPass) : Number(segMax),
      radius: R,
    });
  } catch (e) {
    segErr = e.message;
  }

  const checks = C.checksFor(size, R);

  useEffect(() => {
    let payload = null;
    if (tab === 'stub' && stub) {
      payload = { title: 'Stub mark', value: `${C.__internal.fixed(stub.mark)} in`, caption: `${size.label} · 90 deg` };
    } else if (tab === 'offset' && off) {
      payload = { title: 'Offset', value: `${C.__internal.fixed(off.leg)} in`, caption: `${angle} deg · ${rise} in rise` };
    } else if (tab === 'saddle' && sad) {
      payload = { title: 'Saddle', value: `+/- ${C.__internal.fixed(sad.halfSpan)} in`, caption: `${angle} deg · H ${obstacleH} in` };
    }
    if (!payload) return undefined;
    const timer = setTimeout(() => publishResult(payload), 800);
    return () => clearTimeout(timer);
  }, [tab, stub ? stub.mark : 0, off ? off.leg : 0, sad ? sad.halfSpan : 0, sizeId, angle, rise, obstacleH]);

  const tabs = [
    { key: 'stub', label: 'Stub' },
    { key: 'offset', label: 'Offset' },
    { key: 'saddle', label: 'Saddle' },
  ];

  const fmt = C.__internal.fixed;

  return (
    <SafeAreaView style={styles.page}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <Text style={styles.title}>ConduitMath</Text>
        <Text style={styles.sub}>Stub, offset and saddle marks from the shoe radius</Text>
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
        <View style={styles.card}>
          <Text style={styles.label}>Conduit size</Text>
          <View style={styles.row}>
            {SIZE_KEYS.map((k) => (
              <TouchableOpacity
                key={k}
                onPress={() => {
                  setSizeId(k);
                  setRadius(String(C.sizeById(k).radius));
                  setTakeUp(String(C.sizeById(k).takeUp90));
                }}
                style={[styles.chip, sizeId === k ? styles.chipOn : null]}
              >
                <Text style={[styles.chipText, sizeId === k ? styles.chipTextOn : null]}>
                  {C.sizeById(k).label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <Field
            label="Shoe radius R"
            value={radius}
            suffix="in"
            onChange={setRadius}
            hint={`${size.label} default ${size.radius}" · minimum ${size.minRadius}"`}
          />
        </View>

        {tab === 'stub' ? (
          <View>
            <View style={styles.card}>
              <Field label="90 degree take-up" value={takeUp} suffix="in" onChange={setTakeUp} />
              <Field label="Stub length wanted" value={stubTarget} suffix="in" onChange={setStubTarget} />
              <Text style={styles.footnote}>
                Mark from the free end. Take-up is what your bender eats; change it and the mark moves — no re-run of
                the whole sheet.
              </Text>
            </View>
            {stub ? (
              <View>
                <Big
                  value={fmt(stub.mark)}
                  unit="in mark"
                  hint={`Back of the 90 sits ${fmt(stub.takeUp)} in from the mark; arc gain from the shoe is ${fmt(stub.gainGeom)} in.`}
                />
                <View style={styles.card}>
                  <Row k="Take-up used" v={`${fmt(stub.takeUp)} in`} note="Bender table value" />
                  <Row
                    k="Geometry gain"
                    v={`${fmt(stub.gainGeom)} in`}
                    note="2R − (π/2)R at 90 deg, from the shoe radius alone"
                  />
                  <Row
                    k="Table vs geometry"
                    v={`${fmt(stub.tableVsGeom)} in`}
                    note="How far your bender's number sits from the arc"
                  />
                </View>
              </View>
            ) : (
              <Text style={styles.warn}>{stubErr || 'Fill in stub length and take-up.'}</Text>
            )}
          </View>
        ) : null}

        {tab === 'offset' ? (
          <View>
            <View style={styles.card}>
              <Field label="Offset rise" value={rise} suffix="in" onChange={setRise} />
              <Text style={styles.label}>Bend angle</Text>
              <View style={styles.row}>
                {C.ANGLES.map((a) => (
                  <TouchableOpacity
                    key={a}
                    onPress={() => setAngle(a)}
                    style={[styles.chip, angle === a ? styles.chipOn : null]}
                  >
                    <Text style={[styles.chipText, angle === a ? styles.chipTextOn : null]}>{a}°</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
            {off ? (
              <View>
                <Big
                  value={fmt(off.leg)}
                  unit="in between marks"
                  hint={`Second mark goes ${fmt(off.leg)} in after the first; the run ends up ${fmt(off.geomShrink)} in shorter, so lay out ${fmt(off.leg - off.geomShrink)} in of travel for a ${rise} in rise.`}
                />
                <View style={styles.card}>
                  <Row k="Multiplier" v={`${fmt(off.multiplier)} in per in of rise`} note="1 / sin θ" />
                  <Row
                    k="Shrink (geometry)"
                    v={`${fmt(off.geomShrink)} in`}
                    note="rise × (1 − cos θ) / sin θ, no table involved"
                  />
                  <Row
                    k="Shrink (shop table)"
                    v={off.shop ? `${off.shop.label} per in = ${fmt(off.shop.value * Number(rise))} in` : 'not tabulated'}
                    note="What most benders teach"
                  />
                  <Row
                    k="Table vs geometry"
                    v={off.tableDelta === null ? '—' : `${fmt(off.tableDelta)} in`}
                    note="Over 1/8 in means the table no longer matches your angle"
                  />
                  {off.radiusShrink ? (
                    <Row
                      k="Arc correction"
                      v={`${fmt(off.radiusShrink)} in`}
                      note="2R·tan(θ/2) − Rθ, the material saved inside the bend"
                    />
                  ) : null}
                </View>
              </View>
            ) : (
              <Text style={styles.warn}>{offErr || 'Enter a rise to lay out the marks.'}</Text>
            )}
          </View>
        ) : null}

        {tab === 'saddle' ? (
          <View>
            <View style={styles.card}>
              <Field label="Obstruction height" value={obstacleH} suffix="in" onChange={setObstacleH} />
              <Field label="Obstruction width" value={obstacleW} suffix="in" onChange={setObstacleW} />
              <Text style={styles.label}>Bend angle</Text>
              <View style={styles.row}>
                {C.ANGLES.map((a) => (
                  <TouchableOpacity
                    key={a}
                    onPress={() => setAngle(a)}
                    style={[styles.chip, angle === a ? styles.chipOn : null]}
                  >
                    <Text style={[styles.chipText, angle === a ? styles.chipTextOn : null]}>{a}°</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {sad ? (
              <View>
                <Big
                  value={`±${fmt(sad.halfSpan)}`}
                  unit="in from center"
                  hint={`Three bends at ${angle}°: center mark over the obstruction, side marks ${fmt(sad.halfSpan)} in either side, ${fmt(sad.span)} in total.`}
                />
                <View style={styles.card}>
                  <Row k="Left mark" v={`${fmt(sad.leftMark)} in`} note="Negative = toward the free end" />
                  <Row k="Right mark" v={`${fmt(sad.rightMark)} in`} note="Positive = away from the free end" />
                  <Row k="Rise leg between marks" v={`${fmt(sad.riseLeg)} in`} note="H / sin θ" />
                  <Row k="Run shrink" v={`${fmt(sad.shrink)} in`} note="Same triangle as an offset" />
                </View>
              </View>
            ) : (
              <Text style={styles.warn}>{sadErr || 'Enter the obstruction size.'}</Text>
            )}

            <View style={styles.card}>
              <Field label="Total angle needed" value={segTotal} suffix="deg" onChange={setSegTotal} />
              <Field
                label="Max per pass"
                value={segMax}
                suffix="deg"
                onChange={setSegMax}
                hint={`Blank = ${Math.min(30, size.maxBendPerPass)}°, the usual limit for ${size.label}`}
              />
            </View>
            {seg ? (
              <View style={styles.card}>
                <Row k="Passes" v={`${seg.segments} × ${fmt(seg.perSegment)}°`} note="ceil(total / max per pass)" />
                <Row k="Arc length total" v={`${fmt(seg.arcTotal)} in`} note="R × θ (radians)" />
                <Row k="Arc per pass" v={`${fmt(seg.arcPer)} in`} note="Mark spacing along the conduit" />
                <Row k="Chord per pass" v={`${fmt(seg.chordPer)} in`} note="Straight line between mark points" />
              </View>
            ) : (
              <Text style={styles.warn}>{segErr || 'Enter the total angle.'}</Text>
            )}

            <View style={styles.card}>
              <Text style={styles.label}>Checks</Text>
              {checks.length === 0 ? (
                <Text style={styles.ok}>Radius inside the {size.label} window. Nothing clamped.</Text>
              ) : (
                checks.map((c) => (
                  <Text key={c.code} style={styles.warn}>
                    {c.code}: {c.message}
                  </Text>
                ))
              )}
            </View>
          </View>
        ) : null}

        <Text style={styles.disclaimer}>
          Geometry, not code compliance. Conduit bending must still follow the manufacturer's bender instructions and
          the electrical code for your installation. Verify the first bend on scrap before you cut the run.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: T.color.bg },
  header: { paddingHorizontal: T.space.page, paddingTop: 8 },
  title: { fontSize: T.type.display, fontWeight: '700', color: T.color.text },
  sub: { fontSize: T.type.label + 1, color: T.color.muted, marginTop: 2 },
  tabBar: { flexDirection: 'row', paddingHorizontal: T.space.page, gap: 8, marginTop: 12 },
  tab: {
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: T.radius.chip,
    borderWidth: 1,
    borderColor: T.color.border,
  },
  tabOn: { backgroundColor: T.color.accent, borderColor: T.color.accent },
  tabText: { color: T.color.muted, fontSize: T.type.body - 2 },
  tabTextOn: { color: '#06110E', fontWeight: '700' },
  body: { padding: T.space.page, paddingBottom: 56, gap: T.space.gap },
  card: {
    backgroundColor: T.color.surface,
    borderColor: T.color.border,
    borderWidth: 1,
    borderRadius: T.radius.card,
    padding: T.space.row,
    gap: 12,
  },
  field: { gap: 6 },
  label: { fontSize: T.type.label, color: T.color.muted, textTransform: 'uppercase', letterSpacing: 0.7 },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: {
    flex: 1,
    backgroundColor: '#181F26',
    borderColor: T.color.border,
    borderWidth: 1,
    borderRadius: T.radius.button,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: T.type.body + 1,
    color: T.color.text,
  },
  suffix: { fontSize: T.type.label + 1, color: T.color.muted, minWidth: 44 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingVertical: 9,
    paddingHorizontal: 13,
    borderRadius: T.radius.chip,
    borderWidth: 1,
    borderColor: T.color.border,
    backgroundColor: '#181F26',
  },
  chipOn: { backgroundColor: T.color.accent, borderColor: T.color.accent },
  chipText: { fontSize: T.type.label + 1, color: T.color.text },
  chipTextOn: { color: '#06110E', fontWeight: '700' },
  result: {
    backgroundColor: '#0F1A18',
    borderColor: T.color.accent,
    borderWidth: 1,
    borderRadius: T.radius.card,
    padding: T.space.row + 6,
    gap: 6,
  },
  resultWarn: { borderColor: T.color.warn },
  bigNumber: { fontSize: T.type.display, fontWeight: '700', color: T.color.text, fontFamily: T.type.mono },
  bigUnit: { fontSize: T.type.title, color: T.color.accent },
  hint: { fontSize: T.type.label + 1, color: T.color.muted, lineHeight: 19 },
  statRow: { gap: 3 },
  statKey: { fontSize: T.type.label, color: T.color.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  statVal: { fontSize: T.type.body + 2, color: T.color.text, fontWeight: '600', fontFamily: T.type.mono },
  statNote: { fontSize: T.type.label, color: T.color.muted, lineHeight: 16 },
  footnote: { fontSize: T.type.label, color: T.color.muted, lineHeight: 18 },
  warn: { color: T.color.warn, fontSize: T.type.label + 1, lineHeight: 18 },
  ok: { color: T.color.ok, fontSize: T.type.label + 1 },
  disclaimer: { fontSize: T.type.label, color: T.color.muted, lineHeight: 18, marginTop: 10 },
});
