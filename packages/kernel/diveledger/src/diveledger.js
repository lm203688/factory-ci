/**
 * DiveLedger 内核 —— Bühlmann ZHL-16C 免减压极限（NDL）、重复潜水残余氮、水面间隔、飞行间隔
 *
 * 纯函数、无网络、无随机：同一输入必得同一结果，便于 golden 对账。
 * 单位：深度 m、压力 bar、时间 min。默认空气（N2 79.02% / O2 20.98%），只解算氮气分压。
 *
 * 三个可手算复核的锚点：
 *   1) 组织半饱和：P(t) = P_alv + (P0 - P_alv) · exp(-ln2 · t / T)，T = 半饱和时间
 *   2) 肺泡氮分压：P_alv = (P_amb - P_H2O) · F_N2，P_H2O = 0.0627 bar
 *   3) 耐受组织压（带 GF）：P_tol = P_amb + GF · ((P_amb / b + a) - P_amb)；GF = 1 时退化为
 *      经典 Bühlmann M 值 P_amb / b + a
 *
 * 边界（写死）：只算免减压（NDL）与"能否直接升水"，**不出减压停站表**。一旦越过 NDL 即停在
 * "已进入减压、请改用潜水电脑执行停站"这一句，绝不生成停站时长。不做气体混合（trimix/nitrox
 * 分压表只算 ppO2 与 MOD），不做潜店 CRM，不做潜水电脑数据同步。
 *
 * 免责：本内核是计划辅助，不是潜水电脑、也不是任何培训机构减压表的替代品；所有数值下水前须与
 * 自持潜水电脑或所训练机构的减压表复核。
 */

/** 表面标准大气压（bar），1 atm = 1.01325 bar */
export const SURFACE_BAR = 1.01325;
/** Bühlmann 肺泡水蒸气压（bar） */
export const P_H2O = 0.0627;
/** 空气中的氮气分数 */
export const F_N2 = 0.7902;
/** 空气中的氧气分数 */
export const F_O2 = 0.2098;
/** 海水压力梯度：1 atm ≈ 10.06 m 海水（潜水表通用约定） */
export const SALT_BAR_PER_M = SURFACE_BAR / 10.06;
/** 淡水压力梯度：1 atm ≈ 10.36 m 淡水（潜水表通用约定） */
export const FRESH_BAR_PER_M = SURFACE_BAR / 10.36;

/** ZHL-16C 氮气 16 组织半饱和时间（min） */
export const N2_HALF_TIMES = [4, 8, 12.5, 18, 27, 38.3, 54.3, 77, 109, 146, 187, 239, 305, 390, 498, 635];
/** ZHL-16C 氮气 a 系数（bar） */
export const N2_A = [
  1.2599, 1.0, 0.8618, 0.7562, 0.6667, 0.5933, 0.5282, 0.4701, 0.4187, 0.3798, 0.3497, 0.3223, 0.2971,
  0.2737, 0.2523, 0.2327,
];
/** ZHL-16C 氮气 b 系数（无量纲） */
export const N2_B = [
  0.505, 0.6514, 0.7222, 0.7825, 0.8126, 0.8434, 0.8693, 0.891, 0.9092, 0.9222, 0.9319, 0.9403, 0.9477,
  0.9544, 0.9602, 0.9653,
];

/** GF 预设：100/100 = 只按经典 M 值（最不保守）；40/85、30/70 = 常见技潜递减梯度 */
export const GF_PRESETS = {
  '100/100': { low: 100, high: 100, label: 'Classic M-value (least conservative)' },
  '85/85': { low: 85, high: 85, label: 'Moderate' },
  '40/85': { low: 40, high: 85, label: 'Common tec default' },
  '30/70': { low: 30, high: 70, label: 'Conservative tec' },
};

/** 常规休闲潜水限值：40 m 深、ppO2 1.4 bar（作业段） */
export const REC_DEPTH_LIMIT_M = 40;
export const MAX_PPO2_BAR = 1.4;

/** 训练机构飞行间隔指引（小时）：单次免减压 12 / 多潜次或多日 18 / 有减压 24 */
export const FLIGHT_INTERVAL_H = {
  singleNoDeco: 12,
  repetitive: 18,
  deco: 24,
};

/** 四舍五入到 n 位小数（对外展示用；内核内部一律用原值） */
export function round(value, digits = 2) {
  const f = 10 ** digits;
  return Math.round((value + Number.EPSILON) * f) / f;
}

/** 高海拔（m）→ 海平面以下等效大气压（bar），国际标准大气 */
export function surfacePressureBar(altitudeM = 0) {
  if (!Number.isFinite(altitudeM) || altitudeM < 0) throw new Error('altitudeM must be >= 0');
  return SURFACE_BAR * (1 - 2.25577e-5 * altitudeM) ** 5.25588;
}

/** 水深 → 环境压力（bar）；salt = 海水，false = 淡水 */
export function ambientPressureBar(depthM, { salt = true, altitudeM = 0 } = {}) {
  if (!Number.isFinite(depthM) || depthM < 0) throw new Error('depthM must be >= 0');
  const grad = salt ? SALT_BAR_PER_M : FRESH_BAR_PER_M;
  return surfacePressureBar(altitudeM) + depthM * grad;
}

/** 环境压力反算深度（m） */
export function depthForPressureBar(pAmb, { salt = true, altitudeM = 0 } = {}) {
  const grad = salt ? SALT_BAR_PER_M : FRESH_BAR_PER_M;
  return (pAmb - surfacePressureBar(altitudeM)) / grad;
}

/** 肺泡氮分压（bar） */
export function alveolarN2Bar(pAmb) {
  return Math.max(0, (pAmb - P_H2O) * F_N2);
}

/** 肺泡氧分压（bar） */
export function alveolarO2Bar(pAmb, fO2 = F_O2) {
  return Math.max(0, (pAmb - P_H2O) * fO2);
}

/** 组织压 → 该压力对应的耐受环境压力（经典 M 值反解：P_amb = (P_tissue - a) · b） */
export function toleratedAmbientBar(tissueBar, index) {
  return (tissueBar - N2_A[index]) * N2_B[index];
}

/**
 * 带 GF 的耐受组织压：给定环境压力，该组织最多能被充到多少 bar 仍可接受。
 * GF = 1 时退化为 P_amb / b + a；GF 越小越保守。
 */
export function toleratedTissueBar(pAmb, index, gf = 1) {
  const mValue = pAmb / N2_B[index] + N2_A[index];
  return pAmb + gf * (mValue - pAmb);
}

/** 给定组织压与 GF，反解其对应的最低可接受环境压力（"天花板"压力） */
export function ceilingAmbientBar(tissueBar, index, gf) {
  const denom = 1 - gf + gf / N2_B[index];
  return (tissueBar - gf * N2_A[index]) / denom;
}

/** 初始组织：水面饱和空气（高海拔时按当地表面气压饱和） */
export function initialTissues(altitudeM = 0) {
  const pAlv = alveolarN2Bar(surfacePressureBar(altitudeM));
  return N2_HALF_TIMES.map(() => pAlv);
}

/** 在恒定环境压力下暴露 minutes 分钟后的 16 个组织氮分压 */
export function loadTissues(tissues, pAmb, minutes) {
  if (!Number.isFinite(minutes) || minutes < 0) throw new Error('minutes must be >= 0');
  const pAlv = alveolarN2Bar(pAmb);
  return tissues.map((p0, i) => {
    const k = Math.LN2 / N2_HALF_TIMES[i];
    return pAlv + (p0 - pAlv) * Math.exp(-k * minutes);
  });
}

/** 组织压 → 各组织的过饱和比（>1 表示已越过该 GF 下的耐受线） */
export function supersaturationRatios(tissues, pAmb, gf = 1) {
  return tissues.map((p, i) => p / toleratedTissueBar(pAmb, i, gf));
}

/**
 * 单一深度停留的免减压极限（NDL，min）。
 *
 * 判据：能否从该深度直接升到水面而无需停站——即在表面气压下，用 gfHigh 校验每个组织是否仍在
 * 耐受线内（GF 在上升过程中由 gfLow 线性递增到水面的 gfHigh，越到浅处越接近 gfHigh，因此水面
 * 处的约束就是 gfHigh）。这是"no-stop"的定义，不是减压算法的停站解。
 *
 * 返回 { minutes, controllingCompartment, unlimited }：unlimited = 该深度永远不需要停站。
 */
export function ndlMinutes(tissues, depthM, opts = {}) {
  const { salt = true, altitudeM = 0, gfHigh = 100 } = opts;
  const gf = gfHigh / 100;
  const pAmb = ambientPressureBar(depthM, { salt, altitudeM });
  const pSurf = surfacePressureBar(altitudeM);
  const pAlv = alveolarN2Bar(pAmb);
  let best = Infinity;
  let controlling = -1;
  tissues.forEach((p0, i) => {
    const allowed = toleratedTissueBar(pSurf, i, gf);
    if (p0 >= allowed) {
      if (best > 0) {
        best = 0;
        controlling = i;
      }
      return;
    }
    if (pAlv <= allowed) return; // 该组织饱和后仍在线内，永不成为限制
    const k = Math.LN2 / N2_HALF_TIMES[i];
    const ratio = (allowed - pAlv) / (p0 - pAlv);
    if (!(ratio > 0) || !(ratio < 1)) return;
    const t = -Math.log(ratio) / k;
    if (t < best) {
      best = t;
      controlling = i;
    }
  });
  if (!Number.isFinite(best)) {
    return { minutes: Infinity, controllingCompartment: -1, unlimited: true, depthM, gfHigh };
  }
  return {
    minutes: best,
    controllingCompartment: controlling,
    unlimited: false,
    depthM,
    gfHigh,
  };
}

/** 一次完整潜水：下潜-停留-（不做减压）上浮，返回水面时的组织与安全判定 */
export function planSingleDive({ depthM, minutes, salt = true, altitudeM = 0, gfHigh = 100, tissues }) {
  if (!Number.isFinite(depthM) || depthM <= 0) throw new Error('depthM must be > 0');
  if (!Number.isFinite(minutes) || minutes < 0) throw new Error('minutes must be >= 0');
  const start = tissues ?? initialTissues(altitudeM);
  const pAmb = ambientPressureBar(depthM, { salt, altitudeM });
  const ndl = ndlMinutes(start, depthM, { salt, altitudeM, gfHigh });
  const after = loadTissues(start, pAmb, minutes);
  const pSurf = surfacePressureBar(altitudeM);
  const gf = gfHigh / 100;
  const ratios = supersaturationRatios(after, pSurf, gf);
  const worst = Math.max(...ratios);
  const decoRequired = worst >= 1;
  return {
    ndlMinutes: ndl.minutes,
    unlimited: ndl.unlimited,
    overstayMinutes: ndl.unlimited ? 0 : Math.max(0, minutes - ndl.minutes),
    decoRequired,
    worstRatio: worst,
    tissues: after,
    pAmb,
    maxPpO2: pAmb * F_O2,
    warnings: diveWarnings({ depthM, ndlMinutes: ndl.minutes, minutes, decoRequired, maxPpO2: pAmb * F_O2 }),
  };
}

/** 水面间隔：在表面气压下排气 minutes 分钟（interval 为固定停留期） */
export function surfaceInterval(tissues, minutes, { altitudeM = 0 } = {}) {
  return loadTissues(tissues, surfacePressureBar(altitudeM), minutes);
}

/** 残余氮指数（RNT，min）：同一参考深度下，"已被占掉"的免减压时间 = 干净 NDL - 当前 NDL */
export function residualNitrogenMinutes(tissues, { referenceDepthM = 12, salt = true, altitudeM = 0, gfHigh = 100 } = {}) {
  const clean = ndlMinutes(initialTissues(altitudeM), referenceDepthM, { salt, altitudeM, gfHigh });
  const loaded = ndlMinutes(tissues, referenceDepthM, { salt, altitudeM, gfHigh });
  const cleanMin = clean.unlimited ? Infinity : clean.minutes;
  const loadMin = loaded.unlimited ? Infinity : loaded.minutes;
  if (!Number.isFinite(cleanMin) && !Number.isFinite(loadMin)) return 0;
  if (!Number.isFinite(cleanMin)) return Infinity;
  if (!Number.isFinite(loadMin)) return 0;
  return Math.max(0, cleanMin - loadMin);
}

/** 需要多少水面间隔，才让 referenceDepthM 处的 NDL 回到至少 targetNdlMin（二分求解） */
export function surfaceIntervalForNdl(tissues, targetNdlMin, { referenceDepthM = 12, salt = true, altitudeM = 0, gfHigh = 100, maxHours = 48 } = {}) {
  if (!(targetNdlMin > 0)) throw new Error('targetNdlMin must be > 0');
  const opts = { salt, altitudeM, gfHigh };
  const now = ndlMinutes(tissues, referenceDepthM, opts);
  if (now.unlimited || now.minutes >= targetNdlMin) return 0;
  let lo = 0;
  let hi = maxHours * 60;
  const at = (m) => {
    const t = surfaceInterval(tissues, m, { altitudeM });
    const r = ndlMinutes(t, referenceDepthM, opts);
    return r.unlimited ? Infinity : r.minutes;
  };
  if (at(hi) < targetNdlMin) return Infinity;
  for (let i = 0; i < 60; i += 1) {
    const mid = (lo + hi) / 2;
    if (at(mid) >= targetNdlMin) hi = mid;
    else lo = mid;
  }
  return hi;
}

/** 飞行间隔指引（h）：按训练机构通用建议给下限，绝不给出小于指引的值 */
export function flightIntervalHours({ decoDive = false, divesToday = 1, repetitiveDays = 1 } = {}) {
  if (decoDive) return FLIGHT_INTERVAL_H.deco;
  if (divesToday > 1 || repetitiveDays > 1) return FLIGHT_INTERVAL_H.repetitive;
  return FLIGHT_INTERVAL_H.singleNoDeco;
}

/** 氧分压（bar）与给定 fO2 下的最大工作深度（MOD，m，按 1.4 bar） */
export function ppO2Bar(depthM, { salt = true, altitudeM = 0, fO2 = F_O2 } = {}) {
  return ambientPressureBar(depthM, { salt, altitudeM }) * fO2;
}

export function modDepthM({ fO2 = F_O2, maxPpO2 = MAX_PPO2_BAR, salt = true, altitudeM = 0 } = {}) {
  return depthForPressureBar(maxPpO2 / fO2, { salt, altitudeM });
}

/** 等效空气深度（EAD，m）：把富氧混合气折算成空气下同等氮分压的深度 */
export function eadDepthM(depthM, { fO2Mix, salt = true, altitudeM = 0 } = {}) {
  const pAmb = ambientPressureBar(depthM, { salt, altitudeM });
  const fN2Mix = 1 - fO2Mix;
  const pN2 = (pAmb - P_H2O) * fN2Mix;
  const pAmbEquiv = pN2 / F_N2 + P_H2O;
  return Math.max(0, depthForPressureBar(pAmbEquiv, { salt, altitudeM }));
}

/** 由气瓶压力消耗算 SAC（L/min，水面等效）：gasUsedL / (平均环境压力 × 时间) */
export function sacRate({ gasUsedBar, tankLitres, minutes, avgDepthM, salt = true, altitudeM = 0 }) {
  if (!(minutes > 0)) throw new Error('minutes must be > 0');
  const usedL = gasUsedBar * tankLitres;
  const pAvg = ambientPressureBar(avgDepthM, { salt, altitudeM });
  return usedL / (pAvg * minutes);
}

/** 单次潜水的水面总量估计（L）：SAC × 平均环境压力 × 计划时间，加 30% 保留 */
export function gasPlanLitres({ sac, avgDepthM, minutes, reserve = 0.3, salt = true, altitudeM = 0 }) {
  const pAvg = ambientPressureBar(avgDepthM, { salt, altitudeM });
  const base = sac * pAvg * minutes;
  return { planned: base, withReserve: base * (1 + reserve) };
}

/** 多潜次计划：第一潜在 tissues 基础上，水面间隔后按第二潜深度给残余 NDL */
export function planRepetitive({
  first,
  surfaceIntervalMin,
  second,
  salt = true,
  altitudeM = 0,
  gfHigh = 100,
}) {
  const one = planSingleDive({ ...first, salt, altitudeM, gfHigh });
  const rested = surfaceInterval(one.tissues, surfaceIntervalMin, { altitudeM });
  const ndl2 = ndlMinutes(rested, second.depthM, { salt, altitudeM, gfHigh });
  const clean2 = ndlMinutes(initialTissues(altitudeM), second.depthM, { salt, altitudeM, gfHigh });
  return {
    first: one,
    tissuesAfterInterval: rested,
    secondNdlMinutes: ndl2.minutes,
    secondUnlimited: ndl2.unlimited,
    cleanNdlMinutes: clean2.minutes,
    rntMinutes: residualNitrogenMinutes(rested, { referenceDepthM: second.depthM, salt, altitudeM, gfHigh }),
    controllingCompartment: ndl2.controllingCompartment,
  };
}

/** 深度-时间矩阵：常用深度下的 NDL（表格页与 Widget 用） */
export function ndlTable({ depthsM = [10, 12, 15, 18, 20, 25, 30, 35, 40], salt = true, altitudeM = 0, gfHigh = 100, tissues } = {}) {
  const start = tissues ?? initialTissues(altitudeM);
  return depthsM.map((d) => {
    const r = ndlMinutes(start, d, { salt, altitudeM, gfHigh });
    return { depthM: d, ndlMinutes: r.minutes, unlimited: r.unlimited, controllingCompartment: r.controllingCompartment };
  });
}

/** 汇总告警（纯文本，供 UI 与 Foundation Models 改写，不改数字） */
export function diveWarnings({ depthM, ndlMinutes, minutes, decoRequired, maxPpO2, salt = true }) {
  const out = [];
  if (decoRequired) out.push('deco-required');
  if (Number.isFinite(ndlMinutes) && ndlMinutes < 5) out.push('ndl-under-5-min');
  if (Number.isFinite(minutes) && Number.isFinite(ndlMinutes) && minutes > ndlMinutes - 2) out.push('near-limit');
  if (depthM > REC_DEPTH_LIMIT_M) out.push('beyond-40-m');
  if (maxPpO2 > MAX_PPO2_BAR) out.push('ppO2-over-1.4');
  if (!salt) out.push('fresh-water');
  return out;
}

/** 一句人读结论（先给判断再说原因，UI 首屏顶部那条） */
export function ndlSentence({ depthM, ndlMinutes }) {
  if (!Number.isFinite(ndlMinutes)) return `At ${round(depthM, 1)} m there is no no-stop limit — you stay inside the M-value line indefinitely on air.`;
  const m = Math.floor(ndlMinutes);
  return `No-stop limit at ${round(depthM, 1)} m is ${m} min — past that you are in decompression, and a dive computer, not this plan, has to run the stops.`;
}
