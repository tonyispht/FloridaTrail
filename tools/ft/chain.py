#!/usr/bin/env python3
"""Step 2: join the Florida Trail Association's segments into one thru-hike line, south to north.
Usage: python3 -I tools/ft/chain.py CACHE_DIR
The thru-hike is walked as a shortest path over the official network, so side loops and spurs drop out by themselves.
Routes: lake = W (standard) or E around Lake Okeechobee, corridor = E (standard) or W around Orlando."""
import json, math, pickle, sys, collections
import numpy as np, networkx as nx
from scipy.spatial import cKDTree
C = sys.argv[1]
F = json.load(open(C + '/FNST_Master-0.json'))
KY = 110950.0
def xy(a): a = np.asarray(a); return np.c_[a[:, 0] * math.cos(math.radians(28.5)) * 111320, a[:, 1] * KY]
parts = []
for f in F:
    p = f['properties']; g = f['geometry']
    if not g or p['Designatio'] in ('Spur Trail', 'Side Trail') or p['Corridor'] == 'Blackwater River Side Trail': continue
    for l in ([g['coordinates']] if g['type'] == 'LineString' else g['coordinates']):
        l = np.array(l)[:, :2]
        if len(l) > 1: parts.append((l, p))
V = np.vstack([l for l, _ in parts]); XY = xy(V); T = cKDTree(XY)
def graph(lake, corr):
    G = nx.Graph(); o = 0; ends = []
    for l, p in parts:
        n = len(l); d = np.hypot(*np.diff(XY[o:o + n], axis=0).T); nm = p['Trail_Name'] or ''
        k = 1.0
        if lake == 'W' and ('Okeechobee East' in nm): k = 6
        if lake == 'E' and ('Okeechobee West' in nm or 'Moore Haven' in nm): k = 6
        if corr == 'E' and p['Corridor'] == 'Western': k = 6
        if corr == 'W' and p['Corridor'] == 'Eastern': k = 6
        for i in range(n - 1): G.add_edge(o + i, o + i + 1, w=float(d[i]) * k + 1e-6, d=float(d[i]))
        ends += [(o, o, n), (o + n - 1, o, n)]; o += n
    for e, a, n in ends:                                     # a segment's end touches other segments: join within 120 m
        for j in T.query_ball_point(XY[e], 120):
            if a <= j < a + n: continue
            dd = float(np.hypot(*(XY[e] - XY[j])))
            if not G.has_edge(e, j): G.add_edge(e, j, w=dd * 4 + 0.5, d=dd)
    return G
def near(lon, lat): return int(T.query(xy([[lon, lat]])[0])[1])
if __name__ == '__main__':
    lat = V[:, 1]; print('south end', V[lat.argmin()], 'west end', V[V[:, 0].argmin()])
    out = {}
    own = np.concatenate([np.full(len(l), i) for i, (l, _) in enumerate(parts)])
    for lake in 'WE':
        for corr in 'EW':
            G = graph(lake, corr)
            # big gaps in the network: join the pieces by their closest points
            for _ in range(60):
                cc = sorted(nx.connected_components(G), key=len, reverse=True); a, b = near(*V[lat.argmin()]), near(-87.2798, 30.324)
                ca = nx.node_connected_component(G, a)
                if b in ca: break
                rest = np.array([n for n in G if n not in ca]); A = np.array(list(ca)); d, i = cKDTree(XY[A]).query(XY[rest]); k = int(d.argmin())
                G.add_edge(int(A[i[k]]), int(rest[k]), w=float(d[k]) * 4, d=float(d[k])); print('  gap', round(float(d[k])), 'm at', V[rest[k]].round(4), parts[own[rest[k]]][1]['Trail_Name'])
            P = nx.shortest_path(G, a, b, weight='w'); mi = sum(G[u][v]['d'] for u, v in zip(P, P[1:])) / 1609.344
            L = V[P]; seg = [own[p] for p in P]; k = np.cos(np.radians(L[:-1, 1])) * 111320; true = np.hypot(np.diff(L[:, 0]) * k, np.diff(L[:, 1]) * KY).sum() / 1609.344
            print('lake', lake, 'corridor', corr, 'points', len(P), 'miles', round(true, 1)); out[lake + corr] = (L, [parts[s][1] for s in seg])
    pickle.dump(out, open(C + '/routes.pkl', 'wb'))
    L, pr = out['WE']; k = np.cos(np.radians(L[:-1, 1])) * 111320; d = np.r_[0, np.cumsum(np.hypot(np.diff(L[:, 0]) * k, np.diff(L[:, 1]) * KY))] / 1609.344
    last = None
    for i, p in enumerate(pr):
        key = (p['Trail_Name'], p['Trail_Surf'], p['LandUnit_N'])
        if key != last: print(f"{d[i]:7.1f} {p['Trail_Name']} | {p['Trail_Surf']} | {p['LandUnit_N']} | {L[i].round(3)}"); last = key
