import { NEGOTIATION } from './lifetimeConfig'
import { hash01, tierDiscount } from './prestigeTier'

/* ==========================================================================
   Negociación de un fichaje.
   El jugador dice cuánto exige (lo que pide su club, con su carácter, la competencia de otro club y una rebaja si tu
   categoría supera la que él pide). Puedes ofrecer menos: en cada ronda baja su exigencia hasta un mínimo en la última.
   Si ofendes con una oferta ridícula o agotas las rondas, rompe la negociación hasta la siguiente ventana.
   Todo es determinista (misma ventana, mismo jugador, misma exigencia): no se puede recargar para mejorar el resultado.
   ========================================================================== */

export interface Demand {
  demand: number // lo que exige al empezar
  floor: number // lo mínimo por lo que firmaría (solo lo pide en la última ronda)
  asks: number[] // lo que pide en cada ronda: baja de demand a floor
  required: number // escalón de categoría que exige a tu club
  clubTier: number // escalón de tu club
  discount: number // rebaja ya incluida por tu categoría (0 a 0,12)
  rival: string | null // otro club que también lo quiere (sube lo que pide)
  rivalPremium: number
}

export type Reply =
  | { status: 'accepted'; price: number }
  | { status: 'counter'; ask: number }
  | { status: 'insulted' }
  | { status: 'walkaway' }

function roundK(n: number): number {
  return Math.round(n / 1000) * 1000
}

export function buildDemand(o: {
  price: number // lo que pide su club
  required: number
  clubTier: number
  salt: string // identifica la ventana y al jugador
  rivals: string[] // clubes que podrían estar detrás de él
}): Demand {
  const [gLo, gHi] = NEGOTIATION.greed
  const greed = gLo + hash01('greed:' + o.salt) * (gHi - gLo)
  const discount = tierDiscount(o.clubTier, o.required)
  const hasRival = o.rivals.length > 0 && hash01('rival:' + o.salt) < NEGOTIATION.rivalChance
  const rival = hasRival ? o.rivals[Math.floor(hash01('who:' + o.salt) * o.rivals.length) % o.rivals.length] : null
  const [pLo, pHi] = NEGOTIATION.rivalPremium
  const rivalPremium = hasRival ? pLo + hash01('prem:' + o.salt) * (pHi - pLo) : 0

  const demand = roundK(o.price * greed * (1 + rivalPremium) * (1 - discount))
  const floor = roundK(demand * NEGOTIATION.floor)
  const n = Math.max(2, NEGOTIATION.maxRounds)
  const asks = Array.from({ length: NEGOTIATION.maxRounds }, (_, r) => roundK(demand - ((demand - floor) * r) / (n - 1)))
  return { demand, floor, asks, required: o.required, clubTier: o.clubTier, discount, rival, rivalPremium }
}

// Respuesta del jugador a tu oferta en la ronda indicada (empieza en 1)
export function respond(d: Demand, round: number, offer: number): Reply {
  const ask = d.asks[Math.min(round, d.asks.length) - 1]
  if (offer >= ask) return { status: 'accepted', price: offer }
  if (offer < d.floor * NEGOTIATION.insult) return { status: 'insulted' }
  if (round >= d.asks.length) return { status: 'walkaway' }
  return { status: 'counter', ask: d.asks[round] }
}
