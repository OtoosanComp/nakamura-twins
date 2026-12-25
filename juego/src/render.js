// Dibujo en Canvas. Todo se pinta una vez en lienzos ocultos y luego solo se copia: menos trabajo, menos calor.
// El arte es provisional; en las fases B y C estos sprites se sustituyen por PNG sin tocar las reglas.
import { MAP, HW, HH, RIVER_HALF } from './config.js';
import { RIVER, toScreen } from './world.js';
import { activity } from './sim.js';

const LOOKS = {
  otoosan: { hair: '#2b2830', shade: '#1d1b22', eye: '#4a3a33', cloth: '#30384c', trim: '#55617d' },
  lavender: { hair: '#b9a2e2', shade: '#9179bf', eye: '#3c9a58', cloth: '#2c2836', trim: '#b9a2e2', accent: '#26222e', cat: true },
  copper: { hair: '#bb5a36', shade: '#8f3f25', eye: '#3c9a58', cloth: '#2f282c', trim: '#c9714c', accent: '#8f3f25', cat: true, long: true },
};
const PAD = 40;

export function createRenderer(canvas) {
  const cx = canvas.getContext('2d', { alpha: false });
  let W = 0, H = 0, D = 1, sprites = new Map(), ground = null;
  const cam = { x: null, y: null };

  function resize(quality) {
    const d = Math.min(window.devicePixelRatio || 1, quality);
    if (d !== D) sprites = new Map();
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

  function paintGround() {
    const c = document.createElement('canvas'); c.width = MAP * HW * 2 + PAD * 2; c.height = MAP * HH * 2 + PAD * 2;
    const g = c.getContext('2d', { alpha: false });
    g.fillStyle = '#2f4a34'; g.fillRect(0, 0, c.width, c.height);
    g.setTransform(HW, HH, -HW, HH, MAP * HW + PAD, PAD); // a partir de aquí se dibuja en losetas
    const tones = ['#5f8052', '#618354', '#5c7d50', '#638656'];
    for (let y = 0; y < MAP; y++) for (let x = 0; x < MAP; x++) { g.fillStyle = tones[(x * 7 + y * 13 + x * y) % 4]; g.fillRect(x, y, 1.03, 1.03); }
    g.lineCap = g.lineJoin = 'round';
    for (const [w, color] of [[RIVER_HALF * 2 + 0.5, '#8a8a64'], [RIVER_HALF * 2, '#4f8fa3'], [RIVER_HALF, '#5fa3b5']]) {
      g.beginPath(); RIVER.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.lineWidth = w; g.strokeStyle = color; g.stroke();
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    return c;
  }

  const blob = (g, color, x, y, rx, ry = rx, a = 0) => { g.fillStyle = color; g.beginPath(); g.ellipse(x, y, rx, ry, a, 0, 7); g.fill(); };
  const poly = (g, color, ...p) => { g.fillStyle = color; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fill(); };

  const PROPS = {
    tree: [80, 100, 40, 88, g => { blob(g, '#0003', 0, 0, 18, 8); g.fillStyle = '#5b4632'; g.fillRect(-5, -30, 10, 31); blob(g, '#2f5c3b', 0, -48, 27, 25); blob(g, '#3d7047', -8, -56, 19, 17); blob(g, '#4f8553', -11, -62, 10, 8); }],
    stump: [40, 30, 20, 20, g => { blob(g, '#0003', 0, 1, 12, 6); g.fillStyle = '#5b4632'; g.fillRect(-8, -9, 16, 10); blob(g, '#5b4632', 0, 1, 8, 4); blob(g, '#c3a071', 0, -9, 8, 4); }],
    stone: [50, 40, 25, 28, g => { blob(g, '#0003', 0, 1, 18, 7); poly(g, '#7f857d', -16, 0, -12, -13, 0, -18, 13, -12, 16, 0, 6, 5, -8, 5); poly(g, '#a5aaa0', -12, -13, 0, -18, 13, -12, 2, -7); }],
    berry: [56, 50, 28, 36, g => bush(g, true)],
    bush: [56, 50, 28, 36, g => bush(g, false)],
    grass: [30, 34, 15, 28, g => { g.strokeStyle = '#a9c17f'; g.lineWidth = 2.5; for (const x of [-9, -4, 1, 6, 10]) { g.beginPath(); g.moveTo(x / 3, 0); g.quadraticCurveTo(x / 2, -10, x, -18 + Math.abs(x)); g.stroke(); } }],
    fire: [60, 60, 30, 42, g => { blob(g, '#0003', 0, 2, 22, 10); for (let i = 0; i < 9; i++) blob(g, '#8b8f88', Math.cos(i * 0.7) * 17, Math.sin(i * 0.7) * 8, 5, 4); g.strokeStyle = '#5b4632'; g.lineWidth = 5; g.beginPath(); g.moveTo(-9, 2); g.lineTo(8, -5); g.moveTo(9, 2); g.lineTo(-8, -5); g.stroke(); poly(g, '#d9813c', -9, -3, -4, -20, 0, -14, 4, -28, 10, -3); poly(g, '#f2cf84', -4, -3, 1, -15, 5, -3); }],
    shelter: [130, 110, 65, 82, g => { blob(g, '#0003', 0, 4, 54, 24); poly(g, '#3b3026', -34, 14, -10, -56, 14, 26); poly(g, '#5c7d45', -10, -56, 14, 26, 52, 4, 26, -66); poly(g, '#6d9152', -10, -56, 2, -15, 39, -31, 26, -66); g.strokeStyle = '#7d6044'; g.lineWidth = 5; g.beginPath(); g.moveTo(-36, 16); g.lineTo(-7, -64); g.moveTo(16, 28); g.lineTo(-13, -64); g.stroke(); }],
  };
  function bush(g, berries) {
    blob(g, '#0003', 0, 1, 20, 8); blob(g, '#375f38', 0, -11, 19, 15); blob(g, '#467545', -5, -16, 12, 9);
    if (berries) for (const [x, y] of [[-9, -8], [0, -16], [9, -11], [2, -5], [-4, -21]]) blob(g, '#c0465f', x, y, 3);
  }
  const prop = name => { const [w, h, ax, ay, paint] = PROPS[name]; return sprite('p' + name, w, h, ax, ay, paint); };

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

  function draw(s, dt, time) {
    const p = s.player, k = cam.x === null ? 1 : 1 - Math.exp(-dt * 9);
    cam.x = cam.x === null ? p.x : cam.x + (p.x - cam.x) * k; cam.y = cam.y === null ? p.y : cam.y + (p.y - cam.y) * k;
    const c0 = toScreen(cam.x, cam.y), ox = W / 2 - c0.x, oy = H * 0.52 - c0.y;
    const at = o => { const q = toScreen(o.x, o.y); return { x: q.x + ox, y: q.y + oy }; };
    ground ||= paintGround();
    cx.setTransform(D, 0, 0, D, 0, 0);
    cx.fillStyle = '#2f4a34'; cx.fillRect(0, 0, W, H);
    cx.drawImage(ground, ox - MAP * HW - PAD, oy - PAD);

    const items = [], pp = at(p);
    const seen = q => q.x > -70 && q.x < W + 70 && q.y > -40 && q.y < H + 100;
    for (const r of s.resources) {
      const name = r.amount > 0 ? r.type : r.type === 'tree' ? 'stump' : r.type === 'berry' ? 'bush' : null;
      const q = at(r); if (name && seen(q)) items.push({ z: r.x + r.y, q, name });
    }
    for (const b of s.structures) { const q = at(b); if (seen(q)) items.push({ z: b.x + b.y, q, name: b.type }); }
    const people = [p, ...s.twins, ...s.children.slice(0, s.settings.visibleChildren)];
    for (const c of people) { const q = at(c); if (seen(q)) items.push({ z: c.x + c.y, q, c }); }
    items.sort((a, b) => a.z - b.z); // lo que está más abajo tapa a lo que está detrás

    const pz = p.x + p.y;
    for (const { z, q, name, c } of items) {
      if (name) {
        const hides = (name === 'tree' || name === 'shelter') && z > pz && Math.abs(q.x - pp.x) < 34 && q.y - pp.y < 80;
        if (hides) cx.globalAlpha = 0.45;
        put(prop(name), q.x, q.y); cx.globalAlpha = 1; continue;
      }
      const child = c.id.startsWith('child'), look = c.hair || 'otoosan', f = c.face || { x: 1, y: 1 };
      const sx = f.x - f.y, back = f.x + f.y < -0.25 * Math.hypot(f.x, f.y);
      const pose = c.act?.kind === 'rest' && c.act.there ? 3 : c.moving ? 1 + (Math.floor(time * 7) % 2) : 0;
      const size = child ? 0.66 : 1;
      cx.save(); cx.translate(q.x, q.y); cx.scale(sx < 0 ? -size : size, size); put(person(look, back, pose), 0, 0); cx.restore();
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

  return { resize, draw, recenter: () => { cam.x = null; } };
}
