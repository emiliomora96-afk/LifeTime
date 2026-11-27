import type { CrestShape, EscudoData } from './types'
import Escudo from './Escudo'
import { identidadAuto } from './clubIdentity'

interface Props {
  name: string
  shape?: CrestShape // ya no se usa (se conserva para no tocar el resto de pantallas)
  primary: string
  secondary: string
  size?: number
  escudo?: EscudoData // el escudo guardado del club; si falta, se genera uno fijo con el nombre y los colores
}

// Escudo de un club. Los clubes de la IA (y las partidas antiguas) usan el escudo automático y fijo.
export default function Crest({ name, primary, secondary, size = 120, escudo }: Props) {
  const e = escudo ?? identidadAuto(name, [primary, secondary]).escudo
  return <Escudo escudo={e} size={Math.round(size * 1.1)} />
}
