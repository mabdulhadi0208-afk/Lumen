// Passkeys on real sites, re-pointed in 4.7.4: Lumen keeps no passkeys, so a sign-in page built the way real sites
// build them (feature checks first, passkey autofill if offered, a "Sign in with a passkey" button that falls back to
// the password) ends up on its password form at once, with nothing of Lumen's on screen.
// Run: xvfb-run -a npx electron test/passkeys2.js --no-sandbox   (log: /tmp/lumen-passkeys2.log)
process.env.LUMEN_NATIVE_MENUS = '1'
const { app, dialog } = require('electron')
const http = require('http'), fs = require('fs')
fs.rmSync('/tmp/lumen-pk2-profile', { recursive: true, force: true }); app.setPath('userData', '/tmp/lumen-pk2-profile')
let dialogs = 0
dialog.showMessageBox = async () => { dialogs++; return { response: 0 } }
const L = require('../src/main.js')
const LOG = '/tmp/lumen-passkeys2.log'; fs.writeFileSync(LOG, '')
let pass = 0, fail = 0
const ok = (c, m) => { const l = (c ? 'PASS ' : 'FAIL ') + m; c ? pass++ : fail++; console.log(l); fs.appendFileSync(LOG, l + '\n') }
const PORT = 48126, ORIGIN = 'http://localhost:' + PORT
// a sign-in page like the big sites': passkey first when the browser says it can, the password otherwise
const PAGE = `<title>PK2</title>
<form id="f"><input id="u" autocomplete="username webauthn" style="position:absolute;left:40px;top:40px;width:300px;height:30px">
<input id="pw" type="password" autocomplete="current-password" hidden style="position:absolute;left:40px;top:90px;width:300px;height:30px"></form>
<button id="pk" style="position:absolute;left:40px;top:140px">Sign in with a passkey</button>
<script>
  window.flow = { offered: null, autofill: 'not started', button: null, shown: 'username' }
  const showPassword = why => { document.getElementById('pw').hidden = false; flow.shown = 'password'; flow.why = why }
  ;(async () => {
    const uvpa = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
    const cma = await PublicKeyCredential.isConditionalMediationAvailable()
    flow.offered = { uvpa, cma }
    if (cma) { flow.autofill = 'waiting'; navigator.credentials.get({ mediation: 'conditional', publicKey: { challenge: new Uint8Array(32) } }).then(() => flow.autofill = 'signed in', e => flow.autofill = e.name) }
    if (!uvpa) showPassword('no platform authenticator')
  })()
  document.getElementById('pk').onclick = () => {
    const t0 = performance.now()
    navigator.credentials.get({ publicKey: { challenge: new Uint8Array(32), timeout: 60000, rpId: 'localhost', userVerification: 'required' } })
      .then(() => flow.button = { r: 'ok' }, e => { flow.button = { r: e.name, ms: Math.round(performance.now() - t0) }; showPassword('passkey refused') })
  }
</script>`
http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(PAGE) }).listen(PORT)
const wait = ms => new Promise(r => setTimeout(r, ms))
const guard = setTimeout(() => { console.log('TIMEOUT'); fs.appendFileSync(LOG, 'FAIL timeout\n'); app.exit(1) }, 150000)
app.whenReady().then(async () => {
  await wait(4000)
  const w = L.windows[0]
  await w.ui.webContents.executeJavaScript(`document.querySelector('#intro .skip') && document.querySelector('#intro .skip').click()`).catch(() => {})
  const t = w.createTab(ORIGIN + '/'); await wait(2500)
  const wc = t.view.webContents
  const js = s => wc.executeJavaScript(s).catch(e => ({ error: e.message }))
  const noLumenUI = async () => dialogs === 0 && !(w._nova && w._nova.dialogState) && (await js(`document.documentElement.lastElementChild.tagName`)) !== 'DIV'

  // the page's own feature checks
  const f = await js(`flow`)
  ok(f.offered && f.offered.uvpa === false && f.offered.cma === false, 'the site learns there is no passkey authenticator and no passkey autofill: ' + JSON.stringify(f.offered))
  ok(f.autofill === 'not started', 'so it never starts passkey autofill')
  ok(f.shown === 'password', 'and goes straight to its password field: ' + f.why)
  // its "Sign in with a passkey" button anyway: refused at once, so the site falls back to the password
  await js(`document.getElementById('pk').click(); 1`); await wait(400)
  const b = await js(`flow.button`)
  ok(b && b.r === 'NotAllowedError' && b.ms < 300, 'the passkey button is refused at once with NotAllowedError (no spinning): ' + JSON.stringify(b))
  ok(await noLumenUI(), 'nothing of Lumen\'s shows: no sheet, no dialog, no menu')

  // a site that starts passkey autofill without checking: it waits quietly and the page carries on
  await js(`window.__r = null; window.__ac = new AbortController(); navigator.credentials.get({ mediation: 'conditional', signal: __ac.signal, publicKey: { challenge: new Uint8Array(32) } }).then(() => __r = 'ok', e => __r = e.name); 1`)
  await wait(600)
  ok((await js(`__r`)) === null, 'autofill started anyway waits quietly')
  const focus = id => js(`(() => { const el = document.getElementById('${id}'); el.focus(); el.dispatchEvent(new FocusEvent('focusin', { bubbles: true })); return 1 })()`)
  await focus('u'); await wait(700)
  ok(await noLumenUI(), 'focusing the passkey field shows no Lumen menu')
  ok((await js(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })) ? 'passed' : 'taken'`)) === 'passed', 'and Lumen takes no keys from the field')
  await js(`__ac.abort(); 1`); await wait(300)
  ok((await js(`__r`)) === 'AbortError', 'aborting it rejects it: ' + JSON.stringify(await js(`__r`)))

  // the API still looks and behaves like Chrome's
  ok(await js(`CredentialsContainer.prototype.get.toString() === 'function get() { [native code] }' && navigator.credentials.create.name === 'create' && PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable.toString().includes('[native code]')`), 'the patched methods look native')
  ok(await js(`!('__lumenWebAuthn' in window) && !('__lumenPasskeys' in window)`), 'no Lumen object is left on the page')
  ok((await js(`navigator.credentials.get({ publicKey: {} }).then(() => 'ok', e => e.name)`)) === 'TypeError', 'a request with no challenge is a TypeError, like Chrome')
  ok((await js(`CredentialsContainer.prototype.get.call(navigator.credentials, { publicKey: { challenge: new Uint8Array(8) } }).then(() => 'ok', e => e.name)`)) === 'NotAllowedError', 'CredentialsContainer.prototype.get called directly is answered the same')
  { const r = await js(`navigator.credentials.get({ password: true }).then(c => c === null ? 'null' : typeof c, e => 'error ' + e.name)`); ok(r !== 'error NotAllowedError' && typeof r === 'string', 'requests that are not WebAuthn still go to the browser (Electron answers them itself): ' + r) }

  const log = fs.existsSync(app.getPath('userData') + '/lumen.log') ? fs.readFileSync(app.getPath('userData') + '/lumen.log', 'utf8') : ''
  ok(!/passkey|UNCAUGHT|UNHANDLED/i.test(log), 'no passkey lines or errors in the log')
  clearTimeout(guard)
  const line = fail ? `${pass} pass, ${fail} fail` : 'ALL PASS'; console.log(line); fs.appendFileSync(LOG, line + '\n')
  app.exit(fail ? 1 : 0)
})
