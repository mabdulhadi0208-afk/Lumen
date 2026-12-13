// Claude in Lumen (4.3), in the AI panel: an Ask / Do it for me switch above the box. In Do it for me, what you type
// is a task Claude carries out in this tab (src/agent.js): every step appears live in a timeline, Claude's short
// notes in between, and a card whenever it needs you (Allow or Stop before anything that cannot be undone, or a
// question). The send button stops it. Runs on top of ui.js and ai41.js (same window, their globals).

let agentMode = 'ask'
const agents = new Map()   // run id -> agent message
const AG_IC = {
  read_page: ICONS.book, click: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 2.5v7l2-1.6 1.3 3 1.4-.6-1.3-3h2.6z"/></svg>',
  type: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><rect x="1.8" y="4" width="12.4" height="8" rx="2"/><path d="M4.5 7h.01M7 7h.01M9.5 7h.01M12 7h.01M5 9.6h6"/></svg>',
  press_key: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M13 3v5a2 2 0 0 1-2 2H3.5M6 7l-3 3 3 3"/></svg>',
  scroll: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="1.8" width="6" height="12.4" rx="3"/><path d="M8 4.5v2"/></svg>',
  go_to: ICONS.globe, go_back: ICONS.arrowRight, screenshot: ICONS.camera || ICONS.globe, upload_file: ICONS.download,
  ask_user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 21l1.9-5.1A8 8 0 1 1 21 12z"/></svg>',
  confirm: ICONS.shield || ICONS.check,
}

// ---------------------------------------------------------------- the switch
const modeEl = document.createElement('div')
modeEl.className = 'ag-mode'; modeEl.id = 'ai-mode'; modeEl.setAttribute('role', 'tablist')
modeEl.innerHTML = `<i class="ag-ind" aria-hidden="true"></i><button type="button" data-m="ask" class="on" role="tab" aria-selected="true">${ICONS.sparkle}<span>Ask</span></button><button type="button" data-m="do" role="tab" aria-selected="false">${AG_IC.click}<span>Do it for me</span></button>`
$('#ai-form').before(modeEl)
const agInd = modeEl.querySelector('.ag-ind')
const agIndG = new SpringGroup({ x: 0, w: 0 }, 'bounce', v => { agInd.style.transform = `translateX(${v.x}px)`; agInd.style.width = v.w + 'px' })
function placeAgInd(instant) { const b = modeEl.querySelector('button.on'); if (!b || !b.offsetWidth) return; const v = { x: b.offsetLeft - 3, w: b.offsetWidth }; instant ? agIndG.set(v) : agIndG.to(v) }
function setAgentMode(m) {
  agentMode = m === 'do' ? 'do' : 'ask'
  modeEl.querySelectorAll('button').forEach(b => { const on = b.dataset.m === agentMode; b.classList.toggle('on', on); b.setAttribute('aria-selected', on) })
  panel.classList.toggle('agentmode', agentMode === 'do')
  placeAgInd()
  paintCtx()
  aiQ.focus()
}
modeEl.addEventListener('click', e => { const b = e.target.closest('button[data-m]'); if (b && b.dataset.m !== agentMode) { setAgentMode(b.dataset.m); agWelcomeSwap() } })
new ResizeObserver(() => placeAgInd(true)).observe(modeEl)
// 4.4.5: Opt Cmd A (Alt Ctrl A on Windows) flips between Ask and Do it for me from anywhere. With the panel closed
// it opens straight into Do it for me. The switch squishes on a spring and a small keycap toast says where you are.
const AG_KEY = typeof K !== 'undefined' ? `${K.opt} ${K.cmd} A` : 'Opt Cmd A'
// a Nova tooltip with keycaps on each side of the switch (Tips turns the title into data-tip)
modeEl.querySelectorAll('button').forEach(b => { b.title = (b.dataset.m === 'do' ? 'Let Claude do it in this tab' : 'Ask anything') + ' (Opt+Cmd+A)' })
function agentSwitchMode(want) {
  const wasOpen = aiOpen
  const target = want === 'do' || want === 'ask' ? want : !wasOpen ? 'do' : agentMode === 'do' ? 'ask' : 'do'
  if (!wasOpen) openAI()
  if (panel.classList.contains('nokey')) return
  const changed = target !== agentMode
  if (changed) { setAgentMode(target); agWelcomeSwap() } else aiQ.focus()
  if (!STILL_AG()) {
    requestAnimationFrame(() => { if (Jelly.kick) Jelly.kick(modeEl, 0.45, 0) })
    const b = modeEl.querySelector('button.on'); if (b && changed) b.animate([{ transform: 'scale(.9)' }, { transform: 'scale(1.06)', offset: .55 }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.3,1.4,.5,1)' })
  }
  agModeHint(target)
}
let agHintT = null
function agModeHint(m) {
  let h = modeEl.querySelector('.ag-hint')
  if (!h) { h = document.createElement('div'); h.className = 'ag-hint'; h.setAttribute('aria-live', 'polite'); modeEl.appendChild(h) }
  h.innerHTML = `<b>${m === 'do' ? 'Do it for me' : 'Ask'}</b><span class="keys">${AG_KEY.split(' ').map(k => `<kbd>${esc(k)}</kbd>`).join('')}</span>`
  h.classList.remove('show'); void h.offsetWidth; h.classList.add('show')
  clearTimeout(agHintT); agHintT = setTimeout(() => h.classList.remove('show'), 1600)
}
// keep the placeholder right when the panel repaints its context
const _paintCtx = paintCtx
// in Do it for me the header says so, and the tier chip shows the model the task really runs on (Smart, or Best)
paintCtx = function () {
  _paintCtx()
  const tierEl = $('#ai-tier')
  if (agentMode === 'do') { aiQ.placeholder = 'Tell Claude what to do in this tab'; $('#ai-title').textContent = 'Do it for me'; { const x = document.getElementById('ai-ctx-x'); if (x) x.hidden = true; const cx = document.getElementById('ai-ctx'); if (cx) cx.hidden = false } tierEl.textContent = aiSt.tier === 'best' ? (aiSt.tierName || 'Best') : 'Smart' }
  else tierEl.textContent = aiSt.tierName || 'Fast'
}

// ---------------------------------------------------------------- running a task
function agentEl(m) {
  const el = document.createElement('div')
  el.className = 'ai-msg agent'
  el.innerHTML = `<div class="ag-head"><span class="ag-orb" aria-hidden="true">${typeof markSrc === 'function' ? `<img class="a5-avi" src="${esc(markSrc())}" alt="">` : AI_IC.spark}</span><b>Claude in Wisp</b><em class="ag-state">Working</em></div><ol class="ag-flow"></ol>`
  m.el = el; m.flow = el.querySelector('.ag-flow'); m.stateEl = el.querySelector('.ag-state')
  return el
}
function agentRun(task) {
  const tabId = S.activeId
  const c = convFor(tabId)
  if (c.busy) api.do('aiStop', c.busy)
  const id = 'g' + (++aiSeq)
  const u = { role: 'user', label: task, text: task, tabId, solo: true }
  const m = { role: 'agent', id, tabId, task, steps: new Map(), state: 'run' }
  agentEl(m)
  c.msgs.push(u, m); c.busy = id; agents.set(id, m)
  if (aiOpen && aiShown === tabId) {
    const w = aiLog.querySelector('.a4-welcome'); if (w) w.remove()
    aiLog.appendChild(msgEl(u)); aiLog.appendChild(m.el)
    panel.classList.add('busy'); aiLog.scrollTop = aiLog.scrollHeight
    requestAnimationFrame(() => Jelly.kick && Jelly.kick(m.el, 0.6, 0.5))
  }
  api.do('agentStart', { id, tabId, task })
}
const agStick = () => { if (aiLog.scrollHeight - aiLog.scrollTop - aiLog.clientHeight < 140) aiLog.scrollTop = aiLog.scrollHeight }
function agAdd(m, li) { m.flow.appendChild(li); if (!STILL_AG()) li.animate([{ opacity: 0, transform: 'translateY(6px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.3,1.35,.5,1)' }); agStick() }
const STILL_AG = () => typeof getMotion === 'function' && getMotion() === 'off'
function agThinking(m, on) {
  let t = m.flow.querySelector(':scope > .ag-think')
  if (on && !t) { t = document.createElement('li'); t.className = 'ag-think'; t.innerHTML = '<span class="ai-dots"><i></i><i></i><i></i></span>'; agAdd(m, t) }
  else if (!on && t) t.remove()
}
api.on('agent', ev => {
  const m = agents.get(ev.id); if (!m) return
  if (ev.thinking) { agThinking(m, true); return }
  agThinking(m, false)
  if (ev.say) { const li = document.createElement('li'); li.className = 'ag-say'; try { if (typeof mdRender === 'function') mdRender(li, ev.say, {}, false); else li.textContent = ev.say } catch { li.textContent = ev.say } agAdd(m, li); return }
  if (ev.step) {
    let li = m.steps.get(ev.step.n)
    if (!li) {
      li = document.createElement('li'); li.className = 'ag-step'
      li.innerHTML = `<span class="ag-ic">${AG_IC[ev.step.tool] || AG_IC.click}</span><span class="ag-l"></span><span class="ag-s"></span>`
      li.querySelector('.ag-l').textContent = ev.step.label || ''
      m.steps.set(ev.step.n, li); agAdd(m, li)
    }
    li.dataset.state = ev.step.state
    return
  }
  if (ev.ask) { agAsk(m, ev.ask); return }
  if (ev.done || ev.error) {
    const c = convs.get(m.tabId)
    if (c && c.busy === ev.id) c.busy = null
    agents.delete(ev.id)
    m.state = ev.error ? 'error' : ev.stopped ? 'stopped' : 'done'
    m.stateEl.textContent = ev.error ? 'Could not finish' : ev.stopped ? 'Stopped' : 'Done'
    m.el.dataset.state = m.state
    m.flow.querySelectorAll('.ag-card').forEach(x => x.classList.add('gone'))
    if (ev.error) { const li = document.createElement('li'); li.className = 'ag-err'; li.textContent = ev.error; agAdd(m, li) }
    if (aiOpen && aiShown === m.tabId) panel.classList.remove('busy')
    if (!STILL_AG()) m.el.querySelector('.ag-orb').animate([{ transform: 'scale(1.25) rotate(-12deg)' }, { transform: 'none' }], { duration: 620, easing: 'cubic-bezier(.3,1.5,.5,1)' })
    agAgain(m)
  }
})
// 4.4.2: a finished run offers Run again (the same task, one tap) and Edit task (back in the box to change it)
function agAgain(m) {
  if (m.el.querySelector('.ag-again')) return
  const f = document.createElement('div'); f.className = 'ag-again'
  f.innerHTML = `<button type="button" class="ag-ab primary" data-g="again">${ICONS.reload}<span>Run again</span></button><button type="button" class="ag-ab" data-g="edit">${AG_IC.type}<span>Edit task</span></button>`
  f.addEventListener('click', e => {
    const b = e.target.closest('button[data-g]'); if (!b) return
    if (b.dataset.g === 'again') { if (agentMode !== 'do') setAgentMode('do'); agentRun(m.task) }
    else { if (agentMode !== 'do') setAgentMode('do'); aiQ.value = m.task; aiQ.dispatchEvent(new Event('input')); aiQ.focus(); aiQ.setSelectionRange(aiQ.value.length, aiQ.value.length) }
  })
  m.el.appendChild(f)
  if (!STILL_AG()) [...f.children].forEach((b, i) => b.animate([{ opacity: 0, transform: 'translateY(6px) scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 460, delay: 90 + i * 60, easing: 'cubic-bezier(.3,1.4,.5,1)', fill: 'backwards' }))
  agStick()
}
// a card when Claude needs you: Allow or Stop, or an answer
function agAsk(m, q) {
  const li = document.createElement('li'); li.className = 'ag-card ' + q.kind
  const confirm = q.kind === 'confirm'
  li.innerHTML = `<div class="ag-ct"><span class="ag-ci">${confirm ? AG_IC.confirm : AG_IC.ask_user}</span><b>${confirm ? 'Allow this?' : 'Claude needs you'}</b></div><p></p>${confirm ? '' : '<textarea rows="1" placeholder="Reply, or leave empty once you have done it"></textarea>'}<div class="ag-cb">${confirm ? '<button class="btn primary" data-a="allow">Allow</button><button class="btn" data-a="deny">Stop here</button>' : '<button class="btn primary" data-a="reply">Done</button>'}</div>`
  li.querySelector('p').textContent = q.text
  li.addEventListener('click', e => {
    const b = e.target.closest('button[data-a]'); if (!b || li.classList.contains('gone')) return
    const a = b.dataset.a
    api.do('agentReply', m.id, q.qid, a === 'reply' ? { text: (li.querySelector('textarea') || {}).value || '' } : { allow: a === 'allow' })
    li.classList.add('gone'); li.dataset.answer = a
  })
  agAdd(m, li)
  const f = li.querySelector('textarea, .btn.primary'); if (f) setTimeout(() => f.focus({ preventScroll: true }), 60)
}

// the box: in Do it for me, Enter starts a task (the send button still stops a running one)
$('#ai-form').addEventListener('submit', e => {
  if (agentMode !== 'do') return
  e.preventDefault(); e.stopImmediatePropagation()
  const c = convs.get(S.activeId)
  const q = aiQ.value.trim()
  if (c && c.busy && !q) { api.do('aiStop', c.busy); return }
  if (!q) return
  if (!aiSt.ready) { refreshAI(); return }
  aiQ.value = ''; aiQ.style.height = ''; panel.classList.remove('typing')
  agentRun(q)
}, true)
// a conversation drawn again (tab switch) shows its agent runs as they are
const _msgEl = msgEl
msgEl = function (m) { return m.role === 'agent' ? m.el : _msgEl(m) }

// ---------------------------------------------------------------- 4.4.1: starter tasks
// An empty chat in Do it for me offers a few one-tap tasks that fit the page: close a cookie popup, fill in a form,
// search the site, play the video. A task that ends with a full stop runs at once; one without fills the box for you
// to finish (the same chips as Ask, handled by ai41.js).
const _welcomeEl = welcomeEl
welcomeEl = function () { return agentMode === 'do' ? agWelcome() : _welcomeEl() }
const AG_BASE_WEB = [['chat:Find the contact or support page.', 'info', 'Find the contact page'], ['chat:Scroll through this page and find ', 'search', 'Find something on the page']]
const AG_BASE_NEW = [['chat:Go to ', 'globe', 'Go to a site and do something'], ['chat:Search the web for ', 'search', 'Search the web for me']]
function agChips(list) { return list.slice(0, 4).map(([k, i, t], n) => `<button class="a4-sug ag-sug" data-run="${esc(k)}" style="--d:${n * 45}ms"><span>${aiIcon(i)}</span>${esc(t)}</button>`).join('') }
function agWelcome() {
  const el = document.createElement('div'); el.className = 'a4-welcome ag-welcome'
  const web = !!aiSt.web
  el.innerHTML = `<div class="a4-w-eye">Claude in Wisp</div><div class="a4-w-t">What should I do?</div>
    <div class="a4-sugs">${agChips(web ? AG_BASE_WEB : AG_BASE_NEW)}</div>
    <div class="a4-tips"><span>Asks before anything that cannot be undone</span><span>Never types your passwords</span><span class="ag-tipkey">${AG_KEY.split(' ').map(k => `<kbd>${esc(k)}</kbd>`).join('')} back to Ask</span></div>`
  if (web) api.do('agentHints').then(h => {
    if (!h || !el.isConnected) return
    const list = []
    if (h.cookie) list.push(['chat:Close the cookie popup on this page.', 'shield', 'Close the cookie popup'])
    if (h.fields >= 2) list.push(['chat:Fill in the form on this page with ', 'file', 'Fill in this form'])
    if (h.search) list.push(['chat:Search this site for ', 'search', 'Search this site'])
    if (h.video) list.push(['chat:Play the video on this page.', 'play', 'Play the video'])
    if (!list.length) return
    const box = el.querySelector('.a4-sugs'); box.innerHTML = agChips([...list, ...AG_BASE_WEB])
  }).catch(() => {})
  return el
}
// switching modes on an empty chat swaps the welcome (Ask's ideas for Do it for me's, and back)
function agWelcomeSwap() {
  const c = convs.get(S.activeId)
  if (aiOpen && (!c || !c.msgs.length)) showConv(true)
}
