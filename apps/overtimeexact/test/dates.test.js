'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { addDays, startOfWeekISO, hoursOf, isValidDate, isValidTime } = require('../src/dates.js');

test('addDays 跨月、跨年', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29'); // 闰年
  assert.equal(addDays('2026-12-07', 6), '2026-12-13');
});

test('startOfWeekISO 周起始日为周日', () => {
  // 2026-12-09 是周三
  assert.equal(startOfWeekISO('2026-12-09', 0), '2026-12-06');
});

test('startOfWeekISO 周起始日为周一', () => {
  assert.equal(startOfWeekISO('2026-12-09', 1), '2026-12-07');
});

test('startOfWeekISO 周日当天归入本周', () => {
  assert.equal(startOfWeekISO('2026-12-06', 0), '2026-12-06');
  assert.equal(startOfWeekISO('2026-12-06', 1), '2026-11-30');
});

test('startOfWeekISO 跨月边界', () => {
  assert.equal(startOfWeekISO('2027-01-01', 1), '2026-12-28');
});

test('hoursOf 普通班次扣无薪休息', () => {
  assert.equal(hoursOf({ start: '09:00', end: '17:30', unpaidMinutes: 30 }), 8);
});

test('hoursOf 跨午夜', () => {
  assert.equal(hoursOf({ start: '22:00', end: '06:30', unpaidMinutes: 30 }), 8);
});

test('hoursOf 整 24 小时视为 24 而非 0', () => {
  assert.equal(hoursOf({ start: '08:00', end: '08:00', unpaidMinutes: 0 }), 24);
});

test('isValidDate 拒绝 2026-02-30 与格式错', () => {
  assert.equal(isValidDate('2026-02-30'), false);
  assert.equal(isValidDate('2026-2-3'), false);
  assert.equal(isValidDate('2026-12-09'), true);
});

test('isValidTime 拒绝 24:00 与 25:61', () => {
  assert.equal(isValidTime('24:00'), false);
  assert.equal(isValidTime('25:61'), false);
  assert.equal(isValidTime('23:59'), true);
});
