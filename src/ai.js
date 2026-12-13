// Lumen AI: the Claude API with the user's own key (kept here, in the main process, and never shown to a page).
// Streaming answers, page grounding with cited quotes, prompt caching of the page, and errors that read as sentences.
const { net } = require('electron')
const D = require('./data')

// read on every call so tests can point it at a local mock server
const API = () => process.env.LUMEN_AI_API || 'https://api.anthropic.com/v1/messages'
const MODELS_URL = () => API().replace(/\/messages\/?$/, '/models')
const MODELS = { fast: 'claude-haiku-5-5', smart: 'claude-sonnet-5-5', best: 'claude-opus-5-5' }
// Effort per tier: a side panel answer should arrive quickly, Best is allowed to think harder.
const EFFORT = { fast: 'low', smart: 'low', best: 'high' }
const TIER_NAMES = { auto: 'Auto', fast: 'Fast', smart: 'Smart', best: 'Best' }
// Room for the answer (thinking counts against it too): an answer is never cut short by a small budget
const MAX_OUT = { fast: 32000, smart: 64000, best: 64000 }
// Auto (the default): quick, mechanical jobs go to Fast, conversation and anything that needs judgement to Smart
const QUICK_MODES = new Set(['define', 'translate', 'rewrite', 'improve', 'shorten', 'grammar', 'explain', 'summarize', 'keypoints'])
const key = () => { const k = D.settings.get('aiKey'); return k ? D.dec(k) : '' }
const ready = () => !!key()
function setKey(k) {
  k = String(k || '').trim()
  D.settings.set({ aiKey: k ? D.enc(k) : '' })
  if (k) markLegacyFree()
  return ready()
}
// 4.7.6: free for good. Everyone who unlocked Lumen AI before a paid built-in AI exists keeps it free: saving a key,
// using Lumen AI, or starting Lumen with a key already saved sets aiLegacyFree (and aiLegacyFreeSince, an ISO date)
// once. Nothing ever clears it: not removing the key, not Reset, not a settings import (it is not in PUBLIC_SETTINGS,
// so no page can set or unset it), and src/sync.js carries it to the user's other Macs. A future paid AI must treat
// aiLegacyFree === true as entitled, with no purchase and no prompt (see CLAUDE.md, the code map).
function markLegacyFree() {
  if (D.settings.get('aiLegacyFree') === true) return false
  D.settings.set({ aiLegacyFree: true, aiLegacyFreeSince: new Date().toISOString() })
  return true
}
const legacyFree = () => D.settings.get('aiLegacyFree') === true
// the setting: auto | fast | smart | best (anything else reads as auto)
const setting = () => { const v = D.settings.get('aiModel'); return MODELS[v] || v === 'auto' ? v : 'auto' }
// the tier a request runs on: the setting, or for Auto the one that suits the job
function tierFor(mode) { const s = setting(); if (s !== 'auto') return s; return QUICK_MODES.has(String(mode || 'chat')) ? 'fast' : 'smart' }
const tier = () => setting()
const model = (mode) => MODELS[tierFor(mode)]

function headers(k = key(), withFallback = false) {
  const h = { 'content-type': 'application/json', 'x-api-key': k, 'anthropic-version': '2023-06-01' }
  if (withFallback) h['anthropic-beta'] = 'server-side-fallback-2026-07-01'
  return h
}

// An error that knows what went wrong, so the panel can show the right card and the right button.
// kind: nokey | badkey | rate | overloaded | offline | toolong | refusal | other
function aiError(kind, message, extra) { const e = new Error(message); e.kind = kind; Object.assign(e, extra || {}); return e }
const MESSAGES = {
  nokey: 'Add your Claude API key in Settings, Wisp AI, to start asking.',
  badkey: 'That API key was not accepted. It may have been revoked or mistyped.',
  rate: 'You are sending requests faster than your API plan allows.',
  overloaded: 'Claude is very busy right now. Your key is fine.',
  offline: 'Wisp could not reach the AI service. Check your internet connection.',
  toolong: 'This is more text than the model can read at once. Try a shorter selection or fewer tabs.',
  refusal: 'Claude declined to answer this one.',
}
function errFor(status, body, h) {
  let msg = '', type = ''
  try { const j = JSON.parse(body); msg = j.error.message || ''; type = j.error.type || '' } catch { msg = String(body || '').slice(0, 200) }
  if (status === 401 || status === 403 || type === 'authentication_error' || type === 'permission_error') return aiError('badkey', MESSAGES.badkey)
  if (status === 429) { const ra = Math.max(1, Math.min(600, parseInt(h && h.get && h.get('retry-after'), 10) || 20)); return aiError('rate', MESSAGES.rate, { retryAfter: ra }) }
  if (status === 529 || status === 503 || status === 500 || type === 'overloaded_error') return aiError('overloaded', MESSAGES.overloaded)
  if (status === 413 || /prompt is too long|too many tokens|context (window|length)/i.test(msg)) return aiError('toolong', MESSAGES.toolong)
  if (status === 402 || type === 'billing_error') return aiError('other', 'Your Anthropic account is out of credit. Add credit at console.anthropic.com, then try again.')
  return aiError('other', `The AI request failed (${status})${msg ? ': ' + msg : ''}`)
}

// A failed connection (offline, captive portal, blocked) reads as a plain sentence, not a net:: code.
async function post(body, signal, withFallback) {
  markLegacyFree()
  try { return await net.fetch(API(), { method: 'POST', headers: headers(key(), withFallback), signal, body: JSON.stringify(body) }) }
  catch (e) {
    if (e.name === 'AbortError' || (signal && signal.aborted)) { const a = new Error('Stopped'); a.name = 'AbortError'; throw a }
    throw aiError('offline', MESSAGES.offline)
  }
}

function requestBody({ system, messages, maxTokens, tier: t }, streaming) {
  t = MODELS[t] ? t : tierFor('chat')
  const body = { model: MODELS[t], max_tokens: maxTokens || MAX_OUT[t], system, messages, output_config: { effort: EFFORT[t] } }
  // Fast answers without thinking first, so the first words arrive almost at once (Haiku 5.5 thinks by default;
  // turning it off is accepted at effort high and below). Smart and Best think adaptively, and the reasoning comes
  // back as a readable summary, shown under Thinking while it happens.
  if (t === 'fast') body.thinking = { type: 'disabled' }
  else body.thinking = { type: 'adaptive', display: 'summarized' }
  if (streaming) body.stream = true
  // the conversation so far is cached too, so a follow-up only pays for the new question
  body.cache_control = { type: 'ephemeral' }
  // Sonnet and Opus: if Claude declines on a safety classifier, the API retries on a fallback model in the same call
  if (t !== 'fast') body.fallbacks = 'default'
  return { body, withFallback: t !== 'fast', tier: t }
}

// Streams a reply. on({ text }) for text, on({ thinking }) for the reasoning summary, on({ searching }) / on({ results })
// for the web search, on({ fetching }) / on({ fetched }) for web fetch, on({ cite }) when a text block with citations
// closes. Returns { text, stop, usage, resumes, continued, refused }.
// Web search and web fetch run on Anthropic's servers in the same request, so questions about current things get real
// answers with sources. Smart and Best get the newest (dynamic filtering) versions, Fast the basic search. A request
// that rejects one set falls back to the next, then to no tools at all.
const SEARCH = t => ({ type: t, name: 'web_search', max_uses: 5 })
const FETCH = t => ({ type: t, name: 'web_fetch', max_uses: 3, citations: { enabled: true }, max_content_tokens: 24000 })
const TOOLSETS = {
  fast: [[SEARCH('web_search_20250305')]],
  smart: [[SEARCH('web_search_20260318'), FETCH('web_fetch_20260318')], [SEARCH('web_search_20260209'), FETCH('web_fetch_20260209')], [SEARCH('web_search_20250305')]],
}
TOOLSETS.best = TOOLSETS.smart
const searchOn = () => D.settings.get('aiWebSearch') !== false
const toolRejected = (status, text) => status === 400 && /web_search|web_fetch|tools?\b|tool type|server tool/i.test(text || '')
const sleep = (ms, signal) => new Promise((res, rej) => { const t = setTimeout(res, ms); if (signal) signal.addEventListener('abort', () => { clearTimeout(t); const a = new Error('Stopped'); a.name = 'AbortError'; rej(a) }, { once: true }) })
const stopped = () => { const a = new Error('Stopped'); a.name = 'AbortError'; return a }
// how long a stream may stay completely silent before it counts as dropped (the API sends pings while it thinks)
const IDLE_MS = () => +process.env.LUMEN_AI_IDLE_MS || 120000
const CONTINUE = 'Continue exactly where you stopped, mid-sentence if need be. Do not repeat anything you already wrote and do not mention the interruption.'
// an answer is never cut short: a turn that pauses (a long web search), runs out of room (max_tokens) or loses its
// connection part-way carries on in a new request, up to this many times in all
const MAX_RESUME = 5

async function stream(req, on, signal) {
  if (!ready()) throw aiError('nokey', MESSAGES.nokey)
  const { search, mode, ...rest } = req
  const { body, withFallback, tier: t } = requestBody({ tier: tierFor(mode), ...rest }, true)
  let sets = search && searchOn() ? [...(TOOLSETS[t] || TOOLSETS.fast), null] : [null]
  const baseMessages = body.messages
  let full = '', stop = '', usage = null, resumes = 0, continued = 0, retried = 0
  const after = []   // assistant (and "continue") turns added after the user's question, as the API wants them back
  for (;;) {
    if (signal && signal.aborted) throw stopped()
    body.messages = after.length ? [...baseMessages, ...after] : baseMessages
    let res = null
    for (let k = 0; k < sets.length; k++) {
      if (sets[k]) body.tools = sets[k]; else delete body.tools
      try { res = await post(body, signal, withFallback) }
      catch (e) {
        // the connection failed before anything came back: one more try after a short pause
        if (e.kind === 'offline' && retried < 1) { retried++; await sleep(1200, signal); k--; continue }
        throw e
      }
      if (res.ok) break
      const txt = await res.text().catch(() => '')
      if (sets[k] && k < sets.length - 1 && toolRejected(res.status, txt)) continue
      const err = errFor(res.status, txt, res.headers)
      if (err.kind === 'overloaded' && retried < 1) { retried++; await sleep(1500, signal); k--; continue }
      throw err
    }
    // when a request worked with a tool set, the follow-up requests use the same one (and never fall back again)
    sets = [body.tools || null]
    const r = await readStream(res, on, signal, s => { full += s })
    stop = r.stop; if (r.usage) usage = r.usage
    const blocks = r.blocks
    if (signal && signal.aborted) throw stopped()
    // the server paused a long turn (web search): send it back as it came and it carries on
    if (stop === 'pause_turn' && resumes < MAX_RESUME && blocks.length) {
      resumes++
      after.push({ role: 'assistant', content: blocks.filter(c => !(c.type === 'text' && !c.text)) })
      continue
    }
    // out of room, or the connection dropped (or the service hiccupped) part-way: keep going from where it stopped
    const cut = stop === 'max_tokens' || r.dropped
    if (cut && continued < MAX_RESUME) {
      const keep = whole(blocks)
      if (!keep.length) {
        // nothing usable came back yet: ask again from the start (once)
        if (r.dropped && retried < 2) { retried++; await sleep(1200, signal); continue }
      } else {
        continued++
        after.push({ role: 'assistant', content: keep }, { role: 'user', content: CONTINUE })
        on({ continuing: true })
        continue
      }
    }
    if (r.dropped) throw r.dropped
    break
  }
  if (stop === 'refusal' && !full.trim()) throw aiError('refusal', MESSAGES.refusal)
  return { text: full, stop, usage, resumes, continued, refused: stop === 'refusal' }
}
// the blocks of a cut-off turn that can go back to the API: text, thinking that was signed, and server tool calls
// that got their results
function whole(blocks) {
  const done = new Set(blocks.filter(b => /_tool_result$/.test(b.type)).map(b => b.tool_use_id))
  const out = blocks.filter(b => (b.type === 'text' && b.text) || (b.type === 'thinking' && b.signature) || b.type === 'redacted_thinking' ||
    (b.type === 'server_tool_use' && done.has(b.id)) || (/_tool_result$/.test(b.type) && b.tool_use_id))
  // the turn must say something: thinking alone is not a turn
  return out.some(b => b.type === 'text' || b.type === 'server_tool_use') ? out : []
}
// Reads one SSE response. Robust to events split across chunks, CRLF line ends and multi-line data fields.
async function readStream(res, on, signal, addText) {
  const reader = res.body.getReader()
  const dec = new TextDecoder()
  let buf = '', stop = '', usage = null, dropped = null
  const blocks = new Map()   // index -> { type, cites: [], json: '' }
  const raw = new Map()      // index -> the content block as the API will want it back
  let idle = null
  const arm = () => { clearTimeout(idle); idle = setTimeout(() => { dropped = aiError('offline', 'The connection went quiet while Claude was answering.'); try { reader.cancel() } catch {} }, IDLE_MS()) }
  const handle = ev => {
    if (ev.type === 'content_block_start') {
      const cb = ev.content_block || {}
      blocks.set(ev.index, { type: cb.type, cites: [], json: '' })
      raw.set(ev.index, JSON.parse(JSON.stringify(cb)))
      if (cb.type === 'server_tool_use' && cb.name === 'web_search') on({ searching: (cb.input && cb.input.query) || '' })
      else if (cb.type === 'server_tool_use' && cb.name === 'web_fetch') on({ fetching: (cb.input && cb.input.url) || '' })
      else if (cb.type === 'web_search_tool_result') on({ results: Array.isArray(cb.content) ? cb.content.filter(r => r && r.url).map(r => ({ url: String(r.url), title: String(r.title || '') })) : [] })
      else if (cb.type === 'web_fetch_tool_result') { const c = cb.content || {}; if (c.url) on({ fetched: { url: String(c.url), title: String((c.content && c.content.title) || '') } }) }
      else if (cb.type === 'thinking') on({ thinkStart: true })
    } else if (ev.type === 'content_block_delta' && ev.delta) {
      const b = blocks.get(ev.index) || { type: 'text', cites: [], json: '' }
      const rb = raw.get(ev.index)
      const d = ev.delta
      if (rb) {
        if (d.type === 'text_delta') rb.text = (rb.text || '') + (d.text || '')
        else if (d.type === 'citations_delta' && d.citation) (rb.citations = rb.citations || []).push(d.citation)
        else if (d.type === 'thinking_delta') rb.thinking = (rb.thinking || '') + (d.thinking || '')
        else if (d.type === 'signature_delta') rb.signature = d.signature
      }
      if (d.type === 'text_delta' && d.text) { addText(d.text); on({ text: d.text }) }
      else if (d.type === 'thinking_delta' && d.thinking) on({ thinking: d.thinking })
      else if (d.type === 'citations_delta' && d.citation) b.cites.push(d.citation)
      else if (d.type === 'input_json_delta' && b.type === 'server_tool_use') b.json += d.partial_json || ''
      blocks.set(ev.index, b)
    } else if (ev.type === 'content_block_stop') {
      const b = blocks.get(ev.index), rb = raw.get(ev.index)
      if (b && b.type === 'server_tool_use' && b.json) {
        try { const inp = JSON.parse(b.json); if (rb) rb.input = inp; if (inp.query) on({ searching: String(inp.query) }); else if (inp.url) on({ fetching: String(inp.url) }) } catch {}
      }
      if (b && b.type === 'thinking') on({ thinkEnd: true })
      if (b && b.cites.length) for (const c of b.cites) {
        if (c.type === 'web_search_result_location' || c.url) on({ cite: { web: true, url: String(c.url || ''), title: String(c.title || ''), quote: String(c.cited_text || '').trim() } })
        else on({ cite: { quote: String(c.cited_text || '').trim(), doc: c.document_index | 0, title: c.document_title || '' } })
      }
    } else if (ev.type === 'message_delta' && ev.delta) { if (ev.delta.stop_reason) stop = ev.delta.stop_reason; if (ev.usage) usage = { ...(usage || {}), ...ev.usage } }
    else if (ev.type === 'message_start' && ev.message && ev.message.usage) usage = ev.message.usage
    else if (ev.type === 'error') {
      const t = ev.error && ev.error.type
      // a hiccup on the service's side part-way: carry on from what arrived
      if (t === 'overloaded_error' || t === 'api_error') { dropped = aiError('overloaded', MESSAGES.overloaded); return }
      if (t === 'rate_limit_error') throw aiError('rate', MESSAGES.rate, { retryAfter: 20 })
      throw aiError('other', (ev.error && ev.error.message) || 'The answer was cut off by an error.')
    }
  }
  try {
    arm()
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      arm()
      buf += dec.decode(value, { stream: true }).replace(/\r\n?/g, '\n')
      let i
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const chunk = buf.slice(0, i); buf = buf.slice(i + 2)
        const data = chunk.split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5).replace(/^ /, '')).join('\n')
        if (!data) continue
        let ev; try { ev = JSON.parse(data) } catch { continue }
        handle(ev)
        if (dropped) break
      }
      if (dropped) break
    }
    // a last event without the blank line after it
    if (!dropped && buf.trim()) { const data = buf.split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5).replace(/^ /, '')).join('\n'); try { if (data) handle(JSON.parse(data)) } catch {} }
  } catch (e) {
    if (e.name === 'AbortError' || (signal && signal.aborted)) { clearTimeout(idle); throw stopped() }
    if (e.kind) { clearTimeout(idle); throw e }
    dropped = aiError('offline', 'The connection dropped while Claude was answering. Try again.')
  } finally { clearTimeout(idle) }
  if (signal && signal.aborted) throw stopped()
  // a stream that ended without saying why was cut off on the way
  if (!dropped && !stop) dropped = aiError('offline', 'The connection dropped while Claude was answering. Try again.')
  return { stop, usage, dropped, blocks: [...raw.keys()].sort((a, b) => a - b).map(i => raw.get(i)) }
}

async function once({ system, messages, maxTokens = 16000, mode = 'plan' }, signal) {
  if (!ready()) throw aiError('nokey', MESSAGES.nokey)
  // plans and groupings are quick jobs: Fast on Auto, the chosen model otherwise
  const t = setting() === 'auto' ? 'fast' : setting()
  const { body, withFallback } = requestBody({ system, messages, maxTokens, tier: t }, false)
  const res = await post(body, signal, withFallback)
  const text = await res.text()
  if (!res.ok) throw errFor(res.status, text, res.headers)
  const j = JSON.parse(text)
  if (j.stop_reason === 'refusal') throw aiError('refusal', MESSAGES.refusal)
  return (j.content || []).filter(c => c.type === 'text').map(c => c.text).join('')
}

// 4.2: opens the connection to the AI service ahead of the first question (DNS, TLS and HTTP/2 set up while the panel
// is still sliding in), so asking does not wait on it. Listing one model is free; at most once every two minutes.
let warmAt = 0
function warm() {
  if (!ready() || Date.now() - warmAt < 120000) return
  warmAt = Date.now()
  net.fetch(MODELS_URL() + '?limit=1', { headers: headers() }).then(r => r.arrayBuffer()).catch(() => { warmAt = 0 })
}

// 4.3: one turn of Claude in Lumen (the agent): a tool-using request on Smart (Sonnet) or Best (Opus), never Fast.
// Returns the parsed message; the caller appends its content unchanged (thinking blocks included) to the history.
async function agentTurn({ system, tools, messages, maxTokens = 16000 }, signal) {
  if (!ready()) throw aiError('nokey', MESSAGES.nokey)
  const t = setting() === 'best' ? 'best' : 'smart'
  const body = { model: MODELS[t], max_tokens: maxTokens, system, tools, messages, output_config: { effort: t === 'best' ? 'medium' : 'low' }, cache_control: { type: 'ephemeral' }, fallbacks: 'default' }
  const res = await post(body, signal, true)
  const text = await res.text()
  if (!res.ok) throw errFor(res.status, text, res.headers)
  const j = JSON.parse(text)
  if (j.stop_reason === 'refusal' && !(j.content || []).some(c => c.type === 'tool_use')) throw aiError('refusal', MESSAGES.refusal)
  return j
}

// Checks a key without spending anything: listing models is free. { ok, kind, message }
async function validate(k) {
  k = String(k || '').trim()
  if (!/^sk-ant-[A-Za-z0-9_-]{8,}$/.test(k)) return { ok: false, kind: 'format', message: 'Claude API keys start with sk-ant- and are about 100 characters long. Copy the whole key.' }
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 12000)
  try {
    const res = await net.fetch(MODELS_URL() + '?limit=1', { headers: headers(k), signal: ctl.signal })
    if (res.ok) return { ok: true }
    const e = errFor(res.status, await res.text().catch(() => ''), res.headers)
    // a busy or rate limited service still proves the key was read
    if (e.kind === 'rate' || e.kind === 'overloaded') return { ok: true, note: e.message }
    return { ok: false, kind: e.kind, message: e.message }
  } catch { return { ok: false, kind: 'offline', message: MESSAGES.offline } }
  finally { clearTimeout(t) }
}

const SYSTEM = `You are Wisp AI, a general AI assistant built into the Wisp web browser. Answer whatever the user asks, directly and helpfully, like any capable assistant: questions about the world, advice, writing, code, maths, ideas.
Context: the page the user is on, their open tabs, a video's transcript, their browsing history or a passage they selected may be attached as documents or quoted. They are optional context, not the topic. Use them when the question is about them (this page, this video, this article, "summarize", "explain this", a quoted passage) or when they clearly help, and then cite the passages you rely on. When the question is about something else, answer it from your own knowledge and the web, and do not mention the page at all: never say that the page does not contain the answer.
When you can search the web, use it for anything current or specific that you are not sure of (recent releases, ratings, news, prices, scores, schedules, versions), and answer from what you find. When an answer rests on the web, say so in a few words ("According to ...") and cite the sources. You can also fetch a web address the user gives you.
Be honest about uncertainty: if you are not sure, or sources disagree, say so plainly instead of guessing. Never invent facts, quotes, numbers or links.
Format with Markdown: lead with the answer in the first sentence, then short paragraphs; bullet lists only for several separate items; a table only for real comparisons; fenced code blocks with the language for code. Use a heading only in long answers. Bold the one or two phrases that matter most. Never use emoji.
Be concise: say what matters and stop. Match the language the user writes in; when there is no user text, use the language of the page.
After a conversational answer, end with up to three short follow-up questions the user is likely to ask next, written as the user would ask them, inside <followups> tags, one per line starting with "- ". Leave the follow-ups out of translations, rewrites and corrections.`

const SYSTEM_TOOL = `You are Wisp AI inside the Wisp web browser. Do exactly the task asked and reply with the result only: no preamble, no quotes around it, no notes after it, never emoji.`

// a page as a citable document; the big block is marked for caching so follow-up questions about it are cheap
function docBlock(page, cache) {
  const b = { type: 'document', source: { type: 'text', media_type: 'text/plain', data: page.text || ' ' }, title: String(page.title || page.url || 'Page').slice(0, 200), context: String(page.url || '').slice(0, 500), citations: { enabled: true } }
  if (cache) b.cache_control = { type: 'ephemeral' }
  return b
}

// Ask the model to sort tabs into groups. Returns [{ name, color, ids }] or throws.
async function groupTabs(tabs) {
  if (tabs.length < 2) return []
  const list = tabs.map(t => `${t.id}\t${(t.title || '').slice(0, 80)}\t${t.url.slice(0, 120)}`).join('\n')
  const out = await once({
    system: 'You sort browser tabs into a few groups. Reply with JSON only, no prose.',
    messages: [{ role: 'user', content: `Sort these tabs into 2 to 6 groups by what they are for, such as Work, Shopping, Video, Social, News, Research, or a topic name. Use short group names of one or two words, no emoji. Leave a tab out if it fits nowhere. Each group needs at least 2 tabs.
Colors to choose from: blue, purple, pink, orange, yellow, green, teal, gray.
Tabs (id, title, url):
${list}

Reply as: {"groups":[{"name":"Work","color":"green","ids":[1,2]}]}` }],
    maxTokens: 8000,
  })
  const m = out.match(/\{[\s\S]*\}/)
  const j = JSON.parse(m ? m[0] : out)
  const valid = new Set(tabs.map(t => t.id)), used = new Set()
  return (j.groups || []).map(g => ({
    name: String(g.name || 'Group').replace(/[^\p{L}\p{N} &'-]/gu, '').slice(0, 24) || 'Group',
    color: ['blue', 'purple', 'pink', 'orange', 'yellow', 'green', 'teal', 'gray'].includes(g.color) ? g.color : 'blue',
    ids: (g.ids || []).map(Number).filter(id => valid.has(id) && !used.has(id) && used.add(id)),
  })).filter(g => g.ids.length >= 2)
}

module.exports = { tierFor, setting, QUICK_MODES, ready, setKey, markLegacyFree, legacyFree, warm, agentTurn, stream, once, validate, groupTabs, docBlock, SYSTEM, SYSTEM_TOOL, MODELS, TIER_NAMES, tier, model, aiError, MESSAGES }
