// 4.7.1: whose signature an update may carry (Mac only).
// Lumen up to 4.7.0 was ad-hoc signed. From 4.7.1 it is signed with its developer's Developer ID (team F44TV4P765)
// and notarized by Apple, so macOS keeps camera, microphone and screen sharing permissions and Keychain access across
// updates: they belong to the team and the bundle ID, not to one build.
// The rules, checked on the staged copy before it may replace the running app:
//   - ad-hoc -> ad-hoc, ad-hoc -> Developer ID F44TV4P765 and Developer ID -> Developer ID F44TV4P765 are fine
//   - a copy signed by any other team, a broken signature or an unsigned copy is thrown away
//   - once Lumen runs with the Developer ID it never goes back to an ad-hoc (or any other) signature, because that
//     would cost the person their permissions again
// When codesign cannot be run or does not answer in time, the check steps aside: Lumen's own tooling never blocks an
// update that already matched its sha256 fingerprint and version.
const { execFile } = require('child_process')

const TEAM = 'F44TV4P765'

// `codesign -dv APP` output (it writes to stderr) -> what matters about the signature
function parse(text) {
  const t = String(text || '')
  const team = ((/^TeamIdentifier=(.+)$/m.exec(t) || [])[1] || '').trim()
  const adhoc = /Signature=adhoc/.test(t)
  const signed = /^Identifier=/m.test(t) && !/not signed at all/.test(t)
  return {
    signed,
    adhoc,
    team: team && team !== 'not set' ? team : null,
    devid: /^Authority=Developer ID Application:/m.test(t),
    runtime: /flags=0x[0-9a-f]+\([^)]*\bruntime\b/.test(t),
  }
}

// cur: the running app's signature (or null when unknown); next: the staged copy's (or null when unknown)
function verdict(cur, next) {
  if (!next) return { ok: true, why: 'signature not checked' }
  if (next.invalid) return { ok: false, why: 'its signature is broken' }
  if (!next.signed) return { ok: false, why: 'it is not signed' }
  if (next.team && next.team !== TEAM) return { ok: false, why: `it is signed by another developer (${next.team})` }
  if (cur && cur.team === TEAM && next.team !== TEAM) return { ok: false, why: 'it is not signed with Lumen\'s Developer ID' }
  if (next.team === TEAM) return { ok: true, why: `Developer ID ${TEAM}` }
  return { ok: true, why: next.adhoc ? 'ad-hoc' : 'signed' }
}

const run = (args, timeout) => new Promise(res => execFile('codesign', args, { timeout, maxBuffer: 1 << 22 }, (e, o, er) => res({ e, text: (o || '') + (er || '') })))
// null when codesign is missing or timed out; otherwise parse() plus `invalid` when asked to verify
async function read(appPath, { verify = false } = {}) {
  if (process.platform !== 'darwin' || !appPath) return null
  const d = await run(['-dv', appPath], 30000)
  if (d.e && (d.e.killed || typeof d.e.code !== 'number')) return null
  const info = parse(d.text)
  if (verify && info.signed) {
    const v = await run(['--verify', '--deep', '--strict', appPath], 180000)
    if (v.e && (v.e.killed || typeof v.e.code !== 'number')) return info
    info.invalid = !!v.e
    if (v.e) info.detail = v.text.trim().slice(0, 300)
  }
  return info
}

module.exports = { TEAM, parse, verdict, read }
