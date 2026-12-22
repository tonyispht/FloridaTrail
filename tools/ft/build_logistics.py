#!/usr/bin/env python3
"""Step 5: camps, bridges, boardwalks, water, towns, road crossings, land units and landmarks, all at measured route miles.
Usage: python3 -I tools/ft/build_logistics.py CACHE_DIR REPO_DIR
Positions come from the Florida Trail Association's campsite and trailhead layers, USGS streams, Census roads and town coordinates.
Things that are only in the printed Data Book (water sources, named spots) are placed by mileage between those surveyed points."""
import sys, json, pickle, math, re, gzip, collections
import numpy as np
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter1d
C, REPO = sys.argv[1] + '/', sys.argv[2]; MI = 1609.344
S = pickle.load(open(C + 'samples.pkl', 'rb')); lon, lat, sa = S['lon'], S['lat'], S['sa']; mi = sa / MI; TOTAL = float(mi[-1]); K = math.cos(math.radians(28.8)) * 111320
XY = np.c_[lon * K, lat * 110950.0]; tree = cKDTree(XY); ele = np.load(C + 'trail_ele.npy'); sd = np.load(C + 'trail_sdf.npy'); hab = np.load(C + 'trail_hab.npy')
def snap(x, y): d, i = tree.query([x * K, y * 110950.0]); return float(mi[i]), float(d)
idx = lambda m: int(np.clip(round(m * MI / 20), 0, len(mi) - 1))
T = json.load(open(REPO + '/data/trail.json')); X = json.load(open(C + 'crossings.json')); camps0 = json.load(open(C + 'camps.json')); db = json.load(open(C + 'db.json')); an = json.load(open(C + 'anchors.json'))
sm, sk = np.array([s[0] for s in T['surface']]), [s[1] for s in T['surface']]
surf = lambda m: sk[max(0, int(np.searchsorted(sm, m, 'right')) - 1)]
# Data Book mile -> route mile, through the camps found in both
a = [(0, 0)] + [(x, y) for x, y, _ in an] + [(TOTAL, TOTAL)]; good = [a[0]]
for p in a[1:]:
    if p[0] > good[-1][0] + .05 and p[1] > good[-1][1] + .02: good.append(p)
bx, by = zip(*good); D2R = lambda m: float(np.interp(m, bx, by))
ft = lambda m: int(round(float(ele[idx(m)]) * 3.28084))

# ---------- bridges: open water under the trail where a mapped stream really crosses it ----------
brg = np.degrees(np.arctan2(np.gradient(gaussian_filter1d(XY[:, 0], 2)), np.gradient(gaussian_filter1d(XY[:, 1], 2)))) % 180
def across(c): d = abs(c[2] - brg[idx(c[0])]) % 180; return min(d, 180 - d) > 32
real = [c for c in X['streams'] if across(c)]; BR = []; i = 0; wet = sd < 1.5
while i < len(wet):
    if not wet[i]: i += 1; continue
    j = i
    while j + 1 < len(wet) and wet[j + 1:j + 4].any(): j += 1
    m0, m1 = mi[i] - .004, mi[min(j, len(mi) - 1)] + .004; k = surf((m0 + m1) / 2); L = (m1 - m0) * MI; hit = [c for c in real if m0 - .03 < c[0] < m1 + .03]
    if (hit or 1083.2 < m0 < 1084.3) and L < 1400 and not (1105 < m0): BR.append([round(m0, 3), round(m1, 3), {2: 'road', 3: 'road', 4: 'rail', 1: 'road', 5: 'road', 0: 'foot'}[k] if k in (0, 1, 2, 3, 4, 5) else 'foot', next((c[1] for c in hit if c[1]), '')])
    i = j + 1
def bridge(m, half, kind, name):                       # a bridge we know by name
    for b in BR:
        if b[0] - .08 < m < b[1] + .08: b[2], b[3] = kind, name; return
    BR.append([round(m - half / MI, 3), round(m + half / MI, 3), kind, name])
near = lambda n, m: min((c[0] for c in X['streams'] if c[1] == n), key=lambda v: abs(v - m))
bridge(D2R(916.8), 13, 'susp', 'Fender Bridge'); tp = snap(-85.455, 30.5397)[0]; bridge(tp, 13, 'susp', 'Two Penny Bridge'); bridge(near('Coxes Branch', 840), 14, 'susp', 'Coxes Branch bridge')
bridge(D2R(387.1), 34, 'i4', 'I-4 bridge'); bridge(near('Sopchoppy River', 812), 12, 'road', 'Sopchoppy River'); bridge(near('Swift Creek', 634), 14, 'foot', 'Swift Creek'); bridge(near('Alligator Creek', 531), 9, 'foot', 'Alligator Creek'); bridge(near('Blackwater Creek', 0) if any(c[1] == 'Blackwater Creek' for c in X['streams']) else near('Black Water Creek', 397), 12, 'road', 'Blackwater Creek')
for n, m in (('Double Run Creek', 543), ('Rice Creek', 500.3)): bridge(near(n, m), 14, 'rail', n)
# boardwalks and long puncheons listed in the Data Book: [book mile, feet]
for m, f, n in ((57.5 + 149.7, 250, 'Duck Slough boardwalk'), (113.1 + 149.7, 500, 'Pole Cypress Pond boardwalk'), (157.7 + 263.5, 420, 'Boardwalk'), (161.2 + 263.5, 900, 'Boardwalk'), (28.3 + 467.5, 1886, 'Hoffman’s Crossing'), (121.2 + 467.5, 300, 'Boardwalk'), (126.2 + 467.5, 310, 'Boardwalk'), (130.6 + 467.5, 240, 'Boardwalk'), (131.5 + 467.5, 260, 'Boardwalk'), (132.3 + 467.5, 220, 'Boardwalk'), (111.0 + 688.8, 1000, 'Boardwalk'), (169.5 + 688.8, 2622, 'Pitcher plant puncheon'), (72.1 + 880.8, 500, 'Boardwalk'), (73.1 + 880.8, 400, 'Cypress Creek boardwalk'), (76.5 + 880.8, 300, 'Boardwalk'), (77.0 + 880.8, 300, 'Boardwalk')):
    a0 = D2R(m); BR.append([round(a0, 3), round(a0 + f / 5280, 3), 'board', n])
BR.sort(); o = []
for b in BR:
    if o and b[0] < o[-1][1] + .004: o[-1][1] = max(o[-1][1], b[1]); continue
    o.append(b)
BR = o
for m0, m1, k, n in BR:                                 # the deck runs level from bank to bank, and highway bridges rise in the middle
    i, j = idx(m0 - .012), idx(m1 + .012); L = (m1 - m0) * MI; up = (min(9, L / 45) if k == 'road' and L > 90 else 0) + (6.5 if k == 'i4' else 0); t = np.linspace(0, 1, j - i + 1); e0, e1 = ele[i], ele[j]
    if k == 'board': continue
    ele[i:j + 1] = np.maximum(e0 + (e1 - e0) * t, 0.8) + up * np.sin(np.pi * t) ** .8
BR = [b for b in BR if b[3] != 'Saint Marks River']      # there is no bridge here: hikers hail a boat
ele = np.maximum(ele, 0.7)
print('bridges', collections.Counter(b[2] for b in BR), [b for b in BR if b[2] in ('susp', 'i4', 'rail')])
ilat, ilon, ie = (np.round(v).astype(np.int64) for v in (lat * 1e6, lon * 1e6, ele * 100)); arrs = [np.diff(q, prepend=q[0]).astype(np.int16) for q in (ilat, ilon, ie)]
for q, b in zip((ilat, ilon, ie), arrs): assert (np.cumsum(b.astype(np.int64)) + q[0] == q).all(), 'step too big'
open(REPO + '/data/path.dat', 'wb').write(gzip.compress(b''.join(q.tobytes() for q in arrs), 9)); T['base'] = [int(ilat[0]), int(ilon[0]), int(ie[0])]
T['bridges'] = BR

# ---------- camps ----------
NAME = {'Okalee Wachekaleshke (Lightning Bug Camp)': 'Ten Mile Camp', 'Woodpecker Camp': 'Seven Mile Camp', 'Pennyroyal Camp': 'Thirteen Mile Camp', 'Trail Shelter': 'Seminole State Forest Shelter', 'Primitive Camp Area': 'Gold Head Branch Primitive Camp', 'Town of KICCO Campground': 'KICCO Townsite Camp', 'Suwannee River Banks Campsite at Holton Creek': 'Suwannee Banks Camp',
    'Suwannee River Campsite at Swift Creek': 'Swift Creek Camp', 'Pioneer Settlement Campsites': 'Panhandle Pioneer Settlement Camp', 'Wiley Dykes Sr Camp': 'Mills Creek Woodlands Camp', 'Seminole Ranch': 'Seminole Ranch Camp', 'Nobles Campsite': 'Nobles Camp', 'Jr. Walton Pond': 'Jr. Walton Pond Camp', 'Guest Lake': 'Guest Lake Camp', 'Speck Pond': 'Speck Pond Camp', 'Little Scrub Campsite': 'Little Scrub Camp', 'Deerwood Inn &Madison Campground': 'Madison Campground', 'Yogi Bears Jellystone Park': 'Jellystone Park, Madison', 'STA 5/6 Campsite': 'STA 5/6 Levee Camp', 'L1-E Campsite': 'L-1E Levee Camp', 'C-5A campsite': 'C-5A Dike Camp', 'Coopers Bluff Campsite': 'Cooper’s Bluff Pavilion', 'West Camp 3': 'Little Big Econ West Camp', 'Disappearing creek': 'Disappearing Creek Camp', 'Holton Creek River Camp': 'Holton Creek River Camp', 'SW 49th Ave': None, 'Belle Glade Rec Area': None}
SKIP = re.compile(r'Nice camping|Campsite in cel|Small campsite|^None$|South Bay|Belle Glade|Pahokee|Rattlesnake North|West Camp [12456]|Walsingham Park$|Longleaf|West Tower spur|Billie Swamp|Camp Group|^Three Lakes Group|^Seashell|Parker Hammock|Suwannee River Farms|Mill Creek N.*x')
def kind(n, t, m):
    if re.search('Iron Bridge', n): return 'cabin'
    if re.search('Shelter', n): return 'lean'
    if re.search('River Camp', n) and 'Holton' in n: return 'screen'
    if re.search('Pavilion', n) or (103 < m < 145 and 'Fish Camp' not in n) or re.search('Clewiston', n): return 'pavilion'
    if t == 'Campground' or re.search('Campground|Rec|Fish Camp|Jellystone|Settlement|State Park', n): return 'rec'
    return 'prim'
camps = []
for m, d, n, t, tab, fire, com, x, y in camps0:
    if not n or SKIP.search(n) or d > 1500: continue
    n = NAME.get(n, n)
    if not n: continue
    n = re.sub(r'\s+Campsites?$', ' Camp', n.strip()); n = re.sub(r' (campsite|camp)$', ' Camp', n); n = n.replace('Recreation Area', 'Rec Area').replace(' SP', ' State Park')
    camps.append(dict(n=n, m=round(m, 2), e=ft(m), off=1 if d > 90 else 0, k=kind(n, t, m), d=int(d)))
for bm, n, k in ((26.7, 'Thank God Island', 'prim'), (1.3, 'Airstrip Camp', 'prim'), (467.5 + 147.7, 'Big Shoals Camp', 'prim'), (467.5 + 151.1, 'Waldron Landing', 'prim'), (467.5 + 153.9, 'Bridge-to-Bridge Camp', 'prim'), (467.5 + 159.6, 'Catfish Hole Camp', 'prim'), (467.5 + 217.3, 'Mill Creek Camp', 'prim'), (688.8 + 57.7, 'Aucilla Sinks Camp', 'prim'), (688.8 + 136.0, 'Bradwell Island', 'prim'), (688.8 + 123.0, 'Sopchoppy River Camp', 'prim'), (149.7 + 48.6, 'Cathedral of Palms Camp', 'prim'), (263.5 + 77.5, 'Fish Hawk Camp', 'prim')):
    m = D2R(bm)
    if not any(c['n'] == n for c in camps): camps.append(dict(n=n, m=round(m, 2), e=ft(m), off=0, k=k, d=0))
camps.sort(key=lambda c: c['m']); o = []
for c in camps:
    if o and c['m'] - o[-1]['m'] < .28:                       # two sites side by side: keep the better known one
        rank = lambda q: (q['k'] != 'prim', q['off'] == 0); 
        if rank(c) > rank(o[-1]): o[-1] = c
        continue
    o.append(c)
camps = [c for c in o if 0.4 < c['m'] < TOTAL - .4]
for c in camps:                                          # a clearing must not sit on a bridge
    for b in BR:
        if b[0] - .045 < c['m'] < b[1] + .045: c['m'] = round(b[1] + .06 if c['m'] > (b[0] + b[1]) / 2 else b[0] - .06, 2); c['e'] = ft(c['m'])
for a0, b0 in zip(camps, camps[1:]): assert a0['m'] < b0['m']
LANDS = [(0, 'Big Cypress National Preserve'), (42.0, 'Big Cypress Seminole Reservation'), (61.2, 'South Florida levees'), (90.0, 'Clewiston sugar country'), (98.0, 'Lake Okeechobee'), (145.2, 'Kissimmee River'), (160.7, 'Yates Marsh and Chandler Slough'), (173.9, 'Kissimmee River'), (196.4, 'Kissimmee Prairie Preserve'), (221.1, 'KICCO'), (231.0, 'River Ranch'), (242.0, 'Three Lakes'), (269.5, 'Triple N Ranch'), (280.5, 'Bull Creek'), (296.4, 'Deer Park roadwalk'), (327.0, 'Tosohatchee'), (338.8, 'Christmas and Seminole Ranch'), (351.6, 'Chuluota and Mills Creek'), (358.6, 'Little Big Econ State Forest'), (367.5, 'Oviedo'), (370.2, 'Cross Seminole Trail'), (386.4, 'Seminole Wekiva Trail'), (393.2, 'Seminole State Forest'), (413.8, 'Ocala National Forest'), (481.6, 'Cross Florida Greenway'), (493.4, 'Rice Creek'), (500.2, 'Palatka–Lake Butler Trail'), (506.8, 'Etoniah Creek State Forest'), (515.2, 'Bellamy Road'), (523.5, 'Gold Head Branch State Park'), (529.7, 'Camp Blanding'), (540.7, 'Palatka–Lake Butler Trail'), (567.0, 'Lake Butler Forest'), (585.3, 'Osceola National Forest'), (614.9, 'Big Shoals State Park'), (618.3, 'Suwannee River'), (661.0, 'Lower Alapaha'), (666.2, 'Suwannee River State Park'), (674.2, 'Twin Rivers State Forest'), (687.5, 'Madison County roadwalk'), (735.7, 'Aucilla River'), (758.9, 'St. Marks National Wildlife Refuge'), (776.5, 'St. Marks'), (781.7, 'St. Marks National Wildlife Refuge'), (804.3, 'Apalachicola National Forest'), (870.1, 'Bristol roadwalk'), (881.4, 'Blountstown'), (885.7, 'Altha roadwalk'), (893.8, 'Upper Chipola River'), (895.4, 'Calhoun County roadwalk'), (912.4, 'Econfina Creek'), (931.2, 'Washington County roadwalk'), (945.4, 'Pine Log State Forest'), (953.4, 'Nokuse'), (968.6, 'Lafayette Creek'), (978.4, 'Nokuse'), (985.2, 'Eglin Air Force Base'), (1027.4, 'Crestview'), (1048.3, 'Yellow River Ravines'), (1059.4, 'Yellow River'), (1065.9, 'Eglin Air Force Base'), (1079.4, 'Navarre'), (1088.0, 'Gulf Islands National Seashore'), (1099.0, 'Pensacola Beach'), (1105.5, 'Fort Pickens, Gulf Islands')]
def land(m):
    r = LANDS[0][1]
    for a0, n in LANDS:
        if m >= a0: r = n
    return r
for c in camps: c['st'] = land(c['m'])
T['shelters'] = camps; T['states'] = [[a0, n] for a0, n in LANDS]; print('camps', len(camps), collections.Counter(c['k'] for c in camps), 'longest gap', max(b['m'] - a0['m'] for a0, b in zip(camps, camps[1:])))

# ---------- landmarks ----------
B = lambda region, m: round(D2R({'1': 0, '2W': 94.2, '3': 149.7, '4E': 263.5, '5': 467.5, '6': 688.8, '7': 880.8, '8S': 1056.3}[region] + m), 2)
P = lambda x, y: round(snap(x, y)[0], 2)
LM = [(0.0, 'Oasis, the southern terminus'), (B('1', 20.4), 'Raccoon Point'), (B('1', 23.1), 'The Black Lagoon'), (B('1', 36.1), 'Nobles homesite'), (B('1', 48.0), 'Ah-Tah-Thi-Ki Museum'), (98.0, 'Lake Okeechobee'), (122.17, 'Fisheating Creek'), (144.73, 'Kissimmee River'), (B('3', 48.4), 'Cathedral of Palms'), (B('3', 60.4), 'Kissimmee Prairie'), (220.24, 'S-65A lock'), (B('3', 77.3), 'KICCO ghost town'), (B('4E', 24.4), 'Old Union Cypress tramway'), (338.8, 'Christmas, Florida'), (362.63, 'Econlockhatchee River'), (B('4E', 117.7), 'Big Tree Park'), (B('4E', 123.6), 'I-4 bridge'), (392.74, 'Wekiva River'), (B('4E', 161.6), 'Alexander Springs'), (B('4E', 169.8), 'Farles Prairie'), (P(-81.7123, 29.1821), 'Juniper Springs'), (447.8, 'Juniper Prairie Wilderness'), (P(-81.6937, 29.2759), 'Hopkins Prairie'), (481.1, 'Rodman Reservoir'), (487.02, 'Buckman Lock'), (B('5', 28.3), 'Hoffman’s Crossing'), (B('5', 42.6), 'Etoniah Ravine'), (525.47, 'Gold Head Branch ravine'), (566.4, 'Lake Butler, about halfway'), (B('5', 120.6), 'Olustee Battlefield'), (B('5', 147.7), 'Big Shoals'), (626.0, 'White Springs'), (B('5', 157.7), 'Stephen Foster gazebo'), (B('5', 186.7), 'Holton Creek champion cypress'), (B('5', 201.7), 'The Big Oak'), (B('5', 202.4), 'Suwannee and Withlacoochee confluence'), (B('5', 207.4), 'Ellaville'), (B('6', 50.3), 'Aucilla Rapids'), (B('6', 54.7), 'Aucilla Sinks'), (B('6', 76.2), 'The Big Bend'), (776.47, 'St. Marks River'), (B('6', 98.2), 'The Cathedral of Palms, St. Marks'), (B('6', 133.8), 'Bradwell Bay'), (B('6', 170.2), 'Pitcher plant savanna'), (881.45, 'Apalachicola River, Central Time'), (B('7', 32.1), 'Econfina Creek'), (B('7', 40.0), 'Devil’s Hole Spring'), (952.96, 'Choctawhatchee River'), (B('7', 95.9), 'Steephead ravine'), (989.2, 'Alaqua Creek'), (1083.36, 'Santa Rosa Sound'), (1088.0, 'The Gulf beach'), (TOTAL - 0.02, 'Fort Pickens, the northern terminus')]
T['landmarks'] = sorted([[round(float(m), 2), n] for m, n in LM]); T['vistas'] = []
json.dump(T, open(REPO + '/data/trail.json', 'w'), separators=(',', ':'), ensure_ascii=False)

# ---------- water ----------
W = []
for bm, t in db:
    first = re.split(r'\*\*\*|Hikers permits|Attention', t)[0]
    pw, w = re.search(r'\bPW\b', first), re.search(r'\bW\b(?! (?:side|end|from river/slough to))', first)
    if not (pw or w): continue
    m = D2R(bm); g = re.search(r'(?:[Cc]ross|over|at|Pass|of|to|along|thru|[Tt]hrough)\s+(?:bridge over |over |under |edge |south edge of )?((?:[A-Z][\w’\'.\-]+ )+(?:Creek|River|Slough|Branch|Canal|Pond|Run|Springs?|Lake|Swamp))', first)
    name, src = (g.group(1), 'river' if re.search('River|Canal|Lake|Pond', g.group(1)) else 'spring' if 'Spring' in g.group(1) else 'creek') if g else ('Pitcher pump', 'pump') if 'pump' in first and 'pump house' not in first else ('Water spigot', 'tap') if pw else ('Cypress dome', 'swamp') if 'cypress dome' in first else ('Pond', 'pond') if re.search('pond|lake', first, re.I) else ('Small creek', 'creek')
    if pw and not g: name, src = 'Water spigot', 'tap'
    name = {'Three Lake': 'Lake', 'Billy Lake Road. Billy Lake': 'Billy Lake', 'Holton Creek River': 'Holton Creek'}.get(name, name)
    W.append([round(m, 2), name, src])
for m, n, ang, *_ in real:                              # mapped streams that cross a footpath get a stream you can see
    if n and surf(m) in (0, 1, 4): W.append([m, n, 'stream'])
    elif not n and surf(m) == 0 and hab[idx(m)] not in (1, 3, 4, 13): W.append([m, 'Small creek', 'stream'])
W.sort(); o = []
for w in W:
    if o and w[0] - o[-1][0] < .16:
        if w[2] == 'stream' and o[-1][2] != 'stream': o[-1] = w if w[1] != 'Small creek' or o[-1][1] in ('Small creek',) else [w[0], o[-1][1], 'stream']
        continue
    o.append(w)
inbr = lambda m: any(b[0] - .01 < m < b[1] + .01 for b in BR)
W = [[w[0], w[1], 'river' if w[2] == 'stream' and inbr(w[0]) else w[2]] for w in o]; print('water', len(W), collections.Counter(w[2] for w in W), 'longest dry gap', max(b[0] - a0[0] for a0, b in zip(W, W[1:])))

# ---------- towns: coordinates of the real business districts, snapped to the closest point of the trail ----------
TW = [('Big Cypress Reservation', -81.0445, 26.3170, 1, None), ('Clewiston', -80.9345, 26.7537, 2, 98.4), ('Moore Haven', -81.0940, 26.8338, 1, None), ('Lakeport', -81.1240, 26.9750, 0, 122.8), ('Okeechobee', -80.8300, 27.2437, 2, 144.9), ('River Ranch', -81.2050, 27.7760, 1, 232.3), ('Christmas', -81.0170, 28.5360, 0, 339.2), ('Oviedo', -81.2081, 28.6730, 2, None), ('Lake Mary', -81.3560, 28.7560, 2, 384.6), ('Paisley', -81.5450, 28.9860, 1, 413.8), ('The 88 Store', -81.8400, 29.3540, 0, 467.9), ('Palatka', -81.6376, 29.6486, 2, 500.2), ('Keystone Heights', -82.0313, 29.7856, 2, None), ('Lake Butler', -82.3439, 30.0231, 2, None), ('White Springs', -82.7590, 30.3297, 1, None), ('Madison Campground', -83.3556, 30.3923, 0, None), ('JR’s Aucilla River Store', -83.9560, 30.1450, 0, B('6', 64.8)), ('St. Marks', -84.2043, 30.1580, 1, None), ('Panacea', -84.3870, 30.0340, 1, 802.9), ('Sopchoppy', -84.4918, 30.0615, 1, 804.2), ('Bristol', -84.9760, 30.4320, 1, 879.9), ('Blountstown', -85.0455, 30.4440, 2, None), ('Shelton’s Store', -85.2000, 30.5340, 0, B('7', 16.0)), ('Ebro', -85.8720, 30.4460, 0, 952.0), ('DeFuniak Springs', -86.1157, 30.7183, 2, 981.05), ('Crestview', -86.5706, 30.7597, 2, None), ('Navarre', -86.8640, 30.4020, 2, 1082.9), ('Pensacola Beach', -87.1411, 30.3332, 2, None)]
tw = []
for n, x, y, lv, fix in TW: m, d = snap(x, y); m = fix if fix else m; j = idx(m); d = math.hypot(x * K - XY[j, 0], y * 110950.0 - XY[j, 1]) / MI * 1.18; tw.append([round(float(m), 2), n, lv, round(d, 1)]); 
for q, b in zip(tw, tw[1:]): assert q[0] < b[0], (q, b)
print('towns', [(t[0], t[1], t[3]) for t in tw])
json.dump(dict(towns=[t[:3] for t in tw], water=W), open(REPO + '/data/logistics.json', 'w'), separators=(',', ':'), ensure_ascii=False)

# ---------- road crossings ----------
R = []
for m, n, ang, cls, l in X['roads']:
    if not n and l != 9: continue
    k = surf(m); d = abs(ang - brg[idx(m)]) % 180; d = min(d, 180 - d)
    if d < 35 or (k in (1, 2) and l == 8) or l == 9 and k == 2: continue
    n = n or 'Railroad'; dirt = l == 8 and bool(re.search(r'\b(Forest|FR|NF|Fs|Nfr|Rd \d|Grade|Tram|Trl|Trail|Camp|Hunt|Levee|Swamp|Ranch|Tower|Jeep|Ln|Aly|Pvt|Service|Pit)\b', n)) or (l == 8 and hab[idx(m)] not in (14, 15))
    R.append([m, n, 'rail' if l == 9 else 'hwy' if l == 2 else 'dirt' if dirt else 'road'])
R.sort(key=lambda r: r[0]); o = []; rank = dict(hwy=3, rail=2, road=1, dirt=0)
for r in R:
    if o and r[0] - o[-1][0] < .07:
        if rank[r[2]] > rank[o[-1][2]]: o[-1] = r
        continue
    o.append(r)
R = [r for r in o if not inbr(r[0]) and all(abs(r[0] - t[0]) > .09 for t in tw) and .3 < r[0] < TOTAL - .3]; print('roads', len(R), collections.Counter(r[2] for r in R))
SM = [w for w in json.load(open(C + 'waters.json'))]
open(REPO + '/src/crossings.js', 'w').write('// Real road and railway crossings (US Census TIGER lines, tools/ft/crossings.py): [mile, name, kind]. SNAP is kept for towns whose stop differs from their listed mile.\nexport const SNAP = {};\nexport const ROADS = ' + json.dumps(R, ensure_ascii=False, separators=(',', ':')) + ';\n')
json.dump(tw, open(C + 'towns.json', 'w'))
