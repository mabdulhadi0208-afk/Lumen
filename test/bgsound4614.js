// 4.6.14: sound only from the tab you are on. The owner: "when I'm in another tab the sound from the other tab will
// still go on". On local pages with a looping <audio> and a <video> (a generated wav, plus one in a cross-site iframe):
// leaving the tab pauses them and coming back plays them again; a pause of your own stays; a call tab (fake camera and
// microphone, permission granted) keeps playing; Keep playing in the background (the tab's speaker menu) and the
// per-site list keep playing; the setting off keeps everything playing; a Web Audio page is muted instead; a closed tab,
// a closed window and a closed Peek go silent; a page opened behind that starts playing is paused; the media pill says
// "Paused while away" and its play button takes you back; a music site gets the one-time offer.
// Run: xvfb-run -a npx electron test/bgsound4614.js --no-sandbox   (log: /tmp/lumen-bgsound4614.log, SHOTS=dir for pictures)
const fs = require('fs'), http = require('http')
const { app, BrowserWindow, webContents } = require('electron')
app.commandLine.appendSwitch('use-fake-device-for-media-stream')
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')
fs.rmSync('/tmp/lumen-bgsound4614', { recursive: true, force: true }); app.setPath('userData', '/tmp/lumen-bgsound4614')
const LOG = '/tmp/lumen-bgsound4614.log'; fs.writeFileSync(LOG, '')
const SHOTS = process.env.SHOTS || '/tmp/lumen-shots/bgsound4614'; fs.mkdirSync(SHOTS, { recursive: true })
let fails = 0; const ok = (c, m) => { const l = (c ? 'PASS ' : 'FAIL ') + m; console.log(l); fs.appendFileSync(LOG, l + '\n'); if (!c) fails++ }
const wait = ms => new Promise(r => setTimeout(r, ms))
const guard = setTimeout(() => { console.log('TIMEOUT'); fs.appendFileSync(LOG, 'FAIL timeout\n'); app.exit(1) }, 300000)

// a quiet two-second sine, as a 16-bit mono wav
function wav() {
  const rate = 8000, n = rate * 2, b = Buffer.alloc(44 + n * 2)
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34)
  b.write('data', 36); b.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / rate * 2 * Math.PI * 440) * 3000), 44 + i * 2)
  return b
}
const WAV = wav()
let FRAME = ''   // the cross-site iframe's address (the other server)
const page = (title, body) => `<!doctype html><title>${title}</title><body style="margin:0;font:16px system-ui;background:#f6f3ed;color:#0d0c0a;min-height:100vh;display:grid;place-items:center"><div style="text-align:center"><h1 style="font-weight:500">${title}</h1>${body}</div></body>`
const handler = (q, r) => {
  const u = q.url
  if (u.startsWith('/tone.wav')) { r.writeHead(200, { 'content-type': 'audio/wav', 'content-length': WAV.length, 'accept-ranges': 'none' }); return r.end(WAV) }
  r.writeHead(200, { 'content-type': 'text/html' })
  if (u.startsWith('/media')) return r.end(page('Late night mix', `<audio id="a" loop autoplay src="/tone.wav"></audio><video id="v" loop autoplay src="/tone.wav?v" width="320" height="60"></video>${u.includes('frame') ? `<iframe id="f" src="${FRAME}" width="320" height="80" style="border:0"></iframe>` : ''}`))
  if (u.startsWith('/inner')) return r.end(`<!doctype html><body style="margin:0"><audio id="ia" loop autoplay src="/tone.wav?inner"></audio>inner</body>`)
  if (u.startsWith('/call')) return r.end(page('Weekly design review', `<audio id="a" loop autoplay src="/tone.wav?call"></audio><script>window.__cam = navigator.mediaDevices.getUserMedia({ audio: true, video: true }).then(s => { window.__s = s; return 'live' }, e => 'error:' + e.name)</script>`))
  if (u.startsWith('/webaudio')) return r.end(page('Synth', `<script>window.__go = () => { const c = new AudioContext(); const o = c.createOscillator(); const g = c.createGain(); g.gain.value = 0.2; o.connect(g); g.connect(c.destination); o.start(); window.__c = c; return c.state }</script>`))
  r.end(page('Reading', '<p>Nothing playing here.</p>'))
}
const site = http.createServer(handler).listen(0, '127.0.0.1')
const other = http.createServer(handler).listen(0, '127.0.0.1')

const D = require('../src/data')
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
  const PORT = site.address().port, OPORT = other.address().port
  const BASE = `http://127.0.0.1:${PORT}`
  FRAME = `http://localhost:${OPORT}/inner`
  const w = L.windows[0], ex = s => w.ui.webContents.executeJavaScript(s)
  const errors = []; w.ui.webContents.on('console-message', (e, level, msg) => { if (level >= 3) errors.push(msg) })
  const until = async (f, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = await f(); if (v) return v; await wait(120) } return f() }
  const js = (t, s) => t.view.webContents.executeJavaScript(s, true)
  const st = (t, sel = '#a') => js(t, `(() => { const m = document.querySelector('${sel}'); return m ? (m.paused ? 'paused' : 'playing') : 'none' })()`)
  const inner = async t => { const f = t.view.webContents.mainFrame.framesInSubtree.find(x => x !== t.view.webContents.mainFrame); return f ? f.executeJavaScript(`document.getElementById('ia').paused ? 'paused' : 'playing'`) : 'none' }
  const tabState = id => ex(`(() => { const t = S.tabs.find(x => x.id === ${id}); return t ? { bgPaused: t.bgPaused, bgMuted: t.bgMuted, keepBg: t.keepBg, playing: t.playing } : null })()`)

  ok(D.settings.get('bgSoundPause') !== false, 'Play sound only from the tab you are on is on by default')
  ok(L.__bg.BgSound.cleanSite('https://www.Open.Spotify.com/track/1') === 'open.spotify.com' && L.__bg.BgSound.listed(['spotify.com'], 'open.spotify.com') && !L.__bg.BgSound.listed(['spotify.com'], 'notspotify.com'), 'site list entries are bare hosts and cover subdomains')

  // ---------------------------------------------------------------- leave and come back
  const A = w.createTab(BASE + '/media?frame', { active: true })
  ok(await until(async () => await st(A) === 'playing' && await st(A, '#v') === 'playing' && await inner(A) === 'playing', 10000), 'the media page plays: audio, video and the cross-site iframe')
  await until(() => A.playing, 4000)
  const B = w.createTab(BASE + '/read', { active: true }); await wait(300)
  ok(await until(async () => await st(A) === 'paused' && await st(A, '#v') === 'paused', 5000), 'switching tabs pauses the audio and the video')
  ok(await until(async () => await inner(A) === 'paused', 4000), 'and the audio inside the cross-site iframe')
  ok(await until(() => A.bgPaused, 3000) && !B.bgPaused, 'Lumen marks the tab as paused while you are away')
  const ts = await until(() => tabState(A.id).then(x => x && x.bgPaused && x), 3000)
  ok(ts && ts.bgPaused && !ts.playing, 'the tab strip knows it is paused, not playing')
  ok(await until(() => ex(`!!document.querySelector('.tab.bgpaused[data-id="${A.id}"] .audio') && getComputedStyle(document.querySelector('.tab.bgpaused[data-id="${A.id}"] .audio')).display !== 'none'`), 3000), 'its tab shows the paused speaker')
  // the media pill
  ok(await until(() => ex(`document.querySelector('#nowplaying').classList.contains('show') && /Paused while away/.test(document.querySelector('#nowplaying').textContent) && +document.querySelector('#nowplaying').dataset.tab === ${A.id}`), 4000), 'the media pill says Paused while away')
  ok(await ex(`(b => b.dataset.tip || b.title || b.getAttribute('aria-label'))(document.querySelector('#nowplaying [data-np="toggle"]'))`) === 'Go back and play', 'and its play button offers to go back and play')
  await shot(w, 'bg-01-paused')
  await ex(`document.querySelector('#nowplaying [data-np="toggle"]').click()`)
  ok(await until(() => w.activeId === A.id, 3000), 'the pill play button switches to that tab')
  ok(await until(async () => await st(A) === 'playing' && await st(A, '#v') === 'playing' && await inner(A) === 'playing', 5000), 'coming back plays the audio, the video and the iframe again')
  ok(await until(() => !A.bgPaused && !A.bgAway, 2000), 'and clears the paused mark')
  ok(await until(() => ex(`!document.querySelector('#nowplaying').classList.contains('show') || +document.querySelector('#nowplaying').dataset.tab !== ${A.id}`), 3000), 'the pill leaves the tab in front alone')

  // ---------------------------------------------------------------- your own pause stays
  await js(A, `document.getElementById('a').pause(); 1`); await wait(300)
  w.activate(B.id)
  ok(await until(async () => await st(A, '#v') === 'paused', 5000), 'leaving again pauses the video')
  w.activate(A.id)
  ok(await until(async () => await st(A, '#v') === 'playing', 5000), 'coming back plays the video')
  await wait(800)
  ok(await st(A) === 'paused', 'but the audio you paused yourself stays paused')
  await js(A, `document.getElementById('a').play(); 1`)
  ok(await until(async () => await st(A) === 'playing', 4000), 'and plays when you press play')
  // a pause of yours while it is held stays too: Lumen pauses, you play and pause it from the pill, you come back
  w.activate(B.id); await until(() => A.bgPaused, 4000)
  await js(A, `document.getElementById('v').play().then(() => document.getElementById('v').pause()); 1`); await wait(500)
  w.activate(A.id); await wait(1000)
  ok(await st(A, '#v') === 'paused' && await st(A) === 'playing', 'a video you played and paused while away stays paused; the rest comes back')
  await js(A, `document.getElementById('v').play(); 1`); await until(async () => await st(A, '#v') === 'playing', 3000)

  // ---------------------------------------------------------------- Keep playing in the background (the tab's speaker menu)
  let menu = null; const real = L.__nova.popupMenu; L.__nova.popupMenu = (host, tpl) => { menu = tpl }
  await ex(`document.querySelector('.tab[data-id="${A.id}"] .audio').click()`); await wait(300)
  L.__nova.popupMenu = real
  const labels = (menu || []).filter(i => i.label).map(i => i.label)
  ok(labels.includes('Mute Tab') && labels.includes('Keep Playing in the Background') && labels.includes('Always Allow Sound on 127.0.0.1'), 'the speaker opens the sound menu: ' + labels.join(', '))
  menu.find(i => i.label === 'Keep Playing in the Background').click()
  ok(A.keepBg && L.__bg.exempt(A) === 'keep', 'Keep Playing in the Background is set for this tab')
  w.activate(B.id); await wait(1500)
  ok(await st(A) === 'playing' && await st(A, '#v') === 'playing', 'a tab set to keep playing keeps playing when you leave it')
  ok(await until(() => tabState(A.id).then(x => x && x.keepBg && !x.bgPaused), 2000), 'its tab carries the keep-playing mark')
  await shot(w, 'bg-02-keep')
  L.__nova.popupMenu = (host, tpl) => { menu = tpl }
  L.__bg.soundMenu(w, A.id); L.__nova.popupMenu = real
  ok(menu.find(i => i.label === 'Keep Playing in the Background').checked === true, 'the menu shows it ticked')
  menu.find(i => i.label === 'Keep Playing in the Background').click()
  ok(!A.keepBg, 'and unticking it')
  ok(await until(async () => await st(A) === 'paused', 4000), 'pauses the tab you already left')
  w.activate(A.id); ok(await until(async () => await st(A) === 'playing', 4000), 'which plays again when you come back')
  // the same switch in the tab's right-click menu
  L.__nova.popupMenu = (host, tpl) => { menu = tpl }; L.__tabMenu(w, A.id); L.__nova.popupMenu = real
  ok(menu.some(i => i.label === 'Keep Playing in the Background' && i.type === 'checkbox'), 'the tab right-click menu has Keep Playing in the Background too')

  // ---------------------------------------------------------------- the per-site list
  ok(await ex(`api.do('bgAllowSite', '127.0.0.1', true)`) === true && (D.settings.get('bgSoundSites') || []).includes('127.0.0.1'), 'a site can be added to Always allow background sound')
  w.activate(B.id); await wait(1500)
  ok(await st(A) === 'playing' && L.__bg.exempt(A) === 'site', 'a site on the list keeps playing in the background')
  await ex(`api.do('bgAllowSite', '127.0.0.1', false)`)
  ok(!(D.settings.get('bgSoundSites') || []).includes('127.0.0.1'), 'and taken off it')
  ok(await until(async () => await st(A) === 'paused', 4000), 'taking it off pauses the tab you left')
  w.activate(A.id); await until(async () => await st(A) === 'playing', 4000)

  // ---------------------------------------------------------------- the setting off
  await ex(`api.do('setSetting', 'bgSoundPause', false)`)
  w.activate(B.id); await wait(1500)
  ok(await st(A) === 'playing' && await st(A, '#v') === 'playing' && await inner(A) === 'playing' && !A.bgPaused, 'with the setting off everything keeps playing')
  await ex(`api.do('setSetting', 'bgSoundPause', true)`)
  ok(await until(async () => await st(A) === 'paused', 4000), 'turning it back on pauses the tab you are not on')
  await ex(`api.do('setSetting', 'bgSoundPause', false)`)
  ok(await until(async () => await st(A) === 'playing', 4000), 'and turning it off again lets it play on')
  await ex(`api.do('setSetting', 'bgSoundPause', true)`); await until(async () => await st(A) === 'paused', 4000)
  w.activate(A.id); await until(async () => await st(A) === 'playing', 4000)

  // ---------------------------------------------------------------- a call keeps going
  const P = L.__perms
  P.set(BASE, 'media-audio', 'allow'); P.set(BASE, 'media-video', 'allow'); P.set(BASE, 'media-audio+video', 'allow')
  const C = w.createTab(BASE + '/call', { active: true })
  ok(await until(() => js(C, `window.__cam`).then(x => x === 'live').catch(() => false), 10000), 'the call page has the (fake) camera and microphone')
  ok(await until(() => L.__captureOf(C.view.webContents.id), 4000), 'Lumen sees the call (the in-use state)')
  await until(async () => await st(C) === 'playing', 5000)
  w.activate(B.id); await wait(1800)
  ok(await st(C) === 'playing' && !C.view.webContents.isAudioMuted() && L.__bg.exempt(C) === 'call', 'a tab on a call is never paused or muted when you switch away')
  L.__nova.popupMenu = (host, tpl) => { menu = tpl }; L.__bg.soundMenu(w, C.id); L.__nova.popupMenu = real
  const kc = menu.find(i => i.label === 'Keep Playing in the Background')
  ok(kc && kc.checked && kc.enabled === false, 'its sound menu shows it keeps playing, because of the call')
  w.closeTab(C.id); await wait(300)

  // ---------------------------------------------------------------- Web Audio: muted instead, unmuted on return
  const Wt = w.createTab(BASE + '/webaudio', { active: true }); await wait(1200)
  await js(Wt, `window.__go()`)
  const audibleSeen = await until(() => Wt.audible, 5000)
  if (audibleSeen) {
    w.activate(B.id)
    ok(await until(() => Wt.view.webContents.isAudioMuted() && Wt.autoMuted, 4000), 'a Web Audio page that cannot be paused is muted while you are away')
    ok(await until(() => tabState(Wt.id).then(x => x && x.bgMuted), 3000), 'and its tab says so')
    w.activate(Wt.id)
    ok(await until(() => !Wt.view.webContents.isAudioMuted() && !Wt.autoMuted, 3000), 'coming back unmutes it')
  } else {
    // no audio device here to hear it: drive the same path by hand
    Wt.audible = true; Wt.playing = true
    w.activate(B.id)
    ok(await until(() => Wt.view.webContents.isAudioMuted() && Wt.autoMuted, 4000), 'a page whose sound cannot be paused is muted while you are away (audible state set by hand)')
    w.activate(Wt.id)
    ok(await until(() => !Wt.view.webContents.isAudioMuted() && !Wt.autoMuted, 3000), 'coming back unmutes it')
    Wt.audible = false; Wt.playing = false
  }
  w.closeTab(Wt.id); await wait(200)

  // ---------------------------------------------------------------- a page opened behind that starts playing
  const G = w.createTab(BASE + '/media', { active: false })
  ok(await until(async () => G.view && await st(G) === 'paused' && G.bgPaused, 9000), 'a tab opened in the background that starts playing by itself is paused')
  w.activate(G.id)
  ok(await until(async () => await st(G) === 'playing', 4000), 'and plays when you open it')
  w.closeTab(G.id); await wait(200)

  // ---------------------------------------------------------------- closing makes it silent
  w.activate(A.id); await until(async () => await st(A) === 'playing', 3000)
  const awc = A.view.webContents
  w.closeTab(A.id)
  ok(awc.isAudioMuted() || awc.isDestroyed(), 'a closed tab is silent at once')
  ok(await until(() => awc.isDestroyed(), 4000), 'and its page is gone')
  // a kept-playing tab in the background, closed from its menu
  const K = w.createTab(BASE + '/media', { active: true }); await until(async () => await st(K) === 'playing', 6000)
  K.keepBg = true; w.activate(B.id); await wait(800)
  ok(await st(K) === 'playing', 'a kept-playing tab plays behind')
  const kwc = K.view.webContents; w.closeTab(K.id)
  ok(await until(() => kwc.isDestroyed(), 4000), 'and stops when it is closed')
  // a window that closes takes its sound with it
  const w2 = L.createWindow({ urls: [BASE + '/media'] }); await wait(1500)
  const t2 = w2.active(); await until(async () => t2.view && await st(t2) === 'playing', 8000)
  const wc2 = t2.view.webContents
  w2.win.close()
  ok(await until(() => wc2.isDestroyed(), 5000), 'closing a window stops the sound in its tabs')
  // Peek
  w.openPeek(BASE + '/media'); const pv = w.peek && w.peek.webContents
  await until(() => pv.executeJavaScript(`document.getElementById('a') && !document.getElementById('a').paused`).catch(() => false), 8000)
  w.closePeek()
  ok(pv.isDestroyed() || pv.isAudioMuted(), 'a closed Peek is silent at once')
  ok(await until(() => pv.isDestroyed(), 4000), 'and its page is gone')
  // nothing left playing anywhere
  await wait(500)
  const loud = webContents.getAllWebContents().filter(x => !x.isDestroyed() && /\/media/.test(x.getURL()))
  ok(!loud.length, 'no closed page is still around making sound: ' + loud.map(x => x.getURL()).join(' '))

  // ---------------------------------------------------------------- the one-time offer on a music site
  L.__bg.BgSound.MUSIC.push('127.0.0.1')
  const M = w.createTab(BASE + '/media', { active: true }); await until(async () => await st(M) === 'playing', 6000)
  w.activate(B.id)
  ok(await until(() => ex(`/Let it play in the background/.test(document.querySelector('#toast').textContent) && !!document.querySelector('#toast .toast-btn')`), 5000), 'leaving a music site offers to let it play in the background')
  await shot(w, 'bg-03-offer')
  await ex(`document.querySelector('#toast .toast-btn').click()`)
  ok(await until(() => (D.settings.get('bgSoundSites') || []).includes('127.0.0.1'), 3000), 'Always allow adds the site to the list')
  ok(await until(async () => await st(M) === 'playing', 4000), 'and lets it play on in the background')
  ok((D.settings.get('bgSoundAsked') || []).includes('127.0.0.1'), 'the offer is made once per site')
  await ex(`api.do('bgAllowSite', '127.0.0.1', false)`); await wait(300)

  // ---------------------------------------------------------------- Settings, General, Sound
  const SET = w.createTab('lumen://settings/general', { active: true })
  await until(() => js(SET, `!!document.querySelector('#sound')`).catch(() => false), 8000)
  const card = await js(SET, `document.querySelector('#sound').textContent`)
  ok(/Play sound only from the tab you.re on/.test(card) && /Always allow background sound/.test(card), 'Settings, General has the Sound card: ' + card.replace(/\s+/g, ' ').slice(0, 120))
  ok(await js(SET, `document.querySelector('[data-set="bgSoundPause"]').checked`), 'its switch is on')
  await js(SET, `document.getElementById('bgsin').value = 'https://music.youtube.com/watch?v=1'; document.getElementById('bgsadd').requestSubmit(); 1`)
  ok(await until(() => (D.settings.get('bgSoundSites') || []).includes('music.youtube.com'), 3000), 'a site typed in Settings joins the list as its bare host')
  ok(await until(() => js(SET, `!!document.querySelector('[data-bgsdel="music.youtube.com"]')`), 3000), 'and shows up as a chip')
  await js(SET, `document.getElementById('bgsin').value = 'not a site'; document.getElementById('bgsadd').requestSubmit(); 1`); await wait(300)
  ok(/Type a site/.test(await js(SET, `document.getElementById('bgsmsg').textContent`)), 'something that is not a site gets a note')
  await js(SET, `document.querySelector('[data-bgsdel="music.youtube.com"]').click(); 1`)
  ok(await until(() => !(D.settings.get('bgSoundSites') || []).includes('music.youtube.com'), 3000), 'Remove takes it off')
  await js(SET, `document.querySelector('[data-set="bgSoundPause"]').click(); 1`)
  ok(await until(() => D.settings.get('bgSoundPause') === false, 3000), 'the switch turns the setting off')
  await js(SET, `document.querySelector('[data-set="bgSoundPause"]').click(); 1`)
  ok(await until(() => D.settings.get('bgSoundPause') === true, 3000), 'and on again')

  ok(!errors.length, 'no errors in the chrome: ' + errors.slice(0, 3).join(' | '))
  clearTimeout(guard)
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); fs.appendFileSync(LOG, (fails ? `${fails} FAILED` : 'ALL PASSED') + '\n')
  app.exit(fails ? 1 : 0)
}
