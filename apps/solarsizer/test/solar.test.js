'use strict';
const test = require('node:test');
const assert = require('node:assert');
const S = require('../src/solar.js');

const LOADS = [
  { name: 'Fridge', w: 60, qty: 1, h: 8, duty: 2 / 3 },
  { name: 'LED lights', w: 10, qty: 4, h: 5, duty: 1 },
];

test('single device energy uses duty cycle', () => {
  assert.strictEqual(S.deviceWh({ w: 60, qty: 1, h: 8, duty: 2 / 3 }), 320);
  assert.strictEqual(S.deviceWh({ w: 10, qty: 4, h: 5 }), 200);
});

test('daily energy sums the load list', () => {
  assert.strictEqual(S.dailyWh(LOADS), 520);
});

test('peak watts ignores hours and duty', () => {
  assert.strictEqual(S.peakWatts(LOADS), 100);
});

test('array watts rounds up to 10 W steps', () => {
  assert.strictEqual(S.arrayWatts(520, 3.5), 200);
  assert.strictEqual(S.arrayWatts(520, 0), 0);
});

test('battery kWh honours depth of discharge and inverter loss', () => {
  assert.ok(Math.abs(S.batteryKwh(520, 2) - 2.311111111) < 1e-6);
  assert.ok(Math.abs(S.batteryKwh(520, 2, 0.8) - 1.444444444) < 1e-6);
});

test('battery amp hours convert by system voltage', () => {
  assert.ok(Math.abs(S.batteryAh(2.31, 12) - 192.5) < 1e-9);
  assert.strictEqual(S.batteryAh(2.31, 0), 0);
});

test('charge controller snaps to a standard size', () => {
  assert.strictEqual(S.controllerAmps(200, 24), 15);
  assert.strictEqual(S.controllerAmps(400, 24), 25);
});

test('inverter snaps to a standard size', () => {
  assert.strictEqual(S.inverterWatts(400), 500);
  assert.strictEqual(S.inverterWatts(1800), 2500);
});

test('autonomy days reads back the same battery math', () => {
  assert.strictEqual(Math.round(S.autonomyDays(2.3111111111111113, 520) * 10) / 10, 2);
});

test('sizeSystem returns a coherent package', () => {
  const r = S.sizeSystem({ loads: LOADS, psh: 3.5, autonomy: 2, volts: 24 });
  assert.strictEqual(r.dailyWh, 520);
  assert.strictEqual(r.peakWatts, 100);
  assert.strictEqual(r.arrayWatts, 200);
  assert.strictEqual(r.batteryKwh, 2.31);
  assert.strictEqual(r.batteryAh, 96);
  assert.strictEqual(r.controllerAmps, 15);
  assert.strictEqual(r.inverterWatts, 300);
  assert.strictEqual(r.autonomyDays, 2);
  assert.ok(r.notes.some((n) => n.includes('oversized')));
});

test('empty load list is reported, not silently zeroed', () => {
  const r = S.sizeSystem({ loads: [], psh: 3.5, autonomy: 2, volts: 24 });
  assert.strictEqual(r.dailyWh, 0);
  assert.strictEqual(r.arrayWatts, 0);
  assert.ok(r.notes.some((n) => n.includes('at least one load')));
});

test('low winter sun triggers a warning', () => {
  const r = S.sizeSystem({ loads: LOADS, psh: 2, autonomy: 2, volts: 24 });
  assert.ok(r.notes.some((n) => n.includes('under 2.5')));
});

test('large array current warns about splitting controllers', () => {
  const big = S.arrayWatts(20000, 3.5);
  const r = S.sizeSystem({ loads: [{ w: 4000, qty: 1, h: 10 }], psh: 3.5, autonomy: 2, volts: 24 });
  assert.ok(big >= 7600);
  assert.ok(r.controllerAmps <= 100);
});

test('lithium depth of discharge shrinks the bank', () => {
  const lead = S.sizeSystem({ loads: LOADS, psh: 3.5, autonomy: 2, volts: 24, dod: 0.5 });
  const li = S.sizeSystem({ loads: LOADS, psh: 3.5, autonomy: 2, volts: 24, dod: 0.8 });
  assert.ok(li.batteryKwh < lead.batteryKwh);
});
