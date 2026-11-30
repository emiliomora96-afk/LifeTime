import { useEffect, useState } from 'react'
import type { CSSProperties } from 'react'
import './MainMenu.css'
import MenuButton from './MenuButton'
import { IconBack, IconCheck, IconPlay, IconPlus } from './MenuIcons'
import type { SaveInfo } from '../menuSave'
import iconCarrera from '../assets/menu/icon-carrera.webp'
import iconClub from '../assets/menu/icon-club.webp'
import iconConfig from '../assets/menu/icon-config.webp'
import iconInfo from '../assets/menu/icon-info.webp'

type Mode = 'club' | 'career'
type View = 'home' | 'club' | 'club-confirm' | 'career' | 'career-confirm'
type Panel = null | 'options' | 'about'
type Settings = { sound: boolean; lang: 'es' | 'en' }

interface Props {
  /** Partida de Club guardada (null = no hay) */
  clubSave: SaveInfo | null
  onClubContinue: () => void
  /** Se llama cuando el jugador ya confirmó empezar de cero (o no había partida) */
  onClubNew: () => void
  /** Ponlo en true cuando Mi carrera esté lista */
  careerAvailable?: boolean
  careerSave?: SaveInfo | null
  onCareerContinue?: () => void
  onCareerNew?: () => void
}

const KEY = 'lifetime_options'
const VERSION = '0.9 beta'

const MODES: Record<Mode, { title: string; tagline: string; newLabel: string }> = {
  club: { title: 'Club', tagline: 'Sé presidente y conquista Europa', newLabel: 'Nuevo club' },
  career: { title: 'Carrera', tagline: 'Empieza en la cantera y llega a leyenda', newLabel: 'Nueva carrera' },
}

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return { sound: true, lang: 'es', ...JSON.parse(raw) }
  } catch {
    // sin ajustes guardados
  }
  return { sound: true, lang: 'es' }
}

export default function MainMenu({
  clubSave,
  onClubContinue,
  onClubNew,
  careerAvailable = false,
  careerSave = null,
  onCareerContinue,
  onCareerNew,
}: Props) {
  const [view, setView] = useState<View>('home')
  const [panel, setPanel] = useState<Panel>(null)
  const [settings, setSettings] = useState<Settings>(loadSettings)
  const [soon, setSoon] = useState(false)

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(settings))
    } catch {
      // si no se puede guardar, los ajustes valen solo esta sesión
    }
  }, [settings])

  // Escape: cierra el panel; si no hay panel, vuelve un paso atrás
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (panel) setPanel(null)
      else if (view === 'club-confirm') setView('club')
      else if (view === 'career-confirm') setView('career')
      else if (view !== 'home') setView('home')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [panel, view])

  useEffect(() => {
    if (!soon) return
    const t = setTimeout(() => setSoon(false), 2200)
    return () => clearTimeout(t)
  }, [soon])

  const saves: Record<Mode, SaveInfo | null> = { club: clubSave, career: careerSave }
  const actions: Record<Mode, { onContinue?: () => void; onNew?: () => void }> = {
    club: { onContinue: onClubContinue, onNew: onClubNew },
    career: { onContinue: onCareerContinue, onNew: onCareerNew },
  }

  function openMode(mode: Mode) {
    if (mode === 'career' && !careerAvailable) return setSoon(true)
    setView(mode)
  }

  // Pantalla de un modo: Continuar / Nuevo / Volver
  function renderMode(mode: Mode) {
    const info = MODES[mode]
    const save = saves[mode]
    const act = actions[mode]
    return (
      <>
        <header className="lm-head lm-head--mode">
          <h1 className="lm-mode-title">{info.title}</h1>
          <p className="lm-sub">{info.tagline}</p>
          {save && (
            <p className="lm-save">
              <strong>{save.name}</strong>
              {save.detail && <span>{save.detail}</span>}
            </p>
          )}
        </header>
        <nav className="lm-menu" aria-label={info.title}>
          <MenuButton variant="gold" icon={<IconPlay />} disabled={!save} onClick={act.onContinue} style={{ '--i': 0 } as CSSProperties}>
            Continuar
          </MenuButton>
          <MenuButton
            variant={save ? 'navy' : 'gold'}
            icon={<IconPlus />}
            style={{ '--i': 1 } as CSSProperties}
            onClick={() => (save ? setView(`${mode}-confirm` as View) : act.onNew?.())}
          >
            {info.newLabel}
          </MenuButton>
          <MenuButton icon={<IconBack />} style={{ '--i': 2 } as CSSProperties} onClick={() => setView('home')}>
            Volver
          </MenuButton>
        </nav>
      </>
    )
  }

  // Pantalla de confirmación: solo aparece si hay una partida que se va a borrar
  function renderConfirm(mode: Mode) {
    const save = saves[mode]
    return (
      <>
        <header className="lm-head lm-head--mode">
          <h1 className="lm-mode-title">¿Empezar desde cero?</h1>
          <p className="lm-warn">
            {save ? <>Se borrará <strong>{save.name}</strong> y todo su progreso.</> : 'Se borrará tu partida y todo su progreso.'}{' '}
            Esta acción no se puede deshacer.
          </p>
        </header>
        <nav className="lm-menu" aria-label="Confirmar">
          <MenuButton
            variant="gold"
            icon={<IconCheck />}
            data-haptic="danger"
            style={{ '--i': 0 } as CSSProperties}
            onClick={() => actions[mode].onNew?.()}
          >
            Confirmar
          </MenuButton>
          <MenuButton icon={<IconBack />} style={{ '--i': 1 } as CSSProperties} onClick={() => setView(mode)}>
            Cancelar
          </MenuButton>
        </nav>
      </>
    )
  }

  return (
    <main className="lm">
      <div className="lm-stage" aria-hidden="true" />

      <div className="lm-body" key={view}>
        {view === 'home' && (
          <>
            <header className="lm-head">
              <h1 className="lm-title">Lifetime</h1>
              <p className="lm-sub">Del primer día a la dinastía</p>
            </header>
            <nav className="lm-menu" aria-label="Menú principal">
              <MenuButton icon={<img src={iconCarrera} alt="" draggable={false} />} soft={!careerAvailable} style={{ '--i': 0 } as CSSProperties} onClick={() => openMode('career')}>
                Carrera
              </MenuButton>
              <MenuButton icon={<img src={iconClub} alt="" draggable={false} />} style={{ '--i': 1 } as CSSProperties} onClick={() => openMode('club')}>
                Club
              </MenuButton>
              <MenuButton icon={<img src={iconConfig} alt="" draggable={false} />} style={{ '--i': 2 } as CSSProperties} onClick={() => setPanel('options')}>
                Configuraciones
              </MenuButton>
              <MenuButton icon={<img src={iconInfo} alt="" draggable={false} />} style={{ '--i': 3 } as CSSProperties} onClick={() => setPanel('about')}>
                Acerca de
              </MenuButton>
            </nav>
          </>
        )}
        {view === 'club' && renderMode('club')}
        {view === 'career' && renderMode('career')}
        {view === 'club-confirm' && renderConfirm('club')}
        {view === 'career-confirm' && renderConfirm('career')}
      </div>

      <p className={'lm-toast' + (soon ? ' lm-toast--on' : '')} role="status">
        {soon ? 'Carrera estará disponible muy pronto' : ''}
      </p>

      {panel && (
        <div className="lm-overlay" onClick={() => setPanel(null)}>
          <section className="lm-panel" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            {panel === 'options' && (
              <>
                <h2>Configuraciones</h2>
                <label className="lm-opt">
                  <span>Sonido</span>
                  <input type="checkbox" checked={settings.sound} onChange={(e) => setSettings({ ...settings, sound: e.target.checked })} />
                </label>
                <label className="lm-opt">
                  <span>Idioma</span>
                  <select value={settings.lang} onChange={(e) => setSettings({ ...settings, lang: e.target.value as Settings['lang'] })}>
                    <option value="es">Español</option>
                    <option value="en">English</option>
                  </select>
                </label>
              </>
            )}
            {panel === 'about' && (
              <>
                <h2>Acerca de</h2>
                <p>
                  Lifetime es un simulador de fútbol donde construyes tu historia: dirige un club desde la segunda división hasta lo más alto de Europa, o vive la
                  carrera de un jugador desde la cantera.
                </p>
                <p className="lm-meta">Versión {VERSION}</p>
                <p className="lm-meta">Creado por EMN Interactive</p>
              </>
            )}
            <MenuButton className="lm-close" onClick={() => setPanel(null)}>
              Cerrar
            </MenuButton>
          </section>
        </div>
      )}
    </main>
  )
}
