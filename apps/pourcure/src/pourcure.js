/**
 * PourCure 内核 —— 混凝土浇筑养护与拆模窗口（ACI 306R-16 / ACI 347R-14）
 *
 * 纯函数、无网络、无随机：同一输入必得同一结果，便于 golden 对账。
 * 单位约定：温度 °F（内核只用 °F，°C 由 UI 换算）、构件最小尺寸 in、净跨 ft、时间 h。
 *
 * 数据出处（逐条写死，不四舍五入、不插值猜测）：
 *  - ACI 306R-16 Table 3.1 第 1–5 行（推荐混凝土温度）：官方摘录
 *    concrete.org/Portals/0/Files/PDF/University/306R-16_excerpt.pdf
 *  - ACI 306R-16 Table 8.8（按目标强度百分比的养护/保温天数）：同上
 *  - ACI 347R-14 Table 5.7.2.3（合同未规定拆模时间时的指导值）
 *
 * 明确未纳入（缺原文，不编造）：
 *  - 306R Table 5.1 防早期受冻的最短保温期（按暴露条件 × 水泥类型）
 *  - 305R 热天条文（HOT 档只给占位提示）
 *  - 347R Table 5.7.2.3 里 pan joist / two-way slab 两行（原表数值在公开副本中被排版打乱）
 *
 * 本款与竞品的分水岭：拆模时间是「周围气温高于 50 °F 的累计小时」，不是自然日。
 * 306R 与 347R 都把 50 °F 当作强度增长的基准温度，日历天在冷天会给出错误答案。
 */

export const FREEZE_BASE_F = 50;

/** 截面分档（Table 3.1 / Table 5 列头），单位 in */
export const SECTION_BANDS = [
  { key: 'lt12', maxIn: 12, label: 'Under 12 in (300 mm)' },
  { key: '12to36', maxIn: 36, label: '12 to 36 in (300-900 mm)' },
  { key: '36to72', maxIn: 72, label: '36 to 72 in (900-1800 mm)' },
  { key: 'gt72', maxIn: Infinity, label: 'Over 72 in (1800 mm)' },
];

export function bandOf(minDimIn) {
  if (!(minDimIn > 0)) throw new Error('Section dimension must be positive (in)');
  for (const band of SECTION_BANDS) {
    if (minDimIn < band.maxIn) return band;
  }
  return SECTION_BANDS[SECTION_BANDS.length - 1];
}

/** Table 3.1：第 1 行 = 入模并保持的最低温度；第 2–4 行 = 按拌和时气温的最低出机温度；第 5 行 = 保护结束后 24 h 内允许降温 */
export const TABLE_3_1 = {
  line1: { label: 'Minimum concrete temperature as placed and maintained', values: [55, 50, 45, 40] },
  line2: { label: 'Minimum as mixed, air above 30 F', values: [60, 55, 50, 45] },
  line3: { label: 'Minimum as mixed, air 0 to 30 F', values: [65, 60, 55, 50] },
  line4: { label: 'Minimum as mixed, air below 0 F', values: [70, 65, 60, 55] },
  line5: { label: 'Max gradual drop, first 24 h after end of protection', values: [50, 40, 30, 20] },
};

const LINE_INDEX = { lt12: 0, '12to36': 1, '36to72': 2, gt72: 3 };

/**
 * Table 3.1 第 1–4 行：给定拌和时气温与构件最小尺寸，返回应保持的入模温度与最低出机温度。
 * 气温分档边界按原表：above 30 F / 0 to 30 F / below 0 F。
 */
export function placementTemp({ airTempF, minDimIn }) {
  if (typeof airTempF !== 'number' || Number.isNaN(airTempF)) throw new Error('Air temperature must be a number (F)');
  const band = bandOf(minDimIn);
  const i = LINE_INDEX[band.key];
  const asPlacedF = TABLE_3_1.line1.values[i];
  let mixedLine;
  if (airTempF > 30) mixedLine = TABLE_3_1.line2;
  else if (airTempF >= 0) mixedLine = TABLE_3_1.line3;
  else mixedLine = TABLE_3_1.line4;
  return {
    band: band.key,
    bandLabel: band.label,
    asPlacedF,
    asMixedF: mixedLine.values[i],
    airBand: mixedLine.label,
    source: 'ACI 306R-16 Table 3.1',
  };
}

/** Table 3.1 第 5 行：保护结束后第一个 24 h 内允许的最大降温（°F） */
export function maxDropF(minDimIn) {
  const band = bandOf(minDimIn);
  return {
    band: band.key,
    dropF: TABLE_3_1.line5.values[LINE_INDEX[band.key]],
    source: 'ACI 306R-16 Table 3.1 line 5',
  };
}

/** Table 8.8：达到标准养护 28 天强度的百分比所需的养护/保温天数（水泥 I / II / III） */
export const CURE_TABLE = {
  50: { 50: [6, 9, 3], 70: [4, 6, 3] },
  65: { 50: [11, 14, 5], 70: [8, 10, 4] },
  85: { 50: [21, 28, 16], 70: [16, 18, 12] },
  95: { 50: [29, 35, 26], 70: [23, 24, 20] },
};

const CEMENT_INDEX = { I: 0, II: 1, III: 2 };

/**
 * Table 8.8 查表。只接受表上有的档位（50 / 65 / 85 / 95 % 与 50 / 70 °F），
 * 其它值一律抛错——宁可拒绝，也不线性插值编出标准里没有的数字。
 */
export function curingDays({ strengthPct, cementType, cureTempF }) {
  const row = CURE_TABLE[strengthPct];
  if (!row) throw new Error('Strength must be 50 / 65 / 85 / 95 percent');
  const ci = CEMENT_INDEX[cementType];
  if (ci === undefined) throw new Error('Cement type must be I, II or III');
  if (cureTempF !== 50 && cureTempF !== 70) throw new Error('Cure temperature must be 50 or 70 F');
  return {
    days: row[cureTempF][ci],
    strengthPct,
    cementType,
    cureTempF,
    source: 'ACI 306R-16 Table 8.8',
  };
}

/** 拆模对象（347R Table 5.7.2.3） */
export const ELEMENTS = {
  wall: { label: 'Walls (vertical forms)', kind: 'fixed' },
  column: { label: 'Columns (vertical forms)', kind: 'fixed' },
  beamSide: { label: 'Sides of beams and girders', kind: 'fixed' },
  archCenter: { label: 'Arch centers', kind: 'arch' },
  joistSoffit: { label: 'Joist / beam / girder soffits', kind: 'span' },
  oneWaySlab: { label: 'One-way floor slabs', kind: 'span' },
};

/** 固定值：竖向侧模 12 h */
const FIXED_HOURS = {
  wall: { leq: 12, gt: 12 },
  column: { leq: 12, gt: 12 },
  beamSide: { leq: 12, gt: 12 },
  archCenter: { leq: 14 * 24, gt: 7 * 24 },
};

/** 按净跨分档（ft）：<10 / 10–20 / >20 */
const SPAN_HOURS = {
  joistSoffit: { leq: [7 * 24, 14 * 24, 21 * 24], gt: [4 * 24, 7 * 24, 14 * 24] },
  oneWaySlab: { leq: [4 * 24, 7 * 24, 10 * 24], gt: [3 * 24, 4 * 24, 7 * 24] },
};

export function spanBandOf(spanFt) {
  if (!(spanFt > 0)) throw new Error('Span must be positive (ft)');
  if (spanFt < 10) return 0;
  if (spanFt <= 20) return 1;
  return 2;
}

export const SPAN_BAND_LABELS = ['Under 10 ft (3 m)', '10 to 20 ft (3-6 m)', 'Over 20 ft (6 m)'];

/**
 * 347R Table 5.7.2.3 查表：返回需要的「高于 50 °F 累计小时」。
 * liveOverDead=true 表示施工活载大于结构恒载（原表给出更短的时间，因为拆模时没有活载）。
 */
export function stripTargetHours({ element, spanFt = 0, liveOverDead = false }) {
  if (!ELEMENTS[element]) throw new Error('Unknown element: ' + element);
  const key = liveOverDead ? 'gt' : 'leq';
  if (FIXED_HOURS[element]) {
    return {
      hours: FIXED_HOURS[element][key],
      element,
      spanBand: null,
      liveOverDead,
      source: 'ACI 347R-14 Table 5.7.2.3',
    };
  }
  const bands = SPAN_HOURS[element][key];
  const bi = spanBandOf(spanFt);
  return {
    hours: bands[bi],
    element,
    spanBand: SPAN_BAND_LABELS[bi],
    liveOverDead,
    source: 'ACI 347R-14 Table 5.7.2.3',
  };
}

/** 单段里高于阈值的时长占比（线性插值，0–1） */
export function fractionAbove(a, b, thresholdF = FREEZE_BASE_F) {
  const aboveA = a >= thresholdF;
  const aboveB = b >= thresholdF;
  if (aboveA && aboveB) return 1;
  if (!aboveA && !aboveB) return 0;
  const span = b - a;
  if (span === 0) return aboveA ? 1 : 0;
  const cross = (thresholdF - a) / span; // 从 a 走到 b 的几分之几处穿过阈值
  return aboveA ? cross : 1 - cross;
}

/**
 * 累计「高于 50 °F 的等效小时」。
 * tempsF 为等间隔采样序列（第一个采样算 t=0），dtHours 为采样间隔。
 */
export function warmHours(tempsF, { dtHours = 1, thresholdF = FREEZE_BASE_F } = {}) {
  if (!Array.isArray(tempsF) || tempsF.length === 0) throw new Error('Temperature series is empty');
  if (!(dtHours > 0)) throw new Error('Sample interval must be positive (h)');
  for (const t of tempsF) if (typeof t !== 'number' || Number.isNaN(t)) throw new Error('Temperature series contains a non-numeric value');
  let acc = 0;
  for (let i = 0; i < tempsF.length - 1; i++) {
    acc += fractionAbove(tempsF[i], tempsF[i + 1], thresholdF) * dtHours;
  }
  return acc;
}

/**
 * 拆模就绪时间：给定起始时刻与温度序列，算到累计小时达标的那一刻（段内线性插值到分钟）。
 * 返回 readyAtISO=null 表示按给定序列在序列末端仍未达标，同时给出还差多少等效小时。
 */
export function stripReady({
  startISO,
  tempsF,
  dtHours = 1,
  element,
  spanFt = 0,
  liveOverDead = false,
  thresholdF = FREEZE_BASE_F,
}) {
  const target = stripTargetHours({ element, spanFt, liveOverDead });
  const startMs = new Date(startISO).getTime();
  if (Number.isNaN(startMs)) throw new Error('Cannot parse start time: ' + startISO);
  if (!Array.isArray(tempsF) || tempsF.length === 0) throw new Error('Temperature series is empty');
  let acc = 0;
  for (let i = 0; i < tempsF.length - 1; i++) {
    const f = fractionAbove(tempsF[i], tempsF[i + 1], thresholdF);
    const segHours = f * dtHours;
    if (segHours > 0 && acc + segHours >= target.hours) {
      const need = target.hours - acc;
      const frac = need / segHours;
      const atMs = startMs + (i + frac) * dtHours * 3600 * 1000;
      return {
        readyAtISO: new Date(Math.round(atMs)).toISOString(),
        targetHours: target.hours,
        accumulatedHours: target.hours,
        waitHours: (i + frac) * dtHours,
        remainingHours: 0,
        spanBand: target.spanBand,
        source: target.source,
      };
    }
    acc += segHours;
  }
  return {
    readyAtISO: null,
    targetHours: target.hours,
    accumulatedHours: acc,
    waitHours: null,
    remainingHours: Math.max(0, target.hours - acc),
    spanBand: target.spanBand,
    source: target.source,
  };
}

/** 小时转人话：不足 48 h 用小时，超过用「X 天 Y 小时」 */
export function humanHours(hours) {
  if (!(hours >= 0)) throw new Error('Hours must not be negative');
  if (hours < 48) {
    const h = Math.round(hours * 10) / 10;
    return h + ' h';
  }
  const d = Math.floor(hours / 24);
  const h = Math.round((hours - d * 24) * 10) / 10;
  return h > 0 ? d + ' d ' + h + ' h' : d + ' d';
}

/** 华氏/摄氏互转（UI 用，内核内部只用 °F） */
export function toC(f) {
  return (f - 32) * 5 / 9;
}
export function toF(c) {
  return c * 9 / 5 + 32;
}

/** 表 8.8 / 表 5.7.2.3 都按 °F 写死；界面切到 °C 时只换算显示，不换算判定 */
export const SOURCE_NOTES = [
  'ACI 306R-16 Tables 3.1 and 8.8: values read straight from the published tables',
  'ACI 347R-14 Table 5.7.2.3: form removal guidance, used only when the contract is silent',
  'Strip time counts hours above 50 F, not calendar days (347R-14 5.7.2.3)',
  'Not covered here: 306R Table 5.1, 305R hot-weather text, pan joist and two-way slab rows',
];
