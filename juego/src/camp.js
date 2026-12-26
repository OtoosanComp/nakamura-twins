// El campamento: momentos del día, pedidos de la familia, planos, troncos, almacén y tareas. Sin nada de pantalla.
import { RARE, PHASES, BUILDS, SOLID, HOME, NEKO, NATURES, HELP_BOND, MOON_BOND, LOG_WOOD, MAX_LOGS, CAMP_REACH, MAX_BUILDS, ITEM_NAMES, YIELD, MAP } from './config.js';
import { LANDMARKS, dockGap, dist, waterAt, nearestRiver, resourcesNear, alongX, isFree, freeSpot, unstamp, setAmount, sizeOf, digest, rebuilt, onTrail } from './world.js';

export const isChild = c => c.id.startsWith('child'); // una hija, niña o joven
export const isSmall = c => isChild(c) && !c.grown;  // todavía niña
export const traits = c => NEKO[c.id] || (c.grown ? NEKO.young : NEKO.child);
export const natureOf = c => NATURES[c.nature] || null; // solo las hijas; Tsuki y Yami ya son como son
export const shownFamily = s => [...s.twins, ...s.children.slice(0, s.settings.visibleChildren)];
const clamp = v => Math.max(0, Math.min(100, v));
export const add = (c, need, v) => { c.needs[need] = clamp(c.needs[need] + v); };
const strengthOf = c => traits(c).strength;
export const addBond = (c, v) => { if ('bond' in c) c.bond = Math.max(c.moon ? MOON_BOND : 0, clamp(c.bond + v)); }; // moon: lleva su lágrima de luna
export const willHelp = c => c.bond >= HELP_BOND;
// Lo que se ve y se oye. Las reglas solo lo anotan; el dibujo y el sonido lo recogen.
export function cue(s, name, at, more) { if (s.cues.length < 24) s.cues.push({ name, x: at?.x, y: at?.y, ...more }); }
let floats = 0;
export function pop(s, who, kind, text, life = 0) { if (s.fx.length < 40) s.fx.push({ who, kind, text, t: 0, life, dx: (floats++ * 37 % 100) / 50 - 1 }); } // kind: heart, note, word o say (una frase completa; life: cuánto dura). dx: hacia qué lado flota

// ---------- Momentos del día y pedidos ----------
export const phaseOf = minute => [...PHASES].reverse().find(p => minute >= p.from) || PHASES[PHASES.length - 1]; // antes de las 06:00 sigue siendo noche
export const isBedtime = s => s.minute >= 1230 || s.minute < 370;

export function startOrder(s) {
  const p = phaseOf(s.minute);
  s.order = { phase: p.id, kind: p.wants, left: shownFamily(s).map(c => c.id) };
  if (p.wants === 'bed') refreshBeds(s);
}
export function satisfy(s, c, kind) {
  if (s.order?.kind !== kind || !s.order.left.includes(c.id)) return;
  s.order.left = s.order.left.filter(id => id !== c.id); addBond(c, 2);
}
// Al terminar el momento: quien se quedó sin lo que pidió se molesta; si nadie faltó, todas se alegran.
export function closeOrder(s) {
  if (!s.order) return;
  const family = shownFamily(s), out = family.filter(c => s.order.left.includes(c.id)), what = { water: 'agua', food: 'comida', bed: 'cama' }[s.order.kind];
  for (const c of out) addBond(c, -8);
  if (!out.length) for (const c of family) addBond(c, 3);
  if (s.order.kind === 'bed') for (const c of family) addBond(c, comfort(s));
  s.news.push(out.length ? `Faltó ${what} para ${out.length > 3 ? `${out.length} de la familia` : out.map(c => c.name).join(', ').replace(/, ([^,]*)$/, ' y $1')}.` : { water: 'Todas bebieron.', food: 'Todas comieron.', bed: 'Todas durmieron en su cama.' }[s.order.kind]);
}
export function updateOrder(s) {
  if (!s.order) return startOrder(s);
  if (s.order.phase !== phaseOf(s.minute).id) { closeOrder(s); startOrder(s); } else if (s.order.kind === 'bed') refreshBeds(s);
}
const refreshBeds = s => { const beds = assignBeds(s); s.order.left = shownFamily(s).filter(c => !beds.has(c.id)).map(c => c.id); };

// Detalles que hacen acogedor el campamento: cada uno suma un poco de cariño por noche.
export const comfort = s => Math.min(3, ['roof', 'table', 'bench', 'clothesline', 'lamp', 'hammock', 'kotatsu', 'chime'].filter(t => s.structures.some(b => b.type === t && !b.plan)).length);

// Reparte lugares para dormir. La cama grande es de los adultos (el centro queda para Otoosan) y cada camita, de una hija.
export function assignBeds(s) {
  const spots = [];
  for (const b of s.structures) if (!b.plan) {
    if (b.type === 'bed') spots.push({ b, slot: 0, who: 'adult' }, { b, slot: 2, who: 'adult' });
    if (b.type === 'cot') spots.push({ b, slot: 0, who: 'child' });
    if (b.type === 'shelter') spots.push({ b, slot: 0 }, { b, slot: 1 });
  }
  const out = new Map();
  for (const strict of [true, false]) for (const c of shownFamily(s)) {
    if (out.has(c.id)) continue;
    const i = spots.findIndex(p => (strict ? p.who === (isChild(c) ? 'child' : 'adult') : !p.who));
    if (i >= 0) out.set(c.id, spots.splice(i, 1)[0]);
  }
  return out;
}

// ---------- Construcciones ----------
const spec = type => BUILDS[type] || { size: [1, 1] };
export const layerOf = type => { const k = spec(type); return k.ground ? 'ground' : k.edge ? 'edge' : k.roof ? 'roof' : 'thing'; }; // en una loseta cabe una cosa de cada capa
export const TURNS = ['bed', 'cot', 'table', 'bench', 'hammock', 'clothesline', 'chest', 'logpile', 'plankpile', 'roof', 'shelter']; // las que se pueden girar
export const halfOf = b => { const [w, h] = spec(b.type).size; return alongX(b) ? [h / 2, w / 2] : [w / 2, h / 2]; }; // medio ancho en x y en y
export const girth = b => Math.max(...halfOf(b));
export function snap(type, x, y, flip) {
  if (spec(type).edge) { // la orilla de loseta más cercana
    const i = Math.round(x), j = Math.round(y);
    return Math.abs(x - i) <= Math.abs(y - j) ? { x: i, y: Math.floor(y) + 0.5 } : { x: Math.floor(x) + 0.5, y: j };
  }
  const [hx, hy] = halfOf({ type, flip }), at = (v, h) => (Number.isInteger(h) ? Math.round(v) : Math.floor(v) + 0.5);
  return { x: at(x, hx), y: at(y, hy) };
}
export const touches = (a, b) => { const [ax, ay] = halfOf(a), [bx, by] = halfOf(b); return Math.abs(a.x - b.x) < ax + bx - 0.01 && Math.abs(a.y - b.y) < ay + by - 0.01; };
export const floorAt = (s, x, y) => s.structures.find(b => b.type === 'floor' && Math.abs(b.x - x) <= 0.5 && Math.abs(b.y - y) <= 0.5);
export const plansOf = s => s.structures.filter(b => b.plan);
export const readyBuilds = (s, ...types) => s.structures.filter(b => !b.plan && types.includes(b.type));
export function pathAt(s, x, y) { // ¿hay camino o sendero en esa loseta?
  if (onTrail(x, y)) return true;
  const d = digest(s); d.paths ||= new Set(s.structures.filter(b => BUILDS[b.type]?.path && !b.plan).map(b => Math.floor(b.x) * 1000 + Math.floor(b.y)));
  return d.paths.has(Math.floor(x) * 1000 + Math.floor(y));
}

// Dónde se guardan las cosas: el almacén o, si no hay, lo primero que se construyó.
export function campOf(s) {
  const d = digest(s);
  if (!d.camp) { let b = HOME; for (const type of ['chest', 'fire', 'shelter', 'bed', 'well', 'cot']) { const o = s.structures.find(b => b.type === type && !b.plan); if (o) { b = o; break; } } d.camp = spotOf(b); }
  return d.camp;
}
const spotOf = b => ({ x: b.x, y: b.y, reach: (SOLID[b.type] || 0) + 1 });
// La madera también se puede dejar en la leñera o en la pila de tablas que quede más cerca.
export const storeOf = (s, c, key) => (key === 'wood' ? near([campOf(s), ...readyBuilds(s, 'chest', 'logpile', 'plankpile').map(spotOf)], c) : campOf(s));

// ---------- Terreno ----------
const gap = (b, o) => { const [hx, hy] = halfOf(b); return Math.max(Math.abs(b.x - o.x) - hx, Math.abs(b.y - o.y) - hy); }; // cuadros libres entre una construcción y algo
export const nearBuild = (s, o, reach) => s.structures.some(b => gap(b, o) < (BUILDS[b.type]?.path ? Math.min(1, reach) : reach)); // un camino largo no debe dejar pelón el bosque
export const inCamp = (s, o) => nearBuild(s, o, CAMP_REACH) || gap(campOf(s), o) < CAMP_REACH;
const isPlant = r => r.type === 'berry' || r.type === 'grass';
// Despeja lo que creció en un lugar y aprovecha lo que tenía: los árboles dejan troncos en el suelo; lo demás se guarda. Los arbustos y la hierba no vuelven a salir.
export function fellAt(s, r) {
  if (r.amount < 0) return;
  if (r.type === 'tree') { if (r.amount) { setAmount(s, r, 0); fellTree(s, r); } return; }
  s.inventory[YIELD[r.type]] += YIELD[r.type] === 'stone' ? (r.amount > 0 ? sizeOf(r) : 0) : r.amount * (r.type === 'log' ? LOG_WOOD : 1); setAmount(s, r, isPlant(r) ? -1 : 0);
}
// Lo que se despeja al construir algo: lo que quede debajo o frente a una entrada, y los arbustos y la hierba de un cuadro alrededor, para que nada se encime.
export function* inTheWay(s, b) {
  const { path, edge } = BUILDS[b.type], open = b.type === 'door' || b.type === 'gate', out = open ? (alongX(b) ? [0, 1.1] : [1.1, 0]) : [0, 0], [hx, hy] = halfOf(b), free = path ? 0.3 : 1;
  for (const r of resourcesNear(s, b.x, b.y, 3)) if (isPlant(r) ? r.amount >= 0 && gap(b, r) < free : r.amount > 0) {
    const m = SOLID[r.type] * (edge ? 1 : 0.8); if (isPlant(r) || (Math.abs(r.x - b.x) < hx + m + out[0] && Math.abs(r.y - b.y) < hy + m + out[1])) yield r;
  }
}
export const tidy = (s, b) => { for (const r of inTheWay(s, b)) if (isPlant(r)) fellAt(s, r); };

// Todo lo construido cerca de un punto, agrupado por zonas para no revisar cientos de piezas cada vez.
export function* builtNear(s, x, y, reach) {
  const d = digest(s), far = reach + 1; if (!d.near) { d.near = new Map(); for (const b of s.structures) { const k = Math.floor(b.x / 4) * 100 + Math.floor(b.y / 4), l = d.near.get(k); if (l) l.push(b); else d.near.set(k, [b]); } }
  for (let i = Math.floor((x - far) / 4); i <= (x + far) / 4; i++) for (let j = Math.floor((y - far) / 4); j <= (y + far) / 4; j++) yield* d.near.get(i * 100 + j) || [];
}
// Devuelve el motivo por el que no se puede colocar, o null si se puede. Los árboles y piedras no estorban: se despejan al construir.
// but: construcciones que se van a quitar o mover. floors: pisos que se ponen al mismo tiempo, como 'x,y'.
export function cannotPlace(s, type, x, y, flip, { but = [], floors } = {}) {
  const o = { type, x, y, flip }, k = BUILDS[type], layer = layerOf(type), [hx, hy] = halfOf(o), wide = Math.max(hx, hy);
  if (s.structures.length - but.length >= MAX_BUILDS) return 'Ya no caben más construcciones.';
  if (x - hx < 1 || y - hy < 1 || x + hx > MAP - 1 || y + hy > MAP - 1) return 'Ahí termina el bosque.';
  if (waterAt(x, y).edge < wide + 0.2) return 'Muy cerca del agua.';
  const place = LANDMARKS.find(l => dist(l, o) < SOLID[l.type] + wide); if (place) return `Ahí está: ${place.name}.`;
  if (dockGap(x, y) < wide + 1.3) return 'Ahí está el puerto.';
  for (const b of builtNear(s, x, y, wide + 1)) {
    if (but.includes(b)) continue; const other = layerOf(b.type), out = k.out || BUILDS[b.type]?.out, name = BUILDS[b.type]?.name;
    if (other === layer ? (layer === 'edge' ? b.x === x && b.y === y : touches(b, o)) : (layer === 'edge' && other === 'thing') || (layer === 'thing' && other === 'edge') ? touches(b, o) : false) return `Ahí ya hay: ${name}.`;
    if (out && ((layer === 'ground' && other === 'thing') || (layer === 'thing' && other === 'ground')) && touches(b, o)) return layer === 'ground' ? `Ahí ya hay: ${name}.` : 'No va sobre piso ni camino.';
  }
  if (k.out && floors) for (let i = -hx + 0.5; i < hx; i++) for (let j = -hy + 0.5; j < hy; j++) if (floors.has(x + i + ',' + (y + j))) return 'No va sobre piso ni camino.';
  if (k.floor || k.roof) for (let i = -hx + 0.5; i < hx; i++) for (let j = -hy + 0.5; j < hy; j++) if (!floors?.has(x + i + ',' + (y + j)) && !floorAt(s, x + i, y + j)) return 'Va sobre piso de madera.';
  return null;
}
export function placePlan(s, type, x, y, flip) {
  const at = snap(type, x, y, flip), why = cannotPlace(s, type, at.x, at.y, flip);
  if (!why) addPlan(s, { type, ...at, flip });
  return why;
}
export function addPlan(s, { type, x, y, flip }) { // ya revisado: pone el plano y despeja el lugar
  const b = { type, x, y, ...(flip ? { flip: true } : {}), plan: { need: { ...BUILDS[type].cost }, work: BUILDS[type].work } };
  s.structures.push(b); for (const r of inTheWay(s, b)) fellAt(s, r);
  return b;
}
// Quita algo y devuelve sus materiales. Si no se puede, dice por qué.
export function removeBuild(s, b) {
  if (b.type === 'floor' && s.structures.some(o => (BUILDS[o.type]?.floor || o.type === 'roof') && touches(o, b))) return 'Primero quita lo que está encima.';
  for (const k in BUILDS[b.type].cost) s.inventory[k] += BUILDS[b.type].cost[k] - (b.plan?.need[k] || 0);
  unstamp(s, b); s.structures.splice(s.structures.indexOf(b), 1); rebuilt(s); return null;
}
export const needsLeft = plan => Object.entries(plan.need).filter(([, n]) => n > 0);
export function finishBuild(s, b) {
  delete b.plan; rebuilt(s);
  if (BUILDS[b.type].ground) return;
  for (const c of [s.player, ...s.twins, ...s.children]) if (!c.swim && !isFree(s, c.x, c.y)) Object.assign(c, freeSpot(s, c.x, c.y) || HOME); // que nadie quede dentro
  for (const o of s.items) if (!isFree(s, o.x, o.y, 0.1)) Object.assign(o, freeSpot(s, o.x, o.y, 0.1) || HOME);
  if (!BUILDS[b.type].edge) { s.news.push(`¡Listo! ${BUILDS[b.type].name}.`); cue(s, 'built', b); } // las paredes son muchas: no se avisa de cada una
}
export function workOn(s, b, amount) { b.plan.work -= amount; if (b.plan.work <= 0) finishBuild(s, b); }
function fill(s, b, key, n) { // pone material en un plano y devuelve lo que sobró
  const used = Math.min(n, b.plan.need[key] || 0); if (used) b.plan.need[key] -= used;
  if (!needsLeft(b.plan).length && !BUILDS[b.type].work) finishBuild(s, b);
  return n - used;
}

// ---------- Cargar y entregar ----------
export function putDown(s, c) { // suelta lo que lleva: los troncos quedan en el suelo; lo demás vuelve al almacén
  const l = c.carry; c.carry = null; if (!l) return;
  if (l.type !== 'log') { s.inventory[l.type] += l.n; return; }
  for (let i = 0; i < l.n; i++) dropLog(s, c.x + (i - (l.n - 1) / 2) * 0.5, c.y + 0.3);
}
function dropLog(s, x, y) { s.items.push({ type: 'log', ...(freeSpot(s, x, y, 0.1) || { x, y }) }); }
export function deliver(s, c, target) {
  const l = c.carry; if (!l) return;
  const key = l.type === 'log' ? 'wood' : l.type; let n = l.type === 'log' ? l.n * LOG_WOOD : l.n;
  if (target?.plan) for (const b of [target, ...plansOf(s).filter(b => b !== target && dist(b, target) < 6)]) if (n && b.plan) n = fill(s, b, key, n);
  s.inventory[key] += n; c.carry = null; cue(s, 'place', c);
}
// Otoosan entrega de una vez todo lo que piden los planos cercanos.
export function supplyNear(s, first) {
  const used = {};
  for (const b of [first, ...plansOf(s).filter(b => b !== first && dist(b, s.player) < 3)]) for (const [key, n] of b.plan ? needsLeft(b.plan) : []) {
    const give = Math.min(n, s.inventory[key]); if (!give) continue;
    s.inventory[key] -= give; used[key] = (used[key] || 0) + give; fill(s, b, key, give);
  }
  return Object.entries(used).map(([k, n]) => `${n} ${ITEM_NAMES[k]}`).join(' + ');
}
export const missingFor = (s, b) => needsLeft(b.plan).map(([k, n]) => `${n} ${ITEM_NAMES[k]}`).join(' + ');

export function fellTree(s, tree) {
  const n = sizeOf(tree), side = tree.x + tree.y > s.player.x + s.player.y ? 1 : -1;
  for (let i = 0; i < n; i++) dropLog(s, tree.x + (i + 0.6) * 0.6, tree.y - (i + 0.6) * 0.6 + 0.2 * side);
  s.falls.push({ x: tree.x, y: tree.y, look: tree.look, n, t: 0 }); cue(s, 'fall', tree);
  return n;
}
// Para guardar: lo que alguien lleva en brazos cuenta como guardado en el almacén.
export function settledInventory(s) {
  const inv = { ...s.inventory };
  for (const c of [s.player, ...s.twins, ...s.children]) if (c.carry) inv[c.carry.type === 'log' ? 'wood' : c.carry.type] += c.carry.n * (c.carry.type === 'log' ? LOG_WOOD : 1);
  return inv;
}

// ---------- Tareas de la familia ----------
export const workers = s => [...s.twins, ...s.children];
const onTheWay = (s, key) => workers(s).reduce((n, c) => { // material que ya va en camino a un plano
  if (!c.act?.toPlan) return n;
  if (c.carry) return (c.carry.type === 'log' ? 'wood' : c.carry.type) === key ? n + c.carry.n * (c.carry.type === 'log' ? LOG_WOOD : 1) : n;
  return c.act.key === key ? n + c.act.n : n;
}, 0);
export const near = (list, c) => list.reduce((best, o) => (!best || dist(o, c) < dist(best, c) ? o : best), null);
const planFor = (s, c, key) => near(plansOf(s).filter(b => b.plan.need[key] > 0), c);

export function haulAct(s, c) { // con las manos llenas: al plano que lo necesite o al almacén
  const key = c.carry.type === 'log' ? 'wood' : c.carry.type, b = planFor(s, c, key);
  if (b) return { kind: 'haul', toPlan: b, x: b.x, y: b.y, reach: girth(b) + 0.9, time: 0.4 };
  return { kind: 'haul', ...storeOf(s, c, key), time: 0.4 };
}
export function jobFor(s, c) {
  const child = isSmall(c), girl = isChild(c), camp = campOf(s), reach = child ? 14 : 45, plans = plansOf(s), strong = strengthOf(c);
  const ready = near(plans.filter(b => !needsLeft(b.plan).length), c);
  if (ready && !child) return { kind: 'build', target: ready, x: ready.x, y: ready.y, reach: girth(ready) + 0.8, time: 60 };
  if (girl) { const busy = shownFamily(s).find(o => o !== c && isChild(o) && lifting(o) && !mateOf(s, o) && dist(o, c) < 14); if (busy) return helpWith(busy); }
  const taken = new Set(workers(s).map(o => o.act?.item)), log = near(s.items.filter(o => !taken.has(o) && dist(o, camp) < reach), c);
  if (log && canLift(s, c)) return { kind: 'log', item: log, x: log.x, y: log.y, reach: 0.8, time: 0.6 };
  for (const key of ['wood', 'stone', 'fiber', 'rope', ...RARE]) {
    const left = plans.reduce((n, b) => n + (b.plan.need[key] || 0), 0) - onTheWay(s, key), n = Math.min(left, s.inventory[key], 1 + strong * 2);
    if (n > 0) return { kind: 'take', key, n, toPlan: planFor(s, c, key), ...camp, time: 0.5 };
  }
  return null;
}
// Las hijas cargan los troncos entre dos: una lo toma cuando ya llegó la otra. Tsuki y Yami pueden solas, y hasta con tres.
const lifting = c => c.act?.kind === 'log' || c.carry?.type === 'log';
export const mateOf = (s, c) => s.children.find(h => h.act?.kind === 'help' && h.act.follow === c) || null;
const helpWith = o => ({ kind: 'help', follow: o, reach: 1.15, time: 90 }), IDLE = ['play', 'observe', 'otoosan', 'rest', 'bench'];
const freeSister = (s, c) => near(shownFamily(s).filter(o => isChild(o) && o !== c && !o.carry && !o.task && !(o.dry > 0) && willHelp(o) && o.needs.energy > 25 && (!o.act || IDLE.includes(o.act.kind)) && dist(o, c) < 16), c);
export const canLift = (s, c) => !isChild(c) || !!mateOf(s, c) || !!freeSister(s, c);
export function callSister(s, c) { // le pide ayuda a la hermana que tenga libre más cerca
  if (!isChild(c) || c.act?.kind !== 'log' || mateOf(s, c)) return; const o = freeSister(s, c); if (o) { o.act = helpWith(c); o.route = null; }
}
// Termina un paso de una tarea y devuelve el siguiente, si lo hay.
export function nextStep(s, c) {
  const a = c.act;
  if (a.kind === 'haul') { deliver(s, c, a.toPlan); return null; }
  if (a.kind === 'log') {
    const pick = o => { const i = s.items.indexOf(o); if (i < 0) return 0; s.items.splice(i, 1); return 1; };
    let n = pick(a.item); if (!n) return null;
    if (!isChild(c)) for (const taken = new Set(workers(s).filter(o => o !== c).map(o => o.act?.item)); n < MAX_LOGS;) { const more = near(s.items.filter(o => !taken.has(o) && dist(o, c) < 3), c); if (!more) break; n += pick(more); }
    c.carry = { type: 'log', n };
  } else if (a.kind === 'take') {
    const n = Math.min(a.n, s.inventory[a.key]); if (!n) return null;
    s.inventory[a.key] -= n; c.carry = { type: a.key, n };
  }
  return haulAct(s, c);
}

// ---------- Beber y dormir ----------
export function drinkAct(s, c) {
  const w = nearestRiver(c.x, c.y), well = near(readyBuilds(s, 'well'), c);
  if (well && dist(well, c) < w.edge) return { kind: 'drink', x: well.x, y: well.y, reach: SOLID.well + 0.8, time: 2 };
  return { kind: 'drink', x: w.x, y: w.y, reach: w.w + 0.7, time: 2 };
}
export function bedAct(s, c, rng) {
  const spot = !c.locked && assignBeds(s).get(c.id);
  if (spot) return { kind: 'sleep', bed: spot.b, slot: spot.slot, x: spot.b.x, y: spot.b.y, reach: SOLID[spot.b.type] + 0.9, time: Infinity };
  const camp = campOf(s), turn = rng() * Math.PI * 2, far = 2.6 + rng() * 1.4, at = freeSpot(s, camp.x + Math.cos(turn) * far, camp.y + Math.sin(turn) * far) || c; // cerca, pero sin pegarse a la cama de nadie
  return { kind: 'sleep', x: at.x, y: at.y, reach: 0.7, time: Infinity };
}
