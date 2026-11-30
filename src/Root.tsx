import { useState } from 'react'
import App from './App'
import MainMenu from './components/MainMenu'
import Splash from './components/Splash'
import { clearClubSave, readClubSave } from './menuSave'

// Entrada de la app: logos de inicio → menú principal → modo Club (el juego actual).
export default function Root() {
  const [view, setView] = useState<'splash' | 'menu' | 'club'>('splash')

  if (view === 'splash') return <Splash onDone={() => setView('menu')} />

  if (view === 'club') return <App onExitToMenu={() => setView('menu')} />

  return (
    <MainMenu
      clubSave={readClubSave()}
      onClubContinue={() => setView('club')}
      onClubNew={() => {
        clearClubSave()
        setView('club') // sin partida, App abre "Crea tu club"
      }}
      // Cuando exista Mi carrera: careerAvailable, careerSave, onCareerContinue y onCareerNew
    />
  )
}
