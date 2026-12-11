// 4.6.11: camera, microphone and the rest of the site permissions work the way Chrome's do. Google Meet said
// "Permission needed" because every check read as denied before anyone was asked (the check looked up "media" while
// the request saved "media-audio+video"), so Meet never asked and Lumen's prompt never appeared.
// On a local page with fake devices (--use-fake-device-for-media-stream, never the fake-UI flag, which skips Lumen):
// before any choice the page sees prompt (not denied); getUserMedia brings up Lumen's prompt and Allow gives a live
// stream with device labels; a remembered Allow reads granted, a Block reads denied, Ask in Settings puts it back;
// the in-use dot; notifications only after you said yes; the screen picker; the macOS-blocked card (stubbed status).
// Run: xvfb-run -a npx electron test/perms4611.js --no-sandbox   (log: /tmp/lumen-perms4611.log, SHOTS=dir for pictures)
const fs = require('fs'), http = require('http')
const { app, BrowserWindow } = require('electron')
app.commandLine.appendSwitch('use-fake-device-for-media-stream')
fs.rmSync('/tmp/lumen-perms4611', { recursive: true, force: true }); app.setPath('userData', '/tmp/lumen-perms4611')
const LOG = '/tmp/lumen-perms4611.log'; fs.writeFileSync(LOG, '')
const SHOTS = process.env.SHOTS || '/tmp/lumen-shots/perms4611'; fs.mkdirSync(SHOTS, { recursive: true })
let fails = 0; const ok = (c, m) => { const l = (c ? 'PASS ' : 'FAIL ') + m; console.log(l); fs.appendFileSync(LOG, l + '\n'); if (!c) fails++ }
const wait = ms => new Promise(r => setTimeout(r, ms))
const guard = setTimeout(() => { console.log('TIMEOUT'); fs.appendFileSync(LOG, 'FAIL timeout\n'); app.exit(1) }, 240000)
// an old saved choice in the 4.6.10 format, to check it is split into one key per device
fs.mkdirSync('/tmp/lumen-perms4611', { recursive: true })
const site = http.createServer((q, r) => {
  r.writeHead(200, { 'content-type': 'text/html' })
  r.end(`<title>Meeting room</title><body style="margin:0;font:16px system-ui;background:#f6f3ed;color:#0d0c0a;min-height:100vh;display:grid;place-items:center"><div><h1 style="font-weight:500">Weekly design review</h1><p>Ready to join?</p></div></body>`)
}).listen(0, '127.0.0.1')
const D = require('../src/data')
D.permissions.set({ 'http://old.example': { 'media-audio+video': 'allow' } })
const L = require('../src/main.js')
app.quit = () => {}

let painter = null
async function shot(w, name) {
  try {
    const parts = []
    for (const v of w.win.contentView.children) {
      if (v.getVisible && !v.getVisible()) continue
      const b = v.getBounds(); if (b.width < 2) continue
      const img = await Promise.race([v.webContents.capturePage(), wait(1500).then(() => null)]); if (!img || img.isEmpty()) continue
      parts.push({ src: img.toDataURL(), ...b })
    }
    const [W, H] = w.win.getContentSize()
    if (!painter) { painter = new BrowserWindow({ show: false, width: 200, height: 200 }); await painter.loadURL('data:text/html,<body></body>') }
    const url = await painter.webContents.executeJavaScript(`(async () => {
      const c = document.createElement('canvas'); c.width = ${W}; c.height = ${H}; const x = c.getContext('2d')
      x.fillStyle = '#000'; x.fillRect(0, 0, ${W}, ${H})
      for (const p of ${JSON.stringify(parts)}) { const im = new Image(); im.src = p.src; await im.decode(); x.drawImage(im, p.x, p.y, p.width, p.height) }
      return c.toDataURL('image/png') })()`)
    fs.writeFileSync(`${SHOTS}/${name}.png`, Buffer.from(url.split(',')[1], 'base64'))
  } catch (e) { console.log('shot failed ' + name + ': ' + e.message) }
}

app.whenReady().then(() => main().catch(e => { ok(false, 'crash ' + (e && e.stack || e)); app.exit(1) }))
async function main() {
  await wait(3500)
  const w = L.windows[0], ex = s => w.ui.webContents.executeJavaScript(s)
  const errors = []; w.ui.webContents.on('console-message', (e, level, msg) => { if (level >= 3) errors.push(msg) })
  await ex(`document.querySelector('#intro .skip') && document.querySelector('#intro .skip').click()`); await wait(2500)
  await ex(`document.querySelector('#intro .no') && document.querySelector('#intro .no').click()`); await wait(800)
  const until = async (f, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = await f(); if (v) return v; await wait(150) } return f() }
  const P = L.__perms

  // ---------------------------------------------------------------- old keys are split on load
  const old = D.permissions.get()['http://old.example'] || {}
  ok(old['media-video'] === 'allow' && old['media-audio'] === 'allow' && !old['media-audio+video'], 'a 4.6.10 "media-audio+video" choice becomes Camera and Microphone: ' + JSON.stringify(old))

  const ORIGIN = `http://localhost:${site.address().port}`
  const t = w.createTab(ORIGIN + '/', { active: true })
  await until(() => t.view && t.view.webContents.getURL().startsWith(ORIGIN) && !t.view.webContents.isLoading(), 10000); await wait(600)
  const px = s => t.view.webContents.executeJavaScript(s, true)
  const q = name => px(`navigator.permissions.query({ name: '${name}' }).then(s => s.state)`)

  // ---------------------------------------------------------------- before any choice: prompt, never denied
  const cam0 = await q('camera'), mic0 = await q('microphone')
  ok(cam0 !== 'denied' && mic0 !== 'denied', `before any choice camera and microphone are not denied (camera ${cam0}, microphone ${mic0})`)
  ok(P.check('media', ORIGIN, { mediaType: 'video' }) === true, 'the check handler lets the site go ahead and ask for the camera')
  ok(P.check('notifications', ORIGIN, {}) === false, 'but a notification is never allowed before you said yes (Electron shows them on the check alone)')
  ok(await px(`Notification.permission`) === 'default', 'Notification.permission reads "default", as in Chrome: ' + await px(`Notification.permission`))
  ok(await q('notifications') === 'prompt', 'permissions.query notifications reads "prompt"')
  ok(await q('geolocation') !== 'denied', 'location is not denied before any choice: ' + await q('geolocation'))

  // ---------------------------------------------------------------- getUserMedia: Lumen's prompt, then a live stream
  await px(`window.__g = navigator.mediaDevices.getUserMedia({ video: true, audio: true }).then(s => { window.__s = s; return 'live:' + s.getTracks().map(t => t.kind + '=' + t.readyState).join(',') }, e => 'error:' + e.name); 1`)
  const pr = await until(() => ex(`(() => { const p = document.querySelector('#prompts .prompt[data-kind="permission"]:not([data-gone])'); return p ? p.textContent.replace(/\\s+/g, ' ').trim() : '' })()`), 6000)
  ok(/camera and microphone/i.test(pr), 'getUserMedia brings up Lumen\'s prompt: ' + pr)
  await wait(700); await shot(w, 'perms-prompt')
  await ex(`document.querySelector('#prompts .prompt[data-kind="permission"]:not([data-gone]) [data-a="allow"]').click()`)
  const g = await until(() => px(`Promise.race([window.__g, new Promise(r => setTimeout(() => r(''), 300))])`), 6000)
  ok(/^live:/.test(g) && /video=live/.test(g) && /audio=live/.test(g), 'Allow gives a live camera and microphone stream: ' + g)
  const saved = D.permissions.get()[ORIGIN] || {}
  ok(saved['media-video'] === 'allow' && saved['media-audio'] === 'allow', 'Remember saves Camera and Microphone one by one: ' + JSON.stringify(saved))
  ok(await q('camera') === 'granted' && await q('microphone') === 'granted', 'a remembered Allow reads granted')
  const labels = await px(`navigator.mediaDevices.enumerateDevices().then(l => l.filter(d => d.kind !== 'audiooutput').map(d => d.label))`)
  ok(labels.length > 0 && labels.every(Boolean), 'the device labels are there after allowing: ' + labels.join(', '))

  // ---------------------------------------------------------------- the in-use dot
  const dot = await until(() => ex(`(() => { const d = document.getElementById('capdot'); return d && d.classList.contains('show') && d.offsetWidth > 0 ? d.dataset.k + '|' + d.getAttribute('aria-label') : '' })()`), 4000)
  ok(/^camera\|.*camera.*microphone/.test(dot), 'the address bar shows the emerald in-use dot while the camera runs: ' + dot)
  await wait(900); await shot(w, 'perms-indicator')
  const col = await ex(`getComputedStyle(document.querySelector('#capdot .cd')).backgroundColor`)
  ok(/31, 107, 82|124, 200, 168/.test(col), 'the dot is emerald: ' + col)
  await ex(`document.getElementById('capdot').click()`); await wait(900)
  ok(await ex(`!!document.querySelector('.popover .si-head') && /Camera/.test(document.querySelector('.popover').textContent)`), 'clicking it opens the site permissions, listing the camera')
  await ex(`window.closePopover ? closePopover(true) : document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`); await wait(500)
  await px(`window.__s.getTracks().forEach(t => t.stop()); 1`)
  ok(await until(() => ex(`!document.getElementById('capdot').classList.contains('show')`), 3000), 'the dot goes away when the tracks stop')

  // ---------------------------------------------------------------- Block reads denied; getUserMedia fails without a prompt
  P.set(ORIGIN, 'media-video', 'deny')
  ok(await q('camera') === 'denied', 'a Block reads denied')
  ok(P.check('media', ORIGIN, { mediaType: 'video' }) === false && P.check('media', ORIGIN, { mediaType: 'audio' }) === true, 'the check follows each device on its own')
  const blocked = await px(`navigator.mediaDevices.getUserMedia({ video: true }).then(() => 'live', e => e.name)`)
  ok(blocked === 'NotAllowedError' && !(await ex(`!!document.querySelector('#prompts .prompt[data-kind="permission"]:not([data-gone])')`)), 'a blocked camera fails at once, without a prompt: ' + blocked)

  // ---------------------------------------------------------------- Settings: Allow, Ask, Block per site; Ask resets
  const st = w.createTab('lumen://settings/privacy', { active: true })
  await until(() => st.view && !st.view.webContents.isLoading(), 8000); await wait(1500)
  const sx = s => st.view.webContents.executeJavaScript(s)
  const segs = await sx(`[...document.querySelectorAll('[data-origin]')].filter(g => g.dataset.origin === ${JSON.stringify(ORIGIN)}).map(g => g.dataset.perm + ':' + [...g.querySelectorAll('button')].map(b => b.textContent + (b.classList.contains('on') ? '*' : '')).join('/'))`)
  ok(segs.some(x => /^media-video:Allow\/Ask\/Block\*$/.test(x)) && segs.some(x => /^media-audio:Allow\*\/Ask\/Block$/.test(x)), 'Settings lists the site\'s Camera and Microphone with Allow, Ask and Block: ' + segs.join(' '))
  await sx(`document.querySelector('[data-origin=${JSON.stringify(JSON.stringify(ORIGIN)).slice(1, -1)}] button') && 1`)
  await sx(`(() => { const g = [...document.querySelectorAll('[data-origin]')].find(g => g.dataset.origin === ${JSON.stringify(ORIGIN)} && g.dataset.perm === 'media-video'); g.scrollIntoView({ block: 'center' }); return 1 })()`); await wait(400)
  await shot(w, 'perms-settings')
  await sx(`[...document.querySelectorAll('[data-origin]')].find(g => g.dataset.origin === ${JSON.stringify(ORIGIN)} && g.dataset.perm === 'media-video').querySelector('[data-v="ask"]').click()`)
  await wait(900)
  ok(!('media-video' in (D.permissions.get()[ORIGIN] || {})), 'Ask in Settings removes the saved camera choice')
  ok(await sx(`![...document.querySelectorAll('[data-origin]')].some(g => g.dataset.origin === ${JSON.stringify(ORIGIN)} && g.dataset.perm === 'media-video')`), 'and the row goes away')
  w.activate(t.id); await wait(300)
  ok(await q('camera') !== 'denied' && P.stateOf(ORIGIN, 'media-video') === 'ask', 'the camera is back to the ask state: ' + await q('camera'))
  // the site popover's Reset puts the whole site back
  P.set(ORIGIN, 'geolocation', 'deny'); P.reset(ORIGIN)
  ok(!D.permissions.get()[ORIGIN] && await q('microphone') !== 'denied', 'Reset permissions clears the whole site')
  // the settings channel takes only real values
  await sx(`lumen.invoke('setPermission', ${JSON.stringify(ORIGIN)}, 'notifications', 'sure')`)
  ok(!D.permissions.get()[ORIGIN], 'a made-up value from a page is ignored')

  // ---------------------------------------------------------------- notifications
  w.activate(t.id); await wait(400)
  await px(`window.__n = Notification.requestPermission(); 1`)
  const np = await until(() => ex(`(() => { const p = document.querySelector('#prompts .prompt[data-kind="permission"]:not([data-gone])'); return p ? p.textContent : '' })()`), 6000)
  ok(/notifications/i.test(np), 'Notification.requestPermission brings up Lumen\'s prompt')
  await ex(`(() => { const p = document.querySelector('#prompts .prompt[data-kind="permission"]:not([data-gone])'); p.querySelector('input').checked = false; p.querySelector('[data-a="block"]').click() })()`)
  ok(await px(`window.__n`) === 'denied' && await px(`Notification.permission`) === 'denied', 'Block (not remembered) answers denied, and the page sees denied while Lumen runs')
  ok(!(D.permissions.get()[ORIGIN] || {}).notifications, 'a choice without Remember is not saved')
  P.reset(ORIGIN); await wait(400)
  ok(await px(`Notification.permission`) === 'default', 'after a reset the page sees "default" again')
  await px(`window.__n = Notification.requestPermission(); 1`)
  await until(() => ex(`!!document.querySelector('#prompts .prompt[data-kind="permission"]:not([data-gone])')`), 6000)
  await ex(`document.querySelector('#prompts .prompt[data-kind="permission"]:not([data-gone]) [data-a="allow"]').click()`)
  ok(await px(`window.__n`) === 'granted' && await px(`Notification.permission`) === 'granted' && P.check('notifications', ORIGIN, {}), 'Allow answers granted and Notification.permission reads granted')
  D.settings.set('blockNotifications', true)
  ok(await px(`new Promise(r => setTimeout(r, 900)).then(() => Notification.permission)`) === 'denied' && !P.check('notifications', ORIGIN, {}), 'Block notification requests in Settings wins over a saved Allow')
  D.settings.set('blockNotifications', false)
  P.reset(ORIGIN)

  // ---------------------------------------------------------------- screen sharing: Lumen's picker, not a silent share
  await px(`window.__d = navigator.mediaDevices.getDisplayMedia({ video: true }).then(s => { window.__ds = s; return 'live:' + s.getVideoTracks().length }, e => 'error:' + e.name); 1`)
  const pick = await until(() => ex(`(() => { const p = document.querySelector('#prompts .prompt[data-kind="chooser"]:not([data-gone])'); return p ? p.querySelectorAll('.pch').length : 0 })()`), 10000)
  ok(pick > 0, 'getDisplayMedia shows Lumen\'s picker of screens and windows: ' + pick + ' choices')
  ok(await ex(`document.querySelector('#prompts .prompt[data-kind="chooser"]:not([data-gone]) [data-a="allow"]').disabled`), 'Share waits until you pick something')
  ok(await px(`Promise.race([window.__d, new Promise(r => setTimeout(() => r('waiting'), 600))])`) === 'waiting', 'nothing is shared before you choose')
  await wait(400); await shot(w, 'perms-screen-picker')
  await ex(`document.querySelector('#prompts .prompt[data-kind="chooser"]:not([data-gone]) .pch').click()`); await wait(200)
  await ex(`document.querySelector('#prompts .prompt[data-kind="chooser"]:not([data-gone]) [data-a="allow"]').click()`)
  const ds = await until(() => px(`Promise.race([window.__d, new Promise(r => setTimeout(() => r(''), 300))])`), 8000)
  ok(ds === 'live:1', 'Share gives the page the chosen screen: ' + ds)
  ok(await until(() => ex(`document.getElementById('capdot').dataset.k === 'screen'`), 3000), 'the dot says the screen is being shared')
  await px(`window.__ds.getTracks().forEach(t => t.stop()); 1`); await wait(300)
  await px(`window.__d = navigator.mediaDevices.getDisplayMedia({ video: true }).then(() => 'live', e => 'error:' + e.name); 1`)
  await until(() => ex(`!!document.querySelector('#prompts .prompt[data-kind="chooser"]:not([data-gone])')`), 8000)
  await ex(`document.querySelector('#prompts .prompt[data-kind="chooser"]:not([data-gone]) [data-a="block"]').click()`)
  const cancelled = await until(() => px(`Promise.race([window.__d, new Promise(r => setTimeout(() => r(''), 300))])`), 5000)
  ok(/^error:/.test(cancelled), 'Cancel shares nothing: ' + cancelled)

  // ---------------------------------------------------------------- macOS blocks Lumen: a clear card, not silence
  const opened = []
  L.__setMacMedia({ isMac: true, status: dev => dev === 'camera' ? 'denied' : 'granted', ask: async () => true, open: u => opened.push(u) })
  P.set(ORIGIN, 'media-video', 'allow')
  await px(`window.__m = navigator.mediaDevices.getUserMedia({ video: true }).then(() => 'live', e => e.name); 1`)
  const nv = () => L.__nova.state(w)
  await until(() => nv().dialogOpen && nv().dialogView, 6000); await wait(900)
  const card = nv().dialogView ? await nv().dialogView.webContents.executeJavaScript(`document.body.innerText`) : ''
  ok(/macOS is blocking Lumen's camera/.test(card) && /Open System Settings/.test(card), 'macOS-denied camera shows the card: ' + card.replace(/\s+/g, ' ').slice(0, 120))
  await shot(w, 'perms-macos-blocked')
  await nv().dialogView.webContents.executeJavaScript(`document.querySelector('.btn[data-i="0"]').click()`)
  await wait(600)
  ok(opened[0] === 'x-apple.systempreferences:com.apple.preference.security?Privacy_Camera', 'Open System Settings opens the Camera pane: ' + opened[0])
  ok(await px(`window.__m`) === 'NotAllowedError', 'and the page is told no, instead of hanging')
  L.__macBlockedReset()
  L.__setMacMedia({ status: dev => dev === 'microphone' ? 'restricted' : 'granted' })
  P.set(ORIGIN, 'media-audio', 'allow')
  await px(`window.__m = navigator.mediaDevices.getUserMedia({ audio: true }).then(() => 'live', e => e.name); 1`)
  await until(() => nv().dialogOpen && nv().dialogView, 6000); await wait(700)
  const card2 = nv().dialogView ? await nv().dialogView.webContents.executeJavaScript(`document.body.innerText`) : ''
  ok(/blocking Lumen's microphone/.test(card2), 'a restricted microphone says so too')
  await nv().dialogView.webContents.executeJavaScript(`document.querySelector('.btn[data-i="0"]').click()`); await wait(500)
  ok(opened[1] === 'x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone', 'and opens the Microphone pane')
  L.__macBlockedReset()
  L.__setMacMedia({ status: dev => dev === 'screen' ? 'denied' : 'granted' })
  await px(`window.__d = navigator.mediaDevices.getDisplayMedia({ video: true }).then(() => 'live', e => 'error:' + e.name); 1`)
  await until(() => nv().dialogOpen && nv().dialogView, 6000); await wait(700)
  const card3 = nv().dialogView ? await nv().dialogView.webContents.executeJavaScript(`document.body.innerText`) : ''
  ok(/blocking Lumen's screen recording/.test(card3), 'macOS-denied Screen Recording shows the card before any picker')
  await nv().dialogView.webContents.executeJavaScript(`document.querySelector('.btn[data-i="0"]').click()`); await wait(500)
  ok(opened[2] === 'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture', 'and opens the Screen Recording pane')
  L.__macBlockedReset()
  let asked = 0
  L.__setMacMedia({ status: () => 'not-determined', ask: async () => { asked++; return true } })
  P.set(ORIGIN, 'media-video', 'allow')
  ok(await px(`navigator.mediaDevices.getUserMedia({ video: true }).then(s => { s.getTracks().forEach(t => t.stop()); return 'live' }, e => e.name)`) === 'live' && asked === 1 && !nv().dialogOpen, 'not decided yet: macOS is asked once, no card')
  L.__setMacMedia({ isMac: false })

  // ---------------------------------------------------------------- device choosers are wired
  const ses = t.view.webContents.session
  ok(['select-hid-device', 'select-usb-device', 'select-serial-port'].every(e => ses.listenerCount(e) > 0), 'HID, USB and serial requests get a chooser instead of failing silently')
  ok(t.view.webContents.listenerCount('select-bluetooth-device') > 0, 'Bluetooth gets a chooser instead of taking the first device')
  ok(P.check('hid', ORIGIN, {}) && P.check('serial', ORIGIN, {}) && P.check('usb', ORIGIN, {}), 'the device checks let requestDevice reach the chooser')
  ok(P.check('idle-detection', ORIGIN, {}) === false && await q('idle-detection') === 'prompt', 'idle detection (shown on a check alone) stays off until asked, and reads prompt')

  ok(!errors.length, 'no errors in the chrome: ' + errors.slice(0, 3).join(' | '))
  clearTimeout(guard)
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); fs.appendFileSync(LOG, (fails ? `${fails} FAILED` : 'ALL PASSED') + '\n')
  app.exit(fails ? 1 : 0)
}
