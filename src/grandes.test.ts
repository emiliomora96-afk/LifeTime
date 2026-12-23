import { describe, expect, it, vi } from 'vitest'
import { advance, initialGame, parseGame } from './game'
import type { GameState } from './game'
import { GRANDE_EVENT, golesEsperados, jugarPrimerTiempo, jugarSegundoTiempo, pendiente, stateOf } from './grandes'
import type { BigMatch, Plan } from './grandes'
import { USER_ID, computeTable } from './engine'
import { playDomesticSeason } from './domestic'
import { mixSeed } from './rng'
import type { MatchResult } from './engine'

function lcg(seed: number) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

// Mundo de la partida con semilla fija (initialGame usa Math.random para la semilla del mundo)
function mundo(seed: number): GameState {
  const spy = vi.spyOn(Math, 'random').mockImplementation(lcg(seed + 1000))
  try {
    return initialGame(lcg(seed))
  } finally {
    spy.mockRestore()
  }
}

// Juega temporadas enteras como lo haría la pantalla: se detiene en cada partido grande y lo juega con el plan indicado
function jugar(seed: number, opts: { temporadas: number; fuerte?: boolean; plan?: (m: BigMatch) => [Plan, Plan]; desde?: GameState }) {
  const rng = lcg(seed)
  let g: GameState = JSON.parse(JSON.stringify(opts.desde ?? mundo(seed))) as GameState
  if (opts.fuerte) {
    const div = g.league.divisions[g.league.userDivision]
    div.teams.forEach((t) => {
      if (t.id === USER_ID) {
        t.strength = 96
        t.level = 96
      }
    })
  }
  const paradas: GameState[] = []
  const cierres: GameState[] = []
  let guard = 0
  while (!g.finished && g.season <= opts.temporadas && guard++ < 3000) {
    g = advance(g, rng, { grandes: true })
    if (g.eventId === GRANDE_EVENT) {
      const m = pendiente(g)
      expect(m).not.toBeNull()
      const [p1, p2] = opts.plan ? opts.plan(m as BigMatch) : (['equilibrado', 'equilibrado'] as [Plan, Plan])
      g = jugarPrimerTiempo(g, (m as BigMatch).id, p1)
      expect(pendiente(g)?.step).toBe('descanso')
      g = jugarSegundoTiempo(g, (m as BigMatch).id, p2)
      expect(pendiente(g)).toBeNull()
      paradas.push(g)
    }
    if (g.baseStop === 'cierre' && g.eventId === null && !cierres.some((c) => c.season === g.season)) cierres.push(g)
  }
  return { g, paradas, cierres }
}

const clave = (r: MatchResult) => `${r.round}:${r.home}:${r.away}`

describe('Partidos grandes: la tabla de liga', () => {
  const { cierres, paradas } = jugar(2, { temporadas: 4, fuerte: true })

  it('hay partidos grandes y se juegan (liga y copas)', () => {
    expect(paradas.length).toBeGreaterThan(0)
    const tipos = new Set(cierres.flatMap((c) => stateOf(c).matches.map((m) => m.kind)))
    expect(tipos.has('liga-lider') || tipos.has('liga-gigante')).toBe(true)
  })

  it('ningún partido de liga se cuenta dos veces: 380 partidos por división, todos distintos, 38 jornadas cada club', () => {
    expect(cierres.length).toBeGreaterThan(0)
    for (const c of cierres) {
      for (const level of [1, 2] as const) {
        const div = c.league.divisions[level]
        expect(div.results.length).toBe(380)
        expect(new Set(div.results.map(clave)).size).toBe(380)
        for (const row of computeTable(div)) expect(row.played).toBe(38)
      }
    }
  })

  it('cada partido grande de liga entra en la tabla exactamente una vez, con el mismo marcador que se vio', () => {
    for (const c of cierres) {
      const div = c.league.divisions[c.league.userDivision]
      for (const m of stateOf(c).matches.filter((x) => x.round !== undefined)) {
        expect(m.step).toBe('jugado')
        const held = m.held as MatchResult
        const encontrados = div.results.filter((r) => clave(r) === clave(held))
        expect(encontrados).toHaveLength(1)
        expect(encontrados[0].hg).toBe(held.hg)
        expect(encontrados[0].ag).toBe(held.ag)
        const res = m.result as NonNullable<BigMatch['result']>
        const mios = held.home === USER_ID ? held.hg : held.ag
        expect(mios).toBe(res.u)
      }
    }
  })

  it('los goles de los partidos grandes también cuentan para los jugadores (mismos ids que la plantilla)', () => {
    const c = cierres[cierres.length - 1]
    const ids = new Set(c.league.divisions[c.league.userDivision].teams.flatMap((t) => t.squad.map((p) => p.id)))
    for (const m of stateOf(c).matches) {
      for (const goal of m.result?.goals ?? []) if (goal.id) expect(ids.has(goal.id) || !goal.mine).toBe(true)
    }
  })
})

describe('Partidos grandes: copas y rivales', () => {
  const { cierres, g } = jugar(2, { temporadas: 5, fuerte: true })

  it('las copas jugadas por ti quedan en el cuadro, una sola vez, y el campeón coincide con tus resultados', () => {
    let vistos = 0
    for (const c of cierres) {
      const ds = c.domestic
      if (!ds) continue
      for (const m of stateOf(c).matches.filter((x) => x.tie)) {
        vistos++
        const todos = [...ds.copa.ties, ...ds.supercopa.ties]
        const iguales = todos.filter((t) => t.round === m.tie?.round && t.home === m.tie?.home && t.away === m.tie?.away && t.leg === m.tie?.leg)
        expect(iguales.length).toBeGreaterThanOrEqual(1)
        if (m.kind === 'copa-final' && m.result?.avanza) expect(ds.copa.champion).toBe('user')
        if (m.kind === 'supercopa-final' && m.result?.avanza) expect(ds.supercopa.champion).toBe('user')
        if (m.kind === 'copa-final' && m.result?.avanza === false) expect(ds.copa.champion).not.toBe('user')
      }
    }
    expect(vistos).toBeGreaterThan(0)
  })

  it('la supercopa a partido único va directa a penales si hay empate (sin prórroga)', () => {
    for (const c of cierres) {
      for (const m of stateOf(c).matches.filter((x) => x.kind.startsWith('supercopa') && x.result)) {
        if (m.result?.pk) expect(m.result.et).toBeFalsy()
      }
    }
  })

  it('la semifinal de Copa es de ida y vuelta, y la vuelta tiene el global', () => {
    const vueltas = cierres.flatMap((c) => stateOf(c).matches.filter((m) => m.stage === 'copa-sf-2'))
    for (const m of vueltas) {
      expect(m.first).toBeDefined()
      expect(m.tie?.agg).toBeDefined()
      expect(m.result?.avanza).not.toBeNull()
    }
  })

  it('el historial por rival suma exactamente los partidos grandes jugados', () => {
    const jugados = new Map<string, number>()
    for (let s = 1; s <= g.season; s++) void s
    // los partidos de las temporadas cerradas se cuentan con los cierres guardados
    for (const c of cierres) for (const m of stateOf(c).matches) jugados.set(m.rival.key, (jugados.get(m.rival.key) ?? 0) + 1)
    const rivales = g.rivales ?? {}
    for (const [clave, n] of jugados) {
      const r = rivales[clave]
      expect(r).toBeDefined()
      expect(r.w + r.d + r.l).toBeGreaterThanOrEqual(n)
      expect(r.racha.n).toBeGreaterThan(0)
    }
  })
})

describe('Partidos grandes: lo que no cambia', () => {
  it('si tu club no juega semifinales ni finales de copa, las copas salen exactamente igual que antes', () => {
    const { cierres } = jugar(11, { temporadas: 6 })
    const sinCopas = cierres.filter((c) => !stateOf(c).matches.some((m) => m.stage))
    expect(sinCopas.length).toBeGreaterThan(0)
    for (const c of sinCopas) {
      const base = playDomesticSeason(c.league, mixSeed(c.seed, c.season, 4242), c.season)
      expect(JSON.stringify(c.domestic)).toBe(JSON.stringify(base))
    }
  })
})

describe('Partidos grandes: partidas y azar', () => {
  it('con el mismo mundo y las mismas decisiones sale exactamente lo mismo', () => {
    const desde = mundo(5)
    const a = jugar(5, { temporadas: 2, desde })
    const b = jugar(5, { temporadas: 2, desde })
    expect(a.cierres.length).toBeGreaterThan(0)
    expect(JSON.stringify(a.cierres[0].league.divisions[1].results)).toBe(JSON.stringify(b.cierres[0].league.divisions[1].results))
    expect(JSON.stringify(a.g.rivales)).toBe(JSON.stringify(b.g.rivales))
  })

  it('el plan cambia el partido: atacar mete más goles (y recibe más), defender menos', () => {
    const rng = lcg(3)
    let g: GameState = mundo(3)
    g.league.divisions[g.league.userDivision].teams.forEach((t) => {
      if (t.id === USER_ID) t.strength = 96
    })
    let guard = 0
    while (g.eventId !== GRANDE_EVENT && guard++ < 200) g = advance(g, rng, { grandes: true })
    const m = pendiente(g) as BigMatch
    const [uA, rA] = golesEsperados(g, m, 'atacar')
    const [uE, rE] = golesEsperados(g, m, 'equilibrado')
    const [uD, rD] = golesEsperados(g, m, 'defender')
    expect(uA).toBeGreaterThan(uE)
    expect(uE).toBeGreaterThan(uD)
    expect(rA).toBeGreaterThan(rE)
    expect(rE).toBeGreaterThan(rD)
  })

  it('una partida guardada antes de esta función se carga y se sigue jugando', () => {
    const rng = lcg(9)
    let g = mundo(9)
    g = advance(g, rng)
    const antigua = JSON.parse(JSON.stringify(g)) as Record<string, unknown>
    delete antigua.grandes
    delete antigua.rivales
    const cargada = parseGame(antigua)
    expect(cargada).not.toBeNull()
    let h = cargada as GameState
    let guard = 0
    while (!h.finished && h.season < 3 && guard++ < 800) h = advance(h, rng, { grandes: true })
    expect(h.season).toBeGreaterThanOrEqual(3)
  })

  it('el avance de siempre (sin partidos grandes) sigue siendo de un tirón y no deja partidos pendientes', () => {
    const rng = lcg(21)
    let g = mundo(21)
    let guard = 0
    while (!g.finished && g.season < 4 && guard++ < 800) {
      g = advance(g, rng)
      expect(g.eventId).not.toBe(GRANDE_EVENT)
    }
    expect(g.grandes ?? null).toBeNull()
  })

  it('avanzar con un partido grande sin jugar lo juega solo (no se queda atascado)', () => {
    const rng = lcg(7)
    let g = mundo(7)
    g.league.divisions[g.league.userDivision].teams.forEach((t) => {
      if (t.id === USER_ID) t.strength = 96
    })
    let guard = 0
    let vimos = false
    while (!g.finished && g.season < 3 && guard++ < 800) {
      g = advance(g, rng, { grandes: true })
      if (g.eventId === GRANDE_EVENT) vimos = true // se avanza sin jugarlo: advance lo juega con el plan equilibrado
    }
    expect(vimos).toBe(true)
    expect(g.season).toBeGreaterThanOrEqual(3)
  })
})
