'use strict';
const test = require('node:test');
const assert = require('node:assert');
const N = require('../src/necload.js');

// Golden cases are hand-computed from the 220.82 formula in src/necload.js.
// If a number here changes, the kernel changed — check it against the clause, do not
// just update the expectation.

const BASE = {
  areaSqFt: 1500,
  smallApplianceCircuits: 2,
  laundryCircuit: true,
  appliances: [],
  hvac: { type: 'ac', acVa: 4000 },
};

test('base 1500 sq ft: general load splits at 3 kVA, AC at 100%', () => {
  const r = N.sizeService(BASE);
  assert.strictEqual(r.generalVa, 9000); // 4500 lighting + 3000 circuits + 1500 laundry
  assert.strictEqual(r.generalDemand, 5100); // 3000 + 0.35 × 6000
  assert.strictEqual(r.hvacVa, 4000);
  assert.strictEqual(r.totalVa, 9100);
  assert.strictEqual(r.amps, 37.9); // 9100 / 240
  assert.strictEqual(r.recommendedService, 100);
  assert.strictEqual(r.headroomPct, 62.1);
});

test('appliances are added at 100% of nameplate', () => {
  const r = N.sizeService({
    areaSqFt: 2000,
    smallApplianceCircuits: 3,
    appliances: [
      { name: 'Water heater', va: 4500 },
      { name: 'Range', va: 8000 },
      { name: 'Dryer', va: 5500 },
    ],
    hvac: { type: 'ac', acVa: 5000 },
  });
  assert.strictEqual(r.generalVa, 12000);
  assert.strictEqual(r.generalDemand, 6150);
  assert.strictEqual(r.applianceVa, 18000);
  assert.strictEqual(r.totalVa, 29150);
  assert.strictEqual(r.recommendedService, 125);
});

test('heat pump adds compressor at 100% and aux heat at 65%', () => {
  const r = N.sizeService({
    areaSqFt: 2000,
    smallApplianceCircuits: 2,
    hvac: { type: 'heatpump', compressorVa: 4800, auxVa: 10000 },
  });
  assert.strictEqual(r.hvacVa, 11300); // 4800 + 6500
  assert.strictEqual(r.generalDemand, 5625); // 3000 + 0.35 × 7500
  assert.strictEqual(r.totalVa, 16925);
  assert.strictEqual(r.amps, 70.5);
  assert.strictEqual(r.recommendedService, 100);
});

test('electric space heating with 4 or fewer units takes 65%', () => {
  const r = N.sizeService({ areaSqFt: 2000, hvac: { type: 'electricHeat', heatVa: 15000, units: 2 } });
  assert.strictEqual(r.hvacVa, 9750);
  assert.strictEqual(r.hvacOption, 'electricHeat');
});

test('electric space heating with more than 4 units stays at 100%', () => {
  const r = N.sizeService({ areaSqFt: 2000, hvac: { type: 'electricHeat', heatVa: 15000, units: 5 } });
  assert.strictEqual(r.hvacVa, 15000);
});

test('largest heating or A/C option wins when several are entered', () => {
  const r = N.sizeService({
    areaSqFt: 1800,
    hvac: { type: 'ac', acVa: 6000, compressorVa: 3000, auxVa: 8000 },
  });
  // heat pump = 3000 + 5200 = 8200 > AC 6000
  assert.strictEqual(r.hvacVa, 8200);
  assert.strictEqual(r.hvacOption, 'heatpump');
});

test('laundry circuit can be excluded', () => {
  const r = N.sizeService({ areaSqFt: 1500, smallApplianceCircuits: 2, laundryCircuit: false, hvac: { type: 'ac', acVa: 4000 } });
  assert.strictEqual(r.generalVa, 7500);
  assert.strictEqual(r.generalDemand, 4575); // 3000 + 0.35 × 4500
});

test('big house with heavy appliances lands on a 200 A service', () => {
  const r = N.sizeService({
    areaSqFt: 4000,
    smallApplianceCircuits: 3,
    appliances: [{ name: 'Range', va: 12000 }, { name: 'Dryer', va: 5500 }, { name: 'Water heater', va: 4500 }, { name: 'EV charger', va: 3000 }],
    hvac: { type: 'electricHeat', heatVa: 15000, units: 3 },
  });
  assert.strictEqual(r.generalVa, 18000);
  assert.strictEqual(r.generalDemand, 8250);
  assert.strictEqual(r.applianceVa, 25000);
  assert.strictEqual(r.hvacVa, 9750);
  assert.strictEqual(r.totalVa, 43000);
  assert.strictEqual(r.recommendedService, 200);
});

test('floor area is required', () => {
  assert.throws(() => N.sizeService({ areaSqFt: 0 }), /Floor area/);
  assert.throws(() => N.sizeService({}), /Floor area/);
});

test('missing HVAC produces a warning, not a failure', () => {
  const r = N.sizeService({ areaSqFt: 1200, appliances: [{ name: 'Range', va: 8000 }] });
  assert.strictEqual(r.hvacVa, 0);
  assert.ok(r.warnings.some((w) => /heating or A\/C/i.test(w)));
});

test('service beyond 400 A is reported instead of silently clamped', () => {
  const r = N.sizeService({
    areaSqFt: 6000,
    appliances: [{ name: 'Range', va: 20000 }, { name: 'Dryer', va: 12000 }, { name: 'Shop', va: 40000 }],
    hvac: { type: 'electricHeat', heatVa: 30000, units: 6 },
  });
  assert.ok(r.totalVa / 240 > 400);
  assert.strictEqual(r.recommendedService, null);
  assert.ok(r.warnings.some((w) => /400 A/.test(w)));
});

test('spare capacity answers "can I add a 40 A EV charger on 200 A?"', () => {
  const r = N.sizeService(BASE);
  const spare = N.spareCapacity(r, 200);
  assert.strictEqual(spare.capacityVa, 48000);
  assert.strictEqual(spare.spareVa, 38900);
  assert.strictEqual(spare.overloaded, false);
  assert.strictEqual(N.spareCapacity({ totalVa: 50000 }, 200).overloaded, true);
});

