# BakeMath · 提审前 AI 生态核对清单

> 由工厂按 manifest 生成，逐项打勾才能提审。缺任一项按“仓库有、包里没有”处理，直接驳回。

## L1 意图层
- [ ] `ProofTimeIntent`（参数：baseHours, baseTempC, doughTempC）— 一句话：我的面团 26 度要发 5 小时，现在 30 度要发多久
- [ ] `StarterPeakIntent`（参数：kitchenTempC）— 一句话：厨房 22 度，起种多久到峰值
- [ ] `DDTIntent`（参数：targetDoughTempC, flourTempC, roomTempC, mixer）— 一句话：目标面温 24 度，面粉 22 度，室温 22 度，用厨师机，水要多凉

## L1.5 参数化
- [ ] `BakeEntity` 进 AppEntity，字段可被 Siri 自然语言填参
- [ ] `StarterFeedEntity` 进 AppEntity，字段可被 Siri 自然语言填参

## L2 语义索引
- [ ] Spotlight IndexedEntity（只索引元数据，不索引敏感正文）

## L3 本地模型
- [ ] Foundation Models 职责边界：只把内核给出的时长、时钟点、水温转成一句人话（例如“30 °C 下主发酵约 3.8 小时，18:30 前完成第一次折叠”）；禁止模型自行估算发酵状态或替代指压判断
- [ ] 模型只解释本机已算出的结果，不自由生成金额/日期/剂量

## L4 系统表面
- [ ] Widget：当前阶段剩余时间与下一次折叠
- [ ] 控制中心控件：一键换算“换温度要发多久”
- [ ] 锁屏实时活动：主发酵倒计时，到点提醒折叠
- [ ] 快捷指令：把今天的配方按目标面团重量换算并写入备忘录

## 门禁（CI）
- [ ] ipa 解包 `grep -raq "AppIntent"` 命中
- [ ] ipa 解包 `grep -raq "AppleFMModule"` 命中（若启用本地模型）
- [ ] `plutil` 读 `NSUserActivityTypes` 非空
