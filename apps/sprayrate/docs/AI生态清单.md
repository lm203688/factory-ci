# SprayRate · 提审前 AI 生态核对清单

> 由工厂按 manifest 生成，逐项打勾才能提审。缺任一项按“仓库有、包里没有”处理，直接驳回。

## L1 意图层
- [ ] `GpaForNozzleIntent`（参数：nozzleKey, psi, spacingIn, mph）— 一句话：what is my spray rate with an 04 tip at 40 psi on 20 inch spacing at 8 miles an hour
- [ ] `SpeedForRateIntent`（参数：targetGpa, nozzleKey, spacingIn）— 一句话：how fast do I drive to put down 15 gallons per acre with a 04 tip on 20s
- [ ] `TankCoverageIntent`（参数：tankGal, targetGpa, acresToSpray）— 一句话：how many acres will 300 gallons cover at 15 gallons per acre and what do I top up after 11 acres
- [ ] `MixOrderIntent`（参数：products, jarTest）— 一句话：what order do I add AMS glyphosate and crop oil to the tank

## L1.5 参数化
- [ ] `NozzleEntity` 进 AppEntity，tip 号与色标可被 Siri 自然语言填参
- [ ] `SprayMixEntity` 进 AppEntity，罐混组合可被 Siri 自然语言填参

## L2 语义索引
- [ ] Spotlight IndexedEntity（只索引罐混条数与是否需小样、当次 GPA 与喷嘴号，不索引农场位置等敏感信息）

## L3 本地模型
- [ ] Foundation Models 职责边界：只把内核已算出的 GPA、单嘴流量、泵流量、罐数与混配顺序写成一句现场话（例如「04 红嘴 42 psi 在 20 英寸间距下是 15.4 GPA，300 加仑只够 19.5 英亩，补满要再加 165 加仑水和对应药量」）；禁止模型自行改喷嘴号、改压力窗或替用户决定加药顺序，也不得生成任何用药推荐、作物安全或价格
- [ ] 模型只解释本机已算出的结果，不自由生成剂量/日期/金额

## L4 系统表面
- [ ] Widget：当前 GPA 与喷嘴号色标（不打开 App 也有数）
- [ ] 控制中心控件：一键回到喷嘴页并复用上次压力与间距
- [ ] 分享面板：把 GPA + 罐数 + 逐项投料单发给作业手或农场主
- [ ] Siri/Shortcuts：报喷嘴号、压力、间距与车速，直接得 GPA
- [ ] Spotlight：按喷嘴号与罐混组合检索最近一次校准

## 门禁（CI）
- [ ] ipa 解包 `grep -raq "AppIntent"` 命中
- [ ] ipa 解包 `grep -raq "AppleFMModule"` 命中（若启用本地模型）
- [ ] `plutil` 读 `NSUserActivityTypes` 非空
