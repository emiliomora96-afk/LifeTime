/** Configuración general del juego: temporada, paradas, inversiones y avisos. */
import type { SimPlayer } from './players'
import type { LeagueId } from './leagues'

export const TOTAL_SEASONS = 50
export const ROUNDS_PER_SEASON = 38

// ---------- Paradas ----------
export type BaseStopId = 'verano' | 'invierno' | 'cierre'

export interface BaseStop {
  id: BaseStopId
  name: string
  when: string
  actions: string
  round: number // jornadas jugadas al llegar a esta parada
}

export const BASE_STOPS: BaseStop[] = [
  { id: 'verano', name: 'Verano', when: 'Antes de empezar la temporada', actions: 'Mercado, cantera, ojeadores y formación', round: 0 },
  { id: 'invierno', name: 'Invierno', when: 'A mitad de temporada', actions: 'Ajustes rápidos de plantilla y táctica', round: 19 },
  { id: 'cierre', name: 'Cierre', when: 'Al terminar la temporada', actions: 'Resumen, ascensos y descensos, premios y clasificación a Europa', round: 38 },
]

// ---------- Avisos ----------
export interface NoticeBid {
  club: string
  leagueId: LeagueId
  tier: number
  bonus?: number // prima (contratos)
  fee?: number // traspaso
  salary: number
  years: number
}

export interface NoticeOption {
  id: string
  label: string
  detail?: string
  budget?: number // lo que suma (o resta) al presupuesto
  chance?: number // probabilidad de que el jugador acepte
  addPlayer?: SimPlayer
  removePlayerId?: string
  leaveAtEndId?: string
  failLeaveId?: string
  okNote?: string
  failNote?: string
}

export interface Notice {
  id: string
  kind: 'lesion' | 'contrato' | 'salida' | 'ojeadores' | 'oferta' | 'evento'
  icon: string
  title: string
  text: string
  required: boolean
  player?: SimPlayer
  bids?: NoticeBid[]
  options: NoticeOption[]
}

// ---------- Paradas por evento (el orden importa) ----------
export interface EventStop {
  id: string
  name: string
  icon: string
  intro: string
  afterStop: BaseStopId
  chance: number
  notices: Notice[]
}

export const EVENT_STOPS: EventStop[] = [
  { id: 'champions-liga', name: 'Lifetime Champions League', icon: '🏆', intro: 'La fase de liga de la Champions', afterStop: 'verano', chance: 1, notices: [] },
  { id: 'oferta-record', name: 'Oferta récord', icon: '💸', intro: 'Un club grande llama por tu estrella', afterStop: 'invierno', chance: 0.15, notices: [] },
  { id: 'torneo', name: 'Noches europeas', icon: '🌍', intro: 'Las competiciones europeas se deciden', afterStop: 'cierre', chance: 1, notices: [] },
  { id: 'gala', name: 'Gala de premios', icon: '✨', intro: 'La noche del Balón de Oro', afterStop: 'cierre', chance: 1, notices: [] },
  // Partidos grandes (liga, Copa, Supercopa): no salen por sorteo, los abre el motor (ver GRANDE_EVENT en grandes.ts).
  // Debe existir aquí con id 'partido-grande' para que la app reconozca la parada. chance 0 por seguridad.
  { id: 'partido-grande', name: 'Partido grande', icon: '⚽', intro: 'Un partido que merece previa, plan y descanso', afterStop: 'verano', chance: 0, notices: [] },
]

// ---------- Inversiones (nivel 0 a 3) ----------
export type InvestArea = 'academy' | 'stadium' | 'scouts'

export const LEVEL_NAMES = ['Nada', 'Básico', 'Bueno', 'Élite']

export const START_INVESTMENTS: Record<InvestArea, number> = { academy: 1, stadium: 1, scouts: 1 }

export const INVESTMENTS: Record<InvestArea, { label: string; icon: string; effect: string; costs: number[] }> = {
  academy: { label: 'Cantera', icon: '🌱', effect: 'Más y mejores juveniles', costs: [0, 500_000, 1_200_000, 2_500_000] },
  stadium: { label: 'Estadio', icon: '🏟️', effect: 'Más ingresos por entradas', costs: [0, 400_000, 1_000_000, 2_000_000] },
  scouts: { label: 'Ojeadores', icon: '🔭', effect: 'Más probabilidad de encontrar jugadores', costs: [0, 300_000, 800_000, 1_600_000] },
}

export const MISSION_COST = 300_000
