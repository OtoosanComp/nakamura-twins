# Family Time Nakamura

Juego privado para Android: HTML + JavaScript + Canvas 2D, sin librerías ni conexión.

- `index.html`: el juego completo en un solo archivo. **Se genera; no se edita a mano.**
- `src/`: código. `config.js` (equilibrio), `world.js` (mapa, colisiones y rutas), `scenery.js` (adornos), `state.js` (guardado), `camp.js` (momentos del día, pedidos, planos, troncos y tareas), `sim.js` (reglas y autonomía), `render.js` (dibujo), `main.js` (interfaz y bucle), `plantilla.html`.
- `src/atlas.js`: imágenes del bosque, generadas por `arte/recortar.py` a partir de la lámina de naturaleza.
- `src/cast.js`: personajes, generados por `arte/personajes.py` a partir de las hojas de gemelas, hijas y Otoosan. Para cambiar un personaje se vuelve a correr con la hoja nueva.
- `src/props.js`: dibujos provisionales de muebles y construcciones, hasta tener la lámina de construcción.
- `original/`: prototipo 0.2 sin modificar.

```
node juego/construir.mjs               # genera index.html
node --test juego/pruebas/logica.test.js
node juego/pruebas/navegador.cjs       # necesita Playwright
```

## Decisiones aprobadas
- 2.5D. La lógica no depende del dibujo, así que el arte se puede cambiar sin tocar las reglas.
- Tsuki: bob lavanda. Yami: cabello largo cobrizo. Ojos verdes; orejas y cola del color del cabello, con detalles oscuros.
- Tsuki y Yami son adultas independientes, sin parentesco con Otoosan, más ágiles y fuertes que él (`NEKO` en `config.js`).
- Máximo 7 hijas. Dormir nunca genera descendencia; solo el evento familiar explícito.
- Mecánicas al estilo Family Time y Stardew Valley con la vista 2.5D. Cada momento del día la familia pide algo: agua, comida o camas.
- Consecuencias suaves: si las descuidas baja el cariño y dejan de ayudar (`HELP_BOND`), pero nadie muere.
- Terreno: a menos de 6 cuadros de una construcción no quedan tocones ni rebrotan árboles (`CAMP_REACH`); más lejos rebrotan en unos días (`REGROW`). Construir limpia un cuadro alrededor.
- Familia sin menús: se toca a cada quien y sale su tarjeta, con el juego andando. Solo las hijas cambian de nombre.
- Romance opcional entre adultos con fundido a negro, sin contenido sexual. Va en la fase de familia.

## Estado
Fases A (estabilización) y B (mundo natural) terminadas. Fase C (personajes): gemelas e hijas con sus vistas y su caminata; faltan las poses de sentarse, dormir y trabajar, y la hoja definitiva de Otoosan. El evento familiar es provisional.
El bosque es siempre el mismo (azar repetible); la partida solo guarda los recursos que cambiaron. Si cambia la generación, hay que subir `VERSION` y migrar.
Campamento: pedidos, ciclo de día y noche, planos (piso, camas, almacén, pozo, fogata, refugio), troncos y acarreo en familia.
Falta: arte de construcción y poses, huerto, pesca, cocina y animales, romance y crecimiento de las hijas.
