// Reglas del juego: tiempo, necesidades, acciones y autonomía. Sin nada de pantalla.
import { MINUTES_PER_SECOND, WAKE_UP, RATES, REST_HOUR, OFFLINE_MAX_HOURS, OFFLINE_CAP, PLAYER_SPEED, BOOTS, YIELD, SOLID, GROW_DAYS,
  RECIPES, BUILDS, FOOD, ITEM_NAMES, MAX_CHILDREN, TWIN_ODDS, MAX_LOGS, STRETCH, LOG_PACE, REGROW, PATH_SPEED, MUSHROOM_ODDS } from './config.js';
import { SIGHTS, DOCK, onDock, dockGap, dist, nearestRiver, resourcesNear, radiusOf, setAmount, sizeOf, blowOf, hash, findRoute, walk, walled, follow, core, freeSpot, screenToWorldDir } from './world.js';
import { newChild, pickNature } from './state.js';
import { randomName } from './names.js';
import { updatePlay, updateScene, stopPlay, endScene, goAway, delight, remember } from './bond.js';
import { hasSeat, sitDown, benchAct, updateSeat } from './bench.js';
import { updateDuo, endDuo } from './duo.js';
import { byLake, enterLake, leaveLake, dryOff, swimPlayer, updateSwim, wantsSwim, swimAct, alone, swimmerNear, spray } from './swim.js';
import { updateDoors } from './doors.js';
import { taskAct, tally } from './tasks.js';
import { morning, keepGoing, windUp, updateTune, owns } from './finds.js';
import { SEATS } from './bench.js';
import { updateTrader, updateNiji, shopOpen, outside, portNote, chat } from './trader.js';
import { updateCalendar, fullMoon } from './calendar.js';
import { raining, weatherNow } from './weather.js';
import { speak, updateTalk } from './talk.js';
import { cue, isChild, traits, natureOf, add, addBond, willHelp, isBedtime, startOrder, closeOrder, updateOrder, satisfy, assignBeds, girth, halfOf, layerOf, pathAt, phaseOf, inCamp, campOf, storeOf, needsLeft, missingFor, workOn, putDown, deliver, supplyNear, fellTree, mateOf, callSister,
  jobFor, haulAct, nextStep, drinkAct, bedAct } from './camp.js';
import { CHORES, choreFor, endChore, orderAct, bestFood, foodLeft, mealSpot, fills, dine, serve, plotNeeds, tendPlot, growPlots, soak, castLine, reel, updateFishing, beastDay, feed, lead, voiceOfBeast, collect, strike, updateAnimals, maybeFox, foxVisit, checkGoals, honeycomb } from './farm.js';

export const everyone = s => [s.player, ...s.twins, ...s.children];
export const isCritical = c => c.needs.hunger >= 90 || c.needs.thirst >= 90 || c.needs.energy <= 10;

export function advanceClock(s, minutes, rng = Math.random) {
  s.minute += minutes;
  while (s.minute >= 1440) {
    s.minute -= 1440; s.day++; growPlots(s); beastDay(s, rng); for (const c of [...s.twins, ...s.children]) c.today = {};
    for (const b of s.structures) if (b.type === 'startree' && !b.plan) for (const c of [...s.twins, ...s.children]) addBond(c, 2); // el árbol de estrellas las alegra cada mañana
    morning(s);
    for (const c of s.children) if (!c.grown && s.day - c.born >= GROW_DAYS) { c.grown = true; c.cheer = 1.1; remember(c, 'Ya es joven'); s.news.push(`¡${c.name} creció! Ya es una joven.`); }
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
export function sleep(s, rng = Math.random) {
  stopPlay(s); endScene(s); endDuo(s); dryOff(s); foxVisit(s, rng); s.voice.busy = 0;
  const minutes = s.minute < WAKE_UP ? WAKE_UP - s.minute : 1440 - s.minute + WAKE_UP;
  updateOrder(s);
  if (s.order.kind !== 'bed') { closeOrder(s); s.minute = Math.max(s.minute, 1200); startOrder(s); }
  updateCalendar(s); s.niji = s.tune = null; // que la Noche de los faroles cuente aunque te acuestes temprano
  closeOrder(s);
  for (const c of everyone(s)) { putDown(s, c); c.task = null; } for (const c of s.twins) c.stiff = true;
  s.minute = WAKE_UP - minutes; if (s.minute < 0) s.minute += 1440;
  advanceClock(s, minutes, rng);
  restHours(s, minutes / 60, 100, 100);
  for (const c of [...s.twins, ...s.children]) c.act = null;
  s.fx = []; s.player.bed = s.player.fishing = null; startOrder(s); updateTrader(s, rng); updateCalendar(s);
}
// Ya acostado y de noche: toca pasar a la mañana siguiente. De día solo es una siesta.
export const fallsAsleep = s => !!s.player.bed && !s.scene && s.player.bed.time > 2 && phaseOf(s.minute).id === 'night';

// ---------- Acciones de Otoosan ----------
const SHORE = 1.2; // a esta distancia de la orilla se alcanza el agua
const TRIP = 70; // hasta dónde salen de paseo
// Lo que Otoosan puede hacer donde está, de lo más útil a lo menos.
export function nearbyTargets(s) {
  const p = s.player; if (s.play) return [{ kind: 'tug', d: 0 }, { kind: 'endplay', d: 0 }]; if (p.swim) { const c = swimmerNear(s); return [...(c ? [{ kind: 'spray', c, d: 0 }] : []), { kind: 'ashore', d: 0 }]; } if (p.bed) return [{ kind: 'up', d: 0 }]; if (p.seat) return [{ kind: 'stand', d: 0 }]; if (p.fishing) return [{ kind: 'reel', d: 0 }];
  const plans = s.structures.filter(b => b.plan && dist(b, p) - girth(b) < 1.5 && !(layerOf(b.type) === 'thing' && walled(s, p, b))).sort((a, b) => dist(a, p) - dist(b, p));
  let item = null; for (const o of s.items) { const d = dist(o, p); if (d < 1.4 && (!item || d < item.d) && !walled(s, p, o)) item = { kind: 'pickup', item: o, d }; }
  if (p.carry) { // con troncos al hombro: entregar, guardar, sumar otro o dejarlos
    const plan = plans.find(b => b.plan.need.wood > 0); if (plan) return [{ kind: 'give', plan, d: 0 }];
    const store = storeOf(s, p, 'wood'); if (dist(store, p) < store.reach + 1) return [{ kind: 'store', d: 0 }];
    return [item && p.carry.n < MAX_LOGS ? item : { kind: 'putdown', d: 0 }];
  }
  const out = item ? [item] : [], see = (d, reach, t, at) => { if (d < reach && !(at && walled(s, p, at))) out.push({ ...t, d }); }; // at: dónde está, para no alcanzarlo a través de una pared
  for (const r of resourcesNear(s, p.x, p.y, 3)) if (r.amount > 0) see(dist(r, p) - radiusOf(r), 1.5, { kind: r.type, r }, r);
  for (const b of s.structures) if (!b.plan) {
    if (Math.abs(b.x - p.x) > 3 || Math.abs(b.y - p.y) > 3) continue;
    const [hx, hy] = halfOf(b), d = Math.max(0, Math.abs(b.x - p.x) - hx, Math.abs(b.y - p.y) - hy), side = { x: Math.max(b.x - hx, Math.min(b.x + hx, p.x)), y: Math.max(b.y - hy, Math.min(b.y + hy, p.y)) };
    if (b.type === 'bed' && !item) see(d, 0.8, { kind: 'bed', bed: b }, b);
    if (b.type === 'garden' && plotNeeds(b)) see(d, 0.9, { kind: 'plot', plot: b, want: plotNeeds(b) }, side);
    if (SEATS[b.type] && hasSeat(s, b)) see(d + 0.3, 1.2, { kind: 'sit', bench: b }, b); if (b.type === 'musicbox' && !s.tune) see(d, 1.1, { kind: 'wind', box: b }, b);
    if (b.type === 'fire') see(d, 1.1, { kind: 'cook', fire: b }, b);
    if (b.type === 'well') see(dist(b, p) - SOLID.well, SHORE, { kind: 'water', well: b }, b);
  }
  if (outside(s) && dist(s.niji, p) < 1.9) out.push({ kind: 'chat', d: -9 }); const pier = dockGap(p.x, p.y) < 1.3; // d negativa: va primero, aunque el agua esté más cerca
  if (pier && dist(DOCK.head, p) < 2) out.push(shopOpen(s) ? { kind: 'trade', d: -9 } : { kind: 'port', d: 9 }); else if (pier && dist(DOCK.shore, p) < 1.6) out.push({ kind: 'port', d: 9 });
  for (const a of s.animals) if (Math.abs(a.x - p.x) < 2.5 && a.kind !== 'fox') {
    const d = dist(a, p) - 0.4;
    if (a.tame && a.ready) see(d, 1.4, { kind: 'collect', animal: a }, a);
    if ('trust' in a) see(d + 0.01, 1.4, { kind: a.tame ? 'lead' : isGame(a) ? 'hunt' : 'feed', animal: a }, a);
  }
  const w = nearestRiver(p.x, p.y).edge; if (byLake(p) && !onDock(p.x, p.y)) see(w + (s.inventory.rod ? -0.005 : 0.005), SHORE, { kind: 'swim' }); if (s.inventory.rod) see(w - 0.01, SHORE, { kind: 'cast' }); see(w, SHORE, { kind: 'water' });
  out.sort((a, b) => a.d - b.d);
  const plan = plans.find(b => !needsLeft(b.plan).length) || plans.find(b => needsLeft(b.plan).some(([k]) => s.inventory[k] > 0));
  if (plan) out.unshift({ kind: needsLeft(plan.plan).length ? 'supply' : 'hammer', plan, d: 0 }); else if (plans[0]) out.push({ kind: 'missing', plan: plans[0], d: 0 });
  return out.filter((t, i) => out.findIndex(o => o.kind === t.kind) === i);
}
export const nearbyTarget = s => nearbyTargets(s)[0] || null;
const isGame = a => ['rabbit', 'deer', 'boar'].includes(a.kind);
// La fuerza nekomimi: si una gemela está cerca y de buenas, el trabajo rinde más.
function helper(s, reach = 3.5) {
  const h = s.twins.filter(c => dist(c, s.player) < reach && c.needs.energy > 25 && willHelp(c) && c.act?.kind !== 'rest' && c.act?.kind !== 'sleep').sort((a, b) => traits(b).strength - traits(a).strength)[0];
  if (h) { add(h, 'energy', -1); add(h, 'social', -4); }
  return h;
}

export function gather(s, t = nearbyTarget(s), rng = Math.random) {
  const p = s.player;
  if (!t) return 'Acércate a un árbol, piedra, arbusto, hierba o al río.';
  p.idle = 0;
  const at = t.r || t.item || t.plot || t.animal || t.plan; if (at) { const c = core(at, p.x, p.y); p.face = { x: c.x - p.x, y: c.y - p.y }; }
  const swing = kind => { p.swing = { kind, t: 0 }; };
  if (t.kind === 'up') { p.bed = null; return 'Te levantaste.'; } if (t.kind === 'sit') return sitDown(s, t.bench); if (t.kind === 'stand') { p.seat = null; return ''; }
  if (t.kind === 'swim') return enterLake(s, p); if (t.kind === 'ashore') return leaveLake(s, p); if (t.kind === 'spray') return spray(s, t.c, rng);
  if (t.kind === 'bed') { p.bed = { b: t.bed, time: 0 }; cue(s, 'flop', t.bed, { wait: 0.45 }); return phaseOf(s.minute).id === 'night' ? 'Buenas noches…' : 'Te acostaste a descansar. Muévete para levantarte.'; }
  if (t.kind === 'wind') return windUp(s, t.box); if (t.kind === 'cast') return castLine(s, rng);
  if (t.kind === 'reel') return reel(s, rng);
  if (t.kind === 'cook') return 'Elige qué cocinar.'; if (t.kind === 'trade') return 'Elige qué cambiar.'; if (t.kind === 'port') return portNote(s); if (t.kind === 'chat') return chat(s, rng);
  if (t.kind === 'water') { swing('pick'); cue(s, 'water', p); s.inventory.water++; return 'Llenaste un recipiente con agua.'; }
  if (t.kind === 'pickup') { swing('pick'); cue(s, 'place', p); s.items.splice(s.items.indexOf(t.item), 1); p.carry = { type: 'log', n: (p.carry?.n || 0) + 1 }; return `Cargas ${p.carry.n} ${p.carry.n > 1 ? 'troncos' : 'tronco'}.`; }
  if (t.kind === 'putdown') { putDown(s, p); cue(s, 'place', p); return 'Dejaste los troncos.'; }
  if (t.kind === 'store' || t.kind === 'give') { deliver(s, p, t.plan); return t.plan ? `Entregaste madera para: ${BUILDS[t.plan.type].name}.` : 'Guardaste la madera.'; }
  if (t.kind === 'supply') { swing('pick'); cue(s, 'place', p); return `Pusiste ${supplyNear(s, t.plan)}.`; }
  if (t.kind === 'missing') { cue(s, 'no'); return `Falta: ${missingFor(s, t.plan)}.`; }
  if (t.kind === 'hammer') { swing('hammer'); cue(s, 'hammer', t.plan); workOn(s, t.plan, 1); return t.plan.plan ? 'Martillas. Ya casi.' : `¡Listo! ${BUILDS[t.plan.type].name}.`; }
  if (t.kind === 'plot') { swing(t.want === 'sow' ? 'hoe' : 'pick'); return tendPlot(s, t.plot); }
  if (t.kind === 'feed') { swing('pick'); return feed(s, t.animal); }
  if (t.kind === 'lead') return lead(s, t.animal);
  if (t.kind === 'collect') { swing('pick'); cue(s, voiceOfBeast(t.animal), t.animal); const [k, n] = collect(s, t.animal); s.inventory[k] += n; return `+${n} ${ITEM_NAMES[k]}.`; }
  if (t.kind === 'hunt') {
    swing('axe'); const h = helper(s, 6), n = strike(s, t.animal, 1 + (h ? traits(h).strength : 0)); s.inventory.meat += n; const with_ = h ? ` ${h.name} te ayudó.` : '';
    return n ? `Conseguiste ${n} de carne. Ásala en la fogata.${with_}` : `¡Se escapó! Acércate despacio, sin correr.${with_}`;
  }
  const heavy = t.kind === 'tree' || YIELD[t.kind] === 'stone' || t.kind === 'log'; swing(YIELD[t.kind] === 'stone' ? 'mine' : heavy ? 'axe' : 'pick'); cue(s, YIELD[t.kind] === 'stone' ? 'mine' : heavy ? 'chop' : 'pick', t.r);
  const h = heavy && helper(s), extra = h ? traits(h).strength : 0, blow = t.r ? blowOf(t.r) + extra : 0, helped = h ? ` ${h.name} te ayudó.` : '';
  if (t.kind === 'tree') {
    setAmount(s, t.r, Math.max(0, t.r.amount - blow)); if (t.r.amount) return `Talas ${sizeOf(t.r) >= 4 ? 'un árbol grande' : 'el árbol'}.${helped}`;
    const n = fellTree(s, t.r); return `¡Cayó! ${n > 1 ? `Hay ${n} troncos` : 'Hay un tronco'} en el suelo.${helped}${honeycomb(s, rng) ? ' 🍯 ¡Y había un panal! +1 miel.' : ''}`;
  }
  if (YIELD[t.kind] === 'stone') { // la roca se rompe al final y suelta todo junto, según su tamaño
    const hot = owns(s, 'starpick') ? 1 : 0; setAmount(s, t.r, Math.max(0, t.r.amount - blow * (1 + hot))); if (t.r.amount) return `Picas ${sizeOf(t.r) >= 4 ? 'una roca grande' : 'la piedra'}.${helped}`;
    const n = sizeOf(t.r) + hot; s.inventory.stone += n; s.puffs.push({ x: t.r.x, y: t.r.y, t: 0 }); return `¡Se rompió! +${n} ${ITEM_NAMES.stone}.${helped}`;
  }
  const key = YIELD[t.kind], n = (key === 'wood' ? 2 : 1) + extra, seed = t.kind === 'grass' && rng() < 0.35, shroom = t.kind === 'log' && rng() < MUSHROOM_ODDS;
  s.inventory[key] += n; setAmount(s, t.r, t.r.amount - 1); if (seed) s.inventory.seeds++; if (shroom) s.inventory.mushroom++;
  return `+${n} ${ITEM_NAMES[key]}${seed ? ' y una semilla' : ''}${shroom ? ' y un hongo' : ''}.${helped}`;
}

const asked = (s, c, kind) => s.order?.kind === kind && s.order.left.includes(c.id);
export function eat(s, c) {
  const wants = asked(s, c, 'food'), k = bestFood(s, c, wants);
  if (!k) return ['fish', 'meat', 'egg'].some(k => s.inventory[k]) ? 'Lo que tienes está crudo. Cocínalo en la fogata.' : 'No tienes comida. Busca bayas en los arbustos.';
  if (c.needs.hunger < 3 && !wants) return `${c.name} no tiene hambre.`;
  serve(s, c, k); satisfy(s, c, 'food'); cue(s, 'eat', c); if (c !== s.player) speak(s, c, 'thanks');
  return c === s.player ? `Comiste ${FOOD[k].name}. ${fills(k)}.` : `Le diste ${FOOD[k].name} a ${c.name}.${k === 'grill' ? ' ¡Le encanta!' : ''}`;
}
export function drink(s, c) {
  if (c.needs.thirst < 3 && !asked(s, c, 'water')) return `${c.name} no tiene sed.`;
  if (c === s.player && (nearestRiver(c.x, c.y).edge < SHORE || s.structures.some(b => b.type === 'well' && !b.plan && dist(b, c) < SOLID.well + SHORE))) { add(c, 'thirst', -60); cue(s, 'drink', c); return 'Bebiste agua fresca.'; }
  if (s.inventory.water < 1) return 'No tienes agua. Llénala en el río.';
  s.inventory.water--; add(c, 'thirst', -40); satisfy(s, c, 'water'); cue(s, 'drink', c); if (c !== s.player) speak(s, c, 'thanks');
  return c === s.player ? 'Bebiste agua.' : `${c.name} bebió agua.`;
}

export const costText = id => Object.entries(RECIPES[id].cost).map(([k, n]) => `${n} ${ITEM_NAMES[k]}`).join(' + ');
export const canCraft = (s, id) => Object.entries(RECIPES[id].cost).every(([k, n]) => s.inventory[k] >= n);

export function craft(s, id) {
  if (RECIPES[id].once && s.inventory[id]) return 'Ya tienes una.';
  if (!canCraft(s, id)) return `Faltan materiales: ${costText(id)}.`;
  s.inventory[id]++; cue(s, 'place');
  for (const [k, n] of Object.entries(RECIPES[id].cost)) s.inventory[k] -= n;
  return RECIPES[id].done;
}

// Llega una hija. Solo ocurre si se elige durante los mimos en la cama; dormir nunca la trae. Se parece a su mamá.
export function familyEvent(s, rng = Math.random, mother = null) {
  if (s.children.length >= MAX_CHILDREN) return null;
  const n = s.children.length + 1, at = freeSpot(s, s.player.x + 1, s.player.y, undefined, everyone(s)) || s.player;
  const c = newChild(n, at.x, at.y, mother ? mother.hair : rng() < 0.5 ? 'lavender' : 'copper', s.day, pickNature(s, rng)); c.name = randomName(s, rng); s.children.push(c);
  s.familyEventLog.push({ day: s.day, child_id: c.id, type: 'birth_event', ...(mother ? { mother: mother.id } : {}) });
  return c;
}
// Quiénes llegan esta vez: casi siempre una; a veces, gemelas.
export function births(s, mother, rng = Math.random) {
  const twins = rng() < TWIN_ODDS && s.children.length + 1 < MAX_CHILDREN, kids = [familyEvent(s, rng, mother)].filter(Boolean); if (!twins || !kids.length) return kids;
  const [a] = kids, b = familyEvent(s, rng, mother); remember(a, `Nació junto con su gemela ${b.name}`); remember(b, `Nació junto con su gemela ${a.name}`); return [a, b];
}

// ---------- Autonomía ----------
const LABEL = {
  bench: 'Va a sentarse', dance: 'Bailando', drink: 'Va a beber', eat: 'Busca bayas', rest: 'Descansando', otoosan: 'Buscando a Otoosan',
  sister: 'Buscando a su hermana', explore: 'Explorando', observe: 'Observando el bosque', stretch: 'Se estira', play: 'Jugando',
  meal: 'Va a comer al campamento', sip: 'Va por agua al campamento', sleep: 'Durmiendo', log: 'Va por un tronco', take: 'Va por materiales', pick: 'Recolecta bayas',
  fetch: 'Va por agua', build: 'Construyendo', help: 'Ayuda a cargar', harvest: 'Cosechando', wet: 'Riega el huerto', sow: 'Sembrando', cook: 'Cocinando', fish: 'Pescando', collect: 'Atiende a los animales', chop: 'Talando', mine: 'Picando piedra', hunt: 'De cacería', toy: 'Persigue la pluma', duo: 'Contigo', cuddle: 'Contigo', swim: 'Nadando en el lago',
  stroll: 'Estira las piernas', sit: 'Descansa junto al lago', look: 'Mira el lago', wave: 'Te saluda', aboard: 'En su balsa', home: 'Vuelve a su tienda', // Niji
};
export const activity = c => (c.act ? (c.act.kind === 'haul' ? `Lleva ${c.carry?.type === 'log' ? (c.carry.n > 1 ? 'troncos' : 'un tronco') : ITEM_NAMES[c.carry?.type] || 'cosas'}` : c.act.kite ? 'Persigue el papalote' : c.act.kind === 'log' && c.act.wait ? 'Espera a su hermana' : c.act.kind === 'bench' && c.act.there ? SEATS[c.act.bench.type].on : c.act.kind === 'sleep' && !c.act.there ? 'Va a dormir' : c.act.kind === 'swim' && !c.swim ? 'Va a nadar' : c.act.place ? `De paseo: ${c.act.place}` : c.act.kind === 'otoosan' && c.act.there ? 'Con Otoosan' : c.act.kind === 'sister' && c.act.there ? 'Con su hermana' : LABEL[c.act.kind]) : 'Pensando');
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
    if (foodLeft(s) > 0 && !(c.dry > 0) && (!best || dist(campOf(s), c) < dist(best, c) * 2)) return { kind: 'meal', ...mealSpot(s, c), time: 1.4 }; // si hay en el almacén, mejor que ir de arbusto en arbusto
    if (best) return { kind: 'eat', id: best.id, x: best.x, y: best.y, reach: 1.2, time: 2 };
  }
  return null;
}

// Tsuki y Yami se estiran como gatas: al despertar, al salir del lago y a ratos.
const stretch = c => ({ kind: 'stretch', x: c.x, y: c.y, reach: 9, time: STRETCH });
function decide(s, c, rng) {
  const urgent = urgentAct(s, c, 60); if (urgent) return urgent; if (c.stiff) { c.stiff = false; if (!s.scene && !c.bed && !c.carry && !isBedtime(s)) return stretch(c); }
  if (s.scene) return goAway(s, c, rng); // mientras hay mimos, las demás andan por su lado
  if (isBedtime(s)) { c.task = null; return bedAct(s, c, rng); }
  const wish = orderAct(s, c, drinkAct); if (wish) return wish; const task = taskAct(s, c, rng); if (task) return task;
  const n = c.needs, p = c.personality, child = isChild(c), like = natureOf(c); if (!child && wantsSwim(s, c, rng)) return swimAct(s, c, rng);
  if (willHelp(c) && n.energy > 30 && rng() < (child ? (like?.work ?? 0.5) + (c.grown ? 0.15 : 0) : 0.7)) { const job = jobFor(s, c) || choreFor(s, c, rng); if (job) return job; }
  if (n.energy < 25) return { kind: 'rest', x: c.x, y: c.y, reach: 9, time: 999 };
  const options = [
    ['otoosan', 0.15 + p.social * n.social / 50 + (child ? 0.5 : 0)],
    ['sister', child ? 0 : 0.1 + p.social * n.social / 90],
    [child ? 'play' : 'explore', 0.2 + p.creativity * n.fun / 90],
    ['observe', p.independence * 0.5], ['stretch', child ? 0 : byLake(c, 4.5) ? 0.5 : 0.12], ['bench', s.player.seat ? 0.9 : n.energy < 85 ? 0.3 : 0.12],
    ['rest', n.energy < 50 ? 0.7 : like?.nap || 0.1], // de día también echan una siesta: son gatas
  ];
  let k = rng() * options.reduce((a, o) => a + o[1], 0), kind = options[0][0];
  for (const o of options) { kind = o[0]; if ((k -= o[1]) <= 0) break; }
  if (kind === 'stretch') return stretch(c); const time = 6 + rng() * 8; if (kind === 'bench') { const a = benchAct(s, c, rng); if (a) return a; kind = 'observe'; }
  if (kind === 'otoosan') return { kind, follow: 'player', reach: 1.6 + rng() * 0.8, time: time + 6 };
  if (kind === 'sister') return { kind, follow: 'sister', reach: 1.2, time };
  if (kind === 'rest') return { kind, x: c.x, y: c.y, reach: 9, time: n.energy < 50 ? 999 : 12, nap: n.energy >= 50 };
  if (kind === 'observe') return { kind, x: c.x, y: c.y, reach: 9, time };
  const trips = kind === 'explore' && rng() < 0.3 ? SIGHTS.filter(v => dist(v, campOf(s)) < TRIP) : []; if (trips.length) { const v = trips[Math.floor(rng() * trips.length)]; return { kind, place: v.name, x: v.x, y: v.y, reach: 1.5, time: time + 4 }; }
  const home = child ? s.player.swim?.shore || s.player : campOf(s), far = child ? like?.far || 3 : 11;
  const at = freeSpot(s, home.x + (rng() * 2 - 1) * far, home.y + (rng() * 2 - 1) * far) || home;
  return { kind, x: at.x, y: at.y, reach: 0.5, time: time / 2 };
}

function finish(s, c, rng) {
  const a = c.act;
  if (a.kind === 'drink') { add(c, 'thirst', -100); satisfy(s, c, 'water'); }
  if (a.kind === 'sip' && s.inventory.water > 0) { s.inventory.water--; add(c, 'thirst', -60); satisfy(s, c, 'water'); }
  if (a.kind === 'meal') { if (foodLeft(s) > 0) { dine(s, c); add(c, 'fun', a.table ? -12 : -5); if (a.table) addBond(c, 1); satisfy(s, c, 'food'); } }
  if (['haul', 'log', 'take'].includes(a.kind)) { if (a.kind === 'haul') tally(c); c.act = nextStep(s, c); c.route = null; return; }
  if (CHORES.includes(a.kind)) { endChore(s, c, a, rng); c.act = c.carry ? haulAct(s, c) : null; c.route = null; return; }
  if (a.place && !isChild(c) && alone(s, c, rng)) { c.act = swimAct(s, c, rng); c.route = null; return; }
  if (a.kind === 'eat') { const r = s.resources.find(o => o.id === a.id); if (r?.amount > 0) { add(c, 'hunger', -FOOD.berries.hunger * r.amount); r.amount = 0; satisfy(s, c, 'food'); } }
  c.act = null;
}

let routeBudget = 0; // como mucho una ruta larga por cuadro, para no provocar tirones

function giveUp(s, c) { // no hay camino o algo le estorba: cambia de plan un momento
  if (['eat', 'pick', 'chop', 'mine'].includes(c.act.kind)) c.avoid = c.act.id;
  if (['drink', 'sip', 'meal'].includes(c.act.kind)) c.dry = 6;
  if (c.act.bed) c.locked = 60; // no hay por dónde llegar a su cama: esta vez duerme afuera
  putDown(s, c);
  c.act = { kind: 'observe', x: c.x, y: c.y, reach: 9, time: 2 }; c.route = null;
}

const asleep = c => c.act?.kind === 'sleep' && c.act.there;

// Se ejecuta unas 3 veces por segundo por personaje, no en cada cuadro.
function think(s, c, dt, rng) {
  c.dry = Math.max(0, (c.dry || 0) - dt); c.locked = Math.max(0, (c.locked || 0) - dt);
  const kind = c.act?.kind; if (!isChild(c) && ((kind === 'sleep' || (kind === 'rest' && c.act.t > 6)) && c.act.there)) c.stiff = true; // al despertar se va a estirar
  const stop = () => { c.act = null; c.route = null; }, late = isBedtime(s) && !s.scene;
  if (kind && !['cuddle', 'drink', 'eat', 'meal', 'sip'].includes(kind)) { const u = urgentAct(s, c, kind === 'rest' || kind === 'sleep' || c.carry ? 85 : 60); if (u) { putDown(s, c); c.act = u; c.route = null; } }
  if (kind === 'sleep' && c.act.kind === 'sleep' && ((!isBedtime(s) && !s.scene) || (c.act.bed ? !s.structures.includes(c.act.bed) : !c.locked && assignBeds(s).has(c.id)))) stop();
  else if (late && c.act && !c.carry && !['sleep', 'drink', 'eat'].includes(c.act.kind)) stop();
  if ((c.act?.kind === 'help' && !(c.act.follow.carry || c.act.follow.act?.kind === 'log')) || (c.act?.bench && !s.structures.includes(c.act.bench))) stop();
  if ((c.act?.kind === 'build' && !c.act.target.plan) || c.act?.r?.amount <= 0) stop();
  if ((c.act?.animal && !s.animals.includes(c.act.animal)) || (c.act?.plot && !s.structures.includes(c.act.plot))) stop();
  if (!c.act) { c.act = decide(s, c, rng); c.route = null; callSister(s, c); }
  const a = c.act;
  if (a.follow) { const o = a.follow === 'player' ? s.player.swim?.shore || s.player : a.follow === 'sister' ? s.twins.find(t => t !== c) : a.follow; a.x = o.x; a.y = o.y; }
  const was = a.there; a.there = dist(a, c) <= a.reach + (a.there ? 0.8 : 0) && !((a.x !== c.x || a.y !== c.y) && walled(s, c, a)); // margen para no arrancar y parar sin cesar; a través de una pared no cuenta
  if (a.there && !was && a.kind === 'otoosan' && c.bond >= 60) { c.cheer = 1.4; delight(s, c, c.bond >= 85 && rng() < 0.4); } // se alegra de verte
  if (a.there && !was && a.bed) cue(s, 'flop', a.bed, { wait: 0.45 }); // cae en la cama
  if (a.there) {
    if (a.kind === 'log' && isChild(c) && !mateOf(s, c)?.act.there) { a.wait = (a.wait || 0) + dt; c.route = null; callSister(s, c); if (a.wait > 12) giveUp(s, c); return; } // un tronco entre dos: espera a su hermana
    c.route = null; a.time -= dt; a.stuck = 0; if (a.kind === 'bench') add(c, 'energy', RATES.rest * SEATS[a.bench.type].rest * dt); if (a.kind === 'dance') { const b = s.tune?.b; if (!b) { c.act = null; return; } c.face = { x: b.x - c.x, y: b.y - c.y }; }
    if (a.kind === 'stretch' && !a.said) { a.said = true; speak(s, c, 'stretch', { phrase: 0 }); add(c, 'fun', -6); }
    if (a.kind === 'rest') { a.t = (a.t || 0) + dt; add(c, 'energy', RATES.rest * dt); if (c.needs.energy >= 90 && !a.nap) a.time = 0; }
    if (a.kind === 'sleep') add(c, 'energy', RATES.rest * dt);
    if (a.kind === 'build') { cue(s, 'hammer', c); workOn(s, a.target, dt * 0.5 * traits(c).strength); if (!a.target.plan && !BUILDS[a.target.type].edge) speak(s, c, 'built', { phrase: 0.5 }); add(c, 'fun', -dt); }
    if ((a.kind === 'chop' || a.kind === 'mine') && (a.beat = !a.beat)) cue(s, a.kind, c);
    if (a.kind === 'build' || CHORES.includes(a.kind)) c.face = { x: a.x - c.x, y: a.y - c.y };
    if (a.kind === 'otoosan' || a.kind === 'sister') add(c, 'social', -1.2 * dt);
    if (a.kind === 'explore' || a.kind === 'play' || a.kind === 'sister') add(c, 'fun', -2 * dt);
    if (a.time <= 0) finish(s, c, rng);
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
  c.cheer = Math.max(0, (c.cheer || 0) - dt); if (c.swim || c.act?.kind === 'toy' || c.act?.kind === 'duo') return; // jugando, contigo o en el agua: la mueven updatePlay, updateDuo y updateSwim
  c.clock = (c.clock ?? rng() * 0.35) + dt; // desfase inicial: no piensan todas a la vez
  if (c.clock >= 0.35) { think(s, c, c.clock, rng); c.clock = 0; }
  const a = c.act; c.moving = false;
  if (!a || a.there || !c.route) { if (a?.kind !== 'rest' && a?.kind !== 'sleep') add(c, 'energy', -RATES.energyIdle * dt); return; }
  const left = dist(a, c); if (left <= a.reach && !walled(s, c, a)) return;
  const run = (left > (c.task?.kind === 'follow' ? 2.2 : 5) || c.carry || a.kind === 'drink' || a.kind === 'eat' || a.kind === 'hunt' || a.kind === 'cuddle' || a.kind === 'help') && !a.place && n.energy > 10; // de paseo no corre
  const pair = c.carry?.type === 'log' && isChild(c), mate = pair && mateOf(s, c); c.helper = mate && mate.act.there ? mate : null;
  const load = !c.carry || (!isChild(c) && c.carry.type === 'log') ? 1 : pair ? (c.helper ? 0.75 : 0) : 0.7; // a las gemelas los troncos no les pesan; las hijas, si se quedan solas con uno, se paran
  follow(s, c, c.route.points, (run ? t.run : a.place ? t.walk * 1.6 : t.walk) * load * (pathAt(s, c.x, c.y) ? PATH_SPEED : 1) * dt);
  if (!fullMoon(s.day)) add(c, 'energy', -RATES.energyMove * t.tire * dt); // con luna llena no se cansan
}

// Las que no caben en pantalla existen solo como datos: necesidades sin movimiento ni decisiones.
function updateHidden(c, dt) {
  for (const k of ['hunger', 'thirst']) if (c.needs[k] < 60) add(c, k, RATES[k] * dt);
}

const seated = c => !!c.seat || (c.act?.kind === 'bench' && c.act.there);
function updateSky(s) { // cuando empieza a llover: se riega el huerto y se avisa una vez
  const w = weatherNow(s); if (raining(s)) soak(s); if (w.k <= 0.3 || s.diary.sky === s.day) return; s.diary.sky = s.day;
  s.news.push(w.kind === 'rain' ? `🌧️ Empezó a llover: ${s.structures.some(b => b.crop) ? 'hoy el huerto se riega solo y' : 'con lluvia,'} los peces pican más rápido.` : '❄️ Empezó a nevar.');
}
export const FLOAT = 1.7; // segundos que flota un corazón
export function tick(s, input, dt, rng = Math.random) {
  const p = s.player, dir = screenToWorldDir(input.x, input.y);
  routeBudget = 1;
  advanceClock(s, dt * MINUTES_PER_SECOND, rng);
  if (!s.scene) updateOrder(s); // durante los mimos, los pedidos esperan
  s.falls = s.falls.filter(f => (f.t += dt) < 0.9); s.puffs = s.puffs.filter(f => (f.t += dt) < 0.6); s.fx = s.fx.filter(f => (f.t += dt) < (f.life || FLOAT));
  p.moving = false; p.idle = dir.m || p.bed || p.seat || p.fishing || p.carry || p.swim || p.suit ? 0 : (p.idle || 0) + dt;
  if (dir.m) p.seat = null; updateSeat(s, dt);
  if (p.swing && ((p.swing.t += dt) > 0.5 || dir.m)) p.swing = null;
  if (dir.m) p.fishing = null; updateFishing(s, dt); maybeFox(s, dt, rng);
  s.clock = (s.clock || 0) + dt; if (s.clock > 1.5) { s.clock = 0; checkGoals(s); updateTrader(s, rng); updateCalendar(s); updateSky(s); }
  if (p.bed && (dir.m || !s.structures.includes(p.bed.b))) p.bed = null;
  if (p.bed) { p.bed.time += dt; if (!s.scene) add(p, 'energy', 2 * dt); } // los mimos no son descanso
  if (p.swim) swimPlayer(s, dir, dt);
  else if (dir.m) {
    const step = PLAYER_SPEED * (owns(s, 'windboots') ? BOOTS : 1) * dir.m * (isCritical(p) ? 0.6 : 1) * LOG_PACE[p.carry?.n || 0] * (pathAt(s, p.x, p.y) ? PATH_SPEED : 1) * dt;
    p.moving = walk(s, p, dir.x, dir.y, step) > step * 0.2; p.face = dir;
  }
  add(p, 'hunger', RATES.hunger * dt); add(p, 'thirst', RATES.thirst * dt);
  add(p, 'energy', -(p.moving ? RATES.energyMove : RATES.energyIdle) * dt);
  const shown = s.children.slice(0, s.settings.visibleChildren), family = [...s.twins, ...shown];
  for (const c of family) updateFamily(s, c, dt, rng);
  for (const c of s.children.slice(shown.length)) updateHidden(c, dt);
  updatePlay(s, dt, rng); updateScene(s, dt, rng); updateDuo(s, dt, dir.m > 0, rng); updateSwim(s, dt, rng); updateAnimals(s, dt, rng, dir.m < 0.6); updateDoors(s, dt); updateTalk(s, dt); updateNiji(s, dt, rng); updateTune(s, dt); keepGoing(s);
  for (let i = 0; i < family.length; i++) { // espacio personal: que no se encimen
    const a = family[i]; if (s.duo?.who === a || a.swim || seated(a)) continue; // abrazada a Otoosan o en el agua, nadie la empuja
    for (const b of [p, ...family.slice(i + 1)]) {
      if (s.duo?.who === b || b.swim || seated(b)) continue;
      const d = dist(a, b), room = asleep(a) || asleep(b) ? 0.7 : 1;
      if (d >= room || d < 1e-3) continue;
      const k = Math.min(1.2 * dt, (room - d) / 2), x = (a.x - b.x) / d, y = (a.y - b.y) / d;
      walk(s, a, x, y, k); if (b !== p) walk(s, b, -x, -y, k); // a Otoosan nadie lo empuja
    }
  }
}
