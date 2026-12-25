// Adornos del bosque: no estorban ni se recogen. Se calculan una vez a partir del mapa.
import { MAP, HOME } from './config.js';
import { hash, noise, waterAt, trailDistance, fordAt, RIVER, LANDMARKS, resourcesNear } from './world.js';

// flat: se pinta en el suelo. tall: puede tapar a un personaje. edge: bosque impenetrable alrededor del mapa.
export function makeScenery(s) {
  const flat = [], tall = [], edge = [];
  for (let j = 0; j < MAP; j++) for (let i = 0; i < MAP; i++) {
    const u = hash(i, j, 20), x = i + hash(i, j, 21), y = j + hash(i, j, 22), v = hash(i, j, 23);
    if (u > 0.3 || waterAt(x, y).edge < 0.7 || LANDMARKS.some(l => Math.hypot(l.x - x, l.y - y) < 2.6)) continue;
    let busy = false; for (const r of resourcesNear(s, x, y, 1)) if (Math.hypot(r.x - x, r.y - y) < 0.75) { busy = true; break; }
    if (busy) continue;
    const forest = noise(x / 11, y / 11, 3), trail = trailDistance(x, y) < 1.1;
    if (trail) { if (u < 0.05) flat.push({ x, y, name: 'rock2', size: 0.3 }); continue; }
    if (u < 0.1) flat.push({ x, y, name: ['grass0', 'grass2'][v < 0.5 ? 0 : 1], size: 0.5 + v * 0.3, alpha: 0.8 });
    else if (forest < 0.45 && u < 0.2) flat.push({ x, y, name: 'flower' + Math.floor(noise(x / 5, y / 5, 9) * 3.99), size: 0.8 + v * 0.3 });
    else if (forest > 0.5 && u < 0.14) flat.push({ x, y, name: 'shroom' + Math.floor(v * 3), size: 0.9 });
    else if (forest > 0.4 && u < 0.24 && Math.hypot(x - HOME.x, y - HOME.y) > 6) tall.push({ x, y, name: v < 0.6 ? 'fern' : 'leaf' });
  }
  RIVER.forEach((p, i) => { // orillas: piedras y juncos
    const q = RIVER[i + 1]; if (!q || p.x > MAP + 6) return;
    const l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    for (const k of [-1, 1]) {
      const r = hash(i, k, 30), off = p.w + 0.1 + hash(i, k, 31) * 0.35, x = p.x - (q.y - p.y) / l * off * k, y = p.y + (q.x - p.x) / l * off * k;
      if (i < 3 || fordAt(x, y) || waterAt(x, y).edge < 0) continue;
      if (r < 0.4) flat.push({ x, y, name: ['rock2', 'rock0', 'step1'][Math.floor(r * 7.4)], size: 0.45 + hash(i, k, 32) * 0.35 }); else if (r < 0.62) tall.push({ x, y, name: 'reeds', size: 0.8 + r * 0.3 });
    }
  });
  for (let j = -9; j < MAP + 9; j++) for (let i = -9; i < MAP + 9; i++) {
    const out = Math.max(-i, -j, i - MAP + 1, j - MAP + 1); if (out < 0) continue;
    if (hash(i, j, 42) > 0.42) continue;
    const x = i + hash(i, j, 40), y = j + hash(i, j, 41); if (waterAt(x, y).edge > 0.8) edge.push({ x, y, name: ['oak0', 'oak1', 'pine0', 'pine1'][Math.floor(noise(x / 9, y / 9, 7) * 2) * 2 + (hash(i, j, 43) < 0.5 ? 0 : 1)] });
  }
  flat.sort((a, b) => a.x + a.y - b.x - b.y);
  return { flat, tall: [...tall, ...edge] };
}
