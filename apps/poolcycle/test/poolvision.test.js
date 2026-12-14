'use strict';
const test = require('node:test');
const assert = require('node:assert');

let parseReadings;

test.before(async () => {
  ({ parseReadings } = await import('../src/poolvision.js'));
});

test('labelled photometer screen is parsed by label, not by range', async () => {
  const r = parseReadings([
    'pH 7.6',
    'FC 2.4 ppm',
    'CC 0.1 ppm',
    'CYA 45 ppm',
    'TA 90',
  ]);
  assert.equal(r.ph, 7.6);
  assert.equal(r.fc, 2.4);
  assert.equal(r.cc, 0.1);
  assert.equal(r.cya, 45);
  assert.equal(r.ta, 90);
  assert.equal(r.usedFallback, false);
});

test('lowercase and spaced labels still parse', async () => {
  const r = parseReadings(['ph:7.2', 'free chlorine 3.0', 'stabiliser 60']);
  assert.equal(r.ph, 7.2);
  assert.equal(r.fc, 3.0);
  assert.equal(r.cya, 60);
});

test('CYA above 100 is read as three digits', async () => {
  const r = parseReadings(['CYA 120', 'FC 5.5']);
  assert.equal(r.cya, 120);
  assert.equal(r.fc, 5.5);
});

test('unlabelled numbers fall back to the pool ranges', async () => {
  const r = parseReadings(['7.8', '3.5', '55']);
  assert.equal(r.usedFallback, true);
  assert.equal(r.ph, 7.8);
  assert.equal(r.fc, 3.5);
  assert.equal(r.cya, 55);
});

test('no numbers yields ok false instead of throwing', async () => {
  const r = parseReadings(['NO SIGNAL', '']);
  assert.equal(r.ok, false);
  assert.equal(r.ph, null);
  assert.equal(r.fc, null);
  assert.equal(r.cya, null);
});

test('object lines with a text field are accepted', async () => {
  const r = parseReadings([{ text: 'pH 8.0', confidence: 0.9 }, { text: 'FC 1.2', confidence: 0.8 }]);
  assert.equal(r.fc, 1.2);
  assert.equal(r.ph, 8.0);
});

test('a decimal in the pH range does not also become free chlorine', async () => {
  const r = parseReadings(['7.4']);
  assert.equal(r.ph, 7.4);
  assert.equal(r.fc, null);
});
