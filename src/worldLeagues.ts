import { LEAGUE_VERSION, ROUNDS, USER_ID, createLeague, finishSeason, simulateLeague } from './engine'
import type { DivisionState, Level, LeagueState, SimTeam } from './engine'
import { LEAGUE_IDS, leagueDef } from './leagues'
import type { LeagueDef, LeagueId } from './leagues'
import { activeLeagueId, setActiveLeague } from './activeLeague'
import { playDomesticSeason } from './domestic'
import type { DomesticSeason } from './domestic'
import { START } from './lifetimeConfig'
import { createRng, mixSeed } from './rng'
import type { SimPlayer } from './players'
import { newSigning } from './players'
import { SQUAD_TEMPLATE, pickStarters, squadStrength } from './squads'
import { fillLevel, leagueMean } from './aiclubs'

/* ==========================================================================
   Las otras cuatro ligas de Lifetime, simuladas de fondo.
   Tu partida solo juega una liga con detalle; las demás existían solo como "clubes invitados" de Europa,
   sin plantillas ni estadísticas. Aquí cada una de las otras ligas vive con el mismo motor que la tuya:
   plantillas con nombre, goles y asistencias, copa, supercopa, ascensos y descensos, jugadores que envejecen y fichajes.
   Así el Lifetime Balón de Oro puede comparar a los jugadores de las 5 ligas.

   - No se guarda nada en tu partida: todo sale de la semilla (misma semilla = mismo mundo).
   - El estado de inicio de cada temporada se guarda aparte (clave WORLD_KEY) para no recalcular al recargar.
   - Todo lo ajustable está en WORLD.
   ========================================================================== */

export const WORLD = {
  // Cuántas temporadas ya simuladas se guardan en memoria (la actual y la anterior bastan)
  keepSeasons: 2,
  // Dónde se guarda el estado de inicio de temporada de las 4 ligas
  storageKey: 'lifetime-world',
  // Marca de versión del guardado: si cambia, se vuelve a calcular desde cero
  version: 1,
  // true: los clubes de las otras ligas juegan la Champions con el nivel real de su plantilla (el Balón de Oro es justo entre ligas).
  // false: se les ajusta el once al nivel de "invitado" con el que entraban antes (la Champions queda tan fácil como antes, pero los clubes de tu liga la ganan mucho más).
  championsRealLevel: true,
}

const WORLD_KEY = WORLD.storageKey

/* ---------- Tipos ---------- */
export interface WorldLeagueSeason {
  id: LeagueId
  def: LeagueDef
  league: LeagueState // las dos divisiones, jugadas hasta la jornada pedida
  domestic: DomesticSeason | null // copa y supercopa (solo con la temporada completa)
  complete: boolean
}

export interface WorldClub {
  leagueId: LeagueId
  division: Level
  team: SimTeam
}

interface SlimDivision {
  level: Level
  teams: SimTeam[]
  schedule: [number, number][][]
}
interface SlimLeague {
  year: number
  userDivision: Level
  d1: SlimDivision
  d2: SlimDivision
}
interface Snapshot {
  v: number
  seed: number
  home: LeagueId
  season: number
  leagues: Partial<Record<LeagueId, SlimLeague>>
}

interface Played {
  league: LeagueState
  domestic: DomesticSeason
}

interface Cache {
  seed: number
  home: LeagueId
  season: number // temporada a la que corresponde el estado de inicio guardado en 'pre'
  pre: Map<LeagueId, LeagueState>
  played: Map<string, Played>
}

let cache: Cache | null = null

/* ---------- Utilidades ---------- */
export function foreignLeagueIds(home: LeagueId = activeLeagueId()): LeagueId[] {
  return LEAGUE_IDS.filter((id) => id !== home)
}

// Los jugadores de cada liga se generan con las nacionalidades de esa liga: mientras se calcula, es "la liga activa"
function withLeague<T>(id: LeagueId, fn: () => T): T {
  const before = activeLeagueId()
  setActiveLeague(id)
  try {
    return fn()
  } finally {
    setActiveLeague(before)
  }
}

const worldSeed = (seed: number, id: LeagueId) => mixSeed(seed, 91000 + LEAGUE_IDS.indexOf(id))

// Al crear una liga, el motor reserva un puesto de 2.ª para el club del jugador. Aquí lo ocupa un club más de la IA.
function adoptUser(league: LeagueState, def: LeagueDef): LeagueState {
  const p = START.profiles.media
  const pattern = def.lower.patterns[def.lower.patterns.length - 1]
  const place = def.lower.places[def.lower.places.length - 1]
  const fix = (t: SimTeam): SimTeam =>
    t.id !== USER_ID
      ? t
      : {
          ...t,
          name: pattern.replace('{c}', `${place} Nova`),
          city: place,
          colors: ['#334155', '#e2e8f0'],
          tier: 'media',
          budget: p.budget,
          prestige: p.prestige,
          academy: [],
          academyLevel: p.academy,
          stadiumLevel: p.stadium,
        }
  const divisions = {
    1: { ...league.divisions[1], teams: league.divisions[1].teams.map(fix) },
    2: { ...league.divisions[2], teams: league.divisions[2].teams.map(fix) },
  }
  return { ...league, divisions }
}

/* ---------- Guardado del estado de inicio de temporada ---------- */
function slim(l: LeagueState): SlimLeague {
  const cut = (d: DivisionState): SlimDivision => ({ level: d.level, teams: d.teams, schedule: d.schedule })
  return { year: l.year, userDivision: l.userDivision, d1: cut(l.divisions[1]), d2: cut(l.divisions[2]) }
}

function fatten(s: SlimLeague, v: number | undefined): LeagueState {
  const open = (d: SlimDivision): DivisionState => ({ level: d.level, teams: d.teams, schedule: d.schedule, results: [], played: 0 })
  return { v, year: s.year, userDivision: s.userDivision, divisions: { 1: open(s.d1), 2: open(s.d2) } }
}

function saveSnapshot(c: Cache): void {
  try {
    if (typeof localStorage === 'undefined') return
    const leagues: Snapshot['leagues'] = {}
    for (const [id, l] of c.pre) leagues[id] = slim(l)
    const snap: Snapshot = { v: WORLD.version, seed: c.seed, home: c.home, season: c.season, leagues }
    localStorage.setItem(WORLD_KEY, JSON.stringify(snap))
  } catch {
    // Si no cabe, no pasa nada: al recargar se vuelve a calcular
  }
}

function loadSnapshot(seed: number, home: LeagueId, maxSeason: number): Cache | null {
  try {
    if (typeof localStorage === 'undefined') return null
    const raw = localStorage.getItem(WORLD_KEY)
    if (!raw) return null
    const snap = JSON.parse(raw) as Snapshot
    if (snap.v !== WORLD.version || snap.seed !== seed || snap.home !== home || snap.season > maxSeason) return null
    const ids = foreignLeagueIds(home)
    const pre = new Map<LeagueId, LeagueState>()
    for (const id of ids) {
      const s = snap.leagues[id]
      if (!s) return null
      pre.set(id, fatten(s, LEAGUE_VERSION))
    }
    return { seed, home, season: snap.season, pre, played: new Map() }
  } catch {
    return null
  }
}

/* ---------- Una temporada de una liga ---------- */
function playSeason(c: Cache, id: LeagueId, season: number): Played {
  const key = `${id}:${season}`
  const hit = c.played.get(key)
  if (hit) return hit
  const pre = c.pre.get(id) as LeagueState
  const def = leagueDef(id)
  const out = withLeague(id, () => {
    const league = simulateLeague(pre, ROUNDS, mixSeed(c.seed, season, 3811 + LEAGUE_IDS.indexOf(id)))
    const domestic = playDomesticSeason(league, mixSeed(c.seed, season, 3812 + LEAGUE_IDS.indexOf(id)), season, def)
    return { league, domestic }
  })
  c.played.set(key, out)
  // En memoria solo quedan las últimas temporadas
  for (const k of [...c.played.keys()]) {
    if (Number(k.split(':')[1]) < season - (WORLD.keepSeasons - 1)) c.played.delete(k)
  }
  return out
}

function freshCache(seed: number, home: LeagueId): Cache {
  const pre = new Map<LeagueId, LeagueState>()
  for (const id of foreignLeagueIds(home)) {
    const def = leagueDef(id)
    pre.set(id, withLeague(id, () => adoptUser(createLeague(worldSeed(seed, id), id), def)))
  }
  return { seed, home, season: 1, pre, played: new Map() }
}

// Deja el estado de inicio de la temporada pedida listo (avanzando temporada a temporada si hace falta)
function ensure(seed: number, home: LeagueId, season: number): Cache {
  let c = cache
  if (!c || c.seed !== seed || c.home !== home || c.season > season) {
    c = loadSnapshot(seed, home, season) ?? freshCache(seed, home)
    cache = c
  }
  const start = c.season
  while (c.season < season) {
    const next = new Map<LeagueId, LeagueState>()
    for (const id of foreignLeagueIds(home)) {
      const played = playSeason(c, id, c.season).league
      next.set(
        id,
        withLeague(id, () => finishSeason(played, mixSeed(seed, c.season, 3813 + LEAGUE_IDS.indexOf(id)), { academyBonus: 0, leaving: [], userAsAi: true })),
      )
    }
    c.pre = next
    c.season++
  }
  if (c.season !== start) saveSnapshot(c)
  return c
}

/* ---------- Consultas ---------- */
// Corta una temporada ya jugada en la jornada indicada (las estadísticas hasta ese momento)
function truncate(l: LeagueState, round: number): LeagueState {
  if (round >= ROUNDS) return l
  const cut = (d: DivisionState): DivisionState => ({
    ...d,
    results: d.results.filter((m) => m.round <= round),
    played: round,
    teams: d.teams.map((t) => ({
      ...t,
      squad: t.squad.map((p) => (p.starts ? { ...p, starts: Math.round((p.starts * round) / ROUNDS) } : p)),
    })),
  })
  return { ...l, divisions: { 1: cut(l.divisions[1]), 2: cut(l.divisions[2]) } }
}

// Las 4 ligas de la temporada, jugadas hasta la jornada indicada (0 = recién empezada, ROUNDS = terminada)
export function worldSeason(seed: number, season: number, round: number = ROUNDS, home: LeagueId = activeLeagueId()): WorldLeagueSeason[] {
  const c = ensure(seed, home, season)
  return foreignLeagueIds(home).map((id) => {
    const def = leagueDef(id)
    if (round <= 0) return { id, def, league: c.pre.get(id) as LeagueState, domestic: null, complete: false }
    const played = playSeason(c, id, season)
    const complete = round >= ROUNDS
    return { id, def, league: truncate(played.league, round), domestic: complete ? played.domestic : null, complete }
  })
}

// Las 4 ligas al empezar la temporada: plantillas de ese momento
export function worldPreseason(seed: number, season: number, home: LeagueId = activeLeagueId()): { id: LeagueId; league: LeagueState }[] {
  const c = ensure(seed, home, season)
  return foreignLeagueIds(home).map((id) => ({ id, league: c.pre.get(id) as LeagueState }))
}

// Un club de las otras ligas por su nombre, con la plantilla de inicio de temporada (null si no existe: p. ej. los clubes de Portugal o Países Bajos)
export function worldClubByName(seed: number, season: number, name: string, home: LeagueId = activeLeagueId()): WorldClub | null {
  for (const { id, league } of worldPreseason(seed, season, home)) {
    for (const level of [1, 2] as const) {
      const team = league.divisions[level].teams.find((t) => t.name === name)
      if (team) return { leagueId: id, division: level, team }
    }
  }
  return null
}

// Plantilla de un club de otra liga para jugar la Champions: la real de su liga, con nombre y carrera (WORLD.championsRealLevel).
// Con championsRealLevel en false se ajusta el once al nivel con el que el club entra al torneo, como antes de existir las 5 ligas.
export function worldClubSquad(seed: number, season: number, name: string, level: number, home: LeagueId = activeLeagueId()): SimPlayer[] | null {
  const club = worldClubByName(seed, season, name, home)
  if (!club) return null
  const squad = club.team.squad
  if (squad.filter((p) => p.starter).length === 0) return null
  if (WORLD.championsRealLevel) return squad
  const delta = Math.round(level - squadStrength(squad))
  return squad.map((p) => ({ ...p, rating: Math.min(99, Math.max(35, p.rating + delta)) }))
}

// Olvida lo que hay en memoria (como al recargar la página); lo guardado aparte se conserva. Para las pruebas.
export function dropWorldCache(): void {
  cache = null
}

// Para las pruebas y para empezar de cero
export function resetWorld(): void {
  cache = null
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(WORLD_KEY)
  } catch {
    // nada
  }
}

/* ---------- Fichar a un jugador de otra liga ---------- */
// El club extranjero pierde al jugador, cobra el traspaso y repone la plaza con un fichaje de su nivel.
// Se cambia el estado de inicio de la temporada (que se guarda aparte) y se descartan las temporadas ya calculadas de esa liga,
// así lo que simule el mundo de fondo desde ahora cuenta ya con el traspaso. Devuelve al jugador (null si ya no estaba).
export function worldTransferOut(
  seed: number,
  season: number,
  home: LeagueId,
  leagueId: LeagueId,
  teamName: string,
  playerId: string,
  fee: number,
  rngSeed: number,
): SimPlayer | null {
  const c = ensure(seed, home, season)
  const league = c.pre.get(leagueId)
  if (!league) return null
  const divisions = { ...league.divisions }
  let found: SimPlayer | null = null
  for (const level of [1, 2] as Level[]) {
    const div = divisions[level]
    const team = div.teams.find((t) => t.name === teamName)
    if (!team) continue
    const player = team.squad.find((p) => p.id === playerId)
    if (!player) return null
    found = player
    const ref = leagueMean([...league.divisions[1].teams, ...league.divisions[2].teams])
    const rest = team.squad.filter((p) => p.id !== playerId)
    if (rest.filter((p) => p.pos === player.pos).length < SQUAD_TEMPLATE[player.pos]) {
      const rng = createRng(rngSeed)
      const filler = withLeague(leagueId, () => newSigning(`t${team.id}-m${season}-${playerId}`, player.pos, fillLevel(team, ref, 2), rng))
      rest.push(filler)
    }
    const lineup = pickStarters(rest)
    divisions[level] = {
      ...div,
      teams: div.teams.map((t) => (t.id === team.id ? { ...t, squad: lineup, strength: squadStrength(lineup), budget: (t.budget ?? 0) + fee } : t)),
    }
    break
  }
  if (!found) return null
  c.pre.set(leagueId, { ...league, divisions })
  for (const k of [...c.played.keys()]) if (k.startsWith(leagueId + ':')) c.played.delete(k)
  saveSnapshot(c)
  return found
}
