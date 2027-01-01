/**
 * SprayRate 内核 —— 田间喷雾校准：GPA、喷嘴选型、压力换算、药箱混配与混配顺序
 *
 * 纯函数、无网络、无随机：同一输入必得同一结果，便于 golden 对账。
 * 单位：主路线为美制（GPM / psi / mph / in / gal / acre / fl oz），公制换算单列导出。
 *
 * 三个标准锚点（全部可手算复核）：
 *   1) GPA = GPM x 5940 / (mph x spacing_in)          —— 5940 = 截面积换算常数（美制）
 *   2) L/ha = L/min x 600 / (km/h x spacing_m)         —— 600 = 公制同式常数
 *   3) 流量与压力平方根成正比：Q = Q_rated x sqrt(P / P_rated)  —— 喷嘴雾化表通用律
 *
 * 边界：不含农机导航/自动驾驶，不做农药残留检测，不替用户决定用药剂量（用量一律由用户按标签输入）。
 */

/** 美制 GPA 常数：GPA = GPM * 5940 / (mph * spacingIn) */
export const US_CONSTANT = 5940;
/** 公制常数：L/ha = L/min * 600 / (km/h * spacing_m) */
export const METRIC_CONSTANT = 600;
/** 1 US gal/acre = 9.3539 L/ha（3.785411784 L/gal ÷ 0.40468564224 ha/acre） */
export const GAL_PER_ACRE_TO_L_PER_HA = 3.785411784 / 0.40468564224;
/** 1 mph = 88 ft/min */
export const FT_PER_MIN_PER_MPH = 88;
/** 1 acre = 43560 ft² */
export const SQFT_PER_ACRE = 43560;
/** 1 US gal = 128 fl oz */
export const FL_OZ_PER_GAL = 128;

/** ISO 10625 扁平扇形喷嘴色标与额定流量（40 psi 下的 GPM；3 bar 下的 L/min 供公制界面用） */
export const ISO_NOZZLES = [
  { key: '01', color: 'orange', gpm40: 0.1, lpm3: 0.39 },
  { key: '015', color: 'green', gpm40: 0.15, lpm3: 0.59 },
  { key: '02', color: 'yellow', gpm40: 0.2, lpm3: 0.79 },
  { key: '025', color: 'violet', gpm40: 0.25, lpm3: 0.98 },
  { key: '03', color: 'blue', gpm40: 0.3, lpm3: 1.18 },
  { key: '04', color: 'red', gpm40: 0.4, lpm3: 1.57 },
  { key: '05', color: 'brown', gpm40: 0.5, lpm3: 1.96 },
  { key: '06', color: 'gray', gpm40: 0.6, lpm3: 2.37 },
];

/** 扁平扇形喷嘴的额定测试压力（psi） */
export const RATED_PSI = 40;
/** 常规作业压力窗（psi）：低于 30 雾化变粗、高于 60 飘移与磨损风险陡增 */
export const PRESSURE_WINDOW = { min: 30, max: 60 };

/** 剂型 → 投料顺序组（数值越小越先入罐，按 W-A-L-E-S 通用加药顺序） */
export const FORM_GROUPS = {
  conditioner: 10, // 水质调节剂 / AMS / 软水剂
  sp: 20, // 可溶粉剂
  sg: 20, // 可溶粒剂
  wp: 20, // 可湿性粉剂
  wdg: 20, // 水分散粒剂
  df: 20, // 干悬浮剂
  sc: 30, // 悬浮剂
  od: 30, // 油悬剂
  cs: 30, // 微囊悬浮剂
  f: 30, // 水剂/悬浮
  ec: 40, // 乳油
  me: 30, // 微乳剂
  sl: 50, // 可溶液剂
  adjuvant: 60, // 助剂（表面活性剂 / 作物油浓缩）
  oil: 70, // 乳化油 / 植物油
};

/** 剂型人读名（混配步骤清单用） */
export const FORM_LABELS = {
  conditioner: 'Water conditioner',
  sp: 'Soluble powder',
  sg: 'Soluble granule',
  wp: 'Wettable powder',
  wdg: 'Water-dispersible granule',
  df: 'Dry flowable',
  sc: 'Suspension concentrate',
  od: 'Oil dispersion',
  cs: 'Capsule suspension',
  f: 'Flowable',
  ec: 'Emulsifiable concentrate',
  me: 'Micro-emulsion',
  sl: 'Soluble liquid',
  adjuvant: 'Adjuvant / surfactant',
  oil: 'Oil concentrate',
};

/** 已知需要先做罐混小样（jar test）的类别组合（按作用类别，不点名商品） */
export const CLASS_CONFLICTS = [
  {
    pair: ['graminicide', 'broadleaf'],
    severity: 'antagonism',
    note: 'Grass herbicide plus broadleaf herbicide in one tank: grass control is commonly antagonized. Jar test first, or apply separately.',
  },
  {
    pair: ['glyphosate', 'broadleaf'],
    severity: 'jar-test',
    note: 'Glyphosate with a broadleaf herbicide: mix in clean, soft water (add AMS first) and jar test before filling the tank.',
  },
];

/**
 * 常见药剂的「规划参考区间」（不是标签原文）。默认值只用于估算罐容与补药量，
 * 实际用量必须由用户按手上那张标签输入；UI 上必须带 “verify against label”。
 */
export const PRODUCT_LIBRARY = [
  {
    id: 'glyphosate-41sl',
    name: 'Glyphosate 41% SL',
    form: 'sl',
    chemClass: 'glyphosate',
    rate: { min: 32, max: 64, typical: 48, unit: 'floz/ac' },
  },
  {
    id: '2-4-d-amine',
    name: '2,4-D amine 4L',
    form: 'sl',
    chemClass: 'broadleaf',
    rate: { min: 16, max: 32, typical: 24, unit: 'floz/ac' },
  },
  {
    id: 'atrazine-4l',
    name: 'Atrazine 4L',
    form: 'sc',
    chemClass: 'broadleaf',
    rate: { min: 32, max: 64, typical: 48, unit: 'floz/ac' },
  },
  {
    id: 'clethodim-2ec',
    name: 'Clethodim 2EC',
    form: 'ec',
    chemClass: 'graminicide',
    rate: { min: 6, max: 16, typical: 10, unit: 'floz/ac' },
  },
  {
    id: 'ams-spray-grade',
    name: 'AMS spray grade',
    form: 'conditioner',
    chemClass: 'conditioner',
    rate: { min: 8.5, max: 17, typical: 12, unit: 'lb/100gal' },
  },
  {
    id: 'coc-adjuvant',
    name: 'Crop oil concentrate',
    form: 'adjuvant',
    chemClass: 'adjuvant',
    rate: { min: 64, max: 128, typical: 96, unit: 'floz/100gal' },
  },
];

function assertPositive(value, name) {
  if (typeof value !== 'number' || !isFinite(value) || value <= 0) {
    throw new Error(`${name} must be a positive number`);
  }
  return value;
}

/** 保留 n 位小数（仅用于展示层；内核返回值不在这里截断） */
export function round(value, digits = 2) {
  const f = Math.pow(10, digits);
  return Math.round(value * f) / f;
}

// ---------------------------------------------------------------------------
// 一、流量 ↔ 压力（平方根律）
// ---------------------------------------------------------------------------

/** 给定额定点，求某压力下的单喷嘴流量（GPM） */
export function flowAtPressure({ gpmRated, psiRated = RATED_PSI, psi }) {
  assertPositive(gpmRated, 'gpmRated');
  assertPositive(psiRated, 'psiRated');
  assertPositive(psi, 'psi');
  return gpmRated * Math.sqrt(psi / psiRated);
}

/** 给定额定点，求要拿到目标流量所需压力（psi） */
export function pressureForFlow({ gpmRated, psiRated = RATED_PSI, gpm }) {
  assertPositive(gpmRated, 'gpmRated');
  assertPositive(psiRated, 'psiRated');
  assertPositive(gpm, 'gpm');
  const ratio = gpm / gpmRated;
  return psiRated * ratio * ratio;
}

// ---------------------------------------------------------------------------
// 二、GPA 与车速（美制）
// ---------------------------------------------------------------------------

/** GPA = GPM x 5940 / (mph x spacingIn) */
export function gpaFromNozzle({ gpm, spacingIn, mph }) {
  assertPositive(gpm, 'gpm');
  assertPositive(spacingIn, 'spacingIn');
  assertPositive(mph, 'mph');
  return (gpm * US_CONSTANT) / (mph * spacingIn);
}

/** 目标 GPA 下每个喷嘴要出的 GPM */
export function gpmNeeded({ gpa, spacingIn, mph }) {
  assertPositive(gpa, 'gpa');
  assertPositive(spacingIn, 'spacingIn');
  assertPositive(mph, 'mph');
  return (gpa * mph * spacingIn) / US_CONSTANT;
}

/** 给定喷嘴流量、目标 GPA，求必须跑到的车速（mph） */
export function speedForGpa({ gpa, gpm, spacingIn }) {
  assertPositive(gpa, 'gpa');
  assertPositive(gpm, 'gpm');
  assertPositive(spacingIn, 'spacingIn');
  return (gpm * US_CONSTANT) / (gpa * spacingIn);
}

/** 实际地速偏离计划速度后的真实 GPA：GPA_actual = GPA_target x planned / actual */
export function gpaAtActualSpeed({ targetGpa, plannedMph, actualMph }) {
  assertPositive(targetGpa, 'targetGpa');
  assertPositive(plannedMph, 'plannedMph');
  assertPositive(actualMph, 'actualMph');
  return (targetGpa * plannedMph) / actualMph;
}

/** 地速偏了以后，用改压力把 GPA 拉回目标：psi_new = psi_cur x (actual / planned)^2 */
export function trimPressureForSpeed({ psiCurrent, plannedMph, actualMph }) {
  assertPositive(psiCurrent, 'psiCurrent');
  assertPositive(plannedMph, 'plannedMph');
  assertPositive(actualMph, 'actualMph');
  const r = actualMph / plannedMph;
  return psiCurrent * r * r;
}

/** 作业面积：mph x 88 ft/min x 喷幅(ft) x 分钟 / 43560 */
export function acresSprayed({ mph, widthFt, minutes }) {
  assertPositive(mph, 'mph');
  assertPositive(widthFt, 'widthFt');
  assertPositive(minutes, 'minutes');
  return (mph * FT_PER_MIN_PER_MPH * widthFt * minutes) / SQFT_PER_ACRE;
}

/** 喷杆喷嘴数：喷幅(ft) x 12 / 间距(in)，向下取整 */
export function boomNozzleCount({ boomWidthFt, spacingIn }) {
  assertPositive(boomWidthFt, 'boomWidthFt');
  assertPositive(spacingIn, 'spacingIn');
  return Math.floor((boomWidthFt * 12) / spacingIn + 1e-9);
}

/** 整车流量 = 单喷嘴流量 x 喷嘴数（GPM） */
export function totalFlowGpm({ gpmPerNozzle, nozzleCount }) {
  assertPositive(gpmPerNozzle, 'gpmPerNozzle');
  if (!Number.isFinite(nozzleCount) || nozzleCount < 1) throw new Error('nozzleCount must be >= 1');
  return gpmPerNozzle * nozzleCount;
}

/** GPS 校准：由一段已知距离与用时换算地速（mph） */
export function mphFromTrack({ feet, seconds }) {
  assertPositive(feet, 'feet');
  assertPositive(seconds, 'seconds');
  return (feet / seconds) * (3600 / 5280);
}

/** 米/秒 → mph */
export function mpsToMph(mps) {
  assertPositive(mps, 'mps');
  return mps * 2.2369362920544;
}

// ---------------------------------------------------------------------------
// 三、公制孪生：L/ha
// ---------------------------------------------------------------------------

/** L/ha = L/min x 600 / (km/h x spacing_m) */
export function lPerHaFromNozzle({ lpm, spacingCm, kph }) {
  assertPositive(lpm, 'lpm');
  assertPositive(spacingCm, 'spacingCm');
  assertPositive(kph, 'kph');
  return (lpm * METRIC_CONSTANT) / (kph * (spacingCm / 100));
}

/** GPA → L/ha */
export function gpaToLPerHa(gpa) {
  return gpa * GAL_PER_ACRE_TO_L_PER_HA;
}

/** L/ha → GPA */
export function lPerHaToGpa(lPerHa) {
  return lPerHa / GAL_PER_ACRE_TO_L_PER_HA;
}

// ---------------------------------------------------------------------------
// 四、喷嘴选型
// ---------------------------------------------------------------------------

/**
 * 按目标 GPA、车速、喷嘴间距，在 ISO 01–06 里挑能在压力窗内交出所需流量的喷嘴。
 * 返回 feasible（窗内可行，按 |psi - 窗中点| 升序）与 best（最靠近窗中点的一支）。
 * 窗内一支都没有时 feasible 为空、best 为 null，并给出 closest（最接近窗的落选者，含偏离说明）。
 */
export function selectNozzle({
  targetGpa,
  mph,
  spacingIn,
  psiMin = PRESSURE_WINDOW.min,
  psiMax = PRESSURE_WINDOW.max,
  ratedPsi = RATED_PSI,
}) {
  const need = gpmNeeded({ gpa: targetGpa, spacingIn, mph });
  const mid = (psiMin + psiMax) / 2;
  const feasible = [];
  const rejected = [];
  for (const n of ISO_NOZZLES) {
    const psi = pressureForFlow({ gpmRated: n.gpm40, psiRated: ratedPsi, gpm: need });
    const row = { key: n.key, color: n.color, gpm40: n.gpm40, psi };
    if (psi >= psiMin - 1e-9 && psi <= psiMax + 1e-9) {
      feasible.push(row);
    } else {
      rejected.push({ ...row, side: psi < psiMin ? 'low' : 'high' });
    }
  }
  feasible.sort((a, b) => Math.abs(a.psi - mid) - Math.abs(b.psi - mid) || (a.gpm40 - b.gpm40));
  let closest = null;
  if (!feasible.length && rejected.length) {
    const dist = (r) => (r.side === 'low' ? psiMin - r.psi : r.psi - psiMax);
    rejected.sort((a, b) => dist(a) - dist(b));
    closest = rejected[0];
  }
  return { needGpm: need, feasible, best: feasible[0] || null, closest };
}

/** 由药剂 id 取规划默认值（含量、单位）；未知 id 返回 null（不回退到任何猜测值） */
export function productById(id) {
  return PRODUCT_LIBRARY.find((p) => p.id === id) || null;
}

// ---------------------------------------------------------------------------
// 五、药箱：可喷面积、补药、分罐
// ---------------------------------------------------------------------------

/** 一满箱能喷多少英亩 */
export function acresPerTank({ tankGal, gpa }) {
  assertPositive(tankGal, 'tankGal');
  assertPositive(gpa, 'gpa');
  return tankGal / gpa;
}

/** 喷完 acres 英亩需要几箱（向上取整） */
export function tanksNeeded({ acres, gpa, tankGal }) {
  assertPositive(acres, 'acres');
  assertPositive(gpa, 'gpa');
  assertPositive(tankGal, 'tankGal');
  return Math.ceil((acres * gpa) / tankGal - 1e-9);
}

/** 按面积配一整份药：水多少加仑，每种药多少（单位随输入） */
export function mixForAcres({ acres, gpa, products = [] }) {
  assertPositive(acres, 'acres');
  assertPositive(gpa, 'gpa');
  const waterGal = acres * gpa;
  const items = products.map((p) => {
    if (!Number.isFinite(p.rate) || p.rate < 0) throw new Error('rate must be >= 0');
    const unit = p.unit;
    let amount;
    if (unit === 'floz/ac' || unit === 'oz/ac' || unit === 'lb/ac') amount = p.rate * acres;
    else if (unit === 'floz/100gal' || unit === 'oz/100gal' || unit === 'lb/100gal') amount = (p.rate * waterGal) / 100;
    else throw new Error(`unknown rate unit: ${unit}`);
    return { name: p.name, amount, unit: unit.replace('/ac', '').replace('/100gal', '') };
  });
  return { acres, waterGal, items };
}

/**
 * 从一满箱喷掉了 acresSprayed 之后，把箱重新加满：要补多少水、能再喷几英亩、每种药补多少。
 * 补的是「这部分水对应面积」的药量：add = rate x (水补量 / GPA)
 */
export function refillTopUp({ tankGal, gpa, acresSprayed, products = [] }) {
  assertPositive(tankGal, 'tankGal');
  assertPositive(gpa, 'gpa');
  if (!Number.isFinite(acresSprayed) || acresSprayed < 0) throw new Error('acresSprayed must be >= 0');
  const used = acresSprayed * gpa;
  const waterToAddGal = Math.max(0, tankGal - used);
  const acresAdded = waterToAddGal / gpa;
  const items = products.map((p) => {
    const unit = p.unit;
    let amount;
    if (unit === 'floz/ac' || unit === 'oz/ac' || unit === 'lb/ac') amount = p.rate * acresAdded;
    else if (unit === 'floz/100gal' || unit === 'oz/100gal' || unit === 'lb/100gal') amount = (p.rate * waterToAddGal) / 100;
    else throw new Error(`unknown rate unit: ${unit}`);
    return { name: p.name, amount, unit: unit.replace('/ac', '').replace('/100gal', '') };
  });
  return { waterToAddGal, acresAdded, items };
}

/**
 * 一批地要分几罐：前 n-1 罐满箱，最后一罐半箱。
 * 返回 fullTanks / lastTankGal / lastWaterGal / lastAcres / totalWaterGal
 */
export function tankSplit({ acres, gpa, tankGal }) {
  assertPositive(acres, 'acres');
  assertPositive(gpa, 'gpa');
  assertPositive(tankGal, 'tankGal');
  const totalWaterGal = acres * gpa;
  const tanks = Math.ceil(totalWaterGal / tankGal - 1e-9);
  const fullTanks = tanks - 1;
  const lastWaterGal = totalWaterGal - fullTanks * tankGal;
  return {
    tanks,
    fullTanks,
    lastWaterGal,
    lastAcres: lastWaterGal / gpa,
    totalWaterGal,
  };
}

// ---------------------------------------------------------------------------
// 六、混配顺序与相容性
// ---------------------------------------------------------------------------

/**
 * 按剂型给出投料顺序（W-A-L-E-S 通用法则）：
 *   水质调节剂 → 干剂（WP/WDG/DF/SP/SG）→ 悬浮类（SC/OD/CS/F/ME）→ 乳油（EC）
 *   → 可溶液剂（SL）→ 助剂 → 油类
 * 未知剂型排在最后并出 warn，绝不猜。
 */
export function mixSequence(products = []) {
  const steps = [];
  const warnings = [];
  const unknown = [];
  const ranked = products.map((p, i) => {
    const form = String(p.form || '').toLowerCase();
    const rank = FORM_GROUPS[form];
    if (rank === undefined) {
      unknown.push(p.name || `item ${i + 1}`);
      warnings.push(`Unknown formulation "${p.form}" for ${p.name || `item ${i + 1}`}: add it last after a jar test.`);
    }
    return { p, i, form, rank: rank === undefined ? 90 : rank };
  });
  ranked.sort((a, b) => a.rank - b.rank || a.i - b.i);
  ranked.forEach((r, idx) => {
    steps.push({
      step: idx + 1,
      name: r.p.name || `item ${r.i + 1}`,
      form: r.form || 'unknown',
      group: FORM_LABELS[r.form] || 'Unknown formulation',
    });
  });

  // 罐混小样（jar test）触发条件：3 个及以上产品，或乳油 + 干剂同罐，或命中已知拮抗类别
  let needsJarTest = false;
  if (products.length >= 3) {
    needsJarTest = true;
    warnings.push('Three or more products in one tank: run a jar test before filling.');
  }
  const forms = new Set(ranked.map((r) => r.form));
  const hasDry = ['wp', 'wdg', 'df', 'sp', 'sg'].some((f) => forms.has(f));
  if (forms.has('ec') && hasDry) {
    needsJarTest = true;
    warnings.push('EC plus a dry formulation in one tank: pre-slurry the dry product and jar test.');
  }
  const classes = new Set(products.map((p) => p.chemClass).filter(Boolean));
  const conflicts = [];
  for (const c of CLASS_CONFLICTS) {
    if (classes.has(c.pair[0]) && classes.has(c.pair[1])) {
      conflicts.push(c);
      needsJarTest = true;
      warnings.push(c.note);
    }
  }
  return { steps, warnings, unknown, conflicts, needsJarTest };
}

/** 药剂用量范围校验：超出规划参考区间时出提醒（只提醒，不拦截） */
export function checkRateAgainstReference({ productId, rate, unit }) {
  const p = productById(productId);
  if (!p) return { known: false, inRange: null, message: 'No reference range for this product.' };
  if (p.rate.unit !== unit) {
    return { known: true, inRange: null, message: `Reference range is in ${p.rate.unit}, input is in ${unit}.` };
  }
  if (rate < p.rate.min || rate > p.rate.max) {
    return {
      known: true,
      inRange: false,
      message: `${p.name} is outside the planning range ${p.rate.min}-${p.rate.max} ${p.rate.unit}. Verify against your label.`,
    };
  }
  return { known: true, inRange: true, message: 'Within planning range.' };
}
