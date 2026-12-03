// 4.7.0: live UI updates. A fake `ui-live` release on a local server (LUMEN_LIVEUI_BASE): a bundle made by
// build/ui-bundle.js from this repo's ui/ and pages/ with a marker added. Checks: nothing changes for the window that
// is open; a verified bundle lands in userData/ui/<id>; the next window's chrome, its menus and the next New Tab and
// Settings page come from it; a bundle that does not match its fingerprint, has a file that does not match, reaches
// outside ui/ and pages/, needs a newer Lumen or is older than this one is refused; a bundle whose chrome does not come
// up is retried once, then marked bad and every new window is back on the built-in UI; the choice survives a restart
// (read again from disk) and a bad bundle is never taken again; automatic updates off means no checks.
// Run: xvfb-run -a npx electron test/liveui470.js --no-sandbox   (log: /tmp/lumen-liveui470.log)
const fs = require('fs'), http = require('http'), path = require('path'), os = require('os')
const { app } = require('electron')
const UD = '/tmp/lumen-liveui470'
fs.rmSync(UD, { recursive: true, force: true }); app.setPath('userData', UD)
const PKG = require('../package.json'); app.setVersion(PKG.version)
const LOG = '/tmp/lumen-liveui470.log'; fs.writeFileSync(LOG, '')
let fails = 0; const ok = (c, m) => { const l = (c ? 'PASS ' : 'FAIL ') + m; console.log(l); fs.appendFileSync(LOG, l + '\n'); if (!c) fails++ }
const wait = ms => new Promise(r => setTimeout(r, ms))
const guard = setTimeout(() => { console.log('TIMEOUT'); fs.appendFileSync(LOG, 'FAIL timeout\n'); app.exit(1) }, 300000)
const REPO = path.join(__dirname, '..')
const Bundle = require('../build/ui-bundle.js')

// a copy of ui/ and pages/ with changes, built into a bundle
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'liveui470-'))
function makeBundle(name, edit, o = {}) {
  const root = path.join(WORK, name)
  fs.rmSync(root, { recursive: true, force: true }); fs.mkdirSync(root, { recursive: true })
  fs.cpSync(path.join(REPO, 'ui'), path.join(root, 'ui'), { recursive: true })
  fs.cpSync(path.join(REPO, 'pages'), path.join(root, 'pages'), { recursive: true })
  const pkg = { ...PKG, version: o.base || PKG.version }; fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify(pkg))
  if (edit) edit(root)
  return Bundle.build(root, path.join(root, 'out'), { minShell: o.minShell || '', built: '2026-12-01T10:00:00Z', commit: name })
}
const mark = (root, file, tag) => { const f = path.join(root, file); fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('<head>', `<head><meta name="lumen-live" content="${tag}">`)) }
const good = makeBundle('good', r => { mark(r, 'ui/index.html', 'good'); mark(r, 'pages/app.html', 'good'); mark(r, 'ui/menu.html', 'good') })
ok(good.files.some(f => f.p === 'ui/index.html') && good.files.some(f => f.p === 'pages/app.html') && good.files.every(f => /^(ui|pages)\//.test(f.p)), `the bundle builder packs ui/ and pages/ only (${good.files.length} files, ${good.size} bytes)`)

// the fake release: serve whichever bundle is "published"
let pub = null, hits = 0
const site = http.createServer((q, r) => {
  hits++
  if (!pub) { r.writeHead(404); return r.end() }
  if (q.url === '/ui-manifest.json') { r.writeHead(200, { 'content-type': 'application/json' }); return r.end(pub.manifest) }
  if (q.url === '/ui-bundle.zip') { r.writeHead(200, { 'content-type': 'application/zip' }); return r.end(pub.zip) }
  r.writeHead(404); r.end()
}).listen(0, '127.0.0.1')
const publish = (name, patch = {}, zipPatch) => {
  const dir = path.join(WORK, name, 'out')
  const m = { ...JSON.parse(fs.readFileSync(path.join(dir, 'ui-manifest.json'), 'utf8')), ...patch }
  let zip = fs.readFileSync(path.join(dir, 'ui-bundle.zip')); if (zipPatch) zip = zipPatch(zip)
  pub = { manifest: JSON.stringify(m), zip, m }
  return m
}
process.env.LUMEN_LIVEUI_FIRST = '600000'   // the test runs the checks itself
process.env.LUMEN_LIVEUI_NUDGE = '1e9'      // 4.7.5: no checks when a window comes forward either
process.env.LUMEN_LIVEUI_INPLACE = '0'     // 4.7.5: open windows are not moved in place here (test/liveui475.js covers that)

app.whenReady().then(() => { process.env.LUMEN_LIVEUI_BASE = `http://127.0.0.1:${site.address().port}`; main().catch(e => { ok(false, 'crash ' + (e && e.stack || e)); app.exit(1) }) })
const L = require('../src/main.js'); app.quit = () => {}
const LiveUI = L.__liveui
async function main() {
  for (let i = 0; i < 100 && !L.windows.length; i++) await wait(100)
  await wait(3000)
  const until = async (f, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = await f(); if (v) return v; await wait(150) } return f() }
  const w1 = L.windows[0]
  const uiFile = w => decodeURIComponent(new URL(w.ui.webContents.getURL()).pathname)
  const liveTag = wc => wc.executeJavaScript(`(document.querySelector('meta[name="lumen-live"]') || {}).content || ''`).catch(() => '')
  const tabsDrawn = w => w.ui.webContents.executeJavaScript(`document.querySelectorAll('.tab, .pin').length`).catch(() => 0)
  ok(uiFile(w1).startsWith(path.join(REPO, 'ui')) && !LiveUI.info().live, 'with no bundle the first window runs the built-in UI')

  // ---------------------------------------------------------------- refused bundles
  pub = null
  ok(await LiveUI.check() === 'no bundle', 'no release yet: nothing happens')
  publish('good', {}, z => { const b = Buffer.from(z); b[b.length - 40] ^= 0xff; return b })
  ok(await LiveUI.check() === 'refused' && !LiveUI.info().live, 'a zip that does not match its sha256 is thrown away')
  const m0 = publish('good'); const fl = JSON.parse(pub.manifest); fl.files[0].sha256 = '0'.repeat(64); pub.manifest = JSON.stringify(fl)
  ok(await LiveUI.check() === 'refused', 'a file that does not match its sha256 is refused')
  publish('good', { minShell: '99.0.0' })
  ok(await LiveUI.check() === 'needs a newer Lumen', 'a bundle that needs a newer Lumen (min shell) is skipped')
  makeBundle('old', null, { base: '4.0.0', minShell: '4.0.0' }); publish('old')
  ok(await LiveUI.check() === 'older than this Lumen', 'a bundle older than the UI built into this Lumen is skipped')
  // a bundle that reaches outside ui/ and pages/ (a preload, the main process): refused, nothing unpacked
  const evil = Bundle.makeZip([{ name: 'ui/index.html', data: Buffer.from('<head></head>') }, { name: 'pages/app.html', data: Buffer.from('x') }, { name: 'src/preload-ui.js', data: Buffer.from('bad()') }])
  const sha = b => require('crypto').createHash('sha256').update(b).digest('hex')
  const em = { format: 1, id: sha(evil).slice(0, 16), sha256: sha(evil), size: evil.length, base: PKG.version, minShell: PKG.version, files: [['ui/index.html', '<head></head>'], ['pages/app.html', 'x'], ['src/preload-ui.js', 'bad()']].map(([p, d]) => ({ p, sha256: sha(Buffer.from(d)), size: d.length })) }
  pub = { manifest: JSON.stringify(em), zip: evil }
  ok(await LiveUI.check() === 'refused' && !fs.existsSync(path.join(UD, 'ui', em.id)), 'a bundle with anything outside ui/ and pages/ (a preload) is refused')
  const trav = Bundle.makeZip([{ name: 'ui/../../evil.js', data: Buffer.from('x') }])
  ok((() => { try { LiveUI.install(trav, { ...em, sha256: sha(trav), files: [{ p: 'ui/../../evil.js', sha256: sha(Buffer.from('x')) }] }); return false } catch { return true } })() && !fs.existsSync(path.join(UD, 'evil.js')), 'a path that climbs out of the bundle is refused')

  // ---------------------------------------------------------------- a good bundle
  const m = publish('good')
  ok(await LiveUI.check() === 'ready', 'a verified bundle is taken')
  const bdir = path.join(UD, 'ui', m.id)
  ok(fs.existsSync(path.join(bdir, 'ui', 'index.html')) && fs.existsSync(path.join(bdir, 'pages', 'app.html')) && LiveUI.verifyDir(bdir, m), 'it is unpacked to userData/ui/<id> and every file checks out')
  ok(!fs.existsSync(path.join(bdir, 'src')) && !fs.readdirSync(bdir).some(x => !['ui', 'pages', 'manifest.json'].includes(x)), 'only ui/ and pages/ (and its manifest) are there')
  ok(uiFile(w1).startsWith(path.join(REPO, 'ui')) && await liveTag(w1.ui.webContents) === '', 'the window that is open keeps running what it loaded')
  ok(await LiveUI.check() === 'current', 'the same bundle again: nothing to do')
  // the next window
  const w2 = L.createWindow({}); await until(async () => await tabsDrawn(w2) > 0, 10000)
  ok(uiFile(w2).startsWith(bdir) && await liveTag(w2.ui.webContents) === 'good', 'the next window\'s chrome comes from the bundle')
  ok(await tabsDrawn(w2) > 0, 'and draws its tabs')
  ok(w2.uiRoot === bdir, 'the window knows which UI it runs')
  // its Nova menu view
  L.__nova.popupMenu(w2, [{ label: 'One', click: () => {} }]); await until(() => L.__nova.state(w2).menuView, 4000); await wait(500)
  const mv = L.__nova.state(w2).menuView
  ok(mv && decodeURIComponent(new URL(mv.webContents.getURL()).pathname).startsWith(bdir) && await liveTag(mv.webContents) === 'good', 'its right-click menus come from the bundle too')
  L.__nova.closeMenu(w2, 'close')
  // the next New Tab and Settings page
  const nt = w2.createTab('lumen://settings/general', { active: true })
  await until(() => nt.view && nt.view.webContents.executeJavaScript('!!document.querySelector("#main")').catch(() => false), 8000)
  ok(await liveTag(nt.view.webContents) === 'good', 'the next internal page (Settings) comes from the bundle')
  ok(await nt.view.webContents.executeJavaScript(`typeof ICONS === 'object' && !!document.querySelector('.nav')`), 'and works, its scripts and icons included')
  const info = await w2.ui.webContents.executeJavaScript(`api.do('liveUI')`).catch(() => null)
  ok(info && info.live && info.id === m.id, 'the chrome can tell which bundle is live: ' + JSON.stringify(info))

  const ab = w2.createTab('lumen://settings/about', { active: true })
  ok(await until(() => ab.view && ab.view.webContents.executeJavaScript(`(document.getElementById('lvp') || {}).textContent || ''`).then(t => /^Refreshed/.test(t)).catch(() => false), 8000), 'Settings, About says the interface was refreshed')

  // ---------------------------------------------------------------- the guard
  const broken = makeBundle('broken', r => { fs.writeFileSync(path.join(r, 'ui', 'ui.js'), 'this is not javascript (') })
  publish('broken')
  ok(await LiveUI.check() === 'ready', 'a newer bundle replaces it')
  const w3 = L.createWindow({}); await until(async () => w3.uiFallback || false, 30000)
  ok(w3.uiTries >= 2 && w3.uiFallback, `a chrome that does not come up is tried again once, then falls back (tries ${w3.uiTries})`)
  ok(await until(async () => await tabsDrawn(w3) > 0, 10000) && uiFile(w3).startsWith(path.join(REPO, 'ui')), 'that window is back on the built-in UI, tabs drawn')
  ok(LiveUI.__state().bad.includes(broken.id) && !LiveUI.info().live, 'the bundle is marked bad')
  const w4 = L.createWindow({}); await until(async () => await tabsDrawn(w4) > 0, 10000)
  ok(uiFile(w4).startsWith(path.join(REPO, 'ui')), 'every new window is on the built-in UI after that')
  ok(await LiveUI.check() === 'bad', 'and the bad bundle is never taken again')
  ok(fs.readFileSync(path.join(app.getPath('logs'), 'lumen.log'), 'utf8').includes('marked bad'), 'the log says why')
  w3.win.close(); w4.win.close(); await wait(500)

  // ---------------------------------------------------------------- a restart reads the choice from disk
  const g2 = makeBundle('good2', r => { mark(r, 'ui/index.html', 'good2') }); publish('good2')
  ok(await LiveUI.check() === 'ready', 'a good bundle after a bad one is taken')
  const st = LiveUI.__state()
  ok(st.active === g2.id && fs.existsSync(path.join(UD, 'ui', g2.id)) && !fs.existsSync(path.join(UD, 'ui', broken.id)), 'old bundles are cleared away, the active one stays')
  // tamper with a file on disk: the next launch must not use it
  fs.appendFileSync(path.join(UD, 'ui', g2.id, 'ui', 'ui.js'), '\n// changed')
  ok(!LiveUI.verifyDir(path.join(UD, 'ui', g2.id), JSON.parse(fs.readFileSync(path.join(UD, 'ui', g2.id, 'manifest.json'), 'utf8'))), 'a bundle changed on disk no longer checks out (the next launch uses the built-in UI)')

  // the next launch reads the choice from disk again: a bundle changed on disk is dropped, not served
  LiveUI.start({})
  ok(LiveUI.__state().bad.includes(g2.id) && !LiveUI.__state().active, 'the next launch finds it changed and goes back to the built-in UI')
  const w5 = L.createWindow({}); await until(async () => await tabsDrawn(w5) > 0, 10000)
  ok(uiFile(w5).startsWith(path.join(REPO, 'ui')), 'new windows use the built-in UI then')
  w5.win.close(); await wait(300)

  // ---------------------------------------------------------------- automatic updates off
  L.D.settings.set({ autoUpdate: false })
  ok(await LiveUI.check() === 'off', 'with automatic updates off Lumen does not check')
  L.D.settings.set({ autoUpdate: true })

  ok(LiveUI.fits({ ...m, minShell: PKG.version, base: PKG.version }) === '' && LiveUI.fits({ ...m, id: 'x' }) === 'bad manifest', 'manifests are checked field by field')
  clearTimeout(guard)
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); fs.appendFileSync(LOG, (fails ? `${fails} FAILED` : 'ALL PASSED') + '\n')
  app.exit(fails ? 1 : 0)
}
