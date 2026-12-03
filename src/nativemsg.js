// 4.7.2: Chrome native messaging for extensions (chrome.runtime.connectNative / sendNativeMessage), so iCloud Passwords
// can talk to macOS. Electron has no native messaging of its own. electron-chrome-extensions ships a basic one, but it
// would start any host it finds in Chrome's folders for any extension, splits messages wrongly when they arrive in
// pieces, and sizes them in characters, not bytes. This one replaces its handlers:
// - only hosts on the allowlist, and only for the extensions listed for that host (iCloud Passwords for Apple's host)
// - the host's manifest is read from where Chrome, Edge and Chromium keep them (never from anything an extension says),
//   must be a stdio host named for itself, must list the extension in allowed_origins, and must point at a real file
// - Chrome's protocol: each message is a 4-byte length in native byte order, then that many bytes of UTF-8 JSON; the
//   host gets the extension origin (chrome-extension://<id>/) as its argument and runs from its own folder
// - a host that exits closes its ports; the extension connects again when it wants to (a new host starts then)
// - turning the extension off, or the page or worker going away, stops its hosts
// The renderer side is electron-chrome-extensions' own port (crx-native-msg-<id> messages), unchanged.
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto')
const { spawn } = require('child_process')

const ICLOUD_ID = process.env.LUMEN_ICLOUD_EXT_ID || 'pejdijmoenmkgeppbflobdenhhabjlaj'
const ALLOW = new Map([['com.apple.passwordmanager', [ICLOUD_ID]]])
const MAX_FROM_HOST = 1024 * 1024        // Chrome: 1 MB from the host
const MAX_TO_HOST = 64 * 1024 * 1024     // Chrome: 64 MB to the host

// where Chrome, Edge and Chromium look for host manifests (tests set LUMEN_NM_HOST_DIRS instead)
function searchDirs() {
  if (process.env.LUMEN_NM_HOST_DIRS) return process.env.LUMEN_NM_HOST_DIRS.split(path.delimiter).filter(Boolean)
  const h = os.homedir()
  if (process.platform === 'darwin') return [
    '/Library/Google/Chrome/NativeMessagingHosts',
    path.join(h, 'Library/Application Support/Google/Chrome/NativeMessagingHosts'),
    '/Library/Microsoft/Edge/NativeMessagingHosts',
    path.join(h, 'Library/Application Support/Microsoft Edge/NativeMessagingHosts'),
    '/Library/Application Support/Chromium/NativeMessagingHosts',
    path.join(h, 'Library/Application Support/Chromium/NativeMessagingHosts'),
  ]
  if (process.platform === 'linux') return ['/etc/opt/chrome/native-messaging-hosts', path.join(h, '.config/google-chrome/NativeMessagingHosts'), '/etc/chromium/native-messaging-hosts', path.join(h, '.config/chromium/NativeMessagingHosts')]
  return []
}

const allowed = (name, extId) => typeof name === 'string' && ALLOW.has(name) && ALLOW.get(name).includes(extId)

// the host's manifest, checked the way Chrome checks it; null when there is none we may use
function findHost(name, extId) {
  if (!allowed(name, extId) || !/^[a-z0-9_]+(\.[a-z0-9_]+)*$/.test(name)) return null
  const origin = `chrome-extension://${extId}/`
  for (const dir of searchDirs()) {
    const f = path.join(dir, name + '.json')
    let m; try { m = JSON.parse(fs.readFileSync(f, 'utf8')) } catch { continue }
    if (!m || m.name !== name || m.type !== 'stdio' || typeof m.path !== 'string' || !Array.isArray(m.allowed_origins)) continue
    if (!m.allowed_origins.includes(origin)) continue
    const exe = path.isAbsolute(m.path) ? m.path : path.resolve(dir, m.path)
    try { if (!fs.statSync(exe).isFile()) continue } catch { continue }
    return { name, path: exe, manifest: f }
  }
  // Apple's helper ships with macOS, but its manifest is only written for the browsers macOS knows (Chrome, Edge).
  // With none on this Mac, Lumen looks for the helper itself, at the fixed places macOS keeps it (never a path from
  // an extension or a file)
  if (process.platform === 'darwin' && !process.env.LUMEN_NM_HOST_DIRS && APPLE_HELPERS[name]) {
    for (const exe of APPLE_HELPERS[name]) { try { if (fs.statSync(exe).isFile()) return { name, path: exe, manifest: null } } catch {} }
  }
  return null
}
const APPLE_HELPERS = {
  'com.apple.passwordmanager': [
    '/System/Cryptexes/App/System/Library/CoreServices/PasswordManagerBrowserExtensionHelper.app/Contents/MacOS/PasswordManagerBrowserExtensionHelper',
    '/System/Library/CoreServices/PasswordManagerBrowserExtensionHelper.app/Contents/MacOS/PasswordManagerBrowserExtensionHelper',
  ],
}

// one running host: frames messages both ways
class Host {
  constructor(info, extId, { onMessage, onExit, log }) {
    this.info = info; this.extId = extId; this.buf = Buffer.alloc(0); this.got = 0; this.started = Date.now(); this.closed = false
    this.onMessage = onMessage; this.onExit = onExit; this.log = log || (() => {})
    this.proc = spawn(info.path, [`chrome-extension://${extId}/`], { cwd: path.dirname(info.path), stdio: ['pipe', 'pipe', 'pipe'], shell: false, windowsHide: true })
    this.proc.stdout.on('data', d => this.read(d))
    this.proc.stderr.on('data', d => this.log('native host ' + info.name + ' says: ' + String(d).slice(0, 300).trim()))
    this.proc.stdin.on('error', () => {})
    this.proc.on('error', e => { this.log('native host ' + info.name + ' failed: ' + e.message); this.end(null, 'error') })
    this.proc.on('exit', (code, sig) => this.end(code, sig))
  }
  read(d) {
    this.buf = Buffer.concat([this.buf, d])
    while (this.buf.length >= 4) {
      const n = os.endianness() === 'LE' ? this.buf.readUInt32LE(0) : this.buf.readUInt32BE(0)
      if (n > MAX_FROM_HOST) { this.log('native host ' + this.info.name + ' sent a message over 1 MB, stopping it'); this.kill(); return }
      if (this.buf.length < 4 + n) return
      const body = this.buf.subarray(4, 4 + n); this.buf = this.buf.subarray(4 + n)
      let msg; try { msg = JSON.parse(body.toString('utf8')) } catch { this.log('native host ' + this.info.name + ' sent bad JSON, stopping it'); this.kill(); return }
      this.got++
      try { this.onMessage(msg) } catch {}
    }
  }
  send(msg) {
    if (this.closed) return false
    let body; try { body = Buffer.from(JSON.stringify(msg === undefined ? null : msg), 'utf8') } catch { return false }
    if (body.length > MAX_TO_HOST) return false
    const len = Buffer.alloc(4); os.endianness() === 'LE' ? len.writeUInt32LE(body.length) : len.writeUInt32BE(body.length)
    try { this.proc.stdin.write(Buffer.concat([len, body])); return true } catch { return false }
  }
  kill() { if (!this.closed) { try { this.proc.kill() } catch {} } }
  end(code, sig) {
    if (this.closed) return; this.closed = true
    try { this.onExit({ code, sig, got: this.got, ms: Date.now() - this.started }) } catch {}
  }
}

// events for whoever watches (the iCloud Passwords status): 'spawn', 'message', 'exit', 'refused'
const listeners = new Set()
const emit = (ev, d) => { for (const f of listeners) { try { f(ev, d) } catch {} } }
const ports = new Map()   // connectionId -> { host, sender, extId, task, off }

function closePort(id, fromHost) {
  const p = ports.get(id); if (!p) return
  ports.delete(id)
  try { p.off && p.off() } catch {}
  try { p.task && p.task.end && p.task.end() } catch {}
  if (!fromHost) p.host.kill()
  // tell the extension's port it is closed (its onDisconnect fires)
  try { if (p.sender && !(p.sender.isDestroyed && p.sender.isDestroyed())) p.sender.send(`crx-native-msg-${id}-disconnect`) } catch {}
}
function stopExtension(extId) { for (const [id, p] of ports) if (p.extId === extId) closePort(id) }
function stopAll() { for (const id of [...ports.keys()]) closePort(id) }

function open(extId, name, { log, onMessage, onExit }) {
  const info = findHost(name, extId)
  if (!info) { emit('refused', { extId, name, why: allowed(name, extId) ? 'missing' : 'not-allowed' }); return null }
  const h = new Host(info, extId, { log, onMessage: m => { emit('message', { extId, name }); onMessage(m) }, onExit: e => { emit('exit', { extId, name, ...e }); onExit(e) } })
  emit('spawn', { extId, name, path: info.path })
  return h
}

function install(X, { log = () => {}, isOn = () => true } = {}) {
  const ctx = X && X.ctx; if (!ctx || !ctx.router) return false
  const { router } = ctx
  const ok = (event, name) => {
    const id = event.extension && event.extension.id
    if (!id || !isOn(id)) return false
    if (!allowed(name, id)) { log(`native messaging: ${id} may not start ${String(name).slice(0, 80)}`); emit('refused', { extId: id, name, why: 'not-allowed' }); return false }
    return true
  }
  router.handle('runtime.connectNative', (event, connectionId, name) => {
    const sender = event.sender
    if (typeof connectionId !== 'string' || !/^[\w-]{8,64}$/.test(connectionId) || ports.has(connectionId)) return
    const fail = () => { try { sender.send(`crx-native-msg-${connectionId}-disconnect`) } catch {} }
    if (!ok(event, name)) return fail()
    const host = open(event.extension.id, name, { log, onMessage: m => { try { sender.send(`crx-native-msg-${connectionId}`, m) } catch {} }, onExit: () => closePort(connectionId, true) })
    if (!host) { log('native messaging: no ' + name + ' host on this computer'); return fail() }
    const fromExt = (_e, m) => { if (!host.send(m)) closePort(connectionId) }
    try { sender.ipc.on(`crx-native-msg-${connectionId}`, fromExt) } catch {}
    // a worker with an open port stays awake, like Chrome; a page that goes away closes its ports
    let task = null; try { if (event.type === 'service-worker' && typeof sender.startTask === 'function') task = sender.startTask() } catch {}
    const gone = () => closePort(connectionId)
    try { if (event.type === 'frame' && sender.once) sender.once('destroyed', gone) } catch {}
    ports.set(connectionId, { host, sender, extId: event.extension.id, task, off: () => { try { sender.ipc.off(`crx-native-msg-${connectionId}`, fromExt) } catch {}; try { if (event.type === 'frame' && sender.off) sender.off('destroyed', gone) } catch {} } })
  }, { permission: 'nativeMessaging' })
  router.handle('runtime.disconnectNative', (event, connectionId) => {
    const p = ports.get(connectionId); if (p && event.extension && p.extId === event.extension.id) closePort(connectionId)
  }, { permission: 'nativeMessaging' })
  // one message, one answer, then the host is stopped
  router.handle('runtime.sendNativeMessage', (event, name, message) => new Promise(resolve => {
    if (!ok(event, name)) return resolve(undefined)
    let done = false
    const fin = v => { if (!done) { done = true; resolve(v); h && h.kill() } }
    const h = open(event.extension.id, name, { log, onMessage: m => fin(m), onExit: () => fin(undefined) })
    if (!h) return resolve(undefined)
    h.send(message)
  }), { permission: 'nativeMessaging' })
  // the worker of an extension stopped: its ports close (Chrome closes them with the worker)
  try {
    const ses = ctx.session
    ses.serviceWorkers.on('running-status-changed', ({ versionId, runningStatus }) => {
      if (runningStatus !== 'stopped') return
      for (const [id, p] of ports) { try { if (p.sender && p.sender.versionId === versionId) closePort(id) } catch {} }
    })
    const exts = ses.extensions || ses
    exts.on('extension-unloaded', (_e, ext) => stopExtension(ext.id))
  } catch {}
  return true
}

module.exports = { install, findHost, searchDirs, allowed, stopExtension, stopAll, on: f => { listeners.add(f); return () => listeners.delete(f) }, openPorts: () => ports.size, ICLOUD_ID, ALLOW, _Host: Host, _randomId: () => crypto.randomUUID() }
