'use strict';

/**
 * OvertimeExact 计算内核 v1
 * 纯函数、零依赖、可 node --test 直接跑。
 * 覆盖：federal / CA / AK / NV / CO / hospital880 / custom 七个辖区。
 * 规则出处见 ../../立项档案.md §2；本文件只负责算术，不负责解释。
 */

const DAY_MS = 86400000;

function round2(n) {
  const sign = n < 0 ? -1 : 1;
  return (sign * Math.round((Math.abs(n) + Number.EPSILON) * 100)) / 100;
}

function minutesOf(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
  if (!m) throw new Error('bad time: ' + hhmm);
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h > 24 || mi > 59) throw new Error('bad time: ' + hhmm);
  return h * 60 + mi;
}

function dateMs(str) {
  const p = String(str).split('-').map(Number);
  if (p.length !== 3) throw new Error('bad date: ' + str);
  return Date.UTC(p[0], p[1] - 1, p[2]);
}

function dateStr(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

/** 该日期所属工作周的起始日（workweekStart: 0=周日, 1=周一 …） */
function weekStartDate(date, workweekStart) {
  const ms = dateMs(date);
  const wd = new Date(ms).getUTCDay();
  const diff = (wd - (workweekStart == null ? 1 : workweekStart) + 7) % 7;
  return dateStr(ms - diff * DAY_MS);
}

/** 班次 → 按午夜切分的片段（每段带日期、分钟数、津贴标签） */
function shiftSegments(shift) {
  const startMin = minutesOf(shift.start);
  const startMs = dateMs(shift.date) + startMin * 60000;

  let duration;
  if (shift.durationMinutes != null) {
    duration = Math.round(shift.durationMinutes);
  } else {
    const endMin = minutesOf(shift.end);
    let endMs = dateMs(shift.date) + endMin * 60000;
    if (endMin <= startMin) endMs += DAY_MS; // 跨午夜
    duration = Math.round((endMs - startMs) / 60000);
  }

  duration = Math.max(0, duration - Math.max(0, Math.round(shift.unpaidMinutes || 0)));
  if (duration <= 0) return [];

  const out = [];
  let cursor = startMs;
  let remain = duration;
  while (remain > 0) {
    const nextMidnight = (Math.floor(cursor / DAY_MS) + 1) * DAY_MS;
    const take = Math.min(remain, Math.round((nextMidnight - cursor) / 60000));
    if (take > 0) {
      out.push({ date: dateStr(cursor), minutes: take, tags: shift.tags || [] });
      cursor += take * 60000;
      remain -= take;
    } else {
      break;
    }
  }
  return out;
}

function diffRateFor(tags, job) {
  const table = job.differentials || {};
  let perHour = 0;
  for (const t of tags || []) perHour += Number(table[t] || 0);
  return perHour;
}

function premiumFor(hours, multiplier, rate) {
  return Math.max(0, hours) * (multiplier - 1) * rate;
}

/** 计算一个核算周期（周 / 8-80 的 14 天） */
function periodCompute(label, segs, job, opts) {
  const rate = Number(job.rate);
  const threshold = opts.threshold;
  const weeklyMultiplier = opts.weeklyMultiplier == null ? 1.5 : opts.weeklyMultiplier;
  const daily = opts.daily; // { threshold, multiplier } | null
  const seventhDayMultiplier = opts.seventhDay; // { first8, beyond8 } | null
  const minWage = job.minWage;

  let minutes = 0;
  let diffPay = 0;
  const dayMap = new Map();

  for (const s of segs) {
    minutes += s.minutes;
    const perHour = diffRateFor(s.tags, job);
    diffPay += (s.minutes / 60) * perHour;
    const prev = dayMap.get(s.date) || 0;
    dayMap.set(s.date, prev + s.minutes);
  }

  const bonus = Number(job.bonusPerPeriod || 0);
  const hours = minutes / 60;
  const straight = rate * hours + diffPay + bonus;
  const regularRate = hours > 0 ? straight / hours : 0;

  // 日规则
  let premiumDaily = 0;
  let premiumHoursDaily = 0;
  const dates = [...dayMap.keys()].sort();
  const seventhDate = seventhDayMultiplier && dates.length >= 7 ? dates[6] : null;
  let dailyActive = daily && daily.threshold > 0;
  if (daily && daily.onlyWhenRateBelow != null) {
    dailyActive = rate < daily.onlyWhenRateBelow;
  }

  for (const d of dates) {
    const h = dayMap.get(d) / 60;
    if (seventhDate && d === seventhDate) {
      const first8 = Math.min(h, 8);
      const beyond = Math.max(0, h - 8);
      premiumDaily += premiumFor(first8, seventhDayMultiplier.first8, regularRate);
      premiumDaily += premiumFor(beyond, seventhDayMultiplier.beyond8, regularRate);
      premiumHoursDaily += h;
      continue;
    }
    if (!dailyActive) continue;
    const over = Math.max(0, h - daily.threshold);
    if (over > 0) {
      premiumDaily += premiumFor(over, daily.multiplier, regularRate);
      premiumHoursDaily += over;
    }
  }

  // 周 / 周期规则（扣除已按日付过溢价的工时，不重复计）
  const extraHours = Math.max(0, hours - threshold - premiumHoursDaily);
  const premiumWeekly = premiumFor(extraHours, weeklyMultiplier, regularRate);

  let premium = premiumDaily + premiumWeekly;
  const credit = Math.min(premium, Math.max(0, Number(job.otPremiumAlreadyPaid || 0)));
  premium -= credit;

  const dayHours = {};
  for (const [d, m] of dayMap) dayHours[d] = round2(m / 60);

  return {
    label,
    hours: round2(hours),
    straight: round2(straight),
    differentialPay: round2(diffPay),
    bonus: round2(bonus),
    regularRate: round2(regularRate),
    hoursDailyPremium: round2(premiumHoursDaily),
    premiumDaily: round2(premiumDaily),
    premiumWeekly: round2(premiumWeekly),
    premiumCredit: round2(credit),
    premium: round2(premium),
    due: round2(straight + premium),
    dayHours,
  };
}

/** 主入口：一次算清整段工时 */
function computePayroll(shifts, job) {
  if (!job || !Number.isFinite(Number(job.rate))) throw new Error('job.rate required');
  const segs = [];
  for (const s of shifts || []) segs.push(...shiftSegments(s));

  const jurisdiction = job.jurisdiction || 'federal';
  const custom = job.custom || {};

  const common = { weeklyMultiplier: 1.5 };

  if (jurisdiction === 'hospital880') {
    const one = periodCompute('14-day period', segs, job, {
      threshold: Number(custom.periodThresholdHours || 80),
      weeklyMultiplier: 1.5,
      daily: { threshold: 8, multiplier: 1.5 },
      seventhDay: null,
    });
    return { jurisdiction, weeks: [one], totals: totalsOf([one]) };
  }

  const buckets = new Map();
  for (const s of segs) {
    const key = weekStartDate(s.date, job.workweekStart);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(s);
  }

  const thresholds = { weekly: Number(custom.weeklyThresholdHours || 40) };
  let weeklyMultiplier = 1.5;
  let daily = null;
  let seventhDay = null;

  switch (jurisdiction) {
    case 'CA':
      daily = { threshold: 8, multiplier: 1.5 };
      if (custom.californiaDoubleTime !== false) {
        daily = { threshold: 8, multiplier: 1.5, doubleAfter: 12 };
      }
      seventhDay = { first8: 1.5, beyond8: 2 };
      break;
    case 'AK':
      daily = { threshold: 8, multiplier: 1.5 };
      break;
    case 'NV':
      daily = { threshold: 8, multiplier: 1.5, onlyWhenRateBelow: 1.5 * Number(job.minWage || 12) };
      break;
    case 'CO':
      daily = { threshold: 12, multiplier: 1.5 };
      break;
    case 'custom':
      if (custom.dailyThresholdHours) {
        daily = { threshold: Number(custom.dailyThresholdHours), multiplier: Number(custom.dailyMultiplier || 1.5) };
      }
      weeklyMultiplier = Number(custom.weeklyMultiplier || 1.5);
      break;
    case 'federal':
    default:
      daily = null;
      break;
  }

  const weeks = [...buckets.keys()]
    .sort()
    .map((key) =>
      periodCompute(key, buckets.get(key), job, {
        threshold: thresholds.weekly,
        weeklyMultiplier,
        daily: jurisdiction === 'CA' ? dailyWithDouble(daily) : daily,
        seventhDay,
      })
    );

  // 加州 >12 小时 2 倍：上面 daily 只处理 1.5 倍部分，这里补 2 倍差额
  if (jurisdiction === 'CA') {
    for (let i = 0; i < weeks.length; i += 1) {
      const key = weeks[i].label;
      const bucket = buckets.get(key) || [];
      weeks[i] = applyCaliforniaDoubleTime(weeks[i], bucket, job, seventhDay);
    }
  }

  return { jurisdiction, weeks, totals: totalsOf(weeks) };
}

function dailyWithDouble(daily) {
  return { threshold: daily.threshold, multiplier: daily.multiplier, doubleAfter: daily.doubleAfter };
}

/** CA 双倍：日 >12 的部分，1.5 倍已计一次，补到 2 倍（+0.5×rr/小时），并计入已溢价工时 */
function applyCaliforniaDoubleTime(week, bucket, job, seventhDay) {
  const rate = Number(job.rate);
  const rr = week.regularRate;
  const dayMap = new Map();
  for (const s of bucket) dayMap.set(s.date, (dayMap.get(s.date) || 0) + s.minutes);

  const dates = [...dayMap.keys()].sort();
  const seventhDate = seventhDay && dates.length >= 7 ? dates[6] : null;

  let extra = 0;
  let extraHours = 0;
  for (const d of dates) {
    const h = dayMap.get(d) / 60;
    if (seventhDate && d === seventhDate) continue; // 第 7 天已按 1.5/2.0 全程处理
    const over12 = Math.max(0, h - 12);
    if (over12 > 0) {
      extra += over12 * 0.5 * rr;
      extraHours += over12;
    }
  }
  if (extra <= 0) return week;

  const credit = Math.min(week.premiumCredit, extra);
  const premium = week.premiumDaily + extra - credit + week.premiumWeekly;
  return {
    ...week,
    premiumDaily: round2(week.premiumDaily + extra),
    premiumCredit: round2(week.premiumCredit),
    premium: round2(premium),
    due: round2(week.straight + premium),
  };
}

function totalsOf(weeks) {
  const t = {
    hours: 0,
    straight: 0,
    differentialPay: 0,
    bonus: 0,
    premiumDaily: 0,
    premiumWeekly: 0,
    premiumCredit: 0,
    premium: 0,
    due: 0,
  };
  for (const w of weeks) {
    for (const k of Object.keys(t)) t[k] += w[k];
  }
  for (const k of Object.keys(t)) t[k] = round2(t[k]);
  t.regularRate = t.hours > 0 ? round2(t.straight / t.hours) : 0;
  return t;
}

/** 工资单对账 */
function reconcilePay(expectedDue, stubGross) {
  const expected = round2(Number(expectedDue));
  const stub = round2(Number(stubGross));
  const diff = round2(expected - stub);
  const status = Math.abs(diff) < 0.005 ? 'match' : diff > 0 ? 'underpaid' : 'overpaid';
  return { expected, stub, diff, status };
}

module.exports = {
  round2,
  minutesOf,
  weekStartDate,
  shiftSegments,
  computePayroll,
  reconcilePay,
};
