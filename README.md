# 工厂：把"再做一款 App"压成一次装配

> 目标见 `../项目/规模化路线图-2026-12-09.md`：30–40 个 App 记录承载 200–300 个能力单元。
> 这个目录的职责只有一个——**让每一款新 App 都必须先过规则闸门，再用共享包装配出来**，不能靠手感现写。

## 目录

```
工厂/
  rules/立项闸门-v2.md      闸门的每一条都在代码里校验，不是口号
  manifests/                每款一个 manifest（= 立项档案的可执行版）
    overtimeexact.json      首款，已过闸门
    _negative-test.json     反例，用来证明闸门真的会拦
  packages/
    kernel/payroll/         纯函数内核包：src/overtime.js + test/overtime.test.js（48 条 golden）
    design/tokens.js        三套设计系统 dense / ledger / lite
    shell/AppShell.js       manifest 驱动的四屏外壳（工具切换、输入/结果/免责三段）
    aios/                   原生意图层模板包（App Intent / AppEntity / 小组件 / AppleFM），一条命令接入
      tools/gen-aios.mjs    node tools/gen-aios.mjs --slug <slug>，见该目录 README
  tools/scaffold.mjs        校验 manifest → 生成可构建 Expo 工程
  examples/overtimeexact/   装配产物（试跑用，不是交付物）
```

## 用法

```powershell
cd C:\Users\Administrator\Desktop\AppGallery\工厂
node tools/scaffold.mjs --manifest manifests/overtimeexact.json --out examples/overtimeexact   # 装配
node tools/scaffold.mjs --manifest manifests/xxx.json --check                                   # 只校验
```

正式装配省略 `--out`，默认落到 `项目/<slug>/代码/`。生成内容：`app.json`（bundle 与设计系统已写入）、`package.json`、`App.js/index.js`、`src/manifest.json`、内核与用例、`docs/立项摘要.md`、`docs/AI生态清单.md`。

## 已验过的两件事

1. **闸门通过样例**：OvertimeExact 一次通过，生成目录内 `node --test test/overtime.test.js` → 48/48。
2. **闸门拦得住**：反例 QuickCalc（$0、万能工具箱、3 个同名、壳意图 OpenApp、无数据资产、不排除大陆）被拦下 21 项，退出码 1。

## manifest 是什么

一款 App 的全部可执行事实：一句话用途、人群、价格、内核文件与用例数、市场证据（需求信号/差评原话/竞品定价/差异）、命名查重、独有数据资产、AI 四件套、4.3 红线声明。**写不满这个文件，就说明这款还没想清楚，不该开工。**

## 下一步（按优先级）

1. ~~`packages/aios`：抽成通用模板~~ 已完成（2026-12-09）：`node packages/aios/tools/gen-aios.mjs --slug <slug>` 生成 Swift/JS 并登记 plugin，VaxPlan / SaltMath / BakeMath 已接上；Swift 尚未编译，首次构建走 CI 核对 pod。
2. `packages/feedback`：把 pilotcalc 的 `src/feedback.js` 抽成共享包（PF 编号 + 诊断包导出）。
3. `tools/aso.mjs`：manifest 里的关键词串直接出 100 字符 ASO 草案并做 iTunes 查重（sleep 2s 节流）。
4. `tools/preflight.mjs`：提审前门禁——ipa 内 `AppIntent` / `AppleFMModule` 符号、图标无 alpha、截图尺寸、隐私政策 URL 可达。
