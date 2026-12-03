# Lumen for iPhone and iPad

A native SwiftUI app with WKWebView. Apple requires every iOS browser to use WebKit, so this is separate from the
Electron desktop app. Same Maison look: paper and ink, one emerald accent, Instrument Serif and Geist.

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
7. App Review notes for a browser, for example: "Lumen is a web browser built on WKWebView. No account is needed.
   It collects no data; tabs and settings stay on the device. Camera, microphone and location are only requested
   when a website asks for them."
8. App Privacy in App Store Connect: Data Not Collected.

## Privacy

`PrivacyInfo.xcprivacy`: no tracking, no data collected; UserDefaults declared with reason CA92.1. 1.1 adds no
other required-reason API (no file timestamps, disk space or boot time). Lumen AI sends page text to Anthropic only
when the person asks, with their own key, so it is not data the developer collects. Search suggestions go to the
chosen search engine while typing and can be turned off.
`ITSAppUsesNonExemptEncryption` is NO.
