// 演示脚本：仅当 EXPO_PUBLIC_DEMO=1 时由 App.js 调用，用于 2.1 审核录屏。
// 模拟器录不到手指输入，所以这里按真人节奏逐字符敲入并切换标签页，最后停在 Head 页。
// 生产构建不会设置该环境变量，这段代码不会触发。
// 节奏按「审核员看得清」定：单字符 450ms，每屏停留 3-9 秒，整段约 55 秒。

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
  await sleep(5000);

  // 1) 一口 300 ft 的井，动水位 148 ft
  await type(setWellDepth, '300');
  await type(setLevel, '148');
  await sleep(3500);

  // 2) 压力开关 50 psi、管长 320 ft：总扬程里能看到压力水头与摩擦各占多少
  await type(setPressure, '50');
  await type(setPipeLen, '320');
  await sleep(3000);

  // 3) 泵下深 240 ft，换到 25 gpm 系列
  await type(setSetting, '240');
  await sleep(1200);
  setPumpId('p25');
  await sleep(4000);

  // 4) 工况点：泵曲线与系统曲线的交点，以及摩擦占比
  setTab('flow');
  await sleep(9000);

  // 5) 压力罐：先给 20 gal 小罐触发短循环告警，再看反算出来的罐容
  setTab('tank');
  await sleep(4000);
  await type(setTankGal, '20');
  await sleep(3000);
  await type(setCutIn, '30');
  await type(setCutOut, '55');
  await sleep(7000);

  // 6) 回 Head 页，改水位让总扬程重算
  setTab('head');
  await sleep(3000);
  await type(setLevel, '95');
  await sleep(5000);
}
