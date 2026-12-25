// Reglas del juego: tiempo, necesidades, acciones y autonomía. Sin nada de pantalla.
import { MINUTES_PER_SECOND, WAKE_UP, RATES, REST_HOUR, OFFLINE_MAX_HOURS, OFFLINE_CAP, PLAYER_SPEED, NEKO, HOME, YIELD, SOLID,
  RECIPES, BUILDS, ITEM_NAMES, MAX_CHILDREN, MAX_MEMORIES, MAX_LOGS, REGROW } from './config.js';
import { SIGHTS, dist, nearestRiver, resourcesNear, radiusOf, setAmount, hash, findRoute, walk, freeSpot, screenToWorldDir } from './world.js';
import { newChild } from './state.js';
import { isChild, addBond, willHelp, isBedtime, startOrder, closeOrder, updateOrder, satisfy, assignBeds, sizeOf, phaseOf, inCamp, campOf, needsLeft, missingFor, workOn, putDown, deliver, supplyNear, fellTree,
  jobFor, nextStep, orderAct, drinkAct, bedAct } from './camp.js';

const clamp = v => Math.max(0, Math.min(100, v));
const add = (c, need, v) => { c.needs[need] = clamp(c.needs[need] + v); };
const traits = c => NEKO[c.id] || NEKO.child;
export const everyone = s => [s.player, ...s.twins, ...s.children];
export const isCritical = c => c.needs.hunger >= 90 || c.needs.thirst >= 90 || c.needs.energy <= 10;

export function advanceClock(s, minutes) {
  s.minute += minutes;
  while (s.minute >= 1440) {
    s.minute -= 1440; s.day++;
    for (const r of s.resources) {
      if (r.amount < 0) continue; // lo que se quitó no vuelve
      if (r.type === 'berry' || r.type === 'grass') r.amount = r.max;
      else if (r.type === 'tree' && r.amount === 0 && hash(r.x * 10, r.y * 10, s.day) < REGROW && !inCamp(s, r) && everyone(s).every(c => dist(c, r) > 3)) setAmount(s, r, r.max);
    }
  }
}

function restHours(s, hours, cap, energy) {
  for (const c of everyone(s)) {
    for (const k in REST_HOUR) if (k in c.needs && c.needs[k] < cap) c.needs[k] = Math.min(cap, c.needs[k] + hours * REST_HOUR[k]);
    add(c, 'energy', energy);
  }
}

export function applyOffline(s, now = Date.now()) {
  const hours = Math.max(0, Math.min(OFFLINE_MAX_HOURS, (now - s.lastSeen) / 3600000)), before = s.order;
  s.lastSeen = now;
  if (hours <= 0) return 0;
  const day = s.day, phase = s.order?.phase;
  advanceClock(s, hours * 60);
  restHours(s, hours, OFFLINE_CAP, hours * 5);
  startOrder(s); // el tiempo fuera no se cobra: el pedido del momento empieza de nuevo…
  if (day === s.day && phase === s.order.phase && hours < 0.05) s.order = before; // …salvo que solo cambiaras de aplicación un momento
  return hours;
}

// Dormir normal: avanza hasta las 08:00 y recupera energía. Nunca genera descendencia.
export function sleep(s) {
  const minutes = s.minute < WAKE_UP ? WAKE_UP - s.minute : 1440 - s.minute + WAKE_UP;
  updateOrder(s);
  if (s.order.kind !== 'bed') { closeOrder(s); s.minute = Math.max(s.minute, 1200); startOrder(s); }
  closeOrder(s);
  for (const c of everyone(s)) putDown(s, c);
  s.minute = WAKE_UP - minutes; if (s.minute < 0) s.minute += 1440;
  advanceClock(s, minutes);
  restHours(s, minutes / 60, 100, 100);
  for (const c of [...s.twins, ...s.children]) c.act = null;
  s.player.bed = null; startOrder(s);
}
// Ya acostado y de noche: toca pasar a la mañana siguiente. De día solo es una siesta.
export const fallsAsleep = s => !!s.player.bed && s.player.bed.time > 2 && phaseOf(s.minute).id === 'night';

// ---------- Acciones de Otoosan ----------
const SHORE = 1.2; // a esta distancia de la orilla se alcanza el agua
export function nearbyTarget(s) {
  const p = s.player; if (p.bed) return { kind: 'up', d: 0 };
  const plans = s.structures.filter(b => b.plan && dist(b, p) - sizeOf(b.type) / 2 < 1.5).sort((a, b) => dist(a, p) - dist(b, p));
  let item = null; for (const o of s.items) { const d = dist(o, p); if (d < 1.4 && (!item || d < item.d)) item = { kind: 'pickup', item: o, d }; }
  if (p.carry) { // con troncos al hombro: entregar, guardar, sumar otro o dejarlos
    const plan = plans.find(b => b.plan.need.wood > 0); if (plan) return { kind: 'give', plan, d: 0 };
    const camp = campOf(s); if (dist(camp, p) < camp.reach + 1) return { kind: 'store', d: 0 };
    return item && p.carry.n < MAX_LOGS ? item : { kind: 'putdown', d: 0 };
  }
  const plan = plans.find(b => !needsLeft(b.plan).length) || plans.find(b => needsLeft(b.plan).some(([k]) => s.inventory[k] > 0));
  if (plan) return { kind: needsLeft(plan.plan).length ? 'supply' : 'hammer', plan, d: 0 };
  let best = item;
  for (const r of resourcesNear(s, p.x, p.y, 3)) { if (r.amount <= 0) continue; const d = dist(r, p) - radiusOf(r); if (d < 1.5 && (!best || d < best.d)) best = { kind: r.type, r, d }; }
  if (!item) for (const b of s.structures) if (b.type === 'bed' && !b.plan) { const d = Math.max(0, Math.max(Math.abs(b.x - p.x), Math.abs(b.y - p.y)) - 1); if (d < 0.8 && (!best || d < best.d)) best = { kind: 'bed', bed: b, d }; }
  const w = Math.min(nearestRiver(p.x, p.y).edge, ...s.structures.filter(b => b.type === 'well' && !b.plan).map(b => dist(b, p) - SOLID.well));
  if (w < SHORE && (!best || w < best.d)) return { kind: 'water', d: w };
  return best || (plans[0] ? { kind: 'missing', plan: plans[0], d: 0 } : null);
}

export function gather(s) {
  const t = nearbyTarget(s), p = s.player;
  if (!t) return 'Acércate a un árbol, piedra, arbusto, hierba o al río.';
  if (t.kind === 'up') { p.bed = null; return 'Te levantaste.'; }
  if (t.kind === 'bed') { p.bed = { b: t.bed, time: 0 }; return phaseOf(s.minute).id === 'night' ? 'Buenas noches…' : 'Te acostaste a descansar. Muévete para levantarte.'; }
  if (t.kind === 'water') { s.inventory.water++; return 'Llenaste un recipiente con agua.'; }
  if (t.kind === 'pickup') { s.items.splice(s.items.indexOf(t.item), 1); p.carry = { type: 'log', n: (p.carry?.n || 0) + 1 }; return `Cargas ${p.carry.n} ${p.carry.n > 1 ? 'troncos' : 'tronco'}.`; }
  if (t.kind === 'putdown') { putDown(s, p); return 'Dejaste los troncos.'; }
  if (t.kind === 'store' || t.kind === 'give') { deliver(s, p, t.plan); return t.plan ? `Entregaste madera para: ${BUILDS[t.plan.type].name}.` : 'Guardaste la madera.'; }
  if (t.kind === 'supply') return `Pusiste ${supplyNear(s, t.plan)}.`;
  if (t.kind === 'missing') return `Falta: ${missingFor(s, t.plan)}.`;
  if (t.kind === 'hammer') { workOn(s, t.plan, 1); return t.plan.plan ? 'Martillas. Ya casi.' : `¡Listo! ${BUILDS[t.plan.type].name}.`; }
  const heavy = t.kind === 'tree' || YIELD[t.kind] === 'stone' || t.kind === 'log'; let helped = '', extra = 0;
  if (heavy) { // la fuerza nekomimi: si una gemela está cerca y de buenas, el trabajo rinde más
    const h = s.twins.filter(c => dist(c, p) < 3.5 && c.needs.energy > 25 && willHelp(c) && c.act?.kind !== 'rest' && c.act?.kind !== 'sleep').sort((a, b) => traits(b).strength - traits(a).strength)[0];
    if (h) { extra = traits(h).strength; add(h, 'energy', -1); add(h, 'social', -4); helped = ` ${h.name} te ayudó.`; }
  }
  if (t.kind === 'tree') {
    setAmount(s, t.r, Math.max(0, t.r.amount - 1 - extra));
    if (t.r.amount) return `Talas el árbol.${helped}`;
    const n = fellTree(s, t.r); return `¡Cayó! ${n > 1 ? `Hay ${n} troncos` : 'Hay un tronco'} en el suelo.${helped}`;
  }
  const key = YIELD[t.kind], n = (key === 'wood' ? 2 : 1) + extra;
  s.inventory[key] += n; setAmount(s, t.r, t.r.amount - 1);
  return `+${n} ${ITEM_NAMES[key]}.${helped}`;
}

export function eat(s, c) {
  if (s.inventory.berries < 1) return 'No tienes bayas. Búscalas en los arbustos.';
  if (c.needs.hunger < 3 && !(s.order?.kind === 'food' && s.order.left.includes(c.id))) return `${c.name} no tiene hambre.`;
  s.inventory.berries--; add(c, 'hunger', -25); satisfy(s, c, 'food');
  return c === s.player ? 'Comiste unas bayas.' : `Le diste bayas a ${c.name}.`;
}

export function drink(s, c) {
  if (c.needs.thirst < 3 && !(s.order?.kind === 'water' && s.order.left.includes(c.id))) return `${c.name} no tiene sed.`;
  if (c === s.player && (nearestRiver(c.x, c.y).edge < SHORE || s.structures.some(b => b.type === 'well' && !b.plan && dist(b, c) < SOLID.well + SHORE))) { add(c, 'thirst', -60); return 'Bebiste agua fresca.'; }
  if (s.inventory.water < 1) return 'No tienes agua. Llénala en el río.';
  s.inventory.water--; add(c, 'thirst', -40); satisfy(s, c, 'water');
  return c === s.player ? 'Bebiste agua.' : `${c.name} bebió agua.`;
}

export function care(s, chosen) {
  const c = chosen || [...s.twins, ...s.children].sort((a, b) => dist(a, s.player) - dist(b, s.player))[0];
  if (dist(c, s.player) > 3) return `Acércate a ${chosen ? c.name : 'alguien de la familia'}.`;
  if (c.needs.social > 5) addBond(c, 4);
  add(c, 'social', -22); add(c, 'fun', -8);
  c.memories.push('Momento cariñoso con Otoosan'); c.memories = c.memories.slice(-MAX_MEMORIES);
  return { tsuki: 'Tsuki se queda a tu lado, algo más relajada.', yami: 'Yami te abraza emocionada.' }[c.id] || `${c.name} sonríe contenta.`;
}

export const costText = id => Object.entries(RECIPES[id].cost).map(([k, n]) => `${n} ${ITEM_NAMES[k]}`).join(' + ');
export const canCraft = (s, id) => Object.entries(RECIPES[id].cost).every(([k, n]) => s.inventory[k] >= n);

export function craft(s, id) {
  if (!canCraft(s, id)) return `Faltan materiales: ${costText(id)}.`;
  s.inventory[id]++;
  for (const [k, n] of Object.entries(RECIPES[id].cost)) s.inventory[k] -= n;
  return RECIPES[id].done;
}

// Evento explícito de prueba. El evento definitivo se diseña en la fase de familia.
export function familyEvent(s, rng = Math.random) {
  if (s.children.length >= MAX_CHILDREN) return `La familia ya tiene ${MAX_CHILDREN} hijas, el máximo.`;
  const n = s.children.length + 1, at = freeSpot(s, s.player.x + 1, s.player.y, undefined, everyone(s)) || s.player;
  s.children.push(newChild(n, at.x, at.y, rng() < 0.5 ? 'lavender' : 'copper'));
  s.familyEventLog.push({ day: s.day, child_id: 'child_' + n, type: 'birth_event' });
  return '¡Una nueva integrante llegó a la familia!';
}

// ---------- Autonomía ----------
const LABEL = {
  drink: 'Va a beber', eat: 'Busca bayas', rest: 'Descansando', otoosan: 'Buscando a Otoosan',
  sister: 'Buscando a su hermana', explore: 'Explorando', observe: 'Observando el bosque', play: 'Jugando',
  meal: 'Va a comer al campamento', sip: 'Va por agua al campamento', sleep: 'Durmiendo', log: 'Va por un tronco', take: 'Va por materiales', pick: 'Recolecta bayas',
  fetch: 'Va por agua', build: 'Construyendo', help: 'Ayuda a cargar',
};
export const activity = c => (c.act ? (c.act.kind === 'haul' ? `Lleva ${c.carry?.type === 'log' ? (c.carry.n > 1 ? 'troncos' : 'un tronco') : ITEM_NAMES[c.carry?.type] || 'cosas'}` : c.act.kind === 'sleep' && !c.act.there ? 'Va a dormir' : c.act.place ? `De paseo: ${c.act.place}` : c.act.kind === 'otoosan' && c.act.there ? 'Con Otoosan' : c.act.kind === 'sister' && c.act.there ? 'Con su hermana' : LABEL[c.act.kind]) : 'Pensando');
export function mood(c) {
  const n = c.needs;
  return !willHelp(c) ? 'Molesta contigo' : n.thirst > 75 ? 'Sedienta' : n.hunger > 75 ? 'Hambrienta' : n.energy < 20 ? 'Cansada' : n.social > 75 ? 'Necesita compañía' : n.fun > 75 ? 'Aburrida' : 'Bien';
}

function urgentAct(s, c, level) {
  const n = c.needs;
  if (n.thirst > level && !(c.dry > 0)) return drinkAct(s, c);
  if (n.hunger > level) {
    let best = null;
    for (const r of s.resources) if (r.type === 'berry' && r.amount > 0 && r.id !== c.avoid && (!best || dist(r, c) < dist(best, c))) best = r;
    if (best) return { kind: 'eat', id: best.id, x: best.x, y: best.y, reach: 1.2, time: 2 };
  }
  return null;
}

function decide(s, c, rng) {
  const urgent = urgentAct(s, c, 60); if (urgent) return urgent;
  if (isBedtime(s)) return bedAct(s, c, rng);
  const wish = orderAct(s, c); if (wish) return wish;
  const n = c.needs, p = c.personality, child = isChild(c);
  if (willHelp(c) && n.energy > 30 && rng() < (child ? 0.5 : 0.7)) { const job = jobFor(s, c); if (job) return job; }
  if (n.energy < 25) return { kind: 'rest', x: c.x, y: c.y, reach: 9, time: 999 };
  const options = [
    ['otoosan', 0.15 + p.social * n.social / 50 + (child ? 0.5 : 0)],
    ['sister', child ? 0 : 0.1 + p.social * n.social / 90],
    [child ? 'play' : 'explore', 0.2 + p.creativity * n.fun / 90],
    ['observe', p.independence * 0.5],
    ['rest', n.energy < 50 ? 0.7 : 0.1], // de día también echan una siesta: son gatas
  ];
  let k = rng() * options.reduce((a, o) => a + o[1], 0), kind = options[0][0];
  for (const o of options) { kind = o[0]; if ((k -= o[1]) <= 0) break; }
  const time = 6 + rng() * 8;
  if (kind === 'otoosan') return { kind, follow: 'player', reach: 1.6 + rng() * 0.8, time: time + 6 };
  if (kind === 'sister') return { kind, follow: 'sister', reach: 1.2, time };
  if (kind === 'rest') return { kind, x: c.x, y: c.y, reach: 9, time: n.energy < 50 ? 999 : 12, nap: n.energy >= 50 };
  if (kind === 'observe') return { kind, x: c.x, y: c.y, reach: 9, time };
  if (kind === 'explore' && rng() < 0.3) { const v = SIGHTS[Math.floor(rng() * SIGHTS.length)]; return { kind, place: v.name, x: v.x, y: v.y, reach: 1.5, time: time + 4 }; }
  const home = child ? s.player : s.structures[0] || HOME, far = child ? 3 : 11;
  const at = freeSpot(s, home.x + (rng() * 2 - 1) * far, home.y + (rng() * 2 - 1) * far) || home;
  return { kind, x: at.x, y: at.y, reach: 0.5, time: time / 2 };
}

function finish(s, c) {
  const a = c.act;
  if (a.kind === 'drink') { add(c, 'thirst', -100); satisfy(s, c, 'water'); }
  if (a.kind === 'sip' && s.inventory.water > 0) { s.inventory.water--; add(c, 'thirst', -60); satisfy(s, c, 'water'); }
  if (a.kind === 'meal' && s.inventory.berries > 0) { s.inventory.berries--; add(c, 'hunger', -45); add(c, 'fun', -5); satisfy(s, c, 'food'); }
  if (['haul', 'log', 'take', 'pick', 'fetch'].includes(a.kind)) { c.act = nextStep(s, c); c.route = null; return; }
  if (a.kind === 'eat') { const r = s.resources.find(o => o.id === a.id); if (r?.amount > 0) { r.amount--; add(c, 'hunger', -45); satisfy(s, c, 'food'); } }
  c.act = null;
}

let routeBudget = 0; // como mucho una ruta larga por cuadro, para no provocar tirones

function giveUp(s, c) { // no hay camino o algo le estorba: cambia de plan un momento
  if (c.act.kind === 'eat' || c.act.kind === 'pick') c.avoid = c.act.id;
  if (['drink', 'sip', 'meal'].includes(c.act.kind)) c.dry = 6;
  putDown(s, c);
  c.act = { kind: 'observe', x: c.x, y: c.y, reach: 9, time: 2 }; c.route = null;
}

const asleep = c => c.act?.kind === 'sleep' && c.act.there;

// Se ejecuta unas 3 veces por segundo por personaje, no en cada cuadro.
function think(s, c, dt, rng) {
  c.dry = Math.max(0, (c.dry || 0) - dt);
  const kind = c.act?.kind, stop = () => { c.act = null; c.route = null; };
  if (kind && !['drink', 'eat', 'meal', 'sip'].includes(kind)) { const u = urgentAct(s, c, kind === 'rest' || kind === 'sleep' || c.carry ? 85 : 60); if (u) { putDown(s, c); c.act = u; c.route = null; } }
  if (kind === 'sleep' && c.act.kind === 'sleep' && (!isBedtime(s) || (c.act.bed ? !s.structures.includes(c.act.bed) : assignBeds(s).has(c.id)))) stop();
  else if (isBedtime(s) && c.act && !c.carry && !['sleep', 'drink', 'eat'].includes(c.act.kind)) stop();
  if (c.act?.kind === 'help' && !c.act.follow.carry) stop();
  if (c.act?.kind === 'build' && !c.act.target.plan) stop();
  if (!c.act) { c.act = decide(s, c, rng); c.route = null; }
  const a = c.act;
  if (a.follow) { const o = a.follow === 'player' ? s.player : a.follow === 'sister' ? s.twins.find(t => t !== c) : a.follow; a.x = o.x; a.y = o.y; }
  a.there = dist(a, c) <= a.reach + (a.there ? 0.8 : 0); // margen para no arrancar y parar sin cesar
  if (a.there) {
    c.route = null; a.time -= dt; a.stuck = 0;
    if (a.kind === 'rest') { add(c, 'energy', RATES.rest * dt); if (c.needs.energy >= 90 && !a.nap) a.time = 0; }
    if (a.kind === 'sleep') add(c, 'energy', RATES.rest * dt);
    if (a.kind === 'build') { workOn(s, a.target, dt * 0.5 * traits(c).strength); add(c, 'fun', -dt); c.face = { x: a.x - c.x, y: a.y - c.y }; }
    if (a.kind === 'otoosan' || a.kind === 'sister') add(c, 'social', -1.2 * dt);
    if (a.kind === 'explore' || a.kind === 'play' || a.kind === 'sister') add(c, 'fun', -2 * dt);
    if (a.time <= 0) finish(s, c);
    return;
  }
  a.trip = (a.trip || 0) + dt;
  a.stuck = a.from && dist(a.from, c) < 0.12 ? (a.stuck || 0) + dt : 0; a.from = { x: c.x, y: c.y };
  if (a.stuck > 2.5 || (a.trip > 90 && !a.follow)) return giveUp(s, c);
  if (!c.route || dist(c.route.to, a) > 1 || a.stuck > 1) {
    if (routeBudget <= 0) return;
    routeBudget--;
    let points = findRoute(s, c, a, a.reach);
    if (!points) { // sin camino: a la segunda prueba en línea recta, por si solo quedó rodeada por algo que construiste
      c.lost = (c.lost || 0) + 1;
      if (c.lost % 2) return giveUp(s, c);
      points = [{ x: a.x, y: a.y }];
    } else c.lost = 0;
    c.route = { to: { x: a.x, y: a.y }, points };
  }
}

function updateFamily(s, c, dt, rng) {
  const n = c.needs, t = traits(c);
  add(c, 'hunger', RATES.hunger * dt); add(c, 'thirst', RATES.thirst * dt); add(c, 'social', RATES.social * dt); add(c, 'fun', RATES.fun * dt);
  c.clock = (c.clock ?? rng() * 0.35) + dt; // desfase inicial: no piensan todas a la vez
  if (c.clock >= 0.35) { think(s, c, c.clock, rng); c.clock = 0; }
  const a = c.act; c.moving = false;
  if (!a || a.there || !c.route) { if (a?.kind !== 'rest' && a?.kind !== 'sleep') add(c, 'energy', -RATES.energyIdle * dt); return; }
  const left = dist(a, c); if (left <= a.reach) return;
  const points = c.route.points;
  while (points.length > 1 && dist(points[0], c) < 0.3) points.shift();
  const dx = points[0].x - c.x, dy = points[0].y - c.y, d = Math.hypot(dx, dy); if (d < 0.02) return;
  const run = (left > 5 || c.carry || a.kind === 'drink' || a.kind === 'eat') && !a.place && n.energy > 10; // de paseo no corre
  c.helper = c.carry?.type === 'log' && isChild(c) ? s.children.find(h => h.act?.kind === 'help' && h.act.follow === c && h.act.there) || null : null;
  const load = !c.carry ? 1 : isChild(c) && c.carry.type === 'log' ? (c.helper ? 0.7 : 0.4) : 0.7; // entre dos hermanas pesa menos
  const step = Math.min(d, (run ? t.run : a.place ? t.walk * 1.6 : t.walk) * load * dt), done = walk(s, c, dx / d, dy / d, step);
  c.moving = done > step * 0.2; c.face = { x: dx, y: dy };
  add(c, 'energy', -RATES.energyMove * t.tire * dt);
}

// Las que no caben en pantalla existen solo como datos: necesidades sin movimiento ni decisiones.
function updateHidden(c, dt) {
  for (const k of ['hunger', 'thirst']) if (c.needs[k] < 60) add(c, k, RATES[k] * dt);
}

export function tick(s, input, dt, rng = Math.random) {
  const p = s.player, dir = screenToWorldDir(input.x, input.y);
  routeBudget = 1;
  advanceClock(s, dt * MINUTES_PER_SECOND);
  updateOrder(s); s.falls = s.falls.filter(f => (f.t += dt) < 0.9);
  p.moving = false;
  if (p.bed && (dir.m || !s.structures.includes(p.bed.b))) p.bed = null;
  if (p.bed) { p.bed.time += dt; add(p, 'energy', 2 * dt); }
  if (dir.m) {
    const step = PLAYER_SPEED * dir.m * (isCritical(p) ? 0.6 : 1) * (1 - 0.08 * (p.carry?.n || 0)) * dt;
    p.moving = walk(s, p, dir.x, dir.y, step) > step * 0.2; p.face = dir;
  }
  add(p, 'hunger', RATES.hunger * dt); add(p, 'thirst', RATES.thirst * dt);
  add(p, 'energy', -(p.moving ? RATES.energyMove : RATES.energyIdle) * dt);
  const shown = s.children.slice(0, s.settings.visibleChildren), family = [...s.twins, ...shown];
  for (const c of family) updateFamily(s, c, dt, rng);
  for (const c of s.children.slice(shown.length)) updateHidden(c, dt);
  for (let i = 0; i < family.length; i++) { // espacio personal: que no se encimen
    const a = family[i];
    for (const b of [p, ...family.slice(i + 1)]) {
      const d = dist(a, b), room = asleep(a) || asleep(b) ? 0.7 : 1;
      if (d >= room || d < 1e-3) continue;
      const k = Math.min(1.2 * dt, (room - d) / 2), x = (a.x - b.x) / d, y = (a.y - b.y) / d;
      walk(s, a, x, y, k); if (b !== p) walk(s, b, -x, -y, k); // a Otoosan nadie lo empuja
    }
  }
}
