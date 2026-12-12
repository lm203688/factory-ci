// OvertimeExact · 四屏主流程：建档 → 记班 → 算薪 → 对账
// 全部计算走 src/overtime.js 内核（48 条 golden 用例锁定），UI 不重复实现规则
import React from 'react';
import { View, Text, TextInput, Pressable, ScrollView, SafeAreaView } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import manifest from './src/manifest.json';
import { getTokens } from './src/shell/tokens';
import { computePayroll, reconcilePay, round2 } from './src/overtime';
import { loadState, saveState } from './src/store';
import { addDays, startOfWeekISO, hoursOf, todayISO, isValidDate, isValidTime } from './src/dates';
import { publishResult, takePending } from './src/aios';
import { syncSpotlight } from './src/spotlight';

const t = getTokens(manifest.designSystem || 'dense');

const JURISDICTIONS = [
  { id: 'federal', label: 'Federal (40h)' },
  { id: 'CA', label: 'California' },
  { id: 'AK', label: 'Alaska' },
  { id: 'NV', label: 'Nevada' },
  { id: 'CO', label: 'Colorado' },
  { id: 'hospital880', label: '8/80 hospital' },
];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const DISCLAIMER =
  'Estimate only. Federal and state rules change, and your employer payroll records govern. Not legal advice.';

// 日期与时长纯函数在 src/dates.js（跨月/跨年/跨午夜都有单测），UI 只调用不重算
const money = (n) => {
  const v = round2(Number(n) || 0);
  return v < 0 ? `-$${Math.abs(v).toFixed(2)}` : `$${v.toFixed(2)}`;
};

function Card({ children, style }) {
  return (
    <View
      style={{
        backgroundColor: t.color.surface,
        borderColor: t.color.border,
        borderWidth: 1,
        borderRadius: t.radius.card,
        padding: t.space.row,
        marginBottom: t.space.gap,
        ...style,
      }}
    >
      {children}
    </View>
  );
}

function Label({ children }) {
  return (
    <Text style={{ color: t.color.muted, fontSize: t.type.label, fontWeight: '600', letterSpacing: 0.4 }}>
      {children}
    </Text>
  );
}

function Row({ left, right, strong, tone }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 5 }}>
      <Text style={{ color: strong ? t.color.text : t.color.muted, fontSize: t.type.body, fontWeight: strong ? '700' : '400' }}>
        {left}
      </Text>
      <Text style={{ color: tone || t.color.text, fontSize: t.type.body, fontWeight: strong ? '700' : '500', fontVariant: ['tabular-nums'] }}>
        {right}
      </Text>
    </View>
  );
}

function Input(props) {
  return (
    <TextInput
      {...props}
      placeholderTextColor={t.color.muted}
      style={{
        backgroundColor: t.color.bg,
        borderColor: t.color.border,
        borderWidth: 1,
        borderRadius: t.radius.button,
        color: t.color.text,
        paddingHorizontal: 10,
        paddingVertical: 9,
        fontSize: t.type.body,
        ...(props.style || {}),
      }}
    />
  );
}

function Chip({ label, active, onPress, style }) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        paddingVertical: 7,
        paddingHorizontal: 11,
        borderRadius: t.radius.chip,
        borderWidth: 1,
        marginRight: 8,
        marginBottom: 8,
        borderColor: active ? t.color.accent : t.color.border,
        backgroundColor: active ? t.color.accent : 'transparent',
        ...(style || {}),
      }}
    >
      <Text style={{ color: active ? '#0B0F14' : t.color.muted, fontSize: t.type.label, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

function Primary({ label, onPress, tone }) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        backgroundColor: tone || t.color.accent,
        borderRadius: t.radius.button,
        paddingVertical: 12,
        alignItems: 'center',
        marginTop: 8,
      }}
    >
      <Text style={{ color: '#0B0F14', fontWeight: '700', fontSize: t.type.body }}>{label}</Text>
    </Pressable>
  );
}

function Title({ children, sub }) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={{ color: t.color.text, fontSize: t.type.title, fontWeight: '700' }}>{children}</Text>
      {sub ? <Text style={{ color: t.color.muted, fontSize: t.type.label, marginTop: 3 }}>{sub}</Text> : null}
    </View>
  );
}

// ---------- 屏 1：建档 ----------
function JobsScreen({ jobs, activeJobId, onSave, onActivate, onDelete }) {
  const [form, setForm] = React.useState({
    name: '',
    rate: '28',
    jurisdiction: 'CA',
    workweekStart: 0,
    night: '2',
    weekend: '0',
    bonus: '0',
    otPaid: '0',
  });
  const [error, setError] = React.useState('');
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  function submit() {
    const rate = Number(form.rate);
    if (!form.name.trim()) return setError('Give this job a name — it is what you reconcile paychecks against');
    if (!isFinite(rate) || rate <= 0) return setError('Hourly rate must be a positive number');
    setError('');
    onSave({
      id: `${Date.now()}`,
      name: form.name.trim(),
      rate,
      jurisdiction: form.jurisdiction,
      workweekStart: Number(form.workweekStart),
      differentials: { night: Number(form.night) || 0, weekend: Number(form.weekend) || 0 },
      bonusPerPeriod: Number(form.bonus) || 0,
      otPremiumAlreadyPaid: Number(form.otPaid) || 0,
      minWage: 12,
    });
    setForm((f) => ({ ...f, name: '', bonus: '0', otPaid: '0' }));
  }

  return (
    <ScrollView contentContainerStyle={{ padding: t.space.page, paddingBottom: 32 }}>
      <Title sub="The rule set decides how premium is computed — pick it wrong and the money is wrong">Job profile</Title>

      {jobs.length === 0 ? (
        <Card>
          <Text style={{ color: t.color.muted, fontSize: t.type.body, lineHeight: 20 }}>
            Start with one job profile. Rate, jurisdiction and workweek start decide every cent of premium.
          </Text>
        </Card>
      ) : (
        jobs.map((j) => (
          <Pressable key={j.id} onPress={() => onActivate(j.id)} onLongPress={() => onDelete(j.id)}>
            <Card style={{ borderColor: j.id === activeJobId ? t.color.accent : t.color.border }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: t.color.text, fontSize: t.type.body, fontWeight: '700' }}>{j.name}</Text>
                <Text style={{ color: t.color.muted, fontSize: t.type.label }}>
                  {j.id === activeJobId ? 'ACTIVE' : 'switch'}
                </Text>
              </View>
              <Text style={{ color: t.color.muted, fontSize: t.type.label, marginTop: 4 }}>
                {money(j.rate)}/h · {j.jurisdiction} · week starts {WEEKDAYS[j.workweekStart]} · night +{money(j.differentials.night || 0)}
              </Text>
            </Card>
          </Pressable>
        ))
      )}

      <Card>
        <Label>JOB NAME</Label>
        <Input value={form.name} onChangeText={(v) => set('name', v)} placeholder="Night shift — St. Mary's" style={{ marginTop: 6, marginBottom: 12 }} />

        <Label>BASE HOURLY RATE (USD)</Label>
        <Input value={form.rate} onChangeText={(v) => set('rate', v)} keyboardType="decimal-pad" style={{ marginTop: 6, marginBottom: 12 }} />

        <Label>OVERTIME RULE</Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 }}>
          {JURISDICTIONS.map((x) => (
            <Chip key={x.id} label={x.label} active={form.jurisdiction === x.id} onPress={() => set('jurisdiction', x.id)} />
          ))}
        </View>

        <Label>WORKWEEK STARTS</Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 }}>
          {WEEKDAYS.map((w, i) => (
            <Chip key={w} label={w} active={Number(form.workweekStart) === i} onPress={() => set('workweekStart', i)} />
          ))}
        </View>

        <View style={{ flexDirection: 'row', marginTop: 4 }}>
          <View style={{ flex: 1, marginRight: 8 }}>
            <Label>NIGHT DIFF /H</Label>
            <Input value={form.night} onChangeText={(v) => set('night', v)} keyboardType="decimal-pad" style={{ marginTop: 6 }} />
          </View>
          <View style={{ flex: 1 }}>
            <Label>WEEKEND DIFF /H</Label>
            <Input value={form.weekend} onChangeText={(v) => set('weekend', v)} keyboardType="decimal-pad" style={{ marginTop: 6 }} />
          </View>
        </View>

        <View style={{ flexDirection: 'row', marginTop: 12 }}>
          <View style={{ flex: 1, marginRight: 8 }}>
            <Label>BONUS / PERIOD</Label>
            <Input value={form.bonus} onChangeText={(v) => set('bonus', v)} keyboardType="decimal-pad" style={{ marginTop: 6 }} />
          </View>
          <View style={{ flex: 1 }}>
            <Label>OT ALREADY PAID</Label>
            <Input value={form.otPaid} onChangeText={(v) => set('otPaid', v)} keyboardType="decimal-pad" style={{ marginTop: 6 }} />
          </View>
        </View>

        {error ? <Text style={{ color: t.color.danger, fontSize: t.type.label, marginTop: 10 }}>{error}</Text> : null}
        <Primary label="Add job" onPress={submit} />
        <Text style={{ color: t.color.muted, fontSize: t.type.label, marginTop: 10, lineHeight: 17 }}>
          Bonus and night/weekend differentials are folded into the weighted regular rate. That is the whole point.
        </Text>
      </Card>
    </ScrollView>
  );
}

// ---------- 屏 2：记班 ----------
function ShiftsScreen({ job, shifts, onAdd, onDelete, prefill }) {
  const [form, setForm] = React.useState({ date: todayISO(), start: '22:00', end: '06:30', unpaid: '30', night: true });
  const [error, setError] = React.useState('');
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  // 意图带进来的时间：只在参数变化时套用一次，之后用户可直接改
  React.useEffect(() => {
    if (!prefill || prefill.screen !== 'shifts') return;
    setForm((f) => ({
      ...f,
      start: prefill.start ? String(prefill.start) : f.start,
      end: prefill.end ? String(prefill.end) : f.end,
      unpaid: prefill.unpaid != null && String(prefill.unpaid) !== '' ? String(prefill.unpaid) : f.unpaid,
    }));
    setError('');
  }, [prefill]);

  const mine = React.useMemo(
    () => shifts.filter((s) => s.jobId === (job && job.id)).sort((a, b) => (a.date < b.date ? 1 : -1)),
    [shifts, job]
  );

  if (!job) {
    return (
      <View style={{ padding: t.space.page }}>
        <Card>
          <Text style={{ color: t.color.muted, fontSize: t.type.body }}>Create a job profile first, then log shifts.</Text>
        </Card>
      </View>
    );
  }

  function submit() {
    if (!isValidDate(form.date)) return setError('Date must be a real date, like 2026-12-07');
    if (!isValidTime(form.start) || !isValidTime(form.end)) return setError('Time must look like 22:00');
    setError('');
    onAdd({
      id: `${Date.now()}`,
      jobId: job.id,
      date: form.date,
      start: form.start,
      end: form.end,
      unpaidMinutes: Number(form.unpaid) || 0,
      tags: form.night ? ['night'] : [],
    });
  }

  return (
    <ScrollView contentContainerStyle={{ padding: t.space.page, paddingBottom: 32 }}>
      <Title sub={`${job.name} · ${money(job.rate)}/h · ${job.jurisdiction}`}>Shifts</Title>

      <Card>
        <Label>DATE</Label>
        <Input value={form.date} onChangeText={(v) => set('date', v)} placeholder="2026-12-07" style={{ marginTop: 6, marginBottom: 12 }} />

        <View style={{ flexDirection: 'row' }}>
          <View style={{ flex: 1, marginRight: 8 }}>
            <Label>START</Label>
            <Input value={form.start} onChangeText={(v) => set('start', v)} style={{ marginTop: 6 }} />
          </View>
          <View style={{ flex: 1 }}>
            <Label>END (≤ start = overnight)</Label>
            <Input value={form.end} onChangeText={(v) => set('end', v)} style={{ marginTop: 6 }} />
          </View>
        </View>

        <View style={{ marginTop: 12 }}>
          <Label>UNPAID BREAK (MIN)</Label>
          <Input value={form.unpaid} onChangeText={(v) => set('unpaid', v)} keyboardType="number-pad" style={{ marginTop: 6 }} />
        </View>

        <View style={{ flexDirection: 'row', marginTop: 12 }}>
          <Chip label="Night differential" active={form.night} onPress={() => set('night', !form.night)} />
        </View>

        {error ? <Text style={{ color: t.color.danger, fontSize: t.type.label, marginBottom: 8 }}>{error}</Text> : null}
        <Primary label="Add shift" onPress={submit} />
      </Card>

      {mine.length === 0 ? (
        <Card>
          <Text style={{ color: t.color.muted, fontSize: t.type.body, lineHeight: 20 }}>
            No shifts yet. Try 22:00 to 06:30 — the kernel splits an overnight shift across two calendar days.
          </Text>
        </Card>
      ) : (
        mine.map((s) => (
          <Pressable key={s.id} onLongPress={() => onDelete(s.id)}>
            <Card>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: t.color.text, fontWeight: '600' }}>
                  {s.date} · {s.start} to {s.end}
                </Text>
                <Text style={{ color: t.color.text, fontVariant: ['tabular-nums'] }}>{hoursOf(s).toFixed(2)} h</Text>
              </View>
              <Text style={{ color: t.color.muted, fontSize: t.type.label, marginTop: 4 }}>
                break {s.unpaidMinutes} min{(s.tags || []).length ? ` · ${s.tags.join(', ')}` : ''} · long-press to delete
              </Text>
            </Card>
          </Pressable>
        ))
      )}
    </ScrollView>
  );
}

// ---------- 屏 3：算薪 ----------
function PayScreen({ job, shifts, prefill }) {
  const ww = job ? job.workweekStart : 0;
  const [start, setStart] = React.useState(() => startOfWeekISO(todayISO(), ww));
  const [end, setEnd] = React.useState(() => addDays(startOfWeekISO(todayISO(), ww), 6));

  // 意图带进来的结算区间
  React.useEffect(() => {
    if (!prefill || prefill.screen !== 'pay') return;
    if (prefill.from) setStart(String(prefill.from));
    if (prefill.to) setEnd(String(prefill.to));
  }, [prefill]);

  const period = React.useMemo(() => {
    if (!job) return null;
    if (!isValidDate(start) || !isValidDate(end)) return { error: 'Use real dates in YYYY-MM-DD' };
    const list = shifts.filter((s) => s.jobId === job.id && s.date >= start && s.date <= end);
    if (!list.length) return { empty: true };
    try {
      return computePayroll(list, job);
    } catch (e) {
      return { error: e.message || 'Could not compute this period' };
    }
  }, [job, shifts, start, end]);

  if (!job) {
    return (
      <View style={{ padding: t.space.page }}>
        <Card>
          <Text style={{ color: t.color.muted }}>Create a job profile before closing a period.</Text>
        </Card>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={{ padding: t.space.page, paddingBottom: 32 }}>
      <Title sub="Premium is paid on the weighted regular rate, not the base rate">Pay period</Title>

      <Card>
        <View style={{ flexDirection: 'row' }}>
          <View style={{ flex: 1, marginRight: 8 }}>
            <Label>FROM</Label>
            <Input value={start} onChangeText={setStart} style={{ marginTop: 6 }} />
          </View>
          <View style={{ flex: 1 }}>
            <Label>TO</Label>
            <Input value={end} onChangeText={setEnd} style={{ marginTop: 6 }} />
          </View>
        </View>
      </Card>

      {!period || period.empty ? (
        <Card>
          <Text style={{ color: t.color.muted, fontSize: t.type.body }}>No shifts in this period.</Text>
        </Card>
      ) : period.error ? (
        <Card>
          <Text style={{ color: t.color.danger, fontSize: t.type.body }}>{period.error}</Text>
        </Card>
      ) : (
        <>
          <Card>
            <Label>WEIGHTED REGULAR RATE</Label>
            <Text style={{ color: t.color.accent, fontSize: t.type.display, fontWeight: '800', marginVertical: 4 }}>
              {money(period.totals.regularRate)}
            </Text>
            <Text style={{ color: t.color.muted, fontSize: t.type.label }}>
              base {money(job.rate)} · {Number(period.totals.hours).toFixed(2)} h · differentials {money(period.totals.differentialPay)} · bonus {money(period.totals.bonus)}
            </Text>
          </Card>

          <Card>
            <Row left="Straight time" right={money(period.totals.straight)} />
            <Row left="Differentials" right={money(period.totals.differentialPay)} />
            <Row left="Bonus (nondiscretionary)" right={money(period.totals.bonus)} />
            <Row left="Daily premium" right={money(period.totals.premiumDaily)} />
            <Row left="Weekly premium" right={money(period.totals.premiumWeekly)} />
            <Row left="OT already paid (-)" right={money(period.totals.premiumCredit)} />
            <View style={{ height: 1, backgroundColor: t.color.border, marginVertical: 8 }} />
            <Row left="Total due" right={money(period.totals.due)} strong tone={t.color.accent} />
          </Card>

          {(period.weeks || []).map((w, i) => (
            <Card key={`${w.label}-${i}`}>
              <Text style={{ color: t.color.text, fontWeight: '600' }}>
                Week of {w.label}
              </Text>
              <Text style={{ color: t.color.muted, fontSize: t.type.label, marginTop: 4 }}>
                {Number(w.hours).toFixed(2)} h · straight {money(w.straight)} · premium {money(w.premium)} · due {money(w.due)}
              </Text>
            </Card>
          ))}
        </>
      )}
    </ScrollView>
  );
}

// ---------- 屏 4：对账 ----------
function AuditScreen({ job, shifts, periodStart, periodEnd, prefill }) {
  const [gross, setGross] = React.useState('');
  const [result, setResult] = React.useState(null);

  // 意图带进来的实发金额
  React.useEffect(() => {
    if (!prefill || prefill.screen !== 'audit') return;
    if (prefill.gross != null && String(prefill.gross) !== '') setGross(String(prefill.gross));
    setResult(null);
  }, [prefill]);

  const due = React.useMemo(() => {
    if (!job) return null;
    const list = shifts.filter((s) => s.jobId === job.id && s.date >= periodStart && s.date <= periodEnd);
    if (!list.length) return null;
    try {
      return computePayroll(list, job).totals.due;
    } catch (e) {
      return null;
    }
  }, [job, shifts, periodStart, periodEnd]);

  if (!job) {
    return (
      <View style={{ padding: t.space.page }}>
        <Card>
          <Text style={{ color: t.color.muted }}>Create a job profile first.</Text>
        </Card>
      </View>
    );
  }

  const tone = !result
    ? t.color.muted
    : result.status === 'match'
    ? t.color.ok
    : result.status === 'underpaid'
    ? t.color.danger
    : t.color.warn;

  return (
    <ScrollView contentContainerStyle={{ padding: t.space.page, paddingBottom: 32 }}>
      <Title sub="Enter the gross on your stub and we list what is missing">Paycheck audit</Title>

      <Card>
        <Label>PERIOD</Label>
        <Text style={{ color: t.color.text, marginTop: 4 }}>
          {periodStart} to {periodEnd}
        </Text>
        <Text style={{ color: t.color.muted, fontSize: t.type.label, marginTop: 4 }}>
          {due === null ? 'No shifts in this period — log shifts first' : `Rules say ${money(due)}`}
        </Text>
      </Card>

      <Card>
        <Label>GROSS PAID ON STUB (USD)</Label>
        <Input value={gross} onChangeText={setGross} keyboardType="decimal-pad" placeholder="0.00" style={{ marginTop: 6 }} />
        <Primary
          label="Compare"
          onPress={() => {
            const v = Number(gross);
            if (due === null || !isFinite(v) || v <= 0) {
              setResult({ status: 'invalid' });
              return;
            }
            setResult(reconcilePay(due, v));
          }}
        />
      </Card>

      {result && result.status !== 'invalid' ? (
        <Card style={{ borderColor: tone }}>
          <Text style={{ color: tone, fontSize: t.type.title, fontWeight: '800' }}>
            {result.status === 'match' ? 'Matches' : result.status === 'underpaid' ? 'Underpaid' : 'Overpaid'}
          </Text>
          <Row left="Rules say" right={money(result.expected)} />
          <Row left="Stub says" right={money(result.stub)} />
          <Row left="Difference" right={money(result.diff)} strong tone={tone} />
          {result.status !== 'match' ? (
            <Text style={{ color: t.color.muted, fontSize: t.type.label, marginTop: 8, lineHeight: 17 }}>
              Underpayment usually means the stub paid overtime on the base rate instead of the weighted regular rate. Compare the premium line on your stub with the daily and weekly premium above.
            </Text>
          ) : null}
        </Card>
      ) : null}

      {result && result.status === 'invalid' ? (
        <Card>
          <Text style={{ color: t.color.warn, fontSize: t.type.body }}>Enter the gross total printed on your stub.</Text>
        </Card>
      ) : null}

      <Text style={{ color: t.color.muted, fontSize: t.type.label, lineHeight: 18 }}>{DISCLAIMER}</Text>
    </ScrollView>
  );
}

// ---------- 外壳 ----------
const TABS = [
  { id: 'jobs', label: 'Job' },
  { id: 'shifts', label: 'Shifts' },
  { id: 'pay', label: 'Pay' },
  { id: 'audit', label: 'Audit' },
];

export default function App() {
  const [state, setState] = React.useState({ jobs: [], shifts: [], activeJobId: null });
  const [tab, setTab] = React.useState('jobs');
  const [ready, setReady] = React.useState(false);
  const [prefill, setPrefill] = React.useState(null);

  const activeJob = state.jobs.find((j) => j.id === state.activeJobId) || state.jobs[0] || null;
  const ww = activeJob ? activeJob.workweekStart : 0;
  const weekStart = startOfWeekISO(todayISO(), ww);
  const periodStart = prefill && prefill.from && isValidDate(prefill.from) ? prefill.from : weekStart;
  const periodEnd = prefill && prefill.to && isValidDate(prefill.to)
    ? prefill.to
    : prefill && prefill.from && isValidDate(prefill.from)
    ? addDays(prefill.from, 6)
    : addDays(weekStart, 6);

  React.useEffect(() => {
    loadState().then((s) => {
      setState(s);
      setReady(true);
    });
  }, []);

  // 首次打开没有建档时放一份示例：班次表与本周工资打开就有数，用户可随时覆盖
  React.useEffect(() => {
    if (!ready || state.jobs.length) return;
    const DAY = 24 * 60 * 60 * 1000;
    const job = {
      id: 'demo-job',
      name: 'Night shift · warehouse',
      rate: 28,
      jurisdiction: 'CA',
      workweekStart: 0,
      differentials: { night: 2, weekend: 0 },
      bonusPerPeriod: 150,
      otPremiumAlreadyPaid: 0,
      minWage: 12,
    };
    const now = new Date();
    const shifts = [];
    for (let i = 9; i >= 0; i -= 1) {
      if (i % 5 === 2) continue;
      const d = new Date(now.getTime() - i * DAY);
      const iso = d.toISOString().slice(0, 10);
      const overtime = i < 3;
      shifts.push({
        id: `demo-${i}`,
        jobId: job.id,
        date: iso,
        start: i % 2 === 0 ? '22:00' : '18:00',
        end: overtime ? (i % 2 === 0 ? '08:30' : '05:00') : i % 2 === 0 ? '06:30' : '02:00',
        unpaidMinutes: 30,
        tags: i % 2 === 0 ? ['night'] : [],
      });
    }
    setState({ jobs: [job], shifts, activeJobId: job.id });
  }, [ready, state.jobs.length]);

  React.useEffect(() => {
    if (ready) saveState(state);
    if (ready) syncSpotlight(state);
  }, [state, ready]);

  // Siri / 快捷指令带进来的参数：只消费一次
  React.useEffect(() => {
    if (!ready) return;
    const pending = takePending();
    if (!pending || !pending.params) return;
    const p = pending.params;
    const job = state.jobs.find((j) => j.name.toLowerCase() === String(p.job || '').toLowerCase()) || null;
    if (job) setState((s) => ({ ...s, activeJobId: job.id }));

    if (pending.intent === 'LogShiftIntent') {
      setPrefill({ screen: 'shifts', start: p.start, end: p.end, unpaid: p.unpaidBreakMinutes, at: Date.now() });
      setTab('shifts');
      return;
    }
    if (pending.intent === 'CheckPayIntent') {
      setPrefill({ screen: 'pay', from: p.periodStart, to: p.periodEnd, at: Date.now() });
      setTab('pay');
      return;
    }
    if (pending.intent === 'AuditPaycheckIntent') {
      setPrefill({ screen: 'audit', from: p.periodStart, gross: p.grossPaid, at: Date.now() });
      setTab('audit');
    }
  }, [ready]);

  // 本周应付写进小组件（防抖 800ms）
  const widgetDue = React.useMemo(() => {
    if (!activeJob) return null;
    const list = state.shifts.filter((s) => s.jobId === activeJob.id && s.date >= periodStart && s.date <= periodEnd);
    if (!list.length) return null;
    try {
      return computePayroll(list, activeJob).totals.due;
    } catch (e) {
      return null;
    }
  }, [activeJob, state.shifts, periodStart, periodEnd]);

  React.useEffect(() => {
    if (!ready || !activeJob || widgetDue === null) return undefined;
    const payload = {
      title: activeJob.name,
      value: money(widgetDue),
      caption: `${periodStart} to ${periodEnd}`,
    };
    const timer = setTimeout(() => publishResult(payload), 800);
    return () => clearTimeout(timer);
  }, [ready, activeJob ? activeJob.name : '', widgetDue, periodStart, periodEnd]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.color.bg }}>
      <StatusBar style="light" />

      <View style={{ paddingHorizontal: t.space.page, paddingTop: 8, paddingBottom: 10 }}>
        <Text style={{ color: t.color.text, fontSize: t.type.title, fontWeight: '800' }}>{manifest.displayName}</Text>
        <Text style={{ color: t.color.muted, fontSize: t.type.label, marginTop: 2 }}>
          {activeJob ? `${activeJob.name} · ${money(activeJob.rate)}/h · ${activeJob.jurisdiction}` : 'no job profile yet'}
        </Text>
      </View>

      <View style={{ flex: 1 }}>
        {tab === 'jobs' ? (
          <JobsScreen
            jobs={state.jobs}
            activeJobId={activeJob && activeJob.id}
            onSave={(job) => setState((s) => ({ jobs: [...s.jobs, job], shifts: s.shifts, activeJobId: job.id }))}
            onActivate={(id) => setState((s) => ({ ...s, activeJobId: id }))}
            onDelete={(id) => setState((s) => ({ ...s, jobs: s.jobs.filter((j) => j.id !== id) }))}
          />
        ) : null}
        {tab === 'shifts' ? (
          <ShiftsScreen
            job={activeJob}
            shifts={state.shifts}
            prefill={prefill}
            onAdd={(shift) => setState((s) => ({ ...s, shifts: [...s.shifts, shift] }))}
            onDelete={(id) => setState((s) => ({ ...s, shifts: s.shifts.filter((x) => x.id !== id) }))}
          />
        ) : null}
        {tab === 'pay' ? <PayScreen job={activeJob} shifts={state.shifts} prefill={prefill} /> : null}
        {tab === 'audit' ? (
          <AuditScreen job={activeJob} shifts={state.shifts} periodStart={periodStart} periodEnd={periodEnd} prefill={prefill} />
        ) : null}
      </View>

      <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: t.color.border, backgroundColor: t.color.surface }}>
        {TABS.map((x) => (
          <Pressable
            key={x.id}
            onPress={() => {
              setPrefill(null);
              setTab(x.id);
            }}
            style={{ flex: 1, paddingVertical: 13, alignItems: 'center' }}
          >
            <Text
              style={{
                color: tab === x.id ? t.color.accent : t.color.muted,
                fontWeight: tab === x.id ? '800' : '500',
                fontSize: t.type.label,
                letterSpacing: 0.6,
              }}
            >
              {x.label.toUpperCase()}
            </Text>
          </Pressable>
        ))}
      </View>
    </SafeAreaView>
  );
}
