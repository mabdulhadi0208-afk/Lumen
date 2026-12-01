/* What's new in Lumen, the list (4.7.1).
   The owner removed the intro on 2026-12-01 ("also remove the intro"): Lumen plays no film of its own any more. No
   first-run intro, no What's new film after an update, no full-screen arrival after the update restart. Launch goes
   straight to the browser. After an update the Update pill says "Updated to X.Y.Z" for a few seconds (ui.js
   noteUpdated); clicking it, or asking for What's new (the command bar, Settings > About, the Update button's menu),
   opens a calm sheet that lists the items below (ui.js openWhatsNew).
   Every release rewrites WHATS_NEW with only that version's changes. */
;(function () {
  const WHATS_NEW = {
    version: '4.7.1',
    // the sheet's headline and the line under it: both from this release
    title: 'Signed, sealed, yours.',
    tagline: 'Lumen now carries its developer\'s signature and Apple\'s notarization.',
    items: [
      { icon: 'shield', text: 'Lumen is now signed and notarized by its developer, so macOS opens it without warnings' },
      { icon: 'camera', text: 'Permissions like camera, microphone and screen sharing stay granted across updates. macOS may ask one last time after this one' },
      { icon: 'check', text: 'Before an update is installed, Lumen checks it is signed by its developer, and throws away any copy that is not' },
      { icon: 'lock', text: 'Saved passwords stay unlocked across updates too: macOS knows every new version is the same Lumen' },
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
