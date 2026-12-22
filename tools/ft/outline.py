#!/usr/bin/env python3
"""The shape of Florida for the trail map. Usage: python3 -I tools/ft/outline.py STATES_10M_TOPOJSON REPO_DIR
Sources: us-atlas (US Census cartographic boundaries, public domain data)."""
import sys, json, numpy as np, cv2
T = json.load(open(sys.argv[1])); sc, tr = T['transform']['scale'], T['transform']['translate']
arcs = [np.cumsum(np.array(a), 0) * sc + tr for a in T['arcs']]
g = next(x for x in T['objects']['states']['geometries'] if x['id'] == '12'); out = []
for poly in g['arcs']:
    for ring in poly[:1]:
        p = np.concatenate([(arcs[i] if i >= 0 else arcs[~i][::-1])[(1 if k else 0):] for k, i in enumerate(ring)]); q = (p * [0.88, 1] * 10000).astype(np.int32).reshape(-1, 1, 2); area = cv2.contourArea(q) / 1e8
        if area < 0.0012: continue
        s = cv2.approxPolyDP(q, 110, True).reshape(-1, 2) / [8800, 10000]; out.append(np.round(s, 3).tolist())
lake = [[-80.9, 27.19], [-80.78, 27.2], [-80.68, 27.1], [-80.62, 26.98], [-80.61, 26.87], [-80.69, 26.74], [-80.8, 26.7], [-80.93, 26.77], [-81.05, 26.87], [-81.08, 26.97], [-81.0, 27.07]]      # Lake Okeechobee, simplified by hand
print('rings', len(out), 'points', sum(map(len, out)))
open(sys.argv[2] + '/src/florida.js', 'w').write('// The outline of Florida and Lake Okeechobee for the trail map (tools/ft/outline.py). [longitude, latitude]\nexport const COAST = ' + json.dumps(out, separators=(',', ':')) + ';\nexport const LAKE = ' + json.dumps(lake, separators=(',', ':')) + ';\n')
