// Dibujo en Canvas. Todo se pinta una vez en lienzos ocultos y luego solo se copia: menos trabajo, menos calor.
// El bosque sale de atlas.js, los personajes de cast.js y las construcciones, objetos y animales de kit.js; los tres se generan con los programas de arte/.
import { MAP, HOME, HW, HH, CLEARING, ITEM_NAMES, BUILDS, BEASTS, TRADER, STRETCH } from './config.js';
import { ATLAS } from './atlas.js';
import { CAST, CAST_DENSITY } from './cast.js';
import { KIT, WALL_TALL } from './kit.js';
import { SEASON_KIT } from './seasons.js';
import { WORLD, RIVERS, FORDS, DOCK, RAFT, TRAIL_MAP, trailDistance, LANDMARKS, LAKES, CELL, hash, woods, noise, resourcesNear, sizeOf, toScreen, digest, alongX, nearestRiver, tileKey } from './world.js';
import { roomsOf, openRooms, roomBehind, roomBefore, roomsUnder } from './house.js';
import { makeScenery } from './scenery.js';
import { createPlan } from './plan.js';
import { activity, FLOAT } from './sim.js';
import { isChild, nearBuild, inCamp, needsLeft, campOf, halfOf } from './camp.js';
import { biting, plotNeeds } from './farm.js';
import { doorsOf, doorState } from './doors.js';
import { DUO, KISS } from './duo.js';
import { raftAt, shopOpen } from './trader.js';
import { festivalOn, fullMoon } from './calendar.js';
import { weatherNow } from './weather.js';
import { seatOf, SEATS } from './bench.js';
import { owns } from './finds.js';

const MARK = { tsuki: '#b9a2e2', yami: '#bb5a36' }; // color de cada una en el mapa
// Luz del día: [minuto, rojo, verde, azul]. 255 = sin cambio.
const LIGHT = [[0, 92, 104, 168], [320, 92, 104, 168], [410, 255, 214, 186], [520, 255, 255, 255], [1020, 255, 255, 255], [1110, 255, 196, 150], [1190, 170, 128, 158], [1270, 92, 104, 168], [1440, 92, 104, 168]];
export function lightAt(minute) {
  const i = Math.max(1, LIGHT.findIndex(l => l[0] > minute)), a = LIGHT[i - 1], b = LIGHT[i], k = (minute - a[0]) / (b[0] - a[0]);
  return [1, 2, 3].map(n => Math.round(a[n] + (b[n] - a[n]) * k));
}
const WISH = { water: 'drop', food: 'meat', bed: 'bed' }, HOLD = { stone: 'iconStone', fiber: 'grass2', berries: 'basket', water: 'bucket', rope: 'iconRope' };
const TOOL = { build: 'hammer', harvest: 'basket', pick: 'basket', wet: 'bucket', fetch: 'bucket', sow: 'seeds', cook: 'soup', collect: 'bucket', chop: 'axe', mine: 'pick' }; // lo que llevan en la mano al trabajar, si su dibujo no lo trae ya
// Cuadros de cada quehacer. Tsuki y Yami martillan (h) y se agachan (g); las hijas comen (e) y beben (d).
const WORK = { build: 'h', harvest: 'g', pick: 'g', sow: 'g', wet: 'g', fetch: 'g', collect: 'g', drink: 'g', eat: 'g' }, KID_WORK = { meal: 'e', eat: 'e', sip: 'd', drink: 'd' }, RHYTHM = { h: 4.4, g: 1.5, e: 2.4, d: 1.3 };
const SWING = { axe: ['a', 0.22, 0.42, 0.75], mine: ['p', 0.3, 0.5], hammer: ['h', 0.4], hoe: ['k', 0.3, 0.5], pick: ['g', 0.5] }; // golpes de Otoosan: cuadros y en qué momento pasa al siguiente
const HAND = { otoosan: [21, 38], child: [13, 21], twin: [24, 36] }; // dónde quedan las manos al cargar
const ROD_TIP = { r2: [55, 66], r3: [44, 89] }; // punta de la caña en los dibujos de Otoosan pescando
const GROWN = 1.17; // cuánto más alta es una hija joven
const CADENCE = { adult: 3.6, child: 4.4 }; // ritmo de los pasos
const STRIDE = { cow: 1.3, deer: 1.4, boar: 1.1, sheep: 1, pig: 0.9, fox: 1.1, chicken: 0.5, starhen: 0.5, rabbit: 1.2 }; // cuadros que avanza un animal en un ciclo de pasos
const SHADE = { chest: [25, 12], well: [36, 17], fire: [34, 16], lamp: [11, 6], torch: [7, 4], table: [40, 18], bench: [34, 15], logpile: [38, 17], plankpile: [38, 17], cow: [38, 13], deer: [27, 10], boar: [31, 11], sheep: [26, 10], pig: [25, 9], fox: [23, 8], chicken: [11, 5], rabbit: [12, 5] };
const HEADS = { tsuki: [-34, -40], otoosan: [-16, -52], yami: [4, -57], cot: [15, -30] }; // dónde queda la cabeza de quien está acostado: cada quien tiene su lugar en la cama grande
const HOP_TIME = 0.5, BOUNCE = 0.45; // segundos que dura el brinco a la cama y lo que rebota el colchón
const FLAMES = 8, FIRE_AT = { fire: ['hearthFire', 0, -6.6], torch: ['torchFire', 18.2, -30.7] }; // cuadros de la llama y dónde va, según lo que arde
const COMBING = [['y1', 31, 60], ['y0', 33, 57], ['u1', 34, 45], ['u0', 35, 42]]; // el cepillo baja con la mano: cuadro de Otoosan y dónde queda su mano
const BERTH = 0.93, WINDOW = [[-20, -112], [4, -88], [24, -90], [60, -108], [102, -128], [102, -80], [-20, -22]].map(p => p.map(v => v / 2.6)); // medio ancho del muelle, y el hueco del mostrador de la balsa: por ahí se asoma Niji
const LEAF = 0.92, WIDE = 1.45; // largo de la hoja de una puerta, en cuadros, y cuánto se abre (radianes)
// Colores del suelo en cada estación: base, bosque, claros, el claro de la casa, lo que queda fuera del mapa, y árboles y pasto en el mapa general.
const LAND = {
  spring: { lawn: '#6c983e', forest: ['#568036', '#5f8c3b'], open: ['#7cab49', '#74a344'], home: '#80ae4d', out: '#26351f', map: ['#7faa4c', '#4b6a36'] },
  summer: { lawn: '#76923c', forest: ['#5c7831', '#668336'], open: ['#849f46', '#7b9641'], home: '#88a24a', out: '#26351f', map: ['#7c9f4a', '#4b6236'] },
  autumn: { lawn: '#a07e38', forest: ['#87682d', '#927131'], open: ['#b08d43', '#a8843d'], home: '#ae8b43', out: '#33291a', map: ['#b08f4c', '#8a5a2c'] },
  winter: { lawn: '#d8e5ee', forest: ['#bccedb', '#c6d6e1'], open: ['#e6eff5', '#dde9f1'], home: '#e9f1f6', out: '#46586a', map: ['#c9d7e0', '#7d95a3'] },
};
const SNOWY_BANK = ['#a9bac6', '#7f939c']; // la orilla del agua en invierno
const BULK = { tree: [0, 1, 0.7, 0.9, 1, 1.2], stone: [0, 0.7, 0.9, 1.2], boulder: [0, 0, 0, 0, 0.9, 1.1] }; // qué tan grande se dibuja algo según su tamaño
const bulkOf = r => (r.look === 'sapling' || r.look === 'dead' ? 1 : BULK[r.type]?.[sizeOf(r)] || 1);
const CAST_SCALE = 1 / CAST_DENSITY;
const CHUNK = 256; // el suelo se pinta por trozos, solo cerca de la cámara
const LOW = 13;    // alto de las paredes recortadas cuando estás dentro
export const ZOOM = { min: 0.8, near: 1.7, max: 2 };

export function createRenderer(canvas, art, castArt, kitArt) {
  const cx = canvas.getContext('2d', { alpha: false });
  let W = 0, H = 0, D = 1, Z = 1, goal = 1, R = 0, vw = 0, vh = 0; // Z: acercamiento. R: píxeles reales por píxel del mundo. vw, vh: lo que se ve, en píxeles del mundo
  let sprites = new Map(), stale = new Map(), signs = new Map(), chunks = new Map(), spare = 0, scenery = null, buckets = null;
  let clock = 0; const cam = { x: null, y: null, ox: 0, oy: 0, up: 0 }, gait = new Map(); // gait: hacia dónde mira y por qué paso va cada quien
  let touchable = []; // dónde quedó dibujado cada quien, para poder tocarlo

  function resize(quality, width, height) {
    const d = Math.min(window.devicePixelRatio || 1, quality);
    if (d !== D) signs = new Map();
    D = d; W = width; H = height; canvas.width = Math.round(W * D); canvas.height = Math.round(H * D); sharpen();
  }
  function zoom(z, now) { goal = Math.max(ZOOM.min, Math.min(ZOOM.max, z)); if (now) { Z = goal; sharpen(); } }
  // Al cambiar el acercamiento se repintan los dibujos poco a poco; mientras tanto se usan los anteriores, para que no haya tirón.
  function sharpen() {
    const r = Math.round(Math.min(CAST_DENSITY, D * goal) * 20) / 20; if (r === R) return;
    R = r; if (sprites.size) stale = sprites; sprites = new Map(); for (const t of chunks.values()) t.dirty = true;
  }

  function paintTo(w, h, ax, ay, r, paint) {
    const c = document.createElement('canvas'); c.width = Math.ceil(w * r); c.height = Math.ceil(h * r);
    const g = c.getContext('2d'); g.scale(r, r); g.translate(ax, ay); g.lineCap = g.lineJoin = 'round'; g.imageSmoothingQuality = 'high'; paint(g);
    return { c, w, h, ax, ay };
  }
  function sprite(key, w, h, ax, ay, paint, fixed) {
    let s = sprites.get(key); if (s) return s;
    const old = stale.get(key); if (old && --spare < 0) return old;
    if (sprites.size > 700) sprites.clear();
    s = paintTo(w, h, ax, ay, fixed || R, paint); sprites.set(key, s); return s;
  }
  function sign(key, w, h, ax, ay, paint) { // letreros: siempre del mismo tamaño, aunque la cámara se acerque
    let s = signs.get(key); if (!s) { if (signs.size > 300) signs.clear(); s = paintTo(w, h, ax, ay, D, paint); signs.set(key, s); } return s;
  }
  const put = (s, x, y) => cx.drawImage(s.c, x - s.ax, y - s.ay, s.w, s.h);
  function turned(s, x, y, flip, angle = 0, tall = 1) { cx.save(); cx.translate(x, y); if (flip || tall !== 1) cx.scale(flip ? -1 : 1, tall); if (angle) cx.rotate(angle); put(s, 0, 0); cx.restore(); }

  const blob = (g, color, x, y, rx, ry = rx, a = 0) => { g.fillStyle = color; g.beginPath(); g.ellipse(x, y, rx, ry, a, 0, 7); g.fill(); };

  // La estación: sus dibujos sustituyen a los que se llaman igual. Al cambiar, se repinta todo; damp: el suelo está mojado por la lluvia.
  let season = 'summer', sheet = null, gear = {}, land = LAND.summer, damp = false;
  function dress(id, image) {
    season = id; sheet = image; gear = SEASON_KIT[id]; land = LAND[id]; sprites = new Map(); stale = new Map(); shoulder = null; for (const t of chunks.values()) t.dirty = true; fresh.forEach(fn => fn());
  }
  const source = name => (gear[name] ? [sheet, gear[name]] : KIT[name] ? [kitArt, KIT[name]] : [art, ATLAS[name]]);
  const TREES = { oak0: 17, oak1: 24, pine0: 22, pine1: 16, sapling: 9, dead: 12, giant: 50 }; // radio de la sombra
  function piece(name, size = 1) {
    const [img, [sx, sy, w, h, ax, ay, scale]] = source(name), k = scale * size, shade = TREES[name] || 0, pad = 4;
    return sprite(`p${name}${size === 1 ? '' : size.toFixed(1)}`, w * k + pad * 2, h * k + pad * 2 + (shade ? 10 : 0), ax * k + pad, ay * k + pad, g => {
      if (shade) blob(g, '#1d2a1838', 0, 2, shade * 1.7, shade * 0.8);
      g.drawImage(img, sx, sy, w, h, -ax * k, -ay * k, w * k, h * k);
    });
  }
  // Construcciones, objetos y animales. mirror: la cara que da al otro lado, un poco más oscura.
  function kit(name, size = 1, mirror = false) {
    const [img, [sx, sy, w, h, ax, ay, scale]] = source(name), k = scale * size, shade = SHADE[name.replace(/\d$/, '')], pad = 3, m = shade ? 10 : pad, wide = Math.max(ax, w - ax) * k + m;
    return sprite(`k${name}${size === 1 ? '' : size.toFixed(2)}${mirror ? 'm' : ''}`, mirror ? wide * 2 : w * k + m * 2, h * k + pad + m + 4, mirror ? wide : ax * k + m, ay * k + pad, g => {
      if (shade) blob(g, '#1d2a1840', 0, -1, shade[0] * size, shade[1] * size);
      if (mirror) g.scale(-1, 1);
      g.drawImage(img, sx, sy, w, h, -ax * k, -ay * k, w * k, h * k);
      if (mirror && !shade) { g.globalCompositeOperation = 'source-atop'; g.fillStyle = '#1c0f0636'; g.fillRect(-wide, -ay * k - 9, wide * 2, h * k + 30); }
    });
  }
  const any = (name, size) => (KIT[name] ? kit(name, size) : piece(name, size));
  function dyed(key, s, color) { // el mismo dibujo teñido: así se ve lo que todavía es un plano
    return sprite(color + key, s.w, s.h, s.ax, s.ay, g => { g.drawImage(s.c, -s.ax, -s.ay, s.w, s.h); g.globalCompositeOperation = 'source-atop'; g.fillStyle = color; g.fillRect(-s.ax, -s.ay, s.w, s.h); });
  }

  // ---------- Suelo ----------
  const tint = color => sprite('tint' + color, 128, 128, 64, 64, g => { const f = g.createRadialGradient(0, 0, 0, 0, 0, 64); f.addColorStop(0, color); f.addColorStop(1, color + '00'); g.fillStyle = f; g.fillRect(-64, -64, 128, 128); });
  const line = pts => { const p = new Path2D(); pts.forEach((q, i) => (i ? p.lineTo(q.x, q.y) : p.moveTo(q.x, q.y))); return p; };
  function riverPath(grow) { // contorno del agua con ancho variable, a `grow` losetas de la orilla
    const all = new Path2D(), arc = (c, p, q) => { const w = Math.hypot(p.x - c.x, p.y - c.y), t = Math.atan2(p.y - c.y, p.x - c.x), sweep = (t - Math.atan2(q.y - c.y, q.x - c.x) + 12.566) % 6.283; return [1, 2, 3, 4, 5, 6, 7].map(n => ({ x: c.x + Math.cos(t - sweep * n / 8) * w, y: c.y + Math.sin(t - sweep * n / 8) * w })); };
    for (const river of RIVERS) {
      let a = [], b = [], first = 0; const last = river.length - 1; // a y b: las dos orillas
      const close = end => { if (a.length > 1) { const p = line([...a, ...(river.round && end === last ? arc(river[last], a[a.length - 1], b[b.length - 1]) : []), ...[...b].reverse(), ...(river.round && first === 0 ? arc(river[0], b[0], a[0]) : [])]); p.closePath(); all.addPath(p); } a = []; b = []; };
      river.forEach((p, i) => {
        const q = river[i + 1] || p, o = river[i - 1] || p, l = Math.hypot(q.x - o.x, q.y - o.y) || 1, full = p.w + grow + (hash(i, 0, 50) - 0.5) * 0.12, w = Math.max(0.05, full); if (WORLD.seed && full < 0.05) { close(i - 1); first = i + 1; return; } // lo hondo solo existe donde el agua es ancha
        const tx = (q.x - o.x) / l, ty = (q.y - o.y) / l, m = WORLD.seed ? Math.max(-0.9, Math.min(0.9, (q.w - o.w) / l)) : 0, k = Math.sqrt(1 - m * m) * w, sx = -tx * m * w, sy = -ty * m * w;
        a.push({ x: p.x - ty * k + sx, y: p.y + tx * k + sy }); b.push({ x: p.x + ty * k + sx, y: p.y - tx * k + sy });
      });
      close(last);
    }
    return all;
  }
  const DEPTHS = [[0.42, '#7b7446'], [0.16, '#5a5233'], [0, '#86aca0'], [-0.1, '#5b8f89'], [-0.32, '#4b7f7c'], [-0.75, '#427271']], DEEPER = [[-1.7, '#3f6d6d'], [-2.7, '#3c6969'], [-3.8, '#396566'], [-5, '#366162'], [-6.4, '#335d5f']]; // los lagos grandes tienen partes más hondas
  let water = null;
  const iso = (g, k, ox, oy) => g.setTransform(k * HW, k * HH, -k * HW, k * HH, ox, oy);

  function paintChunk(ci, cj) {
    const k = Math.min(R, 2), c = document.createElement('canvas'), g = c.getContext('2d', { alpha: false }), X = ci * CHUNK, Y = cj * CHUNK; c.width = c.height = Math.round(CHUNK * k);
    paintGround(g, () => g.setTransform(k, 0, 0, k, -X * k, -Y * k), () => iso(g, k, -X * k, -Y * k), { X, Y, w: CHUNK, h: CHUNK }, (q, m) => q.x > X - m && q.x < X + CHUNK + m && q.y > Y - m && q.y < Y + CHUNK + m, tiles.get(ci + ',' + cj) || []);
    return c;
  }
  // Una hoja de suelo visto desde arriba: n x n losetas desde (x, y), a q píxeles por loseta. Es el mismo suelo, sin flores ni hierbas, que de lado se verían torcidas.
  function paintPage(x, y, n, q, list) {
    const c = document.createElement('canvas'), g = c.getContext('2d', { alpha: false }), a = q / (2 * HW), b = q / (2 * HH); c.width = c.height = n * q;
    const near = (p, m) => { const u = (p.x / HW + p.y / HH) / 2, v = (p.y / HH - p.x / HW) / 2, far = m / 26; return u > x - far && u < x + n + far && v > y - far && v < y + n + far; };
    paintGround(g, () => g.setTransform(a, -a, b, b, -x * q, -y * q), () => g.setTransform(q, 0, 0, q, -x * q, -y * q), { X: (x - y - n) * HW, Y: (x + y) * HH, w: n * 2 * HW, h: n * 2 * HH }, near, list, true);
    return c;
  }
  // px: pone el lienzo en píxeles del mundo; world: en losetas. X, Y, w, h: lo que abarca, en píxeles del mundo.
  function paintGround(g, px, world, { X, Y, w, h: tall }, near, list, plain) {
    // El pasto es difuminado: se pinta a media resolución, con un margen para que no se note la unión, y luego se amplía. Así cuesta mucho menos.
    const lawn = document.createElement('canvas'), l = lawn.getContext('2d', { alpha: false }), edge = 8, bw = w + edge * 2, bh = tall + edge * 2; lawn.width = bw / 2; lawn.height = bh / 2; l.setTransform(0.5, 0, 0, 0.5, (edge - X) / 2, (edge - Y) / 2); l.fillStyle = land.lawn; l.fillRect(X - edge, Y - edge, bw, bh);
    const dab = (color, x, y, w, h, a, to = l) => { to.globalAlpha = a; to.drawImage(tint(color).c, x - w / 2, y - h / 2, w, h); };
    for (let y = Math.floor(Y / 26) - 3; y * 26 < Y + tall + 60; y++) for (let x = Math.floor(X / 44) - 3; x * 44 < X + w + 90; x++) {
      const px = (x + hash(x, y, 60)) * 44, py = (y + hash(x, y, 61)) * 26, wx = (px / HW + py / HH) / 2, wy = (py / HH - px / HW) / 2;
      const f = woods(wx, wy), v = hash(x, y, 62), out = Math.max(-wx, -wy, wx - MAP, wy - MAP);
      if (out > 1) { dab(land.out, px, py, 190, 110, Math.min(1, out / 7)); continue; }
      dab((f > 0.5 ? land.forest : land.open)[v < 0.5 ? 0 : 1], px, py, 110 + v * 70, 60 + v * 34, 0.42);
    }
    const h = toScreen(HOME.x, HOME.y); dab(land.home, h.x, h.y, CLEARING * 85, CLEARING * 42, 0.5); px(); g.drawImage(lawn, X - edge, Y - edge, bw, bh); if (!plain) blades(g, near, X, Y, w, tall);
    trails(g, world, near); world(); g.lineCap = g.lineJoin = 'round';
    if (RIVERS.some(river => river.some(p => near(toScreen(p.x, p.y), 130 + p.w * 62)))) for (const [n, [p, color]] of water.entries()) { g.fillStyle = (season === 'winter' && SNOWY_BANK[n]) || color; g.fill(p); }
    px();
    for (const f of FORDS) { const [a, b] = f.line, n = Math.round(Math.hypot(a.x - b.x, a.y - b.y) / 0.62); for (let i = 0; i <= n; i++) { const q = toScreen(a.x + (b.x - a.x) * i / n + (hash(i, 4, 64) - 0.5) * 0.3, a.y + (b.y - a.y) * i / n + (hash(i, 5, 64) - 0.5) * 0.3); if (near(q, 60)) { blob(g, '#2b4d4c66', q.x, q.y + 4, 22, 9); stampAt(g, piece('step' + (i % 3), 1.1), q); } } }
    const beside = o => laidAt.size && [[0, 0], [0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]].some(([x, y]) => laidAt.has(tileKey(o.x + x, o.y + y))); // las flores no asoman a medias por la orilla
    if (!plain) for (const o of scenery.flat) { const q = o.q; if (near(q, 50) && !(season === 'winter' && /^[fs][lh]/.test(o.name)) && !beside(o)) { g.globalAlpha = o.alpha || 1; stampAt(g, piece(o.name, Math.round((o.size || 1) * 10) / 10), q); } }
    g.globalAlpha = 1; laid(g, px, world, list, plain);
  }
  // Matas de pasto, tréboles y florecitas sobre el suelo. Van debajo de senderos, agua y pisos.
  function blades(g, near, X, Y, w, tall) {
    for (let j = Math.floor(Y / 21) - 1; j * 21 < Y + tall + 30; j++) for (let i = Math.floor(X / 38) - 1; i * 38 < X + w + 38; i++) {
      const u = hash(i, j, 90); if (u > 0.46) continue; const q = { x: (i + hash(i, j, 91)) * 38, y: (j + hash(i, j, 92)) * 21 }; if (!near(q, 40)) continue;
      const wx = (q.x / HW + q.y / HH) / 2, wy = (q.y / HH - q.x / HW) / 2, v = hash(i, j, 93); if (wx < 0 || wy < 0 || wx > MAP || wy > MAP) continue;
      const wild = woods(wx, wy), name = u < 0.012 ? 11 : u < 0.03 && wild > 0.45 ? 12 + Math.floor(v * 3) : wild > 0.52 && v < 0.35 ? 8 + (v < 0.17 ? 0 : 1) : u > 0.42 ? 10 : Math.floor(v * 8); g.globalAlpha = 0.9; stampAt(g, kit('tuft' + (season === 'winter' && name > 10 ? 8 : name)), q); if (damp && u < 0.016 && trailDistance(wx, wy) > 1.6) { g.globalAlpha = 1; stampAt(g, kit('puddle', 0.8), q); }
    }
    g.globalAlpha = 1;
  }
  const stampAt = (g, s, q) => g.drawImage(s.c, q.x - s.ax, q.y - s.ay, s.w, s.h);
  // Senderos del bosque: primero los tramos rectos y encima las esquinas, los cruces y las puntas, que se desvanecen hacia el tramo.
  const PX = 64, trailArt = piece => { const mud = piece.replace('trail', 'mud'), name = damp && gear[mud] ? mud : piece, [img, [x, y, w, h]] = source(name); return sprite('s' + name, w / PX, h / PX, 0, 0, g => g.drawImage(img, x, y, w, h, 0, 0, w / PX, h / PX), PX); }; // aparte: usar la lámina entera en cada trozo daba tirones
  function trails(g, world, near) {
    const spin = (x, y, turns) => { world(); g.translate(x, y); g.rotate(turns * Math.PI / 2); }, seen = (x, y, m) => near(toScreen(x, y), m * 60 + 40);
    const { c, w, h } = trailArt('trail'), scale = c.width / w, under = k => (k.on.filter(Boolean).length > 1 ? 2 : 0); // en esquinas y cruces, el tramo termina bajo la pieza
    for (const [a, b] of TRAIL_MAP.runs) {
      const upright = a.x === b.x, whole = upright ? b.y - a.y : b.x - a.x, long = whole - under(b); if (!seen((a.x + b.x) / 2, (a.y + b.y) / 2, whole / 2 + 2)) continue;
      spin(a.x, a.y, upright ? 0 : 3); for (let d = under(a); d < long; d += h) { const n = Math.min(h, long - d), over = n < h ? 0 : 0.02; if (seen(a.x + (upright ? 0 : d + n / 2), a.y + (upright ? d + n / 2 : 0), 4)) g.drawImage(c, 0, 0, c.width, n * scale, -w / 2, d, w, n + over); }
    }
    for (const { x, y, on } of TRAIL_MAP.knots) {
      if (!seen(x, y, 3)) continue; const n = on.filter(Boolean).length;
      if (n === 1) { const e = trailArt('trailEnd'); spin(x, y, on.indexOf(true) + 2); g.drawImage(e.c, -e.w / 2, 0.45 - e.h, e.w, e.h); continue; } // la punta asoma más allá del final
      const e = trailArt(n === 2 ? 'trailTurn' : n === 3 ? 'trailTee' : 'trailCross'), turns = n === 2 ? [0, 1, 2, 3].find(r => on[r] && on[(r + 3) % 4]) - 3 : n === 3 ? on.indexOf(false) - 1 : 0;
      spin(x, y, turns); g.drawImage(e.c, -e.w / 2, -e.h / 2, e.w, e.h);
    }
  }

  // Pisos y caminos terminados: van pintados en el suelo, así que no cuestan nada por cuadro.
  let tiles = new Map(), laidAt = new Map(), known = null, cleared = new Set(), counted = new Set(), stumps = new Map();
  function survey(s) { // solo cuando cambia algo construido
    const d = digest(s); if (known === d) return; known = d;
    const next = new Map(); laidAt = new Map(); stumps = new Map(); if (counted.size > s.structures.length) { cleared = new Set(); counted = new Set(); }
    for (const b of s.structures) {
      if (!counted.has(b)) { counted.add(b);
        for (let i = Math.floor((b.x - 3) / CELL); i <= (b.x + 3) / CELL; i++) for (let j = Math.floor((b.y - 3) / CELL); j <= (b.y + 3) / CELL; j++) for (const o of zones.get(i * 1000 + j) || []) if (!cleared.has(o) && nearBuild({ structures: [b] }, o, 2)) cleared.add(o); } // helechos y juncos no tapan lo construido
      if (!BUILDS[b.type].ground || b.plan) continue;
      laidAt.set(tileKey(b.x, b.y), b.type);
      const q = toScreen(b.x, b.y), span = (v, m, n) => { const a = Math.floor((v - m) / CHUNK), z = Math.floor((v + n) / CHUNK); return a === z ? [a] : [a, z]; };
      for (const i of span(q.x, 76, 76)) for (const j of span(q.y, 46, 46)) { const key = i + ',' + j; if (!next.has(key)) next.set(key, []); next.get(key).push(b); }
    }
    for (const l of next.values()) l.sort((a, b) => a.x + a.y - b.x - b.y);
    const sig = l => (l || []).map(b => b.type + b.x + ',' + b.y).join(';');
    for (const [key, t] of chunks) if (sig(next.get(key)) !== sig(tiles.get(key))) t.dirty = true;
    tiles = next;
  }
  // Una loseta de camino vista desde arriba, ya a su tamaño: reducir la lámina entera en cada trozo de suelo daba tirones.
  const texture = type => sprite('t' + type, 36, 72, 0, 0, g => { const [x, y, w, h] = KIT[type]; g.drawImage(kitArt, x, y, w, h, 0, 0, 36, 72); }).c;
  // Lo que une un camino con el suelo: la orilla de pasto de los senderos, tierra corrida donde topa con uno de ellos y piedras sueltas.
  let shoulder = null; const REACH = 0.55, ROUND_END = 0.26; // losetas de la orilla que quedan fuera del camino, y radio de las esquinas
  const meets = (x, y, side) => trailDistance(x + [0, 0.8, 0, -0.8][side], y + [-0.8, 0, 0.8, 0][side]) < 0.8; // ese lado da a un sendero
  function seams(g, world, ways, type, rim) {
    const { c, w } = (shoulder ||= trailArt('fringe')), grass = g.createPattern(c, 'repeat'), k = 1 / PX, stones = [];
    for (const b of ways) for (let side = 0; side < 4; side++) {
      const i = Math.floor(b.x), j = Math.floor(b.y), [ox, oy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][side]; if (type(i + ox, j + oy)) continue;
      const dirt = meets(b.x, b.y, side), u = side % 2 ? j : i, seed = i * 7 + side;
      if (dirt) { if (b.type !== 'way_planks') { world(); for (let n = 0; n < 9; n++) { const h1 = hash(seed + n * 31, j, 82), h2 = hash(seed + n * 31, j, 83), [x, y] = rim(b, side, (n + h1) / 9), deep = 0.02 + h2 * 0.2; g.globalAlpha = 0.35 + h1 * 0.35; g.fillStyle = h2 < 0.5 ? '#ab8f56' : '#b99c62'; g.beginPath(); g.ellipse(x - ox * deep, y - oy * deep, 0.05 + h1 * 0.09, 0.05 + h2 * 0.09, 0, 0, 7); g.fill(); } g.globalAlpha = 1; } }
      else {
        // En los rincones cada tramo termina en diagonal, para empalmar con el otro; en las esquinas de afuera, la orilla da la vuelta en abanico.
        const [tx, ty] = side % 2 ? [0, 1] : [1, 0], end = d => (type(i + tx * d, j + ty * d) ? (type(i + tx * d + ox, j + ty * d + oy) ? -1 : 0) : 1), e0 = end(-1), e1 = end(1), over = w - REACH, trimmed = e => (e > 0 ? ROUND_END : 0);
        const strip = path => { g.beginPath(); for (const [x, y] of path) g.lineTo(x, y); g.closePath(); g.translate(-REACH, side * 1.37); g.scale(k, k); g.fillStyle = grass; g.fill(); };
        const frame = () => { world(); if (side === 0) g.transform(0, 1, 1, 0, 0, j); else if (side === 1) g.transform(-1, 0, 0, 1, i + 1, 0); else if (side === 2) g.transform(0, -1, 1, 0, 0, j + 1); else g.transform(1, 0, 0, 1, i, 0); }; // x va hacia adentro del camino, e y a lo largo
        frame(); strip([[-REACH, u + trimmed(e0) - Math.min(0, e0) * REACH], [over, u + trimmed(e0) + Math.min(0, e0) * over], [over, u + 1 - trimmed(e1) - Math.min(0, e1) * over], [-REACH, u + 1 - trimmed(e1) + Math.min(0, e1) * REACH]]);
        if (side % 2 === 0) for (const [e, y, dir] of [[e0, u + ROUND_END, -1], [e1, u + 1 - ROUND_END, 1]]) if (e > 0) for (const turn of [0.262, 0.785, 1.309]) { frame(); g.translate(ROUND_END, y); g.rotate(-dir * turn); g.translate(-ROUND_END, -y); const far = (REACH + ROUND_END) * 0.275; strip([[ROUND_END, y], [-REACH, y - far], [-REACH, y + far]]); }
      }
      if (b.type === 'way_stone') for (let n = 0; n < (dirt ? 5 : 1); n++) { const h1 = hash(seed + n * 17, j, 85), h2 = hash(seed + n * 17, j, 86), [x, y] = rim(b, side, (n + 0.2 + h1 * 0.6) / (dirt ? 5 : 1)), far = dirt ? 0.02 + h2 * 0.42 : 0.18 + h2 * 0.3; if (h1 < (dirt ? 0.9 : 0.45)) stones.push([x + ox * far, y + oy * far, 0.06 + h2 * 0.06, h1]); }
    }
    world(); for (const [x, y, r, v] of stones) { // losas que se soltaron
      const shape = grow => { g.beginPath(); for (let n = 0; n < 7; n++) { const a = n * 0.898 + v * 6, d = (r + grow) * (0.8 + 0.4 * hash(n, Math.round(v * 999), 84)); g.lineTo(x + Math.cos(a) * d * (v < 0.4 ? 1.5 : 1), y + Math.sin(a) * d * (v < 0.4 ? 1 : 1.4)); } g.closePath(); };
      shape(0.025); g.fillStyle = '#4a452daa'; g.fill(); shape(0); g.fillStyle = ['#8f8a78', '#a19c89', '#7f7b6b'][Math.floor(hash(Math.round(v * 999), 3, 87) * 2.99)]; g.fill();
    }
  }
  function laid(g, px, world, list, plain) {
    if (!list.length) return;
    const type = (i, j) => laidAt.get(i * 1000 + j), ways = list.filter(b => b.type !== 'floor');
    // Orillas: siguen la posición en el mundo, así el borde continúa de una loseta a otra sin escalones. wear: cuánto se come el pasto al camino en ese punto.
    const wear = (b, u, line, side) => (b.type === 'way_planks' ? 0.03 : 0.03 + 0.12 * noise(u * 2.3, line * 3.1, 80) + (meets(b.x, b.y, side) ? 0.34 : 0.05) * hash(Math.floor(u * 5), line, 81)), sides = b => { const i = Math.floor(b.x), j = Math.floor(b.y); return [type(i, j - 1), type(i + 1, j), type(i, j + 1), type(i - 1, j)].map(Boolean); }; // arriba, derecha, abajo, izquierda
    const rim = (b, side, m, out = 0) => { const i = Math.floor(b.x), j = Math.floor(b.y), along = side % 2 ? j + m : i + m, d = wear(b, along, side % 2 ? i + (side === 1) + 0.5 : j + (side === 2), side) - out; return side === 0 ? [i + m, j + d] : side === 1 ? [i + 1 - d, j + m] : side === 2 ? [i + m, j + 1 - d] : [i + d, j + m]; };
    const outline = (b, n, out) => { // contorno de una loseta, con las esquinas de afuera redondeadas
      const round = b.type === 'way_planks' ? 0.12 : ROUND_END, i = Math.floor(b.x), j = Math.floor(b.y), cut = (a, z) => (n[a] || n[z] ? 0 : round), at = [];
      for (const [side, back, next, dir] of [[0, 3, 1, 1], [1, 0, 2, 1], [2, 1, 3, -1], [3, 2, 0, -1]]) for (let k = 0; k <= 8; k++) {
        const lo = cut(side, dir > 0 ? back : next), hi = 1 - cut(side, dir > 0 ? next : back), m = lo + (hi - lo) * (dir > 0 ? k : 8 - k) / 8;
        at.push(n[side] ? [[i + m, j - 0.02], [i + 1.02, j + m], [i + m, j + 1.02], [i - 0.02, j + m]][side] : rim(b, side, m, out)); }
      g.beginPath(); for (const [x, y] of at) g.lineTo(x, y); g.closePath();
    };
    world(); for (const [out, a] of [[0.2, 0.2], [0.09, 0.4]]) for (const b of ways) if (b.type !== 'way_planks') { outline(b, sides(b), out); g.globalAlpha = a; g.fillStyle = b.type === 'way_stone' ? '#6b6238' : b.type === 'way_sand' ? '#a08a4e' : '#80643a'; g.fill(); } g.globalAlpha = 1; // tierra que asoma alrededor
    g.strokeStyle = '#3b432266'; g.lineWidth = 0.07; for (const b of ways) { outline(b, sides(b), 0); g.stroke(); } // antes que las losetas, para que no se vea la unión
    for (const b of ways) {
      const i = Math.floor(b.x), j = Math.floor(b.y), n = sides(b), across = (n[1] || n[3]) && !(n[0] || n[2]), tex = texture(b.type), w = tex.width;
      world(); g.save(); outline(b, n, 0); g.clip();
      const [u, v, before, after] = across ? [j, i, n[0], n[2]] : [i, j, n[3], n[1]]; if (across) g.transform(0, 1, 1, 0, 0, 0);
      const a = before ? 0.12 : 0, z = after ? 0.12 : 0; g.drawImage(tex, 0, (v & 1) * w, w, w, u - a, v - 0.01, 1 + a + z, 1.02); g.restore();
    }
    if (ways.length) seams(g, world, ways, type, rim);
    const floors = list.filter(b => b.type === 'floor'); if (!floors.length) { px(); return; }
    px(); const face = (color, x0, y0, x1, y1) => { const a = toScreen(x0, y0), b = toScreen(x1, y1); g.fillStyle = color; g.beginPath(); g.moveTo(a.x, a.y - 1); g.lineTo(b.x, b.y - 1); g.lineTo(b.x, b.y + 5); g.lineTo(a.x, a.y + 5); g.closePath(); g.fill(); g.strokeStyle = '#2b1a0e'; g.lineWidth = 0.8; g.stroke(); };
    if (!plain) for (const b of floors) { const i = Math.floor(b.x), j = Math.floor(b.y); if (type(i, j + 1) !== 'floor') face('#6d4426', i, j + 1, i + 1, j + 1); if (type(i + 1, j) !== 'floor') face('#573519', i + 1, j, i + 1, j + 1); }
    const plank = kit('floor'), drawn = new Set(); g.save(); world(); g.beginPath();
    for (const b of floors) g.rect(b.x - 0.54, b.y - 0.54, 1.045, 1.045); g.fillStyle = '#2b1a0e'; g.fill(); g.clip(); px(); // el borde oscuro asoma bajo las paredes, en vez de pasto
    for (const b of floors) { // la lámina de piso mide 2x2: a cada loseta le toca su cuarto
      const i = Math.floor(b.x / 2), j = Math.floor(b.y / 2), key = i * 1000 + j; if (drawn.has(key)) continue; drawn.add(key);
      stampAt(g, plank, toScreen(i * 2 + 1, j * 2 + 1));
    }
    g.restore(); px();
  }

  // Pinta lo visible y adelanta como mucho un trozo por cuadro, para que caminar no dé tirones.
  function ground(ox, oy) {
    const need = new Set(), span = m => [Math.floor((-ox - m) / CHUNK), Math.floor((vw - ox + m) / CHUNK), Math.floor((-oy - m) / CHUNK), Math.floor((vh - oy + m) / CHUNK)];
    const [a, b, c, d] = span(0); let spare = 1;
    for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) {
      const key = i + ',' + j; need.add(key); let t = chunks.get(key);
      if (!t || (t.dirty && spare)) { if (t) spare--; t = { c: paintChunk(i, j) }; chunks.set(key, t); }
      cx.drawImage(t.c, i * CHUNK + ox, j * CHUNK + oy, CHUNK + 0.5, CHUNK + 0.5);
    }
    const [e, f, m, n] = span(200);
    for (let j = m; j <= n; j++) for (let i = e; i <= f; i++) { const key = i + ',' + j; need.add(key); if (spare && !chunks.has(key)) { spare--; chunks.set(key, { c: paintChunk(i, j) }); } }
    if (chunks.size > need.size + 4) for (const key of chunks.keys()) if (!need.has(key)) { chunks.delete(key); if (chunks.size <= need.size + 4) break; }
  }

  // Adornos altos y recursos agrupados por zonas de 4x4 losetas.
  let drawn = null; // el terreno que ya está pintado
  function prepare(s) {
    if (drawn !== WORLD) { drawn = WORLD; chunks.clear(); cam.x = cam.y = null; known = null; tiles = new Map(); water = (WORLD.seed ? [...DEPTHS, ...DEEPER] : DEPTHS).map(([w, c]) => [riverPath(w), c]); fresh.forEach(fn => fn()); }
    scenery = makeScenery(s); const some = o => o.name.startsWith('flower') && hash(Math.round(o.x * 9), Math.round(o.y * 9), 95) < 0.12; // algunas flores sueltas son macizos: cambian con la estación
    for (const o of scenery.flat) if (some(o)) scenery.tall.push({ x: o.x, y: o.y, name: 'patch', size: 0.8 }); scenery.flat = scenery.flat.filter(o => !some(o)); for (const o of scenery.flat) o.q = toScreen(o.x, o.y);
    const map = zones = new Map();
    for (const o of scenery.tall) { const i = Math.floor(o.x / CELL), j = Math.floor(o.y / CELL), key = i * 1000 + j; if (!map.has(key)) map.set(key, []); map.get(key).push(o); }
    buckets = [];
    for (let j = -3; j < MAP / CELL + 3; j++) for (let i = -3; i < MAP / CELL + 3; i++) buckets.push({ i, j, q: toScreen((i + 0.5) * CELL, (j + 0.5) * CELL), tall: map.get(i * 1000 + j) || [] });
  }
  let zones = new Map(); const fresh = []; // qué más hay que olvidar al cambiar de terreno
  function lookOf(s, r) { // cerca del campamento no quedan tocones
    if (r.amount > 0) return r.look; if (r.amount < 0) return null; if (r.type === 'berry') return 'bush'; if (r.type !== 'tree') return null;
    let hide = stumps.get(r); if (hide === undefined) { hide = inCamp(s, r); stumps.set(r, hide); } return hide ? null : 'stump';
  }

  // ---------- Casas ----------
  // Postes donde se juntan o terminan paredes y cercas.
  function postsOf(s) {
    const d = digest(s); if (d.posts) return d.posts;
    const at = new Map();
    for (const b of s.structures) if (!b.plan && BUILDS[b.type].edge) {
      const kind = b.type === 'fence' || b.type === 'gate' ? 'fencePost' : 'wallPost', x = alongX(b);
      for (const e of [-0.5, 0.5]) { const px = b.x + (x ? e : 0), py = b.y + (x ? 0 : e), key = kind + px + ',' + py; if (!at.has(key)) at.set(key, { post: kind, x: px, y: py, n: [0, 0], edges: [] }); const v = at.get(key); v.n[x ? 1 : 0]++; v.edges.push(b); }
    }
    d.posts = [...at.values()].filter(v => v.edges.some(b => b.type === 'door') || (v.x + v.y) % 2 === 0 || !(v.n[0] + v.n[1] === 2 && (v.n[0] === 0 || v.n[1] === 0)));
    return d.posts;
  }
  const low = (name, mirror) => { // pared recortada a ras del suelo, para ver el interior
    const s = kit(name, 1, mirror), w = name === 'wallPost' ? 0 : 15, k = mirror ? -1 : 1;
    return sprite(`l${name}${mirror ? 'm' : ''}`, 40, 44, 20, 32, g => {
      g.beginPath(); if (w) { g.moveTo(-w * k - k, 7.5 + 5.5); g.lineTo(w * k + k, -7.5 + 4.5); g.lineTo(w * k + k, -7.5 - LOW); g.lineTo(-w * k - k, 7.5 - LOW); } else g.rect(-9, -LOW - 2, 18, LOW + 8); g.closePath(); g.save(); g.clip(); stampAt(g, s, { x: 0, y: 0 }); g.restore();
      if (w) { g.strokeStyle = '#3a2412'; g.lineWidth = 3; g.beginPath(); g.moveTo(-w * k, 7.5 - LOW); g.lineTo(w * k, -7.5 - LOW); g.stroke(); g.strokeStyle = '#a9763f'; g.lineWidth = 1.6; g.stroke(); }
    });
  };
  // Nombre del dibujo de cada construcción.
  const garden = b => (!b.crop ? (season === 'winter' ? 'gardenSnow' : 'garden0') : b.crop.g >= 2 ? 'garden2' : b.crop.g ? 'garden1' : 'garden0');
  const lookFor = b => (b.type === 'garden' ? garden(b) : b.type === 'wall' ? ((b.x + b.y) * 2 % 4 < 2 ? 'wall0' : 'wall1') : b.type);
  function plot(b) { // huerto: surcos con semillas y tierra oscura cuando está regado
    const name = garden(b), sown = b.crop && !b.crop.g, wet = b.crop?.wet, s = kit(name); if (!sown && !wet) return s;
    return sprite(`g${name}${sown ? 's' : ''}${wet ? 'w' : ''}`, s.w, s.h, s.ax, s.ay, g => {
      stampAt(g, s, { x: 0, y: 0 });
      if (wet) { g.save(); g.beginPath(); for (const [x, y] of [[0, -28], [50, -2], [0, 24], [-50, -2]]) g.lineTo(x, y); g.closePath(); g.clip(); g.globalCompositeOperation = 'source-atop'; g.fillStyle = '#10183a4d'; g.fillRect(-60, -60, 120, 120); g.restore(); }
      if (sown) for (let i = 0; i < 12; i++) { const q = toScreen(-0.55 + (i % 4) * 0.37, -0.5 + Math.floor(i / 4) * 0.5); blob(g, '#e9cf96', q.x, q.y, 2, 1.5); }
    });
  }

  function person(look, frame, size = 1) {
    const shut = SHUT[frame], [sx, sy, w, h, ax, ay] = CAST[`${look}_${shut || frame}`], k = CAST_SCALE * size, pad = 8;
    return sprite(`c${look}${frame}${size === 1 ? '' : 'j'}`, w * k + pad * 2, h * k + pad * 2, ax * k + pad, ay * k + pad, g => {
      const tall = CAST[`${look}_f0`][3] * k, flat = /^[ztqnvxy]/.test(frame) ? 1.6 : 1; blob(g, '#0004', 0, -1, tall * 0.21 * flat, tall * 0.085); // acostada o sentada, la sombra es más ancha
      g.drawImage(castArt, sx, sy, w, h, -ax * k, -ay * k, w * k, h * k);
      if (shut && EYES[look]) { // el mismo cuadro con los ojos cerrados y las mejillas rojas
        const [x, y, skin, lash] = EYES[look]; g.scale(k, k); g.fillStyle = skin; g.beginPath(); g.roundRect(x, y, 17, 18, 5); g.fill(); g.strokeStyle = lash; g.lineWidth = 2.6; g.beginPath(); g.moveTo(x + 1, y + 10); g.quadraticCurveTo(x + 8, y + 16, x + 16, y + 10); g.stroke(); blob(g, '#f0757a66', x + 5, y + 22, 6, 3.4);
      }
    });
  }
  const SHUT = { sz: 's0', uz: 'u0' }, EYES = { otoosan: [8.5, -176, '#f7cca4', '#17120f'], tsuki: [5.5, -161, '#fbd8bc', '#241533'], yami: [6.5, -161, '#fbd3b0', '#3a1414'] }; // dónde está el ojo de perfil, el color de la piel y el de las pestañas

  // Nadando solo se ve de los hombros para arriba; lo demás queda bajo el agua.
  function bather(look, frame) {
    const [sx, sy, w, h, ax] = CAST[`${look}_${frame}`], k = CAST_SCALE, cut = Math.round(CAST[`${look}_f0`][3] * 0.55);
    return sprite(`v${look}${frame}`, w * k + 4, cut * k + 4, ax * k + 2, cut * k + 2, g => {
      g.drawImage(castArt, sx, sy, w, cut, -ax * k, -cut * k, w * k, cut * k); g.globalCompositeOperation = 'source-atop'; const f = g.createLinearGradient(0, -11, 0, 0); f.addColorStop(0, '#4b7f7c00'); f.addColorStop(1, '#4b7f7ce6'); g.fillStyle = f; g.fillRect(-60, -11, 120, 12);
    });
  }
  const SUIT = { fz: 'f0', b1: 'b0', b2: 'b0', w1: 'w0' }, dressed = (c, child, frame) => { const f = SUIT[frame] || frame, suit = c.suit && /^[fbsw]/.test(f); return suit ? [c.id + 'W', f] : [child ? c.hair : c.id, frame]; }; // en traje de baño solo caminan, saludan y nadan

  // Elige el cuadro. El ritmo de los pasos sigue la velocidad real, así los pies casi no patinan.
  const seatedAt = c => c.seat || (c.act?.kind === 'bench' && c.act.there ? { b: c.act.bench, i: c.act.seat } : null); // en qué lugar de una banca está
  function poseOf(c, child, time) {
    let g = gait.get(c.id); if (!g) { g = { x: c.x, y: c.y, time, step: 0, view: 'f', flip: false, seed: gait.size * 1.7 }; gait.set(c.id, g); }
    const d = Math.hypot(c.x - g.x, c.y - g.y), dt = Math.max(0, time - g.time); g.x = c.x; g.y = c.y; g.time = time;
    const job = c.act?.there ? c.act.kind : null, turn = (frames, speed) => frames + Math.floor(time * speed + g.seed) % 2; g.long = 0;
    const cat = c.id === 'tsuki' || c.id === 'yami', on = seatedAt(c); if (on) { g.view = 'f'; g.flip = !!on.b.flip; return [g, (time + g.seed) % 4.3 < 0.13 ? 'tz' : 't0']; }
    if (cat && (job === 'rest' || (job === 'sleep' && !c.act.bed))) { g.view = 'f'; g.flip = g.seed % 3.4 > 1.7; return [g, 'q' + [0, 1, 2, 3, 2, 1][Math.floor(time * 0.8 + g.seed) % 6]]; } // hechas bolita, moviendo la cola
    if (job === 'dance') { const n = Math.floor(time * 2.6 + g.seed) % 8; g.flip = n % 4 > 1; g.view = n < 4 ? 'f' : 's'; return [g, n < 4 ? (child ? 'j' : 'w') + n % 2 : 's' + [1, 3][n % 2]]; } // brinca, gira y vuelve a empezar
    if (cat && job === 'observe' && !c.carry && !c.suit) { g.view = 'f'; g.flip = g.seed % 3.4 > 1.7; return [g, 'n0']; }
    if (job === 'sleep') { g.view = 'f'; g.flip = g.seed % 3.4 > 1.7; return [g, 'z0']; } if (job === 'rest') { g.view = 'f'; g.flip = false; return [g, (time + g.seed) % 7 < 5.6 ? 'tz' : 't0']; }
    if (job === 'stretch') { // manos al suelo, se alarga con los ojos cerrados y se endereza; Niji lo hace sentada, con un bostezo
      if (g.act !== c.act) { g.act = c.act; g.since = time; } const n = (time - g.since) / STRETCH, k = g.long = Math.max(0, Math.min(1, Math.min(n - 0.18, 0.86 - n) * 7)); g.view = 'f'; g.flip = cat && g.seed % 3.4 > 1.7; return [g, cat ? (n < 0.18 ? 'x0' : n > 0.86 ? 'n0' : k > 0.9 ? 'x2' : 'x1') : k > 0.4 ? 'y0' : 'v1'];
    }
    if (job === 'sit') { g.view = 'f'; g.flip = false; return [g, (time + g.seed) % 9 < 2.4 ? turn('v', 2.2) : turn('t', 0.35)]; } if (job === 'wave') { g.view = 'f'; g.flip = false; return [g, turn('w', 2.4)]; } // Niji
    const f = c.face || { x: 1, y: 1 }, dx = (f.x - f.y) * HW, dy = (f.x + f.y) * HH, side = Math.abs(dx), up = Math.abs(dy) * (g.view === 's' ? 0.85 : 1.25); // margen: en diagonal no cambia de vista a cada rato
    const blink = (time + g.seed) % 4.3 < 0.13;
    const aim = frame => { if (side > 2) g.flip = dx < 0; g.view = 's'; return [g, frame]; };
    if (c.swing) { const [name, ...at] = SWING[c.swing.kind], n = c.swing.t / 0.5; return aim(name + at.filter(k => n >= k).length); }
    if (c.fishing) return aim(c.fishing.t < 0.22 ? 'r0' : c.fishing.t < 0.5 ? 'r1' : biting(c) ? 'r3' : 'r2');
    const move = !c.moving && !c.carry && (child ? KID_WORK : c.id !== 'otoosan' && WORK)?.[job]; if (move) return aim(turn(move, RHYTHM[move]));
    if (!c.moving && !c.carry && (job === 'chop' || job === 'mine')) return aim('c0'); // los brazos al frente, con el hacha o el pico
    if (!c.moving && !c.carry && c.cheer > 0) { g.view = 'f'; g.flip = false; return [g, turn(child ? 'j' : 'w', 5)]; }
    if (c.idle > 14) { g.view = 'f'; g.flip = false; return [g, blink || (time + g.seed) % 9 < 1.2 ? 'tz' : 't0']; }
    g.view = side > up ? 's' : dy < 0 ? 'b' : 'f'; g.flip = g.view === 's' && dx < 0; const twin = !child && c.id !== 'otoosan', hands = (c.carry || (job === 'help' && c.act.follow.carry)) && (g.view === 's' || (twin && g.view === 'f')) ? 'c' : g.view; if (hands === 'c') g.flip = dx < 0;
    if (!c.moving) { g.step = 0; return [g, g.view === 'f' && blink && c.id !== 'niji' ? 'fz' : hands + '0']; }
    if (d < 2) g.step += Math.sqrt(d * dt) * (child ? CADENCE.child : CADENCE.adult);
    return [g, hands + (g.view === 's' && !(twin && hands === 'c') ? '1023' : '1020')[Math.floor(g.step) % 4]];
  }
  function creature(a, q, time) {
    const id = 'a' + a.id; let g = gait.get(id); if (!g || g.kind !== a.kind) { g = { kind: a.kind, x: a.x, y: a.y, step: a.id, flip: a.id % 2 === 1, seed: a.id * 1.3 }; gait.set(id, g); }
    const d = Math.hypot(a.x - g.x, a.y - g.y), dx = a.face ? a.face.x - a.face.y : 0; g.x = a.x; g.y = a.y;
    if (a.moving) { if (Math.abs(dx) > 0.12) g.flip = dx < 0; if (d < 1) g.step += d * 4 / STRIDE[a.kind]; }
    const hop = a.kind === 'rabbit' && a.moving, n = Math.floor(g.step) % 4, frame = a.moving ? (hop ? [1, 2, 2, 3][n] : n) : a.kind === 'rabbit' ? 0 : 1;
    const peck = !a.moving && (a.kind === 'chicken' || a.kind === 'starhen') && (time + g.seed) % 3.7 < 0.9 ? Math.max(0, Math.sin(time * 14)) * 0.22 : 0;
    turned(kit(a.kind + frame), q.x, q.y - (hop ? Math.sin((g.step % 4) / 4 * Math.PI) * 7 : 0), g.flip, peck, a.moving ? 1 : 1 + Math.sin(time * 1.9 + g.seed) * 0.012);
  }

  const label = (text, size, bold) => sign(`t${size}${bold}${text}`, text.length * size * 0.72 + 12, size + 8, (text.length * size * 0.72 + 12) / 2, size + 2, g => {
    g.font = `${bold ? 700 : 500} ${size}px system-ui,sans-serif`; g.textAlign = 'center'; g.lineWidth = 3; g.strokeStyle = '#17231e'; g.strokeText(text, 0, 0); g.fillStyle = '#fff'; g.fillText(text, 0, 0);
  });
  const cry = text => sign('y' + text, text.length * 11 + 14, 24, (text.length * 11 + 14) / 2, 17, g => { g.font = '700 16px system-ui,sans-serif'; g.textAlign = 'center'; g.lineWidth = 3.5; g.strokeStyle = '#4a1c38'; g.strokeText(text, 0, 0); g.fillStyle = '#ffd6e8'; g.fillText(text, 0, 0); });
  const phrase = text => { // una frase completa, en uno o dos renglones
    const words = text.split(' '), half = text.length / 2, rows = ['']; for (const w of words) { const i = rows.length - 1; if (text.length > 22 && i === 0 && rows[0].length + w.length / 2 > half) rows.push(w); else rows[i] = (rows[i] + ' ' + w).trim(); }
    const wide = Math.max(...rows.map(r => r.length)) * 7.4 + 22, tall = rows.length * 16 + 12; return sign('s' + text, wide + 4, tall + 10, wide / 2 + 2, tall + 8, g => {
      g.font = '600 13px system-ui,sans-serif'; const w = Math.max(...rows.map(r => g.measureText(r).width)) + 18; g.fillStyle = '#fffdf6'; g.strokeStyle = '#17231e'; g.lineWidth = 1.5; g.beginPath(); g.roundRect(-w / 2, -tall - 6, w, tall, 9); g.fill(); g.stroke(); g.beginPath(); g.moveTo(-5, -7); g.lineTo(0, 0); g.lineTo(5, -7); g.fill(); g.beginPath(); g.moveTo(-5, -6.5); g.lineTo(0, 0); g.lineTo(5, -6.5); g.stroke();
      g.fillStyle = '#17231e'; g.textAlign = 'center'; rows.forEach((r, i) => g.fillText(r, 0, -tall + 10 + i * 16)); });
  };
  const brushArt = () => sprite('brushArt', 34, 30, 7, 23, g => { const [x, y, w, h] = KIT.brush, k = 0.36; g.drawImage(kitArt, x, y, w, h, -3, -h * k + 3, w * k, h * k); }); // apoyado en la punta del mango
  const twinkle = (x, y, r) => { cx.fillStyle = '#fff6c8'; cx.beginPath(); cx.moveTo(x, y - r); cx.quadraticCurveTo(x, y, x + r, y); cx.quadraticCurveTo(x, y, x, y + r); cx.quadraticCurveTo(x, y, x - r, y); cx.quadraticCurveTo(x, y, x, y - r); cx.fill(); };
  const love = () => sign('love', 24, 24, 12, 12, g => picture(g, 'heart', 0, 0, 21));
  const bubble = name => sign('w' + name, 34, 38, 17, 36, g => {
    g.fillStyle = '#fffdf6'; g.strokeStyle = '#17231e'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(-4, -7); g.lineTo(0, -1); g.lineTo(4, -7); g.arc(0, -20, 13.5, 1.2, 1.94 + Math.PI * 2 - 0.001); g.closePath(); g.fill(); g.stroke(); picture(g, name, 0, -20, 19);
  });
  function picture(g, name, x, y, size) { // un dibujo cualquiera, centrado en un cuadro
    const [img, [sx, sy, w, h]] = KIT[name] ? [kitArt, KIT[name]] : ATLAS[name] ? [art, ATLAS[name]] : [castArt, head(name)], k = size / Math.max(w, h);
    g.imageSmoothingQuality = 'high'; g.drawImage(img, sx, sy, w, h, x - w * k / 2, y - h * k / 2, w * k, h * k);
  }
  const head = who => { const [x, y, w, h] = CAST[who + '_f0']; return [x, y, w, Math.round(h * 0.5)]; };
  const glow = (color = '') => sprite('glow' + color, 420, 300, 210, 150, g => { g.scale(1, 0.7); const f = g.createRadialGradient(0, 0, 8, 0, 0, 205); const [a, b, c] = color ? ['#b7a8ffb8', '#6f74e05c', '#4a50c000'] : ['#ffb45ccc', '#e0803c66', '#c0602000']; f.addColorStop(0, a); f.addColorStop(0.4, b); f.addColorStop(1, c); g.fillStyle = f; g.fillRect(-210, -214, 420, 428); });

  // Lo que alguien lleva en brazos.
  function carried(l, x, y) {
    if (l.type === 'log') for (let i = 0; i < l.n; i++) put(kit('log'), x, y + 16 - i * 9);
    else if (l.type === 'wood') for (let i = 0; i < Math.min(3, l.n); i++) put(kit('plank'), x, y + 12 - i * 5);
    else { const name = HOLD[l.type] || l.type; put(KIT[name] ? kit(name) : piece(name, 0.45), x, y + 12); }
  }

  // Quien está acostado se dibuja sobre la cama, ya tapado con la manta. Antes de caer en ella da un brinco.
  const inBed = c => c.bed || ((c.act?.kind === 'sleep' || c.act?.kind === 'cuddle') && c.act.there && c.act.bed), bedOf = c => c.bed?.b || (inBed(c) ? c.act.bed : null);
  const pillow = (b, c) => { const p = b.type === 'cot' ? HEADS.cot : b.type === 'bed' && HEADS[c.id]; return p ? { x: b.flip ? -p[0] : p[0], y: p[1] } : { x: (c.act?.slot || 0) * 24 - 12, y: -50 }; };
  const hops = new Map(), hopping = c => { const h = hops.get(c.id), t = h?.bed ? (clock - h.at) / HOP_TIME : 1; return t < 1 ? t : 1; }; // de dónde salta cada quien, y por dónde va (1 = ya cayó)
  function noteHops(people) { for (const c of people) { const b = bedOf(c), h = hops.get(c.id); if (!b) hops.set(c.id, { x: c.x, y: c.y }); else if (h?.bed !== b) hops.set(c.id, { x: h?.x ?? c.x, y: h?.y ?? c.y, bed: b, at: h && !h.bed && b.type !== 'shelter' && Math.hypot(h.x - b.x, h.y - b.y) < 4 ? clock : -9 }); } }
  function tucked(b, q, s, mirror) {
    const cozy = s.scene?.bed === b, lay = (name, c) => { const h = pillow(b, c); touchable.push({ c, x: q.x + h.x, y: q.y + h.y + 16, w: 18, h: 40 }); put(kit(name, 1, mirror), q.x, q.y); };
    if (b.type === 'cot') { const c = s.children.find(c => bedOf(c) === b); if (c && hopping(c) === 1) lay(`lie_${c.hair}${Math.sin(clock * 1.7 + b.x) > 0 ? 1 : 0}`, c); return; }
    for (const [k, c] of [s.twins[1], s.player, s.twins[0]].entries()) if (bedOf(c) === b && hopping(c) === 1) { // de atrás hacia adelante
      const up = cozy ? s.scene.step === 'come' || (clock + k * 1.3) % 5.2 < 3.2 : c === s.player && c.bed.time < 1.6; lay(`lie_${c.id}${up ? 1 : 0}`, c); // sonríe, o cierra los ojos
    }
  }

  const mirrored = b => (BUILDS[b.type].edge ? alongX(b) : !!b.flip), imageOf = (b, name = lookFor(b)) => (KIT[name] || gear[name] ? kit(name, 1, mirrored(b)) : piece(name));
  const STANDING = { gate: 'gatePosts', torch: 'torchStick' }; // en el mundo, la hoja y la llama se dibujan aparte porque se mueven
  function structure(b, q, s, state) {
    const mirror = mirrored(b), name = lookFor(b), base = () => imageOf(b);
    if (b.plan) { cx.globalAlpha = BUILDS[b.type].roof ? 0.2 : BUILDS[b.type].edge ? 0.5 : 0.75; const c = dyed(name + (mirror ? 'm' : ''), base(), '#3f6bffb0'); mirror && !KIT[name] ? turned(c, q.x, q.y, true) : put(c, q.x, q.y); cx.globalAlpha = 1; return; }
    if (state === 'low') { if (b.type !== 'door') put(low('wall0', mirror), q.x, q.y); return; }
    if (b.type === 'garden') return put(plot(b), q.x, q.y);
    if (!KIT[name]) return turned(piece(name), q.x, q.y, mirror);
    if (b.type === 'torch') flame(b, q, clock);
    if (b.type === 'bed' || b.type === 'cot') { // el colchón rebota cuando alguien cae
      const late = Math.min(...[...hops.values()].filter(h => h.bed === b).map(h => clock - h.at - HOP_TIME).filter(v => v >= 0), 9), give = late < BOUNCE ? Math.sin(late / BOUNCE * Math.PI * 2) * 0.06 * (1 - late / BOUNCE) : 0;
      cx.save(); cx.translate(q.x, q.y); cx.scale(1 + give * 0.5, 1 - give); put(base(), 0, 0); const n = touchable.length; tucked(b, { x: 0, y: 0 }, s, mirror); cx.restore(); for (const o of touchable.slice(n)) { o.x += q.x; o.y += q.y; } return;
    }
    put(STANDING[b.type] ? kit(STANDING[b.type], 1, mirror) : base(), q.x, q.y); if (b.type === 'fire') flame(b, q, clock);
  }

  // Hoja de una puerta: gira sobre sus bisagras. at: dónde queda en pantalla el centro del marco.
  function hang(s, { b, hinge }) { // hacia dónde apunta la hoja en este momento, en cuadros
    const d = doorState(s, b), k = d ? d.k * d.k * (3 - 2 * d.k) : 0, turn = k * WIDE, along = -hinge * Math.cos(turn) * LEAF, out = (d?.side || 1) * Math.sin(turn) * LEAF, h = hinge * LEAF / 2;
    return alongX(b) ? { from: [h, 0], x: along, y: out } : { from: [0, h], x: out, y: along };
  }
  const shortLeaf = () => { const t = kit('leafTall'); return sprite('leafCut', t.w, LOW + 4, t.ax, LOW, g => { stampAt(g, t, { x: 0, y: 0 }); }); };
  function doorLeaf(q, b, o, state) {
    const a = toScreen(...o.from), u = toScreen(o.x, o.y), n = toScreen(-o.y * 0.07, o.x * 0.07), back = n.y > 0 ? -1 : 1, name = b.type === 'gate' ? 'leafLow' : 'leafTall', sp = state === 'low' ? shortLeaf() : kit(name), w = 27.6, x = q.x + a.x, y = q.y + a.y;
    const tall = state === 'low' ? LOW : KIT[name][3] * KIT[name][6] * (b.type === 'gate' ? 0.84 : 1), tx = n.x * back, ty = n.y * back; // el canto: así no desaparece cuando queda de lado
    cx.fillStyle = '#3d2614'; cx.beginPath(); for (const [px, py] of [[x, y], [x, y - tall], [x + tx, y + ty - tall], [x + tx + u.x, y + ty + u.y - tall], [x + tx + u.x, y + ty + u.y], [x + u.x, y + u.y]]) cx.lineTo(px, py); cx.closePath(); cx.fill();
    const was = cx.globalAlpha, dim = (o.x * o.x) / (LEAF * LEAF); cx.save(); cx.translate(x, y); cx.transform(u.x / w, u.y / w, 0, 1, 0, 0); put(sp, 0, 0); if (dim > 0.05) { cx.globalAlpha = was * dim; put(dyed(state === 'low' ? 'leafCut' : name, sp, '#1c0f0636'), 0, 0); } cx.restore(); // de este lado le da menos luz
  }
  // ---------- El puerto y la balsa de Niji ----------
  const SIDES = [['raftE', 1, 0], ['raftS', 0, 1], ['raftN', 0, -1], ['raftW', -1, 0]]; let bow = 'raftE';
  function heading(f) { const l = Math.hypot(f.x, f.y) || 1, near = ([name, x, y]) => (f.x * x + f.y * y) / l + (name === bow ? 0.16 : 0); bow = SIDES.reduce((a, b) => (near(b) > near(a) ? b : a))[0]; return bow; } // margen: en las curvas no cambia de lado a cada rato
  function wake(at, r, time) { // estela, o el agua que mece a la balsa amarrada
    cx.lineWidth = 1.6; cx.strokeStyle = '#dcefe8'; const l = Math.hypot(r.face.x, r.face.y) || 1, sail = r.step !== 'docked', q = at(r);
    for (let i = 0; i < 4; i++) { const t = (time * (sail ? 0.5 : 0.22) + i / 4) % 1, back = sail ? 1.4 + t * 2.6 : 0, p = sail ? at({ x: r.x - r.face.x / l * back, y: r.y - r.face.y / l * back }) : q; cx.globalAlpha = (1 - t) * (sail ? 0.6 : 0.3); cx.beginPath(); cx.ellipse(p.x, p.y, (sail ? 26 : 84) + t * 22, (sail ? 12 : 42) + t * 11, 0, 0, 7); cx.stroke(); } cx.globalAlpha = 1;
  }
  function vendor(q, s, name, time) { // asomada al mostrador: saluda si estás cerca
    const near = Math.hypot(s.player.x - DOCK.head.x, s.player.y - DOCK.head.y) < 5, side = name === 'raftS' ? -1 : 1, blink = time % 4.1 < 0.14; cx.save(); cx.translate(q.x, q.y); if (side < 0) cx.scale(-1, 1); cx.beginPath(); for (const [x, y] of WINDOW) cx.lineTo(x, y); cx.closePath(); cx.clip();
    put(person('niji', near ? (blink || time % 5 > 3.6 ? 'w1' : 'w0') : 'f0', 0.8), 46 / 2.6, 42 / 2.6 + Math.sin(time * 2.2) * 0.4); cx.restore();
  }
  // Llama que se mueve, con chispas que suben.
  function flame(b, q, time) {
    const [name, dx, dy] = FIRE_AT[b.type], seed = b.x * 3.7 + b.y * 1.3, x = q.x + (b.type === 'torch' && b.flip ? -dx : dx), y = q.y + dy; put(kit(name + Math.floor(time * 10 + seed) % FLAMES), x, y);
    for (let i = 0; i < 3; i++) { const t = (time * 0.7 + seed + i / 3) % 1; cx.globalAlpha = (1 - t) * 0.9; blob(cx, t < 0.4 ? '#ffd75e' : '#ff8a3c', x + Math.sin(time * 3 + i * 2.1 + seed) * (2 + t * 5), y - (b.type === 'torch' ? 22 : 12) - t * 24, 1.1 - t * 0.5); } cx.globalAlpha = 1;
  }

  // Pose de los dos durante un abrazo, un beso o un baile: dónde va cada quien, qué cuadro usa y cuánto se inclina.
  function pairUp(s, time) {
    const d = s.duo; if (d?.step !== 'on') return null; const p = s.player, c = d.who, kid = isChild(c), mid = { x: (p.x + c.x) / 2, y: (p.y + c.y) / 2 }, ease = Math.min(1, d.t * 2.2 + (d.kind === 'pat' ? 0.4 : 0), (DUO[d.kind].time - d.t) * 3), pair = new Map();
    if (d.kind === 'dance') { // giran uno alrededor del otro, primero para un lado y luego para el otro
      const a = Math.atan2(c.y - p.y, c.x - p.x) + Math.sin(d.t / DUO.dance.time * Math.PI) * 9.4, r = 0.34 + Math.sin(time * 1.7) * 0.05; for (const [o, k] of [[c, 1], [p, -1]]) pair.set(o, { x: mid.x + Math.cos(a) * r * k, y: mid.y + Math.sin(a) * r * k, face: { x: -Math.cos(a) * k, y: -Math.sin(a) * k }, moving: true, up: Math.abs(Math.sin(time * 4.4)) * 3 * ease, lean: Math.sin(time * 4.4) * 0.05 * ease }); return pair;
    }
    if (d.kind === 'kiss') { // le toca la mejilla, se inclinan, cierran los ojos y se besan; ella, de puntitas
      const glide = (a, b) => { const v = Math.max(0, Math.min(1, (d.t - a) / (b - a))); return v * v * (3 - 2 * v); }, near = glide(KISS.near, KISS.meet) * (1 - glide(KISS.part, KISS.part + 0.6)), shut = near > 0.55, half = (15.6 + near) / (HW * 2), soft = shut ? Math.sin(time * 3.2) * 0.008 : 0;
      for (const [o, k] of [[c, d.side], [p, -d.side]]) pair.set(o, { x: mid.x + half * k, y: mid.y - half * k, face: { x: -k, y: k }, moving: false, frame: o === c ? (shut ? 'sz' : 's0') : shut ? 'uz' : d.t < KISS.meet && d.t > 0.2 ? 'y0' : 's0', front: o === p, up: o === c ? near * 4.5 : 0, lean: -k * (near * 0.1 + soft) }); return pair;
    }
    if (d.kind === 'brush') { // ella le da la espalda y él le pasa el cepillo de arriba abajo; ella cierra los ojos a ratos
      const half = 23.5 / (HW * 2), n = (d.t % 1.7) / 1.7; for (const [o, k] of [[c, d.side], [p, -d.side]]) pair.set(o, { x: mid.x + half * k, y: mid.y - half * k, face: { x: d.side, y: -d.side }, moving: false, frame: o === c ? (d.t > 1 && d.t % 4 < 3.2 ? 'sz' : 's0') : COMBING[Math.min(3, Math.floor(n * 4))][0], front: o === p, up: 0, lean: o === c ? -d.side * (0.02 + Math.sin(n * Math.PI) * 0.025) : 0, brush: o === p ? COMBING[Math.min(3, Math.floor(n * 4))] : null }); return pair;
    }
    const pat = d.kind === 'pat', far = DUO[d.kind].gap * HW / Math.SQRT2, near = pat ? (kid && !c.grown ? 14 : 15) : kid ? 8 : 9.4, sway = Math.sin(time * 2) * 0.025, half = (far + (near - far) * ease) / (HW * 2); // medio cuerpo entre los dos
    for (const [o, k] of [[c, d.side], [p, -d.side]]) pair.set(o, { x: mid.x + half * k, y: mid.y - half * k, face: { x: -k, y: k }, moving: false, arms: !pat, frame: !pat ? null : o === c ? 'tz' : (kid && !c.grown ? 'u' : 'y') + (Math.sin(time * 6.5) > 0 ? 1 : 0), front: o === p, pat, up: 0, lean: (-k * 0.05 + sway) * ease });
    return pair;
  }

  // Brillos que bajan con la corriente y espuma de la cascada: lo único animado del paisaje.
  function ripples(ox, oy, time) {
    cx.lineWidth = 1.5; cx.strokeStyle = '#cfe3da'; cx.lineCap = 'round';
    for (const river of RIVERS) for (let i = 1; i < river.length - 1; i++) {
      const a = river[i], b = river[i + 1], q = toScreen(a.x, a.y), m = 60 + a.w * 40; if (q.x + ox < -m || q.x + ox > vw + m || q.y + oy < -m || q.y + oy > vh + m) continue;
      for (let n = 0; n < 2 + a.w / 3; n++) {
        const t = (time * 0.35 + hash(i, n, 70)) % 1, side = (hash(i, n, 71) - 0.5) * 1.3 * a.w, l = Math.hypot(b.x - a.x, b.y - a.y) || 1, dx = (b.x - a.x) / l, dy = (b.y - a.y) / l;
        const p = toScreen(a.x + dx * t * 0.8 - dy * side, a.y + dy * t * 0.8 + dx * side), e = toScreen(dx * 0.22, dy * 0.22);
        cx.globalAlpha = Math.sin(t * Math.PI) * 0.45; cx.beginPath(); cx.moveTo(p.x + ox - e.x, p.y + oy - e.y); cx.lineTo(p.x + ox + e.x, p.y + oy + e.y); cx.stroke();
      }
    }
    cx.globalAlpha = 1;
  }

  // Caña, hilo y flotador. out: a dónde cae el anzuelo, ya en pantalla. held: punta de la caña, si el dibujo ya la trae.
  function fishing(q, out, time, pull, held) {
    const left = out.x < q.x, hx = q.x + (left ? -10 : 10), hy = q.y - 30; if (!held) turned(kit('rod', 0.85), hx, hy, left, pull ? -0.12 : 0);
    const tip = held ? { x: q.x + (left ? -held[0] : held[0]), y: q.y - held[1] } : { x: hx + (left ? -50 : 50), y: hy - 47 }, y = out.y + Math.sin(time * (pull ? 22 : 2.4)) * (pull ? 3 : 1); cx.strokeStyle = '#f4f1e6cc'; cx.lineWidth = 0.8; cx.beginPath(); cx.moveTo(tip.x, tip.y); cx.quadraticCurveTo((tip.x + out.x) / 2, Math.max(tip.y, y) - 4, out.x, y); cx.stroke();
    cx.strokeStyle = '#e6f3ee99'; cx.lineWidth = 1; cx.beginPath(); cx.ellipse(out.x, out.y + 2, pull ? 11 : 6, pull ? 5 : 3, 0, 0, 7); cx.stroke(); blob(cx, '#fff', out.x, y, 3); blob(cx, '#d9483b', out.x, y - 1.6, 3, 2);
  }

  // Jugando: una vara con hilo y una pluma que salta. to: dónde está la pluma, ya en pantalla.
  const feather = () => sprite('feather', 26, 26, 13, 13, g => {
    g.rotate(0.7); g.fillStyle = '#f2b84b'; g.strokeStyle = '#7a3f1d'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(0, -11); g.quadraticCurveTo(6.5, -4, 1, 7); g.lineTo(0, 11); g.lineTo(-1, 7); g.quadraticCurveTo(-6.5, -4, 0, -11); g.fill(); g.stroke(); g.fillStyle = '#d9483b'; g.beginPath(); g.moveTo(0, -11); g.quadraticCurveTo(4.6, -6.5, 4, -3); g.lineTo(-4, -3); g.quadraticCurveTo(-4.6, -6.5, 0, -11); g.fill(); g.beginPath(); g.moveTo(0, -10); g.lineTo(0, 11); g.stroke();
  });
  function kiteLine(q, to, toy, time) { // el papalote vuela sobre su sombra y baja un poco para que lo alcancen
    const left = to.x < q.x, hx = q.x + (left ? -11 : 11), hy = q.y - 44, x = to.x + Math.sin(time * 1.9) * 4, y = to.y - 66 - (toy.k < 1 ? Math.sin(toy.k * Math.PI) * 46 : Math.sin(time * 3.1) * 5), nose = { x: x + (left ? 19 : -19), y: y - 15 };
    blob(cx, '#0003', to.x, to.y, 12, 5); cx.strokeStyle = '#f7f3e6e0'; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(hx, hy); cx.quadraticCurveTo((hx + nose.x) / 2, Math.max(hy, nose.y) + 9, nose.x, nose.y); cx.stroke(); turned(kit('kiteFly'), x, y, left, Math.sin(time * 4.3) * 0.16);
  }
  function toyLine(q, to, toy, time) {
    const left = to.x < q.x, hx = q.x + (left ? -10 : 10), hy = q.y - 32, up = toy.k < 1 ? Math.sin(toy.k * Math.PI) * 24 : Math.abs(Math.sin(time * 5)) * 2.5, y = to.y - 5 - up, tip = { x: hx + (left ? -30 : 30), y: hy - 26 };
    blob(cx, '#0003', to.x, to.y, 7, 3); cx.lineCap = 'round'; cx.strokeStyle = '#6b4323'; cx.lineWidth = 2.6; cx.beginPath(); cx.moveTo(hx, hy); cx.lineTo(tip.x, tip.y); cx.stroke();
    cx.strokeStyle = '#f4f1e6dd'; cx.lineWidth = 0.9; cx.beginPath(); cx.moveTo(tip.x, tip.y); cx.quadraticCurveTo((tip.x + to.x) / 2, Math.max(tip.y, y) + 2, to.x, y - 8); cx.stroke(); turned(feather(), to.x, y, left, Math.sin(time * 7) * 0.3);
  }

  function swimming(c, q, g, look, frame, time) {
    if (c.swim.go) { const t = c.swim.go.t; turned(person(look, 's1'), q.x, q.y - Math.sin(t * Math.PI) * 24, c.swim.go.to.x - c.swim.go.from.x < c.swim.go.to.y - c.swim.go.from.y, 0); return; }
    const y = q.y + Math.sin(time * 2.4 + g.seed) * 1.6; cx.strokeStyle = '#d8ece6'; cx.lineWidth = 1.3; const back = c.moving ? (g.flip ? 6 : -6) : 0; blob(cx, '#2b4d4c55', q.x, q.y + 1, 19, 7);
    turned(bather(look, frame), q.x, y, g.flip, c.moving && g.view === 's' ? (g.flip ? -1 : 1) * 0.12 : 0);
    for (let i = 0; i < 2; i++) { const t = (time * (c.moving ? 0.9 : 0.45) + i / 2 + g.seed) % 1; cx.globalAlpha = (1 - t) * 0.75; cx.beginPath(); cx.ellipse(q.x + back * t * 2, q.y + 1, 14 + t * 17, 5 + t * 6.5, 0, i ? 0.2 : 0, i ? 6 : 7); cx.stroke(); } cx.globalAlpha = 1;
  }

  // Lo que flota en el aire los días de fiesta: pétalos, luciérnagas, hojas o faroles. Sale de una cuenta, sin guardar nada, y acompaña al paisaje al caminar.
  function festival(kind, s, time, ox, oy, dark) {
    const lit = kind === 'fireflies' || kind === 'lanterns'; if (lit && dark < 0.25) return; const many = kind === 'lanterns' ? 9 : kind === 'fireflies' ? 26 : 34, w = vw + 80, h = vh + 120, wrap = (v, m) => ((v % m) + m) % m;
    for (let i = 0; i < many; i++) {
      const a = hash(i, 1, 90), b = hash(i, 2, 91), c = hash(i, 3, 92), t = time + a * 40;
      if (kind === 'lanterns') { const x = wrap(a * w + ox * 0.6 + Math.sin(t * 0.4) * 14, w) - 40, y = h - wrap(b * h - oy * 0.6 + t * (7 + c * 7), h) - 30; cx.globalAlpha = Math.min(1, dark * 1.8); put(lantern(), x, y); continue; }
      if (lit) { const x = wrap(a * w + ox + Math.sin(t * 0.7 + i) * 26, w) - 40, y = wrap(b * h + oy + Math.cos(t * 0.9 + i * 2) * 16, h) - 60, k = Math.max(0, Math.sin(t * 1.7 + i)); cx.globalAlpha = k * Math.min(1, dark * 1.7); put(spark(), x, y); continue; }
      const x = wrap(a * w + ox + t * (12 + b * 14) + Math.sin(t * 1.3 + i) * 12, w) - 40, y = wrap(b * h + oy + t * (18 + c * 16), h) - 60, turn = t * (0.8 + c) + i; cx.globalAlpha = 0.85; blob(cx, kind === 'flowers' ? ['#f7bcd3', '#fbe0ea', '#d9c2f2'][i % 3] : ['#d98a33', '#b8512c', '#e3b04a'][i % 3], x, y, 5, 1.6 + Math.abs(Math.sin(turn)) * 2, turn * 0.6);
    }
    cx.globalAlpha = 1;
  }
  const spark = () => sprite('spark', 26, 26, 13, 13, g => { const f = g.createRadialGradient(0, 0, 0, 0, 0, 13); f.addColorStop(0, '#fbffd0'); f.addColorStop(0.18, '#e9ff8acc'); f.addColorStop(1, '#c8f04a00'); g.fillStyle = f; g.fillRect(-13, -13, 26, 26); });
  const lantern = () => sprite('lantern', 70, 70, 35, 35, g => { // farol de papel que sube al cielo
    const f = g.createRadialGradient(0, 0, 3, 0, 0, 34); f.addColorStop(0, '#ffc26ab0'); f.addColorStop(1, '#ff9a3c00'); g.fillStyle = f; g.fillRect(-35, -35, 70, 70); g.fillStyle = '#ffce7d'; g.strokeStyle = '#8f4a1c'; g.lineWidth = 1; g.beginPath(); g.moveTo(-8, -11); g.quadraticCurveTo(0, -15, 8, -11); g.lineTo(6, 9); g.lineTo(-6, 9); g.closePath(); g.fill(); g.stroke(); blob(g, '#fff3cf', 0, 4, 3.6, 4.4); g.beginPath(); g.moveTo(-3, -13); g.lineTo(-2.4, 9); g.moveTo(3, -13); g.lineTo(2.4, 9); g.globalAlpha = 0.4; g.stroke(); });

  // Lluvia y nieve: rayitas o copos que caen por la pantalla y acompañan al paisaje. Bajo techo casi no se ven.
  const GLOOM = { rain: [0.3, 0.22, 0.1], snow: [0.13, 0.09, 0.03] }, flake = () => sprite('flake', 10, 10, 5, 5, g => { const f = g.createRadialGradient(0, 0, 0, 0, 0, 4.4); f.addColorStop(0, '#fff'); f.addColorStop(0.45, '#ffffffe0'); f.addColorStop(1, '#ffffff00'); g.fillStyle = f; g.fillRect(-5, -5, 10, 10); });
  function falling({ kind, k }, time, ox, oy, indoors) {
    const w = vw + 60, h = vh + 60, wrap = (v, m) => ((v % m) + m) % m, much = Math.min(1.5, w * h / 300000) * k; cx.lineCap = 'butt';
    if (kind === 'snow') { cx.globalAlpha = indoors ? 0.25 : 0.95; const f = flake(); for (let i = 0; i < 95 * much; i++) { const a = hash(i, 1, 150), c = hash(i, 3, 152), z = 0.45 + c * 0.75, x = wrap(a * w + ox - time * 9 * z + Math.sin(time * (0.5 + a) + i) * 11, w) - 30, y = wrap(hash(i, 2, 151) * h + oy + time * (24 + c * 30), h) - 30; cx.drawImage(f.c, x - 5 * z, y - 5 * z, 10 * z, 10 * z); } cx.globalAlpha = 1; return; }
    cx.strokeStyle = '#d5e4f0'; cx.lineWidth = 1.1; cx.globalAlpha = indoors ? 0.14 : 0.46; cx.beginPath();
    for (let i = 0; i < 130 * much; i++) { const fast = 560 + hash(i, 3, 152) * 260, x = wrap(hash(i, 1, 150) * w + ox - time * fast * 0.17, w) - 30, y = wrap(hash(i, 2, 151) * h + oy + time * fast, h) - 30, l = 9 + fast / 60; cx.moveTo(x, y); cx.lineTo(x + l * 0.17, y - l); } cx.stroke();
    if (!indoors) for (let i = 0; i < 34 * much; i++) { const v = time * 1.7 + hash(i, 4, 153), n = Math.floor(v), t = v - n; cx.globalAlpha = (1 - t) * 0.5; cx.beginPath(); cx.ellipse(wrap(hash(i, n, 154) * w + ox, w) - 30, wrap(hash(i, n, 155) * h + oy, h) - 30, 1 + t * 6, 0.5 + t * 2.8, 0, 0, 7); cx.stroke(); } cx.globalAlpha = 1;
  }

  // Quién tapa a quién: comparar solo los centros falla junto a paredes y muebles largos.
  function depth(c, solids) {
    const z = c.x + c.y; let lo = -Infinity, hi = Infinity;
    for (const o of solids) {
      const dx = c.x - o.x, dy = c.y - o.y; if (Math.abs(dx) > o.hx + 1.5 || Math.abs(dy) > o.hy + 1.5) continue;
      const fx = dx > o.hx ? 1 : dx < -o.hx ? -1 : 0, fy = dy > o.hy ? 1 : dy < -o.hy ? -1 : 0; if (fx * fy < 0) continue;
      const side = fx + fy || (o.over ? -1 : 0); if (side > 0) lo = Math.max(lo, o.z); else if (side < 0) hi = Math.min(hi, o.z);
    }
    return lo < hi ? Math.min(hi - 1e-3, Math.max(lo + 1e-3, z)) : z;
  }
  const rhomb = (q, hx, hy) => { cx.beginPath(); for (const [a, b] of [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]]) cx.lineTo(q.x + (a - b) * HW, q.y + (a + b) * HH); cx.closePath(); };

  function draw(s, dt, time, chosen) {
    const p = s.player, k = cam.x === null ? 1 : 1 - Math.exp(-dt * 9);
    if (Z !== goal) { Z += (goal - Z) * (1 - Math.exp(-dt * 10)); if (Math.abs(goal - Z) < 0.004) { Z = goal; sharpen(); } }
    vw = W / Z; vh = H / Z; spare = 5; const scale = D * Z;
    clock = time; const eye = s.scene ? { x: s.scene.bed.x - 0.6, y: s.scene.bed.y - 0.6 } : p; cam.x = cam.x === null ? eye.x : cam.x + (eye.x - cam.x) * k; cam.y = cam.y === null ? eye.y : cam.y + (eye.y - cam.y) * k; // en la escena, la cámara va a la cama
    cam.up += ((chosen && W > H ? 40 : 0) - cam.up) * k; // con la tarjeta abierta, la vista sube para que se vea a quién atiendes
    const c0 = toScreen(cam.x, cam.y), ox = vw / 2 - c0.x, oy = vh * 0.5 + (22 - cam.up) / Z - c0.y; cam.ox = ox; cam.oy = oy;
    const at = o => { const q = toScreen(o.x, o.y); return { x: q.x + ox, y: q.y + oy }; };
    if (!scenery || drawn !== WORLD) prepare(s);
    survey(s); touchable = [];
    cx.setTransform(scale, 0, 0, scale, 0, 0);
    const sky = weatherNow(s); if (damp !== (sky.wet > 0.4)) { damp = !damp; for (const t of chunks.values()) t.dirty = true; }
    ground(ox, oy); ripples(ox, oy, time);
    const raft = raftAt(s), rq = raft && at(raft), afloat = raft && rq.x > -190 && rq.x < vw + 190 && rq.y > -90 && rq.y < vh + 190; if (afloat) wake(at, raft, time);
    const dq = DOCK && at(DOCK.center), port = DOCK && dq.x > -230 && dq.x < vw + 230 && dq.y > -130 && dq.y < vh + 160; if (port) put(kit('pier', 1, !DOCK.dx), dq.x, dq.y);

    const items = [], solids = [], pp = at(p), pz = p.x + p.y, room = roomsOf(s);
    const seen = q => q.x > -110 && q.x < vw + 110 && q.y > -30 && q.y < vh + 180;
    const add = (o, name, size) => { const q = at(o); if (seen(q)) items.push({ z: o.x + o.y, q, name, size }); };
    for (const b of buckets) {
      if (b.q.x + ox < -230 || b.q.x + ox > vw + 230 || b.q.y + oy < -90 || b.q.y + oy > vh + 240) continue;
      for (const o of b.tall) if (!cleared.has(o)) add(o, o.name, o.size);
      if (b.i >= 0 && b.j >= 0 && b.i < MAP / CELL && b.j < MAP / CELL) for (const r of resourcesNear(s, (b.i + 0.5) * CELL, (b.j + 0.5) * CELL, 0)) { const name = lookOf(s, r); if (name) add(r, name, bulkOf(r)); }
    }
    for (const b of LANDMARKS) add(b, b.type);

    // Construcciones. Adentro se quitan todos los techos de la casa y sus paredes de enfrente; lo demás que te tape se aclara.
    const inside = openRooms(s, p), veiled = new Set(), house = [], open = id => inside.has(id);
    for (const b of s.structures) {
      const q = at(b); if (!seen(q)) continue; const { ground: flat, edge, roof } = BUILDS[b.type];
      if (flat) { if (b.plan) { rhomb(q, 0.47, 0.47); cx.fillStyle = '#3f6bff99'; cx.fill(); cx.strokeStyle = '#b9ccff'; cx.lineWidth = 1; cx.stroke(); } continue; }
      const [hx, hy] = halfOf(b), it = { z: b.x + b.y + (roof ? 1.56 : 0), q, b };
      if (!b.plan && roof) { const ids = roomsUnder(room, b); if (ids.some(open)) continue; it.ids = ids; }
      else if (!b.plan && edge && b.type !== 'fence' && b.type !== 'gate') { const id = roomBehind(room, b); if (open(id)) it.state = 'low'; else it.ids = [id ?? roomBefore(room, b) ?? b]; }
      if (edge && !b.plan && (b.type === 'door' || b.type === 'gate')) it.door = true;
      items.push(it); if (!b.plan) solids.push({ x: b.x, y: b.y, hx: Math.max(0, hx - 0.05), hy: Math.max(0, hy - 0.05), z: it.z, over: roof });
      if (it.ids) house.push(it);
    }
    const frames = new Map(items.filter(i => i.door).map(i => [i.b, i]));
    for (const o of doorsOf(s)) { const it = frames.get(o.b); if (it) { const h = hang(s, o); items.push({ z: Math.max(o.b.x + o.b.y + h.from[0] + h.from[1] + (h.x + h.y) / 2, 0) + 0.002, q: it.q, leaf: o.b, hung: h, ids: it.ids, state: it.state }); } }
    for (const v of postsOf(s)) {
      const q = at(v); if (!seen(q)) continue; const wall = v.post === 'wallPost', it = { z: v.x + v.y + 0.51, q, v };
      if (wall) { const ids = v.edges.map(b => roomBehind(room, b)); if (ids.every(open)) it.state = 'low'; else { it.ids = v.edges.map(b => roomBehind(room, b) ?? roomBefore(room, b) ?? b); house.push(it); } }
      items.push(it); solids.push({ x: v.x, y: v.y, hx: 0, hy: 0, z: it.z });
    }
    for (const { z, q, b, ids } of house) { // ¿algo de una casa tapa a Otoosan?
      if (z <= pz) continue; const dx = Math.abs(q.x - pp.x), up = q.y - pp.y;
      if (b?.type === 'roof' ? dx < 66 && up > -46 && up < 140 : dx < 24 && up > 0 && up < WALL_TALL + 8) for (const id of ids) veiled.add(id ?? b);
    }
    if (port) for (const name of ['pierPost0', 'pierPost1', 'pierPost2']) { const [, , w, , ax, , k] = KIT[name], off = (w / 2 - ax) * k / HW + BERTH; items.push({ z: DOCK.center.x + DOCK.center.y + off + BERTH, q: dq, post: name }); } // los postes de enfrente tapan a quien está en el muelle
    if (afloat) { const long = Math.abs(raft.face.x) > Math.abs(raft.face.y), o = { x: raft.x, y: raft.y, hx: (long ? RAFT.long : RAFT.wide) / 2 - 0.15, hy: (long ? RAFT.wide : RAFT.long) / 2 - 0.15, z: raft.x + raft.y }; items.push({ z: o.z, q: { x: rq.x, y: rq.y + Math.sin(time * 1.5) * 1.3 }, raft }); solids.push(o); }
    for (const o of s.items) { const q = at(o); if (seen(q)) items.push({ z: o.x + o.y, q, log: true }); }
    for (const f of s.falls) items.push({ z: f.x + f.y, q: at(f), fall: f });
    for (const f of s.puffs) items.push({ z: f.x + f.y, q: at(f), puff: f });
    for (const a of s.animals) { const q = at(a); if (seen(q)) items.push({ z: depth(a, solids), q, a }); }
    const people = [p, ...s.twins, ...s.children.slice(0, s.settings.visibleChildren)];
    const pair = pairUp(s, time); // abrazo, beso o baile
    noteHops(people);
    for (const c of people) {
      const o = pair?.get(c), v = seatedAt(c); if (v) { const q = at(seatOf(v.b, v.i)); if (!seen(q)) continue; const warm = v.b.type === 'kotatsu', swing = v.b.type === 'hammock' ? Math.sin(time * 1.7) * 2.2 : 0; items.push({ z: v.b.x + v.b.y + (warm ? -0.4 : 0.02) + v.i * 0.01, q: { x: q.x + (warm ? 0 : v.b.flip ? -6 : 6) + swing, y: q.y - SEATS[v.b.type].tall - Math.abs(swing) * 0.4 }, c }); continue; } const q = at(o || c), b = bedOf(c); if (!b) { if (seen(q)) items.push({ z: c.swim ? c.x + c.y : depth(o || c, solids) + (o?.front ? 0.01 : 0), q, c, o }); continue; }
      const t = hopping(c); if (t < 1) { const h = hops.get(c.id), a = at(h), e = at(b), k = pillow(b, c); items.push({ z: b.x + b.y + 0.7, q: { x: a.x + (e.x + k.x * 0.6 - a.x) * t, y: a.y + (e.y - 14 - a.y) * t - Math.sin(t * Math.PI) * 34 }, c, fly: t, left: e.x < a.x }); }
    }
    const n = s.niji; if (n && n.where !== 'in') { const q = at(n); if (seen(q)) items.push({ z: n.where === 'out' ? depth(n, solids) : raft.x + raft.y + 1.4, q: n.where === 'hop' ? { x: q.x, y: q.y - Math.sin(n.t * Math.PI) * 20 } : n.where === 'deck' ? { x: q.x, y: q.y - 5 + Math.sin(time * 1.5) * 1.3 } : q, c: n }); }
    items.sort((a, b) => a.z - b.z); // lo que está más abajo tapa a lo que está detrás

    const lights = port ? [[dq.x + (DOCK.dx ? 28 : -28), dq.y - 40, 0.5]] : []; // el farol del muelle
    for (const { z, q, name, size, c, a, b, v, ids, state, log, fall, puff, leaf, hung, o, fly, left, post, raft: boat } of items) {
      if (post) { put(kit(post, 1, !DOCK.dx), q.x, q.y); continue; }
      if (boat) { const up = q.y - pp.y, look = heading(boat.face); if (z > pz && Math.abs(q.x - pp.x) < 80 && up > 0 && up < 95) cx.globalAlpha = 0.45; put(kit(look), q.x, q.y); if (n?.where === 'in' && shopOpen(s)) vendor(q, s, look, time); cx.globalAlpha = 1; lights.push([q.x, q.y - 34, 0.6]); continue; }
      if (leaf) { if (ids?.some(id => veiled.has(id ?? leaf)) && z > pz) cx.globalAlpha = 0.17; doorLeaf(q, leaf, hung, state); cx.globalAlpha = 1; continue; }
      if (b || v) {
        const faint = ids?.some(id => veiled.has(id ?? b)); if (faint && z > pz) cx.globalAlpha = b?.type === 'roof' ? 0.1 : 0.17; // el techo casi desaparece: varias capas juntas volverían a taparlo
        if (b?.type === 'startree' && z > pz && Math.abs(q.x - pp.x) < 60 && q.y > pp.y && q.y - pp.y < 145) cx.globalAlpha = 0.4;
        if (v) { const post = v.post; put(state === 'low' ? low(post) : kit(post), q.x, q.y); } else structure(b, q, s, state);
        cx.globalAlpha = 1; if (!b || b.plan) continue;
        if (b.type === 'fire') { lights.push([q.x, q.y - 10, 1]); for (let i = 0; i < 3; i++) { const t = (time * 0.22 + i / 3) % 1; cx.globalAlpha = Math.sin(t * Math.PI) * 0.16; blob(cx, '#e8e6df', q.x + Math.sin(time + i * 2) * 5 * t, q.y - 78 - t * 44, 5 + t * 10); } cx.globalAlpha = 1; }
        if (b.type === 'startree') { lights.push([q.x, q.y - 86, 0.75, 'star']); for (let i = 0; i < 9; i++) { const t = (time * 0.16 + hash(i, 3, 80)) % 1; cx.globalAlpha = Math.sin(t * Math.PI) * 0.9; twinkle(q.x + (hash(i, 1, 81) - 0.5) * 120, q.y - 120 + hash(i, 2, 82) * 50 + t * 62, 2 + hash(i, 4, 83) * 2.2); } cx.globalAlpha = 1; }
        if (b.type === 'kotatsu') lights.push([q.x, q.y - 14, 0.5]);
        if (b.type === 'torch') lights.push([q.x + 21, q.y - 55, 0.62]); if (b.type === 'lamp') lights.push([q.x + (b.flip ? -21 : 21), q.y - 40, 0.62]);
        continue;
      }
      if (log) { put(kit('log'), q.x, q.y + 10); continue; }
      if (fall) { const k = Math.min(1, fall.t / 0.7); cx.save(); cx.translate(q.x, q.y); cx.rotate(k * k * 1.5); cx.globalAlpha = fall.t > 0.7 ? Math.max(0, 1 - (fall.t - 0.7) / 0.2) : 1; put(piece(fall.look, bulkOf({ type: 'tree', ...fall })), 0, 0); cx.restore(); continue; }
      if (puff) { cx.globalAlpha = 0.8 * (1 - puff.t / 0.6); for (let i = 0; i < 5; i++) puff.wet ? blob(cx, '#e4f5f1', q.x + Math.cos(i * 1.26 + 0.4) * puff.t * 46, q.y - 12 - Math.sin(puff.t * 5.2) * (16 + i * 3), 3.4 - puff.t * 3) : blob(cx, '#f3efe4', q.x + Math.cos(i * 1.26) * puff.t * 34, q.y - 14 + Math.sin(i * 1.26) * puff.t * 20, 9 - puff.t * 6); cx.globalAlpha = 1; continue; }
      if (a) { creature(a, q, time); if (a.kind === 'starhen') { lights.push([q.x, q.y - 14, 0.16, 'star']); for (let i = 0; i < 3; i++) { const t = (time * 0.45 + i / 3) % 1; cx.globalAlpha = Math.sin(t * Math.PI) * 0.9; twinkle(q.x + Math.sin(i * 2.3 + Math.floor(time * 0.45 + i / 3) * 1.7) * 17, q.y - 8 - t * 26, 2.4); } cx.globalAlpha = 1; } continue; }
      if (name) {
        const sp = piece(name, size ? Math.round(size * 10) / 10 : 1), up = q.y - pp.y;
        const hides = z > pz && sp.h > 80 && name !== 'waterfall' && Math.abs(q.x - pp.x) < sp.w * 0.42 && up > 0 && up < sp.h * 0.92;
        if (hides) cx.globalAlpha = 0.4;
        put(sp, q.x, q.y); cx.globalAlpha = 1; continue;
      }
      const child = isChild(c), grow = c.grown ? GROWN : 1, high = child ? 60 * grow : 88; if (fly !== undefined) { turned(person(child ? c.hair : c.id, child ? 'j1' : 's1', grow), q.x, q.y, left, fly * 0.7); continue; } // brinca a la cama
      const [g, pose] = poseOf(o ? { id: c.id, x: o.x, y: o.y, face: o.face, moving: o.moving, carry: o.arms } : c, child, time), [look, frame] = dressed(c, child, o?.frame || pose);
      if (c !== p) touchable.push({ c, x: q.x, y: q.y, w: child ? 20 : 26, h: high });
      if (c.swim) { swimming(c, q, g, look, frame, time); continue; } const sp = person(look, frame, grow); if (c.leap > 0) q.y -= Math.sin(c.leap / 0.45 * Math.PI) * 15; // salto al atrapar la pluma
      const breath = g.long ? 1 + g.long * (c.id === 'niji' ? 0.07 : -0.05) + Math.sin(time * 9) * 0.006 * g.long : c.moving || c.swing ? 1 : 1 + Math.sin(time * 2.2 + g.seed) * 0.008; // respira cuando está quieta
      if (c.id === chosen) { cx.strokeStyle = '#d9c8ff'; cx.lineWidth = 2.5; cx.beginPath(); cx.ellipse(q.x, q.y, child ? 17 : 24, child ? 8 : 11, 0, 0, 7); cx.stroke(); }
      const [hx, hy] = HAND[child ? 'child' : c === p ? 'otoosan' : 'twin'], hand = c.carry && { x: q.x + (frame[0] === 'c' ? (g.flip ? -hx : hx) * grow : 0), y: q.y - hy * grow + 2 };
      if (hand && c.helper) { const h = at(c.helper); hand.x = (q.x + h.x) / 2; hand.y = (q.y + h.y) / 2 - 30; } // cargan entre dos
      if (hand && g.view === 'b') carried(c.carry, hand.x, hand.y);
      const flip = o?.frame ? (c === p || !o.pat) && o.face.x - o.face.y < 0 : g.flip;
      if (o) turned(sp, q.x, q.y - o.up, flip, flip ? -o.lean : o.lean, breath); else if (flip || breath !== 1) turned(sp, q.x, q.y, flip, 0, breath); else put(sp, q.x, q.y);
      if (o?.pat && c === p) { const k = Math.sin(time * 6.5), x = q.x + (flip ? -1 : 1) * (27 + k * 2), y = q.y - (frame[0] === 'u' ? 58 : 76); cx.strokeStyle = '#fffbe9cc'; cx.lineWidth = 1.4; for (const n of [-1, 1]) { cx.beginPath(); cx.arc(x, y + 9, 13 + n, n < 0 ? 3.5 : 5.4, n < 0 ? 4 : 5.9); cx.stroke(); } } // rayitas de la caricia
      if (o?.brush) turned(brushArt(), q.x + (flip ? -1 : 1) * o.brush[1], q.y - o.brush[2], flip, o.brush[0][0] === 'y' ? 0.1 : -0.1); if (c.moon) lights.push([q.x, q.y - 47, 0.1, 'star']);
      if (hand && g.view !== 'b') carried(c.carry, hand.x, hand.y);
      const job = c.act?.there && c.act.kind, tool = !c.carry && !/^[hged]/.test(frame) && TOOL[job], side = g.flip ? -1 : 1;
      if (tool === 'axe' || tool === 'pick') { const n = (time * 1.5) % 1; turned(kit(tool, 1), q.x + side * 33, q.y - 31, g.flip, n < 0.6 ? -1 * Math.sin(n / 0.6 * 1.57) : n < 0.72 ? -1 + (n - 0.6) / 0.12 * 1.7 : 0.7 * (1 - (n - 0.72) / 0.28)); }
      else if (tool) turned(kit(tool, 0.8), q.x + side * (child ? 13 : 19), q.y - (child ? 16 * grow : 30), g.flip, tool === 'hammer' ? -0.5 + Math.abs(Math.sin(time * 7)) * 0.9 : Math.sin(time * 5) * 0.12);
      if (c === p && s.play) (s.play.kite ? kiteLine : toyLine)(q, at(s.play.toy), s.play.toy, time);
      if (c.fishing) { if (ROD_TIP[frame]) fishing(q, at(c.fishing), time, biting(c), ROD_TIP[frame]); } else if (job === 'fish') { const w = nearestRiver(c.x, c.y), l = Math.max(0.1, w.d), far = Math.min(l, w.edge + 0.8); fishing(q, at({ x: c.x + (w.x - c.x) / l * far, y: c.y + (w.y - c.y) / l * far }), time, c.act.time < 0.8); }
    }
    // Luz del momento: un solo tinte sobre toda la escena, y encima el resplandor de fogatas, antorchas y faroles.
    const eve = s.minute < 300 ? s.day - 1 : s.day, feast = festivalOn(eve)?.id, moon = eve > 0 && fullMoon(eve) && (s.minute > 1110 || s.minute < 360) ? 0.3 : 0; // de madrugada sigue siendo la noche del día anterior
    const gloom = GLOOM[sky.kind], light = lightAt(s.minute).map((v, i) => Math.round((v + (255 - v) * moon) * (gloom ? 1 - gloom[i] * sky.k : 1))), dark = 1 - light[1] / 255;
    const flies = owns(s, 'firelamp') && !p.bed; if (flies) lights.push([pp.x, pp.y - 30, 0.8]); // el farolito que lleva consigo
    if (dark > 0.02) {
      cx.globalCompositeOperation = 'multiply'; cx.fillStyle = `rgb(${light})`; cx.fillRect(0, 0, vw, vh);
      cx.globalCompositeOperation = 'lighter'; const glare = Math.min(0.75, dark * 1.1);
      for (const [x, y, k, kind] of lights.sort((a, b) => Math.hypot(a[0] - pp.x, a[1] - pp.y) - Math.hypot(b[0] - pp.x, b[1] - pp.y)).slice(0, 9)) { const l = glow(kind); cx.globalAlpha = glare * (0.9 + Math.sin(time * 7 + x) * 0.05 + Math.sin(time * 17 + y) * 0.04); cx.drawImage(l.c, x - l.ax * k, y - l.ay * k, l.w * k, l.h * k); }
      cx.globalAlpha = 1; cx.globalCompositeOperation = 'source-over';
    }
    if (flies && dark > 0.12) for (let i = 0; i < 7; i++) { const a = time * (0.5 + i % 3 * 0.13) * (i % 2 ? -1 : 1) + i * 0.9, x = pp.x + Math.cos(a) * (24 + i * 4), y = pp.y - 44 + Math.sin(a * 1.3) * 24, k = 0.55 + Math.sin(time * 3 + i * 2) * 0.45; cx.globalAlpha = k * 0.35; blob(cx, '#d9ff6b', x, y, 4.6, 4.6); cx.globalAlpha = k; blob(cx, '#f6ffc4', x, y, 1.5, 1.5); } cx.globalAlpha = 1;
    if (feast) festival(feast, s, time, ox, oy, dark); if (sky.k > 0.02) falling(sky, time, ox, oy, inside.size > 0);
    // Letreros y globitos: encima de todo y siempre del mismo tamaño.
    cx.setTransform(D, 0, 0, D, 0, 0);
    const tag = (sg, x, y) => cx.drawImage(sg.c, x * Z - sg.ax, y * Z - sg.ay, sg.w, sg.h), far = c => Math.hypot(c.x - p.x, c.y - p.y), bob = q => Math.sin(time * 3 + q.x / 50) * 1.5;
    for (const { b, q } of items.filter(i => i.b?.plan && far(i.b) < 6).sort((a, b) => far(a.b) - far(b.b)).slice(0, 2)) { // lo que falta para terminar los planos más cercanos
      const need = needsLeft(b.plan); need.forEach(([k, n], i) => tag(label(`${n} ${ITEM_NAMES[k]}`, 10, true), q.x, q.y - (12 + (need.length - 1 - i) * 13) / Z));
      if (!need.length) tag(label('¡A martillar!', 10, true), q.x, q.y - 12 / Z);
    }
    const doze = (x, y, t) => { cx.globalAlpha = Math.sin(t * Math.PI); tag(label('z', 12, true), x + t * 8, y - t * 18); cx.globalAlpha = 1; };
    if (afloat && n?.where === 'in') { if (shopOpen(s)) tag(label('Tienda de Niji', 12, true), rq.x, rq.y - 104); else if (s.minute > 1200 || s.minute < TRADER.out[0][0]) doze(rq.x + 14, rq.y - 60, (time * 0.4) % 1); }
    for (const { a, b, q } of items) {
      if (a?.ready) tag(bubble(BEASTS[a.kind].gives), q.x, q.y - KIT[a.kind + '1'][3] * 0.36 - 6 + bob(q)); else if (a?.charge) tag(label('!', 18, true), q.x, q.y - 50);
      if (b?.type === 'garden' && !b.plan && far(b) < 6 && plotNeeds(b)) tag(bubble({ sow: 'seeds', wet: 'drop', harvest: b.crop?.k || 'veg' }[plotNeeds(b)]), q.x, q.y - 26 + bob(q));
    }
    if (s.duo?.kind === 'kiss' && s.duo.step === 'on') { const t = s.duo.t - KISS.meet, k = Math.min(1, t * 3) * Math.min(1, (KISS.part + 0.7 - KISS.meet - t) * 2.5) * (1 + Math.sin(time * 6) * 0.06), h = sign('kiss', 46, 46, 23, 23, g => picture(g, 'heart', 0, 0, 42)), q = at({ x: (p.x + s.duo.who.x) / 2, y: (p.y + s.duo.who.y) / 2 }); if (k > 0) cx.drawImage(h.c, q.x * Z - 23 * k, (q.y - 104) * Z - 23 * k - t * 5, 46 * k, 46 * k); } // un corazón grande sobre los dos
    if (p.fishing && biting(p)) tag(label('¡Pica! Toca ya', 14, true), pp.x, pp.y - 100);
    for (const c of people) if (inBed(c) && bedOf(c) !== s.scene?.bed && hopping(c) === 1) { const b = bedOf(c), q = at(b); if (seen(q)) { const h = pillow(b, c); doze(q.x + h.x + 6, q.y + h.y - 18, (time * 0.4 + h.x / 57 + 1) % 1); } }
    // Nombres: siempre los adultos; de las hijas, solo la más cercana, para no llenar la pantalla de texto.
    const near = people.filter(c => isChild(c) && far(c) < 3).sort((a, b) => far(a) - far(b))[0];
    const posed = c => (c.act?.there && c.act.kind) || (c === p && (c.idle > 14 || c.seat) ? 'rest' : ''), top = c => (c.swim && !c.swim.go ? 54 : posed(c) === 'sleep' || (posed(c) === 'rest' && !isChild(c) && c !== p) ? 50 : (isChild(c) ? 62 : 92) * (c.grown ? GROWN : 1) - (['rest', 'bench', 'observe', 'stretch'].includes(posed(c)) ? (isChild(c) ? 3 : posed(c) === 'observe' ? 9 : 14) : 0)), named = c => !isChild(c) || c === near;
    for (const { q, c } of items) if (c) {
      if ((c.act?.kind === 'rest' || c.act?.kind === 'sleep') && c.act.there) for (let i = 0; i < 2; i++) doze(q.x + 20, q.y - top(c) + 20, (time * 0.45 + (gait.get(c.id)?.seed || 0) + i / 2) % 1);
      if (s.order?.left.includes(c.id) && !(c.act?.kind === 'sleep' && c.act.there)) tag(bubble(WISH[s.order.kind]), q.x, q.y - top(c) - (named(c) ? 12 : -4) / Z + bob(q)); // el globito, arriba del nombre
    }
    for (const { q, c } of items) if (c && named(c)) { // los nombres, encima de los globitos de las demás
      if (!(s.duo?.step === 'on' && (c === p || c === s.duo.who))) tag(label(c.name, isChild(c) ? 10 : 11, true), q.x, q.y - top(c)); // juntos, los dos nombres se enciman
      if (c !== p && !isChild(c) && s.duo?.who !== c && !(c.act?.follow === 'player' && c.act.there)) tag(label(activity(c), 9, false), q.x, q.y + 16 / Z);
    }
    for (const f of s.fx) { // corazones, notas y maullidos que suben y se desvanecen
      const c = f.who, bed = bedOf(c); if (!people.includes(c)) continue; const q = at(bed || c), h = bed && pillow(bed, c); if (!seen(q)) continue;
      if (f.kind === 'say') { const sg = phrase(f.text), half = sg.w / 2 / Z + 6, x = Math.max(half, Math.min(vw - half, q.x + (h ? h.x : 0))), y = Math.max((sg.h + 58) / Z, q.y + (h ? h.y - 20 : -top(c)) - 10 / Z); cx.globalAlpha = Math.min(1, f.t * 6, (f.life - f.t) * 3); tag(sg, x, y); cx.globalAlpha = 1; continue; } // se queda quieta y completa en pantalla
      const word = f.kind === 'word', x = q.x + (h ? h.x : 0) + f.dx * (word ? 26 : 16) + Math.sin(f.t * 4 + f.dx * 5) * 2.5, y = q.y + (h ? h.y - 14 : 12 - top(c)) - f.t * (word ? 17 : 24);
      cx.globalAlpha = Math.max(0, Math.min(1, f.t * 7, (FLOAT - f.t) * 2)); tag(word ? cry(f.text) : f.kind === 'note' ? cry('♪') : love(), x, y); cx.globalAlpha = 1;
    }
  }

  // Mapa general para la ventana del reloj.
  function drawMap(target, s) {
    if (!scenery || drawn !== WORLD) prepare(s);
    const w = 720, g = target.getContext('2d'), k = w / (MAP * HW * 2), at = o => { const q = toScreen(o.x, o.y); return { x: q.x * k + w / 2, y: q.y * k }; };
    target.width = w; target.height = w / 2;
    iso(g, k, w / 2, 0); g.fillStyle = land.map[0]; g.fillRect(0, 0, MAP, MAP); g.save(); g.beginPath(); g.rect(0, 0, MAP, MAP); g.clip();
    g.fillStyle = land.map[1]; for (const r of s.resources) if (r.type === 'tree' && r.amount > 0) { g.beginPath(); g.arc(r.x, r.y, 0.95, 0, 7); g.fill(); }
    g.strokeStyle = '#c0a76f'; g.lineWidth = 1.7; g.lineCap = g.lineJoin = 'round'; for (const [a, b] of TRAIL_MAP.runs) { g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); }
    g.fillStyle = '#5f9a96'; g.fill(riverPath(0.3)); g.restore();
    g.setTransform(1, 0, 0, 1, 0, 0); g.textAlign = 'center'; g.lineJoin = 'round';
    const taken = [], font = '600 20px system-ui,sans-serif';
    const mark = (o, text, color, r) => {
      const q = at(o); blob(g, '#17231e', q.x, q.y, r + 3); blob(g, color, q.x, q.y, r); taken.push([q.x - r, q.y - r, r * 2, r * 2]); return { q, r, text };
    };
    const name = ({ q, r, text }) => { // busca un lado libre para que los nombres no se encimen
      g.font = font; const tw = g.measureText(text).width, gap = r + 6;
      const spots = [[-tw / 2, -gap - 20], [-tw / 2, gap], [gap + 2, -10], [-tw - gap - 2, -10], [gap, -gap - 26], [-tw - gap, gap + 4], [gap, gap + 6], [-tw - gap, -gap - 26], [-tw / 2, -gap - 46], [-tw / 2, gap + 24]].map(([x, y]) => [q.x + x, q.y + y, tw, 20]);
      const b = spots.find(b => b[0] > 4 && b[0] + tw < w - 4 && b[1] > 2 && taken.every(o => b[0] > o[0] + o[2] || b[0] + b[2] < o[0] || b[1] > o[1] + o[3] || b[1] + b[3] < o[1])) || spots[0];
      taken.push(b); g.textAlign = 'left'; g.textBaseline = 'top'; g.lineWidth = 5; g.strokeStyle = '#17231e'; g.strokeText(text, b[0], b[1]); g.fillStyle = '#fff'; g.fillText(text, b[0], b[1]);
    };
    for (const a of s.animals) if (BEASTS[a.kind].farm) { const q = at(a); blob(g, a.tame ? '#5d4c86' : '#17231ecc', q.x, q.y, 15); picture(g, a.kind + '1', q.x, q.y, 24); } // dónde andan los que puedes hacer tuyos
    const marks = LANDMARKS.map(l => mark(l, l.name, '#e6d9a8', 5));
    marks.push(...LAKES.map(l => mark(l, l.name, '#8fc4bf', 5)), mark(campOf(s), s.structures.some(b => !b.plan) ? 'Campamento' : 'El claro', '#e0905c', 7), ...s.twins.map(c => mark(c, c.name, MARK[c.id], 8)), ...(raftAt(s) ? [mark(raftAt(s), 'Niji', '#e8c04f', 8)] : DOCK ? [mark(DOCK.shore, 'Puerto', '#c9a06a', 5)] : []), mark(s.player, 'Tú', '#6f8fd0', 9));
    marks.reverse().forEach(name);
  }

  // Dibujos para los botones y menús.
  function icon(name, size = 64) {
    const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }); c.width = c.height = size; // se lee enseguida: que no pase por la tarjeta gráfica
    if (['wall', 'window', 'door'].includes(name)) { // un tramo de tres piezas, para que se reconozca
      const k = size / 100, on = (n, i) => stampAt(g, kit(n), { x: i * 30, y: -i * 15 }); g.scale(k, k); g.translate(50, 86); g.imageSmoothingQuality = 'high'; on('wall0', 1); on(name === 'wall' ? 'wall1' : name, 0); on('wall0', -1); if (name === 'door') { on('wallPost', 0.5); on('wallPost', -0.5); }
    } else if (KIT[name] && name.startsWith('way_')) { const [x, y, w, h] = KIT[name], k = size / (HW * 3.1); g.setTransform(k * HW, k * HH, -k * HW, k * HH, size * 0.66, size * 0.13); g.imageSmoothingQuality = 'high'; g.drawImage(kitArt, x, y, w, h, 0, 0, 1, 2); } else picture(g, name === 'garden' ? 'garden2' : name, size / 2, size / 2, size);
    return c.toDataURL();
  }

  const pick = (x, y) => { const a = (x / Z - cam.ox) / HW, b = (y / Z - cam.oy) / HH; return { x: (a + b) / 2, y: (b - a) / 2 }; }; // punto de la pantalla -> mundo
  const screen = (x, y) => { const q = toScreen(x, y); return { x: (q.x + cam.ox) * Z, y: (q.y + cam.oy) * Z }; };
  // A quién se tocó: la más cercana al dedo, con un poco de margen.
  const personAt = (sx, sy) => { const x = sx / Z, y = sy / Z, m = 6 / Z; return touchable.filter(t => t.c.id !== 'otoosan' && Math.abs(x - t.x) < t.w + m && y > t.y - t.h - m && y < t.y + 12).sort((a, b) => Math.abs(x - a.x) - Math.abs(x - b.x) || b.y - a.y)[0]?.c.id || null; };
  // Lo que usa la vista de construir.
  const plan = createPlan({
    cx, piece, kit, lookOf, bulkOf, fresh, size: () => ({ W, H, D, Z }), person: look => person(look, 'f0'),
    page: (s, x, y, n, q, list) => { if (!scenery || drawn !== WORLD) prepare(s); survey(s); return paintPage(x, y, n, q, list); },
    floors: s => { const d = digest(s); return (d.floors ||= s.structures.filter(b => BUILDS[b.type].ground && !b.plan).sort((a, b) => a.x + a.y - b.x - b.y)); },
    art: b => { const name = lookFor(b), [, [, , w, h, ax, ay, k]] = source(name); return [[KIT[name] || gear[name] ? kit(name) : piece(name)], { x: -ax * k, y: -ay * k, w: w * k, h: h * k }]; },
    tag: (text, x, y) => { const g = label(text, 15, true); cx.drawImage(g.c, x - g.ax, y - g.ay, g.w, g.h); },
  });
  const copy = () => { const c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height; c.getContext('2d', { alpha: false }).drawImage(canvas, 0, 0); return c; }; // lo que se ve ahora mismo

  return { dress, get season() { return season; }, pick, screen, personAt, resize, zoom, draw, drawMap, icon, plan, copy, focus: () => ({ x: cam.x, y: cam.y }), steps: id => Math.floor((gait.get(id)?.step || 0) / 2), recenter: () => { cam.x = null; gait.clear(); hops.clear(); known = null; counted = new Set(); cleared = new Set(); } };
}
