import type { GameState } from './game'
import type { BaseStopId } from './config'
import type { LeagueState, Level, SimTeam } from './engine'
import { USER_ID, getUserSquad } from './engine'
import type { SimPlayer } from './players'
import { marketValue, newSigning, playerSalary, potentialRange } from './players'
import { MAX_SQUAD, FORMATION_COUNT, SQUAD_TEMPLATE, pickStarters, repairStarters, squadStrength } from './squads'
import type { Position } from './sample'
import { clamp, createRng, mixSeed, pickOne, pickWeighted, shuffle } from './rng'
import { GIANT_PREMIUM, askingPriceFor, fillLevel, leagueMean } from './aiclubs'
import { BIG_BIDS, CONTRACT_BIDS, MARKET, NEGOTIATION } from './lifetimeConfig'
import type { NoticeBid } from './config'
import type { Rng } from './rng'
import { DEFAULT_LEAGUE } from './leagues'
import type { LeagueId } from './leagues'
import { activeLeagueId } from './activeLeague'
import { worldClubByName, worldPreseason, worldTransferOut } from './worldLeagues'
import { USER_KEY, pointsOf, requiredTierIndex, tierIndexOf, tierLabel } from './prestigeTier'
import { buildDemand } from './negotiation'
import type { Demand } from './negotiation'

/* ---------- Mercado de fichajes ---------- */
// Solo se ficha y se vende en las paradas de Verano e Invierno
export const MARKET_STOPS: BaseStopId[] = ['verano', 'invierno']

// Mínimo de jugadores por posición para poder vender (un suplente por encima del once)
export const MIN_PER_POS: Record<Position, number> = {
  POR: FORMATION_COUNT.POR + 1,
  DEF: FORMATION_COUNT.DEF + 1,
  MED: FORMATION_COUNT.MED + 1,
  DEL: FORMATION_COUNT.DEL + 1,
}

const QUICK_SALE = MARKET.quickSale // venta directa: se cobra algo menos que el valor de mercado
const MAX_OFFERS = 3

export interface MarketOffer {
  id: string
  playerId: string
  teamId: number // -1 si el club es de otra liga (el jugador sale de tu mundo)
  teamName: string
  amount: number
  big?: boolean // oferta de un club grande por una promesa o una estrella
  leagueId?: LeagueId // liga del club comprador
  bidderTier?: number // categoría (escalón F a S) del club comprador
  tried?: number[] // niveles de retención que ya se intentaron sin éxito
}

export interface Listing {
  player: SimPlayer
  teamId: number
  teamName: string
  division: Level
  price: number // lo que pide su club
  leagueId: LeagueId // liga del club vendedor (puede ser otra distinta a la tuya)
}

export { GIANT_PREMIUM }

export function marketOpen(game: Pick<GameState, 'eventId' | 'baseStop'>): boolean {
  return game.eventId === null && MARKET_STOPS.includes(game.baseStop)
}

function roundK(n: number): number {
  return Math.round(n / 1000) * 1000
}

function hash(text: string): number {
  let h = 0
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0
  return h
}

function rivals(league: LeagueState): { team: SimTeam; division: Level }[] {
  const out: { team: SimTeam; division: Level }[] = []
  for (const division of [1, 2] as Level[]) {
    for (const team of league.divisions[division].teams) if (team.id !== USER_ID) out.push({ team, division })
  }
  return out
}

/* ---------- Comprar ---------- */
export function askingPrice(p: SimPlayer, team: SimTeam): number {
  return askingPriceFor(p, team)
}

// Todos los jugadores de los clubes rivales con su precio
export function listMarket(league: LeagueState, leagueId: LeagueId = activeLeagueId()): Listing[] {
  const list: Listing[] = []
  for (const { team, division } of rivals(league)) {
    for (const player of team.squad) {
      list.push({ player, teamId: team.id, teamName: team.name, division, price: askingPrice(player, team), leagueId })
    }
  }
  return list
}

/* ---------- Mercado de todas las ligas ---------- */
export function homeLeagueOf(game: Pick<GameState, 'leagueId'>): LeagueId {
  return game.leagueId ?? DEFAULT_LEAGUE
}

// Identifica un jugador del mercado (los ids de jugador se repiten entre ligas)
export function listingKey(l: Pick<Listing, 'leagueId' | 'player'>): string {
  return `${l.leagueId}:${l.player.id}`
}

// Todos los jugadores de los clubes de las 5 ligas (1.ª y 2.ª) con el precio que pide su club
export function listWorldMarket(game: GameState): Listing[] {
  const home = homeLeagueOf(game)
  const list = listMarket(game.league, home)
  for (const { id, league } of worldPreseason(game.seed, game.season, home)) {
    for (const level of [1, 2] as Level[]) {
      for (const team of league.divisions[level].teams) {
        for (const player of team.squad) {
          list.push({ player, teamId: team.id, teamName: team.name, division: level, price: askingPrice(player, team), leagueId: id })
        }
      }
    }
  }
  return list
}

export interface WorldClubInfo {
  key: string // nombre del club ('user' para el tuyo)
  name: string
  leagueId: LeagueId
  budget: number
  prestige: number
}

// Todos los clubes de las 5 ligas (menos el tuyo)
export function worldClubs(game: Pick<GameState, 'leagueId' | 'league' | 'seed' | 'season'>): WorldClubInfo[] {
  const home = homeLeagueOf(game)
  const out: WorldClubInfo[] = rivals(game.league).map(({ team }) => ({
    key: team.name, name: team.name, leagueId: home, budget: team.budget ?? 0, prestige: team.prestige ?? 10,
  }))
  for (const { id, league } of worldPreseason(game.seed, game.season, home)) {
    for (const level of [1, 2] as Level[]) {
      for (const t of league.divisions[level].teams) {
        out.push({ key: t.name, name: t.name, leagueId: id, budget: t.budget ?? 0, prestige: t.prestige ?? 10 })
      }
    }
  }
  return out
}

// Puntos y escalón de categoría de tu club
export function userPoints(game: Pick<GameState, 'clubPoints' | 'prestige'>): number {
  return pointsOf(game.clubPoints, USER_KEY, game.prestige)
}
export function userTier(game: Pick<GameState, 'clubPoints' | 'prestige'>): number {
  return tierIndexOf(userPoints(game))
}

// ¿Sigue el jugador en su club? (el mercado puede haber cambiado desde que se abrió la lista)
function stillThere(game: GameState, l: Listing): boolean {
  if (l.leagueId === homeLeagueOf(game)) {
    return rivals(game.league).some(({ team }) => team.id === l.teamId && team.squad.some((p) => p.id === l.player.id))
  }
  const club = worldClubByName(game.seed, game.season, l.teamName, homeLeagueOf(game))
  return !!club && club.team.squad.some((p) => p.id === l.player.id)
}

/* ---------- Negociar ---------- */
export function negotiationLockKey(game: Pick<GameState, 'season' | 'baseStop'>, l: Listing): string {
  return `${game.season}-${game.baseStop}-${listingKey(l)}`
}

// Categoría que exige el jugador, como letra
export function requiredTierLabel(l: Listing): string {
  return tierLabel(requiredTierIndex(l.player))
}

// Motivo por el que no se puede abrir la negociación, o null si se puede
export function negotiateBlocker(game: GameState, budget: number, listing: Listing): string | null {
  if (!marketOpen(game)) return 'El mercado está cerrado'
  if ((game.negotiationLocks ?? []).includes(negotiationLockKey(game, listing))) return 'Rompió la negociación hasta la próxima ventana'
  if (getUserSquad(game.league).length >= MAX_SQUAD) return `Plantilla llena (${MAX_SQUAD})`
  const required = requiredTierIndex(listing.player)
  if (userTier(game) < required) return `Exige un club de categoría ${tierLabel(required)} (el tuyo: ${tierLabel(userTier(game))})`
  const cheapest = roundK(listing.price * NEGOTIATION.greed[0] * NEGOTIATION.floor * (1 - 0.12))
  if (budget < cheapest) return 'No alcanza el presupuesto'
  if (!stillThere(game, listing)) return 'Ya no está disponible'
  return null
}

// Lo que exige el jugador en esta ventana (siempre lo mismo para la misma ventana)
export function openDemand(game: GameState, listing: Listing): Demand {
  const price = listing.price
  const rivalPool = worldClubs(game)
    .filter((c) => c.name !== listing.teamName && c.budget >= price && tierIndexOf(pointsOf(game.clubPoints, c.key, c.prestige)) >= requiredTierIndex(listing.player))
    .map((c) => c.name)
  return buildDemand({
    price,
    required: requiredTierIndex(listing.player),
    clubTier: userTier(game),
    salt: `${game.seed}-${negotiationLockKey(game, listing)}`,
    rivals: rivalPool,
  })
}

// Devuelve el motivo por el que no se puede fichar, o null si se puede
export function buyBlocker(game: GameState, budget: number, listing: Listing, price: number = listing.price): string | null {
  if (!marketOpen(game)) return 'El mercado está cerrado'
  const mine = getUserSquad(game.league)
  if (mine.length >= MAX_SQUAD) return `Plantilla llena (${MAX_SQUAD})`
  if (budget < price) return 'No alcanza el presupuesto'
  if (!stillThere(game, listing)) return 'Ya no está disponible'
  return null
}

function replaceTeam(league: LeagueState, teamId: number, change: (t: SimTeam) => SimTeam): LeagueState {
  const divisions = { ...league.divisions }
  for (const level of [1, 2] as Level[]) {
    const div = divisions[level]
    if (div.teams.some((t) => t.id === teamId)) {
      divisions[level] = { ...div, teams: div.teams.map((t) => (t.id === teamId ? change(t) : t)) }
    }
  }
  return { ...league, divisions }
}

function withSquad(team: SimTeam, squad: SimPlayer[]): SimTeam {
  const lineup = team.autoLineup === false ? repairStarters(squad) : pickStarters(squad)
  return { ...team, squad: lineup, strength: squadStrength(lineup) }
}

// El jugador pasa de su club al tuyo. El club rival repone la plaza con un fichaje de su nivel.
export function buyPlayer(league: LeagueState, listing: Listing, seed: number): LeagueState {
  const { player, teamId } = listing
  const rng = createRng(mixSeed(seed, hash(player.id)))
  const ref = leagueMean([...league.divisions[1].teams, ...league.divisions[2].teams])
  let moved: SimPlayer = { ...player, starter: false, starts: 0 }

  let next = replaceTeam(league, teamId, (t) => {
    const rest = t.squad.filter((p) => p.id !== player.id)
    if (rest.filter((p) => p.pos === player.pos).length < SQUAD_TEMPLATE[player.pos]) {
      rest.push(newSigning(`t${t.id}-m${hash(player.id)}`, player.pos, fillLevel(t, ref, 2), rng))
    }
    // El club vendedor cobra el traspaso
    return { ...withSquad(t, rest), budget: (t.budget ?? 0) + listing.price }
  })

  next = replaceTeam(next, USER_ID, (t) => {
    moved = { ...moved, starter: false }
    return withSquad(t, [...t.squad, moved])
  })
  return next
}

// Cierra un fichaje de cualquier liga al precio pactado. Devuelve la liga con el jugador ya en tu plantilla (null si no se pudo).
export function signPlayer(game: GameState, listing: Listing, price: number): LeagueState | null {
  if (listing.leagueId === homeLeagueOf(game)) return buyPlayer(game.league, { ...listing, price }, game.seed)
  const found = worldTransferOut(
    game.seed,
    game.season,
    homeLeagueOf(game),
    listing.leagueId,
    listing.teamName,
    listing.player.id,
    price,
    mixSeed(game.seed, game.season, hash(listingKey(listing))),
  )
  if (!found) return null
  // Los ids de jugador se repiten entre ligas: al llegar a tu plantilla se le da uno propio
  const moved: SimPlayer = { ...found, id: `w-${listing.leagueId}-${found.id}`, starter: false, starts: 0 }
  return replaceTeam(game.league, USER_ID, (t) => withSquad(t, [...t.squad, moved]))
}

/* ---------- Vender ---------- */
export function quickSalePrice(p: SimPlayer): number {
  return roundK(marketValue(p) * QUICK_SALE)
}

export function sellBlocker(game: GameState, player: SimPlayer): string | null {
  if (!marketOpen(game)) return 'El mercado está cerrado'
  const squad = getUserSquad(game.league)
  if (squad.filter((p) => p.pos === player.pos).length <= MIN_PER_POS[player.pos]) {
    return `Necesitas al menos ${MIN_PER_POS[player.pos]} ${player.pos}`
  }
  return null
}

// El jugador pasa a otro club, que suelta a su peor jugador de esa posición si le sobra gente
function transferToClub(league: LeagueState, player: SimPlayer, teamId: number, amount: number): LeagueState {
  return replaceTeam(league, teamId, (t) => {
    const list = [...t.squad, { ...player, starter: false, starts: 0 }]
    while (list.length > MAX_SQUAD) {
      const worst = list
        .filter((p) => p.id !== player.id && list.filter((q) => q.pos === p.pos).length > SQUAD_TEMPLATE[p.pos])
        .sort((a, b) => a.rating - b.rating || a.id.localeCompare(b.id))[0]
      if (!worst) break
      list.splice(list.indexOf(worst), 1)
    }
    return { ...withSquad(t, list), budget: (t.budget ?? 0) - amount }
  })
}

export function sellPlayer(league: LeagueState, playerId: string, teamId: number, amount = 0): LeagueState {
  const player = getUserSquad(league).find((p) => p.id === playerId)
  if (!player) return league

  const next = replaceTeam(league, USER_ID, (t) =>
    withSquad(
      t,
      t.squad.filter((p) => p.id !== playerId),
    ),
  )
  return transferToClub(next, player, teamId, amount)
}

/* ---------- Vender juveniles de la cantera ---------- */
// Se venden desde la propia Cantera (sin ir al Mercado), pero solo con el mercado abierto (Verano e Invierno).
// Un juvenil no está en tu plantilla, así que no hay mínimo por posición que respetar.
export function youthSellBlocker(game: GameState): string | null {
  return marketOpen(game) ? null : 'Solo en Verano o Invierno'
}

// El juvenil pasa al club comprador (tu cantera lo pierde por fuera, en App)
export function sellYouth(league: LeagueState, player: SimPlayer, teamId: number, amount: number): LeagueState {
  return transferToClub(league, player, teamId, amount)
}

// Qué club se queda con tu jugador en una venta directa (siempre el mismo para la misma parada)
export function quickBuyer(game: GameState, playerId: string, youth?: SimPlayer): SimTeam {
  const all = rivals(game.league)
  const rng = createRng(mixSeed(game.seed, game.season, game.round, hash(playerId)))
  const player = youth ?? getUserSquad(game.league).find((p) => p.id === playerId)
  // Solo compran los clubes que pueden pagarlo (si ninguno puede, el más rico se queda con el jugador)
  const price = player ? quickSalePrice(player) : 0
  const rich = all.filter((r) => (r.team.budget ?? 0) >= price)
  if (rich.length === 0) return [...all].sort((a, b) => (b.team.budget ?? 0) - (a.team.budget ?? 0))[0].team
  return pickOne(rich, rng).team
}

/* ---------- Ofertas recibidas ---------- */
// Al llegar a una parada con mercado abierto, otros clubes ofrecen por algunos de tus jugadores
export function buildOffers(game: GameState, rng: Rng): MarketOffer[] {
  if (!marketOpen(game)) return []
  const squad = getUserSquad(game.league)
  const others = rivals(game.league)
  if (others.length === 0 || squad.length === 0) return []

  // Los mejores jugadores atraen más ofertas
  const candidates = shuffle([...squad].sort((a, b) => b.rating - a.rating).slice(0, 12), rng).slice(0, MAX_OFFERS)
  const offers: MarketOffer[] = []
  for (const p of candidates) {
    if (rng() < 0.25) continue
    const factor = 0.95 + rng() * 0.4
    const amount = roundK(marketValue(p) * factor)
    const buyers = others.filter((o) => (o.team.budget ?? 0) >= amount)
    if (buyers.length === 0) continue
    const { team } = pickOne(buyers, rng)
    offers.push({
      id: `${game.season}-${game.baseStop}-${p.id}`,
      playerId: p.id,
      teamId: team.id,
      teamName: team.name,
      amount,
    })
  }
  return [...offers, ...buildBigClubOffers(game, rng, new Set(offers.map((o) => o.playerId)))]
}

/* ---------- Clubes grandes a por tus promesas y estrellas ---------- */
// ¿Le interesa a un club grande? Joven con mucho potencial, o jugador con Val alto
export function isBigClubTarget(p: SimPlayer): boolean {
  const [lo, hi] = potentialRange(p)
  return (p.age <= BIG_BIDS.prospectMaxAge && (lo + hi) / 2 >= BIG_BIDS.prospectPotential) || p.rating >= BIG_BIDS.starRating
}

function isTopTarget(p: SimPlayer): boolean {
  return potentialRange(p)[1] >= BIG_BIDS.topPotential || p.rating >= BIG_BIDS.topRating
}

export function buildBigClubOffers(game: GameState, rng: Rng, skip: Set<string> = new Set()): MarketOffer[] {
  if (!marketOpen(game)) return []
  const home = homeLeagueOf(game)
  const userTeams = rivals(game.league)
  const bigClubs = worldClubs(game).filter((c) => c.prestige >= BIG_BIDS.minPrestige)
  if (bigClubs.length === 0) return []

  // Primero los más valiosos: las joyas son las que más atraen
  const targets = getUserSquad(game.league)
    .filter((p) => isBigClubTarget(p) && !skip.has(p.id))
    .sort((a, b) => marketValue(b) - marketValue(a))

  const offers: MarketOffer[] = []
  const usedClubs = new Set<string>()
  for (const p of targets) {
    if (offers.length >= BIG_BIDS.maxPerWindow) break
    if (rng() >= (isTopTarget(p) ? BIG_BIDS.chanceTop : BIG_BIDS.chance)) continue

    const [pLo, pHi] = BIG_BIDS.premium
    const factor = pLo + rng() * (pHi - pLo) + (p.age <= 21 ? BIG_BIDS.youthExtra : 0)
    const amount = roundK(marketValue(p) * factor)
    const buyers = bigClubs.filter((c) => c.budget >= amount && !usedClubs.has(c.name))
    const club = pickWeighted(buyers, (c) => (c.leagueId === home ? BIG_BIDS.homeWeight : 1), rng)
    if (!club) continue

    usedClubs.add(club.name)
    const teamId = club.leagueId === home ? (userTeams.find(({ team }) => team.name === club.name)?.team.id ?? -1) : -1
    offers.push({
      id: `${game.season}-${game.baseStop}-big-${p.id}`,
      playerId: p.id,
      teamId,
      teamName: club.name,
      amount,
      big: true,
      leagueId: club.leagueId,
      bidderTier: tierIndexOf(pointsOf(game.clubPoints, club.key, club.prestige)),
      tried: [],
    })
  }
  return offers
}

/* ---------- Contrarrestar la oferta ---------- */
// Prima que hay que ofrecerle para que se quede (nivel 0 = estándar, 1 = fuerte)
export function retainCost(offer: MarketOffer, level: number): number {
  return roundK(offer.amount * BIG_BIDS.retainCost[level === 0 ? 0 : 1])
}

// Probabilidad de que acepte quedarse: mejor si tu club es de mayor categoría que el comprador
export function retainChance(game: Pick<GameState, 'clubPoints' | 'prestige'>, offer: MarketOffer, level: number): number {
  const edge = userTier(game) - (offer.bidderTier ?? 0)
  return clamp(BIG_BIDS.retainChance[level === 0 ? 0 : 1] + edge * BIG_BIDS.tierEdge, BIG_BIDS.retainMin, BIG_BIDS.retainMax)
}

// Riesgo de que fuerce su salida gratis (al terminar la temporada) si rechazas sin ofrecerle nada
export function walkRisk(game: Pick<GameState, 'clubPoints' | 'prestige'>, offer: MarketOffer): number {
  const gap = Math.max(0, (offer.bidderTier ?? 0) - userTier(game))
  return clamp(BIG_BIDS.walkBase + gap * BIG_BIDS.walkPerTier, BIG_BIDS.walkMin, BIG_BIDS.walkMax)
}

// Los sorteos son fijos para la misma partida y oferta: recargar la página no cambia el resultado
function offerRoll(game: Pick<GameState, 'seed' | 'season'>, offer: MarketOffer, salt: number): number {
  return createRng(mixSeed(game.seed, game.season, hash(offer.id), salt))()
}

export function retainSucceeds(game: GameState, offer: MarketOffer, level: number): boolean {
  return offerRoll(game, offer, 100 + level) < retainChance(game, offer, level)
}

export function walkSucceeds(game: GameState, offer: MarketOffer): boolean {
  return offerRoll(game, offer, 200) < walkRisk(game, offer)
}

/* ---------- Clubes grandes en los avisos de contrato y de salida ---------- */
// Cuando un jugador termina contrato o quiere irse, los clubes grandes pujan de verdad por él:
// contrato terminado -> prima de fichaje y sueldo (queda libre); quiere irse -> traspaso.
// Todo sale de la semilla de la partida: recargar la página no cambia ni los clubes ni las cifras.
// Años de contrato que ofrece un club (2 a 5). Sale del nombre del club y del jugador: no usa el azar de la partida.
export function contractYears(clubName: string, playerId: string): number {
  return 2 + (hash(`${clubName}:${playerId}:years`) % 4)
}

export function contractBids(
  game: GameState,
  p: SimPlayer,
  kind: 'contrato' | 'salida',
  bonusBase: number, // prima normal de renovación del jugador
  clubs: WorldClubInfo[] = worldClubs(game),
): NoticeBid[] {
  const C = CONTRACT_BIDS
  const rng = createRng(mixSeed(game.seed, game.season, hash(`${kind}:${p.id}`)))
  const chance = isBigClubTarget(p) ? C.chanceTarget : p.rating >= C.goodRating ? C.chanceGood : C.chanceOther
  if (rng() >= chance) return []

  const big = clubs.filter((c) => c.prestige >= BIG_BIDS.minPrestige)
  const home = homeLeagueOf(game)
  const wanted = 1 + Math.floor(rng() * C.maxBids)
  const bids: NoticeBid[] = []
  const used = new Set<string>()
  for (let i = 0; i < wanted; i++) {
    const club = pickWeighted(big.filter((c) => !used.has(c.name)), (c) => (c.leagueId === home ? BIG_BIDS.homeWeight : 1), rng)
    if (!club) break
    used.add(club.name)
    const tier = tierIndexOf(pointsOf(game.clubPoints, club.key, club.prestige))
    if (kind === 'contrato') {
      const [bLo, bHi] = C.bonusFactor
      const [sLo, sHi] = C.salaryFactor
      const bonus = roundK(bonusBase * (bLo + rng() * (bHi - bLo)))
      const salary = roundK(playerSalary(p) * (sLo + rng() * (sHi - sLo)))
      const years = contractYears(club.name, p.id)
      if (club.budget >= bonus) bids.push({ club: club.name, leagueId: club.leagueId, tier, bonus, salary, years })
    } else {
      const [fLo, fHi] = C.feeFactor
      const fee = roundK(marketValue(p) * (fLo + rng() * (fHi - fLo)))
      // Contrato que el club le daría al jugador (solo para mostrarlo: lo que se cobra es el traspaso)
      const years = contractYears(club.name, p.id)
      const salary = roundK(playerSalary(p) * (1.1 + (hash(`${club.name}:${p.id}:sal`) % 41) / 100))
      if (club.budget >= fee) bids.push({ club: club.name, leagueId: club.leagueId, tier, fee, salary, years })
    }
  }
  return bids.sort((a, b) => (b.bonus ?? b.fee ?? 0) - (a.bonus ?? a.fee ?? 0))
}

// Probabilidad de que el jugador se quede si le ofreces esta prima, frente a la mejor puja (sin pujas, siempre se queda)
export function stayChance(game: Pick<GameState, 'clubPoints' | 'prestige'>, offerBonus: number, bids: NoticeBid[]): number {
  const best = bids[0]
  if (!best || !best.bonus) return 1
  const S = CONTRACT_BIDS.stay
  const ratio = Math.min(offerBonus / best.bonus, S.ratioCap)
  const edge = userTier(game) - best.tier
  return clamp(S.base + (ratio - S.ratioFloor) * S.perRatio + edge * S.tierEdge, S.min, S.max)
}

// Probabilidad de convencer a quien quiere irse (nivel 0 = estándar, 1 = fuerte). Sin pujas, siempre acepta
export function convinceChance(game: Pick<GameState, 'clubPoints' | 'prestige'>, bids: NoticeBid[], level: number): number {
  const best = bids[0]
  if (!best) return 1
  const C = CONTRACT_BIDS
  const edge = userTier(game) - best.tier
  return clamp(C.convinceChance[level === 0 ? 0 : 1] + edge * C.convinceTierEdge, C.convinceMin, C.convinceMax)
}

// El sorteo de una opción es fijo para la misma partida y aviso: no se puede recargar para mejorar el resultado
export function bidRoll(game: Pick<GameState, 'seed' | 'season'>, noticeId: string, optionId: string): number {
  return createRng(mixSeed(game.seed, game.season, hash(noticeId), hash(optionId)))()
}
