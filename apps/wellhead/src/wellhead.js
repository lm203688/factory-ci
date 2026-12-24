// WellHead kernel — well pump total dynamic head, operating point and pressure-tank sizing.
// Pure functions, no I/O. Flow in gpm, heads and lengths in ft, pressure in psi.
// Friction uses Hazen-Williams (US customary): hf = 10.42 * L * Q^1.852 / (C^1.852 * d^4.87).

const PSI_TO_FT = 2.309;          // ft of water per psi (60 F)
const FT_TO_M = 0.3048;
const GPM_TO_LPM = 3.785411784;
const GPM_TO_M3H = 0.2271247;
const ATM_PSI = 14.7;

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

// ---- pipe inside diameters (inches) -------------------------------------------
const PIPE_IDS = {
  pvc40: {
    '3/4': 0.824, '1': 1.049, '1-1/4': 1.380, '1-1/2': 1.610,
    '2': 2.067, '2-1/2': 2.469, '3': 3.068, '4': 4.026,
  },
  pvc80: {
    '3/4': 0.742, '1': 0.957, '1-1/4': 1.278, '1-1/2': 1.500,
    '2': 1.939, '2-1/2': 2.323, '3': 2.900, '4': 3.826,
  },
  pe11: {
    '3/4': 0.859, '1': 1.076, '1-1/4': 1.358, '1-1/2': 1.555,
    '2': 1.943,
  },
};

// C factors: PVC 150, PE 140, galvanised steel 120
const C_FACTORS = { pvc40: 150, pvc80: 150, pe11: 140, steel: 120 };

function pipeId(type, size) {
  const t = String(type || 'pvc40').toLowerCase();
  if (!(t in PIPE_IDS)) throw new Error('unknown pipe type: ' + type);
  const s = String(size);
  if (!(s in PIPE_IDS[t])) throw new Error('unknown pipe size: ' + size);
  return PIPE_IDS[t][s];
}

function cFactor(type) {
  const t = String(type || 'pvc40').toLowerCase();
  if (!(t in C_FACTORS)) throw new Error('unknown pipe type: ' + type);
  return C_FACTORS[t];
}

// ---- friction ----------------------------------------------------------------
function frictionFt(qGpm, idIn, lengthFt, c) {
  const q = num(qGpm, 0);
  const l = num(lengthFt, 0);
  if (q <= 0 || l <= 0) return 0;
  const d = num(idIn);
  if (d <= 0) throw new Error('bad diameter');
  return 10.42 * l * Math.pow(q, 1.852) / (Math.pow(c, 1.852) * Math.pow(d, 4.87));
}

function frictionFromInput(input) {
  const type = input.pipeType || 'pvc40';
  const id = pipeId(type, input.pipeSize || '1');
  const c = num(input.cFactor, cFactor(type));
  return frictionFt(input.qGpm || 0, id, num(input.pipeLengthFt, 0), c);
}

// ---- heads -------------------------------------------------------------------
function pressureHeadFt(psi) { return num(psi, 0) * PSI_TO_FT; }

// TDH = lift (pumping level + rise to the discharge point) + pressure head + friction
function tdhFt(input) {
  const lift = num(input.pumpingLevelFt, 0) + num(input.riseFt, 0);
  return lift + pressureHeadFt(input.pressurePsi) + frictionFromInput(input);
}

// system head as a function of flow, for the pump-curve intersection
function systemHeadFn(input) {
  const type = input.pipeType || 'pvc40';
  const id = pipeId(type, input.pipeSize || '1');
  const c = num(input.cFactor, cFactor(type));
  const len = num(input.pipeLengthFt, 0);
  const staticFt = num(input.pumpingLevelFt, 0) + num(input.riseFt, 0) + pressureHeadFt(input.pressurePsi);
  return function (q) { return staticFt + frictionFt(q, id, len, c); };
}

// ---- pump curves -------------------------------------------------------------
// Representative 4-inch submersible curves: shutoff head at 0 gpm and head at the rated flow.
// The curve is quadratic in flow, which is the usual shape over the useful band.
const PUMPS = {
  p10: { id: 'p10', label: '10 gpm series', ratedGpm: 10, ratedHeadFt: 240, shutoffHeadFt: 280 },
  p15: { id: 'p15', label: '15 gpm series', ratedGpm: 15, ratedHeadFt: 200, shutoffHeadFt: 240 },
  p20: { id: 'p20', label: '20 gpm series', ratedGpm: 20, ratedHeadFt: 175, shutoffHeadFt: 220 },
  p25: { id: 'p25', label: '25 gpm series', ratedGpm: 25, ratedHeadFt: 150, shutoffHeadFt: 200 },
  p35: { id: 'p35', label: '35 gpm series', ratedGpm: 35, ratedHeadFt: 130, shutoffHeadFt: 180 },
  p50: { id: 'p50', label: '50 gpm series', ratedGpm: 50, ratedHeadFt: 105, shutoffHeadFt: 160 },
  p75: { id: 'p75', label: '75 gpm series', ratedGpm: 75, ratedHeadFt: 85, shutoffHeadFt: 140 },
  p100: { id: 'p100', label: '100 gpm series', ratedGpm: 100, ratedHeadFt: 70, shutoffHeadFt: 120 },
  p120: { id: 'p120', label: '120 gpm series', ratedGpm: 120, ratedHeadFt: 55, shutoffHeadFt: 100 },
};

function pumpCurve(idOrObj) {
  if (typeof idOrObj === 'object' && idOrObj !== null) return idOrObj;
  const key = String(idOrObj || 'p15').toLowerCase();
  if (!(key in PUMPS)) throw new Error('unknown pump curve: ' + idOrObj);
  return PUMPS[key];
}

function pumpHeadFt(curveIn, qGpm) {
  const c = pumpCurve(curveIn);
  const q = Math.max(0, num(qGpm, 0));
  const k = (c.shutoffHeadFt - c.ratedHeadFt) / Math.pow(c.ratedGpm, 2);
  const h = c.shutoffHeadFt - k * q * q;
  return h < 0 ? 0 : h;
}

function pumpZeroFlow(curveIn) {
  const c = pumpCurve(curveIn);
  const k = (c.shutoffHeadFt - c.ratedHeadFt) / Math.pow(c.ratedGpm, 2);
  return Math.sqrt(c.shutoffHeadFt / k);
}

// Intersect the falling pump curve with the rising system curve (bisection, 40 steps).
function operatingPoint(input, curveIn) {
  const curve = pumpCurve(curveIn || input.pumpId || 'p15');
  const sys = systemHeadFn(input);
  const qMax = Math.floor(pumpZeroFlow(curve) * 100) / 100;
  const gap = function (q) { return pumpHeadFt(curve, q) - sys(q); };
  if (gap(0) <= 0) return { qGpm: 0, headFt: num(curve.shutoffHeadFt), feasible: false };
  let lo = 0, hi = qMax;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (gap(mid) > 0) lo = mid; else hi = mid;
  }
  const q = (lo + hi) / 2;
  return { qGpm: q, headFt: sys(q), feasible: true, curveId: curve.id };
}

// ---- pressure tank -----------------------------------------------------------
// Captive-air tank drawdown: air volume shrinks from cut-in to cut-out at constant precharge mass.
function tankDrawdown(input) {
  const tankGal = num(input.tankGal);
  const precharge = num(input.prechargePsi, num(input.cutInPsi, 30) - 2);
  const cutIn = num(input.cutInPsi, 30);
  const cutOut = num(input.cutOutPsi, 50);
  if (cutOut <= cutIn) throw new Error('cut-out must be above cut-in');
  const pPre = precharge + ATM_PSI;
  const p1 = cutIn + ATM_PSI;
  const p2 = cutOut + ATM_PSI;
  const drawdownGal = tankGal * pPre * (1 / p1 - 1 / p2);
  return {
    tankGal,
    drawdownGal,
    fraction: drawdownGal / tankGal,
    prechargePsi: precharge,
    cutInPsi: cutIn,
    cutOutPsi: cutOut,
  };
}

function cyclesPerHour(drawdownGal, pumpGpm, demandGpm) {
  const d = num(drawdownGal);
  const q = num(pumpGpm);
  const demand = num(demandGpm, 0);
  if (d <= 0) return Infinity;
  if (demand <= 0) return 0;
  if (q <= demand) return Infinity;
  const runMin = d / (q - demand);
  const offMin = d / demand;
  return 60 / (runMin + offMin);
}

// Tank volume needed to stay at or under maxCycles for a given pump and demand.
function requiredTankGal(input) {
  const maxCycles = num(input.maxCycles, 6);
  const q = num(input.pumpGpm);
  const demand = num(input.demandGpm);
  if (q <= demand) throw new Error('pump must exceed demand');
  const drawdownNeeded = 60 * demand * (q - demand) / (maxCycles * q);
  const sample = tankDrawdown({ tankGal: 100, prechargePsi: input.prechargePsi, cutInPsi: input.cutInPsi, cutOutPsi: input.cutOutPsi });
  return { drawdownNeededGal: drawdownNeeded, tankGal: drawdownNeeded / sample.fraction };
}

// ---- whole-well analysis -----------------------------------------------------
function analyze(input) {
  const warnings = [];
  const pipeType = input.pipeType || 'pvc40';
  const pipeSize = input.pipeSize || '1';
  const pressurePsi = num(input.pressurePsi, 40);
  const pumpingLevelFt = num(input.pumpingLevelFt, 0);
  const riseFt = num(input.riseFt, 0);
  const pipeLengthFt = num(input.pipeLengthFt, pumpingLevelFt + riseFt || 0);
  const demandGpm = num(input.demandGpm, 5);

  const base = {
    pumpingLevelFt,
    riseFt,
    pressurePsi,
    pipeType,
    pipeSize,
    pipeLengthFt,
    demandGpm,
  };

  const explicitQ = input.qGpm === undefined || input.qGpm === null || input.qGpm === '' ? null : num(input.qGpm);
  let point;
  if (explicitQ !== null) {
    point = { qGpm: explicitQ, headFt: null, feasible: true, curveId: null };
  } else {
    point = operatingPoint({ ...base, ...input }, input.pumpId || 'p15');
    if (!point.feasible) warnings.push('Static head exceeds the pump shutoff head: no operating point on this curve.');
  }

  const qGpm = point.qGpm;
  const friction = frictionFromInput({ ...base, ...input, qGpm });
  const liftFt = pumpingLevelFt + riseFt;
  const pressureFt = pressureHeadFt(pressurePsi);
  const tdh = liftFt + pressureFt + friction;
  const waterHp = qGpm * tdh / 3960;

  const pumpHeadAtQ = point.headFt !== null ? point.headFt : tdh;

  if (input.settingDepthFt !== undefined && input.settingDepthFt !== null && input.settingDepthFt !== '') {
    const setting = num(input.settingDepthFt);
    if (setting < pumpingLevelFt + 10) {
      warnings.push('Pump is set less than 10 ft below the pumping level: risk of breaking suction.');
    }
    if (input.wellDepthFt !== undefined && input.wellDepthFt !== null) {
      const wellDepth = num(input.wellDepthFt);
      if (setting > wellDepth - 5) warnings.push('Pump is set within 5 ft of the well bottom.');
    }
  }

  let tank = null;
  if (input.tankGal !== undefined && input.tankGal !== null && input.tankGal !== '') {
    const td = tankDrawdown({ tankGal: input.tankGal, prechargePsi: input.prechargePsi, cutInPsi: input.cutInPsi, cutOutPsi: input.cutOutPsi });
    const cycles = cyclesPerHour(td.drawdownGal, qGpm, demandGpm);
    tank = { ...td, cyclesPerHour: cycles };
    if (cycles > 6) warnings.push('Tank cycles above 6 per hour: add tank volume or reset the pressure switch.');
  }

  if (point.feasible && qGpm < demandGpm) {
    warnings.push('Operating flow is below the demand: the pump will not keep up at this head.');
  }

  return {
    qGpm,
    curveId: point.curveId || null,
    liftFt,
    pressureFt,
    frictionFt: friction,
    tdhFt: tdh,
    pumpHeadFt: pumpHeadAtQ,
    waterHp,
    frictionShare: tdh > 0 ? friction / tdh : 0,
    demandGpm,
    tank,
    warnings,
    si: {
      qLpm: qGpm * GPM_TO_LPM,
      qM3h: qGpm * GPM_TO_M3H,
      liftM: liftFt * FT_TO_M,
      tdhM: tdh * FT_TO_M,
      pressureKpa: pressurePsi * 6.89476,
      frictionM: friction * FT_TO_M,
      drawdownL: tank ? tank.drawdownGal * 3.785411784 : null,
    },
  };
}

// Well specific capacity: gpm produced per foot of drawdown (lower is a weaker well).
function specificCapacity(qGpm, drawdownFt) {
  const d = num(drawdownFt);
  if (d <= 0) throw new Error('drawdown must be positive');
  return num(qGpm) / d;
}

module.exports = {
  PSI_TO_FT,
  FT_TO_M,
  GPM_TO_LPM,
  GPM_TO_M3H,
  PIPE_IDS,
  C_FACTORS,
  PUMPS,
  pipeId,
  cFactor,
  frictionFt,
  pressureHeadFt,
  tdhFt,
  systemHeadFn,
  pumpCurve,
  pumpHeadFt,
  pumpZeroFlow,
  operatingPoint,
  tankDrawdown,
  cyclesPerHour,
  requiredTankGal,
  analyze,
  specificCapacity,
};
