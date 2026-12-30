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
import * as K from './src/pourcure.js';
import { getTokens } from './src/shell/tokens.js';
import { publishResult, takePending, setSpotlightJson, syncLiveActivity } from './src/aios.js';

const T = getTokens('dense');
const STORE_KEY = 'pourcure:v1';

const ELEMENT_IDS = ['wall', 'column', 'beamSide', 'archCenter', 'joistSoffit', 'oneWaySlab'];
const ELEMENT_LABELS = {
  wall: 'Wall',
  column: 'Column',
  beamSide: 'Beam side',
  archCenter: 'Arch center',
  joistSoffit: 'Joist / beam soffit',
  oneWaySlab: 'One-way slab',
};
const CEMENTS = ['I', 'II', 'III'];
const STRENGTHS = [50, 65, 85, 95];

const DEFAULT = {
  name: 'Garage slab',
  element: 'oneWaySlab',
  spanFt: '12',
  minDimIn: '6',
  cement: 'I',
  strengthPct: 85,
  airTempF: '38',
  placeISO: new Date().toISOString(),
  readings: [],
  unit: 'F',
};

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
}

function fmt(v, d = 1) {
  return Number.isFinite(v) ? v.toFixed(d) : '—';
}

function pad(n) {
  return n < 10 ? '0' + n : String(n);
}

function stamp(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return (
    d.getFullYear() +
    '-' +
    pad(d.getMonth() + 1) +
    '-' +
    pad(d.getDate()) +
    ' ' +
    pad(d.getHours()) +
    ':' +
    pad(d.getMinutes())
  );
}

/** 把不定间隔的现场读数线性插值到 1 小时网格：内核只吃等间隔序列 */
function hourlySeries(readings) {
  if (!readings || readings.length < 2) return null;
  const pts = readings
    .map((r) => ({ t: new Date(r.at).getTime(), f: Number(r.f) }))
    .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.f))
    .sort((a, b) => a.t - b.t);
  if (pts.length < 2) return null;
  const spanH = (pts[pts.length - 1].t - pts[0].t) / 3600000;
  if (!(spanH >= 1)) return null;
  const n = Math.floor(spanH) + 1;
  const temps = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const at = pts[0].t + i * 3600000;
    while (j < pts.length - 2 && pts[j + 1].t < at) j++;
    const a = pts[j];
    const b = pts[j + 1];
    if (!b) {
      temps.push(a.f);
      continue;
    }
    const k = b.t === a.t ? 0 : (at - a.t) / (b.t - a.t);
    temps.push(a.f + (b.f - a.f) * Math.max(0, Math.min(1, k)));
  }
  return { startISO: new Date(pts[0].t).toISOString(), temps, dtHours: 1, spanH };
}

function Field({ label, value, onChange, suffix, hint, keyboard }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          value={String(value)}
          onChangeText={onChange}
          keyboardType={keyboard || 'decimal-pad'}
          placeholder="0"
          placeholderTextColor={T.color.muted}
        />
        {suffix ? <Text style={styles.suffix}>{suffix}</Text> : null}
      </View>
      {hint ? <Text style={styles.footnote}>{hint}</Text> : null}
    </View>
  );
}

function Chip({ label, active, onPress }) {
  return (
    <TouchableOpacity onPress={onPress} style={[styles.chip, active ? styles.chipActive : null]}>
      <Text style={[styles.chipText, active ? styles.chipTextActive : null]}>{label}</Text>
    </TouchableOpacity>
  );
}

function StatRow({ k, v, note, tone }) {
  const toneStyle = tone === 'warn' ? styles.valWarn : tone === 'ok' ? styles.valOk : null;
  return (
    <View style={styles.statRow}>
      <Text style={styles.statKey}>{k}</Text>
      <Text style={[styles.statVal, toneStyle]}>{v}</Text>
      {note ? <Text style={styles.statNote}>{note}</Text> : null}
    </View>
  );
}

function Section({ title, children, note }) {
  return (
    <View style={styles.card}>
      {title ? <Text style={styles.sectionTitle}>{title}</Text> : null}
      {children}
      {note ? <Text style={styles.cardNote}>{note}</Text> : null}
    </View>
  );
}

function Source({ text }) {
  return <Text style={styles.source}>{'· ' + text}</Text>;
}

export default function App() {
  const [tab, setTab] = useState('pour');
  const [pour, setPour] = useState(DEFAULT);
  const [draftTemp, setDraftTemp] = useState('');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORE_KEY);
        if (raw) setPour(Object.assign({}, DEFAULT, JSON.parse(raw)));
      } catch (e) {
        // 读失败就用默认值，不阻塞首屏
      }
      setLoaded(true);
      const pending = await takePending();
      if (pending && typeof pending === 'object') {
        setPour((p) => Object.assign({}, p, {
          element: ELEMENT_IDS.includes(pending.element) ? pending.element : p.element,
          spanFt: pending.spanFt != null ? String(pending.spanFt) : p.spanFt,
        }));
        if (pending.tempF != null) setDraftTemp(String(pending.tempF));
      }
    })();
  }, []);

  useEffect(() => {
    if (!loaded) return;
    AsyncStorage.setItem(STORE_KEY, JSON.stringify(pour)).catch(() => {});
  }, [pour, loaded]);

  const set = (k, v) => setPour((p) => Object.assign({}, p, { [k]: v }));

  const element = pour.element;
  const isSpan = K.ELEMENTS[element] && K.ELEMENTS[element].kind === 'span';
  const spanFt = num(pour.spanFt);
  const minDim = num(pour.minDimIn);
  const airF = num(pour.airTempF);

  const place = useMemo(() => {
    if (!Number.isFinite(minDim) || !Number.isFinite(airF)) return null;
    try {
      return K.placementTemp({ airTempF: airF, minDimIn: minDim });
    } catch (e) {
      return null;
    }
  }, [minDim, airF]);

  const drop = useMemo(() => {
    if (!Number.isFinite(minDim)) return null;
    try {
      return K.maxDropF(minDim);
    } catch (e) {
      return null;
    }
  }, [minDim]);

  const target = useMemo(() => {
    try {
      return K.stripTargetHours({ element, spanFt: isSpan ? spanFt : 0 });
    } catch (e) {
      return null;
    }
  }, [element, isSpan, spanFt]);

  const series = useMemo(() => hourlySeries(pour.readings), [pour.readings]);

  const accumulated = useMemo(() => {
    if (!series) return null;
    try {
      return K.warmHours(series.temps, { dtHours: series.dtHours });
    } catch (e) {
      return null;
    }
  }, [series]);

  const ready = useMemo(() => {
    if (!series || !target) return null;
    try {
      return K.stripReady({
        startISO: series.startISO,
        tempsF: series.temps,
        dtHours: series.dtHours,
        element,
        spanFt: isSpan ? spanFt : 0,
      });
    } catch (e) {
      return null;
    }
  }, [series, target, element, isSpan, spanFt]);

  const meanTempF = useMemo(() => {
    if (!series) return null;
    const sum = series.temps.reduce((a, b) => a + b, 0);
    return sum / series.temps.length;
  }, [series]);

  const cure = useMemo(() => {
    const bucket = meanTempF == null ? 50 : meanTempF >= 60 ? 70 : 50;
    try {
      return K.curingDays({ strengthPct: pour.strengthPct, cementType: pour.cement, cureTempF: bucket });
    } catch (e) {
      return null;
    }
  }, [pour.strengthPct, pour.cement, meanTempF]);

  useEffect(() => {
    if (!ready || !loaded) return;
    const shown = ready.readyAtISO ? stamp(ready.readyAtISO) : 'short ' + fmt(ready.remainingHours) + ' h';
    publishResult({
      title: pour.name || 'Pour',
      value: shown,
      caption: ready.readyAtISO ? 'Strip ready' : 'Not yet above 50 F',
    });
    setSpotlightJson([
      { id: 'pour:' + (pour.name || 'untitled'), title: pour.name || 'Pour', subtitle: ELEMENT_LABELS[element] || element, value: shown },
    ]);
    // 锁屏 / 灵动岛倒计时：读数每变一次推一次，结论只在 JS 内核算一次
    syncLiveActivity({
      pourName: pour.name || 'Pour',
      stripLabel: shown,
      targetHours: ready.targetHours,
      accumulatedHours: ready.accumulatedHours,
      ready: !!ready.readyAtISO,
    });
  }, [ready, loaded, pour.name, element]);

  const addReading = () => {
    const f = num(draftTemp);
    if (!Number.isFinite(f)) return;
    const at = new Date().toISOString();
    setPour((p) => Object.assign({}, p, { readings: (p.readings || []).concat([{ at, f }]) }));
    setDraftTemp('');
  };

  const removeReading = (idx) => {
    setPour((p) => Object.assign({}, p, { readings: (p.readings || []).filter((_, i) => i !== idx) }));
  };

  const progress = target && accumulated != null ? Math.min(1, accumulated / target.hours) : 0;

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <Text style={styles.title}>PourCure</Text>
        <Text style={styles.sub}>
          Cure and strip times from ACI 306R / 347R, counted in hours above 50 F
        </Text>
      </View>

      <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
        {tab === 'pour' ? (
          <>
            <Section title="This pour">
              <Field label="Name" value={pour.name} onChange={(v) => set('name', v)} keyboard="default" />
              <Text style={styles.label}>Element</Text>
              <View style={styles.chipRow}>
                {ELEMENT_IDS.map((id) => (
                  <Chip key={id} label={ELEMENT_LABELS[id]} active={element === id} onPress={() => set('element', id)} />
                ))}
              </View>
              {isSpan ? (
                <Field
                  label="Clear span"
                  value={pour.spanFt}
                  onChange={(v) => set('spanFt', v)}
                  suffix="ft"
                  hint="Bands: under 10 ft, 10 to 20 ft, over 20 ft"
                />
              ) : null}
              <Field
                label="Smallest section dimension"
                value={pour.minDimIn}
                onChange={(v) => set('minDimIn', v)}
                suffix="in"
                hint="Decides the temperature band in Table 3.1"
              />
              <Field
                label="Air temperature at placement"
                value={pour.airTempF}
                onChange={(v) => set('airTempF', v)}
                suffix="F"
              />
            </Section>

            <Section title="Cement and target strength">
              <Text style={styles.label}>Cement type</Text>
              <View style={styles.chipRow}>
                {CEMENTS.map((c) => (
                  <Chip key={c} label={'Type ' + c} active={pour.cement === c} onPress={() => set('cement', c)} />
                ))}
              </View>
              <Text style={[styles.label, styles.labelGap]}>Target, % of 28-day strength</Text>
              <View style={styles.chipRow}>
                {STRENGTHS.map((s) => (
                  <Chip key={s} label={s + '%'} active={pour.strengthPct === s} onPress={() => set('strengthPct', s)} />
                ))}
              </View>
            </Section>

            {place ? (
              <Section title="Placement check" note={place.source + ', line 1 to 4'}>
                <StatRow k="Concrete as placed and kept" v={place.asPlacedF + ' F'} note={place.bandLabel} />
                <StatRow k="Minimum as mixed" v={place.asMixedF + ' F'} note={place.airBand} />
                <StatRow
                  k="Your air temperature"
                  v={fmt(airF, 0) + ' F'}
                  tone={Number.isFinite(airF) && airF < place.asMixedF ? 'warn' : 'ok'}
                  note={
                    Number.isFinite(airF) && airF < place.asMixedF
                      ? 'Below the mix temperature this table asks for: heat water or aggregate'
                      : 'Meets the table without preheating'
                  }
                />
                {drop ? (
                  <StatRow
                    k="Max drop in first 24 h after protection ends"
                    v={drop.dropF + ' F'}
                    note={'Section under ' + drop.band + ' band, ' + drop.source}
                  />
                ) : null}
              </Section>
            ) : null}
          </>
        ) : null}

        {tab === 'track' ? (
          <>
            <Section
              title="Temperature log"
              note="Readings may be at any spacing; the app interpolates them onto a 1 hour grid before counting"
            >
              <View style={styles.inputRow}>
                <TextInput
                  style={[styles.input, styles.inputWide]}
                  value={draftTemp}
                  onChangeText={setDraftTemp}
                  keyboardType="decimal-pad"
                  placeholder="Temp in F"
                  placeholderTextColor={T.color.muted}
                />
                <TouchableOpacity style={styles.addBtn} onPress={addReading}>
                  <Text style={styles.addBtnText}>Add now</Text>
                </TouchableOpacity>
              </View>
              {(pour.readings || []).length === 0 ? (
                <Text style={styles.empty}>No readings yet. Add the first one right after the pour.</Text>
              ) : (
                (pour.readings || []).map((r, i) => (
                  <View key={r.at + i} style={styles.readingRow}>
                    <Text style={styles.readingTime}>{stamp(r.at)}</Text>
                    <Text style={styles.readingTemp}>{fmt(r.f, 0)} F</Text>
                    <TouchableOpacity onPress={() => removeReading(i)}>
                      <Text style={styles.remove}>remove</Text>
                    </TouchableOpacity>
                  </View>
                ))
              )}
            </Section>

            {target && accumulated != null ? (
              <Section title="Above 50 F so far" note={target.source}>
                <Text style={styles.big}>
                  {fmt(accumulated) + ' / ' + target.hours + ' h'}
                </Text>
                <View style={styles.barTrack}>
                  <View style={[styles.barFill, { width: Math.round(progress * 100) + '%' }]} />
                </View>
                <StatRow
                  k="Status"
                  v={progress >= 1 ? 'Target met' : 'Short ' + fmt(ready ? ready.remainingHours : target.hours - accumulated) + ' h'}
                  tone={progress >= 1 ? 'ok' : 'warn'}
                />
                {meanTempF != null ? <StatRow k="Mean air in log" v={fmt(meanTempF, 0) + ' F'} /> : null}
              </Section>
            ) : (
              <Section title="Above 50 F so far" note="Add at least two readings an hour apart">
                <Text style={styles.empty}>Two readings are the minimum: the app needs a span to interpolate.</Text>
              </Section>
            )}
          </>
        ) : null}

        {tab === 'verdict' ? (
          <>
            <Section title="Strip the forms">
              {ready ? (
                <>
                  <Text style={styles.big}>{ready.readyAtISO ? stamp(ready.readyAtISO) : fmt(ready.remainingHours) + ' h short'}</Text>
                  <StatRow
                    k="Target"
                    v={ready.targetHours + ' h above 50 F'}
                    note={ELEMENT_LABELS[element] + (ready.spanBand ? ', ' + ready.spanBand : '')}
                  />
                  <StatRow k="Counted so far" v={fmt(ready.accumulatedHours) + ' h'} />
                  <StatRow k="Source" v={ready.source} />
                  {ready.readyAtISO ? null : (
                    <Text style={styles.warnBlock}>
                      Below 50 F the clock does not run. Keep the concrete warm or wait: the table only counts warm hours.
                    </Text>
                  )}
                </>
              ) : (
                <Text style={styles.empty}>Add readings on the Track tab to get a strip time.</Text>
              )}
            </Section>

            {cure ? (
              <Section title="Cure and protection" note={cure.source}>
                <Text style={styles.big}>{cure.days + ' days'}</Text>
                <StatRow
                  k="Basis"
                  v={cure.strengthPct + '% of 28-day strength, Type ' + cure.cementType}
                  note={'Curing at ' + cure.cureTempF + ' F'}
                />
                <Text style={styles.warnBlock}>
                  Days are consecutive only if the concrete stays at the stated temperature. Below it, extend.
                </Text>
              </Section>
            ) : null}

            <Section title="Where the numbers come from">
              {K.SOURCE_NOTES.map((s) => (
                <Source key={s} text={s} />
              ))}
              <Text style={styles.cardNote}>
                Planning tool, not structural design. Contract documents and job-cured cylinders win every time.
              </Text>
            </Section>
          </>
        ) : null}
      </ScrollView>

      <View style={styles.tabs}>
        {[
          ['pour', 'Pour'],
          ['track', 'Track'],
          ['verdict', 'Verdict'],
        ].map(([id, label]) => (
          <TouchableOpacity key={id} style={[styles.tab, tab === id ? styles.tabActive : null]} onPress={() => setTab(id)}>
            <Text style={[styles.tabText, tab === id ? styles.tabTextActive : null]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: T.color.bg },
  header: { paddingHorizontal: T.space.page, paddingTop: 8, paddingBottom: 6 },
  title: { color: T.color.text, fontSize: T.type.title, fontWeight: '700' },
  sub: { color: T.color.muted, fontSize: T.type.label, marginTop: 3, lineHeight: 16 },
  body: { flex: 1 },
  bodyContent: { paddingHorizontal: T.space.page, paddingBottom: 24 },
  card: {
    backgroundColor: T.color.surface,
    borderColor: T.color.border,
    borderWidth: 1,
    borderRadius: T.radius.card,
    padding: T.space.row,
    marginTop: T.space.gap,
  },
  sectionTitle: { color: T.color.text, fontSize: T.type.body, fontWeight: '700', marginBottom: 8 },
  cardNote: { color: T.color.muted, fontSize: T.type.label, marginTop: 8, lineHeight: 16 },
  field: { marginBottom: 8 },
  label: { color: T.color.muted, fontSize: T.type.label, marginBottom: 4, textTransform: 'uppercase', letterSpacing: 0.4 },
  labelGap: { marginTop: 10 },
  inputRow: { flexDirection: 'row', alignItems: 'center' },
  input: {
    flex: 1,
    color: T.color.text,
    fontSize: T.type.body,
    borderColor: T.color.border,
    borderWidth: 1,
    borderRadius: T.radius.button,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: T.color.bg,
  },
  inputWide: { marginRight: 8 },
  suffix: { color: T.color.muted, fontSize: T.type.label, marginLeft: 8, width: 24 },
  footnote: { color: T.color.muted, fontSize: T.type.label, marginTop: 4 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap' },
  chip: {
    borderColor: T.color.border,
    borderWidth: 1,
    borderRadius: T.radius.chip,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginRight: 6,
    marginBottom: 6,
  },
  chipActive: { backgroundColor: T.color.accent, borderColor: T.color.accent },
  chipText: { color: T.color.text, fontSize: T.type.label },
  chipTextActive: { color: '#0B0F14', fontWeight: '700' },
  statRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingVertical: 3 },
  statKey: { color: T.color.muted, fontSize: T.type.label, flexShrink: 1, paddingRight: 8 },
  statVal: { color: T.color.text, fontSize: T.type.body, fontWeight: '600' },
  valWarn: { color: T.color.warn },
  valOk: { color: T.color.ok },
  statNote: { color: T.color.muted, fontSize: T.type.label, marginLeft: 8, flexShrink: 1 },
  big: { color: T.color.text, fontSize: T.type.display, fontWeight: '700', marginBottom: 6 },
  barTrack: { height: 8, borderRadius: 4, backgroundColor: T.color.bg, borderColor: T.color.border, borderWidth: 1, marginBottom: 8 },
  barFill: { height: 6, borderRadius: 3, backgroundColor: T.color.ok },
  warnBlock: { color: T.color.warn, fontSize: T.type.label, lineHeight: 16, marginTop: 8 },
  empty: { color: T.color.muted, fontSize: T.type.label, lineHeight: 16 },
  source: { color: T.color.muted, fontSize: T.type.label, lineHeight: 16, marginTop: 2 },
  addBtn: {
    backgroundColor: T.color.accent,
    borderRadius: T.radius.button,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  addBtnText: { color: '#0B0F14', fontSize: T.type.label, fontWeight: '700' },
  readingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopColor: T.color.border,
    borderTopWidth: 1,
    paddingVertical: 6,
    marginTop: 6,
  },
  readingTime: { color: T.color.muted, fontSize: T.type.label, flex: 1 },
  readingTemp: { color: T.color.text, fontSize: T.type.body, fontWeight: '600', width: 64, textAlign: 'right' },
  remove: { color: T.color.danger, fontSize: T.type.label, marginLeft: 10 },
  tabs: {
    flexDirection: 'row',
    borderTopColor: T.color.border,
    borderTopWidth: 1,
    backgroundColor: T.color.surface,
  },
  tab: { flex: 1, paddingVertical: 12, alignItems: 'center' },
  tabActive: { borderTopColor: T.color.accent, borderTopWidth: 2 },
  tabText: { color: T.color.muted, fontSize: T.type.label, fontWeight: '600' },
  tabTextActive: { color: T.color.text },
});
