# ApiaryMath

养蜂时点推算器：给「下一箱什么时候开、这个窗口能不能取蜜、喂糖最晚哪天」一个日期窗口，不是又一个记录本。

- 平台：iOS（Expo prebuild）+ Widget + App Intents + Spotlight
- 设计系统：`ledger`（浅色米底 / 赭石强调 / 等宽数字）
- 定价：$6.99 一次性买断；无账号、无后端、无订阅
- Bundle：`com.lixing.apiarymath`　scheme：`apiarymath`

## 目录

```
App.js                      三屏（Season / Swarm / Harvest）
src/apiary.js               内核（纯函数，17 个导出）
src/aios.js                 Intent 载荷与小组件结果的读写
src/shell/tokens.js         三套设计系统定义（当前用 ledger）
src/manifest.json           立项口径（由工厂 manifest 生成）
test/apiary.test.js         49 条 golden 用例
modules/aios-shared         App Group + pending/result 桥接（原生）
modules/applemf             Foundation Models 桥接（原生）
plugins/withAppIntents.cjs  把 targets/appintents/*.swift 编入主 target
plugins/withWidget.cjs      生成 AiosWidget extension target
targets/appintents/ApiaryMathIntents.swift
targets/widget/AiosWidget.swift
docs/立项摘要.md            市场证据、差评原话、数据资产
docs/AI生态清单.md          提审前 AI 生态核对清单
```

## 本地跑

```powershell
npm i
node --test test/apiary.test.js
npx expo start
```

iOS 原生只走 CI（本机无 macOS 签名环境）。CI 产物上传 ASC 前，先核对 CI 日志里的 pod 安装记录，确认 `aios-shared` 与 `applemf` 真的进了 Pods。

## 内核约定

- 全部输入用 `YYYY-MM-DD` 字符串，内部按 UTC 计算；非法日期直接抛错（`2-30`、`2026-02-29` 都会被拦）
- 积温基准 5 °C，单日负值记 0；花期六段与检查间隔都是可改参数，界面逐条标注「默认值，按本地观测校准」
- 结果一律给窗口（`dueDate` + `status` + `reason`），不给单点结论
- **不做用药、不做剂量、不做诊断**；任何处理都指向产品标签与当地规范

## 三屏分工

| 屏 | 输入 | 输出 |
| --- | --- | --- |
| Season | 蜂群名、花期波段或积温 GDD、上次检查日、今天、是否加继箱 | 下次检查日 + 间隔 + `ok/due/overdue` + 一句原因 |
| Swarm | 蜂量框数、距上次检查天数、见雄蜂、是否失王 | 0–100 分 + `low/watch/high` + 动作 + 3/5/14 天窗口 |
| Harvest | 继箱封盖框数、蜂量框数与波段；越冬起点 | 可取/该留 `Take / Hold` + 每群留框数 + 喂糖截止日 |

## 提审前要过的门

1. `node --test test/apiary.test.js` 全绿（现 49/49）
2. `node 工厂/tools/lint/lint-app.mjs 项目/apiarymath/代码/App.js` CLEAN
3. `docs/AI生态清单.md` 逐项打勾：3 Intent / 2 Entity / Spotlight / Foundation Models 边界 / 4 系统表面
4. 图标 1024×1024、无 alpha（`assets/icon.png`，RGB）
5. 截图：6.7" 4 张 + iPad 13" 2 张，界面英文
