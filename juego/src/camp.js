// El campamento: momentos del día, pedidos de la familia, planos, troncos, almacén y tareas. Sin nada de pantalla.
import { PHASES, BUILDS, SOLID, BODY, HOME, NEKO, HELP_BOND, LOG_WOOD, CAMP_REACH, ITEM_NAMES, MAP } from './config.js';
import { dist, waterAt, nearestRiver, resourcesNear, radiusOf, isFree, freeSpot, unstamp, setAmount } from './world.js';

export const isChild = c => c.id.startsWith('child');
export const shownFamily = s => [...s.twins, ...s.children.slice(0, s.settings.visibleChildren)];
const strengthOf = c => (NEKO[c.id] || NEKO.child).strength;
export const addBond = (c, v) => { c.bond = Math.max(0, Math.min(100, c.bond + v)); };
export const willHelp = c => c.bond >= HELP_BOND;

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
  s.news.push(out.length ? `Faltó ${what} para ${out.length > 3 ? `${out.length} de la familia` : out.map(c => c.name).join(', ').replace(/, ([^,]*)$/, ' y $1')}.` : { water: 'Todas bebieron.', food: 'Todas comieron.', bed: 'Todas durmieron en su cama.' }[s.order.kind]);
}
export function updateOrder(s) {
  if (!s.order) return startOrder(s);
  if (s.order.phase !== phaseOf(s.minute).id) { closeOrder(s); startOrder(s); } else if (s.order.kind === 'bed') refreshBeds(s);
}
const refreshBeds = s => { const beds = assignBeds(s); s.order.left = shownFamily(s).filter(c => !beds.has(c.id)).map(c => c.id); };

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
export const sizeOf = type => BUILDS[type]?.size || 1;
export const snap = (type, x, y) => (sizeOf(type) === 2 ? { x: Math.round(x), y: Math.round(y) } : { x: Math.floor(x) + 0.5, y: Math.floor(y) + 0.5 });
export const floorAt = (s, x, y) => s.structures.find(b => b.type === 'floor' && Math.abs(b.x - x) <= 0.5 && Math.abs(b.y - y) <= 0.5);
export const plansOf = s => s.structures.filter(b => b.plan);
const touches = (b, type, x, y) => { const m = (sizeOf(b.type) + sizeOf(type)) / 2 - 0.01; return Math.abs(b.x - x) < m && Math.abs(b.y - y) < m; };

// Dónde se guardan las cosas: el almacén o, si no hay, lo primero que se construyó.
export function campOf(s) {
  const ready = s.structures.filter(b => !b.plan && b.type !== 'floor'), b = ready.find(b => b.type === 'chest') || ready.find(b => b.type === 'fire') || ready[0] || HOME;
  return { x: b.x, y: b.y, reach: (SOLID[b.type] || 0) + 1 };
}

// ---------- Terreno ----------
const gap = (b, o) => Math.max(Math.abs(b.x - o.x), Math.abs(b.y - o.y)) - sizeOf(b.type) / 2; // cuadros libres entre una construcción y algo
export const nearBuild = (s, o, reach) => s.structures.some(b => gap(b, o) < reach);
export const inCamp = (s, o) => nearBuild(s, o, CAMP_REACH) || gap(campOf(s), o) < CAMP_REACH;
// Quita para siempre un arbusto o una mata de hierba y guarda lo que tenía.
export function uproot(s, r) {
  const key = r.type === 'berry' ? 'berries' : 'fiber', n = r.amount; s.inventory[key] += n; setAmount(s, r, -1);
  return `Quitaste ${r.type === 'berry' ? 'el arbusto' : 'la hierba'}.${n ? ` +${n} ${ITEM_NAMES[key]}.` : ''}`;
}
export const plantAt = (s, x, y) => near([...resourcesNear(s, x, y, 1)].filter(r => (r.type === 'berry' || r.type === 'grass') && r.amount >= 0 && dist(r, { x, y }) < 0.9), { x, y });
// Deja libre un cuadro alrededor de cada construcción, para que nada se encime y quepa otra al lado.
export function tidy(s, b) { for (const r of resourcesNear(s, b.x, b.y, 3)) if ((r.type === 'berry' || r.type === 'grass') && r.amount >= 0 && gap(b, r) < 1) uproot(s, r); }

// Devuelve el motivo por el que no se puede colocar, o null si se puede.
export function cannotPlace(s, type, x, y) {
  const half = sizeOf(type) / 2;
  if (x - half < 1 || y - half < 1 || x + half > MAP - 1 || y + half > MAP - 1) return 'Ahí termina el bosque.';
  if (waterAt(x, y).edge < half + 0.2) return 'Muy cerca del agua.';
  for (const r of resourcesNear(s, x, y, 3)) if (r.type !== 'berry' && radiusOf(r) && Math.abs(r.x - x) < half + radiusOf(r) * 0.8 && Math.abs(r.y - y) < half + radiusOf(r) * 0.8) return 'Hay algo que estorba.';
  if (s.structures.some(b => touches(b, type, x, y) && (b.type === 'floor') === (type === 'floor'))) return 'Ese lugar ya está ocupado.';
  if (type === 'floor') return s.structures.some(b => !BUILDS[b.type]?.floor && touches(b, type, x, y)) ? 'Ese lugar ya está ocupado.' : null;
  if (BUILDS[type].floor) for (const i of half === 1 ? [-0.5, 0.5] : [0]) for (const j of half === 1 ? [-0.5, 0.5] : [0]) if (!floorAt(s, x + i, y + j)) return 'Va sobre piso de madera.';
  return isFree(s, x, y, SOLID[type], 'berry') ? null : 'Hay algo que estorba.';
}
export function placePlan(s, type, x, y) {
  const at = snap(type, x, y), why = cannotPlace(s, type, at.x, at.y);
  if (why) return why;
  const b = { type, ...at, plan: { need: { ...BUILDS[type].cost }, work: BUILDS[type].work } };
  s.structures.push(b); tidy(s, b);
  return null;
}
export function buildAt(s, x, y) { const hit = s.structures.filter(b => touches(b, 'floor', x, y)); return hit.find(b => b.type !== 'floor') || hit[0]; }
export function removeBuild(s, b) {
  if (b.type === 'floor' && s.structures.some(o => BUILDS[o.type]?.floor && touches(o, 'floor', b.x, b.y))) return 'Primero quita lo que está encima.';
  for (const k in BUILDS[b.type].cost) s.inventory[k] += BUILDS[b.type].cost[k] - (b.plan?.need[k] || 0);
  unstamp(s, b); s.structures.splice(s.structures.indexOf(b), 1);
  return `Quitaste: ${BUILDS[b.type].name}. Recuperaste los materiales.`;
}
export const needsLeft = plan => Object.entries(plan.need).filter(([, n]) => n > 0);
export function finishBuild(s, b) {
  delete b.plan;
  if (b.type === 'floor') return;
  for (const c of [s.player, ...s.twins, ...s.children]) if (!isFree(s, c.x, c.y)) Object.assign(c, freeSpot(s, c.x, c.y) || HOME); // que nadie quede dentro
  for (const o of s.items) if (!isFree(s, o.x, o.y, 0.1)) Object.assign(o, freeSpot(s, o.x, o.y, 0.1) || HOME);
  s.news.push(`¡Listo! ${BUILDS[b.type].name}.`);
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
  s.inventory[key] += n; c.carry = null;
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
  const n = { sapling: 1, dead: 2 }[tree.look] || 3, side = tree.x + tree.y > s.player.x + s.player.y ? 1 : -1;
  for (let i = 0; i < n; i++) dropLog(s, tree.x + (i + 0.6) * 0.6, tree.y - (i + 0.6) * 0.6 + 0.2 * side);
  s.falls.push({ x: tree.x, y: tree.y, look: tree.look, t: 0 });
  return n;
}
// Para guardar: lo que alguien lleva en brazos cuenta como guardado en el almacén.
export function settledInventory(s) {
  const inv = { ...s.inventory };
  for (const c of [s.player, ...s.twins, ...s.children]) if (c.carry) inv[c.carry.type === 'log' ? 'wood' : c.carry.type] += c.carry.n * (c.carry.type === 'log' ? LOG_WOOD : 1);
  return inv;
}

// ---------- Tareas de la familia ----------
const workers = s => [...s.twins, ...s.children];
const onTheWay = (s, key) => workers(s).reduce((n, c) => { // material que ya va en camino a un plano
  if (!c.act?.toPlan) return n;
  if (c.carry) return (c.carry.type === 'log' ? 'wood' : c.carry.type) === key ? n + c.carry.n * (c.carry.type === 'log' ? LOG_WOOD : 1) : n;
  return c.act.key === key ? n + c.act.n : n;
}, 0);
const near = (list, c) => list.reduce((best, o) => (!best || dist(o, c) < dist(best, c) ? o : best), null);
const planFor = (s, c, key) => near(plansOf(s).filter(b => b.plan.need[key] > 0), c);

export function haulAct(s, c) { // con las manos llenas: al plano que lo necesite o al almacén
  const key = c.carry.type === 'log' ? 'wood' : c.carry.type, b = key === 'berries' || key === 'water' ? null : planFor(s, c, key);
  if (b) return { kind: 'haul', toPlan: b, x: b.x, y: b.y, reach: sizeOf(b.type) / 2 + 0.9, time: 0.4 };
  return { kind: 'haul', ...campOf(s), time: 0.4 };
}
export function jobFor(s, c) {
  const child = isChild(c), camp = campOf(s), reach = child ? 14 : 45, plans = plansOf(s), strong = strengthOf(c);
  const ready = near(plans.filter(b => !needsLeft(b.plan).length), c);
  if (ready && !child) return { kind: 'build', target: ready, x: ready.x, y: ready.y, reach: sizeOf(ready.type) / 2 + 0.8, time: 60 };
  if (child) { const busy = s.children.find(o => o !== c && o.carry?.type === 'log' && !s.children.some(h => h.act?.follow === o) && dist(o, c) < 9); if (busy) return { kind: 'help', follow: busy, reach: 1.15, time: 60 }; }
  const taken = new Set(workers(s).map(o => o.act?.item)), log = near(s.items.filter(o => !taken.has(o) && dist(o, camp) < reach), c);
  if (log) return { kind: 'log', item: log, x: log.x, y: log.y, reach: 0.8, time: 0.6 };
  for (const key of ['wood', 'stone', 'fiber']) {
    const left = plans.reduce((n, b) => n + (b.plan.need[key] || 0), 0) - onTheWay(s, key), n = Math.min(left, s.inventory[key], 1 + strong * 2);
    if (n > 0) return { kind: 'take', key, n, toPlan: planFor(s, c, key), ...camp, time: 0.5 };
  }
  const mouths = shownFamily(s).length + 1, doing = kind => workers(s).some(o => o !== c && (o.act?.kind === kind || o.carry?.type === { pick: 'berries', fetch: 'water' }[kind]));
  if (s.inventory.berries < mouths * 2 && !doing('pick')) {
    const bush = near(s.resources.filter(r => r.type === 'berry' && r.amount > 0 && r.id !== c.avoid && dist(r, camp) < reach), c);
    if (bush) return { kind: 'pick', id: bush.id, x: bush.x, y: bush.y, reach: 1.2, time: 1.5 };
  }
  if (!child && s.inventory.water < mouths && !doing('fetch')) { const w = nearestRiver(c.x, c.y); return { kind: 'fetch', x: w.x, y: w.y, reach: w.w + 0.7, time: 1.5 }; }
  return null;
}
// Termina un paso de una tarea y devuelve el siguiente, si lo hay.
export function nextStep(s, c) {
  const a = c.act;
  if (a.kind === 'haul') { deliver(s, c, a.toPlan); return null; }
  if (a.kind === 'log') {
    const pick = o => { const i = s.items.indexOf(o); if (i < 0) return 0; s.items.splice(i, 1); return 1; };
    let n = pick(a.item); if (!n) return null;
    if (strengthOf(c) >= 2) { const taken = new Set(workers(s).map(o => o.act?.item)), more = near(s.items.filter(o => !taken.has(o) && dist(o, c) < 2.5), c); if (more) n += pick(more); }
    c.carry = { type: 'log', n };
  } else if (a.kind === 'take') {
    const n = Math.min(a.n, s.inventory[a.key]); if (!n) return null;
    s.inventory[a.key] -= n; c.carry = { type: a.key, n };
  } else if (a.kind === 'pick') {
    const r = s.resources.find(o => o.id === a.id), n = Math.min(3, r?.amount || 0); if (!n) return null;
    r.amount -= n; c.carry = { type: 'berries', n };
  } else if (a.kind === 'fetch') c.carry = { type: 'water', n: 3 };
  return haulAct(s, c);
}

// ---------- Lo que hacen por el pedido del momento ----------
export function orderAct(s, c) {
  if (!s.order?.left.includes(c.id) || c.dry > 0) return null;
  const child = isChild(c), camp = campOf(s), stock = { ...camp, time: 1.2 };
  if (s.order.kind === 'food') {
    if (s.inventory.berries > 0) return { kind: 'meal', ...stock };
    const bush = child ? null : near(s.resources.filter(r => r.type === 'berry' && r.amount > 0 && r.id !== c.avoid), c);
    return bush && { kind: 'eat', id: bush.id, x: bush.x, y: bush.y, reach: 1.2, time: 2 };
  }
  if (s.order.kind !== 'water') return null;
  const source = drinkAct(s, c), far = source.kind === 'drink' ? dist(source, c) - source.reach : 0;
  if (s.inventory.water > 0 && dist(camp, c) < far) return { kind: 'sip', ...stock };
  return child && far > 14 ? null : source; // las pequeñas no van solas tan lejos: hay que llevarlas o darles agua
}
export function drinkAct(s, c) {
  const w = nearestRiver(c.x, c.y), well = near(s.structures.filter(b => b.type === 'well' && !b.plan), c);
  if (well && dist(well, c) < w.edge) return { kind: 'drink', x: well.x, y: well.y, reach: SOLID.well + 0.8, time: 2 };
  return { kind: 'drink', x: w.x, y: w.y, reach: w.w + 0.7, time: 2 };
}
export function bedAct(s, c, rng) {
  const spot = assignBeds(s).get(c.id);
  if (spot) return { kind: 'sleep', bed: spot.b, slot: spot.slot, x: spot.b.x, y: spot.b.y, reach: SOLID[spot.b.type] + 0.9, time: Infinity };
  const camp = campOf(s), turn = rng() * Math.PI * 2, far = 2.6 + rng() * 1.4, at = freeSpot(s, camp.x + Math.cos(turn) * far, camp.y + Math.sin(turn) * far) || c; // cerca, pero sin pegarse a la cama de nadie
  return { kind: 'sleep', x: at.x, y: at.y, reach: 0.7, time: Infinity };
}
