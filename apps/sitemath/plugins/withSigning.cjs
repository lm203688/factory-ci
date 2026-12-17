/**
 * 主目标手动签名插件（无 Widget 的 App 用）
 *  - 读 AIOS_PROFILE_MAIN / AIOS_TEAM_ID（由 release.yml 注入）
 *  - 把主 target 的 CODE_SIGN_STYLE 设为 Manual，并绑定分发 profile
 *  - 不写 CODE_SIGN_ENTITLEMENTS（此类 App 没有 App Group / entitlements 文件）
 */
const { withXcodeProject } = require('expo/config-plugins');

function eachBuildSetting(proj, targetUuid, fn) {
  const targets = proj.pbxNativeTargetSection();
  const listId = targets[targetUuid].buildConfigurationList;
  const list = proj.pbxXCConfigurationList()[listId];
  const configs = proj.pbxXCBuildConfigurationSection();
  for (const c of (list.buildConfigurations || []).map((x) => x.value)) {
    if (configs[c] && configs[c].buildSettings) fn(configs[c].buildSettings, configs[c].name);
  }
}

module.exports = function withSigning(config) {
  const teamId = process.env.AIOS_TEAM_ID || (config.ios && config.ios.appleTeamId) || '';
  const profileMain = process.env.AIOS_PROFILE_MAIN || '';

  return withXcodeProject(config, (cfg) => {
    const proj = cfg.modResults;
    const appTarget = proj.getFirstTarget();
    if (!appTarget) return cfg;

    eachBuildSetting(proj, appTarget.uuid, (bs) => {
      if (teamId) bs.DEVELOPMENT_TEAM = `"${teamId}"`;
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
