'use strict';

/**
 * BendSheet 弯管几何内核 v1
 * 纯函数、零依赖、node --test 可直接跑。单位：输入输出全部为英寸（inch），角度为度（°）。
 *
 * 模型与口径（界面逐条标注，不冒充任何厂商手册）：
 *   1. 偏移（offset）：两点弯曲抬升 depth 时的“两弯间距”= depth / sin θ（即 csc 乘数），
 *      “收缩量”= depth × tan(θ/2)。两者都是纯三角恒等式，不含经验系数。
 *   2. 卡片值（card）：电工卡片常用四舍五入乘数（10°→6.0、22.5°→2.6、30°→2.0、45°→1.4、60°→1.2），
 *      内核同时给出精确值与卡片值及其差值 —— 现场争执的“为什么我的表是 9"、App 给 8-5/8"”就是这一栏。
 *   3. 三点点鞍（3-point saddle）：三个弯 +θo / −2θo / +θo，峰高 h = d × sin θo，
 *      故两弯间距 d = h / sin θo；收缩量 = 2h × tan(θo/2)。卡片经验值（45° 中心 + 22.5° 外边）另给：
 *      间距 2.5h、收缩 3/16 每英寸，用作对照，不覆盖精确值。
 *   4. 分段弯（segment / concentric）：弧长 = R × θ(rad)，每刀角度 = θ / n，
 *      沿管间距 = 弧长 / n，两点弦长 = 2R sin(每刀角度/2)。
 *   5. 90° 起步（stub 90）：mark = stub − takeUp；takeUp 由用户按自己的弯管器填（各厂商 1/2" EMT 常见 5"、
 *      3/4" 6"、1" 8"、1-1/4" 11" 仅作提示，内核不内置厂商数据，避免把厂商表冒充标准）。
 *
 * 边界：只做几何。不判断管径选型、不判断是否合规、不给电气设计建议。
 */

const D2R = Math.PI / 180;

// 电工卡片常用乘数（四舍五入到一位小数）与收缩因子（分数英寸），只作对照
const CARD = {
  '10': { mult: 6.0, shrinkPerInch: 0.0625 },
  '22.5': { mult: 2.6, shrinkPerInch: 0.1875 },
  '30': { mult: 2.0, shrinkPerInch: 0.25 },
  '45': { mult: 1.4, shrinkPerInch: 0.375 },
  '60': { mult: 1.2, shrinkPerInch: 0.5 },
};

// 常见手扳弯管器 take-up（仅供参考提示，不参与计算）
const TAKEUP_HINT = {
  '0.5': 5,
  '0.75': 6,
  '1': 8,
  '1.25': 11,
};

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

function angleOk(v, name) {
  const n = num(v, name);
  if (n <= 0 || n >= 90) throw new Error(`${name} must be between 0 and 90 degrees, exclusive`);
  return n;
}

/** 分段弯的总角允许到 180°（同心弯常做整段 90/180），单刀角度仍按 <90 判 */
function angleSpan(v, name) {
  const n = num(v, name);
  if (n <= 0 || n > 180) throw new Error(`${name} must be between 0 and 180 degrees, inclusive of 180`);
  return n;
}

const sin = (deg) => Math.sin(deg * D2R);
const cos = (deg) => Math.cos(deg * D2R);
const tan = (deg) => Math.tan(deg * D2R);

/** csc 乘数（精确值）：1 / sin θ */
function multiplier(angle) {
  const a = angleOk(angle, 'angle');
  return 1 / sin(a);
}

/** 卡片乘数：只对常见角度有值，其余返回 null */
function cardMultiplier(angle) {
  const a = num(angle, 'angle');
  const hit = CARD[String(a)];
  return hit ? hit.mult : null;
}

/** 偏移：两弯间距、收缩量、精确与卡片对照 */
function offset(input) {
  const depth = pos(input && input.depth, 'depth');
  const angle = angleOk(input && input.angle, 'angle');
  const exactMul = 1 / sin(angle);
  const betweenMarks = depth * exactMul;
  const shrink = depth * tan(angle / 2);
  const card = CARD[String(angle)] || null;
  const cardMul = card ? card.mult : null;
  const cardBetween = cardMul === null ? null : depth * cardMul;
  const cardShrink = card === null ? null : depth * card.shrinkPerInch;
  return {
    angle,
    depth,
    multiplier: exactMul,
    betweenMarks,
    shrink,
    cardMultiplier: cardMul,
    cardBetweenMarks: cardBetween,
    cardShrink: cardShrink,
    deltaBetween: cardBetween === null ? null : betweenMarks - cardBetween,
    deltaShrink: cardShrink === null ? null : shrink - cardShrink,
  };
}

/** 起点给定时的两道记号位置（沿管，从管端起算） */
function offsetMarks(input) {
  const o = offset(input);
  const start = input && input.start !== undefined ? num(input.start, 'start') : 0;
  if (start < 0) throw new Error('start must be >= 0');
  return {
    ...o,
    mark1: start,
    mark2: start + o.betweenMarks,
    runAfterSecondBend: start + o.betweenMarks - o.shrink,
  };
}

/** 三点点鞍：外边角 θo（中心角固定 2θo），峰高 h */
function saddle3(input) {
  const height = pos(input && input.height, 'height');
  const outerAngle = input && input.outerAngle !== undefined ? angleOk(input.outerAngle, 'outerAngle') : 22.5;
  const centerAngle = outerAngle * 2;
  if (centerAngle >= 90) throw new Error('outerAngle must stay under 45 so the center bend is below 90');
  const betweenMarks = height / sin(outerAngle);
  const shrink = 2 * height * tan(outerAngle / 2);
  // 卡片经验（45° 中心 + 22.5° 外边）：间距 2.5h、收缩 3/16 每英寸
  const cardBetween = 2.5 * height;
  const cardShrink = 0.1875 * height;
  return {
    outerAngle,
    centerAngle,
    height,
    betweenMarks,
    totalBetweenOuterMarks: betweenMarks * 2,
    shrink,
    cardBetweenMarks: cardBetween,
    cardShrink: cardShrink,
    deltaBetween: betweenMarks - cardBetween,
    deltaShrink: shrink - cardShrink,
  };
}

/** 三点点鞍记号：从管端起算的三道记号（先外边、再中心、再外边） */
function saddle3Marks(input) {
  const s = saddle3(input);
  const start = input && input.start !== undefined ? num(input.start, 'start') : 0;
  if (start < 0) throw new Error('start must be >= 0');
  return {
    ...s,
    mark1: start,
    mark2: start + s.betweenMarks,
    mark3: start + 2 * s.betweenMarks,
  };
}

/** 分段弯（同心/大半径）：总角 θ、弯曲半径 R、刀数 n */
function segmentBend(input) {
  const totalAngle = angleSpan(input && input.totalAngle, 'totalAngle');
  const radius = pos(input && input.radius, 'radius');
  const shotsRaw = input && input.shots !== undefined ? num(input.shots, 'shots') : 2;
  if (!Number.isInteger(shotsRaw) || shotsRaw < 2) throw new Error('shots must be an integer >= 2');
  const shots = shotsRaw;
  const perShotAngle = totalAngle / shots;
  if (perShotAngle >= 90) throw new Error('per-shot angle must stay under 90 degrees');
  const developedLength = radius * totalAngle * D2R;
  const spacingAlongPipe = developedLength / shots;
  const chordBetweenMarks = 2 * radius * sin(perShotAngle / 2);
  return {
    totalAngle,
    radius,
    shots,
    perShotAngle,
    developedLength,
    spacingAlongPipe,
    chordBetweenMarks,
    arclengthPerShot: developedLength / shots,
  };
}

/** 90° 起步：给定目标 stub 与弯管器 take-up，返回记号位置 */
function stub90(input) {
  const stub = pos(input && input.stub, 'stub');
  const takeUp = pos(input && input.takeUp, 'takeUp');
  const mark = stub - takeUp;
  if (mark <= 0) throw new Error('stub must be larger than takeUp');
  return { stub, takeUp, mark };
}

/** 提示：常见手扳弯管器 take-up（仅提示，不作为数据） */
function takeUpHint(tradeSizeInch) {
  const hit = TAKEUP_HINT[String(tradeSizeInch)];
  return hit === undefined ? null : hit;
}

/** 英寸 → 16 分制分数串（如 8.625 → 8 5/8"；12.75 → 1'-0 3/4"） */
function formatInches(inches, denom) {
  const n = num(inches, 'inches');
  const d = denom === undefined ? 16 : num(denom, 'denom');
  if (!Number.isInteger(d) || d < 1) throw new Error('denom must be a positive integer');
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  let total16 = Math.round(abs * d);
  const whole = Math.floor(total16 / d);
  let rem = total16 - whole * d;
  let num_ = rem;
  let den = d;
  while (num_ > 0 && num_ % 2 === 0) {
    num_ /= 2;
    den /= 2;
  }
  const frac = num_ > 0 ? `${num_}/${den}` : '';
  if (whole >= 12) {
    const feet = Math.floor(whole / 12);
    const inchPart = whole - feet * 12;
    const inchText = inchPart === 0 && frac === '' ? '0' : `${inchPart}${frac ? ' ' + frac : ''}`;
    return `${sign}${feet}'-${inchText}"`;
  }
  const inchText = whole === 0 && frac ? frac : `${whole}${frac ? ' ' + frac : ''}`;
  return `${sign}${inchText}"`;
}

/** 解析常见写法：8 5/8、8-5/8、8.625、1'2 3/4"、3/4 → 英寸数值 */
function parseInches(text) {
  if (typeof text === 'number') return num(text, 'inches');
  if (typeof text !== 'string') throw new Error('inches text must be a string or number');
  let s = text.trim().toLowerCase().replace(/[“”"”]/g, '').replace(/in\.?$/, '').trim();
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

/** 通用偏移在跨障碍场景：给定障碍高度与两边预留，返回总占用长度（含收缩） */
function obstacleSpan(input) {
  const height = pos(input && input.height, 'height');
  const angle = angleOk(input && input.angle, 'angle');
  const lead = input && input.lead !== undefined ? num(input.lead, 'lead') : 0;
  const trail = input && input.trail !== undefined ? num(input.trail, 'trail') : 0;
  if (lead < 0 || trail < 0) throw new Error('lead/trail must be >= 0');
  const o = offset({ depth: height, angle });
  return {
    ...o,
    spanFromFirstMark: lead + o.betweenMarks,
    spanWith: lead + o.betweenMarks + trail,
    horizontalSpan: o.betweenMarks * cos(angle),
  };
}

module.exports = {
  multiplier,
  cardMultiplier,
  offset,
  offsetMarks,
  saddle3,
  saddle3Marks,
  segmentBend,
  stub90,
  takeUpHint,
  formatInches,
  parseInches,
  obstacleSpan,
  CARD,
  TAKEUP_HINT,
};
