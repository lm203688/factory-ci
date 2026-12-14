/**
 * 通用 WidgetKit 扩展插件（把 PartFit / VehicleVault 已验证的做法参数化）。
 *
 * 做的事：
 *  1. 把 targets/widget/*.swift 复制进 ios/<TargetName>/，写扩展 Info.plist 与 entitlements
 *  2. 在 pbxproj 新建 app_extension target，编译 swift 并通过 Copy Files(PlugIns) 嵌进主 App
 *  3. 主 App 与扩展都写 com.apple.security.application-groups（group.<bundleId>）
 *
 * 用法（app.json）：
 *   ["./plugins/withWidget", { "targetName": "AiosWidget", "displayName": "Latest result" }]
 *
 * 归档签名需要两份描述文件，通过环境变量注入（不设则走自动签名）：
 *   AIOS_PROFILE_MAIN / AIOS_PROFILE_WIDGET / AIOS_TEAM_ID
 */
const fs = require('fs');
const path = require('path');
const { withXcodeProject, withDangerousMod } = require('expo/config-plugins');

const DEFAULT_TARGET = 'AiosWidget';
const DEFAULT_DISPLAY = 'Latest result';

function identifiers(config, targetName) {
  const appBundle =
    (config.ios && config.ios.bundleIdentifier) || process.env.AIOS_BUNDLE_ID || 'com.example.app';
  const widgetBundle = process.env.AIOS_WIDGET_BUNDLE_ID || `${appBundle}.widget`;
  const appGroup = process.env.AIOS_APP_GROUP || `group.${appBundle}`;
  const teamId = process.env.AIOS_TEAM_ID || (config.ios && config.ios.appleTeamId) || '';
  return { appBundle, widgetBundle, appGroup, teamId, targetName };
}

const entitlementsXml = (appGroup) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>com.apple.security.application-groups</key>
  <array>
    <string>${appGroup}</string>
  </array>
</dict>
</plist>
`;

const widgetInfoPlist = (displayName) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>$(DEVELOPMENT_LANGUAGE)</string>
  <key>CFBundleDisplayName</key>
  <string>${displayName}</string>
  <key>CFBundleExecutable</key>
  <string>$(EXECUTABLE_NAME)</string>
  <key>CFBundleIdentifier</key>
  <string>$(PRODUCT_BUNDLE_IDENTIFIER)</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>$(PRODUCT_NAME)</string>
  <key>CFBundlePackageType</key>
  <string>XPC!</string>
  <key>CFBundleShortVersionString</key>
  <string>$(MARKETING_VERSION)</string>
  <key>CFBundleVersion</key>
  <string>$(CURRENT_PROJECT_VERSION)</string>
  <key>NSExtension</key>
  <dict>
    <key>NSExtensionPointIdentifier</key>
    <string>com.apple.widgetkit-extension</string>
  </dict>
</dict>
</plist>
`;

function copySources(config, ids, displayName) {
  return withDangerousMod(config, [
    'ios',
    async (cfg) => {
      const root = cfg.modRequest.projectRoot;
      const srcDir = path.join(root, 'targets', 'widget');
      if (!fs.existsSync(srcDir)) throw new Error('[withWidget] 缺少 targets/widget 目录');
      const dstDir = path.join(root, 'ios', ids.targetName);
      fs.mkdirSync(dstDir, { recursive: true });
      const swift = fs.readdirSync(srcDir).filter((f) => f.endsWith('.swift'));
      if (swift.length !== 1) {
        throw new Error(`[withWidget] targets/widget 必须恰好 1 个 .swift，实际：${swift.join(', ')}`);
      }
      fs.copyFileSync(path.join(srcDir, swift[0]), path.join(dstDir, swift[0]));
      const entitlements = entitlementsXml(ids.appGroup);
      fs.writeFileSync(path.join(dstDir, `${ids.targetName}-Info.plist`), widgetInfoPlist(displayName));
      fs.writeFileSync(path.join(dstDir, `${ids.targetName}.entitlements`), entitlements);

      const appName = cfg.modRequest.projectName || config.name || 'App';
      const appDir = path.join(root, 'ios', appName);
      if (fs.existsSync(appDir)) {
        fs.writeFileSync(path.join(appDir, `${appName}.entitlements`), entitlements);
      }
      return cfg;
    },
  ]);
}

function eachBuildSetting(proj, targetUuid, fn) {
  const targets = proj.pbxNativeTargetSection();
  const listId = targets[targetUuid].buildConfigurationList;
  const list = proj.pbxXCConfigurationList()[listId];
  const configs = proj.pbxXCBuildConfigurationSection();
  for (const c of (list.buildConfigurations || []).map((x) => x.value)) {
    if (configs[c] && configs[c].buildSettings) fn(configs[c].buildSettings, configs[c].name);
  }
}

module.exports = function withWidget(config, props = {}) {
  const targetName = (props && props.targetName) || DEFAULT_TARGET;
  const displayName = (props && props.displayName) || DEFAULT_DISPLAY;
  const appName = config.name || 'App';
  const marketingVersion = config.version || '1.0.0';
  const buildNumber = (config.ios && config.ios.buildNumber) || '1';
  const ids = identifiers(config, targetName);
  const profileMain = process.env.AIOS_PROFILE_MAIN || '';
  const profileWidget = process.env.AIOS_PROFILE_WIDGET || '';
  config = copySources(config, ids, displayName);

  return withXcodeProject(config, (cfg) => {
    const proj = cfg.modResults;
    if (proj.pbxTargetByName(targetName)) return cfg;

    const appTarget = proj.getFirstTarget();
    const created = proj.addTarget(targetName, 'app_extension', targetName, ids.widgetBundle);
    const targetUuid = created.uuid;

    const dstDir = path.join(cfg.modRequest.projectRoot, 'ios', targetName);
    const swiftFiles = fs
      .readdirSync(dstDir)
      .filter((f) => f.endsWith('.swift'))
      .map((f) => `${targetName}/${f}`);
    proj.addBuildPhase(swiftFiles, 'PBXSourcesBuildPhase', 'Sources', targetUuid);

    eachBuildSetting(proj, targetUuid, (bs) => {
      Object.assign(bs, {
        CODE_SIGN_ENTITLEMENTS: `"${targetName}/${targetName}.entitlements"`,
        CURRENT_PROJECT_VERSION: `"${buildNumber}"`,
        GENERATE_INFOPLIST_FILE: 'NO',
        INFOPLIST_FILE: `"${targetName}/${targetName}-Info.plist"`,
        IPHONEOS_DEPLOYMENT_TARGET: '"17.0"',
        MARKETING_VERSION: `"${marketingVersion}"`,
        PRODUCT_BUNDLE_IDENTIFIER: `"${ids.widgetBundle}"`,
        SWIFT_VERSION: '"5.0"',
        TARGETED_DEVICE_FAMILY: '"1,2"',
        APPLICATION_EXTENSION_API_ONLY: 'YES',
        LD_RUNPATH_SEARCH_PATHS:
          '"$(inherited) @executable_path/Frameworks @executable_path/../../Frameworks"',
      });
      if (ids.teamId) bs.DEVELOPMENT_TEAM = `"${ids.teamId}"`;
      if (profileWidget) {
        Object.assign(bs, {
          CODE_SIGN_STYLE: 'Manual',
          CODE_SIGN_IDENTITY: '"Apple Distribution"',
          PROVISIONING_PROFILE_SPECIFIER: `"${profileWidget}"`,
        });
      }
    });

    eachBuildSetting(proj, appTarget.uuid, (bs) => {
      bs.CODE_SIGN_ENTITLEMENTS = `"${appName}/${appName}.entitlements"`;
      if (profileMain) {
        Object.assign(bs, {
          CODE_SIGN_STYLE: 'Manual',
          CODE_SIGN_IDENTITY: '"Apple Distribution"',
          PROVISIONING_PROFILE_SPECIFIER: `"${profileMain}"`,
        });
      }
    });

    return cfg;
  });
};
