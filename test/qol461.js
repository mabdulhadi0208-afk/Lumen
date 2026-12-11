// 4.6.1 quality of life: Search Tabs across every window (Shift Cmd L, or Cmd K), Wake All Sleeping Tabs, Put Other
// Tabs to Sleep, zoom from Cmd K with the size said back, Settings sections straight from Cmd K, History search
// operators (site:, before:, after:, today, yesterday), each library page saying its own name in the address bar,
// and Cmd K not listing History and Settings twice. Each is in Cmd K and (where it has keys) the shortcut sheet.
// Run: xvfb-run -a npx electron test/qol461.js --no-sandbox   (log: /tmp/lumen-qol461.log)
const fs = require('fs'), http = require('http'); const { app, Menu } = require('electron')
fs.rmSync('/tmp/lumen-qol461', { recursive: true, force: true }); app.setPath('userData', '/tmp/lumen-qol461')
const L = require('../src/main.js'); const wait = ms => new Promise(r => setTimeout(r, ms))
const LOG = '/tmp/lumen-qol461.log'; fs.writeFileSync(LOG, '')
let fails = 0; const ok = (c, m) => { const l = (c ? 'PASS ' : 'FAIL ') + m; console.log(l); fs.appendFileSync(LOG, l + '\n'); if (!c) fails++ }
app.on('window-all-closed', () => {})
const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(`<title>${q.url.slice(1) || 'home'}</title><body>${q.url}</body>`) }).listen(0)
const U = p => 'http://127.0.0.1:' + srv.address().port + '/' + p
app.whenReady().then(async () => {
  await wait(4000); const w = L.windows[0], ex = s => w.ui.webContents.executeJavaScript(s)
  await ex(`document.querySelector('#intro .skip') && document.querySelector('#intro .skip').click()`); await wait(2500)
  await ex(`document.querySelector('#intro .go') && document.querySelector('#intro .go').click()`); await wait(1000)
  const toasts = []; const send0 = w.send.bind(w); w.send = (ch, ...a) => { if (ch === 'toast') toasts.push(String(a[0] && a[0].msg || a[0])); return send0(ch, ...a) }
  for (const p of ['gmail-inbox', 'calendar', 'weather-report']) { w.createTab(U(p), { active: true }); await wait(500) }
  // a second window with its own tab
  const w2 = L.createWindow({ urls: [U('second-window-notes')] }) || L.windows[L.windows.length - 1]; await wait(2500)
  w.win.focus(); await wait(500)
  // 1. Search Tabs
  const menu = Menu.getApplicationMenu(), find = (m, l) => { for (const it of m.items) { if (it.label === l) return it; if (it.submenu) { const r = find(it.submenu, l); if (r) return r } } return null }
  const st = menu && find(menu, 'Search Tabs')
  ok(!!st && /Shift\+L/.test(st.accelerator || ''), `Search Tabs is in the menu with Shift Cmd L (${st && st.accelerator})`)
  await ex(`openCmd('tabs', '')`); await wait(800)
  let r = await ex(`({ mode: cmdMode, ph: cmdInput.placeholder, n: results.length, titles: results.map(r => r.title + '|' + r.sec), quick: getComputedStyle(document.getElementById('cmd-quick')).display })`)
  ok(r.mode === 'tabs' && /Search your tabs/.test(r.ph), `Search Tabs opens the bar in tab mode ("${r.ph}")`)
  ok(r.titles.some(t => /second-window-notes/.test(t) && /Window/.test(t)) && r.titles.some(t => /This window/.test(t)), `it lists the tabs of every window, by window (${r.n} tabs)`)
  await ex(`cmdInput.value = 'wthr'; refresh('wthr')`); await wait(500)
  r = await ex(`({ first: results[0] && results[0].title, n: results.length })`)
  ok(/weather-report/.test(r.first || ''), `fuzzy: "wthr" finds the weather tab first ("${r.first}")`)
  await ex(`cmdInput.value = 'scnd'; refresh('scnd')`); await wait(500)
  r = await ex(`({ first: results[0] && results[0].title })`)
  ok(/second-window/.test(r.first || ''), `fuzzy across windows: "scnd" finds the tab in the other window ("${r.first}")`)
  await ex(`results[0].go()`); await wait(900)
  ok(w2 && w2.active && /second-window-notes/.test(w2.active().url || ''), 'Enter switches to that tab in its own window')
  w.win.focus(); await wait(400)
  await ex(`cmdInput.value = 'zzqqxx'; openCmd('tabs', 'zzqqxx'); refresh('zzqqxx')`); await wait(400)
  r = await ex(`({ t: results[0] && results[0].title, n: results.length })`); ok(r.n === 1 && /No tab matches/.test(r.t), `no match says so and offers a web search ("${r.t}")`)
  await ex(`closeCmd(true)`); await wait(300)
  const sheet = await ex(`(() => { openShortcuts(); const t = document.getElementById('popover').textContent; closePopover(true); return t })()`)
  ok(/Search tabs in every window/.test(sheet), 'the shortcut sheet lists Search tabs')
  // 2. sleep and wake
  const n0 = await ex(`S.tabs.filter(t => t.asleep).length`)
  await ex(`COMMANDS.find(c => c.t === 'Put Other Tabs to Sleep').run()`); await wait(900)
  const n1 = await ex(`S.tabs.filter(t => t.asleep).length`)
  ok(n1 > n0 && toasts.some(t => /asleep, saving memory/.test(t)), `Put Other Tabs to Sleep: ${n1} asleep, and it says so ("${toasts[toasts.length - 1]}")`)
  ok(await ex(`document.querySelectorAll('.tab.asleep').length`) >= n1, 'sleeping tabs carry the sleep mark on the tab strip')
  await ex(`COMMANDS.find(c => c.t === 'Wake All Sleeping Tabs').run()`); await wait(1500)
  const n2 = await ex(`S.tabs.filter(t => t.asleep).length`)
  ok(n2 === 0 && toasts.some(t => /^Woke \d+ sleeping/.test(t)), `Wake All Sleeping Tabs: none asleep after ("${toasts[toasts.length - 1]}")`)
  // 3. zoom from Cmd K
  await ex(`window.__toasts = []; { const o = toast; toast = function (m, ...r) { __toasts.push(String(m && m.msg || m)); return o.call(this, m, ...r) } } 1`)
  await ex(`COMMANDS.find(c => c.t === 'Zoom In').run()`); await wait(500)
  let zt = await ex(`__toasts.slice()`)
  ok(zt.some(t => /^Zoom 1\d\d%$/.test(t)), `Zoom In says the new size ("${zt.join(', ')}")`)
  await ex(`COMMANDS.find(c => c.t === 'Actual Size').run()`); await wait(500)
  zt = await ex(`__toasts.slice()`)
  ok(/Zoom 100%/.test(zt[zt.length - 1] || ''), `Actual Size goes back to 100% ("${zt[zt.length - 1]}")`)
  // 4. Settings sections in Cmd K
  await ex(`openCmd('newtab', ''); cmdInput.value = 'privacy'; refresh('privacy')`); await wait(700)
  r = await ex(`results.map(r => r.title)`)
  ok(r.includes('Settings: Privacy and security'), `typing "privacy" offers Settings: Privacy and security (${r.slice(0, 4).join(', ')})`)
  await ex(`results.find(r => r.title === 'Settings: Privacy and security').go()`); await wait(2500)
  const a = w.active(); ok(/settings\/privacy/.test(a && (a.view ? a.view.webContents.getURL() : a.url) || ''), 'it opens Settings at that section')
  // 5. Cmd K: no duplicates of the tiles under Actions
  await ex(`openCmd('newtab', '')`); await wait(700)
  r = await ex(`({ tiles: [...document.querySelectorAll('#cmd-quick .qa')].map(b => b.dataset.t), acts: results.filter(r => r.sec === 'Actions').map(r => r.title) })`)
  ok(!r.acts.some(t => r.tiles.includes(t)), `Cmd K lists nothing twice (tiles ${r.tiles.length}, actions ${r.acts.join(', ')})`)
  await ex(`closeCmd(true)`); await wait(300)
  // 6. the address bar names each library page
  for (const [p, name] of [['history', 'History'], ['downloads', 'Downloads'], ['parcels', 'Parcels'], ['about', 'About Lumen']]) {
    w.createTab('lumen://settings/' + p, { active: true }); await wait(1600)
    const host = await ex(`document.querySelector('#urltext .host').textContent`)
    ok(host === name, `the address bar says "${name}" on lumen://settings/${p} ("${host}")`)
  }
  // 7. History operators
  L.D.addHistory('https://example.org/a', 'Example A'); L.D.addHistory('https://news.example.com/b', 'News B'); L.D.addHistory('https://example.org/c', 'Example C')
  const ht = w.createTab('lumen://history', { active: true }); await wait(2500)
  const hx = s => ht.view.webContents.executeJavaScript(s)
  const ops = await hx(`(() => { const a = histOps('site:example.org paper before:2026-11-01 after:2026-10-01'), b = histOps('today'), c = histOps('yesterday cats'); return { a, b, c, d0: new Date().setHours(0, 0, 0, 0) } })()`)
  ok(ops.a.site === 'example.org' && ops.a.text === 'paper' && ops.a.before === new Date(2026, 10, 1).getTime() && ops.a.after === new Date(2026, 9, 1).getTime(), `History reads site:, before: and after: (${JSON.stringify(ops.a)})`)
  ok(ops.b.after === ops.d0 && ops.c.before === ops.d0 && ops.c.text === 'cats', 'History reads today and yesterday')
  await hx(`(() => { const q = document.getElementById('q'); q.value = 'site:example.org'; q.dispatchEvent(new Event('input', { bubbles: true })) })()`); await wait(900)
  const rows = await hx(`[...document.querySelectorAll('#out [data-url]')].map(e => e.dataset.url)`)
  ok(rows.length === 2 && rows.every(u => /example\.org/.test(u)), `site:example.org shows only that site (${rows.length} rows)`)
  ok(/site:/.test(await hx(`document.getElementById('q').placeholder`)), 'the History search says what it understands')
  const l = fails ? 'FAILED ' + fails : 'ALL PASS'; console.log(l); fs.appendFileSync(LOG, l + '\n'); app.exit(fails ? 1 : 0)
})
