// 4.6.8: the update card no longer covers the page. With a (fake) staged update: no card opens by itself, a small
// Update button shows in the toolbar (and in the sidebar layout) only while an update is staged, a click installs,
// the menu's What's new opens the card on demand, Later hides the button, and quitting installs the staged update
// (the real swap script, run against a fake Lumen.app) with Lumen exiting well inside the 3 s quit watchdog. A staged
// copy that is broken leaves the old app in place.
// Run: xvfb-run -a npx electron test/updbtn468.js --no-sandbox   (log: /tmp/lumen-updbtn468.log)
// The test runs itself again as a child Lumen for each scenario; the swap finishes after the child has exited.
const fs = require('fs'), path = require('path'), { spawn } = require('child_process')
const { app, BrowserWindow } = require('electron')
const CHILD = process.env.UPDBTN_CHILD
const LOG = '/tmp/lumen-updbtn468.log'
const wait = ms => new Promise(r => setTimeout(r, ms))
const OLD_V = '99.0.0', NEW_V = '99.1.0'
const plist = v => `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>CFBundleShortVersionString</key>\n<string>${v}</string></dict></plist>`
// a stand-in Lumen.app: Contents/Info.plist with its version, and an executable Contents/MacOS/Lumen
function fakeApp(dir, v, { exe = true } = {}) {
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(path.join(dir, 'Contents', 'MacOS'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'Contents', 'Info.plist'), plist(v))
  if (exe) { fs.writeFileSync(path.join(dir, 'Contents', 'MacOS', 'Lumen'), '#!/bin/sh\necho ' + v + '\n'); fs.chmodSync(path.join(dir, 'Contents', 'MacOS', 'Lumen'), 0o755) }
  fs.writeFileSync(path.join(dir, 'Contents', 'which.txt'), v)
}
const which = dir => { try { return fs.readFileSync(path.join(dir, 'Contents', 'which.txt'), 'utf8') } catch { return null } }
const UD = sc => '/tmp/lumen-updbtn468-' + sc, APPDIR = sc => UD(sc) + '-apps/Lumen.app'

if (!CHILD) {
  // ---------------------------------------------------------------- the runner
  fs.writeFileSync(LOG, '')
  let fails = 0; const ok = (c, m) => { const l = (c ? 'PASS ' : 'FAIL ') + m; console.log(l); fs.appendFileSync(LOG, l + '\n'); if (!c) fails++ }
  app.on('window-all-closed', () => {})
  const run = sc => new Promise(resolve => {
    const out = `/tmp/lumen-updbtn468-${sc}.json`; fs.rmSync(out, { force: true })
    const p = spawn(process.execPath, [__filename, '--no-sandbox'], { env: { ...process.env, UPDBTN_CHILD: sc, LUMEN_FAKE_BUNDLE: APPDIR(sc) }, stdio: ['ignore', 'pipe', 'pipe'] })
    let txt = ''; p.stdout.on('data', d => { txt += d }); p.stderr.on('data', d => { txt += d })
    const kill = setTimeout(() => { try { p.kill('SIGKILL') } catch {} }, 90000)
    p.on('exit', (code, sig) => {
      clearTimeout(kill); const end = Date.now()
      let r = null; try { r = JSON.parse(fs.readFileSync(out, 'utf8')) } catch {}
      for (const l of txt.split('\n')) if (/^(PASS|FAIL) /.test(l)) ok(l.startsWith('PASS'), sc + ': ' + l.slice(5))
      resolve({ code, sig, r, quitMs: r && r.quitAt ? end - r.quitAt : null, txt })
    })
  })
  // the swap runs in a detached helper that waits for Lumen to exit: give it a moment to finish
  const settle = async (sc, done) => { for (let i = 0; i < 100 && !done(); i++) await wait(150) }
  app.whenReady().then(async () => {
    // 1. the button, the menu, Later, then quitting installs
    const a = await run('ui')
    ok(a.r && a.r.done, 'ui: the scenario ran to the end (exit ' + a.code + ')')
    ok(a.quitMs != null && a.quitMs < 3000, 'quitting with a staged update exited inside the 3 s watchdog: ' + a.quitMs + ' ms')
    ok(a.sig !== 'SIGKILL', 'Lumen was not killed to get it closed')
    const app1 = APPDIR('ui'), ud1 = UD('ui')
    await settle('ui', () => which(app1) === NEW_V && !fs.existsSync(app1 + '.old'))
    ok(which(app1) === NEW_V, 'after quitting, Lumen.app is the new version (' + which(app1) + ')')
    ok(!fs.existsSync(app1 + '.old'), 'the old copy was cleaned up')
    ok(fs.existsSync(path.join(app1, 'Contents', 'MacOS', 'Lumen')), 'the new copy has its executable')
    ok(!fs.existsSync(path.join(ud1, 'update', 'Lumen.app')), 'the staged copy was used up')
    ok(fs.existsSync(path.join(ud1, 'just-updated')), 'the next launch knows it was just updated (the log says so; the Update pill says Updated to)')
    let ulog = ''; try { ulog = fs.readFileSync(path.join(ud1, 'logs', 'update.log'), 'utf8') } catch { try { ulog = fs.readFileSync(path.join(app.getPath('logs').replace(/[^/]+$/, ''), 'update.log'), 'utf8') } catch {} }
    const logs = (() => { try { const lg = a.r.logs; return fs.readFileSync(path.join(lg, 'update.log'), 'utf8') } catch { return ulog } })()
    ok(/relaunch=0/.test(logs) && /swapped/.test(logs) && /stays closed, ok=1/.test(logs), 'the swap ran without a relaunch and finished: ' + JSON.stringify(logs.split('\n').filter(Boolean).slice(-3)))
    // 2. a broken staged copy (no executable): the old app stays and still opens
    const b = await run('broken')
    ok(b.r && b.r.done, 'broken: the scenario ran to the end (exit ' + b.code + ')')
    ok(b.quitMs != null && b.quitMs < 3000, 'broken: quit exited inside the watchdog: ' + b.quitMs + ' ms')
    const app2 = APPDIR('broken')
    let blog = ''; await settle('broken', () => { try { blog = fs.readFileSync(path.join(b.r.logs, 'update.log'), 'utf8') } catch {} return /=== done/.test(blog) })
    ok(/rolling back/.test(blog), 'broken: the swap noticed the incomplete copy and rolled back: ' + JSON.stringify(blog.split('\n').filter(Boolean).slice(-2)))
    ok(which(app2) === OLD_V && fs.existsSync(path.join(app2, 'Contents', 'MacOS', 'Lumen')), 'broken: the old Lumen.app is back in place, whole (' + which(app2) + ')')
    ok(!fs.existsSync(app2 + '.old'), 'broken: no stray .old copy left behind')
    ok(!fs.existsSync(path.join(UD('broken'), 'just-updated')), 'broken: the next launch does not claim it was updated')
    console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); fs.appendFileSync(LOG, (fails ? `${fails} FAILED` : 'ALL PASSED') + '\n'); app.exit(fails ? 1 : 0)
  })
} else {
  // ---------------------------------------------------------------- one child Lumen
  const ud = UD(CHILD)
  fs.rmSync(ud, { recursive: true, force: true }); app.setPath('userData', ud)
  fs.mkdirSync(path.join(ud, 'logs'), { recursive: true }); app.setAppLogsPath(path.join(ud, 'logs'))
  const OUT = `/tmp/lumen-updbtn468-${CHILD}.json`, res = { logs: path.join(ud, 'logs') }
  const save = () => fs.writeFileSync(OUT, JSON.stringify(res))
  const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m)
  const guard = setTimeout(() => { console.log('FAIL child timeout'); app.exit(3) }, 70000)
  // the installed app and the staged update, as the updater would have left them
  fakeApp(APPDIR(CHILD), OLD_V)
  const staged = path.join(ud, 'update', 'Lumen.app'); fakeApp(staged, NEW_V, { exe: CHILD !== 'broken' })
  const L = require('../src/main.js'), Updater = require('../src/updater.js')
  const cards = () => BrowserWindow.getAllWindows().filter(w => !w.isDestroyed() && /update\.html/.test(w.webContents.getURL()))
  const skipIntro = async w => { const ex = s => w.ui.webContents.executeJavaScript(s); for (let i = 0; i < 30 && await ex(`!!document.getElementById('intro')`); i++) { await ex(`document.querySelector('#intro .skip') && document.querySelector('#intro .skip').click(); document.querySelector('#intro .no') && document.querySelector('#intro .no').click(); 1`); await wait(300) } }
  app.on('before-quit', () => { res.quitAt = res.quitAt || Date.now(); save() })
  app.on('window-all-closed', () => {})
  app.whenReady().then(async () => {
    for (let i = 0; i < 100 && !L.windows.length; i++) await wait(100)
    const w = L.windows[0]; for (let i = 0; i < 100 && !w.win.isVisible(); i++) await wait(100); await wait(1500)
    await skipIntro(w)
    const ex = s => w.ui.webContents.executeJavaScript(s)
    const btn = () => ex(`(() => { const b = document.getElementById('btn-update'), r = b.getBoundingClientRect(), cs = getComputedStyle(b); return { show: b.classList.contains('show') && cs.display !== 'none' && r.width > 20, w: r.width, h: r.height, x: r.left, y: r.top, right: r.right, bottom: r.bottom, title: b.title || b.dataset.tip || '', label: (b.querySelector('.up-l') || {}).textContent, chev: !!b.querySelector('.up-chev'), bg: cs.backgroundColor, fg: cs.color, anim: cs.animationName, tf: b.style.transform, op: b.style.opacity, iw: innerWidth, ih: innerHeight } })()`)
    if (CHILD === 'ui') {
      let b = await btn()
      ok(!b.show, 'no Update button while nothing is staged')
      ok(!Updater.isReady(), 'nothing is staged yet')
      // the end of a finished download: a staged copy of the new version
      Updater.__staged(staged, 'v' + NEW_V, ['A small Update button', 'Installs when you quit'])
      await wait(150)
      b = await btn()
      ok(b.show, 'the Update button appears once an update is staged')
      await wait(1600)
      ok(cards().length === 0 && !Updater.__card(), 'no update card opened by itself (' + cards().length + ' card windows)')
      b = await btn()
      ok(b.label === 'Update' && b.chev, 'it is a small pill: "' + b.label + '" with a chevron for its menu')
      ok(b.h <= 26 && b.w < 110, `it is compact: ${Math.round(b.w)} x ${Math.round(b.h)}`)
      ok(b.title === 'A new Wisp is ready. Restart to update', 'the tooltip says Lumen, no number: ' + b.title)
      ok(b.bg === 'rgb(124, 58, 237)', 'it is the Wisp accent (violet): ' + b.bg)
      ok(b.fg === 'rgb(246, 243, 237)', 'with paper text: ' + b.fg)
      ok(b.anim === 'none' && !b.tf && !b.op, `nothing loops and the entrance spring has settled (animation ${b.anim}, transform "${b.tf}")`)
      ok(b.x >= 0 && b.right <= b.iw && b.y >= 0 && b.bottom <= b.ih, `it sits inside the window (${Math.round(b.x)}, ${Math.round(b.y)})`)
      ok(await ex(`(() => { const b = document.getElementById('btn-update').getBoundingClientRect(), s = document.getElementById('sidebar').getBoundingClientRect(); return b.top >= s.top && b.bottom <= s.bottom })()`), 'tabs on top: it is in the toolbar')
      // the sidebar layout: it moves to the sidebar's bottom row
      L.D.settings.set({ tabLayout: 'side' }); await ex(`api.do('setSetting','tabLayout','side')`); await wait(1200)
      const side = await ex(`(() => { const b = document.getElementById('btn-update').getBoundingClientRect(), s = document.getElementById('sidebar').getBoundingClientRect(); return { show: b.width > 20, inside: b.left >= s.left - 1 && b.right <= s.right + 1 && b.top >= s.top && b.bottom <= s.bottom, low: b.top > s.top + s.height / 2 } })()`)
      ok(side.show && side.inside && side.low, 'sidebar layout: it sits in the sidebar\'s bottom row ' + JSON.stringify(side))
      await ex(`api.do('setSetting','tabLayout','top')`); L.D.settings.set({ tabLayout: 'top' }); await wait(1000)
      // a click installs (with the restart screen); stand in for install so this Lumen keeps running
      const realInstall = Updater.install, calls = []
      Updater.install = (...x) => { calls.push(x); return Updater.getState() }
      await ex(`document.getElementById('btn-update').click(); 1`); await wait(400)
      ok(calls.length === 1 && calls[0][0] === true, 'clicking Update installs and restarts: install(' + JSON.stringify(calls[0] || []) + ')')
      // the menu: right-click opens it, What's new opens the card on demand
      await ex(`document.getElementById('btn-update').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); 1`); await wait(900)
      ok(calls.length === 1, 'right-click opens the menu and does not install')
      try { L.__nova.closeMenu(w, 'test') } catch {}
      await ex(`api.do('update', 'whatsnew')`); await wait(1500)
      ok(!!Updater.__card() && cards().length === 1, "What's new opens the update card, on demand")
      Updater.closeCard(); await wait(300)
      // Later: hidden until the next launch, still staged (quitting still installs)
      await ex(`api.do('update', 'later')`); await wait(400)
      b = await btn()
      ok(!b.show, 'Later hides the Update button')
      ok(Updater.isReady(), 'the update stays staged, so quitting still installs it')
      ok(cards().length === 0, 'and no card is left open')
      Updater.install = realInstall
      res.done = true; save(); clearTimeout(guard)
      app.quit()   // before-quit: install(false, { fromQuit: true }) with the real swap script
      return
    }
    if (CHILD === 'broken') {
      Updater.__staged(staged, 'v' + NEW_V, [])
      await wait(800)
      ok(cards().length === 0, 'no update card opened by itself')
      res.done = true; save(); clearTimeout(guard)
      app.quit()
    }
  })
}
