# aios · 原生意图层模板包

把「App Intents + AppEntity + 小组件 + Foundation Models」四件套做成可复用模板，新 App 生成一次即带齐，不再逐款手抄。

## 一条命令接入

```powershell
cd C:\Users\Administrator\Desktop\AppGallery\工厂\packages\aios
node tools/gen-aios.mjs --slug <slug>            # 生成并登记
node tools/gen-aios.mjs --slug <slug> --check    # 只预览实体/意图数量
```

以 `项目/<slug>/代码/src/manifest.json` 的 `aiSurfaces` 为唯一输入：`intents[].name` / `intents[].parameters` / `entities` / `category`。

生成物（落进 `项目/<slug>/代码/`）：

| 路径 | 作用 |
|---|---|
| `targets/appintents/<App>Intents.swift` | 每个 entity 一个 `AppEntity` + `EntityQuery`；每条 intent 一个 `AppIntent`（参数写进 App Group 再打开 App）；外加 `LastResultIntent` 读上一次结果；`AppShortcutsProvider` 两条短语 |
| `targets/widget/AiosWidget.swift` | 通用小组件，只读 `aios.result` JSON `{title,value,caption}`，small/medium |
| `modules/aios-shared/` | App Group 桥：`setResult` / `setPending` / `takePending` / `clearResult`，写完刷新 WidgetCenter |
| `modules/applemf/` | Foundation Models 桥（已有则跳过），不可用时返回 null 不抛 |
| `plugins/withAppIntents.cjs` | 把 targets/appintents 注入主 target（幂等） |
| `plugins/withWidget.cjs` | 新建扩展 target `AiosWidget`、写 Info.plist 与 entitlements、Copy Files 嵌进主 App |
| `src/aios.js` | JS 侧 re-export，App 里 `import { publishResult, takePending } from './src/aios'` |
| `app.json` | 自动登记两个 plugin（跟随项目已有写法，顶层或 `expo` 内） |

## App 侧约定（7 款已接：VaxPlan / SaltMath / BakeMath / OvertimeExact / GestaCalc / ZoneExact / TrayExact）

1. **启动消费一次**：`takePending()` 拿 `{intent, params}`，按 `intent` 名把参数落到对应屏的 state，然后 `setTab(...)`。
2. **结果回写**：当前屏主结果变化时，防抖 800ms 调 `publishResult({title, value, caption})`。打字过程中不刷小组件。
3. **不做第二套计算**：Intent 只负责带参数开门，算术仍走内核，保证内外一套口径。

批 1 四款的接线口径：

| App | Intent → 落点 | 小组件写什么 |
|---|---|---|
| OvertimeExact | `LogShift` 填 start/end/休息分钟→Shifts 屏；`CheckPay` 填结算区间→Pay 屏；`AuditPaycheck` 填区间与实发→Audit 屏 | 本周应付金额 |
| GestaCalc | `DueDate`(LMP+周期) / `IvfDue`(移植日+胚胎日) 直接算出预产期建档案；`GestationalAge`(给预产期) 按今天出孕周 | 预产期 + 今天孕周 |
| ZoneExact | `MeetingTime`→换算屏；`OverlapWindow`→重叠屏；`RecurringDst`→周期屏 | 当前屏的关键数字（重叠分钟 / 周会首场时间 / 锚点城市钟点） |
| TrayExact | `LogWear` 预填起止时间→佩戴屏；`CheckAdherence` 设目标→今天屏；`NextTray` 设起始日与间隔→方案屏 | 今天已戴小时数 + 达成率 |

已知缺口：ZoneExact 状态不落盘（换算器不需要历史）；其余六款都有本地持久化。

## 边界与仍未验证的部分

- `withWidget.cjs` 的 pbxproj 注入手法与 PartFit / VehicleVault 一致，但**本机（Windows）无法编译**；生成的 Swift 也**未经 swiftc 验证**。首次构建必须走 CI，并在日志里确认 `AiosShared` / `AppleFM` 两个 pod 真的装上（pod install 记录里能看到才算进包）。
- `EntityQuery.entities(for:)` 目前按 id 回填占位实体，`suggestedEntities()` 返回空 —— 已声明、未接业务数据。要真正让 Siri 选中「豆豆」这类实体，得把 pets / tanks 的快照写进 App Group 再读出来。
- 签名：归档时用 `AIOS_PROFILE_MAIN` / `AIOS_PROFILE_WIDGET` / `AIOS_TEAM_ID` 注入描述文件；不设则走自动签名。
- 控制中心控件、锁屏实时活动只在 manifest 的 `surfaces` 里声明，Swift 里还没有对应实现。

## 坑

- 本机 `fs.cpSync` 触发过 Node 崩溃（exit 0xC0000409），已改成 readdir + copyFileSync 递归复制。
- `EntityQuery` 结构体必须带 `@available(iOS 16.0, *)`，否则引用 iOS 16 API 的实体类会编译失败。
- `targets/widget` 必须恰好 1 个 `.swift`，否则插件直接抛错。
