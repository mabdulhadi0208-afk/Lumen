// 4.7.6: Support Lumen (the tip jar, Mac App Store build only) and free-for-good Lumen AI (aiLegacyFree).
// The main run is the Mac App Store build (LUMEN_FAKE_MAS=1) with the fake store (LUMEN_FAKE_IAP=ok|fail|cancel|none,
// src/tips.js): the products load with the store's prices, the card in Settings, About Lumen and the Cmd K command,
// every state (loading, ready, pending, thanks, cancelled, failed, not available), every transaction finished, the
// local count (a transaction StoreKit hands back twice counts once), the Maison look (no colour but the accent, flow
// hovers readable, light and dark). Then the free-for-good flag: set by saving a key and by using Lumen AI, kept when
// the key is removed, never settable from a page, carried by Sync, shown under Lumen AI. Two child runs: the DMG build
// (no LUMEN_FAKE_MAS: nothing about tips anywhere) and a start with a key already saved (the flag is set at startup).
// Run: xvfb-run -a npx electron test/tips476.js --no-sandbox   (log: /tmp/lumen-tips476.log)
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process'); const { app } = require('electron')
const PHASE = process.env.TIPS476_PHASE || 'mas'
const UD = '/tmp/lumen-tips476-' + PHASE
if (PHASE === 'boot') { /* settings.json was written by the parent */ } else fs.rmSync(UD, { recursive: true, force: true })
app.setPath('userData', UD)
if (PHASE === 'mas') { process.env.LUMEN_FAKE_MAS = '1'; process.env.LUMEN_FAKE_IAP = 'ok'; process.env.LUMEN_FAKE_IAP_MS = '900' }
else { delete process.env.LUMEN_FAKE_MAS; process.env.LUMEN_FAKE_IAP = 'ok' }
process.env.LUMEN_AI_API = 'http://127.0.0.1:9/v1/messages'   // nothing listens: "using" Lumen AI never leaves the machine
const L = require('../src/main.js'); const wait = ms => new Promise(r => setTimeout(r, ms))
const LOG = '/tmp/lumen-tips476' + (PHASE === 'mas' ? '' : '-' + PHASE) + '.log'; fs.writeFileSync(LOG, '')
let fails = 0; const ok = (c, m) => { const l = (c ? 'PASS ' : 'FAIL ') + (PHASE === 'mas' ? '' : PHASE + ': ') + m; console.log(l); fs.appendFileSync(LOG, l + '\n'); if (!c) fails++ }
const done = () => { const l = fails ? 'FAILED ' + fails : 'ALL PASS'; console.log(l); fs.appendFileSync(LOG, l + '\n'); app.exit(fails ? 1 : 0) }
setTimeout(() => { ok(false, 'timed out'); done() }, 300000)
const until = async (fn, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true } catch {} await wait(100) } return false }

// ---- the colour audit (test/mono46.js) and the flow contrast check (test/flow451.js), on the card only
const MONO = sel => `(() => {
  const rgba = c => { const m = String(c).match(/^color\\(srgb ([\\d.e-]+) ([\\d.e-]+) ([\\d.e-]+)(?: \\/ ([\\d.]+))?\\)/); if (m) return [m[1] * 255, m[2] * 255, m[3] * 255, m[4] === undefined ? 1 : +m[4]]
    const n = String(c).match(/rgba?\\(([^)]+)\\)/); if (n) { const p = n[1].split(/[ ,/]+/).filter(Boolean).map(parseFloat); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1] } return null }
  const hsl = ([r, g, b]) => { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn; if (!d) return [0, 0, l]; return [0, d / (1 - Math.abs(2 * l - 1)), l] }
  const acc = (() => { const d = document.createElement('i'); d.style.color = 'var(--accent)'; document.body.appendChild(d); const c = rgba(getComputedStyle(d).color); d.remove(); return c })()
  const near = (a, b, t) => b && Math.abs(a[0] - b[0]) < t && Math.abs(a[1] - b[1]) < t && Math.abs(a[2] - b[2]) < t
  const out = [], root = document.querySelector(${JSON.stringify(sel)}); if (!root) return ['no ' + ${JSON.stringify(sel)}]
  for (const e of [root, ...root.querySelectorAll('*')]) {
    const r = e.getBoundingClientRect(); if (r.width < 3 || r.height < 3) continue
    const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || +cs.opacity < .05 || cs.display === 'none') continue
    const chk = (what, str) => { for (const c of String(str).match(/(?:rgba?|color)\\([^)]*\\)/g) || []) { const v = rgba(c); if (!v || v[3] < .12) continue
      const [, s] = hsl(v); const span = Math.max(v[0], v[1], v[2]) - Math.min(v[0], v[1], v[2]); if (s < .3 || span < 30) continue
      if (near(v, acc, 18)) continue
      return what + ' ' + c } }
    const bad = chk('background', cs.backgroundColor) || chk('gradient', cs.backgroundImage) || chk('text', cs.color) || chk('shadow', cs.boxShadow) || chk('border', cs.borderTopColor) || (e instanceof SVGElement ? chk('fill', cs.fill) || chk('stroke', cs.stroke) : '')
    if (bad) out.push(e.tagName.toLowerCase() + '.' + String(e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className).trim().split(/\\s+/).slice(0, 2).join('.') + ': ' + bad)
  }
  return [...new Set(out)].slice(0, 20) })()`
const PROBE = `(() => {
  const cv = document.createElement('canvas').getContext('2d')
  window.__rgba = c => { const m = String(c).match(/^color\\(srgb ([\\d.e-]+) ([\\d.e-]+) ([\\d.e-]+)(?: \\/ ([\\d.]+))?\\)/); if (m) return [m[1] * 255, m[2] * 255, m[3] * 255, m[4] === undefined ? 1 : +m[4]]
    const n = String(c).match(/rgba?\\(([^)]+)\\)/); if (n) { const p = n[1].split(/[ ,/]+/).filter(Boolean).map(parseFloat); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1] }
    cv.fillStyle = '#000'; cv.fillStyle = c; const h = cv.fillStyle; if (h[0] === '#') return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 1]; return window.__rgba(h) }
  window.__lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b) }
  window.__cr = (a, b) => { const x = __lum(a), y = __lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05) }
  if (!document.getElementById('__still')) { const s = document.createElement('style'); s.id = '__still'; s.textContent = 'html:root body *, html:root body *::before, html:root body *::after { transition-duration: 0s !important; transition-delay: 0s !important; }'; document.head.appendChild(s) }
  return true })()`
const CHECK = i => `(() => {
  const e = document.querySelector('[data-fi="${i}"]'); if (!e) return null
  const f = __rgba(getComputedStyle(e, '::before').backgroundColor); if (f[3] < .5) return { skip: true }
  const name = '.' + String(e.className).trim().split(/\\s+/).join('.') + ' "' + (e.textContent || '').trim().slice(0, 24) + '"'
  const bad = []
  const look = (el, what) => { const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) return
    const c = __rgba(cs.webkitTextFillColor && !/currentcolor/i.test(cs.webkitTextFillColor) ? cs.webkitTextFillColor : cs.color); if (c[3] < .3) return
    const cr = __cr(c, f); if (cr < 3) bad.push(what + ' ' + cr.toFixed(2)) }
  if ([...e.childNodes].some(n => n.nodeType === 3 && n.data.trim())) look(e, 'label')
  e.querySelectorAll('span, b, svg, em').forEach(k => { if (k.closest('svg') && k.tagName.toLowerCase() !== 'svg') return; if (k.tagName.toLowerCase() === 'svg' || [...k.childNodes].some(n => n.nodeType === 3 && n.data.trim())) look(k, k.tagName.toLowerCase()) })
  return { name, bad } })()`
async function flow(wc, sel, where) {
  await wc.executeJavaScript(PROBE)
  const n = await wc.executeJavaScript(`(() => { let i = 0; document.querySelectorAll('[data-fi]').forEach(x => x.removeAttribute('data-fi')); for (const e of document.querySelectorAll(${JSON.stringify(sel)})) { e.scrollIntoView({ block: 'center' }); e.setAttribute('data-fi', i++) } return i })()`)
  const d = wc.debugger; if (!d.isAttached()) d.attach('1.3')
  await d.sendCommand('DOM.enable'); await d.sendCommand('CSS.enable')
  const { root } = await d.sendCommand('DOM.getDocument', { depth: -1 })
  const bad = []; let checked = 0
  for (let i = 0; i < n; i++) {
    const { nodeId } = await d.sendCommand('DOM.querySelector', { nodeId: root.nodeId, selector: `[data-fi="${i}"]` }); if (!nodeId) continue
    await d.sendCommand('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['hover'] }); await wait(40)
    const r = await wc.executeJavaScript(CHECK(i)).catch(() => null)
    await d.sendCommand('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] })
    if (!r || r.skip) continue; checked++
    if (r.bad.length) bad.push(r.name + ': ' + r.bad.join(', '))
  }
  ok(checked >= 1 && !bad.length, `${where}: ${checked} flow fills checked, every label and price reads on its fill` + (bad.length ? '\n   ' + bad.join('\n   ') : ''))
}

// ---------------------------------------------------------------- children: the DMG build, and a start with a key
function child(phase, extra = {}) {
  const env = { ...process.env, TIPS476_PHASE: phase, ...extra }; delete env.LUMEN_FAKE_MAS
  const r = spawnSync(process.execPath, [__filename, '--no-sandbox'], { env, encoding: 'utf8', timeout: 180000 })
  const lines = String(r.stdout || '').split('\n').filter(l => /^(PASS|FAIL) /.test(l))
  for (const l of lines) ok(l.startsWith('PASS '), l.replace(/^(PASS|FAIL) /, ''))
  ok(r.status === 0 && lines.length > 0, `${phase} run finished (exit ${r.status}, ${lines.length} checks)`)
}

app.whenReady().then(async () => {
  for (let i = 0; i < 100 && !L.windows.length; i++) await wait(100)
  await wait(2500)
  const w = L.windows[0], ex = s => w.ui.webContents.executeJavaScript(s), D = L.D, Tips = L.__tips, AI = L.__ai
  w.win.setContentSize(1280, 860); await wait(400)

  if (PHASE === 'boot') {
    ok(AI.ready(), 'a key saved by an older Lumen is there')
    ok(D.settings.get('aiLegacyFree') === true && !isNaN(Date.parse(D.settings.get('aiLegacyFreeSince'))), 'starting with a key already saved sets Lumen AI free for good, with the date')
    return done()
  }

  if (PHASE === 'nomas') {
    ok(!require('../src/mas'), 'this run is the DMG build')
    ok(JSON.stringify(await w.ui.webContents.executeJavaScript(`COMMANDS.filter(c => /support|tip/i.test(c.t + ' ' + (c.k || []).join(' '))).map(c => c.t)`)) === '[]', 'Cmd K has no Support Lumen command and nothing about tips')
    await ex(`openCmd('newtab', 'tip'); 1`); await wait(900)
    ok(!(await ex(`[...document.querySelectorAll('#cmd-results .res')].some(r => /support lumen|tip jar/i.test(r.textContent))`)), 'typing tip in the command bar finds no tip jar')
    await ex(`closeCmd(true); 1`); await wait(400)
    for (const s of ['about', 'general', 'ai']) {
      const t = w.createTab('lumen://settings/' + s, { active: true }); await wait(3000)
      const txt = await t.view.webContents.executeJavaScript(`!!document.querySelector('#support, .tipjar') + '|' + /Support Lumen|tip jar|leave a tip/i.test(document.body.innerText)`)
      ok(txt === 'false|false', `Settings ${s}: no Support Lumen card and no word about tips`)
      if (s === 'about') {
        const r = await t.view.webContents.executeJavaScript(`Promise.all([lumen.invoke('tips'), lumen.invoke('tipBuy', 'small')])`)
        ok(r.every(x => x && x.mas === false && !x.products), 'the page asking for tips or a purchase gets nothing (not the store build)')
      }
      w.closeTab(t.id)
    }
    ok(Tips._store() === null, 'no store is ever opened outside the Mac App Store build')
    const items = await ex(`Intro.WHATS_NEW.items.map(i => i.text).join(' ')`)
    ok(!/tip/i.test(items) && /free/i.test(items), "What's new in the DMG build lists the free-for-good Lumen AI and nothing about tips")
    return done()
  }

  // ================================================================ the Mac App Store build
  ok(require('../src/mas') === true, 'this run is the Mac App Store build (LUMEN_FAKE_MAS=1)')
  const store = Tips._store()
  ok(!!store && store.constructor.name === 'FakeStore' && store.listenerCount('transactions-updated') === 1, 'the store is listened to from startup, before any purchase')
  // the products, from the store, with its prices
  const s0 = await Tips.load(true)
  ok(s0.status === 'ready' && s0.products.length === 3, 'three tips load from the store')
  ok(JSON.stringify(s0.products.map(p => p.id)) === JSON.stringify(['com.getlumen.info.lumen.tip.small', 'com.getlumen.info.lumen.tip.medium', 'com.getlumen.info.lumen.tip.large']), 'the product ids are exactly the App Store Connect ones')
  ok(JSON.stringify(s0.products.map(p => p.price)) === JSON.stringify(['$1.99', '$4.99', '$9.99']), 'each price is the store\'s formatted price')
  const src = fs.readFileSync(path.join(__dirname, '../pages/app.js'), 'utf8') + fs.readFileSync(path.join(__dirname, '../ui/ui.js'), 'utf8')
  ok(!/\$\s?\d+\.\d\d|[0-9]\.99/.test(src), 'no price is written into the pages or the chrome')

  // Cmd K
  const cmd = await ex(`(() => { const c = COMMANDS.find(c => c.t === 'Support Lumen'); return c ? c.k.join(',') : '' })()`)
  ok(/tip/.test(cmd), 'Cmd K has Support Lumen (found by tip, support, donate)')
  await ex(`openCmd('newtab', 'tip jar'); 1`); await wait(900)
  ok(await ex(`[...document.querySelectorAll('#cmd-results .res')].some(r => /Support Lumen/.test(r.textContent))`), 'typing tip jar in the command bar finds Support Lumen')
  await ex(`closeCmd(true); 1`); await wait(400)
  await ex(`COMMANDS.find(c => c.t === 'Support Lumen').run(); 1`)
  let t = null
  ok(await until(() => { t = [...w.tabs.values()].find(x => /^lumen:\/\/settings\/about/.test(x.url || '')); return t && t.view }), 'Support Lumen opens Settings, About Lumen')
  const wc = t.view.webContents, pg = s => wc.executeJavaScript(s)
  ok(await until(() => pg(`document.querySelector('#support') && document.querySelector('#support').dataset.state === 'ready'`), 8000), 'the Support Lumen card is there and ready')
  await wait(900)
  ok(await pg(`(() => { const r = document.querySelector('#support').getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight - 120 })()`), 'the card is brought into view')
  ok(await pg(`document.querySelector('#support .tj-lead').textContent === 'Lumen is free and collects nothing. If it makes your day better, you can leave a tip. It unlocks nothing, it just keeps Lumen going.'`), 'the card says what a tip is, word for word')
  ok(await pg(`JSON.stringify([...document.querySelectorAll('#support .tipb .tb-price')].map(e => e.textContent))`) === '["$1.99","$4.99","$9.99"]', 'the three buttons show the store prices')
  ok(await pg(`/Support Lumen/.test(document.querySelector('#support h3').textContent)`), 'its title is Support Lumen')
  // nothing overlaps or spills at 1280 and 900 wide
  for (const W of [1280, 900]) {
    w.win.setContentSize(W, 860); await wait(700)
    const lay = await pg(`(() => { const c = document.querySelector('#support').getBoundingClientRect(); const bs = [...document.querySelectorAll('#support .tipb')].map(b => b.getBoundingClientRect())
      const inside = bs.every(b => b.left >= c.left - .5 && b.right <= c.right + .5); const apart = bs.every((b, i) => bs.every((o, j) => i === j || b.right <= o.left + .5 || o.right <= b.left + .5 || b.bottom <= o.top + .5 || o.bottom <= b.top + .5))
      const fit = [...document.querySelectorAll('#support .tipb *')].every(e => e.scrollWidth <= e.clientWidth + 1 || !e.clientWidth); return inside && apart && fit })()`)
    ok(lay, `at ${W} wide the tips sit inside the card, apart, and nothing is cut off`)
  }
  w.win.setContentSize(1280, 860); await wait(500)

  // the look, light and dark, ready
  for (const theme of ['light', 'dark']) {
    D.settings.set({ theme }); await ex(`lumenUI.do('setSetting', 'theme', ${JSON.stringify(theme)})`); await wait(900)
    await pg(`document.querySelector('#support').scrollIntoView({ block: 'center' })`); await wait(400)
    const bad = await pg(MONO('#support')); ok(!bad.length, `${theme}: the card has no colour but the one accent` + (bad.length ? '\n   ' + bad.join('\n   ') : ''))
    await flow(wc, '#support .btn', `${theme}: the tips`)
  }
  D.settings.set({ theme: 'light' }); await ex(`lumenUI.do('setSetting', 'theme', 'light')`); await wait(600)

  // ---- a tip that goes through
  const click = size => pg(`document.querySelector('#support [data-tip="${size}"]').click(); 1`)
  await click('small')
  ok(await until(() => pg(`document.querySelector('#support').dataset.state === 'pending' && !!document.querySelector('#support .tipb.is-pending[data-tip="small"] .tj-spin')`), 2000), 'pending: the tip you picked waits for the App Store with a spinner')
  ok(await pg(`/Waiting for the App Store/.test(document.querySelector('#support .is-pending').textContent) && /Finish in the App Store window/.test(document.querySelector('#support .tj-note').textContent)`), 'pending: it says so in words')
  ok(await pg(`[...document.querySelectorAll('#support .tipb:not(.is-pending)')].every(b => getComputedStyle(b).pointerEvents === 'none')`), 'pending: the other tips cannot be pressed')
  await click('large'); await wait(100)
  ok(store.bought.length === 1, 'a second press while one is pending buys nothing')
  ok(await until(() => pg(`document.querySelector('#support').dataset.state === 'thanks'`), 4000), 'thanks: the card thanks you once the store says purchased')
  ok(await pg(`/Thank you\\./.test(document.querySelector('#support .tj-thanks').textContent) && /small tip went through/.test(document.querySelector('#support .tj-thanks').textContent)`), 'thanks: it names the tip')
  ok(D.settings.get('tipCount') === 1 && store.finished.length === 1, 'the tip is counted once and its transaction is finished')
  ok(await pg(`/You have left 1 tip\\. Thank you\\./.test(document.querySelector('#support .tj-count').textContent)`), 'the card counts your tips')
  for (const theme of ['light', 'dark']) {
    D.settings.set({ theme }); await ex(`lumenUI.do('setSetting', 'theme', ${JSON.stringify(theme)})`); await wait(800)
    const bad = await pg(MONO('#support')); ok(!bad.length, `${theme}: the thank-you has no colour but the one accent` + (bad.length ? '\n   ' + bad.join('\n   ') : ''))
    await flow(wc, '#support .btn', `${theme}: the thank-you's button`)
  }
  D.settings.set({ theme: 'light' }); await ex(`lumenUI.do('setSetting', 'theme', 'light')`); await wait(600)
  await pg(`document.querySelector('#support [data-tipdone]').click(); 1`)
  ok(await until(() => pg(`document.querySelector('#support').dataset.state === 'ready'`), 2000), 'Done brings the tips back')

  // ---- cancel: quietly back, nothing counted
  process.env.LUMEN_FAKE_IAP = 'cancel'; const fa0 = store.finishedAll
  await click('medium')
  ok(await until(() => pg(`document.querySelector('#support').dataset.state === 'pending'`), 2000), 'cancel: pending first')
  ok(await until(() => pg(`document.querySelector('#support').dataset.state === 'ready' && /Cancelled\\. Nothing was charged\\./.test(document.querySelector('#support .tj-note').textContent)`), 4000), 'cancel: back to the tips with a quiet line, no error')
  ok(D.settings.get('tipCount') === 1 && store.finishedAll === fa0 + 1, 'cancel: nothing counted, and the cancelled transaction is finished')

  // ---- failed
  process.env.LUMEN_FAKE_IAP = 'fail'
  await click('large')
  ok(await until(() => pg(`document.querySelector('#support').dataset.state === 'failed'`), 4000), 'failed: the card says the tip did not go through')
  ok(await pg(`/The tip did not go through/.test(document.querySelector('#support').textContent) && /Nothing was charged/.test(document.querySelector('#support').textContent)`), 'failed: and that nothing was charged')
  ok(D.settings.get('tipCount') === 1 && store.finishedAll === fa0 + 2, 'failed: nothing counted, and the failed transaction is finished')
  for (const theme of ['light', 'dark']) {
    D.settings.set({ theme }); await ex(`lumenUI.do('setSetting', 'theme', ${JSON.stringify(theme)})`); await wait(800)
    const bad = await pg(MONO('#support')); ok(!bad.length, `${theme}: the failed state has no colour but the one accent` + (bad.length ? '\n   ' + bad.join('\n   ') : ''))
    await flow(wc, '#support .btn', `${theme}: Try again`)
  }
  D.settings.set({ theme: 'light' }); await ex(`lumenUI.do('setSetting', 'theme', 'light')`); await wait(600)
  await pg(`document.querySelector('#support [data-tipdone]').click(); 1`)
  ok(await until(() => pg(`document.querySelector('#support').dataset.state === 'ready'`), 2000), 'Try again brings the tips back')

  // ---- StoreKit hands back old transactions: each is finished, a purchase counts once, a restore counts nothing
  const before = store.finished.length
  const tx = (s, id) => ({ transactionIdentifier: id, transactionDate: new Date(Date.now() - 5000).toISOString(), originalTransactionIdentifier: '', errorCode: 0, errorMessage: '', payment: { productIdentifier: 'com.getlumen.info.lumen.tip.medium', quantity: 1 }, transactionState: s })
  store.emit('transactions-updated', {}, [tx('purchased', 'left-over-1')]); await wait(100)
  store.emit('transactions-updated', {}, [tx('purchased', 'left-over-1')]); await wait(100)
  store.emit('transactions-updated', {}, [tx('restored', 'restored-1')]); await wait(100)
  ok(D.settings.get('tipCount') === 2, 'a purchase left from last time counts once, even when StoreKit sends it twice; a restore counts nothing')
  ok(store.finished.length === before + 3, 'every one of them is finished')
  await pg(`document.querySelector('#support [data-tipdone]') && document.querySelector('#support [data-tipdone]').click(); 1`); await wait(400)

  // ---- not available
  process.env.LUMEN_FAKE_IAP = 'none'
  await pg(`(async () => { const s = await lumen.invoke('tipRetry'); return s.status })()`)
  ok(await until(() => pg(`document.querySelector('#support').dataset.state === 'unavailable'`), 3000), 'no products: the card changes on its own')
  ok(await pg(`/Tips are not available right now/.test(document.querySelector('#support').textContent) && !document.querySelector('#support .tipb')`), 'not available: it says Tips are not available right now, with no buttons')
  const bad2 = await pg(MONO('#support')); ok(!bad2.length, 'not available: no colour but the one accent')
  process.env.LUMEN_FAKE_IAP = 'ok'
  await pg(`document.querySelector('#support [data-tipretry]').click(); 1`)
  ok(await until(() => pg(`document.querySelector('#support').dataset.state === 'ready' && document.querySelectorAll('#support .tipb').length === 3`), 4000), 'Try again loads the tips once the store is back')
  // a fresh page: loading first, then ready
  Tips._state.status = 'loading'; Tips._state.products = []; process.env.LUMEN_FAKE_IAP_LOAD_MS = '2500'
  wc.loadURL('lumen://settings/about')
  const sawLoading = await until(() => pg(`!!document.querySelector('#support[data-state="loading"] .tj-ph')`), 2000)
  ok(sawLoading, 'loading: three quiet placeholders while the store answers')
  ok(await until(() => pg(`document.querySelector('#support').dataset.state === 'ready'`), 6000), 'then the tips'); delete process.env.LUMEN_FAKE_IAP_LOAD_MS

  // ---- What's new: the tip jar is listed here (the store build)
  const wn = await ex(`({ v: Intro.WHATS_NEW.version, t: Intro.WHATS_NEW.items.map(i => i.text).join(' ') })`)
  ok(wn.v === require('../package.json').version && /tip/i.test(wn.t) && /free/i.test(wn.t), "What's new in the store build lists the tip jar and the free-for-good Lumen AI")

  // ================================================================ free-for-good Lumen AI
  ok(D.settings.get('aiLegacyFree') === undefined, 'a new Lumen without a key is not marked')
  ok(!AI.ready(), 'no key yet')
  AI.setKey('sk-ant-test-0000')
  const since = D.settings.get('aiLegacyFreeSince')
  ok(D.settings.get('aiLegacyFree') === true && !isNaN(Date.parse(since)), 'saving a key sets aiLegacyFree, with the date')
  AI.setKey(''); await wait(50)
  ok(D.settings.get('aiLegacyFree') === true && D.settings.get('aiLegacyFreeSince') === since, 'removing the key keeps it, date and all')
  AI.setKey('sk-ant-test-0001')
  ok(D.settings.get('aiLegacyFreeSince') === since, 'a new key does not move the date')
  await wc.loadURL('lumen://settings/ai'); await wait(2500)
  ok(await pg(`!!document.querySelector('#aifree') && document.querySelector('#aifree').textContent.trim() === 'Lumen AI stays free for you, for good.'`), 'Settings, Lumen AI says it stays free for good')
  await pg(`lumen.invoke('aiSetKey', '')`); await wait(300)
  await wc.loadURL('lumen://settings/ai'); await wait(2500)
  ok(await pg(`!!document.querySelector('#aifree')`), 'and still says so after the key is removed in Settings')
  for (const theme of ['light', 'dark']) {
    D.settings.set({ theme }); await ex(`lumenUI.do('setSetting', 'theme', ${JSON.stringify(theme)})`); await wait(800)
    const b = await pg(MONO('#aifree')); ok(!b.length, `${theme}: the line has no colour but the one accent`)
  }
  D.settings.set({ theme: 'light' }); await ex(`lumenUI.do('setSetting', 'theme', 'light')`); await wait(400)
  // no page can set or clear it
  await pg(`lumen.invoke('setSetting', 'aiLegacyFree', false)`); await pg(`lumen.invoke('setSetting', 'aiLegacyFreeSince', '2030-01-01')`)
  ok(D.settings.get('aiLegacyFree') === true && D.settings.get('aiLegacyFreeSince') === since, 'a page cannot clear or change it (not a public setting)')
  ok(!('aiLegacyFree' in (await pg(`lumen.invoke('settings')`)).settings), 'and pages are not handed it with the settings')
  ok(!(await pg(`lumen.invoke('aiStatus')`)).ready && (await pg(`lumen.invoke('aiStatus')`)).legacyFree === true, 'aiStatus tells the page, read only')
  // using Lumen AI marks it too (the request itself goes nowhere: nothing listens on the test address)
  D.settings.set({ aiLegacyFree: undefined, aiLegacyFreeSince: undefined }); AI.setKey(''); D.settings.set({ aiLegacyFree: undefined, aiLegacyFreeSince: undefined })
  ok(D.settings.get('aiLegacyFree') === undefined, '(cleared by hand, to check the use path)')
  D.settings.set({ aiKey: D.enc('sk-ant-test-0002') })
  try { await AI.once({ system: 'x', messages: [{ role: 'user', content: 'hi' }], maxTokens: 10 }) } catch {}
  ok(D.settings.get('aiLegacyFree') === true, 'using Lumen AI sets it')
  // Sync carries it, and the earliest date wins
  const Sync = require('../src/sync.js')
  const snap = Sync._test.localSnapshot()
  ok(snap.aiLegacy && snap.aiLegacy.free === true && snap.aiLegacy.since === D.settings.get('aiLegacyFreeSince'), 'the sync file carries it')
  ok(!('aiLegacyFree' in snap.settings), 'outside the newest-wins settings merge')
  const mine = D.settings.get('aiLegacyFreeSince')
  Sync._test.mergeLegacy({ free: true, since: '2026-01-02T03:04:05.000Z' })
  ok(D.settings.get('aiLegacyFreeSince') === '2026-01-02T03:04:05.000Z', 'an earlier date from another Mac wins')
  Sync._test.mergeLegacy({ free: true, since: '2027-01-01T00:00:00.000Z' })
  ok(D.settings.get('aiLegacyFreeSince') === '2026-01-02T03:04:05.000Z' && mine !== '', 'a later one does not')
  Sync._test.mergeLegacy({ free: false }); Sync._test.mergeLegacy(null)
  ok(D.settings.get('aiLegacyFree') === true, 'nothing from the sync file clears it')
  D.settings.set({ aiLegacyFree: undefined, aiLegacyFreeSince: undefined })
  Sync._test.mergeLegacy({ free: true, since: '2026-05-06T00:00:00.000Z' })
  ok(D.settings.get('aiLegacyFree') === true && D.settings.get('aiLegacyFreeSince') === '2026-05-06T00:00:00.000Z', 'a Mac that never had Lumen AI picks it up from the sync file')
  // a full sync round through a folder: the other Mac's file brings it in
  {
    const dir = '/tmp/lumen-tips476-sync'; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir)
    const r1 = await Sync.enable('passphrase-476', dir)
    ok(r1.ok, 'sync writes the file')
    D.settings.set({ aiLegacyFree: undefined, aiLegacyFreeSince: undefined })
    const r2 = await Sync.syncNow()
    ok(r2.ok && D.settings.get('aiLegacyFree') === true && D.settings.get('aiLegacyFreeSince') === '2026-05-06T00:00:00.000Z', 'a sync round brings it back from the file')
    Sync.disable()
  }

  // ================================================================ the two child runs
  child('nomas')
  {
    const ud = '/tmp/lumen-tips476-boot'; fs.rmSync(ud, { recursive: true, force: true }); fs.mkdirSync(ud, { recursive: true })
    fs.writeFileSync(path.join(ud, 'settings.json'), JSON.stringify({ introSeen: true, whatsNewSeen: '4.7.6', aiKey: 'p:' + Buffer.from('sk-ant-old-user').toString('base64') }))
    child('boot')
  }
  done()
})
