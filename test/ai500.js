// Wisp AI (ai500): smarter answers and the new sheet, against a local stand-in for the Claude API that speaks
// Anthropic's SSE (test/ai500-mock.js: thinking, text, page and web citations, web search, tool_use for agent turns).
//   - the context chips (This page, All tabs, History, Selection) build the right request; a video's transcript goes
//     with the page; Auto picks Fast for quick jobs and Smart for chat; Smart and Best think and carry web search and
//     web fetch
//   - citations render as numbered pills and source cards that open the source; Open all opens every web source
//   - Thinking shows while Claude reasons, then "Thought for", which opens to the summary
//   - follow-up questions arrive as buttons (never as text), and asking one works
//   - multi-turn, saved chats (listed, restored, followed up), nothing saved from a private window
//   - Stop, Regenerate and Edit the last question
//   - answers are never cut short: max_tokens continues, pause_turn resumes, a dropped connection carries on, a busy
//     service is tried again, events split across chunks parse, a one-minute stream arrives whole, switching tabs or
//     spaces mid-answer keeps it going, and a live interface refresh waits while an answer streams
//   - no errors in the chrome
// Run: xvfb-run -a npx electron test/ai500.js --no-sandbox   (log: /tmp/lumen-ai500.log)
const fs = require('fs')
const { app } = require('electron')
fs.rmSync('/tmp/lumen-ai500', { recursive: true, force: true }); app.setPath('userData', '/tmp/lumen-ai500')
const LOGF = '/tmp/lumen-ai500.log'; fs.writeFileSync(LOGF, '')
let fails = 0, passes = 0
const LOG = m => { console.log(m); fs.appendFileSync(LOGF, m + '\n') }
const ok = (c, m) => { LOG((c ? 'PASS ' : 'FAIL ') + m); if (c) passes++; else fails++ }
const errs = []; process.on('uncaughtException', e => errs.push(String(e && e.stack || e)))
const { create, site, wait, textOf } = require('./ai500-mock')
const M = create(), S = site()
process.env.LUMEN_AI_API = 'http://127.0.0.1:9/v1/messages'
const L = require('../src/main.js'), AI = require('../src/ai.js'), AIHost = require('../src/ai-host.js')
app.quit = () => {}; app.on('window-all-closed', () => {})
async function until(fn, ms = 8000, step = 60) { const t = Date.now(); while (Date.now() - t < ms) { const v = await fn(); if (v) return v; await wait(step) } return null }
function finish() {
  LOG(errs.length ? 'ERRORS\n' + errs.join('\n') : 'NO ERRORS')
  LOG(`ai500: ${passes} passed, ${fails} failed`)
  setTimeout(() => app.exit(fails || errs.length ? 1 : 0), 300)
}
app.whenReady().then(() => main().catch(e => { ok(false, 'test crashed: ' + (e && e.stack || e)); finish() }))

async function main() {
  await wait(3500)
  process.env.LUMEN_AI_API = M.url()
  const w = L.windows[0], ex = s => w.ui.webContents.executeJavaScript(s)
  const uiErrs = []
  w.ui.webContents.on('console-message', e => { if (e.level === 'error' || e.level === 3) uiErrs.push(e.message) })
  w.win.setContentSize(1440, 900); await wait(400)
  AI.setKey('sk-ant-test-key-0123456789')
  const base = `http://127.0.0.1:${S.address().port}`
  const open = async (path, active = true) => { const t = w.createTab(base + path, { active }); await until(() => t.view && !t.view.webContents.isLoading() && t.view.webContents.getURL().includes(path), 8000); await wait(300); return t }
  const busy = () => ex(`document.getElementById('aipanel').classList.contains('busy')`)
  const settle = async (n, ms = 15000) => { await until(() => M.posts.length > n, 5000); await wait(200); await until(async () => !(await busy()), ms); await wait(450) }
  const lastBot = sel => ex(`(() => { const m = [...document.querySelectorAll('#aipanel .ai-msg.bot')].pop(); return m ? ${sel} : null })()`)
  const ask = async q => { const n = M.posts.length; await ex(`(() => { const q = document.getElementById('ai-q'); q.value = ${JSON.stringify(q)}; document.getElementById('ai-form').requestSubmit(); return 1 })()`); await settle(n); return M.posts.slice(n) }
  const docsOf = p => (Array.isArray(p.body.messages[0].content) ? p.body.messages[0].content : []).filter(b => b.type === 'document')
  const art = await open('/article')
  await open('/second', false)
  w.activate(art.id); await wait(500)

  // ================================================================ no film over the page, no full-window flash on close
  const kids = () => w.win.contentView.children
  const uiAbove = () => kids().indexOf(w.ui) > kids().indexOf(art.view)
  // the mean brightness of a strip of the page's own background (left edge, under the header), from the page view
  const strip = async () => { const img = await art.view.webContents.capturePage({ x: 0, y: 200, width: 24, height: 300 }); const b = img.toBitmap(); let s = 0; for (let k = 0; k < b.length; k += 4) s += b[k] + b[k + 1] + b[k + 2]; return s / (b.length / 4) / 3 }
  const base0 = await strip()
  await ex(`openAI(); 1`); await wait(1400)
  const open0 = await strip()
  const dimCss = await art.view.webContents.executeJavaScript(`getComputedStyle(document.documentElement, '::after').backgroundColor`)
  ok(Math.abs(open0 - base0) < 2 && !/rgba\(13, 12, 10|rgba\(0, 0, 0, 0\.18/.test(dimCss), `the page is not dimmed while the panel is open (brightness ${base0.toFixed(1)} -> ${open0.toFixed(1)})`)
  const frames = []
  await ex(`closeAI(); 1`)
  for (const t0 = Date.now(); Date.now() - t0 < 900;) { frames.push({ lum: await strip(), above: uiAbove(), overlay: !!w.overlay }); await wait(16) }
  const darkest = Math.min(...frames.map(f => f.lum))
  ok(frames.length > 10 && !frames.some(f => f.above || f.overlay) && base0 - darkest < 2, `closing never puts a layer over the page or darkens it (${frames.length} frames, darkest ${darkest.toFixed(1)} vs ${base0.toFixed(1)})`)
  await wait(500)
  ok(Math.abs(art.view.getBounds().width - (w.win.getContentSize()[0] - art.view.getBounds().x * 2)) < 30, 'and the page is back to its full width: ' + art.view.getBounds().width)

  // Cmd K: an answer, then closing it leaves no layer over the page and no dimming
  await ex(`openCmd('newtab'); cmdInput.value = 'what is glass made of?'; cmdInput.dispatchEvent(new Event('input')); 1`); await wait(500)
  await ex(`cmdInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); 1`)
  await until(() => ex(`!!document.querySelector('#cmd-ai .a4-md') && !document.querySelector('#cmd-ai .a4-caret') && document.querySelector('#cmd-ai .a4-md').innerText.length > 10`), 10000); await wait(400)
  ok(await ex(`!!document.querySelector('#cmd-ai .a5-kmark img') && getComputedStyle(document.querySelector('#cmd-ai .a4-md')).color !== 'rgba(0, 0, 0, 0)'`), 'Cmd K answers wear the Wisp AI look (the app icon, readable type)')
  await ex(`closeCmd(); 1`); await wait(900)
  ok(!uiAbove() && !w.overlay && Math.abs((await strip()) - base0) < 2, 'closing Cmd K leaves no layer over the page and no dimming')

  // the right-click Wisp AI submenu: its icon and its arrow show
  L.__nova.popupMenu(w, [{ label: 'Copy' }, { type: 'separator' }, { label: 'Wisp AI', submenu: [{ label: 'Explain' }, { label: 'Ask About This...' }] }]); await wait(900)
  const mv = kids().find(v => v !== w.ui && /menu\.html/.test(v.webContents.getURL()))
  const mi = mv ? await mv.webContents.executeJavaScript(`(() => { const r = [...document.querySelectorAll('.row')].find(x => /Wisp AI/.test(x.textContent)); const c = r && r.querySelector('.chev'); return r ? { chev: c ? c.getBoundingClientRect().width : 0, icon: !!r.querySelector('.ic svg') } : null })()`) : null
  ok(mi && mi.chev > 4 && mi.icon, 'the right-click Wisp AI item shows its icon and its submenu arrow: ' + JSON.stringify(mi))
  L.__nova.closeMenu(w); await wait(400)

  // ================================================================ the sheet
  await ex(`openAI(); 1`); await wait(1200)
  const head = await ex(`({ brand: (document.querySelector('#aipanel .a5-brand') || {}).textContent, mark: (document.getElementById('ai-mark') || {}).getAttribute && document.getElementById('ai-mark').getAttribute('src'), reading: !document.getElementById('ai-reading').hidden && document.getElementById('ai-rd-t').textContent, tier: document.getElementById('ai-tier').textContent, sugs: document.querySelectorAll('#aipanel .a4-welcome .a4-sug').length, chips: [...document.querySelectorAll('#aipanel .a5-chip:not([hidden])')].map(c => c.dataset.chip + (c.classList.contains('on') ? '+' : '')), w: document.getElementById('aipanel').getBoundingClientRect().width })`)
  ok(head.brand === 'Wisp AI' && /pages\/icons\/violet-(light|dark)\.png$/.test(head.mark || ''), 'the hero says Wisp AI with the app icon: ' + head.mark)
  ok(/quiet art of glass/.test(head.reading || ''), 'the hero says what it is reading: ' + head.reading)
  ok(head.tier === 'Auto', 'the model is Auto by default: ' + head.tier)
  ok(head.sugs === 4, 'the empty state offers 4 suggestion cards')
  ok(head.chips.includes('page+') && head.chips.includes('tabs') && head.chips.includes('history') && !head.chips.includes('tabs+'), 'the composer has the context chips, This page on: ' + head.chips.join(' '))
  ok(head.w >= 400, 'the sheet is wide enough to read: ' + Math.round(head.w))
  const noDup = await ex(`!document.querySelector('#aipanel .ai-actions [data-ai="summarize"]') && !document.querySelector('#aipanel .a4-chips')`)
  ok(noDup, 'quick actions live only in the suggestion cards (no second row of chips)')

  // ================================================================ Auto: Fast for quick jobs, Smart for chat
  let p = await ask('RICH: what is glass made of?')
  let r = p[p.length - 1].body
  ok(r.model === 'claude-sonnet-5-5' && r.thinking && r.thinking.type === 'adaptive' && r.thinking.display === 'summarized', 'Auto: a chat question goes to Smart, with adaptive thinking and its summary: ' + r.model)
  ok((r.tools || []).some(t => t.type === 'web_search_20260318') && (r.tools || []).some(t => t.type === 'web_fetch_20260318'), 'Smart carries web search and web fetch (newest versions)')
  ok(r.max_tokens >= 32000, 'room for a long answer: max_tokens ' + r.max_tokens)
  ok(/honest about uncertainty/i.test(r.system) && /<followups>/.test(r.system) && /According to/.test(r.system), 'the system prompt asks for honesty, says when the web was used, and for follow-ups')
  ok(docsOf(p[p.length - 1]).length === 1 && /quiet art of glass/.test(docsOf(p[p.length - 1])[0].title), 'This page goes as a citable document')
  // ---- citations and sources
  const ans = await lastBot(`({ cites: m.querySelectorAll('.a4-md .a4-cite').length, web: [...m.querySelectorAll('.a4-srcq.web')].map(b => b.dataset.url), cards: m.querySelectorAll('.a5-src-list .a4-srcq').length, openall: !!m.querySelector('[data-act=openall]'), text: m.querySelector('.a4-md').innerText, code: !!m.querySelector('.a4-code pre code .tk-k'), wrap: getComputedStyle(m.querySelector('.a4-code pre')).whiteSpace, fu: [...m.querySelectorAll('.a5-fq')].map(b => b.dataset.fu), think: (m.querySelector('.a5-think b') || {}).textContent, meta: (m.querySelector('.a5-meta') || {}).textContent, searched: (m.querySelector('.a4-searching') || {}).textContent })`)
  ok(ans.cites >= 3, 'citations render as numbered pills in the text: ' + ans.cites)
  ok(ans.web.includes('https://glass.example/what-is-glass') && ans.web.includes('https://museum.example/borosilicate') && ans.cards >= 3, 'sources render as cards with their links: ' + ans.web.join(' '))
  ok(ans.openall, 'more than one web source offers Open all')
  ok(ans.code && ans.wrap === 'pre-wrap', 'the code block is coloured and wraps its lines')
  ok(!/followups|How is glass recycled/.test(ans.text), 'the follow-ups never show as text in the answer')
  ok(ans.fu.length === 3 && ans.fu[0] === 'How is glass recycled?', 'three follow-up questions under the answer: ' + JSON.stringify(ans.fu))
  ok(/^Thought for \d+s$/.test(ans.think || ''), 'the thinking line settles as "Thought for": ' + ans.think)
  ok(/Smart/.test(ans.meta || '') && /this page/.test(ans.meta) && /the web/.test(ans.meta), 'the answer says which model answered and what it read: ' + ans.meta)
  ok(/Searched the web for "what is glass made of"/.test(ans.searched || ''), 'it says it searched the web, and for what')
  // inline pill right after the text: never alone on a line
  const pillInline = await lastBot(`(() => { const c = [...m.querySelectorAll('.a4-md .a4-cite')].pop(); const prev = c.previousSibling; return !!prev && prev.nodeType === 3 && /\\S$/.test(prev.data) })()`)
  ok(pillInline, 'a citation pill follows the words it backs (no space before it)')
  // click a web source card: a new tab with the source
  const nTabs = w.tabs.size
  await ex(`[...document.querySelectorAll('#aipanel .a4-srcq.web')][0].click(); 1`); await wait(700)
  ok(w.tabs.size === nTabs + 1 && [...w.tabs.values()].some(t => /glass\.example\/what-is-glass/.test(decodeURIComponent(t.url))), 'a source card opens the source in a new tab')
  w.activate(art.id); await wait(600)
  await ex(`[...document.querySelectorAll('#aipanel [data-act=openall]')].pop().click(); 1`); await wait(700)
  ok([...w.tabs.values()].filter(t => /museum\.example|glass\.example/.test(t.url)).length >= 3 && w.activeId === art.id, 'Open all opens every web source behind the current tab')
  for (const t of [...w.tabs.values()]) if (/\.example\//.test(t.url)) w.closeTab(t.id)
  w.activate(art.id); await wait(700)
  // thinking open
  await ex(`[...document.querySelectorAll('#aipanel .a5-think-h')].pop().click(); 1`); await wait(300)
  ok(await lastBot(`m.querySelector('.a5-think').classList.contains('open') && /Working out what is being asked/.test(m.querySelector('.a5-think-b').textContent)`), 'Thought for opens to the summary of the reasoning')

  // ---- the thinking state, live
  const n0 = M.posts.length
  await ex(`(() => { const q = document.getElementById('ai-q'); q.value = 'THINK about the kinds of glass'; document.getElementById('ai-form').requestSubmit(); return 1 })()`)
  const live = await until(() => lastBot(`(() => { const t = m.querySelector('.a5-think.live'); return t ? t.querySelector('b').textContent + '|' + t.querySelector('.a5-think-p').textContent : '' })()`), 6000, 100)
  ok(/^Thinking\|/.test(live || '') && /glass/.test(live), 'while Claude thinks, a live Thinking line shows the latest of its reasoning: ' + live)
  const anims = await ex(`document.getAnimations().filter(a => a.playState === 'running' && a.effect && a.effect.getTiming().iterations === Infinity && a.effect.target && a.effect.target.closest && a.effect.target.closest('#aipanel')).length`)
  ok(anims > 0, 'the thinking sweep and the icon glow move while it answers (' + anims + ')')
  await settle(n0, 20000)
  const after = await ex(`document.getAnimations().filter(a => a.playState === 'running' && a.effect && a.effect.getTiming().iterations === Infinity && a.effect.target && a.effect.target.closest && a.effect.target.closest('#aipanel')).length`)
  ok(after === 0, 'and nothing loops once the answer is done (' + after + ')')

  // ---- multi-turn: the follow-up carries the conversation, the page block is reused byte for byte
  const nF = M.posts.length
  await ex(`document.querySelectorAll('#aipanel .a5-fq')[0].click(); 1`)
  await settle(nF)
  r = M.posts[M.posts.length - 1].body
  ok(textOf(r.messages.at(-1).content) === 'Why is borosilicate glass heat resistant?' || textOf(r.messages.at(-1).content) === 'How is glass recycled?', 'clicking a follow-up asks it: ' + textOf(r.messages.at(-1).content))
  ok(r.messages.length === 5 && r.messages[1].role === 'assistant' && !/followups|[]/.test(JSON.stringify(r.messages)), 'the follow-up carries the conversation, clean (' + r.messages.length + ' messages)')
  ok(JSON.stringify(docsOf(M.posts[M.posts.length - 1])[0]) === JSON.stringify(docsOf(p[p.length - 1])[0]), 'the page block is the same bytes (cache hit)')

  // ================================================================ context chips
  await ex(`document.getElementById('ai-clear').click(); 1`); await wait(400)
  await ex(`document.querySelector('#aipanel .a5-chip[data-chip="tabs"]').click(); 1`); await wait(300)
  ok(await ex(`document.querySelector('#aipanel .a5-chip[data-chip="tabs"]').classList.contains('on') && /\\+/.test(document.getElementById('ai-rd-t').textContent)`), 'All tabs turns on beside This page')
  p = await ask('compare these')
  let d = docsOf(p[p.length - 1])
  ok(d.length === 2 && d.some(x => /quiet art/.test(x.title)) && d.some(x => /slower internet/.test(x.title)), 'This page + All tabs: the page and the other tab, once each (' + d.map(x => x.title).join(' | ') + ')')
  ok(d.filter(x => x.cache_control).length === 1 && d[d.length - 1].cache_control, 'one cache mark, on the last document')
  await ex(`document.getElementById('ai-ctx-x').click(); 1`); await wait(300)
  ok(await ex(`document.getElementById('ai-ctx').hidden && !document.getElementById('ai-ctx-add').hidden`), 'the x on This page leaves it out, and offers to add it back')
  p = await ask('and now?')
  d = docsOf(p[p.length - 1])
  ok(d.length === 2 && !d.some(x => x.title === 'The quiet art of glass' && false) && d.every(x => x.title !== '') , 'without This page, All tabs still reads every tab in the space (' + d.length + ')')
  await ex(`document.querySelector('#aipanel .a5-chip[data-chip="tabs"]').click(); document.querySelector('#aipanel .a5-chip[data-chip="history"]').click(); 1`); await wait(300)
  L.D.historyMap.set('https://solar.example/panels', { url: 'https://solar.example/panels', title: 'How rooftop solar panels pay back', t: Date.now() - 3600e3, visits: 2 })
  p = await ask('what did I read about solar panels?')
  d = docsOf(p[p.length - 1])
  ok(d.length === 1 && d[0].title === 'Your browsing history' && /solar\.example/.test(d[0].source.data), 'History alone: one document of matching history')
  await ex(`document.querySelector('#aipanel .a5-chip[data-chip="history"]').click(); document.getElementById('ai-ctx-add').click(); 1`); await wait(300)
  ok(await ex(`!document.getElementById('ai-ctx').hidden`), 'This page can be added back')
  // selection chip
  await art.view.webContents.executeJavaScript(`(() => { const p = document.getElementById('key'); const r = document.createRange(); r.selectNodeContents(p); getSelection().removeAllRanges(); getSelection().addRange(r); return 1 })()`)
  await ex(`closeAI(); 1`); await wait(500); await ex(`openAI(); 1`); await wait(1200)
  ok(await ex(`!document.getElementById('ai-selchip').hidden && !document.getElementById('ai-selchip').classList.contains('on')`), 'a selection on the page is offered as a Selection chip (not sent until chosen)')
  await ex(`document.getElementById('ai-selchip').click(); 1`); await wait(200)
  p = await ask('what does this mean?')
  ok(/<passage>\nGlass has always been a material of light/.test(textOf(p[p.length - 1].body.messages.at(-1).content)), 'the Selection chip sends the passage with the question')
  await art.view.webContents.executeJavaScript(`getSelection().removeAllRanges(); 1`)

  // ---- a video: its transcript goes with the page
  const vid = await open('/video')
  await ex(`refreshAI().then(() => showConv(true)); 1`); await wait(600)
  ok(await ex(`/video/i.test(document.querySelector('#aipanel .a4-welcome .a4-w-eye').textContent) && /Summarize this video/.test(document.querySelector('#aipanel .a4-welcome').textContent)`), 'on a video page the suggestions are about the video')
  const nv = M.posts.length
  await ex(`document.querySelector('#aipanel .a4-sug[data-ai="summarize"]').click(); 1`)
  await settle(nv)
  d = docsOf(M.posts[M.posts.length - 1])
  r = M.posts[M.posts.length - 1].body
  ok(d.some(x => /^Transcript: How glass is made/.test(x.title) && /Sand melts at about 1700 degrees unless soda is added/.test(x.source.data)), 'the video\'s transcript goes with the page: ' + d.map(x => x.title).join(' | '))
  ok(r.model === 'claude-haiku-5-5' && r.thinking && r.thinking.type === 'disabled', 'Auto: Summarize is a quick job, on Fast')
  ok(await lastBot(`/the transcript/.test(m.querySelector('.a5-meta').textContent)`), 'the answer says it read the transcript')
  w.closeTab(vid.id); w.activate(art.id); await wait(700)
  // Auto: define and translate are quick, Best is Best everywhere
  ok(AI.tierFor('define') === 'fast' && AI.tierFor('translate') === 'fast' && AI.tierFor('chat') === 'smart' && AI.tierFor('tabs') === 'smart', 'Auto: Define and Translate on Fast, chat and tabs on Smart')
  L.D.settings.set({ aiModel: 'best' }); ok(AI.tierFor('define') === 'best' && AI.model('chat') === 'claude-opus-5-5', 'a chosen model is used for everything'); L.D.settings.set({ aiModel: 'auto' })
  // the model picker
  await ex(`document.getElementById('ai-model').click(); 1`); await wait(300)
  ok(await ex(`document.querySelectorAll('#ai-models .a5-mi').length === 4 && document.querySelector('#ai-models .a5-mi.on').dataset.tier === 'auto'`), 'the model picker lists Auto, Fast, Smart and Best')
  await ex(`document.querySelector('#ai-models [data-tier="best"]').click(); 1`); await wait(400)
  ok(L.D.settings.get('aiModel') === 'best' && await ex(`document.getElementById('ai-model-t').textContent === 'Best'`), 'picking Best sets it')
  L.D.settings.set({ aiModel: 'auto' }); await ex(`lumenUI.do('setSetting', 'aiModel', 'auto'); refreshAI(); 1`); await wait(300)

  // ================================================================ stop, regenerate, edit
  await ex(`document.getElementById('ai-clear').click(); 1`); await wait(300)
  const ns = M.posts.length
  await ex(`(() => { const q = document.getElementById('ai-q'); q.value = 'SLOW please'; document.getElementById('ai-form').requestSubmit(); return 1 })()`)
  await until(() => lastBot(`m.querySelector('.a4-md').innerText.length > 40`), 8000)
  ok(await ex(`getComputedStyle(document.querySelector('#ai-send .a5-stop')).opacity > .5`), 'while it answers, send turns into stop')
  await ex(`document.getElementById('ai-send').click(); 1`); await wait(800)
  ok(M.posts[ns] && M.posts[ns].aborted && await ex(`!!document.querySelector('#aipanel .a4-stopped')`), 'Stop stops the answer and marks it Stopped')
  await ex(`[...document.querySelectorAll('#aipanel [data-act=regen]')].pop().click(); 1`)
  await until(() => M.posts.length > ns + 1, 4000); await wait(500)
  ok(textOf(M.posts[ns + 1].body.messages.at(-1).content) === 'SLOW please', 'Regenerate asks the same question again')
  await ex(`document.getElementById('ai-send').click(); 1`); await wait(800)
  // edit the last question
  ok(await ex(`document.querySelector('#aipanel .ai-msg.user').classList.contains('editable')`), 'the last question can be edited')
  await ex(`document.querySelector('#aipanel .ai-msg.user .a5-edit').click(); 1`); await wait(200)
  ok(await ex(`document.getElementById('ai-q').value === 'SLOW please' && !document.getElementById('ai-editing').hidden`), 'Edit puts the question back in the box')
  p = await ask('what is soda-lime glass?')
  ok(textOf(p[p.length - 1].body.messages.at(-1).content) === 'what is soda-lime glass?' && p[p.length - 1].body.messages.length === 1, 'the edited question replaces the old one (no old turns sent)')
  ok(await ex(`document.querySelectorAll('#aipanel .ai-msg.user').length === 1 && /soda-lime/.test(document.querySelector('#aipanel .ai-msg.user').innerText)`), 'and replaces it on screen')

  // ================================================================ saved chats
  AIHost.flushThreads()
  const saved = AIHost.__threads()
  ok(saved.length >= 3 && saved.some(t => /what is glass made of/.test(t.title)), 'chats are saved on this device (' + saved.length + ')')
  ok(fs.existsSync('/tmp/lumen-ai500/ai-threads.json') && !/sk-ant/.test(fs.readFileSync('/tmp/lumen-ai500/ai-threads.json', 'utf8')), 'in userData/ai-threads.json, with no key in it')
  await ex(`document.getElementById('ai-threads-btn').click(); 1`); await wait(900)
  ok(await ex(`document.querySelectorAll('#ai-threads .a5-th').length`) >= 3, 'Saved chats lists them')
  await ex(`(() => { const i = document.getElementById('ai-th-q'); i.value = 'glass made'; i.dispatchEvent(new Event('input', { bubbles: true })); return 1 })()`); await wait(500)
  ok(await ex(`document.querySelectorAll('#ai-threads .a5-th').length === 1`), 'and finds one by its words')
  const t2 = await open('/second')
  await wait(300)
  await ex(`document.getElementById('ai-threads-btn').click(); 1`); await wait(700)
  await ex(`(() => { const i = document.getElementById('ai-th-q'); i.value = 'glass made'; i.dispatchEvent(new Event('input', { bubbles: true })); return 1 })()`); await wait(500)
  await ex(`document.querySelector('#ai-threads .a5-th').click(); 1`); await wait(800)
  ok(await ex(`/what is glass made of/.test(document.getElementById('ai-log').innerText) && /Glass, in short/.test(document.getElementById('ai-log').innerText) && document.querySelectorAll('#aipanel .a4-srcq').length >= 3`), 'a saved chat comes back with its answers and sources')
  p = await ask('tell me more')
  r = p[p.length - 1].body
  ok(r.messages.length >= 3 && /what is glass made of/.test(textOf(r.messages[0].content)) && docsOf(p[p.length - 1]).length === 0, 'following up a saved chat carries its conversation (and does not attach this page)')
  w.closeTab(t2.id); w.activate(art.id); await wait(600)

  // ---- private windows keep nothing
  const before = AIHost.__threads().length
  const pw = L.createWindow({ incognito: true, urls: [base + '/article'] })
  await wait(3500)
  const pex = s => pw.ui.webContents.executeJavaScript(s)
  await pex(`openAI(); 1`); await wait(1200)
  ok(await pex(`document.getElementById('aipanel').classList.contains('priv') && document.querySelector('#aipanel .a5-chip[data-chip="history"]').hidden`), 'a private window: no History chip')
  const np = M.posts.length
  await pex(`(() => { const q = document.getElementById('ai-q'); q.value = 'private question'; document.getElementById('ai-form').requestSubmit(); return 1 })()`)
  await until(() => M.posts.length > np, 5000); await wait(1500)
  ok(await AIHost.ui(pw, 'aiThreadSave', [{ id: 'x', title: 'x', msgs: [{ role: 'user', text: 'x' }, { role: 'bot', raw: 'y' }] }]) === false, 'the main process refuses to save a chat from a private window')
  AIHost.flushThreads()
  ok(AIHost.__threads().length === before && !AIHost.__threads().some(t => /private question/.test(t.title)) && !fs.readFileSync('/tmp/lumen-ai500/ai-threads.json', 'utf8').includes('private question'), 'nothing from the private window is saved')
  ok((await AIHost.ui(pw, 'aiThreads', [''])).length === 0, 'and a private window lists no saved chats')
  pw.win.close(); await wait(800)

  // ================================================================ never cut short
  w.activate(art.id); await wait(400)
  await ex(`document.getElementById('ai-clear').click(); 1`); await wait(300)
  const st = async (q, ms = 15000) => { const n = M.posts.length; await ex(`(() => { const q = document.getElementById('ai-q'); q.value = ${JSON.stringify(q)}; document.getElementById('ai-form').requestSubmit(); return 1 })()`); await settle(n, ms); return { p: M.posts.slice(n), text: await lastBot(`m.querySelector('.a4-md').innerText`), err: await lastBot(`!!m.querySelector('.a4-err')`) } }
  let x = await st('MAXTOK long answer please')
  ok(x.p.length === 2 && /first half of a long answer, and the second half, all of it\./.test(x.text), 'max_tokens: it carries on and the answer arrives whole: ' + JSON.stringify(x.text))
  const cont = x.p[1] && x.p[1].body.messages
  ok(cont && cont.at(-2).role === 'assistant' && /first half/.test(textOf(cont.at(-2).content)) && cont.at(-1).role === 'user' && /^Continue exactly where you stopped/.test(textOf(cont.at(-1).content)), 'the continuation sends what was written and asks to go on (no prefill)')
  x = await st('PAUSE search for it')
  ok(x.p.length === 2 && /Resumed after the pause and finished\./.test(x.text) && x.p[1].body.messages.at(-1).role === 'assistant', 'pause_turn: the paused search turn is resumed')
  x = await st('CHUNKY answer')
  ok(x.p.length === 1 && /Split across many chunks and still whole\./.test(x.text), 'events split across chunks with CRLF line ends parse whole: ' + JSON.stringify(x.text))
  x = await st('DROP the line')
  ok(!x.err && x.p.length === 2 && /Before the drop, after the drop\./.test(x.text), 'a connection that drops part-way carries on from where it stopped: ' + JSON.stringify(x.text))
  x = await st('OVERLOAD now')
  ok(!x.err && x.p.length === 2 && /short answer/.test(x.text), 'a busy service (529) is tried again once, quietly')
  x = await st('REFUSE this')
  ok(/I can start on this, but/.test(x.text) && await lastBot(`/Claude stopped this answer here/.test(m.querySelector('.a4-bar').textContent)`), 'a refusal part-way says so under the answer')
  // a slow answer, tab switches and a live refresh in the middle of it
  const nl = M.posts.length
  await ex(`(() => { const q = document.getElementById('ai-q'); q.value = 'SLOW60 take a minute'; document.getElementById('ai-form').requestSubmit(); return 1 })()`)
  await until(() => M.posts.length > nl, 4000); await wait(3000)
  ok(await ex(`window.__liveBusy()`), 'a live interface refresh waits while an answer streams')
  const other = await open('/second'); await wait(2000)
  w.activate(art.id); await wait(1500)
  ok(await ex(`document.getElementById('aipanel').classList.contains('busy')`) && !M.posts[nl].aborted, 'switching tabs mid-answer keeps it going')
  // a second space: the tab's chat must survive the switch
  const sp = L.__spaces
  let spaceOk = true
  try {
    const ids = sp.list().map(s => s.id)
    const ns2 = sp.add('Work'); L.__spacesChanged(); w.switchSpace(ns2.id); await wait(1500)
    spaceOk = await ex(`!S.tabs.some(t => t.id === ${art.id}) && convs.has(${art.id})`)
    w.switchSpace(ids[0]); await wait(1200); w.activate(art.id); await wait(800)
  } catch (e) { spaceOk = false; LOG('    (space switch skipped: ' + e.message + ')') }
  await until(async () => !(await busy()), 75000, 500); await wait(800)
  const slow = await lastBot(`m.querySelector('.a4-md').innerText`)
  ok(spaceOk, 'in another space the tab\'s chat (and its answer) is kept')
  ok(/w0 w1 w2/.test(slow || '') && /w39 THE END/.test(slow || '') && M.posts.length === nl + 1 && !M.posts[nl].aborted, 'a one-minute answer arrives whole, in one request, across tab and space switches')
  w.closeTab(other.id); await wait(300)
  // the stream parser on its own: the follow-up filter holds back a split tag
  const got = []; const ff = AIHost.__followFilter(t => got.push(t))
  for (const c of ['Answer text.', '\n\n<fol', 'lowups>\n- One?\n- Two?\n</followups>']) ff.push(c)
  const fu = ff.end()
  ok(got.join('') === 'Answer text.' && fu.join('|') === 'One?|Two?', 'a follow-ups tag split across chunks never leaks into the text')

  await ex(`closeAI(); 1`); await wait(600)
  const rest = await ex(`document.getAnimations().filter(a => a.playState === 'running' && a.effect && a.effect.getTiming().iterations === Infinity && a.effect.target && a.effect.target.closest && a.effect.target.closest('#aipanel, #cmd-ai')).length`)
  ok(rest === 0, 'no loops at rest (' + rest + ')')
  ok(!uiErrs.length, 'no errors in the chrome console' + (uiErrs.length ? ': ' + uiErrs.slice(0, 3).join(' | ') : ''))
  finish()
}
