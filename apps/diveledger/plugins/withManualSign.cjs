/**
 * withManualSign — 给主 App target 写手动签名（Distribution + 指定 profile UUID）。
 * 用途：不含 Widget 的 App（或 widget 暂缓）也能在 CI 用 per-app profile 归档。
 * 依赖环境变量：AIOS_PROFILE_MAIN（profile UUID）、AIOS_TEAM_ID。
 */
const { withXcodeProject } = require('@expo/config-plugins');

module.exports = function withManualSign(config) {
  return withXcodeProject(config, (cfg) => {
    const proj = cfg.modResults;
    const profile = process.env.AIOS_PROFILE_MAIN || '';
    const team = process.env.AIOS_TEAM_ID || '';
    const bundleId =
      (config.ios && config.ios.bundleIdentifier) || process.env.AIOS_BUNDLE_ID || '';
    if (!profile) {
      console.log('[withManualSign] no AIOS_PROFILE_MAIN, leaving signing untouched');
      return cfg;
    }
    const section = proj.pbxXCBuildConfigurationSection();
    let touched = 0;
    Object.keys(section).forEach((key) => {
      const entry = section[key];
      if (!entry || typeof entry !== 'object' || !entry.buildSettings) return;
      const bs = entry.buildSettings;
      const pid = (bs.PRODUCT_BUNDLE_IDENTIFIER || '').replace(/"/g, '');
      if (pid !== bundleId) return;
      bs.CODE_SIGN_STYLE = 'Manual';
      bs.CODE_SIGN_IDENTITY = '"Apple Distribution"';
      bs.PROVISIONING_PROFILE_SPECIFIER = `"${profile}"`;
      if (team) bs.DEVELOPMENT_TEAM = `"${team}"`;
      delete bs.PROVISIONING_PROFILE;
      touched += 1;
    });
    console.log(`[withManualSign] manual signing applied to ${touched} config(s) for ${bundleId}`);
    return cfg;
  });
};
