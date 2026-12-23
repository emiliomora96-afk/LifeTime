import type { LeagueId } from './leagues'

export type Pose = 'saludo' | 'senalar' | 'explicar' | 'contrato' | 'celebrar'

const IMAGENES = import.meta.glob('./assets/asistentes/*.webp', { eager: true, import: 'default' }) as Record<string, string>

// Un asistente por liga. El saludo es lo que dice al presentarse.
export const ASISTENTES: Record<LeagueId, { nombre: string; saludo: string }> = {
  esp: { nombre: 'Federico Ramos', saludo: '¡Hola! Mi nombre es Federico Ramos. Qué ganas tenía de empezar. Voy a dar lo mejor de mí para ayudarte a llevar este club a lo más alto.' },
  ing: { nombre: 'Harry Gordon', saludo: '¡Hola! Mi nombre es Harry Gordon. Aquí se lucha cada balón, y yo haré lo mismo: daré lo mejor de mí para ayudarte.' },
  ita: { nombre: 'Cesar Bartolino', saludo: '¡Hola! Mi nombre es Cesar Bartolino. ¡Benvenuto, jefe! Te lo digo de corazón: voy a dar lo mejor de mí para ayudarte a construir algo grande.' },
  ale: { nombre: 'Alexander Muner', saludo: 'Hola. Mi nombre es Alexander Muner. Bienvenido, jefe. Trabajo con orden y sin excusas. Daré lo mejor de mí para ayudarte en cada decisión.' },
  fra: { nombre: 'Cleford Beaumont', saludo: 'Hola, mi nombre es Cleford Beaumont. Enchanté, jefe. Pensaremos cada paso con calma. Daré lo mejor de mí para ayudarte a hacer historia.' },
}

export function imagenAsistente(liga: LeagueId, pose: Pose): string {
  return IMAGENES[`./assets/asistentes/${liga}-${pose}.webp`]
}
