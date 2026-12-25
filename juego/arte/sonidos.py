"""Convierte las tomas de sonido en src/sonidos.js: recorta, iguala el volumen y comprime en Opus.

Uso: python3 arte/sonidos.py CARPETA
CARPETA tiene takes.wav (todas las tomas seguidas) e idx.json ({"chop_3": [inicio, largo], ...} en muestras).
Necesita numpy, scipy y ffmpeg. Las tomas originales no se guardan en el repositorio.
"""
import base64, json, subprocess, sys, wave
from pathlib import Path
import numpy as np
from scipy import signal

SR = 48000
# Efectos: qué tomas se usan (varias = se alternan) y, si hace falta, desde y hasta qué segundo.
FX = {
    'chop': [3], 'fall': [(1, .5, 2.2)], 'mine': [2, 1, 3], 'pick': [1, 3], 'water': [1, 3], 'hammer': [2, 3, 1], 'place': [3], 'built': [1], 'remove': [2],
    'stepGrass': [2, 1], 'stepWood': [(3, 0, .3), (1, 0, .3)], 'stepDirt': [1, 2], 'stepStone': [1, 2], 'stepSand': [2, 1], 'swim': [1, 2], 'splash': [1], 'flop': [2, 1],
    'eat': [1], 'drink': [(1, 0, .4), (2, .2, .7)], 'cook': [2], 'cast': [1], 'bite': [1], 'catch': [1],
    'nya': [2, 3, 1], 'giggle': [1, 2, 3], 'hearts': [4], 'arrive': [1], 'open': [2], 'tap': [(1, 0, .19)], 'no': [2], 'goal': [3],
    'doorOpen': [(2, .2, .75)], 'doorShut': [(2, 1.22, 1.95)],
    'chicken': [(1, 0, .92), 3], 'cow': [1, 2], 'sheep': [2, 1], 'pig': [2, 3], 'rooster': [3],
}
BRIGHT = {'stepWood': 14, 'stepStone': 10, 'stepDirt': 5, 'flop': 9, 'cow': 5, 'no': 5}  # dB de más arriba de 350 Hz: muy graves para la bocina de un teléfono
# Sonidos continuos: toma, corte de graves en Hz, realce de agudos en dB y, si el soplo de fondo tapa lo demás, desde qué Hz se conserva entero y cuántos dB se baja el resto.
LOOPS = {'day': (4, 250, 3, (2000, 15)), 'night': (1, 250, 3, (3400, 18)), 'river': (1, 120, 0, None), 'fire': (3, 150, 3, None), 'purr': (3, 70, 8, None)}
LOUD, PEAK, CROSS, EDGE = -17, -1.2, .7, .15  # volumen parejo, tope, cruce entre el final y el inicio, y margen a los lados (segundos)

db = lambda v: 20 * np.log10(max(float(v), 1e-9))
gain = lambda d: 10 ** (d / 20)
cut = lambda a, hz, n=2: signal.sosfilt(signal.butter(n, hz, 'highpass', fs=SR, output='sos'), a)

def shelf(a, hz, d):  # sube los agudos
    A, w = 10 ** (d / 40), 2 * np.pi * hz / SR; c, r = np.cos(w), np.sin(w) / 2 * np.sqrt(2) * 2 * np.sqrt(A)
    b = [A * (A + 1 + (A - 1) * c + r), -2 * A * (A - 1 + (A + 1) * c), A * (A + 1 + (A - 1) * c - r)]
    return signal.lfilter(b, [A + 1 - (A - 1) * c + r, 2 * (A - 1 - (A + 1) * c), A + 1 - (A - 1) * c - r], a)

def loud(a, win=.05):  # lo más fuerte que suena. ear: con audífonos; phone: en la bocina del teléfono, que casi no da graves
    n = max(1, min(len(a), int(win * SR))); m = lambda x: db(np.sqrt(signal.fftconvolve(x * x, np.ones(n) / n, 'same').max().clip(0)))
    return m(cut(shelf(a, 1700, 4), 60)), m(cut(shelf(a, 1700, 4), 450))

def level(a, target, win=.05):  # iguala el volumen para la bocina sin que retumbe en audífonos, y redondea los picos
    ear, phone = loud(a, win); a = a * gain(min(target - phone, target + 5 - ear)); top, knee = gain(PEAK), gain(PEAK - 5); over = np.abs(a) > knee
    a = a.copy(); a[over] = np.sign(a[over]) * (knee + (top - knee) * np.tanh((np.abs(a[over]) - knee) / (top - knee))); return a

def calm(a, hz, d):  # deja enteros los trinos y grillos y baja el soplo que hay debajo
    top = signal.sosfiltfilt(signal.butter(3, hz, 'highpass', fs=SR, output='sos'), a); return signal.sosfiltfilt(signal.butter(3, 9000, fs=SR, output='sos'), top + (a - top) * gain(-d))

def trim(a):  # quita el silencio de los lados
    e = np.sqrt(signal.fftconvolve(a * a, np.ones(240) / 240, 'same').clip(0)); floor = np.percentile(e, 8); top = e.max()
    on = np.argmax(e > max(top * gain(-30), floor * 1.6)); end = len(e) - np.argmax(e[::-1] > max(top * gain(-42), min(floor * 1.5, top * .1)))
    a = a[max(0, on - int(.004 * SR)):end + int(.05 * SR)].copy(); i, o = int(.003 * SR), min(len(a) // 3, int(.06 * SR)); a[:i] *= np.linspace(0, 1, i); a[-o:] *= np.linspace(1, 0, o) ** 2; return a

def loop(a):  # une el final con el inicio y repite un poco a cada lado, para que el compresor no deje costura
    x = int(CROSS * SR); k = np.linspace(0, np.pi / 2, x); body = a[:-x].copy(); body[:x] = body[:x] * np.sin(k) + a[-x:] * np.cos(k); e = int(EDGE * SR); return np.concatenate([body[-e:], body, body[:e]]), len(body) / SR

def pack(a, rate):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libopus', '-b:a', rate, '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', '-f', 'ogg', '-'], input=a.astype('<f4').tobytes(), capture_output=True, check=True).stdout
    return base64.b64encode(raw).decode()

def main(folder):
    with wave.open(str(folder / 'takes.wav')) as w: assert w.getframerate() == 44100 and w.getnchannels() == 1; A = np.frombuffer(w.readframes(w.getnframes()), '<i2') / 32768
    index = json.loads((folder / 'idx.json').read_text()); total = 0
    def take(name, n, a=0, b=99): o, l = index[f'{name}_{n}']; x = signal.resample_poly(A[o:o + l], 160, 147); return x[int(a * SR):int(b * SR)]
    def note(name, a, data): nonlocal total; total += len(data); ear, phone = loud(a, .05); print(f'{name:12} {len(a) / SR:5.2f} s  audífonos {ear:6.1f}  bocina {phone:6.1f}  pico {db(np.abs(a).max()):5.1f}  {len(data) / 1024:6.1f} KB')
    fx, loops = {}, {}
    for name, takes in FX.items():
        fx[name] = []
        for t in takes:
            a = level(trim(shelf(cut(take(name, *(t if isinstance(t, tuple) else (t,))), 70), 350, BRIGHT.get(name, 0))), LOUD); data = pack(a, '56k'); fx[name].append(data); note(f'{name}_{t[0] if isinstance(t, tuple) else t}', a, data)
    for name, (n, low, high, hiss) in LOOPS.items():
        a = cut(take(name, n), low, 4); a = shelf(calm(a, *hiss) if hiss else a, 1800 if name != 'purr' else 280, high); a, length = loop(level(a, LOUD - 8, .4)); data = pack(a, '48k'); loops[name] = dict(data=data, from_=EDGE, to=round(EDGE + length, 4)); note(name, a, data)
    text = lambda o: json.dumps(o, separators=(',', ':')).replace('"from_"', '"from"')
    out = Path(__file__).resolve().parent.parent / 'src' / 'sonidos.js'
    out.write_text('// Generado por arte/sonidos.py. No editar a mano.\nexport const SOUNDS = ' + text(fx) + ';\nexport const LOOPS = ' + text(loops) + ';\n'); print(f'{out.name}: {total / 1024:.0f} KB')

if __name__ == '__main__': main(Path(sys.argv[1]))
