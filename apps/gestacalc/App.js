// GestaCalc · 三屏：建档案（四种 dating）→ 今天孕周 → 时间轴（可分享）
// 所有计算走 src/gestation.js（30 条 golden 用例锁定），UI 不重算
import React from 'react';
import { View, Text, TextInput, Pressable, ScrollView, SafeAreaView, Share } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import manifest from './src/manifest.json';
import { getTokens } from './src/shell/tokens';
import {
  dueFromLMP,
  dueFromConception,
  dueFromIVF,
  dueFromScan,
  dueFromScanCRL,
  gaAt,
  timeline,
  addDaysISO,
} from './src/gestation';
import { publishResult, takePending } from './src/aios';
import { syncSpotlight } from './src/spotlight';

const t = getTokens(manifest.designSystem || 'ledger');
const STORE_KEY = 'gestacalc:v1';

const METHODS = [
  { id: 'lmp', label: 'LMP' },
  { id: 'conception', label: 'Conception' },
  { id: 'ivf', label: 'IVF transfer' },
  { id: 'scan', label: 'Ultrasound (weeks)' },
  { id: 'crl', label: 'Ultrasound (CRL)' },
];

const today = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

const TERM_LABEL = {
  previable: 'Before 24 weeks (previable)',
  preterm: 'Preterm (24w0d–36w6d)',
  'early-term': 'Early term (37w0d–38w6d)',
  'full-term': 'Full term (39w0d–40w6d)',
  'late-term': 'Late term (41w0d–41w6d)',
  'post-term': 'Post term (42w0d+)',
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
        paddingHorizontal: 12,
        paddingVertical: 10,
        fontSize: t.type.body,
        ...(props.style || {}),
      }}
    />
  );
}

function Chip({ label, active, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        paddingVertical: 8,
        paddingHorizontal: 12,
        borderRadius: t.radius.chip,
        borderWidth: 1,
        marginRight: 8,
        marginBottom: 8,
        borderColor: active ? t.color.accent : t.color.border,
        backgroundColor: active ? t.color.accent : 'transparent',
      }}
    >
      <Text style={{ color: active ? '#FFFFFF' : t.color.muted, fontSize: t.type.label, fontWeight: '600' }}>{label}</Text>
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
        paddingVertical: 13,
        alignItems: 'center',
        marginTop: 6,
      }}
    >
      <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: t.type.body }}>{label}</Text>
    </Pressable>
  );
}

function Title({ children, sub }) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={{ color: t.color.text, fontSize: t.type.title, fontWeight: '800' }}>{children}</Text>
      {sub ? <Text style={{ color: t.color.muted, fontSize: t.type.label, marginTop: 3 }}>{sub}</Text> : null}
    </View>
  );
}

// ---------- 屏 1：建档案 ----------
function SetupScreen({ profile, onSave }) {
  const [method, setMethod] = React.useState('lmp');
  const [lmp, setLmp] = React.useState('');
  const [cycle, setCycle] = React.useState('28');
  const [conceptionDate, setConceptionDate] = React.useState('');
  const [transferDate, setTransferDate] = React.useState('');
  const [embryoDay, setEmbryoDay] = React.useState(5);
  const [scanDate, setScanDate] = React.useState('');
  const [scanWeeks, setScanWeeks] = React.useState('');
  const [scanDays, setScanDays] = React.useState('0');
  const [crl, setCrl] = React.useState('');
  const [result, setResult] = React.useState(null);
  const [error, setError] = React.useState('');

  function calculate() {
    setError('');
    setResult(null);
    try {
      let r;
      if (method === 'lmp') r = dueFromLMP(lmp.trim(), Number(cycle) || 28);
      else if (method === 'conception') r = dueFromConception(conceptionDate.trim());
      else if (method === 'ivf') r = dueFromIVF(transferDate.trim(), embryoDay);
      else if (method === 'scan') {
        const days = Number(scanWeeks) * 7 + (Number(scanDays) || 0);
        if (!scanWeeks) throw new Error('Enter the gestational weeks printed on the scan');
        r = dueFromScan(scanDate.trim(), days);
      } else r = dueFromScanCRL(scanDate.trim(), Number(crl));
      setResult(r);
    } catch (e) {
      setError(e.message || 'Check the dates and try again');
    }
  }

  return (
    <ScrollView contentContainerStyle={{ padding: t.space.page, paddingBottom: 32 }}>
      <Title sub="Four dating methods, one due date you can defend to your doctor">New pregnancy</Title>

      {profile ? (
        <Card>
          <Label>SAVED</Label>
          <Text style={{ color: t.color.text, fontSize: t.type.title, fontWeight: '800', marginTop: 4 }}>{profile.edd}</Text>
          <Text style={{ color: t.color.muted, fontSize: t.type.label, marginTop: 2 }}>{profile.note}</Text>
        </Card>
      ) : null}

      <Card>
        <Label>DATING METHOD</Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 }}>
          {METHODS.map((m) => (
            <Chip key={m.id} label={m.label} active={method === m.id} onPress={() => setMethod(m.id)} />
          ))}
        </View>

        {method === 'lmp' ? (
          <>
            <Label>FIRST DAY OF LAST PERIOD</Label>
            <Input value={lmp} onChangeText={setLmp} placeholder="2026-01-01" style={{ marginTop: 6, marginBottom: 12 }} />
            <Label>AVERAGE CYCLE LENGTH (DAYS)</Label>
            <Input value={cycle} onChangeText={setCycle} keyboardType="number-pad" style={{ marginTop: 6 }} />
            <Text style={{ color: t.color.muted, fontSize: t.type.label, marginTop: 6 }}>
              Cycles 20–45 days are corrected; 28 is the plain Naegele rule.
            </Text>
          </>
        ) : null}

        {method === 'conception' ? (
          <>
            <Label>CONCEPTION DATE</Label>
            <Input value={conceptionDate} onChangeText={setConceptionDate} placeholder="2026-01-15" style={{ marginTop: 6 }} />
            <Text style={{ color: t.color.muted, fontSize: t.type.label, marginTop: 6 }}>Adds 266 days.</Text>
          </>
        ) : null}

        {method === 'ivf' ? (
          <>
            <Label>TRANSFER DATE</Label>
            <Input value={transferDate} onChangeText={setTransferDate} placeholder="2026-01-20" style={{ marginTop: 6, marginBottom: 12 }} />
            <Label>EMBRYO AT TRANSFER</Label>
            <View style={{ flexDirection: 'row', marginTop: 8 }}>
              <Chip label="Day 3" active={embryoDay === 3} onPress={() => setEmbryoDay(3)} />
              <Chip label="Day 5 (blastocyst)" active={embryoDay === 5} onPress={() => setEmbryoDay(5)} />
            </View>
          </>
        ) : null}

        {(method === 'scan' || method === 'crl') ? (
          <>
            <Label>SCAN DATE</Label>
            <Input value={scanDate} onChangeText={setScanDate} placeholder="2026-03-01" style={{ marginTop: 6, marginBottom: 12 }} />
            {method === 'scan' ? (
              <View style={{ flexDirection: 'row' }}>
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Label>WEEKS ON SCAN</Label>
                  <Input value={scanWeeks} onChangeText={setScanWeeks} keyboardType="number-pad" placeholder="10" style={{ marginTop: 6 }} />
                </View>
                <View style={{ flex: 1 }}>
                  <Label>EXTRA DAYS</Label>
                  <Input value={scanDays} onChangeText={setScanDays} keyboardType="number-pad" style={{ marginTop: 6 }} />
                </View>
              </View>
            ) : (
              <>
                <Label>CROWN-RUMP LENGTH (MM)</Label>
                <Input value={crl} onChangeText={setCrl} keyboardType="decimal-pad" placeholder="45" style={{ marginTop: 6 }} />
                <Text style={{ color: t.color.muted, fontSize: t.type.label, marginTop: 6 }}>Hadlock: GA(days) = 8.052 × √CRL + 23.73 (1–84 mm).</Text>
              </>
            )}
          </>
        ) : null}

        {error ? <Text style={{ color: t.color.danger, fontSize: t.type.label, marginTop: 12 }}>{error}</Text> : null}

        <Primary label="Calculate due date" onPress={calculate} />

        {result ? (
          <View style={{ marginTop: 14, borderTopWidth: 1, borderTopColor: t.color.border, paddingTop: 12 }}>
            <Label>DUE DATE</Label>
            <Text style={{ color: t.color.accent, fontSize: t.type.display, fontWeight: '800', marginVertical: 2 }}>{result.edd}</Text>
            <Text style={{ color: t.color.muted, fontSize: t.type.label }}>{result.note}</Text>
            <Text style={{ color: t.color.muted, fontSize: t.type.label, marginTop: 4 }}>
              Conception ≈ {result.conceptionDate}
            </Text>
            <Primary label="Save this profile" onPress={() => onSave(result)} />
          </View>
        ) : null}
      </Card>

      <Text style={{ color: t.color.muted, fontSize: t.type.label, lineHeight: 18 }}>
        Estimate only. Around 1 in 5 babies arrive on the due date itself, and only your clinician can set the official date. Not medical advice.
      </Text>
    </ScrollView>
  );
}

// ---------- 屏 2：今天 ----------
function TodayScreen({ profile }) {
  if (!profile) {
    return (
      <View style={{ padding: t.space.page }}>
        <Card>
          <Text style={{ color: t.color.muted, fontSize: t.type.body }}>Add a pregnancy on the Setup tab first.</Text>
        </Card>
      </View>
    );
  }

  const g = gaAt(profile.edd, today());
  const progress = Math.max(0, Math.min(1, g.days / 280));

  return (
    <ScrollView contentContainerStyle={{ padding: t.space.page, paddingBottom: 32 }}>
      <Title sub={`Due ${profile.edd} · ${profile.note}`}>Today</Title>

      <Card>
        <Label>GESTATIONAL AGE</Label>
        <Text style={{ color: t.color.text, fontSize: t.type.display, fontWeight: '800', marginVertical: 2 }}>{g.text}</Text>
        <Text style={{ color: t.color.muted, fontSize: t.type.label }}>
          {g.term === 'post-term' ? `${-g.daysToEdd} days past due` : `${g.daysToEdd} days to due date`}
        </Text>
        <View style={{ height: 8, borderRadius: 4, backgroundColor: t.color.border, marginTop: 12, overflow: 'hidden' }}>
          <View style={{ height: 8, width: `${progress * 100}%`, backgroundColor: t.color.accent }} />
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
          <Text style={{ color: t.color.muted, fontSize: t.type.label }}>0w</Text>
          <Text style={{ color: t.color.muted, fontSize: t.type.label }}>40w</Text>
        </View>
      </Card>

      <Card>
        <Label>TRIMESTER</Label>
        <Text style={{ color: t.color.text, fontSize: t.type.title, fontWeight: '700', marginTop: 4 }}>
          {g.trimester === 'pre-conception' ? 'Before last period' : `Trimester ${g.trimester}`}
        </Text>
        <Label>ACOG CATEGORY</Label>
        <Text style={{ color: t.color.text, fontSize: t.type.body, marginTop: 4 }}>{TERM_LABEL[g.term] || g.term}</Text>
        {g.term === 'late-term' || g.term === 'post-term' ? (
          <Text style={{ color: t.color.warn, fontSize: t.type.label, marginTop: 8, lineHeight: 17 }}>
            Past 41w0d. ACOG uses 41w0d for late-term and 42w0d for post-term — the line moves by a single day, so keep the exact date.
          </Text>
        ) : null}
      </Card>

      <Card>
        <Label>DATING BASIS</Label>
        <Text style={{ color: t.color.text, fontSize: t.type.body, marginTop: 4 }}>{profile.method?.toUpperCase() || '—'} · {profile.note}</Text>
        {profile.corrected ? (
          <Text style={{ color: t.color.muted, fontSize: t.type.label, marginTop: 4 }}>
            Cycle length was corrected, not the default 28-day rule.
          </Text>
        ) : null}
      </Card>
    </ScrollView>
  );
}

// ---------- 屏 3：时间轴 ----------
function TimelineScreen({ profile }) {
  if (!profile) {
    return (
      <View style={{ padding: t.space.page }}>
        <Card>
          <Text style={{ color: t.color.muted, fontSize: t.type.body }}>Add a pregnancy on the Setup tab first.</Text>
        </Card>
      </View>
    );
  }

  const tl = timeline(profile.edd);
  const rows = [
    ['Conception (est.)', tl.conception, '266 days before due date'],
    ['Second trimester', tl.trimester2, '14w0d'],
    ['Viability', tl.viability, '24w0d'],
    ['Third trimester', tl.trimester3, '28w0d'],
    ['Early term', tl.earlyTerm, '37w0d'],
    ['Full term', tl.fullTerm, '39w0d'],
    ['Late term', tl.lateTerm, '41w0d'],
    ['Post term', tl.postTerm, '42w0d'],
  ];

  async function share() {
    const g = gaAt(profile.edd, today());
    try {
      await Share.share({
        message: `Due date ${profile.edd} (${profile.note}). Today ${g.text}, ${TERM_LABEL[g.term] || g.term}. Timeline: 28w ${tl.trimester3} · 37w ${tl.earlyTerm} · 41w ${tl.lateTerm}.`,
      });
    } catch (e) {
      // 用户取消分享，不处理
    }
  }

  return (
    <ScrollView contentContainerStyle={{ padding: t.space.page, paddingBottom: 32 }}>
      <Title sub="Every line below moves if the due date moves by one day">Timeline</Title>

      {rows.map(([name, date, note]) => (
        <Card key={name} style={{ marginBottom: 8 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <Text style={{ color: t.color.text, fontWeight: '600' }}>{name}</Text>
            <Text style={{ color: t.color.text, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{date}</Text>
          </View>
          <Text style={{ color: t.color.muted, fontSize: t.type.label, marginTop: 2 }}>{note}</Text>
        </Card>
      ))}

      <Primary label="Share with my partner" onPress={share} tone={t.color.text} />
      <Text style={{ color: t.color.muted, fontSize: t.type.label, marginTop: 12, lineHeight: 18 }}>
        Reverse window: fertile days {addDaysISO(tl.conception, -5)} to {addDaysISO(tl.conception, 1)} (only useful for a future pregnancy).
      </Text>
    </ScrollView>
  );
}

const TABS = [
  { id: 'setup', label: 'Setup' },
  { id: 'today', label: 'Today' },
  { id: 'timeline', label: 'Timeline' },
];

export default function App() {
  const [profile, setProfile] = React.useState(null);
  const [tab, setTab] = React.useState('setup');
  const [intentNote, setIntentNote] = React.useState('');
  const [loaded, setLoaded] = React.useState(false);

  // 档案落盘：重启后预产期与小组件还在
  React.useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.profile && parsed.profile.edd) setProfile(parsed.profile);
        }
      } catch (e) {
        // 本地档案读不出来就按空白档案走
      }
      setLoaded(true);
    })();
  }, []);

  // 首次打开没有档案时放一份示例档案：Today 与 Timeline 两屏打开就有内容，用户可随时覆盖
  React.useEffect(() => {
    if (!loaded || profile) return;
    try {
      const demo = dueFromLMP('2026-09-01', 28);
      setProfile({ ...demo, note: 'Sample · LMP 2026-09-01, 28-day cycle' });
    } catch (e) {
      // 示例档案算不出来就走空白档案
    }
  }, [loaded, profile]);

  React.useEffect(() => {
    if (!loaded) return;
    AsyncStorage.setItem(STORE_KEY, JSON.stringify({ profile })).catch(() => {});
    syncSpotlight({ profile });
  }, [profile, loaded]);

  // Siri / 快捷指令带进来的参数：算一次 due date 直接进档案，只消费一次
  React.useEffect(() => {
    if (!loaded) return;
    const pending = takePending();
    if (!pending || !pending.params) return;
    const p = pending.params;
    try {
      if (pending.intent === 'DueDateIntent') {
        const r = dueFromLMP(String(p.lmp || '').trim(), Number(p.cycleLength) || 28);
        setProfile(r);
        setIntentNote('来自快捷指令（LMP）');
      } else if (pending.intent === 'IvfDueIntent') {
        const r = dueFromIVF(String(p.transferDate || '').trim(), Number(p.embryoDay) || 5);
        setProfile(r);
        setIntentNote('来自快捷指令（IVF）');
      } else if (pending.intent === 'GestationalAgeIntent' ) {
        const edd = String(p.dueDate || '').trim();
        const g = gaAt(edd, String(p.onDate || today()).trim());
        setProfile({ edd, note: `按给定预产期 · ${g.text}`, method: 'duedate' });
        setIntentNote('来自快捷指令（预产期）');
      }
      setTab('today');
    } catch (e) {
      setIntentNote('');
    }
  }, [loaded]);

  // 最新预产期与今天孕周写进小组件（防抖 800ms）
  React.useEffect(() => {
    if (!profile) return undefined;
    let g = null;
    try {
      g = gaAt(profile.edd, today());
    } catch (e) {
      g = null;
    }
    const payload = {
      title: g ? g.text : 'Due date',
      value: profile.edd,
      caption: g ? (g.daysToEdd > 0 ? `${g.daysToEdd}d to go` : `${-g.daysToEdd}d past due`) : '',
    };
    const timer = setTimeout(() => publishResult(payload), 800);
    return () => clearTimeout(timer);
  }, [profile ? profile.edd : '']);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.color.bg }}>
      <StatusBar style="dark" />

      <View style={{ paddingHorizontal: t.space.page, paddingTop: 10, paddingBottom: 8 }}>
        <Text style={{ color: t.color.text, fontSize: t.type.title, fontWeight: '800' }}>{manifest.displayName}</Text>
        <Text style={{ color: t.color.muted, fontSize: t.type.label, marginTop: 2 }}>
          {profile ? `Due ${profile.edd}` : 'no pregnancy saved'}
          {intentNote ? ` · ${intentNote}` : ''}
        </Text>
      </View>

      <View style={{ flex: 1 }}>
        {tab === 'setup' ? <SetupScreen profile={profile} onSave={(p) => setProfile(p)} /> : null}
        {tab === 'today' ? <TodayScreen profile={profile} /> : null}
        {tab === 'timeline' ? <TimelineScreen profile={profile} /> : null}
      </View>

      <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: t.color.border, backgroundColor: t.color.surface }}>
        {TABS.map((x) => (
          <Pressable key={x.id} onPress={() => setTab(x.id)} style={{ flex: 1, paddingVertical: 13, alignItems: 'center' }}>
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
