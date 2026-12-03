import './market.css'
import PlayerChip from './PlayerChip'
import LeagueNewsCard from './LeagueNews'
import { useMemo, useState } from 'react'
import PageHead from './PageHead'
import type { Club } from './types'
import type { GameState } from './game'
import type { Position } from './sample'
import { formatMoney } from './data'
import { getUserSquad } from './engine'
import type { Listing, MarketOffer } from './market'
import { listWorldMarket, listingKey, marketOpen, negotiateBlocker, quickSalePrice, requiredTierLabel, retainChance, retainCost, sellBlocker, userPoints, walkRisk } from './market'
import NegotiationDialog from './NegotiationDialog'
import { LEAGUE_IDS, leagueDef } from './leagues'
import type { LeagueId } from './leagues'
import { PRESTIGE_TIERS } from './lifetimeConfig'
import { pointsToNext, tierLabel, tierOfPoints } from './prestigeTier'
import { nameParts, potentialLabel } from './players'
import type { SimPlayer } from './players'
import { POSITION_ORDER, MAX_SQUAD } from './squads'

type Tab = Position | 'TODOS'

const TABS: { id: Tab; label: string }[] = [
  { id: 'TODOS', label: 'Todos' },
  { id: 'POR', label: 'Porteros' },
  { id: 'DEF', label: 'Defensas' },
  { id: 'MED', label: 'Medios' },
  { id: 'DEL', label: 'Delanteros' },
]

const LIST_SIZE = 30

interface Props {
  club: Club
  game: GameState
  onBuy: (listing: Listing, price: number) => void
  onBreakNegotiation: (listing: Listing) => void
  onSell: (player: SimPlayer) => void
  onAcceptOffer: (offer: MarketOffer) => void
  onRejectOffer: (offer: MarketOffer) => string | void
  onRetainOffer: (offer: MarketOffer, level: number) => string
  onLetGoOffer: (offer: MarketOffer) => string
}

export default function Market({ club, game, onBuy, onBreakNegotiation, onSell, onAcceptOffer, onRejectOffer, onRetainOffer, onLetGoOffer }: Props) {
  const [tab, setTab] = useState<Tab>('TODOS')
  const [onlyAffordable, setOnlyAffordable] = useState(false)
  const [onlyWilling, setOnlyWilling] = useState(false)
  const [leagueTab, setLeagueTab] = useState<'todas' | LeagueId>('todas')
  const [negotiating, setNegotiating] = useState<Listing | null>(null)
  const [confirm, setConfirm] = useState<string | null>(null)
  const [offerNote, setOfferNote] = useState<string>('') // resultado de la última decisión sobre una oferta

  const open = marketOpen(game)
  const squad = getUserSquad(game.league)
  // Jugadores de las 5 ligas (1.ª y 2.ª división)
  const listings = useMemo(
    () => listWorldMarket(game),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [game.league, game.seed, game.season, game.baseStop],
  )
  const points = userPoints(game)
  const tier = tierOfPoints(points)
  const toNext = pointsToNext(points)
  const tierSpan = PRESTIGE_TIERS.pointsPerTier

  const shown = listings
    .filter(
      (l) =>
        (tab === 'TODOS' || l.player.pos === tab) &&
        (leagueTab === 'todas' || l.leagueId === leagueTab) &&
        (!onlyAffordable || l.price <= club.budget),
    )
    .sort((a, b) => b.player.rating - a.player.rating || a.price - b.price)
    .map((l) => ({ l, blocker: negotiateBlocker(game, club.budget, l) }))
    .filter((x) => !onlyWilling || x.blocker === null)
    .slice(0, LIST_SIZE)

  const mySquad = [...squad].sort(
    (a, b) => POSITION_ORDER.indexOf(a.pos) - POSITION_ORDER.indexOf(b.pos) || b.rating - a.rating,
  )

  // Primer toque: pide confirmar. Segundo toque: ejecuta.
  function ask(key: string, action: () => void) {
    if (confirm === key) {
      setConfirm(null)
      action()
    } else setConfirm(key)
  }

  return (
    <div className="page">
      <PageHead
        icon="🔁"
        title="Mercado"
        subtitle="Negocia por jugadores de las 5 ligas y vende los tuyos. El mercado solo abre en las paradas de Verano e Invierno."
      />

      <div className="card tier-card">
        <div className="tier-badge" data-tier={tier}>
          {tier}
        </div>
        <div>
          <strong>Categoría de tu club</strong>
          <div className="hint">
            {Math.round(points)} puntos
            {toNext !== null ? ` · ${Math.ceil(toNext)} para subir a ${PRESTIGE_TIERS.labels[PRESTIGE_TIERS.labels.indexOf(tier) + 1]}` : ' · categoría máxima'}
          </div>
          <div className="tier-bar">
            <span style={{ width: `${toNext === null ? 100 : Math.max(4, ((tierSpan - toNext) / tierSpan) * 100)}%` }} />
          </div>
          <div className="hint">
            Los jugadores exigen una categoría mínima para negociar. Se sube con puntos: liga y copa{' '}
            {PRESTIGE_TIERS.titles.liga}, Champions {PRESTIGE_TIERS.titles.champions}, clasificar a la Champions{' '}
            {PRESTIGE_TIERS.qualify.champions}.
          </div>
        </div>
      </div>

      <div className={'market-status' + (open ? ' open' : '')}>
        {open
          ? `Mercado abierto · Presupuesto ${formatMoney(club.budget)} · Plantilla ${squad.length} / ${MAX_SQUAD}`
          : 'Mercado cerrado. Vuelve a la parada de Verano o de Invierno para fichar y vender.'}
      </div>

      <LeagueNewsCard game={game} />

      {offerNote ? (
        <div className="card">
          <div className="hint">{offerNote}</div>
        </div>
      ) : null}

      {game.offers.length > 0 && open ? (
        <div className="card">
          <h2>Ofertas recibidas</h2>
          <ul className="plain-list">
            {game.offers.map((o) => {
              const p = squad.find((s) => s.id === o.playerId)
              if (!p) return null
              const blocker = sellBlocker(game, p)
              const tried = o.tried ?? []
              const leagueName = o.leagueId ? leagueDef(o.leagueId) : null
              return (
                <li key={o.id}>
                  <div>
                    <strong>{p.name}</strong> <span className="pos">{p.pos}</span>
                    {o.big ? <span className="pos"> ⭐ Club grande</span> : null}
                    <div className="hint">
                      Oferta de {o.teamName}
                      {o.big && leagueName ? ` (${leagueName.flag} ${leagueName.name}, categoría ${tierLabel(o.bidderTier ?? 0)})` : ''}: {formatMoney(o.amount)} (valoración {p.rating}, potencial {potentialLabel(p)}, {p.age} años)
                      {blocker ? ` · ${blocker}` : ''}
                    </div>
                    {o.big ? (
                      <div className="hint">
                        Puedes contrarrestarla ofreciéndole más, venderlo, o dejarlo ir. Si rechazas sin ofrecerle nada hay un{' '}
                        {Math.round(walkRisk(game, o) * 100)} % de riesgo de que se vaya gratis al terminar la temporada.
                      </div>
                    ) : null}
                  </div>
                  <div className="row-btns">
                    <button
                      type="button"
                      className="mini-btn"
                      disabled={blocker !== null}
                      onClick={() => ask('o' + o.id, () => onAcceptOffer(o))}
                    >
                      {confirm === 'o' + o.id ? '¿Confirmar?' : 'Vender'}
                    </button>
                    {o.big
                      ? [0, 1].map((level) => {
                          const cost = retainCost(o, level)
                          const done = tried.includes(level)
                          const noMoney = club.budget < cost
                          return (
                            <button
                              key={level}
                              type="button"
                              className="mini-btn"
                              disabled={done || noMoney}
                              title={noMoney ? 'No alcanza el presupuesto' : done ? 'Ya rechazó esta propuesta' : undefined}
                              onClick={() => ask(`r${level}${o.id}`, () => setOfferNote(onRetainOffer(o, level)))}
                            >
                              {confirm === `r${level}${o.id}`
                                ? '¿Confirmar?'
                                : `${level === 0 ? 'Ofrecerle más' : 'Oferta fuerte'} · ${formatMoney(cost)} · ${Math.round(retainChance(game, o, level) * 100)} %`}
                            </button>
                          )
                        })
                      : null}
                    <button
                      type="button"
                      className="mini-btn danger"
                      onClick={() => {
                        const note = onRejectOffer(o)
                        setOfferNote(note ?? '')
                      }}
                    >
                      Rechazar
                    </button>
                    {o.big ? (
                      <button
                        type="button"
                        className="mini-btn danger"
                        onClick={() => ask('g' + o.id, () => setOfferNote(onLetGoOffer(o)))}
                      >
                        {confirm === 'g' + o.id ? '¿Confirmar?' : 'Dejarlo ir'}
                      </button>
                    ) : null}
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      ) : null}

      <div className="card">
        <h2>Fichar jugadores</h2>
        <div className="tabs">
          <button type="button" className={'tab' + (leagueTab === 'todas' ? ' active' : '')} onClick={() => setLeagueTab('todas')}>
            🌍 Todas
          </button>
          {LEAGUE_IDS.map((id) => (
            <button key={id} type="button" className={'tab' + (leagueTab === id ? ' active' : '')} onClick={() => setLeagueTab(id)}>
              {leagueDef(id).flag} {leagueDef(id).name}
            </button>
          ))}
        </div>
        <div className="tabs">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={'tab' + (tab === t.id ? ' active' : '')}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <label className="market-check">
          <input type="checkbox" checked={onlyAffordable} onChange={(e) => setOnlyAffordable(e.target.checked)} />
          Solo los que puedo pagar
        </label>
        <label className="market-check">
          <input type="checkbox" checked={onlyWilling} onChange={(e) => setOnlyWilling(e.target.checked)} />
          Solo los que aceptan negociar con mi categoría
        </label>
        <div className="table-scroll">
          <table className="data-table market-table">
            <thead>
              <tr>
                <th>Pos</th>
                <th>Jugador</th>
                <th>Club</th>
                <th className="num">Edad</th>
                <th className="num">Val.</th>
                <th className="num">Potencial</th>
                <th className="num">Pide su club</th>
                <th className="num">Exige</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {shown.map(({ l, blocker }) => {
                return (
                  <tr key={listingKey(l)}>
                    <td>
                      <span className="pos">{l.player.pos}</span>
                    </td>
                    <td>
                      <span className="name-cell">
                        <PlayerChip player={l.player} />
                        <span>
                          {l.player.name}
                          {l.player.nat ? <span className="nat-code"> {l.player.nat}</span> : null}
                        </span>
                      </span>
                    </td>
                    <td>
                      {leagueDef(l.leagueId).flag} {l.teamName}
                      <span className="nat-code"> {l.division}.ª</span>
                    </td>
                    <td className="num" data-label="Edad">{l.player.age}</td>
                    <td className="num" data-label="Val.">{l.player.rating}</td>
                    <td className="num" data-label="Potencial">{potentialLabel(l.player)}</td>
                    <td className="num" data-label="Pide su club">{formatMoney(l.price)}</td>
                    <td className="num" data-label="Exige club">
                      <span className="tier-chip" data-tier={requiredTierLabel(l)}>
                        {requiredTierLabel(l)}
                      </span>
                    </td>
                    <td className="num">
                      <button
                        type="button"
                        className="mini-btn"
                        data-haptic="confirm"
                        disabled={blocker !== null}
                        title={blocker ?? undefined}
                        onClick={() => setNegotiating(l)}
                      >
                        Negociar
                      </button>
                      {blocker ? <small className="blocker">{blocker}</small> : null}
                    </td>
                  </tr>
                )
              })}
              {shown.length === 0 ? (
                <tr>
                  <td colSpan={9} className="hint center">
                    No hay jugadores con ese filtro.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        <p className="hint">
          Se muestran los {LIST_SIZE} mejores de cada filtro, de las 5 ligas. Los gigantes piden un 30% más por sus
          jugadores. Al negociar, el jugador dice cuánto exige: puedes ofrecer menos, pero si se agotan las rondas o lo
          ofendes rompe la negociación hasta la próxima ventana. El club rival repone la plaza con otro jugador.
        </p>
      </div>

      {negotiating ? (
        <NegotiationDialog
          game={game}
          budget={club.budget}
          listing={negotiating}
          onSign={onBuy}
          onBreak={onBreakNegotiation}
          onClose={() => setNegotiating(null)}
        />
      ) : null}

      <div className="card">
        <h2>Vender jugadores</h2>
        <div className="table-scroll">
          <table className="data-table market-table">
            <thead>
              <tr>
                <th>Pos</th>
                <th>Jugador</th>
                <th className="num">Edad</th>
                <th className="num">Val.</th>
                <th className="num">Potencial</th>
                <th>Rol</th>
                <th className="num">Venta directa</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {mySquad.map((p) => {
                const blocker = sellBlocker(game, p)
                const key = 's' + p.id
                return (
                  <tr key={p.id}>
                    <td>
                      <span className="pos">{p.pos}</span>
                    </td>
                    <td>
                      <span className="name-cell">
                        <PlayerChip player={p} />
                        <span>{nameParts(p).first + ' ' + nameParts(p).last}</span>
                      </span>
                    </td>
                    <td className="num" data-label="Edad">{p.age}</td>
                    <td className="num" data-label="Val.">{p.rating}</td>
                    <td className="num" data-label="Potencial">{potentialLabel(p)}</td>
                    <td data-label="Rol">{p.starter ? 'Titular' : 'Suplente'}</td>
                    <td className="num" data-label="Venta directa">{formatMoney(quickSalePrice(p))}</td>
                    <td className="num">
                      <button
                        type="button"
                        className="mini-btn danger"
                        disabled={blocker !== null}
                        title={blocker ?? undefined}
                        onClick={() => ask(key, () => onSell(p))}
                      >
                        {confirm === key ? '¿Confirmar?' : 'Vender'}
                      </button>
                      {blocker ? <small className="blocker">{blocker}</small> : null}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <p className="hint">
          La venta directa paga un 15% menos que el valor de mercado. Esperar una oferta suele pagar más. Debes
          conservar al menos 2 porteros, 5 defensas, 4 medios y 4 delanteros.
        </p>
      </div>
    </div>
  )
}
