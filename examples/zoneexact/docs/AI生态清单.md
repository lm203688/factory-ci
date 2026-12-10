# ZoneExact · 提审前 AI 生态核对清单

> 由工厂按 manifest 生成，逐项打勾才能提审。缺任一项按“仓库有、包里没有”处理，直接驳回。

## L1 意图层
- [ ] `MeetingTimeIntent`（参数：city, date, hour, minute）— 一句话：纽约 12 月 14 日上午 9 点，对应上海几点
- [ ] `OverlapWindowIntent`（参数：cities, fromDate, toDate, workStartHour, workEndHour）— 一句话：找上海、伦敦、纽约这三地本周的工作时间重叠段
- [ ] `RecurringDstIntent`（参数：city, weekday, hour）— 一句话：我每周一早上九点的会，到十一月会不会错点

## L1.5 参数化
- [ ] `CityEntity` 进 AppEntity，字段可被 Siri 自然语言填参
- [ ] `MeetingEntity` 进 AppEntity，字段可被 Siri 自然语言填参

## L2 语义索引
- [ ] Spotlight IndexedEntity（只索引元数据，不索引敏感正文）

## L3 本地模型
- [ ] Foundation Models 职责边界：只把内核算出的偏移、切换日期与重叠区间转成一句人话，例如“因为纽约 11 月 1 日回拨一小时，这次会议在你的时间上晚一小时”；禁止模型自行推算时区或改写时间
- [ ] 模型只解释本机已算出的结果，不自由生成金额/日期/剂量

## L4 系统表面
- [ ] Widget：下一次周期会议的本地倒计时
- [ ] 控制中心控件：把当前时刻一键换算到最常用城市
- [ ] 分享面板：生成带各参会者本地时间与偏移的会议文案
- [ ] 快捷指令：把分享文案写入日历事件（可选权限）

## 门禁（CI）
- [ ] ipa 解包 `grep -raq "AppIntent"` 命中
- [ ] ipa 解包 `grep -raq "AppleFMModule"` 命中（若启用本地模型）
- [ ] `plutil` 读 `NSUserActivityTypes` 非空
