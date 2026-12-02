/* What's new in Lumen, the list (4.7.4).
   The owner removed the intro on 2026-12-01 ("also remove the intro"): Lumen plays no film of its own any more. No
   first-run intro, no What's new film after an update, no full-screen arrival after the update restart. Launch goes
   straight to the browser. After an update the Update pill says "Updated to X.Y.Z" for a few seconds (ui.js
   noteUpdated); clicking it, or asking for What's new (the command bar, Settings > About, the Update button's menu),
   opens a calm sheet that lists the items below (ui.js openWhatsNew).
   Every release rewrites WHATS_NEW with only that version's changes. */
;(function () {
  const WHATS_NEW = {
    version: '4.7.4',
    // the sheet's headline and the line under it: both from this release
    title: 'Apple Passwords, and only Apple Passwords.',
    tagline: 'One password manager, one menu, and sign-ins that never spin.',
    items: [
      { icon: 'key', text: 'Apple Passwords is Lumen\'s password manager: while iCloud Passwords is connected, Lumen\'s own fill menu and save prompt stay away, so a sign-in field never shows two popups' },
      { icon: 'shield', text: 'Lumen no longer uses passkeys: sites offer your password instead, filled by Apple Passwords, with no spinning' },
      { icon: 'check', text: 'Lumen\'s own saved passwords stay safe and step in only when iCloud Passwords is off or not available on this Mac' },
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
