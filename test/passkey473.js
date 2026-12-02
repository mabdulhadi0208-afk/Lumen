// 4.7.3: passkey sign-ins never spin. With no Lumen passkey for the site and no security key attached, get() rejects at
// once with Chrome's "cancelled" answer; passkey autofill (conditional mediation) keeps waiting quietly; Lumen's own
// passkeys work as before; a security key (faked here), or the hidden setting passkeySecurityKeyWait, brings back the
// hand-off to the browser's WebAuthn with the site's timeout.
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
  const timed = async s => { const t0 = Date.now(); const v = await js(s); return { ...v, ms: Date.now() - t0 } }
  delete process.env.LUMEN_FAKE_FIDO
  ok(L.D.settings.get('passkeySecurityKeyWait') !== true, 'the hidden setting is off by default')

  // 1. no Lumen passkey, no security key: rejected at once, like Chrome when the person cancels
  const d0 = dialogs
  let v = await timed(GET())
  ok(v.r === 'NotAllowedError', 'a passkey sign-in with no Lumen passkey rejects with NotAllowedError: ' + JSON.stringify(v))
  ok(v.ms < 1000, `in under a second, not the site's timeout: ${v.ms} ms`)
  ok(/^The operation either timed out or was not allowed/.test(v.m || ''), 'with Chrome\'s own message')
  v = await timed(GET(`, allowCredentials: [{ type: 'public-key', id: new Uint8Array([9,9,9]) }]`))
  ok(v.r === 'NotAllowedError' && v.ms < 1000, `a sign-in for a known account behaves the same: ${v.r} in ${v.ms} ms`)
  ok(dialogs === d0 && L.__pkAsking.size === 0, 'and Lumen showed no sheet')
  // a real scan (ioreg on a Mac, hidraw here) never holds the answer up
  { L.__fido._reset(); const t0 = Date.now(); const a = await L.__fido.attached(); ok(typeof a === 'boolean' && Date.now() - t0 < 400, `the security key check answers fast: ${a} in ${Date.now() - t0} ms`) }

  // 2. passkey autofill with no Lumen passkey keeps waiting quietly, as in Chrome
  await js(`window.__c = null; window.__ac = new AbortController(); navigator.credentials.get({ mediation: 'conditional', signal: __ac.signal, publicKey: { challenge: new Uint8Array(32) } }).then(() => __c = 'ok', e => __c = e.name); 1`)
  await wait(2500)
  ok((await js(`__c`)) === null, 'passkey autofill with no Lumen passkey stays pending')
  await js(`__ac.abort(); 1`); await wait(300)
  ok((await js(`__c`)) === 'AbortError', 'until the site aborts it')

  // 3. Lumen's own passkey still works
  const id = await js(`navigator.credentials.create({ publicKey: { rp: { name: 'T' }, user: { id: new TextEncoder().encode('ada'), name: 'ada@test.com', displayName: 'Ada' }, challenge: new Uint8Array(32), pubKeyCredParams: [{ type: 'public-key', alg: -7 }] } }).then(c => c.id, e => ({ error: e.name }))`)
  ok(typeof id === 'string', 'creating a Lumen passkey works: ' + JSON.stringify(id))
  v = await js(`navigator.credentials.get({ publicKey: { challenge: new Uint8Array(32), rpId: 'localhost' } }).then(c => ({ r: c.id, u: new TextDecoder().decode(c.response.userHandle), sig: c.response.signature.byteLength }), e => ({ r: e.name }))`)
  ok(v.r === id && v.u === 'ada' && v.sig > 0, 'and signing in with it works: ' + JSON.stringify(v))
  // an autofill request is answered by Lumen's passkey too
  await js(`window.__c = null; navigator.credentials.get({ mediation: 'conditional', publicKey: { challenge: new Uint8Array(32) } }).then(c => __c = c.id, e => __c = e.name); 1`)
  await wait(400)
  ok((await js(`__c`)) === null, 'autofill with a Lumen passkey waits for a pick')
  // a passkey from another account the site asks for (not in Lumen) still answers at once
  v = await timed(GET(`, allowCredentials: [{ type: 'public-key', id: new Uint8Array([7,7,7]) }]`))
  ok(v.r === 'NotAllowedError' && v.ms < 1000, `an account Lumen has no passkey for still answers at once: ${v.r} in ${v.ms} ms`)

  // 4. the hidden setting brings back the hand-off and the site's timeout
  L.D.settings.set({ passkeySecurityKeyWait: true })
  v = await timed(GET(`, allowCredentials: [{ type: 'public-key', id: new Uint8Array([1,2,3]) }]`))
  ok(v.r === 'NotAllowedError' && v.ms >= 1000, `passkeySecurityKeyWait waits for the site's timeout again: ${v.r} after ${v.ms} ms`)
  L.D.settings.set({ passkeySecurityKeyWait: false })
  v = await timed(GET(`, allowCredentials: [{ type: 'public-key', id: new Uint8Array([1,2,3]) }]`))
  ok(v.r === 'NotAllowedError' && v.ms < 1000, `turned off, it answers at once again: ${v.ms} ms`)

  // 5. a security key attached (faked): the request goes to it and waits for the site's timeout
  process.env.LUMEN_FAKE_FIDO = '1'
  v = await timed(GET(`, allowCredentials: [{ type: 'public-key', id: new Uint8Array([1,2,3]) }]`))
  ok(v.r === 'NotAllowedError' && v.ms >= 1000, `with a security key attached the request waits for it: ${v.r} after ${v.ms} ms`)
  process.env.LUMEN_FAKE_FIDO = '0'
  v = await timed(GET(`, allowCredentials: [{ type: 'public-key', id: new Uint8Array([1,2,3]) }]`))
  ok(v.r === 'NotAllowedError' && v.ms < 1000, `unplugged, it answers at once: ${v.ms} ms`)
  delete process.env.LUMEN_FAKE_FIDO

  const log = fs.existsSync(app.getPath('userData') + '/lumen.log') ? fs.readFileSync(app.getPath('userData') + '/lumen.log', 'utf8') : ''
  ok(!/passkey (create|sign-in|autofill) failed/.test(log), 'no passkey errors logged')
  clearTimeout(guard)
  const line = fail ? `${pass} pass, ${fail} fail` : 'ALL PASS'; console.log(line); fs.appendFileSync(LOG, line + '\n')
  app.exit(fail ? 1 : 0)
})
