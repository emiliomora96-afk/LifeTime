import type { Pose } from './asistentes'
import type { SectionId } from './sections'

export const PASOS: { seccion: SectionId; pose: Pose; texto: string; consejo: string }[] = [
  { seccion: 'inicio', pose: 'explicar', texto: 'Este es Inicio, tu resumen: la parada actual, la clasificación, el objetivo de la directiva y tu bandeja de entrada.', consejo: 'Pasa por aquí antes de cada parada para saber qué te espera.' },
  { seccion: 'parada', pose: 'senalar', texto: 'Aquí respondes las novedades. Cuando termines, el botón de abajo simula o continúa la temporada.', consejo: 'Lee cada opción y revisa lo que cuesta antes de pulsar Continuar.' },
  { seccion: 'equipo', pose: 'explicar', texto: 'Tu plantilla y tu alineación. Toca a un jugador para ver su ficha o cambiarlo, o usa el once automático.', consejo: 'Antes de simular, pon a tus mejores y dale minutos a los jóvenes con potencial.' },
  { seccion: 'mercado', pose: 'contrato', texto: 'Con «Negociar» fichas jugadores, y con «Venta directa» vendes los tuyos. También respondes las ofertas que lleguen.', consejo: 'El mercado solo abre en Verano e Invierno. No gastes todo en un solo fichaje.' },
  { seccion: 'cantera', pose: 'senalar', texto: 'Tus juveniles. Puedes subirlos al primer equipo, venderlos, liberar su plaza o buscar talento.', consejo: 'Sube a los que tengan alto potencial: son tus estrellas baratas del futuro.' },
  { seccion: 'tabla', pose: 'explicar', texto: 'La clasificación de tu liga, con las zonas de ascenso, descenso y Europa.', consejo: 'Tu primera meta es pelear por subir a primera.' },
  { seccion: 'calendario', pose: 'senalar', texto: 'Aquí están los partidos y sus resultados.', consejo: 'Revisa las rachas para saber si toca cambiar el once.' },
  { seccion: 'finanzas', pose: 'contrato', texto: 'Tu presupuesto, ingresos, gastos e inversiones.', consejo: 'Mira el balance proyectado antes de invertir.' },
  { seccion: 'directiva', pose: 'explicar', texto: 'Los dirigentes del club, su confianza y los objetivos de la temporada.', consejo: 'Ten presente el objetivo al decidir tus fichajes.' },
  { seccion: 'estadisticas', pose: 'senalar', texto: 'Goleadores, asistentes, premios y los números de tu equipo.', consejo: 'Úsalas para ver quién rinde y quién debe salir.' },
  { seccion: 'legado', pose: 'celebrar', texto: 'El palmarés e historia del club. Aquí también compartes y guardas tu partida.', consejo: 'Guarda una copia de tu partida de vez en cuando.' },
  { seccion: 'inicio', pose: 'celebrar', texto: '¡Eso es todo, jefe! Ya conoces el club.', consejo: 'Empieza por «Ir a la parada». ¡A por la primera temporada!' },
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
