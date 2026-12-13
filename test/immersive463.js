// 4.6.3: the immersive round, and proof that nothing moved the views.
//   - the view order: Cmd K, the AI panel's page dim and Reader focus mode never add, remove or reorder a view; the
//     chrome is above the page while an overlay is open and back under it after; no intro plays (4.6.13), and
//     the What's new sheet, on demand, sits above the page with this release's WHATS_NEW and leaves the page as it was
//   - Cmd K: the page recedes (the frame's window at .985) and comes back when it closes
//   - the Cmd K glide: in every frame of a move the selected row's words are paper only when the ink is under them
//   - Wisp AI: the page is never dimmed beside the panel (ai500), and nothing is left after it closes
//   - Reader: focus mode fills the window with the page, Esc brings the tabs and toolbar back
//   - New Tab: the numbers start at 0, never at their total
// Run: xvfb-run -a npx electron test/immersive463.js --no-sandbox   (log: /tmp/lumen-immersive463.log)
const fs = require('fs'), http = require('http'); const { app } = require('electron')
fs.rmSync('/tmp/lumen-immersive463', { recursive: true, force: true }); app.setPath('userData', '/tmp/lumen-immersive463')
const LOG = '/tmp/lumen-immersive463.log'; fs.writeFileSync(LOG, '')
let fails = 0; const ok = (c, m) => { const l = (c ? 'PASS ' : 'FAIL ') + m; console.log(l); fs.appendFileSync(LOG, l + '\n'); if (!c) fails++ }
const wait = ms => new Promise(r => setTimeout(r, ms))
app.on('window-all-closed', () => {}); app.quit = () => {}
const P = i => `<p>Glass has always been a material of light, bending what lies behind it and catching the sun at its edges. Paragraph ${i} keeps going so Reader has an article to set.</p>`
const site = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(`<!doctype html><title>The quiet art of glass</title><body style="background:#fff"><article><h1>The quiet art of glass</h1>${['Where it begins', 'The furnace', 'What lasts'].map((h, j) => `<h2>${h}</h2>` + Array.from({ length: 6 }, (_, i) => P(j * 6 + i)).join('')).join('')}</article></body>`) }).listen(0, '127.0.0.1')
const L = require('../src/main.js')
app.whenReady().then(async () => {
  await wait(4000); const w = L.windows[0], ui = w.ui.webContents, ex = s => ui.executeJavaScript(s)
  await ex(`document.querySelector('#intro .skip') && document.querySelector('#intro .skip').click()`); await wait(2500)
  await ex(`document.querySelector('#intro .go') && document.querySelector('#intro .go').click()`); await wait(1000)
  w.win.setContentSize(1280, 820); await wait(400)
  const U = `http://127.0.0.1:${site.address().port}/a`
  const t = w.createTab(U, { active: true }); await wait(2500)
  const kids = () => w.win.contentView.children
  // the spare (a warm page waiting for the next new tab) comes and goes on its own, so only the chrome and the tabs count
  const order = () => kids().map(v => v === w.ui ? 'ui' : [...w.tabs.values()].some(x => x.view === v) ? 'page' : '').filter(Boolean).join(',')
  const uiAbovePage = () => kids().indexOf(w.ui) > kids().indexOf(t.view)
  const base = order()
  ok(!uiAbovePage() && !w.overlay, `at rest the page is above the chrome (${base})`)

  // ---- Cmd K: the chrome comes above the page, the page recedes, and all of it goes back
  await ex(`openCmd('newtab', '')`); await wait(1200)
  ok(w.overlay && uiAbovePage(), `Cmd K: the chrome is above the page while it is open (${order()})`)
  const rc = await ex(`(() => { const r = document.getElementById('recede'), h = r.firstElementChild, m = new DOMMatrix(getComputedStyle(h).transform), pr = { left: pageRect.x, top: pageRect.y, width: pageRect.width, height: pageRect.height }, b = r.getBoundingClientRect(); return { on: r.classList.contains('on'), op: +getComputedStyle(r).opacity, s: m.a, fit: Math.abs(b.left - pr.left) < 1 && Math.abs(b.top - pr.top) < 1 && Math.abs(b.width - pr.width) < 1 && Math.abs(b.height - pr.height) < 1, rec: document.getElementById('overlay').classList.contains('receding') } })()`)
  ok(rc.on && rc.op > .9 && rc.s > .98 && rc.s < .99 && rc.fit && rc.rec, `Cmd K: the page recedes, a frame exactly over it with its window at ${rc.s.toFixed(4)} (${JSON.stringify(rc)})`)
  // the glide: record every frame of a move
  await ex(`cmdInput.value = 'tab'; refresh('tab'); 1`); await wait(1400)
  await ex(`window.__gf = []; (() => { const box = document.getElementById('cmd-results'), h = box.querySelector('.glide-hl'); const f = () => { const r = box.querySelector('.res.sel'); if (r) { const m = new DOMMatrix(getComputedStyle(h).transform); const c = getComputedStyle(r.querySelector('.rt')).color, bg = getComputedStyle(h).backgroundColor; __gf.push({ lit: r.classList.contains('lit'), off: Math.abs(m.m42 - r.offsetTop), moving: h.classList.contains('moving'), c, bg }) } if (__gf.length < 90) requestAnimationFrame(f) }; requestAnimationFrame(f) })(); 1`)
  for (let i = 0; i < 3; i++) { ui.sendInputEvent({ type: 'keyDown', keyCode: 'Down' }); ui.sendInputEvent({ type: 'keyUp', keyCode: 'Down' }); await wait(90) }
  await wait(1600)
  const gf = await ex(`__gf`)
  const lum = c => { const p = (c.match(/[\d.]+/g) || []).map(Number); const f = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 }; return .2126 * f(p[0]) + .7152 * f(p[1]) + .0722 * f(p[2]) }
  const paperLabel = gf.filter(f => lum(f.c) > .5)
  const badPaper = paperLabel.filter(f => f.off > 2 || f.moving)
  const badInk = gf.filter(f => f.lit && f.moving)
  ok(gf.length > 30 && gf.some(f => f.moving) && !badPaper.length && !badInk.length, `Cmd K glide: in ${gf.length} frames (${gf.filter(f => f.moving).length} moving) the row's words turn paper only once the ink is under them (${badPaper.length + badInk.length} bad frames)`)
  ok(gf.length && gf[gf.length - 1].lit && gf[gf.length - 1].off < 1, `Cmd K glide: it lands on its row exactly, inked (${gf.length ? gf[gf.length - 1].off.toFixed(2) : '-'} px off)`)
  await ex(`closeCmd(); 1`); await wait(1200)
  ok(!w.overlay && order() === base && !uiAbovePage(), `Cmd K closed: the page is back above the chrome and the views are in the same order (${order()})`)
  ok(!(await ex(`document.getElementById('recede').classList.contains('on')`)), 'Cmd K closed: the recede frame is gone')

  // ---- Lumen AI: the page dims a touch
  const dim = () => t.view.webContents.executeJavaScript(`getComputedStyle(document.documentElement, '::after').backgroundColor`)
  await ex(`openAI(); 1`); await wait(1500)
  const d1 = await dim()
  // ai500: the page is no longer dimmed beside the panel (the owner saw the dim as a dark film over the page)
  ok(!/rgba\(13, 12, 10|rgba\(0, 0, 0, 0\.18/.test(d1) && order() === base, `Wisp AI: the page is not dimmed while the panel is open (${d1}), no view moved (${order()})`)
  await ex(`closeAI(); 1`); await wait(900)
  const d2 = await dim()
  ok(!/rgba\(13, 12, 10|rgba\(0, 0, 0, 0\.18/.test(d2), `Lumen AI closed: the dim is gone (${d2})`)

  // ---- Reader focus mode
  L.__readerMode(t.view.webContents); await wait(2500)
  const full = () => { const b = t.view.getBounds(), [cw, ch] = w.win.getContentSize(); return b.x === 0 && b.y === 0 && b.width === cw && b.height === ch }
  ok(!full(), 'Reader: the page sits in the window under the tabs and toolbar')
  await t.view.webContents.executeJavaScriptInIsolatedWorld(999, [{ code: '__lumenReaderImmerse(true); 1' }]); await wait(900)
  const imm = await t.view.webContents.executeJavaScript(`document.documentElement.classList.contains('lr-imm')`)
  ok(imm && w.focusMode && full() && order() === base, `Reader focus mode: the article fills the window (${JSON.stringify(t.view.getBounds())}), no view moved`)
  t.view.webContents.focus(); t.view.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); t.view.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' }); await wait(900)
  ok(!w.focusMode && !full() && !(await t.view.webContents.executeJavaScript(`document.documentElement.classList.contains('lr-imm')`)), 'Reader focus mode: Esc brings the tabs and toolbar back')
  await t.view.webContents.executeJavaScriptInIsolatedWorld(999, [{ code: '__lumenReaderImmerse(true); 1' }]); await wait(700)
  t.view.webContents.reload(); await wait(1800)
  ok(!w.focusMode, 'Reader focus mode: leaving Reader (a reload) leaves focus mode too')

  // ---- What's new (4.6.13: the intro is gone): nothing plays by itself; on demand the calm sheet is above the page,
  // its words come from this release's WHATS_NEW, and the page is back where it was after
  const WN = await ex(`({ v: Intro.WHATS_NEW.version, tag: Intro.WHATS_NEW.tagline, title: Intro.WHATS_NEW.title, n: Intro.WHATS_NEW.items.length })`)
  ok(WN.v === require('../package.json').version && WN.tag && WN.title && WN.n > 0, `WHATS_NEW is ${WN.v}, with a tagline, a headline and ${WN.n} items of its own`)
  ok(await ex(`typeof Intro.play === 'undefined' && typeof playIntro === 'undefined' && !document.getElementById('intro') && !document.getElementById('arrive')`), 'no intro film is left to play: no Intro.play, no playIntro, no #intro or #arrive')
  ok(!w.overlay && order() === base && kids().includes(t.view) && t.view.getVisible(), `nothing covers the page by itself (${order()})`)
  await ex(`openWhatsNew(); 1`); await wait(900)
  ok(w.overlay && kids().includes(t.view) && uiAbovePage(), `What's new: the chrome is above the page while the sheet is open (${order()})`)
  const sh = await ex(`(() => { const p = document.querySelector('.popover.wn.show'); return p ? { h: p.querySelector('.wn-head b').textContent.trim(), sub: p.querySelector('.wn-head .sc-sub').textContent.replace(/\\s+/g, ' ').trim(), rows: p.querySelectorAll('.wn-row').length, film: !!p.querySelector('video, canvas') } : null })()`)
  ok(sh && sh.h === `What's new in Wisp`, `the sheet's headline says Lumen, no number (${JSON.stringify(sh && sh.h)})`)
  ok(sh && sh.sub.includes(WN.title) && sh.sub.includes(WN.tag), `the sheet's line is this release's headline and tagline (${JSON.stringify(sh && sh.sub)})`)
  ok(sh && sh.rows === WN.n && !sh.film, `the sheet lists the ${WN.n} items, with no film in it`)
  ui.focus(); ui.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); ui.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' }); await wait(1200)
  ok(!w.overlay && order() === base && kids().includes(t.view) && t.view.getVisible() && !(await ex(`!!document.querySelector('.popover.wn.show')`)), `Esc closes it and the page is back, the views as they were (${order()})`)

  // ---- New Tab: the numbers start at 0
  L.D.addReadLater('https://springs.example/delight', 'Springs'); L.D.addReadLater('https://glass.example/x', 'Glass')
  const nt = w.createTab('lumen://newtab', { active: true }); const nwc = nt.view.webContents
  await new Promise(r => nwc.once('dom-ready', r))
  await nwc.executeJavaScript(`window.__seen = {}; new MutationObserver(() => { for (const b of document.querySelectorAll('[data-n]')) { const k = b.closest('[data-go]') ? b.closest('[data-go]').dataset.go : b.id; if (!(k in __seen) && b.textContent.trim()) __seen[k] = [b.textContent.trim(), b.dataset.n] } }).observe(document, { subtree: true, childList: true, characterData: true }); 1`)
  await wait(4000)
  const seen = await nwc.executeJavaScript(`__seen`)
  const bad = Object.entries(seen).filter(([k, [first, n]]) => +n > 0 && first !== '0')
  ok(Object.keys(seen).length > 0 && !bad.length, `New Tab: every number starts at 0 and counts up (${JSON.stringify(seen)})`)
  const fin = await nwc.executeJavaScript(`[...document.querySelectorAll('#pulsex [data-n]')].every(b => b.textContent.replace(/,/g, '') === b.dataset.n)`)
  ok(fin, 'New Tab: and ends on its real value')
  const l = fails ? 'FAILED ' + fails : 'ALL PASS'; console.log(l); fs.appendFileSync(LOG, l + '\n'); app.exit(fails ? 1 : 0)
})
