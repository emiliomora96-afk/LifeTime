import { clamp, createRng, mixSeed, poisson, type Rng } from './rng'
import { hashTexto } from './clubIdentity'
import { activeLeague } from './activeLeague'
import {
  USER_ID,
  computeTable,
  goalEvents,
  matchLambdas,
  matchStats,
  type GoalEvent,
  type LeagueState,
  type MatchResult,
  type SimTeam,
  type Tactic,
} from './engine'
import {
  EXTRA_TIME_SHARE,
  resolveCups,
  shootout,
  type CupDone,
  type CupDoneKey,
  type CupGoal,
  type CupPending,
  type CupTie,
} from './domestic'
import type { GameState } from './game'
import type { BaseStop } from './config'
import { comentarioResultado, fraseDescanso, frasesPrevia, type FraseCtx } from './grandesFrases'

/* ---------- Tipos ---------- */
// Partidos grandes: los que se juegan aparte, con previa, plan y asistente. Usan la misma simulación rápida de siempre.
export type Plan = 'atacar' | 'equilibrado' | 'defender'
export const PLANES: Plan[] = ['atacar', 'equilibrado', 'defender']
export const PLAN_TACTIC: Record<Plan, Tactic> = { atacar: 'ofensiva', equilibrado: 'equilibrada', defender: 'defensiva' }
export const PLAN_INFO: Record<Plan, { nombre: string; icono: string; detalle: string }> = {
  atacar: { nombre: 'Atacar', icono: '⚔️', detalle: 'Más goles a favor, pero te expones atrás' },
  equilibrado: { nombre: 'Equilibrado', icono: '⚖️', detalle: 'Ni arriesgas ni te encierras' },
  defender: { nombre: 'Defender', icono: '🛡️', detalle: 'Cierras tu área; menos goles, a un lado y a otro' },
}

export type BigKind = 'supercopa-sf' | 'supercopa-final' | 'copa-sf' | 'copa-final' | 'liga-lider' | 'liga-gigante'

export interface BigGoal {
  mine: boolean
  id: string // id del jugador ('' si el rival no tiene plantilla)
  name: string
  assist: string | null
  minute: number
}

export interface BigRival {
  key: string // clave del historial (el nombre del club)
  name: string
  colors: [string, string]
  teamId: number | null // null: club de categorías inferiores (sin plantilla)
  entrantId: string | null // id en la copa
  level: number
  giant: boolean
}

export interface BigResult {
  u: number // goles de tu club (con la prórroga, si la hubo)
  r: number
  goals: BigGoal[]
  et?: boolean
  pk?: { u: number; r: number }
  resultado: 'V' | 'E' | 'D' // en el tiempo jugado (los penales cuentan como empate)
  avanza: boolean | null // eliminatorias: pasa de ronda o gana el título. null si no se decide en este partido
}

export interface BigMatch {
  id: string
  kind: BigKind
  stage?: CupDoneKey
  leg?: 1 | 2
  round?: number // jornada de liga
  rival: BigRival
  userHome: boolean
  neutral: boolean
  cup?: { home: string; away: string } // ids de los dos clubes en la copa
  first?: { u: number; r: number } // la ida, en la vuelta
  step: 'previa' | 'descanso' | 'jugado'
  plan1?: Plan
  plan2?: Plan
  half?: { u: number; r: number; goals: BigGoal[] }
  result?: BigResult
  held?: MatchResult // liga: el partido que entra en la tabla
  tie?: CupTie // copas: el partido que entra en el cuadro
  comment?: string
}

export interface GrandesState {
  season: number
  planned: string[] // tramos de liga ya planificados esta temporada
  matches: BigMatch[]
}

export interface RivalRecord {
  name: string
  w: number
  d: number
  l: number
  gf: number
  ga: number
  racha: { t: 'V' | 'E' | 'D'; n: number }
  ultimo?: { season: number; u: number; r: number; kind: BigKind }
  goleadores: Record<string, { name: string; goals: number }> // los tuyos contra este rival
  goleadoresRival: Record<string, { name: string; goals: number }> // los suyos contra ti
}

export const GRANDE_EVENT = 'partido-grande'
export const CHASE_MAX_GAP = 12 // puntos de diferencia con el líder a partir de los cuales ya no se habla de "acercarse"
const MAX_CHASE = 2

/* ---------- Utilidades ---------- */
function allTeams(league: LeagueState): SimTeam[] {
  return [...league.divisions[1].teams, ...league.divisions[2].teams]
}

function findTeam(league: LeagueState, id: number): SimTeam | undefined {
  return allTeams(league).find((t) => t.id === id)
}

export function userTeam(league: LeagueState): SimTeam {
  return league.divisions[league.userDivision].teams.find((t) => t.id === USER_ID) as SimTeam
}

// Posición de un equipo en la tabla de su división (con la fuerza como desempate si aún no se jugó)
export function posicion(league: LeagueState, teamId: number): { pos: number; level: 1 | 2; points: number } | null {
  for (const level of [1, 2] as const) {
    const div = league.divisions[level]
    if (!div.teams.some((t) => t.id === teamId)) continue
    const rows = computeTable(div)
    const i = rows.findIndex((r) => r.id === teamId)
    return { pos: i + 1, level, points: rows[i]?.points ?? 0 }
  }
  return null
}

function bestPlayer(team: SimTeam | undefined): { name: string; pos: string; rating: number } | null {
  if (!team || team.squad.length === 0) return null
  const p = [...team.squad].sort((a, b) => b.rating - a.rating)[0]
  return { name: p.name, pos: p.pos, rating: p.rating }
}

function rivalFromTeam(t: SimTeam): BigRival {
  return {
    key: t.name,
    name: t.name,
    colors: t.colors ?? ['#64748b', '#f8fafc'],
    teamId: t.id,
    entrantId: `t${t.id}`,
    level: Math.round(t.strength * 10) / 10,
    giant: t.tier === 'elite',
  }
}

function pseudoTeam(r: BigRival): SimTeam {
  return { id: -1, name: r.name, level: r.level, strength: r.level, form: 0, tactic: 'equilibrada', squad: [], colors: r.colors }
}

function rivalTeam(game: GameState, r: BigRival): SimTeam {
  const t = r.teamId !== null ? findTeam(game.league, r.teamId) : undefined
  return t ?? pseudoTeam(r)
}

export function stateOf(game: GameState): GrandesState {
  return game.grandes && game.grandes.season === game.season ? game.grandes : { season: game.season, planned: [], matches: [] }
}

function withMatches(game: GameState, g: GrandesState, matches: BigMatch[]): GameState {
  return { ...game, grandes: { ...g, matches } }
}

function replaceMatch(game: GameState, m: BigMatch): GameState {
  const g = stateOf(game)
  return withMatches(game, g, g.matches.map((x) => (x.id === m.id ? m : x)))
}

/* ---------- Planificación de los partidos de liga ---------- */
interface Fixture {
  round: number
  home: boolean
  opp: number
}

function userFixtures(league: LeagueState): Fixture[] {
  const div = league.divisions[league.userDivision]
  const out: Fixture[] = []
  div.schedule.forEach((pairs, i) => {
    for (const [h, a] of pairs) {
      if (h === USER_ID) out.push({ round: i + 1, home: true, opp: a })
      else if (a === USER_ID) out.push({ round: i + 1, home: false, opp: h })
    }
  })
  return out
}

// Los dos gigantes de la liga: los equivalentes del Barça y el Madrid (los dos clubes de élite con más nivel)
export function gigantes(): string[] {
  return activeLeague()
    .div1.filter((c) => c.tier === 'elite')
    .sort((a, b) => b.base - a.base)
    .slice(0, 2)
    .map((c) => c.name)
}

function ligaMatch(game: GameState, kind: 'liga-gigante' | 'liga-lider', f: Fixture): BigMatch {
  const t = findTeam(game.league, f.opp) as SimTeam
  return {
    id: `${game.season}:${kind}:${f.round}`,
    kind,
    round: f.round,
    rival: rivalFromTeam(t),
    userHome: f.home,
    neutral: false,
    step: 'previa',
  }
}

// Se llama al empezar cada tramo de la liga. Gigantes: en el primer tramo (un partido contra cada uno).
// Liderato: en el segundo, con la tabla de la mitad de la temporada.
export function planLiga(game: GameState, next: BaseStop): GameState {
  const g = stateOf(game)
  if (g.planned.includes(next.id)) return game.grandes === g ? game : { ...game, grandes: g }
  const fixtures = userFixtures(game.league).filter((f) => f.round > game.round && f.round <= next.round)
  const added: BigMatch[] = []
  const usedRounds = new Set(g.matches.map((m) => m.round).filter((r): r is number => r !== undefined))

  if (next.id === 'invierno') {
    const names = new Set(gigantes())
    const seen = new Set<string>()
    for (const f of fixtures) {
      const t = findTeam(game.league, f.opp)
      if (!t || !names.has(t.name) || seen.has(t.name) || usedRounds.has(f.round)) continue
      seen.add(t.name)
      added.push(ligaMatch(game, 'liga-gigante', f))
      usedRounds.add(f.round)
    }
  } else if (next.id === 'cierre') {
    const div = game.league.divisions[game.league.userDivision]
    const rows = computeTable(div)
    const me = rows.findIndex((r) => r.id === USER_ID)
    if (me >= 0) {
      const mine = rows[me].points
      const above = me === 0 ? rows.slice(1, 1 + MAX_CHASE) : rows.slice(0, me)
      const gap = me === 0 ? mine - (rows[1]?.points ?? 0) : rows[0].points - mine
      if (gap <= CHASE_MAX_GAP) {
        // los rivales de arriba (el líder primero); si vas primero, los que te persiguen
        for (const row of above) {
          if (added.length >= MAX_CHASE) break
          const f = fixtures.find((x) => x.opp === row.id)
          if (!f || usedRounds.has(f.round)) continue
          added.push(ligaMatch(game, 'liga-lider', f))
          usedRounds.add(f.round)
        }
      }
    }
  }
  added.sort((a, b) => (a.round ?? 0) - (b.round ?? 0))
  return { ...game, grandes: { ...g, planned: [...g.planned, next.id], matches: [...g.matches, ...added] } }
}

// El próximo partido de liga sin jugar dentro del tramo (por jornada)
export function pendienteLiga(game: GameState, hastaRonda: number): BigMatch | null {
  const g = stateOf(game)
  const due = g.matches
    .filter((m) => m.round !== undefined && m.step !== 'jugado' && (m.round as number) > game.round && (m.round as number) <= hastaRonda)
    .sort((a, b) => (a.round as number) - (b.round as number))
  return due[0] ?? null
}

// Los partidos de liga ya jugados, listos para entrar en su jornada
export function heldResults(game: GameState): MatchResult[] {
  return stateOf(game)
    .matches.filter((m) => m.round !== undefined && m.step === 'jugado' && m.held)
    .map((m) => m.held as MatchResult)
}

/* ---------- Copas ---------- */
function cupDone(game: GameState): CupDone {
  const done: CupDone = {}
  for (const m of stateOf(game).matches) if (m.stage && m.step === 'jugado' && m.tie) done[m.stage] = m.tie
  return done
}

function cupKind(stage: CupDoneKey): BigKind {
  if (stage === 'copa-sf-1' || stage === 'copa-sf-2') return 'copa-sf'
  if (stage === 'copa-final') return 'copa-final'
  return stage === 'super-sf' ? 'supercopa-sf' : 'supercopa-final'
}

function cupMatch(game: GameState, p: CupPending): BigMatch {
  const userHome = p.home.user === true
  const e = userHome ? p.away : p.home
  const t = e.id.startsWith('t') ? findTeam(game.league, Number(e.id.slice(1))) : undefined
  const rival: BigRival = t
    ? rivalFromTeam(t)
    : { key: e.name, name: e.name, colors: e.colors, teamId: null, entrantId: e.id, level: e.level, giant: false }
  let first: BigMatch['first']
  if (p.first) {
    // la ida, vista desde tu club
    const mine = p.first.home === 'user'
    first = { u: mine ? p.first.hg : p.first.ag, r: mine ? p.first.ag : p.first.hg }
  }
  return {
    id: `${game.season}:${p.stage}`,
    kind: cupKind(p.stage),
    stage: p.stage,
    leg: p.stage === 'copa-sf-1' ? 1 : p.stage === 'copa-sf-2' ? 2 : undefined,
    rival,
    userHome,
    neutral: p.neutral,
    cup: { home: p.home.id, away: p.away.id },
    first,
    step: 'previa',
  }
}

// Calcula las copas con lo que ya jugaste. Devuelve las copas terminadas o el siguiente partido grande que toca jugar.
export function resolverCopas(game: GameState, league: LeagueState, seed: number) {
  return resolveCups(league, seed, game.season, activeLeague(), cupDone(game))
}

export function anadirPartidoCopa(game: GameState, p: CupPending): GameState {
  const g = stateOf(game)
  const m = cupMatch(game, p)
  if (g.matches.some((x) => x.id === m.id)) return game.grandes === g ? game : { ...game, grandes: g }
  return withMatches(game, g, [...g.matches, m])
}

/* ---------- El partido ---------- */
export function pendiente(game: GameState): BigMatch | null {
  if (game.eventId !== GRANDE_EVENT) return null
  // El que toca ahora: el de la próxima jornada (liga) o la eliminatoria de copa en curso. Los demás de liga esperan su turno.
  return stateOf(game).matches.find((m) => m.step !== 'jugado' && (m.round === undefined || m.round === game.round + 1)) ?? null
}

function matchRng(game: GameState, m: BigMatch, salt: number): Rng {
  return createRng(mixSeed(game.seed, game.season, hashTexto(m.id), salt))
}

function sides(game: GameState, m: BigMatch, plan: Plan): { user: SimTeam; rival: SimTeam } {
  return { user: { ...userTeam(game.league), tactic: PLAN_TACTIC[plan] }, rival: rivalTeam(game, m.rival) }
}

// Goles esperados de tu club y del rival en un partido completo con ese plan
export function golesEsperados(game: GameState, m: BigMatch, plan: Plan): [number, number] {
  const { user, rival } = sides(game, m, plan)
  if (m.userHome) return matchLambdas(user, rival, m.neutral)
  const [lr, lu] = matchLambdas(rival, user, m.neutral)
  return [lu, lr]
}

function toBigGoals(team: SimTeam, mine: boolean, events: GoalEvent[], wanted: number, from: number, span: number, rng: Rng): BigGoal[] {
  const name = (id: string | null) => (id ? team.squad.find((p) => p.id === id)?.name ?? '' : '')
  const out: BigGoal[] = events.map((e) => ({ mine, id: e.scorer, name: name(e.scorer), assist: e.assist, minute: e.minute }))
  // un club sin plantilla marca igual: sus goles no tienen autor
  for (let i = out.length; i < wanted; i++) out.push({ mine, id: '', name: '', assist: null, minute: from + Math.floor(rng() * span) })
  return out
}

function playSegment(game: GameState, m: BigMatch, plan: Plan, from: number, span: number, share: number, salt: number) {
  const rng = matchRng(game, m, salt)
  const { user, rival } = sides(game, m, plan)
  const [lu, lr] = golesEsperados(game, m, plan)
  const u = poisson(lu * share, rng)
  const r = poisson(lr * share, rng)
  const goals = [
    ...toBigGoals(user, true, goalEvents(user, u, rng, from, span), u, from, span, rng),
    ...toBigGoals(rival, false, goalEvents(rival, r, rng, from, span), r, from, span, rng),
  ].sort((a, b) => a.minute - b.minute)
  return { u, r, goals }
}

export function jugarPrimerTiempo(game: GameState, id: string, plan: Plan): GameState {
  const m = stateOf(game).matches.find((x) => x.id === id)
  if (!m || m.step !== 'previa') return game
  const h = playSegment(game, m, plan, 1, 45, 0.5, 11)
  return replaceMatch(game, { ...m, step: 'descanso', plan1: plan, half: h })
}

function leaderId(m: BigMatch, who: 'user' | 'rival'): string {
  const c = m.cup as { home: string; away: string }
  const userId = c.home === 'user' ? c.home : c.away
  const rivalId = c.home === 'user' ? c.away : c.home
  return who === 'user' ? userId : rivalId
}

export function jugarSegundoTiempo(game: GameState, id: string, plan: Plan): GameState {
  const m = stateOf(game).matches.find((x) => x.id === id)
  if (!m || m.step !== 'descanso' || !m.half) return game
  const h2 = playSegment(game, m, plan, 46, 45, 0.5, 22)
  let u = m.half.u + h2.u
  let r = m.half.r + h2.r
  const goals: BigGoal[] = [...m.half.goals, ...h2.goals]
  const { user, rival } = sides(game, m, plan)
  const rng = matchRng(game, m, 33)
  const result: BigResult = { u, r, goals, resultado: 'E', avanza: null }
  let held: MatchResult | undefined
  let tie: CupTie | undefined

  if (m.round !== undefined) {
    // Liga: el partido completo, con sus estadísticas, entra en su jornada de la tabla
    const [lu, lr] = golesEsperados(game, m, plan)
    const home = m.userHome ? user : rival
    const away = m.userHome ? rival : user
    const [hg, ag] = m.userHome ? [u, r] : [r, u]
    const stats = matchStats(home, away, m.userHome ? lu : lr, m.userHome ? lr : lu, hg, ag, rng)
    const events: GoalEvent[] = goals
      .filter((g) => g.id)
      .map((g) => ({ team: g.mine ? USER_ID : (m.rival.teamId as number), scorer: g.id, assist: g.assist, minute: g.minute }))
    held = { round: m.round, home: home.id, away: away.id, hg, ag, stats, goals: events }
  } else {
    // Copa: eliminatoria. Prórroga (salvo Supercopa y la ida) y penales
    const c = m.cup as { home: string; away: string }
    const userId = leaderId(m, 'user')
    const rivalId = leaderId(m, 'rival')
    const diff = user.strength - rival.strength
    const pUserHome = clamp(0.5 + diff * 0.004, 0.42, 0.58)
    const prior = m.first ? { u: m.first.u, r: m.first.r } : { u: 0, r: 0 }
    const twoLegs = m.stage === 'copa-sf-2'
    const level = () => (twoLegs ? prior.u + u === prior.r + r : u === r)
    const direct = m.kind.startsWith('supercopa')
    let et = false
    let pk: { u: number; r: number } | undefined
    const reg: [number, number] = m.userHome ? [u, r] : [r, u]
    if (m.stage !== 'copa-sf-1' && level() && !direct) {
      et = true
      const [lu, lr] = golesEsperados(game, m, plan)
      const eu = poisson(lu * EXTRA_TIME_SHARE, rng)
      const er = poisson(lr * EXTRA_TIME_SHARE, rng)
      goals.push(
        ...toBigGoals(user, true, goalEvents(user, eu, rng, 91, 30), eu, 91, 30, rng),
        ...toBigGoals(rival, false, goalEvents(rival, er, rng, 91, 30), er, 91, 30, rng),
      )
      goals.sort((a, b) => a.minute - b.minute)
      u += eu
      r += er
    }
    if (m.stage !== 'copa-sf-1' && level()) {
      const [ph, pa] = shootout(m.userHome ? pUserHome : 1 - pUserHome, rng)
      pk = m.userHome ? { u: ph, r: pa } : { u: pa, r: ph }
    }
    let avanza: boolean | null = null
    if (m.stage !== 'copa-sf-1') {
      if (pk) avanza = pk.u > pk.r
      else avanza = twoLegs ? prior.u + u > prior.r + r : u > r
    }
    result.u = u
    result.r = r
    result.et = et
    result.pk = pk
    result.avanza = avanza
    const [hg, ag] = m.userHome ? [u, r] : [r, u]
    const cupGoals: CupGoal[] = goals
      .filter((g) => g.id)
      .map((g) => ({ side: (g.mine === m.userHome ? 0 : 1) as 0 | 1, scorer: g.id, assist: g.assist, minute: g.minute }))
    tie = {
      round: m.kind === 'copa-sf' ? 'sf' : m.kind === 'supercopa-sf' ? 'sf' : 'final',
      home: c.home,
      away: c.away,
      hg,
      ag,
      goals: cupGoals,
      winner: avanza === null ? '' : avanza ? userId : rivalId,
    }
    if (m.neutral) tie.neutral = true
    if (et) {
      tie.et = true
      tie.reg = reg
    }
    if (pk) tie.pk = m.userHome ? [pk.u, pk.r] : [pk.r, pk.u]
    if (m.leg) tie.leg = m.leg
    if (twoLegs) {
      // global en el orden local/visitante de la ida (la ida la juega en casa el club que aquí es visitante)
      const uTot = prior.u + u
      const rTot = prior.r + r
      tie.agg = m.userHome ? [rTot, uTot] : [uTot, rTot]
    }
  }

  result.u = u
  result.r = r
  result.resultado = u > r ? 'V' : u < r ? 'D' : 'E'

  const before = (game.rivales ?? {})[m.rival.key] ?? null
  const rivales = { ...(game.rivales ?? {}), [m.rival.key]: sumarRival(before, m, result) }
  const done: BigMatch = { ...m, step: 'jugado', plan2: plan, result, held, tie }
  const gAfter = replaceMatch({ ...game, rivales }, done)
  // El comentario se guarda con el partido: así no cambia al volver a abrir la pantalla
  const comment = comentarioResultado(
    {
      ...fraseCtx(game, done, before),
      u,
      r,
      half: m.half ? { u: m.half.u, r: m.half.r } : undefined,
      pk: result.pk,
      et: result.et,
      resultado: result.resultado,
      avanza: result.avanza,
      goleador: topGoleador(goals),
      after: rivales[m.rival.key],
    },
    createRng(mixSeed(game.seed, game.season, hashTexto(m.id), 44)),
  )
  return replaceMatch(gAfter, { ...done, comment })
}

function topGoleador(goals: BigGoal[]): { name: string; goals: number } | undefined {
  const count = new Map<string, { name: string; goals: number }>()
  for (const g of goals) {
    if (!g.mine || !g.id) continue
    const c = count.get(g.id) ?? { name: g.name, goals: 0 }
    c.goals++
    count.set(g.id, c)
  }
  return [...count.values()].sort((a, b) => b.goals - a.goals)[0]
}

// Juega el partido con el plan equilibrado (lo usa quien avanza sin pasar por la pantalla, como las simulaciones de prueba)
export function jugarAutomatico(game: GameState): GameState {
  let g = game
  for (let guard = 0; guard < 4; guard++) {
    const m = pendiente(g)
    if (!m) return g
    if (m.step === 'previa') g = jugarPrimerTiempo(g, m.id, 'equilibrado')
    else g = jugarSegundoTiempo(g, m.id, m.plan1 ?? 'equilibrado')
  }
  return g
}

/* ---------- Historial por rival ---------- */
export function sumarRival(prev: RivalRecord | null, m: BigMatch, r: BigResult): RivalRecord {
  const base: RivalRecord = prev ?? {
    name: m.rival.name,
    w: 0,
    d: 0,
    l: 0,
    gf: 0,
    ga: 0,
    racha: { t: 'E', n: 0 },
    goleadores: {},
    goleadoresRival: {},
  }
  const rec: RivalRecord = {
    ...base,
    goleadores: { ...base.goleadores },
    goleadoresRival: { ...base.goleadoresRival },
  }
  if (r.resultado === 'V') rec.w++
  else if (r.resultado === 'D') rec.l++
  else rec.d++
  rec.gf += r.u
  rec.ga += r.r
  rec.racha = base.racha.t === r.resultado && base.racha.n > 0 ? { t: r.resultado, n: base.racha.n + 1 } : { t: r.resultado, n: 1 }
  rec.ultimo = { season: Number(m.id.split(':')[0]), u: r.u, r: r.r, kind: m.kind }
  for (const g of r.goals) {
    if (!g.id) continue
    const bucket = g.mine ? rec.goleadores : rec.goleadoresRival
    const cur = bucket[g.id] ?? { name: g.name, goals: 0 }
    bucket[g.id] = { name: g.name, goals: cur.goals + 1 }
  }
  return rec
}

/* ---------- Previa ---------- */
export interface LadoPrevia {
  name: string
  colors: [string, string]
  pos: string
  figura: { name: string; pos: string; rating: number } | null
}

export interface Previa {
  titulo: string
  competicion: string
  user: LadoPrevia
  rival: LadoPrevia
  frases: string[]
  historial: RivalRecord | null
  ida?: { u: number; r: number }
}

export function tituloGrande(m: BigMatch): string {
  const d = activeLeague()
  switch (m.kind) {
    case 'copa-final':
      return `Final · ${d.cup.name}`
    case 'copa-sf':
      return `Semifinal ${m.leg === 1 ? '(ida)' : '(vuelta)'} · ${d.cup.name}`
    case 'supercopa-sf':
      return `Semifinal · ${d.supercup.name}`
    case 'supercopa-final':
      return `Final · ${d.supercup.name}`
    case 'liga-gigante':
      return `Jornada ${m.round} · Clásico`
    case 'liga-lider':
      return `Jornada ${m.round} · Lucha por el liderato`
  }
}

function posTexto(league: LeagueState, team: SimTeam | undefined): string {
  const d = activeLeague()
  if (!team) return 'Categoría inferior'
  const p = posicion(league, team.id)
  return p ? `${p.pos}.º · ${p.level === 1 ? d.div1Name : d.div2Name}` : '—'
}

function fraseCtx(game: GameState, m: BigMatch, record: RivalRecord | null): FraseCtx {
  const d = activeLeague()
  let gap: number | null = null
  if (m.kind === 'liga-lider') {
    const rows = computeTable(game.league.divisions[game.league.userDivision])
    const me = rows.find((r) => r.id === USER_ID)
    if (me) gap = rows[0].id === USER_ID ? -(me.points - (rows[1]?.points ?? 0)) : rows[0].points - me.points
  }
  return {
    kind: m.kind,
    rival: m.rival.name,
    giant: m.rival.giant,
    record,
    leg: m.leg,
    first: m.first,
    gap,
    copa: d.cup.name,
    supercopa: d.supercup.name,
  }
}

export function previaGrande(game: GameState, clubName: string, clubColors: [string, string], m: BigMatch): Previa {
  const d = activeLeague()
  const me = userTeam(game.league)
  const rival = rivalTeam(game, m.rival)
  const record = (game.rivales ?? {})[m.rival.key] ?? null
  const rng = createRng(mixSeed(game.seed, game.season, hashTexto(m.id), 55))
  const frases = frasesPrevia(fraseCtx(game, m, record), rng)
  return {
    titulo: tituloGrande(m),
    competicion: m.kind.startsWith('copa') ? d.cup.name : m.kind.startsWith('supercopa') ? d.supercup.name : d.leagueTitle,
    user: { name: clubName, colors: clubColors, pos: posTexto(game.league, me), figura: bestPlayer(me) },
    rival: {
      name: m.rival.name,
      colors: m.rival.colors,
      pos: posTexto(game.league, m.rival.teamId === null ? undefined : rival),
      figura: bestPlayer(rival),
    },
    frases,
    historial: record,
    ida: m.first,
  }
}

export function frasePlan1(game: GameState, m: BigMatch): string {
  if (!m.half) return ''
  return fraseDescanso(m.half, createRng(mixSeed(game.seed, game.season, hashTexto(m.id), 66)))
}

// El partido que muestra la pantalla: el que toca jugar o, justo después de jugarlo, el que acaba de terminar
export function partidoActual(game: GameState): BigMatch | null {
  if (game.eventId !== GRANDE_EVENT) return null
  const lista = stateOf(game).matches.filter((m) => m.round === undefined || m.round === game.round + 1)
  return lista[lista.length - 1] ?? null
}
