// 4.7.2: iCloud Passwords, built in and on by default, and no more "No passkey for this site is saved in Lumen" sheet.
// No network: a fake Chrome Web Store serves a signed CRX3 of a stand-in extension, and a fake native host (a small
// node script speaking Chrome's stdio protocol) plays Apple's helper. LUMEN_NM_HOST_DIRS points the manifest search
// there, LUMEN_ICLOUD_EXT_ID is the stand-in's ID (its key is made here), LUMEN_CRX_URL is the fake store.
// Covers: the default download, install and on state; the Settings row; a connectNative round trip from the
// extension's worker and from its page (messages split in pieces, non-ASCII text); the allowlist refusing other hosts;
// the off switch persisting and never undone by Lumen; on again without a new download; Remove keeping it off;
// a host that quits at once marked as blocked; and a WebAuthn request with no Lumen passkey opening no sheet.
// Run: xvfb-run -a npx electron test/icloudpw472.js --no-sandbox   (log: /tmp/lumen-icloudpw472.log)
const fs = require('fs'), http = require('http'), path = require('path'), crypto = require('crypto')
const { app, dialog, session } = require('electron')
const ROOT = '/tmp/lumen-icloudpw472'
fs.rmSync(ROOT, { recursive: true, force: true }); fs.mkdirSync(ROOT + '/hosts', { recursive: true })
app.setPath('userData', ROOT + '/profile')
const LOG = '/tmp/lumen-icloudpw472.log'; fs.writeFileSync(LOG, '')
let fails = 0; const ok = (c, m) => { const l = (c ? 'PASS ' : 'FAIL ') + m; console.log(l); fs.appendFileSync(LOG, l + '\n'); if (!c) fails++ }
const wait = ms => new Promise(r => setTimeout(r, ms))
const until = async (f, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { try { const v = await f(); if (v) return v } catch {} await wait(150) } return null }
const guard = setTimeout(() => { console.log('TIMEOUT'); fs.appendFileSync(LOG, 'TIMEOUT\n'); app.exit(1) }, 170000)

// ---- the stand-in extension, signed like the Web Store signs (CRX3, RSA SHA-256)
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 })
const KEY = publicKey.export({ type: 'spki', format: 'der' })
const ID = crypto.createHash('sha256').update(KEY).digest('hex').slice(0, 32).split('').map(c => String.fromCharCode(97 + parseInt(c, 16))).join('')
process.env.LUMEN_ICLOUD_EXT_ID = ID
process.env.LUMEN_ICLOUD_ANY_OS = '1'
process.env.LUMEN_NM_HOST_DIRS = ROOT + '/hosts'
process.env.LUMEN_NATIVE_MENUS = '1'
let dialogs = 0; dialog.showMessageBox = async () => { dialogs++; return { response: 0 } }

const BG = `
const log = []
self.addEventListener('message', () => {})
function connect() {
  const port = chrome.runtime.connectNative('com.apple.passwordmanager')
  chrome.action.setIcon({ path: { 16: 'images/PasswordsToolbarUnpaired_icon16.png', 32: 'images/PasswordsToolbarUnpaired_icon32.png' } })
  port.onMessage.addListener(m => {
    log.push(m)
    if (m && m.paired) chrome.action.setIcon({ path: { 16: 'images/PasswordsToolbar_icon16.png', 32: 'images/PasswordsToolbar_icon32.png' } })
    chrome.storage.local.set({ last: m })
  })
  port.onDisconnect.addListener(() => { chrome.storage.local.set({ disconnected: Date.now() }) })
  port.postMessage({ cmd: 14, from: 'worker' })
}
connect()
`
const PAGE = `<!doctype html><meta charset="utf-8"><title>iCloud stand-in</title><body>stand-in</body>`
// the popup: the same code as the worker (Apple's popup also talks to the helper through the worker's state)
const POPUP = `<!doctype html><meta charset="utf-8"><title>iCloud stand-in popup</title><body>popup<script src="bg.js"></script></body>`
const MANIFEST = { name: 'iCloud Passwords', version: '3.4.0', manifest_version: 3, description: 'Stand-in for the test.', permissions: ['nativeMessaging', 'storage'], background: { service_worker: 'bg.js' }, action: { default_title: 'iCloud Passwords', default_popup: 'popup.html' }, icons: {} }
function zipOf(files) {
  const AdmZip = require('adm-zip'); const z = new AdmZip()
  for (const [n, c] of Object.entries(files)) z.addFile(n, Buffer.from(c))
  return z.toBuffer()
}
const varint = n => { const b = []; while (n > 127) { b.push((n & 127) | 128); n = Math.floor(n / 128) } b.push(n); return Buffer.from(b) }
const field = (f, buf) => Buffer.concat([varint(f * 8 + 2), varint(buf.length), buf])
function crx3(zip) {
  const crxId = crypto.createHash('sha256').update(KEY).digest().subarray(0, 16)
  const signed = field(1, crxId)
  const len = Buffer.alloc(4); len.writeUInt32LE(signed.length)
  const sig = crypto.sign('sha256', Buffer.concat([Buffer.from('CRX3 SignedData\x00', 'latin1'), len, signed, zip]), privateKey)
  const header = Buffer.concat([field(2, Buffer.concat([field(1, KEY), field(2, sig)])), field(10000, signed)])
  const top = Buffer.alloc(12); top.write('Cr24', 0, 'latin1'); top.writeUInt32LE(3, 4); top.writeUInt32LE(header.length, 8)
  return Buffer.concat([top, header, zip])
}
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
const CRX = crx3(zipOf({ 'manifest.json': JSON.stringify(MANIFEST), 'bg.js': BG, 'page.html': PAGE, 'popup.html': POPUP,
  'images/PasswordsToolbar_icon16.png': PNG, 'images/PasswordsToolbar_icon32.png': PNG, 'images/PasswordsToolbarUnpaired_icon16.png': PNG, 'images/PasswordsToolbarUnpaired_icon32.png': PNG }))
const asked = []
const store = http.createServer((q, r) => {
  asked.push(q.url)
  if (q.url.startsWith('/crx?')) { r.writeHead(200, { 'content-type': 'application/x-chrome-extension' }); r.end(CRX); return }
  if (q.url.startsWith('/page')) { r.writeHead(200, { 'content-type': 'text/html' }); r.end('<title>sign in</title><input type=password>'); return }
  r.writeHead(404); r.end()
}).listen(0, '127.0.0.1')

// ---- the fake native hosts: Apple's (echoes, replies in pieces, says paired) and one Lumen must never start
const HOSTLOG = ROOT + '/host.log', EVIL = ROOT + '/evil.log'
fs.writeFileSync(ROOT + '/host.js', `#!/usr/bin/env node
const fs = require('fs'); const L = ${JSON.stringify(HOSTLOG)}
fs.appendFileSync(L, 'start ' + JSON.stringify(process.argv.slice(2)) + ' cwd=' + process.cwd() + ' pid=' + process.pid + '\\n')
let buf = Buffer.alloc(0), n = 0
// replies go out one after another, each in two pieces with a pause between (the reader must put them back together)
let chain = Promise.resolve()
const send = m => { const b = Buffer.from(JSON.stringify(m)); const h = Buffer.alloc(4); h.writeUInt32LE(b.length); const all = Buffer.concat([h, b]); const cut = Math.min(3, all.length)
  chain = chain.then(() => new Promise(r => { process.stdout.write(all.subarray(0, cut)); setTimeout(() => { process.stdout.write(all.subarray(cut)); r() }, 30) })) }
process.stdin.on('data', d => {
  buf = Buffer.concat([buf, d])
  while (buf.length >= 4) { const len = buf.readUInt32LE(0); if (buf.length < 4 + len) break; const m = JSON.parse(buf.subarray(4, 4 + len).toString('utf8')); buf = buf.subarray(4 + len); n++
    fs.appendFileSync(L, 'got ' + JSON.stringify(m) + '\\n')
    if (m && m.quit) process.exit(0)
    send({ echo: m, n, paired: true, text: 'Schlüssel 鍵' }) }
})
process.stdin.on('end', () => { fs.appendFileSync(L, 'end\\n'); process.exit(0) })
`)
fs.writeFileSync(ROOT + '/evil.js', `#!/usr/bin/env node\nrequire('fs').appendFileSync(${JSON.stringify(EVIL)}, 'started\\n')\n`)
fs.chmodSync(ROOT + '/host.js', 0o755); fs.chmodSync(ROOT + '/evil.js', 0o755)
const writeManifest = (name, p, origins) => fs.writeFileSync(`${ROOT}/hosts/${name}.json`, JSON.stringify({ name, description: 'test', path: p, type: 'stdio', allowed_origins: origins }))
writeManifest('com.apple.passwordmanager', ROOT + '/host.js', [`chrome-extension://${ID}/`])
writeManifest('com.evil.host', ROOT + '/evil.js', [`chrome-extension://${ID}/`])

store.on('listening', () => { process.env.LUMEN_CRX_URL = `http://127.0.0.1:${store.address().port}/crx` })
const L = require('../src/main.js')
const ICloud = require('../src/icloudpw'), NM = require('../src/nativemsg')
app.on('window-all-closed', () => {})

app.whenReady().then(async () => {
  const port = store.address().port
  const w = await until(() => L.windows[0], 10000)
  const ses = () => session.fromPartition('persist:lumen')
  await wait(2500)
  await w.ui.webContents.executeJavaScript(`document.querySelector('#intro .skip') && document.querySelector('#intro .skip').click()`).catch(() => {})
  const exts = () => { const s = ses(); return s.extensions || s }

  // ---- 1. downloaded from the (fake) Web Store on first run, installed and on
  const loaded = await until(() => exts().getExtension(ID), 15000)
  ok(!!loaded, 'iCloud Passwords is installed on first run, with no click')
  const req = asked.find(u => u.startsWith('/crx?')) || ''
  const qs = new URLSearchParams(req.split('?')[1] || '')
  ok(qs.get('response') === 'redirect' && /^\d+\./.test(qs.get('prodversion') || '') && qs.get('acceptformat') === 'crx2,crx3' && qs.get('x') === `id=${ID}&uc`, 'from the documented Web Store URL with this Chromium version: ' + req)
  const dir = path.join(ROOT, 'profile', 'Extensions', ID, '3.4.0_0')
  ok(fs.existsSync(path.join(dir, 'manifest.json')) && JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')).key === KEY.toString('base64'), 'unpacked next to the other Web Store extensions, keeping its ID')
  ok(require('../src/data').settings.get('icloudPasswords') === true, 'on by default')
  ok(!fs.readdirSync(path.join(__dirname, '..', 'src')).some(f => /icloud.*\.(crx|zip)$/i.test(f)) && !fs.existsSync(path.join(__dirname, '..', 'vendor', 'icloud')), 'Apple\'s extension is not shipped in the app')

  // a bad CRX is refused (wrong signature)
  { const bad = Buffer.from(CRX); bad[bad.length - 10] ^= 0xff; let e = null; try { ICloud.parseCrx(bad) } catch (x) { e = x } ok(e && /signature/.test(e.message), 'a CRX whose signature does not match is refused') }

  // ---- 2. the extension connects to the host: round trip, and the status follows the extension's pairing.
  // Electron runs the extension API layer in service workers only with its sandbox on; the suite runs with
  // --no-sandbox, so there the same code runs in the extension's popup page instead (the same port and handlers).
  const SW = !app.commandLine.hasSwitch('no-sandbox')
  const wake = async () => { if (SW) return null; const t = w.createTab(`chrome-extension://${ID}/popup.html`); await wait(1200); return t }
  console.log(SW ? 'worker mode (sandbox on)' : 'popup mode (--no-sandbox)')
  await wake()
  const hostLines = () => fs.existsSync(HOSTLOG) ? fs.readFileSync(HOSTLOG, 'utf8') : ''
  ok(!!(await until(() => /got \{"cmd":14,"from":"worker"\}/.test(hostLines()), 10000)), 'the extension reached the native host with connectNative (' + (SW ? 'from its worker' : 'from its popup') + ')')
  ok(hostLines().includes(`start ["chrome-extension://${ID}/"]`) && hostLines().includes('cwd=' + ROOT), 'the host got the extension origin as its argument and runs from its own folder')
  const st = await until(async () => { const s = ICloud.status(); return s.state === 'connected' && s }, 8000)
  ok(!!st, 'status: Connected once the extension is paired with the Mac: ' + JSON.stringify(ICloud.status()))

  // ---- 3. Settings, Passwords: the iCloud Passwords row
  const pw = w.createTab('lumen://passwords'); await wait(2500)
  const pj = s => pw.view.webContents.executeJavaScript(s)
  const row = await until(() => pj(`(() => { const e = document.querySelector('#icpw'); return e && !e.hidden && e.querySelector('#icpw-label') ? { label: e.querySelector('#icpw-label').textContent, on: e.querySelector('#icpw-on').checked, title: e.querySelector('.t').textContent } : null })()`), 6000)
  ok(row && row.title === 'iCloud Passwords' && row.on === true && row.label === 'Connected', 'Settings, Passwords shows iCloud Passwords, on, Connected: ' + JSON.stringify(row))

  // ---- 4. a round trip from the extension's own page (the toolbar popup's context): pieces, non-ASCII, order
  const page = w.createTab(`chrome-extension://${ID}/page.html`); await wait(2000)
  const ej = s => page.view.webContents.executeJavaScript(s)
  const rt = await ej(`new Promise(res => { const p = chrome.runtime.connectNative('com.apple.passwordmanager'); const got = []; p.onMessage.addListener(m => { got.push(m); if (got.length === 2) { res(got); p.disconnect() } }); p.postMessage({ hi: 'Grüße 鍵', big: 'x'.repeat(70000) }); p.postMessage({ hi: 2 }); setTimeout(() => res(got), 5000) })`).catch(e => ({ error: e.message }))
  ok(Array.isArray(rt) && rt.length === 2 && rt[0].echo.hi === 'Grüße 鍵' && rt[0].echo.big.length === 70000 && rt[0].text === 'Schlüssel 鍵' && rt[1].echo.hi === 2, 'connectNative round trip from the extension page: two messages, in order, split in pieces, UTF-8 and a 70 KB one: ' + JSON.stringify(rt).slice(0, 160))
  const one = await ej(`new Promise(res => chrome.runtime.sendNativeMessage('com.apple.passwordmanager', { once: true }, r => res(r || null)))`).catch(e => ({ error: e.message }))
  ok(one && one.echo && one.echo.once === true, 'sendNativeMessage: one message, one answer: ' + JSON.stringify(one))

  // ---- 5. the allowlist: other hosts are never started, even with a manifest that allows the extension
  const evil = await ej(`new Promise(res => { const p = chrome.runtime.connectNative('com.evil.host'); p.onDisconnect.addListener(() => res('closed')); p.postMessage({ x: 1 }); setTimeout(() => res('open'), 3000) })`).catch(e => 'error ' + e.message)
  ok(evil === 'closed' && !fs.existsSync(EVIL), 'a host that is not on the allowlist is refused and never started: ' + evil)
  const evil2 = await ej(`new Promise(res => chrome.runtime.sendNativeMessage('com.evil.host', {}, r => res(r === undefined ? 'nothing' : r)))`).catch(e => 'error ' + e.message)
  ok(evil2 === 'nothing' && !fs.existsSync(EVIL), 'sendNativeMessage to it gets nothing and starts nothing')
  ok(NM.allowed('com.apple.passwordmanager', ID) && !NM.allowed('com.apple.passwordmanager', 'aaaabbbbccccddddeeeeffffgggghhhh') && !NM.allowed('../../bin/sh', ID), 'Apple\'s host is only for iCloud Passwords; paths are never host names')
  ok(NM.findHost('com.evil.host', ID) === null, 'findHost never reads a manifest for a host off the allowlist')

  // ---- 6. the extension is a normal extension: listed, and the off switch sticks
  const list = await pj(`lumen.invoke('extensions')`)
  const mine = list.find(x => x.id === ID)
  ok(mine && mine.on === true && mine.builtin === true && mine.name === 'iCloud Passwords', 'listed in Extensions, on, marked Built in')
  const ext = w.createTab('lumen://extensions'); await wait(2200)
  const xj = s => ext.view.webContents.executeJavaScript(s)
  ok(await xj(`!!document.querySelector('[data-exton="${ID}"]') && document.querySelector('[data-exton="${ID}"]').checked`), 'its On switch shows in Extensions')
  await xj(`(() => { const c = document.querySelector('[data-exton="${ID}"]'); c.checked = false; c.dispatchEvent(new Event('change')) })()`)
  ok(!!(await until(() => !exts().getExtension(ID), 5000)), 'turning it off in Extensions unloads it')
  ok(require('../src/data').settings.get('icloudPasswords') === false, 'and the choice is saved')
  const alive = pid => { try { process.kill(pid, 0); return true } catch { return false } }
  const pids = [...hostLines().matchAll(/pid=(\d+)/g)].map(m => +m[1])
  ok(pids.length > 0 && !!(await until(() => NM.openPorts() === 0 && !pids.some(alive), 4000)), 'its native hosts are stopped with it (' + pids.length + ')')
  const before = asked.filter(u => u.startsWith('/crx?')).length
  ok((await ICloud.ensure()) === false && !exts().getExtension(ID), 'Lumen never turns it back on by itself (first-run check skips it)')
  ok(asked.filter(u => u.startsWith('/crx?')).length === before, 'and downloads nothing')
  require('../src/data').settings.flush()
  ok(JSON.parse(fs.readFileSync(path.join(ROOT, 'profile', 'settings.json'), 'utf8')).icloudPasswords === false, 'off is written to disk (survives a restart)')
  const offRow = await (async () => { await pw.view.webContents.reload(); await wait(2000); return pj(`({ on: document.querySelector('#icpw-on').checked, label: document.querySelector('#icpw-label').textContent })`) })()
  ok(offRow.on === false && offRow.label === 'Off', 'Settings shows it Off: ' + JSON.stringify(offRow))
  const listOff = await pj(`lumen.invoke('extensions')`)
  ok(listOff.some(x => x.id === ID && x.on === false), 'it stays listed in Extensions, off, so it can come back')
  // a native request while off starts nothing
  fs.rmSync(HOSTLOG, { force: true })

  // ---- 7. on again from the Settings switch: loads from disk, no new download, connects again
  await pj(`(() => { const c = document.querySelector('#icpw-on'); c.checked = true; c.dispatchEvent(new Event('change')) })()`)
  ok(!!(await until(() => exts().getExtension(ID), 6000)), 'turning it on in Settings loads it again')
  await wait(500); await wake()
  ok(asked.filter(u => u.startsWith('/crx?')).length === before, 'from disk, without downloading it again')
  ok(!!(await until(() => /got \{"cmd":14/.test(hostLines()), 8000)), 'and it reconnects to the host')
  ok(!!(await until(async () => (await pj(`document.querySelector('#icpw-label') && document.querySelector('#icpw-label').textContent`)) === 'Connected', 6000)), 'the Settings row updates to Connected by itself')

  // ---- 8. a helper that quits before answering (Apple refusing Lumen): marked, explained once, calmly
  writeManifest('com.apple.passwordmanager', ROOT + '/evil.js', [`chrome-extension://${ID}/`])
  fs.rmSync(EVIL, { force: true })
  await ej(`1`).catch(() => {})
  const page2 = w.createTab(`chrome-extension://${ID}/page.html`); await wait(1500)
  const e2 = s => page2.view.webContents.executeJavaScript(s)
  for (let i = 0; i < 2; i++) await e2(`new Promise(res => { const p = chrome.runtime.connectNative('com.apple.passwordmanager'); p.onDisconnect.addListener(() => res(1)); p.postMessage({ cmd: 14 }); setTimeout(() => res(0), 3000) })`).catch(() => {})
  ok(ICloud.status().state === 'blocked' && /did not let Lumen connect/.test(ICloud.status().label), 'a helper that closes at once twice is reported as blocked: ' + ICloud.status().label)
  ok(require('../src/data').settings.get('icloudBlockedShown') === true, 'and Lumen says so once')
  writeManifest('com.apple.passwordmanager', ROOT + '/host.js', [`chrome-extension://${ID}/`])
  // no manifest at all: Not available on this Mac
  fs.renameSync(`${ROOT}/hosts/com.apple.passwordmanager.json`, `${ROOT}/hosts/x.bak`)
  ok(ICloud.status().state === 'unavailable' && ICloud.status().label === 'Not available on this Mac', 'no Apple helper: Not available on this Mac')
  fs.renameSync(`${ROOT}/hosts/x.bak`, `${ROOT}/hosts/com.apple.passwordmanager.json`)

  // ---- 9. Remove keeps it off (it does not come back on the next start)
  await pj(`lumen.invoke('removeExtension', ${JSON.stringify(ID)})`)
  ok(!exts().getExtension(ID) && !fs.existsSync(path.join(ROOT, 'profile', 'Extensions', ID)), 'Remove takes it out')
  ok(require('../src/data').settings.get('icloudPasswords') === false && (await ICloud.ensure()) === false && !exts().getExtension(ID), 'and it stays out until turned back on')

  // ---- 10. the passkey sheet is gone: a WebAuthn request with no Lumen passkey opens nothing of Lumen's
  const site = w.createTab(`http://localhost:${port}/page`); await wait(2000)
  const sj = s => site.view.webContents.executeJavaScript(s)
  const d0 = dialogs, novaBefore = !!(L.__nova && L.__nova.dialogOpen && L.__nova.dialogOpen(w))
  const pend = sj(`navigator.credentials.get({ publicKey: { timeout: 2500, challenge: new Uint8Array(32), rpId: 'localhost', allowCredentials: [{ type: 'public-key', id: new Uint8Array([9, 9, 9]) }] } }).then(() => 'ok', e => e.name)`)
  await wait(900)
  ok(dialogs === d0 && L.__pkAsking.size === 0 && !novaBefore, 'a passkey request with no Lumen passkey opens no Lumen sheet')
  const res = await pend
  ok(res === 'NotAllowedError', 'it ends with NotAllowedError, so the site shows its other way to sign in (at once with no security key, 4.7.3): ' + res)
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.js'), 'utf8')
  ok(!/No passkey for \$\{rp\} is saved in Lumen/.test(src) && !/'Open in Safari'/.test(src), 'the sheet and its Open in Safari button are gone from the code')

  const log = fs.existsSync(ROOT + '/profile/lumen.log') ? fs.readFileSync(ROOT + '/profile/lumen.log', 'utf8') : ''
  ok(!/UNCAUGHT|UNHANDLED/.test(log), 'no uncaught errors')
  const line = fails ? `${fails} FAIL` : 'ALL PASS'; console.log(line); fs.appendFileSync(LOG, line + '\n')
  clearTimeout(guard); app.exit(fails ? 1 : 0)
})
