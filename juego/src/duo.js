// Cariño de dos, como en los Sims: abrazo, caricia en la cabeza, beso, baile y cepillado. Aquí van las reglas; la pose de cada quien se decide en render.js.
import { BODY, KISS_BOND, PAT_ODDS } from './config.js';
import { dist, isFree, walk, walled } from './world.js';
import { isChild, traits, add, willHelp, putDown, cue, pop } from './camp.js';
import { attend, care, remember, whyNot, spend, tooTired } from './bond.js';
import { speak } from './talk.js';

export const DUO = { hug: { time: 3.2, gap: 0.5 }, kiss: { time: 4.8, gap: 0.8 }, dance: { time: 10, gap: 0.8 }, pat: { time: 3.6, gap: 0.5 }, brush: { time: 8, gap: 0.55 } }; // segundos y separación, en cuadros
export const KISS = { near: 1, meet: 1.8, part: 3.6 }; // el beso: una mano en la mejilla, se acercan, se besan y se separan
const refuse = (s, text) => { cue(s, 'no'); return text; };
// El beso es solo entre adultos; el abrazo y el baile, con toda la familia.
export const duoWhyNot = (s, c, kind) => (kind === 'brush' ? (isChild(c) ? 'Ella se peina sola.' : willHelp(c) ? null : 'Sigue molesta. Primero, un abrazo.') : kind !== 'kiss' ? null : isChild(c) ? 'Un abrazo es mejor.' : whyNot(s, c) || (c.bond < KISS_BOND ? `Todavía no. Con ${KISS_BOND} de cariño (tiene ${Math.round(c.bond)}).` : null));
export function startDuo(s, c, kind) {
  const p = s.player; if (s.duo || s.scene) return ''; if (s.play) return refuse(s, 'Primero terminen de jugar.'); if (p.swim || c.swim) return refuse(s, 'Primero salgan del agua.'); if (dist(c, p) > 3 || walled(s, c, p)) return refuse(s, `Acércate a ${c.name}.`);
  if (c.act?.kind === 'sleep' && c.act.there) return refuse(s, `${c.name} está dormida.`); if (p.carry) return refuse(s, 'Primero deja los troncos.');
  const no = duoWhyNot(s, c, kind); if (no) return refuse(s, `${c.name}: ${no}`); if (kind === 'dance' && tooTired(s, kind)) return refuse(s, tooTired(s, kind));
  putDown(s, c); p.bed = p.fishing = p.swing = null; c.route = null; c.act = { kind: 'duo', x: c.x, y: c.y, reach: 9, time: Infinity, there: true };
  s.duo = { who: c, kind, t: 0, step: 'come', beat: 0, side: c.x - p.x - (c.y - p.y) < 0 ? -1 : 1 }; return '';
}
export function endDuo(s) { const d = s.duo; if (!d) return; s.duo = null; if (d.who.act?.kind === 'duo') { d.who.act = null; d.who.route = null; } d.who.moving = false; }
const TELL = {
  kiss: { tsuki: 'Tsuki mira a otro lado, pero mueve la cola.', yami: '¡Yami se puso roja y no deja de sonreír!' }, dance: { tsuki: 'Tsuki dice que no sabe bailar. Sí sabe.', yami: 'Yami quiere otra canción.' },
  brush: { tsuki: 'Tsuki cierra los ojos. Su cabello quedó muy suave.', yami: 'Yami ronronea y no quiere que termines.' },
};
export function updateDuo(s, dt, moving, rng = Math.random) {
  const d = s.duo; if (!d) return; const p = s.player, c = d.who, o = DUO[d.kind]; d.t += dt;
  if (c.act?.kind !== 'duo' || p.bed || (moving && d.t > 0.35)) return endDuo(s); // si caminas, se sueltan
  const to = { x: p.x + d.side * o.gap / Math.SQRT2, y: p.y - d.side * o.gap / Math.SQRT2 }, l = dist(c, to), face = { x: p.x - c.x, y: p.y - c.y }; c.moving = false; c.face = face; p.face = { x: -face.x, y: -face.y }; p.idle = 0;
  if (d.step === 'come') { // se acerca a tu lado; si algo estorba, basta con que esté cerca
    if (l > 0.08 && d.t < 1.6) { const step = Math.min(l, traits(c).run * 0.8 * dt); c.moving = walk(s, c, (to.x - c.x) / l, (to.y - c.y) / l, step) > step * 0.2; if (c.moving) c.face = { x: to.x - c.x, y: to.y - c.y }; if (c.moving || l > 1.2) return; }
    if (l > 1.2) return endDuo(s); if (isFree(s, to.x, to.y, BODY * 0.6)) { c.x = to.x; c.y = to.y; } d.step = 'on'; d.t = 0; if (d.kind !== 'kiss') speak(s, c, !willHelp(c) ? 'angry' : d.kind, { phrase: d.kind === 'hug' ? 0.35 : 0.5 }); return;
  }
  if (d.kind === 'kiss') { if (!d.told && d.t >= KISS.part) { d.told = true; speak(s, c, 'kiss', { phrase: 0.5 }); } if (d.t < KISS.meet) return; } // primero el beso y luego lo que dice
  const n = Math.floor(d.t / (d.kind === 'dance' ? 0.7 : d.kind === 'brush' ? 1.7 : 0.8)); if (n > d.beat) { d.beat = n; pop(s, n % 2 && d.kind !== 'brush' ? p : c, d.kind === 'dance' ? 'note' : 'heart'); if (d.kind === 'dance' && n === 7) speak(s, c, 'nya'); }
  if (d.t < o.time) return;
  if (d.kind === 'hug' && rng() < PAT_ODDS) { Object.assign(d, { kind: 'pat', t: 0, beat: 0 }); speak(s, c, 'pat', { phrase: 0 }); return; } // a veces, después del abrazo, una caricia en la cabeza
  const pat = d.kind === 'pat'; spend(s, pat ? 'hug' : d.kind); endDuo(s); c.act = { kind: 'observe', x: c.x, y: c.y, reach: 9, time: 3, there: true }; // se queda un momento contigo
  if (d.kind === 'hug' || pat) { const text = care(s, c); if (pat) { s.done.pat = true; add(c, 'social', -10); } s.news.push(pat ? { tsuki: 'Le acaricias la cabeza a Tsuki. Cierra los ojos y ronronea.', yami: '¡Yami pide más caricias en la cabeza!' }[c.id] || `${c.name} sonríe con tus caricias en la cabeza.` : text); return; }
  const gain = attend(s, c, d.kind), dance = d.kind === 'dance', brush = d.kind === 'brush'; if (brush) { s.done.brush = true; add(c, 'energy', 8); } add(c, 'social', dance ? -30 : -22); add(c, 'fun', dance ? -35 : -8); remember(c, dance ? 'Bailó con Otoosan' : brush ? 'Otoosan le cepilló el cabello' : 'Un beso de Otoosan');
  s.news.push(gain ? TELL[d.kind][c.id] || `¡${c.name} quiere bailar otra vez!` : `${c.name} ${brush ? 'ya está bien peinada' : `ya tuvo ${dance ? 'muchos bailes' : 'muchos besos'}`} hoy, pero no se queja.`);
}
