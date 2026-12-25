"""Convierte las voces y las canciones en src/voces.js y src/musica.js.

Uso: python3 arte/voces.py CARPETA
CARPETA tiene, por cada voz, sus frases (tsuki.mp3) dos tomas de onomatopeyas (tsuki1.mp3, tsuki2.mp3) y una de frases más nuevas (tsuki3.mp3), frases.json con el segundo en que empieza cada frase, y las canciones
(morning, midday, evening y night.mp3). Las tomas originales no se guardan en el repositorio.
"""
import base64, json, subprocess, sys
from pathlib import Path
import numpy as np
from scipy import signal
from sonidos import SR, cut, db, gain, level, loud, pack, trim

LINES = ['hi', 'thirst', 'hunger', 'sleepy', 'thanks', 'fish', 'hug', 'play', 'got', 'built', 'angry', 'night', 'alone', 'born', 'smell']
LINES = {'tsuki': LINES + ['dance', 'love'], 'yami': LINES + ['dance', 'love'], 'kid': LINES + ['again', 'hen']}
# Onomatopeyas: cuál es cada una y desde y hasta qué segundo, en cada toma. Las que se repiten son variantes que se alternan.
ADULT, KID = ['nya', 'nyaa', 'nya', 'nyaAsk', 'purr', 'giggle', 'hmpf', 'yawn', 'water', 'food', 'loveNya'], ['nya', 'papa', 'mama', 'nyaAsk', 'yay', 'giggle', 'hmpf', 'yawn', 'water', 'hungry', 'food']
SHORT = {
    'tsuki1': (ADULT, [(.3, 1.1), (2.2, 3.1), (3.96, 4.5), (5.3, 5.84), (6.6, 9.8), (10.62, 11.9), (12.4, 12.98), (13.7, 16.86), (17.7, 18.42), (19.36, 20.08), (20.95, 22.16)]),
    'tsuki2': (ADULT, [(.2, 1.02), (1.96, 2.86), (3.46, 4.02), (4.68, 5.22), (5.8, 8.2), (9.02, 9.78), (10.46, 10.9), (11.56, 14.54), (15.4, 16.1), (16.96, 17.6), (18.84, 19.92)]),
    'yami1': (ADULT, [(.04, .82), (1.8, 2.66), (3.54, 4.42), (5.28, 5.6), (6.24, 9.24), (9.42, 10.86), (11.4, 12), (12.68, 15.78), (16.66, 17.46), (18.04, 18.97), (19.48, 20.8)]),
    'yami2': (ADULT, [(.04, .86), (2.12, 3.02), (3.7, 4.66), (5.31, 5.84), (6.3, 9.4), (9.5, 10.46), (10.6, 12), (12.68, 15.7), (16.52, 17.93), (17.95, 18.8), (19.32, 20.56)]),
    'kid1': (KID, [(.08, .8), (2.26, 3.06), (4.28, 5.14), (5.79, 6.4), (7.3, 8.18), (8.8, 9.78), (10.49, 11.06), (11.92, 14.9), (15.64, 16.48), (17.24, 18.25), (18.76, 19.68)]),
    'kid2': (KID, [(.08, .8), (2.28, 3.14), (4.58, 5.38), (6.34, 6.82), (8.16, 9.94), (10.44, 11.7), (12.4, 13.14), (14.12, 17.02), (17.84, 18.86), (19.62, 20.42), (21.15, 22.08)]),
    # Frases de la 0.14, en una toma aparte por voz.
    'tsuki3': (['brush', 'ok'], [(.12, 2.6), (3.75, 5.6)]), 'yami3': (['brush', 'ok'], [(.04, 2.3), (3.1, 4.96)]), 'kid3': (['ok'], [(.1, 2.32)]),
}
SONGS = {'morning': (360, 660), 'midday': (660, 960), 'evening': (960, 1200), 'night': (1200, 360)}  # de qué minuto a qué minuto del día suena cada una

def read(path, channels=1):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-ac', str(channels), '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    a = np.frombuffer(raw, '<f4').astype(np.float64); return a if channels == 1 else a.reshape(-1, channels)

def envelope(a, win=.03): n = int(win * SR); return np.sqrt(signal.fftconvolve(a * a, np.ones(n) / n, 'same').clip(0))

def split(a, starts):  # corta entre frases, en lo más callado del segundo anterior a cada inicio
    e = envelope(a, .08); cuts = [0]
    for t in starts[1:]: lo = int((t - .7) * SR); cuts.append(lo + int(np.argmin(e[lo:int((t + .06) * SR)])))
    return [a[i:j] for i, j in zip(cuts, cuts[1:] + [len(a)])]

def clean(a): return level(trim(cut(a, 90)), -16)

def song(path):  # volumen parejo entre las cuatro, según lo que suena la mayor parte del tiempo
    a = read(path, 2); mono = cut(a.mean(1), 60); e = envelope(mono, .4); body = np.sqrt((e[e > e.max() * .1] ** 2).mean()); a = a * min(gain(-20 - db(body)), gain(-1.5) / np.abs(a).max())
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'libopus', '-b:a', '64k', '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', '-f', 'ogg', '-'], input=a.astype('<f4').tobytes(), capture_output=True, check=True).stdout
    return base64.b64encode(raw).decode(), len(a) / SR, db(body)

def main(folder):
    starts = json.loads((folder / 'frases.json').read_text()); voices, out = {}, Path(__file__).resolve().parent.parent / 'src'; dump = lambda o: json.dumps(o, separators=(',', ':'))
    for who, names in LINES.items():
        say = voices[who] = {}; report = []
        for name, a in zip(names, split(read(folder / f'{who}.mp3'), starts[who])): a = clean(a); say[name] = [pack(a, '36k')]; report.append(f'{name} {len(a) / SR:.1f}')
        for take in (who + '1', who + '2', who + '3'):
            whole = read(folder / f'{take}.mp3')
            for name, (i, j) in zip(*SHORT[take]):
                a = clean(whole[int(i * SR):int(j * SR)]); say.setdefault(name, []).append(pack(a, '40k')); report.append(f'{name} {len(a) / SR:.2f} ({loud(a)[1]:.0f})')
        print(who, '·'.join(report))
    text = '// Generado por arte/voces.py. No editar a mano.\nexport const VOICES = ' + dump(voices) + ';\n'; (out / 'voces.js').write_text(text); print(f'voces.js: {len(text) / 1024:.0f} KB')
    songs = {}
    for name, (a, b) in SONGS.items(): data, length, was = song(folder / f'{name}.mp3'); songs[name] = {'from': a, 'to': b, 'data': data}; print(f'{name}: {length:.0f} s, estaba en {was:.1f} dB, {len(data) / 1024:.0f} KB')
    text = '// Generado por arte/voces.py. No editar a mano.\nexport const SONGS = ' + dump(songs) + ';\n'; (out / 'musica.js').write_text(text); print(f'musica.js: {len(text) / 1024:.0f} KB')

if __name__ == '__main__': main(Path(sys.argv[1]))
