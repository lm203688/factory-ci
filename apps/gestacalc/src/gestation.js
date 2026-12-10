// 预产期 / 孕周确定性内核：多 dating 方法 + ACOG 分界，纯函数、无网络、无账号
// 日历一律按 UTC 日序计算，避开夏令时与本地时区导致的“差一天”
'use strict';

const MS = 86400000;

function parseISO(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!m) throw new Error(`日期格式须为 YYYY-MM-DD：${iso}`);
  const y = +m[1];
  const mo = +m[2];
  const d = +m[3];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
    throw new Error(`不存在的日期：${iso}`);
  }
  return dt;
}

function toISO(dt) {
  const p = (n) => String(n).padStart(2, '0');
  return `${dt.getUTCFullYear()}-${p(dt.getUTCMonth() + 1)}-${p(dt.getUTCDate())}`;
}

function addDaysISO(iso, n) {
  return toISO(new Date(parseISO(iso).getTime() + n * MS));
}

function diffDays(fromISO, toISOValue) {
  return Math.round((parseISO(toISOValue).getTime() - parseISO(fromISO).getTime()) / MS);
}

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

// ---------- 1. 预产期（四种 dating 方法） ----------

// Naegele：LMP + 280 天；周期不是 28 天时按 280 −(周期−28) 校正
function dueFromLMP(lmp, cycleLength = 28) {
  const cycle = Number(cycleLength) || 28;
  if (cycle < 20 || cycle > 45) throw new Error('周期长度须在 20–45 天之间');
  const adjust = 280 - (cycle - 28);
  const edd = addDaysISO(lmp, adjust);
  return {
    method: 'lmp',
    edd,
    conceptionDate: addDaysISO(edd, -266),
    basisDays: adjust,
    corrected: cycle !== 28,
    note: cycle === 28 ? 'Naegele（LMP + 280）' : `周期 ${cycle} 天：LMP + ${adjust}`,
  };
}

// 已知受孕日：EDD = 受孕 + 266
function dueFromConception(conceptionDate) {
  const edd = addDaysISO(conceptionDate, 266);
  return { method: 'conception', edd, conceptionDate, basisDays: 266, note: '受孕日 + 266' };
}

// IVF 移植日：day3 胚胎 +263，day5 囊胚 +261（已含体外培养天数，不再按 LMP 推）
function dueFromIVF(transferDate, embryoDay = 5) {
  const day = Number(embryoDay);
  if (day !== 3 && day !== 5) throw new Error('胚胎天数只支持 day3 或 day5');
  const offset = 266 - day;
  const edd = addDaysISO(transferDate, offset);
  return {
    method: 'ivf',
    edd,
    conceptionDate: addDaysISO(transferDate, -day),
    basisDays: offset,
    embryoDay: day,
    note: `IVF day${day} 移植 + ${offset}`,
  };
}

// 超声：按扫描日已知孕周，或按头臀长（CRL）反推孕周
function crlToGaDays(crlMm) {
  const crl = Number(crlMm);
  if (!(crl > 0 && crl <= 84)) throw new Error('CRL 只在 1–84 mm 区间可用');
  // Hadlock 1984：GA(days) = 8.052 × √CRL + 23.73
  return Math.round(8.052 * Math.sqrt(crl) + 23.73);
}

function dueFromScan(scanDate, gaDays) {
  const days = Number(gaDays);
  if (!(days >= 0 && days <= 280)) throw new Error('扫描时孕周须在 0–280 天之间');
  const edd = addDaysISO(scanDate, 280 - days);
  return {
    method: 'ultrasound',
    edd,
    conceptionDate: addDaysISO(edd, -266),
    basisDays: 280 - days,
    gaAtScanDays: days,
    note: `扫描日孕龄 ${Math.floor(days / 7)}w${days % 7}d → EDD`,
  };
}

function dueFromScanCRL(scanDate, crlMm) {
  const gaDays = crlToGaDays(crlMm);
  return { ...dueFromScan(scanDate, gaDays), crlMm: Number(crlMm), gaAtScanDays: gaDays };
}

// ---------- 2. 当前孕周与分界 ----------

const BOUNDS = {
  viabilityDays: 168, // 24w0d
  trimester2: 98, // 14w0d
  trimester3: 196, // 28w0d
  earlyTerm: 259, // 37w0d
  fullTerm: 273, // 39w0d
  lateTerm: 287, // 41w0d（ACOG late-term 起点）
  postTerm: 294, // 42w0d
  eddDays: 280,
};

function trimesterOf(gaDays) {
  if (gaDays < 0) return 'pre-conception';
  if (gaDays < BOUNDS.trimester2) return 1;
  if (gaDays < BOUNDS.trimester3) return 2;
  if (gaDays <= BOUNDS.eddDays + 14) return 3;
  return 3;
}

function termCategory(gaDays) {
  if (gaDays < BOUNDS.viabilityDays) return 'previable';
  if (gaDays < BOUNDS.earlyTerm) return 'preterm';
  if (gaDays < BOUNDS.fullTerm) return 'early-term';
  if (gaDays < BOUNDS.lateTerm) return 'full-term';
  if (gaDays < BOUNDS.postTerm) return 'late-term';
  return 'post-term';
}

function gaAt(edd, onDate) {
  const days = 280 - diffDays(onDate, edd);
  const weeks = Math.floor(days / 7);
  const rem = ((days % 7) + 7) % 7;
  return {
    days,
    weeks: days < 0 ? -1 : weeks,
    text: days < 0 ? `−${Math.abs(days)}d to LMP` : `${Math.floor(days / 7)}w${rem}d`,
    trimester: trimesterOf(days),
    term: termCategory(days),
    daysToEdd: diffDays(onDate, edd),
  };
}

// ---------- 3. 关键时间轴 ----------

function timeline(edd) {
  // at(d)：孕龄第 d 天（自 LMP 起算）对应的日历日
  const at = (d) => addDaysISO(edd, d - 280);
  return {
    edd,
    conception: addDaysISO(edd, -266),
    trimester2: at(BOUNDS.trimester2),
    trimester3: at(BOUNDS.trimester3),
    viability: at(BOUNDS.viabilityDays),
    earlyTerm: at(BOUNDS.earlyTerm),
    fullTerm: at(BOUNDS.fullTerm),
    lateTerm: at(BOUNDS.lateTerm),
    postTerm: at(BOUNDS.postTerm),
  };
}

// ---------- 4. 反向窗口（备孕用） ----------

function reverseWindows(edd) {
  const conception = addDaysISO(edd, -266);
  return {
    conception,
    fertileStart: addDaysISO(conception, -5),
    fertileEnd: addDaysISO(conception, 1),
    implantation: addDaysISO(conception, 9),
  };
}

// ---------- 5. 一致性检查（多个 dating 结果冲突时给风险提示） ----------

function compareDating(a, b) {
  const gap = Math.abs(diffDays(a.edd, b.edd));
  let flag = 'consistent';
  if (gap > 7) flag = 'conflict';
  else if (gap > 3) flag = 'review';
  return { gapDays: gap, flag, advice: gap > 7 ? '两种方法相差 >7 天：以早期超声为准（ACOG）' : gap > 3 ? '相差 4–7 天：建议与医生确认采用哪一种' : '可直接采用较早的超声结果' };
}

module.exports = {
  BOUNDS,
  parseISO,
  addDaysISO,
  diffDays,
  dueFromLMP,
  dueFromConception,
  dueFromIVF,
  dueFromScan,
  dueFromScanCRL,
  crlToGaDays,
  gaAt,
  trimesterOf,
  termCategory,
  timeline,
  reverseWindows,
  compareDating,
  clamp,
};
