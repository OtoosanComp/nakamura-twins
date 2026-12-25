import test from 'node:test';
import { CAST } from '../src/cast.js';
import assert from 'node:assert/strict';
import { newState, normalize, serialize, save, load, KEY, BACKUP, BROKEN, OLD_KEY } from '../src/state.js';
import { tick, sleep, applyOffline, advanceClock, gather, eat, drink, craft, familyEvent, nearbyTarget } from '../src/sim.js';
import { isFree, nearestRiver, screenToWorldDir, toScreen, walk, findRoute, clearSolid, SIGHTS, FORDS, LANDMARKS } from '../src/world.js';
import { NEKO, PLAYER_SPEED, HOME, MAP } from '../src/config.js';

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
    for (const k of ['drink', 'eat', 'rest', 'otoosan', 'sister', 'explore', 'observe']) assert.ok(kinds.tsuki.has(k) && kinds.yami.has(k), k);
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
  gather(s); assert.equal(s.inventory.wood, 2);
  s.twins[0].x = HOME.x + 1; s.twins[0].y = HOME.y + 1; assert.match(gather(s), /Tsuki te ayudó/); assert.equal(s.inventory.wood, 6);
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

test('construir: consume materiales y nunca encierra a nadie', () => {
  const s = newState(); assert.match(craft(s, 'fire'), /Faltan/); assert.equal(s.structures.length, 0);
  s.inventory.wood = s.inventory.stone = s.inventory.fiber = 100;
  for (let i = 0; i < 6; i++) { craft(s, 'shelter'); craft(s, 'fire'); }
  assert.equal(s.structures.length, 12); assert.equal(s.inventory.wood, 100 - 6 * 12); assert.ok(inside(s, s.player)); s.twins.forEach(c => assert.ok(inside(s, c)));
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
  for (const r of s.resources.filter(r => Math.abs(r.y - 48) < 1)) { r.amount = 0; clearSolid(s, r); } assert.equal(findRoute(s, HOME, goal, 0.4).length, 1);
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
