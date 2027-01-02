# DiveLedger · 提审前 AI 生态核对清单

> 由工厂按 manifest 生成，逐项打勾才能提审。缺任一项按“仓库有、包里没有”处理，直接驳回。

## L1 意图层
- [ ] `NdlForDepthIntent`（参数：depthM, gfPreset, salt）— 一句话：how long can i stay at thirty meters on air with a hundred hundred gf
- [ ] `ResidualNdlIntent`（参数：firstDepthM, firstMinutes, surfaceIntervalMin, nextDepthM）— 一句话：i did forty minutes at eighteen meters and sat out an hour how long do i have on the next dive
- [ ] `FlightCountdownIntent`（参数：divesToday, decoDive）— 一句话：when can i fly after two dives today
- [ ] `GasNeededIntent`（参数：sac, avgDepthM, minutes, tankLitres）— 一句话：how much air do i need for thirty minutes at fifteen metres

## L1.5 参数化
- [ ] `DivePlanEntity` 进 AppEntity，字段可被 Siri 自然语言填参
- [ ] `DiveSiteEntity` 进 AppEntity，字段可被 Siri 自然语言填参

## L2 语义索引
- [ ] Spotlight IndexedEntity（只索引元数据，不索引敏感正文）

## L3 本地模型
- [ ] Foundation Models 职责边界：只把内核已算出的结果改写成一句现场话（「30 m 的免减压上限是 16 分钟，你已经潜了 20 分钟，现在开始上升」），并解释为什么是这个组织在控；禁止模型自行改深度、改时间、改 GF、给停站方案、给「再多待两分钟没事」这类判断，也禁止生成任何医疗或治疗建议
- [ ] 模型只解释本机已算出的结果，不自由生成金额/日期/剂量

## L4 系统表面
- [ ] Widget：今日 NDL 表 + 飞行倒计时（不打开 App 也有数）
- [ ] 控制中心控件：一键回到上次潜点重算
- [ ] Live Activity：水面间隔倒计时，锁屏可见
- [ ] 分享面板：把这一潜的计划与 SAC 发给潜伴
- [ ] Spotlight：按潜点名或深度检索历史潜次

## 门禁（CI）
- [ ] ipa 解包 `grep -raq "AppIntent"` 命中
- [ ] ipa 解包 `grep -raq "AppleFMModule"` 命中（若启用本地模型）
- [ ] `plutil` 读 `NSUserActivityTypes` 非空
