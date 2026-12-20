import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SIZES,
  sizeById,
  anglePreset,
  shopShrink,
  stub90,
  offset,
  saddle3,
  segmentBend,
  checksFor,
  clampPerPass,
  jamRatio,
} from '../src/conduitmath.js';

const near = (a, b, tol = 1e-3) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b}`);

test('size table is complete and monotonic in radius', () => {
  assert.equal(SIZES.length, 9);
  for (let i = 1; i < SIZES.length; i += 1) {
    if (SIZES[i].trade === SIZES[i - 1].trade) {
      assert.ok(SIZES[i].radius > SIZES[i - 1].radius);
    }
  }
  assert.equal(sizeById('rig100').label, '1" Rigid');
});

test('angle presets match the multiplier table', () => {
  near(anglePreset(30).multiplier, 2.0, 1e-3);
  near(anglePreset(45).multiplier, 1.41421, 1e-4);
  near(anglePreset(22.5).multiplier, 2.61313, 1e-4);
  near(anglePreset(10).multiplier, 5.75877, 1e-4);
  near(anglePreset(60).multiplier, 1.1547, 1e-4);
});

test('angle presets shrink factors are exact geometry', () => {
  near(anglePreset(10).shrinkFactor, 0.087488, 1e-5);
  near(anglePreset(22.5).shrinkFactor, 0.198912, 1e-5);
  near(anglePreset(30).shrinkFactor, 0.267949, 1e-5);
  near(anglePreset(45).shrinkFactor, 0.414214, 1e-5);
  near(anglePreset(60).shrinkFactor, 0.577350, 1e-5);
});

test('shop shrink table stays marked as an approximation', () => {
  assert.equal(shopShrink(30).value, 0.25);
  assert.equal(shopShrink(30).label, '1/4"');
  assert.equal(shopShrink(37), null);
});

test('90 stub: mark and gain', () => {
  const r = stub90({ target: 12, radius: 4, takeUp: 5 });
  near(r.mark, 7);
  near(r.gainGeom, 8 - (Math.PI / 2) * 4);
  near(r.tableVsGeom, 5 - r.gainGeom);
  assert.match(r.formula, /mark = 12\.00 - 5\.00/);
});

test('offset 30 deg on a 10 inch rise', () => {
  const r = offset({ rise: 10, theta: 30, radius: 4 });
  near(r.leg, 20.0);
  near(r.geomShrink, 2.67949, 1e-4);
  near(r.radiusShrink, 0.04917, 1e-4);
  near(r.tableDelta, 0.17949, 1e-4);
  near(r.deductFromFirst, 17.32051, 1e-4);
});

test('offset 45 deg on a 10 inch rise', () => {
  const r = offset({ rise: 10, theta: 45, radius: 4 });
  near(r.leg, 14.14214, 1e-4);
  near(r.geomShrink, 4.14214, 1e-4);
});

test('offset 22.5 and 10 and 60 degrees', () => {
  near(offset({ rise: 10, theta: 22.5, radius: 4 }).leg, 26.13126, 1e-3);
  near(offset({ rise: 10, theta: 22.5, radius: 4 }).geomShrink, 1.98912, 1e-4);
  near(offset({ rise: 10, theta: 10, radius: 4 }).leg, 57.58771, 1e-3);
  near(offset({ rise: 10, theta: 10, radius: 4 }).geomShrink, 0.87488, 1e-4);
  near(offset({ rise: 10, theta: 60, radius: 4 }).leg, 11.54701, 1e-3);
  near(offset({ rise: 10, theta: 60, radius: 4 }).geomShrink, 5.77350, 1e-4);
});

test('offset scales linearly with rise', () => {
  const a = offset({ rise: 10, theta: 30, radius: 4 });
  const b = offset({ rise: 20, theta: 30, radius: 4 });
  near(b.leg, a.leg * 2, 1e-6);
  near(b.geomShrink, a.geomShrink * 2, 1e-6);
});

test('three-bend saddle over a 6 by 8 obstruction at 45 deg', () => {
  const r = saddle3({ height: 6, width: 8, theta: 45 });
  near(r.halfSpan, 10.0);
  assert.equal(r.leftMark, -10);
  assert.equal(r.rightMark, 10);
  near(r.span, 20.0);
  near(r.riseLeg, 8.48528, 1e-4);
  near(r.shrink, 2.48528, 1e-4);
});

test('saddle shrinks as the angle steepens', () => {
  const shallow = saddle3({ height: 6, width: 8, theta: 10 });
  const steep = saddle3({ height: 6, width: 8, theta: 60 });
  assert.ok(shallow.span > steep.span);
});

test('segment bend splits 180 into 6 passes', () => {
  const r = segmentBend({ totalAngle: 180, maxPerPass: 30, radius: 4 });
  assert.equal(r.segments, 6);
  near(r.perSegment, 30);
  near(r.arcTotal, 4 * Math.PI, 1e-4);
  near(r.arcPer, (4 * Math.PI) / 6, 1e-4);
  near(r.chordPer, 2 * 4 * Math.sin((30 * Math.PI) / 360), 1e-4);
});

test('segment bend rounds up when not divisible', () => {
  const r = segmentBend({ totalAngle: 95, maxPerPass: 45, radius: 4 });
  assert.equal(r.segments, 3);
  near(r.perSegment, 95 / 3, 1e-6);
  assert.ok(r.perSegment <= 45);
});

test('segment bend needs at least one pass', () => {
  assert.equal(segmentBend({ totalAngle: 20, maxPerPass: 45, radius: 4 }).segments, 1);
});

test('min radius boundary is reported', () => {
  const c = checksFor(sizeById('emt050'), 3);
  assert.equal(c.length, 1);
  assert.equal(c[0].code, 'MIN_RADIUS');
  assert.equal(checksFor(sizeById('emt050'), 5.0).length, 0);
});

test('oversized shoe radius is flagged', () => {
  const c = checksFor(sizeById('emt050'), 10);
  assert.equal(c[0].code, 'RADIUS_LARGE');
});

test('per-pass clamp for rigid 1 inch', () => {
  const s = sizeById('rig100');
  assert.equal(clampPerPass(s, 45).clamped, false);
  const c = clampPerPass(s, 120);
  assert.equal(c.clamped, true);
  assert.equal(c.angle, 60);
});

test('jam ratio verdicts', () => {
  near(jamRatio({ conduitId: 0.622, cableOd: 0.25 }).ratio, 2.488, 1e-3);
  assert.equal(jamRatio({ conduitId: 0.622, cableOd: 0.25 }).verdict, 'OK');
  assert.equal(jamRatio({ conduitId: 0.622, cableOd: 0.2 }).verdict, 'JAM_RISK');
  assert.equal(jamRatio({ conduitId: 0.622, cableOd: 0.18 }).verdict, 'TIGHT');
  assert.equal(jamRatio({ conduitId: 0.622, cableOd: 0.5 }).verdict, 'NO_FIT');
});
