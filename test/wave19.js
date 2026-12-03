// 1.19: the first launch (4.6.13: with no intro film at all; What's new opens only on demand).
// (The Surge and Koi toolbar checks were retired in 4.0: they are separate apps again, see test/noapps.js.)
const fs = require('fs'); const { app, BrowserWindow } = require('electron')
fs.rmSync('/tmp/lumen-w19', { recursive: true, force: true }); app.setPath('userData', '/tmp/lumen-w19')
const SHOTS = '/tmp/lumen-shots'; fs.mkdirSync(SHOTS, { recursive: true })
const L = require('../src/main.js')
const wait = ms => new Promise(r => setTimeout(r, ms))
let fails = 0; const LOG = m => { console.log(m); try { fs.appendFileSync('/tmp/lumen-wave19.log', m + '\n') } catch {} }; const ok = (c, m) => { LOG((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++ }
const errs = []; process.on('uncaughtException', e => errs.push(String(e && e.stack || e)))
app.whenReady().then(async () => {
  await wait(1500); const w = L.windows[0], ex = s => w.ui.webContents.executeJavaScript(s)
  // 4.6.13: the owner removed the intro. Watch the first 16 s of a first launch: no film element ever appears
  await ex(`window.__acts = []; new MutationObserver(() => { for (const id of ['intro', 'arrive']) if (document.getElementById(id) && !__acts.includes(id)) __acts.push(id) }).observe(document.body, { subtree: true, childList: true }); 1`)
  await wait(16000)
  const acts = await ex(`__acts`); LOG('    film elements seen on the first launch: ' + (acts.join(' ') || 'none'))
  ok(!acts.length && await ex(`!document.getElementById('intro')`), 'the first launch plays no film at all')
  ok(!w.overlay && w.tabs.size > 0 && [...w.tabs.values()].some(t => t.view && t.view.getVisible()), 'the first launch opens straight onto the browser, with the page showing')
  // what is new is on demand only: the sheet, with no film parts in it
  await ex(`openWhatsNew(); 1`); await wait(900)
  ok(await ex(`(() => { const p = document.querySelector('.popover.wn.show'); return !!p && /What's new in Lumen/.test(p.textContent) && !p.querySelector('canvas, video, .skip') })()`), "What's new opens on demand as a sheet, no film")
  await ex(`closePopover(); 1`); await wait(700)

  ok(await ex(`!document.getElementById('btn-surge') && !document.getElementById('btn-koi')`), 'no Surge or Koi buttons in the toolbar')

  ok(!errs.length, 'no crashes ' + errs.join(' | ').slice(0, 400))
  LOG(fails ? 'FAILED ' + fails : 'ALL PASS'); app.exit(fails ? 1 : 0)
})
