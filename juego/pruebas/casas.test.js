// Casas por dentro, lo que llena cada comida y el beso.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newState } from '../src/state.js';
import { tick, eat } from '../src/sim.js';
import { roomsOf, openRooms, roomBehind } from '../src/house.js';
import { bestFood, dine, pantry, fills, serve } from '../src/farm.js';
import { startDuo, DUO, KISS } from '../src/duo.js';
import { FOOD, BEASTS } from '../src/config.js';

const STILL = { x: 0, y: 0 };
const clear = () => { const s = newState(); for (const r of s.resources) if (Math.hypot(r.x - 48, r.y - 48) < 16) r.amount = r.type === 'tree' ? 0 : -1; s.animals = []; return s; };
function room(s, x, y, w, h, roof = true) { // piso, paredes alrededor y techo; las paredes que ya existen no se repiten
  const add = (type, px, py) => { if (!s.structures.some(b => b.x === px && b.y === py && (b.type === type || type === 'wall'))) s.structures.push({ type, x: px, y: py }); };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) add('floor', x + i + 0.5, y + j + 0.5);
  for (let i = 0; i < w; i++) { add('wall', x + i + 0.5, y); add('wall', x + i + 0.5, y + h); } for (let j = 0; j < h; j++) { add('wall', x, y + j + 0.5); add('wall', x + w, y + j + 0.5); }
  if (roof) for (let j = 1; j < h; j += 2) for (let i = 1; i < w; i += 2) add('roof', x + i, y + j); s.structures = [...s.structures];
}

test('al entrar se abre toda la casa, no solo el cuarto; las casas aparte y los patios no', () => {
  const s = clear(); room(s, 40, 40, 4, 4); room(s, 40, 44, 4, 4); room(s, 44, 40, 4, 4); room(s, 52, 40, 4, 4); room(s, 40, 48, 4, 2, false);
  const at = (x, y) => roomsOf(s).get(Math.floor(x) * 1000 + Math.floor(y)), ids = [at(41, 41), at(41, 45), at(45, 41), at(53, 41), at(41, 49)]; assert.equal(new Set(ids).size, 5, 'cinco cuartos distintos');
  const open = openRooms(s, { x: 41.5, y: 43.2 }); assert.deepEqual(ids.map(i => open.has(i)), [true, true, true, false, true]);
  assert.ok(open.has(roomBehind(roomsOf(s), s.structures.find(b => b.type === 'wall' && b.x === 41.5 && b.y === 44))), 'la pared entre dos cuartos se baja');
  assert.deepEqual([...openRooms(s, { x: 41.5, y: 49 })], [ids[4]], 'desde el patio, la casa sigue cerrada'); assert.equal(openRooms(s, { x: 60, y: 60 }).size, 0); assert.deepEqual([...openRooms(s, { x: 53, y: 41 })], [ids[3]]);
  s.structures = s.structures.filter(b => b.x < 50); assert.equal(openRooms(s, { x: 53, y: 41 }).size, 0, 'al quitar la casa se vuelve a calcular');
});

test('cada comida llena distinto: bayas lo que menos; pescado y carne lo que más', () => {
  const n = k => FOOD[k].hunger; assert.ok(n('berries') < n('veg') && n('veg') < n('milk') && n('milk') < n('soup') && n('soup') < n('grill') && n('grill') < n('roast')); assert.ok(n('grill') >= n('berries') * 6); assert.ok(BEASTS.boar.meat > BEASTS.deer.meat && BEASTS.deer.meat > BEASTS.rabbit.meat);
  assert.deepEqual(['berries', 'veg', 'soup', 'grill', 'roast'].map(fills), ['Apenas llena', 'Llena un poco', 'Llena bastante', 'Llena mucho', 'Llena muchísimo']);
  const s = clear(), p = s.player, none = Object.fromEntries(Object.keys(FOOD).map(k => [k, 0])); Object.assign(s.inventory, none, { berries: 9, roast: 2 });
  p.needs.hunger = 12; assert.equal(bestFood(s, p), 'berries', 'con poca hambre no se gasta un asado'); p.needs.hunger = 80; assert.equal(bestFood(s, p), 'roast'); assert.match(eat(s, p), /carne asada\. Llena muchísimo/); assert.equal(p.needs.hunger, 0);
  const t = s.twins[0]; t.needs.hunger = 70; dine(s, t); assert.equal(s.inventory.roast, 0, 'un asado basta'); assert.equal(s.inventory.berries, 9); t.needs.hunger = 70; dine(s, t); assert.equal(s.inventory.berries, 4, 'de bayas hacen falta varias'); assert.equal(t.needs.hunger, 20);
  assert.equal(pantry(s), 40); Object.assign(s.inventory, none); dine(s, t); assert.equal(pantry(s), 0); s.inventory.milk = 1; t.needs.thirst = 50; serve(s, t, 'milk'); assert.equal(t.needs.thirst, 25);
});

test('el beso tiene sus tiempos: se acercan, se besan y hasta el final habla', () => {
  const s = clear(), t = s.twins[0], p = s.player; t.bond = 90; Object.assign(t.needs, { thirst: 5, hunger: 5, energy: 90 }); Object.assign(p, { x: 48, y: 52 }); Object.assign(t, { x: 48.9, y: 51.2, act: null });
  assert.ok(0 < KISS.near && KISS.near < KISS.meet && KISS.meet < KISS.part && KISS.part < DUO.kiss.time); assert.equal(startDuo(s, t, 'kiss'), ''); const love = t.bond; let met = false, told = false;
  for (let i = 0; i < 200 && s.duo; i++) { tick(s, STILL, 0.05); if (s.duo?.step === 'on') { if (s.duo.t < KISS.meet - 0.05) assert.equal(s.duo.beat, 0, 'los corazones esperan al beso'); met ||= s.duo.beat > 0; if (s.duo.t < KISS.part - 0.05) assert.ok(!s.duo.told); told ||= !!s.duo.told; } }
  assert.ok(met && told); assert.equal(s.duo, null); assert.ok(t.bond > love); assert.ok(p.needs.energy < 90);
});
