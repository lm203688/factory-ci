'use strict';
/**
 * SolarSizer 内核 —— 离网/备电光伏容量换算
 *
 * 全部为纯函数，不依赖网络、账号或平台 API。
 * 口径来源：系统综合降额 0.75（温度、灰尘、线损、MPPT 综合），
 * 逆变器效率 0.9，铅酸默认放电深度 0.5，NEC 连续负载 125% 系数。
 */

const DERATE = 0.75;
const INV_EFF = 0.9;
const DOD = 0.5;
const SAFETY = 1.25;

const CONTROLLER_SIZES = [10, 15, 20, 25, 30, 35, 40, 45, 50, 60, 70, 80, 90, 100];
const INVERTER_SIZES = [300, 400, 500, 600, 800, 1000, 1200, 1500, 2000, 2500, 3000, 4000, 5000, 6000, 8000];

function num(x, fallback = 0) {
  const v = Number(x);
  return Number.isFinite(v) ? v : fallback;
}

function roundUp(v, step) {
  if (step <= 0) return v;
  return Math.ceil(v / step) * step;
}

function snapUp(v, sizes) {
  const hit = sizes.find((s) => s >= v);
  return hit === undefined ? sizes[sizes.length - 1] : hit;
}

/** 单台设备日耗（Wh）：瓦数 × 台数 × 小时 × 占空比 */
function deviceWh(load) {
  const w = num(load.w);
  const qty = num(load.qty, 1);
  const h = num(load.h);
  const duty = load.duty === undefined ? 1 : num(load.duty, 1);
  return w * qty * h * duty;
}

/** 整张负载清单的日耗（Wh） */
function dailyWh(loads) {
  return (loads || []).reduce((sum, l) => sum + deviceWh(l), 0);
}

/** 同时运行的峰值功率（W）：默认全部设备同时计，可作为最坏情况 */
function peakWatts(loads) {
  return (loads || []).reduce((sum, l) => sum + num(l.w) * num(l.qty, 1), 0);
}

/** 组件功率（W）：按最差月份峰值日照小时与系统降额，向上取整到 10 W */
function arrayWatts(daily, psh, derate = DERATE) {
  const p = num(psh);
  if (p <= 0) return 0;
  return roundUp(num(daily) / (p * derate), 10);
}

/** 蓄电池容量（kWh）：按自治天数、放电深度与逆变效率 */
function batteryKwh(daily, autonomy, dod = DOD, invEff = INV_EFF) {
  const perKwh = 1000 * num(dod) * num(invEff);
  if (perKwh <= 0) return 0;
  return (num(daily) * num(autonomy)) / perKwh;
}

/** 电池组容量（Ah）：按系统电压换算 */
function batteryAh(kwh, volts) {
  const v = num(volts);
  if (v <= 0) return 0;
  return (num(kwh) * 1000) / v;
}

/** 控制器电流（A）：组件功率 ÷ 系统电压 × 125%，就近向上取标准档 */
function controllerAmps(arrayW, volts, safety = SAFETY) {
  const v = num(volts);
  if (v <= 0) return 0;
  const raw = (num(arrayW) / v) * num(safety, 1.25);
  return snapUp(raw, CONTROLLER_SIZES);
}

/** 逆变器容量（W）：峰值功率 × 125%，就近向上取标准档 */
function inverterWatts(peak, safety = SAFETY) {
  const raw = num(peak) * num(safety, 1.25);
  if (raw <= 0) return 0;
  return snapUp(raw, INVERTER_SIZES);
}

/** 这套电池实际能撑几天（同口径反算） */
function autonomyDays(kwh, daily, dod = DOD, invEff = INV_EFF) {
  const d = num(daily);
  if (d <= 0) return 0;
  return (num(kwh) * 1000 * num(dod) * num(invEff)) / d;
}

/**
 * 一次算完整套系统。
 * input: { loads, psh, autonomy, volts, dod }
 */
function sizeSystem(input) {
  const loads = input.loads || [];
  const psh = num(input.psh, 3.5);
  const autonomy = num(input.autonomy, 2);
  const volts = num(input.volts, 24);
  const dod = input.dod === undefined ? DOD : num(input.dod, DOD);

  const daily = dailyWh(loads);
  const peak = peakWatts(loads);
  const array = arrayWatts(daily, psh);
  const kwh = batteryKwh(daily, autonomy, dod);
  const ah = batteryAh(kwh, volts);
  const amps = controllerAmps(array, volts);
  const inverter = inverterWatts(peak);
  const days = autonomyDays(kwh, daily, dod);

  const notes = [];
  if (daily <= 0) notes.push('Add at least one load to size the system.');
  if (psh > 0 && psh < 2.5) notes.push('Worst-month sun hours under 2.5 — expect a much larger array.');
  if (inverter > 0 && peak > 0 && inverter / peak > 2) notes.push('Inverter is oversized relative to peak load; check surge ratings instead.');
  if (array > 0 && volts > 0 && array / volts > 100) notes.push('Array current above 100 A — split into two charge controllers.');
  if (daily > 0 && days < autonomy - 0.05) notes.push('Battery rounds below the autonomy target after depth-of-discharge.');

  return {
    dailyWh: Math.round(daily),
    peakWatts: Math.round(peak),
    arrayWatts: array,
    batteryKwh: Math.round(kwh * 100) / 100,
    batteryAh: Math.round(ah),
    controllerAmps: amps,
    inverterWatts: inverter,
    autonomyDays: Math.round(days * 10) / 10,
    notes,
  };
}

module.exports = {
  DERATE,
  INV_EFF,
  DOD,
  SAFETY,
  deviceWh,
  dailyWh,
  peakWatts,
  arrayWatts,
  batteryKwh,
  batteryAh,
  controllerAmps,
  inverterWatts,
  autonomyDays,
  sizeSystem,
};
