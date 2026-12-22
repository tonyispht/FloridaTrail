"""Foundry: Florida recordings (CC0, freesound.org) cut and levelled for the game, plus a synthesised alligator bellow.
usage: python3 -I florida_sounds.py <dir with crane/frogs/surf/gull/wade/carolinawren/osprey .mp3> <assets/snd>"""
import sys, subprocess, json, numpy as np
SRC, OUT = sys.argv[1], sys.argv[2]; SR = 32000
def rd(n, ch=1, af='anull'): r = subprocess.run(['ffmpeg', '-v', 'error', '-t', '400', '-i', f'{SRC}/{n}.mp3', '-af', af, '-ac', str(ch), '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout; return np.frombuffer(r, np.float32).reshape(-1, ch).copy()
def wr(n, x, kb): subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', str(x.shape[1]), '-i', '-', '-b:a', f'{kb}k', '-ar', str(SR), f'{OUT}/{n}.mp3'], input=x.astype(np.float32).tobytes(), check=True); print(n, round(len(x) / SR, 1), 's')
def env(x, h=640): m = (np.abs(x) ** 2).mean(1); k = len(m) // h; return np.sqrt(m[:k * h].reshape(k, h).mean(1) + 1e-12)
def fade(x, a, b): n, m = int(a * SR), int(b * SR); x[:n] *= np.linspace(0, 1, n)[:, None] ** 2; x[-m:] *= np.linspace(1, 0, m)[:, None] ** 1.5; return x
for n, (lo, hi, L) in dict(crane=(500, 5000, 6), carolinawren=(1500, 9000, 4), osprey=(1500, 9000, 5), gull=(700, 7000, 5)).items():
    x = rd(n, 1, f'highpass=f={lo}:p=2,lowpass=f={hi}:p=2,afftdn=nr=16:nf=-38:tn=1'); e = env(x); w = min(len(e) - 1, int(L * SR / 640)); c = np.convolve(e, np.ones(w), 'valid'); i = max(0, int(np.argmax(c)) - 6) * 640; y = fade(x[i:i + int(L * SR)].copy(), .08, .7); wr(n, y / np.percentile(np.abs(y), 99.7) * .6, 56)
for n, af, L, ch in (('frogs', 'highpass=f=150', 26, 2), ('surf', 'highpass=f=50', 28, 2)):
    x = rd(n, ch, af); e = env(x, 3200); w = min(len(e) - 1, int(L * 10)); d = np.log(e + 1e-6); best = min(range(0, max(1, len(e) - w), 5), key=lambda i: d[i:i + w].std() + .5 * (d[i:i + w].max() - np.median(d[i:i + w]))); y = x[best * 3200:best * 3200 + int(L * SR)]; y = y / np.sqrt((y ** 2).mean()) * .11; wr(n, np.tanh(y * 1.1) / 1.1, 80)
x = rd('wade', 1, 'highpass=f=110'); h = 320; e = env(x, h); sm = np.convolve(e, np.ones(13) / 13, 'same'); pk = []
for i in np.argsort(sm)[::-1]:
    if len(pk) >= 14: break
    if 24 < i < len(e) - 46 and all(abs(i - j) > 40 for j in pk): pk.append(int(i))
out = []
for i in pk: s = fade(x[(i - 10) * h:(i - 10) * h + int(.44 * SR)].copy(), .012, .16); s = s / (np.sqrt((s ** 2).mean()) + 1e-9) * .13; out.append(np.vstack([np.clip(s, -.95, .95), np.zeros((int(.45 * SR) - len(s), 1), np.float32)]))
wr('stepwade', np.vstack(out), 64)
# a bull alligator: a deep, rough, growling roar repeated four times (synthesised)
rng = np.random.default_rng(5); parts = []
for k in range(4):
    n = int(SR * (1.25 + .1 * k)); t = np.arange(n) / SR; T = n / SR; f = 62 + 26 * np.sin(np.pi * t / T) - 9 * t / T; ph = np.cumsum(2 * np.pi * f / SR); am = .55 + .45 * np.sign(np.sin(2 * np.pi * 23 * t + .6 * np.sin(2 * np.pi * 3 * t))) * .9; am = np.convolve(am, np.ones(220) / 220, 'same')
    y = sum(np.sin(ph * h + rng.random() * 6) / h ** .72 for h in range(1, 15)) + .6 * np.convolve(rng.standard_normal(n), np.ones(24) / 24, 'same') * 3; y *= am * np.sin(np.pi * np.clip(t / T, 0, 1)) ** .7; parts += [y * (.7 + .1 * k), np.zeros(int(SR * .45))]
y = np.concatenate(parts); y = np.tanh(y / np.abs(y).max() * 2.2)[:, None]; wr('gator', fade(y, .05, .4) * .75, 56)
