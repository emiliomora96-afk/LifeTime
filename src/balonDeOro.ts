import { ROUNDS, SCORING, USER_ID, computeTable, scoringWeight } from './engine'
import type { DivisionState, LeagueState, SimTeam } from './engine'
import type { Position } from './sample'
import { clAllMatches } from './champions'
import type { ClState } from './champions'
import type { DomesticSeason } from './domestic'
import { HOME_ID_PREFIX } from './europe'
import { createRng, mixSeed } from './rng'
import { activeLeagueId } from './activeLeague'
import type { LeagueId } from './leagues'
import { worldSeason } from './worldLeagues'
import type { WorldLeagueSeason } from './worldLeagues'

/* ==========================================================================
   Lifetime Balón de Oro
   Compiten los jugadores de las CINCO ligas de Lifetime: la tuya (con tu club) y las otras cuatro, que se simulan de fondo
   con el mismo motor (worldLeagues.ts). Cada temporada, al cerrar, se puntúa a todos los candidatos:
     puntos = títulos del club (si el jugador participó) + puntos por su ranking de rendimiento personal
   Gana quien más puntos suma. Los 10 primeros quedan en el historial. Todo lo ajustable está en BALON.
   ========================================================================== */

export const BALON = {
  name: 'Lifetime Balón de Oro',
  short: 'Balón de Oro',

  // Puntos por los títulos del club. Se suman todos los que ganó el club del jugador esa temporada.
  titles: { champions: 18, liga: 12, copa: 5, supercopa: 3 }, // antes 30/20/15/15 (hasta 80 pts, más que el 1.º del ranking): ahora hasta 38
  // Para cobrar los puntos de títulos: haber sido titular en al menos esta parte de los partidos de liga de su club
  minShare: 0.4,

  // Puntos por el ranking de rendimiento personal (1.º, 2.º, 3.º...). Del 11.º en adelante: 0
  rankPoints: [70, 55, 44, 35, 27, 20, 14, 9, 5, 2], // antes [60, 50, 41, ...]: más premio al rendimiento individual

  // Rendimiento: goles y asistencias (la Champions vale más), vallas invictas para defensas y porteros, y un extra por valoración
  championsMult: 1.5, // un gol o una asistencia en la Champions vale esto frente a uno de liga
  cupMult: 1, // un gol o una asistencia en la Copa o la Supercopa vale esto frente a uno de liga
  goalWeight: 1,
  assistWeight: 1.6, // una asistencia vale esto frente a un gol: los medios con muchas asistencias compiten, pero ya no ganan con números flojos
  cleanSheetWeight: { POR: 1.2, DEF: 0.9, MED: 0, DEL: 0 } as Record<Position, number>,
  ratingBase: 78, // por encima de esta valoración empieza a sumar
  ratingWeight: 0.45,
  // Multiplicador por posición sobre el rendimiento. Ajustado con simulaciones para que los ganadores salgan
  // en torno a 45 % delanteros, 45 % medios, 8 % defensas y 2 % porteros. Es muy sensible en defensas y porteros: muévelo de a poco.
  positionMult: { DEL: 1, MED: 1.22, DEF: 1.38, POR: 1.6 } as Record<Position, number>,
  // Los números de un jugador de 2.ª división (tu club, si aún no ascendió) valen esta parte
  secondDivisionFactor: 0.5,

  // Azar: solo para romper empates (puntos)
  tiebreak: 1,
  // Cuántos jugadores se guardan en el historial de cada temporada (el top que se muestra en la carrera y en la gala)
  keep: 10,

  // Previsión de antes de que ruede el balón (parada de verano): goles esperados de un equipo medio por partido
  // y cuánto cambia con cada punto de nivel por encima o por debajo de la media de su liga (mismo modelo que engine.ts)
  expected: { goalsPerMatch: 1.33, sensitivity: 0.045 },

  // Prestigio para el club del ganador y para los de los puestos 2.º y 3.º
  prestige: [3, 1, 1],
}

export type BalonTitle = 'champions' | 'liga' | 'copa' | 'supercopa'

export interface BalonEntry {
  id: string
  name: string
  pos: Position
  club: string | null // null = tu club
  teamId: number | null // id del club en tu liga (null si juega en otra liga o en un club invitado de Europa): solo los clubes de tu liga ganan prestigio
  league?: LeagueId // liga en la que juega (las entradas guardadas antes de las 5 ligas no lo traen)
  rating?: number // valoración al calcular el premio
  points: number // total
  titlePts: number // por títulos del club
  rankPts: number // por el ranking de rendimiento
  rank: number // puesto en el ranking de rendimiento
  goals: number // goles de liga + copas + Champions
  assists: number
  clGoals: number // de ellos, en la Champions
  clAssists: number
  cupGoals?: number // de ellos, en la Copa y la Supercopa (las entradas guardadas antes de este cambio no lo traen)
  cupAssists?: number
  titles: BalonTitle[]
}

export interface BalonRecord {
  season: number
  top: BalonEntry[] // los mejores de la temporada; el primero es el ganador
  round?: number // jornada hasta la que se calculó (38 = temporada completa). Sin definir = completa
}

export function balonWinner(r: BalonRecord | null | undefined): BalonEntry | null {
  return r?.top[0] ?? null
}

export interface BalonInput {
  league: LeagueState
  champions: ClState | null
  domestic: DomesticSeason | null
  season: number
  seed: number
  leagueId?: LeagueId // la liga de tu partida (si falta, la activa)
  round?: number // jornada hasta la que se cuenta (si falta, las que lleva jugadas tu 1.ª división)
}

// 'pre': antes de que ruede el balón (previsión). 'mid': con la temporada a medias. 'final': temporada completa.
export type BalonPhase = 'pre' | 'mid' | 'final'

export interface BalonCand {
  key: string
  id: string
  name: string
  pos: Position
  rating: number
  teamId: number | null // club de tu liga (prestigio)
  tid: number | null // id del club en su propia liga (para saber qué copa ganó)
  src: 'home' | LeagueId // de qué liga viene: la tuya o una de las otras cuatro
  league: LeagueId | null
  club: string | null
  clEntrant: string // id del club en la Champions
  inFirst: boolean // juega en 1.ª división
  foreign: boolean // club invitado de Europa sin liga simulada (Portugal, Países Bajos)
  factor: number // peso de sus números de liga
  starts: number
  played: number
  lg: number
  la: number
  clg: number
  cla: number
  cg: number // goles en la Copa y la Supercopa
  ca: number
  cs: number // vallas invictas que le tocan
  titles: BalonTitle[] // títulos de su club que cuentan para él (vacío si no jugó lo suficiente)
}

const clEntrantId = (teamId: number) => (teamId === USER_ID ? 'user' : `${HOME_ID_PREFIX}${teamId}`)
const cupEntrantId = (teamId: number) => (teamId === USER_ID ? 'user' : `t${teamId}`)

// Goles, asistencias y vallas invictas de cada club en una división
function divisionStats(div: DivisionState) {
  const goals = new Map<string, number>()
  const assists = new Map<string, number>()
  const sheets = new Map<number, number>()
  for (const m of div.results) {
    if (m.ag === 0) sheets.set(m.home, (sheets.get(m.home) ?? 0) + 1)
    if (m.hg === 0) sheets.set(m.away, (sheets.get(m.away) ?? 0) + 1)
    for (const e of m.goals) {
      goals.set(e.scorer, (goals.get(e.scorer) ?? 0) + 1)
      if (e.assist) assists.set(e.assist, (assists.get(e.assist) ?? 0) + 1)
    }
  }
  return { goals, assists, sheets }
}

// Antes de jugar nada: goles, asistencias y vallas que se esperan de cada jugador según el nivel de su club y su peso en el reparto de goles
function expectedStats(t: SimTeam, div: DivisionState) {
  const mean = div.teams.reduce((n, x) => n + x.strength, 0) / Math.max(1, div.teams.length)
  const k = Math.exp(BALON.expected.sensitivity * (t.strength - mean))
  const teamGoals = ROUNDS * BALON.expected.goalsPerMatch * k
  const sheets = ROUNDS * Math.exp(-BALON.expected.goalsPerMatch / k)
  const scoreW = t.squad.map((p) => scoringWeight(p))
  const assistW = t.squad.map((p) => SCORING.assistWeight[p.pos] * Math.pow(p.rating / 70, SCORING.assistExponent) * (p.starter ? 1 : 0.3))
  const sumS = scoreW.reduce((a, b) => a + b, 0) || 1
  const sumA = assistW.reduce((a, b) => a + b, 0) || 1
  const goals = new Map<string, number>()
  const assists = new Map<string, number>()
  t.squad.forEach((p, i) => {
    goals.set(p.id, (teamGoals * scoreW[i]) / sumS)
    assists.set(p.id, (teamGoals * SCORING.assistChance * assistW[i]) / sumA)
  })
  return { goals, assists, sheets }
}

interface Pool {
  cands: BalonCand[]
  home: Map<string, BalonCand> // jugadores de tu liga por id
  world: Map<string, BalonCand> // jugadores de las otras ligas por 'liga:id'
}

function candidatesOf(
  league: LeagueState,
  worlds: WorldLeagueSeason[],
  homeId: LeagueId,
  champions: ClState | null,
  domestic: DomesticSeason | null,
): Pool {
  const cands: BalonCand[] = []
  const home = new Map<string, BalonCand>()
  const world = new Map<string, BalonCand>()
  const clNames = new Map(champions?.entrants.map((e) => [e.id, e.name]) ?? [])
  const clByName = new Map(champions?.entrants.map((e) => [e.name, e.id]) ?? [])

  // src 'home' = tu liga. Para las otras ligas, src es su id y los clubes no tienen prestigio que ganar (teamId null)
  const addTeam = (t: SimTeam, div: DivisionState, inFirst: boolean, src: 'home' | LeagueId) => {
    const isHome = src === 'home'
    const preseason = div.played === 0
    const st = preseason ? expectedStats(t, div) : divisionStats(div)
    const played = preseason ? ROUNDS : Math.max(1, div.played)
    const factor = inFirst ? 1 : BALON.secondDivisionFactor
    const teamSheets = preseason ? (st as ReturnType<typeof expectedStats>).sheets : ((st as ReturnType<typeof divisionStats>).sheets.get(t.id) ?? 0)
    for (const p of t.squad) {
      const starts = preseason ? (p.starter ? ROUNDS : 0) : (p.starts ?? 0)
      const c: BalonCand = {
        key: isHome ? `t${t.id}:${p.id}` : `w:${src}:${p.id}`,
        id: p.id,
        name: p.name,
        pos: p.pos,
        rating: p.rating,
        teamId: isHome ? t.id : null,
        tid: t.id,
        src,
        league: isHome ? homeId : src,
        club: isHome ? (t.id === USER_ID ? null : t.name) : t.name,
        clEntrant: isHome ? clEntrantId(t.id) : (clByName.get(t.name) ?? ''),
        inFirst,
        foreign: false,
        factor,
        starts,
        played,
        lg: st.goals.get(p.id) ?? 0,
        la: st.assists.get(p.id) ?? 0,
        clg: 0,
        cla: 0,
        cg: 0,
        ca: 0,
        cs: teamSheets * Math.min(1, starts / played),
        titles: [],
      }
      cands.push(c)
      if (isHome) home.set(p.id, c)
      else world.set(`${src}:${p.id}`, c)
    }
  }

  // Candidatos de tu liga: los jugadores de los clubes de 1.ª y los de tu club (esté en la división que esté)…
  for (const t of league.divisions[1].teams) addTeam(t, league.divisions[1], true, 'home')
  if (league.userDivision === 2) {
    const mine = league.divisions[2].teams.find((t) => t.id === USER_ID)
    if (mine) addTeam(mine, league.divisions[2], false, 'home')
  }

  // …los de la 1.ª de las otras cuatro ligas (y los de un club de su 2.ª que juegue la Champions)…
  const worldClub = new Map<string, LeagueId>()
  for (const w of worlds) {
    for (const t of w.league.divisions[1].teams) {
      addTeam(t, w.league.divisions[1], true, w.id)
      worldClub.set(t.name, w.id)
    }
    for (const t of w.league.divisions[2].teams) {
      if (!clByName.has(t.name)) continue
      addTeam(t, w.league.divisions[2], false, w.id)
      worldClub.set(t.name, w.id)
    }
  }

  // …y los que marcaron o asistieron en la Champions (incluidos los de clubes inventados de Portugal y Países Bajos)
  if (champions) {
    const foreign = new Map<string, BalonCand>()
    const pick = (entrant: string, p: { id: string; name: string; pos: Position; rating: number }): BalonCand => {
      const mine = home.get(p.id)
      if (mine && (entrant === 'user' || entrant.startsWith(HOME_ID_PREFIX))) return mine
      const club = clNames.get(entrant) ?? ''
      const lid = worldClub.get(club)
      const real = lid ? world.get(`${lid}:${p.id}`) : undefined
      if (real) return real
      const key = `eu:${entrant}:${p.id}`
      let c = foreign.get(key)
      if (!c) {
        c = {
          key,
          id: p.id,
          name: p.name,
          pos: p.pos,
          rating: p.rating,
          teamId: null,
          tid: null,
          src: 'home',
          league: null,
          club,
          clEntrant: entrant,
          inFirst: false,
          foreign: true,
          factor: 0,
          starts: 0,
          played: 1,
          lg: 0,
          la: 0,
          clg: 0,
          cla: 0,
          cg: 0,
          ca: 0,
          cs: 0,
          titles: [],
        }
        foreign.set(key, c)
        cands.push(c)
      }
      return c
    }
    for (const m of clAllMatches(champions)) {
      for (const g of m.goals) {
        const entrant = g.side === 0 ? m.home : m.away
        pick(entrant, g.scorer).clg++
        if (g.assist) pick(entrant, g.assist).cla++
      }
    }
  }

  // Copa y Supercopa de tu liga: goles y asistencias de los jugadores de 1.ª y de tu club (los de clubes de 2.ª o inferiores no compiten por el premio)
  if (domestic) {
    for (const tie of [...domestic.copa.ties, ...domestic.supercopa.ties]) {
      for (const g of tie.goals ?? []) {
        const scorer = home.get(g.scorer)
        if (scorer) scorer.cg++
        const helper = g.assist ? home.get(g.assist) : undefined
        if (helper) helper.ca++
      }
    }
  }
  // …y las de las otras ligas, con las mismas reglas
  for (const w of worlds) {
    if (!w.domestic) continue
    for (const tie of [...w.domestic.copa.ties, ...w.domestic.supercopa.ties]) {
      for (const g of tie.goals ?? []) {
        const scorer = world.get(`${w.id}:${g.scorer}`)
        if (scorer) scorer.cg++
        const helper = g.assist ? world.get(`${w.id}:${g.assist}`) : undefined
        if (helper) helper.ca++
      }
    }
  }
  return { cands, home, world }
}

// Rendimiento personal de la temporada (antes del multiplicador de posición)
function performance(c: BalonCand): number {
  const goals = c.lg * c.factor + c.cg * c.factor * BALON.cupMult + c.clg * BALON.championsMult
  const assists = c.la * c.factor + c.ca * c.factor * BALON.cupMult + c.cla * BALON.championsMult
  const defence = c.cs * c.factor * BALON.cleanSheetWeight[c.pos]
  const rating = Math.max(0, c.rating - BALON.ratingBase) * BALON.ratingWeight
  return goals * BALON.goalWeight + assists * BALON.assistWeight + defence + rating
}

export function balonPhase(g: Pick<BalonInput, 'league' | 'round'>): BalonPhase {
  const round = g.round ?? g.league.divisions[1].played
  return round >= ROUNDS ? 'final' : round <= 0 ? 'pre' : 'mid'
}

// Todos los candidatos de la temporada (de las 5 ligas), con sus números y los títulos que les cuentan
export function balonPool(g: BalonInput): BalonCand[] {
  const homeId = g.leagueId ?? activeLeagueId()
  const round = g.round ?? g.league.divisions[1].played
  const complete = round >= ROUNDS
  const cl = g.champions && g.champions.season === g.season ? g.champions : null
  const domestic = g.domestic && g.domestic.season === g.season ? g.domestic : null
  const worlds = worldSeason(g.seed, g.season, round, homeId)
  const { cands } = candidatesOf(g.league, worlds, homeId, cl, domestic)

  // Quién ganó cada título esta temporada. La liga solo se decide con las 38 jornadas jugadas
  const first = g.league.divisions[1]
  const champion: Record<string, number | undefined> = {
    home: complete && first.played > 0 ? computeTable(first)[0]?.id : undefined,
  }
  const cups: Record<string, DomesticSeason | null> = { home: domestic }
  for (const w of worlds) {
    champion[w.id] = w.complete ? computeTable(w.league.divisions[1])[0]?.id : undefined
    cups[w.id] = w.domestic
  }
  const clChampion = cl?.champion ?? null

  for (const c of cands) {
    // Los títulos solo cuentan si el jugador participó (titular en al menos minShare de los partidos de liga de su club)
    if (!(c.foreign || c.starts >= BALON.minShare * c.played)) continue
    if (clChampion !== null && c.clEntrant === clChampion) c.titles.push('champions')
    if (c.foreign || c.tid === null) continue
    const ds = cups[c.src]
    if (c.inFirst && c.tid === champion[c.src]) c.titles.push('liga')
    if (ds && cupEntrantId(c.tid) === ds.copa.champion) c.titles.push('copa')
    if (ds && cupEntrantId(c.tid) === ds.supercopa.champion) c.titles.push('supercopa')
  }
  return cands
}

// Rendimiento ya con el multiplicador de su posición: es lo que ordena el ranking personal
export function balonScore(c: BalonCand): number {
  return performance(c) * BALON.positionMult[c.pos]
}

// El premio de la temporada (o su carrera, si todavía no terminó): los BALON.keep mejores de las cinco ligas, ordenados por puntos
export function computeBalonDeOro(g: BalonInput): BalonRecord | null {
  const homeId = g.leagueId ?? activeLeagueId()
  const round = g.round ?? g.league.divisions[1].played
  const cands = balonPool({ ...g, leagueId: homeId, round })
  if (cands.length === 0) return null

  // Ranking de rendimiento
  const ranked = cands.map((c) => ({ c, perf: balonScore(c) })).sort((a, b) => b.perf - a.perf || a.c.key.localeCompare(b.c.key))

  const rng = createRng(mixSeed(g.seed, g.season, 8801))
  const entries = ranked.map(({ c }, i): BalonEntry => {
    const titlePts = c.titles.reduce((n, t) => n + BALON.titles[t], 0)
    const rankPts = BALON.rankPoints[i] ?? 0
    return {
      id: c.id,
      name: c.name,
      pos: c.pos,
      club: c.club,
      teamId: c.teamId,
      ...(c.league ? { league: c.league } : {}),
      rating: c.rating,
      points: titlePts + rankPts + rng() * BALON.tiebreak,
      titlePts,
      rankPts,
      rank: i + 1,
      goals: Math.round(c.lg + c.cg + c.clg),
      assists: Math.round(c.la + c.ca + c.cla),
      clGoals: c.clg,
      clAssists: c.cla,
      cupGoals: c.cg,
      cupAssists: c.ca,
      titles: c.titles,
    }
  })

  const top = entries
    .sort((a, b) => b.points - a.points || a.rank - b.rank)
    .slice(0, BALON.keep)
    .map((e) => ({ ...e, points: Math.round(e.points) }))
  return { season: g.season, top, round }
}

// Prestigio que gana el club de cada uno de los tres primeros (solo clubes de tu liga: los de las otras ligas no tienen prestigio en tu partida)
export function balonPrestige(record: BalonRecord | null): { teamId: number; bonus: number }[] {
  if (!record) return []
  return record.top
    .slice(0, BALON.prestige.length)
    .flatMap((e, i) => (e.teamId === null ? [] : [{ teamId: e.teamId, bonus: BALON.prestige[i] }]))
}

export const POS_LABEL: Record<Position, string> = { POR: 'Portero', DEF: 'Defensa', MED: 'Mediocampista', DEL: 'Delantero' }
export const TITLE_LABEL: Record<BalonTitle, string> = {
  champions: 'Champions',
  liga: 'Liga',
  copa: 'Copa',
  supercopa: 'Supercopa',
}
