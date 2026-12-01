// 4.6.11: site permissions, one model for the check and the request.
// Before 4.6.11 the request handler saved camera and microphone choices as "media-audio+video" and the like, while
// the check handler looked up the bare name ("media"), so every check said denied before the site ever asked:
// Google Meet showed "Permission needed" and never called getUserMedia, so Lumen's prompt never appeared.
// Now camera and microphone are saved one by one ("media-video", "media-audio"), old keys are split on load, and
// the check reads exactly what the request writes. A choice made without "Remember" lasts until Lumen quits.
const MEDIA = { video: 'media-video', audio: 'media-audio' }
// permissions whose request always reaches Lumen's prompt (verified in test/perms4611.js), so an unanswered check
// may say yes: the site goes ahead and asks, and Lumen asks you
const ASK_OPEN = ['media', 'geolocation', 'midi', 'clipboard-read', 'hid', 'serial', 'usb']
// always allowed, as in Chrome
const ALWAYS = ['fullscreen', 'clipboard-sanitized-write', 'pointerLock', 'keyboardLock', 'background-sync', 'speaker-selection', 'fileSystem']
// names the page's Permissions API uses, mapped to Lumen's keys
const QUERY_KEY = { camera: 'media-video', microphone: 'media-audio', notifications: 'notifications', geolocation: 'geolocation', midi: 'midi', 'clipboard-read': 'clipboard-read', 'idle-detection': 'idle-detection', 'window-management': 'window-management', 'storage-access': 'storage-access', 'top-level-storage-access': 'top-level-storage-access' }

function create(store, { blockNotifications = () => false } = {}) {
  const live = new Map()   // origin -> { key: 'allow' | 'deny' } for choices not remembered (until Lumen quits)
  const saved = o => (store.get()[o] || {})
  const typesOf = d => { const t = ((d && d.mediaTypes) || []).filter(x => MEDIA[x]); return t.length ? t : ['audio', 'video'] }
  const keysFor = (permission, details) => permission === 'media' ? typesOf(details).map(t => MEDIA[t]) : [permission]
  // one key: the live choice wins over the remembered one (it is newer)
  const stateOf = (origin, key) => {
    const l = live.get(origin); if (l && l[key]) return l[key]
    const v = saved(origin)[key]; return v === 'allow' || v === 'deny' ? v : 'ask'
  }
  // several keys (camera and microphone together): blocked if any is blocked, allowed if all are allowed
  const stateOfKeys = (origin, keys) => {
    const s = keys.map(k => stateOf(origin, k))
    return s.includes('deny') ? 'deny' : s.every(x => x === 'allow') ? 'allow' : 'ask'
  }
  function check(permission, origin, details = {}) {
    if (ALWAYS.includes(permission)) return true
    let o; try { o = new URL(origin).origin } catch { return false }
    if (permission === 'notifications' && blockNotifications()) return false
    if (permission === 'media') {
      const t = details.mediaType
      const keys = t === 'video' || t === 'audio' ? [MEDIA[t]] : Object.values(MEDIA)
      const s = keys.map(k => stateOf(o, k))
      if (t === 'video' || t === 'audio') return s[0] !== 'deny'
      return !s.every(x => x === 'deny')
    }
    const st = stateOf(o, permission)
    if (st === 'allow') return true
    if (st === 'deny') return false
    // notifications are shown on a check alone (no request), so they are never yes before you said so
    return ASK_OPEN.includes(permission)
  }
  // what the page's Permissions API should say: 'granted', 'denied' or 'prompt'
  function query(origin, name) {
    const key = QUERY_KEY[name]; if (!key) return null
    let o; try { o = new URL(origin).origin } catch { return null }
    if (key === 'notifications' && blockNotifications()) return 'denied'
    const st = stateOf(o, key)
    return st === 'allow' ? 'granted' : st === 'deny' ? 'denied' : 'prompt'
  }
  function remember(origin, keys, allow, persist) {
    const v = allow ? 'allow' : 'deny'
    if (persist) {
      const all = store.get(); all[origin] = { ...(all[origin] || {}) }
      for (const k of keys) all[origin][k] = v
      store.set(all)
      const l = live.get(origin); if (l) for (const k of keys) delete l[k]
    } else {
      const l = live.get(origin) || {}; for (const k of keys) l[k] = v; live.set(origin, l)
    }
  }
  // Settings and the site popover: one key back to Ask, or the whole site
  function reset(origin, key) {
    const all = store.get()
    if (key == null) { delete all[origin]; live.delete(origin) }
    else { if (all[origin]) { delete all[origin][key]; if (!Object.keys(all[origin]).length) delete all[origin] } const l = live.get(origin); if (l) delete l[key] }
    store.set(all)
  }
  function set(origin, key, value) {
    if (value == null || value === 'ask') return reset(origin, key)
    remember(origin, [key], value === 'allow', true)
  }
  // old combined keys ("media-audio+video", "media-av") become one key per device; an existing one-device key wins
  function migrate() {
    const all = store.get(); let changed = false
    for (const [o, p] of Object.entries(all)) {
      for (const k of Object.keys(p)) {
        if (!/^media-/.test(k) || k === MEDIA.video || k === MEDIA.audio) continue
        const types = k === 'media-av' ? ['audio', 'video'] : k.slice(6).split('+').filter(x => MEDIA[x])
        for (const t of types) if (!p[MEDIA[t]]) p[MEDIA[t]] = p[k]
        delete p[k]; changed = true
      }
      if (!Object.keys(p).length) delete all[o]
    }
    if (changed) store.set(all)
    return changed
  }
  return { check, query, stateOf, stateOfKeys, keysFor, typesOf, remember, reset, set, migrate, live }
}
module.exports = { create, MEDIA, ASK_OPEN, ALWAYS, QUERY_KEY }
