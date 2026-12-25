// Prueba larga: 3 horas de juego sin tocar nada. Cada semilla corre en su propio hilo para que no tarde.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Worker, isMainThread, workerData } from 'node:worker_threads';
import { newState } from '../src/state.js';
import { tick } from '../src/sim.js';
import { stockAnimals } from '../src/farm.js';

function rng(seed) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }
function threeHours(seed) {
  const s = newState(), r = rng(seed), kinds = { tsuki: new Set(), yami: new Set() }; stockAnimals(s, r);
  let worst = 0, tired = 100;
  for (let i = 0; i < 3 * 3600 * 10; i++) {
    tick(s, { x: 0, y: 0 }, 0.1, r);
    for (const c of s.twins) { if (c.act) kinds[c.id].add(c.act.kind); worst = Math.max(worst, c.needs.hunger, c.needs.thirst); tired = Math.min(tired, c.needs.energy); }
  }
  assert.ok(worst < 90, `semilla ${seed}: peor necesidad ${worst}`); assert.ok(tired > 5, `semilla ${seed}: energía mínima ${tired}`);
  for (const k of ['drink', 'meal', 'rest', 'sleep', 'pick', 'otoosan', 'sister', 'explore', 'observe']) assert.ok(kinds.tsuki.has(k) && kinds.yami.has(k), `semilla ${seed}: ${k}`);
}
if (!isMainThread) threeHours(workerData);
else test('las gemelas se cuidan solas durante 3 horas de juego', { concurrency: true }, t => Promise.all([1, 2, 3].map(seed => t.test(`semilla ${seed}`, () => new Promise((ok, fail) => {
  new Worker(new URL(import.meta.url), { workerData: seed }).on('error', fail).on('exit', code => (code ? fail(new Error('falló')) : ok()));
})))));
