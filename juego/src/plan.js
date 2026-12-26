// Vista del modo construir: el mismo bosque desde arriba, con la cuadrícula derecha, al estilo de los juegos de granja. Solo se vuelve a dibujar cuando algo cambia.
import { MAP, HW, HH, BUILDS } from './config.js';
import { LANDMARKS, resourcesNear, alongX } from './world.js';
import { layerOf, halfOf, shownFamily, isChild } from './camp.js';

const PAGE = 8; // losetas por lado de cada hoja de suelo ya pintada
const TONES = { // [orilla, relleno] de paredes y cercas según su estado
  wall: ['#3a2412', '#bd8449'], fence: ['#4b2f18', '#e0b173'], plan: ['#1d3a9c', '#a9c0ff'], good: ['#14532a', '#a4f3a0'], bad: ['#6b1410', '#ff8d78'],
};
const FILL = { plan: '#4f78ff80', good: '#7df08a80', bad: '#ff5a4080' };

// r: lo que presta el dibujo principal (lienzo, láminas ya recortadas y el pintor de suelo).
export function createPlan(r) {
  const { cx } = r; let pages = new Map(), level = 0; r.fresh.push(() => { pages = new Map(); });
  // De losetas a pantalla: look = { x, y: loseta al centro; T: tamaño de cada loseta }
  const origin = (look, W, H) => ({ ox: W / 2 - look.x * look.T, oy: H / 2 - look.y * look.T });

  // ---------- Piezas. g ya está en losetas ----------
  const round = (g, x, y, w, h, a) => { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, a) : g.rect(x, y, w, h); };
  function bar(g, b, tone) { // paredes y cercas: una franja sobre la orilla
    const x = alongX(b), thin = b.type === 'fence' || b.type === 'gate', [edge, face] = TONES[tone || (thin ? 'fence' : 'wall')], at = k => [b.x + (x ? k : 0), b.y + (x ? 0 : k)];
    const line = (w, color, m = 0) => { g.strokeStyle = color; g.lineWidth = w; g.beginPath(); g.moveTo(...at(m - 0.5)); g.lineTo(...at(0.5 - m)); g.stroke(); }, post = w => { for (const k of [-0.5, 0.5]) { const [px, py] = at(k); g.fillStyle = edge; g.fillRect(px - w / 2, py - w / 2, w, w); } };
    g.lineCap = 'butt';
    if (b.type === 'wall') { line(0.26, edge); line(0.15, face); } else if (b.type === 'window') { line(0.26, edge); line(0.15, face); line(0.16, '#8fd6f2', 0.18); }
    else if (b.type === 'door') { line(0.07, edge); round(g, ...(x ? [b.x - 0.3, b.y - 0.17, 0.6, 0.34] : [b.x - 0.17, b.y - 0.3, 0.34, 0.6]), 0.07); g.fillStyle = tone ? face : '#e8c884'; g.fill(); g.strokeStyle = edge; g.lineWidth = 0.05; g.stroke(); post(0.26); }
    else { line(0.15, edge); line(0.07, face); if (b.type === 'gate') { round(g, ...(x ? [b.x - 0.32, b.y - 0.13, 0.64, 0.26] : [b.x - 0.13, b.y - 0.32, 0.26, 0.64]), 0.05); g.fillStyle = tone ? face : '#f4d79a'; g.fill(); g.strokeStyle = edge; g.lineWidth = 0.05; g.stroke(); } post(0.2); }
  }
  function slab(g, b, fill, edge, m = 0.05) { const [hx, hy] = halfOf(b); round(g, b.x - hx + m, b.y - hy + m, hx * 2 - m * 2, hy * 2 - m * 2, 0.16); g.fillStyle = fill; g.fill(); if (edge) { g.strokeStyle = edge; g.lineWidth = 0.06; g.stroke(); } }
  function roof(g, b, fill, edge, strong) { // apenas se nota, para ver lo de adentro; al techar o quitar, se marca más
    g.globalAlpha *= strong ? 1 : 0.4; g.fillStyle = fill; g.fillRect(b.x - 1, b.y - 1, 2, 2); g.strokeStyle = edge; g.lineWidth = 0.05; g.beginPath(); for (let k = -0.75; k < 1; k += 0.5) { g.moveTo(b.x - 1, b.y + k); g.lineTo(b.x + 1, b.y + k); } g.stroke(); if (strong) g.strokeRect(b.x - 1, b.y - 1, 2, 2);
  }
  const planks = (g, x, y) => { g.fillStyle = '#b9834a'; g.fillRect(x - 0.5, y - 0.5, 1, 1); g.strokeStyle = '#7d5227'; g.lineWidth = 0.05; g.beginPath(); for (const k of [-0.5, -0.17, 0.17, 0.5]) { g.moveTo(x - 0.5, y + k); g.lineTo(x + 0.5, y + k); } g.stroke(); };
  function figure(g, b, scale) { // el dibujo del mueble, centrado en su lugar. scale: píxeles por loseta
    const [hx, hy] = halfOf(b), [sp, box] = r.art(b), fit = Math.min((hx * 2 + 0.25) / box.w, (hy * 2 + 0.25) / box.h) * scale;
    const x = b.x * scale - (box.x + box.w / 2) * fit * (b.flip ? -1 : 1), y = b.y * scale - (box.y + box.h / 2) * fit; g.save(); g.setTransform(new DOMMatrix(g.getTransform()).scale(1 / scale)); g.translate(x, y); if (b.flip) g.scale(-1, 1);
    for (const c of sp) g.drawImage(c.c, -c.ax * fit, -c.ay * fit, c.w * fit, c.h * fit); g.restore();
  }
  function thing(g, b, scale, tone) {
    if (b.type === 'garden') { slab(g, b, tone ? FILL[tone] : '#5a3a22', tone ? TONES[tone][0] : '#2f1c0e'); g.strokeStyle = tone ? TONES[tone][0] : '#7d5533'; g.lineWidth = 0.12; g.beginPath(); for (const k of [-0.5, 0, 0.5]) { g.moveTo(b.x - 0.7, b.y + k); g.lineTo(b.x + 0.7, b.y + k); } g.stroke(); if (b.crop) for (const k of [-0.5, 0, 0.5]) for (const m of [-0.5, 0, 0.5]) { g.fillStyle = b.crop.g > 1 ? '#e58b3a' : '#8fc25a'; g.beginPath(); g.arc(b.x + m, b.y + k, 0.07 + b.crop.g * 0.05, 0, 7); g.fill(); } return; }
    slab(g, b, tone ? FILL[tone] : '#f0ddb0e6', tone ? TONES[tone][0] : '#5b3d20'); if (tone === 'plan') g.globalAlpha = 0.75; figure(g, b, scale); g.globalAlpha = 1;
  }
  // Una pieza cualquiera. tone: plan, good (cabe), bad (no cabe) o nada si ya está terminada.
  function part(g, b, scale, tone, strong) {
    const layer = layerOf(b.type); if (layer === 'edge') return bar(g, b, tone);
    if (layer === 'roof') return roof(g, b, tone ? FILL[tone] : '#a8442c59', tone ? TONES[tone][0] + 'b0' : '#7a2a1cb0', strong || tone === 'bad');
    if (layer === 'thing') return thing(g, b, scale, tone);
    if (!tone) return planks(g, b.x, b.y); g.fillStyle = FILL[tone]; g.fillRect(b.x - 0.48, b.y - 0.48, 0.96, 0.96);
  }
  const DEPTH = { ground: 0, thing: 1, edge: 2, roof: 3 }, sorted = list => [...list].sort((a, b) => DEPTH[layerOf(a.type)] - DEPTH[layerOf(b.type)] || a.y - b.y);

  // ---------- Pantalla ----------
  function draw(s, look, { ghost, kill, lift, tool } = {}) {
    const { W, H, D } = r.size(), { T } = look, { ox, oy } = origin(look, W, H), q = T * D > 64 ? 96 : 64; if (q !== level) { pages = new Map(); level = q; }
    const lo = Math.floor(-ox / T), hi = Math.ceil((W - ox) / T), top = Math.floor(-oy / T), end = Math.ceil((H - oy) / T), tile = () => cx.setTransform(D * T, 0, 0, D * T, D * ox, D * oy), px = () => cx.setTransform(D, 0, 0, D, 0, 0);
    px(); cx.globalAlpha = 1; cx.fillStyle = '#1c2a1c'; cx.fillRect(0, 0, W, H); const used = new Set(), list = r.floors(s);
    for (let j = Math.floor(Math.max(0, top) / PAGE); j * PAGE < Math.min(MAP, end); j++) for (let i = Math.floor(Math.max(0, lo) / PAGE); i * PAGE < Math.min(MAP, hi); i++) {
      const mine = list.filter(b => b.x > i * PAGE - 2 && b.x < (i + 1) * PAGE + 2 && b.y > j * PAGE - 2 && b.y < (j + 1) * PAGE + 2), sig = mine.map(b => b.type + b.x + ',' + b.y).join(';'), key = i * 100 + j; let p = pages.get(key); used.add(key);
      if (!p || p.sig !== sig) { p = { sig, c: r.page(s, i * PAGE, j * PAGE, PAGE, q, mine) }; pages.set(key, p); }
      const x = Math.round((i * PAGE * T + ox) * D) / D, y = Math.round((j * PAGE * T + oy) * D) / D; cx.drawImage(p.c, x, y, PAGE * T + 1 / D, PAGE * T + 1 / D);
    }
    if (pages.size > 40) for (const k of pages.keys()) if (!used.has(k)) pages.delete(k);
    tile(); cx.strokeStyle = '#ffffff38'; cx.lineWidth = 1 / T; cx.beginPath(); const a = Math.max(0, lo), b = Math.min(MAP, hi), c = Math.max(0, top), d = Math.min(MAP, end);
    for (let x = a; x <= b; x++) { cx.moveTo(x, c); cx.lineTo(x, d); } for (let y = c; y <= d; y++) { cx.moveTo(a, y); cx.lineTo(b, y); } cx.stroke();

    const seen = o => o.x > lo - 2 && o.x < hi + 2 && o.y > top - 2 && o.y < end + 4, dead = new Set(kill?.list), moved = lift?.b;
    for (const o of sorted(s.structures.filter(o => seen(o) && o !== moved && !(layerOf(o.type) === 'ground' && !o.plan)))) {
      part(cx, o, T, dead.has(o) ? 'bad' : o.plan && 'plan', tool === 'roof'); cx.globalAlpha = 1;
    }
    for (const o of dead) if (layerOf(o.type) === 'ground' && !o.plan) part(cx, o, T, 'bad');
    // Lo que está de pie: árboles, piedras, animales y la familia, de atrás hacia adelante.
    const stand = [], gone = ghost?.trees || kill?.trees, put = (o, sp, f, alpha = 1, flip) => stand.push({ o, sp, f: f * T, alpha, flip });
    for (const o of resourcesNear(s, look.x, look.y, Math.max(W, H) / T / 2 + 3)) { if (!seen(o)) continue; const name = r.lookOf(s, o); if (name) put(o, r.piece(name, r.bulkOf(o)), o.type === 'tree' ? 0.0115 : 0.0145, gone?.has(o) ? 0.25 : 0.88); }
    for (const l of LANDMARKS) if (seen(l)) put(l, r.piece(l.type), 0.013);
    for (const l of s.items) if (seen(l)) put(l, r.kit('log'), 0.012);
    for (const l of s.animals) if (seen(l)) put(l, r.kit(l.kind + '1'), 0.0125);
    for (const p of [s.player, ...shownFamily(s)]) if (seen(p)) put(p, r.person(isChild(p) ? p.hair : p.id), 0.0135);
    px(); for (const { o, sp, f, alpha } of stand.sort((a, b) => a.o.y - b.o.y)) { cx.globalAlpha = alpha; cx.drawImage(sp.c, o.x * T + ox - sp.ax * f, o.y * T + oy - sp.ay * f, sp.w * f, sp.h * f); } cx.globalAlpha = 1;

    tile(); const box = ghost?.box || kill?.box, color = kill || ghost?.why ? '#ff9a86' : '#d8ffd2';
    if (ghost) for (const o of sorted(ghost.all.filter(p => !p.skip))) { part(cx, o, T, ghost.why || o.why ? 'bad' : 'good', tool === 'roof'); cx.globalAlpha = 1; }
    if (lift) { cx.shadowColor = '#000a'; cx.shadowBlur = 12 * D; part(cx, { ...moved, x: lift.x, y: lift.y, flip: lift.flip }, T, lift.why ? 'bad' : 'good'); cx.shadowBlur = 0; }
    if (kill?.box) { cx.fillStyle = '#ff402830'; cx.fillRect(box.x, box.y, box.w, box.h); }
    if (box) { cx.strokeStyle = color; cx.lineWidth = 2.5 / T; cx.setLineDash([0.28, 0.16]); cx.strokeRect(box.x, box.y, box.w, box.h); cx.setLineDash([]); }
    px(); if (box) r.tag(`${box.w} × ${box.h}`, (box.x + box.w / 2) * T + ox, Math.max(74, box.y * T + oy - 10));
  }

  // Giro entre las dos vistas: cada imagen se inclina hasta calzar con la otra mientras una se desvanece. t: 0, vista normal; 1, desde arriba.
  function turn(iso, flat, t, T) {
    const { W, H, D, Z } = r.size(), k = t * t * (3 - 2 * t), mix = (a, b) => a + (b - a) * k, lay = (img, a, b, c, d, y, alpha) => { cx.globalAlpha = alpha; cx.setTransform(a * D, b * D, c * D, d * D, W / 2 * D, (H / 2 + 22 * Z * (1 - k)) * D); cx.drawImage(img, -W / 2, -y, W, H); };
    cx.setTransform(1, 0, 0, 1, 0, 0); cx.globalAlpha = 1; cx.fillStyle = '#1c2a1c'; cx.fillRect(0, 0, W * D, H * D);
    lay(iso, mix(1, T / (2 * HW * Z)), mix(0, -T / (2 * HW * Z)), mix(0, T / (2 * HH * Z)), mix(1, T / (2 * HH * Z)), H / 2 + 22 * Z, 1);
    lay(flat, mix(Z * HW / T, 1), mix(Z * HH / T, 0), mix(-Z * HW / T, 0), mix(Z * HH / T, 1), H / 2, Math.max(0, Math.min(1, k * 1.5 - 0.25))); cx.globalAlpha = 1;
  }

  // Miniatura de un cuarto o construcción ya hecha, para su botón.
  function thumb({ w, h, list }, size = 128) {
    const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }), k = size / (Math.max(w, h) + 0.6); c.width = c.height = size;
    g.setTransform(k, 0, 0, k, (size - w * k) / 2, (size - h * k) / 2); for (const b of sorted(list.filter(p => p.type !== 'roof'))) part(g, b, k); return c.toDataURL();
  }
  const pick = (look, x, y) => { const { W, H } = r.size(), { ox, oy } = origin(look, W, H); return { x: (x - ox) / look.T, y: (y - oy) / look.T }; };
  const screen = (look, x, y) => { const { W, H } = r.size(), { ox, oy } = origin(look, W, H); return { x: x * look.T + ox, y: y * look.T + oy }; };
  return { draw, turn, thumb, pick, screen, forget: () => { pages = new Map(); } };
}
