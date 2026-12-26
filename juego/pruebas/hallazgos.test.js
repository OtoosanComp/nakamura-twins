// Los objetos que Niji trae de sus viajes (¡arruina la sorpresa!): cómo salen, qué hacen y cómo se guardan.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newState, normalize, serialize, moveAway, newChild } from '../src/state.js';
import { tick, sleep, nearbyTargets, gather, advanceClock, activity } from '../src/sim.js';
import { startPlay, stopPlay, gift, giftsLeft } from '../src/bond.js';
import { FINDS, TRADES, TRADER, BUILDS, GIFTS, SEASONS, RECIPES, DISHES, ITEM_NAMES, HOME, JADE_ENERGY, BITE, SCARE, SEASON_VEG, HARVEST, SKY_HOURS, MAX_FARM } from '../src/config.js';
import { CATALOG } from '../src/build.js';
import { SEATS, sitDown, companion } from '../src/bench.js';
import { KIT } from '../src/kit.js';
import * as T from '../src/trader.js';
import * as F from '../src/finds.js';
import * as W from '../src/world.js';
import * as camp from '../src/camp.js';
import * as farm from '../src/farm.js';
import { weatherNow, raining, skyAsked } from '../src/weather.js';

const STILL = { x: 0, y: 0 }, rng = (seed = 7) => () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296, IDS = Object.keys(FINDS);
const happy = s => { for (const c of [s.player, ...s.twins, ...s.children]) Object.assign(c.needs, { hunger: 0, thirst: 0, energy: 100, social: 0, fun: 0 }); };
const clear = (day = 2, minute = 600) => { const s = newState(0); Object.assign(s, { day, minute, order: null, animals: [] }); for (const r of s.resources) if (W.dist(r, HOME) < 14) r.amount = -1; happy(s); return s; };
const put = (s, type, x, y, more) => { const b = { type, x: HOME.x + x, y: HOME.y + y, ...more }; s.structures.push(b); W.rebuilt(s); return b; };
const until = (s, ok, most, r = rng()) => { for (let t = 0; t < most; t += 0.05) { if (ok()) return t; if (Math.round(t * 20) % 40 === 0) happy(s); tick(s, STILL, 0.05, r); } return Infinity; };
const back = s => normalize(JSON.parse(serialize(s)));

test('son veinte, cinco por estación, cinco para la mina, con dibujo y nombre, y ninguno se puede fabricar', () => {
  assert.equal(IDS.length, 20); assert.equal(IDS.filter(k => FINDS[k].mine).length, 5); for (const { id } of SEASONS) assert.equal(IDS.filter(k => FINDS[k].season === id).length, 5, id);
  const s = clear(); for (const k of IDS) {
    const f = FINDS[k]; assert.ok(KIT[k] && f.name && f.riddle && f.text && ITEM_NAMES[k] && T.some(1, k), k); assert.equal(s.inventory[k], 0); assert.ok(!RECIPES[k] && !DISHES[k]); assert.ok(!f.riddle.toLowerCase().includes(f.name.toLowerCase()), 'la pista no dice qué es');
    for (const [m, n] of Object.entries(f.give)) assert.ok(n > 0 && m in s.inventory && !FINDS[m], `${k} pide ${m}`); assert.equal(f.how === 'build', BUILDS[k]?.rare === k, k); assert.equal(['treat', 'gift'].includes(f.how), !!GIFTS[k], k); assert.equal(f.how === 'treat', !!GIFTS[k]?.eat);
    if (f.how === 'build') { assert.ok(CATALOG.some(c => c.items.includes(k))); assert.deepEqual(BUILDS[k].cost, { [k]: 1 }); }
  }
  const others = [...Object.values(RECIPES), ...Object.values(DISHES)].flatMap(r => Object.keys(r.cost)); assert.ok(!others.some(k => FINDS[k]));
});

test('los paquetes salen según la estación, no se repiten y en pocas visitas se junta la colección', () => {
  const s = clear(5), r = rng(3), seen = []; let visits = 0;
  while (s.finds.length < 20 && visits < 9) { const offers = T.stockTrader(s, r), shut = offers.filter(o => FINDS[o.id] && !s.finds.includes(o.id)); assert.ok(shut.length <= TRADER.parcels && offers.length <= 24); assert.equal(new Set(offers.map(o => o.id)).size, offers.length); seen.push(shut.length); for (const o of shut) s.finds.push(o.id); for (const o of offers) if (FINDS[o.id] && !shut.includes(o)) assert.ok(FINDS[o.id].again); visits++; s.day += 7; }
  assert.equal(visits, 5, seen.join()); const later = T.stockTrader(s, r).filter(o => FINDS[o.id]); assert.equal(later.length, TRADER.again, 'después trae lo que se acaba'); assert.ok(later.every(o => FINDS[o.id].again));
});

test('abrir un paquete: se paga, queda en la colección y se guarda', () => {
  const s = clear(5, 700); until(s, () => T.shopOpen(s), 3); const o = s.trader.offers.find(o => FINDS[o.id]); assert.ok(o); assert.match(T.trade(s, o), /Te falta/); assert.deepEqual(s.finds, []); for (const k in FINDS[o.id].give) s.inventory[k] = 60; T.trade(s, o); assert.deepEqual(s.finds, [o.id]); assert.equal(s.inventory[o.id], FINDS[o.id].n || 1);
  farm.checkGoals(s); assert.ok(s.goals.includes('parcel')); const b = back(s); assert.deepEqual(b.finds, s.finds); assert.deepEqual(b.trader.offers, s.trader.offers); assert.equal(b.inventory[o.id], s.inventory[o.id]); const m = moveAway(s, { seed: 5, size: 240 }); assert.deepEqual((m.state || m).finds, s.finds);
  assert.deepEqual(normalize({ ...JSON.parse(serialize(s)), finds: ['nada', 7, 'conch'], globe: { day: 5, kind: 'fuego' } }).finds, ['conch']);
});

test('partidas de la 0.16: Niji ya no tarda un año, y si estaba en el puerto trae paquetes', () => {
  const old = (day, next, more = {}) => { const s = clear(day, 700), raw = JSON.parse(serialize(s)); delete raw.finds; for (const k of IDS) delete raw.inventory[k]; raw.trader = { next, offers: null, met: false, visits: 1, ...more }; return raw; };
  for (const [day, next, want] of [[8, 33, 12], [12, 33, 12], [13, 33, 19], [30, 33, 33], [3, 5, 5], [6, 5, 5]]) assert.equal(normalize(old(day, next)).trader.next, want, `día ${day}`);
  const b = normalize({ ...old(6, 5, { offers: [{ id: 'starseed', left: 0 }], met: true }), done: { treasure: true } }); assert.equal(b.trader.offers, null); until(b, () => b.trader.offers, 3); assert.ok(b.trader.offers.some(o => FINDS[o.id])); assert.ok(!b.trader.offers.some(o => TRADES[o.id].kind === 'treasure'), 'el de este año ya lo vendió');
});

test('primavera: campana, regadera, huevo, papalote y farolito', () => {
  let s = clear(); put(s, 'chime', 3, 0); const plain = clear(); s.twins[0].bond = plain.twins[0].bond = 50; sleep(s, rng()); sleep(plain, rng()); assert.ok(s.twins[0].bond > plain.twins[0].bond); assert.ok(s.twins[0].needs.fun < plain.twins[0].needs.fun || plain.twins[0].needs.fun === 0);
  s = clear(); const plots = [0, 2.2, 4.4, 20].map(x => put(s, 'garden', x + 2, 3, { crop: { g: 0, wet: false } })); s.inventory.water = 0; assert.match(farm.tendPlot(s, plots[0]), /Necesitas agua/); s.inventory.raincan = 1; assert.match(farm.tendPlot(s, plots[0]), /3 huertos/); assert.deepEqual(plots.map(b => b.crop.wet), [true, true, true, false]); assert.equal(s.inventory.water, 0);
  s = clear(); s.inventory.starsegg = 1; for (let i = 0; i < MAX_FARM; i++) s.animals.push(Object.assign(farm.newBeast(i + 1, 'sheep', HOME.x + 5, HOME.y), { tame: true, trust: 3 })); sleep(s, rng()); const hen = s.animals.find(a => a.kind === 'starhen'); assert.ok(hen?.tame && hen.ready); assert.equal(s.inventory.starsegg, 0); assert.deepEqual(farm.collect(s, hen), ['egg', 2]); assert.equal(farm.voiceOfBeast(hen), 'chicken'); assert.equal(farm.tameCount(s), MAX_FARM); const b = back(s); assert.ok(b.animals.find(a => a.kind === 'starhen').tame, 'no cuenta para el máximo'); sleep(s, rng()); assert.equal(s.animals.filter(a => a.kind === 'starhen').length, 1); assert.ok(hen.ready);
  s = clear(); for (let i = 0; i < 7; i++) s.children.push(newChild(i + 1, HOME.x + 2 + i * 0.7, HOME.y + 1, 'copper')); s.inventory.kite = 1; assert.match(F.useFind(s, 'kite', rng()), /papalote/); assert.ok(s.play.kite); assert.equal(s.play.who.length, 9, 'juegan todas'); until(s, () => !s.play, 30); for (const c of s.twins) assert.ok(c.today.play >= 1); assert.equal(s.inventory.kite, 1, 'no se gasta');
});

test('verano: caracola, raspado, hamaca, anzuelo y botas', () => {
  let s = clear(); s.inventory.conch = 1; const [a, b] = s.twins; Object.assign(a, { x: HOME.x + 9, y: HOME.y }); Object.assign(b, { x: HOME.x - 8, y: HOME.y + 3, act: { kind: 'sleep', there: true, x: 0, y: 0, time: 9 } }); assert.match(F.useFind(s, 'conch'), /Tsuki viene/); assert.equal(b.act.kind, 'sleep', 'a las dormidas no las despierta'); assert.ok(until(s, () => W.dist(a, s.player) < 2.6, 8) < 6);
  s = clear(); s.inventory.shavedice = 2; s.player.needs.thirst = 90; assert.match(F.useFind(s, 'shavedice'), /qué rico/); assert.equal(s.player.needs.thirst, 20); s.twins[0].needs.thirst = 90; assert.ok(giftsLeft(s, s.twins[0]).includes('shavedice')); gift(s, s.twins[0], 'shavedice'); assert.ok(s.twins[0].needs.thirst <= 20); assert.equal(s.inventory.shavedice, 0); assert.match(F.useFind(s, 'shavedice'), /no tienes/);
  const gain = type => { const s = clear(), b = put(s, type, 3, 1); s.twins = s.twins.slice(0, 1); Object.assign(s.player, { x: b.x + 1.2, y: b.y }); s.player.needs.energy = 20; assert.ok(nearbyTargets(s).some(t => t.kind === 'sit'), type); sitDown(s, b); for (let i = 0; i < 100; i++) tick(s, STILL, 0.05, rng(i)); return s.player.needs.energy - 20; }; assert.ok(gain('hammock') > gain('bench') * 1.8);
  s = clear(); const bite = hook => { s.inventory.goldhook = hook; farm.castLine(s, () => 0.5); return s.player.fishing.bite; }; assert.equal(bite(1), bite(0) / 2); s.inventory.goldhook = 1; farm.castLine(s, () => 0.5); s.player.fishing.t = s.player.fishing.bite + BITE + 0.5; farm.updateFishing(s, 0.01); assert.ok(s.player.fishing, 'más tiempo para jalar'); farm.reel(s, () => 0.9); assert.equal(s.inventory.fish, 2);
  const run = boots => { const s = clear(), x = s.player.x; s.inventory.windboots = boots; for (let i = 0; i < 20; i++) tick(s, { x: 0.7, y: 0.7 }, 0.05, rng()); return Math.hypot(s.player.x - x, s.player.y - HOME.y); }; assert.ok(run(1) > run(0) * 1.15);
});

test('otoño: espantapájaros, pastelito, cajita, campana y pico', () => {
  let s = clear(23); const near = put(s, 'garden', 3, 3, { crop: { g: 2, wet: false } }), far = put(s, 'garden', 14, 3, { crop: { g: 2, wet: false } }); put(s, 'scarecrow', 3, 5); farm.tendPlot(s, near); assert.equal(s.inventory.veg, HARVEST + SCARE.veg); farm.tendPlot(s, far); assert.equal(s.inventory.veg, HARVEST * 2 + SCARE.veg);
  s = clear(23); const g = put(s, 'garden', 3, 1, { crop: { g: 2, wet: false } }); put(s, 'scarecrow', 5, 1); put(s, 'chest', -3, 0); until(s, () => !g.crop && !s.twins.some(c => c.carry), 60); assert.equal(s.inventory.veg, HARVEST + SCARE.veg, 'la familia también cosecha de más');
  s = clear(2, 1300); put(s, 'chest', 2, 0); s.inventory.berries = 20; put(s, 'scarecrow', 4, 0); for (let i = 0; i < 40; i++) { s.foxDay = 0; farm.foxVisit(s, () => 0); } assert.equal(s.inventory.berries, 20, 'el zorro no se acerca');
  s = clear(); s.order = { phase: 'afternoon', kind: 'food', left: ['yami'] }; s.minute = 800; s.inventory.mooncake = 1; s.twins[1].needs.hunger = 80; gift(s, s.twins[1], 'mooncake'); assert.deepEqual(s.order.left, []); assert.equal(s.twins[1].needs.hunger, 25);
  s = clear(); const box = put(s, 'musicbox', 2, 2); s.children.push(newChild(1, HOME.x + 3, HOME.y + 3, 'copper')); for (const c of s.twins) { c.needs.fun = 90; c.act = null; } Object.assign(s.player, { x: box.x + 1, y: box.y }); const t = nearbyTargets(s).find(t => t.kind === 'wind'); assert.ok(t); assert.match(gather(s, t), /bailan/); let danced = 0; for (let i = 0; i < 160; i++) { tick(s, STILL, 0.05, rng(i)); danced = Math.max(danced, s.twins.filter(c => c.act?.kind === 'dance' && c.act.there).length); } assert.equal(danced, 2); assert.equal(activity(s.twins[0]), 'Bailando'); assert.ok(s.twins[0].needs.fun < 80); assert.ok(!nearbyTargets(s).some(t => t.kind === 'wind')); until(s, () => !s.tune, 12); assert.ok([...s.twins, ...s.children].every(c => c.act?.kind !== 'dance'));
  s = clear(); put(s, 'chest', 0, 0); const p = s.player, [a, b] = s.twins; assert.match(F.whyNoHome(s), /Ya estás/); const away = W.freeSpot(s, HOME.x + 22, HOME.y - 6); Object.assign(p, away); Object.assign(a, away); Object.assign(b, { x: HOME.x - 20, y: HOME.y }); const was = { x: b.x, y: b.y }; assert.equal(F.whyNoHome(s), null); assert.deepEqual(F.goHome(s), [a]); assert.ok(W.dist(p, HOME) < 5 && W.dist(a, HOME) < 5 && W.isFree(s, p.x, p.y)); assert.deepEqual({ x: b.x, y: b.y }, was);
  const hits = pick => { const s = clear(), r = s.resources.find(r => r.type === 'boulder' && r.amount > 0); s.twins.forEach(c => { c.x = HOME.x; c.y = HOME.y; }); Object.assign(s.player, { x: r.x + 1.3, y: r.y }); s.inventory.starpick = pick; let n = 0; while (r.amount > 0 && n < 30) { gather(s, { kind: 'boulder', r }, rng()); n++; } return [n, s.inventory.stone]; }, [slow, one] = hits(0), [fast, more] = hits(1); assert.equal(fast, Math.ceil(slow / 2)); assert.equal(more, one + 1);
});

test('invierno: kotatsu, esfera, chocolate, peluche y amuleto', () => {
  const s = clear(23), k = put(s, 'kotatsu', 3, 2); Object.assign(s.player, { x: k.x - 1.4, y: k.y }); assert.ok(!W.isFree(s, k.x, k.y)); const [t] = s.twins; s.twins = [t]; Object.assign(t, { x: k.x - 2, y: k.y - 2 }); const bond = t.bond = 50; assert.match(sitDown(s, k), /calorcito/); assert.ok(until(s, () => companion(s), 15) < 15, 'alguien se mete'); assert.match(activity(t), /kotatsu/); for (let i = 0; i < 90; i++) tick(s, STILL, 0.05, rng(i)); assert.ok(t.bond >= bond + 5); assert.equal(Object.keys(SEATS).length, 3);
  const g = clear(10, 600); g.inventory.snowglobe = 1; assert.equal(F.whyNoSky(g), null); F.askSky(g, 'rain'); g.minute += 30; assert.equal(weatherNow(g).kind, 'rain'); assert.ok(raining(g)); const plot = put(g, 'garden', 3, 3, { crop: { g: 0, wet: false } }); for (let i = 0; i < 50; i++) tick(g, STILL, 0.05, rng(i)); assert.ok(plot.crop.wet, 'riega de verdad'); assert.ok(F.whyNoSky(g)); assert.match(F.askSky(g, 'snow'), /mañana/); assert.equal(weatherNow(back(g)).kind, 'rain', 'sigue al volver a abrir'); g.minute = 600 + SKY_HOURS * 60 + 1; assert.equal(skyAsked(g), null, 'dura unas horas'); assert.ok(F.whyNoSky(g), 'pero solo una vez al día'); g.day = 11; g.minute = 620; assert.equal(skyAsked(g), null); assert.equal(F.whyNoSky(g), null, 'al otro día se puede otra vez');
  const c = clear(); c.inventory.cocoa = 1; c.player.needs.energy = 20; F.useFind(c, 'cocoa'); assert.equal(c.player.needs.energy, 75); c.inventory.catplush = 1; c.children.push(newChild(1, HOME.x, HOME.y, 'copper')); const kid = c.children[0]; kid.bond = 50; gift(c, kid, 'catplush'); assert.equal(kid.bond, 50 + GIFTS.catplush.bond);
  const j = clear(); j.player.needs.energy = 3; tick(j, STILL, 0.05, rng()); assert.ok(j.player.needs.energy < 4); j.inventory.jadepaw = 1; tick(j, STILL, 0.05, rng()); assert.equal(j.player.needs.energy, JADE_ENERGY);
});

test('la familia arma lo que viene en paquetes, y al quitarlo o mudarse vuelve a la mochila', () => {
  for (const k of IDS.filter(k => FINDS[k].how === 'build')) {
    const s = clear(); s.inventory[k] = 1; let why = 'x'; for (let d = 3; d < 9 && why; d++) why = camp.placePlan(s, k, HOME.x + d, HOME.y + 1); assert.ok(!why, `${k}: ${why}`); const b = s.structures[0]; assert.ok(until(s, () => !b.plan, 60) < 60, k); assert.equal(s.inventory[k], 0); const again = back(s); assert.equal(again.structures[0].type, k); const m = moveAway(s, { seed: 5, size: 240 }); assert.equal((m.state || m).inventory[k], 1); camp.removeBuild(s, b); assert.equal(s.inventory[k], 1);
  }
});

test('nada de esto se atora: dormir, nadar o pelearse a media acción', () => {
  const s = clear(); for (const k of IDS) s.inventory[k] = 2; const box = put(s, 'musicbox', 2, 2); F.windUp(s, box); s.structures = []; W.rebuilt(s); tick(s, STILL, 0.05, rng()); assert.equal(s.tune, null); assert.ok(s.twins.every(c => c.act?.kind !== 'dance')); startPlay(s, s.twins[0], rng(), true); assert.match(F.useFind(s, 'conch'), /ocupados/); assert.match(F.whyNoHome(s), /ocupados/); stopPlay(s);
  s.player.bed = { b: {}, time: 0 }; assert.match(F.useFind(s, 'kite'), /levántate/); s.player.bed = null; for (const c of s.twins) c.bond = 10; assert.match(F.useFind(s, 'conch'), /Nadie contesta/); advanceClock(s, 1440, rng()); assert.equal(s.inventory.starsegg, 1); sleep(s, rng()); assert.equal(s.inventory.starsegg, 0);
});
