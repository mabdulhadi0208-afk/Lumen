// Wisp AI, ask your history: finds the pages in your local history that fit a question ("what did I read about
// solar panels yesterday?") and hands Claude a short list of them (title, address, when, how often, and any text you
// highlighted there) as context, so the answer can name and link them. Everything here runs on this device; only
// the matched list goes with the question, and only when you ask.
const STOP = new Set(('a an and are about after again all also am any as at be been before being but by can could did do does doing ' +
  'for from had has have having he her here hers him his how i if in into is it its just me more most my myself no nor not of off ' +
  'on once only or other our out over own same she should so some such than that the their them then there these they this those ' +
  'through to too under until up very was we were what when where which while who whom why will with would you your yours ' +
  'read reading visited visit visiting saw see seen look looked looking watch watched page pages site sites article articles thing ' +
  'things stuff find found something anything tell show give history browse browsed browsing open opened earlier ago today yesterday ' +
  'last week weeks month months day days night morning afternoon evening recently remember wisp tab tabs link links').split(/\s+/))

const DAY = 86400e3
function startOfDay(t) { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime() }
// a time window named in the question, or null
function when(q, now = Date.now()) {
  const s = String(q || '').toLowerCase(), today = startOfDay(now)
  if (/\byesterday\b/.test(s)) return { from: today - DAY, to: today, label: 'yesterday' }
  if (/\b(today|this morning|earlier today|tonight)\b/.test(s)) return { from: today, to: now + 1, label: 'today' }
  if (/\blast night\b/.test(s)) return { from: today - DAY / 2, to: today + DAY / 4, label: 'last night' }
  const n = s.match(/\b(\d{1,2}|two|three|four|five|six|seven) days? ago\b/)
  if (n) { const k = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 }[n[1]] || +n[1]; return { from: today - k * DAY, to: today - (k - 1) * DAY, label: n[0] } }
  if (/\b(this week)\b/.test(s)) return { from: today - 6 * DAY, to: now + 1, label: 'this week' }
  if (/\b(last week|past week)\b/.test(s)) return { from: today - 13 * DAY, to: today + DAY, label: 'the last two weeks' }
  if (/\b(this month|last month|past month)\b/.test(s)) return { from: today - 31 * DAY, to: now + 1, label: 'the last month' }
  return null
}
function keywords(q) {
  const words = String(q || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').split(/[^\p{L}\p{N}]+/u)
  return [...new Set(words.filter(w => w && (w.length > 2 || /\d/.test(w)) && !STOP.has(w)))].slice(0, 12)
}
const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return '' } }

// entries: [{ url, title, t, visits }]; notes: Map(url -> text you kept there, e.g. highlights)
function search(entries, q, { now = Date.now(), notes = new Map(), max = 15 } = {}) {
  const kws = keywords(q), win = when(q, now), out = []
  for (const h of entries) {
    if (!h || !/^https?:/.test(h.url || '')) continue
    if (win && !(h.t >= win.from && h.t < win.to)) continue
    const title = String(h.title || '').toLowerCase(), url = String(h.url).toLowerCase(), note = String(notes.get(h.url) || '').toLowerCase()
    let score = 0, hit = 0
    for (const k of kws) {
      let s = 0
      if (title.includes(k)) s += 3
      if (url.includes(k)) s += 1.5
      if (note && note.includes(k)) s += 2
      if (s) { hit++; score += s }
    }
    if (kws.length && !hit) continue
    // pages that match more of the words come first, then recent and often visited ones
    const age = Math.max(0, now - (h.t || 0)) / DAY
    score += hit * 2 + Math.max(0, 3 - age / 3) * .5 + Math.min(2, Math.log2((h.visits || 1) + 1) * .4)
    out.push({ url: h.url, title: h.title || hostOf(h.url), t: h.t || 0, visits: h.visits || 1, note: notes.get(h.url) || '', score })
  }
  return { keywords: kws, when: win, hits: out.sort((a, b) => b.score - a.score || b.t - a.t).slice(0, max) }
}
const fmt = t => { try { return new Date(t).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) } catch { return '' } }
// the document Claude gets
function context(q, entries, opts = {}) {
  const r = search(entries, q, opts)
  const head = `Pages from the user's own browsing history in Wisp that match the question` + (r.when ? ` (visited ${r.when.label})` : '') + `. Now is ${fmt(opts.now || Date.now())}.`
  const lines = r.hits.map((h, i) => `${i + 1}. ${h.title}\n   ${h.url}\n   Last visited ${fmt(h.t)}${h.visits > 1 ? `, ${h.visits} visits` : ''}` + (h.note ? `\n   What the user kept from it: ${String(h.note).replace(/\s+/g, ' ').slice(0, 400)}` : ''))
  return { ...r, text: lines.length ? head + '\n\n' + lines.join('\n') : head + '\n\nNo page in the history matches.' }
}
// from Wisp's own data: history, plus the text of your highlights as notes on their pages
function fromData(D, q, now = Date.now()) {
  const notes = new Map()
  try { for (const h of D.highlights.get() || []) if (h && h.url && h.text) notes.set(h.url, ((notes.get(h.url) || '') + ' ' + h.text).trim().slice(0, 1000)) } catch {}
  return context(q, [...D.historyMap.values()], { now, notes })
}
const PROMPT = q => `Answer this from my browsing history (the document lists the pages that match). Name the pages that answer it as markdown links, [title](url), with when I visited them. If nothing there fits, say so plainly and suggest what to search for. Keep it short.\n\nMy question: ${String(q || '').slice(0, 2000)}`

module.exports = { when, keywords, search, context, fromData, PROMPT }
