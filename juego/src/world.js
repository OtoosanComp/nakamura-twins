// Geometría del mundo: río, senderos, recursos, obstáculos, movimiento y rutas. Sin nada de pantalla.
import { MAP, HOME, CLEARING, HW, HH, SOLID, SPAN, BUILDS, BODY, FORD_HALF, AMOUNT } from './config.js';

// Azar repetible: el mismo bosque en todas las partidas, así el guardado solo anota lo que cambió.
export function hash(x, y, k = 0) {
  let n = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(k + 11, 1274126177);
  n = Math.imul(n ^ (n >>> 13), 1103515245); n = Math.imul(n ^ (n >>> 15), 2654435761); return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
export function noise(x, y, k) {
  const i = Math.floor(x), j = Math.floor(y), s = v => v * v * (3 - 2 * v), u = s(x - i), v = s(y - j);
  const top = hash(i, j, k) * (1 - u) + hash(i + 1, j, k) * u, low = hash(i, j + 1, k) * (1 - u) + hash(i + 1, j + 1, k) * u;
  return top * (1 - v) + low * v;
}

// Curva suave por una lista de puntos [x, y, ancho].
function curve(points, steps) {
  const out = [], at = i => points[Math.max(0, Math.min(points.length - 1, i))];
  for (let i = 0; i < points.length - 1; i++) for (let n = 0; n < steps; n++) {
    const t = n / steps, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const f = k => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t);
    out.push({ x: f(0), y: f(1), w: b[2] + (c[2] - b[2]) * t });
  }
  const e = at(points.length - 1); out.push({ x: e[0], y: e[1], w: e[2] });
  return out;
}

export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Punto más cercano de una línea quebrada; w es el ancho ahí.
function nearestOn(line, x, y) {
  let best = { x: 0, y: 0, d: Infinity, w: 0, i: 0 };
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], vx = b.x - a.x, vy = b.y - a.y;
    const k = Math.max(0, Math.min(1, ((x - a.x) * vx + (y - a.y) * vy) / (vx * vx + vy * vy || 1)));
    const px = a.x + vx * k, py = a.y + vy * k, d = Math.hypot(x - px, y - py);
    if (d < best.d) best = { x: px, y: py, d, w: a.w + (b.w - a.w) * k, i };
  }
  return best;
}

// ---------- Río, vados, senderos y lugares ----------
export const LANDMARKS = [
  { type: 'waterfall', name: 'La cascada', x: 18.5, y: 24, visit: { x: 22, y: 20.8 } },
  { type: 'giant', name: 'El Gran Roble', x: 81, y: 20, visit: { x: 79, y: 22 } },
];
export const RIVER = curve([[19.4, 24, 1.5], [24, 24.6, 1.2], [29, 31, 1], [33, 42, 1.1], [37, 54, 1], [48, 61, 1.5], [60, 60.5, 1], [70, 64, 1.1], [80, 77, 3.4], [88, 84, 1.4], [108, 98, 1.6]], 12);
export const nearestRiver = (x, y) => { const n = nearestOn(RIVER, x, y); n.edge = n.d - n.w; return n; }; // edge: distancia a la orilla

export const FORDS = [[34.5, 47], [54, 61], [73, 67]].map(([x, y]) => {
  const n = nearestRiver(x, y), a = RIVER[n.i - 1], b = RIVER[n.i], l = Math.hypot(b.x - a.x, b.y - a.y), r = (n.w + 1) / l, dx = (b.y - a.y) * r, dy = (a.x - b.x) * r;
  return { x: n.x, y: n.y, line: [{ x: n.x + dx, y: n.y + dy }, { x: n.x - dx, y: n.y - dy }] }; // line[0] es la orilla del campamento
});
// Senderos rectos de dos losetas de ancho, sobre la cuadrícula. Llegan a los vados y a todos los lugares, y dejan libre el claro para construir.
export const TRAILS = [
  [[42, 47], [37, 47]], [[32, 47], [22, 47], [22, 60], [14, 60]],
  [[54, 54], [54, 58.5]], [[54, 63.5], [54, 74], [44, 74], [44, 86]],
  [[46, 41], [46, 31], [34, 31], [34, 21], [24, 21]],
  [[56, 45], [68, 45], [68, 33], [79, 33], [79, 24]],
  [[68, 45], [68, 54], [76, 54], [76, 64.5]], [[76, 54], [84, 54], [84, 70]],
  [[70, 70], [70, 74], [54, 74]], [[70, 74], [70, 86]],
].map(l => l.map(([x, y]) => ({ x, y, w: 0 })));
// Piezas de los senderos: cada esquina o cruce según sus ramas (arriba, derecha, abajo, izquierda) y los tramos rectos entre ellas.
export const TRAIL_MAP = (() => {
  const arms = new Map(), at = p => { const k = p.x + ',' + p.y; if (!arms.has(k)) arms.set(k, { ...p, on: [false, false, false, false] }); return arms.get(k); };
  for (const l of TRAILS) for (let i = 1; i < l.length; i++) { const a = l[i - 1], b = l[i], side = a.x === b.x ? (b.y > a.y ? 2 : 0) : b.x > a.x ? 1 : 3; at(a).on[side] = at(b).on[(side + 2) % 4] = true; }
  const knots = [...arms.values()], runs = [];
  for (const l of TRAILS) for (let i = 1; i < l.length; i++) { // un cruce a media recta la parte en dos
    const a = l[i - 1], b = l[i], along = k => (a.x === b.x ? k.x === a.x && (k.y - a.y) * (k.y - b.y) < 0 : k.y === a.y && (k.x - a.x) * (k.x - b.x) < 0), mid = knots.filter(along);
    for (const k of mid) { if (a.x === b.x) k.on[0] = k.on[2] = true; else k.on[1] = k.on[3] = true; }
    const stops = [at(a), ...mid, at(b)].sort((p, q) => p.x - q.x || p.y - q.y); for (let n = 1; n < stops.length; n++) runs.push([stops[n - 1], stops[n]]);
  }
  return { knots, runs };
})();
export const SIGHTS = [...LANDMARKS.map(l => ({ name: l.name, ...l.visit })), { name: 'El lago', x: 84, y: 71.5 }, { name: 'El vado', ...FORDS[1].line[0] }];

// Por dónde iban los senderos hasta la 0.8: ahí sigue sin haber árboles, para que en las partidas guardadas no aparezca ninguno donde ya construiste.
const OLD_TRAILS = [
  [[48, 48], [51, 54], [53.67, 58.75], [54.33, 63.21], [56, 70], [49, 80], [38, 86]], [[48, 48], [42, 48], [36.29, 46.6], [32.27, 47.5], [24, 54], [15, 66]],
  [[48, 48], [43, 40], [35, 28], [27, 21], [22, 20.5]], [[48, 48], [57, 45], [68, 37], [76, 27], [79, 22.5]], [[57, 45], [67, 52], [70.67, 68.78], [75.03, 65.45], [68, 80]],
].map(t => curve(t.map(p => [...p, 0]), 8));

// Losetas cercanas al agua y a los senderos: evita medir contra todo el río en cada paso.
const inMap = (x, y) => x >= 0 && y >= 0 && x < MAP && y < MAP;
function tilesAlong(lines, reach) {
  const grid = new Uint8Array(MAP * MAP);
  for (const l of lines) for (const p of l) {
    const r = p.w + reach;
    for (let y = Math.max(0, Math.floor(p.y - r)); y <= Math.min(MAP - 1, p.y + r); y++) for (let x = Math.max(0, Math.floor(p.x - r)); x <= Math.min(MAP - 1, p.x + r); x++) grid[y * MAP + x] = 1;
  }
  return grid;
}
const nearWater = tilesAlong([RIVER], 2.6), nearOld = tilesAlong(OLD_TRAILS, 2.6), FAR = { edge: 9 };
export const waterAt = (x, y) => (inMap(x, y) && !nearWater[Math.floor(y) * MAP + Math.floor(x)] ? FAR : nearestRiver(x, y));
const oldTrail = (x, y) => (inMap(x, y) && nearOld[Math.floor(y) * MAP + Math.floor(x)] ? Math.min(...OLD_TRAILS.map(t => nearestOn(t, x, y).d)) : 9);
export const trailDistance = (x, y) => Math.min(...TRAILS.map(t => nearestOn(t, x, y).d)); // al centro del sendero, que mide 1 a cada lado
const trailGrid = new Uint8Array(MAP * MAP); // losetas que son sendero
for (const [a, b] of TRAIL_MAP.runs) for (let y = Math.floor(a.y - 1); y < b.y + 1; y++) for (let x = Math.floor(a.x - 1); x < b.x + 1; x++) if (trailDistance(x + 0.5, y + 0.5) < 0.9) trailGrid[y * MAP + x] = 1;
export const onTrail = (x, y) => inMap(x, y) && trailGrid[Math.floor(y) * MAP + Math.floor(x)] === 1;
export const fordAt = (x, y) => FORDS.find(f => nearestOn(f.line, x, y).d < FORD_HALF);

// ---------- Recursos ----------
const N = MAP * 2; // cuadrícula de rutas, de media loseta
let forestCache = null; // el bosque se calcula una vez; cada partida recibe su copia
export const seedResources = () => (forestCache ||= growForest()).map(r => ({ ...r }));
function growForest() {
  const out = [], cell = 1.5;
  for (let j = 1; j < MAP / cell - 1; j++) for (let i = 1; i < MAP / cell - 1; i++) {
    const x = (i + 0.5 + (hash(i, j, 1) - 0.5) * 0.6) * cell, y = (j + 0.5 + (hash(i, j, 2) - 0.5) * 0.6) * cell;
    const home = Math.hypot(x - HOME.x, y - HOME.y);
    if (home < 3.5 || waterAt(x, y).edge < 1 || LANDMARKS.some(l => Math.hypot(l.x - x, l.y - y) < SOLID[l.type] + 1.6)) continue;
    if (oldTrail(x, y) < 1.15 || SIGHTS.some(v => Math.hypot(v.x - x, v.y - y) < 1.5)) continue;
    const forest = noise(x / 11, y / 11, 3), rocky = noise(x / 9, y / 9, 4), open = home < CLEARING;
    const p = { // probabilidad de cada cosa en esta celda
      tree: open ? 0.06 : forest > 0.42 ? Math.min(0.62, 0.16 + (forest - 0.42) * 1.5) : 0.04,
      stone: rocky > 0.62 ? 0.14 : open ? 0.06 : 0.03, boulder: rocky > 0.7 && !open ? 0.07 : 0, log: forest > 0.4 ? 0.035 : 0.01,
      berry: open ? 0.09 : 0.045, grass: open ? 0.13 : forest < 0.42 ? 0.13 : 0.03,
    };
    if (FORDS.some(f => { const a = toScreen(x - f.x, y - f.y); return Math.abs(a.x) < 95 && a.y > 0 && a.y < 190; })) p.tree = 0; // que ningún árbol tape el vado
    let u = hash(i, j, 5), type = null;
    for (const k in p) if ((u -= p[k]) < 0) { type = k; break; }
    if (!type) continue;
    const v = hash(i, j, 6), pick = (...names) => names[Math.floor(v * names.length)];
    const look = type === 'tree' ? (v < 0.05 ? 'dead' : v < 0.13 ? 'sapling' : noise(x / 14, y / 14, 7) > 0.52 ? (v < 0.6 ? 'pine0' : 'pine1') : v < 0.6 ? 'oak1' : 'oak0')
      : { stone: () => pick('rock0', 'rock1', 'rock2', 'rock3'), boulder: () => pick('boulder0', 'boulder1'), log: () => pick('log0', 'log1', 'log2', 'log3'), berry: () => 'berry', grass: () => pick('grass0', 'grass1', 'grass2') }[type]();
    out.push({ id: `c${i}_${j}`, x, y, type, look, amount: AMOUNT[type], max: AMOUNT[type] });
  }
  return openPockets(out).filter(r => trailDistance(r.x, r.y) > 1.35 + (SOLID[r.type] || 0));
}
// Quita lo que encierra huecos sin salida, para que nadie quede atrapado entre árboles.
function openPockets(list) {
  for (let round = 0; round < 6; round++) {
    const nav = navOf({ resources: list, structures: [] }), seen = nav.slice(), queue = [Math.floor(HOME.y * 2) * N + Math.floor(HOME.x * 2)];
    seen[queue[0]] = 1;
    while (queue.length) { const k = queue.pop(); for (const d of [1, -1, N, -N]) if (!seen[k + d]) { seen[k + d] = 1; queue.push(k + d); } }
    const pockets = []; seen.forEach((v, k) => { if (!v) pockets.push({ x: (k % N + 0.5) / 2, y: (Math.floor(k / N) + 0.5) / 2 }); });
    if (!pockets.length) break;
    list = list.filter(r => !radiusOf(r) || !pockets.some(p => Math.hypot(p.x - r.x, p.y - r.y) < radiusOf(r) + 0.7));
  }
  return list;
}

// Índice espacial: solo se revisan los recursos cercanos, no los del mapa entero.
export const CELL = 4;
const COLS = Math.ceil(MAP / CELL), INDEX = new WeakMap();
function indexOf(s) {
  let ix = INDEX.get(s.resources);
  if (!ix) {
    ix = { cells: Array.from({ length: COLS * COLS }, () => []), nav: null, built: new Set() };
    for (const r of s.resources) ix.cells[Math.floor(r.y / CELL) * COLS + Math.floor(r.x / CELL)].push(r);
    INDEX.set(s.resources, ix);
  }
  return ix;
}
export function* resourcesNear(s, x, y, reach) {
  const { cells } = indexOf(s), lo = v => Math.max(0, Math.floor((v - reach) / CELL)), hi = v => Math.min(COLS - 1, Math.floor((v + reach) / CELL));
  for (let j = lo(y); j <= hi(y); j++) for (let i = lo(x); i <= hi(x); i++) yield* cells[j * COLS + i];
}
export const radiusOf = o => (o.plan || o.amount < 0 || (o.amount === 0 && o.type !== 'berry') ? 0 : SOLID[o.type] || 0); // los planos se pueden atravesar
const barrier = (o, beast) => radiusOf(o) || (beast && (o.type === 'gate' || o.type === 'door') && !o.plan ? SOLID.fence : 0); // las puertas solo detienen a los animales sueltos: a la familia se le abren
// Las paredes y cercas van sobre la orilla de una loseta: su posición dice hacia dónde corren. Los muebles corren a lo largo de y, y al girarlos, de x.
export const alongX = o => (BUILDS[o.type]?.edge ? !Number.isInteger(o.x) : !!o.flip);
// Punto del eje de un obstáculo más cercano a (x, y): el centro, si es redondo.
export function core(o, x, y) {
  const l = SPAN[o.type]; if (!l) return o;
  return alongX(o) ? { x: o.x + Math.max(-l, Math.min(l, x - o.x)), y: o.y } : { x: o.x, y: o.y + Math.max(-l, Math.min(l, y - o.y)) };
}

// Resumen de lo construido: se rehace solo cuando cambia algo, porque hay partidas con cientos de losetas de piso. Otros módulos guardan aquí lo suyo.
const DIGEST = new WeakMap();
export const rebuilt = s => DIGEST.delete(s.structures);
export function digest(s) {
  let d = DIGEST.get(s.structures);
  if (!d || d.n !== s.structures.length) {
    d = { n: s.structures.length, solid: s.structures.filter(b => barrier(b, true)), cells: new Map() }; DIGEST.set(s.structures, d);
    for (const b of d.solid) { const k = cellOf(b.x, b.y), l = d.cells.get(k); if (l) l.push(b); else d.cells.set(k, [b]); }
  }
  return d;
}
const cellOf = (x, y) => Math.floor(y / CELL) * COLS + Math.floor(x / CELL);
function* solidsNear(s, x, y, reach, beast) {
  for (const r of resourcesNear(s, x, y, reach + 1)) if (radiusOf(r)) yield r;
  const { cells } = digest(s), far = reach + 2;
  if (cells.size) for (let j = Math.floor((y - far) / CELL); j <= (y + far) / CELL; j++) for (let i = Math.floor((x - far) / CELL); i <= (x + far) / CELL; i++) for (const b of cells.get(j * COLS + i) || []) if (barrier(b, beast)) yield b;
  yield* LANDMARKS;
}

// ¿Hay una pared entre dos puntos cercanos? A través de ella no se alcanza nada; por la entrada, sí.
export function walled(s, a, b) {
  const { cells } = digest(s); if (!cells.size) return false;
  const lo = (u, v) => Math.floor((Math.min(u, v) - 0.5) / CELL), hi = (u, v) => Math.floor((Math.max(u, v) + 0.5) / CELL);
  for (let j = lo(a.y, b.y); j <= hi(a.y, b.y); j++) for (let i = lo(a.x, b.x); i <= hi(a.x, b.x); i++) for (const w of cells.get(j * COLS + i) || []) {
    if (w.type !== 'wall' && w.type !== 'window') continue;
    const x = alongX(w), da = x ? a.y - w.y : a.x - w.x, db = x ? b.y - w.y : b.x - w.x; if (da * db >= 0) continue;
    const k = da / (da - db); if (Math.abs(x ? a.x + (b.x - a.x) * k - w.x : a.y + (b.y - a.y) * k - w.y) <= 0.5) return true;
  }
  return false;
}

export function isFree(s, x, y, r = BODY, ignore, beast) {
  if (!(x >= 1 && y >= 1 && x <= MAP - 1 && y <= MAP - 1)) return false;
  if (!(r < 0.6 && isDry(x, y)) && waterAt(x, y).edge < r - 0.005 && !(r <= BODY && fordAt(x, y))) return false;
  for (const o of solidsNear(s, x, y, r, beast)) if (o.type !== ignore) { const c = core(o, x, y); if (Math.hypot(c.x - x, c.y - y) < barrier(o, beast) + r - 0.005) return false; }
  return true;
}

// Mueve y desliza alrededor de los obstáculos. Devuelve la distancia recorrida de verdad.
export function walk(s, c, dx, dy, dist) {
  const x0 = c.x, y0 = c.y, steps = Math.max(1, Math.ceil(dist / 0.2));
  for (let n = 0; n < steps; n++) {
    let x = c.x + dx * dist / steps, y = c.y + dy * dist / steps;
    const push = (ox, oy, min) => {
      const vx = x - ox, vy = y - oy, d = Math.hypot(vx, vy);
      if (d >= min) return;
      if (d < 1e-6) { x = ox + min; return; }
      x = ox + vx / d * min; y = oy + vy / d * min;
    };
    const near = [...solidsNear(s, x, y, BODY + 0.3, c.beast)], dry = isDry(x, y), ford = !dry && fordAt(c.x, c.y);
    for (let k = 0; k < 3; k++) {
      for (const o of near) { const k = core(o, x, y); push(k.x, k.y, barrier(o, c.beast) + BODY); }
      const w = dry ? null : waterAt(x, y);
      if (w && w.edge < BODY && !fordAt(x, y)) {
        if (ford) { // va cruzando por las piedras: se queda sobre ellas
          const f = nearestOn(ford.line, x, y), m = (FORD_HALF - 0.01) / f.d; x = f.x + (x - f.x) * m; y = f.y + (y - f.y) * m;
        } else push(w.x, w.y, w.w + BODY);
      }
      x = Math.max(1, Math.min(MAP - 1, x)); y = Math.max(1, Math.min(MAP - 1, y));
    }
    if (Math.hypot(x - c.x, y - c.y) > 0.45 || !isFree(s, x, y, BODY, undefined, c.beast)) break; // nunca salta de un lado a otro
    c.x = x; c.y = y;
  }
  return Math.hypot(c.x - x0, c.y - y0);
}

// Punto libre más cercano: para colocar construcciones y para sacar a alguien de un obstáculo.
export function freeSpot(s, x, y, r = BODY, avoid = []) {
  for (let d = 0; d <= 6; d += 0.25) for (let a = 0; a < (d ? 16 : 1); a++) {
    const px = x + Math.cos(a * Math.PI / 8) * d, py = y + Math.sin(a * Math.PI / 8) * d;
    if (isFree(s, px, py, r) && avoid.every(c => Math.hypot(c.x - px, c.y - py) > r + BODY + 0.1)) return { x: px, y: py };
  }
  return null;
}

// ---------- Rutas (A* sobre una cuadrícula de media loseta) ----------
let waterGrid = null, dryGrid = null; // dryGrid: celdas a más de 1 cuadro del agua, donde no hace falta medirla
const isDry = (x, y) => !!dryGrid && dryGrid[Math.floor(y * 2) * N + Math.floor(x * 2)] === 1;
function stamp(nav, o, r, delta) {
  const reach = r + BODY, far = reach + (SPAN[o.type] || 0), lo = v => Math.max(0, Math.floor((v - far) * 2)), hi = v => Math.min(N - 1, Math.ceil((v + far) * 2));
  for (let j = lo(o.y); j <= hi(o.y); j++) for (let i = lo(o.x); i <= hi(o.x); i++) { const x = (i + 0.5) / 2, y = (j + 0.5) / 2, c = core(o, x, y); if (Math.hypot(x - c.x, y - c.y) < reach) nav[j * N + i] += delta; }
}
export function navOf(s) {
  const ix = indexOf(s);
  if (!waterGrid) {
    waterGrid = new Uint8Array(N * N); dryGrid = new Uint8Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = (i + 0.5) / 2, y = (j + 0.5) / 2, { edge } = waterAt(x, y); dryGrid[j * N + i] = edge > 1.2 ? 1 : 0;
      waterGrid[j * N + i] = x < 1 || y < 1 || x > MAP - 1 || y > MAP - 1 || (edge < BODY && !fordAt(x, y)) ? 1 : 0;
    }
    for (const l of LANDMARKS) stamp(waterGrid, l, SOLID[l.type], 1);
  }
  if (!ix.nav) { ix.nav = waterGrid.slice(); ix.built.clear(); for (const r of s.resources) if (radiusOf(r)) stamp(ix.nav, r, radiusOf(r), 1); }
  for (const b of digest(s).solid) if (radiusOf(b) && !ix.built.has(b)) { ix.built.add(b); stamp(ix.nav, b, radiusOf(b), 1); }
  return ix.nav;
}
// Cambia lo que queda de un recurso y pone al día las rutas: lo agotado deja pasar y lo que rebrota estorba. -1 = se quitó para siempre.
export function setAmount(s, r, n) {
  const was = radiusOf(r), ix = indexOf(s); r.amount = n; const now = radiusOf(r);
  if (ix.nav && was !== now) stamp(ix.nav, r, SOLID[r.type], now ? 1 : -1);
}

export function unstamp(s, b) { const ix = indexOf(s); if (ix.nav && ix.built.delete(b)) stamp(ix.nav, b, SOLID[b.type], -1); }

// ¿Se puede ir en línea recta? Mira la misma cuadrícula, que es mucho más rápido que medir cada obstáculo.
export function clearLine(nav, a, b, stop = 0) {
  const d = Math.hypot(b.x - a.x, b.y - a.y), n = Math.ceil((d - stop) / 0.2);
  for (let i = 1; i <= n; i++) { const k = Math.min(1, i * 0.2 / d); if (nav[Math.floor((a.y + (b.y - a.y) * k) * 2) * N + Math.floor((a.x + (b.x - a.x) * k) * 2)]) return false; }
  return true;
}

const pathCost = new Float32Array(N * N), from = new Int32Array(N * N), seen = new Uint32Array(N * N), closed = new Uint32Array(N * N);
let search = 0;
const heapK = [], heapV = [];
function heapPush(k, v) {
  let i = heapK.length; heapK.push(k); heapV.push(v);
  while (i) { const p = (i - 1) >> 1; if (heapK[p] <= k) break; heapK[i] = heapK[p]; heapV[i] = heapV[p]; i = p; }
  heapK[i] = k; heapV[i] = v;
}
function heapPop() {
  const top = heapV[0], k = heapK.pop(), v = heapV.pop(), n = heapK.length;
  if (n) {
    let i = 0;
    for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && heapK[c + 1] < heapK[c]) c++; if (heapK[c] >= k) break; heapK[i] = heapK[c]; heapV[i] = heapV[c]; i = c; }
    heapK[i] = k; heapV[i] = v;
  }
  return top;
}
function astar(s, nav, a, b, reach) {
  const gx = b.x * 2 - 0.5, gy = b.y * 2 - 0.5, stop = Math.max(0.75, reach * 2 - 0.3); // en celdas
  const start = Math.floor(a.y * 2) * N + Math.floor(a.x * 2);
  const left = (i, j) => Math.max(0, Math.hypot(i - gx, j - gy) - stop);
  search++; heapK.length = heapV.length = 0; pathCost[start] = 0; seen[start] = search; from[start] = -1; heapPush(0, start);
  for (let steps = 0; heapK.length && steps < 12000; steps++) {
    const cur = heapPop(); if (closed[cur] === search) continue; closed[cur] = search;
    const ci = cur % N, cj = (cur - ci) / N;
    if (left(ci, cj) === 0 && !walled(s, { x: (ci + 0.5) / 2, y: (cj + 0.5) / 2 }, b)) { const path = []; for (let k = cur; k !== -1; k = from[k]) path.push({ x: (k % N + 0.5) / 2, y: (Math.floor(k / N) + 0.5) / 2 }); return path.reverse(); }
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const i = ci + di, j = cj + dj, k = j * N + i;
      if (i < 0 || j < 0 || i >= N || j >= N || nav[k] || closed[k] === search) continue;
      if (di && dj && (nav[cj * N + i] || nav[j * N + ci])) continue; // no corta esquinas
      const g = pathCost[cur] + (di && dj ? 1.4142 : 1);
      if (seen[k] !== search || g < pathCost[k]) { seen[k] = search; pathCost[k] = g; from[k] = cur; heapPush(g + left(i, j) * 1.4, k); }
    }
  }
  return null;
}
// Lista de puntos hasta quedar a menos de `reach` del destino. null = no hay camino.
export function findRoute(s, a, b, reach) {
  const nav = navOf(s);
  if (clearLine(nav, a, b, reach) && !walled(s, a, b)) return [{ x: b.x, y: b.y }];
  const path = astar(s, nav, a, b, reach); if (!path) return null;
  const out = []; let at = a;
  for (let i = 1; i < path.length; i++) if (!clearLine(nav, at, path[i])) { at = path[i - 1]; if (i > 1) out.push(at); }
  out.push(path[path.length - 1]);
  return out;
}

// Avanza por una ruta y anota hacia dónde mira y si de verdad se movió. Devuelve lo que anduvo.
export function follow(s, c, points, step) {
  while (points.length > 1 && dist(points[0], c) < 0.3) points.shift();
  const dx = points[0].x - c.x, dy = points[0].y - c.y, d = Math.hypot(dx, dy); if (d < 0.02) return 0;
  const want = Math.min(d, step), done = walk(s, c, dx / d, dy / d, want);
  c.moving = done > want * 0.2; c.face = { x: dx, y: dy };
  return done;
}

export const toScreen = (x, y) => ({ x: (x - y) * HW, y: (x + y) * HH });

// Dirección del joystick (pantalla) -> dirección en el mundo, para que "arriba" sea arriba.
export function screenToWorldDir(sx, sy) {
  const m = Math.min(1, Math.hypot(sx, sy));
  if (m < 0.08) return { x: 0, y: 0, m: 0 };
  const x = sx / HW + sy / HH, y = sy / HH - sx / HW, l = Math.hypot(x, y);
  return { x: x / l, y: y / l, m };
}
