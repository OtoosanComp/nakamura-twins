// Reglas del juego: tiempo, necesidades, acciones y autonomía. Sin nada de pantalla.
import { MINUTES_PER_SECOND, WAKE_UP, RATES, REST_HOUR, OFFLINE_MAX_HOURS, OFFLINE_CAP, PLAYER_SPEED, NEKO, SOLID, HOME, YIELD,
  RECIPES, ITEM_NAMES, MAX_CHILDREN, MAX_MEMORIES } from './config.js';
import { SIGHTS, nearestRiver, resourcesNear, radiusOf, clearSolid, findRoute, walk, freeSpot, screenToWorldDir } from './world.js';
import { newChild } from './state.js';

const clamp = v => Math.max(0, Math.min(100, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const add = (c, need, v) => { c.needs[need] = clamp(c.needs[need] + v); };
const traits = c => NEKO[c.id] || NEKO.child;
export const everyone = s => [s.player, ...s.twins, ...s.children];
export const isCritical = c => c.needs.hunger >= 90 || c.needs.thirst >= 90 || c.needs.energy <= 10;

export function advanceClock(s, minutes) {
  s.minute += minutes;
  while (s.minute >= 1440) {
    s.minute -= 1440; s.day++;
    for (const r of s.resources) if (r.type === 'berry' || r.type === 'grass') r.amount = r.max; // rebrotan cada día
  }
}

function restHours(s, hours, cap, energy) {
  for (const c of everyone(s)) {
    for (const k in REST_HOUR) if (k in c.needs && c.needs[k] < cap) c.needs[k] = Math.min(cap, c.needs[k] + hours * REST_HOUR[k]);
    add(c, 'energy', energy);
  }
}

export function applyOffline(s, now = Date.now()) {
  const hours = Math.max(0, Math.min(OFFLINE_MAX_HOURS, (now - s.lastSeen) / 3600000));
  s.lastSeen = now;
  if (hours <= 0) return 0;
  advanceClock(s, hours * 60);
  restHours(s, hours, OFFLINE_CAP, hours * 5);
  return hours;
}

// Dormir normal: avanza hasta las 08:00 y recupera energía. Nunca genera descendencia.
export function sleep(s) {
  const minutes = s.minute < WAKE_UP ? WAKE_UP - s.minute : 1440 - s.minute + WAKE_UP;
  advanceClock(s, minutes);
  restHours(s, minutes / 60, 100, 100);
  for (const c of [...s.twins, ...s.children]) c.act = null;
}

// ---------- Acciones de Otoosan ----------
const SHORE = 1.2; // a esta distancia de la orilla se alcanza el agua
export function nearbyTarget(s) {
  const p = s.player; let best = null;
  for (const r of resourcesNear(s, p.x, p.y, 3)) { if (r.amount <= 0) continue; const d = dist(r, p) - radiusOf(r); if (d < 1.5 && (!best || d < best.d)) best = { kind: r.type, r, d }; }
  const w = nearestRiver(p.x, p.y).edge;
  return w < SHORE && (!best || w < best.d) ? { kind: 'water', d: w } : best;
}

export function gather(s) {
  const t = nearbyTarget(s);
  if (!t) return 'Acércate a un árbol, piedra, arbusto, hierba o al río.';
  if (t.kind === 'water') { s.inventory.water++; return 'Llenaste un recipiente con agua.'; }
  const key = YIELD[t.kind], heavy = key === 'wood' || key === 'stone';
  let n = key === 'wood' ? 2 : 1, helped = '';
  if (heavy) { // la fuerza nekomimi: si una gemela está cerca, carga más
    const h = s.twins.filter(c => dist(c, s.player) < 3.5 && c.needs.energy > 25 && c.act?.kind !== 'rest').sort((a, b) => traits(b).strength - traits(a).strength)[0];
    if (h) { n += traits(h).strength; add(h, 'energy', -1); add(h, 'social', -4); helped = ` ${h.name} te ayudó a cargar.`; }
  }
  s.inventory[key] += n; if (--t.r.amount === 0) clearSolid(s, t.r);
  return `+${n} ${ITEM_NAMES[key]}.${helped}`;
}

export function eat(s, c) {
  if (s.inventory.berries < 1) return 'No tienes bayas. Búscalas en los arbustos.';
  if (c.needs.hunger < 3) return `${c.name} no tiene hambre.`;
  s.inventory.berries--; add(c, 'hunger', -25);
  return c === s.player ? 'Comiste unas bayas.' : `Le diste bayas a ${c.name}.`;
}

export function drink(s, c) {
  if (c.needs.thirst < 3) return `${c.name} no tiene sed.`;
  if (c === s.player && nearestRiver(c.x, c.y).edge < SHORE) { add(c, 'thirst', -60); return 'Bebiste agua del río.'; }
  if (s.inventory.water < 1) return 'No tienes agua. Llénala en el río.';
  s.inventory.water--; add(c, 'thirst', -40);
  return c === s.player ? 'Bebiste agua.' : `${c.name} bebió agua.`;
}

export function care(s) {
  const c = [...s.twins, ...s.children].sort((a, b) => dist(a, s.player) - dist(b, s.player))[0];
  if (dist(c, s.player) > 3) return 'Acércate a alguien de la familia.';
  add(c, 'social', -22); add(c, 'fun', -8);
  c.memories.push('Momento cariñoso con Otoosan'); c.memories = c.memories.slice(-MAX_MEMORIES);
  return { tsuki: 'Tsuki se queda a tu lado, algo más relajada.', yami: 'Yami te abraza emocionada.' }[c.id] || `${c.name} sonríe contenta.`;
}

export const costText = id => Object.entries(RECIPES[id].cost).map(([k, n]) => `${n} ${ITEM_NAMES[k]}`).join(' + ');
export const canCraft = (s, id) => Object.entries(RECIPES[id].cost).every(([k, n]) => s.inventory[k] >= n);

export function craft(s, id) {
  if (!canCraft(s, id)) return `Faltan materiales: ${costText(id)}.`;
  if (SOLID[id]) {
    const spot = freeSpot(s, s.player.x + 1, s.player.y + 1, SOLID[id] + 0.1, everyone(s));
    if (!spot) return 'Aquí no hay espacio. Busca un claro.';
    s.structures.push({ type: id, ...spot });
  } else s.inventory[id]++;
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
  drink: 'Va al río a beber', eat: 'Busca bayas', rest: 'Descansando', otoosan: 'Buscando a Otoosan',
  sister: 'Buscando a su hermana', explore: 'Explorando', observe: 'Observando el bosque', play: 'Jugando',
};
export const activity = c => (c.act ? (c.act.place ? `De paseo: ${c.act.place}` : c.act.kind === 'otoosan' && c.act.there ? 'Con Otoosan' : c.act.kind === 'sister' && c.act.there ? 'Con su hermana' : LABEL[c.act.kind]) : 'Pensando');
export function mood(c) {
  const n = c.needs;
  return n.thirst > 75 ? 'Sedienta' : n.hunger > 75 ? 'Hambrienta' : n.energy < 20 ? 'Cansada' : n.social > 75 ? 'Necesita compañía' : n.fun > 75 ? 'Aburrida' : 'Bien';
}

function urgentAct(s, c, level) {
  const n = c.needs;
  if (n.thirst > level && !(c.dry > 0)) { const w = nearestRiver(c.x, c.y); return { kind: 'drink', x: w.x, y: w.y, reach: w.w + 0.7, time: 2 }; }
  if (n.hunger > level) {
    let best = null;
    for (const r of s.resources) if (r.type === 'berry' && r.amount > 0 && r.id !== c.avoid && (!best || dist(r, c) < dist(best, c))) best = r;
    if (best) return { kind: 'eat', id: best.id, x: best.x, y: best.y, reach: 1.2, time: 2 };
  }
  return null;
}

function decide(s, c, rng) {
  const urgent = urgentAct(s, c, 60); if (urgent) return urgent;
  const n = c.needs, p = c.personality, child = c.id.startsWith('child');
  if (n.energy < 25) return { kind: 'rest', x: c.x, y: c.y, reach: 9, time: 999 };
  const options = [
    ['otoosan', 0.15 + p.social * n.social / 50 + (child ? 0.5 : 0)],
    ['sister', child ? 0 : 0.1 + p.social * n.social / 90],
    [child ? 'play' : 'explore', 0.2 + p.creativity * n.fun / 90],
    ['observe', p.independence * 0.5],
    ['rest', n.energy < 50 ? 0.7 : 0],
  ];
  let k = rng() * options.reduce((a, o) => a + o[1], 0), kind = options[0][0];
  for (const o of options) { kind = o[0]; if ((k -= o[1]) <= 0) break; }
  const time = 6 + rng() * 8;
  if (kind === 'otoosan') return { kind, follow: 'player', reach: 1.6 + rng() * 0.8, time: time + 6 };
  if (kind === 'sister') return { kind, follow: 'sister', reach: 1.2, time };
  if (kind === 'rest') return { kind, x: c.x, y: c.y, reach: 9, time: 999 };
  if (kind === 'observe') return { kind, x: c.x, y: c.y, reach: 9, time };
  if (kind === 'explore' && rng() < 0.3) { const v = SIGHTS[Math.floor(rng() * SIGHTS.length)]; return { kind, place: v.name, x: v.x, y: v.y, reach: 1.5, time: time + 4 }; }
  const home = child ? s.player : s.structures[0] || HOME, far = child ? 3 : 11;
  const at = freeSpot(s, home.x + (rng() * 2 - 1) * far, home.y + (rng() * 2 - 1) * far) || home;
  return { kind, x: at.x, y: at.y, reach: 0.5, time: time / 2 };
}

function finish(s, c) {
  const a = c.act;
  if (a.kind === 'drink') add(c, 'thirst', -100);
  if (a.kind === 'eat') { const r = s.resources.find(o => o.id === a.id); if (r?.amount > 0) { r.amount--; add(c, 'hunger', -45); } }
  c.act = null;
}

let routeBudget = 0; // como mucho una ruta larga por cuadro, para no provocar tirones

function giveUp(c) { // no hay camino o algo le estorba: cambia de plan un momento
  if (c.act.kind === 'eat') c.avoid = c.act.id;
  if (c.act.kind === 'drink') c.dry = 6;
  c.act = { kind: 'observe', x: c.x, y: c.y, reach: 9, time: 2 }; c.route = null;
}

// Se ejecuta unas 3 veces por segundo por personaje, no en cada cuadro.
function think(s, c, dt, rng) {
  c.dry = Math.max(0, (c.dry || 0) - dt);
  const calm = c.act && c.act.kind !== 'drink' && c.act.kind !== 'eat';
  if (calm) { const u = urgentAct(s, c, c.act.kind === 'rest' ? 85 : 60); if (u) { c.act = u; c.route = null; } }
  if (!c.act) { c.act = decide(s, c, rng); c.route = null; }
  const a = c.act;
  if (a.follow) { const o = a.follow === 'player' ? s.player : s.twins.find(t => t !== c); a.x = o.x; a.y = o.y; }
  a.there = dist(a, c) <= a.reach + (a.there ? 0.8 : 0); // margen para no arrancar y parar sin cesar
  if (a.there) {
    c.route = null; a.time -= dt; a.stuck = 0;
    if (a.kind === 'rest') { add(c, 'energy', RATES.rest * dt); if (c.needs.energy >= 90) a.time = 0; }
    if (a.kind === 'otoosan' || a.kind === 'sister') add(c, 'social', -1.2 * dt);
    if (a.kind === 'explore' || a.kind === 'play' || a.kind === 'sister') add(c, 'fun', -2 * dt);
    if (a.time <= 0) finish(s, c);
    return;
  }
  a.trip = (a.trip || 0) + dt;
  a.stuck = a.from && dist(a.from, c) < 0.12 ? (a.stuck || 0) + dt : 0; a.from = { x: c.x, y: c.y };
  if (a.stuck > 2.5 || (a.trip > 90 && !a.follow)) return giveUp(c);
  if (!c.route || dist(c.route.to, a) > 1 || a.stuck > 1) {
    if (routeBudget <= 0) return;
    routeBudget--;
    let points = findRoute(s, c, a, a.reach);
    if (!points) { // sin camino: a la segunda prueba en línea recta, por si solo quedó rodeada por algo que construiste
      c.lost = (c.lost || 0) + 1;
      if (c.lost % 2) return giveUp(c);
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
  if (!a || a.there || !c.route) { if (a?.kind !== 'rest') add(c, 'energy', -RATES.energyIdle * dt); return; }
  const left = dist(a, c); if (left <= a.reach) return;
  const points = c.route.points;
  while (points.length > 1 && dist(points[0], c) < 0.3) points.shift();
  const dx = points[0].x - c.x, dy = points[0].y - c.y, d = Math.hypot(dx, dy); if (d < 0.02) return;
  const run = (left > 5 || a.kind === 'drink' || a.kind === 'eat') && !a.place && n.energy > 10; // de paseo no corre
  const step = Math.min(d, (run ? t.run : a.place ? t.walk * 1.6 : t.walk) * dt), done = walk(s, c, dx / d, dy / d, step);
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
  p.moving = false;
  if (dir.m) {
    const step = PLAYER_SPEED * dir.m * (isCritical(p) ? 0.6 : 1) * dt;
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
      const d = dist(a, b), room = 1;
      if (d >= room || d < 1e-3) continue;
      const k = Math.min(1.2 * dt, (room - d) / 2), x = (a.x - b.x) / d, y = (a.y - b.y) / d;
      walk(s, a, x, y, k); if (b !== p) walk(s, b, -x, -y, k); // a Otoosan nadie lo empuja
    }
  }
}
