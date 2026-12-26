// Encargos: lo que Otoosan le pide a alguien de la familia. Dan unas vueltas, avisan al terminar y a veces dicen que no. Sin nada de pantalla.
import { TASKS, TASK_FUN, ITEM_NAMES, LOG_WOOD } from './config.js';
import { dist, resourcesNear, radiusOf, sizeOf } from './world.js';
import { isChild, isSmall, traits, add, willHelp, isBedtime, shownFamily, workers, near, jobFor, canLift, putDown, cue } from './camp.js';
import { choreFor, plotNeeds } from './farm.js';
import { speak } from './talk.js';

const AROUND = 16, MAX_TURNS = 40; // qué tan lejos de ti busca árboles y piedras, y vueltas como mucho por encargo
const ageOf = c => (isSmall(c) ? 0 : isChild(c) ? 1 : 2);
export const tasksFor = c => Object.keys(TASKS).filter(k => TASKS[k].who <= ageOf(c));

// El siguiente paso de un encargo, o null si ya no hay nada que hacer. free: un paso que no cuenta como vuelta.
function stepOf(s, c, t, rng) {
  const taken = new Set(workers(s).filter(o => o !== c).map(o => o.act?.item || o.act?.r)), free = job => job && { ...job, free: true };
  const dig = (kind, types, time) => { const list = []; for (const r of resourcesNear(s, t.at.x, t.at.y, AROUND)) if (types.includes(r.type) && r.amount > 0 && r.id !== c.avoid && !taken.has(r) && dist(r, t.at) < AROUND) list.push(r); const r = near(list, c); return r && { kind, r, id: r.id, x: r.x, y: r.y, reach: radiusOf(r) + 0.85, time: time(r) }; };
  if (t.kind === 'carry') return jobFor(s, c);
  if (t.kind === 'rest') return c.needs.energy < 88 ? { kind: 'rest', x: c.x, y: c.y, reach: 9, time: 999 } : null;
  if (t.kind === 'chop') { // primero trae los troncos que ya están en el suelo; luego, otro árbol
    const log = near(s.items.filter(o => !taken.has(o) && dist(o, t.at) < AROUND + 3), c); if (log && canLift(s, c)) return { kind: 'log', item: log, x: log.x, y: log.y, reach: 0.8, time: 0.6, free: true };
    return t.left > 0 ? dig('chop', ['tree'], r => (1 + sizeOf(r) * 1.3) / Math.max(1, traits(c).strength)) : null;
  }
  if (t.kind === 'mine') return dig('mine', ['stone', 'boulder'], r => (1.4 + sizeOf(r) * 1.1) / Math.max(1, traits(c).strength));
  if (t.kind === 'garden') return choreFor(s, c, rng, 'harvest') || choreFor(s, c, rng, 'wet') || (s.structures.some(b => b.type === 'garden' && !b.plan && plotNeeds(b) === 'wet') && free(choreFor(s, c, rng, 'fetch'))) || choreFor(s, c, rng, 'sow');
  return choreFor(s, c, rng, t.kind);
}

// Por qué dice que no, o null si acepta.
export function taskWhyNot(s, c, kind) {
  const n = c.needs, easy = kind === 'rest' || kind === 'follow';
  if (!shownFamily(s).includes(c)) return 'Hoy anda por su cuenta. Muéstrala en Ajustes.';
  if (c.act?.kind === 'sleep' && c.act.there) return 'Está dormida.'; if (isBedtime(s)) return 'Ya es hora de dormir.';
  if (c.swim) return 'Está nadando.'; if (s.play || s.scene || s.duo) return 'Ahorita están ocupados.';
  if (!willHelp(c)) return 'Sigue molesta contigo. Primero dale atención.'; if (easy) return null;
  if (n.energy < 25) return 'Está muy cansada. Mejor que descanse.'; if (n.thirst > 80) return 'Primero quiere beber.'; if (n.hunger > 80) return 'Primero quiere comer.';
  return n.fun > 90 ? 'Ya se aburrió de trabajar. Jueguen o bailen un rato.' : null;
}
const YES = { tsuki: 'Tsuki asiente: ella se encarga.', yami: '¡Yami sale corriendo a hacerlo!' };
export function giveTask(s, c, kind, rng = Math.random) {
  const o = TASKS[kind], why = taskWhyNot(s, c, kind); if (why) { cue(s, 'no'); if (!willHelp(c)) speak(s, c, 'angry'); return `${c.name}: ${why}`; }
  const t = { kind, left: o.times, turns: 0, got: {}, at: { x: s.player.x, y: s.player.y } }, was = c.avoid; c.avoid = null;
  if (kind !== 'follow' && !stepOf(s, c, t, rng)) { c.avoid = was; cue(s, 'no'); return kind === 'rest' ? `${c.name} no está cansada.` : o.none; }
  putDown(s, c); c.task = t; c.act = c.route = null; s.done.task = true; speak(s, c, 'ok', { phrase: 0.6 });
  return kind === 'follow' ? `${c.name} va contigo.` : kind === 'rest' ? `${c.name} se va a descansar.` : YES[c.id] || `¡${c.name} quiere ayudar!`;
}
export function dropTask(s, c) { c.task = null; if (c.act && c.act.kind !== 'sleep') { putDown(s, c); c.act = c.route = null; } return `${c.name} ya puede hacer lo que quiera.`; }

// Lo que sigue de su encargo. Lo pregunta decide() cada vez que termina algo; al acabar, avisa.
export function taskAct(s, c, rng) {
  const t = c.task; if (!t) return null;
  if (t.kind === 'follow') return { kind: 'otoosan', follow: 'player', reach: 1.5 + rng() * 0.6, time: 20 };
  const job = c.needs.energy > 12 && t.turns++ < MAX_TURNS && (t.left > 0 || t.kind === 'chop') ? stepOf(s, c, t, rng) : null; if (!job) { endTask(s, c); return null; }
  if (!job.free) t.left--; return job;
}
export function tally(c) { // lo que va trayendo
  const t = c.task, l = c.carry; if (!t || !l) return; const k = l.type === 'log' ? 'wood' : l.type; t.ok = true; t.got[k] = (t.got[k] || 0) + l.n * (l.type === 'log' ? LOG_WOOD : 1);
}
function endTask(s, c) {
  const t = c.task, got = Object.entries(t.got).map(([k, n]) => `${n} de ${ITEM_NAMES[k]}`).join(' y '), done = { carry: 'ya cargó todo', garden: 'dejó atendido el huerto', cook: 'ya cocinó lo que había', rest: 'ya descansó' }[t.kind]; c.task = null;
  const text = done || (got ? `trajo ${got}` : null); s.news.push(text ? `📋 ${c.name} ${text}.` : `📋 ${c.name} no encontró cómo hacerlo y regresó.`);
  if (t.kind !== 'rest') { add(c, 'fun', TASK_FUN); if (text) c.cheer = 1.1; }
}
