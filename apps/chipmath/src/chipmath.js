'use strict';

/**
 * ChipMath 机加工转速/进给内核 v1
 * 纯函数、零依赖、node --test 可直接跑。
 *
 * 公式依据（公开工程公式与厂商手册通行口径，界面标注出处）：
 *   - 切削线速度与转速：n = 12·V / (π·D)（V 为 sfpm、D 为英寸）；公制 n = 1000·Vc / (π·D)
 *   - 每齿进给 → 每分钟进给：vf = fz·z·n；每转进给 fr = fz·z
 *   - 材料去除率：Q = ae·ap·vf（in³/min）
 *   - 主轴功率：P = Q·kc / η（kc = 单位切削能 hp/(in³/min)，η 为传动效率）
 *   - 铣削包角：θ = arccos(1 − 2·ae/D)（径向切深 ae，刀具直径 D）
 *   - 攻丝底孔：英制 75% 牙高 drill = D − 1.299/TPI；公制 drill = D − pitch
 *   - 钻尖锥深：t = (D/2) / tan(θ/2)（118° → 0.3·D，135° → 0.414·D）
 *   - 理论表面粗糙度：Ra ≈ fr²/(32·R)（fr 每转进给、R 刀尖/刀角半径，均英寸）
 *   - 刀具挠度：δ = F·L³/(3·E·I)，I = π·D⁴/64（悬伸 L，实心圆刀柄）
 *
 * 边界：只做几何与力学算术，不保证机床刚性、刀具寿命或夹持稳定性；
 * 所有输出都必须由操作者按机床、刀柄、材料实际状态复核。
 */

const MATERIALS = {
  aluminum: { label: 'Aluminum (6061)', sfm: [400, 650], kc: 0.30 },
  brass: { label: 'Brass / bronze', sfm: [300, 500], kc: 0.45 },
  mildSteel: { label: 'Mild steel (1018)', sfm: [250, 350], kc: 1.10 },
  alloySteel: { label: 'Alloy steel (4140)', sfm: [180, 280], kc: 1.35 },
  stainless: { label: 'Stainless (304)', sfm: [120, 200], kc: 1.60 },
  castIron: { label: 'Cast iron', sfm: [220, 350], kc: 0.90 },
  titanium: { label: 'Titanium (Ti-6Al-4V)', sfm: [80, 140], kc: 1.90 },
  plastic: { label: 'Plastic / Delrin', sfm: [500, 900], kc: 0.25 },
};

// 刀柄材料杨氏模量（psi）
const SHANK = {
  hss: { label: 'HSS', e: 29e6 },
  carbide: { label: 'Carbide', e: 90e6 },
};

const THREADS_METRIC = {
  M3: { major: 3.0, pitch: 0.5 },
  M4: { major: 4.0, pitch: 0.7 },
  M5: { major: 5.0, pitch: 0.8 },
  M6: { major: 6.0, pitch: 1.0 },
  M8: { major: 8.0, pitch: 1.25 },
  M10: { major: 10.0, pitch: 1.5 },
  M12: { major: 12.0, pitch: 1.75 },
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

function round(v, digits = 3) {
  const f = Math.pow(10, digits);
  return Math.round(num(v, 'value') * f) / f;
}

/** 由线速度求转速（英寸制）：n = 12·V/(π·D) */
function rpmFromSurfaceSpeed(sfm, diameterIn) {
  const v = positive(sfm, 'sfm');
  const d = positive(diameterIn, 'diameterIn');
  return round((12 * v) / (Math.PI * d), 0);
}

/** 由转速求线速度（英寸制）：V = π·D·n/12 */
function surfaceSpeed(rpm, diameterIn) {
  const n = positive(rpm, 'rpm');
  const d = positive(diameterIn, 'diameterIn');
  return round((Math.PI * d * n) / 12, 1);
}

/** 每分钟进给：vf = fz·z·n（英寸/分钟） */
function feedRateIpm(rpm, chipLoadIn, flutes) {
  const n = positive(rpm, 'rpm');
  const cl = positive(chipLoadIn, 'chipLoadIn');
  const z = positive(flutes, 'flutes');
  return round(n * cl * z, 1);
}

/** 每转进给：fr = fz·z（英寸/转） */
function feedPerRev(chipLoadIn, flutes) {
  const cl = positive(chipLoadIn, 'chipLoadIn');
  const z = positive(flutes, 'flutes');
  return round(cl * z, 4);
}

/** 由实际进给反解每齿进给（用于核对机床实际跑的数对不对） */
function chipLoadFromFeed(feedIpm, rpm, flutes) {
  const f = positive(feedIpm, 'feedIpm');
  const n = positive(rpm, 'rpm');
  const z = positive(flutes, 'flutes');
  return round(f / (n * z), 4);
}

/** 材料去除率 Q = ae·ap·vf（in³/min） */
function mrrIn3Min(radialDepthIn, axialDepthIn, feedIpmValue) {
  const ae = positive(radialDepthIn, 'radialDepthIn');
  const ap = positive(axialDepthIn, 'axialDepthIn');
  const vf = positive(feedIpmValue, 'feedIpm');
  return round(ae * ap * vf, 3);
}

/** 所需主轴功率（hp）：P = Q·kc/η */
function spindleHp(mrr, materialKey, efficiency = 0.8) {
  const m = MATERIALS[materialKey];
  if (!m) throw new Error(`unknown material: ${materialKey}`);
  const q = positive(mrr, 'mrr');
  const eff = positive(efficiency, 'efficiency');
  if (eff > 1) throw new Error('efficiency must be <= 1');
  return round((q * m.kc) / eff, 2);
}

/** 铣削包角（度）：θ = arccos(1 − 2·ae/D) */
function engagementAngleDeg(radialDepthIn, toolDiameterIn) {
  const ae = positive(radialDepthIn, 'radialDepthIn');
  const d = positive(toolDiameterIn, 'toolDiameterIn');
  if (ae > d) throw new Error('radial depth cannot exceed tool diameter');
  const theta = Math.acos(1 - (2 * ae) / d);
  return round((theta * 180) / Math.PI, 1);
}

/**
 * 攻丝底孔直径。
 * mode: 'inch'（D 英寸 + TPI，75% 牙高）、'metric'（D 毫米 + 螺距毫米）
 */
function tapDrill(size, pitch, mode = 'metric') {
  if (mode === 'metric') {
    const d = positive(size, 'size');
    const p = positive(pitch, 'pitch');
    if (p >= d) throw new Error('pitch must be smaller than diameter');
    return round(d - p, 2);
  }
  if (mode === 'inch') {
    const d = positive(size, 'size');
    const tpi = positive(pitch, 'tpi');
    const out = d - 1.299 / tpi;
    if (out <= 0) throw new Error('thread too coarse for this diameter');
    return round(out, 4);
  }
  throw new Error(`unknown tap mode: ${mode}`);
}

/** 钻尖锥部深度：t = (D/2)/tan(θ/2)；118° 与 135° 为标准钻尖角 */
function drillTipDepth(diameter, pointAngleDeg = 118) {
  const d = positive(diameter, 'diameter');
  const a = num(pointAngleDeg, 'pointAngleDeg');
  if (a <= 0 || a >= 180) throw new Error('point angle must be between 0 and 180');
  return round((d / 2) / Math.tan((a * Math.PI) / 360), 4);
}

/** 理论表面粗糙度 Ra（微英寸）：Ra = fr²/(32·R)，fr 与 R 均为英寸 */
function surfaceRa(feedPerRevValue, toolRadiusIn) {
  const fr = positive(feedPerRevValue, 'feedPerRev');
  const r = positive(toolRadiusIn, 'toolRadiusIn');
  return round(((fr * fr) / (32 * r)) * 1e6, 1);
}

/** 刀具悬伸挠度（英寸）：δ = F·L³/(3·E·I)，I = π·D⁴/64 */
function toolDeflection(forceLbf, overhangIn, diameterIn, shank = 'carbide') {
  const s = SHANK[shank];
  if (!s) throw new Error(`unknown shank: ${shank}`);
  const f = positive(forceLbf, 'forceLbf');
  const l = positive(overhangIn, 'overhangIn');
  const d = positive(diameterIn, 'diameterIn');
  const i = (Math.PI * Math.pow(d, 4)) / 64;
  return round((f * Math.pow(l, 3)) / (3 * s.e * i), 6);
}

/** 切削力估算（lbf）：F = kc·Q/vf 的等价比，用于挠度输入；kc 单位 hp/(in³/min) */
function cuttingForceLbf(mrr, materialKey, feedIpmValue) {
  const m = MATERIALS[materialKey];
  if (!m) throw new Error(`unknown material: ${materialKey}`);
  const q = positive(mrr, 'mrr');
  const vf = positive(feedIpmValue, 'feedIpm');
  // 1 hp = 33000 in·lbf/min；kc 以 hp/(in³/min) 计，故 F ≈ 33000·kc·Q/vf (以 hp·min/in³ 换算)
  return round((33000 * m.kc * q) / vf, 1);
}

/** 材料表里的线速度区间转成转速区间，界面直接给"从多少到多少转" */
function rpmRange(materialKey, diameterIn) {
  const m = MATERIALS[materialKey];
  if (!m) throw new Error(`unknown material: ${materialKey}`);
  return {
    min: rpmFromSurfaceSpeed(m.sfm[0], diameterIn),
    max: rpmFromSurfaceSpeed(m.sfm[1], diameterIn),
  };
}

/** 刚性上限：把转速夹到机床能跑的区间（低于 min 用 min，高于 max 用 max，并标出被夹） */
function clampRpm(rpm, minRpm = 0, maxRpm = 20000) {
  const r = positive(rpm, 'rpm');
  const lo = num(minRpm, 'minRpm');
  const hi = positive(maxRpm, 'maxRpm');
  if (lo > hi) throw new Error('minRpm must be <= maxRpm');
  if (r < lo) return { rpm: round(lo, 0), clamped: 'low' };
  if (r > hi) return { rpm: round(hi, 0), clamped: 'high' };
  return { rpm: round(r, 0), clamped: 'none' };
}

module.exports = {
  MATERIALS,
  SHANK,
  THREADS_METRIC,
  round,
  rpmFromSurfaceSpeed,
  surfaceSpeed,
  feedRateIpm,
  feedPerRev,
  chipLoadFromFeed,
  mrrIn3Min,
  spindleHp,
  engagementAngleDeg,
  tapDrill,
  drillTipDepth,
  surfaceRa,
  toolDeflection,
  cuttingForceLbf,
  rpmRange,
  clampRpm,
};
