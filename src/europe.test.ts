import { describe, expect, it } from 'vitest'
import { advance, initialGame } from './game'
import type { GameState } from './game'
import { ROUNDS, USER_ID, computeTable } from './engine'
import type { SimTeam } from './engine'
import {
  EUROPE,
  EUROPE_IDS,
  QUALIFIED_POSITIONS,
  SUPERCUP,
  buildEurope,
  buildEuropeFromLeague,
  qualifyFor,
  rankedFirstDivision,
  spanishQualifiers,
  WILDCARD_LAST_POSITION,
  foreignTables,
  userQualification,
} from './europe'
import { foreignLeagueIds, worldSeason } from './worldLeagues'
import { activeLeague } from './activeLeague'

// Paso 8: clasificación a Europa. Las tres competiciones clasifican por posición en 1.ª división;
// la Supercopa la juegan los campeones de las dos primeras (se resuelve en el Paso 9).

function playToClose(): GameState {
  let game = initialGame()
  for (let guard = 0; guard < 40; guard++) {
    if (game.eventId === null && game.baseStop === 'cierre') return game
    game = advance(game)
  }
  throw new Error('La temporada nunca llegó al cierre')
}

describe('Paso 8: reglas de clasificación', () => {
  it('cada posición lleva a la competición correcta', () => {
    expect([1, 2, 3, 4].map(qualifyFor)).toEqual(['champions', 'champions', 'champions', 'champions'])
    expect([5, 6].map(qualifyFor)).toEqual(['europa', 'europa'])
    expect(qualifyFor(7)).toBe('conferencia')
    expect([8, 12, 20].map(qualifyFor)).toEqual([null, null, null])
  })

  it('las posiciones de las competiciones no se repiten ni dejan huecos', () => {
    const all = EUROPE.flatMap((c) => c.positions).sort((a, b) => a - b)
    expect(all).toEqual(Array.from({ length: QUALIFIED_POSITIONS }, (_, i) => i + 1))
  })

  it('la Supercopa se juega entre campeones de competiciones que existen', () => {
    expect(SUPERCUP.between).toHaveLength(2)
    for (const id of SUPERCUP.between) expect(EUROPE_IDS).toContain(id)
  })
})

describe('Paso 8: competiciones armadas al cerrar la temporada', () => {
  const closes = Array.from({ length: 12 }, playToClose)

  it('cada competición tiene todos sus clubes y nadie se repite', () => {
    for (const game of closes) {
      const europe = buildEuropeFromLeague(game.league, 2, 123)
      const names = new Set<string>()
      for (const comp of EUROPE) {
        const field = europe.fields[comp.id]
        expect(field).toHaveLength(comp.fieldSize)
        for (const e of field) {
          expect(Number.isFinite(e.level)).toBe(true)
          expect(e.level).toBeGreaterThanOrEqual(62)
          expect(e.level).toBeLessThanOrEqual(90)
          expect(names.has(e.id)).toBe(false) // ni dentro de una competición ni entre ellas
          names.add(e.id)
        }
      }
    }
  })

  it('los españoles que clasifican son los de 1.ª división en su orden de liga', () => {
    for (const game of closes) {
      const ranked = rankedFirstDivision(game.league)
      const europe = buildEuropeFromLeague(game.league, 2, 5)
      for (const comp of EUROPE) {
        const expected = ranked.filter((_, i) => qualifyFor(i + 1) === comp.id).map((t) => `esp-${t.id}`)
        const got = europe.fields[comp.id].filter((e) => e.country === 'ESP').map((e) => e.id)
        expect(got.sort()).toEqual(expected.sort())
      }
    }
  })

  it('tu club en 2.ª no clasifica a nada', () => {
    for (const game of closes) {
      expect(game.league.userDivision).toBe(2)
      expect(buildEuropeFromLeague(game.league, 2, 9).user).toBeNull()
      expect(userQualification(game.league).competition).toBeNull()
    }
  })

  it('los invitados son más fuertes cuanto más importante es la competición', () => {
    const europe = buildEuropeFromLeague(closes[0].league, 2, 77)
    const avg = (id: (typeof EUROPE_IDS)[number]) => {
      const inv = europe.fields[id].filter((e) => e.country !== 'ESP')
      return inv.reduce((n, e) => n + e.level, 0) / inv.length
    }
    expect(avg('champions')).toBeGreaterThan(avg('europa'))
    expect(avg('europa')).toBeGreaterThan(avg('conferencia'))
  })

  it('con la misma semilla sale lo mismo', () => {
    const a = buildEuropeFromLeague(closes[0].league, 2, 42)
    const b = buildEuropeFromLeague(closes[0].league, 2, 42)
    expect(a).toEqual(b)
  })

  it('spanishQualifiers lista 4, 2 y 1 clubes', () => {
    const q = spanishQualifiers(closes[0].league)
    expect([q.champions.length, q.europa.length, q.conferencia.length]).toEqual([4, 2, 1])
  })
})

describe('Paso 8: tu club puede clasificarse', () => {
  const ranked = rankedFirstDivision(playToClose().league)
  const asUser = (position: number): SimTeam[] => ranked.map((t, i) => (i === position - 1 ? { ...t, id: USER_ID, name: '' } : t.id === USER_ID ? { ...t, id: 9999 } : t))

  it('en cada posición de clasificación te ponen en la competición que toca', () => {
    for (let pos = 1; pos <= QUALIFIED_POSITIONS; pos++) {
      const europe = buildEurope(asUser(pos), 2, 1)
      expect(europe.user).toBe(qualifyFor(pos))
      const field = europe.fields[qualifyFor(pos)!]
      expect(field.filter((e) => e.user)).toHaveLength(1)
    }
  })

  it('fuera de los puestos europeos no apareces en ninguna', () => {
    const europe = buildEurope(asUser(QUALIFIED_POSITIONS + 1), 2, 1)
    expect(europe.user).toBeNull()
    for (const id of EUROPE_IDS) expect(europe.fields[id].some((e) => e.user)).toBe(false)
  })
})

describe('Paso 8: dentro del flujo del juego', () => {
  it('al cerrar la temporada se guarda la Europa de la siguiente y el historial lo recuerda', () => {
    let game = playToClose()
    expect(game.europe).toBeNull() // en la temporada 1 todavía no hay Europa
    for (let i = 0; i < 6 && game.season === 1; i++) game = advance(game)
    expect(game.season).toBe(2)
    expect(game.europe).not.toBeNull()
    expect(game.europe?.season).toBe(2)
    for (const comp of EUROPE) expect(game.europe?.fields[comp.id]).toHaveLength(comp.fieldSize)
    expect(game.history[0].europe).toBeNull() // empiezas en 2.ª: no clasificas
  })
})

describe('Las otras ligas clasifican a Europa por su posición real', () => {
  // Cierra la temporada 1 y se queda con la Europa de la 2: las otras 4 ligas ya jugaron su temporada de fondo
  let game = playToClose()
  for (let i = 0; i < 8 && game.season === 1; i++) game = advance(game)
  const europe = game.europe!
  const worlds = worldSeason(game.seed, 1, ROUNDS, game.leagueId)

  const finalTable = (w: (typeof worlds)[number]) => {
    const div = w.league.divisions[1]
    const byId = new Map(div.teams.map((t) => [t.id, t]))
    return computeTable(div).map((r) => byId.get(r.id)!.name)
  }

  it('las 4 ligas de fondo terminaron su temporada completa, con copa y supercopa', () => {
    expect(worlds).toHaveLength(foreignLeagueIds(game.leagueId).length)
    for (const w of worlds) {
      expect(w.complete).toBe(true)
      expect(w.league.divisions[1].played).toBe(ROUNDS)
      expect(w.domestic).not.toBeNull()
      expect(w.domestic!.copa.champion).toBeTruthy()
      expect(w.domestic!.supercopa.champion).toBeTruthy()
    }
  })

  it('el 1.º-4.º de cada liga está en la Champions, el 5.º-6.º en Europa League y el 7.º en la Copa Horizonte', () => {
    for (const w of worlds) {
      const names = finalTable(w)
      for (const comp of EUROPE) {
        const expected = names.filter((_, i) => qualifyFor(i + 1) === comp.id)
        const got = europe.fields[comp.id].filter((e) => e.country === w.def.code).map((e) => e.name)
        for (const n of expected) expect(got).toContain(n)
      }
    }
  })

  it('los clasificados que no son de tu liga no se repiten en ninguna competición', () => {
    const seen = new Set<string>()
    for (const comp of EUROPE) {
      for (const e of europe.fields[comp.id]) {
        expect(seen.has(e.name || e.id)).toBe(false)
        seen.add(e.name || e.id)
      }
    }
  })

  it('las plazas libres van a clubes que quedaron entre el 8.º y el 10.º de su liga (o de Portugal y Países Bajos)', () => {
    const near = new Set<string>()
    const all = new Map<string, number>()
    for (const w of worlds) {
      finalTable(w).forEach((n, i) => {
        all.set(n, i + 1)
        if (i + 1 > QUALIFIED_POSITIONS && i + 1 <= WILDCARD_LAST_POSITION) near.add(n)
      })
    }
    for (const comp of EUROPE) {
      for (const e of europe.fields[comp.id]) {
        const pos = all.get(e.name)
        if (pos === undefined) continue // tu liga, Portugal o Países Bajos
        expect(pos <= WILDCARD_LAST_POSITION).toBe(true)
        if (pos > QUALIFIED_POSITIONS) expect(near.has(e.name)).toBe(true)
      }
    }
  })

  it('un club que quedó entre los 4 primeros de otra liga nunca juega una competición menor a la que ganó', () => {
    const order = ['champions', 'europa', 'conferencia']
    for (const w of worlds) {
      finalTable(w).slice(0, QUALIFIED_POSITIONS).forEach((name, i) => {
        const earned = order.indexOf(qualifyFor(i + 1)!)
        const playing = EUROPE.filter((c) => europe.fields[c.id].some((e) => e.name === name)).map((c) => order.indexOf(c.id))
        expect(playing).toHaveLength(1)
        expect(playing[0]).toBe(earned)
      })
    }
  })

  it('con la misma partida sale lo mismo y el nivel de los clasificados es el real de su plantilla', () => {
    const a = foreignTables(game.seed, 2, activeLeague())
    const b = foreignTables(game.seed, 2, activeLeague())
    expect(a).toEqual(b)
    expect(a).toHaveLength(4)
    for (const t of a) {
      expect(t.ranked).toHaveLength(20)
      for (const c of t.ranked) expect(c.level).toBeGreaterThan(40)
    }
    // los clasificados por posición entran con el nivel real de su plantilla (acotado entre 62 y 90)
    for (const t of a) {
      t.ranked.slice(0, QUALIFIED_POSITIONS).forEach((c, i) => {
        const comp = qualifyFor(i + 1)!
        const entrant = europe.fields[comp].find((e) => e.name === c.name)!
        expect(entrant.level).toBeCloseTo(Math.round(Math.min(90, Math.max(62, c.level)) * 10) / 10, 1)
      })
    }
  })

  it('sin clasificación real (sin semilla de partida) sigue funcionando como antes: invitados por nivel', () => {
    const legacy = buildEuropeFromLeague(game.league, 2, 5)
    for (const comp of EUROPE) expect(legacy.fields[comp.id]).toHaveLength(comp.fieldSize)
  })
})
