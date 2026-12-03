// 4.6.2: the one sliding selection layer (4.6.1 brought it to Cmd K and the right-click menu), for every other list
// and grid: the tab grid, the shortcut sheet, the dialog's account list and the library pages (History, Bookmarks,
// Downloads). One layer sits under the rows and springs to the row under the pointer or the keyboard focus, in x and y
// (critically damped, about 260 ms; transform only, a little stretch on fast jumps). Size changes are set at once.
// A new target retargets the same spring, so nothing queues. Motion Off and reduced motion: it jumps. will-change only
// while it moves. Leaving the list fades it out; coming back starts it where it lands.
// LumenGlide.track(box, '.row', { cls, pad }) -> { el, to(row), hide(), state() }
;(function () {
  const K = 484, C = 44
  const still = () => (document.body && (document.body.dataset.motion === 'off' || document.body.classList.contains('off'))) || document.documentElement.classList.contains('off') || matchMedia('(prefers-reduced-motion: reduce)').matches
  function make(box, { cls = '', pad = 0 } = {}) {
    const el = document.createElement('div'); el.className = 'lg-glide ' + cls; el.setAttribute('aria-hidden', 'true')
    let x = 0, y = 0, vx = 0, vy = 0, tx = 0, ty = 0, shown = false, raf = 0, last = 0, row = null
    const paint = () => { const sp = Math.hypot(vx, vy), st = Math.min(.1, sp / 12000); el.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${(1 + st * .3).toFixed(4)}, ${(1 - st * .2).toFixed(4)})` }
    const step = now => {
      const dt = Math.min(.032, (now - (last || now)) / 1000 || .016); last = now
      vx += (-K * (x - tx) - C * vx) * dt; vy += (-K * (y - ty) - C * vy) * dt; x += vx * dt; y += vy * dt
      if (Math.abs(x - tx) < .3 && Math.abs(y - ty) < .3 && Math.hypot(vx, vy) < 8) { x = tx; y = ty; vx = vy = 0; paint(); raf = 0; last = 0; el.style.willChange = ''; el.classList.remove('moving'); return }
      paint(); raf = requestAnimationFrame(step)
    }
    function to(r, { instant = false } = {}) {
      if (!el.isConnected || el.parentNode !== box) box.prepend(el)
      if (row && row !== r) row.classList.remove('lg-on')
      row = r
      if (!r || !r.isConnected) { el.style.opacity = '0'; shown = false; if (raf) { cancelAnimationFrame(raf); raf = 0; last = 0 } return }
      r.classList.add('lg-on')
      const b = box.getBoundingClientRect(), q = r.getBoundingClientRect()
      el.style.width = (q.width + pad * 2) + 'px'; el.style.height = (q.height + pad * 2) + 'px'
      el.style.borderRadius = getComputedStyle(r).borderRadius
      tx = q.left - b.left + box.scrollLeft - box.clientLeft - pad; ty = q.top - b.top + box.scrollTop - box.clientTop - pad
      if (instant || !shown || still()) { x = tx; y = ty; vx = vy = 0; if (raf) { cancelAnimationFrame(raf); raf = 0; last = 0 } paint(); el.style.opacity = '1'; shown = true; return }
      if (!raf) { el.style.willChange = 'transform'; el.classList.add('moving'); raf = requestAnimationFrame(step) }
    }
    return { el, to, hide: () => to(null), get row() { return row }, state: () => ({ x, y, tx, ty, moving: !!raf, shown, wc: el.style.willChange }) }
  }
  // follows the pointer and the keyboard focus over the rows of box
  function track(box, sel, opts = {}) {
    if (!box) return null
    if (box.__lg) return box.__lg
    const g = make(box, opts); box.__lg = g; box.classList.add('lg-box')
    const pick = e => { const r = e.target && e.target.closest ? e.target.closest(sel) : null; return r && box.contains(r) ? r : null }
    box.addEventListener('pointerover', e => { const r = pick(e); if (r && r !== g.row) g.to(r) }, { passive: true })
    box.addEventListener('focusin', e => { const r = pick(e); if (r) g.to(r) })
    box.addEventListener('pointerleave', () => { if (!box.contains(document.activeElement) || !document.activeElement.closest(sel)) g.hide() }, { passive: true })
    box.addEventListener('focusout', e => { if (!box.contains(e.relatedTarget)) g.hide() })
    // the rows were rebuilt: the layer stays only if its row is still there
    new MutationObserver(() => { if (g.row && !g.row.isConnected) g.hide(); else if (!g.el.isConnected) box.prepend(g.el) }).observe(box, { childList: true })
    return g
  }
  window.LumenGlide = { make, track }
})()
