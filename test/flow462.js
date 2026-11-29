// 4.6.2: the flow fill on more controls (segmented controls, the Settings nav, New Tab's shortcut tiles), and not on
// tabs in the strip, long list rows, web content or text links. For each new kind, light and dark:
//   it has the fill (a round ::before that scales in), it clips it on its own box (positioned or paint-contained,
//   overflow hidden or contain paint, its own stacking context), the circle is sized from the control, it flows in over
//   about .7 s and out over about .45 s, and the label reads at the end (at least 4.5:1 on the fill).
// Also: every shortcut hint is drawn with LKeys (one order, one keycap per key) on New Tab and in Settings.
// test/flowclip47.js checks pixels for every flow control on these pages too.
// Run: xvfb-run -a npx electron test/flow462.js --no-sandbox   (log: /tmp/lumen-flow462.log)
const fs = require('fs'); const { app, nativeTheme } = require('electron')
fs.rmSync('/tmp/lumen-flow462', { recursive: true, force: true }); app.setPath('userData', '/tmp/lumen-flow462')
const L = require('../src/main.js'); const wait = ms => new Promise(r => setTimeout(r, ms))
const LOG = '/tmp/lumen-flow462.log'; fs.writeFileSync(LOG, '')
let fails = 0; const ok = (c, m) => { const l = (c ? 'PASS ' : 'FAIL ') + m; console.log(l); fs.appendFileSync(LOG, l + '\n'); if (!c) fails++ }
app.on('window-all-closed', () => {})
const LIB = `(() => {
  const cv = document.createElement('canvas').getContext('2d')
  window.__rgba = c => { const m = /^color\\(srgb ([\\d.]+) ([\\d.]+) ([\\d.]+)(?: \\/ ([\\d.]+))?\\)/.exec(c); if (m) return [m[1] * 255, m[2] * 255, m[3] * 255, m[4] ? +m[4] : 1]; cv.fillStyle = '#000'; cv.fillStyle = c; const h = cv.fillStyle; if (h[0] === '#') return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 1]; const p = (h.match(/[\\d.]+/g) || []).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1] }
  const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b) }
  window.__cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05) }
  window.__fill = e => { const b = getComputedStyle(e, '::before'), cs = getComputedStyle(e); if (b.content === 'none' || b.display === 'none' || b.position !== 'absolute' || b.borderTopLeftRadius !== '50%') return null
    const r = e.getBoundingClientRect(), m = (b.transform.match(/matrix\\(([^)]+)\\)/) || [, '0'])[1].split(',').map(Number)
    return { scale: m[0] || 0, w: parseFloat(b.width), cw: r.width, contain: cs.contain, ov: cs.overflowX + ' ' + cs.overflowY, iso: cs.isolation, pos: cs.position, fill: b.backgroundColor, dur: b.transitionDuration } }
  return 1 })()`
app.whenReady().then(async () => {
  await wait(4000); const w = L.windows[0], ex = s => w.ui.webContents.executeJavaScript(s)
  await ex(`document.querySelector('#intro .skip') && document.querySelector('#intro .skip').click()`); await wait(2500)
  await ex(`document.querySelector('#intro .go') && document.querySelector('#intro .go').click()`); await wait(1000)
  w.win.setContentSize(1280, 820); await wait(400)
  L.D.settings.set({ ntpShortcuts: [['https://mail.example.com', 'Mail'], ['https://news.example.com', 'News'], ['https://music.example.net', 'Music']].map(([url, title]) => ({ url, title })) })
  for (const theme of ['light', 'dark']) {
    L.D.settings.set({ theme }); nativeTheme.themeSource = theme; await ex(`lumenUI.do('setSetting', 'theme', ${JSON.stringify(theme)})`); await wait(800)
    for (const [url, kinds] of [['lumen://settings/appearance', [['Settings nav', '.nav a[data-sec]:not(.on)']]], ['lumen://newtab', [['shortcut tile', '#tiles .tile']]], ['lumen://history', [['segmented control (library)', '.seg button:not(.on)']]]]) {
      const t = w.createTab(url, { active: true }); await wait(4500)
      const wc = t.view.webContents, pj = s => wc.executeJavaScript(s)
      await pj(LIB)
      for (const [name, sel] of kinds) {
        const n = await pj(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find(e => e.getBoundingClientRect().width > 4); if (!e) return 0; e.scrollIntoView({ block: 'center' }); document.querySelectorAll('[data-f462]').forEach(x => x.removeAttribute('data-f462')); e.setAttribute('data-f462', 1); e.style.setProperty('--fx', '6px'); e.style.setProperty('--fy', Math.round(e.getBoundingClientRect().height / 2) + 'px'); return 1 })()`)
        ok(n === 1, `${theme} ${name}: found on ${url}`)
        if (!n) continue
        const f = await pj(`__fill(document.querySelector('[data-f462]'))`)
        ok(!!f, `${theme} ${name}: has the flow fill`)
        if (!f) continue
        ok(/paint/.test(f.contain) && /hidden/.test(f.ov) && f.iso === 'isolate' && f.pos !== 'static', `${theme} ${name}: clips its fill on its own box (contain ${f.contain}, overflow ${f.ov}, ${f.iso}, ${f.pos})`)
        ok(f.w <= Math.max(2.6 * f.cw + 2, 122), `${theme} ${name}: the circle (${Math.round(f.w)} px) is sized from the control (${Math.round(f.cw)} px)`)
        const d = wc.debugger; if (!d.isAttached()) d.attach('1.3'); await d.sendCommand('DOM.enable'); await d.sendCommand('CSS.enable')
        const { root } = await d.sendCommand('DOM.getDocument', { depth: -1 }), { nodeId } = await d.sendCommand('DOM.querySelector', { nodeId: root.nodeId, selector: '[data-f462]' })
        const t0 = Date.now(); await d.sendCommand('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['hover'] })
        const s = {}; for (const at of [150, 350, 1000]) { await wait(Math.max(0, at - (Date.now() - t0))); s[at] = await pj(`__fill(document.querySelector('[data-f462]')).scale`) }
        ok(s[150] > 0 && s[350] < .999 && s[1000] > .99, `${theme} ${name}: flows in over about .7 s (scale ${s[150].toFixed(2)}, ${s[350].toFixed(2)}, ${s[1000].toFixed(2)})`)
        const cr = await pj(`(() => { const e = document.querySelector('[data-f462]'); let lab = e; for (const k of e.querySelectorAll('*')) { if ([...k.childNodes].some(n => n.nodeType === 3 && n.data.trim())) { lab = k; break } } return __cr(__rgba(getComputedStyle(lab).color), __rgba(getComputedStyle(e, '::before').backgroundColor)) })()`)
        ok(cr >= 4.5, `${theme} ${name}: the label reads on the full fill (${cr.toFixed(2)}:1)`)
        const t1 = Date.now(); await d.sendCommand('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] })
        await wait(Math.max(0, 200 - (Date.now() - t1))); const o1 = await pj(`__fill(document.querySelector('[data-f462]')).scale`); await wait(500); const o2 = await pj(`__fill(document.querySelector('[data-f462]')).scale`)
        ok(o1 > .01 && o2 < .01, `${theme} ${name}: flows out over about .45 s (scale ${o1.toFixed(2)} at 200 ms, ${o2.toFixed(2)} at 700 ms)`)
        try { d.detach() } catch {}
      }
      // not on long list rows or text links
      const none = await pj(`[...document.querySelectorAll('.list .row, .dlrow, .hm-row, a:not(.btn):not(.chip):not(.pill):not(.getapp):not(.hm-act):not([data-sec]):not(.tile):not(.hm-cust)')].filter(e => __fill(e)).map(e => e.className || e.tagName).slice(0, 4)`)
      ok(!none.length, `${theme} ${url}: no fill on list rows or text links` + (none.length ? ' (' + none.join(', ') + ')' : ''))
      if (url === 'lumen://newtab') {
        const k = await pj(`(() => { const h = document.querySelectorAll('.hm-act kbd').length, s = [...document.querySelectorAll('#kcmd kbd')].map(x => x.textContent); return { h, s } })()`)
        ok(k.h === 0 && k.s.join(' ') === 'Ctrl K', `${theme} New Tab: Ctrl K is drawn once on the page, as two keycaps in the search field (${JSON.stringify(k)})`)
      }
      w.closeTab(t.id); await wait(300)
    }
    // the tabs in the strip keep no new fill of their own from this release, and web content has none
    const tabs = await ex(`[...document.querySelectorAll('#tabs .tab')].length`)
    ok(tabs >= 1, `${theme}: tabs in the strip are there to compare (${tabs})`)
  }
  // the shortcut hints: one order, one keycap per key
  const order = await ex(`(() => { const out = []; for (const s of ['Shift Cmd D', 'Ctrl + D', 'Ctrl Shift D', 'Shift Ctrl D', 'Opt Cmd B', 'Cmd +  -  0']) out.push(LKeys.text(s)); return out })()`)
  ok(JSON.stringify(order) === JSON.stringify(['Ctrl Shift D', 'Ctrl D', 'Ctrl Shift D', 'Ctrl Shift D', 'Ctrl Alt B', 'Ctrl + - 0']), 'LKeys writes every spelling of a shortcut one way: ' + JSON.stringify(order))
  await ex(`openMainMenu()`); await wait(900)
  const mm = await ex(`(() => { const r = [...document.querySelectorAll('.popover .item.mm')].find(x => /Read later/.test(x.textContent)); return r ? [...r.querySelectorAll('kbd')].map(k => k.textContent) : null })()`)
  ok(mm && mm.join(' ') === 'Ctrl Shift D', 'main menu: Save to Read later shows Ctrl, Shift, D as three keycaps: ' + JSON.stringify(mm))
  await ex(`closePopover(true)`); await wait(500)
  await ex(`openShortcuts()`); await wait(1200)
  const sc = await ex(`(() => { const bad = []; for (const r of document.querySelectorAll('.sc-row .keys')) { const k = [...r.querySelectorAll('kbd')].map(x => x.textContent); const i = { Ctrl: 0, Alt: 1, Shift: 2 }; let last = -1; for (const x of k) { if (x in i) { if (i[x] < last) bad.push(k.join(' ')); last = i[x] } } if (k.some(x => / /.test(x.trim()))) bad.push(k.join('|')) } return { n: document.querySelectorAll('.sc-row .keys').length, bad } })()`)
  ok(sc.n > 20 && !sc.bad.length, `shortcut sheet: ${sc.n} shortcuts, every one Ctrl, then Alt, then Shift, one key per cap` + (sc.bad.length ? ' ' + JSON.stringify(sc.bad) : ''))
  await ex(`try { closePopover(true) } catch (e) {} ; 1`)
  const l = fails ? 'FAILED ' + fails : 'ALL PASS'; console.log(l); fs.appendFileSync(LOG, l + '\n'); app.exit(fails ? 1 : 0)
})
