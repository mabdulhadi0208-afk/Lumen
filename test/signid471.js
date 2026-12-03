// 4.7.1: Lumen is signed with its developer's Developer ID (team F44TV4P765) and notarized. The updater checks the
// staged copy's signature before the swap (src/signcheck.js): today's ad-hoc installs must move to the Developer ID
// build, and once there Lumen never takes a copy from another team, an ad-hoc copy, or a broken one.
// Also checks the release pieces: entitlements, Info.plist usage strings, the workflow's signing and notarizing.
// Run: xvfb-run -a npx electron test/signid471.js --no-sandbox   (log: /tmp/lumen-signid471.log)
const fs = require('fs'), path = require('path'); const { app } = require('electron')
const LOG = '/tmp/lumen-signid471.log'; fs.writeFileSync(LOG, '')
let fails = 0; const ok = (c, m) => { const l = (c ? 'PASS ' : 'FAIL ') + m; console.log(l); fs.appendFileSync(LOG, l + '\n'); if (!c) fails++ }
const R = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8')
const Sign = require('../src/signcheck')

// real `codesign -dv` output shapes (stderr), trimmed
const ADHOC = `Executable=/Applications/Lumen.app/Contents/MacOS/Lumen
Identifier=app.lumen.browser
Format=app bundle with Mach-O thin (arm64)
CodeDirectory v=20400 size=520 flags=0x2(adhoc) hashes=5+7 location=embedded
Signature=adhoc
Info.plist entries=34
TeamIdentifier=not set
Sealed Resources version=2 rules=13 files=120
Internal requirements count=0 size=12`
const DEVID = `Executable=/Applications/Lumen.app/Contents/MacOS/Lumen
Identifier=app.lumen.browser
Format=app bundle with Mach-O thin (arm64)
CodeDirectory v=20500 size=754 flags=0x10000(runtime) hashes=12+7 location=embedded
Signature size=9058
Authority=Developer ID Application: Nauman Munir (F44TV4P765)
Authority=Developer ID Certification Authority
Authority=Apple Root CA
Timestamp=1 Dec 2026 at 12:00:00
Notarization Ticket=stapled
Info.plist entries=36
TeamIdentifier=F44TV4P765
Runtime Version=15.0.0
Sealed Resources version=2 rules=13 files=120
Internal requirements count=1 size=208`
const OTHER = DEVID.replace(/F44TV4P765/g, 'ZZZZZZZZZZ').replace('Nauman Munir', 'Someone Else')
const SELFSIGNED = DEVID.replace(/Authority=Developer ID Application: .*\n/, 'Authority=Lumen Dev\n').replace('TeamIdentifier=F44TV4P765', 'TeamIdentifier=not set').replace('flags=0x10000(runtime)', 'flags=0x0(none)')
const UNSIGNED = '/Applications/Lumen.app: code object is not signed at all'

app.whenReady().then(() => {
  const a = Sign.parse(ADHOC), d = Sign.parse(DEVID), o = Sign.parse(OTHER), s = Sign.parse(SELFSIGNED), u = Sign.parse(UNSIGNED)
  ok(Sign.TEAM === 'F44TV4P765', 'the team is F44TV4P765')
  ok(a.signed && a.adhoc && a.team === null && !a.devid, 'parse: ad-hoc has no team')
  ok(d.signed && !d.adhoc && d.team === 'F44TV4P765' && d.devid && d.runtime, 'parse: Developer ID, team and hardened runtime')
  ok(o.team === 'ZZZZZZZZZZ', 'parse: another team')
  ok(s.signed && s.team === null && !s.devid, 'parse: self-signed has no team')
  ok(!u.signed, 'parse: unsigned')
  const v = Sign.verdict
  ok(v(a, d).ok, 'ad-hoc -> Developer ID: accepted (the 4.7.0 -> 4.7.1 update)')
  ok(v(a, a).ok, 'ad-hoc -> ad-hoc: accepted (forks without the certificate)')
  ok(v(s, d).ok, 'self-signed -> Developer ID: accepted')
  ok(v(d, d).ok && /F44TV4P765/.test(v(d, d).why), 'Developer ID -> Developer ID: accepted')
  ok(v(null, d).ok && v(null, a).ok, 'unknown running signature: accepted')
  ok(v(d, null).ok && v(a, null).ok, 'codesign unavailable: the check steps aside')
  ok(!v(d, a).ok, 'Developer ID -> ad-hoc: refused (would cost permissions again)')
  ok(!v(d, s).ok, 'Developer ID -> self-signed: refused')
  ok(!v(a, o).ok && !v(d, o).ok, 'another team: refused')
  ok(!v(a, u).ok && !v(d, u).ok, 'unsigned copy: refused')
  ok(!v(a, { ...d, invalid: true }).ok, 'broken signature: refused')

  // the updater uses it before the swap and in the self-test the release gate runs
  const U = R('src/updater.js')
  const iCheck = U.indexOf("Sign.verdict(selfSig, sig)"), iStaged = U.indexOf("set({ staged, status: 'ready' })")
  ok(iCheck > 0 && iStaged > iCheck, 'updater checks the signature before a copy counts as staged')
  ok(/signature refused[\s\S]{0,200}rmSync\(staged/.test(U), 'a refused copy is deleted')
  ok(/SELFTEST signature ok:/.test(U), 'the self-test logs the signature verdict')
  ok(/selfSig = Sign\.parse\(/.test(U), 'the running signature is read at start')
  ok(/xattr', \['-cr', staged\]/.test(U) && /xattr -cr "\$APP"/.test(U), 'quarantine is still cleared on the staged and swapped copy')

  // entitlements and usage strings
  const E = R('build/entitlements.mac.plist'), P = JSON.parse(R('package.json')).build.mac
  for (const k of ['cs.allow-jit', 'cs.allow-unsigned-executable-memory', 'cs.disable-library-validation', 'device.camera', 'device.audio-input', 'personal-information.location'])
    ok(E.includes(`<key>com.apple.security.${k}</key><true/>`), 'entitlement ' + k)
  ok(!/app-sandbox|get-task-allow|allow-dyld-environment-variables/.test(E), 'no sandbox, debugging or dyld entitlements in the Developer ID build')
  ok(P.hardenedRuntime === true && P.gatekeeperAssess === false && P.entitlements === 'build/entitlements.mac.plist', 'package.json: hardened runtime, entitlements')
  for (const k of ['NSCameraUsageDescription', 'NSMicrophoneUsageDescription', 'NSLocationUsageDescription', 'NSLocationWhenInUseUsageDescription', 'NSBluetoothAlwaysUsageDescription', 'NSBluetoothPeripheralUsageDescription', 'NSAudioCaptureUsageDescription'])
    ok(typeof P.extendInfo[k] === 'string' && P.extendInfo[k].length > 10, 'Info.plist ' + k)
  const M = require('../build/mas.config.js')
  ok(M.mac.hardenedRuntime === false && M.mac.entitlements === undefined && M.mas.entitlements === 'build/entitlements.mas.plist', 'the App Store build keeps its own entitlements, no hardened runtime')

  // the workflow: Developer ID from CSC_LINK, notarized, stapled, fails loudly
  const W = R('.github/workflows/release.yml'), N = R('.github/ci/notarize.sh')
  ok(/secrets\.CSC_LINK/.test(W) && /secrets\.CSC_KEY_PASSWORD/.test(W) && /secrets\.APPLE_APP_SPECIFIC_PASSWORD/.test(W), 'workflow reads CSC_LINK, CSC_KEY_PASSWORD and APPLE_APP_SPECIFIC_PASSWORD')
  ok(/hardenedRuntime: true/.test(W) && /build\/entitlements\.mac\.plist/.test(W), 'workflow signs with hardened runtime and the entitlements')
  ok((W.match(/notarize\.sh/g) || []).length >= 2, 'workflow notarizes the apps and the DMGs')
  ok(/stapler staple "\$APP"[\s\S]*ditto -c -k[\s\S]*Lumen-mac-\$ARCH\.zip/.test(W), 'the app is stapled before it is zipped')
  ok(/stapler staple "dist\/Lumen-mac-\$ARCH\.dmg"/.test(W), 'the DMG is stapled')
  ok(/notarytool submit/.test(N) && /--wait/.test(N) && /exit 1/.test(N) && /Accepted/.test(N), 'notarize.sh waits and fails unless Apple accepts')
  ok(/SELFTEST signature ok: Developer ID/.test(W), 'the release gate checks the updater accepts the signed copy')
  ok(/SIGN_MODE=adhoc/.test(W), 'no certificate (forks): ad-hoc as before')
  ok(!/CSC_LINK:/.test(W.split('Package, sign and zip')[1] || ''), 'electron-builder never sees CSC_LINK (signing is done once, by osx-sign)')

  // What's new: every release rewrites it with only its own changes (CLAUDE.md rule 11), so 4.7.1's line about signing
  // lives on in the rules instead (4.7.2 re-pointed this check), and What's new must be for the version being released
  const I = R('ui/intro.js')
  ok(/notariz/i.test(R('CLAUDE.md')), 'the rules say Lumen is signed and notarized')
  ok(I.includes(`version: '${JSON.parse(R('package.json')).version}'`), "What's new is written for this version")
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); fs.appendFileSync(LOG, (fails ? `${fails} FAILED` : 'ALL PASS') + '\n')
  app.exit(fails ? 1 : 0)
})
