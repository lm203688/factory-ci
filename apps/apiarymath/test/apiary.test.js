'use strict';

const test = require('node:test');
const assert = require('node:assert');
const A = require('../src/apiary.js');

// ---------- 单日积温 ----------
test('单日积温：20/10 °C 基准 5 → 10', () => {
  assert.strictEqual(A.dayDegrees(20, 10, 5), 10);
});

test('单日积温：均温刚好等于基准时记 0', () => {
  assert.strictEqual(A.dayDegrees(8, 2, 5), 0);
});

test('单日积温：低于基准记 0，不出现负积温', () => {
  assert.strictEqual(A.dayDegrees(6, 2, 5), 0);
});

test('单日积温：默认基准为 5 °C', () => {
  assert.strictEqual(A.dayDegrees(30, 10), 15);
});

test('单日积温：最高温小于最低温直接抛错', () => {
  assert.throws(() => A.dayDegrees(5, 10), /must be >= tMinC/);
});

test('单日积温：非数字输入抛错', () => {
  assert.throws(() => A.dayDegrees('abc', 3), /must be a number/);
});

test('单日积温：超出 −60..60 范围抛错', () => {
  assert.throws(() => A.dayDegrees(70, 20), /out of range/);
});

// ---------- 日期算术 ----------
test('日期：闰年 2-28 加一天落到 2-29', () => {
  assert.strictEqual(A.addDays('2028-02-28', 1), '2028-02-29');
});

test('日期：闰年 2-29 加一天落到 3-01', () => {
  assert.strictEqual(A.addDays('2028-02-29', 1), '2028-03-01');
});

test('日期：跨年加一天', () => {
  assert.strictEqual(A.addDays('2026-12-31', 1), '2027-01-01');
});

test('日期：跨年天数差为 1', () => {
  assert.strictEqual(A.diffDays('2026-12-31', '2027-01-01'), 1);
});

test('日期：往回去 21 天', () => {
  assert.strictEqual(A.addDays('2026-11-10', -21), '2026-10-20');
});

test('日期：不存在的日期被拒（2-30）', () => {
  assert.throws(() => A.parseDate('2026-02-30'), /invalid calendar date/);
});

test('日期：格式不对被拒', () => {
  assert.throws(() => A.parseDate('2026/02/01'), /YYYY-MM-DD/);
});

// ---------- 积温累积 ----------
test('累积积温：两天分别 10 与 7.5，总量 17.5', () => {
  const acc = A.accumulateGdd([
    { date: '2026-04-01', tMaxC: 20, tMinC: 10 },
    { date: '2026-04-02', tMaxC: 15, tMinC: 10 },
  ]);
  assert.strictEqual(acc.total, 17.5);
  assert.strictEqual(acc.days, 2);
  assert.strictEqual(acc.start, '2026-04-01');
  assert.strictEqual(acc.end, '2026-04-02');
});

test('累积积温：乱序输入按日期排序后累加', () => {
  const acc = A.accumulateGdd([
    { date: '2026-04-03', tMaxC: 20, tMinC: 10 },
    { date: '2026-04-01', tMaxC: 12, tMinC: 6 },
    { date: '2026-04-02', tMaxC: 16, tMinC: 8 },
  ]);
  assert.strictEqual(acc.points[0].date, '2026-04-01');
  assert.strictEqual(acc.points[0].cumulative, 4);
  assert.strictEqual(acc.total, 4 + 7 + 10);
});

test('累积积温：重复日期抛错（避免把同一天算两次）', () => {
  assert.throws(
    () => A.accumulateGdd([
      { date: '2026-04-01', tMaxC: 20, tMinC: 10 },
      { date: '2026-04-01', tMaxC: 18, tMinC: 8 },
    ]),
    /duplicate/
  );
});

test('累积积温：空序列抛错', () => {
  assert.throws(() => A.accumulateGdd([]), /empty/);
});

// ---------- 花期波段 ----------
test('花期：99.9 GDD 仍是开花前', () => {
  assert.strictEqual(A.flowPhase(99.9).id, 'pre');
});

test('花期：100 GDD 进入早花期', () => {
  assert.strictEqual(A.flowPhase(100).id, 'early');
});

test('花期：250 GDD 进入主花期', () => {
  assert.strictEqual(A.flowPhase(250).id, 'main');
});

test('花期：450 GDD 进入中期', () => {
  assert.strictEqual(A.flowPhase(450).id, 'mid');
});

test('花期：700 GDD 进入后期', () => {
  assert.strictEqual(A.flowPhase(700).id, 'late');
});

test('花期：950 GDD 进入花后', () => {
  assert.strictEqual(A.flowPhase(950).id, 'post');
});

test('花期：负积温抛错', () => {
  assert.throws(() => A.flowPhase(-1), /must be >= 0/);
});

// ---------- 检查节奏 ----------
test('检查：主花期最后检查 05-01 → 05-08', () => {
  const r = A.nextInspection({ lastDate: '2026-05-01', phaseId: 'main' });
  assert.strictEqual(r.dueDate, '2026-05-08');
  assert.strictEqual(r.days, 7);
});

test('检查：加了继箱压到 5 天', () => {
  const r = A.nextInspection({ lastDate: '2026-05-01', phaseId: 'main', superAdded: true });
  assert.strictEqual(r.dueDate, '2026-05-06');
  assert.strictEqual(r.days, 5);
});

test('检查：非花期 14 天', () => {
  assert.strictEqual(A.nextInspection({ lastDate: '2026-03-01', phaseId: 'pre' }).days, 14);
});

test('检查：越冬前拉长到 21 天', () => {
  assert.strictEqual(A.nextInspection({ lastDate: '2026-11-01', phaseId: 'post' }).days, 21);
});

test('检查：未知花期抛错', () => {
  assert.throws(() => A.nextInspection({ lastDate: '2026-05-01', phaseId: 'nope' }), /unknown phase/);
});

test('到期判定：正好到日子算 due', () => {
  const r = A.inspectionDue({ lastDate: '2026-05-01', today: '2026-05-08', phaseId: 'main' });
  assert.strictEqual(r.status, 'due');
  assert.strictEqual(r.overdueDays, 0);
});

test('到期判定：晚 3 天算 overdue', () => {
  const r = A.inspectionDue({ lastDate: '2026-05-01', today: '2026-05-11', phaseId: 'main' });
  assert.strictEqual(r.status, 'overdue');
  assert.strictEqual(r.overdueDays, 3);
});

test('到期判定：还没到算 ok 且逾期为 0', () => {
  const r = A.inspectionDue({ lastDate: '2026-05-01', today: '2026-05-05', phaseId: 'main' });
  assert.strictEqual(r.status, 'ok');
  assert.strictEqual(r.overdueDays, 0);
});

// ---------- 分蜂风险 ----------
test('分蜂：10 框 + 雄蜂出房 = 高风险，窗口 3 天', () => {
  const r = A.swarmRisk({ frames: 10, dronesSeen: true, daysSinceLastInspection: 5 });
  assert.strictEqual(r.score, 75);
  assert.strictEqual(r.tier, 'high');
  assert.strictEqual(r.windowDays, 3);
});

test('分蜂：6 框 + 久未检查 = watch', () => {
  const r = A.swarmRisk({ frames: 6, dronesSeen: false, daysSinceLastInspection: 12 });
  assert.strictEqual(r.score, 31);
  assert.strictEqual(r.tier, 'watch');
});

test('分蜂：4 框无雄蜂 = 低风险', () => {
  const r = A.swarmRisk({ frames: 4, daysSinceLastInspection: 7 });
  assert.strictEqual(r.tier, 'low');
  assert.strictEqual(r.score, 0);
});

test('分蜂：失王把分数拉回 watch（不减到负）', () => {
  const r = A.swarmRisk({ frames: 9, dronesSeen: true, queenright: false, daysSinceLastInspection: 5 });
  assert.strictEqual(r.score, 55);
  assert.strictEqual(r.tier, 'watch');
});

test('分蜂：框数超范围抛错', () => {
  assert.throws(() => A.swarmRisk({ frames: 50 }), /out of range/);
});

// ---------- 取蜜 ----------
test('取蜜：主花期有存蜜，按 10% 留框（10 框留 1）', () => {
  const r = A.harvestPlan({ phaseId: 'main', supersFilled: 3, frames: 10 });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.leaveFrames, 1);
});

test('取蜜：花后不给取', () => {
  const r = A.harvestPlan({ phaseId: 'post', supersFilled: 4, frames: 12 });
  assert.strictEqual(r.ok, false);
  assert.match(r.advice, /Forage is over/);
});

test('取蜜：花期太早不给取', () => {
  assert.strictEqual(A.harvestPlan({ phaseId: 'early', supersFilled: 2 }).ok, false);
});

test('取蜜：继箱空着不给取', () => {
  assert.strictEqual(A.harvestPlan({ phaseId: 'mid', supersFilled: 0 }).ok, false);
});

test('取蜜：大群至少留 1 框（10% 向上取整后不小于 1）', () => {
  const r = A.harvestPlan({ phaseId: 'mid', supersFilled: 2, frames: 6 });
  assert.strictEqual(r.leaveFrames, 1);
});

// ---------- 越冬 ----------
test('越冬：连续 5 天日均 <12 °C，起点是第一天', () => {
  const r = A.winterStart([
    { date: '2026-11-01', tMaxC: 10, tMinC: 2 },
    { date: '2026-11-02', tMaxC: 10, tMinC: 2 },
    { date: '2026-11-03', tMaxC: 10, tMinC: 2 },
    { date: '2026-11-04', tMaxC: 10, tMinC: 2 },
    { date: '2026-11-05', tMaxC: 10, tMinC: 2 },
  ]);
  assert.strictEqual(r.date, '2026-11-01');
});

test('越冬：中间暖一天就打断连续窗口', () => {
  const r = A.winterStart([
    { date: '2026-11-01', tMaxC: 10, tMinC: 2 },
    { date: '2026-11-02', tMaxC: 10, tMinC: 2 },
    { date: '2026-11-03', tMaxC: 20, tMinC: 12 },
    { date: '2026-11-04', tMaxC: 10, tMinC: 2 },
    { date: '2026-11-05', tMaxC: 10, tMinC: 2 },
  ]);
  assert.strictEqual(r.date, null);
});

test('越冬：不够 5 天不给结论', () => {
  const r = A.winterStart([{ date: '2026-11-01', tMaxC: 5, tMinC: 0 }]);
  assert.strictEqual(r.date, null);
  assert.match(r.reason, /not enough days/);
});

test('越冬：喂糖截止日 = 越冬起点前 21 天', () => {
  const d = A.feedDeadline('2026-11-10');
  assert.strictEqual(d.date, '2026-10-20');
  assert.strictEqual(d.leadDays, 21);
});

test('越冬：跨年边界（12-20 往前 21 天落到 11-29）', () => {
  assert.strictEqual(A.addDays('2026-12-20', -21), '2026-11-29');
});

// ---------- 摘要 ----------
test('摘要：一句话里带累计积温与波段名', () => {
  const s = A.seasonSummary([
    { date: '2026-04-01', tMaxC: 20, tMinC: 10 },
    { date: '2026-04-02', tMaxC: 24, tMinC: 14 },
  ]);
  assert.strictEqual(s.gdd, 24);
  assert.strictEqual(s.phaseId, 'pre');
  assert.match(s.caption, /24 GDD/);
});
