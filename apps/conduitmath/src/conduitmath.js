/*
 * ConduitMath kernel - pure functions, no I/O, no network.
 * All lengths in inches unless noted. Angles in degrees at the API surface.
 *
 * Model: every bend is an arc of radius R (the shoe's centerline radius).
 * Shop tables (take-up, shrink-per-inch) are treated as *defaults to be
 * overridden* - the answer always shows the geometry it came from.
 */

export const D2R = Math.PI / 180;

// Default hand-bender values per trade size. Source: common EMT hand bender
// tables (Ideal/Klein/Greenlee); users can override both fields in the UI.
export const SIZES = [
  { id: 'emt050', label: '1/2" EMT', trade: 'EMT', radius: 4.0, takeUp90: 5.0, minRadius: 4.0, maxBendPerPass: 90 },
  { id: 'emt075', label: '3/4" EMT', trade: 'EMT', radius: 4.5, takeUp90: 6.0, minRadius: 4.5, maxBendPerPass: 90 },
  { id: 'emt100', label: '1" EMT', trade: 'EMT', radius: 5.75, takeUp90: 8.0, minRadius: 5.75, maxBendPerPass: 90 },
  { id: 'emt125', label: '1-1/4" EMT', trade: 'EMT', radius: 7.0, takeUp90: 11.0, minRadius: 7.0, maxBendPerPass: 90 },
  { id: 'emt150', label: '1-1/2" EMT', trade: 'EMT', radius: 8.25, takeUp90: 13.0, minRadius: 8.25, maxBendPerPass: 90 },
  { id: 'emt200', label: '2" EMT', trade: 'EMT', radius: 9.5, takeUp90: 16.0, minRadius: 9.5, maxBendPerPass: 90 },
  { id: 'rig050', label: '1/2" Rigid', trade: 'Rigid', radius: 4.5, takeUp90: 6.0, minRadius: 5.0, maxBendPerPass: 60 },
  { id: 'rig075', label: '3/4" Rigid', trade: 'Rigid', radius: 5.5, takeUp90: 7.0, minRadius: 6.0, maxBendPerPass: 60 },
  { id: 'rig100', label: '1" Rigid', trade: 'Rigid', radius: 6.5, takeUp90: 9.0, minRadius: 8.0, maxBendPerPass: 60 },
];

export const ANGLES = [10, 22.5, 30, 45, 60];

export function sizeById(id) {
  return SIZES.find((s) => s.id === id) || SIZES[0];
}

// Angle presets used by offset/saddle. Multiplier = 1 / sin(theta): how many
// inches of conduit per inch of rise. shrinkFactor = (1 - cos) / sin: how much
// the run shortens per inch of rise (exact geometry, not the rounded shop table).
export function anglePreset(deg) {
  const t = deg * D2R;
  return {
    theta: deg,
    multiplier: 1 / Math.sin(t),
    shrinkFactor: (1 - Math.cos(t)) / Math.sin(t),
  };
}

// Rounded shop-table shrink per inch of rise, for the "does the table match?"
// line. Returned as a fraction string plus decimal.
export const SHOP_SHRINK = {
  10: [1, 16, 0.0625],
  22.5: [3, 16, 0.1875],
  30: [1, 4, 0.25],
  45: [3, 8, 0.375],
  60: [1, 2, 0.5],
};

export function shopShrink(deg) {
  const row = SHOP_SHRINK[deg];
  if (!row) return null;
  return { label: `${row[0]}/${row[1]}"`, value: row[2] };
}

// 90-degree stub: mark position measured from the free end.
// takeUp is the bender's published take-up; geometry gain = 2R - (pi/2)R.
export function stub90({ target, radius, takeUp }) {
  const gainGeom = 2 * radius - (Math.PI / 2) * radius;
  const mark = target - takeUp;
  return {
    mark,
    takeUp,
    gainGeom,
    tableVsGeom: takeUp - gainGeom,
    formula: `mark = ${fixed(target)} - ${fixed(takeUp)} = ${fixed(mark)} in`,
  };
}

// Two-bend offset.
//   leg        : distance between the two bend marks, along the conduit
//   shrink     : how much shorter the finished run is than the flat layout
//   geomShrink : exact triangle value (independent of the shoe radius)
export function offset({ rise, theta, radius }) {
  const p = anglePreset(theta);
  const leg = rise / Math.sin(theta * D2R);
  const geomShrink = rise * p.shrinkFactor;
  const radiusShrink = 2 * radius * Math.tan((theta * D2R) / 2) - radius * theta * D2R;
  const shop = shopShrink(theta);
  const tableDelta = shop ? geomShrink - shop.value * rise : null;
  return {
    theta,
    multiplier: p.multiplier,
    leg,
    geomShrink,
    radiusShrink,
    shop,
    tableDelta,
    mark2FromFirst: leg,
    deductFromFirst: leg - geomShrink,
    formula:
      `leg = ${fixed(rise)} / sin ${theta}deg = ${fixed(leg)} in; ` +
      `shrink = ${fixed(rise)} x (1 - cos ${theta}deg) / sin ${theta}deg = ${fixed(geomShrink)} in`,
  };
}

// Three-bend (saddle) over an obstruction: height H, width W, angle theta.
// Marks are symmetric about the obstruction center.
export function saddle3({ height, width, theta }) {
  const t = theta * D2R;
  const riseLeg = height / Math.sin(t);
  const halfSpan = width / 2 + height / Math.tan(t);
  const span = 2 * halfSpan;
  return {
    theta,
    center: 0,
    halfSpan,
    leftMark: -halfSpan,
    rightMark: halfSpan,
    span,
    riseLeg,
    shrink: height * anglePreset(theta).shrinkFactor,
    formula:
      `marks at +/- (${fixed(width)}/2 + ${fixed(height)}/tan ${theta}deg) = +/- ${fixed(halfSpan)} in`,
  };
}

// Segment bend: total angle larger than the shoe allows in one pass.
// Developed length is the arc length R * theta (radians).
export function segmentBend({ totalAngle, maxPerPass, radius }) {
  const n = Math.max(1, Math.ceil(totalAngle / maxPerPass));
  const per = totalAngle / n;
  const arcTotal = radius * totalAngle * D2R;
  const arcPer = radius * per * D2R;
  const chordPer = 2 * radius * Math.sin((per * D2R) / 2);
  return {
    segments: n,
    perSegment: per,
    arcTotal,
    arcPer,
    chordPer,
    perPassLimit: maxPerPass,
    formula: `n = ceil(${fixed(totalAngle)} / ${fixed(maxPerPass)}) = ${n}; arc = R x theta = ${fixed(arcTotal)} in`,
  };
}

// Boundary checks that get rendered next to every result.
export function checksFor(size, radius) {
  const out = [];
  if (radius < size.minRadius) {
    out.push({
      code: 'MIN_RADIUS',
      message: `R ${fixed(radius)}" is under the ${size.label} minimum ${fixed(size.minRadius)}"`,
    });
  }
  if (radius > size.minRadius * 2.2) {
    out.push({
      code: 'RADIUS_LARGE',
      message: `R ${fixed(radius)}" is well above typical shoes; verify the bender`,
    });
  }
  return out;
}

// Clamp a requested bend angle to what one pass can do.
export function clampPerPass(size, angle) {
  if (angle <= size.maxBendPerPass) {
    return { angle, clamped: false, requested: angle };
  }
  return { angle: size.maxBendPerPass, clamped: true, requested: angle };
}

// Jam ratio: conduit inside diameter over cable outside diameter.
export const EMT_ID = { emt050: 0.622, emt075: 0.824, emt100: 1.049, emt125: 1.380, emt150: 1.610, emt200: 2.067 };

export function jamRatio({ conduitId, cableOd }) {
  const ratio = conduitId / cableOd;
  let verdict = 'OK';
  if (ratio >= 2.8 && ratio <= 3.2) verdict = 'JAM_RISK';
  else if (ratio > 3.2) verdict = 'TIGHT';
  else if (ratio < 1.5) verdict = 'NO_FIT';
  return {
    ratio,
    verdict,
    formula: `jam = ID ${fixed(conduitId)}" / OD ${fixed(cableOd)}" = ${fixed(ratio)}`,
  };
}

function fixed(n, d = 2) {
  return Number(n).toFixed(d);
}

export const __internal = { fixed };
