'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { computePayroll, reconcilePay, round2, shiftSegments } = require('../src/overtime.js');

/** 构造班次：从 start 起工作 hours 小时 */
function mk(date, hours, opts = {}) {
  const start = opts.start || '08:00';
  const [h, m] = start.split(':').map(Number);
  const totalEnd = h * 60 + m + Math.round(hours * 60);
  const eh = Math.floor((totalEnd % 1440) / 60);
  const em = totalEnd % 60;
  return {
    date,
    start,
    end: `${String(eh).padStart(2, '0')}:${String(em).padStart(2, '0')}`,
    unpaidMinutes: opts.unpaid || 0,
    tags: opts.tags || [],
    ...(opts.durationMinutes ? { durationMinutes: opts.durationMinutes } : {}),
  };
}

function job(over = {}) {
  return { rate: 20, jurisdiction: 'federal', workweekStart: 1, ...over };
}

function due(shifts, j) {
  return computePayroll(shifts, j).totals.due;
}
function prem(shifts, j) {
  return computePayroll(shifts, j).totals.premium;
}
function hrs(shifts, j) {
  return computePayroll(shifts, j).totals.hours;
}

// ---------------------------------------------------------------- 1. 联邦 40h
test('联邦：整 40 小时无加班', () => {
  const s = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'].map((d) => mk(d, 8));
  assert.equal(hrs(s, job()), 40);
  assert.equal(prem(s, job()), 0);
  assert.equal(due(s, job()), 800);
});

test('联邦：41 小时 → 1 小时溢价', () => {
  const s = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10'].map((d) => mk(d, 8)).concat(mk('2026-12-11', 9));
  assert.equal(prem(s, job()), 10);
  assert.equal(due(s, job()), 830);
});

test('联邦：45 小时', () => {
  const s = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10'].map((d) => mk(d, 8)).concat(mk('2026-12-11', 13));
  assert.equal(hrs(s, job()), 45);
  assert.equal(prem(s, job()), 50);
  assert.equal(due(s, job()), 950);
});

test('联邦：周六加班 48 小时', () => {
  const s = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'].map((d) => mk(d, 8)).concat(mk('2026-12-12', 8));
  assert.equal(prem(s, job()), 80);
  assert.equal(due(s, job()), 1040);
});

test('联邦：双周 80 小时（各自 40）', () => {
  const s = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'].map((d) => mk(d, 8));
  assert.equal(due(s, job()), 1600);
});

test('联邦：双周 84 小时（各自 42）', () => {
  const base = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'].map((d) => mk(d, 8));
  const s = base.concat(mk('2026-12-12', 2), mk('2026-12-19', 2));
  assert.equal(prem(s, job()), 40);
  assert.equal(due(s, job()), 1720);
});

test('跨午夜班次按工作周正确拆分（周日 22:00 → 周一 06:00）', () => {
  const s = [mk('2026-12-06', 8, { start: '22:00' })];
  const r = computePayroll(s, job());
  assert.equal(r.weeks.length, 2);
  assert.equal(r.weeks[0].hours, 2);
  assert.equal(r.weeks[1].hours, 6);
});

test('联邦：41.25 小时（含 15 分钟）', () => {
  const s = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'].map((d) => mk(d, 8.25));
  assert.equal(hrs(s, job()), 41.25);
  assert.equal(prem(s, job()), 12.5);
  assert.equal(due(s, job()), 837.5);
});

// ------------------------------------------------------- 2. 加权常规费率
test('夜班津贴 2/h × 8 小时，45 小时', () => {
  const j = job({ differentials: { night: 2 } });
  const s = ['2026-12-08', '2026-12-09', '2026-12-10'].map((d) => mk(d, 8))
    .concat(mk('2026-12-07', 8, { tags: ['night'] }), mk('2026-12-11', 13));
  const r = computePayroll(s, j);
  assert.equal(r.totals.differentialPay, 16);
  assert.equal(r.totals.regularRate, 20.36);
  assert.equal(r.totals.premium, 50.89);
  assert.equal(r.totals.due, 966.89);
});

test('周末津贴 1/h × 4 小时，44 小时', () => {
  const j = job({ differentials: { weekend: 1 } });
  const s = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'].map((d) => mk(d, 8))
    .concat(mk('2026-12-12', 4, { tags: ['weekend'] }));
  const r = computePayroll(s, j);
  assert.equal(r.totals.regularRate, 20.09);
  assert.equal(r.totals.premium, 40.18);
  assert.equal(r.totals.due, 924.18);
});

test('非自由裁量奖金 100 摊入常规费率（45 小时）', () => {
  const j = job({ bonusPerPeriod: 100 });
  const s = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10'].map((d) => mk(d, 8)).concat(mk('2026-12-11', 13));
  const r = computePayroll(s, j);
  assert.equal(r.totals.regularRate, 22.22);
  assert.equal(r.totals.premium, 55.56);
  assert.equal(r.totals.due, 1055.56);
});

test('奖金 52 在整 40 小时：抬升费率但不产生溢价', () => {
  const j = job({ bonusPerPeriod: 52 });
  const s = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'].map((d) => mk(d, 8));
  const r = computePayroll(s, j);
  assert.equal(r.totals.regularRate, 21.3);
  assert.equal(r.totals.premium, 0);
  assert.equal(r.totals.due, 852);
});

test('未配置津贴的标签被忽略', () => {
  const s = ['2026-12-08', '2026-12-09', '2026-12-10'].map((d) => mk(d, 8))
    .concat(mk('2026-12-07', 8, { tags: ['night'] }), mk('2026-12-11', 13));
  const r = computePayroll(s, job());
  assert.equal(r.totals.differentialPay, 0);
  assert.equal(r.totals.due, 950);
});

test('加班小时本身带津贴时抬高溢价（13 小时夜班 3/h）', () => {
  const j = job({ differentials: { night: 3 } });
  const s = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10'].map((d) => mk(d, 8))
    .concat(mk('2026-12-11', 13, { tags: ['night'] }));
  const r = computePayroll(s, j);
  assert.equal(r.totals.differentialPay, 39);
  assert.equal(r.totals.premium, 52.17);
  assert.equal(r.totals.due, 991.17);
});

test('津贴与奖金同时摊入（44 小时）', () => {
  const j = job({ differentials: { weekend: 2 }, bonusPerPeriod: 88 });
  const s = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'].map((d) => mk(d, 8))
    .concat(mk('2026-12-12', 4, { tags: ['weekend'] }));
  const r = computePayroll(s, j);
  assert.equal(r.totals.regularRate, 22.18);
  assert.equal(r.totals.premium, 44.36);
  assert.equal(r.totals.due, 1020.36);
});

test('零工时不出除零，金额为 0', () => {
  const r = computePayroll([], job());
  assert.equal(r.totals.hours, 0);
  assert.equal(r.totals.regularRate, 0);
  assert.equal(r.totals.due, 0);
});

test('40 小时 + 200 奖金：费率抬升但无溢价', () => {
  const j = job({ bonusPerPeriod: 200 });
  const s = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'].map((d) => mk(d, 8));
  const r = computePayroll(s, j);
  assert.equal(r.totals.regularRate, 25);
  assert.equal(r.totals.due, 1000);
});

test('双周各 45 小时 + 每周 50 奖金', () => {
  const j = job({ bonusPerPeriod: 50 });
  const s = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18']
    .map((d, i) => mk(d, i === 4 || i === 9 ? 13 : 8));
  const r = computePayroll(s, j);
  assert.equal(r.weeks.length, 2);
  assert.equal(r.totals.due, 2005.56);
});

// ---------------------------------------------------------------- 3. 加州
test('加州：单日 10 小时（周 42）', () => {
  const s = [mk('2026-12-07', 10)].concat(['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'].map((d) => mk(d, 8)));
  assert.equal(prem(s, job({ jurisdiction: 'CA' })), 20);
  assert.equal(due(s, job({ jurisdiction: 'CA' })), 860);
});

test('加州：单日 12 小时（周 44）', () => {
  const s = [mk('2026-12-07', 12)].concat(['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'].map((d) => mk(d, 8)));
  assert.equal(prem(s, job({ jurisdiction: 'CA' })), 40);
  assert.equal(due(s, job({ jurisdiction: 'CA' })), 920);
});

test('加州：单日 13 小时（>12 段双倍）', () => {
  const s = [mk('2026-12-07', 13)].concat(['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'].map((d) => mk(d, 8)));
  assert.equal(prem(s, job({ jurisdiction: 'CA' })), 60);
  assert.equal(due(s, job({ jurisdiction: 'CA' })), 960);
});

test('加州：单日 14 小时', () => {
  const s = [mk('2026-12-07', 14)].concat(['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'].map((d) => mk(d, 8)));
  assert.equal(prem(s, job({ jurisdiction: 'CA' })), 80);
  assert.equal(due(s, job({ jurisdiction: 'CA' })), 1000);
});

test('加州：连续第 7 天（7×8=56）', () => {
  const s = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'].map((d) => mk(d, 8));
  assert.equal(prem(s, job({ jurisdiction: 'CA' })), 160);
  assert.equal(due(s, job({ jurisdiction: 'CA' })), 1280);
});

test('加州：第 7 天 10 小时', () => {
  const s = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12'].map((d) => mk(d, 8)).concat(mk('2026-12-13', 10));
  assert.equal(prem(s, job({ jurisdiction: 'CA' })), 200);
  assert.equal(due(s, job({ jurisdiction: 'CA' })), 1360);
});

test('加州：5×9 小时（每日 1 小时日加班）', () => {
  const s = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'].map((d) => mk(d, 9));
  assert.equal(prem(s, job({ jurisdiction: 'CA' })), 50);
  assert.equal(due(s, job({ jurisdiction: 'CA' })), 950);
});

test('加州：日加班 + 夜班津贴按加权费率', () => {
  const j = job({ jurisdiction: 'CA', differentials: { night: 2 } });
  const s = [mk('2026-12-07', 10, { tags: ['night'] })].concat(['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'].map((d) => mk(d, 8)));
  const r = computePayroll(s, j);
  assert.equal(r.totals.differentialPay, 20);
  assert.equal(r.totals.regularRate, 20.48);
  assert.equal(r.totals.premium, 20.48);
  assert.equal(r.totals.due, 880.48);
});

// ------------------------------------------------------------- 4. 8/80 医院
test('8/80：14 天 ×8 小时 = 112', () => {
  const s = Array.from({ length: 14 }, (_, i) => mk(`2026-12-${String(7 + i).padStart(2, '0')}`, 8));
  assert.equal(prem(s, job({ jurisdiction: 'hospital880' })), 320);
  assert.equal(due(s, job({ jurisdiction: 'hospital880' })), 2560);
});

test('8/80：14 天 ×10 小时 = 140', () => {
  const s = Array.from({ length: 14 }, (_, i) => mk(`2026-12-${String(7 + i).padStart(2, '0')}`, 10));
  assert.equal(prem(s, job({ jurisdiction: 'hospital880' })), 600);
  assert.equal(due(s, job({ jurisdiction: 'hospital880' })), 3400);
});

test('8/80：恰好 80 小时', () => {
  const s = Array.from({ length: 10 }, (_, i) => mk(`2026-12-${String(7 + i).padStart(2, '0')}`, 8));
  assert.equal(prem(s, job({ jurisdiction: 'hospital880' })), 0);
  assert.equal(due(s, job({ jurisdiction: 'hospital880' })), 1600);
});

test('8/80：81 小时', () => {
  const s = Array.from({ length: 10 }, (_, i) => mk(`2026-12-${String(7 + i).padStart(2, '0')}`, 8)).concat(mk('2026-12-17', 1));
  assert.equal(prem(s, job({ jurisdiction: 'hospital880' })), 10);
  assert.equal(due(s, job({ jurisdiction: 'hospital880' })), 1630);
});

test('8/80：单日 9 小时（周期未满 80）', () => {
  const s = [mk('2026-12-07', 9)];
  assert.equal(prem(s, job({ jurisdiction: 'hospital880' })), 10);
  assert.equal(due(s, job({ jurisdiction: 'hospital880' })), 190);
});

// ------------------------------------------------------- 5. AK / NV / CO
test('阿拉斯加：5×9 小时（日 >8 为 1.5 倍）', () => {
  const s = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'].map((d) => mk(d, 9));
  assert.equal(prem(s, job({ jurisdiction: 'AK' })), 50);
  assert.equal(due(s, job({ jurisdiction: 'AK' })), 950);
});

test('阿拉斯加：5×8.5 小时', () => {
  const s = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'].map((d) => mk(d, 8.5));
  assert.equal(prem(s, job({ jurisdiction: 'AK' })), 25);
  assert.equal(due(s, job({ jurisdiction: 'AK' })), 875);
});

test('内华达：时薪 12 低于 1.5×最低工资 → 日规则生效', () => {
  const j = job({ jurisdiction: 'NV', rate: 12, minWage: 12 });
  const s = [mk('2026-12-07', 12)].concat(['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'].map((d) => mk(d, 7)));
  assert.equal(prem(s, j), 24);
  assert.equal(due(s, j), 504);
});

test('内华达：时薪 20 高于阈值 → 日规则不生效', () => {
  const j = job({ jurisdiction: 'NV', rate: 20, minWage: 12 });
  const s = [mk('2026-12-07', 12)].concat(['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'].map((d) => mk(d, 7)));
  assert.equal(prem(s, j), 0);
  assert.equal(due(s, j), 800);
});

test('科罗拉多：单日 13 小时（>12 为 1.5 倍）', () => {
  const j = job({ jurisdiction: 'CO' });
  const s = [mk('2026-12-07', 13)].concat(['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'].map((d) => mk(d, 8)));
  assert.equal(prem(s, j), 50);
  assert.equal(due(s, j), 950);
});

test('科罗拉多：单日 12 小时整（不触发日规则）', () => {
  const j = job({ jurisdiction: 'CO' });
  const s = [mk('2026-12-07', 12)].concat(['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'].map((d) => mk(d, 8)));
  assert.equal(prem(s, j), 40);
  assert.equal(due(s, j), 920);
});

// ------------------------------------------------------------- 6. 时间处理
test('跨午夜 22:00–06:00 = 8 小时，分两天', () => {
  const segs = shiftSegments(mk('2026-12-07', 8, { start: '22:00' }));
  assert.equal(segs.length, 2);
  assert.equal(segs[0].minutes, 120);
  assert.equal(segs[1].minutes, 360);
});

test('跨午夜扣 30 分钟无薪休息 = 7.5 小时', () => {
  const segs = shiftSegments(mk('2026-12-07', 8, { start: '22:00', unpaid: 30 }));
  assert.equal(segs.reduce((a, b) => a + b.minutes, 0), 450);
});

test('夏令时跳变：用 durationMinutes 覆盖钟面时长', () => {
  const s = [mk('2026-03-08', 8, { start: '23:00', durationMinutes: 420 })];
  assert.equal(hrs(s, job()), 7);
});

test('无薪休息大于班次长度时归零，不出现负数', () => {
  const segs = shiftSegments(mk('2026-12-07', 4, { unpaid: 600 }));
  assert.equal(segs.length, 0);
});

test('起止时间相同视为 24 小时连班', () => {
  const segs = shiftSegments(mk('2026-12-07', 24, { start: '22:00' }));
  assert.equal(segs.reduce((a, b) => a + b.minutes, 0), 1440);
});

test('跨周班次不影响每周工时归属', () => {
  const s = [mk('2026-12-07', 8), mk('2026-12-06', 8, { start: '22:00' })];
  const r = computePayroll(s, job());
  assert.equal(r.weeks[0].hours, 2);
  assert.equal(r.weeks[1].hours, 14);
});

// ---------------------------------------------------------------- 7. 工资单对账
test('对账：相符', () => {
  const r = reconcilePay(950, 950);
  assert.equal(r.status, 'match');
  assert.equal(r.diff, 0);
});

test('对账：少付 150', () => {
  const r = reconcilePay(950, 800);
  assert.equal(r.status, 'underpaid');
  assert.equal(r.diff, 150);
});

test('对账：多付 50', () => {
  const r = reconcilePay(950, 1000);
  assert.equal(r.status, 'overpaid');
  assert.equal(r.diff, -50);
});

test('已付加班溢价抵扣（45 小时，已付 30）', () => {
  const j = job({ otPremiumAlreadyPaid: 30 });
  const s = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10'].map((d) => mk(d, 8)).concat(mk('2026-12-11', 13));
  const r = computePayroll(s, j);
  assert.equal(r.totals.premium, 20);
  assert.equal(r.totals.due, 920);
});

test('金额保留到分', () => {
  const j = job({ differentials: { night: 2 } });
  const s = ['2026-12-08', '2026-12-09', '2026-12-10'].map((d) => mk(d, 8))
    .concat(mk('2026-12-07', 8, { tags: ['night'] }), mk('2026-12-11', 13));
  const r = computePayroll(s, j);
  assert.equal(round2(r.totals.due), 966.89);
  assert.equal(String(r.totals.due).split('.')[1].length, 2);
});
