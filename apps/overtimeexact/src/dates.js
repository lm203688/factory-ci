// 日期与时长辅助（纯函数，不碰 React），单独测：跨月、跨年、跨午夜、无薪休息
'use strict';

const pad = (n) => String(n).padStart(2, '0');

function isoDate(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function todayISO() {
  return isoDate(new Date());
}

function addDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  return isoDate(new Date(y, m - 1, d + n));
}

// 工作周起始日：0=周日 … 6=周六；返回该日期所在工作周的第一天
function startOfWeekISO(iso, weekStart) {
  const [y, m, d] = iso.split('-').map(Number);
  const diff = (new Date(y, m - 1, d).getDay() - weekStart + 7) % 7;
  return addDays(iso, -diff);
}

// 钟面时长（跨午夜 +1440），扣掉无薪休息
function hoursOf(shift) {
  const [sh, sm] = (shift.start || '00:00').split(':').map(Number);
  const [eh, em] = (shift.end || '00:00').split(':').map(Number);
  let mins = eh * 60 + em - (sh * 60 + sm);
  if (mins <= 0) mins += 1440;
  mins -= shift.unpaidMinutes || 0;
  return Math.max(0, mins) / 60;
}

function isValidDate(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

function isValidTime(hhmm) {
  if (!/^\d{2}:\d{2}$/.test(hhmm)) return false;
  const [h, m] = hhmm.split(':').map(Number);
  return h >= 0 && h < 24 && m >= 0 && m < 60;
}

module.exports = { isoDate, todayISO, addDays, startOfWeekISO, hoursOf, isValidDate, isValidTime };
