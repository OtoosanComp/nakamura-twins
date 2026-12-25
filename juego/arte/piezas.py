"""Recorta construcción, objetos, animales y caminos, y genera src/kit.js (una sola imagen WebP + coordenadas).

Uso: python3 juego/arte/piezas.py construccion.png objetos.png animales.png caminos.png [vista_previa.png]
Necesita Pillow, numpy y scipy. Las cuatro hojas son de 4 columnas x 6 filas, con celdas de 432x384.
Una pieza de la hoja equivale a 2x2 losetas del juego: por eso paredes y cercas se cortan en tramos de una loseta.
"""
import base64, io, json, pathlib, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

D = 2.6                    # píxeles guardados por cada píxel de pantalla: nítido también con la cámara cercana
WALL, ROOF, FENCE = 84, 44, .27  # alto de la pared y del techo en pantalla, y escala vertical de las cercas

def load(path):
    px = np.array(Image.open(path).convert('RGBA')).astype(np.float32)
    px[..., 3] = np.clip((px[..., 3] - 60) / 150, 0, 1) * 255  # quita el halo borroso
    return px
con, obj, ani, cam = map(load, sys.argv[1:5])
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
bed = cell(con, 1, 2)
def three_pillows(bed):
    """La lámina trae dos almohadas y ahí duermen tres: se estrecha la primera y se pone tres veces."""
    shape = lambda pts: np.array(ImageDraw.Draw(m := Image.new('L', (432, 384))).polygon([tuple(q) for q in pts], fill=255) or m) > 0
    one = shape([(72, 155), (129, 125), (134, 124), (140, 128), (141, 135), (169, 163), (166, 168), (105, 198), (100, 192), (88, 186), (78, 171)]); two = shape([(142, 121), (200, 96), (206, 99), (233, 137), (171, 164), (146, 138)])
    pillow = bed.copy(); pillow[~one, 3] = 0; old = ndimage.binary_dilation(one | two, iterations=2); Y, X = np.mgrid[0:384, 0:432].astype(np.float32); join = 184 - (X - 62) * .5  # donde el colchón toca la cabecera
    wood = np.array([112, 74, 44]) + (np.sin((Y + X * .5) * .9) * 7)[..., None]; cloth = np.array([206, 186, 155]) + np.zeros((384, 432, 1)); fill = old & (X > 64) & (X < 226); bed = bed.copy()
    bed[fill, :3] = np.where((Y < join)[..., None], wood, cloth)[fill]
    for cx, cy in [(196, 121), (158, 140), (120, 159)]:  # de atrás hacia delante
        dx, dy = X - cx, Y - cy; along, deep = (dx - 2 * dy) / 4, (dx + 2 * dy) / 4; along = along / .74  # a lo largo de la cabecera se estrecha; a lo hondo queda igual
        p = sample(pillow, 120.5 + 2 * (along + deep), 161 + (deep - along)); k = p[..., 3:] / 255; bed[..., :3] = bed[..., :3] * (1 - k) + p[..., :3] * k
    front = np.array(only(cell(con, 1, 2), [(103, 197), (125, 186), (150, 176), (200, 150), (236, 133), (262, 130), (300, 160), (250, 256), (218, 304), (100, 243)])); k = front[..., 3:] / 255; bed[..., :3] = bed[..., :3] * (1 - k) + front[..., :3] * k; return bed
bed = three_pillows(bed); keep('bed', bed, .345, .345, 216, 264)
keep('bedTop', only(bed, [(103, 197), (125, 186), (150, 176), (200, 150), (236, 133), (262, 130), (286, 139), (320, 160), (352, 178), (366, 186), (366, 200), (250, 256), (236, 247), (222, 250), (218, 304), (150, 272), (124, 258), (100, 243)]), .345, .345, 216, 264)
cot = cell(obj, 5, 2); keep('cot', cot, .215, .215, 216, 260)
keep('cotTop', only(cot, [(172, 146), (190, 134), (206, 135), (250, 153), (296, 172), (314, 182), (316, 224), (290, 236), (204, 278), (202, 236), (172, 236), (86, 196), (100, 183), (140, 158)]), .215, .215, 216, 260)
cradle = cell(con, 1, 3); keep('cradle', cradle, .25, .25, 216, 257)
keep('cradleTop', only(cradle, [(202, 196), (322, 143), (345, 120), (345, 250), (180, 322), (180, 190)]), .25, .25, 216, 257)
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
for name, row, col, size in [('fish', 2, 0, 28), ('grill', 2, 1, 28), ('roast', 2, 2, 26), ('egg', 2, 3, 22), ('log', 3, 0, 48), ('plank', 3, 1, 42), ('bucket', 3, 2, 27), ('basket', 3, 3, 28),
                             ('axe', 4, 0, 28), ('hammer', 4, 1, 30), ('rodIcon', 4, 2, 28), ('blueprint', 4, 3, 28), ('drop', 5, 0, 26), ('meat', 5, 1, 26), ('heart', 5, 3, 26)]: thing(name, cell(obj, row, col), size)
rod = only(cell(obj, 4, 2), [((x - 800) * 1.08, (y - 1424) * 1.08) for x, y in [(845, 1705), (1130, 1455), (1160, 1475), (1002, 1640), (1000, 1732), (862, 1752)]]); keep('rod', rod, .2, .2, 70, 330)
thing('soup', only(cell(con, 3, 2), [((x - 960) * .9, y * .9) for x, y in [(1146, 200), (1160, 188), (1178, 166), (1200, 156), (1224, 166), (1242, 188), (1254, 200), (1252, 245), (1232, 268), (1200, 276), (1168, 268), (1148, 245)]]), 26)
milk = cell(obj, 3, 2); r, g, b = milk[..., 0], milk[..., 1], milk[..., 2]; wet = ndimage.binary_dilation(ndimage.binary_opening((b > r + 18) & (b > g - 6), iterations=2), iterations=3) & (b > r - 5); light = milk[..., :3].mean(-1); milk[wet, :3] = (np.array([246, 242, 232]) * np.clip(light / 150, .82, 1.05)[..., None])[wet]; thing('milk', milk, 26)
ripe = cell(con, 4, 1); part = ripe[198:266, 186:229]; r, g, b = part[..., 0], part[..., 1], part[..., 2]; food = ((r > 170) & (g < r * .75) & (b < 90)) | ((g > r * 1.15) & (g > 60)); lab, n = ndimage.label(ndimage.binary_dilation(food, iterations=2)); food = lab == np.bincount(lab[lab > 0]).argmax(); part[..., 3] = food * 255; thing('veg', part, 28)
sheep = cell(ani, 1, 0); m = Image.new('L', (110, 90)); dm = ImageDraw.Draw(m)
for x, y, s in [(30, 50, 24), (52, 34, 26), (80, 44, 24), (72, 62, 22), (44, 64, 22)]: dm.ellipse((x - s, y - s, x + s, y + s), fill=255)
wool = sheep[160:250, 95:205].copy(); inside = np.array(m) > 0; rim = inside & ~ndimage.binary_erosion(inside, iterations=3); wool[..., 3] = inside * 255; wool[rim, :3] = (92, 74, 62); thing('wool', wool, 26)
seeds = Image.new('RGBA', (120, 100)); ds = ImageDraw.Draw(seeds)
for x, y in [(30, 60), (58, 74), (88, 58), (48, 34), (76, 30)]: ds.ellipse((x - 13, y - 18, x + 13, y + 18), fill=(72, 46, 30, 255)); ds.ellipse((x - 9, y - 14, x + 9, y + 14), fill=(206, 160, 98, 255)); ds.ellipse((x - 5, y - 10, x + 1, y - 2), fill=(240, 212, 160, 255))
thing('seeds', np.array(seeds).astype(np.float32), 24)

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
    r, g, b = out[..., 0], out[..., 1], out[..., 2]; grass = g > r * 1.06  # el pasto verde vivo de la hoja se apaga para que combine con nuestro suelo
    for c, m_ in enumerate((1.02, .8, .62)): out[..., c][grass] = (g * m_)[grass]
    pieces['way_' + name] = (pic(out), 0, 0)

# ---------- Senderos del bosque: las mismas piezas de la hoja vistas desde arriba, con su orilla de pasto. Una pieza abarca 5x5 losetas y el camino, 2 ----------
SPAN, P = 5, 64  # losetas por pieza y píxeles por loseta
def ground(row, col=0):
    n = SPAN * P; Y, X = np.mgrid[0:n, 0:n].astype(np.float32); u = (X + .5) / n; v = (Y + .5) / n; m = .012; u = m + u * (1 - 2 * m); v = m + v * (1 - 2 * m)
    out = sample(cell(cam, row, col), N[0] + u * (E[0] - N[0]) + v * (O[0] - N[0]), N[1] + u * (E[1] - N[1]) + v * (O[1] - N[1])); r, g, b = out[..., 0], out[..., 1], out[..., 2]
    grass = g > r * 1.03; lab, _ = ndimage.label(~grass & (out[..., 3] > 200)); road = lab == np.bincount(lab[n // 2 - 30:n // 2 + 30, n // 2 - 30:n // 2 + 30].ravel())[1:].argmax() + 1
    road = ndimage.binary_closing(np.pad(road, 20, mode='edge'), iterations=14)[20:-20, 20:-20]; far = ndimage.distance_transform_edt(~road) / P
    light = (r * .3 + g * .59 + b * .11) / 255; tone = np.clip((light - .22) / .42, 0, 1)[..., None]; olive = np.array([58, 72, 34]) * (1 - tone) + np.array([150, 164, 88]) * tone  # el pasto vivo de la hoja pasa al tono de nuestro suelo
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
if len(sys.argv) > 5:
    back = Image.new('RGBA', atlas.size, (108, 130, 72, 255)); back.alpha_composite(atlas); d = ImageDraw.Draw(back)
    for name, (px, py) in places.items(): ax, ay = pieces[name][1:]; d.text((px + 2, py + 2), name, fill='white'); d.line((px + ax - 6, py + ay, px + ax + 6, py + ay), fill='red'); d.line((px + ax, py + ay - 6, px + ax, py + ay + 6), fill='red')
    back.convert('RGB').save(sys.argv[5])
print(f'{len(pieces)} piezas, {atlas.size}, {len(buf.getvalue()) // 1024} KB')
