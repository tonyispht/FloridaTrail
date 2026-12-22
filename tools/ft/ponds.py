# The true outlines of the ponds, lakes and grass prairies of the Ocala National Forest, from the National Hydrography Dataset
# (USGS, public domain), kept within 420 m of the trail. Hidden Pond is traced from USGS aerial imagery. Writes data/ponds.json.
import json, math, urllib.parse, urllib.request, numpy as np, os
R = os.path.dirname(os.path.abspath(__file__)) + '/../..'; T = np.load(os.environ.get('ROUTE', '/home/claude/cache/route_ll.npy'))   # rows of mile, lat, lon
A, B = 420.0, 478.0; seg = T[(T[:, 0] > A) & (T[:, 0] < B)]; seen = {}
def q(bb):
    u = 'https://hydro.nationalmap.gov/arcgis/rest/services/nhd/MapServer/12/query?' + urllib.parse.urlencode(dict(geometry=','.join(map(str, bb)), geometryType='esriGeometryEnvelope', inSR=4326, outSR=4326, spatialRel='esriSpatialRelIntersects', outFields='*', f='geojson'))
    return json.loads(urllib.request.urlopen(u, timeout=90).read()).get('features', [])
for a in np.arange(A, B, 2.0):
    s = seg[(seg[:, 0] >= a) & (seg[:, 0] < a + 2.05)]; bb = [s[:, 2].min() - .0045, s[:, 1].min() - .004, s[:, 2].max() + .0045, s[:, 1].max() + .004]
    for f in q(bb): p = {k.lower(): v for k, v in f['properties'].items()}; seen[p.get('permanent_identifier') or p.get('objectid') or f.get('id')] = (p, f['geometry'])
def simp(P, tol):                                       # Douglas-Peucker, metres
    P = np.array(P)[:, :2]; k = np.array([97300, 110900]); keep = np.zeros(len(P), bool); keep[[0, -1]] = True; st = [(0, len(P) - 1)]
    while st:
        i, j = st.pop()
        if j - i < 2: continue
        a, b = P[i] * k, P[j] * k; m = P[i + 1:j] * k; d = b - a; L = np.hypot(*d)
        D = np.hypot(*(m - a).T) if L < 1e-6 else abs((m - a)[:, 0] * d[1] - (m - a)[:, 1] * d[0]) / L
        n = int(D.argmax())
        if D[n] > tol: keep[i + 1 + n] = True; st += [(i, i + 1 + n), (i + 1 + n, j)]
    return P[keep]
near = lambda P: min(np.hypot((seg[:, 2] - x) * 97300, (seg[:, 1] - y) * 110900).min() for x, y in P[::max(1, len(P) // 60)])
HID = (29.2217, -81.6938); W, G = [], []
for p, g in seen.values():
    polys = [g['coordinates']] if g['type'] == 'Polygon' else g['coordinates']
    for rings in polys:
        o = simp(rings[0], 1.2)
        if len(o) < 5 or near(o) > 420: continue
        c = o.mean(0); 
        if math.hypot((c[0] - HID[1]) * 97300, (c[1] - HID[0]) * 110900) < 75: continue
        (W if p['fcode'] // 100 == 390 else G if p['fcode'] // 100 == 466 else []).append(([o] + [simp(r, 1.5) for r in rings[1:] if len(r) > 6], p.get('gnis_name') or ''))
px = [(445, 372), (478, 356), (515, 349), (556, 346), (588, 352), (600, 372), (612, 410), (628, 445), (650, 480), (668, 510), (662, 538), (630, 552), (592, 550), (556, 530), (522, 512), (492, 494), (470, 462), (454, 424), (446, 396)]      # Hidden Pond in the 900 px, 320 m wide aerial
hid = np.array([[HID[1] + (x - 450) * 320 / 900 / 97300, HID[0] - (y - 450) * 320 / 900 / 110900] for x, y in px])
enc = lambda r: (lambda a: [int(a[0, 0]), int(a[0, 1])] + np.diff(a, axis=0).ravel().tolist())(np.round(np.array(r) * 1e6).astype(int))
out = dict(W=[dict(n=n, r=[enc(r) for r in rs]) for rs, n in W] + [dict(n='Hidden Pond', r=[enc(hid)])], G=[dict(n=n, r=[enc(r) for r in rs]) for rs, n in G])
json.dump(out, open(R + '/data/ponds.json', 'w'), separators=(',', ':')); print(len(W), len(G), os.path.getsize(R + '/data/ponds.json')); print(sorted({n for _, n in W + G}))
