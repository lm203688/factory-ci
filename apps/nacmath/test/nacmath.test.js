import test from 'node:test';
import assert from 'node:assert/strict';
import { nacCircuit, battery, totalCurrent, awgInfo, DEVICE_LIBRARY, STANDARD_BATTERY_AH } from '../src/nacmath.js';

test('golden 1: 10 horns + 4 strobes on 14 AWG 250 ft, one branch', () => {
  const devices = [
    { kind: 'horn', qty: 10, mA: 40 },
    { kind: 'strobe', qty: 4, mA: 60 },
  ];
  const r = nacCircuit({ devices, awg: 14, feet: 250, branches: 1 });
  assert.equal(r.runMa, 640);
  assert.ok(Math.abs(r.dropV - 0.982) < 0.005, 'drop ' + r.dropV);
  assert.ok(Math.abs(r.dropPct - 4.09) < 0.05, 'pct ' + r.dropPct);
  assert.equal(r.pass, true);
});

test('golden 2: battery for 120 mA standby 24 h + 1.2 A alarm 5 min', () => {
  const r = battery({ standbyMa: 120, standbyHours: 24, alarmMa: 1200, alarmMinutes: 5 });
  assert.ok(Math.abs(r.requiredAh - 3.725) < 0.01, 'required ' + r.requiredAh);
  assert.ok(Math.abs(r.withMarginAh - 4.47) < 0.01, 'margin ' + r.withMarginAh);
  assert.equal(r.nextStandardAh, 4);
  assert.equal(r.recommendedAh, 7);
});

test('golden 3: 18 AWG 500 ft at 1.5 A fails the 10 % allowance', () => {
  const devices = [{ kind: 'combo', qty: 13, mA: 110 }, { kind: 'strobe', qty: 1, mA: 60 }];
  const r = nacCircuit({ devices, awg: 18, feet: 500, branches: 1 });
  assert.ok(r.dropV > 11, 'drop ' + r.dropV);
  assert.equal(r.pass, false);
  assert.match(r.verdict, /Over the 10/);
});

test('branching splits the drop', () => {
  const devices = [{ kind: 'combo', qty: 6, mA: 110 }];
  const one = nacCircuit({ devices, awg: 16, feet: 300, branches: 1 });
  const two = nacCircuit({ devices, awg: 16, feet: 300, branches: 2 });
  assert.ok(Math.abs(one.dropV / 2 - two.dropV) < 0.01);
});

test('awg table matches NEC values', () => {
  assert.equal(awgInfo(12).ohmsPer1000ft, 1.93);
  assert.equal(awgInfo(14).ohmsPer1000ft, 3.07);
  assert.equal(awgInfo(16).ohmsPer1000ft, 4.89);
  assert.equal(awgInfo(18).ohmsPer1000ft, 7.77);
  assert.throws(() => awgInfo(10));
});

test('inrush is tracked separately from operating current', () => {
  const devices = [{ kind: 'combo', qty: 4, mA: 110, inrushMa: 300 }];
  const c = totalCurrent(devices);
  assert.equal(c.runMa, 440);
  assert.equal(c.inrushMa, 1200);
});

test('guards reject impossible runs', () => {
  assert.throws(() => nacCircuit({ devices: [], awg: 14, feet: 0, branches: 1 }), /Run length/);
  assert.throws(() => nacCircuit({ devices: [], awg: 14, feet: 100, branches: 9 }), /Branches/);
  assert.throws(() => nacCircuit({ devices: [], aww: 14, feet: 100, branches: 1 }), /Wire size/);
});

test('battery guards', () => {
  assert.throws(() => battery({ standbyMa: 100, standbyHours: 0, alarmMa: 1000, alarmMinutes: 5 }), /Standby hours/);
  assert.throws(() => battery({ standbyMa: 100, standbyHours: 24, alarmMa: 0, alarmMinutes: 5 }), /currents/);
});

test('library currents are sane', () => {
  const horns = DEVICE_LIBRARY.find((d) => d.kind === 'horn');
  const strobes = DEVICE_LIBRARY.find((d) => d.kind === 'strobe');
  assert.ok(horns.mA > 0 && horns.mA < 200);
  assert.ok(strobes.mA > 0 && strobes.mA < 200);
  assert.deepEqual(STANDARD_BATTERY_AH.slice(0, 4), [4, 7, 12, 26]);
});
