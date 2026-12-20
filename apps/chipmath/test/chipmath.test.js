'use strict';

const test = require('node:test');
const assert = require('node:assert');
const C = require('../src/chipmath.js');

test('rpm from surface speed (inch)', () => {
  assert.equal(C.rpmFromSurfaceSpeed(400, 0.5), 3056); // 4800 / 1.5708
  assert.equal(C.rpmFromSurfaceSpeed(300, 0.75), 1528); // 3600 / 2.3562
  assert.equal(C.rpmFromSurfaceSpeed(100, 1), 382); // 1200 / 3.1416
  assert.equal(C.rpmFromSurfaceSpeed(650, 0.125), 19863);
});

test('surface speed from rpm (inch)', () => {
  assert.equal(C.surfaceSpeed(3000, 0.5), 392.7);
  assert.equal(C.surfaceSpeed(1000, 1), 261.8);
});

test('feed rate and per-rev feed', () => {
  assert.equal(C.feedRateIpm(3000, 0.005, 3), 45);
  assert.equal(C.feedRateIpm(1528, 0.002, 4), 12.2);
  assert.equal(C.feedPerRev(0.004, 2), 0.008);
  assert.equal(C.chipLoadFromFeed(45, 3000, 3), 0.005);
  assert.equal(C.chipLoadFromFeed(12.2, 1528, 4), 0.002);
});

test('material removal rate', () => {
  assert.equal(C.mrrIn3Min(0.5, 0.25, 45), 5.625);
  assert.equal(C.mrrIn3Min(0.1, 1.0, 20), 2);
});

test('spindle power from specific cutting energy', () => {
  assert.equal(C.spindleHp(5.625, 'aluminum'), 2.11); // 5.625*0.30/0.8
  assert.equal(C.spindleHp(5.625, 'mildSteel'), 7.73); // 5.625*1.10/0.8
  assert.equal(C.spindleHp(5.625, 'aluminum', 1), 1.69);
  assert.throws(() => C.spindleHp(5.625, 'unobtanium'), /unknown material/);
  assert.throws(() => C.spindleHp(5.625, 'aluminum', 1.2), /efficiency/);
});

test('engagement angle geometry', () => {
  assert.equal(C.engagementAngleDeg(0.25, 0.5), 90); // half radial -> acos(0)
  assert.equal(C.engagementAngleDeg(0.5, 0.5), 180); // full slot
  assert.equal(C.engagementAngleDeg(0.125, 0.5), 60); // acos(0.5)
  assert.equal(C.engagementAngleDeg(0.1, 0.5), 53.1);
  assert.throws(() => C.engagementAngleDeg(0.6, 0.5), /cannot exceed/);
});

test('tap drill: metric and inch 75% thread', () => {
  assert.equal(C.tapDrill(6, 1.0, 'metric'), 5);
  assert.equal(C.tapDrill(8, 1.25, 'metric'), 6.75);
  assert.equal(C.tapDrill(0.25, 20, 'inch'), 0.1851); // 0.25 - 1.299/20
  assert.equal(C.tapDrill(0.375, 16, 'inch'), 0.2938); // 1.299/16 = 0.08119
  assert.throws(() => C.tapDrill(6, 6, 'metric'), /pitch/);
  assert.throws(() => C.tapDrill(0.25, 0, 'inch'), /must be > 0/);
  assert.throws(() => C.tapDrill(0.1, 8, 'inch'), /too coarse/);
});

test('drill tip depth by point angle', () => {
  assert.equal(C.drillTipDepth(0.5, 118), 0.1502); // 0.25 / tan59
  assert.equal(C.drillTipDepth(0.5, 135), 0.1036); // 0.25 / tan67.5
  assert.equal(C.drillTipDepth(10, 118), 3.0043);
  assert.throws(() => C.drillTipDepth(1, 180), /between/);
});

test('surface finish Ra from feed per rev', () => {
  assert.equal(C.surfaceRa(0.008, 0.015625), 128); // 0.008^2 / (32*0.015625)
  assert.equal(C.surfaceRa(0.004, 0.015625), 32);
  assert.throws(() => C.surfaceRa(0, 0.0156), /must be > 0/);
});

test('tool deflection: carbide stiffer than HSS by ~3x', () => {
  assert.equal(C.toolDeflection(100, 2, 0.5, 'carbide'), 0.000966);
  assert.equal(C.toolDeflection(100, 2, 0.5, 'hss'), 0.002997);
  // 悬伸翻倍，挠度 8 倍
  assert.equal(C.toolDeflection(100, 4, 0.5, 'hss'), 0.023978);
  assert.throws(() => C.toolDeflection(100, 2, 0.5, 'wood'), /unknown shank/);
});

test('cutting force estimate', () => {
  assert.equal(C.cuttingForceLbf(5.625, 'aluminum', 45), 1237.5);
  assert.equal(C.cuttingForceLbf(5.625, 'alloySteel', 45), 5568.8);
});

test('material table sanity: each material has 2 sfm bounds and positive kc', () => {
  for (const [key, m] of Object.entries(C.MATERIALS)) {
    assert.equal(m.sfm.length, 2, key);
    assert.ok(m.sfm[0] < m.sfm[1], key);
    assert.ok(m.kc > 0, key);
    assert.ok(m.label.length > 0, key);
  }
});

test('rpm range from material table', () => {
  const r = C.rpmRange('aluminum', 0.5);
  assert.equal(r.min, 3056);
  assert.equal(r.max, 4966);
});

test('clamp rpm to machine envelope', () => {
  assert.deepEqual(C.clampRpm(30000, 0, 20000), { rpm: 20000, clamped: 'high' });
  assert.deepEqual(C.clampRpm(500, 1000, 20000), { rpm: 1000, clamped: 'low' });
  assert.deepEqual(C.clampRpm(5000, 1000, 20000), { rpm: 5000, clamped: 'none' });
  assert.throws(() => C.clampRpm(5000, 30000, 20000), /minRpm/);
});

test('guard rails: zeros and negatives refuse', () => {
  assert.throws(() => C.rpmFromSurfaceSpeed(0, 0.5), /must be > 0/);
  assert.throws(() => C.rpmFromSurfaceSpeed(400, -1), /must be > 0/);
  assert.throws(() => C.feedRateIpm(3000, 0, 3), /must be > 0/);
  assert.throws(() => C.round('abc'), /must be a number/);
});
