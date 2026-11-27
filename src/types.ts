export type CrestShape = 'classic' | 'round' | 'modern'

// Escudo del club: solo datos (la imagen se pinta desde el código)
export interface EscudoData {
  forma: string // id de FORMAS (crestAssets.ts)
  simbolo: string // id de SIMBOLOS (crestAssets.ts)
  colorFondo: string
  colorSimbolo: string
  colorBorde?: string // si falta, el borde se calcula solo (color de fondo oscurecido)
}

export type EstiloUniforme = 'lisa' | 'dos-colores' | 'rayas'

// Uniforme único y fijo del club
export interface UniformeData {
  estilo: EstiloUniforme
  color1: string // lisa: el color · dos colores: el cuerpo · rayas: color de las rayas A
  color2: string // dos colores: mangas y cuello · rayas: rayas B, mangas y cuello (en lisa no se usa)
}

export interface Club {
  league: string
  leagueId?: string // 'esp' | 'ing' | 'ita' | 'ale' | 'fra' (si falta, es España)
  division: number
  name: string
  city: string
  primaryColor: string
  secondaryColor: string
  crestShape: CrestShape
  escudo?: EscudoData // si falta (partidas antiguas) se genera uno fijo a partir del nombre y los colores
  uniforme?: UniformeData
  stadium: string
  budget: number
}
