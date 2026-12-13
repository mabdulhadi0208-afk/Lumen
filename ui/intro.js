/* What's new in Wisp, the list (4.8: Lumen is now Wisp).
   The owner removed the intro on 2026-12-01 ("also remove the intro"): Lumen plays no film of its own any more. No
   first-run intro, no What's new film after an update, no full-screen arrival after the update restart. Launch goes
   straight to the browser. After an update the Update pill says "Updated to X.Y.Z" for a few seconds (ui.js
   noteUpdated); clicking it, or asking for What's new (the command bar, Settings > About, the Update button's menu),
   opens a calm sheet that lists the items below (ui.js openWhatsNew).
   Every release rewrites WHATS_NEW with only that version's changes. */
;(function () {
  const ALL = [
      { icon: 'sparkle', text: 'A whole new Wisp AI: a floating sheet in the colours of your app icon, a calm welcome with ideas that fit the page you are on, and answers that read like a well set article' },
      { icon: 'globe', text: 'Answers with sources: Wisp AI searches and reads the web when it helps, numbers every fact it took from a page, and shows the sources as cards you can open, one by one or all at once' },
      { icon: 'tabs', text: 'Pick what it reads: This page, All tabs, your History or just the text you selected, right in the box you type in. On a video it reads the captions too' },
      { icon: 'bolt', text: 'Auto model: quick jobs like define, translate or shorten get the fast model, questions get the smart one that thinks first. You can watch it think, then fold the thoughts away' },
      { icon: 'history', text: 'Saved chats: every conversation keeps its thread, follow-up questions are one click away, and your chats are saved on this Mac only. Chats in private windows are never saved' },
      { icon: 'moon', text: 'The page next to Wisp AI stays bright: no dim film over it while the panel is open, and no dark flash when you close it' },
      { icon: 'reload', text: 'Stop, regenerate, copy or edit your last question, and long answers no longer stop halfway: Wisp AI picks up where it left off, even when you switch tabs or the network blinks' },
  ]
  const WHATS_NEW = {
    version: '4.8.0',
    // the sheet's headline and the line under it: both from this release
    title: 'Wisp AI, rebuilt.',
    tagline: 'Smarter answers with sources, a beautiful new sheet, and chats that never stop halfway.',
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
