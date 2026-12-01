import { useEffect, useMemo, useRef, useState } from 'react'
import {
  auras,
  biomeColor,
  biomeLine,
  biomes,
  byKey,
  fmt,
  items,
  norm,
  suggest,
  updatedAt,
  wikiUrl,
} from './lib/search.js'
import { computeLuck, DEFAULT_SETUP, effOdds, fmtLuck, LuckContext, useLuck } from './lib/luck.js'
import LuckPanel from './LuckPanel.jsx'
import InventoryDock from './InventoryDock.jsx'
import { useInventory } from './lib/useInventory.js'

const LUCK_KEY = 'solrng-luck'
/** "1 in N" adjusted for the current luck. */
const oddsText = (n, luck) => '1 in ' + fmt(effOdds(n, luck))

const TYPE_LABEL = { aura: 'Aura', gear: 'Gear', item: 'Vật phẩm' }
const STATIONS = ['Tất cả', "Jake's Workshop", "Stella's Cauldron"]
const RECENT_KEY = 'solrng-recent'

const readHash = () => decodeURIComponent(location.hash.replace(/^#\/?/, ''))
/** "#Lunar" → aura/item page, "#biome=Windy" → home filtered by biome. */
const readRoute = () => {
  const h = readHash()
  return h.startsWith('biome=') ? { key: '', biome: h.slice(6) } : { key: norm(h), biome: null }
}
const DONE_KEY = 'solrng-done'
const loadJSON = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback
  } catch {
    return fallback
  }
}
const saveJSON = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* storage unavailable */
  }
}
const loadRecent = () => loadJSON(RECENT_KEY, [])
/** Key for "recipe `itemName` no longer needs ingredient `ingKey`". */
const dk = (ingKey, itemName) => ingKey + '|' + itemName

export default function App() {
  const [route, setRoute] = useState(readRoute)
  const selectedKey = route.key
  const setSelectedKey = (key) => setRoute({ key, biome: null })
  const [recent, setRecent] = useState(loadRecent)
  const selected = byKey.get(selectedKey) ?? null
  const [done, setDone] = useState(() => new Set(loadJSON(DONE_KEY, [])))
  const updateDone = (fn) =>
    setDone((prev) => {
      const next = new Set(prev)
      fn(next)
      saveJSON(DONE_KEY, [...next])
      return next
    })
  const toggleDone = (key) => updateDone((s) => (s.has(key) ? s.delete(key) : s.add(key)))
  const clearDone = (keys) => updateDone((s) => keys.forEach((k) => s.delete(k)))
  const tick = { done, toggleDone, clearDone }

  const [luckSetup, setLuckSetupState] = useState(() => ({ ...DEFAULT_SETUP, ...loadJSON(LUCK_KEY, {}) }))
  const setLuckSetup = (s) => {
    setLuckSetupState(s)
    saveJSON(LUCK_KEY, s)
  }
  const luckResult = useMemo(() => computeLuck(luckSetup), [luckSetup])
  const [luckOpen, setLuckOpen] = useState(false)
  const inv = useInventory()
  const [invOpen, setInvOpen] = useState(false)

  useEffect(() => {
    const onHash = () => setRoute(readRoute())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const open = (entry) => {
    location.hash = encodeURIComponent(entry.name)
    setSelectedKey(entry.key)
    window.scrollTo({ top: 0 })
    const next = [entry.name, ...recent.filter((n) => n !== entry.name)].slice(0, 8)
    setRecent(next)
    saveJSON(RECENT_KEY, next)
  }
  const openName = (name) => {
    const e = byKey.get(norm(name))
    if (e) open(e)
  }
  const goHome = () => {
    history.pushState(null, '', location.pathname)
    setSelectedKey('')
  }
  const openBiome = (biome) => {
    if (biome) location.hash = 'biome=' + encodeURIComponent(biome)
    else history.pushState(null, '', location.pathname)
    setRoute({ key: '', biome })
    window.scrollTo({ top: 0 })
  }

  return (
    <div className="app">
      <header className="top">
        <button className="brand" onClick={goHome} title="Về trang chủ">
          <span className="brand-orb" aria-hidden />
          <span>
            Sol's RNG <b>Craft Finder</b>
          </span>
        </button>
        <SearchBox onPick={open} />
        <button
          className={'luck-btn' + (luckResult.total !== 1 ? ' active' : '')}
          onClick={() => setLuckOpen((o) => !o)}
          title="Chọn gear/potion đang dùng để tính lại tỉ lệ"
          aria-expanded={luckOpen}
        >
          🍀 Luck <b>×{fmtLuck(luckResult.total)}</b>
        </button>
        <button
          className={"luck-btn inv-btn" + (invOpen ? " active" : "")}
          onClick={() => setInvOpen((o) => !o)}
          title="Ảnh chụp balo để đối chiếu khi chế tạo (Ctrl+V để dán)"
          aria-expanded={invOpen}
        >
          🎒 Balo{inv.imgs.length ? <b> ✓</b> : null}
        </button>
      </header>
      {luckOpen && (
        <LuckPanel
          setup={luckSetup}
          setSetup={setLuckSetup}
          result={luckResult}
          onClose={() => setLuckOpen(false)}
        />
      )}

      <LuckContext.Provider value={luckResult.total}>
        <main>
          {selected ? (
            <Detail entry={selected} onOpen={openName} tick={tick} onBiome={openBiome} />
          ) : (
            <Home recent={recent} onOpen={openName} done={done} biome={route.biome} onBiome={openBiome} />
          )}
        </main>
      </LuckContext.Provider>
      <InventoryDock inv={inv} open={invOpen} setOpen={setInvOpen} />

      <footer>
        Dữ liệu từ{' '}
        <a href="https://sol-rng.fandom.com/wiki/Auras" target="_blank" rel="noreferrer">
          Sol's RNG Wiki
        </a>{' '}
        · cập nhật {new Date(updatedAt).toLocaleDateString('vi-VN')} · {items.length} công thức · chạy{' '}
        <code>npm run update-data</code> để làm mới
      </footer>
    </div>
  )
}

function SearchBox({ onPick }) {
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const [focused, setFocused] = useState(false)
  const inputRef = useRef(null)
  const results = useMemo(() => suggest(q, 12), [q])

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === '/' && document.activeElement !== inputRef.current) {
        e.preventDefault()
        inputRef.current?.focus()
        inputRef.current?.select()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const pick = (e) => {
    onPick(e)
    setQ('')
    inputRef.current?.blur()
  }

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((a) => Math.min(a + 1, results.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => Math.max(a - 1, 0))
    } else if (e.key === 'Enter' && results[active]) {
      pick(results[active])
    } else if (e.key === 'Escape') {
      setQ('')
      inputRef.current?.blur()
    }
  }

  const showList = focused && q && results.length > 0
  return (
    <div className="search">
      <input
        ref={inputRef}
        value={q}
        autoFocus
        placeholder="Nhập tên aura, gear hoặc vật phẩm…  (phím / để tìm)"
        onChange={(e) => {
          setQ(e.target.value)
          setActive(0)
        }}
        onKeyDown={onKeyDown}
        onFocus={() => setFocused(true)}
        onBlur={() => setTimeout(() => setFocused(false), 120)}
        aria-label="Tìm kiếm"
        spellCheck={false}
      />
      {showList && (
        <ul className="suggest" role="listbox">
          {results.map((r, i) => (
            <li
              key={r.key}
              role="option"
              aria-selected={i === active}
              className={i === active ? 'on' : ''}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => {
                e.preventDefault()
                pick(r)
              }}
            >
              <span className={'dot t-' + r.type} />
              <span className="s-name">{r.name}</span>
              <span className="s-meta">
                {r.usedIn.length > 0 && <>dùng trong {r.usedIn.length}</>}
                {r.recipe && <>{r.usedIn.length > 0 && ' · '}chế tạo được</>}
                {!r.usedIn.length && !r.recipe && r.info?.chance && <>1 in {fmt(r.info.chance)}</>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {focused && q && results.length === 0 && <div className="suggest empty">Không tìm thấy “{q}”</div>}
    </div>
  )
}

// bumped whenever the default changes, so an older saved choice is ignored once
const HOME_SORT_KEY = 'solrng-home-sort-v3'
const DEFAULT_HOME_SORT = 'rateDesc'
const HOME_SORTS = {
  // drop rate = 1/N: "high → low" puts the most common (smallest N) first
  rateDesc: { label: 'Tỉ lệ rớt cao → thấp', cmp: (a, b) => (chanceOf(a) ?? Infinity) - (chanceOf(b) ?? Infinity) },
  rateAsc: { label: 'Tỉ lệ rớt thấp → cao', cmp: (a, b) => (chanceOf(b) ?? -1) - (chanceOf(a) ?? -1) },
  uses: { label: 'Nhiều công thức nhất', cmp: (a, b) => b.usedIn.length - a.usedIn.length },
  left: { label: 'Còn cần nhiều nhất', cmp: (a, b, left) => left(b) - left(a) },
  qty: { label: 'Tổng số lượng cần ↓', cmp: (a, b) => totalQty(b) - totalQty(a) },
  boost: { label: 'Biome tăng nhiều nhất', cmp: (a, b) => bestBoost(b) - bestBoost(a) },
  name: { label: 'Tên A → Z', cmp: (a, b) => a.name.localeCompare(b.name) },
}
/** 1 in 16 → "6.25%", 1 in 500,000,000 → "0.0000002%". */
const dropPct = (n) => (100 / n).toLocaleString('en-US', { maximumSignificantDigits: 3 }) + '%'
const totalQty = (a) => a.usedIn.reduce((s, u) => s + u.qty, 0)
/** Base "1 in N" of an aura (from the Auras page, else parsed from the recipe table). */
const chanceOf = (a) => {
  if (a.info?.chance) return a.info.chance
  const m = a.rarity?.match(/^1 in ([\d,]+)/i)
  return m ? +m[1].replace(/,/g, '') : null
}
/** Largest biome multiplier; "only in biome" counts as highest. */
const bestBoost = (a, biome) => {
  const base = a.info?.chance
  let best = 0
  for (const b of a.info?.biomes ?? []) {
    if (biome && b.biome !== biome) continue
    best = Math.max(best, b.only ? Number.MAX_SAFE_INTEGER : b.chance && base ? base / b.chance : 0)
  }
  return best
}

function Home({ recent, onOpen, done, biome, onBiome }) {
  const luck = useLuck()
  const [filter, setFilter] = useState('')
  const [sort, setSortState] = useState(() => {
    const s = loadJSON(HOME_SORT_KEY, DEFAULT_HOME_SORT)
    return HOME_SORTS[s] ? s : DEFAULT_HOME_SORT
  })
  const setSort = (s) => {
    setSortState(s)
    saveJSON(HOME_SORT_KEY, s)
  }
  const biomeOf = (a) => a.info?.biomes.find((b) => b.biome === biome)
  const list = useMemo(() => {
    const f = norm(filter)
    const left = (a) => a.usedIn.filter((u) => !done.has(dk(a.key, u.item.name))).length
    let l = biome ? (biomes.find((b) => b.name === biome)?.auras ?? []) : auras
    if (f) l = l.filter((a) => a.key.includes(f))
    const cmp =
      sort === 'boost' && biome ? (a, b) => bestBoost(b, biome) - bestBoost(a, biome) : HOME_SORTS[sort].cmp
    return [...l].sort((a, b) => cmp(a, b, left) || a.name.localeCompare(b.name))
  }, [filter, biome, sort, done])

  return (
    <section>
      {recent.length > 0 && (
        <div className="recent">
          <span className="label">Gần đây</span>
          {recent.map((n) => (
            <button key={n} className="chip" onClick={() => onOpen(n)}>
              {n}
            </button>
          ))}
        </div>
      )}
      <div className="biome-bar">
        <span className="label">Đang ở biome nào?</span>
        <button className={'biome-chip' + (!biome ? ' on' : '')} onClick={() => onBiome(null)}>
          Tất cả
        </button>
        {biomes.map((b) => (
          <BiomeChip
            key={b.name}
            biome={b.name}
            on={b.name === biome}
            onClick={() => onBiome(b.name === biome ? null : b.name)}
            suffix={b.auras.length}
          />
        ))}
      </div>
      <div className="section-head">
        <h2>
          {biome ? (
            <>
              Aura chế tạo được tăng tỉ lệ ở <span style={{ color: biomeColor(biome) }}>{biome}</span>
            </>
          ) : (
            'Aura dùng để chế tạo'
          )}{' '}
          <span className="muted">({list.length})</span>
        </h2>
        <div className="controls">
          <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sắp xếp">
            {Object.entries(HOME_SORTS).map(([k, s]) => (
              <option key={k} value={k}>
                Sắp xếp: {s.label}
              </option>
            ))}
          </select>
          <input
            className="filter"
            placeholder="Lọc nhanh…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </div>
      </div>
      <p className="muted small">
        {biome
          ? `Các aura dùng trong chế tạo có tỉ lệ cao hơn (hoặc chỉ xuất hiện) khi đang ở ${biome}. `
          : ''}
        Số bên phải là số công thức còn cần aura đó. Bấm vào aura để xem gear/vật phẩm cần nó và số lượng.
      </p>
      <div className="aura-grid">
        {list.map((a) => {
          const left = a.usedIn.filter((u) => !done.has(dk(a.key, u.item.name))).length
          return (
            <button
              key={a.key}
              className={'aura-tile' + (left === 0 ? ' all-done' : '')}
              onClick={() => onOpen(a.name)}
              title={left < a.usedIn.length ? `Còn ${left}/${a.usedIn.length} công thức cần` : ''}
            >
              <span className="a-name">{a.name}</span>
              <span className="a-rarity">
                {biome ? (
                  <span style={{ color: biomeColor(biome) }}>{biomeLine(biomeOf(a), a.info?.chance, luck)}</span>
                ) : sort === 'qty' ? (
                  `cần tổng ${fmt(totalQty(a))}`
                ) : chanceOf(a) ? (
                  <>
                    {oddsText(chanceOf(a), luck)}
                    {sort.startsWith('rate') && (
                      <span className="pct"> · {dropPct(effOdds(chanceOf(a), luck))}</span>
                    )}
                  </>
                ) : (
                  shortRarity(a.rarity)
                )}
              </span>
              <span className="a-count">{left === 0 ? '✓' : left < a.usedIn.length ? `${left}/${a.usedIn.length}` : left}</span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

function Detail({ entry, onOpen, tick, onBiome }) {
  const { done, toggleDone, clearDone } = tick
  const luck = useLuck()
  const [station, setStation] = useState(STATIONS[0])
  const [sort, setSort] = useState('qtyAsc')
  const [hideDone, setHideDone] = useState(false)
  const isDone = (itemName) => done.has(dk(entry.key, itemName))

  const used = useMemo(() => {
    let l = entry.usedIn
    if (station !== STATIONS[0]) l = l.filter((u) => u.item.station === station)
    if (sort === 'name') l = [...l].sort((a, b) => a.item.name.localeCompare(b.item.name))
    if (sort === 'qtyAsc') l = [...l].sort((a, b) => a.qty - b.qty)
    // ticked recipes sink to the bottom (stable sort keeps the chosen order otherwise)
    l = [...l].sort((a, b) => done.has(dk(entry.key, a.item.name)) - done.has(dk(entry.key, b.item.name)))
    if (hideDone) l = l.filter((u) => !done.has(dk(entry.key, u.item.name)))
    return l
  }, [entry, station, sort, hideDone, done])

  const pending = entry.usedIn.filter((u) => !isDone(u.item.name))
  const total = pending.reduce((s, u) => s + u.qty, 0)
  const doneCount = entry.usedIn.length - pending.length

  return (
    <section className="detail">
      <div className="hero">
        <div>
          <span className={'badge t-' + entry.type}>{TYPE_LABEL[entry.type] ?? 'Vật phẩm'}</span>
          <h1>{entry.name}</h1>
          {entry.info?.chance ? (
            <div className="rarity">
              Tỉ lệ gốc 1 in {fmt(entry.info.chance)}
              {luck !== 1 && (
                <>
                  {' '}
                  → <b className="luck-odds">{oddsText(entry.info.chance, luck)}</b> với luck ×{fmtLuck(luck)}
                </>
              )}
            </div>
          ) : (
            entry.rarity && <div className="rarity">{entry.rarity}</div>
          )}
          <EffectLine effect={entry.recipe?.effect} big />
          {entry.info && (
            <div className="hero-biomes">
              {entry.info.biomes.length ? (
                entry.info.biomes.map((b) => (
                  <BiomeChip
                    key={b.biome}
                    biome={b.biome}
                    onClick={() => onBiome(b.biome)}
                    suffix={biomeLine(b, entry.info.chance, luck)}
                  />
                ))
              ) : (
                <span className="muted small">Không có biome tăng tỉ lệ — roll ở đâu cũng như nhau</span>
              )}
            </div>
          )}
        </div>
        <div className="hero-stats">
          {entry.usedIn.length > 0 && (
            <>
              <Stat
                value={doneCount ? `${pending.length}/${entry.usedIn.length}` : entry.usedIn.length}
                label="công thức còn cần"
              />
              <Stat value={fmt(total)} label="tổng số lượng còn cần" />
            </>
          )}
          <a className="wiki-link" href={wikiUrl(entry.page)} target="_blank" rel="noreferrer">
            Mở wiki ↗
          </a>
        </div>
      </div>

      {entry.recipe && (
        <div className="card own-recipe">
          <h2>
            Cách chế tạo <span className="muted">· {entry.recipe.station}</span>
          </h2>
          <IngredientTable recipe={entry.recipe} onOpen={onOpen} tick={tick} onBiome={onBiome} />
          <FarmPlan recipe={entry.recipe} done={tick.done} onBiome={onBiome} />
        </div>
      )}

      {entry.usedIn.length > 0 ? (
        <>
          <div className="section-head">
            <h2>
              Dùng để chế tạo <span className="muted">({used.length})</span>
            </h2>
            <div className="controls">
              <div className="seg">
                {STATIONS.map((s) => (
                  <button key={s} className={s === station ? 'on' : ''} onClick={() => setStation(s)}>
                    {s === STATIONS[0] ? s : s.split(' ')[0]}
                  </button>
                ))}
              </div>
              <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sắp xếp">
                <option value="qtyAsc">Số lượng ↑</option>
                <option value="qty">Số lượng ↓</option>
                <option value="name">Tên A→Z</option>
              </select>
            </div>
          </div>
          <div className="tick-bar">
            <span className="muted small">
              Tick ô ☐ trên thẻ khi công thức đó <b>không cần {entry.name} nữa</b> (đã nộp đủ / đã chế xong).
            </span>
            {doneCount > 0 && (
              <span className="tick-actions">
                <label className="small">
                  <input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} /> Ẩn{' '}
                  {doneCount} đã tick
                </label>
                <button
                  className="chip"
                  onClick={() => clearDone(entry.usedIn.map((u) => dk(entry.key, u.item.name)))}
                >
                  Bỏ tick tất cả
                </button>
              </span>
            )}
          </div>
          <div className="uses">
            {used.map(({ item, qty }) => (
              <UseCard
                key={item.name}
                item={item}
                qty={qty}
                highlight={entry.key}
                onOpen={onOpen}
                checked={isDone(item.name)}
                onToggle={() => toggleDone(dk(entry.key, item.name))}
                done={done}
              />
            ))}
          </div>
        </>
      ) : (
        !entry.recipe && <p className="muted">Không có công thức nào dùng {entry.name}.</p>
      )}
      {entry.usedIn.length === 0 && entry.recipe && (
        <p className="muted small">{entry.name} hiện không được dùng làm nguyên liệu cho công thức nào.</p>
      )}
    </section>
  )
}

/** "+50% Luck … +10% Roll Speed" with the numbers colour-coded, plus the duration. */
function EffectLine({ effect, big }) {
  if (!effect) return null
  const parts = effect.text.split(/([+\-−]?[\d,.]+%?\s*(?:Base\s+)?(?:Luck|Roll Speed)|[x×][\d.]+)/i)
  return (
    <div className={'effect' + (big ? ' big' : '')}>
      <span className="effect-ico" aria-hidden>
        ✨
      </span>
      <span>
        {parts.map((p, i) =>
          i % 2 ? (
            <b key={i} className={/speed/i.test(p) ? 'eff-speed' : /^-|^−/.test(p) ? 'eff-neg' : 'eff-luck'}>
              {p}
            </b>
          ) : (
            p
          ),
        )}
        {effect.duration && <span className="effect-dur"> · ⏱ {effect.duration}</span>}
      </span>
    </div>
  )
}

function Stat({ value, label }) {
  return (
    <div className="stat">
      <b>{value}</b>
      <span>{label}</span>
    </div>
  )
}

function UseCard({ item, qty, highlight, onOpen, checked, onToggle, done }) {
  return (
    <article className={'card use' + (checked ? ' is-done' : '')}>
      <div className="use-head">
        <input
          type="checkbox"
          className="tick"
          checked={checked}
          onChange={onToggle}
          title={checked ? 'Bỏ đánh dấu' : 'Đánh dấu: công thức này không cần aura này nữa'}
          aria-label={`Đánh dấu ${item.name} không cần nữa`}
        />
        <button className="use-name" onClick={() => onOpen(item.name)}>
          <span className={'dot t-' + item.kind} />
          {item.name}
        </button>
        <span className="need">
          ×{fmt(qty)}
        </span>
      </div>
      <div className="use-meta">
        {TYPE_LABEL[item.kind]} · {item.station} · {item.ingredients.length} nguyên liệu
      </div>
      <EffectLine effect={item.effect} />
      <ul className="ings">
        {item.ingredients.map((ing) => (
          <li
            key={ing.name}
            className={
              (norm(ing.name) === highlight ? 'hl' : '') + (done.has(dk(norm(ing.name), item.name)) ? ' struck' : '')
            }
          >
            <button onClick={() => onOpen(ing.name)} title={ing.rarity ?? ''}>
              <span className="q">{fmt(ing.qty)}×</span>
              <span className={'dot t-' + ing.type} />
              {ing.name}
            </button>
          </li>
        ))}
      </ul>
    </article>
  )
}

function BiomeChip({ biome, suffix, on, onClick }) {
  return (
    <button
      className={'biome-chip' + (on ? ' on' : '')}
      style={{ '--bc': biomeColor(biome) }}
      onClick={onClick}
      title={`Xem các aura chế tạo được tăng tỉ lệ ở ${biome}`}
    >
      <span className="bdot" />
      {biome}
      {suffix !== undefined && suffix !== '' && <span className="bsuf">{suffix}</span>}
    </button>
  )
}

/** Groups the recipe's still-needed auras by the biome that boosts them. */
function FarmPlan({ recipe, done, onBiome }) {
  const luck = useLuck()
  const groups = new Map()
  const anywhere = []
  for (const ing of recipe.ingredients) {
    if (ing.type !== 'aura' || done.has(dk(norm(ing.name), recipe.name))) continue
    const info = byKey.get(norm(ing.name))?.info
    if (!info?.biomes.length) {
      anywhere.push(ing)
      continue
    }
    for (const b of info.biomes) {
      if (!groups.has(b.biome)) groups.set(b.biome, [])
      groups.get(b.biome).push({ ing, b, base: info.chance })
    }
  }
  if (!groups.size) return null
  const sorted = [...groups.entries()].sort((a, b) => b[1].length - a[1].length)
  return (
    <div className="farm">
      <h3>Nên roll ở biome nào?</h3>
      <div className="farm-grid">
        {sorted.map(([biome, list]) => (
          <div key={biome} className="farm-group" style={{ '--bc': biomeColor(biome) }}>
            <button className="farm-biome" onClick={() => onBiome(biome)}>
              <span className="bdot" />
              {biome}
            </button>
            <ul>
              {list.map(({ ing, b, base }) => (
                <li key={ing.name}>
                  <span>
                    {fmt(ing.qty)}× {ing.name}
                  </span>
                  <span className="muted">{biomeLine(b, base, luck)}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {anywhere.length > 0 && (
          <div className="farm-group" style={{ '--bc': '#5a6080' }}>
            <div className="farm-biome">Biome nào cũng được</div>
            <ul>
              {anywhere.map((ing) => (
                <li key={ing.name}>
                  <span>
                    {fmt(ing.qty)}× {ing.name}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  )
}

function IngredientTable({ recipe, onOpen, tick, onBiome }) {
  const { done, toggleDone } = tick
  const luck = useLuck()
  return (
    <table className="ing-table">
      <thead>
        <tr>
          <th className="tick-col" title="Đã đủ / không cần nữa">✓</th>
          <th>Nguyên liệu</th>
          <th className="num">Số lượng</th>
          <th>{luck !== 1 ? `Độ hiếm (luck ×${fmtLuck(luck)})` : 'Độ hiếm'}</th>
          <th>Biome tăng tỉ lệ</th>
        </tr>
      </thead>
      <tbody>
        {recipe.ingredients.map((ing) => (
          <tr key={ing.name} className={done.has(dk(norm(ing.name), recipe.name)) ? 'struck' : ''}>
            <td className="tick-col">
              <input
                type="checkbox"
                className="tick"
                checked={done.has(dk(norm(ing.name), recipe.name))}
                onChange={() => toggleDone(dk(norm(ing.name), recipe.name))}
                aria-label={`Đánh dấu ${ing.name} đã đủ`}
              />
            </td>
            <td>
              <button className="link" onClick={() => onOpen(ing.name)}>
                <span className={'dot t-' + ing.type} />
                {ing.name}
              </button>
            </td>
            <td className="num">{fmt(ing.qty)}</td>
            <td className="muted">{baseRarity(ing, luck)}</td>
            <td>
              <div className="cell-biomes">
                {(byKey.get(norm(ing.name))?.info?.biomes ?? []).map((b) => (
                  <BiomeChip
                    key={b.biome}
                    biome={b.biome}
                    onClick={() => onBiome(b.biome)}
                    suffix={biomeLine(b, byKey.get(norm(ing.name)).info.chance, luck)}
                  />
                ))}
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function baseRarity(ing, luck = 1) {
  const chance = byKey.get(norm(ing.name))?.info?.chance
  if (chance) return oddsText(chance, luck)
  return ing.rarity ? shortRarity(ing.rarity) : ing.type === 'aura' ? '—' : TYPE_LABEL[ing.type]
}

function shortRarity(r) {
  if (!r) return ''
  const m = r.match(/^1 in ([\d,]+)/i)
  return m ? '1 in ' + m[1] : r
}
