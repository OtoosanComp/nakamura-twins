// Nombres de las hijas: propuestas al azar y lo que hace cada tecla del teclado del juego.
export const NAME_MAX = 12;
export const NAMES = ['Hana', 'Yuki', 'Sora', 'Mei', 'Rin', 'Hikari', 'Sakura', 'Momo', 'Luna', 'Canela', 'Aiko', 'Akari', 'Ayame', 'Emi', 'Haru', 'Himari', 'Hoshi', 'Kaede', 'Kiko', 'Kohana', 'Koharu', 'Mika', 'Mio', 'Miyu', 'Nana', 'Nami', 'Natsumi', 'Nozomi', 'Rei', 'Riko', 'Sayuri', 'Suzu', 'Tomoe', 'Umi', 'Yua', 'Yume', 'Miel', 'Nube', 'Estrella', 'Lila', 'Alba', 'Coral', 'Violeta', 'Brisa'];
export function randomName(s, rng = Math.random, not = '') { // que nadie de la familia lo tenga ya
  const used = new Set([not, ...s.twins, ...s.children].map(c => (c.name ?? c).toLowerCase())), free = NAMES.filter(n => !used.has(n.toLowerCase()));
  return free[Math.floor(rng() * free.length)];
}
export const cleanName = t => [...t.replace(/\s+/g, ' ').trim()].slice(0, NAME_MAX).join('').trim();
const ACCENT = { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú' }, PLAIN = Object.fromEntries(Object.entries(ACCENT).map(([a, b]) => [b, a]));
export const NAME_KEYS = [...'QWERTYUIOPASDFGHJKLÑ', '´', ...'ZXCVBNM', '⌫']; // en filas de diez
// Devuelve el texto después de tocar una tecla. La primera letra de cada palabra sale en mayúscula.
export function typeKey(text, key) {
  const all = [...text], last = all.at(-1) || '';
  if (key === '⌫') return all.slice(0, -1).join('');
  if (key === '´') { // pone o quita el acento de la última vocal
    const low = last.toLowerCase(), swap = ACCENT[low] || PLAIN[low]; if (!swap) return text; return all.slice(0, -1).join('') + (last === low ? swap : swap.toUpperCase());
  }
  if (all.length >= NAME_MAX) return text;
  if (key === ' ') return last && last !== ' ' ? text + ' ' : text;
  return /^\p{L}$/u.test(key) ? text + (!last || last === ' ' ? key.toUpperCase() : key.toLowerCase()) : text;
}
