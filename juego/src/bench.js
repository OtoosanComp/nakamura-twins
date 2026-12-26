// La banca: dos lugares. Otoosan se sienta a descansar y alguien de la familia puede acomodarse a su lado. Sin nada de pantalla.
import { RATES } from './config.js';
import { dist, alongX, isFree, walled } from './world.js';
import { isChild, shownFamily, readyBuilds, near, add, addBond, willHelp, isBedtime, cue } from './camp.js';
import { delight } from './bond.js';
import { loveTimes } from './calendar.js';

const APART = 0.52, ASIDE = 0.85, AWAY = ['explore', 'observe', 'play', 'otoosan', 'sister', 'rest']; // medio espacio entre los dos lugares, a cuánto se paran para sentarse y lo que dejan de hacer por venir
export const seatOf = (b, i) => { const k = i ? APART : -APART; return alongX(b) ? { x: b.x + k, y: b.y } : { x: b.x, y: b.y + k }; };
function standBy(s, b, i) { // enfrente del lugar o, si hay algo, por detrás
  const q = seatOf(b, i), x = alongX(b); for (const k of [ASIDE, -ASIDE]) { const at = { x: q.x + (x ? 0 : k), y: q.y + (x ? k : 0) }; if (isFree(s, at.x, at.y) && !walled(s, at, b)) return at; } return null;
}
const sits = (c, b) => c.act?.kind === 'bench' && c.act.bench === b; // ya está sentada o viene para acá
const freeSeats = (s, b, coming) => [0, 1].filter(i => !(s.player.seat?.b === b && s.player.seat.i === i) && !shownFamily(s).some(c => sits(c, b) && c.act.seat === i && (coming || c.act.there)));
export const hasSeat = (s, b) => freeSeats(s, b).length > 0;

export function sitDown(s, b) {
  const p = s.player, i = freeSeats(s, b).sort((a, c) => dist(seatOf(b, a), p) - dist(seatOf(b, c), p))[0]; if (i === undefined) return 'La banca está llena.';
  for (const c of shownFamily(s)) if (sits(c, b) && c.act.seat === i) { c.act = null; c.route = null; } // venía para acá: que busque otro lugar
  p.seat = { b, i, t: 0, near: 0 }; p.idle = 0; cue(s, 'place', b);
  if (!isBedtime(s)) { const c = near(shownFamily(s).filter(c => dist(c, p) < 12 && willHelp(c) && !c.task && !c.carry && !c.swim && c.needs.thirst < 60 && c.needs.hunger < 60 && (!c.act || AWAY.includes(c.act.kind))), p), a = c && benchAct(s, c, Math.random, b); if (a) { c.act = a; c.route = null; } }
  return 'Te sentaste a descansar. Muévete para levantarte.';
}
export function benchAct(s, c, rng = Math.random, only) { // ir a sentarse: de preferencia, junto a Otoosan
  const all = only ? [only] : readyBuilds(s, 'bench').filter(b => dist(b, c) < 14 && freeSeats(s, b, true).length), b = all.find(b => s.player.seat?.b === b) || near(all, c); if (!b) return null;
  for (const seat of freeSeats(s, b, true)) { const at = standBy(s, b, seat); if (at) return { kind: 'bench', bench: b, seat, ...at, reach: 0.5, time: 16 + rng() * 16 }; } return null;
}
export const companion = s => (s.player.seat ? shownFamily(s).find(c => sits(c, s.player.seat.b) && c.act.there) : null) || null;
export function updateSeat(s, dt) {
  const p = s.player, v = p.seat; if (!v) return; if (!s.structures.includes(v.b) || s.duo || s.play || s.scene || p.bed || p.swim) { p.seat = null; return; }
  v.t += dt; add(p, 'energy', RATES.rest * 0.4 * dt); const c = companion(s); if (!c) return; add(c, 'social', -1.6 * dt); c.act.time = Math.max(c.act.time, 1); v.near += dt; // mientras estés tú, se queda
  if (v.near > 3 && !v.told) { v.told = true; delight(s, c, !isChild(c) && c.bond >= 60); if (!c.today.bench) { c.today.bench = 1; addBond(c, 2 * loveTimes(s, c)); } }
}
