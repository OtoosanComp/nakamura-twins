// Reglas del sonido: qué suena en cada lugar y hora, y que ningún aviso se quede sin su sonido.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { newState, normalize, serialize } from '../src/state.js';
import { tick, familyEvent } from '../src/sim.js';
import { skyOf } from '../src/weather.js';
import { ambience, groundSound, underRoof, songAt, MEOW, VOLUMES, SYNTH } from '../src/sound.js';
import { SOUNDS, LOOPS } from '../src/sonidos.js';
import { VOICES } from '../src/voces.js';
import { SONGS } from '../src/musica.js';
import { SAY, PHRASES, wordsOf, speak, idleLine } from '../src/talk.js';
import { BEASTS } from '../src/config.js';

test('cada aviso del juego tiene su sonido y ninguno sobra', () => {
  const code = readdirSync(new URL('../src/', import.meta.url)).filter(f => !/atlas|cast|kit|sonidos|voces|musica/.test(f)).map(f => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8')).join('\n');
  const used = new Set([...code.matchAll(/(?:cue\(s, |sound\.play\(|h\.sound\?\.\(|say\([^\n]*?, )(?:child \? )?'(\w+)'(?: : '(\w+)')?/g)].flatMap(m => [m[1], m[2]]).filter(Boolean)); for (const m of code.matchAll(/'(mine|chop|pick|step[A-Z][a-z]+|place|remove)'/g)) used.add(m[1]);
  used.delete('voice'); for (const n of Object.values(MEOW)) used.add(n); // las voces van aparte; con ellas apagadas vuelven los maullidos de antes
  for (const kind of ['chicken', 'sheep', 'cow', 'pig']) { assert.ok(BEASTS[kind].farm); used.add(kind); }
  assert.deepEqual(SYNTH.filter(n => !used.has(n)), []); assert.deepEqual([...used].filter(n => !SOUNDS[n] && !SYNTH.includes(n)), [], 'avisos sin sonido'); assert.deepEqual(Object.keys(SOUNDS).filter(n => !used.has(n)), [], 'sonidos que nadie usa');
  for (const takes of Object.values(SOUNDS)) for (const t of takes) assert.equal(Buffer.from(t, 'base64').subarray(0, 4).toString(), 'OggS');
  for (const l of Object.values(LOOPS)) assert.ok(l.from > 0 && l.to > l.from + 3 && Buffer.from(l.data, 'base64').subarray(0, 4).toString() === 'OggS');
});

test('el ambiente sigue la hora, el agua, el fuego y la escena', () => {
  const s = newState(), at = (x, y, minute) => { Object.assign(s.player, { x, y }); s.minute = minute; return ambience(s); };
  assert.deepEqual(Object.keys(ambience(s)).sort(), [...Object.keys(LOOPS), 'rain'].sort()); { const e = newState(), d = [...Array(60)].map((_, i) => i + 2).find(d => skyOf(d).kind === 'rain'), w = skyOf(d); e.day = d; e.minute = w.from + 60; const wet = ambience(e); e.minute = w.from - 5; const dry = ambience(e); assert.ok(wet.rain > 0.5 && dry.rain === 0 && wet.day < dry.day, 'con lluvia callan los pájaros'); }
  const day = at(48, 48, 720), night = at(48, 48, 1380), dusk = at(48, 48, 1160); assert.ok(day.day > 0.9 && day.night === 0 && night.night > 0.7 && night.day === 0 && dusk.day > 0 && dusk.night > 0); assert.equal(day.river, 0); assert.equal(day.fire, 0); assert.equal(day.purr, 0);
  assert.ok(at(35.4, 48, 720).river > 0.3); assert.ok(at(22, 20.8, 720).river > at(35.4, 48, 720).river, 'la cascada suena más que la orilla'); assert.ok(at(39, 48, 720).river < 0.3 && at(39, 48, 720).river > 0);
  s.structures.push({ type: 'fire', x: 49, y: 48 }); s.structures = [...s.structures]; assert.ok(at(48, 48, 720).fire > at(45, 48, 720).fire && at(45, 48, 720).fire > 0); assert.equal(at(60, 48, 720).fire, 0);
  s.scene = { step: 'come' }; assert.equal(ambience(s).purr, 0); s.scene.step = 'cozy'; assert.ok(ambience(s).purr > 0.5); for (const v of Object.values(at(48, 48, 300))) assert.ok(v >= 0 && Number.isFinite(v));
});

test('los pasos suenan distinto en tablas y pasto, y se sabe cuándo hay techo', () => {
  const s = newState(); assert.equal(groundSound(s, 48, 48), 'stepGrass'); s.structures = [{ type: 'floor', x: 48.5, y: 48.5 }, { type: 'floor', x: 50.5, y: 48.5, plan: { need: {}, work: 1 } }, { type: 'way_planks', x: 52.5, y: 48.5 }, { type: 'way_stone', x: 53.5, y: 48.5 }, { type: 'roof', x: 49, y: 49 }];
  assert.deepEqual([48.2, 50.2, 52.9, 53.1].map(x => groundSound(s, x, 48.9)), ['stepWood', 'stepGrass', 'stepWood', 'stepStone']); assert.deepEqual([[48.1, 48.1], [49.9, 49.9], [50.1, 49]].map(([x, y]) => underRoof(s, x, y)), [true, true, false]);
});

test('los volúmenes se guardan y los avisos no se acumulan aunque nadie los escuche', () => {
  const s = newState(); assert.deepEqual([VOLUMES[s.settings.sfx][0], VOLUMES[s.settings.amb][0]], ['alto', 'medio']); s.settings.sfx = 0; s.settings.amb = 1; const b = normalize(JSON.parse(serialize(s))); assert.deepEqual([b.settings.sfx, b.settings.amb], [0, 1]);
  const raw = JSON.parse(serialize(s)); raw.settings.sfx = 9; raw.settings.amb = '2'; const c = normalize(raw); assert.deepEqual([c.settings.sfx, c.settings.amb], [3, 2]); for (let i = 0; i < 7; i++) familyEvent(s);
  for (let i = 0; i < 6000; i++) tick(s, { x: Math.sin(i / 90), y: Math.cos(i / 70) }, 0.05, Math.random); assert.ok(s.cues.length <= 24);
});

test('todo lo que dicen tiene su grabación y su texto, y ninguna grabación sobra', () => {
  const said = { tsuki: new Set(), yami: new Set(), kid: new Set() };
  for (const [moment, [adult, kid, long, longKid]] of Object.entries(SAY)) for (const who of Object.keys(said)) for (const line of [...((who === 'kid' ? kid : adult) || []), who === 'kid' ? longKid : long].filter(Boolean)) {
    said[who].add(line); assert.ok(VOICES[who][line]?.length, `${moment}: ${who} no tiene ${line}`); assert.ok(wordsOf(who, line), `${who} ${line} sin texto`);
  }
  for (const who in said) { assert.deepEqual(Object.keys(VOICES[who]).filter(l => !said[who].has(l)), [], 'grabaciones que nadie usa'); assert.ok(Object.keys(PHRASES[who]).every(l => said[who].has(l))); for (const takes of Object.values(VOICES[who])) for (const t of takes) assert.equal(Buffer.from(t, 'base64').subarray(0, 4).toString(), 'OggS'); }
  assert.ok(!SAY.kiss[1] && !SAY.kiss[3] && !SAY.cozy[1] && !SAY.cozy[3], 'beso y mimos son solo de adultos');
});

test('hablan de una en una, casi siempre con onomatopeyas, y las frases se pueden apagar', () => {
  const s = newState(), [t, y] = s.twins; let full = 0, n = 0; const lines = [];
  assert.ok(speak(s, t, 'hug')); assert.equal(speak(s, y, 'hug'), null, 'ya está hablando la otra'); assert.equal(s.cues.at(-1).name, 'voice'); assert.equal(s.cues.at(-1).who, 'tsuki');
  for (let i = 0; i < 400; i++) { s.voice.busy = 0; s.voice.t += 90; s.fx = []; s.cues = []; const l = speak(s, i % 2 ? t : y, 'hug'); n++; if (s.cues[0].full) { full++; assert.equal(s.fx[0].kind, 'say'); assert.ok(s.fx[0].life > 2); } else lines.push(l); }
  assert.ok(full > n * 0.22 && full < n * 0.5, `frases: ${full} de ${n}`); assert.deepEqual([...new Set(lines)].sort(), ['loveNya', 'nyaa', 'purr']);
  s.settings.talk = false; for (let i = 0; i < 60; i++) { s.voice.busy = 0; s.voice.t += 90; s.cues = []; speak(s, t, 'hug', { phrase: 1 }); assert.ok(!s.cues[0].full); }
  assert.equal(normalize(JSON.parse(serialize(s))).settings.talk, false); s.settings.talk = true; s.voice.busy = 0; s.voice.said = {}; assert.equal(speak(s, t, 'hug', { phrase: 1 }), 'hug'); s.voice.busy = 0; assert.notEqual(speak(s, t, 'hug', { phrase: 1 }), 'hug', 'no repite la misma frase enseguida');
});

test('piden lo que necesitan, y las niñas llaman a mamá', () => {
  const s = newState(), [t] = s.twins, kid = familyEvent(s); s.animals = []; assert.equal(idleLine(s, { ...t, needs: { ...t.needs, thirst: 80 } }), 'thirst'); assert.equal(idleLine(s, { ...t, needs: { ...t.needs, thirst: 5, hunger: 80 } }), 'hunger'); assert.equal(idleLine(s, { ...t, bond: 10 }), 'angry');
  Object.assign(kid, { x: t.x + 1, y: t.y }); assert.equal(idleLine(s, kid, () => 0.1), 'mama'); Object.assign(kid, { x: 60, y: 60 }); s.animals = [{ kind: 'chicken', x: 61, y: 60 }]; assert.equal(idleLine(s, kid, () => 0.1), 'hen');
});

test('hay una canción para cada momento del día y ninguna hora se queda sin la suya', () => {
  assert.deepEqual([400, 720, 1100, 1300, 30, 359].map(songAt), ['morning', 'midday', 'evening', 'night', 'night', 'night']); for (let m = 0; m < 1440; m += 10) assert.ok(SONGS[songAt(m)]); for (const o of Object.values(SONGS)) assert.equal(Buffer.from(o.data, 'base64').subarray(0, 4).toString(), 'OggS');
  const s = newState(); assert.deepEqual([VOLUMES[s.settings.mus][0], VOLUMES[s.settings.voz][0]], ['medio', 'alto']); s.settings.mus = 0; s.settings.voz = 1; const b = normalize(JSON.parse(serialize(s))); assert.deepEqual([b.settings.mus, b.settings.voz], [0, 1]);
});
