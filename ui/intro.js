/* What's new in Lumen, the list (4.7.6; the app never shows the number).
   The owner removed the intro on 2026-12-01 ("also remove the intro"): Lumen plays no film of its own any more. No
   first-run intro, no What's new film after an update, no full-screen arrival after the update restart. Launch goes
   straight to the browser. After an update the Update pill says "Updated to X.Y.Z" for a few seconds (ui.js
   noteUpdated); clicking it, or asking for What's new (the command bar, Settings > About, the Update button's menu),
   opens a calm sheet that lists the items below (ui.js openWhatsNew).
   Every release rewrites WHATS_NEW with only that version's changes. */
;(function () {
  // 4.7.6: an item marked mas: true is only listed in the Mac App Store build (the tip jar lives there alone: anywhere
  // else nothing about tips appears). items is read through a getter, so the sheet and anything else asking get the
  // same list once ui.js has marked the build (<html data-mas="1">).
  const ALL = [
    { icon: 'sparkle', text: 'The New Tab opens on a big photo card with a calm lake, a clean greeting and the clock, with the search bar sitting on its edge' },
    { icon: 'star', text: 'Favourites: your most visited sites as big tiles right under the search, with their real names' },
    { icon: 'layers', text: 'Everything else sits in solid dark cards. Prefer the old look? Customize, Wallpaper, Match theme brings it back' },
    { icon: 'check', text: 'Lumen is simply Lumen now: no more version numbers on the Update button, in What\'s new or in Settings' },
    { icon: 'bolt', text: 'If you already use Lumen AI with your own Claude key, it stays free from Lumen for good, even if Lumen ever offers a paid built-in AI' },
    { icon: 'lock', text: 'Turn on Sync and your free-for-good Lumen AI comes along to your other Macs, end-to-end encrypted like everything else' },
    { icon: 'sparkle', mas: true, text: 'Support Lumen: a tip jar in Settings, About Lumen, and in the command bar. A tip unlocks nothing, it just keeps Lumen going' },
  ]
  const WHATS_NEW = {
    version: '4.7.6',
    // the sheet's headline and the line under it: both from this release
    title: 'A new Lumen.',
    tagline: 'A New Tab that feels like a window onto somewhere calm.',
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
