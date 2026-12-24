// WellHead golden cases — expected values computed independently from the formulas in
// src/wellhead.js (Hazen-Williams: hf = 10.42 L Q^1.852 / (C^1.852 d^4.87)).
const test = require('node:test');
const assert = require('node:assert');
const k = require('../src/wellhead.js');

const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= (tol === undefined ? 0.01 : tol), `${a} != ${b}`);

test('unit constants', () => {
  near(k.PSI_TO_FT, 2.309, 1e-9);
  near(k.FT_TO_M, 0.3048, 1e-9);
  near(k.GPM_TO_LPM, 3.785411784, 1e-9);
  near(k.GPM_TO_M3H, 0.2271247, 1e-7);
});

test('pipe inside diameters', () => {
  assert.equal(k.pipeId('pvc40', '1'), 1.049);
  assert.equal(k.pipeId('pvc40', '2'), 2.067);
  assert.equal(k.pipeId('pvc80', '1'), 0.957);
  assert.equal(k.pipeId('pe11', '1-1/4'), 1.358);
  assert.throws(() => k.pipeId('pvc40', '5'), /unknown pipe size/);
  assert.throws(() => k.pipeId('copper', '1'), /unknown pipe type/);
});

test('C factors by pipe type', () => {
  assert.equal(k.cFactor('pvc40'), 150);
  assert.equal(k.cFactor('pvc80'), 150);
  assert.equal(k.cFactor('pe11'), 140);
  assert.equal(k.cFactor('steel'), 120);
});

test('Hazen-Williams friction, 100 gpm through 2 in over 100 ft', () => {
  near(k.frictionFt(100, 2.067, 100, 150), 14.323, 0.02);
});

test('Hazen-Williams friction, 10 gpm through 1 in over 200 ft', () => {
  near(k.frictionFt(10, 1.049, 200, 150), 10.955, 0.02);
});

test('Hazen-Williams friction, 15 gpm through 1 in over 220 ft', () => {
  near(k.frictionFt(15, 1.049, 220, 150), 25.534, 0.02);
});

test('friction is zero at zero flow and scales linearly with length', () => {
  assert.equal(k.frictionFt(0, 1, 100, 150), 0);
  near(k.frictionFt(20, 1.049, 400, 150), 2 * k.frictionFt(20, 1.049, 200, 150), 1e-9);
});

test('friction grows faster than flow (1.852 exponent)', () => {
  const single = k.frictionFt(20, 1.049, 100, 150);
  const double = k.frictionFt(40, 1.049, 100, 150);
  near(double / single, Math.pow(2, 1.852), 1e-6);
});

test('larger pipe cuts friction sharply', () => {
  const small = k.frictionFt(30, 1.049, 100, 150);
  const big = k.frictionFt(30, 2.067, 100, 150);
  assert.ok(big < small / 10);
});

test('pressure head conversion', () => {
  near(k.pressureHeadFt(40), 92.36, 0.01);
  assert.equal(k.pressureHeadFt(0), 0);
});

test('TDH adds lift, pressure head and friction', () => {
  const tdh = k.tdhFt({ qGpm: 15, pumpingLevelFt: 120, riseFt: 10, pressurePsi: 40, pipeType: 'pvc40', pipeSize: '1', pipeLengthFt: 220 });
  near(tdh, 130 + 92.36 + 25.534, 0.05);
});

test('TDH without pressure is lift plus friction only', () => {
  const tdh = k.tdhFt({ qGpm: 15, pumpingLevelFt: 100, riseFt: 0, pressurePsi: 0, pipeSize: '1', pipeLengthFt: 220 });
  near(tdh, 100 + 25.534, 0.05);
});

test('system curve starts at static head', () => {
  const sys = k.systemHeadFn({ pumpingLevelFt: 120, riseFt: 10, pressurePsi: 40, pipeSize: '1', pipeLengthFt: 220 });
  near(sys(0), 222.36, 0.01);
  near(sys(15), 222.36 + 25.534, 0.05);
});

test('pump curve hits shutoff head at zero flow', () => {
  near(k.pumpHeadFt('p15', 0), 240, 1e-9);
  near(k.pumpHeadFt('p10', 0), 280, 1e-9);
});

test('pump curve passes through the rated point', () => {
  near(k.pumpHeadFt('p15', 15), 200, 1e-9);
  near(k.pumpHeadFt('p35', 35), 130, 1e-9);
  near(k.pumpHeadFt('p100', 100), 70, 1e-9);
});

test('pump curve has zero head at its run-out flow', () => {
  near(k.pumpHeadFt('p15', k.pumpZeroFlow('p15')), 0, 1e-6);
  near(k.pumpZeroFlow('p15'), 36.742, 0.01);
});

test('unknown pump curve is rejected', () => {
  assert.throws(() => k.pumpCurve('p200'), /unknown pump curve/);
});

test('operating point of a 15 gpm pump on a 130 ft lift with 40 psi', () => {
  const pt = k.operatingPoint({ pumpingLevelFt: 120, riseFt: 10, pressurePsi: 40, pipeSize: '1', pipeLengthFt: 220 }, 'p15');
  assert.equal(pt.feasible, true);
  near(pt.qGpm, 7.627, 0.01);
  near(pt.headFt, 229.657, 0.05);
});

test('operating point head equals the system head at that flow', () => {
  const input = { pumpingLevelFt: 120, riseFt: 10, pressurePsi: 40, pipeSize: '1', pipeLengthFt: 220 };
  const pt = k.operatingPoint(input, 'p15');
  near(k.pumpHeadFt('p15', pt.qGpm), k.systemHeadFn(input)(pt.qGpm), 0.01);
});

test('a deeper water level moves the operating point down the curve', () => {
  const shallow = k.operatingPoint({ pumpingLevelFt: 60, pressurePsi: 40, pipeSize: '1', pipeLengthFt: 100 }, 'p15');
  const deep = k.operatingPoint({ pumpingLevelFt: 160, pressurePsi: 40, pipeSize: '1', pipeLengthFt: 200 }, 'p15');
  assert.ok(deep.qGpm < shallow.qGpm);
  assert.ok(deep.headFt > shallow.headFt);
});

test('static head above shutoff head leaves no operating point', () => {
  const pt = k.operatingPoint({ pumpingLevelFt: 400, pressurePsi: 40, pipeSize: '1', pipeLengthFt: 500 }, 'p15');
  assert.equal(pt.feasible, false);
  near(pt.qGpm, 0, 1e-9);
});

test('whole-well analysis matches the hand figures', () => {
  const r = k.analyze({ pumpingLevelFt: 120, riseFt: 10, pressurePsi: 40, pipeSize: '1', pipeLengthFt: 220, pumpId: 'p15', demandGpm: 5 });
  near(r.qGpm, 7.627, 0.01);
  near(r.liftFt, 130, 1e-9);
  near(r.pressureFt, 92.36, 0.01);
  near(r.frictionFt, 7.29, 0.05);
  near(r.tdhFt, 229.657, 0.05);
  near(r.waterHp, 0.4423, 0.002);
});

test('explicit flow skips the pump curve', () => {
  const r = k.analyze({ qGpm: 15, pumpingLevelFt: 120, riseFt: 10, pressurePsi: 40, pipeSize: '1', pipeLengthFt: 220 });
  near(r.qGpm, 15, 1e-9);
  near(r.frictionFt, 25.534, 0.02);
  near(r.tdhFt, 247.894, 0.05);
});

test('friction share is friction over total head', () => {
  const r = k.analyze({ qGpm: 15, pumpingLevelFt: 200, riseFt: 0, pressurePsi: 0, pipeSize: '1', pipeLengthFt: 220 });
  near(r.frictionShare, 25.534 / 225.534, 0.001);
});

test('SI block converts flow, head and pressure', () => {
  const r = k.analyze({ qGpm: 7.627, pumpingLevelFt: 120, riseFt: 10, pressurePsi: 40, pipeSize: '1', pipeLengthFt: 220 });
  near(r.si.qLpm, 7.627 * 3.785411784, 0.05);
  near(r.si.qM3h, 7.627 * 0.2271247, 0.01);
  near(r.si.tdhM, r.tdhFt * 0.3048, 1e-9);
  near(r.si.pressureKpa, 275.79, 0.5);
});

test('tank drawdown follows the captive-air relation', () => {
  const td = k.tankDrawdown({ tankGal: 44, prechargePsi: 28, cutInPsi: 30, cutOutPsi: 50 });
  near(td.drawdownGal, 12.993, 0.02);
  near(td.fraction, 0.29529, 0.0005);
});

test('bigger tank draws down proportionally more water', () => {
  const a = k.tankDrawdown({ tankGal: 44, prechargePsi: 28, cutInPsi: 30, cutOutPsi: 50 });
  const b = k.tankDrawdown({ tankGal: 88, prechargePsi: 28, cutInPsi: 30, cutOutPsi: 50 });
  near(b.drawdownGal, 2 * a.drawdownGal, 1e-9);
});

test('wider pressure band yields more drawdown', () => {
  const narrow = k.tankDrawdown({ tankGal: 44, prechargePsi: 38, cutInPsi: 40, cutOutPsi: 50 });
  const wide = k.tankDrawdown({ tankGal: 44, prechargePsi: 28, cutInPsi: 30, cutOutPsi: 60 });
  assert.ok(wide.drawdownGal > narrow.drawdownGal);
});

test('cut-out must sit above cut-in', () => {
  assert.throws(() => k.tankDrawdown({ tankGal: 44, cutInPsi: 50, cutOutPsi: 40 }), /cut-out must be above cut-in/);
});

test('precharge defaults to two psi under cut-in', () => {
  const td = k.tankDrawdown({ tankGal: 20, cutInPsi: 40, cutOutPsi: 60 });
  assert.equal(td.prechargePsi, 38);
});

test('cycles per hour for a 7.627 gpm pump, 5 gpm demand and 12.99 gal drawdown', () => {
  near(k.cyclesPerHour(12.9927, 7.627, 5), 7.954, 0.02);
});

test('more drawdown means fewer cycles', () => {
  const small = k.cyclesPerHour(10, 15, 5);
  const large = k.cyclesPerHour(20, 15, 5);
  assert.ok(large < small);
});

test('a pump that cannot beat demand cycles forever', () => {
  assert.equal(k.cyclesPerHour(10, 5, 5), Infinity);
  assert.equal(k.cyclesPerHour(10, 4, 5), Infinity);
});

test('required tank volume for six cycles an hour', () => {
  const req = k.requiredTankGal({ pumpGpm: 7.627, demandGpm: 5, maxCycles: 6, prechargePsi: 28, cutInPsi: 30, cutOutPsi: 50 });
  near(req.drawdownNeededGal, 17.224, 0.02);
  near(req.tankGal, 58.33, 0.1);
});

test('required tank grows with a tighter cycle limit', () => {
  const six = k.requiredTankGal({ pumpGpm: 15, demandGpm: 5, maxCycles: 6 });
  const four = k.requiredTankGal({ pumpGpm: 15, demandGpm: 5, maxCycles: 4 });
  assert.ok(four.tankGal > six.tankGal);
});

test('analysis warns on a small tank and a shallow pump setting', () => {
  const r = k.analyze({
    pumpingLevelFt: 120, riseFt: 10, pressurePsi: 40, pipeSize: '1', pipeLengthFt: 220,
    pumpId: 'p15', demandGpm: 5, tankGal: 44, prechargePsi: 28, cutInPsi: 30, cutOutPsi: 50,
    settingDepthFt: 100, wellDepthFt: 260,
  });
  assert.ok(r.warnings.some((w) => /cycles above 6/i.test(w)));
  assert.ok(r.warnings.some((w) => /less than 10 ft below the pumping level/i.test(w)));
  near(r.tank.drawdownGal, 12.993, 0.02);
  near(r.tank.cyclesPerHour, 7.954, 0.02);
});

test('analysis warns when the pump sits near the well bottom', () => {
  const r = k.analyze({ pumpingLevelFt: 100, pressurePsi: 40, pipeSize: '1', pipeLengthFt: 120, pumpId: 'p15', settingDepthFt: 240, wellDepthFt: 242 });
  assert.ok(r.warnings.some((w) => /within 5 ft of the well bottom/i.test(w)));
});

test('analysis warns when static head kills the curve', () => {
  const r = k.analyze({ pumpingLevelFt: 400, pressurePsi: 40, pipeSize: '1', pipeLengthFt: 500, pumpId: 'p15' });
  assert.ok(r.warnings.some((w) => /exceeds the pump shutoff head/i.test(w)));
});

test('analysis warns when flow falls below demand', () => {
  const r = k.analyze({ pumpingLevelFt: 120, pressurePsi: 45, pipeSize: '1', pipeLengthFt: 220, pumpId: 'p15', demandGpm: 12 });
  assert.ok(r.warnings.some((w) => /below the demand/i.test(w)));
});

test('specific capacity is flow over drawdown', () => {
  near(k.specificCapacity(12, 4), 3);
  assert.throws(() => k.specificCapacity(12, 0), /drawdown must be positive/);
});

test('larger pipe raises the operating flow at the same lift', () => {
  const thin = k.analyze({ pumpingLevelFt: 60, riseFt: 5, pressurePsi: 30, pipeSize: '1', pipeLengthFt: 220, pumpId: 'p35', demandGpm: 5 });
  const thick = k.analyze({ pumpingLevelFt: 60, riseFt: 5, pressurePsi: 30, pipeSize: '2', pipeLengthFt: 220, pumpId: 'p35', demandGpm: 5 });
  assert.ok(thick.qGpm > thin.qGpm);
  assert.ok(thick.frictionFt < thin.frictionFt);
});

test('a stronger pump curve delivers more flow against the same system', () => {
  const weak = k.analyze({ pumpingLevelFt: 60, riseFt: 5, pressurePsi: 20, pipeSize: '2', pipeLengthFt: 220, pumpId: 'p10', demandGpm: 5 });
  const strong = k.analyze({ pumpingLevelFt: 60, riseFt: 5, pressurePsi: 20, pipeSize: '2', pipeLengthFt: 220, pumpId: 'p25', demandGpm: 5 });
  assert.ok(strong.qGpm > weak.qGpm);
});


