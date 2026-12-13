/* Lumen browser chrome. Everything moves on springs (see spring.js). No emoji anywhere. */
const api = window.lumenUI
const $ = s => document.querySelector(s)
const params = new URLSearchParams(location.search)
const IS_MAC = params.get('platform') === 'darwin'
const INCOGNITO = params.get('incognito') === '1'
// a little window: a link from another app, in a small floating window with a minimal toolbar (src/main.js openLittle)
const LITTLE = params.get('little') === '1'
if (LITTLE) document.body.classList.add('little')
document.body.classList.toggle('nonmac', !IS_MAC)
document.body.classList.toggle('incognito', INCOGNITO)

let S = { tabs: [], activeId: null, url: '', canBack: false, canForward: false, bookmarked: false, blocked: 0, secure: true, zoom: 100 }
let settings = { motion: 'calm', sidebarCollapsed: false, sidebarWidth: 248, accent: '#5b8cff' }
// Wisp: the brand mark is the app icon you picked (Settings, Appearance, App icon), light or dark with the system
const WISP_ICONS = ['violet', 'sunset', 'teal', 'emerald', 'rose', 'gold', 'ocean', 'candy', 'berry', 'lime', 'glacier', 'graphite']
const wispIcon = () => `../pages/icons/${WISP_ICONS.includes(settings.appIcon) ? settings.appIcon : 'violet'}-${matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'}.png`
let engines = {}
let downloads = []
let updateState = {}

let ROW = 36
let GUT = 8
Jelly.init({
  buttons: '.ib, .btn, .pin, .site, .update, .wincontrols button, .tab .x, .tab .add, .tab .audio, .tab .rl, .privchip, .tg-x, .popover .seg button, .mm-tile, .qa, .bm, .ai-chip, .ai-send, .tg-close, .trm-go',
  cards: '.prompt, .newtab',
  press: '.popover .item, .res',
})
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

// ---------------------------------------------------------------- icons on static buttons
const setIcon = (sel, name) => { const el = $(sel); if (el) el.insertAdjacentHTML('afterbegin', ICONS[name]) }
setIcon('#btn-sidebar', 'sidebar'); setIcon('#btn-back', 'back'); setIcon('#btn-forward', 'forward'); setIcon('#btn-reload', 'reload')
setIcon('#btn-star', 'star'); setIcon('#btn-settings', 'gear'); setIcon('#btn-downloads', 'download'); setIcon('#btn-split', 'split'); setIcon('#btn-menu', 'more')
setIcon('#find-prev', 'back'); setIcon('#find-next', 'forward'); setIcon('#find-close', 'close')
$('#find-prev').firstChild.style.transform = 'rotate(90deg)'; $('#find-next').firstChild.style.transform = 'rotate(90deg)'
$('.newtab .plus').innerHTML = ICONS.plus
$('#find-ic').innerHTML = ICONS.search
if (INCOGNITO) { const pc = $('#privchip'); pc.innerHTML = `${ICONS.mask}<span>Private</span>`; pc.classList.add('show') }
// 4.6.8: a small emerald Update pill instead of a card that covers the page. It shows only once an update is staged.
const UP_ARROW = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M8 12.6V3.6M4.6 7 8 3.6 11.4 7"/></svg>'
const UP_CHEV = '<svg viewBox="0 0 16 16" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m4.6 6.4 3.4 3.4 3.4-3.4"/></svg>'
$('#btn-update').innerHTML = `<i class="up-orb">${UP_ARROW}</i><span class="up-l">Update</span><span class="up-chev" title="More">${UP_CHEV}</span>`
$('#btn-update').title = 'A new Wisp is ready. Restart to update'
LKeys.mac = IS_MAC
// 4.6.2: every shortcut hint goes through LKeys (ui/icons.js): one order, one keycap per key
$('#kbd-newtab').outerHTML = LKeys.caps('Cmd T').replace('<span class="keys"', '<span id="kbd-newtab" class="keys nt-keys"')
$('#uhint').innerHTML = LKeys.caps('Cmd K')
$('#uhint').addEventListener('click', e => { e.stopPropagation(); openCmd('newtab') })
if (!IS_MAC) {
  $('#wincontrols').innerHTML = `<button data-w="close" class="x" title="Close">${ICONS.winClose}</button><button data-w="min" title="Minimize">${ICONS.winMin}</button><button data-w="max" title="Maximize">${ICONS.winMax}</button>`
  $('#wincontrols').addEventListener('click', e => { const b = e.target.closest('button'); if (b) api.do('windowControl', b.dataset.w) })
}

// ---------------------------------------------------------------- favicons
function hue(str) { let h = 0; for (const c of str) h = (h * 31 + c.charCodeAt(0)) % 360; return h }
function hostOf(url) { try { return new URL(url).host.replace(/^www\./, '') } catch { return '' } }
function favHTML(t) {
  const url = t.url || ''
  if (url.startsWith('lumen://')) {
    const page = hostOf(url).split('.')[0] || url.slice(8).split('/')[0]
    if (page === 'newtab') return `<span class="fav wfav"><img src="${wispIcon()}" alt=""></span>`
    const map = { newtab: 'globe', settings: 'gear', history: 'clock', downloads: 'download', bookmarks: 'star', passwords: 'key', extensions: 'puzzle', error: 'globe' }
    return `<span class="fav" style="color:var(--fg2)">${ICONS[map[page] || 'globe']}</span>`
  }
  const host = hostOf(url)
  const letter = esc((host[0] || '?').toUpperCase())
  // letter tile: a two-tone glass gem in a color picked from the site name
  const fallback = `<span class="fav lf" style="--fh:${hue(host)}">${letter}</span>`
  if (!t.favicon) return fallback
  return `<img src="${esc(t.favicon)}" draggable="false" data-fallback="${esc(fallback)}">`
}
// for long lists (the bookmarks bar, its popover): icons load only when their row is shown, so 200 bookmarks do not
// start 200 favicon downloads at launch (chips that do not fit are hidden and never fetch theirs)
const lazyFav = t => favHTML(t).replace('<img ', '<img loading="lazy" ')
document.addEventListener('error', e => {
  const img = e.target
  if (img.tagName === 'IMG' && img.dataset.fallback) img.outerHTML = img.dataset.fallback
}, true)

function titleOf(t) {
  if (t.title) return t.title
  if ((t.url || '').startsWith('lumen://newtab')) return 'New Tab'
  return hostOf(t.url) || t.url || 'New Tab'
}

// ---------------------------------------------------------------- layout (sidebar + content rect, all sprung)
const sidebar = $('#sidebar')
let sidebarW = 248
let collapsed = false
let peeking = false
const sideX = new Spring(0, 'calm', () => queueLayout())      // content left edge offset (sidebar visible amount)
const findH = new Spring(0, 'calm', () => queueLayout())
const barH = new Spring(88, 'calm', () => queueLayout())
const AI_W = 440
const aiW = new Spring(0, 'calm', () => queueLayout())     // width taken by the AI panel on the right   // height of the top bar in the tabs-on-top layout
new ResizeObserver(() => { if (TOP) barH.to(sidebar.offsetHeight) }).observe(sidebar)
const peekX = new Spring(0, 'calm', v => { sidebar.style.transform = `translateX(${v}px)` })
let layoutQueued = false
function queueLayout() { if (!layoutQueued) { layoutQueued = true; requestAnimationFrame(doLayout) } }
let lastRectKey = ''
function doLayout() {
  layoutQueued = false
  const W = innerWidth, H = innerHeight
  const left = LITTLE ? 6 : TOP ? GUT : Math.round(GUT + sideX.value)
  const barTop = LITTLE ? 46 : TOP ? Math.round(barH.value) : GUT
  const top = Math.round(barTop + findH.value)
  const aiw = Math.max(0, aiW.value)
  const live = LITTLE ? { x: left, y: top, width: Math.max(80, W - 12 - aiw), height: Math.max(80, H - top - 6) } : { x: left, y: top, width: Math.max(80, W - left - GUT - aiw), height: Math.max(80, H - top - GUT) }
  const ap = $('#aipanel')
  Object.assign(ap.style, { top: top + 'px', height: live.height + 'px', width: (AI_W - GUT) + 'px', transform: `translateX(${AI_W - aiw}px)`, opacity: Math.min(1, aiw / (AI_W * 0.6)), visibility: aiw < 2 ? 'hidden' : 'visible' })
  // 4.2: the web page is resized at most twice per animation, never on every frame (a site re-laying itself out 60
  // times a second is what made opening the AI panel, the find bar or the sidebar stutter on heavy pages). While the
  // chrome animates, the page takes the space both the current and the final layout leave it: it gives room up at
  // once (the panel then slides into the space) and only grows when the animation has finished.
  const moving = [sideX, barH, findH, aiW].some(sp => sp.value !== sp.target)
  let rect = live
  if (moving) {
    const tl = LITTLE ? 6 : TOP ? GUT : Math.round(GUT + sideX.target), tt = Math.round((LITTLE ? 46 : TOP ? Math.round(barH.target) : GUT) + findH.target)
    const tg = LITTLE ? { x: tl, y: tt, width: Math.max(80, W - 12 - Math.max(0, aiW.target)), height: Math.max(80, H - tt - 6) } : { x: tl, y: tt, width: Math.max(80, W - tl - GUT - Math.max(0, aiW.target)), height: Math.max(80, H - tt - GUT) }
    // the page as it is now, cut down to what the final layout gives it: shrinking happens at once (and a spring
    // overshooting its target never makes the page follow it), growing waits until the animation is over
    const p = pageRect || live
    const x = Math.max(p.x, tg.x), y = Math.max(p.y, tg.y), r = Math.min(p.x + p.width, tg.x + tg.width), b = Math.min(p.y + p.height, tg.y + tg.height)
    rect = { x, y, width: Math.max(80, r - x), height: Math.max(80, b - y) }
  }
  const ds = document.documentElement.style
  { const lb = $('#loadbar'); lb.style.left = (rect.x + 12) + 'px'; lb.style.width = Math.max(0, rect.width - 24) + 'px'; lb.style.top = (rect.y - 5) + 'px' }
  ds.setProperty('--cx', rect.x + 'px'); ds.setProperty('--cy', rect.y + 'px'); ds.setProperty('--cw', rect.width + 'px'); ds.setProperty('--ch', rect.height + 'px')
  // cut a hole the exact shape of the page (rounded corners included) so no dark corner shows through
  // (the Nova nebula behind the chrome gets the same hole, so it never covers the page while an overlay is up)
  {
    const { x, y, width: w, height: h } = rect, r = document.body.classList.contains('compact') ? 8 : 10
    const hole = `path(evenodd, "M0 0H${innerWidth}V${innerHeight}H0Z M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z")`
    const tb = $('#themebg'), nb = $('#nova-bg')
    if (tb && document.body.classList.contains('themed') && tb.style.clipPath !== hole) tb.style.clipPath = hole
    if (nb && nb.dataset.hole !== hole) { nb.dataset.hole = hole; nb.style.clipPath = hole }
  }
  const sh = $('#content-shadow')
  Object.assign(sh.style, { left: rect.x + 'px', top: rect.y + 'px', width: rect.width + 'px', height: rect.height + 'px' })
  const fb = $('#findbar')
  const fbW = Math.min(420, rect.width - 16)
  Object.assign(fb.style, { left: (rect.x + rect.width - fbW) + 'px', top: barTop + 'px', width: fbW + 'px', opacity: Math.min(1, findH.value / 46), transform: `translateY(${(findH.value - 46) * 0.25}px)` })
  if (!TOP && (!collapsed || peeking)) sidebar.style.width = sidebarW + 'px'
  $('#resizer').style.left = (sidebarW - 4) + 'px'
  pageRect = rect
  placeSplitbar()
  const key = JSON.stringify(rect)
  if (key !== lastRectKey) { lastRectKey = key; api.do('layout', rect) }
}
addEventListener('resize', queueLayout)

function setCollapsed(c, { save = true, instant = false } = {}) {
  if (TOP) c = false
  collapsed = c
  document.body.classList.toggle('collapsed', c)
  const target = c ? 0 : sidebarW - GUT
  if (instant) sideX.set(target); else sideX.to(target)
  if (c) { if (instant) peekX.set(-sidebarW - 12); else peekX.to(-sidebarW - 12) }
  else {
    const wasPeeking = peeking
    peeking = false; sidebar.classList.remove('peek'); peekX.to(0)
    if (wasPeeking && !overlayOpen) api.do('overlay', false)
  }
  api.do('trafficLights', !c, TOP ? { x: 16, y: settings.compact ? 11 : 15 } : { x: 16, y: 18 })
  if (save) api.do('setSetting', 'sidebarCollapsed', c)
}
$('#btn-sidebar').onclick = () => setCollapsed(!collapsed)

// peek the sidebar while collapsed
let peekCloseTimer
function openPeek() {
  if (TOP || !collapsed || peeking) return
  peeking = true
  api.do('overlay', true)
  api.do('trafficLights', true)
  sidebar.classList.add('peek')
  peekX.set(-sidebarW - 12); peekX.to(0)
}
function closePeek() {
  if (!peeking || overlayOpen) return
  peekX.to(-sidebarW - 12)
  peekX.onRest = () => {
    peekX.onRest = null
    if (peekX.target < 0) { peeking = false; sidebar.classList.remove('peek'); api.do('trafficLights', false); if (!overlayOpen) api.do('overlay', false) }
  }
}
$('#peekzone').addEventListener('mouseenter', openPeek)
sidebar.addEventListener('mouseenter', () => clearTimeout(peekCloseTimer))
sidebar.addEventListener('mouseleave', () => { if (peeking && !prompts.length) peekCloseTimer = setTimeout(closePeek, 220) })

// resize the sidebar
$('#resizer').addEventListener('pointerdown', e => {
  e.preventDefault()
  const r = e.target; r.setPointerCapture(e.pointerId)
  const move = ev => { sidebarW = Math.max(200, Math.min(420, ev.clientX + 4)); sideX.set(sidebarW - 8); queueLayout() }
  const up = () => { r.removeEventListener('pointermove', move); r.removeEventListener('pointerup', up); api.do('setSetting', 'sidebarWidth', sidebarW) }
  r.addEventListener('pointermove', move); r.addEventListener('pointerup', up)
})

// ---------------------------------------------------------------- toolbar
$('#btn-back').onclick = () => api.do('back')
$('#btn-forward').onclick = () => api.do('forward')
$('#btn-reload').onclick = e => { const a = activeTab(); if (a && a.loading) api.do('stop'); else api.do('reload', e.shiftKey) }
$('#btn-star').onclick = () => api.do('bookmark')
$('#btn-settings').onclick = () => api.do('openPage', 'settings')
$('#btn-menu').onclick = () => openMainMenu()
$('#btn-split').onclick = () => toggleSplit()
// with tabs on top the + sits next to the tab you are in and opens the new tab right after it
$('#btn-newtab').onclick = () => { if (TOP && S.activeId && S.tabs.some(t => t.id === S.activeId && !t.pinned)) api.do('newTabAfter', S.activeId); else api.do('newTab') }
$('#urltext').onclick = () => openCmd('location')
$('#btn-site').onclick = () => openSiteInfo()
for (const [sel, fn] of [['#btn-menu', () => prefetchMenu()], ['#btn-site', () => prefetchSite()], ['#shield', () => prefetchSite()]]) { const el = $(sel); if (el) el.addEventListener('pointerenter', fn) }
$('#btn-downloads').onclick = () => openDownloads()
// the Update pill: a click restarts and installs (the restart screen plays); right-click or the chevron offers
// Restart now, What's new in X.Y.Z (the card, on demand) and Later (hidden until the next launch)
const updateMenuAt = e => { e.preventDefault(); e.stopPropagation(); const r = $('#btn-update').getBoundingClientRect(); api.do('update', 'menu', { x: r.left, y: r.bottom + 6 }) }
$('#btn-update').onclick = e => { if (upNote) { e.preventDefault(); endUpdatedNote(true); openWhatsNew(); return } if (!upShown) return api.do('update', 'check'); if (e.target.closest('.up-chev')) return updateMenuAt(e); api.do('update', 'install') }
$('#btn-update').addEventListener('contextmenu', e => { if (upNote || !upShown) { e.preventDefault(); return } updateMenuAt(e) })
// shows the pill (with its one spring entrance the first time it appears) or hides it
let upShown = false, upSpring = null
function setUpdateButton(b) {
  const el = $('#btn-update'), show = !!(b && b.show)
  if (upNote && !(b && b.note)) { if (!show) return; endUpdatedNote(false, true) }   // the note holds; a newer staged update takes the pill back
  if (show && !b.note) el.title = 'A new Wisp is ready. Restart to update'
  // Wisp: the button is always there. With nothing staged it is a quiet Updates pill that checks for a new Wisp
  // (not in the App Store build, which updates through the store)
  el.classList.toggle('idle', !show && document.documentElement.dataset.mas !== '1')
  if (!show && !upNote) { const l = el.querySelector('.up-l'); if (l) l.textContent = 'Updates'; el.title = 'Check for a new Wisp' }
  if (show && !b.note) { const l = el.querySelector('.up-l'); if (l) l.textContent = 'Update' }
  if (show === upShown) return
  upShown = show; el.classList.toggle('show', show)
  if (!show) { el.style.transform = ''; el.style.opacity = ''; return }
  const still = getMotion() === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches
  if (still || document.hidden) return
  // once, on a spring: transform and opacity only, and the springs stop when they settle
  upSpring = new SpringGroup({ s: 0.6, o: 0, y: 6 }, 'bounce', v => { el.style.transform = `translateY(${v.y.toFixed(2)}px) scale(${v.s.toFixed(4)})`; el.style.opacity = Math.max(0, Math.min(1, v.o)).toFixed(3) })
  upSpring.to({ s: 1, o: 1, y: 0 }); upSpring.onRest(() => { el.style.transform = ''; el.style.opacity = ''; upSpring = null })
}
window.__setUpdateButton = setUpdateButton

function toggleSplit() {
  if (S.splitId) return api.do('unsplit')
  const i = S.tabs.findIndex(t => t.id === S.activeId)
  const other = S.tabs[i + 1] || S.tabs[i - 1]
  if (other) api.do('split', other.id)
  else toast('Open another tab to use split view')
}
// Cmd K, Split View: pick the tab to put beside this one
function pickSplit() {
  if (S.tabs.filter(t => t.id !== S.activeId).length < 1) { toast('Open another tab to use split view'); return }
  setTimeout(() => openCmd('split', ''), 60)
}
const activeTab = () => S.tabs.find(t => t.id === S.activeId)

// ---------------------------------------------------------------- render state
// swap a button's icon only when it changes: rewriting the same SVG on every state update re-parsed it and dirtied
// the toolbar's style and layout for nothing
const iconHTML = new WeakMap()
const PI = d => `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`
const PERM_ICONS = {
  mic: PI('<rect x="5.75" y="1.75" width="4.5" height="8" rx="2.25"/><path d="M3.25 7.75a4.75 4.75 0 0 0 9.5 0M8 12.5v2"/>'),
  bell: PI('<path d="M4 11.5V7a4 4 0 0 1 8 0v4.5l1.25 1.25H2.75z"/><path d="M6.5 14a1.6 1.6 0 0 0 3 0"/>'),
  screen: PI('<rect x="1.75" y="2.5" width="12.5" height="8.5" rx="1.75"/><path d="M5.5 14h5M8 11v3"/>'),
  plug: PI('<path d="M5.5 1.75v3M10.5 1.75v3M3.75 4.75h8.5V7a4.25 4.25 0 0 1-8.5 0zM8 11.25v3"/>'),
  cookie: PI('<path d="M13.9 8.6A6 6 0 1 1 7.4 2.1a2.2 2.2 0 0 0 2.7 2.7 2.2 2.2 0 0 0 3.8 3.8z"/><path d="M5.5 6.5v.1M6.5 10.5v.1M10 9.5v.1"/>'),
}
function setHTML(el, html) { if (iconHTML.get(el) === html) return; iconHTML.set(el, html); el.innerHTML = html }
function renderChrome() {
  const a = activeTab()
  $('#btn-back').disabled = !S.canBack
  $('#btn-forward').disabled = !S.canForward
  setHTML($('#btn-reload'), a && a.loading ? ICONS.stop : ICONS.reload)
  $('#btn-translate').classList.toggle('on', !!S.translated)
  setHTML($('#btn-star'), S.bookmarked ? ICONS.starFill : ICONS.star)
  $('#btn-star').classList.toggle('on', S.bookmarked)
  $('#btn-split').classList.toggle('on', !!S.splitId)
  const url = S.url || ''
  const ut = $('#urltext')
  let host = '', path = ''
  if (!url || url.startsWith('lumen://newtab')) { ut.classList.add('empty'); host = 'Search or enter address' }
  else {
    ut.classList.remove('empty')
    if (url.startsWith('lumen://')) {
      // 4.6.1 (audit L-07): the library pages and About live under lumen://settings, but each says its own name
      const [p, sub] = url.slice(8).split(/[/?#]/)
      const OWN = { history: 'History', downloads: 'Downloads', parcels: 'Parcels', bookmarks: 'Bookmarks', readlater: 'Read later', passwords: 'Passwords', extensions: 'Extensions', about: 'About Wisp', highlights: 'Highlights', archive: 'Archived tabs' }
      host = (p === 'settings' && OWN[sub]) || OWN[p] || p.charAt(0).toUpperCase() + p.slice(1); path = ''
    }
    else { try { const u = new URL(url); host = u.host.replace(/^www\./, ''); path = (u.pathname === '/' ? '' : u.pathname) + u.search } catch { host = url } }
  }
  ut.querySelector('.host').textContent = host
  ut.querySelector('.path').textContent = path
  const site = $('#btn-site')
  setHTML(site, url.startsWith('lumen://') || !url ? ICONS.search : (S.secure ? ICONS.tune : ICONS.unlock))
  site.classList.toggle('insecure', !S.secure && !!url && !url.startsWith('lumen://'))
  const rp = $('#readpill'), rm = S.readMin || 0
  if (rp.dataset.m !== String(rm)) { rp.dataset.m = rm; rp.textContent = rm ? rm + ' min read' : ''; rp.classList.toggle('show', !!rm); if (rm) requestAnimationFrame(() => Jelly.kick && Jelly.kick(rp, 0.6, 0.5)) }
  // 4.6.11: the camera, microphone or screen in use: an emerald dot in the address bar; click for the site's permissions
  const cap = $('#capdot'), c = S.capture
  if (cap) {
    if (!cap.dataset.bound) { cap.dataset.bound = 1; cap.addEventListener('click', e => { e.stopPropagation(); openSiteInfo() }) }
    const what = c ? [c.screen ? 'your screen' : '', c.video ? 'your camera' : '', c.audio ? 'your microphone' : ''].filter(Boolean) : []
    const kind = c ? (c.screen ? 'screen' : c.video ? 'camera' : 'mic') : ''
    if (cap.dataset.k !== kind) { cap.dataset.k = kind; setHTML(cap, kind ? `<i class="cd"></i>${kind === 'screen' ? PERM_ICONS.screen : kind === 'camera' ? ICONS.camera : PERM_ICONS.mic}` : ''); if (kind) requestAnimationFrame(() => Jelly.kick && Jelly.kick(cap, 0.7, 0.6)) }
    cap.classList.toggle('show', !!kind)
    const label = kind ? 'This tab is using ' + what.join(' and ').replace(/ and (?=.* and )/, ', ') + '. Click for permissions.' : ''
    if (cap.getAttribute('aria-label') !== label) { cap.title = label; cap.setAttribute('aria-label', label) }
  }
  const sh = $('#shield')
  if (!sh.dataset.bound) { sh.dataset.bound = 1; sh.addEventListener('click', e => { e.stopPropagation(); openSiteInfo() }) }
  sh.textContent = S.blocked > 999 ? '999+' : S.blocked
  sh.classList.toggle('show', S.blocked > 0 || !!S.adOff)
  sh.classList.toggle('off', !!S.adOff)
  if (S.adOff) sh.textContent = 'OFF'
  sh.title = S.adOff ? 'Ad blocker is off for this site' : S.blocked + ' ads and trackers blocked'
  document.title = a ? titleOf(a) : 'Wisp'
}

// ---------------------------------------------------------------- tabs list (springs)
const tabsEl = $('#tabs'), pinsEl = $('#pins'), pill = $('#pill')
Jelly.smoothScroll($('#tablist'))
const tabViews = new Map() // id -> { el, g: SpringGroup }
// Tabs run down the sidebar, or across the top bar when the layout is "top". p = position along that axis.
let TOP = false
const GAP = 6
let tabW = 200
const stepOf = () => TOP ? tabW + GAP : ROW
// 4.6: tab group colours are calm, deep tones that sit with paper and ink (the names stay, so saved groups keep theirs)
const GROUP_COLORS = { blue: '#4a6585', purple: '#665a84', pink: '#94596b', orange: '#9c6a42', yellow: '#8f7a3e', green: '#4d7659', teal: '#3e7272', gray: '#7d786f' }
const groupOf = id => (S.groups || []).find(g => g.id === id)
const headW = g => g.collapsed ? Math.min(150, 34 + g.name.length * 7) : Math.min(150, 26 + g.name.length * 7)
const HEAD_H = () => ROW - 8
// where every tab and group header sits along the tab axis, for a given order of tab objects
// with tabs on top the + rides right after the tab you are in, so the tabs after it make room for it
const PLUS_W = 36
function plusAnchorOf(list) {
  const vis = list.filter(t => !(t.group && groupOf(t.group) && groupOf(t.group).collapsed))
  return (vis.find(t => t.id === S.activeId) || vis[vis.length - 1] || {}).id
}
function layoutOf(list) {
  const pos = new Map(), heads = [], hidden = new Set()
  let p = 0, cur = null, plus = 0
  const anchor = TOP ? plusAnchorOf(list) : null
  for (const t of list) {
    const g = t.group && groupOf(t.group)
    if (g && (!cur || cur.id !== g.id)) {
      cur = g
      const size = TOP ? headW(g) : HEAD_H()
      heads.push({ g, p, size })
      p += size + (TOP ? GAP : 0)
    }
    if (!g) cur = null
    if (g && g.collapsed) { pos.set(t.id, Math.max(0, p - (TOP ? GAP : 0) - (TOP ? headW(g) : HEAD_H()))); hidden.add(t.id); continue }
    pos.set(t.id, p)
    p += stepOf()
    if (TOP && t.id === anchor) { plus = p - GAP + 4; p += PLUS_W }
  }
  return { pos, heads, hidden, plus, total: Math.max(0, p - (TOP ? GAP : 0)) }
}
let LAYOUT = { pos: new Map(), heads: [], hidden: new Set(), plus: 0, total: 0 }
function measureTabW(n) {
  const list = S.tabs.filter(t => !t.pinned)
  const vis = list.filter(t => !(t.group && groupOf(t.group) && groupOf(t.group).collapsed)).length
  const seenG = new Set(); let heads = 0
  for (const t of list) { const g = t.group && groupOf(t.group); if (g && !seenG.has(g.id)) { seenG.add(g.id); heads += headW(g) + GAP } }
  // with tabs on top, leave room for the new tab button that follows the last tab
  const avail = ($('#tablist').clientWidth || 600) - heads - (TOP ? PLUS_W + 8 : 0)
  tabW = Math.max(84, Math.min(220, Math.floor((avail - Math.max(0, vis - 1) * GAP) / Math.max(1, vis))))
}
const pillG = new SpringGroup({ p: 0, o: 0, s: 1, w: 200 }, 'calm', v => {
  pill.style.transform = TOP ? `translateX(${v.p}px) scale(${v.s})` : `translateY(${v.p}px) scale(${v.s})`
  if (TOP) pill.style.width = v.w + 'px'; else pill.style.width = ''
  pill.style.opacity = Math.max(0, Math.min(1, v.o))
})
let drag = null
let lastScrollKey = ''

function tabInner(t) {
  // a crashed or frozen tab says so right on the tab, with its own Reload button
  const broken = t.crashed || t.hung
  const icon = t.crashed ? `<span class="fav sick">${ICONS.crash}</span>` : t.hung ? `<span class="fav sick hung">${ICONS.hourglass}</span>` : favHTML(t)
  return `<span class="icon">${icon}${t.loading && !broken ? '<span class="spinner"></span>' : ''}</span>
    <span class="title">${esc(titleOf(t))}${broken ? `<small class="tstate">${t.crashed ? 'Crashed' : 'Not responding'}</small>` : ''}</span>
    ${broken ? `<button class="rl" title="${t.crashed ? 'This tab crashed. Reload it' : 'This page is not responding. Reload it'}">${ICONS.reload}</button>` : ''}
    <span class="split-badge">SPLIT</span>
    <span class="eq"><i></i><i></i><i></i></span>
    <button class="audio" title="${soundTip(t)}">${t.muted || t.bgMuted ? ICONS.muted : t.bgPaused ? ICONS.speakerPause : ICONS.speaker}</button>
    <button class="add" title="New tab next to this one">${ICONS.plus}</button>
    <button class="x" title="Close tab">${ICONS.close}</button>`
}
function tabSig(t) { return [t.title, t.url, t.favicon, t.loading, t.muted, t.audible, t.crashed, t.hung, t.bgPaused, t.bgMuted, t.keepBg].join('|') }
// 4.6.14: the speaker on a tab says what its sound is doing; a click opens its menu (Mute, Keep playing in the background)
function soundTip(t) {
  return t.muted ? 'Muted. Sound options' : t.bgPaused ? 'Paused while you are away. Sound options' : t.bgMuted ? 'Muted while you are away. Sound options' : t.keepBg ? 'Keeps playing in the background. Sound options' : 'Sound options'
}

// a click on a tab shows it as the tab in front in this same frame; the browser's state (which follows a few
// milliseconds later) then fills in the rest of the toolbar
function localActivate(id) {
  if (S.activeId === id || !S.tabs.some(t => t.id === id)) return
  S = { ...S, activeId: id }
  renderTabs()
}
// a closed tab starts leaving the strip in this same frame (the browser picks the next tab; this guesses the same
// neighbour it does, and the state that follows settles it)
function localClose(id) {
  const i = S.tabs.findIndex(t => t.id === id); if (i < 0 || S.tabs.length < 2) return
  const tabs = S.tabs.filter(t => t.id !== id)
  let activeId = S.activeId
  if (activeId === id) { const n = tabs[Math.min(i, tabs.length - 1)]; activeId = n ? n.id : null }
  S = { ...S, tabs, activeId }
  renderTabs()
}
function renderTabs() {
  const pinned = S.tabs.filter(t => t.pinned)
  const list = S.tabs.filter(t => !t.pinned)
  if (TOP) measureTabW(list.length)
  // narrow tabs on top drop their extras so nothing spills past the tab
  tabsEl.classList.toggle('narrow', TOP && tabW < 132); tabsEl.classList.toggle('tiny', TOP && tabW < 100)
  const step = stepOf()
  LAYOUT = layoutOf(list)

  // pinned tabs
  const pinIds = pinned.map(t => String(t.id)).join(',')
  if (pinsEl.dataset.ids !== pinIds) {
    pinsEl.dataset.ids = pinIds
    pinsEl.innerHTML = pinned.map(t => `<div class="pin" data-id="${t.id}" title="${esc(titleOf(t))}">${favHTML(t)}<span class="dot"></span></div>`).join('')
  }
  for (const t of pinned) {
    const el = pinsEl.querySelector(`[data-id="${t.id}"]`)
    if (!el) continue
    el.classList.toggle('active', t.id === S.activeId)
    el.classList.toggle('asleep', t.asleep)
    el.classList.toggle('audible', t.audible)
    el.classList.toggle('crashed', !!t.crashed); el.classList.toggle('hung', !t.crashed && !!t.hung)
    el.title = titleOf(t) + (t.crashed ? ' (crashed, click to reload)' : t.hung ? ' (not responding)' : '')
  }

  // list
  const seen = new Set()
  list.forEach((t, i) => {
    seen.add(t.id)
    let v = tabViews.get(t.id)
    const p = LAYOUT.pos.get(t.id)
    if (!v) {
      const el = document.createElement('div')
      el.className = 'tab'
      el.dataset.id = t.id
      el.innerHTML = tabInner(t)
      tabsEl.appendChild(el)
      v = { el, sig: tabSig(t) }
      const paint = st => {
        const q = v.q ? Math.max(-0.075, Math.min(0.075, v.q.value)) : 0
        el.style.transform = (TOP ? `translate(${st.p}px, ${st.e}px)` : `translate(${st.e}px, ${st.p}px)`) + ` scale(${st.s * (1 + q)}, ${st.s * (1 - q)})`
        el.style.opacity = Math.max(0, Math.min(1, st.o))
        if (TOP) el.style.width = tabW + 'px'; else el.style.width = ''
      }
      v.paint = paint
      v.g = new SpringGroup({ p, o: 0, s: 0.9, e: TOP ? 10 : -14 }, 'calm', paint)
      v.q = new Spring(0, 'bounce', () => paint(v.g.state))
      v.g.to({ o: 1, s: 1, e: 0 })
      tabViews.set(t.id, v)
      bindTab(v, t.id)
    } else if (v.sig !== tabSig(t)) {
      v.sig = tabSig(t)
      v.el.innerHTML = tabInner(t)
    }
    v.index = i
    const hid = LAYOUT.hidden.has(t.id)
    if (!(drag && drag.id === t.id && drag.active)) v.g.to(hid ? { p, o: 0, s: 0.85 } : { p, o: 1, s: 1 })
    v.el.style.pointerEvents = hid ? 'none' : ''
    const g = t.group && groupOf(t.group)
    v.el.classList.toggle('grouped', !!g)
    if (g) v.el.style.setProperty('--gc', GROUP_COLORS[g.color] || g.color)
    v.paint(v.g.state)
    v.el.classList.toggle('active', t.id === S.activeId)
    v.el.classList.toggle('asleep', t.asleep)
    v.el.classList.toggle('audible', t.audible)
    v.el.classList.toggle('muted', t.muted)
    v.el.classList.toggle('bgpaused', !!t.bgPaused); v.el.classList.toggle('bgmuted', !!t.bgMuted); v.el.classList.toggle('keepbg', !!t.keepBg)
    v.el.classList.toggle('crashed', !!t.crashed)
    v.el.classList.toggle('hung', !t.crashed && !!t.hung)
    v.el.classList.toggle('insplit', t.id === S.splitId || (S.splitId && t.id === S.activeId))
    v.el.title = titleOf(t) + (t.crashed ? ' (crashed)' : t.hung ? ' (not responding)' : '')
  })
  for (const [id, v] of tabViews) {
    if (seen.has(id) || v.leaving) continue
    v.leaving = true
    v.el.style.pointerEvents = 'none'
    v.g.to({ o: 0, s: 0.9, e: TOP ? 8 : -8 })
    v.g.onRest(() => { v.el.remove(); tabViews.delete(id) })
  }
  if (TOP) { tabsEl.style.height = ''; tabsEl.style.width = LAYOUT.total + 'px'; plusG.to({ p: LAYOUT.plus }) }
  else { tabsEl.style.width = ''; tabsEl.style.height = LAYOUT.total + 'px' }
  renderGroupHeads()

  const act = tabViews.get(S.activeId)
  if (act && !act.leaving && !LAYOUT.hidden.has(S.activeId)) {
    const p = LAYOUT.pos.get(S.activeId)
    if (pillG.state.o < 0.05) pillG.set({ p, w: tabW })
    pillG.to({ p, o: 1, w: tabW })
    // only when the tab in front or the strip's size changed: scrolling into view forces a layout on every state update
    const sk = S.activeId + '|' + LAYOUT.total + '|' + tabW + '|' + TOP
    if (!drag && sk !== lastScrollKey) { lastScrollKey = sk; act.el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); if (TOP) $('#tablist').scrollTop = 0 }
    // all tabs fit: never leave the strip scrolled sideways (a resize mid-spring can leave a stale scroll behind)
    if (TOP && !drag) { const tl = $('#tablist'); if (LAYOUT.total <= tl.clientWidth && tl.scrollLeft) tl.scrollLeft = 0 }
  } else pillG.to({ o: 0 })
}

// group headers: a colored chip in the top bar, a labelled row in the sidebar
const headViews = new Map()
function renderGroupHeads() {
  const seen = new Set()
  for (const h of LAYOUT.heads) {
    seen.add(h.g.id)
    let v = headViews.get(h.g.id)
    if (!v) {
      const el = document.createElement('div')
      el.className = 'ghead'
      el.dataset.gid = h.g.id
      el.innerHTML = '<i></i><span class="gn"></span><b class="gc"></b>'
      tabsEl.appendChild(el)
      v = { el }
      v.g = new SpringGroup({ p: h.p, o: 0, s: 0.8 }, 'jelly', st => {
        el.style.transform = (TOP ? `translateX(${st.p}px)` : `translateY(${st.p}px)`) + ` scale(${st.s})`
        el.style.opacity = Math.max(0, Math.min(1, st.o))
      })
      el.addEventListener('click', () => { if (!el.querySelector('[contenteditable]')) api.do('groupToggle', el.dataset.gid) })
      el.addEventListener('contextmenu', e => { e.preventDefault(); api.do('groupMenu', el.dataset.gid) })
      el.addEventListener('dblclick', e => { e.preventDefault(); renameGroup(el.dataset.gid) })
      headViews.set(h.g.id, v)
      v.leaving = false
    }
    v.el.style.setProperty('--gc', GROUP_COLORS[h.g.color] || h.g.color)
    v.el.querySelector('.gn').textContent = h.g.name
    v.el.querySelector('.gc').textContent = h.g.collapsed ? String(S.tabs.filter(t => t.group === h.g.id).length) : ''
    v.el.classList.toggle('collapsed', !!h.g.collapsed)
    if (TOP) v.el.style.width = h.size + 'px'; else v.el.style.width = ''
    v.g.to({ p: h.p, o: 1, s: 1 })
  }
  for (const [id, v] of headViews) {
    if (seen.has(id)) continue
    headViews.delete(id)
    v.g.to({ o: 0, s: 0.8 })
    v.g.onRest(() => v.el.remove())
  }
}
function renameGroup(gid) {
  const v = headViews.get(gid); if (!v) return
  const n = v.el.querySelector('.gn')
  n.contentEditable = 'plaintext-only'; n.focus()
  v.el.classList.add('editing'); n.spellcheck = false
  requestAnimationFrame(() => Jelly.kick && Jelly.kick(n, 0.5, 0.3))
  const sel = getSelection(); sel.selectAllChildren(n)
  const done = save => { v.el.classList.remove('editing'); n.removeAttribute('contenteditable'); n.onblur = n.onkeydown = null; if (save) api.do('groupRename', gid, n.textContent.trim()); else renderTabs() }
  n.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); done(true) } else if (e.key === 'Escape') done(false) }
  n.onblur = () => done(true)
}

// tabs on top never scroll up and down: a new tab sliding in from below would otherwise leave the row a few pixels high
$('#tablist').addEventListener('scroll', e => { if (TOP && e.currentTarget.scrollTop) e.currentTarget.scrollTop = 0 }, { passive: true })
const plusDock = document.createElement('div'); plusDock.id = 'plusdock'
const plusG = new SpringGroup({ p: 0 }, 'calm', v => { plusDock.style.transform = `translateX(${v.p}px)` })
function setTabLayout(top) {
  TOP = top
  document.body.classList.toggle('toplayout', top)
  // 4.1.1: with tabs on top the new tab button sits right after the last tab, like Chrome; on the side it goes back
  // above the tab list. Same button, same handlers, just moved.
  { const nb = $('#btn-newtab'), tl = $('#tablist')
    if (top && nb.parentElement !== plusDock) { plusDock.appendChild(nb); tabsEl.appendChild(plusDock) }
    else if (!top && nb.parentElement === plusDock) { tl.parentElement.insertBefore(nb, tl); plusDock.remove() } }
  // re-seat every tab and the pill on the new axis without animating across the screen
  const list = S.tabs.filter(t => !t.pinned)
  if (TOP) measureTabW(list.length)
  LAYOUT = layoutOf(list)
  for (const [id, v] of tabViews) { v.g.set({ p: LAYOUT.pos.get(id) || 0, e: 0 }) }
  for (const [, v] of headViews) v.el.remove()
  headViews.clear()
  pillG.set({ p: LAYOUT.pos.get(S.activeId) || 0, w: tabW })
  plusG.set({ p: LAYOUT.plus })
  renderTabs()
}
addEventListener('resize', () => { if (TOP) renderTabs() })

function bindTab(v, id) {
  const el = v.el
  const coord = e => TOP ? e.clientX : e.clientY
  el.addEventListener('pointerdown', e => {
    if (e.button === 1) { e.preventDefault(); return }
    if (e.button !== 0 || e.target.closest('.x, .audio, .add, .rl')) return
    drag = { id, active: false, start: coord(e), startPos: LAYOUT.pos.get(id) || 0, index: v.index, wasActive: S.activeId === id && e.detail < 2 }
    el.setPointerCapture(e.pointerId)
    // press squashes the tab a little
    v.g.to({ s: 0.97 })
  })
  el.addEventListener('pointermove', e => {
    if (!drag || drag.id !== id) return
    const d = coord(e) - drag.start
    if (!drag.active && Math.abs(d) > 4) { drag.active = true; el.classList.add('dragging'); v.g.to({ s: 1.02 }) }
    if (!drag.active) return
    const all = S.tabs.filter(t => !t.pinned)
    const p = Math.max(-6, Math.min(LAYOUT.total - stepOf() + 6 + GAP, drag.startPos + d))
    v.g.set({ p })
    // pick the slot whose position is closest to where the tab is being held
    const me = all.find(t => t.id === id), others = all.filter(t => t.id !== id)
    let best = 0, bestD = Infinity, bestL = null
    for (let k = 0; k <= others.length; k++) {
      const o = others.slice(); o.splice(k, 0, me)
      const L = layoutOf(o), dd = Math.abs(L.pos.get(id) - p)
      if (dd < bestD) { bestD = dd; best = k; bestL = L }
    }
    drag.index = best; drag.L = bestL
    for (const t of others) { const o = tabViews.get(t.id); if (o) o.g.to({ p: bestL.pos.get(t.id) }) }
    for (const h of bestL.heads) { const hv = headViews.get(h.g.id); if (hv) hv.g.to({ p: h.p }) }
    if (S.activeId !== id) { if (tabViews.get(S.activeId) && bestL.pos.has(S.activeId)) pillG.to({ p: bestL.pos.get(S.activeId) }) }
    else pillG.set({ p })
  })
  const end = e => {
    if (!drag || drag.id !== id) return
    const d = drag; drag = null
    el.classList.remove('dragging')
    v.g.to({ s: 1 }, { velocity: d.active ? 0 : 1.4 })
    if (d.active) {
      // dropped: squash flat, then bounce once or twice
      v.q.to(0, { velocity: 3 })
      const pinnedCount = S.tabs.filter(t => t.pinned).length
      v.g.to({ p: d.L ? d.L.pos.get(id) : (LAYOUT.pos.get(id) || 0) })
      // reorder locally right away so nothing jumps, then tell the browser
      const moved = S.tabs.find(t => t.id === id)
      const rest = S.tabs.filter(t => t.id !== id)
      rest.splice(pinnedCount + d.index, 0, moved)
      S.tabs = rest
      renderTabs()
      api.do('move', id, pinnedCount + d.index)
    } else if (e.type === 'pointerup' && d.wasActive) {
      // 4.1.6: a click on the tab you are already on sends its page back to the top, and the tab hops up once
      Promise.resolve(api.do('scrollTop', id)).then(moved => { if (!moved) return; v.q.to(0, { velocity: -2.6 }); el.classList.remove('totop'); void el.offsetWidth; el.classList.add('totop') }, () => {})
    } else if (e.type === 'pointerup') { localActivate(id); api.do('activate', id) }
  }
  el.addEventListener('pointerup', end)
  el.addEventListener('pointercancel', end)
  el.addEventListener('auxclick', e => { if (e.button === 1) { localClose(id); api.do('close', id) } })
  el.addEventListener('click', e => {
    if (e.target.closest('.x')) { e.stopPropagation(); localClose(id); api.do('close', id) }
    else if (e.target.closest('.add')) { e.stopPropagation(); api.do('newTabAfter', id) }
    else if (e.target.closest('.audio')) { e.stopPropagation(); const r = e.target.closest('.audio').getBoundingClientRect(); api.do('soundMenu', id, { x: r.left, y: r.bottom + 6 }) }
    else if (e.target.closest('.rl')) { e.stopPropagation(); reloadTab(id) }
  })
  el.addEventListener('contextmenu', e => { e.preventDefault(); api.do('tabMenu', id) })
  // a double-click on a tab does nothing (pin lives in the tab's right-click menu and the command bar); the second
  // press must not start a text selection either
  el.addEventListener('mousedown', e => { if (e.detail > 1) e.preventDefault() })
  el.addEventListener('dblclick', e => e.stopPropagation())
}

pinsEl.addEventListener('click', e => {
  const p = e.target.closest('.pin'); if (!p) return
  const t = S.tabs.find(x => x.id === +p.dataset.id)
  if (t && (t.crashed || t.hung)) reloadTab(t.id); else { localActivate(+p.dataset.id); api.do('activate', +p.dataset.id) }
})
// reload a crashed or frozen tab: bring it forward, then reload (main rebuilds a crashed tab's view)
function reloadTab(id) {
  const go = () => api.do('reload')
  if (S.activeId === id) go(); else Promise.resolve(api.do('activate', id)).then(go, go)
}
// tell you when the tab you are looking at crashes or stops responding, with a Reload button right there
const tabHealth = new Map()
function watchTabHealth() {
  for (const t of S.tabs) {
    const was = tabHealth.get(t.id) || '', now = t.crashed ? 'crashed' : t.hung ? 'hung' : ''
    if (now && now !== was && t.id === S.activeId) toast(now === 'crashed' ? 'This tab crashed' : 'This page is not responding', { label: 'Reload', run: () => reloadTab(t.id) }, 'bad')
    tabHealth.set(t.id, now)
  }
}
pinsEl.addEventListener('auxclick', e => { const p = e.target.closest('.pin'); if (p && e.button === 1) api.do('close', +p.dataset.id) })
pinsEl.addEventListener('contextmenu', e => { const p = e.target.closest('.pin'); if (p) { e.preventDefault(); api.do('tabMenu', +p.dataset.id) } })
// double click empty tab area -> new tab
$('#tablist').addEventListener('dblclick', e => { if (e.target === $('#tablist') || e.target === tabsEl) api.do('newTab') })

// ---------------------------------------------------------------- overlay management
let overlayOpen = null // 'cmd' | 'pop' | null
const overlay = $('#overlay'), scrim = $('#scrim')
const scrimS = new Spring(0, 'calm', v => { scrim.style.opacity = Math.max(0, Math.min(1, v)) })
// 4.6.3: the page recedes under Cmd K. The page is its own view under this one, so nothing scales it: a frame drawn
// exactly over the page's rectangle (#recede) has a rounded window in it that shrinks to 98.5% (transform only), with
// the chrome's own colour around it and a soft ink dim inside, so the page reads as stepping back. No view moves.
const recede = $('#recede'), recedeHole = recede && recede.firstElementChild
const recedeS = new Spring(0, 'calm', v => {
  if (!recede) return
  const k = Math.max(0, Math.min(1.08, v))
  recedeHole.style.transform = `scale(${(1 - .015 * k).toFixed(5)})`
  recede.style.opacity = Math.min(1, k * 1.6).toFixed(3)
  if (v <= 0.001 && recedeS.target === 0) recede.classList.remove('on')
})
function recedePage(on) {
  if (!recede) return
  if (on) {
    const r = pageRect
    if (!r || document.body.classList.contains('fullscreen-tab')) return
    Object.assign(recede.style, { left: r.x + 'px', top: r.y + 'px', width: r.width + 'px', height: r.height + 'px' })
    recede.classList.add('on'); overlay.classList.add('receding')
    recedeS.to(1)
  } else { overlay.classList.remove('receding'); recedeS.to(0) }
}
function showOverlay(kind) {
  overlayOpen = kind
  overlay.classList.add('show')
  api.do('overlay', true)
}
function hideOverlay() {
  overlayOpen = null
  overlay.classList.remove('show')
  if (!peeking) api.do('overlay', false)
  else api.do('focusTab')
}
scrim.addEventListener('mousedown', () => { if (overlayOpen === 'cmd') closeCmd(); else if (overlayOpen === 'pop') closePopover(); else if (overlayOpen === 'peek') api.do('peekClose') })

// ---------------------------------------------------------------- command bar
const cmd = $('#cmdbar'), cmdInput = $('#cmd-input'), cmdResults = $('#cmd-results')
const cmdG = new SpringGroup({ s: 0.9, o: 0, y: -14 }, 'calm', v => { cmd.style.transform = `translateY(${v.y}px) scale(${v.s})`; cmd.style.opacity = Math.max(0, Math.min(1, v.o)) })
$('#cmdicon').innerHTML = ICONS.search
let cmdMode = 'newtab', results = [], sel = 0, suggestSeq = 0, lastTyped = ''

const COMMANDS = [
  { t: 'New Private Window', k: ['private', 'incognito'], i: 'mask', run: () => api.do('newWindow', true) },
  { t: 'New Window', k: ['window'], i: 'tabs', run: () => api.do('newWindow', false) },
  { t: 'Settings', s: () => `${K.cmd} ,`, k: ['settings', 'preferences', 'options'], i: 'gear', run: () => api.do('openPage', 'settings') },
  { t: 'History', s: () => `${K.cmd} Y`, k: ['history'], i: 'clock', run: () => api.do('openPage', 'history') },
  { t: 'Downloads', s: () => `${K.sh} ${K.cmd} J`, k: ['downloads'], i: 'download', run: () => api.do('openPage', 'downloads') },
  { t: 'Bookmarks', s: () => `${K.opt} ${K.cmd} B`, k: ['bookmarks'], i: 'star', run: () => api.do('openPage', 'bookmarks') },
  { t: 'Passwords', k: ['passwords', 'logins', 'keys'], i: 'key', run: () => api.do('openPage', 'passwords') },
  { t: 'Extensions', k: ['extensions', 'addons', 'plugins'], i: 'puzzle', run: () => api.do('openPage', 'extensions') },
  { t: 'Chrome Web Store', k: ['web store', 'chrome store', 'extensions store'], i: 'puzzle', run: () => api.do('newTab', 'https://chromewebstore.google.com/') },
  { t: 'Split View', s: () => `${K.sh} ${K.cmd} \\`, k: ['split', 'side by side', 'two tabs', 'pick a tab'], i: 'split', run: () => pickSplit() },
  { t: 'Exit Split View', k: ['unsplit', 'close split', 'single'], i: 'split', when: () => !!S.splitId, run: () => api.do('unsplit') },
  { t: 'Swap Split View Sides', k: ['swap', 'flip', 'split'], i: 'swap', when: () => !!S.splitId, run: () => api.do('splitSwap') },
  { t: 'New Space', k: ['space', 'spaces', 'new space', 'workspace', 'profile', 'school', 'work', 'personal'], i: 'space', when: () => !INCOGNITO && !LITTLE, run: () => api.do('spaceNew', '', null) },
  { t: 'Ask Your History', k: ['history', 'what did i read', 'yesterday', 'ai', 'remember', 'visited', 'find that page'], i: 'history', run: () => setTimeout(() => aiHistory(), 60) },
  { t: 'Keyboard Shortcuts', s: () => `${K.cmd} /`, k: ['shortcuts', 'keys', 'hotkeys', 'help'], i: 'bolt', run: () => openShortcuts() },
  { t: 'Save All Tabs as a Session', k: ['save tabs', 'session', 'save all'], i: 'star', run: () => api.do('saveSession') },
  { t: 'Clipboard History', s: () => `${K.opt} V`, k: ['clipboard', 'paste', 'copied', 'history of copies'], i: 'copy', run: () => openClipboard() },
  { t: 'Copy All Tab Links', k: ['copy all', 'links', 'share tabs'], i: 'arrowRight', run: () => api.do('copyAllLinks') },
  { t: 'Pin or Unpin Tab', k: ['pin', 'unpin', 'keep tab', 'stick'], i: 'star', run: () => api.do('pin', S.activeId) },
  { t: 'Mute or Unmute Tab', k: ['mute', 'unmute', 'sound', 'silence this'], i: 'muted', run: () => api.do('mute', S.activeId) },
  { t: 'Reload All Tabs', k: ['reload all', 'refresh all', 'refresh tabs'], i: 'reload', run: () => api.do('reloadAll').then(n => toast(n ? `Reloaded ${n} tab${n === 1 ? '' : 's'}` : 'Nothing to reload')) },
  { t: 'Export or Import Settings', k: ['export', 'import', 'backup', 'settings file', 'move settings', 'restore settings'], i: 'gear', run: () => api.do('openPage', 'settings/general#' + encodeURIComponent('Take your settings with you')) },
  { t: 'Search Tabs', s: () => `${K.sh} ${K.cmd} L`, k: ['find tab', 'switch tab', 'all tabs', 'fuzzy', 'other window'], i: 'search', run: () => setTimeout(() => openCmd('tabs', ''), 60) },
  { t: 'Wake All Sleeping Tabs', k: ['wake', 'sleeping', 'asleep', 'load all', 'memory'], i: 'bolt', run: () => api.do('wakeAll') },
  { t: 'Put Other Tabs to Sleep', k: ['sleep', 'memory saver', 'free memory', 'discard', 'suspend'], i: 'moon', run: () => api.do('sleepOthers') },
  { t: 'Zoom In', s: () => `${K.cmd} +`, k: ['zoom', 'bigger', 'larger', 'text size'], i: 'plus', run: async () => { const z = await api.do('zoom', 0.5); if (z) toast(`Zoom ${z}%`) } },
  { t: 'Zoom Out', s: () => `${K.cmd} -`, k: ['zoom', 'smaller', 'text size'], i: 'minus', run: async () => { const z = await api.do('zoom', -0.5); if (z) toast(`Zoom ${z}%`) } },
  { t: 'Actual Size', s: () => `${K.cmd} 0`, k: ['zoom', 'reset zoom', '100%'], i: 'search', run: async () => { const z = await api.do('zoom', 0); if (z) toast(`Zoom ${z}%`) } },
  ...[['General', 'general', ['startup', 'search engine', 'default browser']], ['Appearance', 'appearance', ['theme', 'dark', 'tabs', 'motion', 'sounds', 'accent']], ['Wisp AI', 'ai', ['ai', 'model']],
    ['Privacy and security', 'privacy', ['ad block', 'trackers', 'cookies', 'permissions', 'https']], ['Passwords', 'passwords', ['logins', 'apple passwords', 'icloud keychain']], ['Sync', 'sync', ['phone', 'devices']],
    ['Import', 'import', ['chrome', 'safari', 'bookmarks import']], ['Extensions', 'extensions', ['add-ons', 'plugins']], ['About Wisp', 'about', ['version', 'updates']]]
    .map(([n, p, k]) => ({ t: 'Settings: ' + n, k: ['settings', 'preferences', n.toLowerCase(), ...k], i: 'gear', run: () => api.do('openPage', 'settings/' + p) })),
  { t: 'Close Duplicate Tabs', k: ['duplicate', 'dupes', 'clean up tabs'], i: 'tabs', run: () => api.do('closeDuplicates') },
  { t: 'Close Other Tabs', k: ['close other', 'close all'], i: 'close', run: () => api.do('closeOthers') },
  { t: 'Mute Other Tabs', k: ['mute', 'silence', 'quiet'], i: 'muted', run: () => api.do('muteOthers') },
  { t: 'Copy Clean Link', s: () => `${K.sh} ${K.cmd} C`, k: ['copy link', 'share', 'clean link', 'trackers'], i: 'link', run: () => api.do('copyPageLink', false) },
  { t: 'Copy Link with Title', s: () => `${K.alt || K.opt || 'Alt'} ${K.cmd} C`, k: ['copy link', 'markdown', 'title', 'share'], i: 'link', run: () => api.do('copyPageLink', true) },
  { t: 'Translate Page', s: () => `${K.opt} ${K.cmd} T`, k: ['translate', 'translation', 'language'], i: 'translate', run: () => api.do('translate') },
  { t: 'Send Page to Phone', s: () => `${K.sh} ${K.cmd} Y`, k: ['qr', 'phone', 'share', 'send'], i: 'phone', run: () => openQR() },
  { t: 'Paste and Go', s: () => `${K.sh} ${K.cmd} V`, k: ['paste', 'clipboard'], i: 'link', run: () => api.do('pasteGo') },
  { t: 'Duplicate Tab', s: () => `${K.sh} ${K.cmd} K`, k: ['duplicate', 'copy tab', 'clone'], i: 'tabs', run: () => api.do('duplicateTab') },
  { t: 'Switch to Last Used Tab', k: ['last tab', 'previous tab', 'recent'], i: 'tabs', run: () => api.do('lastTab') },
  { t: 'Clear Data for This Site', k: ['clear', 'cookies', 'site data', 'sign out'], i: 'trash', run: () => api.do('clearSiteData') },
  { t: 'Tab Overview', s: () => `${K.sh} ${K.cmd} O`, k: ['overview', 'all tabs', 'grid', 'expose', 'tabs'], i: 'tabs', run: () => setTimeout(openTabGrid, 80) },
  { t: 'Wisp AI', s: () => `${K.sh} ${K.cmd} A`, k: ['ai', 'ask', 'chat', 'assistant', 'claude'], i: 'bolt', run: () => openAI() },
  { t: 'Do It for Me', s: () => `${K.opt} ${K.cmd} A`, k: ['do it for me', 'agent', 'claude', 'task', 'automate', 'ask mode'], i: 'sparkle', run: () => setTimeout(() => agentSwitchMode('do'), 80) },
  { t: 'Summarize Page', k: ['summarize', 'summary', 'tldr', 'ai'], i: 'book', run: () => { openAI(); aiRun('summarize') } },
  { t: 'Sort Tabs into Groups', s: () => `${K.opt} ${K.cmd} G`, k: ['group', 'sort tabs', 'organize', 'tidy'], i: 'tabs', run: () => api.do('autoGroup') },
  { t: 'Ungroup All Tabs', k: ['ungroup', 'remove groups'], i: 'tabs', run: () => api.do('ungroupAll') },
  { t: 'Reader Mode', s: () => `${K.sh} ${K.cmd} E`, k: ['reader', 'read'], i: 'reader', run: () => api.do('reader') },
  { t: 'Get Koi', k: ['koi', 'app switcher', 'launcher', 'download'], i: 'sparkle', run: () => api.do('openPage', 'settings/apps') },
  { t: 'App Icon', k: ['app icon', 'icon', 'dock', 'logo', 'colour', 'color', 'wisp'], i: 'sparkle', run: () => api.do('openPage', 'settings/appearance#appicon') },
  { t: 'Parcels', s: () => `${K.opt} ${K.cmd} P`, k: ['parcels', 'packages', 'orders', 'delivery', 'shipping', 'tracking'], i: 'box', run: () => api.do('openPage', 'parcels') },
  { t: 'Track a Parcel', k: ['track', 'tracking number', 'parcel', 'package', 'ups', 'fedex', 'dhl', 'aramex', 'smsa'], i: 'box', run: () => api.do('openPage', 'parcels') },
  { t: 'Focus Mode', s: () => `${K.sh} ${K.cmd} F`, k: ['focus', 'zen', 'distraction', 'hide tabs', 'full'], i: 'sidebar', run: () => api.do('focusMode') },
  { t: 'Archive Idle Tabs Now', k: ['archive', 'tidy', 'clean up', 'idle', 'old tabs'], i: 'tabs', run: () => api.do('archiveNow').then(n => { if (!n) toast('Turn on tab archiving in Settings, General first') }) },
  { t: 'Archived Tabs', k: ['archive', 'archived'], i: 'clock', run: () => api.do('openPage', 'history#archive') },
  { t: 'Save to Read Later', s: () => `${K.sh} ${K.cmd} D`, k: ['read later', 'save for later', 'reading list', 'later'], i: 'book', run: () => api.do('readLater') },
  { t: 'Read Later List', k: ['read later', 'reading list', 'saved pages', 'later'], i: 'book', run: () => setTimeout(openMainMenu, 80) },
  { t: 'Picture in Picture', s: () => `${K.sh} ${K.cmd} P`, k: ['pip', 'picture', 'video'], i: 'pip', run: () => api.do('pip') },
  { t: 'Take Screenshot', s: () => `${K.sh} ${K.cmd} 2`, k: ['screenshot', 'capture'], i: 'camera', run: () => api.do('screenshot') },
  { t: 'Reopen Closed Tab', s: () => `${K.sh} ${K.cmd} T`, k: ['reopen', 'undo close', 'restore'], i: 'reload', run: () => api.do('reopen') },
  { t: 'Reopen Closed Window', k: ['reopen window', 'restore window', 'undo close window'], i: 'tabs', run: () => api.do('reopenWindow') },
  { t: 'Toggle Sidebar', k: ['sidebar', 'hide sidebar', 'focus'], i: 'sidebar', run: () => { if (!TOP) setCollapsed(!collapsed) } },
  { t: 'Tabs on Top', k: ['top', 'tabs on top', 'horizontal', 'layout', 'sidebar up'], i: 'tabs', run: () => api.do('setSetting', 'tabLayout', 'top') },
  { t: 'Tabs in Sidebar', k: ['side', 'tabs in sidebar', 'vertical', 'layout', 'sidebar left'], i: 'sidebar', run: () => api.do('setSetting', 'tabLayout', 'side') },
  { t: 'Developer Tools', s: () => IS_MAC ? `${K.opt} ${K.cmd} I` : 'Ctrl Shift I', k: ['devtools', 'inspect', 'console'], i: 'bolt', run: () => api.do('devtools') },
  { t: 'Clear Browsing Data', k: ['clear', 'delete history', 'cookies'], i: 'close', run: () => api.do('openPage', 'settings/privacy') },
  { t: "What's New in Wisp", k: ['whats new', 'what is new', 'new', 'changes', 'release notes', 'changelog', 'intro'], i: 'sparkle', run: () => openWhatsNew() },
  { t: 'Check for Updates', k: ['update', 'version'], i: 'download', run: () => api.do('openPage', 'settings/about') },
]

function looksLikeURL(q) {
  return /^(https?|file|lumen|about):/i.test(q) || /^localhost(:\d+)?/.test(q) || (!/\s/.test(q) && /^[^\s/]+\.[a-z]{2,}(:\d+)?(\/.*)?$/i.test(q))
}

async function openCmd(mode = 'newtab', prefill) {
  if (overlayOpen === 'pop') closePopover(true)
  cmdMode = mode
  if (prefill === undefined && mode === 'location') { const u = S.url || ''; prefill = u.startsWith('lumen://newtab') ? '' : u }
  cmdInput.value = prefill || ''
  cmdInput.placeholder = mode === 'location' ? 'Search or enter address' : mode === 'tabs' ? 'Search your tabs in every window' : mode === 'split' ? 'Pick a tab to open beside this one' : mode.startsWith('remote:') ? 'Search the tabs on ' + ((remoteDevs.find(d => 'remote:' + d.id === mode) || {}).name || 'your device') : mode === 'spaces' ? 'Switch to a space' : 'Search, enter address, or type a command'
  cmd.classList.toggle('tabsearch', mode === 'tabs' || mode === 'split' || mode === 'spaces' || mode.startsWith('remote:'))
  if (!INCOGNITO) loadRemote()
  showOverlay('cmd')
  recedePage(true)
  cmd.classList.add('show')
  cmdG.set({ s: 0.86, o: 0, y: -28 }).to({ s: 1, o: 1, y: 0 })
  requestAnimationFrame(() => Jelly.kick && Jelly.kick($('#cmdicon'), 0.9, 0.7))
  scrimS.to(1)
  api.do('focusUI')
  requestAnimationFrame(() => { cmdInput.focus(); cmdInput.select() })
  lastTyped = cmdInput.value
  refresh(cmdInput.value)
  // Nova: the quick actions and the results rise in one after another
  novaStagger($('#cmd-quick').querySelectorAll('.qa'), { step: 40, y: 6 })
  novaStagger([cmdResults], { step: 0, y: 10, delay: 60 })
  glassUnder(cmd)
}
function closeCmd(instant) {
  if (overlayOpen !== 'cmd') return
  overlayOpen = 'closing'
  scrimS.to(0); recedePage(false)
  if (instant || getMotion() === 'off') recedeS.set(0)
  setGhost('', ''); ghostRow = null
  const done = () => { cmd.classList.remove('show'); cmdResults.innerHTML = ''; if (window.Glass) Glass.underOff(); if (overlayOpen === 'closing') hideOverlay() }
  if (instant || getMotion() === 'off') { cmdG.set({ o: 0 }); done(); return }
  cmdG.to({ s: 0.98, o: 0, y: -4 })
  setTimeout(done, 140)
}

// how well a command matches what you typed: whole words, starts of words, initials (tso = Tab Overview... ),
// letters in order, and one typo in a longer word all count, best first
function editsWithin1(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0, j = 0, d = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue }
    if (++d > 1) return false
    if (a.length === b.length && a[i] === b[j + 1] && a[i + 1] === b[j]) { i += 2; j += 2; continue }   // two letters swapped
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++ }
  }
  return d + (a.length - i) + (b.length - j) <= 1
}
function cmdScore(c, q) {
  const t = c.t.toLowerCase(), words = t.split(/\s+/), keys = c.k
  if (t === q) return 100
  if (t.startsWith(q)) return 90
  if (keys.some(k => k === q)) return 85
  if (t.includes(q)) return 70
  if (keys.some(k => k.startsWith(q) || (q.length > 2 && q.startsWith(k)))) return 60
  if (q.length >= 2 && words.map(w => w[0]).join('').startsWith(q)) return 50
  const qw = q.split(/\s+/).filter(Boolean)
  if (qw.length && qw.every(x => x.length >= 4 ? [...words, ...keys].some(w => w.startsWith(x) || editsWithin1(x, w.slice(0, x.length + 1)) || editsWithin1(x, w)) : [...words, ...keys].some(w => w.startsWith(x)))) return 40
  let i = 0; for (const ch of t) if (ch === q[i]) i++
  if (q.length >= 3 && i === q.length) return 20
  return 0
}
function buildResults(q, data) {
  const out = []
  const eng = engines[settings.searchEngine] || 'Google'
  const qq = q.trim()
  if (qq) {
    if (looksLikeURL(qq)) out.push({ sec: '', icon: ICONS.globe, title: qq, sub: '', key: 'Open', go: () => go(qq) })
    else out.push({ sec: '', icon: ICONS.search, title: qq, sub: '  ' + eng, key: 'Search', go: () => go(qq) })
  }
  if (data.calc !== undefined && data.calc !== null) out.unshift({ sec: '', icon: ICONS.bolt, title: '= ' + data.calc.toLocaleString('en-US', { maximumFractionDigits: 10 }), sub: '  Press Enter to copy', key: 'Copy', go: () => { api.do('copyText', String(data.calc)); closeCmd(true); toast('Copied ' + data.calc) } })
  if (data.parcel) out.unshift({ sec: '', icon: ICONS.box, title: 'Track parcel ' + data.parcel.number, sub: '  ' + data.parcel.carrier + (data.parcel.link ? '  ·  from the link' : ''), key: 'Track', go: () => { closeCmd(true); api.do('trackNumber', data.parcel.input || data.parcel.number) } })
  if (data.conv) out.unshift({ sec: '', icon: ICONS.bolt, title: data.conv.text, sub: '  Press Enter to copy', key: 'Copy', go: () => { api.do('copyText', String(data.conv.value)); closeCmd(true); toast('Copied ' + data.conv.value) } })
  if (data.shortcut) out.unshift({ sec: '', icon: ICONS.search, title: data.shortcut.query, sub: '  Search ' + data.shortcut.name, key: 'Search', go: () => go(qq) })
  if (qq && typeof aiCmdRows === 'function') aiCmdRows(qq, out)
  const lq = qq.toLowerCase()
  const cmds = lq ? [...COMMANDS, ...dynCommands()].filter(c => !c.when || c.when()).map(c => [c, cmdScore(c, lq)]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 4).map(x => x[0]) : []
  for (const c of cmds) out.push({ sec: 'Actions', icon: ICONS[c.i], title: c.t, sub: '', key: c.s ? c.s() : 'Run', go: () => { closeCmd(true); c.run() } })
  for (const c of (data.closed || [])) out.push({ sec: 'Recently closed', icon: c.kind === 'tab' ? favHTML({ url: c.url, favicon: '' }) : ICONS.tabs, title: c.title, sub: c.kind === 'tab' ? hostOf(c.url) : '', key: 'Reopen', go: () => { closeCmd(true); api.do('reopenAt', c.i) } })
  for (const t of (data.tabs || [])) out.push({ sec: 'Open tabs', icon: favHTML(t), title: titleOf(t), sub: hostOf(t.url), key: 'Switch', go: () => { closeCmd(true); api.do('switchTab', t.id, t.win) } })
  const seenUrls = new Set()
  for (const b of (data.bookmarks || [])) { seenUrls.add(b.url); out.push({ sec: 'Bookmarks', icon: ICONS.starFill, title: b.title || b.url, sub: hostOf(b.url), key: '', go: () => go(b.url) }) }
  for (const h of (data.history || [])) {
    if (seenUrls.has(h.url)) continue
    seenUrls.add(h.url)
    out.push({ sec: qq ? 'History' : 'Frequently visited', icon: favHTML({ url: h.url, favicon: '' }), title: h.title || h.url, sub: hostOf(h.url), key: '', go: () => go(h.url) })
  }
  for (const s of (data.search || [])) if (s.toLowerCase() !== lq) out.push({ sec: 'Suggestions', icon: ICONS.search, title: s, sub: '', key: '', go: () => go(s) })
  // things from your other devices, while the bar is empty
  if (!qq) for (const d of remoteDevs.slice(0, 2)) { const r = d.tabs[0]; if (r) out.push({ sec: 'From ' + d.name, icon: favHTML({ url: r.url, favicon: '' }), title: r.title || hostOf(r.url), sub: hostOf(r.url), key: 'Open', go: () => go(r.url) }) }
  else for (const d of remoteDevs) for (const r of d.tabs) if (out.length < 40 && ((r.title || '').toLowerCase().includes(lq) || r.url.toLowerCase().includes(lq))) out.push({ sec: 'From ' + d.name, icon: favHTML({ url: r.url, favicon: '' }), title: r.title || hostOf(r.url), sub: hostOf(r.url), key: 'Open', go: () => go(r.url) })
  if (!qq) for (const c of COMMANDS.filter(x => !QUICK.includes(x.t) && !x.when).slice(0, 4)) out.push({ sec: 'Actions', icon: ICONS[c.i], title: c.t, sub: '', key: '', go: () => { closeCmd(true); c.run() } })
  return out
}

// quick actions shown while the command bar is empty
const QUICK = ['New Tab', 'Parcels', 'History', 'Focus Mode', 'Read Later List', 'Wisp AI', 'Settings']
function renderQuick() {
  const q = $('#cmd-quick'); if (!q || q.dataset.done) return
  q.dataset.done = 1
  q.innerHTML = QUICK.map(t => { const c = COMMANDS.find(x => x.t === t) || (t === 'New Tab' ? { t, i: 'plus' } : null); return c ? `<button class="qa" data-t="${esc(t)}"><span>${ICONS[c.i] || ''}</span>${esc(t === 'Read Later List' ? 'Read later' : t)}</button>` : '' }).join('')
  q.addEventListener('click', e => {
    const b = e.target.closest('.qa'); if (!b) return
    closeCmd(true)
    if (b.dataset.t === 'New Tab') { api.do('newTab'); return }
    const c = COMMANDS.find(x => x.t === b.dataset.t); if (c) c.run()
  })
}
// 4.6.1: the selection glides. One ink layer sits under the rows and springs to the selected one (transform only:
// translateY, and a little stretch on long, fast jumps), critically damped, about 260 ms; the row's words flip as it
// arrives. A new key press retargets the same spring, so flicking the arrows never queues anything. Motion Off and
// reduced motion: it jumps. will-change only while it moves.
const Glide = (() => {
  const K = 484, C = 44   // omega 22: critically damped, settles in about 260 ms
  function make(box, cls) {
    const el = document.createElement('div'); el.className = 'glide-hl ' + (cls || ''); el.setAttribute('aria-hidden', 'true')
    let y = 0, v = 0, t = 0, h = 0, shown = false, raf = 0, last = 0, row = null
    const still = () => getMotion() === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches
    const paint = () => { const st = Math.min(.06, Math.abs(v) / 9000); el.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0) scale(${(1 - st * .25).toFixed(4)}, ${(1 + st).toFixed(4)})` }
    // 4.6.3: the row's words flip to paper only once the ink is under them (class lit), in the same frame as the ink
    // fills in; while it travels the layer is a light tint and every label stays ink, so each frame reads. The 4.6.2
    // site film caught the label flipped before the ink arrived (paper on paper) and a blank ink bar left behind.
    // the section header a row sits under (the nearest .sec before it), so a move between sections can be told apart
    const secOf = r => { for (let p = r.previousElementSibling; p; p = p.previousElementSibling) if (p.classList.contains('sec')) return p; return null }
    const light = on => { if (row && row.isConnected) row.classList.toggle('lit', on); el.classList.toggle('moving', !on) }
    const step = now => {
      const dt = Math.min(.032, (now - (last || now)) / 1000 || .016); last = now
      const a = -K * (y - t) - C * v; v += a * dt; y += v * dt
      if (Math.abs(y - t) < 1.5 && Math.abs(v) < 60) { y = t; v = 0; paint(); raf = 0; last = 0; el.style.willChange = ''; light(true); return }
      paint(); raf = requestAnimationFrame(step)
    }
    function to(r, { instant = false } = {}) {
      if (!el.isConnected || el.parentNode !== box) box.prepend(el)
      if (row && row !== r && row.isConnected) row.classList.remove('lit')
      const prev = row && row.isConnected ? row : null
      row = r
      if (!r) { el.style.opacity = '0'; shown = false; return }
      // layout positions (offsetTop), so the bar's own opening spring (a scale) never shifts where the ink lands
      const top = r.offsetParent === box ? r.offsetTop : r.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop, hh = r.offsetHeight
      if (hh !== h) { h = hh; el.style.height = hh + 'px' }
      el.style.left = r.offsetLeft + 'px'; el.style.width = r.offsetWidth + 'px'
      t = Math.round(top * 2) / 2
      // 4.6.4: the ink never travels across a section header (it sat over ACTIONS between rows): moving to a row in
      // another section it jumps there, and a short fade-in lands it, so every frame shows it on a row
      const across = shown && prev && prev !== r && secOf(prev) !== secOf(r)
      if (instant || !shown || still() || across) {
        y = t; v = 0; if (raf) { cancelAnimationFrame(raf); raf = 0; last = 0 } paint(); el.style.opacity = '1'; shown = true; el.style.willChange = ''; light(true)
        if (across && !still()) el.animate([{ opacity: .35, transform: el.style.transform + ' scale(.985)' }, { opacity: 1, transform: el.style.transform }], { duration: 160, easing: 'cubic-bezier(.2,.8,.2,1)' })
        return
      }
      light(false)
      if (!raf) { el.style.willChange = 'transform'; raf = requestAnimationFrame(step) }
    }
    return { el, to, get moving() { return !!raf }, get y() { return y }, get target() { return t }, hide: () => to(null) }
  }
  return { make }
})()
const cmdGlide = Glide.make(cmdResults, 'cmd')
// moves the keyboard or pointer selection without rebuilding the list
function moveSel(i) {
  i = Math.max(0, Math.min(results.length - 1, i)); if (i === sel && cmdResults.querySelector('.res.sel')) return
  const o = cmdResults.querySelector('.res.sel'); if (o) o.classList.remove('sel')
  sel = i; const r = cmdResults.querySelector(`.res[data-i="${i}"]`)
  if (r) { r.classList.add('sel'); r.scrollIntoView({ block: 'nearest' }) }
  cmdGlide.to(r)
}
function renderResults() {
  renderQuick(); $('#cmd-quick').classList.toggle('show', !cmdInput.value.trim() && cmdMode !== 'tabs')
  cmd.classList.toggle('typed', !!cmdInput.value.trim())
  let html = '', lastSec = null
  results.forEach((r, i) => {
    if (r.sec !== lastSec && r.sec) html += `<div class="sec">${esc(r.sec)}</div>`
    lastSec = r.sec
    html += `<div class="res${i === sel ? ' sel' : ''}" data-i="${i}"><span class="ri">${r.icon}</span><span class="rt">${esc(r.title)}</span><span class="ru">${r.sub ? esc(r.sub) : ''}</span><span class="rk">${/^(Cmd|Ctrl|Shift|Opt|Option|Alt)\b/.test(r.key || '') ? LKeys.caps(r.key) : esc(r.key || '')}</span></div>`
  })
  cmdResults.innerHTML = html
  const s = cmdResults.querySelector('.res.sel'); if (s) s.scrollIntoView({ block: 'nearest' })
  cmdGlide.to(s)
}

// ---- the chrome's own copy of history and bookmarks, searched as you type: the local results are drawn in the same
// task as the key, with no message to the main process and no wait. The main process sends history changes as they
// happen ('hist'); the bookmarks are fetched again when their revision in the state changes.
const HM = { list: null, byUrl: new Map(), loading: false, last: null }
const lowEnt = h => { h.u = h.url.toLowerCase(); h.ti = String(h.title || '').toLowerCase(); return h }
function hmLoad() {
  if (HM.loading) return
  HM.loading = true
  Promise.resolve(api.do('histMirror')).then(r => {
    HM.loading = false; if (!Array.isArray(r)) return
    HM.list = r.map(([url, title, visits, t]) => lowEnt({ url, title, visits, t }))
    HM.byUrl = new Map(HM.list.map(h => [h.url, h])); HM.last = null
  }).catch(() => { HM.loading = false })
}
api.on('hist', ops => {
  if (!HM.list) return
  HM.last = null
  for (const op of ops || []) {
    if (op[0] === 'reset') { HM.list = null; hmLoad(); return }
    if (op[0] === 'title') { const h = HM.byUrl.get(op[1]); if (h) { h.title = op[2]; lowEnt(h) } }
    if (op[0] === 'add') {
      let h = HM.byUrl.get(op[1])
      if (h) { const i = HM.list.indexOf(h); if (i > 0) { HM.list.splice(i, 1); HM.list.unshift(h) } }
      else { h = { url: op[1] }; HM.byUrl.set(h.url, h); HM.list.unshift(h) }
      h.title = op[2]; h.visits = op[3]; h.t = op[4]; lowEnt(h)
    }
  }
})
const BM = { list: null, rev: null }
function bmMirror(rev) {
  if (BM.rev === rev && BM.list) return
  BM.rev = rev
  Promise.resolve(api.do('bmAll')).then(r => { if (Array.isArray(r)) BM.list = r.map(([url, title]) => lowEnt({ url, title })) }).catch(() => {})
}
api.on('state', s => bmMirror(s.bmRev))
// loaded when the browser is idle after it starts, so the first Cmd K already has it
;(window.requestIdleCallback || (f => setTimeout(f, 1500)))(() => hmLoad(), { timeout: 4000 })
// the same matching and ranking as suggest() in src/main.js
function localSuggest(typed) {
  const q = typed.trim(); if (!q || !HM.list || !BM.list) return null
  const s = q.toLowerCase()
  const from = HM.last && s.startsWith(HM.last.s) ? HM.last.hits : HM.list
  const hits = []
  for (const h of from) if (h.u.includes(s) || h.ti.includes(s)) hits.push(h)
  HM.last = { s, hits }
  const score = h => (h.url.replace(/^https?:\/\/(www\.)?/, '').startsWith(s) ? 50 : 0) + h.visits
  const hist = hits.slice(0, 40).sort((a, b) => score(b) - score(a)).slice(0, 5).map(h => ({ url: h.url, title: h.title }))
  const tabs = []
  for (const t of S.tabs) { if (tabs.length >= 3) break; const u = String(t.url || ''); if (!u.startsWith('lumen://newtab') && (u.toLowerCase().includes(s) || String(t.title || '').toLowerCase().includes(s))) tabs.push({ id: t.id, title: t.title, url: t.url, favicon: t.favicon }) }
  const bookmarks = []
  for (const b of BM.list) { if (bookmarks.length >= 3) break; if (b.u.includes(s) || b.ti.includes(s)) bookmarks.push({ url: b.url, title: b.title }) }
  return { query: q, tabs, history: hist, bookmarks, search: [], local: true }
}
const sameList = (a, b, k) => (a || []).length === (b || []).length && (a || []).every((x, i) => x[k] === b[i][k] && (x.title || '') === (b[i].title || ''))

// 4.6.1: the inline completion is a ghost. The owner: "make prediction text a grey outline look, it looks like it's
// already there". The input holds only what you typed; the rest of the prediction is drawn after it in a span over the
// input, in the input's own font, in grey with a dashed underline (ui/maison45.css, #cmd-ghost). Tab, Right arrow or End
// take it, Enter opens it (it is the first result), Backspace or Left arrow drop it.
let ghostText = '', ghostRow = null
const cmdGhost = (() => { const g = document.createElement('span'); g.id = 'cmd-ghost'; g.setAttribute('aria-hidden', 'true'); g.innerHTML = '<span class="gt"></span><span class="gc"></span>'; cmdInput.insertAdjacentElement('afterend', g); return g })()
function paintGhost() {
  cmdGhost.classList.toggle('on', !!ghostText)
  if (!ghostText) return
  const box = cmdInput.parentElement.getBoundingClientRect(), r = cmdInput.getBoundingClientRect(), cs = getComputedStyle(cmdInput)
  const pl = parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth), pt = parseFloat(cs.paddingTop) + parseFloat(cs.borderTopWidth)
  const w = cmdInput.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), h = cmdInput.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)
  Object.assign(cmdGhost.style, { left: (r.left - box.left + pl) + 'px', top: (r.top - box.top + pt) + 'px', width: w + 'px', height: h + 'px', lineHeight: h + 'px',
    font: cs.font, letterSpacing: cs.letterSpacing, fontKerning: cs.fontKerning, fontFeatureSettings: cs.fontFeatureSettings })
  cmdGhost.firstChild.style.transform = cmdGhost.lastChild.style.transform = cmdInput.scrollLeft ? `translateX(${-cmdInput.scrollLeft}px)` : ''
}
function setGhost(typed, rest) {
  ghostText = rest || ''
  cmdGhost.firstChild.textContent = ghostText ? typed : ''; cmdGhost.lastChild.textContent = ghostText
  paintGhost()
}
function dropGhost() {
  if (!ghostText) return false
  const row = ghostRow; setGhost('', ''); ghostRow = null
  if (row && results[0] === row) { results.shift(); sel = Math.max(0, Math.min(sel, results.length - 1)); renderResults() }
  return true
}
function takeGhost() {
  if (!ghostText) return false
  cmdInput.value += ghostText; setGhost('', ''); ghostRow = null
  cmdInput.setSelectionRange(cmdInput.value.length, cmdInput.value.length)
  return true
}
cmdInput.addEventListener('scroll', paintGhost, { passive: true })
// 4.6.1: Search Tabs (Shift Cmd L, or "Search Tabs" in Cmd K): every tab in every window, matched loosely (the letters in
// order, so "gml" finds Gmail), best first: a run of letters, the start of a word, the title before the address
function fuzzyScore(q, text) {
  const t = text.toLowerCase(); let i = 0, score = 0, run = 0, last = -2
  for (const ch of q) {
    const j = t.indexOf(ch, i); if (j < 0) return -1
    run = j === last + 1 ? run + 1 : 0; score += 1 + run * 2 + (j === 0 || /[\s./:_-]/.test(t[j - 1]) ? 3 : 0) - Math.min(j - i, 6) * .1
    last = j; i = j + 1
  }
  return score + (t.startsWith(q) ? 8 : 0)
}
async function refreshTabs(q) {
  const my = suggestSeq
  const all = await api.do('allTabs') || []
  if (my !== suggestSeq || cmdMode !== 'tabs' || overlayOpen !== 'cmd') return
  const s = q.trim().toLowerCase().replace(/\s+/g, ' ')
  const rows = all.map(t => { const title = titleOf(t), host = hostOf(t.url); const sc = !s ? 0 : Math.max(fuzzyScore(s, title), fuzzyScore(s, host) - 1); return { t, title, host, sc } })
    .filter(r => !s || r.sc >= 0)
  if (s) rows.sort((a, b) => b.sc - a.sc)
  const wins = new Set(all.map(t => t.win)).size
  results = rows.slice(0, 60).map(({ t, title, host }) => ({ sec: !s ? (t.here ? 'This window' : 'Window ' + (t.win + 1)) : (rows.length + ' ' + (rows.length === 1 ? 'tab' : 'tabs')), icon: favHTML(t), title,
    sub: [host, t.asleep ? 'Sleeping' : '', t.audible ? 'Playing' : '', !t.here && s && wins > 1 ? 'Window ' + (t.win + 1) : ''].filter(Boolean).join('  ·  '), key: t.active && t.here ? 'Current' : 'Switch',
    go: () => { closeCmd(true); api.do('switchTab', t.id, t.win) } }))
  if (!results.length) results = [{ sec: '', icon: ICONS.search, title: `No tab matches "${q.trim()}"`, sub: 'Search the web instead', key: 'Search', go: () => go(q.trim()) }]
  sel = 0; renderResults()
}
function refresh(q) {
  if (cmdMode === 'tabs') { ++suggestSeq; setGhost('', ''); ghostRow = null; return refreshTabs(q) }
  if (cmdMode === 'split' || cmdMode === 'spaces' || cmdMode.startsWith('remote:')) { ++suggestSeq; setGhost('', ''); ghostRow = null; return refreshPick(q) }
  const my = ++suggestSeq
  setGhost('', ''); ghostRow = null
  const typed = q.slice(0, cmdInput.selectionStart === cmdInput.selectionEnd ? q.length : cmdInput.selectionStart)
  // history, bookmarks and this window's tabs, from the chrome's own copy: drawn now, in this task
  const loc = localSuggest(typed)
  let data = loc || {}, inlineRow = null
  results = buildResults(typed, data); sel = 0
  const inline = () => {
    if (!(typed && !/\s/.test(typed) && inlineAllowed && data && data.history)) return
    const t = typed.toLowerCase()
    for (const h of data.history) {
      const bare = h.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')
      if (bare.toLowerCase().startsWith(t) && bare.length > t.length && !bare.slice(t.length).includes('?')) {
        const host = bare.split('/')[0]
        const completion = host.toLowerCase().startsWith(t) ? host : bare
        if (completion.length > typed.length && cmdInput.value === typed) {
          inlineRow = ghostRow = { sec: '', icon: ICONS.globe, title: completion, sub: '', key: 'Open', go: () => go(completion) }
          setGhost(typed, completion.slice(typed.length))
        }
        break
      }
    }
  }
  const withInline = () => {
    if (inlineRow && inlineRow === ghostRow && ghostText && cmdInput.value === typed) { results.unshift(inlineRow); results = results.filter((r, i) => i === 0 || r.title !== typed) }
  }
  inline(); withInline(); renderResults()
  // the main process adds what only it knows (the calculator, units, parcels, other windows' tabs), then the
  // search engine's suggestions follow after a short pause in typing
  Promise.resolve(api.do('suggest', typed, { local: true })).then(full => {
    if (my !== suggestSeq || overlayOpen !== 'cmd' || !full || (typeof aiCmdBusy === 'function' && aiCmdBusy())) return
    const extra = full.calc != null || full.conv || full.parcel || full.shortcut || (full.closed && full.closed.length)
    const same = loc && !extra && sameList(loc.tabs, full.tabs, 'id') && sameList(loc.history, full.history, 'url') && sameList(loc.bookmarks, full.bookmarks, 'url')
    const webPending = full.webPending
    if (!same) {
      data = full
      const keep = sel
      results = buildResults(typed, data)
      if (!loc) { inline(); sel = 0 } else sel = Math.max(0, Math.min(keep, results.length))
      withInline(); sel = Math.min(sel, Math.max(0, results.length - 1)); renderResults()
    }
    if (!webPending || !typed.trim()) return
    setTimeout(() => {
      if (my !== suggestSeq || overlayOpen !== 'cmd') return
      Promise.resolve(api.do('suggestWeb', typed)).then(search => {
        if (my !== suggestSeq || overlayOpen !== 'cmd' || !search || !search.length || (typeof aiCmdBusy === 'function' && aiCmdBusy())) return
        data = { ...data, search }
        const keep = sel
        results = buildResults(typed, data); withInline()
        sel = Math.max(0, Math.min(keep, results.length - 1)); renderResults()
      }).catch(() => {})
    }, 90)
  }).catch(() => {})
}
let inlineAllowed = true
cmdInput.addEventListener('beforeinput', e => { inlineAllowed = /^insert/.test(e.inputType) && !e.inputType.includes('Paste') })
let refreshT
// the local results are drawn in the same task as the key (see refresh)
cmdInput.addEventListener('input', () => { clearTimeout(refreshT); refresh(cmdInput.value) })
cmdInput.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown') { e.preventDefault(); moveSel(sel + 1) }
  else if (e.key === 'ArrowUp') { e.preventDefault(); moveSel(sel - 1) }
  else if (e.key === 'Escape') { e.preventDefault(); closeCmd() }
  else if (e.key === 'Enter') {
    e.preventDefault()
    forceNewTab = e.metaKey || e.ctrlKey || e.shiftKey
    const r = results[sel]
    if (r) r.go(); else if (cmdInput.value.trim()) go(cmdInput.value.trim())
    else if (cmdMode === 'newtab') { closeCmd(true); api.do('newTab') }
  } else if ((e.key === 'Tab' || e.key === 'ArrowRight' || e.key === 'End') && ghostText && !e.shiftKey && cmdInput.selectionStart === cmdInput.value.length) {
    e.preventDefault(); takeGhost()
  } else if (e.key === 'Tab' && cmdInput.selectionStart !== cmdInput.selectionEnd) {
    e.preventDefault(); cmdInput.setSelectionRange(cmdInput.value.length, cmdInput.value.length)
  } else if ((e.key === 'Backspace' || e.key === 'Delete' || e.key === 'ArrowLeft' || e.key === 'Home') && ghostText) {
    // the first press only takes the suggestion away; what you typed stays
    if (e.key === 'Backspace' || e.key === 'Delete') e.preventDefault()
    dropGhost()
  }
})
cmdResults.addEventListener('mousemove', e => { const r = e.target.closest('.res'); if (r && +r.dataset.i !== sel) moveSel(+r.dataset.i) })
cmdResults.addEventListener('mousedown', e => { const r = e.target.closest('.res'); if (r) { e.preventDefault(); forceNewTab = e.metaKey || e.ctrlKey; results[+r.dataset.i].go() } })
let forceNewTab = false
function go(text) {
  const a = activeTab()
  const inNew = cmdMode === 'newtab' ? !(a && (a.url || '').startsWith('lumen://newtab')) : false
  closeCmd(true)
  api.do('navigate', text, inNew || forceNewTab)
  forceNewTab = false
}

// Nova staggered entrance: things arrive 40ms apart on a soft spring curve. Still under Motion Off / reduced motion.
function novaStagger(els, { step = 40, max = 10, y = 8, delay = 30 } = {}) {
  if (!els || (Jelly.getMode && Jelly.getMode() === 'off')) return
  let i = 0
  for (const el of els) {
    if (!el || !el.animate) continue
    el.animate([{ opacity: 0, transform: `translateY(${y}px) scale(.97)` }, { opacity: 1, transform: 'none' }],
      { duration: 460, delay: delay + Math.min(i, max) * step, easing: 'cubic-bezier(.3,1.35,.5,1)', fill: 'backwards' })
    i++
  }
}

// Liquid glass over the page: the chrome cannot see the web page through a backdrop filter, so overlay glass gets a
// snapshot of the page painted right under it, and refracts and blurs that (ui/glass.js)
let pageRect = null
function glassUnder(el) {
  if (!window.Glass || !Glass.enabled() || S.splitId || !S.activeId || !pageRect) return
  const rect = { ...pageRect }, want = overlayOpen, tab = S.activeId
  const apply = src => { if (src && overlayOpen === want && el.classList.contains('show') && S.activeId === tab) Glass.under(el, rect, src) }
  // 4.2: taking a fresh picture of the page (a GPU readback, a resize and a JPEG) cost 10 to 40 ms right in the middle of
  // the opening spring. The glass uses the last picture of this tab at once, and the fresh one is taken once the
  // surface has settled, so the open itself never waits on it.
  Promise.resolve(api.do('tabThumbCached', tab)).then(apply).catch(() => {})
  setTimeout(() => { if (overlayOpen === want && el.classList.contains('show')) Promise.resolve(api.do('tabThumb', tab)).then(apply).catch(() => {}) }, 560)
}

// hero banner bits: two drifting colour blobs and a big faint outline icon behind a header
const heroBits = icon => `<i class="hb a"></i><i class="hb b"></i><span class="hart">${ICONS[icon] || ''}</span>`

// ---------------------------------------------------------------- popovers (site info, downloads)
const pop = $('#popover')
const popG = new SpringGroup({ s: 0.96, o: 0, y: -6 }, 'calm', v => { pop.style.transform = `translateY(${v.y}px) scale(${v.s})`; pop.style.opacity = Math.max(0, Math.min(1, v.o)) })
function openPopover(html, anchor, { above = false, wide = false, mini = false, quiet = false } = {}) {
  dlQuiet = quiet
  if (overlayOpen === 'cmd') closeCmd(true)
  pop.innerHTML = html
  pop.classList.toggle('wide', wide); pop.classList.remove('sheet', 'clipz', 'wn'); pop.classList.toggle('mini', mini)
  // a hidden anchor (Downloads before the first download) measures as nothing: open from the More button instead
  let r = anchor.getBoundingClientRect()
  if (!r.width && !r.height) { const m = $('#btn-menu'); if (m) r = m.getBoundingClientRect() }
  // the anchor sits in the top bar (tabs on top): open downward, whatever the caller asked
  if (above && r.top < innerHeight / 2) above = false
  overlay.classList.add('show')   // the overlay must be visible to measure the popover
  pop.classList.add('show')
  pop.style.maxHeight = ''
  const pw = pop.offsetWidth || 300
  // never taller than the room between the anchor and the window edge, so the last rows stay reachable by scrolling
  const room = Math.max(160, above ? r.top - 16 : innerHeight - r.bottom - 16)
  if (pop.offsetHeight > room) { pop.style.maxHeight = room + 'px'; pop.style.overflowY = 'auto' } else pop.style.overflowY = ''
  const h = pop.offsetHeight
  pop.style.left = Math.max(8, Math.min(innerWidth - pw - 8, wide ? r.right - pw : r.left)) + 'px'
  pop.style.top = (above ? Math.max(8, r.top - h - 8) : r.bottom + 8) + 'px'
  pop.style.transformOrigin = above ? '20px 100%' : '20px 0'
  if (quiet) { overlayOpen = 'pop'; overlay.classList.add('show'); api.do('overlay', true, true) } else showOverlay('pop')
  scrimS.to(0)   // a popover is not modal: the page beside it stays as it is (no wash or dim; a click outside still closes it)
  popG.set({ s: 0.88, o: 0, y: above ? 12 : -12 }).to({ s: 1, o: 1, y: 0 })
  glassUnder(pop)
  novaStagger(pop.querySelectorAll(':scope > h3, :scope > .sub, :scope > .chero, :scope > .mm-head, :scope > .mm-update, :scope > .mm-tiles > .mm-tile, :scope > .mm-zoom, :scope > .mm-card, :scope > .item'), { step: 40, max: 12, y: above ? -6 : 6 })
  if (!quiet) api.do('focusUI')
}
function closePopover(instant) {
  if (overlayOpen !== 'pop') return
  overlayOpen = 'closing'
  scrimS.to(0)
  const done = () => { pop.classList.remove('show'); if (window.Glass) Glass.underOff(); if (overlayOpen === 'closing') hideOverlay() }
  if (instant) { popG.set({ o: 0 }); done(); return }
  popG.to({ s: 0.98, o: 0 })
  setTimeout(done, 130)
}
addEventListener('keydown', e => { if (e.key === 'Escape') { if (overlayOpen === 'pop') closePopover(); else if (overlayOpen === 'peek') api.do('peekClose'); else if (findOpen) closeFind() } })

const PERM_NAMES = { 'storage-access': 'Cookies in embedded sign-ins', 'top-level-storage-access': 'Cookies across sites', hid: 'HID devices', serial: 'Serial ports', usb: 'USB devices', 'media-audio': 'Microphone', 'media-video': 'Camera', 'media-audio+video': 'Camera and microphone', geolocation: 'Location', notifications: 'Notifications', 'clipboard-read': 'Clipboard', 'display-capture': 'Screen sharing', midi: 'MIDI', midiSysex: 'MIDI control', 'idle-detection': 'Idle detection', 'window-management': 'Window management' }
// what the site info and main menu popovers show is fetched ahead of time (after the state settles, and when the
// pointer reaches their button), so a click draws them in the same frame; a fresher answer replaces the contents quietly
const pre = { menu: null, site: null, siteUrl: '' }
function prefetchMenu() { return Promise.resolve(api.do('menuInfo')).then(i => { if (i) pre.menu = i; return i }).catch(() => null) }
function prefetchSite() { const u = S.url; if (!u || u.startsWith('lumen://')) return Promise.resolve(null); return Promise.resolve(api.do('siteInfo')).then(i => { if (i && S.url === u) { pre.site = i; pre.siteUrl = u } return i }).catch(() => null) }
let preT = 0
api.on('state', () => { clearTimeout(preT); preT = setTimeout(() => { prefetchMenu(); prefetchSite() }, 700) })
const quietSwap = (marker, html) => { if (overlayOpen === 'pop' && pop.querySelector(marker)) { const st = pop.scrollTop; pop.innerHTML = html; pop.scrollTop = st } }
async function openSiteInfo() {
  if (!S.url || S.url.startsWith('lumen://')) { openCmd('location'); return }
  const cached = pre.site && pre.siteUrl === S.url ? { ...pre.site, blocked: S.blocked || 0, adOff: !!S.adOff } : null
  const info = cached || await prefetchSite()
  if (!info) return
  const html = siteInfoHTML(info)
  openPopover(html, $('#urlbar'))
  if (cached) prefetchSite().then(f => { if (f && JSON.stringify(f) !== JSON.stringify(info)) quietSwap('.si-head', siteInfoHTML(f)) })
  siteInfoWire()
}
function siteInfoHTML(info) {
  const perms = Object.entries(info.permissions || {})
  return `
    <div class="si-head chero ${info.secure ? 'ok' : 'bad'}">${heroBits('shield')}<span class="si-lock">${info.secure ? ICONS.lock : ICONS.unlock}</span><div class="grow"><h3>${esc(info.host)}</h3>
    <div class="sub">${info.secure ? 'Connection is secure' : 'Connection is not secure'}</div></div>${S.blocked > 0 ? `<span class="si-count"><b>${S.blocked > 999 ? '999+' : S.blocked}</b>blocked</span>` : ''}</div>
    <div class="mm-card" data-c="0"><div class="mm-label">This site</div>
    ${info.forceDark ? `<div class="item" data-act="dark"><span class="ri">${ICONS.moon}</span><div class="grow">Dark mode on this site<div class="small">${info.darkOff ? 'Off here, showing the site as designed' : 'Light pages are shown dark'}</div></div><label class="switch sm"><input type="checkbox" ${info.darkOff ? '' : 'checked'} tabindex="-1"><span></span></label></div>` : ''}
    ${info.adblock ? `<div class="item" data-act="adblock"><span class="ri">${ICONS.shield}</span><div class="grow">Ad blocker on this site<div class="small">${info.adOff ? 'Off here. Ads can show on this site.' : `${info.blocked} blocked on this page`}</div></div><label class="switch sm"><input type="checkbox" ${info.adOff ? '' : 'checked'} tabindex="-1"><span></span></label></div>` : ''}
    <div class="item"><span class="ri">${ICONS.search}</span><div class="grow">Zoom</div><div class="zoom stepper"><button class="ib sm" data-z="-0.5" title="Zoom out">${ICONS.minus}</button><span id="zv">${S.zoom}%</span><button class="ib sm" data-z="0.5" title="Zoom in">${ICONS.plus}</button></div></div>
    ${perms.length ? '<div class="mm-label">Permissions</div>' + perms.map(([k, v]) => `<div class="item perm"><span class="ri">${ICONS[/geo/.test(k) ? 'location' : /video|display/.test(k) ? 'camera' : /audio|midi/.test(k) ? 'speaker' : /notif/.test(k) ? 'bolt' : /clip/.test(k) ? 'link' : 'shield']}</span><div class="grow">${esc(PERM_NAMES[k] || k)}</div><span class="pstate ${v === 'allow' ? 'on' : 'off'}">${v === 'allow' ? 'Allowed' : 'Blocked'}</span></div>`).join('') + `<div class="item" data-act="reset"><span class="ri">${ICONS.reload}</span><div class="grow">Reset permissions</div></div>` : ''}
    </div><div class="mm-card" data-c="1"><div class="mm-label">Do more with this page</div>
    <div class="item" data-act="reader"><span class="ri">${ICONS.book}</span><div class="grow">Reader mode<div class="small" id="rtime"></div></div></div>
    <div class="item" data-act="qr"><span class="ri">${ICONS.phone}</span><div class="grow">Send to phone<div class="small">Show a QR code for this page</div></div></div>
    <div class="item" data-act="pip"><span class="ri">${ICONS.pip}</span><div class="grow">Picture in picture</div></div>
    <div class="item" data-act="shot"><span class="ri">${ICONS.camera}</span><div class="grow">Take screenshot</div></div>
    </div><div class="mm-card danger" data-c="3">
    <div class="item danger" data-act="clear"><span class="ri">${ICONS.trash}</span><div class="grow">Clear data for this site<div class="small">Cookies and storage. Signs you out here.</div></div></div></div>`
}
function siteInfoWire() {
  api.do('pageStats').then(st => { const el = $('#rtime'); if (el && st && st.words > 120) el.textContent = `${st.mins} min read, ${st.words.toLocaleString('en-US')} words` })
  pop.onclick = async e => {
    const z = e.target.closest('[data-z]')
    if (z) { await api.do('zoom', parseFloat(z.dataset.z)); setTimeout(() => { const zv = $('#zv'); if (zv) zv.textContent = S.zoom + '%' }, 60); return }
    const it = e.target.closest('[data-act]'); if (!it) return
    const act = it.dataset.act
    if (act === 'dark') { e.preventDefault(); const cb = it.querySelector('input'); cb.checked = !cb.checked; setTimeout(() => closePopover(true), 260); api.do('siteDark', cb.checked); return }
    if (act === 'adblock') { e.preventDefault(); const cb = it.querySelector('input'); cb.checked = !cb.checked; setTimeout(() => closePopover(true), 260); api.do('siteAdblock', cb.checked); return }
    closePopover(true)
    if (act === 'reset') { await api.do('resetSite'); toast('Permissions reset') }
    if (act === 'reader') api.do('reader')
    if (act === 'pip') api.do('pip')
    if (act === 'shot') api.do('screenshot')
    if (act === 'qr') setTimeout(openQR, 60)
    if (act === 'clear') api.do('clearSiteData')
  }
}


// ---------------------------------------------------------------- Peek
let peekOpen = false
const peekbar = $('#peekbar')
const peekG = new SpringGroup({ y: -10, o: 0 }, 'calm', v => { peekbar.style.transform = `translateY(${v.y}px)`; peekbar.style.opacity = Math.max(0, Math.min(1, v.o)) })
api.on('peek', p => {
  if (p.open) {
    if (!peekOpen) { peekOpen = true; overlayOpen = 'peek'; overlay.classList.add('show'); scrimS.to(0.5); peekG.set({ y: -10, o: 0 }).to({ y: 0, o: 1 }) }
    const r = p.rect
    Object.assign(peekbar.style, { left: r.x + 'px', top: (r.y - 46) + 'px', width: r.width + 'px', display: 'flex' })
    peekbar.innerHTML = `<span class="pk-ico">${favHTML({ url: p.url, favicon: '' })}</span><div class="pk-t"><b>${esc(p.title || hostOf(p.url))}</b><span>${esc(hostOf(p.url))}</span></div>
      <button class="btn sm" data-pk="split">Split view</button><button class="btn sm primary" data-pk="tab">Open in tab</button><button class="ib" data-pk="close" title="Close (esc)">${ICONS.close}</button>`
  } else if (peekOpen) {
    peekOpen = false; scrimS.to(0); peekG.to({ y: -10, o: 0 })
    setTimeout(() => { if (!peekOpen) { peekbar.style.display = 'none'; if (overlayOpen === 'peek') { overlayOpen = null; overlay.classList.remove('show') } } }, 200)
  }
})
peekbar.addEventListener('click', e => { const b = e.target.closest('[data-pk]'); if (b) api.do('peekClose', b.dataset.pk === 'close' ? null : b.dataset.pk) })

// ---------------------------------------------------------------- Now playing
const np = $('#nowplaying')
let npSig = ''
function renderNowPlaying() {
  const media = S.tabs.filter(t => t.id !== S.activeId && (t.playing || (t.mediaAt && Date.now() - t.mediaAt < 10 * 60000)))
    .sort((a, b) => (b.playing - a.playing) || (b.mediaAt - a.mediaAt))[0]
  if (!media) { np.classList.remove('show'); if (np.firstChild) np.innerHTML = ''; npSig = ''; return }
  np.classList.add('show'); np.classList.toggle('playing', !!media.playing && !media.bgMuted)
  // rebuilt only when what it shows changes, not on every state update while something plays
  const held = !media.playing && (media.bgPaused || media.bgMuted), live = media.playing && !media.bgMuted
  np.classList.toggle('held', !!held || !!media.bgMuted)
  const sig = [media.id, media.playing, media.bgPaused, media.bgMuted, titleOf(media), media.url, media.favicon].join('\n')
  if (sig === npSig && np.firstChild) return
  npSig = sig
  np.innerHTML = `<button class="np-main" data-np="go" title="Go to tab"><span class="np-ico">${favHTML(media)}</span><span class="np-t"><b>${esc(titleOf(media))}</b><span>${media.bgMuted ? 'Muted while away' : live ? '<i class="np-eq"><i></i><i></i><i></i></i>Playing' : held ? 'Paused while away' : 'Paused'}  ·  ${esc(hostOf(media.url))}</span></span></button>
    <button class="ib" data-np="toggle" title="${media.bgMuted || held ? 'Go back and play' : media.playing ? 'Pause' : 'Play'}">${live ? '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><rect x="4" y="3" width="3" height="10" rx="1"/><rect x="9" y="3" width="3" height="10" rx="1"/></svg>' : '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><path d="M5 3.2v9.6c0 .5.6.8 1 .5l7-4.8c.4-.3.4-.8 0-1L6 2.7c-.4-.3-1 0-1 .5z"/></svg>'}</button>`
  np.dataset.tab = media.id
}
np.addEventListener('click', e => { const b = e.target.closest('[data-np]'); if (b) api.do('media', +np.dataset.tab, b.dataset.np) })
setInterval(() => renderNowPlaying(), 30000)

// ---------------------------------------------------------------- keyboard shortcuts sheet
function openShortcuts() {
  const groups = [
    ['Tabs', [['New tab', `${K.cmd} T`], ['Close tab', `${K.cmd} W`], ['Reopen closed tab', `${K.sh} ${K.cmd} T`], ['Search tabs in every window', `${K.sh} ${K.cmd} L`], ['Tab overview', `${K.sh} ${K.cmd} O`], ['Next / previous tab', `Ctrl Tab`], ['Go to tab 1 to 8', `${K.cmd} 1-8`], ['Pin or unpin', 'Double-click tab']]],
    ['Navigate', [['Command bar', `${K.cmd} K`], ['Edit address', `${K.cmd} L`], ['Back / forward', `${K.cmd} [  ]`], ['Peek a link', 'Shift click'], ['Swipe back / forward', 'Two fingers']]],
    ['Page', [['Find', `${K.cmd} F`], ['Translate', `${K.opt} ${K.cmd} T`], ['Reader mode', `${K.sh} ${K.cmd} E`], ['Save to Read later', `${K.sh} ${K.cmd} D`], ['Picture in picture', `${K.sh} ${K.cmd} P`], ['Video speed', 'Shift  >  <'], ['Screenshot', `${K.sh} ${K.cmd} 2`], ['Zoom', `${K.cmd} +  -  0`]]],
    ['Wisp', [['Split view', `${K.sh} ${K.cmd} \\`], ['Toggle sidebar', `${K.sh} ${K.cmd} S`], ['Focus mode', `${K.sh} ${K.cmd} F`], ['Tabs on top / side', `${K.opt} ${K.cmd} S`], ['Wisp AI', `${K.sh} ${K.cmd} A`], ['AI: Ask / Do it for me', `${K.opt} ${K.cmd} A`], ['Copy clean link', `${K.sh} ${K.cmd} C`], ['Private window', `${K.sh} ${K.cmd} N`], ['This sheet', `${K.cmd} /`]]],
  ]
  // every key is its own keycap; gestures (clicks, swipes) get one soft chip
  const keys = k => /click|finger/i.test(k) ? `<kbd class="gesture">${esc(k)}</kbd>` : /^Shift\s+[<>]/.test(k) ? `<span class="keys">${k.split(/\s+/).filter(Boolean).map(x => `<kbd>${esc(x)}</kbd>`).join('')}</span>` : LKeys.caps(k)
  const gi = { Tabs: 'tabs', Navigate: 'arrowRight', Page: 'file', Wisp: 'sparkle' }
  const html = `<div class="sc-head chero">${heroBits('keyboard')}<span class="sc-orb">${ICONS.keyboard}</span><div class="grow"><b>Keyboard shortcuts</b><div class="sc-sub">Everything Wisp does, one keystroke away. Press ${K.cmd} / any time.</div></div><button class="ib sm" data-sc="close" title="Close">${ICONS.close}</button></div><label class="sc-find">${ICONS.search}<input id="scq" type="text" placeholder="Search shortcuts, like tab, find or split" autocomplete="off" spellcheck="false" aria-label="Search shortcuts"><kbd>Esc</kbd></label><div class="sc-grid">${groups.map(([g, rows]) => `<div class="sc-sec"><div class="mm-label sc-label"><span class="sc-gi">${ICONS[gi[g]]}</span>${g}</div>${rows.map(([l, k]) => `<div class="sc-row" data-find="${esc((g + ' ' + l + ' ' + k).toLowerCase())}"><span>${esc(l)}</span>${keys(k)}</div>`).join('')}</div>`).join('')}</div><div class="sc-none">No shortcut matches<small>Try a word like tab, find, split or reader</small></div>`
  if (overlayOpen === 'cmd') closeCmd(true)
  pop.innerHTML = html
  pop.classList.add('wide', 'sheet'); pop.classList.remove('mini', 'sc-empty', 'clipz', 'wn')
  pop.style.maxHeight = ''; pop.style.overflowY = ''   // a menu opened before may have left a height limit
  overlay.classList.add('show'); pop.classList.add('show')
  pop.style.left = Math.max(8, (innerWidth - pop.offsetWidth) / 2) + 'px'
  pop.style.top = Math.max(20, (innerHeight - pop.offsetHeight) / 2.4) + 'px'
  pop.style.transformOrigin = '50% 30%'
  showOverlay('pop'); scrimS.to(0)
  popG.set({ s: 0.9, o: 0, y: 10 }).to({ s: 1, o: 1, y: 0 })
  novaStagger(pop.querySelectorAll('.sc-sec'), { step: 50, y: 8 })
  if (window.LumenGlide) LumenGlide.track(pop.querySelector('.sc-grid'), '.sc-row', { cls: 'sc' })   // 4.6.2: the selection glides
  glassUnder(pop)
  api.do('focusUI')
  pop.onclick = e => { if (e.target.closest('[data-sc="close"]')) closePopover() }
  // 4.6: type to find a shortcut; every word you type has to match (the group, the name or the keys)
  const q = pop.querySelector('#scq')
  if (q) {
    q.addEventListener('input', () => filterShortcuts(q.value))
    q.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (q.value) { q.value = ''; filterShortcuts('') } else closePopover() } })
    setTimeout(() => { try { q.focus({ preventScroll: true }) } catch {} }, 60)
  }
}
function filterShortcuts(text) {
  const words = String(text || '').toLowerCase().split(/\s+/).filter(Boolean)
  let shown = 0
  pop.querySelectorAll('.sc-sec').forEach(sec => {
    let n = 0
    sec.querySelectorAll('.sc-row').forEach(r => { const hit = words.every(w => r.dataset.find.includes(w)); r.classList.toggle('sc-hide', !hit); if (hit) n++ })
    sec.classList.toggle('sc-hide', !n); shown += n
  })
  pop.classList.toggle('sc-empty', !shown)
  return shown
}

// ---------------------------------------------------------------- main menu
const K = IS_MAC ? { cmd: 'Cmd', sh: 'Shift', opt: 'Option' } : { cmd: 'Ctrl', sh: 'Shift', opt: 'Alt' }
// ---------------------------------------------------------------- clipboard history (4.4.21)
// Option V or Option C: what you copied lately, newest first. Enter or a click pastes it into the page, 1 to 9 paste
// straight away, Shift Enter only copies, and Delete forgets one.
let clipSel = 0, clipData = []
const clipAgo = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : Math.round(m / 60) + ' hr ago' }
const CLIP_KIND = { link: ['link', 'Link'], number: ['bolt', 'Number'], email: ['at', 'Email'], text: ['copy', 'Text'] }
function clipHTML(info) {
  clipData = info.clips || []
  const rows = clipData.map((c, n) => { const k = CLIP_KIND[c.kind] || CLIP_KIND.text
    return `<div class="clip${n === clipSel ? ' sel' : ''}" data-ci="${c.i}" data-n="${n}" style="--d:${Math.min(n, 8) * 28}ms"><span class="clip-ic">${ICONS[k[0]] || ICONS.link || ''}</span>
      <span class="clip-b"><span class="clip-t">${esc(c.text.replace(/\s+/g, ' ').trim().slice(0, 180))}${c.long ? '...' : ''}</span>
      <span class="clip-m">${k[1]}${c.lines > 1 ? '  ·  ' + c.lines + ' lines' : c.chars > 40 ? '  ·  ' + c.chars + ' characters' : ''}  ·  ${clipAgo(c.at)}</span></span>
      ${n < 9 ? `<kbd class="clip-n">${n + 1}</kbd>` : ''}<button class="clip-x" data-cx="${c.i}" title="Forget">${ICONS.close}</button></div>` }).join('')
  return `<div class="clipz-head"><span class="clipz-ic">${ICONS.copy || ICONS.link}</span><div class="grow"><b>Clipboard</b><small>${info.on ? (clipData.length ? clipData.length + ' recent ' + (clipData.length === 1 ? 'copy' : 'copies') + ', kept until you quit' : 'Copy something and it shows up here') : 'Paused. Wisp is not keeping what you copy'}</small></div>
    ${clipData.length ? `<button class="btn sm" data-ca="clear">Clear</button>` : ''}<button class="btn sm" data-ca="${info.on ? 'pause' : 'resume'}">${info.on ? 'Pause' : 'Turn on'}</button></div>
    <div class="clipz-list">${rows || `<div class="clipz-empty"><span>${ICONS.copy || ''}</span>Nothing copied yet. Text, links and numbers you copy while Wisp is in front show up here.</div>`}</div>
    <div class="clipz-foot"><span><kbd>Enter</kbd> paste</span><span><kbd>1</kbd>-<kbd>9</kbd> quick paste</span><span><kbd>Shift</kbd><kbd>Enter</kbd> copy only</span><span><kbd>Esc</kbd> close</span></div>`
}
async function openClipboard() {
  const info = await api.do('clipList') || { on: true, clips: [] }
  clipSel = 0
  openPopover(clipHTML(info), $('#urlbar'), { wide: true })
  pop.classList.add('clipz')
  const redraw = async () => { const fresh = await api.do('clipList'); clipSel = Math.min(clipSel, Math.max(0, (fresh.clips || []).length - 1)); pop.innerHTML = clipHTML(fresh) }
  pop.onclick = async e => {
    const x = e.target.closest('[data-cx]'); if (x) { e.stopPropagation(); await api.do('clipRemove', +x.dataset.cx); return redraw() }
    const a = e.target.closest('[data-ca]')
    if (a) { const v = a.dataset.ca; if (v === 'clear') await api.do('clipClear'); else await api.do('clipToggle', v === 'resume'); return redraw() }
    const r = e.target.closest('[data-ci]'); if (r) clipUse(+r.dataset.ci, e.shiftKey)
  }
}
async function clipUse(i, copyOnly) {
  closePopover(true)
  if (copyOnly) { await api.do('clipCopy', i); toast('Copied') } else await api.do('clipPaste', i)
}
addEventListener('keydown', e => {
  if (overlayOpen !== 'pop' || !pop.classList.contains('clipz')) return
  const n = clipData.length
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!n) return; clipSel = (clipSel + (e.key === 'ArrowDown' ? 1 : -1) + n) % n; pop.querySelectorAll('.clip').forEach((r, k) => r.classList.toggle('sel', k === clipSel)); const r = pop.querySelectorAll('.clip')[clipSel]; r && r.scrollIntoView({ block: 'nearest' }) }
  else if (e.key === 'Enter' && n) { e.preventDefault(); clipUse(clipData[clipSel].i, e.shiftKey) }
  else if (/^[1-9]$/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey && +e.key <= n) { e.preventDefault(); clipUse(clipData[+e.key - 1].i, false) }
  else if ((e.key === 'Backspace' || e.key === 'Delete') && n) { e.preventDefault(); api.do('clipRemove', clipData[clipSel].i).then(async () => { const fresh = await api.do('clipList'); clipSel = Math.min(clipSel, Math.max(0, fresh.clips.length - 1)); pop.innerHTML = clipHTML(fresh) }) }
})
async function openMainMenu() {
  const cached = pre.menu ? { ...pre.menu, zoom: S.zoom, update: updateState && updateState.status ? updateState : pre.menu.update } : null
  const info = cached || await prefetchMenu() || {}
  openPopover(mainMenuHTML(info), $('#btn-menu'), { above: !TOP, wide: true })
  if (cached) prefetchMenu().then(f => { if (f && JSON.stringify({ ...f, zoom: 0, update: 0 }) !== JSON.stringify({ ...info, zoom: 0, update: 0 })) quietSwap('.mm-tiles', mainMenuHTML({ ...f, zoom: S.zoom })) })
  mainMenuWire()
}
function mainMenuHTML(info) {
  const up = info.update || {}
  const updateLine = up.status === 'ready' ? `<div class="mm-update" data-mm="install">${ICONS.download}<span>A new Wisp is ready</span><b>Restart</b></div>`
    : up.status === 'downloading' ? `<div class="mm-update quiet">${ICONS.download}<span>Downloading update  ${Math.round((up.progress || 0))}%</span></div>` : ''
  const item = (act, icon, label, keys, extra = '') => `<div class="item mm" data-mm="${act}"><span class="ri">${ICONS[icon]}</span><div class="grow">${label}</div>${extra}${keys ? LKeys.caps(keys) : ''}</div>`
  const html = `
    <div class="mm-head chero">${heroBits('sparkle')}<img class="mm-logo img" src="${wispIcon()}" alt=""><div class="grow"><div class="mm-title">Wisp${info.incognito ? ' <span class="mm-pill">Private</span>' : ''}</div><div class="mm-sub">Fast, private, calm</div></div><button class="ib sm" data-mm="settings" title="Settings">${ICONS.gear}</button></div>
    ${updateLine}
    <div class="mm-tiles">
      <button class="mm-tile" data-mm="newtab">${ICONS.plus}<span>New Tab</span></button>
      <button class="mm-tile" data-mm="newwindow">${ICONS.tabs}<span>New Window</span></button>
      <button class="mm-tile" data-mm="private">${ICONS.mask}<span>Private</span></button>
    </div>
    <div class="mm-zoom"><span class="ri">${ICONS.search}</span><span class="grow">Zoom</span><button class="ib sm" data-mm="zoomout">${ICONS.minus}</button><span id="mm-z">${info.zoom || 100}%</span><button class="ib sm" data-mm="zoomin">${ICONS.plus}</button><button class="ib sm" data-mm="fullscreen" title="Full screen">${ICONS.split}</button></div>
    <div class="mm-card" data-c="0"><div class="mm-label">Your things</div>
    ${item('history', 'clock', 'History', `${K.cmd} Y`)}
    ${item('downloads', 'download', 'Downloads', `${K.sh} ${K.cmd} J`)}
    ${item('bookmarks', 'star', 'Bookmarks', `${K.opt} ${K.cmd} B`)}
    ${item('readlater', 'book', info.saved ? 'Remove from Read later' : 'Save to Read later', `${K.sh} ${K.cmd} D`, info.readLaterCount ? `<span class="mm-count">${info.readLaterCount}</span>` : '')}
    ${item('passwords', 'key', 'Passwords', '', `<span class="mm-count">${info.passwords || ''}</span>`)}
    ${item('extensions', 'puzzle', 'Extensions', '')}
    </div><div class="mm-card" data-c="1"><div class="mm-label">This page</div>
    ${item('find', 'search', 'Find in page', `${K.cmd} F`)}
    ${item('translate', 'translate', 'Translate page', `${K.opt} ${K.cmd} T`)}
    ${item('reader', 'reader', 'Reader mode', `${K.sh} ${K.cmd} E`)}
    ${item('pip', 'pip', 'Picture in picture', `${K.sh} ${K.cmd} P`)}
    ${item('split', 'split', S.splitId ? 'Exit split view' : 'Split view', `${K.sh} ${K.cmd} \\`)}
    ${item('screenshot', 'camera', 'Take screenshot', `${K.sh} ${K.cmd} 2`)}
    ${item('print', 'printer', 'Print', `${K.cmd} P`)}
    </div><div class="mm-card" data-c="2"><div class="mm-label">Tabs and tools</div>
    ${item('tabgrid', 'layers', 'Tab overview', `${K.sh} ${K.cmd} O`)}
    ${item('parcels', 'box', 'Parcels', `${K.opt} ${K.cmd} P`, info.parcels ? `<span class="mm-count">${info.parcels}</span>` : '')}
    ${item('ai', 'bolt', 'Wisp AI', `${K.sh} ${K.cmd} A`)}
    ${item('focus', 'sidebar', 'Focus mode', `${K.sh} ${K.cmd} F`)}
    ${item('autogroup', 'tabs', 'Sort tabs into groups', `${K.opt} ${K.cmd} G`)}
    ${(S.groups || []).length ? item('ungroup', 'close', 'Ungroup all tabs', '') : ''}
    </div><div class="mm-card" data-c="3"><div class="mm-label">Sessions</div>
    ${item('savesession', 'layers', 'Save all tabs as a session', '')}
    ${(info.sessions || []).map(x => `<div class="item mm" data-mm="restore" data-id="${esc(x.id)}"><span class="ri">${ICONS.tabs}</span><div class="grow">${esc(x.name)}<div class="small">${x.count} tabs</div></div><button class="ib sm" data-mm="delsession" data-id="${esc(x.id)}" title="Delete">${ICONS.close}</button></div>`).join('')}
    </div>
    ${(info.readLater || []).length ? `<div class="mm-card" data-c="4"><div class="mm-label">Read later</div>` + info.readLater.map(r => `<div class="item mm" data-mm="rlopen" data-url="${esc(r.url)}"><span class="ri">${favHTML({ url: r.url })}</span><div class="grow" style="min-width:0"><div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(r.title || hostOf(r.url))}</div><div class="small">${esc(hostOf(r.url).replace(/^www\./, ''))}</div></div><button class="ib sm" data-mm="rldel" data-url="${esc(r.url)}" title="Remove">${ICONS.close}</button></div>`).join('')  + '</div>' : ''}
    ${(info.closed || []).length ? `<div class="mm-card" data-c="5"><div class="mm-label">Recently closed</div>` + info.closed.map((c, i) => `<div class="item mm" data-mm="reopen" data-i="${c.i ?? i}"><span class="ri">${c.kind && c.kind !== 'tab' ? `<span class="mm-kind">${ICONS.tabs}</span>` : favHTML({ url: c.url })}</span><div class="grow" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(c.title)}</div></div>`).join('') + '</div>' : ''}
    <div class="mm-card" data-c="0">
    ${item('layout', info.tabLayout === 'top' ? 'sidebarL' : 'tabsTop', info.tabLayout === 'top' ? 'Move tabs to the sidebar' : 'Move tabs to the top', `${K.opt} ${K.cmd} S`)}
    ${item('whatsnew', 'sparkle', "What's new", '')}</div>`
  return html
}
function mainMenuWire() {
  pop.onclick = async e => {
    const b = e.target.closest('[data-mm]'); if (!b) return
    const a = b.dataset.mm
    if (a === 'zoomin' || a === 'zoomout') { await api.do('zoom', a === 'zoomin' ? 0.5 : -0.5); setTimeout(() => { const z = $('#mm-z'); if (z) z.textContent = S.zoom + '%' }, 60); return }
    closePopover(true)
    if (a === 'reopen') return api.do('reopenAt', +b.dataset.i)
    if (a === 'restore') return api.do('restoreSession', b.dataset.id)
    if (a === 'delsession') return api.do('deleteSession', b.dataset.id)
    if (a === 'savesession') return api.do('saveSession')
    if (a === 'rlopen') return api.do('readLaterOpen', b.dataset.url)
    if (a === 'rldel') return api.do('readLaterRemove', b.dataset.url).then(() => toast('Removed from Read later'))
    if (a === 'readlater') return api.do('readLater')
    const run = {
      settings: () => api.do('openPage', 'settings'), install: () => api.do('update', 'install'),
      newtab: () => api.do('newTab'), newwindow: () => api.do('newWindow', false), private: () => api.do('newWindow', true),
      fullscreen: () => api.do('fullscreen'),
      history: () => api.do('openPage', 'history'), downloads: () => api.do('openPage', 'downloads'), bookmarks: () => api.do('openPage', 'bookmarks'),
      passwords: () => api.do('openPage', 'passwords'), extensions: () => api.do('openPage', 'extensions'),
      find: () => openFind(), translate: () => api.do('translate'), reader: () => api.do('reader'), pip: () => api.do('pip').then(ok => { if (ok === false) toast('No video on this page') }),
      split: () => toggleSplit(), screenshot: () => api.do('screenshot'), print: () => api.do('print'),
      layout: () => api.do('setSetting', 'tabLayout', TOP ? 'side' : 'top'), whatsnew: () => setTimeout(openWhatsNew, 80),
      tabgrid: () => setTimeout(openTabGrid, 80), ai: () => openAI(), focus: () => api.do('focusMode'), parcels: () => api.do('openPage', 'parcels'), autogroup: () => api.do('autoGroup'), ungroup: () => api.do('ungroupAll'),
    }[a]
    if (run) run()
  }
}

function fmtBytes(n) { if (!n) return '0 B'; const u = ['B', 'KB', 'MB', 'GB']; let i = 0; while (n >= 1024 && i < 3) { n /= 1024; i++ } return n.toFixed(i ? 1 : 0) + ' ' + u[i] }
function downloadsHTML() {
  const list = downloads.slice(0, 8)
  if (!list.length) return `<div class="empty dl-empty"><span class="em-orb">${ICONS.download}</span><b>No downloads yet</b><span>Files you download land here, with a live progress ring on the toolbar.</span></div>`
  const live = list.filter(d => d.state === 'progressing').length
  return `<div class="dl-head chero">${heroBits('download')}<span class="hero-ic">${ICONS.download}</span><div class="grow"><h3>Downloads</h3><div class="sub">${list.length} recent ${list.length === 1 ? 'file' : 'files'}</div></div>${live ? `<span class="dl-live">${live} in progress</span>` : ''}</div><div style="height:6px"></div>` + list.map(d => {
    const pct = d.total ? Math.round(d.received / d.total * 100) : 0
    const status = d.state === 'progressing' ? `${fmtBytes(d.received)} of ${d.total ? fmtBytes(d.total) : '?'}${d.paused ? ' (paused)' : ''}` : d.state === 'completed' ? (d.exists ? fmtBytes(d.total || d.received) : 'Moved or deleted') : d.state === 'cancelled' ? 'Cancelled' : 'Failed'
    const ext = (String(d.name).match(/\.([a-z0-9]{1,5})$/i) || [, ''])[1].toUpperCase()
    const fr = dlFresh.has(d.id) ? ` fresh" style="--fr:-${Date.now() - dlFresh.get(d.id)}ms` : ''
    return `<div class="item dl ${d.state}${fr}" data-id="${d.id}" data-act="${d.state === 'completed' ? 'open' : ''}"><span class="ri ft">${d.state === 'progressing' ? ICONS.download : d.state === 'completed' ? ICONS.file : ICONS.close}${ext && d.state === 'completed' ? `<em>${esc(ext.slice(0, 4))}</em>` : ''}</span><div class="grow"><div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(d.name)}</div><div class="small">${esc(status)}</div>${d.state === 'progressing' ? `<div class="bar"><i style="width:${pct}%"></i></div>` : ''}</div>
      ${d.state === 'completed' && d.exists ? `<button class="ib sm" data-act="show" title="Show in folder">${ICONS.folder}</button>` : ''}
      ${d.state === 'progressing' ? `<button class="ib sm" data-act="cancel" title="Cancel">${ICONS.close}</button>` : ''}
      ${d.state === 'interrupted' || d.state === 'cancelled' ? `<button class="ib sm" data-act="retry" title="Retry">${ICONS.reload}</button>` : ''}</div>`
  }).join('') + `<div class="sep"></div><div class="item" data-act="all"><span class="ri">${ICONS.arrowRight}</span><div class="grow">Show all downloads</div></div>`
}
function openDownloads(quiet = false) {
  openPopover(downloadsHTML(), $('#btn-downloads'), { above: true, quiet })
  $('#btn-downloads').classList.remove('done')
  pop.onclick = e => {
    const b = e.target.closest('[data-act]'); if (!b || !b.dataset.act) return
    const item = e.target.closest('[data-id]')
    const act = b.dataset.act
    if (act === 'all') { closePopover(true); api.do('openPage', 'downloads'); return }
    if (item) api.do('download', +item.dataset.id, act)
    if (act === 'open' || act === 'show') closePopover(true)
  }
}
function renderDownloadsButton() {
  const btn = $('#btn-downloads')
  btn.classList.toggle('show', downloads.length > 0)
  const live = downloads.filter(d => d.state === 'progressing')
  btn.classList.toggle('active', live.length > 0)
  if (live.length) {
    const tot = live.reduce((a, d) => a + (d.total || 0), 0), got = live.reduce((a, d) => a + d.received, 0)
    btn.querySelector('.ring circle').style.strokeDashoffset = 66 - 66 * (tot ? got / tot : 0.1)
  }
  if (overlayOpen === 'pop' && pop.querySelector('[data-id]')) pop.innerHTML = downloadsHTML()
}

// ---------------------------------------------------------------- find in page
let findOpen = false
const findInput = $('#find-input')
function openFind() {
  findOpen = true
  $('#findbar').classList.add('open')
  findH.to(46)
  api.do('focusUI')
  requestAnimationFrame(() => { findInput.focus(); findInput.select() })
  if (findInput.value) api.do('find', findInput.value)
}
function closeFind() {
  findOpen = false
  $('#findbar').classList.remove('open')
  findH.to(0)
  api.do('stopFind')
  $('#find-count').textContent = ''
  api.do('focusTab')
}
findInput.addEventListener('input', () => { if (findInput.value) api.do('find', findInput.value); else { api.do('stopFind'); $('#find-count').textContent = '' } })
findInput.addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); if (findInput.value) api.do('find', findInput.value, !e.shiftKey, true) }
  if (e.key === 'Escape') { e.preventDefault(); closeFind() }
})
$('#find-next').onclick = () => findInput.value && api.do('find', findInput.value, true, true)
$('#find-prev').onclick = () => findInput.value && api.do('find', findInput.value, false, true)
$('#find-close').onclick = closeFind
api.on('find-result', r => { $('#find-count').textContent = r.total ? `${r.active} of ${r.total}` : 'No results' })

// ---------------------------------------------------------------- prompts (permissions, passwords)
const prompts = []
const promptsEl = $('#prompts')
// 4.1: each kind of request gets its own colour banner and glyph (ui/sweep41.css): location cyan, camera pink,
// microphone violet, notifications amber, screen and devices deep blue
function permKind(text) {
  return /locat/i.test(text) ? 'location' : /camera|video/i.test(text) ? 'camera' : /micro|audio/i.test(text) ? 'mic' : /notif/i.test(text) ? 'notifications'
    : /screen|window/i.test(text) ? 'screen' : /usb|hid|serial|midi|device/i.test(text) ? 'device' : /cookie|clipboard|copy/i.test(text) ? 'data' : 'other'
}
const PERM_ICON = { location: ICONS.location, camera: ICONS.camera, mic: PERM_ICONS.mic, notifications: PERM_ICONS.bell, screen: PERM_ICONS.screen, device: PERM_ICONS.plug, data: PERM_ICONS.cookie, other: ICONS.shield }
const promptBanner = svg => `<span class="pban"><i class="gr41"></i><i class="mt41 a"></i><i class="mt41 b"></i><span class="ppool"></span><span class="pwm">${svg}</span><span class="pic">${svg}</span></span>`
function addPrompt(p) {
  const el = document.createElement('div')
  el.className = 'prompt'
  const perm = p.kind === 'permission' ? permKind(p.text) : ''
  const svg = p.kind === 'permission' ? PERM_ICON[perm] : p.kind === 'translate' ? ICONS.translate : ICONS.key
  el.dataset.kind = p.kind || 'password'
  if (perm) el.dataset.perm = perm
  if (p.kind === 'permission') {
    const what = String(p.text || '')
    el.innerHTML = `${promptBanner(svg)}<div class="ptx"><div class="ph"><b>${esc(p.host)}</b> wants to</div><div class="pt">${esc(what.charAt(0).toUpperCase() + what.slice(1))}</div></div>
      <label class="pcheck"><input type="checkbox" checked><span class="box">${ICONS.check}</span>Remember for this site</label>
      <div class="row"><button class="btn primary" data-a="allow">Allow</button><button class="btn" data-a="block">Block</button></div>`
  } else if (p.kind === 'chooser') {
    // 4.6.11: screen sharing and HID, USB, serial and Bluetooth devices: pick one, or cancel
    const icon = p.kind2 === 'bluetooth' || /hid|usb|serial/.test(p.kind2 || '') ? PERM_ICONS.plug : PERM_ICONS.screen
    el.dataset.perm = p.kind === 'chooser' && !/screen/.test(p.kind2 || 'screen') ? 'device' : 'screen'
    el.innerHTML = `${promptBanner(icon)}<div class="ptx"><div class="ph"><b>${esc(p.host || 'This site')}</b> wants to</div><div class="pt">${esc(p.text)}</div></div>
      <div class="pchoose" role="listbox" aria-label="${esc(p.text)}"></div>
      ${p.audio ? `<label class="pcheck"><input type="checkbox" class="paudio"><span class="box">${ICONS.check}</span>Share system audio too</label>` : ''}
      <div class="row"><button class="btn primary" data-a="allow" disabled>${p.kind2 === 'screen' || !p.kind2 ? 'Share' : 'Connect'}</button><button class="btn" data-a="block">Cancel</button></div>`
    chooserItems(el, p.items || [], p.kind2 === 'bluetooth' && p.waiting)
  } else if (p.kind === 'translate') {
    el.innerHTML = `${promptBanner(svg)}<div class="ptx"><div class="ph">Wisp Translate</div><div class="pt">${esc(p.text)}</div></div>
      <label class="pcheck"><input type="checkbox"><span class="box">${ICONS.check}</span>Always translate ${esc(p.lang || 'this language')}</label>
      <div class="row"><button class="btn primary" data-a="translate">Translate</button><button class="btn" data-a="later">Not now</button><div class="spacer"></div><button class="btn" data-a="never">Never</button></div>`
  } else {
    el.innerHTML = `${promptBanner(svg)}<div class="ptx"><div class="ph">${esc(p.host)}</div><div class="pt">${esc(p.text)}</div></div>
      <div class="row"><button class="btn primary" data-a="save">Save</button><button class="btn" data-a="later">Not now</button><div class="spacer"></div><button class="btn" data-a="never">Never</button></div>`
  }
  promptsEl.appendChild(el)
  // pops in on a spring, then hands the card to Jelly for hover tilt
  el.setAttribute('data-nojelly', '')
  const g = new SpringGroup({ y: TOP ? -16 : 28, o: 0, s: 0.9 }, 'jelly', v => { el.style.transform = `translateY(${v.y}px) scale(${v.s})`; el.style.opacity = Math.max(0, Math.min(1, v.o)) })
  g.to({ y: 0, o: 1, s: 1 })
  g.onRest(() => { if (el.isConnected) { el.removeAttribute('data-nojelly'); el.style.transform = '' } })
  const entry = { p, el, g }
  prompts.push(entry)
  el.addEventListener('click', e => {
    const pick = e.target.closest('.pch')
    if (pick) { el.querySelectorAll('.pch').forEach(x => { x.classList.toggle('on', x === pick); x.setAttribute('aria-selected', x === pick) }); el.querySelector('[data-a="allow"]').disabled = false; if (e.detail === 2) el.querySelector('[data-a="allow"]').click(); return }
    const b = e.target.closest('[data-a]'); if (!b) return
    const a = b.dataset.a
    const remember = el.querySelector('input') ? el.querySelector('input').checked : false
    if (p.kind === 'chooser') { const sel = el.querySelector('.pch.on'); if (a === 'allow' && !sel) return; api.do('prompt', p.id, { allow: a === 'allow' && !!sel, id: sel ? sel.dataset.id : '', audio: !!(el.querySelector('.paudio') || {}).checked }) }
    else if (p.kind === 'permission') api.do('prompt', p.id, { allow: a === 'allow', remember })
    else if (p.kind === 'translate') api.do('prompt', p.id, { allow: a === 'translate', always: remember, never: a === 'never' })
    else api.do('prompt', p.id, { allow: a === 'save', never: a === 'never' })
    prompts.splice(prompts.indexOf(entry), 1)
    el.dataset.gone = '1'
    el.setAttribute('data-nojelly', '')
    g.to({ y: 12, o: 0, s: 0.9 })
    g.onRest(() => { el.remove(); if (peeking && !prompts.length) closePeek() })
  })
  if (collapsed) openPeek()
  // permission prompts time out like Chrome's after a while (treated as dismissed)
  setTimeout(() => { if (prompts.includes(entry)) { const btn = el.querySelector(p.kind === 'permission' || p.kind === 'chooser' ? '[data-a="block"]' : '[data-a="later"]'); if (p.kind === 'permission') el.querySelector('input').checked = false; btn.click() } }, 120000)
}
// the chooser's list: thumbnails for screens and windows, names for devices; Bluetooth keeps filling in while it looks
function chooserItems(el, items, waiting) {
  const box = el.querySelector('.pchoose'); if (!box) return
  const was = (box.querySelector('.pch.on') || {}).dataset?.id
  box.classList.toggle('thumbs', items.some(i => i.thumb))
  box.innerHTML = items.map(i => `<button class="btn pch${i.id === was ? ' on' : ''}" role="option" aria-selected="${i.id === was}" data-id="${esc(i.id)}">${i.thumb ? `<span class="pth"><img src="${esc(i.thumb)}" alt=""></span>` : `<span class="pdi">${i.screen === undefined ? PERM_ICONS.plug : PERM_ICONS.screen}</span>`}<span class="pnm">${esc(i.name)}</span></button>`).join('')
    || `<div class="pempty">${waiting ? 'Looking for devices nearby' : 'No devices found. Plug one in and try again.'}</div>`
}
api.on('prompt-items', m => { const e = prompts.find(x => x.p.id === m.id); if (e) chooserItems(e.el, m.items || [], true) })

// ---------------------------------------------------------------- toast
const toastEl = $('#toast')
const toastG = new SpringGroup({ y: 10, o: 0 }, 'calm', v => { toastEl.style.transform = `translateY(${v.y}px)`; toastEl.style.opacity = Math.max(0, Math.min(1, v.o)) })
let toastT
// toast(message) or toast(message, { label: 'Undo', run }) for one action button; kind 'bad' for a problem.
// 4.0: a glass capsule with an icon gem that says what happened and a hairline timer along its foot. With tabs on top
// Lumen shows it in its own small view over the page (src/nova.js) so it never covers the tab strip; this element
// stays the source of truth (its button still runs the action).
function toastIcon(msg, kind) {
  if (kind === 'bad' || /fail|could not|couldn|error|blocked|no video/i.test(msg)) return { icon: 'warn', kind: 'bad' }
  if (/cop(y|ied)/i.test(msg)) return { icon: 'link' }
  if (/bookmark/i.test(msg)) return { icon: 'starFill' }
  if (/read later/i.test(msg)) return { icon: 'book' }
  if (/download/i.test(msg)) return { icon: 'download' }
  if (/closed|removed|deleted/i.test(msg)) return { icon: 'close' }
  if (/parcel|order|track/i.test(msg)) return { icon: 'box' }
  if (/updat/i.test(msg)) return { icon: 'sparkle' }
  return { icon: 'check' }
}
function toast(msg, action, kind) {
  const ti = toastIcon(String(msg || ''), kind)
  kind = ti.kind || kind
  const ms = action ? 5000 : 2200
  toastEl.innerHTML = `<span class="t-orb">${ICONS[ti.icon] || ICONS.check || ''}</span><span class="t-msg"></span><span class="t-time"><i></i></span>`
  toastEl.querySelector('.t-msg').textContent = msg
  toastEl.classList.toggle('act', !!action)
  toastEl.classList.toggle('bad', kind === 'bad')
  requestAnimationFrame(() => Jelly.kick && Jelly.kick(toastEl.querySelector('.t-orb'), 0.8, 0.6))
  if (action) {
    const b = document.createElement('button'); b.className = 'toast-btn'; b.textContent = action.label
    b.onclick = () => { clearTimeout(toastT); toastG.to({ y: 10, o: 0 }); toastEl.classList.remove('act'); if (TOP) api.do('toastView', null); action.run() }
    toastEl.appendChild(b)
    requestAnimationFrame(() => Jelly.kick && Jelly.kick(b, 0.7, 0.6))
  }
  // the timer: one transition from full to empty (nothing loops)
  const bar = toastEl.querySelector('.t-time i')
  if (bar && getMotion() !== 'off') { bar.style.transition = 'none'; bar.style.transform = 'scaleX(1)'; requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.transition = `transform ${ms - 250}ms linear`; bar.style.transform = 'scaleX(0)' })) }
  toastEl.style.left = TOP ? '' : (collapsed && !peeking ? 16 : 14) + 'px'   // tabs on top: the stylesheet centers it
  toastEl.classList.remove('viewed')
  if (TOP) {
    Promise.resolve(api.do('toastView', { msg: String(msg || ''), label: action ? action.label : '', kind: kind || '', icon: ICONS[ti.icon] || '', ms }))
      .then(ok => { if (ok) toastEl.classList.add('viewed') }).catch(() => {})
  }
  toastG.to({ y: 0, o: 1 })
  clearTimeout(toastT)
  toastT = setTimeout(() => { toastG.to({ y: 10, o: 0 }); toastEl.classList.remove('act') }, ms)
}
// the toast view's button runs the action of this toast
window.__toastAct = () => { const b = toastEl.querySelector('.toast-btn'); if (b) b.click() }

// ---------------------------------------------------------------- IPC
api.on('state', s => {
  S = s
  paintAccent(); renderSpaces(); renderSplitCtl(); renderPip(); renderLittle()
  updateLoadbar()
  if (document.body.classList.contains('winfs') !== !!s.winFull) { document.body.classList.toggle('winfs', !!s.winFull); queueLayout() }
  renderChrome(); renderTabs(); renderNowPlaying(); watchTabHealth()
  $('#extbar').classList.toggle('has', !!document.querySelector('#actions') && ($('#actions').shadowRoot ? $('#actions').shadowRoot.querySelectorAll('.action, button').length > 0 : false))
})
api.on('settings', s => applySettings(s))
api.on('downloads', d => { downloads = d; renderDownloadsButton() })
// 4.6.5: a new download opens the Downloads popover by itself, quietly (the keyboard stays where you were typing), with
// the new row ringed in the accent. It never covers another popover, menu or the command bar (the button pulses then),
// opens once for several files (the open list updates live) and, once closed, is not opened again for that download.
const dlFresh = new Map(), dlShown = new Set()
let dlQuiet = false
api.on('download-started', p => {
  const id = p && typeof p === 'object' ? p.id : p, show = !p || typeof p !== 'object' || p.show !== false
  const b = $('#btn-downloads'); b.classList.add('show', 'done')
  dlFresh.set(id, Date.now()); setTimeout(() => dlFresh.delete(id), 1800)
  const busy = (p && p.busy) || overlayOpen || peeking || cmd.classList.contains('show')
  if (!show || dlShown.has(id) || (busy && !(overlayOpen === 'pop' && pop.querySelector('.item.dl')))) { requestAnimationFrame(() => Jelly.kick(b, 1.2, 1)); return }
  dlShown.add(id)
  if (overlayOpen === 'pop') { pop.innerHTML = downloadsHTML(); return }   // already open: the list updates in place
  openDownloads(true)
})
api.on('quiet-esc', () => { if (dlQuiet && overlayOpen === 'pop') closePopover() })
api.on('prompt', p => addPrompt(p))
api.on('toast', m => toast(m))
// 4.6.14: the first time Lumen pauses a music site you left, it offers to let that site play on in the background
api.on('bg-suggest', d => { if (d && d.host) toast(`Paused ${d.host} while you are away. Let it play in the background?`, { label: 'Always allow', run: () => api.do('bgAllowSite', d.host, true) }) })
api.on('yt-stuck', h => toast(`Video still stuck on ${h || 'this site'}?`, { label: 'Pause ad blocker here', run: () => api.do('siteAdblock', false) }))
api.on('parcel-saved', p => toast(/^(Tracking|Already)/.test(p.name || '') ? p.name : p.shop ? 'Shop order saved to Parcels' : 'Order saved to Parcels', { label: 'View', run: () => api.do('openPage', 'parcels') }))
// 4.4.14: several tabs closed at once: one Undo brings them all back where they were
api.on('tabs-closed', p => toast(`Closed ${p.n} ${p.what === 'duplicates' ? 'duplicate tabs' : 'tabs'}`, { label: 'Undo', run: () => api.do('reopen') }))
// a parcel's news from a background check: the toast has View, which opens Parcels on that parcel
api.on('parcel-news', p => toast(p.msg, { label: 'View', run: () => api.do('showParcel', p.id) }))
api.on('focus-mode', on => document.body.classList.toggle('focusmode', !!on))
api.on('hover-url', u => {
  const h = $('#hoverurl')
  if (u) { let host = u, rest = ''; try { const x = new URL(u); host = x.host.replace(/^www\./, ''); rest = (x.pathname === '/' ? '' : x.pathname) + x.search } catch {} h.innerHTML = `${ICONS.link}<span class="hu-t"><b>${esc(host)}</b>${esc(rest)}</span>` }
  h.classList.toggle('show', !!u)
})
api.on('update', u => { updateState = u })
api.on('update-button', setUpdateButton)
// Liquid Glass, for real: the strip of the page under the toolbar, painted mirrored behind the glass
api.on('glass-bg', d => {
  const b = document.body
  let g = document.getElementById('glass-under')
  if (!d || !d.cols) { if (!d) { if (g) g.remove(); b.classList.remove('glassfed') } return }
  const sb = document.getElementById('sidebar'); if (!sb) return
  if (!g) { g = document.createElement('div'); g.id = 'glass-under'; g.setAttribute('aria-hidden', 'true'); sb.prepend(g) }
  // the page only tints the bar faintly: the bar stays your Wisp colour, and its words stay as they are
  const n = d.cols.length
  g.style.backgroundImage = `linear-gradient(90deg, ${d.cols.map((c, i) => `${c} ${(i / Math.max(1, n - 1) * 100).toFixed(1)}%`).join(', ')})`
  g.style.setProperty('--gx', d.x + 'px'); g.style.setProperty('--gw', d.w + 'px')
  b.classList.add('glassfed')
})
api.on('fullscreen', f => { fullscreenWindow = f; document.body.classList.toggle('winfs', !!f); queueLayout() })
let fullscreenWindow = false
api.on('command', c => {
  if (c && typeof c === 'object' && c.ai) { aiCommand(c); return }
  if (c && typeof c === 'object' && c.find) { findInput.value = c.find; openFind(); return }
  if (c === 'qr') { openQR(); return }
  if (c === 'tabgrid') { tgOpen ? closeTabGrid() : openTabGrid(); return }
  if (c === 'searchtabs') { if (tgOpen) closeTabGrid(); openCmd('tabs', ''); return }
  if (c === 'ai') { toggleAI(); return }
  if (c === 'aimode') { if (typeof agentSwitchMode === 'function') agentSwitchMode(); return }
  if (c === 'clipboard') { overlayOpen === 'pop' && pop.classList.contains('clipz') ? closePopover() : openClipboard(); return }
  if (c === 'newtab') api.do('newTab')
  else if (c === 'palette') openCmd('newtab')
  else if (c === 'menu') openMainMenu()
  else if (c === 'shortcuts') openShortcuts()
  else if (c === 'whatsnew' || c === 'intro') openWhatsNew()
  else if (c === 'location') openCmd('location')
  else if (c === 'find') openFind()
  else if (c === 'findNext') { if (!findOpen) openFind(); else if (findInput.value) api.do('find', findInput.value, true, true) }
  else if (c === 'findPrev') { if (findInput.value) api.do('find', findInput.value, false, true) }
  else if (c === 'sidebar') { if (!TOP) setCollapsed(!collapsed) }
  else if (c === 'tabsTop') api.do('setSetting', 'tabLayout', TOP ? 'side' : 'top')
  else if (c === 'split') toggleSplit()
  else if (c.startsWith && c.startsWith('rename-group:')) renameGroup(c.slice(13))
  else if (c.startsWith && c.startsWith('rename-space:')) renameSpace(c.slice(13))
  else if (c === 'splitPick') pickSplit()
  else if (c === 'spaces') setTimeout(() => openCmd('spaces', ''), 30)
  else if (c === 'autoGroup') api.do('autoGroup')
  else if (c === 'pip') api.do('pip').then(ok => { if (ok === false) toast('No video on this page') })
})

function applyTheme() {
  const th = INCOGNITO ? LUMEN_THEMES.default : themeBg(settings.browserTheme || 'default', settings.themeCustom)
  const b = document.body
  b.classList.toggle('themed', !!th.bg)
  b.classList.toggle('glass', !!th.glass)
  b.classList.toggle('liquid', !!th.liquid)
  if (th.liquid && window.ensureLiquidGlass) ensureLiquidGlass()
  b.classList.toggle('chrome-dark', th.dark === true)
  b.classList.toggle('chrome-light', th.dark === false)
  document.documentElement.style.setProperty('--theme-bg', th.bg || 'none')
  // 4.5.1: the chrome shows a theme as one flat tone (the average of its colours), never as a multi-colour wash
  document.documentElement.style.setProperty('--theme-flat', th.bg ? (window.flatColor ? flatColor(th.bg, '#f6f3ed') : '#f6f3ed') : 'transparent')
  const compact = !!settings.compact
  if (compact !== b.classList.contains('compact') || ROW !== (compact ? 30 : 36)) {
    api.do('trafficLights', !collapsed, TOP ? { x: 16, y: compact ? 11 : 15 } : { x: 16, y: 18 })
    b.classList.toggle('compact', compact)
    ROW = compact ? 30 : 36; GUT = compact ? 4 : 8
    if (typeof renderTabs === 'function' && S.tabs.length) { for (const [, v] of tabViews) v.g.set({ p: (v.index || 0) * stepOf() }); renderTabs() }
    if (!TOP && !collapsed) sideX.set(sidebarW - GUT)
    queueLayout()
  }
  queueLayout()
}

function applySettings(s) {
  const prevMotion = settings.motion
  settings = { ...settings, ...s }
  setMotion(settings.motion); Jelly.setMode(settings.motion === 'lively' ? 'jelly' : settings.motion)
  paintAccent()
  if (settings.sidebarWidth && settings.sidebarWidth !== sidebarW && !collapsed) { sidebarW = settings.sidebarWidth; sideX.to(sidebarW - 8) }
  if (prevMotion !== settings.motion) document.body.dataset.motion = settings.motion
  applyTheme()
  const wantTop = settings.tabLayout === 'top'
  if (wantTop !== TOP) {
    setTabLayout(wantTop)
    if (wantTop) { collapsed = false; document.body.classList.remove('collapsed'); peeking = false; sidebar.classList.remove('peek'); peekX.set(0); barH.set(sidebar.offsetHeight) }
    else { sideX.set(sidebarW - 8); if (settings.sidebarCollapsed) setCollapsed(true, { save: false, instant: true }) }
    api.do('trafficLights', !collapsed, wantTop ? { x: 16, y: settings.compact ? 11 : 15 } : { x: 16, y: 18 })
    queueLayout()
  }
}

// watch for extension actions appearing
const extObserver = new MutationObserver(() => {
  const list = $('#actions')
  const n = list && list.shadowRoot ? list.shadowRoot.querySelectorAll('.action, button').length : 0
  $('#extbar').classList.toggle('has', n > 0)
})
setTimeout(() => { const l = $('#actions'); if (l && l.shadowRoot) extObserver.observe(l.shadowRoot, { childList: true, subtree: true }) }, 500)

// keyboard shortcuts while the chrome itself has focus
addEventListener('keydown', e => {
  const mod = IS_MAC ? e.metaKey : e.ctrlKey
  if (mod && e.key.toLowerCase() === 'l') { e.preventDefault(); openCmd('location') }
})

;(async () => {
  const init = await api.do('ready')
  engines = init.engines; VERSION = init.version || ''
  downloads = init.downloads || []
  updateState = init.update || {}
  // Mac App Store build: the App Store updates Lumen and the store build links to no outside downloads
  if (init.mas) { document.documentElement.dataset.mas = '1'; for (const t of ['Get Koi', 'Check for Updates']) { const i = COMMANDS.findIndex(c => c.t === t); if (i >= 0) COMMANDS.splice(i, 1) } }
  // 4.7.6: the tip jar lives in the Mac App Store build only; anywhere else nothing about tips appears
  if (init.mas && !COMMANDS.some(c => c.t === 'Support Wisp')) COMMANDS.push({ t: 'Support Wisp', k: ['support', 'tip', 'tip jar', 'donate', 'thank'], i: 'sparkle', run: () => api.do('openPage', 'settings/about#support') })
  setUpdateButton(init.updateButton)
  applySettings(init.settings)
  sidebarW = init.settings.sidebarWidth || 248
  setCollapsed(!!init.settings.sidebarCollapsed && init.settings.tabLayout !== 'top', { save: false, instant: true })
  renderDownloadsButton()
  queueLayout()
  // 4.6.13: the owner removed the intro ("also remove the intro"). Launch goes straight to the browser: no film on the
  // first launch, and none after an update. After an update the Update pill says "Updated to X.Y.Z" for a few seconds
  // (a click opens What's new); nothing covers the page.
  if (!init.settings.introSeen) { api.do('setSetting', 'introSeen', true); api.do('setSetting', 'whatsNewSeen', VERSION) }
  else if (Intro.wantsWhatsNew(init.version, init.settings.whatsNewSeen)) noteUpdated(VERSION)
})()
let VERSION = ''

// ---------------------------------------------------------------- What's new: a calm sheet, only when asked for
// Opened from the command bar, the main menu, Settings > About, or the "Updated to" pill. It lists Intro.WHATS_NEW
// (ui/intro.js), this version's changes only. Same sheet as Keyboard shortcuts: centred, one spring in, Esc closes.
function openWhatsNew() {
  const W = Intro.WHATS_NEW, v = String(W.version || VERSION).replace(/(\.0)+$/, '')
  const html = `<div class="sc-head chero wn-head">${heroBits('sparkle')}<span class="sc-orb">${ICONS.sparkle}</span><div class="grow"><b>What's new in Wisp</b><div class="sc-sub">${esc(W.title)} ${esc(W.tagline)}</div></div><button class="ib sm" data-wn="close" title="Close">${ICONS.close}</button></div><ol class="wn-list">${W.items.map((it, i) => `<li class="wn-row"><span class="wn-ic">${ICONS[it.icon] || ICONS.sparkle}</span><span class="wn-t">${esc(it.text)}</span><span class="wn-n">${String(i + 1).padStart(2, '0')}</span></li>`).join('')}</ol><div class="wn-foot">You are on Wisp.<button class="btn" data-wn="close">Done</button></div>`
  if (overlayOpen === 'cmd') closeCmd(true)
  pop.innerHTML = html
  pop.classList.add('wide', 'sheet', 'wn'); pop.classList.remove('mini', 'sc-empty', 'clipz')
  pop.style.maxHeight = ''; pop.style.overflowY = ''
  overlay.classList.add('show'); pop.classList.add('show')
  if (pop.offsetHeight > innerHeight - 40) { pop.style.maxHeight = (innerHeight - 40) + 'px'; pop.style.overflowY = 'auto' }
  pop.style.left = Math.max(8, (innerWidth - pop.offsetWidth) / 2) + 'px'
  pop.style.top = Math.max(20, (innerHeight - pop.offsetHeight) / 2.4) + 'px'
  pop.style.transformOrigin = '50% 30%'
  showOverlay('pop'); scrimS.to(0)
  popG.set({ s: 0.94, o: 0, y: 8 }).to({ s: 1, o: 1, y: 0 })
  novaStagger(pop.querySelectorAll('.wn-row'), { step: 45, y: 6 })
  glassUnder(pop)
  api.do('focusUI')
  api.do('setSetting', 'whatsNewSeen', VERSION)
  pop.onclick = e => { if (e.target.closest('[data-wn="close"]')) closePopover() }
}
window.openWhatsNew = openWhatsNew

// the quiet note after an update: the Update pill reads "Updated to X.Y.Z" for a few seconds, then goes. It never
// covers the page and never opens anything by itself; a click opens What's new.
let upNote = null
function noteUpdated(v) {
  const el = $('#btn-update')
  api.do('setSetting', 'whatsNewSeen', v)
  if (!el || upShown) return   // an even newer update is already waiting: the pill stays the Update button
  const ver = String(v).replace(/(\.0)+$/, '')
  upNote = { t: setTimeout(() => endUpdatedNote(), 7000) }
  el.classList.add('noted')
  el.querySelector('.up-orb').innerHTML = ICONS.check
  el.querySelector('.up-l').textContent = 'Wisp updated'
  el.title = 'Wisp is updated. Click to see what is new'
  setUpdateButton({ show: true, version: ver, note: true })
}
function endUpdatedNote(instant, keep) {
  if (!upNote) return
  clearTimeout(upNote.t); upNote = null
  const el = $('#btn-update')
  const reset = () => { el.classList.remove('noted'); el.querySelector('.up-orb').innerHTML = UP_ARROW; el.querySelector('.up-l').textContent = 'Update'; el.title = 'A new Wisp is ready. Restart to update' }
  if (keep) { reset(); return }
  const still = instant || getMotion() === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches || document.hidden
  if (still) { upShown = true; setUpdateButton({ show: false }); reset(); return }
  if (upSpring) upSpring = null
  const sg = new SpringGroup({ s: 1, o: 1 }, 'calm', x => { el.style.transform = `scale(${x.s.toFixed(4)})`; el.style.opacity = Math.max(0, Math.min(1, x.o)).toFixed(3) })
  sg.to({ s: 0.9, o: 0 }); sg.onRest(() => { if (upNote) return; upShown = true; setUpdateButton({ show: false }); reset() })
}
window.__noteUpdated = noteUpdated


// ---------------------------------------------------------------- Lumen AI: the panel, command bar answers and actions live in ui/ai41.js


// ---------------------------------------------------------------- send to phone (QR)
async function openQR() {
  const q = await api.do('qr')
  if (!q) { toast('Open a web page first'); return }
  openPopover(`<div class="qr-head chero">${heroBits('phone')}<span class="hero-ic">${ICONS.qr}</span><div class="grow"><h3>Open on your phone</h3><div class="sub">Point your phone camera at the code.</div></div></div>
    <div class="qrbox"><img src="${q.img}" alt=""></div>
    <div class="qrurl">${esc(q.url.length > 70 ? q.url.slice(0, 70) + '...' : q.url)}</div>
    <div class="item" data-act="copy"><span class="ri">${ICONS.link}</span><div class="grow">Copy link</div></div>`, $('#urlbar'))
  pop.onclick = e => { if (e.target.closest('[data-act=copy]')) { api.do('copyText', q.url); closePopover(); toast('Link copied') } }
}

// ---------------------------------------------------------------- tab strip: scroll to switch tabs
$('#tablist').addEventListener('wheel', e => {
  if (!TOP || settings.wheelTabs === false) return
  const el = $('#tablist'); if (LAYOUT.total > el.clientWidth + 6) return
  e.preventDefault()
  const now = Date.now(); if (now - (window._wheelAt || 0) < 140) return
  const d = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX
  if (Math.abs(d) < 4) return
  window._wheelAt = now
  const vis = S.tabs.filter(t => !LAYOUT.hidden.has(t.id))
  const i = vis.findIndex(t => t.id === S.activeId)
  const n = vis[Math.max(0, Math.min(vis.length - 1, i + (d > 0 ? 1 : -1)))]
  if (n && n.id !== S.activeId) api.do('switchTab', n.id)
}, { passive: false })


// ---------------------------------------------------------------- translating card
const TR_LANGS = ['en', 'ar', 'ur', 'hi', 'fr', 'es', 'de', 'tr', 'fa', 'zh-CN', 'ja', 'ko', 'ru', 'pt', 'it', 'id']
const TR_GLYPHS = ['A', 'ع', '文', 'Ж', 'あ', 'א', 'क', 'Ω', '한', 'é', 'ก', 'ی']
const native = c => { try { return new Intl.DisplayNames([c], { type: 'language' }).of(c) } catch { return c } }
const english = c => { try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(c) } catch { return c } }
const trCard = $('#trcard')
let trPct = 0
const trFill = new Spring(0, 'jelly', v => {
  const p = Math.max(0, Math.min(100, v))
  // 4.1: the bar grows with scaleX (transform only); data-p keeps the number for tests
  const f = $('#tr-fill'); f.style.transform = `scaleX(${(p / 100).toFixed(4)})`; f.dataset.p = p.toFixed(1)
  $('#tr-pct').textContent = Math.round(Math.min(trPct, p)) + '%'
})
let trHideT = null, trSparkT = null, trInfo = null, trHover = false
$('#tr-ring').innerHTML = TR_GLYPHS.slice(0, 8).map(g => `<span><b>${g}</b></span>`).join('')
// 4.1: the glyphs no longer orbit on a loop. They are scattered across the banner as glossy chips and spring in once,
// staggered (ui/sweep41.css); nothing runs per frame while a page translates.
const TR_SPOTS = [[18, 22, -10], [70, 12, 8], [86, 58, -6], [8, 70, 12], [56, 78, -14], [92, 18, 16], [36, 8, 4], [28, 88, -4]]
function trOrbit(on) {
  if (!on) return
  document.querySelectorAll('#tr-ring span').forEach((el, i) => {
    const [x, y, r] = TR_SPOTS[i % TR_SPOTS.length]
    el.style.left = x + '%'; el.style.top = y + '%'; el.style.setProperty('--r', r + 'deg'); el.style.setProperty('--i', i)
  })
}
function trSparks() {}
// letters scramble through other scripts before settling into the translation
function decode(el, text) {
  const pool = 'abcdefghijklmnopqrstuvwxyzابتعم文字ЖЯあか'
  const n = Math.min(text.length, 90); let f = 0
  clearInterval(el._t)
  el._t = setInterval(() => {
    f++
    const done = Math.floor(f * n / 14)
    el.textContent = text.slice(0, done) + Array.from({ length: Math.max(0, Math.min(n, done + 12) - done) }, () => pool[Math.floor(Math.random() * pool.length)]).join('')
    if (done >= n) { clearInterval(el._t); el.textContent = text }
  }, 32)
}
function trPreview(sample) {
  if (!sample) return
  const pv = $('#tr-preview'); pv.classList.remove('empty')
  pv.classList.add('swap')
  setTimeout(() => {
    const o = $('#tr-orig'), n = $('#tr-new')
    o.textContent = sample[0]; o.dir = 'auto'; n.dir = 'auto'
    pv.classList.remove('swap'); decode(n, sample[1])
  }, 220)
}
function trShow() {
  clearTimeout(trHideT)
  trCard.classList.remove('done', 'err', 'out'); trCard.classList.add('show')
  api.do('overlay', true)
  requestAnimationFrame(() => requestAnimationFrame(() => trCard.classList.add('in')))
  trSparks(true); trOrbit(true)
}
function trHide(delay = 0) {
  clearTimeout(trHideT)
  trHideT = setTimeout(() => {
    if (trHover && delay) return trHide(800)
    trSparks(false); trOrbit(false)
    trCard.classList.add('out')
    setTimeout(() => { trCard.classList.remove('show', 'in', 'out', 'done', 'err'); if (!overlayOpen && !peeking) api.do('overlay', false) }, 380)
  }, delay)
}
trCard.querySelector('.tr-box').addEventListener('mouseenter', () => trHover = true)
trCard.querySelector('.tr-box').addEventListener('mouseleave', () => trHover = false)
trCard.querySelector('.tr-scrim').addEventListener('click', () => { if (trCard.classList.contains('done') || trCard.classList.contains('err')) trHide(0) })
api.on('translating', m => {
  $('#btn-translate').classList.toggle('busy', m.phase === 'start' || m.phase === 'progress')
  if (m.phase === 'start') {
    trInfo = m; trPct = 0
    trFill.set(0); trFill.to(4)
    $('#tr-from').innerHTML = m.fromCode ? `${esc(native(m.fromCode))}${native(m.fromCode) !== m.from ? `<small>${esc(m.from)}</small>` : ''}` : 'Detecting'
    $('#tr-to').innerHTML = `${esc(native(m.toCode))}${native(m.toCode) !== m.to ? `<small>${esc(m.to)}</small>` : ''}`
    $('#tr-title').textContent = 'Translating this page'
    $('#tr-sub').textContent = m.flip ? (m.rtl ? 'The layout will switch to right-to-left' : 'The layout will switch to left-to-right') : 'Hang tight, this only takes a moment'
    $('#tr-count').textContent = 'Reading the page'
    $('#tr-preview').classList.add('empty'); $('#tr-orig').textContent = ''; $('#tr-new').textContent = ''
    const al = $('#tr-always'); al.classList.toggle('can', !!m.fromCode); al.classList.remove('on')
    trShow()
  } else if (m.phase === 'progress') {
    const p = 6 + 88 * (m.total ? m.n / m.total : 0); trPct = p; trFill.to(p)
    $('#tr-count').textContent = m.n ? `${m.n.toLocaleString('en-US')} of ${m.total.toLocaleString('en-US')} phrases` : `Found ${m.total.toLocaleString('en-US')} phrases`
    trPreview(m.sample)
  } else if (m.phase === 'done') {
    trPct = 100; trFill.to(100)
    $('#tr-title').textContent = 'Translated to ' + m.to
    $('#tr-sub').textContent = `${m.count.toLocaleString('en-US')} phrases in ${(m.ms / 1000).toFixed(1)} seconds` + (m.flip ? (m.rtl ? ', now right-to-left' : ', now left-to-right') : '')
    $('#tr-count').textContent = ''
    const al = $('#tr-always'); al.textContent = m.always ? `Always translating ${m.from}` : `Always translate ${m.from}`; al.classList.toggle('on', !!m.always)
    trCard.classList.add('done'); trSparks(false); trConfetti()
    trHide(2600)
  } else if (m.phase === 'error') {
    trCard.classList.add('err'); trSparks(false)
    $('#tr-title').textContent = 'Could not translate'
    $('#tr-sub').textContent = m.text || ''
    $('#tr-count').textContent = ''
    trHide(2400)
  } else if (m.phase === 'cancelled') trHide(0)
  else if (m.phase === 'original') toast('Showing the original page')
})
$('#tr-cancel').onclick = () => { api.do('translateCancel'); trHide(0) }
$('#tr-orig-btn').onclick = () => { trHide(0); api.do('translate') }
$('#tr-always').onclick = () => {
  if (!trInfo || !trInfo.fromCode) return
  const on = !$('#tr-always').classList.contains('on')
  api.do('alwaysTranslate', trInfo.fromCode, on)
  $('#tr-always').classList.toggle('on', on)
  $('#tr-always').textContent = on ? `Always translating ${trInfo.from}` : `Always translate ${trInfo.from}`
  trHide(1200)
}

// ---------------------------------------------------------------- "translate this page?" popup
const taEl = $('#trask')
let taCur = null, taTimerSpring = null, taT = null
const taG = new SpringGroup({ y: -30, o: 0, s: 0.92 }, 'jelly', v => { taEl.style.transform = `translateY(${v.y}px) scale(${v.s})`; taEl.style.opacity = Math.max(0, Math.min(1, v.o)) })
function taAnswer(ans) {
  if (!taCur) return
  api.do('prompt', taCur.id, ans)
  taCur = null; clearTimeout(taT)
  taG.to({ y: -24, o: 0, s: 0.94 })
  taG.onRest(() => { if (!taCur) { taEl.classList.remove('show'); if (!overlayOpen && !peeking && !trCard.classList.contains('show')) api.do('overlay', false) } })
}
api.on('trask', p => {
  if (taCur) taAnswer({ allow: false })
  taCur = p
  $('#ta-wm').textContent = $('#ta-glyph').textContent = ({ ar: '\u0639', fa: '\u0641', ur: '\u0627\u0631', he: '\u05d0', ru: '\u0416', zh: '\u6587', ja: '\u3042', ko: '\ud55c', hi: '\u0915', el: '\u03a9', th: '\u0e01' })[String(p.from).split('-')[0]] || native(p.from).slice(0, 1).toUpperCase() || 'A'
  $('#ta-title').textContent = `Translate this page to ${p.toName}?`
  $('#ta-sub').innerHTML = `It looks like it is written in ${esc(p.fromName)}${native(p.from) !== p.fromName ? ` <span dir="auto">(${esc(native(p.from))})</span>` : ''}.`
  $('#ta-always').checked = false
  $('#ta-always-l').textContent = `Always translate ${p.fromName}`
  $('#ta-never').textContent = `Never for ${p.fromName}`
  const r = $('#content-shadow').getBoundingClientRect()
  taEl.style.top = (r.top + 14) + 'px'
  taEl.style.left = (r.left + r.width / 2) + 'px'; taEl.style.marginLeft = '-250px'
  taEl.classList.add('show')
  api.do('overlay', true, true)   // quiet: the page keeps keyboard focus
  taG.set({ y: -40, o: 0, s: 0.9 }); taG.to({ y: 0, o: 1, s: 1 })
  // gives up on its own after 10 seconds, like Not now
  const bar = $('#ta-timer'); bar.style.transition = 'none'; bar.style.transform = 'scaleX(1)'
  requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.transition = 'transform 10s linear'; bar.style.transform = 'scaleX(0)' }))
  clearTimeout(taT); taT = setTimeout(() => taAnswer({ allow: false }), 10000)
})
taEl.addEventListener('mouseenter', () => { if (!taCur) return; clearTimeout(taT); const b = $('#ta-timer'); b.style.transition = 'transform .3s'; b.style.transform = 'scaleX(1)' })
taEl.addEventListener('mouseleave', () => { if (!taCur) return; const b = $('#ta-timer'); b.style.transition = 'transform 8s linear'; b.style.transform = 'scaleX(0)'; clearTimeout(taT); taT = setTimeout(() => taAnswer({ allow: false }), 8000) })
$('#ta-yes').onclick = () => taAnswer({ allow: true, always: $('#ta-always').checked })
$('#ta-no').onclick = () => taAnswer({ allow: false })
$('#ta-never').onclick = () => taAnswer({ allow: false, never: true })
// the popup sits over the page, so anything you do outside it (click, scroll) puts it away at once
document.addEventListener('pointerdown', e => { if (taCur && !e.target.closest('#trask') && !overlayOpen && !tgOpen && !trCard.classList.contains('show')) taAnswer({ allow: false }) }, true)
document.addEventListener('wheel', e => { if (taCur && !e.target.closest('#trask') && !overlayOpen && !tgOpen) taAnswer({ allow: false }) }, { capture: true, passive: true })

// ---------------------------------------------------------------- translate button and menu
setIcon('#btn-translate', 'translate')
async function openTranslateMenu() {
  const st = await api.do('translateLangs') || {}
  if (!st.web) { toast('Open a web page to translate it'); return }
  const cur = st.to
  const fromName = st.from ? english(st.from) : ''
  openPopover(`<div class="trm-head chero">${heroBits('globe')}<span class="ic">${ICONS.translate}</span><div class="grow"><div style="font-weight:650">Translate</div><div class="small">${st.from ? `This page is in ${esc(fromName)}` : 'Detecting the language'}</div></div></div>
    ${st.translated ? `<button class="trm-go orig" data-tr="orig">Show the original</button>` : `<button class="trm-go" data-tr="go">Translate to ${esc(english(cur))}</button>`}
    <div class="small" style="padding:4px 6px 2px">Or pick a language</div>
    <div class="trm-langs">${TR_LANGS.map(c => `<button data-to="${c}" class="${c === cur ? 'cur' : ''}"><span dir="auto">${esc(native(c))}</span><small>${esc(english(c))}</small></button>`).join('')}</div>
    ${st.from ? `<div class="sep"></div><div class="item" data-tr="always"><span class="ri">${ICONS.translate}</span><div class="grow">Always translate ${esc(fromName)}</div><label class="switch sm"><input type="checkbox" ${st.always ? 'checked' : ''} tabindex="-1"><span></span></label></div>` : ''}`, $('#btn-translate'))
  pop.onclick = e => {
    const b = e.target.closest('[data-tr], [data-to]'); if (!b) return
    if (b.dataset.tr === 'always') { const cb = b.querySelector('input'); cb.checked = !cb.checked; api.do('alwaysTranslate', st.from, cb.checked); return }
    closePopover(true)
    if (b.dataset.tr === 'orig' || b.dataset.tr === 'go') api.do('translate')
    else if (b.dataset.to) api.do('translateTo', b.dataset.to)
  }
}
$('#btn-translate').onclick = openTranslateMenu


// ---------------------------------------------------------------- page loading bar
// a thin glowing bar above the page: jumps in, creeps toward the end while the page loads, then sweeps out
let lbP = 0, lbOn = false, lbTab = null, lbRaf = 0, lbDoneT = 0
const lbEl = $('#loadbar'), lbFill = $('#loadbar i')
function lbFrame() {
  if (lbOn) { lbP += (0.9 - lbP) * 0.018; lbRaf = requestAnimationFrame(lbFrame) }
  lbFill.style.transform = `scaleX(${lbP})`
}
function updateLoadbar() {
  const a = activeTab(), loading = !!(a && a.loading && !/^lumen:/.test(a.url || ''))
  if (a && a.id !== lbTab) { lbTab = a.id; if (!loading) { lbOn = false; cancelAnimationFrame(lbRaf); lbEl.classList.remove('show'); lbP = 0; lbFill.style.transform = 'scaleX(0)'; return } }
  if (loading && !lbOn) {
    clearTimeout(lbDoneT); lbOn = true; lbP = Math.max(0.12, lbP > 0.95 ? 0.12 : lbP)
    lbEl.classList.remove('done'); lbEl.classList.add('show')
    cancelAnimationFrame(lbRaf); lbRaf = requestAnimationFrame(lbFrame)
  } else if (!loading && lbOn) {
    lbOn = false; cancelAnimationFrame(lbRaf)
    lbP = 1; lbFill.style.transform = 'scaleX(1)'; lbEl.classList.add('done')
    lbDoneT = setTimeout(() => { lbEl.classList.remove('show', 'done'); lbP = 0; lbFill.style.transform = 'scaleX(0)' }, 420)
  }
}

// ---------------------------------------------------------------- tab hover preview
const tcEl = $('#tabcard')
const tcG = new SpringGroup({ o: 0, y: -6, s: 0.96 }, 'jelly', v => { tcEl.style.opacity = Math.max(0, Math.min(1, v.o)); tcEl.style.transform = `translateY(${v.y}px) scale(${v.s})` })
let tcT = null, tcFor = null, tcShown = false, tcHideT = null
// 4.4.24: the card raises the chrome over the page quietly. Whatever else is up, the chrome must drop back under the
// page the moment nothing needs it any more, or macOS keeps showing stale frames of the card and of the last page.
function overlayBusy() {
  return !!(overlayOpen || peeking || tcShown || tgOpen || taCur || trCard.classList.contains('show') || (window.Tips && Tips.raised()))
}
function releaseOverlay() { if (!overlayBusy()) api.do('overlay', false) }
function tcHide() {
  clearTimeout(tcT); tcFor = null
  if (!tcShown && !tcEl.classList.contains('show')) return
  tcShown = false
  tcG.to({ o: 0, y: -6, s: 0.96 })
  clearTimeout(tcHideT)
  tcHideT = setTimeout(() => {
    if (tcShown) return
    tcEl.classList.remove('show'); tcG.set({ o: 0, y: -6, s: 0.96 })
    releaseOverlay()
    // watchdog: whatever was still up a moment ago, check once more that the chrome went back under the page
    tcHideT = setTimeout(() => { if (!tcShown) releaseOverlay() }, 700)
  }, 220)
}
async function tcShow(id, el) {
  const t = S.tabs.find(x => x.id === id); if (!t || (drag && drag.active)) return
  tcFor = id
  tcEl.querySelector('.tc-title').textContent = titleOf(t)
  let host = ''; try { host = new URL(t.url).hostname.replace(/^www\./, '') } catch { host = t.url }
  tcEl.querySelector('.tc-host span').textContent = /^lumen:/.test(t.url || '') ? 'Wisp' : host
  const fav = tcEl.querySelector('.tc-fav'); fav.onerror = () => { fav.style.display = 'none' }; fav.style.display = t.favicon ? '' : 'none'; if (t.favicon) fav.src = t.favicon
  tcEl.querySelector('.tc-meta').textContent = t.asleep ? (S.memFreed >= 1e6 ? `Resting. Wisp freed ${fmtMem(S.memFreed)} by resting tabs` : 'Resting to save memory') : t.audible && !t.muted ? 'Playing sound' : t.muted ? 'Muted' : t.loading ? 'Loading' : ''
  const img = tcEl.querySelector('.tc-thumb img'); tcEl.classList.add('nothumb'); img.removeAttribute('src')
  const r = el.getBoundingClientRect()
  if (TOP) { tcEl.style.left = Math.max(8, Math.min(innerWidth - 268, r.left)) + 'px'; tcEl.style.top = (r.bottom + 8) + 'px' }
  else { tcEl.style.left = (r.right + 10) + 'px'; tcEl.style.top = Math.max(8, Math.min(innerHeight - 220, r.top - 6)) + 'px' }
  clearTimeout(tcHideT)
  if (!overlayOpen && !peeking) api.do('overlay', true, true)
  tcEl.classList.add('show'); tcShown = true
  tcG.to({ o: 1, y: 0, s: 1 })
  if (id !== S.activeId || true) {
    const data = await api.do('tabThumb', id).catch(() => null)
    if (tcFor === id && data) { img.src = data; tcEl.classList.remove('nothumb') }
  }
}
tabsEl.addEventListener('pointerover', e => {
  const el = e.target.closest('.tab'); if (!el || !el.dataset.id) return
  const id = +el.dataset.id
  if (tcFor === id) return
  clearTimeout(tcT)
  if (tcShown) { tcShow(id, el); return }
  tcFor = null
  tcT = setTimeout(() => { if (el.matches(':hover')) tcShow(id, el) }, 650)
})
tabsEl.addEventListener('pointerleave', tcHide)
tabsEl.addEventListener('pointerdown', tcHide)
window.addEventListener('blur', tcHide)
// the window-drag gaps around the tabs swallow pointerleave on macOS: any pointer over the chrome or the raised
// chrome outside the tabs, the pointer leaving the window, the tabs scrolling or another tab becoming active all put
// the card away
document.addEventListener('pointerover', e => { if (tcShown && !(e.target && e.target.closest && e.target.closest('#tabs'))) tcHide() }, true)
document.documentElement.addEventListener('pointerleave', tcHide)
$('#tablist').addEventListener('scroll', tcHide, { passive: true })
tabsEl.addEventListener('scroll', tcHide, { passive: true })
document.addEventListener('wheel', e => { if (tcShown) tcHide() }, { capture: true, passive: true })
let tcActive = null
api.on('state', s => { if (tcActive !== null && s.activeId !== tcActive && (tcShown || tcEl.classList.contains('show'))) tcHide(); tcActive = s.activeId })

// glyph confetti bursting out of the check when a translation finishes
function trConfetti() {
  const st = $('#trcard .tr-stage')
  for (let i = 0; i < 26; i++) {
    const s = document.createElement('span'); s.className = 'tr-conf'
    s.textContent = TR_GLYPHS[i % TR_GLYPHS.length]
    const a = Math.random() * Math.PI * 2, d = 70 + Math.random() * 110
    s.style.setProperty('--dx', Math.cos(a) * d + 'px'); s.style.setProperty('--dy', Math.sin(a) * d - 20 + 'px')
    s.style.setProperty('--rot', (Math.random() * 300 - 150) + 'deg')
    s.style.color = ['#ffffff', '#ffe066', '#b6fff0', '#ffd1ec', '#c9b8ff'][i % 5]
    s.style.animationDelay = (Math.random() * 0.12) + 's'
    st.appendChild(s); setTimeout(() => s.remove(), 1400)
  }
}


// ---------------------------------------------------------------- nav width, so the address bar can sit beside the nav buttons while tabs use the full width
new ResizeObserver(() => { document.documentElement.style.setProperty('--navw', $('.navbtns').offsetWidth + 'px'); queueLayout() }).observe($('.navbtns'))

// ---------------------------------------------------------------- tab overview: every tab as a live card
let tgOpen = false, tgThumbs = new Map()
const tgEl = $('#tabgrid'), tgQ = $('#tg-q')
$('#tg-ic').innerHTML = ICONS.search
function tgRender() {
  const q = tgQ.value.trim().toLowerCase()
  const list = S.tabs.filter(t => !q || (titleOf(t) + ' ' + (t.url || '')).toLowerCase().includes(q))
  $('#tg-count').textContent = `${list.length} ${list.length === 1 ? 'tab' : 'tabs'}`
  $('#tg-list').innerHTML = list.map((t, i) => {
    let host = ''; try { host = new URL(t.url).hostname.replace(/^www\./, '') } catch {}
    const g = t.group && groupOf(t.group), th = tgThumbs.get(t.id)
    return `<div class="tg-card ${t.id === S.activeId ? 'cur' : ''}" data-id="${t.id}" style="animation-delay:${Math.min(i, 14) * 22}ms">
      <div class="tg-thumb">${th ? `<img src="${th}" alt="">` : `<div class="tg-ph">${favHTML(t)}</div>`}<button class="tg-x" title="Close tab">${ICONS.close}</button>${t.audible && !t.muted ? '<span class="tg-badge">Playing</span>' : t.asleep ? '<span class="tg-badge dim">Asleep</span>' : ''}</div>
      <div class="tg-meta"><span class="tg-fav">${favHTML(t)}</span><div class="grow"><div class="tg-title">${esc(titleOf(t))}</div><div class="tg-host">${g ? `<i style="background:${GROUP_COLORS[g.color] || g.color}"></i>${esc(g.name)}  ` : ''}${esc(/^lumen:/.test(t.url || '') ? 'Wisp' : host)}</div></div></div></div>`
  }).join('') || `<div class="tg-empty"><span class="tge-orb">${ICONS.search}</span><b>No tabs match</b><span>Try another word, or press Esc to go back.</span></div>`
}
async function openTabGrid() {
  if (tgOpen) return
  if (overlayOpen === 'cmd') closeCmd(true); else if (overlayOpen) closePopover(true)
  tcHide(); tgOpen = true; tgQ.value = ''
  tgRender(); tgEl.classList.add('show'); api.do('overlay', true)
  if (window.LumenGlide) { const g = LumenGlide.track($('#tg-list'), '.tg-card', { cls: 'tg', pad: 4 }); if (g) g.hide() }   // 4.6.2: the selection glides
  requestAnimationFrame(() => { tgEl.classList.add('in'); tgQ.focus() })
  for (const t of S.tabs) api.do('tabThumb', t.id).then(d => { if (!d || !tgOpen) return; tgThumbs.set(t.id, d); const c = tgEl.querySelector(`.tg-card[data-id="${t.id}"] .tg-thumb`); const ph = c && c.querySelector('.tg-ph'); if (ph) ph.outerHTML = `<img src="${d}" alt="">` }).catch(() => {})
}
function closeTabGrid() {
  if (!tgOpen) return
  tgOpen = false; tgEl.classList.remove('in')
  setTimeout(() => { if (!tgOpen) { tgEl.classList.remove('show'); if (!overlayOpen && !peeking) api.do('overlay', false) } }, 200)
}
tgQ.addEventListener('input', tgRender)
tgEl.addEventListener('keydown', e => { if (e.key === 'Escape') closeTabGrid(); else if (e.key === 'Enter') { const c = tgEl.querySelector('.tg-card'); if (c) c.click() } })
$('#tg-close').onclick = closeTabGrid
tgEl.querySelector('.tg-scrim').onclick = closeTabGrid
$('#tg-list').addEventListener('click', e => {
  if (e.target === e.currentTarget) return closeTabGrid()
  const c = e.target.closest('.tg-card'); if (!c) return
  const id = +c.dataset.id
  if (e.target.closest('.tg-x')) { tgThumbs.delete(id); api.do('close', id); return }
  api.do('switchTab', id); closeTabGrid()
})
api.on('state', () => { if (tgOpen) { if (!S.tabs.length) closeTabGrid(); else tgRender() } })


// ---------------------------------------------------------------- interface sounds (off by default, Settings, Appearance)
let sfxCtx = null, sfxPrev = null
function sfx(kind) {
  if (!settings.uiSounds) return
  try {
    // the tab pops share the one context ui/sounds.js makes on the first gesture (never at load)
    sfxCtx = window.LumenSounds && LumenSounds.context; if (!sfxCtx) return
    const t = sfxCtx.currentTime, o = sfxCtx.createOscillator(), g = sfxCtx.createGain()
    const [f0, f1, dur, vol] = kind === 'open' ? [420, 760, 0.11, 0.05] : kind === 'close' ? [520, 260, 0.12, 0.045] : [640, 700, 0.05, 0.025]
    o.type = 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur)
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.05)
    o.connect(g).connect(sfxCtx.destination); o.start(t); o.stop(t + dur + 0.08)
  } catch {}
}
// 4.6.1: a soft tick when the pointer comes onto a flow control, a soft tock when you press a control (ui/sounds.js)
LumenSounds.init({ enabled: () => !!settings.uiSounds,
  hover: '.ib, .newtab, .tab, .popover .item, .res, .qa, .tg-close, .ta-btn, .tr-btn, .trm-go, .mm-tile, .clip, .bm, .pin, .update, .prompt .btn, .popover .btn, .np-main, #toast button',
  press: 'button, .ib, .tab, .pin, .bm, .popover .item, .res, .qa, .clip, .mm-tile, .tg-card, .np-main, [role=button]', toggle: 'input[type=checkbox]' })
api.on('state', s => {
  const cur = { n: s.tabs.length, a: s.activeId }
  if (sfxPrev) { if (cur.n > sfxPrev.n) sfx('open'); else if (cur.n < sfxPrev.n) sfx('close'); else if (cur.a !== sfxPrev.a) sfx('switch') }
  sfxPrev = cur
})


// ---------------------------------------------------------------- bookmarks bar (tabs-on-top layout)
let bmItems = [], bmT = 0
let bmSig = ''
function bmRender() {
  const el = $('#bmbar'), on = settings.bookmarksBar !== false && TOP && bmItems.length > 0 && !INCOGNITO
  el.classList.toggle('show', on)
  if (!on) { el.innerHTML = ''; bmSig = ''; return }
  // nothing changed (same bookmarks, same width): keep the bar as it is, no rebuild and no measuring
  const sig = el.clientWidth + '\n' + bmItems.map(b => b.url + '\t' + (b.title || '')).join('\n')
  if (sig === bmSig && el.firstChild) return
  bmSig = sig
  el.innerHTML = bmItems.map((b, i) => `<button class="bm" data-i="${i}" title="${esc(b.url)}">${lazyFav({ url: b.url, favicon: (() => { try { return new URL(b.url).origin + '/favicon.ico' } catch { return '' } })() })}<span>${esc(b.title || hostOf(b.url))}</span></button>`).join('') + `<button class="bm more" id="bm-more" title="All bookmarks">${ICONS.more}</button>`
  // hide chips that do not fit; they stay reachable from the menu at the end
  const more = $('#bm-more'), limit = el.clientWidth - 40; let hidden = 0
  for (const c of el.querySelectorAll('.bm:not(.more)')) { const over = c.offsetLeft + c.offsetWidth > limit; c.style.display = over ? 'none' : ''; if (over) hidden++ }
  more.style.display = hidden ? '' : 'none'
}
async function bmLoad() { try { bmItems = await api.do('bmList') || [] } catch { bmItems = [] } bmRender() }
$('#bmbar').addEventListener('click', e => {
  const c = e.target.closest('.bm'); if (!c) return
  if (c.id === 'bm-more') {
    openPopover(`<h3>Bookmarks</h3><div class="sub">${bmItems.length} saved</div><div class="bm-list" style="max-height:420px;overflow:auto">${bmItems.map((b, i) => `<div class="item" data-bm="${i}"><span class="ri">${lazyFav({ url: b.url, favicon: (() => { try { return new URL(b.url).origin + '/favicon.ico' } catch { return '' } })() })}</span><div class="grow">${esc(b.title || hostOf(b.url))}<div class="small">${esc(hostOf(b.url))}</div></div></div>`).join('')}</div>`, c, { wide: true })
    pop.onclick = ev => { const it = ev.target.closest('[data-bm]'); if (it) { closePopover(true); api.do('navigate', bmItems[+it.dataset.bm].url, ev.metaKey || ev.ctrlKey) } }
    return
  }
  api.do('navigate', bmItems[+c.dataset.i].url, e.metaKey || e.ctrlKey)
})
$('#bmbar').addEventListener('auxclick', e => { const c = e.target.closest('.bm[data-i]'); if (c && e.button === 1) api.do('navigate', bmItems[+c.dataset.i].url, true) })
$('#bmbar').addEventListener('contextmenu', e => {
  const c = e.target.closest('.bm[data-i]'); if (!c) return
  e.preventDefault(); const b = bmItems[+c.dataset.i]
  openPopover(`<div class="mini-head">${esc(b.title || hostOf(b.url))}</div><div class="item" data-a="open"><span class="ri">${ICONS.plus}</span><div class="grow">Open in new tab</div></div><div class="item danger" data-a="rm"><span class="ri">${ICONS.trash}</span><div class="grow">Remove bookmark</div></div>`, c, { mini: true })
  pop.onclick = ev => { const it = ev.target.closest('[data-a]'); if (!it) return; closePopover(true); if (it.dataset.a === 'open') api.do('navigate', b.url, true); else api.do('bmRemove', b.url).then(bmLoad) }
})
// the list is fetched again only when the bookmarks changed (the state carries a revision), not on every state
let bmRev = null
api.on('state', s => { if (s.bmRev === bmRev) return; bmRev = s.bmRev; clearTimeout(bmT); bmT = setTimeout(bmLoad, 250) })
api.on('settings', () => setTimeout(bmRender, 50))
window.addEventListener('resize', () => { clearTimeout(bmT); bmT = setTimeout(bmRender, 120) })
bmLoad()

// ---------------------------------------------------------------- tooltips, drawn by Lumen (4.0)
// Every title= in the chrome becomes a Nova tooltip: a small glass label with the shortcut in keycaps. The system
// tooltip never shows (the title moves to data-tip as soon as it is set). It waits a moment before it appears, then
// springs in; moving to the next button while one is up shows the next one at once. Still under Motion Off.
var Tips = window.Tips = (() => {
  const tip = document.createElement('div'); tip.id = 'tip'; tip.setAttribute('role', 'tooltip')
  document.body.appendChild(tip)
  let tipX = 0, tipY = 0, cur = null, showT = 0, hideT = 0, warmUntil = 0, raised = false, shown = false
  const g = new SpringGroup({ o: 0, y: -4, s: 0.94 }, 'jelly', v => { tip.style.opacity = Math.max(0, Math.min(1, v.o)); tip.style.transform = `translate(${tipX}px, ${tipY + v.y}px) scale(${v.s})` })
  const KEYWORD = /^(cmd|ctrl|shift|opt|alt|option|esc|enter|tab|space|[a-z0-9]|[\[\]\\,./`=+-]|f\d+|up|down|left|right)$/i
  const MAC = { cmd: '⌘', ctrl: '⌃', shift: '⇧', opt: '⌥', alt: '⌥', option: '⌥' }
  const WIN = { cmd: 'Ctrl', ctrl: 'Ctrl', shift: 'Shift', opt: 'Alt', alt: 'Alt', option: 'Alt' }
  const NAMED = { esc: 'esc', enter: 'Enter', tab: 'Tab', space: 'Space', up: '↑', down: '↓', left: '←', right: '→' }
  // "Hide sidebar (Shift+Cmd+S)" -> { text: 'Hide sidebar', keys: ['⇧', '⌘', 'S'] }
  function parse(s) {
    const m = String(s || '').match(/^(.*?)\s*\(([^()]+)\)\s*$/)
    if (m) {
      const parts = m[2].trim().split(/[+\s]+/).filter(Boolean)
      if (parts.length && parts.length <= 5 && parts.every(p => KEYWORD.test(p)) && parts.some(p => /^(cmd|ctrl|shift|opt|alt|option|esc|enter|tab|space)$/i.test(p))) return { text: m[1], keys: LKeys.list(parts.map(p => NAMED[p.toLowerCase()] || p)) }
    }
    return { text: String(s || ''), keys: [] }
  }
  function key(p) {
    const l = p.toLowerCase()
    if (NAMED[l]) return NAMED[l]
    if ((IS_MAC ? MAC : WIN)[l]) return (IS_MAC ? MAC : WIN)[l]
    return p.length === 1 ? p.toUpperCase() : p
  }
  // move a title into data-tip so the system never draws it; screen readers keep the words
  function adopt(el) {
    const t = el.getAttribute('title'); if (t == null) return
    el.removeAttribute('title')
    if (!t) { delete el.dataset.tip; return }
    el.dataset.tip = t
    if (!el.hasAttribute('aria-label') && !(el.textContent || '').trim()) el.setAttribute('aria-label', parse(t).text)
    if (cur === el && shown) fill(el)
  }
  function scan(root) { if (root.nodeType !== 1) return; if (root.hasAttribute('title')) adopt(root); root.querySelectorAll('[title]').forEach(adopt) }
  new MutationObserver(list => { for (const m of list) { if (m.type === 'attributes') adopt(m.target); else m.addedNodes.forEach(scan) } })
    .observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['title'] })
  scan(document.body)

  function fill(el) {
    const { text, keys } = parse(el.dataset.tip)
    tip.innerHTML = `<i class="ar"></i><span class="tp-t"></span>${keys.length ? `<span class="tp-k">${keys.map(k => `<kbd>${esc(k)}</kbd>`).join('')}</span>` : ''}`
    tip.querySelector('.tp-t').textContent = text
    tip.classList.toggle('nokeys', !keys.length)
  }
  // a tab already shows its own preview card, so the tab itself gets no tooltip (its buttons still do)
  const skip = el => el.classList.contains('tab') || (el.id === 'btn-newtab' && !TOP) || !document.contains(el)
  function place(el) {
    const r = el.getBoundingClientRect(), W = innerWidth, H = innerHeight
    tip.classList.add('show'); tip.style.transform = 'none'
    const w = tip.offsetWidth, h = tip.offsetHeight
    let below = r.bottom + 8 + h <= H - 6
    if (el.closest('.bottombar')) below = false
    let x = Math.round(Math.max(6, Math.min(W - w - 6, r.left + r.width / 2 - w / 2)))
    let y = Math.round(below ? r.bottom + 8 : r.top - h - 8)
    if (y < 4) { y = Math.round(r.bottom + 8); below = true }
    tipX = x; tipY = y
    tip.classList.toggle('below', below); tip.classList.toggle('above', !below)
    tip.style.setProperty('--ax', Math.round(Math.max(12, Math.min(w - 12, r.left + r.width / 2 - x))) + 'px')
    tip.style.transformOrigin = `${Math.round(r.left + r.width / 2 - x)}px ${below ? 0 : h}px`
    // over the page the chrome is behind the web view: raise it quietly (no focus change) while the tooltip is up
    const overPage = pageRect && !(y + h < pageRect.y || y > pageRect.y + pageRect.height || x + w < pageRect.x || x > pageRect.x + pageRect.width)
    if (overPage && !overlayOpen && !peeking && !raised) { raised = true; api.do('overlay', true, true) }
    return below
  }
  function show(el) {
    if (!el || skip(el) || !el.dataset.tip) return
    cur = el; fill(el)
    const below = place(el)
    clearTimeout(hideT)
    if (shown) { g.to({ o: 1, y: 0, s: 1 }); return }
    shown = true
    g.set({ o: 0, y: below ? -5 : 5, s: 0.92 }).to({ o: 1, y: 0, s: 1 })
  }
  function hide(now) {
    clearTimeout(showT)
    if (!shown) { cur = null; return }
    shown = false; cur = null; warmUntil = Date.now() + 700
    const done = () => {
      if (shown) return
      tip.classList.remove('show')
      if (raised) { raised = false; releaseOverlay() }
    }
    if (now || getMotion() === 'off') { g.set({ o: 0 }); done(); return }
    g.to({ o: 0, y: tip.classList.contains('below') ? -3 : 3, s: 0.96 })
    clearTimeout(hideT); hideT = setTimeout(done, 160)
  }
  document.addEventListener('pointerover', e => {
    const el = e.target.closest && e.target.closest('[data-tip]')
    if (el === cur) return
    if (!el || skip(el)) { if (cur || shown) hide(); return }
    clearTimeout(showT)
    if (e.buttons) return
    if (shown || Date.now() < warmUntil) { show(el); return }
    cur = el
    showT = setTimeout(() => { if (cur === el && el.matches(':hover')) show(el) }, 520)
  }, true)
  document.addEventListener('pointerdown', () => hide(true), true)
  document.addEventListener('keydown', () => hide(true), true)
  document.addEventListener('wheel', () => hide(true), { capture: true, passive: true })
  document.documentElement.addEventListener('pointerleave', () => hide())
  addEventListener('blur', () => hide(true))
  return { hide, parse, el: tip, raised: () => raised }
})()

// 4.5 Maison: the flow hover. A circle of a second colour grows from where the pointer came in and leaves where it
// went out (ui/maison45.css draws it with transform only); this just tells it where. One passive listener, no layout
// reads while the pointer moves inside an element.
;(() => {
  const FLOW = '.ib, .newtab, .tab, .popover .item, .res, .qa, .tg-close, .ta-btn, .tr-btn, .trm-go, .mm-tile, .clip, .bm, .pin, .update, .prompt .btn, .popover .btn, .np-main, #toast button, #aipanel .ai-chip, #aipanel .a4-sug, .capdot'
  const at = e => {
    const t = e.target && e.target.closest ? e.target.closest(FLOW) : null
    if (!t || (e.relatedTarget && t.contains(e.relatedTarget))) return
    const r = t.getBoundingClientRect()
    t.style.setProperty('--fx', Math.round(e.clientX - r.left) + 'px'); t.style.setProperty('--fy', Math.round(e.clientY - r.top) + 'px')
  }
  document.addEventListener('pointerover', at, { passive: true })
  document.addEventListener('pointerout', at, { passive: true })
})()

// 4.7.5: may Lumen reload this chrome in place onto a newer live UI bundle right now (src/main.js liveApply)? Not while
// anything is open or under way in it: the command bar, a popover or sheet, a peek, the find bar, a prompt waiting
// for an answer, a toast with an action (Undo), the "Updated to" note, a tab being dragged, or text being typed.
window.__liveBusy = () => {
  const a = document.activeElement
  const typing = !!(a && a !== document.body && (a.isContentEditable || /^(INPUT|TEXTAREA)$/.test(a.tagName)) && String(a.value || a.textContent || '').length)
  return !!(overlayOpen || peeking || peekOpen || findOpen || drag || upNote || typing ||
    cmd.classList.contains('show') || pop.classList.contains('show') || toastEl.classList.contains('act') ||
    promptsEl.querySelector('.prompt') || trCard.classList.contains('show') || taEl.classList.contains('show') ||
    document.querySelector('.dragging'))
}

// ---------------------------------------------------------------- Wisp: Spaces, Split View, Picture in Picture,
// little windows and Handoff (the chrome's side; src/main.js keeps the state)
const fmtMem = b => b >= 1e9 ? (b / 1e9).toFixed(1).replace(/\.0$/, '') + ' GB' : Math.round(b / 1e6) + ' MB'
const isDark = () => matchMedia('(prefers-color-scheme: dark)').matches
// a space's colour paints the window's accent while it is in front ('' = your own accent)
// a very dark accent (Graphite and the like) made every selected button and switch a black blob in dark mode:
// in dark mode the accent is lifted to a readable lightness, same hue
function liftAccent(hex, dark) {
  if (!dark || !/^#[0-9a-f]{6}$/i.test(hex || '')) return hex
  const n = parseInt(hex.slice(1), 16), r = (n >> 16) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2
  if (l >= 0.5) return hex
  const d = mx - mn, s = d ? d / (1 - Math.abs(2 * l - 1)) : 0
  let h = 0
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
  h = (h * 60 + 360) % 360
  const L = 0.52, S = Math.min(1, s < 0.12 ? s + 0.06 : Math.max(s, 0.55)), c = (1 - Math.abs(2 * L - 1)) * S, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = L - c / 2
  const [R, G, B] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x]
  return '#' + [R, G, B].map(v => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('')
}
function paintAccent() {
  const a = liftAccent((S && S.spaceAccent) || settings.accent || '#7c3aed', isDark()), st = document.documentElement.style
  if (st.getPropertyValue('--accent').trim() !== a) st.setProperty('--accent', a)
  document.body.classList.toggle('spacetint', !!(S && S.spaceAccent))
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { try { paintAccent() } catch {} })

// ---- the space switcher: one icon per space (the space's colour), the one in front with its name; hidden until
// there is more than one space, so nothing changes until you add one
const spacesEl = $('#spaces')
let spSig = '', spPrev = null
function renderSpaces() {
  const list = (S && S.spaces) || []
  const show = list.length > 1 && !LITTLE && !INCOGNITO
  document.body.classList.toggle('hasspaces', show)
  if (spacesEl.querySelector('[contenteditable]')) return   // being renamed: leave it be
  const sig = show ? JSON.stringify([list.map(x => [x.id, x.name, x.icon]), S.spaceId, isDark()]) : ''
  if (sig === spSig) return
  spSig = sig
  if (!show) { spacesEl.textContent = ''; spPrev = null; return }
  const opt = IS_MAC ? 'Ctrl Option' : 'Ctrl Alt'
  spacesEl.innerHTML = list.map((x, i) => `<button class="space${x.id === S.spaceId ? ' on' : ''}" role="tab" aria-selected="${x.id === S.spaceId}" data-id="${esc(x.id)}" title="${esc(x.name)}${i < 9 ? ` (${opt} ${i + 1})` : ''}"><img src="../pages/icons/${esc(x.icon)}-${isDark() ? 'dark' : 'light'}.png" alt=""><span class="sp-n">${esc(x.name)}</span></button>`).join('') +
    `<button class="space add" id="space-add" title="New space" aria-label="New space">${ICONS.plus}</button>`
  const on = spacesEl.querySelector('.space.on')
  if (on && spPrev && spPrev !== S.spaceId && getMotion() !== 'off') requestAnimationFrame(() => Jelly.kick && Jelly.kick(on, 0.6, 0.4))
  spPrev = S.spaceId
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { spSig = ''; renderSpaces() })
spacesEl.addEventListener('click', e => {
  const b = e.target.closest('.space'); if (!b || b.querySelector('[contenteditable]')) return
  if (b.id === 'space-add') { api.do('spaceNew', '', null); return }
  if (b.dataset.id !== S.spaceId) api.do('spaceSwitch', b.dataset.id)
})
spacesEl.addEventListener('contextmenu', e => { const b = e.target.closest('.space[data-id]'); if (!b) return; e.preventDefault(); const r = b.getBoundingClientRect(); api.do('spaceMenu', b.dataset.id, { x: Math.round(r.left), y: Math.round(r.bottom + 6) }) })
spacesEl.addEventListener('dblclick', e => { const b = e.target.closest('.space[data-id]'); if (b) { e.preventDefault(); renameSpace(b.dataset.id) } })
let renameTries = 0
function renameSpace(id) {
  const b = spacesEl.querySelector(`.space[data-id="${CSS.escape(id)}"]`)
  // a space made a moment ago: its chip arrives with the next state
  if (!b) { if (++renameTries < 25) setTimeout(() => renameSpace(id), 80); else renameTries = 0; return }
  renameTries = 0
  const n = b.querySelector('.sp-n')
  b.classList.add('editing'); n.contentEditable = 'plaintext-only'; n.spellcheck = false; n.focus()
  getSelection().selectAllChildren(n)
  requestAnimationFrame(() => Jelly.kick && Jelly.kick(b, 0.5, 0.3))
  const done = save => { n.onblur = n.onkeydown = null; n.removeAttribute('contenteditable'); b.classList.remove('editing'); spSig = ''; const v = n.textContent.trim(); if (save && v) api.do('spaceRename', id, v); else renderSpaces() }
  n.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); done(true) } else if (e.key === 'Escape') { e.preventDefault(); done(false) } }
  n.onblur = () => done(true)
}

// ---- Split View: a divider you can drag between the two pages, and Swap / Close beside the split button
setIcon('#btn-swap', 'swap'); setIcon('#btn-unsplit', 'close'); setIcon('#btn-pip', 'pip')
$('#btn-swap').onclick = () => api.do('splitSwap')
$('#btn-unsplit').onclick = () => api.do('unsplit')
const splitbar = $('#splitbar')
let splitDrag = null
function renderSplitCtl() { document.body.classList.toggle('insplit', !!(S && S.splitId) && !LITTLE); placeSplitbar() }
function placeSplitbar() {
  const on = !!(S && S.splitId && S.splitId !== S.activeId) && !!pageRect && !LITTLE && !document.body.classList.contains('focusmode')
  splitbar.classList.toggle('show', on); if (!on) return
  const r = pageRect, gap = 8, ratio = Math.max(0.2, Math.min(0.8, splitDrag ? splitDrag.r : (S.splitRatio || 0.5)))
  const x = r.x + Math.floor((r.width - gap) * ratio)
  splitbar.style.transform = `translate(${x}px, ${r.y}px)`; splitbar.style.height = r.height + 'px'
}
splitbar.addEventListener('pointerdown', e => {
  if (e.button !== 0 || !pageRect) return
  e.preventDefault(); splitbar.setPointerCapture(e.pointerId)
  splitDrag = { r: S.splitRatio || 0.5, raf: 0 }
  splitbar.classList.add('drag'); document.body.classList.add('splitdrag')
})
splitbar.addEventListener('pointermove', e => {
  if (!splitDrag) return
  const r = pageRect
  splitDrag.r = Math.max(0.2, Math.min(0.8, (e.clientX - r.x - 4) / Math.max(1, r.width - 8)))
  placeSplitbar()
  if (!splitDrag.raf) splitDrag.raf = requestAnimationFrame(() => { if (!splitDrag) return; splitDrag.raf = 0; api.do('splitRatio', splitDrag.r) })
})
const splitEnd = () => {
  if (!splitDrag) return
  const r = splitDrag.r; cancelAnimationFrame(splitDrag.raf); splitDrag = null
  splitbar.classList.remove('drag'); document.body.classList.remove('splitdrag')
  api.do('splitRatio', r, true)
  requestAnimationFrame(() => Jelly.kick && Jelly.kick(splitbar.firstElementChild, 0.6, 0.5))
}
splitbar.addEventListener('pointerup', splitEnd); splitbar.addEventListener('pointercancel', splitEnd)
splitbar.addEventListener('dblclick', () => api.do('splitRatio', 0.5, true))

// ---- Picture in Picture: a small button in the address bar while the tab in front plays a video
function renderPip() {
  const b = $('#btn-pip'), on = !!(S && S.pip)
  if (b.classList.contains('show') === on) return
  b.classList.toggle('show', on)
  if (on && getMotion() !== 'off') requestAnimationFrame(() => Jelly.kick && Jelly.kick(b, 0.7, 0.6))
}
$('#btn-pip').addEventListener('click', e => { e.stopPropagation(); api.do('pip').then(ok => { if (ok === false) toast('No video on this page') }) })

// ---- little windows: the site, and Open in Wisp (the page moves into your main window)
if (LITTLE) {
  $('#lb-ic').innerHTML = ICONS.arrowRight; setIcon('#lb-close', 'close')
  $('#lb-open').onclick = () => { const b = $('#lb-open'); Jelly.kick && Jelly.kick(b, 0.6, 0.5); api.do('littleOpen') }
  $('#lb-close').onclick = () => api.do('windowControl', 'close')
  $('#lb-site').onclick = () => openSiteInfo()
}
let lbSig = ''
function renderLittle() {
  if (!LITTLE) return
  const a = activeTab(), url = S.url || ''
  const sig = [a && titleOf(a), url, a && a.favicon, S.secure].join('|'); if (sig === lbSig) return; lbSig = sig
  $('#lb-title').textContent = a ? titleOf(a) : ''
  $('#lb-host').textContent = (S.secure ? '' : 'Not secure  ·  ') + (hostOf(url) || url)
  $('#lb-fav').innerHTML = a ? favHTML(a) : ''
}

// ---- Handoff: the tabs open on your other devices (src/handoff.js), for Cmd K
let remoteDevs = [], remoteAt = 0
function loadRemote() {
  if (Date.now() - remoteAt < 3000) return
  remoteAt = Date.now()
  Promise.resolve(api.do('remoteTabs')).then(l => {
    const next = Array.isArray(l) ? l : []
    const changed = JSON.stringify(next) !== JSON.stringify(remoteDevs)
    remoteDevs = next
    if (changed && overlayOpen === 'cmd' && cmdMode === 'newtab' && cmdInput.selectionStart === cmdInput.selectionEnd && !(typeof aiCmdBusy === 'function' && aiCmdBusy())) refresh(cmdInput.value)
  }).catch(() => {})
}
const devLabel = d => d.kind === 'iphone' ? 'iPhone' : d.kind === 'ipad' ? 'iPad' : 'Mac'
// commands that depend on what you have: your spaces, your other devices
function dynCommands() {
  const out = []
  if (INCOGNITO || LITTLE) return out
  const sp = (S && S.spaces) || []
  sp.forEach((x, i) => { if (x.id !== S.spaceId) out.push({ t: 'Switch to ' + x.name, s: i < 9 ? () => `Ctrl ${K.opt} ${i + 1}` : undefined, k: ['space', 'switch space', 'go to', x.name.toLowerCase()], i: 'space', run: () => api.do('spaceSwitch', x.id) }) })
  for (const x of sp) if (x.id !== S.spaceId) out.push({ t: 'Move Tab to ' + x.name, k: ['move tab', 'space', 'send tab', x.name.toLowerCase()], i: 'arrowRight', run: () => api.do('tabToSpace', S.activeId, x.id) })
  out.push({ t: 'Move Tab to New Space', k: ['move tab', 'new space', 'space'], i: 'space', run: () => api.do('tabToSpace', S.activeId, 'new') })
  if (sp.length > 1) out.push({ t: 'Switch Space', k: ['spaces', 'space', 'workspace'], i: 'space', run: () => setTimeout(() => openCmd('spaces', ''), 60) })
  for (const d of remoteDevs) out.push({ t: 'Tabs from ' + d.name, k: ['handoff', 'continue', 'other device', 'phone', 'iphone', 'ipad', 'mac', d.name.toLowerCase(), devLabel(d).toLowerCase()], i: 'devices', run: () => setTimeout(() => openCmd('remote:' + d.id, ''), 60) })
  return out
}
// the pickers in the command bar: a tab for Split View, a space, a tab from another device
function refreshPick(q) {
  const s = q.trim().toLowerCase(), m = (text, host) => !s || fuzzyScore(s, text || '') >= 0 || fuzzyScore(s, host || '') >= 0
  let rows = []
  if (cmdMode === 'split') {
    if (S.splitId) rows.push({ sec: '', icon: ICONS.split, title: 'Exit Split View', sub: '', key: 'Run', go: () => { closeCmd(true); api.do('unsplit') } })
    for (const t of S.tabs) if (t.id !== S.activeId && m(titleOf(t), hostOf(t.url))) rows.push({ sec: 'Open beside this tab', icon: favHTML(t), title: titleOf(t), sub: [hostOf(t.url), t.id === S.splitId ? 'In split view' : '', t.asleep ? 'Sleeping' : ''].filter(Boolean).join('  ·  '), key: 'Split', go: () => { closeCmd(true); api.do('split', t.id) } })
  } else if (cmdMode === 'spaces') {
    for (const x of (S.spaces || [])) if (m(x.name)) rows.push({ sec: 'Spaces', icon: `<img class="sp-ic" src="../pages/icons/${esc(x.icon)}-${isDark() ? 'dark' : 'light'}.png" alt="">`, title: x.name, sub: `${x.n} ${x.n === 1 ? 'tab' : 'tabs'}`, key: x.id === S.spaceId ? 'Current' : 'Switch', go: () => { closeCmd(true); api.do('spaceSwitch', x.id) } })
    rows.push({ sec: '', icon: ICONS.plus, title: 'New Space', sub: '', key: 'Run', go: () => { closeCmd(true); api.do('spaceNew', '', null) } })
  } else {
    const d = remoteDevs.find(x => 'remote:' + x.id === cmdMode)
    if (d) for (const r of d.tabs) if (m(r.title, hostOf(r.url))) rows.push({ sec: `From ${d.name}`, icon: favHTML({ url: r.url, favicon: '' }), title: r.title || hostOf(r.url), sub: hostOf(r.url), key: 'Open', go: () => go(r.url) })
  }
  results = rows.length ? rows : [{ sec: '', icon: ICONS.search, title: s ? `Nothing matches "${q.trim()}"` : 'Nothing here yet', sub: '', key: '', go: () => closeCmd(true) }]
  sel = 0; renderResults()
}
