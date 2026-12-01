// 4.6.13: "also remove the intro". Lumen plays no film of its own: not on the first launch, not after an update.
// Three real launches, each in its own profile (child processes of this file):
//   first    a brand new profile: straight to the browser, no film, nothing over the page, the launch remembered
//   updated  a profile from the version before: still no film; the Update pill says "Updated to X.Y.Z" for a few
//            seconds, nothing covers the page, the pill goes by itself, and clicking it opens the What's new sheet
//   seen     the same version again: no note at all
// Then, in the updated profile, What's new on demand from every door: the command bar, the main menu, Settings >
// About (its button and the Updates row) and the command the pages send; each is the calm sheet, never a film.
// And the list: WHATS_NEW is this release's, no emoji, and the version matching (4.4.4) still holds.
// Run: xvfb-run -a npx electron test/whatsnew4613.js --no-sandbox   (log: /tmp/lumen-whatsnew4613.log)
const { app } = require('electron'), fs = require('fs'), path = require('path'), { spawn } = require('child_process')
const CHILD = process.env.WN_CHILD
const LOG = '/tmp/lumen-whatsnew4613.log'
const PKG = require(path.join(__dirname, '..', 'package.json')).version
const wait = ms => new Promise(r => setTimeout(r, ms))

if (!CHILD) {
  fs.writeFileSync(LOG, '')
  let fails = 0; const ok = (c, m) => { const l = (c ? 'PASS ' : 'FAIL ') + m; console.log(l); fs.appendFileSync(LOG, l + '\n'); if (!c) fails++ }
  app.on('window-all-closed', () => {})
  const run = sc => new Promise(resolve => {
    const p = spawn(process.execPath, [__filename, '--no-sandbox'], { env: { ...process.env, WN_CHILD: sc }, stdio: ['ignore', 'pipe', 'pipe'] })
    let txt = ''; p.stdout.on('data', d => { txt += d }); p.stderr.on('data', d => { txt += d })
    const kill = setTimeout(() => { try { p.kill('SIGKILL') } catch {} }, 90000)
    p.on('exit', code => {
      clearTimeout(kill)
      let n = 0; for (const l of txt.split('\n')) if (/^(PASS|FAIL) /.test(l)) { n++; ok(l.startsWith('PASS'), sc + ': ' + l.slice(5)) }
      ok(code === 0 && n > 0, `${sc}: the launch ran to the end (exit ${code}, ${n} checks)`)
      if (code !== 0) console.log(txt.split('\n').slice(-20).join('\n'))
      resolve()
    })
  })
  app.whenReady().then(async () => {
    for (const sc of ['first', 'updated', 'seen']) await run(sc)
    console.log(fails ? `WHATSNEW4613 ${fails} FAILED` : 'WHATSNEW4613 ALL PASS'); fs.appendFileSync(LOG, (fails ? `${fails} FAILED` : 'ALL PASSED') + '\n'); app.exit(fails ? 1 : 0)
  })
} else {
  const UD = '/tmp/lumen-whatsnew4613-' + CHILD
  fs.rmSync(UD, { recursive: true, force: true }); fs.mkdirSync(UD, { recursive: true }); app.setPath('userData', UD)
  if (CHILD === 'updated') fs.writeFileSync(path.join(UD, 'settings.json'), JSON.stringify({ introSeen: true, whatsNewSeen: '4.6.12', parcelsAuto: false, autoUpdate: false }))
  if (CHILD === 'seen') fs.writeFileSync(path.join(UD, 'settings.json'), JSON.stringify({ introSeen: true, whatsNewSeen: PKG, parcelsAuto: false, autoUpdate: false }))
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++ }
  const guard = setTimeout(() => { console.log('FAIL timed out'); app.exit(1) }, 80000)
  app.on('window-all-closed', () => {})
  app.setVersion(PKG)   // a packaged Lumen reports its package.json version; under a test runner it would not
  const L = require('../src/main.js')
  app.whenReady().then(async () => {
    const errs = []
    for (let i = 0; i < 100 && !L.windows.length; i++) await wait(100)
    const w = L.windows[0], ui = w.ui.webContents, ex = s => ui.executeJavaScript(s)
    ui.on('console-message', e => { if (e.level === 'error' || e.level === 3) errs.push(e.message) })
    // watch the whole launch for any film element, from the first moment the chrome can run a script
    for (let i = 0; i < 100 && ui.isLoading(); i++) await wait(50)
    await ex(`window.__film = []; new MutationObserver(() => { for (const id of ['intro', 'arrive']) if (document.getElementById(id) && !__film.includes(id)) __film.push(id) }).observe(document.documentElement, { subtree: true, childList: true }); 1`)
    await wait(1600)
    const kids = () => w.win.contentView.children
    const pageShowing = () => [...w.tabs.values()].some(t => t.view && t.view.getVisible() && kids().includes(t.view))
    const pill = () => ex(`(() => { const b = document.getElementById('btn-update'); return { show: b.classList.contains('show'), noted: b.classList.contains('noted'), text: b.textContent.replace(/\\s+/g, ' ').trim() } })()`)
    ok(await ex(`typeof Intro === 'object' && typeof Intro.play === 'undefined' && typeof Intro.arrive === 'undefined' && typeof playIntro === 'undefined'`), 'no film code is left in the chrome (no Intro.play, Intro.arrive or playIntro)')
    ok(!/[?&]arrive=/.test(ui.getURL()), 'the chrome is not loaded with an arrival frame')

    if (CHILD === 'first') {
      ok(!w.overlay && pageShowing(), 'a first launch goes straight to the browser, the page showing and nothing over it')
      const p = await pill(); ok(!p.show, 'and no note in the Update pill')
      await wait(5000)
      ok(!(await ex(`__film`)).length && !w.overlay, 'no film appeared at any moment of the launch')
      ok(L.D.settings.get('introSeen') === true && L.D.settings.get('whatsNewSeen') === PKG, `the first launch is remembered (whatsNewSeen ${L.D.settings.get('whatsNewSeen')})`)
    }

    if (CHILD === 'seen') {
      await wait(3000)
      const p = await pill()
      ok(!p.show && !p.noted && !w.overlay && !(await ex(`__film`)).length, 'the same version again: no note, no film, nothing over the page')
    }

    if (CHILD === 'updated') {
      let p = await pill()
      ok(p.show && p.noted && p.text === `Updated to ${PKG.replace(/(\.0)+$/, '')}`, `after an update the pill says "${p.text}"`)
      ok(!w.overlay && pageShowing() && !(await ex(`!!document.querySelector('.popover.show')`)), 'nothing covers the page: no sheet, popover or overlay opened by itself')
      ok(L.D.settings.get('whatsNewSeen') === PKG, 'the note is shown once: this version is marked seen')
      await wait(7500)
      p = await pill()
      ok(!p.show && !p.noted, 'the note goes by itself after a few seconds')
      ok(!(await ex(`__film`)).length, 'no film appeared at any moment of the launch')
      // clicking the note opens What's new
      await ex(`__noteUpdated(VERSION); 1`); await wait(800)
      await ex(`document.getElementById('btn-update').click(); 1`); await wait(900)
      const SHEET = `(() => { const p = document.querySelector('.popover.wn.show'); return p ? { h: p.querySelector('.wn-head b').textContent, rows: [...p.querySelectorAll('.wn-row .wn-t')].map(e => e.textContent), film: !!p.querySelector('canvas, video, .skip') } : null })()`
      let sh = await ex(SHEET)
      const W = await ex(`Intro.WHATS_NEW`)
      ok(sh && sh.h === `What's new in Lumen ${PKG.replace(/(\.0)+$/, '')}` && !sh.film, `clicking the note opens the What's new sheet (${sh && sh.h}), no film`)
      ok(sh && JSON.stringify(sh.rows) === JSON.stringify(W.items.map(i => i.text)), `the sheet lists this release's ${W.items.length} items, in order`)
      p = await pill(); ok(!p.noted, 'and the note is gone once clicked')
      await ex(`closePopover(true); 1`); await wait(500)
      // the other doors
      const doors = [
        ['the command bar', `COMMANDS.find(c => c.t === "What's New in Lumen").run(); 1`],
        ['the main menu', `openMainMenu(); 1`, `document.querySelector('[data-mm="whatsnew"]').click(); 1`],
        ['the command the pages send', null],
      ]
      for (const [name, a, b] of doors) {
        if (a) { await ex(a); await wait(700) } else { w.send('command', 'whatsnew'); await wait(900) }
        if (b) { await ex(b); await wait(900) }
        sh = await ex(SHEET)
        ok(!!sh && !sh.film && sh.rows.length === W.items.length, `What's new from ${name} is the sheet`)
        await ex(`closePopover(true); 1`); await wait(500)
      }
      const st = w.createTab('lumen://settings/about', { active: true }); await wait(2200)
      const pq = s => st.view.webContents.executeJavaScript(s)
      ok(await pq(`!!document.getElementById('whatsnew') && /What's new/.test(document.getElementById('whatsnew').textContent) && !/intro/i.test(document.querySelector('.abouthero').textContent)`), "About has What's new and no intro button")
      for (const id of ['whatsnew', 'wnrow']) {
        await pq(`document.getElementById('${id}').click(); 1`); await wait(1200)
        sh = await ex(SHEET)
        ok(!!sh && !sh.film, `Settings > About: #${id} opens the sheet in the browser`)
        await ex(`closePopover(true); 1`); await wait(500)
      }
      ok(!(await ex(`__film`)).length, 'no film at any point')
      // the list itself
      ok(W.version === PKG, `WHATS_NEW is this release's (${W.version})`)
      ok(W.items.length >= 3 && W.items.every(i => i.text && i.icon), 'every item has words and an icon')
      ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(JSON.stringify(W)), 'no emoji in What\'s new')
      // 4.4.4: which versions a list covers
      const want = (v, seen) => ex(`Intro.wantsWhatsNew(${JSON.stringify(v)}, ${JSON.stringify(seen)})`)
      ok(await want(PKG, ''), `this release (${PKG}) has a list to note after the update`)
      ok(!(await want(PKG, PKG)), 'but only once')
      const cases = [['4.4.3', '4.4.3', true], ['4.4.0', '4.4', true], ['4.4.2', '4.4', true], ['4.4.3', '4.4.2', false], ['4.5.0', '4.4', false], ['4.4.0', '4.4.0', true], ['4.4.10', '4.4.1', false]]
      const got = await ex(`(() => { const f = Intro.WHATS_NEW.version, out = []; for (const [v, fv, want] of ${JSON.stringify(cases)}) { Intro.WHATS_NEW.version = fv; out.push(v + ' vs list ' + fv + ': ' + (Intro.wantsWhatsNew(v, '') === want ? 'ok' : 'WRONG')) } Intro.WHATS_NEW.version = f; return out })()`)
      ok(got.every(x => /ok$/.test(x)), 'list versions match the right releases: ' + got.join(' | '))
    }
    ok(!errs.length, 'no errors in the chrome ' + errs.join(' | ').slice(0, 300))
    clearTimeout(guard); app.exit(fails ? 1 : 0)
  })
}
