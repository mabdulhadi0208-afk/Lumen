// The background page (MV2, which gets Lumen's full extension API under the test runner). Runs the style checks on the test page and reports each result to the test's local server.
const out = {}
const step = async (name, fn) => { try { out[name] = { ok: true, v: await fn() } } catch (e) { out[name] = { ok: false, err: String(e && e.message || e) } } }
const report = async (base, what) => { try { await fetch(base + '/report', { method: 'POST', body: JSON.stringify({ what, out }) }) } catch {} }
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (!msg || !msg.ready) return
  const base = new URL(sender.url || (sender.tab && sender.tab.url) || 'http://127.0.0.1/').origin
  ;(async () => {
    const [act] = await chrome.tabs.query({ active: true, currentWindow: true })
    const tabId = (sender.tab && sender.tab.id) || (act && act.id)
    await step('senderTab', async () => !!(sender.tab && sender.tab.id))
    await step('queryActive', async () => act && act.url)
    await step('queryUrl', async () => (await chrome.tabs.query({ url: 'http://127.0.0.1/*' })).map(t => t.url))
    await step('tabsGet', async () => (await chrome.tabs.get(tabId)).url)
    await step('tabsInsertCSS', async () => chrome.tabs.insertCSS(tabId, { code: '#a { color: rgb(1, 2, 3) !important; }' }))
    await step('tabsInsertCSSAll', async () => chrome.tabs.insertCSS(tabId, { code: '#f { color: rgb(4, 5, 6) !important; }', allFrames: true }))
    await step('tabsInsertCSSFile', async () => chrome.tabs.insertCSS(tabId, { file: 't.css' }))
    let frames = []
    await step('getAllFrames', async () => { frames = await chrome.webNavigation.getAllFrames({ tabId }); return frames.map(f => ({ frameId: f.frameId, parentFrameId: f.parentFrameId, url: f.url })) })
    const sub = frames.find(f => f.frameId !== 0)
    await step('getFrame', async () => sub && (await chrome.webNavigation.getFrame({ tabId, frameId: sub.frameId })).url)
    await step('tabsInsertCSSFrame', async () => chrome.tabs.insertCSS(tabId, { code: '#a { color: rgb(25, 26, 27) !important; }', frameId: sub ? sub.frameId : -1 }))
    await step('permsContains', async () => chrome.permissions.contains({ origins: ['https://classroom.google.com/*'] }))
    report(base, 'first')
  })()
})
