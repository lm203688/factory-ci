# GestaCalc · 工程说明（v1）

纯 JS、零依赖、离线。无账号、无后端、无订阅、无网络请求。

## 运行

```bash
cd 代码
node --test test/gestation.test.js     # 30 / 30 通过
```

当前状态：**内核 30 条 golden 全绿**；三屏 UI 已接内核，尚未在真机/模拟器上跑过。

## 目录

```
App.js                 三屏：Setup（四种 dating）→ Today（当前孕周/分界）→ Timeline（关键日期，可分享）
app.json               由工厂写入（bundle com.lixing.gestacalc、ledger 设计系统）
src/gestation.js       计算内核（工厂 packages/kernel/gestation 同源）
src/shell/tokens.js    设计 token（本款用 ledger：浅底、暖色、卡片圆角 16）
src/manifest.json      立项事实（证据、四方法口径、AI 四件套、红线）
docs/立项摘要.md、docs/AI生态清单.md
test/gestation.test.js 30 条 golden 用例
```

## 三屏口径

- **Setup**：LMP（含 20–45 天周期校正）、受孕日、IVF day3/day5、超声（按孕龄或按 CRL/Hadlock）。算完显示预产期、方法说明、推算受孕日，可保存。
- **Today**：当前孕周（如 21w4d）、距预产期天数、孕周进度条、孕期分段、ACOG 分类；41w 之后给“分界线只差一天”的提醒。
- **Timeline**：受孕（估）/ 14w / 24w / 28w / 37w / 39w / 41w / 42w 八个节点，可一键分享给伴侣。

## 仍需验证

1. 真机或模拟器跑通三屏（当前只有语法与内核证据）。
2. 低端机上面板滚动与键盘遮挡。
3. 分享文案在 iOS 分享面板的截断情况。
