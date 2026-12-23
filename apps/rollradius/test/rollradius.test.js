const test = require('node:test');
const assert = require('node:assert');
const K = require('../src/rollradius.js');

const close = (a, b, tol = 0.02) =>
  assert.ok(Math.abs(a - b) <= tol, `expected ${b}, got ${a}`);

test('metric size: 205/55R16 geometry', () => {
  const s = K.parseTireSize('205/55R16');
  assert.strictEqual(s.kind, 'metric');
  close(s.widthMm, 205);
  close(s.sidewallMm, 112.75);
  close(s.rimIn, 16);
  close(s.nominalDiaMm, 631.9);
  close(s.overallDiaIn, 24.877);
});

test('metric size tolerates LT prefix, spaces and load index', () => {
  const s = K.parseTireSize('LT 285/70 R17 121Q');
  assert.strictEqual(s.kind, 'metric');
  close(s.nominalDiaMm, 830.8);
  close(s.sidewallMm, 199.5);
});

test('flotation size: 35x12.50R17', () => {
  const s = K.parseTireSize('35x12.50R17');
  assert.strictEqual(s.kind, 'flotation');
  close(s.sectionWidthIn, 12.5);
  close(s.widthMm, 317.5);
  close(s.nominalDiaMm, 889);
  close(s.sidewallMm, 228.6);
});

test('inch size: 31/10.50R15', () => {
  const s = K.parseTireSize('31/10.50R15');
  assert.strictEqual(s.kind, 'inch');
  close(s.nominalDiaMm, 787.4);
  close(s.widthMm, 266.7);
});

test('garbage size is rejected', () => {
  assert.throws(() => K.parseTireSize('big tire'), /unrecognised/);
  assert.throws(() => K.parseTireSize(''), /empty/);
});

test('effective diameter applies the deflection factor', () => {
  close(K.effectiveDiaMm('205/55R16', 0.97), 612.943);
  close(K.effectiveDiaMm('205/55R16', 1), 631.9);
  assert.throws(() => K.effectiveDiaMm('205/55R16', 0.5), /factor/);
});

test('revs per mile and per km', () => {
  const eff = K.effectiveDiaMm('205/55R16', 0.97);
  close(K.revsPerMile(eff), 835.76, 0.05);
  close(K.revsPerKm(eff), 519.31, 0.05);
  // nominal (undeflected) turns fewer times per mile than the effective radius
  assert.ok(K.revsPerMile(631.9) < K.revsPerMile(eff));
});

test('speedometer error: taller tire reads slow', () => {
  const e = K.speedoError('205/55R16', '215/60R16', { indicated: 60 });
  close(e.pct, 5.1426, 0.01);
  close(e.actual, 63.086, 0.05);
  assert.ok(e.ratio > 1);
});

test('speedometer error: same size is zero', () => {
  const e = K.speedoError('205/55R16', '205/55R16');
  close(e.pct, 0, 1e-9);
  close(e.actual, 60);
});

test('speedometer error: smaller tire reads fast', () => {
  const e = K.speedoError('215/60R16', '205/55R16', { indicated: 100 });
  assert.ok(e.pct < 0);
  close(e.pct, (1 / 1.05143 - 1) * 100, 0.01);
});

test('gearing: rpm at 60 mph, 3.55 axle, 0.69 overdrive, 31 inch tire', () => {
  close(K.engineRpm({ speedMph: 60, gearRatio: 0.69, finalDrive: 3.55, diaIn: 31 }), 1592.97, 0.05);
});

test('gearing: rpm and speed invert each other', () => {
  const rpm = K.engineRpm({ speedMph: 62, gearRatio: 1, finalDrive: 4.1, diaIn: 28.5 });
  close(K.speedFromRpm({ rpm, gearRatio: 1, finalDrive: 4.1, diaIn: 28.5 }), 62, 1e-9);
});

test('measured calibration: 520 revolutions over 1 km', () => {
  const m = K.sizeFromMeasured(1000, 520);
  close(m.circumferenceMm, 1923.08, 0.05);
  close(m.diaMm, 612.14, 0.05);
  close(m.revsPerMile, 836.86, 0.05);
  assert.strictEqual(m.revsPerMile, 1609344 / m.circumferenceMm);
});

test('measured calibration rejects nonsense input', () => {
  assert.throws(() => K.sizeFromMeasured(0, 100), /positive/);
  assert.throws(() => K.sizeFromMeasured(1000, -3), /positive/);
});

test('load index table and interpolation', () => {
  const exact = K.loadIndexKg(91);
  assert.strictEqual(exact.kg, 615);
  assert.strictEqual(exact.exact, true);
  const mid = K.loadIndexKg(91.5);
  close(mid.kg, 622.5, 1e-9);
  assert.strictEqual(mid.exact, false);
  assert.strictEqual(K.loadIndexKg(40), null);
  assert.strictEqual(K.loadIndexKg(150), null);
});

test('recommended rim width window rounds to half inches', () => {
  const r = K.rimWidthRange(205 / 25.4);
  close(r.minIn, 5.5);
  close(r.maxIn, 7.5);
});

test('unit conversion round trip', () => {
  close(K.mphToKmh(K.kmhToMph(100)), 100, 1e-9);
  close(K.mphToKmh(60), 96.56, 0.01);
});

test('evaluate composes size, speedo, gearing and measurement', () => {
  const out = K.evaluate({
    size: '205/55R16',
    factor: 0.97,
    oldSize: '205/55R16',
    loadIndex: 91,
    gearRatio: 0.69,
    finalDrive: 3.55,
    speedMph: 60,
    measuredDistanceM: 1000,
    measuredRevolutions: 520,
  });
  close(out.effectiveDiaMm, 612.943);
  close(out.revsPerMile, 835.76, 0.05);
  assert.strictEqual(out.loadCapacity.kg, 615);
  close(out.speedo.pct, 0, 1e-9);
  close(out.gearing.rpm, 2046.36, 0.1);
  assert.ok(Math.abs(out.measured.deltaPct - 0.13) < 0.02);
  assert.strictEqual(out.size.kind, 'metric');
});

test('evaluate rejects a non-numeric factor', () => {
  assert.throws(() => K.evaluate({ size: '205/55R16', factor: 'abc' }), /not a number/);
});
