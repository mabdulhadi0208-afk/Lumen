#!/usr/bin/env node
// 4.7.0: builds the live UI bundle that CI publishes to the rolling `ui-live` release (see .github/workflows/ui-live.yml
// and src/liveui.js). Run from the repo root:  node build/ui-bundle.js OUTDIR [--min-shell X.Y.Z]
// Writes OUTDIR/ui-bundle.zip (every file under ui/ and pages/, deflated, no folders, no links) and
// OUTDIR/ui-manifest.json: { format, id, sha256, size, base, minShell, built, commit, files: [{ p, sha256, size }] }.
// base is package.json's version (the shell the bundle was made with); minShell is the oldest Lumen that may load it
// (ui/MIN_SHELL if present, else base). Lumen never takes a bundle older than its own built-in UI (base < its version)
// or one that needs a newer shell (minShell > its version). No dependencies: Node's zlib only.
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto')

const CRC = (() => { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c } return t })()
function crc32(b) { let c = -1; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0 }
const sha = b => crypto.createHash('sha256').update(b).digest('hex')

// files: [{ name, data }] -> a zip Buffer (deflate, fixed 1980 timestamps so the same files give the same zip)
function makeZip(files) {
  const locals = [], centrals = []; let off = 0
  for (const f of files) {
    const name = Buffer.from(f.name, 'utf8'), raw = f.data, def = zlib.deflateRawSync(raw, { level: 9 })
    const store = def.length >= raw.length, body = store ? raw : def, crc = crc32(raw)
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(store ? 0 : 8, 8)
    lh.writeUInt16LE(0, 10); lh.writeUInt16LE(0x21, 12); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(body.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(name.length, 26); lh.writeUInt16LE(0, 28)
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(0x0314, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(store ? 0 : 8, 10)
    ch.writeUInt16LE(0, 12); ch.writeUInt16LE(0x21, 14); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(body.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(name.length, 28)
    ch.writeUInt16LE(0, 30); ch.writeUInt16LE(0, 32); ch.writeUInt16LE(0, 34); ch.writeUInt16LE(0, 36); ch.writeUInt32LE((0o100644 << 16) >>> 0, 38); ch.writeUInt32LE(off, 42)
    locals.push(lh, name, body); centrals.push(ch, name); off += 30 + name.length + body.length
  }
  const cd = Buffer.concat(centrals), end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16)
  return Buffer.concat([...locals, cd, end])
}

function walk(root, rel, out) {
  for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : 1)) {
    const r = rel + '/' + e.name
    if (e.isDirectory()) walk(root, r, out)
    else if (e.isFile() && !/(^|\/)\.|\.DS_Store$/.test(r)) out.push(r)
  }
  return out
}

// build(repoRoot, outDir, { minShell, commit, dirs }) -> the manifest
function build(root, outDir, o = {}) {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
  const names = (o.dirs || ['ui', 'pages']).flatMap(d => walk(root, d, []))
  const files = names.map(n => ({ name: n, data: fs.readFileSync(path.join(root, n)) }))
  let minShell = o.minShell
  if (!minShell) { try { minShell = fs.readFileSync(path.join(root, 'ui', 'MIN_SHELL'), 'utf8').trim() } catch {} }
  if (!/^\d+\.\d+\.\d+$/.test(minShell || '')) minShell = pkg.version
  const zip = makeZip(files)
  fs.mkdirSync(outDir, { recursive: true })
  fs.writeFileSync(path.join(outDir, 'ui-bundle.zip'), zip)
  const m = { format: 1, id: sha(zip).slice(0, 16), sha256: sha(zip), size: zip.length, base: pkg.version, minShell, built: o.built || new Date().toISOString(), commit: o.commit || process.env.GITHUB_SHA || '', files: files.map(f => ({ p: f.name, sha256: sha(f.data), size: f.data.length })) }
  fs.writeFileSync(path.join(outDir, 'ui-manifest.json'), JSON.stringify(m, null, 1))
  return m
}

module.exports = { build, makeZip, crc32 }
if (require.main === module) {
  const out = process.argv[2]; if (!out) { console.error('usage: node build/ui-bundle.js OUTDIR [--min-shell X.Y.Z]'); process.exit(2) }
  const i = process.argv.indexOf('--min-shell')
  const m = build(process.cwd(), out, { minShell: i > 0 ? process.argv[i + 1] : '' })
  console.log(`ui bundle ${m.id}: ${m.files.length} files, ${m.size} bytes, base ${m.base}, min shell ${m.minShell}`)
}
