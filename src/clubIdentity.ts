/* Identidad visual de los clubes: escudo y uniforme fijos.
   - El club del jugador guarda sus datos en club.escudo / club.uniforme.
   - Los demás clubes (y las partidas antiguas) se generan aquí a partir del nombre y de sus dos colores,
     siempre igual: no hay azar, solo un "hash" del nombre. */
import type { Club, EscudoData, EstiloUniforme, UniformeData } from './types'
import { FORMAS, SIMBOLOS } from './crestAssets'
import { ESCUDO_CLUBES } from './clubEscudos'
import { CONTRASTE_MIN, contraste, mejorContraste } from './colorUtils'

export function hashTexto(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

// Uniformes de los gigantes (parecidos a sus equivalentes reales): [estilo, color1, color2]
const BLANCO = '#f8fafc'
const NEGRO = '#111827'
const ROJO = '#dc2626'
const AZUL = '#1d4ed8'
const CELESTE = '#7dd3fc'
const GRANATE = '#7f1d1d'
const AMARILLO = '#facc15'
const REALES: Record<string, [EstiloUniforme, string, string]> = {
  // España
  'Real Madrilia': ['lisa', BLANCO, BLANCO],
  'FC Barcelonía': ['rayas', '#1e40af', '#9f1239'],
  'Atlético Madrileño': ['rayas', ROJO, BLANCO],
  'Real Sevillana': ['lisa', BLANCO, ROJO],
  'Valencia Turia CF': ['lisa', BLANCO, '#ea580c'],
  'Athletic Bilbaíno': ['rayas', ROJO, BLANCO],
  'Real Donostiarra': ['rayas', '#2563eb', BLANCO],
  // Inglaterra
  'Arsenhall FC': ['dos-colores', ROJO, BLANCO],
  'Manchester Azure FC': ['lisa', CELESTE, BLANCO],
  'Liverpoole FC': ['lisa', '#b91c1c', BLANCO],
  'Manchester Crimson United': ['lisa', ROJO, NEGRO],
  'Chelsey FC': ['lisa', AZUL, BLANCO],
  'Tottenhall Hotspur': ['lisa', BLANCO, '#1e3a8a'],
  'Newcastel United': ['rayas', NEGRO, BLANCO],
  // Italia
  'Juventis Torino': ['rayas', BLANCO, NEGRO],
  'Internazionali Milano': ['rayas', '#1e3a8a', NEGRO],
  'AC Millan': ['rayas', ROJO, NEGRO],
  'SSC Napolli': ['lisa', '#38bdf8', BLANCO],
  'AS Romma': ['lisa', GRANATE, AMARILLO],
  'SS Lazzio': ['lisa', CELESTE, BLANCO],
  // Alemania
  'Bayren München': ['lisa', ROJO, BLANCO],
  'Borusia Dortmunt': ['dos-colores', AMARILLO, NEGRO],
  'Baier Leverkusen': ['dos-colores', ROJO, NEGRO],
  // Francia
  'Paris Saint-Germaine': ['lisa', '#1e3a8a', ROJO],
  'Olympique Marsella': ['lisa', BLANCO, '#38bdf8'],
  'Olympique Lyonais': ['lisa', BLANCO, AZUL],
  'RC Lenz': ['rayas', AMARILLO, ROJO],
}

export interface Identidad {
  escudo: EscudoData
  uniforme: UniformeData
}

export function identidadAuto(nombre: string, colores: [string, string]): Identidad {
  const [c1, c2] = colores
  // Escudo asignado a mano (clubEscudos.ts); si el club no está, se elige por nombre como antes
  const fijo = ESCUDO_CLUBES[nombre]
  const forma = fijo?.[0] ?? FORMAS[hashTexto(nombre + '#forma') % FORMAS.length].id
  const simbolo = fijo?.[1] ?? SIMBOLOS[hashTexto(nombre + '#simbolo') % SIMBOLOS.length].id
  const colorSimbolo = contraste(c1, c2) >= CONTRASTE_MIN ? c2 : mejorContraste(c1)
  const escudo: EscudoData = { forma, simbolo, colorFondo: c1, colorSimbolo }

  const real = REALES[nombre]
  if (real) return { escudo, uniforme: { estilo: real[0], color1: real[1], color2: real[2] } }

  const r = hashTexto(nombre + '#uniforme') % 10
  const estilo: EstiloUniforme = r < 3 ? 'lisa' : r < 6 ? 'dos-colores' : 'rayas'
  // Rayas o dos colores con tonos casi iguales no se verían: en ese caso, lisa
  const ok = contraste(c1, c2) >= 1.4
  return { escudo, uniforme: { estilo: ok ? estilo : 'lisa', color1: c1, color2: c2 } }
}

export function escudoDeClub(club: Club): EscudoData {
  return club.escudo ?? identidadAuto(club.name, [club.primaryColor, club.secondaryColor]).escudo
}

export function uniformeDeClub(club: Club): UniformeData {
  return club.uniforme ?? identidadAuto(club.name, [club.primaryColor, club.secondaryColor]).uniforme
}
