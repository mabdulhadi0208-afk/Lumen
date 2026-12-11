// 4.7.4: Apple Passwords is Lumen's password manager. With iCloud Passwords connected (the icloudpw472 stand-ins: a
// fake Chrome Web Store serving a signed stand-in extension and a fake Apple helper that says it is paired), Lumen's
// own autofill menu, automatic fill, strong password offer and save prompt never appear, so a sign-in field shows one
// menu only, Apple's. Lumen's vault stays intact and takes over when iCloud Passwords is off, not available on this
// Mac, or blocked. Settings, Passwords leads with the iCloud Passwords card and its one line about passkeys.
// Run: xvfb-run -a npx electron test/applepw474.js --no-sandbox   (log: /tmp/lumen-applepw474.log)
const fs = require('fs'), http = require('http'), path = require('path'), crypto = require('crypto')
const { app, dialog, session } = require('electron')
const ROOT = '/tmp/lumen-applepw474'
fs.rmSync(ROOT, { recursive: true, force: true }); fs.mkdirSync(ROOT + '/hosts', { recursive: true })
app.setPath('userData', ROOT + '/profile')
const LOG = '/tmp/lumen-applepw474.log'; fs.writeFileSync(LOG, '')
let fails = 0; const ok = (c, m) => { const l = (c ? 'PASS ' : 'FAIL ') + m; console.log(l); fs.appendFileSync(LOG, l + '\n'); if (!c) fails++ }
const wait = ms => new Promise(r => setTimeout(r, ms))
const until = async (f, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { try { const v = await f(); if (v) return v } catch {} await wait(150) } return null }
const guard = setTimeout(() => { console.log('TIMEOUT'); fs.appendFileSync(LOG, 'FAIL timeout\n'); app.exit(1) }, 200000)

// ---- the stand-in iCloud Passwords extension, signed like the Web Store signs (as in icloudpw472)
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 })
const KEY = publicKey.export({ type: 'spki', format: 'der' })
const ID = crypto.createHash('sha256').update(KEY).digest('hex').slice(0, 32).split('').map(c => String.fromCharCode(97 + parseInt(c, 16))).join('')
process.env.LUMEN_ICLOUD_EXT_ID = ID
process.env.LUMEN_ICLOUD_ANY_OS = '1'
process.env.LUMEN_NM_HOST_DIRS = ROOT + '/hosts'
process.env.LUMEN_NATIVE_MENUS = '1'
let dialogs = 0; dialog.showMessageBox = async () => { dialogs++; return { response: 0 } }
const BG = `
function connect() {
  const port = chrome.runtime.connectNative('com.apple.passwordmanager')
  chrome.action.setIcon({ path: { 16: 'images/PasswordsToolbarUnpaired_icon16.png' } })
  port.onMessage.addListener(m => { if (m && m.paired) chrome.action.setIcon({ path: { 16: 'images/PasswordsToolbar_icon16.png' } }) })
  port.postMessage({ cmd: 14 })
}
connect()
`
const MANIFEST = { name: 'iCloud Passwords', version: '3.4.0', manifest_version: 3, description: 'Stand-in for the test.', permissions: ['nativeMessaging', 'storage'], background: { service_worker: 'bg.js' }, action: { default_title: 'iCloud Passwords', default_popup: 'popup.html' }, icons: {} }
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
function zipOf(files) { const AdmZip = require('adm-zip'); const z = new AdmZip(); for (const [n, c] of Object.entries(files)) z.addFile(n, Buffer.from(c)); return z.toBuffer() }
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
const CRX = crx3(zipOf({ 'manifest.json': JSON.stringify(MANIFEST), 'bg.js': BG, 'popup.html': '<!doctype html><meta charset="utf-8"><body>popup<script src="bg.js"></script></body>',
  'images/PasswordsToolbar_icon16.png': PNG, 'images/PasswordsToolbarUnpaired_icon16.png': PNG }))
// the fake Apple helper: answers every message, paired
fs.writeFileSync(ROOT + '/host.js', `#!/usr/bin/env node
let buf = Buffer.alloc(0)
const send = m => { const b = Buffer.from(JSON.stringify(m)); const h = Buffer.alloc(4); h.writeUInt32LE(b.length); process.stdout.write(Buffer.concat([h, b])) }
process.stdin.on('data', d => { buf = Buffer.concat([buf, d]); while (buf.length >= 4) { const len = buf.readUInt32LE(0); if (buf.length < 4 + len) break; buf = buf.subarray(4 + len); send({ paired: true }) } })
process.stdin.on('end', () => process.exit(0))
`)
fs.chmodSync(ROOT + '/host.js', 0o755)
const HOSTJSON = `${ROOT}/hosts/com.apple.passwordmanager.json`
fs.writeFileSync(HOSTJSON, JSON.stringify({ name: 'com.apple.passwordmanager', description: 'test', path: ROOT + '/host.js', type: 'stdio', allowed_origins: [`chrome-extension://${ID}/`] }))

// ---- the sites: a sign-in form and a sign-up form
const LOGIN = `<title>Sign in</title><form id="f" action="/done" method="post"><input name="email" type="email" autocomplete="username" style="position:absolute;left:40px;top:40px;width:300px;height:30px">
<input name="pw" type="password" autocomplete="current-password" style="position:absolute;left:40px;top:90px;width:300px;height:30px"><button id="go" style="position:absolute;left:40px;top:140px">Sign in</button></form>
<script>document.getElementById('f').onsubmit = e => e.preventDefault()</script>`
const SIGNUP = `<title>Sign up</title><form><input name="email" type="email" style="position:absolute;left:40px;top:40px;width:300px">
<input name="pw" type="password" autocomplete="new-password" style="position:absolute;left:40px;top:90px;width:300px"><input name="pw2" type="password" autocomplete="new-password" style="position:absolute;left:40px;top:140px;width:300px"></form>`
const srv = http.createServer((q, r) => {
  if (q.url.startsWith('/crx?')) { r.writeHead(200, { 'content-type': 'application/x-chrome-extension' }); r.end(CRX); return }
  r.writeHead(200, { 'content-type': 'text/html' }); r.end(q.url.startsWith('/signup') ? SIGNUP : LOGIN)
}).listen(0, '127.0.0.1')
srv.on('listening', () => { process.env.LUMEN_CRX_URL = `http://127.0.0.1:${srv.address().port}/crx` })

const L = require('../src/main.js')
const ICloud = require('../src/icloudpw')
app.on('window-all-closed', () => {})

app.whenReady().then(async () => {
  const w = await until(() => L.windows[0], 10000)
  const ses = () => session.fromPartition('persist:lumen')
  const exts = () => { const s = ses(); return s.extensions || s }
  await wait(2500)
  await w.ui.webContents.executeJavaScript(`document.querySelector('#intro .skip') && document.querySelector('#intro .skip').click()`).catch(() => {})
  const prompts = []
  const send = w.send.bind(w); w.send = (ch, d) => { if (ch === 'prompt' && d && d.kind === 'password') prompts.push(d); return send(ch, d) }
  const SITE = `http://127.0.0.1:${srv.address().port}`
  L.D.savePassword(SITE, 'ada@example.com', 'lumen-pw-one'); L.D.savePassword(SITE, 'ben@example.com', 'lumen-pw-two')
  const vaultBefore = JSON.stringify(L.D.passwords.get())

  // ---- 1. iCloud Passwords connected (the extension in its popup page: Electron runs extension workers only with
  // its sandbox on, see icloudpw472)
  ok(!!(await until(() => exts().getExtension(ID), 15000)), 'iCloud Passwords is installed and on')
  if (app.commandLine.hasSwitch('no-sandbox')) { w.createTab(`chrome-extension://${ID}/popup.html`); await wait(1200) }
  ok(!!(await until(() => ICloud.status().state === 'connected', 10000)), 'status: Connected: ' + ICloud.status().state)
  ok(ICloud.fillsLogins() === true && ICloud.status().fills === true, 'so Apple\'s menu owns the sign-in fields')

  const tab = w.createTab(SITE + '/login', { active: true }); await wait(2500)
  const wc = tab.view.webContents
  const js = s => wc.executeJavaScript(s).catch(e => ({ error: e.message }))
  const lumenMenu = () => js(`document.documentElement.lastElementChild.tagName === 'DIV' && !!document.documentElement.lastElementChild.style.zIndex`)
  const focusPw = () => js(`(() => { const el = document.querySelector('input[name=pw]'); el.blur(); el.focus(); el.dispatchEvent(new FocusEvent('focusin', { bubbles: true })); return 1 })()`)
  const submit = (u, p) => js(`(() => { document.querySelector('input[name=email]').value = '${u}'; document.querySelector('input[name=pw]').value = '${p}'; document.getElementById('go').click(); return 1 })()`)
  await focusPw(); await wait(900)
  ok((await lumenMenu()) === false, 'connected: no Lumen autofill menu under the password field')
  ok((await js(`document.querySelector('input[name=pw]').value`)) === '', 'and Lumen does not fill the field by itself')
  await js(`(() => { const el = document.querySelector('input[name=email]'); el.focus(); el.dispatchEvent(new FocusEvent('focusin', { bubbles: true })); return 1 })()`); await wait(700)
  ok((await lumenMenu()) === false, 'nor under the username field')
  await submit('cara@example.com', 'brand-new-secret'); await wait(1200)
  ok(prompts.length === 0, 'connected: signing in with a new password brings no Lumen save prompt')
  await wc.loadURL(SITE + '/signup'); await wait(1500)
  await js(`(() => { const el = document.querySelector('input[name=pw]'); el.focus(); el.dispatchEvent(new FocusEvent('focusin', { bubbles: true })); return 1 })()`); await wait(900)
  ok((await lumenMenu()) === false, 'connected: no Lumen strong password offer on a sign-up form')
  ok(JSON.stringify(L.D.passwords.get()) === vaultBefore, 'Lumen\'s own saved passwords are kept as they were')
  ok(dialogs === 0, 'and no dialog of any kind')

  // still waiting for the code from the Mac: Apple's menu is already in the field, so Lumen stays out of it too
  ICloud._state().paired = false
  ok(ICloud.status().state === 'needs-code' && ICloud.fillsLogins() === true, 'waiting for the Mac\'s code: Lumen still stands by')
  ICloud._state().paired = true

  // ---- 2. Settings, Passwords leads with iCloud Passwords
  const pw = w.createTab('lumen://passwords'); await wait(2500)
  const pj = s => pw.view.webContents.executeJavaScript(s)
  const page = await until(() => pj(`(() => {
    const m = document.querySelector('#main'), ic = document.querySelector('#icpw'), sec = document.querySelector('#pwsec'), gl = m.querySelector('.glance'), list = document.querySelector('#list')
    if (!ic || ic.hidden || !document.querySelector('#icpw-label')) return null
    const before = (a, b) => !!(a && b && (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING))
    return { lead: m.querySelector('.lead').textContent, first: before(ic, sec) && before(sec, gl) && before(gl, list) && [...m.querySelectorAll('.card')][0] === ic,
      note: (document.querySelector('#icpw-note') || {}).textContent, pill: document.querySelector('#pwsec-pill').textContent, role: sec.dataset.role, d: document.querySelector('#pwsec-d').textContent,
      label: document.querySelector('#icpw-label').textContent, text: m.innerText, rows: document.querySelectorAll('#list [data-id]').length }
  })()`), 6000)
  ok(page && /^Apple Passwords is Lumen's password manager/.test(page.lead), 'the page opens with Apple Passwords: ' + (page && page.lead))
  ok(page && page.first, 'the iCloud Passwords card comes first, then Lumen\'s own passwords, then their list')
  ok(page && page.label === 'Connected', 'it shows Connected')
  ok(page && page.note === 'Passkeys are not used in Lumen; sites offer your password, filled by Apple Passwords.', 'with the one plain line about passkeys: ' + (page && page.note))
  ok(page && (page.text.match(/passkey/gi) || []).length === 1, 'and no other mention of passkeys on the page')
  ok(page && page.pill === 'Standing by' && page.role === 'standby' && /does not fill these or offer to save/.test(page.d), 'Lumen\'s own passwords say they are standing by: ' + (page && page.pill))
  ok(page && page.rows === 2, 'and are still listed, both of them')
  await wait(300)

  // ---- 3. iCloud Passwords off: Lumen's own vault takes over
  await pj(`(() => { const c = document.querySelector('#icpw-on'); c.checked = false; c.dispatchEvent(new Event('change')) })()`)
  ok(!!(await until(() => !exts().getExtension(ID), 6000)) && ICloud.fillsLogins() === false, 'turned off: Lumen\'s own passwords are back in use')
  ok(!!(await until(async () => (await pj(`document.querySelector('#pwsec-pill').textContent`)) === 'In use', 5000)), 'Settings says so (In use)')
  ok(/iCloud Passwords is off/.test(await pj(`document.querySelector('#pwsec-d').textContent`)), 'and why')
  w.activate(tab.id); await wait(400)
  await wc.loadURL(SITE + '/login'); await wait(1800)
  await focusPw(); await wait(900)
  ok((await lumenMenu()) === true, 'off: Lumen\'s autofill menu shows under the password field')
  await js(`document.activeElement.blur(); 1`); await wait(300)
  prompts.length = 0
  await submit('cara@example.com', 'brand-new-secret'); await wait(1200)
  ok(prompts.length === 1 && /Save password for cara@example.com/.test(prompts[0].text), 'off: a new password brings Lumen\'s save prompt: ' + JSON.stringify(prompts.map(p => p.text)))
  await wc.loadURL(SITE + '/signup'); await wait(1500)
  await js(`(() => { const el = document.querySelector('input[name=pw]'); el.focus(); el.dispatchEvent(new FocusEvent('focusin', { bubbles: true })); return 1 })()`); await wait(900)
  ok((await lumenMenu()) === true, 'off: the strong password offer is back on sign-up forms')

  // ---- 4. on, but Apple's helper is not on this Mac: Lumen's vault again
  await ICloud.setEnabled(true)
  w.activate(tab.id); await wait(400)
  fs.renameSync(HOSTJSON, HOSTJSON + '.bak')
  ok(ICloud.status().state === 'unavailable' && ICloud.fillsLogins() === false, 'not available on this Mac: Lumen\'s own passwords are in use')
  await wc.loadURL(SITE + '/login'); await wait(1800)
  await focusPw(); await wait(900)
  ok((await lumenMenu()) === true, 'and their menu shows')
  await pw.view.webContents.reload(); await wait(2200)
  ok(/not available on this Mac/.test(await pj(`document.querySelector('#pwsec-d').textContent`)), 'Settings says iCloud Passwords is not available on this Mac')
  fs.renameSync(HOSTJSON + '.bak', HOSTJSON)
  ICloud._state().blocked = true
  ok(ICloud.status().state === 'blocked' && ICloud.fillsLogins() === false, 'blocked by macOS: Lumen\'s own passwords stay in use')
  ICloud._state().blocked = false

  const log = fs.existsSync(ROOT + '/profile/lumen.log') ? fs.readFileSync(ROOT + '/profile/lumen.log', 'utf8') : ''
  ok(!/UNCAUGHT|UNHANDLED/.test(log), 'no uncaught errors')
  const line = fails ? `${fails} FAIL` : 'ALL PASS'; console.log(line); fs.appendFileSync(LOG, line + '\n')
  clearTimeout(guard); app.exit(fails ? 1 : 0)
})
