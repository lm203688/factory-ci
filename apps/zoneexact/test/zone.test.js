'use strict';

const test = require('node:test');
const assert = require('node:assert');
const Z = require('../src/zone.js');

const utc = (y, m, d, h = 0, mi = 0) => Date.UTC(y, m - 1, d, h, mi, 0, 0);

test('偏移：无 DST 时区冬夏一致', () => {
  assert.strictEqual(Z.offsetMinutes('Asia/Shanghai', utc(2026, 1, 15, 12)), 480);
  assert.strictEqual(Z.offsetMinutes('Asia/Shanghai', utc(2026, 7, 15, 12)), 480);
  assert.strictEqual(Z.offsetMinutes('Asia/Kolkata', utc(2026, 7, 15, 12)), 330);
  assert.strictEqual(Z.offsetMinutes('Asia/Kathmandu', utc(2026, 7, 15, 12)), 345);
  assert.strictEqual(Z.offsetMinutes('UTC', utc(2026, 7, 15, 12)), 0);
});

test('偏移：美东冬 -300 / 夏 -240', () => {
  assert.strictEqual(Z.offsetMinutes('America/New_York', utc(2026, 1, 15, 17)), -300);
  assert.strictEqual(Z.offsetMinutes('America/New_York', utc(2026, 7, 15, 16)), -240);
});

test('偏移：伦敦冬 0 / 夏 +60', () => {
  assert.strictEqual(Z.offsetMinutes('Europe/London', utc(2026, 1, 15, 12)), 0);
  assert.strictEqual(Z.offsetMinutes('Europe/London', utc(2026, 7, 15, 12)), 60);
});

test('偏移：悉尼南半球冬夏反转', () => {
  assert.strictEqual(Z.offsetMinutes('Australia/Sydney', utc(2026, 1, 15, 1)), 660);
  assert.strictEqual(Z.offsetMinutes('Australia/Sydney', utc(2026, 7, 15, 1)), 600);
});

test('偏移：Lord Howe 30 分钟 DST', () => {
  assert.strictEqual(Z.offsetMinutes('Australia/Lord_Howe', utc(2026, 1, 15, 1)), 660);
  assert.strictEqual(Z.offsetMinutes('Australia/Lord_Howe', utc(2026, 7, 15, 1)), 630);
});

test('墙钟→UTC：上海 09:00 = 01:00Z', () => {
  const r = Z.wallToUtc('Asia/Shanghai', { y: 2026, m: 12, d: 9, h: 9, mi: 0 });
  assert.strictEqual(r.kind, 'exact');
  assert.strictEqual(r.utc, utc(2026, 12, 9, 1));
});

test('墙钟→UTC：孟买 :30 偏移', () => {
  const r = Z.wallToUtc('Asia/Kolkata', { y: 2026, m: 12, d: 9, h: 9, mi: 0 });
  assert.strictEqual(r.utc, utc(2026, 12, 9, 3, 30));
});

test('DST 空洞：纽约 2026-03-08 02:30 不存在，顺移到 03:30', () => {
  const r = Z.wallToUtc('America/New_York', { y: 2026, m: 3, d: 8, h: 2, mi: 30 });
  assert.strictEqual(r.kind, 'gap');
  assert.strictEqual(r.utc, utc(2026, 3, 8, 7, 30));
  const local = Z.formatZone('America/New_York', r.utc);
  assert.strictEqual(local.h, 3);
  assert.strictEqual(local.mi, 30);
});

test('DST 重叠：纽约 2026-11-01 01:30 有两次，取较早那次', () => {
  const r = Z.wallToUtc('America/New_York', { y: 2026, m: 11, d: 1, h: 1, mi: 30 });
  assert.strictEqual(r.kind, 'overlap');
  assert.strictEqual(r.candidates.length, 2);
  assert.strictEqual(r.utc, utc(2026, 11, 1, 5, 30));
  assert.strictEqual(r.candidates[1], utc(2026, 11, 1, 6, 30));
});

test('formatZone 回读：上海 2026-12-09 14:16 本地', () => {
  const p = Z.formatZone('Asia/Shanghai', utc(2026, 12, 9, 6, 16));
  assert.deepStrictEqual([p.y, p.m, p.d, p.h, p.mi], [2026, 12, 9, 14, 16]);
  assert.strictEqual(p.dow, 3); // 周三
});

test('切换点：纽约 2026 两次，3 月前跳、11 月回拨', () => {
  const list = Z.dstTransitions('America/New_York', 2026);
  assert.strictEqual(list.length, 2);
  assert.strictEqual(list[0].kind, 'forward');
  assert.deepStrictEqual([list[0].fromOffset, list[0].toOffset], [-300, -240]);
  assert.strictEqual(list[0].minutes, 60);
  assert.strictEqual(list[1].kind, 'back');
  assert.deepStrictEqual([list[1].fromOffset, list[1].toOffset], [-240, -300]);
  const d0 = Z.formatZone('America/New_York', list[0].utc);
  assert.deepStrictEqual([d0.m, d0.d, d0.h], [3, 8, 3]);
  const d1 = Z.formatZone('America/New_York', list[1].utc);
  assert.deepStrictEqual([d1.m, d1.d, d1.h], [11, 1, 1]);
});

test('切换点：伦敦 2026 两次', () => {
  const list = Z.dstTransitions('Europe/London', 2026);
  assert.strictEqual(list.length, 2);
  assert.deepStrictEqual([list[0].fromOffset, list[0].toOffset], [0, 60]);
  assert.deepStrictEqual([list[1].fromOffset, list[1].toOffset], [60, 0]);
});

test('切换点：上海 2026 没有 DST', () => {
  assert.strictEqual(Z.dstTransitions('Asia/Shanghai', 2026).length, 0);
});

test('切换点：Lord Howe 每次 30 分钟', () => {
  const list = Z.dstTransitions('Australia/Lord_Howe', 2026);
  assert.strictEqual(list.length, 2);
  assert.strictEqual(list[0].minutes, 30);
  assert.strictEqual(list[1].minutes, 30);
});

test('周期会议：纽约每周一 09:00 跨 DST 后 UTC 晚一小时', () => {
  const occ = Z.weeklyOccurrences('America/New_York', {
    anchorDate: '2026-10-26', hour: 9, minute: 0, count: 3,
  });
  assert.strictEqual(occ.length, 3);
  assert.strictEqual(occ[0].utc, utc(2026, 10, 26, 13));
  assert.strictEqual(occ[1].utc, utc(2026, 11, 2, 14));
  assert.strictEqual(occ[2].utc, utc(2026, 11, 9, 14));
  // 本地时间始终 09:00
  for (const o of occ) {
    const p = Z.formatZone('America/New_York', o.utc);
    assert.strictEqual(p.h, 9);
  }
});

test('周期会议：伦敦每周一 09:00 跨 DST 后 UTC 早一小时', () => {
  const occ = Z.weeklyOccurrences('Europe/London', {
    anchorDate: '2026-10-19', hour: 9, minute: 0, count: 2,
  });
  assert.strictEqual(occ[0].utc, utc(2026, 10, 19, 8));
  assert.strictEqual(occ[1].utc, utc(2026, 10, 26, 9));
});

test('周期会议：上海全年 UTC 恒定', () => {
  const occ = Z.weeklyOccurrences('Asia/Shanghai', {
    anchorDate: '2026-12-07', hour: 9, minute: 0, count: 2,
  });
  assert.strictEqual(occ[0].utc, utc(2026, 12, 7, 1));
  assert.strictEqual(occ[1].utc, utc(2026, 12, 14, 1));
});

test('translate：同一时刻多城本地时间', () => {
  const t = utc(2026, 12, 9, 13);
  const rows = Z.translate(t, ['America/New_York', 'Europe/London', 'Asia/Kolkata']);
  assert.strictEqual(rows[0].h, 8);
  assert.strictEqual(rows[1].h, 13);
  assert.strictEqual(rows[2].h, 18);
  assert.strictEqual(rows[2].mi, 30);
});

test('重叠窗口：纽约+伦敦 9-17 得 14:00–17:00Z', () => {
  const people = [
    { zone: 'America/New_York', startHour: 9, endHour: 17 },
    { zone: 'Europe/London', startHour: 9, endHour: 17 },
  ];
  const segs = Z.overlapWindows(people, utc(2026, 12, 10, 0), utc(2026, 12, 10, 23));
  assert.strictEqual(segs.length, 1);
  assert.strictEqual(segs[0].startUtc, utc(2026, 12, 10, 14));
  assert.strictEqual(segs[0].endUtc, utc(2026, 12, 10, 17));
  assert.strictEqual(segs[0].minutes, 180);
});

test('重叠窗口：三方（纽约/伦敦/班加罗尔）只剩 11:00–12:30Z', () => {
  // 纽约 6-17 = 11:00-22:00Z；伦敦 9-17 = 09:00-17:00Z；班加罗尔 9-18 = 03:30-12:30Z
  const people = [
    { zone: 'America/New_York', startHour: 6, endHour: 17 },
    { zone: 'Europe/London', startHour: 9, endHour: 17 },
    { zone: 'Asia/Kolkata', startHour: 9, endHour: 18 },
  ];
  const segs = Z.overlapWindows(people, utc(2026, 12, 10, 0), utc(2026, 12, 10, 23));
  assert.strictEqual(segs.length, 1);
  assert.strictEqual(segs[0].startUtc, utc(2026, 12, 10, 11));
  assert.strictEqual(segs[0].endUtc, utc(2026, 12, 10, 12, 30));
  assert.strictEqual(segs[0].minutes, 90);
});

test('重叠窗口：纽约与悉尼 9-17 无交集', () => {
  const people = [
    { zone: 'America/New_York', startHour: 9, endHour: 17 },
    { zone: 'Australia/Sydney', startHour: 9, endHour: 17 },
  ];
  const segs = Z.overlapWindows(people, utc(2026, 12, 10, 0), utc(2026, 12, 11, 0));
  assert.strictEqual(segs.length, 0);
});

test('重叠窗口：纽约早班 + 伦敦午后得 12:00–14:00Z', () => {
  // 纽约 6-9 = 11:00-13:00Z（EST）；伦敦 12-15 = 12:00-15:00Z（GMT）
  const people = [
    { zone: 'America/New_York', startHour: 6, endHour: 9 },
    { zone: 'Europe/London', startHour: 12, endHour: 15 },
  ];
  const segs = Z.overlapWindows(people, utc(2026, 12, 10, 0), utc(2026, 12, 11, 0));
  assert.strictEqual(segs.length, 1);
  assert.strictEqual(segs[0].startUtc, utc(2026, 12, 10, 12));
  assert.strictEqual(segs[0].minutes, 120);
});

test('缩写歧义：CST 至少 3 个候选', () => {
  const list = Z.resolveAbbreviation('CST');
  assert.ok(list.length >= 3);
  assert.ok(list.some((x) => x.zone === 'Asia/Shanghai'));
  assert.ok(list.some((x) => x.zone === 'America/Chicago'));
});

test('缩写消歧：CST + US 只剩芝加哥', () => {
  const list = Z.resolveAbbreviation('cst', 'us');
  assert.strictEqual(list.length, 1);
  assert.strictEqual(list[0].zone, 'America/Chicago');
});

test('缩写歧义：IST 三个候选', () => {
  assert.strictEqual(Z.resolveAbbreviation('IST').length, 3);
});

test('缩写未知返回空而不是猜', () => {
  assert.deepStrictEqual(Z.resolveAbbreviation('XYZ'), []);
});

test('label：带偏移的分享文案', () => {
  assert.strictEqual(Z.label('Asia/Shanghai', utc(2026, 12, 9, 1)), '2026-12-09 09:00 (UTC+08:00)');
  assert.strictEqual(Z.label('Asia/Kolkata', utc(2026, 12, 9, 3, 30)), '2026-12-09 09:00 (UTC+05:30)');
});

test('非法时区必须抛错，不静默回落', () => {
  assert.throws(() => Z.formatZone('Asia/Not_A_City', utc(2026, 12, 9, 0)));
});

test('weekdayOf：本地日期星期', () => {
  assert.strictEqual(Z.weekdayOf('2026-12-14'), 1);
  assert.strictEqual(Z.weekdayOf('2026-12-09'), 3);
});

test('跨年周期会议：12-28 → 1-04 不跳周', () => {
  const occ = Z.weeklyOccurrences('Asia/Shanghai', {
    anchorDate: '2026-12-28', hour: 9, minute: 0, count: 2,
  });
  const p1 = Z.formatZone('Asia/Shanghai', occ[1].utc);
  assert.deepStrictEqual([p1.y, p1.m, p1.d], [2027, 1, 4]);
});
