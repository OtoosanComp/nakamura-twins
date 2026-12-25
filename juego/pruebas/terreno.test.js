// Terrenos al azar, mudanza, código de partida e informe de prueba.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as W from '../src/world.js';
import { CLASSIC, BIG, newWorld } from '../src/land.js';
import { HOME, MAP, BUILDS, FORD_HALF, LOG_WOOD } from '../src/config.js';
import { newState, normalize, serialize, moveAway, newChild, load, save, peek, past, PAST } from '../src/state.js';
import { packSave, unpackSave, createProbe } from '../src/phone.js';
import { makeScenery } from '../src/scenery.js';
import { tick } from '../src/sim.js';
import { stockAnimals, newBeast } from '../src/farm.js';
import { enterLake, byLake } from '../src/swim.js';

const rng = seed => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const print = v => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 12), land = seed => ({ seed, size: BIG }), STILL = { x: 0, y: 0 };
const store = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k) }; };

test('el terreno de las partidas anteriores no cambió', () => {
  W.useWorld(land(5)); const s = newState(0); // aunque antes se haya abierto otro
  assert.deepEqual([MAP, HOME.x, HOME.y, s.resources.length, print(s.resources), print(W.FORDS), print(W.TRAIL_MAP), print(makeScenery(s).flat)], [96, 48, 48, 1465, 'db151dd352b4', '850a4c3127c2', 'e6e46e41504c', '6c2d4dbd180a']); // desde la 0.15 faltan los 5 árboles que estaban junto al puerto
  const old = JSON.parse(serialize(s)); delete old.world; assert.deepEqual(normalize(old).world, CLASSIC); assert.equal(MAP, 96);
});

test('cada terreno nuevo se puede recorrer completo', () => {
  const homes = [], r = rng(8);
  for (let n = 0; n < 24; n++) {
    const world = newWorld(r), s = newState(0, world), name = `semilla ${world.seed}`; homes.push(HOME); assert.equal(MAP, 240);
    const water = W.nearestRiver(HOME.x, HOME.y).edge; assert.ok(water > 10 && water < 19, `${name}: agua cerca del claro`); assert.ok(W.LAKES[0].wide > 8, 'el lago es grande'); assert.ok(W.FORDS.length >= 3);
    for (const v of W.SIGHTS) { assert.ok(W.isFree(s, v.x, v.y), `${name}: ${v.name} libre`); assert.ok(W.findRoute(s, HOME, v, 1), `${name}: se llega a ${v.name}`); }
    for (const f of W.FORDS) { const [a, b] = f.line, route = W.findRoute(s, a, b, 0.4); assert.ok(route, `${name}: vado`); assert.ok(route.length < 4, `${name}: el vado se cruza derecho`); }
    for (const [a, b] of W.TRAIL_MAP.runs) for (let k = 0; k <= 1; k += 0.1) { const x = a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k; assert.ok(W.waterAt(x, y).edge > 0.6, `${name}: sendero seco`); assert.ok(Math.hypot(x - HOME.x, y - HOME.y) > 7, 'el claro queda libre'); }
    for (const c of [s.player, ...s.twins]) assert.ok(W.isFree(s, c.x, c.y), `${name}: ${c.name}`);
  }
  assert.ok(new Set(homes.map(h => h.x + ',' + h.y)).size > 20); for (const k of ['x', 'y']) { const v = homes.map(h => h[k]); assert.ok(Math.max(...v) - Math.min(...v) > 120, 'empieza en zonas muy distintas'); }
});

test('la misma semilla da el mismo terreno y se guarda con la partida', () => {
  const a = newState(0, land(77)), one = [print(a.resources), print(W.RIVERS), print(W.TRAIL_MAP), print(makeScenery(a))], home = { ...HOME }; a.day = 4; const tree = a.resources.find(r => r.type === 'tree'); tree.amount = 0; const text = serialize(a);
  newState(0, land(78)); assert.notEqual(print(W.RIVERS), one[1]); const b = normalize(JSON.parse(text)); assert.deepEqual(HOME, home); assert.deepEqual(b.world, land(77)); assert.equal(b.resources.find(r => r.id === tree.id).amount, 0);
  newState(0, CLASSIC); const c = newState(0, land(77)); assert.deepEqual([print(c.resources), print(W.RIVERS), print(W.TRAIL_MAP), print(makeScenery(c))], one);
  for (const world of [{ seed: 'x', size: 240 }, { seed: 5, size: 1e9 }, { seed: -1, size: 240 }, { seed: 2 ** 40, size: 240 }, { seed: 1.5, size: 240 }, 7, null]) assert.deepEqual(normalize({ ...JSON.parse(text), world }).world, CLASSIC);
  const st = store(); assert.equal(load(st, 0).state.world.size, BIG, 'la primera partida ya usa un terreno nuevo');
});

test('la orilla del agua es pareja: se camina junto a ella sin atorarse', () => {
  const s = newState(0, land(77)), l = W.LAKES[0]; s.resources = []; let round = 0;
  for (let a = 0; a < 6.28; a += 0.1) { let d = l.wide * 0.4; while (W.waterAt(l.x + Math.cos(a) * d, l.y + Math.sin(a) * d).edge < 0.3) d += 0.05; if (d < l.wide * 2.5) round++;
    const c = { x: l.x + Math.cos(a) * (d + 0.2), y: l.y + Math.sin(a) * (d + 0.2) }, was = { ...c }; W.walk(s, c, -Math.cos(a), -Math.sin(a), 1.5); assert.ok(W.isFree(s, c.x, c.y)); assert.ok(W.dist(c, was) < 1.6); assert.ok(W.nearestRiver(c.x, c.y).edge > 0.2 || W.onDock(c.x, c.y), 'no entra al agua caminando'); }
  assert.ok(round > 40);
  for (let i = 0; i < 3000; i++) { const x = 5 + (i * 7.919) % 230, y = 5 + (i * 3.331) % 230, near = W.waterAt(x, y), full = W.nearestRiver(x, y); if (full.edge < 2) assert.ok(Math.abs(near.edge - full.edge) < 1e-6, 'medir de cerca da lo mismo que contra todo'); }
});

test('en un terreno nuevo la familia vive sola: nadie se atora ni sale del mapa', () => {
  for (const seed of [11, 4242]) {
    const s = newState(0, land(seed)), r = rng(seed); stockAnimals(s, r); assert.ok(s.animals.length > 10); for (let i = 1; i <= 4; i++) s.children.push(newChild(i, HOME.x + i - 2, HOME.y + 2, i % 2 ? 'lavender' : 'copper')); s.structures.push({ type: 'fire', x: HOME.x + 0.5, y: HOME.y - 2.5 });
    const walked = new Map(); for (let i = 0; i < 6000; i++) { const all = [...s.twins, ...s.children], was = all.map(c => ({ x: c.x, y: c.y })); tick(s, i % 900 < 200 ? { x: 1, y: 0.2 } : STILL, 0.05, r); all.forEach((c, n) => walked.set(c.id, (walked.get(c.id) || 0) + W.dist(c, was[n]))); }
    for (const c of [...s.twins, ...s.children]) { assert.ok(walked.get(c.id) > 20, `${c.name} se mueve`); assert.ok(c.needs.thirst < 95, `${c.name} encuentra agua`); assert.ok(W.isFree(s, c.x, c.y) || c.swim || c.bed || c.act?.kind === 'sleep', `${c.name} en un lugar válido`); }
  }
});

test('en los lagos grandes se nada de orilla a orilla', () => {
  const s = newState(0, land(77)), r = rng(2), v = W.SIGHTS.find(o => o.name === 'El lago'), l = W.LAKES[0], p = s.player; s.minute = 700; Object.assign(p, { x: v.x, y: v.y }); assert.ok(byLake(p, 1.6)); enterLake(s, p); for (let i = 0; i < 20; i++) tick(s, STILL, 0.05, r); assert.ok(p.swim && !p.swim.go);
  const to = { x: l.x * 2 - v.x, y: l.y * 2 - v.y }; let far = 0; for (let i = 0; i < 700 && p.swim; i++) { const dx = to.x - p.x, dy = to.y - p.y; tick(s, { x: (dx - dy) / 2, y: (dx + dy) / 4 }, 0.05, r); far = Math.max(far, W.dist(p, v)); if (p.swim && !p.swim.go) assert.ok(W.nearestRiver(p.x, p.y).edge < -0.6); }
  assert.ok(far > l.wide * 1.2, `cruzó ${far.toFixed(1)} losetas`);
});

test('mudarse conserva la familia y devuelve los materiales', () => {
  const s = newState(0); s.day = 9; s.inventory.wood = 5; s.inventory.scarf = 2; s.goals = ['bed']; s.children.push({ ...newChild(1, 50, 50, 'copper', 2), name: 'Hana', bond: 88 }); s.twins[0].bond = 93;
  s.structures.push({ type: 'bed', x: 50, y: 46 }, { type: 'wall', x: 49, y: 45.5 }, { type: 'garden', x: 53, y: 53, crop: { g: 1, wet: false } }, { type: 'well', x: 44, y: 44, plan: { need: { stone: 5, wood: 2 }, work: 6 } }); s.items.push({ type: 'log', x: 47, y: 47 });
  s.animals.push({ ...newBeast(1, 'chicken', 50, 51), tame: true, trust: 3 }, newBeast(2, 'deer', 60, 60)); const wood = 5 + LOG_WOOD + ['bed', 'wall', 'garden'].reduce((n, k) => n + (BUILDS[k].cost.wood || 0), 0), seeds = s.inventory.seeds + 1 + (BUILDS.garden.cost.seeds || 0);
  const m = moveAway(s, land(321), 0); assert.deepEqual(m.world, land(321)); assert.equal(MAP, 240); assert.deepEqual([m.day, m.minute], [10, 480]); assert.equal(m.structures.length, 0); assert.equal(m.items.length, 0); assert.ok(m.goals.includes('bed'));
  assert.equal(m.inventory.wood, wood); assert.equal(m.inventory.stone, 3, 'de un plano vuelve solo lo entregado'); assert.equal(m.inventory.seeds, seeds); assert.equal(m.inventory.scarf, 2);
  assert.equal(m.children[0].name, 'Hana'); assert.equal(m.children[0].bond, 88); assert.equal(m.twins[0].bond, 93); assert.deepEqual(m.animals.map(a => [a.kind, a.tame]), [['chicken', true]]);
  for (const c of [m.player, ...m.twins, ...m.children, ...m.animals]) { assert.ok(W.dist(c, HOME) < 7, c.name || c.kind); assert.ok(W.isFree(m, c.x, c.y), c.name || c.kind); }
});

test('el código lleva la partida completa y rechaza lo que no sirve', async () => {
  const s = newState(0, land(99)); s.day = 3; s.children.push({ ...newChild(1, HOME.x, HOME.y + 2, 'copper'), name: 'Ñandú ♥' }); const text = serialize(s, 0), code = await packSave(text); assert.match(code, /^FTN1-[\w-]+$/); assert.ok(code.length < text.length);
  const raw = await unpackSave(`Mira:\n ${code.slice(0, 40)}\n${code.slice(40)} `); assert.equal(JSON.stringify(raw), text); assert.deepEqual(peek(raw), { day: 3, kids: 1, built: 0 }); assert.equal(serialize(normalize(raw, 0), 0), text);
  for (const bad of ['', 'hola', code.slice(0, 60), code.slice(0, 5) + '!!!', 'FTN1-AAAA', null]) assert.equal(await unpackSave(bad), null); for (const bad of [null, 5, {}, { version: 99, player: {}, twins: [] }, { version: 4 }]) assert.equal(peek(bad), null);
  const st = store(); assert.equal(past(st), null); st.setItem(PAST, '{roto'); assert.equal(past(st), null); st.setItem(PAST, text); assert.equal(past(st).day, 3); save(st, s, 0); assert.equal(load(st, 0).status, 'ok');
});

test('el informe junta fluidez y temperatura por minuto', () => {
  let temp = 32; const p = createProbe(() => ({ temp: (temp += 0.1), nivel: 80, modelo: 'Prueba', android: '15' })); assert.match(p.report([]), /Todavía no hay datos/);
  for (let i = 0; i < 60 * 150; i++) p.frame(i % 100 === 99 ? 80 : 1000 / 60, i % 100 === 99 ? 30 : 4, 60); const t = p.report(['Título']); assert.match(t, /^Título\nJugado: 3 min · 5\d FPS de promedio · 4\.3 ms por cuadro, el peor 30 ms\nTirones: 1\.0 %/); assert.match(t, /Temperatura: 32\.1 → 33\.\d °C/); assert.match(t, /Prueba · Android 15/); assert.equal(t.split('\n').at(-1).split(' ').filter(v => /^\d+\/4\.\d\/33|^\d+\/4\.\d\/32/.test(v)).length, 3);
  const plain = createProbe(() => null); plain.frame(33, 5, 30); assert.doesNotMatch(plain.report([]), /Temperatura/);
});
