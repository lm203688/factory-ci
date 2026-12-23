// RollRadius kernel — tire rolling geometry, revs per mile, speedometer error, gearing.
// Pure functions, no I/O. All internal lengths in mm unless the name says inches.

const PI = Math.PI;
const MM_PER_INCH = 25.4;
const MM_PER_MILE = 1609344;
const MM_PER_KM = 1000000;

function num(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error('not a number');
  return n;
}

// Load index → kg per tire (single fitment, standard inflation). Reference values.
const LOAD_INDEX_KG = {
  60: 250, 61: 257, 62: 265, 63: 272, 64: 280, 65: 290, 66: 300, 67: 307,
  68: 315, 69: 325, 70: 335, 71: 345, 72: 355, 73: 365, 74: 375, 75: 387,
  76: 400, 77: 412, 78: 425, 79: 437, 80: 450, 81: 462, 82: 475, 83: 487,
  84: 500, 85: 515, 86: 530, 87: 545, 88: 560, 89: 580, 90: 600, 91: 615,
  92: 630, 93: 650, 94: 670, 95: 690, 96: 710, 97: 730, 98: 750, 99: 775,
  100: 800, 101: 825, 102: 850, 103: 875, 104: 900, 105: 925, 106: 950,
  107: 975, 108: 1000, 109: 1030, 110: 1060, 111: 1090, 112: 1120, 113: 1150,
  114: 1180, 115: 1215, 116: 1250, 117: 1285, 118: 1320, 119: 1360, 120: 1400,
};

/**
 * Parse a tire size string.
 * Metric:    205/55R16, LT285/70R17, 195/65 R15 91H
 * Flotation: 35x12.50R17, 33x12.5R15LT
 * Inch:      31/10.50R15 (first number is overall diameter)
 */
function parseTireSize(raw) {
  const s = String(raw || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!s) throw new Error('empty tire size');

  const metric = s.match(/(?:LT|P|ST|IF|VF)?(\d{3})\/(\d{2,3})R(\d{2}(?:\.5)?)/);
  if (metric) {
    const widthMm = num(metric[1]);
    const aspect = num(metric[2]) / 100;
    const rimIn = num(metric[3]);
    const sidewallMm = widthMm * aspect;
    const nominalDiaMm = rimIn * MM_PER_INCH + 2 * sidewallMm;
    return {
      kind: 'metric',
      widthMm,
      sectionWidthIn: widthMm / MM_PER_INCH,
      aspect: metric[2] / 100,
      rimIn,
      sidewallMm,
      nominalDiaMm,
      overallDiaIn: nominalDiaMm / MM_PER_INCH,
    };
  }

  const inches = s.match(/(?:LT)?(\d{2}(?:\.5)?)X(\d{1,2}\.\d{1,2})R(\d{2}(?:\.5)?)/);
  if (inches) {
    const overallDiaIn = num(inches[1]);
    const sectionWidthIn = num(inches[2]);
    const rimIn = num(inches[3]);
    return {
      kind: 'flotation',
      widthMm: sectionWidthIn * MM_PER_INCH,
      sectionWidthIn,
      aspect: null,
      rimIn,
      sidewallMm: ((overallDiaIn - rimIn) / 2) * MM_PER_INCH,
      nominalDiaMm: overallDiaIn * MM_PER_INCH,
      overallDiaIn,
    };
  }

  const diaMetric = s.match(/(\d{2}(?:\.5)?)\/(\d{1,2}\.\d{1,2})R(\d{2}(?:\.5)?)/);
  if (diaMetric) {
    const overallDiaIn = num(diaMetric[1]);
    return {
      kind: 'inch',
      widthMm: num(diaMetric[2]) * MM_PER_INCH,
      sectionWidthIn: num(diaMetric[2]),
      aspect: null,
      rimIn: num(diaMetric[3]),
      sidewallMm: ((overallDiaIn - num(diaMetric[3])) / 2) * MM_PER_INCH,
      nominalDiaMm: overallDiaIn * MM_PER_INCH,
      overallDiaIn,
    };
  }

  throw new Error(`unrecognised tire size: ${raw}`);
}

function loadIndexKg(li) {
  const k = num(li);
  const exact = LOAD_INDEX_KG[k];
  if (exact != null) return { kg: exact, exact: true, index: k };
  const keys = Object.keys(LOAD_INDEX_KG).map(Number).sort((a, b) => a - b);
  if (k < keys[0] || k > keys[keys.length - 1]) return null;
  let lo = keys[0];
  let hi = keys[keys.length - 1];
  for (const key of keys) {
    if (key <= k) lo = key;
    if (key >= k) { hi = key; break; }
  }
  const a = LOAD_INDEX_KG[lo];
  const b = LOAD_INDEX_KG[hi];
  const f = (k - lo) / (hi - lo);
  return { kg: a + (b - a) * f, exact: false, index: k };
}

/**
 * Effective rolling radius is smaller than the free radius: the tire deflects under load
 * and grows slightly at speed. 0.96–0.98 of the nominal diameter is the usual field range;
 * the real number is what the revs-per-mile table says. Default 0.97.
 */
function effectiveDiaMm(size, factor = 0.97) {
  const f = num(factor);
  if (!(f > 0.8 && f <= 1.05)) throw new Error('factor must be between 0.80 and 1.05');
  const parsed = typeof size === 'string' ? parseTireSize(size) : size;
  return parsed.nominalDiaMm * f;
}

function circumferenceMm(diaMm) {
  return PI * num(diaMm);
}

function revsPerMile(diaMm) {
  return MM_PER_MILE / circumferenceMm(diaMm);
}

function revsPerKm(diaMm) {
  return MM_PER_KM / circumferenceMm(diaMm);
}

/** Reverse from a measured count: N revolutions over a known distance. */
function sizeFromMeasured(distanceM, revolutions) {
  const d = num(distanceM);
  const n = num(revolutions);
  if (!(d > 0) || !(n > 0)) throw new Error('distance and revolutions must be positive');
  const circumference = (d * 1000) / n;
  const diaMm = circumference / PI;
  return {
    circumferenceMm: circumference,
    diaMm,
    diaIn: diaMm / MM_PER_INCH,
    revsPerMile: MM_PER_MILE / circumference,
    revsPerKm: MM_PER_KM / circumference,
  };
}

/**
 * Speedometer error when the tire changes.
 * The speedometer is calibrated to the old tire's revs-per-mile, so a taller new tire
 * turns fewer times per mile and the car actually travels further than indicated.
 * actual = indicated × (revsOld / revsNew)
 */
function speedoError(oldSize, newSize, opts = {}) {
  const factor = opts.factor == null ? 0.97 : opts.factor;
  const indicated = opts.indicated == null ? 60 : num(opts.indicated);
  const unit = opts.unit === 'mph' ? 'mph' : 'kmh';
  const revsOld = revsPerMile(effectiveDiaMm(oldSize, factor));
  const revsNew = revsPerMile(effectiveDiaMm(newSize, factor));
  const ratio = revsOld / revsNew;
  return {
    revsOld,
    revsNew,
    ratio,
    pct: (ratio - 1) * 100,
    indicated,
    actual: indicated * ratio,
    unit,
  };
}

/** rpm = mph × gear × final × 336 / tire diameter (inches) */
function engineRpm({ speedMph, gearRatio, finalDrive, diaIn }) {
  const mph = num(speedMph);
  const gear = num(gearRatio);
  const final = num(finalDrive);
  const dia = num(diaIn);
  if (!(dia > 0)) throw new Error('tire diameter must be positive');
  return (mph * gear * final * 336) / dia;
}

function speedFromRpm({ rpm, gearRatio, finalDrive, diaIn }) {
  const dia = num(diaIn);
  return (num(rpm) * dia) / (num(gearRatio) * num(finalDrive) * 336);
}

function kmhToMph(v) {
  return num(v) / 1.609344;
}

function mphToKmh(v) {
  return num(v) * 1.609344;
}

/** Rim width window commonly quoted as 70–90 % of section width. */
function rimWidthRange(sectionWidthIn) {
  const sw = num(sectionWidthIn);
  return {
    minIn: Math.round(sw * 0.7 * 2) / 2,
    maxIn: Math.round(sw * 0.9 * 2) / 2,
  };
}

function evaluate(input = {}) {
  const size = parseTireSize(input.size);
  const factor = input.factor == null ? 0.97 : num(input.factor);
  const effDiaMm = effectiveDiaMm(size, factor);
  const nominalDiaMm = size.nominalDiaMm;
  const revs = revsPerMile(effDiaMm);
  const nominalRevs = revsPerMile(nominalDiaMm);

  const out = {
    size: {
      kind: size.kind,
      widthMm: size.widthMm,
      sectionWidthIn: size.sectionWidthIn,
      aspect: size.aspect,
      rimIn: size.rimIn,
      sidewallMm: size.sidewallMm,
      overallDiaIn: size.overallDiaIn,
    },
    factor,
    nominalDiaMm,
    effectiveDiaMm: effDiaMm,
    circumferenceMm: circumferenceMm(effDiaMm),
    revsPerMile: revs,
    revsPerKm: revsPerKm(effDiaMm),
    nominalRevsPerMile: nominalRevs,
    rimWidthRange: rimWidthRange(size.sectionWidthIn),
  };

  if (input.loadIndex != null) {
    const li = loadIndexKg(input.loadIndex);
    if (li) out.loadCapacity = li;
  }

  if (input.oldSize) {
    const err = speedoError(input.oldSize, input.size, {
      factor,
      indicated: input.indicatedSpeed == null ? 60 : input.indicatedSpeed,
      unit: input.unit,
    });
    out.speedo = err;
  }

  if (input.gearRatio != null && input.finalDrive != null) {
    const diaIn = effDiaMm / MM_PER_INCH;
    const mph = input.speedMph != null ? num(input.speedMph) : 60;
    out.gearing = {
      diaIn,
      speedMph: mph,
      rpm: engineRpm({ speedMph: mph, gearRatio: input.gearRatio, finalDrive: input.finalDrive, diaIn }),
      rpmAt70: engineRpm({ speedMph: 70, gearRatio: input.gearRatio, finalDrive: input.finalDrive, diaIn }),
    };
  }

  if (input.measuredDistanceM != null && input.measuredRevolutions != null) {
    const m = sizeFromMeasured(input.measuredDistanceM, input.measuredRevolutions);
    out.measured = {
      ...m,
      deltaPct: ((m.revsPerMile / revs) - 1) * 100,
    };
  }

  return out;
}

module.exports = {
  MM_PER_INCH,
  LOAD_INDEX_KG,
  parseTireSize,
  loadIndexKg,
  effectiveDiaMm,
  circumferenceMm,
  revsPerMile,
  revsPerKm,
  sizeFromMeasured,
  speedoError,
  engineRpm,
  speedFromRpm,
  kmhToMph,
  mphToKmh,
  rimWidthRange,
  evaluate,
};
