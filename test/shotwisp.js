// Whole-window screenshots of the Wisp look (not in the suite): the chrome, New Tab, Settings, a menu.
// Run: xvfb-run -a -s "-screen 0 1440x900x24" npx electron test/shotwisp.js --no-sandbox -- outdir [dark] [icon]
const fs = require('fs'), { execFileSync } = require('child_process'); const { app, nativeTheme } = require('electron')
const args = process.argv.slice(process.argv.indexOf('--') + 1); const [out = '/tmp/wispshots', dark = '', icon = 'violet'] = args
fs.mkdirSync(out, { recursive: true }); fs.rmSync('/tmp/lumen-shotwisp', { recursive: true, force: true }); app.setPath('userData', '/tmp/lumen-shotwisp')
const L = require('../src/main.js'); const wait = ms => new Promise(r => setTimeout(r, ms))
const grab = name => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'x11grab', '-video_size', '1440x900', '-i', process.env.DISPLAY, '-frames:v', '1', `${out}/${name}.png`])
app.whenReady().then(async () => {
  if (dark) nativeTheme.themeSource = 'dark'
  L.D.settings.set({ appIcon: icon, accent: '#1f6b52', ntpWallpaper: 'plain', ...(process.env.SHOT_THEME ? { browserTheme: process.env.SHOT_THEME } : {}) })
  await wait(3500); const w = L.windows[0]
  w.win.setPosition(0, 0); w.win.setSize(1440, 900); w.win.focus(); await wait(800)
  for (const u of ['https://example.com', 'https://example.org']) { w.createTab(u, { active: false }); await wait(300) }
  const t = w.createTab('lumen://newtab', { active: true }); await wait(5000); t.view.webContents.reload(); await wait(4000)
  grab('1-newtab')
  const s = w.createTab('lumen://settings/appearance', { active: true }); await wait(4500); grab('2-settings')
  await s.view.webContents.executeJavaScript(`location.href = 'lumen://settings/general'`); await wait(3000); grab('3-general')
  w.ui.webContents.executeJavaScript(`typeof openCmd === 'function' && openCmd(); 1`); await wait(1500); grab('4-cmdk')
  console.log('accent now', L.D.settings.get('accent'), 'wallpaper', L.D.settings.get('ntpWallpaper'))
  app.exit(0)
})
