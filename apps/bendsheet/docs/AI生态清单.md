# BendSheet · 提审前 AI 生态核对清单

> 由工厂按 manifest 生成，逐项打勾才能提审。缺任一项按“仓库有、包里没有”处理，直接驳回。

## L1 意图层
- [ ] `OffsetIntent`（参数：depth, angle, start）— 一句话：在 12 寸处做个 30 度 4 寸半的偏移
- [ ] `SaddleIntent`（参数：height, outerAngle）— 一句话：3 寸高的三点点鞍，外边 22.5 度
- [ ] `SegmentIntent`（参数：totalAngle, radius, shots）— 一句话：半径 32 分 12 刀做 90 度同心弯

## L1.5 参数化
- [ ] `BendPlanEntity` 进 AppEntity，字段可被 Siri 自然语言填参
- [ ] `BenderSetupEntity` 进 AppEntity，字段可被 Siri 自然语言填参

## L2 语义索引
- [ ] Spotlight IndexedEntity（只索引元数据，不索引敏感正文）

## L3 本地模型
- [ ] Foundation Models 职责边界：只把内核已经算出的记号位置、间距、收缩量、精确与卡片的差值翻成一句现场话（例如“先按箭头弯 30 度，两道记号相距 9 寸，管缩 1-3/16 寸”）；禁止模型自行生成乘数、改角度、选管径、判断合规或给电气设计建议。
- [ ] 模型只解释本机已算出的结果，不自由生成金额/日期/剂量

## L4 系统表面
- [ ] Widget：当前屏的两道记号位置与间距
- [ ] 控制中心控件：精确值 / 卡片值 一键切换
- [ ] 分享面板：把本次弯管的记号表导出给同伴

## 门禁（CI）
- [ ] ipa 解包 `grep -raq "AppIntent"` 命中
- [ ] ipa 解包 `grep -raq "AppleFMModule"` 命中（若启用本地模型）
- [ ] `plutil` 读 `NSUserActivityTypes` 非空
