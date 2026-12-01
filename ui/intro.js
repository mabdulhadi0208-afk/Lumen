/* What's new in Lumen, the list (4.7.0).
   The owner removed the intro on 2026-12-01 ("also remove the intro"): Lumen plays no film of its own any more. No
   first-run intro, no What's new film after an update, no full-screen arrival after the update restart. Launch goes
   straight to the browser. After an update the Update pill says "Updated to X.Y.Z" for a few seconds (ui.js
   noteUpdated); clicking it, or asking for What's new (the command bar, Settings > About, the Update button's menu),
   opens a calm sheet that lists the items below (ui.js openWhatsNew).
   Every release rewrites WHATS_NEW with only that version's changes. */
;(function () {
  const WHATS_NEW = {
    version: '4.7.0',
    // the sheet's headline and the line under it: both from this release
    title: 'Fresh, without the wait.',
    tagline: 'Small changes to how Lumen looks now reach you between versions, with no restart.',
    items: [
      { icon: 'sparkle', text: 'Fixes and touches to Lumen\'s look and its pages arrive on their own between versions, as fast as the website' },
      { icon: 'tabs', text: 'Nothing changes under you: the next window or tab you open has them, and what is open stays as it is' },
      { icon: 'shield', text: 'Every file is checked against its fingerprint before it is used, and only the interface ever changes this way' },
      { icon: 'reload', text: 'If a refreshed interface ever fails to come up, Lumen goes back to the one built in and never uses that refresh again' },
      { icon: 'info', text: 'Settings, About shows when the interface was last refreshed. It follows Automatic updates' },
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
