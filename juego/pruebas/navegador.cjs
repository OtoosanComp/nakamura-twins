// Prueba del index.html final en un Android emulado. Necesita Playwright. Uso: node pruebas/navegador.cjs [carpeta-de-capturas]
const { chromium, devices } = require('playwright'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8'), out = process.argv[2], URL_ = 'http://juego.test/';
const phone = { ...devices['Pixel 7'], viewport: { width: 393, height: 852 }, deviceScaleFactor: 2.75 }; // en vertical: el juego se gira solo por dentro
const wide = { ...phone, viewport: { width: 852, height: 393 } };
(async () => {
  const browser = await chromium.launch(), only = process.argv[3]; // opcional: solo las pruebas cuyo nombre contenga este texto
  const opener = mine => async (opts = phone, save) => { // cada prueba cierra lo que abrió, para no frenar a las demás
    const c = await browser.newContext(opts), p = await c.newPage(); mine.push(c); p.setDefaultTimeout(15000); p.errors = [];
    p.on('pageerror', e => p.errors.push(e.message)); p.on('console', m => m.type() === 'error' && p.errors.push(m.text()));
    await p.route('**/*', r => (r.request().url() === URL_ ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: html }) : r.fulfill({ status: 204 })));
    if (save) await p.addInitScript(v => { if (!sessionStorage.ok) { sessionStorage.ok = 1; localStorage.setItem('ftn_save', v); } }, save);
    await p.goto(URL_); await p.waitForSelector('#toast.show'); await p.waitForTimeout(300); return p;
  };
  const shot = (p, n) => (out ? p.screenshot({ path: path.join(out, n + '.png') }) : null);
  const S = (p, f, a) => p.evaluate(f, a);
  const spot = (p, x, y) => S(p, ([x, y]) => FTN.screen(x, y), [x, y]); // punto del mundo -> dónde tocar
  async function drag(p, ...points) { // arrastra el dedo por varios puntos del mundo
    const q = []; for (const [x, y] of points) q.push(await spot(p, x, y));
    await p.mouse.move(q[0].x, q[0].y); await p.mouse.down(); for (const to of q.slice(1)) await p.mouse.move(to.x, to.y, { steps: 14 }); await p.mouse.up();
  }
  const clear = p => S(p, () => { const s = FTN.state; for (const r of s.resources) if (Math.hypot(r.x - 48, r.y - 48) < 12) r.amount = r.type === 'tree' ? 0 : -1; s.animals = []; }); // un claro sin estorbos
  // Modo construir: entrar, elegir una pieza y tocar un punto del mundo.
  const build = async p => { await p.tap('#craft'); await p.waitForFunction(() => FTN.builder.ready); await p.waitForTimeout(100); };
  const tool = async (p, group, name) => { await p.locator('#bcats button', { hasText: group }).tap(); if (name) await p.locator('#bitems button', { hasText: new RegExp(`^\\s*${name}$`) }).tap(); await p.waitForTimeout(60); };
  const poke = async (p, x, y) => { const q = await spot(p, x, y); await p.mouse.click(q.x, q.y); await p.waitForTimeout(80); return p.textContent('#binfo'); };
  const see = (p, x, y) => S(p, ([x, y]) => { Object.assign(FTN.builder.look(), { x, y }); FTN.builder.redraw(); }, [x, y]); // lleva la vista a un punto, como con el joystick
  const done = async p => { await p.tap('#bdone'); await p.waitForFunction(() => !FTN.builder.on); };
  const count = (p, type) => S(p, type => FTN.state.structures.filter(b => b.type === type).length, type);
  const overlap = (p, names = ['needs', 'clock', 'inventory', 'joy', 'action', 'action2', 'eat', 'drink', 'craft', 'family', 'bag', 'zoom', 'sleep', 'settings', 'card', 'hint']) => p.evaluate(names => {
    const ids = names.filter(i => document.getElementById(i).offsetWidth), r = ids.map(i => document.getElementById(i).getBoundingClientRect()), bad = [];
    r.forEach((a, i) => { if (a.left < 0 || a.top < 0 || a.right > innerWidth || a.bottom > innerHeight) bad.push(ids[i] + ' fuera');
      r.slice(i + 1).forEach((b, j) => { if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) bad.push(ids[i] + '/' + ids[i + 1 + j]); }); });
    return bad;
  }, names);
  const cut = p => p.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.offsetWidth && (b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1)).map(b => b.textContent.trim())); // letreros que no caben en su botón
  const tests = {
    async 'el bosque se ve en todos los rincones del mapa'(open) {
      const p = await open();
      for (const [n, x, y] of [['cascada', 22, 21.5], ['roble', 79, 22.5], ['lago', 84, 71.5], ['vado', 53.5, 59], ['borde', 2, 60], ['esquina', 94, 94], ['pinos', 24, 60]]) {
        await S(p, `(() => { const a = FTN.state.player; a.x = ${x}; a.y = ${y}; })()`); await p.waitForTimeout(700); await shot(p, 'z_' + n);
      }
      assert.deepEqual(p.errors, []);
    },
    async 'arranca y el joystick mueve, con el teléfono en horizontal y en vertical'(open) {
      for (const [opts, up] of [[phone, [62, 0]], [wide, [0, -62]]]) { // en vertical el juego está girado: su «arriba» es la derecha del teléfono
        const p = await open(opts); await shot(p, 'inicio' + opts.viewport.width); assert.equal(await S(p, () => FTN.turned), opts === phone);
        const m = await S(p, () => FTN.state.minute), a = await S(p, () => ({ ...FTN.state.player })), b = await p.locator('#joy').boundingBox();
        await p.mouse.move(b.x + 62, b.y + 62); await p.mouse.down(); await p.mouse.move(b.x + 62 + up[0], b.y + 62 + up[1]); await p.waitForTimeout(500); await p.mouse.up();
        const z = await S(p, () => ({ ...FTN.state.player }));
        assert.ok(await S(p, () => FTN.state.minute) > m); assert.ok(z.x < a.x - 0.5 && z.y < a.y - 0.5 && Math.abs((a.x - z.x) - (a.y - z.y)) < 0.4, 'arriba = arriba en el juego');
        await p.waitForTimeout(200); const q = await S(p, () => FTN.state.player.x); await p.waitForTimeout(200); assert.equal(await S(p, () => FTN.state.player.x), q, 'se detiene al soltar');
        assert.deepEqual(p.errors, []);
      }
    },
    async 'cámara cercana, pellizco y vista vertical, y se recuerdan'(open) {
      const p = await open(), size = () => S(p, () => { const a = FTN.screen(48, 48), b = FTN.screen(50, 46); return Math.hypot(a.x - b.x, a.y - b.y); }), far = await size();
      await p.tap('#zoom'); await p.waitForTimeout(900); assert.ok(Math.abs(await size() / far - 1.7) < 0.03); await shot(p, 'cerca');
      const c = await S(p, () => { const s = FTN.state.player; return FTN.screen(s.x, s.y); }); assert.ok(Math.abs(c.y - 426) < 3 && Math.abs(c.x - 196) < 50, 'Otoosan sigue al centro');
      await S(p, () => { const w = document.getElementById('world'), e = (type, id, x, y) => w.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: y, bubbles: true })); e('pointerdown', 90, 150, 400); e('pointerdown', 91, 250, 400); e('pointermove', 91, 210, 400); e('pointerup', 90, 150, 400); e('pointerup', 91, 210, 400); });
      await p.waitForTimeout(900); assert.ok(Math.abs(await size() / far - 1.02) < 0.05, 'juntar los dedos aleja'); await p.tap('#zoom'); await p.waitForTimeout(100);
      await p.tap('#settings'); await p.tap('#mb >> text=Vertical'); await p.tap('#close'); await p.waitForTimeout(300); assert.equal(await S(p, () => FTN.turned), false); await shot(p, 'vertical');
      await p.reload(); await p.waitForSelector('#toast.show'); assert.equal(await S(p, () => FTN.turned), false); assert.ok(Math.abs(await S(p, () => FTN.state.settings.zoom) - 1.7) < 0.03 || await S(p, () => FTN.state.settings.zoom) === 1); assert.deepEqual(p.errors, []);
    },
    async 'todos los botones, menús y el estado familiar'(open) {
      const p = await open(); await S(p, () => { const s = FTN.state, t = s.resources.find(r => r.type === 'tree' && Math.hypot(r.x - 48, r.y - 48) < 11); s.resources.forEach(r => { if (r !== t && Math.hypot(r.x - t.x, r.y - t.y) < 3.5) r.amount = 0; }); s.animals = []; s.player.x = t.x + 1; s.player.y = t.y; s.inventory.wood = 20; s.inventory.stone = 20; s.inventory.fiber = 20; s.inventory.water = 5; });
      await p.waitForTimeout(500); assert.match(await p.textContent('#action'), /Talar/); for (let i = 0; i < 3 && /Talar/.test(await p.textContent('#action')); i++) await p.tap('#action'); assert.ok(await S(p, () => FTN.state.items.length + FTN.state.twins.filter(c => c.carry).length) > 0, 'el árbol deja troncos');
      for (const id of ['eat', 'drink']) await p.tap('#' + id);
      await p.tap('#bag'); await p.tap('#tabs >> text=Hacer cosas'); await p.locator('#mb button', { has: p.locator('b:text-is("Cuerda")') }).tap(); assert.equal(await S(p, () => FTN.state.inventory.rope), 1);
      await p.tap('#tabs >> text=Lo que tengo'); assert.ok(await p.isVisible('#mb >> text=Cuerda: 1')); await p.tap('#close');
      await S(p, () => { const raw = JSON.parse(FTN.serialize(FTN.state)); raw.children = Array.from({ length: 7 }, (_, i) => ({ name: 'Niña ' + i, hair: i % 2 ? 'copper' : 'lavender', x: 46 + i, y: 50 })); FTN.state = FTN.normalize(raw); }); assert.equal(await S(p, () => FTN.state.children.length), 7);
      await p.waitForTimeout(2500); await shot(p, 'siete');
      await p.tap('#settings'); assert.equal(await p.locator('#mb >> text=/evento familiar/i').count(), 0, 'las hijas ya no salen de un menú'); await p.tap('text=Mostrar 3 hijas'); await p.tap('text=Calidad baja'); await p.tap('text=Mostrar medidor'); await shot(p, 'ajustes'); await p.tap('#close');
      await p.tap('#clock'); assert.ok(await p.isVisible('#map')); assert.equal(await p.locator('#mb li').count(), 13); await shot(p, 'mapa'); await p.tap('#close');
      await p.tap('#sleep'); await p.tap('#mb >> text=Dormir hasta'); await p.waitForFunction(() => FTN.state.day === 2 && !document.querySelector('#night.show')); assert.equal(await S(p, () => FTN.state.children.length), 7);
      assert.deepEqual(p.errors, []);
    },
    async 'construir se ve derecho: un cuarto de un trazo, muebles, y la familia lo levanta'(open) {
      const p = await open(); await clear(p); await S(p, () => { const s = FTN.state; Object.assign(s.inventory, { wood: 300, fiber: 60 }); Object.assign(s.player, { x: 49.5, y: 50 }); }); await p.waitForTimeout(700); await build(p); await see(p, 51, 46.5);
      const m = await S(p, () => FTN.state.minute), [a, b, c] = await S(p, () => [[48, 46], [49, 46], [48, 47]].map(([x, y]) => FTN.builder.screen(x, y))); assert.ok(Math.abs(a.y - b.y) < 1e-6 && Math.abs(a.x - c.x) < 1e-6 && Math.abs((b.x - a.x) - (c.y - a.y)) < 1e-6, 'la cuadrícula queda derecha y cuadrada');
      await drag(p, [49.4, 44.4], [52.6, 47.6]); assert.match(await p.textContent('#binfo'), /4 × 4/); const sides = await count(p, 'wall') + await count(p, 'window'), windows = await count(p, 'window'); assert.deepEqual([await count(p, 'floor'), sides, await count(p, 'door')], [16, 15, 1]); await shot(p, 'planos');
      await tool(p, 'Casa', 'Techo'); await poke(p, 51, 46); assert.equal(await count(p, 'roof'), 4); await tool(p, 'Muebles', 'Cama grande'); assert.match(await poke(p, 50, 45), /Cama grande/); assert.equal(await count(p, 'bed'), 1); const wall = await S(p, () => { const b = FTN.state.structures.find(b => b.type === 'wall' && b.x === 49); return [b.x + 0.1, b.y]; }); await tool(p, 'Casa', 'Ventana'); await poke(p, ...wall); assert.deepEqual([await count(p, 'window'), await count(p, 'wall')], [windows + 1, 14 - windows], 'la ventana cambia la pared que tocas');
      assert.equal(await S(p, () => FTN.state.minute), m, 'el mundo espera mientras construyes'); await done(p); assert.match(await p.textContent('#toast'), /familia empieza a construir/);
      const time = await S(p, () => { let t = 0; while (t < 300 && FTN.state.structures.some(b => b.plan)) { for (let i = 0; i < 20; i++) FTN.tick({ x: 0, y: 0 }, 0.05); t++; } return t; }); assert.ok(time < 300, 'Tsuki y Yami la terminan solas'); // se adelanta el reloj
      assert.ok(await S(p, () => FTN.state.goals.includes('house'))); await shot(p, 'casa'); const door = await S(p, () => { const d = FTN.state.structures.find(b => b.type === 'door'); return [d.x, d.y]; }); assert.equal(door[1], 48, 'la entrada, al frente');
      await S(p, () => { FTN.state.twins.forEach((c, i) => Object.assign(c, { x: 44 - i, y: 52, route: null, act: { kind: 'observe', x: 44, y: 52, reach: 9, time: 99 } })); Object.assign(FTN.state.player, { x: 50, y: 43.6 }); }); await p.waitForTimeout(700); assert.doesNotMatch(await p.textContent('#action'), /Acostarse/, 'no se entra a la cama desde afuera'); await shot(p, 'casa-detras');
      await S(p, () => Object.assign(FTN.state.player, { x: 51.5, y: 45.6 })); await p.waitForTimeout(700); assert.match(await p.textContent('#action'), /Acostarse/); assert.match(await p.textContent('#action2'), /Mimos/); await shot(p, 'casa-dentro'); assert.deepEqual(p.errors, []);
    },
    async 'huerto, cocina, pesca y animales con los botones'(open) {
      const p = await open(); await clear(p); const inv = k => S(p, k => FTN.state.inventory[k], k), go = async (x, y) => { await S(p, ([x, y]) => Object.assign(FTN.state.player, { x, y, moving: false }), [x, y]); await p.waitForTimeout(700); }, does = async text => { assert.match(await p.textContent('#action'), text); await p.tap('#action'); await p.waitForTimeout(80); };
      await S(p, () => { const s = FTN.state; s.structures.push({ type: 'garden', x: 47, y: 47 }, { type: 'fire', x: 51.5, y: 47.5 }); Object.assign(s.inventory, { seeds: 2, water: 5, fish: 2, rod: 1, berries: 5, wood: 0 }); for (const c of s.twins) Object.assign(c, { x: 56, y: 40, bond: 5, act: { kind: 'observe', x: 56, y: 40, reach: 9, time: 999 } }); });
      await go(47, 48.5); await does(/Sembrar/); await does(/Regar/); assert.equal(await S(p, () => FTN.state.structures[0].crop.wet), true); await S(p, () => { FTN.state.structures[0].crop = { g: 2, wet: false }; }); await p.waitForTimeout(500); await shot(p, 'huerto'); await does(/Cosechar/); assert.equal(await inv('veg'), 6);
      await go(51.5, 49); await does(/Cocinar/); await p.tap('#mb >> text=Pescado asado'); await p.tap('#mb >> text=Pescado asado'); assert.equal(await inv('grill'), 2); assert.ok(await p.isDisabled('#mb button >> nth=0')); await shot(p, 'cocina'); await p.tap('#close');
      await go(53.5, 58.8); await does(/Pescar/); await p.waitForTimeout(400); await shot(p, 'pesca'); await S(p, () => { const f = FTN.state.player.fishing; f.t = f.bite; }); await p.waitForTimeout(150); await does(/Jala/); assert.ok(await inv('fish') >= 1);
      await S(p, () => { FTN.state.animals.push({ id: 1, kind: 'chicken', x: 46, y: 51, beast: true, home: { x: 46, y: 51 }, trust: 0, tame: false, follow: false, days: 0, ready: false, wait: 99 }); }); await go(46.8, 51.4);
      for (let i = 0; i < 3; i++) await does(/Alimentar/); assert.equal(await S(p, () => FTN.state.animals[0].tame), true); await p.waitForTimeout(500); await does(/Quedarse/); assert.equal(await S(p, () => FTN.state.animals[0].follow), false);
      await S(p, () => { FTN.state.animals[0].ready = true; }); await p.waitForTimeout(500); await shot(p, 'gallina'); await does(/huevo/i); assert.equal(await inv('egg'), 1);
      assert.deepEqual(await S(p, () => ['farm', 'fire', 'pond', 'pet'].filter(g => !FTN.state.goals.includes(g))), [], 'cumple las metas'); assert.deepEqual(p.errors, []);
    },
    async 'atender a la familia sin menús, ponerle nombre y dormir en la cama'(open) {
      const p = await open(), still = () => S(p, () => { const s = FTN.state, [t, y] = s.twins; Object.assign(s.player, { x: 48, y: 48 }); Object.assign(t, { x: 46.4, y: 48.6, act: { kind: 'observe', x: 46.4, y: 48.6, reach: 9, time: 99 }, route: null }); Object.assign(y, { x: 49.8, y: 47, act: { kind: 'observe', x: 49.8, y: 47, reach: 9, time: 99 }, route: null }); });
      await clear(p); await S(p, () => { const s = FTN.state; s.inventory.berries = 9; for (const c of s.twins) c.needs.hunger = 50; }); await still(); await p.waitForTimeout(700);
      const tap = async i => { const q = await p.evaluate(i => { const c = FTN.state.twins[i], a = FTN.screen(c.x, c.y); return FTN.turned ? { x: a.x + 40, y: a.y } : { x: a.x, y: a.y - 40 }; }, i); await p.mouse.click(q.x, q.y); };
      await tap(1); assert.equal(await p.textContent('#cname'), 'Yami'); await tap(0); assert.equal(await p.textContent('#cname'), 'Tsuki'); assert.ok(!(await p.isVisible('#rename')), 'los nombres de las gemelas no cambian');
      const m = await S(p, () => FTN.state.minute); await p.tap('#gfood'); await p.tap('#gfood'); assert.ok(await S(p, () => FTN.state.twins[0].needs.hunger) < 10); assert.equal(await S(p, () => FTN.state.inventory.berries), 7); await shot(p, 'tarjeta');
      await p.waitForTimeout(300); assert.ok(await S(p, () => FTN.state.minute) > m, 'el juego sigue mientras las atiendes'); await p.tap('#next'); assert.equal(await p.textContent('#cname'), 'Yami'); const free = await spot(p, 50.5, 44); await p.mouse.click(free.x, free.y); assert.ok(!(await p.isVisible('#card')));
      await S(p, () => { const s = FTN.state; s.minute = 1290; s.structures.push(...[[49.5, 49.5], [50.5, 49.5], [49.5, 50.5], [50.5, 50.5]].map(([x, y]) => ({ type: 'floor', x, y })), { type: 'bed', x: 50, y: 50 }); s.player.x = 50; s.player.y = 48.6; for (const c of s.twins) c.act = null; });
      await p.waitForFunction(() => FTN.state.twins.every(c => c.act?.kind === 'sleep' && c.act.there)); await p.waitForTimeout(500); assert.match(await p.textContent('#action'), /Acostarse/); await p.tap('#action'); await p.waitForTimeout(900); await shot(p, 'cama');
      await p.waitForFunction(() => FTN.state.day === 2 && !document.querySelector('#night.show')); assert.equal(await S(p, () => FTN.state.player.bed), null); assert.deepEqual(p.errors, []);
    },
    async 'cariño: abrazo, pescado fresco, jugar con la pluma y cambiar un nombre'(open) {
      const p = await open(); await clear(p); await S(p, () => { const raw = JSON.parse(FTN.serialize(FTN.state)); raw.children = [{ name: 'Momo', x: 47, y: 50 }]; raw.inventory.fish = 2; FTN.state = FTN.normalize(raw); FTN.state.animals = []; const [t, y] = FTN.state.twins; for (const [c, x, yy] of [[t, 49, 47], [y, 58, 40], [FTN.state.children[0], 47, 49.6]]) Object.assign(c, { x, y: yy, bond: 60, route: null, act: { kind: 'observe', x, y: yy, reach: 9, time: 99 } }); });
      await p.waitForTimeout(500); await p.tap('#family'); assert.equal(await p.textContent('#cname'), 'Tsuki'); assert.match(await p.textContent('#ctoday'), /^Hoy: abrazo · jugar · pescado fresco$/); await p.tap('#gcare'); assert.ok(!(await p.isVisible('#card')) && await S(p, () => FTN.state.duo?.kind === 'hug')); await p.waitForFunction(() => FTN.state.duo?.step === 'on' && FTN.state.duo.t > 1); await shot(p, 'abrazo'); await p.waitForFunction(() => !FTN.state.duo); await p.tap('#family'); while (await p.textContent('#cname') !== 'Tsuki') await p.tap('#next'); assert.ok(await p.isVisible('#gkiss')); await p.tap('#gfish'); await p.waitForTimeout(250); await shot(p, 'corazones'); assert.match(await p.textContent('#ctoday'), /✓ abrazo · jugar · ✓ pescado/); assert.equal(await S(p, () => FTN.state.inventory.fish), 1); assert.ok(await S(p, () => FTN.state.fx.some(f => f.kind === 'heart') && FTN.state.fx.some(f => f.kind === 'word' || f.kind === 'say')));
      await p.tap('#gplay'); assert.ok(!(await p.isVisible('#card'))); assert.match(await p.textContent('#action2'), /Terminar/); await p.waitForTimeout(500); let there = false; for (let i = 0; i < 4 && !there; i++) { const q = await spot(p, 51, 48); await p.mouse.click(q.x, q.y); there = await S(p, () => Math.abs(FTN.state.play.toy.to.x - 51) < 0.1); } assert.ok(there, 'la pluma va a donde tocas'); /* con la vista ya quieta; si justo la atrapan, sale a otro lado */ await p.waitForTimeout(700); await shot(p, 'pluma'); await p.waitForFunction(() => FTN.state.play?.caught > 0); await p.tap('#action2'); assert.equal(await S(p, () => FTN.state.play), null); assert.ok(await S(p, () => FTN.state.twins[0].bond) >= 60 + 4 + 6 + 5 + 4, 'día completo');
      await p.tap('#family'); while (await p.textContent('#cname') !== 'Momo') await p.tap('#next'); assert.ok(!(await p.isVisible('#gkiss')) && await p.isVisible('#gdance'), 'a las hijas, abrazo y baile'); await p.tap('#rename'); assert.equal(await p.textContent('#name'), 'Momo'); assert.equal(await S(p, () => FTN.turned), true, 'la pantalla no se gira'); const key = k => p.locator('#mb button', { hasText: new RegExp(`^${k}$`) }).tap(); await key('Borrar'); for (const k of ['A', 'N', 'espacio', '´', '⌫', 'I', '´']) await key(k); assert.equal(await p.textContent('#name'), 'Aní');
      const at = await S(p, () => FTN.state.player.x); await p.keyboard.press('d'); await S(p, () => dispatchEvent(new KeyboardEvent('keydown', { key: 'ñ' }))); await p.keyboard.press('<'); await p.keyboard.press('Backspace'); assert.equal(await p.textContent('#name'), 'Aníd', 'también con el teclado de una computadora'); await key('Listo'); await p.waitForTimeout(200); assert.equal(await S(p, () => FTN.state.children[0].name), 'Aníd'); assert.equal(await S(p, () => FTN.state.player.x), at); assert.equal(await p.textContent('#cname'), 'Aníd');
      await p.tap('#rename'); await key('Borrar'); await key('Listo'); assert.equal(await S(p, () => FTN.state.children[0].name), 'Aníd', 'vacío no cambia nada'); assert.deepEqual(p.errors, []);
    },
    async 'mimos en la cama: corazones, solo mimos, y una hija con su nombre'(open) {
      const p = await open(); await clear(p); await S(p, () => { const s = FTN.state; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) s.structures.push({ type: 'floor', x: 48.5 + i, y: 44.5 + j }); s.structures.push({ type: 'bed', x: 50, y: 46 }); Object.assign(s.player, { x: 49.6, y: 47.4 }); s.twins.forEach((c, i) => Object.assign(c, { x: 52 + i, y: 48, bond: [70, 88][i], act: null })); }); await p.waitForTimeout(600);
      const opts = () => p.locator('#mopts button').allTextContents(), pick = name => p.locator('#mopts button', { hasText: name }).tap(), start = async who => { await p.tap('#action2'); await p.locator('#mb button', { hasText: who }).first().tap(); await p.waitForFunction(() => FTN.state.scene?.step === 'cozy'); await p.waitForFunction(() => document.querySelectorAll('#mopts button').length > 1); };
      assert.match(await p.textContent('#action2'), /Mimos/); await start('Tsuki'); assert.ok(!(await p.isVisible('#joy')) && !(await p.isVisible('#needs'))); assert.ok(await p.isDisabled('#mopts button >> nth=1'), 'con poco cariño todavía no'); assert.match((await opts())[1], /80 de cariño/); await shot(p, 'mimos'); await pick('Solo mimos'); await p.waitForFunction(() => !FTN.state.scene); assert.equal(await S(p, () => FTN.state.twins[0].bond) >= 76, true); assert.equal(await S(p, () => FTN.state.children.length), 0); assert.ok(await p.isVisible('#joy'));
      await p.waitForTimeout(500); await start('Yami'); await pick('Que llegue'); assert.match(await p.textContent('#mtext'), /hija con Yami/); await pick('Todavía no'); await pick('Que llegue'); await S(p, () => { Math.random = () => 0.5; }); await pick('Sí, una hija'); await p.waitForSelector('#name'); const kid = await S(p, () => ({ ...FTN.state.children[0], n: FTN.state.children.length, day: FTN.state.day })); assert.deepEqual([kid.n, kid.hair, kid.day], [1, 'copper', 2]); assert.equal(await p.textContent('#name'), kid.name); assert.ok(kid.name.length > 2 && !/Peque/.test(kid.name), 'nombre propuesto'); assert.equal(await S(p, () => FTN.turned), true); await shot(p, 'nombre');
      const at = await spot(p, 44, 52); await p.mouse.click(at.x, at.y); assert.ok(await p.isVisible('#name'), 'un toque afuera no la cierra'); await p.locator('#mb button', { hasText: 'Otro nombre' }).tap(); const other = await p.textContent('#name'); assert.notEqual(other, kid.name); await p.waitForFunction(() => !document.querySelector('#night.show')); await p.locator('#mb button', { hasText: 'Listo' }).tap(); assert.equal(await S(p, () => FTN.state.children[0].name), other);
      await p.waitForTimeout(400); await shot(p, 'llego'); await p.reload(); await p.waitForSelector('#toast.show'); assert.equal(await S(p, () => FTN.state.children[0].name), other); assert.deepEqual(p.errors, []);
    },
    async 'mimos con las dos: se ve cuánto cansa, se elige a la mamá y nadie más entra'(open) {
      const p = await open(); await clear(p); await S(p, () => { const s = FTN.state; for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) s.structures.push({ type: 'floor', x: 48.5 + i, y: 44.5 + j }); s.structures.push({ type: 'bed', x: 50, y: 46 }); Object.assign(s.player, { x: 49.6, y: 47.4 }); s.twins.forEach((c, i) => Object.assign(c, { x: 52 + i, y: 48, bond: 90, act: null })); }); await p.waitForTimeout(600);
      const pick = name => p.locator('#mopts button', { hasText: name }).tap(); await p.tap('#action2'); await p.waitForTimeout(200); assert.match(await p.locator('#mb button').nth(2).textContent(), /Las dos.*⚡40/s); assert.deepEqual(await cut(p), []); await shot(p, 'mimos_menu'); const was = await S(p, () => ({ ...FTN.state.player.needs })); await p.locator('#mb button', { hasText: 'Las dos' }).tap();
      await p.waitForFunction(() => FTN.state.scene?.step === 'cozy' && document.querySelectorAll('#mopts button').length > 1); assert.match(await p.textContent('#mtext'), /Tsuki y Yami se acurrucan/); await p.waitForTimeout(900); await shot(p, 'mimos_dos'); await pick('Que llegue'); assert.match(await p.textContent('#mtext'), /mamá/); assert.deepEqual(await p.locator('#mopts button').count(), 3); assert.deepEqual(await cut(p), []); await pick('Tsuki'); assert.match(await p.textContent('#mtext'), /hija con Tsuki/); await pick('Todavía no'); await pick('Solo mimos'); await p.waitForFunction(() => !FTN.state.scene);
      const now = await S(p, () => ({ ...FTN.state.player.needs, kids: FTN.state.children.length })); assert.ok(was.energy - now.energy > 35 && now.thirst - was.thirst > 20 && now.hunger - was.hunger > 15); assert.equal(now.kids, 0); assert.deepEqual(p.errors, []);
    },
    async 'nadar en el lago: botón, traje de baño, salpicar y salir'(open) {
      const p = await open(); await S(p, () => { const s = FTN.state; s.minute = 700; let at; for (let a = 0; a < 6.3 && !at; a += 0.1) for (let d = 8; d > 2; d -= 0.2) { const x = 80 + Math.cos(a) * d, y = 77 + Math.sin(a) * d; Object.assign(s.player, { x, y }); if (FTN.near().some(t => t.kind === 'swim')) { at = 1; break; } } Object.assign(s.twins[0], { x: s.player.x, y: s.player.y, bond: 90, act: null }); }); await p.waitForTimeout(500);
      const tap = async name => { await p.waitForFunction(n => ['#action', '#action2'].some(q => document.querySelector(q).textContent.includes(n)), name); await p.locator('#action, #action2').filter({ hasText: name }).first().tap(); }; await tap('Nadar'); await p.waitForFunction(() => FTN.state.player.swim && !FTN.state.player.swim.go); assert.ok(await S(p, () => FTN.state.player.suit > 0)); await p.waitForTimeout(400); await shot(p, 'nadar'); assert.deepEqual(await overlap(p), []);
      await S(p, () => { const s = FTN.state, c = s.twins[0]; Object.assign(c, { x: s.player.x + 0.4, y: s.player.y, suit: 9, swim: { shore: { ...s.player.swim.shore }, t: 0, push: 0, near: 0, float: 5 }, act: { kind: 'swim', x: c.x, y: c.y, reach: 1, time: 30, there: true } }); }); await tap('Salpicar'); await p.waitForTimeout(200); await tap('Salir'); await p.waitForFunction(() => !FTN.state.player.swim); await p.reload(); await p.waitForSelector('#toast.show'); assert.ok(await S(p, () => !FTN.state.player.swim)); assert.deepEqual(p.errors, []);
    },
    async 'guarda al pasar a segundo plano, se detiene y continúa'(open) {
      const p = await open(); await S(p, () => { FTN.state.inventory.wood = 77; Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
      const m = await S(p, () => FTN.state.minute); await p.waitForTimeout(400); assert.equal(await S(p, () => FTN.state.minute), m, 'sin trabajo en segundo plano');
      await S(p, () => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); }); await p.waitForTimeout(400); assert.ok(await S(p, () => FTN.state.minute) > m);
      await p.reload(); await p.waitForSelector('#toast.show'); assert.equal(await S(p, () => FTN.state.inventory.wood), 77); assert.deepEqual(p.errors, []);
      const x = await open(phone, '{rota'); assert.match(await x.textContent('#toast'), /dañada/); assert.deepEqual(x.errors, []);
    },
    async 'quitar, mover y deshacer sin equivocarse'(open) {
      const p = await open(wide); await clear(p);
      await S(p, () => {
        const s = FTN.state, add = (type, x, y) => s.structures.push({ type, x, y }); Object.assign(s.player, { x: 48, y: 51 });
        for (let i = 0; i < 4; i++) { for (let j = 0; j < 4; j++) add('floor', 46.5 + i, 44.5 + j); add('wall', 46.5 + i, 44); add(i === 1 ? 'door' : 'wall', 46.5 + i, 48); add('wall', 46, 44.5 + i); add('wall', 50, 44.5 + i); }
        for (const x of [47, 49]) for (const y of [45, 47]) add('roof', x, y); add('table', 48.5, 46); s.structures = [...s.structures];
      });
      await build(p); await see(p, 49, 46.5); const total = await S(p, () => FTN.state.structures.length), wood = await S(p, () => FTN.state.inventory.wood); await tool(p, 'Quitar'); await shot(p, 'quitar');
      assert.match(await poke(p, 49, 47.4), /Quitaste: Techo/); assert.match(await poke(p, 49, 47.4), /Piso/); await p.tap('#bundo'); await p.tap('#bundo'); assert.equal(await S(p, () => FTN.state.structures.length), total, 'deshacer devuelve todo'); assert.equal(await S(p, () => FTN.state.inventory.wood), wood); assert.ok(await p.isDisabled('#bundo'));
      assert.match(await poke(p, 50, 46.5), /Pared/); assert.match(await poke(p, 47.5, 48), /Entrada/); await drag(p, [46.3, 44.3], [49.7, 47.7]); assert.match(await p.textContent('#binfo'), /Quitaste/); assert.equal(await count(p, 'table'), 0); await shot(p, 'quitar-zona'); await p.tap('#bundo'); assert.equal(await count(p, 'table'), 1);
      await S(p, () => { FTN.state.structures = FTN.state.structures.filter(b => b.type !== 'roof'); FTN.builder.redraw(); }); await tool(p, 'Mover'); await drag(p, [48.5, 46], [47.5, 47]); assert.match(await p.textContent('#binfo'), /Moviste: Mesa/); assert.deepEqual(await S(p, () => { const b = FTN.state.structures.find(b => b.type === 'table'); return [b.x, b.y]; }), [47.5, 47]);
      const look = () => S(p, () => [FTN.builder.look().x, FTN.builder.look().y]), was = await look(); await drag(p, [52, 46], [53, 47]); const now = await look(); assert.ok(now[0] < was[0] - 0.5 && now[1] < was[1] - 0.5, 'arrastrar el suelo mueve la vista'); await done(p); assert.deepEqual(p.errors, []);
    },
    async 'nada se encima en vertical, horizontal ni pantallas pequeñas'(open) {
      const { defaultBrowserType, ...base } = phone;
      await Promise.all([[393, 852], [852, 393], [360, 640], [640, 360], [1280, 800], [393, 852, 'tall'], [360, 640, 'tall']].map(async ([w, h, view]) => {
        const p = await open({ ...base, viewport: { width: w, height: h } }, JSON.stringify({ version: 4, settings: { view: view || 'wide' } })), name = `${w}x${h} ${view || ''}`;
        await S(p, () => { for (const k in FTN.state.inventory) FTN.state.inventory[k] = 888; }); await p.tap('#family'); await p.waitForTimeout(500); await shot(p, 'pantalla' + w + (view || '')); assert.deepEqual(await overlap(p), [], name);
        assert.deepEqual(await cut(p), [], name + ': letreros cortados'); await p.tap('#uncard'); await build(p); for (const group of ['Casa', 'Ya hechos', 'Muebles', 'Corral', 'Patio', 'Caminos']) { await p.locator('#bcats button', { hasText: group }).tap(); assert.deepEqual(await overlap(p, ['bcats', 'bitems', 'bdo', 'bin', 'bout', 'joy']), [], `${name} al construir: ${group}`); assert.deepEqual(await cut(p), [], `${name}: ${group}`); } await shot(p, 'construir' + w + (view || '')); await done(p);
        await S(p, () => { const raw = JSON.parse(FTN.serialize(FTN.state)); raw.children = [{ name: 'Hikari', x: 49, y: 49 }]; FTN.state = FTN.normalize(raw); }); await p.tap('#family'); while (await p.textContent('#cname') !== 'Hikari') await p.tap('#next'); await p.tap('#rename'); await p.waitForTimeout(80); assert.deepEqual(await cut(p), [], name + ' al escribir el nombre'); await shot(p, 'teclado' + w + (view || ''));
        assert.ok(await S(p, () => { const d = document.getElementById('dialog'); return d.scrollHeight <= d.clientHeight + 1; }), name + ': el teclado cabe sin deslizar');
      }));
    },
    async 'sonido: empieza con el primer toque, suena lo que pasa y se calla al salir o al apagarlo'(open) {
      const p = await open(), state = () => S(p, () => FTN.sound.context?.state), heard = () => S(p, () => FTN.heard.splice(0).filter(n => !n.startsWith('song:'))); await clear(p); await S(p, () => { FTN.heard = []; }); assert.equal(await state(), undefined, 'antes de tocar no hace nada');
      await p.tap('#zoom'); await p.waitForFunction(() => FTN.sound.context?.state === 'running' && FTN.sound.ready === 43); // 38 efectos y 5 sonidos continuos: todos se pudieron abrir
      await S(p, () => { const x = FTN.sound.context, a = x.createAnalyser(); a.fftSize = 32768; FTN.sound.output.fx.connect(a); FTN.sound.output.bed.connect(a); FTN.loud = () => { const d = new Float32Array(a.fftSize); a.getFloatTimeDomainData(d); return Math.sqrt(d.reduce((t, v) => t + v * v, 0) / d.length); }; });
      await p.waitForFunction(() => FTN.sound.loops.day > 0.5 && FTN.loud() > 0.0005); await S(p, () => { const s = FTN.state; s.resources = [...s.resources, { id: 'p', type: 'tree', look: 'oak1', x: s.player.x + 1, y: s.player.y, amount: 1, max: 1 }]; }); await p.waitForTimeout(500); await heard();
      await p.tap('#action'); await p.waitForTimeout(250); const tree = await heard(); assert.ok(tree.includes('chop') && tree.includes('fall') && !tree.includes('tap'), `talar: ${tree}`); await p.keyboard.down('d'); await p.waitForTimeout(900); await p.keyboard.up('d'); const steps = (await heard()).filter(n => n === 'stepGrass').length; assert.ok(steps >= 2 && steps <= 5, `pasos: ${steps}`);
      await S(p, () => { const s = FTN.state, { x, y } = s.player; s.minute = 1300; s.structures = [...s.structures, { type: 'fire', x: x + 1, y: y - 1 }, ...[0, 1, 2, 3, 4, 5, 6].map(i => ({ type: 'floor', x: Math.floor(x) + 0.5 - i, y: Math.floor(y) + 0.5 + i }))]; }); await p.waitForFunction(() => { const l = FTN.sound.loops; return l.fire > 0.3 && l.night > 0.7 && !l.day; });
      await p.tap('#bag'); await p.waitForTimeout(200); assert.deepEqual(await heard(), ['open']); await p.tap('#close'); await p.waitForTimeout(150); assert.deepEqual(await heard(), ['tap']);
      await S(p, () => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); }); await p.waitForFunction(() => FTN.sound.context.state === 'suspended'); await S(p, () => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); }); await p.waitForFunction(() => FTN.sound.context.state === 'running');
      await p.tap('#settings'); for (const name of ['Bosque', 'Efectos', 'Música', 'Voces']) { const b = p.locator('#mb button', { hasText: name }); while (!/apagado/.test(await b.textContent())) await b.tap(); } await p.tap('#close'); await p.waitForFunction(() => FTN.sound.context.state === 'suspended'); await heard(); await p.tap('#eat'); await p.waitForTimeout(150); assert.deepEqual(await heard(), []); assert.deepEqual(await S(p, () => [FTN.state.settings.sfx, FTN.state.settings.amb, FTN.state.cues.length]), [0, 0, 0]);
      await p.reload(); await p.waitForSelector('#toast.show'); await p.tap('#zoom'); await p.waitForTimeout(200); assert.equal(await state(), undefined, 'apagado, ni siquiera se prepara'); await p.tap('#settings'); await p.locator('#mb button', { hasText: 'Efectos' }).tap(); await p.waitForFunction(() => FTN.sound.context?.state === 'running'); assert.deepEqual(p.errors, []);
    },
    async 'gemelas: dos nombres, uno tras otro'(open) {
      const p = await open(); await clear(p); await S(p, () => { const s = FTN.state; s.structures.push({ type: 'bed', x: 50, y: 46 }); Object.assign(s.player, { x: 49.6, y: 47.4 }); s.twins.forEach((c, i) => Object.assign(c, { x: 52 + i, y: 48, bond: 90, act: null })); }); await p.waitForTimeout(500);
      await p.tap('#action2'); await p.locator('#mb button', { hasText: 'Tsuki' }).tap(); await p.waitForFunction(() => document.querySelectorAll('#mopts button').length > 1); await p.locator('#mopts button', { hasText: 'Que llegue' }).tap(); await S(p, () => { Math.random = () => 0.1; }); /* con ese azar siempre llegan dos */ await p.locator('#mopts button', { hasText: 'Sí, una hija' }).tap();
      await p.waitForSelector('#name'); await p.waitForFunction(() => !document.querySelector('#night.show')); const n = await S(p, () => FTN.state.children.length); assert.equal(n, 2); assert.match(await p.textContent('#mt'), /gemelas/); await shot(p, 'gemelas'); await p.locator('#mb button', { hasText: 'Listo' }).tap(); await p.waitForTimeout(150); assert.match(await p.textContent('#mt'), /segunda/);
      await p.locator('#mb button', { hasText: 'Listo' }).tap(); await p.waitForTimeout(150); assert.ok(!(await p.isVisible('#name'))); assert.deepEqual(p.errors, []);
    },
    async 'voces y música: hablan con su voz, suena la canción de la hora y se apagan por separado'(open) {
      const p = await open(), heard = () => S(p, () => FTN.heard.splice(0)); await clear(p); await S(p, () => { FTN.heard = []; const s = FTN.state, [t] = s.twins; Object.assign(t, { x: s.player.x + 1, y: s.player.y, bond: 90, act: { kind: 'observe', x: 49, y: 48, reach: 9, time: 99, there: true } }); s.minute = 700; }); await p.tap('#zoom'); await p.waitForFunction(() => FTN.sound.song === 'midday', null, { timeout: 12000 });
      await S(p, () => { const x = FTN.sound.context; for (const k of ['tune', 'mouth']) { const a = x.createAnalyser(); a.fftSize = 32768; FTN.sound.output[k].connect(a); FTN[k] = () => { const d = new Float32Array(a.fftSize); a.getFloatTimeDomainData(d); return Math.sqrt(d.reduce((t, v) => t + v * v, 0) / d.length); }; } FTN.state.settings.talk = false; }); await p.waitForFunction(() => FTN.tune() > 0.002);
      await p.tap('#family'); while (await p.textContent('#cname') !== 'Tsuki') await p.tap('#next'); await heard(); await p.tap('#gkiss'); await p.waitForFunction(() => FTN.heard.some(n => /^tsuki:(loveNya|nyaa|purr)$/.test(n))); await p.waitForFunction(() => FTN.mouth() > 0.005); await S(p, () => { FTN.state.minute = 1000; }); await p.waitForFunction(() => FTN.sound.song === 'evening', null, { timeout: 12000 });
      await p.tap('#settings'); for (const name of ['Música', 'Voces']) { const b = p.locator('#mb button', { hasText: name }); while (!/apagado/.test(await b.textContent())) await b.tap(); } await p.tap('#close'); await p.waitForFunction(() => FTN.sound.song === null); await S(p, () => { FTN.state.duo = null; FTN.state.voice.busy = 0; }); await heard(); await p.tap('#family'); while (await p.textContent('#cname') !== 'Tsuki') await p.tap('#next'); await p.tap('#gcare'); await p.waitForFunction(() => FTN.state.duo?.step === 'on'); await p.waitForTimeout(400); assert.ok((await heard()).every(n => !n.includes(':'))); assert.equal(await S(p, () => FTN.sound.context.state), 'running', 'los efectos siguen'); assert.deepEqual(p.errors, []);
    },
    async 'sin sonido en el navegador, el juego sigue igual'(open) {
      const { defaultBrowserType, ...base } = phone, c = await browser.newContext(base), err = []; for (const how of ['delete window.AudioContext; delete window.webkitAudioContext;', 'AudioContext.prototype.decodeAudioData = () => Promise.reject(new Error("no"));']) {
        const p = await c.newPage(); p.on('pageerror', e => err.push(e.message)); await p.addInitScript(how); await p.route('**/*', r => r.fulfill({ contentType: 'text/html; charset=utf-8', body: html })); await p.goto(URL_); await p.waitForSelector('#toast.show');
        await p.tap('#zoom'); await p.tap('#eat'); const m = await S(p, () => FTN.state.minute); await p.waitForTimeout(500); assert.ok(await S(p, () => FTN.state.minute) > m); assert.equal(await S(p, () => FTN.state.cues.length), 0); await p.close();
      }
      assert.deepEqual(err, []); await c.close();
    },
    async 'sin almacenamiento sigue funcionando y avisa'(open) {
      const c = await browser.newContext(phone), p = await c.newPage(); let err = []; p.on('pageerror', e => err.push(e.message));
      await p.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('no', 'SecurityError'); } }));
      await p.route('**/*', r => r.fulfill({ contentType: 'text/html; charset=utf-8', body: html })); await p.goto(URL_); await p.waitForSelector('#toast.show');
      assert.match(await p.textContent('#toast'), /no permite guardar/); assert.deepEqual(err, []);
    },
  };
  let bad = 0;
  const queue = Object.entries(tests).filter(([n]) => !only || n.includes(only)); // de tres en tres, y cada una en su navegador: más a la vez satura la máquina
  await Promise.all([1, 2, 3].map(async () => { while (queue.length) { const [n, f] = queue.shift(), t = Date.now(), mine = []; try { await f(opener(mine)); console.log('ok   ', n, `(${((Date.now() - t) / 1000).toFixed(0)} s)`); } catch (e) { bad++; console.log('FALLO', n, '\n', e.message); } await Promise.all(mine.map(c => c.close())); } }));
  await browser.close(); process.exit(bad ? 1 : 0);
})();
