/* Utilidades de color para escudos y uniformes (sin dependencias). */

export function hexToRgb(hex: string): [number, number, number] {
  let h = hex.trim().replace('#', '')
  if (h.length === 3) h = h.split('').map((c) => c + c).join('')
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return [128, 128, 128]
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
}

export function rgbToHex(r: number, g: number, b: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')
  return `#${c(r)}${c(g)}${c(b)}`
}

// Luminancia relativa (0 negro, 1 blanco), como en WCAG
export function luminancia(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

// Contraste entre dos colores: 1 (iguales) a 21 (blanco y negro)
export function contraste(a: string, b: string): number {
  const la = luminancia(a)
  const lb = luminancia(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

// Mezcla dos colores: t = 0 devuelve a, t = 1 devuelve b
export function mezclar(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(a)
  const [r2, g2, b2] = hexToRgb(b)
  return rgbToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t)
}

// Borde automático: el mismo color oscurecido (x 0.45). Si el color ya es casi negro, se aclara para que se vea.
export function bordeAuto(hex: string): string {
  if (luminancia(hex) < 0.04) return mezclar(hex, '#ffffff', 0.5)
  const [r, g, b] = hexToRgb(hex)
  return rgbToHex(r * 0.45, g * 0.45, b * 0.45)
}

// Blanco o casi negro, el que más contraste dé con el fondo
export function mejorContraste(fondo: string): string {
  return contraste(fondo, '#ffffff') >= contraste(fondo, '#111827') ? '#ffffff' : '#111827'
}

// Mínimo de contraste para que un símbolo se distinga de su fondo
export const CONTRASTE_MIN = 2

// Acerca un color al blanco o al negro hasta que se distinga del fondo (conserva el tono si puede)
export function ajustarContraste(color: string, fondo: string, minimo = CONTRASTE_MIN + 0.3): string {
  if (contraste(color, fondo) >= minimo) return color
  const objetivo = mejorContraste(fondo)
  for (let t = 0.1; t <= 1.0001; t += 0.1) {
    const c = mezclar(color, objetivo, t)
    if (contraste(c, fondo) >= minimo) return c
  }
  return objetivo
}
