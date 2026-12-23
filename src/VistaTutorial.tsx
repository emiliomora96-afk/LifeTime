import { useEffect, useState } from 'react'
import Button from './Button'
import { ASISTENTES, imagenAsistente } from './asistentes'
import type { LeagueId } from './leagues'
import { SECTIONS, SUB_LABEL, menuOf } from './sections'
import type { SectionId } from './sections'
import { PASOS } from './pasosTutorial'
import './tutorial.css'

export function Presentacion({ liga, club, onStart }: { liga: LeagueId; club: string; onStart: () => void }) {
  const a = ASISTENTES[liga]
  return (
    <div className="presentacion">
      <img src={imagenAsistente(liga, 'saludo')} alt={a.nombre} />
      <div className="presentacion-texto">
        <h2>{a.nombre}</h2>
        <p>Tu asistente en {club}</p>
        <p>«{a.saludo}»</p>
        <Button onClick={onStart}>Empezar mi club</Button>
      </div>
    </div>
  )
}

interface Objetivo {
  id: string
  x: number
  y: number
  w: number
  h: number
}

// Primer botón visible que acerca a la sección (cambia según sea móvil o computadora)
function buscar(destino: SectionId): Objetivo | null {
  const ids = [`sub-${destino}`, `nav-${destino}`, ...(destino === 'parada' ? ['accion'] : []), `mas-${destino}`]
  // Calendario en móvil: primero Competiciones y luego su subpestaña
  if (destino === 'calendario') ids.push('nav-tabla')
  ids.push('mas', `menu-${menuOf(destino).id}`)
  for (const id of ids) {
    const el = document.querySelector(`[data-tour="${id}"]`)
    const r = el?.getBoundingClientRect()
    if (r && r.width > 0 && r.height > 0) {
      return { id, x: Math.round(r.left) - 4, y: Math.round(r.top) - 4, w: Math.round(r.width) + 8, h: Math.round(r.height) + 8 }
    }
  }
  return null
}

function indicacion(id: string, destino: SectionId): string {
  const nombre = SUB_LABEL[destino] ?? SECTIONS.find((s) => s.id === destino)?.label
  if (id === 'mas') return `Toca ☰ arriba: ahí está «${nombre}».`
  if (id === 'accion') return 'Toca «Ir a la parada».'
  if (id === 'nav-tabla' && destino === 'calendario') return 'Toca «Competiciones»; dentro está el calendario.'
  if (id.startsWith('menu-')) return `Toca «${menuOf(destino).label}».`
  if (destino === 'tabla' && id.startsWith('nav-')) return 'Toca «Competiciones».'
  return `Toca «${nombre}».`
}

interface Props {
  liga: LeagueId
  paso: number
  seccion: SectionId
  onStep: (paso: number | null) => void
  onIr: (seccion: SectionId) => void
}

export function Tutorial({ liga, paso, seccion, onStep, onIr }: Props) {
  const { seccion: destino, pose, texto, consejo } = PASOS[paso]
  const llego = seccion === destino
  const ultimo = paso === PASOS.length - 1
  const [obj, setObj] = useState<Objetivo | null>(null)

  useEffect(() => {
    document.body.classList.add('con-tutorial')
    return () => document.body.classList.remove('con-tutorial')
  }, [])

  // Sigue al botón señalado (la hoja «Más» entra animada y la pantalla puede girar)
  useEffect(() => {
    if (llego) {
      setObj(null)
      return
    }
    const medir = () => {
      const n = buscar(destino)
      setObj((v) => (JSON.stringify(v) === JSON.stringify(n) ? v : n))
    }
    medir()
    const t = window.setInterval(medir, 100)
    return () => window.clearInterval(t)
  }, [llego, destino, seccion])

  const foco = llego ? null : obj
  const arriba = foco !== null && foco.y > window.innerHeight / 2

  return (
    <div className="tutorial" role="dialog" aria-label="Tutorial">
      {foco ? (
        <>
          {/* Cuatro paneles oscuros dejan un hueco que sí se puede tocar */}
          <div className="sombra" style={{ left: 0, top: 0, right: 0, height: Math.max(0, foco.y) }} />
          <div className="sombra" style={{ left: 0, top: foco.y + foco.h, right: 0, bottom: 0 }} />
          <div className="sombra" style={{ left: 0, top: foco.y, width: Math.max(0, foco.x), height: foco.h }} />
          <div className="sombra" style={{ left: foco.x + foco.w, top: foco.y, right: 0, height: foco.h }} />
          <div className="foco" style={{ left: foco.x, top: foco.y, width: foco.w, height: foco.h }} />
        </>
      ) : (
        <div className={llego ? 'sombra clara' : 'sombra'} style={{ inset: 0 }} />
      )}

      <div className={'tutorial-caja' + (arriba ? ' arriba' : '')}>
        <img src={imagenAsistente(liga, llego ? pose : 'senalar')} alt="" />
        <div aria-live="polite">
          <strong>{ASISTENTES[liga].nombre}</strong>
          <small>
            Paso {paso + 1} de {PASOS.length}
          </small>
          {llego ? (
            <>
              <p>{texto}</p>
              <p className="consejo">💡 {consejo}</p>
            </>
          ) : (
            <p>{foco ? indicacion(foco.id, destino) : 'Vamos a la siguiente pantalla.'}</p>
          )}
        </div>
        <div className="tutorial-botones">
          {!ultimo && (
            <Button variant="secondary" size="sm" onClick={() => onStep(null)}>
              Saltar
            </Button>
          )}
          {paso > 0 && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                onIr(PASOS[paso - 1].seccion)
                onStep(paso - 1)
              }}
            >
              Atrás
            </Button>
          )}
          {llego && (
            <Button size="sm" onClick={() => onStep(ultimo ? null : paso + 1)}>
              {ultimo ? 'Empezar a jugar' : 'Siguiente'}
            </Button>
          )}
          {!llego && !foco && (
            <Button size="sm" onClick={() => onIr(destino)}>
              Llévame
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
