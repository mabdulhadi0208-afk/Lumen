// 4.7.5: live UI updates land sooner. A fake `ui-live` release on a local server (LUMEN_LIVEUI_BASE) that answers
// conditional GETs (ETag / If-None-Match -> 304) like GitHub's release CDN. Intervals are shortened with env overrides
// so the test is quick; the real defaults (5 s, 10 min, 2 min, 60 s idle) are checked as values.
// Checks: the first check runs by itself soon after launch and then on the steady clock; an unchanged manifest is a
// 304 with no zip download; a window coming forward asks at most once per throttle window; an open window's chrome
// reloads in place onto a new bundle only when it is in the back or idle and nothing is open in it (menu, command
// bar, find bar, prompt, typing), with the same tabs, the same active tab and the same view order; open lumen://
// pages reload once they are not in front; a page from a bundle that does not draw marks the bundle bad and comes back
// from the built-in UI; a chrome reloaded in place that does not come up falls back to the built-in UI.
// Run: xvfb-run -a npx electron test/liveui475.js --no-sandbox   (log: /tmp/lumen-liveui475.log)
const fs = require('fs'), http = require('http'), path = require('path'), os = require('os')
const { app } = require('electron')
const UD = '/tmp/lumen-liveui475'
fs.rmSync(UD, { recursive: true, force: true }); app.setPath('userData', UD)
const PKG = require('../package.json'); app.setVersion(PKG.version)
const LOG = '/tmp/lumen-liveui475.log'; fs.writeFileSync(LOG, '')
let fails = 0; const ok = (c, m) => { const l = (c ? 'PASS ' : 'FAIL ') + m; console.log(l); fs.appendFileSync(LOG, l + '\n'); if (!c) fails++ }
const wait = ms => new Promise(r => setTimeout(r, ms))
const guard = setTimeout(() => { console.log('TIMEOUT'); fs.appendFileSync(LOG, 'FAIL timeout\n'); app.exit(1) }, 240000)
const REPO = path.join(__dirname, '..')
const Bundle = require('../build/ui-bundle.js')

const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'liveui475-'))
function makeBundle(name, edit) {
  const root = path.join(WORK, name)
  fs.rmSync(root, { recursive: true, force: true }); fs.mkdirSync(root, { recursive: true })
  fs.cpSync(path.join(REPO, 'ui'), path.join(root, 'ui'), { recursive: true })
  fs.cpSync(path.join(REPO, 'pages'), path.join(root, 'pages'), { recursive: true })
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify(PKG))
  if (edit) edit(root)
  return Bundle.build(root, path.join(root, 'out'), { minShell: '', built: '2026-12-03T10:00:00Z', commit: name })
}
const mark = (root, file, tag) => { const f = path.join(root, file); fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('<head>', `<head><meta name="lumen-live" content="${tag}">`)) }
const tagAll = tag => r => { mark(r, 'ui/index.html', tag); mark(r, 'pages/app.html', tag); mark(r, 'ui/menu.html', tag) }

// the fake release, with validators: an ETag per published manifest, 304 when the client already has it
let pub = null, seq = 0
const hits = { manifest: 0, m200: 0, m304: 0, zip: 0 }
const site = http.createServer((q, r) => {
  if (q.url === '/ui-manifest.json') hits.manifest++
  if (!pub) { r.writeHead(404); return r.end() }
  if (q.url === '/ui-manifest.json') {
    if (q.headers['if-none-match'] === pub.etag) { hits.m304++; r.writeHead(304, { etag: pub.etag }); return r.end() }
    hits.m200++; r.writeHead(200, { 'content-type': 'application/json', etag: pub.etag, 'last-modified': new Date().toUTCString() }); return r.end(pub.manifest)
  }
  if (q.url === '/ui-bundle.zip') { hits.zip++; r.writeHead(200, { 'content-type': 'application/zip' }); return r.end(pub.zip) }
  r.writeHead(404); r.end()
}).listen(0, '127.0.0.1')
const publish = name => {
  const dir = path.join(WORK, name, 'out')
  const manifest = fs.readFileSync(path.join(dir, 'ui-manifest.json'), 'utf8')
  pub = { manifest, zip: fs.readFileSync(path.join(dir, 'ui-bundle.zip')), etag: `"0x${(++seq).toString(16).padStart(12, '0')}"`, m: JSON.parse(manifest) }
  return pub.m
}

process.env.LUMEN_LIVEUI_FIRST = '400'      // real default: 5 s
process.env.LUMEN_LIVEUI_EVERY = '1500'     // real default: 10 minutes
process.env.LUMEN_LIVEUI_NUDGE = '1000'     // real default: 2 minutes
process.env.LUMEN_LIVEUI_RETRY = '400'      // apply retries (real: 15 s)
process.env.LUMEN_FAKE_IDLE_S = '0'         // how long since the last input (real: the system's idle time)
const good = makeBundle('good', tagAll('good'))
const good2 = makeBundle('good2', tagAll('good2'))

app.whenReady().then(() => { process.env.LUMEN_LIVEUI_BASE = `http://127.0.0.1:${site.address().port}`; main().catch(e => { ok(false, 'crash ' + (e && e.stack || e)); app.exit(1) }) })
const L = require('../src/main.js'); app.quit = () => {}
const LiveUI = L.__liveui
async function main() {
  const t0 = Date.now()
  for (let i = 0; i < 100 && !L.windows.length; i++) await wait(100)
  const until = async (f, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = await f(); if (v) return v; await wait(120) } return f() }
  const uiFile = w => decodeURIComponent(new URL(w.ui.webContents.getURL()).pathname)
  const liveTag = wc => wc.executeJavaScript(`(document.querySelector('meta[name="lumen-live"]') || {}).content || ''`).catch(() => '')
  const tabsDrawn = w => w.ui.webContents.executeJavaScript(`document.querySelectorAll('.tab, .pin').length`).catch(() => 0)
  const order = w => w.win.contentView.children.map(v => v.webContents ? v.webContents.id : -1).join(',')
  const js = (w, code) => w.ui.webContents.executeJavaScript(code).catch(e => 'ERR ' + e.message)

  // ---------------------------------------------------------------- cadence
  const src = fs.readFileSync(path.join(REPO, 'src', 'liveui.js'), 'utf8')
  ok(/LUMEN_LIVEUI_FIRST \|\| 5000\)/.test(src) && /LUMEN_LIVEUI_EVERY \|\| 10 \* 60e3\)/.test(src) && /LUMEN_LIVEUI_NUDGE \|\| 2 \* 60e3\)/.test(src), 'defaults: first check 5 s after launch, then every 10 minutes, a window coming forward at most every 2 minutes')
  const mainSrc = fs.readFileSync(path.join(REPO, 'src', 'main.js'), 'utf8')
  ok(/LUMEN_LIVEUI_IDLE_S \|\| 60\)/.test(mainSrc) && /LUMEN_LIVEUI_RETRY \|\| 15000\)/.test(mainSrc), 'defaults: a focused window counts as idle after 60 s without input; due work is retried every 15 s')
  const first = await until(() => LiveUI.info().lastCheck, 8000)
  ok(first > 0 && LiveUI.info().checks >= 1, `the first check runs by itself soon after launch, nobody asked (${first - t0} ms after the test started; result ${LiveUI.info().lastResult})`)
  const c0 = LiveUI.info().checks
  await wait(3400)
  ok(LiveUI.info().checks >= c0 + 1, `then on the steady clock (${LiveUI.info().checks - c0} more in 3.4 s at a 1.5 s test interval)`)

  // ---------------------------------------------------------------- a new bundle; then unchanged = 304, no zip
  const w1 = L.windows[0]
  ok(await until(async () => await tabsDrawn(w1) > 0), 'the first window is up on the built-in UI')
  w1.win.isFocused = () => true   // the window in front, being used
  // a Settings page in a background tab, a New Tab in front
  const setTab = w1.createTab('lumen://settings/general', { active: false })
  await until(() => setTab.view && setTab.view.webContents.executeJavaScript('!!document.querySelector("#main")').catch(() => false))
  const ntTab = w1.createTab('lumen://newtab', { active: true })
  await until(() => ntTab.view && ntTab.view.webContents.executeJavaScript('!!document.querySelector("#root > *")').catch(() => false))
  await wait(800)
  const tabsBefore = JSON.stringify(w1.order), activeBefore = w1.activeId, orderBefore = order(w1)
  // something is open in the chrome: the command bar
  await js(w1, `openCmd('newtab')`)
  ok(await until(() => js(w1, `window.__liveBusy()`), 3000) === true, 'the chrome says it is busy while the command bar is open')
  process.env.LUMEN_FAKE_IDLE_S = '120'
  const m1 = publish('good')
  ok(await until(() => LiveUI.info().id === m1.id, 6000), 'the published bundle is picked up by the steady check, no restart')
  ok(hits.zip === 1, 'its zip is downloaded once')
  await wait(1500)
  ok(w1.uiRoot === LiveUI.BUILTIN && await liveTag(w1.ui.webContents) === '', 'the chrome is not reloaded while the command bar is open, even when idle')
  // (between cases the user is "typing" (idle 0), so nothing moves while one thing closes and the next opens)
  process.env.LUMEN_FAKE_IDLE_S = '0'
  await js(w1, `closeCmd(true)`); await wait(300)
  // a Nova menu open
  L.__nova.popupMenu(w1, [{ label: 'One', click: () => {} }]); await until(() => L.__nova.state(w1).menuOpen, 3000)
  process.env.LUMEN_FAKE_IDLE_S = '120'
  await wait(1500)
  ok(w1.uiRoot === LiveUI.BUILTIN, 'nor while a right-click menu is open')
  process.env.LUMEN_FAKE_IDLE_S = '0'
  L.__nova.closeMenu(w1, 'close'); await wait(100)
  // the find bar open
  await js(w1, `openFind()`)
  ok(await until(() => js(w1, `window.__liveBusy()`), 3000) === true, 'the chrome says it is busy while the find bar is open')
  process.env.LUMEN_FAKE_IDLE_S = '120'
  await wait(1500)
  ok(w1.uiRoot === LiveUI.BUILTIN, 'nor while the find bar is open')
  process.env.LUMEN_FAKE_IDLE_S = '5'
  await js(w1, `closeFind()`)
  ok(await until(async () => await js(w1, `window.__liveBusy()`) === false, 3000), 'nothing open: the chrome says it is free')
  // focused and used: not idle
  await wait(1500)
  ok(w1.uiRoot === LiveUI.BUILTIN, 'nor while its window is in front and was used in the last 60 s')
  ok(await liveTag(setTab.view.webContents) === 'good', 'a Settings page in a background tab has already moved onto the bundle')
  ok(await liveTag(ntTab.view.webContents) === '', 'the New Tab in front of the user has not')

  // ---------------------------------------------------------------- idle: the chrome reloads in place
  process.env.LUMEN_FAKE_IDLE_S = '120'
  ok(await until(() => w1.uiRoot === path.join(UD, 'ui', m1.id), 4000), 'idle for 60 s with nothing open: the chrome reloads in place onto the bundle')
  ok(await until(async () => await tabsDrawn(w1) >= 3 && await liveTag(w1.ui.webContents) === 'good', 8000), 'it comes up from the bundle with its tabs drawn')
  ok(JSON.stringify(w1.order) === tabsBefore && w1.activeId === activeBefore, 'same tabs, same order, same active tab')
  ok(order(w1) === orderBefore, 'the window\'s views are in the same order (the chrome view was reused, nothing re-stacked)')
  ok(uiFile(w1).startsWith(path.join(UD, 'ui', m1.id)) && w1.liveApplied === 1, 'the window knows it runs the bundle')
  const st = await until(() => js(w1, `(() => { const a = [...document.querySelectorAll('.tab.active, .pin.active')]; return a.length === 1 })()`), 4000)
  ok(st === true, 'the active tab is drawn as active again')
  // its menus come from the bundle too
  L.__nova.popupMenu(w1, [{ label: 'Two', click: () => {} }]); await until(() => L.__nova.state(w1).menuView, 4000); await wait(500)
  const mv = L.__nova.state(w1).menuView
  ok(mv && await liveTag(mv.webContents) === 'good', 'its right-click menus are made again from the bundle')
  L.__nova.closeMenu(w1, 'close')
  ok(await liveTag(ntTab.view.webContents) === '', 'the New Tab in front still has not reloaded (the user is looking at it)')
  // the window goes to the back: the page in front moves too
  w1.win.isFocused = () => false; w1.win.emit('blur')
  ok(await until(async () => await liveTag(ntTab.view.webContents) === 'good', 6000), 'once the window is in the back, the New Tab moves onto the bundle too')
  ok(await until(() => ntTab.view.webContents.executeJavaScript('!!document.querySelector("#root > *")').catch(() => false), 6000), 'and draws')

  // ---------------------------------------------------------------- unchanged manifest: a 304, no zip
  const z0 = hits.zip, s0 = hits.m304
  await wait(3500)
  ok(hits.m304 >= s0 + 1 && hits.zip === z0, `an unchanged manifest is answered 304 and nothing is downloaded (${hits.m304 - s0} empty replies)`)
  ok(LiveUI.info().lastResult === 'unchanged', 'the check says unchanged')

  // ---------------------------------------------------------------- a window coming forward: throttled
  await LiveUI.check()
  const n0 = LiveUI.info().checks
  w1.win.emit('focus'); app.emit('activate'); await wait(50)
  ok(LiveUI.info().checks === n0, 'a window coming forward right after a check does not check again (throttled)')
  process.env.LUMEN_LIVEUI_NUDGE = '0'
  w1.win.emit('focus'); await wait(10); w1.win.emit('focus'); await wait(300)
  ok(LiveUI.info().checks >= n0 + 1 && LiveUI.info().checks <= n0 + 2, `past the throttle it checks (${LiveUI.info().checks - n0}; the steady clock may add one)`)
  process.env.LUMEN_LIVEUI_NUDGE = '1000'

  // ---------------------------------------------------------------- an unfocused second window moves at once
  process.env.LUMEN_FAKE_IDLE_S = '0'
  const m2 = publish('good2')
  ok(await until(() => LiveUI.info().id === m2.id, 6000), 'a second bundle is picked up')
  ok(await until(() => w1.uiRoot === path.join(UD, 'ui', m2.id), 5000) && await until(async () => await liveTag(w1.ui.webContents) === 'good2', 6000), 'a window in the back moves even while the user is busy elsewhere')
  // a page with text being typed in it (checked at the end, once it has been due while its window was in the back)
  w1.win.isFocused = () => true
  const typed = w1.createTab('lumen://newtab', { active: true }); await until(() => typed.view && typed.view.webContents.executeJavaScript('!!document.querySelector("#q")').catch(() => false), 8000)
  await typed.view.webContents.executeJavaScript(`(() => { const q = document.getElementById('q'); q.focus(); q.value = 'half typed'; return true })()`)
  await wait(300)

  // ---------------------------------------------------------------- the page guard
  const broken = makeBundle('brokenpage', r => { tagAll('brokenpage')(r); fs.writeFileSync(path.join(r, 'pages', 'app.js'), 'this is not javascript (') })
  const mb = publish('brokenpage')
  ok(await until(() => LiveUI.__state().active === mb.id || LiveUI.__state().bad.includes(mb.id), 6000), 'a bundle whose pages do not draw is downloaded (it verifies)')
  ok(await until(() => LiveUI.__state().bad.includes(mb.id), 15000), 'a page reloaded onto it does not draw: the bundle is marked bad')
  ok(await until(() => setTab.view.webContents.executeJavaScript('!!document.querySelector("#main")').catch(() => false), 8000) && await liveTag(setTab.view.webContents) === '', 'and that page comes back from the built-in UI and draws')
  ok(LiveUI.latest() === LiveUI.BUILTIN, 'nothing more is moved onto the bad bundle')
  await wait(1500)
  ok(w1.uiRoot === path.join(UD, 'ui', m2.id) && await tabsDrawn(w1) > 0, 'the chrome that came up from the earlier bundle keeps running')

  // ---------------------------------------------------------------- the chrome guard, in place
  const bc = makeBundle('brokenchrome', r => { fs.writeFileSync(path.join(r, 'ui', 'ui.js'), 'this is not javascript (') })
  process.env.LUMEN_LIVEUI_GUARD_MS = '3000'
  w1.win.isFocused = () => false
  const mc = publish('brokenchrome')
  ok(await until(() => w1.uiFallback, 25000), 'a chrome reloaded in place that does not come up is tried once more, then falls back')
  ok(await until(async () => await tabsDrawn(w1) > 0, 10000) && uiFile(w1).startsWith(path.join(REPO, 'ui')), 'the window is back on the built-in UI with its tabs drawn')
  ok(LiveUI.__state().bad.includes(mc.id), 'and that bundle is marked bad')
  ok(JSON.stringify(w1.order.filter(id => id !== typed.id)) === tabsBefore, 'no tab was lost on the way')
  ok(await typed.view.webContents.executeJavaScript(`document.getElementById('q') && document.getElementById('q').value`).catch(() => '') === 'half typed', 'a page with text being typed in it was left alone (its window in the back)')

  clearTimeout(guard)
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); fs.appendFileSync(LOG, (fails ? `${fails} FAILED` : 'ALL PASSED') + '\n')
  app.exit(fails ? 1 : 0)
}
