import { useEffect, useMemo, useRef } from 'react';
import { generatePortraitSpec } from './generator';
import { drawPortrait, drawPortraitCached, type PortraitKit } from './renderer';

export interface PlayerPortraitProps {
  /** id o nombre estable del jugador: el mismo valor da siempre la misma cara. */
  seed: string | number;
  nationality: string;
  age: number;
  /** Lado en píxeles CSS (por defecto 160). */
  size?: number;
  className?: string;
  /** Uniforme del club: si se pasa, la camiseta del retrato se tiñe con sus colores. */
  kit?: PortraitKit;
}

const MAX_REINTENTOS = 4;

export function PlayerPortrait({ seed, nationality, age, size = 160, className, kit }: PlayerPortraitProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const spec = useMemo(() => generatePortraitSpec(seed, nationality, age), [seed, nationality, age]);
  // El kit llega como objeto nuevo en cada render: se compara por contenido para no redibujar de más
  const kitKey = kit ? JSON.stringify(kit) : '';
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const kitStable = useMemo(() => kit, [kitKey]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let intento = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const px = Math.round(size * dpr);
    canvas.width = px;
    canvas.height = px;
    // Lienzo en memoria normal (CPU): los de la tarjeta gráfica tienen un tope y, al cambiar de pestaña, los
    // que ya no se ven tardan en liberarse; los nuevos se quedaban en blanco.
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    // Al salir de la pestaña (o cambiar de tamaño) se libera su memoria al instante
    const liberar = () => {
      canvas.width = 0;
      canvas.height = 0;
    };

    // Si ya se dibujó antes (p. ej. al volver a la pestaña), sale al instante de la caché
    if (drawPortraitCached(ctx, spec, px, kitStable)) {
      return () => {
        cancelled = true;
        liberar();
      };
    }

    const dibujar = () => {
      drawPortrait(ctx, spec, px, kitStable, () => !cancelled)
        .then((ok) => {
          // Si no se pudo (imagen que falló o navegador con poca memoria), se reintenta en un momento
          if (!ok && !cancelled && intento < MAX_REINTENTOS) {
            intento++;
            timer = setTimeout(dibujar, 400 * intento);
          }
        })
        .catch((e) => {
          if (!cancelled) console.error(e);
        });
    };
    dibujar();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      liberar();
    };
  }, [spec, size, kitStable]);

  return (
    <canvas
      ref={canvasRef}
      className={className}
      style={{ width: size, height: size }}
      role="img"
      aria-label="Retrato del jugador"
    />
  );
}
