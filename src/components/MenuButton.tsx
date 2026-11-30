import type { ButtonHTMLAttributes, ReactNode } from 'react'
import navyUp from '../assets/menu/btn-normal.webp'
import navyDown from '../assets/menu/btn-pressed.webp'
import goldUp from '../assets/menu/btn-gold-normal.webp'
import goldDown from '../assets/menu/btn-gold-pressed.webp'
import offImg from '../assets/menu/btn-disabled.webp'

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** navy = acción normal · gold = acción principal */
  variant?: 'navy' | 'gold'
  /** Icono a la izquierda (<img> o <svg>) */
  icon?: ReactNode
  /** Se ve apagado pero sigue recibiendo el toque (para avisar "próximamente") */
  soft?: boolean
}

// Botón del menú principal: imagen de fondo (normal / presionado / apagado) + icono + texto hecho con código.
export default function MenuButton({ variant = 'navy', icon, soft = false, className, children, type = 'button', ...rest }: Props) {
  const off = soft || !!rest.disabled
  const up = variant === 'gold' ? goldUp : navyUp
  const down = variant === 'gold' ? goldDown : navyDown
  const cls = ['lm-btn', `lm-btn--${variant}`, off ? 'lm-btn--off' : '', className ?? ''].filter(Boolean).join(' ')
  return (
    <button type={type} className={cls} aria-disabled={soft || undefined} {...rest}>
      <img className="lm-btn-img" src={off ? offImg : up} width={534} height={118} alt="" draggable={false} />
      {!off && <img className="lm-btn-img lm-btn-img--down" src={down} width={534} height={118} alt="" draggable={false} />}
      {icon ? (
        <span className="lm-btn-icon" aria-hidden="true">
          {icon}
        </span>
      ) : null}
      <span className="lm-btn-label">{children}</span>
    </button>
  )
}
