#!/usr/bin/env python3
"""Packs the few real recordings of the game (all CC0, see public/THIRD_PARTY_NOTICES.txt) into public/assets/audio/real.json: two MP3 files as base64
plus a table where each sound starts. Everything else is worked out by src/audio. The page adds them to the calculated sounds when they arrive.
  python3 tools/pack_sounds.py KENNEY_DIR GUN_DIR BIRDS_AND_WIND_DIR
Sources: github.com/kapishdima/soundcn (assets/kenney_*), github.com/Deases/GunLib (sounds), github.com/rafaelmardojai/blanket (data/resources/sounds)."""
import base64, json, os, subprocess, sys, tempfile, wave
import numpy as np
from scipy import signal
K, G, B = sys.argv[1:4]; SR = 44100; GAP = 0.09
def load(p, sr=SR): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-f', 'f32le', '-ac', '1', '-ar', str(sr), '-'], capture_output=True, check=True).stdout, np.float32).astype(np.float64)
def trim(x, sec, sr=SR):
    pk = np.abs(x).max(); i = max(0, int(np.argmax(np.abs(x) > 0.03 * pk)) - int(0.001 * sr)); x = x[i:i + int(sec * sr)]; e = np.sqrt(np.convolve(x * x, np.ones(441) / 441, 'same')); j = len(x) - int(np.argmax(e[::-1] > 0.004 * pk)); x = x[:max(j, int(0.03 * sr))].copy()
    n = min(len(x) // 3, int(0.02 * sr)); x[-n:] *= np.linspace(1, 0, n); return x / (np.abs(x).max() + 1e-9) * 0.9
def mp3(x, sr, rate):
    with tempfile.TemporaryDirectory() as d:
        w = wave.open(d + '/a.wav', 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes((np.clip(x, -1, 1) * 32767).astype('<i2').tobytes()); w.close()
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', d + '/a.wav', '-c:a', 'libmp3lame', '-b:a', rate, '-map_metadata', '-1', d + '/a.mp3'], check=True); return base64.b64encode(open(d + '/a.mp3', 'rb').read()).decode()
five = lambda n: [f'{K}/{n}_{i:03d}.ogg' for i in range(5)]
SHORT = { 'step_hard': (five('footstep_concrete'), 0.3), 'step_wood': (five('footstep_wood'), 0.35), 'step_grass': (five('footstep_grass'), 0.42), 'step_sand': (five('footstep_snow'), 0.42), 'step_carpet': (five('footstep_carpet'), 0.3), 'cloth': ([f'{K}/cloth{i}.ogg' for i in (1, 2, 3, 4)], 0.62),
  'handle': ([f'{K}/{n}.ogg' for n in ('clothBelt', 'clothBelt2', 'handleSmallLeather')], 0.5), 'mag_in': ([f'{K}/metalLatch.ogg'], 0.35), 'dry': ([f'{K}/metalClick.ogg'], 0.2), 'plate': (five('impactPlate_heavy'), 0.5), 'gun_rifle': ([f'{G}/ak47_shot.ogg'], 0.5), 'gun_sniper': ([f'{G}/awp_shot.ogg'], 0.8), 'gun_pistol': ([f'{G}/deagle_shot.ogg'], 0.4) }
out = [np.zeros(int(0.1 * SR))]; at = 0.1; table = {}
for n, (files, sec) in SHORT.items():
    table[n] = []
    for f in files: x = trim(load(f), sec); table[n].append([round(at, 4), round(len(x) / SR, 4)]); out += [x, np.zeros(int(GAP * SR))]; at += (len(x) + int(GAP * SR)) / SR
# birds: the fourteen seconds with the liveliest song and the least rumble
sr2 = 32000; b = load(f'{B}/birds.ogg', sr2); hi = signal.sosfilt(signal.butter(4, [2000, 9000], 'band', fs=sr2, output='sos'), b); lo = signal.sosfilt(signal.butter(4, 700, 'low', fs=sr2, output='sos'), b); w = int(14 * sr2); best = max(range(0, len(b) - w, sr2), key=lambda i: np.std(np.abs(hi[i:i + w:16])) / (np.sqrt(np.mean(lo[i:i + w] ** 2)) * 3 + np.sqrt(np.mean(hi[i:i + w] ** 2)) + 1e-9))
birds = signal.sosfilt(signal.butter(4, 900, 'high', fs=sr2, output='sos'), b[best:best + w]); wind = load(f'{B}/wind.ogg', sr2)[int(1.5 * sr2):int(12.5 * sr2)]; loops, lt, t = [], {}, 0.1; loops.append(np.zeros(int(0.1 * sr2)))
for n, x in (('birdsong', birds), ('breeze', wind)): x = x / np.abs(x).max() * 0.85; lt[n] = [[round(t, 4), round(len(x) / sr2, 4)]]; loops += [x, np.zeros(int(0.1 * sr2))]; t += len(x) / sr2 + 0.1
data = { 'about': 'Real recordings, all CC0 1.0. Sources: THIRD_PARTY_NOTICES.txt', 'short': { 'sr': SR, 'at': table, 'mp3': mp3(np.concatenate(out), SR, '96k') }, 'loops': { 'sr': sr2, 'at': lt, 'mp3': mp3(np.concatenate(loops), sr2, '64k') } }
p = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../public/assets/audio/real.json'); json.dump(data, open(p, 'w'), separators=(',', ':')); print('birds from', best / sr2, 's;', round(at, 1), 's short,', round(t, 1), 's loops,', os.path.getsize(p) // 1024, 'KB')
