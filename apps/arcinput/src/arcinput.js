'use strict';

/**
 * ArcInput 焊接热输入内核 v1
 * 纯函数、零依赖、node --test 可直接跑。
 *
 * 单位约定：
 *   电压 V（伏）、电流 A（安）、行走速度 S（mm/min）、热输入 kJ/mm、焊丝直径 mm、送丝速度 m/min、
 *   熔敷 kg/h、密度 g/cm³、碳当量 CE（%）、预热 °C。
 *
 * 口径（界面逐条标注）：
 *   1. 弧能 arc energy（kJ/mm）= 60 × V × A / (1000 × S)。这是焊接能量输入的物理定义，不含经验系数。
 *   2. 热输入 heat input（kJ/mm）= 弧能 × 工艺效率系数 η。η 用公开常见区间（SMAW 0.75–0.85、
 *      GMAW/FCAW 0.80–0.90、SAW 0.90–1.00、GTAW 0.60–0.75），默认取区间中值，允许用户按自己的 WPS 覆盖。
 *   3. 反解行走速度：S = 60 × V × A × η / (1000 × Q)，用于“WPS 限 1.5 kJ/mm，我这台机器该走多快”。
 *   4. 熔敷率与焊丝消耗：体积流量 = 焊丝截面积 × 送丝速度，乘密度得质量流量；再除以行走速度得每米焊丝消耗。
 *      ！这部分是几何与密度换算，不含熔滴过渡、飞溅等经验损失；需要时用 depositionEfficiency 显式打折。
 *   5. 碳当量 CE（IIW）= C + Mn/6 + (Cr + Mo + V)/5 + (Ni + Cu)/15，纯公式。
 *   6. 预热带按 CE 给“通用经验带”，**不是任何标准的替代表**：CE ≤ 0.40 一般可不预热（环境 ≥ 5 °C）；
 *      0.40–0.50 建议 100 °C 起；0.50–0.60 建议 150 °C 起；> 0.60 建议 200–250 °C。一律提示“以 WPS / 材料标准为准”。
 *
 * 边界：只做数值计算与限值对照。不做焊接工艺评定、不判断结构合规、不给焊工考试结论。
 */

const D2R = Math.PI / 180;

// 工艺效率系数：公开常见区间（低值/高值），默认取中值；用户可覆盖
const PROCESS_EFFICIENCY = {
  smaw: { min: 0.75, max: 0.85, label: 'SMAW (stick)' },
  gmaw: { min: 0.8, max: 0.9, label: 'GMAW (MIG)' },
  fcaw: { min: 0.8, max: 0.9, label: 'FCAW (flux-core)' },
  saw: { min: 0.9, max: 1.0, label: 'SAW (submerged arc)' },
  gtaw: { min: 0.6, max: 0.75, label: 'GTAW (TIG)' },
};

// 常见母材/焊丝密度 g/cm³（用于熔敷换算，公开材料手册值）
const DENSITY = {
  steel: 7.85,
  stainless: 7.9,
  aluminum: 2.7,
  titanium: 4.5,
  nickel: 8.9,
};

function num(v, name) {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isFinite(n)) throw new Error(`${name} must be a number`);
  return n;
}

function pos(v, name) {
  const n = num(v, name);
  if (n <= 0) throw new Error(`${name} must be > 0`);
  return n;
}

function nonNeg(v, name) {
  const n = num(v, name);
  if (n < 0) throw new Error(`${name} must be >= 0`);
  return n;
}

function processKey(process) {
  const k = String(process || '').toLowerCase();
  if (!PROCESS_EFFICIENCY[k]) throw new Error(`unknown process: ${process}`);
  return k;
}

/** 某工艺的默认效率系数（区间中值） */
function defaultEfficiency(process) {
  const k = processKey(process);
  const p = PROCESS_EFFICIENCY[k];
  return (p.min + p.max) / 2;
}

/** 弧能 kJ/mm（不含效率系数） */
function arcEnergyKJmm(voltage, current, travelMmMin) {
  const v = pos(voltage, 'voltage');
  const a = pos(current, 'current');
  const s = pos(travelMmMin, 'travelSpeed');
  return (60 * v * a) / (1000 * s);
}

/** 热输入 kJ/mm（弧能 × 效率系数）；eta 缺省按工艺中值 */
function heatInputKJmm(voltage, current, travelMmMin, opts = {}) {
  const eta = opts.eta === undefined ? defaultEfficiency(opts.process || 'smaw') : pos(opts.eta, 'eta');
  if (eta > 1.05) throw new Error('eta must be <= 1.05');
  return arcEnergyKJmm(voltage, current, travelMmMin) * eta;
}

/** 由目标热输入反解行走速度 mm/min */
function travelSpeedForHeatInput(targetKJmm, voltage, current, opts = {}) {
  const q = pos(targetKJmm, 'targetHeatInput');
  const v = pos(voltage, 'voltage');
  const a = pos(current, 'current');
  const eta = opts.eta === undefined ? defaultEfficiency(opts.process || 'smaw') : pos(opts.eta, 'eta');
  return (60 * v * a * eta) / (1000 * q);
}

/** 单位换算 */
function toKJin(kjmm) {
  return pos(kjmm, 'heatInput') * 25.4;
}
function toKJcm(kjmm) {
  return pos(kjmm, 'heatInput') * 10;
}
function toJmm(kjmm) {
  return pos(kjmm, 'heatInput') * 1000;
}
function ipmToMmMin(ipm) {
  return pos(ipm, 'ipm') * 25.4;
}
function mmMinToIpm(mmMin) {
  return pos(mmMin, 'travelSpeed') / 25.4;
}

/** 焊丝截面积 mm² */
function wireAreaMm2(diameterMm) {
  const d = pos(diameterMm, 'wireDiameter');
  return (Math.PI * d * d) / 4;
}

/** 熔敷率 kg/h（几何 × 密度 × 效率） */
function depositionKgH(wfsMPerMin, diameterMm, opts = {}) {
  const wfs = pos(wfsMPerMin, 'wireFeedSpeed');
  const area = wireAreaMm2(diameterMm);
  const density = opts.density === undefined ? DENSITY.steel : pos(opts.density, 'density');
  const eff = opts.depositionEfficiency === undefined ? 1 : num(opts.depositionEfficiency, 'depositionEfficiency');
  if (eff < 0 || eff > 1) throw new Error('depositionEfficiency must be between 0 and 1');
  const mm3PerMin = area * wfs * 1000; // m/min → mm/min
  const gPerMin = mm3PerMin * (density / 1000); // g/cm³ = g per 1000 mm³
  return (gPerMin * 60) / 1000 * eff;
}

/** 每米焊缝焊丝消耗 kg/m */
function fillerPerMeterKg(depositionKgHour, travelMmMin, opts = {}) {
  const dep = pos(depositionKgHour, 'deposition');
  const s = pos(travelMmMin, 'travelSpeed');
  const eff = opts.depositionEfficiency === undefined ? 1 : num(opts.depositionEfficiency, 'depositionEfficiency');
  if (eff < 0 || eff > 1) throw new Error('depositionEfficiency must be between 0 and 1');
  const metersPerHour = (s * 60) / 1000;
  return (dep / metersPerHour) / eff;
}

/** 每米电弧时间 min/m */
function arcTimePerMeterMin(travelMmMin) {
  return 1000 / pos(travelMmMin, 'travelSpeed');
}

/** 每米成本（焊丝 + 人工；人工按 operatorFactor 折算工时） */
function costPerMeter(travelMmMin, fillerKgPerM, opts = {}) {
  const s = pos(travelMmMin, 'travelSpeed');
  const filler = pos(fillerKgPerM, 'fillerPerMeter');
  const price = opts.fillerPricePerKg === undefined ? 0 : nonNeg(opts.fillerPricePerKg, 'fillerPricePerKg');
  const labor = opts.laborPerHour === undefined ? 0 : nonNeg(opts.laborPerHour, 'laborPerHour');
  const of = opts.operatorFactor === undefined ? 1 : pos(opts.operatorFactor, 'operatorFactor');
  if (of > 1) throw new Error('operatorFactor must be <= 1');
  const laborMinutes = arcTimePerMeterMin(s) / of;
  return filler * price + (laborMinutes / 60) * labor;
}

/** 碳当量 CE（IIW），输入为质量百分比（如 C=0.20 表示 0.20%） */
function ceIIW(comp = {}) {
  const keys = ['C', 'Mn', 'Cr', 'Mo', 'V', 'Ni', 'Cu'];
  for (const k of keys) if (comp[k] !== undefined) nonNeg(comp[k], k);
  const C = comp.C || 0;
  const Mn = comp.Mn || 0;
  const Cr = comp.Cr || 0;
  const Mo = comp.Mo || 0;
  const V = comp.V || 0;
  const Ni = comp.Ni || 0;
  const Cu = comp.Cu || 0;
  return C + Mn / 6 + (Cr + Mo + V) / 5 + (Ni + Cu) / 15;
}

/** CE → 预热经验带（非标准表；必须按 WPS 确认） */
function preheatBand(ce) {
  const c = nonNeg(ce, 'ce');
  if (c <= 0.4) {
    return {
      band: 'none',
      minC: 5,
      maxC: 0,
      note: 'CE ≤ 0.40：一般可不预热（环境温度不低于 5 °C）；厚板、低合金高强钢仍按 WPS 执行。',
    };
  }
  if (c <= 0.5) {
    return {
      band: 'low',
      minC: 100,
      maxC: 150,
      note: 'CE 0.40–0.50：通用经验带 100 °C 起；以 WPS / 材料标准为准，不是标准替代表。',
    };
  }
  if (c <= 0.6) {
    return {
      band: 'mid',
      minC: 150,
      maxC: 200,
      note: 'CE 0.50–0.60：通用经验带 150 °C 起；以 WPS / 材料标准为准。',
    };
  }
  return {
    band: 'high',
    minC: 200,
    maxC: 250,
    note: 'CE > 0.60：通用经验带 200–250 °C，通常还需低氢工艺与后热；必须按 WPS / 材料标准执行。',
  };
}

/** 热输入对限值：ok / near（≥90% 限值）/ over */
function limitStatus(heatInput, limitKJmm) {
  const q = pos(heatInput, 'heatInput');
  const lim = pos(limitKJmm, 'limit');
  if (q > lim) return { status: 'over', ratio: q / lim, headroom: lim - q };
  if (q >= lim * 0.9) return { status: 'near', ratio: q / lim, headroom: lim - q };
  return { status: 'ok', ratio: q / lim, headroom: lim - q };
}

/** 道间温度检查：below / in / above */
function interpassCheck(measuredC, minC, maxC) {
  const m = num(measuredC, 'measured');
  const lo = num(minC, 'min');
  const hi = num(maxC, 'max');
  if (hi > 0 && lo > hi) throw new Error('min must be <= max');
  if (m < lo) return { status: 'below', delta: m - lo };
  if (hi > 0 && m > hi) return { status: 'above', delta: m - hi };
  return { status: 'in', delta: 0 };
}

/** 一次算全套：给 UI 与 AI 解释层用 */
function evaluate(input = {}) {
  const process = processKey(input.process || 'smaw');
  const eta = input.eta === undefined ? defaultEfficiency(process) : pos(input.eta, 'eta');
  const arc = arcEnergyKJmm(input.voltage, input.current, input.travelSpeed);
  const hi = arc * eta;
  const out = {
    process,
    eta,
    arcEnergyKJmm: arc,
    heatInputKJmm: hi,
    heatInputKJin: hi * 25.4,
    heatInputKJcm: hi * 10,
    heatInputJmm: hi * 1000,
    travelIpm: mmMinToIpm(input.travelSpeed),
  };
  if (input.maxHeatInput !== undefined) out.limit = limitStatus(hi, input.maxHeatInput);
  if (input.wireDiameter !== undefined && input.wfs !== undefined) {
    const dep = depositionKgH(input.wfs, input.wireDiameter, {
      density: input.density === undefined ? DENSITY.steel : input.density,
      depositionEfficiency: input.depositionEfficiency,
    });
    out.depositionKgH = dep;
    out.fillerPerMeterKg = fillerPerMeterKg(dep, input.travelSpeed);
    out.arcTimePerMeterMin = arcTimePerMeterMin(input.travelSpeed);
    out.costPerMeter = costPerMeter(input.travelSpeed, out.fillerPerMeterKg, {
      fillerPricePerKg: input.fillerPricePerKg,
      laborPerHour: input.laborPerHour,
      operatorFactor: input.operatorFactor,
    });
  }
  if (input.ce !== undefined) out.preheat = preheatBand(input.ce);
  return out;
}

module.exports = {
  PROCESS_EFFICIENCY,
  DENSITY,
  defaultEfficiency,
  arcEnergyKJmm,
  heatInputKJmm,
  travelSpeedForHeatInput,
  toKJin,
  toKJcm,
  toJmm,
  ipmToMmMin,
  mmMinToIpm,
  wireAreaMm2,
  depositionKgH,
  fillerPerMeterKg,
  arcTimePerMeterMin,
  costPerMeter,
  ceIIW,
  preheatBand,
  limitStatus,
  interpassCheck,
  evaluate,
};
