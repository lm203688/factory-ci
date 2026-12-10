# GestaCalc · 提审前 AI 生态核对清单

> 由工厂按 manifest 生成，逐项打勾才能提审。缺任一项按“仓库有、包里没有”处理，直接驳回。

## L1 意图层
- [ ] `DueDateIntent`（参数：lmp, cycleLength）— 一句话：末次月经十二月一号，周期三十五天，预产期是哪天
- [ ] `GestationalAgeIntent`（参数：dueDate, onDate）— 一句话：预产期十月八号，今天多少周了
- [ ] `IvfDueIntent`（参数：transferDate, embryoDay）— 一句话：一月二十号移植的第五天囊胚，预产期算一下

## L1.5 参数化
- [ ] `PregnancyEntity` 进 AppEntity，字段可被 Siri 自然语言填参

## L2 语义索引
- [ ] Spotlight IndexedEntity（只索引元数据，不索引敏感正文）

## L3 本地模型
- [ ] Foundation Models 职责边界：只解释四种方法为何给出不同日期、以及当前处于哪个 ACOG 分界；不生成任何医疗建议、不推测胎儿状况
- [ ] 模型只解释本机已算出的结果，不自由生成金额/日期/剂量

## L4 系统表面
- [ ] Lock Screen Widget：当前孕周 + 距预产期天数
- [ ] 控制中心控件：今日孕周
- [ ] 分享面板接收：把超声报告截图拖进来读孕周（v1 手输，OCR 进 P1）

## 门禁（CI）
- [ ] ipa 解包 `grep -raq "AppIntent"` 命中
- [ ] ipa 解包 `grep -raq "AppleFMModule"` 命中（若启用本地模型）
- [ ] `plutil` 读 `NSUserActivityTypes` 非空
