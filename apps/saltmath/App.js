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
import S from './src/saltmath.js';
import { publishResult, takePending } from './src/aios.js';
import { getTokens } from './src/shell/tokens.js';
import { syncSpotlight } from './src/spotlight';

const T = getTokens('dense');
const STORE_KEY = 'saltmath:v1';

const ALK_PRODUCTS = [
  { key: 'nahco3', label: 'Baking soda', sub: 'NaHCO3' },
  { key: 'na2co3', label: 'Soda ash', sub: 'Na2CO3' },
  { key: 'naoh', label: 'Lye', sub: 'NaOH' },
];

function Field({ label, value, onChange, suffix }) {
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
    </View>
  );
}

function Result({ big, unit, hint }) {
  return (
    <View style={styles.result}>
      <Text style={styles.bigNumber}>
        {big}
        <Text style={styles.bigUnit}> {unit}</Text>
      </Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

export default function App() {
  const [tab, setTab] = useState('alk');
  const [volume, setVolume] = useState('200');
  const [alkNow, setAlkNow] = useState('6.5');
  const [alkTarget, setAlkTarget] = useState('8');
  const [product, setProduct] = useState('nahco3');

  const [nitrateNow, setNitrateNow] = useState('30');
  const [nitrateTarget, setNitrateTarget] = useState('10');
  const [nitrateNew, setNitrateNew] = useState('0');

  const [pptNow, setPptNow] = useState('36');
  const [pptTarget, setPptTarget] = useState('35');

  const [mixLiters, setMixLiters] = useState('20');
  const [mixPpt, setMixPpt] = useState('35');
  const [mixBase, setMixBase] = useState('35.7');

  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORE_KEY);
        if (raw) {
          const p = JSON.parse(raw);
          if (p.volume) setVolume(p.volume);
          if (p.mixBase) setMixBase(p.mixBase);
        }
      } catch (e) {
        // 读不到就用默认值，不阻塞计算
      }
      setLoaded(true);
    })();
  }, []);

  useEffect(() => {
    if (!loaded) return;
    AsyncStorage.setItem(STORE_KEY, JSON.stringify({ volume, mixBase })).catch(() => {});
    syncSpotlight({ volume, mixBase });
  }, [volume, mixBase, loaded]);

  const vol = Number(volume);
  const alkDelta = Number(alkTarget) - Number(alkNow);

  let alkOut = null;
  let alkErr = '';
  if (Number.isFinite(vol) && vol > 0) {
    try {
      const grams = S.alkDoseGrams(vol, alkDelta, product);
      const split = S.doseSplit(grams, 5);
      alkOut = { grams, split };
    } catch (e) {
      alkErr = e.message;
    }
  }

  let waterOut = null;
  let waterErr = '';
  if (Number.isFinite(vol) && vol > 0) {
    try {
      const pct = S.waterChangePercentToReach(Number(nitrateNow), Number(nitrateTarget), Number(nitrateNew));
      waterOut = { pct, liters: S.round((vol * pct) / 100, 1) };
    } catch (e) {
      waterErr = e.message;
    }
  }

  let saltOut = null;
  let saltErr = '';
  if (Number.isFinite(vol) && vol > 0) {
    try {
      if (Number(pptNow) > Number(pptTarget)) {
        saltOut = { mode: 'drain', liters: S.salinityDrainLiters(Number(pptNow), Number(pptTarget), vol) };
      } else if (Number(pptNow) < Number(pptTarget)) {
        saltOut = { mode: 'add', grams: S.salinitySaltGrams(Number(pptNow), Number(pptTarget), vol) };
      } else {
        saltOut = { mode: 'none' };
      }
    } catch (e) {
      saltErr = e.message;
    }
  }

  let mixOut = null;
  let mixErr = '';
  try {
    mixOut = S.mixSaltGrams(Number(mixLiters), Number(mixPpt), Number(mixBase));
  } catch (e) {
    mixErr = e.message;
  }

  // Siri / 快捷指令带进来的参数：只消费一次
  useEffect(() => {
    const pending = takePending();
    if (!pending || !pending.params) return;
    const p = pending.params;
    if (pending.intent === 'AlkDoseIntent') {
      if (p.tankLiters) setVolume(String(p.tankLiters));
      if (p.currentDkh) setAlkNow(String(p.currentDkh));
      if (p.targetDkh) setAlkTarget(String(p.targetDkh));
      setTab('alk');
    }
    if (pending.intent === 'WaterChangeIntent') {
      if (p.tankLiters) setVolume(String(p.tankLiters));
      if (p.nitrateNow) setNitrateNow(String(p.nitrateNow));
      if (p.nitrateTarget) setNitrateTarget(String(p.nitrateTarget));
      setTab('water');
    }
    if (pending.intent === 'SalinityFixIntent') {
      if (p.tankLiters) setVolume(String(p.tankLiters));
      if (p.currentPpt) setPptNow(String(p.currentPpt));
      if (p.targetPpt) setPptTarget(String(p.targetPpt));
      setTab('water');
    }
  }, []);

  // 当前屏主结果写进小组件（防抖 800ms）
  useEffect(() => {
    let payload = null;
    if (tab === 'alk' && alkOut) {
      payload = {
        title: 'Alk dose',
        value: `${alkOut.grams.toFixed(1)} g`,
        caption: `${product.toUpperCase()} for ${vol} L, ${alkOut.split.doses}x`,
      };
    } else if (tab === 'water' && waterOut) {
      payload = {
        title: 'Water change',
        value: `${waterOut.pct.toFixed(1)}%`,
        caption: `${waterOut.liters} L of ${vol} L`,
      };
    } else if (tab === 'mix' && mixOut !== null) {
      payload = { title: 'New salt water', value: `${mixOut} g`, caption: `${mixLiters} L at ${mixPpt} ppt` };
    }
    if (!payload) return undefined;
    const timer = setTimeout(() => publishResult(payload), 800);
    return () => clearTimeout(timer);
  }, [
    tab,
    alkOut ? alkOut.grams : 0,
    waterOut ? waterOut.pct : 0,
    mixOut,
    vol,
    product,
    mixLiters,
    mixPpt,
  ]);

  const tabs = [
    { key: 'alk', label: 'Alkalinity' },
    { key: 'water', label: 'Water' },
    { key: 'mix', label: 'Mix' },
  ];

  return (
    <SafeAreaView style={styles.page}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <Text style={styles.title}>SaltMath</Text>
        <Text style={styles.sub}>Reef dosing math · no account, no limits</Text>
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

      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          <Field label="Tank volume" value={volume} suffix="L" onChange={setVolume} />
        </View>

        {tab === 'alk' ? (
          <View>
            <View style={styles.card}>
              <Field label="Current dKH" value={alkNow} onChange={setAlkNow} />
              <Field label="Target dKH" value={alkTarget} onChange={setAlkTarget} />
              <Text style={styles.label}>Product</Text>
              <View style={styles.row}>
                {ALK_PRODUCTS.map((p) => (
                  <TouchableOpacity
                    key={p.key}
                    onPress={() => setProduct(p.key)}
                    style={[styles.chip, product === p.key ? styles.chipOn : null]}
                  >
                    <Text style={[styles.chipText, product === p.key ? styles.chipTextOn : null]}>
                      {p.label}
                    </Text>
                    <Text style={[styles.chipSub, product === p.key ? styles.chipSubOn : null]}>{p.sub}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {alkOut ? (
              <View>
                <Result
                  big={alkOut.grams.toFixed(1)}
                  unit="g"
                  hint={
                    alkDelta === 0
                      ? 'Already at target. Nothing to dose.'
                      : `Raise ${S.round(alkDelta, 2)} dKH in ${vol} L. Dose in ${alkOut.split.doses}x of ${alkOut.split.gramsPerDose} g, dissolved in RO water.`
                  }
                />
                <Text style={styles.footnote}>
                  1 dKH = 0.357 meq/L = 17.86 ppm CaCO3. Dissolve fully and add slowly to high-flow area; never pour dry
                  powder into the tank.
                </Text>
              </View>
            ) : (
              <Text style={styles.warn}>{alkErr || 'Enter tank volume to calculate.'}</Text>
            )}
          </View>
        ) : null}

        {tab === 'water' ? (
          <View>
            <View style={styles.card}>
              <Field label="Nitrate / phosphate now" value={nitrateNow} suffix="ppm" onChange={setNitrateNow} />
              <Field label="Target" value={nitrateTarget} suffix="ppm" onChange={setNitrateTarget} />
              <Field label="Replacement water" value={nitrateNew} suffix="ppm" onChange={setNitrateNew} />
            </View>

            {waterOut ? (
              <Result
                big={waterOut.pct.toFixed(1)}
                unit="%"
                hint={`That is ${waterOut.liters} L of ${vol} L. Check temperature and salinity before the change.`}
              />
            ) : (
              <Text style={styles.warn}>{waterErr || 'Enter values to calculate.'}</Text>
            )}

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Salinity fix</Text>
              <Field label="Salinity now" value={pptNow} suffix="ppt" onChange={setPptNow} />
              <Field label="Target salinity" value={pptTarget} suffix="ppt" onChange={setPptTarget} />
            </View>

            {saltOut && saltOut.mode === 'drain' ? (
              <Result big={saltOut.liters.toFixed(1)} unit="L" hint="Drain this much, then top off with RO/DI water. Never dump salt directly to lower salinity." />
            ) : saltOut && saltOut.mode === 'add' ? (
              <Result big={saltOut.grams.toFixed(0)} unit="g" hint="Approximate: 1 g per liter per ppt. Prefer a water change at the right salinity over adding dry salt." />
            ) : saltOut && saltOut.mode === 'none' ? (
              <Text style={styles.ok}>At target salinity.</Text>
            ) : (
              <Text style={styles.warn}>{saltErr || 'Enter salinity to calculate.'}</Text>
            )}
          </View>
        ) : null}

        {tab === 'mix' ? (
          <View>
            <View style={styles.card}>
              <Field label="New water volume" value={mixLiters} suffix="L" onChange={setMixLiters} />
              <Field label="Target salinity" value={mixPpt} suffix="ppt" onChange={setMixPpt} />
              <Field label="Salt mix g/L @ 35 ppt" value={mixBase} suffix="g/L" onChange={setMixBase} />
              <Text style={styles.footnote}>Read this number from your salt bucket label. Default 35.7 g/L matches common reef mixes.</Text>
            </View>

            {mixOut !== null ? (
              <Result
                big={mixOut.toFixed(0)}
                unit="g"
                hint={`For ${mixLiters} L at ${mixPpt} ppt. Mix in cold RO/DI water, aerate 1–2 h, verify with a calibrated refractometer before use.`}
              />
            ) : (
              <Text style={styles.warn}>{mixErr}</Text>
            )}
          </View>
        ) : null}

        <Text style={styles.disclaimer}>
          A dosing calculator, not a prescription. Verify with your own test kit and product label. Values outside
          normal reef ranges should be double-checked before use.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: T.color.bg },
  header: { paddingHorizontal: T.space.page, paddingTop: 8 },
  title: { fontSize: T.type.display, fontWeight: '700', color: T.color.text },
  sub: { fontSize: T.type.label, color: T.color.muted, marginTop: 2 },
  tabBar: { flexDirection: 'row', paddingHorizontal: T.space.page, gap: 8, marginTop: 10 },
  tab: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: T.radius.chip,
    borderWidth: 1,
    borderColor: T.color.border,
  },
  tabOn: { backgroundColor: T.color.accent, borderColor: T.color.accent },
  tabText: { color: T.color.muted, fontSize: T.type.body - 1 },
  tabTextOn: { color: '#0B0F14', fontWeight: '700' },
  body: { padding: T.space.page, paddingBottom: 48, gap: T.space.gap },
  card: {
    backgroundColor: T.color.surface,
    borderColor: T.color.border,
    borderWidth: 1,
    borderRadius: T.radius.card,
    padding: T.space.row,
    gap: 10,
  },
  cardTitle: { fontSize: T.type.title - 2, fontWeight: '600', color: T.color.text },
  field: { gap: 6 },
  label: { fontSize: T.type.label, color: T.color.muted, textTransform: 'uppercase', letterSpacing: 0.6 },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: {
    flex: 1,
    backgroundColor: T.color.bg,
    borderColor: T.color.border,
    borderWidth: 1,
    borderRadius: T.radius.button,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: T.type.body + 2,
    color: T.color.text,
  },
  suffix: { fontSize: T.type.label + 1, color: T.color.muted, width: 40 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: T.radius.chip,
    borderWidth: 1,
    borderColor: T.color.border,
    backgroundColor: T.color.bg,
  },
  chipOn: { backgroundColor: T.color.accent, borderColor: T.color.accent },
  chipText: { fontSize: T.type.label + 1, color: T.color.text },
  chipTextOn: { color: '#0B0F14', fontWeight: '700' },
  chipSub: { fontSize: T.type.label - 1, color: T.color.muted },
  chipSubOn: { color: '#0B0F14' },
  result: {
    backgroundColor: T.color.surface,
    borderColor: T.color.accent,
    borderWidth: 1,
    borderRadius: T.radius.card,
    padding: T.space.row + 4,
    gap: 6,
  },
  bigNumber: { fontSize: 44, fontWeight: '700', color: T.color.text, fontFamily: T.type.mono },
  bigUnit: { fontSize: T.type.title, color: T.color.accent },
  hint: { fontSize: T.type.label + 1, color: T.color.muted, lineHeight: 18 },
  footnote: { fontSize: T.type.label, color: T.color.muted, lineHeight: 17 },
  warn: { color: T.color.warn, fontSize: T.type.label + 1 },
  ok: { color: T.color.ok, fontSize: T.type.body },
  error: { color: T.color.danger, paddingHorizontal: T.space.page },
  disclaimer: { fontSize: T.type.label, color: T.color.muted, lineHeight: 18, marginTop: 12 },
});
