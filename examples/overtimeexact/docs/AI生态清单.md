# OvertimeExact · 提审前 AI 生态核对清单

> 由工厂按 manifest 生成，逐项打勾才能提审。缺任一项按“仓库有、包里没有”处理，直接驳回。

## L1 意图层
- [ ] `LogShiftIntent`（参数：job, start, end, unpaidBreakMinutes, nightHours）— 一句话：给夜班记 22 点到 6 点半，扣半小时无薪休息
- [ ] `CheckPayIntent`（参数：job, periodStart, periodEnd）— 一句话：算我这期该拿多少工资
- [ ] `AuditPaycheckIntent`（参数：job, periodStart, grossPaid）— 一句话：工资单税前一小时 880，帮我查少付多少

## L1.5 参数化
- [ ] `ShiftEntity` 进 AppEntity，字段可被 Siri 自然语言填参
- [ ] `JobEntity` 进 AppEntity，字段可被 Siri 自然语言填参

## L2 语义索引
- [ ] Spotlight IndexedEntity（只索引元数据，不索引敏感正文）

## L3 本地模型
- [ ] Foundation Models 职责边界：只做“为什么差额是这些”的自然语言解释，输入是内核已算出的结构化数字；禁止模型自行生成或修改金额
- [ ] 模型只解释本机已算出的结果，不自由生成金额/日期/剂量

## L4 系统表面
- [ ] Widget：下一发薪日应得总额
- [ ] 控制中心控件：开始/结束记班
- [ ] Live Activity：本班计时与加班触发点（第 40 小时）
- [ ] 分享面板接收：把工资单截图/PDF 拖进来直接对账

## 门禁（CI）
- [ ] ipa 解包 `grep -raq "AppIntent"` 命中
- [ ] ipa 解包 `grep -raq "AppleFMModule"` 命中（若启用本地模型）
- [ ] `plutil` 读 `NSUserActivityTypes` 非空
