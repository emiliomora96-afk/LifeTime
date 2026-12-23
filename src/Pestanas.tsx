import type { ReactNode } from 'react'
import './parada.css'

// Todo seguido, uno debajo del otro: se recorre bajando la pantalla
export default function Pestanas({ items, barra }: { items: { id: string; label: string; node: ReactNode }[]; barra: ReactNode }) {
  return (
    <div className="parada">
      {barra}
      {items.map((i) => (
        <div key={i.id}>{i.node}</div>
      ))}
    </div>
  )
}
