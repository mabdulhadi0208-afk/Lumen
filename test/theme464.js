// 4.6.4: every overlay surface re-themes live. Each surface is opened, then the theme is flipped at runtime (light to
// dark, then dark to light) while it is still up, and its computed colours are read: the surface must be dark with
// light words in dark, and paper with ink words in light, without being closed and opened again. Surfaces: the command
// bar (its panel, its selected row, its section header), the Lumen AI panel, the main menu popover, the right-click
// menu, a dialog and the toast (Nova views), and the update card. Also: the Cmd K glide never travels across a
// section header (it jumps to a row in another section).
// Run: xvfb-run -a npx electron test/theme464.js --no-sandbox   (log: /tmp/lumen-theme464.log)
const fs = require('fs'), path = require('path'), http = require('http'); const { app, nativeTheme, BrowserWindow, ipcMain } = require('electron')
fs.rmSync('/tmp/lumen-theme464', { recursive: true, force: true }); app.setPath('userData', '/tmp/lumen-theme464')
const L = require('../src/main.js'); const wait = ms => new Promise(r => setTimeout(r, ms))
const LOG = '/tmp/lumen-theme464.log'; fs.writeFileSync(LOG, '')
let fails = 0; const ok = (c, m) => { const l = (c ? 'PASS ' : 'FAIL ') + m; console.log(l); fs.appendFileSync(LOG, l + '\n'); if (!c) fails++ }
app.on('window-all-closed', () => {}); app.quit = () => {}
const site = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end('<title>The quiet art of glass</title><body style="font:18px Georgia;padding:40px"><h1>The quiet art of glass</h1><p>' + 'Glass has always been a material of light. '.repeat(20) + '</p></body>') }).listen(0, '127.0.0.1')
const pageParams = (o = {}) => ({ x: 300, y: 200, linkURL: '', srcURL: '', mediaType: 'none', selectionText: '', isEditable: false, misspelledWord: '', dictionarySuggestions: [], editFlags: {}, formControlType: 'none', inputFieldType: '', ...o })
// the colours a surface really draws: its own background (or the first solid one up its chain) and its words
const READ = (sel, txt) => `(() => {
  const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null
  document.getAnimations().forEach(a => { try { a.finish() } catch {} })
  const cv = document.createElement('canvas').getContext('2d')
  const rgba = c => { cv.fillStyle = '#000'; cv.fillStyle = c; const h = cv.fillStyle; if (h[0] === '#') return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 1]; const p = (h.match(/[\\d.]+/g) || []).map(Number); if (/^color\\(/.test(h)) return [p[0] * 255, p[1] * 255, p[2] * 255, p.length > 3 ? p[3] : 1]; return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1] }
  const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b) }
  let bg = null; for (let p = e; p; p = p.parentElement) { const c = rgba(getComputedStyle(p).backgroundColor); if (c[3] > .5) { bg = c; break } }
  const t = ${txt ? `e.querySelector(${JSON.stringify(txt)}) || e` : 'e'}
  const fg = rgba(getComputedStyle(t).color)
  return { bg: bg ? lum(bg) : -1, fg: lum(fg), bgc: getComputedStyle(e).backgroundColor, fgc: getComputedStyle(t).color }
})()`
const judge = (name, theme, r) => {
  if (!r) return ok(false, `${name} (${theme}): it is up`)
  const cr = (Math.max(r.bg, r.fg) + .05) / (Math.min(r.bg, r.fg) + .05)
  const good = (theme === 'dark' ? r.bg >= 0 && r.bg < .08 && r.fg > r.bg : r.bg > .6 && r.fg < r.bg) && cr >= 4.5
  ok(good, `${name} re-themed live to ${theme}: background ${r.bgc}, words ${r.fgc} (${cr.toFixed(1)}:1)`)
}
const setTheme = async (ex, th) => { await ex(`lumenUI.do('setSetting', 'theme', ${JSON.stringify(th)})`); await wait(900) }

app.whenReady().then(async () => {
  await wait(4000); const w = L.windows[0], ui = w.ui.webContents, ex = s => ui.executeJavaScript(s)
  await ex(`document.querySelector('#intro .skip') && document.querySelector('#intro .skip').click()`); await wait(2500)
  await ex(`document.querySelector('#intro .go') && document.querySelector('#intro .go').click()`); await wait(1000)
  w.win.setContentSize(1280, 820); await wait(400)
  ;[['https://glassworks.example/studio', 'The glassworks studio'], ['https://trailnotes.example/', 'Trail notes'], ['https://mail.example.com/inbox', 'Inbox']].forEach(([u, t]) => L.D.addHistory(u, t)); L.D.flushHistory()
  const t = w.createTab(`http://127.0.0.1:${site.address().port}/a`, { active: true }); await wait(2500)
  const flip = async (name, read, close) => {
    for (const [from, to] of [['light', 'dark'], ['dark', 'light']]) {
      await setTheme(ex, from)
      const pre = await read(true); if (!pre) { ok(false, `${name}: opened in ${from}`); continue }
      judge(name + ' (as opened)', from, pre)
      await setTheme(ex, to)
      judge(name, to, await read(false))
      await close()
      await wait(500)
    }
  }
  // the command bar, its selected row and its section header
  await flip('Cmd K panel', async open => { if (open) { await ex(`openCmd('newtab', '')`); await wait(1200) } return ex(READ('#cmdbar', '#cmd-input, input')) }, () => ex(`closeCmd(true); 1`))
  await flip('Cmd K section header', async open => { if (open) { await ex(`openCmd('newtab', '')`); await wait(1200) } return ex(READ('#cmd-results .sec')) }, () => ex(`closeCmd(true); 1`))
  {
    // the selected row sits on the ink: its words are the opposite of the panel's
    for (const [from, to] of [['light', 'dark'], ['dark', 'light']]) {
      await setTheme(ex, from); await ex(`openCmd('newtab', '')`); await wait(1200)
      await setTheme(ex, to)
      const r = await ex(`(() => { const g = document.querySelector('#cmd-results .glide-hl'), s = document.querySelector('#cmd-results .res.sel .rt'), bar = document.querySelector('#cmdbar'); return { g: getComputedStyle(g).backgroundColor, s: getComputedStyle(s).color, solid: getComputedStyle(bar).getPropertyValue('--m-solid').trim(), on: getComputedStyle(bar).getPropertyValue('--m-on-solid').trim() } })()`)
      const want = await ex(`(() => { const d = document.createElement('i'); document.body.appendChild(d); d.style.color = ${JSON.stringify(r.solid)}; const a = getComputedStyle(d).color; d.style.color = ${JSON.stringify(r.on)}; const b = getComputedStyle(d).color; d.remove(); return [a, b] })()`)
      ok(r.g === want[0] && r.s === want[1], `Cmd K selected row re-themed live to ${to}: ink ${r.g}, words ${r.s}`)
      await ex(`closeCmd(true); 1`); await wait(500)
    }
  }
  await flip('Lumen AI panel', async open => { if (open) { await ex(`openAI(); 1`); await wait(1600) } return ex(READ('#aipanel')) }, async () => { await ex(`closeAI(); 1`); await wait(400) })
  await flip('Main menu', async open => { if (open) { await ex(`openMainMenu(); 1`); await wait(1000) } return ex(READ('#popover')) }, () => ex(`closePopover(true); 1`))
  // Nova views: the right-click menu, a dialog, the toast
  await flip('Right-click menu', async open => {
    if (open) { await w.contextMenu(t, pageParams({ selectionText: 'quiet art' })); await wait(1200) }
    const st = L.__nova.state(w); return st.menuView ? st.menuView.webContents.executeJavaScript(READ('.panel', '.row')).catch(() => null) : null
  }, async () => { L.__nova.closeMenu(w, 'x'); await wait(300) })
  await flip('Dialog', async open => {
    if (open) { L.__novaDialog(w, { type: 'question', buttons: ['Quit', 'Cancel'], defaultId: 0, cancelId: 1, kind: 'quit', icon: 'quit', message: 'Quit Lumen with 4 tabs open?', detail: 'Your tabs will be back next time you open Lumen.' }); await wait(2600) }
    const st = L.__nova.state(w); return st.dialogView ? st.dialogView.webContents.executeJavaScript(READ('#sheet', '#msg')).catch(() => null) : null
  }, async () => { const st = L.__nova.state(w); if (st.dialogView) st.dialogView.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); await wait(600) })
  await flip('Toast', async open => {
    if (open) { await ex(`toast('This tab crashed', { label: 'Reload', run: () => {} }, 'bad'); 1`); await wait(1300) }
    const n = w._nova, o = n && n.toast; return o && o.attached ? o.view.webContents.executeJavaScript(READ('#t', '.msg')).catch(() => null) : ex(READ('#toast', '.t-msg'))
  }, async () => { await wait(5000) })
  // the New Tab under them: its background and banner follow too (they were pinned to the theme the page opened in)
  {
    // the photo New Tab is always dark: pick Match theme once it has switched to Lake, as a person would in Customize
    const nt = w.createTab('lumen://newtab', { active: true }); await wait(4500)
    L.D.settings.set({ ntpWallpaper: 'theme' }); nt.view.webContents.reload(); await wait(4500)
    const rd = () => nt.view.webContents.executeJavaScript(`(() => { const n = document.querySelector('#ntp'), b = [...n.querySelectorAll('.ntp-bg')].pop(); return { bgc: getComputedStyle(b).backgroundColor, cls: n.className } })()`)
    const lumOf = c => { const k = /^color\(/.test(c) ? 1 : 255; const p = c.match(/[\d.]+/g).map(Number).slice(0, 3).map(v => { v /= k; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 }); return .2126 * p[0] + .7152 * p[1] + .0722 * p[2] }
    for (const [from, to] of [['light', 'dark'], ['dark', 'light'], ['light', 'dark']]) {
      await setTheme(ex, from); await wait(400)
      await ex(`openCmd('newtab', '')`); await wait(900)
      await setTheme(ex, to); await wait(400)
      const r = await rd(), L = lumOf(r.bgc)
      ok(to === 'dark' ? L < .08 : L > .6, `New Tab under Cmd K re-themed live to ${to}: background ${r.bgc} (${r.cls})`)
      await ex(`closeCmd(true); 1`); await wait(500)
    }
    await setTheme(ex, 'light')
  }
  // the update card: its own window, it follows the system theme as it changes
  {
    let cur = { current: '4.6.3', latest: 'v4.6.4', size: 127e6, lastCheck: Date.now(), notes: ['One', 'Two'], appIcon: 'default', status: 'available', accent: '#5b8cff' }
    ipcMain.removeHandler('update:action'); ipcMain.handle('update:action', (e, n) => n === 'state' ? cur : null)
    for (const [from, to] of [['light', 'dark'], ['dark', 'light']]) {
      nativeTheme.themeSource = from
      const c = new BrowserWindow({ width: 600, height: 324, show: false, transparent: true, frame: false, webPreferences: { preload: path.join(__dirname, '../src/preload-update.js'), contextIsolation: true, sandbox: true } })
      await c.loadFile(path.join(__dirname, '../ui/update.html')); await wait(1100)
      judge('Update card (as opened)', from, await c.webContents.executeJavaScript(READ('#card', '#title')))
      nativeTheme.themeSource = to; await wait(700)
      judge('Update card', to, await c.webContents.executeJavaScript(READ('#card', '#title')))
      c.destroy()
    }
  }
  // the glide never crosses a section header: from the last row of one section to the first of the next it jumps
  await setTheme(ex, 'light'); await ex(`openCmd('newtab', '')`); await wait(1200)
  const g = await ex(`(async () => {
    const rows = [...document.querySelectorAll('#cmd-results .res')]
    // a pair of neighbouring rows with a section header between them
    let a = -1; for (let i = 0; i < rows.length - 1; i++) { let s = rows[i].nextElementSibling, sec = false; while (s && s !== rows[i + 1]) { if (s.classList.contains('sec')) sec = true; s = s.nextElementSibling } if (sec) { a = i; break } }
    if (a < 0) return { none: true }
    moveSel(+rows[a].dataset.i); await new Promise(r => setTimeout(r, 600))
    const hl = document.querySelector('#cmd-results .glide-hl'), secEl = rows[a + 1].previousElementSibling
    const sr = secEl.getBoundingClientRect(); let crossed = false, frames = 0
    moveSel(+rows[a + 1].dataset.i)
    for (let k = 0; k < 30; k++) { await new Promise(r => requestAnimationFrame(r)); frames++; const h = hl.getBoundingClientRect(); if (+getComputedStyle(hl).opacity > .05 && h.top < sr.bottom - 1 && h.bottom > sr.top + 1) crossed = true }
    // and back up
    moveSel(+rows[a].dataset.i)
    for (let k = 0; k < 30; k++) { await new Promise(r => requestAnimationFrame(r)); const h = hl.getBoundingClientRect(); if (+getComputedStyle(hl).opacity > .05 && h.top < sr.bottom - 1 && h.bottom > sr.top + 1) crossed = true }
    // within a section it still glides
    let b = -1; for (let i = 0; i < rows.length - 1; i++) if (rows[i].nextElementSibling === rows[i + 1] || (rows[i].nextElementSibling && rows[i].nextElementSibling.classList.contains('glide-hl') && rows[i].nextElementSibling.nextElementSibling === rows[i + 1])) { b = i; break }
    let glides = false
    if (b >= 0) { moveSel(+rows[b].dataset.i); await new Promise(r => setTimeout(r, 600)); moveSel(+rows[b + 1].dataset.i); await new Promise(r => requestAnimationFrame(r)); glides = cmdGlide.moving }
    return { crossed, frames, sec: secEl.textContent, glides }
  })()`)
  ok(!g.none, 'Cmd K shows rows in more than one section')
  if (!g.none) { ok(!g.crossed, `Cmd K glide never sits across the "${g.sec}" header between sections`); ok(g.glides, 'Cmd K still glides between rows of the same section') }
  await ex(`closeCmd(true); 1`)
  const l = fails ? 'FAILED ' + fails : 'ALL PASS'; console.log(l); fs.appendFileSync(LOG, l + '\n'); app.exit(fails ? 1 : 0)
})
