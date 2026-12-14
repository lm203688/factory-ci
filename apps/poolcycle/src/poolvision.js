// Turns raw OCR text lines from a photometer / test-kit screen into the three readings
// PoolCycle actually uses. Pure JS, so it is unit-testable without the native module.

const LABELS = {
  ph: [/p\s*h[^\d]{0,12}(\d{1,2}(?:[.,]\d)?)/i, /acid(?:ity)?[^\d]{0,12}(\d{1,2}(?:[.,]\d)?)/i],
  fc: [
    /(?:free\s*(?:chlorine|cl)|f\.?c\.?)[^\d]{0,12}(\d{1,2}(?:[.,]\d)?)/i,
    /chlorine[^\d]{0,12}(\d{1,2}(?:[.,]\d)?)/i,
  ],
  cc: [/(?:combined\s*(?:chlorine|cl)|c\.?c\.?)[^\d]{0,12}(\d{1,2}(?:[.,]\d)?)/i],
  cya: [
    /(?:cya|cyanuric|stabilizer|stabiliser)[^\d]{0,12}(\d{1,3})/i,
  ],
  ta: [/(?:total\s*alkalinity|t\.?a\.?)[^\d]{0,12}(\d{1,3})/i],
};

function toNum(s) {
  const n = parseFloat(String(s).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

function findLabelled(text, patterns) {
  for (const p of patterns) {
    const m = text.match(p);
    if (m) {
      const v = toNum(m[1]);
      if (v !== null) return v;
    }
  }
  return null;
}

// Fallback: classify unattached numbers by the ranges a pool test kit prints.
function classifyBareNumbers(text) {
  const out = { ph: null, fc: null, cya: null };
  const nums = (text.match(/\d+(?:[.,]\d+)?/g) || []).map(toNum).filter((v) => v !== null);
  for (const v of nums) {
    if (out.ph === null && v >= 6.4 && v <= 8.6 && /[.,]/.test(String(v))) out.ph = v;
  }
  for (const v of nums) {
    if (out.fc === null && v > 0 && v <= 20 && !(v >= 6.4 && v <= 8.6 && out.ph === v)) out.fc = v;
  }
  for (const v of nums) {
    if (out.cya === null && v >= 20 && v <= 200) out.cya = v;
  }
  return out;
}

export function parseReadings(lines) {
  const texts = (lines || [])
    .map((l) => (typeof l === 'string' ? l : l && l.text ? l.text : ''))
    .filter(Boolean);
  const joined = texts.join(' | ');
  const result = {
    ph: findLabelled(joined, LABELS.ph),
    fc: findLabelled(joined, LABELS.fc),
    cc: findLabelled(joined, LABELS.cc),
    cya: findLabelled(joined, LABELS.cya),
    ta: findLabelled(joined, LABELS.ta),
    raw: texts,
    usedFallback: false,
  };
  if (result.ph === null && result.fc === null && result.cya === null) {
    const bare = classifyBareNumbers(joined);
    result.ph = bare.ph;
    result.fc = bare.fc;
    result.cya = bare.cya;
    result.usedFallback = true;
  }
  result.ok = result.ph !== null || result.fc !== null || result.cya !== null;
  return result;
}

export default { parseReadings };
