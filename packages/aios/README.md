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
| `targets/widget/AiosWidget.swift` | 通用小组件，只读 `aios.result` JSON `{title,value,caption}`，small/medium；Bundle 里顺带注册实时活动（`#if canImport(ActivityKit)` 兜底） |
| `targets/widget/AiosLiveActivity.swift` | 通用实时活动：锁屏卡片 + 灵动岛展开/收起/极简，只展示 `AiosLiveAttributes`，不算数 |
| `modules/aios-shared/` | App Group 桥：`setResult` / `setPending` / `takePending` / `clearResult` / `setSpotlight` / `syncLiveActivity` / `endLiveActivity`，所有方法统一过 `aiosDevicePublishEnabled` 闸门（模拟器整体短路） |
| `modules/aios-shared/ios/AiosActivityAttributes.swift` | Live Activity 数据契约 `AiosLiveAttributes{contextLabel; headline; progress; footnote; ready}`；权威副本由 `withWidget.cjs` 拷进扩展目录，主 App 与扩展共用一份源码 |
| `modules/applemf/` | Foundation Models 桥（已有则跳过），不可用时返回 null 不抛 |
| `plugins/withAppIntents.cjs` | 把 targets/appintents 注入主 target（幂等） |
| `plugins/withWidget.cjs` | 新建扩展 target `AiosWidget`、写 Info.plist 与 entitlements（写前自检 plist 标签配对）、拷 `*ActivityAttributes.swift` 进扩展、Copy Files 嵌进主 App |
| `src/aios.js` | JS 侧 re-export，App 里 `import { publishResult, takePending, syncLiveActivity } from './src/aios'` |
| `app.json` | 自动登记两个 plugin、补 `ios.infoPlist.NSSupportsLiveActivities`（跟随项目已有写法，顶层或 `expo` 内） |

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

## 实时活动（Live Activity）· 2026-12-31 下沉到模板

PourCure 上跑通的做法已通用化，新 App 生成即带：

- 字段契约 `AiosLiveAttributes`（`modules/aios-shared/ios/AiosActivityAttributes.swift`）：`contextLabel` + `ContentState{headline, progress, footnote, ready}`。只放算好的结论，不放算法。要加字段改这一处，`withWidget.cjs` 会把同一份源码拷进扩展，两端永不漂移。
- 视图 `targets/widget/AiosLiveActivity.swift`：锁屏卡片（小标题 / 大数值 / 进度条 / 脚注）+ 灵动岛四区与 compactLeading/trailing/minimal。不需要的产品直接删这个文件，`AiosWidget.swift` 的 Bundle 注册处有 `#if canImport(ActivityKit)` 兜底。
- 桥 `AiosShared.syncLiveActivity({contextLabel, headline, progress, footnote, ready})` / `endLiveActivity()`：`#available(iOS 16.2)` + 模拟器闸门双保险；读字段时兼容早期命名（`pourName`/`stripLabel`/`targetHours`/`accumulatedHours`），把模板覆盖到老项目也不会把已有实时活动变成空白。
- `app.json` 的 `ios.infoPlist.NSSupportsLiveActivities` 由 `gen-aios` 自动补（只加不改）。
- 验收口径：`verify_ipa.py --ext <WidgetTarget> --plist-key NSSupportsLiveActivities --symbol syncLiveActivity` 必须 PASS 才能挂版本（§38 的发布闸门）。

## 边界与仍未验证的部分

- `withWidget.cjs` 的 pbxproj 注入手法与 PartFit / VehicleVault 一致，但**本机（Windows）无法编译**；生成的 Swift 也**未经 swiftc 验证**。首次构建必须走 CI，并在日志里确认 `AiosShared` / `AppleFM` 两个 pod 真的装上（pod install 记录里能看到才算进包），以及日志里出现 `[withWidget] AiosWidget target added ... swifts=2`。
- 实时活动的**画面**本机无法目检：模拟器没有 App Group 容器与实时活动宿主（`aiosDevicePublishEnabled=false` 整体短路），只能靠真机或 TestFlight 看锁屏/灵动岛。首次务必在真机上确认一次。
- `EntityQuery.entities(for:)` 目前按 id 回填占位实体，`suggestedEntities()` 返回空 —— 已声明、未接业务数据。要真正让 Siri 选中「豆豆」这类实体，得把 pets / tanks 的快照写进 App Group 再读出来。
- 签名：归档时用 `AIOS_PROFILE_MAIN` / `AIOS_PROFILE_WIDGET` / `AIOS_TEAM_ID` 注入描述文件；不设则走自动签名。
- 控制中心控件（ControlWidget）只在 manifest 的 `surfaces` 里声明，Swift 里还没有对应实现。

## 坑

- 本机 `fs.cpSync` 触发过 Node 崩溃（exit 0xC0000409），已改成 readdir + copyFileSync 递归复制。
- `EntityQuery` 结构体必须带 `@available(iOS 16.0, *)`，否则引用 iOS 16 API 的实体类会编译失败。
- `targets/widget` 允许多个 `.swift`（实时活动是第二个），但**不能为空**；扩展目录里除 `*Widget.swift`/`*LiveActivity.swift` 之外还会多一份 `*ActivityAttributes.swift`（由插件从 modules 拷入，不要手写第二份）。
- `gen-aios` 的 `modules/*/ios` 只**补缺失文件**，不再整目录覆盖：老项目里改过的原生实现（自带字段名的 Attributes、加了业务桥的 module）不会被模板冲掉。
- 扩展 Info.plist 里 `</key>` 写错会让构建报 `PropertyListConversionError error 2`，错误信息不指向具体行；插件现在写盘前自检标签配对，别删这段。

## 实时活动在模拟器里也能出画面（2026-12-31）

- 原先模板把 `syncLiveActivity` / `endLiveActivity` 和 UserDefaults 一起挂在 `aiosDevicePublishEnabled` 下，模拟器里恒 false，导致 CI 截图巡演永远拍不到锁屏 / 灵动岛，只能等真机。
- 现在拆成两道闸：`aiosDevicePublishEnabled`（App Group / WidgetCenter，模拟器仍关，因为没有容器会 abort）与 `aiosLiveActivityEnabled`（恒 true，ActivityKit 不需要容器，内部再用 `ActivityAuthorizationInfo().areActivitiesEnabled` 兜底）。
- 用法：`shots.yml` 带 `live_probe=true` 跑一次，巡演结束后会把 App 顶到后台并抓 `live01-home.png`（灵动岛 compact）/ `live02-lock.png`（锁屏，simctl 没有 lock 命令，靠 notify 尽力而为）。

## 锁屏卡片的像素目检（card-render）

模拟器里 `Activity.request` 能成功、日志能证明活动是 active，但 `simctl` 截不到锁屏卡片和灵动岛的像素（`simctl` 没有 lock 子命令，runner 上的 GUI 锁屏又被 TCC 挡死）。所以要「看长什么样」只能换路子：把卡片的内容视图当成普通 SwiftUI 视图，在 macOS 上渲染成 PNG。

- 要求：卡片内容抽成**纯 SwiftUI 视图**（只吃标量参数，放在 `#if os(iOS) && canImport(ActivityKit)` 闸门之外），iOS 侧再包一层读 `ActivityViewContext` 的壳。
- 闸门必须写 `os(iOS) && canImport(...)`，不能只写 `canImport`：macOS 26 的 SDK 里 ActivityKit 也能 import，只写 canImport 会在 macOS 上把 `DynamicIsland` 那一套一起编进来然后报错。
- 跑法：`gh workflow run card-render.yml -f slug=<slug>`（默认 macos-26，起得快；macos-15 这个号常排 15 分钟还被取消）。产物是 `00-control` + 各状态卡片 PNG。
- 渲染口径：宽度按锁屏卡片真实占位（361pt），高度取视图的 fitting size —— 写死高度会把底行裁掉，误报"截断"。用 `NSHostingView` + `cacheDisplay`，**不要用 ImageRenderer**：它会把 `ProgressView` 画成黄条加禁止符号的占位块。
- 别指望它证明系统集成：这套图没有壁纸、没有系统卡片材质、没有灵动岛。系统那一半靠 ActivityKit 日志，像素这一半靠这张图，两者合起来才是完整证据。

## iOS 侧编译的秒级闸门（ios-typecheck，2026-12-31）

- 为什么：`build.yml` 的 compile 跑在 `macos-15` 池（晚高峰经常排 10 分钟以上、甚至 15 分钟排队后被取消），只改了 widget/LiveActivity 的 Swift 时没必要等整套 expo prebuild + pod install。
- 跑法：`gh workflow run ios-typecheck.yml -f slug=<slug>`（默认 macos-26）。它只做一件事：`xcrun swiftc -typecheck -sdk <iphonesimulator sdk> -target arm64-apple-ios17.0-simulator` 过三个文件 —— `modules/aios-shared/ios/*ActivityAttributes.swift` + `targets/widget/*.swift`。
- 起起来后只要 ~25 秒（2026-12-31 pourcure：run 52996777630，Xcode 26.6 / iPhoneSimulator26.5 SDK，`TYPECHECK OK`，无警告）。排队仍看免费的 macOS 池脸色：那天两次 15 分钟内没分到机器被取消，第三次排 11 分钟才起。
- 覆盖：`#if os(iOS) && canImport(ActivityKit)` 那一支在 iOS SDK 下是真编的（DynamicIsland / ActivityViewContext 都过）。不覆盖：expo 生成的工程、pod、签名 —— 那是 build.yml 的活。
