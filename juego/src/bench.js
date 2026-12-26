// Bancas, hamacas y el kotatsu: dos lugares cada uno. Otoosan se sienta a descansar y alguien de la familia puede acomodarse a su lado. Sin nada de pantalla.
import { RATES } from './config.js';
import { dist, alongX, isFree, walled } from './world.js';
import { isChild, shownFamily, readyBuilds, near, add, addBond, willHelp, isBedtime, cue } from './camp.js';
import { delight } from './bond.js';
import { loveTimes, seasonOf } from './calendar.js';

// apart: medio espacio entre los dos lugares. rest: qué tanto se descansa, comparado con dormir. tall: a qué altura queda sentada, en pantalla. warm: en invierno une más.
export const SEATS = { bench: { apart: 0.52, rest: 0.4, tall: 15, sit: 'Sentarse', full: 'La banca está llena.', on: 'Sentada en la banca' }, hammock: { apart: 0.44, rest: 0.85, tall: 9, sit: 'Mecerse', full: 'Ya no cabe nadie más.', on: 'Se mece en la hamaca' }, kotatsu: { rest: 0.6, tall: 0, warm: true, sit: 'Meterse', full: 'Ya no cabe nadie más.', on: 'Calientita en el kotatsu' } };
const ASIDE = 0.85, AWAY = ['explore', 'observe', 'play', 'otoosan', 'sister', 'rest']; // a cuánto se paran para sentarse y lo que dejan de hacer por venir
export const seatOf = (b, i) => { if (b.type === 'kotatsu') return i ? { x: b.x + 0.1, y: b.y - 1.02 } : { x: b.x - 1.02, y: b.y + 0.1 }; const { apart } = SEATS[b.type], k = i ? apart : -apart; return alongX(b) ? { x: b.x + k, y: b.y } : { x: b.x, y: b.y + k }; };
function standBy(s, b, i) { // enfrente del lugar o, si hay algo, por detrás
  const q = seatOf(b, i), x = alongX(b); if (b.type === 'kotatsu') { for (const k of [1.35, 1.7]) { const at = i ? { x: b.x, y: b.y - k } : { x: b.x - k, y: b.y }; if (isFree(s, at.x, at.y) && !walled(s, at, b)) return at; } return null; } for (const k of [ASIDE, -ASIDE]) { const at = { x: q.x + (x ? 0 : k), y: q.y + (x ? k : 0) }; if (isFree(s, at.x, at.y) && !walled(s, at, b)) return at; } return null;
}
const sits = (c, b) => c.act?.kind === 'bench' && c.act.bench === b; // ya está sentada o viene para acá
const freeSeats = (s, b, coming) => [0, 1].filter(i => !(s.player.seat?.b === b && s.player.seat.i === i) && !shownFamily(s).some(c => sits(c, b) && c.act.seat === i && (coming || c.act.there)));
export const hasSeat = (s, b) => freeSeats(s, b).length > 0;

export function sitDown(s, b) {
  const p = s.player, i = freeSeats(s, b).sort((a, c) => dist(seatOf(b, a), p) - dist(seatOf(b, c), p))[0]; if (i === undefined) return SEATS[b.type].full;
  for (const c of shownFamily(s)) if (sits(c, b) && c.act.seat === i) { c.act = null; c.route = null; } // venía para acá: que busque otro lugar
  p.seat = { b, i, t: 0, near: 0 }; p.idle = 0; cue(s, 'place', b);
  if (!isBedtime(s)) { const c = near(shownFamily(s).filter(c => dist(c, p) < 12 && willHelp(c) && !c.task && !c.carry && !c.swim && c.needs.thirst < 60 && c.needs.hunger < 60 && (!c.act || AWAY.includes(c.act.kind))), p), a = c && benchAct(s, c, Math.random, b); if (a) { c.act = a; c.route = null; } }
  return `${{ hammock: 'Te meces en la hamaca.', kotatsu: '¡Qué calorcito! Nadie se quiere salir de aquí.' }[b.type] || 'Te sentaste a descansar.'} Muévete para levantarte.`;
}
export function benchAct(s, c, rng = Math.random, only) { // ir a sentarse: de preferencia, junto a Otoosan
  const all = only ? [only] : readyBuilds(s, ...Object.keys(SEATS)).filter(b => dist(b, c) < 14 && freeSeats(s, b, true).length), b = all.find(b => s.player.seat?.b === b) || near(all, c); if (!b) return null;
  for (const seat of freeSeats(s, b, true)) { const at = standBy(s, b, seat); if (at) return { kind: 'bench', bench: b, seat, ...at, reach: 0.5, time: 16 + rng() * 16 }; } return null;
}
export const companion = s => (s.player.seat ? shownFamily(s).find(c => sits(c, s.player.seat.b) && c.act.there) : null) || null;
export function updateSeat(s, dt) {
  const p = s.player, v = p.seat; if (!v) return; if (!s.structures.includes(v.b) || s.duo || s.play || s.scene || p.bed || p.swim) { p.seat = null; return; }
  v.t += dt; add(p, 'energy', RATES.rest * SEATS[v.b.type].rest * dt); const c = companion(s); if (!c) return; add(c, 'social', -1.6 * dt); c.act.time = Math.max(c.act.time, 1); v.near += dt; // mientras estés tú, se queda
  if (v.near > 3 && !v.told) { v.told = true; delight(s, c, !isChild(c) && c.bond >= 60); if (!c.today.bench) { c.today.bench = 1; addBond(c, (SEATS[v.b.type].warm && seasonOf(s.day).id === 'winter' ? 5 : v.b.type === 'bench' ? 2 : 3) * loveTimes(s, c)); } }
}
