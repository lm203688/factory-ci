'use strict';

/**
 * ApiaryMath 蜂场时点内核 v1
 * 纯函数、零依赖、node --test 可直接跑。
 *
 * 模型依据（全部写成可改参数，界面逐条标注，不冒充官方标准）：
 *   - 物候积温（GDD，基准 5 °C）：温带植物花期与积温的对应是农学通行做法，
 *     本内核把它做成默认参数表，用户在界面上按本地观测校准；结果给区间，不给单点。
 *   - 检查间隔：花期 7 天、主花期加继箱后 5 天、非花期 14 天、越冬前 21 天（养蜂通行操作节奏）。
 *   - 分蜂风险：群势框数 + 雄蜂出房 + 距上次检查天数，三项打分。
 *   - 越冬：日平均气温连续 5 天 < 12 °C 视为进入越冬；喂糖须提前 21 天完成。
 *
 * 边界：只做时间与算术；不做用药、不做剂量、不做诊断，不判断"要不要开箱"，
 *      喂糖与处理一律指向产品标签与当地规范。
 */

const BASE_C = 5;
const MEAN_WINTER_C = 12;
const WINTER_STREAK = 5;
const FEED_LEAD_DAYS = 21;

// 花期波段（GDD，基准 5 °C）：温带通用参考默认值，界面可改
const FLOW_BANDS = [
  { id: 'pre', min: -Infinity, max: 100, label: 'Before flow', note: 'No nectar surplus yet' },
  { id: 'early', min: 100, max: 250, label: 'Early flow', note: 'Dandelion / early fruit bloom' },
  { id: 'main', min: 250, max: 450, label: 'Main flow', note: 'Black locust / apple / maple' },
  { id: 'mid', min: 450, max: 700, label: 'Mid flow', note: 'Basswood / clover / berry' },
  { id: 'late', min: 700, max: 950, label: 'Late flow', note: 'Goldenrod / aster start' },
  { id: 'post', min: 950, max: Infinity, label: 'After flow', note: 'Forage fading, winter prep' },
];

const INSPECTION_DAYS = {
  pre: 14,
  early: 7,
  main: 7,
  mid: 10,
  late: 14,
  post: 21,
};

function num(v, name) {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) throw new Error(`${name} must be a number`);
  return n;
}

function isoDate(d) {
  return d.toISOString().slice(0, 10);
}

function parseDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    throw new Error(`date must be YYYY-MM-DD, got ${s}`);
  }
  const [y, m, day] = s.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1, day));
  if (d.getUTCFullYear() !== y || d.getUTCMonth() !== m - 1 || d.getUTCDate() !== day) {
    throw new Error(`invalid calendar date: ${s}`);
  }
  return d;
}

function addDays(dateStr, days) {
  const d = parseDate(dateStr);
  const n = Math.trunc(num(days, 'days'));
  d.setUTCDate(d.getUTCDate() + n);
  return isoDate(d);
}

function diffDays(fromDate, toDate) {
  const a = parseDate(fromDate).getTime();
  const b = parseDate(toDate).getTime();
  return Math.round((b - a) / 86400000);
}

/** 单日积温：日平均 − 基准，负值记 0（作物学通行处理） */
function dayDegrees(tMaxC, tMinC, baseC = BASE_C) {
  const hi = num(tMaxC, 'tMaxC');
  const lo = num(tMinC, 'tMinC');
  const base = num(baseC, 'baseC');
  if (hi < lo) throw new Error('tMaxC must be >= tMinC');
  if (hi > 60 || lo < -60) throw new Error('temperature out of range (-60..60)');
  return Math.max(0, (hi + lo) / 2 - base);
}

function normaliseSeries(rows) {
  if (!Array.isArray(rows) || rows.length === 0) throw new Error('temperature series is empty');
  const seen = new Set();
  const out = rows.map((r) => {
    const date = parseDate(r.date);
    const key = isoDate(date);
    if (seen.has(key)) throw new Error(`duplicate temperature date: ${key}`);
    seen.add(key);
    return { date: key, t: date.getTime(), tMaxC: num(r.tMaxC, 'tMaxC'), tMinC: num(r.tMinC, 'tMinC') };
  });
  out.sort((a, b) => a.t - b.t);
  return out;
}

/** 累积积温：返回逐日累计曲线、总量、起点与终点 */
function accumulateGdd(rows, baseC = BASE_C) {
  const series = normaliseSeries(rows);
  const points = [];
  let total = 0;
  for (const r of series) {
    total += dayDegrees(r.tMaxC, r.tMinC, baseC);
    points.push({ date: r.date, day: dayDegrees(r.tMaxC, r.tMinC, baseC), cumulative: total });
  }
  return {
    baseC,
    days: series.length,
    start: series[0].date,
    end: series[series.length - 1].date,
    total,
    points,
  };
}

/** 按累计积温判花期波段 */
function flowPhase(gdd) {
  const g = num(gdd, 'gdd');
  if (g < 0) throw new Error('gdd must be >= 0');
  for (const b of FLOW_BANDS) {
    if (g >= b.min && g < b.max) return { id: b.id, label: b.label, note: b.note, min: b.min, max: b.max };
  }
  const last = FLOW_BANDS[FLOW_BANDS.length - 1];
  return { id: last.id, label: last.label, note: last.note, min: last.min, max: last.max };
}

/** 下一次开箱检查：按花期给间隔；主花期加了继箱则压到 5 天 */
function nextInspection({ lastDate, phaseId, superAdded = false }) {
  const phase = INSPECTION_DAYS[phaseId];
  if (!phase) throw new Error(`unknown phase: ${phaseId}`);
  let days = phase;
  let reason = `${INSPECTION_DAYS[phaseId]} day interval for ${phaseId} flow`;
  if (superAdded && (phaseId === 'early' || phaseId === 'main' || phaseId === 'mid')) {
    days = 5;
    reason = 'New super added — 5 day check so it does not get waxed over';
  }
  return { dueDate: addDays(lastDate, days), days, reason };
}

/** 今天是否该开箱：ok / due / overdue */
function inspectionDue({ lastDate, today, phaseId, superAdded = false }) {
  const next = nextInspection({ lastDate, phaseId, superAdded });
  const overdue = diffDays(next.dueDate, today);
  let status = 'ok';
  if (overdue >= 0) status = 'due';
  if (overdue >= 3) status = 'overdue';
  return {
    dueDate: next.dueDate,
    days: next.days,
    overdueDays: Math.max(0, overdue),
    status,
    reason: next.reason,
  };
}

/** 分蜂风险打分（0–100）：群势越满、雄蜂出房、久未检查 = 越危险 */
function swarmRisk({ frames, dronesSeen = false, queenright = true, daysSinceLastInspection = 7 }) {
  const f = num(frames, 'frames');
  if (f < 0 || f > 40) throw new Error('frames out of range (0..40)');
  let score = 0;
  if (f >= 8) score += 45;
  else if (f >= 6) score += 25;
  else if (f >= 5) score += 10;
  if (dronesSeen) score += 30;
  const gap = num(daysSinceLastInspection, 'daysSinceLastInspection');
  if (gap > 14) score += 12;
  else if (gap > 10) score += 6;
  if (!queenright) score -= 20;
  score = Math.max(0, Math.min(100, score));

  let tier = 'low';
  let action = 'No swarm action needed. Keep to the normal inspection interval.';
  let windowDays = 14;
  if (score >= 60) {
    tier = 'high';
    action = 'Add a super today; if brood and queen sign are both strong, split within 3 days.';
    windowDays = 3;
  } else if (score >= 30) {
    tier = 'watch';
    action = 'Add space (super or drawn comb) and re-check in 5 days for queen cells.';
    windowDays = 5;
  }
  return { score, tier, action, windowDays };
}

/** 取蜜计划：只有花期且继箱有存蜜才可取；每群留至少 1 框（或 10%）给蜂群自己 */
function harvestPlan({ phaseId, supersFilled = 0, frames = 8 }) {
  const filled = num(supersFilled, 'supersFilled');
  if (filled < 0) throw new Error('supersFilled must be >= 0');
  const f = num(frames, 'frames');
  const leaveFrames = Math.max(1, Math.round(f * 0.1));
  const inFlow = phaseId === 'main' || phaseId === 'mid' || phaseId === 'late';
  if (!inFlow) {
    return {
      ok: false,
      leaveFrames,
      advice:
        phaseId === 'post'
          ? 'Forage is over: take nothing more, leave stores for winter and check weight instead.'
          : 'Flow has not started or is too early — leave the supers alone.',
    };
  }
  if (filled === 0) {
    return { ok: false, leaveFrames, advice: 'Supers are empty. Nothing to take; check again in 5 days.' };
  }
  return {
    ok: true,
    leaveFrames,
    advice: `Supers are worth pulling. Take the capped frames only and leave ${leaveFrames} frame(s) per hive as winter stores.`,
  };
}

/** 越冬起点：日均温连续 5 天 < 12 °C 的第一天 */
function winterStart(rows) {
  const series = normaliseSeries(rows);
  if (series.length < WINTER_STREAK) return { date: null, days: series.length, reason: 'not enough days' };
  for (let i = WINTER_STREAK - 1; i < series.length; i += 1) {
    let cold = true;
    for (let k = 0; k < WINTER_STREAK; k += 1) {
      const r = series[i - k];
      if ((r.tMaxC + r.tMinC) / 2 >= MEAN_WINTER_C) {
        cold = false;
        break;
      }
    }
    if (cold) {
      const startDate = series[i - WINTER_STREAK + 1].date;
      return { date: startDate, days: series.length, reason: `${WINTER_STREAK} days below ${MEAN_WINTER_C} °C` };
    }
  }
  return { date: null, days: series.length, reason: `no ${WINTER_STREAK}-day run below ${MEAN_WINTER_C} °C` };
}

/** 喂糖截止日：越冬起点往前 21 天（按标签执行，不做剂量建议） */
function feedDeadline(winterDate) {
  return { date: addDays(winterDate, -FEED_LEAD_DAYS), leadDays: FEED_LEAD_DAYS };
}

/** 本季一屏摘要：给小组件和 Siri 用的一句话 */
function seasonSummary(rows) {
  const acc = accumulateGdd(rows);
  const phase = flowPhase(acc.total);
  return {
    gdd: acc.total,
    phaseId: phase.id,
    phaseLabel: phase.label,
    caption: `${acc.total.toFixed(0)} GDD (base ${acc.baseC} °C) since ${acc.start} — ${phase.label}: ${phase.note}`,
  };
}

module.exports = {
  BASE_C,
  MEAN_WINTER_C,
  WINTER_STREAK,
  FEED_LEAD_DAYS,
  FLOW_BANDS,
  INSPECTION_DAYS,
  dayDegrees,
  accumulateGdd,
  flowPhase,
  nextInspection,
  inspectionDue,
  swarmRisk,
  harvestPlan,
  winterStart,
  feedDeadline,
  seasonSummary,
  addDays,
  diffDays,
  parseDate,
};
