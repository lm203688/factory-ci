'use strict';

/**
 * VaxPlan 宠物免疫/驱虫到期规则内核 v1
 * 纯函数、零依赖，可 node --test 直接跑。
 * 规则来源（公开指南，实施时逐条在界面上标注）：
 *   - AAHA 2022 Canine/Feline Vaccination Guidelines：核心疫苗幼年系列从 6–8 周起、
 *     间隔 2–4 周、最后一剂不早于 16 周；1 年加强；此后不超过每 3 年一次。
 *   - WSAVA 犬猫免疫指南：同上系列原则，按当地法规决定狂犬病周期。
 *   - CAPC（美国寄生虫委员会）幼犬/幼猫驱虫：2 周龄起每 2 周一次至 12 周，之后每月至 6 月龄。
 *   - 狂犬病：按当地法规 1 年或 3 年，法律优先于本表。
 * 本文件只做日期推算，不做诊断、不构成医疗建议。
 */

const DAY_MS = 86400000;

const RULES = {
  dogCore: {
    code: 'DAP',
    label: 'Distemper / Adenovirus / Parvovirus',
    startWeeks: 6,
    endWeeks: 16,
    minIntervalWeeks: 2,
    maxIntervalWeeks: 4,
    firstBoosterWeeks: 52,
    revaccYears: 3,
    citation: 'AAHA 2022 Canine Vaccination Guidelines',
  },
  catCore: {
    code: 'FVRCP',
    label: 'Feline herpesvirus / calicivirus / panleukopenia',
    startWeeks: 6,
    endWeeks: 16,
    minIntervalWeeks: 3,
    maxIntervalWeeks: 4,
    firstBoosterWeeks: 52,
    revaccYears: 3,
    citation: 'AAHA 2022 Feline Vaccination Guidelines',
  },
  felv: {
    code: 'FeLV',
    label: 'Feline leukemia',
    startWeeks: 8,
    endWeeks: 12,
    minIntervalWeeks: 3,
    maxIntervalWeeks: 4,
    firstBoosterWeeks: 52,
    revaccYears: 1,
    citation: 'AAHA 2022 Feline Vaccination Guidelines',
  },
  rabies: {
    code: 'RABV',
    label: 'Rabies',
    startWeeks: 12,
    endWeeks: 16,
    minIntervalWeeks: 0,
    maxIntervalWeeks: 0,
    firstBoosterWeeks: 52,
    revaccYears: 1,
    citation: 'Local statute governs; 1-year or 3-year validity',
  },
};

function parseISO(dateStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''));
  if (!m) throw new Error('bad date: ' + dateStr);
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const ms = Date.UTC(y, mo - 1, d);
  const back = new Date(ms);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) {
    throw new Error('impossible date: ' + dateStr);
  }
  return ms;
}

function toISO(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

function addDays(dateStr, n) {
  return toISO(parseISO(dateStr) + n * DAY_MS);
}

/** 加日历月，月末溢出按目标月最后一天收（1-31 + 1 月 = 2-28/29） */
function addMonths(dateStr, n) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr));
  if (!m) throw new Error('bad date: ' + dateStr);
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1 + n;
  const d = Number(m[3]);
  const targetY = y + Math.floor(mo / 12);
  const targetM = ((mo % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(targetY, targetM + 1, 0)).getUTCDate();
  const day = Math.min(d, lastDay);
  return toISO(Date.UTC(targetY, targetM, day));
}

function addYears(dateStr, n) {
  return addMonths(dateStr, 12 * n);
}

function daysBetween(fromDate, toDate) {
  return Math.round((parseISO(toDate) - parseISO(fromDate)) / DAY_MS);
}

function weeksAfter(dateStr, weeks) {
  return addDays(dateStr, Math.round(weeks * 7));
}

/**
 * 幼年核心免疫系列：从 startWeeks 起按 minIntervalWeeks 排，
 * 但最后一剂必须落在 endWeeks（16 周）或之后 —— 差一天都不能算完成基础免疫。
 */
function primarySeries(birthDate, rule) {
  const start = weeksAfter(birthDate, rule.startWeeks);
  const end = weeksAfter(birthDate, rule.endWeeks);
  // 间隔为 0 的规则（狂犬）只有首末两剂，不插中间剂
  if (!(rule.minIntervalWeeks > 0)) return start === end ? [end] : [start, end];
  const step = Math.max(1, rule.minIntervalWeeks) * 7;
  const minGap = step * DAY_MS;
  const doses = [];
  for (let t = parseISO(start); t + minGap <= parseISO(end); t += minGap) {
    doses.push(toISO(t));
  }
  // 最后一剂必须落在 16 周那天；与前一剂间隔不足时，把前一剂并入这一天
  if (doses.length && parseISO(end) - parseISO(doses[doses.length - 1]) < minGap) {
    doses.pop();
  }
  doses.push(end);
  return doses;
}

/** 单剂之后的下一次：1 年加强，再往后按 revaccYears 周期 */
function boosterAfter(lastDate, rule) {
  const first = weeksAfter(lastDate, rule.firstBoosterWeeks);
  return { firstBooster: first, revaccEveryYears: rule.revaccYears };
}

/** 狂犬病有效期：按法规 1 年或 3 年，非法年数直接抛 */
function rabiesExpiry(vaccinatedOn, years) {
  if (years !== 1 && years !== 3) throw new Error('rabies validity must be 1 or 3 years');
  return addYears(vaccinatedOn, years);
}

/** 状态：逾期 / 30 天内到期 / 还很远 */
function dueStatus(dueDate, today) {
  const d = daysBetween(today, dueDate);
  if (d < 0) return { state: 'overdue', days: -d };
  if (d <= 30) return { state: 'due', days: d };
  return { state: 'upcoming', days: d };
}

/** CAPC 幼年驱虫：2 周龄起每 2 周一次到 12 周，之后每月一次到 6 月龄 */
function dewormPlan(birthDate, limit = 6) {
  const out = [];
  const start = weeksAfter(birthDate, 2);
  const twelveWeeks = weeksAfter(birthDate, 12);
  for (let t = parseISO(start); t <= parseISO(twelveWeeks); t += 14 * DAY_MS) out.push(toISO(t));
  let monthly = addMonths(twelveWeeks, 1);
  const sixMonths = weeksAfter(birthDate, 26);
  while (parseISO(monthly) <= parseISO(sixMonths)) {
    out.push(monthly);
    monthly = addMonths(monthly, 1);
  }
  return out.slice(0, limit);
}

/** 成年后常规：体内驱虫按季度（90 天），心丝虫预防按月 */
function adultDewormNext(lastDate, kind = 'quarterly') {
  return kind === 'monthly' ? addMonths(lastDate, 1) : addDays(lastDate, 90);
}

/** 把一只宠物的所有到期项合并成一条时间线，按日期升序 */
function timeline(pet, today) {
  const items = [];
  for (const [key, rule] of Object.entries(RULES)) {
    if (!pet.vaccines || !pet.vaccines[key]) continue;
    const v = pet.vaccines[key];
    const due = v.lastDate ? (key === 'rabies' ? rabiesExpiry(v.lastDate, v.years || 1) : addYears(v.lastDate, rule.revaccYears)) : null;
    if (!due) continue;
    items.push({ key, label: rule.label, due, ...dueStatus(due, today), citation: rule.citation });
  }
  if (pet.dewormLast) {
    const due = adultDewormNext(pet.dewormLast, pet.dewormKind);
    items.push({ key: 'deworm', label: 'Deworming', due, ...dueStatus(due, today), citation: 'CAPC' });
  }
  return items.sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
}

module.exports = {
  DAY_MS,
  RULES,
  parseISO,
  toISO,
  addDays,
  addMonths,
  addYears,
  daysBetween,
  weeksAfter,
  primarySeries,
  boosterAfter,
  rabiesExpiry,
  dueStatus,
  dewormPlan,
  adultDewormNext,
  timeline,
};
