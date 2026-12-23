import type { Rng } from './rng'
import type { BigKind, RivalRecord } from './grandes'

// Lo que dice el asistente antes y después de un partido grande. Todo sale de datos reales (el historial contra ese
// rival, la tabla, la eliminatoria); cada situación tiene varias frases y se elige una al azar con una semilla fija,
// así que al volver a abrir la pantalla se lee lo mismo.

export interface FraseCtx {
  kind: BigKind
  rival: string
  giant: boolean
  record: RivalRecord | null // historial ANTES de este partido
  leg?: 1 | 2
  first?: { u: number; r: number } // la ida, cuando toca la vuelta
  gap?: number | null // puntos que nos separan del líder (positivo: vamos por detrás; negativo: vamos por delante)
  copa: string
  supercopa: string
}

export interface ResultadoCtx extends FraseCtx {
  u: number
  r: number
  half?: { u: number; r: number }
  pk?: { u: number; r: number }
  et?: boolean
  resultado: 'V' | 'E' | 'D'
  avanza: boolean | null // en eliminatorias: pasó de ronda / ganó el título (null si no se decide hoy)
  goleador?: { name: string; goals: number }
  after: RivalRecord // historial DESPUÉS de este partido
}

function elegir<T>(lista: T[], rng: Rng): T {
  return lista[Math.floor(rng() * lista.length) % lista.length]
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`
const duelo = (c: { giant: boolean; kind: BigKind }) => (c.giant || c.kind === 'liga-gigante' ? 'clásicos' : 'partidos')

/* ---------- Antes del partido ---------- */
function lineaContexto(c: FraseCtx, rng: Rng): string {
  const { rival, copa, supercopa } = c
  switch (c.kind) {
    case 'copa-final':
      return elegir(
        [
          `¡Una final de la ${copa}, jefe! Esto es lo que se recuerda para siempre. Disfrutemos de haber llegado hasta aquí.`,
          `Noventa minutos nos separan de levantar la ${copa}. Ya hicimos algo grande: ahora, a por todo.`,
          `¡Qué orgullo estar en la final! Contra ${rival} todo es posible, y este grupo se merece soñar.`,
        ],
        rng,
      )
    case 'copa-sf': {
      if (c.leg === 2 && c.first) {
        const { u, r } = c.first
        if (u > r)
          return elegir(
            [
              `Venimos de ganar la ida por ${u}-${r}: la ventaja es nuestra, pero hay que cerrarla con la cabeza fría. ¡Tú puedes!`,
              `La ida fue ${u}-${r} a nuestro favor. Un último esfuerzo y estamos en la final de la ${copa}.`,
            ],
            rng,
          )
        if (u < r)
          return elegir(
            [
              `Perdimos la ida por ${u}-${r}, pero esto no está cerrado ni mucho menos: las remontadas se escriben en noches como esta. ¡Ánimo!`,
              `Un ${u}-${r} en la ida nos obliga a arriesgar, y este equipo sabe hacerlo. ¡Creo en la remontada!`,
            ],
            rng,
          )
        return elegir(
          [
            `La ida acabó ${u}-${r}: todo por decidir. Es el mejor escenario para un equipo con carácter como el tuyo.`,
            `Eliminatoria igualada tras el ${u}-${r} de la ida. Quien tenga más corazón, pasa. ¡Y nosotros tenemos de sobra!`,
          ],
          rng,
        )
      }
      return elegir(
        [
          `Semifinal de la ${copa}, y empezamos con la ida. Hay mucho partido por delante: ¡a hacer ruido desde el primer minuto!`,
          `La ida de la semifinal de la ${copa}. No se gana la eliminatoria hoy, pero sí se puede empezar con buen pie.`,
          `¡Estamos en semifinales! Disfrutemos cada minuto de la ida contra ${rival}.`,
        ],
        rng,
      )
    }
    case 'supercopa-sf':
      return elegir(
        [
          `¡A por la ${supercopa}! Semifinal a partido único: si hay empate, vamos directos a los penales. Aquí cada detalle cuenta.`,
          `Semifinal de la ${supercopa} contra ${rival}. Un solo partido y una final esperando. ¡Qué bonito es esto!`,
          `Un partido, una final en juego. Si acabamos empatados, a los penales sin prórroga. ¡Confío en este equipo!`,
        ],
        rng,
      )
    case 'supercopa-final':
      return elegir(
        [
          `¡Final de la ${supercopa}! Un título en juego a partido único (y con penales directos si hay empate). ¡Vamos con todo!`,
          `Solo ${rival} nos separa de la ${supercopa}. Este grupo ha llegado hasta aquí a base de trabajo: ¡a disfrutarlo!`,
        ],
        rng,
      )
    case 'liga-gigante':
      return elegir(
        [
          `Llega ${rival}, uno de los gigantes. Son los partidos que hacen grande a un club, y estamos preparados para ellos.`,
          `¡Hoy toca ${rival}! Un rival así saca lo mejor de nosotros. Disfrutemos del partido.`,
          `Un gigante en nuestro camino. No hay mejor escenario para demostrar de qué estamos hechos.`,
        ],
        rng,
      )
    case 'liga-lider': {
      const gap = c.gap ?? 0
      if (gap > 3)
        return elegir(
          [
            `Estamos a ${plural(gap, 'punto', 'puntos')} del liderato y ${rival} es de los de arriba. Ganar hoy nos acerca muchísimo. ¡A por ellos!`,
            `Un triunfo ante ${rival} nos recorta ${plural(Math.min(3, gap), 'punto', 'puntos')} en la lucha por la cima. ¡La liga se decide en partidos así!`,
          ],
          rng,
        )
      if (gap > 0)
        return elegir(
          [
            `Solo ${plural(gap, 'punto', 'puntos')} nos separan del líder. Ganar hoy puede ponernos primeros. ¡Qué momento!`,
            `Estamos a tiro de la cima: ${plural(gap, 'punto', 'puntos')}. Contra ${rival}, una victoria lo cambia todo.`,
          ],
          rng,
        )
      if (gap === 0)
        return elegir(
          [
            `Estamos empatados a puntos en la cabeza. Hoy, contra ${rival}, podemos tomar la delantera. ¡Es nuestro momento!`,
            `Liderato compartido y ${rival} enfrente. Ganar hoy es dar un golpe sobre la mesa.`,
          ],
          rng,
        )
      return elegir(
        [
          `Somos líderes con ${plural(-gap, 'punto', 'puntos')} de ventaja. Contra ${rival}, una victoria nos deja casi sellado el título. ¡A cuidar lo que hemos construido!`,
          `Mandamos en la tabla y ${rival} viene a quitarnos el sitio. Estoy seguro de que no lo permitiremos.`,
        ],
        rng,
      )
    }
  }
}

function lineaHistorial(c: FraseCtx, rng: Rng): string | null {
  const rec = c.record
  const rival = c.rival
  const nombre = duelo(c)
  if (!rec || rec.w + rec.d + rec.l === 0) {
    return elegir(
      [
        `Es la primera vez que nos medimos a ${rival} en un partido grande: ¡toca escribir nuestra historia!`,
        `Nunca hemos jugado un partido así contra ${rival}. Todo está por hacer, y eso es emocionante.`,
        `Con ${rival} empezamos de cero. ¡Qué mejor momento para dejar huella!`,
      ],
      rng,
    )
  }
  const g = rec.w + rec.d + rec.l
  const { t, n } = rec.racha
  if (t === 'V' && n >= 3)
    return elegir(
      [
        `Llevamos ${n} ${nombre} seguidos ganados contra ${rival}. ¡Esa racha es tuya, jefe!`,
        `¡${n} victorias seguidas ante ${rival}! Saben que somos un hueso duro. Vamos a por la siguiente.`,
        `Con ${n} triunfos consecutivos contra ${rival}, el vestuario va con la moral por las nubes. ¡Sigamos!`,
      ],
      rng,
    )
  if (t === 'V' && n === 2)
    return elegir(
      [
        `Les ganamos las dos últimas veces. Si hoy repetimos, ya empieza a ser costumbre. ¡Qué bien suena!`,
        `Dos victorias seguidas contra ${rival}: vamos por la tercera.`,
      ],
      rng,
    )
  if (t === 'V')
    return elegir(
      [
        `La última vez que nos vimos las caras con ${rival}, ganamos. Ese recuerdo nos acompaña hoy.`,
        `Les ganamos el último duelo: saben que podemos con ellos. ¡Vamos a repetirlo!`,
      ],
      rng,
    )
  if (rec.w === 0)
    return elegir(
      [
        `Nunca hemos vencido a ${rival} (${plural(g, 'duelo', 'duelos')} y ni una victoria). Qué mejor día para romper la maldición.`,
        `Contra ${rival} aún no sabemos lo que es ganar. Hoy puede ser el día en que cambie la historia. ¡Yo creo en ti!`,
        `Todavía no les hemos ganado nunca. Pero todo récord se rompe algún día, y a este grupo le sobran ganas.`,
      ],
      rng,
    )
  if (t === 'D' && n >= 2)
    return elegir(
      [
        `Vienen ${plural(n, 'derrota', 'derrotas')} seguidas contra ${rival}, sí, pero las rachas están para romperse. ¡Hoy toca darle la vuelta!`,
        `${rival} nos ha ganado las últimas ${n} veces. Aprendimos mucho de esos partidos y hoy se nota. ¡Ánimo!`,
      ],
      rng,
    )
  if (t === 'D')
    return elegir(
      [
        `Perdimos el último duelo contra ${rival}, pero con la lección aprendida venimos más fuertes. ¡Vamos a por la revancha!`,
        `La última vez se nos escapó. Hoy tenemos una cuenta pendiente y un equipo con hambre.`,
      ],
      rng,
    )
  if (t === 'E')
    return elegir(
      [
        `Nuestro último duelo con ${rival} acabó en tablas: hoy hay que buscar el golpe que desequilibre.`,
        `Empatamos la última vez. Hoy no nos conformamos: queremos la victoria.`,
      ],
      rng,
    )
  if (rec.l === 0 && g >= 2)
    return `No hemos perdido ningún partido grande contra ${rival} (${plural(g, 'duelo', 'duelos')}). ¡Que siga la racha!`
  if (rec.w > rec.l)
    return `Contra ${rival} llevamos ${rec.w} victorias, ${rec.d} empates y ${rec.l} derrotas: el balance es nuestro. ¡A mantenerlo!`
  return `Contra ${rival} el balance está igualado (${rec.w}-${rec.d}-${rec.l}). Hoy podemos inclinarlo a nuestro favor.`
}

function lineaGoleador(c: FraseCtx, rng: Rng): string | null {
  const rec = c.record
  if (!rec) return null
  const top = Object.values(rec.goleadores).sort((a, b) => b.goals - a.goals)[0]
  if (!top || top.goals < 2) return null
  return elegir(
    [
      `${top.name} ya les ha marcado ${top.goals} goles. ¡A ver si hoy vuelve a aparecer!`,
      `Ojo: ${top.name} se lleva bien con esta portería (${top.goals} goles). Confío en él.`,
    ],
    rng,
  )
}

const ANIMO = [
  'Elige el plan que sientas, jefe: confío en tu ojo. ¡Vamos!',
  'Sea cual sea el plan, estaré contigo en cada minuto. ¡A disfrutarlo!',
  'Pase lo que pase, estoy orgulloso de este club. ¡Dalo todo!',
  'Tú decides cómo salimos; el resto lo pone el equipo. ¡A por ello!',
]

export function frasesPrevia(c: FraseCtx, rng: Rng): string[] {
  const lineas = [lineaContexto(c, rng), lineaHistorial(c, rng), lineaGoleador(c, rng), elegir(ANIMO, rng)]
  return lineas.filter((l): l is string => !!l)
}

export function fraseDescanso(c: { u: number; r: number }, rng: Rng): string {
  const { u, r } = c
  if (u > r)
    return elegir(
      [
        `¡Vamos ganando ${u}-${r} al descanso! Se puede mantener el plan o ajustarlo: tú mandas.`,
        `Buen primer tiempo, jefe: ${u}-${r}. Ahora toca cuidar lo conseguido (o buscar más).`,
      ],
      rng,
    )
  if (u < r)
    return elegir(
      [
        `Vamos ${u}-${r} abajo, pero quedan 45 minutos y este equipo sabe reaccionar. ¡Aún estamos a tiempo!`,
        `Nos toca remontar, pero nada está perdido: un buen ajuste puede girar el partido. ¡Creo en ti!`,
      ],
      rng,
    )
  return elegir(
    [
      `Todo igualado a ${u} al descanso. El segundo tiempo es nuestro si decidimos bien. ¡Ánimo!`,
      `Empate al descanso (${u}-${r}). Es el momento de decidir si arriesgamos o apretamos atrás.`,
    ],
    rng,
  )
}

/* ---------- Después del partido ---------- */
export function comentarioResultado(c: ResultadoCtx, rng: Rng): string {
  const partes: string[] = []
  const diff = c.u - c.r
  const eliminatoria = c.kind === 'copa-sf' || c.kind === 'copa-final' || c.kind === 'supercopa-sf' || c.kind === 'supercopa-final'
  const final = c.kind === 'copa-final' || c.kind === 'supercopa-final'
  const copaNombre = c.kind.startsWith('supercopa') ? c.supercopa : c.copa

  // Línea principal
  if (final && c.avanza === true) {
    partes.push(
      elegir(
        [
          `¡¡CAMPEONES de la ${copaNombre}!! No me salen las palabras, jefe: ¡qué orgullo de equipo!`,
          `¡LO HEMOS LOGRADO! La ${copaNombre} es nuestra. Esto es para toda la afición. ¡Gracias por tanto!`,
          `¡Campeones! Hoy este club entra otra vez en los libros de historia. ¡Disfrutémoslo!`,
        ],
        rng,
      ),
    )
  } else if (final && c.avanza === false) {
    partes.push(
      elegir(
        [
          `Se nos escapó la ${copaNombre} por poco, pero llegar hasta aquí ya es un orgullo. Volveremos más fuertes.`,
          `Duele, claro que duele. Pero este equipo peleó hasta el final y eso nadie nos lo quita. ¡Arriba ese ánimo!`,
        ],
        rng,
      ),
    )
  } else if (c.kind === 'supercopa-sf' && c.avanza === true) {
    partes.push(
      elegir(
        [
          `¡A la final de la ${c.supercopa}! Hoy supimos competir en el momento justo. ¡Qué alegría!`,
          `¡Pasamos a la final! Un gran partido de todo el grupo. Ahora, a por el título.`,
        ],
        rng,
      ),
    )
  } else if (c.kind === 'supercopa-sf' && c.avanza === false) {
    partes.push(
      elegir(
        [
          `Se acabó la ${c.supercopa} para nosotros, pero la temporada sigue y este equipo tiene mucho que decir. ¡Cabeza alta!`,
          `Hoy no pudo ser. Los partidos a una sola bala son así; lo importante es cómo nos levantamos.`,
        ],
        rng,
      ),
    )
  } else if (c.kind === 'copa-sf' && c.leg === 1) {
    if (diff > 0)
      partes.push(
        elegir(
          [
            `¡Gran ida! Ganamos ${c.u}-${c.r} y llegamos a casa con ventaja. Ojo, que la vuelta hay que jugarla igual de bien.`,
            `Buen paso en la ida: ${c.u}-${c.r}. La eliminatoria está de nuestro lado. ¡Sigamos así!`,
          ],
          rng,
        ),
      )
    else if (diff < 0)
      partes.push(
        elegir(
          [
            `Perdimos la ida ${c.u}-${c.r}, pero queda otro partido entero. Esta eliminatoria no está sentenciada, ¡ni de lejos!`,
            `Un ${c.u}-${c.r} que se puede remontar en la vuelta. Confío en este grupo: ¡nos lo creemos!`,
          ],
          rng,
        ),
      )
    else
      partes.push(
        elegir(
          [
            `Empate ${c.u}-${c.r} en la ida: todo se decide en la vuelta. Y con la cabeza y el corazón que tiene este equipo, ¡vamos bien!`,
            `Igualados tras la ida. Es un resultado que nos mantiene vivos y con mucho por jugar.`,
          ],
          rng,
        ),
      )
  } else if (c.kind === 'copa-sf' && c.avanza === true) {
    partes.push(
      elegir(
        [
          `¡A la final de la ${c.copa}! Qué eliminatoria hemos hecho. ¡Estoy emocionado!`,
          `¡Pasamos! La afición va a volver loca esta noche. A por la final, jefe.`,
        ],
        rng,
      ),
    )
  } else if (c.kind === 'copa-sf' && c.avanza === false) {
    partes.push(
      elegir(
        [
          `Nos quedamos a las puertas de la final de la ${c.copa}. Duele, pero llegar a semifinales ya es mérito de todos. ¡Arriba!`,
          `No pudo ser. Esta eliminatoria nos deja la cabeza alta y muchas ganas de volver más fuertes.`,
        ],
        rng,
      ),
    )
  } else if (c.resultado === 'V') {
    if (diff >= 3)
      partes.push(
        elegir(
          [
            `¡Goleada, jefe! ${c.u}-${c.r} contra ${c.rival}. Qué manera de jugar: ¡estoy disfrutando como un niño!`,
            `¡Qué exhibición! ${c.u}-${c.r} y la afición en pie. Esto es fútbol de verdad.`,
          ],
          rng,
        ),
      )
    else
      partes.push(
        elegir(
          [
            `¡Victoria ${c.u}-${c.r} ante ${c.rival}! Tres puntos de oro y un vestuario feliz. ¡Gran trabajo!`,
            `¡Ganamos! Un ${c.u}-${c.r} que sabe a gloria. Esto es lo que nos hace soñar.`,
            `Triunfo importante, ${c.u}-${c.r}. Este equipo tiene carácter y hoy se vio. ¡Enhorabuena!`,
          ],
          rng,
        ),
      )
  } else if (c.resultado === 'E') {
    partes.push(
      elegir(
        [
          `Empate ${c.u}-${c.r} con ${c.rival}. Sumamos y seguimos de pie: hay que mirar lo bueno y seguir peleando.`,
          `Reparto de puntos (${c.u}-${c.r}). No es lo que soñábamos, pero este grupo no se rinde nunca.`,
        ],
        rng,
      ),
    )
  } else {
    if (diff <= -3)
      partes.push(
        elegir(
          [
            `Un ${c.u}-${c.r} que no merecíamos, jefe. Hoy no salió nada, pero un mal día lo tiene cualquiera. ¡A levantar la cabeza!`,
            `Golpe duro, ${c.u}-${c.r}. Aprendamos y volvamos más fuertes: este equipo tiene mucho fútbol.`,
          ],
          rng,
        ),
      )
    else
      partes.push(
        elegir(
          [
            `Perdimos ${c.u}-${c.r} contra ${c.rival}, por detalles. Aun así, vi un equipo con corazón. ¡Ánimo, la liga es larga!`,
            `Hoy no hubo premio, ${c.u}-${c.r}. Pero lo importante es cómo nos levantamos, y confío plenamente en este grupo.`,
          ],
          rng,
        ),
      )
  }

  // Penales
  if (c.pk) {
    const gana = c.pk.u > c.pk.r
    partes.push(
      gana
        ? elegir(
            [
              `¡Y qué penales! Ganamos la tanda ${c.pk.u}-${c.pk.r}: tuvimos sangre fría.`,
              `¡Los penales fueron nuestros (${c.pk.u}-${c.pk.r})! Qué nervios, qué alegría.`,
            ],
            rng,
          )
        : elegir(
            [
              `Los penales (${c.pk.u}-${c.pk.r}) no nos sonrieron esta vez. La lotería es cruel, pero el equipo estuvo enorme.`,
              `Tanda de penales perdida (${c.pk.u}-${c.pk.r}). Nada que reprocharle a nadie: hay días así.`,
            ],
            rng,
          ),
    )
  } else if (c.et) {
    partes.push(c.avanza ? '¡Y en la prórroga supimos sufrir y resolver!' : 'Llegamos hasta la prórroga y se nos escapó por muy poco.')
  }

  // Remontada
  if (c.half && c.half.u < c.half.r && c.u > c.r)
    partes.push('Y encima remontando desde el descanso: ¡eso es carácter!')

  // Goleador del partido
  if (c.goleador && c.goleador.goals >= 2) partes.push(`${c.goleador.name} firmó ${c.goleador.goals} goles: ¡noche inolvidable para él!`)
  else if (c.goleador && c.u > 0 && c.resultado !== 'D') partes.push(`Mención para ${c.goleador.name}, que marcó.`)

  // Historial
  const prev = c.record
  const after = c.after
  const g = prev ? prev.w + prev.d + prev.l : 0
  if (c.resultado === 'V' && prev && prev.w === 0 && g >= 1)
    partes.push(`¡Por fin! Nunca antes habíamos vencido a ${c.rival}, y hoy lo hemos conseguido.`)
  else if (c.resultado === 'V' && after.racha.t === 'V' && after.racha.n >= 3)
    partes.push(`Ya son ${after.racha.n} ${duelo(c)} seguidos ganados contra ${c.rival}.`)
  else if (c.resultado === 'V' && prev && prev.racha.t === 'D' && prev.racha.n >= 2)
    partes.push(`Y se acabó la mala racha contra ${c.rival}: ¡a partir de hoy, otra historia!`)
  else if (c.resultado === 'D' && prev && prev.racha.t === 'V' && prev.racha.n >= 3)
    partes.push(`Se terminó la racha de ${prev.racha.n} victorias, pero qué racha fue: no se pierde el orgullo por un día.`)
  else if (c.resultado === 'D' && after.racha.t === 'D' && after.racha.n >= 2)
    partes.push(`Llevamos ${after.racha.n} derrotas seguidas contra ${c.rival}, pero el próximo duelo puede ser el de la revancha.`)

  if (!eliminatoria && c.kind === 'liga-lider' && c.resultado === 'V' && (c.gap ?? 0) > 0)
    partes.push(elegir(['Esos tres puntos pesan muchísimo en la lucha por la cima.', 'La cima está un poco más cerca: ¡a seguir!'], rng))

  return partes.join(' ')
}
