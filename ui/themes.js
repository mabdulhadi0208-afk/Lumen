// Browser themes. dark = the chrome uses light text. glass = translucent frosted surfaces (drawn solid since 4.5).
// 4.6: every theme is one calm, deep or soft tone (no more multi-colour washes); Lumen paints it flat.
window.LUMEN_THEMES = {
  default: { name: 'Wisp', bg: '', dark: null },
  // Wisp in Liquid Glass: the same colours as Wisp, every surface a sheet of frosted glass over a mesh of your colour
  liquid: { name: 'Liquid Glass', bg: '', dark: null, liquid: true, sw: 'radial-gradient(80% 90% at 20% 10%, rgba(255,255,255,.75), transparent 60%), radial-gradient(90% 90% at 90% 100%, color-mix(in srgb, var(--accent) 80%, #ffffff), transparent 70%), color-mix(in srgb, var(--accent) 55%, #ffffff)' },
  glass: { name: 'Paper', dark: false, glass: true, bg: 'linear-gradient(135deg, #f4f0e8, #ebe5da)' },
  glassdark: { name: 'Ink', dark: true, glass: true, bg: 'linear-gradient(135deg, #12141f, #16150f)' },
  midnight: { name: 'Midnight', dark: true, bg: 'linear-gradient(160deg, #141823, #1a1e2a)' },
  aurora: { name: 'Moss', dark: true, bg: 'linear-gradient(135deg, #18201c, #1f2924)' },
  sunset: { name: 'Clay', dark: true, bg: 'linear-gradient(135deg, #3b2c25, #2f231e)' },
  ocean: { name: 'Ocean', dark: true, bg: 'linear-gradient(150deg, #1a2a33, #20323d)' },
  forest: { name: 'Forest', dark: true, bg: 'linear-gradient(150deg, #17271f, #1d3026)' },
  rose: { name: 'Rose', dark: false, bg: 'linear-gradient(135deg, #ffe3ec, #f1e3df)' },
  sand: { name: 'Sand', dark: false, bg: 'linear-gradient(135deg, #f4ece0, #ece2d2)' },
  graphite: { name: 'Graphite', dark: true, bg: 'linear-gradient(160deg, #2a2927, #201f1d)' },
}
window.themeBg = (id, custom) => {
  if (id === 'custom' && custom) {
    const lum = hex => { const n = parseInt((hex || '#000000').slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 }
    return { bg: `linear-gradient(${custom.angle || 135}deg, ${custom.a}, ${custom.b})`, dark: (lum(custom.a) + lum(custom.b)) / 2 < 0.6, glass: !!custom.glass }
  }
  return window.LUMEN_THEMES[id] || window.LUMEN_THEMES.default
}

// 4.5.1: one flat colour for a theme or wallpaper background (the average of the colours in its gradient), and
// whether ink or paper reads on it. Lumen 4.5 draws backgrounds as a single calm tone, never as a multi-colour wash.
window.flatColor = (css, fallback) => {
  // every colour in the value (hex, rgb, hsl, oklch, oklab, color(), ...), read back as sRGB through a 1 px canvas
  const cx = (window.__flatCx = window.__flatCx || (() => { const c = document.createElement('canvas'); c.width = c.height = 1; return c.getContext('2d', { willReadFrequently: true }) })())
  const toks = String(css || '').match(/(?:rgba?|hsla?|hwb|oklch|oklab|lch|lab|color)\((?:[^()]|\([^()]*\))*\)|#[0-9a-f]{3,8}\b/gi) || []
  let w = 0, r = 0, g = 0, b = 0
  for (const t of toks) {
    cx.clearRect(0, 0, 1, 1); cx.fillStyle = 'rgba(0,0,0,0)'; cx.fillStyle = t; cx.fillRect(0, 0, 1, 1)
    const d = cx.getImageData(0, 0, 1, 1).data, a = d[3] / 255; if (!(a > 0)) continue
    // translucent stops (glows laid over a base) count by their opacity; the opaque base counts fully
    const k = a >= 0.99 ? 1 : a * 0.25; r += d[0] * k; g += d[1] * k; b += d[2] * k; w += k
  }
  if (!w) return fallback || null
  const c = v => Math.max(0, Math.min(255, Math.round(v / w)))
  return `rgb(${c(r)}, ${c(g)}, ${c(b)})`
}
window.lumaOf = c => { const m = String(c || '').match(/[\d.]+/g); if (!m) return 1; const f = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 }; return .2126 * f(+m[0]) + .7152 * f(+m[1]) + .0722 * f(+m[2]) }

// Wisp Liquid Glass: a real lens, not frost. Every glass control gets its own SVG filter for backdrop-filter, with a
// displacement map drawn at its exact size and corner radius: neutral in the middle, and in a band along the rim the
// backdrop is pulled inward along the edge's normal (stronger towards the edge), so whatever is behind bends at the
// rims like a thick clear pane. Maps are redrawn when a control changes size. Chromium only (backdrop-filter: url()).
window.LIQUID_SEL = '#urlbar, .tab.active, .tab.on, .tab.sel, .newtab, #pill, .update.idle:not(.show), #findbar, #toast, #aipanel, ' +
  '.card, .grp, .group, .box, .panel, .sec, .tile, .fv, .hm-tile, .hm-stat, .pcard, .ftile, .bkc, .list, .drawer, .search, .sb, .row.card, .apv'
window.liquidMap = (w, h, r, band) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const cx = c.getContext('2d'), img = cx.createImageData(w, h), d = img.data
  r = Math.min(r, w / 2, h / 2)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    // signed distance to the rounded rectangle (negative inside) and its outward normal
    const px = x + .5 - w / 2, py = y + .5 - h / 2, qx = Math.abs(px) - (w / 2 - r), qy = Math.abs(py) - (h / 2 - r)
    const ox = Math.max(qx, 0), oy = Math.max(qy, 0), out = Math.hypot(ox, oy), dist = out + Math.min(Math.max(qx, qy), 0) - r
    let nx = 0, ny = 0
    if (out > 0) { nx = ox / out * Math.sign(px); ny = oy / out * Math.sign(py) } else if (qx > qy) nx = Math.sign(px); else ny = Math.sign(py)
    const t = Math.max(0, Math.min(1, 1 + dist / band)), k = t * t * t   // 0 in the middle, 1 at the rim
    // plus a gentle magnification across the whole pane (samples drawn toward the middle), like a thick lens
    const mx = -.16 * px / (w / 2), my = -.16 * py / (h / 2)
    const o = (y * w + x) * 4, cl = v => Math.max(0, Math.min(255, Math.round(v)))
    d[o] = cl(128 + 127 * (mx - nx * k)); d[o + 1] = 128; d[o + 2] = cl(128 + 127 * (my - ny * k)); d[o + 3] = 255
  }
  cx.putImageData(img, 0, 0); return c.toDataURL()
}
window.ensureLiquidGlass = () => {
  let defs = document.getElementById('wisp-liquid-defs')
  if (!defs) {
    const box = document.createElement('div'); box.id = 'wisp-liquid-svg'
    box.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none'
    box.innerHTML = '<svg width="0" height="0" aria-hidden="true"><defs id="wisp-liquid-defs"></defs></svg>'
    ;(document.body || document.documentElement).appendChild(box); defs = document.getElementById('wisp-liquid-defs')
  }
  if (window.__liquidOn) return
  window.__liquidOn = true
  const ns = 'http://www.w3.org/2000/svg', made = new WeakMap(); let n = 0
  const fit = el => {
    if (!document.documentElement.classList.contains('liquid') && !document.body.classList.contains('liquid')) { el.style.removeProperty('--lg'); return }
    const r = el.getBoundingClientRect(), w = Math.round(r.width), h = Math.round(r.height)
    if (w < 8 || h < 8 || w * h > 1600 * 1200) return
    const key = w + 'x' + h; let f = made.get(el)
    if (f && f.key === key) return
    if (!f) { f = { id: 'wisp-lg-' + (++n) }; made.set(el, f) }
    f.key = key
    const rad = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, band = Math.max(6, Math.min(26, Math.min(w, h) * .38))
    const big = w * h > 120000, scale = big ? 50 : Math.min(30, Math.max(14, h * .55))
    let node = document.getElementById(f.id)
    if (!node) { node = document.createElementNS(ns, 'filter'); node.id = f.id; defs.appendChild(node) }
    node.setAttribute('x', 0); node.setAttribute('y', 0); node.setAttribute('width', w); node.setAttribute('height', h)
    node.setAttribute('filterUnits', 'userSpaceOnUse'); node.setAttribute('primitiveUnits', 'userSpaceOnUse'); node.setAttribute('color-interpolation-filters', 'sRGB')
    // small controls get chromatic dispersion like a real lens: red, green and blue bend by slightly different amounts
    const disp = (sc, res) => `<feDisplacementMap in="SourceGraphic" in2="m" scale="${sc}" xChannelSelector="R" yChannelSelector="B" result="${res}"/>`
    const only = (src, row, res) => `<feColorMatrix in="${src}" type="matrix" values="${row} 0 0 0 1 0" result="${res}"/>`
    node.innerHTML = `<feImage href="${liquidMap(w, h, rad, band)}" x="0" y="0" width="${w}" height="${h}" result="m"/>` + (big
      ? `${disp(scale, 'b')}<feGaussianBlur in="b" stdDeviation=".8"/>`
      : disp(scale, 'dr') + disp(scale * .93, 'dg') + disp(scale * .86, 'db') +
        only('dr', '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0', 'r') + only('dg', '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0', 'g') + only('db', '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0', 'bl') +
        `<feBlend in="r" in2="g" mode="screen" result="rg"/><feBlend in="rg" in2="bl" mode="screen" result="rgb"/><feGaussianBlur in="rgb" stdDeviation=".35"/>`)
    el.style.setProperty('--lg', `url(#${f.id})`)
  }
  const ro = new ResizeObserver(es => { for (const e of es) fit(e.target) })
  const seen = new WeakSet()
  // only new glass is looked at; sizes are the ResizeObserver's job
  const scan = () => { for (const el of document.querySelectorAll(LIQUID_SEL)) { if (!seen.has(el)) { seen.add(el); ro.observe(el) } } }
  // the light: a specular spot and the bright rim follow the pointer across every glass control
  let pm = null
  addEventListener('pointermove', e => { if (!pm) requestAnimationFrame(() => { const ev = pm; pm = null; light(ev) }); pm = e }, { passive: true })
  const light = e => {
    const el = e.target && e.target.closest && e.target.closest(LIQUID_SEL); if (!el || !made.get(el)) return
    const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height
    el.style.setProperty('--lx', (x * 100).toFixed(1) + '%'); el.style.setProperty('--ly', (y * 100).toFixed(1) + '%')
    const a = Math.atan2(y - .5, x - .5); el.style.setProperty('--hx', (-Math.cos(a) * 1.6).toFixed(2) + 'px'); el.style.setProperty('--hy', (-Math.sin(a) * 1.6).toFixed(2) + 'px')
  }
  // while a page scrolls its cards keep their glass but pause the lens (it runs on every frame otherwise), and it
  // comes back the moment the page settles
  let st = 0
  addEventListener('scroll', () => { const h = document.documentElement; if (!h.classList.contains('lg-scrolling')) h.classList.add('lg-scrolling'); clearTimeout(st); st = setTimeout(() => h.classList.remove('lg-scrolling'), 140) }, { passive: true, capture: true })
  addEventListener('pointerleave', e => { const el = e.target && e.target.closest && e.target.closest(LIQUID_SEL); if (el) ['--lx', '--ly', '--hx', '--hy'].forEach(k => el.style.removeProperty(k)) }, { passive: true, capture: true })
  // the touch: a pressed control swells and brightens, then springs back when let go
  addEventListener('pointerdown', e => { const el = e.target && e.target.closest && e.target.closest(LIQUID_SEL); if (!el || !made.get(el)) return
    const r = el.getBoundingClientRect(); if (r.width * r.height > 120000) return
    el.classList.add('lg-press'); const up = () => { el.classList.remove('lg-press'); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true) }
    addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true) }, { passive: true })
  scan(); let t = 0
  new MutationObserver(() => { clearTimeout(t); t = setTimeout(scan, 250) }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] })
}
