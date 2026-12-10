'use strict';

/**
 * ZoneExact 时区/DST 内核 v1
 * 纯函数、零依赖（只用 ICU 的 Intl），可 node --test 直接跑。
 * 覆盖：偏移查询、墙钟↔UTC 双向换算（含 DST 空洞/重叠）、DST 切换点探测、
 *       周期会议跨 DST 复现、多参会者工作时段重叠窗口、时区缩写歧义消解。
 * 规则出处：IANA tzdata（随 ICU 版本），本文件只做算术，不做解释。
 */

const MIN_MS = 60000;
const HOUR_MS = 3600000;
const DAY_MS = 86400000;

const fmtCache = new Map();

function dtf(zone) {
  if (fmtCache.has(zone)) return fmtCache.get(zone);
  // 先校验时区名，非法名直接抛（避免静默回落到 UTC）
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
  });
  fmtCache.set(zone, f);
  return f;
}

/** UTC 毫秒 → 该时区的本地墙钟分量 */
function formatZone(zone, utcMs) {
  const f = dtf(zone);
  const parts = f.formatToParts(new Date(utcMs));
  const pick = {};
  for (const p of parts) if (p.type !== 'literal') pick[p.type] = p.value;
  const dowMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    y: Number(pick.year),
    m: Number(pick.month),
    d: Number(pick.day),
    h: Number(pick.hour),
    mi: Number(pick.minute),
    s: Number(pick.second),
    dow: dowMap[pick.weekday],
  };
}

/** 该时刻该时区相对 UTC 的偏移，东为正，单位分钟 */
function offsetMinutes(zone, utcMs) {
  const p = formatZone(zone, utcMs);
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s);
  const base = Math.floor(utcMs / 1000) * 1000;
  return Math.round((asUtc - base) / MIN_MS);
}

function naiveMs(y, m, d, h, mi) {
  return Date.UTC(y, m - 1, d, h || 0, mi || 0, 0, 0);
}

/**
 * 墙钟 → UTC。DST 空洞（春季跳表）按“向前平移跳过的时长”处理；
 * 重叠（秋季回拨）返回两个候选，取较早那个（第一次出现的那次）。
 */
function wallToUtc(zone, wall) {
  dtf(zone);
  const { y, m, d, h = 0, mi = 0 } = wall;
  const naive = naiveMs(y, m, d, h, mi);
  const offsets = new Set();
  for (const delta of [-2 * DAY_MS, 0, 2 * DAY_MS]) {
    offsets.add(offsetMinutes(zone, naive + delta));
  }
  const candidates = [];
  for (const off of offsets) {
    const cand = naive - off * MIN_MS;
    if (offsetMinutes(zone, cand) === off) candidates.push(cand);
  }
  const uniq = [...new Set(candidates)].sort((a, b) => a - b);
  if (uniq.length === 1) return { utc: uniq[0], kind: 'exact', candidates: uniq };
  if (uniq.length > 1) return { utc: uniq[0], kind: 'overlap', candidates: uniq };
  // 空洞：取跳表前的偏移，把墙钟顺移到跳表后的有效时刻
  const before = offsetMinutes(zone, naive - 6 * HOUR_MS);
  return { utc: naive - before * MIN_MS, kind: 'gap', candidates: [] };
}

/** 某年（按该时区的日历年）的 DST 切换点，按时间升序 */
function dstTransitions(zone, year) {
  dtf(zone);
  const start = naiveMs(year, 1, 1, 0, 0) - 14 * HOUR_MS;
  const end = naiveMs(year + 1, 1, 1, 0, 0) + 14 * HOUR_MS;
  const out = [];
  let prevT = start;
  let prevOff = offsetMinutes(zone, start);
  for (let t = start + 6 * HOUR_MS; t <= end; t += 6 * HOUR_MS) {
    const off = offsetMinutes(zone, t);
    if (off !== prevOff) {
      // 6 小时窗口内二分到分钟
      let lo = prevT;
      let hi = t;
      while (hi - lo > MIN_MS) {
        const mid = lo + Math.floor((hi - lo) / (2 * MIN_MS)) * MIN_MS;
        if (mid <= lo) break;
        if (offsetMinutes(zone, mid) === prevOff) lo = mid;
        else hi = mid;
      }
      const delta = off - prevOff;
      out.push({
        utc: hi,
        kind: delta > 0 ? 'forward' : 'back',
        fromOffset: prevOff,
        toOffset: off,
        minutes: Math.abs(delta),
      });
      prevOff = off;
      prevT = t;
    } else {
      prevT = t;
    }
  }
  return out;
}

/** 本地日期（yyyy-mm-dd）星期几，0=周日 */
function weekdayOf(dateStr) {
  const p = String(dateStr).split('-').map(Number);
  return new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay();
}

/**
 * 周期会议：从 anchorDate（该时区本地日期）起的每周同一墙钟时间。
 * 返回 count 次发生的 UTC 毫秒；跨 DST 时 UTC 会自平移，本地墙钟保持不变。
 */
function weeklyOccurrences(zone, { anchorDate, hour, minute = 0, count }) {
  const p = String(anchorDate).split('-').map(Number);
  const out = [];
  for (let i = 0; i < count; i++) {
    const dt = new Date(Date.UTC(p[0], p[1] - 1, p[2] + 7 * i));
    const wall = {
      y: dt.getUTCFullYear(),
      m: dt.getUTCMonth() + 1,
      d: dt.getUTCDate(),
      h: hour,
      mi: minute,
    };
    const r = wallToUtc(zone, wall);
    out.push({ index: i, utc: r.utc, kind: r.kind });
  }
  return out;
}

/** 把某个 UTC 时刻按各参会者时区列出来 */
function translate(utcMs, zones) {
  return zones.map((zone) => {
    const p = formatZone(zone, utcMs);
    return { zone, ...p, offset: offsetMinutes(zone, utcMs) };
  });
}

/**
 * 多参会者工作时段重叠窗口。
 * people: [{ zone, startHour, endHour }]，本地整点，允许小数（如 8.5）。
 * 在 [fromUtc, toUtc] 内以 15 分钟步长扫描，返回连续重叠区间（分钟）。
 */
function overlapWindows(people, fromUtc, toUtc) {
  const step = 15 * MIN_MS;
  const segs = [];
  let cur = null;
  for (let t = fromUtc; t <= toUtc; t += step) {
    const ok = people.every((p) => {
      const lt = formatZone(p.zone, t);
      const mins = lt.h * 60 + lt.mi;
      return mins >= p.startHour * 60 && mins < p.endHour * 60;
    });
    if (ok) {
      if (!cur) cur = { startUtc: t, endUtc: t + step };
      else cur.endUtc = t + step;
    } else if (cur) {
      segs.push(cur);
      cur = null;
    }
  }
  if (cur) segs.push(cur);
  return segs.map((s) => ({ ...s, minutes: Math.round((s.endUtc - s.startUtc) / MIN_MS) }));
}

const ABBREVIATIONS = {
  CST: [
    { zone: 'Asia/Shanghai', country: 'CN', note: 'China Standard Time' },
    { zone: 'America/Chicago', country: 'US', note: 'Central Standard Time' },
    { zone: 'Asia/Taipei', country: 'TW', note: 'Taipei' },
    { zone: 'America/Regina', country: 'CA', note: 'Saskatchewan' },
  ],
  IST: [
    { zone: 'Asia/Kolkata', country: 'IN', note: 'India Standard Time' },
    { zone: 'Asia/Jerusalem', country: 'IL', note: 'Israel Standard Time' },
    { zone: 'Europe/Dublin', country: 'IE', note: 'Irish Standard Time' },
  ],
  BST: [
    { zone: 'Europe/London', country: 'GB', note: 'British Summer Time' },
    { zone: 'Asia/Dhaka', country: 'BD', note: 'Bangladesh Standard Time' },
  ],
  AST: [
    { zone: 'Asia/Riyadh', country: 'SA', note: 'Arabia Standard Time' },
    { zone: 'America/Halifax', country: 'CA', note: 'Atlantic Standard Time' },
  ],
  GST: [
    { zone: 'Asia/Dubai', country: 'AE', note: 'Gulf Standard Time' },
    { zone: 'Asia/Muscat', country: 'OM', note: 'Gulf Standard Time' },
  ],
  PST: [
    { zone: 'America/Los_Angeles', country: 'US', note: 'Pacific Standard Time' },
    { zone: 'Asia/Manila', country: 'PH', note: 'Philippine Standard Time' },
  ],
};

/** 缩写 → 候选时区；给了国家码就收窄 */
function resolveAbbreviation(abbr, country) {
  const key = String(abbr || '').trim().toUpperCase();
  const list = ABBREVIATIONS[key] || [];
  return country ? list.filter((x) => x.country === String(country).toUpperCase()) : list;
}

/** 24h 墙钟 → "yyyy-mm-dd hh:mm (UTC±hh:mm)" 分享文案片段 */
function label(zone, utcMs) {
  const p = formatZone(zone, utcMs);
  const off = offsetMinutes(zone, utcMs);
  const sign = off >= 0 ? '+' : '-';
  const a = Math.abs(off);
  const offStr = `UTC${sign}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`;
  const pad = (n) => String(n).padStart(2, '0');
  return `${p.y}-${pad(p.m)}-${pad(p.d)} ${pad(p.h)}:${pad(p.mi)} (${offStr})`;
}

module.exports = {
  MIN_MS,
  HOUR_MS,
  DAY_MS,
  formatZone,
  offsetMinutes,
  wallToUtc,
  dstTransitions,
  weekdayOf,
  weeklyOccurrences,
  translate,
  overlapWindows,
  resolveAbbreviation,
  label,
};
