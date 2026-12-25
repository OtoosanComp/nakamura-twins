// Arranque, controles, interfaz y bucle principal.
import { RECIPES, BUILDS, GROUPS, DISHES, FOOD, BEASTS, ITEM_NAMES, MAX_CHILDREN } from './config.js';
import { load, save, newState, normalize, serialize } from './state.js';
import { tick, applyOffline, sleep, gather, nearbyTargets, eat, drink, care, gift, craft, canCraft, familyEvent, mood, activity, isCritical, fallsAsleep } from './sim.js';
import { ATLAS_URL } from './atlas.js';
import { CAST_URL } from './cast.js';
import { KIT_URL } from './kit.js';
import { navOf, dist } from './world.js';
import { TURNS, isChild, phaseOf, shownFamily, snap, cannotPlace, placePlan, buildAt, removeBuild, plantAt, uproot } from './camp.js';
import { GOALS, foodLeft, bestFood, canCook, cook, biting, stockAnimals } from './farm.js';
import { createRenderer, ZOOM } from './render.js';

const $ = id => document.getElementById(id);
const store = { // en algunos navegadores el solo hecho de tocar localStorage lanza un error
  getItem: k => window.localStorage.getItem(k), setItem: (k, v) => window.localStorage.setItem(k, v), removeItem: k => window.localStorage.removeItem(k),
};
let { state: s, status } = load(store);
let canSave = status !== 'nostorage';
applyOffline(s); stockAnimals(s);
let view = null, ready = false, time = 0; // view: el dibujo; se crea cuando ya cargaron las imágenes

// ---------- Pantalla ----------
// Se juega en horizontal. Si el teléfono está en vertical, el juego se gira por dentro y basta con ladear el teléfono.
let turned = false, typing = false;
function layout() {
  const w = window.innerWidth, h = window.innerHeight; turned = s.settings.view === 'wide' && h > w && !typing && matchMedia('(pointer: coarse)').matches;
  const [W, H] = turned ? [h, w] : [w, h], g = $('game'); g.classList.toggle('turn', turned); g.style.width = W + 'px'; g.style.height = H + 'px';
  if (ready) { view.resize(s.settings.quality, W, H); view.draw(s, 0, time, null, chosen); }
}
const spot = e => (turned ? { x: e.clientY, y: window.innerWidth - e.clientX } : { x: e.clientX, y: e.clientY }); // punto tocado, ya en el juego
function zoomTo(z, now) { s.settings.zoom = Math.max(ZOOM.min, Math.min(ZOOM.max, z)); view.zoom(s.settings.zoom, now); }

// ---------- Avisos y ventanas ----------
let toastTimer;
function toast(t, ms = 2400) { if (!t) return; $('toast').textContent = t; $('toast').classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('show'), ms); }
const paused = () => dreaming || $('modal').classList.contains('show');
function close() { $('modal').classList.remove('show'); if (typing) { typing = false; layout(); } hud(true); }
// options: { label, fn, on, off, pic, note, stay }. stay: no cierra la ventana al tocarla.
function modal(title, text, options = [], wide = false) {
  $('mt').textContent = title; $('mp').textContent = text; $('mb').className = options.some(o => o.pic) ? 'cards' : ''; $('tabs').replaceChildren(); $('dialog').classList.toggle('wide', wide);
  $('mb').replaceChildren(...options.map(button)); if (!$('modal').classList.contains('show')) $('dialog').scrollTop = 0;
  $('modal').classList.add('show'); $('close').focus({ preventScroll: true });
}
function button(o) {
  const b = document.createElement('button'); b.disabled = !!o.off; b.classList.toggle('on', !!o.on);
  if (o.pic) { const i = document.createElement('i'), d = document.createElement('span'), n = document.createElement('b'), c = document.createElement('small'); i.innerHTML = pic(o.pic); n.textContent = o.label; c.textContent = o.note || ''; d.append(n, c); b.append(i, d); } else b.textContent = o.label;
  b.onclick = () => { if (!o.stay) close(); o.fn?.(); if (!o.stay) hud(true); }; // cerrar primero: así una opción puede abrir otra ventana
  return b;
}
function persist(manual) {
  const ok = save(store, s);
  if (manual) toast(ok ? 'Partida guardada.' : 'Este navegador no permite guardar la partida.');
  else if (!ok && canSave) toast('No se pudo guardar la partida.');
  canSave = ok;
}

// ---------- Panel superior ----------
const ICONS = { wood: 'plank', stone: 'iconStone', fiber: 'grass2', berries: 'basket', water: 'bucket', fish: 'fish', rope: 'iconRope', rod: 'rodIcon', seeds: 'seeds', veg: 'veg', egg: 'egg', milk: 'milk', wool: 'wool', scarf: '🧣', meat: 'meat', grill: 'grill', roast: 'roast', soup: 'soup' };
const USES = { wood: 'Para construir', stone: 'Para construir', fiber: 'Para construir y hacer cuerda', berries: 'Se comen al momento', water: 'Para beber, regar y cocinar', fish: 'Ásalo en la fogata', rope: 'Para la caña y el tendedero', rod: 'Pesca en el río o el lago', seeds: 'Siémbralas en un huerto', veg: 'Se comen o se hacen sopa', egg: 'Para la sopa de huevo',
  milk: 'Quita hambre y sed', wool: 'Teje una bufanda', scarf: 'Regálasela a alguien', meat: 'Ásala en la fogata', grill: 'A las nekomimis les encanta', roast: 'Llena mucho', soup: 'Quita hambre y algo de sed' };
const pics = {}, pic = name => (pics[name] ||= /^[a-z]/i.test(name) ? `<img src="${view.icon(name)}" alt="">` : name), item = k => pic(ICONS[k]);
const TARGET = { tree: ['axe', 'Talar'], log: ['axe', 'Leña'], stone: ['iconStone', 'Piedra'], boulder: ['iconStone', 'Picar'], berry: ['basket', 'Bayas'], grass: ['grass2', 'Fibra'], water: ['bucket', 'Agua'],
  pickup: ['log', 'Cargar'], putdown: ['log', 'Dejar'], store: ['chest', 'Guardar'], give: ['log', 'Entregar'], supply: ['blueprint', 'Entregar'], hammer: ['hammer', 'Martillar'], missing: ['blueprint', 'Falta…'], bed: ['bed', 'Acostarse'], up: ['bed', 'Levantarse'],
  cast: ['rodIcon', 'Pescar'], cook: ['soup', 'Cocinar'], feed: ['basket', 'Alimentar'], hunt: ['axe', 'Cazar'], care: ['heart', 'Cuidar'] };
function show(t) { // dibujo y texto del botón para cada cosa que se puede hacer
  if (!t) return ['✋', 'Recoger'];
  if (t.kind === 'reel') return ['rodIcon', biting(s.player) ? '¡Jala!' : 'Soltar']; if (t.kind === 'lead') return [t.animal.kind + '1', t.animal.follow ? 'Quedarse' : 'Que siga'];
  if (t.kind === 'collect') return [ICONS[BEASTS[t.animal.kind].gives], BEASTS[t.animal.kind].take]; if (t.kind === 'plot') return { sow: ['seeds', 'Sembrar'], wet: ['bucket', 'Regar'], harvest: ['veg', 'Cosechar'] }[t.want];
  return TARGET[t.kind];
}
// Lo que hacen los dos botones de acción. El segundo ofrece otra cosa cercana o cuidar a quien tengas al lado.
function targets() {
  const [first, second] = nearbyTargets(s); if (second || first?.kind === 'reel' || first?.kind === 'up') return [first, second];
  const c = household().filter(c => dist(c, s.player) < 2 && !(c.act?.kind === 'sleep' && c.act.there)).sort((a, b) => dist(a, s.player) - dist(b, s.player))[0]; return [first, c && { kind: 'care', c }];
}
function act(t) {
  if (t?.kind === 'cook') { cookMenu(); return ''; }
  return t?.kind === 'care' ? care(s, t.c) : gather(s, t);
}
const WISHES = { water: ['drop', 'Agua'], food: ['meat', 'Comida'], bed: ['bed', 'Camas'] };
const last = {};
const put = (id, html) => { if (last[id] !== html) { last[id] = html; $(id).innerHTML = html; } }; // solo textos propios, nunca datos guardados
function bar(icon, name, v) { // llena = bien, vacía = urgente
  const n = Math.round(v);
  return `<span class="need" role="img" aria-label="${name} ${n}"><i>${icon}</i><span class="track"><span class="fill ${v < 15 ? 'bad' : v < 35 ? 'warn' : ''}" style="width:${n}%"></span></span></span>`;
}
const bars = c => bar(pic('meat'), 'Comida', 100 - c.needs.hunger) + bar(pic('drop'), 'Agua', 100 - c.needs.thirst) + bar('⚡', 'Energía', c.needs.energy);
const HINTS = { floor: 'Toca o arrastra en el suelo para poner piso.', path: 'Toca o arrastra en el suelo para trazar el camino.', edge: 'Toca o arrastra por la orilla de los cuadros.', remove: 'Toca lo que quieras quitar y luego «Quitar».' };
function hud(force) {
  if (!ready) return; if (force) for (const k in last) delete last[k];
  const h = Math.floor(s.minute / 60), m = Math.floor(s.minute % 60 / 10) * 10;
  const left = s.order ? shownFamily(s).filter(c => s.order.left.includes(c.id)).length : 0, [wish, wishName] = WISHES[s.order?.kind || 'water'];
  put('clock', `<span>🗺️ <b>Día ${s.day}</b> ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}</span><span class="wish ${left ? '' : 'done'}" role="img" aria-label="${wishName}: ${left ? `faltan ${left}` : 'listo'}">${phaseOf(s.minute).name} · ${pic(wish)} ${left || '✓'}</span>`);
  put('needs', [s.player, ...s.twins].map(c => `<b>${c.name}</b>${bars(c)}`).join(''));
  put('inventory', ['wood', 'stone', 'fiber', 'water', 'seeds'].map(k => `<span role="img" aria-label="${ITEM_NAMES[k]} ${s.inventory[k]}">${item(k)} ${s.inventory[k]}</span>`).join('') + `<span role="img" aria-label="comida ${foodLeft(s)}">${pic('roast')} ${foodLeft(s)}</span>`);
  const g = placing && ghost(), b = placing && BUILDS[placing.type], [first, second] = placing ? [] : targets(), [icon, name] = placing ? (b ? ['blueprint', 'Colocar'] : ['🧹', 'Quitar']) : show(first);
  put('action', `<i>${pic(icon)}</i>${name}`); $('action').classList.toggle('ready', placing ? !g.why : !!first); $('action').classList.toggle('hot', first?.kind === 'reel' && biting(s.player));
  const spin = placing && TURNS.includes(placing.type), other = second && show(second); $('action2').classList.toggle('ghost', !spin && !other); $('action2').disabled = !spin && !other; $('action2').classList.toggle('ready', !!(spin || other));
  put('action2', spin ? '<i>🔄</i>Girar' : other ? `<i>${pic(other[0])}</i>${other[1]}` : '');
  const bite = bestFood(s, s.player); put('eat', `<i>${bite ? item(bite) : pic('basket')}</i>Comer`); put('drink', `<i>${pic('drop')}</i>Beber`);
  put('craft', placing ? '<i>✔️</i>Terminar' : `<i>${pic('blueprint')}</i>Construir`); $('craft').classList.toggle('on', !!placing);
  $('zoom').textContent = s.settings.zoom > 1.3 ? '🔭' : '🔍'; $('zoom').setAttribute('aria-label', s.settings.zoom > 1.3 ? 'Alejar la cámara' : 'Acercar la cámara');
  card();
  const p = s.player.needs;
  put('hint', placing ? g.why || (b?.path ? HINTS.path : b?.edge ? HINTS.edge : HINTS[placing.type]) || 'Toca el suelo o camina para elegir el lugar.' : s.player.fishing ? (biting(s.player) ? '¡Pica! Toca «¡Jala!»' : 'Espera a que pique…') : !isCritical(s.player) ? '' : p.thirst >= 90 ? 'Tienes mucha sed: caminas más lento. Bebe en el río.' : p.hunger >= 90 ? 'Tienes mucha hambre: caminas más lento. Come algo.' : 'Estás sin fuerzas: caminas más lento. Duerme un poco.');
}

// ---------- Tarjeta de familia: atenderlas sin pausar el juego ----------
let chosen = null; // id de quien se muestra
const household = () => [...s.twins, ...s.children], selected = () => household().find(c => c.id === chosen);
const write = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; }; // los nombres los escribe el jugador: solo como texto
function card() {
  const c = placing ? null : selected(); $('card').classList.toggle('show', !!c); if (!c) return;
  write('cname', c.name); write('cinfo', `${mood(c)} · ${activity(c)}`); $('rename').hidden = !isChild(c);
  put('cbars', bars(c) + bar(pic('heart'), 'Cariño', c.bond));
  const food = bestFood(s, c, true); put('gfood', `${food ? item(food) : pic('basket')} Dar comida (${foodLeft(s)})`); put('gwater', `${pic('drop')} Dar agua (${s.inventory.water})`); put('gcare', `${pic('heart')} Cuidar`);
  $('gfood').disabled = !food; $('gwater').disabled = s.inventory.water < 1; $('ggift').hidden = !s.inventory.scarf;
}
function turn(step) { const all = household(), i = all.findIndex(c => c.id === chosen); chosen = all[(i + step + all.length) % all.length].id; hud(true); }
function askName(c, title = 'Cambiar nombre') {
  modal(title, 'Escribe su nombre, de hasta 12 letras.'); typing = true; layout(); // el teclado sale en vertical: el juego se endereza mientras escribes
  const box = document.createElement('input'), ok = document.createElement('button');
  Object.assign(box, { id: 'name', type: 'text', maxLength: 12, placeholder: c.name, value: /^Peque \d$/.test(c.name) ? '' : c.name, autocomplete: 'off' }); box.setAttribute('aria-label', 'Nombre');
  const done = () => { const n = box.value.replace(/\s+/g, ' ').trim(); if (n) { c.name = n; toast(`Ahora se llama ${n}.`); } close(); persist(); };
  box.onkeydown = e => { if (e.key === 'Escape') return; e.stopPropagation(); if (e.key === 'Enter') done(); }; // que escribir no mueva a Otoosan
  ok.textContent = 'Guardar nombre'; ok.onclick = done; $('mb').append(box, ok); box.focus();
}

// ---------- Dormir ----------
let dreaming = false;
function dream() { // funde a negro, pasa la noche y amanece
  if (dreaming) return;
  dreaming = true; $('night').textContent = 'Buenas noches…'; $('night').classList.add('show');
  setTimeout(() => {
    sleep(s); persist(); $('night').textContent = `Día ${s.day}`; hud(true); view.draw(s, 1, time);
    setTimeout(() => { dreaming = false; $('night').classList.remove('show'); toast(`Buenos días. ${s.news.join(' ')}`, 4000); s.news.length = 0; }, 1100);
  }, 1100);
}

// ---------- Botones y menús ----------
const say = fn => () => { toast(fn()); hud(true); };
$('action').onclick = say(() => (placing ? confirmPlace() : act(targets()[0])));
$('action2').onclick = say(() => { if (placing) { placing.flip = !placing.flip; return ''; } const t = targets()[1]; return t ? act(t) : ''; });
$('eat').onclick = say(() => eat(s, s.player));
$('drink').onclick = say(() => drink(s, s.player));
$('zoom').onclick = () => { zoomTo(s.settings.zoom > 1.3 ? 1 : ZOOM.near); hud(true); };
const costOf = o => Object.entries(o.cost).map(([k, n]) => `${n} ${ITEM_NAMES[k]}`).join(' + ');
let tab = 'casa';
function buildMenu(group = tab) {
  tab = group; const start = (type, flip) => () => { placing = { type, at: null, flip: !!flip }; chosen = null; };
  modal('Construir', { taller: 'Se hace al momento.', quitar: '' }[group] ?? 'Coloca el plano. Tú y tu familia llevan los materiales y lo terminan.', group === 'taller'
    ? Object.entries(RECIPES).map(([id, o]) => ({ pic: ICONS[id], label: o.name, note: costOf(o), off: !canCraft(s, id) || (o.once && s.inventory[id] > 0), fn: () => { toast(craft(s, id)); persist(); } }))
    : Object.entries(BUILDS).filter(([, b]) => b.group === group).map(([type, b]) => ({ pic: type, label: b.name, note: `${costOf(b)}${b.about ? `\n${b.about}` : ''}`, fn: start(type) })), true);
  const all = { ...GROUPS, taller: '🧵 Taller' }; $('tabs').replaceChildren(...Object.entries(all).map(([id, label]) => button({ label, on: id === group, stay: true, fn: () => buildMenu(id) })), button({ label: '🧹 Quitar', fn: start('remove') }));
}
$('craft').onclick = () => { if (placing) { placing = null; hud(true); persist(); } else buildMenu(); };
function cookMenu() {
  modal('Cocinar', 'Lo que está crudo se cocina aquí. Tsuki y Yami también cocinan solas cuando hay con qué.', Object.entries(DISHES).map(([id, d]) => ({ pic: d.gives || id, label: d.name, note: `${Object.entries(d.cost).map(([k, n]) => `${n} ${ITEM_NAMES[k]} (hay ${s.inventory[k]})`).join(' + ')}\n${d.makes > 1 ? `Rinde ${d.makes} · ` : ''}Listos: ${s.inventory[d.gives || id]}`, off: !canCook(s, id), stay: true, fn: () => { toast(cook(s, id)); cookMenu(); persist(); } })), true);
}
$('bag').onclick = $('inventory').onclick = () => {
  const have = Object.keys(ICONS).filter(k => s.inventory[k] > 0);
  modal('Mochila', have.length ? 'Lo que hay entre lo tuyo y el almacén.' : 'Todavía no tienes nada. Tala, recoge y pesca.', have.map(k => ({ pic: ICONS[k], label: `${ITEM_NAMES[k][0].toUpperCase()}${ITEM_NAMES[k].slice(1)}: ${s.inventory[k]}`, note: USES[k], stay: true })), true);
};

// ---------- Colocar planos ----------
let placing = null; // { type, at, flip, build }: at es el punto tocado y build lo que se vio ahí; sin tocar, va delante de Otoosan
const paints = type => BUILDS[type]?.ground || BUILDS[type]?.edge; // se pintan arrastrando
function ghost() {
  if (!placing) return null;
  const p = s.player, { type, flip } = placing, f = p.face || { x: 1, y: 1 }, l = Math.hypot(f.x, f.y) || 1, reach = Math.max(...(BUILDS[type]?.size || [1])) > 1 ? 2.2 : 1.6;
  const raw = placing.at || { x: p.x + f.x / l * reach, y: p.y + f.y / l * reach };
  if (type === 'remove') { const build = placing.at ? s.structures.find(b => b === placing.build) : buildAt(s, raw.x, raw.y), plant = build ? null : plantAt(s, raw.x, raw.y); return { type, ...snap('floor', raw.x, raw.y), build, plant, why: build || plant ? null : 'Toca una construcción, un arbusto o hierba.' }; }
  const at = snap(type, raw.x, raw.y, flip); // lo que se acaba de pintar no se marca en rojo
  if (paints(type) && placing.at && s.structures.some(b => b.type === type && b.x === at.x && b.y === at.y)) return { type, ...at, why: null, hide: true };
  return { type, ...at, ...(flip ? { flip } : {}), why: cannotPlace(s, type, at.x, at.y, flip) };
}
function confirmPlace() {
  const g = ghost(), type = placing.type;
  if (type === 'remove') return g.build ? removeBuild(s, g.build) : g.plant ? uproot(s, g.plant) : g.why;
  const why = placePlan(s, type, g.x, g.y, placing.flip); if (why) return why;
  if (!paints(type)) { placing = null; persist(); }
  return `Plano listo: ${BUILDS[type].name}. Faltan ${costOf(BUILDS[type])}.`;
}
function touchGround(q, moving) {
  const to = view.pick(q.x, q.y), from = (moving && placing.at) || to, type = placing.type, n = Math.max(1, Math.ceil(dist(from, to) / 0.2)); placing.at = to;
  if (type === 'remove') { const b = view.buildUnder(q.x, q.y) || buildAt(s, to.x, to.y, true), plant = plantAt(s, to.x, to.y); placing.build = b && plant && plant.x + plant.y > b.x + b.y ? null : b; } // se quita lo que se ve
  if (paints(type)) for (let i = 1; i <= n; i++) {
    const x = from.x + (to.x - from.x) * i / n, y = from.y + (to.y - from.y) * i / n;
    if (moving && BUILDS[type].edge && Math.abs(Math.abs(x - Math.round(x)) - Math.abs(y - Math.round(y))) < 0.15) continue; // cerca de una esquina no se sabe qué orilla es
    placePlan(s, type, x, y);
  }
  hud();
}
const fingers = new Map(); let pinch = null; // dos dedos: acercar o alejar
const world = $('world'), spread = () => { const [a, b] = [...fingers.values()]; return Math.max(20, dist(a, b)); };
world.onpointerdown = e => {
  if (paused()) return; const q = spot(e); fingers.set(e.pointerId, q); try { world.setPointerCapture(e.pointerId); } catch { /* el dedo ya se levantó */ }
  if (fingers.size === 2) { pinch = { d: spread(), z: s.settings.zoom }; return; } if (fingers.size > 2) return;
  if (placing) touchGround(q); else { chosen = view.personAt(q.x, q.y); hud(true); }
};
world.onpointermove = e => { if (!fingers.has(e.pointerId)) return; fingers.set(e.pointerId, spot(e)); if (pinch) { if (fingers.size > 1) zoomTo(pinch.z * spread() / pinch.d); } else if (placing && !paused()) touchGround(fingers.get(e.pointerId), true); };
world.onpointerup = world.onpointercancel = e => { fingers.delete(e.pointerId); if (!fingers.size) pinch = null; };
world.onwheel = e => zoomTo(s.settings.zoom * (e.deltaY < 0 ? 1.12 : 0.89));
$('family').onclick = $('needs').onclick = () => { // abre a la más cercana; otro toque la cierra
  chosen = selected() ? null : household().sort((a, b) => dist(a, s.player) - dist(b, s.player))[0].id; placing = null; hud(true);
};
$('prev').onclick = () => turn(-1); $('next').onclick = () => turn(1); $('uncard').onclick = () => { chosen = null; hud(true); };
$('gfood').onclick = say(() => eat(s, selected())); $('gwater').onclick = say(() => drink(s, selected())); $('gcare').onclick = say(() => care(s, selected())); $('ggift').onclick = say(() => gift(s, selected()));
$('rename').onclick = () => askName(selected());
const askEvent = () => modal('Evento familiar', 'Es opcional y solo ocurre si lo confirmas aquí. Esta versión de prueba añade una niña a la familia.', [
  { label: 'Sí, ampliar la familia', fn: () => { toast(familyEvent(s)); persist(); const c = s.children[s.children.length - 1]; chosen = c.id; askName(c, '¿Cómo se llama?'); } }]);
$('clock').onclick = () => {
  modal('Mapa y metas', '', [], true); const c = document.createElement('canvas'), list = document.createElement('ul'); c.id = 'map'; c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'Mapa del bosque');
  list.append(...GOALS.map(([id, name]) => { const li = document.createElement('li'), done = s.goals.includes(id); li.textContent = `${done ? '✅' : '⬜'} ${name}`; li.classList.toggle('done', done); return li; }));
  $('mb').append(c, list); view.drawMap(c, s);
};
$('sleep').onclick = () => modal('Dormir', 'La familia descansa hasta las 08:00. Recuperan energía, pero despiertan con algo de hambre y sed.\nTambién puedes acercarte a la cama grande y tocar «Acostarse».', [
  { label: 'Dormir hasta mañana', fn: dream }]);
function settings() {
  const o = s.settings, pick = (key, value, label) => ({ label, on: o[key] === value, fn: () => { o[key] = value; layout(); persist(); settings(); } });
  modal('Ajustes', canSave ? 'Si el teléfono se calienta, usa 30 FPS y calidad baja.' : 'Este navegador no permite guardar: la partida se perderá al cerrar.', [
    pick('view', 'wide', '📱 Horizontal'), pick('view', 'tall', '📱 Vertical'),
    pick('fps', 30, '30 FPS (fresco)'), pick('fps', 60, '60 FPS (fluido)'),
    pick('quality', 1, 'Calidad baja'), pick('quality', 1.5, 'Calidad media'), pick('quality', 2, 'Calidad alta'),
    pick('visibleChildren', 3, 'Mostrar 3 hijas'), pick('visibleChildren', 5, 'Mostrar 5 hijas'), pick('visibleChildren', 7, 'Mostrar 7 hijas'),
    pick('meter', !o.meter, o.meter ? 'Ocultar medidor' : 'Mostrar medidor'),
    ...(document.fullscreenEnabled ? [{ label: document.fullscreenElement ? 'Salir de pantalla completa' : 'Pantalla completa', fn: wholeScreen }] : []),
    { label: `Evento familiar (prueba)\n${s.children.length} de ${MAX_CHILDREN} hijas`, off: s.children.length >= MAX_CHILDREN, fn: askEvent },
    { label: 'Guardar ahora', fn: () => persist(true) },
    { label: 'Nueva partida', fn: () => modal('¿Empezar de cero?', 'Se borrará la partida actual. No se puede deshacer.', [{ label: 'Borrar y empezar', fn: () => {
      const keep = s.settings; s = newState(); s.settings = keep; placing = chosen = null; navOf(s); stockAnimals(s); view.recenter(); persist(); persist(); toast('Nueva partida.'); // dos veces: también renueva el respaldo
    } }]) },
  ]);
}
async function wholeScreen() {
  try { if (document.fullscreenElement) return await document.exitFullscreen(); await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); if (s.settings.view === 'wide') await screen.orientation.lock('landscape').catch(() => {}); } catch { toast('Aquí no se puede poner en pantalla completa.'); }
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
  let x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2; if (turned) [x, y] = [y, -x];
  const l = Math.hypot(x, y); if (l > max) { x *= max / l; y *= max / l; }
  joy.x = x / max; joy.y = y / max; $('knob').style.transform = `translate(${x}px,${y}px)`;
}
function stopJoy() { finger = null; joy.x = joy.y = 0; $('knob').style.transform = ''; }
stick.onpointerdown = e => { if (finger !== null) return; finger = e.pointerId; stick.setPointerCapture(finger); moveJoy(e); };
stick.onpointermove = e => { if (e.pointerId === finger) moveJoy(e); };
stick.onpointerup = stick.onpointercancel = stick.onlostpointercapture = e => { if (e.pointerId === finger) stopJoy(); };
addEventListener('keydown', e => { if (e.key === 'Escape') { placing = null; close(); } keys.add(e.key.toLowerCase()); });
addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => { keys.clear(); stopJoy(); fingers.clear(); pinch = null; });
addEventListener('contextmenu', e => e.preventDefault());
const down = (a, b) => (keys.has(a) || keys.has(b) ? 1 : 0);
const input = () => ({ x: joy.x + down('d', 'arrowright') - down('a', 'arrowleft'), y: joy.y + down('s', 'arrowdown') - down('w', 'arrowup') });

// ---------- Bucle ----------
let frame = 0, beat = 0, hudAt = 0, saveAt = 30, count = 0, cost = 0, meterAt = 0, bit = false;
function loop(now) {
  frame = requestAnimationFrame(loop);
  const gap = now - beat;
  if (gap < 1000 / s.settings.fps - 4) return; // límite de FPS: el teléfono descansa entre cuadros
  beat = now;
  if (paused()) return;
  const t0 = performance.now(), dt = Math.min(0.1, gap / 1000);
  time += dt; tick(s, input(), dt); if (placing?.at && s.player.moving) placing.at = null; const g = ghost(); view.draw(s, dt, time, g?.hide ? null : g, chosen);
  if (fallsAsleep(s)) return dream();
  if (s.news.length) { toast(s.news.slice(-3).join(' '), 3200); s.news.length = 0; hudAt = 0; }
  if (biting(s.player) !== bit) { bit = !bit; hudAt = 0; if (bit) navigator.vibrate?.(80); }
  if (time > hudAt) { hudAt = time + 0.4; hud(); }
  if (time > saveAt) { saveAt = time + 30; persist(); }
  cost += performance.now() - t0; count++;
  if (now - meterAt > 1000) {
    $('meter').textContent = s.settings.meter ? `${Math.round(count * 1000 / (now - meterAt))} FPS · ${(cost / count).toFixed(1)} ms` : '';
    meterAt = now; count = cost = 0;
  }
}
function start() { if (ready && !frame && !document.hidden) { beat = meterAt = performance.now(); count = cost = 0; frame = requestAnimationFrame(loop); } }
function stop() { cancelAnimationFrame(frame); frame = 0; keys.clear(); stopJoy(); }
document.addEventListener('visibilitychange', () => { // al salir: guardar y parar del todo; al volver: ponerse al día
  if (document.hidden) { s.lastSeen = Date.now(); persist(); stop(); } else { applyOffline(s); hud(true); start(); }
});
addEventListener('pagehide', () => { s.lastSeen = Date.now(); persist(); });
addEventListener('pageshow', start);
addEventListener('resize', layout);

async function boot() {
  layout(); const art = [ATLAS_URL, CAST_URL, KIT_URL].map(src => Object.assign(new Image(), { src }));
  try { await Promise.all(art.map(i => i.decode())); } catch { if (art.some(i => !i.naturalWidth)) { $('hint').textContent = 'No se pudieron cargar las imágenes. Vuelve a abrir el juego.'; return; } }
  const sheets = await Promise.all(art.map(i => createImageBitmap(i))).catch(() => art); // ya descomprimidas: si no, el navegador repite ese trabajo a media partida y da tirones
  view = createRenderer($('world'), ...sheets);
  $('family').firstChild.innerHTML = pic('tsuki'); $('bag').firstChild.innerHTML = pic('chest');
  navOf(s); // prepara las rutas antes de empezar, no a mitad del juego
  ready = true; zoomTo(s.settings.zoom, true); layout(); hud(); start();
  const hello = { new: 'Tala, construye y cuida a tu familia.', ok: 'Bienvenido de vuelta.', migrated: 'Partida de la versión 0.2 recuperada.', backup: 'La partida estaba dañada. Se recuperó la copia anterior.',
    lost: 'La partida guardada estaba dañada. Empiezas una nueva.', nostorage: 'Este navegador no permite guardar la partida.' }[status];
  toast(turned ? `${hello} Ladea el teléfono: se juega en horizontal. Para volver al vertical, usa Ajustes.` : hello, turned ? 6000 : 2400);
}
boot();
window.FTN = { get state() { return s; }, set state(v) { s = v; }, tick: (i, dt) => tick(s, i, dt), normalize, serialize, zoomTo, place: (t, flip) => { placing = t ? { type: t, at: null, flip } : null; hud(true); }, // para pruebas
  screen: (x, y) => { const q = view.screen(x, y); return turned ? { x: window.innerWidth - q.y, y: q.x } : q; }, get turned() { return turned; } };
