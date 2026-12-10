# VaxPlan · 提审前 AI 生态核对清单

> 由工厂按 manifest 生成，逐项打勾才能提审。缺任一项按“仓库有、包里没有”处理，直接驳回。

## L1 意图层
- [ ] `NextVaccineIntent`（参数：petName, vaccineCode）— 一句话：我家狗下一针疫苗什么时候打
- [ ] `LogVaccineIntent`（参数：petName, vaccineCode, date）— 一句话：记一下豆豆今天打了狂犬
- [ ] `DueListIntent`（参数：withinDays, species）— 一句话：这个月有哪些疫苗和驱虫要到期

## L1.5 参数化
- [ ] `PetEntity` 进 AppEntity，字段可被 Siri 自然语言填参
- [ ] `VaccineRecordEntity` 进 AppEntity，字段可被 Siri 自然语言填参

## L2 语义索引
- [ ] Spotlight IndexedEntity（只索引元数据，不索引敏感正文）

## L3 本地模型
- [ ] Foundation Models 职责边界：只把内核给出的到期日、逾期天数、规则出处转成一句人话（例如“豆豆的 DAP 最后一剂应不早于 4 月 27 日，距今还有 12 天，依据 AAHA 2022 的 16 周规则”）；禁止模型自行推免疫间隔或替代兽医判断
- [ ] 模型只解释本机已算出的结果，不自由生成金额/日期/剂量

## L4 系统表面
- [ ] Widget：最近一条到期项与剩余天数
- [ ] 控制中心控件：一键记下今天接种的那一针
- [ ] 锁屏实时活动：到期前 7 天显示倒计时
- [ ] 分享面板：导出兽医可读的接种与到期清单

## 门禁（CI）
- [ ] ipa 解包 `grep -raq "AppIntent"` 命中
- [ ] ipa 解包 `grep -raq "AppleFMModule"` 命中（若启用本地模型）
- [ ] `plutil` 读 `NSUserActivityTypes` 非空
