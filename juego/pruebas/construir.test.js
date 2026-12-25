// Pruebas del modo construir: trazos, imán, casas ya hechas, quitar, mover y deshacer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newState, serialize } from '../src/state.js';
import { tick, familyEvent, gather } from '../src/sim.js';
import { isFree, findRoute, navOf, nearestRiver } from '../src/world.js';
import { BUILDS, HOME } from '../src/config.js';
import { KIT } from '../src/kit.js';
import * as camp from '../src/camp.js';
import * as B from '../src/build.js';

const STILL = { x: 0, y: 0 };
function rng(seed = 7) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }
const clear = () => { const s = newState(); s.resources = []; return s; };
const draw = (s, id, a, b = a, opt) => { const v = B.preview(s, id, { x: a[0], y: a[1] }, { x: b[0], y: b[1] }, opt); if (!v.why) B.commit(s, v); return v; };
const oak = s => s.resources.find(r => r.type === 'tree' && r.look === 'oak1' && r.amount && Math.abs(r.x - HOME.x) < 20 && Math.abs(r.y - HOME.y) < 20 && nearestRiver(r.x, r.y).edge > 7); // un árbol lejos de la orilla
const count = (s, type) => s.structures.filter(b => b.type === type).length;
const finish = s => { for (const b of s.structures.filter(b => b.plan)) { for (const k in b.plan.need) b.plan.need[k] = 0; camp.finishBuild(s, b); } };
const sameNav = s => assert.deepEqual(navOf(s), navOf({ ...s, structures: s.structures.map(b => ({ ...b })), resources: s.resources.map(r => ({ ...r })) }), 'las rutas coinciden con el terreno');

test('un cuarto completo sale de un solo trazo, cerrado y con una entrada', () => {
  for (const [a, b] of [[[50.2, 42.8], [53.7, 45.1]], [[53.7, 45.1], [50.2, 42.8]]]) { // hacia cualquier lado
    const s = clear(), v = draw(s, 'room', a, b); assert.equal(v.why, null); assert.deepEqual([v.box.w, v.box.h], [4, 4], 'siempre de lado par, para que quepa el techo');
    assert.deepEqual([count(s, 'floor'), count(s, 'roof'), count(s, 'door'), count(s, 'wall') + count(s, 'window') + 1], [16, 4, 1, 16]); finish(s); sameNav(s);
    const inside = { x: v.box.x + 2, y: v.box.y + 2 }, out = { x: v.box.x + 2, y: v.box.y + 7 }, door = s.structures.find(b => b.type === 'door'); assert.ok(findRoute(s, out, inside, 0.4), 'se entra por la entrada'); assert.equal(door.y, v.box.y + 4, 'mira hacia abajo');
    camp.removeBuild(s, door); camp.placePlan(s, 'wall', door.x, door.y); finish(s); assert.equal(findRoute(s, out, inside, 0.4), null, 'no quedan huecos');
  }
});

test('un toque sin arrastrar pone un cuarto normal alrededor del dedo, y la entrada se puede girar', () => {
  for (let side = 0; side < 4; side++) {
    const s = clear(), v = draw(s, 'room', [50.4, 44.6], undefined, { side }); assert.deepEqual(v.box, { x: 48, y: 43, w: 4, h: 4 }); const d = s.structures.find(b => b.type === 'door');
    assert.deepEqual([d.x, d.y], [[50.5, 47], [52, 45.5], [50.5, 43], [48, 45.5]][side]);
  }
  const s = clear(), v = B.preview(s, 'room', { x: 40, y: 40 }, { x: 75, y: 75 }); assert.deepEqual([v.box.w, v.box.h], [12, 12], 'con tope'); assert.equal(v.why, null);
});

test('pegar otro cuarto comparte la pared y ampliar no duplica nada', () => {
  const s = clear(); draw(s, 'room', [50.5, 42.5], [53.5, 45.5]); const n = s.structures.length, next = draw(s, 'room', [54.5, 42.5], [57.5, 45.5], { side: 3 });
  assert.equal(next.why, null); assert.equal(count(s, 'floor'), 32); assert.equal(s.structures.filter(b => b.x === 54 && BUILDS[b.type].edge).length, 4, 'la pared de en medio es una sola'); assert.ok(s.structures.length < n * 2);
  finish(s); const again = B.preview(s, 'room', { x: 50.5, y: 42.5 }, { x: 53.5, y: 45.5 }); assert.match(again.why, /ya está puesto/); sameNav(s);
});

test('la ventana y la entrada buscan la pared más cercana; la puerta de cerca, la cerca', () => {
  const s = clear(); draw(s, 'room', [50.5, 42.5], [53.5, 45.5]); finish(s); const wall = s.structures.find(b => b.type === 'wall' && b.y === 42), total = s.structures.length;
  const v = draw(s, 'window', [wall.x + 0.2, wall.y + 0.7]); assert.deepEqual([v.list[0].x, v.list[0].y], [wall.x, wall.y]); assert.equal(s.structures.length, total, 'reemplaza, no encima'); assert.ok(!s.structures.includes(wall));
  assert.match(B.preview(s, 'window', { x: wall.x, y: wall.y }, { x: wall.x, y: wall.y }).why, /ya está puesto/);
  draw(s, 'pen', [60.5, 50.5], [64.5, 53.5]); assert.equal(count(s, 'gate'), 1); draw(s, 'gate', [60.3, 51.4]); assert.equal(count(s, 'gate'), 2); assert.equal(count(s, 'fence'), 16);
  draw(s, 'wall', [70.1, 50.2], [74.9, 50.4]); assert.equal(s.structures.filter(b => b.type === 'wall' && b.y === 50 && b.x > 70 && b.x < 75).length, 5, 'una línea recta de paredes');
});

test('el techo cubre el cuarto entero con un toque', () => {
  const s = clear(); draw(s, 'floor', [50.5, 42.5], [55.5, 45.5]); assert.equal(count(s, 'floor'), 24); const v = draw(s, 'roof', [52.2, 43.9]); assert.equal(v.why, null); assert.equal(count(s, 'roof'), 6);
  assert.match(B.preview(s, 'roof', { x: 52, y: 43 }, { x: 52, y: 43 }).why, /no tenga techo/); assert.match(B.preview(s, 'roof', { x: 70, y: 43 }, { x: 70, y: 43 }).why, /piso/);
});

test('las construcciones ya hechas caben, tienen camas para todos y se puede entrar', () => {
  for (const { id, items } of B.CATALOG) for (const t of items) { const o = B.toolOf(t); assert.ok(o.name && o.how && o.about, `${id}: ${t}`); if (!B.TOOLS[t]) assert.ok(KIT[t] || KIT[t + '0'] || t === 'shelter', t); }
  for (const id of ['hut', 'home', 'barn', 'yard', 'plots', 'starter']) {
    const s = clear(), v = draw(s, id, [60.5, 50.5]); assert.equal(v.why, null, id); assert.ok(v.all.every(p => !p.why && !p.skip), id); assert.deepEqual(v.cost, B.setCost(id)); finish(s); sameNav(s);
    for (const b of s.structures) if (['bed', 'cot', 'table', 'chest', 'garden', 'fire'].includes(b.type)) assert.ok(findRoute(s, { x: v.box.x + v.box.w / 2, y: v.box.y + v.box.h + 2 }, b, camp.girth(b) + 0.9), `${id}: se llega a ${b.type}`);
  }
  const s = clear(); for (let i = 0; i < 7; i++) familyEvent(s, rng(i)); draw(s, 'home', [58.5, 44.5]); finish(s); assert.equal(camp.assignBeds(s).size, 9, 'camas para las gemelas y siete hijas');
});

test('si algo estorba lo dice, y no deja media casa', () => {
  const s = clear(); draw(s, 'garden', [51, 44]); const before = s.structures.length, v = draw(s, 'room', [49.5, 42.5], [53.5, 45.5]); assert.match(v.why, /piso|huerto/i); assert.equal(s.structures.length, before); assert.ok(v.all.some(p => p.why) && v.list.length === 0);
  assert.match(draw(newState(), 'room', [2.2, 0.6]).why, /termina/);
});

test('los árboles del terreno caen solos y su madera queda para la familia', () => {
  const s = newState(), t = oak(s), v = B.preview(s, 'room', { x: t.x, y: t.y }, { x: t.x, y: t.y }); if (v.why) return assert.fail(v.why);
  assert.ok(v.trees.has(t)); const logs = s.items.length; B.commit(s, v); assert.equal(t.amount, 0); assert.ok(s.items.length >= logs + 3); sameNav(s);
});

test('caminos de uno o dos cuadros, con una vuelta', () => {
  const s = clear(); draw(s, 'way_stone', [50.5, 50.5], [55.5, 53.5], { wide: 2 }); const at = new Set(s.structures.map(b => b.x + ',' + b.y)); assert.equal(at.size, s.structures.length); assert.equal(at.size, 7 * 2 + 2 * 3); assert.ok(at.has('55.5,54.5') && at.has('50.5,51.5'));
  const o = clear(); draw(o, 'way_dirt', [50.5, 50.5], [55.5, 50.5], { wide: 1 }); assert.equal(o.structures.length, 6); draw(o, 'way_stone', [52.5, 50.5], [53.5, 50.5], { wide: 1 }); assert.deepEqual([count(o, 'way_dirt'), count(o, 'way_stone')], [4, 2], 'cambia el material sin quitar nada antes');
});

test('quitar: lo que se toca, o todo lo que quede dentro del recuadro', () => {
  const s = clear(); draw(s, 'hut', [52, 44]); finish(s); const bed = s.structures.find(b => b.type === 'bed'); assert.equal(B.topAt(s, bed.x, bed.y), bed, 'primero los muebles, aunque haya techo');
  const wall = s.structures.find(b => b.type === 'wall' && b.x === 50); assert.equal(B.topAt(s, 50.15, wall.y), wall); const have = { ...s.inventory }, cost = B.setCost('hut');
  const all = B.insideOf(s, { x: 50, y: 42, w: 4, h: 4 }); assert.equal(all.length, s.structures.length); assert.equal(B.removeAll(s, all), all.length); assert.equal(s.structures.length, 0); for (const k in cost) assert.equal(s.inventory[k], have[k] + cost[k], 'se recupera todo'); sameNav(s);
});

test('mover un mueble conserva lo que era', () => {
  const s = clear(); draw(s, 'floor', [50.5, 42.5], [55.5, 45.5]); draw(s, 'bed', [51, 43]); draw(s, 'cot', [54.5, 43.5]); finish(s); const bed = s.structures.find(b => b.type === 'bed'); assert.ok(B.canMove(bed) && !B.canMove(s.structures[0]));
  assert.match(B.moveTo(s, bed, 54, 44), /Ahí ya hay: Camita/); assert.match(B.moveTo(s, bed, 60, 50), /piso/); assert.deepEqual([bed.x, bed.y], [51, 43]); assert.equal(B.moveTo(s, bed, 52, 45), null); assert.deepEqual([bed.x, bed.y], [52, 45]); assert.ok(isFree(s, 50.5, 42.5) && !isFree(s, 52, 45)); sameNav(s);
  draw(s, 'garden', [60, 50]); finish(s); const g = s.structures.find(b => b.type === 'garden'); g.crop = { g: 1, wet: true }; assert.equal(B.moveTo(s, g, 63, 50), null); assert.deepEqual(g.crop, { g: 1, wet: true });
});

test('deshacer deja todo exactamente como estaba', () => {
  const s = newState(), t = oak(s), same = o => { const { lastSeen, ...rest } = JSON.parse(serialize(o, 5)); return rest; };
  draw(s, 'chest', [46.5, 46.5]); finish(s); s.inventory.wood = 20; const start = same(s), shots = []; const step = f => { shots.push([B.snapshot(s), same(s)]); f(); assert.notDeepEqual(same(s), shots.at(-1)[1]); };
  step(() => draw(s, 'room', [t.x, t.y])); step(() => { finish(s); }); step(() => B.removeAll(s, [s.structures.find(b => b.type === 'roof')])); step(() => B.moveTo(s, s.structures[0], 44.5, 46.5)); step(() => draw(s, 'window', [s.structures.find(b => b.type === 'wall').x, s.structures.find(b => b.type === 'wall').y]));
  while (shots.length) { const [shot, was] = shots.pop(); B.restore(s, shot); assert.deepEqual(same(s), was); sameNav(s); } assert.deepEqual(same(s), start);
});

test('salir del modo construir no deja a nadie con una tarea que ya no existe, ni pierde lo que cargaba', () => {
  const s = clear(), r = rng(3); s.inventory.wood = 40; s.minute = 500; draw(s, 'floor', [50.5, 42.5], [53.5, 45.5]); const total = () => s.inventory.wood + s.structures.reduce((n, b) => n + BUILDS[b.type].cost.wood - (b.plan?.need.wood || 0), 0) + s.twins.reduce((n, c) => n + (c.carry?.type === 'wood' ? c.carry.n : 0), 0), wood = total();
  for (let i = 0; i < 4000 && !s.twins.some(c => c.carry); i++) tick(s, STILL, 0.05, r); assert.ok(s.twins.some(c => c.carry)); B.removeAll(s, s.structures); B.regroup(s); assert.ok(s.twins.every(c => !c.act?.toPlan || s.structures.includes(c.act.toPlan)));
  for (let i = 0; i < 1200; i++) tick(s, STILL, 0.05, r); assert.equal(total(), wood); assert.ok(s.twins.every(c => !c.carry));
});

test('lo que falta juntar se cuenta con lo que ya hay y los troncos del suelo', () => {
  const s = clear(); s.inventory.wood = 10; s.inventory.fiber = 0; draw(s, 'room', [50.5, 43.5]); const need = B.preview(clear(), 'room', { x: 50.5, y: 43.5 }, { x: 50.5, y: 43.5 }).cost; s.items.push({ type: 'log', x: 46, y: 50 });
  assert.deepEqual(Object.fromEntries(B.stillNeeded(s)), { wood: need.wood - 12, fiber: need.fiber }); assert.equal(B.inWords([['wood', 3], ['stone', 2], ['fiber', 1]]), '3 de madera, 2 de piedra y 1 de fibra'); s.inventory.wood = s.inventory.fiber = 200; assert.deepEqual(B.stillNeeded(s), []);
});

test('la familia levanta sola un cuarto trazado con el dedo', () => {
  for (const seed of [1, 4]) {
    const s = newState(), r = rng(seed); for (let i = 0; i < 2; i++) familyEvent(s, r); Object.assign(s.inventory, { wood: 60, fiber: 10 }); const v = draw(s, 'room', [52, 43]); assert.equal(v.why, null); let t = 0;
    while (camp.plansOf(s).length && t < 900) { tick(s, STILL, 0.05, r); t += 0.05; for (const c of [...s.twins, ...s.children]) assert.ok(c.swim || isFree(s, c.x, c.y, 0.23), c.name); if (s.minute > 1100) s.minute = 500; }
    assert.equal(camp.plansOf(s).length, 0, `semilla ${seed}`); if (process.env.TIEMPOS) console.log(`# cuarto de 4 x 4 en ${t.toFixed(0)} s`); assert.ok(t < 420, `${t.toFixed(0)} s`);
  }
});

test('trazos al azar nunca rompen la partida', () => {
  const s = newState(), r = rng(11), ids = B.CATALOG.flatMap(c => c.items), shots = []; Object.assign(s.inventory, { wood: 500, stone: 500, fiber: 500, rope: 20 });
  for (let i = 0; i < 260; i++) {
    const p = () => ({ x: HOME.x + (r() - 0.5) * 36, y: HOME.y + (r() - 0.5) * 36 }), a = p(), b = r() < 0.4 ? a : { x: a.x + (r() - 0.5) * 9, y: a.y + (r() - 0.5) * 9 }, k = r(); if (r() < 0.3) shots.push(B.snapshot(s));
    if (k < 0.65) { const v = B.preview(s, ids[Math.floor(r() * ids.length)], a, b, { side: Math.floor(r() * 4), wide: 1 + Math.floor(r() * 2) }); if (!v.why) B.commit(s, v); }
    else if (k < 0.75) B.removeAll(s, B.insideOf(s, { x: Math.floor(a.x), y: Math.floor(a.y), w: 3, h: 3 })); else if (k < 0.85) { const o = B.topAt(s, a.x, a.y); if (o && B.canMove(o)) B.moveTo(s, o, b.x, b.y, r() < 0.5); } else if (k < 0.92 && shots.length) B.restore(s, shots.pop());
    if (i % 5 === 0) { B.regroup(s); for (let j = 0; j < 20; j++) tick(s, { x: r() - 0.5, y: r() - 0.5 }, 0.05, r); gather(s); } if (i % 20 === 0) sameNav(s); const seen = new Set(); for (const o of s.structures) { const key = [camp.layerOf(o.type), o.x, o.y].join(); assert.ok(!seen.has(key), `encimado: ${o.type} ${key}`); seen.add(key); }
  }
});
