import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SURFACE_BAR,
  P_H2O,
  F_N2,
  SALT_BAR_PER_M,
  FRESH_BAR_PER_M,
  N2_HALF_TIMES,
  N2_A,
  N2_B,
  GF_PRESETS,
  round,
  surfacePressureBar,
  ambientPressureBar,
  depthForPressureBar,
  alveolarN2Bar,
  toleratedAmbientBar,
  toleratedTissueBar,
  ceilingAmbientBar,
  initialTissues,
  loadTissues,
  supersaturationRatios,
  ndlMinutes,
  planSingleDive,
  surfaceInterval,
  residualNitrogenMinutes,
  surfaceIntervalForNdl,
  flightIntervalHours,
  ppO2Bar,
  modDepthM,
  eadDepthM,
  sacRate,
  gasPlanLitres,
  planRepetitive,
  ndlTable,
  diveWarnings,
  ndlSentence,
} from '../src/diveledger.js';

const near = (actual, expected, tol = 0.01, label = '') =>
  assert.ok(Math.abs(actual - expected) <= tol, `${label} expected ${expected} ±${tol}, got ${actual}`);

// ---------- 环境压力 ----------

test('surface pressure at sea level is 1.01325 bar', () => {
  near(surfacePressureBar(0), 1.01325, 1e-9);
});

test('surface pressure drops with altitude (1500 m)', () => {
  near(surfacePressureBar(1500), 0.8456, 0.0005);
});

test('surface pressure at 3000 m', () => {
  near(surfacePressureBar(3000), 0.7011, 0.0005);
});

test('negative altitude is rejected', () => {
  assert.throws(() => surfacePressureBar(-5), /altitudeM/);
});

test('salt water gradient matches 10.06 m per atm', () => {
  near(SALT_BAR_PER_M, SURFACE_BAR / 10.06, 1e-12);
  near(ambientPressureBar(10), 2.02046, 0.0005);
});

test('fresh water gradient matches 10.36 m per atm', () => {
  near(FRESH_BAR_PER_M, SURFACE_BAR / 10.36, 1e-12);
  near(ambientPressureBar(10, { salt: false }), 1.99131, 0.0005);
});

test('30 m sea water is 4.0349 bar', () => {
  near(ambientPressureBar(30), 4.0349, 0.0005);
});

test('pressure to depth round trip', () => {
  near(depthForPressureBar(4), 29.6538, 0.001);
  near(depthForPressureBar(ambientPressureBar(23.5)), 23.5, 1e-9);
});

test('negative depth is rejected', () => {
  assert.throws(() => ambientPressureBar(-1), /depthM/);
});

// ---------- 组织压 ----------

test('alveolar nitrogen at the surface', () => {
  near(alveolarN2Bar(SURFACE_BAR), (SURFACE_BAR - P_H2O) * F_N2, 1e-12);
  near(alveolarN2Bar(SURFACE_BAR), 0.751126, 0.0005);
});

test('alveolar nitrogen at 30 m', () => {
  near(alveolarN2Bar(ambientPressureBar(30)), 3.138868, 0.0005);
});

test('alveolar gas never goes negative below water vapour pressure', () => {
  assert.equal(alveolarN2Bar(0.05), 0);
});

test('fresh tissues start saturated at the local surface pressure', () => {
  const t = initialTissues(1500);
  assert.equal(t.length, 16);
  for (const p of t) near(p, alveolarN2Bar(surfacePressureBar(1500)), 1e-12);
});

test('one half-time moves a compartment exactly halfway to alveolar pressure', () => {
  const start = initialTissues(0);
  const pAmb = ambientPressureBar(30);
  const after = loadTissues(start, pAmb, N2_HALF_TIMES[0]); // 4 min
  const pAlv = alveolarN2Bar(pAmb);
  near(after[0], (start[0] + pAlv) / 2, 1e-9);
});

test('zero minutes leaves tissues untouched', () => {
  const start = initialTissues(0);
  const after = loadTissues(start, ambientPressureBar(30), 0);
  after.forEach((p, i) => near(p, start[i], 1e-12));
});

test('negative exposure time is rejected', () => {
  assert.throws(() => loadTissues(initialTissues(0), 3, -1), /minutes/);
});

// ---------- M 值与 GF ----------

test('tolerated tissue pressure with GF = 1 is the classic M-value line', () => {
  near(toleratedTissueBar(ambientPressureBar(30), 0, 1), 4.0349 / 0.505 + 1.2599, 0.001);
  near(toleratedTissueBar(ambientPressureBar(30), 0, 1), 9.2497, 0.002);
});

test('lower GF tightens the tolerated tissue pressure', () => {
  const p = ambientPressureBar(30);
  near(toleratedTissueBar(p, 0, 0.85), 8.4675, 0.002);
  assert.ok(toleratedTissueBar(p, 0, 0.85) < toleratedTissueBar(p, 0, 1));
});

test('tolerated ambient pressure inverts the M-value at the surface', () => {
  const allowed = toleratedTissueBar(SURFACE_BAR, 0, 1);
  near(toleratedAmbientBar(allowed, 0), SURFACE_BAR, 1e-9);
});

test('ceiling pressure inverts tolerated tissue pressure', () => {
  const ceil = ceilingAmbientBar(2.5, 0, 0.85);
  near(toleratedTissueBar(ceil, 0, 0.85), 2.5, 1e-9);
});

test('supersaturation ratio is 1 exactly on the line', () => {
  const pSurf = SURFACE_BAR;
  const onLine = toleratedTissueBar(pSurf, 0, 1);
  const ratios = supersaturationRatios([onLine, ...initialTissues(0).slice(1)], pSurf, 1);
  near(ratios[0], 1, 1e-12);
});

// ---------- NDL ----------

test('ZHL-16C NDL at 40 m (GF100/100)', () => {
  near(ndlMinutes(initialTissues(0), 40).minutes, 9.01, 0.05);
});

test('ZHL-16C NDL at 30 m (GF100/100)', () => {
  near(ndlMinutes(initialTissues(0), 30).minutes, 16.27, 0.05);
});

test('ZHL-16C NDL at 20 m (GF100/100)', () => {
  near(ndlMinutes(initialTissues(0), 20).minutes, 44.05, 0.1);
});

test('ZHL-16C NDL at 18 m (GF100/100)', () => {
  near(ndlMinutes(initialTissues(0), 18).minutes, 61.79, 0.1);
});

test('shallow water is unlimited, not merely long', () => {
  const r = ndlMinutes(initialTissues(0), 3);
  assert.equal(r.unlimited, true);
  assert.equal(r.minutes, Infinity);
});

test('NDL decreases monotonically with depth', () => {
  const table = ndlTable();
  for (let i = 1; i < table.length; i += 1) {
    assert.ok(table[i].ndlMinutes < table[i - 1].ndlMinutes, `depth ${table[i].depthM}`);
  }
});

test('GF85/85 shortens the no-stop limit at 30 m', () => {
  near(ndlMinutes(initialTissues(0), 30, { gfHigh: 85 }).minutes, 12.41, 0.05);
});

test('GF70 is stricter than GF85 at 30 m', () => {
  const g85 = ndlMinutes(initialTissues(0), 30, { gfHigh: 85 }).minutes;
  const g70 = ndlMinutes(initialTissues(0), 30, { gfHigh: 70 }).minutes;
  near(g70, 8.49, 0.05);
  assert.ok(g70 < g85);
});

test('fresh water buys a little more no-stop time at the same indicated depth', () => {
  const salt = ndlMinutes(initialTissues(0), 30).minutes;
  const fresh = ndlMinutes(initialTissues(0), 30, { salt: false }).minutes;
  near(fresh, 17.38, 0.05);
  assert.ok(fresh > salt);
});

test('altitude cuts the no-stop limit at the same depth', () => {
  const sea = ndlMinutes(initialTissues(0), 30).minutes;
  const hill = ndlMinutes(initialTissues(1500), 30, { altitudeM: 1500 }).minutes;
  near(hill, 14.0, 0.1);
  assert.ok(hill < sea);
});

test('NDL table has one row per requested depth', () => {
  const t = ndlTable({ depthsM: [12, 24, 36] });
  assert.equal(t.length, 3);
  assert.deepEqual(t.map((r) => r.depthM), [12, 24, 36]);
  near(t[0].ndlMinutes, ndlMinutes(initialTissues(0), 12).minutes, 1e-12);
});

// ---------- 一次潜水 ----------

test('30 m / 20 min ends in decompression and reports the overstay', () => {
  const d = planSingleDive({ depthM: 30, minutes: 20 });
  assert.equal(d.decoRequired, true);
  near(d.ndlMinutes, 16.27, 0.05);
  near(d.overstayMinutes, 3.73, 0.06);
  near(d.worstRatio, 1.0631, 0.002);
  assert.ok(d.warnings.includes('deco-required'));
  assert.ok(d.warnings.includes('near-limit'));
});

test('18 m / 30 min stays inside the no-stop limit', () => {
  const d = planSingleDive({ depthM: 18, minutes: 30 });
  assert.equal(d.decoRequired, false);
  assert.ok(d.worstRatio < 1);
  assert.ok(!d.warnings.includes('deco-required'));
});

test('air ppO2 at 30 m is 0.85 bar and at 60 m crosses 1.4', () => {
  near(ppO2Bar(30), 0.8465, 0.001);
  assert.ok(diveWarnings({ depthM: 60, ndlMinutes: 5, minutes: 5, decoRequired: false, maxPpO2: ppO2Bar(60) }).includes('ppO2-over-1.4'));
  assert.ok(diveWarnings({ depthM: 45, ndlMinutes: 8, minutes: 5, decoRequired: false, maxPpO2: ppO2Bar(45) }).includes('beyond-40-m'));
});

test('invalid dive inputs are rejected', () => {
  assert.throws(() => planSingleDive({ depthM: 0, minutes: 10 }), /depthM/);
  assert.throws(() => planSingleDive({ depthM: 18, minutes: -1 }), /minutes/);
});

// ---------- 水面间隔与重复潜水 ----------

test('surface interval bleeds off supersaturation', () => {
  const d = planSingleDive({ depthM: 30, minutes: 15 });
  const before = supersaturationRatios(d.tissues, SURFACE_BAR, 1);
  const after = supersaturationRatios(surfaceInterval(d.tissues, 60), SURFACE_BAR, 1);
  const maxBefore = Math.max(...before);
  const maxAfter = Math.max(...after);
  assert.ok(maxAfter < maxBefore);
});

test('residual nitrogen is zero for a clean diver', () => {
  assert.equal(residualNitrogenMinutes(initialTissues(0)), 0);
});

test('residual nitrogen eats into the next no-stop limit', () => {
  const d = planSingleDive({ depthM: 18, minutes: 40 });
  const rested = surfaceInterval(d.tissues, 60);
  const rnt = residualNitrogenMinutes(rested, { referenceDepthM: 18 });
  near(rnt, 2.57, 0.05);
  assert.ok(rnt > 0);
});

test('second dive after a short surface interval loses no-stop time', () => {
  const rp = planRepetitive({ first: { depthM: 18, minutes: 40 }, surfaceIntervalMin: 60, second: { depthM: 18 } });
  near(rp.secondNdlMinutes, 59.22, 0.1);
  assert.ok(rp.secondNdlMinutes < rp.cleanNdlMinutes);
  assert.ok(rp.rntMinutes > 0);
});

test('surface interval needed for a target NDL is zero when already there', () => {
  assert.equal(surfaceIntervalForNdl(initialTissues(0), 20, { referenceDepthM: 12 }), 0);
});

test('surface interval needed for a target NDL is long but finite', () => {
  const d = planSingleDive({ depthM: 18, minutes: 40 });
  const si = surfaceIntervalForNdl(d.tissues, 30, { referenceDepthM: 18 });
  near(si, 3.1, 0.2);
  const rested = surfaceInterval(d.tissues, si);
  assert.ok(ndlMinutes(rested, 18).minutes >= 30 - 0.05);
});

test('surface interval needed for a target NDL refuses bad targets', () => {
  assert.throws(() => surfaceIntervalForNdl(initialTissues(0), 0), /targetNdlMin/);
});

// ---------- 飞行间隔 ----------

test('flight intervals follow the single / repetitive / deco ladder', () => {
  assert.equal(flightIntervalHours({}), 12);
  assert.equal(flightIntervalHours({ divesToday: 2 }), 18);
  assert.equal(flightIntervalHours({ repetitiveDays: 3 }), 18);
  assert.equal(flightIntervalHours({ decoDive: true }), 24);
  assert.equal(flightIntervalHours({ decoDive: true, divesToday: 3 }), 24);
});

// ---------- 气体 ----------

test('MOD on air at 1.4 bar ppO2', () => {
  near(modDepthM({}), 56.19, 0.05);
});

test('MOD on EAN32 at 1.4 bar ppO2', () => {
  near(modDepthM({ fO2: 0.32 }), 33.38, 0.05);
});

test('EAD of EAN32 at 30 m is about 24.5 m', () => {
  near(eadDepthM(30, { fO2Mix: 0.32 }), 24.5, 0.05);
});

test('SAC rate from a 12 L tank, 60 bar, 30 min at 15 m', () => {
  near(sacRate({ gasUsedBar: 60, tankLitres: 12, minutes: 30, avgDepthM: 15 }), 9.5085, 0.001);
});

test('gas plan adds the reserve on top', () => {
  const g = gasPlanLitres({ sac: 16, avgDepthM: 15, minutes: 30 });
  near(g.withReserve, g.planned * 1.3, 1e-9);
  assert.ok(g.planned > 0);
});

test('SAC rejects zero duration', () => {
  assert.throws(() => sacRate({ gasUsedBar: 60, tankLitres: 12, minutes: 0, avgDepthM: 15 }), /minutes/);
});

// ---------- 呈现层 ----------

test('GF presets are present and ordered by conservatism', () => {
  assert.deepEqual(Object.keys(GF_PRESETS), ['100/100', '85/85', '40/85', '30/70']);
  assert.ok(GF_PRESETS['30/70'].low < GF_PRESETS['40/85'].low);
});

test('sentence says what the limit is and who runs the stops', () => {
  const s = ndlSentence({ depthM: 30, ndlMinutes: 16.27 });
  assert.ok(s.includes('16 min'));
  assert.ok(s.includes('decompression'));
  const u = ndlSentence({ depthM: 3, ndlMinutes: Infinity });
  assert.ok(u.includes('no no-stop limit'));
});

test('round keeps two decimals by default', () => {
  assert.equal(round(1.2345), 1.23);
  assert.equal(round(1.2355, 3), 1.236);
});

test('coefficient tables are the 16-compartment ZHL-16C set', () => {
  assert.equal(N2_HALF_TIMES.length, 16);
  assert.equal(N2_A.length, 16);
  assert.equal(N2_B.length, 16);
  assert.ok(N2_HALF_TIMES.every((t, i) => i === 0 || t > N2_HALF_TIMES[i - 1]));
  assert.ok(N2_A.every((a, i) => i === 0 || a < N2_A[i - 1]));
});
