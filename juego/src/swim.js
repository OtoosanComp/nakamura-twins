// Nadar en el lago: solo los tres adultos, en traje de baño. Las hijas se quedan jugando en la orilla con su ropa de siempre. Sin nada de pantalla.
import { NEKO, RATES } from './config.js';
import { nearestOn } from './land.js';
import { DOCK, RAFT, dist, nearestRiver, freeSpot } from './world.js';
import { isBedtime, willHelp, add, putDown, cue } from './camp.js';
import { attend, remember, delight } from './bond.js';
import { visitOf } from './trader.js';

const BROAD = 1.9, DEEP = 0.7, HOP = 0.45, STROKE = 2.8, DRESS = 9; // ancho desde el que cuenta como lago, distancia a la orilla, lo que dura el brinco, velocidad de Otoosan y segundos que siguen en traje de baño ya afuera
export const byLake = (o, far = 1.2) => { const w = nearestRiver(o.x, o.y); return w.w > BROAD && w.edge < far; };
const inside = (w, x, y, deep) => { const d = w.d || 1e-6, k = Math.max(0, w.w - deep) / d; return { x: w.x + (x - w.x) * k, y: w.y + (y - w.y) * k }; }; // el mismo rumbo desde el centro, pero a esa distancia de la orilla
// El muelle y la balsa amarrada no se atraviesan nadando: devuelve el punto, ya fuera de ellos.
let moored = false; const look = s => { moored = visitOf(s)?.step === 'docked'; }; // si la balsa está amarrada
function clearOf(x, y) {
  if (!DOCK) return { x, y }; const { dx, dy, center: c, berth: b } = DOCK, side = v => (v < 0 ? -1 : 1), u = dx ? x - c.x : y - c.y, v = dx ? y - c.y : x - c.x, a = dx ? x - b.x : y - b.y;
  const wide = moored && Math.abs(a) < RAFT.long / 2 + 0.5 ? RAFT.wide / 2 + 0.5 : Math.abs(u) < 2.9 ? 1.4 : 0; return Math.abs(v) >= wide ? { x, y } : dx ? { x, y: c.y + side(v) * wide } : { x: c.x + side(v) * wide, y };
}
const ladder = c => { const q = DOCK && nearestOn(DOCK.line, c.x, c.y); return q && q.d < 1.9 ? { x: q.x, y: q.y } : null; }; // junto al muelle se puede subir a él
const hop = (c, to, out) => { c.swim.go = { from: { x: c.x, y: c.y }, to, t: 0, out }; c.moving = false; c.face = { x: to.x - c.x, y: to.y - c.y }; };
export function enterLake(s, c) {
  putDown(s, c); c.route = c.bed = c.fishing = c.swing = null; const w = nearestRiver(c.x, c.y); c.swim = { shore: { x: c.x, y: c.y }, t: 0, push: 0, near: 0 }; c.suit = DRESS;
  const to = inside(w, c.x, c.y, DEEP + 0.5); hop(c, clearOf(to.x, to.y)); cue(s, 'splash', c, { wait: HOP * 0.8 }); return 'Muévete para nadar. Ve hacia la orilla para salir.';
}
export function leaveLake(s, c) {
  if (!c.swim || c.swim.go) return ''; const w = nearestRiver(c.x, c.y), up = w.edge < -1.5 && ladder(c); if (w.edge < -1.5 && !up) { c.swim.home = true; return ''; } // lejos de la orilla: primero nada hasta ella
  const out = inside(w, c.x, c.y, -0.7), to = up || freeSpot(s, out.x, out.y) || c.swim.shore; c.swim.shore = to; hop(c, to, true); cue(s, 'swim', c); return '';
}
export function dryOff(s) { for (const c of [s.player, ...s.twins]) { if (c.swim) { Object.assign(c, { x: c.swim.shore.x, y: c.swim.shore.y, swim: null }); if (c.act?.kind === 'swim') c.act = null; } c.suit = 0; } }
// Avanza dentro del lago y resbala por la orilla. Devuelve lo que anduvo y anota si está empujando hacia afuera.
function paddle(c, dx, dy, step) {
  const x0 = c.x, y0 = c.y; let x = c.x + dx * step, y = c.y + dy * step; const w = nearestRiver(x, y); c.swim.wall = false;
  if (w.edge > -DEEP) { const p = inside(w, x, y, DEEP); c.swim.wall = dx * (x - w.x) + dy * (y - w.y) > 0.45 * w.d; ({ x, y } = p); } const free = clearOf(x, y); if ((free.x !== x || free.y !== y) && ladder(c)) c.swim.wall = dx * (x - free.x) + dy * (y - free.y) > 0;
  const push = Math.hypot(free.x - x0, free.y - y0), k = push > step * 2 + 0.3 && (free.x !== x || free.y !== y) ? step / push : 1; x = x0 + (free.x - x0) * k; y = y0 + (free.y - y0) * k; // si la balsa le llegó encima, se aparta poco a poco
  if (nearestRiver(x, y).w > BROAD && Math.hypot(x - x0, y - y0) < step * 2 + 0.3) { c.x = x; c.y = y; } c.moving = Math.hypot(c.x - x0, c.y - y0) > step * 0.2; if (c.moving) c.face = { x: dx, y: dy };
}
function headOut(s, c, dt, speed) { const w = nearestRiver(c.x, c.y), d = w.d || 1; paddle(c, w.d ? (c.x - w.x) / d : 1, w.d ? (c.y - w.y) / d : 0, speed * dt); if (nearestRiver(c.x, c.y).edge >= -1.5 || (c.swim.wall && ladder(c))) { c.swim.home = false; leaveLake(s, c); } }
function hopping(c, dt) { const g = c.swim.go; if (!g) return false; g.t = Math.min(1, g.t + dt / HOP); c.x = g.from.x + (g.to.x - g.from.x) * g.t; c.y = g.from.y + (g.to.y - g.from.y) * g.t; if (g.t >= 1) { c.swim.go = null; if (g.out) c.swim = null; } return true; }
export function swimPlayer(s, dir, dt) { // en lugar de caminar
  look(s); const p = s.player; if (hopping(p, dt)) return; if (!dir.m) { p.moving = false; p.swim.push = 0; if (p.swim.home) headOut(s, p, dt, STROKE); return; } p.swim.home = false; // con el joystick decides tú
  paddle(p, dir.x, dir.y, STROKE * dir.m * dt); p.swim.push = p.swim.wall ? p.swim.push + dt : 0; if (p.swim.push > 0.4) leaveLake(s, p);
}

// ---------- Tsuki y Yami ----------
const daylight = s => s.minute > 540 && s.minute < 1140;
export const wantsSwim = (s, c, rng = Math.random) => !!s.player.swim && !s.player.swim.go && dist(c, s.player) < 16 && daylight(s) && willHelp(c) && c.needs.energy > 30 && rng() < 0.75; // te ven nadando y se animan
export const swimAct = (s, c, rng = Math.random) => { const a = s.player.swim?.shore || inside(nearestRiver(c.x, c.y), c.x, c.y, -0.7), turn = rng() * 7, at = freeSpot(s, a.x + Math.cos(turn) * 0.9, a.y + Math.sin(turn) * 0.9); return { kind: 'swim', ...(at && byLake(at, 1.6) ? at : a), reach: 0.9, time: 16 + rng() * 14 }; };
export const alone = (s, c, rng) => daylight(s) && c.needs.energy > 45 && byLake(c, 4.8) && rng() < 0.5; // de paseo por el lago, a veces se mete sola
function swimTwin(s, c, dt, rng) {
  const v = c.swim, a = c.act, p = s.player; if (hopping(c, dt)) { if (!c.swim) endSwim(s, c); return; } v.t += dt; add(c, 'fun', -2.5 * dt); add(c, 'social', p.swim ? -1.5 * dt : 0); if (p.swim && dist(c, p) < 5) v.near += dt;
  if (a?.kind !== 'swim' || (a.time -= dt) <= 0 || c.needs.energy < 15 || isBedtime(s)) { if (v.home) headOut(s, c, dt, NEKO[c.id].walk); else leaveLake(s, c); return; }
  if (!v.to || dist(v.to, c) < 0.4 || (v.rest -= dt) < 0) { // nada cerca de ti o por donde quiera, y a ratos flota
    const o = p.swim && rng() < 0.7 ? p : c, turn = rng() * 7, far = 1 + rng() * 1.8, x = o.x + Math.cos(turn) * far, y = o.y + Math.sin(turn) * far, w = nearestRiver(x, y); v.to = w.w > BROAD ? (w.edge > -DEEP - 0.2 ? inside(w, x, y, DEEP + 0.2) : { x, y }) : { x: c.x, y: c.y }; v.rest = 3 + rng() * 3; v.float = 0.6 + rng() * 1.6;
  }
  if ((v.float -= dt) > 0) { c.moving = false; return; } const d = dist(v.to, c); if (d > 0.1) paddle(c, (v.to.x - c.x) / d, (v.to.y - c.y) / d, Math.min(d, NEKO[c.id].walk * 0.8 * dt)); else c.moving = false;
}
function endSwim(s, c) { c.act = null; c.route = null; c.stiff = true; } // en la orilla se cambia y se estira
export function updateSwim(s, dt, rng) {
  for (const c of s.twins) {
    if (c.swim) { const v = c.swim; swimTwin(s, c, dt, rng); if (!v.done && v.near > 5) { v.done = s.done.swim = true; attend(s, c, 'swim'); remember(c, 'Nadó en el lago con Otoosan'); } }
    else if (c.act?.kind === 'swim' && c.act.there) enterLake(s, c);
  }
  for (const c of [s.player, ...s.twins]) if (c.suit && !c.swim) { // ya afuera: se quedan un rato así y se cambian al alejarse o al ponerse a hacer otra cosa
    const act = c.act?.kind; c.suit = c.swing || c.fishing || c.carry || c.bed || s.duo?.who === c || (s.duo && c === s.player) || (act && !['observe', 'otoosan', 'explore', 'sister', 'swim'].includes(act)) || !byLake(c, 4.5) ? 0 : Math.max(0, c.suit - dt);
  }
  if (s.player.swim) add(s.player, 'energy', -RATES.energyMove * dt);
}
export const swimmerNear = s => s.twins.filter(c => c.swim && !c.swim.go && dist(c, s.player) < 2.6).sort((a, b) => dist(a, s.player) - dist(b, s.player))[0];
export function spray(s, c, rng = Math.random) { // salpicarla: se ríe y te contesta
  const p = s.player; p.face = { x: c.x - p.x, y: c.y - p.y }; c.face = { x: -p.face.x, y: -p.face.y }; cue(s, 'splash', c); s.puffs.push({ x: c.x, y: c.y, t: 0, wet: true }); c.swim.float = 1.2; c.swim.near += 1.5; add(c, 'fun', -8); delight(s, c, rng() < 0.6, 'got'); return `¡Salpicaste a ${c.name}!`;
}
