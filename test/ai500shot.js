// Screenshots of the Wisp AI panel (not in the suite): the empty state, the thinking state, an answer with citations
// and a code block, and the saved chats, in light, dark and Liquid Glass, at 1440x900, against test/ai500-mock.js.
//   SHOT_DIR=/some/dir SHOT_PREFIX=ai500 xvfb-run -a npx electron test/ai500shot.js --no-sandbox
const fs = require('fs')
const { app, BrowserWindow, nativeTheme } = require('electron')
fs.rmSync('/tmp/lumen-ai500shot', { recursive: true, force: true }); app.setPath('userData', '/tmp/lumen-ai500shot')
const DIR = process.env.SHOT_DIR || '/tmp/lumen-shots', PRE = process.env.SHOT_PREFIX || 'ai500'
fs.mkdirSync(DIR, { recursive: true })
const { create, site, wait } = require('./ai500-mock')
const M = create(), S = site()
process.env.LUMEN_AI_API = 'http://127.0.0.1:9/v1/messages'
const L = require('../src/main.js'), AI = require('../src/ai.js')
app.quit = () => {}
let painter = null
async function shot(w, name) {
  const parts = []
  for (const v of w.win.contentView.children) {
    if (v.getVisible && !v.getVisible()) continue
    const b = v.getBounds(); if (b.width < 2) continue
    const img = await Promise.race([v.webContents.capturePage(), wait(1500).then(() => null)]); if (!img || img.isEmpty()) continue
    parts.push({ src: img.toDataURL(), ...b })
  }
  const [W, H] = w.win.getContentSize()
  if (!painter) { painter = new BrowserWindow({ show: false, width: 200, height: 200 }); await painter.loadURL('data:text/html,<body></body>') }
  const url = await painter.webContents.executeJavaScript(`(async () => {
    const c = document.createElement('canvas'); c.width = ${W}; c.height = ${H}; const x = c.getContext('2d')
    x.fillStyle = '#888'; x.fillRect(0, 0, ${W}, ${H})
    for (const p of ${JSON.stringify(parts)}) { const im = new Image(); im.src = p.src; await im.decode(); x.drawImage(im, p.x, p.y, p.width, p.height) }
    return c.toDataURL('image/png') })()`)
  const f = `${DIR}/${PRE}-${name}.png`
  fs.writeFileSync(f, Buffer.from(url.split(',')[1], 'base64'))
  console.log('shot ' + f)
}
app.whenReady().then(async () => {
  await wait(3500)
  process.env.LUMEN_AI_API = M.url()
  const w = L.windows[0], ex = s => w.ui.webContents.executeJavaScript(s)
  w.ui.webContents.on('console-message', e => { if (e.level === 'error' || e.level === 3) console.log('UI ERROR ' + e.message) })
  w.win.setContentSize(1440, 900); await wait(400)
  AI.setKey('sk-ant-test-key-0123456789'); L.D.settings.set({ aiModel: process.env.SHOT_MODEL || 'auto' })
  const base = `http://127.0.0.1:${S.address().port}`
  const t = w.createTab(base + '/article', { active: true }); await wait(2500)
  const busy = () => ex(`document.getElementById('aipanel').classList.contains('busy')`)
  const which = (process.env.SHOT_THEMES || 'light,dark,liquid').split(',')
  for (const th of which) {
    nativeTheme.themeSource = th === 'dark' ? 'dark' : 'light'
    await ex(`lumenUI.do('setSetting', 'browserTheme', ${JSON.stringify(th === 'liquid' ? 'liquid' : 'default')}); 1`); await wait(1200)
    await ex(`openAI(); 1`); await wait(600)
    await ex(`document.getElementById('ai-clear').click(); 1`); await wait(900)
    await shot(w, `empty-${th}`)
    await ex(`aiRun('chat', 'THINK: compare the kinds of glass on this page'); 1`); await wait(2600)
    await shot(w, `thinking-${th}`)
    for (let k = 0; k < 120 && await busy(); k++) await wait(100)
    await ex(`document.getElementById('ai-clear').click(); 1`); await wait(400)
    await ex(`aiRun('chat', 'RICH: what is glass made of, and how much of each for a small batch?'); 1`)
    await wait(600); for (let k = 0; k < 150 && await busy(); k++) await wait(100); await wait(900)
    await shot(w, `answer-${th}`)
    await ex(`document.getElementById('ai-log').scrollTop = 1e6; 1`); await wait(300)
    await shot(w, `answer-end-${th}`)
    const hasThreads = await ex(`typeof openThreads === 'function'`)
    if (hasThreads) { await ex(`openThreads(); 1`); await wait(900); await shot(w, `threads-${th}`); await ex(`closeThreads(); 1`); await wait(300) }
    await ex(`closeAI(); 1`); await wait(500)
  }
  setTimeout(() => app.exit(0), 300)
})
