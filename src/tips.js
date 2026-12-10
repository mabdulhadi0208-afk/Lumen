// 4.7.6: the tip jar. Mac App Store build only (src/mas.js): three consumable in-app purchases through StoreKit
// (Electron's inAppPurchase). A tip unlocks nothing. Prices always come from the store, already localized and
// formatted (formattedPrice); the page never shows a hardcoded price. Every transaction the queue hands us is
// finished (purchased, failed, restored), so nothing is left pending in StoreKit, including ones from a run that
// quit while the App Store sheet was open. Lumen only keeps a local count of tips, never card or account details.
//
// Tests: an unpackaged run with LUMEN_FAKE_MAS=1 and LUMEN_FAKE_IAP=ok|fail|cancel|none uses a fake store with the
// same interface (read at every call, so a test can switch it). LUMEN_FAKE_IAP_MS sets how long the fake sheet takes,
// LUMEN_FAKE_IAP_LOAD_MS how long the products take to load.
const { EventEmitter } = require('events')
const { app } = require('electron')
const D = require('./data')
const IS_MAS = require('./mas')

const PRODUCTS = [
  { id: 'com.getlumen.info.lumen.tip.small', size: 'small', name: 'Small tip', line: 'A coffee for the road' },
  { id: 'com.getlumen.info.lumen.tip.medium', size: 'medium', name: 'Medium tip', line: 'Lunch for the late nights' },
  { id: 'com.getlumen.info.lumen.tip.large', size: 'large', name: 'Large tip', line: 'Keeps Lumen going for weeks' },
]
const IDS = PRODUCTS.map(p => p.id)
const CANCELLED = 2   // SKErrorPaymentCancelled
const fakeMode = () => (!app.isPackaged && process.env.LUMEN_FAKE_MAS === '1' && process.env.LUMEN_FAKE_IAP) || ''

// ---- the stand-in store for tests: the same calls and the same transactions-updated event as Electron's
const FAKE_PRICES = { 'com.getlumen.info.lumen.tip.small': ['$1.99', 1.99], 'com.getlumen.info.lumen.tip.medium': ['$4.99', 4.99], 'com.getlumen.info.lumen.tip.large': ['$9.99', 9.99] }
class FakeStore extends EventEmitter {
  constructor() { super(); this.finished = []; this.finishedAll = 0; this.bought = []; this.n = 0 }
  get ms() { return Math.max(0, parseInt(process.env.LUMEN_FAKE_IAP_MS, 10) || 400) }
  canMakePayments() { return fakeMode() !== 'none' }
  async getProducts(ids) {
    await new Promise(r => setTimeout(r, Math.max(0, parseInt(process.env.LUMEN_FAKE_IAP_LOAD_MS, 10) || 120)))
    if (fakeMode() === 'none') return []
    return ids.filter(id => FAKE_PRICES[id]).map(id => ({ productIdentifier: id, localizedTitle: id.split('.').pop(), localizedDescription: '', price: FAKE_PRICES[id][1], formattedPrice: FAKE_PRICES[id][0], currencyCode: 'USD', isDownloadable: false }))
  }
  async purchaseProduct(id) {
    const mode = fakeMode()
    if (!FAKE_PRICES[id] || mode === 'none') return false
    this.bought.push(id)
    const payment = { productIdentifier: id, quantity: 1 }
    const tx = (s, extra = {}) => ({ transactionIdentifier: '', transactionDate: '', originalTransactionIdentifier: '', errorCode: 0, errorMessage: '', payment, transactionState: s, ...extra })
    setTimeout(() => this.emit('transactions-updated', {}, [tx('purchasing')]), 30)
    setTimeout(() => {
      const n = ++this.n
      if (mode === 'ok') this.emit('transactions-updated', {}, [tx('purchased', { transactionIdentifier: 'fake-' + n + '-' + Date.now(), transactionDate: new Date().toISOString() })])
      else if (mode === 'cancel') this.emit('transactions-updated', {}, [tx('failed', { errorCode: CANCELLED, errorMessage: 'Payment cancelled' })])
      else this.emit('transactions-updated', {}, [tx('failed', { errorCode: 0, errorMessage: 'Cannot connect to the App Store' })])
    }, this.ms)
    return true
  }
  finishTransactionByDate(d) { this.finished.push(d) }
  finishAllTransactions() { this.finishedAll++ }
}

let store = null, onChange = () => {}, loading = null, loadedAt = 0, pendingTimer = null
const state = { status: 'loading', products: [], pending: null, result: null }

function snapshot() {
  return { mas: IS_MAS, status: state.status, products: state.products, pending: state.pending, result: state.result, count: D.settings.get('tipCount') || 0 }
}
function changed() { try { onChange(snapshot()) } catch {} }

function init(opts = {}) {
  if (!IS_MAS || store) return
  onChange = opts.onChange || onChange
  try { store = fakeMode() ? new FakeStore() : require('electron').inAppPurchase } catch { store = null }
  if (!store || typeof store.on !== 'function') { store = null; state.status = 'unavailable'; return }
  // listen before anything is bought, so transactions left over from last time are finished as soon as StoreKit sends them
  store.on('transactions-updated', (e, txs) => onTransactions(txs || []))
}

function load(force) {
  if (!store) { state.status = 'unavailable'; return Promise.resolve(snapshot()) }
  if (loading) return loading
  if (!force && state.status === 'ready' && Date.now() - loadedAt < 3600e3) return Promise.resolve(snapshot())
  if (state.status !== 'ready') { state.status = 'loading'; changed() }
  loading = (async () => {
    try {
      const got = await Promise.race([store.getProducts(IDS), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 15000))])
      const byId = new Map((got || []).map(p => [p.productIdentifier, p]))
      const products = PRODUCTS.filter(p => byId.has(p.id) && byId.get(p.id).formattedPrice).map(p => ({ id: p.id, size: p.size, name: p.name, line: p.line, price: String(byId.get(p.id).formattedPrice) }))
      const can = typeof store.canMakePayments !== 'function' || store.canMakePayments()
      state.products = products
      state.status = products.length && can ? 'ready' : 'unavailable'
      if (state.status === 'ready') loadedAt = Date.now()
    } catch { state.products = []; state.status = 'unavailable' }
    loading = null
    changed()
    return snapshot()
  })()
  return loading
}

async function getState() { if (!IS_MAS) return { mas: false }; if (state.status !== 'ready' && !loading) load(); return snapshot() }

async function purchase(size) {
  if (!IS_MAS || !store) return snapshot()
  const p = state.products.find(x => x.size === size || x.id === size)
  if (!p || state.status !== 'ready' || state.pending) return snapshot()
  if (typeof store.canMakePayments === 'function' && !store.canMakePayments()) {
    state.result = { kind: 'failed', id: p.id, at: Date.now(), message: 'In-app purchases are turned off on this Mac, in Screen Time.' }; changed(); return snapshot()
  }
  state.pending = { id: p.id, size: p.size, at: Date.now(), deferred: false }; state.result = null; changed()
  // a sheet nobody answers never holds the card for good
  clearTimeout(pendingTimer); pendingTimer = setTimeout(() => { if (state.pending) { state.pending = null; changed() } }, 10 * 60e3)
  let queued = false
  try { queued = await store.purchaseProduct(p.id, 1) } catch { queued = false }
  if (!queued && state.pending && state.pending.id === p.id) {
    state.pending = null; state.result = { kind: 'failed', id: p.id, at: Date.now(), message: 'The App Store did not take the tip. Nothing was charged.' }; changed()
  }
  return snapshot()
}

function seenTx(id) {
  if (!id) return false
  const seen = D.settings.get('tipSeen') || []
  if (seen.includes(id)) return true
  D.settings.set({ tipSeen: [...seen, id].slice(-50) })
  return false
}

function onTransactions(txs) {
  let undated = false, open = false
  for (const t of txs) {
    const id = t.payment && t.payment.productIdentifier, s = t.transactionState
    const ours = state.pending && state.pending.id === id
    if (s === 'purchasing' || s === 'deferred') {
      open = true
      if (ours && s === 'deferred') state.pending.deferred = true
      continue
    }
    if (s === 'purchased') {
      if (IDS.includes(id) && !seenTx(t.transactionIdentifier)) D.settings.set({ tipCount: (D.settings.get('tipCount') || 0) + 1, tipLastAt: Date.now() })
      if (ours || !state.pending) state.result = { kind: 'thanks', id, at: Date.now() }
    } else if (s === 'failed') {
      if (ours) state.result = t.errorCode === CANCELLED ? { kind: 'cancelled', id, at: Date.now() } : { kind: 'failed', id, at: Date.now(), message: 'The tip did not go through. Nothing was charged.' }
    }
    if (ours) { state.pending = null; clearTimeout(pendingTimer) }
    // finish every transaction that is done, so StoreKit never hands it back again
    try { if (t.transactionDate) store.finishTransactionByDate(t.transactionDate); else undated = true } catch {}
  }
  // a failed transaction can come without a date, and finishing by date cannot reach it: finish them all, but only
  // when nothing is still on its way (finishing a purchase in progress is not allowed)
  if (undated && !open && !state.pending) { try { store.finishAllTransactions() } catch {} }
  changed()
}

function dismiss() { state.result = null; changed(); return snapshot() }

module.exports = { init, load, getState, purchase, dismiss, PRODUCTS, _store: () => store, _state: state }
