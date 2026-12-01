import data from '../data/recipes.json'

export const items = data.items
export const updatedAt = data.updatedAt
export const fmt = (n) => n.toLocaleString('en-US')

export const WIKI = 'https://sol-rng.fandom.com/wiki/'
export const wikiUrl = (page) => WIKI + encodeURIComponent(page.replace(/ /g, '_'))

/** Lowercase, strip accents/spaces/punctuation so "abyssal hunter:awakened" matches "Abyssal Hunter : Awakened". */
export const norm = (s) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '') ||
  // symbol-only names (e.g. the aura "★★★") keep their symbols, so they never collide with '' (= home page)
  s.replace(/\s+/g, '')

const auraInfoByKey = new Map(Object.values(data.auras ?? {}).map((a) => [norm(a.name), a]))

/**
 * Every searchable name (ingredients and craftable items), with:
 *  - usedIn: [{ item, qty }] recipes that consume it
 *  - recipe: the item, if this name itself can be crafted
 */
function buildIndex() {
  const map = new Map()
  const entry = (name, type) => {
    const key = norm(name)
    if (!map.has(key)) map.set(key, { key, name, type, rarity: null, page: name, usedIn: [], recipe: null })
    return map.get(key)
  }
  for (const item of items) {
    const e = entry(item.name, item.kind)
    e.type = item.kind
    e.recipe = item
    e.page = item.page
    for (const ing of item.ingredients) {
      const ie = entry(ing.name, ing.type)
      ie.type = ing.type === 'aura' ? 'aura' : ie.type
      ie.page = ing.page
      if (ing.rarity && !ie.rarity) ie.rarity = ing.rarity
      ie.usedIn.push({ item, qty: ing.qty })
    }
  }
  // every aura from the Auras page is searchable, even if no recipe uses it
  for (const a of auraInfoByKey.values()) {
    const e = entry(a.name, 'aura')
    e.type = 'aura'
    if (!map.get(e.key).recipe) e.page = a.page
  }
  for (const e of map.values()) {
    e.usedIn.sort((a, b) => b.qty - a.qty)
    e.info = auraInfoByKey.get(e.key) ?? null
    if (e.info && !e.rarity && e.info.chance) e.rarity = '1 in ' + fmt(e.info.chance)
  }
  return [...map.values()]
}

/** How much a biome boosts an aura: "×3", or null when the aura only exists there. */
export const boostOf = (b, base) => (b.chance && base ? Math.round((base / b.chance) * 10) / 10 : null)
/** Biome odds text; `luck` divides the odds the same way as normal rolls (floor(N / luck)). */
export const biomeLine = (b, base, luck = 1) =>
  b.only
    ? `Chỉ có ở ${b.biome}`
    : `1/${fmt(Math.max(1, Math.floor(b.chance / luck)))}` + (boostOf(b, base) ? ` (×${fmt(boostOf(b, base))})` : '')

const BIOME_COLORS = {
  Windy: '#9ef0c6', Rainy: '#5b9dff', Snowy: '#d6f1ff', Sandstorm: '#f0c36a', Hell: '#ff5a4f',
  Starfall: '#8fa8ff', Corruption: '#b65cff', Heaven: '#fff3a8', Null: '#cfcfcf', 'The Limbo': '#9aa0b8',
  Glitched: '#3cff7a', Dreamspace: '#ff9de2', Cyberspace: '#38e8ff', Singularity: '#c48bff',
  'Lost Forest': '#5fcf6f', 'The Radiant Forest': '#a8ff6a', Daytime: '#ffd36a', Nighttime: '#7f8cff',
}
export const biomeColor = (b) => BIOME_COLORS[b] ?? '#a7adc9'

export const index = buildIndex()
export const byKey = new Map(index.map((e) => [e.key, e]))
export const auras = index
  .filter((e) => e.type === 'aura' && e.usedIn.length)
  .sort((a, b) => b.usedIn.length - a.usedIn.length || a.name.localeCompare(b.name))

/** Biomes that boost at least one crafting aura, most useful first. */
export const biomes = (() => {
  const m = new Map()
  for (const a of auras)
    for (const b of a.info?.biomes ?? []) {
      if (!m.has(b.biome)) m.set(b.biome, [])
      m.get(b.biome).push(a)
    }
  return [...m.entries()].map(([name, list]) => ({ name, auras: list })).sort((a, b) => b.auras.length - a.auras.length)
})()

/** Ranked suggestions: exact > prefix > word-prefix > substring > subsequence. */
export function suggest(query, limit = 10) {
  const q = norm(query)
  if (!q) return []
  const words = query.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
  const scored = []
  for (const e of index) {
    const k = e.key
    let s = -1
    if (k === q) s = 100
    else if (k.startsWith(q)) s = 80
    else if (words.length && e.name.toLowerCase().split(/[^a-z0-9]+/).some((w) => w.startsWith(words[0]))) s = 60
    else if (k.includes(q)) s = 50
    else if (isSubsequence(q, k)) s = 20
    if (s < 0) continue
    if (e.type === 'aura') s += 5
    s += Math.min(e.usedIn.length, 10) / 10
    scored.push([s, e])
  }
  scored.sort((a, b) => b[0] - a[0] || a[1].name.length - b[1].name.length)
  return scored.slice(0, limit).map((x) => x[1])
}

function isSubsequence(q, k) {
  let i = 0
  for (const ch of k) if (ch === q[i]) i++
  return i === q.length
}

