// Prueba del index.html final en un Android emulado. Necesita Playwright. Uso: node pruebas/navegador.cjs [carpeta-de-capturas]
const { chromium, devices } = require('playwright'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8'), out = process.argv[2], URL_ = 'http://juego.test/';
const phone = { ...devices['Pixel 7'], viewport: { width: 393, height: 852 }, deviceScaleFactor: 2.75 };
(async () => {
  const browser = await chromium.launch();
  const open = async (opts = phone, save) => {
    const c = await browser.newContext(opts), p = await c.newPage(); p.setDefaultTimeout(6000); p.errors = [];
    p.on('pageerror', e => p.errors.push(e.message)); p.on('console', m => m.type() === 'error' && p.errors.push(m.text()));
    await p.route('**/*', r => (r.request().url() === URL_ ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: html }) : r.fulfill({ status: 204 })));
    if (save) await p.addInitScript(v => { if (!sessionStorage.ok) { sessionStorage.ok = 1; localStorage.setItem('ftn_save', v); } }, save);
    await p.goto(URL_); await p.waitForSelector('#toast.show'); await p.waitForTimeout(300); return p;
  };
  const shot = (p, n) => (out ? p.screenshot({ path: path.join(out, n + '.png') }) : null);
  const S = (p, f) => p.evaluate(f);
  const overlap = p => p.evaluate(() => {
    const ids = ['needs', 'clock', 'inventory', 'joy', 'action', 'settings', 'craft', 'card'], r = ids.map(i => document.getElementById(i).getBoundingClientRect()), bad = [];
    r.forEach((a, i) => { if (a.left < 0 || a.top < 0 || a.right > innerWidth || a.bottom > innerHeight) bad.push(ids[i] + ' fuera');
      r.slice(i + 1).forEach((b, j) => { if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) bad.push(ids[i] + '/' + ids[i + 1 + j]); }); });
    return bad;
  });
  const tests = {
    async 'el bosque se ve en todos los rincones del mapa'() {
      const p = await open();
      for (const [n, x, y] of [['cascada', 22, 21.5], ['roble', 79, 22.5], ['lago', 84, 71.5], ['vado', 53.5, 59], ['borde', 2, 60], ['esquina', 94, 94], ['pinos', 24, 60]]) {
        await S(p, `(() => { const a = FTN.state.player; a.x = ${x}; a.y = ${y}; })()`); await p.waitForTimeout(700); await shot(p, 'z_' + n);
      }
      assert.deepEqual(p.errors, []);
    },
    async 'arranca, el tiempo avanza y el joystick mueve'() {
      const p = await open(); await shot(p, 'inicio');
      const m = await S(p, () => FTN.state.minute), a = await S(p, () => ({ ...FTN.state.player })), b = await p.locator('#joy').boundingBox();
      await p.mouse.move(b.x + 62, b.y + 62); await p.mouse.down(); await p.mouse.move(b.x + 62, b.y); await p.waitForTimeout(500); await p.mouse.up();
      const z = await S(p, () => ({ ...FTN.state.player }));
      assert.ok(await S(p, () => FTN.state.minute) > m); assert.ok(z.x < a.x && z.y < a.y, 'arriba = arriba en pantalla');
      await p.waitForTimeout(200); const q = await S(p, () => FTN.state.player.x); await p.waitForTimeout(200); assert.equal(await S(p, () => FTN.state.player.x), q, 'se detiene al soltar');
      assert.deepEqual(p.errors, []);
    },
    async 'todos los botones, menús y el estado familiar'() {
      const p = await open(); await S(p, () => { const s = FTN.state, t = s.resources.find(r => r.type === 'tree' && Math.hypot(r.x - 48, r.y - 48) < 11); s.resources.forEach(r => { if (r !== t && Math.hypot(r.x - t.x, r.y - t.y) < 3.5) r.amount = 0; }); s.player.x = t.x + 1; s.player.y = t.y; s.inventory.wood = 20; s.inventory.stone = 20; s.inventory.fiber = 20; s.inventory.water = 5; });
      await p.waitForTimeout(500); assert.match(await p.textContent('#action'), /Talar/); for (let i = 0; i < 3 && /Talar/.test(await p.textContent('#action')); i++) await p.tap('#action'); assert.ok(await S(p, () => FTN.state.items.length + FTN.state.twins.filter(c => c.carry).length) > 0, 'el árbol deja troncos');
      for (const id of ['eat', 'drink', 'care']) await p.tap('#' + id);
      await p.tap('#craft'); await p.tap('#mb >> text=Cuerda'); assert.equal(await S(p, () => FTN.state.inventory.rope), 1);
      await S(p, () => { const s = FTN.state; s.player.x = 48; s.player.y = 49; }); await p.waitForTimeout(900);
      await p.tap('#craft'); await p.tap('#mb >> text=Piso de madera'); assert.match(await p.textContent('#craft'), /Terminar/);
      await p.mouse.move(150, 420); await p.mouse.down(); for (let x = 150; x < 290; x += 8) await p.mouse.move(x, 420 + (x - 150) / 2); await p.mouse.up(); await shot(p, 'planos');
      const floors = await S(p, () => FTN.state.structures.filter(b => b.type === 'floor').length); assert.ok(floors >= 3, `arrastrar pinta el piso (${floors})`); await p.tap('#craft');
      await p.tap('#craft'); await p.tap('#mb >> text=Limpiar o quitar'); const at = await S(p, () => { const b = FTN.state.structures[0]; return FTN.screen(b.x, b.y); }); await p.mouse.click(at.x, at.y); await p.tap('#action'); assert.equal(await S(p, () => FTN.state.structures.filter(b => b.type === 'floor').length), floors - 1); await p.tap('#craft');
      for (let i = 0; i < 7; i++) { await p.tap('#settings'); await p.tap('text=Evento familiar (prueba)'); assert.ok(await p.isVisible('text=Sí, ampliar')); await p.tap('text=Sí, ampliar'); if (i) await p.tap('#close'); else { await p.fill('#name', '  <b>Luna  Sol</b>'); await shot(p, 'nombre'); await p.tap('text=Guardar nombre'); } }
      assert.equal(await S(p, () => FTN.state.children.length), 7);
      assert.equal(await S(p, () => FTN.state.children[0].name), '<b>Luna S'); assert.equal(await p.locator('#cname b').count(), 0, 'el nombre es solo texto'); await p.tap('#settings'); assert.ok(await p.isDisabled('text=Evento familiar (prueba)')); await p.tap('#close');
      await p.waitForTimeout(2500); await shot(p, 'siete');
      await p.tap('#settings'); await p.tap('text=Mostrar 3 hijas'); await p.tap('text=Calidad baja'); await p.tap('text=Mostrar medidor'); await shot(p, 'ajustes'); await p.tap('#close');
      await p.tap('#clock'); assert.ok(await p.isVisible('#map')); await shot(p, 'mapa'); await p.tap('#close');
      await p.tap('#sleep'); await p.tap('#mb >> text=Dormir hasta'); await p.waitForFunction(() => FTN.state.day === 2 && !document.querySelector('#night.show')); assert.equal(await S(p, () => FTN.state.day), 2); assert.equal(await S(p, () => FTN.state.children.length), 7);
      assert.deepEqual(p.errors, []);
    },
    async 'atender a la familia sin menús, ponerle nombre y dormir en la cama'() {
      const p = await open(), still = () => S(p, () => { const s = FTN.state, [t, y] = s.twins; Object.assign(s.player, { x: 48, y: 48 }); Object.assign(t, { x: 46.4, y: 48.6, act: { kind: 'observe', x: 46.4, y: 48.6, reach: 9, time: 99 }, route: null }); Object.assign(y, { x: 49.8, y: 47, act: { kind: 'observe', x: 49.8, y: 47, reach: 9, time: 99 }, route: null }); });
      await S(p, () => { const s = FTN.state; s.inventory.berries = 9; for (const c of s.twins) c.needs.hunger = 50; }); await still(); await p.waitForTimeout(700);
      const tap = async i => { const at = await p.evaluate(i => { const c = FTN.state.twins[i]; return FTN.screen(c.x, c.y); }, i); await p.mouse.click(at.x, at.y - 40); };
      await tap(1); assert.equal(await p.textContent('#cname'), 'Yami'); await tap(0); assert.equal(await p.textContent('#cname'), 'Tsuki'); assert.ok(!(await p.isVisible('#rename')), 'los nombres de las gemelas no cambian');
      const m = await S(p, () => FTN.state.minute); await p.tap('#gfood'); await p.tap('#gfood'); assert.ok(await S(p, () => FTN.state.twins[0].needs.hunger) < 10); assert.equal(await S(p, () => FTN.state.inventory.berries), 7); await shot(p, 'tarjeta');
      await p.waitForTimeout(300); assert.ok(await S(p, () => FTN.state.minute) > m, 'el juego sigue mientras las atiendes'); await p.tap('#next'); assert.equal(await p.textContent('#cname'), 'Yami'); await p.mouse.click(196, 250); assert.ok(!(await p.isVisible('#card')));
      await S(p, () => { const s = FTN.state; s.minute = 1290; s.structures.push(...[[49.5, 49.5], [50.5, 49.5], [49.5, 50.5], [50.5, 50.5]].map(([x, y]) => ({ type: 'floor', x, y })), { type: 'bed', x: 50, y: 50 }); s.player.x = 50; s.player.y = 48.6; for (const c of s.twins) c.act = null; });
      await p.waitForFunction(() => FTN.state.twins.every(c => c.act?.kind === 'sleep' && c.act.there)); await p.waitForTimeout(500); assert.match(await p.textContent('#action'), /Acostarse/); await p.tap('#action'); await p.waitForTimeout(900); await shot(p, 'cama');
      await p.waitForFunction(() => FTN.state.day === 2 && !document.querySelector('#night.show')); assert.equal(await S(p, () => FTN.state.player.bed), null); assert.deepEqual(p.errors, []);
    },
    async 'guarda al pasar a segundo plano, se detiene y continúa'() {
      const p = await open(); await S(p, () => { FTN.state.inventory.wood = 77; Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
      const m = await S(p, () => FTN.state.minute); await p.waitForTimeout(400); assert.equal(await S(p, () => FTN.state.minute), m, 'sin trabajo en segundo plano');
      await S(p, () => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); }); await p.waitForTimeout(400); assert.ok(await S(p, () => FTN.state.minute) > m);
      await p.reload(); await p.waitForSelector('#toast.show'); assert.equal(await S(p, () => FTN.state.inventory.wood), 77); assert.deepEqual(p.errors, []);
      const x = await open(phone, '{rota'); assert.match(await x.textContent('#toast'), /dañada/); assert.deepEqual(x.errors, []);
    },
    async 'nada se encima en vertical, horizontal ni pantallas pequeñas'() {
      const { defaultBrowserType, ...base } = phone;
      for (const [w, h] of [[393, 852], [852, 393], [360, 640], [640, 360], [1280, 800]]) { const p = await open({ ...base, viewport: { width: w, height: h } }); await S(p, () => { for (const k in FTN.state.inventory) FTN.state.inventory[k] = 88; }); await p.tap('#family'); await p.waitForTimeout(500); if (w !== 1280) await shot(p, 'pantalla' + w); assert.deepEqual(await overlap(p), [], `${w}x${h}`); }
    },
    async 'sin almacenamiento sigue funcionando y avisa'() {
      const c = await browser.newContext(phone), p = await c.newPage(); let err = []; p.on('pageerror', e => err.push(e.message));
      await p.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('no', 'SecurityError'); } }));
      await p.route('**/*', r => r.fulfill({ contentType: 'text/html; charset=utf-8', body: html })); await p.goto(URL_); await p.waitForSelector('#toast.show');
      assert.match(await p.textContent('#toast'), /no permite guardar/); assert.deepEqual(err, []);
    },
  };
  let bad = 0;
  await Promise.all(Object.entries(tests).map(async ([n, f]) => { try { await f(); console.log('ok   ', n); } catch (e) { bad++; console.log('FALLO', n, '\n', e.message); } }));
  await browser.close(); process.exit(bad ? 1 : 0);
})();
