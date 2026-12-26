// Qué dicen Tsuki, Yami y las hijas, y cuándo. Casi siempre es una onomatopeya con su propia voz; de vez en cuando, una frase completa.
import { dist } from './world.js';
import { isChild, shownFamily, phaseOf, willHelp, cue, pop } from './camp.js';

// Frases completas, tal como se grabaron.
export const PHRASES = {
  tsuki: { hi: 'Buenos días. ¿Dormiste bien?', thirst: 'Tengo sed. ¿Traemos agua?', hunger: 'Ya hace hambre, ¿no crees?', sleepy: 'Tengo sueño. ¿Dónde duermo hoy?', thanks: 'Gracias. Qué detalle.', fish: '¿Pescado fresco? Me conoces bien.', hug: 'Un abrazo. Bueno, uno más.', play: 'Esa pluma no se me escapa.', got: '¡La tengo!', built: 'Listo. Quedó derecho, creo.', angry: 'Ahorita no. Sigo molesta.', night: 'Buenas noches. Descansa.', alone: '¿Me acompañas un rato?', born: 'Bienvenida a casa, pequeña.', smell: 'Huele bien. ¿Comemos?', dance: '¿Bailamos? Nadie está viendo.', love: 'Te quiero. No lo repito, ¿eh?', brush: 'Qué suave. Peinas bien.', ok: 'Está bien. Yo me encargo.' },
  yami: { hi: '¡Buenos días! ¿Qué hacemos hoy?', thirst: '¡Me muero de sed! ¿Vamos al río?', hunger: '¿Ya comemos? ¡Me ruge la panza!', sleepy: 'Ya me dio sueño…', thanks: '¡Ay, gracias! ¡Me encanta!', fish: '¡Pescado! ¡Eres lo máximo!', hug: '¡Abrazo! No te suelto, ¿eh?', play: '¡Dame esa pluma!', got: '¡La atrapé!', built: '¡Listo! ¡Mira qué bonito quedó!', angry: 'Mmm. Sigo enojada contigo.', night: 'Buenas noches. Que descanses.', alone: '¿Exploramos juntos?', born: '¡Bienvenida! ¡Ay, qué chiquita!', smell: '¡Huele riquísimo!', dance: '¡Ven, vamos a bailar!', love: 'Te quiero mucho, ¿sabías?', brush: '¡Me encanta que me peines!', ok: '¡Voy, voy! ¡Yo lo hago!' },
  kid: { hi: '¡Buenos días, papá!', thirst: 'Tengo sed. ¿Me das agua, por favor?', hunger: '¡Tengo hambre! ¿Ya mero comemos?', sleepy: 'Ya me dio sueño…', thanks: '¡Gracias!', fish: '¡Qué rico pescado!', hug: '¡Abrazo de familia!', play: '¡Yo también juego!', got: '¡La atrapé!', built: '¡Yo ayudé! ¡Mira, mira!', angry: 'No me hiciste caso.', night: 'Buenas noches. Hasta mañana.', alone: '¿Jugamos un ratito?', born: '¡Tengo una hermanita!', smell: '¡Mmm, qué rico huele!', again: '¡Otra vez, otra vez!', hen: '¿Y ese ruido? Ah, es una gallina.', ok: '¡Sí, papá! ¡Yo puedo!' },
};
// Onomatopeyas: cómo se escribe cada una.
export const SOUNDS_LIKE = { nya: 'nya~', nyaa: 'nyaaa~', nyaAsk: '¿nya?', purr: 'prrr… prrr…', giggle: 'jeje', hmpf: '¡hmpf!', yawn: 'aaah… sueño', water: 'agua…', food: '¡comida!', loveNya: 'te quiero, nya~', papa: '¡papá!', mama: '¡mamá!', yay: '¡yupi!', hungry: 'hambre…' };
// Momento: [onomatopeyas de las gemelas, onomatopeyas de las hijas, frase de las gemelas, frase de las hijas].
export const SAY = {
  hi: [['nya', 'nyaa'], ['papa', 'nya'], 'hi', 'hi'], thirst: [['water'], ['water'], 'thirst', 'thirst'], hunger: [['food'], ['hungry', 'food'], 'hunger', 'hunger'], sleepy: [['yawn'], ['yawn'], 'sleepy', 'sleepy'],
  thanks: [['nyaa', 'giggle'], ['yay', 'giggle'], 'thanks', 'thanks'], fish: [['nya', 'food'], ['yay', 'food'], 'fish', 'fish'], hug: [['purr', 'nyaa', 'loveNya'], ['papa', 'giggle', 'nya'], 'hug', 'hug'], kiss: [['loveNya', 'nyaa', 'purr'], null, 'love'],
  pat: [['purr', 'nyaa'], ['giggle', 'nya', 'papa']], dance: [['giggle', 'nya'], ['yay', 'giggle'], 'dance', 'again'], play: [['nyaAsk', 'nya'], ['yay', 'nya'], 'play', 'play'], got: [['nya', 'giggle'], ['yay', 'giggle'], 'got', 'got'], built: [['nya'], ['yay'], 'built', 'built'], brush: [['purr', 'nyaa'], null, 'brush'], ok: [['nya', 'giggle'], ['yay', 'papa'], 'ok', 'ok'],
  stretch: [['nyaa', 'yawn', 'purr'], null],
  angry: [['hmpf'], ['hmpf'], 'angry', 'angry'], night: [['yawn', 'nyaa'], ['yawn'], 'night', 'night'], alone: [['nyaAsk', 'nya'], ['papa', 'nyaAsk'], 'alone', 'alone'], born: [['nyaa'], ['yay'], 'born', 'born'], smell: [['food'], ['food'], 'smell', 'smell'],
  nya: [['nya', 'nyaa', 'giggle'], ['giggle', 'nya', 'yay']], cozy: [['purr', 'nyaa', 'giggle', 'loveNya'], null], mama: [null, ['mama']], hen: [null, ['nyaAsk'], null, 'hen'],
};
const PHRASE = 0.35, AGAIN = 70; // qué tan seguido es una frase, y segundos antes de repetir la misma
const voiceOf = c => (isChild(c) ? 'kid' : c.id), LENGTH = { purr: 2.6, yawn: 2.8, giggle: 1.1, loveNya: 1.1 };
export const wordsOf = (who, line) => PHRASES[who][line] || (who === 'kid' && line === 'giggle' ? '¡jiji!' : who === 'tsuki' && line === 'food' ? 'comida…' : SOUNDS_LIKE[line]);

// Una sola habla a la vez: si alguien ya está hablando, esta vez se calla. Devuelve lo que dijo, o null.
export function speak(s, c, moment, { rng = Math.random, phrase = PHRASE } = {}) {
  const kid = isChild(c), who = voiceOf(c), row = SAY[moment], short = row[kid ? 1 : 0], long = row[kid ? 3 : 2], v = s.voice; if (v.busy > 0 || !(short || long)) return null;
  const full = long && s.settings.talk && !(v.said[who + long] > v.t - AGAIN) && (!short || rng() < phrase), line = full ? long : short && (short[Math.floor(rng() * short.length)]); if (!line) return null;
  const text = wordsOf(who, line), life = full ? 1.4 + text.length * 0.05 : 0; if (full) v.said[who + long] = v.t;
  v.busy = full ? 1 + text.length * 0.055 : LENGTH[line] || 0.8; v.quiet = 0; pop(s, c, full ? 'say' : 'word', text, life); cue(s, 'voice', c, { who, line, full: !!full, tone: kid ? s.children.indexOf(c) : 0, grown: !!c.grown });
  return line;
}

const awake = c => c.act?.kind !== 'sleep' && !c.bed, HEAR = 7;
export function updateTalk(s, dt, rng = Math.random) {
  const v = s.voice; v.t += dt; v.busy = Math.max(0, v.busy - dt); v.quiet += dt; if (s.scene || s.duo || s.play) return;
  if (s.order && v.order !== s.order.phase) { // al empezar cada momento del día, una de ellas pide lo que toca
    const first = v.order === undefined; v.order = s.order.phase; const ask = company(s).filter(c => s.order.left.includes(c.id)); if (!first && ask.length) v.wish = { c: ask[Math.floor(rng() * ask.length)], line: { water: 'thirst', food: 'hunger', bed: 'sleepy' }[s.order.kind] };
  }
  if (v.wish && v.busy <= 0) { const w = v.wish; v.wish = null; if (awake(w.c) && dist(w.c, s.player) < HEAR) speak(s, w.c, w.line, { rng, phrase: 0.6 }); return; }
  if (v.quiet < v.wait) return; v.quiet = 0; v.wait = 9 + rng() * 11; // de vez en cuando, la que esté cerca dice algo
  const some = company(s); if (!some.length) return; const c = some[Math.floor(rng() * some.length)]; speak(s, c, idleLine(s, c, rng), { rng });
}
const company = s => shownFamily(s).filter(c => awake(c) && dist(c, s.player) < HEAR);
export function idleLine(s, c, rng = Math.random) {
  const n = c.needs, kid = isChild(c), by = (list, far) => list.some(o => dist(o, c) < far);
  if (!willHelp(c)) return 'angry'; if (n.thirst > 65) return 'thirst'; if (n.hunger > 65) return 'hunger'; if (n.energy < 22) return 'sleepy';
  if (s.structures.some(b => b.type === 'fire' && !b.plan && dist(b, c) < 3) && phaseOf(s.minute).wants === 'food') return 'smell';
  if (kid && by(s.twins, 2) && rng() < 0.6) return 'mama'; if (kid && by(s.animals.filter(a => a.kind === 'chicken'), 2.5) && rng() < 0.5) return 'hen';
  return n.social > 60 || rng() < 0.3 ? 'alone' : 'nya';
}
