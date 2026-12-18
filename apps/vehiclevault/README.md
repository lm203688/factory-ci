# VehicleVault 源码（唯一真源）

本目录已脱敏：仓库里的 bundle id / Team ID / App Group 全部是占位值或从环境变量推导。
直接把本目录推公开是安全的；但**本地要出真包**，必须先注入真实标识，否则 prebuild 会得到 `com.example.vehiclevault`，签名会报 profile 不匹配。

## 本地/CI 构建前必设

```powershell
$env:VV_BUNDLE_ID         = "com.lixing.vehiclevault"      # 或 BUNDLE_ID
$env:VV_WIDGET_BUNDLE_ID  = "com.lixing.vehiclevault.widget"
$env:VV_APP_GROUP         = "group.com.lixing.vehiclevault"
$env:VV_TEAM_ID           = "98KA35Y747"                   # 或 TEAM_ID
```

- 读取顺序见 `app.config.js`：`VV_BUNDLE_ID` → `BUNDLE_ID`；`VV_TEAM_ID` → `TEAM_ID`。
- `plugins/withWidget.cjs` 用同一套变量推导 widget bundle id / entitlements / `DEVELOPMENT_TEAM`。
- 归档签名还需 `VV_PROFILE_MAIN` / `VV_PROFILE_WIDGET`（App Store 描述文件，含 App Groups）。
- 公开镜像仓：`lm203688/vv-ci`（同名 workflow 用 `vars.VV_*` + Secrets）。旧仓 `lm203688/vv-check` 已 private。

## 常用命令

```powershell
npm ci --legacy-peer-deps
npx expo prebuild --platform ios --clean --non-interactive
node --test test/due.test.js test/ai.test.js test/ai-request.test.js
```

## 提醒

- `src/notify.js` 里通知必须带 `sound: 'default'`，`sound: null` 会让 `scheduleNotificationAsync` 全部失败。
- 小组件数据走 App Group `group.<bundleId>`（扩展侧自动去掉 `.widget` 后缀回推）。
