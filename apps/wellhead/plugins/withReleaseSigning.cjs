/**
 * withReleaseSigning — 归档链路的两处硬约束，写在工程里而不是 workflow 里：
 * 1) 主 target 的 Release 配置：CODE_SIGN_STYLE=Automatic + 身份 "Apple Distribution"，
 *    避免 Xcode 在 generic/platform=iOS 上按 Apple Development 去申请 device profile
 *    （团队无注册设备时会直接报 "Your team has no devices ..."）。
 * 2) Podfile post_install：把所有 pod target 的 IPHONEOS_DEPLOYMENT_TARGET 抬到 16.0，
 *    否则 RN 生态里 13.4 的 podspec 在 Xcode 27（支持区间 15.0+）会直接 archive 失败。
 */
const { withXcodeProject, withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const MIN_TARGET = '16.0';

function withSigningConfig(config) {
  return withXcodeProject(config, (cfg) => {
    const proj = cfg.modResults;
    const bundleId = (config.ios && config.ios.bundleIdentifier) || '';
    const section = proj.pbxXCBuildConfigurationSection();
    let touched = 0;
    Object.keys(section).forEach((key) => {
      const entry = section[key];
      if (!entry || typeof entry !== 'object' || !entry.buildSettings) return;
      const bs = entry.buildSettings;
      const name = (entry.name || '').replace(/"/g, '');
      const pid = (bs.PRODUCT_BUNDLE_IDENTIFIER || '').replace(/"/g, '');
      if (pid !== bundleId) return;
      if (name && name !== 'Release') return;
      bs.CODE_SIGN_STYLE = 'Automatic';
      // 身份不要写死：CLI 已传 CODE_SIGN_STYLE=Automatic，写死 "Apple Distribution"
      // 会被 Xcode 判成 conflicting provisioning settings。身份交给自动签名决定。
      delete bs.CODE_SIGN_IDENTITY;
      touched += 1;
    });
    console.log(`[withReleaseSigning] distribution identity on ${touched} config(s) for ${bundleId}`);
    return cfg;
  });
}

function withPodfile(config) {
  return withDangerousMod(config, ['ios', async (cfg) => {
    const podfile = path.join(cfg.modRequest.platformProjectRoot, 'Podfile');
    if (!fs.existsSync(podfile)) return cfg;
    let src = fs.readFileSync(podfile, 'utf8');
    if (src.includes('IPHONEOS_DEPLOYMENT_TARGET') && src.includes('pods_project.targets.each')) {
      console.log('[withReleaseSigning] Podfile already patched');
      return cfg;
    }
    const block = `
    installer.pods_project.targets.each do |t|
      t.build_configurations.each do |c|
        c.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '${MIN_TARGET}'
      end
    end
`;
    const m = src.match(/post_install do \|installer\|[^\n]*\n/);
    if (!m) {
      console.log('[withReleaseSigning] no post_install block, leaving Podfile untouched');
      return cfg;
    }
    src = src.slice(0, m.index + m[0].length) + block + src.slice(m.index + m[0].length);
    fs.writeFileSync(podfile, src, 'utf8');
    console.log(`[withReleaseSigning] Podfile pods deployment target -> ${MIN_TARGET}`);
    return cfg;
  }]);
}

module.exports = function withReleaseSigning(config) {
  config = withSigningConfig(config);
  config = withPodfile(config);
  return config;
};
