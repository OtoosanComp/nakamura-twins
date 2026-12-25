// Sonido con Web Audio: efectos, pasos y ambiente. Si el navegador no puede, el juego sigue igual, en silencio.
// Las reglas dejan avisos en s.cues ("aquí cayó un árbol") y aquí se decide qué suena y qué tan fuerte. Los sonidos salen de sonidos.js.
import { SOUNDS, LOOPS } from './sonidos.js';
import { LANDMARKS, digest, nearestRiver, dist } from './world.js';
import { readyBuilds } from './camp.js';
import { lightAt, tileKey } from './render.js';

export const VOLUMES = [['apagado', 0], ['bajo', 0.3], ['medio', 0.6], ['alto', 1]];
// Qué tan fuerte va cada sonido; las grabaciones están todas parejas.
const LEVEL = { chop: 0.8, fall: 0.95, mine: 0.75, pick: 0.45, water: 0.6, hammer: 0.5, place: 0.55, built: 0.6, remove: 0.6, stepGrass: 0.15, stepWood: 0.32, eat: 0.5, drink: 0.7, cook: 0.55, cast: 0.45, bite: 0.9, catch: 0.8,
  nya: 0.55, giggle: 0.45, hearts: 0.4, arrive: 0.8, open: 0.3, tap: 0.3, no: 0.4, goal: 0.7, chicken: 0.4, cow: 0.5, sheep: 0.45, pig: 0.5, rooster: 0.4 };
const TUNED = new Set(['built', 'goal', 'arrive', 'hearts', 'no', 'tap', 'open', 'rooster']); // con melodía o timbre fijo: siempre en el mismo tono; los demás varían un poco para no cansar
const REACH = 12, VOICES = 14; // cuadros a los que se oye algo, y cuántos sonidos caben a la vez
const near01 = (d, reach) => Math.max(0, 1 - d / reach) ** 1.5;

export function groundSound(s, x, y) { // tablas o pasto
  const d = digest(s); d.wood ||= new Set(s.structures.filter(b => !b.plan && (b.type === 'floor' || b.type === 'way_planks')).map(b => tileKey(b.x, b.y)));
  return d.wood.has(tileKey(x, y)) ? 'stepWood' : 'stepGrass';
}
export function underRoof(s, x, y) {
  const d = digest(s); d.roofed ||= new Set(s.structures.filter(b => !b.plan && b.type === 'roof').flatMap(b => [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]].map(([i, j]) => tileKey(b.x + i, b.y + j))));
  return d.roofed.has(tileKey(x, y));
}
// Volumen de cada sonido continuo según la hora y dónde está Otoosan.
export function ambience(s) {
  const p = s.player, night = Math.min(1, (255 - lightAt(s.minute)[1]) / 151), fires = readyBuilds(s, 'fire'), fall = LANDMARKS.find(l => l.type === 'waterfall'), v = s.scene;
  return {
    day: (1 - night) * 0.95, night: night * 0.8, purr: v && v.step !== 'come' ? 0.9 : 0,
    river: Math.max(near01(Math.max(0, nearestRiver(p.x, p.y).edge), 7) * 0.5, near01(dist(p, fall), 12) * 1.4),
    fire: fires.length ? near01(Math.min(...fires.map(b => dist(b, p))), 7) * 0.7 : 0,
  };
}

// h: { state(), heard?(nombre) }
export function createSound(h) {
  let ctx = null, dead = false, fx, bed, door, voices = 0, latest = -1, soon = 0, call = 9, foot = 0;
  const buffers = {}, loops = {}, last = {}, turnOf = {};
  const level = k => VOLUMES[h.state().settings[k]][1], wanted = () => level('sfx') + level('amb') > 0;

  function build() {
    const C = window.AudioContext || window.webkitAudioContext; ctx = new C({ latencyHint: 'balanced' }); // un poco menos inmediato, pero trabaja menos
    const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -9; limit.ratio.value = 8; limit.attack.value = 0.003; limit.release.value = 0.2; limit.connect(ctx.destination); // si coinciden muchos sonidos, no truena
    fx = ctx.createGain(); fx.connect(limit); door = ctx.createBiquadFilter(); door.type = 'lowpass'; door.frequency.value = 18000; door.connect(limit); bed = ctx.createGain(); bed.gain.value = 0; bed.connect(door);
    decodeAll();
  }
  const decode = data => ctx.decodeAudioData(Uint8Array.from(atob(data), c => c.charCodeAt(0)).buffer);
  async function decodeAll() { // de uno en uno: no estorba al juego
    for (const [name, takes] of Object.entries(SOUNDS)) { const ok = []; for (const t of takes) try { ok.push(await decode(t)); } catch { /* esa toma no suena */ } if (ok.length) buffers[name] = ok; }
    for (const [name, l] of Object.entries(LOOPS)) try { buffers[name] = await decode(l.data); } catch { /* sin ese ambiente */ }
  }
  function unlock() { // los navegadores solo dejan sonar después de un toque
    if (dead || document.hidden || !wanted()) return;
    try { if (!ctx) build(); if (ctx.state !== 'running') ctx.resume().catch(() => {}); } catch { dead = true; ctx = null; }
  }
  const pause = () => { if (ctx?.state === 'running') ctx.suspend().catch(() => {}); };

  function play(name, at, k = 1) {
    if (ctx?.state !== 'running' || !level('sfx') || !SOUNDS[name] || !buffers[name]) return;
    const now = ctx.currentTime; if (now - (last[name] ?? -1) < 0.06 || (name === 'tap' && now - latest < 0.04)) return; // sin repetirse encima; el toque calla si el botón ya sonó
    let v = LEVEL[name] * k, pan = 0;
    if (at) { const p = h.state().player, dx = at.x - p.x, dy = at.y - p.y; v *= near01(Math.hypot(dx, dy), REACH); pan = Math.max(-0.6, Math.min(0.6, (dx - dy) / 14)); }
    if (v < 0.015 || voices >= VOICES) return; last[name] = latest = now; h.heard?.(name);
    const takes = buffers[name], i = turnOf[name] = takes.length > 1 ? ((turnOf[name] ?? 0) + 1 + Math.floor(Math.random() * (takes.length - 1))) % takes.length : 0; // nunca la misma toma dos veces seguidas
    const src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = takes[i]; if (!TUNED.has(name)) src.playbackRate.value = 0.94 + Math.random() * 0.12; g.gain.value = v; src.connect(g);
    let end = g; if (Math.abs(pan) > 0.05 && ctx.createStereoPanner) { end = ctx.createStereoPanner(); end.pan.value = pan; g.connect(end); } end.connect(fx);
    voices++; src.onended = () => { voices--; src.disconnect(); g.disconnect(); end.disconnect(); }; src.start();
  }
  function keep(name, v) { // lleva un sonido continuo a su volumen; en silencio se apaga del todo
    let l = loops[name]; const now = ctx.currentTime;
    if (!l) {
      if (v < 0.01 || !buffers[name]) return; const { from, to } = LOOPS[name], src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = buffers[name]; src.loop = true; src.loopStart = from; src.loopEnd = to; g.gain.value = 0;
      src.connect(g); g.connect(name === 'purr' ? fx : bed); src.start(0, from + Math.random() * (to - from)); l = loops[name] = { src, g, v: 0, off: 0 };
    }
    if (Math.abs(v - l.v) > 0.01 || (v < 0.01 && l.v)) { l.v = v < 0.01 ? 0 : v; l.g.gain.setTargetAtTime(l.v, now, name === 'purr' ? 0.35 : 0.8); l.off = l.v ? 0 : now + 5; }
    if (l.off && now > l.off) { l.src.stop(); l.src.disconnect(); l.g.disconnect(); delete loops[name]; }
  }
  // Una vez por cuadro. steps: pasos que lleva Otoosan según su dibujo.
  function frame(dt, steps, resting) {
    const s = h.state(), p = s.player, cues = s.cues.length ? s.cues.splice(0) : s.cues; if (!ctx || ctx.state !== 'running') return; if (!wanted()) return pause();
    for (const c of cues) play(c.name, c.x === undefined ? null : c);
    if (steps !== foot) { foot = steps; if (p.moving && !resting) play(groundSound(s, p.x, p.y)); }
    if ((call -= resting ? 0 : dt) < 0) { // de vez en cuando se oye a un animal cercano; de noche duermen
      call = 7 + Math.random() * 11; const some = s.animals.filter(a => SOUNDS[a.kind] && dist(a, p) < 9), a = some[Math.floor(Math.random() * some.length)]; if (a && lightAt(s.minute)[1] > 180) play(a.kind, a, 0.7);
    }
    if ((soon -= dt) > 0) return; soon = 0.25;
    const now = ctx.currentTime, inside = underRoof(s, p.x, p.y), v = ambience(s); for (const name in LOOPS) keep(name, v[name]);
    fx.gain.setTargetAtTime(level('sfx'), now, 0.05); bed.gain.setTargetAtTime(level('amb') * (inside ? 0.6 : 1), now, 0.3); door.frequency.setTargetAtTime(inside ? 1400 : 18000, now, 0.2); // dentro de casa, el bosque se oye apagado
  }
  return { play, frame, unlock, pause, get context() { return ctx; }, get ready() { return Object.keys(buffers).length; }, get loops() { return Object.fromEntries(Object.entries(loops).map(([k, l]) => [k, l.v])); }, get output() { return { fx, bed }; } };
}
