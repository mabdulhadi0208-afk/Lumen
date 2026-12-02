// 4.4.3 passkeys, re-pointed in 4.7.4: Lumen no longer uses passkeys, but it never deletes the ones people saved with
// Lumen 4.4 to 4.7.3. Their file (userData/passkeys.json, and its .before-vault.json copy) is left byte for byte as it
// was, through start, the vault move, quit and a sync round; passkeys an older Lumen put in the sync file are carried
// over untouched; and nothing of the old passkey manager is left to reach them (module, IPC, pages, menu).
// Run: xvfb-run -a npx electron test/passkeys45.js --no-sandbox   (log: /tmp/lumen-passkeys45.log)
const { app, ipcMain } = require('electron'), fs = require('fs'), path = require('path'), crypto = require('crypto')
const ROOT = '/tmp/lumen-pk45'
fs.rmSync(ROOT, { recursive: true, force: true }); fs.mkdirSync(ROOT + '/profile', { recursive: true }); fs.mkdirSync(ROOT + '/sync')
app.setPath('userData', ROOT + '/profile')
const LOG = '/tmp/lumen-passkeys45.log'; fs.writeFileSync(LOG, '')
let fails = 0; const ok = (c, m) => { const l = (c ? 'PASS ' : 'FAIL ') + m; console.log(l); fs.appendFileSync(LOG, l + '\n'); if (!c) fails++ }
const wait = ms => new Promise(r => setTimeout(r, ms))
const guard = setTimeout(() => { console.log('TIMEOUT'); fs.appendFileSync(LOG, 'FAIL timeout\n'); app.exit(1) }, 120000)

// what Lumen 4.7.3 left on disk: one sealed passkey, one still in the old 'e:' form, one deleted
const OLD = JSON.stringify([
  { id: 'pk1', rpId: 'example.com', credId: 'Y3JlZDE', userId: 'dTE', userName: 'amy@example.com', alg: -7, privateKey: 'v1:000000000000:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', createdAt: 1, updatedAt: 1 },
  { id: 'pk2', rpId: 'github.com', credId: 'Y3JlZDI', userId: 'dTI', userName: 'ben', alg: -7, privateKey: 'e:' + Buffer.from('old safeStorage blob').toString('base64'), createdAt: 2, updatedAt: 2 },
  { id: 'pk3', rpId: 'old.example', credId: 'Y3JlZDM', userName: 'gone', deleted: true, privateKey: '', createdAt: 3, updatedAt: 3 },
], null, 2)
const PK = ROOT + '/profile/passkeys.json', PKB = ROOT + '/profile/passkeys.before-vault.json'
fs.writeFileSync(PK, OLD); fs.writeFileSync(PKB, OLD)
const hash = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const before = { pk: hash(PK), pkb: hash(PKB), mtime: fs.statSync(PK).mtimeMs }

// the sync file as Lumen 4.7.3 on another Mac wrote it, passkeys included (same format as src/sync.js)
const PASS = 'correct horse battery'
function encrypt(obj) {
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12), key = crypto.scryptSync(PASS, salt, 32)
  const c = crypto.createCipheriv('aes-256-gcm', key, iv), data = Buffer.concat([c.update(JSON.stringify(obj)), c.final()])
  return JSON.stringify({ v: 1, salt: salt.toString('base64'), iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') })
}
function decrypt(text) {
  const o = JSON.parse(text), key = crypto.scryptSync(PASS, Buffer.from(o.salt, 'base64'), 32)
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(o.iv, 'base64')); d.setAuthTag(Buffer.from(o.tag, 'base64'))
  return JSON.parse(Buffer.concat([d.update(Buffer.from(o.data, 'base64')), d.final()]).toString())
}
const REMOTE_PK = [{ id: 'rpk', rpId: 'remote.example', credId: 'cmVtb3Rl', userName: 'cara', privateKey: '-----BEGIN PRIVATE KEY-----\nfrom another Mac\n-----END PRIVATE KEY-----', updatedAt: 9 }]
fs.writeFileSync(ROOT + '/sync/lumen-sync.bin', encrypt({ bookmarks: [], passwords: [], passkeys: REMOTE_PK, settings: {}, settingsAt: 0, savedAt: 1, device: 'old-mac' }))

const L = require('../src/main.js')
app.whenReady().then(async () => {
  await wait(4500)   // past the vault move, which runs 1.5 s after boot
  const w = L.windows[0]
  ok(hash(PK) === before.pk && fs.statSync(PK).mtimeMs === before.mtime, 'the old passkeys file is untouched after start and the vault move')
  ok(hash(PKB) === before.pkb, 'and so is its copy from before the vault')

  // a sync round with a Mac still on 4.7.3
  const Sync = require('../src/sync.js')
  const r = await Sync.enable(PASS, ROOT + '/sync')
  ok(r && r.ok, 'sync runs: ' + JSON.stringify(r))
  const out = decrypt(fs.readFileSync(ROOT + '/sync/lumen-sync.bin', 'utf8'))
  ok(JSON.stringify(out.passkeys) === JSON.stringify(REMOTE_PK), 'the passkeys from the older Mac are carried over in the sync file as they were')
  ok(!JSON.stringify(out).includes('amy@example.com') && !JSON.stringify(out).includes('Y3JlZDE'), 'and this Mac adds none of its own')
  ok(hash(PK) === before.pk, 'the passkeys from the sync file are not written to this Mac')
  ok(!fs.existsSync(ROOT + '/profile/passkeys.json.tmp'), 'nothing was even staged for it')

  // nothing of the old passkey manager is left to reach them
  const src = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8')
  ok(!fs.existsSync(path.join(__dirname, '..', 'src', 'passkeys.js')), 'src/passkeys.js is gone')
  ok(!/require\(['"]\.\/passkeys['"]\)/.test(src('src/main.js') + src('src/sync.js')), 'nothing requires it')
  const handlers = ipcMain._invokeHandlers ? [...ipcMain._invokeHandlers.keys()] : []
  ok(handlers.length > 0 && !handlers.some(k => /^pk:/.test(k)), 'no pk:* IPC handlers are registered (' + handlers.filter(k => /webauthn|pk/.test(k)).join(', ') + ')')
  ok(!/pk:(get|create|cond|pick|accounts|abort)/.test(src('src/preload-tab.js') + src('src/preload-ui.js') + src('src/main.js')), 'and no page or preload asks for them')
  const pg = w.createTab('lumen://passwords'); await wait(2500)
  const pj = s => pg.view.webContents.executeJavaScript(s)
  ok((await pj(`lumen.invoke('passkeys')`)) == null && (await pj(`lumen.invoke('deletePasskey', 'pk1')`)) == null, 'the Settings page can no longer list or delete passkeys')
  ok(hash(PK) === before.pk, 'so the file is still untouched')
  const text = await pj(`document.querySelector('#main').innerText`)
  ok(!/passkey/i.test(text.replace('Passkeys are not used in Lumen; sites offer your password, filled by Apple Passwords.', '')), 'Settings, Passwords lists no passkeys and says nothing else about them')
  ok(!/passkey/i.test(src('ui/ui.js')) && !/passkeys: /.test(src('src/main.js')), 'the app menu (its Passwords count included) and Settings search say nothing about passkeys')

  // quitting flushes every store: the passkeys file is still as it was
  for (const s of [L.D.settings, L.D.passwords]) s.flush()
  ok(hash(PK) === before.pk && hash(PKB) === before.pkb, 'after flushing everything, both files are byte for byte what 4.7.3 left')
  clearTimeout(guard)
  console.log(fails ? `PASSKEYS45 ${fails} FAILED` : 'PASSKEYS45 ALL PASS'); app.exit(fails ? 1 : 0)
})
