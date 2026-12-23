import { BASE_STOPS, EVENT_STOPS, START_INVESTMENTS, TOTAL_SEASONS } from './config'
import type { BaseStopId, InvestArea, Notice } from './config'
import { buildNotices } from './notices'
import type { ScoutFilter, SimPlayer } from './players'
import {
  LEAGUE_VERSION,
  ROUNDS,
  USER_ID,
  aiWinterWindow,
  computeTable,
  createLeague,
  finishSeason,
  getUserTeam,
  normalizeUserLineup,
  setUserTactic,
  simulateLeague,
  userSeasonResult,
} from './engine'
import type { LeagueState, SeasonOutcome, Tactic } from './engine'
import { ageAcademy, generateIntake } from './academy'
import { buildEuropeFromLeague } from './europe'
import { clAllMatches, clChampionEntrant, clRecord, playChampionsKnockout, playChampionsLeague, userInChampions } from './champions'
import type { ClState } from './champions'
import type { EuropeId, EuropeSeason } from './europe'
import { euroRecord, playEuropeSeason } from './tournament'
import type { EuroRecord, TournamentSeason } from './tournament'
import { buildOffers, worldClubs } from './market'
import type { MarketOffer } from './market'
import { clamp, createRng, mixSeed, randomSeed } from './rng'
import type { MoveNews } from './aiclubs'
import { PRESTIGE_MAX, PRESTIGE_MIN, START_PRESTIGE, cupPrestigeChange, prestigeChange } from './economy'
import { balonPrestige, computeBalonDeOro } from './balonDeOro'
import type { BalonRecord } from './balonDeOro'
import { playDomesticSeason, userCopaRecord, userSupercopaRecord } from './domestic'
import { GRANDE_EVENT, anadirPartidoCopa, heldResults, jugarAutomatico, pendienteLiga, planLiga, resolverCopas } from './grandes'
import type { GrandesState, RivalRecord } from './grandes'
import type { CupRecord, DomesticSeason } from './domestic'
import { DEFAULT_LEAGUE, isLeagueId } from './leagues'
import type { LeagueId } from './leagues'
import { setActiveLeague } from './activeLeague'
import { worldSeason } from './worldLeagues'
import { USER_KEY, applySeasonPoints, pointsOf, tierIndexOf } from './prestigeTier'
import type { SeasonWins } from './prestigeTier'

export const GAME_KEY = 'lifetime-game'

// Lo que le pides a los ojeadores: posición, valoración, potencial y edad
export type ScoutOrder = ScoutFilter

export interface SeasonRecord extends SeasonOutcome {
  season: number
  europe?: EuropeId | null // competición europea a la que clasificó esa temporada
  euro?: EuroRecord | null // cómo le fue en el torneo europeo que jugó esa temporada (Paso 9)
  copa?: CupRecord | null // cómo le fue en la Copa del Rey esa temporada
  supercopa?: CupRecord | null // Supercopa de España, si la jugó
  balon?: BalonRecord | null // Lifetime Balón de Oro de esa temporada: el ganador y los mejores (Paso 11)
  strength?: number // nivel del once al cerrar la temporada (Paso 10)
  topScorer?: { name: string; goals: number } | null // goleador del club esa temporada
  bestPlayer?: { name: string; pos: string; rating: number } | null // el mejor jugador del club
}

// Jugador que pasó por tu club: se queda en el legado aunque se retire o se vaya (Paso 10)
export interface Legend {
  id: string
  name: string
  pos: string
  nat?: string
  firstSeason: number
  lastSeason: number
  seasons: number
  goals: number
  assists: number
  apps: number // partidos como titular
  titles: number // títulos (liga, copas o torneo europeo) ganados con tu club
  peak: number // mejor valoración
}

export function legendScore(l: Legend): number {
  return l.goals + l.assists * 0.6 + l.apps * 0.15 + l.titles * 12 + l.seasons * 2 + Math.max(0, l.peak - 70) * 1.5
}

// Suma la temporada que acaba de terminar a la historia de cada jugador del club
function updateLegends(
  legends: Record<string, Legend>,
  league: LeagueState,
  season: number,
  titles: number,
  champions: ClState | null = null,
  domestic: DomesticSeason | null = null,
): { legends: Record<string, Legend>; topScorer: SeasonRecord['topScorer']; bestPlayer: SeasonRecord['bestPlayer'] } {
  const div = league.divisions[league.userDivision]
  const mine = div.teams.find((t) => t.id === USER_ID)
  const goals = new Map<string, number>()
  const assists = new Map<string, number>()
  for (const m of div.results) {
    for (const e of m.goals) {
      if (e.team !== USER_ID) continue
      goals.set(e.scorer, (goals.get(e.scorer) ?? 0) + 1)
      if (e.assist) assists.set(e.assist, (assists.get(e.assist) ?? 0) + 1)
    }
  }
  // Los goles y asistencias de las copas y de la Champions también cuentan para tus jugadores (no solo los de liga)
  const count = (scorer: string, assist: string | null) => {
    goals.set(scorer, (goals.get(scorer) ?? 0) + 1)
    if (assist) assists.set(assist, (assists.get(assist) ?? 0) + 1)
  }
  if (champions && champions.season === season) {
    for (const m of clAllMatches(champions)) {
      for (const g of m.goals) {
        if ((g.side === 0 ? m.home : m.away) === 'user') count(g.scorer.id, g.assist ? g.assist.id : null)
      }
    }
  }
  if (domestic && domestic.season === season) {
    for (const tie of [...domestic.copa.ties, ...domestic.supercopa.ties]) {
      for (const g of tie.goals ?? []) {
        if ((g.side === 0 ? tie.home : tie.away) === 'user') count(g.scorer, g.assist)
      }
    }
  }
  const next = { ...legends }
  let topScorer: SeasonRecord['topScorer'] = null
  let bestPlayer: SeasonRecord['bestPlayer'] = null
  for (const p of mine?.squad ?? []) {
    const g = goals.get(p.id) ?? 0
    const prev = next[p.id]
    next[p.id] = {
      id: p.id,
      name: p.name,
      pos: p.pos,
      nat: p.nat,
      firstSeason: prev?.firstSeason ?? season,
      lastSeason: season,
      seasons: (prev?.seasons ?? 0) + 1,
      goals: (prev?.goals ?? 0) + g,
      assists: (prev?.assists ?? 0) + (assists.get(p.id) ?? 0),
      apps: (prev?.apps ?? 0) + (p.starts ?? 0),
      titles: (prev?.titles ?? 0) + titles,
      peak: Math.max(prev?.peak ?? 0, p.rating),
    }
    if (g > 0 && (!topScorer || g > topScorer.goals)) topScorer = { name: p.name, goals: g }
    if (!bestPlayer || p.rating > bestPlayer.rating) bestPlayer = { name: p.name, pos: p.pos, rating: p.rating }
  }
  return { legends: next, topScorer, bestPlayer }
}

export interface GameState {
  leagueId?: LeagueId // la liga en la que juegas (si falta, es España: partidas de antes de tener más ligas)
  seed: number // semilla de la partida: permite repetir la simulación exacta
  season: number
  round: number // jornadas jugadas
  baseStop: BaseStopId // última parada base alcanzada
  eventId: string | null // parada por evento activa, si la hay
  pending: string[] // eventos que faltan por mostrar
  notices: Notice[] // avisos de la parada actual
  answers: Record<string, string> // aviso -> opción elegida
  notes?: Record<string, string> // aviso -> lo que pasó al responderlo (si aceptó quedarse, si se fue con otro club...)
  investments: Record<InvestArea, number> // nivel 0 a 3 de cada inversión
  scoutOrder: ScoutOrder | null // búsqueda en curso
  leaving: string[] // jugadores que se van al terminar la temporada
  academy: SimPlayer[] // juveniles de la cantera del club
  europe: EuropeSeason | null // competiciones europeas de esta temporada (se arman al cerrar la anterior)
  tournament: TournamentSeason | null // torneo europeo ya simulado por el motor (se calcula al abrir la parada 'torneo')
  champions: ClState | null // Lifetime Champions League: fase de liga (parada de inicio) y eliminatorias (parada final)
  domestic: DomesticSeason | null // Copa del Rey y Supercopa de esta temporada (se simulan al llegar al cierre)
  grandes?: GrandesState | null // partidos grandes de esta temporada (liga, Copa y Supercopa). Si falta (partidas antiguas), no hay ninguno
  rivales?: Record<string, RivalRecord> // historial de tu club contra cada rival de los partidos grandes
  offers: MarketOffer[] // ofertas de otros clubes por tus jugadores (solo con el mercado abierto)
  league: LeagueState // las dos divisiones con sus partidos
  legends: Record<string, Legend> // jugadores que pasaron por tu club y sus números (Paso 10)
  news: MoveNews[] // fichajes y juveniles destacados de los demás clubes en la última ventana (Paso 10)
  tactic: Tactic // táctica del club del jugador
  prestige: number
  clubPoints?: Record<string, number> // puntos de categoría (F a S) de cada club de las 5 ligas; 'user' es el tuyo
  negotiationLocks?: string[] // negociaciones rotas en esta ventana (el jugador no vuelve a negociar hasta la siguiente)
  history: SeasonRecord[] // resultado de cada temporada terminada
  finished: boolean
}

export function initialGame(rng: () => number = Math.random, leagueId: LeagueId = DEFAULT_LEAGUE): GameState {
  setActiveLeague(leagueId) // todo lo que se genera a partir de aquí (jugadores, clubes, copas) es de esta liga
  const seed = randomSeed()
  const base: GameState = {
    leagueId,
    seed,
    season: 1,
    round: BASE_STOPS[0].round,
    baseStop: BASE_STOPS[0].id,
    eventId: null,
    pending: [],
    notices: [],
    answers: {},
    notes: {},
    investments: { ...START_INVESTMENTS },
    scoutOrder: null,
    leaving: [],
    academy: [],
    europe: null,
    tournament: null,
    champions: null,
    domestic: null,
    offers: [],
    league: createLeague(seed, leagueId),
    legends: {},
    news: [],
    tactic: 'equilibrada',
    prestige: START_PRESTIGE,
    clubPoints: {},
    negotiationLocks: [],
    history: [],
    finished: false,
  }
  const teamLevel = getUserTeam(base.league)?.strength ?? 65
  const academy = generateIntake([], base.investments.academy, teamLevel, 1, rng)
  const started = { ...base, academy }
  return { ...started, notices: buildNotices(started, rng), offers: buildOffers(started, rng) }
}

// ¿Hay una partida guardada que se puede cargar tal cual? (si no, se empieza de cero)
export function hasCompatibleSave(): boolean {
  try {
    const raw = localStorage.getItem(GAME_KEY)
    if (!raw) return false
    const g = JSON.parse(raw) as Partial<GameState>
    return validSave(g)
  } catch {
    return false
  }
}

function validSave(g: Partial<GameState>): boolean {
  return !(
    typeof g.seed !== 'number' ||
    typeof g.season !== 'number' ||
    typeof g.round !== 'number' ||
    !BASE_STOPS.some((s) => s.id === g.baseStop) ||
    !Array.isArray(g.notices) ||
    typeof g.investments !== 'object' ||
    g.investments === null ||
    !Array.isArray(g.leaving) ||
    !Array.isArray(g.academy) ||
    !Array.isArray(g.offers) ||
    typeof g.league !== 'object' ||
    g.league === null ||
    !('divisions' in g.league) ||
    !('year' in g.league) ||
    (g.league as LeagueState).v !== LEAGUE_VERSION ||
    typeof g.tactic !== 'string' ||
    typeof g.prestige !== 'number' ||
    !Array.isArray(g.history)
  )
}

// Convierte un texto de partida en un estado listo para usar (null si está dañado o es de otra versión)
export function parseGame(raw: unknown): GameState | null {
  if (typeof raw !== 'object' || raw === null) return null
  const g = raw as Partial<GameState>
  if (!validSave(g)) return null
  // La liga se fija antes de generar nada: las partidas de antes de tener más ligas son de España
  const leagueId: LeagueId = isLeagueId(g.leagueId) ? g.leagueId : DEFAULT_LEAGUE
  setActiveLeague(leagueId)
  const loaded = {
    ...initialGame(undefined, leagueId),
    ...g,
    leagueId,
    investments: { ...START_INVESTMENTS, ...g.investments },
    legends: typeof g.legends === 'object' && g.legends !== null ? g.legends : {},
    news: Array.isArray(g.news) ? g.news : [],
  } as GameState
  // Si el once guardado no es un 4-3-3 válido, se corrige al cargar
  return ensureDomestic({ ...loaded, league: normalizeUserLineup(loaded.league) })
}

// Una partida guardada con la liga ya terminada pero sin copas (versión anterior) las recibe al cargar
function ensureDomestic(game: GameState): GameState {
  if (game.finished || game.baseStop !== 'cierre') return game
  if (game.domestic && game.domestic.season === game.season) return game
  return { ...game, domestic: playDomesticSeason(game.league, mixSeed(game.seed, game.season, 4242), game.season) }
}

// fallbackLeague: la liga del club guardado. Si la partida guardada falta, está dañada o es de una versión vieja,
// la partida nueva se crea en esa liga (y no en España), para que el club y su liga no se separen.
export function loadGame(fallbackLeague?: LeagueId): GameState {
  let leagueId: LeagueId = fallbackLeague ?? DEFAULT_LEAGUE
  try {
    const raw = localStorage.getItem(GAME_KEY)
    if (!raw) return initialGame(undefined, leagueId)
    const saved = JSON.parse(raw) as unknown
    const savedLeague = (saved as Partial<GameState> | null)?.leagueId
    if (fallbackLeague === undefined && isLeagueId(savedLeague)) leagueId = savedLeague
    return parseGame(saved) ?? initialGame(undefined, leagueId)
  } catch {
    return initialGame(undefined, leagueId)
  }
}

export function saveGame(game: GameState): void {
  try {
    localStorage.setItem(GAME_KEY, JSON.stringify(game))
  } catch {
    // Si no se puede guardar, la partida sigue en esta sesión
  }
}

// Prestigio del Balón de Oro para los clubes de la IA (el de tu club va aparte, en game.prestige)
function withBalonPrestige(league: LeagueState, awards: { teamId: number; bonus: number }[]): LeagueState {
  const bonus = new Map<number, number>()
  for (const a of awards) if (a.teamId !== USER_ID) bonus.set(a.teamId, (bonus.get(a.teamId) ?? 0) + a.bonus)
  if (bonus.size === 0) return league
  const divisions = { ...league.divisions }
  for (const level of [1, 2] as const) {
    const div = divisions[level]
    divisions[level] = {
      ...div,
      teams: div.teams.map((t) => (bonus.has(t.id) ? { ...t, prestige: clamp((t.prestige ?? 10) + (bonus.get(t.id) ?? 0), PRESTIGE_MIN, PRESTIGE_MAX) } : t)),
    }
  }
  return { ...league, divisions }
}

// Quién ganó cada título nacional y la Champions esta temporada, en las 5 ligas (para los puntos de categoría)
function seasonWins(game: GameState, done: DomesticSeason | null, nextEurope: EuropeSeason, realClubs: Set<string>): SeasonWins {
  const home = game.leagueId ?? DEFAULT_LEAGUE
  const wins: SeasonWins = { liga: [], copa: [], supercopa: [], champions: [], championsSpot: [] }
  const leagueChampion = (league: LeagueState, mine: boolean) => {
    const first = league.divisions[1]
    if (first.played === 0) return
    const top = computeTable(first)[0]
    if (!top) return
    const name = first.teams.find((t) => t.id === top.id)?.name ?? ''
    if (mine && top.id === USER_ID) wins.liga.push(USER_KEY)
    else if (name) wins.liga.push(name)
  }
  const cupWinner = (t: { entrants: { id: string; name: string; tier: number; user?: boolean }[]; champion: string }, into: string[]) => {
    const e = t.entrants.find((x) => x.id === t.champion)
    if (!e || e.tier === 3) return
    if (e.user) into.push(USER_KEY)
    else if (e.name) into.push(e.name)
  }
  leagueChampion(game.league, true)
  if (done) {
    cupWinner(done.copa, wins.copa)
    cupWinner(done.supercopa, wins.supercopa)
  }
  for (const w of worldSeason(game.seed, game.season, ROUNDS, home)) {
    leagueChampion(w.league, false)
    if (w.domestic) {
      cupWinner(w.domestic.copa, wins.copa)
      cupWinner(w.domestic.supercopa, wins.supercopa)
    }
  }
  const cl = game.champions && game.champions.season === game.season ? game.champions : null
  const champ = cl ? clChampionEntrant(cl) : null
  if (champ) wins.champions.push(champ.user ? USER_KEY : champ.name)
  // Clasificados a la Champions de la próxima temporada (se ignoran los invitados de relleno: no son clubes de las 5 ligas)
  for (const e of nextEurope.fields.champions) {
    if (e.user) wins.championsSpot.push(USER_KEY)
    else if (realClubs.has(e.name)) wins.championsSpot.push(e.name)
  }
  return wins
}

// Pasa a la siguiente parada base y simula los partidos del tramo
// Avanza el tramo de liga con partidos grandes: se detiene justo antes de cada uno (para jugarlo con previa y plan)
// y, al terminar la liga, antes de cada eliminatoria de copa en la que juega tu club. Cada partido de liga entra en la
// tabla una sola vez: el motor lo coloca en su jornada en lugar de simularlo.
function nextBaseGrandes(game: GameState, idx: number, next: (typeof BASE_STOPS)[number]): GameState {
  const planned = planLiga(game, next)
  const due = pendienteLiga(planned, next.round)
  // El primer tramo usa la semilla de siempre; los que se reanudan tras un partido, una propia
  const seed =
    game.round === BASE_STOPS[idx].round
      ? mixSeed(game.seed, game.season, next.round)
      : mixSeed(game.seed, game.season, next.round, game.round)
  const base = setUserTactic(planned.league, planned.tactic)
  if (due) {
    const round = (due.round as number) - 1
    const league = simulateLeague(base, round, seed, heldResults(planned))
    return { ...planned, league, round, eventId: GRANDE_EVENT, pending: [] }
  }
  let league = simulateLeague(base, next.round, seed, heldResults(planned))
  let news = planned.news
  if (next.id === 'invierno') {
    league = aiWinterWindow(league, mixSeed(game.seed, game.season, 555))
    news = league.moves ?? []
  }
  let domestic = planned.domestic
  let state: GameState = { ...planned, league, news }
  if (next.id === 'cierre') {
    const cups = resolverCopas(state, league, mixSeed(game.seed, game.season, 4242))
    if (cups.pending) {
      state = anadirPartidoCopa({ ...state, round: next.round }, cups.pending)
      return { ...state, round: next.round, eventId: GRANDE_EVENT, pending: [] }
    }
    domestic = cups.domestic
  }
  return { ...state, domestic, baseStop: next.id, round: next.round, eventId: null, pending: [] }
}

function nextBase(game: GameState, grandes = false): GameState {
  const idx = BASE_STOPS.findIndex((s) => s.id === game.baseStop)
  const next = BASE_STOPS[idx + 1]

  if (next && grandes) return nextBaseGrandes(game, idx, next)
  if (next) {
    let league = simulateLeague(
      setUserTactic(game.league, game.tactic),
      next.round,
      mixSeed(game.seed, game.season, next.round),
    )
    let news = game.news
    // A mitad de temporada los demás clubes también mueven ficha
    if (next.id === 'invierno') {
      league = aiWinterWindow(league, mixSeed(game.seed, game.season, 555))
      news = league.moves ?? []
    }
    // Al llegar al cierre la liga está terminada: es el momento de simular las copas nacionales
    const domestic =
      next.id === 'cierre'
        ? playDomesticSeason(league, mixSeed(game.seed, game.season, 4242), game.season)
        : game.domestic
    return { ...game, league, news, domestic, baseStop: next.id, round: next.round, eventId: null, pending: [] }
  }

  // Fin de la temporada
  const outcome = userSeasonResult(game.league)
  // Quién juega Europa la temporada siguiente, según la posición final en 1.ª división
  const europe = buildEuropeFromLeague(game.league, game.season + 1, mixSeed(game.seed, game.season, 888), game.seed)
  const euro =
    clRecord(game.champions, game.season) ??
    (game.tournament && game.tournament.season === game.season ? euroRecord(game.tournament) : null)
  const done = game.domestic && game.domestic.season === game.season ? game.domestic : null
  const copa = done ? userCopaRecord(done) : null
  const supercopa = done ? userSupercopaRecord(done) : null
  const titles =
    (outcome.champion && outcome.division === 1 ? 1 : 0) +
    (euro?.champion ? 1 : 0) +
    (copa?.champion ? 1 : 0) +
    (supercopa?.champion ? 1 : 0)
  // Lifetime Balón de Oro: se calcula con todo lo que pasó esta temporada (liga, copas y Champions)
  const balon = computeBalonDeOro({ league: game.league, champions: game.champions, domestic: done, season: game.season, seed: game.seed })
  const balonAwards = balonPrestige(balon)
  const balonUser = balonAwards.filter((a) => a.teamId === USER_ID).reduce((n, a) => n + a.bonus, 0)
  const closed = updateLegends(game.legends, game.league, game.season, titles, game.champions, done)
  const strength = getUserTeam(game.league)?.strength
  const history = [
    ...game.history,
    { season: game.season, ...outcome, europe: europe.user, euro, copa, supercopa, balon, strength, topScorer: closed.topScorer, bestPlayer: closed.bestPlayer },
  ]
  // El prestigio de tu club no tiene tope: cada liga, copa o premio sigue sumando
  const prestige = Math.max(PRESTIGE_MIN, game.prestige + prestigeChange({ ...outcome, prestige: game.prestige }) + cupPrestigeChange(copa, supercopa) + balonUser)

  // Puntos de categoría: los títulos de las 5 ligas, la Champions y la clasificación a la Champions suman a los clubes que lo logran
  const prestigeByClub = new Map<string, number>(worldClubs(game).map((c) => [c.key, c.prestige]))
  prestigeByClub.set(USER_KEY, game.prestige)
  const clubPoints = applySeasonPoints(game.clubPoints, prestigeByClub, seasonWins(game, done, europe, new Set(prestigeByClub.keys())))

  if (game.season >= TOTAL_SEASONS) {
    return { ...game, history, clubPoints, legends: closed.legends, prestige, finished: true, eventId: null, pending: [], tournament: null, champions: null }
  }
  const closedLeague = finishSeason(game.league, mixSeed(game.seed, game.season, 999), {
    academyBonus: (game.investments.academy - 1) * 2.5,
    leaving: game.leaving,
  })
  const league = withBalonPrestige(closedLeague, balonAwards)

  // La cantera: los juveniles crecen, los que pasan de 19 años se van y llegan otros nuevos
  const rng = createRng(mixSeed(game.seed, game.season, 777))
  const aged = ageAcademy(game.academy, rng, game.investments.academy)
  const teamLevel = getUserTeam(league)?.strength ?? 65
  // Cuanto más categoría tiene tu club (con los puntos ya sumados esta temporada), mejores promesas llegan
  const clubTier = tierIndexOf(pointsOf(clubPoints, USER_KEY, prestige))
  const intake = generateIntake(aged, game.investments.academy, teamLevel, game.season + 1, rng, 'u', clubTier)

  return {
    ...game,
    season: game.season + 1,
    baseStop: BASE_STOPS[0].id,
    round: BASE_STOPS[0].round,
    eventId: null,
    pending: [],
    grandes: null,
    league,
    legends: closed.legends,
    news: league.moves ?? [],
    academy: [...aged, ...intake],
    europe,
    tournament: null,
    champions: null,
    domestic: null,
    leaving: [],
    prestige,
    clubPoints,
    negotiationLocks: [],
    history,
  }
}

// Hay eventos que solo existen si pasa algo concreto en la temporada
function eventApplies(eventId: string, game: GameState): boolean {
  if (eventId === 'torneo') return game.europe !== null && game.europe.season === game.season
  if (eventId === 'champions-liga') return userInChampions(game) // solo si tu club juega la Champions
  if (eventId === GRANDE_EVENT) return false // lo abre el motor al llegar a un partido grande, no el sorteo
  return true
}

// Avanza a la siguiente parada (evento o base) y genera sus avisos
// opts.grandes: con true (lo usa la pantalla del juego) el avance se detiene en los partidos grandes de tu club. Sin ella
// el avance es el de siempre, de un tirón. Si se llega aquí con un partido grande sin jugar, se juega con el plan equilibrado.
export function advance(game: GameState, rng: () => number = Math.random, opts: { grandes?: boolean } = {}): GameState {
  if (game.finished) return game
  if (game.eventId === GRANDE_EVENT) game = jugarAutomatico(game)
  const grandes = opts.grandes === true || game.eventId === GRANDE_EVENT

  let next: GameState
  if (game.eventId !== null) {
    if (game.pending.length > 0) {
      const [first, ...rest] = game.pending
      next = { ...game, eventId: first, pending: rest }
    } else {
      next = nextBase({ ...game, eventId: null }, grandes)
    }
  } else {
    const triggered = EVENT_STOPS.filter(
      (e) => e.afterStop === game.baseStop && eventApplies(e.id, game) && rng() < e.chance,
    ).map((e) => e.id)
    if (triggered.length > 0) {
      const [first, ...rest] = triggered
      next = { ...game, eventId: first, pending: rest }
    } else {
      next = nextBase(game, grandes)
    }
  }

  if (next.finished) return next
  // Paso 9: el motor calcula TODO el torneo antes de que se abra la pantalla
  // Parada de inicio: la fase de liga de la Champions, con las plantillas de ese momento
  if (next.eventId === 'champions-liga' && (next.champions === null || next.champions.season !== next.season)) {
    next = { ...next, champions: playChampionsLeague(next) }
  }
  // Parada final: las eliminatorias de la Champions (con el mercado de invierno ya hecho) y las demás competiciones
  if (next.eventId === 'torneo' && next.tournament === null) {
    const cl = playChampionsKnockout(next)
    next = { ...next, champions: cl ?? next.champions }
    next = { ...next, tournament: playEuropeSeason({ ...next, clChampion: cl ? clChampionEntrant(cl) : null }) }
  }
  return {
    ...next,
    notices: buildNotices(next, rng),
    offers: buildOffers(next, rng),
    answers: {},
    notes: {},
    // La búsqueda se entrega en la próxima parada base, no en un evento
    scoutOrder: next.eventId === null ? null : next.scoutOrder,
  }
}
