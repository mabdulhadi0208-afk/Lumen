# Lumen for iPhone and iPad

A native SwiftUI app with WKWebView. Apple requires every iOS browser to use WebKit, so this is separate from the
Electron desktop app. Same Maison look: paper and ink, one emerald accent, Instrument Serif and Geist.

- Bundle ID: `com.getlumen.info.lumen` (Team F44TV4P765), iOS and iPadOS 17 or later.
- Project: `ios/project.yml` (XcodeGen). There is no checked-in `.xcodeproj`: run `brew install xcodegen && xcodegen` in `ios/`.
- CI: `.github/workflows/ios.yml` (run it by hand, or push a tag such as `ios/1.0`).

## 1.0

Tabs (a tab grid, swipe the address bar to move between tabs), the address and search bar (bottom on iPhone, top on
iPad), back and forward swipes, pull to refresh, Share, the New Tab (clock, greeting, search, favourites), Settings
(search engine, appearance, clear website data, About), the app icon and the privacy manifest.

Planned for 1.1: Lumen AI (your own Anthropic key, in the Keychain), Reader mode, content blocking, Private tabs,
downloads into Files, Find in page, bookmarks and history with suggestions.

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
4. Actions, iOS, Run workflow. It always builds and runs the unit tests on an iPhone simulator. With all the secrets
   set it also archives, exports the `.ipa` (build number = the run number) and uploads it to App Store Connect.
5. TestFlight: wait for processing, answer the export compliance question if asked (the app declares it uses only
   standard HTTPS), add yourself as a tester and try it on an iPhone and an iPad.
6. Screenshots for the App Store page: 6.9 inch iPhone (1320 x 2868) and 13 inch iPad (2064 x 2752).
7. App Review notes for a browser, for example: "Lumen is a web browser built on WKWebView. No account is needed.
   It collects no data; tabs and settings stay on the device. Camera, microphone and location are only requested
   when a website asks for them."
8. App Privacy in App Store Connect: Data Not Collected.

## Privacy

`PrivacyInfo.xcprivacy`: no tracking, no data collected; UserDefaults declared with reason CA92.1.
`ITSAppUsesNonExemptEncryption` is NO.
