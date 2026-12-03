/* What's new in Lumen, the list (4.7.5).
   The owner removed the intro on 2026-12-01 ("also remove the intro"): Lumen plays no film of its own any more. No
   first-run intro, no What's new film after an update, no full-screen arrival after the update restart. Launch goes
   straight to the browser. After an update the Update pill says "Updated to X.Y.Z" for a few seconds (ui.js
   noteUpdated); clicking it, or asking for What's new (the command bar, Settings > About, the Update button's menu),
   opens a calm sheet that lists the items below (ui.js openWhatsNew).
   Every release rewrites WHATS_NEW with only that version's changes. */
;(function () {
  const WHATS_NEW = {
    version: '4.7.5',
    // the sheet's headline and the line under it: both from this release
    title: 'Fresh, the moment it ships.',
    tagline: 'Interface refreshes now land in minutes, in the windows you already have open.',
    items: [
      { icon: 'sparkle', text: 'Interface refreshes arrive within minutes: Lumen looks every 10 minutes and whenever you come back to it, instead of every few hours' },
      { icon: 'reload', text: 'Windows you already have open switch to a refresh by themselves, the moment you are not using them, with every tab right where it was' },
      { icon: 'gear', text: 'Open New Tab and Settings pages switch over too, once they are not in front of you, and never while you are typing in one' },
      { icon: 'shield', text: 'Every refresh is still checked file by file, and one that does not come up is set aside and replaced by the built-in look' },
      { icon: 'info', text: 'Settings, About shows when Lumen last looked for a refresh, and Check for updates now looks for both' },
      { icon: 'gear', text: 'YourperDock is no longer offered in Settings: the Get Koi page and the command bar now link to Koi only' },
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
