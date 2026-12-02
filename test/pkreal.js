// A real passkey site (webauthn.io), re-pointed in 4.7.4: Lumen keeps no passkeys, so the site is told there is no
// passkey authenticator, and its Register and Authenticate buttons are refused at once with no Lumen UI.
// Run: xvfb-run -a npx electron test/pkreal.js --no-sandbox   (needs network access to webauthn.io; log: /tmp/lumen-pkreal.log)
process.env.LUMEN_NATIVE_MENUS = '1'
const { app, dialog } = require('electron'), fs = require('fs')
fs.rmSync('/tmp/lumen-pkreal', { recursive: true, force: true }); app.setPath('userData', '/tmp/lumen-pkreal')
let asked = 0; dialog.showMessageBox = async () => { asked++; return { response: 0 } }
const L = require('../src/main.js')
const LOG = '/tmp/lumen-pkreal.log'; fs.writeFileSync(LOG, '')
let fails = 0; const ok = (c, m) => { const l = (c ? 'PASS ' : 'FAIL ') + m; console.log(l); fs.appendFileSync(LOG, l + '\n'); if (!c) fails++ }
const wait = ms => new Promise(r => setTimeout(r, ms))
app.whenReady().then(async () => {
  await wait(4000); const w = L.windows[0]
  await w.ui.webContents.executeJavaScript(`document.querySelector('#intro .skip') && document.querySelector('#intro .skip').click()`).catch(() => {})
  const t = w.createTab('https://webauthn.io/', { active: true })
  const wc = t.view.webContents, logs = []
  wc.on('console-message', (e) => logs.push((e.level || '') + ' ' + (e.message || '')))
  for (let i = 0; i < 40 && !(await wc.executeJavaScript(`!!document.querySelector('#input-email')`).catch(() => false)); i++) await wait(500)
  const user = 'lumen' + Date.now().toString(36)
  await wc.executeJavaScript(`(() => { const i = document.querySelector('#input-email'); i.focus(); i.value = '${user}'; i.dispatchEvent(new Event('input', { bubbles: true })); return true })()`)
  const caps = await wc.executeJavaScript(`Promise.all([PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(), PublicKeyCredential.isConditionalMediationAvailable()]).then(a => a.join())`).catch(e => e.message)
  ok(caps === 'false,false', 'webauthn.io is told there is no passkey authenticator and no passkey autofill: ' + caps)
  // 4.7.4: Lumen keeps no passkeys: registering and signing in are refused at once, and Lumen shows nothing
  for (const btn of ['#register-button', '#login-button']) {
    // sign in with no username: a discoverable credential request, as "Sign in with a passkey" buttons make
    if (btn === '#login-button') await wc.executeJavaScript(`(() => { const i = document.querySelector('#input-email'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); return true })()`)
    const t0 = Date.now()
    await wc.executeJavaScript(`document.querySelector('${btn}').click(); true`)
    let msg = ''
    for (let i = 0; i < 20 && !/Success|error|fail|not allowed|cancel/i.test(msg); i++) { await wait(250); msg = await wc.executeJavaScript(`[...document.querySelectorAll('.alert, [role=alert], .toast, #alert, .text-success, .text-danger')].map(e => e.innerText).join(' | ')`).catch(() => '') }
    ok(!/Success/i.test(msg) && /error|fail|not allowed|cancel/i.test(msg) && Date.now() - t0 < 4000, `${btn}: webauthn.io reports the refusal at once (${Date.now() - t0} ms): ` + msg.slice(0, 160))
    await wc.executeJavaScript(`document.querySelectorAll('.alert, [role=alert], .toast').forEach(e => e.remove()); true`).catch(() => {})
  }
  ok(asked === 0 && !(w._nova && w._nova.dialogState), 'and Lumen showed no sheet or dialog')
  try { fs.writeFileSync('/tmp/lumen-pkreal.png', (await wc.capturePage()).toPNG()) } catch {}
  if (fails) console.log('page console:\n' + logs.slice(-15).join('\n'))
  console.log(fails ? `PKREAL ${fails} FAILED` : 'PKREAL ALL PASS'); app.exit(fails ? 1 : 0)
})
