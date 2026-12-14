# PoolCycle · 提审前 AI 生态核对清单

> 由工厂按 manifest 生成，逐项打勾才能提审。缺任一项按“仓库有、包里没有”处理，直接驳回。
> 2026-12-14：1.0 代码完成，勾选表示「代码侧已落地」；三条 CI 门禁要等构建产物才可勾。

## L1 意图层
- [x] `CycleIntent`（参数：lengthFt, widthFt, avgDepthFt, flowGpm）— 一句话：池子 20 乘 40 英尺、平均 5 英尺深、泵 62 加仑每分钟，开几个小时
- [x] `SanitizerIntent`（参数：cyaPpm, freeChlorinePpm）— 一句话：CYA 40，余氯 2，还差多少
- [x] `DilutionIntent`（参数：cyaPpm, targetCyaPpm）— 一句话：CYA 120，想降到 40，要换多少水

三条均在 `targets/appintents/PoolCycleIntents.swift`：只把参数写进 App Group 的 pending，计算在本机 App 内完成（`takePending` → 对应页签预填）。

## L1.5 参数化
- [x] `PoolEntity` 进 AppEntity，字段可被 Siri 自然语言填参
- [x] `TestLogEntity` 进 AppEntity，字段可被 Siri 自然语言填参

## L2 语义索引
- [x] Spotlight IndexedEntity（只索引元数据，不索引敏感正文）

`targets/appintents/PoolCycleSpotlight.swift` 由 `工厂/tools/add_spotlight.py --slug poolcycle` 生成；实体 kind 为 `pool` 与 `testlog`，`src/spotlight.js` 在启动与每次保存后重写快照。

## L3 本地模型
- [x] Foundation Models 职责边界：只把内核算出的容积、运行小时、CYA→FC 目标与稀释比例说成一句人话（例如“CYA 40 下余氯要到 4.4，你测得 2，先补到 4.4 再谈别的”）；禁止模型自行给出化学品盎司/磅剂量或替代厂商标签
- [x] 模型只解释本机已算出的结果，不自由生成金额/日期/剂量

实现：Sanitize 页「Explain in words」→ `applemf.askAi()`，prompt 只塞已算好的 CYA/FC/CC 与 min/target/SLAM，instructions 明确不给化学剂量、品牌与价格；模型不可用时退回静态说明。

## L4 系统表面
- [x] Widget：今天的余氯目标与泵运行小时
- [ ] 控制中心控件：一键打开轮换计算 → 1.1
- [ ] 锁屏实时活动：休克期间的保持倒计时 → 1.1
- [x] 快捷指令：三条短语已在 `PoolCycleShortcuts` 注册

## 硬件（本批差异化项）
- [x] camera：系统相机拍照（`modules/visionocr`，`NSCameraUsageDescription` 已进 app.json）
- [x] vision：`VNRecognizeTextRequest` 屏上读数 → `src/poolvision.js` 解析 FC/CC/CYA/pH → 自动填表
- [x] 降级：无相机 / 无模块 / 识别失败 → 手输，不阻断任何计算

## 门禁（CI）
- [x] ipa 解包 `grep -raq "AppIntent"` 命中 —— build 49248730285 产物实测 hit（AppIntent / PoolEntity / CSSearchableIndex 均在主二进制）
- [x] ipa 解包 `grep -raq "AppleFMModule"` 命中 —— 同上实测 hit（AppleFM pod 已进包，Pod 记录 `Installing AppleFM (1.0.0)`）
- [x] 视觉模块进包 —— 实测 hit（`Installing VisionOCR (1.0.0)`，二进制含 VisionOCR 符号）
- [x] 内嵌描述文件含 App Group —— `embedded.mobileprovision` 的 `com.apple.security.application-groups` = `group.com.lixing.poolcycle`；widget `AiosWidget.appex` 同在 Payload
- [ ] `plutil` 读 `NSUserActivityTypes` 非空 —— **不适用 1.0**：Spotlight 走 AppIntents + `CSSearchableIndex`，未用 NSUserActivity 捐赠；若 1.1 接 Handoff 再补并回收此门禁
