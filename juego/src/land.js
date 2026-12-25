// La forma del terreno: por dónde van el río, los lagos, los vados y los senderos, y dónde empieza la familia. Son solo datos; world.js los usa.
// Con la misma semilla y tamaño siempre sale igual. Si cambias algo de randomLand, a las partidas guardadas les cambia el terreno.
export const CLASSIC = { seed: 0, size: 96 }; // el de todas las partidas hasta la 0.11
export const BIG = 240;                       // lado de los terrenos nuevos: 2,5 veces el clásico
export const newWorld = (rng = Math.random) => ({ seed: 1 + Math.floor(rng() * 2147483646), size: BIG });

// Curva suave por una lista de puntos [x, y, ancho].
function curve(points, steps) {
  const out = [], at = i => points[Math.max(0, Math.min(points.length - 1, i))];
  for (let i = 0; i < points.length - 1; i++) for (let n = 0; n < steps; n++) {
    const t = n / steps, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const f = k => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t);
    out.push({ x: f(0), y: f(1), w: b[2] + (c[2] - b[2]) * t });
  }
  const e = at(points.length - 1); out.push({ x: e[0], y: e[1], w: e[2] });
  return out;
}
// Punto más cercano de una línea quebrada; w es el ancho ahí.
export function nearestOn(line, x, y) {
  let best = { x: 0, y: 0, d: Infinity, w: 0, i: 0 };
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], vx = b.x - a.x, vy = b.y - a.y;
    const k = Math.max(0, Math.min(1, ((x - a.x) * vx + (y - a.y) * vy) / (vx * vx + vy * vy || 1)));
    const px = a.x + vx * k, py = a.y + vy * k, d = Math.hypot(x - px, y - py);
    if (d < best.d) best = { x: px, y: py, d, w: a.w + (b.w - a.w) * k, i };
  }
  return best;
}
// Paso de piedras de orilla a orilla, derecho a través del río.
function fordOn(river, x, y) {
  const n = nearestOn(river, x, y), a = river[n.i - 1], b = river[n.i], l = Math.hypot(b.x - a.x, b.y - a.y), r = (n.w + 1) / l, dx = (b.y - a.y) * r, dy = (a.x - b.x) * r;
  return { x: n.x, y: n.y, line: [{ x: n.x + dx, y: n.y + dy }, { x: n.x - dx, y: n.y - dy }] }; // line[0] es la orilla del campamento
}

// ---------- Terreno clásico ----------
export function classicLand() {
  const LANDMARKS = [
    { type: 'waterfall', name: 'La cascada', x: 18.5, y: 24, visit: { x: 22, y: 20.8 } },
    { type: 'giant', name: 'El Gran Roble', x: 81, y: 20, visit: { x: 79, y: 22 } },
  ];
  const river = curve([[19.4, 24, 1.5], [24, 24.6, 1.2], [29, 31, 1], [33, 42, 1.1], [37, 54, 1], [48, 61, 1.5], [60, 60.5, 1], [70, 64, 1.1], [80, 77, 3.4], [88, 84, 1.4], [108, 98, 1.6]], 12);
  const FORDS = [[34.5, 47], [54, 61], [73, 67]].map(([x, y]) => fordOn(river, x, y));
  // Senderos rectos de dos losetas de ancho, sobre la cuadrícula. Llegan a los vados y a todos los lugares, y dejan libre el claro para construir.
  const TRAILS = [
    [[42, 47], [37, 47]], [[32, 47], [22, 47], [22, 60], [14, 60]],
    [[54, 54], [54, 58.5]], [[54, 63.5], [54, 74], [44, 74], [44, 86]],
    [[46, 41], [46, 31], [34, 31], [34, 21], [24, 21]],
    [[56, 45], [68, 45], [68, 33], [79, 33], [79, 24]],
    [[68, 45], [68, 54], [76, 54], [76, 64.5]], [[76, 54], [84, 54], [84, 70]],
    [[70, 70], [70, 74], [54, 74]], [[70, 74], [70, 86]],
  ].map(l => l.map(([x, y]) => ({ x, y, w: 0 })));
  // Por dónde iban los senderos hasta la 0.8: ahí sigue sin haber árboles, para que en las partidas guardadas no aparezca ninguno donde ya construiste.
  const oldTrails = [
    [[48, 48], [51, 54], [53.67, 58.75], [54.33, 63.21], [56, 70], [49, 80], [38, 86]], [[48, 48], [42, 48], [36.29, 46.6], [32.27, 47.5], [24, 54], [15, 66]],
    [[48, 48], [43, 40], [35, 28], [27, 21], [22, 20.5]], [[48, 48], [57, 45], [68, 37], [76, 27], [79, 22.5]], [[57, 45], [67, 52], [70.67, 68.78], [75.03, 65.45], [68, 80]],
  ].map(t => curve(t.map(p => [...p, 0]), 8));
  return { home: { x: 48, y: 48 }, RIVERS: [river], FORDS, TRAILS, TRAIL_MAP: trailPieces(TRAILS), LANDMARKS, oldTrails, LAKES: [{ name: 'El lago', x: 80, y: 77 }],
    SIGHTS: [...LANDMARKS.map(l => ({ name: l.name, ...l.visit })), { name: 'El lago', x: 84, y: 71.5 }, { name: 'El vado', ...FORDS[1].line[0] }] };
}
// Piezas de los senderos: cada esquina o cruce según sus ramas (arriba, derecha, abajo, izquierda) y los tramos rectos entre ellas.
function trailPieces(trails) {
  const arms = new Map(), at = p => { const k = p.x + ',' + p.y; if (!arms.has(k)) arms.set(k, { ...p, on: [false, false, false, false] }); return arms.get(k); };
  for (const l of trails) for (let i = 1; i < l.length; i++) { const a = l[i - 1], b = l[i], side = a.x === b.x ? (b.y > a.y ? 2 : 0) : b.x > a.x ? 1 : 3; at(a).on[side] = at(b).on[(side + 2) % 4] = true; }
  const knots = [...arms.values()], runs = [];
  for (const l of trails) for (let i = 1; i < l.length; i++) { // un cruce a media recta la parte en dos
    const a = l[i - 1], b = l[i], along = k => (a.x === b.x ? k.x === a.x && (k.y - a.y) * (k.y - b.y) < 0 : k.y === a.y && (k.x - a.x) * (k.x - b.x) < 0), mid = knots.filter(along);
    for (const k of mid) { if (a.x === b.x) k.on[0] = k.on[2] = true; else k.on[1] = k.on[3] = true; }
    const stops = [at(a), ...mid, at(b)].sort((p, q) => p.x - q.x || p.y - q.y); for (let n = 1; n < stops.length; n++) runs.push([stops[n - 1], stops[n]]);
  }
  return { knots, runs };
}

// ---------- Terreno al azar ----------
const dice = seed => { let a = seed | 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
export function randomLand(seed, size) {
  for (let n = 0; n < 400; n++) { const land = tryLand(dice(seed + n * 7919), size); if (land) { land.tries = n + 1; return land; } }
  throw new Error('Sin terreno para la semilla ' + seed);
}
// El ancho del agua cambia poco a poco, para que las orillas queden redondas y se puedan caminar.
function soften(line) {
  const limit = (p, q) => { p.w = Math.min(p.w, q.w + 0.8 * Math.hypot(p.x - q.x, p.y - q.y)); };
  for (let i = 1; i < line.length; i++) limit(line[i], line[i - 1]); for (let i = line.length - 2; i >= 0; i--) limit(line[i], line[i + 1]);
  return line;
}
function tryLand(r, size) {
  const between = (a, b) => a + r() * (b - a), waves = [r() * 7, r() * 7, r() * 7, r() * 7], ripple = v => 1 + 0.11 * Math.sin(v * 0.34 + waves[2]) + 0.06 * Math.sin(v * 0.8 + waves[3]);
  // Río: nace en la cascada, siempre hacia la derecha porque así es su dibujo, y sale por abajo o por la derecha del mapa.
  const down = r() < 0.5, along = between(0.1, 0.7) * size, deep = between(0.08, 0.3) * size, x0 = Math.round(down ? along : deep), y0 = Math.round(down ? deep : along), exit = between(0.18, 0.88) * size;
  const Q = [x0 + 12, y0 + 5], E = down ? [exit, size + 14] : [size + 14, exit], len = Math.hypot(E[0] - Q[0], E[1] - Q[1]), n = Math.round(len / 16), nx = -(E[1] - Q[1]) / len, ny = (E[0] - Q[0]) / len, turns = [between(0.8, 1.5), between(2.2, 3.4)];
  const points = [[x0 + 0.9, y0, 1.5], [x0 + 5.5, y0 + 0.6, 1.2], [...Q, 1.1]], keep = v => Math.max(14, Math.min(size - 14, v));
  for (let i = 1; i <= n; i++) {
    const t = i / n, off = Math.min(1, t * 4, (1 - t) * 4) * len * (0.09 * Math.sin(turns[0] * 6.283 * t + waves[0]) + 0.03 * Math.sin(turns[1] * 6.283 * t + waves[1])), x = Q[0] + (E[0] - Q[0]) * t + nx * off, y = Q[1] + (E[1] - Q[1]) * t + ny * off;
    points.push([i === n ? x : down ? keep(x) : x, i === n ? y : down ? y : keep(y), between(1, 1.4)]);
  }
  const river = curve(points, 12); let run = 0; river.forEach((p, i) => { if (i) run += Math.hypot(p.x - river[i - 1].x, p.y - river[i - 1].y); p.s = run; });
  // Dos lagos en el camino del río y hasta dos lagunas aparte.
  const LAKES = [], big = between(8.5, 11.5), small = between(5.5, 8), s1 = run * between(0.25, 0.72), s2 = run * between(0.15, 0.85); if (Math.abs(s1 - s2) < (big + small) * 2.6) return null;
  for (const [name, wide, s] of [['El lago', big, s1], ['El lago chico', small, s2]]) {
    const c = river.find(p => p.s >= s); if (Math.min(c.x, c.y, size - c.x, size - c.y) < wide + 9 || Math.hypot(c.x - x0, c.y - y0) < wide * 2 + 14) return null; LAKES.push({ name, x: c.x, y: c.y, wide });
    for (const p of river) { const u = (p.s - s) / (wide * 2); if (Math.abs(u) < 1) p.w += (wide * ripple(p.s) - p.w) * (0.5 + 0.5 * Math.cos(Math.PI * u)); }
  }
  const RIVERS = [soften(river)], widest = (x, y) => { let e = Infinity, w = 0; for (const l of RIVERS) for (const p of l) { const d = Math.hypot(x - p.x, y - p.y) - p.w; if (d < e) { e = d; w = p.w; } } return w; }, shore = (x, y) => { let e = Infinity; for (const l of RIVERS) for (const p of l) { const dx = x - p.x, dy = y - p.y, d = Math.sqrt(dx * dx + dy * dy) - p.w; if (d < e) e = d; } return e; };
  for (const [name, lo, hi] of [['La laguna', 6.5, 9.5], ['La poza', 4.5, 6.5]]) for (let k = 0; k < 40; k++) {
    const wide = between(lo, hi), half = wide * between(0.5, 1), a = r() * Math.PI, bend = between(-0.4, 0.4) * wide, m = wide * 1.7 + 12, x = between(m, size - m), y = between(m, size - m); if (shore(x, y) < wide * 1.8 + 12) continue;
    const pond = []; for (let i = -7; i <= 7; i++) { const u = i / 7, o = bend * (1 - u * u); pond.push({ x: x + Math.cos(a) * half * u - Math.sin(a) * o, y: y + Math.sin(a) * half * u + Math.cos(a) * o, w: wide * Math.sqrt(1 - u * u * 0.6) * ripple(u * half + k) }); }
    pond.round = true; RIVERS.push(soften(pond)); LAKES.push({ name, x: pond[7].x, y: pond[7].y, wide }); break; // round: tiene orilla por los dos extremos
  }
  const LANDMARKS = [{ type: 'waterfall', name: 'La cascada', x: x0, y: y0, visit: { x: x0 + 3.5, y: y0 - 3.2 } }];
  for (const name of ['El Gran Roble', 'El Roble Viejo']) for (let k = 0; k < 200; k++) {
    const x = Math.round(between(16, size - 16)), y = Math.round(between(16, size - 16)); if (shore(x, y) < 9 || LANDMARKS.some(l => Math.hypot(l.x - x, l.y - y) < size * 0.3)) continue;
    LANDMARKS.push({ type: 'giant', name, x, y, visit: { x: x - 2, y: y + 2 } }); break;
  }
  // La familia empieza en cualquier parte, con agua a unos pasos.
  let home = null; for (let k = 0; k < 3000 && !home; k++) { const x = Math.round(between(24, size - 24)), y = Math.round(between(24, size - 24)), e = shore(x, y); if (e > 11 && e < 18 && LANDMARKS.every(l => Math.hypot(l.x - x, l.y - y) > 18)) home = { x, y }; }
  if (!home) return null;
  const net = trailNet(r, size, home, river, shore, widest, LANDMARKS, LAKES); if (!net) return null;
  return { home, RIVERS, LANDMARKS, LAKES, ...net, SIGHTS: [...LANDMARKS.map(l => ({ name: l.name, ...l.visit })), ...LAKES.map(l => ({ name: l.name, ...l.visit })), { name: 'El vado', ...net.FORDS[0].line[0] }] };
}

// Senderos: caminos cortos sobre una cuadrícula de STEP losetas, desde el claro hasta cada lugar. Los nuevos aprovechan los que ya hay y cruzan el río solo donde es angosto.
const STEP = 6;
function trailNet(r, size, home, river, shore, widest, landmarks, lakes) {
  const ox = home.x % STEP, oy = home.y % STEP, cols = Math.floor((size - ox) / STEP) + 1, rows = Math.floor((size - oy) / STEP) + 1, X = k => ox + (k % cols) * STEP, Y = k => oy + Math.floor(k / cols) * STEP;
  const edge = new Float32Array((size + 1) * (size + 1)).fill(NaN), dry = (x, y) => { const k = y * (size + 1) + x; if (Number.isNaN(edge[k])) edge[k] = shore(x, y); return edge[k]; };
  const open = (x, y) => x >= 5 && y >= 5 && x <= size - 5 && y <= size - 5 && Math.hypot(x - home.x, y - home.y) > 7.5 && landmarks.every(l => Math.hypot(l.x - x, l.y - y) > (l.type === 'giant' ? 2.6 : 3.6));
  // Cada tramo entre dos nudos vecinos: 0 = no se puede, 1 = sendero, un vado = cruza el río. Se anota en el nudo de arriba o de la izquierda.
  const way = [], cost = [], used = new Set(), D = [-cols, 1, cols, -1];
  for (let k = 0; k < cols * rows; k++) for (const side of [0, 1]) { // 0: a la derecha, 1: abajo
    const x = X(k), y = Y(k), dx = side ? 0 : 1, dy = side ? 1 : 0, ex = x + dx * STEP, ey = y + dy * STEP; let v = 0, price = STEP * (0.7 + r() * 0.6);
    if (ex <= size && ey <= size && open(x, y) && open(ex, ey)) {
      const e = []; for (let i = 0; i <= STEP; i++) e.push(dry(x + dx * i, y + dy * i));
      const least = Math.min(...e); if (least > 0.8) { v = [1, 2, 3, 4, 5].every(i => open(x + dx * i, y + dy * i)) ? 1 : 0; if (least < 2) price += 5; } // pegado al agua, solo si hace falta
      else if (least < 0.3 && Math.min(e[0], e[STEP]) > 0.8) v = crossing(river, x, y, dx, dy) || 0;
    }
    way.push(v); cost.push(price);
  }
  const idOf = (k, d) => (d === 1 ? k * 2 : d === 2 ? k * 2 + 1 : d === 3 ? (k - 1) * 2 : (k - cols) * 2 + 1), exists = (k, d) => !((d === 1 && k % cols === cols - 1) || (d === 3 && k % cols === 0) || (d === 2 && k >= cols * (rows - 1)) || (d === 0 && k < cols));
  const net = new Set(); for (let k = 0; k < cols * rows; k++) { const d = Math.hypot(X(k) - home.x, Y(k) - home.y); if (d > 8 && d < 14 && dry(X(k), Y(k)) > 1.6 && open(X(k), Y(k))) net.add(k); } // las salidas del claro
  if (net.size < 5) return null;
  function link(goal) { // el camino más barato desde lo que ya hay hasta ese nudo
    if (net.has(goal)) return { cost: 0, make() {} }; const best = new Float32Array(cols * rows * 4).fill(Infinity), back = new Int32Array(cols * rows * 4).fill(-1), line = [];
    for (const k of net) for (let d = 0; d < 4; d++) { best[k * 4 + d] = 0; line.push(k * 4 + d); }
    for (let q = 0; q < line.length; q++) { const at = line[q], k = at >> 2, was = at & 3;
      for (let d = 0; d < 4; d++) { if (d === (was + 2) % 4 || !exists(k, d)) continue; const id = idOf(k, d), w = way[id]; if (!w) continue;
        const c = best[at] + (used.has(id) ? 1 : w === 1 ? cost[id] : 48) + (d === was ? 0 : 5), to = (k + D[d]) * 4 + d; if (c < best[to] - 1e-4) { best[to] = c; back[to] = at; line.push(to); } } }
    let end = -1; for (let d = 0; d < 4; d++) if (best[goal * 4 + d] < (end < 0 ? Infinity : best[end])) end = goal * 4 + d;
    return end < 0 ? null : { cost: best[end], make() { for (let at = end; at >= 0; at = back[at]) { net.add(at >> 2); if (back[at] >= 0) used.add(idOf(back[at] >> 2, at & 3)); } } };
  }
  const nodeNear = (x, y, far) => { let best = -1, d = far; for (let k = 0; k < cols * rows; k++) { const e = Math.hypot(X(k) - x, Y(k) - y); if (e < d && open(X(k), Y(k)) && dry(X(k), Y(k)) > 1.1 && [0, 1, 2, 3].some(v => exists(k, v) && way[idOf(k, v)] === 1)) { d = e; best = k; } } return best; };
  // Cada lago se visita por la orilla más cercana al claro que tenga por dónde llegar.
  for (const l of lakes) {
    const turn = Math.atan2(home.y - l.y, home.x - l.x);
    for (const a of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8]) { let d = l.wide * 0.5; const c = Math.cos(turn + a * Math.PI / 8), s = Math.sin(turn + a * Math.PI / 8); while (d < 40 && shore(l.x + c * d, l.y + s * d) < 1.3) d += 0.2; const x = l.x + c * d, y = l.y + s * d, k = shore(x, y) >= 1.3 && widest(x, y) > l.wide * 0.6 ? nodeNear(x, y, 6.5) : -1; if (k >= 0) { l.visit = { x, y }; l.node = k; break; } }
    if (!l.visit) return null;
  }
  const goals = [...landmarks.map(l => nodeNear(l.visit.x, l.visit.y, 7)), ...lakes.map(l => l.node)]; if (goals.includes(-1)) return null;
  const far = k => Math.hypot(X(k) - home.x, Y(k) - home.y); for (const k of goals.sort((a, b) => far(a) - far(b))) { const p = link(k); if (!p) return null; p.make(); }
  // Vados de sobra: que nunca haya que rodear demasiado río.
  const spots = way.map((v, id) => ({ v, id })).filter(o => o.v && o.v !== 1), made = () => spots.filter(o => used.has(o.id));
  for (const o of spots.sort((a, b) => a.v.s - b.v.s)) {
    if (made().some(m => Math.abs(m.v.s - o.v.s) < 38)) continue; const a = o.id >> 1, b = a + (o.id & 1 ? cols : 1), ways = [a, b].map(link), side = ways[0] && (!ways[1] || ways[0].cost <= ways[1].cost) ? 0 : 1; if (!ways[side]) continue;
    const end = side ? a : b, on = [0, 1, 2, 3].filter(d => exists(end, d) && way[idOf(end, d)] === 1); if (!on.length) continue; ways[side].make(); used.add(o.id); if (net.has(end)) continue; // del otro lado, el sendero sigue un poco
    const d = on[Math.floor(r() * on.length)]; used.add(idOf(end, d)); net.add(end).add(end + D[d]);
  }
  const FORDS = made().map(o => fordOn(river, o.v.x, o.v.y)).sort((a, b) => Math.hypot(a.x - home.x, a.y - home.y) - Math.hypot(b.x - home.x, b.y - home.y)); if (FORDS.length < 3) return null;
  for (const f of FORDS) f.line.sort((a, b) => Math.hypot(a.x - home.x, a.y - home.y) - Math.hypot(b.x - home.x, b.y - home.y));
  // De tramos sueltos a rectas largas.
  const TRAILS = [], has = id => used.has(id) && way[id] === 1;
  for (const [side, d] of [[0, 1], [1, cols]]) for (let k = 0; k < cols * rows; k++) { if (!has(k * 2 + side) || (exists(k, side ? 0 : 3) && has((k - d) * 2 + side))) continue; let e = k; while (has(e * 2 + side) && exists(e, side ? 2 : 1)) e += d; TRAILS.push([{ x: X(k), y: Y(k), w: 0 }, { x: X(e), y: Y(e), w: 0 }]); }
  return { FORDS, TRAILS, TRAIL_MAP: trailPieces(TRAILS) };
}
// ¿Ese tramo cruza el río una sola vez, por lo angosto y casi derecho? Devuelve dónde.
function crossing(river, x, y, dx, dy) {
  let hit = null; const ex = x + dx * STEP, ey = y + dy * STEP;
  for (let i = 1; i < river.length; i++) {
    const a = river[i - 1], b = river[i]; if (Math.max(a.x, b.x) < x - 1 || Math.min(a.x, b.x) > ex + 1 || Math.max(a.y, b.y) < y - 1 || Math.min(a.y, b.y) > ey + 1) continue;
    const vx = b.x - a.x, vy = b.y - a.y, det = dx * vy - dy * vx; if (Math.abs(det) < 1e-6) continue; const t = ((a.x - x) * vy - (a.y - y) * vx) / det, u = ((a.x - x) * dy - (a.y - y) * dx) / det; if (t < 0 || t > STEP || u < 0 || u >= 1) continue;
    if (hit || t < 1.8 || t > STEP - 1.8 || Math.max(a.w, b.w) > 1.7 || Math.abs(vx * dx + vy * dy) / Math.hypot(vx, vy) > 0.82) return null; hit = { x: x + dx * t, y: y + dy * t, s: a.s };
  }
  return hit;
}
