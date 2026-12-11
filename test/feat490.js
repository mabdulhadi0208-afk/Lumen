// Wisp: Spaces, the Split View glow-up, little windows, the Picture in Picture button, the memory resting tabs give
// back, Wisp AI's Ask your history, and Handoff (the tabs of your other devices through iCloud).
// Run: xvfb-run -a npx electron test/feat490.js --no-sandbox   (log: /tmp/lumen-feat490.log)
const fs = require('fs'), path = require('path'), http = require('http'), { execFileSync } = require('child_process')
const { app } = require('electron')
const UD = '/tmp/lumen-feat490', ICLOUD = '/tmp/lumen-feat490-icloud'
fs.rmSync(UD, { recursive: true, force: true }); fs.rmSync(ICLOUD, { recursive: true, force: true }); fs.mkdirSync(ICLOUD, { recursive: true })
app.setPath('userData', UD)
process.env.LUMEN_HANDOFF_DIR = ICLOUD
const L = require('../src/main.js'); const wait = ms => new Promise(r => setTimeout(r, ms))
const LOG = '/tmp/lumen-feat490.log'; fs.writeFileSync(LOG, '')
let fails = 0; const ok = (c, m) => { const l = (c ? 'PASS ' : 'FAIL ') + m; console.log(l); fs.appendFileSync(LOG, l + '\n'); if (!c) fails++ }
const until = async (f, ms = 6000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { const v = await f(); if (v) return v } catch {} await wait(100) } return null }
const HistAsk = require('../src/histask'), Handoff = L.__handoff, Spaces = L.__spaces

// a small local site: pages with titles, and one with a playing video
const VID = path.join(UD, 'clip.webm')
let video = false
try { fs.mkdirSync(UD, { recursive: true }); execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=duration=30:size=320x240:rate=15', '-c:v', 'libvpx', '-b:v', '150k', VID]); video = true } catch {}
const srv = http.createServer((req, res) => {
  if (req.url === '/clip.webm' && video) { res.writeHead(200, { 'content-type': 'video/webm' }); fs.createReadStream(VID).pipe(res); return }
  const name = req.url.replace(/[^\w]/g, '') || 'home'
  const body = name === 'video'
    ? (video ? `<video id="v" src="/clip.webm" muted autoplay loop playsinline width="320" height="240"></video>`
      : `<canvas id="c" width="320" height="240"></canvas><video id="v" muted autoplay playsinline width="320" height="240"></video><script>const c=document.getElementById('c'),x=c.getContext('2d');let n=0;setInterval(()=>{x.fillStyle='hsl('+(n++%360)+',60%,50%)';x.fillRect(0,0,320,240)},50);const v=document.getElementById('v');v.srcObject=c.captureStream(15);v.play()</script>`)
    : `<p>${name}</p>`
  res.writeHead(200, { 'content-type': 'text/html' }); res.end(`<!doctype html><title>Page ${name}</title><body>${body}</body>`)
})

app.whenReady().then(async () => {
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const BASE = `http://127.0.0.1:${srv.address().port}`
  await wait(4000)
  const w = L.windows[0], ui = s => w.ui.webContents.executeJavaScript(s)
  const st = () => w.serialize()

  // ================================================================ Spaces
  ok(Spaces.list().length === 1 && Spaces.list()[0].name === 'Personal' && Spaces.list()[0].color === '', 'by default there is one space, Personal, in your own colour')
  ok(!(await ui(`document.body.classList.contains('hasspaces')`)), 'with one space the switcher stays hidden (nothing changes)')
  const a = w.createTab(BASE + '/alpha', { active: true }); const b = w.createTab(BASE + '/beta', { active: false })
  await until(() => a.view && a.view.webContents.getTitle() === 'Page alpha')
  const work = await ui(`lumenUI.do('spaceNew', 'Work', 'teal', false)`)
  ok(!!work && Spaces.list().length === 2 && Spaces.get(work).name === 'Work' && Spaces.get(work).color === 'teal', 'New Space makes Work (teal) from the chrome')
  ok(!!(await until(() => ui(`document.body.classList.contains('hasspaces') && document.querySelectorAll('#spaces .space[data-id]').length === 2`))), 'the switcher shows both spaces')
  ok(await ui(`!!document.querySelector('#spaces .space.on img') && /icons\\/violet-(light|dark)\\.png$/.test(document.querySelector('#spaces .space.on img').src)`), 'Personal (no colour of its own) wears the app icon')
  await ui(`lumenUI.do('spaceSwitch', ${JSON.stringify(work)})`)
  ok(w.spaceId === work, 'switching makes Work the space in front')
  ok(st().tabs.length === 1 && /newtab/.test(st().tabs[0].url) && !st().tabs.some(t => t.id === a.id), 'an empty space starts with a New Tab and shows only its own tabs')
  ok(!!(await until(() => ui(`getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() === '#1fa3d8'`))), 'Work recolours the window accent teal')
  const wt = w.createTab(BASE + '/work', { active: true })
  ok(wt.space === work, 'a new tab opens in the space in front')
  // Ctrl Option 1: the first space
  w.handleKeys({ preventDefault() {} }, { type: 'keyDown', control: true, alt: true, shift: false, meta: false, key: '1', code: 'Digit1' })
  ok(w.spaceId === 'personal' && w.activeId === a.id, 'Ctrl Option 1 switches back to Personal and its last tab')
  ok(!!(await until(() => ui(`getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() !== '#1fa3d8'`))), 'and the accent goes back to yours')
  ok(st().tabs.every(t => t.id !== wt.id), 'Personal does not show Work\'s tabs')
  // move a tab with the tab menu's action
  let menu = null; const realPopup = L.__nova.popupMenu; L.__nova.popupMenu = (host, items) => { menu = items }
  await ui(`lumenUI.do('tabMenu', ${b.id})`)
  const mv = menu && menu.find(i => i.label === 'Move to Space')
  ok(!!mv && mv.submenu.some(i => i.label === 'Work') && mv.submenu.some(i => i.label === 'New Space'), 'the tab menu has Move to Space with Work and New Space')
  ok(!!menu && menu.some(i => i.label === 'Open in Split View'), 'and Open in Split View')
  L.__nova.popupMenu = realPopup
  await ui(`lumenUI.do('tabToSpace', ${b.id}, ${JSON.stringify(work)})`)
  ok(b.space === work && !st().tabs.some(t => t.id === b.id), 'Move to Space sends the tab to Work')
  // the command bar
  await ui(`openCmd('newtab', 'switch to wo'); 1`); await wait(400)
  ok(await ui(`results.some(r => r.title === 'Switch to Work')`), 'Cmd K has Switch to Work')
  await ui(`cmdInput.value = 'move tab to'; refresh('move tab to'); 1`); await wait(200)
  ok(await ui(`results.some(r => r.title === 'Move Tab to Work')`), 'Cmd K has Move Tab to Work')
  await ui(`cmdInput.value = 'new space'; refresh('new space'); 1`); await wait(200)
  ok(await ui(`results.some(r => r.title === 'New Space')`), 'Cmd K has New Space')
  await ui(`closeCmd(true); 1`)
  // persist and restore
  L.__saveSessionNow()
  const saved = L.D.session.get().windows[0]
  ok(saved.space === 'personal' && saved.tabs.find(t => /beta/.test(t.url)).space === work && saved.tabs.find(t => /alpha/.test(t.url)).space === 'personal', 'session restore keeps each tab\'s space and the window\'s space')
  const before = L.windows.length
  const rw = L.createWindow({ restore: { tabs: saved.tabs, groups: [], active: saved.tabs.findIndex(t => /beta/.test(t.url)), space: saved.space }, bounds: saved.bounds })
  ok(L.windows.length === before + 1 && rw.spaceId === work && rw.serialize().tabs.some(t => /beta/.test(t.url)) && !rw.serialize().tabs.some(t => /alpha/.test(t.url)), 'a restored window brings its tabs back into their spaces')
  rw.win.close(); await wait(500)
  // rename and delete
  await ui(`lumenUI.do('spaceRename', ${JSON.stringify(work)}, 'School')`)
  ok(Spaces.get(work).name === 'School', 'a space can be renamed')
  const n0 = w.tabs.size
  L.__deleteSpace(w, work)
  ok(!Spaces.has(work) && Spaces.list().length === 1 && w.tabs.size === n0 && [...w.tabs.values()].every(t => t.space === 'personal'), 'deleting a space keeps its tabs: they move to the space next to it')
  await until(() => ui(`!document.body.classList.contains('hasspaces')`))

  // ================================================================ Split View
  w.activate(a.id); await wait(300)
  await ui(`lumenUI.do('split', ${b.id})`); await wait(400)
  ok(w.splitId === b.id, 'Split View opens with the tab you pick')
  const ba = () => a.view.getBounds(), bb = () => b.view.getBounds()
  ok(ba().x < bb().x && Math.abs(ba().width - bb().width) <= 2, 'side by side, half and half')
  ok(!!(await until(() => ui(`document.getElementById('splitbar').classList.contains('show') && document.body.classList.contains('insplit')`))), 'the divider and the Swap and Close buttons show')
  const bx = await ui(`new DOMMatrix(getComputedStyle(document.getElementById('splitbar')).transform).m41`)
  ok(Math.abs(bx - (ba().x + ba().width)) <= 2, 'the divider sits in the gap between the pages')
  await ui(`lumenUI.do('splitRatio', 0.3, true)`); await wait(200)
  ok(Math.abs(ba().width / (ba().width + bb().width) - 0.3) < 0.02, 'dragging the divider resizes the pages (30 / 70)')
  // drag it for real: pointer events on the divider
  const r = w.rect, gx = Math.round(await ui(`new DOMMatrix(getComputedStyle(document.getElementById('splitbar')).transform).m41`)) + 4, gy = r.y + Math.round(r.height / 2)
  w.ui.webContents.sendInputEvent({ type: 'mouseDown', x: gx, y: gy, button: 'left', clickCount: 1 }); await wait(60)
  for (let i = 1; i <= 6; i++) { w.ui.webContents.sendInputEvent({ type: 'mouseMove', x: gx + i * 40, y: gy, button: 'left', modifiers: ['leftButtonDown'] }); await wait(40) }
  w.ui.webContents.sendInputEvent({ type: 'mouseUp', x: gx + 240, y: gy, button: 'left', clickCount: 1 }); await wait(400)
  ok(w.splitRatio > 0.4, 'a real drag on the divider moves it: ' + w.splitRatio.toFixed(2))
  ok(!w.overlay, 'after the drag the page is back on top')
  const lx = ba().x
  await ui(`document.getElementById('btn-swap').click()`); await wait(300)
  ok(w.splitFlip && ba().x > lx, 'Swap Sides puts the pages the other way round')
  await ui(`pickSplit(); 1`); await wait(300)
  ok(await ui(`cmdMode === 'split' && results.some(r => r.title === 'Exit Split View') && results.some(r => r.title === 'Page beta')`), 'Cmd K Split View lists the tabs to split with')
  await ui(`closeCmd(true); document.getElementById('btn-unsplit').click(); 1`); await wait(300)
  ok(w.splitId === null && !(await ui(`document.getElementById('splitbar').classList.contains('show')`)), 'the Close button ends Split View')

  // ================================================================ little windows
  L.D.settings.set({ littleWindows: true })
  const nw = L.windows.length
  const lw = L.__openExternal(BASE + '/fromapp')
  ok(L.windows.length === nw + 1 && lw && lw.little, 'a link from another app opens a little window')
  const [lwW, lwH] = lw.win.getSize(), [mW, mH] = w.win.getSize()
  ok(lwW <= 900 && lwH <= 640 && lwW < mW + 1, `it is small (${lwW} x ${lwH})`)
  const lui = s => lw.ui.webContents.executeJavaScript(s)
  ok(!!(await until(() => lui(`document.body.classList.contains('little') && getComputedStyle(document.getElementById('littlebar')).display === 'flex' && getComputedStyle(document.getElementById('sidebar')).display === 'none'`))), 'with the minimal toolbar, no tab strip')
  ok(!!(await until(() => lui(`document.getElementById('lb-host').textContent.includes('127.0.0.1') && document.getElementById('lb-title').textContent === 'Page fromapp'`), 8000)), 'the toolbar shows the site')
  ok(/Open in Wisp/.test(await lui(`document.getElementById('lb-open').textContent`)), 'and an Open in Wisp button')
  ok(lw.rect.y >= 40, 'the page sits under the toolbar')
  L.__saveSessionNow()
  ok(L.D.session.get().windows.length === 1, 'little windows are not saved with the session')
  // a link inside it opens in the main window
  const other = lw.createTab(BASE + '/inner', { active: true })
  ok(lw.tabs.size === 1 && [...w.tabs.values()].some(t => t === other), 'a new tab from a little window goes to the main window')
  w.closeTab(other.id)
  const mainN = w.tabs.size
  await lui(`document.getElementById('lb-open').click()`)
  ok(!!(await until(() => lw.win.isDestroyed())), 'Open in Wisp closes the little window')
  ok(w.tabs.size === mainN + 1 && /fromapp/.test(w.active().url), 'and the page moves into the main window, in front')
  L.D.settings.set({ littleWindows: false })
  const n2 = L.windows.length, t2 = w.tabs.size
  L.__openExternal(BASE + '/plain')
  ok(L.windows.length === n2 && w.tabs.size === t2 + 1, 'with Little windows off, links open as a tab as before')
  ok(L.D.settings.get('littleWindows') === false && /'littleWindows'/.test(fs.readFileSync(path.join(__dirname, '../src/main.js'), 'utf8').match(/const PUBLIC_SETTINGS = \[[^\]]*\]/)[0]), 'littleWindows is a public setting')
  L.D.settings.set({ littleWindows: true })

  // ================================================================ Picture in Picture button
  const v = w.createTab(BASE + '/video', { active: true })
  ok(!!(await until(() => st().pip, 10000)), 'a playing video turns on the Picture in Picture button')
  ok(!!(await until(() => ui(`document.getElementById('btn-pip').classList.contains('show') && getComputedStyle(document.getElementById('btn-pip')).display !== 'none'`))), 'the button shows in the address bar')
  ok(await ui(`COMMANDS.some(c => c.t === 'Picture in Picture')`), 'Cmd K has Picture in Picture')
  w.activate(a.id); await wait(300)
  ok(!!(await until(() => ui(`!document.getElementById('btn-pip').classList.contains('show')`), 3000)), 'it goes away on a tab without a video')

  // ================================================================ memory freed by resting tabs
  const m0 = L.__memSaved.raw()
  const c = w.createTab(BASE + '/gamma', { active: false })
  await until(() => c.view && c.view.webContents.getTitle() === 'Page gamma')
  w.sleep(c)
  const m1 = L.__memSaved.raw()
  ok(c.asleep && m1.tabs === m0.tabs + 1 && m1.bytes > m0.bytes, `resting a tab adds what it used to the count (+${Math.round((m1.bytes - m0.bytes) / 1e6)} MB)`)
  ok(!!(await until(() => ui(`S.memFreed >= ${m1.bytes} && /Wisp freed/.test((() => { const t = S.tabs.find(x => x.asleep); return t && S.memFreed >= 1e6 ? 'Wisp freed' : '' })())`))), 'the chrome knows the total (the tab hover card says it)')
  const s = w.createTab('lumen://settings/general', { active: true })
  ok(!!(await until(() => s.view.webContents.executeJavaScript(`/Wisp freed .* by resting tabs/.test((document.getElementById('memfreed') || {}).textContent || '')`), 8000)), 'Settings, General says how much resting tabs freed')
  ok(await s.view.webContents.executeJavaScript(`!!document.querySelector('[data-set="littleWindows"]') && !!document.querySelector('[data-set="handoff"]')`), 'Settings has the Little windows and Handoff switches')

  // ================================================================ Ask your history
  const now = Date.now(), DAY = 864e5, y = new Date(now); y.setHours(0, 0, 0, 0)
  const yest = y.getTime() - DAY / 2
  L.D.historyMap.set('https://solar.example/panels', { url: 'https://solar.example/panels', title: 'How rooftop solar panels pay back', t: yest, visits: 2 })
  L.D.historyMap.set('https://news.example/today-solar', { url: 'https://news.example/today-solar', title: 'Solar stocks today', t: now - 60000, visits: 1 })
  L.D.historyMap.set('https://cook.example/pasta', { url: 'https://cook.example/pasta', title: 'Fresh pasta at home', t: yest, visits: 1 })
  const hq = HistAsk.fromData(L.D, 'what did I read about solar panels yesterday?')
  ok(hq.when && hq.when.label === 'yesterday' && hq.keywords.includes('solar'), 'the question\'s time and keywords are found: ' + hq.keywords.join(' '))
  ok(hq.hits[0] && hq.hits[0].url === 'https://solar.example/panels' && !hq.hits.some(h => /pasta|today-solar/.test(h.url)), 'only yesterday\'s solar page matches')
  ok(/How rooftop solar panels pay back\n\s+https:\/\/solar\.example\/panels/.test(hq.text), 'the context lists it with its title and link')
  const docs = await L.__aiHost.__docsFor(w, { ctx: 'history', text: 'what did I read about solar panels yesterday?', conv: 'h1', id: 'h1' })
  ok(docs.docs.length === 1 && /solar\.example\/panels/.test(docs.docs[0].page.text) && docs.docs[0].page.title === 'Your browsing history', 'Wisp AI gets the matches as its context document')
  ok(/markdown links/.test(require('../src/ai-host').PROMPTS.history('x')), 'and is asked to answer with links')
  ok(await ui(`!!document.querySelector('#aipanel [data-ai="history"]') && COMMANDS.some(c => c.t === 'Ask Your History')`), 'the AI panel and Cmd K offer Ask your history')
  ok(await ui(`(() => { const o = []; aiCmdRows('what did I read about solar yesterday', o); return o.length && o[0].sub.includes('Ask your history') })()`), 'a history question typed in Cmd K offers Ask your history first')

  // ================================================================ Handoff
  ok(Handoff.enabled(), 'Handoff is on (the iCloud folder is there)')
  Handoff.writeNow()
  const own = path.join(ICLOUD, 'devices', Handoff.deviceId() + '.json')
  ok(fs.existsSync(own), 'this Mac writes devices/<id>.json')
  const me = JSON.parse(fs.readFileSync(own, 'utf8'))
  ok(me.v === 1 && me.id === Handoff.deviceId() && me.kind === 'mac' && typeof me.name === 'string' && me.name && me.updated > now - 60000, 'with v, id, name, kind and updated')
  ok(Array.isArray(me.tabs) && me.tabs.length > 0 && me.tabs.length <= 50 && me.tabs.every(t => /^https?:/.test(t.url) && typeof t.title === 'string' && typeof t.time === 'number'), 'and up to 50 web tabs (url, title, time), no lumen:// pages')
  ok(me.tabs.some(t => /alpha/.test(t.url)), 'its open tabs are in it')
  ok(me.tabs.every((t, i) => i === 0 || me.tabs[i - 1].time >= t.time), 'most recent first')
  fs.writeFileSync(path.join(ICLOUD, 'devices', 'iphone-abc123.json'), JSON.stringify({ v: 1, id: 'iphone-abc123', name: 'iPhone', kind: 'iphone', updated: now - 5000, tabs: [{ url: 'https://read.example/story', title: 'The story on my phone', time: now - 6000 }, { url: 'https://other.example/', title: 'Older phone tab', time: now - 90000 }, { url: 'lumen://settings', title: 'nope', time: now }] }))
  fs.writeFileSync(path.join(ICLOUD, 'devices', 'oldpad-1.json'), JSON.stringify({ v: 1, id: 'oldpad-1', name: 'Old iPad', kind: 'ipad', updated: now - 8 * DAY, tabs: [{ url: 'https://old.example/', title: 'old', time: now - 8 * DAY }] }))
  fs.writeFileSync(path.join(ICLOUD, 'devices', 'broken.json'), '{nope')
  const devs = Handoff.read()
  ok(devs.length === 1 && devs[0].name === 'iPhone' && devs[0].tabs.length === 2, 'other devices are read; old (over 7 days) and broken files are ignored, and so are non-web tabs')
  const lt = Handoff.latest()
  ok(lt && lt.url === 'https://read.example/story' && lt.kind === 'iphone', 'the newest phone tab is picked for New Tab')
  const rt = await ui(`lumenUI.do('remoteTabs')`)
  ok(Array.isArray(rt) && rt.length === 1 && rt[0].id === 'iphone-abc123', 'the chrome gets the other devices')
  await ui(`remoteAt = 0; openCmd('newtab', ''); 1`); await wait(600)
  ok(await ui(`dynCommands().some(c => c.t === 'Tabs from iPhone')`), 'Cmd K has Tabs from iPhone')
  ok(await ui(`results.some(r => r.sec === 'From iPhone' && r.title === 'The story on my phone')`), 'and shows the phone\'s newest tab while empty')
  await ui(`closeCmd(true); openCmd('remote:iphone-abc123', ''); 1`); await wait(300)
  ok(await ui(`results.length === 2 && results[0].title === 'The story on my phone'`), 'Tabs from iPhone lists its tabs')
  await ui(`closeCmd(true); 1`)
  const nt = w.createTab('lumen://newtab', { active: true })
  ok(!!(await until(() => nt.view.webContents.executeJavaScript(`(() => { const h = document.getElementById('handoff'); return !!h && !h.hidden && /From your iPhone/.test(h.textContent) && /The story on my phone/.test(h.textContent) && h.querySelector('a').getAttribute('href') === 'https://read.example/story' })()`), 10000)), 'New Tab shows "From your iPhone" with its newest tab, one click to open')
  await ui(`lumenUI.do('setSetting', 'handoff', false)`); await wait(200)
  ok(!fs.existsSync(own) && !Handoff.enabled() && Handoff.read().length === 0, 'turning Handoff off removes this Mac\'s file and reads nothing')
  await ui(`lumenUI.do('setSetting', 'handoff', true)`)

  // ================================================================ no emoji, no version numbers in what is new
  const W = await ui(`Intro.WHATS_NEW.items.map(i => i.text).join(' ') + ' ' + Intro.WHATS_NEW.title + ' ' + Intro.WHATS_NEW.tagline`)
  ok(/Spaces/.test(W) && /Split View/.test(W) && /Little windows/.test(W) && /history/.test(W) && /iPhone/.test(W), "What's new lists these changes")
  ok(!/\d+\.\d+\.\d+/.test(W) && !/\p{Extended_Pictographic}/u.test(W) && !/Lumen/.test(W), "What's new has no version numbers, no emoji and says Wisp")

  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); fs.appendFileSync(LOG, (fails ? `${fails} FAILED` : 'ALL PASSED') + '\n')
  srv.close(); app.exit(fails ? 1 : 0)
})
