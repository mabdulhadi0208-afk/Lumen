// 4.6.9: an extension's toolbar popup never runs off the window. A tiny unpacked test extension with a 400 x 500 popup
// is loaded, its toolbar button (at the right end of the toolbar) is clicked, and the popup must sit fully inside the
// window's content (8 px in), right-aligned under the button; then the popup grows after load and must be fitted again.
// Also checks the fitting maths on its own (the Chrome 800 x 600 limit, a tiny window, the screen's work area).
// Run: xvfb-run -a npx electron test/extpop469.js --no-sandbox   (log: /tmp/lumen-extpop469.log)
const fs = require('fs'), path = require('path'); const { app, session } = require('electron')
fs.rmSync('/tmp/lumen-extpop469', { recursive: true, force: true }); app.setPath('userData', '/tmp/lumen-extpop469')
const EXT = '/tmp/lumen-extpop469-ext'; fs.rmSync(EXT, { recursive: true, force: true }); fs.mkdirSync(EXT, { recursive: true })
fs.writeFileSync(EXT + '/manifest.json', JSON.stringify({ manifest_version: 3, name: 'Wide Popup', version: '1.0', action: { default_popup: 'popup.html', default_title: 'Wide Popup' } }))
fs.writeFileSync(EXT + '/popup.html', '<!doctype html><html><body style="margin:0"><div id="box" style="width:400px;height:500px;background:#222;color:#eee;font:14px sans-serif">OH. PART... Not your usual popup</div></body></html>')
const L = require('../src/main.js'); const wait = ms => new Promise(r => setTimeout(r, ms))
const LOG = '/tmp/lumen-extpop469.log'; fs.writeFileSync(LOG, '')
let fails = 0; const ok = (c, m) => { const l = (c ? 'PASS ' : 'FAIL ') + m; console.log(l); fs.appendFileSync(LOG, l + '\n'); if (!c) fails++ }
const inside = (p, c, m = 8) => p.x >= c.x + m - 1 && p.y >= c.y + m - 1 && p.x + p.width <= c.x + c.width - m + 1 && p.y + p.height <= c.y + c.height - m + 1
app.whenReady().then(async () => {
  // the maths alone
  const F = L.__fitExtensionPopupBounds, C = { x: 0, y: 0, width: 1280, height: 800 }, WK = { x: 0, y: 0, width: 1920, height: 1080 }
  let r = F({ x: 1200, y: 90, width: 400, height: 500 }, { x: 1200, y: 60, width: 28, height: 28 }, C, WK)
  ok(inside(r, C) && r.x + r.width === 1228, 'right-aligned under the button and inside the window: ' + JSON.stringify(r))
  r = F({ x: 100, y: 90, width: 1200, height: 900 }, null, C, WK)
  ok(r.width <= 800 && r.height <= 600, 'no bigger than 800 x 600: ' + JSON.stringify(r))
  r = F({ x: 100, y: 90, width: 400, height: 500 }, null, { x: 0, y: 0, width: 300, height: 260 }, WK)
  ok(inside(r, { x: 0, y: 0, width: 300, height: 260 }), 'a window smaller than the popup: the popup shrinks to fit inside: ' + JSON.stringify(r))
  r = F({ x: 5, y: 5, width: 10, height: 10 }, null, C, WK)
  ok(r.width >= 25 && r.height >= 25, 'no smaller than 25 x 25')
  r = F({ x: 1500, y: 90, width: 400, height: 500 }, { x: 1500, y: 60, width: 28, height: 28 }, { x: 1300, y: 0, width: 1000, height: 800 }, WK)
  ok(r.x + r.width <= 1920 - 8, 'stays inside the screen work area too: ' + JSON.stringify(r))

  // the real thing
  for (let i = 0; i < 100 && !L.windows.length; i++) await wait(100)
  const w = L.windows[0]; for (let i = 0; i < 100 && !w.win.isVisible(); i++) await wait(100)
  w.win.setContentSize(1100, 760); await wait(2500)
  const ex = s => w.ui.webContents.executeJavaScript(s)
  for (let i = 0; i < 30 && await ex(`!!document.getElementById('intro')`); i++) { await ex(`document.querySelector('#intro .skip') && document.querySelector('#intro .skip').click(); document.querySelector('#intro .no') && document.querySelector('#intro .no').click(); 1`); await wait(300) }
  for (let i = 0; i < 60 && !L.__extensions(); i++) await wait(100)
  const X = L.__extensions(); ok(!!X, 'extensions are running')
  const ses = session.fromPartition('persist:lumen')
  await (ses.extensions || ses).loadExtension(EXT); await wait(2000)
  let popup = null; X.on('browser-action-popup-created', p => { popup = p })
  const btn = await ex(`(() => { const l = document.querySelector('browser-action-list'); const b = l && l.shadowRoot && l.shadowRoot.querySelector('.action'); if (!b) return null; const r = b.getBoundingClientRect(); b.click(); return { x: r.left, right: r.right, y: r.top, w: innerWidth } })()`)
  ok(!!btn, 'the extension has a toolbar button: ' + JSON.stringify(btn))
  if (btn) ok(btn.right > btn.w - 400, 'its button is near the right end of the toolbar (popup would overflow when anchored at its left)')
  for (let i = 0; i < 60 && !(popup && popup.browserWindow && popup.browserWindow.isVisible()); i++) await wait(100)
  ok(!!popup, 'clicking it opens the popup')
  if (popup) {
    await wait(1200)
    const c = w.win.getContentBounds(), b = popup.browserWindow.getBounds()
    ok(b.width >= 395 && b.width <= 410 && b.height >= 495 && b.height <= 510, 'the popup sizes to its content (400 x 500): ' + b.width + ' x ' + b.height)
    ok(inside(b, c), `the popup is fully inside the window: popup ${JSON.stringify(b)} window ${JSON.stringify(c)}`)
    if (btn) ok(Math.abs((b.x + b.width) - (c.x + btn.right)) <= 2 || b.x + b.width === c.x + c.width - 8, 'it lines up its right edge with the button (or 8 px inside the window)')
    // it grows after load
    await popup.browserWindow.webContents.executeJavaScript(`document.getElementById('box').style.width = '700px'; document.getElementById('box').style.height = '560px'; 1`)
    await wait(1500)
    const b2 = popup.browserWindow.getBounds()
    ok(b2.width >= 690, 'the popup grew: ' + b2.width + ' x ' + b2.height)
    ok(inside(b2, c), `after growing it is fitted again, still fully inside: ${JSON.stringify(b2)}`)
    try { popup.destroy() } catch {}
  }
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); fs.appendFileSync(LOG, (fails ? `${fails} FAILED` : 'ALL PASSED') + '\n'); app.exit(fails ? 1 : 0)
})
