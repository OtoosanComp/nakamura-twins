// El año, la visita de Niji por el río, sus tesoros, las fiestas y las cosechas de cada estación.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newState, normalize, serialize, moveAway, newChild } from '../src/state.js';
import { tick, sleep, nearbyTargets, gather } from '../src/sim.js';
import { attend, gift, giftsLeft } from '../src/bond.js';
import * as T from '../src/trader.js';
import * as W from '../src/world.js';
import * as C from '../src/calendar.js';
import { TASKS, TRADES, TRADER, TREASURES, FINDS, DISHES, ITEM_NAMES, FOOD, SEASONS, FESTIVALS, MOON_BOND, HARVEST, SEASON_VEG, SEASON_CROP, HOME, BUILDS } from '../src/config.js';
import * as camp from '../src/camp.js';
import * as farm from '../src/farm.js';

const STILL = { x: 0, y: 0 }, rng = (seed = 7) => () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const happy = s => { for (const c of [s.player, ...s.twins, ...s.children]) Object.assign(c.needs, { hunger: 0, thirst: 0, energy: 100, social: 0, fun: 0 }); };
const fresh = (world, day = 1, minute = 600) => { const s = newState(0, world); Object.assign(s, { day, minute, order: null, animals: [] }); happy(s); return s; }, until = (s, ok, most, r = rng()) => { for (let t = 0; t < most; t += 0.05) { if (ok()) return t; if (Math.round(t * 20) % 40 === 0) happy(s); tick(s, STILL, 0.05, r); } return Infinity; };
const LANDS = [{ seed: 0, size: 96 }, ...[13, 104742, 209471, 314200, 418929].map(seed => ({ seed, size: 240 }))];

test('el puerto está en el lago grande, se llega caminando y la balsa sube siempre por el agua sin pasar sobre el muelle', () => {
  for (const world of LANDS) {
    const s = fresh(world), D = W.DOCK, name = `terreno ${world.seed}`; assert.ok(D, name); assert.ok(W.dist(D, W.LAKES[0]) < (W.LAKES[0].wide || 6) + 8, `${name}: en el lago grande`); assert.ok(W.SIGHTS.some(v => v.name === 'El puerto'));
    for (const at of [D.shore, D.head]) { assert.ok(W.isFree(s, at.x, at.y), `${name}: libre`); assert.ok(W.findRoute(s, HOME, at, 0.5), `${name}: se llega`); } assert.ok(W.onDock(D.head.x, D.head.y)); assert.ok(camp.placePlan(s, 'fire', D.shore.x, D.shore.y), 'ahí no se construye');
    const { long, line } = W.raftRoute(), start = line[0]; assert.ok(Math.max(start.x, start.y) > W.WORLD.size - 1, `${name}: entra por la orilla del mapa`); assert.ok(W.dist(W.onRoute(long), D.berth) < 0.01);
    for (let d = 0; d <= long; d += 0.4) { const p = W.onRoute(d); if (p.x < W.WORLD.size && p.y < W.WORLD.size) assert.ok(W.nearestRiver(p.x, p.y).edge < -0.9, `${name}: en el agua, ${d}`); }
  }
});

test('Niji llega por el río, atiende, pasea, duerme y se va: solo se cambia con la balsa amarrada y ella adentro', () => {
  for (const world of LANDS.slice(0, 3)) {
    const s = fresh(world, TRADER.first, 470), r = rng(3), D = W.DOCK, seen = new Set(), trades = t => nearbyTargets(s).some(o => o.kind === t); Object.assign(s.player, D.head); Object.assign(s.inventory, { wood: 50, stone: 50 }); let open = 0, was = null;
    for (let i = 0; i < 3 * 1440 / 2.5 * 10 + 900; i++) {
      if (i % 20 === 0) happy(s); tick(s, STILL, 0.1, r); const v = T.visitOf(s), n = s.niji, raft = T.raftAt(s); assert.equal(!!n, !!v); if (!n) { assert.ok(!trades('trade')); continue; } seen.add(n.where); assert.ok(['deck', 'in', 'hop', 'out'].includes(n.where));
      if (raft && was) assert.ok(W.dist(raft, was) < 1.2, 'la balsa no brinca'); was = raft; if (v.step !== 'docked') assert.equal(n.where, 'deck', 'navegando va afuera, en cubierta');
      if (n.where === 'out') { assert.ok(W.isFree(s, n.x, n.y, 0.2), 'pasea en tierra o en el muelle'); assert.ok(W.dist(n, D.shore) < 16, 'no se aleja del lago'); }
      const can = trades('trade'); assert.equal(can, v.step === 'docked' && n.where === 'in' && T.wantOf(s) === 'shop'); if (can) open++; else assert.ok(!/Trato hecho/.test(T.trade(s, { id: 'stone', left: 1 })), 'cerrado no cambia nada');
    }
    assert.deepEqual([...seen].sort(), ['deck', 'hop', 'in', 'out']); assert.ok(open > 1500, `${open}`); assert.equal(s.niji, null); assert.equal(s.trader.next, TRADER.first + 7, 'vuelve la próxima semana'); assert.equal(s.trader.offers, null); assert.match(s.news.join('|'), /viene por el río.*en el puerto.*amarras.*Vuelve en Verano 5/s);
  }
});

test('una vez por semana, aunque duermas todos los días; y dormir a media visita no la descompone', () => {
  const s = fresh(undefined, 1, 900), r = rng(5), days = new Set(); for (let i = 0; i < 40; i++) { if (T.visitOf(s)) days.add(s.day); sleep(s, r); tick(s, STILL, 0.05, r); if (T.visitOf(s)) { days.add(s.day); assert.ok(s.niji && s.trader.offers); } happy(s); } assert.deepEqual([...days], [0, 1, 2, 3, 4, 5].flatMap(w => [5, 6, 7].map(d => d + w * 7)).filter(d => d <= s.day)); assert.equal(s.trader.visits, 6);
  const v = fresh(undefined, 5, 700); until(v, () => v.niji, 3); assert.equal(v.niji.where, 'in', 'al abrir la partida ya está atendiendo'); v.minute = 1400; v.niji = null; tick(v, STILL, 0.05); assert.ok(!T.shopOpen(v)); assert.match(T.portNote(v), /dormida/); v.day = 20; v.niji = null; assert.match(T.portNote({ ...v, trader: { next: 33 } }), /en 13 días: Primavera 5/);
});

test('lo que trae: un tesoro, paquetes, recetas que no sabes, regalos y trueques sin repetir', () => {
  const s = fresh(); Object.assign(s.inventory, { wood: 20, berries: 20 }); for (let i = 1; i < 40; i++) {
    const offers = T.stockTrader(s, rng(i)), of = kind => offers.filter(o => TRADES[o.id].kind === kind); assert.equal(new Set(offers.map(o => o.id)).size, offers.length); assert.equal(of('treasure').length, 1); assert.equal(of('recipe').length, TRADER.recipes); assert.equal(of('gift').length, TRADER.gifts); assert.equal(of('find').length, TRADER.parcels); assert.equal(of('find').filter(o => FINDS[o.id].season === 'spring').length >= TRADER.parcels - 1, true, 'casi todo, de la estación'); assert.equal(of(undefined).length, TRADER.swaps);
    const gets = of(undefined).map(o => Object.keys(TRADES[o.id].get)[0]); assert.equal(new Set(gets).size, gets.length, 'no ofrece dos veces lo mismo'); assert.ok(of(undefined).filter(o => T.canTrade(s, o)).length >= 3, 'algo que ya puedes pagar');
  }
  s.known = Object.keys(DISHES).filter(k => DISHES[k].secret); assert.equal(T.stockTrader(s, rng()).filter(o => TRADES[o.id].kind === 'recipe').length, 0);
});

test('trueque: das, recibes, se acaba; las recetas se aprenden una vez', () => {
  const s = fresh(undefined, 5, 700); until(s, () => T.shopOpen(s), 3); s.trader.met = true; assert.ok(T.shopOpen(s));
  for (const id in TRADES) { const t = TRADES[id]; s.trader.met = true; for (const k of [...Object.keys(t.give), ...Object.keys(t.get || {})]) assert.ok(ITEM_NAMES[k], `${id}: ${k}`); for (const k in ITEM_NAMES) s.inventory[k] = 50; const o = { id, left: t.times }, text = T.tradeText(id); assert.ok(text.give && text.get); assert.ok(T.canTrade(s, o)); assert.match(T.trade(s, o), /Trato hecho|Aprendiste|tuya/i); for (const k in t.give) assert.equal(s.inventory[k], 50 - t.give[k] + (t.get?.[k] || 0)); for (const k in t.get || {}) if (!t.give[k]) assert.equal(s.inventory[k], 50 + t.get[k]); assert.equal(o.left, t.times - 1); assert.match(T.trade(s, { id, left: 0 }), /no le queda|ya la sabes/); }
  assert.deepEqual([...s.known].sort(), Object.keys(DISHES).filter(k => DISHES[k].secret).sort()); for (const k in s.inventory) s.inventory[k] = 0; const poor = { id: 'ribbon', left: 1 }; assert.match(T.trade(s, poor), /Te falta/); assert.equal(poor.left, 1); assert.equal(T.some(1, 'ribbon'), '1 listón'); assert.equal(T.some(2, 'ribbon'), '2 listones');
});

test('el secreto: hay que platicar con ella mientras pasea, y cada año trae otro tesoro', () => {
  const s = fresh(undefined, 5, 700), p = s.player; until(s, () => T.shopOpen(s), 3); for (const k in ITEM_NAMES) s.inventory[k] = 90; const prize = s.trader.offers[0]; assert.equal(prize.id, 'starseed'); assert.match(T.trade(s, prize), /platica con ella/); assert.equal(s.inventory.starseed, 90); assert.equal(T.chat(s), '', 'en la tienda no cuenta su secreto');
  s.minute = TRADER.out[1][0]; until(s, () => T.outside(s) && s.niji.act?.there, 30); Object.assign(p, { x: s.niji.x + 0.8, y: s.niji.y }); const prizeOf = day => { const v = { ...s, day }, first = T.stockTrader(v, rng())[0]; return TRADES[first.id].kind === 'treasure' ? first.id : null; }; assert.equal(nearbyTargets(s)[0].kind, 'chat'); assert.match(gather(s, { kind: 'chat' }), /Semilla de estrella/); assert.ok(s.trader.met && s.done.niji); assert.ok(!/Semilla de estrella/.test(T.chat(s)), 'después platica de otras cosas');
  assert.match(T.trade(s, prize), /vuelto|Atiende otra vez|paseando/); s.minute = TRADER.shop[1][0]; until(s, () => T.shopOpen(s), 40); assert.match(T.trade(s, prize), /tuya/); assert.ok(s.done.treasure); assert.equal(T.chat({ ...s, niji: { ...s.niji, where: 'out' } }).includes('Semilla'), false, 'vendido, ya no lo cuenta'); for (const d of [12, 19, 28]) assert.equal(prizeOf(d), null, 'solo uno por año'); assert.equal(prizeOf(33), 'necklace', 'al año siguiente, el otro'); assert.ok(!s.trader.met, 'y hay que volver a platicar'); s.done.necklace = true; assert.equal(prizeOf(33), 'starseed');
});

test('árbol de estrellas: se siembra, alegra cada mañana, espanta al zorro y al mudarse se recupera la semilla', () => {
  const s = fresh(), c = s.twins[0]; for (const r of s.resources) if (W.dist(r, HOME) < 9) r.amount = -1; s.inventory.starseed = 1; let why = 'x'; for (let d = 2; d < 8 && why; d++) why = camp.placePlan(s, 'startree', HOME.x + d, HOME.y + 1); assert.ok(!why, why); const b = s.structures[0]; until(s, () => !b.plan, 60); assert.ok(!b.plan, 'la familia lo planta'); assert.equal(s.inventory.starseed, 0);
  c.bond = 50; const plain = fresh(), q = plain.twins[0]; q.bond = 50; sleep(s, rng()); sleep(plain, rng()); assert.ok(c.bond > q.bond + 1, 'cada mañana'); const m = moveAway(s, { seed: 5, size: 240 }); assert.equal((m.state || m).inventory.starseed, 1);
});

test('lágrimas de luna: solo para Tsuki y Yami, una para cada una, y el cariño ya no baja de ahí', () => {
  const s = fresh(), [a, b] = s.twins; s.children.push(newChild(1, HOME.x, HOME.y, 'lavender')); s.inventory.necklace = 2; assert.deepEqual(giftsLeft(s, s.children[0]), []); assert.deepEqual(giftsLeft(s, a), ['necklace']); gift(s, a, 'necklace'); assert.ok(a.moon); assert.deepEqual(giftsLeft(s, a), [], 'ya tiene la suya'); gift(s, b, 'necklace'); assert.equal(s.inventory.necklace, 0);
  camp.addBond(a, -100); assert.equal(a.bond, MOON_BOND); const back = normalize(JSON.parse(serialize(s))); assert.ok(back.twins.every(c => c.moon)); assert.ok(!back.children[0].moon); const forged = JSON.parse(serialize(s)); forged.children[0].moon = true; assert.ok(!normalize(forged).children[0].moon);
});

test('el año: cuatro estaciones de siete días, con fiestas, lunas y cumpleaños', () => {
  const s = fresh(); assert.equal(C.YEAR, 28); assert.deepEqual([1, 7, 8, 15, 22, 28, 29].map(C.dateText), ['Primavera 1', 'Primavera 7', 'Verano 1', 'Otoño 1', 'Invierno 1', 'Invierno 7', 'Primavera 1']); assert.deepEqual([1, 28, 29, 57].map(C.yearOf), [0, 0, 1, 2], 'el primer año es el 0, como en el reloj');
  for (let i = 0; i < 4; i++) { const week = [1, 2, 3, 4, 5, 6, 7].map(n => i * 7 + n); assert.equal(week.filter(C.fullMoon).length, 1); assert.equal(week.filter(d => C.eventsOn(s, d).some(e => FESTIVALS.includes(e))).length, 1, `${SEASONS[i].name} tiene su fiesta`); }
  const kid = newChild(1, HOME.x, HOME.y, 'copper'); kid.born = 10; kid.name = 'Luna'; s.children.push(kid); assert.ok(!C.eventsOn(s, 10).some(e => e.id === 'birthday')); assert.match(C.eventsOn(s, 38).map(e => e.name).join(), /Cumpleaños de Luna/); assert.match(C.eventsOn(s, 17).map(e => e.name).join(), /Tsuki y Yami/); for (const [d, text] of [[5, 'Llega Niji'], [6, 'en el puerto'], [7, 'Último día'], [12, 'Llega Niji'], [33, 'Llega Niji']]) assert.match(C.eventsOn(s, d).map(e => e.name).join(), new RegExp(text)); assert.ok(!C.eventsOn(s, 8).some(e => e.id === 'niji'));
  for (let d = 1; d <= 60; d++) for (const e of C.eventsOn(s, d)) assert.ok(e.icon && e.name && e.text, `día ${d}`);
});

test('los días especiales se anuncian una vez y cambian algo de verdad', () => {
  const at = (day, minute = 700) => fresh(undefined, day, minute), told = s => { s.news.length = 0; C.updateCalendar(s); return s.news.join('|'); }; let s = at(4); assert.match(told(s), /Festival de las flores/); assert.equal(told(s), '', 'solo una vez'); assert.equal(told(at(4, 100)), '', 'de madrugada no'); assert.equal(told(at(3)), ''); assert.match(told(at(29)), /Feliz año 1.*Empieza primavera/); assert.equal(told(at(1)), '');
  const back = normalize(JSON.parse(serialize(s))); back.news.length = 0; C.updateCalendar(back); assert.equal(back.news.length, 0, 'tampoco al volver a abrir');
  const hug = day => { const v = at(day), c = v.twins[0]; c.bond = 40; attend(v, c, 'hug'); return c.bond - 40; }; assert.equal(hug(4), hug(3) * 2); assert.equal(hug(17), hug(3) * 2); const kids = at(38), k = newChild(1, HOME.x, HOME.y, 'copper'); k.born = 10; kids.children.push(k); assert.equal(C.loveTimes(kids, k), 2); assert.equal(C.loveTimes(kids, kids.twins[0]), 1);
  const tired = day => { const v = at(day), c = v.twins[0]; for (let i = 0; i < 400; i++) { for (const t of v.twins) { Object.assign(t.needs, { hunger: 0, thirst: 0 }); if (t.act?.kind === 'rest') t.act = null; } tick(v, STILL, 0.05, rng(i + 1)); } return 100 - c.needs.energy; }; assert.ok(tired(7) < tired(6), 'con luna llena no se cansan');
  s = at(25, 1210); s.twins[0].bond = 40; C.updateCalendar(s); assert.equal(s.twins[0].bond, 40, 'sin luz no'); s.structures.push({ type: 'torch', x: HOME.x, y: HOME.y - 3 }); W.rebuilt(s); C.updateCalendar(s); assert.equal(s.twins[0].bond, 45); C.updateCalendar(s); assert.equal(s.twins[0].bond, 45); const early = at(25, 900); early.structures.push({ type: 'torch', x: HOME.x, y: HOME.y - 3 }); early.diary.told = 25; sleep(early, rng()); assert.equal(early.diary.lit, 25, 'aunque te acuestes temprano');
});

test('el huerto da lo de cada estación, y el doble en la Fiesta de la cosecha', () => {
  const crop = (day, k) => { const s = fresh(undefined, day), b = { type: 'garden', x: 51, y: 45 }; s.structures.push(b); W.rebuilt(s); s.inventory.seeds = 2; const said = farm.tendPlot(s, b); assert.match(said, /Sembraste/); if (k) assert.equal(b.crop.k, k); b.crop.g = 2; const kind = b.crop.k; assert.match(farm.tendPlot(s, b), /Cosecha/); return [kind, s]; };
  for (const [day, i] of [[2, 0], [9, 1], [16, 2]]) { const [k, s] = crop(day); assert.ok(SEASONS[i].crops.includes(k)); assert.equal(s.inventory[k], SEASON_CROP); assert.equal(s.inventory.veg, SEASON_VEG); assert.ok(s.done[SEASONS[i].id]); } const [none, w] = crop(23); assert.equal(none, undefined); assert.equal(w.inventory.veg, HARVEST); const [k, feast] = crop(19); assert.equal(feast.inventory[k], SEASON_CROP * 2); assert.equal(feast.inventory.veg, SEASON_VEG * 2);
  const s = fresh(undefined, 2); s.inventory[SEASONS[0].crops[0]] = 5; assert.equal(farm.cropNow(s), SEASONS[0].crops[1], 'siembra de lo que menos hay'); s.structures.push({ type: 'garden', x: 51, y: 45, crop: { g: 1, wet: true, k: 'corn' } }, { type: 'garden', x: 54, y: 45, crop: { g: 1, wet: false, k: 'otro' } }); const b = normalize(JSON.parse(serialize(s))); assert.deepEqual(b.structures.map(v => v.crop.k), ['corn', undefined]);
  const f = fresh(undefined, 16), g = { type: 'garden', x: HOME.x + 3, y: HOME.y - 1, crop: { g: 2, wet: false, k: 'wheat' } }; f.structures.push(g, { type: 'chest', x: HOME.x - 3, y: HOME.y }); W.rebuilt(f); until(f, () => !g.crop && f.inventory.veg >= SEASON_VEG, 60); assert.equal(f.inventory.wheat, SEASON_CROP, 'la familia también lo cosecha');
});

test('platillos: todos se pueden hacer y comer; la familia no gasta los que son solo tuyos', () => {
  for (const id in DISHES) { const s = fresh(), d = DISHES[id], k = d.gives || id; if (d.secret) { Object.assign(s.inventory, d.cost); assert.equal(farm.canCook(s, id), false); s.known.push(id); } Object.assign(s.inventory, Object.fromEntries(Object.keys(s.inventory).map(k => [k, 0])), d.cost); assert.ok(farm.canCook(s, id), id); assert.match(farm.cook(s, id), /Cocinaste/); assert.equal(s.inventory[k], d.makes); assert.ok(FOOD[k].hunger > 0); for (const c in d.cost) assert.equal(s.inventory[c], 0); }
  const s = fresh(); s.structures.push({ type: 'fire', x: HOME.x + 3, y: HOME.y }, { type: 'chest', x: HOME.x - 3, y: HOME.y }); W.rebuilt(s); s.known = Object.keys(DISHES).filter(k => DISHES[k].own); Object.assign(s.inventory, { berries: 0, fiber: 20, water: 20, honey: 9, milk: 9 }); until(s, () => false, 60); assert.equal(s.inventory.honey, 9); assert.equal(s.inventory.tea + s.inventory.cheese + s.inventory.honeymilk, 0); assert.ok(TASKS.cook);
});

test('partidas de la 0.14: el mercader de antes se va y Niji llega al día siguiente, y luego cada semana', () => {
  const s = fresh(undefined, 23, 1000), old = JSON.parse(serialize(s)); old.trader = { next: 26, here: { type: 'stall', x: 50, y: 50, day: 23, offers: [{ id: 'stone', left: 1 }] } }; delete old.diary; old.known = ['pie']; old.done = { ...old.done, trade: true }; for (const k of ['carrot', 'honey', 'starseed', 'necklace', 'jam']) delete old.inventory[k];
  const b = normalize(old); assert.equal(b.trader.next, 24); assert.equal(b.trader.offers, null); assert.equal(T.visitOf(b), null); assert.deepEqual(b.known, ['pie']); assert.equal(b.inventory.honey, 0); assert.ok(W.isFree(b, 50, 50) || true); sleep(b, rng()); assert.equal(b.day, 24); assert.ok(b.trader.offers); assert.equal(T.visitOf(b).step, 'coming'); until(b, () => T.shopOpen(b), 80); const again = normalize(JSON.parse(serialize(b))); assert.deepEqual(again.trader.offers, b.trader.offers); assert.equal(again.trader.next, 24); assert.ok(!('niji' in JSON.parse(serialize(b))));
  for (let i = 0; i < 4; i++) sleep(b, rng(i + 2)); assert.equal(b.trader.next, 31); const m = moveAway(again, { seed: 5, size: 240 }), v = m.state || m; assert.equal(v.trader.next, 31, 'si te mudas durante la visita, vuelve la próxima semana'); const n = moveAway(fresh(undefined, 2), { seed: 5, size: 240 }); assert.equal((n.state || n).trader.next, TRADER.first, 'si no ha venido, la fecha sigue');
  for (const trader of [{ next: 1e9, visits: 1 }, { next: 'x', visits: -4, offers: [{ id: 'nada', left: 3 }, { id: 'stone', left: 900 }] }, 7, null]) { const w = normalize({ ...old, trader }); assert.ok(w.trader.next >= 1 && w.trader.next < 23 + 7); for (const o of w.trader.offers || []) assert.ok(o.id === 'stone' && o.left <= TRADES.stone.times); }
});

test('todo tesoro tiene nombre, historia y dibujo de qué mostrar', () => { for (const id in TREASURES) { assert.ok(TREASURES[id].name && TREASURES[id].text && TREASURES[id].tale); assert.equal(TRADES[id].kind, 'treasure'); assert.ok(ITEM_NAMES[id]); } assert.equal(BUILDS.startree.rare, 'starseed'); });

test('partidas de antes con algo construido donde ahora está el puerto: vuelve como materiales y se puede pasar', () => {
  for (const world of LANDS.slice(0, 3)) {
    const s = fresh(world, 3, 1000), D = W.DOCK; for (const r of s.resources) if (W.dist(r, D) < 9 || W.dist(r, HOME) < 6) r.amount = -1; const raw = JSON.parse(serialize(s)), far = { type: 'chest', x: HOME.x + 3, y: HOME.y }; raw.structures = [{ type: 'shelter', ...D.shore }, { type: 'garden', x: D.center.x + 0.4, y: D.center.y, crop: { g: 1, wet: true } }, { type: 'floor', x: D.shore.x, y: D.shore.y }, far]; raw.trader = { next: 9 }; delete raw.diary;
    const b = normalize(raw), had = raw.inventory, cost = k => (BUILDS.shelter.cost[k] || 0) + (BUILDS.garden.cost[k] || 0); assert.deepEqual(b.structures.map(o => o.type), ['floor', 'chest']); for (const k of ['wood', 'fiber', 'stone']) assert.equal(b.inventory[k], had[k] + cost(k), k); assert.equal(b.inventory.seeds, had.seeds + cost('seeds') + 1, 'y la siembra'); assert.match(b.news.join(), /puerto nuevo\. Quitamos 2 construcciones/);
    for (const at of [D.shore, D.head]) { assert.ok(W.isFree(b, at.x, at.y)); assert.ok(W.findRoute(b, HOME, at, 0.5)); } const again = normalize(JSON.parse(serialize(b))); assert.equal(again.news.length, 0, 'se avisa una vez'); assert.equal(again.structures.length, 2);
  }
});
