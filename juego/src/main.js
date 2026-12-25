// Arranque, controles, interfaz y bucle principal.
import { RECIPES, ITEM_NAMES, MAX_CHILDREN } from './config.js';
import { load, save, newState, normalize, serialize } from './state.js';
import { tick, applyOffline, sleep, gather, nearbyTarget, eat, drink, care, craft, canCraft, costText, familyEvent, mood, activity, isCritical } from './sim.js';
import { ATLAS_URL } from './atlas.js';
import { CAST_URL } from './cast.js';
import { navOf } from './world.js';
import { createRenderer } from './render.js';

const $ = id => document.getElementById(id);
const store = { // en algunos navegadores el solo hecho de tocar localStorage lanza un error
  getItem: k => window.localStorage.getItem(k), setItem: (k, v) => window.localStorage.setItem(k, v), removeItem: k => window.localStorage.removeItem(k),
};
let { state: s, status } = load(store);
let canSave = status !== 'nostorage';
applyOffline(s);
const art = new Image(), castArt = new Image(), view = createRenderer($('world'), art, castArt);
let ready = false;
const resize = () => { if (ready) { view.resize(s.settings.quality); view.draw(s, 0, 0); } };

// ---------- Avisos y ventanas ----------
let toastTimer;
function toast(t) { $('toast').textContent = t; $('toast').classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('show'), 2400); }
const paused = () => $('modal').classList.contains('show');
function close() { $('modal').classList.remove('show'); hud(true); }
function modal(title, text, options = []) {
  $('mt').textContent = title; $('mp').textContent = text;
  $('mb').replaceChildren(...options.map(o => {
    const b = document.createElement('button'); b.textContent = o.label; b.disabled = !!o.off; b.classList.toggle('on', !!o.on);
    b.onclick = () => { close(); o.fn(); hud(true); }; // cerrar primero: así una opción puede abrir otra ventana
    return b;
  }));
  $('modal').classList.add('show'); $('close').focus({ preventScroll: true });
}
function persist(manual) {
  const ok = save(store, s);
  if (manual) toast(ok ? 'Partida guardada.' : 'Este navegador no permite guardar la partida.');
  else if (!ok && canSave) toast('No se pudo guardar la partida.');
  canSave = ok;
}

// ---------- Panel superior ----------
const ICONS = { wood: 'iconWood', stone: 'iconStone', fiber: 'grass2', berries: 'iconBerry', water: 'iconWater', rope: 'iconRope' }, img = {};
const TARGET = { tree: ['🪓', 'Talar'], log: ['wood', 'Leña'], stone: ['stone', 'Piedra'], boulder: ['stone', 'Picar'], berry: ['berries', 'Bayas'], grass: ['fiber', 'Fibra'], water: ['water', 'Agua'] };
const last = {};
const put = (id, html) => { if (last[id] !== html) { last[id] = html; $(id).innerHTML = html; } }; // solo textos propios, nunca datos guardados
function bar(icon, name, v, high) { // high = 100 es bueno (energía)
  const bad = high ? 100 - v : v, n = Math.round(v);
  return `<span class="need" role="img" aria-label="${name} ${n}"><i>${icon}</i><span class="track"><span class="fill ${bad > 85 ? 'bad' : bad > 65 ? 'warn' : ''}" style="width:${n}%"></span></span></span>`;
}
function hud(force) {
  if (force) for (const k in last) delete last[k];
  const h = Math.floor(s.minute / 60), m = Math.floor(s.minute % 60 / 10) * 10;
  put('clock', `🗺️ <b>Día ${s.day}</b> ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
  put('needs', [s.player, ...s.twins].map(c => `<b>${c.name}</b>${bar('🍖', 'Hambre', c.needs.hunger)}${bar('💧', 'Sed', c.needs.thirst)}${bar('⚡', 'Energía', c.needs.energy, true)}`).join(''));
  put('inventory', Object.keys(ICONS).map(k => `<span role="img" aria-label="${ITEM_NAMES[k]} ${s.inventory[k]}">${img[k]} ${s.inventory[k]}</span>`).join(''));
  const t = nearbyTarget(s), [icon, name] = t ? TARGET[t.kind] : ['✋', 'Recoger'];
  put('action', `<i>${img[icon] || icon}</i>${name}`); $('action').classList.toggle('ready', !!t);
  const p = s.player.needs;
  put('hint', !isCritical(s.player) ? '' : p.thirst >= 90 ? 'Tienes mucha sed: caminas más lento. Bebe en el río.' : p.hunger >= 90 ? 'Tienes mucha hambre: caminas más lento. Come bayas.' : 'Estás sin fuerzas: caminas más lento. Duerme un poco.');
}

// ---------- Botones ----------
const say = fn => () => { toast(fn()); hud(true); };
$('action').onclick = say(() => gather(s));
$('eat').onclick = say(() => eat(s, s.player));
$('drink').onclick = say(() => drink(s, s.player));
$('care').onclick = say(() => care(s));
$('craft').onclick = () => modal('Fabricar', 'Lo construido aparece en el espacio libre más cercano.', Object.keys(RECIPES).map(id => ({
  label: `${RECIPES[id].name}\n${costText(id)}`, off: !canCraft(s, id), fn: () => { toast(craft(s, id)); persist(); },
})));
$('family').onclick = $('needs').onclick = () => {
  const all = [...s.twins, ...s.children];
  modal('Familia', all.map(c => `${c.name}: ${mood(c)}. ${activity(c)}.\nHambre ${Math.round(c.needs.hunger)} · Sed ${Math.round(c.needs.thirst)} · Energía ${Math.round(c.needs.energy)} · Compañía ${Math.round(100 - c.needs.social)} · Diversión ${Math.round(100 - c.needs.fun)}`).join('\n\n'), [
    ...all.flatMap(c => [
      { label: `Dar bayas a ${c.name}`, off: s.inventory.berries < 1, fn: () => toast(eat(s, c)) },
      { label: `Dar agua a ${c.name}`, off: s.inventory.water < 1, fn: () => toast(drink(s, c)) },
    ]),
    { label: `Evento familiar (prueba)\n${s.children.length} de ${MAX_CHILDREN} hijas`, off: s.children.length >= MAX_CHILDREN, fn: askEvent },
  ]);
};
const askEvent = () => modal('Evento familiar', 'Es opcional y solo ocurre si lo confirmas aquí. Esta versión de prueba añade una niña a la familia.', [
  { label: 'Sí, ampliar la familia', fn: () => { toast(familyEvent(s)); persist(); } }]);
$('clock').onclick = () => {
  modal('Mapa', 'Toca fuera para volver.'); const c = document.createElement('canvas'); c.id = 'map'; c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'Mapa del bosque');
  $('mb').append(c); view.drawMap(c, s);
};
$('sleep').onclick = () => modal('Dormir', 'La familia descansa hasta las 08:00. Recuperan energía, pero despiertan con algo de hambre y sed.', [
  { label: 'Dormir', fn: () => { sleep(s); persist(); toast(`Día ${s.day}. La familia descansó.`); } }]);
function settings() {
  const o = s.settings, pick = (key, value, label) => ({ label, on: o[key] === value, fn: () => { o[key] = value; resize(); persist(); settings(); } });
  modal('Ajustes', canSave ? 'Si el teléfono se calienta, usa 30 FPS y calidad baja.' : 'Este navegador no permite guardar: la partida se perderá al cerrar.', [
    pick('fps', 30, '30 FPS (fresco)'), pick('fps', 60, '60 FPS (fluido)'),
    pick('quality', 1, 'Calidad baja'), pick('quality', 1.5, 'Calidad media'), pick('quality', 2, 'Calidad alta'),
    pick('visibleChildren', 3, 'Mostrar 3 hijas'), pick('visibleChildren', 5, 'Mostrar 5 hijas'), pick('visibleChildren', 7, 'Mostrar 7 hijas'),
    pick('meter', !o.meter, o.meter ? 'Ocultar medidor' : 'Mostrar medidor'),
    { label: 'Guardar ahora', fn: () => persist(true) },
    { label: 'Nueva partida', fn: () => modal('¿Empezar de cero?', 'Se borrará la partida actual. No se puede deshacer.', [{ label: 'Borrar y empezar', fn: () => {
      const keep = s.settings; s = newState(); s.settings = keep; navOf(s); view.recenter(); persist(); persist(); toast('Nueva partida.'); // dos veces: también renueva el respaldo
    } }]) },
  ]);
}
$('settings').onclick = settings;
$('close').onclick = close;
$('modal').onclick = e => { if (e.target === $('modal')) close(); };

// ---------- Joystick y teclado ----------
const joy = { x: 0, y: 0 }, keys = new Set();
let finger = null;
const stick = $('joy');
function moveJoy(e) {
  const r = stick.getBoundingClientRect(), max = r.width * 0.33;
  let x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2; const l = Math.hypot(x, y);
  if (l > max) { x *= max / l; y *= max / l; }
  joy.x = x / max; joy.y = y / max; $('knob').style.transform = `translate(${x}px,${y}px)`;
}
function stopJoy() { finger = null; joy.x = joy.y = 0; $('knob').style.transform = ''; }
stick.onpointerdown = e => { if (finger !== null) return; finger = e.pointerId; stick.setPointerCapture(finger); moveJoy(e); };
stick.onpointermove = e => { if (e.pointerId === finger) moveJoy(e); };
stick.onpointerup = stick.onpointercancel = stick.onlostpointercapture = e => { if (e.pointerId === finger) stopJoy(); };
addEventListener('keydown', e => { if (e.key === 'Escape') close(); keys.add(e.key.toLowerCase()); });
addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => { keys.clear(); stopJoy(); });
addEventListener('contextmenu', e => e.preventDefault());
const down = (a, b) => (keys.has(a) || keys.has(b) ? 1 : 0);
const input = () => ({ x: joy.x + down('d', 'arrowright') - down('a', 'arrowleft'), y: joy.y + down('s', 'arrowdown') - down('w', 'arrowup') });

// ---------- Bucle ----------
let frame = 0, before = 0, time = 0, hudAt = 0, saveAt = 30, count = 0, cost = 0, meterAt = 0;
function loop(now) {
  frame = requestAnimationFrame(loop);
  const gap = now - before;
  if (gap < 1000 / s.settings.fps - 4) return; // límite de FPS: el teléfono descansa entre cuadros
  before = now;
  if (paused()) return;
  const t0 = performance.now(), dt = Math.min(0.1, gap / 1000);
  time += dt; tick(s, input(), dt); view.draw(s, dt, time);
  if (time > hudAt) { hudAt = time + 0.4; hud(); }
  if (time > saveAt) { saveAt = time + 30; persist(); }
  cost += performance.now() - t0; count++;
  if (now - meterAt > 1000) {
    $('meter').textContent = s.settings.meter ? `${Math.round(count * 1000 / (now - meterAt))} FPS · ${(cost / count).toFixed(1)} ms` : '';
    meterAt = now; count = cost = 0;
  }
}
function start() { if (ready && !frame && !document.hidden) { before = meterAt = performance.now(); count = cost = 0; frame = requestAnimationFrame(loop); } }
function stop() { cancelAnimationFrame(frame); frame = 0; keys.clear(); stopJoy(); }
document.addEventListener('visibilitychange', () => { // al salir: guardar y parar del todo; al volver: ponerse al día
  if (document.hidden) { s.lastSeen = Date.now(); persist(); stop(); } else { applyOffline(s); hud(true); start(); }
});
addEventListener('pagehide', () => { s.lastSeen = Date.now(); persist(); });
addEventListener('pageshow', start);
addEventListener('resize', resize);

async function boot() {
  art.src = ATLAS_URL; castArt.src = CAST_URL;
  try { await Promise.all([art.decode(), castArt.decode()]); } catch { if (!art.naturalWidth || !castArt.naturalWidth) { $('hint').textContent = 'No se pudieron cargar las imágenes. Vuelve a abrir el juego.'; return; } }
  for (const k in ICONS) img[k] = `<img src="${view.icon(ICONS[k])}" alt="">`;
  $('eat').firstChild.innerHTML = img.berries; $('drink').firstChild.innerHTML = img.water;
  navOf(s); // prepara las rutas antes de empezar, no a mitad del juego
  ready = true; resize(); hud(); start();
  toast({ new: 'Explora, reúne recursos y cuida a tu familia.', ok: 'Bienvenido de vuelta.', migrated: 'Partida de la versión 0.2 recuperada.', backup: 'La partida estaba dañada. Se recuperó la copia anterior.',
    lost: 'La partida guardada estaba dañada. Empiezas una nueva.', nostorage: 'Este navegador no permite guardar la partida.' }[status]);
}
boot();
window.FTN = { get state() { return s; }, set state(v) { s = v; }, tick: (i, dt) => tick(s, i, dt), normalize, serialize }; // para pruebas
