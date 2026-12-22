'use strict';

const test = require('node:test');
const assert = require('node:assert');
const K = require('../src/arcinput.js');

const close = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b}`);

test('arc energy: 25V 200A 200mm/min = 1.5 kJ/mm', () => {
  close(K.arcEnergyKJmm(25, 200, 200), 1.5);
});

test('arc energy: 28V 180A 150mm/min = 2.016 kJ/mm', () => {
  close(K.arcEnergyKJmm(28, 180, 150), 2.016);
});

test('arc energy: 24V 250A 300mm/min = 1.2 kJ/mm', () => {
  close(K.arcEnergyKJmm(24, 250, 300), 1.2);
});

test('arc energy: zero speed is rejected', () => {
  assert.throws(() => K.arcEnergyKJmm(25, 200, 0), /travelSpeed must be > 0/);
});

test('arc energy: negative current is rejected', () => {
  assert.throws(() => K.arcEnergyKJmm(25, -200, 200), /current must be > 0/);
});

test('default efficiency: smaw = 0.80', () => {
  close(K.defaultEfficiency('smaw'), 0.8);
});

test('default efficiency: gmaw = 0.85', () => {
  close(K.defaultEfficiency('gmaw'), 0.85);
});

test('default efficiency: saw = 0.95', () => {
  close(K.defaultEfficiency('saw'), 0.95);
});

test('default efficiency: gtaw = 0.675', () => {
  close(K.defaultEfficiency('gtaw'), 0.675);
});

test('default efficiency: unknown process is rejected', () => {
  assert.throws(() => K.defaultEfficiency('laser'), /unknown process/);
});

test('heat input: 1.5 kJ/mm × 0.80 = 1.2', () => {
  close(K.heatInputKJmm(25, 200, 200, { eta: 0.8 }), 1.2);
});

test('heat input: gmaw default 0.85 → 1.275', () => {
  close(K.heatInputKJmm(25, 200, 200, { process: 'gmaw' }), 1.275);
});

test('heat input: eta override 0.95 → 1.425', () => {
  close(K.heatInputKJmm(25, 200, 200, { eta: 0.95 }), 1.425);
});

test('heat input: eta above 1.05 is rejected', () => {
  assert.throws(() => K.heatInputKJmm(25, 200, 200, { eta: 1.2 }), /eta must be <= 1.05/);
});

test('travel speed inverse: 1.5 kJ/mm, 25V, 200A, eta 0.8 → 160 mm/min', () => {
  close(K.travelSpeedForHeatInput(1.5, 25, 200, { eta: 0.8 }), 160);
});

test('travel speed inverse round-trips through heat input', () => {
  const s = K.travelSpeedForHeatInput(1.2, 26, 210, { process: 'fcaw' });
  close(K.heatInputKJmm(26, 210, s, { process: 'fcaw' }), 1.2, 1e-9);
});

test('unit conversion: 1.5 kJ/mm = 38.1 kJ/in', () => {
  close(K.toKJin(1.5), 38.1);
});

test('unit conversion: 1.5 kJ/mm = 15 kJ/cm', () => {
  close(K.toKJcm(1.5), 15);
});

test('unit conversion: 1.5 kJ/mm = 1500 J/mm', () => {
  close(K.toJmm(1.5), 1500);
});

test('unit conversion: 10 ipm = 254 mm/min', () => {
  close(K.ipmToMmMin(10), 254);
});

test('unit conversion: 254 mm/min = 10 ipm', () => {
  close(K.mmMinToIpm(254), 10);
});

test('wire area: 1.2 mm = 1.130973 mm²', () => {
  close(K.wireAreaMm2(1.2), Math.PI * 1.44 / 4, 1e-9);
});

test('wire area: 0.9 mm = 0.636172 mm²', () => {
  close(K.wireAreaMm2(0.9), Math.PI * 0.81 / 4, 1e-9);
});

test('wire area: zero or negative diameter is rejected', () => {
  assert.throws(() => K.wireAreaMm2(0), /wireDiameter must be > 0/);
  assert.throws(() => K.wireAreaMm2(-1), /wireDiameter must be > 0/);
});

test('deposition: 1.2 mm wire, 5 m/min, steel = 2.66344 kg/h', () => {
  close(K.depositionKgH(5, 1.2, { density: K.DENSITY.steel }), 2.66344, 1e-4);
});

test('deposition: stainless 7.9 g/cm³ = 2.68041 kg/h', () => {
  close(K.depositionKgH(5, 1.2, { density: K.DENSITY.stainless }), 2.68041, 1e-4);
});

test('deposition: 90% deposition efficiency = 2.39710 kg/h', () => {
  close(K.depositionKgH(5, 1.2, { depositionEfficiency: 0.9 }), 2.39710, 1e-4);
});

test('deposition: efficiency above 1 is rejected', () => {
  assert.throws(() => K.depositionKgH(5, 1.2, { depositionEfficiency: 1.2 }), /between 0 and 1/);
});

test('filler per meter: 2.66344 kg/h at 200 mm/min = 0.221953 kg/m', () => {
  close(K.fillerPerMeterKg(2.66344, 200), 0.221953, 1e-5);
});

test('filler per meter: at 400 mm/min halves to 0.110977 kg/m', () => {
  close(K.fillerPerMeterKg(2.66344, 400), 0.110977, 1e-5);
});

test('arc time per meter: 200 mm/min = 5 min/m', () => {
  close(K.arcTimePerMeterMin(200), 5);
});

test('arc time per meter: 400 mm/min = 2.5 min/m', () => {
  close(K.arcTimePerMeterMin(400), 2.5);
});

test('cost per meter: filler + labor at 25% operator factor', () => {
  // 0.221953 kg/m × $8/kg = 1.77562; 5 min arc / 0.25 = 20 min @ $60/h = 20.0
  close(K.costPerMeter(200, 0.221953, { fillerPricePerKg: 8, laborPerHour: 60, operatorFactor: 0.25 }), 21.77562, 1e-4);
});

test('cost per meter: operator factor above 1 is rejected', () => {
  assert.throws(() => K.costPerMeter(200, 0.2, { operatorFactor: 1.2 }), /operatorFactor must be <= 1/);
});

test('CE IIW: C .20 Mn 1.0 Cr .1 Mo .02 Ni .2 Cu .1 = 0.41067', () => {
  close(K.ceIIW({ C: 0.2, Mn: 1.0, Cr: 0.1, Mo: 0.02, Ni: 0.2, Cu: 0.1 }), 0.4106667, 1e-6);
});

test('CE IIW: A36 style C .25 Mn 1.0 = 0.41667', () => {
  close(K.ceIIW({ C: 0.25, Mn: 1.0 }), 0.4166667, 1e-6);
});

test('CE IIW: negative element is rejected', () => {
  assert.throws(() => K.ceIIW({ C: -0.1 }), /C must be >= 0/);
});

test('preheat band: CE 0.35 → none (ambient ≥ 5 °C)', () => {
  const b = K.preheatBand(0.35);
  assert.equal(b.band, 'none');
  assert.equal(b.minC, 5);
});

test('preheat band: CE 0.45 → low 100–150 °C', () => {
  const b = K.preheatBand(0.45);
  assert.equal(b.band, 'low');
  assert.equal(b.minC, 100);
  assert.equal(b.maxC, 150);
});

test('preheat band: CE 0.55 → mid 150–200 °C', () => {
  const b = K.preheatBand(0.55);
  assert.equal(b.band, 'mid');
});

test('preheat band: CE 0.65 → high 200–250 °C', () => {
  const b = K.preheatBand(0.65);
  assert.equal(b.band, 'high');
  assert.equal(b.minC, 200);
  assert.equal(b.maxC, 250);
});

test('limit status: 1.2 vs 1.5 → ok', () => {
  const r = K.limitStatus(1.2, 1.5);
  assert.equal(r.status, 'ok');
  close(r.headroom, 0.3);
});

test('limit status: exactly at limit → near, not over', () => {
  const r = K.limitStatus(1.5, 1.5);
  assert.equal(r.status, 'near');
  close(r.ratio, 1);
});

test('limit status: 1.36 vs 1.5 (90.7%) → near', () => {
  assert.equal(K.limitStatus(1.36, 1.5).status, 'near');
});

test('limit status: 1.6 vs 1.5 → over with headroom -0.1', () => {
  const r = K.limitStatus(1.6, 1.5);
  assert.equal(r.status, 'over');
  close(r.headroom, -0.1);
});

test('interpass: 120 within 100–150 → in', () => {
  assert.equal(K.interpassCheck(120, 100, 150).status, 'in');
});

test('interpass: 90 below 100 → below, delta -10', () => {
  const r = K.interpassCheck(90, 100, 150);
  assert.equal(r.status, 'below');
  close(r.delta, -10);
});

test('interpass: 160 above 150 → above, delta 10', () => {
  const r = K.interpassCheck(160, 100, 150);
  assert.equal(r.status, 'above');
  close(r.delta, 10);
});

test('interpass: min above max is rejected', () => {
  assert.throws(() => K.interpassCheck(100, 200, 150), /min must be <= max/);
});

test('evaluate: full case matches component values', () => {
  const r = K.evaluate({
    process: 'gmaw', voltage: 25, current: 200, travelSpeed: 200,
    maxHeatInput: 1.5, wireDiameter: 1.2, wfs: 5, ce: 0.45, depositionEfficiency: 0.9,
  });
  close(r.heatInputKJmm, 1.275);
  close(r.heatInputKJin, 32.385);
  assert.equal(r.limit.status, 'ok');
  close(r.depositionKgH, 2.39710, 1e-4);
  close(r.fillerPerMeterKg, 0.199758, 1e-4);
  close(r.arcTimePerMeterMin, 5);
  assert.equal(r.preheat.band, 'low');
});

test('evaluate: minimal case has no deposition keys', () => {
  const r = K.evaluate({ voltage: 25, current: 200, travelSpeed: 200 });
  assert.equal(r.process, 'smaw');
  assert.equal(r.depositionKgH, undefined);
  assert.equal(r.limit, undefined);
});

test('evaluate: unknown process rejected', () => {
  assert.throws(() => K.evaluate({ process: 'plasma', voltage: 25, current: 200, travelSpeed: 200 }), /unknown process/);
});

test('evaluate: ipm is derived from mm/min', () => {
  const r = K.evaluate({ voltage: 25, current: 200, travelSpeed: 254 });
  close(r.travelIpm, 10);
});
