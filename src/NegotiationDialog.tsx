import { useEffect, useRef, useState } from 'react'
import type { GameState } from './game'
import type { Listing } from './market'
import { openDemand } from './market'
import { respond } from './negotiation'
import { formatMoney } from './data'
import { leagueDef } from './leagues'
import { tierLabel } from './prestigeTier'
import { NEGOTIATION } from './lifetimeConfig'
import PlayerFace from './PlayerFace'
import PlayerChip from './PlayerChip'
import { auraOf } from './aura'
import { NATIONS } from './nations'
import { marketValue, nameParts, playerSalary, potentialLabel, potentialRange } from './players'

interface Props {
  game: GameState
  budget: number
  listing: Listing
  onSign: (listing: Listing, price: number) => void // acuerdo cerrado
  onBreak: (listing: Listing) => void // el jugador rompe la negociación
  onClose: () => void // cierra la pantalla
}

interface Msg {
  from: 'player' | 'me' | 'sys'
  text: string
}

type Phase = 'open' | 'signed' | 'broken'

const STEP = 50_000
const roundK = (n: number) => Math.round(n / 1000) * 1000
const roundStep = (n: number) => Math.round(n / STEP) * STEP
// Cifras cortas para las fichas pequeñas: 18,98 M€
const fmtM = (n: number) => `${(n / 1_000_000).toLocaleString('es-ES', { maximumFractionDigits: 2 })} M€`
const BAR_MIN = 40
const BAR_MAX = 100
const pctBar = (v: number) => Math.max(0, Math.min(100, ((v - BAR_MIN) / (BAR_MAX - BAR_MIN)) * 100))

// Lo que dice el jugador cuando contraoferta, según la ronda
const COUNTER_LINES = ['Eso se queda corto. Mi precio es', 'Estamos cerca, pero necesito', 'Es mi última palabra: pido']

export default function NegotiationDialog({ game, budget, listing, onSign, onBreak, onClose }: Props) {
  const [demand] = useState(() => openDemand(game, listing))
  const [round, setRound] = useState(1)
  const [offer, setOffer] = useState(demand.asks[0])
  const [phase, setPhase] = useState<Phase>('open')
  const [dealPrice, setDealPrice] = useState(0)
  const [log, setLog] = useState<Msg[]>(() => [
    { from: 'player', text: `Para firmar por tu club exijo ${formatMoney(demand.asks[0])}.` },
  ])
  const endRef = useRef<HTMLDivElement | null>(null)

  const p = listing.player
  const def = leagueDef(listing.leagueId)
  const { first, last } = nameParts(p)
  const nation = p.nat ? NATIONS[p.nat] : undefined
  const aura = auraOf(p.rating)
  const [lo, hi] = potentialRange(p)
  const ask = demand.asks[Math.min(round, demand.asks.length) - 1]
  const maxRounds = NEGOTIATION.maxRounds
  const sliderMin = roundStep(demand.demand * 0.5)
  const sliderMax = Math.max(sliderMin + STEP, roundStep(demand.demand))
  const price = roundK(offer)
  const tooPoor = price > budget
  const tierOk = demand.clubTier >= demand.required

  // Bloquea el scroll de la página de atrás y deja salir con Escape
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

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [log, phase])

  function move(delta: number) {
    setOffer((o) => Math.min(sliderMax, Math.max(sliderMin, roundStep(o + delta))))
  }

  function submit() {
    if (phase !== 'open' || tooPoor) return
    const reply = respond(demand, round, price)
    const mine: Msg = { from: 'me', text: `Ofreces ${formatMoney(price)}.` }
    if (reply.status === 'accepted') {
      setLog((l) => [...l, mine, { from: 'player', text: '¡Trato hecho! Firmo contigo.' }])
      setDealPrice(reply.price)
      setPhase('signed')
      onSign(listing, reply.price)
      return
    }
    if (reply.status === 'counter') {
      setLog((l) => [...l, mine, { from: 'player', text: `${COUNTER_LINES[Math.min(round - 1, COUNTER_LINES.length - 1)]} ${formatMoney(reply.ask)}.` }])
      setRound(round + 1)
      setOffer(Math.min(sliderMax, Math.max(sliderMin, roundStep(reply.ask))))
      return
    }
    const text =
      reply.status === 'insulted'
        ? `¿Solo ${formatMoney(price)}? Eso es una falta de respeto. Se acabó la negociación.`
        : 'No voy a bajar más. Se rompe la negociación.'
    setLog((l) => [...l, mine, { from: 'player', text }])
    setPhase('broken')
    onBreak(listing)
  }

  const pct = (n: number) => Math.round(n * 100)
  const done = phase !== 'open'
  const offersMade = done ? round : round - 1

  return (
    <div className="neg-screen" role="dialog" aria-modal="true" aria-label={`Negociar con ${p.name}`} onClick={onClose}>
      <div className="neg-sheet" onClick={(e) => e.stopPropagation()}>
        <header className="neg-top">
          <button type="button" className="neg-back" onClick={onClose} aria-label="Volver al mercado">
            ← <span>Volver</span>
          </button>
          <strong className="neg-title">Negociación</strong>
          <div className="neg-pips" aria-label={`Ronda ${Math.min(round, maxRounds)} de ${maxRounds}`}>
            {Array.from({ length: maxRounds }, (_, i) => (
              <span key={i} className={i < offersMade ? 'used' : i === offersMade && !done ? 'now' : ''} />
            ))}
          </div>
        </header>

        <div className="neg-body">
          {/* ----- El jugador ----- */}
          <section className="neg-hero" style={{ ['--aura-c' as string]: aura.color }}>
            <div className="neg-portrait">
              <PlayerFace player={p} shape="card" res={256} />
            </div>
            <div className="neg-id">
              <span className="neg-first">{first}</span>
              <strong className="neg-last">{last}</strong>
              <div className="neg-tags">
                <span className="pos">{p.pos}</span>
                <span>{nation ? `${nation.id} · ${nation.name}` : (p.nat ?? '')}</span>
              </div>
              <div className="neg-club">
                {def.flag} {listing.teamName} <small>· {listing.division}.ª · {def.name}</small>
              </div>
            </div>
            <div className="neg-val" style={{ color: aura.color, borderColor: aura.color }}>
              {p.rating}
              <small>VAL</small>
            </div>

            <div className="neg-pot">
              <div className="neg-pot-head">
                <span>Potencial</span>
                <strong>{potentialLabel(p)}</strong>
              </div>
              <div className="neg-bar">
                <div className="neg-band" style={{ left: `${pctBar(lo)}%`, width: `${Math.max(1.5, pctBar(hi) - pctBar(lo))}%` }} />
                <div className="neg-fill" style={{ width: `${pctBar(p.rating)}%`, background: aura.color }} />
              </div>
            </div>

            <dl className="neg-stats">
              <div>
                <dt>Edad</dt>
                <dd>{p.age} años</dd>
              </div>
              <div>
                <dt>Valor</dt>
                <dd>{fmtM(marketValue(p))}</dd>
              </div>
              <div>
                <dt>Sueldo/año</dt>
                <dd>{fmtM(playerSalary(p))}</dd>
              </div>
            </dl>
          </section>

          {/* ----- La mesa de negociación ----- */}
          <section className="neg-deal">
            <div className="neg-tiles">
              <div>
                <small>Su club pide</small>
                <strong>{formatMoney(listing.price)}</strong>
              </div>
              <div className="main">
                <small>El jugador exige</small>
                <strong>{formatMoney(demand.demand)}</strong>
              </div>
              <div className={tierOk ? 'ok' : 'bad'}>
                <small>Categoría que pide</small>
                <strong>
                  <span className="tier-chip" data-tier={tierLabel(demand.required)}>
                    {tierLabel(demand.required)}
                  </span>{' '}
                  <span className="neg-vs">tu club {tierLabel(demand.clubTier)}</span>
                </strong>
              </div>
            </div>

            {demand.discount > 0 ? (
              <p className="neg-note good">Tu categoría le convence: rebaja del {pct(demand.discount)}% en lo que exige.</p>
            ) : null}
            {demand.rival ? (
              <p className="neg-note warn">
                {demand.rival} también lo quiere: pide un {pct(demand.rivalPremium)}% más.
              </p>
            ) : null}

            <div className="neg-chat" aria-live="polite">
              {log.map((m, i) => (
                <div key={i} className={'neg-msg ' + m.from}>
                  {m.from === 'player' ? <PlayerChip player={p} /> : null}
                  <p>{m.text}</p>
                </div>
              ))}
              <div ref={endRef} />
            </div>

            {phase === 'signed' ? (
              <div className="neg-result good">
                <strong>¡Fichaje cerrado!</strong>
                <span>
                  {p.name} ya es tuyo por {formatMoney(dealPrice)}.
                </span>
              </div>
            ) : null}
            {phase === 'broken' ? (
              <div className="neg-result bad">
                <strong>Negociación rota</strong>
                <span>No volverá a negociar contigo hasta la próxima ventana de fichajes.</span>
              </div>
            ) : null}

            {!done ? (
              <div className="neg-offer">
                <div className="neg-offer-head">
                  <span>
                    Ronda {Math.min(round, maxRounds)} de {maxRounds}
                    {round >= maxRounds ? ' · última oferta' : ''}
                  </span>
                  <span>Ahora pide {formatMoney(ask)}</span>
                </div>
                <div className={'neg-amount' + (tooPoor ? ' poor' : '')}>{formatMoney(price)}</div>
                <div className="neg-slider">
                  <button type="button" aria-label="Bajar la oferta" onClick={() => move(-250_000)}>
                    −
                  </button>
                  <input
                    type="range"
                    min={sliderMin}
                    max={sliderMax}
                    step={STEP}
                    value={Math.min(sliderMax, Math.max(sliderMin, offer))}
                    aria-label="Tu oferta"
                    onChange={(e) => setOffer(Number(e.target.value))}
                  />
                  <button type="button" aria-label="Subir la oferta" onClick={() => move(250_000)}>
                    +
                  </button>
                </div>
                <div className="neg-presets">
                  <button type="button" onClick={() => setOffer(Math.min(sliderMax, roundStep(ask)))}>
                    Lo que pide
                  </button>
                  <button type="button" onClick={() => setOffer(Math.max(sliderMin, roundStep(ask * 0.95)))}>
                    −5%
                  </button>
                  <button type="button" onClick={() => setOffer(Math.max(sliderMin, roundStep(ask * 0.9)))}>
                    −10%
                  </button>
                </div>
                <p className="neg-budget">
                  Presupuesto {formatMoney(budget)}
                  {tooPoor ? ' · no te alcanza para esta oferta' : ` · te quedarían ${formatMoney(budget - price)}`}
                </p>
                <p className="neg-hint">Si ofreces una cantidad ridícula o se agotan las rondas, rompe la negociación.</p>
              </div>
            ) : null}
          </section>
        </div>

        <footer className="neg-actions">
          {done ? (
            <button type="button" className="neg-btn primary" onClick={onClose}>
              {phase === 'signed' ? 'Listo' : 'Cerrar'}
            </button>
          ) : (
            <>
              <button type="button" className="neg-btn ghost" onClick={onClose}>
                Levantarme
              </button>
              <button type="button" className="neg-btn primary" data-haptic="confirm" disabled={tooPoor} onClick={submit}>
                Ofrecer {formatMoney(price)}
              </button>
            </>
          )}
        </footer>
      </div>
    </div>
  )
}
