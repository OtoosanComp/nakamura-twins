"""Recorta la lámina de naturaleza y genera src/atlas.js (una sola imagen WebP + coordenadas).

Uso: python3 juego/arte/recortar.py ruta/environment_nature_resources_sheet.png
Necesita Pillow, numpy y scipy. La lámina viene en Family_Time_Nakamura_Asset_Pack_0_1.zip.
"""
import base64, io, json, pathlib, sys
import numpy as np
from PIL import Image
from scipy import ndimage

# nombre: (un punto dentro de la pieza, escala en pantalla, altura del apoyo desde abajo en píxeles de la lámina)
PIECES = {
    'oak0': ((332, 140), .56, 16), 'oak1': ((547, 150), .62, 24), 'sapling': ((180, 150), .5, 10),
    'pine0': ((1113, 150), .6, 22), 'pine1': ((1285, 170), .56, 16), 'dead': ((1425, 150), .5, 20), 'giant': ((852, 150), .8, 34),
    'stump': ((298, 360), .46, 16), 'log0': ((670, 355), .42, 26), 'log1': ((900, 357), .4, 24), 'log2': ((1130, 360), .4, 20), 'log3': ((1390, 350), .38, 16),
    'rock0': ((100, 485), .4, 26), 'rock1': ((310, 480), .42, 22), 'rock2': ((500, 475), .42, 18), 'rock3': ((675, 490), .4, 24),
    'boulder0': ((940, 480), .5, 32), 'boulder1': ((1395, 480), .48, 30),
    'step0': ((1155, 465), .5, 20), 'step1': ((1210, 474), .6, 14), 'step2': ((1127, 506), .5, 20),
    'grass0': ((75, 620), .36, 14), 'grass1': ((217, 610), .36, 14), 'grass2': ((370, 620), .34, 14),
    'fern': ((530, 610), .36, 22), 'leaf': ((697, 620), .34, 18),
    'flower0': ((845, 625), .3, 12), 'flower1': ((978, 625), .3, 12), 'flower2': ((1105, 620), .3, 12), 'flower3': ((1248, 620), .32, 14),
    'shroom0': ((83, 750), .26, 10), 'shroom1': ((205, 750), .26, 10), 'shroom2': ((320, 750), .26, 10),
    'berry': ((1430, 610), .4, 22), 'reeds': ((450, 780), .46, 16), 'waterfall': ((1140, 760), .9, 60),
    'shelter': ((380, 920), .52, 34), 'fire': ((115, 930), .42, 34),
    'iconWater': ((1390, 940), .15, 0), 'iconStone': ((850, 930), .15, 0), 'iconWood': ((660, 940), .15, 0), 'iconRope': ((1030, 930), .15, 0), 'iconBerry': ((1212, 940), .15, 0),
}
ICON = 64  # los iconos se guardan pequeños

sheet = Image.open(sys.argv[1]).convert('RGBA')
px = np.array(sheet).astype(np.float32)
px[..., 3] = np.clip((px[..., 3] - 40) / (215 - 40), 0, 1) * 255  # quita el halo borroso de la lámina
labels, _ = ndimage.label(ndimage.binary_dilation(px[..., 3] > 100, iterations=2))
boxes = ndimage.find_objects(labels)

def cut(point):
    x, y = point
    near = labels[y - 12:y + 12, x - 12:x + 12]
    n = np.bincount(near[near > 0]).argmax()
    box = boxes[n - 1]
    piece = px[box].copy()
    piece[ndimage.binary_dilation(labels[box] == n, iterations=2) == 0, 3] = 0  # sin restos de las piezas vecinas
    return piece

# El pasto de la lámina es verde oliva y el del suelo, verde vivo: se lleva al mismo tono, sin tocar troncos, piedras ni copas.
RAMP = np.array([[30, 52, 34], [62, 98, 46], [108, 143, 62], [152, 172, 72], [196, 206, 104]], float)  # de sombra a luz
GRASSY = {'oak0': .8, 'oak1': .82, 'pine0': .84, 'pine1': .82, 'giant': .78, 'sapling': .84, 'dead': .82}  # en los árboles, solo desde esta altura hacia abajo
SAME = ('icon', 'shelter', 'fire', 'waterfall', 'berry')
def greener(name, p):
    if name.startswith(SAME) and name != 'waterfall': return p
    r, g, b = p[..., 0], p[..., 1], p[..., 2]; h = p.shape[0]; y = np.mgrid[0:h, 0:p.shape[1]][0] / h; low = GRASSY.get(name, -1)
    k = np.clip((g / np.maximum(r, 1) - .9) / .1, 0, 1) * np.clip((g / np.maximum(b, 1) - 1.2) / .25, 0, 1) * np.clip((y - low) / .05, 0, 1)
    tone = np.clip((r * .3 + g * .59 + b * .11) / 255 * 1.05 - .1, 0, .62) / .62 * 4; i = np.minimum(tone.astype(int), 3); f = (tone - i)[..., None]
    out = p.copy(); out[..., :3] = p[..., :3] * (1 - k[..., None]) + (RAMP[i] * (1 - f) + RAMP[i + 1] * f) * k[..., None]; return out

pieces = {}
for name, (point, scale, lift) in PIECES.items():
    p = greener(name, cut(point))
    h, w = p.shape[:2]
    base = p[int(h * .82):, :, 3] > 128
    ax = float(np.mean(np.nonzero(base)[1])) if name not in ('log0', 'log1', 'log2', 'log3', 'shelter', 'waterfall') else w / 2
    img = Image.fromarray(p.astype(np.uint8))
    if name.startswith('icon'):
        k = ICON / max(w, h); img = img.resize((round(w * k), round(h * k)), Image.LANCZOS); w, h = img.size; ax = w / 2; scale = 1
    pieces[name] = (img, ax, h - lift, scale)

# Arbusto ya recolectado: el mismo, con las bayas del color de las hojas.
img, *rest = pieces['berry']
b = np.array(img).astype(np.float32)
r, g = b[..., 0], b[..., 1]
red = ndimage.binary_dilation((r > g * 1.25) & (r > 70), iterations=1)
lum = b[..., :3].max(axis=2)
for c, k in enumerate((.42, .52, .2)):
    b[..., c][red] = (lum * k + 12)[red]
pieces['bush'] = (Image.fromarray(np.clip(b, 0, 255).astype(np.uint8)), *rest)

# Empaquetado por filas, de más alta a más baja.
W, x, y, row, places = 1024, 0, 0, 0, {}
for name in sorted(pieces, key=lambda n: -pieces[n][0].height):
    w, h = pieces[name][0].size
    if x + w + 2 > W: x, y, row = 0, y + row + 2, 0
    places[name] = (x, y); x += w + 2; row = max(row, h)
atlas = Image.new('RGBA', (W, y + row))
coords = {}
for name, (px_, py) in places.items():
    img, ax, ay, scale = pieces[name]
    atlas.paste(img, (px_, py))
    coords[name] = [px_, py, *img.size, round(ax), round(ay), scale]
buf = io.BytesIO(); atlas.save(buf, 'WEBP', quality=86, alpha_quality=90, method=6)
out = pathlib.Path(__file__).parent.parent / 'src' / 'atlas.js'
out.write_text('// Generado por arte/recortar.py. No editar a mano.\n// nombre: [x, y, ancho, alto, apoyo x, apoyo y, escala en pantalla]\n'
    f'export const ATLAS = {json.dumps(coords)};\nexport const ATLAS_URL = \'data:image/webp;base64,{base64.b64encode(buf.getvalue()).decode()}\';\n')
if len(sys.argv) > 2: atlas.save(sys.argv[2])
print(f'{len(pieces)} piezas, {atlas.size}, {len(buf.getvalue()) // 1024} KB')
