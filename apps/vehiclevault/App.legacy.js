import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, FlatList, Alert, SafeAreaView } from 'react-native';
import { colors, statusLabel, statusColor } from './src/theme';
import { computeDue, vehicleStatus, formatRemaining } from './src/due.js';
import {
  listVehicles, createVehicle, listItems, listLogs, addLog, updateOdometer, getDb,
} from './src/db';

const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function Btn({ title, onPress, kind = 'primary' }) {
  return (
    <Pressable onPress={onPress} style={[s.btn, kind === 'ghost' && s.btnGhost]}>
      <Text style={[s.btnText, kind === 'ghost' && s.btnGhostText]}>{title}</Text>
    </Pressable>
  );
}

function Field({ label, value, onChange, placeholder, keyboard }) {
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput
        style={s.input}
        value={String(value ?? '')}
        onChangeText={onChange}
        placeholder={placeholder}
        keyboardType={keyboard || 'default'}
        autoCapitalize="none"
      />
    </View>
  );
}

// ---------- 屏 1：车库 ----------
function Garage({ onOpen, onNew }) {
  const [rows, setRows] = useState([]);
  const load = async () => {
    const vs = await listVehicles();
    const withStatus = [];
    for (const v of vs) {
      const items = await listItems(v.id);
      const due = items.map((i) => computeDue(
        { lastMiles: i.last_miles, lastDate: i.last_date, intervalMiles: i.interval_miles, intervalMonths: i.interval_months },
        { odometer: v.odometer, today: todayStr() }
      ));
      withStatus.push({ v, worst: vehicleStatus(due), next: due.find((d) => d.status !== 'ok') });
    }
    setRows(withStatus);
  };
  useEffect(() => { load(); }, []);
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        {rows.length === 0 && <Text style={s.empty}>还没有车辆。点右上角「＋」添加第一辆。</Text>}
        {rows.map(({ v, worst, next }) => (
          <Pressable key={v.id} style={s.card} onPress={() => onOpen(v.id)}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={s.cardTitle}>{v.nickname}</Text>
              <Text style={{ color: statusColor[worst], fontWeight: '700' }}>{statusLabel[worst]}</Text>
            </View>
            <Text style={s.cardSub}>{[v.year, v.make, v.model].filter(Boolean).join(' ')} · {v.odometer} mi</Text>
            {next && <Text style={s.cardNote}>下一项：{next.reason === 'never_serviced' ? '尚未保养过' : formatRemaining(next.milesLeft, next.nextDueDate ? next.daysLeft : null)}</Text>}
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

// ---------- 屏 2：车辆详情 ----------
function Detail({ vehicleId, onBack, onRecord }) {
  const [v, setV] = useState(null);
  const [items, setItems] = useState([]);
  const [logs, setLogs] = useState([]);

  const load = async () => {
    const d = await getDb();
    const row = await d.getFirstAsync('SELECT * FROM vehicles WHERE id = ?', [vehicleId]);
    setV(row);
    setItems(await listItems(vehicleId));
    setLogs(await listLogs(vehicleId));
  };
  useEffect(() => { load(); }, [vehicleId]);

  const computed = useMemo(() => items.map((i) => ({
    item: i,
    due: computeDue(
      { lastMiles: i.last_miles, lastDate: i.last_date, intervalMiles: i.interval_miles, intervalMonths: i.interval_months },
      { odometer: v?.odometer ?? 0, today: todayStr() }
    ),
  })), [items, v]);

  if (!v) return <View style={s.center}><Text>读取中…</Text></View>;

  return (
    <ScrollView contentContainerStyle={{ padding: 16 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Btn title="‹ 车库" kind="ghost" onPress={onBack} />
        <Btn title="记一笔" onPress={() => onRecord(vehicleId)} />
      </View>
      <Text style={[s.cardTitle, { marginTop: 8 }]}>{v.nickname}</Text>
      <Text style={s.cardSub}>{v.odometer} mi · 更新于 {v.odometer_updated_at || '—'}</Text>

      <Text style={s.sectionTitle}>保养项</Text>
      {computed.map(({ item, due }) => (
        <View key={item.id} style={s.row}>
          <View style={{ flex: 1 }}>
            <Text style={s.rowTitle}>{item.name}</Text>
            <Text style={s.rowSub}>
              每 {item.interval_miles} mi / {item.interval_months} 月
              {item.last_date ? ` · 上次 ${item.last_date} @ ${item.last_miles} mi` : ' · 尚未保养'}
            </Text>
          </View>
          <Text style={{ color: statusColor[due.status], fontWeight: '700' }}>
            {statusLabel[due.status]}
          </Text>
        </View>
      ))}

      <Text style={s.sectionTitle}>记录</Text>
      {logs.length === 0 && <Text style={s.empty}>还没有记录。</Text>}
      {logs.map((l) => (
        <View key={l.id} style={s.row}>
          <View style={{ flex: 1 }}>
            <Text style={s.rowTitle}>{l.type}{l.vendor ? ' · ' + l.vendor : ''}</Text>
            <Text style={s.rowSub}>{l.date} · {l.odometer} mi{l.cost != null ? ` · $${l.cost}` : ''}</Text>
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

// ---------- 屏 3：记录 ----------
function RecordScreen({ vehicleId, onDone }) {
  const [type, setType] = useState('service');
  const [date, setDate] = useState(todayStr());
  const [odometer, setOdometer] = useState('');
  const [cost, setCost] = useState('');
  const [vendor, setVendor] = useState('');
  const [itemId, setItemId] = useState(null);
  const [items, setItems] = useState([]);

  useEffect(() => { listItems(vehicleId).then(setItems); }, [vehicleId]);

  const save = async () => {
    if (!odometer.trim()) return Alert.alert('还差一项', '请填写当前里程。');
    await addLog(vehicleId, {
      type, date, odometer: Number(odometer), cost: cost ? Number(cost) : null,
      vendor, itemId, notes: null, photoUris: [],
    });
    if (itemId) await updateOdometer(vehicleId, Number(odometer), date);
    onDone();
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16 }}>
      <Text style={s.sectionTitle}>类型</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 }}>
        {[['service', '保养'], ['fuel', '加油'], ['repair', '维修'], ['other', '其他']].map(([k, label]) => (
          <Pressable key={k} onPress={() => setType(k)} style={[s.chip, type === k && s.chipOn]}>
            <Text style={[s.chipText, type === k && { color: '#fff' }]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      {type === 'service' && (
        <>
          <Text style={s.sectionTitle}>对应保养项（可不选）</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {items.map((i) => (
              <Pressable key={i.id} onPress={() => setItemId(itemId === i.id ? null : i.id)} style={[s.chip, itemId === i.id && s.chipOn]}>
                <Text style={[s.chipText, itemId === i.id && { color: '#fff' }]}>{i.name}</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}

      <Field label="日期" value={date} onChange={setDate} placeholder="2026-11-19" />
      <Field label="里程 (mi)" value={odometer} onChange={setOdometer} keyboard="numeric" placeholder="12340" />
      <Field label="金额 (USD，可空)" value={cost} onChange={setCost} keyboard="decimal-pad" placeholder="89.50" />
      <Field label="店家/地点" value={vendor} onChange={setVendor} placeholder="Jiffy Lube" />

      <Btn title="保存" onPress={save} />
      <Btn title="取消" kind="ghost" onPress={onDone} />
    </ScrollView>
  );
}

// ---------- 屏 4：设置 ----------
function Settings({ onBack }) {
  const [units, setUnits] = useState('mi');
  return (
    <ScrollView contentContainerStyle={{ padding: 16 }}>
      <Btn title="‹ 返回" kind="ghost" onPress={onBack} />
      <Text style={s.sectionTitle}>单位</Text>
      <View style={{ flexDirection: 'row' }}>
        {['mi', 'km'].map((u) => (
          <Pressable key={u} onPress={() => setUnits(u)} style={[s.chip, units === u && s.chipOn]}>
            <Text style={[s.chipText, units === u && { color: '#fff' }]}>{u === 'mi' ? '英里' : '公里'}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={s.sectionTitle}>AI 智能识别（可选）</Text>
      <Text style={s.empty}>填自己的 API key 后可拍照识别仪表盘与收据。key 存在系统钥匙串，不填也完全可用。</Text>
      <Text style={s.sectionTitle}>数据</Text>
      <Text style={s.empty}>所有数据只存在这台手机上。导出功能在 D3 接入。</Text>
    </ScrollView>
  );
}

// ---------- 新建车辆 ----------
function NewVehicle({ onDone }) {
  const [nickname, setNickname] = useState('我的车');
  const [make, setMake] = useState('');
  const [model, setModel] = useState('');
  const [year, setYear] = useState('');
  const [odometer, setOdometer] = useState('');
  return (
    <ScrollView contentContainerStyle={{ padding: 16 }}>
      <Field label="昵称" value={nickname} onChange={setNickname} />
      <Field label="品牌" value={make} onChange={setMake} placeholder="Toyota" />
      <Field label="车型" value={model} onChange={setModel} placeholder="Camry" />
      <Field label="年份" value={year} onChange={setYear} keyboard="numeric" placeholder="2019" />
      <Field label="当前里程 (mi)" value={odometer} onChange={setOdometer} keyboard="numeric" placeholder="48000" />
      <Btn title="创建" onPress={async () => {
        if (!odometer) return Alert.alert('还差一项', '请填写当前里程。');
        await createVehicle({ nickname, make, model, year: year ? Number(year) : null, odometer: Number(odometer), date: todayStr() });
        onDone();
      }} />
    </ScrollView>
  );
}

// ---------- 路由 ----------
export default function App() {
  const [route, setRoute] = useState({ name: 'garage' });
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={s.header}>
        <Text style={s.brand}>VehicleVault</Text>
        {route.name === 'garage' && <Btn title="＋ 添加" onPress={() => setRoute({ name: 'new' })} />}
        {route.name !== 'garage' && route.name !== 'settings' && <Btn title="设置" kind="ghost" onPress={() => setRoute({ name: 'settings', back: route })} />}
      </View>
      {route.name === 'garage' && <Garage onOpen={(id) => setRoute({ name: 'detail', id })} onNew={() => setRoute({ name: 'new' })} />}
      {route.name === 'new' && <NewVehicle onDone={() => setRoute({ name: 'garage' })} />}
      {route.name === 'detail' && (
        <Detail
          vehicleId={route.id}
          onBack={() => setRoute({ name: 'garage' })}
          onRecord={(id) => setRoute({ name: 'record', id })}
        />
      )}
      {route.name === 'record' && <RecordScreen vehicleId={route.id} onDone={() => setRoute({ name: 'detail', id: route.id })} />}
      {route.name === 'settings' && <Settings onBack={() => setRoute(route.back || { name: 'garage' })} />}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10 },
  brand: { fontSize: 18, fontWeight: '800', color: colors.primary },
  card: { backgroundColor: colors.surface, borderRadius: 14, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: colors.line },
  cardTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  cardSub: { color: colors.muted, marginTop: 4, fontSize: 13 },
  cardNote: { marginTop: 8, color: colors.accent, fontSize: 13 },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: colors.muted, marginTop: 18, marginBottom: 8, textTransform: 'uppercase' },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: 12, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: colors.line },
  rowTitle: { fontSize: 15, fontWeight: '600', color: colors.text },
  rowSub: { fontSize: 12, color: colors.muted, marginTop: 2 },
  empty: { color: colors.muted, fontSize: 13, lineHeight: 20 },
  label: { fontSize: 12, color: colors.muted, marginBottom: 4 },
  input: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
  btn: { backgroundColor: colors.primary, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10, alignItems: 'center', marginTop: 8 },
  btnGhost: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.line },
  btnText: { color: '#fff', fontWeight: '700' },
  btnGhostText: { color: colors.primary },
  chip: { borderWidth: 1, borderColor: colors.line, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7, marginRight: 8, marginBottom: 8, backgroundColor: colors.surface },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 13, color: colors.text },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});

