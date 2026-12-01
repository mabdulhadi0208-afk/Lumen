// 4.6.12: Chrome extensions that style pages work like they do in Chrome. Stylish said "Not you. Chrome. Stylish can't
// run on some pages" on classroom.google.com: its popup had been switched to the "unsupported page" one while the tab
// showed the New Tab page, and Lumen kept that per-tab popup after the tab went to a real site (Chrome resets a tab's
// action popup, icon, title and badge when the tab navigates). A tiny unpacked extension (test/fixtures/ext4612) runs
// the APIs Stylish, Stylus and Dark Reader use on a local page with an iframe from another origin, and the test checks
// that each call works and that each style really applies in the right frame.
// Run: xvfb-run -a npx electron test/ext4612.js --no-sandbox   (log: /tmp/lumen-ext4612.log)
const fs = require('fs'), path = require('path'), http = require('http'); const { app, session, webFrameMain } = require('electron')
fs.rmSync('/tmp/lumen-ext4612', { recursive: true, force: true }); app.setPath('userData', '/tmp/lumen-ext4612')
const EXT = path.join(__dirname, 'fixtures', 'ext4612'), EXT3 = path.join(__dirname, 'fixtures', 'ext4612sw')
const LOG = '/tmp/lumen-ext4612.log'; fs.writeFileSync(LOG, '')
let fails = 0; const ok = (c, m) => { const l = (c ? 'PASS ' : 'FAIL ') + m; console.log(l); fs.appendFileSync(LOG, l + '\n'); if (!c) fails++ }
const wait = ms => new Promise(r => setTimeout(r, ms))
const guard = setTimeout(() => { console.log('TIMEOUT'); fs.appendFileSync(LOG, 'FAIL timeout\n'); app.exit(1) }, 150000)
const reports = {}
const site = http.createServer((q, r) => {
  if (q.method === 'POST' && q.url === '/report') { let b = ''; q.on('data', d => { b += d }); q.on('end', () => { try { const j = JSON.parse(b); reports[j.what] = j.out } catch {} r.end('ok') }); return }
  r.writeHead(200, { 'content-type': 'text/html' })
  const port = site.address().port
  if (q.url.startsWith('/frame')) return r.end(`<title>Inner</title><p id="f">frame f</p><p id="g">frame g</p><p id="h">frame h</p><p id="a">frame a</p>`)
  if (q.url.startsWith('/page2')) return r.end(`<title>Second page</title><p>Another page</p>`)
  r.end(`<title>Style check</title><p id="a">a</p><p id="b">b</p><p id="c">c</p><p id="d">d</p><p id="e">e</p><p id="f">f</p><iframe src="http://localhost:${port}/frame" width="400" height="200"></iframe>`)
}).listen(0, '127.0.0.1')
const L = require('../src/main.js')
app.whenReady().then(async () => {
  for (let i = 0; i < 100 && !L.windows.length; i++) await wait(100)
  const w = L.windows[0]; await wait(2500)
  const ex = s => w.ui.webContents.executeJavaScript(s)
  for (let i = 0; i < 30 && await ex(`!!document.getElementById('intro')`); i++) { await ex(`document.querySelector('#intro .skip') && document.querySelector('#intro .skip').click(); document.querySelector('#intro .no') && document.querySelector('#intro .no').click(); 1`); await wait(300) }
  for (let i = 0; i < 60 && !L.__extensions(); i++) await wait(100)
  const X = L.__extensions(); ok(!!X, 'extensions are running')
  const ses = session.fromPartition('persist:lumen')
  const ext = await (ses.extensions || ses).loadExtension(EXT); await (ses.extensions || ses).loadExtension(EXT3); await wait(1500)
  const until = async (f, ms = 10000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = await f(); if (v) return v; await wait(150) } return f() }
  const BASE = `http://127.0.0.1:${site.address().port}`

  // the tab starts on the New Tab page, where an extension like Stylish marks its popup "unsupported" for this tab
  const t = w.createTab('lumen://newtab', { active: true }); await wait(1500)
  const tabId = t.view.webContents.id
  X.api.browserAction.getAction(ext.id).tabs[tabId] = { popup: 'unsupported.html' }
  t.view.webContents.loadURL(BASE + '/page')
  const R = await until(() => reports.first && reports.sw, 20000) && reports.first
  ok(!!R, 'the extension ran its checks on the page')
  const r = { ...(R || {}), ...(reports.sw || {}) }
  const show = k => r[k] ? (r[k].ok ? JSON.stringify(r[k].v) : 'error: ' + r[k].err) : 'not run'
  ok(r.queryActive && r.queryActive.ok && /\/page$/.test(r.queryActive.v), 'tabs.query({ active, currentWindow }) gives the page with its url: ' + show('queryActive'))
  ok(r.queryUrl && r.queryUrl.ok && r.queryUrl.v.length === 1, 'tabs.query({ url }) matches by pattern: ' + show('queryUrl'))
  ok(r.tabsGet && r.tabsGet.ok && /\/page$/.test(r.tabsGet.v), 'tabs.get gives the url: ' + show('tabsGet'))
  ok(r.senderTab && r.senderTab.v === true, 'a content script message carries sender.tab: ' + show('senderTab'))
  ok(r.getAllFrames && r.getAllFrames.ok && r.getAllFrames.v.length === 2 && r.getAllFrames.v.some(f => f.frameId === 0 && f.parentFrameId === -1) && r.getAllFrames.v.some(f => f.frameId !== 0 && /\/frame$/.test(f.url)), 'webNavigation.getAllFrames lists the page and its iframe: ' + show('getAllFrames'))
  ok(r.executeScriptAll && r.executeScriptAll.ok && r.executeScriptAll.v.length === 2, 'scripting.executeScript with allFrames runs in the page and the iframe: ' + show('executeScriptAll'))
  ok(r.getFrame && r.getFrame.ok && /\/frame$/.test(r.getFrame.v), 'webNavigation.getFrame finds the iframe: ' + show('getFrame'))
  for (const k of ['tabsInsertCSS', 'tabsInsertCSSAll', 'tabsInsertCSSFile', 'tabsInsertCSSFrame', 'scriptingInsertCSS', 'scriptingInsertCSSAll', 'scriptingInsertCSSFrame', 'removeCSS']) ok(r[k] && r[k].ok, k + ' works: ' + show(k))
  ok(r.executeScript && r.executeScript.v === 'Style check', 'scripting.executeScript returns the result: ' + show('executeScript'))
  ok(r.permsContains && r.permsContains.v === true, 'permissions.contains sees <all_urls> covering any site: ' + show('permsContains'))
  // the styles really apply, in the right frames
  await wait(500)
  const wc = t.view.webContents
  const col = (frame, id) => frame.executeJavaScript(`(e => e ? getComputedStyle(e).color : 'none')(document.getElementById('${id}'))`)
  const top = wc.mainFrame, inner = wc.mainFrame.frames[0]
  ok(await col(top, 'a') === 'rgb(1, 2, 3)', 'tabs.insertCSS styles the page')
  ok(inner && await col(inner, 'a') === 'rgb(25, 26, 27)', 'tabs.insertCSS with a frameId from getAllFrames styles that iframe, and the page\'s style stays out of it')
  ok(inner && await col(inner, 'f') === 'rgb(4, 5, 6)' && await col(top, 'f') === 'rgb(4, 5, 6)', 'tabs.insertCSS with allFrames styles the iframe too')
  ok(await col(top, 'b') === 'rgb(7, 8, 9)', 'tabs.insertCSS with a file from the extension works')
  ok(await col(top, 'c') === 'rgb(10, 11, 12)', 'scripting.insertCSS styles the page')
  ok(inner && await col(inner, 'g') === 'rgb(13, 14, 15)', 'scripting.insertCSS with allFrames styles the iframe')
  ok(inner && await col(inner, 'h') === 'rgb(16, 17, 18)', 'scripting.insertCSS with frameIds from getAllFrames styles that iframe')
  ok(await col(top, 'd') !== 'rgb(19, 20, 21)', 'scripting.removeCSS takes a style off again')
  // Chrome resets a tab's popup (and icon, title, badge) when the tab goes to another page
  ok(!X.api.browserAction.getAction(ext.id).tabs[tabId], 'the "unsupported page" popup set on the New Tab page is gone once the tab shows a real site (Stylish on Classroom)')
  X.api.browserAction.getAction(ext.id).tabs[tabId] = { popup: 'nope.html', badgeText: '3' }
  await wc.executeJavaScript(`history.pushState({}, '', '/page#same'); 1`); await wait(300)
  ok(X.api.browserAction.getAction(ext.id).tabs[tabId] && X.api.browserAction.getAction(ext.id).tabs[tabId].popup === 'nope.html', 'a same-page change (pushState) keeps it, as in Chrome')
  wc.loadURL(BASE + '/page2'); await until(() => /page2/.test(wc.getURL()) && !wc.isLoading(), 8000); await wait(300)
  ok(!X.api.browserAction.getAction(ext.id).tabs[tabId], 'going to another page resets the tab\'s popup and badge')
  // the pattern helpers on their own
  const C = require('../src/extcompat.js')
  ok(C.urlMatches('*://*.google.com/*', 'https://classroom.google.com/c/123') && !C.urlMatches('*://*.google.com/*', 'https://evil.com/google.com'), 'match patterns: subdomains match, look-alikes do not')
  ok(C.covers('<all_urls>', 'https://classroom.google.com/*') && C.covers('*://*/*', 'https://a.com/*') && !C.covers('https://a.com/*', 'https://b.com/*'), 'permission coverage like Chrome')
  ok(C.hostAllowed({ manifest: { host_permissions: ['https://*.example.com/*'] } }, 'https://a.example.com/x') && !C.hostAllowed({ manifest: { host_permissions: ['https://*.example.com/*'] } }, 'https://classroom.google.com/'), 'calls that touch a page are limited to the extension\'s host permissions')
  clearTimeout(guard)
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); fs.appendFileSync(LOG, (fails ? `${fails} FAILED` : 'ALL PASSED') + '\n'); app.exit(fails ? 1 : 0)
})
