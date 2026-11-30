import './createClub.css'
import { useState } from 'react'
import type { FormEvent } from 'react'
import type { Club, EscudoData, EstiloUniforme, UniformeData } from './types'
import { START_BUDGET, START_DIVISION, formatMoney } from './data'
import Escudo from './Escudo'
import Camiseta from './Camiseta'
import { FORMAS, SIMBOLOS } from './crestAssets'
import { CONTRASTE_MIN, ajustarContraste, contraste } from './colorUtils'
import Button from './Button'
import { LEAGUES, LEAGUE_IDS, DEFAULT_LEAGUE, leagueDef } from './leagues'
import type { LeagueId } from './leagues'

interface Props {
  onCreate: (club: Club) => void
  onBack?: () => void // vuelve al menú principal
}

const PALETA: { nombre: string; hex: string }[] = [
  { nombre: 'Blanco', hex: '#f8fafc' },
  { nombre: 'Plata', hex: '#cbd5e1' },
  { nombre: 'Gris', hex: '#64748b' },
  { nombre: 'Negro', hex: '#111827' },
  { nombre: 'Rojo', hex: '#dc2626' },
  { nombre: 'Granate', hex: '#7f1d1d' },
  { nombre: 'Naranja', hex: '#f97316' },
  { nombre: 'Amarillo', hex: '#facc15' },
  { nombre: 'Dorado', hex: '#d4af37' },
  { nombre: 'Verde', hex: '#16a34a' },
  { nombre: 'Verde oscuro', hex: '#14532d' },
  { nombre: 'Turquesa', hex: '#0d9488' },
  { nombre: 'Celeste', hex: '#38bdf8' },
  { nombre: 'Azul', hex: '#2563eb' },
  { nombre: 'Marino', hex: '#1e3a8a' },
  { nombre: 'Morado', hex: '#7c3aed' },
  { nombre: 'Rosa', hex: '#ec4899' },
  { nombre: 'Marrón', hex: '#78350f' },
]

const BORDES: { id: string; label: string; valor?: string }[] = [
  { id: 'auto', label: 'Automático' },
  { id: 'oscuro', label: 'Oscuro', valor: '#111827' },
  { id: 'claro', label: 'Claro', valor: '#f8fafc' },
  { id: 'dorado', label: 'Dorado', valor: '#d4af37' },
]

const ESTILOS: { id: EstiloUniforme; label: string }[] = [
  { id: 'lisa', label: 'Lisa' },
  { id: 'dos-colores', label: 'Dos colores' },
  { id: 'rayas', label: 'Rayas' },
]

interface PaletaProps {
  valor: string
  onPick: (hex: string) => void
  bloquear?: (hex: string) => boolean // colores que no se pueden elegir (se confunden con el fondo)
}

function Paleta({ valor, onPick, bloquear }: PaletaProps) {
  const enLista = PALETA.some((c) => c.hex.toLowerCase() === valor.toLowerCase())
  return (
    <div className="ed-paleta">
      {PALETA.map((c) => {
        const bloqueado = bloquear ? bloquear(c.hex) : false
        const sel = c.hex.toLowerCase() === valor.toLowerCase()
        return (
          <button
            key={c.hex}
            type="button"
            title={bloqueado ? `${c.nombre} (se confunde con el fondo)` : c.nombre}
            aria-label={c.nombre}
            aria-pressed={sel}
            disabled={bloqueado}
            className={'preset' + (sel ? ' selected' : '') + (bloqueado ? ' bloqueado' : '')}
            style={{ background: c.hex }}
            onClick={() => onPick(c.hex)}
          />
        )
      })}
      <label className="ed-otro" title="Otro color">
        <input type="color" value={valor} onChange={(e) => onPick(e.target.value)} aria-label="Otro color" />
        <span>{enLista ? 'Otro' : 'Personalizado'}</span>
      </label>
    </div>
  )
}

export default function CreateClub({ onCreate, onBack }: Props) {
  const [leagueId, setLeagueId] = useState<LeagueId>(DEFAULT_LEAGUE)
  const league = leagueDef(leagueId)
  const [name, setName] = useState('')
  const [city, setCity] = useState('')
  const [stadium, setStadium] = useState('')

  // Escudo
  const [forma, setForma] = useState(FORMAS[0].id)
  const [simbolo, setSimbolo] = useState(SIMBOLOS[0].id)
  const [colorFondo, setColorFondo] = useState('#1d4ed8')
  const [colorSimbolo, setColorSimbolo] = useState('#f8fafc')
  const [borde, setBorde] = useState('auto')
  const [aviso, setAviso] = useState('')

  // Uniforme
  const [estilo, setEstilo] = useState<EstiloUniforme>('rayas')
  const [color1, setColor1] = useState('#1d4ed8')
  const [color2, setColor2] = useState('#f8fafc')

  const valid = name.trim() !== '' && city.trim() !== '' && stadium.trim() !== ''

  const escudo: EscudoData = {
    forma,
    simbolo,
    colorFondo,
    colorSimbolo,
    colorBorde: BORDES.find((b) => b.id === borde)?.valor,
  }
  const uniforme: UniformeData = { estilo, color1, color2: estilo === 'lisa' ? color1 : color2 }
  const uniformesParecidos = estilo !== 'lisa' && contraste(color1, color2) < 1.4

  // El símbolo nunca puede quedar del mismo color que el fondo: si el nuevo fondo se le parece, el símbolo se ajusta solo
  function elegirFondo(hex: string) {
    setColorFondo(hex)
    if (contraste(colorSimbolo, hex) < CONTRASTE_MIN) {
      const nuevo = ajustarContraste(colorSimbolo, hex)
      setColorSimbolo(nuevo)
      setAviso('El símbolo se parecía al fondo; lo cambiamos para que se vea.')
    } else {
      setAviso('')
    }
  }

  function elegirSimbolo(hex: string) {
    if (contraste(hex, colorFondo) < CONTRASTE_MIN) {
      setColorSimbolo(ajustarContraste(hex, colorFondo))
      setAviso('Ese color se parece demasiado al fondo; lo ajustamos para que se vea.')
    } else {
      setColorSimbolo(hex)
      setAviso('')
    }
  }

  function usarColoresDelEscudo() {
    setColor1(colorFondo)
    setColor2(colorSimbolo)
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!valid) return
    onCreate({
      league: league.name,
      leagueId,
      division: START_DIVISION,
      name: name.trim(),
      city: city.trim(),
      // Estos colores y la forma antigua se mantienen para el resto de pantallas
      primaryColor: uniforme.color1,
      secondaryColor: estilo === 'lisa' ? colorSimbolo : uniforme.color2,
      crestShape: 'classic',
      escudo,
      uniforme,
      stadium: stadium.trim(),
      budget: START_BUDGET,
    })
  }

  const etiquetaColor1 = estilo === 'lisa' ? 'Color de la camiseta' : estilo === 'dos-colores' ? 'Cuerpo' : 'Rayas, color A'
  const etiquetaColor2 = estilo === 'dos-colores' ? 'Mangas y cuello' : 'Rayas, color B (también mangas y cuello)'

  return (
    <div className="screen">
      {onBack && (
        <Button variant="secondary" size="sm" onClick={onBack} style={{ marginBottom: 12 }}>
          ← Menú principal
        </Button>
      )}
      <h1>Crea tu club</h1>
      <p className="subtitle">Empiezas desde abajo. El resto del camino lo escribes tú.</p>

      <form onSubmit={handleSubmit}>
        <div className="ed-barra" aria-label="Vista previa">
          <Escudo escudo={escudo} size={52} />
          <Camiseta uniforme={uniforme} escudo={escudo} size={52} />
          <span className="ed-barra-nombre">{name.trim() || 'Nombre del club'}</span>
        </div>

        <div className="layout">
          <div>
            <div className="card" style={{ marginBottom: 24 }}>
              <h2>Datos del club</h2>

              <div className="field">
                <label htmlFor="league">Liga</label>
                <select id="league" value={leagueId} onChange={(e) => setLeagueId(e.target.value as LeagueId)}>
                  {LEAGUE_IDS.map((id) => (
                    <option key={id} value={id}>
                      {LEAGUES[id].flag} {LEAGUES[id].name} · {LEAGUES[id].div1Name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label htmlFor="name">Nombre del club</label>
                <input
                  id="name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej: Unión Deportiva Horizonte"
                  maxLength={40}
                />
              </div>

              <div className="field">
                <label htmlFor="city">Ciudad</label>
                <input id="city" type="text" value={city} onChange={(e) => setCity(e.target.value)} placeholder="Ej: Valencia" maxLength={30} />
              </div>

              <div className="field">
                <label htmlFor="stadium">Estadio</label>
                <input
                  id="stadium"
                  type="text"
                  value={stadium}
                  onChange={(e) => setStadium(e.target.value)}
                  placeholder="Ej: Estadio Municipal"
                  maxLength={40}
                />
              </div>
            </div>

            <div className="card" style={{ marginBottom: 24 }}>
              <h2>Escudo</h2>

              <div className="field">
                <span className="label">Forma</span>
                <div className="ed-grid">
                  {FORMAS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      className={'ed-opcion' + (forma === f.id ? ' selected' : '')}
                      aria-pressed={forma === f.id}
                      onClick={() => setForma(f.id)}
                    >
                      <Escudo escudo={{ ...escudo, forma: f.id }} size={48} />
                      <span>{f.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="field">
                <span className="label">Símbolo</span>
                <div className="ed-grid">
                  {SIMBOLOS.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className={'ed-opcion' + (simbolo === s.id ? ' selected' : '')}
                      aria-pressed={simbolo === s.id}
                      onClick={() => setSimbolo(s.id)}
                    >
                      <Escudo escudo={{ ...escudo, simbolo: s.id }} size={48} />
                      <span>{s.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="field">
                <span className="label">Color del escudo</span>
                <Paleta valor={colorFondo} onPick={elegirFondo} />
              </div>

              <div className="field">
                <span className="label">Color del símbolo</span>
                <Paleta valor={colorSimbolo} onPick={elegirSimbolo} bloquear={(hex) => contraste(hex, colorFondo) < CONTRASTE_MIN} />
                {aviso && <p className="ed-aviso">{aviso}</p>}
              </div>

              <div className="field" style={{ marginBottom: 0 }}>
                <span className="label">Borde</span>
                <div className="ed-pildoras">
                  {BORDES.map((b) => (
                    <button key={b.id} type="button" className={'ed-pildora' + (borde === b.id ? ' selected' : '')} aria-pressed={borde === b.id} onClick={() => setBorde(b.id)}>
                      {b.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="card">
              <h2>Uniforme</h2>

              <div className="field">
                <span className="label">Estilo</span>
                <div className="ed-estilos">
                  {ESTILOS.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className={'ed-opcion' + (estilo === s.id ? ' selected' : '')}
                      aria-pressed={estilo === s.id}
                      onClick={() => setEstilo(s.id)}
                    >
                      <Camiseta uniforme={{ estilo: s.id, color1, color2: s.id === 'lisa' ? color1 : color2 }} escudo={escudo} size={60} marcas={false} />
                      <span>{s.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="field">
                <span className="label">{etiquetaColor1}</span>
                <Paleta valor={color1} onPick={setColor1} />
              </div>

              {estilo !== 'lisa' && (
                <div className="field">
                  <span className="label">{etiquetaColor2}</span>
                  <Paleta valor={color2} onPick={setColor2} />
                  {uniformesParecidos && <p className="ed-aviso">Los dos colores se parecen mucho; elige uno más distinto para que se note.</p>}
                </div>
              )}

              <button type="button" className="btn secondary" onClick={usarColoresDelEscudo}>
                Usar los colores del escudo
              </button>
            </div>
          </div>

          <div className="card summary">
            <h2>Resumen</h2>
            <div className="ed-previa-grande">
              <Escudo escudo={escudo} size={120} />
              <Camiseta uniforme={uniforme} escudo={escudo} size={190} />
            </div>
            <p className="club-name">{name.trim() || 'Nombre del club'}</p>
            <dl>
              <dt>Ciudad</dt>
              <dd>{city.trim() || '—'}</dd>
              <dt>Estadio</dt>
              <dd>{stadium.trim() || '—'}</dd>
              <dt>Liga</dt>
              <dd>
                {league.flag} {league.name}
              </dd>
              <dt>Categoría</dt>
              <dd>
                {START_DIVISION}.ª división · {league.div2Name}
              </dd>
              <dt>Presupuesto inicial</dt>
              <dd>{formatMoney(START_BUDGET)}</dd>
            </dl>
            <button type="submit" className="btn" disabled={!valid}>
              Empezar la aventura
            </button>
            {!valid && <p className="hint">Completa nombre, ciudad y estadio para continuar.</p>}
            <p className="hint">El escudo y el uniforme son definitivos: no se podrán cambiar después.</p>
          </div>
        </div>
      </form>
    </div>
  )
}
