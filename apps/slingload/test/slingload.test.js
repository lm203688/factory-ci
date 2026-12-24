// SlingLoad golden cases — expected values are computed by hand from the formulas in src/slingload.js.
const test = require('node:test');
const assert = require('node:assert');
const k = require('../src/slingload.js');

const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= (tol === undefined ? 0.01 : tol), `${a} != ${b}`);

test('hitch factors follow B30.9 practice', () => {
  assert.equal(k.hitchFactor('vertical'), 1.0);
  assert.equal(k.hitchFactor('choker'), 0.8);
  assert.equal(k.hitchFactor('basket'), 2.0);
  assert.throws(() => k.hitchFactor('wrap'), /unknown hitch/);
});

test('wire rope vertical WLL table', () => {
  assert.equal(k.wllVertical('wireRope', '3/8'), 2640);
  assert.equal(k.wllVertical('wireRope', '1/2'), 4600);
  assert.equal(k.wllVertical('wireRope', '1'), 17400);
});

test('synthetic web and chain tables', () => {
  assert.equal(k.wllVertical('syntheticWeb', '2'), 6400);
  assert.equal(k.wllVertical('chain80', '1/2'), 6000);
  assert.throws(() => k.wllVertical('wireRope', '9/16'), /unknown size/);
  assert.throws(() => k.wllVertical('rope', '3/8'), /unknown sling type/);
});

test('hitch derating multiplies the vertical rating', () => {
  near(k.wllHitched('wireRope', '3/8', 'choker'), 2112);
  near(k.wllHitched('wireRope', '3/8', 'basket'), 5280);
  near(k.wllHitched('wireRope', '3/8', 'vertical'), 2640);
});

test('angle efficiency is sine of the angle above horizontal', () => {
  near(k.angleEfficiency(90), 1, 1e-9);
  near(k.angleEfficiency(60), 0.866025, 1e-5);
  near(k.angleEfficiency(45), 0.707107, 1e-5);
  near(k.angleEfficiency(30), 0.5, 1e-9);
  assert.equal(k.angleEfficiency(0), 0);
});

test('common rigging angle table matches the sine values', () => {
  near(k.tableAngleEfficiency(60), 0.866, 1e-9);
  near(k.tableAngleEfficiency(45), 0.707, 1e-9);
  near(k.tableAngleEfficiency(37), 0.6018, 1e-3);
});

test('two legs at 60 deg: 2000 lb gives 1154.7 lb per leg', () => {
  near(k.legTension(2000, 2, 60), 1154.7, 0.1);
});

test('four legs at 45 deg: 8000 lb gives 2828 lb per leg', () => {
  near(k.legTension(8000, 4, 45), 2828.4, 0.1);
});

test('one leg vertical carries the whole load', () => {
  near(k.legTension(1500, 1, 90), 1500, 1e-9);
});

test('leg angle must be positive', () => {
  assert.throws(() => k.legTension(1000, 2, 0), /angle/);
  assert.throws(() => k.legTension(1000, 0, 60), /legs/);
  assert.throws(() => k.legTension(-5, 2, 60), /weight/);
});

test('CoG lever rule: 2 ft / 3 ft on 1500 lb', () => {
  const s = k.cgSplitTwo(1500, 2, 3);
  near(s.share1, 0.6, 1e-9);
  near(s.share2, 0.4, 1e-9);
  near(s.load1, 900, 1e-9);
  near(s.load2, 600, 1e-9);
});

test('CoG at the midpoint splits evenly', () => {
  const s = k.cgSplitTwo(1000, 2.5, 2.5);
  near(s.load1, 500, 1e-9);
  near(s.load2, 500, 1e-9);
});

test('CoG split rejects degenerate geometry', () => {
  assert.throws(() => k.cgSplitTwo(1000, 0, 0), /distance/);
  assert.throws(() => k.cgSplitTwo(1000, -1, 2), />= 0/);
});

test('bilinear shares are symmetric at the centre', () => {
  const s = k.bilinearShares(0.5, 0.5);
  s.forEach((v) => near(v, 0.25, 1e-9));
  near(s.reduce((a, b) => a + b, 0), 1, 1e-9);
});

test('bilinear shares put more load on the near corner', () => {
  const s = k.bilinearShares(0.2, 0.5);   // CoG near the left edge
  near(s[0], 0.4, 1e-9);                  // left-front
  near(s[1], 0.1, 1e-9);                  // right-front
  near(s.reduce((a, b) => a + b, 0), 1, 1e-9);
});

test('bilinear shares clamp CoG outside the footprint', () => {
  const s = k.bilinearShares(-0.5, 1.2);   // clamps to x=0, y=1 -> left-back corner
  near(s[2], 1, 1e-9);
  near(s[0] + s[1], 0, 1e-9);
  near(s[3], 0, 1e-9);
});

test('horizontal squeeze force at 60 deg', () => {
  near(k.horizontalForce(1154.7, 60), 577.35, 0.1);
  near(k.horizontalForce(1000, 90), 0, 1e-9);
});

test('size suggestion picks the first rating above the requirement', () => {
  assert.equal(k.suggestSize('wireRope', 2500), '3/8');
  assert.equal(k.suggestSize('wireRope', 2700), '1/2');
  assert.equal(k.suggestSize('wireRope', 20000), null);
  assert.equal(k.suggestSize('chain80', 3000), '3/8');
});

test('unit conversions round trip', () => {
  near(k.kgToLb(1000), 2204.6226, 0.01);
  near(k.lbToKg(2204.6226), 1000, 0.01);
  near(k.tonToLb(2), 4000, 1e-9);
  near(k.lbToTon(3000), 1.5, 1e-9);
  near(k.lbToKn(1000), 4.4482, 0.001);
});

test('volume weight: 2 ft3 of steel at 490 pcf', () => {
  near(k.volumeWeightLb(2, 490), 980, 1e-9);
  near(k.volumeWeightLb(1, 150), 150, 1e-9);   // concrete
});

test('evaluate: 4000 lb, 2 legs, 60 deg, 3/8 wire rope vertical', () => {
  const r = k.evaluate({ weightLb: 4000, legs: 2, angle: 60, hitch: 'vertical', slingType: 'wireRope', size: '3/8' });
  near(r.tensions[0], 2309.4, 0.1);
  near(r.maxTension, 2309.4, 0.1);
  near(r.wllHitched, 2640, 1e-9);
  near(r.utilization, 0.8748, 0.001);
  assert.equal(r.pass, true);
});

test('evaluate: same lift in choker mode fails the rating', () => {
  const r = k.evaluate({ weightLb: 4000, legs: 2, angle: 60, hitch: 'choker', slingType: 'wireRope', size: '3/8' });
  near(r.wllHitched, 2112, 1e-9);
  near(r.utilization, 1.0935, 0.001);
  assert.equal(r.pass, false);
  assert.ok(r.warnings.some((w) => w.includes('overload')));
});

test('evaluate: basket mode doubles the rating', () => {
  const r = k.evaluate({ weightLb: 4000, legs: 2, angle: 60, hitch: 'basket', slingType: 'wireRope', size: '3/8' });
  near(r.wllHitched, 5280, 1e-9);
  assert.equal(r.pass, true);
  near(r.utilization, 0.4374, 0.001);
});

test('evaluate: weight given in kilograms is converted', () => {
  const r = k.evaluate({ weightKg: 1000, legs: 2, angle: 90 });
  near(r.weightLb, 2204.6226, 0.01);
  near(r.tensions[0], 1102.31, 0.01);
  near(r.si.weightKg, 1000, 0.01);
});

test('evaluate: single leg carries everything', () => {
  const r = k.evaluate({ weightLb: 900, legs: 1, angle: 90, slingType: 'chain80', size: '5/16' });
  near(r.tensions[0], 900, 1e-9);
  near(r.utilization, 900 / 2100, 1e-6);
  assert.equal(r.pass, true);
});

test('evaluate: off-centre CoG shifts the tension between two legs', () => {
  const r = k.evaluate({ weightLb: 1500, legs: 2, angle: 90, cog: { dist1: 2, dist2: 3 } });
  near(r.tensions[0], 900, 1e-9);
  near(r.tensions[1], 600, 1e-9);
  near(r.maxTension, 900, 1e-9);
  assert.ok(r.warnings.some((w) => w.includes('off-centre')));
});

test('evaluate: off-centre CoG with an angle', () => {
  const r = k.evaluate({ weightLb: 2000, legs: 2, angle: 45, cog: { dist1: 1, dist2: 3 } });
  near(r.tensions[0], 1500 / 0.707107, 0.1);
  near(r.tensions[1], 500 / 0.707107, 0.1);
});

test('evaluate: symmetric CoG does not warn', () => {
  const r = k.evaluate({ weightLb: 2000, legs: 2, angle: 90, cog: { dist1: 2, dist2: 2 } });
  assert.ok(!r.warnings.some((w) => w.includes('off-centre')));
});

test('evaluate: shallow angle warns twice', () => {
  const r = k.evaluate({ weightLb: 2000, legs: 2, angle: 25 });
  assert.ok(r.warnings.some((w) => w.includes('below 30')));
  assert.ok(r.warnings.some((w) => w.includes('below 45')));
});

test('evaluate: squeeze force is reported for non-vertical legs', () => {
  const r = k.evaluate({ weightLb: 3000, legs: 2, angle: 45 });
  near(r.totalHorizontal, 2 * (1500 / 0.707107) * 0.707107, 0.1);
  assert.ok(r.warnings.some((w) => w.includes('squeeze')));
});

test('evaluate: vertical lift reports no squeeze', () => {
  const r = k.evaluate({ weightLb: 3000, legs: 2, angle: 90 });
  near(r.totalHorizontal, 0, 1e-6);
  assert.ok(!r.warnings.some((w) => w.includes('squeeze')));
});

test('evaluate: size suggestion ignores the hitch factor it already divided out', () => {
  const r = k.evaluate({ weightLb: 4000, legs: 2, angle: 60, hitch: 'basket', slingType: 'wireRope' });
  assert.equal(r.sizeSuggestion, '1/4');
});

test('evaluate: SI echoes are consistent', () => {
  const r = k.evaluate({ weightLb: 4000, legs: 2, angle: 60, slingType: 'wireRope', size: '1/2' });
  near(r.si.maxTensionKg, 2309.4 * 0.45359237, 0.05);
  near(r.si.maxTensionKn, 2309.4 * 0.0044482216, 0.001);
  near(r.si.wllKn, 4600 * 0.0044482216, 0.001);
});

test('evaluate: missing sling data still returns tensions without a verdict', () => {
  const r = k.evaluate({ weightLb: 1200, legs: 3, angle: 60 });
  assert.equal(r.pass, null);
  near(r.tensions.length, 3, 1e-9);
  near(r.totalTension, 1200 / 0.866025, 0.01);
});

test('evaluate: feet and pounds for larger lifts stay exact', () => {
  const r = k.evaluate({ weightLb: 12000, legs: 4, angle: 60, slingType: 'wireRope', size: '3/4' });
  near(r.tensions[0], 3464.1, 0.1);
  near(r.utilization, 0.3564, 0.001);
  assert.equal(r.pass, true);
});

test('evaluate: zero weight is allowed and yields zero tension', () => {
  const r = k.evaluate({ weightLb: 0, legs: 2, angle: 60 });
  near(r.tensions[0], 0, 1e-9);
  near(r.maxTension, 0, 1e-9);
});

test('evaluate: non-positive angle is rejected', () => {
  assert.throws(() => k.evaluate({ weightLb: 100, legs: 2, angle: 0 }), /angle/);
});

test('evaluate: unknown sling type is rejected', () => {
  assert.throws(() => k.evaluate({ weightLb: 100, legs: 2, angle: 60, slingType: 'rope', size: '1/2' }), /unknown sling type/);
});
