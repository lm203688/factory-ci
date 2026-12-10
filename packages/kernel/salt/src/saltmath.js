'use strict';

/**
 * SaltMath 水质计算内核 v1
 * 纯函数、零依赖、node --test 可直接跑。
 *
 * 公式依据（公开化学计量与业内通行换算，均可在界面标注出处）：
 *   - 碱度单位：1 meq/L = 2.8 dKH = 50 mg/L CaCO3（故 1 dKH = 17.86 ppm CaCO3）
 *   - 碳酸氢钠 NaHCO3 当量 84.007 mg/meq；碳酸钠 Na2CO3 53.0 mg/meq；氢氧化钠 NaOH 40.0 mg/meq
 *   - 氯化钙二水 CaCl2·2H2O 147.01 g/mol，钙 40.08 → 3.668 g 盐 / g Ca
 *   - 氯化钙无水 CaCl2 110.98 → 2.769
 *   - 氯化镁六水 MgCl2·6H2O 203.30，镁 24.305 → 8.365
 *   - 硫酸镁七水 MgSO4·7H2O 246.47 → 10.141
 *   - 换水稀释：新值 = 旧值 × (1 - 换水比例) + 新水值 × 换水比例
 *   - 盐度稀释：目标比例 x = 1 - 当前/目标（旁路换水法）
 *   - 盐度提升：每升每 ppt 约 1.0 g 盐（近似，界面要求优先用换水修正）
 *
 * 边界：只做算术，不判断生物状态，不给用药建议；数值超出生理范围时由界面提示复核。
 */

const ALK = {
  meqPerDkh: 0.35714,
  ppmPerDkh: 17.86,
  ppmPerMeq: 50,
};

const PRODUCTS = {
  nahco3: { label: 'Sodium bicarbonate (baking soda)', mgPerMeq: 84.007 },
  na2co3: { label: 'Sodium carbonate (soda ash)', mgPerMeq: 53.0 },
  naoh: { label: 'Sodium hydroxide', mgPerMeq: 40.0 },
};

const CALCIUM_FORMS = {
  dihydrate: { label: 'CaCl2 dihydrate', saltPerIon: 147.01 / 40.08 },
  anhydrous: { label: 'CaCl2 anhydrous', saltPerIon: 110.98 / 40.08 },
};

const MAGNESIUM_FORMS = {
  hexahydrate: { label: 'MgCl2 hexahydrate', saltPerIon: 203.3 / 24.305 },
  heptahydrate: { label: 'MgSO4 heptahydrate', saltPerIon: 246.47 / 24.305 },
};

function num(v, name) {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) throw new Error(`${name} must be a number`);
  return n;
}

function positive(v, name) {
  const n = num(v, name);
  if (n <= 0) throw new Error(`${name} must be > 0`);
  return n;
}

/** 保留 n 位小数，避免浮点尾巴进 UI */
function round(v, digits = 2) {
  const f = Math.pow(10, digits);
  return Math.round(num(v, 'value') * f) / f;
}

function dkhToMeq(dkh) {
  const n = num(dkh, 'dkh');
  if (n < 0) throw new Error('dkh must be >= 0');
  return round(n * ALK.meqPerDkh, 4);
}

function meqToDkh(meq) {
  return round(num(meq, 'meq') / ALK.meqPerDkh, 3);
}

function dkhToPpm(dkh) {
  return round(num(dkh, 'dkh') * ALK.ppmPerDkh, 2);
}

function ppmToDkh(ppm) {
  return round(num(ppm, 'ppm') / ALK.ppmPerDkh, 3);
}

/** 提升碱度所需克数：meq 需求 × 当量重量 */
function alkDoseGrams(volumeL, deltaDkh, product = 'nahco3') {
  const p = PRODUCTS[product];
  if (!p) throw new Error(`unknown alkalinity product: ${product}`);
  const vol = positive(volumeL, 'volume');
  const d = num(deltaDkh, 'deltaDkh');
  if (d === 0) return 0;
  const meq = Math.abs(d) * ALK.meqPerDkh * vol;
  return round((meq * p.mgPerMeq) / 1000, 2);
}

/** 提升钙浓度所需克数（delta 为 ppm，即 mg/L） */
function calciumDoseGrams(volumeL, deltaPpm, form = 'dihydrate') {
  const f = CALCIUM_FORMS[form];
  if (!f) throw new Error(`unknown calcium form: ${form}`);
  const vol = positive(volumeL, 'volume');
  const d = Math.abs(num(deltaPpm, 'deltaPpm'));
  return round((d * vol * f.saltPerIon) / 1000, 2);
}

/** 提升镁浓度所需克数 */
function magnesiumDoseGrams(volumeL, deltaPpm, form = 'hexahydrate') {
  const f = MAGNESIUM_FORMS[form];
  if (!f) throw new Error(`unknown magnesium form: ${form}`);
  const vol = positive(volumeL, 'volume');
  const d = Math.abs(num(deltaPpm, 'deltaPpm'));
  return round((d * vol * f.saltPerIon) / 1000, 2);
}

/**
 * 换水后的浓度：新 = 旧 × (1 - f) + 新水 × f
 * percent 用百分数（20 表示换 20%），限定 0–100。
 */
function afterWaterChange(oldValue, newWaterValue, percent) {
  const f = num(percent, 'percent') / 100;
  if (f < 0 || f > 1) throw new Error('percent must be 0–100');
  const oldV = num(oldValue, 'oldValue');
  const inV = num(newWaterValue, 'newWaterValue');
  return round(oldV * (1 - f) + inV * f, 2);
}

/** 要把浓度从 from 降到 to（新水按 newWaterValue），需要换掉多少百分比 */
function waterChangePercentToReach(from, to, newWaterValue = 0) {
  const a = num(from, 'from');
  const b = num(to, 'to');
  const nw = num(newWaterValue, 'newWaterValue');
  if (a === nw) throw new Error('no dilution possible: source equals replacement');
  const f = (a - b) / (a - nw);
  if (f < 0) throw new Error('target is not below current value');
  if (f > 1) throw new Error('target needs more than a full water change');
  return round(f * 100, 1);
}

/** 盐度过高：旁路换水法要排掉多少升（再补 RO 水），比例 x = 1 - 当前/目标 */
function salinityDrainLiters(currentPpt, targetPpt, volumeL) {
  const cur = positive(currentPpt, 'currentPpt');
  const tgt = positive(targetPpt, 'targetPpt');
  const vol = positive(volumeL, 'volume');
  if (tgt >= cur) throw new Error('target must be below current salinity to drain');
  return round(vol * (1 - tgt / cur), 2);
}

/** 盐度偏低：补盐克数（近似 1 g/L/ppt，界面须提示优先换水校准） */
function salinitySaltGrams(currentPpt, targetPpt, volumeL) {
  const cur = positive(currentPpt, 'currentPpt');
  const tgt = positive(targetPpt, 'targetPpt');
  const vol = positive(volumeL, 'volume');
  if (tgt <= cur) throw new Error('target must be above current salinity to add salt');
  return round((tgt - cur) * vol, 1);
}

/** 配新水：按品牌标注的 g/L@35ppt 换算到目标盐度 */
function mixSaltGrams(volumeL, targetPpt, gramsPerLiterAt35 = 35.7) {
  const vol = positive(volumeL, 'volume');
  const tgt = positive(targetPpt, 'targetPpt');
  const base = positive(gramsPerLiterAt35, 'gramsPerLiterAt35');
  return round((tgt / 35) * base * vol, 1);
}

/** 一大桶水化开：给出建议的单次溶解上限，避免一次倒进缸里拉高局部浓度 */
function doseSplit(grams, maxPerDoseGrams = 5) {
  const g = num(grams, 'grams');
  const cap = positive(maxPerDoseGrams, 'maxPerDoseGrams');
  const n = Math.max(1, Math.ceil(g / cap));
  return { doses: n, gramsPerDose: round(g / n, 2) };
}

/** 把一组测量值对照目标区间，给出偏高/偏低/在范围内（不做诊断） */
function compareToRange(value, low, high) {
  const v = num(value, 'value');
  const lo = num(low, 'low');
  const hi = num(high, 'high');
  if (lo > hi) throw new Error('low must be <= high');
  if (v < lo) return { state: 'low', gap: round(lo - v, 2) };
  if (v > hi) return { state: 'high', gap: round(v - hi, 2) };
  return { state: 'ok', gap: 0 };
}

module.exports = {
  ALK,
  PRODUCTS,
  CALCIUM_FORMS,
  MAGNESIUM_FORMS,
  round,
  dkhToMeq,
  meqToDkh,
  dkhToPpm,
  ppmToDkh,
  alkDoseGrams,
  calciumDoseGrams,
  magnesiumDoseGrams,
  afterWaterChange,
  waterChangePercentToReach,
  salinityDrainLiters,
  salinitySaltGrams,
  mixSaltGrams,
  doseSplit,
  compareToRange,
};
