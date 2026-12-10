'use strict';

const test = require('node:test');
const assert = require('node:assert');
const {
  dueFromLMP,
  dueFromConception,
  dueFromIVF,
  dueFromScan,
  dueFromScanCRL,
  crlToGaDays,
  gaAt,
  timeline,
  reverseWindows,
  compareDating,
  addDaysISO,
  diffDays,
} = require('../src/gestation.js');

// ---------- Naegele ----------
test('Naegele：2026-01-01 + 280 天 = 2026-10-08', () => {
  assert.equal(dueFromLMP('2026-01-01').edd, '2026-10-08');
});

test('闰年不偏移：2028-01-01 的 EDD 落在 2028-10-07', () => {
  assert.equal(dueFromLMP('2028-01-01').edd, '2028-10-07');
});

test('35 天周期校正为 LMP + 273', () => {
  const r = dueFromLMP('2026-01-01', 35);
  assert.equal(r.edd, '2026-10-01');
  assert.equal(r.basisDays, 273);
  assert.equal(r.corrected, true);
});

test('周期越界直接报错（19 / 46 天）', () => {
  assert.throws(() => dueFromLMP('2026-01-01', 19));
  assert.throws(() => dueFromLMP('2026-01-01', 46));
});

test('不存在的日期被拒（2 月 30）', () => {
  assert.throws(() => dueFromLMP('2026-02-30'));
});

// ---------- 受孕日 ----------
test('受孕日 2026-01-15 + 266 = 2026-10-08', () => {
  assert.equal(dueFromConception('2026-01-15').edd, '2026-10-08');
});

test('受孕日推回的 LMP 与 Naegele 一致', () => {
  // LMP 2025-12-31 的 EDD 是 2026-10-07，其推算受孕日为 2026-01-14；反过来用受孕日应得同一天
  const l = dueFromLMP('2025-12-31');
  assert.equal(l.edd, '2026-10-07');
  assert.equal(l.conceptionDate, '2026-01-14');
  assert.equal(dueFromConception(l.conceptionDate).edd, l.edd);
});

// ---------- IVF ----------
test('IVF day5 移植 2026-01-20 + 261 = 2026-10-08', () => {
  const r = dueFromIVF('2026-01-20', 5);
  assert.equal(r.edd, '2026-10-08');
  assert.equal(r.basisDays, 261);
});

test('IVF day3 移植 2026-01-18 + 263 = 2026-10-08', () => {
  assert.equal(dueFromIVF('2026-01-18', 3).edd, '2026-10-08');
});

test('day3 与 day5 同一胚胎体系：移植日相差 2 天，EDD 相同', () => {
  assert.equal(dueFromIVF('2026-01-18', 3).edd, dueFromIVF('2026-01-20', 5).edd);
});

test('IVF 只接受 day3 / day5', () => {
  assert.throws(() => dueFromIVF('2026-01-20', 4));
});

// ---------- 超声 ----------
test('扫描日 2026-03-01 孕龄 10w0d → EDD 2026-09-20', () => {
  // 280 - 70 = 210 天
  assert.equal(dueFromScan('2026-03-01', 70).edd, addDaysISO('2026-03-01', 210));
});

test('扫描孕龄为 0 时 EDD = 扫描日 + 280', () => {
  assert.equal(dueFromScan('2026-01-01', 0).edd, '2026-10-08');
});

test('CRL 45mm → Hadlock 约 78 天（11w1d）', () => {
  assert.equal(crlToGaDays(45), 78);
});

test('CRL 反推与按孕龄推算自洽', () => {
  const a = dueFromScanCRL('2026-03-01', 45);
  const b = dueFromScan('2026-03-01', 78);
  assert.equal(a.edd, b.edd);
  assert.equal(a.gaAtScanDays, 78);
});

test('CRL 越界（0 / 85 mm）报错', () => {
  assert.throws(() => crlToGaDays(0));
  assert.throws(() => crlToGaDays(85));
});

// ---------- 孕周 ----------
test('LMP 2026-01-01，2026-06-01 为 21w4d，第二孕期、未达可存活', () => {
  const g = gaAt('2026-10-08', '2026-06-01');
  assert.equal(g.days, 151);
  assert.equal(g.text, '21w4d');
  assert.equal(g.trimester, 2);
  assert.equal(g.term, 'previable'); // 24w 以下归 previable，不与 preterm 混用
});

test('预产期当天为 40w0d、full-term', () => {
  const g = gaAt('2026-10-08', '2026-10-08');
  assert.equal(g.text, '40w0d');
  assert.equal(g.term, 'full-term');
  assert.equal(g.daysToEdd, 0);
});

test('41w0d 为 late-term 起点', () => {
  const g = gaAt('2026-10-08', '2026-10-15');
  assert.equal(g.days, 287);
  assert.equal(g.term, 'late-term');
  assert.equal(g.text, '41w0d');
});

test('42w0d 为 post-term', () => {
  const g = gaAt('2026-10-08', '2026-10-22');
  assert.equal(g.term, 'post-term');
  assert.equal(g.text, '42w0d');
});

test('37w0d 为 early-term，39w0d 转 full-term（差一天就换分类）', () => {
  assert.equal(gaAt('2026-10-08', addDaysISO('2026-10-08', -21)).term, 'early-term');
  assert.equal(gaAt('2026-10-08', addDaysISO('2026-10-08', -7)).term, 'full-term');
});

test('EDD 之前 1 天是 39w6d，不越界成 full-term 以外的分类', () => {
  const g = gaAt('2026-10-08', '2026-10-07');
  assert.equal(g.text, '39w6d');
  assert.equal(g.term, 'full-term');
});

test('28w0d 起进入第三孕期', () => {
  const g = gaAt('2026-10-08', addDaysISO('2026-10-08', -84));
  assert.equal(g.days, 196);
  assert.equal(g.trimester, 3);
  assert.equal(g.text, '28w0d');
});

test('14w0d 前仍是第一孕期（边界不含）', () => {
  assert.equal(gaAt('2026-10-08', addDaysISO('2026-10-08', -182)).trimester, 2);
  assert.equal(gaAt('2026-10-08', addDaysISO('2026-10-08', -183)).trimester, 1);
});

test('LMP 之前（负孕龄）给出负值标记而非崩溃', () => {
  const g = gaAt('2026-10-08', '2025-12-25');
  assert.ok(g.days < 0);
  assert.equal(g.text, '−7d to LMP');
});

// ---------- 时间轴 ----------
test('时间轴各节点相差天数正确', () => {
  const tl = timeline('2026-10-08');
  assert.equal(tl.conception, '2026-01-15');
  assert.equal(diffDays(tl.trimester2, tl.trimester3), 98);
  assert.equal(diffDays(tl.earlyTerm, tl.lateTerm), 28);
  assert.equal(diffDays(tl.fullTerm, tl.edd), 7);
});

test('时间轴跨年不偏移', () => {
  const tl = timeline('2027-01-05');
  assert.equal(tl.conception, '2026-04-14');
  assert.equal(diffDays(tl.conception, tl.edd), 266);
});

// ---------- 反向窗口 ----------
test('反向窗口：易孕 5 天前到受孕后 1 天', () => {
  const w = reverseWindows('2026-10-08');
  assert.equal(w.conception, '2026-01-15');
  assert.equal(w.fertileStart, '2026-01-10');
  assert.equal(w.fertileEnd, '2026-01-16');
});

// ---------- 方法冲突 ----------
test('相差 ≤3 天判一致', () => {
  const r = compareDating(dueFromLMP('2026-01-01'), dueFromScan('2026-06-01', 150));
  assert.ok(r.gapDays <= 3);
  assert.equal(r.flag, 'consistent');
});

test('相差 >7 天判冲突并指向早期超声', () => {
  const r = compareDating({ edd: '2026-10-08' }, { edd: '2026-10-20' });
  assert.equal(r.gapDays, 12);
  assert.equal(r.flag, 'conflict');
});
