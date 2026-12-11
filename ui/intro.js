/* What's new in Wisp, the list (4.8: Lumen is now Wisp).
   The owner removed the intro on 2026-12-01 ("also remove the intro"): Lumen plays no film of its own any more. No
   first-run intro, no What's new film after an update, no full-screen arrival after the update restart. Launch goes
   straight to the browser. After an update the Update pill says "Updated to X.Y.Z" for a few seconds (ui.js
   noteUpdated); clicking it, or asking for What's new (the command bar, Settings > About, the Update button's menu),
   opens a calm sheet that lists the items below (ui.js openWhatsNew).
   Every release rewrites WHATS_NEW with only that version's changes. */
;(function () {
  const ALL = [
      { icon: 'sparkle', text: 'Lumen is now Wisp: the same browser, your tabs, history and passwords, with a new name everywhere you look' },
      { icon: 'bolt', text: 'A brand new Wisp icon, in the Dock, the menus and every page' },
      { icon: 'layers', text: 'Pick from 12 app icons in Settings, Appearance, App icon. The Dock icon changes right away and follows dark mode' },
      { icon: 'check', text: 'New Tab matches your icon: a rich gradient in its colours, with the search, the clock and every card tinted to match' },
      { icon: 'bolt', text: 'If you already use Wisp AI with your own Claude key, it stays free from Wisp for good, even if Wisp ever offers a paid built-in AI' },
      { icon: 'lock', text: 'Turn on Sync and your free-for-good Wisp AI comes along to your other Macs, end-to-end encrypted like everything else' },
      { icon: 'sparkle', mas: true, text: 'Support Wisp: a tip jar in Settings, About Wisp, and in the command bar. A tip unlocks nothing, it just keeps Wisp going' },
  ]
  const WHATS_NEW = {
    version: '4.8.0',
    // the sheet's headline and the line under it: both from this release
    title: 'Lumen is now Wisp.',
    tagline: 'A new name, a new icon, and a New Tab in your colour.',
    // an item marked mas: true is only listed in the Mac App Store build (the tip jar lives there alone), read once
    // ui.js has marked the build (<html data-mas="1">)
    get items() { const mas = typeof document !== 'undefined' && document.documentElement && document.documentElement.dataset.mas === '1'; return ALL.filter(i => mas || !i.mas) },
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
