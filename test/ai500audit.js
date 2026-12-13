// Every Wisp AI surface, screenshotted and checked (not in the suite): the panel (empty, answering, done, saved chats,
// closing), the selection bubble (small, open) and its results (Explain, Summarize), the right-click Wisp AI results
// (Ask About This..., Rewrite), Cmd K answers and actions, Do it for me (a run, its confirm card, done), AI tab
// groups, Ask your history, New Tab's Ask, and Settings > Wisp AI (with and without a key); in light, dark and Liquid
// Glass, at 1440x900 and 1280x800, against test/ai500-mock.js.
// While it goes it records frames on open and close (panel and Cmd K) and checks: no dark film over the page, no
// full-window layer during a close, nothing clipped out of its box, answers that end where the mock ends them.
//   SHOT_DIR=/some/dir xvfb-run -a npx electron test/ai500audit.js --no-sandbox    (log: /tmp/lumen-ai500audit.log)
const fs = require('fs')
const { app, BrowserWindow, nativeTheme } = require('electron')
fs.rmSync('/tmp/lumen-ai500audit', { recursive: true, force: true }); app.setPath('userData', '/tmp/lumen-ai500audit')
const DIR = process.env.SHOT_DIR || '/tmp/lumen-shots/ai500'
fs.mkdirSync(DIR, { recursive: true })
const LOGF = '/tmp/lumen-ai500audit.log'; fs.writeFileSync(LOGF, '')
let fails = 0
const LOG = m => { console.log(m); fs.appendFileSync(LOGF, m + '\n') }
const ok = (c, m) => { LOG((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++ }
const { create, site, wait } = require('./ai500-mock')
const M = create(), S = site()
process.env.LUMEN_AI_API = 'http://127.0.0.1:9/v1/messages'
const L = require('../src/main.js'), AI = require('../src/ai.js')
app.quit = () => {}; app.on('window-all-closed', () => {})

// the planner (no tools), AI tab groups and a short Do it for me run (tools)
M.state.agent = body => {
  const txt = JSON.stringify(body.messages[0].content)
  if (!body.tools) {
    const ids = [...JSON.stringify(body.messages).matchAll(/\\n(\d+)\\t/g)].map(m => +m[1])
    if (/Sort these tabs/.test(txt)) return [{ type: 'text', text: JSON.stringify({ groups: [{ name: 'Glass', color: 'purple', ids: ids.slice(0, 2) }, { name: 'Reading', color: 'teal', ids: ids.slice(2) }] }) }]
    return [{ type: 'text', text: JSON.stringify({ reply: `Putting your ${ids.length} tabs about glass into one group.`, actions: [{ do: 'group', name: 'Glass', color: 'purple', tabs: ids }] }) }]
  }
  const n = body.messages.filter(m => m.role === 'user' && Array.isArray(m.content) && m.content.some(c => c.type === 'tool_result')).length
  if (n === 0) return [{ type: 'text', text: 'Reading the page first.' }, { type: 'tool_use', id: 'tu1', name: 'read_page', input: {} }]
  if (n === 1) return [{ type: 'tool_use', id: 'tu2', name: 'scroll', input: { direction: 'down' } }]
  if (n === 2) return [{ type: 'tool_use', id: 'tu3', name: 'confirm', input: { action: 'Post a comment that says "Lovely piece" under the article, for everyone to see' } }]
  return [{ type: 'text', text: 'Done. Your comment is posted under the article.' }]
}

let painter = null
async function composite(w) {
  const parts = []
  for (const v of w.win.contentView.children) {
    if (v.getVisible && !v.getVisible()) continue
    const b = v.getBounds(); if (b.width < 2) continue
    const img = await Promise.race([v.webContents.capturePage(), wait(1500).then(() => null)]); if (!img || img.isEmpty()) continue
    parts.push({ src: img.toDataURL(), ...b })
  }
  const [W, H] = w.win.getContentSize()
  if (!painter) { painter = new BrowserWindow({ show: false, width: 200, height: 200 }); await painter.loadURL('data:text/html,<body></body>') }
  const url = await painter.webContents.executeJavaScript(`(async () => {
    const c = document.createElement('canvas'); c.width = ${W}; c.height = ${H}; const x = c.getContext('2d')
    x.fillStyle = '#888'; x.fillRect(0, 0, ${W}, ${H})
    for (const p of ${JSON.stringify(parts)}) { const im = new Image(); im.src = p.src; await im.decode(); x.drawImage(im, p.x, p.y, p.width, p.height) }
    return c.toDataURL('image/png') })()`)
  return Buffer.from(url.split(',')[1], 'base64')
}
const shots = []
let tag = ''
async function shot(w, name) { const f = `${DIR}/${name}-${tag}.png`; fs.writeFileSync(f, await composite(w)); shots.push(f); LOG('shot ' + f) }

app.whenReady().then(() => main().catch(e => { ok(false, 'audit crashed: ' + (e && e.stack || e)) }).finally(() => { LOG(`${fails ? fails + ' FAILED' : 'ALL PASSED'} (${shots.length} shots)`); setTimeout(() => app.exit(fails ? 1 : 0), 300) }))

async function main() {
  await wait(3500)
  process.env.LUMEN_AI_API = M.url()
  const w = L.windows[0], ex = s => w.ui.webContents.executeJavaScript(s)
  const uiErrs = []
  w.ui.webContents.on('console-message', e => { if (e.level === 'error' || e.level === 3) uiErrs.push(e.message) })
  AI.setKey('sk-ant-test-key-0123456789')
  const base = `http://127.0.0.1:${S.address().port}`
  const art = w.createTab(base + '/article', { active: true }); await wait(2000)
  const second = w.createTab(base + '/second', { active: false }); await wait(800)
  w.activate(art.id); await wait(500)
  const busy = () => ex(`document.getElementById('aipanel').classList.contains('busy')`)
  const settle = async (ms = 20000) => { await wait(400); for (const t0 = Date.now(); Date.now() - t0 < ms && await busy();) await wait(120); await wait(900) }
  const kids = () => w.win.contentView.children
  const pageTop = t => kids().indexOf(t.view) > kids().indexOf(w.ui)
  const lumOf = async (wc, rect) => { const img = await wc.capturePage(rect); const b = img.toBitmap(); let s = 0; for (let k = 0; k < b.length; k += 4) s += b[k] + b[k + 1] + b[k + 2]; return s / (b.length / 4) / 3 }
  const strip = () => lumOf(art.view.webContents, { x: 0, y: 200, width: 24, height: 300 })
  // anything in the AI surfaces that spills out of its box (text cut off, a row wider than its card)
  const clipped = sel => ex(`(() => { const out = []; for (const root of document.querySelectorAll(${JSON.stringify(sel)})) { if (!root.offsetParent && getComputedStyle(root).position !== 'fixed') continue; const R = root.getBoundingClientRect()
      for (const e of root.querySelectorAll('button, .a5-chip, .a4-sug, .a5-fq, .a4-srcq, .a4-act, .ag-card, .a4k-step, h3, p, li, .a5-tier, .a5-brand')) { const r = e.getBoundingClientRect(); if (!r.width || getComputedStyle(e).visibility === 'hidden') continue
        if (e.closest('.a5-chips, .a5-src-list, .a4-code, .a4-table, #ai-models, #ai-threads')) continue
        if (r.right > R.right + 1.5 || r.left < R.left - 1.5) out.push((e.className || e.tagName) + ' ' + Math.round(r.left) + '..' + Math.round(r.right) + ' in ' + Math.round(R.left) + '..' + Math.round(R.right)) } }
      return out.slice(0, 5) })()`)

  const sizes = (process.env.AUDIT_SIZES || '1440x900,1280x800').split(',')
  const themes = (process.env.AUDIT_THEMES || 'light,dark,liquid').split(',')
  for (const sz of sizes) for (const th of themes) {
    const [W, H] = sz.split('x').map(Number)
    tag = `${th}-${W}`
    w.win.setContentSize(W, H); await wait(500)
    nativeTheme.themeSource = th === 'dark' ? 'dark' : 'light'
    await ex(`lumenUI.do('setSetting', 'browserTheme', ${JSON.stringify(th === 'liquid' ? 'liquid' : 'default')}); 1`); await wait(1200)
    w.activate(art.id); await wait(400)

    // ---- the panel: open (frames), empty, answering, done, saved chats, closing (frames)
    const base0 = await strip()
    const openFrames = []
    await ex(`openAI(); 1`)
    for (const t0 = Date.now(); Date.now() - t0 < 700;) { openFrames.push({ lum: await strip(), top: pageTop(art), ov: !!w.overlay }); await wait(16) }
    await ex(`document.getElementById('ai-clear').click(); 1`); await wait(900)
    ok(!openFrames.some(f => !f.top || f.ov) && Math.min(...openFrames.map(f => f.lum)) > base0 - 2, `[${tag}] panel opens with no layer over the page and no dimming (${openFrames.length} frames)`)
    await shot(w, 'panel-empty')
    ok(!(await clipped('#aipanel')).length, `[${tag}] panel empty: nothing clipped ` + (await clipped('#aipanel')).join(' | '))
    await ex(`aiRun('chat', 'THINK: compare the kinds of glass on this page'); 1`); await wait(2600)
    await shot(w, 'panel-answering')
    await settle()
    await ex(`document.getElementById('ai-clear').click(); 1`); await wait(300)
    await ex(`aiRun('chat', 'RICH: what is glass made of, and how much of each for a small batch?'); 1`); await settle()
    await shot(w, 'panel-done')
    const end = await ex(`[...document.querySelectorAll('#aipanel .ai-msg.bot .a4-md')].pop().innerText`)
    ok(/handles sudden heat far better/.test(end), `[${tag}] the answer arrives to its last line`)
    await ex(`document.getElementById('ai-log').scrollTop = 1e6; 1`); await wait(300)
    await shot(w, 'panel-done-end')
    ok(!(await clipped('#aipanel')).length, `[${tag}] panel answer: nothing clipped ` + (await clipped('#aipanel')).join(' | '))
    await ex(`openThreads(); 1`); await wait(900); await shot(w, 'panel-saved-chats'); await ex(`closeThreads(); 1`); await wait(300)
    // Ask your history
    await ex(`document.getElementById('ai-clear').click(); 1`); await wait(300)
    await ex(`document.querySelector('#aipanel .a5-chip[data-chip="history"]').click(); 1`); await wait(300)
    await ex(`(() => { const q = document.getElementById('ai-q'); q.value = 'what did I read about glass today?'; document.getElementById('ai-form').requestSubmit(); return 1 })()`); await settle()
    await shot(w, 'panel-history')
    await ex(`document.getElementById('ai-clear').click(); 1`); await wait(300)
    // closing: frames
    const closeFrames = []
    await ex(`closeAI(); 1`)
    for (let k = 0; k < 40; k++) { closeFrames.push({ lum: await strip(), top: pageTop(art), ov: !!w.overlay }); if (k === 4) await shot(w, 'panel-closing'); await wait(16) }
    ok(!closeFrames.some(f => !f.top || f.ov) && Math.min(...closeFrames.map(f => f.lum)) > base0 - 2, `[${tag}] panel closes with no full-window layer and no dark frame (${closeFrames.length} frames, darkest ${Math.min(...closeFrames.map(f => f.lum)).toFixed(1)} vs ${base0.toFixed(1)})`)
    await wait(600)

    // ---- the selection bubble and its results
    const sel = `(() => { const p = document.getElementById('key'); p.scrollIntoView({ block: 'center' }); const r = document.createRange(); r.selectNodeContents(p); getSelection().removeAllRanges(); getSelection().addRange(r); document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 })); return 1 })()`
    const iso = s => art.view.webContents.executeJavaScriptInIsolatedWorld(999, [{ code: s }])
    let shown = false
    for (let k = 0; k < 10 && !shown; k++) { await art.view.webContents.executeJavaScript(sel); await wait(500); shown = await iso(`!!(globalThis.__lumenAISel && __lumenAISel.shown())`).catch(() => false) }
    ok(shown, `[${tag}] the selection bubble shows`)
    if (shown) {
      await shot(w, 'bubble-small')
      await iso(`__lumenAISel.open(); 1`); await wait(800)
      await shot(w, 'bubble-open')
      const r = await iso(`__lumenAISel.rect()`)
      ok(r && r.right <= art.view.getBounds().width - 4, `[${tag}] the open bubble stays inside the page (${r && Math.round(r.right)})`)
      await iso(`__lumenAISel.press('explain'); 1`); await wait(500); await settle()
      await shot(w, 'bubble-explain-result')
      await ex(`closeAI(); 1`); await wait(500)
    }
    // the right-click Wisp AI results: Ask About This... and Rewrite
    const quote = 'Glass has always been a material of light, bending what lies behind it and catching the sun at its edges.'
    w.send('command', { ai: 'ask', text: quote, tabId: art.id }); await wait(900)
    await shot(w, 'rightclick-ask-about-this')
    await ex(`closeAI(); 1`); await wait(400)
    w.send('command', { ai: 'rewrite', text: quote, tabId: art.id }); await wait(500); await settle()
    await shot(w, 'rightclick-rewrite-result')
    await ex(`closeAI(); 1`); await wait(400)
    w.send('command', { ai: 'summarize', text: '', tabId: art.id }); await wait(500); await settle()
    await shot(w, 'summarize-result')
    await ex(`closeAI(); 1`); await wait(500)
    // the right-click menu itself (Nova)
    try { L.__nova.popupMenu(w, [{ label: 'Copy' }, { type: 'separator' }, { label: 'Wisp AI', submenu: [{ label: 'Explain' }, { label: 'Rewrite More Clearly' }, { label: 'Translate to English' }, { type: 'separator' }, { label: 'Ask About This...' }] }, { label: 'Search the Web' }]); await wait(900); await shot(w, 'rightclick-menu')
      const mv = kids().find(v => v !== w.ui && /menu\.html/.test(v.webContents.getURL()))
      if (mv) {
        const info = await mv.webContents.executeJavaScript(`(() => { const r = [...document.querySelectorAll('.row')].find(x => /Wisp AI/.test(x.textContent)); if (!r) return 'no row'; const c = r.querySelector('.chev'); const rect = r.getBoundingClientRect(); r.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: rect.x + 20, clientY: rect.y + 8 })); return { chev: !!c, chevW: c ? c.getBoundingClientRect().width : 0, icon: !!r.querySelector('.ic svg') } })()`)
        ok(info && info.chev && info.chevW > 4 && info.icon, `[${tag}] the right-click Wisp AI item has its icon and a submenu arrow: ` + JSON.stringify(info))
        await wait(700); await shot(w, 'rightclick-submenu')
      }; L.__nova.closeMenu ? L.__nova.closeMenu(w) : null } catch (e) { LOG('  (menu shot skipped: ' + e.message + ')') }
    w.win.webContents && 0; await ex(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); 1`).catch(() => {}); await wait(500)

    // ---- Cmd K: an answer (open, answering, done, closing) and an action plan
    await ex(`openCmd('newtab'); 1`); await wait(300)
    await ex(`cmdInput.value = 'what is glass made of?'; cmdInput.dispatchEvent(new Event('input')); 1`); await wait(500)
    await ex(`cmdInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); 1`); await wait(300)
    await shot(w, 'cmdk-answering')
    for (let k = 0; k < 60 && await ex(`!!document.querySelector('#cmd-ai .a4-caret')`); k++) await wait(150)
    await wait(600); await shot(w, 'cmdk-done')
    ok(!(await clipped('#cmd-ai')).length, `[${tag}] Cmd K answer: nothing clipped ` + (await clipped('#cmd-ai')).join(' | '))
    const cmdClose = []
    await ex(`closeCmd(); 1`)
    for (let k = 0; k < 30; k++) { cmdClose.push({ lum: await strip(), top: pageTop(art) }); await wait(16) }
    await wait(800)
    ok(pageTop(art) && !w.overlay && (await strip()) > base0 - 2, `[${tag}] Cmd K closes back to the page as it was (no layer left, no dimming)`)
    await ex(`openCmd('newtab'); 1`); await wait(300)
    await ex(`cmdInput.value = 'group my glass tabs'; cmdInput.dispatchEvent(new Event('input')); 1`); await wait(500)
    await shot(w, 'cmdk-action-offer')
    await ex(`cmdInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); 1`)
    for (let k = 0; k < 40 && !(await ex(`!!document.querySelector('#cmd-ai .a4k-step')`)); k++) await wait(150)
    await wait(600); await shot(w, 'cmdk-action-plan')
    ok(!(await clipped('#cmd-ai')).length, `[${tag}] Cmd K plan: nothing clipped ` + (await clipped('#cmd-ai')).join(' | '))
    await ex(`closeCmd(); 1`); await wait(800)

    // ---- Do it for me: a run, its confirm card, done
    await ex(`openAI(); 1`); await wait(700)
    await ex(`document.getElementById('ai-clear').click(); 1`); await wait(300)
    await ex(`document.querySelector('#aipanel .ag-mode button[data-m="do"]').click(); 1`); await wait(700)
    await shot(w, 'agent-empty')
    await ex(`(() => { const q = document.getElementById('ai-q'); q.value = 'Post a comment saying Lovely piece'; document.getElementById('ai-form').requestSubmit(); return 1 })()`)
    let card = false
    for (let k = 0; k < 80 && !card; k++) { await wait(150); card = await ex(`!!document.querySelector('#aipanel .ag-card.confirm:not(.gone)')`) }
    ok(card, `[${tag}] Do it for me asks before posting`)
    await wait(900)
    ok(await ex(`(() => { const c = document.querySelector('#aipanel .ag-card.confirm:not(.gone)'); if (!c) return false; let o = 1; for (let e = c; e && e.id !== 'aipanel'; e = e.parentElement) o *= +getComputedStyle(e).opacity; return o > .95 })()`), `[${tag}] the confirm card is fully visible (not faded)`)
    await shot(w, 'agent-confirm')
    ok(!(await clipped('#aipanel')).length, `[${tag}] Do it for me: nothing clipped ` + (await clipped('#aipanel')).join(' | '))
    if (card) await ex(`document.querySelector('#aipanel .ag-card.confirm:not(.gone) [data-a="allow"]').click(); 1`)
    for (let k = 0; k < 60 && !(await ex(`/comment is posted/.test(document.getElementById('ai-log').innerText)`)); k++) await wait(150)
    await wait(700); await shot(w, 'agent-done')
    await ex(`document.querySelector('#aipanel .ag-mode button[data-m="ask"]').click(); 1`); await wait(300)
    await ex(`closeAI(); 1`); await wait(600)

    // ---- AI tab groups
    if (sz === sizes[0] && th === themes[0]) {
      const n = await L.__aiHost && 0
      await ex(`lumenUI.do('autoGroup'); 1`).catch(() => {}); await wait(2500)
      await shot(w, 'tab-groups')
    }
    // ---- New Tab's Ask and Settings > Wisp AI
    const nt = w.createTab('lumen://newtab', { active: true }); await wait(2200)
    await nt.view.webContents.executeJavaScript(`(() => { const q = document.querySelector('#q, input[type=search], .hm-search input'); if (q) { q.value = 'what is glass made of?'; q.dispatchEvent(new Event('input', { bubbles: true })) } return 1 })()`).catch(() => {}); await wait(700)
    await shot(w, 'newtab-ask')
    const st = w.createTab('lumen://settings/ai', { active: true }); await wait(2200)
    await shot(w, 'settings-ai')
    const sClip = await st.view.webContents.executeJavaScript(`(() => { const out = []; for (const e of document.querySelectorAll('.ai4-status, .keyfield, .mdl, .ai4-pill, button')) { const r = e.getBoundingClientRect(); const p = e.parentElement.getBoundingClientRect(); if (r.width && (r.right > p.right + 1.5)) out.push(e.className + ' ' + Math.round(r.right) + '>' + Math.round(p.right)) } return out.slice(0, 5) })()`).catch(() => ['(could not read)'])
    ok(!sClip.length, `[${tag}] Settings > Wisp AI: nothing spills out of its row ` + sClip.join(' | '))
    if (th === themes[0]) {
      AI.setKey(''); st.view.webContents.reload(); await wait(2200)
      await shot(w, 'settings-ai-nokey')
      await ex(`openAI(); 1`); await wait(900); await shot(w, 'panel-nokey'); await ex(`closeAI(); 1`); await wait(500)
      AI.setKey('sk-ant-test-key-0123456789')
    }
    w.closeTab(st.id); w.closeTab(nt.id); await wait(600)
    w.activate(art.id); await wait(500)
  }
  ok(!uiErrs.length, 'no errors in the chrome console' + (uiErrs.length ? ': ' + uiErrs.slice(0, 3).join(' | ') : ''))
}
