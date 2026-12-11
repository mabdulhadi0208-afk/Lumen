# Wisp for iPhone and iPad

Since 1.3 the iOS app is called Wisp (Home Screen name "Wisp", App Store name "Wisp Browser"). Only the names people
see changed: the bundle ID, the App Store record, the `Lumen` target, scheme and module, file names, the tip product
IDs, UserDefaults keys, the Keychain item and the Application Support/Lumen folder all stay as they were, so nobody
loses data and the store record carries on. The sections for 1.0 to 1.2 below say Lumen, as the app was called then.

A native SwiftUI app with WKWebView. Apple requires every iOS browser to use WebKit, so this is separate from the
Electron desktop app. Since 1.4 it has the Wisp look (`Lumen/Theme.swift`): cool neutrals with a breath of the
accent, and one accent that follows the app icon you choose (violet by default, 12 colours), Instrument Serif and Geist.

- Bundle ID: `com.getlumen.info.lumen` (Team F44TV4P765), iOS and iPadOS 17 or later.
- Project: `ios/project.yml` (XcodeGen). There is no checked-in `.xcodeproj`: run `brew install xcodegen && xcodegen` in `ios/`.
- CI: `.github/workflows/ios.yml`. A run started by hand builds and runs the unit tests; it archives and uploads to
  TestFlight only when started with `upload` set to true, or on a tag push such as `ios/1.1`.
- Screenshots: `.github/workflows/ios-shots.yml` (6.9 inch iPhone and 13 inch iPad, light and dark).

## 1.0

Tabs (a tab grid, swipe the address bar to move between tabs), the address and search bar (bottom on iPhone, top on
iPad), back and forward swipes, pull to refresh, Share, the New Tab (clock, greeting, search, favourites), Settings
(search engine, appearance, clear website data, About), the app icon and the privacy manifest.

## 1.1

- Content blocking: about 370 ad and tracker hosts compiled into a WKContentRuleListStore list on first launch
  (cached by WebKit, recompiled only when its content changes), blocked as third-party loads, plus hiding of empty
  Google ad slots. Settings, Content blocking (on by default) and a per-site switch in the More menu (an
  `ignore-previous-rules` rule with `if-top-url`). The list is `Lumen/Resources/blocklist.txt`.
- Reader: a Readability-style extractor (`ReaderScript` in `Reader.swift`) that returns blocks (headings,
  paragraphs, quotes, list items, code, images), shown natively in Maison: Instrument Serif, a 680 pt column,
  text size 15 to 30, serif or sans body, reading time.
- Private tabs: their own non-persistent WKWebsiteDataStore (shared by the private tabs, thrown away when the last
  one closes), never saved or added to history; an ink chrome with a Private chip, a private New Tab page, and a
  Tabs / Private switch in the tab grid.
- Find in page (`findInteraction`, Cmd F).
- Bookmarks and history (JSON in Application Support/Lumen), a Library sheet with search, groups and swipe
  actions, and address-bar suggestions ranked from bookmarks, history and the search engine (OpenSearch
  suggestions, can be turned off in Settings).
- Downloads with WKDownload into Documents/Downloads (Files, On My iPhone, Lumen), a downloads list with progress,
  share sheet and Show in Files.
- Lumen AI (optional): your own Anthropic API key in the Keychain, `claude-opus-5-5`, streamed from the Messages
  API to summarize or ask about the page. Page text goes to Anthropic only when you ask.
- New tabs for target=_blank and window.open (so sign-in popups work), link menus with Open in New Tab, Open in
  Private Tab, Copy Link and Add Bookmark, a page error panel, and tel:, mailto: and App Store links handed to iOS.
- iPad: a tab strip under the top bar, and keyboard shortcuts: Cmd T, Shift Cmd N, Cmd W, Cmd L, Cmd K (command
  bar), Cmd F, Cmd R, Cmd D, Cmd Y, Cmd [ and ], Shift Cmd [ and ], Shift Cmd R (Reader), Cmd comma.
- Dynamic Type (fonts scale with `relativeTo:`), VoiceOver labels and actions, light and dark, haptics on tab actions.
- Passwords: iOS Password AutoFill works in the web views as is; Lumen adds nothing that gets in its way.
- Unit tests in `LumenTests`: URL input, suggestion ranking, bookmark and history round trips, the Reader
  extractor (also run for real in a WKWebView), the blocker rules (also compiled by WebKit), Lumen AI's request and
  stream parsing, and download file names.

## 1.2

- Support Lumen, a tip jar with StoreKit 2 (`TipJar.swift`, `TipJarView.swift`). Three consumables:
  `com.getlumen.info.lumen.tip.small` (Small tip, 1.99 USD tier), `com.getlumen.info.lumen.tip.medium` (Medium tip,
  4.99 USD tier) and `com.getlumen.info.lumen.tip.large` (Large tip, 9.99 USD tier). Settings, Support Lumen and the
  Support Lumen command in the command bar open the sheet. Prices are always StoreKit's localized `displayPrice`.
  States: loading, not available (a calm Try Again), buying, pending (Ask to Buy), failed, cancelled (quietly back to
  the list) and a thank-you. Tips unlock nothing. The number of tips is kept on the device (`tipCount` in
  UserDefaults) and Settings says "Thank you for supporting Lumen." once there is one. Every transaction is finished,
  and `Transaction.updates` is listened to from launch (Ask to Buy approvals and unfinished transactions).
- iPhone Duo (the foldable, iOS 27): unfolded, Lumen uses the wide layout (top bar and tab strip, as on iPad).
  The inner screen is about 549 pt wide but keeps a compact size class, so the layout follows the window's size
  inside the safe area (`LayoutRule` in `Layout.swift`: regular width, or at least 500 x 600 pt), not only the size
  class. It switches live as the device folds and unfolds, with no tab state lost (the tab screen keeps its identity);
  the folded outer screen and iPhones in landscape keep the phone layout. The paper runs under the camera strip on
  the right edge; no control sits there. The keyboard never flips the layout.
- `Lumen.storekit`: the three tips for local testing. XcodeGen wires it to the scheme's Run action
  (`storeKitConfiguration`), so Run in Xcode buys from it without App Store Connect.
- The Lumen AI free-for-good flag (`AIEntitlement.swift`), for a future paid built-in AI. See below.
- `-LumenShot tips` opens the tip sheet for the in-app purchase review screenshot (`iphone-light-7-tips`). In
  screenshot runs the tips come from `ShowcaseTipBackend` (US prices) instead of the App Store.
- Unit tests: the tip jar's product ids, price ordering and state machine against a fake store (`TipStoreBackend`),
  the StoreKit configuration file, the AI flag's grant, merge, heal and never-revoke rules with in-memory stores,
  and the wide-layout decision (iPad, iPhone, iPhone Duo folded and unfolded).

### Lumen AI stays free, for good: `aiLegacyFree`

The owner's promise: everyone who unlocked Lumen AI for free before a paid built-in AI arrives keeps it free.

- `AIEntitlement.shared.legacyFree` is set the first time someone saves an Anthropic key or asks Lumen AI something,
  and at launch (and whenever Lumen comes forward) for anyone who already has a key saved, which covers everyone
  coming from 1.1. It is never cleared, also not when the key is removed or Lumen AI is turned off.
- It is stored twice: in the Keychain on the device (service `com.getlumen.info.lumen.entitlement`, account
  `aiLegacyFree`, the value `granted <seconds since 1970>`) and in iCloud key-value storage (`aiLegacyFree` = true,
  `aiLegacyFreeSince` = seconds since 1970), so it survives a reinstall and reaches the person's other devices. The
  earliest date found anywhere is the grant date (`grantedAt`) and is written back to any store missing it.
- Settings, Lumen AI shows "Lumen AI stays free for you, for good." when it is set. Nothing else changes in 1.2.

How a future paid AI must honour it:

1. Before showing any paywall, call `AIEntitlement.shared.refresh()` (and `NSUbiquitousKeyValueStore.default
   .synchronize()`), then check `legacyFree`. If it is true, Lumen AI is fully unlocked, with no purchase, trial
   limit or upsell, for good. Never remove the flag or add an expiry.
2. Grant it before the paid AI ships to anyone who qualifies: keep `check { Keychain.read() != nil }` at launch and
   `grant()` on key save and on use, so an update that brings the paywall still grants first, then checks.
3. As a second check, use `AppTransaction.shared`: if its `originalAppVersion` (the build number,
   `CFBundleVersion`, of the first copy the person got) is older than the build of the paid AI release, treat them as
   a legacy user too, and call `grant()` so the flag is written. iCloud being off or the Keychain being wiped then
   cannot lose the promise.
4. Keep the paid entitlement and `aiLegacyFree` separate: a refund or an expired subscription never touches the flag.

App Store Connect for 1.2:

- In-App Purchases: create the three consumables above (Reference Name and Display Name as listed, a short
  description such as "A tip that keeps Lumen going. It unlocks nothing."), the price tiers, and the review screenshot
  (`iphone-light-7-tips` from the screenshots run). Add them to the 1.2 version before submitting it.
- iCloud: the app now has the `com.apple.developer.ubiquity-kvstore-identifier` entitlement. On
  developer.apple.com, Identifiers, `com.getlumen.info.lumen`, turn on iCloud (no containers are needed for key-value
  storage), then regenerate the iOS App Store profile and update `APPLE_IOS_PROVISIONPROFILE`. Without that the
  upload's export fails because the profile lacks the entitlement.
- App Privacy stays Data Not Collected: tips are handled by Apple, and the flag never leaves the person's devices
  and iCloud.

## 1.3: Wisp

- The app is Wisp: `CFBundleDisplayName` is Wisp, and every string in the interface says Wisp (Wisp AI, Support
  Wisp, Make Wisp your default, Files, On My iPhone, Wisp). The Files folder name follows the display name.
- A new icon, the Wisp W, in twelve colours: Sunset, Teal, Violet (the primary icon, `AppIcon`), Emerald, Rose,
  Gold, Ocean, Candy, Berry, Lime, Glacier and Graphite (`AppIcon-<Name>`). Each set is a single 1024 px iOS icon
  with a light image, an iOS 18 dark appearance and a tinted appearance (opaque RGB, no alpha). `project.yml` sets
  `ASSETCATALOG_COMPILER_INCLUDE_ALL_APPICON_ASSETS` and lists `ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES`, so
  Xcode writes `CFBundleAlternateIcons` into the built Info.plist.
- Settings, Appearance, App Icon (`AppIconPicker.swift`): a grid of the twelve icons (180 px `IconPreview-<colour>`
  image sets, light and dark, because app icon sets cannot be loaded as images), the chosen one ringed. It calls
  `UIApplication.setAlternateIconName` (nil for Violet) and keeps the choice in UserDefaults `appIcon` (default
  `violet`); if iOS refuses, the choice goes back and a note says so. Opening the screen re-syncs the choice with the
  icon iOS shows.
- The start page matches the icon: the new default wallpaper, Icon Colours (`Wallpaper.colour`), paints the photo
  slot (the Cards hero, Smoked Glass, Centre, Sheet, Clock, and a resume card with no screenshot) with
  `WispGradient`, a multi-stop gradient with soft blobs and light from the top, in the icon's light or dark palette
  (the chosen appearance, or the system's when it is Automatic; the page itself always draws white text on dark).
  The other layouts get a deep wash of the same colours. Dots, rings and the brand mark follow the icon too. Someone
  who picked Lake at Dusk, City at Night or Plain themselves keeps it. The palette lives in `WispPalette.swift`.
- `LumenMark` (the asset name is kept) is now the Violet Wisp icon.

App Store Connect for 1.3: rename the iOS app to "Wisp Browser" (App Information, Name. The record "Lumen: Browser"
also holds the Mac app: check whether the name is shared across both platforms before changing it), and update the subtitle, description, keywords, promotional text and screenshots so
they say Wisp. The tip products' display text can say Wisp; their product IDs stay `com.getlumen.info.lumen.tip.*`.

## Owner checklist

1. App Store Connect, Apps, New App: platform iOS, name Lumen, bundle ID `com.getlumen.info.lumen`, SKU `lumen-ios`.
   If the macOS record already exists, add the iOS platform to that same record instead (one record can hold both,
   with Universal Purchase).
2. developer.apple.com, Profiles, new profile: Distribution, App Store Connect, platform iOS, App ID
   `com.getlumen.info.lumen`, your Apple Distribution certificate. Download it.
3. GitHub, Settings, Secrets and variables, Actions:
   - `APPLE_DIST_P12`: the Apple Distribution certificate as a base64 `.p12` (`base64 -i dist.p12 | pbcopy`).
     If it is missing, the workflow uses `APPLE_MAS_APP_P12` (the same kind of certificate, already set for the Mac build).
   - `APPLE_DIST_P12_PASSWORD`: its password (falls back to `APPLE_MAS_P12_PASSWORD` with `APPLE_MAS_APP_P12`).
   - `APPLE_IOS_PROVISIONPROFILE`: the iOS App Store profile from step 2, base64.
   - `APPLE_API_KEY_P8`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER_ID`: the App Store Connect API key (already set for the Mac build).
4. Actions, iOS, Run workflow, with upload ticked (or push a tag `ios/1.1`). It always builds and runs the unit tests on
   an iPhone simulator. With upload on and all the secrets set it also archives, exports the `.ipa` (build number = the run number) and uploads it to App Store Connect.
5. TestFlight: wait for processing, answer the export compliance question if asked (the app declares it uses only
   standard HTTPS), add yourself as a tester and try it on an iPhone and an iPad.
6. Screenshots for the App Store page: 6.9 inch iPhone (1320 x 2868) and 13 inch iPad (2064 x 2752).
7. App Review notes for a browser, for example: "Wisp is a web browser built on WKWebView. No account is needed.
   It collects no data; tabs and settings stay on the device. Camera, microphone and location are only requested
   when a website asks for them."
8. App Privacy in App Store Connect: Data Not Collected.

## Privacy

`PrivacyInfo.xcprivacy`: no tracking, no data collected; UserDefaults declared with reason CA92.1. 1.1 adds no
other required-reason API (no file timestamps, disk space or boot time). Lumen AI sends page text to Anthropic only
when the person asks, with their own key, so it is not data the developer collects. Search suggestions go to the
chosen search engine while typing and can be turned off.
`ITSAppUsesNonExemptEncryption` is NO.
