// Tamaños, troncos entre dos, la banca, el clima y el reloj.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newState, normalize, serialize } from '../src/state.js';
import { tick, sleep, gather, familyEvent, nearbyTargets, activity } from '../src/sim.js';
import { SIZES, HOME, PLAYER_SPEED, LOG_PACE, WEATHER } from '../src/config.js';
import { sizeOf, dist, isFree } from '../src/world.js';
import { skyOf, weatherNow, raining, forecast } from '../src/weather.js';
import { dialAngle, seasonOf, festivalOn, yearOf, dayOf } from '../src/calendar.js';
import { seatOf, sitDown, companion, hasSeat } from '../src/bench.js';
import * as camp from '../src/camp.js';

const STILL = { x: 0, y: 0 };
function rng(seed = 7) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }
const happy = s => { for (const c of [s.player, ...s.twins, ...s.children]) Object.assign(c.needs, { hunger: 0, thirst: 0, energy: 100, social: 0, fun: 0 }); };
function clear() { const s = newState(); s.resources = s.resources.filter(r => dist(r, HOME) > 14); s.animals = []; s.order = null; s.minute = 600; s.trader.next = 99; happy(s); return s; }
const kids = (s, n) => { const r = rng(2); while (s.children.length < n) familyEvent(s, r); s.children.length = n; for (const c of s.children) { c.bond = 90; c.act = null; } happy(s); };

test('árboles y piedras dan de 1 a 5 según su tamaño, y dan justo eso', () => {
  const s = newState(), seen = {}; for (const r of s.resources) if (['tree', 'stone', 'boulder'].includes(r.type)) { const n = sizeOf(r); assert.ok(n >= 1 && n <= 5, r.type + n); (seen[r.type] ||= new Set()).add(n); }
  assert.deepEqual([...seen.tree].sort(), [1, 2, 3, 4, 5]); assert.deepEqual([...seen.stone].sort(), [1, 2, 3]); assert.deepEqual([...seen.boulder].sort(), [4, 5]);
  for (const [type, want, look] of [['tree', 5, 'oak1'], ['tree', 2, 'oak1'], ['tree', 1, 'sapling'], ['stone', 1, 'rock0'], ['stone', 3, 'rock0'], ['boulder', 5, 'boulder0']]) {
    const e = clear(), r = { id: 'x', type, look, x: HOME.x + 1, y: HOME.y, amount: 3, max: 3 }; while (sizeOf(r) !== want) { r.x += 1 / 16; if (r.x > HOME.x + 1.6) { r.x = HOME.x + 0.7; r.y += 1 / 16; } }
    e.twins = []; e.resources.push(r); Object.assign(e.player, { x: r.x - 1, y: r.y }); const before = e.inventory.stone; let hits = 0; while (r.amount > 0 && hits++ < 9) gather(e, { kind: type, r });
    if (type === 'tree') assert.equal(e.items.length, want, `${look} de ${want}`); else assert.equal(e.inventory.stone - before, want, `${type} de ${want}`); assert.ok(hits <= 5, 'sin cansar el dedo');
  }
});

test('el tamaño de cada cosa no cambia al guardar', () => {
  const s = newState(), o = normalize(JSON.parse(serialize(s))); assert.deepEqual(o.resources.slice(0, 400).map(sizeOf), s.resources.slice(0, 400).map(sizeOf));
});

test('una hija sola no levanta un tronco; entre dos sí, y la otra la acompaña', () => {
  const s = clear(), r = rng(5); s.twins = []; kids(s, 1); const [a] = s.children; Object.assign(a, { x: HOME.x + 1, y: HOME.y + 1 }); s.items.push({ type: 'log', x: HOME.x + 3, y: HOME.y + 1 });
  assert.equal(camp.canLift(s, a), false); for (let i = 0; i < 60 * 20; i++) { if (i % 20 === 0) happy(s); s.minute = 600; tick(s, STILL, 0.05, r); assert.notEqual(a.carry?.type, 'log'); }
  kids(s, 2); const b = s.children[1]; Object.assign(b, { x: HOME.x + 2, y: HOME.y + 2 }); let pairs = 0, alone = 0;
  for (let i = 0; i < 150 * 20 && (s.items.length || s.children.some(c => c.carry)); i++) { if (i % 20 === 0) happy(s); s.minute = 600; const was = s.children.map(c => c.carry?.type); tick(s, STILL, 0.05, r); for (const [n, c] of s.children.entries()) if (c.carry?.type === 'log') { const m = camp.mateOf(s, c); if (was[n] !== 'log') assert.ok(m && dist(m, c) < 2, 'al levantarlo ya están las dos'); if (m) pairs++; else alone++; } }
  assert.equal(s.items.length, 0, 'terminan de llevarlo'); assert.ok(pairs > 10 && alone < pairs * 0.2, `${pairs} juntas, ${alone} sola`);
});

test('Tsuki y Yami llevan hasta tres troncos y son más rápidas que Otoosan cargado', () => {
  const s = clear(), r = rng(3), [t] = s.twins; s.twins = [t]; t.bond = 90; Object.assign(t, { x: HOME.x + 5, y: HOME.y }); for (let i = 0; i < 3; i++) s.items.push({ type: 'log', x: HOME.x + 6 + i * 0.4, y: HOME.y }); assert.equal(camp.placePlan(s, 'chest', HOME.x - 1.5, HOME.y - 0.5), null);
  let most = 0, fastest = 0; for (let i = 0; i < 60 * 20 && (s.items.length || t.carry); i++) { happy(s); s.minute = 600; const a = { x: t.x, y: t.y }; tick(s, STILL, 0.05, r); if (t.carry?.type === 'log') { most = Math.max(most, t.carry.n); fastest = Math.max(fastest, dist(a, t) / 0.05); } }
  assert.equal(most, 3); const pace = n => { const e = clear(); e.player.carry = n ? { type: 'log', n } : null; const x = e.player.x, y = e.player.y; for (let i = 0; i < 10; i++) tick(e, { x: 0, y: 1 }, 0.05, r); return Math.hypot(e.player.x - x, e.player.y - y) / 0.5; };
  const paces = [0, 1, 2, 3].map(pace); assert.ok(paces[0] > paces[1] && paces[1] > paces[2] && paces[2] > paces[3], paces.join()); assert.ok(fastest > paces[1] && fastest > PLAYER_SPEED * LOG_PACE[1], `${fastest} contra ${paces[3]}`);
});

test('la banca: te sientas, descansas, alguien se acomoda a tu lado y te levantas al caminar', () => {
  for (const flip of [false, true]) {
    const s = clear(), r = rng(4), p = s.player, b = { type: 'bench', x: HOME.x + 1, y: HOME.y + 0.5, flip }; s.structures.push(b); Object.assign(p, { x: b.x + 0.9, y: b.y + 0.9 }); s.twins = s.twins.slice(0, 1); const [t] = s.twins; Object.assign(t, { x: b.x + 2, y: b.y + 2, act: null, bond: 80 }); p.needs.energy = 40;
    const sit = nearbyTargets(s).find(t => t?.kind === 'sit'); assert.ok(sit, 'aparece Sentarse'); assert.match(gather(s, sit), /sentaste/); assert.ok(p.seat); assert.deepEqual([nearbyTargets(s)[0].kind], ['stand']);
    let came = 0; const bond = t.bond; for (let i = 0; i < 25 * 20; i++) { s.minute = 600; t.needs.thirst = t.needs.hunger = 0; tick(s, STILL, 0.05, r); if (companion(s)) came++; } assert.ok(came > 100, 'llega a sentarse'); assert.ok(p.needs.energy > 41 && t.bond > bond); assert.match(activity(t), /banca/); assert.equal(hasSeat(s, b), false);
    assert.ok(dist(seatOf(b, 0), seatOf(b, 1)) > 1); for (let i = 0; i < 10; i++) tick(s, { x: 0, y: 1 }, 0.05, r); assert.equal(p.seat, null); assert.ok(isFree(s, p.x, p.y, 0.2)); assert.ok(!JSON.parse(serialize(s)).player.seat, 'no se guarda sentado');
  }
});

test('se estiran como gatas al despertar, al salir del lago y a ratos; las hijas no', () => {
  const s = clear(), r = rng(6), [t] = s.twins; kids(s, 2); t.act = { kind: 'rest', x: t.x, y: t.y, reach: 9, time: 9, nap: true, there: true }; let long = 0, seen = new Set();
  const run = n => { long = 0; for (let i = 0; i < n * 20; i++) { happy(s); s.minute = 600; tick(s, STILL, 0.05, r); if (t.act?.kind === 'stretch') { long += 0.05; assert.match(activity(t), /estira/); assert.ok(!t.suit && !t.moving); } for (const c of s.children) seen.add(c.act?.kind); } return long; };
  assert.ok(run(14) > 3 && long < 8, `después de la siesta: ${long}`); assert.ok(!seen.has('stretch')); sleep(s, r); s.order = null; assert.ok(run(5) > 3, 'al amanecer'); let times = 0; for (let i = 0; i < 6; i++) if (run(60) > 3) times++; assert.ok(times >= 1, 'también a ratos');
  t.act = { kind: 'stretch', x: t.x, y: t.y, reach: 9, time: 3, there: true }; t.suit = 9; t.swim = null; tick(s, STILL, 0.05, r); assert.equal(t.suit, 0, 'se estira con su ropa de siempre');
});

test('Niji también se estira: bosteza después de sentarse un rato junto al lago', () => {
  const s = clear(), r = rng(9); s.day = s.trader.next = 5; s.minute = 800; s.twins = []; const seen = new Set(); let after = '', was = ''; for (let i = 0; i < 200 * 20 && !after; i++) { s.day = 6; s.minute = 800; tick(s, STILL, 0.05, r); const k = s.niji?.act?.kind; if (k === 'stretch') after = was; if (k) seen.add(was = k); } assert.equal(after, 'sit', [...seen].join());
});

test('si quitan la banca o se llena, no pasa nada raro', () => {
  const s = clear(), b = { type: 'bench', x: HOME.x + 1, y: HOME.y + 0.5 }; s.structures.push(b); Object.assign(s.player, { x: b.x + 1, y: b.y }); sitDown(s, b); s.structures = []; for (let i = 0; i < 200; i++) tick(s, STILL, 0.05, rng(1)); assert.equal(s.player.seat, null); for (const c of s.twins) assert.notEqual(c.act?.kind, 'bench');
});

test('el clima sale solo del terreno y del día, y las fiestas son despejadas', () => {
  newState(); const all = {}; for (let d = 1; d <= 28 * 40; d++) { const w = skyOf(d), id = seasonOf(d).id; assert.deepEqual(w, skyOf(d)); (all[id] ||= []).push(w.kind); if (festivalOn(d) || d === 1) assert.equal(w.kind, 'sun'); if (w.kind !== 'sun') { assert.equal(w.kind, WEATHER[id].kind); assert.ok(w.from >= 360 && w.to <= 1380 && w.to - w.from >= 240); assert.match(forecast(d), /de \d+:\d\d a \d+:\d\d/); } }
  for (const id in all) { const share = all[id].filter(k => k !== 'sun').length / all[id].length; assert.ok(share > 0.1 && share < 0.6, id + share); } assert.ok(!all.winter.includes('rain') && !all.summer.includes('snow'));
});

test('la lluvia riega el huerto, también si se duerme ese día', () => {
  const s = clear(), day = [...Array(28)].map((_, i) => i + 2).find(d => skyOf(d).kind === 'rain'), w = skyOf(day), b = { type: 'garden', x: HOME.x + 3, y: HOME.y, crop: { g: 0, wet: false, kind: 'veg' } }; s.structures.push(b); s.twins = [];
  s.day = day; s.minute = w.from - 5; assert.equal(raining(s), false); assert.equal(weatherNow(s).k, 0); tick(s, STILL, 0.05, rng(1)); assert.equal(b.crop.wet, false); s.minute = w.from + 60; assert.equal(raining(s), true); for (let i = 0; i < 30; i++) tick(s, STILL, 0.05, rng(1)); assert.equal(b.crop.wet, true);
});

test('el reloj: la manecilla avanza todo el día, y la semana y el año cuadran', () => {
  let last = -1; for (let m = 300; m < 1740; m += 5) { const a = dialAngle(m % 1440); assert.ok(a >= last && a >= 0 && a <= 180, `${m}: ${a}`); last = a; } assert.equal(dialAngle(300), 0); assert.ok(last > 175);
  assert.deepEqual([1, 28, 29, 57].map(yearOf), [0, 0, 1, 2]); assert.deepEqual([1, 7, 8, 28].map(dayOf), [1, 7, 1, 7]); assert.ok(Object.keys(SIZES).length >= 5);
});
