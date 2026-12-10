'use strict';

/**
 * BakeMath 发酵计算内核 v1
 * 纯函数、零依赖、node --test 可直接跑。
 *
 * 模型依据（公开烘焙科学与通行工艺，界面逐条标注）：
 *   - Q10 温度系数：面团发酵速率随温度每升高 10 °C 约翻倍（Q10 = 2），
 *     这是 sourdough 计时类工具通用近似；真实面团在 4 °C 以下近似停摆、28 °C 以上过快且风味变差。
 *   - 参考点：100% 水合黑麦/小麦混合起种，26 °C 约 5 h 到峰值（用户可改参考值，模型只做比例换算）。
 *   - 面温公式（DDT）：水温 = 目标面温 × 3 − 面粉温 − 室温 − 摩擦升温（手揉 0、厨师机 24 °F 等效约 13 °C，
 *     本内核以摄氏摩擦项参数化，默认 13）。
 *   - 烘焙百分比：水/盐/酵种均以面粉为 100%。
 *
 * 边界：只做时间与配方算术，不判断“发好了没有”；判断靠指压回弹、体积与窗口，界面必须写清楚。
 */

const DEFAULTS = {
  q10: 2,
  refTempC: 26,
  refPeakHours: 5,
  frictionC: 13,
  coldTempC: 4,
};

function num(v, name) {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) throw new Error(`${name} must be a number`);
  return n;
}

function positive(v, name) {
  const n = num(v, name);
  if (n <= 0) throw new Error(`${name} must be > 0`);
  return n;
}

function round(v, digits = 2) {
  const f = Math.pow(10, digits);
  return Math.round(num(v, 'value') * f) / f;
}

function powRaw(tempC, refTempC, q10) {
  return Math.pow(positive(q10, 'q10'), (num(tempC, 'tempC') - num(refTempC, 'refTempC')) / 10);
}

/** 温度对速率的倍数：q10^((T - Tref)/10) */
function rateFactor(tempC, refTempC = DEFAULTS.refTempC, q10 = DEFAULTS.q10) {
  return round(powRaw(tempC, refTempC, q10), 3);
}

/** 参考时长换算到目标温度：时间 = 参考时长 / 速率倍数 */
function timeAtTemp(baseHours, baseTempC, targetTempC, q10 = DEFAULTS.q10) {
  const base = positive(baseHours, 'baseHours');
  return round(base / powRaw(targetTempC, baseTempC, q10), 2);
}

/** 反解：要在 hours 小时内完成，需要多少度（超出 4–32 °C 区间由界面警告） */
function tempForTime(baseHours, baseTempC, hours, q10 = DEFAULTS.q10) {
  const base = positive(baseHours, 'baseHours');
  const h = positive(hours, 'hours');
  const ratio = base / h;
  const r = num(baseTempC, 'baseTempC');
  const q = positive(q10, 'q10');
  return round(r + 10 * (Math.log(ratio) / Math.log(q)), 1);
}

/** 起种到峰值时间：按参考点 26 °C / 5 h 缩放 */
function starterPeakHours(tempC, refPeakHours = DEFAULTS.refPeakHours, q10 = DEFAULTS.q10) {
  return timeAtTemp(refPeakHours, DEFAULTS.refTempC, tempC, q10);
}

/** 冷藏发酵：4 °C 下的等效时长（用于“今晚整形明天烤”的规划） */
function coldRetardHours(baseHours, baseTempC, coldTempC = DEFAULTS.coldTempC, q10 = DEFAULTS.q10) {
  return timeAtTemp(baseHours, baseTempC, coldTempC, q10);
}

/** 下一次喂种时间序列：按峰值时长等间隔，返回从 now 起的小时偏移 */
function feedSchedule(nowHours, peakHours, count = 6) {
  const now = num(nowHours, 'nowHours');
  const peak = positive(peakHours, 'peakHours');
  const n = Math.max(1, Math.floor(num(count, 'count')));
  const out = [];
  for (let i = 1; i <= n; i++) out.push(round(now + peak * i, 2));
  return out;
}

/** 折叠（stretch & fold）时间点：从开始计时起每 everyMinutes 一次，最多 count 次 */
function foldSchedule(startHours, bulkHours, everyMinutes = 30, count = 4) {
  const start = num(startHours, 'startHours');
  const bulk = positive(bulkHours, 'bulkHours');
  const every = positive(everyMinutes, 'everyMinutes') / 60;
  const n = Math.max(0, Math.floor(num(count, 'count')));
  const out = [];
  for (let i = 1; i <= n; i++) {
    const t = start + every * i;
    if (t >= start + bulk) break;
    out.push(round(t, 2));
  }
  return out;
}

/** 烘焙百分比 → 克数（面粉 100%） */
function bakersPercent(flourG, hydrationPct, saltPct = 2, starterPct = 20) {
  const flour = positive(flourG, 'flourG');
  const hyd = num(hydrationPct, 'hydrationPct');
  const salt = num(saltPct, 'saltPct');
  const starter = num(starterPct, 'starterPct');
  if (hyd < 40 || hyd > 120) throw new Error('hydration must be 40–120%');
  if (salt < 0 || salt > 6) throw new Error('salt must be 0–6%');
  if (starter < 0 || starter > 60) throw new Error('starter must be 0–60%');
  return {
    flour: round(flour, 1),
    water: round((flour * hyd) / 100, 1),
    salt: round((flour * salt) / 100, 1),
    starter: round((flour * starter) / 100, 1),
    total: round(flour + (flour * hyd) / 100 + (flour * salt) / 100 + (flour * starter) / 100, 1),
  };
}

/** 按目标总面团重量反推各料（含酵种里自带的水与粉，按 100% 水合酵种拆解） */
function scaleToDoughWeight(targetG, hydrationPct, saltPct = 2, starterPct = 20) {
  const target = positive(targetG, 'targetG');
  const hyd = num(hydrationPct, 'hydrationPct');
  const salt = num(saltPct, 'saltPct');
  const starter = num(starterPct, 'starterPct');
  if (hyd < 40 || hyd > 120) throw new Error('hydration must be 40–120%');
  // 酵种按 100% 水合：一半粉一半水，故总粉 = flour + starter/2，总水 = flour*hyd% + starter/2
  const factor = 1 + hyd / 100 + salt / 100 + starter / 100;
  const flour = target / factor;
  const out = bakersPercent(flour, hyd, salt, starter);
  const scale = target / out.total;
  return {
    flour: round(out.flour * scale, 1),
    water: round(out.water * scale, 1),
    salt: round(out.salt * scale, 1),
    starter: round(out.starter * scale, 1),
    total: round(target, 1),
  };
}

/** 目标面温 → 水温：水温 = 3×DDT − 面粉温 − 室温 − 摩擦项 */
function waterTempForDDT(ddtC, flourTempC, roomTempC, frictionC = DEFAULTS.frictionC) {
  const ddt = num(ddtC, 'ddtC');
  const f = num(flourTempC, 'flourTempC');
  const r = num(roomTempC, 'roomTempC');
  const fr = num(frictionC, 'frictionC');
  const w = ddt * 3 - f - r - fr;
  if (w < 0 || w > 40) throw new Error('water temperature out of range (0–40 °C); adjust DDT or room temp');
  return round(w, 1);
}

/** 从“想几点烤”倒推：总时长（含回暖/预热）→ 开始时间，返回小时差 */
function startOffsetHours(serveInHours, stagesHours) {
  const serve = num(serveInHours, 'serveInHours');
  if (!Array.isArray(stagesHours) || stagesHours.length === 0) throw new Error('stagesHours must be non-empty');
  const total = stagesHours.reduce((s, h) => s + positive(h, 'stage'), 0);
  return round(serve - total, 2);
}

/** 时钟小时格式化：6.5 → 06:30，跨 24 取模 */
function formatClock(hours, base = 6) {
  const h = num(hours, 'hours');
  const baseH = num(base, 'base');
  const t = ((baseH + h) % 24 + 24) % 24;
  const hh = Math.floor(t);
  const mm = Math.round((t - hh) * 60);
  const carry = mm === 60 ? 1 : 0;
  const hhh = (hh + carry) % 24;
  return `${String(hhh).padStart(2, '0')}:${mm === 60 ? '00' : String(mm).padStart(2, '0')}`;
}

module.exports = {
  DEFAULTS,
  round,
  rateFactor,
  timeAtTemp,
  tempForTime,
  starterPeakHours,
  coldRetardHours,
  feedSchedule,
  foldSchedule,
  bakersPercent,
  scaleToDoughWeight,
  waterTempForDDT,
  startOffsetHours,
  formatClock,
};
