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
  for (const [u, t] of [['https://www.swpc.noaa.gov/products/aurora-30-minute-forecast', 'Northern lights forecast'], ['https://fonts.google.com/specimen/Instrument+Serif', 'Instrument Serif - Google Fonts'], ['https://en.wikipedia.org/wiki/Aurora', 'Aurora - Wikipedia'], ['https://github.com/', 'GitHub'], ['https://news.ycombinator.com/', 'Hacker News'], ['https://www.youtube.com/', 'YouTube'], ['https://www.bbc.com/news', 'BBC News'], ['https://www.figma.com/', 'Figma']]) L.D.addHistory(u, t)
  console.log('DEBUG hist', L.D.listHistory('', 50).length, JSON.stringify(L.D.topSites(8)).slice(0, 200))
  if (wp) L.D.settings.set({ ntpWallpaper: wp })
  if (process.env.SHOT_ICON) L.D.settings.set({ appIcon: process.env.SHOT_ICON })
  w.win.setContentSize(+W, +Hh); await wait(400)
  const t = w.createTab('lumen://newtab', { active: true }); await wait(2500); t.view.webContents.reload(); await wait(4500)
  if (process.env.SHOT_DEBUG) console.log('DEBUG', await t.view.webContents.executeJavaScript(process.env.SHOT_DEBUG))
  const tabImg = await t.view.webContents.capturePage()
  fs.writeFileSync(out, tabImg.toPNG())
  console.log('saved', out, tabImg.getSize())
  app.exit(0)
})
