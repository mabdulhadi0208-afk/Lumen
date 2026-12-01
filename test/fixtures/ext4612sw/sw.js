// chrome.scripting from an MV3 service worker: insertCSS on the page, in every frame and in one frame, removeCSS, executeScript
const out = {}
const step = async (name, fn) => { try { out[name] = { ok: true, v: await fn() } } catch (e) { out[name] = { ok: false, err: String(e && e.message || e) } } }
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (!msg || msg.ready !== '/page') return
  const base = new URL(sender.url || (sender.tab && sender.tab.url)).origin
  ;(async () => {
    const [act] = await chrome.tabs.query({ active: true, currentWindow: true })
    const tabId = (sender.tab && sender.tab.id) || (act && act.id)
    await step('scriptingInsertCSS', async () => chrome.scripting.insertCSS({ target: { tabId }, css: '#c { color: rgb(10, 11, 12) !important; }' }))
    await step('scriptingInsertCSSAll', async () => chrome.scripting.insertCSS({ target: { tabId, allFrames: true }, css: '#g { color: rgb(13, 14, 15) !important; }' }))
    let frames = []
    await step('executeScriptAll', async () => { frames = await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func: () => location.pathname }); return frames.map(f => ({ frameId: f.frameId, result: f.result })) })
    const sub = frames.find(f => f.frameId !== 0)
    await step('scriptingInsertCSSFrame', async () => chrome.scripting.insertCSS({ target: { tabId, frameIds: [sub ? sub.frameId : -1] }, files: ['f.css'] }))
    await step('executeScript', async () => (await chrome.scripting.executeScript({ target: { tabId }, func: () => document.title }))[0].result)
    await step('removeCSS', async () => { await chrome.scripting.insertCSS({ target: { tabId }, css: '#d { color: rgb(19, 20, 21) !important; }' }); await chrome.scripting.removeCSS({ target: { tabId }, css: '#d { color: rgb(19, 20, 21) !important; }' }) })
    try { await fetch(base + '/report', { method: 'POST', body: JSON.stringify({ what: 'sw', out }) }) } catch {}
  })()
})
