// 4.6.1: the inline completion in the command bar and the address bar is a ghost. The owner typed "getl" and the bar
// showed "getlumen.info" all in full ink: "make prediction text a grey outline look, it looks like it's already there".
// Light and dark, in Cmd K and in the address bar (the same bar, location mode): after typing a prefix with a
// completion, the input holds only what was typed (full ink), the rest is drawn in about 40% ink with a dashed
// underline, lined up right after the typed text; Tab (and Right arrow) take it, Backspace drops it and keeps what
// you typed, Enter opens it.
// Run: xvfb-run -a npx electron test/ghost461.js --no-sandbox   (log: /tmp/lumen-ghost461.log)
const fs = require('fs'), path = require('path'); const { app, nativeTheme } = require('electron')
fs.rmSync('/tmp/lumen-ghost461', { recursive: true, force: true }); app.setPath('userData', '/tmp/lumen-ghost461')
const L = require('../src/main.js'); const wait = ms => new Promise(r => setTimeout(r, ms))
const LOG = '/tmp/lumen-ghost461.log'; fs.writeFileSync(LOG, '')
let fails = 0; const ok = (c, m) => { const l = (c ? 'PASS ' : 'FAIL ') + m; console.log(l); fs.appendFileSync(LOG, l + '\n'); if (!c) fails++ }
app.on('window-all-closed', () => {})
const SHOTS = process.env.FLOW_SHOTS || ''
app.whenReady().then(async () => {
  await wait(4000); const w = L.windows[0], wc = w.ui.webContents, ex = s => wc.executeJavaScript(s)
  await ex(`document.querySelector('#intro .skip') && document.querySelector('#intro .skip').click()`); await wait(2500)
  await ex(`document.querySelector('#intro .go') && document.querySelector('#intro .go').click()`); await wait(1000)
  w.win.setContentSize(1280, 800); await wait(500)
  // a visited site to complete to (the chrome's own copy of history)
  await ex(`(() => { const e = lowEnt({ url: 'https://getlumen.info/', title: 'Lumen', visits: 40, t: Date.now() }); HM.list = [e, ...(HM.list || [])]; HM.byUrl.set(e.url, e); HM.last = null; BM.list = BM.list || []; return 1 })()`)
  const type = async s => { for (const ch of s) { wc.sendInputEvent({ type: 'keyDown', keyCode: ch }); wc.sendInputEvent({ type: 'char', keyCode: ch }); wc.sendInputEvent({ type: 'keyUp', keyCode: ch }); await wait(60) } await wait(250) }
  const key = async k => { wc.sendInputEvent({ type: 'keyDown', keyCode: k }); wc.sendInputEvent({ type: 'keyUp', keyCode: k }); await wait(250) }
  const read = () => ex(`(() => {
    const cv = document.createElement('canvas').getContext('2d')
    const rgba = c => { const m = String(c).match(/^color\\(srgb ([\\d.e-]+) ([\\d.e-]+) ([\\d.e-]+)(?: \\/ ([\\d.]+))?\\)/); if (m) return [m[1] * 255, m[2] * 255, m[3] * 255, m[4] === undefined ? 1 : +m[4]]
      const n = String(c).match(/rgba?\\(([^)]+)\\)/); if (n) { const p = n[1].split(/[ ,/]+/).filter(Boolean).map(parseFloat); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1] } return [0, 0, 0, 1] }
    const g = document.getElementById('cmd-ghost'), gc = g && g.querySelector('.gc'), gt = g && g.querySelector('.gt'), inp = document.getElementById('cmd-input')
    const ic = getComputedStyle(inp), cc = gc ? getComputedStyle(gc) : null
    const ir = inp.getBoundingClientRect(), gr = gc ? gc.getBoundingClientRect() : null
    // where the typed text ends in the input (measured in its own font)
    cv.font = ic.font; const tw = cv.measureText(inp.value).width
    return { value: inp.value, ghost: gc ? gc.textContent : '', on: !!g && g.classList.contains('on') && getComputedStyle(g).display !== 'none',
      typed: rgba(ic.webkitTextFillColor && !/currentcolor/i.test(ic.webkitTextFillColor) ? ic.webkitTextFillColor : ic.color), ink: rgba(getComputedStyle(document.body).getPropertyValue('--m-fg').trim() || ic.color),
      ghostCol: cc ? rgba(cc.color) : null, deco: cc ? cc.textDecorationStyle + ' ' + cc.textDecorationLine : '', sameFont: cc ? cc.fontFamily === ic.fontFamily && cc.fontSize === ic.fontSize : false,
      startX: gr ? gr.left : 0, expectX: ir.left + parseFloat(ic.paddingLeft) + parseFloat(ic.borderLeftWidth) + tw - inp.scrollLeft, midY: gr ? gr.top + gr.height / 2 : 0, inMidY: ir.top + ir.height / 2,
      first: results[0] && results[0].title }
  })()`)
  for (const theme of ['light', 'dark']) {
    L.D.settings.set({ theme }); await ex(`lumenUI.do('setSetting', 'theme', ${JSON.stringify(theme)})`); nativeTheme.themeSource = theme; await wait(900)
    for (const mode of ['newtab', 'location']) {
      const where = `${theme} ${mode === 'newtab' ? 'Cmd K' : 'address bar'}`
      await ex(`openCmd('${mode}', '')`); await wait(700); w.ui.webContents.focus(); await ex(`cmdInput.focus()`)
      await type('getl')
      let r = await read()
      ok(r.value === 'getl', `${where}: the input holds only what you typed ("${r.value}")`)
      ok(r.on && r.ghost === 'umen.info', `${where}: the rest of the prediction shows as a ghost ("${r.ghost}")`)
      ok(r.typed[3] > .95, `${where}: what you typed is full ink (alpha ${r.typed[3]})`)
      ok(r.ghostCol && r.ghostCol[3] >= .3 && r.ghostCol[3] <= .5, `${where}: the ghost is about 40% ink (${r.ghostCol && r.ghostCol.map(v => +(+v).toFixed(2)).join(',')})`)
      ok(/dashed/.test(r.deco) && /underline/.test(r.deco), `${where}: the ghost has a dashed underline (${r.deco})`)
      ok(r.sameFont, `${where}: the ghost is set in the input's own font`)
      ok(Math.abs(r.startX - r.expectX) <= 2 && Math.abs(r.midY - r.inMidY) <= 3, `${where}: the ghost starts right after the typed text (${r.startX.toFixed(1)} vs ${r.expectX.toFixed(1)}) on the same line`)
      ok(r.first === 'getlumen.info', `${where}: the completion is the first result, so Enter opens it`)
      if (SHOTS && mode === 'newtab') { const b = await ex(`(() => { const r = document.getElementById('cmdbar').getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(Math.min(r.height, 360)) } })()`); fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `cmdk-getl-${theme}.png`), (await wc.capturePage(b)).toPNG()) }
      await key('Tab'); r = await read()
      ok(r.value === 'getlumen.info' && !r.on, `${where}: Tab takes the completion ("${r.value}")`)
      await ex(`cmdInput.value = ''; refresh('')`); await wait(200); await type('getl')
      await key('Right'); r = await read()
      ok(r.value === 'getlumen.info' && !r.on, `${where}: Right arrow takes it too`)
      await ex(`cmdInput.value = ''; refresh('')`); await wait(200); await type('getl')
      await key('Backspace'); r = await read()
      ok(r.value === 'getl' && !r.on && r.first !== 'getlumen.info', `${where}: Backspace drops the suggestion and keeps what you typed ("${r.value}")`)
      await key('Backspace'); r = await read()
      ok(r.value === 'get', `${where}: the next Backspace deletes a letter as usual ("${r.value}")`)
      await ex(`closeCmd(true)`); await wait(400)
    }
  }
  const l = fails ? 'FAILED ' + fails : 'ALL PASS'; console.log(l); fs.appendFileSync(LOG, l + '\n'); app.exit(fails ? 1 : 0)
})
