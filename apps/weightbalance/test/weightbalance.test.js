// node --test test/weightbalance.test.js
// Synthetic fixtures only: no aircraft's approved envelope appears here.
const test = require('node:test');
const assert = require('node:assert');
const K = require('../src/weightbalance.js');

const SYNTH = {
  maxGrossLb: 2550,
  fwd: [[1950, 35.0], [2550, 41.0]],
  aft: [[2550, 47.3]],
  macIn: 60.0,
  lemacIn: 35.0,
  provenance: 'reference',
};

test('moment and totals', () => {
  assert.equal(K.moment(170, 37), 6290);
  const s = K.sumItems([{ weightLb: 170, armIn: 37 }, { weightLb: 60, armIn: 62 }]);
  assert.equal(s.weightLb, 230);
  assert.equal(s.momentLbIn, 6290 + 3720);
  assert.equal(K.cgOf([{ weightLb: 2000, armIn: 40 }, { weightLb: 500, armIn: 45 }]), (2000 * 40 + 500 * 45) / 2500);
});

test('limit interpolation clamps at both ends', () => {
  assert.equal(K.limitAt(SYNTH.fwd, 1800), 35.0);
  assert.equal(K.limitAt(SYNTH.fwd, 1950), 35.0);
  assert.equal(K.limitAt(SYNTH.fwd, 2250), 38.0);
  assert.equal(K.limitAt(SYNTH.fwd, 2700), 41.0);
  assert.equal(K.limitAt(SYNTH.aft, 2300), 47.3);
});

test('percent MAC and its absence', () => {
  assert.equal(K.percentMac(40, SYNTH), ((40 - 35) / 60) * 100);
  assert.equal(K.percentMac(40, { maxGrossLb: 2550, fwd: SYNTH.fwd, aft: SYNTH.aft }), null);
});

test('envelope inside / over gross / ahead / behind', () => {
  const ok = K.checkEnvelope(2400, 42, SYNTH);
  assert.equal(ok.inside, true);
  assert.equal(ok.failures.length, 0);
  assert.ok(ok.fwdMargin > 0 && ok.aftMargin > 0);
  assert.ok(K.checkEnvelope(2600, 42, SYNTH).failures.includes('overGross'));
  assert.ok(K.checkEnvelope(2400, 36, SYNTH).failures.includes('cgAheadOfForwardLimit'));
  assert.ok(K.checkEnvelope(2400, 36, SYNTH).fwdMargin < 0);
  assert.ok(K.checkEnvelope(2400, 48, SYNTH).failures.includes('cgBehindAftLimit'));
});

test('fuel burn trace walks weight down and CG forward', () => {
  const t = K.fuelBurnTrace(2400, 42, 300, 48, 300, SYNTH, 4);
  assert.equal(t.length, 5);
  assert.equal(t[0].weightLb, 2400);
  assert.equal(t[0].burnedLb, 0);
  assert.equal(t[4].weightLb, 2100);
  assert.equal(t[4].burnedLb, 300);
  assert.ok(t[4].cgIn < t[0].cgIn);
  assert.equal(K.round(t[4].cgIn), K.round((2400 * 42 - 300 * 48) / 2100));
  assert.equal(t[2].inside, true);
});

test('ballast moves the right direction and magnitude', () => {
  const b = K.ballast(2500, 45, 43, 60);
  assert.equal(K.round(b.weightLbToMove), K.round((2500 * 2) / 60));
  assert.equal(b.direction, 'forward');
  assert.equal(K.ballast(2500, 41, 43, 60).direction, 'aft');
  assert.throws(() => K.ballast(2500, 45, 43, 0), /deltaArmIn/);
});

test('fix suggestion: none / offload / shift', () => {
  assert.equal(K.fixSuggestion(2400, 42, SYNTH).needed, false);
  const over = K.fixSuggestion(2600, 42, SYNTH);
  assert.equal(over.kind, 'offload');
  assert.equal(over.weightLbToRemove, 50);
  const aft = K.fixSuggestion(2400, 49, SYNTH);
  assert.equal(aft.kind, 'shift');
  assert.equal(aft.direction, 'forward');
});

test('analyze demo scenario is inside and reports SI', () => {
  const r = K.analyze({
    type: SYNTH,
    empty: { weightLb: 1500, armIn: 39 },
    items: [
      { label: 'pilot', weightLb: 170, armIn: 37 },
      { label: 'pax', weightLb: 170, armIn: 37 },
      { label: 'bag', weightLb: 60, armIn: 62 },
    ],
    fuel: { weightLb: 336, armIn: 48 },
    burnLb: 336,
    steps: 5,
  });
  assert.equal(r.totalWeightLb, 2236);
  const cgWant = K.round((1500 * 39 + 170 * 37 + 170 * 37 + 60 * 62 + 336 * 48) / 2236);
  assert.equal(r.cgIn, cgWant);
  assert.equal(r.check.inside, true);
  assert.equal(r.stations.length, 5);
  assert.equal(r.trace.length, 6);
  assert.ok(r.warnings.some((w) => w.includes('reference template')));
  assert.ok(Math.abs(r.percentMac - K.round(((cgWant - 35) / 60) * 100)) <= 0.05);
  assert.ok(Math.abs(r.si.totalWeightKg - K.round(2236 / K.LB_PER_KG)) <= 0.01);
  assert.ok(Math.abs(r.si.cgMm - K.round(cgWant * K.IN_PER_MM)) <= 0.5);
});

test('analyze catches an aft-CG load and suggests a fix', () => {
  const r = K.analyze({
    type: SYNTH,
    empty: { weightLb: 1500, armIn: 39 },
    items: [{ label: 'bag', weightLb: 300, armIn: 110 }, { label: 'pilot', weightLb: 170, armIn: 37 }],
    fuel: { weightLb: 120, armIn: 37 },
    burnLb: 120,
    steps: 4,
  });
  assert.equal(r.check.inside, false);
  assert.ok(r.check.failures.includes('cgBehindAftLimit'));
  assert.equal(r.fix.needed, true);
  assert.ok(r.warnings.length >= 1);
});

test('guard rails throw instead of returning NaN', () => {
  assert.throws(() => K.moment(NaN, 40));
  assert.throws(() => K.cgOf([]));
  assert.throws(() => K.sumItems([{ weightLb: 10 }]));
});

test('constants', () => {
  assert.equal(K.LB_PER_KG, 2.2046226218);
  assert.equal(K.IN_PER_MM, 25.4);
  assert.equal(K.LB_PER_GAL_AVGAS, 6.0);
});
