// El clima: qué días llueve o nieva, a qué hora y qué tan fuerte. Sale de una cuenta con el terreno y el día, así que no hay nada que guardar. Sin nada de pantalla.
import { WEATHER, SKY_HOURS } from './config.js';
import { hash } from './world.js';
import { seasonOf, festivalOn } from './calendar.js';

export function skyOf(day) { // { kind: 'sun' } o { kind: 'rain' | 'snow', from, to } en minutos del día
  const { odds, kind } = WEATHER[seasonOf(day).id]; if (day < 2 || festivalOn(day) || hash(day, 1, 140) >= odds) return { kind: 'sun' }; // las fiestas y el primer día, siempre despejados
  const from = Math.round((360 + hash(day, 2, 140) * 480) / 30) * 30; return { kind, from, to: from + Math.round((240 + hash(day, 3, 140) * 300) / 30) * 30 };
}
const fade = (v, long) => Math.max(0, Math.min(1, v / long));
export const skyAsked = s => (s.globe && s.globe.day === s.day && s.minute >= s.globe.from && s.minute < s.globe.from + SKY_HOURS * 60 ? s.globe : null); // el clima que pidió Otoosan, por unas horas
export function weatherNow(s) { // k: qué tan fuerte, de 0 a 1. wet: qué tan mojado sigue el suelo
  const g = skyAsked(s); if (g) { const k = Math.min(fade(s.minute - g.from, 8), fade(g.from + SKY_HOURS * 60 - s.minute, 30)); return g.kind === 'sun' ? { kind: 'sun', k: 0, wet: 0 } : { kind: g.kind, k, wet: g.kind === 'rain' ? k : 0 }; }
  const w = skyOf(s.day); if (w.kind === 'sun') return { kind: 'sun', k: 0, wet: 0 };
  return { kind: w.kind, k: Math.min(fade(s.minute - w.from, 30), fade(w.to - s.minute, 30)), wet: w.kind === 'rain' ? Math.min(fade(s.minute - w.from, 30), fade(w.to + 180 - s.minute, 30)) : 0 };
}
export const raining = s => { const w = weatherNow(s); return w.kind === 'rain' && w.k > 0.3; };
const hourText = m => `${Math.floor(m / 60) % 24}:${String(m % 60).padStart(2, '0')}`;
export function forecast(day) { const w = skyOf(day); return w.kind === 'sun' ? 'Cielo despejado.' : `${w.kind === 'rain' ? 'Llueve' : 'Nieva'} de ${hourText(w.from)} a ${hourText(w.to)}.`; }
export const skyIcon = day => ({ sun: '☀️', rain: '🌧️', snow: '❄️' })[skyOf(day).kind];
