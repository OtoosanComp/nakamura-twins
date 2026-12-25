import test from 'node:test';
import assert from 'node:assert/strict';
import { newState, normalize, serialize, save, load, KEY, BACKUP, BROKEN, OLD_KEY } from '../src/state.js';
import { tick, sleep, applyOffline, advanceClock, gather, eat, drink, craft, familyEvent, nearbyTarget } from '../src/sim.js';
import { isFree, nearestRiver, screenToWorldDir, toScreen, walk } from '../src/world.js';
import { NEKO, PLAYER_SPEED, RATES } from '../src/config.js';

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
  const s = newState(); s.resources = [{ id: 't', type: 'tree', x: 26, y: 24, amount: 3, max: 3 }];
  for (let i = 0; i < 60; i++) walk(s, s.player, 1, 0.02, 0.1);
  assert.ok(s.player.x > 27);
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
  const s = newState(); s.resources = []; Object.assign(s.player, { x: 40, y: 10 });
  const y = s.twins[1]; y.act = { kind: 'otoosan', follow: 'player', reach: 2, time: 20, best: Infinity, stuck: 0 };
  let near = false; for (let i = 0; i < 80 && !near; i++) { tick(s, STILL, 0.1, rng()); near = Math.hypot(y.x - 40, y.y - 10) < 2.5; }
  assert.ok(near);
});

test('las nekomimis son más ágiles y fuertes que Otoosan', () => {
  for (const id of ['tsuki', 'yami']) { assert.ok(NEKO[id].run > PLAYER_SPEED); assert.ok(NEKO[id].tire < 1); }
  const s = newState(); s.resources = [{ id: 't', type: 'tree', x: 25, y: 24, amount: 3, max: 3 }];
  for (const c of s.twins) c.x = 40;
  gather(s); assert.equal(s.inventory.wood, 2);
  s.twins[0].x = 25; s.twins[0].y = 25; assert.match(gather(s), /Tsuki te ayudó/); assert.equal(s.inventory.wood, 6);
});

test('Otoosan puede comer y beber', () => {
  const s = newState(); s.player.needs.hunger = s.player.needs.thirst = 80;
  eat(s, s.player); assert.equal(s.player.needs.hunger, 55); assert.equal(s.inventory.berries, 1);
  assert.match(drink(s, s.player), /No tienes agua/);
  const bank = nearestRiver(24, 24); Object.assign(s.player, { x: bank.x, y: bank.y - 1 });
  drink(s, s.player); assert.equal(s.player.needs.thirst, 20);
});

test('el día cambia a medianoche y las bayas rebrotan', () => {
  const s = newState(), b = s.resources.find(r => r.type === 'berry'), t = s.resources.find(r => r.type === 'tree');
  b.amount = t.amount = 0; s.minute = 1439; advanceClock(s, 2);
  assert.deepEqual([s.day, s.minute, b.amount, t.amount], [2, 1, 2, 0]);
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
  st.m[KEY] = '{"version":3,"da'; const r = load(st);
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
  assert.ok(inside(s, s.player)); const r5 = s.resources.find(r => r.id === 'r5'); if (r5) assert.equal(r5.amount, 0);
});

test('siempre hay camino libre al empezar', () => {
  const s = newState(); for (const c of [s.player, ...s.twins]) assert.ok(inside(s, c), c.name); assert.equal(typeof (nearbyTarget(s)?.kind ?? ''), 'string'); assert.ok(RATES.rest > 0);
});
