// Cariño: la atención de cada día, el pescado fresco, jugar con una pluma y los mimos en la cama grande. Sin nada de pantalla.
import { CARE, CARE_BONUS, GIFTS, EFFORT, CHILD_BOND, MAX_CHILDREN, MAX_MEMORIES, SOLID, RAW_FISH } from './config.js';
import { dist, isFree, freeSpot, walk, walled } from './world.js';
import { isChild, traits, natureOf, add, addBond, willHelp, satisfy, putDown, cue, pop } from './camp.js';
import { loveTimes } from './calendar.js';
import { speak } from './talk.js';
import { treatTo } from './finds.js';

export const asleepNow = c => c.act?.kind === 'sleep' && c.act.there;
export function delight(s, c, loud = true, moment = 'nya') { // se le nota contenta: corazones y un maullido; las hijas, risas y notas
  pop(s, c, isChild(c) ? 'note' : 'heart'); if (loud) speak(s, c, moment);
}

// ---------- Lo que te cansa ----------
export function spend(s, kind) { const p = s.player, e = EFFORT[kind]; add(p, 'energy', -e.energy); add(p, 'hunger', e.hunger); add(p, 'thirst', e.thirst); }
export function tooTired(s, kind) { // por qué no tienes fuerzas para eso, o null si sí. Un abrazo siempre se puede
  const n = s.player.needs, e = EFFORT[kind]; return n.energy - e.energy < 5 ? 'Estás muy cansado. Duerme o recuéstate un rato.' : n.thirst + e.thirst > 95 ? 'Tienes mucha sed. Primero bebe.' : n.hunger + e.hunger > 95 ? 'Tienes mucha hambre. Primero come.' : null;
}

// ---------- Atención del día ----------
const DAILY = Object.keys(CARE).filter(k => CARE[k].daily);
export const givenToday = c => DAILY.filter(k => c.today[k]);
export const missingToday = c => DAILY.filter(k => !c.today[k]).map(k => CARE[k].name);
// Cada atención da cariño; la primera del día es la que más. Con las tres en un mismo día hay premio. Si está molesta, todas cuentan completas: así siempre se puede arreglar.
export function attend(s, c, kind) {
  const n = c.today[kind] = (c.today[kind] || 0) + 1, base = CARE[kind].gain[willHelp(c) ? n - 1 : 0] || 0, gain = (base && natureOf(c)?.loves === kind ? base + 2 : base) * loveTimes(s, c); addBond(c, gain); c.cheer = 1.1; delight(s, c, true, kind === 'fish' ? 'fish' : kind === 'play' ? 'got' : 'nya');
  if (n === 1 && CARE[kind].daily && !missingToday(c).length) { addBond(c, CARE_BONUS); s.done.attention = true; s.news.push(`${c.name} tuvo hoy toda tu atención: está feliz.`); for (let i = 0; i < 3; i++) delight(s, c, false); }
  return gain;
}
export const remember = (c, text) => { c.memories.push(text); c.memories = c.memories.slice(-MAX_MEMORIES); };

const nope = (s, text) => { cue(s, 'no'); return text; };
export function care(s, chosen) { // un abrazo
  const c = chosen || [...s.twins, ...s.children].sort((a, b) => dist(a, s.player) - dist(b, s.player))[0];
  if (dist(c, s.player) > 3) return nope(s, `Acércate a ${chosen ? c.name : 'alguien de la familia'}.`);
  const gain = attend(s, c, 'hug'); add(c, 'social', -22); add(c, 'fun', -8); remember(c, 'Momento cariñoso con Otoosan');
  if (!gain) return `${c.name} ya tuvo muchos abrazos hoy, pero no se queja.`;
  return { tsuki: 'Tsuki se queda a tu lado, algo más relajada.', yami: 'Yami te abraza emocionada.' }[c.id] || `${c.name} sonríe contenta.`;
}
export const giftsLeft = (s, c) => Object.keys(GIFTS).filter(k => s.inventory[k] > 0 && (!GIFTS[k].twins || (c && !isChild(c) && !c.moon))); // las lágrimas de luna son solo para Tsuki y Yami, una para cada una
export function gift(s, c, k = giftsLeft(s, c)[0]) {
  if (!k || s.inventory[k] < 1) return nope(s, 'No tienes nada que regalar. Haz algo en la Mochila o búscale algo a Niji cuando venga.');
  const g = GIFTS[k]; s.inventory[k]--; if (g.twins) c.moon = true; addBond(c, g.bond * loveTimes(s, c)); add(c, 'fun', -g.fun); if (g.eat) { treatTo(c, g.eat); if (g.eat.hunger > 20) satisfy(s, c, 'food'); if (g.eat.thirst > 50) satisfy(s, c, 'water'); cue(s, 'eat', c); } delight(s, c, true, 'thanks'); remember(c, `Otoosan le regaló: ${g.name.toLowerCase()}`); return `${c.name} ${g.text}`;
}
export function treat(s, c) { // pescado fresco: lo que más les gusta
  if (s.inventory.fish < 1) return nope(s, 'No tienes pescado fresco. Pesca en el río o en el lago.');
  if (asleepNow(c)) return nope(s, `${c.name} está dormida. Guárdaselo para cuando despierte.`);
  s.inventory.fish--; add(c, 'hunger', -RAW_FISH); satisfy(s, c, 'food'); const gain = attend(s, c, 'fish'); remember(c, 'Otoosan le dio pescado fresco');
  return gain ? { tsuki: 'Tsuki mueve la cola: ¡pescado fresco!', yami: '¡Yami se lo come de un bocado!' }[c.id] || `¡A ${c.name} le brillan los ojos!` : `${c.name} ya comió mucho pescado hoy, pero no dice que no.`;
}

// ---------- Jugar: persiguen una pluma atada al hilo de la caña ----------
const PLAY = { time: 20, line: 3.2, call: 7, crowd: 4 }; // segundos, largo del hilo, desde dónde se unen y cuántas juegan
export function startPlay(s, c, rng = Math.random, kite = false) { // kite: con el papalote vienen todas, y desde más lejos
  const p = s.player; if (s.play) return ''; if (p.swim || c.swim) return nope(s, 'Primero salgan del agua.'); const call = kite ? 10 : PLAY.call; if (dist(c, p) > call) return nope(s, `Acércate a ${c.name} para jugar.`);
  if (asleepNow(c)) return nope(s, `${c.name} está dormida.`); if (c.needs.energy < 12) return nope(s, `${c.name} está muy cansada para jugar.`); if (p.carry) return nope(s, 'Primero deja los troncos.'); if (tooTired(s, 'play')) return nope(s, tooTired(s, 'play'));
  p.bed = p.fishing = p.seat = null; const near = [...(kite ? s.twins : []), ...s.children.slice(0, s.settings.visibleChildren)].filter(k => k !== c && !k.swim && dist(k, p) < call && !asleepNow(k) && k.needs.energy > 12).slice(0, kite ? 9 : PLAY.crowd - 1), who = [c, ...near];
  for (const k of who) { putDown(s, k); k.act = { kind: 'toy', x: k.x, y: k.y, reach: 9, time: Infinity, kite }; k.route = null; k.wait = 0.3; }
  s.play = { t: 0, who, kite, caught: 0, turn: 0, toy: { x: p.x, y: p.y, from: { x: p.x, y: p.y }, to: { x: p.x, y: p.y }, k: 1, rest: 0 } }; toss(s, rng); cue(s, 'cast', p); speak(s, c, 'play');
  return `${near.length ? `${c.name} y ${near.length > 1 ? 'las demás' : near[0].name} persiguen` : `${c.name} persigue`} ${kite ? 'el papalote. Toca el suelo para moverlo' : 'la pluma. Toca el suelo para moverla'}.`;
}
function toss(s, rng, aim) { // la pluma salta a otro lado, siempre a donde se pueda llegar. aim: hacia dónde se quiere mover
  const p = s.player, t = s.play.toy, go = to => Object.assign(t, { from: { x: t.x, y: t.y }, to, k: 0, rest: 0 }), fits = to => isFree(s, to.x, to.y, 0.3) && !walled(s, p, to);
  if (aim) { const d = dist(aim, p), k = Math.min(1, PLAY.line / (d || 1)), to = { x: p.x + (aim.x - p.x) * k, y: p.y + (aim.y - p.y) * k }; if (fits(to)) return go(to); }
  for (let i = 0; i < 12; i++) { const a = s.play.turn += 1.6 + rng() * 2.6, r = 2 + rng() * (PLAY.line - 2), to = { x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r }; if (fits(to)) return go(to); }
  go({ x: p.x, y: p.y });
}
export function tug(s, aim, rng = Math.random) { if (s.play) { toss(s, rng, aim); cue(s, 'cast', s.player); } return ''; }
export function stopPlay(s) {
  const g = s.play; if (!g) return ''; s.play = null; const fun = g.t > 4 || g.caught > 0, n = g.caught, times = `${n} ${n > 1 ? 'veces' : 'vez'}`;
  for (const c of g.who) { if (c.act?.kind === 'toy') c.act = null; c.leap = 0; if (fun) { attend(s, c, 'play'); add(c, 'fun', -60); add(c, 'social', -15); add(c, 'energy', -3); remember(c, g.kite ? 'Persiguió el papalote carpa' : 'Jugó con la pluma'); if (g.kite) addBond(c, 1); } }
  if (!fun || !g.who.length) return ''; s.done.toy = true; spend(s, 'play');
  return g.who.length > 1 ? `${n ? `¡${g.kite ? 'Lo' : 'La'} atraparon ${times}! ` : ''}Se divirtieron mucho.` : `${n ? `¡${g.who[0].name} ${g.kite ? 'lo' : 'la'} atrapó ${times}! ` : ''}Se divirtió mucho.`;
}
export function updatePlay(s, dt, rng) {
  const g = s.play; if (!g) return; const p = s.player, t = g.toy; g.t += dt;
  g.who = g.who.filter(c => c.act?.kind === 'toy'); if (!g.who.length || p.bed || p.fishing) { s.news.push(stopPlay(s)); return; }
  t.k = Math.min(1, t.k + dt / 0.45); const drag = dist(t.to, p); if (drag > PLAY.line) { const k = PLAY.line / drag; t.to.x = p.x + (t.to.x - p.x) * k; t.to.y = p.y + (t.to.y - p.y) * k; } // si caminas, lo arrastras
  t.x = t.from.x + (t.to.x - t.from.x) * t.k; t.y = t.from.y + (t.to.y - t.from.y) * t.k; if (t.k >= 1) t.rest += dt;
  for (const c of g.who) {
    c.moving = false; c.leap = Math.max(0, (c.leap || 0) - dt); const d = dist(c, t), dx = (t.x - c.x) / (d || 1), dy = (t.y - c.y) / (d || 1); c.act.there = true; c.face = { x: dx, y: dy };
    if ((c.wait -= dt) > 0) continue;
    if (d < 0.62 && t.k >= 1) { // ¡lo atrapó!
      g.caught++; c.leap = 0.45; c.wait = 0.7; delight(s, c, g.caught % 2 === 1, 'got'); add(c, 'fun', -4); if (g.t < PLAY.time) toss(s, rng); break;
    }
    const pace = traits(c).run * (d > 2.2 ? 1 : d > 1.2 ? 0.62 : 0.4) * dt; c.moving = walk(s, c, dx, dy, Math.min(pace, d)) > pace * 0.2;
    if (!c.moving && t.rest > 1.5) { toss(s, rng); break; } // algo le estorba: que caiga en otro lado
  }
  if (t.rest > 2.6) toss(s, rng); if (g.t > PLAY.time) s.news.push(stopPlay(s));
}

// ---------- Mimos en la cama grande: solo entre adultos ----------
export function whyNot(s, c) { // por qué prefiere otro momento, o null si acepta
  const n = c.needs; return !willHelp(c) ? 'Está molesta contigo. Primero cuídala.' : n.thirst > 75 ? 'Tiene sed. Primero dale agua.' : n.hunger > 75 ? 'Tiene hambre. Primero dale de comer.' : n.energy < 15 ? 'Está muy cansada. Déjala dormir.' : c.bond < 50 ? 'Prefiere otro momento. Pasen más tiempo juntos.' : null;
}
export const childWhyNot = (s, c) => (s.children.length >= MAX_CHILDREN ? 'La familia ya está completa.' : c.bond < CHILD_BOND ? `Con ${CHILD_BOND} de cariño (tiene ${Math.round(c.bond)}).` : null);
const inRoom = (c, b, far) => dist(c, b) < far;
export const sleepingKid = (s, b) => s.children.slice(0, s.settings.visibleChildren).find(k => asleepNow(k) && inRoom(k, b, 8) && !walled(s, k, b)) || null; // si una hija duerme en ese cuarto, no es el momento
const others = (s, v) => [...s.twins, ...s.children.slice(0, s.settings.visibleChildren)].filter(c => !v.with.includes(c));
const nosy = (s, v) => others(s, v).filter(c => inRoom(c, v.bed, 7) && !walled(s, c, v.bed));
export function awayFrom(s, c, rng = Math.random) { // un lugar lejos de la cama, para que las demás anden por su lado
  const b = s.scene.bed, turn = Math.atan2(c.y - b.y, c.x - b.x) + (rng() - 0.5) * 1.6; for (let i = 0; i < 10; i++) { const a = turn + i * 0.63, at = freeSpot(s, b.x + Math.cos(a) * 11, b.y + Math.sin(a) * 11); if (at && dist(at, b) > 8) return at; } return { x: c.x, y: c.y };
}
export const goAway = (s, c, rng) => ({ kind: isChild(c) ? 'play' : 'explore', ...awayFrom(s, c, rng), reach: 0.8, time: 14 });
export const names = list => list.map(c => c.name).join(' y ');
export const whyNotBoth = s => { for (const c of s.twins) { const no = whyNot(s, c); if (no) return `${c.name}: ${no}`; } return null; }; // las dos tienen que querer
const lieDown = v => ({ kind: 'cuddle', bed: v.bed, slot: 0, x: v.bed.x, y: v.bed.y, reach: SOLID.bed + 0.95, time: Infinity });
export function invite(s, who, bed, rng = Math.random) { // who: Tsuki, Yami o las dos
  const list = [].concat(who), kind = list.length > 1 ? 'both' : 'cozy', kid = sleepingKid(s, bed), no = tooTired(s, kind) || (list.length > 1 ? whyNotBoth(s) : whyNot(s, who)) || (kid && `${kid.name} está dormida aquí. Esperen a la mañana o pon la cama en otro cuarto.`); if (no) return no;
  if (s.play) stopPlay(s); const p = s.player; putDown(s, p); p.fishing = null; if (p.bed?.b !== bed) { p.bed = { b: bed, time: 0 }; cue(s, 'flop', bed, { wait: 0.45 }); }
  const v = s.scene = { with: list, kind, bed, step: 'come', t: 0, beat: 0, beats: 0, want: null, ask: '', mother: null }; // ask: 'who' o 'sure', mientras se decide si llega una hija
  for (const c of list) { putDown(s, c); c.act = lieDown(v); c.route = null; }
  for (const o of nosy(s, v)) { putDown(s, o); o.act = goAway(s, o, rng); o.route = null; } return `${names(list)} ${list.length > 1 ? 'vienen' : 'viene'} contigo.`;
}
// Una hija tiene una sola mamá: con las dos, primero se elige quién.
// Mientras dura, el cuarto es solo de ustedes: quien iba para allá, aunque fuera a dormir, espera a que terminen.
function keepOut(s, v, rng) {
  for (const o of others(s, v)) {
    if (o.act && inRoom(o.act, v.bed, 7) && !walled(s, o.act, v.bed)) { putDown(s, o); o.act = goAway(s, o, rng); o.route = null; }
    if (v.step !== 'come' && inRoom(o, v.bed, 7) && !walled(s, o, v.bed)) Object.assign(o, awayFrom(s, o, rng), { act: null, route: null });
  }
}
export function decideScene(s, want, mother = s.scene?.with[0]) { const v = s.scene; if (v?.step !== 'cozy' || (want === 'child' && childWhyNot(s, mother))) return; v.want = want; v.mother = want === 'child' ? mother : null; v.step = 'end'; v.t = 0; }
export function endScene(s) { const v = s.scene; s.scene = null; for (const c of v?.with || []) if (c.act?.kind === 'cuddle') { c.act = null; c.route = null; } }
export function finishScene(s) { // da el cariño, cansa y termina. Devuelve cómo fue
  const v = s.scene; s.done.cozy = true; for (const c of v.with) { attend(s, c, 'cozy'); add(c, 'social', -50); add(c, 'fun', -20); add(c, 'energy', -8); remember(c, 'Mimos con Otoosan'); } spend(s, v.kind); endScene(s); s.player.bed.time = 0; return v;
}
export function updateScene(s, dt, rng) {
  const v = s.scene; if (!v) return; const b = v.bed, p = s.player; v.t += dt;
  if (p.bed?.b !== b || !s.structures.includes(b)) { endScene(s); return; } keepOut(s, v, rng);
  for (const c of v.with) if (c.act?.kind !== 'cuddle') { c.act = lieDown(v); c.route = null; v.t = Math.max(v.t, 9); } // algo la distrajo en el camino
  if (v.step === 'come') {
    if (v.t > 10) for (const c of v.with) if (!c.act.there) { // no halló por dónde: ya está junto a la cama
      for (let i = 0; i < 16; i++) { const a = i * 0.39, x = b.x + Math.cos(a) * 1.7, y = b.y + Math.sin(a) * 1.7; if (isFree(s, x, y) && !walled(s, { x, y }, b)) { Object.assign(c, { x, y, route: null }); break; } } c.act.there = true;
    }
    if (v.with.some(c => !c.act.there)) return; const near = nosy(s, v); if (near.length && v.t < 14) return;
    for (const o of near) Object.assign(o, awayFrom(s, o, rng), { act: null, route: null }); v.step = 'cozy'; v.t = 0; v.beat = 0.9; cue(s, 'hearts', b); return; // el primer corazón espera a que caigan en la cama
  }
  for (const c of v.with) c.act.there = true; v.beat -= dt; const end = v.step === 'end';
  if (v.beat <= 0) {
    v.beat = end ? 0.26 : 0.75 / Math.sqrt(v.with.length); const n = v.beats++, all = [...v.with, p]; pop(s, all[n % all.length], 'heart');
    if (n % 3 === 0) speak(s, v.with[(n / 3) % v.with.length], 'cozy');
  }
  if (v.step === 'cozy') { if (v.t > 25 && !v.ask) decideScene(s, 'hug'); return; } // sin elegir nada: solo mimos
  if (v.step === 'end' && v.t > 2.6) { if (v.want === 'child') v.step = 'fade'; else { const w = finishScene(s).with; s.news.push(`${names(w)} ${w.length > 1 ? 'ronronean' : 'ronronea'} a tu lado.`); } } // fade: la pantalla funde a negro y pasa el tiempo
}
