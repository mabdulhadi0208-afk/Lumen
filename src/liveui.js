// 4.7.0: live UI updates. A change to Lumen's browser chrome (ui/) or its internal pages (pages/) that needs nothing
// new from the main process ships as a "UI bundle" instead of a full release: CI (.github/workflows/ui-live.yml, built by
// build/ui-bundle.js) puts ui-bundle.zip and ui-manifest.json on the rolling `ui-live` release. Lumen checks for it at
// launch and every few hours, the same way the updater trusts a release: HTTPS to GitHub (curl, src/updater.js) and a
// sha256 for the zip and for every file in it. A verified bundle is unpacked to userData/ui/<id>/ (its ui/ and pages/).
// The next window (its chrome and its Nova menus) and the next internal page that loads (a New Tab, Settings) are
// served from it; since 4.7.5 open windows and pages move onto it in place too, when it is safe (liveApply in main.js). The preload scripts, src/ and native code are never live: a bundle that
// needs a newer Lumen (minShell) is skipped, and so is one older than the UI built into this Lumen (base).
// Guard: a window whose chrome does not come up from a bundle (a load error, a crashed renderer, or no tabs drawn in
// time) is reloaded once; a second failure marks the bundle bad and puts every new window back on the built-in UI.
// Off in the Mac App Store build, when automatic updates are off, and in unpackaged runs unless LUMEN_LIVEUI_BASE
// points at a test server.
// 4.7.5: sooner. Lumen checks 5 s after launch, then every 10 minutes, and when one of its windows comes forward (at
// most once every 2 minutes). A check is a conditional GET of the small manifest (If-None-Match / If-Modified-Since,
// which GitHub's release CDN answers with 304 after its redirect), so an unchanged release costs one empty reply and
// the zip is only fetched when the manifest names a bundle Lumen does not have. Applying is main's job
// (liveApply() in src/main.js): open windows' chrome and open lumen:// pages reload in place when it is safe.
const { app } = require('electron')
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto')

const BUILTIN = path.join(__dirname, '..')
const EVERY = () => +(process.env.LUMEN_LIVEUI_EVERY || 10 * 60e3)       // the steady check
const NUDGE = () => +(process.env.LUMEN_LIVEUI_NUDGE || 2 * 60e3)        // a window came forward: at most this often
let H = null, log = () => {}, enabled = () => true, onReady = () => {}
let current = BUILTIN, ready = BUILTIN, readyId = '', currentId = ''
let timer = null, checking = null, lastCheck = 0, lastResult = '', checks = 0, fetches = 0, zips = 0
let cond = { etag: '', modified: '', url: '' }   // the manifest's validators from the last check that came to a decision

const dir = () => path.join(app.getPath('userData'), 'ui')
const stateFile = () => path.join(dir(), 'live.json')
const sha = b => crypto.createHash('sha256').update(b).digest('hex')
const semver = v => String(v || '').replace(/^v/, '').split('.').map(n => parseInt(n, 10) || 0)
const cmp = (a, b) => { const A = semver(a), B = semver(b); for (let i = 0; i < 3; i++) { if ((A[i] || 0) !== (B[i] || 0)) return (A[i] || 0) > (B[i] || 0) ? 1 : -1 } return 0 }
function readState() { try { const s = JSON.parse(fs.readFileSync(stateFile(), 'utf8')); return { active: '', bad: [], tries: {}, ...s } } catch { return { active: '', bad: [], tries: {} } } }
function writeState(s) { try { fs.mkdirSync(dir(), { recursive: true }); const tmp = stateFile() + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(s)); fs.renameSync(tmp, stateFile()) } catch (e) { log('state write failed', e.message) } }
const base = () => (!app.isPackaged ? process.env.LUMEN_LIVEUI_BASE : '') || `https://github.com/${H ? H.REPO : 'mabdulhadi0208-afk/lumen'}/releases/download/ui-live`
const allowed = () => { if (process.env.LUMEN_LIVEUI === '0') return false; if (!app.isPackaged && !process.env.LUMEN_LIVEUI_BASE) return false; try { return !!enabled() } catch { return false } }

// is this manifest for this Lumen? Not older than the built-in UI, not needing a newer shell
function fits(m, version = app.getVersion()) {
  if (!m || m.format !== 1 || !/^[0-9a-f]{64}$/.test(m.sha256 || '') || !/^[0-9a-f]{16}$/.test(m.id || '') || m.id !== m.sha256.slice(0, 16)) return 'bad manifest'
  if (!/^\d+\.\d+\.\d+$/.test(m.base || '') || !/^\d+\.\d+\.\d+$/.test(m.minShell || '')) return 'bad manifest'
  if (!Array.isArray(m.files) || !m.files.length || m.files.length > 2000) return 'bad manifest'
  if (cmp(m.base, version) < 0) return 'older than this Lumen'
  if (cmp(m.minShell, version) > 0) return 'needs a newer Lumen'
  return ''
}
// a path inside a bundle: ui/ or pages/ only, plain names, no way out
const okName = p => typeof p === 'string' && p.length < 300 && /^(ui|pages)\/[A-Za-z0-9._@+-]+(\/[A-Za-z0-9._@+-]+)*$/.test(p) && !p.split('/').some(x => x === '..' || x === '.')

// ---- a small zip reader (stored and deflated entries; what build/ui-bundle.js writes, and plain `zip -r` too)
function unzip(buf) {
  let e = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { e = i; break }
  if (e < 0) throw new Error('not a zip')
  const n = buf.readUInt16LE(e + 10), cdOff = buf.readUInt32LE(e + 16), out = new Map()
  let p = cdOff
  for (let k = 0; k < n; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('bad zip directory')
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), usize = buf.readUInt32LE(p + 24)
    const nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), attr = buf.readUInt32LE(p + 38), lo = buf.readUInt32LE(p + 42)
    const name = buf.toString('utf8', p + 46, p + 46 + nl)
    p += 46 + nl + xl + cl
    if (name.endsWith('/')) continue                                   // a folder entry
    if (((attr >>> 16) & 0o170000) === 0o120000) throw new Error('a link in the bundle: ' + name)
    if (buf.readUInt32LE(lo) !== 0x04034b50) throw new Error('bad zip entry')
    const ds = lo + 30 + buf.readUInt16LE(lo + 26) + buf.readUInt16LE(lo + 28)
    const raw = buf.subarray(ds, ds + csize)
    const data = method === 0 ? Buffer.from(raw) : method === 8 ? zlib.inflateRawSync(raw) : null
    if (!data || data.length !== usize) throw new Error('cannot read ' + name)
    if (out.has(name)) throw new Error('twice in the bundle: ' + name)
    out.set(name, data)
  }
  return out
}

// every file of a bundle on disk matches its manifest (and nothing else is there that the manifest does not list)
function verifyDir(d, m) {
  for (const f of m.files) {
    if (!okName(f.p)) return false
    let b; try { b = fs.readFileSync(path.join(d, f.p)) } catch { return false }
    if (sha(b) !== f.sha256) return false
  }
  return fs.existsSync(path.join(d, 'ui', 'index.html')) && fs.existsSync(path.join(d, 'pages', 'app.html'))
}

// unpack and check a downloaded zip against its manifest, into userData/ui/<id>
function install(zipBuf, m) {
  if (sha(zipBuf) !== m.sha256) throw new Error('the bundle did not match its fingerprint')
  const files = unzip(zipBuf), want = new Map(m.files.map(f => [f.p, f]))
  if (files.size !== want.size) throw new Error('the bundle does not match its file list')
  for (const [name, data] of files) {
    const f = want.get(name)
    if (!f || !okName(name)) throw new Error('unexpected file ' + name)
    if (sha(data) !== f.sha256) throw new Error('a file did not match its fingerprint: ' + name)
  }
  if (!want.has('ui/index.html') || !want.has('pages/app.html')) throw new Error('the bundle has no browser chrome')
  const final = path.join(dir(), m.id), tmp = final + '.part'
  fs.rmSync(tmp, { recursive: true, force: true })
  for (const [name, data] of files) { const f = path.join(tmp, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data) }
  fs.writeFileSync(path.join(tmp, 'manifest.json'), JSON.stringify(m))
  fs.rmSync(final, { recursive: true, force: true })
  fs.renameSync(tmp, final)
  return final
}

// the bundle this Lumen may use, if any (checked again from disk at every launch)
function pick() {
  const s = readState()
  if (!s.active || s.bad.includes(s.active)) return null
  const d = path.join(dir(), s.active)
  let m; try { m = JSON.parse(fs.readFileSync(path.join(d, 'manifest.json'), 'utf8')) } catch { return null }
  if (m.id !== s.active || fits(m)) return null
  if ((s.tries[s.active] || 0) >= 2) { markBad(s.active, 'it failed to load twice'); return null }
  if (!verifyDir(d, m)) { markBad(s.active, 'its files changed on disk'); return null }
  return { d, m }
}
function markBad(id, why) {
  const s = readState()
  if (!s.bad.includes(id)) s.bad = [...s.bad, id].slice(-20)
  if (s.active === id) s.active = ''
  delete s.tries[id]
  writeState(s)
  if (readyId === id) { ready = BUILTIN; readyId = '' }
  if (currentId === id) { current = BUILTIN; currentId = '' }
  log('live ui: bundle', id, 'marked bad:', why)
}
// old bundles go; the active one and the one before it stay
function prune(keep) {
  try { for (const e of fs.readdirSync(dir(), { withFileTypes: true })) if (e.isDirectory() && !keep.includes(e.name)) fs.rmSync(path.join(dir(), e.name), { recursive: true, force: true }) } catch {}
}

const proto = () => process.env.LUMEN_LIVEUI_BASE && !app.isPackaged ? '=http,https' : '=https'
// 4.7.5: the manifest, asked for only if it changed. curl follows GitHub's redirect to its CDN with the same headers;
// the CDN answers 304 (no body) while the asset is the one we saw. Resolves { status: 304 } or { status: 200, body, etag, modified }
async function fetchManifest(url) {
  const tmp = path.join(dir(), 'manifest.part'); fs.mkdirSync(dir(), { recursive: true })
  const args = ['-sfL', '--proto', proto(), '--max-time', '20', '-D', '-', '-o', tmp, '-w', '\n@@status %{http_code}\n']
  if (cond.url === url && cond.etag) args.push('-H', 'If-None-Match: ' + cond.etag)
  if (cond.url === url && cond.modified) args.push('-H', 'If-Modified-Since: ' + cond.modified)
  try {
    const out = await H.sh(H.curl, [...args, url], { timeout: 25000 })
    const status = +((/@@status (\d+)/.exec(out) || [])[1] || 0)
    if (status === 304) return { status }
    // the last response's headers (after the redirect) carry the validators
    const blocks = out.split(/\r?\n(?=HTTP\/)/), last = blocks[blocks.length - 1] || ''
    const hv = n => ((new RegExp('^' + n + ':\\s*(.+)$', 'im').exec(last) || [])[1] || '').trim()
    return { status, body: fs.readFileSync(tmp, 'utf8'), etag: hv('etag'), modified: hv('last-modified') }
  } finally { try { fs.rmSync(tmp, { force: true }) } catch {} }
}
async function fetchFile(url, file) { await H.sh(H.curl, ['-sfL', '--proto', process.env.LUMEN_LIVEUI_BASE && !app.isPackaged ? '=http,https' : '=https', '--max-time', '180', '-o', file, url], { timeout: 190000 }); return fs.readFileSync(file) }

async function runCheck() {
  lastCheck = Date.now()
  if (!allowed()) return (lastResult = 'off')
  checks++
  let m, r, url = base() + '/ui-manifest.json'
  try { r = await fetchManifest(url) } catch (e) { return (lastResult = 'no bundle') }
  if (r.status === 304) return (lastResult = 'unchanged')
  fetches++
  try { m = JSON.parse(r.body) } catch { return (lastResult = 'no bundle') }
  // remember the validators once this manifest has had its answer (a failed download must be tried again next time)
  const settle = res => { cond = { url, etag: r.etag || '', modified: r.modified || '' }; return (lastResult = res) }
  const why = fits(m); if (why) return settle(why)
  const s = readState()
  if (s.bad.includes(m.id)) return settle('bad')
  if (m.id === readyId) return settle('current')
  if (m.size > 30e6) return settle('too big')
  const tmp = path.join(dir(), 'download.zip')
  try {
    fs.mkdirSync(dir(), { recursive: true })
    zips++
    const zip = await fetchFile(base() + '/ui-bundle.zip', tmp)
    const d = install(zip, m)
    const s2 = readState(); const prev = s2.active
    s2.active = m.id; delete s2.tries[m.id]; s2.at = Date.now(); writeState(s2)
    prune([m.id, prev].filter(Boolean))
    ready = d; readyId = m.id
    log('live ui: bundle', m.id, 'ready (base', m.base + ', min shell', m.minShell + ', ' + m.files.length + ' files)')
    try { onReady(m) } catch {}
    return settle('ready')
  } catch (e) { log('live ui: bundle', m && m.id, 'refused:', e.message); return (lastResult = 'refused') }
  finally { try { fs.rmSync(tmp, { force: true }) } catch {} }
}
function check() { if (!checking) checking = runCheck().finally(() => { checking = null }); return checking }
// 4.7.5: a Lumen window came forward (focus, or the app was activated): check, unless one ran in the last 2 minutes
function nudge() {
  if (!H || !allowed() || checking || Date.now() - lastCheck < NUDGE()) return null
  return check().catch(() => {})
}

// ---- what the app asks
// the root a new window's chrome, its Nova views, or a page that starts loading are served from: the newest
// verified bundle from here on (a page already open keeps what it loaded)
function adopt() { if (ready !== current) { current = ready; currentId = readyId } return current }
function root() { return current }
// the newest verified bundle (what a window or page would take now), or the built-in UI
function latest() { return ready }
const isLive = r => !!r && r !== BUILTIN
const idOf = r => isLive(r) ? path.basename(r) : ''
// the guard, per window: loading -> loaded, or failed (the window reloads it once, then markBad and the built-in UI).
// tries also count across launches: a bundle that never came up in two launches is not picked again
function loading(r) { if (!isLive(r)) return; const s = readState(), id = idOf(r); s.tries[id] = (s.tries[id] || 0) + 1; writeState(s) }
function loaded(r) { if (!isLive(r)) return; const s = readState(), id = idOf(r); if (s.tries[id]) { delete s.tries[id]; s.good = id; writeState(s) } }
// a window's chrome from this bundle did not come up (the window retries once, then calls markBad)
function failed(r, why) { if (isLive(r)) log('live ui: the chrome from bundle', idOf(r), 'did not come up:', why) }
function info() {
  const s = readState()
  let m = null; if (readyId) { try { m = JSON.parse(fs.readFileSync(path.join(ready, 'manifest.json'), 'utf8')) } catch {} }
  return { on: allowed(), live: !!readyId, id: readyId, inUse: currentId, base: m ? m.base : '', built: m ? m.built : '', at: s.at || 0, lastCheck, lastResult, bad: s.bad.length, every: EVERY(), checks, fetches, zips }
}

function start(o = {}) {
  H = o.helpers || H; log = o.log || log; enabled = o.enabled || enabled; onReady = o.onReady || onReady
  try { const p = pick(); if (p) { ready = current = p.d; readyId = currentId = p.m.id; log('live ui: using bundle', p.m.id, '(base ' + p.m.base + ')') } } catch (e) { log('live ui: pick failed', e.message) }
  if (!H || timer) return
  const first = +(process.env.LUMEN_LIVEUI_FIRST || 5000)
  setTimeout(() => check().catch(() => {}), first).unref?.()
  timer = setInterval(() => check().catch(() => {}), EVERY()); timer.unref?.()
}

module.exports = { start, check, nudge, latest, adopt, root, loading, loaded, failed, info, fits, unzip, install, verifyDir, okName, BUILTIN, isLive, markBad, __state: readState }
