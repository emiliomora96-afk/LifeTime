import './camiseta.css'
import { memo } from 'react'
import type { CSSProperties } from 'react'
import type { EscudoData, UniformeData } from './types'
import Escudo from './Escudo'
import { urlCamiseta } from './crestAssets'
import { bordeAuto } from './colorUtils'

/* La imagen de la camiseta se recortó a (120, 84) con 785 x 871 px. Las zonas (mangas, cuello, rayas)
   se definen con esas mismas coordenadas y se convierten a porcentajes. */
const X0 = 120
const Y0 = 84
const W = 785
const H = 871
export const CAMISETA_ASPECTO = H / W // alto / ancho

type Pt = [number, number]
const px = (x: number) => `${(((x - X0) / W) * 100).toFixed(2)}%`
const py = (y: number) => `${(((y - Y0) / H) * 100).toFixed(2)}%`
const poligono = (pts: Pt[]) => `polygon(${pts.map(([x, y]) => `${px(x)} ${py(y)}`).join(', ')})`
const espejo = (pts: Pt[]): Pt[] => pts.map(([x, y]) => [1023 - x, y] as Pt)

// Costura de la manga izquierda (del hombro a la axila); la derecha es su espejo
const COSTURA: Pt[] = [[246, 172], [247.5, 190], [252, 210], [256.5, 230], [261, 250], [266, 270], [270.5, 290], [275, 310], [279.5, 330], [283.5, 350], [287, 370], [290.5, 390], [291.5, 410]]
const MANGA_IZQ = poligono([...COSTURA, [240, 520], [X0, 520], [X0, 172]])
const MANGA_DER = poligono(espejo([...COSTURA, [240, 520], [X0, 520], [X0, 172]]))

// Cuello: la mitad izquierda del borde exterior; la derecha es su espejo
const CUELLO_IZQ: Pt[] = [[392, 108], [395, 125], [397, 135], [400.5, 145], [406, 155], [413, 165], [423, 175], [436, 185], [455, 195], [485, 203], [511.5, 206]]
const CUELLO = poligono([[380, 60], ...CUELLO_IZQ, ...espejo(CUELLO_IZQ).reverse().slice(1), [643, 60]])

// Rayas verticales: 7 franjas sobre el cuerpo (de la axila izquierda a la derecha)
const RAYAS_X0 = 290
const RAYAS_X1 = 735
const RAYAS_N = 7

function rayas(a: string, b: string): CSSProperties {
  const paso = 100 / RAYAS_N
  const tramos = Array.from({ length: RAYAS_N }, (_, i) => `${i % 2 === 0 ? a : b} ${(i * paso).toFixed(3)}% ${((i + 1) * paso).toFixed(3)}%`)
  return {
    left: px(RAYAS_X0),
    width: `${(((RAYAS_X1 - RAYAS_X0) / W) * 100).toFixed(2)}%`,
    backgroundColor: 'transparent',
    backgroundImage: `linear-gradient(90deg, ${tramos.join(', ')})`,
  }
}

function capa(url: string, color: string): CSSProperties {
  const m = `url("${url}")`
  return { backgroundColor: color, maskImage: m, WebkitMaskImage: m } as CSSProperties
}

// La "L" de Lifetime (escudo con la L). Si más adelante hay un archivo del logo, se cambia aquí.
function MarcaLifetime() {
  return (
    <svg className="cam-marca" viewBox="0 0 40 46" role="img" aria-label="Lifetime">
      <path d="M4 3h32v22c0 10-9 16-16 19C13 41 4 35 4 25Z" fill="#12203f" stroke="#e5b93c" strokeWidth="3" strokeLinejoin="round" />
      <path d="M14.5 11h5v18h10v5h-15Z" fill="#fbd157" />
    </svg>
  )
}

interface Props {
  uniforme: UniformeData
  escudo: EscudoData
  size?: number // ancho en píxeles (el alto sale solo)
  marcas?: boolean // escudo y L en el pecho (true por defecto)
}

function CamisetaBase({ uniforme, escudo, size = 120, marcas = true }: Props) {
  const { estilo, color1, color2 } = uniforme
  const lineas = bordeAuto(color1)
  const sombra = `url("${urlCamiseta('sombra')}")`

  return (
    <span className="camiseta" style={{ width: size, height: size * CAMISETA_ASPECTO }} role="img" aria-label="Uniforme del club">
      <span className="cam-tela" style={capa(urlCamiseta('relleno'), color1)}>
        {estilo === 'rayas' && <span className="cam-bloque cam-rayas" style={rayas(color1, color2)} />}
        {estilo !== 'lisa' && <span className="cam-bloque" style={{ backgroundColor: color2, clipPath: MANGA_IZQ, WebkitClipPath: MANGA_IZQ } as CSSProperties} />}
        {estilo !== 'lisa' && <span className="cam-bloque" style={{ backgroundColor: color2, clipPath: MANGA_DER, WebkitClipPath: MANGA_DER } as CSSProperties} />}
        {estilo !== 'lisa' && <span className="cam-bloque" style={{ backgroundColor: color2, clipPath: CUELLO, WebkitClipPath: CUELLO } as CSSProperties} />}
        <span className="cam-bloque cam-sombra" style={{ backgroundImage: `${sombra}, ${sombra}` }} />
      </span>
      <span className="cam-lineas" style={capa(urlCamiseta('lineas'), lineas)} />
      {marcas && (
        <>
          <span className="cam-escudo">
            <Escudo escudo={escudo} size={100} className="cam-fluido" />
          </span>
          <span className="cam-l">
            <MarcaLifetime />
          </span>
        </>
      )}
    </span>
  )
}

const Camiseta = memo(CamisetaBase)
export default Camiseta
