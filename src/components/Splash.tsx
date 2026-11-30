import { useEffect, useState } from 'react'
import './Splash.css'
import emnLogo from '../assets/splash/emn.webp'
import lifetimeLogo from '../assets/splash/lifetime.webp'

interface Props {
  onDone: () => void
}

const SECONDS = 4 // lo que dura cada pantalla

// Al abrir la app: EMN Interactive (4 s) → logo de Lifetime (4 s) → menú. Un toque salta a la siguiente.
export default function Splash({ onDone }: Props) {
  const [step, setStep] = useState<0 | 1>(0)

  function next() {
    if (step === 0) setStep(1)
    else onDone()
  }

  useEffect(() => {
    const t = setTimeout(next, SECONDS * 1000)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') next()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step])

  return (
    <div className="sp" onPointerDown={next} role="presentation">
      {step === 0 ? (
        <div className="sp-scene" key="emn" style={{ animationDuration: `${SECONDS}s` }}>
          <div className="sp-zoom" style={{ animationDuration: `${SECONDS}s` }}>
            <img className="sp-emn" src={emnLogo} alt="EMN" draggable={false} />
            <p className="sp-studio">Interactive</p>
          </div>
        </div>
      ) : (
        <div className="sp-scene" key="lifetime" style={{ animationDuration: `${SECONDS}s` }}>
          <div className="sp-zoom" style={{ animationDuration: `${SECONDS}s` }}>
            <img className="sp-lifetime" src={lifetimeLogo} alt="Lifetime" draggable={false} />
          </div>
        </div>
      )}
    </div>
  )
}
