"""Arma los personajes a partir de sus hojas y genera src/cast.js (una sola imagen WebP + coordenadas).

Uso: python3 juego/arte/personajes.py gemelas.png hijas.png otoosan.webp [vista_previa.png]
Necesita Pillow, numpy y scipy. Las hojas de gemelas e hijas son de 4 columnas x 6 filas:
frente, espalda y perfil de la lavanda, y lo mismo de la cobriza.

Cuadros por personaje: f = frente, b = espalda, s = perfil mirando a la derecha.
  f0 b0 s0 quieta · f1 f2 b1 b2 s1 s2 pasos · s3 paso intermedio de s2 · fz ojos cerrados
El cuerpo sale siempre del mismo cuadro y solo cambian las piernas: así la ropa y la cola no parpadean al caminar.
"""
import base64, io, json, pathlib, sys
import numpy as np
from PIL import Image
from scipy import ndimage

W, H, AX, AY = 460, 400, 230, 385  # lienzo de trabajo con los pies siempre en (AX, AY)

def load(path, low, high):
    px = np.array(Image.open(path).convert('RGBA')).astype(np.float32)
    px[..., 3] = np.clip((px[..., 3] - low) / (high - low), 0, 1) * 255  # quita el halo borroso
    return px

def place(piece, side):
    """Centra la figura por la cabeza (o por los pies, de perfil) y apoya los pies en AY."""
    solid = piece[..., 3] > 128
    labels, _ = ndimage.label(ndimage.binary_dilation(solid, iterations=2))
    main = labels == np.bincount(labels[labels > 0]).argmax()
    piece = piece.copy(); piece[~main, 3] = 0; solid &= main
    rows, cols = np.nonzero(solid); top, bottom = rows.min(), rows.max() + 1; tall = bottom - top
    zone = cols[rows > bottom - tall * .06] if side else cols[rows < top + tall * .35]
    cx = round((zone.min() + zone.max()) / 2)
    out = np.zeros((H, W, 4), np.float32)
    y0, x0 = AY - tall, AX - cx + cols.min()
    out[y0:AY, x0:x0 + cols.max() + 1 - cols.min()] = piece[top:bottom, cols.min():cols.max() + 1]
    return out

def warp(a, fn):
    """Reubica píxeles: fn(x, y) dice de dónde sale cada uno."""
    y, x = np.mgrid[0:H, 0:W].astype(np.float32); sx, sy = fn(x, y)
    pre = a.copy(); pre[..., :3] *= pre[..., 3:] / 255
    out = np.stack([ndimage.map_coordinates(pre[..., c], [sy, sx], order=1, mode='constant') for c in range(4)], -1)
    out[..., :3] = np.where(out[..., 3:] > 1, out[..., :3] * 255 / np.maximum(out[..., 3:], 1), 0)
    return np.clip(out, 0, 255)

def over(top, bottom):
    a, b = top[..., 3:] / 255, bottom[..., 3:] / 255; o = a + b * (1 - a)
    return np.concatenate([np.where(o > 0, (top[..., :3] * a + bottom[..., :3] * b * (1 - a)) / np.maximum(o, 1e-6), 0), o * 255], -1)

def split(a, y): body, legs = a.copy(), a.copy(); body[y:, :, 3] = 0; legs[:y, :, 3] = 0; return body, legs

def halves(left, right): out = left.copy(); out[:, AX:] = right[:, AX:]; return out

def stand(a, b, hem):
    """a tiene el pie derecho apoyado y b el izquierdo. Devuelve quieta, paso 1 y paso 2 con el mismo cuerpo."""
    body, la = split(a, hem); _, lb = split(b, hem)
    return [over(body, l) for l in (halves(lb, la), la, lb)]

def passing(a, hem, shift, legs=85):
    """Paso intermedio de perfil: acerca cada pierna al centro sin deformar el pie. La cola queda lejos y no se toca."""
    body, low = split(a, hem); rest, rear, front = low.copy(), low.copy(), low.copy()
    y, x = np.mgrid[0:H, 0:W]; leg = x > AX - 38 - (legs - 38) * np.clip((y - hem) / (AY - hem) * 2.2, 0, 1)  # la pierna se abre hacia abajo
    rest[leg, 3] = 0; rear[~leg, 3] = 0; rear[:, AX:, 3] = 0; front[:, :AX, 3] = 0
    lean = lambda leg, d: warp(leg, lambda x, y: (x - d * np.clip((y - hem) / (AY - 25 - hem), 0, 1), y))
    return over(body, over(lean(front, -shift), over(lean(rear, shift), rest)))

def closed_eyes(a, eyes):
    """Ojos cerrados: tapa cada ojo con el tono de piel de debajo y dibuja la línea del párpado."""
    out = a.copy()
    for x0, y0, x1, y1 in eyes:
        skin = np.median(a[y1 + 3:y1 + 7, x0:x1, :3].reshape(-1, 3), 0); out[y0:y1, x0:x1, :3] = skin
        for x in range(x0, x1):
            t = (x - x0) / (x1 - x0 - 1) * 2 - 1; y = round(y1 - 5 - 4 * t * t); out[y - 2:y + 2, x, :3] = (52, 34, 48)
    return out

def green_eyes(a, below):
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    mask = (g > r * 1.35) & (g > b * 1.15) & (g > 70) & (a[..., 3] > 200); mask[AY - below:] = False; mask[:, :AX - 60] = False; mask[:, AX + 60:] = False
    boxes = []
    for half in (slice(0, AX), slice(AX, W)):
        m = np.zeros_like(mask); m[:, half] = mask[:, half]; y, x = np.nonzero(m); boxes.append((x.min() - 6, y.min() - 7, x.max() + 7, y.max() + 5))
    return boxes

cast = {}
def girl(sheet, first, name, hem, shift, below, back=(0, 1), side=(0, 2), flip=True):
    cell = lambda row, col: sheet[row * 384:(row + 1) * 384, col * 432:(col + 1) * 432]
    f = [place(cell(first, c), False) for c in (0, 1)]; b = [place(cell(first + 1, c), False) for c in back]
    s = [place(cell(first + 2, c)[:, ::-1] if flip else cell(first + 2, c), True) for c in side]
    F, B = stand(*f, hem), stand(*b, hem)
    cast[name] = dict(f0=F[0], f1=F[1], f2=F[2], fz=closed_eyes(F[0], green_eyes(F[0], below)), b0=B[0], b1=B[1], b2=B[2],
                      s0=passing(s[0], hem, shift), s1=s[0], s2=s[1], s3=passing(s[1], hem, shift))

twins, girls = load(sys.argv[1], 60, 210), load(sys.argv[2], 60, 210)
girl(twins, 0, 'tsuki', AY - 82, 33, 222, back=(2, 1), side=(2, 3), flip=False)
girl(twins, 3, 'yami', AY - 82, 33, 222, side=(2, 3), flip=False)
girl(girls, 0, 'lavender', AY - 48, 24, 178)
girl(girls, 3, 'copper', AY - 48, 24, 178)

# Otoosan, provisional: solo hay vistas quietas con buena resolución, así que los pasos se arman moviendo las piernas.
sheet = load(sys.argv[3], 110, 235)
def view(x, y, w, h, side=False):
    im = Image.fromarray(sheet[y - 3:y + h + 3, x - 3:x + w + 3].astype(np.uint8)); k = 2.2
    a = place(np.array(im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)).astype(np.float32), side)
    neck, grow = AY - 160, 1.2  # cuerpo un poco más alto, para que no parezca niño junto a las gemelas
    lift = 160 * (grow - 1)
    return warp(a, lambda x, y: (x, np.where(y > neck - lift, AY - (AY - y) / grow, y + lift)))
HIP = AY - 62
def lifted(a, right):
    body, low = split(a, HIP); keep, move = low.copy(), low.copy()
    keep[:, AX:, 3] *= not right; keep[:, :AX, 3] *= right; move[:, AX:, 3] *= right; move[:, :AX, 3] *= not right
    move = warp(move, lambda x, y: (x, HIP + (y - HIP) * 62 / 50)); move[..., :3] *= .82
    return over(body, over(keep, move))
def stride(a, far):
    body, low = split(a, HIP); lean = lambda k: warp(low, lambda x, y: (x - k * np.clip(y - HIP, 0, None), y + np.abs(x - AX) * 0))
    back = lean(-far); back[..., :3] *= .72
    return over(body, over(lean(far), back))
F, S, B = view(64, 435, 89, 156), view(176, 437, 82, 154, True), view(283, 436, 87, 155)
cast['otoosan'] = dict(f0=F, f1=lifted(F, False), f2=lifted(F, True), fz=closed_eyes(F, [(188, 122, 214, 154), (250, 122, 272, 155)]), b0=B, b1=lifted(B, False), b2=lifted(B, True), s0=S, s1=stride(S, .5), s2=stride(S, -.5), s3=S)

# Tamaño guardado: adultos a la mitad; las niñas, más pequeñas en pantalla, a un tercio.
SCALE = {'tsuki': .5, 'yami': .5, 'otoosan': .5, 'lavender': .36, 'copper': .36}
pieces, same = {}, {}
for who, frames in cast.items():
    k = SCALE[who]
    for name, a in frames.items():
        twin = next((n for n, o in frames.items() if o is a and n != name and f'{who}_{n}' in pieces), None)
        if twin: same[f'{who}_{name}'] = f'{who}_{twin}'; continue
        rows, cols = np.nonzero(a[..., 3] > 20); x0, x1, y0, y1 = cols.min() - 2, cols.max() + 3, rows.min() - 2, rows.max() + 3
        im = Image.fromarray(a[y0:y1, x0:x1].astype(np.uint8)); im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
        pieces[f'{who}_{name}'] = (im, round((AX - x0) * k, 1), round((AY - y0) * k, 1))
WIDE, x, y, row, coords = 1024, 0, 0, 0, {}
for name in sorted(pieces, key=lambda n: -pieces[n][0].height):
    im, ax, ay = pieces[name]
    if x + im.width + 2 > WIDE: x, y, row = 0, y + row + 2, 0
    coords[name] = [x, y, *im.size, ax, ay]; x += im.width + 2; row = max(row, im.height)
atlas = Image.new('RGBA', (WIDE, y + row))
for name, c in coords.items(): atlas.paste(pieces[name][0], (c[0], c[1]))
for name, twin in same.items(): coords[name] = coords[twin]
buf = io.BytesIO(); atlas.save(buf, 'WEBP', quality=90, alpha_quality=95, method=6)
(pathlib.Path(__file__).parent.parent / 'src' / 'cast.js').write_text('// Generado por arte/personajes.py. No editar a mano.\n// personaje_cuadro: [x, y, ancho, alto, pies x, pies y]\n'
    f'export const CAST = {json.dumps(coords)};\nexport const CAST_URL = \'data:image/webp;base64,{base64.b64encode(buf.getvalue()).decode()}\';\n')
if len(sys.argv) > 4:
    order = ['f0', 'f1', 'f2', 'fz', 'b0', 'b1', 'b2', 's0', 's1', 's2', 's3']
    sheet_ = Image.new('RGBA', (len(order) * 230, len(cast) * 205), (108, 130, 72, 255))
    for j, who in enumerate(cast):
        for i, n in enumerate(order): sheet_.alpha_composite(Image.fromarray(cast[who][n].astype(np.uint8)).resize((W // 2, H // 2), Image.LANCZOS), (i * 230, j * 205))
    sheet_.convert('RGB').save(sys.argv[4])
print(f'{len(pieces)} cuadros, {atlas.size}, {len(buf.getvalue()) // 1024} KB')
