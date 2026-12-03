// electron-builder config for the Mac App Store build, used only by .github/workflows/mas.yml:
//   npx electron-builder --mac mas --universal --config build/mas.config.js        (signed, for the store)
//   npx electron-builder --mac mas-dev --universal --config build/mas.config.js    (unsigned test build)
// It reuses package.json's build section. TEAMID in the entitlements is replaced by the workflow (APPLE_TEAM_ID);
// build/embedded.provisionprofile is written by the workflow from a secret and never committed.
const base = require('../package.json').build
const BUILD = process.env.LUMEN_MAS_BUILD || ''
// The App Store copy has its own bundle ID (registered by the owner); the direct-download Lumen keeps app.lumen.browser.
module.exports = {
  ...base,
  appId: 'com.getlumen.info.lumen',
  afterPack: null,   // the ad-hoc signing in after-pack.js is for the DMG build only
  protocols: base.protocols,
  mac: {
    ...base.mac,
    target: undefined,
    identity: undefined,
    hardenedRuntime: false,
    entitlements: undefined,        // 4.7.1: the Developer ID entitlements are not for the store build
    entitlementsInherit: undefined,
    category: 'public.app-category.productivity',
    ...(BUILD ? { bundleVersion: BUILD } : {}),
  },
  mas: {
    type: 'distribution',
    category: 'public.app-category.productivity',
    entitlements: 'build/entitlements.mas.plist',
    entitlementsInherit: 'build/entitlements.mas.inherit.plist',
    provisioningProfile: 'build/embedded.provisionprofile',
    hardenedRuntime: false,
    artifactName: 'Lumen-mas-${arch}.${ext}',
  },
  masDev: {
    type: 'development',
    entitlements: 'build/entitlements.mas.plist',
    entitlementsInherit: 'build/entitlements.mas.inherit.plist',
    hardenedRuntime: false,
    artifactName: 'Lumen-mas-dev-${arch}.${ext}',
  },
}
