import { EVENT_STOPS } from './config'
import type { Notice, NoticeOption } from './config'
import { formatMoney } from './data'
import { getUserSquad } from './engine'
import type { SimPlayer } from './players'
import { generateScoutTarget, marketValue, playerSalary, potentialLabel } from './players'
import { clamp } from './rng'
import type { GameState, ScoutOrder } from './game'
import { CONTRACT_BIDS } from './lifetimeConfig'
import { bidRoll, contractBids, convinceChance, stayChance, worldClubs } from './market'
import type { WorldClubInfo } from './market'

function tag(game: GameState): string {
  return `${game.season}-${game.eventId ?? game.baseStop}`
}

function describe(p: SimPlayer): string {
  return `${p.pos}, ${p.age} años, valoración ${p.rating}, potencial ${potentialLabel(p)}`
}

// Prima de renovación: medio sueldo anual
function bonus(p: SimPlayer): number {
  return Math.round((playerSalary(p) * 0.5) / 1000) * 1000
}

// Elige un jugador al azar entre los que aún no aparecen en otro aviso
function pickFrom(pool: SimPlayer[], used: Set<string>, rng: () => number): SimPlayer | undefined {
  const free = pool.filter((p) => !used.has(p.id))
  if (free.length === 0) return undefined
  const chosen = free[Math.floor(rng() * free.length)]
  used.add(chosen.id)
  return chosen
}

// Probabilidad de que los ojeadores encuentren lo que pides
export function scoutChance(level: number, order: ScoutOrder): number {
  const width = order.ageMax - order.ageMin
  let chance =
    0.55 + 0.1 * level - (order.minRating - 60) * 0.012 - (order.minPotential - 65) * 0.008
  if (width <= 2) chance -= 0.15
  else if (width <= 5) chance -= 0.07
  return clamp(chance, 0.1, 0.9)
}

function injuryNotice(game: GameState, squad: SimPlayer[], used: Set<string>, rng: () => number): Notice | null {
  if (rng() >= 0.5) return null
  const p = pickFrom(squad.filter((q) => q.starter), used, rng)
  if (!p) return null
  const rounds = 3 + Math.floor(rng() * 10)
  const options: NoticeOption[] = squad
    .filter((s) => !s.starter && s.pos === p.pos)
    .sort((a, b) => b.rating - a.rating)
    .slice(0, 2)
    .map((s) => ({
      id: `sub-${s.id}`,
      label: `Sustituirlo por ${s.name}`,
      detail: `${s.pos}, ${s.age} años, valoración ${s.rating}`,
    }))
  options.push({ id: 'auto', label: 'Que decida el entrenador', detail: 'Elige al mejor suplente disponible' })
  return {
    id: `${tag(game)}-lesion-${p.id}`,
    kind: 'lesion',
    icon: '🤕',
    title: `${p.name} se lesionó`,
    text: `${describe(p)}. Estará fuera unas ${rounds} jornadas. ¿Quién lo sustituye?`,
    required: true,
    player: p,
    options,
  }
}

const pct = (n: number) => `${Math.round(n * 100)} %`
const roundK = (n: number) => Math.round(n / 1000) * 1000

function contractNotices(game: GameState, squad: SimPlayer[], used: Set<string>, rng: () => number, clubs: WorldClubInfo[]): Notice[] {
  const notices: Notice[] = []
  for (let i = 0; i < 2; i++) {
    const p = pickFrom(squad, used, rng)
    if (!p) break
    const id = `${tag(game)}-contrato-${p.id}`
    const base = bonus(p)
    const bids = contractBids(game, p, 'contrato', base, clubs)
    const best = bids[0]

    // Sin clubes grandes detrás: la renovación de siempre
    if (!best || !best.bonus) {
      notices.push({
        id,
        kind: 'contrato',
        icon: '📝',
        title: `${p.name}: su contrato termina esta temporada`,
        text: `${describe(p)}. Decide ahora si se queda o se va cuando acabe la temporada.`,
        required: true,
        player: p,
        options: [
          {
            id: 'renovar',
            label: 'Renovar el contrato',
            detail: `Prima de renovación de ${formatMoney(base)} (cobra ${formatMoney(playerSalary(p))} al año)`,
            budget: -base,
          },
          { id: 'dejar', label: 'Dejar que se vaya al terminar', detail: 'Tendrás que buscar reemplazo', leaveAtEndId: p.id },
        ],
      })
      continue
    }

    // Con clubes grandes pujando: hay que competir con dinero. Si no aceptas lo suficiente, se va libre con el mejor postor.
    const stay = (cost: number, label: string, optId: string): NoticeOption => {
      const chance = stayChance(game, cost, bids)
      return {
        id: optId,
        label,
        detail: `Prima de ${formatMoney(cost)}. Se queda con probabilidad ${pct(chance)}; si prefiere irse, no pagas nada.`,
        budget: -cost,
        chance,
        failLeaveId: p.id,
        okNote: `${p.name} acepta tu prima y renueva.`,
        failNote: `${p.name} prefiere la oferta de ${best.club} y se marchará al terminar la temporada. No pagaste nada.`,
      }
    }
    const beat = roundK(best.bonus * CONTRACT_BIDS.matchExtra)
    const n = bids.length
    notices.push({
      id,
      kind: 'contrato',
      icon: '📝',
      title: `${p.name}: su contrato termina y ${n === 1 ? 'un club grande lo quiere' : `${n} clubes grandes lo quieren`}`,
      text: `${describe(p)}. Cuando acabe la temporada queda libre y estos clubes le ofrecen dinero para llevárselo. Si no está conforme con lo que le ofreces, se va con ellos.`,
      required: true,
      player: p,
      bids,
      options: [
        stay(base, 'Renovar con la prima de siempre', 'renovar'),
        stay(best.bonus, `Igualar a ${best.club}`, 'igualar'),
        stay(beat, `Superar a ${best.club}`, 'superar'),
        {
          id: 'dejar',
          label: `Dejar que se vaya a ${best.club}`,
          detail: 'Sin coste. Tendrás que buscar reemplazo',
          leaveAtEndId: p.id,
        },
      ],
    })
  }
  return notices
}

function leaveNotice(game: GameState, squad: SimPlayer[], used: Set<string>, rng: () => number, clubs: WorldClubInfo[]): Notice | null {
  if (rng() >= 0.25) return null
  const p = pickFrom(squad.filter((q) => q.starter), used, rng)
  if (!p) return null
  const id = `${tag(game)}-salida-${p.id}`
  const base = bonus(p)
  const bids = contractBids(game, p, 'salida', base, clubs)

  // Sin pujas: se vende a un precio fijo y convencerlo siempre funciona (como antes)
  if (bids.length === 0) {
    const fee = Math.round((marketValue(p) * 0.7) / 10_000) * 10_000
    return {
      id,
      kind: 'salida',
      icon: '🚪',
      title: `${p.name} quiere irse del club`,
      text: `${describe(p)}. Dice que busca un nuevo reto.`,
      required: true,
      player: p,
      options: [
        {
          id: 'convencer',
          label: 'Convencerlo con un mejor contrato',
          detail: `Prima de ${formatMoney(base * 2)}`,
          budget: -base * 2,
        },
        { id: 'vender', label: 'Venderlo ahora', detail: `Ingresas ${formatMoney(fee)}`, budget: fee, removePlayerId: p.id },
        { id: 'dejar', label: 'Dejarlo marchar al final de la temporada', detail: 'Sin ingreso', leaveAtEndId: p.id },
      ],
    }
  }

  // Con clubes grandes detrás: cada uno paga un traspaso real. Convencerlo es una apuesta.
  const best = bids[0]
  const convince = (level: number): NoticeOption => {
    const cost = roundK(base * CONTRACT_BIDS.convinceCost[level])
    const chance = convinceChance(game, bids, level)
    return {
      id: level === 0 ? 'convencer' : 'convencer-fuerte',
      label: level === 0 ? 'Convencerlo con un mejor contrato' : 'Convencerlo con un contrato muy superior',
      detail: `Prima de ${formatMoney(cost)}. Acepta quedarse con probabilidad ${pct(chance)}; si no, se irá gratis al terminar la temporada y no pagas nada.`,
      budget: -cost,
      chance,
      failLeaveId: p.id,
      okNote: `${p.name} rechaza a los clubes que lo querían y se queda.`,
      failNote: `${p.name} no se deja convencer: se marchará gratis al terminar la temporada. No pagaste nada.`,
    }
  }
  return {
    id,
    kind: 'salida',
    icon: '🚪',
    title: `${p.name} quiere irse y ${bids.length === 1 ? 'un club grande paga por él' : `${bids.length} clubes grandes pagan por él`}`,
    text: `${describe(p)}. Busca un nuevo reto y estos clubes han puesto dinero sobre la mesa. Puedes venderlo al que más pague o intentar retenerlo.`,
    required: true,
    player: p,
    bids,
    options: [
      ...bids.map((b) => ({
        id: `vender-${b.club}`,
        label: `Venderlo a ${b.club}`,
        detail: `Ingresas ${formatMoney(b.fee ?? 0)}${b === best ? ' (la mejor oferta)' : ''}`,
        budget: b.fee ?? 0,
        removePlayerId: p.id,
      })),
      convince(0),
      convince(1),
      { id: 'dejar', label: 'Dejarlo marchar al final de la temporada', detail: 'Sin ingreso', leaveAtEndId: p.id },
    ],
  }
}

function scoutNotice(game: GameState, rng: () => number): Notice | null {
  const order = game.scoutOrder
  if (!order) return null
  const id = `${tag(game)}-ojeadores`
  const ages = `${order.ageMin} a ${order.ageMax} años`
  const target = rng() < scoutChance(game.investments.scouts, order)
    ? generateScoutTarget(order, `u-s-${tag(game)}`, rng)
    : null

  if (!target) {
    return {
      id,
      kind: 'ojeadores',
      icon: '🔭',
      title: 'Los ojeadores vuelven sin resultados',
      text: `No encontraron a ningún ${order.pos} de ${ages} con valoración ${order.minRating}+ y potencial ${order.minPotential}+. Puedes intentarlo de nuevo con otros requisitos.`,
      required: false,
      options: [{ id: 'ok', label: 'Entendido' }],
    }
  }

  const price = marketValue(target)
  return {
    id,
    kind: 'ojeadores',
    icon: '🔭',
    title: `Los ojeadores encontraron a ${target.name}`,
    text: `${describe(target)}. Su club pide ${formatMoney(price)}.`,
    required: false,
    player: target,
    options: [
      {
        id: 'fichar',
        label: 'Ficharlo',
        detail: `${formatMoney(price)} y cobra ${formatMoney(playerSalary(target))} al año`,
        budget: -price,
        addPlayer: target,
      },
      { id: 'descartar', label: 'Descartarlo' },
    ],
  }
}

// Oferta récord: por tu mejor jugador
function recordOfferNotices(game: GameState, squad: SimPlayer[]): Notice[] {
  const best = [...squad].sort((a, b) => b.rating - a.rating)[0]
  if (!best) return []
  const offer = Math.round((marketValue(best) * 1.4) / 10_000) * 10_000
  return [
    {
      id: `${tag(game)}-oferta-record`,
      kind: 'oferta',
      icon: '💸',
      title: `Oferta récord por ${best.name}`,
      text: `${describe(best)}. Un club grande ofrece ${formatMoney(offer)}.`,
      required: true,
      player: best,
      options: [
        {
          id: 'aceptar',
          label: 'Aceptar la oferta',
          detail: 'Vendes y refuerzas las arcas',
          budget: offer,
          removePlayerId: best.id,
        },
        { id: 'rechazar', label: 'Rechazar', detail: 'Tu estrella se queda' },
      ],
    },
  ]
}

export function buildNotices(game: GameState, rng: () => number): Notice[] {
  const squad = getUserSquad(game.league)

  if (game.eventId !== null) {
    if (game.eventId === 'oferta-record') return recordOfferNotices(game, squad)
    const ev = EVENT_STOPS.find((e) => e.id === game.eventId)
    return ev ? ev.notices : []
  }

  const used = new Set<string>()
  const clubs = worldClubs(game) // los clubes de las 5 ligas: de ahí salen los que pujan por tus jugadores
  const list: (Notice | null)[] = []
  if (game.baseStop === 'verano') {
    list.push(scoutNotice(game, rng))
    list.push(leaveNotice(game, squad, used, rng, clubs))
  } else if (game.baseStop === 'invierno') {
    list.push(injuryNotice(game, squad, used, rng))
    list.push(scoutNotice(game, rng))
    list.push(...contractNotices(game, squad, used, rng, clubs))
    list.push(leaveNotice(game, squad, used, rng, clubs))
  } else {
    list.push(injuryNotice(game, squad, used, rng))
    list.push(scoutNotice(game, rng))
    list.push(leaveNotice(game, squad, used, rng, clubs))
  }
  return list.filter((n): n is Notice => n !== null)
}
