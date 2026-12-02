// 4.7.3: is a FIDO security key plugged in (USB, or paired over Bluetooth)? Every FIDO key is a HID device on the
// FIDO usage page 0xF1D0 (61904). On a Mac that is one quick `ioreg` of the IOHIDDevice class (the IOUSB plane has
// no usage pages, and Bluetooth keys are not in it); on Linux the report descriptors under /sys/class/hidraw start
// with the same usage page. Nothing here prompts, opens the device or needs a permission. The answer is cached for
// 10 seconds, and a caller waits at most `budget` ms for a fresh one (a slow scan answers with the last known value
// and still refreshes the cache for the next request).
const { execFile } = require('child_process')
const fs = require('fs'), path = require('path')
const FRESH = 10000
let cache = { at: 0, v: false }, inflight = null

function scanMac() {
  return new Promise(res => {
    try {
      execFile('/usr/sbin/ioreg', ['-r', '-c', 'IOHIDDevice', '-l', '-w', '0'], { timeout: 2000, maxBuffer: 16 << 20, windowsHide: true },
        (err, out) => res(!err && /"(?:PrimaryUsagePage|DeviceUsagePage|UsagePage)"\s*=\s*61904\b/.test(String(out || ''))))
    } catch { res(false) }
  })
}
function scanLinux() {
  const dir = '/sys/class/hidraw'
  try {
    for (const n of fs.readdirSync(dir)) {
      try { const d = fs.readFileSync(path.join(dir, n, 'device', 'report_descriptor')); if (d.length >= 3 && d[0] === 0x06 && d[1] === 0xd0 && d[2] === 0xf1) return true } catch {}
    }
  } catch {}
  return false
}
function scan() {
  if (process.platform === 'darwin') return scanMac()
  if (process.platform === 'linux') return Promise.resolve(scanLinux())
  return Promise.resolve(false)
}
function refresh() {
  if (!inflight) inflight = scan().then(v => { cache = { at: Date.now(), v: !!v }; inflight = null; return cache.v }, () => { inflight = null; return cache.v })
  return inflight
}
// true when a security key is attached; never takes longer than `budget` ms
async function attached(budget = 200) {
  if (process.env.LUMEN_FAKE_FIDO) return process.env.LUMEN_FAKE_FIDO === '1'   // tests
  if (Date.now() - cache.at < FRESH) return cache.v
  let t
  const late = new Promise(r => { t = setTimeout(() => r(cache.v), budget) })
  try { return await Promise.race([refresh(), late]) } finally { clearTimeout(t) }
}
// start a scan ahead of time (when a site sets up passkey autofill), so the sign-in button gets an instant answer
function warm() { if (!process.env.LUMEN_FAKE_FIDO && Date.now() - cache.at >= FRESH) refresh().catch(() => {}) }

module.exports = { attached, warm, _reset: () => { cache = { at: 0, v: false } } }
