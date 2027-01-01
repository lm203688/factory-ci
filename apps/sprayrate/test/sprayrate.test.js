import test from 'node:test';
import assert from 'node:assert/strict';
import {
  US_CONSTANT,
  METRIC_CONSTANT,
  GAL_PER_ACRE_TO_L_PER_HA,
  ISO_NOZZLES,
  RATED_PSI,
  PRESSURE_WINDOW,
  FORM_GROUPS,
  PRODUCT_LIBRARY,
  round,
  flowAtPressure,
  pressureForFlow,
  gpaFromNozzle,
  gpmNeeded,
  speedForGpa,
  gpaAtActualSpeed,
  trimPressureForSpeed,
  acresSprayed,
  boomNozzleCount,
  totalFlowGpm,
  mphFromTrack,
  mpsToMph,
  lPerHaFromNozzle,
  gpaToLPerHa,
  lPerHaToGpa,
  selectNozzle,
  productById,
  acresPerTank,
  tanksNeeded,
  mixForAcres,
  refillTopUp,
  tankSplit,
  mixSequence,
  checkRateAgainstReference,
} from '../src/sprayrate.js';

function near(actual, expected, eps = 1e-6) {
  assert.ok(Math.abs(actual - expected) <= eps, `expected ${expected}, got ${actual}`);
}

// --- 常数 ---------------------------------------------------------------

test('常数锚点：5940 / 600 / 9.354', () => {
  assert.equal(US_CONSTANT, 5940);
  assert.equal(METRIC_CONSTANT, 600);
  near(GAL_PER_ACRE_TO_L_PER_HA, 9.35395, 1e-4);
});

test('ISO 喷嘴表 8 支，01=0.10 到 06=0.60 GPM @40 psi', () => {
  assert.equal(ISO_NOZZLES.length, 8);
  assert.equal(ISO_NOZZLES[0].gpm40, 0.1);
  assert.equal(ISO_NOZZLES[7].gpm40, 0.6);
  assert.equal(RATED_PSI, 40);
  assert.deepEqual(PRESSURE_WINDOW, { min: 30, max: 60 });
});

// --- 流量 ↔ 压力 --------------------------------------------------------

test('04 喷嘴 40 psi 标 0.40 GPM，60 psi 下 = 0.4*sqrt(1.5) = 0.489898', () => {
  near(flowAtPressure({ gpmRated: 0.4, psi: 60 }), 0.4 * Math.sqrt(1.5), 1e-9);
  near(flowAtPressure({ gpmRated: 0.4, psi: 60 }), 0.489898, 1e-6);
});

test('04 喷嘴 30 psi 下 = 0.4*sqrt(0.75) = 0.346410', () => {
  near(flowAtPressure({ gpmRated: 0.4, psi: 30 }), 0.34641, 1e-6);
});

test('压力反算：04 要出 0.489898 GPM 需回到 60 psi', () => {
  near(pressureForFlow({ gpmRated: 0.4, gpm: 0.489898 }), 60, 1e-3);
});

test('压力反算：02（0.20）要出 0.25 GPM → 40*(1.25)^2 = 62.5 psi', () => {
  near(pressureForFlow({ gpmRated: 0.2, gpm: 0.25 }), 62.5, 1e-9);
});

test('流量与压力互为逆运算（03 喷嘴 52 psi 往返）', () => {
  const q = flowAtPressure({ gpmRated: 0.3, psi: 52 });
  near(pressureForFlow({ gpmRated: 0.3, gpm: q }), 52, 1e-9);
});

test('非正数输入必须抛错', () => {
  assert.throws(() => flowAtPressure({ gpmRated: 0.4, psi: 0 }));
  assert.throws(() => gpaFromNozzle({ gpm: 0.4, spacingIn: 15, mph: 0 }));
});

// --- GPA / 车速 ---------------------------------------------------------

test('GPA 手算：0.1 GPM / 20 in / 10 mph = 594/200 = 2.97', () => {
  near(gpaFromNozzle({ gpm: 0.1, spacingIn: 20, mph: 10 }), 2.97, 1e-9);
});

test('GPA 手算：0.4 GPM / 15 in / 8 mph = 2376/120 = 19.8', () => {
  near(gpaFromNozzle({ gpm: 0.4, spacingIn: 15, mph: 8 }), 19.8, 1e-9);
});

test('GPA 手算：0.3 GPM / 20 in / 6 mph = 1782/120 = 14.85', () => {
  near(gpaFromNozzle({ gpm: 0.3, spacingIn: 20, mph: 6 }), 14.85, 1e-9);
});

test('反算流量：20 GPA / 15 in / 8 mph → 0.404040 GPM', () => {
  near(gpmNeeded({ gpa: 20, spacingIn: 15, mph: 8 }), 2400 / 5940, 1e-9);
  near(gpmNeeded({ gpa: 20, spacingIn: 15, mph: 8 }), 0.40404, 1e-5);
});

test('反算流量与 GPA 互逆：2.97 GPA 需要 0.1 GPM', () => {
  near(gpmNeeded({ gpa: 2.97, spacingIn: 20, mph: 10 }), 0.1, 1e-9);
});

test('反算车速：15 GPA / 0.4 GPM / 15 in → 2376/225 = 10.56 mph', () => {
  near(speedForGpa({ gpa: 15, gpm: 0.4, spacingIn: 15 }), 10.56, 1e-9);
});

test('反算车速：10 GPA / 0.2 GPM / 20 in → 1188/200 = 5.94 mph', () => {
  near(speedForGpa({ gpa: 10, gpm: 0.2, spacingIn: 20 }), 5.94, 1e-9);
});

test('地速偏快 8→9.2 mph：20 GPA 实喷 20*8/9.2 = 17.3913', () => {
  near(gpaAtActualSpeed({ targetGpa: 20, plannedMph: 8, actualMph: 9.2 }), 17.3913, 1e-4);
});

test('地速偏慢 8→7.5 mph：20 GPA 实喷 21.3333', () => {
  near(gpaAtActualSpeed({ targetGpa: 20, plannedMph: 8, actualMph: 7.5 }), 64 / 3, 1e-9);
});

test('提速补偿：40 psi x (9.2/8)^2 = 52.9 psi（仍在 30–60 窗内）', () => {
  const p = trimPressureForSpeed({ psiCurrent: 40, plannedMph: 8, actualMph: 9.2 });
  near(p, 52.9, 1e-9);
  assert.ok(p >= PRESSURE_WINDOW.min && p <= PRESSURE_WINDOW.max);
});

test('降速补偿：40 psi x (7.4/8)^2 = 34.225 psi', () => {
  near(trimPressureForSpeed({ psiCurrent: 40, plannedMph: 8, actualMph: 7.4 }), 34.225, 1e-9);
});

test('作业面积：8 mph / 60 ft / 20 min = 19.3939 英亩', () => {
  near(acresSprayed({ mph: 8, widthFt: 60, minutes: 20 }), 844800 / 43560, 1e-9);
  near(acresSprayed({ mph: 8, widthFt: 60, minutes: 20 }), 19.3939, 1e-4);
});

test('喷杆喷嘴数：60 ft / 20 in = 36；45 ft / 15 in = 36；30 ft / 20 in = 18', () => {
  assert.equal(boomNozzleCount({ boomWidthFt: 60, spacingIn: 20 }), 36);
  assert.equal(boomNozzleCount({ boomWidthFt: 45, spacingIn: 15 }), 36);
  assert.equal(boomNozzleCount({ boomWidthFt: 30, spacingIn: 20 }), 18);
});

test('整车流量：0.4 GPM x 36 个喷嘴 = 14.4 GPM', () => {
  near(totalFlowGpm({ gpmPerNozzle: 0.4, nozzleCount: 36 }), 14.4, 1e-9);
});

test('GPS 校准：500 ft / 21.5 s = 15.856 mph', () => {
  near(mphFromTrack({ feet: 500, seconds: 21.5 }), 15.8563, 1e-4);
});

test('米/秒 → mph：4.0 m/s = 8.94775 mph', () => {
  near(mpsToMph(4), 8.94775, 1e-4);
});

// --- 公制 ---------------------------------------------------------------

test('L/ha：1.2 L/min / 50 cm / 8 km/h = 180 L/ha', () => {
  near(lPerHaFromNozzle({ lpm: 1.2, spacingCm: 50, kph: 8 }), 180, 1e-9);
});

test('L/ha：0.4 L/min / 50 cm / 6 km/h = 80 L/ha', () => {
  near(lPerHaFromNozzle({ lpm: 0.4, spacingCm: 50, kph: 6 }), 80, 1e-9);
});

test('GPA ↔ L/ha：20 GPA = 187.079 L/ha，往返回到 20', () => {
  near(gpaToLPerHa(20), 187.079, 1e-3);
  near(lPerHaToGpa(gpaToLPerHa(20)), 20, 1e-9);
});

// --- 喷嘴选型 -----------------------------------------------------------

test('选型：20 GPA / 8 mph / 15 in → 只有 04（red）可行，40.8122 psi', () => {
  const r = selectNozzle({ targetGpa: 20, mph: 8, spacingIn: 15 });
  near(r.needGpm, 0.40404, 1e-4);
  assert.equal(r.feasible.length, 1);
  assert.equal(r.best.key, '04');
  assert.equal(r.best.color, 'red');
  near(r.best.psi, 40.8122, 1e-3);
  assert.equal(r.closest, null);
});

test('选型：15 GPA / 10 mph / 20 in → 05（brown）40.8122 psi，04 超 60 被拒', () => {
  const r = selectNozzle({ targetGpa: 15, mph: 10, spacingIn: 20 });
  near(r.needGpm, 3000 / 5940, 1e-9);
  assert.equal(r.best.key, '05');
  near(r.best.psi, 40.8122, 1e-3);
});

test('选型：15 GPA / 6 mph / 30 in → 04 与 05 都可，取更靠窗中点 45 psi 的 04', () => {
  const r = selectNozzle({ targetGpa: 15, mph: 6, spacingIn: 30 });
  assert.deepEqual(r.feasible.map((x) => x.key), ['04', '05']);
  near(r.feasible[0].psi, 51.65, 1e-2);
  near(r.feasible[1].psi, 33.058, 1e-3);
  assert.equal(r.best.key, '04');
});

test('选型：40 GPA / 14 mph / 15 in → 窗内无解，closest 为 06 且标 high', () => {
  const r = selectNozzle({ targetGpa: 40, mph: 14, spacingIn: 15 });
  assert.equal(r.feasible.length, 0);
  assert.equal(r.best, null);
  assert.equal(r.closest.key, '06');
  assert.equal(r.closest.side, 'high');
  near(r.closest.psi, 222.23, 1e-1);
});

test('选型：1.5 GPA / 14 mph / 20 in → 窗内无解（全高于 30 psi 之下界外），closest 01 标 low 19.998 psi', () => {
  const r = selectNozzle({ targetGpa: 1.5, mph: 14, spacingIn: 20 });
  near(r.needGpm, 420 / 5940, 1e-9);
  assert.equal(r.feasible.length, 0);
  assert.equal(r.closest.key, '01');
  assert.equal(r.closest.side, 'low');
  near(r.closest.psi, 19.998, 1e-3);
});

test('选型确定性：同输入两次结果完全一致', () => {
  const a = selectNozzle({ targetGpa: 15, mph: 6, spacingIn: 30 });
  const b = selectNozzle({ targetGpa: 15, mph: 6, spacingIn: 30 });
  assert.deepEqual(a, b);
});

test('药剂库：6 个规划条目，id 可查，未知 id 返回 null（不猜）', () => {
  assert.equal(PRODUCT_LIBRARY.length, 6);
  assert.equal(productById('glyphosate-41sl').form, 'sl');
  assert.equal(productById('no-such-product'), null);
});

// --- 药箱 ---------------------------------------------------------------

test('一箱可喷：200 gal / 20 GPA = 10 英亩', () => {
  near(acresPerTank({ tankGal: 200, gpa: 20 }), 10, 1e-9);
});

test('一箱可喷：300 gal / 15 GPA = 20 英亩', () => {
  near(acresPerTank({ tankGal: 300, gpa: 15 }), 20, 1e-9);
});

test('需几箱：12 英亩 x 20 GPA = 240 gal，200 gal 箱 → 2 箱', () => {
  assert.equal(tanksNeeded({ acres: 12, gpa: 20, tankGal: 200 }), 2);
});

test('需几箱：正好整箱（10 英亩 x 20 GPA = 200 gal）→ 1 箱，不因浮点多算', () => {
  assert.equal(tanksNeeded({ acres: 10, gpa: 20, tankGal: 200 }), 1);
  assert.equal(tanksNeeded({ acres: 0.3, gpa: 10, tankGal: 100 }), 1);
});

test('按面积配药：10 英亩 / 20 GPA → 200 gal 水，草甘膦 48 fl oz/ac → 480 fl oz（3.75 gal）', () => {
  const m = mixForAcres({
    acres: 10,
    gpa: 20,
    products: [{ name: 'Glyphosate 41% SL', rate: 48, unit: 'floz/ac' }],
  });
  near(m.waterGal, 200, 1e-9);
  near(m.items[0].amount, 480, 1e-9);
  near(m.items[0].amount / 128, 3.75, 1e-9);
  assert.equal(m.items[0].unit, 'floz');
});

test('按面积配药（每百加仑单位）：200 gal → AMS 12 lb/100gal = 24 lb；COC 96 floz/100gal = 192 fl oz', () => {
  const m = mixForAcres({
    acres: 10,
    gpa: 20,
    products: [
      { name: 'AMS', rate: 12, unit: 'lb/100gal' },
      { name: 'COC', rate: 96, unit: 'floz/100gal' },
    ],
  });
  near(m.items[0].amount, 24, 1e-9);
  assert.equal(m.items[0].unit, 'lb');
  near(m.items[1].amount, 192, 1e-9);
});

test('按面积配药（混合单位）：6.5 英亩 / 15 GPA → 97.5 gal 水；草甘膦 312 fl oz；AMS 11.7 lb；COC 93.6 fl oz', () => {
  const m = mixForAcres({
    acres: 6.5,
    gpa: 15,
    products: [
      { name: 'Glyphosate', rate: 48, unit: 'floz/ac' },
      { name: 'AMS', rate: 12, unit: 'lb/100gal' },
      { name: 'COC', rate: 96, unit: 'floz/100gal' },
    ],
  });
  near(m.waterGal, 97.5, 1e-9);
  near(m.items[0].amount, 312, 1e-9);
  near(m.items[1].amount, 11.7, 1e-9);
  near(m.items[2].amount, 93.6, 1e-9);
});

test('未知单位必须抛错，不静默按面积算', () => {
  assert.throws(() => mixForAcres({ acres: 1, gpa: 20, products: [{ name: 'X', rate: 1, unit: 'gal/liter' }] }));
});

test('补药加满：200 gal 箱 / 20 GPA 喷掉 6 英亩 → 补水 80 gal（还能喷 4 英亩），草甘膦补 192 fl oz、AMS 补 9.6 lb', () => {
  const r = refillTopUp({
    tankGal: 200,
    gpa: 20,
    acresSprayed: 6,
    products: [
      { name: 'Glyphosate', rate: 48, unit: 'floz/ac' },
      { name: 'AMS', rate: 12, unit: 'lb/100gal' },
    ],
  });
  near(r.waterToAddGal, 80, 1e-9);
  near(r.acresAdded, 4, 1e-9);
  near(r.items[0].amount, 192, 1e-9);
  near(r.items[1].amount, 9.6, 1e-9);
});

test('补药加满：喷超了（11 英亩 > 10 英亩箱容）→ 补水 0、补药 0，不出现负数', () => {
  const r = refillTopUp({
    tankGal: 200,
    gpa: 20,
    acresSprayed: 11,
    products: [{ name: 'Glyphosate', rate: 48, unit: 'floz/ac' }],
  });
  assert.equal(r.waterToAddGal, 0);
  assert.equal(r.acresAdded, 0);
  assert.equal(r.items[0].amount, 0);
});

test('分罐：12 英亩 / 20 GPA / 200 gal → 2 罐，第 1 罐满 200 gal，末罐 40 gal = 2 英亩', () => {
  const s = tankSplit({ acres: 12, gpa: 20, tankGal: 200 });
  assert.equal(s.tanks, 2);
  assert.equal(s.fullTanks, 1);
  near(s.totalWaterGal, 240, 1e-9);
  near(s.lastWaterGal, 40, 1e-9);
  near(s.lastAcres, 2, 1e-9);
});

test('分罐：正好一箱（10 英亩 / 20 GPA / 200 gal）→ 1 罐，0 满罐，末罐 200 gal', () => {
  const s = tankSplit({ acres: 10, gpa: 20, tankGal: 200 });
  assert.equal(s.tanks, 1);
  assert.equal(s.fullTanks, 0);
  near(s.lastWaterGal, 200, 1e-9);
  near(s.lastAcres, 10, 1e-9);
});

test('分罐：25 英亩 / 15 GPA / 300 gal → 375 gal → 2 罐，末罐 75 gal = 5 英亩', () => {
  const s = tankSplit({ acres: 25, gpa: 15, tankGal: 300 });
  assert.equal(s.tanks, 2);
  assert.equal(s.fullTanks, 1);
  near(s.lastWaterGal, 75, 1e-9);
  near(s.lastAcres, 5, 1e-9);
});

// --- 混配顺序 -----------------------------------------------------------

test('混配顺序：AMS + 烯草酮 EC + 草甘膦 SL + COC → 调节剂 → EC → SL → 助剂', () => {
  const r = mixSequence([
    { name: 'Glyphosate 41% SL', form: 'sl', chemClass: 'glyphosate' },
    { name: 'Clethodim 2EC', form: 'ec', chemClass: 'graminicide' },
    { name: 'AMS', form: 'conditioner', chemClass: 'conditioner' },
    { name: 'COC', form: 'adjuvant', chemClass: 'adjuvant' },
  ]);
  assert.deepEqual(r.steps.map((s) => s.name), ['AMS', 'Clethodim 2EC', 'Glyphosate 41% SL', 'COC']);
  assert.deepEqual(r.steps.map((s) => s.step), [1, 2, 3, 4]);
  assert.equal(r.steps[0].group, 'Water conditioner');
  assert.equal(r.steps[1].group, 'Emulsifiable concentrate');
  assert.equal(r.needsJarTest, true); // 4 个产品同罐
  assert.equal(r.conflicts.length, 0);
});

test('混配顺序：WDG + EC + SL → 干剂先、乳油次、可溶液剂最后；EC 与干剂同罐触发 jar test', () => {
  const r = mixSequence([
    { name: 'SL product', form: 'sl' },
    { name: 'EC product', form: 'ec' },
    { name: 'WDG product', form: 'wdg' },
  ]);
  assert.deepEqual(r.steps.map((s) => s.name), ['WDG product', 'EC product', 'SL product']);
  assert.equal(r.needsJarTest, true);
  assert.ok(r.warnings.some((w) => w.includes('EC plus a dry formulation')));
});

test('混配顺序：同组保持输入顺序（SC 与 SC 不互调）', () => {
  const r = mixSequence([
    { name: 'A-SC', form: 'sc' },
    { name: 'B-SC', form: 'sc' },
    { name: 'C-WP', form: 'wp' },
  ]);
  assert.deepEqual(r.steps.map((s) => s.name), ['C-WP', 'A-SC', 'B-SC']);
});

test('相容性：烯草酮（graminicide）+ 2,4-D（broadleaf）→ 拮抗冲突，必须 jar test', () => {
  const r = mixSequence([
    { name: '2,4-D amine', form: 'sl', chemClass: 'broadleaf' },
    { name: 'Clethodim 2EC', form: 'ec', chemClass: 'graminicide' },
  ]);
  assert.deepEqual(r.steps.map((s) => s.name), ['Clethodim 2EC', '2,4-D amine']);
  assert.equal(r.conflicts.length, 1);
  assert.equal(r.conflicts[0].severity, 'antagonism');
  assert.equal(r.needsJarTest, true);
});

test('相容性：草甘膦 + 阔叶类 → jar-test 级提示，不升级为拮抗', () => {
  const r = mixSequence([
    { name: 'Glyphosate', form: 'sl', chemClass: 'glyphosate' },
    { name: '2,4-D amine', form: 'sl', chemClass: 'broadleaf' },
  ]);
  assert.equal(r.conflicts.length, 1);
  assert.equal(r.conflicts[0].severity, 'jar-test');
  assert.equal(r.needsJarTest, true);
});

test('未知剂型排最后并出 warn，不乱塞进某个组', () => {
  const r = mixSequence([
    { name: 'Mystery X', form: 'xyz' },
    { name: 'AMS', form: 'conditioner' },
  ]);
  assert.deepEqual(r.steps.map((s) => s.name), ['AMS', 'Mystery X']);
  assert.equal(r.steps[1].group, 'Unknown formulation');
  assert.deepEqual(r.unknown, ['Mystery X']);
  assert.ok(r.warnings.some((w) => w.includes('Unknown formulation')));
});

test('两个产品同罐且无冲突：不需要 jar test，无 warn', () => {
  const r = mixSequence([
    { name: 'Glyphosate', form: 'sl', chemClass: 'glyphosate' },
    { name: 'AMS', form: 'conditioner', chemClass: 'conditioner' },
  ]);
  assert.equal(r.needsJarTest, false);
  assert.equal(r.warnings.length, 0);
});

test('剂型分组表覆盖全部 15 个剂型代码且 order 单调（组值越小越先）', () => {
  assert.equal(Object.keys(FORM_GROUPS).length, 15);
  assert.ok(FORM_GROUPS.conditioner < FORM_GROUPS.wdg);
  assert.ok(FORM_GROUPS.wdg < FORM_GROUPS.sc);
  assert.ok(FORM_GROUPS.sc < FORM_GROUPS.ec);
  assert.ok(FORM_GROUPS.ec < FORM_GROUPS.sl);
  assert.ok(FORM_GROUPS.sl < FORM_GROUPS.adjuvant);
  assert.ok(FORM_GROUPS.adjuvant < FORM_GROUPS.oil);
});

// --- 用量区间校验 -------------------------------------------------------

test('用量校验：草甘膦 48 fl oz/ac 在规划区间内；80 超上限；未知药剂不判', () => {
  assert.equal(checkRateAgainstReference({ productId: 'glyphosate-41sl', rate: 48, unit: 'floz/ac' }).inRange, true);
  const hi = checkRateAgainstReference({ productId: 'glyphosate-41sl', rate: 80, unit: 'floz/ac' });
  assert.equal(hi.inRange, false);
  assert.ok(hi.message.includes('32-64'));
  assert.equal(checkRateAgainstReference({ productId: 'nope', rate: 1, unit: 'floz/ac' }).known, false);
  assert.equal(checkRateAgainstReference({ productId: 'glyphosate-41sl', rate: 1, unit: 'lb/100gal' }).inRange, null);
});

test('展示层取整：round(187.0793, 1) = 187.1；round(2.5, 0) = 3', () => {
  assert.equal(round(187.0793, 1), 187.1);
  assert.equal(round(2.5, 0), 3);
});
