/*
 * ConduitMath kernel - Bends module (field card vs exact geometry).
 * Merged in from BendSheet at 1.1.0. Pure functions, no I/O, no network.
 * All lengths in inches, angles in degrees at the API surface.
 *
 * What this module adds on top of the existing stub/offset/saddle math:
 *   1. Fraction-inch input and output (8 5/8", 1'-2 3/4"), because nobody on a
 *      job reads tenths off a tape.
 *   2. The shop card shown next to the exact value, with the delta - this is
 *      the "my card says 9 in, the app says 8 5/8" argument settled in one row.
 *   3. The bender marker order (arrow / star / teardrop) spelled out per bend,
 *      since a correct number marked on the wrong reference is still scrap.
 */

const D2R = Math.PI / 180;

const sin = (deg) => Math.sin(deg * D2R);
const cos = (deg) => Math.cos(deg * D2R);
const tan = (deg) => Math.tan(deg * D2R);

// Rounded multipliers and shrink factors as printed on common electrician
// cards. Reference only: never used as the answer, always as the comparison.
export const CARD = {
  10: { mult: 6.0, shrink: [1, 16], shrinkValue: 0.0625 },
  22.5: { mult: 2.6, shrink: [3, 16], shrinkValue: 0.1875 },
  30: { mult: 2.0, shrink: [1, 4], shrinkValue: 0.25 },
  45: { mult: 1.4, shrink: [3, 8], shrinkValue: 0.375 },
  60: { mult: 1.2, shrink: [1, 2], shrinkValue: 0.5 },
};

// Hand bender take-up, hint only. Users enter their own number in the Stub tab.
export const TAKEUP_HINT = {
  0.5: 5,
  0.75: 6,
  1: 8,
  1.25: 11,
};

export function takeUpHint(tradeInch) {
  const hit = TAKEUP_HINT[tradeInch];
  return hit === undefined ? null : hit;
}

// Which mark on the shoe to use, and in which order, per bend type.
export const MARKER_GUIDE = [
  {
    key: 'offset',
    title: 'Offset (two bends)',
    lines: [
      'Bend 1: arrow on the first mark, bend to the angle.',
      'Bend 2: star on the second mark, bend the same angle the opposite way.',
      'Alignment: keep the first leg flat while the second bend goes in, or the offset rolls.',
    ],
  },
  {
    key: 'saddle',
    title: '3-point saddle',
    lines: [
      'Bend 1: arrow on the near mark, outer angle.',
      'Bend 2: star on the center mark, double the outer angle.',
      'Bend 3: arrow on the far mark, outer angle again - same direction as bend 1.',
    ],
  },
  {
    key: 'stub',
    title: '90 degree stub',
    lines: ['Arrow on the mark for a hand bender; the star sits at the back of the 90 on most shoes.'],
  },
];

function num(v, name) {
  const n = typeof v === 'string' ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isFinite(n)) throw new Error(`${name} must be a number`);
  return n;
}

function pos(v, name) {
  const n = num(v, name);
  if (n <= 0) throw new Error(`${name} must be > 0`);
  return n;
}

function angleOk(v) {
  const n = num(v, 'angle');
  if (n <= 0 || n >= 90) throw new Error('angle must be between 0 and 90 degrees, exclusive');
  return n;
}

/** Exact csc multiplier: inches of conduit per inch of rise. */
export function multiplier(angle) {
  return 1 / sin(angleOk(angle));
}

/** Rounded card multiplier for a preset angle, or null. */
export function cardMultiplier(angle) {
  const row = CARD[num(angle, 'angle')];
  return row ? row.mult : null;
}

/** Exact multiplier next to the card multiplier, with both deltas. */
export function multiplierRow(angle) {
  const a = num(angle, 'angle');
  const exact = 1 / sin(angleOk(a));
  const row = CARD[a] || null;
  return {
    angle: a,
    exact,
    card: row ? row.mult : null,
    delta: row ? exact - row.mult : null,
  };
}

/** Every preset angle, exact vs card, for the comparison table. */
export function multiplierTable() {
  return Object.keys(CARD)
    .map(Number)
    .sort((x, y) => x - y)
    .map((a) => multiplierRow(a));
}

/**
 * Offset with the card comparison attached.
 * between = depth / sin(angle); shrink = depth * tan(angle / 2).
 */
export function offsetCard(input) {
  const depth = pos(input && input.depth, 'depth');
  const angle = angleOk(input && input.angle);
  const row = CARD[angle] || null;
  const between = depth / sin(angle);
  const shrink = depth * tan(angle / 2);
  const cardBetween = row ? depth * row.mult : null;
  const cardShrink = row ? depth * row.shrinkValue : null;
  return {
    depth,
    angle,
    between,
    shrink,
    travel: between - shrink,
    cardBetween,
    cardShrink,
    deltaBetween: cardBetween === null ? null : between - cardBetween,
    deltaShrink: cardShrink === null ? null : shrink - cardShrink,
    cardShrinkLabel: row ? `${row.shrink[0]}/${row.shrink[1]}" per in` : null,
  };
}

/**
 * 3-point saddle, exact next to the 45/22.5 card model (2.5h spacing,
 * 3/16" per inch of height).
 */
export function saddleCard(input) {
  const height = pos(input && input.height, 'height');
  const outerAngle = input && input.outerAngle !== undefined ? angleOk(input.outerAngle) : 22.5;
  if (outerAngle * 2 >= 90) throw new Error('outer angle must stay under 45 so the center bend is below 90');
  const between = height / sin(outerAngle);
  const shrink = 2 * height * tan(outerAngle / 2);
  const cardBetween = 2.5 * height;
  const cardShrink = 0.1875 * height;
  return {
    height,
    outerAngle,
    centerAngle: outerAngle * 2,
    between,
    totalSpan: between * 2,
    shrink,
    cardBetween,
    cardShrink,
    deltaBetween: between - cardBetween,
    deltaShrink: shrink - cardShrink,
  };
}

/** Inches -> 16ths string, feet notation past 12 in (8.625 -> 8 5/8"). */
export function formatInches(inches, denom) {
  const n = num(inches, 'inches');
  const d = denom === undefined ? 16 : num(denom, 'denom');
  if (!Number.isInteger(d) || d < 1) throw new Error('denom must be a positive integer');
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  let total = Math.round(abs * d);
  const whole = Math.floor(total / d);
  let rem = total - whole * d;
  let up = rem;
  let den = d;
  while (up > 0 && up % 2 === 0) {
    up /= 2;
    den /= 2;
  }
  const frac = up > 0 ? `${up}/${den}` : '';
  if (whole >= 12) {
    const feet = Math.floor(whole / 12);
    const inchPart = whole - feet * 12;
    const inchText = inchPart === 0 && frac === '' ? '0' : `${inchPart}${frac ? ' ' + frac : ''}`;
    return `${sign}${feet}'-${inchText}"`;
  }
  const inchText = whole === 0 && frac ? frac : `${whole}${frac ? ' ' + frac : ''}`;
  return `${sign}${inchText}"`;
}

/** Parse 8 5/8, 8-5/8, 8.625, 1'2 3/4, 3/4 -> inches. */
export function parseInches(text) {
  if (typeof text === 'number') return num(text, 'inches');
  if (typeof text !== 'string') throw new Error('inches text must be a string or number');
  let s = text.trim().toLowerCase().replace(/[""]/g, '').replace(/in\.?$/, '').trim();
  if (s === '') throw new Error('empty inches text');
  let sign = 1;
  if (s.startsWith('-')) {
    sign = -1;
    s = s.slice(1).trim();
  }
  let feet = 0;
  const ft = s.match(/(\d+)'\s*(.*)$/);
  if (ft) {
    feet = Number(ft[1]);
    s = ft[2].trim();
  }
  if (s === '') return sign * feet * 12;
  let total = 0;
  const mixed = s.match(/^(\d+)[\s-]+(\d+)\/(\d+)$/);
  const fracOnly = s.match(/^(\d+)\/(\d+)$/);
  const dec = s.match(/^(\d*\.?\d+)$/);
  if (mixed) {
    total = Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  } else if (fracOnly) {
    total = Number(fracOnly[1]) / Number(fracOnly[2]);
  } else if (dec) {
    total = Number(dec[1]);
  } else {
    throw new Error(`cannot parse inches: ${text}`);
  }
  return sign * (feet * 12 + total);
}

export const __internal = { sin, cos, tan };
