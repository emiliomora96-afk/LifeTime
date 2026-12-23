import { useEffect, useRef } from 'react'
import './champions.css'
import { INTRO_H, INTRO_MS, INTRO_W, drawIntro } from './clDraw'
import trophySrc from './assets/trophies/champions.png'

// La copa se carga y decodifica UNA vez, al abrir la app (este módulo entra con la pantalla de parada),
// así cuando sale la intro ya está lista y no hay que esperar a la red ni al decodificado.
const TROPHY = new Image()
TROPHY.src = trophySrc
const trophyReady: Promise<void> =
  typeof TROPHY.decode === 'function' ? TROPHY.decode().catch(() => undefined) : Promise.resolve()

// Los primeros instantes de la animación son casi todo oscuridad (copa en silueta negra): se saltan
// para que la copa se vea enseguida. La intro dura así ~3,9 s en lugar de 5.
const SKIP_MS = 1100

/* Animación de inicio de la Lifetime Champions League (5 s):
   focos que se encienden y el trofeo en silueta · zoom lento con destellos · aparece el nombre.
   Solo dibuja; al terminar llama a onDone. */
interface Props {
  title: string
  onDone: () => void
}

export default function ChampionsIntro({ title, onDone }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const done = useRef(onDone)
  done.current = onDone

  useEffect(() => {
    const cv = canvas.current
    const ctx = cv?.getContext('2d')
    if (!cv || !ctx) {
      done.current()
      return
    }
    // Resolución interna fija 320x427 (por devicePixelRatio); la página solo la escala con CSS
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    cv.width = Math.round(INTRO_W * dpr)
    cv.height = Math.round(INTRO_H * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    let raf = 0
    let cancelled = false
    let finished = false
    let t0 = -1

    const frame = (now: number) => {
      if (cancelled) return
      if (t0 < 0) t0 = now
      const ms = now - t0 + SKIP_MS
      drawIntro(ctx, INTRO_W, INTRO_H, ms, title, TROPHY)
      if (ms >= INTRO_MS) {
        if (!finished) {
          finished = true
          done.current()
        }
        return
      }
      raf = requestAnimationFrame(frame)
    }
    // Arranca ya si la copa está lista; si no, espera como máximo 600 ms (después se usa la copa dibujada)
    const start = () => {
      if (!cancelled && !raf) raf = requestAnimationFrame(frame)
    }
    if (TROPHY.complete && TROPHY.naturalWidth > 0) start()
    else {
      void Promise.race([trophyReady, new Promise<void>((r) => setTimeout(r, 600))]).then(start)
    }

    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
    }
  }, [title])

  return (
    <div className="cl-intro" role="img" aria-label={title}>
      <canvas ref={canvas} className="cl-canvas" />
    </div>
  )
}
