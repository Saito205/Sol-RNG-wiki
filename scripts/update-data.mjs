// Fetches crafting recipes from the Sol's RNG Fandom wiki and writes src/data/recipes.json.
// Run: npm run update-data
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const API = 'https://sol-rng.fandom.com/api.php';
const HEADERS = { 'User-Agent': 'sol-rng-aura-finder/1.0 (local tool)' };
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'data', 'recipes.json');

async function api(params) {
  const url = API + '?' + new URLSearchParams({ format: 'json', formatversion: '2', ...params });
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function getContents(titles) {
  const out = {};
  for (let i = 0; i < titles.length; i += 40) {
    const j = await api({
      action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', redirects: '1',
      titles: titles.slice(i, i + 40).join('|'),
    });
    for (const p of j.query.pages) {
      const c = p.revisions?.[0]?.slots?.main?.content;
      if (c) out[p.title] = c;
    }
  }
  return out;
}

// ---------- parsing ----------
const ING = /\[\[([^\]|]+)\|\s*\{\{\s*(Aura|Items|Equipments|Potions?)\s*\|([^}|]+)(?:\|[^}]*)?\}\}\s*\]\]/;
const LINE = new RegExp(/(\d[\d,]*)\s*x\s*/.source + ING.source, 'gi');
const TYPE = { Aura: 'aura', Items: 'item', Equipments: 'gear', Potion: 'item', Potions: 'item' };
const clean = (s) => s.replace(/<[^>]+>/g, '').replace(/'''?/g, '').replace(/^\s*[a-z-]+\s*=\s*"[^"]*"\s*\|/i, '').trim();
const plain = (s) => s
  .replace(/<br\s*\/?>/gi, ' ')
  .replace(/<[^>]+>/g, '')
  .replace(/\[\[[^|\]]*\|([^\]]*)\]\]/g, '$1')
  .replace(/\[\[([^\]]*)\]\]/g, '$1')
  .replace(/\{\{[^|}]*\|([^}|]*)[^}]*\}\}/g, '$1')
  .replace(/'''?/g, '')
  .replace(/\s+/g, ' ')
  .trim();
const ingredient = (page, type, name, qty, rarity = null) => ({
  name: name.trim(), page: page.trim(), type: TYPE[type] ?? 'item', qty: +String(qty).replace(/,/g, ''), rarity,
});

function tableRecipe(txt) {
  const out = [];
  for (const row of txt.split(/\n\|-/)) {
    const m = row.match(ING);
    if (!m) continue;
    const cells = row.split(/\|\||\n[|!]/).map(clean);
    const q = cells.find((c) => /^\d[\d,]*$/.test(c));
    if (!q) continue;
    const rc = cells.find((c) => /^1 in /i.test(c));
    out.push(ingredient(m[1], m[2], m[3], q, rc ? plain(rc) : null));
  }
  return out;
}
function lineRecipe(txt) {
  const out = [];
  let m;
  LINE.lastIndex = 0;
  while ((m = LINE.exec(txt))) out.push(ingredient(m[2], m[3], m[4], m[1]));
  return out;
}
function recipeOf(chunk) {
  const h = chunk.match(/\n(=+)\s*Recipes?\s*=+\s*\n/i);
  if (h) {
    const rest = chunk.slice(h.index + h[0].length);
    const end = rest.search(new RegExp('\\n={1,' + h[1].length + '}[^=]'));
    const r = tableRecipe(end < 0 ? rest : rest.slice(0, end));
    if (r.length) return r;
  }
  const ib = chunk.match(/\|\s*recipe\s*=([\s\S]*?)\n\s*(\||\}\})/i);
  if (ib) { const r = lineRecipe(ib[1]); if (r.length) return r; }
  const br = chunk.match(/\|\s*Brewing\s*\|\|[^\n]*/i);
  if (br) { const r = lineRecipe(br[0]); if (r.length) return r; }
  const intro = chunk.match(/(crafted|brewed)[^\n]*following[^\n]*\n(\{\|[\s\S]*?\n\|\})/i);
  if (intro) { const r = tableRecipe(intro[2]); if (r.length) return r; }
  return [];
}
const isItem = (c) => /\{\{\s*(Item Quote|Potion|[^}|]*Infobox)/i.test(c);
const nameOf = (c, fallback) => {
  const m = c.match(/\|\s*title1?\s*=\s*([^\n]+)\n/);
  const v = m ? plain(m[1]).replace(/\|.*$/, '').trim() : '';
  return v || fallback;
};
const fieldOf = (c, field) => {
  const m = c.match(new RegExp('\\|\\s*' + field + '\\s*=([^\\n]*)'));
  return m ? plain(m[1]) : null;
};

// ---------- what an item does (effect text) ----------
/** Wikitext → readable plain text (links, templates, html stripped). */
const cleanWiki = (t) =>
  (t ?? '')
    .replace(/\[\[File:[^\]]*\]\]/g, '')
    .replace(/\{\{(?:Items|Equipments|Aura|Biome|NPC Font|Currency)\|([^}|]*)(?:\|([^}]*))?\}\}/g, (_, a, b) => b || a)
    .replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, '$1')
    .replace(/\[\[([^\]]*)\]\]/g, '$1')
    .replace(/'''?/g, '')
    .replace(/<br\s*\/?>/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\{\{[^}]*\}\}/g, '')
    .replace(/rowspan="\d+"\s*\|/g, '')
    .replace(/\}\}|\{\{/g, '') // leftovers, e.g. the infobox's closing braces on the field's line
    .replace(/\s+/g, ' ')
    .trim();
/** One infobox field on a single line, cut before the next `|field=` written on the same line. */
const rawField = (c, f) => {
  const m = c.match(new RegExp('\\|\\s*' + f + '\\s*=([^\\n]*)'));
  return m ? m[1].split(/\|\s*[a-z_0-9]+\s*=/i)[0] : '';
};
/** Every row of every tab on the Effects page: [{ name, effect, duration, srcs }] */
function effectRows(text) {
  const rows = [];
  for (const tab of text.split(/\n\|-\|/)) {
    for (const row of tab.split(/\n\|-/)) {
      const name = row.match(/<center>(?:<blockquote>)?([^<]+)</)?.[1]?.trim();
      const cells = row.split(/\n\|/).slice(1);
      const srcs = [...row.matchAll(/\{\{(?:Items|Equipments)\|([^}|]+)/g)].map((m) => m[1].trim());
      if (name) rows.push({ name, effect: cleanWiki(cells[1]), duration: cleanWiki(cells[2]), srcs });
      else if (rows.length && srcs.length) rows.at(-1).srcs.push(...srcs);
    }
  }
  return rows;
}
/** { text, duration } for a crafted item, or null. */
function effectOf(name, body, rows) {
  const raw = rawField(body, 'effect');
  const effName = raw.match(/\[\[Effects\|(?:\{\{(?:Items|Equipments)\|[^}|]*\|)?([^}\]|]+)/)?.[1]?.trim();
  const row = (effName && rows.find((r) => r.name === effName)) || rows.find((r) => r.srcs.includes(name));
  const boost = cleanWiki(rawField(body, 'boost'));
  const plainEffect = raw && !/\[\[(Effects|File)/.test(raw) ? cleanWiki(raw) : '';
  const text = [row?.effect, boost, plainEffect].find((t) => t && !/^N\/?A$/i.test(t));
  if (!text) return null;
  const rowDur = row?.duration && /\d|roll|unequip/i.test(row.duration) ? row.duration : '';
  const duration = cleanWiki(rawField(body, 'duration')) || rowDur;
  return { text, duration: /unequip/i.test(duration) ? '' : duration };
}

function parsePage(title, text, defaultStation) {
  const parts = text.split(/\n\|-\|\s*([^=\n]+?)\s*=/);
  const chunks = [{ tab: null, body: parts[0] }];
  for (let i = 1; i < parts.length; i += 2) {
    const c = { tab: parts[i], body: parts[i + 1] };
    if (isItem(c.body)) chunks.push(c);
    else chunks[chunks.length - 1].body += '\n' + c.body;
  }
  const res = chunks.map((c) => ({ c, r: recipeOf(c.body) })).filter((x) => x.r.length);
  const kind = /\[\[Category:Auras\]\]/.test(text) ? 'aura'
    : /\[\[Category:(Gears|Pocket Gear|Right Gear|Left Gear)\]\]/.test(text) ? 'gear' : 'item';
  const pageStation = fieldOf(text, 'obtainment');
  const station = (s) => (s && /workshop|cauldron/i.test(s) ? (/cauldron/i.test(s) ? "Stella's Cauldron" : "Jake's Workshop") : defaultStation);
  if (res.length === 1 && !res[0].c.tab) {
    return [{ name: title, page: title, kind, station: station(pageStation), ingredients: res[0].r, _body: text }];
  }
  return res.map(({ c, r }) => ({
    name: nameOf(c.body, c.tab || title), page: title, kind,
    station: station(fieldOf(c.body, 'obtainment') ?? pageStation), ingredients: r, _body: c.body,
  }));
}

// ---------- aura chances / biomes (from the Auras page "Aura Box" templates) ----------
const num = (s) => +s.replace(/[\s,]/g, '')
    .replace(/}}|{{/g, '')
function parseAuraBoxes(text) {
  const auras = {}
  // tier tabs look like "BASIC=" / "|-|EPIC=" inside the main tabber
  const tierAt = [...text.matchAll(/(?:^|\n)(?:\|-\|)?([A-Z][A-Z+ ()]+)=\s*\n/g)].map((m) => ({ i: m.index, tier: m[1].trim() }))
  for (const m of text.matchAll(/\{\{Aura Box\|((?:[^{}]|\{\{[^{}]*\}\})*)\}\}/g)) {
    const body = m[1]
    const name = (body.match(/\|\s*aura\s*=\s*([^|]*)/) || [])[1]?.trim()
    if (!name) continue
    const page = (body.match(/\|\s*link\s*=\s*([^|]*)/) || [])[1]?.trim() || name
    const chanceTxt = (body.match(/\|\s*chance\s*=([\s\S]*)$/) || [])[1] ?? ''
    const base = chanceTxt.match(/^\s*1\s*\/\s*([\d,\s]+)/)
    const biomes = []
    for (const g of chanceTxt.matchAll(/\(([^()]*\{\{Biome\|[^()]*)\)/g)) {
      const clause = g[1]
      const names = [...clause.matchAll(/\{\{Biome\|([^}|]+)/g)].map((b) => b[1].trim())
      const c = clause.match(/1\s*\/\s*([\d,\s]+)/)
      const only = /only/i.test(clause) || !c
      for (const b of names) biomes.push({ biome: b, chance: c ? num(c[1]) : null, only })
    }
    const tier = tierAt.filter((t) => t.i < m.index).at(-1)?.tier ?? null
    // keep the first (main-tier) listing if an aura also appears under e.g. EVENT/REMOVED
    if (!auras[name]) auras[name] = { name, page, chance: base ? num(base[1]) : null, tier, biomes }
  }
  return auras
}

// ---------- luck sources (gears, potions, one-roll potions) ----------
const pctNum = (s) => +s.replace(/,/g, '') / 100
/** Gear infobox "boost" → { luck, bonusRoll, note }. Only the unconditional base value is taken. */
function parseGear(title, text) {
  const slot = /Category:Right Gear/.test(text) ? 'right' : /Category:Left Gear/.test(text) ? 'left' : null
  if (!slot) return null
  const m = text.match(/\|\s*boost\s*=([^\n]*(?:\n(?!\s*\|)[^\n]*)*)/)
  if (!m) return null
  const raw = m[1].split(/\|\s*\w+\s*=/)[0]
  const note = plain(raw.replace(/\*/g, ' · ')).replace(/^·\s*/, '')
  const luck = raw.match(/\+\s*([\d,.]+)\s*%\s*(?:<[^>]*>\s*)*(?:\[\[)?(?:Luck\|)?\s*(?:Base |Basic )?\[*Luck/i)
  const br = raw.match(/(\d+(?:\.\d+)?)x?\s*->\s*(\d+(?:\.\d+)?)x?\s*\[*(?:Rolling\|)?Bonus Roll/i)
  return { name: title, slot, luck: luck ? pctNum(luck[1]) : 0, bonusRoll: br ? +br[2] : null, note }
}
/** Effects page, "Item-Based" tab → luck effects with their source potions. */
/** Wikitext of one `<tabber>` tab on the Effects page ("Item-Based", "Achievements", …). */
function effectsTab(text, tabName) {
  const tabs = text.split(/\n\|-\|/)
  const hit = tabs.find((t) => new RegExp('(^|\\n)\\s*' + tabName + '\\s*=').test(t.slice(0, 200)))
  return hit ?? ''
}
/** Non-potion luck buffs (achievements, NPC/quest blessings, events): [{name, luck, tab, group}] */
function parseBuffs(text) {
  const out = []
  for (const [tab, label] of [
    ['Achievements', 'Thành tựu'],
    ['Miscellaneous', 'Khác'],
    ['Event', 'Sự kiện'],
  ]) {
    for (const row of effectsTab(text, tab).split(/\n\|-/)) {
      const name = row.match(/<center>(?:<blockquote>)?([^<{]+)</)?.[1]?.trim()
      const luck = row.match(/([+-]\s*[\d,.]+)\s*%\s*(?:\[\[Luck\]\]|Luck)/)
      if (!name || !luck) continue
      const v = pctNum(luck[1].replace(/\s/g, ''))
      if (!(v > -0.5 && v < 100) || out.some((b) => b.name === name)) continue
      const group = tab === 'Achievements' && name.endsWith('!') ? 'Achievement' : name.replace(/\s+(I|II|III|IV|V)$/, '')
      out.push({ name, luck: v, tab: label, group })
    }
  }
  return out
}
function parseEffects(text) {
  const tab = effectsTab(text, 'Item-Based') || (text.split(/\n\|-\|/)[1] ?? text)
  const out = []
  for (const row of tab.split(/\n\|-/)) {
    const name = row.match(/<center>(?:<blockquote>)?([^<]+)</)?.[1]?.trim()
    const luck = row.match(/([+-]\s*[\d,.]+)\s*%\s*\[\[Luck\]\]/)
    const sources = [...row.matchAll(/\{\{Items\|([^}|]+)/g)].map((s) => s[1].trim())
    if (name) {
      out.push({ name, luck: luck ? pctNum(luck[1].replace(/\s/g, '')) : null, sources })
    } else if (out.length && sources.length) {
      out[out.length - 1].sources.push(...sources) // rowspan continuation rows
    }
  }
  return out
    .filter((e) => e.luck && e.sources.length)
    .map((e) => ({ ...e, sources: [...new Set(e.sources)], group: e.name.replace(/\s+(I|II|III|IV|V)$/, '') }))
}
/** Luck page "Special Buffs" bullet list → one-roll potions. */
function parseSpecial(text) {
  const sec = text.match(/==\s*Special Buffs\s*==([\s\S]*?)\n==[^=]/)?.[1] ?? ''
  return [...sec.matchAll(/^\*\s*\[\[[^\]]*\|\s*\{\{Items\|([^}]*)\}\}\s*\]\]\s*:\s*\+([\d,]+)/gm)].map((m) => ({
    name: m[1].split('|').at(-1).trim(),
    luck: +m[2].replace(/,/g, ''),
  }))
}

// ---------- main ----------
const linkTargets = (text) =>
  [...text.matchAll(/\[\[([^\]|#]+)(?:#[^\]|]*)?\|\s*\{\{\s*(?:Aura|Items|Equipments)\s*\|/g)].map((m) => m[1].trim());

const cat = await api({ action: 'query', list: 'categorymembers', cmtitle: 'Category:Crafted', cmlimit: '500' });
const stations = await getContents(["Jake’s Workshop", "Stella's Cauldron", 'Auras', 'Luck', 'Effects']);
const auraInfo = parseAuraBoxes(stations.Auras ?? '');

const gearTitles = new Set();
for (const c of ['Right Gear', 'Left Gear']) {
  const j = await api({ action: 'query', list: 'categorymembers', cmtitle: 'Category:' + c, cmlimit: '500' });
  for (const m of j.query.categorymembers) if (m.ns === 0) gearTitles.add(m.title);
}
const gearPages = await getContents([...gearTitles]);
const luck = {
  gears: Object.entries(gearPages).map(([t, txt]) => parseGear(t, txt)).filter(Boolean)
    .sort((a, b) => b.luck - a.luck || a.name.localeCompare(b.name)),
  potions: parseEffects(stations.Effects ?? ''),
  buffs: parseBuffs(stations.Effects ?? ''),
  special: parseSpecial(stations.Luck ?? ''),
};
const jake = new Set(linkTargets(stations["Jake’s Workshop"] ?? ''));
const stella = new Set([...(stations["Stella's Cauldron"] ?? '').matchAll(/link=([^\]|]+)/g)].map((m) => m[1].trim()));
for (const t of linkTargets(stations["Stella's Cauldron"] ?? '')) stella.add(t);

const titles = [...new Set([...cat.query.categorymembers.map((m) => m.title), ...jake, ...stella])];
console.log(`Fetching ${titles.length} pages...`);
const pages = await getContents(titles);

const items = [];
const seen = new Set();
for (const [title, text] of Object.entries(pages)) {
  const def = stella.has(title) || /potion|lantern/i.test(title) ? "Stella's Cauldron" : "Jake's Workshop";
  for (const it of parsePage(title, text, def)) {
    if (seen.has(it.name)) continue;
    seen.add(it.name);
    items.push(it);
  }
}
const effRows = effectRows(stations.Effects ?? '');
for (const it of items) {
  const e = it.kind === 'aura' ? null : effectOf(it.name, it._body, effRows);
  if (e) it.effect = e;
  delete it._body;
}
items.sort((a, b) => a.name.localeCompare(b.name));

const data = { source: 'https://sol-rng.fandom.com/wiki/Auras', updatedAt: new Date().toISOString(), items, auras: auraInfo, luck };
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(data, null, 1));
const auras = new Set(items.flatMap((i) => i.ingredients.filter((x) => x.type === 'aura').map((x) => x.name)));
const known = Object.values(auraInfo);
const missing = [...auras].filter((a) => !auraInfo[a]);
console.log(`Wrote ${items.length} recipes using ${auras.size} distinct auras -> ${path.relative(process.cwd(), OUT)}`);
console.log(`Aura list: ${known.length} auras, ${known.filter((a) => a.biomes.length).length} with biome info`);
console.log(`Luck: ${luck.gears.length} gears, ${luck.potions.length} potion effects, ${luck.special.length} one-roll potions, ${luck.buffs.length} other buffs`);
console.log(`Effects: ${items.filter((i) => i.effect).length}/${items.filter((i) => i.kind !== 'aura').length} items have an effect description`);
if (missing.length) console.log(`Recipe auras not found on the Auras page: ${missing.join(', ')}`);
