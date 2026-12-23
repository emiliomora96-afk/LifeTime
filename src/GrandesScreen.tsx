import { useEffect, useRef, useState } from 'react'
import type { Club } from './types'
import type { GameState } from './game'
import ActionBar from './ActionBar'
import Button from './Button'
import Crest from './Crest'
import { escudoDeClub } from './clubIdentity'
import { ASISTENTES, imagenAsistente } from './asistentes'
import type { Pose } from './asistentes'
import { DEFAULT_LEAGUE, isLeagueId } from './leagues'
import {
  PLANES,
  PLAN_INFO,
  frasePlan1,
  jugarPrimerTiempo,
  jugarSegundoTiempo,
  partidoActual,
  previaGrande,
} from './grandes'
import type { BigGoal, LadoPrevia, Plan, RivalRecord } from './grandes'
import './grandes.css'

interface Props {
  club: Club
  game: GameState
  onGame: (g: GameState) => void // guarda la partida con lo jugado (primer tiempo, segundo tiempo)
  onContinue: () => void // pasa al siguiente tramo
}

function rachaTexto(r: RivalRecord): string {
  if (r.racha.n === 0) return ''
  const t = r.racha.t === 'V' ? (r.racha.n === 1 ? 'victoria' : 'victorias') : r.racha.t === 'D' ? (r.racha.n === 1 ? 'derrota' : 'derrotas') : r.racha.n === 1 ? 'empate' : 'empates'
  return `Racha: ${r.racha.n} ${t} seguid${r.racha.t === 'V' || r.racha.t === 'D' ? (r.racha.n === 1 ? 'a' : 'as') : r.racha.n === 1 ? 'o' : 'os'}`
}

function Historial({ rec }: { rec: RivalRecord | null }) {
  if (!rec || rec.w + rec.d + rec.l === 0) return <p className="gr-historial">Primer duelo en un partido grande</p>
  const top = Object.values(rec.goleadores).sort((a, b) => b.goals - a.goals)[0]
  return (
    <p className="gr-historial">
      <strong>
        {rec.w} V · {rec.d} E · {rec.l} D
      </strong>{' '}
      · {rec.gf}-{rec.ga} en goles · {rachaTexto(rec)}
      {top ? ` · Goleador: ${top.name} (${top.goals})` : ''}
    </p>
  )
}

function Lado({ lado, club, esMio }: { lado: LadoPrevia; club: Club; esMio: boolean }) {
  return (
    <div className="gr-lado">
      <Crest
        name={esMio ? club.name : lado.name}
        primary={lado.colors[0]}
        secondary={lado.colors[1]}
        size={86}
        escudo={esMio ? escudoDeClub(club) : undefined}
      />
      <strong className="gr-nombre">{lado.name}</strong>
      <span className="gr-pos">{lado.pos}</span>
      <span className="gr-figura">
        {lado.figura ? (
          <>
            ⭐ {lado.figura.name} <small>{lado.figura.pos} · {lado.figura.rating}</small>
          </>
        ) : (
          '—'
        )}
      </span>
    </div>
  )
}

function Goles({ goals, rival }: { goals: BigGoal[]; rival: string }) {
  if (goals.length === 0) return <p className="gr-sin-goles">Sin goles</p>
  return (
    <ul className="gr-goles">
      {goals.map((g, i) => (
        <li key={i} className={g.mine ? 'mio' : 'rival'}>
          <span className="min">{g.minute}'</span> ⚽ {g.name || `Gol de ${rival}`}
        </li>
      ))}
    </ul>
  )
}

function SelectorPlan({ valor, onChange, nota }: { valor: Plan; onChange: (p: Plan) => void; nota?: string }) {
  return (
    <div className="gr-plan">
      <div className="gr-plan-botones" role="radiogroup" aria-label="Plan de juego">
        {PLANES.map((p) => (
          <button
            key={p}
            type="button"
            role="radio"
            aria-checked={valor === p}
            className={'gr-plan-op' + (valor === p ? ' on' : '')}
            onClick={() => onChange(p)}
          >
            <span className="ico">{PLAN_INFO[p].icono}</span>
            <strong>{PLAN_INFO[p].nombre}</strong>
            <small>{PLAN_INFO[p].detalle}</small>
          </button>
        ))}
      </div>
      {nota ? <p className="gr-nota">{nota}</p> : null}
    </div>
  )
}

function Voz({ liga, pose, lineas }: { liga: ReturnType<typeof ligaDe>; pose: Pose; lineas: string[] }) {
  return (
    <div className="gr-voz">
      <img src={imagenAsistente(liga, pose)} alt={ASISTENTES[liga].nombre} />
      <div className="gr-burbujas">
        <strong>{ASISTENTES[liga].nombre}</strong>
        {lineas.map((l, i) => (
          <p key={i}>{l}</p>
        ))}
      </div>
    </div>
  )
}

function ligaDe(club: Club) {
  return isLeagueId(club.leagueId) ? club.leagueId : DEFAULT_LEAGUE
}

export default function GrandesScreen({ club, game, onGame, onContinue }: Props) {
  const m = partidoActual(game)
  // El plan elegido se recuerda por partido y paso. Antes de elegir, se propone el equilibrado (o, al descanso, el que ya llevabas)
  const [elegidos, setElegidos] = useState<Record<string, Plan>>({})
  const clave = m ? `${m.id}:${m.step}` : ''
  const plan: Plan = elegidos[clave] ?? (m?.step === 'descanso' ? m.plan1 ?? 'equilibrado' : 'equilibrado')
  const setPlan = (p: Plan) => setElegidos((prev) => ({ ...prev, [clave]: p }))
  const pasoVisto = useRef<string>('')

  // Cada paso nuevo empieza arriba del todo
  useEffect(() => {
    if (pasoVisto.current !== clave) {
      pasoVisto.current = clave
      window.scrollTo(0, 0)
    }
  }, [clave])

  if (!m) return null
  const liga = ligaDe(club)
  const previa = previaGrande(game, club.name, [club.primaryColor, club.secondaryColor], m)
  const sitio = m.neutral ? 'Campo neutral' : m.userHome ? 'En casa' : 'Fuera'

  const jugar1 = () => onGame(jugarPrimerTiempo(game, m.id, plan))
  const jugar2 = () => onGame(jugarSegundoTiempo(game, m.id, plan))

  const cabecera = (
    <>
      <div className="gr-cab">
        <span className="gr-etiqueta">🔥 Partido grande</span>
        <h1>{previa.titulo}</h1>
        <p className="subtitle">
          {previa.competicion} · {sitio}
          {m.first && m.leg === 2 ? ` · Ida: ${m.first.u}-${m.first.r}` : ''}
        </p>
      </div>
      <div className="gr-versus card">
        <Lado lado={previa.user} club={club} esMio />
        <div className="gr-vs">
          {m.step === 'previa' ? (
            'VS'
          ) : (
            <span className="gr-marcador">
              {m.step === 'descanso' ? `${m.half?.u}-${m.half?.r}` : `${m.result?.u}-${m.result?.r}`}
              <small>{m.step === 'descanso' ? 'Descanso' : 'Final'}</small>
            </span>
          )}
        </div>
        <Lado lado={previa.rival} club={club} esMio={false} />
      </div>
    </>
  )

  if (m.step === 'previa') {
    return (
      <div className="page gr">
        {cabecera}
        <div className="card">
          <Historial rec={previa.historial} />
          <Voz liga={liga} pose="explicar" lineas={previa.frases} />
        </div>
        <div className="card">
          <h2>Tu plan de juego</h2>
          <SelectorPlan
            valor={plan}
            onChange={setPlan}
            nota={m.kind.startsWith('supercopa') ? 'Partido único: si hay empate, se decide en los penales.' : 'Podrás cambiarlo una vez, en el descanso.'}
          />
          <Button className="only-desktop" size="lg" onClick={jugar1} icon="▶">
            Jugar el primer tiempo
          </Button>
        </div>
        <ActionBar label="Jugar el primer tiempo" onClick={jugar1} />
      </div>
    )
  }

  if (m.step === 'descanso' && m.half) {
    const cambia = plan !== m.plan1
    return (
      <div className="page gr">
        {cabecera}
        <div className="card">
          <h2>Primer tiempo</h2>
          <Goles goals={m.half.goals} rival={m.rival.name} />
          <Voz liga={liga} pose="senalar" lineas={[frasePlan1(game, m)]} />
        </div>
        <div className="card">
          <h2>Plan del segundo tiempo</h2>
          <SelectorPlan
            valor={plan}
            onChange={setPlan}
            nota={cambia ? `Cambias de ${PLAN_INFO[m.plan1 ?? 'equilibrado'].nombre} a ${PLAN_INFO[plan].nombre}. Es tu único cambio.` : 'Mantienes el plan. Puedes cambiarlo una vez.'}
          />
          <Button className="only-desktop" size="lg" onClick={jugar2} icon="▶">
            {cambia ? 'Cambiar el plan y jugar el segundo tiempo' : 'Jugar el segundo tiempo'}
          </Button>
        </div>
        <ActionBar label={cambia ? 'Cambiar plan y jugar' : 'Jugar el segundo tiempo'} onClick={jugar2} />
      </div>
    )
  }

  // Resultado
  const r = m.result
  if (!r) return null
  const gano = r.avanza === true || (r.avanza === null && r.resultado === 'V')
  const rec = (game.rivales ?? {})[m.rival.key] ?? null
  const decide =
    r.pk !== undefined
      ? `Penales: ${r.pk.u}-${r.pk.r}`
      : r.et
        ? 'Se decidió en la prórroga'
        : ''
  const eliminatoria = m.kind !== 'liga-gigante' && m.kind !== 'liga-lider'
  const veredicto =
    r.avanza === null
      ? eliminatoria
        ? 'Ida jugada: la eliminatoria sigue abierta'
        : r.resultado === 'V'
          ? 'Victoria'
          : r.resultado === 'E'
            ? 'Empate'
            : 'Derrota'
      : r.avanza
        ? m.kind.endsWith('final')
          ? '¡Campeón!'
          : 'Pasas de ronda'
        : 'Eliminado'
  const resumenGlobal = m.tie?.agg ? `Global: ${m.tie.agg[0]}-${m.tie.agg[1]}` : ''

  return (
    <div className="page gr">
      {cabecera}
      <div className="card">
        <h2>
          {veredicto}
          {decide ? <small className="gr-decide"> · {decide}</small> : null}
          {resumenGlobal ? <small className="gr-decide"> · {resumenGlobal}</small> : null}
        </h2>
        <Goles goals={r.goals} rival={m.rival.name} />
        <Voz liga={liga} pose={gano ? 'celebrar' : 'senalar'} lineas={[m.comment ?? '']} />
        <Historial rec={rec} />
      </div>
      <div className="card continue-card">
        <div>
          <strong>{m.kind.startsWith('liga') ? 'El resultado ya cuenta en la tabla' : 'Resultado guardado'}</strong>
          <p className="hint">{m.kind.startsWith('liga') ? 'Se juega el resto de la jornada y sigue la temporada.' : 'Después seguimos con la temporada.'}</p>
        </div>
        <button type="button" className="btn inline only-desktop" onClick={onContinue}>
          Continuar →
        </button>
      </div>
      <ActionBar label="Continuar" onClick={onContinue} />
    </div>
  )
}

