// Comida y granja: qué comer, huerto, cocina, pesca y animales. Sin nada de pantalla.
import { FOOD, DISHES, ITEM_NAMES, ONE, SEASONS, SEASON_VEG, SEASON_CROP, HONEY_ODDS, SEED_COST, HARVEST, BITE, SCARE, WATERING, FINDS, BEASTS, TRUST, MAX_FARM, MAP, SOLID, BODY } from './config.js';
import { DOCK, onDock, dist, waterAt, nearestRiver, isFree, freeSpot, walk, follow, findRoute, setAmount, sizeOf } from './world.js';
import { seasonOf, isFeast } from './calendar.js';
import { raining, skyOf } from './weather.js';
import { cue, add, addBond, near, isChild, isSmall, traits, natureOf, shownFamily, workers, campOf, readyBuilds, girth, fellTree } from './camp.js';

// ---------- Comida ----------
export const foodLeft = s => Object.keys(FOOD).reduce((n, k) => n + s.inventory[k], 0);
export const pantry = s => Object.keys(FOOD).reduce((n, k) => n + s.inventory[k] * FOOD[k].hunger, 0); // lo que llena todo junto: diez bayas valen menos que dos asados
const worth = k => FOOD[k].hunger + (FOOD[k].bond || 0) * 5;
// A la hora de comer, lo más rico; entre comidas, lo que quita justo el hambre que hay, sin desperdiciar un asado.
export function bestFood(s, c, meal) {
  const have = Object.keys(FOOD).filter(k => s.inventory[k] > 0).sort((a, b) => worth(b) - worth(a));
  return (meal ? have[0] : have.find(k => FOOD[k].hunger <= c.needs.hunger + 10) || have[have.length - 1]) || null;
}
export function serve(s, c, k) {
  const f = FOOD[k]; s.inventory[k]--; add(c, 'hunger', -f.hunger); add(c, 'thirst', -(f.thirst || 0)); addBond(c, f.bond || 0);
}
export function dine(s, c) { // una comida completa: de bayas hacen falta varias; de carne o pescado, una
  let k = bestFood(s, c, true); for (let n = 0; k && n < 5; n++) { serve(s, c, k); if (c.needs.hunger <= 20) return; k = bestFood(s, c); }
}
export const fills = k => { const n = FOOD[k].hunger; return n >= 80 ? 'Llena muchísimo' : n >= 60 ? 'Llena mucho' : n >= 40 ? 'Llena bastante' : n > 10 ? 'Llena un poco' : 'Apenas llena'; };
// Dónde se come: en la mesa más cercana o, si no hay, junto al almacén.
export function mealSpot(s, c) { const b = near(readyBuilds(s, 'table'), c); return b ? { x: b.x, y: b.y, reach: SOLID.table + 1.1, table: true } : { ...campOf(s) }; }

export const knows = (s, id) => !DISHES[id].secret || s.known.includes(id); // algunas recetas las enseña el mercader
export const canCook = (s, id) => knows(s, id) && Object.entries(DISHES[id].cost).every(([k, n]) => s.inventory[k] >= n);
const cooked = s => Object.keys(FOOD).reduce((n, k) => n + (DISHES[k] ? s.inventory[k] : 0), 0), dishWorth = id => worth(DISHES[id].gives || id) * DISHES[id].makes, menu = () => Object.keys(DISHES).sort((a, b) => dishWorth(b) - dishWorth(a)); // primero lo que más rinde y más gusta
export function cook(s, id) {
  const d = DISHES[id]; if (!canCook(s, id)) return `Falta: ${Object.entries(d.cost).map(([k, n]) => `${n} ${ITEM_NAMES[k]}`).join(' + ')}.`;
  for (const [k, n] of Object.entries(d.cost)) s.inventory[k] -= n;
  s.inventory[d.gives || id] += d.makes; s.done.cook = true; cue(s, 'cook');
  return `Cocinaste ${d.name.toLowerCase()}.${d.makes > 1 ? ` Rinde ${d.makes}.` : ''}`;
}

// ---------- Huerto ----------
// crop: { g: 0 recién sembrado, 1 brotes, 2 maduro; wet: regado hoy; k: lo de la temporada en que se sembró }. Crece de noche, solo si se regó.
export const plotNeeds = b => (!b.crop ? 'sow' : b.crop.g >= 2 ? 'harvest' : b.crop.wet ? null : 'wet');
// Qué toca sembrar: de lo que da la estación, lo que menos tengas. En invierno, solo verduras.
export function cropNow(s) { const have = k => s.inventory[k] + s.structures.reduce((n, b) => n + (b.crop?.k === k ? SEASON_CROP : 0), 0); return [...seasonOf(s.day).crops].sort((a, b) => have(a) - have(b))[0]; }
export const yieldOf = (s, crop, b) => { const x = isFeast(s, 'harvest') ? 2 : 1, more = b && readyBuilds(s, 'scarecrow').some(o => dist(o, b) < SCARE.reach) ? SCARE.veg : 0; return crop.k ? { veg: SEASON_VEG * x + more, [crop.k]: SEASON_CROP * x } : { veg: HARVEST * x + more }; };
export function tendPlot(s, b) {
  const want = plotNeeds(b), inv = s.inventory;
  if (want === 'sow') { if (inv.seeds < SEED_COST) return `Necesitas ${SEED_COST} semillas. A veces salen al cortar hierba.`; inv.seeds -= SEED_COST; const k = cropNow(s); b.crop = { g: 0, wet: false, ...(k ? { k } : {}) }; cue(s, 'pick', b); return `Sembraste ${k ? `verduras y ${ITEM_NAMES[k]}` : 'verduras de invierno'}. Riégalo cada día para que crezca.`; }
  if (want === 'wet' && inv.raincan > 0) { // no gasta agua y alcanza a los de al lado
    const all = s.structures.filter(o => o.crop && !o.plan && plotNeeds(o) === 'wet' && dist(o, b) < WATERING); for (const o of all) { o.crop.wet = true; s.puffs.push({ x: o.x, y: o.y, t: 0, wet: true }); } cue(s, 'water', b); return all.length > 1 ? `La regadera hizo llover sobre ${all.length} huertos.` : 'La regadera hizo llover sobre el huerto.';
  }
  if (want === 'wet') { if (inv.water < 1) return 'Necesitas agua para regar.'; inv.water--; b.crop.wet = true; cue(s, 'water', b); return 'Regaste el huerto.'; }
  if (want === 'harvest') {
    const got = yieldOf(s, b.crop, b), of = SEASONS.find(v => v.crops.includes(b.crop.k)); if (of) s.done[of.id] = true; delete b.crop; for (const k in got) inv[k] += got[k]; inv.seeds += SEED_COST; s.done.harvest = true; cue(s, 'pick', b);
    return `¡Cosecha! +${Object.entries(got).map(([k, n]) => `${n} ${ITEM_NAMES[k]}`).join(', +')} y ${SEED_COST} semillas.`;
  }
  return b.crop ? 'Ya está regado. Mañana habrá crecido.' : '';
}
export function soak(s) { // la lluvia riega lo sembrado; el techo no la deja pasar, pero un huerto nunca va bajo techo
  const dry = s.structures.filter(b => b.crop && !b.plan && b.crop.g < 2 && !b.crop.wet); for (const b of dry) b.crop.wet = true; return dry.length;
}
export function growPlots(s) { if (skyOf(s.day - 1).kind === 'rain') soak(s); for (const b of s.structures) if (b.crop) { if (b.crop.wet && b.crop.g < 2) b.crop.g++; b.crop.wet = false; } }

// Al tirar un árbol, a veces había un panal.
export function honeycomb(s, rng) { if (rng() >= HONEY_ODDS) return false; s.inventory.honey++; return true; }

// ---------- Pesca de Otoosan ----------
export function castLine(s, rng = Math.random) {
  const p = s.player, w = nearestRiver(p.x, p.y), d = Math.max(0.1, w.d), out = Math.min(d, Math.max(0, w.edge) + Math.min(1.1, w.w));
  const spot = onDock(p.x, p.y) && w.edge < -0.6 ? { x: p.x + (DOCK.dx ? 0 : 1.7), y: p.y + (DOCK.dx ? 1.7 : 0) } : { x: p.x + (w.x - p.x) / d * out, y: p.y + (w.y - p.y) / d * out }; // desde el muelle, hacia el frente
  cue(s, 'cast', p); p.fishing = { t: 0, bite: (2 + rng() * 4) * (raining(s) ? 0.55 : 1) * (s.inventory.goldhook ? 0.5 : 1), ...spot }; p.face = { x: spot.x - p.x, y: spot.y - p.y };
  return 'Lanzaste el anzuelo. Toca en cuanto pique.';
}
export const biting = p => !!p.fishing && p.fishing.t >= p.fishing.bite;
export function reel(s, rng = Math.random) {
  const p = s.player, bite = biting(p); p.fishing = null; if (!bite) return 'Recogiste la caña.';
  const n = (rng() < 0.25 ? 2 : 1) * (isFeast(s, 'fireflies') ? 2 : 1) + (s.inventory.goldhook ? 1 : 0); s.inventory.fish += n; s.done.fish = true; cue(s, 'catch', p); return n > 2 ? `¡${n} peces de una vez!` : n > 1 ? '¡Dos peces de una vez!' : '¡Pescaste uno!';
}
export function updateFishing(s, dt) {
  const f = s.player.fishing; if (!f) return;
  f.t += dt; if (f.t > f.bite + BITE + (s.inventory.goldhook ? 1 : 0)) { s.player.fishing = null; s.news.push('Se escapó. Toca en cuanto pique.'); }
}

// ---------- Animales ----------
const kindOf = a => BEASTS[a.kind];
export const tameCount = s => s.animals.filter(a => a.tame && a.kind !== 'starhen').length; // la estelar no ocupa lugar
export const voiceOfBeast = a => kindOf(a).voice || a.kind;
export const newBeast = (id, kind, x, y) => ({ id, kind, x, y, beast: true, home: { x, y }, trust: 0, tame: false, follow: false, days: 0, ready: false });

// Mantiene poblado el bosque. Los de granja aparecen cerca, para poder hacerlos amigos; el jabalí, lejos.
export function stockAnimals(s, rng = Math.random) {
  const c = campOf(s);
  for (const kind in BEASTS) {
    const b = BEASTS[kind], have = s.animals.filter(a => a.kind === kind && !a.tame).length;
    for (let n = have; n < b.wild; n++) {
      const [lo, hi] = b.farm ? [8, 19] : b.charge ? [22, 42] : [9, 34];
      for (let i = 0; i < 30; i++) {
        const turn = rng() * Math.PI * 2, far = lo + rng() * (hi - lo), x = c.x + Math.cos(turn) * far, y = c.y + Math.sin(turn) * far;
        if (x < 4 || y < 4 || x > MAP - 4 || y > MAP - 4 || dist({ x, y }, s.player) < 7 || waterAt(x, y).edge < 1 || !isFree(s, x, y, 0.45)) continue;
        if (b.farm && !((findRoute(s, c, { x, y }, 1.5) || []).length)) continue;
        s.animals.push(newBeast(nextBeast(s), kind, x, y)); break;
      }
    }
  }
}
const nextBeast = s => s.animals.reduce((n, a) => Math.max(n, a.id), 0) + 1;
export function beastDay(s, rng) { // cada mañana: dan algo los tuyos y vuelve a poblarse el bosque
  for (const a of s.animals) if (a.tame && !a.ready && ++a.days >= kindOf(a).every) a.ready = true;
  s.animals = s.animals.filter(a => a.kind !== 'fox'); stockAnimals(s, rng);
}

const TREATS = ['berries', 'veg', 'seeds'];
export function feed(s, a) {
  const k = TREATS.find(k => s.inventory[k] > 0), n = kindOf(a).name.toLowerCase(), the = /a$/.test(n) ? 'La' : 'El'; if (!k) return 'Necesitas bayas, verduras o semillas.';
  if (tameCount(s) >= MAX_FARM) return `Ya cuidas ${MAX_FARM} animales, el máximo.`;
  s.inventory[k]--; a.trust++; a.wait = 2; cue(s, a.kind, a); if (a.trust < TRUST) return `${the} ${n} come de tu mano. Confianza: ${a.trust} de ${TRUST}.`;
  a.tame = a.follow = true; s.done.tame = true; return `¡${the} ${n} ya confía en ti! Te sigue: llévala a casa y toca «Quedarse».`.replace('llévala', the === 'La' ? 'llévala' : 'llévalo');
}
export function lead(s, a) { // seguir o quedarse
  a.follow = !a.follow; a.route = null; cue(s, voiceOfBeast(a), a); if (!a.follow) { a.home = { x: a.x, y: a.y }; a.go = null; a.wait = 2; }
  return a.follow ? 'Te sigue. Toca «Quedarse» donde quieras que viva.' : 'Vivirá por aquí.';
}
export function collect(s, a) { // devuelve [qué, cuánto]
  a.ready = false; a.days = 0; const k = kindOf(a).gives, n = kindOf(a).yields || (k === 'seeds' ? 2 : 1); return [k, n];
}
// Un golpe de caza. Devuelve la carne si lo atrapó o 0 si se escapó herido.
export function strike(s, a, force = 1) {
  a.hits = (a.hits ?? kindOf(a).hits) - force; if (a.hits > 0) { scare(a, s.player, 2.2); return 0; }
  s.animals.splice(s.animals.indexOf(a), 1); s.puffs.push({ x: a.x, y: a.y, t: 0 }); cue(s, 'remove', a); return kindOf(a).meat;
}
function scare(a, from, time) { const d = dist(a, from) || 1; a.run = { x: (a.x - from.x) / d, y: (a.y - from.y) / d, t: time }; a.go = null; }

const NEAR = 24; // más lejos que esto, los animales esperan quietos: no se ven y así no gastan batería
export function updateAnimals(s, dt, rng, quiet) {
  const p = s.player, hunters = s.twins.filter(c => c.act?.kind === 'hunt');
  for (const a of [...s.animals]) {
    const b = kindOf(a), d = dist(a, p); a.moving = false;
    if (a.tame && d > 15 && dist(a, a.home) > 7) { const at = freeSpot(s, a.home.x, a.home.y) || a.home; Object.assign(a, { x: at.x, y: at.y, follow: false, go: null }); continue; } // se perdió: vuelve solo a su lugar, fuera de la vista
    if (d > NEAR) continue;
    a.beast = !a.follow; // si te sigue, puede pasar por la puerta de la cerca
    if (a.kind === 'fox') { foxStep(s, a, b, dt); continue; }
    if (b.sight && !a.run && !(a.calm > 0) && !p.bed && d < b.sight * (quiet ? 0.42 : 1)) { // despacio o quieto casi no te notan
      if (b.charge) { a.charge = 1.2; a.calm = 5; a.run = { x: (p.x - a.x) / (d || 1), y: (p.y - a.y) / (d || 1), t: 1.2 }; } else scare(a, p, 2 + rng());
    }
    a.calm = Math.max(0, (a.calm || 0) - dt);
    if (!a.run) { const h = hunters.find(c => c.act.animal === a && dist(c, a) < 2.2); if (h) scare(a, h, 1.5); }
    if (a.run) {
      const step = b.flee * dt, done = walk(s, a, a.run.x, a.run.y, step); a.moving = true; a.face = { x: a.run.x, y: a.run.y };
      if (a.charge && dist(a, p) < 0.9) { walk(s, p, a.run.x, a.run.y, 1.2); add(p, 'energy', -8); s.news.push('¡El jabalí te embistió! Aléjate o cázalo con ayuda.'); a.charge = 0; a.run.t = 0; }
      if (done < step * 0.4) { const k = rng() < 0.5 ? 1 : -1; a.run = { x: -a.run.y * k, y: a.run.x * k, t: a.run.t }; } // algo le tapa el paso: dobla
      if ((a.run.t -= dt) <= 0) { a.run = null; a.charge = 0; if (!a.tame) a.home = { x: a.x, y: a.y }; }
      continue;
    }
    if (a.follow) { trail(s, a, p, (d > 2.5 ? 6.2 : 4.6) * dt, 1.5); continue; } // si se queda atrás, corre a alcanzarte
    a.wait = (a.wait ?? rng() * 4) - dt; if (a.wait > 0) continue;
    if (!a.go) { const turn = rng() * 6.3, far = 1 + rng() * 2.5; a.go = { x: a.home.x + Math.cos(turn) * far, y: a.home.y + Math.sin(turn) * far }; a.tries = 5; }
    follow(s, a, [a.go], b.walk * dt); if (!a.moving || (a.tries -= dt) <= 0 || dist(a, a.go) < 0.2) { a.go = null; a.wait = 2 + rng() * 6; }
  }
}
// Sigue a alguien: en línea recta y, si algo estorba, por una ruta.
function trail(s, a, to, step, room) {
  if (dist(a, to) < room) { a.route = null; return true; }
  if (!a.route || dist(a.route.to, to) > 1.5 || a.route.t > 4) { const points = findRoute(s, a, to, room); a.route = { to: { x: to.x, y: to.y }, t: 0, points: points || [{ x: to.x, y: to.y }] }; }
  a.route.t += step / 4; follow(s, a, a.route.points, step); return false;
}

// ---------- El zorro: de noche busca comida, pero le teme a la luz ----------
const LOOT = ['egg', 'fish', 'meat', 'grill', 'roast', 'berries'];
const guarded = s => { const c = campOf(s); return readyBuilds(s, 'torch', 'lamp', 'fire', 'startree', 'scarecrow').some(b => dist(b, c) < 5.5); };
const lootLeft = s => LOOT.reduce((n, k) => n + s.inventory[k], 0);
function steal(s) {
  let n = 0, what = ''; for (const k of LOOT) while (n < 3 && s.inventory[k] > 0) { s.inventory[k]--; n++; what ||= ITEM_NAMES[k]; }
  if (n) s.news.push(`Un zorro se llevó ${n} de tu comida (${what}). Pon una antorcha junto al almacén.`);
}
const foxWants = s => s.foxDay !== s.day && lootLeft(s) > 3 && readyBuilds(s, 'chest').length > 0 && !guarded(s);
export function foxVisit(s, rng) { if (foxWants(s) && rng() < 0.4) steal(s); s.foxDay = s.day; } // mientras duermen
export function maybeFox(s, dt, rng) {
  if (s.minute < 1230 || rng() > dt / 40 || !foxWants(s)) return; s.foxDay = s.day;
  const c = campOf(s); for (let i = 0; i < 20; i++) { const turn = rng() * 6.3, x = c.x + Math.cos(turn) * 13, y = c.y + Math.sin(turn) * 13; if (isFree(s, x, y, 0.4) && findRoute(s, { x, y }, c, 1.5)) { s.animals.push(newBeast(nextBeast(s), 'fox', x, y)); return; } }
}
function foxStep(s, a, b, dt) {
  const c = campOf(s), foe = near([s.player, ...s.twins].filter(o => !o.bed && !(o.act?.kind === 'sleep' && o.act.there)), a);
  const gone = () => { s.animals = s.animals.filter(o => o !== a); };
  if (!a.away && foe && dist(foe, a) < b.sight) { a.away = true; a.life = 6; s.news.push(foe === s.player ? '¡Espantaste al zorro!' : `¡${foe.name} espantó al zorro!`); }
  if (a.away) { const d = dist(a, c) || 1, step = b.flee * dt, x = (a.x - c.x) / d, y = (a.y - c.y) / d; if (walk(s, a, x, y, step) < step * 0.4) walk(s, a, -y, x, step); a.moving = true; a.face = { x, y }; if ((a.life -= dt) <= 0 || dist(a, c) > 16) gone(); return; }
  a.age = (a.age || 0) + dt; const arrived = trail(s, a, c, b.walk * dt, c.reach + BODY), safe = guarded(s);
  if (arrived && !safe) steal(s); if (arrived || safe || a.age > 45) { a.away = true; a.life = 6; } // una cerca cerrada también lo detiene
}

// ---------- Quehaceres de la familia ----------
const busy = (s, c, test) => workers(s).some(o => o !== c && test(o));
// only: un encargo; hace justo eso, aunque ya haya bastante o alguien más ande en lo mismo.
export function choreFor(s, c, rng, only) {
  const small = isSmall(c), child = isChild(c), camp = campOf(s), inv = s.inventory, mouths = shownFamily(s).length + 1, reach = small ? 14 : 45, likes = natureOf(c)?.likes || [];
  const plots = readyBuilds(s, 'garden').filter(b => dist(b, camp) < 30 && !busy(s, c, o => o.act?.plot === b)), doing = (kind, item) => !only && busy(s, c, o => o.act?.kind === kind || (item && o.carry?.type === item));
  const plot = (kind, time) => { const b = near(plots.filter(b => plotNeeds(b) === kind), c); return b && { kind, plot: b, x: b.x, y: b.y, reach: girth(b) + 0.75, time }; }, shore = (kind, time) => { const w = nearestRiver(c.x, c.y); return { kind, x: w.x, y: w.y, reach: w.w + 0.7, time }; };
  const jobs = {
    harvest: () => plot('harvest', 2.5), wet: () => (inv.water > 0 || inv.raincan > 0) && plot('wet', 1.5), sow: () => inv.seeds >= SEED_COST && plot('sow', 1.5),
    cook: () => {
      const fire = !small && near(readyBuilds(s, 'fire'), c); if (!fire || doing('cook') || (!only && cooked(s) >= mouths * 2)) return null;
      const dish = menu(s).find(id => canCook(s, id) && !DISHES[id].own && (only || !(DISHES[id].cost.water && inv.water <= mouths))); return dish && { kind: 'cook', dish, x: fire.x, y: fire.y, reach: SOLID.fire + 0.9, time: 4 };
    },
    collect: () => { const pet = near(s.animals.filter(a => a.tame && a.ready && !a.follow && dist(a, camp) < 30 && (!small || voiceOfBeast(a) === 'chicken' || likes.includes('collect')) && !busy(s, c, o => o.act?.animal === a)), c); return pet && { kind: 'collect', animal: pet, follow: pet, reach: 1.2, time: 1.2 }; },
    pick: () => {
      if ((!only && pantry(s) >= mouths * 50) || doing('pick', 'berries')) return null;
      const bush = near(s.resources.filter(r => r.type === 'berry' && r.amount > 0 && r.id !== c.avoid && dist(r, camp) < reach && !busy(s, c, o => o.act?.id === r.id)), c); return bush && { kind: 'pick', id: bush.id, x: bush.x, y: bush.y, reach: 1.2, time: 1.5 };
    },
    fetch: () => !small && (only || inv.water < mouths + (inv.raincan ? 0 : plots.filter(b => plotNeeds(b) === 'wet').length * 2)) && !doing('fetch', 'water') && shore('fetch', 1.5),
    fish: () => !small && inv.rod > 0 && (only || inv.fish + inv.grill < mouths) && !doing('fish', 'fish') && shore('fish', 9),
    hunt: () => { if (child || (!only && (inv.meat + inv.roast >= 2 || rng() >= 0.3)) || doing('hunt', 'meat')) return null; const prey = near(s.animals.filter(a => (only ? ['rabbit', 'deer', 'boar'].includes(a.kind) : a.kind === 'rabbit') && dist(a, camp) < (only ? 45 : 26) && !busy(s, c, o => o.act?.animal === a)), c); return prey && { kind: 'hunt', animal: prey, follow: prey, reach: 0.9, time: 0.05 }; },
  };
  if (only) return jobs[only]() || null;
  for (const k of [...likes, ...Object.keys(jobs)]) { const job = jobs[k](); if (job) return job; } // primero lo que más le gusta
  return null;
}
// Termina un quehacer. Si queda con algo en las manos, lo llevará al almacén.
export function endChore(s, c, a, rng) {
  if (a.plot) {
    if (!s.structures.includes(a.plot) || plotNeeds(a.plot) !== a.kind) return;
    if (a.kind === 'harvest') { const n = yieldOf(s, a.plot.crop, a.plot).veg; tendPlot(s, a.plot); s.inventory.veg -= n; c.carry = { type: 'veg', n }; } // lo de temporada va directo al almacén
    else tendPlot(s, a.plot);
  } else if (a.kind === 'cook') { if (canCook(s, a.dish)) { cook(s, a.dish); addBond(c, 1); } }
  else if (a.kind === 'pick') { cue(s, 'pick', c); const r = s.resources.find(o => o.id === a.id), n = Math.min(3, r?.amount || 0); if (n) { r.amount -= n; c.carry = { type: 'berries', n }; } }
  else if (a.kind === 'fetch') { cue(s, 'water', c); c.carry = { type: 'water', n: 3 }; }
  else if (a.kind === 'fish') { cue(s, 'catch', c); c.carry = { type: 'fish', n: (rng() < 0.4 ? 2 : 1) * (isFeast(s, 'fireflies') ? 2 : 1) }; }
  else if (a.kind === 'collect') { if (a.animal.ready && s.animals.includes(a.animal)) { const [type, n] = collect(s, a.animal); c.carry = { type, n }; } }
  else if (a.kind === 'hunt') { if (s.animals.includes(a.animal)) c.carry = { type: 'meat', n: strike(s, a.animal, 9) }; }
  else if (a.kind === 'chop') { if (a.r.amount > 0) { setAmount(s, a.r, 0); fellTree(s, a.r); add(c, 'energy', -2); if (honeycomb(s, rng)) s.news.push(`🍯 ${c.name} encontró un panal en el árbol. +1 miel.`); } }
  else if (a.kind === 'mine') { if (a.r.amount > 0) { setAmount(s, a.r, 0); c.carry = { type: 'stone', n: sizeOf(a.r) }; add(c, 'energy', -2); } }
}
export const CHORES = ['harvest', 'wet', 'sow', 'cook', 'pick', 'fetch', 'fish', 'collect', 'hunt', 'chop', 'mine'];

// ---------- Lo que hacen por el pedido del momento ----------
export function orderAct(s, c, drinkAct) {
  if (!s.order?.left.includes(c.id) || c.dry > 0) return null;
  const child = isSmall(c), camp = campOf(s);
  if (s.order.kind === 'food') {
    if (foodLeft(s) > 0) return { kind: 'meal', ...mealSpot(s, c), time: 1.4 };
    const bush = child ? null : near(s.resources.filter(r => r.type === 'berry' && r.amount > 0 && r.id !== c.avoid), c);
    return bush && { kind: 'eat', id: bush.id, x: bush.x, y: bush.y, reach: 1.2, time: 2 };
  }
  if (s.order.kind !== 'water') return null;
  const source = drinkAct(s, c), far = source.kind === 'drink' ? dist(source, c) - source.reach : 0;
  if (s.inventory.water > 0 && dist(camp, c) < far) return { kind: 'sip', ...camp, time: 1.2 };
  return child && far > 14 ? null : source; // las pequeñas no van solas tan lejos: hay que llevarlas o darles agua
}

// ---------- Metas: una guía suave de lo que se puede hacer ----------
const built = (s, ...types) => s.structures.reduce((k, b) => k + (types.includes(b.type) && !b.plan), 0), has = (s, type, n = 1) => built(s, type) >= n;
const WALLED = ['wall', 'window', 'door'], paved = s => s.structures.filter(b => b.type.startsWith('way_') && !b.plan).length;
const CROPPED = SEASONS.filter(v => v.crops.length);
// Cada meta: clave, texto, cuándo se cumple y, si ayuda, cuánto lleva.
export const GOALS = [
  ['bed', 'Arma un piso y una cama grande', s => has(s, 'bed')],
  ['store', 'Construye un almacén', s => has(s, 'chest')],
  ['fire', 'Cocina algo en la fogata', s => s.done.cook],
  ['farm', 'Cosecha tu primer huerto', s => s.done.harvest],
  ['pond', 'Haz una caña y pesca algo', s => s.done.fish],
  ['house', 'Levanta una casita: 4 paredes y techo', s => built(s, ...WALLED) >= 4 && has(s, 'roof'), s => `paredes, ventanas o puertas: ${Math.min(4, built(s, ...WALLED))} de 4 · techo: ${has(s, 'roof') ? 'listo' : 'falta'}`], // un hueco también sirve de entrada
  ['pet', 'Gánate la confianza de un animal', s => s.done.tame, s => `el que más confía: ${s.animals.reduce((k, a) => Math.max(k, a.trust || 0), 0)} de ${TRUST}`],
  ['light', 'Ilumina la noche con una antorcha o un farol', s => has(s, 'torch') || has(s, 'lamp')],
  ['way', 'Traza un camino de 10 cuadros', s => paved(s) >= 10, s => `${paved(s)} de 10`],
  ['day', 'Dale a alguien toda tu atención en un día: abrazo, juego y pescado fresco', s => s.done.attention, s => { const c = [...s.twins, ...s.children].map(c => [c, ['hug', 'play', 'fish'].filter(k => c.today[k]).length]).sort((a, b) => b[1] - a[1])[0]; return `hoy, ${c[0].name}: ${c[1]} de 3`; }],
  ['swim', 'Nada en el lago con Tsuki o Yami', s => s.done.swim],
  ['trade', 'Haz un trueque con Niji, la mercader del río', s => s.done.trade],
  ['niji', 'Platica con Niji mientras pasea por el lago', s => s.done.niji],
  ['treasure', 'Consigue el objeto secreto de Niji', s => s.done.treasure],
  ['parcel', 'Abre un paquete de los viajes de Niji', s => s.finds.length > 0],
  ['travels', 'Junta 10 objetos de los viajes de Niji', s => s.finds.length >= 10, s => `${s.finds.length} de 10 (hay ${Object.keys(FINDS).length})`],
  ['seasons', 'Cosecha algo de primavera, de verano y de otoño', s => CROPPED.every(v => s.done[v.id]), s => `llevas: ${CROPPED.filter(v => s.done[v.id]).map(v => v.name.toLowerCase()).join(', ') || 'ninguna'}`],
  ['task', 'Pídele un encargo a alguien de la familia', s => s.done.task],
  ['brush', 'Cepíllale el cabello a Tsuki o a Yami', s => s.done.brush],
  ['grow', 'Cuida a una hija hasta que sea joven', s => s.children.some(c => c.grown)],
  ['love', 'Que Tsuki y Yami lleguen a 90 de cariño', s => s.twins.every(c => c.bond >= 90), s => s.twins.map(c => `${c.name} ${Math.floor(c.bond)}`).join(' · ')],
];
export function checkGoals(s, quiet) {
  for (const [id, name, met] of GOALS) if (!s.goals.includes(id) && met(s)) { s.goals.push(id); if (!quiet) { s.news.push(`⭐ Meta cumplida: ${name[0].toLowerCase()}${name.slice(1)}.`); cue(s, 'goal'); } }
}
