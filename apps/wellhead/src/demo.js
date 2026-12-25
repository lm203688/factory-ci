// 演示脚本：仅当 EXPO_PUBLIC_DEMO=1 时由 App.js 调用，用于 2.1 审核录屏。
// 模拟器录不到手指输入，所以这里按真人节奏逐字符敲入并切换标签页，最后停在 Head 页。
// 生产构建不会设置该环境变量，这段代码不会触发。
// 节奏按「审核员看得清」定：单字符 450ms，每屏停留 2-7 秒，整段约 46 秒（录制窗口 50 秒）。
// 数值经过内核试算：100 ft 动水位 + 40 psi + 200 ft 1in PVC + 20 gpm 系列 → 工况点约 9 gpm / 211 ft TDH（有真实交点，不出现 0.0 gpm）。

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function startWellHeadDemo(ctx) {
  const { setTab, setLevel, setPressure, setPipeLen, setPumpId, setSetting, setWellDepth, setTankGal, setCutIn, setCutOut } = ctx;

  const type = async (setter, text, per = 450) => {
    setter('');
    await sleep(450);
    for (let i = 1; i <= text.length; i += 1) {
      setter(text.slice(0, i));
      await sleep(per);
    }
  };

  // App 已经在默认值下把总扬程算出来了，先让这一屏停留几秒
  await sleep(4000);

  // 1) 一口 300 ft 的井，动水位 100 ft
  await type(setWellDepth, '300');
  await type(setLevel, '100');
  await sleep(2500);

  // 2) 压力开关 40 psi、管长 200 ft：总扬程里能看到压力水头与摩擦各占多少
  await type(setPressure, '40');
  await type(setPipeLen, '200');
  await sleep(2000);

  // 3) 泵下深 240 ft，换到 20 gpm 系列
  await type(setSetting, '240');
  await sleep(1000);
  setPumpId('p20');
  await sleep(3000);

  // 4) 工况点：泵曲线与系统曲线的交点、摩擦占比、水力功率
  setTab('flow');
  await sleep(7000);

  // 5) 压力罐：先给 20 gal 小罐触发短循环告警，再看反算出来的罐容
  setTab('tank');
  await sleep(3000);
  await type(setTankGal, '20');
  await sleep(2000);
  await type(setCutIn, '30');
  await type(setCutOut, '50');
  await sleep(6000);

  // 6) 回 Head 页，改水位让总扬程重算
  setTab('head');
  await sleep(2000);
  await type(setLevel, '90');
  await sleep(3000);
}
