// 4.6.12: Chrome extension compatibility on top of electron-chrome-extensions, where it differs from Chrome.
// Stylish said "Not you. Chrome. Stylish can't run on some pages" on classroom.google.com: it switches a tab's popup to
// its "unsupported page" view while the tab shows the New Tab page, and Chrome resets a tab's popup, icon, title and
// badge when the tab goes to another page. Lumen kept them, so the tab stayed "unsupported" on every site after that.
// Also: tabs.query ignored currentWindow and lastFocusedWindow (an extension could get the active tab of another
// window), and tabs.insertCSS only took `code` (no file, allFrames, frameId or cssOrigin, which Stylus and Dark
// Reader's MV2 builds use). Every call that touches a page is checked against the extension's host permissions.
const fs = require('fs'), path = require('path')
const { webFrameMain } = require('electron')

function hostAllowed(extension, url) {
  let u; try { u = new URL(url) } catch { return false }
  if (!/^(https?|file|ftp):$/.test(u.protocol)) return false
  const m = (extension && extension.manifest) || {}
  const pats = [].concat(m.host_permissions || [], (m.permissions || []).filter(p => typeof p === 'string' && /[:*<]/.test(p)))
  if (pats.includes('<all_urls>')) return true
  return pats.some(p => {
    const mm = /^(\*|https?|file|ftp):\/\/([^/]*)(\/.*)?$/.exec(p); if (!mm) return false
    const [, scheme, host] = mm
    if (scheme === '*' ? !/^https?:$/.test(u.protocol) : u.protocol !== scheme + ':') return false
    if (host === '*' || scheme === 'file') return true
    if (host.startsWith('*.')) { const h = host.slice(2); return u.hostname === h || u.hostname.endsWith('.' + h) }
    return u.hostname === host
  })
}

// a Chrome match pattern against a url: the port does not matter, the path is a glob
function urlMatches(pattern, url) {
  if (pattern === '<all_urls>') return /^(https?|file|ftp|ws|wss):/.test(url)
  let u; try { u = new URL(url) } catch { return false }
  const m = /^(\*|https?|file|ftp|wss?|chrome-extension):\/\/([^/]*)(\/.*)?$/.exec(pattern); if (!m) return false
  const [, scheme, host, p = '/*'] = m
  if (scheme === '*' ? !/^https?:$/.test(u.protocol) : u.protocol !== scheme + ':') return false
  if (scheme !== 'file' && host !== '*') {
    const h = host.replace(/:\d+$/, '')
    if (h.startsWith('*.')) { const b = h.slice(2); if (!(u.hostname === b || u.hostname.endsWith('.' + b))) return false }
    else if (u.hostname !== h) return false
  }
  const esc = x => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp('^' + p.split('*').map(esc).join('.*') + '$').test(u.pathname + u.search)
}
// does a granted pattern cover a requested one (permissions.contains)
function covers(granted, wanted) {
  if (granted === wanted || granted === '<all_urls>') return true
  if (wanted === '<all_urls>') return false
  const g = /^(\*|[a-z-]+):\/\/([^/]*)(\/.*)?$/.exec(granted), w = /^(\*|[a-z-]+):\/\/([^/]*)(\/.*)?$/.exec(wanted)
  if (!g || !w) return false
  if (!(g[1] === w[1] || (g[1] === '*' && /^https?$/.test(w[1])))) return false
  const gh = g[2], wh = w[2]
  const hostOk = gh === '*' || gh === wh || (gh.startsWith('*.') && (wh === gh.slice(2) || wh.endsWith('.' + gh.slice(2)) || (wh.startsWith('*.') && (wh.slice(2) === gh.slice(2) || wh.slice(2).endsWith('.' + gh.slice(2))))))
  if (!hostOk) return false
  const gp = g[3] || '/*', wp = w[3] || '/*'
  return gp === '/*' || gp === wp || (gp.endsWith('*') && wp.startsWith(gp.slice(0, -1)))
}

// the frames a call is about: one frame (frameId: 0 is the page), every frame, or the page
function targetFrames(wc, { frameId, allFrames } = {}) {
  const main = wc.mainFrame; if (!main) return []
  const all = main.framesInSubtree.filter(f => !f.detached)
  if (allFrames) return all
  if (typeof frameId === 'number' && frameId !== 0) return all.filter(f => f !== f.top && f.frameTreeNodeId === frameId)
  return [main]
}

function install(X, { log = () => {} } = {}) {
  const ctx = X && X.ctx; if (!ctx || !ctx.router || !ctx.store) return false
  const { router, store } = ctx
  const ba = X.api && X.api.browserAction
  const tabsApi = X.api && X.api.tabs

  // ---- a tab's action state resets when the tab goes to another page (Chrome: ClearAllValuesForTab)
  const clearTab = tabId => {
    if (!ba || !ba.actionMap) return false
    let changed = false
    for (const [, a] of ba.actionMap) if (a.tabs && a.tabs[tabId]) { delete a.tabs[tabId]; changed = true }
    if (changed) { try { ba.onUpdate() } catch {} }
    return changed
  }
  const watch = tab => {
    tab.on('did-navigate', () => { if (clearTab(tab.id)) log('extensions: tab ' + tab.id + ' navigated, its action state is reset') })
  }
  for (const t of store.tabs || []) { try { watch(t) } catch {} }
  store.on('tab-added', t => { try { watch(t) } catch {} })

  // ---- tabs.query: currentWindow, lastFocusedWindow and windowType, like Chrome
  if (tabsApi && typeof tabsApi.query === 'function') {
    const query = tabsApi.query.bind(tabsApi)
    router.handle('tabs.query', (event, info = {}) => {
      const i = { ...info }
      const cur = i.currentWindow, last = i.lastFocusedWindow
      delete i.currentWindow; delete i.lastFocusedWindow; delete i.windowType
      const urls = i.url === undefined ? null : [].concat(i.url); delete i.url
      let list = query(event, i)
      if (urls) list = list.filter(t => typeof t.url === 'string' && urls.some(p => urlMatches(p, t.url)))
      if (cur !== undefined || last !== undefined) {
        const wid = store.lastFocusedWindowId
        const want = cur !== undefined ? cur : last
        list = list.filter(t => want ? t.windowId === wid : t.windowId !== wid)
      }
      if (info.windowType && info.windowType !== 'normal') list = []
      return list.map((t, n) => ({ ...t, index: n }))
    })
  }

  // ---- tabs.insertCSS / tabs.removeCSS: code or file, allFrames, frameId, cssOrigin
  const inserted = new Map()   // tabId -> Map(css text -> [{ frame, key }])
  const cssOf = (event, details) => {
    if (typeof details.code === 'string') return details.code
    if (typeof details.file === 'string') {
      const ext = event.extension; if (!ext || !ext.path) throw new Error('No extension')
      const f = path.resolve(ext.path, details.file.replace(/^\/+/, ''))
      if (!f.startsWith(path.resolve(ext.path) + path.sep)) throw new Error('Invalid file')
      return fs.readFileSync(f, 'utf8')
    }
    throw new Error('Either code or file must be given')
  }
  router.handle('tabs.insertCSS', async (event, tabId, details) => {
    if (typeof tabId === 'object' && tabId) { details = tabId; tabId = undefined }
    details = details || {}
    const tab = typeof tabId === 'number' ? store.getTabById(tabId) : store.getActiveTabOfCurrentWindow()
    if (!tab || tab.isDestroyed()) throw new Error('No tab with id: ' + tabId)
    const css = cssOf(event, details)
    const frames = targetFrames(tab, details)
    if (!frames.length) throw new Error('No frame with id ' + details.frameId)
    const done = []
    for (const f of frames) {
      if (!hostAllowed(event.extension, f.url)) { if (!details.allFrames) throw new Error('Cannot access contents of the page. Extension manifest must request permission to access the respective host.'); continue }
      // a frame's own insertCSS (webFrameMain has no insertCSS): the page's for frame 0, a <style> for the others
      if (f === f.top) {
        const key = await tab.insertCSS(css, { cssOrigin: details.cssOrigin === 'user' ? 'user' : 'author' })
        done.push({ frame: f, key })
      } else {
        const id = 'lumen-ext-css-' + Math.random().toString(36).slice(2)
        await f.executeJavaScript(`(() => { const s = document.createElement('style'); s.id = ${JSON.stringify(id)}; s.textContent = ${JSON.stringify(css)}; (document.head || document.documentElement).appendChild(s) })()`)
        done.push({ frame: f, id })
      }
    }
    let m = inserted.get(tab.id); if (!m) { m = new Map(); inserted.set(tab.id, m); tab.once('destroyed', () => inserted.delete(tab.id)); tab.on('did-navigate', () => m.clear()) }
    m.set(css, [...(m.get(css) || []), ...done])
  })
  router.handle('tabs.removeCSS', async (event, tabId, details) => {
    if (typeof tabId === 'object' && tabId) { details = tabId; tabId = undefined }
    details = details || {}
    const tab = typeof tabId === 'number' ? store.getTabById(tabId) : store.getActiveTabOfCurrentWindow()
    if (!tab || tab.isDestroyed()) throw new Error('No tab with id: ' + tabId)
    const css = cssOf(event, details)
    const m = inserted.get(tab.id); const list = (m && m.get(css)) || []
    for (const d of list) {
      try {
        if (d.key) await tab.removeInsertedCSS(d.key)
        else if (d.id && !d.frame.detached) await d.frame.executeJavaScript(`(e => e && e.remove())(document.getElementById(${JSON.stringify(d.id)}))`)
      } catch {}
    }
    if (m) m.delete(css)
  })
  // ---- permissions.contains: a granted pattern covers narrower ones ("<all_urls>" covers any site), like Chrome
  const perms = X.api && X.api.permissions
  if (perms && perms.permissionMap) {
    router.handle('permissions.contains', ({ extension }, req = {}) => {
      const cur = perms.permissionMap.get(extension.id) || { permissions: [], origins: [] }
      const m = extension.manifest || {}
      const origins = [...cur.origins, ...(m.manifest_version === 2 ? (m.permissions || []).filter(p => /[:<]/.test(p)) : [])]
      const okP = (req.permissions || []).every(p => cur.permissions.includes(p))
      const okO = (req.origins || []).every(o => origins.some(g => covers(g, o)))
      return okP && okO
    })
  }
  return true
}

module.exports = { install, hostAllowed, targetFrames, urlMatches, covers }
