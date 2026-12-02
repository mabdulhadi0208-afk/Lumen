# Lumen

Lumen is an Electron (Chromium) browser for Mac and Windows: just the browser. Since 4.0, Surge and Koi are separate Mac apps again, from their own repos (`mabdulhadi0208-afk/surge`, `mabdulhadi0208-afk/mabdulhadi0208-afk-koi`); Lumen only links to their downloads (Settings, Get Koi and YourperDock). The owner retired Surge on 2026-11-29 (its repo is being deleted). YourperDock (`mabdulhadi0208-afk/yourperdock`, 1.0.0) is the dock app that replaces Surge; since 4.6.3 Settings offers Koi and YourperDock (download: https://github.com/mabdulhadi0208-afk/yourperdock/releases/latest/download/YourperDock-mac-arm64.dmg) and Cmd K has Get YourperDock.

- Repo: `mabdulhadi0208-afk/lumen`, branch `main`
- Website: https://getlumen.info (GitHub Pages from the `gh-pages` branch, domain on GoDaddy). Keep the claude.ai copy in step too: https://claude.ai/artifact/7PLHZoZDB7J1WvQDCHh2ZA (artifact slug `33b51480-35c9-428a-ac2c-53ab06bcd50d`)
- Mac download: https://github.com/mabdulhadi0208-afk/lumen/releases/latest/download/Lumen-mac-arm64.dmg

## Rules (never break these)

1. NO EMOJIS anywhere in the app or the website, ever. Emojis in chat replies to the owner are fine.
2. Talk to the owner in Gen Z slang with emojis.
3. Jelly spring physics on every motion (`ui/spring.js`, `ui/jelly.js`): toned down, lively, no rubber-banding on scroll.
4. Before every release: test it, check for misplaced UI and bugs, and make sure the app does not crash or freeze when it auto-updates.
5. After every update, give the owner the website link and the Mac download link.
6. If the owner only asks a question, answer it. Do not build anything.
7. Tabs are on top by default. Cmd T opens a new tab. Cmd K opens the command bar.
8. Never commit signing keys, `.p12` files or secrets.
9. Always run commands in the background.
10. LITERALLY EVERYTHING gets a MASSIVE glow-up: every part of Lumen (every screen, page, popover, menu, right-click menu, dialog, button, animation, window and icon, Surge and Koi included), the website, and every release. Design language: docs/NOVA.md. Not a small polish: a big, obvious level-up every time.
11. Every Lumen update:
    - Update the website, all of it: re-take every Lumen screenshot on it from the new build, re-cut the film so it shows the newest features, and refresh every line of text (version, notes, Koi and Surge lines). Nothing on the site may be older than the release. The owner said (2026-11-26): "the photos and video is outdated in the site, every update update it and everything else in the site".
    - Rewrite `WHATS_NEW` in `ui/intro.js` with only that version's changes; remove everything from older versions. It is shown on demand only (the What's new sheet).
    - The owner removed the intro on 2026-12-01 ("also remove the intro"): Lumen plays no intro and no What's new film, on the first launch, after an update or after the update restart. Launch goes straight to the browser; after an update the Update pill only says "Updated to X.Y.Z" for a few seconds. Do not bring a film back unless the owner asks.
12. Surge, Koi and Grab each show a What's new intro once after they update (Lumen itself no longer plays one since 2026-12-01; the owner asked on 2026-11-27: "add intro updates to surge and koi and grab as well"). Every update of one of them rewrites its What's new with only that version's changes: Grab `WHATS_NEW` in `src/ui/app.js`, Koi `WHATS_NEW` in `renderer/app.html`, Surge's What's new constant. Grab also asks for macOS App Management when it opens without it.
13. Whenever the work touches anything with an auto-update feature, make the update experience look way, way better. In Lumen that means the update card (`ui/update.html`) and the restart flow, and the update bits in Surge and Koi.

## The hourly update

- The owner said (2026-11-27): "EVERY HOUR LITERALLY EVERYTHING GETS A GLOW UP AND FIX ALL THE LAG AND UPDATE THE SITE". So every hourly update has three parts, not one:
  1. A big, visible glow-up across the app, not only the new feature: pick screens, menus, pages and animations that have not been touched lately and level them up (docs/NOVA.md).
  2. A lag pass: measure (test/speed42.js, test/perf*.js, startup, tab switching, typing in the command bar, scrolling) and fix the slowest thing found, with the before and after numbers in the release notes.
  3. The whole website updated: every screenshot, the film when features changed, and every line of text.
- The hourly trigger asks for one improvement per hour. If an update is already in progress when it fires, hand the hourly update to a background agent and keep working on the current update.
- Only one release goes to `main` at a time: whichever finishes first ships, and the other one rebases on it and bumps to the next version before its own suite run.

## How to release

1. Bump `version` in `package.json` and push to `main`. Only a `package.json` change on `main` starts a release.
   - The owner said (2026-11-26): "Always remember no need for my permission to ship." Once the full suite passes on the exact release commit and sweep prints NO ERRORS, push the release to `main` without asking.
2. GitHub Actions (`.github/workflows/release.yml`) builds the app, runs the release gate and publishes it.
3. The release notes come from the bullet list in the release commit's message, so write that list for users.

## Live UI updates (4.7.0): shipping a UI-only change without a version bump

- A push to `main` that changes only `ui/` and/or `pages/` (plus, if you like, `test/`, `docs/` or `*.md`), with no `package.json`, `src/`, `build/` or anything else, ships as a live UI bundle: `.github/workflows/ui-live.yml` runs `node build/ui-bundle.js out` and uploads `ui-bundle.zip` then `ui-manifest.json` to the rolling `ui-live` pre-release (never marked latest, so the app updater, which follows `releases/latest`, is untouched). Do not bump the version for these.
- Lumen (`src/liveui.js`) checks it at launch (after 15 s) and every 4 hours, over HTTPS with curl like `src/updater.js`, checks the zip's sha256 and every file's sha256 against the manifest, refuses anything outside `ui/` and `pages/`, and unpacks it to `userData/ui/<id>/`. New windows (their chrome and Nova menus, `Window.loadChrome`) and the next `lumen://` page load use it; open windows keep what they loaded. The preloads, `src/` and native code are never live.
- Compatibility: the manifest's `base` is `package.json`'s version at that commit and `minShell` is `ui/MIN_SHELL` if that file exists, else `base`. Lumen takes a bundle only if `minShell <= its version <= base`, so a real release always supersedes older bundles. If a UI change needs main-process or preload changes (a new IPC channel, a new `PUBLIC_SETTINGS` key, a new `ui` action), it is not UI-only: make a real release.
- Guard: a chrome from a bundle must draw its tabs within 9 s; otherwise it is loaded once more, then the bundle is marked bad (never taken again), and the window and every new window go back to the built-in UI. Settings, About shows Interface refreshes: Built in, Refreshed (date), or Off. No pill: live refreshes are silent.
- Off in the Mac App Store build, when automatic updates are off, and in unpackaged runs unless `LUMEN_LIVEUI_BASE` is set (`test/liveui470.js` serves a fake release that way).
- Before pushing a UI-only change, run the suite as for a release (sweep NO ERRORS). Rule 11's website refresh, `WHATS_NEW` and release notes still apply to real releases only.

## Testing

- Run a test with `xvfb-run -a npx electron test/NAME.js --no-sandbox`. Each test prints PASS and FAIL lines; newer tests also write them to `/tmp/lumen-NAME.log`.
- Before every release, run the full suite on a git worktree of the exact release commit, with `node_modules` symlinked in.
- The suite: `adallow addbtn batch12 dark dark2 polish qol3 sweep trcard trcard2 v17 v20 readlater wave13 wave14 wave15 wave16 gsignin updatecard wave19 ytfix passkeys2 novamenus inpage home40 noapps sweep41 motion40 ai41 layout42 logos43 totop44 speed42 agent43 passkeys45 whatsnew4613 aimode445 shop446 heading447 parcellink448 notify449 twodigit4410 cleanlink4411 copylink4412 undoclose4414 reopenwin4415 closedlist4416 closedkeep4417 closedsearch4419 sharelinks4420 clipboard4421 downloads4422 passkeys4423 ghost4424 flow451 mono46 flow46 qol46 flowclip47 sounds461 ghost461 glide461 mono461 qol461 flow462 contrast462 glide462 ai462 ai463 contrast463 immersive463 theme464 dlpop465 ghost467 updbtn468 extpop469 dlkeep4610 perms4611 ext4612 bgsound4614 liveui470 signid471 icloudpw472 passkey473`.
  - `sweep` should print NO ERRORS.
  - `selftest.js` was already broken before these rules and is unrelated.

## Code map

- `src/main.js`: the main process.
  - `ipcMain.handle('ui', ...)` serves the browser chrome.
  - `ipcMain.handle('lumen', ...)` serves the internal `lumen://` pages.
  - `PUBLIC_SETTINGS` is the allowlist of settings the pages may change.
- `src/preload-ui.js`: the allowlist of channels the browser chrome may receive. Add new channels here.
- `separateAppsCheck()` in `src/main.js`: the one-time "Koi is now its own app" card (it said Surge and Koi before 4.6.2) for people upgrading from 3.x (flag `separateAppsShown`). Lumen never starts, hosts or installs Surge or Koi.
- `src/bgsound.js` (4.6.14): sound only from the tab you are on (setting `bgSoundPause`, on by default; `bgSoundSites` is the Always allow background sound list). The window's `bgSweep()` (called from `layout()`) pauses a tab's `<video>`/`<audio>` in every frame when it leaves the screen and plays only what Lumen paused when it comes back; Web Audio and players that will not pause are muted instead (`t.autoMuted`). Never paused: tabs on a call (`captureOf`), picture in picture, Keep Playing in the Background (`t.keepBg`, the tab speaker's `soundMenu()`), listed sites. `destroyView()` and `closePeek()` mute before closing. `test/bgsound4614.js` covers it.
- `src/liveui.js` (4.7.0): live UI updates, see the section above. `build/ui-bundle.js` builds the bundle (CI only, not shipped). `serveInternal()` and `Window.loadChrome()` in `src/main.js` and `makeView` in `src/nova.js` read files from `LiveUI.root()` / the window's `uiRoot`; the update card (`ui/update.html`) always comes from the built-in UI.
- `src/icloudpw.js` and `src/nativemsg.js` (4.7.2): iCloud Passwords, built in and on by default on a Mac (setting `icloudPasswords`). Never bundled: downloaded from the Chrome Web Store at runtime (CRX3 signature and Apple's ID checked) into userData/Extensions. `nativemsg.js` replaces electron-chrome-extensions' native messaging: only allowlisted hosts (`com.apple.passwordmanager` for iCloud Passwords), manifests from Chrome's, Edge's and Chromium's folders (else Apple's helper at its fixed macOS paths). Extensions can be turned off (`extOff`) and stay off. Electron runs the extension API layer in service workers only with its sandbox on, so tests (--no-sandbox) drive the worker code from the extension's popup page. No more "No passkey saved in Lumen" sheet: a site with no Lumen passkey goes on to the browser's own WebAuthn (Windows Hello on Windows).
- `src/fido.js` (4.7.3): on a Mac (and Linux) a get() with no Lumen passkey is rejected at once with NotAllowedError (Chrome's cancel), unless a FIDO security key is attached (HID usage page 0xF1D0: `ioreg -r -c IOHIDDevice` on a Mac, hidraw on Linux, cached 10 s, at most 200 ms) or the hidden setting `passkeySecurityKeyWait` is on: then the 30 s hand-off. Passkey autofill (`mediation: 'conditional'`) always stays pending. `LUMEN_FAKE_FIDO=1|0` fakes the key in tests (`test/passkey473.js`).
- Mac signing (4.7.1): release.yml signs with the Developer ID "Developer ID Application: Nauman Munir (F44TV4P765)" from the secrets `CSC_LINK` (base64 .p12) and `CSC_KEY_PASSWORD` (older names `MAC_DEVID_P12` / `MAC_DEVID_PASSWORD` still work), via `@electron/osx-sign` (hardened runtime, secure timestamp, `build/entitlements.mac.plist` on every binary), notarizes with `.github/ci/notarize.sh` (`APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`) and staples the app before zipping and the DMGs. Without `CSC_LINK` (forks) it is ad-hoc as before; a certificate without the Apple secrets fails the build. `src/signcheck.js`: the updater only installs a staged copy whose signature is valid and is ad-hoc or team F44TV4P765, and once Lumen runs with the Developer ID only team F44TV4P765 (`test/signid471.js`). electron-builder itself never signs (`identity: null`).
- `src/updater.js` and `ui/update.html`: the updater and its update card. Since 4.6.8 the card never opens by itself: updates check and download quietly, and once one is staged (status `ready`) the chrome shows a small emerald Update pill (`#btn-update`, styled in `ui/maison468.css`, `setUpdateButton` in `ui/ui.js`) in the toolbar's right cluster, or the sidebar's bottom row. Its state comes on the `update-button` channel (`updateButton()` in `src/main.js`). Click: `install(true)` with the restart screen. Right-click or its chevron: `updateMenu()` (Restart now, What's new in X.Y.Z = `Updater.whatsNew()`, the card on demand, and Later = `Updater.dismiss()`, hidden until the next launch). The card also opens for a manual Check for Updates. Quitting with a staged update runs `install(false, { fromQuit: true })` from `before-quit`: a detached `swap.sh` waits for Lumen to exit (well inside the 3 s quit watchdog), swaps the bundle, checks the new copy is whole and rolls back if not, and touches `just-updated` only on success, so the next launch plays What's new. `test/updbtn468.js` covers all of it with a fake staged update and a fake `Lumen.app` (`LUMEN_FAKE_BUNDLE`, unpackaged runs only).
- `src/mas.js`: true in the Mac App Store build (`process.mas`; `LUMEN_FAKE_MAS=1` in unpackaged test runs). It turns off the self-updater and hides the Koi and YourperDock links. Build: `.github/workflows/mas.yml`, `build/mas.config.js`, `build/entitlements.mas*.plist`; owner steps in `docs/APP_STORE.md`.
- Downloads: the list (`downloads` in `src/main.js`) is kept in `userData/downloads.json` since 4.6.10: at most 200 entries, private windows' downloads never written, saved about 500 ms after a change (`saveDownloadsSoon`) and synchronously in `flushAll()` (quit, the quit watchdog and the install-on-quit update all run it first), as a temp file renamed over the old one. `loadDownloads()` runs at start: running items become interrupted with an `offset`, ids carry on past the highest, a broken file is skipped with a log line. Retry (`retryDownload`) resumes with `session.createInterruptedDownload` when the partial file, url chain and offset are there, else starts again from the url. `test/dlkeep4610.js`.
- Extension toolbar popups (`electron-chrome-extensions` PopupView): since 4.6.9 `fitExtensionPopup()` in `src/main.js` refits each popup on every resize and move: 25 x 25 to 800 x 600, right-aligned under its button when it would overflow, clamped 8 px inside the window's content and the screen's work area (`fitExtensionPopupBounds`, tested by `test/extpop469.js`).
- `src/nova.js`, `ui/menu.html`, `ui/dialog.html`: the right-click menus and dialogs Lumen draws itself. Use `Nova.popupMenu(w, template)` instead of `Menu.buildFromTemplate(...).popup()` and `novaDialog(w, opts)` instead of `dialog.showMessageBox`; both fall back to the native ones if the Nova view fails.
- `ui/`: the browser chrome (`ui.js`, `ui.css`, `intro.js`, `icons.js`). `ui/intro.js` only holds `WHATS_NEW`; `openWhatsNew()` and `noteUpdated()` in `ui.js` draw the What's new sheet and the "Updated to" pill note. The Maison look is the top layers: `ui/maison45.css` + `ui/maison46.css` for the chrome, `pages/maison45.css` + `pages/maison46.css` for the `lumen://` pages. `test/mono46.js` fails on any colour but the one accent; `test/flow451.js` and `test/flow46.js` check every flow hover keeps its label readable.
- `build/make-installer-art.js`: renders the DMG background and the Windows installer bitmaps in the Maison look.
- `pages/`: the internal `lumen://` pages (Settings, New Tab and so on).
