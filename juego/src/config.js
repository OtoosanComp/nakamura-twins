// Valores de equilibrio y rendimiento. Todo lo ajustable vive aquí.
export const VERSION = 4;       // del guardado
export const GAME = '0.14';     // del juego
export let MAP = 96;             // tamaño del mapa en losetas. Cada partida tiene el suyo: lo cambia useWorld, en world.js
export const CLEARING = 8;       // radio del claro inicial
export let HOME = { x: 48, y: 48 }; // el claro donde empieza la familia
export const setGround = (size, home) => { MAP = size; HOME = home; };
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
  young: { walk: 1.9, run: 6, tire: 0.8, strength: 1 }, // una hija ya joven
};

export const AMOUNT = { tree: 3, log: 2, stone: 2, boulder: 5, berry: 3, grass: 3 };
export const YIELD = { tree: 'wood', log: 'wood', stone: 'stone', boulder: 'stone', berry: 'berries', grass: 'fiber' };
export const SOLID = { tree: 0.35, log: 0.45, stone: 0.42, boulder: 0.9, berry: 0.42, fire: 0.5, shelter: 1, bed: 0.95, cot: 0.45, well: 0.6, chest: 0.42, giant: 1.1, waterfall: 2,
  wall: 0.1, window: 0.1, fence: 0.1, table: 0.42, bench: 0.25, clothesline: 0.1, logpile: 0.45, plankpile: 0.45, torch: 0.12, lamp: 0.15, garden: 0.92, stall: 0.85 };
// Obstáculos alargados: media longitud de su eje. La entrada y la puerta dejan pasar a las personas; la puerta de cerca detiene a los animales.
export const SPAN = { wall: 0.5, window: 0.5, door: 0.5, fence: 0.5, gate: 0.5, table: 0.5, bench: 0.55, clothesline: 0.85, logpile: 0.35, plankpile: 0.35 };
export const BODY = 0.25;        // radio de un personaje
export const FORD_HALF = 0.75;   // medio ancho de los pasos de piedras

// Planos. size: losetas en x y en y (al girar se intercambian). work: martillazos para terminarlo. ground: va pegado al suelo.
// edge: va sobre la orilla de una loseta. floor: necesita piso debajo. out: no puede ir sobre piso. roof: cubre lo que haya abajo.
export const BUILDS = {
  floor: { name: 'Piso de madera', cost: { wood: 1 }, work: 0, size: [1, 1], ground: true },
  wall: { name: 'Pared', cost: { wood: 1 }, work: 1, size: [0, 1], edge: true },
  window: { name: 'Pared con ventana', cost: { wood: 2 }, work: 1, size: [0, 1], edge: true },
  door: { name: 'Entrada', cost: { wood: 1 }, work: 1, size: [0, 1], edge: true },
  roof: { name: 'Techo', cost: { wood: 3, fiber: 1 }, work: 3, size: [2, 2], roof: true },
  bed: { name: 'Cama grande', cost: { wood: 6, fiber: 4 }, work: 5, size: [2, 2], floor: true, about: 'Para los adultos' },
  cot: { name: 'Camita', cost: { wood: 2, fiber: 2 }, work: 3, size: [1, 1], floor: true, about: 'Para una hija' },
  table: { name: 'Mesa', cost: { wood: 4 }, work: 2, size: [1, 2], about: 'Comer aquí las alegra' },
  bench: { name: 'Banca', cost: { wood: 3 }, work: 2, size: [1, 2], about: 'Para sentarse' },
  fire: { name: 'Fogata con olla', cost: { wood: 4, stone: 2 }, work: 2, size: [1, 1], out: true, about: 'Da luz y sirve para cocinar' },
  chest: { name: 'Almacén', cost: { wood: 4 }, work: 3, size: [1, 1], about: 'Aquí llevan todo' },
  well: { name: 'Pozo', cost: { stone: 8, wood: 2 }, work: 6, size: [1, 1], out: true, about: 'Agua en el campamento' },
  shelter: { name: 'Refugio', cost: { wood: 8, fiber: 4 }, work: 5, size: [2, 2], out: true, about: 'Duermen dos' },
  torch: { name: 'Antorcha', cost: { wood: 1, fiber: 1 }, work: 0, size: [1, 1], about: 'Luz que espanta al zorro' },
  lamp: { name: 'Farol', cost: { wood: 3, stone: 1 }, work: 2, size: [1, 1], about: 'Luz que espanta al zorro' },
  logpile: { name: 'Leñera', cost: { wood: 3 }, work: 1, size: [1, 1], about: 'Otro lugar donde dejar troncos' },
  plankpile: { name: 'Pila de tablas', cost: { wood: 3 }, work: 1, size: [1, 1], about: 'Otro lugar donde dejar troncos' },
  clothesline: { name: 'Tendedero', cost: { wood: 2, rope: 1 }, work: 2, size: [1, 2], about: 'Ropa limpia: más cariño' },
  garden: { name: 'Huerto', cost: { wood: 4 }, work: 3, size: [2, 2], out: true, about: 'Siembra, riega y cosecha' },
  fence: { name: 'Cerca', cost: { wood: 1 }, work: 0, size: [0, 1], edge: true },
  gate: { name: 'Puerta de cerca', cost: { wood: 2 }, work: 1, size: [0, 1], edge: true },
  way_dirt: { name: 'Camino de tierra', cost: { fiber: 1 }, work: 0, size: [1, 1], ground: true, path: true, about: 'Se camina más rápido' },
  way_sand: { name: 'Camino de arena', cost: { stone: 1 }, work: 0, size: [1, 1], ground: true, path: true, about: 'Se camina más rápido' },
  way_stone: { name: 'Camino de piedra', cost: { stone: 2 }, work: 0, size: [1, 1], ground: true, path: true, about: 'Se camina más rápido' },
  way_planks: { name: 'Camino de tablas', cost: { wood: 1 }, work: 0, size: [1, 1], ground: true, path: true, about: 'Se camina más rápido' },
};
export const MAX_BUILDS = 1200;
export const PATH_SPEED = 1.2;   // cuánto más rápido se anda sobre un camino
export const CAMP_REACH = 6;     // cuadros alrededor de cada construcción donde no vuelven a crecer árboles ni quedan tocones
export const REGROW = 0.25;      // probabilidad diaria de que rebrote un árbol talado lejos del campamento
export const LOG_WOOD = 2;       // madera que da cada tronco
export const MAX_LOGS = 3;       // troncos que carga Otoosan
export const HELP_BOND = 35;     // con menos cariño que esto, dejan de ayudar
// Cariño que da cada atención la 1.ª, 2.ª y 3.ª vez del día; después siguen contentas, pero ya no sube. daily: cuenta para tener el día completo.
export const CARE = {
  hug: { name: 'abrazo', gain: [4, 2, 1], daily: true }, play: { name: 'jugar', gain: [5, 2, 1], daily: true }, fish: { name: 'pescado fresco', gain: [6, 3, 1], daily: true }, cozy: { name: 'mimos en la cama', gain: [6, 2] },
  kiss: { name: 'beso', gain: [4, 2, 1] }, dance: { name: 'bailar', gain: [4, 2, 1] }, swim: { name: 'nadar juntos', gain: [5, 2] }, brush: { name: 'cepillado', gain: [5, 2, 1] },
};
// Dar cariño también te cansa y te da hambre y sed. both: mimos con las dos a la vez.
export const EFFORT = {
  hug: { energy: 2, hunger: 1, thirst: 1 }, kiss: { energy: 3, hunger: 1, thirst: 2 }, dance: { energy: 8, hunger: 4, thirst: 6 }, play: { energy: 10, hunger: 5, thirst: 7 }, brush: { energy: 3, hunger: 1, thirst: 1 },
  cozy: { energy: 22, hunger: 12, thirst: 15 }, both: { energy: 40, hunger: 20, thirst: 26 },
};
export const PAT_ODDS = 0.4;     // qué tan seguido un abrazo termina en una caricia en la cabeza
export const CARE_BONUS = 4;     // premio por darle todo en un mismo día
export const KISS_BOND = 60;     // cariño que hace falta para un beso
export const TWIN_ODDS = 0.2;    // qué tan seguido llegan gemelas en vez de una sola niña
export const CHILD_BOND = 80;    // cariño que hace falta para tener una hija
export const GROW_DAYS = 6;      // días que tarda una niña en ser joven
// Cómo es cada hija. loves: la atención que más disfruta. work: qué tan seguido ayuda. likes: los quehaceres que busca primero. far: qué tan lejos juega. nap: cuánto le gusta dormir.
export const NATURES = {
  playful: { name: 'juguetona', loves: 'play', work: 0.35, far: 4, traits: { independence: 0.3, social: 0.8, creativity: 0.95, affection: 0.8 } },
  busy: { name: 'trabajadora', loves: 'hug', work: 0.85, traits: { independence: 0.6, social: 0.5, creativity: 0.5, affection: 0.7 } },
  sleepy: { name: 'dormilona', loves: 'hug', work: 0.35, nap: 0.9, traits: { independence: 0.5, social: 0.5, creativity: 0.35, affection: 0.9 } },
  hungry: { name: 'glotona', loves: 'fish', work: 0.5, likes: ['pick', 'cook'], traits: { independence: 0.4, social: 0.6, creativity: 0.5, affection: 0.8 } },
  shy: { name: 'tímida', loves: 'hug', work: 0.5, far: 1.6, traits: { independence: 0.15, social: 0.95, creativity: 0.4, affection: 0.95 } },
  brave: { name: 'aventurera', loves: 'play', work: 0.45, far: 8, likes: ['fish', 'fetch'], traits: { independence: 0.95, social: 0.35, creativity: 0.9, affection: 0.6 } },
  dancer: { name: 'bailarina', loves: 'dance', work: 0.45, traits: { independence: 0.4, social: 0.8, creativity: 0.9, affection: 0.85 } },
  farmer: { name: 'granjera', loves: 'fish', work: 0.7, likes: ['collect', 'harvest', 'wet', 'sow'], traits: { independence: 0.6, social: 0.6, creativity: 0.6, affection: 0.8 } },
};
// Momentos del día y lo que pide la familia en cada uno.
export const PHASES = [
  { id: 'morning', name: 'Mañana', from: 360, wants: 'water' },
  { id: 'afternoon', name: 'Tarde', from: 780, wants: 'food' },
  { id: 'night', name: 'Noche', from: 1140, wants: 'bed' },
];

export const RECIPES = {
  rope: { name: 'Cuerda', cost: { fiber: 3 }, done: 'Fabricaste una cuerda.' },
  rod: { name: 'Caña de pescar', cost: { wood: 2, rope: 1 }, done: 'Tienes caña. Acércate al río o al lago para pescar.', once: true },
  scarf: { name: 'Bufanda de lana', cost: { wool: 2 }, done: 'Tejiste una bufanda. Toca a alguien de la familia para regalársela.' },
};
export const ITEM_NAMES = { wood: 'madera', stone: 'piedra', fiber: 'fibra', berries: 'bayas', water: 'agua', fish: 'pescado crudo', rope: 'cuerda', rod: 'caña', seeds: 'semillas', veg: 'verduras', egg: 'huevos', milk: 'leche', wool: 'lana', scarf: 'bufandas', meat: 'carne cruda',
  grill: 'pescado asado', roast: 'carne asada', soup: 'sopa', omelet: 'omelette', pie: 'pay de bayas', stew: 'estofado', bell: 'cascabeles', ribbon: 'listones', toyfish: 'peces de juguete' };
export const ONE = { berries: 'baya', seeds: 'semilla', veg: 'verdura', egg: 'huevo', scarf: 'bufanda', bell: 'cascabel', ribbon: 'listón', toyfish: 'pez de juguete' }; // cómo se dice cuando es uno solo

// Comida: cuánta hambre y sed quita, y cuánto cariño da. Lo crudo se cocina en la fogata. Una baya es un bocado; el pescado y la carne, una comida entera.
export const FOOD = {
  berries: { hunger: 10, name: 'bayas' }, veg: { hunger: 18, name: 'verduras' }, milk: { hunger: 30, thirst: 25, bond: 1, name: 'leche' },
  soup: { hunger: 45, thirst: 15, bond: 2, name: 'sopa' }, grill: { hunger: 65, bond: 4, name: 'pescado asado' }, roast: { hunger: 85, bond: 2, name: 'carne asada' },
  omelet: { hunger: 40, bond: 2, name: 'omelette' }, pie: { hunger: 50, bond: 5, name: 'pay de bayas' }, stew: { hunger: 75, thirst: 10, bond: 3, name: 'estofado' }, // a las nekomimis les encanta el pescado
};
export const RAW_FISH = 35; // lo que llena un pescado fresco dado en la mano
export const DISHES = {
  grill: { name: 'Pescado asado', cost: { fish: 1 }, makes: 1 }, roast: { name: 'Carne asada', cost: { meat: 1 }, makes: 1 },
  soup: { name: 'Sopa de verduras', cost: { veg: 2, water: 1 }, makes: 2 }, eggsoup: { name: 'Sopa de huevo', cost: { egg: 2, water: 1 }, makes: 2, gives: 'soup' },
  omelet: { name: 'Omelette', cost: { egg: 2, veg: 1 }, makes: 2, secret: true }, pie: { name: 'Pay de bayas', cost: { berries: 6, egg: 1 }, makes: 2, secret: true }, stew: { name: 'Estofado', cost: { meat: 1, veg: 2, water: 1 }, makes: 3, secret: true },
}; // secret: la receta se aprende con el mercader
// Regalos: cuánto cariño dan y cuánto alegran.
export const GIFTS = {
  scarf: { name: 'Bufanda', bond: 15, fun: 20, text: 'se puso la bufanda y no se la quiere quitar.' }, bell: { name: 'Cascabel', bond: 10, fun: 25, text: 'hace sonar su cascabel por todos lados.' },
  ribbon: { name: 'Listón', bond: 12, fun: 15, text: 'se amarró el listón en el cabello.' }, toyfish: { name: 'Pez de juguete', bond: 8, fun: 45, text: 'no suelta su pez de juguete.' },
};
// El mercader: qué día llega por primera vez, cada cuántos se deja ver y a qué horas está. Se cambia una cosa por otra; no hay dinero.
export const TRADER = { first: 3, every: [3, 4], opens: 480, closes: 1170, swaps: 4 };
// give: lo que pide. get: lo que da, o learn: la receta que enseña. times: cuántas veces por visita.
export const TRADES = {
  seeds: { give: { wood: 6 }, get: { seeds: 6 }, times: 3 }, seeds2: { give: { berries: 6 }, get: { seeds: 6 }, times: 3 }, stone: { give: { wood: 8 }, get: { stone: 6 }, times: 4 }, wood: { give: { stone: 6 }, get: { wood: 8 }, times: 4 },
  rope: { give: { fiber: 8 }, get: { rope: 4 }, times: 3 }, milk: { give: { berries: 8 }, get: { milk: 2 }, times: 2 }, wool: { give: { egg: 3 }, get: { wool: 2 }, times: 2 }, meat: { give: { veg: 8 }, get: { meat: 3 }, times: 2 },
  veg: { give: { fish: 3 }, get: { veg: 8 }, times: 2 }, egg: { give: { seeds: 8 }, get: { egg: 3 }, times: 2 }, fish: { give: { stone: 8 }, get: { fish: 3 }, times: 2 }, fiber: { give: { wool: 1 }, get: { fiber: 10 }, times: 3 },
  bell: { give: { fish: 4 }, get: { bell: 1 }, times: 2, kind: 'gift' }, ribbon: { give: { wool: 2 }, get: { ribbon: 1 }, times: 2, kind: 'gift' }, toyfish: { give: { wood: 12 }, get: { toyfish: 1 }, times: 2, kind: 'gift' },
  omelet: { give: { egg: 4 }, learn: 'omelet', times: 1, kind: 'recipe' }, pie: { give: { berries: 12 }, learn: 'pie', times: 1, kind: 'recipe' }, stew: { give: { veg: 10 }, learn: 'stew', times: 1, kind: 'recipe' },
};
// Encargos: lo que se le puede pedir a alguien. who: desde qué edad (0 niña, 1 joven, 2 solo Tsuki y Yami). times: cuántas vueltas da antes de avisar que terminó.
export const TASKS = {
  carry: { name: 'Cargar y construir', note: 'Lleva troncos y materiales', who: 0, times: 12, none: 'No hay nada que cargar ni construir.' },
  chop: { name: 'Talar', note: 'Tala cerca de ti y trae los troncos', who: 2, times: 8, none: 'No hay árboles cerca de ti.' },
  mine: { name: 'Picar piedra', note: 'Busca piedras cerca de ti', who: 2, times: 4, none: 'No hay piedras cerca de ti.' },
  hunt: { name: 'Cazar', note: 'Conejos, venados o el jabalí', who: 2, times: 2, none: 'No hay animales que cazar cerca del campamento.' },
  fish: { name: 'Pescar', note: 'Trae pescado fresco', who: 1, times: 3, none: 'Hace falta una caña de pescar.' },
  fetch: { name: 'Traer agua', note: 'Cada viaje trae 3', who: 1, times: 3, none: 'No hay agua cerca.' },
  pick: { name: 'Juntar bayas', note: 'Hasta 3 por arbusto', who: 0, times: 4, none: 'No quedan bayas cerca del campamento.' },
  garden: { name: 'Cuidar el huerto', note: 'Siembra, riega y cosecha', who: 0, times: 12, none: 'El huerto no necesita nada, o faltan agua y semillas.' },
  cook: { name: 'Cocinar', note: 'Usa lo que hay crudo', who: 1, times: 6, none: 'Hace falta una fogata y algo que cocinar.' },
  collect: { name: 'Atender animales', note: 'Huevos, leche y lana', who: 0, times: 10, none: 'Ningún animal tiene algo que dar todavía.' },
  follow: { name: 'Acompáñame', note: 'Va contigo hasta que le digas', who: 0, times: Infinity },
  rest: { name: 'Descansar', note: 'Recupera energía', who: 0, times: 1 },
};
export const TASK_FUN = 14; // cuánto aburre cada encargo: por eso, después de varios, prefieren jugar un rato
export const SEED_COST = 2, HARVEST = 6; // semillas por huerto y verduras que da
export const BITE = 1.6;         // segundos para jalar cuando pica un pez

// Animales. sight: a qué distancia se asustan. flee: velocidad al huir. hits: golpes para cazarlo.
export const BEASTS = {
  chicken: { name: 'Gallina', farm: true, wild: 2, walk: 0.9, gives: 'egg', every: 1, take: 'Recoger huevo' },
  sheep: { name: 'Oveja', farm: true, wild: 1, walk: 0.8, gives: 'wool', every: 2, take: 'Esquilar' },
  cow: { name: 'Vaca', farm: true, wild: 1, walk: 0.7, gives: 'milk', every: 1, take: 'Ordeñar' },
  pig: { name: 'Cerdo', farm: true, wild: 1, walk: 0.9, gives: 'seeds', every: 1, take: 'Ver qué halló' },
  rabbit: { name: 'Conejo', wild: 4, walk: 1.3, sight: 4, flee: 5.4, hits: 1, meat: 1 },
  deer: { name: 'Venado', wild: 2, walk: 1.1, sight: 5.5, flee: 6, hits: 2, meat: 3 },
  boar: { name: 'Jabalí', wild: 1, walk: 1, sight: 2.8, flee: 5.6, hits: 3, meat: 5, charge: true },
  fox: { name: 'Zorro', wild: 0, walk: 2.4, sight: 3.2, flee: 6.5 },
};
export const TRUST = 3;          // veces que hay que darle de comer para que se quede contigo
export const MAX_FARM = 10;      // animales propios
