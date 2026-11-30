import { SAVE_KEY } from './data'
import { GAME_KEY } from './game'

export interface SaveInfo {
  name: string // nombre del club guardado
  detail: string // por ejemplo "Temporada 7"
}

// Lee la partida de Club guardada (sin cargarla). null = no hay partida.
export function readClubSave(): SaveInfo | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY)
    if (!raw) return null
    const club = JSON.parse(raw) as { name?: string }
    if (!club.name) return null
    let detail = ''
    const game = localStorage.getItem(GAME_KEY)
    if (game) {
      const season = (JSON.parse(game) as { season?: number }).season
      if (typeof season === 'number') detail = `Temporada ${season}`
    }
    return { name: club.name, detail }
  } catch {
    return null
  }
}

// Borra la partida de Club (lo mismo que hace "Nueva partida" dentro del juego).
export function clearClubSave(): void {
  try {
    localStorage.removeItem(SAVE_KEY)
    localStorage.removeItem(GAME_KEY)
  } catch {
    // nada
  }
}
