// Iconos de línea para los botones de las pantallas de Club y Carrera (siguen el estilo de los iconos dorados).
// Usan currentColor: el color lo pone el botón (dorado sobre azul, azul oscuro sobre dorado).
// Si más adelante tienes iconos hechos con IA, cámbialos por <img> en MainMenu.tsx.
import type { SVGProps } from 'react'

function Svg(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth={3}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    />
  )
}

export const IconPlay = () => (
  <Svg>
    <path d="M17 11.5v25a1.5 1.5 0 0 0 2.3 1.3l19.5-12.5a1.5 1.5 0 0 0 0-2.6L19.3 10.2A1.5 1.5 0 0 0 17 11.5Z" />
  </Svg>
)

export const IconPlus = () => (
  <Svg>
    <circle cx="24" cy="24" r="17" />
    <path d="M24 16v16M16 24h16" />
  </Svg>
)

export const IconCheck = () => (
  <Svg>
    <path d="M10 25.5 19.5 35 38 13" />
  </Svg>
)

export const IconBack = () => (
  <Svg>
    <path d="M16 12 8 20l8 8" />
    <path d="M8 20h18a10 10 0 0 1 0 20h-6" />
  </Svg>
)
