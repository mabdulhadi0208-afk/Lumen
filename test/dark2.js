const http = require('http'), fs = require('fs'); const { app } = require('electron')
http.createServer((q, r) => { r.setHeader('content-type', 'text/css'); r.end('body{background:#fafafa;margin:0;font:16px sans-serif} .box{background:#ffffff;color:#111;padding:40px;border:1px solid #ddd} .brand{background:#1a73e8;color:#fff;padding:10px} a{color:#0645ad}') }).listen(48201)
http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(`<title>Shop</title><link rel="stylesheet" href="http://localhost:48201/site.css"><script>window.sawEarly = !!document.getElementById('lumen-dark-early')</script><div class="box" style="min-height:90vh"><h1>Hello</h1><p>Text <a href="#">link</a></p><span class="brand">Buy</span></div>`) }).listen(48200)
fs.rmSync('/tmp/lumen-dark2', { recursive: true, force: true }); app.setPath('userData', '/tmp/lumen-dark2')
const L = require('../src/main.js'); const wait = ms => new Promise(r => setTimeout(r, ms))
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); fs.appendFileSync('/tmp/lumen-dark2.log', (c ? 'PASS ' : 'FAIL ') + m + '\n'); if (!c) fails++ }
fs.rmSync('/tmp/lumen-dark2.log', { force: true })
// TEMP tracing for the intermittent CI failure: on a failure, dump what Dark Reader left on the page and the main-process trace
const DUMP = `JSON.stringify({ vis: document.visibilityState, hidden: document.hidden, ready: document.readyState, mode: document.documentElement.getAttribute('data-darkreader-mode'),
  styles: [...document.querySelectorAll('style.darkreader')].map(s => s.className + ' [' + (s.textContent || '').length + '] ' + (s.textContent || '').replace(/\\s+/g, ' ').slice(0, 400)),
  links: [...document.querySelectorAll('link')].map(l => { let rules = 'n/a'; try { rules = l.sheet ? l.sheet.cssRules.length : 'no sheet' } catch (e) { rules = 'blocked: ' + e.name } return l.href + ' rel=' + l.rel + ' rules=' + rules + ' next=' + (l.nextElementSibling && (l.nextElementSibling.className || l.nextElementSibling.tagName)) }),
  early: !!document.getElementById('lumen-dark-early') })`
async function dump(t, tag) {
  let page = ''; try { page = await t.view.webContents.executeJavaScript(DUMP) } catch (e) { page = 'dump failed: ' + e.message }
  let world = ''; try { world = await t.view.webContents.executeJavaScriptInIsolatedWorld(999, [{ code: `JSON.stringify({ dr: !!globalThis.DarkReader, enabled: !!(globalThis.DarkReader && DarkReader.isEnabled && DarkReader.isEnabled()), fetch: !!globalThis.__lumenDRFetch, plugins: !!(globalThis.DarkReader && DarkReader.Plugins && DarkReader.Plugins.fetch) })` }]) } catch (e) { world = 'world failed: ' + e.message }
  const out = `---- dark2 dump (${tag}) ----\npage: ${page}\nworld: ${world}\ntrace:\n${L.__darkTrace.join('\n')}\n----`
  console.log(out); fs.appendFileSync('/tmp/lumen-dark2.log', out + '\n')
}
app.whenReady().then(async () => {
  await wait(4000); const w = L.windows[0], ex = s => w.ui.webContents.executeJavaScript(s)
  await ex(`document.querySelector('#intro .skip') && document.querySelector('#intro .skip').click()`); await wait(2500)
  await ex(`document.querySelector('#intro .go') && document.querySelector('#intro .go').click()`); await wait(1000)
  await ex(`api.do('setSetting','forceDark',true)`)
  const t = w.createTab('http://127.0.0.1:48200/', { active: true }); await wait(3000)
  const pg = s => t.view.webContents.executeJavaScript(s)
  const lum = sel => pg(`(() => { const m = getComputedStyle(document.querySelector('${sel}')).backgroundColor.match(/[\\d.]+/g).map(Number); return Math.round((m[0] + m[1] + m[2]) / 3) })()`)
  // the dark engine restyles cross-site sheets after they arrive: give a slow machine up to 6 s to settle
  for (let i = 0; i < 24 && (await lum('.box')) >= 70; i++) await wait(250)
  ok(await lum('.box') < 70, 'cross-site stylesheet restyled dark (box ' + await lum('.box') + ')')
  // the dark engine restyles cross-site sheets after they arrive: give a slow machine up to 3 s to settle
  const isBlue = b => /rgb\((\d+), (\d+), (\d+)\)/.test(b) && (() => { const m = b.match(/\d+/g).map(Number); return m[2] > m[0] + 40 })()
  let brand = await pg(`getComputedStyle(document.querySelector('.brand')).backgroundColor`)
  for (let i = 0; i < 12 && !isBlue(brand); i++) { await wait(250); brand = await pg(`getComputedStyle(document.querySelector('.brand')).backgroundColor`) }
  ok(/rgb\((\d+), (\d+), (\d+)\)/.test(brand) && (() => { const m = brand.match(/\d+/g).map(Number); return m[2] > m[0] + 40 })(), 'brand blue stays blue: ' + brand)
  if (fails) await dump(t, 'first page')
  const txt = await pg(`getComputedStyle(document.querySelector('p')).color`); ok(txt.match(/\d+/g).slice(0, 3).every(v => +v > 170), 'text is light: ' + txt)
  fs.writeFileSync('/tmp/lumen-shots/dark2.png', (await t.view.webContents.capturePage()).toPNG())
  t.view.webContents.loadURL('http://127.0.0.1:48200/next'); await wait(2500)
  ok(await pg(`window.sawEarly`) === true, 'second page on the site starts dark (no white flash)')
  ok(await lum('.box') < 70 && !(await pg(`!!document.getElementById('lumen-dark-early')`)), 'and ends themed, early style removed')
  ok(await pg(`getComputedStyle(document.body).opacity`) === '1', 'page visible')
  if (fails) await dump(t, 'end'); else console.log('trace (pass):\n' + L.__darkTrace.join('\n'))
  console.log(fails ? 'FAILED' : 'ALL PASS'); app.exit(fails ? 1 : 0)
})
