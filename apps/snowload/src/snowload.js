// SnowLoad kernel — ASCE 7-16 Chapter 7 roof snow loads.
// Pure functions, no I/O. Loads in psf on the horizontal projection, lengths in ft.
// Every routine is a formula from ASCE 7-16 with the citation in the comment.

const PSF_TO_KPA = 0.0478802589;   // 1 psf = 0.04788026 kPa
const FT_TO_M = 0.3048;
const PCF_TO_KGM3 = 16.018463;

function num(v, fallback) {
  if (v === undefined || v === null || v === '') {
    if (fallback !== undefined) return fallback;
    throw new Error('not a number');
  }
  const n = Number(v);
  if (!Number.isFinite(n)) {
    if (fallback !== undefined) return fallback;
    throw new Error('not a number');
  }
  return n;
}

function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

// ---- Table 7.3-1 exposure factor Ce -------------------------------------
// rows: terrain category; cols: fully exposed / partially exposed / sheltered
const CE_TABLE = {
  A: { fully: null, partial: 1.1, sheltered: 1.3 },   // large city centre: fully exposed N/A
  B: { fully: 0.9, partial: 1.0, sheltered: 1.2 },    // urban / suburban
  C: { fully: 0.9, partial: 1.0, sheltered: 1.1 },    // open terrain, scattered obstructions
  D: { fully: 0.8, partial: 0.9, sheltered: 1.0 },    // unobstructed, wind over open water
  ABOVE_TREELINE: { fully: 0.7, partial: 0.8, sheltered: null },
  ALASKA_TREES_2MI: { fully: 0.7, partial: 0.8, sheltered: null },
};

function exposureFactor(terrain, exposure) {
  const row = CE_TABLE[String(terrain || 'B').toUpperCase()];
  if (!row) throw new Error('unknown terrain category: ' + terrain);
  const key = String(exposure || 'partially').toLowerCase();
  const k = key.startsWith('full') ? 'fully' : key.startsWith('shel') ? 'sheltered' : 'partial';
  const v = row[k];
  if (v === null || v === undefined) {
    throw new Error('exposure ' + exposure + ' does not exist for terrain ' + terrain);
  }
  return v;
}

// ---- Table 1.5-2 snow importance factor Is ------------------------------
const IMPORTANCE = { I: 0.8, II: 1.0, III: 1.1, IV: 1.2 };

function importanceFactor(riskCategory) {
  const k = String(riskCategory || 'II').toUpperCase();
  if (!(k in IMPORTANCE)) throw new Error('unknown risk category: ' + riskCategory);
  return IMPORTANCE[k];
}

// ---- Table 7.3-2 thermal factor Ct -------------------------------------
const THERMAL = {
  heated: 1.0,           // all structures except as indicated below
  coldVentilated: 1.1,   // kept just above freezing / cold ventilated roof (R > 25)
  unheated: 1.2,         // unheated and open-air structures
  freezer: 1.3,          // intentionally kept below freezing
  heatedGreenhouse: 0.85 // continuously heated greenhouse, roof R < 2.0
};

function thermalFactor(condition) {
  const k = String(condition || 'heated');
  if (!(k in THERMAL)) throw new Error('unknown thermal condition: ' + condition);
  return THERMAL[k];
}

// ---- Figure 7.4-1 slope factor Cs --------------------------------------
// Two straight-line families: flat at 1.0 up to a breakpoint A, then linear to 0 at 70 deg.
// Breakpoints: warm 5 / 30, Ct 1.1 -> 10 / 37.5, Ct >= 1.2 -> 15 / 45 (slippery / other).
function slopeBreakpoint(ct, slippery) {
  const c = num(ct);
  const slip = !!slippery;
  if (c <= 1.0) return slip ? 5 : 30;
  if (c <= 1.1) return slip ? 10 : 37.5;
  return slip ? 15 : 45;
}

function slopeFactor(thetaDeg, ct, slippery) {
  const t = Math.max(0, num(thetaDeg, 0));
  const a = slopeBreakpoint(ct, slippery);
  if (t <= a) return 1;
  if (t >= 70) return 0;
  return (70 - t) / (70 - a);
}

// ---- Eq. 7.3-1 flat roof snow load --------------------------------------
function flatRoofLoad(pg, ce, ct, is) {
  return 0.7 * num(pg) * num(ce) * num(ct) * num(is);
}

// ---- Eq. 7.4-1 sloped roof snow load ------------------------------------
function slopedRoofLoad(pf, thetaDeg, ct, slippery) {
  return num(pf) * slopeFactor(thetaDeg, ct, slippery);
}

// ---- Section 7.3.4 minimum uniform load ---------------------------------
// pm = Is * min(pg, 20), applies only where the roof slope is below 15 deg.
function minimumLoad(pg, is, thetaDeg) {
  const t = num(thetaDeg, 0);
  if (t >= 15) return 0;
  return num(is) * Math.min(num(pg), 20);
}

// ---- Section 7.10 rain-on-snow surcharge ---------------------------------
// 5 psf added to the balanced load when 0 < pg <= 20 psf and theta < W/50 (W = eave-to-ridge, ft).
function rainOnSnowSurcharge(pg, thetaDeg, W) {
  const p = num(pg);
  const t = num(thetaDeg, 0);
  const w = num(W, 0);
  if (!(p > 0 && p <= 20)) return 0;
  if (w > 0 && t < w / 50) return 5;
  if (w <= 0) return 0;
  return 0;
}

// ---- Eq. 7.7-1 snow density for drift ------------------------------------
function snowDensity(pg) {
  return Math.min(0.13 * num(pg) + 14, 30);
}

// ---- Drift height Eq. 7.7-1 (leeward) ------------------------------------
function driftHeight(fetchFt, pg) {
  const lu = Math.max(1, num(fetchFt));
  const raw = 0.43 * Math.pow(lu, 1 / 3) * Math.pow(num(pg) + 10, 1 / 4) - 1.5;
  return Math.max(0, raw);
}

// ---- Roof step / parapet drift -------------------------------------------
// leeward height governs unless the windward expression (0.75 x same form) is taller.
// hc = clear height at the step; when hd >= hc the drift is full-height and wider than 4 hd.
function stepDrift(pg, leewardFetchFt, windwardFetchFt, clearHeightFt) {
  const gamma = snowDensity(pg);
  const hdL = driftHeight(leewardFetchFt, pg);
  const hdW = windwardFetchFt ? 0.75 * driftHeight(windwardFetchFt, pg) : 0;
  const hd = Math.max(hdL, hdW);
  const hc = num(clearHeightFt, 0);
  const full = hc > 0 ? hd >= hc : false;
  const height = full ? hc : hd;
  const pd = height * gamma;
  const width = full ? Math.max(4 * height, 8) : 4 * height;
  return {
    governing: hdL >= hdW ? 'leeward' : 'windward',
    hdLeeward: hdL, hdWindward: hdW, hd,
    gamma, pd, height: height, width: width,
    fullHeight: full, clearHeight: hc,
    lengthOfDrift: full ? 8 : 4 * height,
  };
}

// ---- Section 7.6.1 unbalanced snow load applicability --------------------
// Hip and gable roofs: need the case for 1/2:12 (2.38 deg) through 7:12 (30.26 deg).
function unbalancedApplies(thetaDeg) {
  const t = num(thetaDeg, 0);
  return t >= 2.38 && t <= 30.26;
}

// ---- unit helpers --------------------------------------------------------
function psfToKPa(v) { return num(v) * PSF_TO_KPA; }
function kPaToPsf(v) { return num(v) / PSF_TO_KPA; }
function ftToM(v) { return num(v) * FT_TO_M; }
function mToFt(v) { return num(v) / FT_TO_M; }
function pcfToKgM3(v) { return num(v) * PCF_TO_KGM3; }
function pitchToDegrees(risePer12) { return Math.atan(num(risePer12) / 12) * 180 / Math.PI; }
function degreesToPitch(deg) { return 12 * Math.tan(num(deg) * Math.PI / 180); }

// ---- one-call evaluation -------------------------------------------------
// Everything the app needs for one roof plane, in US units plus SI echoes.
function evaluate(input) {
  const i = input || {};
  const pg = num(i.pg);
  if (pg < 0) throw new Error('pg must be >= 0');
  const theta = i.theta !== undefined ? num(i.theta, 0) : pitchToDegrees(num(i.pitch, 0));
  const ct = i.ct !== undefined ? num(i.ct) : thermalFactor(i.thermal);
  const ce = i.ce !== undefined ? num(i.ce) : exposureFactor(i.terrain, i.exposure);
  const is = i.is !== undefined ? num(i.is) : importanceFactor(i.risk);
  const slippery = !!i.slippery;

  const pf = flatRoofLoad(pg, ce, ct, is);
  const cs = slopeFactor(theta, ct, slippery);
  const psBalanced = pf * cs;
  const pm = minimumLoad(pg, is, theta);
  const rain = rainOnSnowSurcharge(pg, theta, i.eaveToRidge);
  const balanced = Math.max(psBalanced, pm) + rain;

  const drift = i.leewardFetch
    ? stepDrift(pg, i.leewardFetch, i.windwardFetch, i.clearHeight)
    : null;

  return {
    pg, theta, ce, ct, is, slippery,
    pf, cs, ps: psBalanced, pm, rainSurcharge: rain,
    balanced, reaction: balanced,
    unbalancedRequired: unbalancedApplies(theta),
    drift,
    si: {
      pf: psfToKPa(pf), ps: psfToKPa(psBalanced), balanced: psfToKPa(balanced),
      pm: psfToKPa(pm), rain: psfToKPa(rain),
      gammaKgM3: drift ? pcfToKgM3(drift.gamma) : null,
      pdKPa: drift ? psfToKPa(drift.pd) : null,
      hdM: drift ? ftToM(drift.hd) : null,
      widthM: drift ? ftToM(drift.width) : null,
    },
  };
}

module.exports = {
  CE_TABLE, IMPORTANCE, THERMAL,
  exposureFactor, importanceFactor, thermalFactor,
  slopeBreakpoint, slopeFactor,
  flatRoofLoad, slopedRoofLoad, minimumLoad, rainOnSnowSurcharge,
  snowDensity, driftHeight, stepDrift, unbalancedApplies,
  psfToKPa, kPaToPsf, ftToM, mToFt, pcfToKgM3,
  pitchToDegrees, degreesToPitch,
  evaluate,
};
