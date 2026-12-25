// Reglas del sonido: qué suena en cada lugar y hora, y que ningún aviso se quede sin su sonido.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { newState, normalize, serialize } from '../src/state.js';
import { tick, familyEvent } from '../src/sim.js';
import { ambience, groundSound, underRoof, VOLUMES } from '../src/sound.js';
import { SOUNDS, LOOPS } from '../src/sonidos.js';
import { BEASTS } from '../src/config.js';

test('cada aviso del juego tiene su sonido y ninguno sobra', () => {
  const code = readdirSync(new URL('../src/', import.meta.url)).filter(f => !/atlas|cast|kit|sonidos/.test(f)).map(f => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8')).join('\n');
  const used = new Set([...code.matchAll(/(?:cue\(s, |sound\.play\(|h\.sound\?\.\(|say\([^\n]*?, )(?:child \? )?'(\w+)'(?: : '(\w+)')?/g)].flatMap(m => [m[1], m[2]]).filter(Boolean)); for (const m of code.matchAll(/'(mine|chop|pick|stepWood|stepGrass|place|remove)'/g)) used.add(m[1]);
  for (const kind of ['chicken', 'sheep', 'cow', 'pig']) { assert.ok(BEASTS[kind].farm); used.add(kind); }
  assert.deepEqual([...used].filter(n => !SOUNDS[n]), [], 'avisos sin sonido'); assert.deepEqual(Object.keys(SOUNDS).filter(n => !used.has(n)), [], 'sonidos que nadie usa');
  for (const takes of Object.values(SOUNDS)) for (const t of takes) assert.equal(Buffer.from(t, 'base64').subarray(0, 4).toString(), 'OggS');
  for (const l of Object.values(LOOPS)) assert.ok(l.from > 0 && l.to > l.from + 3 && Buffer.from(l.data, 'base64').subarray(0, 4).toString() === 'OggS');
});

test('el ambiente sigue la hora, el agua, el fuego y la escena', () => {
  const s = newState(), at = (x, y, minute) => { Object.assign(s.player, { x, y }); s.minute = minute; return ambience(s); };
  assert.deepEqual(Object.keys(ambience(s)).sort(), Object.keys(LOOPS).sort());
  const day = at(48, 48, 720), night = at(48, 48, 1380), dusk = at(48, 48, 1160); assert.ok(day.day > 0.9 && day.night === 0 && night.night > 0.7 && night.day === 0 && dusk.day > 0 && dusk.night > 0); assert.equal(day.river, 0); assert.equal(day.fire, 0); assert.equal(day.purr, 0);
  assert.ok(at(35.4, 48, 720).river > 0.3); assert.ok(at(22, 20.8, 720).river > at(35.4, 48, 720).river, 'la cascada suena más que la orilla'); assert.ok(at(39, 48, 720).river < 0.3 && at(39, 48, 720).river > 0);
  s.structures.push({ type: 'fire', x: 49, y: 48 }); s.structures = [...s.structures]; assert.ok(at(48, 48, 720).fire > at(45, 48, 720).fire && at(45, 48, 720).fire > 0); assert.equal(at(60, 48, 720).fire, 0);
  s.scene = { step: 'come' }; assert.equal(ambience(s).purr, 0); s.scene.step = 'cozy'; assert.ok(ambience(s).purr > 0.5); for (const v of Object.values(at(48, 48, 300))) assert.ok(v >= 0 && Number.isFinite(v));
});

test('los pasos suenan distinto en tablas y pasto, y se sabe cuándo hay techo', () => {
  const s = newState(); assert.equal(groundSound(s, 48, 48), 'stepGrass'); s.structures = [{ type: 'floor', x: 48.5, y: 48.5 }, { type: 'floor', x: 50.5, y: 48.5, plan: { need: {}, work: 1 } }, { type: 'way_planks', x: 52.5, y: 48.5 }, { type: 'way_stone', x: 53.5, y: 48.5 }, { type: 'roof', x: 49, y: 49 }];
  assert.deepEqual([48.2, 50.2, 52.9, 53.1].map(x => groundSound(s, x, 48.9)), ['stepWood', 'stepGrass', 'stepWood', 'stepGrass']); assert.deepEqual([[48.1, 48.1], [49.9, 49.9], [50.1, 49]].map(([x, y]) => underRoof(s, x, y)), [true, true, false]);
});

test('los volúmenes se guardan y los avisos no se acumulan aunque nadie los escuche', () => {
  const s = newState(); assert.deepEqual([VOLUMES[s.settings.sfx][0], VOLUMES[s.settings.amb][0]], ['alto', 'medio']); s.settings.sfx = 0; s.settings.amb = 1; const b = normalize(JSON.parse(serialize(s))); assert.deepEqual([b.settings.sfx, b.settings.amb], [0, 1]);
  const raw = JSON.parse(serialize(s)); raw.settings.sfx = 9; raw.settings.amb = '2'; const c = normalize(raw); assert.deepEqual([c.settings.sfx, c.settings.amb], [3, 2]); for (let i = 0; i < 7; i++) familyEvent(s);
  for (let i = 0; i < 6000; i++) tick(s, { x: Math.sin(i / 90), y: Math.cos(i / 70) }, 0.05, Math.random); assert.ok(s.cues.length <= 24);
});
