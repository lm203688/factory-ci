'use strict';

const test = require('node:test');
const assert = require('node:assert');
const B = require('../src/bake.js');

test('速率倍数：参考温度下为 1', () => {
  assert.strictEqual(B.rateFactor(26, 26), 1);
});

test('速率倍数：高 10 °C 翻倍', () => {
  assert.strictEqual(B.rateFactor(36, 26), 2);
});

test('速率倍数：低 10 °C 减半', () => {
  assert.strictEqual(B.rateFactor(16, 26), 0.5);
});

test('速率倍数：30 °C 约 1.32 倍', () => {
  assert.strictEqual(B.rateFactor(30, 26), 1.32);
});

test('速率倍数：q10 非法抛错', () => {
  assert.throws(() => B.rateFactor(30, 26, 0));
});

test('时长换算：26 °C 5 h，在 36 °C 只要 2.5 h', () => {
  assert.strictEqual(B.timeAtTemp(5, 26, 36), 2.5);
});

test('时长换算：16 °C 要 10 h', () => {
  assert.strictEqual(B.timeAtTemp(5, 26, 16), 10);
});

test('时长换算：负时长抛错', () => {
  assert.throws(() => B.timeAtTemp(-1, 26, 26));
});

test('反解温度：5 h 压到 2.5 h 需要 36 °C', () => {
  assert.strictEqual(B.tempForTime(5, 26, 2.5), 36);
});

test('反解温度：允许放到 10 h 只需 16 °C', () => {
  assert.strictEqual(B.tempForTime(5, 26, 10), 16);
});

test('起种峰值：26 °C 为 5 h', () => {
  assert.strictEqual(B.starterPeakHours(26), 5);
});

test('起种峰值：30 °C 约 3.79 h', () => {
  assert.strictEqual(B.starterPeakHours(30), 3.79);
});

test('起种峰值：4 °C 约 22.97 h（近似停摆）', () => {
  assert.strictEqual(B.starterPeakHours(4), 22.97);
});

test('冷藏发酵：4 °C 下 5 h 的基准拉长到 22.97 h', () => {
  assert.strictEqual(B.coldRetardHours(5, 26, 4), 22.97);
});

test('冷藏发酵：默认冷藏温度就是 4 °C', () => {
  assert.strictEqual(B.coldRetardHours(5, 26), 22.97);
});

test('喂种计划：每 5 h 一次，三次', () => {
  assert.deepStrictEqual(B.feedSchedule(0, 5, 3), [5, 10, 15]);
});

test('喂种计划：带起点偏移', () => {
  assert.deepStrictEqual(B.feedSchedule(2, 4, 2), [6, 10]);
});

test('折叠计划：4 h 主发酵、每 30 分钟一次', () => {
  assert.deepStrictEqual(B.foldSchedule(0, 4, 30, 4), [0.5, 1, 1.5, 2]);
});

test('折叠计划：主发酵只 1.5 h 时自动截断', () => {
  assert.deepStrictEqual(B.foldSchedule(0, 1.5, 30, 4), [0.5, 1]);
});

test('折叠计划：起点偏移后按绝对时刻算', () => {
  assert.deepStrictEqual(B.foldSchedule(4.25, 2, 30, 3), [4.75, 5.25, 5.75]);
});

test('烘焙百分比：1000 g 粉、75% 水、2% 盐、20% 种', () => {
  assert.deepStrictEqual(B.bakersPercent(1000, 75, 2, 20), {
    flour: 1000,
    water: 750,
    salt: 20,
    starter: 200,
    total: 1970,
  });
});

test('烘焙百分比：水合低于 40% 抛错', () => {
  assert.throws(() => B.bakersPercent(1000, 30));
});

test('烘焙百分比：盐超过 6% 抛错', () => {
  assert.throws(() => B.bakersPercent(1000, 75, 8));
});

test('按总重反推：1000 g 面团、75% 水合', () => {
  const r = B.scaleToDoughWeight(1000, 75, 2, 20);
  assert.strictEqual(r.flour, 507.6);
  assert.strictEqual(r.water, 380.7);
  assert.strictEqual(r.salt, 10.2);
  assert.strictEqual(r.starter, 101.5);
  assert.strictEqual(r.total, 1000);
});

test('按总重反推：1970 g 恰好回到整数配方', () => {
  const r = B.scaleToDoughWeight(1970, 75, 2, 20);
  assert.strictEqual(r.flour, 1000);
  assert.strictEqual(r.total, 1970);
});

test('面温公式：DDT 24 °C、粉 22、室 22、手揉', () => {
  assert.strictEqual(B.waterTempForDDT(24, 22, 22, 0), 28);
});

test('面温公式：厨师机摩擦项 13 时水温降到 15 °C', () => {
  assert.strictEqual(B.waterTempForDDT(24, 22, 22, 13), 15);
});

test('面温公式：算出负水温必须抛错而不是硬算', () => {
  assert.throws(() => B.waterTempForDDT(20, 30, 30, 13));
});

test('倒推开始时间：总计 11 h、12 h 后要烤 → 1 h 后开始', () => {
  assert.strictEqual(B.startOffsetHours(12, [2, 1, 8]), 1);
});

test('倒推开始时间：阶段为空抛错', () => {
  assert.throws(() => B.startOffsetHours(12, []));
});

test('时钟格式化：12.5 → 18:30', () => {
  assert.strictEqual(B.formatClock(12.5, 6), '18:30');
});

test('时钟格式化：跨日取模', () => {
  assert.strictEqual(B.formatClock(18.75, 6), '00:45');
});

test('时钟格式化：负偏移回退', () => {
  assert.strictEqual(B.formatClock(-3, 6), '03:00');
});
