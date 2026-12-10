# TrayExact · 工程说明（v1 骨架）

- Bundle：`com.lixing.trayexact` ｜ 类别 Health & Fitness ｜ $4.99 一次性买断 ｜ 设计系统 ledger
- 内核：`src/aligner.js`（从 `工厂/packages/kernel/aligner/src/aligner.js` 装配），30 条 golden 用例
- 门禁：`node tools/scaffold.mjs --manifest manifests/trayexact.json --check` 已通过（2026-12-09）
- 改名记录：工作名 AlignTrack 因 App Store 已有近名「Aligner Track」弃用，改用 TrayExact（精确同名 0，近似命中均为餐饮托盘类无关应用）

## 三屏口径

1. **Today** — 今日佩戴小时数（一位小数）+ 达标百分比 + 进度条 + 距本地午夜剩余时长 + 连续达标天数；再列最近 7 天逐日进度与 7 日均值。
2. **Wear log** — 日期 + 起止时刻加一段佩戴；结束早于开始按跨午夜处理；列出全部段与时长。
3. **Plan** — 起始日 + 每副天数 + 总副数 → 当前第几副、下次更换日期与预计完成日；依从率不足 100% 时把完成日顺延并标出顺延天数；首屏固定免责声明。

## 已验证

- `node --test test/aligner.test.js` → **30/30**（DST 23/25 小时日、跨午夜切分、闰年、月末、换副日算术、漂移重锚、依从顺延）
- `App.js` 通过 Babel JSX 语法校验

## 仍需验证（未做，别当已验收）

- 真机或模拟器渲染（Windows 无 iOS 模拟器，需走 EAS/CI）
- 佩戴计时的后台存活：当前 v1 只支持手动补录区间，未做“开始/暂停”实时计时与 Live Activity
- 原生意图层：`LogWearIntent` / `CheckAdherenceIntent` / `NextTrayIntent`、TrayEntity/AppEntity、Spotlight、交互式小组件、控制中心控件、本地通知
- 图标、构建上传、截图、ASC 建档与提审
- 数据持久化：当前仅内存态（未接 AsyncStorage），关掉 App 数据即丢，提审前必须补

## 已知取舍

- 手动输入起止时刻的用户成本高于一键打点；下一版必须先做控制中心控件与小组件按钮，否则日活会塌。
- 完成日顺延是线性估算（按 7 日均值），不是临床模型，界面已写明。
