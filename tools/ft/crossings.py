#!/usr/bin/env python3
"""Step 4: what the trail crosses: streams, rivers and canals (USGS NHD), roads and railways (Census TIGER), springs (Florida DEP).
Usage: python3 -I tools/ft/crossings.py CACHE_DIR"""
import sys, json, pickle, math, time, urllib.request, urllib.parse
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from shapely.geometry import LineString, Point, shape
from shapely.strtree import STRtree
C = sys.argv[1]; S = pickle.load(open(C + '/samples.pkl', 'rb')); lon, lat, sa = S['lon'], S['lat'], S['sa']; MI = 1609.344; KX, KY = 111320 * math.cos(math.radians(28.8)), 110950.0
def post(u, d):
    for t in range(6):
        try:
            r = json.load(urllib.request.urlopen(urllib.request.Request(u, urllib.parse.urlencode(d).encode(), {'User-Agent': 'floridatrail-build'}), timeout=120))
            if 'error' in r: raise ValueError(r['error'])
            return r
        except Exception as e:
            if t == 5: print('failed', u[-20:], str(e)[:120]); return {'features': []}
            time.sleep(2 * t + 1)
def layer(u, fields, i, dist=0):
    j = min(i + 250, len(lon) - 1); g = {'paths': [[[round(float(lon[k]), 6), round(float(lat[k]), 6)] for k in range(i, j + 1)]], 'spatialReference': {'wkid': 4326}}
    d = dict(where='1=1', geometry=json.dumps(g), geometryType='esriGeometryPolyline', inSR=4326, spatialRel='esriSpatialRelIntersects', outFields=fields, returnGeometry='true', outSR=4326, f='geojson', maxAllowableOffset=0.00002)
    if dist: d.update(distance=dist, units='esriSRUnit_Meter')
    return post(u + '/query', d)['features']
H = 'https://hydro.nationalmap.gov/arcgis/rest/services/nhd/MapServer/'; T = 'https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Transportation/MapServer/'
def run(u, f, dist=0):
    with ThreadPoolExecutor(6) as ex: r = list(ex.map(lambda i: (i, layer(u, f, i, dist)), range(0, len(lon) - 1, 250)))
    return r
def cross(res, name):
    out = []
    for i, fs in res:
        j = min(i + 251, len(lon)); line = LineString([(lon[k] * KX, lat[k] * KY) for k in range(i, j)])
        for f in fs:
            g = f.get('geometry'); 
            if not g: continue
            for part in ([g['coordinates']] if g['type'] == 'LineString' else g['coordinates']):
                if len(part) < 2: continue
                q = LineString([(x * KX, y * KY) for x, y, *_ in part]); X = line.intersection(q)
                if X.is_empty: continue
                pts = [X] if X.geom_type == 'Point' else [p for p in getattr(X, 'geoms', [X])]
                for p in pts:
                    if p.geom_type != 'Point': p = p.centroid
                    k = line.project(p); n = min(int(k / 20.2), j - i - 1); d2 = [(lon[i + a] * KX - p.x) ** 2 + (lat[i + a] * KY - p.y) ** 2 for a in range(max(0, n - 40), min(j - i, n + 41))]; s = sa[i + max(0, n - 40) + int(np.argmin(d2))] / MI
                    l = q.length; a = q.interpolate(max(0, q.project(p) - 8)); b = q.interpolate(min(l, q.project(p) + 8)); out.append([round(float(s), 2), name(f['properties']), round(math.degrees(math.atan2(b.x - a.x, b.y - a.y)) % 180)] + ([f['properties'].get('ftype') or f['properties'].get('FTYPE')] if 'nhd' in H and ('ftype' in f['properties'] or 'FTYPE' in f['properties']) else [f['properties'].get('MTFCC')]))
    return sorted(out, key=lambda x: (x[0], str(x[1])))
low = lambda p, *k: next((p[q] for q in list(p) for w in k if q.lower() == w and p[q]), None)
st = cross(run(H + '6', '*'), lambda p: low(p, 'gnis_name')); print('stream crossings', len(st), 'named', sum(1 for x in st if x[1]))
rd = []
for l in ('2', '6', '8', '9'): r = cross(run(T + l, '*'), lambda p: low(p, 'name', 'basename')); print('tiger', l, len(r)); rd += [x + [int(l)] for x in r]
rd.sort(key=lambda x: x[0]); json.dump(dict(streams=st, roads=rd), open(C + '/crossings.json', 'w'))
wb = {}
for l in ('12', '9'):
    for i, fs in run(H + l, 'gnis_name,ftype', 500):
        for f in fs:
            n = low(f['properties'], 'gnis_name')
            if not n: continue
            g = shape(f['geometry']); 
            for k in range(i, min(i + 250, len(lon)), 5):
                d = g.distance(Point(lon[k], lat[k])) * 104000
                if d < 500: e = wb.setdefault(n, [9e9, 0, 9e9, -1]); 
                else: continue
                m = sa[k] / MI
                if d < e[0]: e[0], e[1] = d, m
                e[2] = min(e[2], m); e[3] = max(e[3], m)
json.dump(sorted([[round(float(v[1]), 2), n, round(float(v[0])), round(float(v[2]), 1), round(float(v[3]), 1)] for n, v in wb.items()]), open(C + '/waters.json', 'w')); print('named waters within 500 m', len(wb))
