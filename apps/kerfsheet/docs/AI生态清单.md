# KerfSheet · 提审前 AI 生态核对清单

> 由工厂按 manifest 生成，逐项打勾才能提审。缺任一项按“仓库有、包里没有”处理，直接驳回。

## L1 意图层
- [ ] `PackSheetIntent`（参数：partWidthIn, partLengthIn, qty, sheetKey, kerfKey）— 一句话：lay out eight twenty four by forty eight pieces on four by eight plywood with a standard kerf
- [ ] `SheetsForPartsIntent`（参数：partWidthIn, partLengthIn, qty, targetYieldPct）— 一句话：how many sheets do I need for six twenty four by thirty four and a half cabinet sides
- [ ] `KerfStripIntent`（参数：usableWidthIn, partWidthIn, kerfIn）— 一句话：how many twelve inch strips fit across a forty eight inch sheet with an eighth inch kerf
- [ ] `GrainCheckIntent`（参数：partLengthIn, partWidthIn, grainAxis）— 一句话：can this twenty four by forty eight side be rotated if the grain runs along the length

## L1.5 参数化
- [ ] `SheetEntity` 进 AppEntity，字段可被 Siri 自然语言填参
- [ ] `CutPieceEntity` 进 AppEntity，字段可被 Siri 自然语言填参

## L2 语义索引
- [ ] Spotlight IndexedEntity（只索引元数据，不索引敏感正文）

## L3 本地模型
- [ ] Foundation Models 职责边界：只把内核已经算出的板数、每板件数、出材率、逐件纹理违规与最大余料块写成一句现场话（例如「4 张 4×8，6 件里有 2 件因纹理不能转，第 4 张板底还剩 12×30 能切抽屉侧板」）；禁止模型自行重排、改动坐标或替用户决定开料顺序，也不许生成任何价格与工时
- [ ] 模型只解释本机已算出的结果，不自由生成金额/日期/剂量

## L4 系统表面
- [ ] Widget：当前项目板数与出材率（不打开 App 也有数）
- [ ] 控制中心控件：一键回到排版页并复用上次板规格
- [ ] 分享面板：把板数 + 出材率 + 逐板切割单发给木工或客户
- [ ] Siri/Shortcuts：报件尺寸与数量，直接得板数
- [ ] Spotlight：按板材规格与零件名检索最近一次开料

## 门禁（CI）
- [ ] ipa 解包 `grep -raq "AppIntent"` 命中
- [ ] ipa 解包 `grep -raq "AppleFMModule"` 命中（若启用本地模型）
- [ ] `plutil` 读 `NSUserActivityTypes` 非空
