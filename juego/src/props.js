// Dibujos provisionales del campamento, en isométrico. Se cambian por la lámina de construcción cuando llegue.
import { HW, HH } from './config.js';

const WOOD = ['#c08a52', '#9a6a3a', '#7d5430'], STONE = ['#a9a79c', '#87867d', '#6d6c66'];
const pt = (x, y, z = 0) => [(x - y) * HW, (x + y) * HH - z];
const face = (g, color, ...p) => { g.fillStyle = color; g.beginPath(); for (const q of p) g.lineTo(...q); g.closePath(); g.fill(); g.strokeStyle = '#3a2718'; g.lineWidth = 1; g.stroke(); };
function box(g, x0, y0, x1, y1, z0, z1, [top, left, right]) { // left mira abajo-izquierda; right, abajo-derecha
  face(g, left, pt(x0, y1, z1), pt(x1, y1, z1), pt(x1, y1, z0), pt(x0, y1, z0));
  face(g, right, pt(x1, y0, z1), pt(x1, y1, z1), pt(x1, y1, z0), pt(x1, y0, z0));
  face(g, top, pt(x0, y0, z1), pt(x1, y0, z1), pt(x1, y1, z1), pt(x0, y1, z1));
}
const oval = (g, color, y, rx, ry) => { g.fillStyle = color; g.beginPath(); g.ellipse(0, y, rx, ry, 0, 0, 7); g.fill(); g.strokeStyle = '#3a3a36'; g.lineWidth = 1; g.stroke(); };

// Cama: 'bed' es el fondo con almohadas; 'bedTop', la manta que tapa a quien duerme. h es media loseta por lado.
const bedBack = (h, pillows) => g => {
  box(g, -h, -h, h, h, 0, 9, WOOD); box(g, -h + 0.07, -h + 0.07, h - 0.07, h - 0.07, 9, 15, ['#f3ead8', '#d9ccb4', '#c9bba2']);
  box(g, -h, -h, h, -h + 0.1, 9, 30, WOOD);
  for (const x of pillows) box(g, x - 0.24, -h + 0.16, x + 0.24, -h + 0.52, 15, 19, ['#fffaf0', '#e5dccb', '#d8cdb9']);
};
const bedTop = (h, color) => g => { box(g, -h + 0.04, -h + 0.62, h - 0.04, h - 0.04, 10, 22, color); };

// nombre: [ancho, alto, apoyo x, apoyo y, dibujo]
export const PROPS = {
  floor: [64, 40, 32, 18, g => {
    box(g, -0.5, -0.5, 0.5, 0.5, -4, 0, ['#b9824b', '#8a5c33', '#70492a']);
    g.strokeStyle = '#8a5c3399'; g.lineWidth = 1; for (const y of [-0.25, 0, 0.25]) { g.beginPath(); g.moveTo(...pt(-0.5, y)); g.lineTo(...pt(0.5, y)); g.stroke(); }
  }],
  bed: [128, 104, 64, 66, bedBack(0.95, [-0.6, 0, 0.6])], bedTop: [128, 104, 64, 66, bedTop(0.95, ['#7a5fa8', '#5f4889', '#503b76'])],
  cot: [64, 72, 32, 50, bedBack(0.46, [0])], cotTop: [64, 72, 32, 50, bedTop(0.46, ['#d98a63', '#b56c49', '#9b5a3b'])],
  chest: [56, 60, 28, 42, g => { box(g, -0.4, -0.3, 0.4, 0.3, 0, 18, WOOD); box(g, -0.42, -0.32, 0.42, 0.32, 18, 25, ['#a8733f', '#85562f', '#6b4525']); const [x, y] = pt(0, 0.32, 17); g.fillStyle = '#e2c069'; g.fillRect(x - 3, y - 4, 6, 7); }],
  well: [76, 96, 38, 78, g => {
    g.fillStyle = STONE[1]; g.fillRect(-25, -18, 50, 20); oval(g, STONE[1], 2, 25, 12); g.fillStyle = STONE[1]; g.fillRect(-24.5, -18, 49, 20);
    g.strokeStyle = STONE[2]; g.lineWidth = 1.5; for (const [x, y] of [[-14, -6], [2, -4], [15, -8], [-6, 4], [9, 5]]) { g.beginPath(); g.ellipse(x, y, 6, 4, 0, 0, 7); g.stroke(); }
    oval(g, STONE[0], -18, 25, 12); oval(g, '#356b76', -17, 18, 8);
    g.lineWidth = 4; g.strokeStyle = WOOD[2]; for (const x of [-22, 22]) { g.beginPath(); g.moveTo(x, -18); g.lineTo(x, -56); g.stroke(); }
    face(g, '#a8733f', [-34, -52], [0, -74], [34, -52], [26, -48], [0, -64], [-26, -48]);
  }],
  trunk: [48, 28, 24, 20, g => {
    g.lineCap = 'round'; g.strokeStyle = '#3a2718'; g.lineWidth = 15; g.beginPath(); g.moveTo(-14, -1); g.lineTo(13, -9); g.stroke();
    g.strokeStyle = '#7d5a3a'; g.lineWidth = 13; g.stroke(); g.strokeStyle = '#94704b'; g.lineWidth = 3; g.beginPath(); g.moveTo(-12, -5); g.lineTo(11, -12); g.stroke();
    g.fillStyle = '#d9b27c'; g.beginPath(); g.ellipse(-14, -1, 5.5, 6.5, 0.2, 0, 7); g.fill(); g.strokeStyle = '#a87f4d'; g.lineWidth = 1; g.beginPath(); g.ellipse(-14, -1, 2.8, 3.4, 0.2, 0, 7); g.stroke();
  }],
  plank: [48, 24, 24, 14, g => { box(g, -0.12, -0.42, 0.12, 0.42, 0, 4, ['#d3a066', '#a9763f', '#8c6034']); }],
};
// Dónde va la cabeza de quien duerme, según el lugar en la cama.
export const pillowAt = (type, slot) => { const [x, y] = type === 'bed' ? pt((slot - 1) * 0.6, -0.58, 24) : pt(0, -0.12, 24); return { x, y }; };
