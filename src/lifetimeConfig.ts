/* ==========================================================================
   LIFETIME · configuración de balance
   Todo lo que afecta al Val, la cantera, el desarrollo, el declive y el mercado vive aquí.
   Para ajustar el juego se toca SOLO este archivo (no hace falta entrar en la lógica).
   No importa nada del resto del proyecto: así cualquier módulo puede leerlo sin ciclos.
   ========================================================================== */

/* ---------- 0. Duración de la partida ---------- */
export const SEASON_OPTIONS = [30, 50, 100] as const
export type SeasonOption = (typeof SEASON_OPTIONS)[number]

/* ---------- 1. Distribución general de Val ---------- */
export const VAL_LIMITS = {
  maxRating: 99, // Val máximo posible
  topStarRating: 95, // desde este Val un jugador cuenta como "superestrella" (ya no hay tope por club)
  topStarPremium: 1.3, // las superestrellas cuestan un 30 % más (precio de mercado). 1 = sin sobrecosto
}

// Rangos objetivo (los usa la validación para avisar si algo se sale)
export const VAL_TARGETS = {
  div1StartersMean: [80, 85] as [number, number], // media de Val de los titulares de 1.ª
  div2StartersMean: [70, 78] as [number, number], // 2.ª y siguientes: bajan progresivamente
  // "poco comunes / muy raros", como porcentaje de los jugadores de plantilla de 1.ª división
  share85: [0.04, 0.25] as [number, number], // 85+ poco comunes
  share90: [0, 0.04] as [number, number], // 90+ muy raros
  share95: [0, 0.05] as [number, number], // 95+ rarísimos (hasta 5 % de 1.ª)
}

/* ---------- 1b. Punto de partida de los clubes ---------- */
export const START = {
  // Cuántos clubes por liga arrancan como ÉLITE (los N mejores de 1.ª). Solo define el punto de partida.
  eliteClubsPerLeague: 4,
  // Puntos de Val extra con los que arrancan los gigantes, para que compitan en la Lifetime Champions League.
  // eliteBoost vale para cualquier club élite; los de la lista usan su propio valor (Real Madrilia es el mejor).
  eliteBoost: 0.5,
  starBoost: { 'Real Madrilia': 2.5, 'FC Barcelonía': 1.5 } as Record<string, number>,
  // Tamaño del "grupo de los mejores" que se usa para medir si un club pequeño llegó a gigante
  topGroupSize: 6,

  // Val medio de los titulares de cada división al empezar, y cuánto se separan los clubes entre sí
  // (1 = las diferencias del diseño original de clubs.ts; menos = clubes más parecidos).
  div1: { mean: 81.5, spread: 0.6 },
  div2: { mean: 73.5, spread: 0.6 },
  clubNoise: 0.8, // variación aleatoria del nivel de cada club al empezar
  starterSpread: 2.6, // dispersión del Val entre los titulares de un mismo club (antes 3)

  // Nivel con el que arranca el club del jugador (2.ª división, media-alta)
  userStartLevel: [72, 75] as [number, number],

  // Presupuesto, prestigio y cantera/estadio iniciales según el tipo de club.
  // elite = categoría de partida (gigantes). El resto son clubes normales: dinero moderado o bajo.
  profiles: {
    elite: { budget: 1_000_000_000, prestige: 70, academy: 3, stadium: 3 },
    grande: { budget: 30_000_000, prestige: 45, academy: 2, stadium: 2 },
    aspirante: { budget: 13_500_000, prestige: 30, academy: 2, stadium: 1 },
    media: { budget: 9_000_000, prestige: 20, academy: 1, stadium: 1 },
    modesto: { budget: 6_000_000, prestige: 12, academy: 1, stadium: 1 },
    ascendido: { budget: 4_500_000, prestige: 10, academy: 1, stadium: 1 },
  },
}

/* ---------- 2. Cantera según inversión ---------- */
// El índice es el nivel de inversión que ya usa el juego (0 Mínimo, 1 Básico, 2 Alto, 3 Máximo).
// Las tres inversiones del diseño son basica / alta / maxima. 'minima' es el nivel 0 que ya existía en la interfaz:
// no es una categoría nueva de diseño, solo evita romper el selector. La IA no la usa (salvo que el usuario la elija).
export interface AcademyTier {
  id: 'minima' | 'basica' | 'alta' | 'maxima'
  label: string
  mean: number // media del potencial sorteado
  sd: number // desviación típica
  min: number // rango permitido (mínimo)
  max: number // rango permitido (máximo)
  intake: [number, number] // canteranos nuevos por año (mínimo, máximo)
  cost: number // costo anual real que se descuenta del presupuesto
  gemCap: number // tope del potencial de una "joya inesperada"
}

export const ACADEMY_TIERS: AcademyTier[] = [
  { id: 'minima', label: 'Mínima', mean: 66, sd: 5, min: 50, max: 82, intake: [0, 1], cost: 300_000, gemCap: 90 },
  { id: 'basica', label: 'Básica', mean: 73, sd: 5, min: 55, max: 88, intake: [1, 2], cost: 750_000, gemCap: 95 },
  { id: 'alta', label: 'Alta', mean: 81, sd: 5, min: 60, max: 93, intake: [2, 3], cost: 2_500_000, gemCap: 95 },
  { id: 'maxima', label: 'Máxima', mean: 89, sd: 5, min: 70, max: 98, intake: [3, 4], cost: 6_000_000, gemCap: 98 },
]
export const ACADEMY_COSTS = ACADEMY_TIERS.map((t) => t.cost)

// Eventos raros por canterano (en cualquier nivel). Se sortean con una sola tirada: fracaso, joya o nada.
export const CANTERANO_EVENTS = {
  failChance: 0.065, // fracaso: 5-8 %
  failDrop: [10, 15] as [number, number], // puntos que baja el potencial
  gemChance: 0.03, // joya inesperada: 2-4 %
  gemBoost: [5, 8] as [number, number], // puntos que sube el potencial (con tope gemCap del nivel)
}

// La cantera de TU club mejora con su categoría (F a S). En F queda como siempre; cada escalón por encima
// sube el potencial medio de los canteranos y la probabilidad de que salga una joya.
export const ACADEMY_CLUB_TIER = {
  meanPerTier: 0.8, // puntos de potencial medio por escalón (en S: +4,8)
  rangePerTier: 0.8, // sube igual el tope del rango del nivel de cantera
  gemChancePerTier: 0.01, // +1 % de probabilidad de joya por escalón (en S: 3 % -> 9 %)
  gemCapPerTier: 0.3, // el tope de una joya sube 0,3 por escalón (en S: +2)
  absoluteMax: 99,
}

// Cuántos juveniles caben según el nivel de inversión (si hay plazas libres, llegan los del año)
export const ACADEMY_CAPACITY = [4, 7, 10, 14]
export const ACADEMY_MAX_AGE = 19 // a esta edad es su último año en la cantera
export const ACADEMY_ENTRY_AGE: [number, number] = [16, 18]

/* ---------- 3. Val inicial y desarrollo ---------- */
export const DEVELOPMENT = {
  entryGap: [10, 20] as [number, number], // el canterano llega entre 10 y 20 puntos por debajo de su potencial
  peakFactor: [0.85, 1.0] as [number, number], // fracción del potencial que acaba alcanzando (con azar)
  // Edad del pico (22 a 26) con pesos: lo más habitual es 24
  peakAgeWeights: { 22: 1, 23: 2, 24: 3, 25: 2, 26: 1 } as Record<number, number>,
  growthRate: [3, 5] as [number, number], // puntos por año mientras crece (con azar)
  growthEndAge: 24, // hasta los 22-24 (según su pico) crece a ritmo completo
  lateGrowth: 0.4, // entre esa edad y su pico crece más despacio
}

/* ---------- 4. Declive por edad (por posición) ---------- */
// [primera edad en que puede bajar, edad desde la que baja siempre]. Entre las dos, baja a veces.
export const DECLINE = {
  start: {
    DEL: [33, 34], // delanteros y extremos
    MED: [34, 34],
    DEF: [34, 35],
    POR: [37, 38],
  } as Record<'POR' | 'DEF' | 'MED' | 'DEL', [number, number]>,
  firstDrop: 1, // caída a la edad de inicio
  dropPerYear: 0.3, // cuánto crece la caída cada año de edad
  maxDrop: 3, // de -1 a -3 por año
  earlyChance: 0.12, // algunos bajan antes: probabilidad anual de caer 1 punto en los 2 años previos
  halfChance: 0.5, // entre la primera edad y la de caída segura
}

/* ---------- 5. Mercado y dinero ---------- */
export const MARKET = {
  // Valor de mercado = scale * (valor efectivo - ref) ^ exponent * factor de edad
  // valor efectivo = Val actual + peso(edad) * (potencial - Val actual)
  scale: 182,
  ref: 50,
  exponent: 3.2,
  minValue: 450_000,
  // cuánto pesa el potencial según la edad (a partir de 26 solo cuenta el Val actual)
  potentialWeight: { 16: 0.7, 17: 0.7, 18: 0.65, 19: 0.6, 20: 0.55, 21: 0.5, 22: 0.4, 23: 0.3, 24: 0.2, 25: 0.1 } as Record<number, number>,
  // el valor cae desde (edad de inicio del declive - ageGrace); cada año restante resta ageSlope
  ageGrace: 3,
  ageSlope: 0.14,
  ageFloor: 0.15,
  // Élite: un jugador con valor efectivo (Val + potencial) de 90+ vale SIEMPRE 100 M o más.
  // Entre rampFrom y from el precio sube de forma progresiva (para que no haya un salto brusco).
  // Por encima de 'from' crece perPoint por cada punto extra, y los jóvenes (más potencial por delante) valen más.
  elite: {
    rampFrom: 85,
    from: 90,
    floor: 100_000_000,
    veteranSlope: 0.2, // pasada la edad de declive de su posición, el suelo baja un 20 % por año...
    veteranFloor: 0.4, // ...hasta un 40 % (un Val 90 de 36 años ya no vale 100 M)
    perPoint: 0.1, // +10 % del suelo por cada punto de valor efectivo por encima de 90
    youthMult: { 16: 1.6, 17: 1.55, 18: 1.5, 19: 1.45, 20: 1.35, 21: 1.28, 22: 1.2, 23: 1.12, 24: 1.06 } as Record<number, number>,
  },
  giantPrestige: 55, // un club con este prestigio o más pide más por sus jugadores (ya no depende de la etiqueta de élite)
  giantPremium: 1.3,
  quickSale: 0.85,
}

export const SALARY = {
  // sueldo anual = scale * (Val - base) ^ exponent. Curva empinada: las estrellas cuestan de retener.
  scale: 0.6,
  base: 45,
  exponent: 4,
  floor: 45_000,
  youth: { under20: 0.5, under23: 0.8 },
}

// Fichajes y juveniles de relleno de la IA: se calibran a la media actual de la liga (evita la inflación de Val)
export const SIGNING = {
  peakOffset: 1, // el pico de un fichaje nuevo = media de la liga + esto
  fillBelowClub: 3, // un relleno nace como mucho a (Val del once del club - esto)
  fillFloor: 58,
  yearlyBelowClub: 2,
}

// Cómo elige la IA su nivel de cantera según presupuesto (de arriba abajo; se toma el primero que cumpla)
export const AI_ACADEMY = {
  rules: [
    { level: 3, minBudget: 40_000_000, minPrestige: 45 },
    { level: 2, minBudget: 14_000_000, minPrestige: 20 },
    { level: 1, minBudget: -Infinity, minPrestige: 0 },
  ],
  keepFactor: 0.65, // si ya está en un nivel, lo conserva mientras tenga este % del mínimo (evita idas y vueltas)
}

// Mercado de la IA
export const AI_MARKET = {
  prospectWeight: 0.35, // cuánto vale para un club rico un joven con potencial por encima de su peor titular
  prospectMaxAge: 21,
  insolvency: -3_000_000, // por debajo de esto el club vende incluso titulares (el sueldo y el presupuesto frenan a las estrellas)
  surplusFrom: 50_000_000,
  surplusRate: 0.25,
  keepBenchValue: 0.4, // al recortar la plantilla pesa el potencial de los jóvenes
  wageShare: 0.8, // un club no ficha si su masa salarial pasaría de este % de sus ingresos (los sueldos frenan a las estrellas)
  forcedSaleShare: 0.4, // de lo que vale, un club solo cobra esta parte cuando vende a la fuerza (sueldos o deudas): evita que el dinero se dispare
  wageTolerance: 1.15, // si la masa salarial supera el límite en este factor, el club vende a su jugador mejor pagado
  stressSell: 0.8, // probabilidad de aceptar una oferta por un jugador cuando el club ya paga más sueldos de los que aguanta
  eliteSpendShare: 0.9, // parte del dinero libre que un club puede gastar en una superestrella de élite (precio de 100 M o más)
  reserve: 1_800_000, // dinero que un club nunca gasta en fichajes...
  reservePerPrestige: 400_000, // ...más esto por cada punto de prestigio: los clubes grandes guardan un colchón para sostener su cantera y sus sueldos
}

// El prestigio de un club grande se va apagando si deja de estar arriba (así un gigante mal gestionado decae).
// Cada temporada que termina por debajo de afterPosition pierde round((prestigio - from) / divisor) puntos.
export const PRESTIGE_FADE = { from: 40, afterPosition: 7, divisor: 25 }

/* ---------- 5b. Categoría del club (F a S) por puntos ---------- */
// Cada club tiene puntos de categoría. Cada 20 puntos sube un escalón: F (0-19), E (20-39), D, C, B, A y S (120+).
// Los puntos se ganan con títulos al cerrar la temporada. El prestigio numérico de siempre (0-100) sigue mandando
// en patrocinios y dinero: esto es solo la "categoría" que miran los jugadores al decidir si quieren venir.
export const PRESTIGE_TIERS = {
  labels: ['F', 'E', 'D', 'C', 'B', 'A', 'S'],
  pointsPerTier: 20,
  // Puntos con los que arranca un club = su prestigio (0-100) x esto. Los gigantes (70) empiezan en A, los modestos en F.
  startFactor: 1.5,
  // Puntos que se pierden cada temporada. 0 = los puntos solo suben
  decayPerSeason: 0,
  // Puntos por título (el campeón de cada liga cuenta solo en 1.ª división) y por clasificar a la Champions
  titles: { liga: 7, copa: 7, supercopa: 7, champions: 15 },
  // Puntos por ganarse el puesto en la Champions de la temporada siguiente (por la posición en liga)
  qualify: { champions: 5 },
}

/* ---------- 5c. Categoría que exige cada jugador ---------- */
// [Val mínimo, escalón que exige]: 0 = F ... 6 = S. Un jugador de Val 92+ solo viene a un club de categoría S.
export const PLAYER_MIN_TIER: [number, number][] = [
  [0, 0],
  [72, 1],
  [76, 2],
  [80, 3],
  [84, 4],
  [88, 5],
  [92, 6],
]
export const PLAYER_TIER_RULES = {
  veteranAge: 31, // los veteranos se conforman con un escalón menos
  // cada jugador tiene su carácter (fijo por jugador): la mayoría exige lo normal, algunos piden uno más y otros uno menos
  mood: { easier: 0.15, harder: 0.15 },
}

/* ---------- 5d. Negociación de fichajes ---------- */
export const NEGOTIATION = {
  maxRounds: 3, // ofertas que acepta antes de irse (en la última ya pide su mínimo)
  greed: [0.97, 1.2] as [number, number], // lo que exige el jugador sobre el precio que pone su club
  floor: 0.85, // su mínimo, como fracción de su exigencia: por debajo no firma ni en la última ronda
  insult: 0.8, // una oferta por debajo de este % de su mínimo le ofende y rompe la negociación
  tierDiscount: 0.04, // rebaja por cada escalón que tu club supera al que él exige...
  tierDiscountMax: 0.12, // ...hasta este máximo
  rivalChance: 0.35, // probabilidad de que otro club esté detrás del jugador (sube lo que exige)
  rivalPremium: [0.06, 0.16] as [number, number],
}

/* ---------- Ofertas de clubes grandes por tus promesas y estrellas ---------- */
export const BIG_BIDS = {
  minPrestige: 45, // un club con este prestigio o más cuenta como "grande" y puede venir a por tus jugadores
  maxPerWindow: 2, // ofertas de clubes grandes como máximo en cada ventana de mercado
  homeWeight: 3, // los clubes de tu liga pesan este número de veces más que los de otras ligas
  // quién les interesa: promesas (joven con potencial alto) o estrellas (Val alto)
  prospectMaxAge: 23,
  prospectPotential: 84, // centro de su rango de potencial visible
  starRating: 84,
  chance: 0.5, // probabilidad de que un objetivo reciba oferta
  chanceTop: 0.75, // ...si es una joya (potencial 92+ o Val 90+)
  topPotential: 92,
  topRating: 90,
  // la oferta es el valor de mercado por este factor (los jóvenes, más)
  premium: [1.08, 1.35] as [number, number],
  youthExtra: 0.08, // +8 % si tiene 21 años o menos
  // Retenerlo ofreciéndole más (prima de contrato). Nivel 0 = estándar, nivel 1 = fuerte
  retainCost: [0.1, 0.22] as [number, number], // parte de la oferta que cuesta la prima
  retainChance: [0.5, 0.8] as [number, number], // probabilidad base de que se quede
  tierEdge: 0.07, // por cada escalón de categoría que tu club supera (o le falta) al comprador
  retainMin: 0.1,
  retainMax: 0.95,
  // Si rechazas sin ofrecerle nada, puede forzar su salida (se va gratis al terminar la temporada)
  walkBase: 0.15,
  walkPerTier: 0.08, // por cada escalón que el comprador supera al tuyo
  walkMin: 0.05,
  walkMax: 0.6,
}

/* ---------- Clubes grandes a por tus jugadores cuando se acaba el contrato o quieren irse ---------- */
// Aparecen dentro del propio aviso de la parada: ofrecen dinero de verdad y, si no los igualas, el jugador se va con ellos.
export const CONTRACT_BIDS = {
  maxBids: 3, // clubes que pujan por un mismo jugador como máximo
  // probabilidad de que algún club grande vaya a por él: promesas y estrellas, buenos jugadores y el resto
  chanceTarget: 0.85,
  chanceGood: 0.7,
  chanceOther: 0.35,
  goodRating: 76, // desde este Val cuenta como "buen jugador"
  // Contrato terminado (queda libre): prima de fichaje como múltiplo de la prima normal de renovación, y sueldo anual ofrecido
  bonusFactor: [1.2, 2.2] as [number, number],
  salaryFactor: [1.1, 1.5] as [number, number],
  // Quiere irse (traspaso): lo que paga el club, como múltiplo del valor de mercado
  feeFactor: [1.0, 1.35] as [number, number],
  // Probabilidad de que se quede con tu prima (contrato terminado): depende de cuánto ofreces frente a la mejor puja
  stay: {
    base: 0.45,
    perRatio: 1.2, // por cada 1,0 de diferencia entre tu prima y la mejor puja (en proporción)
    ratioFloor: 0.7, // con una prima del 70 % de la mejor puja, la probabilidad es la base
    ratioCap: 1.4, // ofrecer más del 140 % de la mejor puja ya no suma
    tierEdge: 0.04, // por cada escalón que tu club supera (o le falta) al mejor postor
    min: 0.05,
    max: 0.97,
  },
  matchExtra: 1.25, // "superar la oferta" = la mejor puja por este factor
  // Convencer a quien quiere irse (se paga con prima de contrato). Nivel 0 = estándar, nivel 1 = fuerte
  convinceCost: [2, 3.5] as [number, number], // múltiplo de la prima normal de renovación
  convinceChance: [0.5, 0.8] as [number, number],
  convinceTierEdge: 0.04,
  convinceMin: 0.1,
  convinceMax: 0.92,
}

/* ---------- 6. Validación (simulación sin interfaz) ---------- */
export const SIM = {
  checkpoints: [1, 20, 50, 100],
  seed: 20260101,
  // una cohorte de canteranos cuenta como "terminada" si tiene 26 años o más, o ya salió del juego
  matureAge: 26,
  // un club no élite "llegó a gigante" de forma sostenida si estuvo al menos estas temporadas en el grupo de los mejores
  sustainedSeasons: 5,
}
