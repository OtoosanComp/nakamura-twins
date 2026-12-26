// El año: cuatro estaciones de una semana, fiestas, lunas llenas y cumpleaños. Sin nada de pantalla.
import { SEASONS, SEASON_DAYS, FESTIVALS, TWINS_BIRTHDAY, DAWN, TRADER } from './config.js';
import { cue, addBond, readyBuilds } from './camp.js';

export const YEAR = SEASONS.length * SEASON_DAYS; // días de un año
export const yearDay = day => (day - 1) % YEAR + 1;
export const yearOf = day => Math.floor((day - 1) / YEAR); // el primero es el año 0
export const WEEK = 'LMMJVSD'; // cada estación es una semana
const DIAL = [[300, 0], [480, 35], [1020, 90], [1170, 118], [1270, 135], [1740, 180]]; // qué señala la manecilla del reloj a cada hora: amanecer, día, tarde y noche
export function dialAngle(minute) { const m = minute < 300 ? minute + 1440 : minute, i = DIAL.findIndex(d => d[0] > m), [a, b] = [DIAL[i - 1], DIAL[i]]; return a[1] + (b[1] - a[1]) * (m - a[0]) / (b[0] - a[0]); }
export const seasonOf = day => SEASONS[Math.floor((yearDay(day) - 1) / SEASON_DAYS)];
export const dayOf = day => (day - 1) % SEASON_DAYS + 1; // qué día de su estación
export const dateText = day => `${seasonOf(day).name} ${dayOf(day)}`;
export const fullMoon = day => dayOf(day) === SEASON_DAYS; // el último día de cada estación
export const festivalOn = day => FESTIVALS.find(f => f.on === yearDay(day));
export const isFeast = (s, id) => festivalOn(s.day)?.id === id;
export const birthday = (c, day) => (c.born ? yearDay(c.born) === yearDay(day) && day > c.born : ['tsuki', 'yami'].includes(c.id) && yearDay(day) === TWINS_BIRTHDAY);
// Cuánto más vale una atención hoy: el doble en su cumpleaños o en el Festival de las flores.
export const loveTimes = (s, c) => (birthday(c, s.day) || isFeast(s, 'flowers') ? 2 : 1);

// Todo lo especial de un día, para el calendario y los avisos.
export function eventsOn(s, day) {
  const out = [], f = festivalOn(day), n = s.trader.next, kids = s.children.filter(c => birthday(c, day)); if (dayOf(day) === 1) out.push({ id: 'season', icon: seasonOf(day).icon, name: `Empieza ${seasonOf(day).name.toLowerCase()}`, text: seasonOf(day).text });
  if (f) out.push(f); if (yearDay(day) === TWINS_BIRTHDAY) out.push({ id: 'birthday', icon: '🎂', name: 'Cumpleaños de Tsuki y Yami', text: 'Todo el cariño que les des hoy vale el doble. Un regalo, también.' });
  for (const c of kids) out.push({ id: 'birthday', icon: '🎂', name: `Cumpleaños de ${c.name}`, text: 'Todo el cariño que le des hoy vale el doble. Un regalo, también.' });
  if (day >= n && (day - n) % TRADER.every < TRADER.days) out.push({ id: 'niji', icon: '⛵', name: ['Llega Niji, la mercader', 'Niji está en el puerto', 'Último día de Niji'][(day - n) % TRADER.every], text: 'Su balsa se queda en el puerto del lago. Viene cada semana y siempre trae paquetes de sus viajes.' });
  if (fullMoon(day)) out.push({ id: 'moon', icon: '🌕', name: 'Luna llena', text: 'La noche es clara y las nekomimis no se cansan en todo el día.' }); return out;
}
// Se revisa cada segundo y medio: anuncia el día por la mañana y enciende los faroles de invierno.
export function updateCalendar(s) {
  const d = s.diary; if (s.minute >= DAWN && d.told !== s.day) {
    d.told = s.day; const all = eventsOn(s, s.day).filter(e => e.id !== 'niji'); if (yearDay(s.day) === 1 && s.day > 1) s.news.push(`🎆 ¡Feliz año ${yearOf(s.day)}! `); for (const e of all) if (e.id !== 'season' || s.day > 1) s.news.push(`${e.icon.length > 2 && /^[a-z]/i.test(e.icon) ? '✨' : e.icon} ${e.name}. ${e.text}`); if (all.some(e => e.id !== 'season')) cue(s, 'goal');
  }
  if (isFeast(s, 'lanterns') && s.minute >= 1200 && d.lit !== s.day && readyBuilds(s, 'fire', 'torch', 'lamp').length) { d.lit = s.day; for (const c of [...s.twins, ...s.children]) { addBond(c, 5); c.cheer = 1.4; } s.news.push('🏮 Tu luz se une a los faroles del cielo. Todas te quieren un poco más.'); cue(s, 'goal'); }
}
