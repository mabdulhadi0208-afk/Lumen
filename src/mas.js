// Mac App Store build. process.mas is set by Electron in the MAS build; LUMEN_FAKE_MAS=1 stands in for it, but only
// in an unpackaged run (tests), never in a shipped app. Under MAS the App Store updates Lumen, so the self-updater is
// off (no card, no Check for Updates, no restart-to-update), and Lumen does not link to apps downloaded outside the store.
const { app } = require('electron')
module.exports = !!process.mas || (process.env.LUMEN_FAKE_MAS === '1' && !app.isPackaged)
