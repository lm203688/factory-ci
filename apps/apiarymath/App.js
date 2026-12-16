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
import A from './src/apiary.js';
import { publishResult, takePending } from './src/aios.js';
import { askAi } from './modules/applemf';
import { getTokens } from './src/shell/tokens.js';

const T = getTokens('ledger');

const PHASES = [
  { id: 'pre', label: 'Before' },
  { id: 'early', label: 'Early' },
  { id: 'main', label: 'Main' },
  { id: 'mid', label: 'Mid' },
  { id: 'late', label: 'Late' },
  { id: 'post', label: 'After' },
];

function isoToday() {
  return new Date().toISOString().slice(0, 10);
}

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

function Toggle({ label, value, onPress }) {
  return (
    <TouchableOpacity style={styles.toggle} onPress={onPress}>
      <Text style={styles.toggleLabel}>{label}</Text>
      <View style={[styles.pill, value ? styles.pillOn : null]}>
        <Text style={[styles.pillText, value ? styles.pillTextOn : null]}>{value ? 'Yes' : 'No'}</Text>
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

function Plain({ text }) {
  if (!text) return null;
  return (
    <View style={styles.plainWrap}>
      <Text style={styles.plainLabel}>In plain words</Text>
      <Text style={styles.plain}>{text}</Text>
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

export default function App() {
  const [tab, setTab] = useState('season');

  const [hiveName, setHiveName] = useState('Hive 1');
  const [phaseId, setPhaseId] = useState('main');
  const [lastDate, setLastDate] = useState(isoToday());
  const [todayDate, setTodayDate] = useState(isoToday());
  const [superAdded, setSuperAdded] = useState(false);
  const [gdd, setGdd] = useState('');

  const [frames, setFrames] = useState('8');
  const [dronesSeen, setDronesSeen] = useState(false);
  const [queenright, setQueenright] = useState(true);
  const [daysSince, setDaysSince] = useState('7');

  const [supersFilled, setSupersFilled] = useState('2');
  const [harvestFrames, setHarvestFrames] = useState('8');
  const [winterDate, setWinterDate] = useState('');

  // Foundation Models 只做“翻译”：把本机已算出的结果说成人话，不产生新数字
  const [plain, setPlain] = useState('');

  // 积温优先：填了 GDD 就以积温判花期，否则用手选波段
  const selectedPhase = useMemo(() => {
    if (gdd.trim() !== '') {
      const g = Number(gdd);
      if (!Number.isFinite(g) || g < 0) return null;
      try {
        return A.flowPhase(g);
      } catch (e) {
        return null;
      }
    }
    const hit = PHASES.find((p) => p.id === phaseId);
    return { id: phaseId, label: hit ? hit.label : phaseId };
  }, [gdd, phaseId]);

  let due = null;
  let dueErr = '';
  try {
    if (!selectedPhase) throw new Error('GDD must be 0 or more');
    due = A.inspectionDue({
      lastDate,
      today: todayDate,
      phaseId: selectedPhase.id,
      superAdded,
    });
  } catch (e) {
    dueErr = e.message;
  }

  let swarm = null;
  let swarmErr = '';
  try {
    swarm = A.swarmRisk({
      frames: Number(frames),
      dronesSeen,
      queenright,
      daysSinceLastInspection: Number(daysSince),
    });
  } catch (e) {
    swarmErr = e.message;
  }

  let harvest = null;
  let harvestErr = '';
  try {
    if (!selectedPhase) throw new Error('GDD must be 0 or more');
    harvest = A.harvestPlan({
      phaseId: selectedPhase.id,
      supersFilled: Number(supersFilled),
      frames: Number(harvestFrames),
    });
  } catch (e) {
    harvestErr = e.message;
  }

  let winter = null;
  let winterErr = '';
  try {
    if (winterDate.trim() !== '') winter = A.feedDeadline(winterDate.trim());
  } catch (e) {
    winterErr = e.message;
  }

  useEffect(() => {
    const pending = takePending();
    if (!pending || !pending.params) return;
    const p = pending.params;
    if (pending.intent === 'NextInspectionIntent') {
      if (p.hiveName) setHiveName(String(p.hiveName));
      if (p.lastDate) setLastDate(String(p.lastDate));
      if (p.phase && A.INSPECTION_DAYS[String(p.phase)]) setPhaseId(String(p.phase));
      setGdd('');
      setTab('season');
    }
    if (pending.intent === 'SwarmRiskIntent') {
      if (p.hiveName) setHiveName(String(p.hiveName));
      if (p.frames) setFrames(String(p.frames));
      if (p.dronesSeen) setDronesSeen(/^(yes|true|1)$/i.test(String(p.dronesSeen)));
      setTab('swarm');
    }
    if (pending.intent === 'WinterPlanIntent') {
      if (p.winterDate) setWinterDate(String(p.winterDate));
      setTab('harvest');
    }
  }, []);

  useEffect(() => {
    let payload = null;
    if (tab === 'season' && due) {
      payload = {
        title: 'Next inspection',
        value: due.dueDate,
        caption: `${hiveName} · ${selectedPhase ? selectedPhase.label : ''} · ${due.status}`,
      };
    } else if (tab === 'swarm' && swarm) {
      payload = {
        title: 'Swarm risk',
        value: `${swarm.tier} ${swarm.score}`,
        caption: `${hiveName} · ${swarm.windowDays} day window`,
      };
    } else if (tab === 'harvest' && harvest) {
      payload = {
        title: 'Harvest',
        value: harvest.ok ? 'Take' : 'Hold',
        caption: `Leave ${harvest.leaveFrames} ${harvest.leaveFrames === 1 ? 'frame' : 'frames'}`,
      };
    }
    if (!payload) return undefined;
    const timer = setTimeout(() => publishResult(payload), 800);
    return () => clearTimeout(timer);
  }, [tab, due ? due.dueDate : '', swarm ? swarm.score : 0, harvest ? String(harvest.ok) : '', hiveName]);

  useEffect(() => {
    let base = '';
    if (tab === 'season' && due) {
      base = `${hiveName}: next check on ${due.dueDate}, because the ${
        selectedPhase ? selectedPhase.label : ''
      } flow uses a ${due.days}-day interval${superAdded ? ', tightened to 5 days by the new super' : ''}.`;
    } else if (tab === 'swarm' && swarm) {
      base = `${hiveName}: swarm score ${swarm.score} of 100 is ${swarm.tier}, so act within ${swarm.windowDays} days.`;
    } else if (tab === 'harvest' && harvest) {
      base = harvest.ok
        ? `Supers are worth pulling: take the capped frames and leave ${harvest.leaveFrames} for winter stores.`
        : `Hold the supers for now. ${harvest.advice}`;
    }
    if (!base) {
      setPlain('');
      return undefined;
    }
    setPlain(base);
    let cancelled = false;
    const timer = setTimeout(async () => {
      const text = await askAi(
        `Restate this beekeeping timing in one or two short sentences. Keep exactly these numbers: ${base}`,
        'You only reword the numbers you are given. Never add treatments, doses, diagnoses, extra dates or new figures.'
      );
      if (!cancelled && text && text.trim()) setPlain(text.trim());
    }, 900);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [tab, due ? due.dueDate : '', swarm ? swarm.score : 0, harvest ? String(harvest.ok) : '', hiveName]);

  const tabs = [
    { key: 'season', label: 'Season' },    { key: 'swarm', label: 'Swarm' },
    { key: 'harvest', label: 'Harvest' },
  ];

  return (
    <SafeAreaView style={styles.page}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.header}>
        <Text style={styles.title}>ApiaryMath</Text>
        <Text style={styles.sub}>Hive timing, not a logbook · one-time purchase</Text>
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

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
      >
        {tab === 'season' ? (
          <View style={styles.stack}>
            <View style={styles.card}>
              <Num label="Hive" value={hiveName} onChange={setHiveName} keyboard="default" placeholder="Hive 1" />
              <Text style={styles.label}>Flow band</Text>
              <View style={styles.chips}>
                {PHASES.map((p) => (
                  <Chip
                    key={p.id}
                    label={p.label}
                    on={gdd.trim() === '' && phaseId === p.id}
                    onPress={() => {
                      setGdd('');
                      setPhaseId(p.id);
                    }}
                  />
                ))}
              </View>
              <Num
                label="Or enter season GDD (overrides band)"
                value={gdd}
                onChange={setGdd}
                suffix="GDD"
                placeholder="e.g. 380"
              />
              <Num label="Last inspection (YYYY-MM-DD)" value={lastDate} onChange={setLastDate} keyboard="default" />
              <Num label="Today (YYYY-MM-DD)" value={todayDate} onChange={setTodayDate} keyboard="default" />
              <Toggle label="Super added this flow" value={superAdded} onPress={() => setSuperAdded((v) => !v)} />
            </View>

            {due ? (
              <View>
                <Big
                  value={due.dueDate}
                  unit=""
                  caption={`${selectedPhase.label} · ${due.days}-day interval · ${
                    due.status === 'ok'
                      ? 'not due yet'
                      : due.status === 'due'
                      ? 'due today'
                      : `${due.overdueDays} days late`
                  }`}
                />
                <Plain text={plain} />
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Checklist for this visit</Text>
                  <Text style={styles.row}>1 · Weigh the boxes: heavy means nectar is coming in.</Text>
                  <Text style={styles.row}>2 · Count brood frames and bee frames, then score swarm.</Text>
                  <Text style={styles.row}>3 · Look for queen cells on the last comb near the entrance.</Text>
                  <Text style={styles.row}>4 · Refill water; keep the box open under 15 minutes.</Text>
                </View>
                <Text style={styles.note}>
                  Timing is a planning aid. Flow bands are temperate defaults: calibrate them with your own first bloom
                  dates, and treat each band as a range, not a rule.
                </Text>
              </View>
            ) : (
              <Text style={styles.warn}>{dueErr}</Text>
            )}
          </View>
        ) : null}

        {tab === 'swarm' ? (
          <View style={styles.stack}>
            <View style={styles.card}>
              <Num label="Frames of bees (all boxes)" value={frames} onChange={setFrames} suffix="fr" />
              <Num label="Days since last inspection" value={daysSince} onChange={setDaysSince} suffix="d" />
              <Toggle label="Drones emerging seen" value={dronesSeen} onPress={() => setDronesSeen((v) => !v)} />
              <Toggle label="Queen seen / queenright" value={queenright} onPress={() => setQueenright((v) => !v)} />
            </View>

            {swarm ? (
              <View>
                <Big
                  value={`${swarm.tier} · ${swarm.score}`}
                  unit="/100"
                  caption={`Action window: ${swarm.windowDays} days. ${swarm.action}`}
                />
                <Plain text={plain} />
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>What the score means</Text>
                  <Text style={styles.row}>Crowded frames + drones out + a long gap = the colony is ready to leave.</Text>
                  <Text style={styles.row}>High 60+: add a super today, split within 3 days if brood is strong.</Text>
                  <Text style={styles.row}>Watch 30-59: add space now, re-check for queen cells in 5 days.</Text>
                  <Text style={styles.row}>Low under 30: keep the normal interval, no intervention.</Text>
                </View>
                <Text style={styles.note}>
                  A queenless colony scores lower on purpose: absconding and swarming are different problems. This is
                  a space-and-timing score, not a diagnosis.
                </Text>
              </View>
            ) : (
              <Text style={styles.warn}>{swarmErr}</Text>
            )}
          </View>
        ) : null}

        {tab === 'harvest' ? (
          <View style={styles.stack}>
            <View style={styles.card}>
              <Num label="Capped frames in supers" value={supersFilled} onChange={setSupersFilled} suffix="fr" />
              <Num
                label="Frames of bees (for the leave rule)"
                value={harvestFrames}
                onChange={setHarvestFrames}
                suffix="fr"
              />
              <Text style={styles.muted}>Band used: {selectedPhase ? selectedPhase.label : '—'}</Text>
            </View>

            {harvest ? (
              <View>
                <Big
                  value={harvest.ok ? 'Take' : 'Hold'}
                  unit=""
                  caption={`Leave at least ${harvest.leaveFrames} ${harvest.leaveFrames === 1 ? 'frame' : 'frames'} per hive. ${harvest.advice}`}
                />
                <Plain text={plain} />
              </View>
            ) : (
              <Text style={styles.warn}>{harvestErr}</Text>
            )}

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Winter feed deadline</Text>
              <Num
                label="Winter start (YYYY-MM-DD)"
                value={winterDate}
                onChange={setWinterDate}
                keyboard="default"
                placeholder="e.g. 2026-11-10"
              />
              {winter ? (
                <Text style={styles.water}>
                  Feed must be finished by {winter.date} ({winter.leadDays} days before winter start).
                </Text>
              ) : (
                <Text style={styles.muted}>
                  Winter start = first day of 5 straight days under 12 °C mean. Feed is dosed by the label, not by
                  this app.
                </Text>
              )}
              {winterErr ? <Text style={styles.warn}>{winterErr}</Text> : null}
            </View>

            <Text style={styles.note}>
              Planning tool only. No treatment, no dose, no diagnosis: follow the product label and your local
              extension guidance for anything you put in a hive.
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: T.color.bg, alignItems: 'center' },
  header: { paddingHorizontal: T.space.page, paddingTop: 10, width: '100%', maxWidth: 760 },
  title: { fontSize: T.type.display - 10, fontWeight: '800', color: T.color.text, letterSpacing: -1 },
  sub: { fontSize: T.type.label + 1, color: T.color.muted, marginTop: 3 },
  tabBar: {
    flexDirection: 'row',
    paddingHorizontal: T.space.page,
    gap: 8,
    marginTop: 14,
    width: '100%',
    maxWidth: 760,
  },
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
  tabTextOn: { color: '#FBF9F4', fontWeight: '700' },
  scroll: { width: '100%', maxWidth: 760, flex: 1 },
  body: { padding: T.space.page, paddingBottom: 56 },
  stack: { gap: T.space.gap },
  card: {
    backgroundColor: T.color.surface,
    borderColor: T.color.border,
    borderWidth: 1,
    borderRadius: T.radius.card,
    padding: T.space.row,
    gap: 12,
    marginTop: T.space.gap,
  },
  cardTitle: { fontSize: T.type.title - 6, fontWeight: '700', color: T.color.text },
  field: { gap: 6 },
  label: { fontSize: T.type.label, color: T.color.muted, textTransform: 'uppercase', letterSpacing: 0.9 },
  inputRow: { flexDirection: 'row', alignItems: 'center' },
  input: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderColor: T.color.border,
    borderWidth: 1,
    borderRadius: T.radius.button,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: T.type.body + 3,
    color: T.color.text,
    fontFamily: T.type.mono,
  },
  suffix: { width: 52, textAlign: 'right', color: T.color.muted, fontSize: T.type.label + 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: T.radius.chip,
    borderWidth: 1,
    borderColor: T.color.border,
    backgroundColor: '#FFFFFF',
  },
  chipOn: { backgroundColor: T.color.accent, borderColor: T.color.accent },
  chipText: { color: T.color.muted, fontSize: T.type.body - 3 },
  chipTextOn: { color: '#FBF9F4', fontWeight: '700' },
  toggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  toggleLabel: { fontSize: T.type.body - 1, color: T.color.muted, flex: 1 },
  pill: {
    minWidth: 64,
    alignItems: 'center',
    paddingVertical: 6,
    borderRadius: T.radius.chip,
    borderWidth: 1,
    borderColor: T.color.border,
    backgroundColor: '#FFFFFF',
  },
  pillOn: { backgroundColor: T.color.ok, borderColor: T.color.ok },
  pillText: { fontSize: T.type.label + 1, color: T.color.muted },
  pillTextOn: { color: '#FFFFFF', fontWeight: '700' },
  bigWrap: { marginTop: T.space.gap },
  big: {
    fontSize: T.type.display - 2,
    fontWeight: '800',
    color: T.color.accent,
    letterSpacing: -1,
    fontFamily: T.type.mono,
  },
  bigUnit: { fontSize: T.type.title, color: T.color.text },
  caption: { fontSize: T.type.label + 2, color: T.color.muted, marginTop: 6, lineHeight: 19 },
  row: { fontSize: T.type.body - 2, color: T.color.text, fontFamily: T.type.mono, lineHeight: 21 },
  water: { fontSize: T.type.body - 1, color: T.color.accent },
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
