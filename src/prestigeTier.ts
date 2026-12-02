import { NEGOTIATION, PLAYER_MIN_TIER, PLAYER_TIER_RULES, PRESTIGE_TIERS } from './lifetimeConfig'
import type { SimPlayer } from './players'
import { clamp } from './rng'

/* ==========================================================================
   Categoría del club (F a S) por puntos.
   - Cada 20 puntos sube un escalón (todo en lifetimeConfig.ts: PRESTIGE_TIERS).
   - Los puntos se ganan al cerrar la temporada: liga y copa 5, Champions 15 (supercopa 2) y 5 por clasificar a la Champions.
   - Los jugadores exigen una categoría mínima para negociar con un club (PLAYER_MIN_TIER).
   Los puntos viven en GameState.clubPoints, con el nombre del club como clave y 'user' para el tuyo.
   ========================================================================== */

export const USER_KEY = 'user'
export const MAX_TIER = PRESTIGE_TIERS.labels.length - 1

export function tierIndexOf(points: number): number {
  return clamp(Math.floor(points / PRESTIGE_TIERS.pointsPerTier), 0, MAX_TIER)
}

export function tierLabel(index: number): string {
  return PRESTIGE_TIERS.labels[clamp(index, 0, MAX_TIER)]
}

export function tierOfPoints(points: number): string {
  return tierLabel(tierIndexOf(points))
}

// Puntos con los que arranca un club que aún no tiene (según su prestigio 0-100 de siempre)
export function startPoints(prestige: number): number {
  return Math.round(Math.max(0, prestige) * PRESTIGE_TIERS.startFactor)
}

export type PointsBook = Record<string, number> | undefined

export function pointsOf(book: PointsBook, key: string, prestige: number): number {
  return book?.[key] ?? startPoints(prestige)
}

// Puntos que le faltan para el siguiente escalón (null en S)
export function pointsToNext(points: number): number | null {
  const idx = tierIndexOf(points)
  if (idx >= MAX_TIER) return null
  return (idx + 1) * PRESTIGE_TIERS.pointsPerTier - points
}

/* ---------- Lo que exige cada jugador ---------- */
function hash01(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0
  return (h % 10000) / 10000
}

export { hash01 }

// Escalón mínimo que exige un jugador para negociar: sale de su Val, de su edad y de su carácter (fijo por jugador)
export function requiredTierIndex(p: Pick<SimPlayer, 'id' | 'rating' | 'age'>): number {
  let tier = 0
  for (const [from, idx] of PLAYER_MIN_TIER) if (p.rating >= from) tier = idx
  if (p.age >= PLAYER_TIER_RULES.veteranAge) tier -= 1
  const mood = hash01('tier:' + p.id)
  if (mood < PLAYER_TIER_RULES.mood.easier) tier -= 1
  else if (mood > 1 - PLAYER_TIER_RULES.mood.harder) tier += 1
  return clamp(tier, 0, MAX_TIER)
}

// Rebaja que consigue tu club por estar por encima de lo que él exige
export function tierDiscount(clubTier: number, required: number): number {
  const surplus = Math.max(0, clubTier - required)
  return Math.min(NEGOTIATION.tierDiscountMax, surplus * NEGOTIATION.tierDiscount)
}

/* ---------- Puntos al cerrar la temporada ---------- */
export interface SeasonWins {
  liga: string[] // claves de club (nombre, o 'user')
  copa: string[]
  supercopa: string[]
  champions: string[]
  championsSpot: string[] // clasificados a la Champions de la temporada siguiente
}

// Devuelve el libro de puntos nuevo. prestigeOf da el prestigio de un club que aún no tiene entrada.
export function applySeasonPoints(
  book: PointsBook,
  allClubs: Map<string, number>, // clave -> prestigio (0-100)
  wins: SeasonWins,
): Record<string, number> {
  const next: Record<string, number> = { ...(book ?? {}) }
  for (const [key, prestige] of allClubs) if (next[key] === undefined) next[key] = startPoints(prestige)
  if (PRESTIGE_TIERS.decayPerSeason > 0) {
    for (const key of Object.keys(next)) next[key] = Math.max(0, next[key] - PRESTIGE_TIERS.decayPerSeason)
  }
  const add = (keys: string[], pts: number) => {
    for (const key of keys) next[key] = (next[key] ?? 0) + pts
  }
  add(wins.liga, PRESTIGE_TIERS.titles.liga)
  add(wins.copa, PRESTIGE_TIERS.titles.copa)
  add(wins.supercopa, PRESTIGE_TIERS.titles.supercopa)
  add(wins.champions, PRESTIGE_TIERS.titles.champions)
  add(wins.championsSpot, PRESTIGE_TIERS.qualify.champions)
  return next
}
