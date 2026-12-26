// Modo construir: cuartos, corrales y casas de un solo trazo, y también quitar, mover y deshacer. Sin nada de pantalla.
import { BUILDS, MAX_BUILDS, ITEM_NAMES, LOG_WOOD } from './config.js';
import { rebuilt, unstamp, setAmount } from './world.js';
import { TURNS, layerOf, halfOf, snap, touches, builtNear, inTheWay, fellAt, cannotPlace, addPlan, removeBuild, needsLeft, workers, haulAct } from './camp.js';

// Herramientas del modo construir. how: cómo se usa el dedo.
// box: de esquina a esquina. line: en línea recta. edge: una pieza en la orilla, con imán. path: de un punto a otro. cover: techa lo tocado. set: algo ya armado. one: una cosa.
export const TOOLS = {
  room: { name: 'Cuarto entero', how: 'box', even: true, spin: true, about: 'Arrastra de una esquina a la otra. Sale con piso, paredes, entrada y techo.' },
  wall: { name: 'Pared', how: 'line', about: 'Arrastra en línea recta por la orilla de los cuadros.' },
  window: { name: 'Ventana', how: 'edge', about: 'Toca una pared para volverla ventana.' },
  door: { name: 'Entrada', how: 'edge', about: 'Toca una pared para abrir ahí la entrada.' },
  roof: { name: 'Techo', how: 'cover', about: 'Toca un piso y se techa el cuarto entero.' },
  floor: { name: 'Piso', how: 'box', about: 'Arrastra de una esquina a la otra.' },
  pen: { name: 'Corral entero', how: 'box', spin: true, about: 'Arrastra de una esquina a la otra. Ya incluye su puerta.' },
  fence: { name: 'Cerca', how: 'line', about: 'Arrastra en línea recta por la orilla de los cuadros.' },
  gate: { name: 'Puerta de cerca', how: 'edge', about: 'Toca una cerca para poner ahí la puerta.' },
  hut: { name: 'Casita', how: 'set', about: 'Una cama grande, dos camitas y mesa.' },
  home: { name: 'Casa familiar', how: 'set', about: 'Cuarto para los tres y otro con siete camitas.' },
  barn: { name: 'Granero', how: 'set', about: 'Con puerta de cerca: los animales no se salen.' },
  yard: { name: 'Corral', how: 'set', about: 'Cercado, con puerta.' },
  plots: { name: 'Huerto cercado', how: 'set', about: 'Dos huertos a salvo de los animales.' },
  starter: { name: 'Lo básico', how: 'set', about: 'Fogata, almacén, leñera, bancas y luz.' },
};
export const toolOf = id => TOOLS[id] || { name: BUILDS[id].name, how: BUILDS[id].path ? 'path' : 'one', spin: TURNS.includes(id), about: BUILDS[id].about };
export const CATALOG = [
  { id: 'casa', name: 'Casa', items: ['room', 'wall', 'door', 'window', 'roof', 'floor'] },
  { id: 'listos', name: 'Ya hechos', items: ['hut', 'home', 'barn', 'yard', 'plots', 'starter'] },
  { id: 'muebles', name: 'Muebles', items: ['bed', 'cot', 'table', 'bench', 'lamp', 'torch', 'musicbox', 'kotatsu'] },
  { id: 'corral', name: 'Corral', items: ['pen', 'fence', 'gate'] },
  { id: 'patio', name: 'Patio', items: ['fire', 'chest', 'well', 'garden', 'shelter', 'logpile', 'plankpile', 'clothesline', 'startree', 'chime', 'hammock', 'scarecrow'] },
  { id: 'camino', name: 'Caminos', items: ['way_dirt', 'way_sand', 'way_stone', 'way_planks'] },
];
const BIGGEST = 12; // lado máximo de un cuarto o corral, en cuadros

// ---------- Piezas de cada trazo ----------
const piece = (type, x, y, flip) => ({ type, x, y, ...(flip ? { flip: true } : {}) });
function* tiles(x, y, w, h) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) yield [x + i + 0.5, y + j + 0.5]; }
// Orilla de un rectángulo. side: 0 abajo, 1 derecha, 2 arriba, 3 izquierda. at: lugar en ese lado.
function* outline(x, y, w, h) {
  for (let i = 0; i < w; i++) { yield { x: x + i + 0.5, y: y + h, side: 0, at: i, n: w }; yield { x: x + i + 0.5, y, side: 2, at: i, n: w }; }
  for (let j = 0; j < h; j++) { yield { x: x + w, y: y + j + 0.5, side: 1, at: j, n: h }; yield { x, y: y + j + 0.5, side: 3, at: j, n: h }; }
}
const middle = n => Math.floor(n / 2);
function room(x, y, w, h, side = 0) {
  const out = [...tiles(x, y, w, h)].map(([a, b]) => piece('floor', a, b));
  for (const e of outline(x, y, w, h)) out.push({ ...piece(e.side === side && e.at === middle(e.n) ? 'door' : e.n > 3 && (e.at === 1 || e.at === e.n - 2) ? 'window' : 'wall', e.x, e.y), soft: true });
  for (let j = 1; j < h; j += 2) for (let i = 1; i < w; i += 2) out.push({ ...piece('roof', x + i, y + j), soft: true });
  return out;
}
const pen = (x, y, w, h, side = 0) => [...outline(x, y, w, h)].map(e => ({ ...piece(e.side === side && e.at === middle(e.n) ? 'gate' : 'fence', e.x, e.y), soft: true }));
const swap = (list, type, x, y) => { list.find(p => p.x === x && p.y === y && BUILDS[p.type].edge).type = type; };
// Construcciones ya armadas: tamaño y piezas a partir de su esquina.
const SETS = {
  hut: { w: 4, h: 4, make: (x, y) => [...room(x, y, 4, 4), piece('bed', x + 1, y + 1), piece('cot', x + 2.5, y + 0.5), piece('cot', x + 3.5, y + 0.5), piece('table', x + 0.5, y + 3)] },
  home: { w: 10, h: 6, make: (x, y) => { // a la izquierda, el cuarto de los adultos; a la derecha, el de las hijas y la entrada
    const l = room(x, y, 10, 6); swap(l, 'window', x + 5.5, y + 6); swap(l, 'door', x + 7.5, y + 6);
    for (let j = 0; j < 6; j++) l.push({ ...piece(j === 3 ? 'door' : 'wall', x + 4, y + j + 0.5), soft: true });
    l.push(piece('bed', x + 1, y + 1), piece('table', x + 0.5, y + 4), piece('table', x + 5, y + 5.5, true)); for (let i = 0; i < 6; i++) l.push(piece('cot', x + 4.5 + i, y + 0.5)); l.push(piece('cot', x + 9.5, y + 2.5)); return l;
  } },
  barn: { w: 6, h: 6, make: (x, y) => { const l = room(x, y, 6, 6); swap(l, 'gate', x + 3.5, y + 6); swap(l, 'gate', x + 2.5, y + 6); return l; } },
  yard: { w: 6, h: 5, make: (x, y) => pen(x, y, 6, 5) },
  plots: { w: 7, h: 4, make: (x, y) => [...pen(x, y, 7, 4), piece('garden', x + 2, y + 2), piece('garden', x + 5, y + 2)] },
  starter: { w: 5, h: 4, make: (x, y) => [piece('fire', x + 2.5, y + 2.5), piece('chest', x + 2.5, y + 0.5), piece('logpile', x + 0.5, y + 0.5), piece('bench', x + 0.5, y + 3), piece('bench', x + 4.5, y + 3, false), piece('torch', x + 4.5, y + 0.5)] },
};
export const setSize = id => SETS[id];

// Cuadros que abarca el dedo de a hasta b, creciendo hacia donde se arrastra.
function span(a, b, even, least) {
  const i = Math.floor(a), j = Math.floor(b), step = even ? 2 : 1, n = Math.min(BIGGEST, Math.max(least, Math.ceil((Math.abs(j - i) + 1) / step) * step));
  return [j < i ? i - n + 1 : i, n];
}
const box = (a, b, even, least) => { const [x, w] = span(a.x, b.x, even, least), [y, h] = span(a.y, b.y, even, least); return { x, y, w, h }; };
const still = (a, b) => Math.floor(a.x) === Math.floor(b.x) && Math.floor(a.y) === Math.floor(b.y);
// Un toque sin arrastrar pone un cuadro de tamaño normal alrededor del dedo.
const around = (p, n) => ({ x: Math.round(p.x) - n / 2, y: Math.round(p.y) - n / 2, w: n, h: n });

function nearestEdge(s, p, types) { // la pared o cerca más cercana al dedo: que no haga falta atinarle
  let best = null, far = 0.95;
  for (const b of builtNear(s, p.x, p.y, 1.5)) if (types.includes(b.type)) { const [hx, hy] = halfOf(b), d = Math.hypot(Math.max(0, Math.abs(b.x - p.x) - hx), Math.max(0, Math.abs(b.y - p.y) - hy)); if (d < far) { far = d; best = b; } }
  return best;
}
function covered(s, from) { // piso unido al que se tocó
  const key = (x, y) => x + ',' + y, floors = new Map(s.structures.filter(b => b.type === 'floor').map(b => [key(b.x, b.y), b])), start = floors.get(key(Math.floor(from.x) + 0.5, Math.floor(from.y) + 0.5)); if (!start) return new Set();
  const seen = new Set([key(start.x, start.y)]), stack = [start];
  while (stack.length) { const b = stack.pop(); for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = key(b.x + i, b.y + j); if (floors.has(k) && !seen.has(k)) { seen.add(k); stack.push(floors.get(k)); } } }
  return seen;
}
function roofs(s, from) {
  const floor = covered(s, from), out = [], taken = new Set(), at = [...floor].map(k => k.split(',').map(Number)).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  for (const b of s.structures) if (b.type === 'roof') for (const [i, j] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) taken.add(b.x + i + ',' + (b.y + j));
  for (const [x, y] of at) { const four = [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]].map(p => p.join(',')); if (four.every(k => floor.has(k) && !taken.has(k))) { four.forEach(k => taken.add(k)); out.push(piece('roof', x + 0.5, y + 0.5)); } }
  return out;
}
function wayFrom(type, a, b, wide) { // de a hasta b, con una sola vuelta: primero por el lado largo
  const p = [Math.floor(a.x), Math.floor(a.y)], q = [Math.floor(b.x), Math.floor(b.y)], long = Math.abs(q[0] - p[0]) >= Math.abs(q[1] - p[1]), turn = long ? [q[0], p[1]] : [p[0], q[1]], out = new Map();
  for (const [u, v] of [[p, turn], [turn, q]]) for (let j = Math.min(u[1], v[1]); j < Math.max(u[1], v[1]) + wide; j++) for (let i = Math.min(u[0], v[0]); i < Math.max(u[0], v[0]) + wide; i++) out.set(i + ',' + j, piece(type, i + 0.5, j + 0.5));
  return [...out.values()];
}

// Convierte el trazo de a hasta b en piezas. Devuelve { list, box }: box es el rectángulo que se está marcando.
function shape(s, id, a, b, { side = 0, wide = 2 } = {}) {
  const { how, even } = toolOf(id);
  if (how === 'set') { const { w, h, make } = SETS[id], x = Math.round(b.x - w / 2), y = Math.round(b.y - h / 2); return { list: make(x, y), box: { x, y, w, h } }; }
  if (how === 'box') {
    const whole = id !== 'floor', r = whole && still(a, b) ? around(a, 4) : box(a, b, even, whole ? 2 : 1);
    return { list: id === 'room' ? room(r.x, r.y, r.w, r.h, side % 4) : id === 'pen' ? pen(r.x, r.y, r.w, r.h, side % 4) : [...tiles(r.x, r.y, r.w, r.h)].map(([x, y]) => piece('floor', x, y)), box: r };
  }
  if (how === 'line') {
    const p = [Math.round(a.x), Math.round(a.y)], q = [Math.round(b.x), Math.round(b.y)], long = Math.abs(q[0] - p[0]) >= Math.abs(q[1] - p[1]) ? 0 : 1, lo = Math.min(p[long], q[long]), n = Math.abs(q[long] - p[long]);
    if (!n) { const at = snap(id, b.x, b.y); return { list: [piece(id, at.x, at.y)] }; }
    return { list: Array.from({ length: n }, (_, i) => (long ? piece(id, p[0], lo + i + 0.5) : piece(id, lo + i + 0.5, p[1]))) };
  }
  if (how === 'edge') { const at = nearestEdge(s, b, id === 'gate' ? ['fence', 'gate'] : ['wall', 'window', 'door']) || snap(id, b.x, b.y); return { list: [piece(id, at.x, at.y)] }; }
  if (how === 'path') return { list: wayFrom(id, a, b, wide) };
  if (how === 'cover') return { list: roofs(s, b) };
  const flip = side % 2 === 1, at = snap(id, b.x, b.y, flip); return { list: [piece(id, at.x, at.y, flip)] };
}

// ---------- Revisar y colocar ----------
const WALLS = ['wall', 'window', 'door'];
// Qué pasa con cada pieza: skip, ya hay algo que sirve; drop, lo que reemplaza; why, por qué no se puede.
function judge(s, p, floors) {
  const layer = layerOf(p.type), here = [...builtNear(s, p.x, p.y, 2)].filter(b => layerOf(b.type) === layer && (layer === 'edge' ? b.x === p.x && b.y === p.y : touches(b, p))), drop = [];
  for (const b of here) {
    if (b.type === p.type && (layer !== 'thing' || (b.x === p.x && b.y === p.y))) return { ...p, skip: true };
    if (layer === 'edge') { if (p.soft && (WALLS.includes(b.type) || p.type === 'fence')) return { ...p, skip: true }; drop.push(b); }
    else if (layer === 'ground') { if (b.type === 'floor') return { ...p, skip: true }; drop.push(b); }
  }
  const why = cannotPlace(s, p.type, p.x, p.y, p.flip, { floors, but: drop }); return { ...p, drop, why };
}
export const costOf = list => { const sum = {}; for (const p of list) for (const [k, n] of Object.entries(BUILDS[p.type].cost)) sum[k] = (sum[k] || 0) + n; return sum; };

// Lo que resultaría de un trazo: { all, list, why, box, cost, trees }. all: todas las piezas; list: las nuevas; trees: lo que se quitaría del terreno.
export function preview(s, id, a, b, opt) {
  const { list: raw, box } = shape(s, id, a, b, opt), floors = new Set(raw.filter(p => p.type === 'floor').map(p => p.x + ',' + p.y)), whole = ['room', 'pen'].includes(id) || toolOf(id).how === 'set';
  let all = raw.map(p => judge(s, p, floors));
  if (id === 'room' || id === 'pen') { // si ese lado ya tenía entrada, no se abre otra
    const has = [...s.structures].some(o => ['door', 'gate'].includes(o.type) && all.some(p => p.skip && p.x === o.x && p.y === o.y && BUILDS[p.type].edge));
    if (has) all = all.map(p => (p.type === 'door' && !p.skip ? judge(s, { ...p, type: 'wall' }, floors) : p.type === 'gate' && !p.skip ? judge(s, { ...p, type: 'fence' }, floors) : p));
  }
  const good = all.filter(p => !p.skip && !p.why), bad = all.find(p => p.why);
  let why = bad && (whole || !good.length) ? bad.why : null;
  if (!all.length) why = id === 'roof' ? 'Toca un piso de madera que no tenga techo.' : 'Ahí no.'; else if (!why && !good.length) why = 'Eso ya está puesto.';
  if (!why && s.structures.length + good.length > MAX_BUILDS) why = 'Ya no caben más construcciones.';
  const trees = new Set(); if (!why) for (const p of good) for (const r of inTheWay(s, p)) trees.add(r);
  return { id, all, list: why ? [] : good, why, box, cost: costOf(why ? all.filter(p => !p.skip) : good), trees };
}
// Lo que cuesta algo ya hecho, para mostrarlo en el catálogo.
export const setCost = id => costOf(SETS[id].make(0, 0));
export const samplePieces = id => (SETS[id] ? { ...SETS[id], list: SETS[id].make(0, 0) } : id === 'room' ? { w: 4, h: 4, list: room(0, 0, 4, 4).filter(p => p.type !== 'roof') } : { w: 4, h: 4, list: pen(0, 0, 4, 4) });

export function commit(s, view) {
  for (const p of view.list) { for (const b of p.drop) removeBuild(s, b); addPlan(s, p); }
  return view.list.length;
}

// ---------- Quitar ----------
// Lo de más arriba en ese punto: muebles, paredes, techo y al final el suelo o lo que haya crecido ahí.
export function topAt(s, x, y) {
  const spot = { type: 'floor', x: Math.floor(x) + 0.5, y: Math.floor(y) + 0.5 }, near = [...builtNear(s, x, y, 2)], over = near.filter(b => touches(b, spot));
  const line = Math.min(Math.abs(x - Math.round(x)), Math.abs(y - Math.round(y))) < 0.3 && nearestEdge(s, { x, y }, ['wall', 'window', 'door', 'fence', 'gate']);
  const [hx, hy] = line ? halfOf(line) : [0, 0]; if (line && Math.abs(line.x - x) <= hx + 0.3 && Math.abs(line.y - y) <= hy + 0.3) return line;
  return over.find(b => layerOf(b.type) === 'thing') || over.find(b => b.type === 'roof') || over.find(b => layerOf(b.type) === 'ground') || nearestEdge(s, { x, y }, ['fence', 'gate', 'wall', 'window', 'door']) || null;
}
export function insideOf(s, r) { // todo lo construido dentro de un rectángulo
  return s.structures.filter(b => { const [hx, hy] = layerOf(b.type) === 'edge' ? [0, 0] : halfOf(b).map(v => v - 0.01); return b.x + hx >= r.x && b.x - hx <= r.x + r.w && b.y + hy >= r.y && b.y - hy <= r.y + r.h; });
}
const ORDER = { roof: 0, thing: 1, edge: 2, ground: 3 };
export function removeAll(s, list, plants = []) {
  let n = 0; for (const b of [...list].sort((a, b) => ORDER[layerOf(a.type)] - ORDER[layerOf(b.type)])) if (!removeBuild(s, b)) n++;
  for (const r of plants) fellAt(s, r);
  return n;
}

// ---------- Mover ----------
export const canMove = b => layerOf(b.type) === 'thing';
export function moveTo(s, b, x, y, flip) { // devuelve el motivo si no se puede
  const at = snap(b.type, x, y, flip), why = cannotPlace(s, b.type, at.x, at.y, flip, { but: [b] }); if (why) return why;
  unstamp(s, b); Object.assign(b, at); if (flip) b.flip = true; else delete b.flip; rebuilt(s); for (const r of inTheWay(s, b)) fellAt(s, r); return null;
}

// ---------- Deshacer ----------
export const snapshot = s => ({ built: s.structures.map(b => [b, { ...b, ...(b.plan ? { plan: { need: { ...b.plan.need }, work: b.plan.work } } : {}) }]), inventory: { ...s.inventory }, items: s.items.map(o => ({ ...o })), falls: [...s.falls], amounts: s.resources.map(r => r.amount) });
export function restore(s, shot) {
  for (const b of s.structures) unstamp(s, b);
  rebuilt(s); s.structures = shot.built.map(([b, was]) => { for (const k in b) delete b[k]; return Object.assign(b, was); }); rebuilt(s);
  s.inventory = { ...shot.inventory }; s.items = shot.items; s.falls = shot.falls; s.resources.forEach((r, i) => { if (r.amount !== shot.amounts[i]) setAmount(s, r, shot.amounts[i]); });
}

// Al terminar: que nadie siga con una tarea sobre algo que ya no está.
export function regroup(s) {
  const gone = b => b && !s.structures.includes(b), p = s.player; if (gone(p.bed?.b)) p.bed = null;
  for (const c of workers(s)) {
    const a = c.act; c.route = null; if (!a) continue;
    if (gone(a.toPlan) || gone(a.target) || gone(a.plot) || gone(a.bed) || (a.item && !s.items.includes(a.item)) || a.bed) c.act = c.carry ? haulAct(s, c) : null;
  }
}
// Lo que falta juntar para terminar todos los planos: [['wood', 12], …]
export function stillNeeded(s) {
  const sum = {}; for (const b of s.structures) if (b.plan) for (const [k, n] of needsLeft(b.plan)) sum[k] = (sum[k] || 0) + n;
  for (const k in sum) sum[k] -= s.inventory[k] + (k === 'wood' ? s.items.length * LOG_WOOD : 0); return Object.entries(sum).filter(([, n]) => n > 0);
}
export const inWords = pairs => pairs.map(([k, n]) => `${n} de ${ITEM_NAMES[k]}`).join(', ').replace(/, ([^,]*)$/, ' y $1');
