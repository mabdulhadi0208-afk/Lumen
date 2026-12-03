// 4.4.23 passkeys end to end, re-pointed in 4.7.4: Lumen keeps no passkeys, and every place a site can ask for one
// gets the same quick, quiet answer. Covers the real libraries sites use (SimpleWebAuthn browser, @github/webauthn-json),
// iframes (same-origin, cross-origin with and without permission, about:blank), a sign-in popup and a strict CSP:
// no platform authenticator, no passkey autofill, get() and create() refused at once with NotAllowedError and no
// Lumen UI; with a security key attached (LUMEN_FAKE_FIDO=1) the request is handed to it where the frame may use
// WebAuthn. The vault part (4.4.23) now runs on passwords: they survive a change of the system key (safeStorage) and a
// restart, locked ones are kept, never wiped by sync, and open again after Always Allow.
// Run: xvfb-run -a npx electron test/passkeys4423.js --no-sandbox   (log: /tmp/lumen-passkeys4423.log)
const PROFILE = '/tmp/lumen-pk4423', ESCROW = '/tmp/lumen-pk4423-escrow'
const phase2 = process.argv.includes('--phase2')
process.env.LUMEN_NATIVE_MENUS = '1'
const { app, dialog, webContents } = require('electron')
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), { spawn } = require('child_process')
if (!phase2) { fs.rmSync(PROFILE, { recursive: true, force: true }); fs.rmSync(ESCROW, { recursive: true, force: true }) }
app.setPath('userData', PROFILE)
let dialogs = 0; dialog.showMessageBox = async () => { dialogs++; return { response: 0 } }
const L = require('../src/main.js')
// a test machine without a system keyring (Linux under xvfb) gets a stand-in system key, the way a Mac's Keychain
// works; it is derived from a fixed name so the restart phase opens the same vault
{ const es = require('electron').safeStorage; let avail = false; try { avail = es.isEncryptionAvailable() } catch {}
  if (!avail) { const k = crypto.createHash('sha256').update('lumen test machine system key').digest()
    require('../src/vault.js')._test.setSafeStorage({ isEncryptionAvailable: () => true,
      encryptString: x => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', k, iv); const ct = Buffer.concat([c.update(x, 'utf8'), c.final()]); return Buffer.concat([iv, c.getAuthTag(), ct]) },
      decryptString: b => { const d = crypto.createDecipheriv('aes-256-gcm', k, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8') } }) } }
const LOG = '/tmp/lumen-passkeys4423.log'; if (!phase2) fs.writeFileSync(LOG, '')
let pass = 0, fail = 0
const ok = (c, m) => { const l = (c ? 'PASS ' : 'FAIL ') + (phase2 ? '[restart] ' : '') + m; c ? pass++ : fail++; console.log(l); fs.appendFileSync(LOG, l + '\n') }
const wait = ms => new Promise(r => setTimeout(r, ms))
const b64u = b => Buffer.from(b).toString('base64url')
const sha = b => crypto.createHash('sha256').update(b).digest()
const guard = setTimeout(() => { console.log('TIMEOUT'); fs.appendFileSync(LOG, 'FAIL timeout\n'); app.exit(1) }, phase2 ? 60000 : 200000)

// ---------------------------------------------------------------- the relying party (options only: nothing succeeds)
const PORT = 48443
const RPID = 'a.localhost', ORIGIN = `http://${RPID}:${PORT}`, XORIGIN = `http://b.localhost:${PORT}`
const FIX = path.join(__dirname, 'fixtures', 'webauthn')
// T.try(kind, opts): runs get() or create() and says how it ended and how long it took
const HELPERS = `<script>
  window.T = {
    get: u => fetch(u).then(r => r.json()),
    try: (kind, opts, W = window) => { const t0 = performance.now(); return W.navigator.credentials[kind](opts).then(() => ({ r: 'ok' }), e => ({ r: e.name, m: e.message })).then(x => ({ ...x, ms: Math.round(performance.now() - t0) })) },
    checks: (W = window) => Promise.all([W.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(), W.PublicKeyCredential.isConditionalMediationAvailable()]).then(a => a.join()),
    reg: () => ({ rp: { name: 'RP' }, user: { id: new Uint8Array(16), name: 'ada@test.com', displayName: 'Ada' }, challenge: new Uint8Array(32), pubKeyCredParams: [{ type: 'public-key', alg: -7 }], timeout: 1500 }),
    auth: () => ({ challenge: new Uint8Array(32), timeout: 1500 }),
  }
</script>`
const srv = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x')
  const json = o => { r.setHeader('content-type', 'application/json'); r.setHeader('access-control-allow-origin', '*'); r.end(JSON.stringify(o)) }
  if (u.pathname === '/reg-options') return json({ challenge: b64u(crypto.randomBytes(32)), rp: { name: 'Test RP', id: RPID }, user: { id: b64u(crypto.randomBytes(16)), name: 'ada@test.com', displayName: 'Ada' },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], timeout: 60000, attestation: 'none', authenticatorSelection: { residentKey: 'required', userVerification: 'preferred', authenticatorAttachment: 'platform' }, extensions: { credProps: true } })
  if (u.pathname === '/auth-options') return json({ challenge: b64u(crypto.randomBytes(32)), rpId: RPID, timeout: 60000, userVerification: 'preferred', allowCredentials: [] })
  if (u.pathname.startsWith('/lib/')) { r.setHeader('content-type', 'text/javascript'); return r.end(fs.readFileSync(path.join(FIX, path.basename(u.pathname)))) }
  r.setHeader('content-type', 'text/html')
  if (u.pathname === '/csp') r.setHeader('content-security-policy', "default-src 'self'; script-src 'self' 'unsafe-inline'; frame-src 'none'")
  if (u.pathname === '/frame' || u.pathname === '/popup' || u.pathname === '/csp') return r.end(`<title>${u.pathname.slice(1)}</title>${HELPERS}<input id=u autocomplete="username webauthn">`)
  r.end(`<title>RP</title>${HELPERS}<script src="/lib/simplewebauthn-browser-14.0.0.umd.min.js"></script><script src="/lib/webauthn-json-2.1.1.browser-global.js"></script>
    <input id=u autocomplete="username webauthn" style="position:absolute;left:40px;top:40px;width:300px;height:30px">
    <iframe id=same src="/frame"></iframe>
    <iframe id=xok src="${XORIGIN}/frame" allow="publickey-credentials-get *; publickey-credentials-create *"></iframe>
    <iframe id=xno src="${XORIGIN}/frame?no"></iframe>`)
}).listen(PORT)

const quick = (x, what) => ok(x && x.r === 'NotAllowedError' && x.ms < 1000, `${what}: refused at once with NotAllowedError (${x && x.r}, ${x && x.ms} ms)`)
const noLumenUI = w => dialogs === 0 && !(w._nova && w._nova.dialogState)

app.whenReady().then(async () => {
  await wait(3500)
  const w = L.windows[0]
  await w.ui.webContents.executeJavaScript(`document.querySelector('#intro .skip') && document.querySelector('#intro .skip').click()`).catch(() => {})
  if (phase2) return restartPhase(w)
  delete process.env.LUMEN_FAKE_FIDO
  const t = w.createTab(ORIGIN + '/'); await wait(3000)
  const wc = t.view.webContents
  const js = s => wc.executeJavaScript(s).catch(e => ({ error: e.message }))

  // ---- the top page
  ok((await js(`T.checks()`)) === 'false,false', 'no platform authenticator and no passkey autofill on the page')
  quick(await js(`T.try('create', { publicKey: T.reg() })`), 'create()')
  quick(await js(`T.try('get', { publicKey: T.auth() })`), 'get()')
  ok((await js(`T.try('get', { publicKey: { ...T.auth(), challenge: undefined } }).then(x => x.r)`)) === 'TypeError', 'a missing challenge is still a TypeError, like Chrome')
  ok((await js(`(() => { const ac = new AbortController(); ac.abort(); return T.try('create', { signal: ac.signal, publicKey: T.reg() }).then(x => x.r) })()`)) === 'AbortError', 'an already-aborted signal is an AbortError')

  // ---- real libraries: SimpleWebAuthn browser and @github/webauthn-json
  { const r = await js(`(async () => {
      const B = SimpleWebAuthnBrowser
      const out = { webauthn: B.browserSupportsWebAuthn(), platform: await B.platformAuthenticatorIsAvailable(), autofill: await B.browserSupportsWebAuthnAutofill() }
      let t0 = performance.now()
      out.reg = await B.startRegistration({ optionsJSON: await T.get('/reg-options') }).then(() => 'ok', e => (e.cause && e.cause.name) || e.name); out.regMs = Math.round(performance.now() - t0)
      t0 = performance.now()
      out.auth = await B.startAuthentication({ optionsJSON: await T.get('/auth-options') }).then(() => 'ok', e => (e.cause && e.cause.name) || e.name); out.authMs = Math.round(performance.now() - t0)
      out.cond = await B.startAuthentication({ optionsJSON: await T.get('/auth-options'), useBrowserAutofill: true }).then(() => 'ok', e => e.message)
      return out
    })()`)
    ok(r && r.webauthn === true && r.platform === false && r.autofill === false, 'SimpleWebAuthn sees WebAuthn, but no platform authenticator and no autofill: ' + JSON.stringify(r))
    ok(r && r.reg === 'NotAllowedError' && r.regMs < 1000 && r.auth === 'NotAllowedError' && r.authMs < 1000, 'its startRegistration and startAuthentication are refused at once: ' + JSON.stringify(r))
    ok(r && /autofill/i.test(r.cond || ''), 'and it does not even start passkey autofill: ' + (r && r.cond)) }
  { const r = await js(`(async () => {
      const J = webauthnJSON, t0 = performance.now()
      const c = await J.create({ publicKey: await T.get('/reg-options') }).then(() => 'ok', e => e.name)
      const g = await J.get({ publicKey: await T.get('/auth-options') }).then(() => 'ok', e => e.name)
      return { sup: J.supported(), c, g, ms: Math.round(performance.now() - t0) }
    })()`)
    ok(r && r.sup && r.c === 'NotAllowedError' && r.g === 'NotAllowedError' && r.ms < 1500, '@github/webauthn-json create and get are refused at once: ' + JSON.stringify(r)) }
  { const r = await js(`(async () => { const o = await T.get('/auth-options'); return T.try('get', { publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(o) }) })()`)
    quick(r, 'options from parseRequestOptionsFromJSON') }

  // ---- iframes
  const frame = pred => wc.mainFrame.framesInSubtree.find(pred)
  const same = frame(f => f !== wc.mainFrame && f.url === ORIGIN + '/frame')
  const xok = frame(f => f.url === XORIGIN + '/frame')
  const xno = frame(f => f.url === XORIGIN + '/frame?no')
  ok(same && xok && xno, 'the test page has its three iframes')
  for (const [f, name] of [[same, 'a same-origin iframe'], [xok, 'a cross-origin iframe allowed to use WebAuthn'], [xno, 'a cross-origin iframe without permission']]) {
    if (!f) continue
    const fj = s => f.executeJavaScript(s).catch(e => ({ error: e.message }))
    ok((await fj(`T.checks()`)) === 'false,false', name + ': no platform authenticator, no autofill')
    quick(await fj(`T.try('get', { publicKey: T.auth() })`), name + ', get()')
    quick(await fj(`T.try('create', { publicKey: T.reg() })`), name + ', create()')
  }
  { const r = await js(`(async () => {
      const f = document.createElement('iframe'); document.body.appendChild(f)
      const W = f.contentWindow
      return { checks: await T.checks(W), get: await T.try('get', { publicKey: T.auth() }, W), native: W.navigator.credentials.get.toString() }
    })()`)
    ok(r && r.checks === 'false,false' && r.get && r.get.r === 'NotAllowedError' && r.get.ms < 1000 && /native code/.test(r.native), 'an about:blank iframe the page made itself is answered the same: ' + JSON.stringify(r)) }

  // ---- a strict Content-Security-Policy changes nothing
  { const t2 = w.createTab(ORIGIN + '/csp'); await wait(2000)
    const cj = s => t2.view.webContents.executeJavaScript(s).catch(e => ({ error: e.message }))
    ok((await cj(`T.checks()`)) === 'false,false', 'a page with a strict CSP: no platform authenticator, no autofill')
    quick(await cj(`T.try('get', { publicKey: T.auth() })`), 'a page with a strict CSP, get()')
    w.activateTab ? w.activateTab(t.id) : null }

  // ---- a sign-in popup (window.open with a size)
  { await js(`window.__pop = window.open('/popup', 'signin', 'width=480,height=640'); 1`)
    await wait(2500)
    const pwc = webContents.getAllWebContents().find(x => { try { return x.getURL() === ORIGIN + '/popup' } catch { return false } })
    ok(!!pwc, 'the sign-in popup opened')
    if (pwc) {
      const r = await pwc.executeJavaScript(`T.try('get', { publicKey: T.auth() })`).catch(e => ({ error: e.message }))
      quick(r, 'a passkey sign-in inside the popup')
      quick(await pwc.executeJavaScript(`T.try('create', { publicKey: T.reg() })`).catch(e => ({ error: e.message })), 'a passkey sign-up inside the popup')
      await js(`__pop.close(); 1`)
    } }
  ok(noLumenUI(w), 'no Lumen sheet or dialog anywhere, in the page, its frames or the popup')

  // ---- a security key attached (faked): handed off where the frame may use WebAuthn
  process.env.LUMEN_FAKE_FIDO = '1'
  { const r = await js(`T.try('get', { publicKey: T.auth() })`)
    ok(r && r.r === 'NotAllowedError' && r.ms >= 1000 && r.ms < 5000, `with a security key, the page's get() goes to it and ends with the site's timeout: ${r && r.r} after ${r && r.ms} ms`) }
  { const r = await xok.executeJavaScript(`T.try('get', { publicKey: T.auth() })`).catch(e => ({ error: e.message }))
    ok(r && r.r === 'NotAllowedError' && r.ms >= 1000 && r.ms < 5000, `and so does an iframe allowed to use WebAuthn: ${r && r.r} after ${r && r.ms} ms`) }
  { const r = await xno.executeJavaScript(`T.try('get', { publicKey: T.auth() })`).catch(e => ({ error: e.message }))
    ok(r && r.r === 'NotAllowedError' && r.ms < 1000, `an iframe without permission is still refused at once, by the browser: ${r && r.r} in ${r && r.ms} ms`) }
  delete process.env.LUMEN_FAKE_FIDO

  // ---- passwords in the vault (what the 4.4.23 vault was built for), and a restart
  const Vault = require('../src/vault.js')
  const D = L.D
  D.savePassword(ORIGIN, 'ada@test.com', 'correct-horse-4423')
  ok(D.passwords.get().filter(p => !p.deleted).every(p => /^v1:/.test(p.password)), 'saved passwords are sealed in Lumen\'s vault (v1:)')
  ok(!fs.existsSync(ESCROW) && (() => { const k = JSON.parse(fs.readFileSync(PROFILE + '/vault.json', 'utf8')).keys; return k.length === 1 && !!k[0].ss && !k[0].escrow })(), 'the vault key is wrapped with the system key only (no readable second copy)')
  for (const s of [L.D.settings, L.D.passwords]) s.flush()
  app.releaseSingleInstanceLock()
  const code = await new Promise(res => {
    const c = spawn(process.execPath, [__filename, '--phase2', '--no-sandbox'], { stdio: ['ignore', 'pipe', 'pipe'], env: process.env })
    c.stdout.on('data', d => process.stdout.write(d)); c.stderr.on('data', () => {})
    c.on('exit', res); setTimeout(() => { try { c.kill() } catch {} }, 60000)
  })
  const lines = fs.readFileSync(LOG, 'utf8').split('\n').filter(l => /\[restart\]/.test(l))
  ok(code === 0 && lines.length >= 2 && !lines.some(l => l.startsWith('FAIL')), 'after a restart the saved password still opens and sites still get the quick answer (' + lines.length + ' checks, exit ' + code + ')')
  try { await keyChange(Vault, D) } catch (e) { ok(false, 'the key change checks threw: ' + e.stack) }

  clearTimeout(guard)
  const line = fail ? `${pass} pass, ${fail} fail` : 'ALL PASS'; console.log(line); fs.appendFileSync(LOG, line + '\n')
  app.exit(fail ? 1 : 0)
})

async function restartPhase(w) {
  ok(L.D.credentialsFor(ORIGIN).some(c => c.username === 'ada@test.com' && c.password === 'correct-horse-4423'), 'the password saved before the restart still opens')
  const t = w.createTab(ORIGIN + '/'); await wait(2500)
  const r = await t.view.webContents.executeJavaScript(`T.try('get', { publicKey: T.auth() })`).catch(e => ({ error: e.message }))
  quick(r, 'a passkey request after the restart')
  clearTimeout(guard)
  app.exit(fail ? 1 : 0)
}

// a stand-in for Electron's safeStorage whose key can be swapped, like macOS refusing a new build the old key
function fakeSafeStorage(name) {
  const key = sha(name)
  return {
    name, isEncryptionAvailable: () => true,
    encryptString: s => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv); const ct = Buffer.concat([c.update(s, 'utf8'), c.final()]); return Buffer.concat([iv, c.getAuthTag(), ct]) },
    decryptString: b => { const d = crypto.createDecipheriv('aes-256-gcm', key, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8') },
  }
}
// the system key changes (what an update can do on a Mac): passwords must survive
async function keyChange(Vault, D) {
  const vfile = PROFILE + '/vault2.json'
  const O = 'https://example.com'
  // Lumen 4.4.22 and older: the password sealed with safeStorage alone ('e:'), by the old build's system key
  const v1 = fakeSafeStorage('build 4.4.22')
  Vault._test.setFile(vfile); Vault._test.setSafeStorage(v1); Vault._test.setEscrow({ read: () => '', write: () => false })
  D.passwords.replace([{ id: 'old1', origin: O, username: 'old@example.com', password: 'e:' + v1.encryptString('old-secret-1').toString('base64'), updatedAt: 1 }])
  ok(Vault.safeStorage() === v1, 'test hook: the old build\'s system key is in place')
  // 4.4.23 starts: the old value still opens, so it moves into the vault
  const n = D.migrateSecrets()
  ok(n === 1 && /^v1:/.test(D.passwords.get()[0].password), 'on the first start of 4.4.23 an old password moves into the vault')
  ok(D.credentialsFor(O)[0].password === 'old-secret-1', 'and still opens')
  D.savePassword(O, 'new@example.com', 'new-secret-2')
  ok(/^v1:/.test(D.passwords.get().find(p => p.username === 'new@example.com').password), 'a new password is sealed in the vault too')
  // an update: the new build gets a different system key and cannot open anything the old one sealed
  const v2 = fakeSafeStorage('build 4.4.24, new signature')
  Vault._test.setSafeStorage(v2)
  let threw = null; try { v2.decryptString(Buffer.from(JSON.parse(fs.readFileSync(vfile, 'utf8')).keys[0].ss, 'base64')) } catch (e) { threw = e }
  ok(!!threw, 'test hook: the new system key cannot open what the old one sealed')
  Vault.reset()
  const sealedBefore = D.passwords.get().map(p => p.id + p.password).join()
  ok(D.passwords.get().every(p => D.decOrNull(p.password) === null), 'right after an update that loses the system key, the passwords read as locked, not empty')
  D.migrateSecrets()
  ok(D.passwords.get().map(p => p.id + p.password).join() === sealedBefore, 'and they are kept as they were, never deleted')
  D.savePassword('https://meanwhile.example', 'm@example.com', 'meanwhile-3')
  ok(JSON.parse(fs.readFileSync(vfile, 'utf8')).keys.length === 2, 'a password saved meanwhile goes into a new vault key, the old key stays on file')
  // a sync round while locked must not wipe them
  const S = require('../src/sync.js')._test
  const snap = S.openAll(D.passwords.get(), 'password')
  ok(snap.filter(p => p.locked).length === 2 && snap.filter(p => p.locked).every(p => p.password === ''), 'sync sends locked passwords as locked, without the secret')
  const lockedBefore = D.passwords.get().filter(p => p.origin === O).map(p => p.id + p.password).join()
  S.storeSecrets(D.passwords, S.mergeSecrets(snap, snap.map(p => ({ ...p })), 'password'), 'password')
  ok(D.passwords.get().filter(p => p.origin === O).map(p => p.id + p.password).join() === lockedBefore, 'a sync round keeps the sealed passwords it could not open, unchanged')
  ok(D.credentialsFor('https://meanwhile.example')[0].password === 'meanwhile-3', 'and the one it could open is sealed again and still opens')
  // the person chooses Always Allow, so the new build may use the old system key again
  Vault._test.setSafeStorage({ isEncryptionAvailable: () => true, encryptString: x => v1.encryptString(x), decryptString: b => { try { return v1.decryptString(b) } catch { return v2.decryptString(b) } } }); Vault.reset()
  ok(D.credentialsFor(O).map(c => c.password).sort().join() === 'new-secret-2,old-secret-1', 'once the key is reachable again (Always Allow), every password opens again, none lost')
  const sealed = D.enc('hunter2')
  ok(/^v1:/.test(sealed) && D.dec(sealed) === 'hunter2' && D.decOrNull('v1:000000000000:AAAA') === null, 'passwords are sealed in the vault, and an unreadable one reads as locked, not empty')
}
