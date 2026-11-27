import { describe, expect, it } from 'vitest'
import { ROUNDS, TEAMS_PER_DIVISION } from './engine'
import { LEAGUE_IDS } from './leagues'
import { dropWorldCache, foreignLeagueIds, resetWorld, worldClubByName, worldPreseason, worldSeason } from './worldLeagues'

// Un resumen corto de lo que importa de una temporada de las otras ligas
const signature = (ws: ReturnType<typeof worldSeason>) =>
  JSON.stringify(
    ws.map((w) => [
      w.id,
      w.league.divisions[1].results.map((m) => `${m.home}-${m.away}:${m.hg}-${m.ag}`).join(','),
      w.domestic?.copa.champion ?? null,
      w.league.divisions[1].teams.map((t) => t.name + t.squad.map((p) => p.id + p.rating).join('')).join('|'),
    ]),
  )

describe('Las otras cuatro ligas de fondo', () => {
  resetWorld()
  const seed = 987654

  it('son las cuatro que no juegas, cada una con sus dos divisiones de 20 clubes', () => {
    const ws = worldSeason(seed, 1, ROUNDS, 'esp')
    expect(ws.map((w) => w.id)).toEqual(['ing', 'ita', 'ale', 'fra'])
    expect(foreignLeagueIds('ing')).toHaveLength(LEAGUE_IDS.length - 1)
    expect(foreignLeagueIds('ing')).not.toContain('ing')
    for (const w of ws) {
      expect(w.league.divisions[1].teams).toHaveLength(TEAMS_PER_DIVISION)
      expect(w.league.divisions[2].teams).toHaveLength(TEAMS_PER_DIVISION)
      expect(w.league.divisions[1].played).toBe(ROUNDS)
      expect(w.complete).toBe(true)
      expect(w.domestic).not.toBeNull()
    }
  })

  it('misma semilla, mismo mundo (también tras "recargar" la página)', () => {
    const a = signature(worldSeason(seed, 3, ROUNDS, 'esp'))
    dropWorldCache()
    const b = signature(worldSeason(seed, 3, ROUNDS, 'esp'))
    resetWorld()
    const c = signature(worldSeason(seed, 3, ROUNDS, 'esp'))
    expect(b).toBe(a)
    expect(c).toBe(a)
  }, 60_000)

  it('la temporada a medias es un trozo de la completa, y sin jugar no hay partidos', () => {
    const full = worldSeason(seed, 3, ROUNDS, 'esp')
    const mid = worldSeason(seed, 3, ROUNDS / 2, 'esp')
    const pre = worldSeason(seed, 3, 0, 'esp')
    for (let i = 0; i < full.length; i++) {
      const total = full[i].league.divisions[1].results
      const half = mid[i].league.divisions[1].results
      expect(half.length).toBe(total.filter((m) => m.round <= ROUNDS / 2).length)
      expect(mid[i].complete).toBe(false)
      expect(mid[i].domestic).toBeNull()
      expect(pre[i].league.divisions[1].results).toHaveLength(0)
    }
  })

  it('los clubes se encuentran por nombre (para la Champions) y los inventados no existen', () => {
    const pre = worldPreseason(seed, 3, 'esp')
    const team = pre[0].league.divisions[1].teams[2]
    const found = worldClubByName(seed, 3, team.name, 'esp')
    expect(found?.leagueId).toBe(pre[0].id)
    expect(found?.team.squad.length).toBeGreaterThan(15)
    expect(worldClubByName(seed, 3, 'SC Alvamar', 'esp')).toBeNull()
  })

  it('los jugadores evolucionan: la plantilla de la temporada 4 no es la de la 1', () => {
    const first = worldPreseason(seed, 1, 'esp')[0].league.divisions[1].teams[0].squad.map((p) => p.id)
    const later = worldPreseason(seed, 4, 'esp')[0].league.divisions[1].teams[0].squad.map((p) => p.id)
    expect(later.join()).not.toBe(first.join())
  }, 60_000)
})
