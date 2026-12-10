// ZoneExact · 三屏主流程：换算 → 找重叠 → 周期会议跨 DST
// 全部时区算术走 src/zone.js 内核（30 条 golden 用例锁定），UI 不重复实现规则
import React from 'react';
import { View, Text, TextInput, Pressable, ScrollView, SafeAreaView } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import manifest from './src/manifest.json';
import { getTokens } from './src/shell/tokens';
import {
  wallToUtc,
  formatZone,
  offsetMinutes,
  translate,
  overlapWindows,
  weeklyOccurrences,
  dstTransitions,
  weekdayOf,
} from './src/zone';
import { publishResult, takePending } from './src/aios';

const t = getTokens(manifest.designSystem || 'dense');

const CITIES = [
  { zone: 'America/New_York', label: 'New York' },
  { zone: 'Europe/London', label: 'London' },
  { zone: 'Asia/Shanghai', label: 'Shanghai' },
  { zone: 'Asia/Kolkata', label: 'Bengaluru' },
];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_MS = 86400000;

const pad = (n) => String(n).padStart(2, '0');

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function nowHHMM() {
  const d = new Date();
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function offsetText(zone, utcMs) {
  const off = offsetMinutes(zone, utcMs);
  const sign = off >= 0 ? '+' : '-';
  const a = Math.abs(off);
  return `UTC${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}

function cityLabel(zone) {
  const c = CITIES.find((x) => x.zone === zone);
  return c ? c.label : zone;
}

function cityZone(name) {
  const s = String(name || '').trim().toLowerCase();
  if (!s) return null;
  const c = CITIES.find((x) => x.zone.toLowerCase() === s || x.label.toLowerCase() === s);
  return c ? c.zone : null;
}

function hhmm(h, m) {
  return `${pad(Number(h) || 0)}:${pad(Number(m) || 0)}`;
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
  return <Text style={{ color: t.color.muted, fontSize: t.type.label, fontWeight: '600', letterSpacing: 0.4 }}>{children}</Text>;
}

function Field({ value, onChange, placeholder, keyboard }) {
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      placeholderTextColor={t.color.muted}
      keyboardType={keyboard || 'default'}
      autoCapitalize="none"
      autoCorrect={false}
      style={{
        backgroundColor: t.color.bg,
        borderColor: t.color.border,
        borderWidth: 1,
        borderRadius: t.radius.chip,
        color: t.color.text,
        fontSize: t.type.body,
        paddingHorizontal: 12,
        paddingVertical: 9,
        marginTop: 6,
      }}
    />
  );
}

function Chip({ active, onPress, children }) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        paddingHorizontal: 11,
        paddingVertical: 7,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: active ? t.color.accent : t.color.border,
        backgroundColor: active ? t.color.accent : 'transparent',
        marginRight: 8,
        marginBottom: 8,
      }}
    >
      <Text style={{ color: active ? '#FFFFFF' : t.color.muted, fontSize: t.type.label, fontWeight: '700' }}>{children}</Text>
    </Pressable>
  );
}

function parseWall(date, time) {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date));
  const tm = /^(\d{1,2}):(\d{2})$/.exec(String(time));
  if (!dm || !tm) return null;
  return { y: Number(dm[1]), m: Number(dm[2]), d: Number(dm[3]), h: Number(tm[1]), mi: Number(tm[2]) };
}

function TabBar({ tab, setTab }) {
  const tabs = [
    { id: 'convert', label: 'Convert' },
    { id: 'overlap', label: 'Overlap' },
    { id: 'repeat', label: 'Recurring' },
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
  const [tab, setTab] = React.useState('convert');
  const [anchor, setAnchor] = React.useState(CITIES[0].zone);
  const [date, setDate] = React.useState(todayISO());
  const [time, setTime] = React.useState(nowHHMM());
  const [workStart, setWorkStart] = React.useState('09:00');
  const [workEnd, setWorkEnd] = React.useState('17:00');
  const [weekday, setWeekday] = React.useState('Mon');

  const converted = React.useMemo(() => {
    const wall = parseWall(date, time);
    if (!wall) return { error: 'Dates as 2026-12-14, times as 09:30.' };
    const r = wallToUtc(anchor, wall);
    return { utc: r.utc, kind: r.kind, rows: translate(r.utc, CITIES.map((c) => c.zone)) };
  }, [anchor, date, time]);

  const overlap = React.useMemo(() => {
    const sm = /^(\d{1,2}):(\d{2})$/.exec(workStart);
    const em = /^(\d{1,2}):(\d{2})$/.exec(workEnd);
    if (!sm || !em) return { error: 'Work hours need HH:MM.' };
    const startH = Number(sm[1]) + Number(sm[2]) / 60;
    const endH = Number(em[1]) + Number(em[2]) / 60;
    if (endH <= startH) return { error: 'End must be after start.' };
    const day = parseWall(date, '00:00');
    if (!day) return { error: 'Date needs YYYY-MM-DD.' };
    const fromUtc = wallToUtc(anchor, day).utc;
    const people = CITIES.map((c) => ({ zone: c.zone, startHour: startH, endHour: endH }));
    return { segs: overlapWindows(people, fromUtc, fromUtc + 3 * DAY_MS) };
  }, [anchor, date, workStart, workEnd]);

  const recurring = React.useMemo(() => {
    const wall = parseWall(date, time);
    if (!wall) return { error: 'Date and time need YYYY-MM-DD / HH:MM.' };
    const wd = WEEKDAYS.indexOf(weekday);
    const shift = (wd - weekdayOf(`${wall.y}-${pad(wall.m)}-${pad(wall.d)}`) + 7) % 7;
    const dt = new Date(Date.UTC(wall.y, wall.m - 1, wall.d + shift));
    const anchorDate = `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
    const occ = weeklyOccurrences(anchor, { anchorDate, hour: wall.h, minute: wall.mi, count: 6 });
    const year = dt.getUTCFullYear();
    return { anchorDate, occ, transitions: dstTransitions(anchor, year) };
  }, [anchor, date, time, weekday]);

  // Siri / 快捷指令带进来的参数：只消费一次
  React.useEffect(() => {
    const pending = takePending();
    if (!pending || !pending.params) return;
    const p = pending.params;
    const z = cityZone(p.city);

    if (pending.intent === 'MeetingTimeIntent') {
      if (z) setAnchor(z);
      if (p.date) setDate(String(p.date));
      setTime(hhmm(p.hour, p.minute));
      setTab('convert');
      return;
    }
    if (pending.intent === 'OverlapWindowIntent') {
      if (p.fromDate) setDate(String(p.fromDate));
      if (p.workStartHour) setWorkStart(hhmm(p.workStartHour, 0));
      if (p.workEndHour) setWorkEnd(hhmm(p.workEndHour, 0));
      setTab('overlap');
      return;
    }
    if (pending.intent === 'RecurringDstIntent') {
      if (z) setAnchor(z);
      const w = WEEKDAYS.find((x) => String(p.weekday || '').toLowerCase().startsWith(x.toLowerCase()));
      if (w) setWeekday(w);
      setTime(hhmm(p.hour, 0));
      setTab('repeat');
    }
  }, []);

  // 当前屏的关键数字写进小组件（防抖 800ms）
  React.useEffect(() => {
    let payload = null;
    if (tab === 'overlap' && overlap.segs && overlap.segs.length) {
      payload = { title: 'Overlap', value: `${overlap.segs[0].minutes} min`, caption: `from ${date}` };
    } else if (tab === 'repeat' && recurring.occ && recurring.occ.length) {
      const r = translate(recurring.occ[0].utc, [anchor])[0];
      payload = { title: cityLabel(anchor), value: `${pad(r.h)}:${pad(r.mi)}`, caption: `week 1 of ${recurring.occ.length}` };
    } else if (converted.rows && converted.rows.length) {
      const aka = converted.rows.find((x) => x.zone === anchor) || converted.rows[0];
      const other = converted.rows.find((x) => x.zone !== anchor) || null;
      payload = {
        title: cityLabel(aka.zone),
        value: `${pad(aka.h)}:${pad(aka.mi)}`,
        caption: other ? `${cityLabel(other.zone)} ${pad(other.h)}:${pad(other.mi)}` : date,
      };
    }
    if (!payload) return undefined;
    const timer = setTimeout(() => publishResult(payload), 800);
    return () => clearTimeout(timer);
  }, [tab, anchor, date, time, workStart, workEnd, weekday, converted.utc, overlap.segs, recurring.occ]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.color.bg }}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={{ padding: t.space.page, paddingBottom: 40 }}>
        <Text style={{ color: t.color.text, fontSize: t.type.title, fontWeight: '800' }}>ZoneExact</Text>
        <Text style={{ color: t.color.muted, fontSize: t.type.label, marginTop: 4, marginBottom: 14 }}>
          Rules-based time zones. Recurring meetings survive daylight saving.
        </Text>

        <TabBar tab={tab} setTab={setTab} />

        {tab === 'convert' && (
          <>
            <Card>
              <Label>ANCHOR CITY</Label>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 }}>
                {CITIES.map((c) => (
                  <Chip key={c.zone} active={anchor === c.zone} onPress={() => setAnchor(c.zone)}>
                    {c.label}
                  </Chip>
                ))}
              </View>
              <View style={{ flexDirection: 'row', marginTop: 4 }}>
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Label>DATE</Label>
                  <Field value={date} onChange={setDate} placeholder="2026-12-14" />
                </View>
                <View style={{ flex: 1 }}>
                  <Label>TIME</Label>
                  <Field value={time} onChange={setTime} placeholder="09:30" />
                </View>
              </View>
            </Card>

            {converted.error ? (
              <Card>
                <Text style={{ color: t.color.warn, fontSize: t.type.body }}>{converted.error}</Text>
              </Card>
            ) : (
              <Card>
                <Label>
                  {converted.kind === 'exact'
                    ? 'SAME MOMENT'
                    : converted.kind === 'gap'
                    ? 'DST GAP — SHIFTED FORWARD'
                    : 'DST OVERLAP — EARLIER READING USED'}
                </Label>
                {converted.rows.map((r) => (
                  <View
                    key={r.zone}
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      paddingVertical: 7,
                      borderBottomColor: t.color.border,
                      borderBottomWidth: 1,
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: t.color.text, fontSize: t.type.body, fontWeight: '700' }}>{cityLabel(r.zone)}</Text>
                      <Text style={{ color: t.color.muted, fontSize: t.type.label }}>{r.zone}</Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={{ color: t.color.text, fontSize: t.type.body, fontWeight: '700', fontVariant: ['tabular-nums'] }}>
                        {WEEKDAYS[r.dow]} {pad(r.h)}:{pad(r.mi)}
                      </Text>
                      <Text style={{ color: t.color.muted, fontSize: t.type.label }}>{offsetText(r.zone, converted.utc)}</Text>
                    </View>
                  </View>
                ))}
                <Text style={{ color: t.color.muted, fontSize: t.type.label, marginTop: 8 }}>
                  {converted.kind === 'gap'
                    ? 'That wall time does not exist in the anchor city on this date, so it was moved past the jump.'
                    : converted.kind === 'overlap'
                    ? 'That wall time happens twice in the anchor city. The earlier occurrence is used.'
                    : 'Local wall time resolved to a single UTC instant.'}
                </Text>
              </Card>
            )}
          </>
        )}

        {tab === 'overlap' && (
          <>
            <Card>
              <Label>WORK HOURS, EACH CITY LOCAL</Label>
              <View style={{ flexDirection: 'row', marginTop: 6 }}>
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Field value={workStart} onChange={setWorkStart} placeholder="09:00" />
                </View>
                <View style={{ flex: 1 }}>
                  <Field value={workEnd} onChange={setWorkEnd} placeholder="17:00" />
                </View>
              </View>
              <Text style={{ color: t.color.muted, fontSize: t.type.label, marginTop: 8 }}>
                Scanning 3 days from {date} across {CITIES.length} cities.
              </Text>
            </Card>

            {overlap.error ? (
              <Card>
                <Text style={{ color: t.color.warn, fontSize: t.type.body }}>{overlap.error}</Text>
              </Card>
            ) : overlap.segs.length === 0 ? (
              <Card>
                <Text style={{ color: t.color.text, fontSize: t.type.body, fontWeight: '700' }}>
                  No window where everyone is inside work hours.
                </Text>
                <Text style={{ color: t.color.muted, fontSize: t.type.label, marginTop: 6 }}>
                  Widen the hours, drop a city, or accept someone working outside 9–5.
                </Text>
              </Card>
            ) : (
              overlap.segs.map((s, i) => (
                <Card key={s.startUtc}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Label>WINDOW {i + 1}</Label>
                    <Text style={{ color: t.color.accent, fontSize: t.type.body, fontWeight: '800' }}>{s.minutes} min</Text>
                  </View>
                  {translate(s.startUtc, CITIES.map((c) => c.zone)).map((r) => {
                    const e = formatZone(r.zone, s.endUtc);
                    return (
                      <View key={r.zone} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 }}>
                        <Text style={{ color: t.color.muted, fontSize: t.type.label }}>{cityLabel(r.zone)}</Text>
                        <Text style={{ color: t.color.text, fontSize: t.type.label, fontVariant: ['tabular-nums'] }}>
                          {WEEKDAYS[r.dow]} {pad(r.h)}:{pad(r.mi)} → {pad(e.h)}:{pad(e.mi)}
                        </Text>
                      </View>
                    );
                  })}
                </Card>
              ))
            )}
          </>
        )}

        {tab === 'repeat' && (
          <>
            <Card>
              <Label>REPEATS EVERY WEEK ON</Label>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 }}>
                {WEEKDAYS.map((w) => (
                  <Chip key={w} active={weekday === w} onPress={() => setWeekday(w)}>
                    {w}
                  </Chip>
                ))}
              </View>
              <Label>ANCHOR CITY</Label>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 6 }}>
                {CITIES.map((c) => (
                  <Chip key={c.zone} active={anchor === c.zone} onPress={() => setAnchor(c.zone)}>
                    {c.label}
                  </Chip>
                ))}
              </View>
              <View style={{ flexDirection: 'row', marginTop: 4 }}>
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Label>FIRST DATE ON OR AFTER</Label>
                  <Field value={date} onChange={setDate} placeholder="2026-12-14" />
                </View>
                <View style={{ flex: 1 }}>
                  <Label>LOCAL TIME</Label>
                  <Field value={time} onChange={setTime} placeholder="09:00" />
                </View>
              </View>
            </Card>

            {recurring.error ? (
              <Card>
                <Text style={{ color: t.color.warn, fontSize: t.type.body }}>{recurring.error}</Text>
              </Card>
            ) : (
              <>
                {recurring.occ.map((o, i) => (
                  <Card key={o.utc}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={{ color: t.color.text, fontSize: t.type.body, fontWeight: '700' }}>Week {i + 1}</Text>
                      <Text style={{ color: t.color.muted, fontSize: t.type.label, fontVariant: ['tabular-nums'] }}>
                        {offsetText(anchor, o.utc)}
                      </Text>
                    </View>
                    {translate(o.utc, CITIES.map((c) => c.zone)).map((r) => (
                      <View key={r.zone} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 }}>
                        <Text style={{ color: t.color.muted, fontSize: t.type.label }}>{cityLabel(r.zone)}</Text>
                        <Text style={{ color: t.color.text, fontSize: t.type.label, fontVariant: ['tabular-nums'] }}>
                          {WEEKDAYS[r.dow]} {pad(r.h)}:{pad(r.mi)}
                        </Text>
                      </View>
                    ))}
                  </Card>
                ))}
                <Card>
                  <Label>DST SWITCHES IN {recurring.anchorDate.slice(0, 4)}</Label>
                  {recurring.transitions.length === 0 ? (
                    <Text style={{ color: t.color.muted, fontSize: t.type.label, marginTop: 6 }}>
                      The anchor city keeps one offset all year.
                    </Text>
                  ) : (
                    recurring.transitions.map((x) => {
                      const p = formatZone(anchor, x.utc);
                      return (
                        <Text
                          key={x.utc}
                          style={{ color: t.color.text, fontSize: t.type.label, marginTop: 6, fontVariant: ['tabular-nums'] }}
                        >
                          {p.y}-{pad(p.m)}-{pad(p.d)} {pad(p.h)}:{pad(p.mi)} — {x.kind === 'forward' ? 'forward' : 'back'}{' '}
                          {x.minutes} min ({offsetText(anchor, x.utc - 60000)} → {offsetText(anchor, x.utc)})
                        </Text>
                      );
                    })
                  )}
                </Card>
              </>
            )}
          </>
        )}

        <Text style={{ color: t.color.muted, fontSize: t.type.label, marginTop: 6 }}>
          Rules follow IANA tzdata shipped with the OS. Past and future dates use the same tables.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}
