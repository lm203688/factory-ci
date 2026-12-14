const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../src/pool.js');

test('rectangle volume: 20 × 40 × 5 ft = 29,920 gal', () => {
  const v = P.volumeGallons({ shape: 'rectangle', lengthFt: 20, widthFt: 40, avgDepthFt: 5 });
  assert.equal(v.areaSqFt, 800);
  assert.equal(v.gallons, 29920);
});

test('round volume: 24 ft diameter × 4 ft = 13,535 gal', () => {
  const v = P.volumeGallons({ shape: 'round', diameterFt: 24, avgDepthFt: 4 });
  assert.equal(v.gallons, 13535);
});

test('oval volume: 20 × 12 × 4.5 ft = 6,345 gal', () => {
  const v = P.volumeGallons({ shape: 'oval', lengthFt: 20, widthFt: 12, avgDepthFt: 4.5 });
  assert.equal(v.gallons, 6345);
});

test('zero depth is rejected instead of returning 0 gallons', () => {
  assert.throws(() => P.volumeGallons({ lengthFt: 20, widthFt: 40, avgDepthFt: 0 }), /depth/);
});

test('round shape without diameter is rejected', () => {
  assert.throws(() => P.volumeGallons({ shape: 'round', avgDepthFt: 4 }), /Diameter/);
});

test('turnover GPM for 8 hours on 29,920 gal = 62.3', () => {
  assert.equal(P.turnoverGpm(29920, 8), 62.3);
});

test('turnover GPM for 6 hours on 29,920 gal = 83.1', () => {
  assert.equal(P.turnoverGpm(29920, 6), 83.1);
});

test('runtime for 2 turnovers at 62.3 gpm = 16.01 h', () => {
  assert.equal(P.runtimeHours(29920, 62.3, 2), 16.01);
});

test('runtime rejects zero flow', () => {
  assert.throws(() => P.runtimeHours(29920, 0, 2), /Flow/);
});

test('pump energy: 1,000 W, 16.01 h, $0.17/kWh = 16.01 kWh / $2.72', () => {
  const e = P.pumpEnergy(29920, 62.3, 1000, 2, 0.17);
  assert.equal(e.hours, 16.01);
  assert.equal(e.kwh, 16.01);
  assert.equal(e.cost, 2.72);
});

test('heater sensible heat: 10,000 gal, +10 °F in 6 h = 138,833 BTU/hr', () => {
  const h = P.heaterBtu(10000, 10, 6, 1);
  assert.equal(h.btuPerHourGross, 138833);
  assert.equal(h.btuPerHourInput, 138833);
});

test('heater input at 82% efficiency = 169,309 BTU/hr', () => {
  const h = P.heaterBtu(10000, 10, 6, 0.82);
  assert.equal(h.btuPerHourInput, 169309);
});

test('heater rejects efficiency 0', () => {
  assert.throws(() => P.heaterBtu(10000, 10, 6, 0), /efficiency/);
});

test('CYA 40 → FC min 3 / target 4.4 / SLAM 16', () => {
  const t = P.cyaTargets(40);
  assert.equal(t.minFc, 3);
  assert.equal(t.targetFc, 4.4);
  assert.equal(t.slamFc, 16);
  assert.deepEqual(t.warnings, []);
});

test('CYA 80 is allowed but carries no low warning', () => {
  const t = P.cyaTargets(80);
  assert.equal(t.minFc, 6);
  assert.equal(t.targetFc, 8.8);
  assert.equal(t.slamFc, 32);
  assert.deepEqual(t.warnings, []);
});

test('CYA 90 warns that dilution is the only fix', () => {
  const t = P.cyaTargets(90);
  assert.equal(t.minFc, 6.8);
  assert.equal(t.targetFc, 9.9);
  assert.equal(t.slamFc, 36);
  assert.match(t.warnings[0], /dilution/);
});

test('CYA 10 warns about sunlight loss', () => {
  const t = P.cyaTargets(10);
  assert.equal(t.minFc, 0.8);
  assert.match(t.warnings[0], /sunlight/);
});

test('FC 5 at CYA 40 reads at target', () => {
  const s = P.sanitizerStatus(40, 5);
  assert.equal(s.state, 'at_target');
  assert.equal(s.gapToTarget, 0);
});

test('FC 3.5 at CYA 40 is between minimum and target', () => {
  const s = P.sanitizerStatus(40, 3.5);
  assert.equal(s.state, 'between_min_and_target');
  assert.equal(s.gapToTarget, 0.9);
});

test('FC 2 at CYA 40 is below minimum', () => {
  const s = P.sanitizerStatus(40, 2);
  assert.equal(s.state, 'below_minimum');
  assert.equal(s.gapToTarget, 2.4);
});

test('FC 20 at CYA 40 is above SLAM', () => {
  const s = P.sanitizerStatus(40, 20);
  assert.equal(s.state, 'above_slam');
});

test('CC 0.5 is not a shock trigger and floors at SLAM 16', () => {
  const s = P.shockLevel(0.5, 40);
  assert.equal(s.breakpointFc, 16);
  assert.equal(s.needsShock, false);
});

test('CC 2 breaks out to 20 ppm (10× CC above SLAM floor)', () => {
  const s = P.shockLevel(2, 40);
  assert.equal(s.breakpointFc, 20);
  assert.equal(s.needsShock, true);
});

test('CYA 80 → 40 means draining 50%', () => {
  const d = P.dilutionFraction(80, 40);
  assert.equal(d.drainFraction, 0.5);
  assert.equal(d.drainPercent, 50);
});

test('CYA 120 → 40 means draining 66.7%', () => {
  const d = P.dilutionFraction(120, 40);
  assert.equal(d.drainPercent, 66.7);
});

test('dilution rejects a target at or above current CYA', () => {
  assert.throws(() => P.dilutionFraction(40, 40), /lower than current/);
});

test('poolPlan combines volume, sanitizer, shock and runtime warnings', () => {
  const plan = P.poolPlan({
    shape: 'rectangle',
    lengthFt: 20,
    widthFt: 40,
    avgDepthFt: 5,
    turnovers: 2,
    flowGpm: 62.3,
    cyaPpm: 40,
    freeChlorinePpm: 2,
    combinedChlorinePpm: 1,
  });
  assert.equal(plan.volume.gallons, 29920);
  assert.equal(plan.runtimeHours, 16.01);
  assert.equal(plan.sanitizer.state, 'below_minimum');
  assert.equal(plan.shock.breakpointFc, 16);
  assert.equal(plan.shock.needsShock, true);
  assert.ok(plan.warnings.some((w) => /Long runtime|runtime/.test(w)));
  assert.equal(plan.turnoverGpmFor8h, 62.3);
});

test('poolPlan refuses to run without a pump flow rate', () => {
  assert.throws(
    () => P.poolPlan({ shape: 'rectangle', lengthFt: 20, widthFt: 40, avgDepthFt: 5, cyaPpm: 40, freeChlorinePpm: 2 }),
    /flow rate/
  );
});
