// Handoff: the tabs open on each of your devices, through the Wisp iPhone app's iCloud container.
//
// File format (the iPhone and iPad app writes the same thing). Each device writes ONE plain JSON file of its own
// (not inside the encrypted lumen-sync.bin) at
//   <container>/devices/<deviceId>.json
// where <container> is the iPhone app's iCloud Documents folder, on a Mac
//   ~/Library/Mobile Documents/iCloud~com~getlumen~info~lumen/Documents/
// (devices/ is created when the container exists; with no container Handoff is quietly off):
//   {
//     "v": 1,
//     "id": "<deviceId>",                  // stable random id of this device (the file name without .json)
//     "name": "<device name>",             // e.g. "Abdul's MacBook Pro", "iPhone"
//     "kind": "mac" | "iphone" | "ipad",
//     "updated": 1765400000000,            // ms since the epoch, when this file was written
//     "tabs": [                            // at most 50, most recently used first
//       { "url": "https://...", "title": "...", "time": 1765399990000 }   // time = ms, when the tab was last active
//     ]
//   }
// Only http and https pages are listed: no private-window tabs, no lumen:// or file: pages. Files are written whole
// (a temp file renamed over the old one). A reader ignores its own file, files it cannot parse and files whose
// "updated" is more than 7 days old.
const fs = require('fs')
const os = require('os')
const path = require('path')
const crypto = require('crypto')

const MAX_TABS = 50
const MAX_AGE = 7 * 24 * 3600e3
const KINDS = new Set(['mac', 'iphone', 'ipad'])
const CONTAINER = () => process.env.LUMEN_HANDOFF_DIR || path.join(os.homedir(), 'Library', 'Mobile Documents', 'iCloud~com~getlumen~info~lumen', 'Documents')

let D = null, provider = () => [], log = () => {}, writeT = null, nameCache = null, cache = { at: 0, list: [] }
function init(o) { D = o.D; provider = o.tabs || provider; log = o.log || log; computerName() }

const container = () => CONTAINER()
const enabled = () => !!D && D.settings.get('handoff') !== false && fs.existsSync(container())
function deviceId() {
  let id = D.settings.get('deviceId')
  if (typeof id !== 'string' || !/^[\w-]{8,64}$/.test(id)) { id = crypto.randomUUID(); D.settings.set({ deviceId: id }) }
  return id
}
const cleanName = s => String(s || '').replace(/[\u0000-\u001f]/g, '').replace(/\.local$/i, '').trim().slice(0, 60)
function computerName() {
  if (nameCache) return nameCache
  nameCache = cleanName(os.hostname()) || 'Mac'
  if (process.platform === 'darwin') {
    try { require('child_process').execFile('/usr/sbin/scutil', ['--get', 'ComputerName'], { timeout: 2000 }, (e, out) => { const n = cleanName(out); if (!e && n) nameCache = n }) } catch {}
  }
  return nameCache
}
const webURL = u => /^https?:\/\//i.test(String(u || '')) && String(u).length <= 4000
function cleanTabs(list) {
  const seen = new Set(), out = []
  for (const t of Array.isArray(list) ? list : []) {
    if (!t || !webURL(t.url) || seen.has(t.url)) continue
    seen.add(t.url)
    out.push({ url: String(t.url), title: String(t.title || '').replace(/[\u0000-\u001f]/g, ' ').slice(0, 300), time: Math.max(0, Math.round(+t.time || 0)) })
  }
  return out.sort((a, b) => b.time - a.time).slice(0, MAX_TABS)
}
// this device's file, as written
function snapshot(tabs = provider()) {
  return { v: 1, id: deviceId(), name: computerName(), kind: 'mac', updated: Date.now(), tabs: cleanTabs(tabs) }
}
function fileOf(id) { return path.join(container(), 'devices', id + '.json') }
function writeNow() {
  clearTimeout(writeT); writeT = null
  if (!D) return false
  if (D.settings.get('handoff') === false) { removeOwn(); return false }
  if (!fs.existsSync(container())) return false
  try {
    const f = fileOf(deviceId())
    fs.mkdirSync(path.dirname(f), { recursive: true })
    fs.writeFileSync(f + '.tmp', JSON.stringify(snapshot()))
    fs.renameSync(f + '.tmp', f)
    return true
  } catch (e) { log('handoff: write failed', e.message); return false }
}
// about 2 s after the tabs change
function soon() { if (!writeT && D && enabled()) { writeT = setTimeout(writeNow, 2000); writeT.unref?.() } }
function removeOwn() { try { if (D && fs.existsSync(container())) fs.rmSync(fileOf(deviceId()), { force: true }) } catch {} }

// the other devices, newest first
function parse(text, now = Date.now()) {
  let o; try { o = JSON.parse(text) } catch { return null }
  if (!o || typeof o !== 'object' || typeof o.id !== 'string' || !/^[\w-]{1,64}$/.test(o.id)) return null
  const updated = +o.updated || 0
  if (!updated || now - updated > MAX_AGE) return null
  return { id: o.id, name: cleanName(o.name) || (o.kind === 'iphone' ? 'iPhone' : o.kind === 'ipad' ? 'iPad' : 'Mac'), kind: KINDS.has(o.kind) ? o.kind : 'mac', updated, tabs: cleanTabs(o.tabs) }
}
function read() {
  if (!enabled()) { cache = { at: Date.now(), list: [] }; return [] }
  const dir = path.join(container(), 'devices'), me = deviceId(), out = []
  let names = []; try { names = fs.readdirSync(dir).filter(n => /^[\w-]{1,64}\.json$/.test(n)) } catch {}
  for (const n of names) {
    if (n === me + '.json') continue
    try { const d = parse(fs.readFileSync(path.join(dir, n), 'utf8')); if (d && d.id !== me && d.tabs.length) out.push(d) } catch {}
  }
  out.sort((a, b) => b.updated - a.updated)
  cache = { at: Date.now(), list: out }
  return out
}
const devices = () => cache.list
// the newest tab from another device (New Tab's "From your iPhone" card)
function latest() {
  const list = devices().length ? devices() : read()
  let best = null
  for (const d of list) for (const t of d.tabs) if (!best || t.time > best.tab.time) best = { device: d.name, kind: d.kind, tab: t }
  return best ? { device: best.device, kind: best.kind, url: best.tab.url, title: best.tab.title, time: best.tab.time } : null
}

module.exports = { init, enabled, read, devices, latest, soon, writeNow, removeOwn, snapshot, parse, cleanTabs, container, deviceId, MAX_TABS, MAX_AGE }
