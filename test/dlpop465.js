// 4.6.5: a new download opens the Downloads popover by itself, quietly (the keyboard stays with the page), with the
// new row ringed; Esc from the page closes it; it is not opened again for the same download; the setting turns it off;
// and a link that turns into a download leaves the tab on its page.
// Run: xvfb-run -a npx electron test/dlpop465.js --no-sandbox   (log: /tmp/lumen-dlpop465.log)
const fs = require('fs'), http = require('http'); const { app } = require('electron')
fs.rmSync('/tmp/lumen-dlpop465', { recursive: true, force: true }); app.setPath('userData', '/tmp/lumen-dlpop465')
fs.rmSync('/tmp/lumen-dlpop465-files', { recursive: true, force: true }); fs.mkdirSync('/tmp/lumen-dlpop465-files', { recursive: true }); app.setPath('downloads', '/tmp/lumen-dlpop465-files')
const LOG = '/tmp/lumen-dlpop465.log'; fs.writeFileSync(LOG, '')
let fails = 0; const ok = (c, m) => { const l = (c ? 'PASS ' : 'FAIL ') + m; console.log(l); fs.appendFileSync(LOG, l + '\n'); if (!c) fails++ }
const wait = ms => new Promise(r => setTimeout(r, ms))
const guard = setTimeout(() => { console.log('TIMEOUT'); app.exit(1) }, 120000)
const site = http.createServer((q, r) => {
  if (q.url === '/') { r.writeHead(200, { 'content-type': 'text/html' }); r.end('<title>Files</title><input id="q"><a id="a" href="/report.pdf">get</a><a id="b" href="/second.zip">get</a><a id="c" href="/third.zip">get</a>'); return }
  r.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': `attachment; filename="${q.url.slice(1)}"` }); r.end(Buffer.alloc(40 * 1024))
}).listen(0, '127.0.0.1')
const L = require('../src/main.js')
app.on('window-all-closed', () => {})
app.whenReady().then(async () => {
  await wait(3500)
  const w = L.windows[0], ex = s => w.ui.webContents.executeJavaScript(s)
  await ex(`document.querySelector('#intro .skip') && document.querySelector('#intro .skip').click()`); await wait(2500)
  await ex(`document.querySelector('#intro .no') && document.querySelector('#intro .no').click()`); await wait(800)
  const base = `http://127.0.0.1:${site.address().port}/`
  const t = w.createTab(base, { active: true }); await wait(2500)
  const pg = s => t.view.webContents.executeJavaScript(s)
  ok(await ex(`overlayOpen === null`), 'nothing is open before the download')
  await pg(`document.getElementById('q').focus(); document.getElementById('a').click()`); await wait(1500)
  ok(await ex(`overlayOpen === 'pop' && !!pop.querySelector('.item.dl')`), 'the Downloads popover opened by itself')
  const rows = await ex(`[...pop.querySelectorAll('.item.dl')].map(x => x.textContent.replace(/\\s+/g, ' ').trim())`)
  ok(rows.some(x => x.includes('report.pdf')), 'the new file is in the list: ' + JSON.stringify(rows))
  ok(await ex(`(() => { const r = pop.querySelector('.item.dl.fresh'); if (!r) return false; const c = getComputedStyle(r, '::after'); return c.display !== 'none' && c.animationName === 'dlfresh465' })()`), 'the new row is ringed (the ring is drawn and animates)')
  ok(await ex(`(() => { const c = pop.querySelector('.dl-live'); if (!c) return true; const a = getComputedStyle(c), b = getComputedStyle(c.closest('.chero')); return a.color !== a.backgroundColor && a.backgroundColor !== b.color })()`), 'the in-progress chip is readable on the header')
  ok(w.overlay === true && w.quietOverlay === true, 'it opened quietly (the keyboard stays with the page)')
  ok(await pg(`document.activeElement && document.activeElement.id === 'q'`), 'the page input keeps its focus')
  ok(/^http:\/\/127\.0\.0\.1:\d+\/$/.test(t.view.webContents.getURL()), 'the tab stays on its page, not a blank one: ' + t.view.webContents.getURL())
  // a second download while it is open: the list updates in place
  await pg(`document.getElementById('b').click()`); await wait(1200)
  ok(await ex(`overlayOpen === 'pop' && pop.querySelectorAll('.item.dl').length === 2`), 'a second download updates the open list')
  // Esc in the page closes it
  t.view.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); t.view.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' }); await wait(800)
  ok(await ex(`overlayOpen === null`), 'Esc in the page closes it')
  ok(w.overlay === false, 'the chrome went back under the page')
  // setting off: no popover
  await ex(`lumenUI.do('setSetting', 'dlAutoShow', false)`); await wait(400)
  await pg(`document.getElementById('c').click()`); await wait(1500)
  ok(await ex(`overlayOpen === null`), 'with the setting off no popover opens')
  ok(L.__downloads().length === 3, 'all three files downloaded: ' + L.__downloads().length)
  ok(/^http:\/\/127\.0\.0\.1:\d+\/$/.test(t.view.webContents.getURL()), 'no blank tab is left')
  // 4.6.6: a file address opened straight into a new tab must not leave a blank tab behind
  const before = L.__downloads().length
  const nt = w.createTab(base + 'typed.zip', { active: true }); await wait(2500)
  const nu = nt.view ? nt.view.webContents.getURL() : ''
  ok(L.__downloads().length === before + 1, 'the typed file address downloaded')
  ok(w.tabs.has(nt.id) && /^lumen:\/\/newtab/.test(nu), 'a tab opened on a file address shows the New Tab, not a blank page: ' + JSON.stringify(nu))
  ok(/^lumen:\/\/newtab/.test(nt.url || ''), 'its tab state says New Tab too: ' + nt.url)
  const set = fs.readFileSync(require('path').join(__dirname, '..', 'pages', 'app.js'), 'utf8')
  ok(/'dlAutoShow'.*Show downloads when a download starts/.test(set), 'Settings, Downloads has the setting')
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); clearTimeout(guard); app.exit(fails ? 1 : 0)
})
