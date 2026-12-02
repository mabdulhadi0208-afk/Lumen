// 4.6.2: the one sliding selection layer (ui/glide.js) in the tab grid, the shortcut sheet, the dialog's account list
// and the library lists (History, Bookmarks, Downloads): it springs to the row under the pointer (mid-glide it is on
// its way, not jumping), settles on it, sets will-change only while it moves, and jumps under Motion Off. Also the
// 4.6.2 motion: tabs opening and closing slide their neighbours into place over several frames, and the numbers on New
// Tab's stat cards count up once.
// Run: xvfb-run -a npx electron test/glide462.js --no-sandbox   (log: /tmp/lumen-glide462.log)
const fs = require('fs'); const { app } = require('electron')
fs.rmSync('/tmp/lumen-glide462', { recursive: true, force: true }); app.setPath('userData', '/tmp/lumen-glide462')
const L = require('../src/main.js'); const wait = ms => new Promise(r => setTimeout(r, ms))
const LOG = '/tmp/lumen-glide462.log'; fs.writeFileSync(LOG, '')
let fails = 0; const ok = (c, m) => { const l = (c ? 'PASS ' : 'FAIL ') + m; console.log(l); fs.appendFileSync(LOG, l + '\n'); if (!c) fails++ }
app.on('window-all-closed', () => {})
const page = t => 'data:text/html,' + encodeURIComponent(`<title>${t}</title><body style="background:#fff">${t}</body>`)
// box: the list; rows: the row selector. Moves the pointer onto row a, then row b, and reads the layer.
async function check(wc, where, box, rows, a = 0, b = 2) {
  const ex = s => wc.executeJavaScript(s)
  const pt = i => ex(`(() => { const r = document.querySelectorAll(${JSON.stringify(box + ' ' + rows)})[${i}]; if (!r) return null; r.scrollIntoView({ block: 'nearest' }); const q = r.getBoundingClientRect(); return [Math.round(q.left + q.width / 2), Math.round(q.top + q.height / 2)] })()`)
  const st = () => ex(`(() => { const b = document.querySelector(${JSON.stringify(box)}), g = b && b.__lg; if (!g) return null; const s = g.state(); return { ...s, op: getComputedStyle(g.el).opacity, on: !!(g.row && g.row.classList.contains('lg-on')) } })()`)
  await pt(b); const p0 = await pt(a)
  if (!p0) { ok(false, `${where}: rows to move over`); return }
  wc.sendInputEvent({ type: 'mouseMove', x: p0[0], y: p0[1] }); await wait(500)
  wc.sendInputEvent({ type: 'mouseMove', x: p0[0] + 1, y: p0[1] }); await wait(400)
  const s0 = await st()
  if (!s0) { ok(false, `${where}: the layer is there`); return }
  const p1 = await pt(b); if (!p1) { ok(false, `${where}: rows to move over`); return }
  ok(!!s0 && s0.shown && Math.abs(s0.x - s0.tx) < 1 && Math.abs(s0.y - s0.ty) < 1 && s0.on, `${where}: the layer sits under the row the pointer is on` + (s0 ? ` (at ${Math.round(s0.x)},${Math.round(s0.y)})` : ''))
  wc.sendInputEvent({ type: 'mouseMove', x: p1[0], y: p1[1] }); await wait(60)
  const m = await st(), d0 = Math.hypot(m.tx - s0.x, m.ty - s0.y), d1 = Math.hypot(m.x - s0.x, m.y - s0.y)
  ok(d0 > 4 && d1 > 1 && d1 < d0 - 1 && m.moving && m.wc === 'transform', `${where}: mid-glide it is on its way (${d1.toFixed(1)} of ${d0.toFixed(1)} px), with will-change only while it moves`)
  await wait(700)
  const e = await st()
  ok(Math.abs(e.x - e.tx) < 1 && Math.abs(e.y - e.ty) < 1 && !e.moving && e.wc === '', `${where}: it settles on the new row and drops will-change`)
}
process.on('unhandledRejection', e => { ok(false, 'crashed: ' + (e && e.message)); app.exit(1) })
app.whenReady().then(async () => {
  await wait(4000); const w = L.windows[0], wc = w.ui.webContents, ex = s => wc.executeJavaScript(s)
  await ex(`document.querySelector('#intro .skip') && document.querySelector('#intro .skip').click()`); await wait(2500)
  await ex(`document.querySelector('#intro .go') && document.querySelector('#intro .go').click()`); await wait(1000)
  w.win.setContentSize(1280, 820); await wait(500)
  // ---- tabs: neighbours slide into place
  const tx = id => ex(`(() => { const e = document.querySelector('#tabs .tab[data-id="${id}"]'); return e ? new DOMMatrix(getComputedStyle(e).transform).m41 : null })()`)
  const t1 = w.createTab(page('One'), { active: true }); await wait(400); const t2 = w.createTab(page('Two'), { active: true }); await wait(400); const t3 = w.createTab(page('Three'), { active: true }); await wait(1500)
  const before = await tx(t3.id)
  w.closeTab(t2.id); const xs = []; for (let i = 0; i < 8; i++) { await wait(35); xs.push(await tx(t3.id)) } await wait(900)
  const after = await tx(t3.id), mids = xs.filter(x => Math.abs(x - before) > 2 && Math.abs(x - after) > 2)
  ok(Math.abs(after - before) > 20 && mids.length >= 2, `tabs: closing a tab slides its neighbour into place over several frames (${Math.round(before)} -> ${Math.round(after)}, ${mids.length} frames between)`)
  const t4 = w.createTab(page('Four'), { active: true }); await wait(1200)
  // ---- tab grid
  await ex(`openTabGrid()`); await wait(1600)
  await check(wc, 'tab grid', '#tg-list', '.tg-card', 0, 2)
  await ex(`closeTabGrid()`); await wait(700)
  // ---- shortcut sheet
  await ex(`openShortcuts()`); await wait(1500)
  await check(wc, 'shortcut sheet', '.sc-grid', '.sc-row', 0, 4)
  await ex(`try { closePopover(true) } catch (e) {} ; 1`); await wait(700)
  // ---- Motion Off: it jumps
  await ex(`lumenUI.do('setSetting', 'motion', 'off')`); await wait(600)
  await ex(`openShortcuts()`); await wait(1200)
  {
    const pts = await ex(`[0, 4].map(i => { const q = document.querySelectorAll('.sc-grid .sc-row')[i].getBoundingClientRect(); return [Math.round(q.left + q.width / 2), Math.round(q.top + q.height / 2)] })`)
    wc.sendInputEvent({ type: 'mouseMove', x: pts[0][0], y: pts[0][1] }); await wait(300); wc.sendInputEvent({ type: 'mouseMove', x: pts[1][0], y: pts[1][1] }); await wait(40)
    const s = await ex(`document.querySelector('.sc-grid').__lg.state()`)
    ok(!s.moving && Math.abs(s.y - s.ty) < 1, 'Motion Off: the layer jumps straight to the row')
  }
  await ex(`try { closePopover(true) } catch (e) {} ; 1`); await ex(`lumenUI.do('setSetting', 'motion', 'jelly')`); await wait(700)
  // ---- the dialog's account list
  const p = L.__novaDialog(w, { buttons: ['alice@example.com', 'bob@example.com', 'carol@example.com', 'Cancel'], defaultId: 0, cancelId: 3, list: true, icon: 'key', title: 'Account', message: 'Sign in to example.com', detail: 'Choose an account.' }); await wait(1600)
  const dv = w._nova && w._nova.dialog && w._nova.dialog.view
  if (dv) await check(dv.webContents, 'account list', '.list', '.choice', 0, 2); else ok(false, 'account list: the dialog opened in Lumen\'s own view')
  if (dv) {
    const cr = await dv.webContents.executeJavaScript(`(() => { const cv = document.createElement('canvas').getContext('2d'); const rgba = c => { cv.fillStyle = '#000'; cv.fillStyle = c; const h = cv.fillStyle; if (h[0] === '#') return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; return (h.match(/[\\d.]+/g) || []).map(Number) }
      const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b) }
      const a = rgba(getComputedStyle(document.querySelector('.choice.lg-on .who')).color), b = rgba(getComputedStyle(document.querySelector('.list .lg-glide')).backgroundColor); const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05) })()`).catch(() => 0)
    ok(cr >= 7, `account list: the chosen account reads on the ink (${(+cr).toFixed(1)}:1)`)
    dv.webContents.executeJavaScript(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`).catch(() => {})
  }
  await Promise.race([p, wait(2500)]); await wait(500)
  // ---- the library lists
  for (const [u, h] of [['https://glassworks.example/studio', 'The glassworks studio'], ['https://trailnotes.example/', 'Trail notes'], ['https://mail.example.com/inbox', 'Inbox'], ['https://news.example.com/', 'News']]) L.D.addHistory(u, h); L.D.flushHistory()
  const ht = w.createTab('lumen://history', { active: true }); await wait(4000)
  await check(ht.view.webContents, 'History', '#out', '.row', 0, 2)
  // ---- New Tab: the stat numbers count up once
  const nt = w.createTab('lumen://newtab', { active: true }); L.D.addReadLater('https://springs.example/a', 'A'); L.D.addReadLater('https://springs.example/b', 'B'); L.D.addReadLater('https://springs.example/c', 'C')
  await nt.view.webContents.loadURL('lumen://newtab'); const seen = []
  for (let i = 0; i < 60; i++) { const v = await nt.view.webContents.executeJavaScript(`(() => { const b = [...document.querySelectorAll('.hm-stat b[data-n]')].find(b => +b.dataset.n >= 3); return b ? b.textContent + '/' + b.dataset.n : '' })()`).catch(() => ''); if (v) seen.push(v); if (seen.length > 3 && v && v.split('/')[0] === v.split('/')[1]) break; await wait(40) }
  const nums = seen.map(v => +v.split('/')[0]), fin = seen.length ? +seen[seen.length - 1].split('/')[1] : 0
  ok(fin >= 3 && nums.some(n => n < fin) && nums[nums.length - 1] === fin, `New Tab: a stat number counts up to ${fin} (${[...new Set(nums)].join(', ')})`)
  const l = fails ? 'FAILED ' + fails : 'ALL PASS'; console.log(l); fs.appendFileSync(LOG, l + '\n'); app.exit(fails ? 1 : 0)
})
