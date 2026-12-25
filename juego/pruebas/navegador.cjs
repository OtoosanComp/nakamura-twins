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
  const choose = async (p, tab, name) => { await p.tap('#craft'); await p.tap(`#tabs >> text=${tab}`); if (name) await p.locator('#mb button', { has: p.locator(`b:text-is("${name}")`) }).tap(); };
  const overlap = p => p.evaluate(() => {
    const ids = ['needs', 'clock', 'inventory', 'joy', 'action', 'action2', 'eat', 'drink', 'craft', 'family', 'bag', 'zoom', 'sleep', 'settings', 'card', 'hint'].filter(i => document.getElementById(i).offsetWidth), r = ids.map(i => document.getElementById(i).getBoundingClientRect()), bad = [];
    r.forEach((a, i) => { if (a.left < 0 || a.top < 0 || a.right > innerWidth || a.bottom > innerHeight) bad.push(ids[i] + ' fuera');
      r.slice(i + 1).forEach((b, j) => { if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) bad.push(ids[i] + '/' + ids[i + 1 + j]); }); });
    return bad;
  });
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
      await choose(p, 'Taller', 'Cuerda'); assert.equal(await S(p, () => FTN.state.inventory.rope), 1);
      await p.tap('#bag'); assert.ok(await p.isVisible('#mb >> text=Cuerda: 1')); await p.tap('#close');
      for (let i = 0; i < 7; i++) { await p.tap('#settings'); await p.tap('text=Evento familiar (prueba)'); assert.ok(await p.isVisible('text=Sí, ampliar')); await p.tap('text=Sí, ampliar'); if (i) await p.tap('#close'); else { assert.equal(await S(p, () => FTN.turned), false, 'se endereza para escribir'); await p.fill('#name', '  <b>Luna  Sol</b>'); await shot(p, 'nombre'); await p.tap('text=Guardar nombre'); assert.equal(await S(p, () => FTN.turned), true); } }
      assert.equal(await S(p, () => FTN.state.children.length), 7);
      assert.equal(await S(p, () => FTN.state.children[0].name), '<b>Luna S'); assert.equal(await p.locator('#cname b').count(), 0, 'el nombre es solo texto'); await p.tap('#settings'); assert.ok(await p.isDisabled('text=Evento familiar (prueba)')); await p.tap('#close');
      await p.waitForTimeout(2500); await shot(p, 'siete');
      await p.tap('#settings'); await p.tap('text=Mostrar 3 hijas'); await p.tap('text=Calidad baja'); await p.tap('text=Mostrar medidor'); await shot(p, 'ajustes'); await p.tap('#close');
      await p.tap('#clock'); assert.ok(await p.isVisible('#map')); assert.equal(await p.locator('#mb li').count(), 10); await shot(p, 'mapa'); await p.tap('#close');
      await p.tap('#sleep'); await p.tap('#mb >> text=Dormir hasta'); await p.waitForFunction(() => FTN.state.day === 2 && !document.querySelector('#night.show')); assert.equal(await S(p, () => FTN.state.children.length), 7);
      assert.deepEqual(p.errors, []);
    },
    async 'levantar una casa arrastrando el dedo'(open) {
      const p = await open(); await clear(p); await S(p, () => { const s = FTN.state; Object.assign(s.inventory, { wood: 300, fiber: 60 }); Object.assign(s.player, { x: 49.5, y: 50 }); }); await p.waitForTimeout(900);
      const count = type => S(p, type => FTN.state.structures.filter(b => b.type === type).length, type), done = () => p.tap('#craft');
      await choose(p, 'Casa', 'Piso de madera'); assert.match(await p.textContent('#craft'), /Terminar/);
      for (const y of [44.5, 45.5, 46.5, 47.5]) await drag(p, [49.5, y], [52.5, y]); assert.equal(await count('floor'), 16, 'el piso se pinta arrastrando'); await done();
      await choose(p, 'Casa', 'Entrada'); const d = await spot(p, 50.5, 48); await p.mouse.click(d.x, d.y); assert.equal(await count('door'), 1); await done();
      await choose(p, 'Casa', 'Pared'); await drag(p, [49.2, 48], [49, 47.8], [49, 44.2], [49.2, 44], [52.8, 44], [53, 44.2], [53, 47.8], [52.8, 48], [51.2, 48]); await shot(p, 'planos'); assert.equal(await count('wall'), 15, 'de una pasada por toda la orilla'); await done();
      for (const [x, y] of [[50, 45], [52, 45], [50, 47], [52, 47]]) { await choose(p, 'Casa', 'Techo'); const q = await spot(p, x, y); await p.mouse.click(q.x, q.y); await p.tap('#action'); } assert.equal(await count('roof'), 4);
      await choose(p, 'Casa', 'Cama grande'); await p.tap('#action2'); assert.match(await p.textContent('#action2'), /Girar/); await p.tap('#action2'); const q = await spot(p, 50, 45); await p.mouse.click(q.x, q.y); await p.tap('#action'); assert.equal(await count('bed'), 1);
      const time = await S(p, () => { let t = 0; while (t < 300 && FTN.state.structures.some(b => b.plan)) { for (let i = 0; i < 20; i++) FTN.tick({ x: 0, y: 0 }, 0.05); t++; } return t; }); assert.ok(time < 300, 'Tsuki y Yami la terminan solas'); // se adelanta el reloj
      assert.ok(await S(p, () => FTN.state.goals.includes('house'))); await shot(p, 'casa');
      await S(p, () => { FTN.state.twins.forEach((c, i) => Object.assign(c, { x: 44 - i, y: 52, route: null, act: { kind: 'observe', x: 44, y: 52, reach: 9, time: 99 } })); Object.assign(FTN.state.player, { x: 50, y: 43.6 }); }); await p.waitForTimeout(700); assert.doesNotMatch(await p.textContent('#action'), /Acostarse/, 'no se entra a la cama desde afuera'); await shot(p, 'casa-detras');
      await S(p, () => Object.assign(FTN.state.player, { x: 51.5, y: 45.6 })); await p.waitForTimeout(700); assert.match(await p.textContent('#action'), /Acostarse/); await shot(p, 'casa-dentro');
      await choose(p, 'Quitar'); const w = await spot(p, 51.5, 48); await p.mouse.click(w.x, w.y); await p.tap('#action'); assert.equal(await count('wall'), 14); await done(); assert.deepEqual(p.errors, []);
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
    async 'guarda al pasar a segundo plano, se detiene y continúa'(open) {
      const p = await open(); await S(p, () => { FTN.state.inventory.wood = 77; Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
      const m = await S(p, () => FTN.state.minute); await p.waitForTimeout(400); assert.equal(await S(p, () => FTN.state.minute), m, 'sin trabajo en segundo plano');
      await S(p, () => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); }); await p.waitForTimeout(400); assert.ok(await S(p, () => FTN.state.minute) > m);
      await p.reload(); await p.waitForSelector('#toast.show'); assert.equal(await S(p, () => FTN.state.inventory.wood), 77); assert.deepEqual(p.errors, []);
      const x = await open(phone, '{rota'); assert.match(await x.textContent('#toast'), /dañada/); assert.deepEqual(x.errors, []);
    },
    async 'al quitar se elige lo que se ve, no lo que está escondido detrás'(open) {
      const p = await open(wide); await clear(p);
      await S(p, () => {
        const s = FTN.state, add = (type, x, y) => s.structures.push({ type, x, y }); Object.assign(s.player, { x: 48, y: 51 });
        for (let i = 0; i < 4; i++) { for (let j = 0; j < 4; j++) add('floor', 46.5 + i, 44.5 + j); add('wall', 46.5 + i, 44); add(i === 1 ? 'door' : 'wall', 46.5 + i, 48); add('wall', 46, 44.5 + i); add('wall', 50, 44.5 + i); }
        for (const x of [47, 49]) for (const y of [45, 47]) add('roof', x, y); add('table', 48.5, 46); for (const c of s.twins) Object.assign(c, { x: 40, y: 52 });
      });
      await S(p, () => FTN.place('remove')); await p.waitForTimeout(400);
      const take = async (x, y, up) => { const q = await spot(p, x, y); await p.mouse.click(q.x, q.y - up); await p.waitForTimeout(200); if (up === 80) await shot(p, 'quitar'); await p.tap('#action'); return p.textContent('#toast'); };
      assert.match(await take(49, 47, 80), /Techo/); await S(p, () => { FTN.state.structures = FTN.state.structures.filter(b => b.type !== 'roof'); }); await p.waitForTimeout(200);
      assert.match(await take(49.5, 48, 40), /Pared/, 'la pared de enfrente tapa lo de adentro');
      await S(p, () => { FTN.state.structures = FTN.state.structures.filter(b => !(b.type === 'wall' && (b.x === 50 || b.y === 48))); }); await p.waitForTimeout(200); assert.match(await take(48.5, 46, 22), /Mesa/); assert.match(await take(48.5, 46.5, 0), /Piso/); assert.match(await take(47.5, 48, 0), /Entrada|Puerta/);
      assert.equal(await S(p, () => FTN.state.structures.length), 23); assert.deepEqual(p.errors, []);
    },
    async 'nada se encima en vertical, horizontal ni pantallas pequeñas'(open) {
      const { defaultBrowserType, ...base } = phone;
      await Promise.all([[393, 852], [852, 393], [360, 640], [640, 360], [1280, 800], [393, 852, 'tall'], [360, 640, 'tall']].map(async ([w, h, view]) => {
        const p = await open({ ...base, viewport: { width: w, height: h } }, JSON.stringify({ version: 4, settings: { view: view || 'wide' } })), name = `${w}x${h} ${view || ''}`;
        await S(p, () => { for (const k in FTN.state.inventory) FTN.state.inventory[k] = 888; }); await p.tap('#family'); await p.waitForTimeout(500); await shot(p, 'pantalla' + w + (view || '')); assert.deepEqual(await overlap(p), [], name);
        await p.tap('#uncard'); await S(p, () => FTN.place('bed')); await p.waitForTimeout(500); assert.ok((await p.textContent('#hint')).length > 5); assert.deepEqual(await overlap(p), [], name + ' al construir');
      }));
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
