// 4.7.2: iCloud Passwords, built in and on by default (Mac). It fills passwords and verification codes; Apple's
// extension (3.4.0) fills passwords only; Lumen keeps no passkeys (4.7.4). Lumen does not ship Apple's extension: the first time it
// runs (and whenever it is missing) it downloads it from the Chrome Web Store, the same way Chrome does, checks the
// CRX signature and that the ID is Apple's, and unpacks it next to the other Web Store extensions (userData/Extensions),
// so it shows in Extensions like any other and Web Store updates keep it current. It talks to macOS through Apple's
// native messaging host (src/nativemsg.js). Turning it off (here, in Extensions, or removing it) is remembered and is
// never undone behind the person's back.
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto')
const NM = require('./nativemsg')

const ID = NM.ICLOUD_ID
const HOST = 'com.apple.passwordmanager'
const supported = () => process.platform === 'darwin' || process.env.LUMEN_ICLOUD_ANY_OS === '1'

// the documented Web Store download URL; tests point LUMEN_CRX_URL at a local server
function crxUrl(id, chromeVersion) {
  const base = process.env.LUMEN_CRX_URL || 'https://clients2.google.com/service/update2/crx'
  return `${base}?response=redirect&prodversion=${encodeURIComponent(chromeVersion || process.versions.chrome || '142.0.0.0')}&acceptformat=crx2,crx3&x=${encodeURIComponent(`id=${id}&uc`)}`
}

// ---- CRX3: a tiny protobuf reader, the ID from the key, and the signature check Chrome does
function pb(buf) {
  const out = []; let i = 0
  const varint = () => { let v = 0, s = 0, b; do { if (i >= buf.length) throw new Error('bad CRX header'); b = buf[i++]; v += (b & 0x7f) * 2 ** s; s += 7 } while (b & 0x80); return v }
  while (i < buf.length) {
    const tag = varint(), field = Math.floor(tag / 8), wt = tag & 7
    if (wt === 2) { const n = varint(); if (i + n > buf.length) throw new Error('bad CRX header'); out.push([field, buf.subarray(i, i + n)]); i += n }
    else if (wt === 0) varint()
    else if (wt === 1) i += 8
    else if (wt === 5) i += 4
    else throw new Error('bad CRX header')
  }
  return out
}
const idOfKey = key => crypto.createHash('sha256').update(key).digest('hex').slice(0, 32).split('').map(c => String.fromCharCode(97 + parseInt(c, 16))).join('')
function parseCrx(buf) {
  if (buf.length < 16 || buf.toString('latin1', 0, 4) !== 'Cr24') throw new Error('Not a CRX file')
  if (buf.readUInt32LE(4) !== 3) throw new Error('Only CRX3 is accepted')
  const hl = buf.readUInt32LE(8), header = buf.subarray(12, 12 + hl), zip = buf.subarray(12 + hl)
  const fields = pb(header)
  const signed = (fields.find(([f]) => f === 10000) || [])[1]
  if (!signed) throw new Error('CRX has no signed data')
  const crxId = (pb(signed).find(([f]) => f === 1) || [])[1]
  if (!crxId || crxId.length !== 16) throw new Error('CRX has no ID')
  const id = crxId.toString('hex').split('').map(c => String.fromCharCode(97 + parseInt(c, 16))).join('')
  const proofs = fields.filter(([f]) => f === 2).map(([, b]) => { const p = pb(b); return { key: (p.find(([f]) => f === 1) || [])[1], sig: (p.find(([f]) => f === 2) || [])[1] } })
  const proof = proofs.find(p => p.key && p.sig && idOfKey(p.key) === id)
  if (!proof) throw new Error('CRX is not signed by its own key')
  const len = Buffer.alloc(4); len.writeUInt32LE(signed.length)
  const data = Buffer.concat([Buffer.from('CRX3 SignedData\x00', 'latin1'), len, signed, zip])
  const pub = crypto.createPublicKey({ key: proof.key, format: 'der', type: 'spki' })
  if (!crypto.verify('sha256', data, pub, proof.sig)) throw new Error('CRX signature does not match')
  return { id, key: proof.key, zip }
}
function AdmZip() {
  try { return require('adm-zip') } catch {}
  return require(require.resolve('adm-zip', { paths: [path.dirname(require.resolve('electron-chrome-web-store'))] }))
}

let st = { phase: 'idle', error: '', host: null, exits: 0, blocked: false, paired: null, lastMsg: 0 }
let deps = null   // { session, extensionsPath, settings, log, onChange }
const APPLE_FILLS = new Set(['connected', 'needs-code', 'installing'])
const setOn = () => deps && deps.settings.get('icloudPasswords') !== false
const changed = () => { try { deps && deps.onChange && deps.onChange(status()) } catch {} }
const exts = () => deps.session.extensions || deps.session

// the newest unpacked copy in userData/Extensions/<id>/<version>_0
function installedPath() {
  const dir = path.join(deps.extensionsPath, ID)
  let list = []; try { list = fs.readdirSync(dir).filter(n => fs.existsSync(path.join(dir, n, 'manifest.json'))) } catch {}
  const ver = n => n.replace(/_\d+$/, '').split('.').map(x => +x || 0)
  list.sort((a, b) => { const x = ver(a), y = ver(b); for (let i = 0; i < 4; i++) if ((x[i] || 0) !== (y[i] || 0)) return (y[i] || 0) - (x[i] || 0); return 0 })
  return list.length ? path.join(dir, list[0]) : null
}

async function download() {
  const url = crxUrl(ID)
  const res = await fetch(url, { redirect: 'follow' })
  if (!res.ok) throw new Error('The Chrome Web Store answered ' + res.status)
  const buf = Buffer.from(await res.arrayBuffer())
  const crx = parseCrx(buf)
  if (crx.id !== ID) throw new Error('The download is not iCloud Passwords')
  const tmp = path.join(deps.extensionsPath, ID, '.tmp-' + crypto.randomUUID())
  fs.mkdirSync(tmp, { recursive: true })
  try {
    const Zip = AdmZip(); new Zip(crx.zip).extractAllTo(tmp, true)
    const mf = path.join(tmp, 'manifest.json')
    const m = JSON.parse(fs.readFileSync(mf, 'utf8'))
    if (!m.version) throw new Error('The extension has no version')
    m.key = crx.key.toString('base64')   // keeps its ID, like the Web Store installs
    fs.writeFileSync(mf, JSON.stringify(m, null, 2))
    const dest = path.join(deps.extensionsPath, ID, m.version + '_0')
    fs.rmSync(dest, { recursive: true, force: true })
    fs.renameSync(tmp, dest)
    return dest
  } catch (e) { fs.rmSync(tmp, { recursive: true, force: true }); throw e }
}

let busy = null
// make sure it is there and running when it is on; never brings it back when it is off
function ensure() {
  if (!deps || !supported() || !setOn()) return Promise.resolve(false)
  if (busy) return busy
  busy = (async () => {
    try {
      if (exts().getExtension(ID)) { st.phase = 'ready'; return true }
      let p = installedPath()
      if (!p) { st.phase = 'downloading'; st.error = ''; changed(); p = await download(); deps.log('iCloud Passwords downloaded from the Chrome Web Store') }
      if (!setOn()) return false   // turned off while it downloaded
      const ext = await exts().loadExtension(p)
      try { await deps.session.serviceWorkers.startWorkerForScope(`chrome-extension://${ext.id}`) } catch {}
      st.phase = 'ready'; st.error = ''
      return true
    } catch (e) {
      st.phase = 'failed'; st.error = e.message; deps.log('iCloud Passwords install failed: ' + e.message)
      return false
    } finally { busy = null; changed() }
  })()
  return busy
}

async function setEnabled(on) {
  if (!deps) return status()
  deps.settings.set({ icloudPasswords: !!on, icloudPasswordsAt: Date.now() })
  if (on) { st.blocked = false; st.exits = 0; await ensure() }
  else {
    NM.stopExtension(ID)
    try { if (exts().getExtension(ID)) exts().removeExtension(ID) } catch {}
    st.phase = 'off'; st.paired = null
  }
  changed()
  return status()
}

// Connected / Needs the code from your Mac / Not available on this Mac, and the rest; fills: Apple's menu owns the
// sign-in fields (see fillsLogins)
function status() { const s = state(); return { ...s, fills: APPLE_FILLS.has(s.state) } }
function state() {
  const on = !!deps && setOn()
  const base = { on, id: ID, supported: supported() }
  if (!supported()) return { ...base, state: 'unavailable', label: 'Not available on this computer', detail: 'iCloud Passwords needs a Mac.' }
  if (!on) return { ...base, state: 'off', label: 'Off', detail: 'Turn it on to fill passwords and codes from iCloud Keychain.' }
  if (st.phase === 'downloading') return { ...base, state: 'installing', label: 'Getting it from the Chrome Web Store', detail: 'One moment.' }
  if (st.phase === 'failed') return { ...base, state: 'failed', label: 'Could not download it', detail: 'Lumen will try again the next time it starts. ' + st.error }
  const host = NM.findHost(HOST, ID)
  if (!host) return { ...base, state: 'unavailable', label: 'Not available on this Mac', detail: 'This Mac does not have Apple\'s iCloud Passwords helper. It comes with macOS 14 and later, with iCloud Keychain on.' }
  if (st.blocked) return { ...base, state: 'blocked', label: 'macOS did not let Lumen connect', detail: 'Apple\'s helper closed the connection as soon as Lumen opened it. Apple may only allow browsers it knows. Your passwords are safe and Lumen\'s own password manager keeps working.' }
  if (st.paired === true) return { ...base, state: 'connected', label: 'Connected', detail: 'Passwords and verification codes from iCloud Keychain fill in as you sign in.' }
  return { ...base, state: 'needs-code', label: 'Needs the code from your Mac', detail: 'Click iCloud Passwords in the toolbar and type the 6-digit code your Mac shows.' }
}
// 4.7.4: Apple Passwords is Lumen's password manager. While iCloud Passwords is on and set up on this Mac (connected,
// waiting for the code from the Mac, or still arriving), Apple's menu owns the sign-in fields, so Lumen's own autofill
// menu, strong password offer and save prompt stay away: never two popups on one field. Lumen's own vault is the
// fallback when iCloud Passwords is off, not available on this computer, or cannot connect (blocked, failed).
function fillsLogins() { try { return APPLE_FILLS.has(state().state) } catch { return false } }

function install(o) {
  deps = o
  NM.on((ev, d) => {
    if (d.extId !== ID) return
    if (ev === 'message') { st.lastMsg = Date.now(); if (st.exits || st.blocked) { st.exits = 0; st.blocked = false; changed() } }
    if (ev === 'exit') {
      // the helper quit before saying anything: twice in a row means it will not talk to Lumen
      if (!d.got && d.ms < 5000) { st.exits++; if (st.exits >= 2 && !st.blocked) { st.blocked = true; o.log('iCloud Passwords: Apple\'s helper closed the connection before answering (exit ' + d.code + ')'); changed(); if (o.onBlocked) o.onBlocked() } }
    }
  })
}

// the extension's toolbar icon says whether it is paired ("PasswordsToolbar") or not ("PasswordsToolbarUnpaired")
function noteIcon(extId, details) {
  if (extId !== ID || !details) return
  const p = details.path; const s = typeof p === 'string' ? p : p && typeof p === 'object' ? String(Object.values(p)[0] || '') : ''
  if (!/PasswordsToolbar/.test(s)) return
  const paired = !/Unpaired/.test(s)
  if (paired !== st.paired) { st.paired = paired; changed() }
}

module.exports = { ID, HOST, install, ensure, setEnabled, status, fillsLogins, noteIcon, crxUrl, parseCrx, idOfKey, supported, _state: () => st }
