// Screenshot of lumen://newtab for design work (not in the suite).
// Run: xvfb-run -a -s "-screen 0 1600x1000x24" npx electron test/shotntp.js --no-sandbox -- out.png [wallpaper] [width] [height] [dark]
const fs = require('fs'); const { app, nativeTheme } = require('electron')
const args = process.argv.slice(process.argv.indexOf('--') + 1)
const [out = '/tmp/ntp.png', wp = '', W = '1440', Hh = '900', dark = ''] = args
fs.rmSync('/tmp/lumen-shotntp', { recursive: true, force: true }); app.setPath('userData', '/tmp/lumen-shotntp')
const L = require('../src/main.js'); const wait = ms => new Promise(r => setTimeout(r, ms))
app.whenReady().then(async () => {
  if (dark) nativeTheme.themeSource = 'dark'
  await wait(3500); const w = L.windows[0]
  for (const [u, t] of [['https://www.swpc.noaa.gov/products/aurora-30-minute-forecast', 'Northern lights forecast'], ['https://fonts.google.com/specimen/Instrument+Serif', 'Instrument Serif - Google Fonts'], ['https://en.wikipedia.org/wiki/Aurora', 'Aurora - Wikipedia']]) L.D.addHistory(u, t)
  if (wp) L.D.settings.set({ ntpWallpaper: wp })
  w.win.setContentSize(+W, +Hh); await wait(400)
  const t = w.createTab('lumen://newtab', { active: true }); await wait(5000)
  const tabImg = await t.view.webContents.capturePage()
  fs.writeFileSync(out, tabImg.toPNG())
  console.log('saved', out, tabImg.getSize())
  app.exit(0)
})
