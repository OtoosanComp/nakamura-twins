// Sonido con Web Audio: efectos, pasos y ambiente. Si el navegador no puede, el juego sigue igual, en silencio.
// Las reglas dejan avisos en s.cues ("aquí cayó un árbol") y aquí se decide qué suena y qué tan fuerte. Los sonidos salen de sonidos.js.
import { SOUNDS, LOOPS } from './sonidos.js';
import { VOICES } from './voces.js';
import { SONGS } from './musica.js';
import { LANDMARKS, digest, nearestRiver, waterAt, fordAt, onTrail, dist, tileKey, onDock } from './world.js';
import { readyBuilds } from './camp.js';
import { voiceOfBeast } from './farm.js';
import { lightAt } from './render.js';
import { seasonOf } from './calendar.js';
import { weatherNow } from './weather.js';

export const VOLUMES = [['apagado', 0], ['bajo', 0.3], ['medio', 0.6], ['alto', 1]];
// Qué tan fuerte va cada sonido; las grabaciones están todas parejas.
const LEVEL = { chop: 0.8, fall: 0.95, mine: 0.75, pick: 0.45, water: 0.6, hammer: 0.5, place: 0.55, built: 0.6, remove: 0.6, stepGrass: 0.15, stepWood: 0.32, stepDirt: 0.24, stepStone: 0.28, stepSand: 0.24, swim: 0.35, splash: 0.6, flop: 0.6, eat: 0.5, drink: 0.7, cook: 0.55, cast: 0.45, bite: 0.9, catch: 0.8,
  nya: 0.55, giggle: 0.45, hearts: 0.4, arrive: 0.8, open: 0.3, tap: 0.3, no: 0.4, goal: 0.7, chicken: 0.4, cow: 0.5, sheep: 0.45, pig: 0.5, rooster: 0.4, doorOpen: 0.4, doorShut: 0.45, tinkle: 0.35, conch: 0.7, musicbox: 0.5, homebell: 0.55 };
const TUNED = new Set(['built', 'goal', 'arrive', 'hearts', 'no', 'tap', 'open', 'rooster', 'tinkle', 'conch', 'musicbox', 'homebell']); // con melodía o timbre fijo: siempre en el mismo tono; los demás varían un poco para no cansar
const REACH = 12, CROWD = 14; // cuadros a los que se oye algo, y cuántos sonidos caben a la vez
// Sonidos que no son grabaciones: se hacen con cuentas. bell: [nota, cuándo, cuánto resuena, qué tan fuerte]. La cajita toca «Sakura», una canción tradicional.
const C5 = 523.25, up = n => C5 * 2 ** (n / 12), SAKURA = [[9, 1], [9, 1], [11, 2], [9, 1], [9, 1], [11, 2], [9, 1], [11, 1], [12, 1], [11, 1], [9, 1], [11, 0.5], [9, 0.5], [5, 2], [4, 1], [0, 1], [4, 1], [5, 1], [4, 1], [4, 0.5], [0, 0.5], [-1, 2], [9, 1], [9, 1], [11, 2], [9, 1], [9, 1], [11, 2], [4, 1], [5, 1], [11, 0.5], [9, 0.5], [5, 1], [4, 3]];
const tune = () => { let t = 0; return SAKURA.map(([n, long], i) => { const v = [up(n + 12), t, 1.5, i % 4 ? 0.5 : 0.62]; t += long * 0.36; return v; }); };
const MADE = { tinkle: [[up(12), 0, 1.6, 0.4], [up(19), 0.22, 1.5, 0.32], [up(16), 0.4, 1.7, 0.36], [up(24), 0.75, 1.4, 0.24]], homebell: [[up(4), 0, 2.6, 0.7], [up(11), 0.02, 2.2, 0.3], [up(4), 0.75, 2.4, 0.5]], get musicbox() { return tune(); } };
export const SYNTH = [...Object.keys(MADE), 'conch'];
const near01 = (d, reach) => Math.max(0, 1 - d / reach) ** 1.5;

const GROUND = { floor: 'stepWood', way_planks: 'stepWood', way_stone: 'stepStone', way_dirt: 'stepDirt', way_sand: 'stepSand' };
export function groundSound(s, x, y) { // según lo que se pisa: lo construido, las piedras de un vado, el sendero, la orilla del agua o pasto
  const d = digest(s); d.steps ||= new Map(s.structures.filter(b => !b.plan && GROUND[b.type]).map(b => [tileKey(b.x, b.y), GROUND[b.type]]));
  const made = d.steps.get(tileKey(x, y)); if (made) return made; if (onDock(x, y)) return 'stepWood'; const { edge } = waterAt(x, y);
  return edge < 0.2 ? (fordAt(x, y) ? 'stepStone' : 'stepSand') : onTrail(x, y) ? 'stepDirt' : edge < 0.55 || seasonOf(s.day).id === 'winter' ? 'stepSand' : 'stepGrass'; // la nieve cruje
}
export function underRoof(s, x, y) {
  const d = digest(s); d.roofed ||= new Set(s.structures.filter(b => !b.plan && b.type === 'roof').flatMap(b => [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]].map(([i, j]) => tileKey(b.x + i, b.y + j))));
  return d.roofed.has(tileKey(x, y));
}
// Volumen de cada sonido continuo según la hora y dónde está Otoosan.
export function ambience(s) {
  const p = s.player, night = Math.min(1, (255 - lightAt(s.minute)[1]) / 151), fires = readyBuilds(s, 'fire'), fall = LANDMARKS.find(l => l.type === 'waterfall'), v = s.scene, sky = weatherNow(s), wet = sky.kind === 'rain' ? sky.k : 0, quiet = (seasonOf(s.day).id === 'winter' ? 0.35 : 1) * (1 - wet * 0.75); // con lluvia o en invierno, pájaros y grillos callan
  return {
    day: (1 - night) * 0.95 * quiet, night: night * 0.8 * quiet, rain: wet * 0.8, purr: v && v.step !== 'come' ? 0.9 : 0,
    river: Math.max(near01(Math.max(0, nearestRiver(p.x, p.y).edge), 7) * 0.5, near01(dist(p, fall), 12) * 1.4),
    fire: fires.length ? near01(Math.min(...fires.map(b => dist(b, p))), 7) * 0.7 : 0,
  };
}

const PITCHES = [1, 1.07, 0.95, 1.11, 0.98, 1.04, 0.92];
export const MEOW = { nya: 'nya', nyaa: 'nya', nyaAsk: 'nya', loveNya: 'nya', giggle: 'giggle', yay: 'giggle' }; // el tono de cada hija, y el maullido de siempre si las voces están apagadas
export const songAt = minute => Object.keys(SONGS).find(k => { const { from, to } = SONGS[k]; return from < to ? minute >= from && minute < to : minute >= from || minute < to; });

// h: { state(), heard?(nombre) }
export function createSound(h) {
  let ctx = null, dead = false, fx, bed, door, tune, mouth, voices = 0, latest = -1, soon = 0, call = 9, breeze = 4, foot = 0;
  const buffers = {}, loops = {}, last = {}, turnOf = {};
  const level = k => VOLUMES[h.state().settings[k]][1], wanted = () => level('sfx') + level('amb') + level('mus') + level('voz') > 0;
  const spoken = new Map(); let song = null, rest = 0, loading = '', until = 0; // frases ya listas, la canción que suena, desde cuándo puede empezar otra y hasta cuándo habla alguien

  function build() {
    const C = window.AudioContext || window.webkitAudioContext; ctx = new C({ latencyHint: 'balanced' }); // un poco menos inmediato, pero trabaja menos
    const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -9; limit.ratio.value = 8; limit.attack.value = 0.003; limit.release.value = 0.2; limit.connect(ctx.destination); // si coinciden muchos sonidos, no truena
    fx = ctx.createGain(); fx.connect(limit); door = ctx.createBiquadFilter(); door.type = 'lowpass'; door.frequency.value = 18000; door.connect(limit); bed = ctx.createGain(); bed.gain.value = 0; bed.connect(door);
    mouth = ctx.createGain(); mouth.connect(limit); tune = ctx.createGain(); tune.gain.value = 0; tune.connect(limit); rest = ctx.currentTime + 2;
    buffers.rain = shower(); decodeAll();
  }
  function shower() { // la lluvia no es una grabación: es ruido suave con gotas sueltas, en vuelta de cuatro segundos
    const rate = ctx.sampleRate, long = rate * 4, b = ctx.createBuffer(2, long, rate); for (const ch of [0, 1]) {
      const out = b.getChannelData(ch); let soft = 0, last = 0; for (let i = 0; i < long; i++) { const n = Math.random() * 2 - 1; soft += (n - soft) * 0.35; out[i] = (soft - last * 0.6) * 0.16; last = soft; }
      for (let d = 0; d < 260; d++) { const at = Math.floor(Math.random() * (long - 900)), f = (1400 + Math.random() * 2600) * 6.283 / rate, v = 0.02 + Math.random() * 0.06; for (let i = 0; i < 900; i++) out[at + i] += Math.sin(i * f) * v * Math.exp(-i / 130); }
    } return b;
  }
  function ring(notes) { // campanitas: cada nota con sus armónicos, que se apagan antes
    const rate = 22050, end = Math.max(...notes.map(n => n[1] + n[2])), b = ctx.createBuffer(1, Math.ceil(end * rate), rate), out = b.getChannelData(0);
    for (const [f, at, long, v] of notes) for (const [k, m, d] of [[1, 1, 1], [2.76, 0.3, 0.35], [5.4, 0.12, 0.16]]) { const w = f * k * 6.2832 / rate, n = Math.floor(long * d * rate), from = Math.floor(at * rate), fall = 5 / n; if (f * k > 10000) continue; for (let i = 0; i < n; i++) out[from + i] += Math.sin(i * w) * v * m * 0.6 * Math.exp(-i * fall) * Math.min(1, i / 40); }
    return b;
  }
  function horn() { // la caracola: un soplido grave que sube un poco y se apaga
    const rate = 22050, n = Math.floor(rate * 1.9), b = ctx.createBuffer(1, n, rate), out = b.getChannelData(0); let a = 0, air = 0;
    for (let i = 0; i < n; i++) { const t = i / rate, f = 196 + 26 * Math.min(1, t * 3.4) + Math.sin(t * 31) * 1.6; a += f * 6.2832 / rate; air += (Math.random() * 2 - 1 - air) * 0.12; out[i] = (Math.sin(a) + 0.5 * Math.sin(a * 2) + 0.28 * Math.sin(a * 3) + 0.12 * Math.sin(a * 4) + air * 0.4) * 0.34 * Math.min(1, t * 7) * Math.min(1, (1.9 - t) * 2.4); }
    return b;
  }
  function decode(data) { const raw = atob(data), out = new Uint8Array(raw.length); for (let i = 0; i < out.length; i++) out[i] = raw.charCodeAt(i); return ctx.decodeAudioData(out.buffer); }
  async function decodeAll() { // de uno en uno: no estorba al juego
    for (const [name, takes] of Object.entries(SOUNDS)) { const ok = []; for (const t of takes) try { ok.push(await decode(t)); } catch { /* esa toma no suena */ } if (ok.length) buffers[name] = ok; }
    for (const name of Object.keys(MADE)) { buffers[name] = [ring(MADE[name])]; await new Promise(ok => setTimeout(ok, 30)); } buffers.conch = [horn()];
    for (const [name, l] of Object.entries(LOOPS)) try { buffers[name] = await decode(l.data); } catch { /* sin ese ambiente */ }
  }
  function unlock() { // los navegadores solo dejan sonar después de un toque
    if (dead || document.hidden || !wanted()) return;
    try { if (!ctx) build(); if (ctx.state !== 'running') ctx.resume().catch(() => {}); } catch { dead = true; ctx = null; }
  }
  const pause = () => { if (ctx?.state === 'running') ctx.suspend().catch(() => {}); };

  function play(name, at, k = 1, wait = 0) { // wait: segundos que tarda en sonar
    if (ctx?.state !== 'running' || !level('sfx') || !(SOUNDS[name] || SYNTH.includes(name)) || !buffers[name]) return;
    const now = ctx.currentTime; if (now - (last[name] ?? -1) < 0.06 || (name === 'tap' && now - latest < 0.04)) return; // sin repetirse encima; el toque calla si el botón ya sonó
    let v = LEVEL[name] * k, pan = 0;
    if (at) { const p = h.state().player, dx = at.x - p.x, dy = at.y - p.y; v *= near01(Math.hypot(dx, dy), REACH); pan = Math.max(-0.6, Math.min(0.6, (dx - dy) / 14)); }
    if (v < 0.015 || voices >= CROWD) return; last[name] = latest = now; h.heard?.(name);
    const takes = buffers[name], i = turnOf[name] = takes.length > 1 ? ((turnOf[name] ?? 0) + 1 + Math.floor(Math.random() * (takes.length - 1))) % takes.length : 0; // nunca la misma toma dos veces seguidas
    const src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = takes[i]; if (!TUNED.has(name)) src.playbackRate.value = 0.94 + Math.random() * 0.12; g.gain.value = v; src.connect(g);
    let end = g; if (Math.abs(pan) > 0.05 && ctx.createStereoPanner) { end = ctx.createStereoPanner(); end.pan.value = pan; g.connect(end); } end.connect(fx);
    voices++; src.onended = () => { voices--; src.disconnect(); g.disconnect(); end.disconnect(); }; src.start(now + wait);
  }
  // Voces: se preparan la primera vez que hacen falta y se guardan las últimas.
  async function say(q) {
    if (ctx?.state !== 'running') return; if (!level('voz')) { if (MEOW[q.line]) play(MEOW[q.line], q); return; }
    const takes = VOICES[q.who]?.[q.line]; if (!takes) return; const key = q.who + q.line, i = turnOf[key] = takes.length > 1 ? ((turnOf[key] ?? Math.floor(Math.random() * takes.length)) + 1) % takes.length : 0, id = key + i;
    let b = spoken.get(id); if (!b) { try { b = await decode(takes[i]); } catch { return; } if (spoken.size > 40) spoken.delete(spoken.keys().next().value); } spoken.delete(id); spoken.set(id, b); if (ctx.state !== 'running') return;
    const p = h.state().player, dx = q.x - p.x, dy = q.y - p.y, v = near01(Math.max(0, Math.hypot(dx, dy) - 1.5), REACH); if (v < 0.02) return; const src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = b; src.playbackRate.value = q.who === 'kid' ? PITCHES[q.tone % PITCHES.length] * (q.grown ? 0.93 : 1) : 1; // al crecer, la voz baja un poco
    g.gain.value = v;
    src.connect(g); g.connect(mouth); until = ctx.currentTime + b.duration; src.onended = () => { src.disconnect(); g.disconnect(); }; src.start(); h.heard?.(`${q.who}:${q.line}`);
  }
  // Música: una canción por momento del día. Suena entera, deja un rato solo el bosque y vuelve; al cambiar el momento, se desvanece y entra la siguiente.
  function hush(time) { if (!song) return; const o = song, now = ctx.currentTime; song = null; o.g.gain.cancelScheduledValues(now); o.g.gain.setTargetAtTime(0, now, time / 3); o.src.stop(now + time); rest = now + time + 0.5; }
  async function music(now, minute) {
    const name = songAt(minute); if (!level('mus')) { hush(0.6); return; } if (song && song.name !== name) hush(3); if (song || loading || now < rest) return;
    loading = name; let b = null; try { b = await decode(SONGS[name].data); } catch { rest = Infinity; } loading = ''; if (!b || ctx.state !== 'running' || songAt(h.state().minute) !== name) return;
    const src = ctx.createBufferSource(), g = ctx.createGain(), t = ctx.currentTime; src.buffer = b; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(1, t + 1.2); g.gain.setValueAtTime(1, t + b.duration - 2.5); g.gain.linearRampToValueAtTime(0, t + b.duration - 0.05);
    src.connect(g); g.connect(tune); const o = song = { name, src, g }; src.onended = () => { src.disconnect(); g.disconnect(); if (song === o) { song = null; rest = ctx.currentTime + 12 + Math.random() * 14; } }; src.start(); h.heard?.('song:' + name);
  }
  function keep(name, v) { // lleva un sonido continuo a su volumen; en silencio se apaga del todo
    let l = loops[name]; const now = ctx.currentTime;
    if (!l) {
      if (v < 0.01 || !buffers[name]) return; const { from, to } = LOOPS[name] || { from: 0, to: 4 }, src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = buffers[name]; src.loop = true; src.loopStart = from; src.loopEnd = to; g.gain.value = 0;
      src.connect(g); g.connect(name === 'purr' ? fx : bed); src.start(0, from + Math.random() * (to - from)); l = loops[name] = { src, g, v: 0, off: 0 };
    }
    if (Math.abs(v - l.v) > 0.01 || (v < 0.01 && l.v)) { l.v = v < 0.01 ? 0 : v; l.g.gain.setTargetAtTime(l.v, now, name === 'purr' ? 0.35 : 0.8); l.off = l.v ? 0 : now + 5; }
    if (l.off && now > l.off) { l.src.stop(); l.src.disconnect(); l.g.disconnect(); delete loops[name]; }
  }
  // Una vez por cuadro. steps: pasos que lleva Otoosan según su dibujo.
  function frame(dt, steps, resting) {
    const s = h.state(), p = s.player, cues = s.cues.length ? s.cues.splice(0) : s.cues; if (!ctx || ctx.state !== 'running') return; if (!wanted()) return pause();
    for (const c of cues) if (c.name === 'voice') say(c); else play(c.name, c.x === undefined ? null : c, 1, c.wait);
    if (steps !== foot) { foot = steps; if (p.moving && !resting) play(p.swim ? 'swim' : groundSound(s, p.x, p.y)); }
    if ((call -= resting ? 0 : dt) < 0) { // de vez en cuando se oye a un animal cercano; de noche duermen
      call = 7 + Math.random() * 11; const some = s.animals.filter(a => SOUNDS[voiceOfBeast(a)] && dist(a, p) < 9), a = some[Math.floor(Math.random() * some.length)]; if (a && lightAt(s.minute)[1] > 180) play(voiceOfBeast(a), a, 0.7);
    }
    if ((breeze -= resting ? 0 : dt) < 0) { breeze = 9 + Math.random() * 12; const b = readyBuilds(s, 'chime').find(b => dist(b, p) < 8); if (b) play('tinkle', b, 0.8); } // la campana de viento
    if ((soon -= dt) > 0) return; soon = 0.25;
    const now = ctx.currentTime, inside = underRoof(s, p.x, p.y), v = ambience(s); for (const name in v) keep(name, v[name]);
    fx.gain.setTargetAtTime(level('sfx'), now, 0.05); mouth.gain.setTargetAtTime(level('voz'), now, 0.05); music(now, s.minute); tune.gain.setTargetAtTime(level('mus') * 0.55 * (now < until ? 0.55 : s.scene ? 0.7 : 1), now, 0.25); // la música baja cuando alguien habla
    bed.gain.setTargetAtTime(level('amb') * (inside ? 0.6 : 1), now, 0.3); door.frequency.setTargetAtTime(inside ? 1400 : 18000, now, 0.2); // dentro de casa, el bosque se oye apagado
  }
  return { play, frame, unlock, pause, get context() { return ctx; }, get ready() { return Object.keys(buffers).length; }, get loops() { return Object.fromEntries(Object.entries(loops).map(([k, l]) => [k, l.v])); }, get song() { return song?.name || null; }, get output() { return { fx, bed, tune, mouth }; } };
}
