// Liquid Glass over a real page (not in the suite): a loud striped page scrolled under the glass toolbar.
// Run: xvfb-run -a -s "-screen 0 1440x900x24" npx electron test/shotglass.js --no-sandbox -- outdir [dark]
const fs = require('fs'), { execFileSync } = require('child_process'); const { app, nativeTheme } = require('electron')
const args = process.argv.slice(process.argv.indexOf('--') + 1); const [out = '/tmp/glassshots', dark = ''] = args
fs.mkdirSync(out, { recursive: true }); fs.rmSync('/tmp/lumen-shotglass', { recursive: true, force: true }); app.setPath('userData', '/tmp/lumen-shotglass')
const L = require('../src/main.js'); const wait = ms => new Promise(r => setTimeout(r, ms))
const grab = name => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'x11grab', '-video_size', '1440x900', '-i', process.env.DISPLAY, '-frames:v', '1', `${out}/${name}.png`])
const page = 'data:text/html,' + encodeURIComponent(`<body style="margin:0;font:700 64px system-ui">${Array.from({ length: 30 }, (_, i) => `<div style="height:140px;display:flex;align-items:center;padding-left:40px;color:#fff;background:${['#e11d48', '#2563eb', '#f59e0b', '#10b981', '#7c3aed'][i % 5]}">Row ${i + 1} under the glass</div>`).join('')}</body>`)
app.whenReady().then(async () => {
  if (dark) nativeTheme.themeSource = 'dark'
  L.D.settings.set({ appIcon: 'violet', accent: '#7c3aed', browserTheme: 'liquid', tabLayout: 'top' })
  await wait(3500); const w = L.windows[0]
  w.win.setPosition(0, 0); w.win.setSize(1440, 900); w.win.focus(); await wait(800)
  const t = w.createTab(page, { active: true }); await wait(3000)
  grab('1-top')
  await t.view.webContents.executeJavaScript('scrollTo(0, 200)'); await wait(800); grab('2-scrolled')
  await t.view.webContents.executeJavaScript('scrollTo(0, 330)'); await wait(800); grab('3-more')
  console.log('fed', !!w.glassFed)
  app.exit(0)
})
