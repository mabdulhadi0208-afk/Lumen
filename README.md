# Wisp

Wisp is the browser people know; inside, it is still Lumen: the repo, the bundle (`Lumen.app`, Finder shows Wisp), the `lumen://` pages, the settings folder and the release files keep that name.

A fast, private desktop browser for Mac and Windows. Chromium engine, so every site works like it does in Chrome, with a calmer, springy interface on top.

Website: https://getlumen.info

## What is built in

- Jelly spring physics everywhere (about 15% overshoot, 2-3 wobbles), critically damped scrolling, vertical tabs with drag to reorder, pinned tabs, tab sleeping
- Tabs in a sidebar or across the top (Option+Cmd+S to switch)
- Command bar (Cmd+T / Cmd+K / Cmd+L): search, open tabs, history, bookmarks, actions, inline autocomplete
- Ad and tracker blocking (Ghostery engine), Global Privacy Control, HTTPS upgrade option
- Chrome extensions and the Chrome Web Store
- Password manager: saves, autofills, suggests strong passwords, CSV import from Chrome, Touch ID to reveal
- Encrypted sync of bookmarks, passwords and settings through iCloud Drive, Dropbox, Google Drive or OneDrive
- Import bookmarks and extensions from Chrome, Brave, Edge or Arc
- Split view, reader mode, picture in picture, screenshots, find in page, zoom, private windows
- Site permissions (camera, mic, location, notifications) with per-site memory
- Downloads manager, history, bookmarks, session restore, reopen closed tab
- Self-updater from GitHub Releases (works without an Apple developer certificate)
- Default browser support, PDF viewer, spellcheck

## Run it

```
npm install
npm start
```

## Build the Mac app

```
npm install
npm run dist:mac
```

The DMG and ZIP land in `dist/`. Builds are ad-hoc signed. The first time, right-click Wisp in Applications and choose Open.
If macOS says the app is damaged, run `xattr -cr /Applications/Lumen.app` once.

## Releases and auto-update

Bump `version` in package.json and push to main (or push a tag like `v1.0.1`). The GitHub workflow builds Mac (Apple Silicon and Intel) and Windows, then publishes a release.
Installed copies of Wisp check `mabdulhadi0208-afk/lumen` releases and update themselves.

## Shortcuts

| | Mac |
|---|---|
| New tab / command bar | Cmd T, Cmd K |
| Address | Cmd L |
| Toggle sidebar | Shift Cmd S |
| Split view | Shift Cmd \ |
| Reader mode | Shift Cmd E |
| Picture in picture | Shift Cmd P |
| Reopen closed tab | Shift Cmd T |
| Find | Cmd F |
| Private window | Shift Cmd N |
