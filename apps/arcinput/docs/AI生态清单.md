# ArcInput · AI 生态清单（1.0）

生成方式：`node packages/aios/tools/gen-aios.mjs --project <代码目录>`，产物已提交在本目录 `targets/`、`modules/`、`plugins/`、`src/aios.js`。

## 意图层（AppIntents，3 条 + 1 条读回）

| Intent | 参数 | 行为 |
| --- | --- | --- |
| `HeatInputIntent` | voltage / current / travelSpeed / process | 写 App Group 的 `aios.pending` 后打开 App，参数落到 Heat input 屏，计算仍在本机内核 |
| `TravelSpeedIntent` | targetHeatInput / voltage / current | 打开 WPS 屏并预填限值，反解走速 |
| `WpsLimitIntent` | heatInput / limit | 打开 App 对比限值，显示余量 |
| `LastResultIntent` | — | 读 `aios.result`，播报上一次热输入，不打开 App |

短语只在 AppShortcutsProvider 里注册，用户说 "Heat input in ArcInput" 这类 App 名短语才触发，不做泛化抢占。

## 实体层（AppEntity × 2）

- `HeatInputRunEntity`：每次「Save this run」写入一条，最近 8 条，含工艺 / 电压 / 电流 / 走速 / kJ/mm。
- `WpsEntity`：WPS 限值条目，用于 Intent 里选中限值。

## Spotlight（实体索引，非空壳）

`ArcInputSpotlight.swift` 用 `CSSearchableIndex.indexAppEntities` 建索引；JS 每次保存运行记录时调 `setSpotlightJson([{kind:'heatinputrun', id, summary}])`，原生侧 `aios.spotlight.sync` 通知后重建。索引会随新记录替换，删掉的历史不会残留。

## 小组件

`AiosWidget`（targetName `AiosWidget`，displayName "Latest result"）读 `aios.result`，显示 `SMAW 1.283 kJ/mm` 这类一行结果；每次计算结果变化都会 `publishResult` 刷新。

## Foundation Models（1.1 起）

只把内核已算好的热输入、限值差额、熔敷与每米消耗翻成一句现场话。禁止模型生成效率系数、改公式、判断工艺合规或给焊接工艺评定结论。1.0 不含模型调用，避免出现不可用的 AI 入口。

## 红线

- 任何意图、组件、索引入口都不代替 WPS 与工艺评定结论。
- 不申请相机权限（OCR 推迟到 1.1）；1.0 仅 motion（倾角参考，不进计算）。
