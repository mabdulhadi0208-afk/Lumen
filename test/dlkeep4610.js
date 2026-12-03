// 4.6.10: the Downloads list survives a restart ("when you update all your downloads go away"). One download finishes,
// one is still running, then Lumen quits the normal way; the next launch (same userData) lists both, the finished one
// as completed and the running one as interrupted, and Retry brings it back to a whole file. Then one is left running
// while quitting hangs (the 3 s watchdog ends Lumen): it is still listed next time. Clear is kept across a restart.
// Then a staged (fake) update is installed as Lumen quits (4.6.8's install on quit): the list survives that too.
// A broken downloads.json is skipped without a crash.
// Run: xvfb-run -a npx electron test/dlkeep4610.js --no-sandbox   (log: /tmp/lumen-dlkeep4610.log)
// The test runs itself again as a child Lumen for each step, all on one userData.
const fs = require('fs'), http = require('http'), path = require('path'), crypto = require('crypto'), { spawn } = require('child_process')
const { app } = require('electron')
const CHILD = process.env.DLKEEP_CHILD
const LOG = '/tmp/lumen-dlkeep4610.log', UD = '/tmp/lumen-dlkeep4610', FILES = UD + '-files', APPDIR = UD + '-apps/Lumen.app'
const PORT = 48461, BASE = `http://127.0.0.1:${PORT}/`
const wait = ms => new Promise(r => setTimeout(r, ms))
const SIZE = 6 * 1024 * 1024
const BODY = (() => { const b = Buffer.alloc(SIZE); for (let i = 0; i < SIZE; i += 4) b.writeUInt32LE(i, i); return b })()
const SHA = crypto.createHash('sha256').update(BODY).digest('hex')

if (!CHILD) {
  // ---------------------------------------------------------------- the runner
  fs.writeFileSync(LOG, '')
  for (const d of [UD, FILES, UD + '-apps']) fs.rmSync(d, { recursive: true, force: true })
  let fails = 0; const ok = (c, m) => { const l = (c ? 'PASS ' : 'FAIL ') + m; console.log(l); fs.appendFileSync(LOG, l + '\n'); if (!c) fails++ }
  app.on('window-all-closed', () => {})
  const run = (step, env = {}) => new Promise(resolve => {
    const out = `/tmp/lumen-dlkeep4610-${step}.json`; fs.rmSync(out, { force: true })
    const p = spawn(process.execPath, [__filename, '--no-sandbox'], { env: { ...process.env, DLKEEP_CHILD: step, ...env }, stdio: ['ignore', 'pipe', 'pipe'] })
    let txt = ''; p.stdout.on('data', d => { txt += d }); p.stderr.on('data', d => { txt += d })
    const kill = setTimeout(() => { try { p.kill('SIGKILL') } catch {} }, 90000)
    p.on('exit', (code, sig) => {
      clearTimeout(kill); const end = Date.now()
      let r = null; try { r = JSON.parse(fs.readFileSync(out, 'utf8')) } catch {}
      for (const l of txt.split('\n')) if (/^(PASS|FAIL) /.test(l)) ok(l.startsWith('PASS'), step + ': ' + l.slice(5))
      if (!(r && r.done)) console.log(txt.split('\n').slice(-20).join('\n'))
      resolve({ code, sig, r, quitMs: r && r.quitAt ? end - r.quitAt : null })
    })
  })
  const saved = () => { try { return JSON.parse(fs.readFileSync(UD + '/downloads.json', 'utf8')) } catch { return null } }
  app.whenReady().then(async () => {
    let a = await run('make')
    ok(a.r && a.r.done, 'make: one finished, one running, then quit the normal way (exit ' + a.code + ', ' + a.quitMs + ' ms)')
    let s = saved(); ok(Array.isArray(s) && s.length === 2, 'downloads.json holds both after quitting: ' + JSON.stringify((s || []).map(x => x.name + ':' + x.state)))
    ok(!fs.existsSync(UD + '/downloads.json.tmp'), 'no temp file left behind (written atomically)')
    a = await run('check1')
    ok(a.r && a.r.done, 'check1: relaunched, checked, retried and cleared nothing (exit ' + a.code + ')')
    a = await run('hang')
    ok(a.r && a.r.done, 'hang: a download running while quitting hangs')
    ok(a.quitMs != null && a.quitMs < 5500, 'hang: the watchdog ended Lumen in ' + a.quitMs + ' ms')
    a = await run('check2')
    ok(a.r && a.r.done, 'check2: relaunched after the watchdog, then cleared (exit ' + a.code + ')')
    s = saved(); ok(Array.isArray(s) && s.length === 0, 'Clear was written to disk: ' + JSON.stringify(s))
    a = await run('check3')
    ok(a.r && a.r.done, 'check3: Clear is kept across a restart')
    a = await run('update', { LUMEN_FAKE_BUNDLE: APPDIR })
    ok(a.r && a.r.done, 'update: a download finished, then quit with a staged update (exit ' + a.code + ')')
    ok(a.quitMs != null && a.quitMs < 3000, 'update: quit with the install exited in ' + a.quitMs + ' ms')
    for (let i = 0; i < 60 && !fs.existsSync(UD + '/just-updated'); i++) await wait(150)
    ok(fs.existsSync(UD + '/just-updated'), 'update: the staged update was installed as Lumen quit')
    a = await run('check4')
    ok(a.r && a.r.done, 'check4: after the update, the download is still listed')
    // a partial file left on disk (as when a download is cut off by a crash or a lost connection): Retry resumes it
    fs.writeFileSync(FILES + '/part.bin', BODY.subarray(0, 1048576))
    fs.writeFileSync(UD + '/downloads.json', JSON.stringify([{ id: 7, url: BASE + 'part.bin', name: 'part.bin', path: FILES + '/part.bin', state: 'interrupted', total: SIZE, received: 1048576, offset: 1048576, started: Date.now() - 60000, urlChain: [BASE + 'part.bin'], mime: 'application/octet-stream', etag: '"lumen-v1"', lastModified: 'Mon, 30 Nov 2026 10:00:00 GMT' }]))
    a = await run('resume')
    ok(a.r && a.r.done, 'resume: a partial download picked up where it stopped')
    fs.writeFileSync(UD + '/downloads.json', '{ this is not json')
    a = await run('corrupt')
    ok(a.r && a.r.done && a.code === 0, 'corrupt: a broken downloads.json is skipped, Lumen opens with an empty list')
    console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); fs.appendFileSync(LOG, (fails ? `${fails} FAILED` : 'ALL PASSED') + '\n'); app.exit(fails ? 1 : 0)
  })
} else {
  // ---------------------------------------------------------------- one child Lumen
  app.setPath('userData', UD); fs.mkdirSync(FILES, { recursive: true }); app.setPath('downloads', FILES)
  fs.mkdirSync(UD + '/logs', { recursive: true }); app.setAppLogsPath(UD + '/logs')
  const OUT = `/tmp/lumen-dlkeep4610-${CHILD}.json`, res = {}
  const save = () => fs.writeFileSync(OUT, JSON.stringify(res))
  const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m)
  const guard = setTimeout(() => { console.log('FAIL child timeout'); app.exit(3) }, 75000)
  const SLOW = ['make', 'hang'].includes(CHILD)
  const ranges = []
  const site = http.createServer((q, r) => {
    const name = q.url.slice(1).split('?')[0]
    const head = { 'content-type': 'application/octet-stream', 'content-disposition': `attachment; filename="${name}"`, 'accept-ranges': 'bytes', etag: '"lumen-v1"', 'last-modified': 'Mon, 30 Nov 2026 10:00:00 GMT' }
    const m = /bytes=(\d+)-/.exec(q.headers.range || '')
    const from = m ? +m[1] : 0; if (m) ranges.push(from)
    if (m) r.writeHead(206, { ...head, 'content-length': SIZE - from, 'content-range': `bytes ${from}-${SIZE - 1}/${SIZE}` }); else r.writeHead(200, { ...head, 'content-length': SIZE })
    if (!SLOW || name.startsWith('quick')) return r.end(BODY.subarray(from))
    let at = from; const iv = setInterval(() => { if (r.destroyed || at >= SIZE) return clearInterval(iv); r.write(BODY.subarray(at, Math.min(SIZE, at + 96 * 1024))); at += 96 * 1024 }, 120)
  }).listen(PORT, '127.0.0.1')
  if (CHILD === 'update') {
    const fakeApp = (dir, v) => { fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir + '/Contents/MacOS', { recursive: true }); fs.writeFileSync(dir + '/Contents/Info.plist', `<plist><dict><key>CFBundleShortVersionString</key>\n<string>${v}</string></dict></plist>`); fs.writeFileSync(dir + '/Contents/MacOS/Lumen', '#!/bin/sh\n'); fs.chmodSync(dir + '/Contents/MacOS/Lumen', 0o755) }
    fakeApp(APPDIR, '99.0.0'); fakeApp(UD + '/update/Lumen.app', '99.1.0')
  }
  const L = require('../src/main.js'), Updater = require('../src/updater.js')
  const list = () => L.__downloads()
  const byName = n => list().find(d => d.name === n)
  const until = async (fn, ms = 20000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await wait(150) } return false }
  const sha = f => { try { return crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex') } catch { return null } }
  app.on('before-quit', () => { res.quitAt = res.quitAt || Date.now(); save() })
  app.on('window-all-closed', () => {})
  app.whenReady().then(async () => {
    for (let i = 0; i < 100 && !L.windows.length; i++) await wait(100)
    const w = L.windows[0]; for (let i = 0; i < 100 && !w.win.isVisible(); i++) await wait(100); await wait(1500)
    const ui = s => w.ui.webContents.executeJavaScript(s)
    for (let i = 0; i < 30 && await ui(`!!document.getElementById('intro')`); i++) { await ui(`document.querySelector('#intro .skip') && document.querySelector('#intro .skip').click(); document.querySelector('#intro .no') && document.querySelector('#intro .no').click(); 1`); await wait(300) }
    const finish = () => { res.done = true; save(); clearTimeout(guard) }
    if (CHILD === 'make') {
      ok(list().length === 0, 'a fresh profile starts with an empty list (no file yet)')
      w.ses.downloadURL(BASE + 'quick.bin')
      ok(await until(() => byName('quick.bin') && byName('quick.bin').state === 'completed'), 'quick.bin finished')
      w.ses.downloadURL(BASE + 'big.bin')
      ok(await until(() => byName('big.bin') && byName('big.bin').received > 600 * 1024), 'big.bin is part way: ' + (byName('big.bin') || {}).received)
      finish(); app.quit(); return
    }
    if (CHILD === 'check1') {
      const q = byName('quick.bin'), b = byName('big.bin')
      ok(!!q && q.state === 'completed' && q.exists, 'the finished download is listed as completed and its file is there: ' + JSON.stringify(q && { state: q.state, exists: q.exists }))
      ok(!!b && b.state === 'interrupted', 'the running one is listed as interrupted: ' + JSON.stringify(b && { state: b.state, received: b.received, offset: b.offset }))
      ok(!!b && b.offset > 0 && Array.isArray(b.urlChain) && b.urlChain.length > 0, 'with what Retry needs to resume (offset ' + (b && b.offset) + ', url chain)')
      // the chrome got the restored list at once
      const shown = await ui(`(typeof downloads !== 'undefined' ? downloads : []).map(d => d.name + ':' + d.state).join(',')`)
      ok(/quick\.bin:completed/.test(shown) && /big\.bin:interrupted/.test(shown), 'the toolbar and popover have the restored list at launch: ' + shown)
      const page = w.createTab('lumen://downloads', { active: true }); await wait(2500)
      const pg = await page.view.webContents.executeJavaScript(`document.body.innerText`).catch(() => '')
      ok(/quick\.bin/.test(pg) && /big\.bin/.test(pg), 'the Downloads page lists both')
      const ids = list().map(d => d.id)
      w.ses.downloadURL(BASE + 'quick2.bin')
      ok(await until(() => byName('quick2.bin') && byName('quick2.bin').state === 'completed'), 'a new download works')
      ok(byName('quick2.bin').id > Math.max(...ids), 'new ids carry on past the restored ones (' + byName('quick2.bin').id + ' > ' + Math.max(...ids) + ')')
      L.__downloadAction(byName('quick2.bin').id, 'remove'); await wait(100)
      ok(!byName('quick2.bin'), 'removing one item works')
      // Retry: resumes from its offset when the partial file is there, otherwise starts again from its address
      const partial = fs.existsSync(b.path)
      L.__downloadAction(b.id, 'retry')
      ok(await until(() => { const x = byName('big.bin'); return x && x.state === 'completed' }, 30000), 'Retry brings big.bin back and it finishes')
      const nb = byName('big.bin')
      ok(sha(nb.path) === SHA, 'the retried file is whole and correct (' + (partial ? 'resumed from ' + ranges.join(',') : 'started again: no partial file was left on disk') + ')')
      if (partial) ok(ranges.length > 0 && ranges[0] > 0, 'it resumed with a Range request from byte ' + ranges[0])
      finish(); app.quit(); return
    }
    if (CHILD === 'hang') {
      ok(byName('quick.bin') && byName('big.bin') && byName('big.bin').state === 'completed', 'both from before are still there')
      w.ses.downloadURL(BASE + 'stuck.bin')
      ok(await until(() => byName('stuck.bin') && byName('stuck.bin').received > 300 * 1024), 'stuck.bin is part way')
      app.on('will-quit', e => e.preventDefault())   // quitting never finishes: the watchdog has to end Lumen
      finish(); app.quit(); return
    }
    if (CHILD === 'check2') {
      const s = byName('stuck.bin')
      ok(!!s && s.state === 'interrupted', 'after the watchdog, the running download is listed as interrupted')
      ok(byName('quick.bin') && byName('quick.bin').state === 'completed' && byName('big.bin') && byName('big.bin').state === 'completed', 'and the finished ones are still completed')
      L.__downloadAction(0, 'clear'); await wait(100)
      ok(list().length === 0, 'Clear empties the list')
      finish(); app.quit(); return
    }
    if (CHILD === 'check3') {
      ok(list().length === 0, 'after Clear and a restart the list is still empty: ' + list().length)
      finish(); app.quit(); return
    }
    if (CHILD === 'update') {
      w.ses.downloadURL(BASE + 'quick3.bin')
      ok(await until(() => byName('quick3.bin') && byName('quick3.bin').state === 'completed'), 'quick3.bin finished')
      Updater.__staged(UD + '/update/Lumen.app', 'v99.1.0', [])
      ok(Updater.isReady(), 'an update is staged')
      finish(); app.quit(); return   // before-quit: flushAll, then install(false, { fromQuit: true })
    }
    if (CHILD === 'check4') {
      const q = byName('quick3.bin')
      ok(!!q && q.state === 'completed' && q.exists, 'the download from before the update is listed as completed')
      finish(); app.quit(); return
    }
    if (CHILD === 'resume') {
      const p = byName('part.bin')
      ok(!!p && p.state === 'interrupted' && p.offset === 1048576, 'the partial download is listed as interrupted at 1 MB')
      L.__downloadAction(p.id, 'retry')
      ok(await until(() => { const x = byName('part.bin'); return x && x.state === 'completed' }, 30000), 'Retry finishes it')
      ok(ranges[0] === 1048576, 'it resumed with a Range request from byte 1048576 (requests: ' + ranges.join(',') + ')')
      const x = byName('part.bin'); ok(x && x.path === FILES + '/part.bin' && sha(x.path) === SHA, 'into the same file, which is whole and correct')
      finish(); app.quit(); return
    }
    if (CHILD === 'corrupt') {
      ok(list().length === 0, 'the broken file gave an empty list, and Lumen opened')
      w.ses.downloadURL(BASE + 'quick4.bin')
      ok(await until(() => byName('quick4.bin') && byName('quick4.bin').state === 'completed'), 'downloads work after it')
      finish(); app.quit(); return
    }
  })
}
