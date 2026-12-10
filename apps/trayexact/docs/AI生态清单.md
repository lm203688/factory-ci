# TrayExact · 提审前 AI 生态核对清单

> 由工厂按 manifest 生成，逐项打勾才能提审。缺任一项按“仓库有、包里没有”处理，直接驳回。

## L1 意图层
- [ ] `LogWearIntent`（参数：trayIndex, startTime, endTime）— 一句话：记一段佩戴，第 5 副，昨晚 23 点到今早 7 点
- [ ] `CheckAdherenceIntent`（参数：date, targetHours）— 一句话：我今天戴够 22 小时了吗
- [ ] `NextTrayIntent`（参数：planStartDate, intervalDays, currentTray）— 一句话：10 天一换，我从 12 月 1 日开始，第 3 副哪天换

## L1.5 参数化
- [ ] `TrayEntity` 进 AppEntity，字段可被 Siri 自然语言填参
- [ ] `WearLogEntity` 进 AppEntity，字段可被 Siri 自然语言填参

## L2 语义索引
- [ ] Spotlight IndexedEntity（只索引元数据，不索引敏感正文）

## L3 本地模型
- [ ] Foundation Models 职责边界：只解释内核给出的数字，例如“今天 19.6 小时，差 2.4 小时；按最近 7 天 92% 的达标率，完成日往后约 3 天”；禁止模型生成佩戴建议或替代医嘱，界面固定显示“依从性记录工具，不构成医疗建议”
- [ ] 模型只解释本机已算出的结果，不自由生成金额/日期/剂量

## L4 系统表面
- [ ] Live Activity：当前这副的佩戴计时与今日目标进度
- [ ] 控制中心控件：戴/摘一键打点，不打开 App 也能记
- [ ] 交互式小组件：点一下补记 15 分钟，或直接开始计时
- [ ] 本地通知：换副日前一晚与每日目标未达提醒

## 门禁（CI）
- [ ] ipa 解包 `grep -raq "AppIntent"` 命中
- [ ] ipa 解包 `grep -raq "AppleFMModule"` 命中（若启用本地模型）
- [ ] `plutil` 读 `NSUserActivityTypes` 非空
