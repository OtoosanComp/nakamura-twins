// Encargos, mercader, regalos y cepillado.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newState, normalize, serialize, moveAway } from '../src/state.js';
import { tick, sleep, familyEvent, nearbyTargets, activity } from '../src/sim.js';
import { gift, giftsLeft } from '../src/bond.js';
import { startDuo, duoWhyNot } from '../src/duo.js';
import { tasksFor, taskWhyNot, giveTask, dropTask } from '../src/tasks.js';
import { updateTrader, trade, canTrade, tradeText, stockTrader, some } from '../src/trader.js';
import { isFree, findRoute, dist, resourcesNear } from '../src/world.js';
import { TASKS, TRADES, TRADER, DISHES, ITEM_NAMES, GIFTS, FOOD, HOME } from '../src/config.js';
import * as camp from '../src/camp.js';
import * as farm from '../src/farm.js';

const STILL = { x: 0, y: 0 };
function rng(seed = 7) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }
const happy = s => { for (const c of [s.player, ...s.twins, ...s.children]) Object.assign(c.needs, { hunger: 0, thirst: 0, energy: 100, social: 0, fun: 0 }); };
function ready(type) { const s = newState(); s.minute = 600; s.order = null; happy(s); s.trader.next = 99; Object.assign(s.inventory, { water: 9, berries: 9 }); if (type) build(s, type); return s; }
function build(s, type) { for (let d = 0; d < 12; d++) for (const [a, b] of [[d, 0], [0, d], [-d, 0], [0, -d], [d, d], [-d, -d]]) if (!camp.placePlan(s, type, s.player.x + 2 + a, s.player.y + b)) { const p = s.structures.at(-1); for (const k in p.plan.need) p.plan.need[k] = 0; camp.finishBuild(s, p); return p; } assert.fail(type); }
// Corre hasta que termine el encargo; las mantiene atendidas para medir solo el encargo.
function run(s, c, max = 400, r = rng(3)) { const seen = new Set(); let i = 0; for (; i < max * 20 && c.task; i++) { if (i % 20 === 0) happy(s); s.minute = 600; tick(s, STILL, 0.05, r); if (c.act) { seen.add(c.act.kind); assert.ok(activity(c), c.act.kind); } } return { seen, time: i / 20 }; }

test('cada quien recibe encargos según su edad', () => {
  const s = ready(); familyEvent(s, rng(2)); const girl = s.children[0]; assert.ok(tasksFor(girl).length >= 4); assert.ok(!['chop', 'mine', 'hunt'].some(k => tasksFor(girl).includes(k)), 'una niña no tala, no pica ni caza');
  assert.equal(tasksFor(s.twins[0]).length, Object.keys(TASKS).length); girl.grown = true; assert.ok(!tasksFor(girl).includes('hunt')); for (const k in TASKS) assert.ok(TASKS[k].name && TASKS[k].note && (TASKS[k].none || k === 'rest' || k === 'follow'), k);
});

test('talar, picar y traer agua: lo hacen, lo guardan y avisan', () => {
  for (const [kind, item, act] of [['chop', 'wood', 'chop'], ['mine', 'stone', 'mine'], ['fetch', 'water', 'fetch'], ['pick', 'berries', 'pick']]) {
    const s = ready(), c = s.twins[1], had = s.inventory[item]; s.news.length = 0; giveTask(s, c, kind, rng()); assert.equal(c.task?.kind, kind, kind); assert.ok(s.done.task);
    const { seen, time } = run(s, c); assert.equal(c.task, null, `${kind} no terminó`); assert.ok(seen.has(act), kind); assert.ok(s.inventory[item] > had, `${kind}: ${s.inventory[item]} contra ${had}`); assert.match(s.news.join('|'), new RegExp(`📋 Yami trajo \\d+ de ${ITEM_NAMES[item]}`)); assert.ok(time > 5, `${kind} en ${time} s`);
  }
});

test('cazar, pescar, cocinar y acompañar', () => {
  let s = ready(), c = s.twins[1]; s.animals = [{ id: 'a1', kind: 'rabbit', x: s.player.x + 5, y: s.player.y, face: { x: 1, y: 0 }, moving: false, trust: 0, tame: false, hp: 1, calm: 5, home: { x: s.player.x + 5, y: s.player.y } }]; giveTask(s, c, 'hunt', rng()); run(s, c); assert.ok(s.inventory.meat >= 1, 'trae carne');
  s = ready(); c = s.twins[0]; assert.equal(giveTask(s, c, 'fish', rng()), TASKS.fish.none, 'sin caña no hay pesca'); assert.ok(!c.task); s.inventory.rod = 1; const fish = s.inventory.fish; giveTask(s, c, 'fish', rng()); run(s, c); assert.ok(s.inventory.fish > fish);
  s = ready('fire'); c = s.twins[0]; s.inventory.fish = 3; giveTask(s, c, 'cook', rng()); run(s, c); assert.ok(s.inventory.grill >= 1); assert.match(s.news.join('|'), /📋 Tsuki ya cocinó/);
  s = ready(); c = s.twins[0]; giveTask(s, c, 'follow'); for (let i = 0; i < 1200; i++) { if (i % 20 === 0) happy(s); tick(s, { x: i < 900 ? 0.6 : 0, y: 0 }, 0.05, rng(4)); } assert.ok(c.task, 'sigue hasta que le digas'); assert.ok(dist(c, s.player) < 4, `${dist(c, s.player)}`); assert.match(dropTask(s, c), /lo que quiera/); assert.equal(c.task, null);
});

test('pueden decir que no, y sus necesidades van primero', () => {
  const s = ready(), c = s.twins[0]; c.bond = 5; assert.match(giveTask(s, c, 'chop'), /molesta/); assert.ok(!c.task); c.bond = 80; c.needs.energy = 10; assert.match(giveTask(s, c, 'chop'), /cansada/); assert.equal(taskWhyNot(s, c, 'rest'), null); c.needs.energy = 100;
  c.needs.thirst = 90; assert.match(giveTask(s, c, 'mine'), /beber/); c.needs.thirst = 0; s.minute = 1430; assert.match(giveTask(s, c, 'pick'), /dormir/); s.minute = 600;
  giveTask(s, c, 'chop', rng()); c.needs.thirst = 85; c.act = null; let drank = false; const r = rng(5); for (let i = 0; i < 1200 && !drank; i++) { tick(s, STILL, 0.05, r); drank = c.needs.thirst < 50; } assert.ok(drank, 'bebe aunque tenga encargo');
  sleep(s, r); assert.equal(c.task, null, 'al dormir se olvida'); assert.ok(!('task' in JSON.parse(serialize(s)).twins[0]), 'no se guarda');
});

test('el mercader llega de día, no estorba, se va al atardecer y vuelve a los tres o cuatro días', () => {
  for (const seed of [0, 1, 5, 9]) { const s = newState(0, seed ? { seed, size: 240 } : undefined), r = rng(seed + 3); s.day = 3; s.minute = 300; updateTrader(s, r); assert.equal(s.trader.here, null, 'de madrugada no'); s.minute = 600; updateTrader(s, r); const h = s.trader.here; assert.ok(h, `terreno ${seed}`);
    assert.ok(dist(h, camp.campOf(s)) < 20); assert.equal(isFree(s, h.x, h.y), false, 'el puesto ocupa lugar'); assert.ok(findRoute(s, s.player, h, 1.9), 'se puede llegar'); assert.ok(camp.placePlan(s, 'fire', h.x, h.y), 'ahí no se construye');
    Object.assign(s.player, { x: h.x, y: h.y + 1.7 }); assert.ok(nearbyTargets(s).some(t => t.kind === 'trade')); assert.match(s.news.join('|'), /Llegó el mercader/);
    s.minute = TRADER.closes + 1; updateTrader(s, r); assert.equal(s.trader.here, null); assert.ok(isFree(s, h.x, h.y), 'deja el lugar libre'); assert.ok([3, 4].includes(s.trader.next - 3)); s.day = 4; s.minute = 600; updateTrader(s, r); assert.equal(s.trader.here, null); s.day = s.trader.next; updateTrader(s, r); assert.ok(s.trader.here); }
});

test('trueque: das, recibes, se acaba; las recetas se aprenden una vez', () => {
  const s = ready(), full = () => { for (const k in ITEM_NAMES) s.inventory[k] = 50; };
  for (const id in TRADES) { const t = TRADES[id]; for (const k of [...Object.keys(t.give), ...Object.keys(t.get || {})]) assert.ok(ITEM_NAMES[k], `${id}: ${k}`); full(); const o = { id, left: t.times }, text = tradeText(id); assert.ok(text.give && text.get); assert.ok(canTrade(s, o)); assert.match(trade(s, o), /Trato hecho|Aprendiste/); for (const k in t.give) assert.equal(s.inventory[k], 50 - t.give[k] + (t.get?.[k] || 0)); for (const k in t.get || {}) if (!t.give[k]) assert.equal(s.inventory[k], 50 + t.get[k]); assert.equal(o.left, t.times - 1); assert.match(trade(s, { id, left: 0 }), /no le queda|ya la sabes/); }
  assert.deepEqual([...s.known].sort(), Object.keys(DISHES).filter(k => DISHES[k].secret).sort()); for (const k in s.inventory) s.inventory[k] = 0; const poor = { id: 'ribbon', left: 1 }; assert.match(trade(s, poor), /Te falta/); assert.equal(poor.left, 1); assert.equal(some(1, 'ribbon'), '1 listón'); assert.equal(some(2, 'ribbon'), '2 listones');
  const fresh = ready(); for (let i = 1; i < 30; i++) { const offers = stockTrader(fresh, rng(i)); assert.equal(new Set(offers.map(o => o.id)).size, offers.length); assert.equal(offers.filter(o => TRADES[o.id].kind === 'recipe').length, 1); assert.equal(offers.filter(o => TRADES[o.id].kind === 'gift').length, 1); assert.equal(offers.length, 2 + TRADER.swaps); }
});

test('recetas aprendidas: se cocinan, se comen y se guardan', () => {
  const s = ready(); for (const id of ['omelet', 'pie', 'stew']) { Object.assign(s.inventory, Object.fromEntries(Object.entries(DISHES[id].cost))); assert.equal(farm.canCook(s, id), false, 'sin receta no'); s.known.push(id); assert.match(farm.cook(s, id), /Cocinaste/); assert.ok(s.inventory[id] > 0 && FOOD[id].hunger > 0); }
  const b = normalize(JSON.parse(serialize(s))); assert.deepEqual(b.known, s.known); assert.equal(b.inventory.pie, s.inventory.pie);
});

test('regalos: cada uno da lo suyo y el cepillado es solo para Tsuki y Yami', () => {
  const s = ready(), c = s.twins[0]; Object.assign(s.inventory, { scarf: 1, bell: 1, ribbon: 1, toyfish: 1 }); assert.equal(giftsLeft(s).length, 4); for (const k in GIFTS) { c.bond = 20; gift(s, c, k); assert.equal(Math.round(c.bond), 20 + GIFTS[k].bond, k); assert.equal(s.inventory[k], 0); } assert.equal(giftsLeft(s).length, 0);
  familyEvent(s, rng(2)); assert.ok(duoWhyNot(s, s.children[0], 'brush'), 'a las hijas no'); c.bond = 50; happy(s); Object.assign(c, { x: s.player.x + 1, y: s.player.y, act: null, route: null }); startDuo(s, c, 'brush'); const r = rng(6); let most = 0; for (let i = 0; i < 400 && s.duo; i++) { most = Math.max(most, s.duo.t || 0); tick(s, STILL, 0.05, r); }
  assert.equal(s.duo, null); assert.ok(most > 5); assert.ok(c.bond > 50 && c.today.brush && s.done.brush);
});

test('partidas de antes y mudanza: el mercader no se pierde', () => {
  const s = newState(); s.day = 9; const old = JSON.parse(serialize(s)); delete old.trader; delete old.known; for (const k of ['bell', 'ribbon', 'toyfish', 'omelet', 'pie', 'stew']) delete old.inventory[k];
  const b = normalize(old); assert.deepEqual(b.known, []); assert.equal(b.inventory.bell, 0); b.minute = 600; updateTrader(b, rng()); assert.ok(b.trader.here, 'llega pronto'); const back = normalize(JSON.parse(serialize(b))); assert.deepEqual(back.trader, b.trader); assert.equal(isFree(back, b.trader.here.x, b.trader.here.y), false);
  const m = moveAway(b, { seed: 5, size: 240 }); assert.equal((m.state || m).trader.here, null);
});
