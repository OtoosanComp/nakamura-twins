// Niji, la mercader del río: una vez por semana sube en su balsa hasta el puerto del lago, atiende, sale a estirar las piernas y se va río abajo. No hay dinero. Sin nada de pantalla.
import { STRETCH, TRADER, TRADES, TREASURES, FINDS, DISHES, ITEM_NAMES, ONE } from './config.js';
import { DOCK, RAFT, raftRoute, onRoute, dist, waterAt, isFree, findRoute, follow } from './world.js';
import { cue } from './camp.js';
import { yearOf, seasonOf, dateText } from './calendar.js';

export const some = (n, k) => `${n} ${(n === 1 && ONE[k]) || ITEM_NAMES[k]}`;
const listOf = o => Object.entries(o).map(([k, n]) => some(n, k)).join(' + ');
export const canTrade = (s, o) => o.left > 0 && Object.entries(TRADES[o.id].give).every(([k, n]) => s.inventory[k] >= n) && !s.known.includes(TRADES[o.id].learn) && (TRADES[o.id].kind !== 'treasure' || s.trader.met);
export const tradeText = id => { const { give, get, learn } = TRADES[id]; return { give: listOf(give), get: learn ? `Receta: ${DISHES[learn].name}` : listOf(get) }; };

// Qué trae esta semana: su tesoro (solo uno por año), paquetes de sus viajes que no hayas abierto, dos recetas que no sepas, regalos y varios trueques. Al menos tres, de cosas que ya tengas.
export function stockTrader(s, rng = Math.random) {
  const mix = Object.keys(TRADES).map(id => [rng(), id]).sort((a, b) => a[0] - b[0]).map(v => v[1]), of = kind => mix.filter(id => TRADES[id].kind === kind), ready = id => canTrade(s, { id, left: 1 });
  const kinds = new Set(), swaps = of(undefined).sort((a, b) => ready(b) - ready(a)).filter(id => { const k = Object.keys(TRADES[id].get)[0]; return !kinds.has(k) && kinds.add(k); }), own = swaps.filter(ready).slice(0, 3), rest = swaps.filter(id => !own.includes(id)), prize = s.trader.prized === yearOf(s.day) ? [] : [Object.keys(TREASURES).find(k => !s.done[k]) || 'starseed'];
  const all = of('find'), shut = all.filter(id => !s.finds.includes(id)), here = shut.filter(id => FINDS[id].season === seasonOf(s.day).id).slice(0, TRADER.parcels - 1), parcels = [...here, ...shut.filter(id => !here.includes(id))].slice(0, TRADER.parcels); // casi todos, de la estación en que estamos
  return [...prize, ...parcels, ...all.filter(id => FINDS[id].again && s.finds.includes(id)).slice(0, TRADER.again), ...of('recipe').filter(id => !s.known.includes(TRADES[id].learn)).slice(0, TRADER.recipes), ...of('gift').slice(0, TRADER.gifts), ...own, ...rest.slice(0, TRADER.swaps - own.length)].map(id => ({ id, left: TRADES[id].times }));
}

// ---------- La visita: todo sale del día y la hora, así dormir o cerrar el juego no la descompone ----------
const LAST = TRADER.days - 1, sailing = () => Math.max(45, Math.min(150, raftRoute().long / TRADER.sail)); // minutos del juego que tarda en el río
export function visitOf(s) { // null: no está. step: 'coming', 'docked' o 'going'. k: cuánto lleva del viaje, de 0 a 1
  if (!DOCK || s.day < s.trader.next || s.day > s.trader.next + LAST) return null; const n = s.day - s.trader.next, t = n * 1440 + s.minute, sail = sailing(), start = TRADER.comes, end = LAST * 1440 + TRADER.leaves;
  if (t < start || t >= end + sail) return null; return t < start + sail ? { step: 'coming', k: (t - start) / sail, n } : t < end ? { step: 'docked', k: 1, n } : { step: 'going', k: (t - end) / sail, n };
}
const EASE = 0.86, glide = k => { const v = 1 / (EASE + (1 - EASE) / 2); return k <= EASE ? v * k : v * EASE + v * (k - EASE - (k - EASE) ** 2 / (2 * (1 - EASE))); }; // parejo por el río y despacio junto al muelle
export function raftAt(s) { // dónde está la balsa y hacia dónde apunta
  const v = visitOf(s); if (!v) return null; const home = { x: -DOCK.dx, y: -DOCK.dy }; if (v.step === 'docked') return { ...DOCK.berth, face: home, step: v.step };
  const { long } = raftRoute(), d = long * glide(v.step === 'coming' ? v.k : 1 - v.k), a = onRoute(d - 1.4), b = onRoute(d + 1.4), way = v.step === 'coming' ? 1 : -1, near = d > long - 2.6; // se acerca al muelle de frente y se va de reversa
  return { ...onRoute(d), face: near ? home : { x: (b.x - a.x) * way, y: (b.y - a.y) * way }, step: v.step };
}
const during = (list, m) => list.some(([a, b]) => m >= a && m < b);
export function wantOf(s) { // qué le toca ahora: atender la tienda, pasear o dormir
  const v = visitOf(s); if (v?.step !== 'docked') return null; const m = s.minute; if (during(TRADER.shop, m) || (v.n === 0 && m < TRADER.shop[0][1]) || (v.n === LAST && m >= TRADER.shop[1][0])) return 'shop'; return during(TRADER.out, m) ? 'out' : 'sleep';
}
export const shopOpen = s => s.niji?.where === 'in' && wantOf(s) === 'shop';
export const outside = s => s.niji?.where === 'out'; // paseando: se puede platicar con ella
const hhmm = m => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
export function portNote(s) { // lo que dice el letrero del muelle
  const v = visitOf(s), w = wantOf(s); if (!v) return s.day > s.trader.next ? '' : `Puerto del lago. Niji, la mercader, llega ${s.trader.next === s.day ? 'hoy' : s.trader.next === s.day + 1 ? 'mañana' : `en ${s.trader.next - s.day} días: ${dateText(s.trader.next)}`}.`;
  if (v.step === 'coming') return 'Niji viene por el río. ¡Ya casi llega!'; if (v.step === 'going') return 'Niji ya se va. Hasta la próxima semana.';
  if (w === 'shop') return 'Niji ya va a entrar a su tienda. Espérala un momento.'; const next = TRADER.shop.find(([a]) => a > s.minute); return w === 'out' ? `Niji anda paseando por el lago. Atiende otra vez ${next ? `a las ${hhmm(next[0])}` : `mañana a las ${hhmm(TRADER.shop[0][0])}`}.` : `Niji está dormida. Abre a las ${hhmm(TRADER.shop[0][0])}.`;
}

// ---------- Ella ----------
// where: 'deck' navegando, 'in' en la tienda, 'hop' subiendo o bajando de la balsa, 'out' en tierra.
export const bowOf = r => (Math.abs(r.face.x) > Math.abs(r.face.y) ? { x: r.x + RAFT.long / 2 - 0.55, y: r.y } : { x: r.x, y: r.y + RAFT.long / 2 - 0.55 }); // en cubierta, del lado que se ve
function ashore(s, n, rng) { // busca un rincón de la orilla a donde caminar
  for (let i = 0; i < 24; i++) {
    const a = rng() * 6.283, far = 2 + rng() * 9, at = { x: DOCK.shore.x + Math.cos(a) * far, y: DOCK.shore.y + Math.sin(a) * far }, w = waterAt(at.x, at.y).edge; if (w < 0.5 || w > 3 || !isFree(s, at.x, at.y, 0.4)) continue;
    const points = findRoute(s, n, at, 0.4); if (points && points.length < 9 && points.every(q => dist(q, DOCK.shore) < 13)) { n.act = { kind: 'stroll', x: at.x, y: at.y }; n.route = points; n.trip = 0; return; }
  }
  n.act = { kind: 'sit', there: true, time: 6 };
}
const boarding = (n, from, to, then) => Object.assign(n, { where: 'hop', t: 0, from, to, then, moving: false, act: null, face: { x: to.x - from.x, y: to.y - from.y }, x: from.x, y: from.y });
export function updateNiji(s, dt, rng = Math.random) {
  const v = visitOf(s); if (!v) { s.niji = null; return; } if (!s.trader.offers) updateTrader(s, rng); const r = raftAt(s), deck = bowOf(r), want = wantOf(s), p = s.player;
  const n = s.niji ||= { id: 'niji', name: TRADER.name, x: deck.x, y: deck.y, face: { x: 1, y: 1 }, moving: false, needs: {}, act: null, route: null, where: v.step === 'docked' ? (want === 'out' ? 'out' : 'in') : 'deck', ...(want === 'out' ? DOCK.shore : {}) };
  if (v.step !== 'docked') { Object.assign(n, { where: 'deck', x: deck.x, y: deck.y, face: r.face, moving: false, route: null, act: { kind: 'aboard', there: true } }); if (dist(n, p) < 7) n.act.kind = 'wave'; return; }
  if (n.where === 'hop') { n.t = Math.min(1, n.t + dt / 0.55); n.x = n.from.x + (n.to.x - n.from.x) * n.t; n.y = n.from.y + (n.to.y - n.from.y) * n.t; if (n.t >= 1) { n.where = n.then; n.act = n.route = null; } return; }
  if (n.where === 'deck') { n.where = 'in'; n.act = null; return; } // acaba de atracar: entra a la tienda
  if (n.where === 'in') { n.x = deck.x; n.y = deck.y; if (want === 'out') { boarding(n, deck, DOCK.head, 'out'); cue(s, 'place', n); } return; }
  // En tierra: camina por la orilla, se sienta, saluda a quien se acerca y vuelve a tiempo.
  n.moving = false; const close = dist(n, p) < 3 && !p.swim;
  if (want !== 'out') { // de vuelta a la balsa, sin entretenerse
    if (n.act?.kind !== 'home') { n.act = { kind: 'home', ...DOCK.head }; n.route = findRoute(s, n, DOCK.head, 0.3); n.trip = 0; } n.trip += dt;
    if (dist(n, DOCK.head) < 0.45 || !n.route || n.trip > 25) { boarding(n, { x: n.x, y: n.y }, deck, 'in'); if (dist(n.from, deck) > 4) n.t = 1; cue(s, 'place', DOCK.head); return; }
    follow(s, n, n.route, 3.6 * dt); return;
  }
  const a = n.act; if (n.talk > 0) { n.talk -= dt; n.face = { x: p.x - n.x, y: p.y - n.y }; return; }
  if (!a) return ashore(s, n, rng);
  if (a.kind === 'stroll') { n.trip += dt; follow(s, n, n.route, 1.7 * dt); if (dist(n, a) < 0.5 || n.trip > 14) { n.moving = false; n.act = rng() < 0.6 ? { kind: 'sit', there: true, time: 9 + rng() * 9 } : { kind: 'look', there: true, time: 4 + rng() * 4 }; } return; }
  if (a.kind === 'look' && close) { n.act = { kind: 'wave', there: true, time: 2.4 }; return; } if ((a.time -= dt) <= 0) n.act = a.kind === 'sit' ? { kind: 'stretch', there: true, time: STRETCH } : null; // después de sentarse un rato, bosteza y se estira
}
export function updateTrader(s, rng = Math.random) { // se revisa cada segundo y medio
  const t = s.trader, v = visitOf(s); while (s.day > t.next + LAST || (s.day === t.next + LAST && !v && s.minute >= TRADER.leaves)) { const seen = !!t.offers; t.next += TRADER.every; t.offers = null; t.step = ''; if (seen) s.news.push(`⛵ Niji se fue de viaje, río abajo. Vuelve en ${dateText(t.next)}.`); }
  if (!v) return; if (!t.offers) { t.offers = stockTrader(s, rng); t.visits++; }
  if (t.step !== v.step) { const was = t.step; t.step = v.step; if (v.step === 'coming') { cue(s, 'open'); s.news.push('⛵ ¡Niji, la mercader, viene por el río! Trae paquetes de sus viajes y se queda tres días en el puerto del lago.'); } if (v.step === 'docked' && was !== undefined) { cue(s, 'arrive'); s.news.push('⚓ Niji ya está en el puerto. Atiende en la mañana y en la tarde; a mediodía pasea por el lago.'); } if (v.step === 'going') s.news.push('⛵ Niji suelta las amarras. ¡Hasta la próxima semana!'); }
}

// ---------- Platicar y cambiar ----------
const CHAT = ['«Este lago huele a pasto y a pescado. Mis dos cosas favoritas.»', '«Mi balsa conoce todos los ríos, pero solo aquí me dan ganas de quedarme.»', '«¿Ya viste la luna llena desde el agua? Sale el último día de cada estación.»', '«Dicen que en verano, en la Noche de luciérnagas, los peces casi saltan solos a la caña.»', '«Guarda miel: hace falta para lo más rico y para lo más valioso.»', '«Tus gatas te cuidan mucho. Se les nota en la cola.»',
  '«Envuelvo todo igual para que sea sorpresa. A veces hasta a mí se me olvida qué hay adentro.»', '«En cada estación viajo a otro lado. Por eso nunca traigo lo mismo.»', '«Río arriba, entre las piedras, vi una puerta con runas azules. Del otro lado olía a otro mundo… No entré sola, claro.»', '«Hay cosas que traigo que aquí parecen adorno. Guárdalas: allá abajo te van a servir.»'];
export function chat(s, rng = Math.random) {
  const n = s.niji, t = s.trader, prize = t.offers?.find(o => TRADES[o.id].kind === 'treasure' && o.left > 0); if (!outside(s)) return ''; n.talk = 4.5; n.route = null; n.act = { kind: 'look', there: true, time: 5 }; const p = s.player; p.face = { x: n.x - p.x, y: n.y - p.y }; s.done.niji = true;
  const text = !t.met && prize ? TREASURES[prize.id].tale : CHAT[Math.floor(rng() * CHAT.length)], first = !t.met && !!prize; if (first) { t.met = true; cue(s, 'goal'); } else cue(s, 'open');
  return first ? `${text}\nNiji te contó su secreto: ${TREASURES[prize.id].name}. Ya te la puede cambiar en su tienda.` : text;
}
export function trade(s, o) {
  const { give, get, learn, kind } = TRADES[o.id]; if (o.left < 1) return 'De eso ya no le queda.'; if (learn && s.known.includes(learn)) return 'Esa receta ya la sabes.'; if (!shopOpen(s)) return portNote(s); if (kind === 'treasure' && !s.trader.met) return 'Eso solo se lo cambia a quien platica con ella.';
  if (!canTrade(s, o)) { cue(s, 'no'); return `Te falta: ${Object.entries(give).filter(([k, n]) => s.inventory[k] < n).map(([k, n]) => some(n - s.inventory[k], k)).join(' + ')}.`; }
  for (const k in give) s.inventory[k] -= give[k]; for (const k in get || {}) s.inventory[k] += get[k]; if (learn) s.known.push(learn); if (kind === 'treasure') { s.done[o.id] = s.done.treasure = true; s.trader.prized = yearOf(s.day); s.trader.met = false; cue(s, 'arrive'); } if (kind === 'find' && !s.finds.includes(o.id)) { s.finds.push(o.id); cue(s, 'arrive'); }
  o.left--; s.done.trade = true; cue(s, learn ? 'goal' : 'place'); return learn ? `¡Aprendiste a hacer ${DISHES[learn].name.toLowerCase()}! Cocínalo en la fogata.` : o.id === 'starseed' ? '¡Es tuya! Siémbrala con Construir → Patio.' : o.id === 'necklace' ? '¡Son tuyas! Toca a Tsuki y a Yami para dárselas.' : `Trato hecho: ${listOf(get)}.`;
}
