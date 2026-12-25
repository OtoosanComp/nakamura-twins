// Lo que presta la app de Android (carpeta android/) cuando el juego corre dentro de ella: guardar en archivos, portapapeles, girar y temperatura. En el navegador, phone es null.
export const phone = globalThis.Telefono || null;
export const phoneStore = phone && { getItem: k => phone.leer(k) || null, setItem: (k, v) => { if (!phone.guardar(k, v)) throw new Error('No se pudo guardar'); }, removeItem: k => phone.guardar(k, '') };
export function phoneState() { try { return phone ? JSON.parse(phone.estado()) : null; } catch { return null; } } // { temp, nivel, modelo, android }

export function phoneEdges() { try { return JSON.parse(phone.bordes()); } catch { return [0, 0, 0, 0]; } } // lo que tapa la cámara: izquierda, arriba, derecha, abajo

// Código para llevar una partida de un lado a otro: el guardado comprimido, en letras y números.
const MARK_CODE = 'FTN1-';
const squeeze = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
export async function packSave(text) {
  const bytes = await squeeze(new TextEncoder().encode(text), new CompressionStream('deflate')); let t = ''; for (let i = 0; i < bytes.length; i += 4096) t += String.fromCharCode(...bytes.subarray(i, i + 4096));
  return MARK_CODE + btoa(t).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export async function unpackSave(code) { // null: no es un código, o llegó incompleto
  try {
    const t = String(code).replace(/\s+/g, ''), at = t.indexOf(MARK_CODE); if (at < 0 || t.length > 2e6) return null;
    const bytes = Uint8Array.from(atob(t.slice(at + MARK_CODE.length).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)); return JSON.parse(new TextDecoder().decode(await squeeze(bytes, new DecompressionStream('deflate'))));
  } catch { return null; }
}

// Informe de prueba: qué tan fluido va y cuánto se calienta el teléfono, minuto a minuto. Solo cuenta lo jugado y vive mientras el juego está abierto.
export function createProbe(read = phoneState) {
  const minutes = []; let m = null, start = null, last = null, next = 0;
  return {
    get heat() { return last?.temp; },
    frame(gap, work, fps) { // gap: milisegundos desde el cuadro anterior. work: los que se tardó en hacerlo
      if (!m || m.time >= 60000) { m = { n: 0, time: 0, work: 0, worst: 0, slow: 0, temp: null }; minutes.push(m); if (minutes.length > 180) minutes.shift(); next = 0; }
      m.n++; m.time += gap; m.work += work; m.worst = Math.max(m.worst, work); if (gap > 1600 / fps + 4) m.slow++;
      if (m.time >= next) { next = m.time + 10000; last = read() || last; start ||= last; if (last) m.temp = Math.max(m.temp ?? -99, last.temp); }
    },
    report(lines) {
      const sum = k => minutes.reduce((a, o) => a + o[k], 0), n = sum('n'), one = v => v.toFixed(1); if (!n) return 'Todavía no hay datos: juega un minuto y vuelve.';
      return [...lines, `Jugado: ${Math.round(sum('time') / 60000)} min · ${Math.round(n * 1000 / sum('time'))} FPS de promedio · ${one(sum('work') / n)} ms por cuadro, el peor ${Math.round(Math.max(...minutes.map(o => o.worst)))} ms`, `Tirones: ${one(sum('slow') * 100 / n)} % de los cuadros`,
        ...(start ? [`Temperatura: ${one(start.temp)} → ${one(last.temp)} °C, máxima ${one(Math.max(...minutes.map(o => o.temp ?? -99)))} · Batería: ${start.nivel} → ${last.nivel} %`, `${last.modelo} · Android ${last.android}`] : []),
        `Por minuto (FPS/ms${start ? '/°C' : ''}): ${minutes.map(o => `${Math.round(o.n * 1000 / o.time)}/${one(o.work / o.n)}${o.temp === null ? '' : '/' + one(o.temp)}`).join(' ')}`].join('\n');
    },
  };
}
