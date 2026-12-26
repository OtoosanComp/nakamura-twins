// Une src/ en un solo index.html que se abre sin servidor ni conexión. Uso: node juego/construir.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const src = new URL('./src/', import.meta.url), read = f => readFileSync(new URL(f, src), 'utf8');
const code = ['config', 'atlas', 'cast', 'kit', 'seasons', 'clockart', 'land', 'world', 'camp', 'calendar', 'weather', 'build', 'farm', 'state', 'phone', 'names', 'talk', 'bond', 'bench', 'duo', 'swim', 'doors', 'tasks', 'finds', 'trader', 'sim', 'scenery', 'house', 'plan', 'render', 'builder', 'sonidos', 'voces', 'musica', 'sound', 'main'].map(n => `// ===== ${n}.js =====\n` + read(n + '.js')
  .replace(/^import [\s\S]*?from '[^']+';\n/gm, '').replace(/^export /gm, '')).join('\n');
// Espera a que el navegador muestre "Cargando" antes de generar el bosque.
const js = `requestAnimationFrame(() => setTimeout(() => {\n'use strict';\n${code}}));`;
new Function(js); // falla aquí si hay un error de sintaxis o dos módulos usan el mismo nombre
writeFileSync(new URL('./index.html', import.meta.url), read('plantilla.html').replace('/*JUEGO*/', () => js));
console.log('juego/index.html listo');
