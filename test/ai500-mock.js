// A local stand-in for the Claude Messages API that speaks Anthropic's SSE: thinking (with summarized text and a
// signature), text, citations (page char_location and web_search_result_location), the web search server tool
// (server_tool_use + web_search_tool_result) and, for non-streaming agent turns, tool_use. Used by test/ai500.js and
// test/ai500shot.js. What it sends depends on words in the last user message:
//   RICH   a web search, a cited answer with a heading, a list, a table and a code block
//   THINK  a long thinking phase (about 6 s of summarized thinking) before the text
//   SLOW   text that takes its time (for Stop)
//   anything else: a short answer (with thinking when the request asked for it)
// Every streamed answer ends with a <followups> block of three questions.
const http = require('http')
const wait = ms => new Promise(r => setTimeout(r, ms))
const textOf = c => typeof c === 'string' ? c : (c || []).filter(b => b.type === 'text').map(b => b.text).join('\n')
const sse = (res, ev) => { try { res.write(`event: ${ev.type}\ndata: ${JSON.stringify(ev)}\n\n`) } catch {} }

const RICH = [
  '## Glass, in short\n\nGlass is an **amorphous solid**: its atoms have no tidy order, so light passes straight through it.',
  { cite: 'web', url: 'https://glass.example/what-is-glass', title: 'What is glass? A materials primer', quote: 'Glass is an amorphous solid' , text: ' Most everyday glass is soda-lime glass.' },
  { cite: 'page', text: ' The page calls it a material of light.' },
  '\n\n- Mostly **silica** (sand), about 70%\n- Soda lowers the melting point\n- Lime makes it stable in water\n\n| Kind | Typical use |\n| --- | --- |\n| Soda-lime | Windows, bottles |\n| Borosilicate | Labware, cookware |\n\nTo estimate the batch for a small furnace:\n\n```js\n// parts by weight for 1 kg of soda-lime glass\nconst batch = { silica: 0.72, soda: 0.14, lime: 0.10, other: 0.04 }\nfunction grams(kg) {\n  return Object.fromEntries(Object.entries(batch).map(([k, v]) => [k, Math.round(v * kg * 1000)]))\n}\nconsole.log(grams(1)) // { silica: 720, soda: 140, ... }\n```\n',
  { cite: 'web', url: 'https://museum.example/borosilicate', title: 'Borosilicate glass and why labs use it', quote: 'Borosilicate resists thermal shock', text: 'Borosilicate glass handles sudden heat far better.' },
]
const FOLLOW = '\n\n<followups>\n- How is glass recycled?\n- Why is borosilicate glass heat resistant?\n- What gives coloured glass its colour?\n</followups>'

function create() {
  const posts = []
  const state = { reject: new Set(), agent: null, seen: new Set() }
  const server = http.createServer((req, res) => {
    if (req.method === 'GET') { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"data":[]}'); return }
    let b = ''; req.on('data', d => b += d); req.on('end', async () => {
      let body = {}; try { body = JSON.parse(b) } catch {}
      const rec = { body, headers: req.headers, aborted: false, at: Date.now() }
      posts.push(rec)
      for (const t of body.tools || []) if (state.reject.has(t.type)) { res.writeHead(400, { 'content-type': 'application/json' }); res.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: `tools: '${t.type}' is not supported on this model` } })); return }
      if (!body.stream) {
        // an agent turn (tool use) or a plan
        const content = state.agent ? state.agent(body) : [{ type: 'text', text: JSON.stringify({ reply: 'Nothing to do.', actions: [] }) }]
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ id: 'msg_x', type: 'message', role: 'assistant', content, stop_reason: content.some(c => c.type === 'tool_use') ? 'tool_use' : 'end_turn', usage: { input_tokens: 10, output_tokens: 10 } }))
        return
      }
      const userQs = body.messages.filter(m => m.role === 'user').map(m => textOf(m.content)).filter(t => !/^Continue exactly where you stopped/.test(t))
      const last = userQs[userQs.length - 1] || ''
      // assistant turns since the latest real question (earlier questions in the chat do not count)
      const qi = body.messages.map((m, k) => m.role === 'user' && !/^Continue exactly where you stopped/.test(textOf(m.content)) ? k : -1).filter(k => k >= 0).pop() || 0
      const turns = body.messages.slice(qi).filter(m => m.role === 'assistant').length
      const once = k => { if (state.seen.has(k + '|' + last)) return false; state.seen.add(k + '|' + last); return true }
      if (/OVERLOAD/.test(last) && once('ov')) { res.writeHead(529, { 'content-type': 'application/json' }); res.end(JSON.stringify({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } })); return }
      res.on('close', () => { if (!res.writableEnded) rec.aborted = true })
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      const plain = async (text, stop, ms = 5) => {
        sse(res, { type: 'message_start', message: { id: 'msg_p', usage: { input_tokens: 10 } } })
        sse(res, { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } })
        for (let k = 0; k < text.length && !rec.aborted; k += 6) { sse(res, { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: text.slice(k, k + 6) } }); await wait(ms) }
        sse(res, { type: 'content_block_stop', index: 0 })
        sse(res, { type: 'message_delta', delta: { stop_reason: stop }, usage: { output_tokens: 50 } }); sse(res, { type: 'message_stop' }); res.end()
      }
      // an answer that runs out of room part-way, then carries on when asked to continue
      if (/MAXTOK/.test(last)) return plain(turns === 0 ? 'The first half of a long answer, ' : 'and the second half, all of it.', turns === 0 ? 'max_tokens' : 'end_turn')
      // a web search that pauses the turn
      if (/PAUSE/.test(last)) {
        if (turns === 0) {
          sse(res, { type: 'message_start', message: { id: 'msg_q', usage: { input_tokens: 10 } } })
          sse(res, { type: 'content_block_start', index: 0, content_block: { type: 'server_tool_use', id: 'srvp', name: 'web_search', input: {} } })
          sse(res, { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '{"query":"paused search"}' } })
          sse(res, { type: 'content_block_stop', index: 0 })
          sse(res, { type: 'content_block_start', index: 1, content_block: { type: 'web_search_tool_result', tool_use_id: 'srvp', content: [{ type: 'web_search_result', url: 'https://pause.example/a', title: 'Paused result', encrypted_content: 'p' }] } })
          sse(res, { type: 'content_block_stop', index: 1 })
          sse(res, { type: 'message_delta', delta: { stop_reason: 'pause_turn' } }); sse(res, { type: 'message_stop' }); res.end(); return
        }
        return plain('Resumed after the pause and finished.', 'end_turn')
      }
      // a slow answer: about a minute of steady chunks, which must arrive whole
      if (/SLOW60/.test(last)) {
        sse(res, { type: 'message_start', message: { id: 'msg_s', usage: { input_tokens: 10 } } })
        sse(res, { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } })
        for (let k = 0; k < 40 && !rec.aborted; k++) { sse(res, { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: `w${k} ` } }); await wait(1500) }
        if (rec.aborted) return
        sse(res, { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'THE END' } })
        sse(res, { type: 'content_block_stop', index: 0 })
        sse(res, { type: 'message_delta', delta: { stop_reason: 'end_turn' } }); sse(res, { type: 'message_stop' }); res.end(); return
      }
      // events split at odd places across network chunks, with CRLF line ends
      if (/CHUNKY/.test(last)) {
        const evs = [{ type: 'message_start', message: { id: 'msg_c', usage: { input_tokens: 10 } } }, { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }]
        for (const w of ['Split ', 'across ', 'many ', 'chunks ', 'and ', 'still ', 'whole.']) evs.push({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: w } })
        evs.push({ type: 'content_block_stop', index: 0 }, { type: 'message_delta', delta: { stop_reason: 'end_turn' } }, { type: 'message_stop' })
        const all = evs.map(e => `event: ${e.type}\r\ndata: ${JSON.stringify(e)}\r\n\r\n`).join('')
        for (let k = 0; k < all.length; k += 23) { res.write(all.slice(k, k + 23)); await wait(4) }
        res.end(); return
      }
      // the connection drops part-way the first time
      if (/DROP/.test(last) && turns === 0 && once('drop')) {
        sse(res, { type: 'message_start', message: { id: 'msg_d', usage: { input_tokens: 10 } } })
        sse(res, { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } })
        sse(res, { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Before the drop, ' } })
        await wait(150); res.socket.destroy(); return
      }
      if (/DROP/.test(last)) return plain(turns ? 'after the drop.' : 'A fresh start.', 'end_turn')
      // the turn is refused part-way
      if (/REFUSE/.test(last)) return plain('I can start on this, but', 'refusal')
      const first = body.messages[0].content
      const docs = Array.isArray(first) ? first.filter(x => x.type === 'document') : []
      sse(res, { type: 'message_start', message: { id: 'msg_1', usage: { input_tokens: 100, cache_read_input_tokens: posts.length > 1 ? 80 : 0 } } })
      let i = 0
      const think = body.thinking && body.thinking.type === 'adaptive'
      if (think || /THINK/.test(last)) {
        sse(res, { type: 'content_block_start', index: i, content_block: { type: 'thinking', thinking: '', signature: '' } })
        const steps = /THINK/.test(last) ? ['Looking at what the page says about glass. ', 'Checking which kinds of glass matter here. ', 'Weighing soda-lime against borosilicate for the comparison. ', 'Planning a short answer with a table. ']
          : ['Working out what is being asked. ']
        for (const s of steps) { if (rec.aborted) return; sse(res, { type: 'content_block_delta', index: i, delta: { type: 'thinking_delta', thinking: s } }); await wait(/THINK/.test(last) ? 1500 : 30) }
        sse(res, { type: 'content_block_delta', index: i, delta: { type: 'signature_delta', signature: 'sig-' + posts.length } })
        sse(res, { type: 'content_block_stop', index: i++ })
      }
      const words = async (text, ms) => {
        sse(res, { type: 'content_block_start', index: i, content_block: { type: 'text', text: '' } })
        for (let k = 0; k < text.length && !rec.aborted; k += 7) { sse(res, { type: 'content_block_delta', index: i, delta: { type: 'text_delta', text: text.slice(k, k + 7) } }); await wait(ms) }
        sse(res, { type: 'content_block_stop', index: i++ })
      }
      if (/RICH/.test(last)) {
        const search = (body.tools || []).find(t => t.name === 'web_search')
        if (search) {
          sse(res, { type: 'content_block_start', index: i, content_block: { type: 'server_tool_use', id: 'srv1', name: 'web_search', input: {} } })
          sse(res, { type: 'content_block_delta', index: i, delta: { type: 'input_json_delta', partial_json: '{"query":"what is glass made of"}' } })
          sse(res, { type: 'content_block_stop', index: i++ }); await wait(300)
          sse(res, { type: 'content_block_start', index: i, content_block: { type: 'web_search_tool_result', tool_use_id: 'srv1', content: [
            { type: 'web_search_result', url: 'https://glass.example/what-is-glass', title: 'What is glass? A materials primer', encrypted_content: 'a' },
            { type: 'web_search_result', url: 'https://museum.example/borosilicate', title: 'Borosilicate glass and why labs use it', encrypted_content: 'b' }] } })
          sse(res, { type: 'content_block_stop', index: i++ })
        }
        for (const part of RICH) {
          if (rec.aborted) return
          if (typeof part === 'string') { await words(part, 8); continue }
          sse(res, { type: 'content_block_start', index: i, content_block: { type: 'text', text: '', citations: [] } })
          if (part.cite === 'web') sse(res, { type: 'content_block_delta', index: i, delta: { type: 'citations_delta', citation: { type: 'web_search_result_location', url: part.url, title: part.title, cited_text: part.quote, encrypted_index: 'z' } } })
          else if (docs.length) {
            const d = docs[docs.length - 1]; const m = String(d.source.data).match(/Glass has always[^.]*\./) || [String(d.source.data).slice(0, 80)]
            sse(res, { type: 'content_block_delta', index: i, delta: { type: 'citations_delta', citation: { type: 'char_location', cited_text: m[0], document_index: docs.length - 1, document_title: d.title, start_char_index: 0, end_char_index: 10 } } })
          }
          sse(res, { type: 'content_block_delta', index: i, delta: { type: 'text_delta', text: part.text } })
          sse(res, { type: 'content_block_stop', index: i++ })
        }
        await words(FOLLOW, 4)
      } else if (/SLOW/.test(last)) {
        await words('This answer takes its time. '.repeat(50), 40)
      } else {
        await words('Here is a short answer about ' + (last.replace(/[^\w ]/g, '').split(' ').slice(-3).join(' ') || 'that') + '.' + FOLLOW, 6)
      }
      if (rec.aborted) return
      sse(res, { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 120 } }); sse(res, { type: 'message_stop' }); res.end()
    })
  }).listen(0, '127.0.0.1')
  return { server, posts, state, url: () => `http://127.0.0.1:${server.address().port}/v1/messages`, textOf }
}

const PARA = i => `<p>${['Makers learned to read the moods of the furnace: the way molten glass slumps and gathers, the way a rim holds a thread of colour that the middle never shows.', 'In Murano the families kept their recipes for centuries, passing the exact weight of soda and lime from parent to child like an heirloom.', 'A good gaffer listens as much as looks. The pitch of the furnace, the hiss of a pipe dipped in water, the faint crackle of cooling glass all say something.', 'Today most glass is made by machines that never tire, yet the studios are full again, as people come back to the slow, warm work of the hand.'][i % 4]}</p>`
const ARTICLE = `<!doctype html><html><head><title>The quiet art of glass</title><link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%23b4562f'/%3E%3Ctext x='16' y='23' font-family='Georgia' font-size='20' fill='white' text-anchor='middle'%3EF%3C/text%3E%3C/svg%3E"><style>
body{margin:0;font:18px/1.7 Georgia,'Iowan Old Style',serif;color:#22201c;background:#fbf8f2}
nav{display:flex;align-items:center;gap:22px;padding:18px 56px;font:600 13px/1 system-ui,sans-serif;letter-spacing:.04em;color:#6b645a;border-bottom:1px solid #ece5d8}
nav b{font:700 18px/1 Georgia,serif;letter-spacing:0;color:#22201c;margin-right:auto}
.hero{height:230px;margin:0 56px;border-radius:18px;background:radial-gradient(60% 90% at 20% 20%,#ffd9a8,transparent 60%),radial-gradient(60% 90% at 80% 70%,#a8d8ff,transparent 60%),linear-gradient(135deg,#f3c58f,#e7a7b9 50%,#9cc3ee);box-shadow:inset 0 0 0 1px rgba(0,0,0,.05)}
main{max-width:680px;margin:0 auto;padding:34px 40px 80px}
.kicker{font:700 12px/1 system-ui,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#b4683a}
h1{font:400 52px/1.04 Georgia,serif;letter-spacing:-.02em;margin:12px 0 14px}
.dek{font-size:21px;color:#5d564c;margin:0 0 22px}
.by{font:500 13px/1 system-ui,sans-serif;color:#8a8275;margin-bottom:28px}
</style></head><body><nav><b>Field Notes</b><span>CRAFT</span><span>DESIGN</span><span>SHOP</span></nav><div class="hero"></div><main><article>
<div class="kicker">Craft</div><h1>The quiet art of glass</h1><p class="dek">Sand, soda, lime and fire: how one of the oldest materials still surprises the people who shape it.</p><div class="by">By Ana Ferreira &middot; 8 min read</div>
<p>Price: $24.00 for the hardcover edition.</p>${Array.from({ length: 6 }, (_, i) => PARA(i)).join('')}<p id="key">Glass has always been a material of light, bending what lies behind it and catching the sun at its edges.</p>${Array.from({ length: 6 }, (_, i) => PARA(i + 2)).join('')}</article></main></body></html>`
const SECOND = `<!doctype html><title>Notes on a slower internet</title><body style="font:17px/1.6 Georgia,serif;padding:40px 60px;background:#f7fbff"><article><h1>Notes on a slower internet</h1><p>Glass is a good metaphor for screens, the author argues.</p>${PARA(1)}</article></body>`
// a video page in the shape YouTube's watch page has: the player response with a caption track
const VIDEO = port => `<!doctype html><title>How glass is made - Video</title><body style="font:16px system-ui;background:#111;color:#eee;padding:30px"><h1>How glass is made</h1><video width="480" height="270"></video>
<script>window.ytInitialPlayerResponse = { captions: { playerCaptionsTracklistRenderer: { captionTracks: [{ baseUrl: 'http://127.0.0.1:${port}/timedtext?v=1', languageCode: 'en', name: { simpleText: 'English' } }] } } }</script></body>`
const TIMEDTEXT = JSON.stringify({ events: [{ tStartMs: 0, segs: [{ utf8: 'Welcome to the furnace.' }] }, { tStartMs: 4000, segs: [{ utf8: ' Sand melts at about 1700 degrees' }, { utf8: ' unless soda is added.' }] }] })
function site() {
  const s = http.createServer((req, res) => {
    if (req.url.startsWith('/timedtext')) { res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }); res.end(TIMEDTEXT); return }
    res.writeHead(200, { 'content-type': 'text/html' })
    if (req.url.startsWith('/video')) return res.end(VIDEO(s.address().port))
    res.end({ '/second': SECOND }[req.url] || ARTICLE)
  }).listen(0, '127.0.0.1')
  return s
}
module.exports = { create, site, wait, textOf }
