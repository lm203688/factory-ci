import test from 'node:test';
import assert from 'node:assert/strict';
import {
  placementTemp,
  maxDropF,
  curingDays,
  stripTargetHours,
  warmHours,
  stripReady,
  humanHours,
  fractionAbove,
  bandOf,
  spanBandOf,
  toC,
  toF,
  CURE_TABLE,
  ELEMENTS,
  SOURCE_NOTES,
} from '../src/pourcure.js';

// ---------- Table 3.1：入模温度与出机温度 ----------

test('Table 3.1 line 1：按截面最小尺寸取入模温度，边界 12 / 36 / 72 in 落到下一档', () => {
  assert.equal(placementTemp({ airTempF: 40, minDimIn: 6 }).asPlacedF, 55); // under 12 in
  assert.equal(placementTemp({ airTempF: 40, minDimIn: 12 }).asPlacedF, 50); // 12-36 in
  assert.equal(placementTemp({ airTempF: 40, minDimIn: 36 }).asPlacedF, 45); // 36-72 in
  assert.equal(placementTemp({ airTempF: 40, minDimIn: 72 }).asPlacedF, 40); // over 72 in
  assert.equal(placementTemp({ airTempF: 40, minDimIn: 100 }).asPlacedF, 40);
});

test('Table 3.1 line 2-4：拌和时气温分档 30 / 0 °F 是闭区间，跨过去就进下一行', () => {
  // 气温 31 °F（above 30）→ 出机 60 °F（<12 in）
  assert.equal(placementTemp({ airTempF: 31, minDimIn: 6 }).asMixedF, 60);
  // 气温 30 °F（0 to 30）→ 65 °F
  assert.equal(placementTemp({ airTempF: 30, minDimIn: 6 }).asMixedF, 65);
  // 气温 0 °F（0 to 30）→ 65 °F
  assert.equal(placementTemp({ airTempF: 0, minDimIn: 24 }).asMixedF, 60);
  // 气温 -1 °F（below 0）→ 65 °F（24 in 档）
  assert.equal(placementTemp({ airTempF: -1, minDimIn: 24 }).asMixedF, 65);
  // 极寒 + 大截面：70 / 65 / 60 / 55 分档
  assert.equal(placementTemp({ airTempF: -20, minDimIn: 80 }).asMixedF, 55);
  assert.equal(placementTemp({ airTempF: -20, minDimIn: 80 }).asPlacedF, 40);
});

test('placementTemp 返回带出处的可展示字段', () => {
  const r = placementTemp({ airTempF: 25, minDimIn: 10 });
  assert.equal(r.band, 'lt12');
  assert.equal(r.bandLabel, 'Under 12 in (300 mm)');
  assert.equal(r.source, 'ACI 306R-16 Table 3.1');
});

// ---------- Table 3.1 line 5：保护结束后的允许降温 ----------

test('Table 3.1 line 5：允许降温 50 / 40 / 30 / 20 °F 按截面分档', () => {
  assert.equal(maxDropF(6).dropF, 50);
  assert.equal(maxDropF(12).dropF, 40);
  assert.equal(maxDropF(24).dropF, 40);
  assert.equal(maxDropF(36).dropF, 30);
  assert.equal(maxDropF(72).dropF, 20);
  assert.equal(maxDropF(120).dropF, 20);
});

// ---------- Table 8.8：养护/保温天数 ----------

test('Table 8.8：50% 强度、水泥 I 型、70 °F 养护 4 天', () => {
  assert.deepEqual(
    { days: curingDays({ strengthPct: 50, cementType: 'I', cureTempF: 70 }).days },
    { days: 4 },
  );
  assert.equal(curingDays({ strengthPct: 50, cementType: 'I', cureTempF: 50 }).days, 6);
  assert.equal(curingDays({ strengthPct: 50, cementType: 'II', cureTempF: 50 }).days, 9);
  assert.equal(curingDays({ strengthPct: 50, cementType: 'III', cureTempF: 70 }).days, 3);
});

test('Table 8.8：65 / 85 / 95% 三档逐格核对', () => {
  assert.equal(curingDays({ strengthPct: 65, cementType: 'I', cureTempF: 70 }).days, 8);
  assert.equal(curingDays({ strengthPct: 65, cementType: 'III', cureTempF: 50 }).days, 5);
  assert.equal(curingDays({ strengthPct: 85, cementType: 'II', cureTempF: 50 }).days, 28);
  assert.equal(curingDays({ strengthPct: 85, cementType: 'III', cureTempF: 70 }).days, 12);
  assert.equal(curingDays({ strengthPct: 95, cementType: 'I', cureTempF: 70 }).days, 23);
  assert.equal(curingDays({ strengthPct: 95, cementType: 'III', cureTempF: 50 }).days, 26);
});

test('表上没有的档位一律拒绝，不插值编数', () => {
  assert.throws(() => curingDays({ strengthPct: 60, cementType: 'I', cureTempF: 70 }), /50 \/ 65 \/ 85 \/ 95/);
  assert.throws(() => curingDays({ strengthPct: 50, cementType: 'IV', cureTempF: 70 }), /I, II or III/);
  assert.throws(() => curingDays({ strengthPct: 50, cementType: 'I', cureTempF: 55 }), /50 or 70/);
});

// ---------- Table 5.7.2.3：拆模目标小时 ----------

test('竖向侧模与拱心：12 h / 14 d / 7 d', () => {
  assert.equal(stripTargetHours({ element: 'wall' }).hours, 12);
  assert.equal(stripTargetHours({ element: 'column', liveOverDead: true }).hours, 12);
  assert.equal(stripTargetHours({ element: 'beamSide' }).hours, 12);
  assert.equal(stripTargetHours({ element: 'archCenter' }).hours, 336);
  assert.equal(stripTargetHours({ element: 'archCenter', liveOverDead: true }).hours, 168);
});

test('搁栅/梁/主梁拱腹：净跨 10 ft 与 20 ft 是两个闭区间端点', () => {
  assert.equal(stripTargetHours({ element: 'joistSoffit', spanFt: 9.9 }).hours, 168);
  assert.equal(stripTargetHours({ element: 'joistSoffit', spanFt: 10 }).hours, 336);
  assert.equal(stripTargetHours({ element: 'joistSoffit', spanFt: 20 }).hours, 336);
  assert.equal(stripTargetHours({ element: 'joistSoffit', spanFt: 20.1 }).hours, 504);
  // 施工活载大于恒载那三列：4 / 7 / 14 天
  assert.equal(stripTargetHours({ element: 'joistSoffit', spanFt: 9.9, liveOverDead: true }).hours, 96);
  assert.equal(stripTargetHours({ element: 'joistSoffit', spanFt: 15, liveOverDead: true }).hours, 168);
  assert.equal(stripTargetHours({ element: 'joistSoffit', spanFt: 30, liveOverDead: true }).hours, 336);
});

test('单向板：4 / 7 / 10 天；活载大于恒载时 3 / 4 / 7 天', () => {
  assert.equal(stripTargetHours({ element: 'oneWaySlab', spanFt: 9 }).hours, 96);
  assert.equal(stripTargetHours({ element: 'oneWaySlab', spanFt: 10 }).hours, 168);
  assert.equal(stripTargetHours({ element: 'oneWaySlab', spanFt: 20 }).hours, 168);
  assert.equal(stripTargetHours({ element: 'oneWaySlab', spanFt: 21 }).hours, 240);
  assert.equal(stripTargetHours({ element: 'oneWaySlab', spanFt: 9, liveOverDead: true }).hours, 72);
  assert.equal(stripTargetHours({ element: 'oneWaySlab', spanFt: 21, liveOverDead: true }).hours, 168);
});

test('未纳入的对象明确报错，不静默降级', () => {
  assert.throws(() => stripTargetHours({ element: 'panJoist' }), /Unknown element/);
  assert.throws(() => stripTargetHours({ element: 'twoWaySlab' }), /Unknown element/);
  assert.equal(ELEMENTS.joistSoffit.kind, 'span');
});

// ---------- 50 °F 基准温度累计小时 ----------

test('fractionAbove：两端都过线 / 都不过线 / 单端穿越（线性插值）', () => {
  assert.equal(fractionAbove(60, 62), 1);
  assert.equal(fractionAbove(40, 38), 0);
  assert.equal(fractionAbove(45, 55), 0.5);
  assert.equal(fractionAbove(55, 45), 0.5);
  assert.equal(fractionAbove(45, 65), 0.75); // 从 45 升到 65，1/4 处过线 → 3/4 在线上
  assert.equal(fractionAbove(65, 45), 0.75); // 从 65 降到 45，3/4 处才过线 → 3/4 在线上
  assert.equal(fractionAbove(50, 50), 1);
});

test('warmHours：全冷为 0，全暖按时长累加，穿越段按比例', () => {
  assert.equal(warmHours([40, 40, 40]), 0);
  assert.equal(warmHours([60, 60, 60, 60]), 3);
  assert.equal(warmHours([60, 60], { dtHours: 2 }), 2);
  assert.equal(warmHours([45, 55]), 0.5);
  assert.ok(Math.abs(warmHours([30, 60, 30]) - 2 / 3) < 1e-12); // 降段 1/3 + 升段 1/3
  assert.equal(warmHours([62, 62, 62], { thresholdF: 60 }), 2);
});

test('warmHours 拒绝空序列与坏采样间隔', () => {
  assert.throws(() => warmHours([]), /Temperature series is empty/);
  assert.throws(() => warmHours([50, 60], { dtHours: 0 }), /Sample interval must be positive/);
  assert.throws(() => warmHours([50, 'x']), /non-numeric/);
});

// ---------- 拆模就绪时刻 ----------

test('全 60 °F 的墙：12 小时就能拆，落在当天 12:00Z', () => {
  const temps = Array.from({ length: 25 }, () => 60);
  const r = stripReady({ startISO: '2026-06-01T00:00:00Z', tempsF: temps, element: 'wall' });
  assert.equal(r.readyAtISO, '2026-06-01T12:00:00.000Z');
  assert.equal(r.targetHours, 12);
  assert.equal(r.waitHours, 12);
  assert.equal(r.source, 'ACI 347R-14 Table 5.7.2.3');
});

test('冷夜热昼交替：24 段各有一半过 50 °F，正好凑满 12 h', () => {
  const temps = [];
  for (let i = 0; i < 13; i++) {
    temps.push(44);
    temps.push(56);
  }
  const r = stripReady({ startISO: '2026-11-20T00:00:00Z', tempsF: temps, element: 'wall' });
  assert.equal(r.readyAtISO, '2026-11-21T00:00:00.000Z');
  assert.equal(r.accumulatedHours, 12);
});

test('冷天不够就明说还差多少，不给一个假的日期', () => {
  const temps = [55, 55, 55, 55, 55, 55, ...Array.from({ length: 20 }, () => 45)];
  const r = stripReady({ startISO: '2026-12-10T00:00:00Z', tempsF: temps, element: 'wall' });
  assert.equal(r.readyAtISO, null);
  assert.equal(Math.round(r.accumulatedHours * 10) / 10, 5.5);
  assert.equal(Math.round(r.remainingHours * 10) / 10, 6.5);
});

test('单向板 96 h：50 °F 以上累计满 96 小时才给时间', () => {
  const temps = Array.from({ length: 120 }, () => 60);
  const r = stripReady({
    startISO: '2026-07-04T08:00:00Z',
    tempsF: temps,
    element: 'oneWaySlab',
    spanFt: 9,
  });
  assert.equal(r.targetHours, 96);
  assert.equal(r.readyAtISO, '2026-07-08T08:00:00.000Z');
});

test('同一份温度记录，日历天数相同但拆模结果不同：冷天的 5 天不如暖天的 3 天', () => {
  const warm = Array.from({ length: 121 }, () => 65);
  const cold = Array.from({ length: 121 }, () => 48); // 5 天全在 48 °F，累计 0 小时
  const a = stripReady({ startISO: '2026-10-01T00:00:00Z', tempsF: warm, element: 'oneWaySlab', spanFt: 9 });
  const b = stripReady({ startISO: '2026-10-01T00:00:00Z', tempsF: cold, element: 'oneWaySlab', spanFt: 9 });
  assert.equal(a.readyAtISO, '2026-10-05T00:00:00.000Z'); // 96 h = 4 天
  assert.equal(b.readyAtISO, null);
  assert.equal(b.accumulatedHours, 0);
});

// ---------- 展示与换算 ----------

test('humanHours：48 h 以下给小时，超过给天+小时', () => {
  assert.equal(humanHours(12), '12 h');
  assert.equal(humanHours(48), '2 d');
  assert.equal(humanHours(336), '14 d');
  assert.equal(humanHours(50), '2 d 2 h');
  assert.throws(() => humanHours(-1), /must not be negative/);
});

test('°F/°C 互转与分档函数', () => {
  assert.equal(toC(50), 10);
  assert.equal(toC(32), 0);
  assert.equal(toF(10), 50);
  assert.equal(bandOf(11).key, 'lt12');
  assert.equal(bandOf(12).key, '12to36');
  assert.equal(spanBandOf(21), 2);
  assert.throws(() => bandOf(0), /must be positive/);
  assert.throws(() => spanBandOf(0), /must be positive/);
});

test('数据表结构自洽：Table 8.8 四行 × 两温度档 × 三水泥', () => {
  assert.deepEqual(Object.keys(CURE_TABLE).map(Number), [50, 65, 85, 95]);
  for (const pct of [50, 65, 85, 95]) {
    for (const t of [50, 70]) {
      assert.equal(CURE_TABLE[pct][t].length, 3);
    }
  }
  assert.equal(SOURCE_NOTES.length, 4);
});
