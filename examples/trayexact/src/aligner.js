'use strict';

/**
 * AlignTrack 佩戴计时与换牙套日期内核 v1
 * 纯函数、零依赖（时区用 ICU 的 Intl），可 node --test 直接跑。
 * 覆盖：UTC 时间戳累计（跨 DST 不漂）、按本地日历日切分、达标率与连续天数、
 *       换牙套日期推算、实际更换日漂移后的重锚、剩余方案重算。
 * 本文件只做算术，不做医疗建议。
 */

const MIN_MS = 60000;
const HOUR_MS = 3600000;
const DAY_MS = 86400000;

/* ---------- 时区最小件（只为拿“本地日历日”边界） ---------- */

const fmtCache = new Map();
function partsAt(zone, utcMs) {
  let f = fmtCache.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    fmtCache.set(zone, f);
  }
  const pick = {};
  for (const p of f.formatToParts(new Date(utcMs))) if (p.type !== 'literal') pick[p.type] = p.value;
  return {
    y: Number(pick.year),
    m: Number(pick.month),
    d: Number(pick.day),
    h: Number(pick.hour),
    mi: Number(pick.minute),
    s: Number(pick.second),
  };
}

function zoneOffset(zone, utcMs) {
  const p = partsAt(zone, utcMs);
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s);
  return Math.round((asUtc - Math.floor(utcMs / 1000) * 1000) / MIN_MS);
}

function localToUtc(zone, y, m, d, h = 0, mi = 0) {
  const naive = Date.UTC(y, m - 1, d, h, mi, 0, 0);
  const offsets = new Set([
    zoneOffset(zone, naive - 2 * DAY_MS),
    zoneOffset(zone, naive),
    zoneOffset(zone, naive + 2 * DAY_MS),
  ]);
  const valid = [];
  for (const off of offsets) {
    const cand = naive - off * MIN_MS;
    if (zoneOffset(zone, cand) === off) valid.push(cand);
  }
  const uniq = [...new Set(valid)].sort((a, b) => a - b);
  if (uniq.length) return uniq[0]; // 重叠日取较早一次
  // 空洞（极少数时区在午夜跳表）：顺移到跳表后的有效时刻
  const before = zoneOffset(zone, naive - 6 * HOUR_MS);
  return naive - before * MIN_MS;
}

/* ---------- 日期字符串 ---------- */

function parseISO(dateStr) {
  const s = String(dateStr || '');
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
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

function daysBetween(fromDate, toDate) {
  return Math.round((parseISO(toDate) - parseISO(fromDate)) / DAY_MS);
}

/** 本地日历日的 UTC 边界；DST 当天长度是 23 或 25 小时，不是 24 */
function dayBounds(dateStr, zone) {
  const p = String(dateStr).split('-').map(Number);
  const startUtc = localToUtc(zone, p[0], p[1], p[2], 0, 0);
  const nextDate = new Date(Date.UTC(p[0], p[1] - 1, p[2] + 1));
  const endUtc = localToUtc(
    zone,
    nextDate.getUTCFullYear(),
    nextDate.getUTCMonth() + 1,
    nextDate.getUTCDate(),
    0,
    0
  );
  return { startUtc, endUtc, hours: Math.round(((endUtc - startUtc) / HOUR_MS) * 100) / 100 };
}

/* ---------- 佩戴累计 ---------- */

function sessionMinutesInRange(session, fromUtc, toUtc) {
  const s = Math.max(session.startMs, fromUtc);
  const e = Math.min(session.endMs, toUtc);
  return e > s ? (e - s) / MIN_MS : 0;
}

function wornMinutes(sessions, fromUtc, toUtc) {
  return sessions.reduce((sum, s) => sum + sessionMinutesInRange(s, fromUtc, toUtc), 0);
}

/** 按本地日历日切分，返回每日佩戴分钟（跨午夜自动拆两段） */
function dailyWorn(sessions, days, zone, targetHours = 22) {
  return days.map((date) => {
    const b = dayBounds(date, zone);
    const minutes = Math.round(wornMinutes(sessions, b.startUtc, b.endUtc) * 10) / 10;
    const target = targetHours * 60;
    const pct = Math.min(100, Math.round((minutes / target) * 1000) / 10);
    const met = minutes >= target;
    return { date, minutes, targetMinutes: target, pct, met, dayHours: b.hours };
  });
}

function averagePct(rows) {
  if (!rows.length) return 0;
  const total = rows.reduce((a, r) => a + r.pct, 0);
  return Math.round((total / rows.length) * 10) / 10;
}

/** 从最后一天往前数连续达标天数 */
function streak(rows) {
  let n = 0;
  for (let i = rows.length - 1; i >= 0; i--) {
    if (rows[i].met) n++;
    else break;
  }
  return n;
}

/** 手动补录：把某日补足到 target 需要多少分钟；已超额返回 0 */
function backfillNeeded(row, targetHours = 22) {
  return Math.max(0, Math.round(targetHours * 60 - row.minutes));
}

/** 今天还剩多少小时可以戴：给了“此刻”的 UTC 和时区，扣掉已过去的部分 */
function remainingWearWindow(todayUtcMs, zone) {
  const p = partsAt(zone, todayUtcMs);
  const ds = `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
  const bounds = dayBounds(ds, zone);
  const remainMin = Math.max(0, (bounds.endUtc - todayUtcMs) / MIN_MS);
  return { date: ds, remainingMinutes: Math.round(remainMin), remainingHours: Math.round((remainMin / 60) * 10) / 10 };
}

/* ---------- 换牙套日期 ---------- */

/** 按方案间隔推出第 n 副的启用日（纯日历算术，不涉及时刻） */
function trayDates(startDate, intervalDays, count) {
  if (!(intervalDays > 0)) throw new Error('intervalDays must be > 0');
  const out = [];
  for (let i = 0; i < count; i++) out.push(addDays(startDate, i * intervalDays));
  return out;
}

/** 今天是第几副（1 起）；早于启用日返回 0 */
function trayIndexOn(today, startDate, intervalDays, maxTrays = 99) {
  const diff = daysBetween(startDate, today);
  if (diff < 0) return 0;
  const idx = Math.floor(diff / intervalDays) + 1;
  return Math.min(idx, maxTrays);
}

/**
 * 实际更换日与计划日的漂移，以及从实际日重锚后的剩余日期。
 * changes: [{ trayIndex, changedOn }]，必须按 trayIndex 升序。
 */
function revisePlan({ startDate, intervalDays, changes = [], remainingTrays = 0 }) {
  // 第 N 副的计划启用日 = 起始日 + (N-1)×间隔
  const rows = changes.map((c) => {
    const expected = addDays(startDate, (c.trayIndex - 1) * intervalDays);
    return {
      trayIndex: c.trayIndex,
      expected,
      actual: c.changedOn,
      driftDays: daysBetween(expected, c.changedOn),
    };
  });
  const anchor = rows.length ? rows[rows.length - 1].actual : startDate;
  const next = remainingTrays > 0 ? trayDates(anchor, intervalDays, remainingTrays + 1).slice(1) : [];
  return { rows, anchor, next };
}

/** 依从性对完成日的影响：按最近 7 天达标率推算，低于 100% 就往后顺延 */
function projectedFinish(lastTrayDate, intervalDays, remainingTrays, adherencePct) {
  const base = addDays(lastTrayDate, intervalDays * remainingTrays);
  if (adherencePct >= 100) return { date: base, slipDays: 0 };
  const slip = Math.ceil(((100 - adherencePct) / 100) * intervalDays * Math.max(1, remainingTrays));
  return { date: addDays(base, slip), slipDays: slip };
}

module.exports = {
  MIN_MS,
  HOUR_MS,
  DAY_MS,
  parseISO,
  toISO,
  addDays,
  daysBetween,
  dayBounds,
  wornMinutes,
  dailyWorn,
  averagePct,
  streak,
  backfillNeeded,
  remainingWearWindow,
  trayDates,
  trayIndexOn,
  revisePlan,
  projectedFinish,
};
