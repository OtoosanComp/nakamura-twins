// Lo que cansa dar cariño, mimos con las dos, caricias en la cabeza, nadar, hijas que crecen con su forma de ser y pisadas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newState, newChild, normalize, serialize } from '../src/state.js';
import { tick, sleep, familyEvent, nearbyTargets, gather } from '../src/sim.js';
import * as bond from '../src/bond.js';
import { startDuo } from '../src/duo.js';
import { byLake, enterLake, leaveLake, dryOff } from '../src/swim.js';
import { isChild, isSmall, traits, natureOf } from '../src/camp.js';
import { choreFor } from '../src/farm.js';
import { isFree, nearestRiver } from '../src/world.js';
import { groundSound } from '../src/sound.js';
import { EFFORT, NATURES, GROW_DAYS, MAX_CHILDREN, BUILDS, CARE, NEKO } from '../src/config.js';

const STILL = { x: 0, y: 0 }, copy = s => normalize(JSON.parse(serialize(s)));
function rng(seed = 7) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }
function clear() { const s = newState(); for (const r of s.resources) if (Math.hypot(r.x - 48, r.y - 48) < 14) r.amount = r.type === 'tree' ? 0 : -1; s.animals = []; return s; }
const add = (s, type, x, y) => { const b = { type, x, y }; s.structures.push(b); return b; };
function home(s) { for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) add(s, 'floor', 46.5 + i, 44.5 + j); const bed = add(s, 'bed', 48, 45); Object.assign(s.player, { x: 48.5, y: 46.6 }); return bed; }
function until(s, done, seconds = 40, r = rng(3), dir = STILL) { let t = 0; for (; t < seconds && !done(); t += 0.05) tick(s, typeof dir === 'function' ? dir() : dir, 0.05, r); return t; }
const needs = c => ({ ...c.needs }), eager = s => { for (const c of s.twins) { c.bond = 90; Object.assign(c.needs, { energy: 90, hunger: 5, thirst: 5 }); } };
const shoreSpot = s => { for (let a = 0; a < 6.3; a += 0.1) for (let d = 1; d < 8; d += 0.2) { const x = 80 + Math.cos(a) * d, y = 77 + Math.sin(a) * d; if (isFree(s, x, y) && byLake({ x, y }, 0.9)) return { x, y }; } };

test('el cariño cansa: abrazo poco, mimos bastante y con las dos casi el doble', () => {
  const s = clear(), [t] = s.twins, r = () => 0.99; eager(s); Object.assign(s.player, { x: 48, y: 52 }); Object.assign(t, { x: 48.7, y: 52 }); const a = needs(s.player); startDuo(s, t, 'hug'); until(s, () => !s.duo, 8, r); const b = needs(s.player); assert.ok(a.energy - b.energy >= EFFORT.hug.energy && a.energy - b.energy < 6); assert.ok(b.thirst > a.thirst && b.hunger > a.hunger);
  const cost = who => { const s = clear(), bed = home(s), r = rng(5); eager(s); for (const [i, c] of s.twins.entries()) Object.assign(c, { x: 49.5 + i, y: 47 }); Object.assign(s.player.needs, { energy: 90, hunger: 5, thirst: 5 }); bond.invite(s, who === 'both' ? s.twins : s.twins[0], bed, r); until(s, () => s.scene.step === 'cozy', 20, r); const n = needs(s.player); bond.finishScene(s); return [n.energy - s.player.needs.energy, s.player.needs.hunger - n.hunger, s.player.needs.thirst - n.thirst].map(Math.round); };
  const one = cost('one'), two = cost('both'); assert.deepEqual(one, Object.values(EFFORT.cozy)); assert.deepEqual(two, Object.values(EFFORT.both)); for (const i of [0, 1, 2]) assert.ok(two[i] > one[i] * 1.5);
});

test('sin fuerzas no hay baile, juego ni mimos, pero un abrazo siempre se puede', () => {
  const s = clear(), bed = home(s), [t] = s.twins; eager(s); s.inventory.rod = 1; Object.assign(t, { x: 49, y: 47 }); s.player.needs.energy = 8; assert.match(bond.invite(s, t, bed), /cansado/); assert.equal(s.scene, null); assert.match(startDuo(s, t, 'dance'), /cansado/); assert.match(bond.startPlay(s, t), /cansado/); assert.equal(startDuo(s, t, 'hug'), ''); s.duo = null; t.act = null;
  s.player.needs.energy = 90; s.player.needs.thirst = 85; assert.match(bond.invite(s, s.twins, bed), /sed/); s.player.needs.thirst = 5; s.player.needs.hunger = 90; assert.match(bond.invite(s, t, bed), /hambre/);
});

test('mimos con las dos: vienen ambas, las dos tienen que querer y la hija tiene una sola mamá', () => {
  const s = clear(), bed = home(s), r = rng(9), [t, y] = s.twins; eager(s); y.bond = 40; assert.match(bond.invite(s, s.twins, bed, r), /^Yami: /); assert.equal(s.scene, null); y.bond = 70; for (const [i, c] of s.twins.entries()) Object.assign(c, { x: 50, y: 49 + i });
  assert.match(bond.invite(s, s.twins, bed, r), /Tsuki y Yami vienen/); until(s, () => s.scene.step === 'cozy', 20, r); for (const c of s.twins) assert.equal(c.act.kind, 'cuddle'); until(s, () => false, 3, r); assert.ok(s.scene.beats > 2);
  bond.decideScene(s, 'child', y); assert.equal(s.scene.step, 'cozy', 'con Yami todavía no hay cariño suficiente'); bond.decideScene(s, 'child', t); until(s, () => s.scene.step === 'fade', 5, r); const v = bond.finishScene(s); assert.equal(v.mother, t); assert.equal(s.children.length, 0); for (const c of s.twins) { assert.equal(c.today.cozy, 1); assert.equal(c.act, null); }
  Object.assign(s.player.needs, { energy: 95, hunger: 5, thirst: 5 }); eager(s); bond.invite(s, s.twins, bed, r); until(s, () => s.scene.step === 'cozy', 20, r); bond.decideScene(s, 'hug'); until(s, () => !s.scene, 6, r); assert.equal(s.children.length, 0, 'solo mimos'); assert.equal(s.twins.every(c => c.act?.kind !== 'cuddle'), true);
});

test('mimos: mientras duran nadie más entra al cuarto, aunque sea de noche y su cama esté ahí', () => {
  for (const both of [true, false]) {
    const s = clear(), bed = home(s), r = rng(17); for (let i = 0; i < 5; i++) { add(s, 'wall', 46.5 + i, 44); add(s, i === 1 ? 'door' : 'wall', 46.5 + i, 48); } for (let i = 0; i < 4; i++) { add(s, 'wall', 46, 44.5 + i); add(s, 'wall', 51, 44.5 + i); } add(s, 'cot', 50.5, 45); add(s, 'cot', 50.5, 47); for (let i = 0; i < 4; i++) familyEvent(s, r);
    eager(s); s.minute = 1270; s.children.forEach((c, i) => Object.assign(c, { x: 46 + i, y: 50 })); s.twins.forEach((c, i) => Object.assign(c, { x: 48 + i, y: 47 })); bond.invite(s, both ? s.twins : s.twins[1], bed, r); until(s, () => s.scene.step === 'cozy', 20, r); let t = 0;
    until(s, () => { if (s.scene) { t += 0.05; for (const c of [...s.children, ...s.twins.filter(c => !s.scene.with.includes(c))]) assert.ok(!(c.x > 46 && c.x < 51 && c.y > 44 && c.y < 48), `${c.name} en el cuarto`); } return !s.scene; }, 40, r); assert.ok(t > 15); until(s, () => s.children.some(c => c.act?.kind === 'sleep' && c.act.there), 40, r); assert.ok(s.children.some(c => c.act?.kind === 'sleep' && c.act.there), 'después ya pueden dormir');
  }
});

test('a veces el abrazo termina en una caricia en la cabeza, y cuenta como un solo abrazo', () => {
  const s = clear(), kid = familyEvent(s, rng(2)); eager(s); let pats = 0; const r = rng(31), p = s.player;
  for (let i = 0; i < 30; i++) { const c = [s.twins[0], s.twins[1], kid][i % 3]; c.today = {}; p.needs.energy = 90; Object.assign(p, { x: 48, y: 52 }); Object.assign(c, { x: 48.6, y: 52, route: null, act: null, bed: null }); assert.equal(startDuo(s, c, 'hug'), ''); let pat = false; until(s, () => { pat ||= s.duo?.kind === 'pat'; return !s.duo; }, 12, r); assert.equal(s.duo, null); assert.equal(c.today.hug, 1); pats += pat; if (pat) assert.ok(s.done.pat); }
  assert.ok(pats > 5 && pats < 22, `${pats} de 30`);
});

test('nadar: se entra por la orilla del lago, se nada solo en el agua honda y se sale en tierra', () => {
  const s = clear(), p = s.player, r = rng(6), at = shoreSpot(s); s.minute = 700; for (const c of s.twins) Object.assign(c, { bond: 30 }); Object.assign(p, at); assert.ok(nearbyTargets(s).some(t => t.kind === 'swim')); enterLake(s, p); assert.ok(p.suit > 0); until(s, () => !p.swim.go, 2, r);
  let a = 0; for (let i = 0; i < 900 && p.swim; i++) { if (i % 30 === 0) a = r() * 6.28; tick(s, { x: Math.cos(a) * 0.9, y: Math.sin(a) * 0.9 }, 0.05, r); if (p.swim && !p.swim.go) { const w = nearestRiver(p.x, p.y); assert.ok(w.edge < -0.5 && w.w > 1.8, `${p.x},${p.y}`); } p.needs.energy = 90; if (!p.swim) { assert.ok(isFree(s, p.x, p.y, 0.2)); Object.assign(p, at); enterLake(s, p); } }
  until(s, () => !p.swim.go, 2, r); assert.deepEqual(nearbyTargets(s).map(t => t.kind), ['ashore']); Object.assign(p, { x: 80, y: 77 }); leaveLake(s, p); assert.ok(p.swim.home && !p.swim.go, 'desde el centro primero nada hacia la orilla'); let far = 0; const took = until(s, () => { if (p.swim?.go) far = Math.max(far, Math.hypot(p.swim.go.to.x - p.swim.go.from.x, p.swim.go.to.y - p.swim.go.from.y)); return !p.swim; }, 6, r); assert.ok(took > 0.8 && took < 5, `${took}`); assert.ok(far < 3.2, `brinco de ${far}`); assert.equal(p.swim, null); assert.ok(isFree(s, p.x, p.y, 0.2)); assert.ok(p.suit > 0); Object.assign(p, { x: 48, y: 50 }); tick(s, STILL, 0.05, r); assert.equal(p.suit, 0, 'lejos del agua vuelve su ropa');
});

test('nadar: Tsuki y Yami se animan, las hijas se quedan en la orilla con su ropa', () => {
  const s = clear(), p = s.player, r = rng(12); for (let i = 0; i < 3; i++) familyEvent(s, r); s.children[2].grown = true; eager(s); s.minute = 660; Object.assign(p, shoreSpot(s)); for (const c of [...s.twins, ...s.children]) Object.assign(c, { x: p.x, y: p.y, act: null, route: null }); enterLake(s, p); let joined = new Set();
  until(s, () => { for (const c of s.twins) { if (c.swim) joined.add(c.id); Object.assign(c.needs, { energy: 90, thirst: 5, hunger: 5 }); } for (const c of s.children) { assert.ok(!c.swim && !c.suit, c.name); assert.ok(isFree(s, c.x, c.y, 0.18), `${c.name} en el agua`); } p.needs.energy = 90; return joined.size === 2 && s.done.swim; }, 90, r); assert.equal(joined.size, 2); assert.ok(s.done.swim); assert.ok(s.twins.some(c => c.today.swim));
  const b = copy(s); for (const c of [b.player, ...b.twins]) { assert.ok(!c.swim && !c.suit); assert.ok(isFree(b, c.x, c.y, 0.2), 'al volver a abrir está en tierra'); } sleep(s, r); for (const c of [p, ...s.twins]) assert.ok(!c.swim && isFree(s, c.x, c.y, 0.2));
  enterLake(s, p); dryOff(s); assert.equal(p.swim, null);
});

test('hijas: nacen con formas de ser distintas, crecen a jóvenes y siguen siendo hijas', () => {
  const s = clear(), r = rng(4); for (let i = 0; i < MAX_CHILDREN; i++) familyEvent(s, r); const kids = s.children; assert.equal(kids.length, MAX_CHILDREN); assert.equal(new Set(kids.map(c => c.nature)).size, MAX_CHILDREN); for (const c of kids) { assert.ok(natureOf(c)); assert.ok(isSmall(c)); assert.equal(traits(c), NEKO.child); }
  const fast = traits(kids[0]).run; for (let i = 0; i < GROW_DAYS; i++) { assert.ok(!kids[0].grown); sleep(s, r); } assert.ok(kids.every(c => c.grown && isChild(c) && !isSmall(c))); assert.ok(traits(kids[0]).run > fast); assert.ok(s.news.some(n => /Ya es una joven/.test(n)));
  s.scene = null; Object.assign(s.player, { x: 48, y: 52 }); Object.assign(kids[0], { x: 48.5, y: 52 }); assert.ok(startDuo(s, kids[0], 'kiss')); assert.equal(s.duo, null, 'una hija joven tampoco entra en el romance'); assert.equal(copy(s).children.filter(c => c.grown).length, MAX_CHILDREN); assert.deepEqual(copy(s).children.map(c => [c.nature, c.born]), kids.map(c => [c.nature, c.born]));
});

test('hijas: su atención favorita da más cariño y buscan primero lo que les gusta', () => {
  const s = clear(), a = newChild(1, 48, 48, 'copper', 1, 'busy'), b = newChild(2, 48, 48, 'copper', 1, 'dancer'); s.children.push(a, b); a.bond = b.bond = 50; bond.attend(s, a, 'hug'); bond.attend(s, b, 'hug'); assert.equal(a.bond - b.bond, 2); assert.ok(CARE.dance && NATURES.dancer.loves === 'dance');
  for (const n of Object.values(NATURES)) assert.ok(CARE[n.loves], n.name); const c = newChild(3, 48, 48, 'copper', 1, 'hungry'); s.children.push(c); add(s, 'garden', 50, 50); s.inventory.seeds = 5; s.resources.push({ id: 'zz', type: 'berry', x: 49, y: 49, amount: 3, max: 3 }); Object.assign(s.inventory, { berries: 0, grill: 0, soup: 0 }); assert.equal(choreFor(s, c, rng(1))?.kind, 'pick');
});

test('la cuna ya no existe: las de antes se vuelven camitas y las hijas de antes ganan forma de ser', () => {
  assert.ok(!BUILDS.cradle); const s = clear(); familyEvent(s, rng(1)); familyEvent(s, rng(2)); const raw = JSON.parse(serialize(s)); raw.day = 3; raw.structures = [{ type: 'cradle', x: 47.5, y: 47.5 }, { type: 'cot', x: 49.5, y: 47.5 }]; for (const c of raw.children) { delete c.nature; delete c.born; delete c.grown; }
  const n = normalize(raw); assert.deepEqual(n.structures.map(b => b.type), ['cot', 'cot']); assert.equal(new Set(n.children.map(c => c.nature)).size, 2); assert.ok(n.children.every(c => natureOf(c) && c.born === 1 && !c.grown)); raw.day = 30; assert.ok(normalize(raw).children.every(c => c.grown)); raw.children[0].nature = 'constructor'; assert.ok(natureOf(normalize(raw).children[0]));
});

test('pisadas: sendero, piedras, arena y tablas suenan distinto', () => {
  const s = clear(); s.structures = [{ type: 'way_dirt', x: 50.5, y: 50.5 }, { type: 'way_sand', x: 51.5, y: 50.5 }, { type: 'way_stone', x: 52.5, y: 50.5 }, { type: 'floor', x: 53.5, y: 50.5 }]; assert.deepEqual([50, 51, 52, 53].map(x => groundSound(s, x + 0.4, 50.4)), ['stepDirt', 'stepSand', 'stepStone', 'stepWood']); assert.equal(groundSound(s, 48.5, 50.5), 'stepGrass');
  s.structures = []; const seen = new Set(); for (let x = 20; x < 80; x += 0.5) for (let y = 20; y < 80; y += 0.5) seen.add(groundSound(s, x, y)); for (const k of ['stepGrass', 'stepDirt', 'stepStone', 'stepSand']) assert.ok(seen.has(k), k);
});

test('los golpes llevan la herramienta correcta', () => {
  const s = clear(), p = s.player; Object.assign(p, { x: 48, y: 48 }); const hit = type => { s.resources = [{ id: 'q', type, x: 48.8, y: 48, amount: 3, max: 3 }]; p.swing = null; gather(s, undefined, rng(1)); return p.swing?.kind; }; assert.equal(hit('stone'), 'mine'); assert.equal(hit('tree'), 'axe'); assert.equal(hit('berry'), 'pick');
});
