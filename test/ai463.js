// 4.6.3: Lumen AI carries on when a web search pauses. Against a local mock of the Claude API: a turn that stops with
// stop_reason pause_turn is sent again with the assistant content so far (the server_tool_use with its input, the
// search results, the text and the thinking blocks with their signatures, unchanged and in order) and no extra user
// message, until the answer ends; the reply holds the text of every part; it gives up after 3 resumes; Stop still stops.
// Run: xvfb-run -a npx electron test/ai463.js --no-sandbox   (log: /tmp/lumen-ai463.log)
const fs = require('fs'), http = require('http'); const { app } = require('electron')
fs.rmSync('/tmp/lumen-ai463', { recursive: true, force: true }); app.setPath('userData', '/tmp/lumen-ai463')
const LOG = '/tmp/lumen-ai463.log'; fs.writeFileSync(LOG, '')
let fails = 0; const ok = (c, m) => { const l = (c ? 'PASS ' : 'FAIL ') + m; console.log(l); fs.appendFileSync(LOG, l + '\n'); if (!c) fails++ }
const wait = ms => new Promise(r => setTimeout(r, ms))
app.on('window-all-closed', () => {}); app.quit = () => {}
const posts = []; let pauses = 1
const sse = (res, ev) => res.write(`event: ${ev.type}\ndata: ${JSON.stringify(ev)}\n\n`)
const mock = http.createServer((req, res) => {
  if (req.method === 'GET') { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"data":[]}'); return }
  let b = ''; req.on('data', d => b += d); req.on('end', () => {
    const body = JSON.parse(b); posts.push(body)
    const n = body.messages.filter(m => m.role === 'assistant').length
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    sse(res, { type: 'message_start', message: { usage: { input_tokens: 10 } } })
    let i = 0
    sse(res, { type: 'content_block_start', index: i, content_block: { type: 'thinking', thinking: '', signature: '' } })
    sse(res, { type: 'content_block_delta', index: i, delta: { type: 'thinking_delta', thinking: 'part ' + n } })
    sse(res, { type: 'content_block_delta', index: i, delta: { type: 'signature_delta', signature: 'sig' + n } })
    sse(res, { type: 'content_block_stop', index: i++ })
    sse(res, { type: 'content_block_start', index: i, content_block: { type: 'text', text: '' } })
    sse(res, { type: 'content_block_delta', index: i, delta: { type: 'text_delta', text: `Part ${n + 1}. ` } })
    sse(res, { type: 'content_block_stop', index: i++ })
    if (n < pauses) {
      sse(res, { type: 'content_block_start', index: i, content_block: { type: 'server_tool_use', id: 'srv' + n, name: 'web_search', input: {} } })
      sse(res, { type: 'content_block_delta', index: i, delta: { type: 'input_json_delta', partial_json: `{"query":"lisbon weather ${n}"}` } })
      sse(res, { type: 'content_block_stop', index: i++ })
      sse(res, { type: 'content_block_start', index: i, content_block: { type: 'web_search_tool_result', tool_use_id: 'srv' + n, content: [{ type: 'web_search_result', url: 'https://weather.example/lisbon', title: 'Lisbon weather', encrypted_content: 'e' + n }] } })
      sse(res, { type: 'content_block_stop', index: i++ })
    }
    sse(res, { type: 'message_delta', delta: { stop_reason: n < pauses ? 'pause_turn' : 'end_turn' }, usage: { output_tokens: 5 } }); sse(res, { type: 'message_stop' }); res.end()
  })
}).listen(0, '127.0.0.1')
process.env.LUMEN_AI_API = 'http://127.0.0.1:9/v1/messages'
const L = require('../src/main.js'), AI = require('../src/ai.js')
app.whenReady().then(async () => {
  await wait(1000); process.env.LUMEN_AI_API = `http://127.0.0.1:${mock.address().port}/v1/messages`
  AI.setKey('sk-ant-test-key-0123456789'); L.D.settings.set({ aiModel: 'smart', aiWebSearch: true })
  const ask = async () => { const got = []; const r = await AI.stream({ system: 'Test', messages: [{ role: 'user', content: 'Will it rain in Lisbon?' }], search: true }, e => e.text && got.push(e.text)); return { r, got: got.join('') } }
  // one pause
  posts.length = 0; pauses = 1
  let { r, got } = await ask()
  ok(posts.length === 2, `a paused turn is sent again once (${posts.length} requests)`)
  const p2 = posts[1] || { messages: [] }, m = p2.messages
  ok(m.length === 2 && m[0].role === 'user' && m[1].role === 'assistant', `the resume is the question plus the assistant content so far, no extra user message (${m.map(x => x.role).join(', ')})`)
  const c = (m[1] && m[1].content) || []
  ok(c.map(x => x.type).join(',') === 'thinking,text,server_tool_use,web_search_tool_result', `the assistant content keeps every block in order (${c.map(x => x.type).join(',')})`)
  ok(c[0] && c[0].signature === 'sig0' && c[0].thinking === 'part 0', 'the thinking block goes back with its signature, unchanged')
  ok(c[2] && c[2].input && c[2].input.query === 'lisbon weather 0' && c[2].id === 'srv0', 'the paused search goes back with its id and its input')
  ok(c[3] && Array.isArray(c[3].content) && c[3].content[0].encrypted_content === 'e0', 'the search results go back as they came')
  ok(JSON.stringify(p2.tools) === JSON.stringify(posts[0].tools), 'the resume asks with the same web search tool')
  ok(r.stop === 'end_turn' && got === 'Part 1. Part 2. ' && r.text === got, `the reply holds the text of both parts (${JSON.stringify(r.text)})`)
  // gives up after 5 resumes (Wisp AI: up from 3, so a long search is not cut short)
  posts.length = 0; pauses = 10
  ;({ r } = await ask())
  ok(posts.length === 6 && r.stop === 'pause_turn', `it resumes at most 5 times (${posts.length} requests, stop ${r.stop})`)
  ok(posts[5].messages.filter(x => x.role === 'assistant').length === 5, 'each resume carries every paused part so far')
  // no pause: one request, as before
  posts.length = 0; pauses = 0
  ;({ r } = await ask())
  ok(posts.length === 1 && r.stop === 'end_turn', 'an answer that does not pause is one request')
  // Stop during a paused turn: no resume
  posts.length = 0; pauses = 5
  const ac = new AbortController(); let err = null
  const pr = AI.stream({ system: 'Test', messages: [{ role: 'user', content: 'x' }], search: true }, e => { if (e.searching) ac.abort() }, ac.signal).catch(e => { err = e })
  await pr
  ok(posts.length === 1 && (!err || err.name === 'AbortError'), `Stop stops: no resume after it (${posts.length} requests${err ? ', ' + err.name : ''})`)
  const l = fails ? 'FAILED ' + fails : 'ALL PASS'; console.log(l); fs.appendFileSync(LOG, l + '\n'); app.exit(fails ? 1 : 0)
})
