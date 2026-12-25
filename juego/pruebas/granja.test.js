// Pruebas de lo nuevo: casas, corrales, caminos, huerto, cocina, pesca y animales.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newState, normalize, serialize } from '../src/state.js';
import { tick, sleep, gather, eat, craft, familyEvent, nearbyTarget, nearbyTargets, activity } from '../src/sim.js';
import { gift } from '../src/bond.js';
import { isFree, nearestRiver, walk, walled, findRoute, navOf, SIGHTS } from '../src/world.js';
import { BUILDS, FOOD, DISHES, HARVEST, BITE, TRUST, HOME, BEASTS, ITEM_NAMES, SOLID } from '../src/config.js';
import { KIT } from '../src/kit.js';
import * as camp from '../src/camp.js';
import { topAt } from '../src/build.js';
import * as farm from '../src/farm.js';

const STILL = { x: 0, y: 0 };
function rng(seed = 7) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }
const clear = () => { const s = newState(); s.resources = []; for (const c of s.twins) Object.assign(c, { x: 80, y: 60, act: null }); return s; };
const deck = (s, x, y, w, h) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) s.structures.push({ type: 'floor', x: x + i + 0.5, y: y + j + 0.5 }); };
const add = (s, type, x, y, flip) => { assert.equal(camp.placePlan(s, type, x, y, flip), null, `${type} en ${x},${y}`); const b = s.structures.at(-1); for (const k in b.plan.need) b.plan.need[k] = 0; camp.finishBuild(s, b); return b; };
// Casita de w x h con entrada en la orilla de abajo (y = y0 + h).
function house(s, x0, y0, w, h, doorAt = 1) {
  deck(s, x0, y0, w, h);
  for (let i = 0; i < w; i++) { add(s, 'wall', x0 + i + 0.5, y0); add(s, i === doorAt ? 'door' : 'wall', x0 + i + 0.5, y0 + h); }
  for (let j = 0; j < h; j++) { add(s, j ? 'wall' : 'window', x0, y0 + j + 0.5); add(s, 'wall', x0 + w, y0 + j + 0.5); }
}
const beast = (s, kind, x, y, extra) => { const a = Object.assign(farm.newBeast(s.animals.length + 1, kind, x, y), extra); s.animals.push(a); return a; };

test('las paredes cierran el paso y por la entrada se pasa caminando', () => {
  const s = clear(); house(s, 50, 44, 4, 3); const p = s.player;
  Object.assign(p, { x: 50.5, y: 49 }); for (let i = 0; i < 60; i++) walk(s, p, 0, -1, 0.1); assert.ok(p.y > 47.2, 'la pared detiene');
  Object.assign(p, { x: 51.5, y: 49 }); for (let i = 0; i < 40; i++) walk(s, p, 0, -1, 0.1); assert.ok(p.y < 46, 'la entrada deja pasar');
  for (let i = 0; i < 200; i++) { walk(s, p, Math.cos(i), Math.sin(i * 1.7), 0.15); assert.ok(isFree(s, p.x, p.y, 0.23)); }
});

test('las rutas entran a la casa por la entrada, no a través de las paredes', () => {
  const s = clear(); house(s, 50, 44, 4, 3); const inside = { x: 52, y: 45.5 };
  for (const from of [{ x: 52, y: 41 }, { x: 47, y: 45.5 }, { x: 57, y: 45.5 }, { x: 52, y: 50 }]) {
    const route = findRoute(s, from, inside, 0.4); assert.ok(route, `desde ${from.x},${from.y}`); const c = { ...from };
    for (let i = 0; i < 400 && route.length; i++) { if (Math.hypot(route[0].x - c.x, route[0].y - c.y) < 0.3) { route.shift(); continue; } const d = Math.hypot(route[0].x - c.x, route[0].y - c.y); walk(s, c, (route[0].x - c.x) / d, (route[0].y - c.y) / d, 0.1); }
    assert.ok(Math.hypot(c.x - inside.x, c.y - inside.y) < 0.9, `llega desde ${from.x},${from.y}: ${c.x},${c.y}`);
  }
  const door = s.structures.find(b => b.type === 'door'); camp.removeBuild(s, door); add(s, 'wall', door.x, door.y); assert.equal(findRoute(s, { x: 52, y: 50 }, inside, 0.4), null, 'sin entrada no se puede');
  camp.removeBuild(s, s.structures.at(-1)); assert.ok(findRoute(s, { x: 52, y: 50 }, inside, 0.4));
});

test('nada se alcanza a través de una pared; por la entrada o sobre una cerca, sí', () => {
  const s = clear(); house(s, 50, 44, 4, 3); const bed = add(s, 'bed', 52, 45), p = s.player, offers = (x, y) => { Object.assign(p, { x, y }); return nearbyTargets(s).map(t => t.kind); };
  assert.ok(walled(s, { x: 52.5, y: 43.6 }, { x: 52.5, y: 44.4 }), 'pared'); assert.ok(walled(s, { x: 49.6, y: 44.5 }, { x: 50.4, y: 44.5 }), 'ventana');
  assert.ok(!walled(s, { x: 51.5, y: 47.5 }, { x: 51.5, y: 46.5 }), 'entrada'); assert.ok(!walled(s, { x: 51, y: 46 }, { x: 53, y: 46 }), 'adentro');
  assert.equal(camp.placePlan(s, 'wall', 60.5, 50), null); assert.ok(!walled(s, { x: 60.5, y: 49.6 }, { x: 60.5, y: 50.4 }), 'un plano todavía no tapa');
  add(s, 'fence', 62.5, 50); assert.ok(!walled(s, { x: 62.5, y: 49.6 }, { x: 62.5, y: 50.4 }), 'cerca');
  assert.ok(!offers(bed.x, 43.6).includes('bed'), 'desde afuera no se acuesta'); assert.ok(offers(bed.x, 46.6).includes('bed'), 'desde adentro sí');
});

test('la familia entra a dormir por la entrada; si la casa está cerrada, duerme afuera y no se queda atorada', () => {
  for (const open of [true, false]) {
    const s = clear(), r = rng(5); house(s, 50, 44, 4, 3); add(s, 'bed', 52, 45); s.minute = 1300; Object.assign(s.player, { x: 58, y: 52 });
    if (!open) { const door = s.structures.find(b => b.type === 'door'); camp.removeBuild(s, door); add(s, 'wall', door.x, door.y); }
    s.twins.forEach((c, i) => Object.assign(c, { x: 51.4 + i * 1.4, y: 43.4, act: null, route: null, needs: { hunger: 5, thirst: 5, energy: 30, social: 5, fun: 5 } }));
    for (let i = 0; i < 900 && !s.twins.every(c => c.act?.kind === 'sleep' && c.act.there); i++) { tick(s, STILL, 0.1, r); s.minute = 1300; }
    for (const c of s.twins) {
      const inside = c.x > 50 && c.x < 54 && c.y > 44 && c.y < 47;
      assert.ok(c.act?.kind === 'sleep' && c.act.there, `${c.name} se durmió (${open ? 'abierta' : 'cerrada'})`); assert.equal(!!c.act.bed, open, c.name); assert.equal(inside, open, `${c.name} en ${c.x.toFixed(1)},${c.y.toFixed(1)}`);
    }
  }
});

test('cada cosa va en su lugar: orillas, piso, techo y muebles que se giran', () => {
  const s = clear(); assert.deepEqual(camp.snap('wall', 50.1, 44.4), { x: 50, y: 44.5 }); assert.deepEqual(camp.snap('wall', 50.4, 44.05), { x: 50.5, y: 44 });
  assert.match(camp.placePlan(s, 'roof', 51, 45), /piso/); deck(s, 50, 44, 4, 4); assert.equal(camp.placePlan(s, 'roof', 51, 45), null); assert.match(camp.placePlan(s, 'roof', 52, 45), /Ahí ya hay: Techo/);
  assert.match(camp.placePlan(s, 'fire', 51.5, 46.5), /piso/); add(s, 'wall', 52, 46.5); assert.match(camp.placePlan(s, 'wall', 52, 46.5), /Ahí ya hay: Pared/);
  assert.match(camp.placePlan(s, 'table', 52, 46, true), /Ahí ya hay: Pared/, 'un mueble no atraviesa una pared'); assert.equal(camp.placePlan(s, 'table', 52.5, 47), null);
  assert.match(camp.placePlan(s, 'wall', 52.5, 47), /Ahí ya hay: Mesa/, 'ni una pared atraviesa un mueble'); assert.deepEqual(camp.halfOf({ type: 'table', flip: true }), [1, 0.5]);
  assert.match(camp.removeBuild(s, camp.floorAt(s, 50.5, 44.5)), /encima/); assert.equal(topAt(s, 52.05, 46.5).type, 'wall'); assert.equal(topAt(s, 52.5, 46.5).type, 'table'); assert.equal(topAt(s, 50.5, 44.5).type, 'roof');
  assert.equal(camp.placePlan(s, 'way_sand', 48.5, 44.5), null); assert.match(camp.placePlan(s, 'garden', 49, 45), /piso ni camino/);
});

test('sobre un camino se anda más rápido', () => {
  const run = path => { const s = clear(); Object.assign(s.player, { x: 44, y: 44 }); if (path) for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) s.structures.push({ type: 'way_dirt', x: 40.5 + i, y: 40.5 + j }); for (let i = 0; i < 20; i++) tick(s, { x: 0, y: 1 }, 0.05, rng()); return Math.hypot(s.player.x - 44, s.player.y - 44); };
  assert.ok(run(true) > run(false) * 1.15);
});

test('huerto: sembrar, regar cada día y cosechar', () => {
  const s = clear(), b = add(s, 'garden', 51, 45), p = s.player; Object.assign(p, { x: 51, y: 46.5 }); Object.assign(s.inventory, { seeds: 2, water: 5 });
  assert.equal(nearbyTarget(s).want, 'sow'); assert.match(gather(s), /Sembraste/); assert.equal(s.inventory.seeds, 0); assert.match(gather(s), /Regaste/); assert.equal(nearbyTargets(s).some(t => t.kind === 'plot'), false);
  sleep(s); assert.deepEqual(b.crop, { g: 1, wet: false }); sleep(s); assert.equal(b.crop.g, 1, 'sin agua no crece'); Object.assign(p, { x: 51, y: 46.5 }); gather(s); sleep(s); assert.equal(b.crop.g, 2);
  assert.match(gather(s), /Cosecha/); assert.equal(s.inventory.veg, HARVEST); assert.equal(s.inventory.seeds, 2); assert.equal(b.crop, undefined); assert.match(gather(s), /Sembraste/); assert.match(farm.tendPlot(clear(), { type: 'garden' }) || '', /Sembraste/);
});

test('cocina y comida: lo crudo se cocina y cada platillo llena distinto', () => {
  const s = clear(); Object.assign(s.inventory, { berries: 0, fish: 2, meat: 1, veg: 2, egg: 2, water: 2 }); s.player.needs.hunger = 80;
  for (const id of Object.keys(DISHES).filter(id => !DISHES[id].secret)) { assert.ok(farm.canCook(s, id), id); assert.match(farm.cook(s, id), /Cocinaste/); } assert.deepEqual([s.inventory.grill, s.inventory.roast, s.inventory.soup, s.inventory.fish, s.inventory.water], [1, 1, 4, 1, 0]);
  assert.match(farm.cook(s, 'soup'), /Falta/); assert.match(eat(s, s.player), /pescado asado|carne asada/); assert.ok(s.player.needs.hunger <= 30);
  const t = s.twins[0], love = t.bond; t.needs.hunger = 60; for (const k of ['roast', 'soup']) s.inventory[k] = 0; s.inventory.grill = 1; assert.match(eat(s, t), /encanta/); assert.ok(t.bond > love);
  Object.assign(s.inventory, Object.fromEntries(Object.keys(FOOD).map(k => [k, 0]))); t.needs.hunger = 60; assert.match(eat(s, t), /crudo/); s.inventory.fish = s.inventory.egg = s.inventory.meat = 0; assert.match(eat(s, t), /No tienes comida/);
});

test('pesca: hay que esperar a que pique y jalar a tiempo', () => {
  const s = clear(), bank = nearestRiver(HOME.x, HOME.y), p = s.player; Object.assign(p, { x: bank.x, y: bank.y - bank.w - 0.6 }); assert.equal(nearbyTargets(s).some(t => t.kind === 'cast'), false, 'sin caña no se pesca');
  Object.assign(s.inventory, { wood: 2, rope: 1, fish: 0 }); assert.match(craft(s, 'rod'), /caña/); assert.match(craft(s, 'rod'), /Ya tienes/); assert.deepEqual(nearbyTargets(s).map(t => t.kind).slice(0, 2), ['cast', 'water']);
  const r = rng(3); gather(s, undefined, r); assert.ok(p.fishing); assert.ok(nearestRiver(p.fishing.x, p.fishing.y).edge < 0, 'el anzuelo cae en el agua'); tick(s, STILL, 0.05, r); assert.match(gather(s), /Recogiste/); assert.equal(s.inventory.fish, 0);
  gather(s, undefined, r); while (!farm.biting(p)) tick(s, STILL, 0.05, r); assert.match(gather(s, undefined, r), /[Pp]esc|peces/); assert.ok(s.inventory.fish > 0);
  gather(s, undefined, r); s.news.length = 0; for (let i = 0; i < (7 + BITE) * 20; i++) tick(s, STILL, 0.05, r); assert.equal(p.fishing, null); assert.match(s.news.join(), /Se escapó/); gather(s); tick(s, { x: 0, y: -1 }, 0.05, r); assert.equal(p.fishing, null, 'moverse la suelta');
});

test('animales de granja: comen de tu mano, te siguen, se quedan y dan algo cada día', () => {
  const s = clear(), r = rng(5), p = s.player, a = beast(s, 'chicken', 49, 48); s.inventory.berries = 9;
  for (let i = 0; i < TRUST; i++) { assert.equal(nearbyTarget(s).kind, 'feed'); gather(s); } assert.ok(a.tame && a.follow); assert.equal(s.inventory.berries, 9 - TRUST);
  for (let i = 0; i < 200; i++) tick(s, { x: 0.7, y: 0.7 }, 0.05, r); assert.ok(Math.hypot(a.x - p.x, a.y - p.y) < 3, 'te sigue'); for (let i = 0; i < 20; i++) tick(s, STILL, 0.05, r); assert.equal(nearbyTargets(s).find(t => t.animal)?.kind, 'lead'); gather(s, { kind: 'lead', animal: a }); assert.equal(a.follow, false);
  const home = { ...a.home }; for (let i = 0; i < 1200; i++) { tick(s, STILL, 0.05, r); assert.ok(Math.hypot(a.x - home.x, a.y - home.y) < 5); }
  sleep(s, r); assert.ok(a.ready); Object.assign(p, { x: a.x, y: a.y + 0.6 }); const eggs = s.inventory.egg; gather(s, nearbyTargets(s).find(t => t.kind === 'collect')); assert.equal(s.inventory.egg, eggs + 1); assert.equal(a.ready, false);
});

test('una cerca con puerta guarda a los animales y deja pasar a la familia', () => {
  const s = clear(), r = rng(9); for (let i = 0; i < 4; i++) { add(s, 'fence', 50.5 + i, 44); add(s, i === 1 ? 'gate' : 'fence', 50.5 + i, 48); add(s, 'fence', 50, 44.5 + i); add(s, 'fence', 54, 44.5 + i); }
  const cow = beast(s, 'cow', 52, 46, { tame: true, trust: TRUST }), hen = beast(s, 'chicken', 51.5, 46.5, { tame: true, trust: TRUST }); Object.assign(s.player, { x: 52, y: 52 });
  for (let i = 0; i < 3000; i++) { tick(s, STILL, 0.05, r); for (const a of [cow, hen]) assert.ok(a.x > 50.2 && a.x < 53.8 && a.y > 44.2 && a.y < 47.8, `${a.kind} ${a.x},${a.y}`); }
  Object.assign(s.player, { x: 51.5, y: 49 }); for (let i = 0; i < 30; i++) walk(s, s.player, 0, -1, 0.1); assert.ok(s.player.y < 47, 'tú sí pasas'); hen.follow = true; hen.beast = false; for (let i = 0; i < 120; i++) { walk(s, s.player, 0, 1, 0.08); tick(s, STILL, 0.05, r); } assert.ok(hen.y > 48, 'si te sigue, sale contigo');
});

test('caza: corriendo huyen, despacio te acercas; el jabalí embiste pero no mata', () => {
  const run = m => { const s = clear(); Object.assign(s.player, { x: 48, y: 40 }); const a = beast(s, 'deer', 48, 47); let min = 99; for (let i = 0; i < 400; i++) { const d = Math.hypot(a.x - s.player.x, a.y - s.player.y); min = Math.min(min, d); tick(s, { x: -m * 0.89, y: m * 0.45 }, 0.05, rng(2)); } return min; };
  assert.ok(run(1) > 3, 'si corres, huye'); assert.ok(run(0.4) < 2.4, `si vas despacio, te acercas (${run(0.4)})`);
  const s = clear(), rabbit = beast(s, 'rabbit', 48.8, 48); assert.equal(nearbyTarget(s).kind, 'hunt'); assert.match(gather(s), /1 de carne/); assert.equal(s.animals.includes(rabbit), false); assert.equal(s.inventory.meat, 1);
  const boar = beast(s, 'boar', 50, 48), before = s.player.needs.energy; for (let i = 0; i < 80; i++) tick(s, STILL, 0.05, rng(4)); s.player.x = boar.x - 1; s.player.y = boar.y; boar.calm = 0; for (let i = 0; i < 40; i++) tick(s, STILL, 0.05, rng(4)); assert.ok(s.player.needs.energy < before && s.player.needs.energy > 50); assert.ok(isFree(s, s.player.x, s.player.y));
});

test('el zorro roba de noche si no hay luz junto al almacén', () => {
  const night = light => { const s = clear(), r = rng(11); add(s, 'chest', 52.5, 45.5); if (light) add(s, 'torch', 53.5, 47.5); Object.assign(s.inventory, { berries: 0, egg: 9 }); Object.assign(s.player, { x: 46, y: 51 }); for (const c of s.twins) c.needs = { hunger: 0, thirst: 0, energy: 100, social: 0, fun: 0 }; s.minute = 1231; let seen = false; for (let i = 0; i < 82 * 20; i++) { tick(s, STILL, 0.05, r); seen ||= s.animals.some(a => a.kind === 'fox'); } return { s, seen }; };
  const dark = night(false); assert.ok(dark.seen); assert.match(dark.s.news.join(), /zorro/); assert.equal(dark.s.animals.some(a => a.kind === 'fox'), false, 'se va'); const lit = night(true); assert.ok(!lit.seen); assert.equal(lit.s.inventory.egg >= 7, true);
  const s = clear(); add(s, 'chest', 52.5, 45.5); s.inventory.egg = 9; let stolen = 0; const luck = rng(8); for (let i = 0; i < 40; i++) { s.minute = 1300; s.inventory.egg = 9; sleep(s, luck); stolen += s.inventory.egg < 9; } assert.ok(stolen > 5 && stolen < 35, `${stolen}`);
});

test('la familia atiende el huerto, cocina, pesca y recoge huevos sola', () => {
  const s = newState(), r = rng(12); for (let i = 0; i < 3; i++) familyEvent(s, r); const done = new Set();
  const spot = (type, x, y) => { for (let d = 0; d < 9; d++) for (const [a, b] of [[d, 0], [0, d], [-d, 0], [0, -d], [d, d], [-d, -d]]) if (!camp.placePlan(s, type, x + a, y + b)) { const p = s.structures.at(-1); for (const k in p.plan.need) p.plan.need[k] = 0; camp.finishBuild(s, p); return p; } assert.fail(type); };
  spot('chest', 49.5, 45.5); spot('fire', 46.5, 45.5); spot('well', 45.5, 49.5); spot('garden', 51, 49); spot('garden', 53, 52); s.inventory.rod = 1; s.inventory.seeds = 8; s.inventory.berries = 0;
  const hen = beast(s, 'chicken', s.structures[0].x + 1.5, s.structures[0].y + 1.5, { tame: true, trust: TRUST }); let crops = 0;
  for (let day = 0; day < 4; day++) { for (let i = 0; i < 430 * 10; i++) { tick(s, STILL, 0.1, r); for (const c of camp.workers(s)) { if (c.act) { done.add(c.act.kind); assert.ok(activity(c), c.act.kind); } } } crops = Math.max(crops, s.inventory.veg); sleep(s, r); }
  for (const k of ['sow', 'wet', 'harvest', 'cook', 'fetch', 'pick', 'fish', 'collect', 'meal']) assert.ok(done.has(k), `nadie hizo: ${k}`);
  for (const k in s.inventory) assert.ok(Number.isInteger(s.inventory[k]) && s.inventory[k] >= 0, k); assert.ok(s.twins.every(c => c.bond > 60), s.twins.map(c => c.bond).join()); assert.ok(hen.tame);
});

test('las gemelas saben cazar conejos', () => {
  const s = clear(), r = rng(3), y = s.twins[1]; Object.assign(y, { x: 49, y: 49 }); const a = beast(s, 'rabbit', 54, 48); y.act = { kind: 'hunt', animal: a, follow: a, reach: 0.9, time: 0.05 }; Object.assign(y.needs, { hunger: 0, thirst: 0 });
  let got = false; for (let i = 0; i < 20 * 25 && !got; i++) { tick(s, STILL, 0.05, r); got = y.carry?.type === 'meat'; } assert.ok(got); for (let i = 0; i < 20 * 20 && y.carry; i++) tick(s, STILL, 0.05, r); assert.equal(s.inventory.meat, 1);
});

test('el bosque se puebla cerca, sin meter animales al agua ni encerrarlos', () => {
  for (const seed of [1, 2, 3, 4]) { const s = newState(); farm.stockAnimals(s, rng(seed)); for (const k in BEASTS) assert.equal(s.animals.filter(a => a.kind === k).length, BEASTS[k].wild, k); for (const a of s.animals) { assert.ok(isFree(s, a.x, a.y), a.kind); if (BEASTS[a.kind].farm) assert.ok(findRoute(s, HOME, a, 1.5), a.kind); } const n = s.animals.length; farm.stockAnimals(s, rng(seed)); assert.equal(s.animals.length, n); }
});

test('guardar conserva animales, cultivos, giros, metas y la bufanda regalada; lo raro se descarta', () => {
  const s = clear(); deck(s, 50, 44, 2, 2); add(s, 'table', 51, 44.5, true); const g = add(s, 'garden', 47, 45); g.crop = { g: 1, wet: true }; beast(s, 'cow', 60.123, 50.5, { tame: true, trust: TRUST, ready: true, days: 1 }); beast(s, 'deer', 70, 70); s.inventory.wool = 2; craft(s, 'scarf'); const love = s.twins[0].bond; assert.match(gift(s, s.twins[0]), /bufanda/); assert.equal(s.twins[0].bond, love + 15); assert.match(gift(s, s.twins[0]), /nada que regalar/); farm.checkGoals(s, true); s.done.fish = true; s.settings.view = 'tall'; s.settings.zoom = 1.6;
  const raw = JSON.parse(serialize(s, 5)), b = normalize(raw, 5); assert.deepEqual(b.structures, s.structures); assert.deepEqual(b.animals.map(a => [a.kind, a.x, a.tame, a.ready]), [['cow', 60.12, true, true], ['deer', 70, false, false]]); assert.ok(b.done.fish && b.goals.includes('pond')); assert.deepEqual([b.settings.view, b.settings.zoom], ['tall', 1.6]);
  raw.animals.push({ kind: 'dragon', x: 1, y: 1 }, { kind: 'fox', x: 5, y: 5 }, { kind: 'cow', x: null }, 5, { kind: 'pig', x: 50, y: 40, home: 7, trust: 'x', tame: true }); raw.structures.push({ type: 'wall', x: 50.3, y: 51.4 }, { type: 'garden', x: 40, y: 40, crop: { g: 99, wet: 'si' } }, { type: 'wall', x: 50, y: 60.5, flip: true }); raw.goals = 'x'; raw.done = [1];
  const c = normalize(raw, 5); assert.equal(c.animals.length, 3); assert.deepEqual([c.structures.at(-3).x, c.structures.at(-3).y], [50, 51.5]); assert.deepEqual(c.structures.at(-2).crop, { g: 2, wet: false }); assert.equal(c.structures.at(-1).flip, undefined); for (let i = 0; i < 50; i++) tick(c, { x: 1, y: 0 }, 0.05, rng(i));
});

test('cientos de piezas no frenan el juego', () => {
  const s = newState(), r = rng(2); for (let i = 0; i < 5; i++) familyEvent(s, r); farm.stockAnimals(s, r); let n = 0; for (let y = 34; y < 62 && n < 900; y++) for (let x = 34; x < 62; x++) { if (!camp.placePlan(s, (x + y) % 5 ? 'floor' : 'way_sand', x + 0.5, y + 0.5)) { const b = s.structures.at(-1); for (const k in b.plan.need) b.plan.need[k] = 0; camp.finishBuild(s, b); n++; } }
  for (let i = 0; i < 40; i++) camp.placePlan(s, 'wall', 36 + (i % 20), 40.5 + Math.floor(i / 20) * 4); assert.ok(n > 300, `${n}`); navOf(s); const t0 = performance.now(); for (let i = 0; i < 1200; i++) tick(s, { x: Math.cos(i / 40), y: Math.sin(i / 40) }, 0.033, r); const ms = (performance.now() - t0) / 1200; assert.ok(ms < 4, `${ms.toFixed(2)} ms por cuadro`);
});

test('todo lo que se construye y se guarda tiene nombre, dibujo y tamaño', () => {
  const draw = { shelter: 'atlas', way_dirt: 'way_dirt' }; for (const [type, b] of Object.entries(BUILDS)) { assert.ok(b.name && b.size.length === 2, type); if (draw[type] !== 'atlas') assert.ok(KIT[type] || KIT[type + '0'], `falta el dibujo de ${type}`); for (const k in b.cost) assert.ok(ITEM_NAMES[k], k); }
  for (const k in newState().inventory) assert.ok(ITEM_NAMES[k], k); for (const k in BEASTS) for (let i = 0; i < 4; i++) assert.ok(KIT[k + i], k + i); assert.ok(SOLID.wall <= 0.1, 'si no, no se cabría por la entrada'); assert.ok(SIGHTS.length);
});
