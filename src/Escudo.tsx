import './escudo.css'
import { memo } from 'react'
import type { CSSProperties } from 'react'
import type { EscudoData } from './types'
import { formaDe, urlForma, urlSimbolo } from './crestAssets'
import { bordeAuto } from './colorUtils'

interface Props {
  escudo: EscudoData
  size?: number // lado de la caja cuadrada, en píxeles
  className?: string
}

// Capa pintada con máscara: el color se pone en backgroundColor y la imagen (blanca con alfa) recorta la forma
function capa(url: string, color: string): CSSProperties {
  const m = `url("${url}")`
  return { backgroundColor: color, maskImage: m, WebkitMaskImage: m } as CSSProperties
}

function EscudoBase({ escudo, size = 48, className }: Props) {
  const forma = formaDe(escudo.forma)
  const borde = escudo.colorBorde ?? bordeAuto(escudo.colorFondo)
  const bordeSimbolo = bordeAuto(escudo.colorSimbolo)

  // El símbolo va en el centro del círculo más grande que cabe en la forma (así también queda bien en las formas con punta)
  const lado = Math.min(0.56, forma.d * 0.6)
  const pos: CSSProperties = {
    left: `${(forma.cx - lado / 2) * 100}%`,
    top: `${(forma.cy - lado / 2) * 100}%`,
    width: `${lado * 100}%`,
    height: `${lado * 100}%`,
  }

  return (
    <span className={'escudo' + (className ? ` ${className}` : '')} style={{ width: size, height: size }} role="img" aria-label="Escudo del club">
      <span className="escudo-capa" style={capa(urlForma(escudo.forma, 'relleno'), escudo.colorFondo)} />
      <span className="escudo-capa" style={capa(urlForma(escudo.forma, 'lineas'), borde)} />
      <span className="escudo-simbolo" style={pos}>
        <span className="escudo-capa" style={capa(urlSimbolo(escudo.simbolo, 'relleno'), escudo.colorSimbolo)} />
        <span className="escudo-capa" style={capa(urlSimbolo(escudo.simbolo, 'lineas'), bordeSimbolo)} />
      </span>
    </span>
  )
}

const Escudo = memo(EscudoBase)
export default Escudo
