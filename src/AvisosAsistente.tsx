import { useEffect, useState } from 'react'
import Button from './Button'
import PlayerFace from './PlayerFace'
import { ASISTENTES, imagenAsistente } from './asistentes'
import { formatMoney } from './data'
import { isLeagueId, DEFAULT_LEAGUE } from './leagues'
import { potentialRange } from './players'
import type { SimPlayer } from './players'
import type { Notice, NoticeOption } from './config'
import './parada.css'

// ¿Vale la pena pelear por él? Joven con mucho margen o entre los 5 mejores de la plantilla
function esClave(p: SimPlayer | undefined, squad: SimPlayer[]): boolean {
  if (!p) return false
  const quinto = squad.map((q) => q.rating).sort((a, b) => b - a)[4] ?? 0
  return p.rating >= quinto || (p.age <= 24 && potentialRange(p)[1] >= p.rating + 8)
}

function consejo(n: Notice, p: SimPlayer | undefined, squad: SimPlayer[], budget: number): { opt?: NoticeOption; texto: string } {
  const posibles = n.options.filter((o) => (o.budget ?? 0) >= 0 || budget + (o.budget ?? 0) >= 0)
  if (n.kind === 'lesion') return { opt: posibles[0], texto: 'Yo pondría al mejor suplente de su posición.' }
  const clave = esClave(p, squad)
  if (n.kind === 'ojeadores') {
    const fichar = posibles.find((o) => o.addPlayer)
    if (fichar && clave) return { opt: fichar, texto: 'Tiene mucho futuro. Yo lo ficharía.' }
    return { opt: posibles.find((o) => !o.addPlayer), texto: 'No mejora lo que tenemos. Yo lo dejaría pasar.' }
  }
  const quedarse = posibles.filter((o) => (o.budget ?? 0) < 0 || o.id === 'rechazar')
  if (clave && quedarse.length > 0) {
    const superar = quedarse.find((o) => o.id === 'convencer-fuerte')
    if (superar && (quedarse[0].chance ?? 1) < 0.6) return { opt: superar, texto: 'Es clave para nosotros. Yo superaría la oferta.' }
    const top = p && squad.filter((q) => q.rating > p.rating).length < 5
    return { opt: quedarse[0], texto: top ? 'Es clave para nosotros. Yo haría lo posible por retenerlo.' : 'Es joven y puede crecer mucho. Yo lo retendría.' }
  }
  const vender = posibles.find((o) => (o.budget ?? 0) > 0)
  if (vender) return { opt: vender, texto: clave ? 'No nos alcanza para retenerlo. Mejor cobrar ahora.' : 'Tenemos cómo cubrirlo. Yo aceptaría el dinero.' }
  return { opt: posibles.find((o) => o.id === 'dejar'), texto: clave ? 'No nos alcanza para retenerlo.' : 'Yo lo dejaría ir y ahorraría ese dinero.' }
}

interface Props {
  leagueId: string | undefined
  notices: Notice[]
  answers: Record<string, string>
  notes: Record<string, string>
  squad: SimPlayer[]
  budget: number
  playerOf: (n: Notice) => SimPlayer | undefined
  onAnswer: (n: Notice, o: NoticeOption) => void
  onNegotiate: (id: string) => void
  abierto: string | null // aviso que se está viendo
  onAbrir: (id: string | null) => void
  simularLabel?: string
  onSimular?: () => void
}

export default function AvisosAsistente({ leagueId, notices, answers, notes, squad, budget, playerOf, onAnswer, onNegotiate, abierto: id, onAbrir: setId }: Props) {
  const liga = leagueId && isLeagueId(leagueId) ? leagueId : DEFAULT_LEAGUE
  const nombre = ASISTENTES[liga].nombre
  const pendientes = notices.filter((n) => answers[n.id] === undefined)
  const n = notices.find((x) => x.id === id)
  const hecho = n !== undefined && answers[n.id] !== undefined
  const siguiente = pendientes.find((x) => x.id !== id)
  const [resultado, setResultado] = useState('')

  // Al decidir se pasa directo al siguiente aviso; si no quedan, se cierra
  useEffect(() => {
    if (!hecho || !id) return
    setResultado(notes[id] ?? '')
    setId(siguiente?.id ?? null)
  }, [hecho, id])

  useEffect(() => {
    if (!resultado) return
    const t = window.setTimeout(() => setResultado(''), 3500)
    return () => window.clearTimeout(t)
  }, [resultado])
  const p = n ? playerOf(n) : undefined
  const c = n ? consejo(n, p, squad, budget) : null
  const pujas = (n?.bids?.length ?? 0) > 0
  // Con pujas se muestra solo lo recomendado; el resto está en la negociación
  const opciones = n ? (pujas ? n.options.filter((o) => o.id === c?.opt?.id) : n.options) : []

  return (
    <>
      {resultado && (
        <div className="aviso-resultado" role="status">
          {resultado}
        </div>
      )}
      {n && c && !hecho && (
        <div className="aviso-capa" role="dialog" aria-modal="true" aria-label={n.title}>
          <div className="aviso-caja">
            <div className="aviso-voz">
              <img src={imagenAsistente(liga, pujas ? 'contrato' : 'explicar')} alt={nombre} />
              <div>
                <strong>
                  {n.icon} {n.title}
                </strong>
                <p>{n.text}</p>
              </div>
            </div>
            {p && (
              <div className="notice-player-photo aviso-foto">
                <PlayerFace player={p} shape="card" res={192} />
              </div>
            )}
                {n.bids?.map((b) => (
                  <div className="aviso-puja" key={b.club}>
                    <span>{b.club}</span>
                    <strong>{formatMoney(b.fee ?? b.bonus ?? 0)}</strong>
                  </div>
                ))}
                {c.opt && <p className="aviso-consejo">💡 {c.texto}</p>}
                {opciones.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    className={'option' + (o.id === c.opt?.id ? ' recomendada' : '')}
                    disabled={budget + (o.budget ?? 0) < 0 && (o.budget ?? 0) < 0}
                    onClick={() => onAnswer(n, o)}
                  >
                    <strong>{o.label}</strong>
                    {o.detail && <span className="hint">{o.detail}</span>}
                  </button>
                ))}
                {pujas && <Button onClick={() => onNegotiate(n.id)}>Negociar y ver más opciones</Button>}
            <Button variant="secondary" onClick={() => setId(null)}>
              Ver después
            </Button>
          </div>
        </div>
      )}
    </>
  )
}
