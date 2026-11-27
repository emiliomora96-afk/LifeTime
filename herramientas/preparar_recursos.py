"""
Lifetime - prepara las capas de escudos, simbolos y camiseta.
Uso (opcional, los PNG ya vienen generados en el zip):
  python preparar_recursos.py  <carpeta_escudos> <carpeta_simbolos> <camiseta.png> <salida_public>
Cada imagen se separa en:
  *_relleno.png : silueta completa (canal alfa), blanca
  *_lineas.png  : solo los pixeles oscuros (bordes y detalles), blancos con alfa
La camiseta ademas genera camiseta_sombra.png (sombras suaves, negro con alfa).
"""
import sys, os, json, glob
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

def capas(im):
    a = np.array(im.convert('RGBA')).astype(float)
    lum = a[..., :3].mean(2)
    alfa = a[..., 3] / 255.0
    lineas = alfa * (1 - np.clip((lum - 90) / (230 - 90), 0, 1))
    return alfa, lineas

def blanco(alfa, size=None, lado=None):
    h, w = alfa.shape
    rgba = np.zeros((h, w, 4), np.uint8); rgba[..., :3] = 255
    rgba[..., 3] = np.clip(alfa * 255, 0, 255).astype(np.uint8)
    return Image.fromarray(rgba, 'RGBA')

def recortar_cuadrado(imgs, lado):
    """recorta al contenido de la primera capa, escala y centra en lienzo cuadrado"""
    bb = imgs[0].split()[3].point(lambda v: 255 if v > 8 else 0).getbbox()
    out = []
    w, h = bb[2] - bb[0], bb[3] - bb[1]
    k = lado / max(w, h)
    nw, nh = max(1, round(w * k)), max(1, round(h * k))
    for im in imgs:
        c = im.crop(bb).resize((nw, nh), Image.LANCZOS)
        lienzo = Image.new('RGBA', (lado, lado), (255, 255, 255, 0))
        lienzo.paste(c, ((lado - nw) // 2, (lado - nh) // 2))
        out.append(lienzo)
    return out

def circulo_inscrito(alfa_img):
    m = np.array(alfa_img.split()[3]) > 128
    d = ndi.distance_transform_edt(m)
    y, x = np.unravel_index(np.argmax(d), d.shape)
    n = m.shape[0]
    return round(x / n, 4), round(y / n, 4), round(2 * d.max() / n, 4)

def procesar(carpeta, destino, lado, nombre_prefijo):
    meta = []
    for f in sorted(glob.glob(os.path.join(carpeta, '*.png'))):
        base = os.path.splitext(os.path.basename(f))[0]
        ident = base.split('_', 1)[1] if '_' in base else base
        alfa, lin = capas(Image.open(f))
        r, l = recortar_cuadrado([blanco(alfa), blanco(lin)], lado)
        r.save(os.path.join(destino, f'{ident}_relleno.png'), optimize=True)
        l.save(os.path.join(destino, f'{ident}_lineas.png'), optimize=True)
        item = {'id': ident}
        if nombre_prefijo == 'escudo':
            cx, cy, d = circulo_inscrito(r)
            item.update(cx=cx, cy=cy, d=d)
        meta.append(item)
    return meta

def camiseta(ruta, destino, escala=0.7):
    a = np.array(Image.open(ruta).convert('RGB')).astype(float)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    fondo = np.clip((g - np.maximum(r, b) - 40) / (190 - 40), 0, 1)   # croma verde
    alfa = 1 - fondo
    spill = np.clip(g - np.maximum(r, b), 0, None)
    a[..., 1] = g - spill * 0.9
    lum = a.mean(2)
    lineas = alfa * np.clip(1 - (lum - 80) / (190 - 80), 0, 1)
    sombra = alfa * np.clip((255 - lum) / 255.0, 0, 1) * (1 - np.clip(lineas * 1.5, 0, 1))
    sombra = np.where(lum > 244, 0, sombra)
    bb = Image.fromarray((alfa * 255).astype(np.uint8)).point(lambda v: 255 if v > 20 else 0).getbbox()
    bb = (bb[0] - 6, bb[1] - 6, bb[2] + 6, bb[3] + 6)
    def guarda(capa, nombre, negro=False):
        h, w = capa.shape
        rgba = np.zeros((h, w, 4), np.uint8)
        rgba[..., :3] = 0 if negro else 255
        rgba[..., 3] = np.clip(capa * 255, 0, 255).astype(np.uint8)
        im = Image.fromarray(rgba, 'RGBA').crop(bb)
        im = im.resize((round(im.width * escala), round(im.height * escala)), Image.LANCZOS)
        im.save(os.path.join(destino, nombre), optimize=True)
        return im.size
    s = guarda(alfa, 'camiseta_relleno.png')
    guarda(lineas, 'camiseta_lineas.png')
    guarda(sombra, 'camiseta_sombra.png', negro=True)
    return {'recorte': bb, 'ancho': s[0], 'alto': s[1]}

if __name__ == '__main__':
    esc, sim, cam, pub = sys.argv[1:5]
    for sub in ('escudos', 'simbolos', 'camiseta'):
        os.makedirs(os.path.join(pub, sub), exist_ok=True)
    print(json.dumps({
        'escudos': procesar(esc, os.path.join(pub, 'escudos'), 340, 'escudo'),
        'simbolos': procesar(sim, os.path.join(pub, 'simbolos'), 300, 'simbolo'),
        'camiseta': camiseta(cam, os.path.join(pub, 'camiseta')),
    }, indent=1))
