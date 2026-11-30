# Lumen on the Mac App Store

The store build is the same Lumen, sandboxed, signed for the App Store, built by `.github/workflows/mas.yml` with
`build/mas.config.js` and the entitlements in `build/entitlements.mas.plist` and `build/entitlements.mas.inherit.plist`.

## What the store build changes (`src/mas.js`, true when `process.mas`)

- The self-updater is off: no update card, no Check for Updates (app menu, Cmd K), no restart-to-update, no
  Automatic updates switch. About Lumen says the App Store keeps Lumen up to date.
- No links to apps downloaded outside the store: the Get Koi and YourperDock section in Settings, its Cmd K items and the
  one-time "Koi is now its own app" card are gone.
- Everything else (tabs, Cmd K, Settings, ad blocking lists as data, passkeys, Lumen AI with your own key) is unchanged.
- `LUMEN_FAKE_MAS=1` turns store mode on in an unpackaged run, for tests only.

## Owner checklist

1. developer.apple.com, Identifiers: register an explicit macOS App ID with Bundle ID `com.getlumen.info.lumen`.
   Add an App Group `TEAMID.com.getlumen.info.lumen` (your Team ID in place of TEAMID) if Apple asks for it.
2. Certificates: make an **Apple Distribution** certificate and a **Mac Installer Distribution** certificate.
   Export each from Keychain Access as a `.p12` with the same password.
3. Profiles: make a **Mac App Store** distribution provisioning profile for `com.getlumen.info.lumen` with the Apple
   Distribution certificate. Download the `.provisionprofile`.
4. App Store Connect, Apps, New App: platform macOS, name Lumen (or "Lumen Browser" if taken), Bundle ID
   `com.getlumen.info.lumen`, SKU `lumen-mac`.
5. App Store Connect, Users and Access, Integrations: make an API key (App Manager role), download the `.p8`.
6. GitHub, `mabdulhadi0208-afk/lumen`, Settings, Secrets and variables, Actions, add:
   - `APPLE_MAS_APP_P12`: `base64 -i distribution.p12`
   - `APPLE_MAS_INSTALLER_P12`: `base64 -i installer.p12`
   - `APPLE_MAS_P12_PASSWORD`: the password of both `.p12` files
   - `APPLE_MAS_PROVISIONPROFILE`: `base64 -i Lumen.provisionprofile`
   - `APPLE_API_KEY_P8`: `base64 -i AuthKey_XXXX.p8`
   - `APPLE_API_KEY_ID`, `APPLE_API_ISSUER_ID`, `APPLE_TEAM_ID`
7. Actions, Mac App Store, Run workflow (or push a tag `mas/4.6.4`). It builds, checks the signature and the sandbox,
   and uploads. Without every secret it only makes an unsigned test build and says which secrets are missing.
8. In App Store Connect pick the build under the version, fill in the listing below, and submit for review.

## What to fill in on App Store Connect

- Privacy nutrition label: **Data Not Collected**. Lumen has no accounts, analytics or servers. Lumen AI sends your
  prompts and page text to Anthropic only when you use it, with your own API key; say so in the privacy policy.
- Privacy policy and support URL: https://getlumen.info
- Screenshots: 2880 x 1800 (16:10), from the current build, light and dark.
- Description: a fast, private Chromium browser with built-in ad and tracker blocking, passwords and passkeys,
  split view, reader mode, parcels tracking and Lumen AI.
- Keywords: browser,web,private,ad blocker,tabs,chromium,fast,privacy,reader,passkeys
- Category: Productivity.
- Age rating: answer "Unrestricted Web Access" yes, which makes it 17+ (expected for every browser).

## Review risks

- Browsers are allowed on the Mac App Store (Chromium-based ones too).
- 4.2 Minimum functionality: fine, Lumen is a full browser with its own features.
- 2.5.2 No downloading or running code: the self-updater is off; ad-block lists are data. Chrome extensions from the
  Chrome Web Store are the open question: if review objects, turn extensions off in store mode.
- 2.4.5 / 3.x outside downloads: the Koi and YourperDock links are hidden in the store build.
- "Open in Safari" in the passkey dialog runs `/usr/bin/open`; if the sandbox blocks it, it fails quietly.
