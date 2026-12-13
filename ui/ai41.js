// Lumen AI 4.1 in the browser chrome: the Ask Lumen panel (a real chat per tab, streamed with a smooth typing reveal,
// safe Markdown, cited quotes that jump to the page, stop, regenerate, copy), answers and actions in the command bar,
// and the results of the selection bubble and of writing help. Runs on top of ui.js (same window, its globals).
// Zero lag: nothing runs while the panel is closed; streamed text reaches the DOM once per animation frame, only the
// last Markdown block is rebuilt, and every loop ends when its text has been shown. Model output is never parsed as
// HTML: the Markdown renderer builds DOM nodes and puts all text in through text nodes.

// ---------------------------------------------------------------- icons drawn here (no emoji anywhere)
const AI_IC = {
  copy: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="5.5" y="5.5" width="8" height="8.5" rx="2"/><path d="M10.5 3.6A1.8 1.8 0 0 0 8.8 2.5H4.3A1.8 1.8 0 0 0 2.5 4.3v4.5a1.8 1.8 0 0 0 1.1 1.7"/></svg>',
  regen: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M13.3 6.4A5.5 5.5 0 0 0 3.2 5M2.7 9.6A5.5 5.5 0 0 0 12.8 11"/><path d="M13.5 2.8v3.7H9.8M2.5 13.2V9.5h3.7"/></svg>',
  stop: '<svg viewBox="0 0 16 16"><rect x="4" y="4" width="8" height="8" rx="2.2" fill="currentColor"/></svg>',
  quote: '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M3 9.6C3 7 4.4 5 6.6 4.2l.5 1C5.9 5.8 5.3 6.7 5.2 7.7h.4a1.9 1.9 0 1 1-2.6 1.9zm6 0C9 7 10.4 5 12.6 4.2l.5 1c-1.2.6-1.8 1.5-1.9 2.5h.4a1.9 1.9 0 1 1-2.6 1.9z"/></svg>',
  replace: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 11.5h3l7-7a2 2 0 0 0-3-3l-7 7zM8.5 3.5l3 3"/><path d="M9 14h4.5"/></svg>',
  tabs: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4.5" width="10" height="9" rx="2"/><path d="M5 2.5h7a2 2 0 0 1 2 2v7"/></svg>',
  pen: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 13.5h3l7-7a2 2 0 0 0-3-3l-7 7zM8.5 5.5l2 2"/></svg>',
  wifi: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M1.8 6.2a9 9 0 0 1 12.4 0M4 8.6a5.8 5.8 0 0 1 8 0M6.2 11a2.6 2.6 0 0 1 3.6 0"/><circle cx="8" cy="13.2" r=".6" fill="currentColor"/><path d="M2.5 2.5l11 11"/></svg>',
  hourglass: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 2h8M4 14h8M5 2c0 3 6 3 6 6s-6 3-6 6M11 2c0 3-6 3-6 6s6 3 6 6"/></svg>',
  spark: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 1.5c.6 4.6 2.4 7.8 5.4 9.3 1.4.7 3 1 5.1 1.2-2.1.2-3.7.5-5.1 1.2-3 1.5-4.8 4.7-5.4 9.3-.6-4.6-2.4-7.8-5.4-9.3C5.2 12.5 3.6 12.2 1.5 12c2.1-.2 3.7-.5 5.1-1.2 3-1.5 4.8-4.7 5.4-9.3z"/></svg>',
  enter: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M13 3v5a2 2 0 0 1-2 2H3.5M6 7l-3 3 3 3"/></svg>',
}
const aiIcon = k => AI_IC[k] || ICONS[k] || ''

// ---------------------------------------------------------------- safe Markdown (DOM only, never innerHTML)
const MK = '\uE000', MK2 = '\uE001'   // a citation marker inside the streamed text: MK n MK2
const mdClean = s => String(s || '').replace(/\uE000\d+\uE001/g, '')
function mdBlocks(src) {
  const L = String(src).split('\n'), out = []
  const isItem = l => /^\s*([-*+•]|\d{1,3}[.)])\s+/.test(l)
  const isTableRow = l => /^\s*\|.*\|\s*$/.test(l)
  const starts = (l, n) => /^\s*(```|~~~)/.test(l) || /^#{1,6}\s/.test(l) || /^\s*>/.test(l) || isItem(l) || (isTableRow(l) && n !== undefined && /^\s*\|?\s*:?-{2,}/.test(n))
  let i = 0
  while (i < L.length) {
    const l = L[i]; let m
    if ((m = l.match(/^\s*(```|~~~)\s*([\w+#.-]*)/))) {
      const fence = m[1], lang = m[2], body = [], s0 = i; i++
      while (i < L.length && !L[i].trim().startsWith(fence)) body.push(L[i++])
      const closed = i < L.length; if (closed) i++
      out.push({ t: 'code', lang, text: body.join('\n'), open: !closed, src: L.slice(s0, i).join('\n') }); continue
    }
    if (!l.trim()) { i++; continue }
    if ((m = l.match(/^(#{1,6})\s+(.*)/))) { out.push({ t: 'h', level: m[1].length, text: m[2], src: l }); i++; continue }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { out.push({ t: 'hr', src: l }); i++; continue }
    if (/^\s*>/.test(l)) { const s0 = i, b = []; while (i < L.length && /^\s*>/.test(L[i])) b.push(L[i++].replace(/^\s*>\s?/, '')); out.push({ t: 'quote', text: b.join('\n'), src: L.slice(s0, i).join('\n') }); continue }
    if (isTableRow(l) && i + 1 < L.length && /^\s*\|?\s*:?-{2,}/.test(L[i + 1])) {
      const s0 = i, cells = r => r.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim())
      const head = cells(l), align = cells(L[i + 1]).map(c => /^:-+:$/.test(c) ? 'center' : /-+:$/.test(c) ? 'right' : '')
      i += 2; const rows = []
      while (i < L.length && isTableRow(L[i])) rows.push(cells(L[i++]))
      out.push({ t: 'table', head, align, rows, src: L.slice(s0, i).join('\n') }); continue
    }
    if (isItem(l)) {
      const s0 = i, items = []
      while (i < L.length) {
        const x = L[i]
        if (isItem(x)) { const mm = x.match(/^(\s*)([-*+•]|\d{1,3}[.)])\s+(.*)/); items.push({ level: mm[1].replace(/\t/g, '  ').length >= 2 ? 1 : 0, ord: /\d/.test(mm[2]), start: parseInt(mm[2], 10) || 1, text: mm[3] }); i++ }
        else if (x.trim() && /^\s{2,}\S/.test(x) && items.length) { items[items.length - 1].text += ' ' + x.trim(); i++ }
        else if (!x.trim() && i + 1 < L.length && isItem(L[i + 1])) i++
        else break
      }
      out.push({ t: 'list', items, src: L.slice(s0, i).join('\n') }); continue
    }
    const s0 = i, b = []
    while (i < L.length && L[i].trim() && (i === s0 || !starts(L[i], L[i + 1]))) b.push(L[i++])
    out.push({ t: 'p', text: b.join('\n'), src: L.slice(s0, i).join('\n') })
  }
  return out
}
const INLINE = /(`+)([^`]+?)\1|\*\*(?!\s)(.+?)(?<!\s)\*\*|(?<![\w])__(?!\s)(.+?)(?<!\s)__(?![\w])|(?<![\w*])\*(?!\s)([^*\n]+?)\*(?![\w*])|(?<![\w_])_(?!\s)([^_\n]+?)_(?![\w_])|~~(.+?)~~|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>()]*[^\s<>().,;:!?'"\]])|\uE000(\d+)\uE001/g
function mdInline(s, parent, ctx) {
  let last = 0, m
  const re = new RegExp(INLINE.source, 'g')
  const text = t => { if (t) parent.appendChild(document.createTextNode(t)) }
  const wrap = (tag, inner, cls) => { const el = document.createElement(tag); if (cls) el.className = cls; mdInline(inner, el, ctx); parent.appendChild(el) }
  while ((m = re.exec(s))) {
    text(s.slice(last, m.index)); last = re.lastIndex
    if (m[2] !== undefined) { const c = document.createElement('code'); c.textContent = m[2]; parent.appendChild(c) }
    else if (m[3] !== undefined || m[4] !== undefined) wrap('strong', m[3] !== undefined ? m[3] : m[4])
    else if (m[5] !== undefined || m[6] !== undefined) wrap('em', m[5] !== undefined ? m[5] : m[6])
    else if (m[7] !== undefined) wrap('del', m[7])
    else if (m[8] !== undefined || m[10] !== undefined) {
      const a = document.createElement('a'); a.className = 'a4-link'; a.href = m[9] || m[10]; a.dataset.url = m[9] || m[10]
      a.title = m[9] || m[10]; if (m[8] !== undefined) mdInline(m[8], a, ctx); else a.textContent = (m[10].replace(/^https?:\/\/(www\.)?/, '').slice(0, 48))
      parent.appendChild(a)
    } else if (m[11] !== undefined) {
      const n = +m[11], b = document.createElement('button')
      b.className = 'a4-cite'; b.type = 'button'; b.dataset.n = n; b.textContent = n
      const c = ctx && ctx.cites && ctx.cites.find(x => x.n === n)
      if (c) b.title = '"' + c.quote.slice(0, 160) + (c.quote.length > 160 ? '...' : '') + '"'
      parent.appendChild(b)
    }
  }
  text(s.slice(last))
}
function mdBlockEl(b, ctx) {
  let el
  if (b.t === 'code') {
    el = document.createElement('div'); el.className = 'a4-code'
    const h = document.createElement('div'); h.className = 'a4-code-h'
    const lang = document.createElement('span'); lang.textContent = b.lang || 'code'
    const cp = document.createElement('button'); cp.type = 'button'; cp.className = 'a4-copy'; cp.innerHTML = AI_IC.copy + '<span>Copy</span>'; cp.dataset.copy = '1'
    h.append(lang, cp)
    const pre = document.createElement('pre'), code = document.createElement('code'); highlight(code, b.text, b.lang); pre.appendChild(code)
    el.append(h, pre)
  } else if (b.t === 'h') { el = document.createElement(b.level <= 2 ? 'h3' : 'h4'); mdInline(b.text, el, ctx) }
  else if (b.t === 'hr') el = document.createElement('hr')
  else if (b.t === 'quote') { el = document.createElement('blockquote'); mdInline(b.text, el, ctx) }
  else if (b.t === 'table') {
    el = document.createElement('div'); el.className = 'a4-table'
    const t = document.createElement('table'), th = document.createElement('thead'), tr = document.createElement('tr')
    b.head.forEach((c, i) => { const x = document.createElement('th'); if (b.align[i]) x.style.textAlign = b.align[i]; mdInline(c, x, ctx); tr.appendChild(x) })
    th.appendChild(tr); t.appendChild(th)
    const tb = document.createElement('tbody')
    for (const r of b.rows) { const rr = document.createElement('tr'); b.head.forEach((_, i) => { const x = document.createElement('td'); if (b.align[i]) x.style.textAlign = b.align[i]; mdInline(r[i] || '', x, ctx); rr.appendChild(x) }); tb.appendChild(rr) }
    t.appendChild(tb); el.appendChild(t)
  } else if (b.t === 'list') {
    const root = document.createElement(b.items[0] && b.items[0].ord ? 'ol' : 'ul')
    if (b.items[0] && b.items[0].ord && b.items[0].start > 1) root.start = b.items[0].start
    let lastLi = null, sub = null
    for (const it of b.items) {
      const li = document.createElement('li'); mdInline(it.text, li, ctx)
      if (it.level && lastLi) { if (!sub) { sub = document.createElement(it.ord ? 'ol' : 'ul'); lastLi.appendChild(sub) } sub.appendChild(li) }
      else { root.appendChild(li); lastLi = li; sub = null }
    }
    el = root
  } else { el = document.createElement('p'); mdInline(b.text, el, ctx) }
  return el
}
// Syntax colouring within the one-colour rule: comments, strings, keywords, numbers and calls get shades of the
// accent (ai500.css .tk-*). Text nodes only, so nothing in a code block is ever parsed as HTML.
const TK = /(\/\/[^\n]*|#(?![\w{])[^\n]*|\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`)|\b(const|let|var|function|return|if|else|for|while|do|switch|case|break|continue|new|class|extends|import|from|export|default|async|await|try|catch|finally|throw|typeof|instanceof|in|of|def|lambda|elif|pass|yield|with|as|fn|pub|struct|impl|enum|match|use|mod|func|package|interface|type|public|private|static|void|int|float|double|bool|boolean|string|true|false|null|undefined|None|True|False|self|this|nil|SELECT|FROM|WHERE|JOIN|ORDER|BY|GROUP|INSERT|UPDATE|DELETE)\b|\b(\d[\d_]*(?:\.\d+)?(?:e[+-]?\d+)?)\b|([A-Za-z_$][\w$]*)(?=\s*\()/g
function highlight(code, text, lang) {
  if (text.length > 20000 || /^(text|plain|txt|output|console)$/i.test(lang || '')) { code.textContent = text; return }
  const hashComments = /^(py|python|sh|bash|zsh|shell|rb|ruby|yaml|yml|toml|r|perl|ps1|powershell|dockerfile|make)$/i.test(lang || '')
  let last = 0, m
  const re = new RegExp(TK.source, 'g')
  const add = (t, cls) => { if (!t) return; if (!cls) { code.appendChild(document.createTextNode(t)); return } const s = document.createElement('span'); s.className = cls; s.textContent = t; code.appendChild(s) }
  while ((m = re.exec(text))) {
    if (m[1] && m[1][0] === '#' && !hashComments) { re.lastIndex = m.index + 1; continue }
    add(text.slice(last, m.index)); last = re.lastIndex
    add(m[0], m[1] ? 'tk-c' : m[2] ? 'tk-s' : m[3] ? 'tk-k' : m[4] ? 'tk-n' : 'tk-f')
  }
  add(text.slice(last))
}
// renders src into box, keeping the nodes of blocks that did not change; new blocks rise in once
function mdRender(box, src, ctx, animate) {
  const blocks = mdBlocks(src)
  const cache = box._md || (box._md = [])
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i], c = cache[i]
    if (c && c.src === b.src && c.t === b.t) continue
    const el = mdBlockEl(b, ctx)
    if (c) { box.replaceChild(el, c.el) } else { box.appendChild(el); if (animate) el.classList.add('a4-in') }
    cache[i] = { src: b.src, t: b.t, el }
  }
  while (cache.length > blocks.length) { const c = cache.pop(); c.el.remove() }
}

// ---------------------------------------------------------------- state
let aiOpen = false, aiSeq = 0, aiShown = null, aiSt = {}, aiReadyKnown = false
const convs = new Map()          // tab id -> conversation
const reqs = new Map()           // request id -> bot message
let pendingQuote = ''
const LABELS = { history: 'Ask your history', summarize: 'Summarize this page', keypoints: 'Key points', explain: 'Explain this', define: 'Define this', rewrite: 'Rewrite this more clearly', translate: 'Translate this', tabs: 'Compare my open tabs', improve: 'Improve my writing', shorten: 'Make it shorter', grammar: 'Fix spelling and grammar' }
const TOOL = new Set(['improve', 'shorten', 'grammar'])
const PAGE_MODES = new Set(['summarize', 'keypoints', 'explain', 'define'])
// Auto picks Fast for these quick jobs and Smart for conversation (src/ai.js tierFor)
const AI_QUICK = new Set(['define', 'translate', 'rewrite', 'improve', 'shorten', 'grammar', 'explain', 'summarize', 'keypoints'])
const TIERS = [['auto', 'Auto', 'The right Claude for each job'], ['fast', 'Fast', 'Claude Haiku, answers at once'], ['smart', 'Smart', 'Claude Sonnet, thinks first'], ['best', 'Best', 'Claude Opus, the most capable']]
const tierName = t => (TIERS.find(x => x[0] === t) || TIERS[0])[1]
function convFor(tabId, reset) {
  let c = convs.get(tabId)
  if (!c || reset) {
    if (c) { for (const m of c.msgs) if (m.req && reqs.has(m.req)) api.do('aiStop', m.req); api.do('aiForget', c.id) }
    c = { id: 'c' + (++aiSeq) + '-' + tabId, tid: 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), tabId, ctx: null, chips: null, msgs: [], busy: null }
    convs.set(tabId, c)
  }
  return c
}
// The context a conversation reads: a set of chips (page = this page and its video's transcript, tabs = every tab in
// this space, history = your browsing history). Until the user changes them they follow the conversation's kind.
function chipsOf(c) {
  if (c && c.chips) return c.chips
  const s = new Set(), x = c && c.ctx
  if (x === 'tabs') s.add('tabs')
  else if (x === 'history') s.add('history')
  else if (x === 'page' || (!x && aiSt.web && !(c && c.noPage))) s.add('page')
  return s
}
const primaryOf = s => s.size === 1 && s.has('tabs') ? 'tabs' : s.size === 1 && s.has('history') ? 'history' : s.has('page') ? 'page' : s.has('tabs') ? 'tabs' : s.has('history') ? 'history' : 'none'
function toggleChip(k, on) {
  const c = convFor(aiShown != null ? aiShown : S.activeId)
  const s = new Set(chipsOf(c))
  const want = on === undefined ? !s.has(k) : on
  if (want === s.has(k)) return
  want ? s.add(k) : s.delete(k)
  c.chips = s; c.noPage = !s.has('page'); c.ctx = primaryOf(s)
  // the documents change: a fresh conversation id, so the new context is read on the next question
  api.do('aiForget', c.id); c.id = 'c' + (++aiSeq) + '-' + c.tabId
  paintCtx(); aiQ.focus()
  const el = panel.querySelector(`.a5-chip[data-chip="${k}"]${want ? '' : ''}`); if (el && Jelly.kick) Jelly.kick(want ? (k === 'page' ? $('#ai-ctx') : el) : (k === 'page' ? $('#ai-ctx-add') : el), 0.5, 0.35)
}

// ---------------------------------------------------------------- the panel
const panel = $('#aipanel')
const IC5 = {
  chats: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 4.2c0-1 .8-1.7 1.7-1.7h6.6c1 0 1.7.8 1.7 1.7v3.9c0 1-.8 1.7-1.7 1.7H6.6L3.9 12V9.8c-.8-.1-1.4-.8-1.4-1.7z"/><path d="M12.6 6.4h.5c.8 0 1.4.6 1.4 1.4v3.4c0 .8-.6 1.4-1.4 1.4v1.7l-2.2-1.7H8.7"/></svg>',
  chev: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 6.2 8 9.8l3.5-3.6"/></svg>',
  up: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M8 13V3.6M3.8 7.6 8 3.4l4.2 4.2"/></svg>',
  edit: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 13.5h3l7-7a2 2 0 0 0-3-3l-7 7zM8.5 4.5l3 3"/></svg>',
  open: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 2.5h4.5V7M13.5 2.5 7.5 8.5M11.5 9.5v3a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3"/></svg>',
  arrow: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h9.5M8.8 4.3 12.5 8l-3.7 3.7"/></svg>',
  plus: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M8 3.5v9M3.5 8h9"/></svg>',
  video: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><rect x="1.8" y="3.5" width="12.4" height="9" rx="2.2"/><path d="M6.8 6.2v3.6L9.9 8z" fill="currentColor"/></svg>',
}
const markSrc = () => typeof wispIcon === 'function' ? wispIcon() : '../pages/icons/violet-light.png'
panel.innerHTML = `
  <i class="a5-mesh" aria-hidden="true"></i>
  <div class="a4-hero a5-head">
    <div class="a4-top">
      <span class="a5-mark hero" aria-hidden="true"><i class="a5-ring"></i><img id="ai-mark" alt="" draggable="false"></span>
      <div class="a5-name"><div class="a5-name-row"><b class="a5-brand">Wisp AI</b><span class="a4-eye"><b id="ai-tier">Auto</b></span></div>
        <div class="a5-sub"><span class="a5-reading" id="ai-reading"><span class="a5-rd-l">Reading</span><span class="a5-rd-fav" id="ai-rd-fav"></span><span class="a5-rd-t" id="ai-rd-t"></span></span><span class="a4-title" id="ai-title">Ask anything</span></div></div>
      <span class="grow"></span>
      <div class="a5-acts"><button class="a4-ib" id="ai-threads-btn" title="Saved chats">${IC5.chats}</button><button class="a4-ib" id="ai-clear" title="New chat">${ICONS.plus}</button><button class="a4-ib" id="ai-close" title="Close Wisp AI">${ICONS.close}</button></div>
    </div>
  </div>
  <div class="ai-log" id="ai-log" aria-live="polite"></div>
  <div class="a5-threads" id="ai-threads" hidden></div>
  <div class="ai-nokey" id="ai-nokey">
    <div class="a4-setup">
      <span class="a5-mark big" aria-hidden="true"><img class="ai-mark2" alt="" draggable="false"></span>
      <h4>Bring your own Claude key</h4>
      <p>Wisp AI runs on Claude with your own API key. Your key stays on this device, and nothing is sent until you ask.</p>
      <ol class="a4-steps"><li><b>1</b><span>Open the Anthropic Console and sign in</span></li><li><b>2</b><span>Create a key under API Keys</span></li><li><b>3</b><span>Paste it in Settings, Wisp AI</span></li></ol>
      <div class="a4-row"><button class="btn primary" id="ai-addkey">${ICONS.key}<span>Add API key</span></button><button class="btn" id="ai-console">Open Console</button></div>
    </div>
  </div>
  <div class="a5-composer" id="ai-composer">
    <div class="a4-quote" id="ai-quote" hidden><span>${AI_IC.quote}</span><div class="a4-quote-t" id="ai-quote-t"></div><button type="button" class="a4-ib sm" id="ai-quote-x" title="Remove">${ICONS.close}</button></div>
    <div class="a5-editing" id="ai-editing" hidden><span>${IC5.edit}</span><b>Editing your question</b><button type="button" id="ai-edit-x">Cancel</button></div>
    <div class="a5-ctx ai-actions" id="ai-ctxrow" role="group" aria-label="What Wisp AI reads">
      <div class="a5-chips">
      <div class="a4-ctx a5-chip on" id="ai-ctx" data-chip="page" title="Wisp AI reads this page (and its video's transcript)"><span class="a4-fav" id="ai-fav"></span><span class="a4-ctx-t" id="ai-page"></span><button type="button" class="a4-ctx-x" id="ai-ctx-x" title="Leave this page out" aria-label="Leave this page out">${ICONS.close}</button></div>
      <button type="button" class="a5-chip add" id="ai-ctx-add" data-chip="page" title="Let Wisp AI read this page">${IC5.plus}<span>This page</span></button>
      <button type="button" class="a5-chip" data-chip="tabs" title="Let Wisp AI read every tab in this space" aria-label="All tabs">${AI_IC.tabs}<span>All tabs</span><b id="ai-ntabs"></b></button>
      <button type="button" class="a5-chip" data-chip="history" data-ai="history" title="Let Wisp AI search your history on this device" aria-label="History">${ICONS.history}<span>History</span></button>
      <button type="button" class="a5-chip" data-chip="sel" id="ai-selchip" hidden title="Ask about the text you selected" aria-label="Selection">${AI_IC.quote}<span>Selection</span></button>
      </div>
      <span class="a5-modeslot" id="ai-modeslot"></span>
    </div>
    <form class="ai-input" id="ai-form"><textarea id="ai-q" rows="1" placeholder="Ask anything"></textarea>
      <button type="button" class="a5-model" id="ai-model" title="Choose the model" aria-haspopup="menu"><span id="ai-model-t">Auto</span>${IC5.chev}</button>
      <button class="ai-send" id="ai-send" type="submit" title="Send"><span class="a5-go">${IC5.up}</span><span class="a5-stop">${AI_IC.stop}</span></button>
    </form>
    <div class="a5-menu" id="ai-models" role="menu" hidden></div>
  </div>
  <div class="a4-foot">Answers can be wrong. Check what matters.</div>`
const aiLog = $('#ai-log'), aiQ = $('#ai-q')
function paintMark() {
  const src = markSrc()
  for (const im of panel.querySelectorAll('#ai-mark, .ai-mark2')) if (im.getAttribute('src') !== src) im.src = src
}

async function refreshAI(opts) {
  const st = await api.do('aiStatus', opts || {}).catch(() => null) || {}
  aiSt = st; aiReadyKnown = !!st.ready
  panel.classList.toggle('nokey', !st.ready)
  panel.classList.toggle('priv', !!st.incognito)
  $('#ai-tier').textContent = st.tierName || 'Auto'
  $('#ai-model-t').textContent = tierName(st.tier)
  $('#ai-ntabs').textContent = st.tabs > 1 ? st.tabs : ''
  if (st.sel && !pendingQuote) aiSt.selAvail = st.sel
  paintMark()
  paintCtx()
  return st
}
function paintCtx() {
  const c = convs.get(aiShown)
  const chips = chipsOf(c)
  const tabsOnly = chips.size === 1 && chips.has('tabs'), histOnly = chips.size === 1 && chips.has('history')
  $('#ai-title').textContent = tabsOnly ? 'Your open tabs' : histOnly ? 'Your history' : 'Ask anything'
  const pageOn = chips.has('page') && !!aiSt.web
  $('#ai-ctx').hidden = !pageOn; $('#ai-ctx-x').hidden = !pageOn
  $('#ai-ctx-add').hidden = pageOn || !aiSt.web
  const t = (typeof S !== 'undefined' && S.tabs.find(x => x.id === aiShown)) || null
  $('#ai-page').textContent = aiSt.title || hostOf(aiSt.url || '') || 'This page'
  $('#ai-fav').innerHTML = t && t.favicon ? favHTML(t) : ICONS.globe
  // the hero says what Wisp AI is reading: this page, your tabs or your history
  const rd = $('#ai-reading'), reads = pageOn || chips.has('tabs') || chips.has('history')
  rd.hidden = !reads; panel.classList.toggle('reading', reads)
  $('#ai-rd-fav').innerHTML = pageOn ? (t && t.favicon ? favHTML(t) : ICONS.globe) : chips.has('tabs') ? AI_IC.tabs : ICONS.history
  $('#ai-rd-t').textContent = [pageOn ? (aiSt.title || hostOf(aiSt.url || '') || 'this page') : '', chips.has('tabs') ? `${aiSt.tabs || ''} tabs`.trim() : '', chips.has('history') ? 'your history' : ''].filter(Boolean).join(' + ')
  for (const b of panel.querySelectorAll('.a5-chip[data-chip="tabs"], .a5-chip[data-chip="history"]')) { const on = chips.has(b.dataset.chip); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on) }
  const sc = $('#ai-selchip')
  sc.hidden = !(pendingQuote || aiSt.selAvail); sc.classList.toggle('on', !!pendingQuote); sc.setAttribute('aria-pressed', !!pendingQuote)
  aiQ.placeholder = tabsOnly ? 'Ask about all your tabs' : histOnly ? 'What did I read about...' : 'Ask anything'
  panel.querySelector('.a5-chip[data-chip="history"]').hidden = !!aiSt.incognito
}
function openAI() {
  if (aiOpen) { refreshAI(); aiQ.focus(); return }
  aiOpen = true; panel.classList.add('open')
  aiW.to(AI_W)
  aiShown = S.activeId
  // the selection is read once as the panel opens, so it can be offered as a chip (never sent until you ask)
  refreshAI({ sel: true }).then(() => showConv(true))
  requestAnimationFrame(() => Jelly.kick && Jelly.kick(panel.querySelector('.a5-mark'), 0.9, 0.7))
  setTimeout(() => aiQ.focus(), 120)
}
function closeAI() { aiOpen = false; panel.classList.remove('open'); closeThreads(); closeModels(); aiW.to(0) }
function toggleAI() { aiOpen ? closeAI() : openAI() }

// draws the conversation of the active tab (its nodes are kept on the messages, so switching back is instant)
function showConv(force) {
  if (!aiOpen) return
  const id = S.activeId
  if (!force && id === aiShown && aiLog.childNodes.length) return
  aiShown = id
  const c = convs.get(id)
  aiLog.textContent = ''
  if (!c || !c.msgs.length) aiLog.appendChild(welcomeEl())
  else for (const m of c.msgs) { aiLog.appendChild(msgEl(m)); if (m.role === 'bot') paintMsg(m); if (m.role === 'user') paintUser(m, c) }
  panel.classList.toggle('busy', !!(c && c.busy))
  paintCtx()
  aiLog.scrollTop = aiLog.scrollHeight
  kickReveal()
}
// the empty state: ideas that fit what is in front of you (a page, a video, a shop, an article, or nothing yet)
function welcomeEl() {
  const el = document.createElement('div'); el.className = 'a4-welcome'
  const web = !!aiSt.web, url = String(aiSt.url || ''), title = String(aiSt.title || '')
  const video = /youtube\.com\/watch|youtu\.be\/|vimeo\.com\/\d|\/video/i.test(url)
  const shop = /\b(shop|store|product|cart|buy|price|amazon\.|ebay\.|etsy\.)/i.test(url + ' ' + title)
  const sug = !web
    ? [['tabs', 'tabs', 'Compare all my tabs', 'What they share and how they differ'], ['chat:Help me write a short, friendly email to ', 'pen', 'Help me write', 'Emails, notes, posts'], ['chat:Explain how ', 'sparkle', 'Explain how something works', 'In plain words'], ['history', 'clock', 'What did I read yesterday?', 'Search your history']]
    : video
      ? [['summarize', 'book', 'Summarize this video', 'From its transcript'], ['keypoints', 'layers', 'Key moments', 'The parts that matter'], ['chat:Explain this video like I am new to the topic.', 'sparkle', "Explain like I'm new", 'No jargon'], ['tabs', 'tabs', 'Compare all my tabs', 'Every tab in this space']]
      : shop
        ? [['summarize', 'book', 'Summarize this page', 'The short version'], ['chat:Find the price on this page, and anything that changes it (sizes, shipping, discounts).', 'bag', 'Find the price', 'And what changes it'], ['chat:Is this a good buy? Weigh the pros and cons from this page and say what to check before buying.', 'check', 'Is it a good buy?', 'Pros, cons, what to check'], ['tabs', 'tabs', 'Compare my tabs', 'Side by side']]
        : [['summarize', 'book', 'Summarize this', 'The short version'], ['keypoints', 'layers', 'Key points', 'Five lines'], ['chat:Explain this page like I am new to the topic.', 'sparkle', "Explain like I'm new", 'No jargon'], ['tabs', 'tabs', 'Compare all my tabs', 'Every tab in this space']]
  const where = web ? (video ? 'Ready with this video' : 'Ready with this page') : 'Your assistant'
  el.innerHTML = `<div class="a5-hello"><span class="a5-mark xl" aria-hidden="true"><img src="${esc(markSrc())}" alt="" draggable="false"></span><div class="a4-w-eye">${where}</div><div class="a4-w-t">${web ? 'Hey, what do you want to know?' : 'Hey, how can I help?'}</div>${web && title ? `<div class="a5-w-page"></div>` : ''}</div>
    <div class="a4-sugs">${sug.map(([k, i, t, d], n) => `<button class="a4-sug" data-run="${esc(k)}"${/^(summarize|keypoints|tabs|history)$/.test(k) ? ` data-ai="${k}"` : ''} style="--d:${n * 45}ms"><span>${aiIcon(i)}</span><b>${esc(t)}</b><small>${esc(d)}</small></button>`).join('')}</div>
    <div class="a4-tips"><span><kbd>${K.cmd}</kbd><kbd>K</kbd> then a question</span><span>Select text for quick actions</span></div>`
  const wp = el.querySelector('.a5-w-page'); if (wp) wp.textContent = title
  return el
}

// ---------------------------------------------------------------- messages
function msgEl(m) {
  if (m.el) return m.el
  const el = document.createElement('div')
  el.className = 'ai-msg ' + m.role
  if (m.role === 'user') {
    const t = document.createElement('div'); t.className = 'a4-u'; t.textContent = m.label || m.text; el.appendChild(t)
    if (m.quote) { const q = document.createElement('blockquote'); q.textContent = m.quote.length > 280 ? m.quote.slice(0, 280) + '...' : m.quote; el.appendChild(q) }
    const e = document.createElement('button'); e.type = 'button'; e.className = 'a5-edit'; e.dataset.edit = '1'; e.title = 'Edit this question'; e.setAttribute('aria-label', 'Edit this question'); e.innerHTML = IC5.edit; el.appendChild(e)
  } else if (m.role === 'note') { const p = document.createElement('p'); p.textContent = m.text; el.appendChild(p) }
  else {
    el.dataset.id = m.req || ''
    el.innerHTML = '<div class="a4-md"></div><div class="a4-src"></div><div class="a4-bar"></div><div class="a5-fu"></div>'
    m.md = el.querySelector('.a4-md'); m.shown = m.shown || 0
  }
  m.el = el
  if (aiOpen && !STILL5()) requestAnimationFrame(() => Jelly.kick && Jelly.kick(el, 0.5, 0.4))
  return el
}
const STILL5 = () => (typeof getMotion === 'function' && getMotion() === 'off') || matchMedia('(prefers-reduced-motion: reduce)').matches
// only the last question can be edited, and not while it is being answered
function paintUser(u, c) {
  if (!u.el) return
  const last = c && [...c.msgs].reverse().find(m => m.role === 'user')
  u.el.classList.toggle('editable', !!(c && u === last && !c.busy && !u.solo))
}
function revealTo(m) {
  // a citation marker is shown whole or not at all
  let n = Math.min(m.raw.length, m.shown)
  const a = m.raw.lastIndexOf(MK, n - 1), b = m.raw.lastIndexOf(MK2, n - 1)
  if (a > b) { const e = m.raw.indexOf(MK2, a); n = e < 0 ? a : e + 1 }
  return n
}
// paints a bot message in its current state (thinking, streaming text, answer with actions, stopped, error)
function paintMsg(m) {
  if (!m.el) return
  const el = m.el
  el.classList.toggle('err', m.state === 'error')
  el.classList.toggle('streaming', m.state === 'wait' || m.state === 'stream')
  paintMeta(m)
  paintThink(m)
  if (m.state === 'wait' && !m.raw) { if (!m.md.querySelector('.ai-dots')) { m.md.textContent = ''; m.md._md = null; m.md.innerHTML = '<div class="ai-dots"><i></i><i></i><i></i></div>' } m.md.classList.toggle('a5-hide', !!m.thinking || !!m.think); return }
  m.md.classList.remove('a5-hide')
  if (m.state === 'error') { paintError(m); return }
  if (m.md.querySelector('.ai-dots')) { m.md.textContent = ''; m.md._md = null }
  const n = m.state === 'stream' || m.state === 'wait' ? revealTo(m) : m.raw.length
  mdRender(m.md, m.raw.slice(0, n), m, m.state === 'stream' && !STILL5())
  let caret = m.md.querySelector('.a4-caret')
  if (m.state === 'stream' || (m.state === 'wait' && m.raw)) {
    if (!caret) { caret = document.createElement('i'); caret.className = 'a4-caret' }
    const last = m.md.lastElementChild
    const host = last && last.classList.contains('a4-code') ? last.querySelector('code') : last && (last.lastElementChild && /^(LI)$/.test(last.lastElementChild.tagName) ? last.lastElementChild : last)
    if (host && caret.parentNode !== host) host.appendChild(caret)
    else if (!host && caret.parentNode !== m.md) m.md.appendChild(caret)
    else if (host && host.lastChild !== caret) host.appendChild(caret)
  } else if (caret) caret.remove()
  paintSources(m)
  paintBar(m)
  paintFollow(m)
}
// a quiet line on top: which model answered and what it read (this page, the transcript, tabs, history, the web)
function paintMeta(m) {
  if (!m.el || !m.docs && !m.tierName && m.search == null) return
  let s = m.el.querySelector('.a5-meta')
  if (!s) { s = document.createElement('div'); s.className = 'a5-meta'; m.el.insertBefore(s, m.el.firstChild) }
  const used = []
  const d = m.docs || []
  if (d.some(x => x.kind === 'page')) used.push('this page')
  if (d.some(x => x.kind === 'transcript')) used.push('the transcript')
  const nt = d.filter(x => x.kind === 'tab').length; if (nt) used.push(nt + (nt === 1 ? ' tab' : ' tabs'))
  if (d.some(x => x.kind === 'history')) used.push('your history')
  if (m.searched || m.search) used.push('the web')
  const key = (m.tierName || '') + '|' + used.join(',')
  if (s.dataset.k === key) return
  s.dataset.k = key
  s.innerHTML = `<span class="a5-av"><img class="a5-avi" src="${esc(markSrc())}" alt=""></span><span class="a5-who">Wisp AI</span>${m.tierName ? `<span class="a5-tier">${esc(m.tierName)}</span>` : ''}${used.length ? `<span class="a5-read">Read ${esc(used.length > 1 ? used.slice(0, -1).join(', ') + ' and ' + used.at(-1) : used[0])}</span>` : ''}`
}
// Thinking: a live line while Claude reasons, then "Thought for 4s" that opens to the summary of its reasoning
function paintThink(m) {
  if (!m.el || (!m.thinking && !m.think)) return
  let t = m.el.querySelector('.a5-think')
  if (!t) {
    t = document.createElement('div'); t.className = 'a5-think'
    t.innerHTML = `<button type="button" class="a5-think-h" data-think="1" aria-expanded="false"><span class="a5-think-ic">${AI_IC.spark}</span><b></b><span class="a5-think-p"></span><span class="a5-think-c">${IC5.chev}</span></button><div class="a5-think-b"></div>`
    const meta = m.el.querySelector('.a5-meta'), sg = m.el.querySelector('.a4-searching')
    m.el.insertBefore(t, sg ? sg.nextSibling : meta ? meta.nextSibling : m.el.firstChild)
  }
  const live = !!m.thinking && (m.state === 'wait' || m.state === 'stream')
  t.classList.toggle('live', live)
  const secs = Math.max(1, Math.round(((m.thinkEnd || Date.now()) - (m.thinkAt || Date.now())) / 1000))
  t.querySelector('b').textContent = live ? 'Thinking' : `Thought for ${secs}s`
  const lines = String(m.think || '').trim().split(/\n+/)
  t.querySelector('.a5-think-p').textContent = live ? (lines.at(-1) || '').slice(-120) : ''
  const body = t.querySelector('.a5-think-b')
  if (body.dataset.n !== String((m.think || '').length)) { body.dataset.n = (m.think || '').length; body.textContent = String(m.think || '').trim() || 'Claude thought about this before answering.' }
}
// 4.6.2: a small line while Wisp AI searches the web, which stays as "Searched the web" once the answer starts
function paintSearch(m) {
  if (!m.el) return
  let s = m.el.querySelector('.a4-searching')
  if (!s) { s = document.createElement('div'); s.className = 'a4-searching'; s.innerHTML = `<span class="a4-sg">${ICONS.globe}</span><span class="a4-st"></span>`; const meta = m.el.querySelector('.a5-meta'); m.el.insertBefore(s, meta ? meta.nextSibling : m.el.firstChild) }
  const done = !!m.searched || (m.state !== 'wait' && m.state !== 'stream')
  s.classList.toggle('done', done)
  const what = m.fetch && m.search == null ? (done ? 'Read ' : 'Reading ') + hostOf(m.fetch) : (done ? 'Searched the web' : 'Searching the web') + (m.search ? ' for "' + m.search.slice(0, 80) + '"' : '')
  s.querySelector('.a4-st').textContent = what
}
function paintSources(m) {
  const box = m.el.querySelector('.a4-src')
  const done = m.state !== 'stream' && m.state !== 'wait'
  // web results the answer did not cite by passage still show as its sources
  if (done && !m.cites.length && m.results && m.results.length && m.search != null) m.cites = [...new Map(m.results.map(r => [r.url, r])).values()].slice(0, 5).map((r, i) => ({ n: i + 1, web: true, url: r.url, title: r.title, quote: '' }))
  if (!m.cites.length || !done) { if (box.childNodes.length) box.textContent = ''; return }
  if (box.dataset.n === String(m.cites.length)) return
  box.dataset.n = m.cites.length; box.textContent = ''
  const webs = m.cites.filter(c => c.web)
  const h = document.createElement('div'); h.className = 'a4-src-h'
  const ht = document.createElement('span'); ht.textContent = m.cites.length === 1 ? 'Source' : `${m.cites.length} sources`; h.appendChild(ht)
  if (webs.length > 1) { const o = document.createElement('button'); o.type = 'button'; o.className = 'a5-openall'; o.dataset.act = 'openall'; o.innerHTML = IC5.open + `<span>Open all ${webs.length}</span>`; h.appendChild(o) }
  box.appendChild(h)
  const multi = new Set(m.cites.map(c => c.tabId)).size > 1
  const list = document.createElement('div'); list.className = 'a5-src-list'
  for (const c of m.cites.slice(0, 12)) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'a4-srcq'; b.dataset.n = c.n
    const n = document.createElement('b'); n.textContent = c.n
    const q = document.createElement('span')
    if (c.web) {
      b.classList.add("web"); b.title = c.url; b.dataset.url = c.url
      const f = document.createElement('span'); f.className = 'a5-sfav'; f.innerHTML = favHTML({ url: c.url, favicon: '' })
      q.textContent = c.title || hostOf(c.url); const hh = document.createElement('em'); hh.textContent = hostOf(c.url)
      b.append(n, q, hh, f); list.appendChild(b); continue
    }
    q.textContent = c.quote.length > 150 ? c.quote.slice(0, 150) + '...' : c.quote
    b.append(n, q)
    if (multi && c.title) { const t = document.createElement('em'); t.textContent = c.title; b.appendChild(t) }
    list.appendChild(b)
  }
  box.appendChild(list)
}
function paintBar(m) {
  const bar = m.el.querySelector('.a4-bar')
  const key = m.state + (m.last ? 'L' : '') + (m.write ? 'W' : '') + (m.refused ? 'R' : '') + (m.usage ? 'U' : '')
  if (bar.dataset.k === key) return
  bar.dataset.k = key; bar.textContent = ''
  if (m.state !== 'done' && m.state !== 'stopped') return
  const btn = (k, icon, label, primary) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'a4-act' + (primary ? ' primary' : ''); b.dataset.act = k; b.innerHTML = aiIcon(icon) || IC5[icon] || ''; const s = document.createElement('span'); s.textContent = label; b.appendChild(s); bar.appendChild(b); return b }
  if (m.state === 'stopped') { const s = document.createElement('span'); s.className = 'a4-stopped'; s.textContent = 'Stopped'; bar.appendChild(s) }
  if (m.refused) { const s = document.createElement('span'); s.className = 'a4-stopped'; s.textContent = 'Claude stopped this answer here'; bar.appendChild(s) }
  if (m.write && m.state === 'done') btn('replace', 'replace', 'Replace in page', true)
  if (m.raw) btn('copy', 'copy', 'Copy')
  if (m.last) btn('regen', 'regen', m.state === 'stopped' ? 'Try again' : 'Regenerate')
}
// follow-up questions under the newest answer: one click asks
function paintFollow(m) {
  const box = m.el.querySelector('.a5-fu'); if (!box) return
  const list = m.state === 'done' && m.last && m.followups && m.followups.length ? m.followups : []
  const key = list.join('|')
  if (box.dataset.k === key) return
  box.dataset.k = key; box.textContent = ''
  list.forEach((q, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'a5-fq'; b.dataset.fu = q; b.style.setProperty('--d', (i * 55) + 'ms')
    const s = document.createElement('span'); s.textContent = q; b.innerHTML = IC5.arrow; b.appendChild(s); box.appendChild(b)
  })
}
const ERR_INFO = {
  nokey: ['key', 'Add your Claude key', [['settings', 'Add API key', true]]],
  badkey: ['key', 'Your key was not accepted', [['settings', 'Check your key', true], ['retry', 'Try again']]],
  rate: ['hourglass', 'Slow down a little', [['retry', 'Try again', true]]],
  overloaded: ['hourglass', 'Claude is busy', [['retry', 'Try again', true], ['fast', 'Use Fast']]],
  offline: ['wifi', 'You seem to be offline', [['retry', 'Try again', true]]],
  toolong: ['book', 'That is a lot to read', []],
  refusal: ['shield', 'Claude did not answer', [['retry', 'Ask again']]],
  nopage: ['globe', 'Open a web page first', []],
  other: ['warn', 'Something went wrong', [['retry', 'Try again', true]]],
}
function paintError(m) {
  if (m.md.dataset.err === m.err.kind + m.err.message) return
  const [icon, title, acts] = ERR_INFO[m.err.kind] || ERR_INFO.other
  m.md._md = null; m.md.textContent = ''; m.md.dataset.err = m.err.kind + m.err.message
  const card = document.createElement('div'); card.className = 'a4-err k-' + (ERR_INFO[m.err.kind] ? m.err.kind : 'other')
  card.innerHTML = `<span class="a4-err-ic">${aiIcon(icon)}</span><div class="grow"><b></b><p></p></div>`
  card.querySelector('b').textContent = title
  card.querySelector('p').textContent = m.err.message + (m.err.kind === 'rate' && m.err.retryAfter ? ` Try again in about ${m.err.retryAfter} seconds.` : '')
  const row = document.createElement('div'); row.className = 'a4-err-acts'
  for (const [k, l, p] of acts) { if (k === 'fast' && aiSt.tier === 'fast') continue; const b = document.createElement('button'); b.type = 'button'; b.className = 'a4-act' + (p ? ' primary' : ''); b.dataset.act = k; b.textContent = l; row.appendChild(b) }
  if (row.childNodes.length) card.querySelector('.grow').appendChild(row)
  m.md.appendChild(card)
  m.el.querySelector('.a4-bar').textContent = ''; m.el.querySelector('.a4-bar').dataset.k = ''
}

// one loop for every streaming answer on screen: it reveals text a frame at a time and ends when all is shown. Every
// streamed event only marks its message dirty; the DOM is touched once per frame.
let revealing = false
const dirty = new Set()
function kickReveal() { if (!revealing) { revealing = true; requestAnimationFrame(revealTick) } }
function revealTick() {
  let more = false
  for (const m of reqs.values()) {
    if (!onScreen(m)) continue
    if (m.state === 'wait' && !m.raw) { if (dirty.delete(m)) paintMsg(m); continue }
    const behind = m.raw.length - m.shown
    if (behind > 0) {
      m.shown += Math.max(3, Math.ceil(behind / 7))
      paintMsg(m); dirty.delete(m)
      stick()
      if (m.shown < m.raw.length) more = true
    }
  }
  for (const m of dirty) { if (onScreen(m)) paintMsg(m) } dirty.clear()
  for (const m of finishing) { if (onScreen(m) && m.shown < m.raw.length) { m.shown += Math.max(4, Math.ceil((m.raw.length - m.shown) / 5)); paintMsg(m); stick(); more = true } else { finishing.delete(m); paintMsg(m); stick() } }
  if (more) requestAnimationFrame(revealTick); else revealing = false
}
const markDirty = m => { dirty.add(m); if (onScreen(m)) kickReveal() }
const finishing = new Set()
// only answers someone can see are drawn: a closed panel costs nothing, and catches up when it opens
const onScreen = m => !!(m.el && m.el.isConnected && (cmdAI && cmdAI.m === m ? overlayOpen === 'cmd' : aiOpen))
function stick() {
  // follow the answer while the reader is at the bottom; leave them be if they scrolled up to read
  const log = aiLog
  if (log.scrollHeight - log.scrollTop - log.clientHeight < 90) log.scrollTop = log.scrollHeight
}

// ---------------------------------------------------------------- asking
function history(c, before) {
  const out = []
  for (const m of c.msgs) {
    if (m === before) break
    if (m.role === 'user' && !m.solo && m.prompt && m.answer && m.answer.state === 'done' && m.answer.raw) out.push({ role: 'user', content: m.prompt }, { role: 'assistant', content: mdClean(m.answer.raw) })
  }
  return out.slice(-16)
}
async function aiRun(mode, text, opts = {}) {
  if (!aiOpen) openAI()
  const st = await refreshAI(mode === 'explain' && !text ? { sel: true } : null)
  if (!st.ready) return
  if (mode === 'explain' && !text) text = st.sel
  const tabId = opts.tabId != null && S.tabs.some(t => t.id === opts.tabId) ? opts.tabId : st.tabId
  if (mode === 'ask') { setQuote(text); aiQ.focus(); return }
  if (mode === 'explain' && !text) { note(tabId, 'Highlight some text on the page first, then press Explain selection, or use the bubble that appears over your selection.'); return }
  let c = convFor(tabId)
  if (mode === 'tabs' && c.ctx && c.ctx !== 'tabs' && !chipsOf(c).has('tabs')) c = convFor(tabId, true)
  else if (mode === 'history' && c.ctx && c.ctx !== 'history' && !chipsOf(c).has('history')) c = convFor(tabId, true)
  else if ((c.ctx === 'tabs' || c.ctx === 'history') && PAGE_MODES.has(mode)) c = convFor(tabId, true)
  // Ask your history with no question yet: the chat turns to your history and waits for one
  if (mode === 'history' && !String(text || '').trim()) { c.ctx = 'history'; c.chips = null; paintCtx(); aiQ.focus(); return }
  if (c.noPage && PAGE_MODES.has(mode)) { c = convFor(tabId, true) }
  if (!c.ctx) c.ctx = mode === 'tabs' ? 'tabs' : mode === 'history' ? 'history' : TOOL.has(mode) ? (st.web ? 'page' : 'none') : st.web && !c.noPage ? 'page' : 'none'
  if (c.busy) api.do('aiStop', c.busy)
  let shown = mode === 'chat' ? text : LABELS[mode] || text, quote = ''
  if (['explain', 'define', 'rewrite', 'translate'].includes(mode) || TOOL.has(mode)) quote = text
  if (mode === 'chat' && opts.quote) { quote = opts.quote; text = `About this passage from the page:\n<passage>\n${opts.quote.slice(0, 6000)}\n</passage>\n\n${text}` ; shown = opts.shown || shown }
  if ((mode === 'tabs' || mode === 'history') && text) shown = text
  const u = { role: 'user', mode, text, label: shown, quote, tabId, solo: TOOL.has(mode), write: !!opts.write || TOOL.has(mode) }
  c.msgs.push(u)
  send(c, u)
}
// the question typed in the box (or a follow-up clicked): asked in the context the chips say
function askText(q, quote) {
  const cur = convs.get(S.activeId)
  const ch = chipsOf(cur)
  const mode = ch.size === 1 && ch.has('tabs') ? 'tabs' : ch.size === 1 && ch.has('history') ? 'history' : 'chat'
  return aiRun(mode, q, quote ? { quote, shown: q } : {})
}
function send(c, u, bot) {
  for (const m of c.msgs) m.last = false
  const id = 'r' + (++aiSeq)
  const b = bot || { role: 'bot' }
  if (b.el) { for (const x of b.el.querySelectorAll('.a4-searching, .a5-think, .a5-meta')) x.remove() }
  const tier = aiSt.tier && aiSt.tier !== 'auto' ? aiSt.tier : AI_QUICK.has(u.mode) ? 'fast' : 'smart'
  Object.assign(b, { search: undefined, fetch: undefined, searched: false, results: null, req: id, raw: '', shown: 0, cites: [], state: 'wait', err: null, last: true, write: u.write, user: u, tabId: u.tabId, think: '', thinking: false, thinkAt: 0, thinkEnd: 0, followups: null, refused: false, docs: null, tierName: tierName(tier), usage: null })
  if (b.md) { b.md._md = null; b.md.textContent = ''; b.md.dataset.err = '' ; b.el.querySelector('.a4-src').dataset.n = '' }
  if (b.el) b.el.dataset.id = id
  if (!bot) c.msgs.push(b)
  u.answer = b
  reqs.set(id, b); c.busy = id
  if (aiOpen && aiShown === c.tabId) {
    const w = aiLog.querySelector('.a4-welcome'); if (w) w.remove()
    if (!u.el || !u.el.isConnected) aiLog.appendChild(msgEl(u))
    if (!b.el || !b.el.isConnected) aiLog.appendChild(msgEl(b))
    paintMsg(b); panel.classList.add('busy'); paintCtx()
    aiLog.scrollTop = aiLog.scrollHeight
  }
  for (const m of c.msgs) { if (m.role === 'bot' && m !== b && m.el) { paintBar(m); paintFollow(m) } if (m.role === 'user') paintUser(m, c) }
  const ctxs = u.solo ? [] : [...chipsOf(c)]
  api.do('aiAsk', { id, conv: c.id, tabId: u.tabId, mode: u.mode, text: u.text, ctx: c.ctx, ctxs, history: u.solo ? [] : history(c, u) })
}
function note(tabId, text) {
  const c = convFor(tabId), m = { role: 'note', text }
  c.msgs.push(m)
  if (aiOpen && aiShown === tabId) { const w = aiLog.querySelector('.a4-welcome'); if (w) w.remove(); aiLog.appendChild(msgEl(m)); aiLog.scrollTop = aiLog.scrollHeight }
}
function convOfReq(id) { for (const c of convs.values()) if (c.busy === id || c.msgs.some(m => m.req === id)) return c; return null }
api.on('ai', ev => {
  const m = reqs.get(ev.id)
  if (!m) return
  if (ev.start) { m.docs = ev.docs; if (ev.tierName) m.tierName = ev.tierName; markDirty(m); return }
  if (ev.thinkStart) { m.thinking = true; if (!m.thinkAt) m.thinkAt = Date.now(); markDirty(m); return }
  if (ev.thinking) { m.thinking = true; if (!m.thinkAt) m.thinkAt = Date.now(); m.think = (m.think || '') + ev.thinking; markDirty(m); return }
  if (ev.thinkEnd) { m.thinking = false; m.thinkEnd = Date.now(); markDirty(m); return }
  if (ev.continuing) return
  if (ev.searching != null) { m.search = ev.searching || m.search || ''; paintSearch(m); markDirty(m); return }
  if (ev.fetching != null) { m.fetch = ev.fetching || m.fetch || ''; paintSearch(m); return }
  if (ev.results) { m.results = (m.results || []).concat(ev.results); return }
  if (ev.delta && (m.search != null || m.fetch) && !m.searched) { m.searched = true; paintSearch(m) }
  if (ev.delta) { if (m.thinking) { m.thinking = false; m.thinkEnd = Date.now() } m.raw += ev.delta.replace(/[]/g, ''); if (m.state === 'wait') m.state = 'stream'; if (onScreen(m)) kickReveal(); return }
  if (ev.cite) {
    if (!m.cites.some(c => c.n === ev.cite.n)) m.cites.push(ev.cite)
    // the marker goes right after the text it backs, before any spaces, so the number never wraps onto a line alone
    const tail = m.raw.match(/\s*$/)[0]
    m.raw = m.raw.slice(0, m.raw.length - tail.length) + MK + ev.cite.n + MK2 + tail
    return
  }
  if (ev.done || ev.error) {
    const c = convOfReq(ev.id)
    if (c && c.busy === ev.id) c.busy = null
    if (m.thinking) { m.thinking = false; m.thinkEnd = Date.now() }
    if (ev.error) { m.state = 'error'; m.err = { kind: ev.kind || 'other', message: ev.error, retryAfter: ev.retryAfter } }
    else if (ev.stopped) m.state = 'stopped'
    else { m.state = 'done'; if (m.user && ev.prompt) m.user.prompt = ev.prompt; m.followups = ev.followups || []; m.refused = !!ev.refused; m.usage = ev.usage || null }
    reqs.delete(ev.id)
    if (m.search != null || m.fetch) { m.searched = true; paintSearch(m) }
    if (m.onDone) m.onDone(m)
    if (c && aiOpen && aiShown === c.tabId) panel.classList.remove('busy')
    if (c) for (const x of c.msgs) if (x.role === 'user') paintUser(x, c)
    if (onScreen(m)) {
      if (m.state !== 'error' && m.shown < m.raw.length) { finishing.add(m); kickReveal() } else paintMsg(m)
      stick()
    }
    if (c && m.state !== 'error') saveThread(c)
  }
})

// ---------------------------------------------------------------- saved chats (on this device; private windows keep nothing)
function saveThread(c) {
  if (aiSt.incognito || (typeof S !== 'undefined' && S.incognito)) return
  const msgs = []
  for (const m of c.msgs) {
    if (m.role === 'user') msgs.push({ role: 'user', text: m.text, label: m.label, quote: m.quote, mode: m.mode, prompt: m.prompt || '' })
    else if (m.role === 'bot' && (m.state === 'done' || m.state === 'stopped') && m.raw) msgs.push({ role: 'bot', raw: m.raw, cites: m.cites, followups: m.followups || [], think: m.think || '', state: m.state })
  }
  if (!msgs.some(m => m.role === 'bot')) return
  const first = c.msgs.find(m => m.role === 'user')
  const t = (typeof S !== 'undefined' && S.tabs.find(x => x.id === c.tabId)) || {}
  api.do('aiThreadSave', { id: c.tid, title: String((first && (first.label || first.text)) || 'Chat').slice(0, 160), url: t.url || '', host: hostOf(t.url || ''), tier: aiSt.tier || '', msgs })
}
const ago = at => { const s = Math.max(1, (Date.now() - at) / 1000); return s < 60 ? 'Just now' : s < 3600 ? Math.round(s / 60) + ' min ago' : s < 86400 ? Math.round(s / 3600) + ' h ago' : s < 86400 * 7 ? Math.round(s / 86400) + ' d ago' : new Date(at).toLocaleDateString() }
let threadsOpen = false
async function openThreads(q) {
  const box = $('#ai-threads')
  if (!threadsOpen) {
    threadsOpen = true; box.hidden = false; panel.classList.add('threads')
    box.innerHTML = `<div class="a5-th-head"><b>Saved chats</b><span class="grow"></span><button type="button" class="a5-th-clear" data-th="clear">Clear all</button><button type="button" class="a4-ib sm" data-th="close" title="Back to the chat">${ICONS.close}</button></div>
      <label class="a5-th-search">${ICONS.search}<input type="search" id="ai-th-q" placeholder="Search your chats" spellcheck="false"></label><div class="a5-th-list" id="ai-th-list"></div>
      <div class="a5-th-note">${ICONS.lock}<span>Saved only on this device. Chats in private windows are never saved.</span></div>`
    if (!STILL5()) box.animate([{ opacity: 0, transform: 'translateY(10px) scale(.985)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.3,1.3,.5,1)' })
    setTimeout(() => { const i = $('#ai-th-q'); if (i) i.focus() }, 60)
  }
  const list = aiSt.incognito ? [] : (await api.do('aiThreads', q || '').catch(() => [])) || []
  const el = $('#ai-th-list'); if (!el) return
  el.textContent = ''
  if (!list.length) { const e = document.createElement('div'); e.className = 'a5-th-empty'; e.textContent = aiSt.incognito ? 'This is a private window: chats here are never saved.' : q ? 'No chats match.' : 'Your chats appear here once Wisp AI has answered.'; el.appendChild(e); return }
  list.forEach((t, i) => {
    const row = document.createElement('div'); row.className = 'a5-th'; row.dataset.id = t.id; row.tabIndex = 0; row.style.setProperty('--d', Math.min(i, 8) * 30 + 'ms')
    row.innerHTML = `<span class="a5-th-fav">${t.url ? favHTML({ url: t.url, favicon: '' }) : IC5.chats}</span><div class="grow"><b></b><p></p></div><em></em><button type="button" class="a5-th-del" data-th="del" title="Delete this chat">${ICONS.close}</button>`
    row.querySelector('b').textContent = t.title; row.querySelector('p').textContent = mdClean(t.last || '').replace(/[#*_`>|]/g, '').trim() || (t.host || '')
    row.querySelector('em').textContent = ago(t.at)
    el.appendChild(row)
  })
}
function closeThreads() { if (!threadsOpen) return; threadsOpen = false; const box = $('#ai-threads'); box.hidden = true; box.textContent = ''; panel.classList.remove('threads') }
async function loadThread(id) {
  const t = await api.do('aiThreadGet', id).catch(() => null)
  if (!t) return
  const c = convFor(S.activeId, true)
  c.tid = t.id; c.ctx = 'none'; c.chips = new Set(); c.noPage = true
  let u = null
  for (const x of t.msgs) {
    if (x.role === 'user') { u = { role: 'user', mode: x.mode || 'chat', text: x.text, label: x.label || x.text, quote: x.quote, prompt: x.prompt || x.text, tabId: c.tabId, solo: TOOL.has(x.mode) }; c.msgs.push(u) }
    else if (x.role === 'bot') { const b = { role: 'bot', raw: x.raw, shown: x.raw.length, cites: x.cites || [], followups: x.followups || [], think: x.think || '', thinkAt: 1, thinkEnd: 1, state: x.state || 'done', last: false, user: u, tabId: c.tabId }; if (u) u.answer = b; c.msgs.push(b) }
  }
  const lastBot = [...c.msgs].reverse().find(m => m.role === 'bot'); if (lastBot) lastBot.last = true
  closeThreads(); showConv(true)
}
$('#ai-threads').addEventListener('click', e => {
  const b = e.target.closest('[data-th]')
  if (b) {
    const k = b.dataset.th
    if (k === 'close') closeThreads()
    else if (k === 'clear') { api.do('aiThreadsClear').then(() => openThreads()) }
    else if (k === 'del') { const row = b.closest('.a5-th'); api.do('aiThreadDel', row.dataset.id).then(() => { if (STILL5()) row.remove(); else row.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateX(14px)' }], { duration: 220 }).onfinish = () => row.remove() }) }
    return
  }
  const row = e.target.closest('.a5-th'); if (row) loadThread(row.dataset.id)
})
$('#ai-threads').addEventListener('input', e => { if (e.target.id === 'ai-th-q') openThreads(e.target.value) })
$('#ai-threads').addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); closeThreads(); aiQ.focus() } else if (e.key === 'Enter' && e.target.classList.contains('a5-th')) loadThread(e.target.dataset.id) })
$('#ai-threads-btn').onclick = () => threadsOpen ? closeThreads() : openThreads()

// ---------------------------------------------------------------- the model picker
function closeModels() { const m = $('#ai-models'); if (m) { m.hidden = true; m.textContent = '' } }
$('#ai-model').onclick = e => {
  e.preventDefault()
  const box = $('#ai-models')
  if (!box.hidden) { closeModels(); return }
  const cur = aiSt.tier || 'auto'
  box.innerHTML = TIERS.map(([v, l, d]) => `<button type="button" role="menuitemradio" aria-checked="${v === cur}" class="a5-mi${v === cur ? ' on' : ''}" data-tier="${v}"><b>${esc(l)}</b><small>${esc(d)}</small><span class="a5-mi-ck">${ICONS.check}</span></button>`).join('')
  box.hidden = false
  if (!STILL5()) box.animate([{ opacity: 0, transform: 'translateY(6px) scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.3,1.35,.5,1)' })
}
$('#ai-models').addEventListener('click', e => {
  const b = e.target.closest('[data-tier]'); if (!b) return
  const v = b.dataset.tier
  api.do('setSetting', 'aiModel', v); aiSt.tier = v; aiSt.tierName = tierName(v)
  $('#ai-tier').textContent = tierName(v); $('#ai-model-t').textContent = tierName(v)
  closeModels(); aiQ.focus()
  Jelly.kick && Jelly.kick($('#ai-model'), 0.5, 0.3)
})
document.addEventListener('pointerdown', e => { if (!e.target.closest('#ai-models, #ai-model')) closeModels() }, true)

// ---------------------------------------------------------------- panel events
function setQuote(t) {
  pendingQuote = String(t || '').trim()
  $('#ai-quote').hidden = !pendingQuote
  $('#ai-quote-t').textContent = pendingQuote.length > 220 ? pendingQuote.slice(0, 220) + '...' : pendingQuote
  if (pendingQuote) requestAnimationFrame(() => Jelly.kick && Jelly.kick($('#ai-quote'), 0.6, 0.4))
  paintCtx()
}
$('#ai-quote-x').onclick = () => setQuote('')
let editing = null
function startEdit(u) {
  editing = u
  aiQ.value = u.quote && u.mode === 'chat' ? u.label : (u.mode === 'chat' || u.mode === 'tabs' || u.mode === 'history' ? u.text : u.label)
  if (u.quote && u.mode === 'chat') setQuote(u.quote)
  $('#ai-editing').hidden = false; panel.classList.add('typing')
  aiQ.dispatchEvent(new Event('input')); aiQ.focus(); aiQ.setSelectionRange(aiQ.value.length, aiQ.value.length)
}
function endEdit() { editing = null; $('#ai-editing').hidden = true }
$('#ai-edit-x').onclick = () => { endEdit(); aiQ.value = ''; aiQ.dispatchEvent(new Event('input')); aiQ.focus() }
$('#ai-form').addEventListener('submit', e => {
  e.preventDefault()
  const c = convs.get(S.activeId)
  if (c && c.busy && !aiQ.value.trim()) { api.do('aiStop', c.busy); return }
  const q = aiQ.value.trim(); if (!q) return
  aiQ.value = ''; aiQ.style.height = ''; panel.classList.remove('typing')
  const quote = pendingQuote; setQuote('')
  // an edited question replaces the old one and everything after it
  if (editing && c && c.msgs.includes(editing)) {
    const at = c.msgs.indexOf(editing)
    for (const m of c.msgs.splice(at)) { if (m.req && reqs.has(m.req)) api.do('aiStop', m.req); if (m.el) m.el.remove() }
  }
  endEdit()
  askText(q, quote)
})
aiQ.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('#ai-form').requestSubmit() } else if (e.key === 'Escape') { if (editing) { $('#ai-edit-x').click(); return } closeAI() } else if (e.key === 'ArrowUp' && !aiQ.value) { const c = convs.get(S.activeId); const u = c && [...c.msgs].reverse().find(m => m.role === 'user'); if (u && !c.busy && !u.solo) { e.preventDefault(); startEdit(u) } } })
aiQ.addEventListener('input', () => { aiQ.style.height = ''; aiQ.style.height = Math.min(160, aiQ.scrollHeight) + 'px'; panel.classList.toggle('typing', !!aiQ.value.trim()) })
$('#ai-send').addEventListener('click', e => { const c = convs.get(S.activeId); if (c && c.busy && !aiQ.value.trim()) { e.preventDefault(); api.do('aiStop', c.busy) } })
$('#ai-ctxrow').addEventListener('click', e => {
  if (e.target.closest('#ai-ctx-x')) return
  const b = e.target.closest('.a5-chip[data-chip]'); if (!b) return
  const k = b.dataset.chip
  if (k === 'sel') { if (pendingQuote) setQuote(''); else if (aiSt.selAvail) setQuote(aiSt.selAvail); aiQ.focus(); return }
  if (k === 'page' && b.id === 'ai-ctx') return
  toggleChip(k)
})
$('#ai-close').onclick = closeAI
$('#ai-ctx-x').onclick = e => { e.stopPropagation(); toggleChip('page', false) }
$('#ai-clear').onclick = () => { const id = S.activeId; convFor(id, true); setQuote(''); endEdit(); closeThreads(); showConv(true); aiQ.focus() }
$('#ai-addkey').onclick = () => api.do('openPage', 'settings/ai')
$('#ai-console').onclick = () => api.do('navigate', 'https://console.anthropic.com/settings/keys', true)
aiLog.addEventListener('click', e => {
  const sug = e.target.closest('.a4-sug')
  if (sug) { const r = sug.dataset.run; if (r.startsWith('chat:')) { aiQ.value = r.slice(5); aiQ.focus(); aiQ.setSelectionRange(aiQ.value.length, aiQ.value.length); aiQ.dispatchEvent(new Event('input')); if (/[.?]$/.test(aiQ.value)) $('#ai-form').requestSubmit() } else aiRun(r); return }
  const c = convs.get(S.activeId)
  const ed = e.target.closest('[data-edit]')
  if (ed) { const u = c && c.msgs.find(x => x.el === ed.closest('.ai-msg.user')); if (u && !c.busy) startEdit(u); return }
  const msgEl_ = e.target.closest('.ai-msg.bot')
  const m = c && msgEl_ ? c.msgs.find(x => x.el === msgEl_) : null
  handleMsgClick(e, m, c)
})
function handleMsgClick(e, m, c) {
  const link = e.target.closest('a.a4-link')
  if (link) { e.preventDefault(); if (/^https?:/.test(link.dataset.url || '')) api.do('navigate', link.dataset.url, true); return true }
  if (!m) return false
  const th = e.target.closest('[data-think]')
  if (th) { const box = th.parentElement; const open = !box.classList.contains('open'); box.classList.toggle('open', open); th.setAttribute('aria-expanded', open); return true }
  const fu = e.target.closest('[data-fu]')
  if (fu) { const q = fu.dataset.fu; if (!c && typeof cmdAI !== 'undefined' && cmdAI) { cmdToPanel(); setTimeout(() => askText(q), 60) } else askText(q); return true }
  const cp = e.target.closest('[data-copy]')
  if (cp) { const code = cp.closest('.a4-code').querySelector('code').textContent; api.do('copyText', code); flash(cp, 'Copied'); return true }
  const cite = e.target.closest('.a4-cite, .a4-srcq')
  if (cite) {
    const q = m.cites.find(x => x.n === +cite.dataset.n)
    if (q && q.web) { if (/^https?:/.test(q.url)) api.do('navigate', q.url, true); return true }
    if (q) { cite.classList.add('hit'); api.do('aiCite', { tabId: q.tabId, quote: q.quote }).then(r => { cite.classList.remove('hit'); if (r && !r.found) toast(r.gone ? 'That tab is closed' : 'Could not find that passage on the page') }) }
    return true
  }
  const act = e.target.closest('[data-act]')
  if (!act) return false
  const k = act.dataset.act
  if (k === 'copy') { api.do('copyText', mdClean(m.raw)); flash(act, 'Copied') }
  else if (k === 'openall') { const urls = m.cites.filter(x => x.web).map(x => x.url); api.do('aiOpenLinks', urls).then(n => toast(n ? `Opened ${n} ${n === 1 ? 'source' : 'sources'} in new tabs` : 'Nothing to open')) }
  else if (k === 'replace') { api.do('aiReplace', { tabId: m.tabId, text: mdClean(m.raw).trim() }).then(ok => toast(ok ? 'Replaced in the page' : 'That field is gone')) }
  else if (k === 'settings') api.do('openPage', 'settings/ai')
  else if (k === 'fast') { api.do('setSetting', 'aiModel', 'fast'); aiSt.tier = 'fast'; if (c && m.user) send(c, m.user, m) }
  else if ((k === 'regen' || k === 'retry') && c && m.user) send(c, m.user, m)
  return true
}
function flash(b, label) {
  const s = b.querySelector('span'); if (!s) return
  const was = s.textContent; s.textContent = label; b.classList.add('ok')
  Jelly.kick && Jelly.kick(b, 0.6, 0.4)
  setTimeout(() => { s.textContent = was; b.classList.remove('ok') }, 1300)
}
// tabs: show the conversation of the tab in front, forget the ones of tabs that closed (a tab in another space is
// still open: its chat, and an answer still arriving for it, stay)
api.on('state', s => {
  if (convs.size) { const live = new Set(s.allIds || s.tabs.map(t => t.id)); for (const id of convs.keys()) if (!live.has(id)) convs.delete(id) }
  if (aiOpen && s.activeId !== aiShown) { closeThreads(); refreshAI().then(() => showConv()) }
})
// a live interface refresh never reloads the chrome under a chat that is answering or open
window.__aiBusy = () => reqs.size > 0 || aiOpen

// legacy helper kept for older tests: adds a static bubble (never used with model text)
function aiBubble(role, html) {
  const el = document.createElement('div'); el.className = 'ai-msg ' + role; el.innerHTML = html
  const w = aiLog.querySelector('.a4-welcome'); if (w) w.remove()
  aiLog.appendChild(el); aiLog.scrollTop = aiLog.scrollHeight
  return el
}

// ---------------------------------------------------------------- the command bar: questions and actions
const AI_Q = /^(what|why|how|who|whom|when|where|which|whats|what's|is|are|can|could|should|would|does|do|did|will|explain|summari[sz]e|tell me|compare|write|draft|translate|define|give me|help me)\b/i
const AI_ACT = /^(close|group|open|reopen|mute|unmute|pin|unpin|switch to|go to|organi[sz]e|sort)\b.*\b(tabs?|pages?|sites?|windows?|youtube|github|videos?|articles?|ones?)\b/i
// Ask your history: the panel opens on your history (with a question, it is asked at once)
function aiHistory(q) { openAI(); aiRun('history', q || '') }
const AI_HIST = /\b(yesterday|last (week|night|month)|earlier today|this morning|days? ago|did i (read|see|visit|watch|look)|i (read|saw|visited|watched|was reading)|my history|that (page|article|site|video) (about|on|with))\b/i
function aiCmdRows(qq, out) {
  const q = qq.trim(); if (q.length < 4) return
  if (AI_HIST.test(q) && q.split(/\s+/).length >= 3) { out.unshift({ sec: '', icon: `<span class="a4-ri">${ICONS.history}</span>`, title: q, sub: '  Ask your history', key: 'Ask', ai: true, go: () => { closeCmd(true); aiHistory(q) } }); return }
  const words = q.split(/\s+/).length
  if (AI_ACT.test(q) && words >= 2) { out.unshift({ sec: '', icon: `<span class="a4-ri">${AI_IC.spark}</span>`, title: q, sub: '  Do it with Wisp AI', key: 'AI', ai: true, go: () => cmdPlan(q) }); return }
  const qy = /\?\s*$/.test(q) || (AI_Q.test(q) && words >= 3) || words >= 7
  if (!qy) return
  const row = { sec: '', icon: `<span class="a4-ri">${AI_IC.spark}</span>`, title: q, sub: '  Ask Wisp AI', key: 'Ask', ai: true, go: () => cmdAsk(q) }
  if (/\?\s*$/.test(q)) out.unshift(row); else out.splice(Math.min(1, out.length), 0, row)
}
let cmdAI = null   // { kind, m?, token? }
const aiCmdBusy = () => !!cmdAI
function cmdAIBox() {
  let box = $('#cmd-ai')
  if (!box) { box = document.createElement('div'); box.id = 'cmd-ai'; box.className = 'a4k'; $('#cmdbar').insertBefore(box, $('#cmdbar .cmdfoot')) }
  return box
}
function cmdAIEnd() {
  if (!cmdAI) return
  if (cmdAI.m && cmdAI.m.req && reqs.has(cmdAI.m.req)) api.do('aiStop', cmdAI.m.req)
  cmdAI = null
  $('#cmdbar').classList.remove('aimode')
  const b = $('#cmd-ai'); if (b) b.textContent = ''
}
function cmdHead(kind, q) {
  return `<div class="a4k-head"><span class="a5-kmark"><img class="a5-avi" src="${esc(markSrc())}" alt=""></span><div class="grow"><div class="a4k-eye">${kind}</div><div class="a4k-q"></div></div></div>`
}
async function cmdAsk(q) {
  const st = await refreshAI()
  if (!st.ready) { closeCmd(true); openAI(); return }
  cmdAIEnd()
  const box = cmdAIBox(); $('#cmdbar').classList.add('aimode')
  box.innerHTML = cmdHead('Wisp AI') + '<div class="ai-msg bot a4k-ans"><div class="a4-md"></div><div class="a4-src"></div><div class="a4-bar"></div></div><div class="a4k-bar"><button class="a4-act primary" data-k="panel">' + AI_IC.enter + '<span>Continue in panel</span></button><button class="a4-act" data-k="copy">' + AI_IC.copy + '<span>Copy</span></button><button class="a4-act" data-k="stop">' + AI_IC.stop + '<span>Stop</span></button></div>'
  box.querySelector('.a4k-q').textContent = q
  const el = box.querySelector('.a4k-ans')
  const id = 'r' + (++aiSeq)
  const page = st.web && /\b(this|the) (page|article|site|post|story|video|doc|document|thread|paper)\b|\bhere\b|summari[sz]e|tl;?dr/i.test(q)
  const u = { role: 'user', mode: 'chat', text: q, label: q, tabId: st.tabId }
  const m = { role: 'bot', req: id, raw: '', shown: 0, cites: [], state: 'wait', el, md: el.firstChild, user: u, tabId: st.tabId, ctx: page ? 'page' : 'none', conv: 'k' + id }
  u.answer = m
  cmdAI = { kind: 'ask', m, q }
  reqs.set(id, m); paintMsg(m)
  m.onDone = mm => { const s = box.querySelector('[data-k="stop"]'); if (s) s.remove(); if (mm.user && mm.state === 'done') mm.user.prompt = mm.user.prompt || q }
  results = [{ go: () => cmdToPanel() }]; sel = 0
  api.do('aiAsk', { id, conv: m.conv, tabId: st.tabId, mode: 'chat', text: q, ctx: m.ctx, history: [] })
}
// the command bar answer moves into the tab's chat, so it can be followed up
function cmdToPanel() {
  if (!cmdAI || cmdAI.kind !== 'ask') return
  const m = cmdAI.m, u = m.user
  const c = convFor(u.tabId, true)
  c.ctx = m.ctx; c.id = m.conv
  const el = m.el; m.el = null; m.md = null
  c.msgs.push(u, m); m.last = true
  if (reqs.has(m.req)) c.busy = m.req
  el.remove()
  cmdAI = null
  closeCmd(true)
  openAI(); showConv(true)
}
async function cmdPlan(q) {
  const st = await refreshAI()
  if (!st.ready) { closeCmd(true); openAI(); return }
  cmdAIEnd()
  const box = cmdAIBox(); $('#cmdbar').classList.add('aimode')
  box.innerHTML = cmdHead('Wisp AI action') + '<div class="a4k-plan"><div class="ai-dots"><i></i><i></i><i></i></div><span class="a4k-wait">Working out what to do</span></div>'
  box.querySelector('.a4k-q').textContent = q
  const my = cmdAI = { kind: 'plan', q }
  results = []; sel = 0
  const p = await api.do('aiPlan', { q })
  if (cmdAI !== my) return
  const plan = box.querySelector('.a4k-plan'); plan.textContent = ''
  if (!p || p.error) {
    const fake = { el: document.createElement('div'), err: { kind: (p && p.kind) || 'other', message: (p && p.error) || 'Wisp AI could not do that.' } }
    fake.md = fake.el; fake.el.innerHTML = ''
    const [icon, title] = ERR_INFO[fake.err.kind] || ERR_INFO.other
    plan.innerHTML = `<div class="a4-err k-${esc(fake.err.kind)}"><span class="a4-err-ic">${aiIcon(icon)}</span><div class="grow"><b>${esc(title)}</b><p></p></div></div>`
    plan.querySelector('p').textContent = fake.err.message
    return
  }
  my.token = p.token
  const reply = document.createElement('div'); reply.className = 'a4k-reply'; reply.textContent = p.reply || (p.steps.length ? 'Here is the plan.' : 'Nothing to do.')
  plan.appendChild(reply)
  const VERB = { close: 'Close', group: 'Group', open: 'Open', switch: 'Go to', mute: 'Mute', unmute: 'Unmute', pin: 'Pin', unpin: 'Unpin' }
  for (const s of p.steps) {
    const row = document.createElement('div'); row.className = 'a4k-step s-' + s.do
    const n = (s.tabs || []).length || (s.urls || []).length
    const h = document.createElement('div'); h.className = 'a4k-step-h'
    h.innerHTML = `<span class="a4k-verb">${esc(VERB[s.do] || s.do)}</span>`
    const t = document.createElement('span'); t.textContent = s.do === 'group' ? `${n} tab${n > 1 ? 's' : ''} as ${s.name}` : s.do === 'open' ? `${n} page${n > 1 ? 's' : ''}` : `${n} tab${n > 1 ? 's' : ''}`
    h.appendChild(t)
    if (s.do === 'group') { const d = document.createElement('i'); d.className = 'a4k-dot'; d.style.background = GROUP_COLORS[s.color] || GROUP_COLORS.pink; h.prepend(d) }
    row.appendChild(h)
    const list = document.createElement('div'); list.className = 'a4k-items'
    for (const x of (s.tabs || []).concat(s.urls || []).slice(0, 6)) {
      const it = document.createElement('div'); it.className = 'a4k-item'
      it.innerHTML = favHTML({ url: x.url, favicon: x.favicon || '' })
      const tt = document.createElement('span'); tt.textContent = x.title || hostOf(x.url); it.appendChild(tt)
      const hh = document.createElement('em'); hh.textContent = hostOf(x.url); it.appendChild(hh)
      list.appendChild(it)
    }
    if (n > 6) { const more = document.createElement('div'); more.className = 'a4k-more'; more.textContent = `and ${n - 6} more`; list.appendChild(more) }
    row.appendChild(list); plan.appendChild(row)
  }
  if (p.steps.length) {
    const bar = document.createElement('div'); bar.className = 'a4k-bar'
    bar.innerHTML = `<button class="a4-act primary" data-k="do">${AI_IC.enter}<span>Do it</span></button><button class="a4-act" data-k="cancel"><span>Cancel</span></button>`
    plan.appendChild(bar)
    results = [{ go: () => cmdDo() }]; sel = 0
  }
  novaStagger(plan.children, { step: 45, y: 6 })
}
async function cmdDo() {
  if (!cmdAI || !cmdAI.token) return
  const token = cmdAI.token; cmdAI = null
  const r = await api.do('aiAct', token)
  closeCmd(true)
  toast(r && r.done ? 'Done' : 'Nothing changed')
}
document.addEventListener('click', e => {
  const box = e.target.closest('#cmd-ai'); if (!box || !cmdAI) return
  const b = e.target.closest('[data-k]')
  if (b) {
    const k = b.dataset.k
    if (k === 'panel') cmdToPanel()
    else if (k === 'copy' && cmdAI.m) { api.do('copyText', mdClean(cmdAI.m.raw)); flash(b, 'Copied') }
    else if (k === 'stop' && cmdAI.m) api.do('aiStop', cmdAI.m.req)
    else if (k === 'do') cmdDo()
    else if (k === 'cancel') closeCmd()
    return
  }
  if (cmdAI.m) handleMsgClick(e, cmdAI.m, null)
})
// typing again leaves the answer; closing the bar stops it
cmdInput.addEventListener('input', () => { if (cmdAI) cmdAIEnd() })
{ const _close = closeCmd; closeCmd = function (instant) { cmdAIEnd(); return _close(instant) } }

// ---------------------------------------------------------------- the chrome's AI commands (menu, shortcut, page)
function aiCommand(c) {
  if (c.ai === 'chat' || c.ai === 'ask') { openAI(); if (c.ai === 'ask') { aiRun('ask', c.text, { tabId: c.tabId }); return } aiRun('chat', c.text, { tabId: c.tabId }); return }
  openAI(); aiRun(c.ai, c.text, { tabId: c.tabId, write: !!c.write })
}
