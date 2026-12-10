'use strict';

const test = require('node:test');
const assert = require('node:assert');
const A = require('../src/aligner.js');

const H = 3600000;
const M = 60000;

function sess(startIso, hours) {
  const startMs = Date.parse(startIso);
  return { startMs, endMs: startMs + hours * H };
}

test('parseISO：合法与非法日期', () => {
  assert.strictEqual(A.parseISO('2026-12-09'), Date.UTC(2026, 11, 9));
  assert.throws(() => A.parseISO('2026-13-01'));
  assert.throws(() => A.parseISO('2026-12-9'));
  assert.throws(() => A.parseISO('2027-02-29'));
});

test('闰年：2028-02-29 合法，2028-02-28+1 落到 29 日', () => {
  assert.strictEqual(A.toISO(A.parseISO('2028-02-29')), '2028-02-29');
  assert.strictEqual(A.addDays('2028-02-28', 1), '2028-02-29');
  assert.strictEqual(A.addDays('2027-02-28', 1), '2027-03-01');
});

test('月末：2026-01-31 + 28 天 = 2026-02-28', () => {
  assert.strictEqual(A.addDays('2026-01-31', 28), '2026-02-28');
  assert.strictEqual(A.addDays('2026-03-01', -1), '2026-02-28');
});

test('daysBetween：跨年与负数', () => {
  assert.strictEqual(A.daysBetween('2026-12-31', '2027-01-01'), 1);
  assert.strictEqual(A.daysBetween('2027-01-01', '2026-12-31'), -1);
  assert.strictEqual(A.daysBetween('2026-12-01', '2027-01-10'), 40);
});

test('dayBounds：上海普通一天 24 小时', () => {
  const b = A.dayBounds('2026-12-09', 'Asia/Shanghai');
  assert.strictEqual(b.hours, 24);
  assert.strictEqual(b.startUtc, Date.UTC(2026, 11, 8, 16));
  assert.strictEqual(b.endUtc, Date.UTC(2026, 11, 9, 16));
});

test('dayBounds：美东春季跳表当天只有 23 小时', () => {
  const b = A.dayBounds('2026-03-08', 'America/New_York');
  assert.strictEqual(b.hours, 23);
  assert.strictEqual(b.startUtc, Date.UTC(2026, 2, 8, 5));
  assert.strictEqual(b.endUtc, Date.UTC(2026, 2, 9, 4));
});

test('dayBounds：美东秋季回拨当天有 25 小时', () => {
  const b = A.dayBounds('2026-11-01', 'America/New_York');
  assert.strictEqual(b.hours, 25);
});

test('wornMinutes：区间交集与嵌套', () => {
  const s = [sess('2026-12-09T00:00:00Z', 10)];
  assert.strictEqual(A.wornMinutes(s, Date.parse('2026-12-09T02:00:00Z'), Date.parse('2026-12-09T05:00:00Z')), 180);
  assert.strictEqual(A.wornMinutes(s, Date.parse('2026-12-09T00:00:00Z'), Date.parse('2026-12-09T10:00:00Z')), 600);
  assert.strictEqual(A.wornMinutes(s, Date.parse('2026-12-09T11:00:00Z'), Date.parse('2026-12-09T12:00:00Z')), 0);
});

test('dailyWorn：跨午夜自动拆两段（上海）', () => {
  const s = [sess('2026-12-09T14:00:00Z', 4)]; // 22:00 → 次日 02:00 本地
  const rows = A.dailyWorn(s, ['2026-12-09', '2026-12-10'], 'Asia/Shanghai', 22);
  assert.strictEqual(rows[0].minutes, 120);
  assert.strictEqual(rows[1].minutes, 120);
});

test('dailyWorn：春季 23 小时日戴满 = 100%', () => {
  const b = A.dayBounds('2026-03-08', 'America/New_York');
  const s = [{ startMs: b.startUtc, endMs: b.endUtc }];
  const rows = A.dailyWorn(s, ['2026-03-08'], 'America/New_York', 22);
  assert.strictEqual(rows[0].minutes, 1380);
  assert.strictEqual(rows[0].pct, 100);
  assert.strictEqual(rows[0].met, true);
});

test('dailyWorn：秋季 25 小时日戴满 = 1500 分钟', () => {
  const b = A.dayBounds('2026-11-01', 'America/New_York');
  const s = [{ startMs: b.startUtc, endMs: b.endUtc }];
  const rows = A.dailyWorn(s, ['2026-11-01'], 'America/New_York', 22);
  assert.strictEqual(rows[0].minutes, 1500);
});

test('dailyWorn：11 小时 vs 22 小时目标 = 50%', () => {
  const s = [{ startMs: Date.UTC(2026, 11, 8, 16), endMs: Date.UTC(2026, 11, 8, 16) + 11 * H }];
  const rows = A.dailyWorn(s, ['2026-12-09'], 'Asia/Shanghai', 22);
  assert.strictEqual(rows[0].pct, 50);
  assert.strictEqual(rows[0].met, false);
});

test('dailyWorn：超额佩戴封顶 100%', () => {
  const s = [{ startMs: Date.UTC(2026, 11, 8, 16), endMs: Date.UTC(2026, 11, 9, 15) }];
  const rows = A.dailyWorn(s, ['2026-12-09'], 'Asia/Shanghai', 22);
  assert.strictEqual(rows[0].pct, 100);
});

test('averagePct：多日平均保留一位小数', () => {
  const rows = [{ pct: 100 }, { pct: 50 }, { pct: 90 }];
  assert.strictEqual(A.averagePct(rows), 80);
});

test('streak：末尾连续达标才计数', () => {
  assert.strictEqual(A.streak([{ met: true }, { met: false }, { met: true }, { met: true }]), 2);
  assert.strictEqual(A.streak([{ met: false }]), 0);
  assert.strictEqual(A.streak([{ met: true }, { met: true }]), 2);
});

test('backfillNeeded：补到目标，不超发', () => {
  assert.strictEqual(A.backfillNeeded({ minutes: 600 }, 22), 720);
  assert.strictEqual(A.backfillNeeded({ minutes: 1400 }, 22), 0);
});

test('remainingWearWindow：上海 20:00 还剩 4 小时', () => {
  const r = A.remainingWearWindow(Date.UTC(2026, 11, 9, 12), 'Asia/Shanghai');
  assert.strictEqual(r.date, '2026-12-09');
  assert.strictEqual(r.remainingMinutes, 240);
  assert.strictEqual(r.remainingHours, 4);
});

test('trayDates：10 天一副 × 4', () => {
  assert.deepStrictEqual(A.trayDates('2026-12-01', 10, 4), ['2026-12-01', '2026-12-11', '2026-12-21', '2026-12-31']);
});

test('trayDates：7 天一副跨月', () => {
  assert.deepStrictEqual(A.trayDates('2026-12-28', 7, 3), ['2026-12-28', '2027-01-04', '2027-01-11']);
});

test('trayDates：间隔必须为正', () => {
  assert.throws(() => A.trayDates('2026-12-01', 0, 3));
});

test('trayIndexOn：启用日当天是第 1 副，满 10 天进第 2 副', () => {
  assert.strictEqual(A.trayIndexOn('2026-12-01', '2026-12-01', 10), 1);
  assert.strictEqual(A.trayIndexOn('2026-12-09', '2026-12-01', 10), 1);
  assert.strictEqual(A.trayIndexOn('2026-12-10', '2026-12-01', 10), 1);
  assert.strictEqual(A.trayIndexOn('2026-12-11', '2026-12-01', 10), 2);
});

test('trayIndexOn：早于启用日返回 0', () => {
  assert.strictEqual(A.trayIndexOn('2026-11-30', '2026-12-01', 10), 0);
});

test('trayIndexOn：超过方案副数按上限封顶', () => {
  assert.strictEqual(A.trayIndexOn('2027-06-01', '2026-12-01', 10, 14), 14);
});

test('revisePlan：按时更换漂移 0', () => {
  const r = A.revisePlan({ startDate: '2026-12-01', intervalDays: 10, changes: [{ trayIndex: 2, changedOn: '2026-12-11' }] });
  assert.strictEqual(r.rows[0].driftDays, 0);
  assert.strictEqual(r.rows[0].expected, '2026-12-11');
  assert.strictEqual(r.next.length, 0);
});

test('revisePlan：晚换 2 天，剩余日期整体后移', () => {
  const r = A.revisePlan({
    startDate: '2026-12-01',
    intervalDays: 10,
    changes: [{ trayIndex: 2, changedOn: '2026-12-13' }],
    remainingTrays: 2,
  });
  assert.strictEqual(r.rows[0].driftDays, 2);
  assert.deepStrictEqual(r.next, ['2026-12-23', '2027-01-02']);
  assert.strictEqual(r.anchor, '2026-12-13');
});

test('revisePlan：早换 1 天', () => {
  const r = A.revisePlan({ startDate: '2026-12-01', intervalDays: 10, changes: [{ trayIndex: 2, changedOn: '2026-12-10' }] });
  assert.strictEqual(r.rows[0].driftDays, -1);
});

test('projectedFinish：100% 依从不顺延', () => {
  const r = A.projectedFinish('2027-01-02', 10, 3, 100);
  assert.strictEqual(r.date, '2027-02-01');
  assert.strictEqual(r.slipDays, 0);
});

test('projectedFinish：80% 依从要顺延', () => {
  const r = A.projectedFinish('2027-01-02', 10, 3, 80);
  assert.strictEqual(r.slipDays, 6);
  assert.strictEqual(r.date, '2027-02-07');
});

test('dailyWorn：无佩戴返回全 0 且不达标', () => {
  const rows = A.dailyWorn([], ['2026-12-09'], 'Asia/Shanghai', 22);
  assert.strictEqual(rows[0].minutes, 0);
  assert.strictEqual(rows[0].pct, 0);
  assert.strictEqual(rows[0].met, false);
});

test('时区边界：悉尼的“今天”比 UTC 早 11 小时', () => {
  const p = A.remainingWearWindow(Date.UTC(2026, 11, 8, 16), 'Australia/Sydney');
  assert.strictEqual(p.date, '2026-12-09');
  assert.ok(p.remainingMinutes > 0);
});
