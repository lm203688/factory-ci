# SaltMath · 提审前 AI 生态核对清单

> 由工厂按 manifest 生成，逐项打勾才能提审。缺任一项按“仓库有、包里没有”处理，直接驳回。

## L1 意图层
- [ ] `AlkDoseIntent`（参数：tankLiters, currentDkh, targetDkh）— 一句话：我这缸 200 升，碱度 6.5，想提到 8，要加多少小苏打
- [ ] `WaterChangeIntent`（参数：tankLiters, nitrateNow, nitrateTarget）— 一句话：硝酸盐 30，想降到 10，要换多少水
- [ ] `SalinityFixIntent`（参数：tankLiters, currentPpt, targetPpt）— 一句话：盐度 36，怎么降到 35

## L1.5 参数化
- [ ] `TankEntity` 进 AppEntity，字段可被 Siri 自然语言填参
- [ ] `DoseLogEntity` 进 AppEntity，字段可被 Siri 自然语言填参

## L2 语义索引
- [ ] Spotlight IndexedEntity（只索引元数据，不索引敏感正文）

## L3 本地模型
- [ ] Foundation Models 职责边界：只把内核算出的克数、毫升、百分比转成一句可执行的话（例如“200 L 提 1 dKH 需碳酸氢钠 6.0 g，建议分 2 次、每次 3.0 g 溶在 500 mL RO 水里慢滴”）；禁止模型自行推算当量或改写剂量
- [ ] 模型只解释本机已算出的结果，不自由生成金额/日期/剂量

## L4 系统表面
- [ ] Widget：最近一次测量与目标区间偏差
- [ ] 控制中心控件：一键打开碱度剂量计算
- [ ] 分享面板：把剂量方案发给同缸的家人或店员
- [ ] 锁屏实时活动：分次投加的下一步时间

## 门禁（CI）
- [ ] ipa 解包 `grep -raq "AppIntent"` 命中
- [ ] ipa 解包 `grep -raq "AppleFMModule"` 命中（若启用本地模型）
- [ ] `plutil` 读 `NSUserActivityTypes` 非空
