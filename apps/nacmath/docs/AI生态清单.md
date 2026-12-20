# NacMath AI 生态清单

平台能力按 iOS 27 口径配齐，全部落在 App Group `group.com.lixing.nacmath` 上，不做云端。

## 意图层（App Intents，主 App target）

`targets/appintents/NacMathIntents.swift`，由 `plugins/withAppIntents.cjs` 注入主 target：

| 结构 | 作用 |
| --- | --- |
| `CircuitIntent` | 参数 run length (ft) + wire size (AWG)，写入 `aios.pending` 后打开 App，落在 NAC circuit 页 |
| `BatteryIntent` | 参数 standby load (mA) + standby hours，落在 Battery 页 |
| `LastNacIntent` | 不开 App，读回 `aios.result` 最近一次压降或电池档 |
| `NacWireEntity` | 12/14/16/18 AWG 的 AppEntity，供 Siri 与聚焦选择 |
| `NacMathShortcuts` | `AppShortcutsProvider`；全工程只允许这一个 conformance |

短语：`NAC drop in \(.applicationName)`、`Last NAC reading in \(.applicationName)`。

## Foundation Models

只做「内核已算出的数字 → 一句现场话」的转写：压降、允许值、电池档位。禁止模型改数、替用户选线径、宣称合规。模型层不参与任何计算，断网也照算。

## Spotlight / 系统表面

- Spotlight：`CSSearchableItem` 索引两条意图参数与最近结果。
- 小组件：`AiosWidget`，显示最近一次 `NAC drop` 或 `Battery` 数值与口径（线径/长度/支路，待机小时/报警分钟）。
- 控制中心控件：一键回到 NAC circuit 页。
- 分享面板：把压降结论发给调试负责人。
- Siri / Shortcuts：说线径与长度直接算压降。

## 手机硬件能力

本款不调用相机、定位、传感器：输入全部是 datasheet 与图纸上的数字。按白名单原则，不写入 UWB / 红外 / NFC 支付门禁 / 经典蓝牙。
