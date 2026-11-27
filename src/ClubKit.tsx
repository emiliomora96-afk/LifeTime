import { createContext, useContext, useMemo } from 'react'
import type { ReactNode } from 'react'
import type { Club } from './types'
import type { GameState } from './game'
import { getUserSquad } from './engine'
import { escudoDeClub, uniformeDeClub } from './clubIdentity'
import type { PortraitKit } from './portraits'

/* Camiseta de los jugadores del club.
   Todo jugador que pertenece al club del usuario (primer equipo o cantera) se ve con el uniforme que el
   usuario eligió al crear el club. Los demás (mercado de otros clubes, rivales) conservan la camiseta blanca. */

interface KitState {
  kit: PortraitKit | null
  ids: ReadonlySet<string>
}

const VACIO: KitState = { kit: null, ids: new Set() }
const KitContext = createContext<KitState>(VACIO)

export function ClubKitProvider({ club, game, children }: { club: Club; game: GameState; children: ReactNode }) {
  const { estilo, color1, color2 } = uniformeDeClub(club)
  const escudo = escudoDeClub(club)
  const { forma, simbolo, colorFondo, colorSimbolo, colorBorde } = escudo

  // Uniforme + escudo del club: la chaqueta lleva la L de Lifetime a la izquierda y el escudo a la derecha
  const kit = useMemo<PortraitKit>(
    () => ({ estilo, color1, color2, escudo: { forma, simbolo, colorFondo, colorSimbolo, colorBorde } }),
    [estilo, color1, color2, forma, simbolo, colorFondo, colorSimbolo, colorBorde],
  )
  const ids = useMemo(() => {
    const set = new Set<string>()
    for (const p of getUserSquad(game.league)) set.add(p.id)
    for (const p of game.academy) set.add(p.id)
    return set
  }, [game.league, game.academy])
  const value = useMemo(() => ({ kit, ids }), [kit, ids])

  return <KitContext.Provider value={value}>{children}</KitContext.Provider>
}

// Uniforme con el que se ve a este jugador: el del club si le pertenece, o undefined (camiseta blanca)
// eslint-disable-next-line react-refresh/only-export-components
export function useKitDe(playerId: string): PortraitKit | undefined {
  const { kit, ids } = useContext(KitContext)
  return kit && ids.has(playerId) ? kit : undefined
}
