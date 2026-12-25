// Cariño de dos, como en los Sims: abrazo, beso y baile. Aquí van las reglas; la pose de cada quien se decide en render.js.
import { BODY, NEKO, KISS_BOND } from './config.js';
import { dist, isFree, walk, walled } from './world.js';
import { isChild, add, willHelp, putDown, cue, pop } from './camp.js';
import { attend, care, remember, whyNot } from './bond.js';
import { speak } from './talk.js';

export const DUO = { hug: { time: 3.2, gap: 0.5 }, kiss: { time: 3.4, gap: 0.62 }, dance: { time: 10, gap: 0.8 } }; // segundos y separación, en cuadros
const refuse = (s, text) => { cue(s, 'no'); return text; };
// El beso es solo entre adultos; el abrazo y el baile, con toda la familia.
export const duoWhyNot = (s, c, kind) => (kind !== 'kiss' ? null : isChild(c) ? 'Un abrazo es mejor.' : whyNot(s, c) || (c.bond < KISS_BOND ? `Todavía no. Con ${KISS_BOND} de cariño (tiene ${Math.round(c.bond)}).` : null));
export function startDuo(s, c, kind) {
  const p = s.player; if (s.duo || s.scene) return ''; if (s.play) return refuse(s, 'Primero terminen de jugar.'); if (dist(c, p) > 3 || walled(s, c, p)) return refuse(s, `Acércate a ${c.name}.`);
  if (c.act?.kind === 'sleep' && c.act.there) return refuse(s, `${c.name} está dormida.`); if (p.carry) return refuse(s, 'Primero deja los troncos.');
  const no = duoWhyNot(s, c, kind); if (no) return refuse(s, `${c.name}: ${no}`);
  putDown(s, c); p.bed = p.fishing = p.swing = null; c.route = null; c.act = { kind: 'duo', x: c.x, y: c.y, reach: 9, time: Infinity, there: true };
  s.duo = { who: c, kind, t: 0, step: 'come', beat: 0, side: c.x - p.x - (c.y - p.y) < 0 ? -1 : 1 }; return '';
}
export function endDuo(s) { const d = s.duo; if (!d) return; s.duo = null; if (d.who.act?.kind === 'duo') { d.who.act = null; d.who.route = null; } d.who.moving = false; }
const TELL = {
  kiss: { tsuki: 'Tsuki mira a otro lado, pero mueve la cola.', yami: '¡Yami se puso roja y no deja de sonreír!' }, dance: { tsuki: 'Tsuki dice que no sabe bailar. Sí sabe.', yami: 'Yami quiere otra canción.' },
};
export function updateDuo(s, dt, moving) {
  const d = s.duo; if (!d) return; const p = s.player, c = d.who, o = DUO[d.kind]; d.t += dt;
  if (c.act?.kind !== 'duo' || p.bed || (moving && d.t > 0.35)) return endDuo(s); // si caminas, se sueltan
  const to = { x: p.x + d.side * o.gap / Math.SQRT2, y: p.y - d.side * o.gap / Math.SQRT2 }, l = dist(c, to), face = { x: p.x - c.x, y: p.y - c.y }; c.moving = false; c.face = face; p.face = { x: -face.x, y: -face.y }; p.idle = 0;
  if (d.step === 'come') { // se acerca a tu lado; si algo estorba, basta con que esté cerca
    if (l > 0.08 && d.t < 1.6) { const step = Math.min(l, (NEKO[c.id] || NEKO.child).run * 0.8 * dt); c.moving = walk(s, c, (to.x - c.x) / l, (to.y - c.y) / l, step) > step * 0.2; if (c.moving) c.face = { x: to.x - c.x, y: to.y - c.y }; if (c.moving || l > 1.2) return; }
    if (l > 1.2) return endDuo(s); if (isFree(s, to.x, to.y, BODY * 0.6)) { c.x = to.x; c.y = to.y; } d.step = 'on'; d.t = 0; speak(s, c, !willHelp(c) ? 'angry' : d.kind, { phrase: d.kind === 'hug' ? 0.35 : 0.5 }); return;
  }
  const n = Math.floor(d.t / (d.kind === 'dance' ? 0.7 : 0.8)); if (n > d.beat) { d.beat = n; pop(s, n % 2 ? p : c, d.kind === 'dance' ? 'note' : 'heart'); if (d.kind === 'dance' && n === 7) speak(s, c, 'nya'); }
  if (d.t < o.time) return;
  endDuo(s); c.act = { kind: 'observe', x: c.x, y: c.y, reach: 9, time: 3, there: true }; // se queda un momento contigo
  if (d.kind === 'hug') { s.news.push(care(s, c)); return; }
  const gain = attend(s, c, d.kind), dance = d.kind === 'dance'; add(c, 'social', dance ? -30 : -22); add(c, 'fun', dance ? -35 : -8); remember(c, dance ? 'Bailó con Otoosan' : 'Un beso de Otoosan');
  s.news.push(gain ? TELL[d.kind][c.id] || `¡${c.name} quiere bailar otra vez!` : `${c.name} ya tuvo ${dance ? 'muchos bailes' : 'muchos besos'} hoy, pero no se queja.`);
}
