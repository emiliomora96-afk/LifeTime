import { useEffect } from 'react'
import Button from './Button'
import { ASISTENTES, imagenAsistente } from './asistentes'
import type { LeagueId } from './leagues'
import { MENU, SECTIONS, SUB_LABEL, menuOf } from './sections'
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

export function Tutorial({ liga, paso, onStep }: { liga: LeagueId; paso: number; onStep: (paso: number | null) => void }) {
  const { seccion, pose, texto } = PASOS[paso]
  const ultimo = paso === PASOS.length - 1
  const menu = menuOf(seccion)
  const sub = SUB_LABEL[seccion] ?? SECTIONS.find((s) => s.id === seccion)?.label
  const ruta = MENU.some((m) => m.id === menu.id) && menu.children.length > 1 ? `${menu.label} › ${sub}` : menu.label

  // Deja hueco abajo para poder ver toda la pantalla por encima del cuadro
  useEffect(() => {
    document.body.classList.add('con-tutorial')
    return () => document.body.classList.remove('con-tutorial')
  }, [])

  return (
    <div className="tutorial" role="dialog" aria-modal="true" aria-label="Tutorial">
      <div className="tutorial-caja">
        <img src={imagenAsistente(liga, pose)} alt="" />
        <div>
          <strong>{ASISTENTES[liga].nombre}</strong>
          <small>
            {ruta} ({paso + 1} de {PASOS.length})
          </small>
          <p aria-live="polite">{texto}</p>
        </div>
        <div className="tutorial-botones">
          {!ultimo && (
            <Button variant="secondary" size="sm" onClick={() => onStep(null)}>
              Saltar
            </Button>
          )}
          {paso > 0 && (
            <Button variant="secondary" size="sm" onClick={() => onStep(paso - 1)}>
              Atrás
            </Button>
          )}
          <Button size="sm" onClick={() => onStep(ultimo ? null : paso + 1)}>
            {ultimo ? 'Empezar a jugar' : 'Siguiente'}
          </Button>
        </div>
      </div>
    </div>
  )
}
