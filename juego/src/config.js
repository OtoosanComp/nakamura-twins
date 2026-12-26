// Valores de equilibrio y rendimiento. Todo lo ajustable vive aquí.
export const VERSION = 4;       // del guardado
export const GAME = '0.17';     // del juego
export let MAP = 96;             // tamaño del mapa en losetas. Cada partida tiene el suyo: lo cambia useWorld, en world.js
export const CLEARING = 8;       // radio del claro inicial
export let HOME = { x: 48, y: 48 }; // el claro donde empieza la familia
export const setGround = (size, home) => { MAP = size; HOME = home; };
export const HW = 30, HH = 15;   // media loseta en píxeles (isométrico 2:1)
export const MAX_CHILDREN = 7;
export const MAX_MEMORIES = 20;

export const MINUTES_PER_SECOND = 2.5; // un día dura unos 9,6 minutos reales
export const WAKE_UP = 480;            // 08:00

// El año. Cada estación dura una semana: el año completo son 28 días, unas 4 horas y media sin dormir o 3 durmiendo todas las noches.
export const SEASON_DAYS = 7;
export const DAWN = 360;               // a esta hora se anuncia lo que hay de especial en el día
// crops: lo que da el huerto además de verduras, si se siembra en esa estación.
export const SEASONS = [
  { id: 'spring', name: 'Primavera', emoji: '🌸', icon: 'carrot', crops: ['carrot', 'potato'], text: 'El huerto da zanahorias y papas.' },
  { id: 'summer', name: 'Verano', emoji: '☀️', icon: 'tomato', crops: ['tomato', 'corn'], text: 'El huerto da tomates y maíz.' },
  { id: 'autumn', name: 'Otoño', emoji: '🍂', icon: 'pumpkin', crops: ['pumpkin', 'wheat'], text: 'El huerto da calabazas y trigo.' },
  { id: 'winter', name: 'Invierno', emoji: '❄️', icon: 'soup', crops: [], text: 'El huerto solo da verduras, pero más.' },
];
// on: día del año, del 1 al 28.
export const FESTIVALS = [
  { id: 'flowers', on: 4, icon: 'bouquet', name: 'Festival de las flores', text: 'Todo el cariño que des hoy vale el doble.' },
  { id: 'fireflies', on: 11, icon: '✨', name: 'Noche de luciérnagas', text: 'Los peces andan inquietos: hoy se pesca el doble.' },
  { id: 'harvest', on: 19, icon: 'pumpkin', name: 'Fiesta de la cosecha', text: 'Hoy cada huerto da el doble.' },
  { id: 'lanterns', on: 25, icon: '🏮', name: 'Noche de los faroles', text: 'Ten una fogata, antorcha o farol: al anochecer todas te querrán más.' },
];
export const TWINS_BIRTHDAY = 17;      // Tsuki y Yami son gemelas: es el mismo día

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
// Tamaño de cada cosa: lo que da al terminar. 1 = chica, 5 = enorme. Sale de su lugar en el mapa, así que siempre es el mismo.
export const SIZES = { sapling: [1], dead: [2], tree: [2, 2, 2, 3, 3, 3, 4, 4, 5, 5], stone: [1, 1, 2, 2, 3], boulder: [4, 5] };
export const LOG_PACE = [1, 0.85, 0.7, 0.55]; // qué tan rápido camina Otoosan con 0, 1, 2 y 3 troncos. A Tsuki y Yami no les pesan
export const YIELD = { tree: 'wood', log: 'wood', stone: 'stone', boulder: 'stone', berry: 'berries', grass: 'fiber' };
export const SOLID = { tree: 0.35, log: 0.45, stone: 0.42, boulder: 0.9, berry: 0.42, fire: 0.5, shelter: 1, bed: 0.95, cot: 0.45, well: 0.6, chest: 0.42, giant: 1.1, waterfall: 2,
  wall: 0.1, window: 0.1, fence: 0.1, table: 0.42, bench: 0.25, clothesline: 0.1, logpile: 0.45, plankpile: 0.45, torch: 0.12, lamp: 0.15, garden: 0.92, startree: 0.45, chime: 0.18, hammock: 0.16, scarecrow: 0.16, musicbox: 0.3, kotatsu: 0.8 };
// Obstáculos alargados: media longitud de su eje. La entrada y la puerta dejan pasar a las personas; la puerta de cerca detiene a los animales.
export const SPAN = { wall: 0.5, window: 0.5, door: 0.5, fence: 0.5, gate: 0.5, table: 0.5, bench: 0.55, hammock: 1.2, clothesline: 0.85, logpile: 0.35, plankpile: 0.35 };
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
  bench: { name: 'Banca', cost: { wood: 3 }, work: 2, size: [1, 2], about: 'Siéntate a descansar' },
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
  startree: { name: 'Árbol de estrellas', cost: { starseed: 1 }, work: 3, size: [2, 2], out: true, rare: 'starseed', about: 'Brilla de noche y alegra a todas' }, // rare: solo aparece si tienes con qué
  chime: { name: 'Campana de viento', cost: { chime: 1 }, work: 1, size: [1, 1], rare: 'chime', about: 'Alegra a todas cada mañana' },
  hammock: { name: 'Hamaca', cost: { hammock: 1 }, work: 1, size: [1, 3], out: true, rare: 'hammock', about: 'Caben dos y se descansa más' },
  scarecrow: { name: 'Gato de paja', cost: { scarecrow: 1 }, work: 1, size: [1, 1], out: true, rare: 'scarecrow', about: 'Espantapájaros: va junto al huerto' },
  musicbox: { name: 'Cajita de música', cost: { musicbox: 1 }, work: 1, size: [1, 1], rare: 'musicbox', about: 'Dale cuerda y bailan' },
  kotatsu: { name: 'Kotatsu', cost: { kotatsu: 1 }, work: 2, size: [2, 2], rare: 'kotatsu', about: 'Mesa calientita para dos' },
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
export const STRETCH = 3.6;      // segundos que tarda una gata en estirarse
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
  yarn: { name: 'Bola de estambre', cost: { wool: 1 }, done: 'Hiciste una bola de estambre. A cualquier gata le encanta.' },
  bouquet: { name: 'Ramo de flores', cost: { fiber: 6 }, done: 'Armaste un ramo con flores del bosque. ¿Para quién será?' },
};
export const ITEM_NAMES = { wood: 'madera', stone: 'piedra', fiber: 'fibra', berries: 'bayas', water: 'agua', fish: 'pescado crudo', rope: 'cuerda', rod: 'caña', seeds: 'semillas', veg: 'verduras', egg: 'huevos', milk: 'leche', wool: 'lana', scarf: 'bufandas', meat: 'carne cruda',
  grill: 'pescado asado', roast: 'carne asada', soup: 'sopa', omelet: 'omelette', pie: 'pay de bayas', stew: 'estofado', bell: 'cascabeles', ribbon: 'listones', toyfish: 'peces de juguete',
  carrot: 'zanahorias', potato: 'papas', tomato: 'tomates', corn: 'maíz', pumpkin: 'calabazas', wheat: 'trigo', mushroom: 'hongos', honey: 'miel', skewer: 'brochetas', fishsoup: 'sopa de pescado', salad: 'ensalada', bread: 'pan', squash: 'calabaza asada', yogurt: 'yogur', tea: 'té de hierbas', jam: 'mermelada', cheese: 'queso', honeymilk: 'leche con miel',
  yarn: 'bolas de estambre', bouquet: 'ramos de flores', starseed: 'semillas de estrella', necklace: 'lágrimas de luna',
  chime: 'campanas de viento', raincan: 'regaderas de lluvia', starsegg: 'huevos de colores', kite: 'papalotes carpa', firelamp: 'farolitos de luciérnagas', conch: 'caracolas', shavedice: 'raspados de frutas', hammock: 'hamacas', goldhook: 'anzuelos dorados', windboots: 'botas aladas',
  scarecrow: 'gatos de paja', mooncake: 'pastelitos de luna', musicbox: 'cajitas de música', homebell: 'campanas del regreso', starpick: 'picos de meteorito', kotatsu: 'kotatsus', snowglobe: 'esferas de nieve', cocoa: 'chocolates calientes', catplush: 'peluches arcoíris', jadepaw: 'amuletos de huella' };
export const ONE = { berries: 'baya', seeds: 'semilla', veg: 'verdura', egg: 'huevo', scarf: 'bufanda', bell: 'cascabel', ribbon: 'listón', toyfish: 'pez de juguete', carrot: 'zanahoria', potato: 'papa', tomato: 'tomate', pumpkin: 'calabaza', mushroom: 'hongo', skewer: 'brocheta', yarn: 'bola de estambre', bouquet: 'ramo de flores', starseed: 'semilla de estrella', necklace: 'lágrima de luna', chime: 'campana de viento', raincan: 'regadera de lluvia', starsegg: 'huevo de colores', kite: 'papalote carpa', firelamp: 'farolito de luciérnagas', conch: 'caracola', shavedice: 'raspado de frutas', hammock: 'hamaca', goldhook: 'anzuelo dorado', windboots: 'par de botas aladas', scarecrow: 'gato de paja', mooncake: 'pastelito de luna', musicbox: 'cajita de música', homebell: 'campana del regreso', starpick: 'pico de meteorito', kotatsu: 'kotatsu', snowglobe: 'esfera de nieve', cocoa: 'chocolate caliente', catplush: 'peluche arcoíris', jadepaw: 'amuleto de huella' }; // cómo se dice cuando es uno solo

// Comida: cuánta hambre y sed quita, y cuánto cariño da. Lo crudo se cocina en la fogata. Una baya es un bocado; el pescado y la carne, una comida entera.
export const FOOD = {
  berries: { hunger: 10, name: 'bayas' }, veg: { hunger: 18, name: 'verduras' }, milk: { hunger: 30, thirst: 25, bond: 1, name: 'leche' },
  soup: { hunger: 45, thirst: 15, bond: 2, name: 'sopa' }, grill: { hunger: 65, bond: 4, name: 'pescado asado' }, roast: { hunger: 85, bond: 2, name: 'carne asada' },
  omelet: { hunger: 40, bond: 2, name: 'omelette' }, pie: { hunger: 50, bond: 5, name: 'pay de bayas' }, stew: { hunger: 75, thirst: 10, bond: 3, name: 'estofado' },
  salad: { hunger: 35, thirst: 10, bond: 2, name: 'ensalada' }, squash: { hunger: 40, bond: 2, name: 'calabaza asada' }, bread: { hunger: 45, bond: 1, name: 'pan' }, yogurt: { hunger: 35, thirst: 15, bond: 3, name: 'yogur' }, fishsoup: { hunger: 60, thirst: 15, bond: 5, name: 'sopa de pescado' }, skewer: { hunger: 70, bond: 3, name: 'brocheta' },
  tea: { hunger: 5, thirst: 60, bond: 2, name: 'té de hierbas' }, jam: { hunger: 30, bond: 5, name: 'mermelada' }, cheese: { hunger: 50, bond: 4, name: 'queso' }, honeymilk: { hunger: 35, thirst: 35, bond: 7, name: 'leche con miel' }, // a las nekomimis les encanta el pescado
};
export const RAW_FISH = 35; // lo que llena un pescado fresco dado en la mano
export const DISHES = {
  grill: { name: 'Pescado asado', cost: { fish: 1 }, makes: 1 }, roast: { name: 'Carne asada', cost: { meat: 1 }, makes: 1 },
  soup: { name: 'Sopa de verduras', cost: { veg: 2, water: 1 }, makes: 2 }, eggsoup: { name: 'Sopa de huevo', cost: { egg: 2, water: 1 }, makes: 2, gives: 'soup' },
  omelet: { name: 'Omelette', cost: { egg: 2, veg: 1 }, makes: 2, secret: true }, pie: { name: 'Pay de bayas', cost: { berries: 6, egg: 1 }, makes: 2, secret: true }, stew: { name: 'Estofado', cost: { meat: 1, veg: 2, water: 1 }, makes: 3, secret: true },
  potatosoup: { name: 'Sopa de papa', cost: { potato: 2, water: 1 }, makes: 2, gives: 'soup' }, mushsoup: { name: 'Sopa de hongos', cost: { mushroom: 2, water: 1 }, makes: 2, gives: 'soup' }, fishsoup: { name: 'Sopa de pescado', cost: { fish: 1, carrot: 1, water: 1 }, makes: 2 },
  salad: { name: 'Ensalada', cost: { tomato: 2, veg: 1 }, makes: 2 }, skewer: { name: 'Brocheta', cost: { meat: 1, corn: 1 }, makes: 2 }, squash: { name: 'Calabaza asada', cost: { pumpkin: 1 }, makes: 2 }, bread: { name: 'Pan', cost: { wheat: 2, water: 1 }, makes: 2 }, yogurt: { name: 'Yogur con bayas', cost: { milk: 1, berries: 3 }, makes: 2 },
  tea: { name: 'Té de hierbas', cost: { fiber: 2, water: 1 }, makes: 2, own: true }, jam: { name: 'Mermelada', cost: { berries: 5, honey: 1 }, makes: 3, secret: true, own: true }, cheese: { name: 'Queso', cost: { milk: 2 }, makes: 2, secret: true, own: true }, honeymilk: { name: 'Leche con miel', cost: { milk: 1, honey: 1 }, makes: 2, secret: true, own: true },
}; // secret: la receta se aprende con la mercader. own: solo la cocinas tú, para que la familia no se gaste lo que guardas
// Regalos: cuánto cariño dan y cuánto alegran.
export const GIFTS = {
  scarf: { name: 'Bufanda', bond: 15, fun: 20, text: 'se puso la bufanda y no se la quiere quitar.' }, bell: { name: 'Cascabel', bond: 10, fun: 25, text: 'hace sonar su cascabel por todos lados.' },
  ribbon: { name: 'Listón', bond: 12, fun: 15, text: 'se amarró el listón en el cabello.' }, toyfish: { name: 'Pez de juguete', bond: 8, fun: 45, text: 'no suelta su pez de juguete.' },
  yarn: { name: 'Bola de estambre', bond: 7, fun: 40, text: 'persigue la bola de estambre por todos lados.' }, bouquet: { name: 'Ramo de flores', bond: 6, fun: 10, text: 'huele las flores y sonríe.' },
  shavedice: { name: 'Raspado de frutas', bond: 6, fun: 40, eat: { thirst: 70, hunger: 10 }, text: 'se come el raspado a cucharadas y le duele tantito la cabeza.' }, mooncake: { name: 'Pastelito de luna', bond: 12, fun: 15, eat: { hunger: 55 }, text: 'parte el pastelito y te da la mitad con la yema.' },
  cocoa: { name: 'Chocolate caliente', bond: 8, fun: 15, eat: { energy: 55, thirst: 15 }, text: 'se queda con bigotes de chocolate.' }, catplush: { name: 'Peluche arcoíris', bond: 16, fun: 50, text: 'le puso nombre a su peluche y ya no lo suelta.' }, // eat: además se come, y esto es lo que quita o da
  necklace: { name: 'Lágrima de luna', bond: 20, fun: 20, twins: true, text: 'se pone su collar. Brilla de noche, igual que el de su hermana.' },
};
// Niji, la mercader: sube por el río en su balsa-tienda una vez por semana. first: el día que llega en una partida nueva. every: cada cuántos días vuelve. days: cuántos se queda. comes: a qué hora entra por el río. leaves: a qué hora se va el último día.
// shop: a qué horas atiende; out: a qué horas baja a estirar las piernas junto al lago. Fuera de eso, duerme en la balsa. Se cambia una cosa por otra; no hay dinero.
export const TRADER = { name: 'Niji', first: 5, every: SEASON_DAYS, days: 3, comes: 480, leaves: 1110, shop: [[540, 780], [960, 1110]], out: [[470, 540], [780, 960], [1110, 1230]], sail: 1.28, swaps: 5, recipes: 2, gifts: 2, parcels: 4, again: 2 }; // sail: cuadros por minuto del juego. Lo demás: cuántas cosas de cada tipo trae. again: cosas de sus viajes que ya conoces
// give: lo que pide. get: lo que da, o learn: la receta que enseña. times: cuántas veces por visita.
export const TRADES = {
  seeds: { give: { wood: 6 }, get: { seeds: 8 }, times: 5 }, seeds2: { give: { berries: 6 }, get: { seeds: 8 }, times: 5 }, stone: { give: { wood: 8 }, get: { stone: 8 }, times: 6 }, wood: { give: { stone: 6 }, get: { wood: 10 }, times: 6 },
  rope: { give: { fiber: 8 }, get: { rope: 4 }, times: 4 }, milk: { give: { berries: 8 }, get: { milk: 3 }, times: 4 }, wool: { give: { egg: 3 }, get: { wool: 3 }, times: 4 }, meat: { give: { veg: 8 }, get: { meat: 4 }, times: 3 },
  veg: { give: { fish: 3 }, get: { veg: 10 }, times: 3 }, egg: { give: { seeds: 8 }, get: { egg: 4 }, times: 3 }, fish: { give: { stone: 8 }, get: { fish: 4 }, times: 3 }, fiber: { give: { wool: 1 }, get: { fiber: 12 }, times: 4 },
  honey: { give: { berries: 12 }, get: { honey: 2 }, times: 3 }, honey2: { give: { fish: 3 }, get: { honey: 2 }, times: 3 }, wheat: { give: { wood: 8 }, get: { wheat: 6 }, times: 3 }, pumpkin: { give: { stone: 8 }, get: { pumpkin: 4 }, times: 3 },
  bell: { give: { fish: 4 }, get: { bell: 1 }, times: 2, kind: 'gift' }, ribbon: { give: { wool: 2 }, get: { ribbon: 1 }, times: 2, kind: 'gift' }, toyfish: { give: { wood: 12 }, get: { toyfish: 1 }, times: 2, kind: 'gift' },
  omelet: { give: { egg: 4 }, learn: 'omelet', times: 1, kind: 'recipe' }, pie: { give: { berries: 12 }, learn: 'pie', times: 1, kind: 'recipe' }, stew: { give: { veg: 10 }, learn: 'stew', times: 1, kind: 'recipe' },
  jam: { give: { berries: 16 }, learn: 'jam', times: 1, kind: 'recipe' }, cheese: { give: { milk: 4 }, learn: 'cheese', times: 1, kind: 'recipe' }, honeymilk: { give: { wool: 3 }, learn: 'honeymilk', times: 1, kind: 'recipe' },
  starseed: { give: { stone: 30, wood: 30, rope: 4 }, get: { starseed: 1 }, times: 1, kind: 'treasure' }, necklace: { give: { stone: 40, scarf: 2, honey: 3 }, get: { necklace: 2 }, times: 1, kind: 'treasure' },
};
// ¡ARRUINA LA SORPRESA! Lo que Niji trae de sus viajes, envuelto. Nada de esto se puede fabricar: solo se cambia con ella.
// season: en qué estación es más fácil que lo traiga. how: 'build' se coloca, 'keep' funciona con solo tenerlo, 'use' se usa desde la Mochila, 'treat' se come o se regala, 'gift' se regala. mine: también servirá en la mina.
// give: lo que pide. n: cuántos da. again: lo puede volver a traer. riddle: lo que dice del paquete cerrado. text: qué hace, al abrirlo.
export const FINDS = {
  chime: { season: 'spring', how: 'build', name: 'Campana de viento', give: { stone: 10, rope: 2 }, riddle: '«Canta cuando nadie la toca.»', text: 'Suena bajito con el viento. Cada mañana, todas despiertan más contentas.' },
  raincan: { season: 'spring', how: 'keep', name: 'Regadera de lluvia', give: { stone: 14, veg: 6 }, riddle: '«Adentro siempre está lloviendo.»', text: 'Riega sin gastar agua, y de una vez todos los huertos que estén cerca.' },
  starsegg: { season: 'spring', how: 'keep', name: 'Huevo de colores', give: { berries: 14, seeds: 8 }, riddle: '«Guárdalo calientito esta noche. Y no lo sacudas.»', text: 'Está tibio y de repente se mueve. Déjalo en la mochila hasta mañana…' },
  kite: { season: 'spring', how: 'use', name: 'Papalote carpa', give: { fiber: 14, rope: 2 }, riddle: '«Un pez que nada en el cielo. Tus gatas lo van a querer atrapar.»', text: 'Vuélalo y jugarán todas las que anden cerca, no solo unas cuantas.' },
  firelamp: { season: 'spring', how: 'keep', name: 'Farolito de luciérnagas', give: { wood: 20, stone: 8 }, mine: true, riddle: '«Lo abrí de noche y ya no era de noche.»', text: 'De noche ilumina todo a tu alrededor. Las luciérnagas te siguen porque quieren.' },
  conch: { season: 'summer', how: 'use', name: 'Caracola', give: { fish: 4 }, riddle: '«Tiene la voz del mar, y se oye lejísimos.»', text: 'Sóplala y toda la familia viene corriendo a donde estés.' },
  shavedice: { season: 'summer', how: 'treat', name: 'Raspado de frutas', give: { berries: 12, water: 4 }, n: 3, again: true, riddle: '«¡Apúrate, que se derrite!»', text: 'Quita casi toda la sed y las pone de muy buen humor. Vienen tres.' },
  hammock: { season: 'summer', how: 'build', name: 'Hamaca', give: { fiber: 16, rope: 3 }, again: true, riddle: '«Quien la prueba ya no se quiere levantar.»', text: 'Caben dos. Se descansa mucho más rápido que en la banca.' },
  goldhook: { season: 'summer', how: 'keep', name: 'Anzuelo dorado', give: { fish: 5, stone: 8 }, riddle: '«Los peces se pelean por él.»', text: 'Pican al doble de rápido, tienes más tiempo para jalar y siempre sale un pez de más.' },
  windboots: { season: 'summer', how: 'keep', name: 'Botas aladas', give: { meat: 3, fiber: 12 }, mine: true, riddle: '«Con esto nadie te alcanza. Bueno, ellas sí.»', text: 'Caminas bastante más rápido. Hasta te da el aire en la cara.' },
  scarecrow: { season: 'autumn', how: 'build', name: 'Gato de paja', give: { veg: 12, fiber: 8 }, riddle: '«Un gato que no come, no duerme y cuida tu comida.»', text: 'Un espantapájaros con orejitas. Los huertos que estén cerca dan más verduras. Y el zorro le tiene pavor.' },
  mooncake: { season: 'autumn', how: 'treat', name: 'Pastelito de luna', give: { egg: 3, veg: 6 }, n: 4, again: true, riddle: '«La luna, pero de comer.»', text: 'Llena bastante y se comparte con quien más quieres. Vienen cuatro.' },
  musicbox: { season: 'autumn', how: 'build', name: 'Cajita de música', give: { wood: 24, stone: 6 }, riddle: '«Dale vueltas y nadie se queda sentado.»', text: 'Dale cuerda y todas las que estén cerca se ponen a bailar.' },
  homebell: { season: 'autumn', how: 'use', name: 'Campana del regreso', give: { stone: 18, rope: 3 }, mine: true, riddle: '«La tocas una vez y ya estás en casa.»', text: 'Te lleva de vuelta al campamento, junto con quien ande a tu lado.' },
  starpick: { season: 'autumn', how: 'keep', name: 'Pico de meteorito', give: { stone: 24, wood: 12 }, mine: true, riddle: '«Cayó del cielo y todavía está tibio.»', text: 'Rompe las rocas con la mitad de los golpes y les saca una piedra más.' },
  kotatsu: { season: 'winter', how: 'build', name: 'Kotatsu', give: { wood: 22, fiber: 14 }, again: true, riddle: '«En mi pueblo, quien mete ahí los pies no sale en todo el invierno.»', text: 'Una mesa con cobija y calorcito por dentro. Siéntate y alguien se mete contigo. En invierno une todavía más.' },
  snowglobe: { season: 'winter', how: 'use', name: 'Esfera de nieve', give: { stone: 14, water: 8 }, riddle: '«Agítala y luego mira para arriba.»', text: 'Una vez al día eliges el clima: sol, lluvia o nieve por unas horas.' },
  cocoa: { season: 'winter', how: 'treat', name: 'Chocolate caliente', give: { berries: 12, seeds: 6 }, n: 4, again: true, riddle: '«Es como un abrazo, pero por dentro.»', text: 'Devuelve muchísima energía. Vienen cuatro tazas.' },
  catplush: { season: 'winter', how: 'gift', name: 'Peluche arcoíris', give: { fiber: 18, berries: 8 }, again: true, riddle: '«Siete colores, cuatro patas y cero ganas de moverse.»', text: 'Un regalo que nadie va a querer soltar.' },
  jadepaw: { season: 'winter', how: 'keep', name: 'Amuleto de huella', give: { stone: 26, fish: 3 }, mine: true, riddle: '«Quien lo lleva no se cae de cansancio.»', text: 'Tu energía ya nunca se acaba del todo: siempre te queda para volver a casa.' },
};
for (const [id, f] of Object.entries(FINDS)) TRADES[id] = { give: f.give, get: { [id]: f.n || 1 }, times: f.again ? 2 : 1, kind: 'find' };
export const RARE = Object.values(BUILDS).filter(b => b.rare).map(b => b.rare); // materiales que solo sirven para su propia construcción
export const JADE_ENERGY = 22, BOOTS = 1.22, SCARE = { reach: 6, veg: 2 }, WATERING = 5; // energía que siempre queda, cuánto más rápido, alcance y verduras de más, y cuadros que alcanza la regadera
export const SKIES = { sun: { icon: '☀️', name: 'Sol', text: 'Se despeja el cielo.' }, rain: { icon: '🌧️', name: 'Lluvia', text: 'Riega el huerto y los peces pican más rápido.' }, snow: { icon: '❄️', name: 'Nieve', text: 'Aunque sea verano.' } }, SKY_HOURS = 6;
// Los tesoros, uno por año: solo los vende a quien platicó con ella mientras paseaba.
export const TREASURES = {
  starseed: { name: 'Semilla de estrella', text: 'De ella crece un árbol que brilla de noche.', tale: '«Una vez cayó una estrella en el río y la guardé. Si la siembras, crece un árbol que brilla de noche. No se la enseño a cualquiera…»' },
  necklace: { name: 'Lágrimas de luna', text: 'Dos collares iguales, para dos hermanas.', tale: '«Son dos collares gemelos, hechos con lágrimas de luna. Quien los lleva nunca olvida cuánto la quieren. Supe que aquí viven dos hermanas…»' },
};
export const MOON_BOND = 60; // con su lágrima de luna, el cariño nunca baja de aquí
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
// Clima de cada estación: qué tan seguido llueve o nieva.
export const WEATHER = { spring: { kind: 'rain', odds: 0.34 }, summer: { kind: 'rain', odds: 0.2 }, autumn: { kind: 'rain', odds: 0.34 }, winter: { kind: 'snow', odds: 0.5 } };
export const TASK_FUN = 14; // cuánto aburre cada encargo: por eso, después de varios, prefieren jugar un rato
export const SEED_COST = 2, HARVEST = 6; // semillas por huerto y verduras que da en invierno
export const SEASON_VEG = 4, SEASON_CROP = 3; // en las demás estaciones: verduras y, aparte, lo de la temporada
export const HONEY_ODDS = 0.08, MUSHROOM_ODDS = 0.45; // al tirar un árbol puede haber un panal; en un tronco caído, hongos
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
  starhen: { name: 'Gallina estelar', farm: true, wild: 0, walk: 0.9, gives: 'egg', yields: 2, every: 1, take: 'Recoger huevos', voice: 'chicken' }, // yields: cuántos da. voice: cómo suena
  fox: { name: 'Zorro', wild: 0, walk: 2.4, sight: 3.2, flee: 6.5 },
};
export const TRUST = 3;          // veces que hay que darle de comer para que se quede contigo
export const MAX_FARM = 10;      // animales propios
