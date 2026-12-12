// TrayExact · 三屏主流程：今天戴够没 → 记佩戴 → 方案与换副日
// 计时与日期算术走 src/aligner.js 内核（30 条 golden 用例锁定），UI 不重复实现规则
import React from 'react';
import { View, Text, TextInput, Pressable, ScrollView, SafeAreaView } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import manifest from './src/manifest.json';
import { getTokens } from './src/shell/tokens';
import {
  addDays,
  dailyWorn,
  averagePct,
  streak,
  backfillNeeded,
  remainingWearWindow,
  trayDates,
  trayIndexOn,
  projectedFinish,
  DAY_MS,
} from './src/aligner';
import { publishResult, takePending } from './src/aios';
import { syncSpotlight } from './src/spotlight';

const t = getTokens(manifest.designSystem || 'ledger');
const STORE_KEY = 'trayexact:v1';
const pad = (n) => String(n).padStart(2, '0');

function deviceZone() {
  try {
    return new Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch (e) {
    return 'UTC';
  }
}

const ZONE = deviceZone();

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function toMs(dateStr, hhmm) {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr));
  const tm = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm));
  if (!dm || !tm) return null;
  return new Date(Number(dm[1]), Number(dm[2]) - 1, Number(dm[3]), Number(tm[1]), Number(tm[2])).getTime();
}

function Card({ children }) {
  return (
    <View
      style={{
        backgroundColor: t.color.surface,
        borderColor: t.color.border,
        borderWidth: 1,
        borderRadius: t.radius.card,
        padding: t.space.row,
        marginBottom: t.space.gap,
      }}
    >
      {children}
    </View>
  );
}

function Label({ children }) {
  return <Text style={{ color: t.color.muted, fontSize: t.type.label, fontWeight: '700', letterSpacing: 0.6 }}>{children}</Text>;
}

function Field({ value, onChange, placeholder }) {
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      placeholderTextColor={t.color.muted}
      autoCapitalize="none"
      autoCorrect={false}
      style={{
        backgroundColor: t.color.bg,
        borderColor: t.color.border,
        borderWidth: 1,
        borderRadius: t.radius.button,
        color: t.color.text,
        fontSize: t.type.body,
        paddingHorizontal: 12,
        paddingVertical: 9,
        marginTop: 6,
      }}
    />
  );
}

function Btn({ onPress, children }) {
  return (
    <Pressable
      onPress={onPress}
      style={{ backgroundColor: t.color.accent, borderRadius: t.radius.button, paddingVertical: 11, alignItems: 'center', marginTop: 10 }}
    >
      <Text style={{ color: '#FFFFFF', fontSize: t.type.body, fontWeight: '700' }}>{children}</Text>
    </Pressable>
  );
}

function Bar({ pct }) {
  return (
    <View style={{ height: 8, backgroundColor: t.color.bg, borderRadius: 4, overflow: 'hidden', marginTop: 8 }}>
      <View
        style={{
          width: `${Math.max(0, Math.min(100, pct))}%`,
          height: 8,
          backgroundColor: pct >= 100 ? t.color.ok : t.color.accent,
        }}
      />
    </View>
  );
}

function TabBar({ tab, setTab }) {
  const tabs = [
    { id: 'today', label: 'Today' },
    { id: 'log', label: 'Wear log' },
    { id: 'plan', label: 'Plan' },
  ];
  return (
    <View style={{ flexDirection: 'row', marginBottom: t.space.gap }}>
      {tabs.map((x) => (
        <Pressable
          key={x.id}
          onPress={() => setTab(x.id)}
          style={{
            flex: 1,
            paddingVertical: 10,
            alignItems: 'center',
            borderBottomWidth: 2,
            borderBottomColor: tab === x.id ? t.color.accent : 'transparent',
          }}
        >
          <Text style={{ color: tab === x.id ? t.color.text : t.color.muted, fontSize: t.type.label, fontWeight: '700' }}>
            {x.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

export default function App() {
  const [tab, setTab] = React.useState('today');
  const [targetHours, setTargetHours] = React.useState('22');
  const [plan, setPlan] = React.useState({ startDate: todayISO(), intervalDays: '10', trays: '14' });
  const [sessions, setSessions] = React.useState([]);
  const [draft, setDraft] = React.useState({ date: todayISO(), start: '22:00', end: '06:00' });
  const [loaded, setLoaded] = React.useState(false);

  // 佩戴记录与方案落盘：重启后不丢，小组件继续有数
  React.useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed) {
            if (parsed.targetHours) setTargetHours(String(parsed.targetHours));
            if (parsed.plan && parsed.plan.startDate) setPlan((prev) => ({ ...prev, ...parsed.plan }));
            if (Array.isArray(parsed.sessions)) setSessions(parsed.sessions);
          }
        }
      } catch (e) {
        // 读不出来就按空记录走
      }
      setLoaded(true);
    })();
  }, []);

  // 首次打开没有佩戴记录时放十天示例：今日进度、九日达标率、泛黄趋势打开就有数
  React.useEffect(() => {
    if (!loaded || sessions.length) return;
    const DAY = 24 * 60 * 60 * 1000;
    const base = new Date();
    base.setHours(21, 40, 0, 0);
    const demo = [];
    for (let i = 9; i >= 0; i -= 1) {
      const start = base.getTime() - i * DAY;
      const hours = i % 4 === 0 ? 19.5 : 22;
      demo.push({ startMs: start, endMs: start + hours * 60 * 60 * 1000 });
    }
    setSessions(demo);
  }, [loaded, sessions.length]);

  React.useEffect(() => {
    if (!loaded) return;
    AsyncStorage.setItem(STORE_KEY, JSON.stringify({ targetHours, plan, sessions })).catch(() => {});
    syncSpotlight({ sessions });
  }, [targetHours, plan, sessions, loaded]);

  const target = Math.max(1, Math.min(24, Number(targetHours) || 22));
  const today = todayISO();

  const days = React.useMemo(() => {
    const out = [];
    for (let i = 6; i >= 0; i--) out.push(addDays(today, -i));
    return out;
  }, [today]);

  const rows = React.useMemo(() => dailyWorn(sessions, days, ZONE, target), [sessions, days, target]);
  const todayRow = rows[rows.length - 1] || { minutes: 0, pct: 0, met: false };
  const avg = averagePct(rows);
  const run = streak(rows);
  const need = backfillNeeded(todayRow, target);
  const left = remainingWearWindow(Date.now(), ZONE);

  const planInfo = React.useMemo(() => {
    const interval = Math.max(1, Number(plan.intervalDays) || 10);
    const trays = Math.max(1, Number(plan.trays) || 14);
    const current = trayIndexOn(today, plan.startDate, interval, trays);
    const nextIdx = Math.min(current + 1, trays);
    return {
      interval,
      trays,
      current,
      nextIdx,
      nextDate: addDays(plan.startDate, (nextIdx - 1) * interval),
      dates: trayDates(plan.startDate, interval, Math.min(trays, 6)),
      finish: projectedFinish(addDays(plan.startDate, (trays - 1) * interval), interval, 0, avg),
    };
  }, [plan, today, avg]);

  // Siri / 快捷指令带进来的参数：只消费一次
  React.useEffect(() => {
    if (!loaded) return;
    const pending = takePending();
    if (!pending || !pending.params) return;
    const p = pending.params;

    if (pending.intent === 'LogWearIntent') {
      setDraft({
        date: today,
        start: p.startTime ? String(p.startTime) : '22:00',
        end: p.endTime ? String(p.endTime) : '06:00',
      });
      setTab('log');
      return;
    }
    if (pending.intent === 'CheckAdherenceIntent') {
      if (p.targetHours != null && String(p.targetHours) !== '') setTargetHours(String(p.targetHours));
      setTab('today');
      return;
    }
    if (pending.intent === 'NextTrayIntent') {
      setPlan((prev) => ({
        ...prev,
        startDate: p.planStartDate ? String(p.planStartDate) : prev.startDate,
        intervalDays: p.intervalDays ? String(p.intervalDays) : prev.intervalDays,
      }));
      setTab('plan');
    }
  }, []);

  // 今天戴够没写进小组件（防抖 800ms）
  React.useEffect(() => {
    const payload = {
      title: 'Today',
      value: `${(todayRow.minutes / 60).toFixed(1)}h`,
      caption: `${todayRow.pct}% of ${target}h · streak ${run}d`,
    };
    const timer = setTimeout(() => publishResult(payload), 800);
    return () => clearTimeout(timer);
  }, [todayRow.minutes, todayRow.pct, target, run]);

  function addSession() {
    const s = toMs(draft.date, draft.start);
    const e = toMs(draft.date, draft.end);
    if (s == null || e == null) return;
    setSessions((prev) => prev.concat([{ startMs: s, endMs: e <= s ? e + DAY_MS : e }]));
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.color.bg }}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={{ padding: t.space.page, paddingBottom: 40 }}>
        <Text style={{ color: t.color.text, fontSize: t.type.title, fontWeight: '800' }}>TrayExact</Text>
        <Text style={{ color: t.color.muted, fontSize: t.type.label, marginTop: 4, marginBottom: 14 }}>
          Wear time and tray dates that survive daylight saving. No account, no subscription.
        </Text>

        <TabBar tab={tab} setTab={setTab} />

        {tab === 'today' && (
          <>
            <Card>
              <Label>TODAY · TARGET {target}h</Label>
              <Text
                style={{
                  color: todayRow.met ? t.color.ok : t.color.text,
                  fontSize: t.type.display,
                  fontWeight: '800',
                  fontVariant: ['tabular-nums'],
                }}
              >
                {(todayRow.minutes / 60).toFixed(1)}h
              </Text>
              <Text style={{ color: t.color.muted, fontSize: t.type.body }}>
                {todayRow.pct}% of target · {todayRow.met ? 'goal met' : `${(need / 60).toFixed(1)}h short`}
              </Text>
              <Bar pct={todayRow.pct} />
              <Text style={{ color: t.color.muted, fontSize: t.type.label, marginTop: 10 }}>
                {left.remainingHours}h left today. Streak {run} day{run === 1 ? '' : 's'}.
              </Text>
            </Card>

            <Card>
              <Label>LAST 7 DAYS</Label>
              {rows.map((r) => (
                <View key={r.date} style={{ paddingVertical: 6 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text
                      style={{
                        color: r.date === today ? t.color.text : t.color.muted,
                        fontSize: t.type.label,
                        fontWeight: r.date === today ? '700' : '400',
                      }}
                    >
                      {r.date}
                    </Text>
                    <Text style={{ color: r.met ? t.color.ok : t.color.muted, fontSize: t.type.label, fontVariant: ['tabular-nums'] }}>
                      {(r.minutes / 60).toFixed(1)}h · {r.pct}%
                    </Text>
                  </View>
                  <Bar pct={r.pct} />
                </View>
              ))}
              <Text style={{ color: t.color.muted, fontSize: t.type.label, marginTop: 8 }}>7-day adherence {avg}%</Text>
            </Card>

            <Card>
              <Label>DAILY TARGET</Label>
              <Field value={targetHours} onChange={setTargetHours} placeholder="22" />
              <Text style={{ color: t.color.muted, fontSize: t.type.label, marginTop: 6 }}>
                Your clinician sets the real target. This app only records what you actually wear.
              </Text>
            </Card>
          </>
        )}

        {tab === 'log' && (
          <>
            <Card>
              <Label>ADD A WEAR SEGMENT</Label>
              <Field value={draft.date} onChange={(v) => setDraft({ ...draft, date: v })} placeholder="2026-12-09" />
              <View style={{ flexDirection: 'row', marginTop: 6 }}>
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Label>FROM</Label>
                  <Field value={draft.start} onChange={(v) => setDraft({ ...draft, start: v })} placeholder="22:00" />
                </View>
                <View style={{ flex: 1 }}>
                  <Label>TO</Label>
                  <Field value={draft.end} onChange={(v) => setDraft({ ...draft, end: v })} placeholder="06:00" />
                </View>
              </View>
              <Text style={{ color: t.color.muted, fontSize: t.type.label, marginTop: 6 }}>
                An end earlier than the start is read as crossing midnight.
              </Text>
              <Btn onPress={addSession}>Add segment</Btn>
            </Card>

            <Card>
              <Label>SEGMENTS {sessions.length}</Label>
              {sessions.length === 0 ? (
                <Text style={{ color: t.color.muted, fontSize: t.type.body, marginTop: 6 }}>
                  Nothing yet. Add the night segment you just finished.
                </Text>
              ) : (
                sessions.map((s, i) => {
                  const st = new Date(s.startMs);
                  const en = new Date(s.endMs);
                  const mins = Math.round((s.endMs - s.startMs) / 60000);
                  return (
                    <View
                      key={i}
                      style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        paddingVertical: 6,
                        borderBottomColor: t.color.border,
                        borderBottomWidth: 1,
                      }}
                    >
                      <Text style={{ color: t.color.text, fontSize: t.type.label, fontVariant: ['tabular-nums'] }}>
                        {st.getMonth() + 1}/{st.getDate()} {pad(st.getHours())}:{pad(st.getMinutes())} → {pad(en.getHours())}:
                        {pad(en.getMinutes())}
                      </Text>
                      <Text style={{ color: t.color.muted, fontSize: t.type.label, fontVariant: ['tabular-nums'] }}>
                        {(mins / 60).toFixed(1)}h
                      </Text>
                    </View>
                  );
                })
              )}
            </Card>
          </>
        )}

        {tab === 'plan' && (
          <>
            <Card>
              <Label>PLAN</Label>
              <Field value={plan.startDate} onChange={(v) => setPlan({ ...plan, startDate: v })} placeholder="2026-12-01" />
              <View style={{ flexDirection: 'row', marginTop: 6 }}>
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Label>DAYS PER TRAY</Label>
                  <Field value={plan.intervalDays} onChange={(v) => setPlan({ ...plan, intervalDays: v })} placeholder="10" />
                </View>
                <View style={{ flex: 1 }}>
                  <Label>TOTAL TRAYS</Label>
                  <Field value={plan.trays} onChange={(v) => setPlan({ ...plan, trays: v })} placeholder="14" />
                </View>
              </View>
            </Card>

            <Card>
              <Label>WHERE YOU ARE</Label>
              <Text style={{ color: t.color.text, fontSize: t.type.display, fontWeight: '800' }}>Tray {planInfo.current}</Text>
              <Text style={{ color: t.color.muted, fontSize: t.type.body }}>
                of {planInfo.trays} · {planInfo.interval} days each · started {plan.startDate}
              </Text>
              <Text style={{ color: t.color.text, fontSize: t.type.body, marginTop: 10 }}>
                Next change: tray {planInfo.nextIdx} on {planInfo.nextDate}
              </Text>
              <Text style={{ color: t.color.muted, fontSize: t.type.label, marginTop: 6 }}>
                Planned finish {planInfo.finish.date}
                {planInfo.finish.slipDays > 0 ? ` (+${planInfo.finish.slipDays}d at ${avg}% adherence)` : ''}
              </Text>
            </Card>

            <Card>
              <Label>CHANGE DATES</Label>
              {planInfo.dates.map((d, i) => (
                <View key={d} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5 }}>
                  <Text style={{ color: t.color.muted, fontSize: t.type.label }}>Tray {i + 1}</Text>
                  <Text style={{ color: t.color.text, fontSize: t.type.label, fontVariant: ['tabular-nums'] }}>{d}</Text>
                </View>
              ))}
              <Text style={{ color: t.color.muted, fontSize: t.type.label, marginTop: 8 }}>
                Change on the date you actually switch: the remaining dates re-anchor from there.
              </Text>
            </Card>

            <Card>
              <Text style={{ color: t.color.danger, fontSize: t.type.label, fontWeight: '700' }}>
                Adherence record only. Not medical advice. Follow your orthodontist's plan.
              </Text>
            </Card>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
