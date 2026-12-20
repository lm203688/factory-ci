# ConduitMath AI 生态清单

## 1. App Intent（含 AppEntity）
| Intent | 参数 | 用途 |
|---|---|---|
| OffsetIntent | rise / theta | 语音报抬高与角度，打开 App 直接落到 Offset 页并算好两道记号 |
| StubIntent | target | 语音报目标 stub 长度，打开 App 落到 Stub 页算记号 |
| LastMarkIntent | — | 不打开 App 读出上一次记号结果 |

实体：`ConduitSizeEntity`（管规格）。当前 `suggestedEntities` 为空实现，Siri 还不能按规格名选择；路线是下一步把规格快照写进 App Group。

参数只写进 App Group 的 `aios.pending`，App 启动 `takePending()` 消费一次，算仍然走 JS 内核，不产生第二套口径。

## 2. Spotlight 索引
索引项：常用规格 × 常用角度的记号间距与收缩量、最近一次 stub 记号；关键词包含 offset、saddle、stub、take up、conduit。

## 3. Foundation Models（只解释，不计算）
把内核结果转成一句现场能照做的话："1/2 EMT、30 度、抬高 10 英寸：两道记号相距 20 英寸，整条短 2.68 英寸，第一道记号后留 17.32 英寸。"
禁止模型改数、禁止模型替用户选角度、禁止模型声称结果满足规范。

## 4. 系统表面
- Widget：最近一次记号位置
- 控制中心控件：一键打开 Offset 页
- 分享面板：把记号发给同组施工的人
- 锁屏实时活动：一条 run 的分段记号清单

## 5. 反馈闭环
离线可写、诊断包可预览、PF 编号回收；首版即上线（沿用既有模块）。
