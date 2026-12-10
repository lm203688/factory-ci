# OvertimeExact · 工程说明（v1）

纯 JS、零依赖、离线。无账号、无后端、无订阅、无网络请求。

## 运行

```bash
cd 代码
node --test test/overtime.test.js test/dates.test.js   # 58 / 58 通过
```

当前状态：**内核 48 条 + 日期时长 10 条 = 58 / 58 通过**；四屏 UI 已接内核，尚未在真机/模拟器上跑过。

## 目录

```
App.js                   四屏主流程（Job / Shifts / Pay / Audit），由工厂 manifest 驱动生成后再定制
app.json                 由工厂写入（bundle com.lixing.overtimeexact、dense 设计系统）
src/overtime.js          计算内核（唯一真相来源，工厂 packages/kernel/payroll 同源）
src/dates.js             日期/时长纯函数（跨月、跨年、跨午夜）
src/store.js             本机存储（AsyncStorage 单键快照）
src/shell/{AppShell,tokens}.js  工厂共享外壳与三套设计 token（本款只用 tokens）
src/manifest.json        立项事实（价格、证据、AI 四件套、红线）
docs/立项摘要.md、docs/AI生态清单.md
test/overtime.test.js    48 条 golden 用例
test/dates.test.js       10 条日期边界用例
```

## 四屏口径

- **Job**：时薪 / 辖区 / 工作周起始日 / 夜班与周末津贴 / 奖金 / 已付溢价；长按删档案。
- **Shifts**：日期、起止（end ≤ start 自动跨午夜）、无薪休息、夜班标记；长按删班次。
- **Pay**：选区间 → 内核算加权常规费率、日/周溢价、已付抵扣、应得总额，并按周列明细。
- **Audit**：输入工资单税前总额 → 与应得比对，输出 match / underpaid / overpaid 与差额。

## 仍需验证（不算完成）

1. 真机或模拟器跑通四屏（当前只有语法与内核层证据）。
2. 长列表、键盘遮挡、SafeArea 在 iPhone 6.9" 上的实际表现。
3. 「延迟显示的差额说明」是否符合审核对 2.1 完整性要求的表述。

## API

```js
const { computePayroll, reconcilePay } = require('./src/overtime.js');

const result = computePayroll([shift, ...], job);
// result.totals = { hours, straight, differentialPay, bonus, regularRate,
//                   premiumDaily, premiumWeekly, premiumCredit, premium, due }
// result.weeks  = 每周（或 8/80 的 14 天周期）明细，含 dayHours

reconcilePay(result.totals.due, stubGross);
// { expected, stub, diff, status: 'match' | 'underpaid' | 'overpaid' }
```

### shift

```js
{
  date: '2026-12-07',      // 本地墙钟日期
  start: '22:00',
  end: '06:00',            // end <= start 视为跨午夜
  unpaidMinutes: 30,
  tags: ['night'],         // 与 job.differentials 对应
  durationMinutes: 420     // 可选：覆盖钟面时长（夏令时跳变日用）
}
```

### job

```js
{
  rate: 20,
  jurisdiction: 'federal' | 'CA' | 'AK' | 'NV' | 'CO' | 'hospital880' | 'custom',
  workweekStart: 1,             // 0=周日，1=周一
  differentials: { night: 2, weekend: 1 },
  bonusPerPeriod: 0,            // 非自由裁量奖金，摊入常规费率
  otPremiumAlreadyPaid: 0,      // 已付加班溢价抵扣
  minWage: 12,                  // 仅 NV 用：时薪 < 1.5×最低工资才触发日加班
  custom: { dailyThresholdHours, dailyMultiplier, weeklyThresholdHours, weeklyMultiplier, periodThresholdHours }
}
```

## 已覆盖规则

| 辖区 | 日规则 | 周/周期规则 |
|---|---|---|
| federal | — | > 40 小时 × 1.5 |
| CA | > 8 小时 × 1.5、> 12 小时 × 2、连续第 7 天 首 8 小时 1.5 / 超出 2 | > 40 小时 × 1.5（扣除已按日付过溢价的工时，不重复计） |
| AK | > 8 小时 × 1.5 | > 40 小时 × 1.5 |
| NV | > 8 小时 × 1.5（仅时薪 < 1.5× 最低工资时） | > 40 小时 × 1.5 |
| CO | > 12 小时 × 1.5 | > 40 小时 × 1.5 |
| hospital880 | 单日 > 8 小时 × 1.5 | 14 天 > 80 小时 × 1.5 |
| custom | 自定义日阈值与倍数 | 自定义周阈值与倍数 |

溢价一律按**加权常规费率**计算：常规费率 = （基础工时工资 + 津贴 + 非自由裁量奖金）÷ 总工时。

## 已知边界（v1 明确不做，写进免责）

1. **夏令时**：不做时区库推算，遇到跳变日用 `durationMinutes` 显式传实际工作时长。
2. **8/80**：调用方一次传入一个 14 天周期；跨周期边界需上层切分。
3. **加州 2 倍与已付溢价抵扣同时出现**时，抵扣按总溢价封顶，不做逐时逐段抵扣。
4. 只覆盖 6 个辖区 + 自定义；其余州不做，避免规则表出错。
5. 不做税务代扣、不做工资单 OCR。
