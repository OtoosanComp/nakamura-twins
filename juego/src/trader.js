// El mercader: llega cada tantos días, pone su puesto cerca del campamento y cambia unas cosas por otras. No hay dinero. Sin nada de pantalla.
import { TRADER, TRADES, DISHES, ITEM_NAMES, ONE } from './config.js';
import { dist, waterAt, isFree, findRoute, resourcesNear, unstamp } from './world.js';
import { campOf, builtNear, cue } from './camp.js';

export const some = (n, k) => `${n} ${(n === 1 && ONE[k]) || ITEM_NAMES[k]}`;
const listOf = o => Object.entries(o).map(([k, n]) => some(n, k)).join(' + ');
export const canTrade = (s, o) => o.left > 0 && Object.entries(TRADES[o.id].give).every(([k, n]) => s.inventory[k] >= n) && !s.known.includes(TRADES[o.id].learn);
export const tradeText = id => { const { give, get, learn } = TRADES[id]; return { give: listOf(give), get: learn ? `Receta: ${DISHES[learn].name}` : listOf(get) }; };

// Qué trae esta vez: una receta que no sepas, un regalo y varios trueques. Al menos dos, de cosas que ya tengas.
export function stockTrader(s, rng = Math.random) {
  const mix = Object.keys(TRADES).map(id => [rng(), id]).sort((a, b) => a[0] - b[0]).map(v => v[1]), of = kind => mix.filter(id => TRADES[id].kind === kind), ready = id => canTrade(s, { id, left: 1 });
  const swaps = of(undefined), own = swaps.filter(ready).slice(0, 2), rest = swaps.filter(id => !own.includes(id));
  return [...of('recipe').filter(id => !s.known.includes(TRADES[id].learn)).slice(0, 1), ...of('gift').slice(0, 1), ...own, ...rest.slice(0, TRADER.swaps - own.length)].map(id => ({ id, left: TRADES[id].times }));
}
// Un lugar despejado cerca del campamento, al que se pueda llegar y que no estorbe a nadie.
export function traderSpot(s, rng = Math.random) {
  const c = campOf(s), turn = rng() * 6.283, people = [s.player, ...s.twins, ...s.children];
  for (const strict of [true, false]) for (let i = 0; i < 90; i++) {
    const a = turn + i * 2.4, far = 6 + i * 0.12, x = Math.round((c.x + Math.cos(a) * far) * 2) / 2, y = Math.round((c.y + Math.sin(a) * far) * 2) / 2, at = { x, y };
    if (!isFree(s, x, y, 1.3) || waterAt(x, y).edge < 1.6 || people.some(o => dist(o, at) < 1.8) || !builtNear(s, x, y, 2).next().done) continue;
    if (strict && [...resourcesNear(s, x, y, 1.5)].some(r => r.amount > 0 && dist(r, at) < 1.7)) continue;
    if (findRoute(s, c, at, 1.6)) return at;
  }
  return null;
}
export function updateTrader(s, rng = Math.random) { // se revisa cada segundo y medio: llega en la mañana y se va al atardecer
  const t = s.trader, h = t.here, open = s.minute >= TRADER.opens && s.minute < TRADER.closes;
  if (h && (s.day !== h.day || !open)) {
    unstamp(s, h); t.here = null; const wait = TRADER.every[rng() < 0.5 ? 0 : 1]; t.next = h.day + wait; s.puffs.push({ x: h.x, y: h.y, t: 0 }); s.news.push(t.next > s.day ? `El mercader siguió su camino. Vuelve en ${t.next - s.day} días.` : 'El mercader siguió su camino.'); return;
  }
  if (h || !open || s.day < t.next) return;
  const at = traderSpot(s, rng); if (!at) { t.next = s.day + 1; return; }
  t.here = { type: 'stall', ...at, day: s.day, offers: stockTrader(s, rng) }; cue(s, 'open'); s.news.push('🧺 ¡Llegó el mercader! Puso su puesto cerca del campamento y se queda hasta el atardecer.');
}
export function trade(s, o) {
  const { give, get, learn } = TRADES[o.id]; if (o.left < 1) return 'De eso ya no le queda.'; if (learn && s.known.includes(learn)) return 'Esa receta ya la sabes.';
  if (!canTrade(s, o)) { cue(s, 'no'); return `Te falta: ${Object.entries(give).filter(([k, n]) => s.inventory[k] < n).map(([k, n]) => some(n - s.inventory[k], k)).join(' + ')}.`; }
  for (const k in give) s.inventory[k] -= give[k]; for (const k in get || {}) s.inventory[k] += get[k]; if (learn) s.known.push(learn);
  o.left--; s.done.trade = true; cue(s, learn ? 'goal' : 'place'); return learn ? `¡Aprendiste a hacer ${DISHES[learn].name.toLowerCase()}! Cocínalo en la fogata.` : `Trato hecho: ${listOf(get)}.`;
}
