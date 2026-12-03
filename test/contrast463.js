// 4.6.3: the light and dark contrast scan of contrast462, on the browser chrome's own surfaces: the command bar (Cmd K,
// with results and the selected row on the gliding ink), the Lumen AI panel, the right-click menu and a dialog. The
// same rule: every piece of visible text at least 4.5:1 against what it really sits on (3:1 for large text), and no
// small UI text in the serif. A row under the glide is read against the glide's ink.
// Run: xvfb-run -a npx electron test/contrast463.js --no-sandbox   (log: /tmp/lumen-contrast463.log)
const fs = require('fs'), http = require('http'); const { app, nativeTheme } = require('electron')
fs.rmSync('/tmp/lumen-contrast463', { recursive: true, force: true }); app.setPath('userData', '/tmp/lumen-contrast463')
const L = require('../src/main.js'); const wait = ms => new Promise(r => setTimeout(r, ms))
const LOG = '/tmp/lumen-contrast463.log'; fs.writeFileSync(LOG, '')
let fails = 0; const ok = (c, m) => { const l = (c ? 'PASS ' : 'FAIL ') + m; console.log(l); fs.appendFileSync(LOG, l + '\n'); if (!c) fails++ }
app.on('window-all-closed', () => {}); app.quit = () => {}
const site = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end('<title>The quiet art of glass</title><body style="font:18px Georgia;padding:40px"><h1>The quiet art of glass</h1><p>' + 'Glass has always been a material of light. '.repeat(20) + '</p></body>') }).listen(0, '127.0.0.1')
const pageParams = (o = {}) => ({ x: 300, y: 200, linkURL: '', srcURL: '', mediaType: 'none', selectionText: '', isEditable: false, misspelledWord: '', dictionarySuggestions: [], editFlags: {}, formControlType: 'none', inputFieldType: '', ...o })
const SCAN = sel => `(async () => {
  const ROOT = document.querySelector(${JSON.stringify(sel)}); if (!ROOT) return { n: 0, bad: ['no ' + ${JSON.stringify(sel)}], serif: [] }
  // let entrances finish
  document.getAnimations().forEach(a => { try { a.finish() } catch {} })
  await new Promise(r => setTimeout(r, 50))
  const cv = document.createElement('canvas').getContext('2d')
  const rgba = c => { const m = /^color\\(srgb ([\\d.e-]+) ([\\d.e-]+) ([\\d.e-]+)(?: \\/ ([\\d.]+))?\\)/.exec(c); if (m) return [m[1] * 255, m[2] * 255, m[3] * 255, m[4] ? +m[4] : 1]; cv.fillStyle = '#000'; cv.fillStyle = c; const h = cv.fillStyle; if (h[0] === '#') return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 1]; const p = (h.match(/[\\d.]+/g) || []).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1] }
  const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b) }
  const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05) }
  const over = (top, bot) => [0, 1, 2].map(k => top[k] * top[3] + bot[k] * (1 - top[3])).concat(1)
  const root = rgba(getComputedStyle(document.documentElement).backgroundColor), body = rgba(getComputedStyle(document.body).backgroundColor)
  let base = [255, 255, 255, 1]; if (root[3] > 0) base = over(root, base); if (body[3] > 0) base = over(body, base)
  const bad = [], serif = []; let n = 0
  const seen = new Set()
  const walk = document.createTreeWalker(ROOT, NodeFilter.SHOW_TEXT)
  for (let t; (t = walk.nextNode());) {
    if (!t.data.trim()) continue
    const e = t.parentElement; if (!e || seen.has(e)) continue; seen.add(e)
    if (e.closest('svg, [hidden], [aria-hidden="true"], script, style, option, select, input, textarea, button:disabled, .sr, .visually-hidden, #intro, .glide-hl, .hl')) continue
    const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > innerHeight * 3) continue
    const cs = getComputedStyle(e); if (cs.visibility !== 'visible') continue
    let op = 1, img = false, chain = [], els = []
    for (let p = e; p; p = p.parentElement) { const s = getComputedStyle(p); op *= +s.opacity; if (s.display === 'none') { op = 0; break } if (s.backgroundImage !== 'none' && !/^none$/.test(s.backgroundImage)) img = true; if (p.tagName === 'IMG' || p.tagName === 'VIDEO' || p.tagName === 'CANVAS') img = true; chain.push(rgba(s.backgroundColor)); els.push(p) }
    if (op < .5 || img) continue
    // a picture or canvas drawn under the text (positioned siblings) cannot be read from styles either
    // a row the glide sits under: the glide's ink goes between the row's container and the row itself
    const grow = e.closest('#cmd-results .res.sel.lit') || e.closest('.row.on, .item.on')
    const g = grow ? (grow.closest('#cmd-results') ? document.querySelector('#cmd-results .glide-hl') : document.querySelector('.hl')) : null
    const gb = g && +getComputedStyle(g).opacity > .5 ? rgba(getComputedStyle(g).backgroundColor) : null
    let under = base; chain.reverse(); els.reverse()
    chain.forEach((c, k) => { if (gb && gb[3] > .5 && els[k] === grow) under = over(gb, under); if (c[3] > 0) under = over(c, under) })
    const fg = rgba(cs.webkitTextFillColor && !/currentcolor|rgba\\(0, 0, 0, 0\\)/i.test(cs.webkitTextFillColor) ? cs.webkitTextFillColor : cs.color)
    if (fg[3] === 0) continue
    const col = over([fg[0], fg[1], fg[2], fg[3] * Math.min(1, op)], under)
    const size = parseFloat(cs.fontSize), w = +cs.fontWeight, large = size >= 24 || (size >= 18.66 && w >= 700)
    const c = cr(col, under); n++
    const name = (e.id ? '#' + e.id : e.tagName.toLowerCase() + (typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\\s+/).slice(0, 2).join('.') : '')) + ' "' + t.data.trim().slice(0, 24) + '"'
    if (c < (large ? 3 : 4.5)) bad.push(name + ' ' + c.toFixed(2) + ':1')
    if (/instrument serif/i.test(cs.fontFamily.split(',')[0]) && size < 15 && !/^[\\d\\s.,:%/+-]+$/.test(t.data.trim())) serif.push(name + ' ' + size + 'px')
  }
  return { n, bad, serif }
})()`
const report = (where, r) => {
  ok(r.n > 3 && !r.bad.length, `${where}: ${r.n} pieces of text, every one at least 4.5:1 (3:1 large)` + (r.bad.length ? '\n   ' + r.bad.slice(0, 12).join('\n   ') : ''))
  ok(!r.serif.length, `${where}: no small UI text in the serif` + (r.serif.length ? '\n   ' + r.serif.slice(0, 8).join('\n   ') : ''))
}
const STILLCSS = `(() => { if (!document.getElementById('__still')) { const s = document.createElement('style'); s.id = '__still'; s.textContent = 'html:root body *, html:root body *::before, html:root body *::after { transition-duration: 0s !important; transition-delay: 0s !important; }'; document.head.appendChild(s) } return 1 })()`
app.whenReady().then(async () => {
  await wait(4000); const w = L.windows[0], ui = w.ui.webContents, ex = s => ui.executeJavaScript(s)
  await ex(`document.querySelector('#intro .skip') && document.querySelector('#intro .skip').click()`); await wait(2500)
  await ex(`document.querySelector('#intro .go') && document.querySelector('#intro .go').click()`); await wait(1000)
  w.win.setContentSize(1280, 820); await wait(400)
  ;[['https://glassworks.example/studio', 'The glassworks studio'], ['https://trailnotes.example/', 'Trail notes'], ['https://mail.example.com/inbox', 'Inbox']].forEach(([u, t]) => L.D.addHistory(u, t)); L.D.flushHistory()
  const t = w.createTab(`http://127.0.0.1:${site.address().port}/a`, { active: true }); await wait(2500)
  for (const theme of ['light', 'dark']) {
    L.D.settings.set({ theme }); nativeTheme.themeSource = theme; await ex(`lumenUI.do('setSetting', 'theme', ${JSON.stringify(theme)})`); await wait(900)
    await ex(STILLCSS)
    // Cmd K, empty and with results, the selection at rest on the ink
    await ex(`openCmd('newtab', '')`); await wait(1200)
    report(`${theme} Cmd K`, await ex(SCAN('#cmdbar')))
    await ex(`cmdInput.value = 'tab'; refresh('tab'); 1`); await wait(1200)
    ui.sendInputEvent({ type: 'keyDown', keyCode: 'Down' }); ui.sendInputEvent({ type: 'keyUp', keyCode: 'Down' }); await wait(900)
    report(`${theme} Cmd K results`, await ex(SCAN('#cmdbar')))
    await ex(`closeCmd(true); 1`); await wait(500)
    // the Lumen AI panel
    await ex(`openAI(); 1`); await wait(1600)
    report(`${theme} Lumen AI panel`, await ex(SCAN('#aipanel')))
    await ex(`closeAI(); 1`); await wait(800)
    // the right-click menu
    await w.contextMenu(t, pageParams({ selectionText: 'quiet art' })); await wait(1200)
    { const st = L.__nova.state(w); if (st.menuView) { await st.menuView.webContents.executeJavaScript(STILLCSS).catch(() => {}); report(`${theme} right-click menu`, await st.menuView.webContents.executeJavaScript(SCAN('body')).catch(e => ({ n: 0, bad: ['scan failed ' + e.message], serif: [] }))) } else ok(false, `${theme} right-click menu: it opened`) }
    L.__nova.closeMenu(w, 'x'); await wait(600)
    // a dialog
    L.__novaDialog(w, { type: 'question', buttons: ['Quit', 'Cancel'], defaultId: 0, cancelId: 1, kind: 'quit', icon: 'quit', message: 'Quit Lumen with 4 tabs open?', detail: 'Your tabs will be back next time you open Lumen.', checkboxLabel: 'Do not ask again' })
    await wait(2600)
    { const st = L.__nova.state(w); if (st.dialogView) { await st.dialogView.webContents.executeJavaScript(STILLCSS).catch(() => {}); report(`${theme} dialog`, await st.dialogView.webContents.executeJavaScript(SCAN('body')).catch(e => ({ n: 0, bad: ['scan failed ' + e.message], serif: [] }))); st.dialogView.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }) } else ok(false, `${theme} dialog: it opened`) }
    await wait(900)
  }
  const l = fails ? 'FAILED ' + fails : 'ALL PASS'; console.log(l); fs.appendFileSync(LOG, l + '\n'); app.exit(fails ? 1 : 0)
})
