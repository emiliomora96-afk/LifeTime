import { activeLeagueId } from './activeLeague'
// Ids de los trofeos. 'supercup' es la Supercopa Continental (europea);
// 'liga', 'copa' y 'supercopa' son los de la liga de la partida (mismo id que en domestic.ts).
export type TrophyId = 'champions' | 'europa' | 'conferencia' | 'supercup' | 'liga' | 'copa' | 'supercopa' | 'balon'

// Ancho / alto de cada imagen (todas son más altas que anchas)
export const TROPHY_ASPECT: Record<TrophyId, number> = {
  champions: 0.834,
  europa: 0.941,
  conferencia: 0.797,
  supercup: 0.857,
  liga: 0.398,
  copa: 0.654,
  supercopa: 0.701,
  balon: 0.842, // Lifetime Balón de Oro
}

// Ancho / alto de los trofeos de las demás ligas (ya medidos de sus imágenes)
type OtherAspect = Partial<Record<TrophyId, number>>
const OTHER_LEAGUE_ASPECT: Record<string, OtherAspect> = {
  ing: { liga: 0.367, copa: 0.561, supercopa: 0.467 },
  ita: { liga: 0.77, copa: 0.436, supercopa: 0.461 },
  ale: { liga: 0.672, copa: 0.498, supercopa: 0.461 },
  fra: { liga: 0.678, copa: 0.434, supercopa: 0.453 },
}

export function aspectOf(id: TrophyId): number {
  if ((id === 'liga' || id === 'copa' || id === 'supercopa') && activeLeagueId() !== 'esp') {
    return OTHER_LEAGUE_ASPECT[activeLeagueId()]?.[id] ?? TROPHY_ASPECT[id]
  }
  return TROPHY_ASPECT[id]
}
