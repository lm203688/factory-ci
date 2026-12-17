'use strict';

const test = require('node:test');
const assert = require('node:assert');
const B = require('../src/bendsheet.js');

const close = (actual, expected, tol) => {
  const t = tol === undefined ? 1e-6 : tol;
  assert.ok(Math.abs(actual - expected) <= t, `expected ${expected}, got ${actual}`);
};

// ---------- csc 乘数（精确值） ----------
test('乘数：10° = csc10 = 5.758770', () => close(B.multiplier(10), 5.758770));
test('乘数：22.5° = 2.613126', () => close(B.multiplier(22.5), 2.613126));
test('乘数：30° = 2.000000（30° 是唯一整数乘数）', () => close(B.multiplier(30), 2.0));
test('乘数：45° = 1.414214', () => close(B.multiplier(45), 1.414214));
test('乘数：60° = 1.154701', () => close(B.multiplier(60), 1.154701));

test('卡片乘数：10° → 6.0，卡片与精确差 0.24', () => {
  assert.strictEqual(B.cardMultiplier(10), 6.0);
  close(B.multiplier(10) - B.cardMultiplier(10), 5.758770 - 6.0, 1e-5);
});
test('卡片乘数：非卡片角度（如 15°）返回 null', () => {
  assert.strictEqual(B.cardMultiplier(15), null);
});

// ---------- 偏移 ----------
test('偏移：1.5" / 10° → 两弯间距 8.638156，收缩 0.131233', () => {
  const r = B.offset({ depth: 1.5, angle: 10 });
  close(r.betweenMarks, 8.638156);
  close(r.shrink, 0.131233);
});
test('偏移：1.5" / 10° 的卡片值 9"，精确比卡片短 0.3618（现场争执点）', () => {
  const r = B.offset({ depth: 1.5, angle: 10 });
  assert.strictEqual(r.cardBetweenMarks, 9);
  close(r.deltaBetween, 8.638156 - 9, 1e-6);
  assert.strictEqual(r.shrink >= 0, true);
});
test('偏移：1.5" / 30° → 间距 3.000000，收缩 0.401924', () => {
  const r = B.offset({ depth: 1.5, angle: 30 });
  close(r.betweenMarks, 3.0);
  close(r.shrink, 0.401924);
  assert.strictEqual(r.cardBetweenMarks, 3.0);
  close(r.deltaShrink, 0.401924 - 0.375);
});
test('偏移：4.5" / 30° → 间距 9"，收缩 1.205771（卡片 1.125）', () => {
  const r = B.offset({ depth: 4.5, angle: 30 });
  close(r.betweenMarks, 9.0);
  close(r.shrink, 1.205771);
  assert.strictEqual(r.cardShrink, 1.125);
});
test('偏移：2" / 45° → 间距 2.828427，收缩 0.828427', () => {
  const r = B.offset({ depth: 2, angle: 45 });
  close(r.betweenMarks, 2.828427);
  close(r.shrink, 0.828427);
  assert.strictEqual(r.cardBetweenMarks, 2.8);
});
test('偏移：3" / 22.5° → 间距 7.839378，收缩 0.596737', () => {
  const r = B.offset({ depth: 3, angle: 22.5 });
  close(r.betweenMarks, 7.839378);
  close(r.shrink, 0.596737);
});
test('偏移：1" / 60° → 间距 1.154701，收缩 0.577350', () => {
  const r = B.offset({ depth: 1, angle: 60 });
  close(r.betweenMarks, 1.154701);
  close(r.shrink, 0.577350);
});
test('偏移：接受字符串输入（"1.5" / "30"）', () => {
  const r = B.offset({ depth: '1.5', angle: '30' });
  close(r.betweenMarks, 3.0);
});

test('偏移：深度 0 抛错', () => assert.throws(() => B.offset({ depth: 0, angle: 30 }), /depth must be > 0/));
test('偏移：角度 0 抛错', () => assert.throws(() => B.offset({ depth: 1, angle: 0 }), /between 0 and 90/));
test('偏移：角度 90 抛错', () => assert.throws(() => B.offset({ depth: 1, angle: 90 }), /between 0 and 90/));
test('偏移：非数字抛错', () => assert.throws(() => B.offset({ depth: 'abc', angle: 30 }), /must be a number/));
test('偏移：负深度抛错', () => assert.throws(() => B.offset({ depth: -2, angle: 30 }), /depth must be > 0/));

// ---------- 偏移记号 ----------
test('偏移记号：起点 24" + 1.5"/10° → 第二道记号 32.638156', () => {
  const r = B.offsetMarks({ depth: 1.5, angle: 10, start: 24 });
  close(r.mark1, 24);
  close(r.mark2, 24 + 8.638156);
  close(r.runAfterSecondBend, 24 + 8.638156 - 0.131233);
});
test('偏移记号：起点为负抛错', () => assert.throws(() => B.offsetMarks({ depth: 1, angle: 30, start: -1 }), /start must be >= 0/));

// ---------- 三点鞍 ----------
test('三点鞍：高 3"，外边 22.5°（中心 45°）→ 间距 7.839378，收缩 1.193474', () => {
  const r = B.saddle3({ height: 3 });
  assert.strictEqual(r.outerAngle, 22.5);
  assert.strictEqual(r.centerAngle, 45);
  close(r.betweenMarks, 7.839378);
  close(r.totalBetweenOuterMarks, 15.678756);
  close(r.shrink, 1.193474);
});
test('三点鞍：卡片对照 2.5h = 7.5"，精确比卡片长 0.3394', () => {
  const r = B.saddle3({ height: 3, outerAngle: 22.5 });
  assert.strictEqual(r.cardBetweenMarks, 7.5);
  close(r.deltaBetween, 7.839378 - 7.5, 1e-6);
});
test('三点鞍：高 4"，外边 30° → 间距 8"，收缩 2.143594', () => {
  const r = B.saddle3({ height: 4, outerAngle: 30 });
  assert.strictEqual(r.centerAngle, 60);
  close(r.betweenMarks, 8.0);
  close(r.shrink, 2.143594);
});
test('三点鞍：高 2"，外边 11.25° → 间距 10.251662', () => close(B.saddle3({ height: 2, outerAngle: 11.25 }).betweenMarks, 10.251662));
test('三点鞍：外边 45°（中心 90°）抛错', () => assert.throws(() => B.saddle3({ height: 3, outerAngle: 45 }), /under 45/));
test('三点鞍：高度 0 抛错', () => assert.throws(() => B.saddle3({ height: 0 }), /height must be > 0/));
test('三点鞍记号：起点 12"、高 3" → 12 / 19.839378 / 27.678756', () => {
  const r = B.saddle3Marks({ height: 3, start: 12 });
  close(r.mark1, 12);
  close(r.mark2, 19.839378);
  close(r.mark3, 27.678756);
});

// ---------- 分段弯 ----------
test('分段弯：90° / R4 / 8 刀 → 弧长 6.283185、每刀 11.25°、间距 0.785398、弦长 0.784137', () => {
  const r = B.segmentBend({ totalAngle: 90, radius: 4, shots: 8 });
  close(r.developedLength, 6.283185);
  close(r.perShotAngle, 11.25);
  close(r.spacingAlongPipe, 0.785398);
  close(r.chordBetweenMarks, 0.784137);
});
test('分段弯：90° / R32 / 12 刀 → 弧长 50.265482、间距 4.188790、弦长 4.185800', () => {
  const r = B.segmentBend({ totalAngle: 90, radius: 32, shots: 12 });
  close(r.developedLength, 50.265482);
  close(r.spacingAlongPipe, 4.188790);
  close(r.chordBetweenMarks, 4.185800);
});
test('分段弯：60° / R6 / 4 刀 → 弧长 6.283185、每刀 15°、弦长 1.566314', () => {
  const r = B.segmentBend({ totalAngle: 60, radius: 6, shots: 4 });
  close(r.developedLength, 6.283185);
  assert.strictEqual(r.perShotAngle, 15);
  close(r.chordBetweenMarks, 1.566314);
});
test('分段弯：刀数必须为 ≥2 的整数', () => {
  assert.throws(() => B.segmentBend({ totalAngle: 90, radius: 4, shots: 1 }), /integer >= 2/);
  assert.throws(() => B.segmentBend({ totalAngle: 90, radius: 4, shots: 2.5 }), /integer >= 2/);
});
test('分段弯：半径 0 抛错', () => assert.throws(() => B.segmentBend({ totalAngle: 90, radius: 0, shots: 4 }), /radius must be > 0/));

// ---------- 90° 起步 ----------
test('90° 起步：stub 12"、take-up 5" → 记号 7"', () => {
  const r = B.stub90({ stub: 12, takeUp: 5 });
  assert.strictEqual(r.mark, 7);
});
test('90° 起步：stub 小于 take-up 抛错', () => assert.throws(() => B.stub90({ stub: 5, takeUp: 5 }), /stub must be larger than takeUp/));
test('90° 起步：take-up 0 抛错', () => assert.throws(() => B.stub90({ stub: 12, takeUp: 0 }), /takeUp must be > 0/));
test('take-up 提示：1/2" → 5、3/4" → 6、1" → 8、未知管径 null', () => {
  assert.strictEqual(B.takeUpHint(0.5), 5);
  assert.strictEqual(B.takeUpHint(0.75), 6);
  assert.strictEqual(B.takeUpHint(1), 8);
  assert.strictEqual(B.takeUpHint(2), null);
});

// ---------- 英寸格式化 / 解析 ----------
test('格式化：8.625 → 8 5/8"', () => assert.strictEqual(B.formatInches(8.625), '8 5/8"'));
test('格式化：8.638156 四舍五入到 1/16 → 8 5/8"', () => assert.strictEqual(B.formatInches(8.638156), '8 5/8"'));
test('格式化：0.0625 → 1/16"', () => assert.strictEqual(B.formatInches(0.0625), '1/16"'));
test('格式化：12.75 → 1\'-0 3/4"', () => assert.strictEqual(B.formatInches(12.75), "1'-0 3/4\""));
test('格式化：-3.5 → -3 1/2"', () => assert.strictEqual(B.formatInches(-3.5), '-3 1/2"'));
test('格式化：0 → 0"', () => assert.strictEqual('' + B.formatInches(0), '0"'));
test('解析：8 5/8 / 8-5/8 / 8.625 都是 8.625', () => {
  assert.strictEqual(B.parseInches('8 5/8'), 8.625);
  assert.strictEqual(B.parseInches('8-5/8'), 8.625);
  assert.strictEqual(B.parseInches('8.625'), 8.625);
});
test('解析：1\'2 3/4" → 14.75；3/4 → 0.75', () => {
  close(B.parseInches("1'2 3/4\""), 14.75);
  close(B.parseInches('3/4'), 0.75);
});
test('解析：无法识别的文本抛错', () => assert.throws(() => B.parseInches('abc'), /cannot parse/));

// ---------- 跨障碍 ----------
test('跨障碍：高 4.5"、30°、前 6" 后 10" → 总占用 25"，水平跨距 7.794229', () => {
  const r = B.obstacleSpan({ height: 4.5, angle: 30, lead: 6, trail: 10 });
  close(r.betweenMarks, 9.0);
  close(r.horizontalSpan, 9.0 * Math.cos(Math.PI / 6));
  close(r.spanWith, 25);
});
