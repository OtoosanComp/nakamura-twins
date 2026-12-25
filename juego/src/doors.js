// Puertas de las casas y de las cercas: se abren solas cuando alguien se acerca y se cierran cuando ya pasó. A los animales sueltos los detienen (world.js).
import { digest, alongX } from './world.js';
import { cue, shownFamily } from './camp.js';

const TURN = 4.5, LINGER = 0.45; // vueltas por segundo de la hoja y cuánto espera antes de cerrarse
export const isDoor = b => (b.type === 'door' || b.type === 'gate') && !b.plan;
export function doorsOf(s) { // hinge: de qué lado van las bisagras. Dos hojas juntas se abren hacia afuera, como un portón
  const d = digest(s); if (d.doors) return d.doors;
  const list = s.structures.filter(isDoor), at = new Set(list.map(b => `${alongX(b)},${b.x},${b.y}`)), next = (b, k) => at.has(`${alongX(b)},${b.x + (alongX(b) ? k : 0)},${b.y + (alongX(b) ? 0 : k)}`);
  return d.doors = list.map(b => ({ b, hinge: next(b, -1) && !next(b, 1) ? 1 : -1 }));
}
export const doorState = (s, b) => s.doors.get(b);
export function updateDoors(s, dt) {
  const list = doorsOf(s); if (!list.length) { if (s.doors.size) s.doors.clear(); return; }
  const who = [s.player, ...shownFamily(s), ...s.animals.filter(a => a.follow)]; if (s.doors.size > list.length) for (const b of s.doors.keys()) if (!list.some(o => o.b === b)) s.doors.delete(b);
  for (const { b } of list) {
    const x = alongX(b), off = c => (x ? c.y - b.y : c.x - b.x), by = who.find(c => Math.abs(x ? c.x - b.x : c.y - b.y) < 0.8 && Math.abs(off(c)) < (c.moving ? 1.2 : 0.45)); // quien solo está parado cerca no la deja abierta
    let d = s.doors.get(b); if (!d) { if (!by) continue; s.doors.set(b, d = { k: 0, side: 1, hold: 0 }); }
    if (by) { if (d.k === 0) { d.side = off(by) > 0 ? -1 : 1; cue(s, 'doorOpen', b); } d.hold = LINGER; } else d.hold -= dt; // la hoja se va para el otro lado de quien llega
    if (d.hold > 0) d.k = Math.min(1, d.k + TURN * dt); else if (d.k > 0) { d.k = Math.max(0, d.k - TURN * 0.7 * dt); if (d.k === 0) cue(s, 'doorShut', b); }
  }
}
