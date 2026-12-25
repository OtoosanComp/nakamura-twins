import test from 'node:test';
import { CAST } from '../src/cast.js';
import assert from 'node:assert/strict';
import { newState, normalize, serialize, save, load, KEY, BACKUP, BROKEN, OLD_KEY } from '../src/state.js';
import { tick, sleep, applyOffline, advanceClock, gather, eat, drink, care, familyEvent, nearbyTarget, fallsAsleep } from '../src/sim.js';
import { isFree, nearestRiver, screenToWorldDir, toScreen, walk, findRoute, setAmount, navOf, SIGHTS, FORDS, LANDMARKS } from '../src/world.js';
import { NEKO, PLAYER_SPEED, HOME, MAP, BUILDS } from '../src/config.js';
import * as camp from '../src/camp.js';

const STILL = { x: 0, y: 0 };
function rng(seed = 7) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }
function memory(init = {}) { const m = { ...init }; return { m, getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; }
const inside = (s, c) => isFree(s, c.x, c.y, 0.25 - 0.02);

test('el joystick mueve hacia donde apunta en la pantalla, sin ventaja en diagonal', () => {
  for (const [x, y] of [[0, -1], [1, 0], [0, 1], [-1, 0], [0.7, 0.7], [1, 1]]) {
    const d = screenToWorldDir(x, y), q = toScreen(d.x, d.y), l = Math.hypot(q.x, q.y), m = Math.hypot(x, y);
    assert.ok(Math.abs(q.x / l - x / m) < 1e-9 && Math.abs(q.y / l - y / m) < 1e-9);
    assert.ok(Math.abs(Math.hypot(d.x, d.y) - 1) < 1e-9 && d.m <= 1);
  }
});

test('nadie atraviesa árboles, río ni límites', () => {
  const s = newState(), r = rng();
  for (let i = 0; i < 400; i++) {
    const a = r() * 6.28, input = { x: Math.cos(a), y: Math.sin(a) };
    for (let k = 0; k < 40; k++) { tick(s, input, 0.033, r); assert.ok(inside(s, s.player), `Otoosan en ${s.player.x},${s.player.y}`); for (const c of s.twins) assert.ok(inside(s, c), c.name); }
  }
});

test('se desliza alrededor de un árbol en vez de quedarse pegado', () => {
  const s = newState(); s.resources = [{ id: 't', type: 'tree', x: HOME.x + 2, y: HOME.y, amount: 3, max: 3 }];
  for (let i = 0; i < 60; i++) walk(s, s.player, 1, 0.02, 0.1);
  assert.ok(s.player.x > HOME.x + 3);
});

test('ritmo: hambre y sed tardan más de 25 minutos en ser críticas', () => {
  const s = newState();
  for (let i = 0; i < 25 * 60 * 10; i++) tick(s, STILL, 0.1, rng(i));
  assert.ok(s.player.needs.hunger < 90 && s.player.needs.thirst < 90 && s.player.needs.energy > 50, JSON.stringify(s.player.needs));
});

test('las gemelas se cuidan solas durante 3 horas de juego', () => {
  for (const seed of [1, 2, 3]) {
    const s = newState(), r = rng(seed), kinds = { tsuki: new Set(), yami: new Set() };
    let worst = 0, tired = 100;
    for (let i = 0; i < 3 * 3600 * 10; i++) {
      tick(s, STILL, 0.1, r);
      for (const c of s.twins) { if (c.act) kinds[c.id].add(c.act.kind); worst = Math.max(worst, c.needs.hunger, c.needs.thirst); tired = Math.min(tired, c.needs.energy); }
    }
    assert.ok(worst < 90, `semilla ${seed}: peor necesidad ${worst}`); assert.ok(tired > 5, `semilla ${seed}: energía mínima ${tired}`);
    for (const k of ['drink', 'meal', 'rest', 'sleep', 'pick', 'otoosan', 'sister', 'explore', 'observe']) assert.ok(kinds.tsuki.has(k) && kinds.yami.has(k), k);
  }
});

test('buscar a Otoosan lleva hasta donde está él de verdad', () => {
  const s = newState(); s.resources = []; Object.assign(s.player, { x: 62, y: 36 });
  const y = s.twins[1]; y.act = { kind: 'otoosan', follow: 'player', reach: 2, time: 20, best: Infinity, stuck: 0 };
  let near = false; for (let i = 0; i < 80 && !near; i++) { tick(s, STILL, 0.1, rng()); near = Math.hypot(y.x - 62, y.y - 36) < 2.5; }
  assert.ok(near);
});

test('las nekomimis son más ágiles y fuertes que Otoosan', () => {
  for (const id of ['tsuki', 'yami']) { assert.ok(NEKO[id].run > PLAYER_SPEED); assert.ok(NEKO[id].tire < 1); }
  const s = newState(); s.resources = [{ id: 't', type: 'tree', x: HOME.x + 1, y: HOME.y, amount: 3, max: 3 }];
  for (const c of s.twins) c.x = 70;
  gather(s); assert.equal(s.resources[0].amount, 2);
  s.twins[0].x = HOME.x + 1; s.twins[0].y = HOME.y + 1; assert.match(gather(s), /Cayó.*Tsuki te ayudó/); assert.equal(s.resources[0].amount, 0); assert.equal(s.items.length, 3);
});

test('Otoosan puede comer y beber', () => {
  const s = newState(); s.player.needs.hunger = s.player.needs.thirst = 80;
  eat(s, s.player); assert.equal(s.player.needs.hunger, 55); assert.equal(s.inventory.berries, 1);
  assert.match(drink(s, s.player), /No tienes agua/);
  const bank = nearestRiver(HOME.x, HOME.y); Object.assign(s.player, { x: bank.x, y: bank.y - bank.w - 0.5 });
  drink(s, s.player); assert.equal(s.player.needs.thirst, 20);
});

test('el día cambia a medianoche y las bayas rebrotan', () => {
  const s = newState(), b = s.resources.find(r => r.type === 'berry'), t = s.resources.find(r => r.type === 'tree');
  b.amount = t.amount = 0; s.minute = 1439; advanceClock(s, 2);
  assert.deepEqual([s.day, s.minute, b.amount, t.amount], [2, 1, b.max, 0]);
});

test('dormir nunca genera descendencia y siempre despierta a las 08:00', () => {
  const s = newState();
  for (const m of [100, 480, 1300]) { s.minute = m; for (let i = 0; i < 100; i++) sleep(s); assert.equal(s.minute, 480); }
  assert.equal(s.children.length, 0); assert.equal(s.player.needs.energy, 100);
});

test('evento familiar: explícito y con máximo de 7', () => {
  const s = newState(); for (let i = 0; i < 12; i++) familyEvent(s);
  assert.equal(s.children.length, 7); assert.equal(new Set(s.children.map(c => c.id)).size, 7);
  for (let i = 0; i < 3000; i++) tick(s, STILL, 0.05, rng(i)); for (const c of s.children) assert.ok(inside(s, c));
});

const STUFF = { wood: 200, stone: 100, fiber: 100, berries: 0, water: 0, fish: 0, rope: 0 };
const clear = () => { const s = newState(); s.resources = []; return s; };
// Piso de w x h losetas ya terminado, desde la loseta (x, y).
const deck = (s, x, y, w, h) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) s.structures.push({ type: 'floor', x: x + i + 0.5, y: y + j + 0.5 }); };
const built = (s, type, x, y) => { assert.equal(camp.placePlan(s, type, x, y), null); const b = s.structures.at(-1); for (const k in b.plan.need) b.plan.need[k] = 0; camp.finishBuild(s, b); return b; };

test('Otoosan puede construir solo: talar, cargar, entregar y martillar', () => {
  const s = clear(); s.twins = []; s.resources = [{ id: 't', type: 'tree', look: 'oak1', x: HOME.x + 1, y: HOME.y, amount: 3, max: 3 }];
  for (let i = 0; i < 3; i++) gather(s); assert.equal(s.items.length, 3); assert.equal(s.inventory.wood, 0);
  Object.assign(s.player, { x: s.items[1].x, y: s.items[1].y }); let n = 0; while (s.items.length && n++ < 3) gather(s);
  assert.deepEqual(s.player.carry, { type: 'log', n: 3 }); assert.equal(JSON.parse(serialize(s)).inventory.wood, 6, 'lo que carga no se pierde al guardar');
  assert.equal(camp.placePlan(s, 'chest', 52.5, 48.5), null); Object.assign(s.player, { x: 51.3, y: 48.5 });
  assert.match(gather(s), /Entregaste/); assert.equal(s.player.carry, null); assert.equal(s.inventory.wood, 2, 'lo que sobra se guarda');
  for (let i = 0; i < BUILDS.chest.work; i++) { assert.equal(nearbyTarget(s).kind, 'hammer'); gather(s); }
  assert.equal(camp.plansOf(s).length, 0); assert.ok(!isFree(s, 52.5, 48.5)); assert.equal(camp.campOf(s).x, 52.5);
});

test('la familia recoge troncos, lleva materiales y termina los planos sola', () => {
  for (const seed of [1, 2, 3]) {
    const s = newState(), r = rng(seed); for (let i = 0; i < 4; i++) familyEvent(s, r);
    for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) assert.equal(camp.placePlan(s, 'floor', 49.5 + i, 45.5 + j), null);
    for (const [k, x, y] of [['bed', 50, 46], ['cot', 51.5, 45.5], ['cot', 52.5, 45.5]]) assert.equal(camp.placePlan(s, k, x, y), null);
    Object.assign(s.inventory, { wood: 6, fiber: 20 }); for (let i = 0; i < 12; i++) s.items.push({ type: 'log', x: 44 + i * 0.4, y: 51 });
    let worked = false;
    for (let i = 0; i < 400 * 20 && camp.plansOf(s).length; i++) { tick(s, STILL, 0.05, r); worked ||= s.children.some(c => c.carry); for (const c of [...s.twins, ...s.children]) assert.ok(inside(s, c), c.name); }
    assert.equal(camp.plansOf(s).length, 0, `semilla ${seed}`); assert.ok(worked, 'las hijas también cargan');
    const total = s.inventory.wood + 2 * s.items.length + JSON.parse(serialize(s)).inventory.wood - s.inventory.wood; assert.equal(total, 6 + 24 - 12 - 6 - 4, 'no se crea ni se pierde madera');
  }
});

test('dónde se puede construir', () => {
  const s = newState(), w = nearestRiver(HOME.x, HOME.y); assert.match(camp.cannotPlace(s, 'floor', Math.floor(w.x) + 0.5, Math.floor(w.y) + 0.5), /agua/); assert.match(camp.cannotPlace(s, 'floor', 0.5, 40.5), /termina/);
  const t = s.resources.find(r => r.type === 'tree'); assert.match(camp.cannotPlace(s, 'floor', Math.floor(t.x) + 0.5, Math.floor(t.y) + 0.5), /estorba/);
  const e = clear(); assert.match(camp.placePlan(e, 'bed', 50, 46), /piso/); deck(e, 49, 45, 2, 2); assert.equal(camp.placePlan(e, 'bed', 50, 46), null); assert.match(camp.placePlan(e, 'cot', 49.5, 45.5), /ocupado/); assert.match(camp.placePlan(e, 'floor', 49.5, 45.5), /ocupado/);
  assert.ok(isFree(e, 50, 46), 'un plano no estorba el paso');
});

test('quitar devuelve los materiales y libera el paso', () => {
  const s = clear(); deck(s, 49, 45, 2, 2); const bed = built(s, 'bed', 50, 46), wood = s.inventory.wood; findRoute(s, HOME, { x: 50, y: 40 }, 0.5); assert.ok(!isFree(s, 50, 46));
  assert.match(camp.removeBuild(s, camp.buildAt(s, 49.5, 45.5)), /Cama/); assert.equal(s.inventory.wood, wood + 6); assert.ok(isFree(s, 50, 46)); assert.equal(findRoute(s, { x: 50, y: 49 }, { x: 50, y: 43 }, 0.3).length, 1);
  assert.ok(!s.structures.includes(bed)); assert.match(camp.removeBuild(s, camp.buildAt(s, 49.5, 45.5)), /Piso/);
  assert.equal(camp.placePlan(s, 'chest', 45.5, 45.5), null); const before = s.inventory.wood; camp.removeBuild(s, camp.buildAt(s, 45.5, 45.5)); assert.equal(s.inventory.wood, before, 'un plano sin material no regala nada');
});

test('construir encima de alguien lo aparta y no lo encierra', () => {
  const s = clear(); Object.assign(s.player, { x: 46.5, y: 44.5 }); Object.assign(s.twins[0], { x: 46.6, y: 44.6 }); built(s, 'well', 46.5, 44.5); assert.ok(inside(s, s.player) && inside(s, s.twins[0]));
});

test('pedidos: agua en la mañana, comida en la tarde y camas en la noche', () => {
  const s = clear(), r = rng(4); familyEvent(s, r); Object.assign(s.inventory, { berries: 0, water: 0 }); tick(s, STILL, 0.01, r);
  assert.deepEqual([s.order.kind, s.order.left.length], ['water', 3]); s.inventory.water = 1; drink(s, s.children[0]); assert.equal(s.order.left.length, 2);
  s.minute = 779.9; const low = s.twins[0].bond; for (const c of s.twins) c.dry = 9; tick(s, STILL, 0.1, r);
  assert.equal(s.order.kind, 'food'); assert.equal(s.twins[0].bond, low - 8); assert.match(s.news.join(), /Faltó agua para Tsuki y Yami/);
  s.inventory.berries = 3; for (const c of [...s.twins, ...s.children]) eat(s, c); assert.equal(s.order.left.length, 0); s.minute = 1139.9; tick(s, STILL, 0.1, r); assert.match(s.news.join(), /Todas comieron/);
  assert.deepEqual([s.order.kind, s.order.left.length], ['bed', 3]); deck(s, 49, 45, 3, 2); built(s, 'bed', 50, 46); built(s, 'cot', 51.5, 45.5); tick(s, STILL, 0.1, r); assert.equal(s.order.left.length, 0);
});

test('de noche cada quien duerme en su cama y se levanta por la mañana', () => {
  const s = clear(), r = rng(6); for (let i = 0; i < 2; i++) familyEvent(s, r); deck(s, 49, 45, 4, 2); built(s, 'bed', 50, 46); built(s, 'cot', 51.5, 45.5); s.minute = 1200;
  for (let i = 0; i < 90 * 20; i++) tick(s, STILL, 0.05, r);
  const sleeping = c => c.act?.kind === 'sleep' && c.act.there; for (const c of [...s.twins, s.children[0]]) assert.ok(sleeping(c) && c.act.bed, c.name); assert.ok(sleeping(s.children[1]) && !s.children[1].act.bed, 'sin cama duerme en el suelo');
  assert.notEqual(s.twins[0].act.slot, s.twins[1].act.slot); s.minute = 400; s.day++; for (let i = 0; i < 40; i++) tick(s, STILL, 0.05, r); for (const c of s.twins) assert.notEqual(c.act?.kind, 'sleep');
});

test('consecuencias suaves: si las descuidas dejan de ayudar, pero nadie muere y se puede arreglar', () => {
  const s = newState(), r = rng(8), y = s.twins[1]; for (const c of s.twins) c.bond = 20; s.minute = 500; for (let i = 0; i < 6; i++) s.items.push({ type: 'log', x: 46 + i * 0.4, y: 50 });
  for (let i = 0; i < 60 * 20; i++) { tick(s, STILL, 0.05, r); assert.ok(s.twins.every(c => !c.carry && c.act?.kind !== 'build')); } assert.equal(s.items.length, 6);
  for (let i = 0; i < 12; i++) { y.needs.social = 60; Object.assign(s.player, { x: y.x, y: y.y }); for (const t of s.twins) if (t !== y) t.x = 70; care(s); } assert.ok(y.bond > 35);
  for (let d = 0; d < 40; d++) sleep(s); for (const c of s.twins) assert.ok(c.bond >= 0 && Number.isFinite(c.bond)); assert.equal(s.twins.length, 2);
});

test('las estructuras, troncos y el cariño se guardan; los datos raros se descartan', () => {
  const s = clear(); deck(s, 49, 45, 2, 2); camp.placePlan(s, 'bed', 50, 46); s.structures.at(-1).plan.need.wood = 2; s.items.push({ type: 'log', x: 47, y: 50 }); s.twins[0].bond = 41; tick(s, STILL, 0.01, rng());
  const raw = JSON.parse(serialize(s, 9)), b = normalize(raw, 9); assert.deepEqual([b.structures, b.items, b.twins[0].bond, b.order], [s.structures, s.items, 41, s.order]);
  raw.structures.push({ type: 'constructor', x: 1, y: 1 }, { type: 'bed', x: 'a', plan: { need: { wood: -5 }, work: 'x' } }); raw.items.push({ type: 'log', x: null }, 7); raw.order = { phase: 'x' }; const c = normalize(raw, 9);
  assert.equal(c.items.length, 1); assert.equal(c.order, null); assert.ok(c.structures.every(o => BUILDS[o.type] && Number.isFinite(o.x))); tick(c, STILL, 0.1, rng());
});

const put = (s, type, x, y, extra) => { const o = { id: `${type}${x}_${y}`, type, look: type === 'tree' ? 'oak1' : type, x, y, amount: 3, max: 3, ...extra }; s.resources.push(o); return o; };
const sameNav = s => assert.deepEqual(navOf(s), navOf({ ...s, resources: s.resources.map(r => ({ ...r })) }), 'las rutas coinciden con el terreno');

test('los árboles talados rebrotan lejos, pero nunca a 6 cuadros del campamento', () => {
  const s = clear(); deck(s, 60, 48, 1, 1); const cut = { amount: 0 };
  const inside6 = [put(s, 'tree', 66.9, 48.5, cut), put(s, 'tree', 60.5, 42.2, cut)], far = [put(s, 'tree', 68, 48.5, cut), put(s, 'tree', 75, 60, cut)]; navOf(s);
  for (let d = 0; d < 40; d++) sleep(s);
  assert.deepEqual(inside6.map(r => r.amount), [0, 0]); assert.deepEqual(far.map(r => r.amount), [3, 3]); assert.ok(!isFree(s, 75, 60)); sameNav(s);
  const back = put(s, 'tree', 80, 40, cut), me = s.player; Object.assign(me, { x: 80.5, y: 40 }); for (let d = 0; d < 40; d++) sleep(s); assert.equal(back.amount, 0, 'no crece encima de nadie');
});

test('construir limpia un cuadro alrededor y guarda lo que había; con la herramienta se quita lo demás', () => {
  const s = clear(), on = put(s, 'berry', 50.5, 46.4), beside = put(s, 'berry', 51.8, 46.5), away = put(s, 'berry', 53.4, 46.5), grass = put(s, 'grass', 50.5, 45.3), stump = put(s, 'tree', 51.6, 47, { amount: 0 }); navOf(s);
  const { berries, fiber } = s.inventory; assert.equal(camp.placePlan(s, 'floor', 50.5, 46.5), null);
  assert.deepEqual([on, beside, away, grass].map(r => r.amount), [-1, -1, 3, -1]); assert.deepEqual([s.inventory.berries, s.inventory.fiber], [berries + 6, fiber + 3]); assert.ok(isFree(s, 50.5, 46.5)); sameNav(s);
  assert.match(camp.uproot(s, camp.plantAt(s, 53.2, 46.6)), /arbusto.*3 bayas/); assert.equal(camp.plantAt(s, 53.2, 46.6), undefined || null); sleep(s); assert.equal(away.amount, -1, 'no vuelve al día siguiente'); assert.equal(stump.amount, 0); sameNav(s);
});

test('un campamento de la versión anterior también queda limpio, y lo quitado se guarda', () => {
  const s = newState(), bush = s.resources.find(r => r.type === 'berry'), other = s.resources.filter(r => r.type === 'berry')[5]; camp.uproot(s, other);
  const raw = JSON.parse(serialize(s)); raw.structures.push({ type: 'floor', x: Math.floor(bush.x) + 0.5, y: Math.floor(bush.y) + 0.5 });
  const n = normalize(raw), get = (s, r) => s.resources.find(o => o.id === r.id).amount; assert.equal(get(n, bush), -1); assert.equal(get(n, other), -1);
  const again = normalize(JSON.parse(serialize(n))); assert.deepEqual(again.inventory, n.inventory, 'no regala bayas cada vez que cargas');
});

test('Otoosan se acuesta: de día es siesta, de noche pasa al día siguiente', () => {
  const s = clear(); deck(s, 49, 45, 2, 2); const bed = built(s, 'bed', 50, 46); Object.assign(s.player, { x: 50, y: 47.4 }); s.player.needs.energy = 40;
  assert.equal(nearbyTarget(s).kind, 'bed'); assert.match(gather(s), /acostaste/); for (let i = 0; i < 100; i++) tick(s, STILL, 0.05, rng()); assert.ok(s.player.needs.energy > 49); assert.equal(fallsAsleep(s), false);
  assert.equal(nearbyTarget(s).kind, 'up'); tick(s, { x: 0, y: 1 }, 0.05, rng()); assert.equal(s.player.bed, null, 'moverse lo levanta');
  Object.assign(s.player, { x: 50, y: 47.4 }); s.minute = 1200; assert.match(gather(s), /Buenas noches/); assert.equal(fallsAsleep(s), false); for (let i = 0; i < 50; i++) tick(s, STILL, 0.05, rng()); assert.equal(fallsAsleep(s), true);
  assert.ok(!('bed' in JSON.parse(serialize(s)).player)); sleep(s); assert.deepEqual([s.day, s.minute, s.player.bed, s.player.needs.energy], [2, 480, null, 100]);
  gather(s); assert.ok(s.player.bed); camp.removeBuild(s, bed); tick(s, STILL, 0.05, rng()); assert.equal(s.player.bed, null); assert.equal(s.children.length, 0, 'dormir nunca genera descendencia');
});

test('cuidar a quien elegiste, no a la más cercana', () => {
  const s = newState(), [t, y] = s.twins; Object.assign(t, { x: s.player.x + 1, y: s.player.y }); Object.assign(y, { x: s.player.x + 2, y: s.player.y }); y.needs.social = 60; care(s, y); assert.equal(y.needs.social, 38); y.x += 9; assert.match(care(s, y), /Acércate a Yami/);
});

test('offline: tope de 8 horas y sin llegar a niveles críticos', () => {
  const now = 1e12, s = newState(now - 1000 * 3600e3); s.player.needs.thirst = 69; s.twins[0].needs.hunger = 88;
  assert.equal(applyOffline(s, now), 8); assert.equal(s.player.needs.thirst, 70); assert.equal(s.twins[0].needs.hunger, 88); assert.equal(s.minute, 960);
  assert.equal(applyOffline(s, now - 5000), 0); // reloj del teléfono atrasado
});

test('guardar y cargar conserva la partida', () => {
  const st = memory(), s = newState(1000); s.inventory.wood = 9; s.day = 4; s.resources[3].amount = 0; familyEvent(s); s.settings.fps = 60;
  assert.ok(save(st, s, 1000)); const { state: b, status } = load(st, 1000);
  assert.equal(status, 'ok'); assert.equal(serialize(b, 1000), serialize(s, 1000)); assert.ok(st.m[KEY].length < 6000);
});

test('partida dañada: recupera el respaldo y aparta la rota', () => {
  const st = memory(), s = newState(); s.day = 3; save(st, s); s.day = 4; save(st, s);
  st.m[KEY] = '{"version":4,"da'; const r = load(st);
  assert.equal(r.status, 'backup'); assert.equal(r.state.day, 3); assert.ok(st.m[BROKEN]); assert.ok(!st.m[KEY]);
  save(st, r.state); assert.equal(JSON.parse(st.m[BACKUP]).day, 3); // la rota no pisa el respaldo
});

test('datos raros no rompen la carga', () => {
  for (const raw of ['null', '[]', '5', '{"version":99}', '{"version":3,"twins":null}', '{"version":2,"inventory":{}}', '{"version":3,"player":{"x":null,"needs":[]},"children":[null,3,{}],"structures":[{"type":"x"}],"minute":"a","resources":7}']) {
    const { state } = load(memory({ [KEY]: raw })); tick(state, STILL, 0.1, rng());
    for (const c of [state.player, ...state.twins, ...state.children]) assert.ok(Number.isFinite(c.x + c.needs.hunger), raw);
    for (const k in state.inventory) assert.ok(Number.isInteger(state.inventory[k]), raw);
  }
  const no = { getItem() { throw new Error('bloqueado'); } }; assert.equal(load(no).status, 'nostorage'); assert.equal(save(no, newState()), false);
});

test('migra partidas de la 0.2', () => {
  const old = { version: 2, day: 5, minute: 600, lastSeen: 5, player: { x: 20, y: 36.9, energy: 50, hunger: 40, thirst: 30 }, inventory: { wood: 7, rope: 1 }, structures: [{ type: 'fire', x: 25, y: 25 }],
    twins: [{ id: 'tsuki', x: 26, y: 22, needs: { hunger: 33 } }], children: [{ name: 'Peque 1', x: 24, y: 25, hair: '#c77955', needs: {} }], resources: [{ id: 'r5', amount: 0 }] };
  const { state: s, status } = load(memory({ [OLD_KEY]: JSON.stringify(old) }), 10);
  assert.equal(status, 'migrated'); assert.deepEqual([s.day, s.inventory.wood, s.inventory.berries, s.player.needs.hunger, s.twins[0].needs.hunger, s.children[0].hair], [5, 7, 2, 40, 33, 'copper']);
  assert.ok(inside(s, s.player)); assert.equal(s.structures.length, 1);
});

test('partida de la 0.3: el claro viejo queda en el centro y no se pierde nada', () => {
  const v3 = { version: 3, day: 9, minute: 700, lastSeen: 5, player: { x: 24, y: 24, needs: { hunger: 50, thirst: 10, energy: 70 } }, inventory: { wood: 31, stone: 12, fiber: 4, berries: 8, water: 3, rope: 2 },
    structures: [{ type: 'fire', x: 25.5, y: 25.5 }, { type: 'shelter', x: 24, y: 37 }, { type: 'shelter', x: 21, y: 26 }], twins: [{ id: 'yami', x: 10, y: 37, needs: { hunger: 5 } }],
    children: [1, 2, 3].map(i => ({ name: 'Peque ' + i, x: 5 * i, y: 40, hair: 'copper', needs: {} })), amounts: { r3: 0 }, settings: { fps: 60, quality: 2, visibleChildren: 7, meter: true } };
  const { state: s, status } = load(memory({ [KEY]: JSON.stringify(v3) }), 10);
  assert.equal(status, 'ok'); assert.deepEqual([s.version, s.day, s.children.length, s.settings.fps, s.settings.quality], [4, 9, 3, 60, 2]);
  assert.deepEqual(s.inventory, { wood: 31, stone: 12, fiber: 4, berries: 8, water: 3, fish: 0, rope: 2 }); assert.deepEqual([s.player.x, s.player.y], [HOME.x, HOME.y]);
  assert.equal(s.structures.length, 3); for (const c of [s.player, ...s.twins, ...s.children]) { assert.ok(inside(s, c), c.name); assert.ok(findRoute(s, HOME, c, 0.5), c.name); }
  const again = normalize(JSON.parse(serialize(s, 20)), 20); assert.deepEqual([again.player.x, again.structures], [s.player.x, s.structures]); // no se desplaza dos veces
});

test('el bosque es grande, igual en cada partida y tiene lo básico junto al claro', () => {
  const a = newState(), b = newState(); assert.deepEqual(a.resources, b.resources); a.resources[0].amount = 0; assert.notEqual(b.resources[0].amount, 0);
  assert.equal(new Set(a.resources.map(r => r.id)).size, a.resources.length);
  const near = {}; for (const r of a.resources) { assert.ok(nearestRiver(r.x, r.y).edge > 0.9); if (Math.hypot(r.x - HOME.x, r.y - HOME.y) < 11) near[r.type] = (near[r.type] || 0) + 1; }
  for (const k of ['tree', 'stone', 'berry', 'grass']) assert.ok(near[k] >= 3, `${k}: ${near[k]}`);
});

test('se puede llegar a todas las bayas y lugares, cruzando el río por los vados', () => {
  const s = newState();
  for (const b of s.resources.filter(r => r.type === 'berry')) assert.ok(findRoute(s, s.player, b, 1.2), `bayas en ${b.x},${b.y}`);
  for (const v of SIGHTS) { assert.ok(isFree(s, v.x, v.y), v.name); assert.ok(findRoute(s, s.player, v, 1), v.name); }
  const y = s.twins[1]; for (const f of FORDS) {
    Object.assign(y, f.line[0]); y.act = { kind: 'explore', x: f.line[1].x, y: f.line[1].y, reach: 0.4, time: 5 }; y.route = null; y.needs = { hunger: 0, thirst: 0, energy: 100, social: 0, fun: 0 };
    let wet = false; for (let i = 0; i < 300 && !(y.act?.there); i++) { tick(s, STILL, 0.05, rng(i)); wet ||= nearestRiver(y.x, y.y).edge < 0; assert.ok(inside(s, y)); }
    assert.ok(wet && Math.hypot(y.x - f.line[1].x, y.y - f.line[1].y) < 1.3, 'cruza el vado');
  }
});

test('Otoosan cruza un vado con el joystick sin saltos ni caer al agua', () => {
  for (const f of FORDS) for (const drift of [-0.5, 0, 0.5]) {
    const s = newState(), [a, b] = f.line, l = Math.hypot(b.x - a.x, b.y - a.y), dx = (b.x - a.x) / l, dy = (b.y - a.y) / l; Object.assign(s.player, a);
    s.resources = [];
    for (let i = 0; i < 80; i++) { const x = s.player.x, y = s.player.y; walk(s, s.player, dx - dy * drift, dy + dx * drift, 0.12); assert.ok(Math.hypot(s.player.x - x, s.player.y - y) < 0.5); assert.ok(inside(s, s.player)); }
    assert.ok((s.player.x - f.x) * dx + (s.player.y - f.y) * dy > 0.8, `desvío ${drift}`);
  }
});

test('las rutas rodean obstáculos y se actualizan al talar', () => {
  const s = newState(); s.resources = []; for (let i = -6; i <= 6; i++) s.resources.push({ id: 'w' + i, type: 'tree', x: 52, y: 48 + i * 0.8, amount: 1, max: 1 });
  const goal = { x: 56, y: 48 }, round = findRoute(s, HOME, goal, 0.4); assert.ok(round.length > 1);
  for (const r of s.resources.filter(r => Math.abs(r.y - 48) < 1)) setAmount(s, r, 0); assert.equal(findRoute(s, HOME, goal, 0.4).length, 1);
  const w = LANDMARKS[0]; assert.ok(!isFree(s, w.x, w.y)); assert.ok(!isFree(s, 0.5, 40) && !isFree(s, MAP, 40) && !isFree(s, NaN, 40));
});

test('siempre hay camino libre al empezar', () => {
  const s = newState(); for (const c of [s.player, ...s.twins]) assert.ok(inside(s, c), c.name); assert.equal(typeof (nearbyTarget(s)?.kind ?? ''), 'string');
});

test('cada personaje tiene todos sus cuadros y los pies bien apoyados', () => {
  for (const who of ['otoosan', 'tsuki', 'yami', 'lavender', 'copper']) for (const f of ['f0', 'f1', 'f2', 'fz', 'b0', 'b1', 'b2', 's0', 's1', 's2', 's3']) {
    const c = CAST[`${who}_${f}`]; assert.ok(c, `${who}_${f}`);
    const [, , w, h, ax, ay] = c; assert.ok(ax > 0 && ax < w && Math.abs(h - ay) < 4, `${who}_${f}`);
  }
});
