import type { Pose } from './asistentes'
import type { SectionId } from './sections'

export const PASOS: { seccion: SectionId; pose: Pose; texto: string }[] = [
  { seccion: 'inicio', pose: 'explicar', texto: 'Este es tu resumen: la parada en la que estás, la clasificación, lo que pide la directiva y tu bandeja de entrada.' },
  { seccion: 'parada', pose: 'senalar', texto: 'La temporada avanza por paradas. Aquí respondes las novedades y, cuando estés listo, pulsas el botón de abajo para simular o continuar.' },
  { seccion: 'equipo', pose: 'explicar', texto: 'Tu plantilla y tu alineación. Puedes cambiar titulares o dejar que se arme el once automático. El potencial es un rango que se va cerrando con los años.' },
  { seccion: 'mercado', pose: 'contrato', texto: 'Aquí negocias fichajes, vendes jugadores y respondes ofertas. Ojo: el mercado solo abre en las paradas de Verano e Invierno.' },
  { seccion: 'cantera', pose: 'senalar', texto: 'Tus juveniles. Súbelos al primer equipo cuando estén listos, véndelos o libera su plaza. También puedes mandar a buscar talento.' },
  { seccion: 'tabla', pose: 'explicar', texto: 'La clasificación de tu liga. Fíjate en las zonas de ascenso, descenso y Europa.' },
  { seccion: 'calendario', pose: 'senalar', texto: 'El calendario con los partidos y sus resultados.' },
  { seccion: 'finanzas', pose: 'contrato', texto: 'Presupuesto, ingresos, gastos e inversiones. Antes de gastar, mira el balance proyectado.' },
  { seccion: 'directiva', pose: 'explicar', texto: 'Los dirigentes del club, su confianza en ti y los objetivos de la temporada.' },
  { seccion: 'legado', pose: 'celebrar', texto: 'El palmarés y la historia de tu club. Desde aquí también compartes y guardas tu partida.' },
  { seccion: 'estadisticas', pose: 'senalar', texto: 'Goleadores, asistentes, premios y los números de tu equipo.' },
  { seccion: 'inicio', pose: 'celebrar', texto: '¡Eso es todo, jefe! Ya conoces el club. Vamos a por la primera temporada.' },
]

// -1 = presentación del asistente; 0 o más = paso del tutorial; null = ya terminado
const CLAVE = 'lifetime-tutorial'

export function leerTutorial(): number | null {
  try {
    const v = localStorage.getItem(CLAVE)
    const n = v === null ? NaN : Number(v)
    return Number.isInteger(n) && n >= -1 && n < PASOS.length ? n : null
  } catch {
    return null
  }
}

export function guardarTutorial(paso: number | null): void {
  try {
    if (paso === null) localStorage.removeItem(CLAVE)
    else localStorage.setItem(CLAVE, String(paso))
  } catch {
    // sin guardado: el tutorial solo dura esta sesión
  }
}
