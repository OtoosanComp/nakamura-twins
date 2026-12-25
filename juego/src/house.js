// Las casas vistas por dentro: qué losetas forman cada cuarto, qué cuartos forman una casa y qué se abre al entrar. Sin nada de pantalla.
import { digest, alongX, tileKey } from './world.js';

const WALLING = ['wall', 'window', 'door'];
// Cuartos: losetas de piso unidas sin pared ni entrada de por medio. Devuelve loseta -> número de cuarto.
export function roomsOf(s) {
  const d = digest(s); if (d.rooms) return d.rooms;
  const floor = new Set(), wall = new Set(), room = new Map(); let id = 0;
  for (const b of s.structures) if (!b.plan) { if (b.type === 'floor') floor.add(tileKey(b.x, b.y)); else if (WALLING.includes(b.type)) wall.add(b.x + ',' + b.y); }
  for (const t of floor) if (!room.has(t)) {
    id++; const stack = [t]; room.set(t, id);
    while (stack.length) { const k = stack.pop(), i = Math.floor(k / 1000), j = k % 1000; for (const [n, e] of [[k + 1000, `${i + 1},${j + 0.5}`], [k - 1000, `${i},${j + 0.5}`], [k + 1, `${i + 0.5},${j + 1}`], [k - 1, `${i + 0.5},${j}`]]) if (floor.has(n) && !room.has(n) && !wall.has(e)) { room.set(n, id); stack.push(n); } }
  }
  d.rooms = room; return room;
}
export const roomBehind = (room, b) => (alongX(b) ? room.get(tileKey(b.x, b.y - 0.5)) : room.get(tileKey(b.x - 0.5, b.y))); // cuarto que una pared tapa
export const roomBefore = (room, b) => room.get(tileKey(b.x, b.y));
export const roomsUnder = (room, b) => [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]].map(([i, j]) => room.get(tileKey(b.x + i, b.y + j))); // cuartos bajo un techo

// Los cuartos que se abren al estar en ese punto: toda la casa si hay techo encima; si es un patio o un piso suelto, solo ese; afuera, ninguno.
export function openRooms(s, at) {
  const d = digest(s), room = roomsOf(s), here = room.get(tileKey(at.x, at.y)), known = d.open ||= new Map(); if (known.has(here)) return known.get(here);
  const all = new Set(here === undefined ? [] : [here]), joined = d.joined ||= pairs(room), covered = d.coveredRooms ||= new Set(s.structures.filter(b => b.type === 'roof' && !b.plan).flatMap(b => roomsUnder(room, b)));
  if (covered.has(here)) for (const a of all) for (const b of joined.get(a) || []) all.add(b); // el conjunto crece mientras se recorre
  known.set(here, all); return all;
}
function pairs(room) { // qué cuartos están pegados
  const m = new Map(), join = (a, b) => { if (!m.has(a)) m.set(a, new Set()); m.get(a).add(b); };
  for (const [k, a] of room) for (const n of [k + 1000, k + 1]) { const b = room.get(n); if (b !== undefined && b !== a) { join(a, b); join(b, a); } } return m;
}
