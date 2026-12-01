/* What's new in Lumen, the list (4.6.14).
   The owner removed the intro on 2026-12-01 ("also remove the intro"): Lumen plays no film of its own any more. No
   first-run intro, no What's new film after an update, no full-screen arrival after the update restart. Launch goes
   straight to the browser. After an update the Update pill says "Updated to X.Y.Z" for a few seconds (ui.js
   noteUpdated); clicking it, or asking for What's new (the command bar, Settings > About, the Update button's menu),
   opens a calm sheet that lists the items below (ui.js openWhatsNew).
   Every release rewrites WHATS_NEW with only that version's changes. */
;(function () {
  const WHATS_NEW = {
    version: '4.6.14',
    // the sheet's headline and the line under it: both from this release
    title: 'Sound from the tab you are on.',
    tagline: 'Leave a tab and its music waits for you. Come back and it carries on.',
    items: [
      { icon: 'speaker', text: 'Switch tabs and the video or music you left pauses. Come back and it picks up where it stopped' },
      { icon: 'check', text: 'A pause of your own stays paused, and calls on your camera or microphone and picture in picture keep going' },
      { icon: 'play', text: 'The speaker on a playing tab opens its sound menu: Mute, or Keep Playing in the Background for that tab' },
      { icon: 'star', text: 'Always allow background sound for the sites you choose, like open.spotify.com, in Settings, General, Sound' },
      { icon: 'bolt', text: 'The media pill says Paused while away, and its play button takes you back to that tab' },
      { icon: 'close', text: 'A closed tab, window or Peek goes quiet at once' },
    ],
  }
  // does this version have a What's new list you have not seen? The list is written for one version: '4.4' covers
  // 4.4.0 (and any 4.4.x without its own list), '4.4.3' covers exactly 4.4.3. It decides whether the quiet
  // "Updated to" note shows after an update; it never opens anything by itself.
  function wantsWhatsNew(version, seen) {
    const v = String(version || ''), f = String(WHATS_NEW.version || ''), norm = x => x.replace(/(\.0)+$/, '')
    if (!v || !f || seen === v) return false
    return norm(v) === norm(f) || v.startsWith(f + '.')
  }
  window.Intro = { WHATS_NEW, wantsWhatsNew }
})()
