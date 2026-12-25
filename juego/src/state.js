// Partida: creación, validación, guardado con copia de respaldo y migración desde la 0.2.
import { VERSION, MAP, MAX_CHILDREN, MAX_MEMORIES } from './config.js';
import { seedResources, isFree, freeSpot } from './world.js';

export const KEY = 'ftn_save', BACKUP = 'ftn_save_bak', BROKEN = 'ftn_save_broken', OLD_KEY = 'ftn_v02';

export const defaultSettings = () => ({ fps: 30, quality: 1.5, visibleChildren: 7, meter: false });

export const newState = (now = Date.now()) => ({
  version: VERSION, day: 1, minute: 480, lastSeen: now,
  player: { id: 'otoosan', name: 'Otoosan', x: 24, y: 24, needs: { hunger: 12, thirst: 15, energy: 90 } },
  inventory: { wood: 0, stone: 0, fiber: 0, berries: 2, water: 0, fish: 0, rope: 0 },
  structures: [], children: [], familyEventLog: [],
  twins: [
    { id: 'tsuki', name: 'Tsuki', x: 26, y: 22, hair: 'lavender', needs: { hunger: 18, thirst: 20, energy: 82, social: 44, fun: 55 }, personality: { independence: 0.95, social: 0.38, creativity: 0.92, affection: 0.62 }, memories: [] },
    { id: 'yami', name: 'Yami', x: 22, y: 25, hair: 'copper', needs: { hunger: 15, thirst: 18, energy: 88, social: 28, fun: 38 }, personality: { independence: 0.78, social: 0.92, creativity: 0.95, affection: 0.95 }, memories: [] },
  ],
  resources: seedResources(),
  settings: defaultSettings(),
});

export function newChild(n, x, y, hair) {
  return { id: 'child_' + n, name: 'Peque ' + n, x, y, hair, needs: { hunger: 20, thirst: 18, energy: 90, social: 25, fun: 35 },
    personality: { independence: 0.35, social: 0.85, creativity: 0.6, affection: 0.9 }, memories: ['Llegó a la familia Nakamura'] };
}

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v, def, lo, hi) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : def);
const list = v => (Array.isArray(v) ? v.filter(isObj) : []);
const text = (v, def) => (typeof v === 'string' && v ? v.slice(0, 60) : def);

function readPerson(raw, base) {
  raw = isObj(raw) ? raw : {};
  const from = isObj(raw.needs) ? raw.needs : raw; // en la 0.2 las necesidades de Otoosan iban sueltas
  for (const k in base.needs) base.needs[k] = num(from[k], base.needs[k], 0, 100);
  base.x = num(raw.x, base.x, 1, MAP - 1); base.y = num(raw.y, base.y, 1, MAP - 1);
  if (base.memories && Array.isArray(raw.memories)) base.memories = raw.memories.filter(m => typeof m === 'string').slice(-MAX_MEMORIES);
  return base;
}

// Convierte datos guardados en una partida válida, rellenando lo que falte. null = irrecuperable.
export function normalize(raw, now = Date.now()) {
  if (!isObj(raw) || (raw.version !== 2 && raw.version !== VERSION)) return null;
  const s = newState(now);
  s.day = Math.floor(num(raw.day, 1, 1, 1e6)); s.minute = num(raw.minute, 480, 0, 1439.99);
  s.lastSeen = num(raw.lastSeen, now, 0, now);
  readPerson(raw.player, s.player);
  s.twins.forEach(t => readPerson(list(raw.twins).find(o => o.id === t.id), t));
  s.children = list(raw.children).slice(0, MAX_CHILDREN).map((c, i) => {
    const copper = c.hair === 'copper' || /^#(c7|b7)/.test(c.hair);
    const child = readPerson(c, newChild(i + 1, s.player.x, s.player.y, copper ? 'copper' : 'lavender'));
    child.name = text(c.name, child.name);
    return child;
  });
  if (isObj(raw.inventory)) for (const k in s.inventory) s.inventory[k] = Math.floor(num(raw.inventory[k], s.inventory[k], 0, 9999));
  s.structures = list(raw.structures).filter(b => ['fire', 'shelter'].includes(b.type)).slice(0, 60)
    .map(b => ({ type: b.type, x: num(b.x, 24, 1, MAP - 1), y: num(b.y, 24, 1, MAP - 1) }));
  s.familyEventLog = list(raw.familyEventLog).slice(-50);
  // La 0.2 guardaba los recursos completos; ahora solo la cantidad de los que cambiaron.
  const amounts = raw.version === 2 ? Object.fromEntries(list(raw.resources).map(r => [r.id, r.amount])) : isObj(raw.amounts) ? raw.amounts : {};
  for (const r of s.resources) r.amount = Math.floor(num(amounts[r.id], r.max, 0, r.max));
  const o = isObj(raw.settings) ? raw.settings : {}, set = s.settings;
  if ([30, 60].includes(o.fps)) set.fps = o.fps;
  if ([1, 1.5, 2].includes(o.quality)) set.quality = o.quality;
  if ([3, 5, 7].includes(o.visibleChildren)) set.visibleChildren = o.visibleChildren;
  set.meter = o.meter === true;
  // En la 0.2 se podía guardar estando dentro de un árbol o del río.
  for (const c of [s.player, ...s.twins, ...s.children]) if (!isFree(s, c.x, c.y)) Object.assign(c, freeSpot(s, c.x, c.y) || { x: 24, y: 24 });
  return s;
}

export function serialize(s, now = Date.now()) {
  const person = ({ id, name, x, y, hair, needs, memories }) => ({ id, name, x, y, hair, needs, memories });
  return JSON.stringify({
    version: VERSION, day: s.day, minute: s.minute, lastSeen: now, player: person(s.player), twins: s.twins.map(person),
    children: s.children.map(person), inventory: s.inventory, structures: s.structures, familyEventLog: s.familyEventLog.slice(-50),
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
