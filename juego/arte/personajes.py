"""Arma los personajes a partir de sus hojas y genera src/cast.js (una sola imagen WebP + coordenadas).

Uso: python3 juego/arte/personajes.py gemelas.png hijas.png otoosan.png gemelas_poses.png hijas_poses.png otoosan_herramientas.png bano.png mercader.png gatas.png mercader_gata.png [vista_previa.png]
Necesita Pillow, numpy y scipy. Las hojas de gemelas e hijas son de 4 columnas x 6 filas:
frente, espalda y perfil de la lavanda, y lo mismo de la cobriza. Las demás se explican más abajo.

Cuadros por personaje: f = frente, b = espalda, s = perfil mirando a la derecha.
  f0 b0 s0 quieta · f1 f2 b1 b2 s1 s2 pasos · s3 paso intermedio de s2 · fz ojos cerrados
c0-c3 cargando · g0 g1 agachada · t0 tz sentada · z0 dormida en el suelo
Adultos: h0 h1 martillo · w0 w1 saludo. Otoosan: a0-a3 hacha · p0-p2 pico · k0-k2 azada · r0-r3 caña
Tsuki y Yami: n0 sentada como gata · q0-q3 acurrucada. x0-x2 se estira. Niji: v0 v1 saluda con la pata · y0 bosteza
Hijas: j0 j1 salto · d0 d1 beber · e0 e1 comer. Los nombres que terminan en W son los adultos en traje de baño.
El cuerpo sale siempre del mismo cuadro y solo cambian las piernas: así la ropa y la cola no parpadean al caminar.
"""
import base64, io, json, pathlib, sys
import numpy as np
from PIL import Image
from scipy import ndimage

W, H, AX, AY = 620, 400, 310, 385  # lienzo de trabajo con los pies siempre en (AX, AY)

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

# Otoosan: 4 columnas x 6 filas. Frente, espalda, perfil, hacha, agacharse (2) y sentarse (2), y perfil con los brazos al frente.
oto = load(sys.argv[3], 60, 210)
cell = lambda row, col: oto[row * 384:(row + 1) * 384, col * 432:(col + 1) * 432]
HIP = AY - 62
def swap_legs(a, hem=HIP):
    """La hoja trae siempre la misma pierna adelante: para el otro paso, la de adelante pasa a ser la del fondo (más oscura) y al revés."""
    body, low = split(a, hem); k = np.ones((H, W, 1), np.float32); k[:, AX:] = .74; k[:, :AX] = 1.3
    low[..., :3] = np.clip(low[..., :3] * k, 0, 255); return over(body, low)
def at(piece, cx, bottom):
    """Coloca la figura con un centro medido a mano: con el hacha, los pies y la cabeza no sirven de guía."""
    out = np.zeros((H, W, 4), np.float32); y0, x0 = AY - bottom, AX - cx
    ys, xs = max(0, -y0), max(0, -x0); part = piece[ys:min(piece.shape[0], H - y0), xs:min(piece.shape[1], W - x0)]
    out[y0 + ys:y0 + ys + part.shape[0], x0 + xs:x0 + xs + part.shape[1]] = part; return out
F = stand(place(cell(0, 0), False), place(cell(0, 1), False), HIP)
B = stand(place(cell(1, 1), False), place(cell(1, 0), False), HIP); B = [B[0], B[2], B[1]]
def side(row):
    s = [place(cell(row, 2), True), swap_legs(place(cell(row, 3), True))]
    return passing(s[0], HIP, 30, 200), s[0], s[1], passing(s[1], HIP, 30, 200)
S, C = side(2), side(5)
sit = place(cell(4, 2), False)
shift = lambda boxes: [(x0 + AX - 230, y0, x1 + AX - 230, y1) for x0, y0, x1, y1 in boxes]
EYES, SIT_EYES = shift([(194, 136, 220, 159), (240, 136, 267, 159)]), shift([(194, 191, 222, 214), (240, 191, 268, 214)])
cast['otoosan'] = dict(f0=F[0], f1=F[1], f2=F[2], fz=closed_eyes(F[0], EYES), b0=B[0], b1=B[1], b2=B[2], s0=S[0], s1=S[1], s2=S[2], s3=S[3],
                       a0=at(cell(3, 0)[:, ::-1], 219, 371), a1=at(cell(3, 1), 194, 371), a2=at(cell(3, 2), 195, 371), a3=at(cell(3, 3), 192, 371),
                       g0=place(cell(4, 0), False), g1=place(cell(4, 1), False), t0=sit, tz=closed_eyes(sit, SIT_EYES),
                       c0=C[0], c1=C[1], c2=C[2], c3=C[3])

# ---------- Poses de trabajo y de descanso ----------
def picker(path): sheet = load(path, 60, 210); return lambda row, col: sheet[row * 384:(row + 1) * 384, col * 432:(col + 1) * 432]
def strut(a, b, hem):
    """Como stand, pero la cola se queda en su lugar: solo se cambian las piernas."""
    y, x = np.mgrid[0:H, 0:W]; zone = (y >= hem) & (np.abs(x - AX) < np.where(y < AY - 48, 44, 105))  # la cola queda a los lados, por encima de las botas
    body, la, lb = a.copy(), a.copy(), b.copy(); body[zone, 3] = 0; la[~zone, 3] = 0; lb[~zone, 3] = 0
    r, g, bl = lb[..., 0], lb[..., 1], lb[..., 2]; tail = ndimage.binary_dilation(((bl > g + 14) & (r > g)) | ((r > 105) & (r > g * 1.7)), iterations=4) & (x - AX > 32) & (y < AY - 42); lb[tail, 3] = 0
    lab, _ = ndimage.label(lb[..., 3] > 0); size = np.bincount(lab.ravel()); lb[size[lab] < 90, 3] = 0  # sin restos de la otra cola
    return [over(body, l) for l in (halves(lb, la) if la[AY - 4, AX:, 3].sum() > lb[AY - 4, AX:, 3].sum() else halves(la, lb), la, lb)]
def feet(piece):
    """Centro de los pies y altura del suelo de una figura de pie."""
    rows, cols = np.nonzero(piece[..., 3] > 128); low = rows.max() + 1; z = cols[rows > low - 14]; return round((z.min() + z.max()) / 2), low
def stood(piece): return at(piece, *feet(piece))

pose = picker(sys.argv[4])  # de cada una: cargar (2) y martillar (2) · agacharse (2) y sentarse (2) · dormir (2) y saludar (2)
for name, r, spots in [('tsuki', 0, (198, 178, 229, 190)), ('yami', 3, (180, 171, 229, 213))]:
    C = strut(place(pose(r, 1), False), place(pose(r, 0), False), AY - 82); sit = place(pose(r + 1, 2), False)
    cast[name].update(c0=C[0], c1=C[1], c2=C[2], h0=at(pose(r, 2), spots[0], 371), h1=at(pose(r, 3), spots[1], 371), g0=at(pose(r + 1, 0), spots[2], 370), g1=at(pose(r + 1, 1), spots[3], 369),
                      t0=sit, tz=closed_eyes(sit, green_eyes(sit, 170)), z0=at(pose(r + 2, 0), 218, 341), w0=place(pose(r + 2, 2), False), w1=place(pose(r + 2, 3), False))
pose = picker(sys.argv[5])  # de cada una: cargar (2) y sentarse (2) · dormir (2) y saltar (2) · vaso, beber y comer (2)
for name, r in [('lavender', 0), ('copper', 3)]:
    c = at(pose(r, 0), 228, 367); d = swap_legs(c, AY - 48)
    cast[name].update(c0=passing(c, AY - 48, 24), c1=c, c2=d, c3=passing(d, AY - 48, 24), t0=place(pose(r, 2), False), tz=place(pose(r, 3), False), z0=at(pose(r + 1, 0), 221, 345),
                      j0=at(pose(r + 1, 2), 214, 371), j1=at(pose(r + 1, 3), 212, 371), d0=stood(pose(r + 2, 0)), d1=stood(pose(r + 2, 1)), e0=stood(pose(r + 2, 2)), e1=stood(pose(r + 2, 3)))
pose = picker(sys.argv[6])  # pico, martillo, caña y azada, cuatro cuadros de cada uno
rod2, rod3 = pose(2, 2).copy(), pose(2, 3).copy(); rod2[137:, 372:, 3] = 0; rod2[345:, 330:, 3] = 0; rod3[50:, 351:, 3] = 0  # el juego dibuja el hilo hasta el agua
cast['otoosan'].update(p0=at(pose(0, 0), 220, 372), p1=at(pose(0, 1), 175, 371), p2=at(pose(0, 3), 172, 372), h0=at(pose(1, 0), 207, 372), h1=at(pose(1, 1), 175, 371),
                       r0=at(pose(2, 0), 242, 372), r1=at(pose(2, 1), 168, 372), r2=at(rod2, 181, 373), r3=at(rod3, 190, 372), k0=at(pose(3, 0), 228, 371), k1=at(pose(3, 1), 174, 371), k2=at(pose(3, 2), 175, 371))
def patting(turn, long):
    """Caricia en la cabeza: el brazo del fondo, tomado del cuadro de cargar, estirado hacia arriba por detrás del cuerpo de perfil."""
    y, x = np.mgrid[0:H, 0:W]; arm = cast['otoosan']['c0'].copy(); arm[~((x > AX + 4) & (y > AY - 172) & (y < AY - 118)), 3] = 0
    px, py, c, s_ = AX - 2, AY - 152, np.cos(turn), np.sin(turn); up = warp(arm, lambda x, y: (px + ((x - px) * c - (y - py) * s_) / long, py - 6 + ((x - px) * s_ + (y - py) * c) / 1.12)); return over(S[0], up)
cast['otoosan'].update({n: patting(np.deg2rad(d), 1.55) for n, d in (('y0', 33), ('y1', 38), ('u0', 10), ('u1', 15))})  # y: a una adulta sentada; u: a una niña
pose = picker(sys.argv[7])  # traje de baño: caminar de frente y de perfil, espalda, saludo y dos formas de sentarse
def bather(name, r, front, side_, back):
    f = [place(pose(r + a, b), False) for a, b in front]; F = strut(f[0], f[1], HIP) if len(f) > 1 else [f[0]] * 3; s = [place(pose(r + a, b), True) for a, b in side_]
    cast[name] = dict(f0=F[0], f1=F[1], f2=F[2], b0=place(pose(r + back[0], back[1]), False), s1=s[0], s2=s[1], s0=passing(s[0], HIP, 28, 200), s3=passing(s[1], HIP, 28, 200),
                      w0=place(pose(r + 1, 1), False), t0=place(pose(r + 1, 2), False), t1=place(pose(r + 1, 3), False))
bather('otoosanW', 0, [(0, 0), (0, 1)], [(0, 2), (0, 3)], (1, 0)); bather('tsukiW', 2, [(0, 0)], [(0, 2), (0, 3)], (1, 0)); bather('yamiW', 4, [(0, 0), (0, 1)], [(0, 2), (0, 3)], (1, 0))

# La mercader: 4x4 celdas, más chicas y algo transparentes. Caminar de frente (4), de espalda (4) y de perfil (4) · saludar (2) y sentarse (2). La cola se mece de un lado al otro.
sheet = load(sys.argv[8], 50, 215); rows4, cols4 = np.linspace(0, sheet.shape[0], 5).round().astype(int), np.linspace(0, sheet.shape[1], 5).round().astype(int)
pose = lambda row, col: sheet[rows4[row]:rows4[row + 1], cols4[col]:cols4[col + 1]].copy()
f, b, s = [place(pose(0, c), False) for c in range(4)], [place(pose(1, c), False) for c in range(4)], [place(pose(2, c), True) for c in range(4)]
cast['niji'] = dict(f0=f[1], f1=f[0], f2=f[2], b0=b[1], b1=b[0], b2=b[2], s0=s[1], s1=s[0], s2=s[2], s3=s[3], w0=place(pose(3, 0), False), w1=place(pose(3, 1), False), t0=place(pose(3, 2), False), t1=place(pose(3, 3), False))

# Como gatas, 4x4 celdas: sentadas, dormidas y el estiramiento, con su ropa de siempre.
def cats(path, k):
    im = Image.open(path).convert('RGBA'); im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS); a = np.array(im).astype(np.float32); a[..., 3] = np.clip((a[..., 3] - 60) / 150, 0, 1) * 255; n = a.shape[0] / 4
    return lambda row, col: a[round(row * n):round((row + 1) * n), round(col * n):round((col + 1) * n)].copy()
pose = cats(sys.argv[9], .72)
for name, r in [('tsuki', 0), ('yami', 2)]: cast[name].update(n0=place(pose(r, 3), False), **{f'q{i}': at(pose(r + 1, i), 190, max(np.nonzero(pose(r + 1, i)[..., 3] > 128)[0]) + 1) for i in range(4)})
def graft(body, other, box, guess, reach=22):
    """Le pone a una figura la cara de otra. box: el recuadro de la cara en `other`; guess: cuánto hay que moverla, más o menos. Lo afina comparando el pelo de alrededor."""
    x0, y0, x1, y1 = box; part = other[y0:y1, x0:x1, :3]; yy, xx = np.mgrid[-1:1:(y1 - y0) * 1j, -1:1:(x1 - x0) * 1j]; oval = np.clip((1 - np.hypot(xx, yy)) * 5, 0, 1)[..., None]; ring = oval[..., 0] < .4
    spot = lambda dx, dy: body[y0 + dy:y1 + dy, x0 + dx:x1 + dx, :3]
    err, dx, dy = min((float(np.abs(spot(guess[0] + a, guess[1] + b) - part)[ring].mean()), guess[0] + a, guess[1] + b) for a in range(-reach, reach + 1) for b in range(-reach, reach + 1))
    out = body.copy(); out[y0 + dy:y1 + dy, x0 + dx:x1 + dx, :3] = spot(dx, dy) * (1 - oval) + part * oval; print('cara:', round(err), dx, dy); return out
low = lambda a: np.nonzero((a[..., 3] > 128).sum(1) > 3)[0].max() + 1
for name, r in [('tsuki', 0), ('yami', 2)]:  # x0 manos al suelo, x1 se estira hacia adelante, x2 igual con los ojos cerrados
    long = pose(r, 1); cast[name].update(x0=at(pose(r, 0), 177, low(pose(r, 0))), x1=at(long, 192, low(long)), x2=at(graft(long, pose(r, 2), (204, 246, 298, 306), (4, -44), 0), 192, low(long)))
pose = cats(sys.argv[10], .9); cast['niji'].update(v0=place(pose(0, 3), False), v1=place(pose(0, 0), False), y0=place(graft(pose(0, 0), pose(1, 2), (138, 118, 210, 176), (13, -28)), False))  # y0: bosteza

# Tamaño en pantalla de cada quien (píxeles de pantalla por píxel de la hoja) y cuánto más grande se guarda, para que se vea nítido con la cámara cercana.
DENSITY = 2.6
SCALE = {'tsuki': .25, 'yami': .25, 'otoosan': .276, 'lavender': .18, 'copper': .18, 'tsukiW': .25, 'yamiW': .25, 'otoosanW': .276, 'niji': .296}
pieces, same = {}, {}
for who, frames in cast.items():
    k = SCALE[who] * DENSITY
    for name, a in frames.items():
        twin = next((n for n, o in frames.items() if o is a and n != name and f'{who}_{n}' in pieces), None)
        if twin: same[f'{who}_{name}'] = f'{who}_{twin}'; continue
        rows, cols = np.nonzero(a[..., 3] > 20); x0, x1, y0, y1 = cols.min() - 2, cols.max() + 3, rows.min() - 2, rows.max() + 3
        im = Image.fromarray(a[y0:y1, x0:x1].astype(np.uint8)); im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
        pieces[f'{who}_{name}'] = (im, round((AX - x0) * k, 1), round((AY - y0) * k, 1))
WIDE, x, y, row, coords = 2048, 0, 0, 0, {}
for name in sorted(pieces, key=lambda n: -pieces[n][0].height):
    im, ax, ay = pieces[name]
    if x + im.width + 2 > WIDE: x, y, row = 0, y + row + 2, 0
    coords[name] = [x, y, *im.size, ax, ay]; x += im.width + 2; row = max(row, im.height)
atlas = Image.new('RGBA', (WIDE, y + row))
for name, c in coords.items(): atlas.paste(pieces[name][0], (c[0], c[1]))
for name, twin in same.items(): coords[name] = coords[twin]
buf = io.BytesIO(); atlas.save(buf, 'WEBP', quality=90, alpha_quality=95, method=6)
(pathlib.Path(__file__).parent.parent / 'src' / 'cast.js').write_text('// Generado por arte/personajes.py. No editar a mano.\n// personaje_cuadro: [x, y, ancho, alto, pies x, pies y]\n'
    f'export const CAST_DENSITY = {DENSITY};\nexport const CAST = {json.dumps(coords)};\nexport const CAST_URL = \'data:image/webp;base64,{base64.b64encode(buf.getvalue()).decode()}\';\n')
if len(sys.argv) > 11:
    sheet_ = Image.new('RGBA', (max(map(len, cast.values())) * 230, len(cast) * 205), (110, 144, 62, 255))
    for j, who in enumerate(cast):
        for i, n in enumerate(cast[who]): sheet_.alpha_composite(Image.fromarray(cast[who][n].astype(np.uint8)).crop((AX - 230, 0, AX + 230, H)).resize((230, H // 2), Image.LANCZOS), (i * 230, j * 205))
    sheet_.convert('RGB').save(sys.argv[11])
print(f'{len(pieces)} cuadros, {atlas.size}, {len(buf.getvalue()) // 1024} KB')
