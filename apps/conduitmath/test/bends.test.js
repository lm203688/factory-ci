import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  multiplierRow,
  multiplierTable,
  offsetCard,
  saddleCard,
  formatInches,
  parseInches,
  takeUpHint,
  CARD,
  MARKER_GUIDE,
} from '../src/bends.js';

const close = (actual, expected, tol = 1e-6) =>
  assert.ok(Math.abs(actual - expected) <= tol, `expected ${expected}, got ${actual}`);

// Exact csc multipliers, the numbers a card rounds off.
test('multiplier 10 deg = 5.758770', () => close(multiplierRow(10).exact, 5.75877));
test('multiplier 22.5 deg = 2.613126', () => close(multiplierRow(22.5).exact, 2.613126));
test('multiplier 30 deg = 2.0 exactly', () => close(multiplierRow(30).exact, 2.0));
test('multiplier 45 deg = 1.414214', () => close(multiplierRow(45).exact, 1.414214));
test('multiplier 60 deg = 1.154701', () => close(multiplierRow(60).exact, 1.154701));

test('card delta at 10 deg is 0.24123 (the "my card says 9 in" gap)', () => {
  const row = multiplierRow(10);
  assert.equal(row.card, 6.0);
  close(row.delta, 5.75877 - 6.0, 1e-5);
});

test('card multiplier only exists for preset angles', () => {
  assert.equal(multiplierRow(15).card, null);
  assert.equal(multiplierRow(15).delta, null);
});

test('multiplierTable is ordered and covers the five card angles', () => {
  const t = multiplierTable();
  assert.deepEqual(
    t.map((r) => r.angle),
    [10, 22.5, 30, 45, 60],
  );
  assert.equal(t.length, Object.keys(CARD).length);
});

// Offset: two bends, exact vs card.
test('offset 2 in rise at 30 deg: between = 4 in, shrink = 0.535898', () => {
  const o = offsetCard({ depth: 2, angle: 30 });
  close(o.between, 4.0);
  close(o.shrink, 2 * Math.tan(15 * (Math.PI / 180)));
  close(o.travel, o.between - o.shrink);
});

test('offset 2 in rise at 10 deg: exact 11.5175 vs card 12.0', () => {
  const o = offsetCard({ depth: 2, angle: 10 });
  close(o.between, 2 / Math.sin(10 * (Math.PI / 180)));
  assert.equal(o.cardBetween, 12.0);
  close(o.deltaBetween, o.between - 12.0, 1e-5);
  assert.equal(o.cardShrink, 0.125);
  assert.equal(o.cardShrinkLabel, '1/16" per in');
});

test('offset rejects non-positive depth and 90 deg', () => {
  assert.throws(() => offsetCard({ depth: 0, angle: 30 }));
  assert.throws(() => offsetCard({ depth: 2, angle: 90 }));
});

// Saddle: exact vs the 45/22.5 card model.
test('saddle 6 in height at 22.5 outer: spacing 15.678, card 15.0', () => {
  const s = saddleCard({ height: 6 });
  close(s.between, 6 / Math.sin(22.5 * (Math.PI / 180)));
  assert.equal(s.centerAngle, 45);
  assert.equal(s.cardBetween, 15);
  close(s.totalSpan, s.between * 2);
});

test('saddle rejects outer angle >= 45', () => {
  assert.throws(() => saddleCard({ height: 6, outerAngle: 45 }));
});

// Fractions in, fractions out.
test('formatInches: 8.625 -> 8 5/8 in, 12.75 -> feet notation', () => {
  assert.equal(formatInches(8.625), '8 5/8"');
  assert.equal(formatInches(12.75), `1'-0 3/4"`);
  assert.equal(formatInches(0.1875), '3/16"');
  assert.equal(formatInches(-2.25), '-2 1/4"');
});

test('parseInches reads every writing a tape uses', () => {
  close(parseInches('8 5/8'), 8.625);
  close(parseInches('8-5/8'), 8.625);
  close(parseInches('8.625'), 8.625);
  close(parseInches(`1'2 3/4`), 14.75);
  close(parseInches('3/4'), 0.75);
  close(parseInches(8.625), 8.625);
  assert.throws(() => parseInches('two feet'));
});

test('parse then format round-trips a 16ths grid', () => {
  for (let i = 1; i <= 40; i += 1) {
    const v = i / 16;
    const text = formatInches(v);
    close(parseInches(text), v, 1e-9);
  }
});

test('take-up hints match the common hand benders, and stay a hint', () => {
  assert.equal(takeUpHint(0.5), 5);
  assert.equal(takeUpHint(0.75), 6);
  assert.equal(takeUpHint(1), 8);
  assert.equal(takeUpHint(1.25), 11);
  assert.equal(takeUpHint(2), null);
});

test('marker guide covers the three bend types used in the app', () => {
  assert.deepEqual(
    MARKER_GUIDE.map((g) => g.key),
    ['offset', 'saddle', 'stub'],
  );
  for (const g of MARKER_GUIDE) assert.ok(g.lines.length >= 1);
});
