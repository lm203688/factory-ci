// 演示脚本：仅当 EXPO_PUBLIC_DEMO=1 时由 App.js 调用，用于 2.1 审核录屏。
// 模拟器录不到手指输入，所以这里按真人节奏逐字符敲入并切换标签页，最后停在 Head 页。
// 生产构建不会设置该环境变量，这段代码不会触发。

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function startWellHeadDemo(ctx) {
  const { setTab, setLevel, setRise, setPressure, setPipeLen, setPumpId, setSetting, setWellDepth, setTankGal, setCutIn, setCutOut } = ctx;

  const type = async (setter, text, per = 300) => {
    setter('');
    await sleep(200);
    for (let i = 1; i <= text.length; i += 1) {
      setter(text.slice(0, i));
      await sleep(per);
    }
  };

  await sleep(2500);

  // 1) 一口 300 ft 的井，动水位 148 ft
  await type(setWellDepth, '300');
  await type(setLevel, '148');
  await sleep(1200);

  // 2) 压力开关与管长，能看到摩擦占比变化
  await type(setPressure, '50');
  await type(setPipeLen, '320');
  await sleep(1000);

  // 3) 泵下深与泵系列
  await type(setSetting, '240');
  await sleep(600);
  setPumpId('p25');
  await sleep(3500);

  // 4) 工况点页
  setTab('flow');
  await sleep(7000);

  // 5) 压力罐页：先给一个小罐，看短循环告警与反算建议
  setTab('tank');
  await sleep(1500);
  await type(setTankGal, '20');
  await sleep(2500);
  await type(setCutIn, '30');
  await type(setCutOut, '55');
  await sleep(4500);

  // 6) 回 Head 页收尾，并改一个水位让结果重算
  setTab('head');
  await sleep(1500);
  await type(setLevel, '95');
  await sleep(4000);
}
