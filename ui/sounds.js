// 4.6.1: interface sounds. A soft tick when the pointer comes onto a control with the flow hover, a soft warm tock when
// a button, chip, tab, menu row or switch is pressed, and a two-note "done" when a switch turns on (rising) or off
// (falling). Synthesised with Web Audio: no audio files. One AudioContext, made on the first pointer or key gesture,
// never at load. Nodes are built per sound and let go when it ends; nothing runs while it is quiet (no timers, no loops).
// Settings, Appearance, Interface sounds (setting uiSounds) turns all of it off. Used only by Lumen's own pages (the
// chrome, lumen:// pages, the menus, dialogs, toasts and the update card), never by web pages.
// LumenSounds.init({ enabled: () => bool, hover: 'css selector', press: 'css selector', toggle: 'css selector' })
;(function (root) {
  const TEXT = 'input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]):not([type=submit]), textarea, select, [contenteditable=""], [contenteditable=true]'
  const HOVER_GAP = 45       // at most one hover tick every 45 ms, across the whole page
  let ctx = null, out = null, lastHover = -1e9, scrollUntil = 0, cfg = null, noise = null, lastGesture = -1e9, failedAt = 0
  const now = () => (root.performance ? performance.now() : Date.now())
  const on = () => { try { return !!(cfg && cfg.enabled()) } catch { return false } }
  const vol = () => { try { const v = cfg && cfg.volume ? +cfg.volume() : 1; return isFinite(v) ? Math.max(0, Math.min(1, v)) : 1 } catch { return 1 } }
  // the context is made only inside a gesture handler (a pointer or a key), and only when sounds are on
  function wake() {
    if (ctx || !on()) return ctx
    // one try per page: where there is no audio device the constructor throws (or stalls), and trying again on every
    // key press would cost a long task each time
    if (failedAt && now() - failedAt < 60000) return null
    try { const AC = root.AudioContext || root.webkitAudioContext; if (!AC) return null; ctx = new AC(); out = ctx.createGain(); out.gain.value = 1; out.connect(ctx.destination) } catch { ctx = null; failedAt = now() }
    return ctx
  }
  function ready() { if (!ctx || !on()) return false; if (ctx.state === 'suspended') { try { ctx.resume() } catch {} } return true }
  function tone(type, f0, f1, t, attack, decay, peak) {
    const o = ctx.createOscillator(), g = ctx.createGain()
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + decay)
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay)
    o.connect(g); g.connect(out); o.start(t); o.stop(t + attack + decay + 0.02)
    o.onended = () => { try { o.disconnect(); g.disconnect() } catch {} }
  }
  // the hover tick: a sine near 2 kHz, 2 ms in, about 35 ms out; small controls sit a little higher
  function hover(size = 40) {
    const t0 = now(); if (t0 - lastHover < HOVER_GAP || t0 < scrollUntil) return false
    if (!ready()) return false
    lastHover = t0
    const f = 2400 - Math.max(0, Math.min(1, (size - 24) / 176)) * 600
    try { tone('sine', f, f, ctx.currentTime, 0.002, 0.035, 0.03 * vol()) } catch {}
    return true
  }
  // the press tock: a triangle near 600 Hz gliding down a fifth of itself, with a 6 ms breath of filtered noise
  function press(size = 40) {
    if (!ready()) return false
    const t = ctx.currentTime, f = 700 - Math.max(0, Math.min(1, (size - 24) / 176)) * 180, v = vol()
    try {
      tone('triangle', f, f * 0.8, t, 0.003, 0.07, 0.06 * v)
      if (!noise) { noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.006), ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) }
      const n = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain()
      n.buffer = noise; bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 0.9; g.gain.value = 0.035 * v
      n.connect(bp); bp.connect(g); g.connect(out); n.start(t)
      n.onended = () => { try { n.disconnect(); bp.disconnect(); g.disconnect() } catch {} }
    } catch {}
    return true
  }
  // a switch turning on rises, turning off falls
  function done(up = true) {
    if (!ready()) return false
    const t = ctx.currentTime, [a, b] = up ? [880, 1320] : [1320, 880], v = vol()
    try { tone('sine', a, a, t, 0.003, 0.06, 0.035 * v); tone('sine', b, b, t + 0.07, 0.003, 0.08, 0.035 * v) } catch {}
    return true
  }
  const sizeOf = el => { try { const r = el.getBoundingClientRect(); return Math.sqrt(r.width * r.height) } catch { return 40 } }
  function init(o) {
    cfg = { hover: '', press: 'button, [role=button]', toggle: 'input[type=checkbox]', ...o }
    const d = root.document
    const pick = (e, sel) => { const t = e.target && e.target.closest ? e.target.closest(sel) : null; return t && !t.matches(TEXT) && !t.closest('[disabled], [aria-disabled=true], .row.off') ? t : null }
    // pointerenter of a flow control (delegated: the pointer came from outside it)
    if (cfg.hover) d.addEventListener('pointerover', e => {
      if (e.pointerType === 'touch') return
      const t = pick(e, cfg.hover); if (!t || (e.relatedTarget && t.contains(e.relatedTarget))) return
      hover(sizeOf(t))
    }, { passive: true, capture: true })
    d.addEventListener('pointerdown', e => {
      wake(); lastGesture = now(); if (e.button !== 0) return
      if (e.target && e.target.closest && e.target.closest(TEXT)) return
      const tg = cfg.toggle && pick(e, cfg.toggle + ', label'); if (tg) { const box = tg.matches('label') ? tg.querySelector(cfg.toggle) : tg; if (box) return }   // the switch speaks on change
      const t = pick(e, cfg.press); if (t) press(sizeOf(t))
    }, { passive: true, capture: true })
    d.addEventListener('keydown', e => {
      wake(); lastGesture = now(); if (e.repeat || (e.key !== 'Enter' && e.key !== ' ')) return
      const t = e.target; if (!t || !t.closest || t.closest(TEXT)) return
      if (t.matches && t.matches(cfg.press)) press(sizeOf(t))
    }, { capture: true })
    if (cfg.toggle) d.addEventListener('change', e => { const t = e.target; if (t && t.matches && t.matches(cfg.toggle) && (e.isTrusted || now() - lastGesture < 800)) done(!!t.checked) }, { capture: true })
    // no ticks while a list scrolls under a still pointer
    const sc = () => { scrollUntil = now() + 160 }
    root.addEventListener('wheel', sc, { passive: true, capture: true }); d.addEventListener('scroll', sc, { passive: true, capture: true })
  }
  root.LumenSounds = { init, hover, press, done, wake, get context() { return ctx }, HOVER_GAP }
})(typeof window !== 'undefined' ? window : globalThis)
