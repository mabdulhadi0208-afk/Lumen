// Lumen AI: the Claude API with the user's own key (kept here, in the main process, and never shown to a page).
// Streaming answers, page grounding with cited quotes, prompt caching of the page, and errors that read as sentences.
const { net } = require('electron')
const D = require('./data')

// read on every call so tests can point it at a local mock server
const API = () => process.env.LUMEN_AI_API || 'https://api.anthropic.com/v1/messages'
const MODELS_URL = () => API().replace(/\/messages\/?$/, '/models')
const MODELS = { fast: 'claude-haiku-5-5', smart: 'claude-sonnet-5-5', best: 'claude-opus-5-5' }
// Effort per tier: a side panel answer should arrive quickly, Best is allowed to think harder.
const EFFORT = { fast: 'low', smart: 'low', best: 'medium' }
const TIER_NAMES = { fast: 'Fast', smart: 'Smart', best: 'Best' }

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
const tier = () => MODELS[D.settings.get('aiModel')] ? D.settings.get('aiModel') : 'fast'
const model = () => MODELS[tier()]

function headers(k = key(), withFallback = false) {
  const h = { 'content-type': 'application/json', 'x-api-key': k, 'anthropic-version': '2023-06-01' }
  if (withFallback) h['anthropic-beta'] = 'server-side-fallback-2026-07-01'
  return h
}

// An error that knows what went wrong, so the panel can show the right card and the right button.
// kind: nokey | badkey | rate | overloaded | offline | toolong | refusal | other
function aiError(kind, message, extra) { const e = new Error(message); e.kind = kind; Object.assign(e, extra || {}); return e }
const MESSAGES = {
  nokey: 'Add your Claude API key in Settings, Lumen AI, to start asking.',
  badkey: 'That API key was not accepted. It may have been revoked or mistyped.',
  rate: 'You are sending requests faster than your API plan allows.',
  overloaded: 'Claude is very busy right now. Your key is fine.',
  offline: 'Lumen could not reach the AI service. Check your internet connection.',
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

function requestBody({ system, messages, maxTokens }, streaming) {
  const t = tier(), body = { model: MODELS[t], max_tokens: maxTokens, system, messages, output_config: { effort: EFFORT[t] } }
  // 4.2: Fast answers without thinking first, so the first words arrive almost at once (Haiku 5.5 thinks by default;
  // turning it off is accepted at effort high and below). Smart and Best keep thinking, for better answers.
  if (t === 'fast') body.thinking = { type: 'disabled' }
  if (streaming) body.stream = true
  // the conversation so far is cached too, so a follow-up only pays for the new question
  body.cache_control = { type: 'ephemeral' }
  // Sonnet and Opus: if Claude declines on a safety classifier, the API retries on a fallback model in the same call
  if (t !== 'fast') body.fallbacks = 'default'
  return { body, withFallback: t !== 'fast' }
}

// Streams a reply. on({ text }) for text, on({ cite }) when a text block with citations closes. Returns the full text.
// 4.6.2: Anthropic's web search runs on the server, in the same request, so questions about current things (ratings,
// news, prices, scores) get real answers with sources. The dynamic-filtering version needs Sonnet or Opus; Haiku (Fast)
// takes the basic one. A request that rejects one falls back to the other, then to no search at all.
const SEARCH_TYPES = { fast: ['web_search_20250305'], smart: ['web_search_20260209', 'web_search_20250305'], best: ['web_search_20260209', 'web_search_20250305'] }
const searchOn = () => D.settings.get('aiWebSearch') !== false
const toolRejected = (status, text) => status === 400 && /web_search|tools?\b|tool type|server tool/i.test(text || '')
async function stream(req, on, signal) {
  if (!ready()) throw aiError('nokey', MESSAGES.nokey)
  const { search, ...rest } = req
  const { body, withFallback } = requestBody({ maxTokens: 16000, ...rest }, true)
  const kinds = search && searchOn() ? [...(SEARCH_TYPES[tier()] || SEARCH_TYPES.fast), null] : [null]
  let res = null
  // 4.6.3: a web search that runs long stops with stop_reason pause_turn; Lumen sends the turn back with what Claude
  // wrote so far (every block, as it came) and the server carries on where it paused, up to MAX_RESUME times
  const MAX_RESUME = 3, baseMessages = body.messages
  let full = '', stop = '', usage = null, resumes = 0
  const sent = []   // the assistant content of the paused requests so far
  for (;;) {
  if (sent.length) body.messages = [...baseMessages, ...sent.map(content => ({ role: 'assistant', content }))]
  for (let k = 0; k < kinds.length; k++) {
    if (kinds[k]) body.tools = [{ type: kinds[k], name: 'web_search', max_uses: 5 }]; else delete body.tools
    res = await post(body, signal, withFallback)
    if (res.ok) break
    const txt = await res.text().catch(() => '')
    if (kinds[k] && k < kinds.length - 1 && toolRejected(res.status, txt)) continue
    throw errFor(res.status, txt, res.headers)
  }
  // when a request worked with a search type, the resumes use the same one (and never fall back again)
  if (body.tools) kinds.splice(0, kinds.length, kinds.find(x => x && body.tools[0].type === x))
  else kinds.splice(0, kinds.length, null)
  const reader = res.body.getReader()
  const dec = new TextDecoder()
  let buf = ''
  stop = ''
  const blocks = new Map()   // index -> { text: bool, cites: [] }
  const raw = new Map()      // index -> the content block as the API will want it back (for pause_turn)
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      buf += dec.decode(value, { stream: true })
      let i
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const chunk = buf.slice(0, i); buf = buf.slice(i + 2)
        const line = chunk.split('\n').find(l => l.startsWith('data:'))
        if (!line) continue
        let ev; try { ev = JSON.parse(line.slice(5).trim()) } catch { continue }
        if (ev.type === 'content_block_start') {
          const cb = ev.content_block || {}
          blocks.set(ev.index, { text: cb.type === 'text', cites: [], type: cb.type, json: '' })
          raw.set(ev.index, JSON.parse(JSON.stringify(cb)))
          // the server's own tools: a search starting, and its results (a list; an error comes back as an object)
          if (cb.type === 'server_tool_use' && cb.name === 'web_search') on({ searching: (cb.input && cb.input.query) || '' })
          else if (cb.type === 'web_search_tool_result') on({ results: Array.isArray(cb.content) ? cb.content.filter(r => r && r.url).map(r => ({ url: String(r.url), title: String(r.title || '') })) : [] })
        } else if (ev.type === 'content_block_delta' && ev.delta) {
          const b = blocks.get(ev.index) || { text: true, cites: [] }
          const rb = raw.get(ev.index)
          if (rb) {
            if (ev.delta.type === 'text_delta') rb.text = (rb.text || '') + (ev.delta.text || '')
            else if (ev.delta.type === 'citations_delta' && ev.delta.citation) (rb.citations = rb.citations || []).push(ev.delta.citation)
            else if (ev.delta.type === 'thinking_delta') rb.thinking = (rb.thinking || '') + (ev.delta.thinking || '')
            else if (ev.delta.type === 'signature_delta') rb.signature = ev.delta.signature
          }
          if (ev.delta.type === 'text_delta' && ev.delta.text) { full += ev.delta.text; on({ text: ev.delta.text }) }
          else if (ev.delta.type === 'citations_delta' && ev.delta.citation) b.cites.push(ev.delta.citation)
          else if (ev.delta.type === 'input_json_delta' && b.type === 'server_tool_use') b.json += ev.delta.partial_json || ''
          blocks.set(ev.index, b)
        } else if (ev.type === 'content_block_stop') {
          const b = blocks.get(ev.index)
          if (b && b.type === 'server_tool_use' && b.json) { try { const inp = JSON.parse(b.json); const rb = raw.get(ev.index); if (rb) rb.input = inp; if (inp.query) on({ searching: String(inp.query) }) } catch {} }
          if (b && b.cites.length) for (const c of b.cites) {
            if (c.type === 'web_search_result_location' || c.url) on({ cite: { web: true, url: String(c.url || ''), title: String(c.title || ''), quote: String(c.cited_text || '').trim() } })
            else on({ cite: { quote: String(c.cited_text || '').trim(), doc: c.document_index | 0, title: c.document_title || '' } })
          }
        } else if (ev.type === 'message_delta' && ev.delta) { if (ev.delta.stop_reason) stop = ev.delta.stop_reason; if (ev.usage) usage = ev.usage }
        else if (ev.type === 'message_start' && ev.message && ev.message.usage) usage = ev.message.usage
        else if (ev.type === 'error') {
          const t = ev.error && ev.error.type
          if (t === 'overloaded_error') throw aiError('overloaded', MESSAGES.overloaded)
          if (t === 'rate_limit_error') throw aiError('rate', MESSAGES.rate, { retryAfter: 20 })
          throw aiError('other', (ev.error && ev.error.message) || 'The answer was cut off by an error.')
        }
      }
    }
  } catch (e) {
    if (e.name === 'AbortError' || (signal && signal.aborted)) { const a = new Error('Stopped'); a.name = 'AbortError'; throw a }
    if (e.kind) throw e
    throw aiError('offline', 'The connection dropped while Claude was answering. Try again.')
  }
  if (stop === 'pause_turn' && resumes < MAX_RESUME && raw.size && !(signal && signal.aborted)) {
    resumes++
    sent.push([...raw.keys()].sort((a, b) => a - b).map(i => raw.get(i)).filter(c => !(c.type === 'text' && !c.text)))
    continue
  }
  break
  }
  if (stop === 'refusal' && !full.trim()) throw aiError('refusal', MESSAGES.refusal)
  return { text: full, stop, usage, resumes }
}

async function once({ system, messages, maxTokens = 4000 }, signal) {
  if (!ready()) throw aiError('nokey', MESSAGES.nokey)
  const { body, withFallback } = requestBody({ system, messages, maxTokens }, false)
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
async function agentTurn({ system, tools, messages, maxTokens = 8000 }, signal) {
  if (!ready()) throw aiError('nokey', MESSAGES.nokey)
  const t = tier() === 'best' ? 'best' : 'smart'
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

const SYSTEM = `You are Lumen AI, a general AI assistant built into the Lumen web browser. Answer whatever the user asks, directly and helpfully, like any capable assistant: questions about the world, advice, writing, code, maths, ideas.
The page or tabs the user has open may be attached as documents. They are optional context, not the topic. Use them when the question is about them (this page, this video, this article, "summarize", "explain this", a quoted passage) or when they clearly help, and then cite the passages you rely on. When the question is about something else, answer it from your own knowledge and the web, and do not mention the page at all: never say that the page does not contain the answer.
When you can search the web, use it for anything current or specific that you are not sure of (recent releases, game and player ratings, news, prices, scores, schedules), and answer from what you find.
Format with Markdown: short paragraphs, bullet lists only for several separate items, a table only for real comparisons, fenced code blocks for code. Use a heading only in long answers. Never use emoji.
Be direct and concise; lead with the answer. Match the language the user writes in; when there is no user text, use the language of the page.`

const SYSTEM_TOOL = `You are Lumen AI inside the Lumen web browser. Do exactly the task asked and reply with the result only: no preamble, no quotes around it, no notes after it, never emoji.`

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
    maxTokens: 4000,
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

module.exports = { ready, setKey, markLegacyFree, legacyFree, warm, agentTurn, stream, once, validate, groupTabs, docBlock, SYSTEM, SYSTEM_TOOL, MODELS, TIER_NAMES, tier, model, aiError, MESSAGES }
