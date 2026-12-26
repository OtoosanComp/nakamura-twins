"""Recorta construcción, objetos, animales y caminos, y genera src/kit.js (una sola imagen WebP + coordenadas).

Uso: python3 juego/arte/piezas.py construccion.png objetos.png animales.png caminos.png cama.webp hijas_poses.png otoosan_herramientas.png pasto.png recetas.webp balsa.png viajes_muebles.png viajes_objetos.png [vista_previa.png]
Necesita Pillow, numpy y scipy. Las hojas son de 4 columnas x 6 filas, con celdas de 432x384; la de la cama, de 4x4 con celdas de 512, y la del pasto es una sola loseta grande.
La de recetas no tiene celdas parejas: cada dibujo se busca por su recuadro. La de la balsa es de 2x2 con celdas de 1024: proa hacia +x, hacia +y, hacia -y y hacia -x. Las de los viajes de Niji son de 3x2 y de 4x4.
Una pieza de la hoja equivale a 2x2 losetas del juego: por eso paredes y cercas se cortan en tramos de una loseta.
"""
import base64, io, json, math, pathlib, re, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

D = 2.6                    # píxeles guardados por cada píxel de pantalla: nítido también con la cámara cercana
WALL, ROOF, FENCE = 84, 44, .27  # alto de la pared y del techo en pantalla, y escala vertical de las cercas

def load(path):
    px = np.array(Image.open(path).convert('RGBA')).astype(np.float32)
    px[..., 3] = np.clip((px[..., 3] - 60) / 150, 0, 1) * 255  # quita el halo borroso
    return px
con, obj, ani, cam, beds, kids, tools = map(load, sys.argv[1:8])
lawn = np.array(Image.open(sys.argv[8]).convert('RGBA')).astype(np.float32); GREEN = np.array([108, 143, 62], np.float32)  # el verde liso del pasto
cell = lambda sheet, row, col: sheet[row * 384:(row + 1) * 384, col * 432:(col + 1) * 432].copy()
pic = lambda a: Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), 'RGBA')
pieces = {}  # nombre: (imagen, apoyo x, apoyo y)

def keep(name, a, kx, ky, ax, ay):
    """Recorta lo vacío, escala a tamaño de pantalla (kx, ky) y anota el punto que se apoya en el suelo."""
    ys, xs = np.nonzero(a[..., 3] > 20); x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    im = pic(a[y0:y1, x0:x1]); im = im.resize((max(1, round(im.width * kx * D)), max(1, round(im.height * ky * D))), Image.LANCZOS)
    pieces[name] = (im, (ax - x0) * kx * D, (ay - y0) * ky * D)
def trim(name, im, ax, ay): box = im.getbbox(); pieces[name] = (im.crop(box), ax - box[0], ay - box[1])
def only(a, points):
    """Deja solo lo que cae dentro del contorno."""
    m = Image.new('L', (a.shape[1], a.shape[0])); ImageDraw.Draw(m).polygon([tuple(p) for p in points], fill=255)
    out = a.copy(); out[..., 3] *= np.array(m) / 255; return out
def sample(a, sx, sy):
    pre = a.copy(); pre[..., :3] *= pre[..., 3:] / 255
    out = np.stack([ndimage.map_coordinates(pre[..., c], [sy, sx], order=1, mode='constant') for c in range(4)], -1)
    out[..., :3] = np.where(out[..., 3:] > 1, out[..., :3] * 255 / np.maximum(out[..., 3:], 1), 0); return out

# ---------- Tramos de una loseta sobre el borde NO de la loseta ----------
def strip(name, a, x0, x1, ground, tall, ky, over=.5, cut=None):
    """Toma las columnas x0..x1, las ajusta a 30 px de ancho y cambia el alto sin torcer la inclinación. ground(x) es la línea del suelo en la hoja."""
    w, h = round((30 + over * 2) * D), round((tall + 27) * D); Y, X = np.mgrid[0:h, 0:w].astype(np.float32)
    across = (X + .5) / D - over; sx = x0 + across / 30 * (x1 - x0) - .5
    up = (tall + 18) + (15 - across) * .5 - (Y + .5) / D  # altura sobre el suelo, en píxeles de pantalla
    out = sample(a, sx, ground(sx) - up / ky)
    if cut is not None: out[up < cut, 3] = 0
    if tall == WALL: out[up > tall + .6, 3] = 0  # sin restos del poste vecino
    trim(name, pic(out), (15 + over) * D, (tall + 18) * D)
wall, window = cell(con, 0, 2), cell(con, 1, 0)
kw = WALL / 218
strip('wall0', wall, 96, 190, lambda x: 338 - (x - 98) * .5, WALL, kw); strip('wall1', wall, 150, 244, lambda x: 338 - (x - 98) * .5, WALL, kw)
strip('window', window, 144, 294, lambda x: 325 - (x - 172) * .5, WALL, kw)
strip('door', wall, 96, 190, lambda x: 338 - (x - 98) * .5, WALL, kw, cut=WALL * .8)
keep('wallPost', wall[:, :90], .319, kw, 70, 346)
fence, gate = cell(con, 2, 0), cell(con, 2, 1)
strip('fence', fence, 119, 251, lambda x: 303 - (x - 152) * .5, 48, FENCE, over=.3)
strip('gate', gate, 148, 290, lambda x: 316 - (x - 148) * .5, 48, FENCE, over=6)
keep('fencePost', fence[:, 60:104], .25, FENCE, 24, 334)
# La hoja de la puerta, vista de frente: el juego la inclina y la gira al abrir. leafLow es la de la cerca; leafTall, la de las casas, sin la curva de arriba.
def leaf(name, x0, x1, high, wide, tall):
    w, h = round(wide * D), round(tall * D); Y, X = np.mgrid[0:h, 0:w].astype(np.float32); sx = x0 + (X + .5) / w * (x1 - x0) - .5
    out = sample(gate, sx, 293 - (sx - 168) * .52 - (1 - (Y + .5) / h) * high); out[..., 3] = np.where(out[..., 3] > 120, 255, out[..., 3]); out[:, :3, :3] *= .45; out[:, -3:, :3] *= .45; trim(name, pic(out), 0, h)
leaf('leafLow', 165, 275, 152, 27.6, 152 * FENCE); leaf('leafTall', 165, 275, 122, 27.6, WALL * .8)
posts = gate.copy(); py, px = np.mgrid[0:384, 0:432]; posts[(px > 164) & (px < 277) & (py < 304 - (px - 168) * .52), 3] = 0; strip('gatePosts', posts, 148, 290, lambda x: 316 - (x - 148) * .5, 48, FENCE, over=6)

# ---------- Techo de dos aguas, de 2x2 losetas ----------
def roof():
    P = lambda x, y, z: ((x - y) * 30, (x + y) * 15 - z)
    e, front = 1.2, 1.14; low = WALL - ROOF * (e - 1)
    top_l, top_r, eave_l, eave_r, back = P(0, front, WALL + ROOF), P(0, -1, WALL + ROOF), P(e, front, low), P(e, -1, low), P(-e, front, low)
    ox, oy = 84, WALL + ROOF + 24; w, h = round(2 * ox * D), round((oy + 40) * D); Y, X = np.mgrid[0:h, 0:w].astype(np.float32); X = (X + .5) / D - ox; Y = (Y + .5) / D - oy
    def warp(a, src, dst):  # tres puntos de la hoja -> tres puntos de la pantalla
        A = np.linalg.solve(np.array([[*p, 1] for p in dst]), np.array(src, float)); return sample(a, A[0, 0] * X + A[1, 0] * Y + A[2, 0], A[0, 1] * X + A[1, 1] * Y + A[2, 1])
    art = cell(con, 1, 1); slope = warp(art, [(112, 150), (306, 62), (207, 322)], [top_l, top_r, eave_l]); gable = warp(art, [(112, 150), (207, 322), (32, 241)], [top_l, eave_l, back])
    edge = (eave_l[0] - top_l[0]) * (Y - top_l[1]) - (eave_l[1] - top_l[1]) * (X - top_l[0])  # a qué lado de la orilla del frente cae cada píxel
    slope[edge > 0, 3] = 0; gable[edge <= 0, 3] = 0
    out = Image.new('RGBA', (w, h)); d = ImageDraw.Draw(out); q = lambda p, dx=0, dy=0: ((p[0] + ox + dx) * D, (p[1] + oy + dy) * D)
    d.polygon([q(top_l, 0, 6), q(eave_l, -4, -1), q(back, 5, 3)], fill=(112, 72, 42, 255))  # tapa el triángulo del frente con tablas
    for i in range(1, 9): t = i / 9; x = back[0] + (eave_l[0] - back[0]) * t; y = back[1] + (eave_l[1] - back[1]) * t; peak = top_l[1] + abs(t - .5) * 2 * ((back[1] if t < .5 else eave_l[1]) - top_l[1]); d.line([q((x, max(peak + 7, -999))), q((x, y - 1))], fill=(82, 50, 30, 255), width=2)
    out.alpha_composite(pic(gable)); out.alpha_composite(pic(slope))
    trim('roof', out, ox * D, oy * D)
roof()

# ---------- Muebles ----------
K = 120 / 372  # la loseta de la hoja mide 372 px y ocupa 2x2 losetas del juego
keep('floor', cell(con, 0, 0), K, K, 216, 191)
# Cama grande: una vacía y, aparte, cada quien ya acostado (dormido y riendo) con sus manos sobre la manta. Se ponen encima de la vacía en cualquier combinación.
bunk = lambda row, col: beds[row * 512:(row + 1) * 512, col * 512:(col + 1) * 512].copy()
BED = .28; keep('bed', bunk(0, 0), BED, BED, 256, 379)
LYING = {
    'otoosan': [[(150, 196), (150, 178), (163, 158), (188, 152), (205, 158), (213, 152), (216, 165), (228, 175), (234, 190), (231, 200), (229, 215), (221, 228), (209, 235), (205, 241), (204, 251), (193, 261), (182, 258), (180, 245), (174, 229), (165, 216), (157, 208), (149, 186)],
                [(149, 205), (148, 190), (156, 175), (156, 158), (163, 168), (180, 162), (187, 155), (191, 162), (206, 162), (205, 157), (212, 164), (218, 172), (226, 178), (229, 192), (227, 205), (223, 222), (217, 237), (206, 244), (204, 251), (198, 263), (188, 263), (182, 257), (180, 250), (176, 239), (170, 227), (160, 215), (152, 205)]],
    'tsuki': [[(78, 221), (100, 217), (106, 207), (128, 199), (142, 182), (150, 183), (158, 205), (166, 215), (175, 228), (181, 244), (183, 256), (165, 263), (153, 270), (154, 279), (138, 291), (130, 286), (118, 289), (104, 286), (97, 266), (91, 236), (80, 226)],
              [(78, 222), (84, 218), (106, 220), (110, 213), (125, 205), (132, 203), (143, 185), (149, 187), (153, 204), (161, 214), (171, 226), (177, 240), (181, 254), (178, 263), (166, 265), (152, 272), (155, 280), (149, 288), (140, 291), (130, 286), (120, 290), (105, 292), (100, 284), (98, 268), (93, 250), (96, 242), (86, 237)]],
    'yami': [[(213, 151), (232, 148), (245, 141), (261, 137), (270, 120), (281, 123), (291, 149), (303, 163), (319, 166), (321, 177), (331, 190), (334, 201), (316, 207), (313, 213), (295, 215), (290, 211), (278, 216), (263, 223), (258, 227), (244, 223), (232, 216), (231, 200), (234, 190), (228, 175), (216, 165)],
             [(205, 153), (229, 152), (236, 147), (256, 144), (261, 137), (272, 122), (280, 129), (286, 149), (299, 159), (305, 170), (319, 170), (318, 183), (328, 190), (332, 203), (313, 207), (311, 213), (296, 219), (290, 215), (276, 223), (263, 223), (261, 233), (250, 235), (239, 229), (231, 223), (223, 222), (227, 205), (229, 192), (226, 178), (218, 172), (210, 162)]],
}
for who, looks in LYING.items():
    for i, (sheet_at, shape) in enumerate(zip([(0, 3), (3, 0)], looks)): keep(f'lie_{who}{i}', only(bunk(*sheet_at), shape), BED, BED, 256, 379)
# Camita. Con una niña dentro: se ve acostada de lado, con su bracito, y la manta hace el bulto del cuerpo. Dos cuadros, para que respire.
cot = cell(obj, 5, 2); COT = .235; keep('cot', cot, COT, COT, 216, 260)
blanket = only(cot, [(172, 146), (190, 134), (206, 135), (250, 153), (296, 172), (314, 182), (316, 224), (290, 236), (204, 278), (202, 236), (172, 236), (86, 196), (100, 183), (140, 158)])
Y, X = np.mgrid[0:384, 0:432].astype(np.float32)
HEAD = [(182, 240), (184, 172), (215, 150), (260, 140), (300, 128), (335, 132), (402, 190), (402, 262), (372, 334), (290, 338), (262, 332), (206, 324), (196, 306), (214, 288), (226, 268), (206, 256)]  # cabeza y bracito, por encima de la manta
def tucked(girl, tall):
    k = .69; a = np.deg2rad(22); c, s_ = np.cos(a), np.sin(a); u, v = X - 284, Y - 140  # la cabeza queda en la almohada y el cuerpo baja hacia los pies de la cama
    lay = lambda art: sample(art, 306 + (u * c - v * s_) / k, 236 + (u * s_ + v * c) / k)
    along = (X - 195) * .86 - (Y - 190) * .5; wide = (X - 195) * .5 + (Y - 190) * .86
    up = tall * np.exp(-(wide / 36) ** 2) * np.clip((along + 78) / 60, 0, 1) * np.clip((96 - along) / 30, 0, 1); top = sample(blanket, X, Y + up)
    slope = ndimage.gaussian_filter(np.gradient(up, axis=0) + np.gradient(up, axis=1) * .4, 5); top[..., :3] = np.clip(top[..., :3] * (1 - np.clip(slope, -.3, .5) * .6)[..., None], 0, 255)
    head = lay(only(girl, HEAD)); k = head[..., 3:] / 255; b = top[..., 3:] / 255 * (1 - k); o = k + b; return np.concatenate([(head[..., :3] * k + top[..., :3] * b) / np.maximum(o, 1e-6), o * 255], -1)
for hair, row in [('lavender', 1), ('copper', 4)]:
    for i, tall in enumerate((24, 27)): keep(f'lie_{hair}{i}', tucked(cell(kids, row, 0), tall), COT, COT, 216, 260)
keep('chest', cell(con, 3, 0), .205, .205, 216, 262); keep('table', cell(con, 3, 1), .31, .31, 215, 268); keep('bench', cell(con, 5, 2), .3, .3, 215, 262)
keep('fire', cell(con, 3, 2), .3, .3, 216, 306); keep('well', cell(con, 2, 2), .31, .31, 216, 318)
keep('logpile', cell(con, 4, 2), .29, .29, 216, 250); keep('plankpile', cell(con, 4, 3), .28, .28, 214, 248); keep('clothesline', cell(con, 5, 1), .32, .32, 215, 268)
for i, (row, col) in enumerate([(3, 3), (4, 0), (4, 1)]): keep(f'garden{i}', cell(con, row, col), K, K, 216, 206)
# Fuego: la llama se separa del dibujo y se ondula en FLAMES cuadros que se repiten sin salto. El apoyo es el pie de la llama.
FLAMES = 8
def flames(name, a, k, ax, ay, swing, pad=26):
    ys, xs = np.nonzero(a[..., 3] > 40); top, x0, x1 = ys.min(), xs.min(), xs.max(); y0 = max(0, top - pad); src = a[y0:ay + 8, max(0, x0 - pad):x1 + pad]; ox, oy = ax - max(0, x0 - pad), ay - y0
    Y, X = np.mgrid[0:src.shape[0], 0:src.shape[1]].astype(np.float32); tall = ay - top; up = np.clip((oy - Y) / tall, 0, 1.4)
    for i in range(FLAMES):
        t = 2 * np.pi * i / FLAMES; grow = 1 + .11 * np.sin(t) + .06 * np.sin(2 * t + 1); side = swing * up ** 1.4 * (np.sin(up * 5 - t) + .5 * np.sin(up * 9 - 2 * t + 1)); thin = 1 + .07 * np.sin(2 * t + up * 4)
        keep(f'{name}{i}', sample(src, ox + (X - ox) / thin + side, oy - (oy - Y) / grow), k, k, ox, oy)
torch = cell(con, 5, 0); torch[torch[..., 3] < 235, 3] = 0; keep('torch', torch, .24, .24, 160, 324); r, g, b = torch[..., 0], torch[..., 1], torch[..., 2]; hot = (r > 214) & (r - b > 95) & (torch[..., 3] > 0)
lab, n = ndimage.label(hot); size = np.bincount(lab.ravel()); size[0] = 0; tongue = ndimage.binary_dilation(ndimage.binary_fill_holes(lab == size.argmax()), iterations=2); burning = torch.copy(); burning[~tongue, 3] = 0
head = only(torch, [(222, 160), (229, 148), (240, 148), (246, 158), (250, 156), (261, 160), (263, 178), (256, 196), (250, 214), (238, 232), (150, 340), (140, 330), (196, 236), (206, 214), (212, 178)]); cool = head[..., 0] - head[..., 2] < 150
head[(~cool) & (head[..., 0] > 236), 3] = 0; Y, X = np.mgrid[0:384, 0:432]; whole = burning.copy(); inner = tongue & (np.abs(X - 236) < 26) & (Y > 140); whole[inner & ((r < 236) | (g < 150)), :3] = (255, 226, 92)  # detrás del palo la llama sigue
keep('torchStick', head, .24, .24, 160, 324); flames('torchFire', whole, .24, 236, 196, 7)
hearth = cell(con, 3, 2); r, g, b = hearth[..., 0], hearth[..., 1], hearth[..., 2]; Y, X = np.mgrid[0:384, 0:432]; glow = hearth.copy(); glow[~((r > 222) & (g > 92) & (r - b > 110) & (Y > 246) & (Y < 286) & (X > 180) & (X < 254)), 3] = 0; flames('hearthFire', glow, .3, 216, 284, 4)
lamp = cell(con, 0, 1); im = pic(lamp); d = ImageDraw.Draw(im)  # al gancho le cuelga un farol
d.rectangle((262, 176, 292, 220), fill=(58, 48, 46, 255)); d.rectangle((267, 184, 287, 214), fill=(255, 205, 96, 255)); d.rectangle((272, 190, 282, 210), fill=(255, 240, 180, 255)); d.polygon([(258, 178), (277, 164), (296, 178)], fill=(74, 62, 58, 255))
keep('lamp', np.array(im).astype(np.float32), .3, .3, 212, 324)

# ---------- Objetos ----------
def thing(name, a, size): # se guarda con el centro de abajo como apoyo; size es el lado mayor en pantalla
    ys, xs = np.nonzero(a[..., 3] > 20); k = size / max(xs.max() - xs.min(), ys.max() - ys.min()); keep(name, a, k, k, (xs.min() + xs.max()) / 2, ys.max())
for name, row, col, size in [('fish', 2, 0, 28), ('grill', 2, 1, 28), ('egg', 2, 3, 22), ('log', 3, 0, 48), ('plank', 3, 1, 42), ('bucket', 3, 2, 27), ('basket', 3, 3, 28),
                             ('hammer', 4, 1, 30), ('rodIcon', 4, 2, 28), ('blueprint', 4, 3, 28), ('drop', 5, 0, 26), ('meat', 5, 1, 26), ('heart', 5, 3, 26)]: thing(name, cell(obj, row, col), size)
rod = only(cell(obj, 4, 2), [((x - 800) * 1.08, (y - 1424) * 1.08) for x, y in [(845, 1705), (1130, 1455), (1160, 1475), (1002, 1640), (1000, 1732), (862, 1752)]]); keep('rod', rod, .2, .2, 70, 330)
thing('soup', only(cell(con, 3, 2), [((x - 960) * .9, y * .9) for x, y in [(1146, 200), (1160, 188), (1178, 166), (1200, 156), (1224, 166), (1242, 188), (1254, 200), (1252, 245), (1232, 268), (1200, 276), (1168, 268), (1148, 245)]]), 26)
for name, row, col, size in [('milk', 4, 0, 27), ('wool', 4, 1, 27), ('rawMeat', 4, 2, 28), ('pick', 5, 0, 28), ('axe', 5, 1, 28), ('roast', 5, 2, 28), ('rock', 5, 3, 26)]: thing(name, cell(tools, row, col), size)
ripe = cell(con, 4, 1); part = ripe[198:266, 186:229]; r, g, b = part[..., 0], part[..., 1], part[..., 2]; food = ((r > 170) & (g < r * .75) & (b < 90)) | ((g > r * 1.15) & (g > 60)); lab, n = ndimage.label(ndimage.binary_dilation(food, iterations=2)); food = lab == np.bincount(lab[lab > 0]).argmax(); part[..., 3] = food * 255; part[:3, 26:, 3] = part[3:16, 39:, 3] = 0; thing('veg', part, 28)
seeds = Image.new('RGBA', (120, 100)); ds = ImageDraw.Draw(seeds)
for x, y in [(30, 60), (58, 74), (88, 58), (48, 34), (76, 30)]: ds.ellipse((x - 13, y - 18, x + 13, y + 18), fill=(72, 46, 30, 255)); ds.ellipse((x - 9, y - 14, x + 9, y + 14), fill=(206, 160, 98, 255)); ds.ellipse((x - 5, y - 10, x + 1, y - 2), fill=(240, 212, 160, 255))
thing('seeds', np.array(seeds).astype(np.float32), 24)

# ---------- Recetas, cosechas y regalos: cada dibujo por su recuadro, sin los pedazos de los vecinos ----------
food = load(sys.argv[9]); blobs, _ = ndimage.label(ndimage.binary_dilation(food[..., 3] > 60, iterations=2)); middle = [(o[0].start + o[0].stop, o[1].start + o[1].stop) for o in ndimage.find_objects(blobs)]
def picked(x0, y0, x1, y1):
    mine = [i + 1 for i, (y, x) in enumerate(middle) if x0 * 2 < x < x1 * 2 and y0 * 2 < y < y1 * 2]; a = food.copy(); a[~np.isin(blobs, mine), 3] = 0; return a
for name, box, size in [('skewer', (60, 40, 380, 340), 28), ('stew', (480, 40, 830, 340), 29), ('fishsoup', (920, 30, 1240, 340), 29), ('omelet', (1330, 80, 1700, 330), 29),
                        ('bread', (60, 380, 380, 630), 27), ('pie', (470, 380, 830, 630), 29), ('jam', (970, 370, 1200, 632), 27), ('cheese', (1350, 380, 1680, 640), 28), ('yogurt', (1360, 660, 1660, 895), 27),
                        ('salad', (50, 905, 380, 1150), 28), ('tea', (520, 905, 800, 1155), 28), ('honeymilk', (960, 900, 1250, 1160), 28), ('squash', (1330, 905, 1690, 1150), 29),
                        ('wheat', (80, 1146, 360, 1372), 28), ('pumpkin', (510, 1146, 780, 1370), 27), ('carrot', (940, 1150, 1215, 1375), 28), ('corn', (1380, 1146, 1640, 1370), 28), ('yarn', (950, 1340, 1200, 1550), 28),
                        ('tomato', (100, 1550, 330, 1750), 26), ('potato', (520, 1555, 770, 1745), 26), ('mushroom', (970, 1535, 1200, 1756), 27), ('honey', (1410, 1545, 1640, 1770), 28),
                        ('bouquet', (90, 1744, 345, 1990), 29), ('brush', (520, 1745, 775, 1960), 28), ('necklace', (960, 1754, 1195, 1960), 28), ('toyfish', (1320, 1760, 1518, 1930), 27), ('wand', (1484, 1750, 1712, 1960), 30)]: thing(name, picked(*box), size)

# ---------- El puerto: muelle de 5 losetas de largo hacia el agua (-x) y la balsa-tienda en sus cuatro rumbos ----------
PIER = .4545; pier = picked(1180, 1930, 1720, 2300); on = lambda pts: [(1180 + x / 2, 1930 + y / 2) for x, y in pts]
cut = only(pier, on([(20, 380), (84, 380), (176, 300), (180, 345), (100, 470), (20, 470)])); pier[cut[..., 3] > 0, 3] = 0  # el postecito suelto y su cuerda: el juego amarra la balsa cuando llega
keep('pier', pier, PIER, PIER, 1472.5, 2135)
for i, pts in enumerate([[(172, 250), (244, 250), (244, 480), (172, 480)], [(418, 376), (492, 376), (492, 600), (418, 600)], [(696, 496), (770, 496), (770, 720), (696, 720)]]): keep(f'pierPost{i}', only(pier, on(pts)), PIER, PIER, 1472.5, 2135)  # los de enfrente, para tapar a quien pasa por detrás
raft = load(sys.argv[10]); RAFT = .2178
for name, row, col in [('raftE', 0, 0), ('raftS', 0, 1), ('raftN', 1, 0), ('raftW', 1, 1)]:
    a = raft[row * 1024:(row + 1) * 1024, col * 1024:(col + 1) * 1024].copy(); keep(name, a, RAFT, RAFT, 512, [636, 636, 636, 636][row * 2 + col] - (0 if row == 0 else 0))

# ---------- Animales: siempre de perfil hacia la derecha. El primer cuadro de la gallina y del cerdo tiene otro color, así que no se usa ----------
for name, sheet, row, k in [('pig', ani, 0, .175), ('sheep', ani, 1, .19), ('cow', ani, 2, .245), ('deer', ani, 3, .235), ('boar', ani, 4, .2), ('fox', ani, 5, .172), ('chicken', obj, 0, .105), ('rabbit', obj, 1, .11)]:
    for f in range(4):
        a = cell(sheet, row, [2, 1, 2, 3][f] if name in ('chicken', 'pig') else f); lab, _ = ndimage.label(ndimage.binary_dilation(a[..., 3] > 100, iterations=2)); a[lab != np.bincount(lab[lab > 0]).argmax(), 3] = 0
        ys, xs = np.nonzero(a[..., 3] > 100); body = xs[ys < ys.min() + (ys.max() - ys.min()) * .6]; ground = ys.max()
        if name == 'rabbit' and f == 2: ground += 26  # en pleno salto
        keep(f'{name}{f}', a, k, k, (body.min() + body.max()) / 2, ground)

# ---------- Caminos: se enderezan vistos desde arriba, 2 losetas de largo por 1 de ancho ----------
N, E, S, O = (215, 96.5), (412, 211), (215, 326), (18.4, 211)
for col, name, u0, u1, v1 in [(0, 'sand', .33, .70, 1), (1, 'stone', .29, .69, 1), (2, 'planks', .265, .735, .889), (3, 'dirt', .34, .69, 1)]:
    h, w = 176, 88; Y, X = np.mgrid[0:h, 0:w].astype(np.float32); u = u0 + (X + .5) / w * (u1 - u0); v = .03 + (Y + .5) / h * (v1 - .06)
    out = sample(cell(cam, 0, col), N[0] + u * (E[0] - N[0]) + v * (O[0] - N[0]), N[1] + u * (E[1] - N[1]) + v * (O[1] - N[1])); out[..., 3] = 255
    r, g, b = out[..., 0], out[..., 1], out[..., 2]; grass = g > r * 1.06  # el mismo verde del suelo
    for c, m_ in enumerate((.8, 1.02, .46)): out[..., c][grass] = (g * m_)[grass]
    pieces['way_' + name] = (pic(out), 0, 0)

# ---------- Senderos del bosque: las mismas piezas de la hoja vistas desde arriba, con su orilla de pasto. Una pieza abarca 5x5 losetas y el camino, 2 ----------
SPAN, P = 5, 64  # losetas por pieza y píxeles por loseta
def ground(row, col=0):
    n = SPAN * P; Y, X = np.mgrid[0:n, 0:n].astype(np.float32); u = (X + .5) / n; v = (Y + .5) / n; m = .012; u = m + u * (1 - 2 * m); v = m + v * (1 - 2 * m)
    out = sample(cell(cam, row, col), N[0] + u * (E[0] - N[0]) + v * (O[0] - N[0]), N[1] + u * (E[1] - N[1]) + v * (O[1] - N[1])); r, g, b = out[..., 0], out[..., 1], out[..., 2]
    grass = g > r * 1.03; lab, _ = ndimage.label(~grass & (out[..., 3] > 200)); road = lab == np.bincount(lab[n // 2 - 30:n // 2 + 30, n // 2 - 30:n // 2 + 30].ravel())[1:].argmax() + 1
    road = ndimage.binary_closing(np.pad(road, 20, mode='edge'), iterations=14)[20:-20, 20:-20]; far = ndimage.distance_transform_edt(~road) / P
    light = (r * .3 + g * .59 + b * .11) / 255; tone = np.clip((light - .22) / .42, 0, 1)[..., None]; olive = np.array([58, 94, 44]) * (1 - tone) + np.array([146, 178, 76]) * tone  # al tono del suelo
    k = np.clip((g / np.maximum(r, 1) - 1.0) / .12, 0, 1)[..., None]; out[..., :3] = out[..., :3] * (1 - k) + olive * k
    out[..., 3] = 255 * np.clip((.42 - far + (light - .4) * .5) / .22, 0, 1); return out
def fade(a, *sides):  # se desvanece hacia esas orillas, para empalmar sin que se note
    n, m = a.shape[:2]; y, x = np.mgrid[0:n, 0:m]; d = {'n': y, 's': n - 1 - y, 'o': x, 'e': m - 1 - x}; a = a.copy()
    for s in sides: a[..., 3] *= np.clip(d[s] / (.45 * P), 0, 1)
    return a
straight, turn, cross = ground(0), ground(2), ground(4)
lap = 48; ramp = np.linspace(0, 1, lap)[:, None, None]; loop = straight[lap:].copy(); loop[-lap:] = loop[-lap:] * (1 - ramp) + straight[:lap] * ramp  # la recta se repite sin costura
tee = cross.copy(); half = np.clip((np.mgrid[0:SPAN * P, 0:SPAN * P][1] / P - 2.1) / .8, 0, 1)[..., None]; tee = tee * (1 - half) + straight * half  # cruce sin el brazo de la derecha
rough = ndimage.gaussian_filter(np.random.default_rng(4).random((160, SPAN * P)), 5); rough = (rough - rough.min()) / np.ptp(rough); Y, X = np.mgrid[0:160, 0:SPAN * P] / P
end = straight[:160].copy(); end[..., 3] *= np.clip((Y - .5 - np.abs(X - 2.5) ** 2 * .5 - rough * .7) / .5, 0, 1)
crop = slice(56, SPAN * P - 56)
for name, a in [('trail', loop[:, crop]), ('trailEnd', fade(end, 's')[:, crop]), ('trailTurn', fade(turn, 'o', 's')), ('trailTee', fade(tee, 'n', 's', 'o')), ('trailCross', fade(cross, 'n', 's', 'o', 'e'))]: pieces[name] = (pic(a), 0, 0)

# ---------- Orilla de pasto para los caminos que se construyen: el hombro izquierdo del camino, sin el camino. Se repite cada LOOP losetas ----------
def fringe(reach=.62, over=.36):
    b = ground(0); a = b[lap:].copy(); a[-lap:] = a[-lap:] * (1 - ramp) + b[:lap] * ramp; r, g = a[..., 0], a[..., 1]; grass = ndimage.binary_opening(np.pad((g > r * 1.03) & (a[..., 3] > 30), 8, mode='edge'), iterations=3)[8:-8, 8:-8]
    lab, _ = ndimage.label(grass); left = np.isin(lab, np.setdiff1d(lab[:, int(.9 * P):int(1.05 * P)], [0])); left |= np.mgrid[0:left.shape[0], 0:left.shape[1]][1] < 1.05 * P; left = ndimage.binary_closing(np.pad(left, 12, mode='edge'), iterations=4)[12:-12, 12:-12]; left = np.logical_and.accumulate(left, axis=1); x = int(np.median([np.nonzero(~row)[0][0] for row in left[:, int(1.05 * P):]])) + int(1.05 * P)
    left[:, x + int(.17 * P):] = False; left = ndimage.binary_opening(np.pad(left, 12, mode='edge'), np.ones((11, 3)))[12:-12, 12:-12]  # sin mechones sueltos
    a[..., 3] *= np.clip(ndimage.gaussian_filter(left.astype(np.float32), 1.1) * 1.6 - .3, 0, 1); return a[:, x - int(reach * P):x + int(over * P)]
pieces['fringe'] = (pic(fringe()), 0, 0)

# ---------- Matas de pasto: se recortan de la loseta grande y el juego las reparte por el suelo ----------
def tuft(name, cx, cy, box):
    k = 1.152; x0, y0 = int((cx - 55) * k) + box[0], int((cy - 38) * k) + box[1]; a = lawn[y0:y0 + box[3] - box[1], x0:x0 + box[2] - box[0]].copy(); far = np.abs(a[..., :3] - GREEN).max(-1)
    a[..., 3] = np.clip((far - 10) / 14, 0, 1) * 255; ys, xs = np.nonzero(a[..., 3] > 100); keep(name, a, .3, .3, (xs.min() + xs.max()) / 2, ys.max() - 2)
for i, (cx, cy, *box) in enumerate([(857, 590, 38, 25, 105, 58), (625, 640, 34, 24, 112, 68), (735, 690, 38, 20, 108, 58), (680, 735, 36, 18, 90, 68), (1025, 560, 30, 22, 96, 66), (1350, 745, 36, 24, 100, 62), (1360, 640, 20, 38, 104, 78),
                                       (1200, 725, 32, 20, 100, 60), (1015, 510, 36, 30, 88, 58), (1035, 842, 30, 22, 90, 58), (1095, 525, 8, 20, 98, 52), (1110, 828, 40, 34, 84, 62), (885, 532, 8, 18, 124, 82), (590, 695, 0, 14, 98, 87), (1080, 897, 18, 14, 110, 72), (1430, 740, 0, 26, 108, 66)]): tuft(f'tuft{i}', cx, cy, box)

# ---------- Árbol de estrellas y su semilla: el roble del bosque con hojas moradas y luces ----------
src = (pathlib.Path(__file__).parent.parent / 'src' / 'atlas.js').read_text(); oak = json.loads(re.search(r'"oak1": (\[[^]]*\])', src).group(1)); sheet = Image.open(io.BytesIO(base64.b64decode(re.search(r'base64,([^\']+)', src).group(1)))).convert('RGBA')
k = oak[6] * D * 1.0; tree = sheet.crop((oak[0], oak[1], oak[0] + oak[2], oak[1] + oak[3])).resize((round(oak[2] * k), round(oak[3] * k)), Image.LANCZOS); a = np.asarray(tree).astype(np.float32).copy()
r, g, b = a[..., 0], a[..., 1], a[..., 2]; leaf = np.clip((g / np.maximum(r, 1) - .98) / .1, 0, 1)[..., None] * (np.mgrid[0:a.shape[0], 0:a.shape[1]][0] < a.shape[0] * .72)[..., None]; light = np.clip((r * .3 + g * .59 + b * .11) / 175, 0, 1)[..., None]
violet = np.array([38, 28, 84]) * (1 - light) + np.array([176, 160, 255]) * light; mix = np.clip((np.mgrid[0:a.shape[0], 0:a.shape[1]][1] / a.shape[1])[..., None] * 1.2 - .1, 0, 1); blue = np.array([24, 40, 92]) * (1 - light) + np.array([150, 200, 255]) * light
a[..., :3] = a[..., :3] * (1 - leaf) + (violet * (1 - mix * .6) + blue * mix * .6) * leaf; tree = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
def star(size, color, edge=None, soft=.46):  # estrella de cinco puntas, dibujada en grande y reducida
    n = size * 4; im = Image.new('RGBA', (n, n)); d = ImageDraw.Draw(im); pts = [(n / 2 + math.sin(i * math.pi / 5) * n * (.44 if i % 2 == 0 else .44 * soft), n / 2 - math.cos(i * math.pi / 5) * n * (.44 if i % 2 == 0 else .44 * soft)) for i in range(10)]
    if edge: d.line([*pts, pts[0], pts[1]], fill=edge, width=max(2, n // 13), joint='curve')
    d.polygon(pts, fill=color); return im.resize((size, size), Image.LANCZOS)
rnd = np.random.default_rng(8); solid = leaf[..., 0] * (a[..., 3] > 220); solid = ndimage.minimum_filter(solid, 15); ys, xs = np.nonzero(solid > .6); spots = []
for i in rnd.permutation(len(ys)):
    if len(spots) > 20: break
    if all(math.hypot(xs[i] - u, ys[i] - v) > 24 for u, v in spots): spots.append((int(xs[i]), int(ys[i])))
for i, (u, v) in enumerate(spots): z = (15, 11, 19)[i % 3]; tree.alpha_composite(star(z, (255, 240, 170, 255), (120, 96, 190, 200)), (max(0, u - z // 2), max(0, v - z // 2)))
pieces['startree'] = (tree, oak[4] * k, oak[5] * k)
seed = Image.new('RGBA', (72, 72)); glowing = Image.new('RGBA', (72, 72)); ImageDraw.Draw(glowing).ellipse((8, 8, 64, 64), fill=(170, 150, 255, 120)); seed.alpha_composite(glowing.filter(ImageFilter.GaussianBlur(7))); seed.alpha_composite(star(56, (255, 214, 98, 255), (92, 58, 20, 255), .55), (8, 8)); seed.alpha_composite(star(28, (255, 246, 200, 255), None, .55), (20, 20))
pieces['starseed'] = (seed, 36, 66)

# ---------- Lo que Niji trae de sus viajes (¡arruina la sorpresa!). Cada dibujo se asigna a la celda donde cae su centro ----------
def cells(path, cols, rows):
    a = load(path); lab, _ = ndimage.label(ndimage.binary_dilation(a[..., 3] > 60, iterations=2)); h, w = a.shape[:2]; where = [(int((o[0].start + o[0].stop) / 2 / h * rows), int((o[1].start + o[1].stop) / 2 / w * cols)) for o in ndimage.find_objects(lab)]
    def one(row, col): b = a.copy(); b[~np.isin(lab, [i + 1 for i, v in enumerate(where) if v == (row, col)]), 3] = 0; return b
    return one
far = cells(sys.argv[11], 3, 2)
for name, row, col, k, ax, ay in [('chime', 0, 0, .152, 221, 588), ('hammock', 0, 1, .1615, 1011, 487), ('scarecrow', 0, 2, .148, 1726, 638), ('musicbox', 1, 0, .1, 302, 1203), ('kotatsu', 1, 1, .1665, 1043, 1052)]: keep(name, far(row, col), k, k, ax, ay)
thing('parcel0', far(1, 2), 30); far = cells(sys.argv[12], 4, 4)
for i, (name, size) in enumerate([('raincan', 29), ('starsegg', 27), ('kite', 30), ('firelamp', 29), ('conch', 28), ('shavedice', 28), ('goldhook', 28), ('windboots', 29), ('mooncake', 28), ('homebell', 29), ('starpick', 29), ('snowglobe', 28), ('cocoa', 29), ('catplush', 29), ('jadepaw', 29), ('parcel1', 30)]): thing(name, far(i // 4, i % 4), size)
keep('kiteFly', only(far(0, 2), [((x - 870) * 2048 / 850, y * 2048 / 850) for x, y in [(1326, 24), (1460, 24), (1516, 120), (1516, 210), (1470, 210), (1436, 158), (1376, 128), (1343, 92), (1326, 76)]]), .13, .13, 1115, 200)
def tint(name, new, colors): # cambia el color según la luz y lo de lado a lado, sin tocar rojos ni amarillos vivos
    im, ax, ay = pieces[name]; a = np.asarray(im).astype(np.float32).copy(); r, g, b = a[..., 0], a[..., 1], a[..., 2]; light = np.clip((r * .3 + g * .59 + b * .11) / 215, 0, 1)[..., None]; vivid = np.clip((r - np.minimum(g, b)) / np.maximum(r, 1) * 3.4 - 1.7, 0, 1)[..., None] * (r > 120)[..., None]
    x = np.mgrid[0:a.shape[0], 0:a.shape[1]][1] / a.shape[1] * (len(colors) - 1); i = np.minimum(x.astype(int), len(colors) - 2); f = (x - i)[..., None]; c = np.array(colors, np.float32); hue = c[i] * (1 - f) + c[i + 1] * f; dyed = np.where(light < .5, hue * light * 2 * .85 + 14, hue * .85 + (255 - hue * .85) * (light * 2 - 1) * .8); a[..., :3] = a[..., :3] * vivid + dyed * (1 - vivid); pieces[new] = (pic(a), ax, ay)
for f in range(4): tint(f'chicken{f}', f'starhen{f}', [(255, 168, 196), (222, 170, 255), (160, 190, 255), (160, 232, 220)])
for i, c in [(2, (232, 150, 96)), (3, (214, 112, 140))]: im, ax, ay = pieces['parcel0']; a = np.asarray(im).astype(np.float32).copy(); light = np.clip(a[..., :3].mean(-1) / 200, 0, 1.2)[..., None]; a[..., :3] = np.clip(np.where(light < .75, np.array(c) * light / .75, np.array(c) + (np.array([255, 246, 232]) - np.array(c)) * (light - .75) / .35), 0, 255); pieces[f'parcel{i}'] = (pic(a), ax, ay)

# ---------- Empaquetado por filas ----------
WIDE, x, y, row, places = 2048, 0, 0, 0, {}
for name in sorted(pieces, key=lambda n: -pieces[n][0].height):
    w, h = pieces[name][0].size
    if x + w + 2 > WIDE: x, y, row = 0, y + row + 2, 0
    places[name] = (x, y); x += w + 2; row = max(row, h)
atlas = Image.new('RGBA', (WIDE, y + row)); coords = {}
for name, at in places.items(): im, ax, ay = pieces[name]; atlas.paste(im, at); coords[name] = [*at, *im.size, round(ax, 1), round(ay, 1), round(1 / D, 4)]
buf = io.BytesIO(); atlas.save(buf, 'WEBP', quality=88, alpha_quality=92, method=6)
(pathlib.Path(__file__).parent.parent / 'src' / 'kit.js').write_text('// Generado por arte/piezas.py. No editar a mano.\n// nombre: [x, y, ancho, alto, apoyo x, apoyo y, escala en pantalla]\n'
    f'export const WALL_TALL = {WALL}, ROOF_TALL = {ROOF};\nexport const KIT = {json.dumps(coords)};\nexport const KIT_URL = \'data:image/webp;base64,{base64.b64encode(buf.getvalue()).decode()}\';\n')
if len(sys.argv) > 13:
    back = Image.new('RGBA', atlas.size, (108, 143, 62, 255)); back.alpha_composite(atlas); d = ImageDraw.Draw(back)
    for name, (px, py) in places.items(): ax, ay = pieces[name][1:]; d.text((px + 2, py + 2), name, fill='white'); d.line((px + ax - 6, py + ay, px + ax + 6, py + ay), fill='red'); d.line((px + ax, py + ay - 6, px + ax, py + ay + 6), fill='red')
    back.convert('RGB').save(sys.argv[13])
print(f'{len(pieces)} piezas, {atlas.size}, {len(buf.getvalue()) // 1024} KB')
