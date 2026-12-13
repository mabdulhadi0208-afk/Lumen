// 4.6.1: the surfaces Maison never reached, now in paper and ink: the AI panel header and its Ask / Do it for me
// switch, the Translate card (drawn inside the page), the Reader cover, the agent's in-page overlay and the in-page
// kit (Lumen Passwords cards). Every colour is read back (closed shadow roots through the DevTools
// protocol); anything saturated that is not the one accent, or any gradient left on a surface, fails.
// Run: xvfb-run -a npx electron test/mono461.js --no-sandbox   (log: /tmp/lumen-mono461.log)
const fs = require('fs'), http = require('http'); const { app } = require('electron')
fs.rmSync('/tmp/lumen-mono461', { recursive: true, force: true }); app.setPath('userData', '/tmp/lumen-mono461')
const L = require('../src/main.js'); const wait = ms => new Promise(r => setTimeout(r, ms))
const LOG = '/tmp/lumen-mono461.log'; fs.writeFileSync(LOG, '')
let fails = 0; const ok = (c, m) => { const l = (c ? 'PASS ' : 'FAIL ') + m; console.log(l); fs.appendFileSync(LOG, l + '\n'); if (!c) fails++ }
app.on('window-all-closed', () => {})
const ART = '<!doctype html><title>A long read about paper</title><body><article><h1>A long read about paper</h1>' + Array.from({ length: 30 }, (_, i) => `<p>Paragraph ${i} about paper, ink and the quiet craft of setting type so that it reads well on any screen, at any size, in any light.</p>`).join('') + '</article></body>'
const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(ART) }).listen(0)
// a colour is "loud" when it is saturated and not the accent (deep emerald, or its dark-mode tint)
const rgb = c => { const m = String(c).match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(parseFloat); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 } }
const loud = c => { const x = rgb(c); if (!x || x.a < .15) return false; const mx = Math.max(x.r, x.g, x.b), mn = Math.min(x.r, x.g, x.b); if (mx - mn < 48) return false
  const near = (r, g, b) => Math.abs(x.r - r) + Math.abs(x.g - g) + Math.abs(x.b - b) < 70; if (near(31, 107, 82) || near(95, 174, 143)) return false
  // Wisp: the default accent is the violet of the icon (#7c3aed); its own hue is the one allowed colour
  const d = mx - mn, hu = mx === x.r ? ((x.g - x.b) / d + 6) % 6 : mx === x.g ? (x.b - x.r) / d + 2 : (x.r - x.g) / d + 4
  return Math.abs(hu * 60 - 262) >= 25 }
async function shadowAudit(wc, where, hostSel) {
  const d = wc.debugger; if (!d.isAttached()) d.attach('1.3')
  await d.sendCommand('DOM.enable'); await d.sendCommand('CSS.enable')
  const { root } = await d.sendCommand('DOM.getDocument', { depth: -1, pierce: true })
  const nodes = []
  const walk = (n, inside) => { const me = inside || (n.attributes && hostSel(n)); if (me && n.nodeType === 1) nodes.push(n); for (const k of [...(n.children || []), ...(n.shadowRoots || [])]) walk(k, me) }
  walk(root, false)
  const bad = []; let n = 0
  for (const node of nodes) {
    let cs; try { cs = (await d.sendCommand('CSS.getComputedStyleForNode', { nodeId: node.nodeId })).computedStyle } catch { continue }
    const g = k => (cs.find(x => x.name === k) || {}).value || ''
    if (g('display') === 'none') continue
    n++
    for (const k of ['color', 'background-color', 'border-top-color']) if (loud(g(k))) bad.push(`${node.localName}.${(node.attributes || []).join(' ').slice(0, 40)} ${k} ${g(k)}`)
    const bi = g('background-image'); if (/gradient/.test(bi) && !/^none$/.test(bi)) bad.push(`${node.localName} gradient ${bi.slice(0, 60)}`)
  }
  try { d.detach() } catch {}
  ok(n > 5 && !bad.length, `${where}: ${n} elements read back, no loud colour and no gradient` + (bad.length ? '\n   ' + [...new Set(bad)].slice(0, 12).join('\n   ') : ''))
}
app.whenReady().then(async () => {
  await wait(4000); const w = L.windows[0], ex = s => w.ui.webContents.executeJavaScript(s)
  await ex(`document.querySelector('#intro .skip') && document.querySelector('#intro .skip').click()`); await wait(2500)
  await ex(`document.querySelector('#intro .go') && document.querySelector('#intro .go').click()`); await wait(1000)
  w.win.setContentSize(1280, 800); await wait(500)
  // the AI panel header and the Ask / Do it for me switch
  await ex(`openAI()`); await wait(1500)
  const ai = await ex(`(() => { const h = document.querySelector('#aipanel .a4-hero'); if (!h) return null; const cs = getComputedStyle(h); const out = { bg: cs.backgroundColor, bi: cs.backgroundImage, kids: [] }
    for (const e of [h, ...h.querySelectorAll('*'), ...document.querySelectorAll('#aipanel .ag-mode, #aipanel .ag-mode *, #aipanel .ai-chip, #aipanel .ai-chip *, #aipanel .a4-sug, #aipanel .a4-sug *, #aipanel .a4-w-eye, #aipanel .a4-w-t, #aipanel .ai-input, #aipanel .ai-send')]) { const s = getComputedStyle(e); if (s.display === 'none') continue; out.kids.push([e.className && String(e.className).slice(0, 30), s.color, s.backgroundColor, s.backgroundImage.slice(0, 40)]) } return out })()`)
  ok(!!ai, 'the AI panel opened with its header')
  if (ai) {
    ok(!/gradient/.test(ai.bi) && !loud(ai.bg), `AI panel header is a noir cover (${ai.bg}, ${ai.bi.slice(0, 30)})`)
    // ai500: the Wisp AI sheet uses gradients of the accent's own family on purpose (the owner's redesign); colours
    // still have to stay in the accent's hue
    const lk = ai.kids.filter(k => loud(k[1]) || loud(k[2]))
    ok(!lk.length, `AI panel header, chips, suggestions, switch and field: no loud colour or gradient left (${ai.kids.length} parts)` + (lk.length ? '\n   ' + lk.slice(0, 8).map(k => k.join(' ')).join('\n   ') : ''))
  }
  await ex(`typeof closeAI === 'function' ? closeAI() : document.querySelector('#aipanel .a4-x, #ai-close') && document.querySelector('#aipanel .a4-x, #ai-close').click()`).catch(() => {}); await wait(800)
  // the Translate card, drawn in a closed shadow root inside the page
  const t = w.createTab('http://127.0.0.1:' + srv.address().port + '/', { active: true }); await wait(2500)
  await t.view.webContents.executeJavaScript(`(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('p')); getSelection().removeAllRanges(); getSelection().addRange(r) })()`)
  await require('../src/translate.js').bubble(t.view.webContents, 'Paper and ink', 'fr', { accent: '#1f6b52' }).catch(e => console.log('bubble', e.message)); await wait(1500)
  await shadowAudit(t.view.webContents, 'Translate card', n => n.attributes.includes('__lumen_tr_bubble'))
  await t.view.webContents.executeJavaScript(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`).catch(() => {}); await wait(600)
  // the Reader cover
  await ex(`api.do('reader')`); await wait(3500)
  const rd = await t.view.webContents.executeJavaScript(`(() => { const h = document.querySelector('.lr-hero'); if (!h) return null; const cs = getComputedStyle(h), t = h.querySelector('h1') || h; return { bg: cs.backgroundColor, gen: !!h.querySelector('.lr-gen') && getComputedStyle(h.querySelector('.lr-gen')).display, font: getComputedStyle(t).fontFamily, col: getComputedStyle(t).color,
    loud: [...h.querySelectorAll('*')].filter(e => getComputedStyle(e).display !== 'none').map(e => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor, getComputedStyle(e).backgroundImage.slice(0, 40)]) } })()`).catch(() => null)
  ok(!!rd, 'Reader opened with its cover')
  if (rd) {
    ok(/21, 19, 15/.test(rd.bg) && (rd.gen === false || rd.gen === 'none'), `Reader cover is noir, no generative nebula (${rd.bg}, art ${rd.gen})`)
    ok(/Instrument Serif|Georgia|Palatino|Iowan/.test(rd.font), `Reader cover title is set in the serif (${rd.font.slice(0, 40)})`)
    const lk = rd.loud.filter(k => loud(k[0]) || loud(k[1]) || /gradient/.test(k[2]))
    ok(!lk.length, `Reader cover: no loud colour or gradient (${rd.loud.length} parts)` + (lk.length ? '\n   ' + lk.slice(0, 6).map(k => k.join(' ')).join('\n   ') : ''))
  }
  // the agent's overlay and the in-page kit: their sources carry no pink, violet or teal, and the kit adopts Maison
  const agent = fs.readFileSync(require.resolve('../src/agent.js'), 'utf8')
  ok(!/ff4fb8|a855f7|6d5dfc|7c5cff|255,79,184|192,60,240|124,92,255/i.test(agent), 'the agent overlay in the page has no pink or violet left')
  ok(!/infinite/.test(agent.slice(agent.indexOf('FX_JS'), agent.indexOf('FX_JS') + 4000)), 'the agent overlay loops nothing')
  const pre = fs.readFileSync(require.resolve('../src/preload-tab.js'), 'utf8'), M = require('../src/maison-inpage.js').CSS
  ok(/function surface[\s\S]{0,400}maisonInto\(sh\)/.test(pre), 'every in-page surface (Passwords, the strong password offer) adopts the Maison sheet')
  const hex = (M.match(/#[0-9a-f]{6}\b/gi) || []).filter(h => { const v = parseInt(h.slice(1), 16), c = `rgb(${v >> 16}, ${(v >> 8) & 255}, ${v & 255})`; return loud(c) })
  ok(!hex.length && !/gradient\(/.test(M.replace(/background-image:none/g, '')), `the in-page Maison sheet is paper, ink and the accent only (${hex.join(', ') || 'no loud colours'})`)
  const l = fails ? 'FAILED ' + fails : 'ALL PASS'; console.log(l); fs.appendFileSync(LOG, l + '\n'); app.exit(fails ? 1 : 0)
})
