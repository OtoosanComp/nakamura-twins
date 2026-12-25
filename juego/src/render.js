// Dibujo en Canvas. Todo se pinta una vez en lienzos ocultos y luego solo se copia: menos trabajo, menos calor.
// El bosque usa la lámina de naturaleza (atlas.js). Los personajes siguen siendo provisionales hasta la fase C.
import { MAP, HOME, HW, HH, CLEARING } from './config.js';
import { ATLAS } from './atlas.js';
import { RIVER, FORDS, TRAILS, LANDMARKS, CELL, hash, noise, resourcesNear, toScreen } from './world.js';
import { makeScenery } from './scenery.js';
import { activity } from './sim.js';

const LOOKS = {
  otoosan: { hair: '#2b2830', shade: '#1d1b22', eye: '#4a3a33', cloth: '#30384c', trim: '#55617d' },
  lavender: { hair: '#b9a2e2', shade: '#9179bf', eye: '#3c9a58', cloth: '#2c2836', trim: '#b9a2e2', accent: '#26222e', cat: true },
  copper: { hair: '#bb5a36', shade: '#8f3f25', eye: '#3c9a58', cloth: '#2f282c', trim: '#c9714c', accent: '#8f3f25', cat: true, long: true },
};
const CHUNK = 256; // el suelo se pinta por trozos, solo cerca de la cámara

export function createRenderer(canvas, art) {
  const cx = canvas.getContext('2d', { alpha: false });
  let W = 0, H = 0, D = 1, sprites = new Map(), chunks = new Map(), scenery = null, buckets = null;
  const cam = { x: null, y: null };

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
  const lookOf = r => (r.amount > 0 ? r.look : r.type === 'tree' ? 'stump' : r.type === 'berry' ? 'bush' : null);

  // Personaje provisional. pose: 0 quieta, 1 y 2 caminar, 3 sentada.
  function person(look, back, pose) {
    return sprite(`c${look}${back}${pose}`, 72, 84, 36, 74, g => {
      const L = LOOKS[look], sit = pose === 3, y = sit ? 9 : pose === 0 ? 0 : -1, swing = pose === 1 ? 3 : pose === 2 ? -3 : 0;
      const tail = () => {
        if (!L.cat) return;
        const path = () => { g.beginPath(); g.moveTo(5, -18 + y); g.bezierCurveTo(16, -10 + y, 25, -16 + y, 23 + swing / 2, -31 + y); };
        path(); g.lineWidth = 6; g.strokeStyle = L.hair; g.stroke();
        g.beginPath(); g.moveTo(23.3 + swing / 2, -27 + y); g.lineTo(23 + swing / 2, -31 + y); g.strokeStyle = L.accent; g.stroke();
      };
      blob(g, '#0004', 0, 0, 14, 6);
      if (!back) tail();
      if (L.long && !back) { blob(g, L.shade, 0, -31 + y, 14, 18); }
      g.lineWidth = 6; g.strokeStyle = '#1f1d26'; g.beginPath();
      if (sit) { g.moveTo(-4, -5); g.lineTo(-10, -1); g.moveTo(4, -5); g.lineTo(10, -1); } else { g.moveTo(-4, -15); g.lineTo(-4 + swing, -2); g.moveTo(4, -15); g.lineTo(4 - swing, -2); }
      g.stroke();
      g.fillStyle = L.cloth; g.beginPath(); g.roundRect(-9, -33 + y, 18, 21, 6); g.fill();
      g.lineWidth = 5; g.strokeStyle = L.cloth; g.beginPath(); g.moveTo(-8, -29 + y); g.lineTo(-12 - swing / 2, -18 + y); g.moveTo(8, -29 + y); g.lineTo(12 - swing / 2, -18 + y); g.stroke();
      blob(g, '#f1d9c8', -12 - swing / 2, -16 + y, 2.4); blob(g, '#f1d9c8', 12 - swing / 2, -16 + y, 2.4);
      if (!back) { g.lineWidth = 1.5; g.strokeStyle = L.trim; g.beginPath(); g.moveTo(0, -31 + y); g.lineTo(0, -14 + y); g.stroke(); }
      const hy = -43 + y;
      if (L.cat) for (const k of [-1, 1]) { // orejas: parte del cuerpo, del color del cabello
        poly(g, L.hair, 3 * k, hy - 9, 13 * k, hy - 21, 13 * k, hy - 3); poly(g, '#e6b3ab', 6.5 * k, hy - 9, 11.3 * k, hy - 16, 11.3 * k, hy - 5);
        poly(g, L.accent, 10.8 * k, hy - 18.4, 13 * k, hy - 21, 13 * k, hy - 14.5);
      }
      blob(g, L.shade, 0, hy + 1, 13, L.cat ? 14 : 12);
      if (back) {
        blob(g, L.hair, 0, hy, 13, 13);
        if (L.long) { g.fillStyle = L.hair; g.beginPath(); g.roundRect(-13, hy, 26, 28, 9); g.fill(); g.strokeStyle = L.shade; g.lineWidth = 1.5; for (const x of [-5, 1, 6]) { g.beginPath(); g.moveTo(x, hy + 4); g.lineTo(x, hy + 24); g.stroke(); } }
        else if (L.cat) { g.fillStyle = L.hair; g.beginPath(); g.roundRect(-13, hy, 26, 13, 5); g.fill(); }
        tail(); return;
      }
      blob(g, '#f1d9c8', 0, hy + 2, 10, 10);
      if (sit) { g.strokeStyle = L.eye; g.lineWidth = 1.6; g.beginPath(); g.arc(-4.3, hy + 2.5, 2.2, 0.2, 2.9); g.moveTo(6.4, hy + 3); g.arc(4.3, hy + 2.5, 2.2, 0.2, 2.9); g.stroke(); }
      else for (const k of [-1, 1]) { blob(g, L.eye, 4.3 * k, hy + 3, 2, 2.8); blob(g, '#fff', 4.3 * k - 0.7, hy + 2, 0.7); }
      g.fillStyle = L.hair; g.beginPath(); g.arc(0, hy, 13, Math.PI, 0); g.lineTo(11, hy + 1); g.lineTo(7, hy - 3); g.lineTo(3, hy); g.lineTo(-2, hy - 4); g.lineTo(-6, hy); g.lineTo(-11, hy + 1); g.closePath(); g.fill();
      if (L.cat) for (const k of [-1, 1]) { g.fillStyle = L.hair; g.beginPath(); g.roundRect(k < 0 ? -13.5 : 9, hy - 2, 4.5, L.long ? 30 : 13, 2.2); g.fill(); }
    });
  }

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

  function draw(s, dt, time) {
    const p = s.player, k = cam.x === null ? 1 : 1 - Math.exp(-dt * 9);
    cam.x = cam.x === null ? p.x : cam.x + (p.x - cam.x) * k; cam.y = cam.y === null ? p.y : cam.y + (p.y - cam.y) * k;
    const c0 = toScreen(cam.x, cam.y), ox = W / 2 - c0.x, oy = H * 0.52 - c0.y;
    const at = o => { const q = toScreen(o.x, o.y); return { x: q.x + ox, y: q.y + oy }; };
    if (!scenery) prepare(s);
    cx.setTransform(D, 0, 0, D, 0, 0);
    ground(ox, oy); ripples(ox, oy, time);

    const items = [], pp = at(p);
    const seen = q => q.x > -110 && q.x < W + 110 && q.y > -30 && q.y < H + 180;
    const add = (o, name, size) => { const q = at(o); if (seen(q)) items.push({ z: o.x + o.y, q, name, size }); };
    for (const b of buckets) {
      if (b.q.x + ox < -230 || b.q.x + ox > W + 230 || b.q.y + oy < -90 || b.q.y + oy > H + 240) continue;
      for (const o of b.tall) add(o, o.name, o.size);
      if (b.i >= 0 && b.j >= 0 && b.i < MAP / CELL && b.j < MAP / CELL) for (const r of resourcesNear(s, (b.i + 0.5) * CELL, (b.j + 0.5) * CELL, 0)) { const name = lookOf(r); if (name) add(r, name); }
    }
    for (const b of [...s.structures, ...LANDMARKS]) add(b, b.type);
    const people = [p, ...s.twins, ...s.children.slice(0, s.settings.visibleChildren)];
    for (const c of people) { const q = at(c); if (seen(q)) items.push({ z: c.x + c.y, q, c }); }
    items.sort((a, b) => a.z - b.z); // lo que está más abajo tapa a lo que está detrás

    const pz = p.x + p.y;
    for (const { z, q, name, size, c } of items) {
      if (name) {
        const sp = piece(name, size ? Math.round(size * 10) / 10 : 1), up = q.y - pp.y;
        const hides = z > pz && sp.h > 80 && name !== 'waterfall' && Math.abs(q.x - pp.x) < sp.w * 0.42 && up > 0 && up < sp.h * 0.92;
        if (hides) cx.globalAlpha = 0.4;
        put(sp, q.x, q.y); cx.globalAlpha = 1; continue;
      }
      const child = c.id.startsWith('child'), look = c.hair || 'otoosan', f = c.face || { x: 1, y: 1 };
      const sx = f.x - f.y, back = f.x + f.y < -0.25 * Math.hypot(f.x, f.y);
      const pose = c.act?.kind === 'rest' && c.act.there ? 3 : c.moving ? 1 + (Math.floor(time * 7) % 2) : 0;
      const k = child ? 0.66 : 1;
      cx.save(); cx.translate(q.x, q.y); cx.scale(sx < 0 ? -k : k, k); put(person(look, back, pose), 0, 0); cx.restore();
    }
    // Nombres: siempre los adultos; de las hijas, solo la más cercana, para no llenar la pantalla de texto.
    const far = c => Math.hypot(c.x - p.x, c.y - p.y);
    const near = people.filter(c => c.id.startsWith('child') && far(c) < 3).sort((a, b) => far(a) - far(b))[0];
    for (const { q, c } of items) if (c) {
      const child = c.id.startsWith('child');
      if (child && c !== near) continue;
      put(label(c.name, child ? 10 : 11, true), q.x, q.y - (child ? 46 : 68));
      if (c !== p && !child && !(c.act?.follow && c.act.there)) put(label(activity(c), 9, false), q.x, q.y + 16);
    }
  }

  // Mapa general para la ventana del reloj.
  function drawMap(target, s) {
    if (!scenery) prepare(s);
    const w = 720, g = target.getContext('2d'), k = w / (MAP * HW * 2), at = o => { const q = toScreen(o.x, o.y); return { x: q.x * k + w / 2, y: q.y * k }; };
    target.width = w; target.height = w / 2;
    iso(g, k, w / 2, 0); g.fillStyle = '#7f9150'; g.fillRect(0, 0, MAP, MAP); g.save(); g.beginPath(); g.rect(0, 0, MAP, MAP); g.clip();
    g.fillStyle = '#4b6236'; for (const r of s.resources) if (r.type === 'tree' && r.amount) { g.beginPath(); g.arc(r.x, r.y, 0.95, 0, 7); g.fill(); }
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
    marks.push(mark({ x: 80, y: 77 }, 'El lago', '#8fc4bf', 5), mark(s.structures[0] || HOME, s.structures.length ? 'Campamento' : 'El claro', '#e0905c', 7), ...s.twins.map(c => mark(c, c.name, LOOKS[c.hair].hair, 8)), mark(s.player, 'Tú', '#6f8fd0', 9));
    marks.reverse().forEach(name);
  }

  const icon = name => { const [x, y, w, h] = ATLAS[name], c = document.createElement('canvas'); c.width = c.height = 64; const k = 64 / Math.max(w, h); c.getContext('2d').drawImage(art, x, y, w, h, (64 - w * k) / 2, (64 - h * k) / 2, w * k, h * k); return c.toDataURL(); };

  return { resize, draw, drawMap, icon, recenter: () => { cam.x = null; } };
}
