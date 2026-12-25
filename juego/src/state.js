// Partida: creación, validación, guardado con copia de respaldo y migración desde la 0.2.
import { VERSION, MAP, HOME, SOLID, BUILDS, MAX_CHILDREN, MAX_MEMORIES } from './config.js';
import { seedResources, isFree, freeSpot, findRoute } from './world.js';
import { settledInventory, needsLeft, tidy } from './camp.js';

export const KEY = 'ftn_save', BACKUP = 'ftn_save_bak', BROKEN = 'ftn_save_broken', OLD_KEY = 'ftn_v02';

export const defaultSettings = () => ({ fps: 30, quality: 1.5, visibleChildren: 7, meter: false });

export const newState = (now = Date.now()) => ({
  version: VERSION, day: 1, minute: 480, lastSeen: now,
  player: { id: 'otoosan', name: 'Otoosan', ...HOME, needs: { hunger: 12, thirst: 15, energy: 90 } },
  inventory: { wood: 0, stone: 0, fiber: 0, berries: 2, water: 0, fish: 0, rope: 0 },
  structures: [], items: [], order: null, children: [], familyEventLog: [],
  news: [], falls: [], // avisos y árboles cayendo: solo del momento, no se guardan
  twins: [
    { id: 'tsuki', name: 'Tsuki', x: HOME.x + 2, y: HOME.y - 2, hair: 'lavender', needs: { hunger: 18, thirst: 20, energy: 82, social: 44, fun: 55 }, personality: { independence: 0.95, social: 0.38, creativity: 0.92, affection: 0.62 }, bond: 70, memories: [] },
    { id: 'yami', name: 'Yami', x: HOME.x - 2, y: HOME.y + 1, hair: 'copper', needs: { hunger: 15, thirst: 18, energy: 88, social: 28, fun: 38 }, personality: { independence: 0.78, social: 0.92, creativity: 0.95, affection: 0.95 }, bond: 70, memories: [] },
  ],
  resources: seedResources(),
  settings: defaultSettings(),
});

export function newChild(n, x, y, hair) {
  return { id: 'child_' + n, name: 'Peque ' + n, x, y, hair, needs: { hunger: 20, thirst: 18, energy: 90, social: 25, fun: 35 },
    personality: { independence: 0.35, social: 0.85, creativity: 0.6, affection: 0.9 }, bond: 70, memories: ['Llegó a la familia Nakamura'] };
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
  if ('bond' in base) base.bond = num(raw.bond, base.bond, 0, 100);
  if (base.memories && Array.isArray(raw.memories)) base.memories = raw.memories.filter(m => typeof m === 'string').slice(-MAX_MEMORIES);
  return base;
}

// Convierte datos guardados en una partida válida, rellenando lo que falte. null = irrecuperable.
export function normalize(raw, now = Date.now()) {
  if (!isObj(raw) || ![2, 3, VERSION].includes(raw.version)) return null;
  const s = newState(now), shift = raw.version < 4 ? OLD_SHIFT : 0;
  s.day = Math.floor(num(raw.day, 1, 1, 1e6)); s.minute = num(raw.minute, 480, 0, 1439.99);
  s.lastSeen = num(raw.lastSeen, now, 0, now);
  readPerson(raw.player, s.player, shift);
  s.twins.forEach(t => readPerson(list(raw.twins).find(o => o.id === t.id), t, shift));
  s.children = list(raw.children).slice(0, MAX_CHILDREN).map((c, i) => {
    const copper = c.hair === 'copper' || /^#(c7|b7)/.test(c.hair);
    const child = readPerson(c, newChild(i + 1, s.player.x, s.player.y, copper ? 'copper' : 'lavender'), shift);
    child.name = text(c.name, child.name);
    return child;
  });
  if (isObj(raw.inventory)) for (const k in s.inventory) s.inventory[k] = Math.floor(num(raw.inventory[k], s.inventory[k], 0, 9999));
  s.familyEventLog = list(raw.familyEventLog).slice(-50);
  const amounts = isObj(raw.amounts) ? raw.amounts : {}; // solo se guardan los recursos que cambiaron
  for (const r of s.resources) r.amount = Math.floor(num(amounts[r.id], r.max, -1, r.max));
  for (const b of list(raw.structures).filter(b => Object.hasOwn(BUILDS, b.type)).slice(0, 400)) {
    const at = { x: num(b.x, HOME.x - shift, 1, MAP - 1) + shift, y: num(b.y, HOME.y - shift, 1, MAP - 1) + shift };
    const spot = shift ? freeSpot(s, at.x, at.y, SOLID[b.type]) : at; // el bosque nuevo puede tener algo ahí
    if (!spot) continue;
    const made = { type: b.type, ...spot }, cost = BUILDS[b.type].cost;
    if (isObj(b.plan)) {
      const need = isObj(b.plan.need) ? b.plan.need : {};
      made.plan = { need: Object.fromEntries(Object.keys(cost).map(k => [k, Math.floor(num(need[k], cost[k], 0, cost[k]))])), work: num(b.plan.work, BUILDS[b.type].work, 0, BUILDS[b.type].work) };
      if (!needsLeft(made.plan).length && made.plan.work <= 0) delete made.plan;
    }
    s.structures.push(made);
  }
  for (const b of s.structures) tidy(s, b); // limpia también los campamentos de versiones anteriores
  for (const i of list(raw.items).slice(0, 300)) if (i.type === 'log' && Number.isFinite(i.x) && Number.isFinite(i.y)) s.items.push({ type: 'log', x: num(i.x, 0, 1, MAP - 1), y: num(i.y, 0, 1, MAP - 1) });
  if (isObj(raw.order) && ['morning', 'afternoon', 'night'].includes(raw.order.phase) && Array.isArray(raw.order.left)) {
    s.order = { phase: raw.order.phase, kind: { morning: 'water', afternoon: 'food', night: 'bed' }[raw.order.phase], left: raw.order.left.filter(id => [...s.twins, ...s.children].some(c => c.id === id)) };
  }
  const o = isObj(raw.settings) ? raw.settings : {}, set = s.settings;
  if ([30, 60].includes(o.fps)) set.fps = o.fps;
  if ([1, 1.5, 2].includes(o.quality)) set.quality = o.quality;
  if ([3, 5, 7].includes(o.visibleChildren)) set.visibleChildren = o.visibleChildren;
  set.meter = o.meter === true;
  // Una partida anterior pudo guardarse donde ahora hay un árbol o agua.
  for (const c of [s.player, ...s.twins, ...s.children]) if (!isFree(s, c.x, c.y)) Object.assign(c, freeSpot(s, c.x, c.y) || HOME);
  if (shift) for (const c of [s.player, ...s.twins, ...s.children]) if (!findRoute(s, HOME, c, 0.5)) Object.assign(c, HOME);
  return s;
}

export function serialize(s, now = Date.now()) {
  const person = ({ id, name, x, y, hair, needs, bond, memories }) => ({ id, name, x, y, hair, needs, bond, memories });
  return JSON.stringify({
    version: VERSION, day: s.day, minute: s.minute, lastSeen: now, player: person(s.player), twins: s.twins.map(person),
    children: s.children.map(person), inventory: settledInventory(s), structures: s.structures, items: s.items, order: s.order, familyEventLog: s.familyEventLog.slice(-50),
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
    return { state: newState(now), status: main.t || back.t || old.t ? 'lost' : 'new' };
  } catch { return { state: newState(now), status: 'nostorage' }; }
}
