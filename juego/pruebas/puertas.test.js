// Puertas, meta de la casita, gemelas al nacer y cariño de dos.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newState, normalize, serialize } from '../src/state.js';
import { tick, births, familyEvent } from '../src/sim.js';
import { walk } from '../src/world.js';
import { doorsOf, doorState } from '../src/doors.js';
import { startDuo, duoWhyNot, DUO } from '../src/duo.js';
import { GOALS, newBeast, checkGoals } from '../src/farm.js';
import { MAX_CHILDREN, TWIN_ODDS, KISS_BOND, CARE } from '../src/config.js';

const STILL = { x: 0, y: 0 };
function clear() { const s = newState(); for (const r of s.resources) if (Math.hypot(r.x - 48, r.y - 48) < 14) r.amount = r.type === 'tree' ? 0 : -1; s.animals = []; s.twins.forEach((c, i) => { Object.assign(c, { x: 40 + i, y: 56, act: { kind: 'observe', x: 40 + i, y: 56, reach: 9, time: 9999, there: true } }); }); return s; }
const add = (s, type, x, y, more) => { const b = { type, x, y, ...more }; s.structures = [...s.structures, b]; return b; };
const run = (s, seconds, input = STILL) => { for (let t = 0; t < seconds; t += 0.05) tick(s, input, 0.05); };

test('la puerta se abre al acercarse, hacia el otro lado, y se cierra al pasar', () => {
  const s = clear(), door = add(s, 'door', 48.5, 48), p = s.player; Object.assign(p, { x: 48.5, y: 50 }); run(s, 0.3); assert.ok(!doorState(s, door)?.k, 'lejos está cerrada');
  const up = { x: 1, y: -1 }; let most = 0; for (let i = 0; i < 60 && p.y > 48.3; i++) { tick(s, up, 0.05); most = Math.max(most, doorState(s, door)?.k || 0); } // en diagonal de la pantalla: hacia -y
  assert.ok(p.y < 48.4, `pasa sin atorarse (${p.x.toFixed(2)}, ${p.y.toFixed(2)})`); assert.ok(most > 0.95, 'ya estaba abierta al llegar'); assert.equal(doorState(s, door).side, -1, 'la hoja se aleja de quien llega');
  Object.assign(p, { x: 48.5, y: 45 }); run(s, 1.5); assert.equal(doorState(s, door).k, 0); assert.ok(!/doors|voice|duo/.test(serialize(s)), 'es del momento: no se guarda'); s.structures = []; run(s, 0.1); assert.equal(s.doors.size, 0);
});

test('la puerta detiene a los animales sueltos y deja pasar al que te sigue', () => {
  for (const type of ['door', 'gate']) { const s = clear(); add(s, type, 48.5, 48); const go = beast => { const a = { x: 48.5, y: 49, beast }; for (let i = 0; i < 30; i++) walk(s, a, 0, -1, 0.1); return a.y; }; assert.ok(go(true) > 48.2, type + ': suelto, no pasa'); assert.ok(go(false) < 47, type + ': contigo, pasa'); s.structures[0].plan = { need: {}, work: 1 }; s.structures = [...s.structures]; assert.ok(go(true) < 47, 'un plano no estorba'); }
});

test('dos puertas juntas se abren como portón', () => {
  const s = clear(), a = add(s, 'gate', 48.5, 48), b = add(s, 'gate', 49.5, 48), c = add(s, 'gate', 46, 44.5); const hinge = o => doorsOf(s).find(d => d.b === o).hinge; assert.deepEqual([hinge(a), hinge(b), hinge(c)], [-1, 1, -1]);
});

test('la casita cuenta ventanas y huecos, y una partida anterior la da por hecha', () => {
  const s = clear(), [, , met, progress] = GOALS.find(g => g[0] === 'house'); for (const [t, x, y] of [['wall', 48.5, 48], ['wall', 49.5, 48], ['window', 48, 48.5]]) add(s, t, x, y); assert.ok(!met(s)); assert.match(progress(s), /3 de 4 · techo: falta/);
  add(s, 'wall', 48, 49.5, { plan: { need: {}, work: 1 } }); assert.ok(!met(s), 'un plano todavía no cuenta'); add(s, 'wall', 50, 48.5); add(s, 'roof', 49, 49); assert.ok(met(s), 'sin la pieza de entrada también vale');
  assert.ok(normalize(JSON.parse(serialize(s))).goals.includes('house')); checkGoals(s); assert.ok(s.goals.includes('house')); for (const [id, , , p] of GOALS) if (p) assert.ok(p(s).length > 3, id);
});

test('a veces llegan gemelas, iguales a su mamá, sin pasar de siete', () => {
  const s = clear(), y = s.twins[1], seq = (...v) => () => (v.length > 1 ? v.shift() : v[0]), one = births(s, y, seq(TWIN_ODDS + 0.01, 0.4)); assert.equal(one.length, 1);
  const two = births(s, y, seq(TWIN_ODDS - 0.01, 0.3)); assert.equal(two.length, 2); assert.ok(two.every(k => k.hair === y.hair) && two[0].name !== two[1].name && two[0].id !== two[1].id); assert.ok(two[0].memories.some(m => m.includes(two[1].name)));
  while (s.children.length < MAX_CHILDREN - 1) familyEvent(s); assert.equal(births(s, y, () => 0).length, 1, 'solo cabía una'); assert.equal(births(s, y, () => 0).length, 0); assert.equal(s.children.length, MAX_CHILDREN);
  const b = normalize(JSON.parse(serialize(s))); assert.deepEqual(b.children.map(c => c.name), s.children.map(c => c.name)); let n = 0; for (let i = 0; i < 2000; i++) { const t = newLike(); n += births(t, y).length - 1; } assert.ok(n > 300 && n < 500, `gemelas: ${n} de 2000`);
});
const base = clear(), newLike = () => ({ ...base, children: [], familyEventLog: [] });

test('abrazo, beso y baile: se acercan, dan cariño y se sueltan si caminas', () => {
  const s = clear(), [t] = s.twins, p = s.player; Object.assign(p, { x: 48, y: 48 }); Object.assign(t, { x: 49.8, y: 48, bond: 70 }); t.act.x = t.x; t.act.y = t.y;
  for (const kind of ['hug', 'kiss', 'dance']) { const b = t.bond, n = Object.keys(t.today).length; assert.equal(startDuo(s, t, kind), ''); assert.equal(s.duo.kind, kind); run(s, 1.5); assert.equal(s.duo.step, 'on'); assert.ok(Math.hypot(t.x - p.x, t.y - p.y) < 1); for (let i = 0; i < (DUO[kind].time + DUO.pat.time) * 20 + 10 && s.duo; i++) tick(s, STILL, 0.05); assert.equal(s.duo, null); assert.equal(t.bond - b, CARE[kind].gain[0]); assert.equal(Object.keys(t.today).length, n + 1); assert.notEqual(t.act?.kind, 'duo'); }
  startDuo(s, t, 'hug'); run(s, 0.8); run(s, 0.3, { x: 1, y: 0 }); assert.equal(s.duo, null, 'al caminar se sueltan'); assert.equal(t.today.hug, 1, 'y no cuenta doble');
});

test('el beso es solo entre adultos, con confianza y si ella quiere', () => {
  const s = clear(), [t] = s.twins, kid = familyEvent(s), p = s.player; Object.assign(p, { x: 48, y: 48 }); for (const c of [t, kid]) Object.assign(c, { x: 48.8, y: 48 }); assert.ok(duoWhyNot(s, kid, 'kiss')); startDuo(s, kid, 'kiss'); assert.equal(s.duo, null);
  t.bond = KISS_BOND - 1; assert.match(startDuo(s, t, 'kiss'), /Todavía no/); assert.equal(s.duo, null); t.bond = 90; t.needs.thirst = 90; assert.match(startDuo(s, t, 'kiss'), /sed/); t.needs.thirst = 5; t.act = { kind: 'sleep', there: true }; assert.match(startDuo(s, t, 'hug'), /dormida/); t.act = null;
  for (const kind of ['hug', 'dance']) { assert.equal(startDuo(s, kid, kind), ''); assert.equal(s.duo.kind, kind); s.duo = null; kid.act = null; } Object.assign(t, { x: 55 }); assert.match(startDuo(s, t, 'hug'), /Acércate/);
});
