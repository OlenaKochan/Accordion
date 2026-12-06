"""
Підготовка справжніх семплів акордеона для застосунку.

Джерело: FluidR3_GM SoundFont (Frank Wen), нотні файли якого відрендерено
в проєкті gleitz/midi-js-soundfonts:
    https://github.com/gleitz/midi-js-soundfonts  (FluidR3_GM, ліцензія CC BY 3.0)
Інструменти:
    accordion        -> A  (італійський акордеон, «мокрий» мюзет із биттям)
    tango_accordion  -> T  (бандонеонний / сухий тембр без мюзету)

Що робить скрипт (потрібні Python 3, numpy, ffmpeg):
  1. Завантажує accordion-mp3.js і tango_accordion-mp3.js (у них є КОЖНА нота).
  2. Бере кожну другу ноту (C1, D1, E1 … C8), тож рушію доводиться
     зсувати висоту щонайбільше на 1 півтон — тембр не «пливе».
  3. Для кожної ноти залишає природну атаку та робить безшовну петлю
     (довжину петлі підібрано за максимальною схожістю звуку + перехресне згасання), щоб нота могла
     звучати скільки завгодно довго без клацання.
  4. Вирівнює гучність і зберігає 16-бітні WAV 32 кГц у audio/ + audio/samples.json.

Запуск:  python tools/build_samples.py
"""
import base64
import json
import os
import re
import subprocess
import urllib.request
import wave

import numpy as np

SR = 32000
BASE = "https://raw.githubusercontent.com/gleitz/midi-js-soundfonts/gh-pages/FluidR3_GM/"
SOURCES = {"A": "accordion", "T": "tango_accordion"}
# мюзет-семпл у середньому звучить на ~8 центів вище — компенсуємо
TUNE_CENTS = {"A": 8, "T": 0}
MIDI_FROM, MIDI_TO, STEP = 24, 108, 2
ATTACK_KEEP = 0.30      # скільки секунд природної атаки до початку петлі
LOOP_MIN, LOOP_MAX = 0.35, 1.6   # межі пошуку довжини петлі, с
XFADE = 0.06            # перехресне згасання на стику петлі, с
TARGET_RMS = 0.11

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "audio")
CACHE = os.path.join(HERE, ".cache")
NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"]


def note_name(m):
    return NAMES[m % 12] + str(m // 12 - 1)


def fetch(inst):
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, inst + "-mp3.js")
    if not os.path.exists(path):
        urllib.request.urlretrieve(BASE + inst + "-mp3.js", path)
    text = open(path, encoding="utf-8").read()
    return dict(re.findall(r'"([A-G]b?\d)":\s*"data:audio/mp3;base64,([^"]+)"', text))


def decode(b64):
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-f", "mp3", "-i", "pipe:0", "-ac", "1", "-ar", str(SR), "-f", "f32le", "pipe:1"],
        input=base64.b64decode(b64), capture_output=True, check=True).stdout
    return np.frombuffer(raw, "<f4").astype(np.float64)


def make_loop(x, midi):
    start = int(np.argmax(np.abs(x) > 1e-3))          # без тиші на початку
    x = x[start:]
    ls = int(ATTACK_KEEP * SR)
    cf = int(XFADE * SR)
    # Шукаємо довжину петлі, за якої звук повторюється найточніше
    # (нормована кореляція фрагмента після стику з фрагментом перед початком петлі).
    w = 4096
    ref = x[ls - w:ls]
    lo, hi = int(LOOP_MIN * SR), int(LOOP_MAX * SR)
    seg = x[ls + lo - w:ls + hi]
    n = len(seg) + w
    corr = np.fft.irfft(np.fft.rfft(seg, n) * np.conj(np.fft.rfft(ref, n)), n)[:len(seg) - w + 1]
    energy = np.sqrt(np.convolve(seg ** 2, np.ones(w), "valid"))
    corr = corr / (energy * np.linalg.norm(ref) + 1e-12)
    k = int(np.argmax(corr))
    best = float(corr[k])
    le = ls + lo + k
    y = x[:le].copy()
    # точний збіг — короткий лінійний стик; неточний — довший рівнопотужний стик
    if best < 0.9:
        cf = int(0.16 * SR)
        t = np.arange(cf) / cf
        a, b = np.cos(t * np.pi / 2), np.sin(t * np.pi / 2)
    else:
        t = np.arange(cf) / cf
        a, b = 1 - t, t
    y[le - cf:le] = x[le - cf:le] * a + x[ls - cf:ls] * b            # безшовний стик
    y[:64] *= np.linspace(0, 1, 64)                                  # без клацання на старті
    rms = np.sqrt(np.mean(y[ls:le] ** 2))
    y *= TARGET_RMS / max(rms, 1e-9)
    peak = np.max(np.abs(y))
    if peak > 0.97:
        y *= 0.97 / peak
    return y, ls, le, best


def write_wav(path, y):
    data = np.clip(y * 32767, -32768, 32767).astype("<i2")
    with wave.open(path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(data.tobytes())


def main():
    os.makedirs(OUT, exist_ok=True)
    for f in os.listdir(OUT):
        if f.endswith(".wav"):
            os.remove(os.path.join(OUT, f))
    meta = {"sampleRate": SR, "source": "FluidR3_GM via gleitz/midi-js-soundfonts (CC BY 3.0)", "reeds": {}}
    for key, inst in SOURCES.items():
        notes = fetch(inst)
        lst = []
        for m in range(MIDI_FROM, MIDI_TO + 1, STEP):
            x = decode(notes[note_name(m)])
            y, ls, le, corr = make_loop(x, m)
            fn = f"{key}_{m:03d}.wav"
            write_wav(os.path.join(OUT, fn), y)
            lst.append({"midi": m, "file": fn, "freq": round(440.0 * 2 ** ((m - 69 + TUNE_CENTS[key] / 100) / 12), 4),
                        "loopStart": round(ls / SR, 6), "loopEnd": round(le / SR, 6)})
            print(inst, note_name(m), "loop corr", round(corr, 3))
        meta["reeds"][key] = lst
    with open(os.path.join(OUT, "samples.json"), "w") as fh:
        json.dump(meta, fh, indent=1)
    print("ok")


if __name__ == "__main__":
    main()
