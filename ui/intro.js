/* What's new in Lumen, the list (4.7.6).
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
    { icon: 'sparkle', mas: true, text: 'Support Lumen: a tip jar in Settings, About Lumen, and in the command bar. Three tips, priced by the App Store in your currency. A tip unlocks nothing, it just keeps Lumen going' },
    { icon: 'bolt', text: 'If you already use Lumen AI with your own Claude key, it stays free from Lumen for good, even if Lumen ever offers a paid built-in AI' },
    { icon: 'check', text: 'Settings, Lumen AI says so in one quiet line under your key, and it stays that way even if you remove the key' },
    { icon: 'lock', text: 'Turn on Sync and your free-for-good Lumen AI comes along to your other Macs, end-to-end encrypted like everything else' },
  ]
  const WHATS_NEW = {
    version: '4.7.6',
    // the sheet's headline and the line under it: both from this release
    title: 'Free, for good.',
    tagline: 'Lumen AI stays free for everyone who already uses it.',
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
