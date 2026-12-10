# ZoneExact · 工程说明（v1 骨架）

- Bundle：`com.lixing.zoneexact` ｜ 类别 Productivity ｜ $3.99 一次性买断 ｜ 设计系统 dense
- 内核：`src/zone.js`（从 `工厂/packages/kernel/timezone/src/zone.js` 装配），30 条 golden 用例
- 门禁：`node tools/scaffold.mjs --manifest manifests/zoneexact.json --check` 已通过（2026-12-09）

## 三屏口径

1. **Convert** — 选锚点城市 + 输入日期与时刻，列出 4 城本地时间与偏移；DST 空洞/重叠会在标题栏显式说明处理方式（顺移 / 取较早），不静默给一个数。
2. **Overlap** — 每城工作时段（本地墙钟），扫描 3 天，输出共同可开会窗口与各自本地起止；无解时明确说“无窗口”，不四舍五入出一个假窗口。
3. **Recurring** — 指定每周星期几 + 本地时刻，列出 6 次发生的各城时间；锚点城市全年 DST 切换点单列。

## 已验证

- `node --test test/zone.test.js` → **30/30**（偏移/空洞/重叠/切换点/周期会议跨 DST/重叠窗口/缩写歧义）
- `App.js` 通过 Babel JSX 语法校验

## 仍需验证（未做，别当已验收）

- 真机或模拟器渲染（Windows 无 iOS 模拟器，需走 EAS/CI）
- 原生意图层：`MeetingTimeIntent` / `OverlapWindowIntent` / `RecurringDstIntent` 的 Swift 实现、CityEntity 进 AppEntity、Spotlight 索引、Widget、控制中心控件
- 图标、构建上传、截图、ASC 建档与提审
- `工厂/packages/aios` 仍为空，本轮未接原生层

## 已知取舍

- v1 用设备本机 ICU 的 tzdata（与系统同步更新），未内置独立历史规则表；若要锁定历史日期版本，需冻结 tzdata 并在 manifest 记录版本号。
- 城市列表内置 4 个，未接城市搜索；IANA 全量表属后续。
