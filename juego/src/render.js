// Dibujo en Canvas. Todo se pinta una vez en lienzos ocultos y luego solo se copia: menos trabajo, menos calor.
// El bosque sale de atlas.js y los personajes de cast.js; los dos se generan con los programas de arte/.
import { MAP, HOME, HW, HH, CLEARING, ITEM_NAMES } from './config.js';
import { ATLAS } from './atlas.js';
import { CAST } from './cast.js';
import { RIVER, FORDS, TRAILS, LANDMARKS, CELL, hash, noise, resourcesNear, toScreen } from './world.js';
import { makeScenery } from './scenery.js';
import { activity } from './sim.js';
import { isChild, nearBuild, inCamp, needsLeft, campOf, sizeOf } from './camp.js';
import { PROPS, pillowAt } from './props.js';

const MARK = { tsuki: '#b9a2e2', yami: '#bb5a36' }; // color de cada una en el mapa
const CAST_SCALE = 0.5; // cast.js se guarda al doble, para que en calidad alta se vea nítido
// Luz del día: [minuto, rojo, verde, azul]. 255 = sin cambio.
const LIGHT = [[0, 92, 104, 168], [320, 92, 104, 168], [410, 255, 214, 186], [520, 255, 255, 255], [1020, 255, 255, 255], [1110, 255, 196, 150], [1190, 170, 128, 158], [1270, 92, 104, 168], [1440, 92, 104, 168]];
export function lightAt(minute) {
  const i = Math.max(1, LIGHT.findIndex(l => l[0] > minute)), a = LIGHT[i - 1], b = LIGHT[i], k = (minute - a[0]) / (b[0] - a[0]);
  return [1, 2, 3].map(n => Math.round(a[n] + (b[n] - a[n]) * k));
}
const WISH = { water: '💧', food: '🍖', bed: '🛏️' }, HOLD = { stone: 'iconStone', fiber: 'grass2', berries: 'iconBerry', water: 'iconWater' };
const CADENCE = { adult: 3.6, child: 4.4 }; // ritmo de los pasos
const CHUNK = 256; // el suelo se pinta por trozos, solo cerca de la cámara

export function createRenderer(canvas, art, castArt) {
  const cx = canvas.getContext('2d', { alpha: false });
  let W = 0, H = 0, D = 1, sprites = new Map(), chunks = new Map(), scenery = null, buckets = null;
  const cam = { x: null, y: null, ox: 0, oy: 0 }, gait = new Map(); // gait: hacia dónde mira y por qué paso va cada personaje
  let touchable = []; // dónde quedó dibujada cada quien, para poder tocarla

  function resize(quality) {
    const d = Math.min(window.devicePixelRatio || 1, quality);
    if (d !== D) { sprites = new Map(); chunks = new Map(); }
    D = d; W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * D); canvas.height = Math.round(H * D);
  }

  function sprite(key, w, h, ax, ay, paint) {
    let s = sprites.get(key);
    if (!s) {
      if (sprites.size > 300) sprites = new Map();
      const c = document.createElement('canvas'); c.width = Math.ceil(w * D); c.height = Math.ceil(h * D);
      const g = c.getContext('2d'); g.scale(D, D); g.translate(ax, ay); g.lineCap = g.lineJoin = 'round'; paint(g);
      s = { c, w, h, ax, ay }; sprites.set(key, s);
    }
    return s;
  }
  const put = (s, x, y) => cx.drawImage(s.c, x - s.ax, y - s.ay, s.w, s.h);

  const blob = (g, color, x, y, rx, ry = rx, a = 0) => { g.fillStyle = color; g.beginPath(); g.ellipse(x, y, rx, ry, a, 0, 7); g.fill(); };
  const poly = (g, color, ...p) => { g.fillStyle = color; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fill(); };

  // Cosas del campamento; blue = versión de plano, azul y transparente.
  function prop(name, blue) {
    const own = PROPS[name]; if (!own) return blue ? blueprint(name) : piece(name);
    return blue ? blueprint(name) : sprite('o' + name, ...own);
  }
  function blueprint(name) {
    const s = PROPS[name] ? prop(name) : piece(name);
    return sprite('b' + name, s.w, s.h, s.ax, s.ay, g => { g.drawImage(s.c, -s.ax, -s.ay, s.w, s.h); g.globalCompositeOperation = 'source-atop'; g.fillStyle = '#3f6bffb0'; g.fillRect(-s.ax, -s.ay, s.w, s.h); });
  }

  const TREES = { oak0: 17, oak1: 24, pine0: 22, pine1: 16, sapling: 9, dead: 12, giant: 50 }; // radio de la sombra
  function piece(name, size = 1) {
    const [sx, sy, w, h, ax, ay, scale] = ATLAS[name], k = scale * size, shade = TREES[name] || 0, pad = 4;
    return sprite(`p${name}${size === 1 ? '' : size.toFixed(1)}`, w * k + pad * 2, h * k + pad * 2 + (shade ? 10 : 0), ax * k + pad, ay * k + pad, g => {
      if (shade) blob(g, '#1d2a1838', 0, 2, shade * 1.7, shade * 0.8);
      g.imageSmoothingQuality = 'high'; g.drawImage(art, sx, sy, w, h, -ax * k, -ay * k, w * k, h * k);
    });
  }

  // ---------- Suelo ----------
  const tint = color => sprite('tint' + color, 128, 128, 64, 64, g => { const f = g.createRadialGradient(0, 0, 0, 0, 0, 64); f.addColorStop(0, color); f.addColorStop(1, color + '00'); g.fillStyle = f; g.fillRect(-64, -64, 128, 128); });
  const line = pts => { const p = new Path2D(); pts.forEach((q, i) => (i ? p.lineTo(q.x, q.y) : p.moveTo(q.x, q.y))); return p; };
  const trailPaths = TRAILS.map(line);
  function riverPath(grow) { // contorno del río con ancho variable
    const a = [], b = [];
    RIVER.forEach((p, i) => { const q = RIVER[i + 1] || p, o = RIVER[i - 1] || p, l = Math.hypot(q.x - o.x, q.y - o.y) || 1, w = Math.max(0.05, p.w + grow + (hash(i, 0, 50) - 0.5) * 0.12), nx = -(q.y - o.y) / l * w, ny = (q.x - o.x) / l * w; a.push({ x: p.x + nx, y: p.y + ny }); b.push({ x: p.x - nx, y: p.y - ny }); });
    const p = line([...a, ...b.reverse()]); p.closePath(); return p;
  }
  const water = [[0.42, '#7b7446'], [0.16, '#5a5233'], [0, '#86aca0'], [-0.1, '#5b8f89'], [-0.32, '#4b7f7c'], [-0.75, '#427271']].map(([w, c]) => [riverPath(w), c]);
  const iso = (g, k, ox, oy) => g.setTransform(k * HW, k * HH, -k * HW, k * HH, ox, oy);

  function paintChunk(ci, cj) {
    const k = Math.min(D, 1.5), c = document.createElement('canvas'); c.width = c.height = Math.round(CHUNK * k);
    const g = c.getContext('2d', { alpha: false }), X = ci * CHUNK, Y = cj * CHUNK, flat = () => g.setTransform(k, 0, 0, k, -X * k, -Y * k);
    flat(); g.fillStyle = '#6f8246'; g.fillRect(X, Y, CHUNK, CHUNK);
    const dab = (color, x, y, w, h, a) => { g.globalAlpha = a; g.drawImage(tint(color).c, x - w / 2, y - h / 2, w, h); };
    for (let y = Math.floor(Y / 26) - 3; y * 26 < Y + CHUNK + 60; y++) for (let x = Math.floor(X / 44) - 3; x * 44 < X + CHUNK + 90; x++) {
      const px = (x + hash(x, y, 60)) * 44, py = (y + hash(x, y, 61)) * 26, wx = (px / HW + py / HH) / 2, wy = (py / HH - px / HW) / 2;
      const f = noise(wx / 11, wy / 11, 3), v = hash(x, y, 62), out = Math.max(-wx, -wy, wx - MAP, wy - MAP);
      if (out > 1) { dab('#26351f', px, py, 190, 110, Math.min(1, out / 7)); continue; }
      dab(f > 0.5 ? (v < 0.5 ? '#566a35' : '#5f6a3a') : v < 0.5 ? '#87974f' : '#7a8f4a', px, py, 110 + v * 70, 60 + v * 34, 0.5);
    }
    g.globalAlpha = 1;
    const h = toScreen(HOME.x, HOME.y); dab('#98a35c', h.x, h.y, CLEARING * 85, CLEARING * 42, 0.7); g.globalAlpha = 1;
    const near = (q, m) => q.x > X - m && q.x < X + CHUNK + m && q.y > Y - m && q.y < Y + CHUNK + m, touches = (pts, m) => pts.some(p => near(toScreen(p.x, p.y), m));
    iso(g, k, -X * k, -Y * k); g.lineCap = g.lineJoin = 'round';
    const trails = trailPaths.filter((_, i) => touches(TRAILS[i], 130));
    if (trails.length) for (const [w, color, a] of [[1.7, '#7d7a48', 0.35], [1.25, '#8d7b50', 0.6], [0.8, '#9c8a60', 0.6]]) { g.globalAlpha = a; g.strokeStyle = color; g.lineWidth = w; for (const p of trails) g.stroke(p); }
    g.globalAlpha = 1;
    if (touches(RIVER, 330)) for (const [p, color] of water) { g.fillStyle = color; g.fill(p); }
    flat();
    for (const t of TRAILS) t.forEach((p, i) => { const q = toScreen(p.x + (hash(i, 1, 63) - 0.5) * 1.5, p.y + (hash(i, 2, 63) - 0.5) * 1.5); if (near(q, 60)) dab(hash(i, 3, 63) < 0.5 ? '#75864a' : '#a3936a', q.x, q.y, 60, 26, 0.55); });
    g.globalAlpha = 1;
    for (const f of FORDS) { const [a, b] = f.line, n = Math.round(Math.hypot(a.x - b.x, a.y - b.y) / 0.62); for (let i = 0; i <= n; i++) { const q = toScreen(a.x + (b.x - a.x) * i / n + (hash(i, 4, 64) - 0.5) * 0.3, a.y + (b.y - a.y) * i / n + (hash(i, 5, 64) - 0.5) * 0.3); if (near(q, 60)) { blob(g, '#2b4d4c66', q.x, q.y + 4, 22, 9); stampAt(g, piece('step' + (i % 3), 1.1), q); } } }
    for (const o of scenery.flat) { const q = o.q; if (near(q, 50)) { g.globalAlpha = o.alpha || 1; stampAt(g, piece(o.name, Math.round((o.size || 1) * 10) / 10), q); } }
    return c;
  }
  const stampAt = (g, s, q) => g.drawImage(s.c, q.x - s.ax, q.y - s.ay, s.w, s.h);

  // Pinta lo visible y adelanta como mucho un trozo por cuadro, para que caminar no dé tirones.
  function ground(ox, oy) {
    const need = new Set(), span = m => [Math.floor((-ox - m) / CHUNK), Math.floor((W - ox + m) / CHUNK), Math.floor((-oy - m) / CHUNK), Math.floor((H - oy + m) / CHUNK)];
    const [a, b, c, d] = span(0);
    for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) {
      const key = i + ',' + j; need.add(key);
      let t = chunks.get(key); if (!t) { t = paintChunk(i, j); chunks.set(key, t); }
      cx.drawImage(t, i * CHUNK + ox, j * CHUNK + oy, CHUNK + 0.5, CHUNK + 0.5);
    }
    const [e, f, m, n] = span(200); let spare = 1;
    for (let j = m; j <= n; j++) for (let i = e; i <= f; i++) { const key = i + ',' + j; need.add(key); if (spare && !chunks.has(key)) { spare--; chunks.set(key, paintChunk(i, j)); } }
    if (chunks.size > need.size + 4) for (const key of chunks.keys()) if (!need.has(key)) { chunks.delete(key); if (chunks.size <= need.size + 4) break; }
  }

  // Adornos altos y recursos agrupados por zonas de 4x4 losetas.
  function prepare(s) {
    scenery = makeScenery(s); for (const o of scenery.flat) o.q = toScreen(o.x, o.y);
    const map = new Map();
    for (const o of scenery.tall) { const i = Math.floor(o.x / CELL), j = Math.floor(o.y / CELL), key = i * 1000 + j; if (!map.has(key)) map.set(key, []); map.get(key).push(o); }
    buckets = [];
    for (let j = -3; j < MAP / CELL + 3; j++) for (let i = -3; i < MAP / CELL + 3; i++) buckets.push({ i, j, q: toScreen((i + 0.5) * CELL, (j + 0.5) * CELL), tall: map.get(i * 1000 + j) || [] });
  }
  const lookOf = (s, r) => (r.amount > 0 ? r.look : r.amount < 0 ? null : r.type === 'tree' ? (inCamp(s, r) ? null : 'stump') : r.type === 'berry' ? 'bush' : null); // cerca del campamento no quedan tocones

  function person(look, frame) {
    const [sx, sy, w, h, ax, ay] = CAST[`${look}_${frame}`], k = CAST_SCALE, pad = 8;
    return sprite(`c${look}${frame}`, w * k + pad * 2, h * k + pad * 2, ax * k + pad, ay * k + pad, g => {
      blob(g, '#0004', 0, -1, h * k * 0.21, h * k * 0.085);
      g.imageSmoothingQuality = 'high'; g.drawImage(castArt, sx, sy, w, h, -ax * k, -ay * k, w * k, h * k);
    });
  }

  // Elige el cuadro. El ritmo de los pasos sigue la velocidad real, así los pies casi no patinan.
  function poseOf(c, child, time) {
    let g = gait.get(c.id); if (!g) { g = { x: c.x, y: c.y, time, step: 0, view: 'f', flip: false, seed: gait.size * 1.7 }; gait.set(c.id, g); }
    const d = Math.hypot(c.x - g.x, c.y - g.y), dt = Math.max(0, time - g.time); g.x = c.x; g.y = c.y; g.time = time;
    if ((c.act?.kind === 'rest' || c.act?.kind === 'sleep') && c.act.there) { g.view = 'f'; g.flip = false; return [g, 'fz']; }
    const f = c.face || { x: 1, y: 1 }, dx = (f.x - f.y) * HW, dy = (f.x + f.y) * HH, side = Math.abs(dx), up = Math.abs(dy) * (g.view === 's' ? 0.85 : 1.25); // margen: en diagonal no cambia de vista a cada rato
    g.view = side > up ? 's' : dy < 0 ? 'b' : 'f'; g.flip = g.view === 's' && dx < 0;
    if (!c.moving) { g.step = 0; return [g, g.view === 'f' && (time + g.seed) % 4.3 < 0.13 ? 'fz' : g.view + '0']; }
    if (d < 2) g.step += Math.sqrt(d * dt) * (child ? CADENCE.child : CADENCE.adult);
    return [g, g.view + (g.view === 's' ? '1023' : '1020')[Math.floor(g.step) % 4]];
  }

  const bubble = icon => sprite('w' + icon, 30, 34, 15, 32, g => {
    g.fillStyle = '#fffdf6'; g.strokeStyle = '#17231e'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(-4, -7); g.lineTo(0, -1); g.lineTo(4, -7); g.arc(0, -18, 12, 1.2, 1.94 + Math.PI * 2 - 0.001); g.closePath(); g.fill(); g.stroke();
    g.font = '13px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#000'; g.fillText(icon, 0, -17);
  });
  const glow = () => sprite('glow', 420, 300, 210, 150, g => { g.scale(1, 0.7); const f = g.createRadialGradient(0, 0, 8, 0, 0, 205); f.addColorStop(0, '#ffb45ccc'); f.addColorStop(0.4, '#e0803c66'); f.addColorStop(1, '#c0602000'); g.fillStyle = f; g.fillRect(-210, -214, 420, 428); });

  // Lo que alguien lleva en brazos.
  function carried(l, x, y) {
    if (l.type === 'log') for (let i = 0; i < l.n; i++) put(prop('trunk'), x, y - i * 8);
    else if (l.type === 'wood') for (let i = 0; i < Math.min(3, l.n); i++) put(prop('plank'), x, y - i * 4);
    else put(piece(HOLD[l.type], 0.45), x, y + 8);
  }

  // Quien duerme en cama: solo se asoma la cabeza, y la manta va encima.
  function sleeper(c, x, y) {
    const [sx, sy, w, h, ax] = CAST[`${isChild(c) ? c.hair : c.id}_fz`], cut = Math.round(h * 0.47), k = CAST_SCALE * 0.82;
    touchable.push({ c, x, y: y + 12, w: 20, h: 44 });
    put(sprite(`h${isChild(c) ? c.hair : c.id}`, w * k + 4, cut * k + 4, ax * k + 2, cut * k + 2, g => g.drawImage(castArt, sx, sy, w, cut, -ax * k, -cut * k, w * k, cut * k)), x, y + 12);
  }
  function structure(b, q, s) {
    const top = PROPS[b.type + 'Top'];
    if (b.plan) { cx.globalAlpha = 0.75; put(prop(b.type, true), q.x, q.y); if (top) put(prop(b.type + 'Top', true), q.x, q.y); cx.globalAlpha = 1; return; }
    put(prop(b.type), q.x, q.y);
    if (!top) return;
    for (const [c, slot] of [...s.twins, ...s.children].filter(c => inBed(c) && c.act.bed === b).map(c => [c, c.act.slot]).concat(s.player.bed?.b === b ? [[s.player, 1]] : []).sort((a, b) => a[1] - b[1])) { const at = pillowAt(b.type, slot); sleeper(c, q.x + at.x, q.y + at.y); }
    put(prop(b.type + 'Top'), q.x, q.y);
  }
  const inBed = c => c.bed || (c.act?.kind === 'sleep' && c.act.there && c.act.bed);

  const label = (text, size, bold) => sprite(`t${size}${bold}${text}`, text.length * size * 0.72 + 12, size + 8, (text.length * size * 0.72 + 12) / 2, size + 2, g => {
    g.font = `${bold ? 700 : 500} ${size}px system-ui,sans-serif`; g.textAlign = 'center'; g.lineWidth = 3; g.strokeStyle = '#17231e'; g.strokeText(text, 0, 0); g.fillStyle = '#fff'; g.fillText(text, 0, 0);
  });

  // Brillos que bajan con la corriente y espuma de la cascada: lo único animado del paisaje.
  function ripples(ox, oy, time) {
    cx.lineWidth = 1.5; cx.strokeStyle = '#cfe3da'; cx.lineCap = 'round';
    for (let i = 1; i < RIVER.length - 1; i++) {
      const a = RIVER[i], b = RIVER[i + 1], q = toScreen(a.x, a.y); if (q.x + ox < -120 || q.x + ox > W + 120 || q.y + oy < -80 || q.y + oy > H + 80) continue;
      for (let n = 0; n < 2; n++) {
        const t = (time * 0.35 + hash(i, n, 70)) % 1, side = (hash(i, n, 71) - 0.5) * 1.3 * a.w, l = Math.hypot(b.x - a.x, b.y - a.y) || 1, dx = (b.x - a.x) / l, dy = (b.y - a.y) / l;
        const p = toScreen(a.x + dx * t * 0.8 - dy * side, a.y + dy * t * 0.8 + dx * side), e = toScreen(dx * 0.22, dy * 0.22);
        cx.globalAlpha = Math.sin(t * Math.PI) * 0.45; cx.beginPath(); cx.moveTo(p.x + ox - e.x, p.y + oy - e.y); cx.lineTo(p.x + ox + e.x, p.y + oy + e.y); cx.stroke();
      }
    }
    cx.globalAlpha = 1;
  }

  function draw(s, dt, time, ghost, chosen) {
    const p = s.player, k = cam.x === null ? 1 : 1 - Math.exp(-dt * 9);
    cam.x = cam.x === null ? p.x : cam.x + (p.x - cam.x) * k; cam.y = cam.y === null ? p.y : cam.y + (p.y - cam.y) * k;
    const c0 = toScreen(cam.x, cam.y), ox = W / 2 - c0.x, oy = H * 0.52 - c0.y; cam.ox = ox; cam.oy = oy;
    const at = o => { const q = toScreen(o.x, o.y); return { x: q.x + ox, y: q.y + oy }; };
    if (!scenery) prepare(s);
    touchable = [];
    cx.setTransform(D, 0, 0, D, 0, 0);
    ground(ox, oy); ripples(ox, oy, time);
    const floors = s.structures.filter(b => b.type === 'floor').map(b => ({ b, q: at(b), z: b.x + b.y })).filter(({ q }) => q.x > -40 && q.x < W + 40 && q.y > -30 && q.y < H + 30).sort((a, b) => a.z - b.z);
    for (const { b, q } of floors) structure(b, q, s);

    const items = [], pp = at(p), built = { structures: s.structures.filter(b => { const q = at(b); return q.x > -200 && q.x < W + 200 && q.y > -200 && q.y < H + 200; }) };
    const seen = q => q.x > -110 && q.x < W + 110 && q.y > -30 && q.y < H + 180;
    const add = (o, name, size) => { const q = at(o); if (seen(q)) items.push({ z: o.x + o.y, q, name, size }); };
    for (const b of buckets) {
      if (b.q.x + ox < -230 || b.q.x + ox > W + 230 || b.q.y + oy < -90 || b.q.y + oy > H + 240) continue;
      for (const o of b.tall) if (!nearBuild(built, o, 2)) add(o, o.name, o.size); // helechos y juncos no tapan lo construido
      if (b.i >= 0 && b.j >= 0 && b.i < MAP / CELL && b.j < MAP / CELL) for (const r of resourcesNear(s, (b.i + 0.5) * CELL, (b.j + 0.5) * CELL, 0)) { const name = lookOf(s, r); if (name) add(r, name); }
    }
    for (const b of LANDMARKS) add(b, b.type);
    for (const b of s.structures) if (b.type !== 'floor') { const q = at(b); if (seen(q)) items.push({ z: b.x + b.y, q, b }); }
    for (const o of s.items) { const q = at(o); if (seen(q)) items.push({ z: o.x + o.y, q, log: true }); }
    for (const f of s.falls) { const q = at(f); items.push({ z: f.x + f.y, q, fall: f }); }
    const people = [p, ...s.twins, ...s.children.slice(0, s.settings.visibleChildren)];
    for (const c of people) { const q = at(c); if (seen(q) && !inBed(c)) items.push({ z: c.x + c.y, q, c }); }
    items.sort((a, b) => a.z - b.z); // lo que está más abajo tapa a lo que está detrás

    const pz = p.x + p.y;
    for (const { z, q, name, size, c, b, log, fall } of items) {
      if (b) { structure(b, q, s); continue; }
      if (log) { put(prop('trunk'), q.x, q.y + 4); continue; }
      if (fall) { const k = Math.min(1, fall.t / 0.7); cx.save(); cx.translate(q.x, q.y); cx.rotate(k * k * 1.5); cx.globalAlpha = fall.t > 0.7 ? Math.max(0, 1 - (fall.t - 0.7) / 0.2) : 1; put(piece(fall.look), 0, 0); cx.restore(); continue; }
      if (name) {
        const sp = piece(name, size ? Math.round(size * 10) / 10 : 1), up = q.y - pp.y;
        const hides = z > pz && sp.h > 80 && name !== 'waterfall' && Math.abs(q.x - pp.x) < sp.w * 0.42 && up > 0 && up < sp.h * 0.92;
        if (hides) cx.globalAlpha = 0.4;
        put(sp, q.x, q.y); cx.globalAlpha = 1; continue;
      }
      const child = isChild(c), [g, frame] = poseOf(c, child, time), sp = person(child ? c.hair : c.id, frame);
      const breath = c.moving ? 1 : 1 + Math.sin(time * 2.2 + g.seed) * 0.008; // respira cuando está quieta
      if (c !== p) touchable.push({ c, x: q.x, y: q.y, w: child ? 20 : 26, h: child ? 60 : 88 });
      if (c.id === chosen) { cx.strokeStyle = '#d9c8ff'; cx.lineWidth = 2.5; cx.beginPath(); cx.ellipse(q.x, q.y, child ? 17 : 24, child ? 8 : 11, 0, 0, 7); cx.stroke(); }
      const hand = c.carry && { x: q.x + (g.view === 's' ? (g.flip ? -14 : 14) : 0), y: q.y - (child ? 18 : 30) };
      if (c.helper) { const h = at(c.helper); hand.x = (q.x + h.x) / 2; hand.y = (q.y + h.y) / 2 - 30; } // cargan entre dos
      if (hand && g.view === 'b') carried(c.carry, hand.x, hand.y);
      if (g.flip || breath !== 1) { cx.save(); cx.translate(q.x, q.y); cx.scale(g.flip ? -1 : 1, breath); put(sp, 0, 0); cx.restore(); } else put(sp, q.x, q.y);
      if (hand && g.view !== 'b') carried(c.carry, hand.x, hand.y);
      if (frame === 'fz' && (c.act?.kind === 'rest' || c.act?.kind === 'sleep')) for (let i = 0; i < 2; i++) { const t = (time * 0.45 + g.seed + i / 2) % 1; cx.globalAlpha = Math.sin(t * Math.PI); put(label('z', 10 + i * 3, true), q.x + 20 + t * 8, q.y - (child ? 44 : 66) - t * 16); cx.globalAlpha = 1; }
    }
    // Luz del momento: un solo tinte sobre toda la escena, y encima el resplandor de las fogatas.
    const light = lightAt(s.minute), dark = 1 - light[1] / 255;
    if (dark > 0.02) {
      cx.globalCompositeOperation = 'multiply'; cx.fillStyle = `rgb(${light})`; cx.fillRect(0, 0, W, H);
      cx.globalCompositeOperation = 'lighter'; cx.globalAlpha = Math.min(0.75, dark * 1.1) * (0.93 + Math.sin(time * 7) * 0.04);
      for (const { b, q } of items) if (b?.type === 'fire' && !b.plan) put(glow(), q.x, q.y - 10);
      cx.globalAlpha = 1; cx.globalCompositeOperation = 'source-over';
    }
    for (const { b, q } of items) if (b?.plan && Math.hypot(b.x - p.x, b.y - p.y) < 7) { // lo que falta para terminar un plano
      const need = needsLeft(b.plan); need.forEach(([k, n], i) => put(label(`${n} ${ITEM_NAMES[k]}`, 10, true), q.x, q.y - 12 - (need.length - 1 - i) * 13));
      if (!need.length) put(label('¡A martillar!', 10, true), q.x, q.y - 12);
    }
    if (ghost) {
      const q = at(ghost); cx.globalAlpha = 0.6 + Math.sin(time * 5) * 0.15;
      if (ghost.type === 'remove') { cx.strokeStyle = ghost.why ? '#ffffff80' : '#ff8a70'; cx.lineWidth = 3; cx.beginPath(); cx.moveTo(q.x, q.y - HH); cx.lineTo(q.x + HW, q.y); cx.lineTo(q.x, q.y + HH); cx.lineTo(q.x - HW, q.y); cx.closePath(); cx.stroke(); }
      else {
        put(prop(ghost.type, true), q.x, q.y); if (PROPS[ghost.type + 'Top']) put(prop(ghost.type + 'Top', true), q.x, q.y);
        const n = sizeOf(ghost.type); cx.fillStyle = ghost.why ? '#ff4a30' : '#7fa4ff60'; cx.beginPath(); cx.moveTo(q.x, q.y - HH * n); cx.lineTo(q.x + HW * n, q.y); cx.lineTo(q.x, q.y + HH * n); cx.lineTo(q.x - HW * n, q.y); cx.fill(); // rojo: ahí no se puede
      }
      cx.globalAlpha = 1;
    }
    for (const c of [p, ...s.twins, ...s.children]) if (inBed(c)) { // "z" sobre las camas
      const [b, slot] = c.bed ? [c.bed.b, 1] : [c.act.bed, c.act.slot], q = at(b); if (!seen(q)) continue; const h = PROPS[b.type] ? pillowAt(b.type, slot) : { x: slot * 24 - 12, y: -50 }, t = (time * 0.4 + slot / 3) % 1;
      cx.globalAlpha = Math.sin(t * Math.PI); put(label('z', 12, true), q.x + h.x + t * 8, q.y + h.y - 34 - t * 18); cx.globalAlpha = 1;
    }
    // Nombres: siempre los adultos; de las hijas, solo la más cercana, para no llenar la pantalla de texto.
    const far = c => Math.hypot(c.x - p.x, c.y - p.y);
    const near = people.filter(c => c.id.startsWith('child') && far(c) < 3).sort((a, b) => far(a) - far(b))[0];
    for (const { q, c } of items) if (c) {
      if (s.order?.left.includes(c.id) && !(c.act?.kind === 'sleep' && c.act.there)) put(bubble(WISH[s.order.kind]), q.x + (isChild(c) ? 20 : 26), q.y - (isChild(c) ? 48 : 74) + Math.sin(time * 3 + q.x / 50) * 1.5);
      const child = isChild(c);
      if (child && c !== near) continue;
      put(label(c.name, child ? 10 : 11, true), q.x, q.y - (child ? 62 : 92));
      if (c !== p && !child && !(c.act?.follow && c.act.there)) put(label(activity(c), 9, false), q.x, q.y + 16);
    }
  }

  // Mapa general para la ventana del reloj.
  function drawMap(target, s) {
    if (!scenery) prepare(s);
    const w = 720, g = target.getContext('2d'), k = w / (MAP * HW * 2), at = o => { const q = toScreen(o.x, o.y); return { x: q.x * k + w / 2, y: q.y * k }; };
    target.width = w; target.height = w / 2;
    iso(g, k, w / 2, 0); g.fillStyle = '#7f9150'; g.fillRect(0, 0, MAP, MAP); g.save(); g.beginPath(); g.rect(0, 0, MAP, MAP); g.clip();
    g.fillStyle = '#4b6236'; for (const r of s.resources) if (r.type === 'tree' && r.amount > 0) { g.beginPath(); g.arc(r.x, r.y, 0.95, 0, 7); g.fill(); }
    g.strokeStyle = '#b39f72'; g.lineWidth = 1; for (const p of trailPaths) g.stroke(p);
    g.fillStyle = '#5f9a96'; g.fill(riverPath(0.3)); g.restore();
    g.setTransform(1, 0, 0, 1, 0, 0); g.textAlign = 'center'; g.lineJoin = 'round';
    const taken = [], font = '600 20px system-ui,sans-serif';
    const mark = (o, text, color, r) => {
      const q = at(o); blob(g, '#17231e', q.x, q.y, r + 3); blob(g, color, q.x, q.y, r); taken.push([q.x - r, q.y - r, r * 2, r * 2]); return { q, r, text };
    };
    const name = ({ q, r, text }) => { // busca un lado libre para que los nombres no se encimen
      g.font = font; const tw = g.measureText(text).width, gap = r + 6;
      const spots = [[-tw / 2, -gap - 20], [-tw / 2, gap], [gap + 2, -10], [-tw - gap - 2, -10], [gap, -gap - 26], [-tw - gap, gap + 4], [gap, gap + 6], [-tw - gap, -gap - 26], [-tw / 2, -gap - 46], [-tw / 2, gap + 24]].map(([x, y]) => [q.x + x, q.y + y, tw, 20]);
      const b = spots.find(b => b[0] > 4 && b[0] + tw < w - 4 && b[1] > 2 && taken.every(o => b[0] > o[0] + o[2] || b[0] + b[2] < o[0] || b[1] > o[1] + o[3] || b[1] + b[3] < o[1])) || spots[0];
      taken.push(b); g.textAlign = 'left'; g.textBaseline = 'top'; g.lineWidth = 5; g.strokeStyle = '#17231e'; g.strokeText(text, b[0], b[1]); g.fillStyle = '#fff'; g.fillText(text, b[0], b[1]);
    };
    const marks = LANDMARKS.map(l => mark(l, l.name, '#e6d9a8', 5));
    marks.push(mark({ x: 80, y: 77 }, 'El lago', '#8fc4bf', 5), mark(campOf(s), s.structures.some(b => !b.plan) ? 'Campamento' : 'El claro', '#e0905c', 7), ...s.twins.map(c => mark(c, c.name, MARK[c.id], 8)), mark(s.player, 'Tú', '#6f8fd0', 9));
    marks.reverse().forEach(name);
  }

  const icon = name => { const [x, y, w, h] = ATLAS[name], c = document.createElement('canvas'); c.width = c.height = 64; const k = 64 / Math.max(w, h); c.getContext('2d').drawImage(art, x, y, w, h, (64 - w * k) / 2, (64 - h * k) / 2, w * k, h * k); return c.toDataURL(); };

  const pick = (x, y) => { const a = (x - cam.ox) / HW, b = (y - cam.oy) / HH; return { x: (a + b) / 2, y: (b - a) / 2 }; }; // punto de la pantalla -> mundo

  const screen = (x, y) => { const q = toScreen(x, y); return { x: q.x + cam.ox, y: q.y + cam.oy }; };

  // A quién se tocó: la más cercana al dedo, con un poco de margen.
  const personAt = (x, y) => touchable.filter(t => t.c.id !== 'otoosan' && Math.abs(x - t.x) < t.w + 6 && y > t.y - t.h - 6 && y < t.y + 12).sort((a, b) => Math.abs(x - a.x) - Math.abs(x - b.x) || b.y - a.y)[0]?.c.id || null;

  return { pick, screen, personAt, resize, draw, drawMap, icon, recenter: () => { cam.x = null; gait.clear(); } };
}
