import { describe, expect, it } from 'vitest'
import { initialGame } from './game'
import type { GameState } from './game'
import { getUserSquad } from './engine'
import { LEAGUE_IDS } from './leagues'
import { PRESTIGE_TIERS, NEGOTIATION } from './lifetimeConfig'
import { MAX_SQUAD } from './squads'
import { listWorldMarket, listingKey, marketOpen, negotiateBlocker, openDemand, signPlayer, userTier, worldClubs } from './market'
import { buildDemand, respond } from './negotiation'
import { USER_KEY, applySeasonPoints, requiredTierIndex, tierIndexOf, tierOfPoints } from './prestigeTier'
import { resetWorld, worldClubByName } from './worldLeagues'
import { createRng } from './rng'

describe('Categoría del club por puntos (F a S)', () => {
  it('cada 20 puntos sube un escalón y S es el tope', () => {
    expect(PRESTIGE_TIERS.pointsPerTier).toBe(20)
    expect(tierOfPoints(0)).toBe('F')
    expect(tierOfPoints(19)).toBe('F')
    expect(tierOfPoints(20)).toBe('E')
    expect(tierOfPoints(99)).toBe('B')
    expect(tierOfPoints(100)).toBe('A')
    expect(tierOfPoints(120)).toBe('S')
    expect(tierOfPoints(999)).toBe('S')
  })

  it('liga y copa nacional valen 5 puntos, la Champions 15 y clasificar a la Champions 5', () => {
    const clubs = new Map([['A', 10], ['B', 10], ['C', 10], ['D', 10]])
    const book = applySeasonPoints({ A: 0, B: 0, C: 0, D: 0 }, clubs, { liga: ['A'], copa: ['B'], supercopa: [], champions: ['C'], championsSpot: ['A', 'D'] })
    expect(book.A).toBe(10) // liga 5 + clasificar a la Champions 5
    expect(book.D).toBe(5)
    expect(book.B).toBe(5)
    expect(book.C).toBe(15)
    // un club sin entrada arranca desde su prestigio
    const fresh = applySeasonPoints(undefined, new Map([['Z', 40]]), { liga: [], copa: [], supercopa: [], champions: [], championsSpot: [] })
    expect(fresh.Z).toBe(Math.round(40 * PRESTIGE_TIERS.startFactor))
  })

  it('los jugadores buenos exigen mejor categoría', () => {
    const at = (rating: number, age = 25) => requiredTierIndex({ id: 'x-' + rating, rating, age })
    expect(at(60)).toBeLessThanOrEqual(1)
    expect(at(95)).toBeGreaterThanOrEqual(5)
    expect(at(95)).toBeGreaterThan(at(70))
    // un veterano pide menos que el mismo jugador joven
    const young = requiredTierIndex({ id: 'v', rating: 90, age: 26 })
    const old = requiredTierIndex({ id: 'v', rating: 90, age: 34 })
    expect(old).toBeLessThanOrEqual(young)
  })
})

describe('Negociación', () => {
  const base = { price: 10_000_000, required: 3, clubTier: 3, salt: 's1', rivals: ['Club X'] }

  it('es determinista y la exigencia baja ronda a ronda hasta el mínimo', () => {
    const a = buildDemand(base)
    const b = buildDemand(base)
    expect(a).toEqual(b)
    expect(a.asks).toHaveLength(NEGOTIATION.maxRounds)
    expect(a.asks[0]).toBe(a.demand)
    expect(a.asks[a.asks.length - 1]).toBe(a.floor)
    for (let i = 1; i < a.asks.length; i++) expect(a.asks[i]).toBeLessThanOrEqual(a.asks[i - 1])
  })

  it('tu categoría por encima de la que exige rebaja lo que pide', () => {
    const same = buildDemand({ ...base, rivals: [] })
    const better = buildDemand({ ...base, clubTier: 6, rivals: [] })
    expect(better.demand).toBeLessThan(same.demand)
    expect(better.discount).toBeGreaterThan(0)
  })

  it('acepta, contraoferta, se ofende o rompe', () => {
    const d = buildDemand({ ...base, rivals: [] })
    expect(respond(d, 1, d.demand).status).toBe('accepted')
    const mid = respond(d, 1, Math.round(d.floor * 1.0))
    expect(mid.status).toBe('counter')
    expect(respond(d, 1, Math.round(d.floor * 0.5)).status).toBe('insulted')
    expect(respond(d, d.asks.length, d.floor - 1000 > d.floor * NEGOTIATION.insult ? d.floor - 1000 : d.floor * 0.9).status).toBe('walkaway')
    expect(respond(d, d.asks.length, d.floor).status).toBe('accepted')
  })
})

describe('Mercado de las 5 ligas', () => {
  resetWorld()
  const game: GameState = { ...initialGame(createRng(1)), clubPoints: { [USER_KEY]: 130 } }

  it('lista jugadores de todas las ligas', () => {
    expect(marketOpen(game)).toBe(true)
    const list = listWorldMarket(game)
    const leagues = new Set(list.map((l) => l.leagueId))
    expect(leagues.size).toBe(LEAGUE_IDS.length)
    // las claves no se repiten aunque los ids de jugador sí se repitan entre ligas
    expect(new Set(list.map(listingKey)).size).toBe(list.length)
    expect(worldClubs(game).length).toBeGreaterThan(150)
  })

  it('un jugador que exige más categoría de la que tienes no negocia', () => {
    const poor: GameState = { ...game, clubPoints: { [USER_KEY]: 0 } }
    expect(userTier(poor)).toBe(0)
    const star = listWorldMarket(poor).filter((l) => requiredTierIndex(l.player) >= 3)[0]
    expect(star).toBeDefined()
    expect(negotiateBlocker(poor, 999_000_000, star)).toMatch(/categoría/)
    expect(userTier(game)).toBe(tierIndexOf(130))
  })

  it('fichar a un jugador de otra liga lo saca de su club y lo pone en el tuyo', () => {
    const home = game.leagueId ?? 'esp'
    const target = listWorldMarket(game).find((l) => l.leagueId !== home && negotiateBlocker(game, 999_000_000, l) === null)
    expect(target).toBeDefined()
    if (!target) return
    const demand = openDemand(game, target)
    expect(demand.demand).toBeGreaterThan(0)
    const before = getUserSquad(game.league).length
    const league = signPlayer(game, target, demand.floor)
    expect(league).not.toBeNull()
    if (!league) return
    const mine = getUserSquad(league)
    expect(mine.length).toBe(Math.min(before + 1, MAX_SQUAD))
    const moved = mine.find((p) => p.id === `w-${target.leagueId}-${target.player.id}`)
    expect(moved).toBeDefined()
    // el club extranjero ya no lo tiene
    const club = worldClubByName(game.seed, game.season, target.teamName, home)
    expect(club?.team.squad.some((p) => p.id === target.player.id)).toBe(false)
  })
})
