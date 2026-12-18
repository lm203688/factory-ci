// HVAC FieldCalc · 断言测试
// 运行：node --experimental-strip-types 测试/hvac.test.ts
import * as H from "../src/hvac.ts";
import { TOOLS, parseFieldValue, encodeValue } from "../src/tools.ts";

let pass = 0;
const fails: string[] = [];

function ok(cond: boolean, label: string, detail = "") {
  if (cond) pass += 1;
  else fails.push(`${label}${detail ? ` — ${detail}` : ""}`);
}

function close(actual: number | null, expected: number, tol: number, label: string) {
  if (actual == null) {
    fails.push(`${label} — got null, expected ${expected}`);
    return;
  }
  const diff = Math.abs(actual - expected);
  if (diff <= tol) pass += 1;
  else fails.push(`${label} — got ${actual}, expected ${expected} ±${tol} (diff ${diff.toFixed(3)})`);
}

// ——— 1. 冷媒 PT 表核对（CoolProp 锚点） ———
close(H.temperatureForPressure("R-410A", 118.9), 40.05, 0.4, "R-410A 118.9 psig → 40.05 °F");
close(H.temperatureForPressure("R-22", 68.5), 39.95, 0.4, "R-22 68.5 psig → 39.95 °F");
close(H.temperatureForPressure("R-134a", 35), 39.95, 0.4, "R-134a 35 psig → 39.95 °F");
close(H.temperatureForPressure("R-454B", 111), 38.99, 0.4, "R-454B 111 psig → 38.99 °F");
close(H.temperatureForPressure("R-404A", 68), 28.16, 0.4, "R-404A 68 psig → 28.16 °F");
close(H.temperatureForPressure("R-32", 101), 30.93, 0.4, "R-32 101 psig → 30.93 °F");

// 反查
close(H.pressureForTemperature("R-410A", 40), 118.9, 2.0, "R-410A 40 °F → 118.9 psig");
close(H.pressureForTemperature("R-134a", 40), 35.0, 2.0, "R-134a 40 °F → 35 psig");

// 单调性
ok(H.DATA_CHECK.length === 0, "表自检无错误", H.DATA_CHECK.join("; "));

// 边界夹取
ok(H.temperatureForPressure("R-410A", -50) === H.REFRIGERANTS["R-410A"].rows[0][1], "低于表下限取首行");
ok(
  H.temperatureForPressure("R-410A", 2000) === H.REFRIGERANTS["R-410A"].rows.slice(-1)[0][1],
  "高于表上限取末行"
);

// ——— 2. 过热度 / 过冷度 ———
const sh = H.superheat("R-410A", 118, 50);
ok(sh != null, "过热度可算");
if (sh) {
  close(sh.satTemp, 39.8, 1.0, "R-410A 118 psig 饱和温度 ≈ 39.8 °F");
  close(sh.superheat, 10.2, 1.0, "过热度 ≈ 10.2 °F");
  ok(sh.status === "ok", "过热度落在 7–13 区间");
}
const sc = H.subcooling("R-410A", 350, 97);
ok(sc != null, "过冷度可算");
if (sc) {
  const sat = H.temperatureForPressure("R-410A", 350);
  close(sc.superheat, (sat ?? 0) - 97, 0.2, "过冷度 = 饱和温度 − 液管温度");
}

// ——— 3. 风管 ———
close(H.frictionRate(0.5, 300), 0.1667, 0.002, "摩擦率 0.5 in.wc / 300 ft → 0.167");
const d1200 = H.roundDuctDiameterFor(1200, 0.1);
close(H.frictionRateForRound(1200, d1200 ?? 0), 0.1, 0.0005, "圆管反算直径后回代摩擦率一致");
ok(H.nextRoundSize(d1200 ?? 0) != null, "能给出标准圆管尺寸");
close(H.equivalentRoundDiameter(16, 8), 1.3 * Math.pow(128, 0.625) / Math.pow(24, 0.25), 0.01, "矩形等值直径公式");
close(H.velocityRound(1200, 12), 1200 / (Math.PI * 0.25), 1, "12\" 圆管 1200 cfm 风速");
close(H.velocityRect(1200, 16, 8), 1200 / (16 / 12 * 8 / 12), 1, "16×8 矩形 1200 cfm 风速");

// 风量反算
const cap = Math.pow(0.1 / 0.109136, 1 / 1.9) * Math.pow(10, 5.02 / 1.9);
close(H.frictionRateForRound(cap, 10), 0.1, 0.001, "10\" 管在 0.1 in.wc 下的风量回代");

// 矩形反解宽度
const w = H.rectWidthForEquivalentDiameter(14, 8);
if (w != null) close(H.equivalentRoundDiameter(w, 8), 14, 0.05, "反解宽度后等值直径回到 14\"");
else fails.push("rectWidthForEquivalentDiameter 返回 null");

// ——— 4. 空气侧 ———
close(H.airflowFromBtu(24000, 20), 1111.1, 1, "24000 Btu/h @ ΔT20 → 1,111 cfm");
close(H.electricHeatCfm(10, 30), 34130 / (1.08 * 30), 1, "10 kW @ ΔT30 所需风量");
const load = H.coolingLoad(1200, 20, 20, 7);
ok(load.sensible === 25920, "显热 25,920", String(load.sensible));
ok(load.latent === 16320, "潜热 16,320", String(load.latent));
ok(load.total === 37800, "总冷量 37,800", String(load.total));
close(load.shr, 0.69, 0.01, "SHR ≈ 0.69");
const ps = H.psychrometric(75, 50);
close(ps.dewPoint, 55.1, 1.0, "75 °F / 50% RH 露点 ≈ 55 °F");
close(ps.grains, 65, 3, "75 °F / 50% RH 含湿量 ≈ 65 gr/lb");
close(ps.enthalpy, 28.1, 1.0, "75 °F / 50% RH 比焓 ≈ 28.1 Btu/lb");
close(H.relativeHumidity(75, 55.1), 50, 5, "露点反算 RH ≈ 50%");
close(H.densityRatio(4000), Math.pow(1 - 6.8753e-6 * 4000, 5.2559), 0.0001, "海拔 4000 ft 密度比");
close(H.densityRatio(0), 1, 0.0001, "海平面密度比 = 1");

// ——— 5. 电气（NEC 2023） ———
const ex = H.correctedAmpacity("6", "cu", 90, 45, 4);
ok(ex != null, "6 AWG Cu 90°C 可算");
if (ex) {
  close(ex.tableAmp, 75, 0, "6 AWG Cu 90°C 表值 75 A");
  close(ex.ambient, 0.87, 0.0001, "41–45°C 修正 0.87");
  close(ex.bundle, 0.8, 0.0001, "4–6 条降容 0.8");
  close(ex.corrected, 52.2, 0.1, "修正后 52.2 A（与教程算例一致）");
  ok(ex.cap == null, "6 AWG 不受 240.4(D) 限制");
}
const small = H.correctedAmpacity("12", "cu", 75, 30, 3);
if (small) {
  close(small.corrected, 25, 0.01, "12 AWG Cu 75°C 25 A");
  close(small.cap ?? -1, 20, 0.01, "240.4(D) 上限 20 A");
  close(small.allowed, 20, 0.01, "最终允许 20 A");
} else fails.push("12 AWG 可算失败");

const pickSize = H.smallestConductor(40, "cu", 75, 30, 3);
ok(pickSize?.size === "8", "40 A 选 8 AWG Cu 75°C", pickSize?.size ?? "null");

const vd = H.voltageDrop(30, 100, "10", "cu", 1);
if (vd) {
  close(vd.volts, (2 * 12.9 * 30 * 100) / 10380, 0.05, "30 A × 100 ft × 10 AWG Cu 单相压降");
  close(H.voltageDropPct(vd.volts, 240) ?? 0, 3.11, 0.1, "压降百分比 ≈ 3.1%");
} else fails.push("voltageDrop 返回 null");

const mm = H.mcaMop(18.4, 2.6, 175);
close(mm.mca, 25.6, 0.05, "MCA = 1.25 × RLA + 其他负载");
close(mm.mop, 35, 1, "MOP ≈ 175% RLA + 其他负载");

close(H.ambientFactor(30, 75) ?? -1, 1.0, 0.001, "30°C 75°C 列修正 1.00");
ok(H.ambientFactor(70, 60) == null, "60°C 列在 70°C 无值（超出表范围）");
close(H.bundleFactor(3), 1, 0.001, "3 条不降容");
close(H.bundleFactor(10), 0.5, 0.001, "10 条降容 50%");

// ——— 6. 燃气（NFPA 54） ———
ok(H.GAS_CAPACITY.length === 6, "燃气表 6 个管径");
ok(H.GAS_LENGTHS.length === 4, "只保留核对过的 4 个长度档");
ok(H.GAS_CAPACITY[0].cfh.join(",") === "172,82,66,50", "1/2\" 行与公开表一致", H.GAS_CAPACITY[0].cfh.join(","));
ok(H.GAS_CAPACITY[1].cfh.join(",") === "360,172,138,105", "3/4\" 行与公开表一致");
ok(H.GAS_CAPACITY[5].cfh.join(",") === "4020,1960,1570,1200", "2\" 行与公开表一致");
close(H.gasFlowCfm(150000), 150000 / 1030, 0.1, "150k Btu/h → 145.6 CFH");
const gasPick = H.sizeGasPipe(H.gasFlowCfm(150000), 40, 0.6);
ok(gasPick?.size === '3/4"', "150k Btu/h @ 40 ft 选 3/4\"", gasPick?.size ?? "null");
const gasPick100 = H.sizeGasPipe(H.gasFlowCfm(200000), 100, 0.6);
ok(gasPick100?.size === '1"', "200k Btu/h @ 100 ft 选 1\"", gasPick100?.size ?? "null");
ok(H.gasLengthBracket(20).used === 40, "20 ft 落到 40 ft 档（保守取长）");
ok(H.gasLengthBracket(150).beyond === true, "超 100 ft 标记超出表格");

// ——— 7. 围护 ———
close(H.envelopeLoad(200, 0.5, 30), 3000, 0.01, "200 sq ft × U0.5 × ΔT30");

// ——— 8. 工具层 ———
ok(TOOLS.length === 20, "工具数 = 20", String(TOOLS.length));
ok(new Set(TOOLS.map((t) => t.id)).size === 20, "工具 id 无重复");
ok(TOOLS.every((t) => t.fields.length > 0), "每个工具都有输入字段");

for (const tool of TOOLS) {
  for (const u of ["imperial", "metric"] as const) {
    const nums: Record<string, number> = {};
    const sel: Record<string, string> = {};
    for (const f of tool.fields) nums[f.key] = f.def;
    for (const c of tool.choices ?? []) sel[c.key] = c.def;
    try {
      const out = tool.calc(nums, sel, u);
      ok(out.primary.length > 0 && out.primary !== "—", `${tool.id} (${u}) 默认值有结果`, out.primary);
      ok(out.note.length > 0, `${tool.id} (${u}) 有说明文案`);
    } catch (e) {
      fails.push(`${tool.id} (${u}) 抛出异常: ${String(e)}`);
    }
  }
}

// 单位边界往返
const fieldTemp = { key: "t", label: "T", kind: "temp" as const, def: 75 };
ok(parseFieldValue(fieldTemp, "75", "imperial") === 75, "华氏直读");
close(parseFieldValue(fieldTemp, "24", "metric"), 75.2, 0.01, "24 °C → 75.2 °F");
ok(encodeValue(fieldTemp, 75, "imperial") === "75", "华氏编码");
const fieldPress = { key: "p", label: "P", kind: "pressure" as const, def: 118 };
close(parseFieldValue(fieldPress, "813", "metric"), 117.9, 0.2, "813 kPa → 118 psig");
close(parseFieldValue(fieldPress, "118", "imperial"), 118, 0.001, "psig 直读");
const fieldInch = { key: "d", label: "D", kind: "inch" as const, def: 12 };
close(parseFieldValue(fieldInch, "305", "metric"), 12.0, 0.01, "305 mm → 12 in");

// 整数尾随 0 不能被截断（回归：1200 曾显示成 12）
const fieldCfm = { key: "q", label: "Q", kind: "cfm" as const, def: 1200 };
ok(encodeValue(fieldCfm, 1200, "imperial") === "1200", "1200 cfm 编码不丢尾随 0", encodeValue(fieldCfm, 1200, "imperial"));
ok(encodeValue(fieldCfm, 120, "imperial") === "120", "120 cfm 编码不丢尾随 0", encodeValue(fieldCfm, 120, "imperial"));
ok(encodeValue(fieldCfm, 1200, "metric") === "2039", "1200 cfm → 2039 m³/h（1 cfm≈1.699 m³/h）", encodeValue(fieldCfm, 1200, "metric"));
const fieldNum = { key: "n", label: "N", kind: "number" as const, def: 10 };
ok(encodeValue(fieldNum, 1000, "imperial") === "1000", "1000 普通数值不丢尾随 0", encodeValue(fieldNum, 1000, "imperial"));
ok(encodeValue(fieldNum, 10.5, "imperial") === "10.5", "10.5 保留一位小数", encodeValue(fieldNum, 10.5, "imperial"));
ok(encodeValue(fieldNum, 10.0, "imperial") === "10", "10.0 去掉无意义小数", encodeValue(fieldNum, 10.0, "imperial"));

// ——— 结果 ———
if (fails.length === 0) {
  console.log(`PASS ${pass} assertions`);
} else {
  console.log(`FAIL ${fails.length} of ${pass + fails.length}`);
  for (const f of fails) console.log("  - " + f);
  process.exitCode = 1;
}
