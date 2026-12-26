// Lo que hacen los objetos que Niji trae de sus viajes (¡arruina la sorpresa!). La lista está en FINDS, en config.js. Sin nada de pantalla.
import { HOME, FINDS, GIFTS, SKIES, JADE_ENERGY, TRUST } from './config.js';
import { dist, freeSpot } from './world.js';
import { shownFamily, readyBuilds, campOf, isChild, add, addBond, putDown, cue, pop, willHelp } from './camp.js';
import { newBeast } from './farm.js';
import { asleepNow, startPlay } from './bond.js';
import { speak } from './talk.js';
import { isCritical } from './sim.js';

export const owns = (s, k) => s.inventory[k] > 0;
export const FIND_IDS = Object.keys(FINDS);
const busyNow = s => (s.scene || s.duo || s.play ? 'Ahorita están ocupados.' : s.player.swim ? 'Primero sal del agua.' : s.player.bed ? 'Primero levántate.' : null);
const notNow = (s, text) => { cue(s, 'no'); return text; };
export const usable = k => ['use', 'treat'].includes(FINDS[k].how);

// ---------- Desde la Mochila ----------
export function useFind(s, k, rng = Math.random) { // el cambio de clima y el regreso piden algo más: askSky y goHome
  if (!owns(s, k)) return notNow(s, 'Ya no tienes.');
  if (FINDS[k].how === 'treat') return snack(s, k); const no = busyNow(s); if (no) return notNow(s, no);
  return k === 'conch' ? callAll(s) : k === 'kite' ? fly(s, rng) : '';
}
function snack(s, k) { // Otoosan se lo come
  const p = s.player, { eat, name } = GIFTS[k]; s.inventory[k]--; treatTo(p, eat); cue(s, 'eat', p); return `${name}: ¡qué rico! ${eat.energy ? 'Te sientes como nuevo.' : eat.thirst > 50 ? 'Se te quitó la sed.' : 'Quedaste lleno.'}`;
}
export function treatTo(c, eat) { for (const k in eat) add(c, k, k === 'energy' ? eat[k] : -eat[k]); }
function callAll(s) { // todas las despiertas corren a donde estás
  const p = s.player, come = shownFamily(s).filter(c => !c.swim && !asleepNow(c) && willHelp(c)); cue(s, 'conch', p); s.puffs.push({ x: p.x, y: p.y, t: 0 });
  for (const c of come) { putDown(s, c); c.task = null; c.route = null; c.act = { kind: 'otoosan', follow: 'player', reach: 1.5 + come.indexOf(c) * 0.12, time: 14 }; } if (come.length) speak(s, come[0], 'hi', { phrase: 0 });
  return come.length ? `¡Uuuuuh! ${come.length > 1 ? 'Todas vienen' : `${come[0].name} viene`} corriendo.` : '¡Uuuuuh! Nadie contesta: están dormidas o molestas.';
}
function fly(s, rng) {
  const c = shownFamily(s).filter(c => !c.swim && !asleepNow(c) && c.needs.energy > 12).sort((a, b) => dist(a, s.player) - dist(b, s.player))[0]; if (!c) return notNow(s, 'Nadie tiene ganas de jugar ahorita.'); return startPlay(s, c, rng, true);
}
export function whyNoSky(s) { return s.globe?.day === s.day ? 'La nieve de adentro todavía se está asentando. Agítala otra vez mañana.' : null; }
export function askSky(s, kind) {
  const no = whyNoSky(s); if (no) return notNow(s, no); if (!owns(s, 'snowglobe') || !SKIES[kind]) return ''; s.globe = { day: s.day, kind, from: Math.floor(s.minute) }; cue(s, 'tinkle', s.player);
  return { sun: 'Las nubes se van. ¡Qué día tan bonito!', rain: 'Huele a tierra mojada… ¡Empieza a llover!', snow: 'Un copo, dos copos… ¡Está nevando!' }[kind];
}
export function whyNoHome(s) { const c = campOf(s); return busyNow(s) || (dist(c, s.player) < 9 ? 'Ya estás en el campamento.' : null); }
export function goHome(s) { // a Otoosan, a quien lo acompañe y a los animales que lo sigan
  const no = whyNoHome(s); if (no) return []; const p = s.player, c = campOf(s), come = shownFamily(s).filter(o => !o.swim && (o.task?.kind === 'follow' || dist(o, p) < 5)); p.fishing = p.seat = null;
  for (const o of [p, ...come, ...s.animals.filter(a => a.follow)]) { Object.assign(o, freeSpot(s, c.x + 1.6, c.y + 1.6, undefined, [p, ...come].filter(v => v !== o)) || HOME); o.route = null; if (o.act) o.act = null; } return come;
}

// ---------- Lo que pasa solo ----------
export function morning(s) { // la campana alegra a todas y, si guardaste el huevo, nace alguien
  if (readyBuilds(s, 'chime').length) for (const c of [...s.twins, ...s.children]) { addBond(c, 1); add(c, 'fun', -30); }
  if (!owns(s, 'starsegg')) return; s.inventory.starsegg--; const c = campOf(s), at = freeSpot(s, c.x + 1.4, c.y + 1.4, 0.45) || HOME, a = newBeast(s.animals.reduce((n, o) => Math.max(n, o.id), 0) + 1, 'starhen', at.x, at.y);
  Object.assign(a, { trust: TRUST, tame: true, ready: true }); s.animals.push(a); s.done.starhen = true; s.news.push('🐣 ¡Crac! Del huevo de colores nació una gallina estelar. Cada mañana da dos huevos.');
}
export function keepGoing(s) { const p = s.player; if (p.needs.energy < JADE_ENERGY && owns(s, 'jadepaw')) p.needs.energy = JADE_ENERGY; } // el amuleto

// ---------- Cajita de música ----------
export const TUNE = 15, HEARD = 6.5; // segundos que dura y hasta dónde se oye
const BUSY = ['haul', 'log', 'take', 'toy', 'duo', 'cuddle', 'swim', 'sleep']; // lo que no dejan de hacer por bailar
export function windUp(s, b) {
  if (s.tune) return 'Todavía está sonando.'; const no = busyNow(s); if (no) return notNow(s, no); s.tune = { b, t: 0, beat: 0 }; cue(s, 'musicbox', b);
  const come = shownFamily(s).filter(c => dist(c, b) < HEARD && !c.swim && !c.carry && !asleepNow(c) && willHelp(c) && !isCritical(c) && !BUSY.includes(c.act?.kind));
  for (const [i, c] of come.entries()) { const a = i / come.length * 6.283 + 0.5, at = freeSpot(s, b.x + Math.cos(a) * 1.7, b.y + Math.sin(a) * 1.7) || c; c.route = null; c.act = { kind: 'dance', x: at.x, y: at.y, reach: 0.6, time: TUNE }; }
  return come.length ? `${come.length > 1 ? 'Todas bailan' : `${come[0].name} baila`} al ritmo de la cajita.` : 'Suena una canción muy vieja y muy bonita.';
}
export function updateTune(s, dt) {
  const v = s.tune; if (!v) return; v.t += dt; if (!s.structures.includes(v.b) || v.t > TUNE) { for (const c of shownFamily(s)) if (c.act?.kind === 'dance') c.act = null; s.tune = null; return; }
  if ((v.beat -= dt) > 0) return; v.beat = 0.9; pop(s, v.b, 'note'); for (const c of shownFamily(s)) if (c.act?.kind === 'dance' && c.act.there) {
    add(c, 'fun', -4); add(c, 'social', -2); if (!c.today.tune) { c.today.tune = 1; addBond(c, 3); if (!isChild(c)) speak(s, c, 'got', { phrase: 0 }); }
  }
}
