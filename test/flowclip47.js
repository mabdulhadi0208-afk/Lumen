// 4.6.1: the flow fill stays inside its control. On a real Mac a control whose box was not positioned let its fill
// circle size and place itself from the window instead, and it spread over everything (seen in Koi). For every flow
// control Lumen draws (the chrome, the tab grid, the command bar, the main menu, New Tab and the pages, the right-click
// menu, the dialogs and the account list, the toast, the update card, the intro and What's new), light and dark:
//   1. the control clips its fill on its own box: positioned (or paint-contained), overflow hidden (or clip-path or
//      contain: paint), and its own stacking context, and the circle is sized from the control (no vw or vmin);
//   2. at full fill, a screenshot around the control with the fill against the same screenshot with only the fill
//      hidden differs (beyond 6 px of anti-aliasing) nowhere in the 10 px band around the control's rounded bounds as it is drawn while hovered (a fill that
//      escapes always paints there first; text further away can re-raster by a pixel and is not the fill);
//   3. the fill takes about .7 s to flow in (.45 s out), and the label stays readable the whole way (sampled mid-fill).
// Run: xvfb-run -a npx electron test/flowclip47.js --no-sandbox   (log: /tmp/lumen-flowclip47.log)
const fs = require('fs'), path = require('path'); const { app, BrowserWindow, nativeTheme } = require('electron')
fs.rmSync('/tmp/lumen-flowclip47', { recursive: true, force: true }); app.setPath('userData', '/tmp/lumen-flowclip47')
const L = require('../src/main.js'); const wait = ms => new Promise(r => setTimeout(r, ms))
const LOG = '/tmp/lumen-flowclip47.log'; fs.writeFileSync(LOG, '')
let fails = 0; const ok = (c, m) => { const l = (c ? 'PASS ' : 'FAIL ') + m; console.log(l); fs.appendFileSync(LOG, l + '\n'); if (!c) fails++ }
app.on('window-all-closed', () => {})
const SHOTS = process.env.FLOW_SHOTS || ''
// finds every flow control by its fill (an absolutely placed round ::before, square, that scales in), marks it, and
// reads what it needs to clip that fill
const FIND = `(() => {
  document.querySelectorAll('[data-fc]').forEach(x => x.removeAttribute('data-fc'))
  if (!document.getElementById('__fcs')) { const s = document.createElement('style'); s.id = '__fcs'; s.textContent = 'html:root body .__fc-still, html:root body .__fc-still *, html:root body .__fc-still::before, html:root body .__fc-still *::before { transition-duration: 0s !important; transition-delay: 0s !important; animation: none !important; } html:root body .__fc-nofill.__fc-nofill::before { opacity: 0 !important; visibility: hidden !important; }'; document.head.appendChild(s) }
  const out = []; let i = 0
  for (const e of document.querySelectorAll('body *')) {
    const b = getComputedStyle(e, '::before'); if (b.content === 'none' || b.display === 'none' || b.position !== 'absolute') continue
    if (b.borderTopLeftRadius !== '50%' || !/^1 \\/ 1$/.test(b.aspectRatio)) continue
    if (!/^matrix\\(/.test(b.transform)) continue
    const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility !== 'visible') continue
    const r = e.getBoundingClientRect(); if (r.width < 4 || r.height < 4 || r.right < 0 || r.bottom < 0 || r.left > innerWidth || r.top > innerHeight) continue
    let hid = false; for (let p = e; p; p = p.parentElement) { const s = getComputedStyle(p); if (+s.opacity < .05) { hid = true; break } } if (hid) continue
    e.setAttribute('data-fc', i)
    const contain = cs.contain || ''
    const positioned = cs.position !== 'static' || /paint|layout|strict|content/.test(contain)
    const clips = (/hidden|clip/.test(cs.overflowX) && /hidden|clip/.test(cs.overflowY)) || /paint|strict|content/.test(contain) || cs.clipPath !== 'none'
    const stack = cs.isolation === 'isolate' || /paint|layout|strict|content/.test(contain) || (cs.position !== 'static' && cs.zIndex !== 'auto') || +cs.opacity < 1 || cs.transform !== 'none' || cs.filter !== 'none'
    const bw = parseFloat(b.width), sheet = [...document.styleSheets].flatMap(s => { try { return [...s.cssRules] } catch { return [] } })
    const vw = /\\b\\d*\\.?\\d+(vw|vh|vmin|vmax)\\b/.test(b.width + ' ' + b.minWidth + ' ' + b.height)
    out.push({ i, name: (e.id ? '#' + e.id : e.tagName.toLowerCase()) + (typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\\s+/).filter(c => !c.startsWith('__fc')).join('.') : '') + ' "' + (e.textContent || e.getAttribute('aria-label') || e.title || '').trim().replace(/\\s+/g, ' ').slice(0, 22) + '"',
      x: r.left, y: r.top, w: r.width, h: r.height, rad: [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius].map(v => /%/.test(v) ? parseFloat(v) / 100 * Math.min(r.width, r.height) : parseFloat(v) || 0),
      positioned, clips, stack, bw, own: bw <= Math.max(2.6 * Math.max(e.offsetWidth, r.width) + 2, parseFloat(b.minWidth) + 2 || 0, 130), vw, fill: b.backgroundColor, pos: cs.position, contain })
    i++
  }
  return out })()`
const frame = `new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(1))))`
const diff = (a, b) => { const A = a.toBitmap(), B = b.toBitmap(); let n = 0; const s = a.getSize(); const m = []; for (let p = 0; p < A.length; p += 4) { const d = Math.max(Math.abs(A[p] - B[p]), Math.abs(A[p + 1] - B[p + 1]), Math.abs(A[p + 2] - B[p + 2])); m.push(d > 20) } return { m, w: s.width, h: s.height } }
// is the pixel centre (page coords) outside the rounded box, by more than tol px?
const outside = (px, py, c, tol = 1.6) => {
  const l = c.x - tol, t = c.y - tol, r = c.x + c.w + tol, b = c.y + c.h + tol
  if (px < l || px > r || py < t || py > b) return true
  const [tl, tr, br, bl] = c.rad.map(v => Math.min(v, c.w / 2, c.h / 2))
  const corner = (cx, cy, rad) => Math.hypot(px - cx, py - cy) > rad + tol
  if (px < c.x + tl && py < c.y + tl) return corner(c.x + tl, c.y + tl, tl)
  if (px > c.x + c.w - tr && py < c.y + tr) return corner(c.x + c.w - tr, c.y + tr, tr)
  if (px > c.x + c.w - br && py > c.y + c.h - br) return corner(c.x + c.w - br, c.y + c.h - br, br)
  if (px < c.x + bl && py > c.y + c.h - bl) return corner(c.x + bl, c.y + c.h - bl, bl)
  return false
}
let total = 0, timed = 0
async function hover(wc, d, root, i, on, cls) {
  if (cls) return wc.executeJavaScript(`(() => { const e = document.querySelector('[data-fc="${i}"]'); if (!e) return; document.querySelectorAll('.${cls}').forEach(x => { if (x !== e) x.classList.remove('${cls}') }); e.classList.toggle('${cls}', ${on}) })()`)
  const { nodeId } = await d.sendCommand('DOM.querySelector', { nodeId: root.nodeId, selector: `[data-fc="${i}"]` }); if (!nodeId) return
  await d.sendCommand('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: on ? ['hover'] : [] })
}
async function audit(wc, where, { cls = '', timing = 0, shot = '', pref = '*', shotPref = '', none = false } = {}) {
  if (process.env.FC_ONLY && !new RegExp(process.env.FC_ONLY).test(where)) return
  let list = await wc.executeJavaScript(FIND)
  // a surface still arriving on a busy machine: look again
  for (let k = 0; k < 3 && !list.length && !none; k++) { await wait(1000); list = await wc.executeJavaScript(FIND) }
  const d = wc.debugger; if (!d.isAttached()) d.attach('1.3')
  await d.sendCommand('DOM.enable'); await d.sendCommand('CSS.enable')
  const { root } = await d.sendCommand('DOM.getDocument', { depth: -1 })
  const vp = await wc.executeJavaScript(`[innerWidth, innerHeight]`)
  const structural = [], escapes = []
  for (const c of list) {
    if (!c.positioned || !c.clips || !c.stack || !c.own || c.vw) structural.push(`${c.name}: ${[!c.positioned && 'not positioned (' + c.pos + ')', !c.clips && 'does not clip', !c.stack && 'no stacking context', !c.own && 'circle ' + Math.round(c.bw) + 'px for a ' + Math.round(c.w) + 'px control', c.vw && 'sized from the viewport'].filter(Boolean).join(', ')}`)
    // the pixel check: full fill against the same hover with only the fill hidden, around the control
    const M = 40, rx = Math.max(0, Math.floor(c.x - M)), ry = Math.max(0, Math.floor(c.y - M)), rect = { x: rx, y: ry, width: Math.min(vp[0], Math.ceil(c.x + c.w + M)) - rx, height: Math.min(vp[1], Math.ceil(c.y + c.h + M)) - ry }
    if (rect.width < 2 || rect.height < 2) continue
    await wc.executeJavaScript(`document.querySelector('[data-fc="${c.i}"]').classList.add('__fc-still')`)
    await hover(wc, d, root, c.i, true, cls); await wc.executeJavaScript(frame); await wait(40)
    // the box as it is drawn while hovered (some controls lift or grow a little under the pointer)
    const hb = await wc.executeJavaScript(`(() => { const e = document.querySelector('[data-fc="${c.i}"]'), r = e.getBoundingClientRect(), cs = getComputedStyle(e); return { x: r.left, y: r.top, w: r.width, h: r.height, rad: [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius].map(v => /%/.test(v) ? parseFloat(v) / 100 * Math.min(r.width, r.height) : parseFloat(v) || 0) } })()`)
    Object.assign(c, hb)
    const a = await wc.capturePage(rect)
    await wc.executeJavaScript(`document.querySelector('[data-fc="${c.i}"]').classList.add('__fc-nofill')`); await wc.executeJavaScript(frame); await wait(40)
    const b = await wc.capturePage(rect)
    await wc.executeJavaScript(`document.querySelector('[data-fc="${c.i}"]').classList.remove('__fc-nofill')`); await wc.executeJavaScript(frame); await wait(40)
    // a third shot with the fill back: pixels that changed on their own meanwhile (a tooltip arriving, a caret) are not the fill
    const a2 = await wc.capturePage(rect)
    // the fill must show inside (so the check is looking at the right thing) and nowhere outside
    let inside = 0, out = 0, bx = [1e9, 1e9, -1e9, -1e9]
    if (!a.isEmpty() && !b.isEmpty()) {
      const { m, w, h } = diff(a, b), sx = w / rect.width, sy = h / rect.height, still = diff(a, a2).m
      for (let k = 0; k < m.length; k++) if (still[k]) m[k] = false
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) { const px = rect.x + (x + .5) / sx, py = rect.y + (y + .5) / sy; if (outside(px, py, c) && !outside(px, py, c, 10)) { out++; bx = [Math.min(bx[0], px - c.x), Math.min(bx[1], py - c.y), Math.max(bx[2], px - c.x), Math.max(bx[3], py - c.y)] } else inside++ }
    }
    if (out > 6) { escapes.push(`${c.name} (${Math.round(c.w)}x${Math.round(c.h)}): ${out} px of fill outside its box, from ${bx.map(Math.round).join(',')}`); if (process.env.FC_DEBUG) { const dd = path.join(process.env.FC_DEBUG, where.replace(/\W+/g, '-') + '-' + c.i); fs.mkdirSync(process.env.FC_DEBUG, { recursive: true }); fs.writeFileSync(dd + '-a.png', a.toPNG()); fs.writeFileSync(dd + '-b.png', b.toPNG()) } }
    await hover(wc, d, root, c.i, false, cls)
    await wc.executeJavaScript(`document.querySelector('[data-fc="${c.i}"]').classList.remove('__fc-still')`)
    total++
  }
  // timing and readability mid-fill, on the first few controls with a solid fill
  const tm = []
  if (timing) {
    let done = 0
    for (const c of list) {
      if (done >= timing) break
      if (!await wc.executeJavaScript(`document.querySelector('[data-fc="${c.i}"]').matches(${JSON.stringify(pref)})`)) continue
      const solid = await wc.executeJavaScript(`(() => { const m = String(${JSON.stringify(c.fill)}).match(/[\\d.]+/g) || []; return m.length < 4 || +m[3] > .5 })()`); if (!solid) continue
      await wc.executeJavaScript(`(() => { const e = document.querySelector('[data-fc="${c.i}"]'); e.style.setProperty('--fx', '${Math.round(c.w * .2)}px'); e.style.setProperty('--fy', '${Math.round(c.h / 2)}px') })()`)
      await wc.executeJavaScript(frame); await wait(80)
      const t0 = Date.now(); await hover(wc, d, root, c.i, true, cls)
      const samples = []
      for (const at of [100, 200, 300, 400, 500, 600, 750, 900]) {
        await wait(Math.max(0, at - (Date.now() - t0)))
        const s = await wc.executeJavaScript(`(() => {
          const e = document.querySelector('[data-fc="${c.i}"]'), cv = document.createElement('canvas').getContext('2d')
          const rgba = c => { cv.fillStyle = '#000'; cv.fillStyle = c; const h = cv.fillStyle; if (h[0] === '#') return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 1]; const p = (h.match(/[\\d.]+/g) || []).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1] }
          const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b) }
          const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05) }
          const over = (top, bot) => [0, 1, 2].map(k => top[k] * top[3] + bot[k] * (1 - top[3])).concat(1)
          let under = [255, 255, 255, 1]; const chain = []; for (let p = e; p; p = p.parentElement) chain.push(rgba(getComputedStyle(p).backgroundColor))
          for (const c of chain.reverse()) if (c[3] > 0) under = over(c, under)
          if (document.documentElement.classList.contains('dark') && chain.every(c => c[3] < .5)) under = [21, 20, 17, 1]
          const b = getComputedStyle(e, '::before'), mx = (b.transform.match(/matrix\\(([^)]+)\\)/) || [, '0'])[1].split(',').map(Number), scale = mx[0] || 0
          const r = e.getBoundingClientRect(), fx = parseFloat(getComputedStyle(e).getPropertyValue('--fx')) || 0, fy = parseFloat(getComputedStyle(e).getPropertyValue('--fy')) || 0
          const R = parseFloat(b.width) / 2 * scale
          // the label: the first child with text, or the control itself
          let lab = e; for (const k of e.querySelectorAll('*')) { if ([...k.childNodes].some(n => n.nodeType === 3 && n.data.trim()) && k.getBoundingClientRect().width) { lab = k; break } }
          const lr = lab.getBoundingClientRect(), lx = lr.left + lr.width / 2 - r.left, ly = lr.top + lr.height / 2 - r.top
          const covered = Math.hypot(lx - fx, ly - fy) < R
          const fill = rgba(b.backgroundColor), bg = covered ? over(fill, under) : under
          const lc = getComputedStyle(lab), col = rgba(lc.webkitTextFillColor && !/currentcolor/i.test(lc.webkitTextFillColor) ? lc.webkitTextFillColor : lc.color)
          return { scale: +scale.toFixed(3), covered, cr: +cr(over(col, bg), bg).toFixed(2), dur: b.transitionDuration }
        })()`)
        samples.push({ at, ...s })
      }
      await hover(wc, d, root, c.i, false, cls); await wait(700)
      const half = samples.find(s => s.at === 300), end = samples[samples.length - 1]
      const slow = half && half.scale < .999 && samples.find(s => s.at === 100).scale > 0 && end.scale > .99
      const worst = samples.reduce((m, s) => Math.min(m, s.cr), 99)
      tm.push({ name: c.name, slow, worst, samples })
      ok(slow, `${where}: ${c.name} flows in over about .7 s (scale ${samples.map(s => s.at + 'ms ' + s.scale).join(', ')})`)
      const late = samples.filter(s => s.at >= 200), dim = samples.filter(s => s.cr < 1.5).length
      ok(late.every(s => s.cr >= 3) && dim <= 1, `${where}: ${c.name} stays readable while it fills (from 200 ms on at least 3:1, at most one sample mid-flip; lowest ${worst}:1; ${samples.map(s => s.at + 'ms ' + s.cr + (s.covered ? '*' : '')).join(', ')})`)
      done++; timed++
    }
  }
  if (shot && SHOTS) {
    // a mid-hover picture of the first solid control: about a third of the way in
    let c = null; for (const x of list) if (x.w > 50 && await wc.executeJavaScript(`document.querySelector('[data-fc="${x.i}"]').matches(${JSON.stringify(shotPref || pref)})`)) { c = x; break }
    c = c || list[0]
    if (c) {
      await wc.executeJavaScript(`(() => { const e = document.querySelector('[data-fc="${c.i}"]'); e.style.setProperty('--fx', '${Math.round(c.w * .15)}px'); e.style.setProperty('--fy', '${Math.round(c.h * .8)}px') })()`); await wait(100)
      await hover(wc, d, root, c.i, true, cls); await wait(230)
      const M = 70, rect = { x: Math.max(0, Math.floor(c.x - M)), y: Math.max(0, Math.floor(c.y - M)), width: Math.ceil(c.w + 2 * M), height: Math.ceil(c.h + 2 * M) }
      const img = await wc.capturePage(rect); fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, shot + '.png'), img.resize({ width: rect.width * 3, quality: 'best' }).toPNG())
      await hover(wc, d, root, c.i, false, cls); await wait(600)
    }
  }
  try { d.detach() } catch {}
  if (none) ok(list.length === 0, `${where}: the rows have no fill of their own, the selection glides instead (test/glide461.js)`)
  else ok(list.length > 0, `${where}: ${list.length} flow controls found`)
  ok(!structural.length, `${where}: every flow control is positioned, clips its fill and has its own stacking context, and its circle is sized from its own box` + (structural.length ? '\n   ' + structural.join('\n   ') : ''))
  ok(!escapes.length, `${where}: at full fill no flow fill paints outside its control's rounded box` + (escapes.length ? '\n   ' + escapes.join('\n   ') : ''))
}
const pageParams = (o = {}) => ({ x: 300, y: 200, linkURL: 'https://example.com/', linkText: 'Example', srcURL: '', mediaType: 'none', selectionText: 'quiet art', isEditable: false, misspelledWord: '', dictionarySuggestions: [], editFlags: { canCopy: true }, formControlType: 'none', inputFieldType: '', ...o })
app.whenReady().then(async () => {
  await wait(4000); const w = L.windows[0], ex = s => w.ui.webContents.executeJavaScript(s)
  w.win.setContentSize(1280, 800); await wait(500)
  // the intro: the What's new cut and its finale (the film plays in the chrome's own page)
  await ex(`document.querySelector('#intro .skip') && document.querySelector('#intro .skip').click()`); await wait(2500)
  await ex(`document.querySelector('#intro .go') && document.querySelector('#intro .go').click()`); await wait(1200)
  await ex(`playIntro({ whatsNew: '4.6.1' })`); await wait(9000)
  await audit(w.ui.webContents, `intro, What's new`, { shotPref: '#intro *', shot: 'intro-whats-new' })
  for (let k = 0; k < 40; k++) { const v = await ex(`(() => { const g = document.querySelector('#intro .go'); return !!g && getComputedStyle(g).visibility === 'visible' && g.getBoundingClientRect().width > 0 })()`); if (v) break; await wait(500) }
  await wait(2500)
  await audit(w.ui.webContents, `intro, finale`, { timing: 1, pref: '#intro *', shotPref: '#intro .go', shot: 'intro-finale' })
  await ex(`document.querySelector('#intro .go') && document.querySelector('#intro .go').click()`); await wait(2500)
  const page = 'data:text/html,' + encodeURIComponent('<title>Flow test</title><body style="background:#fff">Flow <a href="https://example.com/">a link</a></body>')
  for (const theme of ['light', 'dark']) {
    L.D.settings.set({ theme }); await ex(`lumenUI.do('setSetting', 'theme', ${JSON.stringify(theme)})`); nativeTheme.themeSource = theme; await wait(900)
    const t = w.createTab(page, { active: true }); w.createTab(page, { active: false }); await wait(1500)
    await audit(w.ui.webContents, `${theme} chrome`, { timing: theme === 'light' ? 2 : 0, pref: '.ib, .tab, .newtab', shotPref: '.tab', shot: theme === 'light' ? 'chrome-' + theme : '' })
    await ex(`openCmd('newtab')`); await wait(900); await audit(w.ui.webContents, `${theme} command bar`, { timing: theme === 'light' ? 1 : 0, pref: '.res, .qa', shotPref: '.res', shot: theme === 'dark' ? 'cmdbar-dark' : '' }); await ex(`closeCmd(true)`); await wait(600)
    await ex(`openMainMenu()`); await wait(900); await audit(w.ui.webContents, `${theme} main menu`); await ex(`closePopover(true)`); await wait(600)
    await ex(`openTabGrid()`); await wait(1200); await audit(w.ui.webContents, `${theme} tab grid`); await ex(`closeTabGrid()`); await wait(600)
    // the right-click menu (rows fill on .on, which the pointer gives them)
    await w.contextMenu(t, pageParams()); await wait(1300)
    const mv = w._nova && w._nova.menu && w._nova.menu.view
    if (mv) await audit(mv.webContents, `${theme} right-click menu`, { cls: 'on', none: true }); else ok(false, `${theme}: the right-click menu opened in Lumen's own view`)
    try { mv && mv.webContents.executeJavaScript(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`) } catch {} await wait(700)
    for (const [nm, opts] of [['dialog', { buttons: ['Quit', 'Cancel'], defaultId: 0, cancelId: 1, icon: 'quit', message: 'Quit Lumen with 4 tabs open?', detail: 'Your tabs come back.' }],
      ['account list', { buttons: ['alice@example.com', 'bob@example.com', 'Cancel'], defaultId: 0, cancelId: 2, list: true, icon: 'key', title: 'Passkey', message: 'Sign in with a passkey', detail: 'Choose an account.' }]]) {
      const p = L.__novaDialog(w, opts); await wait(1200)
      const dv = w._nova && w._nova.dialog && w._nova.dialog.view
      if (dv) await audit(dv.webContents, `${theme} ${nm}`, { timing: nm === 'dialog' ? 1 : 0, shot: nm === 'dialog' && theme === 'light' ? 'dialog-light' : '' }); else ok(false, `${theme} ${nm}: the dialog opened in Lumen's own view`)
      if (dv) dv.webContents.executeJavaScript(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`).catch(() => {})
      await Promise.race([p, wait(2500)]); await wait(500)
    }
    await ex(`toast('Tab closed', { label: 'Undo', run: () => {} })`); await wait(900)
    const tv = w._nova && w._nova.toast && w._nova.toast.view
    if (tv && tv.getVisible && tv.getVisible()) await audit(tv.webContents, `${theme} toast`); else await audit(w.ui.webContents, `${theme} toast`)
    await wait(3000)
    for (const [url, nm] of [['lumen://newtab', 'New Tab'], ['lumen://settings/general', 'Settings'], ['lumen://history', 'History'], ['lumen://downloads', 'Downloads']]) {
      const pt = w.createTab(url, { active: true }); await wait(3200)
      await audit(pt.view.webContents, `${theme} ${nm}`, { timing: nm === 'Settings' && theme === 'light' ? 2 : 0, pref: '.btn', shotPref: '.btn', shot: nm === 'Settings' ? 'settings-' + theme : '' })
      w.closeTab(pt.id); await wait(300)
    }
    w.closeTab(t.id); await wait(400)
    for (const st of ['available', 'ready', 'error']) {
      const win = new BrowserWindow({ width: 600, height: 350, show: true, transparent: true, frame: false, webPreferences: { preload: path.join(__dirname, 'fixtures/fake-update-preload.js'), contextIsolation: true, sandbox: false } })
      await win.loadFile(path.join(__dirname, '../ui/update.html'), { search: 's=' + st }); win.moveTop(); win.focus(); await wait(1800)
      await audit(win.webContents, `${theme} update card (${st})`, { timing: st === 'available' && theme === 'light' ? 1 : 0, shot: st === 'available' ? 'update-' + theme : '' })
      win.destroy()
    }
  }
  ok(total > 150, `${total} flow controls checked in all, ${timed} timed mid-fill`)
  const l = fails ? 'FAILED ' + fails : 'ALL PASS'; console.log(l); fs.appendFileSync(LOG, l + '\n'); app.exit(fails ? 1 : 0)
})
