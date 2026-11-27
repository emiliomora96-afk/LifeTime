import './vitrina.css'
import { useMemo } from 'react'
import type { Club } from './types'
import type { GameState } from './game'
import { BALON, POS_LABEL, TITLE_LABEL, balonPhase, computeBalonDeOro } from './balonDeOro'
import type { BalonEntry, BalonPhase, BalonRecord } from './balonDeOro'
import { LEAGUES } from './leagues'

/* ==========================================================================
   La carrera por el Lifetime Balón de Oro, visible desde la primera parada de la temporada:
   - Verano (antes de rodar el balón): los 10 favoritos de las cinco ligas, según su nivel y el de su club.
   - Invierno: el top 10 provisional con los goles y asistencias que lleva cada uno.
   Al cerrar la temporada se entrega el premio en la gala (BalonDeOroCard.tsx): gana el primero de esta misma lista.
   ========================================================================== */

export const flagOf = (e: Pick<BalonEntry, 'league'>) => (e.league ? LEAGUES[e.league].flag : '')
export const leagueNameOf = (e: Pick<BalonEntry, 'league'>) => (e.league ? LEAGUES[e.league].name : 'Europa')

function titleChips(e: BalonEntry) {
  if (e.titles.length === 0) return null
  return e.titles.map((t) => (
    <span key={t} className="bo-chip" title={`${TITLE_LABEL[t]}: +${BALON.titles[t]}`}>
      {TITLE_LABEL[t]}
    </span>
  ))
}

const HEAD: Record<Exclude<BalonPhase, 'final'>, { title: string; hint: string }> = {
  pre: {
    title: `Candidatos al ${BALON.name}`,
    hint: 'Los 10 favoritos de las cinco ligas, según su nivel y el de su club. Todavía no ha rodado el balón: todo puede cambiar.',
  },
  mid: {
    title: `Carrera por el ${BALON.name}`,
    hint: 'Top 10 provisional con lo que lleva cada uno. Los títulos suman al cerrar la temporada y gana el que más puntos reúna.',
  },
}

export default function BalonRaceCard({ game, club }: { game: GameState; club: Club }) {
  const record = useMemo<BalonRecord | null>(
    () =>
      computeBalonDeOro({
        league: game.league,
        champions: game.champions,
        domestic: game.domestic,
        season: game.season,
        seed: game.seed,
        leagueId: game.leagueId,
      }),
    [game.league, game.champions, game.domestic, game.season, game.seed, game.leagueId],
  )
  const phase = balonPhase({ league: game.league })
  if (!record || phase === 'final') return null
  const head = HEAD[phase]
  const mine = record.top.findIndex((e) => e.club === null)

  return (
    <div className="card bo-card bo-race">
      <h2>🏅 {head.title}</h2>
      <p className="hint">{head.hint}</p>
      <ol className="bo-top">
        {record.top.map((e, i) => (
          <li key={e.id + i} className={e.club === null ? 'me' : ''}>
            <span className="bo-pos">{i + 1}</span>
            <span className="bo-who">
              <strong>{e.name}</strong>
              <em>
                <span className="bo-flag" title={leagueNameOf(e)}>
                  {flagOf(e)}
                </span>{' '}
                {POS_LABEL[e.pos]} · {e.club ?? club.name}
              </em>
              {phase === 'mid' && <span className="bo-chips">{titleChips(e)}</span>}
            </span>
            <span className="bo-pts">
              {phase === 'pre' ? (
                <>
                  <b>{e.rating ?? '–'}</b>
                  <small>Val</small>
                </>
              ) : (
                <>
                  <b>{e.points}</b>
                  <small>
                    {e.goals} G · {e.assists} A
                  </small>
                </>
              )}
            </span>
          </li>
        ))}
      </ol>
      {mine >= 0 ? (
        <p className="bo-mine">¡Un jugador de tu club está entre los 10 candidatos!</p>
      ) : (
        <p className="hint">Ningún jugador de tu club está entre los 10 candidatos por ahora.</p>
      )}
    </div>
  )
}
