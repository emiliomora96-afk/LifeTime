import { describe, expect, it } from 'vitest'
import { advance, initialGame } from './game'
import type { GameState } from './game'
import { TOTAL_SEASONS } from './config'
import { bidRoll, stayChance } from './market'

function rngFrom(seed: number) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

// Recorre paradas hasta juntar avisos de contrato y de salida
function collect(seed: number) {
  const rng = rngFrom(seed)
  let g: GameState = initialGame(rng)
  const found = { contrato: [] as GameState['notices'], salida: [] as GameState['notices'] }
  for (let i = 0; i < 90 && !g.finished; i++) {
    for (const n of g.notices) if (n.kind === 'contrato' || n.kind === 'salida') found[n.kind].push(n)
    g = advance(g, rng)
  }
  return { g, found }
}

describe('Clubes grandes que pujan en los avisos de contrato y de salida', () => {
  const { found } = collect(12345)

  it('la carrera dura 100 temporadas', () => {
    expect(TOTAL_SEASONS).toBe(100)
  })

  it('un contrato que termina muestra las pujas con prima y sueldo, y las opciones cuestan dinero con riesgo', () => {
    const withBids = found.contrato.filter((n) => n.bids && n.bids.length > 0)
    expect(withBids.length).toBeGreaterThan(0)
    for (const n of withBids) {
      for (const b of n.bids ?? []) {
        expect(b.bonus).toBeGreaterThan(0)
        expect(b.salary).toBeGreaterThan(0)
      }
      const igualar = n.options.find((o) => o.id === 'igualar')
      const superar = n.options.find((o) => o.id === 'superar')
      expect(igualar?.budget).toBe(-(n.bids?.[0].bonus ?? 0))
      expect((superar?.budget ?? 0) < (igualar?.budget ?? 0)).toBe(true) // superar cuesta más
      expect((superar?.chance ?? 0) >= (igualar?.chance ?? 1)).toBe(true) // y se queda con más probabilidad
      expect(n.options.some((o) => o.leaveAtEndId)).toBe(true)
    }
  })

  it('quien quiere irse recibe traspasos reales de los clubes que pujan', () => {
    const withBids = found.salida.filter((n) => n.bids && n.bids.length > 0)
    expect(withBids.length).toBeGreaterThan(0)
    for (const n of withBids) {
      const sales = n.options.filter((o) => o.removePlayerId)
      expect(sales).toHaveLength(n.bids?.length ?? 0)
      for (const o of sales) expect(o.budget).toBeGreaterThan(0)
    }
  })

  it('el sorteo de una opción siempre da lo mismo para la misma partida y aviso', () => {
    const g = initialGame(rngFrom(1))
    expect(bidRoll(g, 'aviso-1', 'igualar')).toBe(bidRoll(g, 'aviso-1', 'igualar'))
    expect(bidRoll(g, 'aviso-1', 'igualar')).toBeGreaterThanOrEqual(0)
    expect(bidRoll(g, 'aviso-1', 'igualar')).toBeLessThan(1)
  })

  it('ofrecer más prima aumenta la probabilidad de que se quede', () => {
    const g = initialGame(rngFrom(2))
    const bids = [{ club: 'X', leagueId: 'esp' as const, tier: 3, bonus: 1_000_000, salary: 2_000_000 }]
    expect(stayChance(g, 1_250_000, bids)).toBeGreaterThan(stayChance(g, 1_000_000, bids))
    expect(stayChance(g, 1_000_000, bids)).toBeGreaterThan(stayChance(g, 500_000, bids))
    expect(stayChance(g, 500_000, [])).toBe(1) // sin pujas se queda siempre
  })
})
