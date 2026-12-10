'use strict';

const test = require('node:test');
const assert = require('node:assert');
const V = require('../src/vax.js');

const BIRTH = '2026-01-05';

test('犬核心系列：6 周起、最后一剂正好 16 周', () => {
  const doses = V.primarySeries(BIRTH, V.RULES.dogCore);
  assert.strictEqual(doses[0], '2026-02-16');
  assert.strictEqual(doses[doses.length - 1], '2026-04-27');
  assert.strictEqual(V.daysBetween(BIRTH, doses[0]), 42);
  assert.strictEqual(V.daysBetween(BIRTH, doses[doses.length - 1]), 112);
});

test('犬核心系列：6 剂，间隔不短于 2 周', () => {
  const doses = V.primarySeries(BIRTH, V.RULES.dogCore);
  assert.strictEqual(doses.length, 6);
  for (let i = 1; i < doses.length; i++) {
    assert.ok(V.daysBetween(doses[i - 1], doses[i]) >= 14, `间隔过短：${doses[i - 1]} → ${doses[i]}`);
  }
});

test('猫核心系列：最后一剂也是 16 周，间隔不短于 3 周', () => {
  const doses = V.primarySeries(BIRTH, V.RULES.catCore);
  assert.strictEqual(doses[doses.length - 1], '2026-04-27');
  assert.strictEqual(doses.length, 4);
  for (let i = 1; i < doses.length; i++) {
    assert.ok(V.daysBetween(doses[i - 1], doses[i]) >= 21);
  }
});

test('FeLV：8 周起，12 周收尾', () => {
  const doses = V.primarySeries(BIRTH, V.RULES.felv);
  assert.strictEqual(doses[0], '2026-03-02');
  assert.strictEqual(doses[doses.length - 1], '2026-03-30');
  assert.strictEqual(doses.length, 2);
});

test('狂犬：12 周起，16 周收尾，只两剂', () => {
  const doses = V.primarySeries(BIRTH, V.RULES.rabies);
  assert.deepStrictEqual(doses, ['2026-03-30', '2026-04-27']);
});

test('幼年系列：闰日出生仍按 112 天算 16 周', () => {
  const doses = V.primarySeries('2028-02-29', V.RULES.dogCore);
  assert.strictEqual(V.daysBetween('2028-02-29', doses[doses.length - 1]), 112);
});

test('1 年加强：最后一剂 +52 周', () => {
  const b = V.boosterAfter('2026-04-27', V.RULES.dogCore);
  assert.strictEqual(b.firstBooster, '2027-04-26');
  assert.strictEqual(b.revaccEveryYears, 3);
});

test('此后周期：犬 3 年、FeLV 1 年', () => {
  assert.strictEqual(V.RULES.dogCore.revaccYears, 3);
  assert.strictEqual(V.RULES.felv.revaccYears, 1);
});

test('狂犬有效期：1 年与 3 年', () => {
  assert.strictEqual(V.rabiesExpiry('2026-12-09', 1), '2027-12-09');
  assert.strictEqual(V.rabiesExpiry('2026-12-09', 3), '2029-12-09');
});

test('狂犬有效期：非法年数必须抛错', () => {
  assert.throws(() => V.rabiesExpiry('2026-12-09', 2));
  assert.throws(() => V.rabiesExpiry('2026-12-09', 0));
});

test('addMonths：1-31 + 1 月收成 2-28（平年）', () => {
  assert.strictEqual(V.addMonths('2026-01-31', 1), '2026-02-28');
});

test('addMonths：1-31 + 1 月收成 2-29（闰年）', () => {
  assert.strictEqual(V.addMonths('2028-01-31', 1), '2028-02-29');
});

test('addMonths：12-31 + 1 月跨年', () => {
  assert.strictEqual(V.addMonths('2026-12-31', 1), '2027-01-31');
});

test('addYears：2-29 加一年落到 2-28', () => {
  assert.strictEqual(V.addYears('2028-02-29', 1), '2029-02-28');
});

test('addDays：跨年边界', () => {
  assert.strictEqual(V.addDays('2026-12-31', 1), '2027-01-01');
  assert.strictEqual(V.addDays('2027-01-01', -1), '2026-12-31');
});

test('dueStatus：逾期 10 天', () => {
  assert.deepStrictEqual(V.dueStatus('2026-11-29', '2026-12-09'), { state: 'overdue', days: 10 });
});

test('dueStatus：12 天内到期算 due', () => {
  assert.deepStrictEqual(V.dueStatus('2026-12-21', '2026-12-09'), { state: 'due', days: 12 });
});

test('dueStatus：30 天正好算 due', () => {
  assert.deepStrictEqual(V.dueStatus('2027-01-08', '2026-12-09'), { state: 'due', days: 30 });
});

test('dueStatus：31 天算 upcoming', () => {
  assert.deepStrictEqual(V.dueStatus('2027-01-09', '2026-12-09'), { state: 'upcoming', days: 31 });
});

test('幼犬驱虫：2 周龄起每 2 周一次', () => {
  const plan = V.dewormPlan(BIRTH, 6);
  assert.deepStrictEqual(plan, [
    '2026-01-19',
    '2026-02-02',
    '2026-02-16',
    '2026-03-02',
    '2026-03-16',
    '2026-03-30',
  ]);
});

test('幼犬驱虫：12 周后转每月一次', () => {
  const plan = V.dewormPlan(BIRTH, 9);
  assert.strictEqual(plan.length, 9);
  assert.strictEqual(plan[6], '2026-04-30');
  assert.strictEqual(plan[7], '2026-05-30');
  assert.strictEqual(plan[8], '2026-06-30');
});

test('幼犬驱虫：所有间隔不超过 1 个月', () => {
  const plan = V.dewormPlan(BIRTH, 9);
  for (let i = 1; i < plan.length; i++) {
    assert.ok(V.daysBetween(plan[i - 1], plan[i]) <= 31, `间隔过长：${plan[i - 1]} → ${plan[i]}`);
  }
});

test('成年驱虫：季度 90 天、心丝虫按月', () => {
  assert.strictEqual(V.adultDewormNext('2026-12-01', 'quarterly'), '2027-03-01');
  assert.strictEqual(V.adultDewormNext('2026-12-01', 'monthly'), '2027-01-01');
});

test('时间线：按到期日升序', () => {
  const pet = {
    vaccines: {
      dogCore: { lastDate: '2024-06-01' },
      rabies: { lastDate: '2026-05-01', years: 1 },
    },
    dewormLast: '2026-11-20',
    dewormKind: 'monthly',
  };
  const line = V.timeline(pet, '2026-12-09');
  assert.strictEqual(line[0].key, 'deworm');
  assert.strictEqual(line[0].due, '2026-12-20');
  assert.strictEqual(line[1].key, 'rabies');
  assert.strictEqual(line[1].due, '2027-05-01');
  assert.strictEqual(line[2].key, 'dogCore');
  assert.strictEqual(line[2].due, '2027-06-01');
});

test('时间线：逾期项标 overdue 且带天数', () => {
  const line = V.timeline({ vaccines: { dogCore: { lastDate: '2023-11-01' } } }, '2026-12-09');
  assert.strictEqual(line[0].state, 'overdue');
  assert.strictEqual(line[0].days, 38);
});

test('时间线：没有记录就返回空，不猜', () => {
  assert.deepStrictEqual(V.timeline({}, '2026-12-09'), []);
});

test('每条规则都带公开指南出处', () => {
  for (const [key, rule] of Object.entries(V.RULES)) {
    assert.ok(rule.citation && rule.citation.length > 8, `${key} 缺出处`);
  }
});

test('parseISO：非法日期抛错', () => {
  assert.throws(() => V.parseISO('2026-02-30'));
  assert.throws(() => V.parseISO('2026/01/01'));
});

test('daysBetween：负数与零', () => {
  assert.strictEqual(V.daysBetween('2026-12-09', '2026-12-09'), 0);
  assert.strictEqual(V.daysBetween('2026-12-09', '2026-12-01'), -8);
});
