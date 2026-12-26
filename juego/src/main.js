// Arranque, controles, interfaz y bucle principal.
import { GAME, RECIPES, FOOD, DISHES, BEASTS, ITEM_NAMES, CARE, EFFORT, GIFTS, TASKS, TRADES, TREASURES, FINDS, SKIES, SEASONS, SEASON_DAYS } from './config.js';
import { newWorld } from './land.js';
import { phone, phoneStore, phoneEdges, packSave, unpackSave, createProbe } from './phone.js';
import { PAST, load, save, newState, normalize, serialize, moveAway, peek, past } from './state.js';
import { tick, applyOffline, sleep, gather, nearbyTargets, eat, drink, craft, canCraft, costText, births, mood, activity, isCritical, fallsAsleep } from './sim.js';
import { gift, giftsLeft, treat, delight, startPlay, stopPlay, tug, givenToday, whyNot, whyNotBoth, tooTired, names, childWhyNot, invite, decideScene, finishScene } from './bond.js';
import { startDuo, duoWhyNot } from './duo.js';
import { speak } from './talk.js';
import { tasksFor, taskWhyNot, giveTask, dropTask } from './tasks.js';
import { trade, canTrade, tradeText, some, chat, outside, portNote, shopOpen } from './trader.js';
import { YEAR, WEEK, yearOf, yearDay, dayOf, dialAngle, seasonOf, dateText, eventsOn } from './calendar.js';
import { forecast, skyIcon, skyOf, weatherNow } from './weather.js';
import { companion, SEATS } from './bench.js';
import { FIND_IDS, usable, useFind, askSky, whyNoSky, goHome, whyNoHome } from './finds.js';
import { NAME_KEYS, NAME_MAX, typeKey, cleanName, randomName } from './names.js';
import { ATLAS_URL } from './atlas.js';
import { CAST_URL } from './cast.js';
import { KIT_URL } from './kit.js';
import { SEASON_URL } from './seasons.js';
import { CLOCK, CLOCK_FACE, CLOCK_HAND } from './clockart.js';
import { DOCK, raftRoute, navOf, dist, nearestRiver } from './world.js';
import { isChild, natureOf, phaseOf, shownFamily, campOf, storeOf } from './camp.js';
import { GOALS, foodLeft, bestFood, fills, canCook, knows, cook, biting, stockAnimals } from './farm.js';
import { createRenderer, ZOOM } from './render.js';
import { createBuilder } from './builder.js';
import { createSound, VOLUMES } from './sound.js';

const $ = id => document.getElementById(id);
const store = phoneStore || { // en algunos navegadores el solo hecho de tocar localStorage lanza un error
  getItem: k => window.localStorage.getItem(k), setItem: (k, v) => window.localStorage.setItem(k, v), removeItem: k => window.localStorage.removeItem(k),
};
let { state: s, status } = load(store);
let canSave = status !== 'nostorage';
applyOffline(s); stockAnimals(s);
let view = null, builder = null, ready = false, time = 0; // view: el dibujo, y builder: el modo construir; se crean cuando ya cargaron las imágenes
const probe = createProbe(), sound = createSound({ state: () => s, heard: name => window.FTN?.heard?.push(name) });

// ---------- Pantalla ----------
// Se juega en horizontal. Si el teléfono está en vertical, el juego se gira por dentro y basta con ladear el teléfono.
let turned = false, upright = false; // upright: si la app ya puso el teléfono en vertical
function layout() {
  if (phone && upright !== (s.settings.view === 'tall')) phone.girar(upright = !upright); const w = window.innerWidth, h = window.innerHeight; turned = !phone && s.settings.view === 'wide' && h > w && matchMedia('(pointer: coarse)').matches;
  const [W, H] = turned ? [h, w] : [w, h], g = $('game'); g.classList.toggle('turn', turned); g.style.width = W + 'px'; g.style.height = H + 'px';
  field = [W, H]; g.style.setProperty('--dial', (H < 390 ? 104 : H <= 480 ? 122 : W <= 480 ? 114 : 138) + 'px'); // ancho del reloj
  if (phone) phoneEdges().forEach((v, i) => g.style.setProperty(['--el', '--et', '--er', '--eb'][i], v + 'px'));
  if (ready) { view.resize(s.settings.quality, W, H); if (builder.on) builder.redraw(); else view.draw(s, 0, time, chosen); }
}
const spot = e => (turned ? { x: e.clientY, y: window.innerWidth - e.clientX } : { x: e.clientX, y: e.clientY }); // punto tocado, ya en el juego
function zoomTo(z, now) { s.settings.zoom = Math.max(ZOOM.min, Math.min(ZOOM.max, z)); view.zoom(s.settings.zoom, now); }

// ---------- Avisos y ventanas ----------
let toastTimer;
function toast(t, ms = Math.max(2400, (t || '').length * 48)) { if (!t) return; $('toast').textContent = t; $('toast').classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('show'), ms); }
const paused = () => dreaming || $('modal').classList.contains('show');
function close() { naming = null; $('modal').classList.remove('show', 'fixed'); hud(true); }
// options: { label, fn, on, off, pic, note, stay }. stay: no cierra la ventana al tocarla.
function modal(title, text, options = [], wide = false) {
  naming = null; $('modal').classList.remove('fixed'); $('mt').textContent = title; $('mp').textContent = text; $('mb').className = options.some(o => o.pic) ? 'cards' : ''; $('tabs').replaceChildren(); $('dialog').classList.toggle('wide', wide);
  $('mb').replaceChildren(...options.map(button)); if (!$('modal').classList.contains('show')) { $('dialog').scrollTop = 0; sound.play('open'); }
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
const ICONS = { wood: 'plank', stone: 'rock', fiber: 'grass2', berries: 'basket', water: 'bucket', fish: 'fish', rope: 'iconRope', rod: 'rodIcon', seeds: 'seeds', veg: 'veg', egg: 'egg', milk: 'milk', wool: 'wool', scarf: '🧣', meat: 'rawMeat', grill: 'grill', roast: 'roast', soup: 'soup', omelet: 'omelet', pie: 'pie', stew: 'stew', bell: '🔔', ribbon: '🎀', toyfish: 'toyfish',
  ...Object.fromEntries(['carrot', 'potato', 'tomato', 'corn', 'pumpkin', 'wheat', 'mushroom', 'honey', 'skewer', 'fishsoup', 'salad', 'bread', 'squash', 'yogurt', 'tea', 'jam', 'cheese', 'honeymilk', 'yarn', 'bouquet', 'starseed', 'necklace', ...FIND_IDS].map(k => [k, k])) };
const USES = { wood: 'Para construir', stone: 'Para construir', fiber: 'Para construir y hacer cuerda', berries: 'Un bocado; también para los animales', water: 'Para beber, regar y cocinar', fish: 'Ásalo en la fogata', rope: 'Para la caña y el tendedero', rod: 'Pesca en el río o el lago', seeds: 'Siémbralas en un huerto', veg: 'Se comen o se hacen sopa', egg: 'Para la sopa de huevo',
  milk: 'Quita hambre y sed', wool: 'Teje una bufanda', scarf: 'Regálasela a alguien', meat: 'Ásala en la fogata: es lo que más llena', grill: 'A las nekomimis les encanta', roast: 'Una comida completa', soup: 'Quita hambre y algo de sed', omelet: 'Rápido y rico', pie: 'Lo que más cariño da al comer', stew: 'Rinde para varios', bell: 'Regálaselo a alguien', ribbon: 'Regálaselo a alguien', toyfish: 'Regálaselo a alguien: las divierte mucho',
  carrot: 'De primavera: para la sopa de pescado', potato: 'De primavera: para la sopa de papa', tomato: 'De verano: para la ensalada', corn: 'De verano: para las brochetas', pumpkin: 'De otoño: se asa entera', wheat: 'De otoño: para el pan', mushroom: 'De los troncos caídos: para la sopa', honey: 'De los panales: para lo más dulce',
  skewer: 'Carne y maíz', fishsoup: 'A las nekomimis les encanta', salad: 'Fresca y ligera', bread: 'Llena bien', squash: 'Dulce y calientita', yogurt: 'Con bayas', tea: 'Quita mucho la sed', jam: 'Dulce de bayas', cheese: 'Llena bien', honeymilk: 'Lo más rico antes de dormir', yarn: 'Regálasela a alguien', bouquet: 'Regálaselo a alguien', starseed: 'Siémbrala con Construir → Patio', necklace: 'Una para Tsuki y otra para Yami' };
const pics = {}, pic = name => (pics[name] ||= /^[a-z]/i.test(name) ? `<img src="${view.icon(name)}" alt="">` : name), item = k => pic(ICONS[k]);
const TARGET = { tree: ['axe', 'Talar'], log: ['axe', 'Leña'], stone: ['pick', 'Piedra'], boulder: ['pick', 'Picar'], berry: ['basket', 'Bayas'], grass: ['grass2', 'Fibra'], water: ['bucket', 'Agua'],
  pickup: ['log', 'Cargar'], putdown: ['log', 'Dejar'], store: ['chest', 'Guardar'], give: ['log', 'Entregar'], supply: ['blueprint', 'Entregar'], hammer: ['hammer', 'Martillar'], missing: ['blueprint', 'Falta…'], bed: ['bed', 'Acostarse'], up: ['bed', 'Levantarse'], sit: ['bench', 'Sentarse'], stand: ['bench', 'Levantarse'],
  cast: ['rodIcon', 'Pescar'], cook: ['soup', 'Cocinar'], wind: ['musicbox', 'Dar cuerda'], trade: ['raftE', 'Cambiar'], chat: ['💬', 'Platicar'], port: ['⚓', 'Puerto'], feed: ['basket', 'Alimentar'], hunt: ['axe', 'Cazar'], care: ['heart', 'Abrazar'], cozy: ['heart', 'Mimos'], tug: ['rodIcon', 'Mover'], swim: ['🏊', 'Nadar'], ashore: ['🏖️', 'Salir'], spray: ['drop', 'Salpicar'], endplay: ['✋', 'Terminar'] };
function show(t) { // dibujo y texto del botón para cada cosa que se puede hacer
  if (!t) return ['✋', 'Recoger'];
  if (t.kind === 'reel') return ['rodIcon', biting(s.player) ? '¡Jala!' : 'Soltar']; if (t.kind === 'lead') return [t.animal.kind + '1', t.animal.follow ? 'Quedarse' : 'Que siga'];
  if (t.kind === 'collect') return [ICONS[BEASTS[t.animal.kind].gives], BEASTS[t.animal.kind].take]; if (t.kind === 'plot') return { sow: ['seeds', 'Sembrar'], wet: ['bucket', 'Regar'], harvest: [t.plot.crop?.k || 'veg', 'Cosechar'] }[t.want];
  if (t.kind === 'sit') return [t.bench.type, SEATS[t.bench.type].sit]; if (t.kind === 'stand') return [s.player.seat.b.type, 'Levantarse']; if (t.kind === 'tug' && s.play.kite) return ['kite', 'Mover']; return TARGET[t.kind];
}
// Lo que hacen los dos botones de acción. El segundo ofrece otra cosa cercana, mimos junto a la cama grande o un abrazo a quien tengas al lado.
function targets() {
  const near = nearbyTargets(s), [first, second] = near, bed = near.find(t => t.kind === 'bed'); if (s.play || first?.kind === 'reel') return near;
  if (s.player.swim) return near; if (s.player.seat) { const c = companion(s); return [first, c && { kind: 'care', c }]; } if (s.player.bed) return [first, s.player.bed.b.type === 'bed' && !s.scene && { kind: 'cozy', bed: s.player.bed.b }]; if (bed) return first === bed ? [bed, { kind: 'cozy', bed: bed.bed }] : [first, bed];
  const swim = near.find(t => t.kind === 'swim'); if (swim && first !== swim) return [first, swim]; // en el lago siempre se ofrece nadar
  if (second) return [first, second];
  const c = household().filter(c => dist(c, s.player) < 2 && !(c.act?.kind === 'sleep' && c.act.there)).sort((a, b) => dist(a, s.player) - dist(b, s.player))[0]; return [first, c && { kind: 'care', c }];
}
function act(t) {
  if (t?.kind === 'cook') { cookMenu(); return ''; } if (t?.kind === 'trade') { tradeMenu(); return ''; } if (t?.kind === 'chat') { chatMenu(); return ''; } if (t?.kind === 'cozy') { cozyMenu(t.bed); return ''; }
  return t?.kind === 'care' ? startDuo(s, t.c, 'hug') : t?.kind === 'tug' ? tug(s) : t?.kind === 'endplay' ? stopPlay(s) : gather(s, t);
}
const WISHES = { water: ['drop', 'Agua'], food: ['meat', 'Comida'], bed: ['bed', 'Camas'] };
const last = {};
const put = (id, html) => { if (last[id] !== html) { last[id] = html; $(id).innerHTML = html; } }; // solo textos propios, nunca datos guardados
function bar(icon, name, v) { // llena = bien, vacía = urgente
  const n = Math.round(v);
  return `<span class="need" role="img" aria-label="${name} ${n}"><i>${icon}</i><span class="track"><span class="fill ${v < 15 ? 'bad' : v < 35 ? 'warn' : ''}" style="width:${n}%"></span></span></span>`;
}
const bars = c => bar(pic('meat'), 'Comida', 100 - c.needs.hunger) + bar(pic('drop'), 'Agua', 100 - c.needs.thirst) + bar('⚡', 'Energía', c.needs.energy);
function hud(force) {
  if (!ready || builder.on) return; if (force) markAt = 0; if (force) for (const k in last) delete last[k]; cozyHud(); if (s.scene) return;
  const h = Math.floor(s.minute / 60), m = Math.floor(s.minute % 60 / 10) * 10;
  const left = s.order ? shownFamily(s).filter(c => s.order.left.includes(c.id)).length : 0, [wish, wishName] = WISHES[s.order?.kind || 'water'];
  const now = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`, sky = weatherNow(s), air = sky.k > 0.1 ? (sky.kind === 'rain' ? '🌧️' : '❄️') : '';
  put('plate', `Año ${yearOf(s.day)} · Día ${yearDay(s.day)}`); put('wish', `<time>${now}</time>${air}<span class="${left ? '' : 'done'}" role="img" aria-label="${wishName}: ${left ? `faltan ${left}` : 'listo'}">${pic(wish)} ${left || '✓'}</span>`);
  const about = `${dateText(s.day)}, ${now}, ${phaseOf(s.minute).name}. Abrir el calendario, el mapa y las metas`; if (last.about !== about) { // la carátula: manecilla, día de la semana y estación
    last.about = about; $('clock').setAttribute('aria-label', about); $('hand').style.transform = `rotate(${Math.round(dialAngle(s.minute)) - 90}deg)`; $('today').style.left = `${7.4 + (dayOf(s.day) - 1) * 12.38}%`; $('wedge').setAttribute('transform', `rotate(${SEASONS.indexOf(seasonOf(s.day)) * 45} 480 634)`);
  }
  put('needs', [s.player, ...s.twins].map(c => `<b>${c.name}</b>${bars(c)}`).join(''));
  put('inventory', ['wood', 'stone', 'fiber', 'water', 'seeds'].map(k => `<span role="img" aria-label="${ITEM_NAMES[k]} ${s.inventory[k]}">${item(k)} ${s.inventory[k]}</span>`).join('') + `<span role="img" aria-label="comida ${foodLeft(s)}">${pic('roast')} ${foodLeft(s)}</span>`);
  const [first, second] = targets(), [icon, name] = show(first);
  put('action', `<i>${pic(icon)}</i>${name}`); $('action').classList.toggle('ready', !!first); $('action').classList.toggle('hot', first?.kind === 'reel' && biting(s.player));
  const other = second && show(second); $('action2').classList.toggle('ghost', !other); $('action2').disabled = !other; $('action2').classList.toggle('ready', !!other);
  put('action2', other ? `<i>${pic(other[0])}</i>${other[1]}` : '');
  const bite = bestFood(s, s.player); put('eat', `<i>${bite ? item(bite) : pic('basket')}</i>Comer`); put('drink', `<i>${pic('drop')}</i>Beber`);
  put('craft', `<i>${pic('blueprint')}</i>Construir`);
  $('zoom').textContent = s.settings.zoom > 1.3 ? '🔭' : '🔍'; $('zoom').setAttribute('aria-label', s.settings.zoom > 1.3 ? 'Alejar la cámara' : 'Acercar la cámara');
  card();
  const p = s.player.needs;
  put('hint', s.player.fishing ? (biting(s.player) ? '¡Pica! Toca «¡Jala!»' : 'Espera a que pique…') : !isCritical(s.player) ? '' : p.thirst >= 90 ? 'Tienes mucha sed: caminas más lento. Bebe en el río.' : p.hunger >= 90 ? 'Tienes mucha hambre: caminas más lento. Come algo.' : 'Estás sin fuerzas: caminas más lento. Duerme un poco.');
}

// ---------- Botón junto al objeto ----------
// Lo mismo que hace el botón grande, pero flotando sobre la cosa: así se ve qué vas a tocar.
const RISE = { tree: 58, pickup: 30, care: 104, chat: 104, reel: 118, ashore: 60, spray: 60, trade: 96, bed: 74, cozy: 74, cook: 84, wind: 66, lead: 58, collect: 58, feed: 58, hunt: 58, water: 26, cast: 26, swim: 26 }; // qué tan arriba queda
let mark = null, markAt = 0, field = [0, 0]; // field: el tamaño de la pantalla de juego
function placeOf(t) {
  const p = s.player, on = t.r || t.item || t.plot || t.animal || t.plan || t.bench || t.box || t.bed || t.fire || t.well || t.c; if (on) return on; if (t.kind === 'chat') return s.niji; if (t.kind === 'trade' || t.kind === 'port') return DOCK.head; if (t.kind === 'store') return storeOf(s, p, 'wood');
  if (['water', 'cast', 'swim'].includes(t.kind)) { const w = nearestRiver(p.x, p.y), d = w.d || 1, k = Math.min(1, (Math.max(0, w.edge) + 0.9) / d); return { x: p.x + (w.x - p.x) * k, y: p.y + (w.y - p.y) * k }; } return ['tug', 'endplay', 'up', 'stand', 'putdown'].includes(t.kind) ? null : p; // esos ya están en el botón grande
}
function floatMark() { // cada cuadro sigue a su objeto; qué ofrece se revisa unas ocho veces por segundo
  if (time > markAt) { markAt = time + 0.12; const t = s.settings.near && !s.scene && !s.duo && !s.play && !chosen ? targets()[0] : null; mark = t && placeOf(t) ? t : null; const el = $('mark'); el.hidden = !mark; if (mark) { const [icon, name] = show(mark); put('mark', `${pic(icon)}<b>${name}</b>`); el.classList.toggle('hot', mark.kind === 'reel' && biting(s.player)); } }
  if (!mark) return; const o = placeOf(mark); if (!o) return; const q = view.screen(o.x, o.y), [W, H] = field, wide = W > H, x = Math.max(66, Math.min(W - 66, q.x)); let y = q.y - (RISE[mark.kind] ?? 46) * s.settings.zoom;
  y = Math.max(wide ? 62 : 176, Math.min(H - (wide ? (x > W - 330 || x < 170 ? 190 : 46) : 196), y)); if (wide && x > W - 210) y = Math.max(y, 216); const at = `translate(${Math.round(x)}px,${Math.round(y)}px) translate(-50%,-50%)`; if (last.at !== at) $('mark').style.transform = last.at = at;
}

// ---------- Tarjeta de familia: atenderlas sin pausar el juego ----------
let chosen = null; // id de quien se muestra
const household = () => [...s.twins, ...s.children], selected = () => household().find(c => c.id === chosen);
const write = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; }; // los nombres los escribe el jugador: solo como texto
function card() {
  const c = selected(); $('card').classList.toggle('show', !!c); if (!c) return;
  $('gkiss').hidden = $('gbrush').hidden = isChild(c); const gifts = giftsLeft(s, c), many = gifts.reduce((n, k) => n + s.inventory[k], 0); write('cname', c.name); write('cinfo', `${isChild(c) ? `${c.grown ? 'Joven' : 'Niña'} ${natureOf(c).name} · ` : ''}${mood(c)} · ${c.task ? '📋 ' : ''}${activity(c)}`); $('rename').hidden = !isChild(c);
  put('cbars', bars(c) + bar(pic('heart'), 'Cariño', c.bond));
  const did = givenToday(c), daily = Object.keys(CARE).filter(k => CARE[k].daily), food = bestFood(s, c, s.order?.kind === 'food' && s.order.left.includes(c.id)), fresh = s.inventory.fish;
  const love = natureOf(c)?.loves, nice = k => CARE[k].name + (k === love ? ' 💗' : ''); // lo que más disfruta cada hija
  put('ctoday', did.length === daily.length ? '<b>⭐ Hoy tuvo toda tu atención</b>' : `Hoy: ${daily.map(k => (did.includes(k) ? `<b>✓ ${nice(k)}</b>` : nice(k))).join(' · ')}${love === 'dance' ? ' · bailar 💗' : ''}`);
  for (const [id, icon, label, off, kind] of [['gcare', '🤗', 'Abrazar', !!s.duo, 'hug'], ['gkiss', 'heart', 'Besar', !!s.duo || !!duoWhyNot(s, c, 'kiss')], ['gdance', '💃', 'Bailar', !!s.duo], ['gbrush', 'brush', 'Cepillar', !!s.duo, 'brush'], ['gtask', '📋', c.task ? TASKS[c.task.kind].name : 'Pedirle…', false, 'task'], ['gplay', 'wand', 'Jugar', !!s.play, 'play'], ['gfish', 'fish', `Pescado (${fresh})`, !fresh, 'fish'], ['gfood', food ? ICONS[food] : 'basket', `Comida (${foodLeft(s)})`, !food], ['gwater', 'drop', `Agua (${s.inventory.water})`, s.inventory.water < 1], ['ggift', gifts.length === 1 ? ICONS[gifts[0]] : '🎁', gifts.length === 1 ? `${GIFTS[gifts[0]].name} (${many})` : `Regalos (${many})`, !many]]) {
    put(id, `${pic(icon)} ${label}`); $(id).disabled = off; $(id).classList.toggle('did', kind === 'task' ? !!c.task : kind === 'brush' ? !!c.today.brush : did.includes(kind));
  }
}
function turn(step) { const all = household(), i = all.findIndex(c => c.id === chosen); chosen = all[(i + step + all.length) % all.length].id; hud(true); }
// Ventana para el nombre, con su propio teclado: así no sale el del teléfono y la pantalla no se gira.
let naming = null; // { text, type, done }: mientras está abierta, el teclado de una computadora también escribe aquí
function askName(c, title = 'Cambiar nombre', fresh, then) {
  modal(title, fresh ? 'Te propongo este nombre. Cámbialo si quieres.' : `Hasta ${NAME_MAX} letras.`); $('modal').classList.toggle('fixed', !!fresh); $('mb').className = 'naming';
  const box = document.createElement('div'), show = text => { naming.text = text; box.textContent = text; }, key = (label, fn, size, name) => { const b = button({ label, stay: true, fn }); if (size) b.className = size; if (name) b.setAttribute('aria-label', name); return b; };
  const done = () => { const n = cleanName(naming.text); if (n) { c.name = n; toast(fresh ? `¡Bienvenida, ${n}!` : `Ahora se llama ${n}.`); } close(); persist(); then?.(); };
  naming = { text: c.name, done, type: k => show(typeKey(naming.text, k)) }; box.id = 'name'; box.setAttribute('role', 'status'); box.textContent = c.name;
  $('mb').append(box, key('Borrar', () => show(''), 'w2 small', 'Borrar todo'), ...NAME_KEYS.map(k => key(k, () => naming.type(k), k === '⌫' ? 'w2' : '', { '⌫': 'Borrar una letra', '´': 'Poner acento' }[k])),
    key('🎲 Otro nombre', () => show(randomName(s, Math.random, naming.text)), 'w3'), key('espacio', () => naming.type(' '), 'w3'), key('Listo', done, 'w4')); $('mb').lastChild.focus({ preventScroll: true });
}

// ---------- Dormir ----------
let dreaming = false;
function blackout(text, during, after) { // funde a negro, hace lo que deba pasar mientras tanto y vuelve
  if (dreaming) return; dreaming = true; $('night').textContent = text; $('night').classList.add('show');
  setTimeout(() => {
    during(); persist(); $('night').textContent = `${seasonOf(s.day).emoji} ${dateText(s.day)}`; hud(true); view.draw(s, 1, time);
    setTimeout(() => { dreaming = false; $('night').classList.remove('show'); after(); }, 1100);
  }, 1100);
}
const closest = () => shownFamily(s).sort((a, b) => dist(a, s.player) - dist(b, s.player))[0];
const dream = () => { speak(s, closest(), 'night', { phrase: 0.7 }); blackout('Buenas noches…', () => sleep(s), () => { toast(`Buenos días. ${s.news.join(' ')}`, Math.max(4000, s.news.join('').length * 48)); s.news.length = 0; sound.play('rooster', null, s.animals.some(a => a.tame && ['chicken', 'starhen'].includes(a.kind)) ? 1 : 0.5); setTimeout(() => speak(s, closest(), 'hi', { phrase: 0.7 }), 1500); }); }; // sin gallinas, el gallo se oye a lo lejos

// ---------- Mimos en la cama grande ----------
const tired = kind => { const e = EFFORT[kind]; return `Te cansa: ⚡${e.energy} · hambre ${e.hunger} · sed ${e.thirst}`; };
function cozyMenu(bed) {
  const go = who => () => { const text = invite(s, who, bed); chosen = null; if (!s.scene) toast(text, 4500); }, both = tooTired(s, 'both') || whyNotBoth(s);
  modal('Mimos', 'Un rato a solas en la cama grande, con corazones y ronroneos. ¿Con quién?', [
    ...s.twins.map(c => { const no = tooTired(s, 'cozy') || whyNot(s, c); return { pic: c.id, label: c.name, note: no || `Cariño: ${Math.round(c.bond)}\n${tired('cozy')}`, off: !!no, fn: go(c) }; }),
    { pic: '💞', label: 'Las dos', note: both || tired('both'), off: !!both, fn: go(s.twins) }], true);
}
let sceneKey = '';
function cozyHud() { // los botones que salen durante la escena
  const v = s.scene, no = v ? v.with.map(c => childWhyNot(s, c)) : [], key = v ? [v.step, v.ask, v.mother?.id, v.t > 1, no].join() : ''; if (key === sceneKey) return; if (!v !== !sceneKey) { $('game').classList.toggle('cozy', !!v); view.zoom(v ? 1.9 : s.settings.zoom); } sceneKey = key; if (!v) return;
  const who = names(v.with), many = v.with.length > 1, never = no.every(Boolean) ? no[0] : '', leave = { label: 'Levantarme', stay: true, fn: () => { s.player.bed = null; } };
  const ask = (step, mother = null) => () => { v.ask = step; v.mother = mother; cozyHud(); }, pick = (want, mother) => () => { decideScene(s, want, mother); cozyHud(); };
  const text = v.step === 'come' ? `${who} ${many ? 'vienen' : 'viene'} contigo…` : v.step !== 'cozy' ? '' : v.ask === 'who' ? '¿Quién será la mamá?' : v.ask ? `¿Tener una hija con ${v.mother.name}? Llega mañana y se queda para siempre.` : `${who} se ${many ? 'acurrucan' : 'acurruca'} contigo.`;
  $('mtext').textContent = text; $('mopts').replaceChildren(...(v.step === 'come' ? [leave] : v.step !== 'cozy' || v.t <= 1 ? [] : v.ask === 'who' ? [...v.with.map((c, i) => ({ label: `💞 ${c.name}${no[i] ? `\n${no[i]}` : ''}`, off: !!no[i], stay: true, fn: ask('sure', c) })), { label: 'Todavía no', stay: true, fn: ask('') }]
    : v.ask ? [{ label: '💞 Sí, una hija', on: true, stay: true, fn: pick('child', v.mother) }, { label: 'Todavía no', stay: true, fn: ask('') }]
      : [{ label: '💗 Solo mimos', on: true, stay: true, fn: pick('hug') }, { label: `👧 Que llegue una hija${never ? `\n${never}` : ''}`, off: !!never, stay: true, fn: many ? ask('who') : ask('sure', v.with[0]) }, leave]).map(button));
}
function arrive() { // tras la escena, pasa la noche y llega la niña
  let kids = []; const { mother } = finishScene(s); blackout('Pasa el tiempo…', () => { sleep(s); kids = births(s, mother); s.news.length = 0; }, () => {
    if (!kids.length) return; const [a, b] = kids, sister = s.children.find(c => !kids.includes(c)); for (const k of kids) delight(s, k, false); delight(s, mother, false); sound.play('arrive');
    const welcome = () => { speak(s, mother, 'born', { phrase: 1 }); if (sister) setTimeout(() => speak(s, sister, 'born', { phrase: 1 }), 3200); };
    if (b) askName(a, `¡Llegaron gemelas de ${mother.name}! La primera`, true, () => askName(b, `Y su gemela, la segunda`, true, welcome)); else askName(a, `¡Llegó una hija de ${mother.name}!`, true, welcome);
  });
}

// ---------- Botones y menús ----------
const say = fn => () => { toast(fn()); hud(true); };
$('action').onclick = say(() => act(targets()[0]));
$('mark').onclick = say(() => act(mark && targets()[0])); // lo que haya en este momento
$('action2').onclick = say(() => { const t = targets()[1]; return t ? act(t) : ''; });
$('eat').onclick = say(() => eat(s, s.player));
$('drink').onclick = say(() => drink(s, s.player));
$('zoom').onclick = () => { zoomTo(s.settings.zoom > 1.3 ? 1 : ZOOM.near); hud(true); };
$('craft').onclick = () => { if (dreaming) return; chosen = null; $('hint').textContent = ''; builder.open(); };
function cookMenu(order = Object.keys(DISHES).filter(id => knows(s, id)).sort((a, b) => canCook(s, b) - canCook(s, a))) { // primero lo que ya puedes hacer; el orden no cambia mientras cocinas
  modal('Cocinar', 'Lo que está crudo se cocina aquí. Tsuki y Yami también cocinan solas cuando hay con qué.' + (Object.keys(DISHES).some(id => !knows(s, id)) ? ' Niji, la mercader del río, enseña más recetas.' : ''), order.map(id => [id, DISHES[id]]).map(([id, d]) => ({ pic: d.gives || id, label: d.name, note: `${Object.entries(d.cost).map(([k, n]) => `${n} ${ITEM_NAMES[k]} (hay ${s.inventory[k]})`).join(' + ')}\n${d.makes > 1 ? `Rinde ${d.makes} · ` : ''}${fills(d.gives || id)} (${FOOD[d.gives || id].hunger}) · Listos: ${s.inventory[d.gives || id]}`, off: !canCook(s, id), stay: true, fn: () => { toast(cook(s, id)); cookMenu(order); persist(); } })), true);
}
function tradeMenu() { // trueques: lo que pide y lo que da
  if (!shopOpen(s)) { close(); return toast(portNote(s)); }
  modal('La balsa de Niji', '«¡Buenas! ¿Qué me cambias?» Aquí no se usa dinero: das una cosa y te llevas otra. Viene cada semana, y lo envuelto es sorpresa hasta que lo abras.', s.trader.offers.map(o => { if (FINDS[o.id]) return parcel(o); const t = TRADES[o.id], text = tradeText(o.id), k = t.learn || Object.keys(t.get)[0], known = t.learn && s.known.includes(t.learn), prize = TREASURES[o.id];
    if (prize && !s.trader.met && o.left) return { pic: '❓', label: 'Algo envuelto en tela', note: '«Eso no se lo enseño a cualquiera. Búscame cuando salga a pasear.»', off: true };
    return { pic: ICONS[k], label: prize ? `✨ ${prize.name}` : text.get, on: !!prize && o.left > 0, note: known ? 'Ya la sabes: cocínala en la fogata.' : `Das: ${Object.entries(t.give).map(([k, n]) => `${some(n, k)} (hay\u00a0${s.inventory[k]})`).join(' + ')}\n${t.learn ? `${fills(k)} (${FOOD[k].hunger})` : !o.left ? 'Se acabó' : prize ? prize.text : `Quedan: ${o.left}`}`, off: !canTrade(s, o), stay: true, fn: () => { toast(trade(s, o)); tradeMenu(); persist(); } }; }), true);
}
// ---------- Lo que trae de sus viajes: viene envuelto y se descubre al abrirlo ----------
const WRAP = { spring: 'parcel3', summer: 'parcel1', autumn: 'parcel2', winter: 'parcel0' }, HOW = { build: 'Se coloca con Construir → Muebles o Patio.', keep: 'Ya funciona: basta con tenerlo.', use: 'Para usarlo: Mochila → De viaje.', treat: 'Para regalar, o para ti desde Mochila → De viaje.', gift: 'Toca a alguien de la familia para regalárselo.' }, comesIn = k => SEASONS.find(v => v.id === FINDS[k].season).name.toLowerCase();
function parcel(o) {
  const f = FINDS[o.id], known = s.finds.includes(o.id), price = `Das: ${Object.entries(f.give).map(([k, n]) => `${some(n, k)} (hay\u00a0${s.inventory[k]})`).join(' + ')}`;
  return { pic: known ? o.id : WRAP[f.season], label: known ? `${f.name}${f.n ? ` × ${f.n}` : ''}` : `Paquete de ${comesIn(o.id)}`, on: !known, note: `${known ? '' : f.riddle + '\n'}${price}${!o.left ? '\nYa lo abriste' : known ? `\nQuedan: ${o.left}` : ''}`, off: !canTrade(s, o), stay: true, fn: () => { const text = trade(s, o); persist(); if (known || !s.finds.includes(o.id)) { toast(text); tradeMenu(); } else reveal(o.id); } };
}
function reveal(k) { // se abre el paquete
  const f = FINDS[k]; modal(`¡Es ${{ windboots: 'un par de botas aladas', kotatsu: 'un kotatsu' }[k] || `${/^(Campana|Regadera|Caracola|Hamaca|Cajita|Esfera)/.test(f.name) ? 'una' : 'un'} ${f.name.toLowerCase()}`}!`, f.text); $('mb').className = 'reveal';
  const box = document.createElement('div'), tip = document.createElement('p'); box.innerHTML = `<b>${pic(WRAP[f.season])}</b>${pic(k)}`; tip.textContent = `${HOW[f.how]}${f.mine ? ' Y guárdalo bien: también te servirá en la mina.' : ''}`;
  $('mb').append(box, tip, button({ label: 'Ver qué más trae', on: true, stay: true, fn: tradeMenu })); hud(true);
}
function skyMenu() { modal('Esfera de nieve', `La agitas y adentro empieza a moverse… ¿Qué quieres ver al mirar para arriba? Dura unas horas.`, Object.entries(SKIES).map(([k, v]) => ({ pic: v.icon, label: v.name, note: v.text, fn: () => { toast(askSky(s, k)); persist(); } })), true); }
function useIt(k) {
  if (k === 'snowglobe') { const no = whyNoSky(s); return no ? toast(no) : skyMenu(); }
  if (k !== 'homebell') { const n = s.inventory[k], text = useFind(s, k); toast(text); if (FINDS[k].how !== 'treat') close(); else if (s.inventory[k] < n) bagMenu('far'); return persist(); }
  const no = whyNoHome(s); if (no) return toast(no); close(); chosen = null; let come = []; sound.play('homebell'); blackout('🔔 Tiiiin…', () => { come = goHome(s); }, () => toast(come.length ? `De vuelta en casa, junto con ${come.length > 3 ? `${come.length} de la familia` : come.map(c => c.name).join(', ').replace(/, ([^,]*)$/, ' y $1')}.` : 'De vuelta en casa.'));
}
function chatMenu() { // platicar con Niji mientras pasea
  const fresh = !s.trader.met, text = chat(s); if (!text) return; const prize = s.trader.offers?.find(o => TREASURES[o.id] && o.left > 0); persist();
  modal('Niji', text, fresh && prize ? [{ pic: ICONS[prize.id], label: TREASURES[prize.id].name, note: `${TREASURES[prize.id].text}\nPide: ${tradeText(prize.id).give}`, stay: true }] : []);
}
function giftMenu(c) {
  modal(`Un regalo para ${c.name}`, '', giftsLeft(s, c).map(k => ({ pic: ICONS[k], label: GIFTS[k].name, note: `Tienes: ${s.inventory[k]}\nCariño: +${GIFTS[k].bond}${GIFTS[k].eat ? ' · se come' : ''}`, fn: () => { toast(gift(s, c, k)); persist(); } })), true); return '';
}
const TASK_PICS = { carry: 'log', chop: 'axe', mine: 'pick', hunt: 'rawMeat', fish: 'rodIcon', fetch: 'bucket', pick: 'basket', garden: 'veg', cook: 'soup', collect: 'egg', follow: '👣', rest: '💤' };
function taskMenu(c) { // encargos: cada quien hace lo que puede según su edad
  const why = taskWhyNot(s, c, 'carry'), easy = taskWhyNot(s, c, 'follow');
  modal(`¿Qué le pides a ${c.name}?`, why ? `${why}` : 'Lo hace unas vueltas y te avisa al terminar. Antes atiende su sed, su hambre y su sueño.', [
    ...(c.task ? [{ pic: '🕊️', label: 'Que haga lo que quiera', note: `Ahora: ${TASKS[c.task.kind].name.toLowerCase()}`, on: true, fn: () => toast(dropTask(s, c)) }] : []),
    ...tasksFor(c).map(k => ({ pic: TASK_PICS[k], label: TASKS[k].name, note: TASKS[k].note, on: c.task?.kind === k, off: !!(k === 'follow' || k === 'rest' ? easy : why), fn: () => { toast(giveTask(s, c, k), 3200); if (c.task && k !== 'follow') chosen = null; } }))], true);
}
function bagMenu(tab = 'have') { // lo que hay y lo que se puede hacer con ello
  const have = Object.keys(ICONS).filter(k => s.inventory[k] > 0 && !FINDS[k]), craftable = tab === 'make';
  if (tab === 'far') { // la colección: lo abierto se ve; lo demás sigue siendo sorpresa
    modal('Mochila', `Llevas ${s.finds.length} de ${FIND_IDS.length}. Niji los trae en paquetes, según la estación. Toca los que se usan.`, FIND_IDS.map(k => { const f = FINDS[k], n = s.inventory[k], ready = n > 0 && usable(k); return s.finds.includes(k) ? { pic: k, label: `${f.name}${n > 1 || f.n ? `: ${n}` : ''}`, on: ready, note: `${f.text}${f.mine ? '\n⛏️ También servirá en la mina.' : ''}${ready ? `\n👉 ${f.how === 'treat' ? 'Toca para comértelo' : 'Toca para usarlo'}` : f.how === 'keep' && n ? '\n✓ Lo llevas contigo' : n > 0 ? `\n${HOW[f.how]}` : ''}`, stay: true, fn: ready ? () => useIt(k) : null } : { pic: '❔', label: '¿Qué será?', note: `De ${comesIn(k)}`, off: true }; }), true); return bagTabs(tab);
  }
  modal('Mochila', craftable ? 'Se hace al momento.' : have.length ? 'Lo que hay entre lo tuyo y el almacén.' : 'Todavía no tienes nada. Tala, recoge y pesca.', craftable
    ? Object.entries(RECIPES).map(([id, o]) => ({ pic: ICONS[id], label: o.name, note: `${costText(id)}\nTienes: ${s.inventory[id]}`, off: !canCraft(s, id) || (o.once && s.inventory[id] > 0), stay: true, fn: () => { toast(craft(s, id)); persist(); bagMenu('make'); } }))
    : have.map(k => ({ pic: ICONS[k], label: `${ITEM_NAMES[k][0].toUpperCase()}${ITEM_NAMES[k].slice(1)}: ${s.inventory[k]}`, note: FOOD[k] ? `${USES[k]}\n${fills(k)} (${FOOD[k].hunger})` : USES[k], stay: true })), true);
  bagTabs(tab);
}
function bagTabs(tab) {
  $('tabs').replaceChildren(...[['have', '🎒 Lo que tengo'], ['make', '🧵 Hacer cosas'], ['far', '✨ De viaje']].map(([id, label]) => button({ label, on: id === tab, stay: true, fn: () => bagMenu(id) })));
}
$('bag').onclick = $('inventory').onclick = () => bagMenu();

// ---------- Dedos sobre el mundo ----------
const fingers = new Map(); let pinch = null; // dos dedos: acercar o alejar
const world = $('world'), spread = () => { const [a, b] = [...fingers.values()]; return Math.max(20, dist(a, b)); };
world.onpointerdown = e => {
  if (paused()) return; const q = spot(e); try { world.setPointerCapture(e.pointerId); } catch { /* el dedo ya se levantó */ }
  if (builder.on) return builder.down(q, e.pointerId); fingers.set(e.pointerId, q);
  if (s.scene) { if (s.scene.step === 'end') s.scene.t = 9; return; } // un toque adelanta el final
  if (fingers.size === 2) { pinch = { d: spread(), z: s.settings.zoom }; return; } if (fingers.size > 2) return;
  if (s.play) { tug(s, view.pick(q.x, q.y)); return; } // jugando, la pluma va a donde tocas
  chosen = view.personAt(q.x, q.y); if (chosen === 'niji') { chosen = null; if (outside(s) && dist(s.niji, s.player) < 3) chatMenu(); else toast(outside(s) ? 'Es Niji, la mercader. Acércate para platicar.' : portNote(s)); } hud(true);
};
world.onpointermove = e => { if (builder.on) return builder.drift(spot(e), e.pointerId); if (!fingers.has(e.pointerId)) return; fingers.set(e.pointerId, spot(e)); if (pinch && fingers.size > 1) zoomTo(pinch.z * spread() / pinch.d); };
world.onpointerup = world.onpointercancel = e => { if (builder.on) builder.up(e.pointerId, e.type === 'pointercancel'); fingers.delete(e.pointerId); if (!fingers.size) pinch = null; };
world.onwheel = e => { const k = e.deltaY < 0 ? 1.12 : 0.89; if (builder.on) builder.zoom(k); else zoomTo(s.settings.zoom * k); };
$('family').onclick = $('needs').onclick = () => { // abre a la más cercana; otro toque la cierra
  chosen = selected() ? null : household().sort((a, b) => dist(a, s.player) - dist(b, s.player))[0].id; hud(true);
};
$('prev').onclick = () => turn(-1); $('next').onclick = () => turn(1); $('uncard').onclick = () => { chosen = null; hud(true); };
for (const [id, fn] of [['gfood', eat], ['gwater', drink], ['gfish', treat]]) $(id).onclick = say(() => fn(s, selected()));
for (const [id, kind] of [['gcare', 'hug'], ['gkiss', 'kiss'], ['gdance', 'dance'], ['gbrush', 'brush']]) $(id).onclick = say(() => { const text = startDuo(s, selected(), kind); if (s.duo) chosen = null; return text; });
$('ggift').onclick = say(() => (giftsLeft(s, selected()).length > 1 ? giftMenu(selected()) : gift(s, selected()))); $('gtask').onclick = () => taskMenu(selected());
$('gplay').onclick = say(() => { const text = startPlay(s, selected()); if (s.play) chosen = null; return text; });
$('rename').onclick = () => askName(selected());
// ---------- Calendario, mapa y metas ----------
let clockTab = 'days';
function clockTabs(extra = []) { $('tabs').replaceChildren(...[['days', '📅 Calendario'], ['map', '🗺️ Mapa y metas']].map(([id, label]) => button({ label, on: id === clockTab, stay: true, fn: () => { clockTab = id; clockMenu(); } })), ...extra); }
function clockMenu(year = yearOf(s.day)) { if (clockTab === 'days') yearView(year); else mapView(); }
function yearView(year) { // el año entero de un vistazo: una franja por estación; al tocar un día se cuenta qué hay
  const from = year * YEAR, now = yearOf(s.day), when = d => (d === s.day ? 'Hoy' : d === s.day + 1 ? 'Mañana' : d > s.day ? `En ${d - s.day} días` : 'Ya pasó'), of = d => eventsOn(s, d), soonish = d => d === s.day || d === s.day + 1; // el clima se sabe con un día de anticipación
  const tell = d => { const all = of(d); $('mp').textContent = `${when(d)}, ${dateText(d)}: ${all.length ? all.map(e => `${e.name}. ${e.text}`).join(' ') : 'un día tranquilo.'}${soonish(d) ? ` Clima: ${forecast(d)}` : ''}`; for (const b of $('mb').querySelectorAll('.day')) b.classList.toggle('on', +b.dataset.day === d); };
  modal(`Año ${year} · ${year === now ? `día ${yearDay(s.day)}` : 'lo que viene'}`, '', [], true); $('mb').className = 'cal';
  $('mb').append(...SEASONS.map((z, i) => {
    const row = document.createElement('div'), head = document.createElement('div'); row.className = `season ${z.id}`; head.innerHTML = `<b>${z.emoji} ${z.name}</b><span>${(z.crops.length ? z.crops : ['veg']).map(pic).join('')}</span>`; row.append(head);
    for (let n = 1; n <= SEASON_DAYS; n++) {
      const d = from + i * SEASON_DAYS + n, marks = of(d).filter(e => e.id !== 'season'), b = button({ label: '', stay: true, fn: () => tell(d) }); b.className = `day${d === s.day ? ' today' : d < s.day ? ' past' : ''}${marks.length ? ' special' : ''}`; b.dataset.day = d;
      b.innerHTML = `<small>${WEEK[n - 1]} ${n}</small>${soonish(d) && skyOf(d).kind !== 'sun' ? `<em>${skyIcon(d)}</em>` : ''}<i>${marks.slice(0, 2).map(e => pic(e.icon)).join('')}</i>`; b.setAttribute('aria-label', `${dateText(d)}${marks.length ? `: ${marks.map(e => e.name).join(', ')}` : ''}`); row.append(b);
    }
    return row;
  }));
  clockTabs([button({ label: year === now ? `Año ${now + 1} ›` : `‹ Año ${now}`, stay: true, fn: () => clockMenu(year === now ? now + 1 : now) })]);
  if (year !== now) { $('mp').textContent = 'Toca un día para ver qué hay.'; return; }
  let next = s.day + 1; while (!of(next).some(e => e.id !== 'season')) next++; const today = of(s.day), soon = of(next).filter(e => e.id !== 'season').map(e => e.name).join(' y '); tell(s.day); if (!today.length) $('mp').textContent = `Hoy es un día tranquilo. ${when(next)}: ${soon}. Clima de hoy: ${forecast(s.day)}`;
}
function mapView() {
  modal('Mapa y metas', '', [], true); const c = document.createElement('canvas'), list = document.createElement('ul'); c.id = 'map'; c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'Mapa del bosque');
  list.append(...GOALS.map(([id, name, , progress]) => { const li = document.createElement('li'), done = s.goals.includes(id); li.textContent = `${done ? '✅' : '⬜'} ${name}`; if (!done && progress) { const small = document.createElement('small'); small.textContent = progress(s); li.append(small); } li.classList.toggle('done', done); return li; }));
  $('mb').append(c, list); view.drawMap(c, s); $('mp').textContent = 'Toca el mapa para verlo en grande.'; c.onclick = () => { $('mp').textContent = $('mb').classList.toggle('big') ? 'Tócalo otra vez para ver las metas.' : 'Toca el mapa para verlo en grande.'; }; clockTabs();
}
$('clock').onclick = () => clockMenu();
$('sleep').onclick = () => modal('Dormir', 'La familia descansa hasta las 08:00. Recuperan energía, pero despiertan con algo de hambre y sed.\nTambién puedes acercarte a la cama grande y tocar «Acostarse».', [
  { label: 'Dormir hasta mañana', fn: dream }]);
function settings() {
  const o = s.settings, pick = (key, value, label) => ({ label, on: o[key] === value, fn: () => { o[key] = value; layout(); persist(); settings(); } }), louder = (key, name) => pick(key, (o[key] + 3) % 4, `${o[key] ? '🔊' : '🔇'} ${name}: ${VOLUMES[o[key]][0]}`); // cada toque baja un punto; de apagado pasa a alto
  modal('Ajustes', canSave ? 'Si el teléfono se calienta, usa 30 FPS y calidad baja.' : 'Este navegador no permite guardar: la partida se perderá al cerrar.', [
    { label: '🗺️ Terreno nuevo', fn: landMenu }, { label: '📦 Llevar o traer la partida', fn: () => carryMenu() }, { label: '🌡️ Informe de prueba', fn: reportMenu }, { label: '💾 Guardar ahora', fn: () => persist(true) },
    louder('sfx', 'Efectos'), louder('amb', 'Bosque'), louder('mus', 'Música'), louder('voz', 'Voces'), pick('talk', !o.talk, o.talk ? '💬 Dicen frases y «nya»' : '💬 Solo «nya» y palabras'),
    pick('view', 'wide', '📱 Horizontal'), pick('view', 'tall', '📱 Vertical'),
    pick('fps', 30, '30 FPS (fresco)'), pick('fps', 60, '60 FPS (fluido)'),
    pick('quality', 1, 'Calidad baja'), pick('quality', 1.5, 'Calidad media'), pick('quality', 2, 'Calidad alta'),
    pick('visibleChildren', 3, 'Mostrar 3 hijas'), pick('visibleChildren', 5, 'Mostrar 5 hijas'), pick('visibleChildren', 7, 'Mostrar 7 hijas'),
    pick('near', !o.near, o.near ? '👆 Botón junto a las cosas: sí' : '👆 Botón junto a las cosas: no'), pick('meter', !o.meter, o.meter ? 'Ocultar medidor' : 'Mostrar medidor'),
    ...(document.fullscreenEnabled && !phone ? [{ label: document.fullscreenElement ? 'Salir de pantalla completa' : 'Pantalla completa', fn: wholeScreen }] : []),
  ]);
}

// ---------- Cambiar de partida ----------
// Abre otra partida. La de ahora queda guardada aparte, por si quieres volver.
function swapGame(text, make, hello) {
  const keep = s.settings, before = serialize(s); let ok = true;
  blackout(text, () => {
    let next = null; try { next = make(); } catch { /* se queda en la de antes */ } ok = !!next; s = next || normalize(JSON.parse(before)); s.settings = keep; s.lastSeen = Date.now(); chosen = null; navOf(s); stockAnimals(s); view.recenter();
    if (ok) { try { store.setItem(PAST, before); } catch { /* sin lugar para la anterior */ } } persist(); // blackout guarda otra vez: así también se renueva el respaldo
  }, () => toast(ok ? hello : 'No se pudo. Sigues en tu partida.', 5000));
}
const about = v => `Día ${v.day} · ${v.kids === 1 ? '1 hija' : `${v.kids} hijas`} · ${v.built} construcciones`;
function landMenu() {
  const old = past(store);
  modal('Terreno nuevo', `Cada terreno sale al azar: es 2,5 veces más ancho, con lagos grandes, y empiezas en otra zona. Tu partida de ahora queda guardada aparte${old ? ', en lugar de la que tenías ahí' : ''}.`, [
    { pic: '🧳', label: 'Mudarnos juntos', note: 'Van la familia, la mochila, tus animales y los días. Lo construido vuelve como materiales.', fn: () => swapGame('Buscando un terreno…', () => moveAway(s, newWorld()), '¡Llegaron! Toca el reloj para ver el mapa.') },
    { pic: '🌱', label: 'Empezar de cero', note: 'Día 1: solo Tsuki, Yami y tú.', fn: () => swapGame('Buscando un terreno…', () => newState(Date.now(), newWorld()), 'Partida nueva. Toca el reloj para ver el mapa.') },
    ...(old ? [{ pic: '↩️', label: 'Volver a la anterior', note: `${about(old)}\nLa de ahora queda en su lugar.`, fn: () => swapGame('Volviendo…', () => normalize(JSON.parse(store.getItem(PAST))), 'De vuelta en tu partida anterior.') }] : []),
  ], true);
}
async function copyText(text, box) {
  let ok = false; if (phone) { phone.copiar(text); ok = true; } else try { await navigator.clipboard.writeText(text); ok = true; } catch { box.focus(); box.select(); try { ok = document.execCommand('copy'); } catch { /* sin permiso */ } }
  toast(ok ? 'Copiado.' : 'Mantén el dedo sobre el texto y elige Copiar.', 4000);
}
function textBox(text, label) { const b = document.createElement('textarea'); b.value = text; b.setAttribute('aria-label', label); b.spellcheck = false; return b; }
function carryMenu(tab = 'take') { // con un código: sirve para pasar de la página a la app del teléfono y al revés
  const take = tab === 'take', box = textBox('', 'Código de la partida'); box.readOnly = take; modal('Llevar o traer la partida', take ? 'Copia este código. En el otro lado, abre Ajustes → Llevar o traer la partida → Traer, y pégalo.' : 'Pega aquí el código que copiaste.', [], true); $('mb').className = 'text';
  $('tabs').replaceChildren(...[['take', '📤 Llevar'], ['bring', '📥 Traer']].map(([id, label]) => button({ label, on: id === tab, stay: true, fn: () => carryMenu(id) })));
  const open = async () => {
    const raw = await unpackSave(box.value), v = peek(raw); if (!v) return toast('Ese código no sirve o llegó incompleto. Cópialo otra vez.', 4000);
    modal('¿Abrir esta partida?', `${about(v)}\nLa de ahora queda guardada aparte: Ajustes → Terreno nuevo → Volver a la anterior.`, [{ label: 'Abrir', on: true, fn: () => swapGame('Abriendo la partida…', () => normalize(raw), 'Partida abierta.') }]);
  };
  const paste = async () => { try { box.value = phone ? phone.pegar() : await navigator.clipboard.readText(); } catch { box.focus(); toast('Mantén el dedo sobre el cuadro y elige Pegar.', 4000); } };
  $('mb').append(box, ...(take ? [button({ label: '📋 Copiar el código', on: true, stay: true, fn: () => copyText(box.value, box) })] : [button({ label: '📋 Pegar', stay: true, fn: paste }), button({ label: 'Abrir la partida', on: true, stay: true, fn: open })]));
  if (take) packSave(serialize(s)).then(code => { box.value = code; }, () => { box.value = 'Este navegador no puede crear el código.'; });
}
function reportMenu() {
  const o = s.settings, text = probe.report([`Family Time Nakamura ${GAME}${phone ? ' (app)' : ''}`, `Pantalla ${Math.round(window.innerWidth * devicePixelRatio)}×${Math.round(window.innerHeight * devicePixelRatio)} · calidad ${o.quality} · límite ${o.fps} FPS`, `Terreno ${s.world.seed} de ${s.world.size} · día ${s.day} · hijas ${s.children.length} · construcciones ${s.structures.length}`]), box = textBox(text, 'Informe de prueba'); box.readOnly = true;
  modal('Informe de prueba', 'Juega de 15 a 20 minutos seguidos, vuelve aquí, cópialo y pégaselo a Claude. No se envía solo a ningún lado.', [], true); $('mb').className = 'text'; $('mb').append(box, button({ label: '📋 Copiar el informe', on: true, stay: true, fn: () => copyText(text, box) }));
}
async function wholeScreen() {
  try { if (document.fullscreenElement) return await document.exitFullscreen(); await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); if (s.settings.view === 'wide') await screen.orientation.lock('landscape').catch(() => {}); } catch { toast('Aquí no se puede poner en pantalla completa.'); }
}
$('settings').onclick = settings;
$('close').onclick = close;
$('modal').onclick = e => { if (e.target === $('modal') && !naming) close(); };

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
addEventListener('keydown', e => {
  if (naming) { // escribir no mueve a Otoosan
    if (e.key === 'Escape') close(); else if (e.key === 'Enter') naming.done(); else if (e.key === 'Backspace' || [...e.key].length === 1) naming.type(e.key === 'Backspace' ? '⌫' : e.key); else return; e.preventDefault(); return;
  }
  if (e.target.tagName === 'TEXTAREA' && e.key !== 'Escape') return;
  if (e.key === 'Escape') { if (builder?.on) builder.close(); close(); } if (builder?.on && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') return builder.undo(); keys.add(e.key.toLowerCase()); });
addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => { keys.clear(); stopJoy(); fingers.clear(); pinch = null; if (builder?.on) builder.cancel(); });
addEventListener('contextmenu', e => { if (e.target.tagName !== 'TEXTAREA') e.preventDefault(); }); // en los cuadros de texto sí hace falta el menú para pegar
for (const type of ['pointerup', 'touchend', 'keydown', 'click']) addEventListener(type, sound.unlock, { passive: true });
addEventListener('click', e => { if (e.target.closest?.('button') && !s.cues.length) sound.play('tap'); }); // si la acción ya trae su sonido, el botón calla
const down = (a, b) => (keys.has(a) || keys.has(b) ? 1 : 0);
const input = () => ({ x: joy.x + down('d', 'arrowright') - down('a', 'arrowleft'), y: joy.y + down('s', 'arrowdown') - down('w', 'arrowup') });

// ---------- Bucle ----------
let frame = 0, beat = 0, hudAt = 0, saveAt = 30, count = 0, cost = 0, meterAt = 0, bit = false;
function loop(now) {
  frame = requestAnimationFrame(loop);
  const gap = now - beat;
  if (gap < 1000 / s.settings.fps - 4) return; // límite de FPS: el teléfono descansa entre cuadros
  beat = now;
  const t0 = performance.now(), dt = Math.min(0.1, gap / 1000), still = paused(); sound.frame(dt, view.steps(s.player.id), still || builder.on);
  if (still) return;
  if (builder.on) { builder.late(); builder.step(dt); return; } // mientras construyes, el mundo espera
  if (seasonOf(s.day).id !== wearing) wear(seasonOf(s.day).id);
  time += dt; tick(s, input(), dt); view.draw(s, dt, time, chosen); floatMark();
  if (s.scene?.step === 'fade') return arrive(); if (fallsAsleep(s)) return dream(); if (s.scene || sceneKey) cozyHud();
  if (s.news.length) { toast(s.news.slice(-3).join(' '), 3200); s.news.length = 0; hudAt = 0; }
  if (biting(s.player) !== bit) { bit = !bit; hudAt = 0; if (bit) { navigator.vibrate?.(80); sound.play('bite'); } }
  if (time > hudAt) { hudAt = time + 0.4; hud(); }
  if (time > saveAt) { saveAt = time + 30; persist(); }
  const work = performance.now() - t0; cost += work; count++; probe.frame(gap, work, s.settings.fps);
  if (now - meterAt > 1000) {
    $('meter').textContent = s.settings.meter ? `${Math.round(count * 1000 / (now - meterAt))} FPS · ${(cost / count).toFixed(1)} ms${probe.heat ? ` · ${probe.heat.toFixed(1)} °C` : ''}` : '';
    meterAt = now; count = cost = 0;
  }
}
function start() { if (ready && !frame && !document.hidden) { beat = meterAt = performance.now(); count = cost = 0; frame = requestAnimationFrame(loop); if (sound.context) sound.unlock(); } }
function stop() { cancelAnimationFrame(frame); frame = 0; sound.pause(); keys.clear(); stopJoy(); }
document.addEventListener('visibilitychange', () => { // al salir: guardar y parar del todo; al volver: ponerse al día
  if (document.hidden) { s.lastSeen = Date.now(); persist(); stop(); } else { applyOffline(s); hud(true); start(); }
});
addEventListener('pagehide', () => { s.lastSeen = Date.now(); persist(); });
addEventListener('pageshow', start);
addEventListener('resize', layout);

// El paisaje de cada estación es una lámina aparte: solo se abre la que toca.
let wearing = '';
async function wear(id) {
  wearing = id; const img = Object.assign(new Image(), { src: SEASON_URL[id] }); try { await img.decode(); } catch { if (!img.naturalWidth) return; }
  const sheet = await createImageBitmap(img).catch(() => img); if (wearing === id) view.dress(id, sheet); if (builder?.on) builder.redraw();
}
async function boot() {
  wearing = seasonOf(s.day).id; $('dial').style.backgroundImage = `url(${CLOCK_FACE})`; Object.assign($('hand').style, { backgroundImage: `url(${CLOCK_HAND})`, width: CLOCK.hand[0] + '%', height: CLOCK.hand[1] + '%', left: CLOCK.hub[0] - CLOCK.hand[0] / 2 + '%', top: CLOCK.hub[1] - CLOCK.hand[1] * CLOCK.foot / 100 + '%', transformOrigin: `50% ${CLOCK.foot}%` });
  layout(); const art = [ATLAS_URL, CAST_URL, KIT_URL, SEASON_URL[wearing]].map(src => Object.assign(new Image(), { src }));
  try { await Promise.all(art.map(i => i.decode())); } catch { if (art.some(i => !i.naturalWidth)) { $('hint').textContent = 'No se pudieron cargar las imágenes. Vuelve a abrir el juego.'; return; } }
  const sheets = await Promise.all(art.map(i => createImageBitmap(i))).catch(() => art); // ya descomprimidas: si no, el navegador repite ese trabajo a media partida y da tirones
  view = createRenderer($('world'), ...sheets.slice(0, 3)); view.dress(wearing, sheets[3]);
  builder = createBuilder({
    state: () => s, view, pic, time: () => time, stick: input, size: () => ({ width: $('game').offsetWidth, height: $('game').offsetHeight }),
    frame: () => { const g = $('game'), side = id => $(id).offsetWidth + 8; return g.offsetWidth > g.offsetHeight ? { left: side('bcats'), right: side('bitems'), top: 0, bottom: 0 } : { left: 0, right: 0, top: 60, bottom: g.offsetHeight - $('bdo').offsetTop }; }, // lo que tapan los botones
    sound: name => sound.play(name),
    end: (changed, text) => { hud(true); if (changed) persist(); toast(text, 5000); },
  });
  $('family').firstChild.innerHTML = pic('tsuki'); $('bag').firstChild.innerHTML = pic('chest');
  navOf(s); // prepara las rutas antes de empezar, no a mitad del juego
  ready = true; zoomTo(s.settings.zoom, true); layout(); hud(); start();
  const hello = { new: 'Tala, construye y cuida a tu familia.', ok: 'Bienvenido de vuelta.', migrated: 'Partida de la versión 0.2 recuperada.', backup: 'La partida estaba dañada. Se recuperó la copia anterior.',
    lost: 'La partida guardada estaba dañada. Empiezas una nueva.', nostorage: 'Este navegador no permite guardar la partida.' }[status];
  toast(turned ? `${hello} Ladea el teléfono: se juega en horizontal. Para volver al vertical, usa Ajustes.` : hello, turned ? 6000 : 2400);
}
boot();
// El botón Atrás del teléfono: cierra lo que esté abierto. false: no había nada que cerrar.
function back() { if (dreaming || $('modal').classList.contains('fixed')) return true; if ($('modal').classList.contains('show')) { close(); return true; } if (builder?.on) { builder.close(); return true; } if (chosen) { chosen = null; hud(true); return true; } return false; }
window.FTN = { back, layout, skyOf, seasonOf, get view() { return view; }, get state() { return s; }, set state(v) { s = v; }, tick: (i, dt) => tick(s, i, dt), normalize, serialize, near: () => nearbyTargets(s), port: () => ({ dock: DOCK, long: raftRoute()?.long }), zoomTo, get builder() { return builder; }, sound, // para pruebas
  screen: (x, y) => { const q = builder.on ? builder.screen(x, y) : view.screen(x, y); return turned ? { x: window.innerWidth - q.y, y: q.x } : q; }, get turned() { return turned; } };
