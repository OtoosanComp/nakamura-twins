"""Separa el reloj en dos dibujos, la carátula sin aguja ni textos y la aguja derecha, y genera src/clockart.js.

Uso: python3 juego/arte/reloj.py reloj.png [vista_previa.png]
La hoja mide 2048x2048. La estación, el día de la semana, la aguja y la placa los pone el juego encima.
"""
import base64, io, json, pathlib, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

A = np.array(Image.open(sys.argv[1]).convert('RGBA')).astype(np.float32); H, W = A.shape[:2]; CX, CY = 1024, 1412
Y, X = np.mgrid[0:H, 0:W].astype(np.float32); R = np.hypot(X - CX, Y - CY); ANG = np.degrees(np.arctan2(CY - Y, CX - X))  # 0: izquierda, 90: arriba
z = lambda pts: [(180 + x / 1.5, 620 + y / 1.5) for x, y in pts]  # los contornos se tomaron sobre un recorte ampliado
def area(pts): m = Image.new('L', (W, H)); ImageDraw.Draw(m).polygon(pts, fill=255); return np.array(m) > 0
def heal(a, hole, among=None, steps=5):
    """Rellena un hueco con los colores de alrededor, de lo grueso a lo fino."""
    ys, xs = np.nonzero(hole); pad = 90; b = (slice(max(0, ys.min() - pad), ys.max() + pad), slice(max(0, xs.min() - pad), xs.max() + pad)); src = a[b][..., :3].copy(); h = hole[b]; ok = ~h if among is None else (among[b] & ~h); near = ndimage.distance_transform_edt(~ok, return_indices=True)[1]; fill = src[near[0], near[1]]
    out = np.where(h[..., None], fill, src)
    for s in np.geomspace(40, 2, steps * 2):
        w = np.where(ok, 1, .6 if s > 6 else 1).astype(np.float32); w = np.where(ok | h, w, 0); k = ndimage.gaussian_filter(w, s); g = np.stack([ndimage.gaussian_filter(out[..., c] * w, s) for c in range(3)], -1) / np.maximum(k, 1e-3)[..., None]; out = np.where(h[..., None], g, src)
    a[b][..., :3][h] = out[h]; return a

POINTER = z([(408, 160), (425, 168), (480, 207), (540, 245), (578, 269), (595, 261), (609, 281), (622, 291), (645, 291), (672, 285), (686, 279), (691, 291), (679, 316), (671, 340), (682, 361), (695, 376), (692, 384), (675, 393), (669, 410), (675, 427), (693, 447), (720, 476), (757, 510), (792, 535), (827, 549), (833, 589), (845, 613), (875, 658), (908, 698), (963, 763), (1003, 813), (1063, 878), (1103, 928), (1142, 963), (1182, 990), (1211, 1003), (1225, 1040), (1240, 1085), (1200, 1130), (1172, 1140),
             (1106, 1098), (1097, 1062), (1080, 1025), (1040, 988), (980, 923), (920, 853), (870, 783), (828, 716), (798, 682), (760, 660), (730, 652), (722, 640), (738, 610), (712, 575), (687, 532), (662, 502), (638, 482), (618, 470), (600, 468), (585, 473), (571, 488), (553, 468), (535, 458), (510, 458), (481, 463), (476, 452), (492, 425), (497, 405), (487, 385), (469, 370), (485, 352), (482, 335), (467, 300), (437, 240), (402, 172)])
mask = area(POINTER) & ~area(z([(752, 577), (789, 572), (804, 636), (754, 607)])) & ~area(z([(1106, 990), (1178, 1022), (1192, 1096), (1118, 1066)]))
hand = A.copy(); hand[..., 3] = ndimage.gaussian_filter(mask.astype(np.float32), .8) * 255; tilt = np.degrees(np.arctan2(CX - 453, CY - 730))
hand = Image.fromarray(np.clip(hand, 0, 255).astype(np.uint8), 'RGBA').rotate(-tilt, Image.BICUBIC, center=(CX, CY)).crop((CX - 150, CY - 900, CX + 150, CY + 20))

face = A.copy(); over = ndimage.binary_dilation(area(POINTER), iterations=5); shade = ndimage.binary_dilation(area(POINTER), iterations=34); mirror = A[:, ::-1]
dome = ((X - CX) / 601) ** 2 + ((Y - CY) / 635) ** 2 < 1; inner = (X < CX) & ((dome & (Y < 1424)) | ((X > 466) & (X < 890) & (Y > 1400) & (Y < 1460)))  # el arco de las estaciones es simétrico: el lado izquierdo se rehace con el derecho y encima van sus dibujos
face[inner & (R > 74)] = mirror[inner & (R > 74)]
heal(face, shade & ~dome & (R < 960), (R >= 640) & (R < 900) & (X < 900) & (A[..., 3] > 0))
def pane(lo, hi, good):  # interior de una estación: lo que no se ve bien se rellena con el fondo
    a = np.radians(ANG); edge = 24 if lo else 5; box = (ANG > lo) & (ANG < hi) & (R > 190) & (R < 535) & (R * np.sin(np.radians(np.clip(ANG - lo, 0, 90))) > edge) & (R * np.sin(np.radians(np.clip(hi - ANG, 0, 90))) > edge) & (Y < 1407)
    new = np.where(box[..., None], A, 0); bad = box & ~good; face[box] = A[box]; heal(face, bad, box & ~ndimage.binary_dilation(bad, iterations=3)); return box
r, g, b = A[..., 0], A[..., 1], A[..., 2]; gold = (r - b > 62) & (r > 120); petals = area(z([(500, 830), (990, 830), (990, 1180), (490, 1180), (520, 1000)]))
pane(0, 45, ~ndimage.binary_dilation(over | (gold & ~petals), iterations=7) & (R < 500) & (Y < 1382)); pane(45, 90, ~ndimage.binary_dilation(over, iterations=6))
# Placa sin letras y la L sin luz, igual que los demás días.
plate = (X > 700) & (X < 1345) & (Y > 1826) & (Y < 1950); heal(face, plate & ndimage.binary_dilation(((r > 176) & (r - b > 60)) | (light := (r * .3 + g * .59 + b * .11) < 62), iterations=7))
tile = lambda i: (slice(1572, 1808), slice(222 + i * 231, 446 + i * 231)); lit = A[tile(0)]; ink = (lit[..., :3] @ [.3, .59, .11]) < 105; ink[:, :40] = ink[:, -40:] = False; ink[:40] = ink[-40:] = False
plain = face[tile(4)].copy(); letter = (plain[..., :3] @ [.3, .59, .11]) < 150; letter[:, :34] = letter[:, -34:] = False; letter[:34] = letter[-34:] = False; plain = heal(np.pad(plain, ((100, 100), (100, 100), (0, 0)), mode='edge'), np.pad(ndimage.binary_dilation(letter, iterations=5), 100))[100:-100, 100:-100]
k = ndimage.gaussian_filter(ink.astype(np.float32), 1)[..., None]; plain[..., :3] = plain[..., :3] * (1 - k) + np.array([92, 52, 28]) * k; face[tile(0)] = plain

ys, xs = np.nonzero(A[..., 3] > 60); box = (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1); SIZE = 480; k = SIZE / (box[2] - box[0])
def pack(im, w, h): buf = io.BytesIO(); im.resize((round(w), round(h)), Image.LANCZOS).save(buf, 'WEBP', quality=88, method=6); return 'data:image/webp;base64,' + base64.b64encode(buf.getvalue()).decode()
base = Image.fromarray(np.clip(face, 0, 255).astype(np.uint8), 'RGBA').crop(box); wide, tall = box[2] - box[0], box[3] - box[1]; pct = lambda v, of: round(v / of * 100, 2)
info = {'ratio': round(tall / wide, 4), 'hub': [pct(CX - box[0], wide), pct(CY - box[1], tall)], 'hand': [pct(300 * .9, wide), pct(920 * .9, tall)], 'foot': round(900 / 920 * 100, 2), 'box': box}
(pathlib.Path(__file__).parent.parent / 'src' / 'clockart.js').write_text('// Generado por arte/reloj.py. No editar a mano. Medidas en % de la carátula.\n' + f"export const CLOCK = {json.dumps(info)};\nexport const CLOCK_FACE = '{pack(base, SIZE, tall * k)}';\nexport const CLOCK_HAND = '{pack(hand, 300 * k * 1.1, 920 * k * 1.1)}';\n")
if len(sys.argv) > 2:
    o = Image.new('RGBA', (1500, 1100), (120, 150, 90, 255)); f = base.resize((1050, round(1050 * tall / wide))); o.alpha_composite(f, (0, 0)); o.alpha_composite(hand, (1130, 60)); o.convert('RGB').save(sys.argv[2])
print(info)
