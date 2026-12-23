// Golden cases for the SnowLoad kernel. Values are from ASCE 7-16 worked examples and
// published evaluations of Figure 7.4-1 / Eq. 7.3-1 / Eq. 7.7-1.
const test = require('node:test');
const assert = require('node:assert');
const S = require('../src/snowload');

const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= (tol === undefined ? 1e-6 : tol), `${a} != ${b}`);

test('Ce table: terrain B', () => {
  near(S.exposureFactor('B', 'fully exposed'), 0.9);
  near(S.exposureFactor('B', 'partially exposed'), 1.0);
  near(S.exposureFactor('B', 'sheltered'), 1.2);
});

test('Ce table: terrain C and D', () => {
  near(S.exposureFactor('C', 'partially'), 1.0);
  near(S.exposureFactor('C', 'sheltered'), 1.1);
  near(S.exposureFactor('D', 'fully'), 0.8);
  near(S.exposureFactor('D', 'sheltered'), 1.0);
});

test('Ce table: city centre and treeline', () => {
  near(S.exposureFactor('A', 'sheltered'), 1.3);
  near(S.exposureFactor('ABOVE_TREELINE', 'fully'), 0.7);
  near(S.exposureFactor('ALASKA_TREES_2MI', 'partial'), 0.8);
  assert.throws(() => S.exposureFactor('A', 'fully'));
});

test('Is by risk category', () => {
  near(S.importanceFactor('I'), 0.8);
  near(S.importanceFactor('II'), 1.0);
  near(S.importanceFactor('III'), 1.1);
  near(S.importanceFactor('IV'), 1.2);
});

test('Ct by thermal condition', () => {
  near(S.thermalFactor('heated'), 1.0);
  near(S.thermalFactor('coldVentilated'), 1.1);
  near(S.thermalFactor('unheated'), 1.2);
  near(S.thermalFactor('freezer'), 1.3);
  near(S.thermalFactor('heatedGreenhouse'), 0.85);
});

test('Cs breakpoints by thermal class and surface', () => {
  near(S.slopeBreakpoint(1.0, false), 30);
  near(S.slopeBreakpoint(1.0, true), 5);
  near(S.slopeBreakpoint(1.1, false), 37.5);
  near(S.slopeBreakpoint(1.1, true), 10);
  near(S.slopeBreakpoint(1.2, false), 45);
  near(S.slopeBreakpoint(1.3, true), 15);
});

test('Cs warm ordinary roof', () => {
  near(S.slopeFactor(30, 1.0, false), 1.0);
  near(S.slopeFactor(35, 1.0, false), 0.875);
  near(S.slopeFactor(40, 1.0, false), 0.750);
  near(S.slopeFactor(45, 1.0, false), 0.625);
  near(S.slopeFactor(50, 1.0, false), 0.500);
  near(S.slopeFactor(60, 1.0, false), 0.250);
  near(S.slopeFactor(70, 1.0, false), 0.0);
});

test('Cs warm slippery roof', () => {
  near(S.slopeFactor(10, 1.0, true), 0.923, 0.001);
  near(S.slopeFactor(15, 1.0, true), 0.846, 0.001);
  near(S.slopeFactor(20, 1.0, true), 0.769, 0.001);
  near(S.slopeFactor(30, 1.0, true), 0.615, 0.001);
  near(S.slopeFactor(40, 1.0, true), 0.462, 0.001);
  near(S.slopeFactor(45, 1.0, true), 0.385, 0.001);
});

test('Cs cold roof Ct 1.1', () => {
  near(S.slopeFactor(37.5, 1.1, false), 1.0);
  near(S.slopeFactor(40, 1.1, false), 0.923, 0.001);
  near(S.slopeFactor(45, 1.1, false), 0.769, 0.001);
  near(S.slopeFactor(50, 1.1, false), 0.615, 0.001);
});

test('Cs cold roof Ct 1.2', () => {
  near(S.slopeFactor(45, 1.2, false), 1.0);
  near(S.slopeFactor(50, 1.2, false), 0.800, 0.001);
  near(S.slopeFactor(60, 1.2, false), 0.400, 0.001);
});

test('Eq. 7.3-1 Lancaster PA example (21 psf)', () => {
  const pf = S.flatRoofLoad(30, 1.0, 1.0, 1.0);
  near(pf, 21);
});

test('Eq. 7.3-1 scales with each factor', () => {
  near(S.flatRoofLoad(50, 0.9, 1.1, 1.2), 0.7 * 50 * 0.9 * 1.1 * 1.2, 1e-9);
});

test('Eq. 7.4-1 sloped roof load', () => {
  near(S.slopedRoofLoad(21, 38, 1.0, false), 21 * (70 - 38) / 40, 1e-9);
});

test('Section 7.3.4 minimum low-slope load', () => {
  near(S.minimumLoad(10, 1.0, 2), 10);
  near(S.minimumLoad(40, 1.0, 2), 20);
  near(S.minimumLoad(40, 1.2, 2), 24);
  near(S.minimumLoad(40, 1.0, 20), 0);
});

test('Section 7.10 rain-on-snow surcharge', () => {
  near(S.rainOnSnowSurcharge(15, 1, 100), 5);
  near(S.rainOnSnowSurcharge(15, 3, 100), 0);   // theta must be below W/50 = 2 deg
  near(S.rainOnSnowSurcharge(30, 1, 100), 0);   // pg above 20 psf
  near(S.rainOnSnowSurcharge(0, 1, 100), 0);    // no snow at all
});

test('Eq. 7.7-1 drift density, capped at 30 pcf', () => {
  near(S.snowDensity(40), 19.2);
  near(S.snowDensity(100), 27);
  near(S.snowDensity(200), 30);
});

test('Eq. 7.7-1 leeward drift height, Example 7-1 (3.8 ft)', () => {
  near(S.driftHeight(100, 40), 3.81, 0.05);
});

test('drift height grows with fetch and pg', () => {
  assert.ok(S.driftHeight(200, 40) > S.driftHeight(100, 40));
  assert.ok(S.driftHeight(100, 60) > S.driftHeight(100, 40));
  near(S.driftHeight(1, 40) >= 0, true);
});

test('step drift Example 7-1: leeward governs, pd ~72-73 psf, w ~15 ft', () => {
  const d = S.stepDrift(40, 100, 170, 20);
  assert.strictEqual(d.governing, 'leeward');
  near(d.gamma, 19.2);
  near(d.pd, 73.2, 1.5);
  near(d.width, 15.2, 0.5);
});

test('step drift windward can govern on a short leeward roof', () => {
  const d = S.stepDrift(40, 20, 300, 30);
  assert.strictEqual(d.governing, 'windward');
  assert.ok(d.hdWindward > d.hdLeeward);
});

test('step drift capped by clear height', () => {
  const d = S.stepDrift(40, 150, 0, 2.0);
  assert.strictEqual(d.fullHeight, true);
  near(d.height, 2.0);
  near(d.pd, 2.0 * 19.2);
});

test('Section 7.6.1 unbalanced applicability band', () => {
  assert.strictEqual(S.unbalancedApplies(2), false);
  assert.strictEqual(S.unbalancedApplies(2.38), true);
  assert.strictEqual(S.unbalancedApplies(20), true);
  assert.strictEqual(S.unbalancedApplies(30.26), true);
  assert.strictEqual(S.unbalancedApplies(35), false);
});

test('pitch <-> degrees round trip', () => {
  near(S.pitchToDegrees(6), 26.5651, 1e-3);
  near(S.pitchToDegrees(12), 45, 1e-6);
  near(S.degreesToPitch(S.pitchToDegrees(5)), 5, 1e-9);
});

test('unit conversions', () => {
  near(S.psfToKPa(21), 1.0055, 1e-3);
  near(S.kPaToPsf(S.psfToKPa(50)), 50, 1e-9);
  near(S.ftToM(3.81), 1.1613, 1e-3);
  near(S.pcfToKgM3(19.2), 307.55, 0.5);
});

test('evaluate: Lancaster PA happy path', () => {
  const r = S.evaluate({ pg: 30, theta: 2.86, terrain: 'B', exposure: 'partially', thermal: 'heated', risk: 'II' });
  near(r.pf, 21);
  near(r.cs, 1.0);
  near(r.balanced, 21);
  // 2.86 deg sits inside the 2.38-30.26 deg band, so a gable roof would also need the unbalanced case.
  assert.strictEqual(r.unbalancedRequired, true);
});

test('evaluate: a flat roof needs no unbalanced case', () => {
  const r = S.evaluate({ pg: 30, theta: 0, terrain: 'B', exposure: 'partially', thermal: 'heated', risk: 'II' });
  assert.strictEqual(r.unbalancedRequired, false);
});

test('evaluate: minimum load takes over on a light-snow flat roof', () => {
  const r = S.evaluate({ pg: 10, theta: 0, ce: 0.9, ct: 1.0, is: 1.0 });
  near(r.ps, 6.3);
  near(r.pm, 10);
  near(r.balanced, 10);
});

test('evaluate: steep slippery roof sheds the load', () => {
  const r = S.evaluate({ pg: 30, theta: 45, ce: 1.0, ct: 1.0, is: 1.0, slippery: true });
  near(r.cs, 0.385, 0.001);
  near(r.ps, 21 * 0.385, 0.02);
  near(r.balanced, r.ps);
});

test('evaluate: rain-on-snow adds 5 psf on a low-slope light-snow site', () => {
  const r = S.evaluate({ pg: 15, theta: 1, ce: 1.0, ct: 1.0, is: 1.0, eaveToRidge: 100 });
  near(r.rainSurcharge, 5);
  near(r.balanced, Math.max(r.ps, r.pm) + 5);
});

test('evaluate: drift block present only when a fetch is given', () => {
  const noFetch = S.evaluate({ pg: 40, theta: 0, ce: 1.0, ct: 1.0, is: 1.0 });
  assert.strictEqual(noFetch.drift, null);
  const withFetch = S.evaluate({ pg: 40, theta: 0, ce: 1.0, ct: 1.0, is: 1.0, leewardFetch: 100, clearHeight: 20 });
  assert.ok(withFetch.drift && withFetch.drift.pd > 60);
});

test('evaluate: SI echoes track US values', () => {
  const r = S.evaluate({ pg: 40, theta: 0, ce: 1.0, ct: 1.0, is: 1.0, leewardFetch: 100, clearHeight: 20 });
  near(r.si.pf, S.psfToKPa(r.pf));
  near(r.si.pdKPa, S.psfToKPa(r.drift.pd));
  near(r.si.hdM, S.ftToM(r.drift.hd));
});

test('evaluate: rejects negative ground snow load', () => {
  assert.throws(() => S.evaluate({ pg: -5, theta: 0, ce: 1.0, ct: 1.0, is: 1.0 }));
});

test('evaluate: pitch input instead of degrees', () => {
  const r = S.evaluate({ pg: 30, pitch: 6, ce: 1.0, ct: 1.0, is: 1.0 });
  near(r.theta, 26.5651, 1e-3);
  near(r.cs, 1.0); // 26.6 deg is still below the 30 deg breakpoint for a warm ordinary roof
});
