# Family Time Nakamura

Juego privado para Android: HTML + JavaScript + Canvas 2D, sin librerías ni conexión.

- `index.html`: el juego completo en un solo archivo. **Se genera; no se edita a mano.**
- `src/`: código, en este orden de dependencias:
  - `config.js` (equilibrio y catálogo de construcciones), `world.js` (mapa, colisiones, paredes y rutas), `camp.js` (momentos del día, pedidos, planos, troncos y tareas), `farm.js` (huerto, cocina, pesca, animales y metas), `state.js` (guardado), `sim.js` (reglas y autonomía).
  - `scenery.js` (adornos), `render.js` (dibujo y cámara), `main.js` (interfaz y bucle), `plantilla.html`.
- Arte ya recortado. Se genera con los programas de `arte/`; si llega una hoja nueva, se vuelve a correr el suyo:
  - `src/atlas.js`: bosque, con `arte/recortar.py`.
  - `src/cast.js`: gemelas, hijas y Otoosan, con `arte/personajes.py`.
  - `src/kit.js`: construcciones, objetos, animales y caminos, con `arte/piezas.py`.
- `original/`: prototipo 0.2 sin modificar.

```
node juego/construir.mjs                              # genera index.html
node --test juego/pruebas/*.test.js                   # reglas: unos 10 segundos
node juego/pruebas/navegador.cjs [capturas] [nombre]  # pantalla: necesita Playwright
```

## Decisiones aprobadas
- 2.5D. La lógica no depende del dibujo, así que el arte se puede cambiar sin tocar las reglas.
- Horizontal como vista principal: si el teléfono está en vertical, el juego se gira por dentro. El vertical se elige en Ajustes.
- Cámara cercana en vez de primera persona (`ZOOM` en `render.js`): botón de lupa o pellizco.
- Tsuki: bob lavanda. Yami: cabello largo cobrizo. Ojos verdes; orejas y cola del color del cabello, con detalles oscuros.
- Tsuki y Yami son adultas independientes, sin parentesco con Otoosan, más ágiles y fuertes que él (`NEKO` en `config.js`).
- Máximo 7 hijas. Dormir nunca genera descendencia; solo el evento familiar explícito.
- Mecánicas al estilo Family Time y Stardew Valley con la vista 2.5D. Cada momento del día la familia pide algo: agua, comida o camas.
- Consecuencias suaves: si las descuidas baja el cariño y dejan de ayudar (`HELP_BOND`), pero nadie muere.
- Terreno: a menos de 6 cuadros de una construcción no quedan tocones ni rebrotan árboles (`CAMP_REACH`); más lejos rebrotan en unos días (`REGROW`). Construir limpia un cuadro alrededor.
- Casas por piezas: piso en las losetas; paredes, ventanas, entradas y cercas en las orillas; techo encima. Al entrar se quitan el techo y las paredes de enfrente. Nada se alcanza a través de una pared (`walled` en `world.js`).
- Al quitar se elige lo que se ve bajo el dedo, no lo que está escondido detrás (`buildUnder` en `render.js`).
- Familia sin menús: se toca a cada quien y sale su tarjeta, con el juego andando. Solo las hijas cambian de nombre.
- Romance opcional entre adultos con fundido a negro, sin contenido sexual. Va en la fase de familia.

## Estado
Fases A (estabilización) y B (mundo natural) terminadas.
Campamento: pedidos, día y noche, planos, troncos y acarreo en familia. Granja: huerto, cocina, pesca, animales de corral y del bosque, y metas.
Fase C (personajes): Otoosan completo. A las gemelas les faltan las poses de trabajo (brazos al frente, martillar, agacharse, sentarse, dormir y saludar) y a las hijas las suyas (brazos al frente, sentarse, dormir, saltar, beber y comer).
El evento familiar es provisional. Falta: romance, crecimiento y personalidad de las hijas.
El bosque es siempre el mismo (azar repetible); la partida solo guarda los recursos que cambiaron. Si cambia la generación, hay que subir `VERSION` y migrar.
