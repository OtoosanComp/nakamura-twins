// Nombres, cariño del día, pescado fresco, juego con la pluma y mimos en la cama.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newState, newChild, normalize, serialize } from '../src/state.js';
import { tick, sleep, advanceClock, fallsAsleep, familyEvent, nearbyTargets } from '../src/sim.js';
import * as bond from '../src/bond.js';
import { NAMES, NAME_KEYS, NAME_MAX, randomName, typeKey, cleanName } from '../src/names.js';
import { isFree } from '../src/world.js';
import { HOME, MAX_CHILDREN, CHILD_BOND, CARE, CARE_BONUS, RAW_FISH } from '../src/config.js';

const STILL = { x: 0, y: 0 };
function rng(seed = 7) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }
function clear() { const s = newState(); for (const r of s.resources) if (Math.hypot(r.x - 48, r.y - 48) < 14) r.amount = r.type === 'tree' ? 0 : -1; s.animals = []; return s; }
const add = (s, type, x, y) => { const b = { type, x, y }; s.structures.push(b); return b; };
const park = c => { c.act = { kind: 'observe', x: c.x, y: c.y, reach: 9, time: 999 }; c.route = null; };
function home(s, walls = true) { // cuarto de 5 x 4 con cama grande y una entrada
  for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) add(s, 'floor', 46.5 + i, 44.5 + j);
  if (walls) { for (let i = 0; i < 5; i++) { add(s, 'wall', 46.5 + i, 44); add(s, i === 1 ? 'door' : 'wall', 46.5 + i, 48); } for (let i = 0; i < 4; i++) { add(s, 'wall', 46, 44.5 + i); add(s, 'wall', 51, 44.5 + i); } }
  const bed = add(s, 'bed', 48, 45); Object.assign(s.player, { x: 48.5, y: 46.6 }); return bed;
}
function until(s, done, seconds = 40, r = rng(3)) { let t = 0; for (; t < seconds && !done(); t += 0.05) tick(s, STILL, 0.05, r); return t; }
const type = (text, keys) => [...keys].reduce(typeKey, text);

test('nombres: siempre propone uno distinto que nadie tiene y que cabe', () => {
  assert.equal(new Set(NAMES).size, NAMES.length); assert.ok(NAMES.length >= 40);
  for (const n of NAMES) assert.ok([...n].length <= NAME_MAX && cleanName(n) === n, n);
  const s = newState(), r = rng(1); for (let i = 0; i < MAX_CHILDREN; i++) familyEvent(s, r);
  assert.equal(new Set(s.children.map(c => c.name)).size, MAX_CHILDREN); for (const c of s.children) assert.ok(NAMES.includes(c.name));
  for (let i = 0, last = 'Hana'; i < 60; i++) { const n = randomName(s, r, last); assert.notEqual(n, last); assert.ok(!s.children.some(c => c.name === n)); last = n; }
});

test('nombres: el teclado del juego escribe, acentúa y borra', () => {
  assert.equal(NAME_KEYS.length, 29); assert.equal(type('', 'LUNA'), 'Luna'); assert.equal(type('', 'MARI´'), 'Marí'); assert.equal(type('', 'MARI´´'), 'Mari'); assert.equal(type('', 'A´NGELA'), 'Ángela'); assert.equal(type('', 'SOL´'), 'Sol', 'solo las vocales llevan acento');
  assert.equal(type('', 'NIÑA'), 'Niña'); assert.equal(type('', '  LUNA  SOL '), 'Luna Sol '); assert.equal(type('Hana', '⌫⌫I'), 'Hai'); assert.equal(type('', '⌫'), '');
  assert.equal(type('', 'ABCDEFGHIJKLMNOP'), 'Abcdefghijkl'); assert.equal(type('', '<b>1!'), 'B', 'lo que no es letra no se escribe'); assert.equal(cleanName('  Luna   Sol  '), 'Luna Sol'); assert.equal(cleanName('   '), '');
});

test('la atención sube el cariño, cada vez menos en el mismo día, y se renueva por la mañana', () => {
  const s = clear(), [t] = s.twins; t.bond = 40; t.x = s.player.x + 1; t.y = s.player.y;
  const gains = []; for (let i = 0; i < 5; i++) { const b = t.bond; bond.care(s, t); gains.push(t.bond - b); } assert.deepEqual(gains, [...CARE.hug.gain, 0, 0]); assert.deepEqual(bond.givenToday(t), ['hug']); assert.match(bond.care(s, t), /muchos abrazos/);
  const kept = normalize(JSON.parse(serialize(s))); assert.equal(kept.twins[0].today.hug, 6, 'se guarda'); assert.deepEqual(kept.twins[1].today, {});
  const raw = JSON.parse(serialize(s)); raw.twins[0].today = { hug: 'x', play: -3, otra: 5, fish: 99 }; assert.deepEqual(normalize(raw).twins[0].today, { fish: 9 }, 'lo raro se descarta'); raw.twins[0].today = [1]; assert.deepEqual(normalize(raw).twins[0].today, {});
  advanceClock(s, 1440, rng()); assert.deepEqual(t.today, {}); const b = t.bond; bond.care(s, t); assert.equal(t.bond - b, CARE.hug.gain[0]);
  t.bond = 5; for (let i = 0; i < 9; i++) bond.care(s, t); assert.ok(t.bond >= 35 && t.bond < 45, 'si está molesta, se arregla el mismo día a base de abrazos');
});

test('pescado fresco: gasta uno, quita hambre, da más cariño y completa el día', () => {
  const s = clear(), [t, y] = s.twins; t.bond = y.bond = 40; t.needs.hunger = 60; s.inventory.fish = 0; assert.match(bond.treat(s, t), /No tienes pescado/); assert.equal(t.bond, 40);
  s.inventory.fish = 3; assert.match(bond.treat(s, t), /Tsuki/); assert.equal(s.inventory.fish, 2); assert.equal(t.needs.hunger, 60 - RAW_FISH); assert.equal(t.bond, 40 + CARE.fish.gain[0]); assert.ok(CARE.fish.gain[0] > CARE.hug.gain[0]);
  t.act = { kind: 'sleep', there: true }; assert.match(bond.treat(s, t), /dormida/); assert.equal(s.inventory.fish, 2); t.act = null;
  bond.attend(s, t, 'hug'); assert.ok(!s.done.attention); const b = t.bond; bond.attend(s, t, 'play'); assert.equal(t.bond, b + CARE.play.gain[0] + CARE_BONUS, 'premio por el día completo'); assert.ok(s.done.attention); assert.match(s.news.join(' '), /toda tu atención/);
  s.order = { phase: 'afternoon', kind: 'food', left: ['yami'] }; bond.treat(s, y); assert.deepEqual(s.order.left, [], 'cuenta como comida');
});

test('jugar: persiguen la pluma, la atrapan, se cansan de jugar solas y quedan contentas', () => {
  const s = clear(), [t, y] = s.twins, r = rng(5); for (let i = 0; i < 5; i++) s.children.push(newChild(i + 1, 46 + i, 50, 'copper')); s.children[1].needs.energy = 5; Object.assign(t, { x: 49, y: 47, bond: 50 }); t.needs.fun = 90; Object.assign(y, { x: 60, y: 40 }); park(y);
  assert.match(bond.startPlay(s, y), /Acércate/); assert.equal(s.play, null); assert.match(bond.startPlay(s, t, r), /las demás persiguen/); assert.equal(s.play.who.length, 4, 'hasta cuatro a la vez'); assert.ok(!s.play.who.includes(s.children[1]), 'la cansada no juega'); assert.deepEqual(nearbyTargets(s).map(o => o.kind), ['tug', 'endplay']);
  const who = [...s.play.who]; let caught = 0, far = 0; const time = until(s, () => { if (s.play) { caught = s.play.caught; far = Math.max(far, Math.hypot(s.play.toy.x - s.player.x, s.play.toy.y - s.player.y)); for (const c of who) assert.ok(isFree(s, c.x, c.y, 0.23)); } return !s.play; }, 40, r);
  assert.ok(time > 15 && time < 25, `duró ${time}`); assert.ok(caught >= 4, `la atraparon ${caught}`); assert.ok(far <= 3.3); for (const c of who) { assert.ok(c.today.play === 1 && c.act?.kind !== 'toy', c.name); } assert.ok(t.bond > 50 && t.needs.fun < 40); assert.ok(s.done.toy);
});

test('jugar: la pluma va a donde se toca, se puede dejar cuando sea y no hay forma de perder', () => {
  const s = clear(), [t] = s.twins; Object.assign(t, { x: 49, y: 47 }); bond.startPlay(s, t, rng(2)); bond.tug(s, { x: 60, y: 48 }); assert.ok(Math.abs(s.play.toy.to.x - 51.2) < 1e-9 && s.play.toy.to.y === 48, 'hasta donde da el hilo'); const b = t.bond; assert.equal(bond.stopPlay(s), '', 'si apenas empezaba no cuenta'); assert.equal(t.bond, b); assert.equal(s.play, null); assert.equal(t.act, null);
  bond.startPlay(s, t, rng(3)); until(s, () => s.play.caught > 0); assert.match(bond.stopPlay(s), /Tsuki la atrapó 1 vez/); assert.equal(t.today.play, 1);
  bond.startPlay(s, t, rng(4)); for (let i = 0; i < 60; i++) tick(s, { x: 1, y: 0 }, 0.05, rng(i)); assert.ok(s.play && Math.hypot(s.play.toy.to.x - s.player.x, s.play.toy.to.y - s.player.y) < 3.3, 'si caminas, la arrastras'); assert.ok(Math.hypot(t.x - s.player.x, t.y - s.player.y) < 6, 'y ella va detrás'); bond.stopPlay(s); Object.assign(t, { x: s.player.x + 1, y: s.player.y });
  t.needs.energy = 5; assert.match(bond.startPlay(s, t), /cansada/); t.needs.energy = 50; t.act = { kind: 'sleep', there: true }; assert.match(bond.startPlay(s, t), /dormida/); s.player.carry = { type: 'log', n: 1 }; t.act = null; assert.match(bond.startPlay(s, t), /troncos/); assert.equal(s.play, null);
});

test('mimos: ella viene, las demás se apartan y «solo mimos» da cariño sin que llegue nadie', () => {
  const s = clear(), bed = home(s), [t, y] = s.twins, r = rng(9); s.children.push(newChild(1, 47, 46.8, 'copper')); Object.assign(t, { x: 55, y: 52, bond: 60 }); Object.assign(y, { x: 49.8, y: 46.8 }); park(t); park(y); park(s.children[0]);
  assert.ok(nearbyTargets(s).some(o => o.kind === 'bed')); assert.match(bond.invite(s, t, bed, r), /Tsuki viene/); assert.equal(s.player.bed.b, bed);
  const time = until(s, () => s.scene.step === 'cozy', 20, r); assert.ok(time < 15, `tardó ${time}`); for (const c of [y, s.children[0]]) assert.ok(Math.hypot(c.x - bed.x, c.y - bed.y) > 3, `${c.name} se quedó`);
  until(s, () => false, 6, r); assert.equal(s.scene.step, 'cozy', 'esperan a que elijas'); assert.ok(s.fx.some(f => f.kind === 'heart')); bond.decideScene(s, 'child'); assert.equal(s.scene.want, null, 'con poco cariño todavía no');
  bond.decideScene(s, 'hug'); until(s, () => !s.scene, 5, r); assert.equal(s.scene, null); assert.equal(t.bond, 66); assert.equal(s.children.length, 1); assert.ok(s.player.bed, 'sigues acostado'); assert.notEqual(t.act?.kind, 'cuddle'); assert.ok(s.done.cozy);
});

test('mimos: una hija llega solo si se elige, se parece a su mamá y nunca pasa de siete', () => {
  for (const [i, hair] of [[0, 'lavender'], [1, 'copper']]) {
    const s = clear(), bed = home(s), c = s.twins[i], r = rng(20 + i); c.bond = 90; s.minute = 1300; Object.assign(c, { x: 49, y: 50 }); bond.invite(s, c, bed, r); until(s, () => s.scene.step === 'cozy', 20, r); assert.ok(!fallsAsleep(s), 'no se duermen a media escena');
    bond.decideScene(s, 'child'); until(s, () => s.scene.step === 'fade', 5, r); assert.equal(s.scene.step, 'fade'); assert.equal(s.children.length, 0, 'todavía no'); until(s, () => false, 3, r); assert.equal(s.children.length, 0);
    const { mother } = bond.finishScene(s); assert.equal(mother, c); sleep(s, r); assert.equal(s.children.length, 0, 'dormir no trae a nadie'); const kid = familyEvent(s, r, mother); assert.equal(kid.hair, hair); assert.deepEqual(s.familyEventLog.at(-1), { day: 2, child_id: kid.id, type: 'birth_event', mother: c.id }); assert.ok(isFree(s, kid.x, kid.y, 0.2));
    assert.deepEqual(normalize(JSON.parse(serialize(s))).children.map(k => [k.name, k.hair]), [[kid.name, hair]]);
  }
  const s = clear(), [t] = s.twins; t.bond = CHILD_BOND - 1; assert.match(bond.childWhyNot(s, t), /cariño/); t.bond = CHILD_BOND; assert.equal(bond.childWhyNot(s, t), null); for (let i = 0; i < 9; i++) familyEvent(s, rng(i)); assert.equal(s.children.length, MAX_CHILDREN); assert.match(bond.childWhyNot(s, t), /completa/); assert.equal(familyEvent(s), null);
});

test('mimos: puede decir que no, y no es momento si una hija duerme en el cuarto', () => {
  const s = clear(), bed = home(s), [t] = s.twins, no = why => { assert.match(bond.invite(s, t, bed), why); assert.equal(s.scene, null); assert.equal(s.player.bed, undefined); };
  t.bond = 20; no(/molesta/); t.bond = 45; no(/otro momento/); t.bond = 80; t.needs.thirst = 90; no(/sed/); t.needs.thirst = 10; t.needs.hunger = 90; no(/hambre/); t.needs.hunger = 10; t.needs.energy = 5; no(/cansada/); t.needs.energy = 80;
  const kid = newChild(1, 50, 47, 'copper'); s.children.push(kid); kid.act = { kind: 'sleep', there: true, x: 50, y: 47, reach: 1, time: 99 }; no(/dormida aquí/); Object.assign(kid, { x: 53, y: 46 }); assert.match(bond.invite(s, t, bed), /viene/, 'en otro cuarto no importa');
});

test('mimos: se acaban al levantarse o si quitan la cama; si no halla camino, aun así llega', () => {
  const s = clear(), bed = home(s), [t] = s.twins, r = rng(4); t.bond = 85; bond.invite(s, t, bed, r); tick(s, { x: 1, y: 0 }, 0.05, r); assert.equal(s.scene, null); assert.equal(s.player.bed, null); assert.notEqual(t.act?.kind, 'cuddle');
  Object.assign(s.player, { x: 48.5, y: 46.6 }); bond.invite(s, t, bed, r); s.structures.splice(s.structures.indexOf(bed), 1); s.structures = [...s.structures]; tick(s, STILL, 0.05, r); assert.equal(s.scene, null);
  const z = clear(), b = home(z); z.structures.find(o => o.type === 'door').type = 'wall'; Object.assign(z.twins[0], { x: 56, y: 52, bond: 85 }); bond.invite(z, z.twins[0], b, r); const time = until(z, () => z.scene.step === 'cozy', 20, r); assert.ok(time < 16, `tardó ${time}`); assert.ok(isFree(z, z.twins[0].x, z.twins[0].y, 0.2));
});

test('mimos: el pedido del momento espera y el cariño no baja a media escena', () => {
  const s = clear(), bed = home(s, false), [t] = s.twins, r = rng(8); t.bond = 85; s.minute = 1100; tick(s, STILL, 0.01, r); s.order.left = ['tsuki', 'yami']; bond.invite(s, t, bed, r); until(s, () => s.scene.step === 'cozy', 20, r); until(s, () => s.minute > 1150, 24, r); assert.ok(s.scene && t.bond >= 85); assert.equal(s.order.phase, 'afternoon');
  s.player.bed = null; tick(s, STILL, 0.05, r); tick(s, STILL, 0.05, r); assert.equal(s.order.phase, 'night');
});

test('corazones y sonidos no se acumulan ni se guardan', () => {
  const s = clear(), [t] = s.twins; for (let i = 0; i < 100; i++) bond.delight(s, t); assert.ok(s.fx.length <= 40 && s.cues.length <= 24); until(s, () => false, 2); assert.ok(s.fx.length < 5); const raw = JSON.parse(serialize(s)); for (const k of ['fx', 'cues', 'play', 'scene']) assert.ok(!(k in raw), k);
  assert.ok(HOME.x > 0);
});
