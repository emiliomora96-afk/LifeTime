import { useEffect } from 'react'
import type { Notice, NoticeBid, NoticeOption } from './config'
import type { GameState } from './game'
import type { Club } from './types'
import { formatMoney } from './data'
import { leagueDef } from './leagues'
import { tierLabel } from './prestigeTier'
import { worldClubByName } from './worldLeagues'
import { homeLeagueOf } from './market'
import Crest from './Crest'
import NoticePlayer from './NoticePlayer'
import './market.css'
import './bidsNegotiation.css'

interface Props {
  club: Club
  game: GameState
  notice: Notice
  onAnswer: (notice: Notice, option: NoticeOption) => void
  onClose: () => void
}

// Cifras cortas para contratos grandes: 140 M€
// eslint-disable-next-line react-refresh/only-export-components
export const fmtM = (n: number) => `${(n / 1_000_000).toLocaleString('es-ES', { maximumFractionDigits: 1 })} M€`
const pct = (n: number) => `${Math.round(n * 100)} %`

// Valor total del contrato que ofrece un club: prima + sueldo de todos los años
// eslint-disable-next-line react-refresh/only-export-components
export function bidContractTotal(b: NoticeBid): number {
  return (b.bonus ?? 0) + (b.salary ?? 0) * (b.years ?? 1)
}

// Colores de un club (el tuyo, los de tu liga o los de las otras ligas) para dibujar su escudo
function colorsOf(game: GameState, name: string): [string, string] {
  for (const level of [1, 2] as const) {
    const t = game.league.divisions[level].teams.find((x) => x.name === name)
    if (t?.colors) return t.colors
  }
  try {
    const w = worldClubByName(game.seed, game.season, name, homeLeagueOf(game))
    if (w?.team.colors) return w.team.colors
  } catch {
    /* sin colores: se usa el gris de siempre */
  }
  return ['#475569', '#cbd5e1']
}

export default function BidsNegotiation({ club, game, notice, onAnswer, onClose }: Props) {
  const bids = notice.bids ?? []
  const p = notice.player
  const isSale = notice.kind === 'salida'
  const best = bids[0]
  const bestBonus = best?.bonus ?? 0

  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  function pick(opt: NoticeOption) {
    onAnswer(notice, opt)
    onClose()
  }

  const saleOf = (b: NoticeBid) => notice.options.find((o) => o.id === `vender-${b.club}`)
  // Lo que puedes hacer tú: en un contrato que termina, renovar / igualar / superar / dejar ir; si quiere irse, convencerlo o dejarlo
  const mine = notice.options.filter((o) => !o.id.startsWith('vender-'))

  return (
    <div className="neg-screen" role="dialog" aria-modal="true" aria-label={`Negociar por ${p?.name ?? 'el jugador'}`} onClick={onClose}>
      <div className="neg-sheet" onClick={(e) => e.stopPropagation()}>
        <header className="neg-top">
          <button type="button" className="neg-back" onClick={onClose} aria-label="Cerrar la negociación">
            ← <span>Volver</span>
          </button>
          <strong className="neg-title">Negociación</strong>
          <span />
        </header>

        <div className="neg-body bn-body">
          {p && <NoticePlayer player={p} />}
          <p className="bn-lead">
            {isSale
              ? 'Estos clubes pagan por él y le ofrecen contrato. Véndelo al que más pague o intenta retenerlo con un mejor contrato.'
              : 'Su contrato termina y estos clubes le ofrecen contrato. Supera sus ofertas o conviértelo en uno de los tuyos.'}
          </p>

          <h3 className="bn-sec">⭐ Ofertas de los clubes</h3>
          <ul className="bn-offers">
            {bids.map((b, i) => {
              const [c1, c2] = colorsOf(game, b.club)
              const def = leagueDef(b.leagueId)
              const sale = isSale ? saleOf(b) : undefined
              return (
                <li key={b.club} className={'bn-offer' + (i === 0 ? ' best' : '')}>
                  {i === 0 && <span className="bn-best">Mejor oferta</span>}
                  <div className="bn-club">
                    <Crest name={b.club} primary={c1} secondary={c2} size={48} />
                    <div className="bn-club-id">
                      <strong>{b.club}</strong>
                      <small>
                        {def.flag} {def.name} · categoría <span className="tier-chip" data-tier={tierLabel(b.tier)}>{tierLabel(b.tier)}</span>
                      </small>
                    </div>
                  </div>

                  <div className="bn-contract">
                    {b.years && (b.salary || b.bonus) ? (
                      <div className="bn-total">
                        <strong>{b.years} años</strong>
                        <span>por {fmtM(bidContractTotal(b))}</span>
                      </div>
                    ) : null}
                    <dl className="bn-lines">
                      {b.salary ? (
                        <div>
                          <dt>Sueldo</dt>
                          <dd>{formatMoney(b.salary)}/año</dd>
                        </div>
                      ) : null}
                      {b.bonus ? (
                        <div>
                          <dt>Prima</dt>
                          <dd>{formatMoney(b.bonus)}</dd>
                        </div>
                      ) : null}
                      {b.fee ? (
                        <div>
                          <dt>Traspaso</dt>
                          <dd>{formatMoney(b.fee)}</dd>
                        </div>
                      ) : null}
                    </dl>
                  </div>

                  {sale && (
                    <button type="button" className="neg-btn primary bn-sell" onClick={() => pick(sale)}>
                      Venderlo por {fmtM(b.fee ?? 0)}
                    </button>
                  )}
                </li>
              )
            })}
          </ul>

          <h3 className="bn-sec">🤝 Tu propuesta</h3>
          <ul className="bn-mine">
            {mine.map((o) => {
              const cost = o.budget ?? 0
              const noFunds = cost < 0 && club.budget + cost < 0
              const vsBest = !isSale && cost < 0 && bestBonus > 0 ? Math.round(((-cost) / bestBonus - 1) * 100) : null
              return (
                <li key={o.id}>
                  <button type="button" className="bn-opt" disabled={noFunds} onClick={() => pick(o)}>
                    <div className="bn-opt-head">
                      <strong>{o.label}</strong>
                      {cost !== 0 && <span className={'cost ' + (cost > 0 ? 'up' : 'down')}>{cost > 0 ? '+' : '−'}{formatMoney(Math.abs(cost))}</span>}
                    </div>
                    {vsBest !== null && (
                      <span className={'bn-vs' + (vsBest >= 0 ? ' up' : ' down')}>
                        {vsBest === 0 ? 'Igual que la mejor oferta' : `${vsBest > 0 ? '+' : ''}${vsBest} % frente a la mejor oferta`}
                      </span>
                    )}
                    {o.chance !== undefined && (
                      <div className="bn-chance" aria-label={`Probabilidad ${pct(o.chance)}`}>
                        <div className="bn-chance-bar"><i style={{ width: pct(o.chance) }} /></div>
                        <span>Aceptará con {pct(o.chance)}</span>
                      </div>
                    )}
                    {o.detail && <span className="hint">{o.detail}</span>}
                    {noFunds && <span className="hint">Presupuesto insuficiente</span>}
                  </button>
                </li>
              )
            })}
          </ul>
          <p className="neg-budget">Presupuesto: {formatMoney(club.budget)}</p>
        </div>

        <footer className="neg-actions">
          <button type="button" className="neg-btn" onClick={onClose}>
            Decidir más tarde
          </button>
        </footer>
      </div>
    </div>
  )
}
