// Wisp (4.8): Lumen is called Wisp for people, Lumen stays inside for machines. The app menu and About name, the
// appIcon setting (12 colours, default violet, public), the Settings picker, the Dock icon call, New Tab recolouring
// live, userData still under Lumen, the updater's file names, and the bundle's display name.
// Run: xvfb-run -a npx electron test/wisp480.js --no-sandbox   (log: /tmp/lumen-wisp480.log)
const fs = require('fs'), path = require('path'); const { app, Menu, nativeImage } = require('electron')
fs.rmSync('/tmp/lumen-wisp480', { recursive: true, force: true }); app.setPath('userData', '/tmp/lumen-wisp480')
// an old Lumen icon choice, to see it carried over to the nearest Wisp colour
fs.mkdirSync('/tmp/lumen-wisp480', { recursive: true }); fs.writeFileSync('/tmp/lumen-wisp480/settings.json', JSON.stringify({ appIcon: 'mint', introSeen: true }))
// the Dock is macOS only: a stand-in records what Wisp hands it
const dockCalls = []
if (!app.dock) Object.defineProperty(app, 'dock', { configurable: true, value: { setIcon: img => dockCalls.push(img), show() {}, hide() {}, setMenu() {}, setBadge() {}, downloadFinished() {}, bounce() { return 0 }, cancelBounce() {} } })
else { const real = app.dock.setIcon.bind(app.dock); app.dock.setIcon = img => { dockCalls.push(img); return real(img) } }
const L = require('../src/main.js'); const wait = ms => new Promise(r => setTimeout(r, ms))
const LOG = '/tmp/lumen-wisp480.log'; fs.writeFileSync(LOG, '')
let fails = 0; const ok = (c, m) => { const l = (c ? 'PASS ' : 'FAIL ') + m; console.log(l); fs.appendFileSync(LOG, l + '\n'); if (!c) fails++ }
const until = async (f, ms = 5000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { const v = await f(); if (v) return v } catch {} await wait(100) } return null }
const ROOT = path.join(__dirname, '..')
const ICONS = ['violet', 'sunset', 'teal', 'emerald', 'rose', 'gold', 'ocean', 'candy', 'berry', 'lime', 'glacier', 'graphite']

app.whenReady().then(async () => {
  await wait(4000); const w = L.windows[0]
  // ---- names: Wisp for people, Lumen for machines
  ok(app.getName() === 'Lumen' && /[/\\]lumen-wisp480$/.test(app.getPath('userData')), 'the internal name stays Lumen (userData is where it was): ' + app.getName())
  const src = fs.readFileSync(path.join(ROOT, 'src/main.js'), 'utf8')
  ok(/app\.setName\('Lumen'\)/.test(src) && /setAboutPanelOptions\(\{ applicationName: BRAND/.test(src) && /const BRAND = 'Wisp'/.test(src), 'main keeps app.setName(Lumen) and names the About panel Wisp')
  const menu = Menu.getApplicationMenu(), labels = []
  const walk = items => { for (const i of items) { labels.push(i.label); if (i.submenu) walk(i.submenu.items) } }; walk(menu.items)
  if (process.platform === 'darwin') {
    ok(menu.items[0].label === 'Wisp', 'the app menu is called Wisp')
    for (const l of ['About Wisp', 'Hide Wisp', 'Quit Wisp', 'Wisp Settings...']) ok(labels.includes(l), 'app menu has ' + l)
  } else {
    // the app menu is macOS only: check its template in the source instead
    for (const l of ["label: 'Wisp', submenu", "label: 'About Wisp'", "label: 'Hide Wisp'", "label: 'Quit Wisp'", "label: 'Wisp Settings...'"]) ok(src.includes(l), 'app menu template has ' + l)
  }
  ok(labels.includes('Wisp AI') && !labels.some(l => /\bLumen\b/.test(l || '')), 'no menu item says Lumen: ' + labels.filter(l => /Lumen/.test(l || '')).join(', '))
  ok(w.win.getTitle() === 'Wisp' || /Wisp|New Tab/.test(w.win.getTitle()), 'the window is titled Wisp: ' + w.win.getTitle())

  // ---- the appIcon setting
  ok(L.D.settings.get('appIcon') === 'emerald', 'an old Lumen icon choice (Mint) became the nearest Wisp colour (Emerald): ' + L.D.settings.get('appIcon'))
  ok(/appIcon: 'violet'/.test(fs.readFileSync(path.join(ROOT, 'src/data.js'), 'utf8')), 'the default app icon is violet')
  ok(/'appIcon'/.test(src.slice(src.indexOf('const PUBLIC_SETTINGS'), src.indexOf('const PUBLIC_SETTINGS') + 4000)), 'appIcon is in PUBLIC_SETTINGS')
  ok(JSON.stringify(L.__appIcon.ICONS) === JSON.stringify(ICONS), '12 colours: ' + L.__appIcon.ICONS.join(' '))
  for (const id of ICONS) for (const m of ['light', 'dark']) {
    const f = path.join(ROOT, 'assets/wisp-icons/dock', `${id}-${m}.png`), p = path.join(ROOT, 'pages/icons', `${id}-${m}.png`), mst = path.join(ROOT, 'assets/wisp-icons', `${id}-${m}.png`)
    const img = nativeImage.createFromPath(f), sz = img.getSize(), pi = nativeImage.createFromPath(p).getSize(), ms = nativeImage.createFromPath(mst).getSize()
    if (!(sz.width === 512 && pi.width === 128 && ms.width === 512)) ok(false, `${id}-${m}: dock ${sz.width}, picker ${pi.width}, master ${ms.width}`)
  }
  ok(true, 'every colour ships a 512 master, a 512 Dock icon and a 128 picker icon, light and dark')
  // the Dock icon: macOS shape, transparent corners (the margin), an opaque middle
  const bm = nativeImage.createFromPath(path.join(ROOT, 'assets/wisp-icons/dock/violet-light.png')).toBitmap()
  ok(bm[3] === 0 && bm[(256 * 512 + 256) * 4 + 3] === 255, 'the Dock icon has the macOS margin (transparent corner, solid middle)')

  // ---- the Settings picker
  const t = w.createTab('lumen://settings/appearance', { active: true })
  const pg = s => t.view.webContents.executeJavaScript(s)
  await until(() => pg(`document.querySelectorAll('#appicon [data-ic]').length === 12`), 8000)
  ok(await pg(`document.querySelectorAll('#appicon [data-ic]').length`) === 12, 'Settings, Appearance shows 12 app icons')
  ok(await pg(`[...document.querySelectorAll('#appicon [data-ic] span')].map(s => s.textContent).join(',')`) === 'Violet,Sunset,Teal,Emerald,Rose,Gold,Ocean,Candy,Berry,Lime,Glacier,Graphite', 'each with its name under it')
  ok(await pg(`document.querySelector('#appicon .icb.on').dataset.ic`) === 'emerald', 'the chosen one is ringed')
  await until(() => pg(`[...document.querySelectorAll('#appicon img')].every(i => i.complete && i.naturalWidth === 128)`), 5000)
  ok(await pg(`[...document.querySelectorAll('#appicon img')].every(i => i.complete && i.naturalWidth === 128)`), 'every icon image loads')
  ok(/Changes the icon in the Dock while Wisp is open/.test(await pg(`document.querySelector('#appicon').textContent`)), 'with the note about the Dock')
  ok(await pg(`/^lumen:\\/\\/assets\\/icons\\/emerald-(light|dark)\\.png$/.test(document.querySelector('.navlogo').getAttribute('src'))`), 'the Settings brand mark is the chosen icon')
  ok(await pg(`document.querySelector('.navhead h1').textContent`) === 'Wisp', 'Settings says Wisp')

  // a New Tab open alongside, to watch it recolour
  const n = w.createTab('lumen://newtab', { active: false })
  const np = s => n.view.webContents.executeJavaScript(s)
  await until(() => np(`!!document.querySelector('#ntp')`), 8000); await wait(800)
  ok(L.D.settings.get('ntpWallpaper') === 'wisp', 'New Tab switched to the icon colour gradient once: ' + L.D.settings.get('ntpWallpaper'))
  ok(await np(`document.getElementById('ntp').classList.contains('wisp') && document.documentElement.dataset.wisp === 'emerald'`), 'New Tab wears the emerald colours')
  ok(await np(`getComputedStyle(document.documentElement).getPropertyValue('--w2').trim()`) === '#10b981', 'its accent is the middle stop of the emerald W')
  ok(await np(`/emerald-(light|dark)\\.png$/.test(document.querySelector('.hm-brand img').src) && document.querySelector('.hm-brand b').textContent === 'Wisp'`), 'its brand row shows the emerald Wisp icon and the name Wisp')
  ok(await np(`getComputedStyle(document.querySelector('.hm-hero')).backgroundImage.includes('gradient')`), 'the hero card is a gradient')
  ok(await np(`[...document.querySelectorAll('.hm-card, .hm-stat, .hm-hero, .hm-search, .ntp-bg')].every(e => getComputedStyle(e).backdropFilter === 'none')`), 'no backdrop-filter anywhere on it')

  // pick Sunset in Settings: the Dock icon changes and the open New Tab follows
  dockCalls.length = 0
  await pg(`document.querySelector('#appicon [data-ic="sunset"]').click()`)
  ok(!!(await until(() => L.D.settings.get('appIcon') === 'sunset', 3000)), 'clicking Sunset saves appIcon')
  ok(await pg(`document.querySelector('#appicon .icb.on').dataset.ic`) === 'sunset', 'and rings Sunset')
  if (process.platform === 'darwin' || dockCalls.length) ok(dockCalls.length === 1 && !dockCalls[0].isEmpty() && dockCalls[0].getSize().width === 512, 'the Dock icon was set once, to a 512 image: ' + dockCalls.length)
  else ok(/sunset-(light|dark)$/.test(L.__appIcon.shown()), 'the window icons were set to Sunset: ' + L.__appIcon.shown())
  ok(/^sunset-(light|dark)$/.test(L.__appIcon.shown()), 'the icon shown is sunset: ' + L.__appIcon.shown())
  ok(!!(await until(() => np(`document.documentElement.dataset.wisp === 'sunset' && getComputedStyle(document.documentElement).getPropertyValue('--w2').trim() !== '#10b981'`), 3000)), 'the open New Tab recoloured to Sunset without a reload')
  ok(await np(`/sunset-(light|dark)\\.png$/.test(document.querySelector('.hm-brand img').src)`), 'and its brand mark is the Sunset icon')
  // setting it twice does not call the Dock again; a value outside the 12 is refused
  dockCalls.length = 0; L.__appIcon.apply(); ok(dockCalls.length === 0, 'the same icon is not handed to the Dock again')
  await pg(`lumen.invoke('setSetting', 'appIcon', 'default')`); await wait(200)
  ok(L.D.settings.get('appIcon') === 'sunset', 'a value outside the 12 colours is refused')

  // ---- the command bar opens the picker
  ok(await w.ui.webContents.executeJavaScript(`COMMANDS.some(c => c.t === 'App Icon')`), 'Cmd K has App Icon')

  // ---- packaging: the visible name is Wisp, the files stay Lumen
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')), b = pkg.build
  ok(pkg.name === 'lumen' && pkg.productName === 'Lumen' && b.productName === 'Lumen' && b.appId === 'app.lumen.browser', 'package name, productName and appId stay Lumen (Lumen.app, its executable, the updater)')
  ok(b.mac.extendInfo.CFBundleDisplayName === 'Wisp' && b.mac.extendInfo.CFBundleName === undefined && b.mac.extendInfo.LSHasLocalizedDisplayName === true, 'Info.plist: CFBundleDisplayName Wisp, CFBundleName left as Lumen (Electron finds its helpers by it), localized display name on')
  const strings = fs.readFileSync(path.join(ROOT, 'build/en.lproj/InfoPlist.strings'), 'utf8')
  ok(/"CFBundleDisplayName" = "Wisp";/.test(strings) && !/CFBundleName/.test(strings) && (b.mac.extraResources || []).some(r => r.from === 'build/en.lproj' && r.to === 'en.lproj'), 'en.lproj/InfoPlist.strings ships in Contents/Resources so Finder shows Wisp')
  const mas = require('../build/mas.config.js')
  ok(mas.appId === 'com.getlumen.info.lumen' && mas.mac.extendInfo.CFBundleDisplayName === 'Wisp' && (mas.mac.extraResources || []).length === 1, 'the App Store build carries the same display name and keeps its bundle ID')
  ok(b.mac.artifactName === 'Lumen-mac-${arch}.${ext}' && b.dmg.artifactName === 'Lumen-mac-${arch}.${ext}' && b.win.artifactName === 'Lumen-win-x64.${ext}' && mas.mas.artifactName === 'Lumen-mas-${arch}.${ext}', 'release file names stay Lumen-mac-*, Lumen-win-x64, Lumen-mas-*')
  const upd = fs.readFileSync(path.join(ROOT, 'src/updater.js'), 'utf8')
  ok(upd.includes('Lumen-mac-') && upd.includes("'Lumen-win-x64.exe'") && upd.includes("'Lumen.app'") && upd.includes('$APP/Contents/MacOS/Lumen'), 'the updater still looks for Lumen-mac-*.zip, Lumen.app and its Lumen executable')
  ok(b.nsis.shortcutName === 'Wisp' && b.nsis.uninstallDisplayName === 'Wisp', 'Windows shortcut and uninstall entry say Wisp')
  ok(b.files.includes('assets/wisp-icons/**/*') && fs.existsSync(path.join(ROOT, 'build/icon.icns')) && b.mac.icon === 'build/icon.icns', 'the icons ship: assets/wisp-icons and build/icon.icns')
  const icns = fs.readFileSync(path.join(ROOT, 'build/icon.icns'))
  ok(icns.slice(0, 4).toString() === 'icns' && icns.readUInt32BE(4) === icns.length && ['ic04', 'ic05', 'ic07', 'ic08', 'ic09', 'ic10', 'ic11', 'ic12', 'ic13', 'ic14'].every(k => icns.includes(Buffer.from(k))), 'build/icon.icns holds every iconset size, 16 to 1024')

  // ---- version numbers: none on the update card or its menu
  const card = fs.readFileSync(path.join(ROOT, 'ui/update.html'), 'utf8')
  ok(!/`Lumen \$\{v\(/.test(card) && !/What\\'s new in \$\{v\(/.test(card) && /'A new Wisp is ready'/.test(card), 'the update card names no version')
  ok(src.includes(`label: "What's new in Wisp"`) && !/What's new in \$\{v\}/.test(src), 'the Update button menu says What\'s new in Wisp')

  t.view.webContents.close(); n.view.webContents.close()
  ok(fails === 0, 'wisp480 done')
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); fs.appendFileSync(LOG, (fails ? `${fails} FAILED` : 'ALL PASSED') + '\n')
  app.exit(fails ? 1 : 0)
})
