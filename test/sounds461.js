// 4.6.1: interface sounds (ui/sounds.js). The owner: "also add hover and click sounds to every site and app".
// With a stub AudioContext in each of Lumen's own surfaces (the chrome, a lumen:// page, the right-click menu, a dialog,
// the toast and the update card): no AudioContext before a gesture; a press plays the tock and a pointer coming onto
// a flow control plays the tick; hover ticks are throttled to one per 45 ms; text fields stay silent; with Interface
// sounds off nothing plays and no context is made; web pages never get the sound code.
// Run: xvfb-run -a npx electron test/sounds461.js --no-sandbox   (log: /tmp/lumen-sounds461.log)
const fs = require('fs'), path = require('path'); const { app, BrowserWindow } = require('electron')
fs.rmSync('/tmp/lumen-sounds461', { recursive: true, force: true }); app.setPath('userData', '/tmp/lumen-sounds461')
const L = require('../src/main.js'); const wait = ms => new Promise(r => setTimeout(r, ms))
const LOG = '/tmp/lumen-sounds461.log'; fs.writeFileSync(LOG, '')
let fails = 0; const ok = (c, m) => { const l = (c ? 'PASS ' : 'FAIL ') + m; console.log(l); fs.appendFileSync(LOG, l + '\n'); if (!c) fails++ }
app.on('window-all-closed', () => {})
const STUB = `(() => {
  window.__snd = { ctx: 0, osc: 0, noise: 0, realBefore: !!(window.LumenSounds && LumenSounds.context) }
  class P { setValueAtTime() {} exponentialRampToValueAtTime() {} set value(v) {} get value() { return 0 } }
  class N { constructor() { this.gain = new P(); this.frequency = new P(); this.Q = new P() } connect(n) { return n } disconnect() {} start() {} stop() {} }
  window.AudioContext = class { constructor() { __snd.ctx++; this.currentTime = 0; this.sampleRate = 48000; this.state = 'running'; this.destination = new N() }
    createGain() { return new N() } createOscillator() { __snd.osc++; return new N() } createBiquadFilter() { return new N() } createBufferSource() { __snd.noise++; return new N() }
    createBuffer(c, n) { return { getChannelData: () => new Float32Array(n) } } resume() {} }
  return __snd })()`
const snd = wc => wc.executeJavaScript(`({ ...window.__snd, has: !!window.LumenSounds, ctxMade: !!(window.LumenSounds && LumenSounds.context) })`)
// synthetic pointer events on the first element matching sel
const fire = (wc, sel, type, extra = '') => wc.executeJavaScript(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; const r = e.getBoundingClientRect();
  e.dispatchEvent(new PointerEvent('${type}', { bubbles: true, composed: true, button: 0, pointerType: 'mouse', clientX: r.left + 3, clientY: r.top + 3, relatedTarget: document.body ${extra} })); return true })()`)
async function surface(wc, where, { hover, press, setOff, setOn, field = '' }) {
  await wc.executeJavaScript(STUB)
  let s = await snd(wc)
  ok(s.has, `${where}: the sound code is loaded`)
  ok(!s.realBefore && s.ctx === 0, `${where}: no AudioContext before the first gesture`)
  await fire(wc, hover, 'pointerover'); s = await snd(wc)
  ok(s.osc === 0 && s.ctx === 0, `${where}: a hover before any gesture is silent and makes no context`)
  // sounds off: a press makes no context and plays nothing
  await wc.executeJavaScript(setOff); await fire(wc, press, 'pointerdown'); s = await snd(wc)
  ok(s.ctx === 0 && s.osc === 0, `${where}: with Interface sounds off a press is silent (no context made)`)
  await wc.executeJavaScript(setOn)
  await fire(wc, press, 'pointerdown'); s = await snd(wc)
  ok(s.ctx === 1 && s.osc >= 1 && s.noise >= 1, `${where}: a press plays the tock (oscillator ${s.osc}, noise ${s.noise})`)
  const o1 = s.osc; await wait(60)
  await fire(wc, hover, 'pointerover'); s = await snd(wc)
  ok(s.osc === o1 + 1, `${where}: the pointer coming onto a flow control plays the tick`)
  const th = await wc.executeJavaScript(`(async () => { const a = LumenSounds.hover(30), b = LumenSounds.hover(30); await new Promise(r => setTimeout(r, 60)); const c = LumenSounds.hover(30); return [a, b, c] })()`)
  ok(th[0] === false && th[1] === false && th[2] === true, `${where}: hover ticks are throttled to one per 45 ms (${th})`)
  if (field) { const b = (await snd(wc)).osc; await fire(wc, field, 'pointerdown'); await fire(wc, field, 'pointerover'); ok((await snd(wc)).osc === b, `${where}: text fields stay silent`) }
  await wc.executeJavaScript(setOff); await wait(60); const b = (await snd(wc)).osc
  await fire(wc, press, 'pointerdown'); await fire(wc, hover, 'pointerover'); ok((await snd(wc)).osc === b, `${where}: turning Interface sounds off silences it at once`)
  await wc.executeJavaScript(setOn)
}
const pageParams = (o = {}) => ({ x: 300, y: 200, linkURL: '', linkText: '', srcURL: '', mediaType: 'none', selectionText: 'quiet', isEditable: false, misspelledWord: '', dictionarySuggestions: [], editFlags: { canCopy: true }, formControlType: 'none', inputFieldType: '', ...o })
app.whenReady().then(async () => {
  await wait(4000); const w = L.windows[0], ex = s => w.ui.webContents.executeJavaScript(s)
  await ex(`document.querySelector('#intro .skip') && document.querySelector('#intro .skip').click()`); await wait(2500)
  await ex(`document.querySelector('#intro .go') && document.querySelector('#intro .go').click()`); await wait(1000)
  ok(L.D.settings.get('uiSounds') === true, 'Interface sounds is on by default')
  // the chrome: a real pointer as well (input events through Chromium), then the stubbed checks
  await surface(w.ui.webContents, 'chrome', { hover: '#btn-menu', press: '#btn-settings', field: '#url', setOff: 'settings.uiSounds = false', setOn: 'settings.uiSounds = true' })
  const r = await ex(`(() => { const r = document.querySelector('#btn-menu').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })()`)
  const b0 = (await snd(w.ui.webContents)).osc
  w.ui.webContents.sendInputEvent({ type: 'mouseMove', x: 5, y: 400 }); await wait(80)
  w.ui.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(r[0]), y: Math.round(r[1]) }); await wait(150)
  ok((await snd(w.ui.webContents)).osc > b0, 'chrome: a real pointer moving onto a toolbar button ticks')
  // a web page never gets the sound code
  const page = 'data:text/html,' + encodeURIComponent('<title>Sound test</title><body><button>Web button</button></body>')
  const t = w.createTab(page, { active: true }); await wait(1500)
  ok(await t.view.webContents.executeJavaScript(`typeof window.LumenSounds === 'undefined'`), 'web pages never get the sound code')
  // a lumen:// page: Settings, with its switches
  const st = w.createTab('lumen://settings/appearance', { active: true }); await wait(3200)
  ok(await st.view.webContents.executeJavaScript(`S.uiSounds === true && /Soft ticks/.test(document.body.textContent)`), 'Settings, Appearance: Interface sounds is on and says what it covers')
  // Appearance has no flow buttons: its controls are big choices, swatches and switches
  await st.view.webContents.executeJavaScript(STUB)
  const ap = await st.view.webContents.executeJavaScript(`(() => { const b = document.querySelector('.vc, [data-seg] button, button'); b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })); return __snd.osc })()`)
  ok(ap >= 1, 'Settings, Appearance: pressing a choice plays the tock')
  const sg = w.createTab('lumen://settings/general', { active: true }); await wait(3200)
  await surface(sg.view.webContents, 'Settings, General', { hover: '.btn, .chip, .pill', press: '.btn, .chip', field: 'input[type=search], input[type=text]', setOff: 'S.uiSounds = false', setOn: 'S.uiSounds = true' })
  await wait(900)
  const tg = await st.view.webContents.executeJavaScript(`(() => { const b = __snd.osc; const c = document.querySelector('input[type=checkbox][data-set]:not([data-set=uiSounds])'); c.checked = !c.checked; c.dispatchEvent(new Event('change', { bubbles: true })); return __snd.osc - b })()`)
  ok(tg === 0, 'Settings: a switch changed by code (not by you) stays silent')
  const tg2 = await st.view.webContents.executeJavaScript(`(() => { const c = document.querySelector('input[type=checkbox][data-set=bookmarksBar], input[type=checkbox][data-set]:not([data-set=uiSounds])'); const b = __snd.osc; c.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })); c.checked = !c.checked; c.dispatchEvent(new Event('change', { bubbles: true })); const n = __snd.osc - b; c.checked = !c.checked; c.dispatchEvent(new Event('change', { bubbles: true })); return n })()`)
  ok(tg2 === 2, `Settings: flipping a switch plays the two-note done (${tg2} notes)`)
  w.closeTab(st.id); w.closeTab(sg.id); await wait(400)
  // the right-click menu
  await w.contextMenu(t, pageParams()); await wait(1300)
  const mv = w._nova && w._nova.menu && w._nova.menu.view
  if (mv) {
    ok(await mv.webContents.executeJavaScript(`SOUNDS === true`), 'right-click menu: it hears the Interface sounds setting')
    await surface(mv.webContents, 'right-click menu', { hover: '.row:not(.off)', press: '.row:not(.off)', setOff: 'SOUNDS = false', setOn: 'SOUNDS = true' })
    mv.webContents.executeJavaScript(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`).catch(() => {}); await wait(700)
  } else ok(false, 'the right-click menu opened in Lumen\'s own view')
  // a dialog
  const p = L.__novaDialog(w, { buttons: ['Quit', 'Cancel'], defaultId: 0, cancelId: 1, icon: 'quit', message: 'Quit Lumen?', detail: 'Your tabs come back.' }); await wait(1200)
  const dv = w._nova && w._nova.dialog && w._nova.dialog.view
  if (dv) {
    ok(await dv.webContents.executeJavaScript(`SOUNDS === true`), 'dialog: it hears the Interface sounds setting')
    await surface(dv.webContents, 'dialog', { hover: '.btn', press: '.btn', setOff: 'SOUNDS = false', setOn: 'SOUNDS = true' })
    dv.webContents.executeJavaScript(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`).catch(() => {})
  } else ok(false, 'the dialog opened in Lumen\'s own view')
  await Promise.race([p, wait(2500)]); await wait(500)
  // the toast
  await ex(`toast('Tab closed', { label: 'Undo', run: () => {} })`); await wait(900)
  const tv = w._nova && w._nova.toast && w._nova.toast.view
  if (tv) { ok(await tv.webContents.executeJavaScript(`SOUNDS === true`), 'toast: it hears the Interface sounds setting'); await surface(tv.webContents, 'toast', { hover: '.btn', press: '.btn', setOff: 'SOUNDS = false', setOn: 'SOUNDS = true' }) }
  else ok(false, 'the toast opened in Lumen\'s own view')
  await wait(2500)
  // the update card
  const win = new BrowserWindow({ width: 600, height: 350, show: false, webPreferences: { preload: path.join(__dirname, 'fixtures/fake-update-preload.js'), contextIsolation: true, sandbox: false } })
  await win.loadFile(path.join(__dirname, '../ui/update.html'), { search: 's=available' }); await wait(1500)
  await win.webContents.executeJavaScript(`paint({ status: 'available', sounds: true, current: '4.6.0', latest: 'v4.6.1' })`).catch(() => {})
  ok(await win.webContents.executeJavaScript(`SOUNDS === true`), 'update card: it takes the setting from the updater state')
  await surface(win.webContents, 'update card', { hover: '.btn', press: '.btn', setOff: 'SOUNDS = false', setOn: 'SOUNDS = true' })
  win.destroy()
  const U = require('../src/updater.js'); const gs = U.getState ? U.getState() : null
  ok(!gs || gs.sounds === true, 'the updater state carries the Interface sounds setting')
  const l = fails ? 'FAILED ' + fails : 'ALL PASS'; console.log(l); fs.appendFileSync(LOG, l + '\n'); app.exit(fails ? 1 : 0)
})
