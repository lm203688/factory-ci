import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  Share,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as S from './src/diveledger.js';
import { getTokens } from './src/shell/tokens.js';
import { publishResult, takePending } from './src/aios.js';
import { setSpotlightJson } from './modules/aios-shared';

const T = getTokens('lite');
const STORE_KEY = 'diveledger:v1';
const PLOT_W = Dimensions.get('window').width - T.space.page * 2 - T.space.row * 2;
const PLOT_H = 168;

const DEPTH_CHIPS = [
  { id: '10', label: '10 m' },
  { id: '18', label: '18 m' },
  { id: '30', label: '30 m' },
  { id: '40', label: '40 m' },
];
const GF_CHIPS = ['100/100', '85/85', '40/85', '30/70'];
const TIME_CHIPS = [
  { id: '20', label: '20 min' },
  { id: '30', label: '30 min' },
  { id: '45', label: '45 min' },
];

const tabs = [
  { id: 'plan', label: 'Plan' },
  { id: 'tissues', label: 'Tissues' },
  { id: 'log', label: 'Log' },
];

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
}

function fmt(v, d = 0) {
  return Number.isFinite(v) ? v.toFixed(d) : '—';
}

function Chip({ label, active, onPress }) {
  return (
    <TouchableOpacity onPress={onPress} style={[styles.chip, active ? styles.chipActive : null]}>
      <Text style={[styles.chipText, active ? styles.chipTextActive : null]}>{label}</Text>
    </TouchableOpacity>
  );
}

function Field({ label, value, onChange, suffix, hint, placeholder = '0', kb = 'decimal-pad', caps = 'none' }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          value={value}
          onChangeText={onChange}
          keyboardType={kb}
          autoCapitalize={caps}
          placeholder={placeholder}
          placeholderTextColor={T.color.muted}
        />
        {suffix ? <Text style={styles.suffix}>{suffix}</Text> : null}
      </View>
      {hint ? <Text style={styles.footnote}>{hint}</Text> : null}
    </View>
  );
}

function Section({ title, children, tone }) {
  return (
    <View style={[styles.card, tone === 'danger' ? styles.cardDanger : tone === 'warn' ? styles.cardWarn : null]}>
      {title ? <Text style={styles.sectionTitle}>{title}</Text> : null}
      {children}
    </View>
  );
}

function Stat({ k, v, note, tone }) {
  return (
    <View style={styles.statRow}>
      <Text style={styles.statKey}>{k}</Text>
      <View style={styles.statRight}>
        <Text
          style={[
            styles.statVal,
            tone === 'warn' ? styles.warn : null,
            tone === 'danger' ? styles.danger : null,
            tone === 'ok' ? styles.ok : null,
          ]}>
          {v}
        </Text>
        {note ? <Text style={styles.statNote}>{note}</Text> : null}
      </View>
    </View>
  );
}

// 一段斜线：RN 无 SVG，用旋转的细长 View 近似，位置取两点中点避免依赖 transformOrigin
function LineSeg({ x1, y1, x2, y2, width = 3, color }) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.sqrt(dx * dx + dy * dy);
  const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
  return (
    <View
      style={{
        position: 'absolute',
        left: (x1 + x2) / 2 - len / 2,
        top: (y1 + y2) / 2 - width / 2,
        width: Math.max(1, len),
        height: width,
        borderRadius: width / 2,
        backgroundColor: color,
        transform: [{ rotateZ: `${ang}deg` }],
      }}
    />
  );
}

// 首屏专有图形：深度-时间剖面 + 免减压线。下降 2 min → 底部停留 → 上升 3 min；
// 免减压线右侧与底部停留区围成的矩形＝越限时段（越限才染红）。
function ProfilePlot({ depthM, minutes, ndlMinutes, decoRequired }) {
  const padTop = 16;
  const padBottom = 16;
  const axisH = PLOT_H - padTop - padBottom;
  const maxDepth = Math.max(10, Math.ceil(depthM / 5) * 5 + 5);
  const ndl = Number.isFinite(ndlMinutes) ? ndlMinutes : null;
  const descentMin = 2;
  const ascentMin = 3;
  const totalT = (Math.max(minutes, ndl || minutes) + descentMin + ascentMin) * 1.04;
  const yFor = (d) => padTop + (Math.min(d, maxDepth) / maxDepth) * axisH;
  const xFor = (t) => (Math.min(t, totalT) / totalT) * PLOT_W;

  const yS = yFor(0);
  const yB = yFor(depthM);
  const xD = xFor(descentMin);
  const xB = xFor(descentMin + minutes);
  const xA = xFor(descentMin + minutes + ascentMin);
  const xN = ndl == null ? null : xFor(descentMin + ndl);
  const mid = Math.round(maxDepth / 10) * 5;

  return (
    <View style={styles.plotWrap}>
      <View style={styles.plot}>
        {[0, mid, maxDepth].map((d) => (
          <React.Fragment key={`grid-${d}`}>
            <View style={[styles.plotGrid, { top: yFor(d), width: PLOT_W }]} />
            <Text style={[styles.plotGridLabel, { top: yFor(d) - 7 }]}>{fmt(d, 0)}</Text>
          </React.Fragment>
        ))}

        {decoRequired && xN != null ? (
          <View
            style={[
              styles.plotDanger,
              { left: xN, width: Math.max(2, Math.min(xB, PLOT_W) - xN), top: yS, height: Math.max(2, yB - yS) },
            ]}
          />
        ) : null}

        {xN != null ? (
          <>
            <View style={[styles.plotNdl, { left: xN, top: yS, height: axisH }]} />
            <Text style={[styles.plotNdlLabel, { left: Math.max(0, Math.min(PLOT_W - 54, xN - 26)) }]}>NDL</Text>
          </>
        ) : null}

        <LineSeg x1={0} y1={yS} x2={xD} y2={yB} color={T.color.accent} />
        <LineSeg x1={xD} y1={yB} x2={xB} y2={yB} color={T.color.accent} />
        <LineSeg x1={xB} y1={yB} x2={xA} y2={yS} color={T.color.accent} />
        <View style={[styles.plotDot, { left: Math.min(PLOT_W - 7, xB) - 3, top: yB - 3 }]} />
      </View>
      <View style={styles.plotLegend}>
        <Text style={styles.plotLegendText}>surface</Text>
        <Text style={[styles.plotLegendText, decoRequired ? styles.danger : styles.ok]}>
          {ndl != null ? `NDL ${fmt(ndl)} min` : 'no limit'}
        </Text>
        <Text style={styles.plotLegendText}>{fmt(depthM, 0)} m</Text>
      </View>
    </View>
  );
}

// 第二屏专有图形：16 组织过饱和条形图（哪个组织在控一目了然）
function TissueBars({ ratios, halfTimes, controlling }) {
  const trackW = PLOT_W - 96;
  return (
    <View>
      {ratios.map((r, i) => {
        const w = Math.max(2, (Math.min(1.2, r) / 1.2) * trackW);
        const tone = r >= 1 ? T.color.danger : r >= 0.9 ? T.color.warn : T.color.accent;
        return (
          <View key={`t-${i}`} style={[styles.tissueRow, controlling === i ? styles.tissueRowActive : null]}>
            <Text style={styles.tissueLabel}>{fmt(halfTimes[i], 0)}m</Text>
            <View style={styles.tissueTrack}>
              <View style={[styles.tissueFill, { width: w, backgroundColor: tone }]} />
              <View style={[styles.tissueLimit, { left: (1 / 1.2) * trackW }]} />
            </View>
            <Text style={[styles.tissueVal, r >= 1 ? styles.danger : null]}>{r.toFixed(2)}</Text>
          </View>
        );
      })}
    </View>
  );
}

export default function App() {
  const [tab, setTab] = useState('plan');
  const [depth, setDepth] = useState('18');
  const [minutes, setMinutes] = useState('30');
  const [gfKey, setGfKey] = useState('100/100');
  const [salt, setSalt] = useState(true);
  const [altitude, setAltitude] = useState('0');
  const [site, setSite] = useState('');
  const [dives, setDives] = useState([]);
  const loaded = useRef(false);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORE_KEY);
        if (raw) {
          const saved = JSON.parse(raw);
          if (saved && Array.isArray(saved.dives)) setDives(saved.dives);
        }
      } catch {}
      loaded.current = true;
      const pending = takePending();
      if (pending && pending.params) {
        const p = pending.params;
        if (p.depthM) setDepth(String(p.depthM));
        if (p.preset) setGfKey(String(p.preset));
      }
    })();
  }, []);

  useEffect(() => {
    if (!loaded.current) return;
    AsyncStorage.setItem(STORE_KEY, JSON.stringify({ dives })).catch(() => {});
  }, [dives]);

  const gf = useMemo(() => S.GF_PRESETS[gfKey] || S.GF_PRESETS['100/100'], [gfKey]);
  const depthM = num(depth);
  const minutesN = num(minutes);
  const altitudeM = num(altitude) || 0;
  const valid = Number.isFinite(depthM) && depthM > 0 && Number.isFinite(minutesN);

  const plan = useMemo(() => {
    if (!valid) return null;
    try {
      return S.planSingleDive({ depthM, minutes: minutesN, salt, altitudeM, gfHigh: gf.high });
    } catch {
      return null;
    }
  }, [valid, depthM, minutesN, salt, altitudeM, gf.high]);

  const tissuesAtSurface = useMemo(() => {
    if (!plan) return [];
    return S.supersaturationRatios(plan.tissues, S.surfacePressureBar(altitudeM), gf.high / 100);
  }, [plan, altitudeM, gf.high]);

  const controlling = useMemo(() => {
    if (!tissuesAtSurface.length) return -1;
    let idx = 0;
    tissuesAtSurface.forEach((r, i) => {
      if (r > tissuesAtSurface[idx]) idx = i;
    });
    return idx;
  }, [tissuesAtSurface]);

  const flight = useMemo(() => {
    const deco = plan ? plan.decoRequired : false;
    return { hours: S.flightIntervalHours({ decoDive: deco, divesToday: 1 }), deco };
  }, [plan]);

  useEffect(() => {
    if (!plan) return;
    publishResult({
      title: `NDL ${fmt(plan.ndlMinutes)} min`,
      value: `${fmt(depthM, 0)} m`,
      caption: plan.decoRequired ? 'In deco - use a computer' : `${fmt(minutesN, 0)} min planned`,
    });
  }, [plan, depthM, minutesN]);

  const addDive = () => {
    if (!plan) return;
    const record = {
      id: `d${Date.now()}`,
      date: new Date().toISOString().slice(0, 10),
      site: site.trim() || (salt ? 'Salt water' : 'Fresh water'),
      depthM: Number(depthM.toFixed(1)),
      minutes: minutesN,
      ndlMinutes: Number.isFinite(plan.ndlMinutes) ? Math.round(plan.ndlMinutes) : null,
      salt,
      gf: gfKey,
    };
    const next = [record, ...dives].slice(0, 200);
    setDives(next);
    setSpotlightJson(
      next.slice(0, 40).map((d) => ({
        id: d.id,
        title: `${d.site}`,
        subtitle: `${d.date} - ${d.depthM} m - ${d.minutes} min`,
        keywords: ['dive', 'dive log', `${d.depthM}m`],
      }))
    );
  };

  const exportLog = async () => {
    if (!dives.length) return;
    const header = 'date,site,depth_m,minutes,ndl_min,water,gf\n';
    const rows = dives
      .map(
        (d) =>
          `${d.date},"${d.site}",${d.depthM},${d.minutes},${d.ndlMinutes == null ? '' : d.ndlMinutes},${
            d.salt ? 'salt' : 'fresh'
          },${d.gf}`
      )
      .join('\n');
    try {
      await Share.share({ message: header + rows });
    } catch {}
  };

  const warnings = plan ? plan.warnings : [];

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <Text style={styles.title}>DiveLedger</Text>
        <Text style={styles.subtitle}>No-stop limits, residual nitrogen, flight countdown</Text>
      </View>

      <View style={styles.tabBar}>
        {tabs.map((t) => (
          <TouchableOpacity
            key={t.id}
            onPress={() => setTab(t.id)}
            style={[styles.tabBtn, tab === t.id ? styles.tabBtnActive : null]}>
            <Text style={[styles.tabText, tab === t.id ? styles.tabTextActive : null]}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {tab === 'plan' ? (
          <>
            <View style={styles.heroCard}>
              <Text style={styles.heroLabel}>NO-STOP LIMIT</Text>
              <Text style={[styles.heroValue, plan && plan.decoRequired ? styles.danger : styles.ok]}>
                {plan ? (Number.isFinite(plan.ndlMinutes) ? `${fmt(plan.ndlMinutes)} min` : 'no limit') : '—'}
              </Text>
              <Text style={styles.heroCaption}>
                {plan
                  ? S.ndlSentence({ depthM, ndlMinutes: plan.ndlMinutes })
                  : 'Enter a depth and a bottom time in metres and minutes.'}
              </Text>
            </View>

            {plan ? (
              <Section>
                <ProfilePlot
                  depthM={depthM}
                  minutes={minutesN}
                  ndlMinutes={plan.ndlMinutes}
                  decoRequired={plan.decoRequired}
                />
                {plan.decoRequired ? (
                  <Text style={styles.dangerNote}>
                    You are past the no-stop limit by {fmt(plan.overstayMinutes)} min. This app does not build a
                    decompression schedule - ascend per your dive computer or the tables you were trained on.
                  </Text>
                ) : null}
              </Section>
            ) : null}

            <Section title="Dive">
              <View style={styles.chipRow}>
                {DEPTH_CHIPS.map((c) => (
                  <Chip key={c.id} label={c.label} active={depth === c.id} onPress={() => setDepth(c.id)} />
                ))}
              </View>
              <View style={styles.row2}>
                <Field label="Depth" value={depth} onChange={setDepth} suffix="m" />
                <Field label="Bottom time" value={minutes} onChange={setMinutes} suffix="min" />
              </View>
              <View style={styles.chipRow}>
                {TIME_CHIPS.map((c) => (
                  <Chip key={c.id} label={c.label} active={minutes === c.id} onPress={() => setMinutes(c.id)} />
                ))}
              </View>
              <View style={styles.row2}>
                <Field
                  label="Altitude"
                  value={altitude}
                  onChange={setAltitude}
                  suffix="m"
                  hint="Quarry or lake above sea level"
                />
                <View style={styles.field}>
                  <Text style={styles.label}>Water</Text>
                  <View style={styles.chipRow}>
                    <Chip label="Salt" active={salt} onPress={() => setSalt(true)} />
                    <Chip label="Fresh" active={!salt} onPress={() => setSalt(false)} />
                  </View>
                </View>
              </View>
            </Section>

            <Section title="Gradient factor">
              <View style={styles.chipRow}>
                {GF_CHIPS.map((g) => (
                  <Chip key={g} label={g} active={gfKey === g} onPress={() => setGfKey(g)} />
                ))}
              </View>
              <Text style={styles.footnote}>
                {gf.label}. Smaller numbers are more conservative - they cut the limit, they never extend it.
              </Text>
            </Section>

            {plan ? (
              <Section
                title="Numbers"
                tone={plan.decoRequired ? 'danger' : warnings.length ? 'warn' : null}>
                <Stat k="Planned bottom time" v={`${fmt(minutesN)} min`} />
                <Stat
                  k="Headroom left"
                  v={Number.isFinite(plan.ndlMinutes) ? `${fmt(plan.ndlMinutes - minutesN)} min` : 'unlimited'}
                  tone={plan.decoRequired ? 'danger' : 'ok'}
                />
                <Stat k="Water" v={salt ? 'Salt (10.06 m/atm)' : 'Fresh (10.36 m/atm)'} />
                <Stat
                  k={`ppO2 at ${fmt(depthM, 0)} m`}
                  v={`${plan.maxPpO2.toFixed(2)} bar`}
                  tone={plan.maxPpO2 > S.MAX_PPO2_BAR ? 'danger' : null}
                />
                <Stat k="Air MOD at 1.4" v={`${fmt(S.modDepthM({ salt, altitudeM }))} m`} />
                <Stat
                  k="Flight after this dive"
                  v={`${flight.hours} h`}
                  note="Single no-stop dive. Two or more in a day is 18 h, any decompression dive 24 h."
                />
                {warnings.length ? <Text style={styles.warnNote}>{warnings.join(' - ')}</Text> : null}
              </Section>
            ) : null}

            <Text style={styles.disclaimer}>
              Planning aid only. Dive with a computer and the tables you were trained on. Not a dive computer, not
              medical advice, and this app never builds a decompression stop schedule.
            </Text>
          </>
        ) : null}

        {tab === 'tissues' ? (
          <>
            <Section title="What is holding the limit">
              {plan ? (
                <>
                  <Text style={styles.sectionLead}>
                    Bars are the 16 ZHL-16C nitrogen compartments measured at the surface, as a fraction of the
                    pressure each is allowed to hold at {gfKey} GF. Anything at or over 1.00 is why you cannot go
                    straight up.
                  </Text>
                  <TissueBars
                    ratios={tissuesAtSurface}
                    halfTimes={S.N2_HALF_TIMES}
                    controlling={controlling}
                  />
                  <Text style={styles.footnote}>
                    {controlling >= 0
                      ? `Controlling compartment: ${fmt(S.N2_HALF_TIMES[controlling], 1)} min half-time (a ${
                          S.N2_A[controlling]
                        }, b ${S.N2_B[controlling]})`
                      : 'No compartment is over its line.'}
                  </Text>
                </>
              ) : (
                <Text style={styles.sectionLead}>Enter a valid depth and bottom time on the Plan tab first.</Text>
              )}
            </Section>

            {plan ? (
              <Section title="Reference table for this setting">
                {S.ndlTable({ salt, altitudeM, gfHigh: gf.high }).map((r) => (
                  <Stat
                    key={`ndl-${r.depthM}`}
                    k={`${r.depthM} m`}
                    v={r.unlimited ? 'no limit' : `${fmt(r.ndlMinutes)} min`}
                    note={
                      r.controllingCompartment >= 0
                        ? `${fmt(S.N2_HALF_TIMES[r.controllingCompartment], 0)} min tissue`
                        : ''
                    }
                  />
                ))}
              </Section>
            ) : null}

            <Section title="Repeat dive">
              <Text style={styles.sectionLead}>
                Residual nitrogen is what the last dive already spent. Sit out a surface interval and the next dive
                starts with less than a clean limit.
              </Text>
              <Stat
                k="Residual nitrogen at 12 m"
                v={`${fmt(
                  S.residualNitrogenMinutes(plan ? plan.tissues : S.initialTissues(altitudeM), {
                    salt,
                    altitudeM,
                    gfHigh: gf.high,
                  })
                )} min`}
              />
              <Stat
                k="Surface interval to reset 18 m"
                v={`${fmt(
                  S.surfaceIntervalForNdl(plan ? plan.tissues : S.initialTissues(altitudeM), 60, {
                    referenceDepthM: 18,
                    salt,
                    altitudeM,
                    gfHigh: gf.high,
                  }) / 60,
                  1
                )} h`}
                note="Time until an 18 m no-stop limit is back to a clean diver's"
              />
            </Section>
          </>
        ) : null}

        {tab === 'log' ? (
          <>
            <Section title="Save this dive">
              <Field
                label="Site"
                value={site}
                onChange={setSite}
                hint="Quarry, reef, wreck - whatever you call it"
                placeholder="Molasses Reef"
                kb="default"
                caps="words"
              />
              <TouchableOpacity
                onPress={addDive}
                style={[styles.primaryBtn, !plan ? styles.btnDisabled : null]}
                disabled={!plan}>
                <Text style={styles.primaryBtnText}>
                  Add {plan ? `${fmt(depthM, 0)} m / ${fmt(minutesN, 0)} min` : 'entry'}
                </Text>
              </TouchableOpacity>
              <Text style={styles.footnote}>Stored on this device only. No account, no sync, no upload.</Text>
            </Section>

            <Section title={`Logbook - ${dives.length}`}>
              {dives.length === 0 ? (
                <Text style={styles.sectionLead}>Nothing logged yet. Plan a dive, then save it here.</Text>
              ) : (
                dives.slice(0, 30).map((d) => (
                  <View key={d.id} style={styles.logRow}>
                    <View style={styles.logLeft}>
                      <Text style={styles.logSite}>{d.site}</Text>
                      <Text style={styles.logMeta}>
                        {d.date} - {d.salt ? 'salt' : 'fresh'} - GF {d.gf}
                      </Text>
                    </View>
                    <View style={styles.logRight}>
                      <Text style={styles.logValue}>{d.depthM} m</Text>
                      <Text style={styles.logMeta}>{d.minutes} min</Text>
                    </View>
                  </View>
                ))
              )}
              {dives.length ? (
                <TouchableOpacity onPress={exportLog} style={styles.secondaryBtn}>
                  <Text style={styles.secondaryBtnText}>Export CSV</Text>
                </TouchableOpacity>
              ) : null}
            </Section>

            <Text style={styles.disclaimer}>
              Records are plain text on this device. Deleting the app deletes them - export before you wipe the
              phone.
            </Text>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: T.color.bg },
  header: { paddingHorizontal: T.space.page, paddingTop: T.space.row },
  title: { color: T.color.text, fontSize: T.type.title, fontWeight: '700' },
  subtitle: { color: T.color.muted, fontSize: T.type.label, marginTop: 2 },
  tabBar: { flexDirection: 'row', paddingHorizontal: T.space.page, marginTop: T.space.gap },
  tabBtn: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: T.radius.chip,
    backgroundColor: T.color.surface,
    borderWidth: 1,
    borderColor: T.color.border,
    marginRight: 6,
  },
  tabBtnActive: { backgroundColor: T.color.accent, borderColor: T.color.accent },
  tabText: { color: T.color.muted, fontSize: T.type.label, fontWeight: '600' },
  tabTextActive: { color: T.color.bg },
  body: { padding: T.space.page, paddingBottom: 48 },
  heroCard: {
    backgroundColor: T.color.surface,
    borderRadius: T.radius.card,
    borderWidth: 1,
    borderColor: T.color.border,
    padding: T.space.row,
    marginBottom: T.space.gap,
  },
  heroLabel: { color: T.color.muted, fontSize: T.type.label, letterSpacing: 1.2 },
  heroValue: { color: T.color.text, fontSize: T.type.display, fontWeight: '800', marginTop: 2 },
  heroCaption: { color: T.color.muted, fontSize: T.type.body, marginTop: 6, lineHeight: 21 },
  card: {
    backgroundColor: T.color.surface,
    borderRadius: T.radius.card,
    borderWidth: 1,
    borderColor: T.color.border,
    padding: T.space.row,
    marginBottom: T.space.gap,
  },
  cardWarn: { borderColor: T.color.warn },
  cardDanger: { borderColor: T.color.danger },
  sectionTitle: { color: T.color.text, fontSize: T.type.body, fontWeight: '700', marginBottom: 8 },
  sectionLead: { color: T.color.muted, fontSize: T.type.body, lineHeight: 21, marginBottom: 10 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 4 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: T.radius.chip,
    borderWidth: 1,
    borderColor: T.color.border,
    marginRight: 6,
    marginBottom: 6,
    backgroundColor: T.color.bg,
  },
  chipActive: { backgroundColor: T.color.accent, borderColor: T.color.accent },
  chipText: { color: T.color.muted, fontSize: T.type.label, fontWeight: '600' },
  chipTextActive: { color: T.color.bg },
  row2: { flexDirection: 'row' },
  field: { flex: 1, marginRight: 8, marginTop: 4 },
  label: { color: T.color.muted, fontSize: T.type.label, marginBottom: 4 },
  inputRow: { flexDirection: 'row', alignItems: 'center' },
  input: {
    flex: 1,
    color: T.color.text,
    fontSize: T.type.title,
    fontWeight: '700',
    borderBottomWidth: 1,
    borderColor: T.color.border,
    paddingVertical: 4,
  },
  suffix: { color: T.color.muted, fontSize: T.type.label, marginLeft: 4 },
  footnote: { color: T.color.muted, fontSize: T.type.label, lineHeight: 17, marginTop: 6 },
  warnNote: { color: T.color.warn, fontSize: T.type.label, marginTop: 8 },
  dangerNote: { color: T.color.danger, fontSize: T.type.label, lineHeight: 18, marginTop: 8 },
  statRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderColor: T.color.border,
  },
  statKey: { color: T.color.muted, fontSize: T.type.label, flex: 1, paddingRight: 8 },
  statRight: { alignItems: 'flex-end', flex: 1.2 },
  statVal: { color: T.color.text, fontSize: T.type.body, fontWeight: '700' },
  statNote: { color: T.color.muted, fontSize: T.type.label, textAlign: 'right', marginTop: 2 },
  ok: { color: T.color.ok },
  warn: { color: T.color.warn },
  danger: { color: T.color.danger },
  plotWrap: { marginBottom: 6 },
  plot: { height: PLOT_H, width: PLOT_W, position: 'relative' },
  plotGrid: { position: 'absolute', left: 0, height: 1, backgroundColor: T.color.border, opacity: 0.55 },
  plotGridLabel: { position: 'absolute', right: 0, color: T.color.muted, fontSize: 9 },
  plotDanger: { position: 'absolute', backgroundColor: 'rgba(255,107,107,0.18)' },
  plotNdl: { position: 'absolute', width: 1, backgroundColor: T.color.danger },
  plotNdlLabel: { position: 'absolute', top: 0, width: 52, textAlign: 'center', color: T.color.danger, fontSize: 9, fontWeight: '700' },
  plotDot: { position: 'absolute', width: 6, height: 6, borderRadius: 3, backgroundColor: T.color.accent },
  plotLegend: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  plotLegendText: { color: T.color.muted, fontSize: T.type.label },
  tissueRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  tissueRowActive: { backgroundColor: 'rgba(0,209,160,0.08)' },
  tissueLabel: { color: T.color.muted, fontSize: T.type.label, width: 34 },
  tissueTrack: {
    flex: 1,
    height: 10,
    backgroundColor: T.color.bg,
    borderRadius: 3,
    marginHorizontal: 6,
    overflow: 'hidden',
  },
  tissueFill: { height: 10, borderRadius: 3 },
  tissueLimit: { position: 'absolute', width: 1, height: 10, backgroundColor: T.color.danger, top: 0 },
  tissueVal: { color: T.color.text, fontSize: T.type.label, width: 34, textAlign: 'right' },
  primaryBtn: {
    backgroundColor: T.color.accent,
    borderRadius: T.radius.button,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 12,
  },
  primaryBtnText: { color: T.color.bg, fontSize: T.type.body, fontWeight: '700' },
  btnDisabled: { opacity: 0.4 },
  secondaryBtn: {
    borderWidth: 1,
    borderColor: T.color.border,
    borderRadius: T.radius.button,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 12,
  },
  secondaryBtnText: { color: T.color.text, fontSize: T.type.body, fontWeight: '600' },
  logRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderColor: T.color.border,
  },
  logLeft: { flex: 1 },
  logSite: { color: T.color.text, fontSize: T.type.body, fontWeight: '600' },
  logMeta: { color: T.color.muted, fontSize: T.type.label, marginTop: 2 },
  logRight: { alignItems: 'flex-end' },
  logValue: { color: T.color.text, fontSize: T.type.body, fontWeight: '700' },
  disclaimer: { color: T.color.muted, fontSize: T.type.label, lineHeight: 17, marginTop: 4 },
});

