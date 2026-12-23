import {
  ANCHORS,
  portraitUrl,
  LAYER_COUNTS,
  BEARD_ADJUST,
  CANVAS,
  DRAW_ORDER,
  HAIR_ADJUST,
  HAIR_COLORS,
  PIECE_SCALE,
  SIDEBURNS,
  type PieceLayer,
} from './config';
import type { PortraitSpec } from './generator';
import { bordeAuto, hexToRgb } from '../colorUtils';
import { formaDe, urlForma, urlSimbolo } from '../crestAssets';
import type { EscudoData } from '../types';

/** Uniforme del club con el que se tiñe la camiseta del retrato. */
export interface PortraitKit {
  estilo: 'lisa' | 'dos-colores' | 'rayas';
  color1: string;
  color2: string;
  /** Escudo del club: va en el pecho (a la derecha), junto a la L de Lifetime (a la izquierda). */
  escudo?: EscudoData;
}

// ---------- Carga de imágenes (con caché) ----------

const imageCache = new Map<string, Promise<HTMLImageElement>>();

function loadImage(url: string): Promise<HTMLImageElement> {
  let p = imageCache.get(url);
  if (!p) {
    p = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        // Se decodifica antes de usarla, así el primer dibujo no se queda esperando
        const done = typeof img.decode === 'function' ? img.decode().catch(() => undefined) : Promise.resolve();
        done.then(() => resolve(img));
      };
      img.onerror = () => {
        imageCache.delete(url); // si falló, el próximo intento vuelve a pedirla (antes quedaba el fallo guardado para siempre)
        reject(new Error(`No se pudo cargar ${url}`));
      };
      img.src = url;
    });
    imageCache.set(url, p);
  }
  return p;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

function urlFor(layer: 'base' | PieceLayer, index: number): string {
  if (layer === 'base') return portraitUrl(`base/tono${index + 1}.png`);
  return portraitUrl(`${layer}/${layer}_${pad2(index + 1)}.png`);
}

function newCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = CANVAS;
  c.height = CANVAS;
  return c;
}

// ---------- Color de pelo + canas ----------
// Tiñe el dibujo (castaño oscuro) al color pedido conservando líneas y brillos,
// y después lo mezcla hacia gris según las canas. Sirve para pelo y barba.

// OJO: los lienzos intermedios de 1024x1024 (4 MB cada uno) NO se guardan: había uno por jugador (pelo/barba con
// canas distintas) y agotaban la memoria de canvas del navegador; los retratos nuevos salían vacíos hasta recargar.
// Solo se guarda el retrato final, pequeño (ver portraitCache más abajo).
function release(c: HTMLCanvasElement): void {
  // En diferido: así ningún drawImage pendiente del mismo ciclo se queda leyendo un lienzo ya vaciado
  setTimeout(() => {
    c.width = 0;
    c.height = 0;
  }, 0);
}
const meanLumCache = new Map<string, number>();


// Contexto 2D "de trabajo": willReadFrequently => el lienzo vive en memoria normal (CPU) y no gasta memoria de la
// tarjeta gráfica, que es la que se agotaba y dejaba los lienzos grandes en blanco.
function ctx2d(c: HTMLCanvasElement): CanvasRenderingContext2D {
  return c.getContext('2d', { willReadFrequently: true })!;
}

// Lienzos de trabajo de 1024x1024 que se REUTILIZAN (siempre los mismos 4), en vez de crear y tirar varios por jugador.
// Es seguro porque cada retrato se compone de forma síncrona, sin ningún await entre usar uno y terminar con él.
const POOL: HTMLCanvasElement[] = [];
function scratch(i: number): HTMLCanvasElement {
  let c = POOL[i];
  if (!c || c.width !== CANVAS) {
    c = newCanvas();
    POOL[i] = c;
  } else {
    const x = ctx2d(c);
    x.globalCompositeOperation = 'source-over';
    x.globalAlpha = 1;
    x.clearRect(0, 0, CANVAS, CANVAS);
  }
  return c;
}

function recolor(
  img: HTMLImageElement,
  url: string,
  colorIndex: number,
  gray: number,
  c: HTMLCanvasElement, // lienzo de trabajo donde se deja el resultado
): HTMLCanvasElement {
  if (c.width !== img.naturalWidth || c.height !== img.naturalHeight) {
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
  }
  const ctx = ctx2d(c);
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, c.width, c.height);
  const d = data.data;

  // Luminancia media de ESTE dibujo (se calcula una sola vez por imagen).
  let mean = meanLumCache.get(url);
  if (mean === undefined) {
    let sum = 0;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 200) continue;
      sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      n++;
    }
    mean = n ? sum / n : 40;
    meanLumCache.set(url, mean);
  }

  const target = (HAIR_COLORS[colorIndex] ?? HAIR_COLORS[0]).rgb;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const f = Math.min(1.2, Math.max(0.2, Math.pow(lum / mean, 0.85)));
    let r = Math.min(255, target[0] * f);
    let g = Math.min(255, target[1] * f);
    let b = Math.min(255, target[2] * f);
    if (gray > 0.01) {
      const gv = Math.min(255, lum * 1.6 + 92); // gris claro que conserva líneas y mechones
      r += (gv - r) * gray;
      g += (gv - g) * gray;
      b += (gv - b) * gray;
    }
    d[i] = r;
    d[i + 1] = g;
    d[i + 2] = b;
  }
  ctx.putImageData(data, 0, 0);
  return c;
}

// ---------- Pelo ajustado (posición + patillas) ----------


/**
 * Devuelve el pelo ya teñido, colocado (HAIR_ADJUST) y con las patillas
 * acomodadas (SIDEBURNS) en un lienzo de 1024x1024. Se guarda en caché.
 */
function fittedHair(
  hairImg: HTMLImageElement,
  hairUrl: string,
  colorIndex: number,
  gray: number,
  baseImg: HTMLImageElement,
): HTMLCanvasElement {
  const H = HAIR_ADJUST;
  const S = SIDEBURNS;
  const src = recolor(hairImg, hairUrl, colorIndex, gray, scratch(0));

  // 1) Pelo completo, movido/escalado según HAIR_ADJUST.
  const placed = scratch(1);
  ctx2d(placed).drawImage(
    src,
    H.pivotX - H.pivotX * H.scale + H.dx,
    H.pivotY - H.pivotY * H.scale + H.dy,
    CANVAS * H.scale,
    CANVAS * H.scale,
  );

  if (!S.enabled) return placed;

  const out = scratch(2);
  const o = ctx2d(out);
  const half = CANVAS / 2;
  const lowH = CANVAS - S.fromY;

  // 2) Parte alta del pelo: tal cual.
  o.drawImage(placed, 0, 0, CANVAS, S.fromY, 0, 0, CANVAS, S.fromY);

  // 3) Parte baja (patillas): cada lado se aparta hacia afuera...
  const low = scratch(3);
  const l = ctx2d(low);
  l.drawImage(placed, 0, S.fromY, half, lowH, -S.shift, S.fromY, half, lowH);
  l.drawImage(placed, half, S.fromY, half, lowH, half + S.shift, S.fromY, half, lowH);
  // ...y se borra lo que caiga sobre la cara/cuello (la silueta de la base).
  l.globalCompositeOperation = 'destination-out';
  l.drawImage(baseImg, 0, S.fromY, CANVAS, lowH, 0, S.fromY, CANVAS, lowH);
  l.globalCompositeOperation = 'source-over';
  o.drawImage(low, 0, S.fromY, CANVAS, lowH, 0, S.fromY, CANVAS, lowH);

  return out;
}


// ---------- Chaqueta con los colores del club ----------
// La base trae una camiseta blanca sin mangas. Se detecta (píxeles grises/blancos del torso) y se tiñe con
// el uniforme conservando sombras y líneas. Las mangas largas se hacen tiñendo la piel que queda a los lados
// de la prenda (los brazos). Rayas: franjas verticales color1/color2.

const KIT = {
  fromY: 640, // desde aquí se busca la prenda
  sleeveFromY: 770, // desde aquí hay brazos (más arriba solo hay cuello)
  maxChroma: 26,
  lumRef: 238,
  lineLo: 90,
  lineSpan: 60,
  stripeX0: 150,
  stripeW: 110,
};
const kitCache = new Map<string, HTMLCanvasElement>();

function kitBase(img: HTMLImageElement, url: string, kit: PortraitKit): CanvasImageSource {
  const stripes = kit.estilo === 'rayas';
  const key = `${url}|${kit.estilo}|${kit.color1}|${stripes ? kit.color2 : ''}`;
  const hit = kitCache.get(key);
  if (hit) return hit;

  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = ctx2d(c);
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, c.width, c.height);
  const d = data.data;
  const w = c.width;
  const k = c.width / CANVAS; // por si la base no fuera de 1024
  const a1 = hexToRgb(kit.color1);
  const a2 = hexToRgb(kit.color2);
  const colorEn = (x: number) =>
    stripes && Math.floor((x / k - KIT.stripeX0) / KIT.stripeW) % 2 !== 0 ? a2 : a1;
  const lumAt = (i: number) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  const chromaAt = (i: number) => Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]);

  // 1) Mangas: piel que queda fuera de la prenda (a la izquierda del primer píxel de tela y a la derecha del último)
  const sleeve: number[] = [];
  for (let y = Math.floor(KIT.sleeveFromY * k); y < c.height; y++) {
    let xl = -1;
    let xr = -1;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (d[i + 3] > 0 && chromaAt(i) <= KIT.maxChroma && lumAt(i) >= 150) {
        if (xl < 0) xl = x;
        xr = x;
      }
    }
    if (xl < 0) continue;
    for (let x = 0; x < w; x++) {
      if (x >= xl && x <= xr) continue;
      const i = (y * w + x) * 4;
      if (d[i + 3] > 0 && chromaAt(i) > KIT.maxChroma) sleeve.push(i);
    }
  }
  if (sleeve.length) {
    // Luz de la piel (percentil 75) como referencia: así las sombras del brazo se conservan en cualquier tono
    const lums = sleeve.map(lumAt).sort((p, q) => p - q);
    const ref = Math.max(1, lums[Math.floor(lums.length * 0.75)]);
    for (const i of sleeve) {
      const f = Math.min(1.05, lumAt(i) / ref);
      const col = colorEn((i / 4) % w);
      d[i] = Math.min(255, col[0] * f);
      d[i + 1] = Math.min(255, col[1] * f);
      d[i + 2] = Math.min(255, col[2] * f);
    }
  }

  // 2) Cuerpo: la camiseta blanca pasa al color del club
  for (let y = Math.floor(KIT.fromY * k); y < c.height; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (d[i + 3] === 0) continue;
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      if (Math.max(r, g, b) - Math.min(r, g, b) > KIT.maxChroma) continue; // piel u otros colores
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const mix = Math.min(1, Math.max(0, (lum - KIT.lineLo) / KIT.lineSpan)); // las líneas oscuras no se tocan
      if (mix <= 0) continue;
      const f = Math.min(1.05, lum / KIT.lumRef);
      const col = colorEn(x);
      d[i] = r + (Math.min(255, col[0] * f) - r) * mix;
      d[i + 1] = g + (Math.min(255, col[1] * f) - g) * mix;
      d[i + 2] = b + (Math.min(255, col[2] * f) - b) * mix;
    }
  }
  ctx.putImageData(data, 0, 0);
  // Si el lienzo salió vacío (el navegador no pudo darle memoria), NO se guarda: se usa la base sin teñir
  if (ctx.getImageData(Math.floor(c.width / 2), Math.floor(c.height * 0.9), 1, 1).data[3] === 0) {
    release(c);
    return img;
  }
  // Máximo 6 camisetas guardadas (5 tonos de piel + 1 de margen); la más antigua se libera
  while (kitCache.size >= 6) {
    const oldest = kitCache.keys().next().value as string;
    release(kitCache.get(oldest)!);
    kitCache.delete(oldest);
  }
  kitCache.set(key, c);
  return c;
}

// ---------- Escudo del club y L de Lifetime en el pecho ----------

// Posición en el lienzo de 1024: la L de Lifetime a la izquierda del pecho y el escudo del club a la derecha
const PECHO = {
  marca: { cx: 300, cy: 938, size: 112 },
  escudo: { cx: 724, cy: 938, size: 140 },
};
const CREST_PX = 256; // resolución del escudo ya compuesto (se guarda en caché)
const crestCache = new Map<string, HTMLCanvasElement>();

// Pinta una imagen blanca con alfa (máscara) del color pedido, ajustada al cuadrado (como mask-size: contain)
function maskColor(img: HTMLImageElement, color: string, box: number, x = 0, y = 0, out?: CanvasRenderingContext2D) {
  const t = document.createElement('canvas');
  t.width = box;
  t.height = box;
  const tc = t.getContext('2d')!;
  const s = Math.min(box / img.naturalWidth, box / img.naturalHeight);
  const w = img.naturalWidth * s;
  const h = img.naturalHeight * s;
  tc.drawImage(img, (box - w) / 2, (box - h) / 2, w, h);
  tc.globalCompositeOperation = 'source-in';
  tc.fillStyle = color;
  tc.fillRect(0, 0, box, box);
  if (out) out.drawImage(t, x, y);
  return t;
}

async function loadCrest(e: EscudoData): Promise<HTMLCanvasElement | null> {
  const key = [e.forma, e.simbolo, e.colorFondo, e.colorSimbolo, e.colorBorde ?? ''].join('|');
  const hit = crestCache.get(key);
  if (hit) return hit;
  try {
    const [fRel, fLin, sRel, sLin] = await Promise.all([
      loadImage(urlForma(e.forma, 'relleno')),
      loadImage(urlForma(e.forma, 'lineas')),
      loadImage(urlSimbolo(e.simbolo, 'relleno')),
      loadImage(urlSimbolo(e.simbolo, 'lineas')),
    ]);
    const forma = formaDe(e.forma);
    const lado = Math.min(0.56, forma.d * 0.6); // igual que Escudo.tsx
    const box = CREST_PX;
    const c = document.createElement('canvas');
    c.width = box;
    c.height = box;
    const ctx = c.getContext('2d')!;
    maskColor(fRel, e.colorFondo, box, 0, 0, ctx);
    maskColor(fLin, e.colorBorde ?? bordeAuto(e.colorFondo), box, 0, 0, ctx);
    const sb = Math.round(lado * box);
    const sx = Math.round((forma.cx - lado / 2) * box);
    const sy = Math.round((forma.cy - lado / 2) * box);
    maskColor(sRel, e.colorSimbolo, sb, sx, sy, ctx);
    maskColor(sLin, bordeAuto(e.colorSimbolo), sb, sx, sy, ctx);
    crestCache.set(key, c);
    return c;
  } catch (err) {
    console.warn(err);
    return null;
  }
}

// La "L" de Lifetime (misma que MarcaLifetime en Camiseta.tsx, viewBox 40 x 46)
const L_ESCUDO = new Path2D('M4 3h32v22c0 10-9 16-16 19C13 41 4 35 4 25Z');
const L_LETRA = new Path2D('M14.5 11h5v18h10v5h-15Z');

function drawMarcaLifetime(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number) {
  const s = size / 46; // el alto manda
  ctx.save();
  ctx.translate(cx - 20 * s, cy - 23 * s);
  ctx.scale(s, s);
  ctx.fillStyle = '#12203f';
  ctx.fill(L_ESCUDO);
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#e5b93c';
  ctx.stroke(L_ESCUDO);
  ctx.fillStyle = '#fbd157';
  ctx.fill(L_LETRA);
  ctx.restore();
}

// ---------- Dibujo ----------

function indexFor(spec: PortraitSpec, layer: 'base' | PieceLayer): number | null {
  switch (layer) {
    case 'base': return spec.skin;
    case 'ojos': return spec.eyes;
    case 'nariz': return spec.nose;
    case 'boca': return spec.mouth;
    case 'pelo': return spec.hair;
    case 'barba': return spec.beard;
    case 'arrugas': return spec.wrinkles;
  }
}

/**
 * Dibuja el retrato en un canvas ya creado.
 * @param size  lado del cuadrado en píxeles reales del canvas
 */
async function renderLayers(
  ctx: CanvasRenderingContext2D,
  spec: PortraitSpec,
  size: number,
  kit?: PortraitKit,
): Promise<boolean> {
  const k = size / CANVAS;

  // Cargamos todo en paralelo; si una capa opcional falta, se omite sin romper.
  const jobs = DRAW_ORDER.map(async (layer) => {
    const index = indexFor(spec, layer);
    if (index === null) return null;
    const url = urlFor(layer, index);
    try {
      return { layer, index, url, img: await loadImage(url) };
    } catch (e) {
      console.warn(e);
      return null;
    }
  });
  const loaded = await Promise.all(jobs);
  const base = loaded.find((it) => it && it.layer === 'base');
  if (!base) {
    // Sin la base no hay retrato (no se guarda en caché: se reintentará)
    return false;
  }
  const crest = kit?.escudo ? await loadCrest(kit.escudo) : null;

  ctx.clearRect(0, 0, size, size);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  for (const item of loaded) {
    if (!item) continue;
    const { layer, index, url, img } = item;

    if (layer === 'ojos' || layer === 'nariz' || layer === 'boca') {
      // Pieza recortada: se escala al ancho configurado y se centra en (cx, cy).
      const a = ANCHORS[layer];
      const w = a.width * (PIECE_SCALE[layer]?.[index] ?? 1) * k;
      const h = (img.naturalHeight / img.naturalWidth) * w;
      // Con barba, la boca baja un poco para quedar en el hueco del bigote.
      const extraY = layer === 'boca' && spec.beard !== null ? BEARD_ADJUST.mouthDy : 0;
      ctx.drawImage(img, a.cx * k - w / 2, (a.cy + extraY) * k - h / 2, w, h);
    } else if (layer === 'pelo') {
      const fitted = fittedHair(img, url, spec.hairColor, spec.hairGray, base.img);
      ctx.drawImage(fitted, 0, 0, size, size);
    } else if (layer === 'barba') {
      // Barba comprimida en vertical con la barbilla fija (bigote lejos de la nariz).
      const B = BEARD_ADJUST;
      const top = (B.anchorY - B.anchorY * B.scaleY + B.dy) * k;
      const tinted = recolor(img, url, spec.hairColor, spec.hairGray, scratch(0));
      ctx.drawImage(tinted, 0, 0, tinted.width, tinted.height, 0, top, size, size * B.scaleY);
    } else if (layer === 'arrugas') {
      ctx.globalAlpha = spec.wrinkleAlpha;
      ctx.drawImage(img, 0, 0, size, size);
      ctx.globalAlpha = 1;
    } else {
      // base: lienzo completo (con la camiseta del club si el jugador pertenece a él)
      ctx.drawImage(kit ? kitBase(img, url, kit) : img, 0, 0, size, size);
      if (kit) {
        // La L de Lifetime a la izquierda del pecho y el escudo del club a la derecha
        if (crest) {
          const E = PECHO.escudo;
          ctx.drawImage(crest, (E.cx - E.size / 2) * k, (E.cy - E.size / 2) * k, E.size * k, E.size * k);
        }
        drawMarcaLifetime(ctx, PECHO.marca.cx * k, PECHO.marca.cy * k, PECHO.marca.size * k);
      }
    }
  }
  return true;
}

// ---------- Caché del retrato FINAL (pequeño) ----------
// Al volver a una pestaña (Plantilla, Mercado...) el retrato se pinta al instante desde aquí, sin volver a
// cargar ni recomponer capas. Tiene tope de memoria: lo más antiguo se libera.

const portraitCache = new Map<string, HTMLCanvasElement>();
let portraitBytes = 0;
const PORTRAIT_MAX_BYTES = 48 * 1024 * 1024;
const pendingPortraits = new Map<string, Promise<HTMLCanvasElement | null>>();

function portraitKey(spec: PortraitSpec, size: number, kit?: PortraitKit): string {
  return `${size}|${JSON.stringify(spec)}|${kit ? JSON.stringify(kit) : ''}`;
}

function cacheGet(key: string): HTMLCanvasElement | null {
  const c = portraitCache.get(key);
  if (!c) return null;
  portraitCache.delete(key);
  if (c.width === 0) {
    return null; // ya liberado: se descarta
  }
  portraitCache.set(key, c); // lo usado recientemente pasa al final
  return c;
}

function cachePut(key: string, c: HTMLCanvasElement): void {
  portraitCache.set(key, c);
  portraitBytes += c.width * c.height * 4;
  while (portraitBytes > PORTRAIT_MAX_BYTES && portraitCache.size > 1) {
    const oldestKey = portraitCache.keys().next().value as string;
    const old = portraitCache.get(oldestKey)!;
    portraitBytes -= old.width * old.height * 4;
    portraitCache.delete(oldestKey);
    release(old);
  }
}

// Comprobación barata: ¿el lienzo salió realmente pintado? (cuerpo y cara siempre son opacos en la base)
function hasPixels(ctx: CanvasRenderingContext2D, size: number): boolean {
  try {
    for (const fy of [0.9, 0.6, 0.4]) {
      if (ctx.getImageData(Math.floor(size / 2), Math.floor(size * fy), 1, 1).data[3] > 0) return true;
    }
    return false;
  } catch {
    return true;
  }
}

/** Pinta el retrato desde la caché al instante (síncrono). Devuelve false si todavía no está. */
export function drawPortraitCached(
  ctx: CanvasRenderingContext2D,
  spec: PortraitSpec,
  size: number,
  kit?: PortraitKit,
): boolean {
  const c = cacheGet(portraitKey(spec, size, kit));
  if (!c) return false;
  ctx.clearRect(0, 0, size, size);
  ctx.drawImage(c, 0, 0, size, size);
  return true;
}

/**
 * Dibuja el retrato en un canvas ya creado.
 * @param size  lado del cuadrado en píxeles reales del canvas
 * @param alive  si devuelve false, no se pinta nada (el componente ya se desmontó o cambió de tamaño)
 * @returns true si se pintó el retrato; false si hubo que dibujar la silueta (conviene reintentar)
 */
export async function drawPortrait(
  ctx: CanvasRenderingContext2D,
  spec: PortraitSpec,
  size: number = CANVAS,
  kit?: PortraitKit,
  alive: () => boolean = () => true,
): Promise<boolean> {
  const key = portraitKey(spec, size, kit);
  let p = pendingPortraits.get(key);
  if (!p) {
    p = (async () => {
      const off = document.createElement('canvas');
      off.width = size;
      off.height = size;
      const octx = ctx2d(off);
      let ok = await renderLayers(octx, spec, size, kit);
      if (ok && !hasPixels(octx, size)) {
        // Salió en blanco: se vacían las camisetas guardadas y se compone otra vez
        for (const v of kitCache.values()) release(v);
        kitCache.clear();
        octx.clearRect(0, 0, size, size);
        ok = (await renderLayers(octx, spec, size, kit)) && hasPixels(octx, size);
      }
      if (!ok) {
        console.warn('[retratos] no se pudo componer el retrato, se reintentará');
        release(off);
        return null;
      }
      cachePut(key, off);
      return off;
    })().finally(() => pendingPortraits.delete(key));
    pendingPortraits.set(key, p);
  }
  const off = await p.catch((e) => {
    console.warn('[retratos] error al componer el retrato', e);
    return null;
  });
  if (!alive()) return true;
  if (!off || off.width === 0) {
    // Último recurso: se compone directamente sobre el lienzo visible (como hacía antes)
    try {
      if (await renderLayers(ctx, spec, size, kit)) return true;
    } catch (e) {
      console.warn('[retratos] error al dibujar directo', e);
    }
    if (alive()) drawFallback(ctx, size);
    return false;
  }
  ctx.clearRect(0, 0, size, size);
  ctx.drawImage(off, 0, 0, size, size);
  return true;
}

/** Precarga todas las capas de un retrato (útil antes de mostrar una lista larga). */
export async function preloadPortrait(spec: PortraitSpec): Promise<void> {
  await Promise.all(
    DRAW_ORDER.map((layer) => {
      const index = indexFor(spec, layer);
      return index === null ? null : loadImage(urlFor(layer, index)).catch(() => null);
    }),
  );
}

/** Silueta de emergencia (si no cargó la imagen base). */
function drawFallback(ctx: CanvasRenderingContext2D, size: number): void {
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.arc(size / 2, size * 0.38, size * 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(size / 2, size * 0.88, size * 0.34, size * 0.3, 0, Math.PI, 0);
  ctx.fill();
}

/** Precarga todas las imágenes (se hace una vez, al abrir la app) para que las caras salgan al instante. */
export function warmPortraitAssets(): void {
  const layers: Array<'base' | PieceLayer> = ['base', 'ojos', 'nariz', 'boca', 'pelo', 'barba', 'arrugas'];
  for (const layer of layers) {
    const n = LAYER_COUNTS[layer];
    for (let i = 0; i < n; i++) void loadImage(urlFor(layer, i)).catch(() => undefined);
  }
}
if (typeof window !== 'undefined') setTimeout(warmPortraitAssets, 0);
