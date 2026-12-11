// Spaces: named sets of tabs (Personal, School, Work, ...). The list is shared by every window and kept in the
// setting `spaces` as [{ id, name, color }]; each tab carries the id of its space (t.space) and each window shows
// one space at a time (w.spaceId). A space's colour is one of the 12 Wisp icon colours and recolours the window's
// accent while it is in front; '' means "follow the app icon" (the default Personal space), so nothing changes for
// anyone until they add a space.
const COLORS = ['violet', 'sunset', 'teal', 'emerald', 'rose', 'gold', 'ocean', 'candy', 'berry', 'lime', 'glacier', 'graphite']
// the middle stop of each icon's W (light): the accent a space paints the chrome with
const ACCENT = { violet: '#8b5cf6', sunset: '#ff7a2f', teal: '#1fa3d8', emerald: '#10b981', rose: '#ec4899', gold: '#f59e0b', ocean: '#2563eb', candy: '#a855f7', berry: '#db2777', lime: '#65c32a', glacier: '#06b6d4', graphite: '#52525b' }
const NAMES = { violet: 'Violet', sunset: 'Sunset', teal: 'Teal', emerald: 'Emerald', rose: 'Rose', gold: 'Gold', ocean: 'Ocean', candy: 'Candy', berry: 'Berry', lime: 'Lime', glacier: 'Glacier', graphite: 'Graphite' }
const DEFAULT = () => [{ id: 'personal', name: 'Personal', color: '' }]
const MAX = 12

const cleanName = n => String(n || '').replace(/[\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 32)
function clean(list) {
  const out = [], seen = new Set()
  for (const s of Array.isArray(list) ? list : []) {
    if (!s || typeof s !== 'object') continue
    const id = String(s.id || '').slice(0, 40); if (!/^[\w-]+$/.test(id) || seen.has(id)) continue
    seen.add(id)
    out.push({ id, name: cleanName(s.name) || 'Space', color: COLORS.includes(s.color) ? s.color : '' })
    if (out.length >= MAX) break
  }
  return out.length ? out : DEFAULT()
}

function create(D) {
  const get = () => clean(D.settings.get('spaces'))
  const save = list => { D.settings.set({ spaces: clean(list) }); return get() }
  const byId = id => get().find(s => s.id === id) || null
  return {
    COLORS, ACCENT, NAMES, MAX,
    list: get,
    first: () => get()[0],
    has: id => !!byId(id),
    get: byId,
    // the accent a space paints the chrome with ('' = the app's own accent)
    accent: id => { const s = byId(id); return s && s.color ? ACCENT[s.color] : '' },
    // the icon a space shows: its colour, or the app icon's
    icon: (id, appIcon) => { const s = byId(id); return s && s.color ? s.color : (COLORS.includes(appIcon) ? appIcon : 'violet') },
    add(name, color) {
      const list = get(); if (list.length >= MAX) return null
      const used = new Set(list.map(s => s.color))
      const c = COLORS.includes(color) ? color : COLORS.find(x => !used.has(x) && x !== 'violet') || COLORS[list.length % COLORS.length]
      const id = 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
      save([...list, { id, name: cleanName(name) || `Space ${list.length + 1}`, color: c }])
      return byId(id)
    },
    rename(id, name) { const n = cleanName(name); if (!n) return false; return !!save(get().map(s => s.id === id ? { ...s, name: n } : s)).find(s => s.id === id) },
    recolor(id, color) { if (color !== '' && !COLORS.includes(color)) return false; save(get().map(s => s.id === id ? { ...s, color } : s)); return true },
    move(id, to) {
      const list = get(), i = list.findIndex(s => s.id === id); if (i < 0) return false
      const [s] = list.splice(i, 1); list.splice(Math.max(0, Math.min(list.length, to)), 0, s); save(list); return true
    },
    // returns the space the removed one's tabs go to (its neighbour), or null when it is the last one
    remove(id) {
      const list = get(), i = list.findIndex(s => s.id === id); if (i < 0 || list.length < 2) return null
      const to = list[i - 1] || list[i + 1]
      save(list.filter(s => s.id !== id))
      return to
    },
  }
}
module.exports = { create, clean, COLORS, ACCENT }
