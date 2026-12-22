#!/usr/bin/env python3
"""Paints the Florida leaf atlases (no photographs needed): usage florida_sprays.py OUT_DIR [names]
Each is a 2x2 atlas growing from the bottom centre of its cell, like the scanned ones: <name>-<size>-c.webp colour, -n.webp R normal x, G alpha, B normal y."""
import sys, math, random, cairocffi as cairo, cv2, numpy as np
OUT = sys.argv[1]; ONLY = sys.argv[2:]; S = 512
class Cell:
    def __init__(s, seed):
        s.r = random.Random(seed); mk = lambda: cairo.ImageSurface(cairo.FORMAT_ARGB32, S, S); s.c, s.n = mk(), mk(); s.C, s.N = cairo.Context(s.c), cairo.Context(s.n)
        for q in (s.C, s.N): q.set_line_cap(cairo.LINE_CAP_ROUND); q.set_line_join(cairo.LINE_JOIN_ROUND)
    def both(s, path, col, nrm, a=1):
        path(s.C); s.C.set_source_rgba(*[max(0, min(1, v)) for v in col], a); s.C.fill(); path(s.N); s.N.set_source_rgba(.5 + nrm[0] * .5, 0, .5 + nrm[1] * .5, a); s.N.fill()
    def blade(s, x0, y0, x1, y1, w, col, bend=0, tip=.05, mid=None, base=.3, ridge=.5, peak=.35):
        """a tapering leaf from base to tip, lit as a shallow V: left half and right half lean apart"""
        dx, dy = x1 - x0, y1 - y0; L = math.hypot(dx, dy) or 1; nx, ny = -dy / L, dx / L; n = 12; P = []
        for i in range(n + 1):
            t = i / n; b = bend * L * math.sin(t * math.pi / 2) ** 2 * t; cx, cy = x0 + dx * t + nx * b, y0 + dy * t + ny * b
            k = (base + (1 - base) * min(1, t / peak)) if t < peak else (tip + (1 - tip) * (1 - ((t - peak) / (1 - peak)) ** 1.7)); P.append((cx, cy, w * .5 * k))
        for side in (-1, 1):
            def path(q, side=side):
                q.move_to(P[0][0], P[0][1])
                for cx, cy, k in P: q.line_to(cx, cy)
                for cx, cy, k in reversed(P): q.line_to(cx + nx * k * side, cy + ny * k * side)
                q.close_path()
            sh = 1.1 if side * nx - ny * side * .6 > 0 else .82
            s.both(path, [v * sh for v in col], (nx * side * ridge, -ny * side * ridge))
        if mid:
            q = s.C; q.move_to(*P[0][:2]); [q.line_to(a, b) for a, b, _ in P[:-1]]; q.set_source_rgba(*mid, .7); q.set_line_width(max(1, w * .1)); q.stroke()
    def line(s, pts, w0, w1, col, nrm=(0, .2)):
        for i in range(len(pts) - 1):
            t = i / max(1, len(pts) - 2); w = w0 + (w1 - w0) * t
            for q, c in ((s.C, col), (s.N, (.5 + nrm[0] * .5, 0, .5 + nrm[1] * .5))): q.move_to(*pts[i]); q.line_to(*pts[i + 1]); q.set_line_width(w); q.set_source_rgba(*c[:3], 1); q.stroke()
    def dot(s, x, y, rx, ry, a, col, nrm=(0, 0)):
        def path(q): q.save(); q.translate(x, y); q.rotate(a); q.scale(rx, ry); q.arc(0, 0, 1, 0, 6.2832); q.restore()
        s.both(path, col, nrm)
def jit(r, c, k=.12): v = 1 + (r.random() - .5) * 2 * k; return [c[0] * v * (1 + (r.random() - .5) * k), c[1] * v, c[2] * v * (1 + (r.random() - .5) * k)]
def fan(s, n, spread, R, w, col, tips, stem, hub, droop=.12, split=.55):
    r = s.r; cx, cy = S / 2, S - 4 - hub; s.line([(cx, S), (cx + r.uniform(-4, 4), S - hub * .5), (cx, cy)], 9, 7, stem); order = sorted(range(n), key=lambda i: -abs(i - (n - 1) / 2) + r.random())
    for i in order:
        t = i / (n - 1) * 2 - 1; a = t * spread; L = R * (1 - .26 * abs(t) ** 2.2) * r.uniform(.93, 1.05); x1, y1 = cx + math.sin(a) * L, cy - math.cos(a) * L; c = jit(r, col, .16)
        s.blade(cx + math.sin(a) * 6, cy - math.cos(a) * 6, x1, y1, w * r.uniform(.9, 1.1), c, bend=t * droop + r.uniform(-.04, .04), base=.16, tip=.02, peak=split, ridge=.7, mid=[v * 1.35 + .03 for v in c])
        if r.random() < tips: q = .82; s.blade(cx + math.sin(a) * L * q, cy - math.cos(a) * L * q, x1, y1, w * .35, (.5, .42, .2), base=.7)
def sabal(s): fan(s, 34, 2.15, 268, 21, (.16, .3, .09), .1, (.33, .42, .18), 190, droop=.2)
def palmetto(s): fan(s, 23, 1.75, 235, 25, (.15, .33, .16), .16, (.4, .45, .2), 190, droop=.07, split=.42)
def deadfan(s): fan(s, 30, 1.5, 270, 20, (.42, .31, .18), .2, (.4, .3, .18), 190, droop=.35)
def cypress(s):
    r = s.r
    def twig(x, y, a, L, d):
        n = 14; pts = [(x + math.sin(a) * L * i / n + math.sin(a + 1.6) * L * .05 * math.sin(i * .5), y - math.cos(a) * L * i / n + (i / n) ** 2 * L * .1) for i in range(n + 1)]; s.line(pts, 4 - d * 1.3, 1.4, (.32, .25, .16) if d < 2 else (.3, .42, .13))
        if d < 2:
            for i in range(2 if d == 0 else 1, n, 1): t = i / n; q = 1 if i % 2 else -1; twig(*pts[i], a + q * r.uniform(.6, .95), L * (.5 if d == 0 else .36) * (1.05 - t * .62) * r.uniform(.8, 1.15), d + 1)
        if d >= 1:
            for i in range(1, n + 1):
                for q in (-1, 1): l = L * (.2 if d == 2 else .11) * (1.1 - .6 * i / n) + 6; aa = a + q * r.uniform(.9, 1.2); X, Y = pts[i]; s.blade(X, Y, X + math.sin(aa) * l, Y - math.cos(aa) * l, 3.6, jit(r, (.3, .47, .12), .2), base=.6)
    twig(S / 2, S - 2, r.uniform(-.06, .06), S * .88, 0)
def moss(s):                      # hangs down from the bottom centre of the cell, so it is painted growing 'up'
    r = s.r
    for k in range(150):
        x = S / 2 + r.gauss(0, 34); y = S - r.random() * 22; L = S * r.uniform(.35, .97) * (1 - abs(x - S / 2) / 150); a = r.uniform(-.12, .12); pts = [(x, y)]; v = r.uniform(.75, 1.15); w = 0
        for i in range(26): w += r.uniform(-.5, .5); w *= .8; a = a * .9 + w * .12 - (x - S / 2) * .0016; x += math.sin(a) * L / 26 * 1.5; y -= L / 26; pts.append((x, y))
        s.line(pts, 3.4, 1.3, (.42 * v, .47 * v, .37 * v), (r.uniform(-.6, .6), 0))
        for i in range(2, 26, 1): q = r.choice((-1, 1)); X, Y = pts[i]; s.line([(X, Y), (X + q * r.uniform(5, 15), Y - r.uniform(2, 14)), (X + q * r.uniform(5, 18), Y - r.uniform(14, 24))], 2, 1, (.47 * v, .52 * v, .4 * v), (q * .5, 0))
def longleaf(s):                  # a brush of needles as long as a forearm at the end of a stout twig
    r = s.r; cx = S / 2; s.line([(cx, S), (cx, S * .56)], 12, 9, (.33, .24, .16))
    for k in range(330): t = r.random(); y = S * (.86 - .32 * t); a = r.gauss(0, 1.05 - .35 * t); L = S * r.uniform(.34, .5); s.blade(cx, y, cx + math.sin(a) * L, y - math.cos(a) * L * .95, 4.2, jit(r, (.2, .4, .13), .25), bend=math.copysign(.16, a) * r.random(), base=.8, tip=.3)
def shortpine(s):
    r = s.r
    def tw(x, y, a, L, d):
        n = 10; pts = [(x + math.sin(a) * L * i / n, y - math.cos(a) * L * i / n) for i in range(n + 1)]; s.line(pts, 6 - 2 * d, 3 - d * .7, (.34, .25, .17))
        if d < 1: [tw(*pts[i], a + (1 if i % 2 else -1) * r.uniform(.45, .8), L * .55 * (1.15 - i / n * .6), d + 1) for i in range(2, 10)]
        for i in range(2, n + 1):
            for q in range(9 if d else 6): aa = a + r.uniform(-1.15, 1.15); l = r.uniform(30, 52); X, Y = pts[i]; s.blade(X, Y, X + math.sin(aa) * l, Y - math.cos(aa) * l, 3.3, jit(r, (.23, .4, .16), .22), base=.8)
    tw(S / 2, S, 0, S * .8, 0)
def grassy(s, n, w, lo, hi, col, spread, bend, tan=.12):
    r = s.r
    for i in range(n): x = S / 2 + r.gauss(0, 26); a = r.gauss(0, spread); L = S * r.uniform(lo, hi); c = jit(r, (.55, .46, .24) if r.random() < tan else col, .2); s.blade(x, S + 2, x + math.sin(a) * L, S - math.cos(a) * L, w * r.uniform(.7, 1.25), c, bend=math.copysign(bend, a) * r.uniform(.2, 1.3), base=.8, mid=[v * 1.3 for v in c])
def sawgrass(s):
    r = s.r; grassy(s, 54, 10, .5, .96, (.3, .38, .14), .3, .2, .22)
    for k in range(1 if r.random() < .6 else 0): x = S / 2 + r.uniform(-60, 60); y = r.uniform(12, 60); s.line([(S / 2, S), (x, y)], 4, 2.5, (.4, .36, .18)); [s.dot(x + r.gauss(0, 13), y + r.uniform(0, 120), 4, 6, 0, jit(r, (.33, .24, .13))) for _ in range(46)]
def cattail(s):
    r = s.r; grassy(s, 30, 15, .6, .97, (.24, .42, .13), .16, .1, .1)
    for k in range(4): x = S / 2 + r.uniform(-95, 95); y = r.uniform(60, 170); s.line([(S / 2 + (x - S / 2) * .3, S), (x, y)], 6, 5, (.4, .46, .2)); s.line([(x, y), (x, y - 58)], 3, 2, (.62, .5, .3)); [s.dot(x, y + q, 11, 9, 0, jit(r, (.32, .18, .08), .1), (0, 0)) for q in range(0, 76, 4)]
def seaoats(s):
    r = s.r; grassy(s, 34, 6, .3, .62, (.36, .44, .2), .5, .28, .3)
    for k in range(5):
        a = r.uniform(-.34, .34); pts = [(S / 2 + math.sin(a) * S * .9 * t + math.copysign(70, a) * t ** 3, S - S * .9 * t + 60 * t ** 4) for t in [i / 16 for i in range(17)]]; s.line(pts, 4, 2, (.66, .55, .3))
        for i in range(10, 17):
            for q in range(8): x, y = pts[i]; aa = math.copysign(r.uniform(1.6, 2.5), a) * (1 if r.random() < .75 else -.4); l = r.uniform(16, 40); X, Y = x + math.sin(aa) * l, y - math.cos(aa) * l; s.line([(x, y), (X, Y)], 1.6, 1.2, (.7, .58, .33)); s.dot(X, Y, 5, 11, r.uniform(-.4, .4), jit(r, (.8, .64, .36), .12), (r.uniform(-.4, .4), 0))
def wiregrass(s): grassy(s, 190, 3.6, .3, .86, (.42, .46, .2), .55, .42, .4)
def lily(s, kind):
    r = s.r; pads = {0: 9, 1: 7, 2: 0, 3: 0}[kind]; g = (.17, .35, .1) if kind == 0 else (.2, .42, .1)
    for i in range(pads):
        a = i * 2.4 + r.random(); d = 60 + 26 * math.sqrt(i) * 2.1 if i else 20; x, y = S / 2 + math.cos(a) * d * .9, S / 2 + math.sin(a) * d * .9; R = r.uniform(50, 74); cut = r.random() * 6.28; c = jit(r, g, .16)
        def path(q, R=R): q.move_to(x, y); q.arc(x, y, R, cut + .17, cut + 6.11); q.close_path()
        s.both(path, [v * .75 for v in c], (0, 0)); s.both(lambda q: path(q, R * .94), c, (0, 0))
        for k in range(11): b = cut + .4 + k * .55; s.line([(x, y), (x + math.cos(b) * R * .85, y + math.sin(b) * R * .85)], 2, 1, [v * 1.25 for v in c], (0, 0))
    if kind == 0:
        for fx, fy in ((205, 250), (330, 330)):
            for ring, n, l, c in ((0, 9, 40, (.93, .92, .9)), (1, 8, 27, (.98, .97, .95))):
                for i in range(n): a = i / n * 6.283 + ring * .4; s.blade(fx, fy, fx + math.cos(a) * l, fy + math.sin(a) * l, 15, c, base=.5, tip=.15, peak=.5)
            [s.dot(fx + r.gauss(0, 5), fy + r.gauss(0, 5), 3, 3, 0, (.95, .75, .1)) for _ in range(26)]
    if kind == 1: [(s.line([(x + 30, y + 40), (x, y)], 5, 4, (.3, .45, .15)), s.dot(x, y, 16, 15, 0, (.9, .72, .08)), s.dot(x, y, 8, 8, 0, (.7, .5, .05))) for x, y in ((190, 180), (340, 290))]
    if kind == 2:                 # water lettuce
        for i in range(24):
            a = i * 2.4; d = 40 * math.sqrt(i); x, y = S / 2 + math.cos(a) * d, S / 2 + math.sin(a) * d
            for ring in (1, 0):
                for k in range(7): b = k / 7 * 6.283 + ring * .4 + i; l = 34 if ring else 22; s.blade(x, y, x + math.cos(b) * l, y + math.sin(b) * l, 25 if ring else 17, jit(r, (.42, .6, .28) if ring else (.55, .7, .38), .1), base=.3, tip=.75, peak=.8)
    if kind == 3:                 # duckweed and salvinia
        for i in range(5200): a = r.random() * 6.283; d = 235 * math.sqrt(r.random()) * (.82 + .18 * math.sin(a * 5) * math.cos(a * 3)); q = r.uniform(3, 6); s.dot(S / 2 + math.cos(a) * d, S / 2 + math.sin(a) * d, q, q * .85, a, jit(r, (.36, .56, .12), .2), (0, 0))
def vine(s):                      # hangs down: wild grape, greenbrier and Virginia creeper
    r = s.r
    for k in range(4):
        x = S / 2 + r.uniform(-60, 60); pts = [(x + math.sin(i * .5 + k) * 14 + (i - 0) * r.uniform(-1, 1), S - i * S / 24 * r.uniform(.93, .98)) for i in range(25)]; s.line(pts, 5, 2.5, (.3, .24, .16))
        for i in range(1, 25):
            for q in (-1, 1):
                if r.random() < .2: continue
                X, Y = pts[i]; a = q * r.uniform(.9, 1.7) + math.pi; l = r.uniform(12, 24); x1, y1 = X + math.sin(a) * l, Y - math.cos(a) * l; s.line([(X, Y), (x1, y1)], 2, 1.5, (.35, .42, .2)); R = r.uniform(17, 27); c = jit(r, (.22, .42, .11), .22)
                for p in (-1.0, 1.0, -.45, .45, 0): s.blade(x1, y1, x1 + math.sin(a + p) * R * (1.25 - .3 * abs(p)), y1 - math.cos(a + p) * R * (1.25 - .3 * abs(p)), R * .75, c, base=.5, peak=.45)
def airplant(s):
    r = s.r; cx, cy = S / 2, S * .8
    for i in range(48): a = r.gauss(0, 1.05); L = S * r.uniform(.3, .6); s.blade(cx, cy, cx + math.sin(a) * L, cy - math.cos(a) * L, 13, jit(r, (.4, .48, .33), .16), bend=math.copysign(.35, a) * r.random(), base=1, tip=.02, peak=.1)
    for k in range(3 if r.random() < .8 else 0): a = (k - 1) * .3; x, y = cx + math.sin(a) * S * .62, cy - math.cos(a) * S * .62; s.line([(cx, cy), (x, y)], 6, 5, (.5, .3, .2)); [s.blade(x - math.sin(a) * q * 15, y + math.cos(a) * q * 15, x + math.sin(a + (.5 if q % 2 else -.5)) * 34 - math.sin(a) * q * 15, y - math.cos(a + (.5 if q % 2 else -.5)) * 34 + math.cos(a) * q * 15, 15, jit(r, (.75, .13, .1), .12), base=.6) for q in range(9, -1, -1)]
def flower(s, kind):
    r = s.r; cx = S / 2
    if kind < 2:                  # yellow trumpets, then white-topped pitcher plants
        for i in range(10):
            a = (i - 4.5) * .085 + r.uniform(-.05, .05); L = S * r.uniform(.6, .9); x, y = cx + math.sin(a) * L, S - math.cos(a) * L; x0 = cx + (i - 4.5) * 7; c = jit(r, (.45, .62, .14) if kind == 0 else (.32, .5, .16), .12); top = (.78, .8, .25) if kind == 0 else (.93, .9, .9)
            def tube(q, k=1, f=0): q.move_to(x0 - 4, S); q.curve_to(x0 - 6, S - L * .5, x - 15 * k, y + L * .3, x - 25 * k, y + L * f); q.line_to(x + 25 * k, y + L * f); q.curve_to(x + 15 * k, y + L * .3, x0 + 6, S - L * .5, x0 + 4, S); q.close_path()
            s.both(tube, c, (0, .1)); s.both(lambda q: (q.move_to(x - 25, y), q.line_to(x + 25, y), q.line_to(x + 19, y + L * .14), q.line_to(x - 19, y + L * .14), q.close_path()), top, (.2, 0)); s.dot(x, y, 25, 8, 0, (.25, .12, .08)); s.dot(x + 5, y - 22, 24, 17, -.2, top, (0, .3))
            for v in range(5): s.line([(x - 18 + v * 9, y - 30), (x - 16 + v * 8, y + 8)], 2, 1.5, (.6, .14, .14))
    elif kind == 2:               # blue flag iris
        grassy(s, 14, 17, .45, .8, (.25, .45, .17), .22, .1, 0)
        for k in range(4):
            x, y = cx + (k - 1.5) * 62, S * r.uniform(.14, .34); s.line([(cx + (k - 1.5) * 12, S), (x, y)], 5, 4, (.3, .48, .2))
            for a in (-2.0, 2.0, 0, -.55, .55): s.blade(x, y, x + math.sin(a) * 50, y - math.cos(a) * 46, 32, jit(r, (.36, .3, .78), .1), base=.3, peak=.65, tip=.3)
            s.dot(x, y, 5, 8, 0, (.95, .85, .3))
    else:                         # swamp lily and tickseed
        grassy(s, 12, 19, .4, .72, (.2, .42, .14), .4, .2, 0)
        for k in range(3):
            x, y = cx + (k - 1) * 105, S * r.uniform(.16, .3); s.line([(cx + (k - 1) * 14, S), (x, y)], 7, 6, (.35, .5, .22))
            for i in range(6): a = i / 6 * 6.283 + .3; s.blade(x, y, x + math.sin(a) * 62, y - math.cos(a) * 58, 12, (.96, .96, .94), bend=.15, base=.5)
            for i in range(6): a = i / 6 * 6.283; s.line([(x, y), (x + math.sin(a) * 36, y - math.cos(a) * 34)], 2.4, 2, (.85, .5, .65)); s.dot(x + math.sin(a) * 36, y - math.cos(a) * 34, 3, 5, a, (.75, .4, .1))
J = dict(sabal=sabal, palmetto=palmetto, deadfan=deadfan, cypress=cypress, moss=moss, longleaf=longleaf, shortpine=shortpine, sawgrass=sawgrass, cattail=cattail, seaoats=seaoats, wiregrass=wiregrass, vine=vine, airplant=airplant, lily=lily, flower=flower)
def arr(sf): return np.frombuffer(sf.get_data(), np.uint8).reshape(S, S, 4).copy()
def bleed(c, a):
    q = c.astype(np.float32) * a[..., None]; w = a.astype(np.float32); out = c.astype(np.float32); done = a > .5; out[~done] = 0; acc, aw = q, w
    for k in (3, 9, 27, 81, 161): b = cv2.blur(q, (k, k)); bw = cv2.blur(w, (k, k)); m = (~done) & (bw > 1e-3); out[m] = b[m] / bw[m][:, None]; done |= m
    out[~done] = q.sum((0, 1)) / max(1, w.sum()); return out.clip(0, 255).astype(np.uint8)
for name, f in J.items():
    if ONLY and name not in ONLY: continue
    col = np.zeros((1024, 1024, 3), np.uint8); nrm = np.zeros((1024, 1024, 3), np.uint8)
    for k in range(4):
        s = Cell(hash(name) % 1 + k * 17 + sum(map(ord, name))); f(s, k) if name in ('lily', 'flower') else f(s); c, n = arr(s.c), arr(s.n); a = c[..., 3] / 255.; un = lambda q: (q[..., :3].astype(np.float32) / np.maximum(a, .02)[..., None]).clip(0, 255)
        C = bleed(un(c), a); N = un(n); N[..., 1] = a * 255; bad = a < .05; N[bad, 0] = N[bad, 2] = 128; y, x = (k // 2) * 512, (k % 2) * 512
        N[:2, :, 1] = 0; N[:, :2, 1] = 0; N[:, -2:, 1] = 0; col[y:y + 512, x:x + 512] = C; nrm[y:y + 512, x:x + 512] = N.astype(np.uint8)
    for z in (1024, 512): q = (lambda i: cv2.resize(i, (z, z), interpolation=cv2.INTER_AREA) if z < 1024 else i); cv2.imwrite(f'{OUT}/{name}-{z}-c.webp', q(col), [cv2.IMWRITE_WEBP_QUALITY, 82]); cv2.imwrite(f'{OUT}/{name}-{z}-n.webp', q(nrm), [cv2.IMWRITE_WEBP_QUALITY, 86])
    print(name)
