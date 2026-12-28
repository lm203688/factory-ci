import React, { useEffect, useMemo, useState } from 'react';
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
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as K from './src/kerfsheet.js';
import { getTokens } from './src/shell/tokens.js';
import { publishResult, takePending, setSpotlightJson } from './src/aios.js';

const T = getTokens('lite');
const STORE_KEY = 'kerfsheet:v1';
const BOARD_W = Dimensions.get('window').width - T.space.page * 2;
const BOARD_H = 190;

const SHEETS = Object.keys(K.SHEET_PRESETS);
const KERFS = [
  { id: 'thin', label: '2.2 mm', value: K.KERF_PRESETS.thin },
  { id: 'standard', label: '3.2 mm', value: K.KERF_PRESETS.standard },
  { id: 'thick', label: '3.8 mm', value: K.KERF_PRESETS.thick },
  { id: 'none', label: 'none', value: 0 },
];
const GRAINS = [
  { id: 'length', label: 'grain along length' },
  { id: 'width', label: 'grain along width' },
  { id: 'none', label: 'no grain' },
];

const DEFAULT_PARTS = [
  { id: 'a1', w: '24', h: '34.5', qty: '2', grain: 'length' },
  { id: 'a2', w: '22.5', h: '23.25', qty: '4', grain: 'none' },
  { id: 'a3', w: '4.5', h: '30', qty: '2', grain: 'length' },
];

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
}

function fmt(v, d = 2) {
  return Number.isFinite(v) ? v.toFixed(d) : '—';
}

function Field({ label, value, onChange, suffix, hint }) {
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

function StatRow({ k, v, note }) {
  return (
    <View style={styles.statRow}>
      <Text style={styles.statKey}>{k}</Text>
      <Text style={styles.statVal}>{v}</Text>
      {note ? <Text style={styles.statNote}>{note}</Text> : null}
    </View>
  );
}

function Section({ title, children }) {
  return (
    <View style={styles.card}>
      {title ? <Text style={styles.sectionTitle}>{title}</Text> : null}
      {children}
    </View>
  );
}

// 首屏专有图形：板面俯视。件按坐标等比缩放，余料块虚线高亮，旋转件用虚线边框标出。
function BoardMap({ sheet, placements, offcuts }) {
  const scale = Math.min(BOARD_W / sheet.w, BOARD_H / sheet.h);
  const w = sheet.w * scale;
  const h = sheet.h * scale;
  const ox = (BOARD_W - w) / 2;
  return (
    <View style={[styles.boardWrap, { width: BOARD_W, height: BOARD_H }]}>
      <View style={[styles.board, { left: ox, top: (BOARD_H - h) / 2, width: w, height: h }]}>
        {placements.map((p, i) => (
          <View
            key={`${p.id}-${i}`}
            style={[
              styles.piece,
              p.rotated ? styles.pieceRotated : null,
              {
                left: p.x * scale,
                top: p.y * scale,
                width: Math.max(1, p.w * scale - 1),
                height: Math.max(1, p.h * scale - 1),
              },
            ]}
          />
        ))}
        {(offcuts || []).map((b, i) => (
          <View
            key={`off-${i}`}
            style={[
              styles.offcut,
              {
                left: b.x * scale,
                top: b.y * scale,
                width: Math.max(1, b.w * scale - 1),
                height: Math.max(1, b.h * scale - 1),
              },
            ]}
          />
        ))}
      </View>
      <Text style={styles.boardCaption}>
        {`${fmt(sheet.w, 2)} × ${fmt(sheet.h, 2)} in · grid reads in inches`}
      </Text>
    </View>
  );
}

export default function App() {
  const [tab, setTab] = useState('pack');
  const [sheetKey, setSheetKey] = useState('4x8');
  const [kerfId, setKerfId] = useState('standard');
  const [trim, setTrim] = useState('0');
  const [parts, setParts] = useState(DEFAULT_PARTS);
  const [boardIndex, setBoardIndex] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [flash, setFlash] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORE_KEY);
        if (raw) {
          const p = JSON.parse(raw);
          if (p.sheetKey && K.SHEET_PRESETS[p.sheetKey]) setSheetKey(p.sheetKey);
          if (p.kerfId) setKerfId(p.kerfId);
          if (typeof p.trim === 'string') setTrim(p.trim);
          if (Array.isArray(p.parts) && p.parts.length) setParts(p.parts);
        }
        // Siri / Shortcuts 入口：参数消费一次后由 takePending 清空
        const pending = await takePending();
        const q = pending && pending.params ? pending.params : null;
        if (q) {
          const pw = num(q.partWidthIn != null ? q.partWidthIn : q.partWidth);
          const pl = num(q.partLengthIn != null ? q.partLengthIn : q.partLength);
          if (Number.isFinite(pw) && Number.isFinite(pl) && pw > 0 && pl > 0) {
            const qty = num(q.qty);
            setParts([
              {
                id: 'intent',
                w: String(pw),
                h: String(pl),
                qty: Number.isFinite(qty) && qty > 0 ? String(qty) : '1',
                grain: 'none',
              },
            ]);
          }
          if (q.sheetKey && K.SHEET_PRESETS[q.sheetKey]) setSheetKey(q.sheetKey);
          if (q.kerfKey && KERFS.some((x) => x.id === q.kerfKey)) setKerfId(q.kerfKey);
          setTab('pack');
        }
      } catch (e) {
        // first launch or unreadable store: defaults are fine
      }
      setLoaded(true);
    })();
  }, []);

  useEffect(() => {
    if (!loaded) return;
    AsyncStorage.setItem(STORE_KEY, JSON.stringify({ sheetKey, kerfId, trim, parts })).catch(() => {});
  }, [sheetKey, kerfId, trim, parts, loaded]);

  const sheet = K.SHEET_PRESETS[sheetKey];
  const kerf = (KERFS.find((x) => x.id === kerfId) || KERFS[1]).value;
  const trimIn = num(trim) > 0 ? num(trim) : 0;

  const computed = useMemo(() => {
    const list = [];
    for (const p of parts) {
      const w = num(p.w);
      const h = num(p.h);
      const qty = num(p.qty);
      if (!(w > 0) || !(h > 0)) continue;
      list.push({ id: p.id, w, h, qty: Number.isFinite(qty) ? qty : 1, grain: p.grain || 'none' });
    }
    try {
      return { data: K.packSheets({ sheet, parts: list, kerf, trim: trimIn }), error: null, list };
    } catch (e) {
      return { data: null, error: e.message, list };
    }
  }, [sheet, parts, kerf, trimIn]);

  const d = computed.data;
  const boards = d ? d.sheets : [];
  const safeIndex = Math.min(boardIndex, Math.max(0, boards.length - 1));
  const board = boards[safeIndex] || null;
  const offcuts = board ? K.offcutsOfSheet(board.placements, sheet, trimIn, kerf) : [];
  const violations = board ? K.grainViolations(board.placements) : [];
  const cutList = useMemo(() => K.mergeCutList(computed.list), [computed.list]);
  const totalPieces = K.totalPieces(cutList);
  const needed = useMemo(() => {
    try {
      return K.sheetsNeeded({ sheet, parts: computed.list, kerf, trim: trimIn, targetYieldPct: 85 });
    } catch (e) {
      return null;
    }
  }, [sheet, computed.list, kerf, trimIn]);

  useEffect(() => {
    if (!loaded || !d || !d.stats.sheetCount) return;
    (async () => {
      try {
        await publishResult({
          title: 'KerfSheet layout',
          value: `${d.stats.sheetCount} sheets · ${fmt(d.stats.yieldPct, 1)}%`,
        });
      } catch (e) {
        // widget bridge missing: silent
      }
    })();
  }, [loaded, d]);

  const savePlan = () => {
    if (!d || !d.stats.sheetCount) return;
    const id = String(Date.now());
    setFlash('Saved');
    setTimeout(() => setFlash(''), 1500);
    (async () => {
      try {
        await setSpotlightJson([
          {
            kind: 'cutplan',
            id,
            summary: `${sheetKey} · ${d.stats.sheetCount} sheets · ${fmt(d.stats.yieldPct, 1)}% yield · ${totalPieces} pcs`,
          },
        ]);
      } catch (e) {
        // spotlight bridge missing: the plan is still on screen
      }
    })();
  };

  const updatePart = (idx, key, value) => {
    setParts((prev) => prev.map((p, i) => (i === idx ? { ...p, [key]: value } : p)));
  };
  const addPart = () => {
    setParts((prev) => [...prev, { id: `p${prev.length + 1}-${Date.now()}`, w: '', h: '', qty: '1', grain: 'none' }]);
  };
  const removePart = (idx) => {
    setParts((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <Text style={styles.title}>KerfSheet</Text>
        <Text style={styles.sub}>Sheet layout, kerf and grain — before the first cut</Text>
      </View>

      <View style={styles.tabs}>
        {[
          ['pack', 'Layout'],
          ['list', 'Cut list'],
          ['yield', 'Yield'],
        ].map(([id, label]) => (
          <Chip key={id} label={label} active={tab === id} onPress={() => setTab(id)} />
        ))}
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollBody}>
        {tab === 'pack' ? (
          <>
            <Section title="Sheet">
              <View style={styles.chipRow}>
                {SHEETS.map((k) => (
                  <Chip key={k} label={k} active={sheetKey === k} onPress={() => setSheetKey(k)} />
                ))}
              </View>
              <Text style={styles.footnote}>
                All dimensions in inches. Preset sizes are nominal — measure the stack if it differs.
              </Text>
            </Section>

            <Section title="Kerf and trim">
              <View style={styles.chipRow}>
                {KERFS.map((k) => (
                  <Chip key={k.id} label={k.label} active={kerfId === k.id} onPress={() => setKerfId(k.id)} />
                ))}
              </View>
              <Field
                label="Edge trim per side"
                value={trim}
                onChange={setTrim}
                suffix="in"
                hint="Usable area = sheet − 2 × trim. Leave 0 for factory edges."
              />
            </Section>

            <Section title="Parts (cut size, not finished size)">
              {parts.map((p, idx) => (
                <View key={p.id} style={styles.partRow}>
                  <View style={styles.twoCol}>
                    <Field label="Width" value={p.w} onChange={(v) => updatePart(idx, 'w', v)} suffix="in" />
                    <Field label="Length" value={p.h} onChange={(v) => updatePart(idx, 'h', v)} suffix="in" />
                    <Field label="Qty" value={p.qty} onChange={(v) => updatePart(idx, 'qty', v)} />
                  </View>
                  <View style={styles.chipRow}>
                    {GRAINS.map((g) => (
                      <Chip
                        key={g.id}
                        label={g.label}
                        active={(p.grain || 'none') === g.id}
                        onPress={() => updatePart(idx, 'grain', g.id)}
                      />
                    ))}
                  </View>
                  {parts.length > 1 ? (
                    <TouchableOpacity onPress={() => removePart(idx)}>
                      <Text style={styles.remove}>remove</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              ))}
              <TouchableOpacity style={styles.addBtn} onPress={addPart}>
                <Text style={styles.addText}>+ add part</Text>
              </TouchableOpacity>
            </Section>

            <Section title={board ? `Board ${board.index} of ${boards.length}` : 'Layout'}>
              {computed.error ? <Text style={styles.error}>{computed.error}</Text> : null}
              {board ? (
                <>
                  <BoardMap sheet={sheet} placements={board.placements} offcuts={offcuts} />
                  <View style={styles.chipRow}>
                    {boards.map((b) => (
                      <Chip key={b.index} label={`#${b.index}`} active={safeIndex === b.index - 1} onPress={() => setBoardIndex(b.index - 1)} />
                    ))}
                  </View>
                  <View style={styles.statBlock}>
                    <StatRow k="Sheets needed" v={`${d.stats.sheetCount}`} />
                    <StatRow k="Yield" v={`${fmt(d.stats.yieldPct, 1)}%`} note="of usable board area" />
                    <StatRow k="Pieces placed" v={`${d.stats.partsPlaced} / ${d.stats.partsTotal}`} />
                    <StatRow k="Waste" v={`${fmt(d.stats.wasteArea, 0)} in²`} />
                  </View>
                  {violations.length ? (
                    <Text style={styles.error}>{`${violations.length} rotated against the grain on this board`}</Text>
                  ) : null}
                  {d.unplaced.length ? (
                    <Text style={styles.error}>
                      {`${d.unplaced.length} piece(s) will not fit this sheet: ${fmt(d.unplaced[0].w, 2)} × ${fmt(d.unplaced[0].h, 2)} in`}
                    </Text>
                  ) : null}
                </>
              ) : (
                <Text style={styles.hint}>Enter at least one part with width and length.</Text>
              )}
            </Section>

            <View style={styles.saveRow}>
              <TouchableOpacity style={styles.saveBtn} onPress={savePlan}>
                <Text style={styles.saveText}>{flash || 'Save this plan'}</Text>
              </TouchableOpacity>
              <Text style={styles.footnote}>{`${totalPieces} pcs · ${fmt(kerf, 3)} in kerf`}</Text>
            </View>

            <Text style={styles.disclaimer}>
              Layout is deterministic shelf packing: tallest first, then widest, with the kerf added to every cut. It is not a
              guaranteed optimal nest and it never rotates a piece whose grain is fixed. Check the first board against your saw
              before cutting the stack.
            </Text>
          </>
        ) : null}

        {tab === 'list' ? (
          <>
            <Section title="Cut list">
              {cutList.length ? (
                cutList.map((c) => (
                  <View key={`${c.material}-${c.w}-${c.h}-${c.grain}`} style={styles.listRow}>
                    <Text style={styles.listMain}>{`${fmt(c.w, 2)} × ${fmt(c.h, 2)} in`}</Text>
                    <Text style={styles.listQty}>{`× ${c.qty}`}</Text>
                  </View>
                ))
              ) : (
                <Text style={styles.hint}>No parts entered yet.</Text>
              )}
              <View style={styles.statBlock}>
                <StatRow k="Total pieces" v={`${totalPieces}`} />
                <StatRow k="Distinct sizes" v={`${cutList.length}`} />
                <StatRow k="Kerf allowance" v={`${fmt(kerf, 3)} in`} />
              </View>
            </Section>

            {boards.length ? (
              <Section title="Cut sequence">
                {K.cutSequence(boards).slice(0, 12).map((s, i) => (
                  <View key={`${s.sheet}-${s.y}-${i}`} style={styles.seqRow}>
                    <Text style={styles.seqLabel}>{`B${s.sheet} at ${fmt(s.y, 2)} in`}</Text>
                    <Text style={styles.seqMain}>{s.pieces.map((p) => `${fmt(p.w, 2)}×${fmt(p.h, 2)}`).join('  ·  ')}</Text>
                  </View>
                ))}
                <Text style={styles.footnote}>Rows top to bottom, pieces left to right. Rip the row strip first, then cross-cut.</Text>
              </Section>
            ) : null}

            <Text style={styles.disclaimer}>
              Sizes are cut sizes. Add veneer or edge-banding thickness yourself; this sheet does not model banding.
            </Text>
          </>
        ) : null}

        {tab === 'yield' ? (
          <>
            <Section title="Yield">
              <Text style={styles.bigNumber}>{d ? `${fmt(d.stats.yieldPct, 1)}%` : '—'}</Text>
              <View style={styles.statBlock}>
                <StatRow k="Sheets needed" v={`${d ? d.stats.sheetCount : 0}`} />
                <StatRow k="Placed area" v={`${d ? fmt(d.stats.placedArea, 0) : 0} in²`} note="parts only" />
                <StatRow k="Waste" v={`${d ? fmt(d.stats.wasteArea, 0) : 0} in²`} note="includes kerf and trim" />
                <StatRow k="Usable per sheet" v={`${d ? fmt(d.stats.usableAreaPerSheet, 0) : 0} in²`} />
              </View>
              <Text style={styles.footnote}>
                {needed
                  ? `At an 85% target you would plan ${needed.estimate} sheet(s); this layout uses ${needed.packed}, area lower bound ${needed.lowerBound}.`
                  : 'Board estimate unavailable.'}
              </Text>
            </Section>

            {board && offcuts.length ? (
              <Section title={`Offcuts on board ${board.index}`}>
                {offcuts.map((b, i) => (
                  <View key={`oc-${i}`} style={styles.listRow}>
                    <Text style={styles.listMain}>{`${fmt(b.w, 2)} × ${fmt(b.h, 2)} in`}</Text>
                    <Text style={styles.listQty}>{b.kind === 'row-tail' ? 'row tail' : 'bottom'}</Text>
                  </View>
                ))}
                <Text style={styles.footnote}>Blocks larger than 1 in in both directions only. Use them before reaching for a new sheet.</Text>
              </Section>
            ) : (
              <Section title="Offcuts">
                <Text style={styles.hint}>No re-usable block larger than 1 in on this board.</Text>
              </Section>
            )}

            {violations.length ? (
              <Section title="Grain check">
                <Text style={styles.error}>{`${violations.length} piece(s) on this board ended up rotated across the grain.`}</Text>
                <Text style={styles.footnote}>Mark them as grain-locked to keep the length axis straight, then re-run.</Text>
              </Section>
            ) : (
              <Section title="Grain check">
                <Text style={styles.hint}>Nothing rotated against the grain on this board.</Text>
              </Section>
            )}

            <Text style={styles.disclaimer}>
              Yield is measured against usable board area, so kerf and edge trim are already inside the waste number. Numbers are
              arithmetic on the sizes you typed — verify one board before you commit the stack.
            </Text>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: T.color.bg },
  header: { paddingHorizontal: T.space.page, paddingTop: 14, paddingBottom: 6 },
  title: { color: T.color.text, fontSize: T.type.title, fontWeight: '700' },
  sub: { color: T.color.muted, fontSize: T.type.label, marginTop: 4 },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: T.space.page, paddingVertical: 10, gap: 8 },
  chip: { paddingVertical: 8, paddingHorizontal: 13, borderRadius: T.radius.chip, borderWidth: 1, borderColor: T.color.border },
  chipActive: { backgroundColor: T.color.accent, borderColor: T.color.accent },
  chipText: { color: T.color.text, fontSize: T.type.body, fontWeight: '600' },
  chipTextActive: { color: '#0B0F14' },
  scroll: { flex: 1 },
  scrollBody: { padding: T.space.page, paddingBottom: 56, gap: T.space.gap },
  card: { backgroundColor: T.color.surface, borderColor: T.color.border, borderWidth: 1, borderRadius: T.radius.card, padding: T.space.row, gap: 10 },
  sectionTitle: { color: T.color.text, fontSize: T.type.body, fontWeight: '700' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  twoCol: { flexDirection: 'row', gap: 10 },
  field: { flex: 1, gap: 4 },
  label: { color: T.color.muted, fontSize: T.type.label },
  inputRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: T.color.border, borderRadius: T.radius.button, paddingHorizontal: 10 },
  input: { flex: 1, color: T.color.text, fontSize: T.type.body, paddingVertical: 9 },
  suffix: { color: T.color.muted, fontSize: T.type.label, marginLeft: 6 },
  footnote: { color: T.color.muted, fontSize: T.type.label, lineHeight: 16 },
  hint: { color: T.color.muted, fontSize: T.type.body, lineHeight: 20 },
  error: { color: T.color.danger, fontSize: T.type.body, lineHeight: 20 },
  partRow: { gap: 8, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: T.color.border },
  remove: { color: T.color.danger, fontSize: T.type.label },
  addBtn: { paddingVertical: 8 },
  addText: { color: T.color.accent, fontSize: T.type.body, fontWeight: '700' },
  boardWrap: { alignSelf: 'center' },
  board: { position: 'absolute', backgroundColor: '#1A2028', borderWidth: 1, borderColor: T.color.border, borderRadius: 6, overflow: 'hidden' },
  piece: { position: 'absolute', backgroundColor: 'rgba(0,209,160,0.30)', borderWidth: 1, borderColor: 'rgba(0,209,160,0.85)' },
  pieceRotated: { backgroundColor: 'rgba(0,209,160,0.18)', borderStyle: 'dashed' },
  offcut: { position: 'absolute', borderWidth: 1, borderColor: 'rgba(255,204,0,0.55)', borderStyle: 'dashed' },
  boardCaption: { color: T.color.muted, fontSize: T.type.label, textAlign: 'center', marginTop: 6 },
  statBlock: { gap: 6, marginTop: 6 },
  statRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  statKey: { color: T.color.muted, fontSize: T.type.label, flex: 1 },
  statVal: { color: T.color.text, fontSize: T.type.body, fontWeight: '600' },
  statNote: { color: T.color.muted, fontSize: T.type.label },
  bigNumber: { color: T.color.text, fontSize: T.type.display, fontWeight: '700' },
  listRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: T.color.border },
  listMain: { color: T.color.text, fontSize: T.type.body, flex: 1 },
  listQty: { color: T.color.accent, fontSize: T.type.body, fontWeight: '700' },
  seqRow: { paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: T.color.border, gap: 2 },
  seqLabel: { color: T.color.accent, fontSize: T.type.label, fontWeight: '700' },
  seqMain: { color: T.color.text, fontSize: T.type.label, lineHeight: 16 },
  saveRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  saveBtn: { backgroundColor: T.color.accent, borderRadius: T.radius.button, paddingVertical: 10, paddingHorizontal: 16 },
  saveText: { color: '#0B0F14', fontSize: T.type.body, fontWeight: '700' },
  disclaimer: { color: T.color.muted, fontSize: T.type.label, lineHeight: 18, marginTop: 4 },
});
