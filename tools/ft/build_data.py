#!/usr/bin/env python3
"""Step 3: route samples, elevation, habitat and shoreline grids for the game.
Usage: python3 -I tools/ft/build_data.py CACHE_DIR REPO_DIR [ROUTE]     (ROUTE: WE = west of Lake Okeechobee, east of Orlando)
Sources: Florida Trail Association line (routes.pkl from chain.py), public elevation tiles (USGS 3DEP in the terrarium set),
Florida Cooperative Land Cover (FWC/FNAI) through its image service."""
import sys, os, json, math, gzip, pickle, time, urllib.request, collections
from concurrent.futures import ThreadPoolExecutor
import numpy as np, cv2
from scipy.ndimage import gaussian_filter1d, distance_transform_edt, map_coordinates
C, REPO = sys.argv[1], sys.argv[2]; RT = sys.argv[3] if len(sys.argv) > 3 else 'WE'
MI, STEP, KY = 1609.344, 20.0, 110950.0
os.makedirs(REPO + '/data', exist_ok=True); os.makedirs(C + '/tiles', exist_ok=True); os.makedirs(C + '/clc', exist_ok=True)
P, props = pickle.load(open(C + '/routes.pkl', 'rb'))[RT]
kx = lambda la: 111320 * np.cos(np.radians(la))
seg = np.hypot(np.diff(P[:, 0]) * kx(P[:-1, 1]), np.diff(P[:, 1]) * KY); keep = np.r_[True, seg > 0.01]; P = P[keep]; props = [p for p, k in zip(props, keep) if k]
seg = np.hypot(np.diff(P[:, 0]) * kx(P[:-1, 1]), np.diff(P[:, 1]) * KY); arc = np.r_[0, np.cumsum(seg)]; TOTAL = arc[-1] / MI
N = int(math.ceil(arc[-1] / STEP)) + 1; sa = np.minimum(np.arange(N) * STEP, arc[-1])
lon = gaussian_filter1d(np.interp(sa, arc, P[:, 0]), 0.8, mode='nearest'); lat = gaussian_filter1d(np.interp(sa, arc, P[:, 1]), 0.8, mode='nearest')
pickle.dump(dict(lon=lon, lat=lat, sa=sa, total=TOTAL), open(C + '/samples.pkl', 'wb'))
print('miles', TOTAL, 'samples', N)

# ---------- surface underfoot, from the official attribute table ----------
SURF = {'Trail': 0, 'Spur Trail': 0, 'Side Trail': 0, 'Dirt Road': 1, 'Paved Road': 2, 'Paved Trail': 3, 'Rail Trail': 4, 'Levee': 5, 'Sand Dune': 6}
spans = []
for i, p in enumerate(props):
    k = SURF.get(p['Trail_Surf'], 0); m = arc[i] / MI
    if not spans or spans[-1][1] != k or spans[-1][2] != (p['LandUnit_N'] or '').strip(): spans.append([m, k, (p['LandUnit_N'] or '').strip()])
# drop slivers under 60 m
out = []
for i, s in enumerate(spans):
    e = spans[i + 1][0] if i + 1 < len(spans) else TOTAL
    if e - s[0] < 0.04 and out: continue
    if out and out[-1][1] == s[1] and out[-1][2] == s[2]: continue
    out.append([round(s[0], 2), s[1], s[2]])
spans = out; tot = collections.Counter()
for a, b in zip(spans, spans[1:] + [[TOTAL]]): tot[a[1]] += b[0] - a[0]
print('surface miles', {k: round(v, 1) for k, v in tot.items()})

# ---------- elevation ----------
def tile_xy(lo, la, z): n = 2 ** z; return (np.asarray(lo) + 180) / 360 * n, (1 - np.arcsinh(np.tan(np.radians(la))) / math.pi) / 2 * n
cache = {}
def fetch(k):
    z, x, y = k; fn = f'{C}/tiles/{z}_{x}_{y}.png'
    if not os.path.exists(fn):
        for t in range(5):
            try: b = urllib.request.urlopen(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png', timeout=60).read(); open(fn + '.tmp', 'wb').write(b); os.replace(fn + '.tmp', fn); break
            except Exception:
                if t == 4: raise
                time.sleep(1)
def load(k): im = cv2.imread(f'{C}/tiles/{k[0]}_{k[1]}_{k[2]}.png', cv2.IMREAD_COLOR); b, g, r = (im[:, :, i].astype(np.float32) for i in range(3)); return r * 256 + g + b / 256 - 32768
def sample(lons, lats, z):
    x, y = tile_xy(lons, lats, z); px, py = x * 256 - 0.5, y * 256 - 0.5; x0, y0 = np.floor(px).astype(np.int64), np.floor(py).astype(np.int64); fx, fy = px - x0, py - y0
    def pix(ix, iy):
        o = np.zeros(ix.shape, np.float32); key = (ix // 256) * 100000 + iy // 256; order = np.argsort(key, kind='stable'); u, start = np.unique(key[order], return_index=True)
        need = [(z, int(k // 100000), int(k % 100000)) for k in u]
        with ThreadPoolExecutor(24) as ex: list(ex.map(fetch, need))
        for k, s, e in zip(need, start, np.r_[start[1:], len(order)]):
            if k not in cache:
                if len(cache) > 400: cache.clear()
                cache[k] = load(k)
            ids = order[s:e]; o[ids] = cache[k][iy[ids] % 256, ix[ids] % 256]
        return o
    a, b, c, d = pix(x0, y0), pix(x0 + 1, y0), pix(x0, y0 + 1), pix(x0 + 1, y0 + 1); return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy
ele = np.maximum(sample(lon, lat, 14).astype(np.float64), 0.4); ele = gaussian_filter1d(ele, 3.0); d = np.diff(ele)
print('elev m', ele.min(), ele.max(), 'at mile', sa[ele.argmax()] / MI, 'gain ft', d[d > 0].sum() * 3.28084)

# ---------- habitat classes ----------
G = dict(none=0, cypress=1, swamp=2, marsh=3, wetprairie=4, wetflat=5, flatwoods=6, dryprairie=7, sandhill=8, scrub=9, hammock=10, dune=11, saltmarsh=12, water=13, pasture=14, urban=15, plantation=16, shrubwet=17, mangrove=18, road=19)
def group(c):
    s = str(int(c))
    for pre, g in (('2210', 'cypress'), ('2211', 'cypress'), ('2212', 'swamp'), ('2213', 'cypress'), ('2214', 'cypress'), ('2215', 'swamp'), ('222', 'wetflat'), ('223', 'swamp'), ('224', 'swamp'), ('22', 'swamp'), ('2111', 'wetprairie'), ('2112', 'shrubwet'), ('2110', 'wetprairie'), ('211', 'wetprairie'), ('212', 'marsh'), ('213', 'marsh'), ('21', 'marsh'), ('23', 'marsh'), ('24', 'marsh'),
        ('1311', 'flatwoods'), ('1312', 'scrub'), ('133', 'dryprairie'), ('134', 'dryprairie'), ('132', 'flatwoods'), ('13', 'flatwoods'), ('121', 'scrub'), ('123', 'sandhill'), ('124', 'sandhill'), ('12', 'sandhill'), ('11', 'hammock'), ('14', 'hammock'), ('15', 'shrubwet'), ('165', 'hammock'), ('16', 'dune'), ('17', 'dune'),
        ('184', 'road'), ('18333', 'plantation'), ('1833', 'pasture'), ('183', 'pasture'), ('1877', 'pasture'), ('188', 'pasture'), ('18', 'urban'), ('3', 'water'), ('4', 'water'), ('524', 'saltmarsh'), ('525', 'mangrove'), ('522', 'saltmarsh'), ('5', 'water'), ('6', 'water'), ('7', 'shrubwet'), ('9', 'dune')):
        if s.startswith(pre): return G[g]
    return 0
LUT = np.array([group(c) if c > 0 else 0 for c in range(32768)], np.uint8)
IMG = 'https://gis.myfwc.com/image/rest/services/Projects_FWC/Cooperative_Land_Cover_Florida/ImageServer/exportImage'
def clc(x0, y0, x1, y1, w, h, fn):                     # 32-bit, so seven-digit site codes are never cut short
    fn = f'{C}/clc/{fn}.npy'
    if os.path.exists(fn): return np.load(fn)
    u = f'{IMG}?bbox={x0},{y0},{x1},{y1}&bboxSR=4326&imageSR=4326&size={w},{h}&format=tiff&pixelType=S32&interpolation=RSP_NearestNeighbor&f=image'
    for t in range(6):
        try:
            b = urllib.request.urlopen(u, timeout=120).read(); a = cv2.imdecode(np.frombuffer(b, np.uint8), cv2.IMREAD_UNCHANGED)
            if a is None: raise ValueError(b[:80])
            break
        except Exception as e:
            if t == 5: raise
            time.sleep(2 + t)
    a = a.astype(np.int64)
    while (a >= 32768).any(): a = np.where(a >= 32768, a // 10, a)      # leading digits carry the class
    r = LUT[np.clip(a, 0, 32767)]; np.save(fn, r); return r
SZ, PX = 0.05, 0.0001                                   # 5 km windows at ~10 m
want = set(); M = 0.013
for i in range(0, N, 10):
    for a in (-M, M):
        for b in (-M, M): want.add((math.floor((lon[i] + a) / SZ), math.floor((lat[i] + b) / SZ)))
want = sorted(want); n = round(SZ / PX); print('habitat windows', len(want))
with ThreadPoolExecutor(8) as ex: W = dict(zip(want, ex.map(lambda k: clc(k[0] * SZ, k[1] * SZ, (k[0] + 1) * SZ, (k[1] + 1) * SZ, n, n, f'{k[0]}_{k[1]}')[::-1], want)))     # rows run south to north now
def unroad(w):
    m = w == G['road']
    if not m.any() or m.all(): return w
    i = distance_transform_edt(m, return_distances=False, return_indices=True); return w[i[0], i[1]]
W = {k: unroad(v) for k, v in W.items()}
# distance to open water in metres, + on land, - in the water, over the window plus its neighbours
def sdf(k):
    big = np.zeros((3 * n, 3 * n), bool)
    for i in range(3):
        for j in range(3):
            w = W.get((k[0] + i - 1, k[1] + j - 1)); 
            if w is not None: big[j * n:(j + 1) * n, i * n:(i + 1) * n] = w == G['water']
    m = 30; q = big[n - m:2 * n + m, n - m:2 * n + m]; ps = (PX * KY, PX * 98000)
    if not q.any(): return np.full((n, n), 254, np.float32)
    if q.all(): return np.full((n, n), -254, np.float32)
    return (distance_transform_edt(~q, sampling=ps) - distance_transform_edt(q, sampling=ps)).astype(np.float32)[m:-m, m:-m]
with ThreadPoolExecutor(2) as ex: SD = dict(zip(want, ex.map(sdf, want)))
def at(tab, lo, la, smooth=False):
    ix, iy = np.floor(lo / SZ).astype(int), np.floor(la / SZ).astype(int); o = np.zeros(lo.shape, np.float32); key = ix * 100000 + iy
    for u in np.unique(key):
        m = key == u; k = (int(ix[m][0]), int(iy[m][0])); w = tab.get(k)
        if w is None: continue
        x = np.clip(((lo[m] / SZ - k[0]) * n), 0, n - 1); y = np.clip(((la[m] / SZ - k[1]) * n), 0, n - 1)
        o[m] = map_coordinates(w, [y - 0.5, x - 0.5], order=1, mode='nearest') if smooth else w[y.astype(int), x.astype(int)]
    return o

# ---------- footpaths beside rivers ----------
# Along the Suwannee and other rivers the mapped shoreline and the mapped trail overlap by a few metres in places: keep the footpath on the bank.
kd = np.array([s[1] for s in spans])[np.searchsorted([s[0] for s in spans], sa / MI, side='right') - 1]
for it in range(10):
    sx, sy = gaussian_filter1d(lon, 3), gaussian_filter1d(lat, 3); kk = kx(lat); dx, dy = np.gradient(sx) * kk, np.gradient(sy) * KY; L = np.hypot(dx, dy) + 1e-6; nx, ny = dy / L, -dx / L
    a_, b_, s0 = at(SD, lon + nx * 10 / kk, lat + ny * 10 / KY, True), at(SD, lon - nx * 10 / kk, lat - ny * 10 / KY, True), at(SD, lon, lat, True); slope = (a_ - b_) / 20
    off = np.where((kd == 0) & (s0 < 18) & (s0 > -25) & (np.abs(slope) > .5), np.sign(slope) * np.clip(20 - s0, 0, 9), 0); off = gaussian_filter1d(off, 2.0); lon += nx * off / kk; lat += ny * off / KY; print('river banks: moved', int((np.abs(off) > 1).sum()), 'points')

# ---------- the beach walks ----------
# The Data Book says "Follow beach" for these two stretches of Santa Rosa Island. The mapped line strays between the road and the surf there, so it is laid on the sand just above the water.
BEACH = [(1087.95, 1094.85), (1105.0, 1110.0)]
for a, b in BEACH:
    i0, i1 = int(a * MI / STEP), int(b * MI / STEP); ii = np.arange(i0, i1 + 1); gx = gaussian_filter1d(lon, 40)[ii]; gy = gaussian_filter1d(lat, 40)[ii]
    dx, dy = np.gradient(gx) * 96000, np.gradient(gy) * KY; L = np.hypot(dx, dy); nx, ny = dy / L, -dx / L; f = np.where(ny > 0, -1, 1); nx, ny = nx * f, ny * f          # towards the Gulf
    T_ = np.arange(-260, 420, 5.0); g = np.stack([at(SD, gx + nx * t / 96000, gy + ny * t / KY, True) for t in T_]); ok = g >= 14; off = np.array([T_[np.nonzero(ok[:, j])[0].max()] if ok[:, j].any() else np.nan for j in range(len(ii))])
    off = np.where(np.isnan(off), np.nanmedian(off), off); off = gaussian_filter1d(cv2.medianBlur(off.astype(np.float32).reshape(1, -1), 5).ravel().astype(np.float64), 6, mode='nearest')
    k = np.clip(np.minimum(np.arange(len(ii)), np.arange(len(ii))[::-1]) / 14, 0, 1); k = k * k * (3 - 2 * k)
    lon[ii] = lon[ii] * (1 - k) + (gx + nx * off / 96000) * k; lat[ii] = lat[ii] * (1 - k) + (gy + ny * off / KY) * k; print('beach walk', a, b, 'moved', round(float(np.median(off))), 'm; max step', round(float(np.hypot(np.diff(lon[ii]) * 96000, np.diff(lat[ii]) * KY).max()), 1))
    land = next(s[2] for s in reversed(spans) if s[0] <= a + .3); after = next(s for s in reversed(spans) if s[0] <= b); spans = [s for s in spans if not a - .02 <= s[0] <= b] + [[a, 6, land]] + ([[b, after[1], after[2]]]); spans.sort(key=lambda s: s[0])
pickle.dump(dict(lon=lon, lat=lat, sa=sa, total=TOTAL), open(C + '/samples.pkl', 'wb'))
ele = np.maximum(sample(lon, lat, 14).astype(np.float64), 0.4); ele = gaussian_filter1d(ele, 3.0)

# ---------- corridors of tiles around the trail ----------
def tiles(dlat, dlon, T, radius):
    want = set(); rx, ry = int(radius / (dlon * T * 97000)) + 1, int(radius / (dlat * T * KY)) + 1
    for i in range(0, N, 12):
        cx, cy = lon[i] / (dlon * T), lat[i] / (dlat * T); fx, fy = math.floor(cx), math.floor(cy)
        for a in range(-rx, rx + 1):
            for b in range(-ry, ry + 1):
                tx, ty = fx + a, fy + b; dx = max(tx - cx, 0, cx - tx - 1) * dlon * T * 97000; dy = max(ty - cy, 0, cy - ty - 1) * dlat * T * KY
                if dx * dx + dy * dy <= radius * radius: want.add((tx, ty))
    want = sorted(want, key=lambda t: (t[1], t[0])); o = np.arange(T); gx, gy = np.meshgrid(o, o)
    return want, np.concatenate([((t[0] * T + gx) * dlon).ravel() for t in want]), np.concatenate([((t[1] * T + gy) * dlat).ravel() for t in want])
def head(name, want): open(f'{REPO}/data/{name}.bin', 'wb').write(gzip.compress(np.array([len(want)] + [v for t in want for v in t], np.int32).tobytes(), 9))
def corridor(name, dlat, dlon, T, radius, z, quant):
    want, lons, lats = tiles(dlat, dlon, T, radius); h = np.round(np.clip(sample(lons, lats, z), -2, 200) / quant).astype(np.int32).reshape(len(want), T, T)
    pred = np.zeros_like(h); pred[:, 0, 1:] = h[:, 0, :-1]; pred[:, 1:, 0] = h[:, :-1, 0]; pred[:, 1:, 1:] = h[:, 1:, :-1] + h[:, :-1, 1:] - h[:, :-1, :-1]
    res = (h - pred).ravel(); zz = ((res << 1) ^ (res >> 31)).astype(np.uint16); blob = gzip.compress(np.concatenate([(zz & 255).astype(np.uint8), (zz >> 8).astype(np.uint8)]).tobytes(), 9)
    head(name, want); open(f'{REPO}/data/{name}.dat', 'wb').write(blob); print(name, 'tiles', len(want), 'bytes', len(blob)); return dict(dlat=dlat, dlon=dlon, T=T, q=quant)
def habitat(name, dlat, dlon, T, radius):
    want, lons, lats = tiles(dlat, dlon, T, radius); lons, lats = lons + dlon / 2, lats + dlat / 2;      # cell centres, as the game reads them
    c = at(W, lons, lats).astype(np.uint8); s = np.clip(np.round(at(SD, lons, lats, True) / 2), -127, 127).astype(np.int8)
    s3 = s.reshape(len(want), T, T).astype(np.int16); ds = np.diff(s3, axis=2, prepend=0).astype(np.int8)
    # height of the open water beside each cell near a shore: the lowest ground within 40 m, in steps of 0.3 m (rivers lie well below their bluffs)
    near_w = np.abs(s) < 45; near_w |= s < 0; w = np.full(c.size, 1e9, np.float32); i = np.nonzero(near_w)[0]
    for a, b in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1), (.7, .7), (-.7, .7), (.7, -.7), (-.7, -.7)): w[i] = np.minimum(w[i], sample(lons[i] + a * 0.0004, lats[i] + b * 0.00036, 13))
    q = np.where(near_w, np.clip(np.round(w / 0.3), 0, 254), 255).astype(np.uint8).reshape(len(want), T, T); dq = np.diff(q.astype(np.int16), axis=2, prepend=0).astype(np.uint8)
    blob = gzip.compress(c.tobytes() + ds.tobytes() + dq.tobytes(), 9); head(name, want); open(f'{REPO}/data/{name}.dat', 'wb').write(blob); print(name, 'tiles', len(want), 'cells', c.size, 'bytes', len(blob)); return dict(dlat=dlat, dlon=dlon, T=T)
near = corridor('near', 0.0010, 0.0011, 32, 2200, 13, 0.2)
hab = habitat('hab', 0.0003, 0.00034, 32, 1000)
far = corridor('far', 0.0060, 0.0068, 16, 26000, 9, 1.0)
# the distant country: one value per far cell
fw, lo, la = tiles(0.0060, 0.0068, 16, 26000); x0, x1, y0, y1 = lo.min() - .01, lo.max() + .01, la.min() - .01, la.max() + .01; nx_, ny_ = 2000, 2000
S = clc(x0, y0, x1, y1, nx_, ny_, 'state')[::-1]; f = S[np.clip(((la - y0) / (y1 - y0) * ny_).astype(int), 0, ny_ - 1), np.clip(((lo - x0) / (x1 - x0) * nx_).astype(int), 0, nx_ - 1)]
open(f'{REPO}/data/farhab.dat', 'wb').write(gzip.compress(f.astype(np.uint8).tobytes(), 9)); print('far habitat', len(f))

# ---------- the trail itself ----------
tc = at(W, lon, lat).astype(int); sd = at(SD, lon, lat, True); names = {v: k for k, v in G.items()}
cnt = collections.Counter(tc); print('habitat under the trail', {names[k]: round(v * STEP / MI, 1) for k, v in cnt.most_common()})
np.save(C + '/trail_hab.npy', tc); np.save(C + '/trail_sdf.npy', sd); np.save(C + '/trail_ele.npy', ele)
old = {}
try: old = json.load(open(f'{REPO}/data/trail.json'))
except Exception: pass
old.update(total=round(TOTAL, 1), step=STEP, n=N, near=near, far=far, hab=hab, surface=spans)
json.dump(old, open(f'{REPO}/data/trail.json', 'w'), separators=(',', ':'), ensure_ascii=False)
