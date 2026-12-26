// Partida: creación, validación, guardado con copia de respaldo y migración desde la 0.2.
import { VERSION, MAP, HOME, SOLID, CARE, NATURES, GROW_DAYS, BUILDS, BEASTS, TRUST, LOG_WOOD, MAX_BUILDS, MAX_FARM, MAX_CHILDREN, MAX_MEMORIES, SEASONS, TRADER, TRADES, DISHES, FINDS, SKIES } from './config.js';
import { CLASSIC, newWorld, BIG } from './land.js';
import { useWorld, seedResources, isFree, freeSpot, findRoute, dockGap } from './world.js';
import { TURNS, settledInventory, needsLeft, snap, tidy, girth, layerOf } from './camp.js';
import { newBeast, checkGoals } from './farm.js';
import { YEAR, yearOf } from './calendar.js';

export const KEY = 'ftn_save', PAST = 'ftn_save_past', BACKUP = 'ftn_save_bak', BROKEN = 'ftn_save_broken', OLD_KEY = 'ftn_v02';

export const defaultSettings = () => ({ fps: 30, quality: 1.5, visibleChildren: 7, meter: false, view: 'wide', zoom: 1, sfx: 3, amb: 2, mus: 2, voz: 3, talk: true, near: true });

// world: la semilla y el tamaño del terreno. Al crear una partida, ese terreno pasa a ser el que está en uso.
export const newState = (now = Date.now(), world = CLASSIC) => ({
  world: useWorld(world), version: VERSION, day: 1, minute: 480, lastSeen: now,
  player: { id: 'otoosan', name: 'Otoosan', ...HOME, needs: { hunger: 12, thirst: 15, energy: 90 } },
  inventory: { wood: 0, stone: 0, fiber: 0, berries: 2, water: 0, fish: 0, rope: 0, rod: 0, seeds: 4, veg: 0, egg: 0, milk: 0, wool: 0, scarf: 0, meat: 0, grill: 0, roast: 0, soup: 0, omelet: 0, pie: 0, stew: 0, bell: 0, ribbon: 0, toyfish: 0,
    carrot: 0, potato: 0, tomato: 0, corn: 0, pumpkin: 0, wheat: 0, mushroom: 0, honey: 0, skewer: 0, fishsoup: 0, salad: 0, bread: 0, squash: 0, yogurt: 0, tea: 0, jam: 0, cheese: 0, honeymilk: 0, yarn: 0, bouquet: 0, starseed: 0, necklace: 0, ...Object.fromEntries(Object.keys(FINDS).map(k => [k, 0])) },
  known: [], finds: [], globe: null, trader: { next: TRADER.first, offers: null, met: false, visits: 0, prized: -1 }, niji: null, diary: { told: 0, lit: 0, sky: 0 }, // recetas aprendidas; objetos de viaje ya abiertos y el clima que se pidió hoy; la mercader: qué día llega, qué trae, si ya platicaron y en qué año vendió su tesoro; ella, solo del momento; y lo ya anunciado
  structures: [], items: [], animals: [], order: null, children: [], familyEventLog: [], goals: [], done: {},
  tune: null, news: [], falls: [], puffs: [], fx: [], cues: [], play: null, scene: null, duo: null, doors: new Map(), voice: { t: 0, busy: 0, quiet: 0, wait: 8, said: {} }, // avisos, árboles cayendo, corazones, sonidos, juego y mimos: solo del momento, no se guardan
  twins: [
    { id: 'tsuki', name: 'Tsuki', x: HOME.x + 2, y: HOME.y - 2, hair: 'lavender', needs: { hunger: 18, thirst: 20, energy: 82, social: 44, fun: 55 }, personality: { independence: 0.95, social: 0.38, creativity: 0.92, affection: 0.62 }, bond: 70, today: {}, memories: [] },
    { id: 'yami', name: 'Yami', x: HOME.x - 2, y: HOME.y + 1, hair: 'copper', needs: { hunger: 15, thirst: 18, energy: 88, social: 28, fun: 38 }, personality: { independence: 0.78, social: 0.92, creativity: 0.95, affection: 0.95 }, bond: 70, today: {}, memories: [] },
  ],
  resources: seedResources(),
  settings: defaultSettings(),
});

// Cada hija nace con una forma de ser distinta a la de sus hermanas.
export function pickNature(s, rng = Math.random) { const free = Object.keys(NATURES).filter(k => s.children.every(c => c.nature !== k)); return free[Math.floor(rng() * free.length)]; }
export function newChild(n, x, y, hair, born = 1, nature = Object.keys(NATURES)[n - 1]) { // born: el día que llegó. grown: ya es joven
  return { id: 'child_' + n, nature, born, grown: false, name: 'Peque ' + n, x, y, hair, needs: { hunger: 20, thirst: 18, energy: 90, social: 25, fun: 35 },
    personality: { ...NATURES[nature].traits }, bond: 70, today: {}, memories: ['Llegó a la familia Nakamura'] };
}

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v, def, lo, hi) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : def);
const list = v => (Array.isArray(v) ? v.filter(isObj) : []);
const text = (v, def) => (typeof v === 'string' && v ? v.slice(0, 60) : def);

const OLD_SHIFT = 24; // hasta la 0.3 el mapa era de 48x48 y ahora ese claro está en el centro de uno de 96x96

function readPerson(raw, base, shift) {
  raw = isObj(raw) ? raw : {};
  const from = isObj(raw.needs) ? raw.needs : raw; // en la 0.2 las necesidades de Otoosan iban sueltas
  for (const k in base.needs) base.needs[k] = num(from[k], base.needs[k], 0, 100);
  base.x = num(raw.x, base.x - shift, 1, MAP - 1) + shift; base.y = num(raw.y, base.y - shift, 1, MAP - 1) + shift;
  if ('bond' in base) { base.bond = num(raw.bond, base.bond, 0, 100); if (isObj(raw.today)) for (const k in CARE) if (raw.today[k] > 0) base.today[k] = Math.floor(num(raw.today[k], 1, 1, 9)); }
  if (raw.moon === true && ['tsuki', 'yami'].includes(base.id)) base.moon = true;
  if (base.memories && Array.isArray(raw.memories)) base.memories = raw.memories.filter(m => typeof m === 'string').slice(-MAX_MEMORIES);
  return base;
}

const landOf = raw => (isObj(raw.world) && Number.isInteger(raw.world.seed) && raw.world.seed > 0 && raw.world.seed < 2 ** 31 && raw.world.size === BIG && raw.version === VERSION ? { seed: raw.world.seed, size: BIG } : CLASSIC); // sin terreno anotado: partida de la 0.11 o anterior

// Convierte datos guardados en una partida válida, rellenando lo que falte. null = irrecuperable.
export function normalize(raw, now = Date.now()) {
  if (!isObj(raw) || ![2, 3, VERSION].includes(raw.version)) return null;
  const s = newState(now, landOf(raw)), shift = raw.version < 4 ? OLD_SHIFT : 0;
  s.day = Math.floor(num(raw.day, 1, 1, 1e6)); s.minute = num(raw.minute, 480, 0, 1439.99);
  s.lastSeen = num(raw.lastSeen, now, 0, now);
  readPerson(raw.player, s.player, shift);
  s.twins.forEach(t => readPerson(list(raw.twins).find(o => o.id === t.id), t, shift));
  const used = new Set(list(raw.children).map(c => c.nature)), spare = Object.keys(NATURES).filter(k => !used.has(k)); // en partidas anteriores a la 0.11 no tenían forma de ser
  s.children = list(raw.children).slice(0, MAX_CHILDREN).map((c, i) => {
    const copper = c.hair === 'copper' || /^#(c7|b7)/.test(c.hair);
    const came = list(raw.familyEventLog).find(e => e.child_id === c.id)?.day, born = Math.floor(num(c.born, num(came, s.day, 1, s.day), 1, s.day)), nature = Object.hasOwn(NATURES, c.nature) ? c.nature : spare.shift();
    const child = readPerson(c, newChild(i + 1, s.player.x, s.player.y, copper ? 'copper' : 'lavender', born, nature), shift);
    child.name = text(c.name, child.name); child.grown = c.grown === true || s.day - born >= GROW_DAYS;
    return child;
  });
  if (isObj(raw.inventory)) for (const k in s.inventory) s.inventory[k] = Math.floor(num(raw.inventory[k], s.inventory[k], 0, 9999));
  s.familyEventLog = list(raw.familyEventLog).slice(-50);
  const amounts = isObj(raw.amounts) ? raw.amounts : {}; // solo se guardan los recursos que cambiaron
  for (const r of s.resources) r.amount = Math.floor(num(amounts[r.id], r.max, -1, r.max));
  for (const b of list(raw.structures).map(b => (b.type === 'cradle' ? { ...b, type: 'cot' } : b)).filter(b => Object.hasOwn(BUILDS, b.type)).slice(0, MAX_BUILDS)) {
    const at = { x: num(b.x, HOME.x - shift, 1, MAP - 1) + shift, y: num(b.y, HOME.y - shift, 1, MAP - 1) + shift };
    const spot = shift ? freeSpot(s, at.x, at.y, SOLID[b.type]) : at; // el bosque nuevo puede tener algo ahí
    if (!spot) continue;
    const made = { type: b.type, ...(BUILDS[b.type].edge ? snap(b.type, spot.x, spot.y) : spot) }, cost = BUILDS[b.type].cost;
    if (b.flip === true && TURNS.includes(b.type)) made.flip = true;
    if (b.type === 'garden' && isObj(b.crop)) made.crop = { g: Math.floor(num(b.crop.g, 0, 0, 2)), wet: b.crop.wet === true, ...(SEASONS.some(v => v.crops.includes(b.crop.k)) ? { k: b.crop.k } : {}) };
    if (isObj(b.plan)) {
      const need = isObj(b.plan.need) ? b.plan.need : {};
      made.plan = { need: Object.fromEntries(Object.keys(cost).map(k => [k, Math.floor(num(need[k], cost[k], 0, cost[k]))])), work: num(b.plan.work, BUILDS[b.type].work, 0, BUILDS[b.type].work) };
      if (!needsLeft(made.plan).length && made.plan.work <= 0) delete made.plan;
    }
    s.structures.push(made);
  }
  for (const b of s.structures) tidy(s, b); // limpia también los campamentos de versiones anteriores
  for (const i of list(raw.items).slice(0, 300)) if (i.type === 'log' && Number.isFinite(i.x) && Number.isFinite(i.y)) s.items.push({ type: 'log', x: num(i.x, 0, 1, MAP - 1), y: num(i.y, 0, 1, MAP - 1) });
  list(raw.animals).filter(a => Object.hasOwn(BEASTS, a.kind) && a.kind !== 'fox' && Number.isFinite(a.x) && Number.isFinite(a.y)).slice(0, 60).forEach((a, i) => {
    const at = (o, k, def) => num(isObj(o) ? o[k] : def, def, 1, MAP - 1), b = newBeast(i + 1, a.kind, at(a, 'x', HOME.x), at(a, 'y', HOME.y)), farm = !!BEASTS[a.kind].farm;
    b.home = { x: at(a.home, 'x', b.x), y: at(a.home, 'y', b.y) }; b.trust = farm ? Math.floor(num(a.trust, 0, 0, TRUST)) : 0;
    b.tame = farm && a.tame === true && (a.kind === 'starhen' || s.animals.filter(o => o.tame && o.kind !== 'starhen').length < MAX_FARM); b.follow = b.tame && a.follow === true; b.days = Math.floor(num(a.days, 0, 0, 9)); b.ready = b.tame && a.ready === true; s.animals.push(b);
  });
  if (isObj(raw.done)) for (const k of ['cook', 'harvest', 'fish', 'tame', 'attention', 'toy', 'cozy', 'swim', 'pat', 'trade', 'task', 'brush', 'niji', 'treasure', 'starseed', 'necklace', 'starhen', 'spring', 'summer', 'autumn']) if (raw.done[k] === true) s.done[k] = true;
  if (isObj(raw.order) && ['morning', 'afternoon', 'night'].includes(raw.order.phase) && Array.isArray(raw.order.left)) {
    s.order = { phase: raw.order.phase, kind: { morning: 'water', afternoon: 'food', night: 'bed' }[raw.order.phase], left: raw.order.left.filter(id => [...s.twins, ...s.children].some(c => c.id === id)) };
  }
  if (Array.isArray(raw.known)) s.known = Object.keys(DISHES).filter(k => DISHES[k].secret && raw.known.includes(k));
  const niji = isObj(raw.trader) && Number.isInteger(raw.trader.visits) ? raw.trader : null; // en partidas de antes de la 0.15 había un mercader distinto: Niji llega al día siguiente
  s.trader.next = niji ? Math.floor(num(niji.next, s.day + 1, 1, s.day + YEAR)) : s.day + (s.minute < TRADER.comes ? 0 : 1); if (niji) { s.trader.visits = Math.max(0, niji.visits); s.trader.met = niji.met === true; s.trader.prized = Math.floor(num(niji.prized, s.done.treasure ? yearOf(s.day) : -1, -1, yearOf(s.day))); }
  while (s.trader.next - TRADER.every >= s.day) s.trader.next -= TRADER.every; // hasta la 0.16 venía una vez al año: ahora, la próxima semana
  if (Array.isArray(raw.finds)) s.finds = Object.keys(FINDS).filter(k => raw.finds.includes(k));
  if (isObj(raw.globe) && raw.globe.day === s.day && Object.hasOwn(SKIES, raw.globe.kind)) s.globe = { day: s.day, kind: raw.globe.kind, from: Math.floor(num(raw.globe.from, 0, 0, 1439)) };
  if (Array.isArray(niji?.offers) && Array.isArray(raw.finds)) s.trader.offers = list(niji.offers).filter(o => Object.hasOwn(TRADES, o.id)).slice(0, 24).map(o => ({ id: o.id, left: Math.floor(num(o.left, 0, 0, TRADES[o.id].times)) }));
  if (!niji) { // el puerto es nuevo: lo que ya estaba construido justo ahí vuelve a la mochila como materiales
    const over = s.structures.filter(b => layerOf(b.type) !== 'ground' && dockGap(b.x, b.y) < girth(b) + 0.7);
    if (over.length) { s.structures = s.structures.filter(b => !over.includes(b)); for (const b of over) refund(s.inventory, b); s.news.push(`⚓ En el lago hay un puerto nuevo. Quitamos ${over.length === 1 ? 'una construcción que estorbaba' : `${over.length} construcciones que estorbaban`} y sus materiales están en tu mochila.`); }
  }
  if (isObj(raw.diary)) for (const k of ['told', 'lit', 'sky']) s.diary[k] = Math.floor(num(raw.diary[k], 0, 0, s.day));
  const o = isObj(raw.settings) ? raw.settings : {}, set = s.settings;
  if ([30, 60].includes(o.fps)) set.fps = o.fps;
  if ([1, 1.5, 2].includes(o.quality)) set.quality = o.quality;
  if ([3, 5, 7].includes(o.visibleChildren)) set.visibleChildren = o.visibleChildren;
  for (const k of ['sfx', 'amb', 'mus', 'voz']) if ([0, 1, 2, 3].includes(o[k])) set[k] = o[k];
  set.meter = o.meter === true; set.talk = o.talk !== false; set.near = o.near !== false; set.view = o.view === 'tall' ? 'tall' : 'wide'; set.zoom = num(o.zoom, 1, 0.8, 2);
  // Una partida anterior pudo guardarse donde ahora hay un árbol o agua.
  for (const c of [s.player, ...s.twins, ...s.children]) if (!isFree(s, c.x, c.y)) Object.assign(c, freeSpot(s, c.x, c.y) || HOME);
  if (shift) for (const c of [s.player, ...s.twins, ...s.children]) if (!findRoute(s, HOME, c, 0.5)) Object.assign(c, HOME);
  if (Array.isArray(raw.goals)) s.goals = raw.goals.filter(g => typeof g === 'string').slice(0, 40);
  checkGoals(s, true); // lo que ya estaba hecho no se anuncia otra vez
  return s;
}

export function serialize(s, now = Date.now()) {
  const person = ({ id, name, x, y, hair, needs, bond, today, memories, nature, born, grown, swim, moon }) => ({ id, name, x: swim ? swim.shore.x : x, y: swim ? swim.shore.y : y, hair, needs, bond, ...(nature ? { nature, born, grown } : {}), ...(moon ? { moon } : {}), ...(today && Object.keys(today).length ? { today } : {}), memories });
  const cm = v => Math.round(v * 100) / 100;
  const animals = s.animals.filter(a => a.kind !== 'fox').map(({ kind, x, y, home, trust, tame, follow, days, ready }) => ({ kind, x: cm(x), y: cm(y), ...(trust || tame ? { trust, tame, follow, days, ready, home: { x: cm(home.x), y: cm(home.y) } } : {}) }));
  return JSON.stringify({
    version: VERSION, world: s.world, day: s.day, minute: s.minute, lastSeen: now, player: person(s.player), twins: s.twins.map(person),
    children: s.children.map(person), inventory: settledInventory(s), structures: s.structures, items: s.items, animals, goals: s.goals, done: s.done, known: s.known, finds: s.finds, ...(s.globe ? { globe: s.globe } : {}), trader: (({ next, offers, met, visits, prized }) => ({ next, offers, met, visits, prized }))(s.trader), diary: s.diary, order: s.order, familyEventLog: s.familyEventLog.slice(-50),
    amounts: Object.fromEntries(s.resources.filter(r => r.amount !== r.max).map(r => [r.id, r.amount])), settings: s.settings,
  });
}

export function save(store, s, now = Date.now()) {
  try {
    const before = store.getItem(KEY);
    if (before) store.setItem(BACKUP, before);
    store.setItem(KEY, serialize(s, now));
    return true;
  } catch { return false; }
}

// status: new | ok | migrated | backup | lost | nostorage
export function load(store, now = Date.now()) {
  const read = key => { const t = store.getItem(key); if (!t) return { t }; try { return { t, s: normalize(JSON.parse(t), now) }; } catch { return { t }; } };
  try {
    const main = read(KEY);
    if (main.s) return { state: main.s, status: 'ok' };
    if (main.t) { store.setItem(BROKEN, main.t); store.removeItem(KEY); } // se aparta sin borrarla
    const back = read(BACKUP);
    if (back.s) return { state: back.s, status: 'backup' };
    const old = main.t ? {} : read(OLD_KEY);
    if (old.s) return { state: old.s, status: 'migrated' };
    return { state: newState(now, newWorld()), status: main.t || back.t || old.t ? 'lost' : 'new' };
  } catch { return { state: newState(now, newWorld()), status: 'nostorage' }; }
}

// Lo que costó una construcción (o lo que ya se le había puesto) vuelve como materiales.
function refund(bag, b) { const { cost } = BUILDS[b.type]; for (const k in cost) bag[k] += cost[k] - (b.plan?.need[k] || 0); if (b.crop) bag.seeds++; }

// Mudanza: la familia se va a otro terreno con la mochila, sus animales, sus metas y sus días. Lo construido vuelve como materiales.
export function moveAway(s, world, now = Date.now()) {
  const raw = JSON.parse(serialize(s, now)), bag = raw.inventory; bag.wood += s.items.filter(i => i.type === 'log').length * LOG_WOOD;
  for (const b of s.structures) refund(bag, b);
  if (s.minute >= 480) raw.day++; raw.minute = 480; for (const c of [...raw.twins, ...raw.children]) delete c.today; // llegan por la mañana
  while (raw.trader.next <= raw.day) raw.trader = { ...raw.trader, next: raw.trader.next + TRADER.every, offers: null }; raw.world = useWorld(world); const around = (o, i, n, far) => Object.assign(o, { x: HOME.x + Math.cos(i / n * 6.283) * far, y: HOME.y + Math.sin(i / n * 6.283) * far });
  Object.assign(raw.player, HOME); raw.twins.forEach((c, i) => around(c, i + 0.4, 2, 2)); raw.children.forEach((c, i, l) => around(c, i, l.length, 3));
  raw.animals = raw.animals.filter(a => a.tame).map((a, i, l) => { around(a, i, l.length, 5); return { ...a, home: { x: a.x, y: a.y } }; });
  const m = normalize({ ...raw, structures: [], items: [], amounts: {}, order: null }, now); for (const a of m.animals) { Object.assign(a, freeSpot(m, a.x, a.y, 0.45) || HOME); a.home = { x: a.x, y: a.y }; } return m;
}
// Un vistazo a una partida guardada, sin abrirla. null: no es una partida.
export const peek = raw => (isObj(raw) && [2, 3, VERSION].includes(raw.version) && isObj(raw.player) && Array.isArray(raw.twins) ? { day: Math.floor(num(raw.day, 1, 1, 1e6)), kids: Math.min(MAX_CHILDREN, list(raw.children).length), built: list(raw.structures).length } : null);
export const past = store => { try { return peek(JSON.parse(store.getItem(PAST))); } catch { return null; } };
