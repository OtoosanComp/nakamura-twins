# Family Time Nakamura

Juego privado para Android: HTML + JavaScript + Canvas 2D, sin librerías ni conexión.

- `index.html`: el juego completo en un solo archivo. **Se genera; no se edita a mano.**
- `src/`: código, en este orden de dependencias:
  - Reglas, sin nada de pantalla: `config.js` (equilibrio y catálogo de construcciones), `land.js` (forma del terreno: ríos, lagos, vados, senderos y lugares, el clásico o uno al azar), `world.js` (bosque, colisiones, paredes y rutas del terreno abierto), `camp.js` (momentos del día, pedidos, planos, troncos y tareas), `build.js` (piezas, cuartos de un trazo, quitar, mover y deshacer), `farm.js` (huerto, cocina, pesca, animales y metas), `state.js` (guardado y mudanza), `phone.js` (lo que solo da la app: archivo propio, temperatura; el código de la partida y el informe de prueba), `names.js` (nombres y teclado), `talk.js` (qué dice cada quien y cuándo), `bond.js` (cariño, juego con la pluma y mimos), `duo.js` (abrazo, caricia en la cabeza, beso, baile y cepillado), `swim.js` (nadar en el lago), `doors.js` (puertas que abren y cierran), `tasks.js` (encargos), `calendar.js` (año, estaciones, fiestas y cumpleaños), `trader.js` (Niji: su visita, su balsa y los trueques), `finds.js` (lo que hacen los objetos de sus viajes), `sim.js` (necesidades y autonomía).
  - Pantalla: `scenery.js` (adornos), `plan.js` (dibujo del modo construir), `render.js` (dibujo y cámara), `builder.js` (controles del modo construir), `sound.js` (qué suena y qué tan fuerte), `main.js` (interfaz y bucle), `plantilla.html`.
- Arte ya recortado. Se genera con los programas de `arte/`; si llega una hoja nueva, se vuelve a correr el suyo:
  - `src/atlas.js`: bosque, con `arte/recortar.py`.
  - `src/cast.js`: gemelas, hijas, Otoosan y Niji, con `arte/personajes.py`.
  - `src/kit.js`: construcciones, objetos, animales, caminos, muelle y balsa, con `arte/piezas.py` (después de `recortar.py`: el árbol de estrellas sale de un roble del bosque).
  - `src/seasons.js`: el paisaje de cada estación, con `arte/estaciones.py`. Una lámina por estación; una pieza con el mismo nombre que otra del bosque o de las construcciones la sustituye mientras dura. Solo se abre la de la estación en curso (`wear` en `main.js`, `dress` en `render.js`).
  - `src/clockart.js`: carátula y manecilla del reloj, con `arte/reloj.py`.
- Sonidos: `src/sonidos.js`, con `arte/sonidos.py`. Las tomas se generaron en ElevenLabs y no están en el repositorio. Ahí mismo se cambia qué toma se usa (`FX` y `LOOPS`); el volumen de cada una está en `LEVEL`, en `sound.js`.
- Voces y música: `src/voces.js` y `src/musica.js`, con `arte/voces.py`. También son tomas de ElevenLabs que no están en el repositorio. Los textos y el momento de cada línea están en `talk.js` (`PHRASES`, `SOUNDS_LIKE`, `SAY`).
- `android/`: la app. `Juego.java` abre el mismo `index.html` a pantalla completa y sin permiso de Internet; `armar.sh` arma el APK sin Gradle. La clave de firma **nunca** va en el repositorio: hay que guardarla aparte y usar siempre la misma, o el teléfono pedirá desinstalar (y se pierde la partida).
- `original/`: prototipo 0.2 sin modificar.

```
node juego/construir.mjs                              # genera index.html
node --test juego/pruebas/*.test.js                   # reglas: unos 10 segundos
node juego/pruebas/navegador.cjs [capturas] [nombre]  # pantalla: necesita Playwright
ANDROID_HOME=… CLAVE=… CLAVE_PASE=… juego/android/armar.sh salida.apk 0.17 18   # el APK, después de construir.mjs
```

## Decisiones aprobadas
- 2.5D. La lógica no depende del dibujo, así que el arte se puede cambiar sin tocar las reglas.
- Horizontal como vista principal: si el teléfono está en vertical, el juego se gira por dentro. El vertical se elige en Ajustes.
- Cámara cercana en vez de primera persona (`ZOOM` en `render.js`): botón de lupa o pellizco.
- Tsuki: bob lavanda. Yami: cabello largo cobrizo. Ojos verdes; orejas y cola del color del cabello, con detalles oscuros.
- Tsuki y Yami son adultas independientes, sin parentesco con Otoosan, más ágiles y fuertes que él (`NEKO` en `config.js`).
- Máximo 7 hijas. Dormir nunca genera descendencia: una hija llega solo si se elige, dos veces, durante los mimos, con 80 de cariño (`CHILD_BOND`). Tiene una sola mamá: si están las dos, se elige quién. No hay menú para eso.
- Mimos en la cama grande, con Tsuki, con Yami o con las dos: tapados, con corazones, «nya~» y fundido a negro. Solo entre adultos, sin contenido sexual y sin minijuego. De la hoja de la cama no se usan los cuadros de la manta que se mueve. Cada una puede decir que no; no es momento si una hija duerme en el cuarto, y mientras duran nadie más entra (`keepOut` en `bond.js`).
- Dar cariño cansa y da hambre y sed (`EFFORT`): poco un abrazo, bastante los mimos y casi el doble con las dos. Sin fuerzas solo quedan los abrazos.
- A veces un abrazo termina en una caricia en la cabeza (`PAT_ODDS`). Cuenta como el mismo abrazo.
- Hijas en dos etapas, niña y joven (`GROW_DAYS`), sin bebés ni cunas: las cunas guardadas se vuelven camitas. Cada una nace con una forma de ser distinta (`NATURES`): qué atención prefiere, qué quehaceres busca y qué tan lejos juega. Ya jóvenes siguen siendo hijas: ayudan más, pero nunca entran en el romance (`isChild`).
- Nadar es solo para los tres adultos y solo donde el agua es ancha (`byLake`). El traje de baño se usa ahí y se cambian al alejarse. Las hijas juegan en la orilla con su ropa de siempre.
- Las pisadas suenan según el suelo (`groundSound`): pasto, sendero, piedra, arena o tablas.
- El cariño sube con la atención del día: abrazo, jugar con la pluma de la caña y pescado fresco (`CARE`). Cada vez da menos en el mismo día; con las tres hay premio.
- Los nombres se escriben con un teclado propio: el del teléfono obligaba a girar la pantalla.
- Mecánicas al estilo Family Time y Stardew Valley con la vista 2.5D. Cada momento del día la familia pide algo: agua, comida o camas.
- Consecuencias suaves: si las descuidas baja el cariño y dejan de ayudar (`HELP_BOND`), pero nadie muere.
- Terreno: a menos de 6 cuadros de una construcción no quedan tocones ni rebrotan árboles (`CAMP_REACH`); más lejos rebrotan en unos días (`REGROW`). Construir limpia un cuadro alrededor.
- Casas por piezas: piso en las losetas; paredes, ventanas, entradas y cercas en las orillas; techo encima. Al entrar se abre toda la casa: se quitan los techos y se bajan las paredes de enfrente de todos los cuartos pegados (`house.js`); si otra casa tapa a Otoosan, se aclara. Nada se alcanza a través de una pared (`walled` en `world.js`).
- Modo construir visto desde arriba, con la cuadrícula derecha y el mundo en pausa: un cuarto o corral completo de un trazo, piezas que se acomodan solas, quitar tocando o arrastrando, mover y deshacer. Todo debe acertar a la primera con el dedo.
- Terreno nuevo al azar (`randomLand`): 240 × 240, 2,5 veces más ancho que el clásico, con dos lagos grandes sobre el río, una laguna, una poza, al menos tres vados y el campamento en una zona distinta cada vez. Todo lugar con nombre se puede alcanzar caminando. Las partidas de la 0.11 o antes siguen en el terreno clásico (`CLASSIC`), idéntico.
- Cambiar de terreno nunca borra: la partida de antes queda aparte (`ftn_save_past`, una sola) y se puede volver. Al mudarse van la familia, la mochila, los animales mansos, los días y las metas; lo construido vuelve como materiales.
- La app y la página guardan por separado. La partida se pasa con un código de texto (`FTN1-…`), sin Internet.
- El informe de prueba solo se copia a mano: nada se envía solo.
- Senderos rectos de dos losetas de ancho sobre la cuadrícula. Donde pasaban los de la 0.8 tampoco hay árboles, para que en partidas guardadas no aparezca ninguno encima de lo construido.
- Sonido: empieza con el primer toque y se detiene al salir. Las reglas dejan avisos en `s.cues` (`cue()` en `camp.js`); si el navegador no puede sonar, el juego sigue igual.
- Voces: casi siempre onomatopeyas y palabras sueltas, a veces una frase (se apagan en Ajustes). Hablan de una en una. Solo las hijas dicen «papá» y «mamá»; las gemelas no. Con las voces apagadas vuelven los maullidos de antes.
- Una canción por momento del día: mañana, mediodía, tarde y noche (`songAt` en `sound.js`). Baja cuando alguien habla.
- Abrazo y baile con cualquiera; beso solo con Tsuki o Yami, con 60 de cariño (`KISS_BOND`) y si ella quiere. El beso tiene sus tiempos (`KISS` en `duo.js`): mano en la mejilla, se acercan, ojos cerrados, corazón y se separan. Al caminar se sueltan.
- Cepillar el cabello es solo con Tsuki o Yami: cuenta como cariño del día y les da algo de energía.
- Encargos (`TASKS`, `tasks.js`): se le pide a cada quien desde su tarjeta. Dan unas vueltas, avisan al terminar y se olvidan al dormir; no se guardan. Una niña no tala, no pica ni caza. Pueden decir que no (molestas, cansadas, dormidas), y su sed, su hambre y su sueño van primero.
- Niji, la mercader (`TRADER`, `TRADES`, `trader.js`): adulta, sin romance con nadie. Viene **una vez por semana** (`TRADER.every`), de viernes a domingo. Sube por el río en su balsa y se amarra en el puerto del lago grande (`findDock`, `raftRoute` en `world.js`). Solo se cambia con la balsa amarrada y ella adentro (`shopOpen`): en la mañana y en la tarde. A mediodía y al anochecer sale a pasear por el lago. Es trueque, sin dinero ni deudas. Dónde está la balsa y qué hace ella sale del reloj, así que no se guarda.
- Los viajes de Niji (⚠️ **¡arruina la sorpresa!** si solo quieres jugar, no abras `FINDS` en `config.js`, `finds.js` ni `pruebas/hallazgos.test.js`): veinte objetos envueltos que no se pueden fabricar, cinco por estación y cinco que también servirán en la mina. En cada visita trae hasta cuatro paquetes cerrados, casi todos de la estación en que estamos. Al abrir uno queda en **Mochila → De viaje**. No se cuenta qué son en los avisos de cambios ni en los mensajes de git.
- Tesoros (`TREASURES`): uno por año (`trader.prized`), caro. Niji solo lo enseña si se platica con ella mientras pasea. La semilla de estrella crece en un árbol que brilla de noche, da cariño cada mañana y espanta al zorro. Las lágrimas de luna son solo para Tsuki y Yami, y su cariño ya no baja de `MOON_BOND`.
- El puerto no cambia la forma del terreno: solo quita los árboles que estorban. En partidas de antes de la 0.15, lo construido justo ahí vuelve a la mochila como materiales, con aviso.
- Calendario (`calendar.js`): cuatro estaciones de siete días (`SEASON_DAYS`), 28 días por año. Cada estación tiene una fiesta que cambia algo de verdad (`FESTIVALS`) y termina con luna llena. También están el cumpleaños de Tsuki y Yami, los de las hijas y la visita de Niji. Se abre tocando el reloj.
- Cultivos por estación (`SEASONS`): el huerto da verduras y lo de la temporada. En invierno solo verduras.
- Recetas: las `secret` las enseña Niji y se aprenden una vez; las `own` solo las cocina el jugador, para que la familia no gaste lo especial.
- Regalos (`GIFTS`): bufanda, cascabel, listón, pez de juguete, bola de estambre y ramo, para cualquiera de la familia.
- Estaciones a la vista: cambian árboles, arbustos, flores, suelo, senderos y objetos del campamento. Los colores del suelo están en `LAND`, en `render.js`.
- Clima (`weather.js`, `WEATHER`): sale de una cuenta con el terreno y el día, así que no se guarda nada. Llueve en primavera, verano y otoño, y nieva en invierno; las fiestas y el primer día son despejados. La lluvia moja los senderos, riega el huerto y ayuda a pescar. Nunca castiga. El calendario dice el clima de hoy y de mañana. El sonido de la lluvia se fabrica en `sound.js`, sin grabación.
- Tamaños (`SIZES`, `sizeOf`): árboles y piedras dan de 1 a 5 según lo grandes que se ven. El tamaño sale de su posición: no se guarda.
- Troncos: dos hijas por cada uno, siempre; una sola no lo levanta. Tsuki y Yami llevan hasta tres sin cansarse. Otoosan también carga tres, pero cada uno lo hace más lento (`LOG_PACE`).
- Banca (`bench.js`): dos lugares. Otoosan descansa, alguien de la familia se sienta a su lado y sube el cariño. También se sientan solas.
- Reloj: la manecilla marca el momento del día, y la carátula, la estación y el día de la semana. El primer año es el 0. Al tocarlo se abre el calendario.
- Botón junto al objeto (`floatMark` en `main.js`): hace lo mismo que el botón grande. Se apaga en Ajustes.
- Se estiran como gatas (`STRETCH`, acto `stretch`): Tsuki y Yami al despertar, al salir del lago y a ratos, siempre con su ropa de bosque; si traen traje de baño, primero se cambian. Niji bosteza y se estira sentada junto al lago. Las hijas no.
- De las hojas de poses de gato se usan las sentadas, las dormidas, el estiramiento de rodillas y el saludo de Niji. Las sugerentes y la hoja en traje de baño no se usan.
- Para después, por aprobar: la mina, con una mazmorra de diez niveles (hoja recibida y guardada), enemigos y armas. No convencieron: las flores y sentarse junto a la fogata.
- Comida (`FOOD`): cada cosa llena distinto. Bayas 10, verduras 18, leche 30, sopa 45, pescado asado 65, carne asada 85. Con poca hambre se elige lo sencillo, y en la comida del día, lo más rico.
- Caminos construidos: la orilla de pasto es la de los senderos (pieza `fringe`), con piedras sueltas y tierra donde topan con uno.
- A veces llegan gemelas (`TWIN_ODDS`), sin pasar de siete.
- Las puertas se abren solas para la familia y detienen a los animales sueltos.
- Familia sin menús: se toca a cada quien y sale su tarjeta, con el juego andando. Solo las hijas cambian de nombre.

## Estado
Fases A (estabilización) y B (mundo natural) terminadas.
Campamento: pedidos, día y noche, planos, troncos y acarreo en familia. Granja: huerto, cocina, pesca, animales de corral y del bosque, y metas.
Fase C (personajes): Otoosan completo. Tsuki, Yami y las hijas con sus poses de trabajo, descanso y juego. Las jóvenes usan los dibujos de niña, un poco más altas.
Familia: nombres, cariño diario, juego, mimos y llegada de las hijas. Voces, música, puertas, gemelas al nacer, cariño de dos, crecimiento, personalidad y nado. Encargos, cepillado, Niji y su balsa, tesoros y calendario. Falta: arte de poses en pareja y arte propio de las jóvenes. El árbol de estrellas y su semilla son dibujos propios, hechos a partir de un roble del bosque. Hojas recibidas y sin usar todavía: puentes, mantequilla, crema y tela.
El terreno sale siempre igual de la misma semilla (`world: { seed, size }`); la partida solo guarda eso y los recursos que cambiaron. Si cambia la generación en `land.js` o `world.js`, hay que subir `VERSION` y migrar: `terreno.test.js` compara la huella del clásico.
