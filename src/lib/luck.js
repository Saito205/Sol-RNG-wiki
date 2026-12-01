import { createContext, useContext } from 'react'
import data from '../data/recipes.json'

/*
 * Luck formula from the wiki (https://sol-rng.fandom.com/wiki/Luck):
 *   Luck = (((1 + Basic Luck) × Bonus Roll) + Special Luck) × VIP
 *   effective odds = 1 in floor(N / Luck)
 * Basic luck: gears + normal potions (additive). Special luck: one-roll potions (Heavenly, Godlike…).
 */

const raw = { gears: [], potions: [], special: [], buffs: [], ...data.luck }
const SPECIAL_MIN = 100 // effects of +10,000% or more are one-roll "special" buffs

export const gears = {
  right: raw.gears.filter((g) => g.slot === 'right'),
  left: raw.gears.filter((g) => g.slot === 'left'),
}
const usable = raw.potions.filter((p) => !p.sources.some((s) => s.includes('???')) && p.luck > -50 && p.luck < 1e6)
const groupOf = (p) => (p.sources.every((s) => s.startsWith('Strange Potion')) ? 'Strange' : p.group)
export const basicPotions = usable.filter((p) => p.luck < SPECIAL_MIN).map((p) => ({ ...p, group: groupOf(p) }))
export const specialPotions = usable.filter((p) => p.luck >= SPECIAL_MIN).sort((a, b) => a.luck - b.luck)

/** Achievements, NPC/quest blessings, event buffs (non-potion, additive). */
export const buffs = raw.buffs

export const DEFAULT_SETUP = {
  right: '',
  left: '',
  potions: [],
  buffs: [],
  custom: [], // [{ name, pct, on }] buffs the user typed in (wiki may not list them yet)
  special: '',
  vip: false,
  vipPlus: false,
  bonus: false,
  extra: 0,
}

const byName = (list, name) => list.find((x) => x.name === name)

export function computeLuck(setup) {
  const s = { ...DEFAULT_SETUP, ...setup }
  const right = byName(gears.right, s.right)
  const left = byName(gears.left, s.left)
  const potions = s.potions.map((n) => byName(basicPotions, n)).filter(Boolean)
  const special = byName(specialPotions, s.special)
  const buffLuck =
    s.buffs.map((n) => byName(buffs, n)?.luck ?? 0).reduce((t, x) => t + x, 0) +
    s.custom.filter((c) => c.on !== false).reduce((t, c) => t + (+c.pct || 0) / 100, 0)
  const basic = (right?.luck ?? 0) + (left?.luck ?? 0) + potions.reduce((t, p) => t + p.luck, 0) + buffLuck + (+s.extra || 0) / 100
  const bonusMult = s.bonus ? (left?.bonusRoll ?? 2) : 1
  const vipMult = s.vip && s.vipPlus ? 1.3 : s.vip || s.vipPlus ? 1.2 : 1
  const total = Math.max(0.01, ((1 + basic) * bonusMult + (special?.luck ?? 0)) * vipMult)
  return { total, basic, bonusMult, special: special?.luck ?? 0, vipMult }
}

/** N → floor(N / luck), never better than 1 in 1. */
export const effOdds = (n, luck) => (n ? Math.max(1, Math.floor(n / luck)) : n)

export const LuckContext = createContext(1)
export const useLuck = () => useContext(LuckContext)

export const fmtLuck = (x) =>
  x >= 1000 ? Math.round(x).toLocaleString('en-US') : (Math.round(x * 100) / 100).toLocaleString('en-US')
