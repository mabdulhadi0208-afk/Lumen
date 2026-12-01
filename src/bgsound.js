// 4.6.14: sound only from the tab you are on (Settings, General, Sound; on by default).
// Leaving a tab that is playing pauses its <video> and <audio> elements, in every frame of the page, and coming back
// plays only the ones Lumen paused, so a pause of your own always stays. Whatever keeps sounding after that (Web Audio,
// players that will not pause) is muted instead, and unmuted when you come back. Never paused: a tab on a call (it uses
// your camera, microphone or screen), a tab in picture in picture, a tab you set to keep playing, and sites on your
// "Always allow background sound" list. The window code in main.js decides when a tab leaves or comes back; this file
// holds the page scripts and the rules.

// in each frame: pause what is audibly playing and remember it (on the window, out of the page's way)
const PAUSE_JS = `(() => {
  const K = '__lumenBgPaused'
  let S = window[K]
  if (!S) { S = new Set(); try { Object.defineProperty(window, K, { value: S, configurable: true }) } catch { return -1 } }
  let n = 0
  const all = [...document.querySelectorAll('video, audio')]
  for (const m of all) {
    if (m.paused || m.ended || m.muted || m.volume === 0) continue
    try { m.pause() } catch { continue }
    if (!m.paused) continue
    S.add(m); n++
    m.addEventListener('play', () => S.delete(m), { once: true })
  }
  return n
})()`

// in each frame: play again only what Lumen paused and is still paused (a pause of your own is never undone)
const RESUME_JS = `(() => {
  const S = window.__lumenBgPaused
  if (!S || !S.size) return 0
  let n = 0
  for (const m of [...S]) {
    S.delete(m)
    if (!m.isConnected || !m.paused || m.ended) continue
    try { const p = m.play(); if (p && p.catch) p.catch(() => {}) } catch {}
    n++
  }
  return n
})()`

// is something on this frame floating in picture in picture?
const PIP_JS = `!!document.pictureInPictureElement`

// how many media elements Lumen is holding paused in this frame (tests and the media pill)
const HELD_JS = `(window.__lumenBgPaused && window.__lumenBgPaused.size) || 0`

// music sites: the first time Lumen pauses one, it offers to keep that site playing in the background
const MUSIC = ['open.spotify.com', 'music.youtube.com', 'soundcloud.com', 'music.apple.com', 'listen.tidal.com', 'tidal.com',
  'deezer.com', 'pandora.com', 'bandcamp.com', 'music.amazon.com', 'mixcloud.com', 'tunein.com', 'radio.garden',
  'iheart.com', 'anghami.com', 'play.anghami.com', 'audiomack.com', 'music.yandex.ru', 'jiosaavn.com', 'gaana.com', 'nts.live', 'lofi.cafe']

const hostOf = u => { try { const h = new URL(u).hostname.toLowerCase(); return /^https?:/.test(u) ? h.replace(/^www\./, '') : '' } catch { return '' } }
// a site on the list covers its subdomains too (spotify.com covers open.spotify.com)
const listed = (list, host) => !!host && Array.isArray(list) && list.some(x => typeof x === 'string' && (host === x || host.endsWith('.' + x)))
const isMusic = host => listed(MUSIC, host)
// what goes on the list: a bare host name, no www
function cleanSite(s) {
  let h = String(s || '').trim().toLowerCase()
  if (!h) return ''
  if (!/^[a-z]+:\/\//.test(h)) h = 'https://' + h
  h = hostOf(h)
  return /^[a-z0-9.-]+\.[a-z0-9-]{2,}$/.test(h) || /^(\d{1,3}\.){3}\d{1,3}$/.test(h) || h === 'localhost' ? h : ''
}
function cleanList(v) { return Array.isArray(v) ? [...new Set(v.map(cleanSite).filter(Boolean))].slice(0, 300) : null }

// every frame of a page (iframes included, cross-site ones too); a frame that went away is skipped
function framesOf(wc) { try { return wc.mainFrame ? wc.mainFrame.framesInSubtree : [] } catch { return [] } }
function runAll(wc, js) {
  if (!wc || wc.isDestroyed()) return Promise.resolve([])
  return Promise.all(framesOf(wc).map(f => { try { return f.executeJavaScript(js, true).catch(() => null) } catch { return null } }))
}

module.exports = { PAUSE_JS, RESUME_JS, PIP_JS, HELD_JS, MUSIC, hostOf, listed, isMusic, cleanSite, cleanList, runAll, framesOf }
