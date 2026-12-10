'use strict';

const test = require('node:test');
const assert = require('node:assert');
const S = require('../src/saltmath.js');

test('碱度换算：8 dKH = 2.8571 meq/L', () => {
  assert.strictEqual(S.dkhToMeq(8), 2.8571);
});

test('碱度换算：2.8571 meq/L 回到 8 dKH', () => {
  assert.strictEqual(S.meqToDkh(2.8571), 8);
});

test('碱度换算：8 dKH = 142.88 ppm CaCO3', () => {
  assert.strictEqual(S.dkhToPpm(8), 142.88);
});

test('碱度换算：142.88 ppm 回到 8 dKH', () => {
  assert.strictEqual(S.ppmToDkh(142.88), 8);
});

test('0 dKH 的 meq 为 0', () => {
  assert.strictEqual(S.dkhToMeq(0), 0);
});

test('负 dKH 抛错', () => {
  assert.throws(() => S.dkhToMeq(-1));
});

test('碳酸氢钠：100 L 提 1 dKH 约 3.00 g', () => {
  assert.strictEqual(S.alkDoseGrams(100, 1, 'nahco3'), 3);
});

test('碳酸钠：同量只要 1.89 g', () => {
  assert.strictEqual(S.alkDoseGrams(100, 1, 'na2co3'), 1.89);
});

test('氢氧化钠：同量 1.43 g', () => {
  assert.strictEqual(S.alkDoseGrams(100, 1, 'naoh'), 1.43);
});

test('碱度提升 0 不需要药剂', () => {
  assert.strictEqual(S.alkDoseGrams(100, 0), 0);
});

test('碱度剂量按体积线性放大：200 L 翻倍', () => {
  assert.strictEqual(S.alkDoseGrams(200, 1), 6);
});

test('未知碱度药剂抛错', () => {
  assert.throws(() => S.alkDoseGrams(100, 1, 'kalkwasser'));
});

test('氯化钙二水：100 L 提 10 ppm 需 3.67 g', () => {
  assert.strictEqual(S.calciumDoseGrams(100, 10, 'dihydrate'), 3.67);
});

test('氯化钙无水：同量 2.77 g', () => {
  assert.strictEqual(S.calciumDoseGrams(100, 10, 'anhydrous'), 2.77);
});

test('氯化镁六水：100 L 提 10 ppm 需 8.36 g', () => {
  assert.strictEqual(S.magnesiumDoseGrams(100, 10, 'hexahydrate'), 8.36);
});

test('硫酸镁七水：同量 10.14 g', () => {
  assert.strictEqual(S.magnesiumDoseGrams(100, 10, 'heptahydrate'), 10.14);
});

test('钙剂量：负差值按绝对值算，方向由 UI 定', () => {
  assert.strictEqual(S.calciumDoseGrams(100, -10), S.calciumDoseGrams(100, 10));
});

test('换水 50%：硝酸盐 20 降到 10', () => {
  assert.strictEqual(S.afterWaterChange(20, 0, 50), 10);
});

test('换水 40%：30 降到 18', () => {
  assert.strictEqual(S.afterWaterChange(30, 0, 40), 18);
});

test('新水本身不干净：10 换 10% 用 50 的水变 14', () => {
  assert.strictEqual(S.afterWaterChange(10, 50, 10), 14);
});

test('换水比例越界抛错', () => {
  assert.throws(() => S.afterWaterChange(20, 0, 120));
});

test('要把 20 降到 5，需换 75%', () => {
  assert.strictEqual(S.waterChangePercentToReach(20, 5), 75);
});

test('新水含 2 时，30 降到 6 需换 85.7%', () => {
  assert.strictEqual(S.waterChangePercentToReach(30, 6, 2), 85.7);
});

test('目标高于当前时不能靠换水解决，必须抛错', () => {
  assert.throws(() => S.waterChangePercentToReach(20, 25));
});

test('盐度 36 降到 35：200 L 排 5.56 L', () => {
  assert.strictEqual(S.salinityDrainLiters(36, 35, 200), 5.56);
});

test('目标盐度不低于当前时抛错', () => {
  assert.throws(() => S.salinityDrainLiters(35, 35, 200));
});

test('盐度 34 补到 35：200 L 约 200 g', () => {
  assert.strictEqual(S.salinitySaltGrams(34, 35, 200), 200);
});

test('配新水：20 L 到 35 ppt 需 714 g（按 35.7 g/L）', () => {
  assert.strictEqual(S.mixSaltGrams(20, 35), 714);
});

test('配新水：同体积只要 30 ppt，用 612 g', () => {
  assert.strictEqual(S.mixSaltGrams(20, 30), 612);
});

test('分次投加：30 g 按每次 5 g 上限拆 6 次', () => {
  assert.deepStrictEqual(S.doseSplit(30, 5), { doses: 6, gramsPerDose: 5 });
});

test('分次投加：3 g 一次投完', () => {
  assert.deepStrictEqual(S.doseSplit(3, 5), { doses: 1, gramsPerDose: 3 });
});

test('区间对比：偏低 1', () => {
  assert.deepStrictEqual(S.compareToRange(7, 8, 12), { state: 'low', gap: 1 });
});

test('区间对比：偏高 3', () => {
  assert.deepStrictEqual(S.compareToRange(15, 8, 12), { state: 'high', gap: 3 });
});

test('区间对比：在范围内', () => {
  assert.deepStrictEqual(S.compareToRange(9, 8, 12), { state: 'ok', gap: 0 });
});

test('区间上下界写反要抛错', () => {
  assert.throws(() => S.compareToRange(9, 12, 8));
});
