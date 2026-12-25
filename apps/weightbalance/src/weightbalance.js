// WeightBalance kernel — aircraft weight & balance, offline.
// Units inside the kernel: pounds and inches. SI only at the edges (`si`).
// Envelope limits are linear between breakpoints, the way a POH draws them.
// No envelope numbers live here: every aircraft type comes from data with a provenance tag.

const LB_PER_KG = 2.2046226218;
const IN_PER_MM = 25.4;
const LB_PER_GAL_AVGAS = 6.0;
const EPS = 1e-9;

function moment(weightLb, armIn) {
  if (!Number.isFinite(weightLb) || !Number.isFinite(armIn)) throw new TypeError('moment() needs finite weight and arm');
  return weightLb * armIn;
}

function sumItems(items) {
  let weight = 0;
  let mom = 0;
  for (const it of items || []) {
    if (it.weightLb == null || it.armIn == null) throw new TypeError('item needs weightLb and armIn: ' + JSON.stringify(it));
    weight += it.weightLb;
    mom += moment(it.weightLb, it.armIn);
  }
  return { weightLb: weight, momentLbIn: mom };
}

function cgOf(items) {
  const s = sumItems(items);
  if (s.weightLb <= 0) throw new RangeError('total weight must be positive');
  return s.momentLbIn / s.weightLb;
}

// Linear interpolation of a limit line given as [[weightLb, armIn], ...]; clamped at the ends.
function limitAt(breakpoints, weightLb) {
  if (!Array.isArray(breakpoints) || breakpoints.length === 0) throw new TypeError('limit needs breakpoints');
  const pts = [...breakpoints].sort((a, b) => a[0] - b[0]);
  if (weightLb <= pts[0][0]) return pts[0][1];
  if (weightLb >= pts[pts.length - 1][0]) return pts[pts.length - 1][1];
  for (let i = 0; i < pts.length - 1; i++) {
    const [w0, a0] = pts[i];
    const [w1, a1] = pts[i + 1];
    if (weightLb >= w0 && weightLb <= w1) {
      const t = (weightLb - w0) / (w1 - w0);
      return a0 + t * (a1 - a0);
    }
  }
  return pts[pts.length - 1][1];
}

function percentMac(cgIn, type) {
  if (!type || type.macIn == null || type.lemacIn == null) return null;
  return ((cgIn - type.lemacIn) / type.macIn) * 100;
}

function checkEnvelope(weightLb, cgIn, type) {
  const fwdLimit = limitAt(type.fwd, weightLb);
  const aftLimit = limitAt(type.aft, weightLb);
  const weightMargin = type.maxGrossLb - weightLb;
  const fwdMargin = cgIn - fwdLimit;
  const aftMargin = aftLimit - cgIn;
  const failures = [];
  if (weightMargin < -EPS) failures.push('overGross');
  if (type.minGrossLb != null && weightLb < type.minGrossLb - EPS) failures.push('underMinGross');
  if (fwdMargin < -EPS) failures.push('cgAheadOfForwardLimit');
  if (aftMargin < -EPS) failures.push('cgBehindAftLimit');
  return {
    inside: failures.length === 0,
    weightLb,
    cgIn,
    fwdLimit,
    aftLimit,
    weightMargin,
    fwdMargin,
    aftMargin,
    percentMac: percentMac(cgIn, type),
    failures,
  };
}

// Burning fuel moves the CG: keep the whole trace so the chart can show where it leaves the envelope.
function fuelBurnTrace(weightLb, cgIn, fuelLb, fuelArmIn, burnLb, type, steps = 10) {
  const out = [];
  const usable = Math.max(0, fuelLb);
  const n = Math.max(1, steps);
  for (let i = 0; i <= n; i++) {
    const burned = (usable * i) / n;
    const w = weightLb - burned;
    const mom = weightLb * cgIn - burned * fuelArmIn;
    const cg = w > 0 ? mom / w : cgIn;
    const chk = type ? checkEnvelope(w, cg, type) : null;
    out.push({
      burnedLb: round(burned),
      weightLb: round(w),
      cgIn: round(cg),
      percentMac: chk && chk.percentMac != null ? round(chk.percentMac) : null,
      inside: chk ? chk.inside : null,
    });
  }
  return out;
}

// Moving dW over distance dArm shifts the CG by dW*dArm/W, so dW = W*(cg - target)/dArm.
function ballast(weightLb, cgIn, targetCgIn, deltaArmIn) {
  if (deltaArmIn <= 0) throw new RangeError('deltaArmIn must be positive');
  const dW = (weightLb * (cgIn - targetCgIn)) / deltaArmIn;
  return {
    weightLbToMove: round(Math.abs(dW)),
    direction: dW >= 0 ? 'forward' : 'aft',
    resultingCgIn: round(targetCgIn),
  };
}

function fixSuggestion(weightLb, cgIn, type, deltaArmIn = 40) {
  const chk = checkEnvelope(weightLb, cgIn, type);
  if (chk.inside) return { needed: false };
  if (chk.weightMargin < 0) {
    return { needed: true, kind: 'offload', weightLbToRemove: round(-chk.weightMargin), deltaArmIn };
  }
  const target = chk.fwdMargin < 0 ? chk.fwdLimit : chk.aftLimit;
  return { needed: true, kind: 'shift', ...ballast(weightLb, cgIn, target, deltaArmIn), deltaArmIn };
}

function analyze({ type, empty, items, fuel, burnLb = 0, steps = 10, deltaArmIn = 40 }) {
  const rows = [{ label: 'empty', weightLb: empty.weightLb, armIn: empty.armIn }, ...(items || [])];
  const all = fuel ? [...rows, { label: 'fuel', weightLb: fuel.weightLb, armIn: fuel.armIn }] : rows;
  const s = sumItems(all);
  const cg = s.momentLbIn / s.weightLb;
  const check = checkEnvelope(s.weightLb, cg, type);
  const trace = fuel ? fuelBurnTrace(s.weightLb, cg, fuel.weightLb, fuel.armIn, burnLb || fuel.weightLb, type, steps) : [];
  const traceEnd = trace.length ? trace[trace.length - 1] : null;
  const fix = fixSuggestion(s.weightLb, cg, type, deltaArmIn);
  const warnings = [];
  if (check.failures.includes('overGross')) warnings.push(`Over max gross by ${round(-check.weightMargin)} lb`);
  if (check.fwdMargin < 0) warnings.push(`CG ${round(-check.fwdMargin)} in ahead of forward limit`);
  if (check.aftMargin < 0) warnings.push(`CG ${round(-check.aftMargin)} in behind aft limit`);
  if (traceEnd && traceEnd.inside === false) warnings.push('CG leaves the envelope as fuel burns');
  if (type && type.provenance === 'reference') warnings.push('Envelope is a reference template — verify against your POH');
  return {
    totalWeightLb: round(s.weightLb),
    totalMomentLbIn: round(s.momentLbIn),
    cgIn: round(cg),
    percentMac: check.percentMac == null ? null : round(check.percentMac),
    check: {
      ...check,
      cgIn: round(check.cgIn),
      fwdLimit: round(check.fwdLimit),
      aftLimit: round(check.aftLimit),
    },
    stations: all.map((x) => ({ ...x, momentLbIn: round(moment(x.weightLb, x.armIn)) })),
    trace,
    fix,
    warnings,
    si: {
      totalWeightKg: round(s.weightLb / LB_PER_KG),
      cgMm: round(cg * IN_PER_MM),
      lemacMm: type && type.lemacIn != null ? round(type.lemacIn * IN_PER_MM) : null,
      macMm: type && type.macIn != null ? round(type.macIn * IN_PER_MM) : null,
    },
  };
}

function round(x, d = 2) {
  const f = Math.pow(10, d);
  return Math.round((x + Number.EPSILON) * f) / f;
}

module.exports = {
  LB_PER_KG,
  IN_PER_MM,
  LB_PER_GAL_AVGAS,
  moment,
  sumItems,
  cgOf,
  limitAt,
  percentMac,
  checkEnvelope,
  fuelBurnTrace,
  ballast,
  fixSuggestion,
  analyze,
  round,
};

