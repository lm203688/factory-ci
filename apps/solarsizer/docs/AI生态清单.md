# SolarSizer AI 生态清单

| 面 | 落地形态 | 状态 |
|---|---|---|
| App Intent | `SizeArrayIntent(dailyWh, psh)` / `BatteryBankIntent(dailyWh, autonomyDays)` / `ControllerIntent(arrayWatts, volts)` | 已生成（targets/appintents/SolarSizerIntents.swift），参数写 App Group 后开 App |
| AppEntity | `SiteEntity`（已保存站点）、`LoadProfileEntity`（当前负载清单） | 已生成，均加 `IndexedEntity` |
| Spotlight | `SolarSizerSpotlight.swift` 启动 bootstrap，订阅 `aios.spotlight.sync`，先删后建；kind = `site` / `loadprofile` | 已接线，`tools/check_spotlight_coverage.py` PASS |
| Foundation Models | 只把内核算出的档位转成一句话（200 W 组件 / 24 V 96 Ah / 15 A 控制器），不自行推算 | 走 applemf 桥，随结果发布 |
| 系统表面 | Widget 显示最近一次方案；控制中心一键开容量计算；分享面板发整套档位 | Widget 已生成，控制中心/分享随首版 |

## 数据落盘
- `AsyncStorage` 键 `solarsizer:v1`：`{ loads, psh, autonomy, volts, dod, sites }`
- 每次改动后调 `syncSpotlight()`，把 12 个以内的站点与当前清单写进 App Group

## 边界
- 不联网、不读账号、不采集使用数据；Spotlight 只索引本机保存的站点名与容量
- 不替代持证电气设计；结果页固定免责声明
