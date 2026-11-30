const http = require('http'), fs = require('fs'); const { app } = require('electron')
// flaky.css answers its second request (the dark engine's copy, after the page's own) with a server error
let flakyHits = 0
http.createServer((q, r) => { r.setHeader('content-type', 'text/css'); if (q.url.startsWith('/flaky')) { r.setHeader('cache-control', 'no-store'); if (++flakyHits === 2) { r.statusCode = 503; return r.end('') } } r.end('body{background:#fafafa;margin:0;font:16px sans-serif} .box{background:#ffffff;color:#111;padding:40px;border:1px solid #ddd} .brand{background:#1a73e8;color:#fff;padding:10px} a{color:#0645ad}') }).listen(48201)
http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(`<title>Shop</title><link rel="stylesheet" href="http://localhost:48201/${q.url.startsWith('/flaky') ? 'flaky' : 'site'}.css"><script>window.sawEarly = !!document.getElementById('lumen-dark-early')</script><div class="box" style="min-height:90vh"><h1>Hello</h1><p>Text <a href="#">link</a></p><span class="brand">Buy</span></div>`) }).listen(48200)
fs.rmSync('/tmp/lumen-dark2', { recursive: true, force: true }); app.setPath('userData', '/tmp/lumen-dark2')
const L = require('../src/main.js'); const wait = ms => new Promise(r => setTimeout(r, ms))
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); fs.appendFileSync('/tmp/lumen-dark2.log', (c ? 'PASS ' : 'FAIL ') + m + '\n'); if (!c) fails++ }
fs.rmSync('/tmp/lumen-dark2.log', { force: true })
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
  const txt = await pg(`getComputedStyle(document.querySelector('p')).color`); ok(txt.match(/\d+/g).slice(0, 3).every(v => +v > 170), 'text is light: ' + txt)
  fs.writeFileSync('/tmp/lumen-shots/dark2.png', (await t.view.webContents.capturePage()).toPNG())
  t.view.webContents.loadURL('http://127.0.0.1:48200/next'); await wait(2500)
  ok(await pg(`window.sawEarly`) === true, 'second page on the site starts dark (no white flash)')
  ok(await lum('.box') < 70 && !(await pg(`!!document.getElementById('lumen-dark-early')`)), 'and ends themed, early style removed')
  ok(await pg(`getComputedStyle(document.body).opacity`) === '1', 'page visible')
  // A tab that first loads in the background (hidden when the dark engine starts) and is themed again once it is in
  // front used to stay under the engine's grey loading cover, every brand colour flattened to the page grey.
  const bg = w.createTab('http://127.0.0.1:48200/bg', { active: false }); await wait(2500)
  const bpg = s => bg.view.webContents.executeJavaScript(s)
  ok(await bpg('document.visibilityState') === 'hidden', 'background tab loads hidden')
  await ex(`api.do('setSetting','forceDark',false)`); await wait(800)
  w.activate(bg.id); await wait(800)
  ok(await bpg('document.visibilityState') === 'visible', 'background tab comes to the front')
  await ex(`api.do('setSetting','forceDark',true)`)
  let bb = ''; for (let i = 0; i < 16 && !isBlue(bb); i++) { await wait(250); bb = await bpg(`getComputedStyle(document.querySelector('.brand')).backgroundColor`) }
  ok(isBlue(bb), 'tab from the background themes properly when dark mode comes back on: brand ' + bb)
  // the dark engine asks for each cross-site stylesheet once: a failed fetch is tried again instead of leaving it white
  bg.view.webContents.loadURL('http://127.0.0.1:48200/flaky'); await wait(1500)
  const blum = () => bpg(`(() => { const m = getComputedStyle(document.querySelector('.box')).backgroundColor.match(/[\\d.]+/g).map(Number); return Math.round((m[0] + m[1] + m[2]) / 3) })()`)
  let fl = await blum(); for (let i = 0; i < 12 && fl >= 70; i++) { await wait(250); fl = await blum() }
  ok(flakyHits >= 3 && fl < 70, 'a stylesheet whose first fetch fails is still themed (box ' + fl + ', ' + flakyHits + ' requests)')
  console.log(fails ? 'FAILED' : 'ALL PASS'); app.exit(fails ? 1 : 0)
})
