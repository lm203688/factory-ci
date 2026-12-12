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
import V from './src/vax.js';
import { publishResult, takePending } from './src/aios.js';
import { getTokens } from './src/shell/tokens.js';
import { syncSpotlight } from './src/spotlight';

const T = getTokens('ledger');
const STORE_KEY = 'vaxplan:v1';
const TODAY = V.toISO(new Date().setUTCHours(0, 0, 0, 0));

const VACCINE_CHOICES = [
  { key: 'dogCore', label: 'Dog DAP' },
  { key: 'catCore', label: 'Cat FVRCP' },
  { key: 'felv', label: 'Cat FeLV' },
  { key: 'rabies', label: 'Rabies' },
];

function emptyPet() {
  return {
    id: String(Date.now()),
    name: '',
    species: 'dog',
    birthDate: '',
    vaccines: {},
    dewormLast: '',
    dewormKind: 'quarterly',
  };
}

function stateColor(state) {
  if (state === 'overdue') return T.color.danger;
  if (state === 'due') return T.color.warn;
  return T.color.ok;
}

function stateLabel(item) {
  if (item.state === 'overdue') return `${item.days} d overdue`;
  if (item.state === 'due') return `due in ${item.days} d`;
  return `in ${item.days} d`;
}

export default function App() {
  const [tab, setTab] = useState('pets');
  const [pets, setPets] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [draft, setDraft] = useState(emptyPet());
  const [vaxCode, setVaxCode] = useState('dogCore');
  const [vaxDate, setVaxDate] = useState(TODAY);
  const [dewormDate, setDewwormDate] = useState(TODAY);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          setPets(parsed.pets || []);
          setActiveId(parsed.activeId || (parsed.pets && parsed.pets[0] ? parsed.pets[0].id : null));
        }
      } catch (e) {
        setError('Could not read the saved file. Starting with a blank record.');
      }
      setLoaded(true);
    })();
  }, []);

  // 首次打开没有宠物档案时放一只示例犬：疫苗表与到期提醒打开就有内容
  useEffect(() => {
    if (!loaded || pets.length) return;
    const demo = {
      id: 'demo-biscuit',
      name: 'Biscuit',
      species: 'dog',
      birthDate: '2022-04-12',
      vaccines: {
        dogCore: { lastDate: '2025-11-20', years: 3 },
        rabies: { lastDate: '2026-02-14', years: 3 },
        bordetella: { lastDate: '2026-05-09', years: 1 },
      },
      dewormLast: '2026-10-05',
      dewormKind: 'quarterly',
    };
    setPets([demo]);
    setActiveId(demo.id);
  }, [loaded, pets.length]);

  useEffect(() => {
    if (!loaded) return;
    AsyncStorage.setItem(STORE_KEY, JSON.stringify({ pets, activeId })).catch(() => {});
    syncSpotlight({ pets });
  }, [pets, activeId, loaded]);

  const active = pets.find((p) => p.id === activeId) || null;

  const plan = useMemo(() => {
    if (!active) return [];
    try {
      return V.timeline(active, TODAY);
    } catch (e) {
      return [];
    }
  }, [active]);

  const coreRule = active && active.species === 'cat' ? V.RULES.catCore : V.RULES.dogCore;

  const series = useMemo(() => {
    if (!active || !active.birthDate) return [];
    try {
      return V.primarySeries(active.birthDate, coreRule);
    } catch (e) {
      return [];
    }
  }, [active, coreRule]);

  // 参数来自 Siri / Shortcuts，只消费一次
  useEffect(() => {
    if (!loaded) return;
    const pending = takePending();
    if (!pending || !pending.params) return;
    const p = pending.params;
    const target = p.petName ? pets.find((x) => x.name.toLowerCase() === String(p.petName).toLowerCase()) : null;
    if (pending.intent === 'NextVaccineIntent' || pending.intent === 'DueListIntent') {
      if (target) setActiveId(target.id);
      setTab('plan');
    }
    if (pending.intent === 'LogVaccineIntent') {
      if (target) setActiveId(target.id);
      if (p.vaccineCode && VACCINE_CHOICES.some((c) => c.key === p.vaccineCode)) setVaxCode(p.vaccineCode);
      if (p.date) setVaxDate(String(p.date));
      setTab('record');
    }
  }, [loaded, pets]);

  // 最近一条到期项写进小组件（防抖 800ms）
  useEffect(() => {
    const next = plan.length ? plan[0] : null;
    if (!next || !active) return undefined;
    const payload = {
      title: active.name,
      value: next.due,
      caption: `${next.label} · ${next.state === 'overdue' ? `${next.days}d late` : `in ${next.days}d`}`,
    };
    const timer = setTimeout(() => publishResult(payload), 800);
    return () => clearTimeout(timer);
  }, [active ? active.name : '', plan.length ? plan[0].due : '', plan.length ? plan[0].days : 0]);

  function saveDraft() {
    const name = draft.name.trim();
    if (!name) {
      setError('Give the pet a name first.');
      return;
    }
    try {
      V.parseISO(draft.birthDate);
    } catch (e) {
      setError('Birth date must look like 2026-03-14.');
      return;
    }
    const pet = { ...draft, name };
    setPets((prev) => [...prev, pet]);
    setActiveId(pet.id);
    setDraft(emptyPet());
    setError('');
    setTab('record');
  }

  function updateActive(patch) {
    if (!active) return;
    setPets((prev) => prev.map((p) => (p.id === active.id ? { ...p, ...patch } : p)));
  }

  function logVaccine() {
    if (!active) return;
    try {
      V.parseISO(vaxDate);
    } catch (e) {
      setError('Vaccination date must look like 2026-03-14.');
      return;
    }
    updateActive({ vaccines: { ...active.vaccines, [vaxCode]: { lastDate: vaxDate, years: 1 } } });
    setError('');
  }

  function logDeworm() {
    if (!active) return;
    try {
      V.parseISO(dewormDate);
    } catch (e) {
      setError('Deworming date must look like 2026-03-14.');
      return;
    }
    updateActive({ dewormLast: dewormDate });
    setError('');
  }

  const tabs = [
    { key: 'pets', label: 'Pets' },
    { key: 'record', label: 'Log' },
    { key: 'plan', label: 'Due' },
  ];

  return (
    <SafeAreaView style={styles.page}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.header}>
        <Text style={styles.display}>VaxPlan</Text>
        <Text style={styles.sub}>Pet vaccine due dates · local only</Text>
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

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <ScrollView contentContainerStyle={styles.body}>
        {tab === 'pets' ? (
          <View>
            {pets.map((p) => (
              <TouchableOpacity
                key={p.id}
                onPress={() => setActiveId(p.id)}
                style={[styles.card, p.id === activeId ? styles.cardOn : null]}
              >
                <Text style={styles.cardTitle}>{p.name}</Text>
                <Text style={styles.muted}>
                  {p.species === 'cat' ? 'Cat' : 'Dog'} · born {p.birthDate}
                </Text>
              </TouchableOpacity>
            ))}
            {pets.length === 0 ? <Text style={styles.muted}>No pets yet. Add one to start.</Text> : null}

            <Text style={styles.section}>Add a pet</Text>
            <TextInput
              style={styles.input}
              placeholder="Name"
              value={draft.name}
              onChangeText={(v) => setDraft({ ...draft, name: v })}
            />
            <View style={styles.row}>
              {[
                { k: 'dog', l: 'Dog' },
                { k: 'cat', l: 'Cat' },
              ].map((s) => (
                <TouchableOpacity
                  key={s.k}
                  onPress={() => setDraft({ ...draft, species: s.k })}
                  style={[styles.chip, draft.species === s.k ? styles.chipOn : null]}
                >
                  <Text style={[styles.chipText, draft.species === s.k ? styles.chipTextOn : null]}>{s.l}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput
              style={styles.input}
              placeholder="Birth date YYYY-MM-DD"
              value={draft.birthDate}
              onChangeText={(v) => setDraft({ ...draft, birthDate: v })}
            />
            <TouchableOpacity style={styles.primary} onPress={saveDraft}>
              <Text style={styles.primaryText}>Save</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {tab === 'record' ? (
          <View>
            {!active ? (
              <Text style={styles.muted}>Add a pet on the Pets tab, then log what was given.</Text>
            ) : (
              <View>
                <Text style={styles.section}>{active.name} · vaccine history</Text>
                {VACCINE_CHOICES.map((c) => {
                  const rec = active.vaccines && active.vaccines[c.key];
                  return (
                    <View key={c.key} style={styles.card}>
                      <View style={styles.cardHead}>
                        <Text style={styles.cardTitle}>{c.label}</Text>
                        <Text style={styles.muted}>{rec ? rec.lastDate : 'Not logged'}</Text>
                      </View>
                    </View>
                  );
                })}

                <Text style={styles.section}>Log a dose</Text>
                <View style={styles.row}>
                  {VACCINE_CHOICES.map((c) => (
                    <TouchableOpacity
                      key={c.key}
                      onPress={() => setVaxCode(c.key)}
                      style={[styles.chip, vaxCode === c.key ? styles.chipOn : null]}
                    >
                      <Text style={[styles.chipText, vaxCode === c.key ? styles.chipTextOn : null]}>{c.label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <TextInput
                  style={styles.input}
                  placeholder="Vaccination date YYYY-MM-DD"
                  value={vaxDate}
                  onChangeText={setVaxDate}
                />
                <TouchableOpacity style={styles.primary} onPress={logVaccine}>
                  <Text style={styles.primaryText}>Log this dose</Text>
                </TouchableOpacity>

                <Text style={styles.section}>Deworming</Text>
                <View style={styles.row}>
                  {[
                    { k: 'monthly', l: 'Heartworm, monthly' },
                    { k: 'quarterly', l: 'Routine, quarterly' },
                  ].map((d) => (
                    <TouchableOpacity
                      key={d.k}
                      onPress={() => updateActive({ dewormKind: d.k })}
                      style={[styles.chip, active.dewormKind === d.k ? styles.chipOn : null]}
                    >
                      <Text style={[styles.chipText, active.dewormKind === d.k ? styles.chipTextOn : null]}>
                        {d.l}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <TextInput
                  style={styles.input}
                  placeholder="Last deworming YYYY-MM-DD"
                  value={dewormDate}
                  onChangeText={setDewwormDate}
                />
                <TouchableOpacity style={styles.secondary} onPress={logDeworm}>
                  <Text style={styles.secondaryText}>Log deworming</Text>
                </TouchableOpacity>

                {series.length ? (
                  <View>
                    <Text style={styles.section}>Puppy / kitten core series ({coreRule.code})</Text>
                    {series.map((d, i) => (
                      <View key={d} style={styles.line}>
                        <Text style={styles.mono}>Dose {i + 1}</Text>
                        <Text style={styles.mono}>{d}</Text>
                      </View>
                    ))}
                    <Text style={styles.muted}>{coreRule.citation}</Text>
                  </View>
                ) : null}
              </View>
            )}
          </View>
        ) : null}

        {tab === 'plan' ? (
          <View>
            {!active ? (
              <Text style={styles.muted}>No pet record yet.</Text>
            ) : plan.length === 0 ? (
              <Text style={styles.muted}>Log a vaccine or deworming and the next due date lands here.</Text>
            ) : (
              plan.map((it) => (
                <View key={it.key} style={styles.card}>
                  <View style={styles.cardHead}>
                    <Text style={styles.cardTitle}>{it.label}</Text>
                    <Text style={[styles.badge, { color: stateColor(it.state) }]}>{stateLabel(it)}</Text>
                  </View>
                  <Text style={styles.muted}>Due {it.due}</Text>
                  <Text style={styles.cite}>{it.citation}</Text>
                </View>
              ))
            )}
            <Text style={styles.disclaimer}>
              A reminder tool, not an immunisation certificate and not veterinary advice. Rabies intervals follow
              local statute; before boarding, travel or export, the certificate signed by your vet is what counts.
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: T.color.bg },
  header: { paddingHorizontal: T.space.page, paddingTop: 8, paddingBottom: 4 },
  display: { fontSize: T.type.display, fontWeight: '700', color: T.color.text },
  sub: { fontSize: T.type.label, color: T.color.muted, marginTop: 2 },
  tabBar: { flexDirection: 'row', paddingHorizontal: T.space.page, gap: 8, marginTop: 8 },
  tab: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: T.radius.chip,
    borderWidth: 1,
    borderColor: T.color.border,
  },
  tabOn: { backgroundColor: T.color.accent, borderColor: T.color.accent },
  tabText: { color: T.color.muted, fontSize: T.type.body },
  tabTextOn: { color: '#FFFFFF', fontWeight: '600' },
  body: { padding: T.space.page, paddingBottom: 48, gap: T.space.gap },
  section: { fontSize: T.type.title, fontWeight: '600', color: T.color.text, marginTop: 12, marginBottom: 8 },
  card: {
    backgroundColor: T.color.surface,
    borderColor: T.color.border,
    borderWidth: 1,
    borderRadius: T.radius.card,
    padding: T.space.row,
    gap: 4,
  },
  cardOn: { borderColor: T.color.accent },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { fontSize: T.type.body + 2, fontWeight: '600', color: T.color.text },
  muted: { fontSize: T.type.label + 1, color: T.color.muted },
  cite: { fontSize: T.type.label, color: T.color.muted, fontStyle: 'italic' },
  badge: { fontSize: T.type.label + 1, fontWeight: '600' },
  mono: { fontSize: T.type.body, color: T.color.text, fontFamily: T.type.mono },
  line: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  chip: {
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: T.radius.chip,
    borderWidth: 1,
    borderColor: T.color.border,
    backgroundColor: T.color.surface,
  },
  chipOn: { backgroundColor: T.color.text, borderColor: T.color.text },
  chipText: { fontSize: T.type.label + 1, color: T.color.text },
  chipTextOn: { color: '#FFFFFF', fontWeight: '600' },
  input: {
    backgroundColor: T.color.surface,
    borderColor: T.color.border,
    borderWidth: 1,
    borderRadius: T.radius.button,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: T.type.body,
    color: T.color.text,
    marginBottom: 10,
  },
  primary: {
    backgroundColor: T.color.accent,
    borderRadius: T.radius.button,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryText: { color: '#FFFFFF', fontSize: T.type.body, fontWeight: '700' },
  secondary: {
    borderColor: T.color.accent,
    borderWidth: 1,
    borderRadius: T.radius.button,
    paddingVertical: 12,
    alignItems: 'center',
  },
  secondaryText: { color: T.color.accent, fontSize: T.type.body, fontWeight: '600' },
  error: { color: T.color.danger, paddingHorizontal: T.space.page, paddingTop: 6 },
  disclaimer: { fontSize: T.type.label, color: T.color.muted, lineHeight: 18, marginTop: 16 },
});
