/* What's new in Wisp, the list (4.8: Lumen is now Wisp).
   The owner removed the intro on 2026-12-01 ("also remove the intro"): Lumen plays no film of its own any more. No
   first-run intro, no What's new film after an update, no full-screen arrival after the update restart. Launch goes
   straight to the browser. After an update the Update pill says "Updated to X.Y.Z" for a few seconds (ui.js
   noteUpdated); clicking it, or asking for What's new (the command bar, Settings > About, the Update button's menu),
   opens a calm sheet that lists the items below (ui.js openWhatsNew).
   Every release rewrites WHATS_NEW with only that version's changes. */
;(function () {
  const ALL = [
      { icon: 'layers', text: 'Spaces: keep Personal, School and Work tabs apart. Each space has its own colour that tints the window, switch with Ctrl Option 1 to 9, the switcher by your tabs, or the command bar' },
      { icon: 'tabs', text: 'Move any tab to another space from its right-click menu or the command bar, and every space comes back just as you left it' },
      { icon: 'split', text: 'Split View, easier: pick a tab from the command bar, drag the divider to resize, swap sides or close it from the toolbar' },
      { icon: 'globe', text: 'Little windows: a link from another app opens in a small floating window. Open in Wisp moves it into your main window' },
      { icon: 'pip', text: 'A Picture in Picture button shows up in the address bar while a video plays' },
      { icon: 'moon', text: 'See how much memory resting tabs gave back, on the tab, in Settings and on New Tab' },
      { icon: 'sparkle', text: 'Ask your history: "what did I read about that yesterday?" Wisp AI answers from the pages you visited, with links. The search runs on your Mac' },
      { icon: 'phone', text: 'Handoff: tabs open on your iPhone show up in the command bar and on New Tab, and yours on your iPhone' },
  ]
  const WHATS_NEW = {
    version: '4.8.0',
    // the sheet's headline and the line under it: both from this release
    title: 'Spaces, and more room to work.',
    tagline: 'Tabs in spaces of their own, a Split View you can drag, little windows and your iPhone tabs.',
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
