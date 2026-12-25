// Valores de equilibrio y rendimiento. Todo lo ajustable vive aquí.
export const VERSION = 4;
export const MAP = 96;           // tamaño del mapa en losetas
export const CLEARING = 8;       // radio del claro inicial
export const HOME = { x: 48, y: 48 }; // el claro donde empieza la familia
export const HW = 30, HH = 15;   // media loseta en píxeles (isométrico 2:1)
export const MAX_CHILDREN = 7;
export const MAX_MEMORIES = 20;

export const MINUTES_PER_SECOND = 2.5; // un día dura unos 9,6 minutos reales
export const WAKE_UP = 480;            // 08:00

// Cambio por segundo real. Hambre, sed, social y diversión: 100 = urgente. Energía: 100 = llena.
export const RATES = {
  hunger: 0.03, thirst: 0.04, social: 0.03, fun: 0.03,
  energyIdle: 0.004, energyMove: 0.03, rest: 0.8,
};
// Cambio por hora mientras el juego está cerrado o la familia duerme.
export const REST_HOUR = { hunger: 1.2, thirst: 1.5, social: 0.8 };
export const OFFLINE_MAX_HOURS = 8;
export const OFFLINE_CAP = 70;   // el tiempo fuera nunca deja una necesidad peor que esto

export const PLAYER_SPEED = 4.8;
// Las nekomimis son más ágiles (velocidad, menos cansancio) y más fuertes (carga extra) que Otoosan.
export const NEKO = {
  tsuki: { walk: 1.8, run: 6.4, tire: 0.6, strength: 2 },
  yami: { walk: 2.1, run: 6.8, tire: 0.7, strength: 1 },
  child: { walk: 1.6, run: 5.2, tire: 0.9, strength: 0 },
};

export const AMOUNT = { tree: 3, log: 2, stone: 2, boulder: 5, berry: 3, grass: 3 };
export const YIELD = { tree: 'wood', log: 'wood', stone: 'stone', boulder: 'stone', berry: 'berries', grass: 'fiber' };
export const SOLID = { tree: 0.35, log: 0.45, stone: 0.42, boulder: 0.9, berry: 0.42, fire: 0.5, shelter: 1, giant: 1.1, waterfall: 2 };
export const BODY = 0.25;        // radio de un personaje
export const FORD_HALF = 0.75;   // medio ancho de los pasos de piedras

export const RECIPES = {
  fire: { name: 'Fogata', cost: { wood: 4, stone: 2 }, done: 'Construiste una fogata.' },
  shelter: { name: 'Refugio', cost: { wood: 8, fiber: 4 }, done: 'Construiste un refugio.' },
  rope: { name: 'Cuerda', cost: { fiber: 3 }, done: 'Fabricaste una cuerda.' },
};
export const ITEM_NAMES = { wood: 'madera', stone: 'piedra', fiber: 'fibra', berries: 'bayas', water: 'agua', fish: 'peces', rope: 'cuerda' };
