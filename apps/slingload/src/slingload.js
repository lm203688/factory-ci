// SlingLoad kernel — rigging tension and rated-capacity checks for slings.
// Pure functions, no I/O. Loads in lb, lengths in ft, angles in degrees from horizontal.
// Ratings follow ASME B30.9 practice: single-leg vertical WLL = breaking strength / design factor 5,
// and hitch modes multiply that vertical WLL (vertical 1.0 / choker 0.8 / basket 2.0).

const LB_TO_KG = 0.45359237;
const LB_TO_KN = 0.0044482216;
const TON_TO_LB = 2000;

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

// ---- hitch factors (ASME B30.9 rated capacity relative to one vertical leg) ----
const HITCH_FACTORS = { vertical: 1.0, choker: 0.8, basket: 2.0 };

function hitchFactor(hitch) {
  const k = String(hitch || 'vertical').toLowerCase();
  if (!(k in HITCH_FACTORS)) throw new Error('unknown hitch type: ' + hitch);
  return HITCH_FACTORS[k];
}

// ---- single-leg vertical WLL tables (lb) --------------------------------------
// Wire rope 6x19 IWRC EIPS: breaking strength / 5. Synthetic web 2-ply and grade 80 chain
// follow the manufacturers' published vertical ratings, which are already WLL values.
const WLL_TABLES = {
  wireRope: {
    '1/4': 1160, '3/8': 2640, '1/2': 4600, '5/8': 7160,
    '3/4': 9720, '7/8': 13200, '1': 17400,
  },
  syntheticWeb: { '1': 3200, '2': 6400, '3': 9600, '4': 12800, '6': 19200 },
  chain80: { '5/16': 2100, '3/8': 3500, '1/2': 6000, '5/8': 9000, '3/4': 12300 },
};

function wllVertical(type, size) {
  const t = WLL_TABLES[type];
  if (!t) throw new Error('unknown sling type: ' + type);
  const key = String(size).trim();
  if (!(key in t)) throw new Error('unknown size ' + size + ' for ' + type);
  return t[key];
}

function wllHitched(type, size, hitch) {
  return wllVertical(type, size) * hitchFactor(hitch);
}

// ---- leg angle efficiency (share of the vertical load carried per leg) --------
// A leg at angle A above horizontal pulls with T = legLoad / sin(A).
function angleEfficiency(angleFromHorizontalDeg) {
  const a = num(angleFromHorizontalDeg);
  if (a <= 0) return 0;
  return Math.sin(Math.min(90, a) * Math.PI / 180);
}

const ANGLE_TABLE = { 90: 1.0, 60: 0.866, 45: 0.707, 30: 0.5, 15: 0.259 };

function tableAngleEfficiency(angleFromHorizontalDeg) {
  const a = Math.round(num(angleFromHorizontalDeg));
  if (a in ANGLE_TABLE) return ANGLE_TABLE[a];
  return angleEfficiency(a);
}

// ---- symmetric leg tension ---------------------------------------------------
// Equal legs, equal angle: T = W / (n * sin(A)).
function legTension(weightLb, legs, angleFromHorizontalDeg) {
  const w = num(weightLb);
  const n = num(legs);
  if (n < 1) throw new Error('legs must be >= 1');
  if (w < 0) throw new Error('weight must be >= 0');
  const eff = angleEfficiency(angleFromHorizontalDeg);
  if (eff <= 0) throw new Error('leg angle must be > 0 degrees');
  return w / (n * eff);
}

// ---- centre of gravity split (lever rule) ------------------------------------
// Two pick points with the CoG a distance a from point 1 and b from point 2:
// point 1 takes b/(a+b) of the weight, point 2 takes a/(a+b).
function cgSplitTwo(weightLb, dist1Ft, dist2Ft) {
  const a = num(dist1Ft);
  const b = num(dist2Ft);
  if (a < 0 || b < 0) throw new Error('distances must be >= 0');
  if (a + b <= 0) throw new Error('at least one distance must be > 0');
  const w = num(weightLb);
  const share1 = b / (a + b);
  const share2 = a / (a + b);
  return {
    weight: w,
    share1, share2,
    load1: w * share1,
    load2: w * share2,
  };
}

// ---- bilinear share for a rectangular pick pattern ---------------------------
// xs / ys are the distances of the CoG from the lower corner of each axis span;
// shares are the normalised (1 - x)(1 - y) products, the standard rigging approximation
// for a rigid load carried on four points.
function bilinearShares(xs, ys) {
  const x = num(xs, 0);
  const y = num(ys, 0);
  const gx = clamp(x, 0, 1);
  const gy = clamp(y, 0, 1);
  const raw = [
    (1 - gx) * (1 - gy), gx * (1 - gy),
    (1 - gx) * gy, gx * gy,
  ];
  const total = raw.reduce((s, v) => s + v, 0);
  if (total <= 0) return [0.25, 0.25, 0.25, 0.25];
  return raw.map((v) => v / total);
}

// ---- horizontal squeeze force -------------------------------------------------
// Each leg pulls inward with H = T * cos(A); the load must resist n * H.
function horizontalForce(tensionLb, angleFromHorizontalDeg) {
  const a = clamp(num(angleFromHorizontalDeg), 0, 90) * Math.PI / 180;
  return num(tensionLb) * Math.cos(a);
}

// ---- pick the smallest sling that covers the required vertical WLL -----------
function suggestSize(type, requiredVerticalWll) {
  const table = WLL_TABLES[type];
  if (!table) throw new Error('unknown sling type: ' + type);
  const need = num(requiredVerticalWll);
  const rows = Object.keys(table)
    .map((size) => ({ size, wll: table[size] }))
    .sort((a, b) => a.wll - b.wll);
  for (const r of rows) if (r.wll >= need) return r.size;
  return null;
}

// ---- unit helpers -------------------------------------------------------------
function lbToKg(v) { return num(v) * LB_TO_KG; }
function kgToLb(v) { return num(v) / LB_TO_KG; }
function lbToKn(v) { return num(v) * LB_TO_KN; }
function tonToLb(v) { return num(v) * TON_TO_LB; }
function lbToTon(v) { return num(v) / TON_TO_LB; }

// ---- load-weight helpers -------------------------------------------------------
// Missing in the field: the tag says kg, the rigging chart says lb, and the load
// is a volume of steel or concrete. Both conversions live here so the UI never guesses.
function volumeWeightLb(volumeFt3, densityPcf) {
  return num(volumeFt3) * num(densityPcf);
}

// ---- one-call evaluation -------------------------------------------------------
// Everything the app needs for one lift, in US units with SI echoes.
function evaluate(input) {
  const i = input || {};
  const weightLb = i.weightLb !== undefined ? num(i.weightLb) : kgToLb(num(i.weightKg));
  if (weightLb < 0) throw new Error('weight must be >= 0');
  const legs = num(i.legs, 2);
  const angle = i.angle !== undefined ? num(i.angle) : num(i.angleFromHorizontal, 60);
  const hitch = i.hitch || 'vertical';
  const factor = hitchFactor(hitch);

  // load per leg: symmetric by default, otherwise the CoG lever rule on two points
  const cogUsed = !!(i.cog && (i.cog.dist1 !== undefined || i.cog.dist2 !== undefined));
  let legLoads;
  if (cogUsed) {
    const split = cgSplitTwo(weightLb, i.cog.dist1, i.cog.dist2);
    legLoads = [split.load1, split.load2];
  } else if (legs > 1) {
    legLoads = new Array(Math.round(legs)).fill(weightLb / Math.round(legs));
  } else {
    legLoads = [weightLb];
  }

  const eff = angleEfficiency(angle);
  if (eff <= 0) throw new Error('leg angle must be > 0 degrees');
  const tensions = legLoads.map((l) => l / eff);
  const maxTension = Math.max.apply(null, tensions);
  const totalTension = tensions.reduce((s, v) => s + v, 0);

  // capacity check
  let wll = null;
  let wllHitch = null;
  let util = null;
  let pass = null;
  let sizeSuggestion = null;
  if (i.slingType && i.size) {
    wll = wllVertical(i.slingType, i.size);
    wllHitch = wll * factor;
    util = maxTension / wllHitch;
    pass = util <= 1.0;
  }
  if (i.slingType) {
    sizeSuggestion = suggestSize(i.slingType, maxTension / factor);
  }

  const hForce = tensions.map((t) => horizontalForce(t, angle));
  const totalHorizontal = hForce.reduce((s, v) => s + v, 0);

  const warnings = [];
  if (angle < 30) warnings.push('leg angle below 30 deg: tension per leg is more than double the share of the load');
  if (angle < 45) warnings.push('leg angle below 45 deg: use a spreader bar or lengthen the sling');
  if (pass === false) warnings.push('overload: required WLL per leg ' + Math.round(maxTension / factor) + ' lb vs rated ' + Math.round(wll) + ' lb');
  if (i.cog && Math.abs(num(i.cog.dist1, 0) - num(i.cog.dist2, 0)) > 0.15 * (num(i.cog.dist1, 0) + num(i.cog.dist2, 0))) {
    warnings.push('off-centre CoG: the short side carries most of the load, re-check both legs');
  }
  if (Math.abs(angle - 90) > 0.5 && totalHorizontal > 0) {
    warnings.push('inward squeeze ' + Math.round(totalHorizontal) + ' lb: the load or a spreader must resist it');
  }

  return {
    weightLb, legs: Math.round(legs), angle, hitch, hitchFactor: factor,
    cogUsed, legLoads, tensions, maxTension, totalTension,
    wll, wllHitched: wllHitch, utilization: util, pass,
    sizeSuggestion, horizontal: hForce, totalHorizontal,
    angleEfficiency: eff,
    warnings,
    si: {
      weightKg: lbToKg(weightLb),
      maxTensionKg: lbToKg(maxTension),
      maxTensionKn: lbToKn(maxTension),
      wllKn: wllHitch === null ? null : lbToKn(wllHitch),
      horizontalN: lbToKn(totalHorizontal) * 1000,
    },
  };
}

module.exports = {
  HITCH_FACTORS, WLL_TABLES, ANGLE_TABLE,
  hitchFactor, wllVertical, wllHitched,
  angleEfficiency, tableAngleEfficiency, legTension,
  cgSplitTwo, bilinearShares, horizontalForce, suggestSize,
  lbToKg, kgToLb, lbToKn, tonToLb, lbToTon, volumeWeightLb,
  evaluate,
};
