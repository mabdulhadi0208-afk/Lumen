// 4.6.7: no ghost windows. Closing a window takes its helpers with it (intro, Downloads popover, right-click menu,
// dialog), the update card goes when the last window does or Lumen quits, nothing stays visible while Lumen quits, and
// quitting always finishes in time (a 3 s watchdog), with a download running, with every helper open, and with a page
// that asks "Leave this page?".
// Run: xvfb-run -a npx electron test/ghost467.js --no-sandbox   (log: /tmp/lumen-ghost467.log)
// The test runs itself again as a child Lumen for each quit scenario and times how long each takes to exit.
const fs = require('fs'), http = require('http'), path = require('path'), { spawn } = require('child_process')
const { app, BrowserWindow, BaseWindow } = require('electron')
const CHILD = process.env.GHOST_CHILD
const LOG = '/tmp/lumen-ghost467.log'
const wait = ms => new Promise(r => setTimeout(r, ms))

if (!CHILD) {
  // ---------------------------------------------------------------- the runner
  fs.writeFileSync(LOG, '')
  let fails = 0; const ok = (c, m) => { const l = (c ? 'PASS ' : 'FAIL ') + m; console.log(l); fs.appendFileSync(LOG, l + '\n'); if (!c) fails++ }
  app.on('window-all-closed', () => {})
  const run = sc => new Promise(resolve => {
    const out = `/tmp/lumen-ghost467-${sc}.json`; fs.rmSync(out, { force: true })
    const p = spawn(process.execPath, [__filename, '--no-sandbox'], { env: { ...process.env, GHOST_CHILD: sc }, stdio: ['ignore', 'pipe', 'pipe'] })
    let txt = ''; p.stdout.on('data', d => { txt += d }); p.stderr.on('data', d => { txt += d })
    const kill = setTimeout(() => { try { p.kill('SIGKILL') } catch {} }, 60000)
    p.on('exit', (code, sig) => {
      clearTimeout(kill); const end = Date.now()
      let r = null; try { r = JSON.parse(fs.readFileSync(out, 'utf8')) } catch {}
      for (const l of txt.split('\n')) if (/^(PASS|FAIL) /.test(l)) ok(l.startsWith('PASS'), sc + ': ' + l.slice(5))
      resolve({ code, sig, r, quitMs: r && r.quitAt ? end - r.quitAt : null, txt })
    })
  })
  app.whenReady().then(async () => {
    const a = await run('close')
    ok(a.code === 0 && a.r && a.r.done, 'close: the window scenarios ran to the end (exit ' + a.code + ')')
    for (const sc of ['quit-helpers', 'quit-download', 'quit-unload', 'quit-hang']) {
      const r = await run(sc)
      ok(r.r && r.r.quitAt, sc + ': Lumen started to quit')
      ok(r.sig !== 'SIGKILL' || (r.quitMs != null && r.quitMs < 6000), sc + ': it was not killed by the test')
      ok(r.quitMs != null && r.quitMs < (sc === 'quit-hang' ? 5500 : 4500), sc + ': the process exited in time: ' + r.quitMs + ' ms')
      ok(r.r && r.r.visibleAfterQuit === 0, sc + ': nothing was left visible once quitting began: ' + (r.r && r.r.visibleAfterQuit))
      if (r.quitMs == null || r.quitMs > 5500) console.log(r.txt.split('\n').slice(-15).join('\n'))
    }
    console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); app.exit(fails ? 1 : 0)
  })
} else {
  // ---------------------------------------------------------------- one child Lumen
  const UD = '/tmp/lumen-ghost467-' + CHILD
  fs.rmSync(UD, { recursive: true, force: true }); app.setPath('userData', UD)
  fs.mkdirSync(UD + '-files', { recursive: true }); app.setPath('downloads', UD + '-files')
  const OUT = `/tmp/lumen-ghost467-${CHILD}.json`, res = {}
  const save = () => fs.writeFileSync(OUT, JSON.stringify(res))
  const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m)
  const guard = setTimeout(() => { console.log('FAIL child timeout'); app.exit(3) }, 50000)
  const site = http.createServer((q, r) => {
    if (q.url === '/slow.bin') { r.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': 200 * 1024 * 1024, 'content-disposition': 'attachment; filename="slow.bin"' }); const iv = setInterval(() => { if (r.destroyed) return clearInterval(iv); r.write(Buffer.alloc(64 * 1024)) }, 100); return }
    r.writeHead(200, { 'content-type': 'text/html' })
    r.end('<title>Draft</title><textarea id=t></textarea><script>addEventListener("beforeunload", e => { e.preventDefault(); e.returnValue = "" })</script>')
  }).listen(0, '127.0.0.1')
  const L = require('../src/main.js'), Updater = require('../src/updater.js')
  const visible = () => BrowserWindow.getAllWindows().filter(w => !w.isDestroyed() && w.isVisible()).length + BaseWindow.getAllWindows().filter(w => !w.isDestroyed() && w.isVisible() && !BrowserWindow.fromId(w.id)).length
  const skipIntro = async w => { const ex = s => w.ui.webContents.executeJavaScript(s); for (let i = 0; i < 30 && await ex(`!!document.getElementById('intro')`); i++) { await ex(`document.querySelector('#intro .skip') && document.querySelector('#intro .skip').click(); document.querySelector('#intro .no') && document.querySelector('#intro .no').click(); 1`); await wait(300) } }
  const waitWin = async n => { for (let i = 0; i < 100 && L.windows.length < n; i++) await wait(100); const w = L.windows[n - 1]; for (let i = 0; i < 100 && !w.win.isVisible(); i++) await wait(100); await wait(1500); return w }
  const helpers = async w => {
    const ex = s => w.ui.webContents.executeJavaScript(s)
    await ex(`openDownloads(); 1`); await wait(500)
    const t = w.active(); try { L.__tabMenu(w, t.id) } catch {} await wait(700)
    L.__novaDialog(w, { buttons: ['OK', 'Cancel'], defaultId: 0, cancelId: 1, message: 'A dialog', detail: 'open while closing' }).catch(() => {})
    await wait(900)
  }
  // at the first moment of quitting, and just after it, nothing of Lumen may be on screen
  app.on('before-quit', () => { res.quitAt = res.quitAt || Date.now(); save(); setImmediate(() => { res.visibleAfterQuit = visible(); save() }) })
  app.on('window-all-closed', () => {})
  app.whenReady().then(async () => {
    const base = `http://127.0.0.1:${site.address().port}/`
    const w = await waitWin(1); await skipIntro(w)
    if (CHILD === 'close') {
      // a second window with the What's new sheet open (4.6.13: there is no intro film), then one with the popover,
      // menu and dialog open, then closed
      for (const kind of ['whatsnew', 'helpers', 'card']) {
        const before = visible()
        const w2 = L.createWindow(); const ww = await waitWin(L.windows.length)
        if (kind === 'whatsnew') { await skipIntro(ww); await ww.ui.webContents.executeJavaScript(`openWhatsNew(); 1`); await wait(1200); ok(await ww.ui.webContents.executeJavaScript(`!!document.querySelector('.popover.wn.show') && !document.getElementById('intro')`), "the What's new sheet is open, and no film") }
        if (kind === 'helpers') { await skipIntro(ww); await helpers(ww) }
        if (kind === 'card') { await skipIntro(ww); Updater.__showCard(); await wait(1500); ok(!!Updater.__card() && Updater.__card().isVisible(), 'the update card is up') }
        ww.win.close(); await wait(1500)
        const after = visible() - (kind === 'card' && Updater.__card() ? 1 : 0)
        ok(after <= before, `closing a window with the ${kind} showing leaves nothing behind (${before} before, ${after} after)`)
        ok(!L.windows.includes(ww), `the ${kind} window is gone from Lumen's list`)
      }
      ok(!!Updater.__card(), 'the update card stays while a Lumen window is still open')
      res.done = true; save(); clearTimeout(guard); app.exit(0); return
    }
    if (CHILD === 'quit-helpers') { await helpers(w); Updater.__showCard(); await wait(1200); L.createWindow(); const w2 = await waitWin(2); await w2.ui.webContents.executeJavaScript(`openWhatsNew(); 1`); await wait(800) }
    if (CHILD === 'quit-download') { w.ses.downloadURL(base + 'slow.bin'); await wait(1500); ok(L.__downloads().some(d => d.state === 'progressing'), 'a download is running') ; await helpers(w) }
    if (CHILD === 'quit-unload') {
      const t = w.createTab(base, { active: true }); await wait(2000)
      t.view.webContents.focus(); t.view.webContents.sendInputEvent({ type: 'mouseDown', x: 30, y: 30, button: 'left', clickCount: 1 }); t.view.webContents.sendInputEvent({ type: 'mouseUp', x: 30, y: 30, button: 'left', clickCount: 1 })
      t.view.webContents.sendInputEvent({ type: 'char', keyCode: 'a' }); await wait(500)
      t.view.webContents.loadURL('about:blank').catch(() => {}); await wait(800)   // the page asks first: Lumen's dialog is up
      Updater.__showCard(); await wait(800)
    }
    if (CHILD === 'quit-hang') {
      // something in the quit path never returns: the watchdog still ends Lumen
      app.on('will-quit', e => e.preventDefault())
      await helpers(w)
    }
    res.ready = true; save()
    app.quit()
  })
}
