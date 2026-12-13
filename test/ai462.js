// 4.6.2: Lumen AI is a general assistant, not a page summarizer. Against a local mock of the Claude API:
//   - a general question (with a chess video open) is answered from knowledge and the web, and the request tells
//     Claude never to say the page lacks the answer; the request carries the web search tool when the setting is on
//     (dynamic filtering on Smart and Best, the basic one on Fast), falls back when the API rejects a version, and has
//     no tool when Settings, Lumen AI, Search the web is off
//   - the server's search blocks (server_tool_use, web_search_tool_result, web citations) render as a "Searched the
//     web" line and numbered sources with title and site
//   - a page question (Summarize) still sends the page; the x on the page chip leaves it out of the chat
//   - the header says Ask anything, and the question bubble is flat ink with no gradient and no heavy shadow
// Run: xvfb-run -a npx electron test/ai462.js --no-sandbox   (log: /tmp/lumen-ai462.log)
const fs = require('fs'), http = require('http'); const { app } = require('electron')
fs.rmSync('/tmp/lumen-ai462', { recursive: true, force: true }); app.setPath('userData', '/tmp/lumen-ai462')
const LOG = '/tmp/lumen-ai462.log'; fs.writeFileSync(LOG, '')
let fails = 0; const ok = (c, m) => { const l = (c ? 'PASS ' : 'FAIL ') + m; console.log(l); fs.appendFileSync(LOG, l + '\n'); if (!c) fails++ }
const wait = ms => new Promise(r => setTimeout(r, ms))
app.on('window-all-closed', () => {}); app.quit = () => {}
const posts = []; let reject20260318 = false
const textOf = c => typeof c === 'string' ? c : (c || []).filter(b => b.type === 'text').map(b => b.text).join('\n')
const sse = (res, ev) => res.write(`event: ${ev.type}\ndata: ${JSON.stringify(ev)}\n\n`)
const mock = http.createServer((req, res) => {
  if (req.method === 'GET') { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"data":[]}'); return }
  let b = ''; req.on('data', d => b += d); req.on('end', async () => {
    const body = JSON.parse(b); posts.push(body)
    const tool = (body.tools || []).find(t => t.name === 'web_search')
    if (tool && tool.type === 'web_search_20260318' && reject20260318) { res.writeHead(400, { 'content-type': 'application/json' }); res.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: "tools.0: 'web_search_20260318' is not supported on this model" } })); return }
    const last = textOf(body.messages[body.messages.length - 1].content)
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    sse(res, { type: 'message_start', message: { usage: { input_tokens: 10 } } })
    let i = 0
    if (tool && /shot power/i.test(last)) {
      sse(res, { type: 'content_block_start', index: i, content_block: { type: 'server_tool_use', id: 'srv1', name: 'web_search', input: {} } })
      sse(res, { type: 'content_block_delta', index: i, delta: { type: 'input_json_delta', partial_json: '{"query":"FC 27 highest shot power"}' } })
      sse(res, { type: 'content_block_stop', index: i++ }); await wait(500)
      sse(res, { type: 'content_block_start', index: i, content_block: { type: 'web_search_tool_result', tool_use_id: 'srv1', content: [{ type: 'web_search_result', url: 'https://ratings.example/fc27/shot-power', title: 'FC 27 shot power ratings', encrypted_content: 'x' }, { type: 'web_search_result', url: 'https://news.example/fc27', title: 'FC 27 player ratings revealed', encrypted_content: 'y' }] } })
      sse(res, { type: 'content_block_stop', index: i++ })
      sse(res, { type: 'content_block_start', index: i, content_block: { type: 'text', text: '' } })
      sse(res, { type: 'content_block_delta', index: i, delta: { type: 'text_delta', text: 'The top shot power in FC 27 belongs to a striker rated 97.' } })
      sse(res, { type: 'content_block_delta', index: i, delta: { type: 'citations_delta', citation: { type: 'web_search_result_location', url: 'https://ratings.example/fc27/shot-power', title: 'FC 27 shot power ratings', cited_text: 'Shot power 97', encrypted_index: 'z' } } })
      sse(res, { type: 'content_block_stop', index: i++ })
    } else {
      sse(res, { type: 'content_block_start', index: i, content_block: { type: 'text', text: '' } })
      sse(res, { type: 'content_block_delta', index: i, delta: { type: 'text_delta', text: 'Here is the short version of this video.' } })
      sse(res, { type: 'content_block_stop', index: i++ })
    }
    sse(res, { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 20 } }); sse(res, { type: 'message_stop' }); res.end()
  })
}).listen(0, '127.0.0.1')
const site = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end('<title>Gukesh vs Sindarov, Game 4 #chess</title><body><h1>Chess short</h1><p>' + 'A sharp middlegame with a queen sacrifice. '.repeat(30) + '</p></body>') }).listen(0, '127.0.0.1')
process.env.LUMEN_AI_API = 'http://127.0.0.1:9/v1/messages'
const L = require('../src/main.js'), AI = require('../src/ai.js')
app.whenReady().then(async () => {
  await wait(1000); process.env.LUMEN_AI_API = `http://127.0.0.1:${mock.address().port}/v1/messages`
  await wait(3000); const w = L.windows[0], ex = s => w.ui.webContents.executeJavaScript(s)
  await ex(`document.querySelector('#intro .skip') && document.querySelector('#intro .skip').click()`); await wait(2500)
  await ex(`document.querySelector('#intro .go') && document.querySelector('#intro .go').click()`); await wait(1000)
  w.win.setContentSize(1280, 820); AI.setKey('sk-ant-test-key-0123456789'); L.D.settings.set({ aiModel: 'fast' })
  w.createTab(`http://127.0.0.1:${site.address().port}/short`, { active: true }); await wait(2500)
  await ex(`openAI(); 1`); await wait(1500)
  await ex(`typeof agentMode !== 'undefined' && agentMode === 'do' && agentSwitchMode('ask'); 1`); await wait(500)
  const head = await ex(`({ t: document.getElementById('ai-title').textContent, p: document.getElementById('ai-q').placeholder, chip: !document.getElementById('ai-ctx').hidden, x: !!document.getElementById('ai-ctx-x') && !document.getElementById('ai-ctx-x').hidden })`)
  ok(head.t === 'Ask anything' && head.p === 'Ask anything' && head.chip && head.x, 'the header and the input say Ask anything, with the page as a chip that has an x: ' + JSON.stringify(head))
  const askQ = async q => { const n = posts.length; await ex(`(() => { const q = document.getElementById('ai-q'); q.value = ${JSON.stringify(q)}; document.getElementById('ai-form').requestSubmit(); return 1 })()`); for (let k = 0; k < 80 && posts.length === n; k++) await wait(100); await wait(1800); return posts.slice(n) }
  // ---- a general question, Fast: the basic web search tool
  let p = await askQ('which player in FC 27 has the most shot power?')
  let r = p[p.length - 1]
  ok(!!r && (r.tools || []).some(t => t.type === 'web_search_20250305' && t.name === 'web_search'), 'Fast: the request carries the web search tool (basic version on Haiku): ' + JSON.stringify(r && r.tools))
  ok(!!r && /general AI assistant/.test(r.system) && /never say that the page does not contain the answer/.test(r.system), 'the system prompt makes Lumen AI a general assistant that never says the page lacks the answer')
  const ans = await ex(`(() => { const m = [...document.querySelectorAll('#aipanel .ai-msg.bot')].pop(); return { text: m.querySelector('.a4-md').innerText, s: (m.querySelector('.a4-searching') || {}).textContent || '', src: [...m.querySelectorAll('.a4-srcq.web')].map(b => b.innerText.replace(/\\s+/g, ' ')), cite: m.querySelectorAll('.a4-cite').length } })()`)
  ok(/top shot power/.test(ans.text) && !/page/i.test(ans.text), 'a general question is answered without mentioning the page: ' + JSON.stringify(ans.text.slice(0, 90)))
  ok(/Searched the web for "FC 27 highest shot power"/.test(ans.s), 'a quiet line says it searched the web, and for what: ' + JSON.stringify(ans.s))
  ok(ans.src.length >= 1 && /FC 27 shot power ratings/.test(ans.src[0]) && /ratings\.example/.test(ans.src[0]) && ans.cite >= 1, 'the web citation renders as a numbered source with its title and site: ' + JSON.stringify(ans.src))
  // ---- Smart: the dynamic-filtering version, and the fallback when the API rejects it
  await ex(`lumenUI.do('setSetting', 'aiModel', 'smart')`); L.D.settings.set({ aiModel: 'smart' }); await wait(300)
  p = await askQ('and in FC 26, who had the most shot power?')
  // Wisp AI: Smart and Best carry the newest server tools, web search and web fetch (dynamic filtering)
  ok(p.some(x => (x.tools || []).some(t => t.type === 'web_search_20260318') && (x.tools || []).some(t => t.type === 'web_fetch_20260318')), 'Smart: the request carries web_search_20260318 and web_fetch_20260318')
  reject20260318 = true
  p = await askQ('which goalkeeper has the most shot power?')
  ok(p.length === 2 && p[0].tools[0].type === 'web_search_20260318' && p[1].tools[0].type === 'web_search_20260209', 'a rejected web_search_20260318 is retried once with the previous version: ' + p.map(x => x.tools && x.tools[0].type).join(' then '))
  reject20260318 = false; L.D.settings.set({ aiModel: 'fast' })
  // ---- the setting off: no tool
  L.D.settings.set({ aiWebSearch: false })
  p = await askQ('who won the last world cup?')
  ok(p.length >= 1 && !p[p.length - 1].tools, 'with Search the web off, the request has no tools')
  L.D.settings.set({ aiWebSearch: true })
  // ---- a page question still uses the page
  await ex(`document.getElementById('ai-clear').click(); 1`); await wait(500)
  const n0 = posts.length; await ex(`document.querySelector('#aipanel [data-ai="summarize"]').click(); 1`)
  for (let k = 0; k < 80 && posts.length === n0; k++) await wait(100); await wait(1200)
  const sum = posts[posts.length - 1], doc = Array.isArray(sum.messages[0].content) && sum.messages[0].content.find(b => b.type === 'document')
  ok(!!doc && /queen sacrifice/.test(doc.source.data), 'Summarize still sends the page as a citable document')
  // ---- the x on the page chip leaves the page out
  await ex(`document.getElementById('ai-ctx-x').click(); 1`); await wait(300)
  ok(await ex(`document.getElementById('ai-ctx').hidden`), 'the x hides the page chip')
  p = await askQ('tell me a fun fact about octopuses')
  const lastDoc = (Array.isArray(p[p.length - 1].messages[0].content) ? p[p.length - 1].messages[0].content : []).some(b => b.type === 'document')
  ok(p.length >= 1 && !lastDoc, 'after the x, questions no longer send the page')
  // ---- the question bubble: flat ink
  const ub = await ex(`(() => { const u = [...document.querySelectorAll('#aipanel .ai-msg.user')].pop(), cs = getComputedStyle(u), b = getComputedStyle(u, '::before'), a = getComputedStyle(u, '::after'); return { bg: cs.backgroundImage, sh: cs.boxShadow, pb: b.content === 'none' || b.display === 'none' ? 'none' : b.backgroundImage, pa: a.content === 'none' || a.display === 'none' ? 'none' : a.backgroundImage } })()`)
  const blur = Math.max(0, ...(ub.sh.match(/(-?\d+(\.\d+)?)px/g) || []).map(v => parseFloat(v)))
  ok(ub.bg === 'none' && ub.pb === 'none' && ub.pa === 'none' && blur <= 2, 'the question bubble is flat ink: no gradient or sheen, at most a hairline shadow: ' + JSON.stringify(ub))
  const l = fails ? 'FAILED ' + fails : 'ALL PASS'; console.log(l); fs.appendFileSync(LOG, l + '\n'); app.exit(fails ? 1 : 0)
})
