/* What's new in Lumen, the list (4.7.2).
   The owner removed the intro on 2026-12-01 ("also remove the intro"): Lumen plays no film of its own any more. No
   first-run intro, no What's new film after an update, no full-screen arrival after the update restart. Launch goes
   straight to the browser. After an update the Update pill says "Updated to X.Y.Z" for a few seconds (ui.js
   noteUpdated); clicking it, or asking for What's new (the command bar, Settings > About, the Update button's menu),
   opens a calm sheet that lists the items below (ui.js openWhatsNew).
   Every release rewrites WHATS_NEW with only that version's changes. */
;(function () {
  const WHATS_NEW = {
    version: '4.7.2',
    // the sheet's headline and the line under it: both from this release
    title: 'Your iCloud Keychain, right here.',
    tagline: 'iCloud Passwords is built into Lumen and on from the start.',
    items: [
      { icon: 'key', text: 'iCloud Passwords is built in and on: passwords and verification codes from iCloud Keychain fill in as you sign in' },
      { icon: 'check', text: 'Connect it once with the 6-digit code your Mac shows. Settings, Passwords says if it is connected, and turns it off if you like' },
      { icon: 'shield', text: 'No more "No passkey saved in Lumen" sheet: when Lumen has no passkey for a site, it hands the request to your security key, or the site offers its other ways to sign in' },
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
