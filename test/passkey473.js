// 4.7.3, re-pointed in 4.7.4 ("LUMEN DOES NOT NEED ANY PASSKEYS IT WILL USE APPLE PASSWORDS"): Lumen keeps no
// passkeys, so every WebAuthn request on a Mac or Linux is answered without any Lumen UI. get() and create() reject
// at once with Chrome's NotAllowedError; passkey autofill (conditional mediation) stays pending without blocking the
// page; the platform authenticator checks say no; a security key (faked with LUMEN_FAKE_FIDO=1), or the hidden
// setting passkeySecurityKeyWait, still hands get() and create() to the browser's own WebAuthn with the site's timeout.
// Run: xvfb-run -a npx electron test/passkey473.js --no-sandbox   (log: /tmp/lumen-passkey473.log)
process.env.LUMEN_NATIVE_MENUS = '1'
const { app, dialog } = require('electron')
const http = require('http'), fs = require('fs')
app.setPath('userData', '/tmp/lumen-pk473-profile')
try { fs.rmSync('/tmp/lumen-pk473-profile', { recursive: true, force: true }) } catch {}
let dialogs = 0
dialog.showMessageBox = async () => { dialogs++; return { response: 0 } }
const L = require('../src/main.js')
const LOG = '/tmp/lumen-passkey473.log'; fs.writeFileSync(LOG, '')
let pass = 0, fail = 0
const ok = (c, m) => { const l = (c ? 'PASS ' : 'FAIL ') + m; c ? pass++ : fail++; console.log(l); fs.appendFileSync(LOG, l + '\n') }
const PORT = 48473, ORIGIN = 'http://localhost:' + PORT
http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end('<title>PK473</title><input id="u" autocomplete="username webauthn"><input id="plain">') }).listen(PORT)
const wait = ms => new Promise(r => setTimeout(r, ms))
const guard = setTimeout(() => { console.log('TIMEOUT'); fs.appendFileSync(LOG, 'FAIL timeout\n'); app.exit(1) }, 180000)
app.whenReady().then(async () => {
  await wait(4000)
  const w = L.windows[0]
  const t = w.createTab(ORIGIN + '/'); await wait(2500)
  const wc = t.view.webContents
  const js = s => wc.executeJavaScript(s).catch(e => ({ error: e.message }))
  const GET = (extra = '') => `navigator.credentials.get({ publicKey: { timeout: 1500, challenge: new Uint8Array(32), rpId: 'localhost'${extra} } }).then(() => ({ r: 'ok' }), e => ({ r: e.name, m: e.message }))`
  const CREATE = (extra = '') => `navigator.credentials.create({${extra} publicKey: { timeout: 1500, rp: { name: 'T' }, user: { id: new TextEncoder().encode('ada'), name: 'ada@test.com', displayName: 'Ada' }, challenge: new Uint8Array(32), pubKeyCredParams: [{ type: 'public-key', alg: -7 }] } }).then(() => ({ r: 'ok' }), e => ({ r: e.name, m: e.message }))`
  const timed = async s => { const t0 = Date.now(); const v = await js(s); return { ...v, ms: Date.now() - t0 } }
  const noLumenUI = () => dialogs === 0 && !(w._nova && w._nova.dialogState)
  delete process.env.LUMEN_FAKE_FIDO
  ok(L.D.settings.get('passkeySecurityKeyWait') !== true, 'the hidden setting is off by default')

  // 1. the platform authenticator checks: none, so well-behaved sites go straight to the password
  const checks = await js(`Promise.all([PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(), PublicKeyCredential.isConditionalMediationAvailable()])`)
  ok(Array.isArray(checks) && checks.join() === 'false,false', 'isUserVerifyingPlatformAuthenticatorAvailable() and isConditionalMediationAvailable() say false: ' + JSON.stringify(checks))
  const caps = await js(`PublicKeyCredential.getClientCapabilities ? PublicKeyCredential.getClientCapabilities() : { none: true }`)
  ok(caps.none || (caps.passkeyPlatformAuthenticator === false && caps.userVerifyingPlatformAuthenticator === false && caps.conditionalGet === false && caps.conditionalCreate === false), 'getClientCapabilities() claims no passkey authenticator and no passkey autofill: ' + JSON.stringify(caps))

  // 2. get(): rejected at once, like Chrome when the person cancels
  let v = await timed(GET())
  ok(v.r === 'NotAllowedError', 'get() rejects with NotAllowedError: ' + JSON.stringify(v))
  ok(v.ms < 1000, `in under a second, not the site's timeout: ${v.ms} ms`)
  ok(/^The operation either timed out or was not allowed/.test(v.m || ''), 'with Chrome\'s own message')
  v = await timed(GET(`, allowCredentials: [{ type: 'public-key', id: new Uint8Array([9,9,9]) }]`))
  ok(v.r === 'NotAllowedError' && v.ms < 1000, `a sign-in for a known account behaves the same: ${v.r} in ${v.ms} ms`)

  // 3. create(): rejected at once too, nothing saved, nothing shown
  v = await timed(CREATE())
  ok(v.r === 'NotAllowedError' && v.ms < 1000, `create() rejects with NotAllowedError at once: ${v.r} in ${v.ms} ms`)
  ok(/^The operation either timed out or was not allowed/.test(v.m || ''), 'with Chrome\'s own message too')
  v = await timed(CREATE(` mediation: 'conditional',`))
  ok(v.r === 'NotAllowedError' && v.ms < 1000, `an automatic (conditional) create is declined quietly: ${v.r}`)
  ok(noLumenUI(), 'and Lumen showed no sheet, dialog or menu for any of them')
  ok(!fs.existsSync(app.getPath('userData') + '/passkeys.json'), 'and saved no passkey')

  // a real scan (ioreg on a Mac, hidraw here) never holds the answer up
  { L.__fido._reset(); const t0 = Date.now(); const a = await L.__fido.attached(); ok(typeof a === 'boolean' && Date.now() - t0 < 400, `the security key check answers fast: ${a} in ${Date.now() - t0} ms`) }

  // 4. passkey autofill keeps waiting quietly, as in Chrome, and never blocks the page
  await js(`window.__c = null; window.__ac = new AbortController(); navigator.credentials.get({ mediation: 'conditional', signal: __ac.signal, publicKey: { challenge: new Uint8Array(32) } }).then(() => __c = 'ok', e => __c = e.name); 1`)
  await wait(2500)
  ok((await js(`__c`)) === null, 'passkey autofill stays pending')
  ok((await js(`(() => { const el = document.getElementById('u'); el.focus(); el.value = 'typed'; return document.activeElement === el && el.value })()`)) === 'typed', 'the page keeps working while it waits (focus and typing in the sign-in field)')
  await wait(500)
  ok((await js(`document.documentElement.lastElementChild.tagName`)) !== 'DIV' && noLumenUI(), 'and no Lumen menu shows under the passkey field')
  v = await timed(GET())
  ok(v.r === 'NotAllowedError' && v.ms < 1000, `a sign-in button while autofill waits still answers at once: ${v.r} in ${v.ms} ms`)
  await js(`__ac.abort(); 1`); await wait(300)
  ok((await js(`__c`)) === 'AbortError', 'autofill ends when the site aborts it')
  { const r = await js(`(() => { const ac = new AbortController(); ac.abort(); return navigator.credentials.get({ mediation: 'conditional', signal: ac.signal, publicKey: { challenge: new Uint8Array(32) } }).then(() => 'ok', e => e.name) })()`)
    ok(r === 'AbortError', 'an autofill request with an already-aborted signal rejects at once: ' + r) }

  // 5. the hidden setting brings back the hand-off and the site's timeout
  L.D.settings.set({ passkeySecurityKeyWait: true })
  v = await timed(GET(`, allowCredentials: [{ type: 'public-key', id: new Uint8Array([1,2,3]) }]`))
  ok(v.r === 'NotAllowedError' && v.ms >= 1000, `passkeySecurityKeyWait waits for the site's timeout again: ${v.r} after ${v.ms} ms`)
  L.D.settings.set({ passkeySecurityKeyWait: false })
  v = await timed(GET(`, allowCredentials: [{ type: 'public-key', id: new Uint8Array([1,2,3]) }]`))
  ok(v.r === 'NotAllowedError' && v.ms < 1000, `turned off, it answers at once again: ${v.ms} ms`)

  // 6. a security key attached (faked): get() and create() go to it and wait for the site's timeout (at most 30 s)
  process.env.LUMEN_FAKE_FIDO = '1'
  v = await timed(GET(`, allowCredentials: [{ type: 'public-key', id: new Uint8Array([1,2,3]) }]`))
  ok(v.r === 'NotAllowedError' && v.ms >= 1000, `with a security key attached get() waits for it: ${v.r} after ${v.ms} ms`)
  v = await timed(CREATE())
  ok(v.r !== 'ok' && v.ms >= 1000, `and create() is handed to it too: ${v.r} after ${v.ms} ms`)
  { const r = await timed(`(() => { const ac = new AbortController(); setTimeout(() => ac.abort(), 300); return navigator.credentials.get({ signal: ac.signal, publicKey: { timeout: 20000, challenge: new Uint8Array(32) } }).then(() => ({ r: 'ok' }), e => ({ r: e.name })) })()`)
    ok(r.r === 'AbortError' && r.ms < 3000, `the site can still cancel the hand-off: ${r.r} after ${r.ms} ms`) }
  ok(noLumenUI(), 'still with no Lumen UI')
  process.env.LUMEN_FAKE_FIDO = '0'
  v = await timed(GET(`, allowCredentials: [{ type: 'public-key', id: new Uint8Array([1,2,3]) }]`))
  ok(v.r === 'NotAllowedError' && v.ms < 1000, `unplugged, it answers at once: ${v.ms} ms`)
  delete process.env.LUMEN_FAKE_FIDO

  const log = fs.existsSync(app.getPath('userData') + '/lumen.log') ? fs.readFileSync(app.getPath('userData') + '/lumen.log', 'utf8') : ''
  ok(!/UNCAUGHT|UNHANDLED|passkey/i.test(log), 'nothing about passkeys, and no errors, in the log')
  clearTimeout(guard)
  const line = fail ? `${pass} pass, ${fail} fail` : 'ALL PASS'; console.log(line); fs.appendFileSync(LOG, line + '\n')
  app.exit(fail ? 1 : 0)
})
