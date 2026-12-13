// The bug hunt: regression checks for what it found and fixed (UI first). The tab strip takes the whole top row, the
// Keyboard shortcuts sheet is its full width (also after the Clipboard), the Wisp group has its icon, Nova submenus
// draw their chevron, a toast is as wide as its words, popovers and sheets leave the page as it is (no wash or dim),
// the find bar's icon can be read in dark, a web page with no background of its own gets a white canvas in dark,
// Split View comes back with its space, a narrow window keeps room for the address, and no stale Lumen for people.
// Run: xvfb-run -a npx electron test/bugs500.js --no-sandbox   (log: /tmp/lumen-bugs500.log)
const fs = require('fs'), path = require('path'), http = require('http'); const { app, nativeTheme, webContents } = require('electron')
const UD = '/tmp/lumen-bugs500'; fs.rmSync(UD, { recursive: true, force: true }); fs.mkdirSync(UD, { recursive: true })
app.setPath('userData', UD)
const L = require('../src/main.js'); const wait = ms => new Promise(r => setTimeout(r, ms))
const LOG = '/tmp/lumen-bugs500.log'; fs.writeFileSync(LOG, '')
let fails = 0; const ok = (c, m) => { const l = (c ? 'PASS ' : 'FAIL ') + m; console.log(l); fs.appendFileSync(LOG, l + '\n'); if (!c) fails++ }
const until = async (f, ms = 6000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { const v = await f(); if (v) return v } catch {} await wait(100) } return null }
const ROOT = path.join(__dirname, '..')
const errors = []
app.on('web-contents-created', (e, wc) => wc.on('console-message', (ev, lvl, msg) => {
  const l = ev && ev.level !== undefined ? ev.level : lvl, m = ev && ev.message !== undefined ? ev.message : msg
  if ((l === 'error' || l === 3) && !/favicon|ERR_|net::|Failed to load resource/i.test(m)) errors.push(String(m).slice(0, 200))
}))
const srv = http.createServer((req, res) => {
  const name = req.url.replace(/[^\w]/g, '') || 'home'
  res.writeHead(200, { 'content-type': 'text/html' })
  res.end(name === 'painted' ? `<!doctype html><title>Painted</title><body style="background:#123"><p>x</p>` : `<!doctype html><title>Page ${name}</title><body><h1>${name}</h1></body>`)
})

app.whenReady().then(async () => {
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const B = `http://127.0.0.1:${srv.address().port}`
  L.D.settings.set({ tabLayout: 'top', browserTheme: 'default' })
  await wait(4000); const w = L.windows[0], ui = s => w.ui.webContents.executeJavaScript(s)
  w.win.setSize(1280, 800); await wait(500)

  // ---- tabs on top: the strip runs to the end of the row, even with spaces and the Updates pill on the row below
  await ui(`lumenUI.do('spaceNew', 'Work', 'teal', false)`); await ui(`lumenUI.do('spaceNew', 'School', 'rose', false)`)
  const tabs = []; for (let i = 0; i < 14; i++) { tabs.push(w.createTab(`${B}/t${i}`, { active: false })); await wait(40) }
  w.activate(tabs[2].id); await wait(1500)
  const strip = JSON.parse(await ui(`JSON.stringify((() => { const t = document.getElementById('tablist').getBoundingClientRect(), b = document.querySelector('.bottombar').getBoundingClientRect(); return { right: t.right, bl: b.left, w: innerWidth } })())`))
  ok(strip.right > strip.w - 40, `the tab strip reaches the right of the window (${Math.round(strip.right)} of ${strip.w})`)
  ok(strip.right > strip.bl + 40, 'and no longer stops where the right cluster starts on the row below')

  // ---- the Keyboard shortcuts sheet: full width, every group with its icon, also right after the Clipboard
  const sheet = () => ui(`JSON.stringify({ w: pop.offsetWidth, sw: pop.scrollWidth, cw: pop.clientWidth, undef: /undefined/.test(pop.innerHTML), icons: [...pop.querySelectorAll('.sc-gi')].map(e => !!e.querySelector('svg')) })`).then(JSON.parse)
  await ui(`openShortcuts(); 1`); await wait(500)
  let s = await sheet()
  ok(s.w >= 700 && s.sw <= s.cw + 1, `the shortcuts sheet is its full width with nothing to scroll sideways (${s.w} px)`)
  ok(!s.undef && s.icons.length === 4 && s.icons.every(Boolean), 'every group heading has its icon (the Wisp group showed the word undefined)')
  await ui(`closePopover(true); 1`); await wait(200)
  await ui(`openClipboard(); 1`); await wait(500); await ui(`closePopover(true); 1`); await wait(200)
  await ui(`openShortcuts(); 1`); await wait(500); s = await sheet()
  ok(s.w >= 700 && !(await ui(`pop.classList.contains('clipz')`)), 'and still after the Clipboard was open (its class no longer sticks)')
  await ui(`closePopover(true); 1`); await wait(200)

  // ---- popovers and sheets leave the page as it is: no wash, no dim beside them (Cmd K and dialogs are modal)
  for (const [fn, name] of [['openMainMenu()', 'the main menu'], ['openDownloads()', 'Downloads'], ['openSiteInfo()', 'site info'], ['openClipboard()', 'the Clipboard'], ['openShortcuts()', 'the shortcuts sheet'], ['openWhatsNew()', "What's new"]]) {
    await ui(`(async () => { await ${fn} })(); 1`); await wait(700)
    const st = JSON.parse(await ui(`JSON.stringify({ open: overlayOpen, o: +getComputedStyle(scrim).opacity })`))
    ok(st.open === 'pop' && st.o < 0.01, `${name}: open with no scrim over the page (opacity ${st.o})`)
    await ui(`closePopover(true); 1`); await wait(250)
  }
  ok(await ui(`overlayOpen === null && !document.getElementById('overlay').classList.contains('show')`), 'and when they close, nothing is left over the window')
  // a click beside a popover still closes it
  await ui(`openMainMenu(); 1`); await wait(500)
  await ui(`scrim.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); 1`); await wait(400)
  ok(await ui(`overlayOpen !== 'pop'`), 'a click beside a popover still closes it')

  // ---- Nova menus: a submenu row draws its chevron; space and Wisp AI rows get their icons
  L.__tabMenu(w, tabs[3].id)
  const menuWc = await until(() => webContents.getAllWebContents().find(x => /menu\.html/.test(x.getURL()) && !x.isDestroyed()))
  const chev = menuWc && await until(() => menuWc.executeJavaScript(`(() => { const r = [...document.querySelectorAll('.row')].find(r => r.textContent.trim() === 'Move to Space'); if (!r) return null; const c = r.querySelector('.chev svg'), i = r.querySelector('.ic svg'); return JSON.stringify({ w: c ? c.getBoundingClientRect().width : 0, ic: !!i }) })()`).catch(() => null))
  const cv = chev ? JSON.parse(chev) : { w: 0 }
  ok(cv.w >= 10, `a submenu row shows its chevron (${cv.w} px wide; it drew at 0)`)
  ok(cv.ic, 'Move to Space has an icon')
  L.__nova.closeMenu(w); await wait(300)
  const menuSrc = fs.readFileSync(path.join(ROOT, 'ui/menu.html'), 'utf8')
  ok(/wisp ai/i.test(menuSrc.match(/\[\/lumen ai[^\]]*\]/)[0]) && /\^rename\/i/.test(menuSrc), 'menu icon rules know Wisp AI and Rename...')

  // ---- a toast is as wide as its words (it collapsed to the icon, and an action toast lost its text)
  const toastWc = async () => until(() => webContents.getAllWebContents().find(x => /toast\.html/.test(x.getURL()) && !x.isDestroyed()))
  await ui(`toast('Link copied'); 1`); await wait(900)
  let twc = await toastWc()
  const tm = twc && JSON.parse(await twc.executeJavaScript(`JSON.stringify({ sw: document.querySelector('#t .msg').scrollWidth, cw: document.querySelector('#t .msg').clientWidth, t: document.querySelector('#t .msg').textContent })`))
  ok(tm && tm.t === 'Link copied' && tm.cw >= tm.sw && tm.cw > 50, `the toast shows its whole message (${tm && tm.cw} of ${tm && tm.sw} px)`)
  await ui(`toast('Closed 3 tabs and a much longer message to see the capsule grow', { label: 'Undo', run: () => {} }); 1`).catch(() => {}); await wait(900)
  const tm2 = JSON.parse(await twc.executeJavaScript(`JSON.stringify({ sw: document.querySelector('#t .msg').scrollWidth, cw: document.querySelector('#t .msg').clientWidth, tw: document.getElementById('t').offsetWidth, vw: innerWidth })`))
  ok(tm2.cw >= tm2.sw && tm2.tw <= tm2.vw, `a longer toast right after grows to fit (${tm2.cw} of ${tm2.sw} px, capsule ${tm2.tw} in ${tm2.vw})`)
  const toastSrc = fs.readFileSync(path.join(ROOT, 'ui/toast.html'), 'utf8')
  ok(/#t \{[^}]*width: max-content/.test(toastSrc) && !/#t \{[^}]*max-width: calc\(100vw/.test(toastSrc), 'the capsule measures its content, not the shrinking view (max-content, no 100vw cap)')

  // ---- Split View belongs to its space: switching away and back brings it back
  w.activate(tabs[4].id); await wait(300)
  await ui(`lumenUI.do('split', ${tabs[5].id})`); await wait(400)
  ok(w.splitId === tabs[5].id, 'Split View is open in Personal')
  const work = L.__spaces.list().find(x => x.name === 'Work').id
  await ui(`lumenUI.do('spaceSwitch', ${JSON.stringify(work)})`); await wait(600)
  ok(w.splitId === null, 'Work shows no split')
  await ui(`lumenUI.do('spaceSwitch', 'personal')`); await wait(600)
  ok(w.activeId === tabs[4].id && w.splitId === tabs[5].id, 'back in Personal the same two pages are side by side again')
  await ui(`lumenUI.do('unsplit')`); await wait(300)
  await ui(`lumenUI.do('spaceSwitch', ${JSON.stringify(work)})`); await wait(400); await ui(`lumenUI.do('spaceSwitch', 'personal')`); await wait(400)
  ok(w.splitId === null, 'a split you closed stays closed')

  // ---- the command bar opens with no mode given (tests and old callers threw on mode.startsWith)
  const thrown = await ui(`(async () => { try { await openCmd(); return '' } catch (e) { return String(e) } })()`)
  ok(!thrown && await ui(`overlayOpen === 'cmd'`), 'openCmd() with no mode opens the command bar')
  await ui(`closeCmd(true); 1`); await wait(300)

  // ---- a narrow window, tabs on top: the address keeps room next to the spaces and the Updates pill
  w.send('update-button', { show: true, version: '9.9.9' }); await wait(400)
  w.win.setSize(700, 520); await wait(800)
  const nar = JSON.parse(await ui(`JSON.stringify({ url: document.getElementById('urlbar').getBoundingClientRect().width, name: getComputedStyle(document.querySelector('#spaces .space.on .sp-n')).display, up: getComputedStyle(document.querySelector('#btn-update .up-l')).display, rp: getComputedStyle(document.getElementById('readpill')).display })`))
  ok(nar.url >= 170, `at 700 px the address bar keeps ${Math.round(nar.url)} px`)
  ok(nar.name === 'none' && nar.up === 'none' && nar.rp === 'none', 'the space name, the Update label and the reading-time chip step aside (icons stay)')
  w.win.setSize(1280, 800); await wait(600)
  ok(await ui(`getComputedStyle(document.querySelector('#spaces .space.on .sp-n')).display !== 'none'`), 'and come back in a wide window')

  // ---- the history fold row: a site with no favicon gets a small letter tile, not a bar across the row
  for (let i = 0; i < 8; i++) L.D.addHistory(`${B}/h${i}`, 'Same site ' + i)
  const hp = w.createTab('lumen://history', { active: true })
  const tile = await until(() => hp.view.webContents.executeJavaScript(`(() => { const f = document.querySelector('.hmore .fav'); return f && f.tagName === 'SPAN' ? Math.round(f.getBoundingClientRect().width) : null })()`), 8000)
  ok(tile && tile <= 24, `the "more from" row's letter tile is ${tile} px wide`)

  // ---- names people see: Wisp, never Lumen
  const texts = {}
  for (const p of ['settings/about', 'settings/appearance', 'passwords']) {
    hp.view.webContents.loadURL('lumen://' + p).catch(() => {}); await wait(1800)
    texts[p] = await hp.view.webContents.executeJavaScript(`document.body.innerText`).catch(() => '')
  }
  ok(/Inside Wisp/i.test(texts['settings/about']) && !/\bLumen\b/.test(texts['settings/about']), 'About says Inside Wisp, never Lumen')
  ok(!/\bLumen\b|\blumen\b/.test(texts['settings/appearance']), 'the Appearance preview says wisp, not lumen')
  ok(/Wisp never sees your card/.test(fs.readFileSync(path.join(ROOT, 'pages/app.js'), 'utf8')), 'the tip jar says Wisp never sees your card')
  L.D.savePassword('https://example.com', 'me@example.com', 'hunter22'); hp.view.webContents.loadURL('lumen://passwords').catch(() => {}); await wait(2000)
  const pw = await hp.view.webContents.executeJavaScript(`(document.querySelector('.pwhealth .d') || {}).textContent || ''`).catch(() => '')
  ok(/0 of 1 is safe/.test(pw) && !/out of 100/.test(pw), 'password health counts passwords ("0 of 1 is safe"), not "0 out of 100": ' + pw.trim())

  // ---- dark: the find bar's icon can be read, and a page with no background gets a white canvas
  nativeTheme.themeSource = 'dark'; await wait(800)
  await ui(`openFind(); 1`); await wait(400)
  const fc = JSON.parse(await ui(`(() => { const cs = getComputedStyle(document.getElementById('find-ic')); return JSON.stringify({ bg: cs.backgroundColor, fg: cs.color }) })()`))
  const lum = c => { const m = c.match(/\d+(\.\d+)?/g).map(Number); return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255 }
  ok(Math.abs(lum(fc.bg) - lum(fc.fg)) > 0.5, `the find bar icon stands out from its tile in dark (${fc.fg} on ${fc.bg})`)
  await ui(`closeFind(); 1`)
  // dark Liquid Glass: the New Tab label reads on the tinted glass; the sidebar mesh is laid out for a tall sidebar
  await ui(`lumenUI.do('setSetting', 'browserTheme', 'liquid')`); await ui(`lumenUI.do('setSetting', 'tabLayout', 'side')`); await wait(1200)
  const ntc = await ui(`getComputedStyle(document.getElementById('btn-newtab')).color`)
  const lin = c => { const m = c.match(/[\d.]+/g).map(Number); const v = /color\(srgb/.test(c) ? m : m.map(x => x / 255); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2] }
  ok(lin(ntc) > 0.6, 'dark Liquid Glass: the New Tab label is light enough to read on the tinted glass: ' + ntc)
  const sbBg = await ui(`getComputedStyle(document.getElementById('sidebar')).backgroundImage`)
  ok(/radial-gradient\(1[24]0% 1?[0-9]+%/.test(sbBg), 'tabs in the sidebar: the Liquid mesh is turned for a tall sidebar (no vertical stripes)')
  await ui(`lumenUI.do('setSetting', 'browserTheme', 'default')`); await ui(`lumenUI.do('setSetting', 'tabLayout', 'top')`); await wait(1200)
  const plain = w.createTab(B + '/plain', { active: true }), painted = w.createTab(B + '/painted', { active: false })
  ok(!!(await until(() => plain.view.__lightBase === true)), 'dark: a page with no background of its own gets the white canvas Chromium draws it for (its black text was on near-black)')
  w.activate(painted.id); await wait(1500)
  ok(!painted.view.__lightBase, 'a page that paints its own background keeps the dark base')
  nativeTheme.themeSource = 'light'; await wait(800)
  ok(!plain.view.__lightBase, 'back in light the base is plain white again')
  nativeTheme.themeSource = 'system'

  ok(errors.length === 0, 'no errors in the console' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''))
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); fs.appendFileSync(LOG, (fails ? `${fails} FAILED` : 'ALL PASS') + '\n')
  app.exit(fails ? 1 : 0)
})
