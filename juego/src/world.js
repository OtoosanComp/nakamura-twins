// Geometría del mundo: río, obstáculos y movimiento con colisiones. Sin nada de pantalla.
import { MAP, HW, HH, SOLID, BODY, RIVER_HALF, AMOUNT } from './config.js';

export const RIVER = Array.from({ length: MAP }, (_, i) => ({ x: 6 + i * 0.65, y: 37 + Math.sin(i * 0.22) * 2.4 }));

export function nearestRiver(x, y) {
  let best = { x: 0, y: 0, d: Infinity };
  for (let i = 1; i < RIVER.length; i++) {
    const a = RIVER[i - 1], b = RIVER[i], vx = b.x - a.x, vy = b.y - a.y;
    const k = Math.max(0, Math.min(1, ((x - a.x) * vx + (y - a.y) * vy) / (vx * vx + vy * vy)));
    const px = a.x + vx * k, py = a.y + vy * k, d = Math.hypot(x - px, y - py);
    if (d < best.d) best = { x: px, y: py, d };
  }
  return best;
}

// Mismo mapa que la 0.2 (misma semilla), sin los recursos que caían dentro del río o sobre el punto de inicio.
export function seedResources() {
  const out = []; let seed = 91827;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 170; i++) {
    const x = 2 + rnd() * (MAP - 4), y = 2 + rnd() * (MAP - 4), r = rnd();
    const type = r < 0.42 ? 'tree' : r < 0.63 ? 'stone' : r < 0.83 ? 'berry' : 'grass';
    if (nearestRiver(x, y).d < 1.2 || Math.hypot(x - 24, y - 24) < 1.2) continue;
    out.push({ id: 'r' + i, x, y, type, amount: AMOUNT[type], max: AMOUNT[type] });
  }
  return out;
}

const resourceRadius = r => (r.type === 'berry' || r.amount > 0 ? SOLID[r.type] || 0 : 0);

function* solidsNear(s, x, y, reach) {
  for (const list of [s.resources, s.structures]) for (const o of list) {
    if (Math.abs(o.x - x) > reach + 1 || Math.abs(o.y - y) > reach + 1) continue;
    const r = list === s.resources ? resourceRadius(o) : SOLID[o.type] || 0;
    if (r) yield { x: o.x, y: o.y, r };
  }
}

export function isFree(s, x, y, r = BODY) {
  if (x < 1 || y < 1 || x > MAP - 1 || y > MAP - 1) return false;
  if (nearestRiver(x, y).d < RIVER_HALF + r - 0.005) return false;
  for (const o of solidsNear(s, x, y, r)) if (Math.hypot(o.x - x, o.y - y) < o.r + r - 0.005) return false;
  return true;
}

// Mueve y desliza alrededor de los obstáculos. Devuelve la distancia recorrida de verdad.
export function walk(s, c, dx, dy, dist) {
  const x0 = c.x, y0 = c.y, steps = Math.max(1, Math.ceil(dist / 0.2));
  for (let n = 0; n < steps; n++) {
    let x = c.x + dx * dist / steps, y = c.y + dy * dist / steps;
    const push = (ox, oy, min) => {
      const vx = x - ox, vy = y - oy, d = Math.hypot(vx, vy);
      if (d >= min) return;
      if (d < 1e-6) { x = ox + min; return; }
      x = ox + vx / d * min; y = oy + vy / d * min;
    };
    for (let k = 0; k < 3; k++) {
      for (const o of solidsNear(s, x, y, BODY)) push(o.x, o.y, o.r + BODY);
      const w = nearestRiver(x, y); push(w.x, w.y, RIVER_HALF + BODY);
      x = Math.max(1, Math.min(MAP - 1, x)); y = Math.max(1, Math.min(MAP - 1, y));
    }
    if (!isFree(s, x, y)) break;
    c.x = x; c.y = y;
  }
  return Math.hypot(c.x - x0, c.y - y0);
}

// Punto libre más cercano: para colocar construcciones y para sacar a alguien de un obstáculo.
export function freeSpot(s, x, y, r = BODY, avoid = []) {
  for (let d = 0; d <= 6; d += 0.25) for (let a = 0; a < (d ? 16 : 1); a++) {
    const px = x + Math.cos(a * Math.PI / 8) * d, py = y + Math.sin(a * Math.PI / 8) * d;
    if (isFree(s, px, py, r) && avoid.every(c => Math.hypot(c.x - px, c.y - py) > r + BODY + 0.1)) return { x: px, y: py };
  }
  return null;
}

export const toScreen = (x, y) => ({ x: (x - y) * HW, y: (x + y) * HH });

// Dirección del joystick (pantalla) -> dirección en el mundo, para que "arriba" sea arriba.
export function screenToWorldDir(sx, sy) {
  const m = Math.min(1, Math.hypot(sx, sy));
  if (m < 0.08) return { x: 0, y: 0, m: 0 };
  const x = sx / HW + sy / HH, y = sy / HH - sx / HW, l = Math.hypot(x, y);
  return { x: x / l, y: y / l, m };
}
