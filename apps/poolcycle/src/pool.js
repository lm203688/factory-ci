// PoolCycle kernel v1.0 — pool volume, turnover/energy, and sanitizer targets.
// Pure functions, no I/O, 120/240 V not involved; everything is water math.
//
// Scope deliberately narrow (see manifest redLines.note): only rules with a published
// basis are in 1.0 —
//   1) volume from geometry (7.48 gal per ft³)
//   2) turnover GPM / pump runtime hours (1 turnover = volume moved once)
//   3) pump energy kWh and cost from watts × hours × price
//   4) heater sensible heat: BTU/hr = gallons × 8.33 lb/gal × ΔT / hours
//   5) free chlorine targets as a fraction of CYA (TFP: min 7.5%, target 11%, SLAM 40%)
//   6) shock level from combined chlorine (breakpoint = 10× CC)
//   7) CYA dilution fraction when CYA is above target ((1 − target/current) of the water)
// Weight-based dose tables (acid ounces, baking soda pounds, calcium chloride) are NOT in
// 1.0: their constants vary by source and we will not ship numbers we have not verified.

const GAL_PER_CUFT = 7.48;
const LB_PER_GAL = 8.33;
const MIN_FC_PCT_OF_CYA = 0.075;
const TARGET_FC_PCT_OF_CYA = 0.11;
const SLAM_FC_PCT_OF_CYA = 0.4;
const BREAKPOINT_FACTOR = 10;
const CYA_TOO_HIGH_PPM = 80;
const CYA_FLOOR_PPM = 20;

const SHAPES = {
  rectangle: 'Rectangle',
  round: 'Round',
  oval: 'Oval',
};

function num(value, fallback) {
  if (value === '' || value === null || value === undefined) return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function round(value, digits) {
  const p = Math.pow(10, digits === undefined ? 2 : digits);
  return Math.round(value * p) / p;
}

function volumeGallons(input) {
  const src = input || {};
  const shape = String(src.shape || 'rectangle');
  const depth = num(src.avgDepthFt, 0);
  if (!(depth > 0)) throw new Error('Average depth must be greater than 0 ft');

  let areaSqFt;
  if (shape === 'round') {
    const d = num(src.diameterFt, 0);
    if (!(d > 0)) throw new Error('Diameter must be greater than 0 ft');
    areaSqFt = (Math.PI / 4) * d * d;
  } else if (shape === 'oval') {
    const l = num(src.lengthFt, 0);
    const w = num(src.widthFt, 0);
    if (!(l > 0 && w > 0)) throw new Error('Length and width must be greater than 0 ft');
    areaSqFt = (Math.PI / 4) * l * w;
  } else {
    const l = num(src.lengthFt, 0);
    const w = num(src.widthFt, 0);
    if (!(l > 0 && w > 0)) throw new Error('Length and width must be greater than 0 ft');
    areaSqFt = l * w;
  }

  const gallons = areaSqFt * depth * GAL_PER_CUFT;
  return {
    shape,
    areaSqFt: round(areaSqFt, 1),
    depthFt: depth,
    gallons: round(gallons, 0),
  };
}

function turnoverGpm(volumeGal, hours) {
  const vol = num(volumeGal, 0);
  const h = num(hours, 0);
  if (!(vol > 0)) throw new Error('Volume must be greater than 0 gallons');
  if (!(h > 0)) throw new Error('Turnover hours must be greater than 0');
  return round(vol / h / 60, 1);
}

function runtimeHours(volumeGal, gpm, turnovers) {
  const vol = num(volumeGal, 0);
  const flow = num(gpm, 0);
  const t = num(turnovers, 1);
  if (!(vol > 0)) throw new Error('Volume must be greater than 0 gallons');
  if (!(flow > 0)) throw new Error('Flow rate must be greater than 0 gpm');
  if (!(t > 0)) throw new Error('Turnovers must be greater than 0');
  return round((t * vol) / (flow * 60), 2);
}

function pumpEnergy(volumeGal, gpm, watts, turnovers, pricePerKwh) {
  const hours = runtimeHours(volumeGal, gpm, turnovers);
  const w = num(watts, 0);
  if (!(w > 0)) throw new Error('Pump watts must be greater than 0');
  const price = num(pricePerKwh, 0);
  const kwh = round((w * hours) / 1000, 2);
  return {
    hours,
    kwh,
    cost: round(kwh * price, 2),
    pricePerKwh: price,
  };
}

// Sensible heat only: no surface/ground loss factor. The result page says "estimate".
function heaterBtu(volumeGal, deltaF, hours, efficiency) {
  const vol = num(volumeGal, 0);
  const dt = num(deltaF, 0);
  const h = num(hours, 0);
  const eff = num(efficiency, 1);
  if (!(vol > 0)) throw new Error('Volume must be greater than 0 gallons');
  if (!(dt > 0)) throw new Error('Temperature rise must be greater than 0 °F');
  if (!(h > 0)) throw new Error('Heat-up hours must be greater than 0');
  if (!(eff > 0 && eff <= 1)) throw new Error('Heater efficiency must be between 0 and 1');
  const gross = (vol * LB_PER_GAL * dt) / h;
  return {
    btuPerHourGross: round(gross, 0),
    btuPerHourInput: round(gross / eff, 0),
    efficiency: eff,
    hours: h,
    deltaF: dt,
  };
}

function cyaTargets(cyaPpm) {
  const cya = num(cyaPpm, 0);
  if (!(cya > 0)) throw new Error('CYA must be greater than 0 ppm');
  const targets = {
    cya: round(cya, 1),
    minFc: round(cya * MIN_FC_PCT_OF_CYA, 1),
    targetFc: round(cya * TARGET_FC_PCT_OF_CYA, 1),
    slamFc: round(cya * SLAM_FC_PCT_OF_CYA, 1),
  };
  targets.warnings = [];
  if (cya < CYA_FLOOR_PPM) targets.warnings.push(`CYA below ${CYA_FLOOR_PPM} ppm: chlorine burns off in sunlight — raise stabilizer before dosing hard.`);
  if (cya > CYA_TOO_HIGH_PPM) targets.warnings.push(`CYA above ${CYA_TOO_HIGH_PPM} ppm: the only fix is dilution (partial drain and refill), not more chlorine.`);
  return targets;
}

function sanitizerStatus(cyaPpm, freeChlorinePpm) {
  const t = cyaTargets(cyaPpm);
  const fc = num(freeChlorinePpm, 0);
  if (!(fc >= 0)) throw new Error('Free chlorine cannot be negative');
  let state;
  if (fc < t.minFc) state = 'below_minimum';
  else if (fc < t.targetFc) state = 'between_min_and_target';
  else if (fc <= t.slamFc) state = 'at_target';
  else state = 'above_slam';
  return {
    ...t,
    freeChlorine: round(fc, 1),
    state,
    gapToTarget: round(Math.max(0, t.targetFc - fc), 1),
  };
}

function shockLevel(combinedChlorinePpm, cyaPpm) {
  const cc = num(combinedChlorinePpm, 0);
  if (!(cc >= 0)) throw new Error('Combined chlorine cannot be negative');
  const t = cyaTargets(cyaPpm);
  const breakpointFc = round(Math.max(cc * BREAKPOINT_FACTOR, t.slamFc), 1);
  return {
    combinedChlorine: round(cc, 1),
    breakpointFc,
    slamFc: t.slamFc,
    targetFc: t.targetFc,
    needsShock: cc > 0.5,
  };
}

function dilutionFraction(currentCyaPpm, targetCyaPpm) {
  const cur = num(currentCyaPpm, 0);
  const target = num(targetCyaPpm, 0);
  if (!(cur > 0)) throw new Error('Current CYA must be greater than 0 ppm');
  if (!(target > 0)) throw new Error('Target CYA must be greater than 0 ppm');
  if (target >= cur) throw new Error('Target CYA must be lower than current CYA to dilute');
  const fraction = 1 - target / cur;
  return {
    currentCya: round(cur, 1),
    targetCya: round(target, 1),
    drainFraction: round(fraction, 3),
    drainPercent: round(fraction * 100, 1),
  };
}

// One-shot plan used by the app's Result screen and by the intent layer.
function poolPlan(input) {
  const src = input || {};
  const vol = volumeGallons(src);
  const turnovers = num(src.turnovers, 1.5);
  const gpm = num(src.flowGpm, 0);
  const cya = num(src.cyaPpm, 0);
  const fc = num(src.freeChlorinePpm, 0);
  const cc = num(src.combinedChlorinePpm, 0);

  if (!(gpm > 0)) throw new Error('Pump flow rate must be greater than 0 gpm');
  const targets = sanitizerStatus(cya, fc);
  const shock = shockLevel(cc, cya);
  const hours = runtimeHours(vol.gallons, gpm, turnovers);

  const warnings = [...targets.warnings];
  if (shock.needsShock) warnings.push(`Combined chlorine ${shock.combinedChlorine} ppm: shock to ${shock.breakpointFc} ppm FC and hold until CC reads 0.5 or less.`);
  if (hours > 12) warnings.push(`${hours} h of runtime for ${turnovers} turnovers is long for a residential pump — check filter pressure and flow before running it longer.`);

  return {
    volume: vol,
    turnovers,
    gpm: round(gpm, 1),
    runtimeHours: hours,
    turnoverGpmFor8h: turnoverGpm(vol.gallons, 8),
    sanitizer: targets,
    shock,
    warnings,
  };
}

module.exports = {
  GAL_PER_CUFT,
  LB_PER_GAL,
  MIN_FC_PCT_OF_CYA,
  TARGET_FC_PCT_OF_CYA,
  SLAM_FC_PCT_OF_CYA,
  BREAKPOINT_FACTOR,
  CYA_TOO_HIGH_PPM,
  CYA_FLOOR_PPM,
  SHAPES,
  volumeGallons,
  turnoverGpm,
  runtimeHours,
  pumpEnergy,
  heaterBtu,
  cyaTargets,
  sanitizerStatus,
  shockLevel,
  dilutionFraction,
  poolPlan,
};
