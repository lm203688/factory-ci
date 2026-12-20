# ChipMath AI 生态清单

## 1. App Intent（含 AppEntity）
| Intent | 参数 | 用途 |
|---|---|---|
| SpeedsIntent | sfm / diameterIn / flutes / chipLoadIn | 语音给切削参数，打开 App 直接落到转速页 |
| TapDrillIntent | size / pitch / mode | 语音问底孔，打开 App 落到螺纹页 |
| LastResultIntent | — | 不打开 App 读出上一次结果 |

实体：`MaterialEntity`（材料名与推荐线速度区间）。当前 `suggestedEntities` 为空实现，Siri 还不能按材料名选择；路线是下一步把材料快照写进 App Group。

参数只写进 App Group 的 `aios.pending`，App 启动 `takePending()` 消费一次，算仍然走 JS 内核，不产生第二套口径。

## 2. Spotlight 索引
索引项：材料 × 常用刀径的转速/进给结果、最近一次底孔结果；关键词包含 rpm、sfpm、ipm、tap drill、chip load。

## 3. Foundation Models（只解释，不计算）
把内核结果转成一句现场能照做的话："0.5 英寸三刃铝件：3056 rpm、45 ipm，切削力约 1238 lbf，悬伸 2 英寸挠度 2.9 thou，先按 80% 参数试切。"
禁止模型改数、禁止模型自行推算材料表。

## 4. 系统表面
- Widget：最近一次转速与进给
- 控制中心控件：一键打开转速/进给页
- 分享面板：把参数发给同组调机的人
- 锁屏实时活动：试切分段参数（50% / 80% / 全速）

## 5. 反馈闭环
离线可写、诊断包可预览、PF 编号回收；首版即上线（沿用既有模块）。
