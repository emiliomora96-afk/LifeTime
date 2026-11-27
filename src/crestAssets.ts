/* Catálogo de formas de escudo y símbolos, y acceso a sus imágenes (capas "relleno" y "líneas"). */

export interface FormaDef {
  id: string
  label: string
  // Centro del círculo más grande que cabe dentro de la forma, y su diámetro (fracción del lienzo cuadrado).
  // Ahí se coloca el símbolo, así también queda bien en las formas con punta.
  cx: number
  cy: number
  d: number
}

export const FORMAS: FormaDef[] = [
  { id: 'escudo_clasico', label: 'Clásico', cx: 0.4971, cy: 0.4382, d: 0.8882 },
  { id: 'escudo_doble_borde', label: 'Doble borde', cx: 0.4971, cy: 0.4118, d: 0.7911 },
  { id: 'circulo', label: 'Círculo', cx: 0.5, cy: 0.4971, d: 0.9867 },
  { id: 'escudo_cuadrado_redondeado', label: 'Redondeado', cx: 0.4971, cy: 0.4735, d: 0.9471 },
  { id: 'escudo_italiano', label: 'Italiano', cx: 0.4971, cy: 0.4853, d: 0.9706 },
  { id: 'hexagono', label: 'Hexágono', cx: 0.4971, cy: 0.4971, d: 0.8625 },
  { id: 'escudo_ondulado', label: 'Ondulado', cx: 0.4941, cy: 0.4588, d: 0.8375 },
  { id: 'escudo_esquinas_cortadas', label: 'Esquinas cortadas', cx: 0.4971, cy: 0.4382, d: 0.8765 },
]

export interface SimboloDef {
  id: string
  label: string
}

export const SIMBOLOS: SimboloDef[] = [
  { id: 'leon', label: 'León' },
  { id: 'aguila', label: 'Águila' },
  { id: 'estrella', label: 'Estrella' },
  { id: 'corona', label: 'Corona' },
  { id: 'balon', label: 'Balón' },
  { id: 'torre', label: 'Torre' },
  { id: 'espadas', label: 'Espadas' },
  { id: 'lobo', label: 'Lobo' },
  { id: 'toro', label: 'Toro' },
  { id: 'dragon', label: 'Dragón' },
  { id: 'ancla', label: 'Ancla' },
  { id: 'rayo', label: 'Rayo' },
  { id: 'laurel', label: 'Laurel' },
  { id: 'flor_de_lis', label: 'Flor de lis' },
  { id: 'halcon', label: 'Halcón' },
  { id: 'caballo', label: 'Caballo' },
  { id: 'alas', label: 'Alas' },
  { id: 'llama', label: 'Llama' },
  { id: 'tridente', label: 'Tridente' },
]

const ESCUDOS = import.meta.glob('./assets/escudos/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
const SIMBOLOS_IMG = import.meta.glob('./assets/simbolos/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
const CAMISETA_IMG = import.meta.glob('./assets/camiseta/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>

export type Capa = 'relleno' | 'lineas'

export function urlForma(id: string, capa: Capa): string {
  return ESCUDOS[`./assets/escudos/${id}_${capa}.png`] ?? ''
}

export function urlSimbolo(id: string, capa: Capa): string {
  return SIMBOLOS_IMG[`./assets/simbolos/${id}_${capa}.png`] ?? ''
}

export function urlCamiseta(capa: Capa | 'sombra'): string {
  return CAMISETA_IMG[`./assets/camiseta/camiseta_${capa}.png`] ?? ''
}

export function formaDe(id: string): FormaDef {
  return FORMAS.find((f) => f.id === id) ?? FORMAS[0]
}
