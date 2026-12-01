import { useState } from 'react'
import { basicPotions, buffs, DEFAULT_SETUP, fmtLuck, gears, specialPotions } from './lib/luck.js'

const pct = (x) => (x >= 0 ? '+' : '') + Math.round(x * 100).toLocaleString('en-US') + '%'

const normQ = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

export default function LuckPanel({ setup, setSetup, result, onClose }) {
  const [q, setQ] = useState('')
  const set = (patch) => setSetup({ ...setup, ...patch })
  const right = gears.right.find((g) => g.name === setup.right)
  const left = gears.left.find((g) => g.name === setup.left)

  const nq = normQ(q)
  // match on name, sources, or note; always keep the currently selected entry visible
  const hit = (x, selected) =>
    !nq || selected || normQ([x.name, ...(x.sources ?? []), x.note ?? ''].join(' ')).includes(nq)
  const rightList = gears.right.filter((g) => hit(g, g.name === setup.right))
  const leftList = gears.left.filter((g) => hit(g, g.name === setup.left))
  const potionList = basicPotions.filter((p) => hit(p, setup.potions.includes(p.name)))
  const specialList = specialPotions.filter((p) => hit(p, p.name === setup.special))
  const buffList = buffs.filter((b) => hit({ ...b, sources: [b.tab] }, setup.buffs.includes(b.name)))
  const count = (list, all) => (nq ? ` (${list.length}/${all.length})` : '')

  const toggleBuff = (b) => {
    const on = setup.buffs.includes(b.name)
    // achievement buffs replace each other (Skilled! → Expert! → …); same for I/II tiers
    const rest = setup.buffs.filter((n) => buffs.find((x) => x.name === n)?.group !== b.group)
    set({ buffs: on ? rest : [...rest, b.name] })
  }

  const [cName, setCName] = useState('')
  const [cPct, setCPct] = useState('')
  const addCustom = (e) => {
    e.preventDefault()
    if (!cName.trim() || !+cPct) return
    set({ custom: [...setup.custom, { name: cName.trim(), pct: +cPct, on: true }] })
    setCName('')
    setCPct('')
  }
  const patchCustom = (i, patch) => set({ custom: setup.custom.map((c, j) => (j === i ? { ...c, ...patch } : c)) })
  const customList = setup.custom.map((c, i) => [c, i]).filter(([c]) => !nq || normQ(c.name).includes(nq))

  const togglePotion = (p) => {
    const on = setup.potions.includes(p.name)
    // potions of the same family (Fortune I/II/III…) don't stack: keep only one per group
    const rest = setup.potions.filter((n) => basicPotions.find((x) => x.name === n)?.group !== p.group)
    set({ potions: on ? rest : [...rest, p.name] })
  }

  return (
    <div className="luck-panel card" role="dialog" aria-label="Thiết lập luck">
      <div className="lp-head">
        <div>
          <h2>Gear, potion &amp; buff đang dùng</h2>
          <p className="muted small">Tỉ lệ mọi aura sẽ hiển thị theo luck này: 1 in N → 1 in ⌊N ÷ Luck⌋.</p>
        </div>
        <div className="lp-total">
          <span className="muted small">Tổng luck</span>
          <b>×{fmtLuck(result.total)}</b>
        </div>
      </div>

      <div className="lp-search">
        <input
          type="search"
          className="filter"
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && (q ? setQ('') : onClose())}
          placeholder="🔍 Tìm gear / potion… (vd. fortune, heavenly, jewelry, zeus)"
        />
      </div>

      <div className="lp-grid">
        <section>
          <h3>Gear</h3>
          <label className="lp-field">
            <span>Tay phải{count(rightList, gears.right)}</span>
            <select value={setup.right} onChange={(e) => set({ right: e.target.value })}>
              <option value="">— Không —</option>
              {rightList.map((g) => (
                <option key={g.name} value={g.name}>
                  {g.name} ({pct(g.luck)})
                </option>
              ))}
            </select>
          </label>
          {right && <p className="lp-note">{right.note}</p>}
          <label className="lp-field">
            <span>Tay trái{count(leftList, gears.left)}</span>
            <select value={setup.left} onChange={(e) => set({ left: e.target.value })}>
              <option value="">— Không —</option>
              {leftList.map((g) => (
                <option key={g.name} value={g.name}>
                  {g.name}
                  {g.luck ? ` (${pct(g.luck)})` : ''}
                  {g.bonusRoll ? ` (bonus roll ×${g.bonusRoll})` : ''}
                </option>
              ))}
            </select>
          </label>
          {left && <p className="lp-note">{left.note}</p>}

          <h3>Khác</h3>
          <label className="lp-check">
            <input type="checkbox" checked={setup.vip} onChange={(e) => set({ vip: e.target.checked })} /> VIP (×1.2)
          </label>
          <label className="lp-check">
            <input type="checkbox" checked={setup.vipPlus} onChange={(e) => set({ vipPlus: e.target.checked })} />{' '}
            VIP+ (×1.2, có cả VIP = ×1.3)
          </label>
          <label className="lp-check">
            <input type="checkbox" checked={setup.bonus} onChange={(e) => set({ bonus: e.target.checked })} /> Đang ở
            lượt bonus roll (×{left?.bonusRoll ?? 2})
          </label>
          <label className="lp-field">
            <span>Luck cộng thêm (%)</span>
            <input
              type="number"
              className="filter"
              value={setup.extra}
              onChange={(e) => set({ extra: e.target.value })}
              placeholder="vd. 100 cho talisman +100%"
            />
          </label>
        </section>

        <section>
          <h3>Potion (luck thường){count(potionList, basicPotions)}</h3>
          {!potionList.length && <p className="muted small">Không có potion nào khớp.</p>}
          <div className="lp-potions">
            {potionList.map((p) => (
              <label key={p.name} className="lp-check" title={p.sources.join(', ')}>
                <input type="checkbox" checked={setup.potions.includes(p.name)} onChange={() => togglePotion(p)} />
                <span className="lp-pname">
                  {p.name} <span className="muted">· {p.sources[0]}</span>
                </span>
                <span className={p.luck < 0 ? 'neg' : 'pos'}>{pct(p.luck)}</span>
              </label>
            ))}
          </div>
          <h3>Potion 1 lượt (special){count(specialList, specialPotions)}</h3>
          <select value={setup.special} onChange={(e) => set({ special: e.target.value })}>
            <option value="">— Không —</option>
            {specialList.map((p) => (
              <option key={p.name} value={p.name}>
                {p.sources[0]} (+{fmtLuck(p.luck)})
              </option>
            ))}
          </select>
        </section>
      </div>

      <section className="lp-buffs">
        <h3>Buff khác — thành tựu, NPC, sự kiện…{count(buffList, buffs)}</h3>
        <div className="lp-potions">
          {customList.map(([c, i]) => (
            <div key={i} className="lp-check lp-custom">
              <input type="checkbox" checked={c.on !== false} onChange={(e) => patchCustom(i, { on: e.target.checked })} />
              <span className="lp-pname">
                {c.name} <span className="muted">· tự thêm</span>
              </span>
              <span className={c.pct < 0 ? 'neg' : 'pos'}>{pct(c.pct / 100)}</span>
              <button
                className="lp-del"
                title="Xoá buff này"
                onClick={() => set({ custom: setup.custom.filter((_, j) => j !== i) })}
              >
                ✕
              </button>
            </div>
          ))}
          {buffList.map((b) => (
            <label key={b.name} className="lp-check">
              <input type="checkbox" checked={setup.buffs.includes(b.name)} onChange={() => toggleBuff(b)} />
              <span className="lp-pname">
                {b.name} <span className="muted">· {b.tab}</span>
              </span>
              <span className={b.luck < 0 ? 'neg' : 'pos'}>{pct(b.luck)}</span>
            </label>
          ))}
        </div>
        <form className="lp-add" onSubmit={addCustom}>
          <input
            className="filter"
            value={cName}
            onChange={(e) => setCName(e.target.value)}
            placeholder="Buff chưa có trong danh sách, vd. A Little Encouragement"
          />
          <input
            className="filter lp-add-pct"
            type="number"
            value={cPct}
            onChange={(e) => setCPct(e.target.value)}
            placeholder="% luck"
          />
          <button className="chip primary" type="submit" disabled={!cName.trim() || !+cPct}>
            + Thêm buff
          </button>
        </form>
      </section>

      <div className="lp-foot">
        <code className="lp-formula">
          ((1 + {fmtLuck(result.basic)}) × {result.bonusMult} + {fmtLuck(result.special)}) × {result.vipMult} ={' '}
          <b>{fmtLuck(result.total)}</b>
        </code>
        <div className="controls">
          <button className="chip" onClick={() => setSetup(DEFAULT_SETUP)}>
            Đặt lại
          </button>
          <button className="chip primary" onClick={onClose}>
            Xong
          </button>
        </div>
      </div>
      <p className="muted small">
        Hiệu ứng có điều kiện (theo biome, mỗi N lượt, talisman…) không tự tính — nhập vào ô “Luck cộng thêm”. Aura
        có tỉ lệ cố định (không bị luck ảnh hưởng) vẫn bị chia theo luck ở đây.
      </p>
    </div>
  )
}
