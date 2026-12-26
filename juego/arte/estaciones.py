"""Recorta el arte de las estaciones y genera src/seasons.js: una imagen WebP por estación, con las piezas que cambian y sus coordenadas.

Uso: python3 juego/arte/estaciones.py naturaleza.webp campamento.webp caminos.png construccion.png carpeta_vista_previa
Necesita Pillow, numpy y scipy, y que ya existan src/atlas.js (recortar.py) y src/kit.js (piezas.py): de ahí toma lo que solo cambia de color.
Hojas de 1728x2304 y 4 columnas: naturaleza y caminos, 5 filas (primavera, verano, otoño, invierno, lluvia); campamento, 8 filas y una estación por columna.
Una pieza con el mismo nombre que otra de atlas.js o kit.js la reemplaza mientras dura su estación.
"""
import base64, io, json, pathlib, re, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

SRC = pathlib.Path(__file__).parent.parent / 'src'; D = 2.6; SEASONS = ('spring', 'summer', 'autumn', 'winter')
pieces = {s: {} for s in SEASONS}  # estación: {nombre: (imagen, apoyo x, apoyo y, escala)}
pic = lambda a: Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), 'RGBA')
arr = lambda im: np.array(im.convert('RGBA')).astype(np.float32)

def load(path):
    """Quita el halo y las motas sueltas que dejó la compresión alrededor de los dibujos."""
    a = arr(Image.open(path)); al = a[..., 3]; hard = al > 140
    lab, n = ndimage.label(hard, np.ones((3, 3))); size = np.bincount(lab.ravel()); size[0] = 0; keep = size[lab] > 70
    near = ndimage.binary_dilation(keep, iterations=2); a[..., 3] = np.where(near, np.clip((al - 110) / 110, 0, 1) * 255, 0); return a
def sample(a, sx, sy):
    pre = a.copy(); pre[..., :3] *= pre[..., 3:] / 255
    out = np.stack([ndimage.map_coordinates(pre[..., c], [sy, sx], order=1, mode='constant') for c in range(4)], -1)
    out[..., :3] = np.where(out[..., 3:] > 1, out[..., :3] * 255 / np.maximum(out[..., 3:], 1), 0); return out
def keep(season, name, a, kx, ky, ax, ay):
    ys, xs = np.nonzero(a[..., 3] > 20); x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    im = pic(a[y0:y1, x0:x1]); im = im.resize((max(1, round(im.width * kx * D)), max(1, round(im.height * ky * D))), Image.LANCZOS)
    pieces[season][name] = (im, (ax - x0) * kx * D, (ay - y0) * ky * D, 1 / D)
def sheet_of(file, const):  # las piezas que ya tiene el juego
    text = (SRC / file).read_text(); coords = json.loads(re.search(const + r' = (\{.*?\});', text).group(1)); im = Image.open(io.BytesIO(base64.b64decode(re.search(r'base64,([^\']+)', text).group(1)))).convert('RGBA')
    return {k: (arr(im.crop((v[0], v[1], v[0] + v[2], v[1] + v[3]))), *v[4:]) for k, v in coords.items()}
nature, camp, paths, con = load(sys.argv[1]), load(sys.argv[2]), arr(Image.open(sys.argv[3])), arr(Image.open(sys.argv[4])); con[..., 3] = np.clip((con[..., 3] - 60) / 150, 0, 1) * 255
ATLAS, KIT = sheet_of('atlas.js', 'ATLAS'), sheet_of('kit.js', 'KIT')
cell = lambda sheet, rows, row, col: sheet[round(row * 2304 / rows):round(row * 2304 / rows) + 2304 // rows, col * 432:(col + 1) * 432].copy()

# ---------- Colores: de sombra a luz ----------
RAMP = {'spring': [(30, 58, 36), (62, 104, 46), (108, 152, 62), (150, 186, 74), (196, 216, 108)], 'summer': [(34, 54, 32), (68, 98, 42), (118, 146, 60), (164, 178, 72), (208, 210, 110)],
        'autumn': [(66, 46, 22), (114, 84, 34), (160, 126, 56), (192, 160, 78), (222, 196, 120)], 'winter': [(112, 136, 164), (164, 190, 212), (216, 229, 238), (234, 242, 248), (252, 254, 255)]}  # el tercero es el color del suelo
LEAVES = [(62, 30, 14), (136, 66, 22), (198, 112, 34), (228, 156, 52), (246, 204, 100)]
RAMP = {k: np.array(v, np.float32) for k, v in RAMP.items()}; LEAVES = np.array(LEAVES, np.float32); light = lambda a: (a[..., 0] * .3 + a[..., 1] * .59 + a[..., 2] * .11) / 255
def tone(t, ramp): t = np.clip(t, 0, 1) * 4; i = np.minimum(t.astype(int), 3); f = (t - i)[..., None]; return ramp[i] * (1 - f) + ramp[i + 1] * f
def green(a): r, g, b = a[..., 0], a[..., 1], a[..., 2]; return np.clip((g / np.maximum(r, 1) - .92) / .1, 0, 1) * np.clip((g / np.maximum(b, 1) - 1.12) / .2, 0, 1)
def dye(a, ramp, mask=1, gain=1.7, lift=.05):  # lo verde pasa al tono de la estación; su luz media queda en el color del suelo
    k = green(a) * mask * (a[..., 3] > 0); l = light(a); mid = np.median(l[k > .5]) if (k > .5).any() else .4; k = k[..., None]; out = a.copy(); out[..., :3] = a[..., :3] * (1 - k) + tone(.5 + lift + (l - mid) * gain, ramp) * k; return out
def snowy(a, much=.5, cap=3.0):
    """Nieve donde pega la luz y sobre los bordes de arriba."""
    solid = a[..., 3] > 128; l = light(a); s = ndimage.gaussian_filter(l, 1.2); v = s[solid]; lo, hi = np.percentile(v, 100 - much * 100), np.percentile(v, 97); k = np.clip((s - lo) / max(hi - lo, .02) * 2.4, 0, 1)
    top = np.zeros(solid.shape, np.float32); d = max(2, round(cap * 1.6)); up = np.pad(solid, ((d, 0), (0, 0)))[:-d]; top[solid & ~up] = 1; k = np.clip(np.maximum(k, ndimage.gaussian_filter(top, .8) * 1.3), 0, 1) * (l > .13); k = k[..., None]
    out = a.copy(); out[..., :3] = a[..., :3] * (1 - k) + tone(.42 + (l - lo) * .9, RAMP['winter']) * k; return out

# ---------- Árboles, arbustos y flores de cada estación ----------
def center(a, low=.12): ys, xs = np.nonzero(a[..., 3] > 128); y1 = ys.max(); base = xs[ys > y1 - (y1 - ys.min()) * low]; return float((base.min() + base.max()) / 2), float(y1)
sprout = {}
for i, s in enumerate((*SEASONS, 'rain')):
    tree, bush, patch = (cell(nature, 5, i, c) for c in range(3))
    if s == 'rain':
        x, y = center(patch); keep('summer', 'puddle', patch, .2, .2, x, y - 40); rainy = pieces['summer'].pop('puddle')
        for q in SEASONS: pieces[q]['puddle'] = rainy
        continue
    if s == 'autumn': tree = np.where((np.mgrid[0:tree.shape[0], 0:tree.shape[1]][0] > 225)[..., None] & (ndimage.label(tree[..., 3] > 60)[0] != np.bincount(ndimage.label(tree[..., 3] > 60)[0].ravel())[1:].argmax() + 1)[..., None], 0, tree).astype(np.float32)  # las hojas que caen las anima el juego
    x, y = center(tree); keep(s, 'oak1', tree, .42, .42, x, y - 22); keep(s, 'oak0', tree[:, ::-1], .345, .36, tree.shape[1] - x, y - 22)
    x, y = center(patch); keep(s, 'patch', patch, .19, .19, x, y - 26); sprout[s] = bush
# Bayas: se toman del arbusto de verano y se ponen en los demás, para que siempre se note cuáles tienen.
b = sprout['summer']; r, g, bl = b[..., 0], b[..., 1], b[..., 2]; fruit = ((r > g * 1.7) & (r > 110)) | ((bl > g * 1.12) & (bl > r * 1.1) & (b[..., 3] > 128)); lab, n = ndimage.label(ndimage.binary_dilation(fruit, iterations=3)); size = np.bincount(lab.ravel()); fruit = ndimage.binary_fill_holes(ndimage.binary_dilation(size[lab] * (lab > 0) > 130, iterations=1))
Y0 = np.mgrid[0:b.shape[0], 0:b.shape[1]][0]; fruit &= Y0 > 90
for s in SEASONS:
    a = sprout[s]; x, y = center(a)
    if s == 'summer':
        bare = a.copy(); tones = tone(light(ndimage.gaussian_filter(a, (0, 0, 0))) * 1.0, np.array([(16, 40, 26), (30, 72, 38), (52, 104, 48), (86, 142, 56), (120, 170, 70)], np.float32)); bare[fruit, :3] = tones[fruit]
    else: bare = a; full = a.copy(); full[fruit] = b[fruit]
    keep(s, 'bush', bare, .21, .21, x, y - 22); keep(s, 'berry', a if s == 'summer' else full, .21, .21, x, y - 22)

# ---------- Lo que solo cambia de color ----------
low = lambda a, at: np.clip((np.mgrid[0:a.shape[0], 0:a.shape[1]][0] / a.shape[0] - at) / .05, 0, 1)
FOOT = {'pine0': .84, 'pine1': .82, 'giant': .78, 'sapling': .84, 'dead': .82}
def recolor(name, a, s):
    if name in ('pine0', 'pine1'): # siguen verdes todo el año; en invierno, con nieve
        a = dye(a, RAMP[s], low(a, FOOT[name])); return snowy(a, .72, 6) if s == 'winter' else a
    if name in ('giant', 'sapling', 'dead', 'fern', 'leaf', 'reeds'):
        foot = low(a, FOOT.get(name, 2))
        if s in ('autumn', 'winter'): a = dye(a, LEAVES if s == 'autumn' else RAMP['winter'], 1 - foot, 2.3, 0)
        a = dye(a, RAMP[s], foot); return snowy(a, .3, 4) if s == 'winter' else a
    a = dye(a, RAMP[s]); return snowy(a, .34, 3) if s == 'winter' and not name.startswith(('grass', 'tuft')) else a
WILD = ['pine0', 'pine1', 'giant', 'sapling', 'dead', 'fern', 'leaf', 'reeds', 'stump', 'log0', 'log1', 'log2', 'log3', 'rock0', 'rock1', 'rock2', 'rock3', 'boulder0', 'boulder1', 'grass0', 'grass1', 'grass2', 'step0', 'step1', 'step2', 'waterfall']
for s in SEASONS:
    for name in WILD:
        if s == 'summer' or (name == 'waterfall' and s != 'winter'): continue
        a, ax, ay, k = ATLAS[name]; pieces[s][name] = (pic(recolor(name, a, s)), ax, ay, k)
    if s != 'summer':
        for i in range(16):
            a, ax, ay, k = KIT[f'tuft{i}']; pieces[s][f'tuft{i}'] = (pic(recolor(f'tuft{i}', a, s)), ax, ay, k)
def sprinkle(a, much, seed=3):  # nieve que cubre casi todo, para techos y tablas
    l = light(a); n = ndimage.gaussian_filter(np.random.default_rng(seed).random(l.shape), 7); n = (n - n.min()) / np.ptp(n); k = np.clip(much + (n - .5) * 1.5 + (l - .3) * .8, 0, .96)[..., None]; out = a.copy(); out[..., :3] = a[..., :3] * (1 - k) + tone(.5 + l * .7, RAMP['winter']) * k; return out
for name, much in [('roof', .86)]: a, ax, ay, k = KIT[name]; pieces['winter'][name] = (pic(sprinkle(a, much)), ax, ay, k)
for name in ('fence', 'gate', 'gatePosts', 'fencePost', 'plankpile', 'pier', 'pierPost0', 'pierPost1', 'pierPost2'): a, ax, ay, k = KIT[name]; pieces['winter'][name] = (pic(snowy(dye(a, RAMP['winter']), .16, 5)), ax, ay, k)
for s in ('spring', 'autumn', 'winter'): a, ax, ay, k = KIT['startree']; pieces[s]['startree'] = (pic(dye(a, RAMP[s], low(a, .82))), ax, ay, k)

# ---------- Campamento: cada dibujo se empalma con el que ya usa el juego, para que quede en el mismo lugar y al mismo tamaño ----------
def fit(new, old, ks=np.arange(.7, 1.5, .015)):
    """Busca la escala y el corrimiento con los que el dibujo nuevo calza mejor sobre el anterior."""
    g = lambda a: (light(a) - .5) * (a[..., 3] > 128) + (a[..., 3] > 128) * .6; o = np.zeros((512, 512), np.float32); go = g(old); o[:go.shape[0], :go.shape[1]] = go; Fo = np.conj(np.fft.rfft2(o)); best = None
    for k in ks:
        gn = ndimage.zoom(g(new), k, order=1); n = np.zeros((512, 512), np.float32); h, w = min(512, gn.shape[0]), min(512, gn.shape[1]); n[:h, :w] = gn[:h, :w]; c = np.fft.irfft2(np.fft.rfft2(n) * Fo, (512, 512)); i = c.argmax(); score = c.flat[i] / np.sqrt((gn ** 2).sum())
        if best is None or score > best[0]: dy, dx = divmod(int(i), 512); best = (score, k, dx - 512 * (dx > 256), dy - 512 * (dy > 256))
    _, k, dx, dy = best; Y, X = np.mgrid[0:old.shape[0], 0:old.shape[1]].astype(np.float32); return sample(new, (X + dx) / k, (Y + dy) / k), best
base = lambda r, c: con[r * 384:(r + 1) * 384, c * 432:(c + 1) * 432]
blobs, _ = ndimage.label(ndimage.binary_dilation(camp[..., 3] > 100, iterations=2)); spots = [((q[0].start + q[0].stop) / 2, (q[1].start + q[1].stop) / 2) for q in ndimage.find_objects(blobs)]
def item(col, y0, y1, x1=432):
    """Los renglones del campamento no miden lo mismo: se toma todo lo que tiene su centro en esa franja."""
    mine = [i + 1 for i, (y, x) in enumerate(spots) if y0 <= y < y1 and col * 432 <= x < col * 432 + x1]; top = max(0, y0 - 20); a = camp[top:y1 + 40, col * 432:(col + 1) * 432].copy(); a[~np.isin(blobs[top:y1 + 40, col * 432:(col + 1) * 432], mine), 3] = 0; return a
size = {}  # la escala que salió en primavera sirve para las demás: así nada crece ni encoge al cambiar de estación
for col, s in enumerate(SEASONS):
    for name, y0, y1, at, k, ax, ay in [('well', 0, 385, (2, 2), .31, 216, 318), ('fire', 945, 1262, (3, 2), .3, 216, 306), ('clothesline', 1235, 1550, (5, 1), .32, 215, 268), ('logpile', 1545, 1788, (4, 2), .29, 216, 250), ('table', 1788, 2052, (3, 1), .31, 215, 268), ('chest', 2045, 2304, (3, 0), .205, 216, 262)]:
        new = item(col, y0, y1)
        if name == 'chest': new[:, 246:, 3] = 0  # la antorcha y la cubeta van aparte en el juego
        a, how = fit(new, base(*at), [size[name]] if name in size else np.arange(.7, 1.5, .015)); size[name] = how[1]; keep(s, name, a, k, k, ax, ay)
    a = cell(nature, 5, 0 if s == 'summer' else col, 3); keep(s, 'bench', a, .255, .255, 216, 330)  # en verano la hoja trae una mesa de picnic: se queda la banca de primavera
a, how = fit(item(3, 680, 945), base(3, 3)); keep('winter', 'gardenSnow', a, 120 / 372, 120 / 372, 216, 206)

# ---------- Senderos, vistos desde arriba. Una pieza abarca 5x5 losetas y el camino, 2 ----------
SPAN, P = 5, 64; n = SPAN * P; N, E, O = (216, 108), (470, 242.5), (-38, 242.5)
def flat(row, col, bend=0):
    a = cell(paths, 5, row, col); Y, X = np.mgrid[0:n, 0:n].astype(np.float32); u, v = (X + .5) / n, (Y + .5) / n
    if bend: t = np.clip((u - .35) / .65, 0, 1); v = np.clip(v - .215 * t * t * (3 - 2 * t), .012, 1); q = np.clip((v - .4) / .6, 0, 1); u = np.clip(u + .045 * q, 0, .988)  # la curva sale descentrada: se lleva al medio de sus orillas
    return sample(a, N[0] + u * (E[0] - N[0]) + v * (O[0] - N[0]), N[1] + u * (E[1] - N[1]) + v * (O[1] - N[1]))
SHAPES = {'straight': (0, 0), 'turn': (1, 1), 'tee': (2, 0), 'cross': (3, 0)}; far = {}
for shape, (col, bend) in SHAPES.items():  # dónde hay camino: es igual en todas las estaciones
    a = flat(1, col, bend); r, g = a[..., 0], a[..., 1]; soil = (g < r * .97) & (a[..., 3] > 200); soil |= (np.abs(r - g) < 14) & (np.abs(g - a[..., 2]) < 34) & (a[..., 3] > 200); lab, _ = ndimage.label(ndimage.binary_opening(soil, iterations=2)); mid = lab[n // 2 - 40:n // 2 + 40, n // 2 - 40:n // 2 + 40]
    road = lab == np.bincount(mid[mid > 0]).argmax(); road = ndimage.binary_closing(np.pad(road, 24, mode='edge'), iterations=16)[24:-24, 24:-24]; far[shape] = ndimage.distance_transform_edt(~road) / P
MUD = np.array([(34, 28, 20), (62, 51, 36), (92, 76, 52), (112, 96, 68), (130, 114, 84)], np.float32)
def ground(row, s, shape):
    a = flat(row, *SHAPES[shape]); f = far[shape]; l = light(a); lawn = np.clip((f - .02) / .08, 0, 1)
    if s: k = np.maximum(green(a) if s in ('spring', 'summer') else 0, lawn * (1 if s != 'winter' else .5))[..., None]; mid = np.median(l[lawn > .5]); a[..., :3] = a[..., :3] * (1 - k) + tone(.5 + (l - mid) * 1.5, RAMP[s]) * k; a[..., 3] *= np.clip((.42 - f + (l - mid) * .5) / .24, 0, 1)
    else: k = green(a)[..., None]; a[..., :3] = a[..., :3] * (1 - k) + tone(l * 1.5, MUD) * k; a[..., 3] *= np.clip((.1 - f) / .14, 0, 1)
    return a
def fade(a, *sides):
    y, x = np.mgrid[0:a.shape[0], 0:a.shape[1]]; d = {'n': y, 's': a.shape[0] - 1 - y, 'o': x, 'e': a.shape[1] - 1 - x}; a = a.copy()
    for q in sides: a[..., 3] *= np.clip(d[q] / (.45 * P), 0, 1)
    return a
lap = 48; ramp = np.linspace(0, 1, lap)[:, None, None]; crop = slice(56, n - 56); Y, X = np.mgrid[0:160, 0:n] / P
rough = ndimage.gaussian_filter(np.random.default_rng(4).random((160, n)), 5); rough = (rough - rough.min()) / np.ptp(rough)
def trails(row, s, tag):
    straight, turn, tee, cross = (ground(row, s, q) for q in SHAPES); turn = turn[:, ::-1]
    loop = straight[lap:].copy(); loop[-lap:] = loop[-lap:] * (1 - ramp) + straight[:lap] * ramp
    end = straight[:160].copy(); end[..., 3] *= np.clip((Y - .5 - np.abs(X - 2.5) ** 2 * .5 - rough * .7) / .5, 0, 1)
    return {tag: loop[:, crop], tag + 'End': fade(end, 's')[:, crop], tag + 'Turn': fade(turn, 'o', 's'), tag + 'Tee': fade(tee, 'n', 's', 'o'), tag + 'Cross': fade(cross, 'n', 's', 'o', 'e')}
wet = {k: (pic(a), 0, 0, 1 / D) for k, a in trails(4, None, 'mud').items()}
for i, s in enumerate(SEASONS):
    for k, a in trails(i, s, 'trail').items(): pieces[s][k] = (pic(a), 0, 0, 1 / D)
    if s != 'winter': pieces[s].update(wet)
    if s != 'summer': a = KIT['fringe'][0]; pieces[s]['fringe'] = (pic(dye(a, RAMP[s], 1, 1.5, 0)), 0, 0, 1 / D)

# ---------- Empaquetado: una imagen por estación ----------
out = {}; back = {s: tuple(int(v) for v in RAMP[s][2]) for s in SEASONS}
for s in SEASONS:
    WIDE, x, y, row, places = 1536, 0, 0, 0, {}
    for name in sorted(pieces[s], key=lambda q: -pieces[s][q][0].height):
        w, h = pieces[s][name][0].size
        if x + w + 2 > WIDE: x, y, row = 0, y + row + 2, 0
        places[name] = (x, y); x += w + 2; row = max(row, h)
    atlas = Image.new('RGBA', (WIDE, y + row)); coords = {}
    for name, at in places.items(): im, ax, ay, k = pieces[s][name]; atlas.paste(im, at); coords[name] = [*at, *im.size, round(ax, 1), round(ay, 1), round(k, 4)]
    buf = io.BytesIO(); atlas.save(buf, 'WEBP', quality=86, alpha_quality=90, method=6); out[s] = (coords, base64.b64encode(buf.getvalue()).decode()); print(s, len(coords), 'piezas', atlas.size, len(buf.getvalue()) // 1024, 'KB')
    if len(sys.argv) > 5: b = Image.new('RGBA', atlas.size, (*back[s], 255)); b.alpha_composite(atlas); b.convert('RGB').save(pathlib.Path(sys.argv[5]) / f'estacion_{s}.png')
(SRC / 'seasons.js').write_text('// Generado por arte/estaciones.py. No editar a mano.\n// estación: { nombre: [x, y, ancho, alto, apoyo x, apoyo y, escala en pantalla] }\n'
    f'export const SEASON_KIT = {json.dumps({s: v[0] for s, v in out.items()})};\nexport const SEASON_URL = {{\n' + ''.join(f"  {s}: 'data:image/webp;base64,{v[1]}',\n" for s, v in out.items()) + '};\n')
