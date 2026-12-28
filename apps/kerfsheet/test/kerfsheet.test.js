import test from 'node:test';
import assert from 'node:assert/strict';
import {
  packSheets,
  stripsPerRow,
  segmentsPerStrip,
  mergeCutList,
  totalPieces,
  sheetsNeeded,
  offcutsOfSheet,
  cutSequence,
  grainViolations,
  usableArea,
  partArea,
  yieldPercent,
  SHEET_PRESETS,
  KERF_PRESETS,
  PART_LIBRARY,
} from '../src/kerfsheet.js';

const S48 = { w: 48, h: 96 };

function noOverlap(placements) {
  for (let i = 0; i < placements.length; i++) {
    for (let j = i + 1; j < placements.length; j++) {
      const a = placements[i];
      const b = placements[j];
      const sepX = a.x + a.w <= b.x + 1e-9 || b.x + b.w <= a.x + 1e-9;
      const sepY = a.y + a.h <= b.y + 1e-9 || b.y + b.h <= a.y + 1e-9;
      if (!sepX && !sepY) return false;
    }
  }
  return true;
}

test('A 满排：4 件 24×48 无锯缝正好铺满一张 4×8 板', () => {
  const r = packSheets({ sheet: S48, parts: [{ id: 'a', w: 24, h: 48, qty: 4, grain: 'length' }], kerf: 0, trim: 0 });
  assert.equal(r.stats.sheetCount, 1);
  assert.equal(r.stats.yieldPct, 100);
  assert.equal(r.stats.partsPlaced, 4);
  assert.equal(r.sheets[0].placements.length, 4);
  assert.deepEqual(
    r.sheets[0].placements.map((p) => [p.x, p.y]),
    [[0, 0], [24, 0], [0, 48], [24, 48]]
  );
});

test('B 锯缝吃掉第二列：标准 0.126 锯缝后 2 张板，出材率 50%', () => {
  const r = packSheets({ sheet: S48, parts: [{ id: 'a', w: 24, h: 48, qty: 4 }], kerf: 0.126 });
  assert.equal(r.stats.sheetCount, 2);
  assert.equal(r.stats.yieldPct, 50);
  assert.equal(r.sheets[0].placements[1].y, 48.126);
});

test('C 一排能切几件：无锯缝 2，标准锯缝 1', () => {
  assert.equal(stripsPerRow(48, 24, 0), 2);
  assert.equal(stripsPerRow(48, 24, 0.126), 1);
  assert.equal(stripsPerRow(96, 20, 0.126), 4);
});

test('C2 一条料能切几段与一排同规则', () => {
  assert.equal(segmentsPerStrip(96, 48, 0), 2);
  assert.equal(segmentsPerStrip(96, 48, 0.126), 1);
});

test('D 单件比整板还大：不排版并给出原因', () => {
  const r = packSheets({ sheet: S48, parts: [{ id: 'big', w: 50, h: 100 }], kerf: 0 });
  assert.equal(r.stats.sheetCount, 0);
  assert.equal(r.stats.partsPlaced, 0);
  assert.equal(r.unplaced.length, 1);
  assert.equal(r.unplaced[0].reason, 'piece-larger-than-usable-sheet');
});

test('E 单件出材率：24×30 在 4×8 板上是 15.625%', () => {
  const r = packSheets({ sheet: S48, parts: [{ id: 'x', w: 24, h: 30, grain: 'length' }], kerf: 0 });
  assert.equal(r.stats.yieldPct, 15.625);
});

test('F 超宽件允许旋转：60×40 转为 40×60 才放得下', () => {
  const r = packSheets({ sheet: S48, parts: [{ id: 't', w: 60, h: 40, grain: 'none' }], kerf: 0 });
  assert.equal(r.stats.sheetCount, 1);
  assert.equal(r.sheets[0].placements[0].rotated, true);
  assert.equal(r.sheets[0].placements[0].w, 40);
  assert.equal(r.sheets[0].placements[0].h, 60);
});

test('F2 有纹理约束的件禁止旋转，超宽件直接判不排', () => {
  const r = packSheets({ sheet: S48, parts: [{ id: 't', w: 60, h: 40, grain: 'length' }], kerf: 0 });
  assert.equal(r.stats.sheetCount, 0);
  assert.equal(r.unplaced.length, 1);
});

test('G 修边 0.5 in 让每板只剩一件：4 件占 4 张板，出材率 25.801%', () => {
  const r = packSheets({ sheet: S48, parts: [{ id: 'a', w: 24, h: 48, qty: 4 }], kerf: 0, trim: 0.5 });
  assert.equal(r.stats.sheetCount, 4);
  assert.equal(r.stats.yieldPct, 25.801);
  assert.equal(r.sheets[0].placements[0].x, 0.5);
});

test('G2 修边后的可用面积：48×96 去 0.5 修边 = 47×95', () => {
  const u = usableArea(S48, 0.5);
  assert.equal(u.w, 47);
  assert.equal(u.h, 95);
  assert.equal(u.area, 4465);
});

test('H 切割清单合并同规格：qty 2 + 3 合成 5', () => {
  const list = mergeCutList([
    { id: 'a', w: 24, h: 48, qty: 2, material: 'ply' },
    { id: 'b', w: 24, h: 48, qty: 3, material: 'ply' },
  ]);
  assert.equal(list.length, 1);
  assert.equal(list[0].qty, 5);
  assert.equal(totalPieces(list), 5);
});

test('H2 不同材料不合并', () => {
  const list = mergeCutList([
    { id: 'a', w: 24, h: 48, qty: 1, material: 'ply' },
    { id: 'b', w: 24, h: 48, qty: 1, material: 'mdf' },
  ]);
  assert.equal(list.length, 2);
});

test('I 反算板数：面积下界 2 张（85% 目标），实际排版 1 张，取大者 2', () => {
  const r = sheetsNeeded({ sheet: S48, parts: [{ id: 'a', w: 24, h: 48, qty: 4 }], kerf: 0, targetYieldPct: 85 });
  assert.equal(r.lowerBound, 2);
  assert.equal(r.packed, 1);
  assert.equal(r.estimate, 2);
});

test('J 满排板没有大于 1 in 的余料块', () => {
  const packed = packSheets({ sheet: S48, parts: [{ id: 'a', w: 24, h: 48, qty: 4 }], kerf: 0 });
  assert.deepEqual(offcutsOfSheet(packed.sheets[0].placements, S48, 0, 0), []);
});

test('K 切割顺序按行、从左到右', () => {
  const packed = packSheets({ sheet: S48, parts: [{ id: 'a', w: 24, h: 48, qty: 4 }], kerf: 0 });
  const steps = cutSequence(packed.sheets);
  assert.equal(steps.length, 2);
  assert.deepEqual(steps[0].pieces.map((p) => p.x), [0, 24]);
});

test('L 纹理违规：旋转过的 grain=length 件被抓出', () => {
  const packed = packSheets({ sheet: S48, parts: [{ id: 'a', w: 24, h: 48, qty: 4, grain: 'length' }], kerf: 0 });
  assert.equal(grainViolations(packed.sheets[0].placements).length, 0);
});

test('M 修边过大让原本放得下的件变成不排', () => {
  const r = packSheets({ sheet: S48, parts: [{ id: 'a', w: 30, h: 30 }], trim: 10 });
  assert.equal(r.unplaced.length, 1);
});

test('N 参数非法时抛错', () => {
  assert.throws(() => partArea({ w: 0, h: 10 }));
  assert.throws(() => usableArea(S48, 30));
  assert.throws(() => stripsPerRow(48, 0, 0));
});

test('O 多板：8 件 24×48 无锯缝铺满 2 张板，出材率 100%', () => {
  const r = packSheets({ sheet: S48, parts: [{ id: 'a', w: 24, h: 48, qty: 8 }], kerf: 0 });
  assert.equal(r.stats.sheetCount, 2);
  assert.equal(r.stats.yieldPct, 100);
});

test('P 混高件同板：两张 48×20 排在两张 24×48 之后，出材率 91.667%', () => {
  const r = packSheets({
    sheet: S48,
    parts: [
      { id: 'a', w: 24, h: 48, qty: 2 },
      { id: 'b', w: 48, h: 20, qty: 2 },
    ],
    kerf: 0,
  });
  assert.equal(r.stats.sheetCount, 1);
  assert.equal(r.stats.yieldPct, 91.667);
});

test('Q 旋转省料：两件 30×40 同板，出材率 52.083%', () => {
  const r = packSheets({ sheet: S48, parts: [{ id: 'a', w: 30, h: 40, qty: 2 }], kerf: 0 });
  assert.equal(r.stats.sheetCount, 1);
  assert.equal(r.stats.yieldPct, 52.083);
});

test('R 空清单不出板也不报错', () => {
  const r = packSheets({ sheet: S48, parts: [], kerf: 0 });
  assert.equal(r.stats.sheetCount, 0);
  assert.equal(r.stats.yieldPct, 0);
  assert.equal(r.stats.partsTotal, 0);
});

test('S 竖向条：12×96 四条带标准锯缝要 2 张板', () => {
  const r = packSheets({ sheet: S48, parts: [{ id: 'a', w: 12, h: 96, grain: 'length', qty: 4 }], kerf: 0.126 });
  assert.equal(r.stats.sheetCount, 2);
  assert.equal(r.stats.yieldPct, 50);
});

test('T 任意排版结果都无重叠', () => {
  const r = packSheets({
    sheet: S48,
    parts: [
      { id: 'a', w: 24, h: 34.5, qty: 6, grain: 'length' },
      { id: 'b', w: 22.5, h: 23.25, qty: 8 },
      { id: 'c', w: 4.5, h: 30, qty: 4 },
    ],
    kerf: 0.126,
    trim: 0.25,
  });
  for (const s of r.sheets) assert.ok(noOverlap(s.placements));
  assert.equal(r.stats.partsPlaced, 18);
});

test('U 余料块：半排板给出板底余料', () => {
  const r = packSheets({ sheet: S48, parts: [{ id: 'a', w: 24, h: 48, qty: 1 }], kerf: 0 });
  const blocks = offcutsOfSheet(r.sheets[0].placements, S48, 0, 0);
  assert.equal(blocks.length, 2);
  assert.ok(blocks.some((b) => b.kind === 'row-tail'));
  assert.ok(blocks.some((b) => b.kind === 'bottom-remainder'));
});

test('V 板规格与锯缝预设可查', () => {
  assert.equal(SHEET_PRESETS['5x5'].w, 60);
  assert.equal(KERF_PRESETS.thin, 0.087);
  assert.equal(KERF_PRESETS.standard, 0.126);
});

test('W 零件库每项宽高为正', () => {
  for (const p of PART_LIBRARY) assert.ok(p.w > 0 && p.h > 0);
});

test('X yieldPercent 边界：面积 0 返回 0', () => {
  assert.equal(yieldPercent(100, 0), 0);
  assert.equal(yieldPercent(1152, 4608), 25);
});

test('Y 件数 0 不产生占位件', () => {
  const r = packSheets({ sheet: S48, parts: [{ id: 'a', w: 24, h: 48, qty: 0 }] });
  assert.equal(r.stats.partsTotal, 0);
  assert.equal(r.stats.sheetCount, 0);
});

test('Z 49×97 去 0.5 修边正好回到 48×96', () => {
  const r = packSheets({ sheet: SHEET_PRESETS['49x97'], parts: [{ id: 'a', w: 24, h: 48, qty: 4 }], kerf: 0, trim: 0.5 });
  assert.equal(r.stats.yieldPct, 100);
  assert.equal(r.stats.sheetCount, 1);
});

test('AA 混合材料仍共用排版但清单分开', () => {
  const r = packSheets({
    sheet: S48,
    parts: [
      { id: 'a', w: 24, h: 48, qty: 1, material: 'ply' },
      { id: 'b', w: 24, h: 48, qty: 1, material: 'mdf' },
    ],
    kerf: 0,
  });
  assert.equal(r.stats.sheetCount, 1);
  const list = mergeCutList([
    { id: 'a', w: 24, h: 48, qty: 1, material: 'ply' },
    { id: 'b', w: 24, h: 48, qty: 1, material: 'mdf' },
  ]);
  assert.equal(list.length, 2);
});

test('AB 每张板用量不超过可用面积', () => {
  const r = packSheets({ sheet: S48, parts: [{ id: 'a', w: 30, h: 30, qty: 9 }], kerf: 0 });
  for (const s of r.sheets) assert.ok(s.usedArea <= 4608 + 1e-9);
});

test('AC 切割步骤覆盖全部已排件', () => {
  const r = packSheets({ sheet: S48, parts: [{ id: 'a', w: 24, h: 48, qty: 3 }], kerf: 0 });
  const steps = cutSequence(r.sheets);
  const count = steps.reduce((n, s) => n + s.pieces.length, 0);
  assert.equal(count, 3);
});
