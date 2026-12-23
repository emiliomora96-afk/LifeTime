import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import GrandesScreen from './GrandesScreen'
import { advance, initialGame, parseGame } from './game'
import type { GameState } from './game'
import { GRANDE_EVENT, jugarPrimerTiempo, jugarSegundoTiempo, partidoActual } from './grandes'
import { USER_ID } from './engine'
import { ASISTENTES } from './asistentes'
import type { Club } from './types'

const CLUB: Club = {
  league: 'España', division: 2, name: 'Club de Prueba', city: 'Santo Domingo',
  primaryColor: '#c62828', secondaryColor: '#ffffff', crestShape: 'classic', stadium: 'Estadio Test', budget: 2_000_000,
}

function lcg(seed: number) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

// Una partida con un partido grande por jugar (mundo de semilla fija; el club se hace fuerte para llegar a las copas)
function enPartidoGrande(): GameState {
  const spy = vi.spyOn(Math, 'random').mockImplementation(lcg(1002))
  let g: GameState
  try {
    g = initialGame(lcg(2))
  } finally {
    spy.mockRestore()
  }
  g.league.divisions[g.league.userDivision].teams.forEach((t) => {
    if (t.id === USER_ID) t.strength = 96
  })
  const rng = lcg(2)
  let guard = 0
  while (g.eventId !== GRANDE_EVENT && guard++ < 200) g = advance(g, rng, { grandes: true })
  expect(g.eventId).toBe(GRANDE_EVENT)
  return g
}

const render = (g: GameState) => renderToStaticMarkup(<GrandesScreen club={CLUB} game={g} onGame={() => {}} onContinue={() => {}} />)

describe('Pantalla de partido grande', () => {
  it('la previa muestra escudos, posiciones, figura, asistente, historial y los tres planes', () => {
    const g = enPartidoGrande()
    const m = partidoActual(g)!
    const html = render(g)
    expect(html).toContain('Partido grande')
    expect(html).toContain('Club de Prueba')
    expect(html).toContain(m.rival.name)
    expect(html).toContain('Primer duelo en un partido grande')
    expect(html).toContain('⭐') // figura de cada equipo
    expect(html).toContain('º ·') // posiciones
    expect(html).toContain(ASISTENTES.esp.nombre)
    expect(html).toContain('Atacar')
    expect(html).toContain('Equilibrado')
    expect(html).toContain('Defender')
    expect(html).toContain('Jugar el primer tiempo')
    expect((html.match(/class="escudo"/g) ?? []).length).toBe(2) // los dos escudos
  })

  it('al descanso muestra el marcador y deja cambiar el plan una vez; al final, el resultado y el comentario', () => {
    let g = enPartidoGrande()
    const id = partidoActual(g)!.id
    g = jugarPrimerTiempo(g, id, 'atacar')
    const descanso = render(g)
    expect(descanso).toContain('Descanso')
    expect(descanso).toContain('Plan del segundo tiempo')
    expect(descanso).toContain('Mantienes el plan')
    g = jugarSegundoTiempo(g, id, 'defender')
    const m = partidoActual(g)!
    expect(m.step).toBe('jugado')
    const final = render(g)
    expect(final).toContain('Final')
    expect(final).toContain('Continuar')
    expect(final).toContain(m.comment!.slice(0, 20).replace(/'/g, '&#x27;'))
    expect(m.plan1).toBe('atacar')
    expect(m.plan2).toBe('defender')
  })

  it('guardar y cargar a mitad de un partido grande deja seguir donde se estaba', () => {
    let g = enPartidoGrande()
    const id = partidoActual(g)!.id
    g = jugarPrimerTiempo(g, id, 'atacar')
    const cargada = parseGame(JSON.parse(JSON.stringify(g)))!
    expect(cargada).not.toBeNull()
    expect(partidoActual(cargada)?.step).toBe('descanso')
    expect(partidoActual(cargada)?.half).toEqual(partidoActual(g)?.half)
    const fin = jugarSegundoTiempo(cargada, id, 'atacar')
    const igual = jugarSegundoTiempo(g, id, 'atacar')
    expect(partidoActual(fin)?.result).toEqual(partidoActual(igual)?.result)
    // y la temporada sigue: se continúa hasta el siguiente tramo sin atascarse
    const seguir = advance(fin, lcg(5), { grandes: true })
    expect(seguir.finished).toBe(false)
    expect(seguir.round >= fin.round).toBe(true)
  })

  it('con el mercado cerrado mientras dura un partido grande a mitad de tramo', () => {
    const g = enPartidoGrande()
    expect(g.eventId).toBe(GRANDE_EVENT)
    expect(g.offers).toEqual([])
  })
})
