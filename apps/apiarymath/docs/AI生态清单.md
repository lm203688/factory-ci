# ApiaryMath · 提审前 AI 生态核对清单

> 由工厂按 manifest 生成，逐项打勾才能提审。缺任一项按“仓库有、包里没有”处理，直接驳回。

## L1 意图层
- [ ] `NextInspectionIntent`（参数：hiveName, lastDate, phase）— 一句话：下一箱什么时候检查
- [ ] `SwarmRiskIntent`（参数：hiveName, frames, dronesSeen）— 一句话：这群要不要分蜂
- [ ] `WinterPlanIntent`（参数：winterDate）— 一句话：喂糖最晚哪天

## L1.5 参数化
- [ ] `HiveEntity` 进 AppEntity，字段可被 Siri 自然语言填参
- [ ] `InspectionRecordEntity` 进 AppEntity，字段可被 Siri 自然语言填参

## L2 语义索引
- [ ] Spotlight IndexedEntity（只索引元数据，不索引敏感正文）

## L3 本地模型
- [ ] Foundation Models 职责边界：只把内核已经算出的日期窗口、分蜂档位和留框数翻成一句人话（例如“主花期 7 天一开，下次是 5 月 8 日，因为花期存蜜快、继箱容易被封盖”）；禁止模型自行发明花期阈值、给用药或剂量、做病虫害诊断。
- [ ] 模型只解释本机已算出的结果，不自由生成金额/日期/剂量

## L4 系统表面
- [ ] Widget：下一检查日与分蜂档位
- [ ] 控制中心控件：一键记下今天这次检查
- [ ] 锁屏实时活动：分蜂窗口 3 天倒计时
- [ ] 分享面板：把本季检查与取蜜计划导出给蜂友或本地协会

## 门禁（CI）
- [ ] ipa 解包 `grep -raq "AppIntent"` 命中
- [ ] ipa 解包 `grep -raq "AppleFMModule"` 命中（若启用本地模型）
- [ ] `plutil` 读 `NSUserActivityTypes` 非空
