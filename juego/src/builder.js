// Pantalla del modo construir: botones grandes, un dedo para trazar y avisos claros. El juego queda en pausa mientras tanto.
import { MAP, ITEM_NAMES } from './config.js';
import { dist, resourcesNear } from './world.js';
import { CATALOG, toolOf, preview, commit, setCost, samplePieces, setSize, costOf, topAt, insideOf, removeAll, canMove, moveTo, snapshot, restore, regroup, stillNeeded, inWords } from './build.js';
import { BUILDS } from './config.js';
import { cannotPlace, snap } from './camp.js';

const SIDES = ['abajo', 'derecha', 'arriba', 'izquierda'], T_MIN = 20, T_MAX = 72, MANY = 25; // MANY: cuántas veces se puede deshacer
const LOOKS = { casa: 'door', listos: 'roof', muebles: 'bed', corral: 'fence', patio: 'fire', camino: 'way_stone', wood: 'plank', stone: 'iconStone', fiber: 'grass2', rope: 'iconRope' };

// h: lo que presta el programa principal. state(): la partida; view: el dibujo; pic(nombre): dibujo para un botón; stick(): joystick; tell: avisos; end(cambió): al salir.
export function createBuilder(h) {
  const el = id => document.getElementById(id), thumbs = {};
  let mode = null, t = 0, shots = null, cat = 'casa', tool = 'room', side = 0, wide = 2, past = [], look = null, dirty = true, changed = false, note = '', noteFor = 0;
  let drag = null, ghost = null, kill = null, lift = null, pinch = null; const fingers = new Map(); // drag: { a, b, q, pan, multi }: de dónde a dónde va el dedo, en losetas
  const s = () => h.state(), plan = () => h.view.plan;

  // ---------- Entrar y salir ----------
  function open() {
    const { width, height } = h.size(); look = { ...h.view.focus(), T: Math.max(28, Math.min(60, Math.min(width - 290, height) / 9.5)) }; if (width < height) look.T = Math.max(28, width / 11);
    past = []; changed = false; note = ''; drag = ghost = kill = lift = null; fingers.clear(); el('game').classList.add('building'); mode = 'in'; t = 0; buttons();
    const iso = h.view.copy(); plan().draw(s(), look, { tool }); shots = [iso, h.view.copy()]; if (matchMedia('(prefers-reduced-motion: reduce)').matches) t = 1;
  }
  function close(now) {
    if (!mode || (mode === 'out' && !now)) return; drag = ghost = kill = lift = null; regroup(s()); past = [];
    if (now) { finish(); return; }
    plan().draw(s(), look, { tool }); const flat = h.view.copy(); h.view.draw(s(), 0.001, h.time()); shots = [h.view.copy(), flat]; mode = 'out'; t = 1; plan().turn(...shots, 1, look.T);
  }
  function finish() {
    mode = null; shots = null; el('game').classList.remove('building'); plan().forget(); const left = stillNeeded(s()), plans = s().structures.some(b => b.plan);
    h.end(changed, !changed || !plans ? '' : left.length ? `Tu familia empieza a construir. Falta juntar ${inWords(left)}.` : 'Hay material de sobra: tu familia empieza a construir.');
  }
  // Un paso: se llama en cada cuadro en lugar del juego. Solo dibuja si algo cambió.
  function step(dt) {
    if (mode === 'in' || mode === 'out') {
      t = Math.max(0, Math.min(1, t + (mode === 'in' ? dt : -dt) / 0.45)); plan().turn(...shots, t, look.T);
      if (mode === 'in' && t >= 1) { mode = 'on'; shots = null; dirty = true; } else if (mode === 'out' && t <= 0) finish(); return;
    }
    const j = h.stick(), { width, height } = h.size(); let dx = j.x, dy = j.y;
    if (drag && !drag.pan && !drag.multi && drag.moved) { // al llegar a la orilla, la vista sigue al dedo: primero despacio
      const m = 26, f = h.frame(), { x, y } = drag.q, u = x < f.left + m ? -1 : x > width - f.right - m ? 1 : 0, v = y < f.top + m ? -1 : y > height - f.bottom - m ? 1 : 0;
      drag.edge = u || v ? Math.min(0.8, (drag.edge || 0) + dt) : 0; dx += u * drag.edge; dy += v * drag.edge;
    }
    if (dx || dy) { move(dx * dt * 300 / look.T, dy * dt * 300 / look.T); if (drag && !drag.pan) drag.b = at(drag.q); refresh(); }
    if (note && performance.now() > noteFor) { note = ''; info(); }
    if (dirty) { dirty = false; plan().draw(s(), look, { ghost, kill, lift, tool }); }
  }
  const at = q => plan().pick(look, q.x, q.y);
  function move(x, y) { look.x = Math.max(1, Math.min(MAP - 1, look.x + x)); look.y = Math.max(1, Math.min(MAP - 1, look.y + y)); dirty = true; }
  function zoom(k, q) { const { width, height } = h.size(), c = q || { x: width / 2, y: height / 2 }, before = at(c); look.T = Math.max(T_MIN, Math.min(T_MAX, look.T * k)); const after = at(c); move(before.x - after.x, before.y - after.y); }

  // ---------- Dedo ----------
  function refresh() { // lo que resultaría si se soltara ahora
    dirty = true; ghost = kill = null; if (!drag || drag.pan || drag.multi) { info(); return; }
    const { a, b } = drag;
    if (lift) { const x = b.x - lift.dx, y = b.y - lift.dy, p = snap(lift.b.type, x, y, lift.flip); Object.assign(lift, p, { why: cannotPlace(s(), lift.b.type, p.x, p.y, lift.flip, { but: [lift.b] }) }); }
    else if (tool === 'remove') {
      if (drag.moved && dist(a, b) > 0.6) { const x = Math.floor(Math.min(a.x, b.x)), y = Math.floor(Math.min(a.y, b.y)), box = { x, y, w: Math.ceil(Math.max(a.x, b.x)) - x, h: Math.ceil(Math.max(a.y, b.y)) - y }; kill = { box, list: insideOf(s(), box), trees: wild(o => o.x >= box.x && o.x <= box.x + box.w && o.y >= box.y && o.y <= box.y + box.h, box) }; }
      else { const o = topAt(s(), a.x, a.y), r = o ? null : [...wild(p => dist(p, a) < 1, { x: a.x, y: a.y, w: 0, h: 0 })].sort((p, q) => dist(p, a) - dist(q, a))[0]; kill = { list: o ? [o] : [], trees: new Set(r ? [r] : []) }; }
    } else ghost = preview(s(), tool, a, b, { side, wide });
    info();
  }
  function wild(test, box) { const out = new Set(); for (const o of resourcesNear(s(), box.x + box.w / 2, box.y + box.h / 2, Math.max(box.w, box.h) / 2 + 1)) if ((o.type === 'berry' || o.type === 'grass' ? o.amount >= 0 : o.amount > 0) && test(o)) out.add(o); return out; }
  function down(q, id) {
    if (mode !== 'on') return; fingers.set(id, q);
    if (fingers.size > 1) { if (drag) drag.multi = true; lift = null; const [a, b] = [...fingers.values()]; pinch = { d: Math.max(20, dist(a, b)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; refresh(); return; } // dos dedos: mover y acercar la vista
    note = ''; const a = at(q); drag = { a, b: a, q, from: q, pan: false, multi: false, moved: false };
    if (tool === 'move') { const b = topAt(s(), a.x, a.y); if (b && canMove(b)) lift = { b, dx: a.x - b.x, dy: a.y - b.y, x: b.x, y: b.y, flip: !!b.flip, why: null }; else drag.pan = true; }
    refresh();
  }
  function drift(q, id) {
    if (!fingers.has(id)) return; const old = fingers.get(id); fingers.set(id, q);
    if (pinch) { if (fingers.size < 2) return; const [a, b] = [...fingers.values()], d = Math.max(20, dist(a, b)), x = (a.x + b.x) / 2, y = (a.y + b.y) / 2; move((pinch.x - x) / look.T, (pinch.y - y) / look.T); zoom(d / pinch.d, { x, y }); pinch = { d, x, y }; return; }
    if (!drag) return; if (dist(q, drag.from) > 9) drag.moved = true; if (drag.pan) { move((old.x - q.x) / look.T, (old.y - q.y) / look.T); return; }
    drag.q = q; drag.b = at(q); drag.late = true; dirty = true;
  }
  function up(id, lost) {
    if (!fingers.delete(id)) return; if (fingers.size) return; const d = drag; pinch = null; if (d && !d.multi && !d.pan && !lost) { refresh(); apply(); } drag = ghost = kill = lift = null; dirty = true; info();
  }
  function apply() {
    const shot = snapshot(s()), keep = () => { past.push(shot); if (past.length > MANY) past.shift(); changed = true; navigator.vibrate?.(12); buttons(); };
    if (lift) { if (lift.x === lift.b.x && lift.y === lift.b.y && lift.flip === !!lift.b.flip) return; const name = BUILDS[lift.b.type].name, why = moveTo(s(), lift.b, lift.x, lift.y, lift.flip); if (why) { say(`⚠️ ${why}`, 'no'); return; } keep(); say(`Moviste: ${name}.`, 'place'); return; }
    if (kill) {
      const n = kill.list.length, r = kill.trees.size; if (!n && !r) { say('Ahí no hay nada que quitar.', 'no'); return; }
      const name = n === 1 ? BUILDS[kill.list[0].type].name : `${n} piezas`; removeAll(s(), kill.list, kill.trees); keep();
      say(n ? `Quitaste: ${name}. Recuperaste los materiales.` : r > 1 ? 'Terreno despejado. Tu familia recogerá los troncos.' : 'Quitado.', 'remove'); return;
    }
    if (!ghost) return; if (ghost.why) { say(`⚠️ ${ghost.why}`, 'no'); return; }
    const { box } = ghost, single = toolOf(tool).how === 'one'; commit(s(), ghost); keep(); say(`✔️ ${toolOf(tool).name}${box && !single ? ` de ${box.w} × ${box.h}` : ''}. ¿No era ahí? Toca Deshacer.`, 'place');
  }
  function undo() { const shot = past.pop(); if (!shot) return; restore(s(), shot); drag = ghost = kill = lift = null; say('Deshecho.', 'tap'); buttons(); dirty = true; }
  function say(text, sound) { note = text; noteFor = performance.now() + 3600; info(); h.sound?.(sound); }

  // ---------- Botones e instrucciones ----------
  const priced = (cost, more) => Object.entries(cost).map(([k, n]) => { const have = s().inventory[k]; return `<span class="cost${have < n ? ' short' : ''}">${h.pic(LOOKS[k] || k)} ${n} ${ITEM_NAMES[k]}${more ? ` <small>(hay ${have})</small>` : ''}</span>`; }).join(' ');
  function info() { // solo textos propios, nunca datos guardados
    let html = note; const o = toolOf0();
    if (!note) {
      if (lift) html = lift.why ? `⚠️ ${lift.why}` : 'Suelta para dejarlo ahí.';
      else if (kill) { const n = kill.list.length, r = kill.trees.size; html = !n && !r ? 'Aquí no hay nada que quitar.' : `Suelta para quitar: <b>${n === 1 ? BUILDS[kill.list[0].type].name : n ? `${n} piezas` : r > 1 ? 'lo que creció ahí' : 'esto'}</b>`; }
      else if (ghost) html = ghost.why ? `⚠️ ${ghost.why}` : priced(ghost.cost, true);
      else html = `<b>${o.name}.</b> ${o.about}${o.cost ? ` ${priced(o.cost, true)}` : ''}`;
    }
    if (el('binfo').innerHTML !== html) el('binfo').innerHTML = html;
  }
  function toolOf0() {
    if (tool === 'move') return { name: 'Mover', about: 'Arrastra un mueble a otro lugar, o el suelo para mover la vista.' };
    if (tool === 'remove') return { name: 'Quitar', about: 'Toca lo que quieras quitar o arrastra para quitar varias cosas.' };
    return { ...toolOf(tool), cost: setSize(tool) ? setCost(tool) : BUILDS[tool]?.cost };
  }
  const thumb = id => (setSize(id) || id === 'room' || id === 'pen' ? `<img src="${thumbs[id] ||= plan().thumb(samplePieces(id))}" alt="">` : h.pic(id));
  function button(icon, label, on, fn, off) { const b = document.createElement('button'); b.innerHTML = `<i>${icon}</i>${label}`; b.classList.toggle('on', !!on); b.setAttribute('aria-pressed', !!on); b.disabled = !!off; b.onclick = fn; return b; }
  function choose(id, group = cat) { tool = id; cat = group; side = 0; note = ''; drag = ghost = kill = lift = null; h.sound?.('tap'); buttons(); info(); dirty = true; }
  function buttons() {
    const acting = tool === 'move' || tool === 'remove';
    el('bcats').replaceChildren(...CATALOG.map(c => button(h.pic(LOOKS[c.id]), c.name, !acting && c.id === cat, () => choose(c.items[0], c.id))), button('✋', 'Mover', tool === 'move', () => choose('move')), button('🧹', 'Quitar', tool === 'remove', () => choose('remove')));
    el('bitems').replaceChildren(...(acting ? [] : CATALOG.find(c => c.id === cat).items.filter(id => !BUILDS[id]?.rare || s().inventory[BUILDS[id].rare] > 0).map(id => button(thumb(id), toolOf(id).name, id === tool, () => choose(id)))));
    el('bitems').classList.toggle('many', el('bitems').children.length > 8); // en horizontal, con muchas piezas, en tres columnas
    const o = acting ? {} : toolOf(tool), spin = o.spin || o.how === 'path', label = o.how === 'path' ? `Ancho: ${wide}` : o.how === 'box' ? `Entrada: ${SIDES[side % 4]}` : 'Girar';
    el('bspin').innerHTML = `<i>${o.how === 'path' ? '↔️' : '🔄'}</i>${label}`; el('bspin').classList.toggle('ghost', !spin); el('bspin').disabled = !spin; el('bundo').disabled = !past.length; info();
  }
  el('bspin').onclick = () => { if (toolOf(tool).how === 'path') wide = 3 - wide; else side = (side + 1) % 4; h.sound?.('tap'); buttons(); refresh(); };
  el('bundo').onclick = undo; el('bdone').onclick = () => close(); el('bin').onclick = () => { zoom(1.25); }; el('bout').onclick = () => { zoom(0.8); };

  return {
    open, close, step, down, drift, up, undo, choose, zoom: k => zoom(k), get on() { return !!mode; }, get ready() { return mode === 'on'; }, redraw: () => { dirty = true; }, late: () => { if (drag?.late) { drag.late = false; refresh(); } }, cancel: () => { fingers.clear(); pinch = drag = ghost = kill = lift = null; dirty = true; info(); }, screen: (x, y) => plan().screen(look, x, y), look: () => look,
  };
}
