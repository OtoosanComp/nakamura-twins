// Geometría del mundo: río, senderos, recursos, obstáculos, movimiento y rutas. Sin nada de pantalla.
import { MAP, HOME, CLEARING, HW, HH, SOLID, SPAN, BUILDS, BODY, FORD_HALF, AMOUNT, SIZES, setGround } from './config.js';
import { CLASSIC, classicLand, randomLand, nearestOn } from './land.js';

// Azar repetible: con la misma semilla sale el mismo bosque, así el guardado solo anota lo que cambió.
let SEED = 0; // la del terreno en uso
export function hash(x, y, k = 0) {
  let n = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(k + 11, 1274126177) ^ SEED;
  n = Math.imul(n ^ (n >>> 13), 1103515245); n = Math.imul(n ^ (n >>> 15), 2654435761); return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
export function noise(x, y, k) {
  const i = Math.floor(x), j = Math.floor(y), s = v => v * v * (3 - 2 * v), u = s(x - i), v = s(y - j);
  const top = hash(i, j, k) * (1 - u) + hash(i + 1, j, k) * u, low = hash(i, j + 1, k) * (1 - u) + hash(i + 1, j + 1, k) * u;
  return top * (1 - v) + low * v;
}

export const tileKey = (x, y) => Math.floor(x) * 1000 + Math.floor(y); // una loseta, como número
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// ---------- El terreno en uso ----------
// Solo hay uno a la vez: el de la partida abierta. La forma (río, lagos, vados, senderos y lugares) la decide land.js.
export let WORLD = null, RIVERS = [], FORDS = [], TRAILS = [], TRAIL_MAP = { knots: [], runs: [] }, LANDMARKS = [], SIGHTS = [], LAKES = [], DOCK = null;
let ROUND = false, oldTrails = []; // ROUND: la orilla envuelve círculos, y no solo mide a los lados; así un lago ancho queda redondo
let nearWater = null, nearPath = null, nearOld = null, trailGrid = null, waterAround = null;
let N = 0, COLS = 0; // N: cuadrícula de rutas, de media loseta. COLS: zonas de CELL losetas por lado
let forestCache = null, waterGrid = null, dryGrid = null; // el bosque se calcula una vez; cada partida recibe su copia. dryGrid: celdas a más de 1 cuadro del agua, donde no hace falta medirla
export function useWorld({ seed, size }) {
  if (WORLD && WORLD.seed === seed && WORLD.size === size) return WORLD;
  SEED = Math.imul(seed, 0x9e3779b1); const land = seed ? randomLand(seed, size) : classicLand();
  WORLD = { seed, size }; DOCK = null; ({ RIVERS, FORDS, TRAIL_MAP, TRAILS, LANDMARKS, SIGHTS, LAKES } = land); ROUND = !!seed; oldTrails = land.oldTrails || [];
  setGround(size, land.home); N = MAP * 2; COLS = Math.ceil(MAP / CELL); forestCache = waterGrid = dryGrid = null; pathCost = new Float32Array(N * N); from = new Int32Array(N * N); seen = new Uint32Array(N * N); closed = new Uint32Array(N * N); search = 0;
  nearWater = tilesAlong(RIVERS, 2.6); nearOld = tilesAlong(oldTrails, 2.6); nearPath = new Uint8Array(MAP * MAP); trailGrid = new Uint8Array(MAP * MAP); waterAround = ROUND ? streamsByTile() : null;
  const along = ([a, b], m, fn) => { for (let y = Math.max(0, Math.floor(a.y - m)); y < Math.min(MAP, b.y + m); y++) for (let x = Math.max(0, Math.floor(a.x - m)); x < Math.min(MAP, b.x + m); x++) fn(x, y); };
  for (const l of TRAILS) for (let i = 1; i < l.length; i++) { const a = l[i - 1], b = l[i]; along([{ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y) }, { x: Math.max(a.x, b.x), y: Math.max(a.y, b.y) }], 4, (x, y) => { nearPath[y * MAP + x] = 1; }); }
  for (const run of TRAIL_MAP.runs) along(run, 1, (x, y) => { if (trailDistance(x + 0.5, y + 0.5) < 0.9) trailGrid[y * MAP + x] = 1; });
  DOCK = findDock(); if (DOCK) SIGHTS = [...SIGHTS, { name: 'El puerto', ...DOCK.shore }];
  return WORLD;
}

// Como nearestOn, pero gana la orilla más cercana, contando que el ancho cambia a lo largo del tramo.
function nearestBank(best, line, i, x, y) {
  const a = line[i - 1], b = line[i], vx = b.x - a.x, vy = b.y - a.y, l = Math.sqrt(vx * vx + vy * vy) || 1, m = (b.w - a.w) / l, u = ((x - a.x) * vx + (y - a.y) * vy) / l, h = Math.abs((x - a.x) * vy - (y - a.y) * vx) / l;
  const k = Math.max(0, Math.min(1, (u + h * m / Math.sqrt(Math.max(0.05, 1 - m * m))) / l)), px = a.x + vx * k, py = a.y + vy * k, w = a.w + (b.w - a.w) * k, dx = x - px, dy = y - py, d = Math.sqrt(dx * dx + dy * dy);
  if (d - w < best.edge) { best.x = px; best.y = py; best.d = d; best.w = w; best.i = i; best.edge = d - w; best.line = line; }
}
export function nearestRiver(x, y) { // edge: distancia a la orilla, negativa adentro del agua
  if (!ROUND) { const n = nearestOn(RIVERS[0], x, y); n.edge = n.d - n.w; n.line = RIVERS[0]; return n; }
  const best = { x: 0, y: 0, d: Infinity, w: 0, i: 0, edge: Infinity, line: null }; for (const line of RIVERS) for (let i = 1; i < line.length; i++) nearestBank(best, line, i, x, y); return best;
}

// Losetas cercanas al agua y a los senderos: evita medir contra todo el río en cada paso.
const inMap = (x, y) => x >= 0 && y >= 0 && x < MAP && y < MAP, FAR = { edge: 9 };
function tilesAlong(lines, reach) {
  const grid = new Uint8Array(MAP * MAP);
  for (const l of lines) for (const p of l) {
    const r = p.w + reach;
    for (let y = Math.max(0, Math.floor(p.y - r)); y <= Math.min(MAP - 1, p.y + r); y++) for (let x = Math.max(0, Math.floor(p.x - r)); x <= Math.min(MAP - 1, p.x + r); x++) grid[y * MAP + x] = 1;
  }
  return grid;
}
// Qué tramos de agua le tocan a cada loseta. En un terreno grande hay cientos y solo importan los de al lado.
function streamsByTile() {
  const all = []; for (const line of RIVERS) for (let i = 1; i < line.length; i++) all.push([line, i]);
  const visit = fn => all.forEach(([line, i], n) => { const a = line[i - 1], b = line[i], r = Math.max(a.w, b.w) + 3.2, lo = (u, v) => Math.max(0, Math.floor(Math.min(u, v) - r)), hi = (u, v) => Math.min(MAP - 1, Math.floor(Math.max(u, v) + r)); for (let y = lo(a.y, b.y); y <= hi(a.y, b.y); y++) for (let x = lo(a.x, b.x); x <= hi(a.x, b.x); x++) if (nearWater[y * MAP + x]) fn(y * MAP + x, n); });
  const start = new Uint32Array(MAP * MAP + 1); visit(k => { start[k + 1]++; }); for (let k = 0; k < MAP * MAP; k++) start[k + 1] += start[k];
  const fill = start.slice(), list = new Uint16Array(start[MAP * MAP]); visit((k, n) => { list[fill[k]++] = n; }); return { all, start, list };
}
export function waterAt(x, y) {
  if (!inMap(x, y)) return nearestRiver(x, y); const k = Math.floor(y) * MAP + Math.floor(x); if (!nearWater[k]) return FAR; if (!ROUND) return nearestRiver(x, y);
  const { all, start, list } = waterAround, best = { x: 0, y: 0, d: Infinity, w: 0, i: 0, edge: 9, line: null }; for (let n = start[k]; n < start[k + 1]; n++) nearestBank(best, all[list[n]][0], all[list[n]][1], x, y); return best;
}
const oldTrail = (x, y) => (inMap(x, y) && nearOld[Math.floor(y) * MAP + Math.floor(x)] ? Math.min(...oldTrails.map(t => nearestOn(t, x, y).d)) : 9);
export const trailDistance = (x, y) => (inMap(x, y) && nearPath[Math.floor(y) * MAP + Math.floor(x)] ? TRAILS.reduce((d, t) => Math.min(d, nearestOn(t, x, y).d), 9) : 9); // al centro del sendero, que mide 1 a cada lado. 9: lejos
export const onTrail = (x, y) => inMap(x, y) && trailGrid[Math.floor(y) * MAP + Math.floor(x)] === 1;
const crosses = (f, x, y) => Math.abs(f.x - x) < 9 && Math.abs(f.y - y) < 9 && nearestOn(f.line, x, y).d < (f.half || FORD_HALF);
export const fordAt = (x, y) => FORDS.find(f => crosses(f, x, y)) || (DOCK && crosses(DOCK, x, y) ? DOCK : undefined); // por dónde se puede andar sobre el agua: los vados y el muelle
export const dockGap = (x, y) => (DOCK ? nearestOn(DOCK.line, x, y).d : Infinity);
export const onDock = (x, y) => !!DOCK && crosses(DOCK, x, y) && waterAt(x, y).edge < 0.9;
// Qué tan tupido es el bosque ahí, de 0 a 1. En los terrenos grandes hay además praderas y espesuras amplias.
export const woods = (x, y) => (ROUND ? noise(x / 11, y / 11, 3) + (noise(x / 40, y / 40, 13) - 0.5) * 0.5 : noise(x / 11, y / 11, 3));

// ---------- El puerto ----------
// Un muelle en la orilla del lago grande, hacia arriba o hacia la izquierda en el mapa: así, la balsa amarrada en la punta queda de frente a quien juega. No cambia el terreno, solo busca dónde cabe.
export const PIER = { long: 5, half: 0.5, side: 0.35 }, RAFT = { long: 4.1, wide: 2.6 }; // side: cuánto se corre el paso hacia el frente, para no pisar la caja ni la cubeta
function findDock() {
  const l = LAKES[0], v = SIGHTS.find(o => o.name === l.name), far = (l.wide || 6) + 6, e = (x, y) => waterAt(x, y).edge;
  for (const [land, ease] of [[0.9, 0], [1.7, 0], [2.4, 0], [2.4, 0.3], [2.4, 0.6], [2.4, 1]]) { // en un lago chico, el muelle queda más sobre la tierra
    const head = PIER.long - land, mid = head + 0.2 + RAFT.long / 2, back = land + 0.8;
    let best = null; for (const [dx, dy] of [[-1, 0], [0, -1]]) for (let t = -far; t <= far; t += 0.5) {
      const cx = Math.round((l.x + (dx ? 0 : t)) * 2) / 2, cy = Math.round((l.y + (dy ? 0 : t)) * 2) / 2; if (e(cx, cy) > -1.5) continue;
      let k = 0; while (k < far * 2 && e(cx - dx * k, cy - dy * k) < 0) k += 0.1; if (k >= far * 2) continue;
      const x = cx - dx * k, y = cy - dy * k, at = (a, b = 0) => ({ x: x + dx * a + (dx ? 0 : b), y: y + dy * a + (dy ? 0 : b) }), E = (a, b) => { const p = at(a, b); return e(p.x, p.y); }, w = RAFT.wide / 2;
      if (x < 8 || y < 8 || x > MAP - 8 || y > MAP - 8 || LANDMARKS.some(m => Math.hypot(m.x - x, m.y - y) < 9) || FORDS.some(f => Math.hypot(f.x - x, f.y - y) < 6)) continue;
      const wet = Math.max(...[[mid - 1.7, w], [mid - 1.7, -w], [mid, w], [mid, -w], [mid + 2, w], [mid + 2, -w], [mid + 3.6, 0]].map(p => E(...p))), dry = Math.min(E(-1.2, 0), E(-1.1, 1), E(-1.1, -0.8), E(-back, 0.3), E(-back - 0.8, 0.3)); if (wet > ease - 0.1 || dry < 0.45 - ease / 2) continue;
      const cost = Math.hypot(x - v.x, y - v.y) + Math.abs(E(0, 1) - E(0, -1)) * 4; if (!best || cost < best.cost) best = { cost, x, y, dx, dy, at };
    }
    if (best) { const { x, y, dx, dy, at } = best, s = PIER.side; return { x, y, dx, dy, half: PIER.half, line: [at(-back, s), at(head - 0.35, s)], center: at(head - PIER.long / 2), head: at(head - 0.5, s), shore: at(-back, s), berth: at(mid) }; } // berth: dónde se amarra la balsa
  }
  return null;
}
// Por dónde navega la balsa: entra por donde sale el río del mapa, sube la corriente y se amarra. s: lo recorrido hasta cada punto.
let raftWay = null;
export function raftRoute() {
  if (raftWay?.world === WORLD) return raftWay; if (!DOCK) return null; const { berth, dx, dy } = DOCK, river = RIVERS[0], lake = LAKES[0], pts = [];
  const near = river.reduce((b, p, i) => (Math.hypot(p.x - lake.x, p.y - lake.y) < Math.hypot(river[b].x - lake.x, river[b].y - lake.y) ? i : b), 0), off = (k, m = berth) => ({ x: m.x + dx * k, y: m.y + dy * k }); let room = 4; while (room > 1 && nearestRiver(off(room).x, off(room).y).edge > -1) room -= 0.25; const ahead = off(room);
  for (let i = river.length - 1; i > near; i--) { const p = river[i]; if (p.x > MAP + 7 || p.y > MAP + 7) continue; if (p.w > 3 && Math.hypot(p.x - lake.x, p.y - lake.y) < (lake.wide || 3.4) * 0.8) break; pts.push(p); }
  const inside = pts.filter(p => Math.hypot(p.x - ahead.x, p.y - ahead.y) > 4 || Math.hypot(p.x - lake.x, p.y - lake.y) > (lake.wide || 3.4) * 1.6).map(p => ({ x: p.x, y: p.y }));
  const soft = line => { for (let n = 0; n < 3; n++) line = line.flatMap((p, i) => { const q = line[i + 1]; return !i || !q ? [p] : [{ x: p.x * 0.75 + q.x * 0.25, y: p.y * 0.75 + q.y * 0.25 }, { x: p.x * 0.25 + q.x * 0.75, y: p.y * 0.25 + q.y * 0.75 }]; }); return line; }; // esquinas suaves
  // Que rodee el muelle en vez de pasarle encima: si hace falta, da una vuelta por el lado que tenga agua. Cada opción vale lo que más se acerca al muelle, y se descarta si roza la orilla.
  const { center } = DOCK, gap = p => { const a = (p.x - center.x) * dx + (p.y - center.y) * dy, b = (p.x - center.x) * dy + (p.y - center.y) * dx; return Math.hypot(Math.max(0, Math.abs(a) - PIER.long / 2), Math.max(0, Math.abs(b) - 0.93)); }, side = (a, b) => ({ x: berth.x + dx * a + dy * b, y: berth.y + dy * a + dx * b });
  const tail = (cut, way) => [...inside.slice(Math.max(0, inside.length - cut - 5), inside.length - cut), ...way, ahead, off(room / 2), off(0)], worth = (cut, way) => { let low = 9; const line = soft(tail(cut, way)); line.forEach((p, i) => { const q = line[i + 1] || p; for (const k of [0, 0.5]) { const v = { x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k }; if (Math.hypot(v.x - berth.x, v.y - berth.y) < 14 && nearestRiver(v.x, v.y).edge > -1) low = -1; else if (Math.abs((v.x - berth.x) * dy + (v.y - berth.y) * dx) > 0.3) low = Math.min(low, gap(v)); } }); return low; };
  let pick = [0, []], best = worth(...pick); for (let cut = 0; cut < 4 && best < 2.1; cut++) for (const a of [2, 0.5, 3.5, -1]) for (const b of [3.4, -3.4, 2.6, -2.6, 4.4, -4.4]) if (best < 2.1) { const v = worth(cut, [side(a, b)]); if (v > best + 0.1) { best = v; pick = [cut, [side(a, b)]]; } }
  let line = soft([...inside.slice(0, inside.length - pick[0]), ...pick[1], ahead, off(room / 2), off(0)]);
  let run = 0; line = line.map((p, i) => ({ ...p, s: (run += i ? Math.hypot(p.x - line[i - 1].x, p.y - line[i - 1].y) : 0) })); return (raftWay = { world: WORLD, line, long: run });
}
export function onRoute(d) { // punto de la ruta a esa distancia de la entrada
  const { line, long } = raftRoute(), v = Math.max(0, Math.min(long, d)); let lo = 0, hi = line.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (line[m].s <= v) lo = m; else hi = m; }
  const a = line[lo], b = line[hi], k = (v - a.s) / (b.s - a.s || 1); return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
}

// ---------- Recursos ----------
export const seedResources = () => (forestCache ||= growForest()).map(r => ({ ...r }));
function growForest() {
  const out = [], cell = 1.5;
  for (let j = 1; j < MAP / cell - 1; j++) for (let i = 1; i < MAP / cell - 1; i++) {
    const x = (i + 0.5 + (hash(i, j, 1) - 0.5) * 0.6) * cell, y = (j + 0.5 + (hash(i, j, 2) - 0.5) * 0.6) * cell;
    const home = Math.hypot(x - HOME.x, y - HOME.y);
    if (home < 3.5 || waterAt(x, y).edge < 1 || LANDMARKS.some(l => Math.hypot(l.x - x, l.y - y) < SOLID[l.type] + 1.6)) continue;
    if (ROUND && FORDS.some(f => f.line.some(p => Math.hypot(p.x - x, p.y - y) < 1.8))) continue; // las llegadas a los vados, libres
    if (oldTrail(x, y) < 1.15 || SIGHTS.some(v => Math.hypot(v.x - x, v.y - y) < 1.5)) continue;
    const forest = woods(x, y), rocky = noise(x / 9, y / 9, 4), open = home < CLEARING;
    const p = { // probabilidad de cada cosa en esta celda
      tree: open ? 0.06 : forest > 0.42 ? Math.min(0.62, 0.16 + (forest - 0.42) * 1.5) : 0.04,
      stone: rocky > 0.62 ? 0.14 : open ? 0.06 : 0.03, boulder: rocky > 0.7 && !open ? 0.07 : 0, log: forest > 0.4 ? 0.035 : 0.01,
      berry: open ? 0.09 : 0.045, grass: open ? 0.13 : forest < 0.42 ? 0.13 : 0.03,
    };
    if (FORDS.some(f => { const a = toScreen(x - f.x, y - f.y); return Math.abs(a.x) < 95 && a.y > 0 && a.y < 190; })) p.tree = 0; // que ningún árbol tape el vado
    if (ROUND && LAKES.some(l => { const v = SIGHTS.find(o => o.name === l.name); return Math.hypot(v.x - x, v.y - y) < 5.5; })) p.tree = 0; // orilla despejada para entrar a nadar
    let u = hash(i, j, 5), type = null;
    for (const k in p) if ((u -= p[k]) < 0) { type = k; break; }
    if (!type) continue;
    const v = hash(i, j, 6), pick = (...names) => names[Math.floor(v * names.length)];
    const look = type === 'tree' ? (v < 0.05 ? 'dead' : v < 0.13 ? 'sapling' : noise(x / 14, y / 14, 7) > 0.52 ? (v < 0.6 ? 'pine0' : 'pine1') : v < 0.6 ? 'oak1' : 'oak0')
      : { stone: () => pick('rock0', 'rock1', 'rock2', 'rock3'), boulder: () => pick('boulder0', 'boulder1'), log: () => pick('log0', 'log1', 'log2', 'log3'), berry: () => 'berry', grass: () => pick('grass0', 'grass1', 'grass2') }[type]();
    out.push({ id: `c${i}_${j}`, x, y, type, look, amount: AMOUNT[type], max: AMOUNT[type] });
  }
  return openPockets(out).filter(r => trailDistance(r.x, r.y) > 1.35 + (SOLID[r.type] || 0) && !(DOCK && hidesDock(r)));
}
// Lo que estorbaría para llegar al muelle o lo taparía.
function hidesDock(r) { const a = r.x - DOCK.x, b = r.y - DOCK.y, q = toScreen(a, b); return Math.hypot(r.x - DOCK.shore.x, r.y - DOCK.shore.y) < 2.6 + (SOLID[r.type] || 0) || (r.type === 'tree' && Math.abs(q.x) < 190 && q.y > -40 && q.y < 210); }
// Quita lo que encierra huecos sin salida, para que nadie quede atrapado entre árboles.
function openPockets(list) {
  for (let round = 0; round < 6; round++) {
    const nav = navOf({ resources: list, structures: [] }), seen = nav.slice(), queue = [Math.floor(HOME.y * 2) * N + Math.floor(HOME.x * 2)];
    seen[queue[0]] = 1;
    while (queue.length) { const k = queue.pop(); for (const d of [1, -1, N, -N]) if (!seen[k + d]) { seen[k + d] = 1; queue.push(k + d); } }
    let pockets = 0; seen.forEach(v => { if (!v) pockets++; }); if (!pockets) break;
    list = list.filter(r => { // cerca de un hueco: se quita
      const m = radiusOf(r) + 0.7; if (!radiusOf(r)) return true;
      for (let j = Math.max(0, Math.floor((r.y - m) * 2)); j <= Math.min(N - 1, (r.y + m) * 2); j++) for (let i = Math.max(0, Math.floor((r.x - m) * 2)); i <= Math.min(N - 1, (r.x + m) * 2); i++) if (!seen[j * N + i] && Math.hypot((i + 0.5) / 2 - r.x, (j + 0.5) / 2 - r.y) < m) return false;
      return true;
    });
  }
  return list;
}

// De qué tamaño salió: troncos que da un árbol o piedras que da una roca. Los chicos caen en menos golpes.
export function sizeOf(r) { const all = SIZES[r.look] || SIZES[r.type]; return all ? all[Math.floor(hash(Math.round(r.x * 16), Math.round(r.y * 16), 130) * all.length)] : 0; }
export const blowOf = r => { const n = sizeOf(r); return r.type === 'boulder' ? 1 : n <= 1 ? r.max : r.type === 'tree' && n === 2 ? 2 : 1; }; // cuánto le quita cada golpe

// Índice espacial: solo se revisan los recursos cercanos, no los del mapa entero.
export const CELL = 4;
const INDEX = new WeakMap();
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
          const f = nearestOn(ford.line, x, y), m = Math.min(1, ((ford.half || FORD_HALF) - 0.01) / f.d); x = f.x + (x - f.x) * m; y = f.y + (y - f.y) * m;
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

let pathCost, from, seen, closed, search = 0;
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
  const start = Math.floor(a.y * 2) * N + Math.floor(a.x * 2), limit = 12000 + 16 * dist(a, b) ** 2; // de cerca se rinde pronto; de lejos, quizá haya que rodear el río
  const left = (i, j) => Math.max(0, Math.hypot(i - gx, j - gy) - stop);
  search++; heapK.length = heapV.length = 0; pathCost[start] = 0; seen[start] = search; from[start] = -1; heapPush(0, start);
  for (let steps = 0; heapK.length && steps < limit; steps++) {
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

useWorld(CLASSIC);
