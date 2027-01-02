// Florida: terrain from real elevation, plants and standing water from the real habitat map, three levels of detail and distant tree pictures.
import * as THREE from 'three';
import * as D from './data.js';
import { pondAt } from './ponds.js';
import { ATM } from './sky.js';
import { makeMaterials, bakeTrees, impostorMaterial, uHole, uHoleB, uGndR, uEdgeR, uImp, uOpen, uNorth, VIEWS } from './materials.js';
export { uHoleB, uOpen };
import { makeFlora } from './flora.js';
import { rng, hash2, noise2, clamp, lerp, smooth } from './util.js';

const CH = 24, VN0 = 17, HALF_B = 1200, CELL_B = 12;
// r: how far real plants are grown (m); lod: stretches the distances at which plants change to simpler versions; imp: density of the distant woods, impR: how far they reach
export const QUALITY = {
  low: { r: 62, ground: 32, density: 0.62, imp: 0.5, impR: 520, lod: 0.82, shadow: 1024, pr: 1.25, msaa: 0, det: 0 },
  med: { r: 84, ground: 48, density: 0.85, imp: 0.85, impR: 700, lod: 0.92, shadow: 1536, pr: 1.35, msaa: 2, det: 1 },
  high: { r: 108, ground: 66, density: 1, imp: 1.1, impR: 900, lod: 1.15, shadow: 2048, pr: 1.8, msaa: 4, det: 1 },
  // Ultra: for flagship phones and gaming PCs. Wider and denser woods (pack < 1 packs the scatter grids tighter), finer terrain mesh (vn),
  // 4K sun shadows over a wider box, volumetric fog and light shafts, sharper AO and soft focus (see post.js), sun flare.
  ultra: { r: 132, ground: 100, density: 1.25, imp: 1.6, impR: 1100, lod: 1.7, shadow: 4096, pr: 2.2, msaa: 4, ultra: true, vn: 25, pack: 0.86, shadowExt: 42, det: 2 }
};

/* ---------- where is the trail? ---------- */
const HS = 24;
let hash = new Map(), pts = [], win = { a: 0, b: 0, frame: -1 };
const key = (i, j) => i * 100003 + j;
export function buildPathIndex(s) {
  const a = Math.max(0, s - 3200), b = Math.min(D.TOTAL_M, s + 3200);
  hash = new Map(); pts = []; win = { a, b, frame: D.frame.id, s };
  const p = {};
  for (let u = a; u <= b + 3; u += 4) {
    D.pathPos(Math.min(u, D.TOTAL_M), p);
    const k = pts.length;
    const m = Math.min(u, D.TOTAL_M) / D.MI, b = D.bridgeAt(m), sf = D.surfaceAt(m);
    pts.push({ x: p.x, y: p.y, z: p.z, s: u, k: sf[1], b, c: b && b[2] !== 'board' ? NaN : p.y - demXZ(p.x, p.z) });
    const h = key(Math.floor(p.x / HS), Math.floor(p.z / HS));
    let l = hash.get(h); if (!l) hash.set(h, l = []); l.push(k);
  }
  for (let i = 0; i < pts.length; i++) if (Number.isNaN(pts[i].c)) {          // over a river the banks keep their own heights
    let j = i; while (j < pts.length && Number.isNaN(pts[j].c)) j++; const a0 = i ? pts[i - 1].c : 0, b0 = j < pts.length ? pts[j].c : a0; for (let q = i; q < j; q++) pts[q].c = a0 + (b0 - a0) * (q - i + 1) / (j - i + 1); i = j;
  }
}
export function needsPathIndex(s) { return win.frame !== D.frame.id || Math.abs(s - win.s) > 900; }
const near = { d: 0, side: 0, y: 0, s: 0, x: 0, z: 0, k: 0, b: null, c: 0 };
export function nearest(x, z, R) {
  const i = Math.floor(x / HS), j = Math.floor(z / HS), n = Math.ceil(R / HS);
  let best = R * R, bk = -1;
  for (let ring = 0; ring <= n; ring++) {
    if (bk >= 0 && (ring - 1) * HS * (ring - 1) * HS > best) break;
    for (let a = -ring; a <= ring; a++) for (let b = -ring; b <= ring; b++) {
      if (Math.max(Math.abs(a), Math.abs(b)) !== ring) continue;
      const l = hash.get(key(i + a, j + b)); if (!l) continue;
      for (const k of l) { const p = pts[k], d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < best) { best = d; bk = k; } }
    }
  }
  if (bk < 0) return null;
  let found = false;
  for (const k of [bk - 1, bk]) {
    const p = pts[k], q = pts[k + 1]; if (!p || !q) continue;
    const dx = q.x - p.x, dz = q.z - p.z, L = dx * dx + dz * dz || 1;
    const t = clamp(((x - p.x) * dx + (z - p.z) * dz) / L, 0, 1);
    const cx = p.x + dx * t, cz = p.z + dz * t, d = Math.hypot(x - cx, z - cz);
    if (!found || d < near.d) {
      found = true; near.d = d; near.side = (dx * (z - cz) - dz * (x - cx)) > 0 ? 1 : -1;   // +1 = right of travel
      near.y = lerp(p.y, q.y, t); near.s = lerp(p.s, q.s, t); near.x = cx; near.z = cz; near.k = p.k; near.b = p.b; near.c = lerp(p.c, q.c, t);
    }
  }
  return found ? near : null;
}

/* ---------- ground height ---------- */
let meshing = false;                                 // true while terrain meshes are built: solid structures (Fontana Dam) keep the drawn ground well under their deck
export const farBed = { fn: null };                  // lowers the distant terrain under big lakes (src/fontana.js)
export const clears = [];                            // where a camp keeps ferns and brush away {x,z,r}; the ground and the trees are left alone (wildcamp.js)
export const pads = [];                              // flattened shelter sites {x,z,y,r}
const demXZ = (x, z) => D.demNear(D.latOf(z), D.lonOf(x));
// How deep water stands in each habitat in a wet January (metres), and how that varies: flood.k follows the season (main.js)
export const flood = { k: 1 };
const H = D.H, WETD = Array(32).fill(0); for (const [n, v] of Object.entries({ cypress: 0.66, swamp: 0.46, marsh: 0.5, wetprairie: 0.28, wetflat: 0.09, saltmarsh: 0.2, water: 0.5, shrubwet: 0.44, mangrove: 0.45 })) WETD[H[n]] = v;
// how much of that depth reaches the tread: all of it in Big Cypress and Bradwell Bay, where hikers wade; elsewhere the path takes the higher ground
export const wadeK = (mi) => (mi < 30.4 ? 1 : mi < 41 ? 0.75 : mi > 821.5 && mi < 834 ? 1.3 : mi > 804 && mi < 870 ? 0.45 : 0.3) + (Math.abs(mi - 22.93) < 0.12 ? 0.55 : 0);
const dikeAt = (mi, k) => mi > 98.7 && mi < 144.9 && (k === 3 || k === 5);                  // the Herbert Hoover Dike round Lake Okeechobee
const sandy = (mi) => mi > 1084.3;                  // Santa Rosa Island
export function groundH(x, z, info) {
  const lat = D.latOf(z), lon = D.lonOf(x); let base = D.demNear(lat, lon);
  const n = nearest(x, z, 160); let d = 999, side = 0, kind = 0, ny = base, mi = win.s / D.MI, brg = null;
  if (n) {
    d = n.d; side = n.side; kind = n.k; ny = n.y; mi = n.s / D.MI; brg = n.b;
    base += n.c * (1 - (kind === 5 || dikeAt(mi, kind) ? smooth(20, 70, d) : smooth(10, 150, d)));
    if (dikeAt(mi, kind)) base -= 5.2 * smooth(4.5, 27, d); else if (kind === 5) base -= 2.7 * smooth(3.4, 12, d);      // a levee stands above the country it holds back
  }
  const ns = n ? n.s : -1;      // (kept: a pad's shape may call nearest() too, which reuses the same object)
  const over = brg && brg[2] !== 'board', K = D.shoreAt(lat, lon, WETD); let sd = K.sd, wl = K.wl, dv = K.v * flood.k; const pq = pondAt(lat, lon);
  if (pq) { if (pq.sd < 60 || sd > -10) { sd = pq.sd; if (pq.wl === pq.wl) wl = pq.wl; } if (!pq.wood) dv = 0; }       // the true outlines of Ocala's ponds take over from the coarse map
  // the made width beside the hiker: a road lies to the right of the shoulder you walk
  const hw = kind === 0 || kind === 6 ? 0.6 : kind === 2 ? (side > 0 ? 9.6 : 2.4) : kind === 5 ? 3 : kind === 1 ? 2.6 : 2.2;
  if (n && !over) {
    sd = Math.max(sd, (mi > 1105.5 ? 24 : kind === 6 ? 22 : kind === 0 ? 4.5 : dikeAt(mi, kind) ? 30 : hw + 5) - d);
    if (kind === 0 || kind === 6) dv *= brg ? 1 : lerp(wadeK(mi), 1, smooth(1.4, 5, d)); else dv *= dikeAt(mi, kind) ? smooth(26, 36, d) : smooth(hw, hw + 5, d);
    if (kind === 5 && side > 0 && mi > 61 && mi < 90) { const c = Math.abs(d - 23) - 9; if (c < sd) { sd = c; wl = ny - 3.4; } }      // the borrow canal beside the L levees
  }
  let h = base, w = base - 2;
  const rough = ((noise2(x * 0.16, z * 0.16) - 0.5) * 0.42 + (noise2(x * 0.55, z * 0.55) - 0.5) * 0.16) * smooth(1.3, 8, d);
  let dep = -1;
  if (dv > 0.015) {                                                           // swamp and marsh: hummocks and hollows under a level sheet of water
    dep = Math.min(1.05, dv * (0.45 + 1.1 * noise2(x * 0.045, z * 0.045)) - 0.1 - 0.22 * smooth(0.6, 0.8, noise2(x * 0.23 + 9, z * 0.23)) * smooth(1, 3, d));
    h = base - dep * (dep > 0 ? 1 : 0.7) + rough * (1 - Math.min(1, dv * 5)); w = base;
  } else h = base + rough;
  if (sd < 34 && wl === wl) {                                                 // lakes, rivers, canals and the Gulf
    const sea = sandy(mi);
    if (sd < 0) { h = pq && pq.wl === pq.wl ? wl - 0.1 - 2.9 * (1 - Math.exp(sd * 0.055)) : wl - Math.min(3.4, 0.1 - sd * (sea ? 0.05 : 0.15)); w = wl; }
    else { h = lerp(wl - 0.1, Math.max(h, wl + 0.12), smooth(0, sea || pq?.river ? 32 : 16, sd)); w = lerp(wl, Math.max(w, wl - 1.5), smooth(4, 32, sd)); }
  }
  if (n) {
    if (over) { if (!meshing && d < (brg[2] === 'road' ? (side > 0 ? 9.6 : 2.2) : 1.5)) { h = ny + 0.04; w = -99; } }
    else if (brg) { if (!meshing && d < 0.75) { h = ny + 0.34; } }
    else {
      const t = kind === 0 || kind === 6 ? smooth(0.6, 3.2, d) : smooth(hw, hw + 5.5, d);
      if (t < 1) h = lerp(ny - Math.max(0, kind ? 0 : dep) + (noise2(x * 1.3, z * 1.3) - 0.5) * (kind > 1 ? 0.02 : 0.06), h, t);
      if (kind === 0) h -= 0.05 * (1 - smooth(0.35, 0.95, d));
    }
  }
  for (const p of pads) {
    if (p.shape) { h = (meshing && p.under ? p.under : p.shape)(x, z, h); continue; }   // creek beds sink the ground to the water
    if (p.carve) { h -= p.carve(x, z); continue; }
    if (p.clear) continue;                      // cleared of plants only
    const q = Math.hypot(x - p.x, z - p.z);
    if (q < p.r + 7) h = lerp(p.y, h, smooth(p.r, p.r + 7, q));
  }
  if (info) { info.d = d; info.side = side; info.s = ns; info.y = ny; info.w = w; info.k = over ? 0 : kind; info.sd = sd; info.dv = dv; info.b = brg; info.sand = pq ? pq.sand : 0; info.clr = pq ? pq.clear : 0; info.riv = !!pq?.river; info.pond = pq && pq.sd < 40 && !pq.river ? (pq.hid ? 2 : 1) : 0; }
  return h;
}
const WI = {};
export function waterAt(x, z) { const h = groundH(x, z, WI); for (const p of pads) if (p.pool && p.pool(x, z) && p.wy > h) return { depth: p.wy - h, y: p.wy, sd: -4 };      // the walled springs and sinks
  return { depth: Math.max(0, WI.w - h), y: WI.w, sd: WI.sd }; }      // standing water at a point: its depth and level
// habitat at a point, with the map's 33 m squares broken up into natural edges
export function habXZ(x, z) { const f = D.habFine(D.latOf(z), D.lonOf(x)); if (f > 18) return f; const h = D.habFine(D.latOf(z + (noise2(x * 0.05 + 3, z * 0.05) - 0.5) * 34), D.lonOf(x + (noise2(x * 0.05, z * 0.05 + 7) - 0.5) * 34)) || H.flatwoods; return h > 18 ? H.scrub : h; }

/* ---------- vertex colouring shared by distant terrain ---------- */
const COL = new THREE.Color();
const FARC = {}; for (const [n, c] of Object.entries({ cypress: [0.075, 0.095, 0.045, 1], swamp: [0.04, 0.085, 0.025, 1], marsh: [0.17, 0.155, 0.06, 0.05], wetprairie: [0.13, 0.14, 0.05, 0.05], wetflat: [0.065, 0.105, 0.035, 0.7], flatwoods: [0.055, 0.1, 0.035, 0.75], dryprairie: [0.15, 0.145, 0.055, 0.08], sandhill: [0.085, 0.115, 0.045, 0.6], scrub: [0.06, 0.095, 0.045, 0.8], hammock: [0.032, 0.085, 0.02, 1], dune: [0.5, 0.48, 0.42, 0], saltmarsh: [0.16, 0.13, 0.055, 0], water: [0.02, 0.045, 0.05, -2], pasture: [0.11, 0.155, 0.045, 0.05], urban: [0.09, 0.115, 0.055, 0.5], plantation: [0.045, 0.09, 0.032, 0.95], shrubwet: [0.06, 0.095, 0.035, 0.7], mangrove: [0.035, 0.085, 0.025, 0.8], pondgrass: [0.21, 0.165, 0.08, 0.02], shallows: [0.05, 0.065, 0.045, -1] })) FARC[H[n]] = c;
function farColor(out, x, z, sea, far) {      // far: the land beyond a mile or so needs no pond outlines
  const h = far ? D.habRaw(D.latOf(z), D.lonOf(x)) || H.flatwoods : habXZ(x, z), c = FARC[h] || FARC[H.flatwoods], v = 0.8 + noise2(x * 0.0021, z * 0.0021) * 0.25 + noise2(x * 0.009, z * 0.009) * 0.2;
  if (c[3] < -1) { sea ? out.setRGB(0.012, 0.13, 0.15) : out.setRGB(0.018, 0.036, 0.04); return { c: out, f: -2, h }; }
  return { c: out.setRGB(c[0] * v, c[1] * v, c[2] * v), f: c[3], h };
}

function gridGeo(n) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * n * 3), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * n * 3), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * n * 3), 3));
  const idx = new Uint32Array((n - 1) * (n - 1) * 6);
  let k = 0;
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
    idx[k++] = a; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = d;
  }
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}
function gridNormals(g, n) {
  const P = g.attributes.position.array, N = g.attributes.normal.array;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const l = (j * n + Math.max(i - 1, 0)) * 3, r = (j * n + Math.min(i + 1, n - 1)) * 3, u = (Math.max(j - 1, 0) * n + i) * 3, d = (Math.min(j + 1, n - 1) * n + i) * 3;
    const sx = (P[r + 1] - P[l + 1]) / (P[r] - P[l]), sz = (P[d + 1] - P[u + 1]) / (P[d + 2] - P[u + 2]);
    const len = Math.hypot(sx, 1, sz), o = (j * n + i) * 3;
    N[o] = -sx / len; N[o + 1] = 1 / len; N[o + 2] = -sz / len;
  }
}

export function regionRock() { return { tint: [1.12, 1.08, 0.98], sharp: false }; }      // pale limestone, wherever the Suwannee and Aucilla show it

/* ---------- the world ---------- */
const SPTINT = { liveoak: [0.86, 0.94, 0.72], oak: [1.05, 1.1, 0.8], magnolia: [0.72, 0.95, 0.72], bay: [0.8, 1.05, 0.78], mangrove: [0.85, 1.1, 0.7], titi: [1.05, 1.1, 0.75], myrtle: [1.25, 1.3, 0.95], scruboak: [1.1, 1.12, 0.92], sandpine: [1.0, 1.05, 0.85], longleaf: [1.12, 1.12, 0.92], slashpine: [0.92, 1.0, 0.88], turkeyoak: [1.0, 0.95, 0.7] };
const SHADOWLESS = new Set(['grass', 'drygrass', 'meadow', 'wiregrass', 'blaze', 'galax', 'lily', 'lettuce', 'duckweed', 'pitcher', 'iris', 'swamplily', 'seaoats']);
const COVERS = new Set(['grass', 'herb', 'fern', 'evfern', 'galax', 'stone', 'stick', 'drygrass', 'meadow', 'wiregrass', 'sawgrass', 'cattail', 'seaoats', 'grassstage', 'lily', 'lettuce', 'duckweed', 'pitcher', 'iris', 'swamplily']);          // only drawn close by
const BROADLEAF = new Set(['cypress']);
export const CLEAR = { half: 1.1, low: 0.85, high: 2.9 };   // metres the walker needs free of branches
const TALL = ['liveoak', 'sabal', 'youngsabal', 'baldcypress', 'pondcypress', 'longleaf', 'slashpine', 'sandpine', 'magnolia', 'maple', 'oak', 'turkeyoak', 'snag', 'palmetto', 'titi', 'bay', 'myrtle', 'scruboak', 'mangrove', 'azalea', 'liana'];
// which trees, shrubs and ground plants grow in each habitat: [name, chance per grid cell]. The first number is the grid (metres).
// region: 0 Big Cypress and the Everglades edge, 1 central Florida, 2 north Florida, 3 the Panhandle
const regionOf = (mi) => (mi < 97 ? 0 : mi < 480 ? 1 : mi < 804 ? 2 : 3);
function flora(h, g) {
  const S = g < 3 ? 1 : 0.12, south = g < 2;      // cabbage palms fade out west of St. Marks
  switch (h) {
    case H.cypress: return { t: [['pondcypress', g === 0 ? 0.62 : 0.4], ['baldcypress', g === 0 ? 0.07 : 0.24], ['sabal', 0.03 * S], ['maple', 0.05]], s: [['knee', 0.13], ['fern', 0], ['bay', 0.05], ['youngsabal', 0.012 * S], ['myrtle', 0.05]], c: [['fern', 0.13], ['sawgrass', g === 0 ? 0.17 : 0.06], ['swamplily', 0.012], ['iris', 0.012]], w: 0.9 };
    case H.swamp: return { t: [['baldcypress', 0.2], ['maple', 0.13], ['oak', 0.1], ['magnolia', 0.14], ['sabal', 0.17 * S], ['slashpine', 0.03]], s: [['knee', 0.07], ['bay', 0.17], ['youngsabal', 0.07 * S], ['titi', g === 3 ? 0.13 : 0.02], ['liana', 0.045], ['palmetto', 0.05]], c: [['fern', 0.42], ['herb', 0.16], ['swamplily', 0.012]], w: 0.7 };
    case H.shrubwet: return { t: [['magnolia', 0.1], ['slashpine', 0.05], ['pondcypress', 0.05], ['maple', 0.05]], s: [['titi', 0.44], ['bay', 0.2], ['myrtle', 0.12], ['liana', 0.02]], c: [['fern', 0.22], ['sawgrass', 0.08], ['pitcher', g === 3 ? 0.03 : 0]], w: 0.4 };
    case H.marsh: return { t: [['pondcypress', 0.004]], s: [['myrtle', 0.012]], c: [['sawgrass', 0.6], ['cattail', 0.05], ['meadow', 0.16], ['iris', 0.01]], w: 1 };
    case H.wetprairie: return { t: [['pondcypress', g === 0 ? 0.05 : 0.008], ['sabal', 0.008 * S], ['slashpine', 0.006]], s: [['myrtle', 0.02], ['palmetto', 0.004]], c: [['sawgrass', 0.13], ['wiregrass', 0.36], ['meadow', 0.22], ['pitcher', g === 3 ? 0.07 : 0], ['iris', 0.015]], w: 1 };
    case H.saltmarsh: return { t: [['sabal', 0.006 * S]], s: [['myrtle', 0.01]], c: [['sawgrass', 0.18], ['drygrass', 0.5], ['meadow', 0.1]], w: 0.2 };
    case H.mangrove: return { t: [], s: [['mangrove', 0.6]], c: [], w: 0 };
    case H.wetflat: return { t: [[g === 3 ? 'longleaf' : 'slashpine', 0.1], ['pondcypress', 0.035], ['sabal', 0.03 * S]], s: [['palmetto', 0.15], ['myrtle', 0.07], ['bay', 0.04], ['titi', g === 3 ? 0.05 : 0]], c: [['wiregrass', 0.45], ['fern', 0.06], ['pitcher', g === 3 ? 0.035 : 0], ['meadow', 0.1]], w: 0.5 };
    case H.flatwoods: return { t: [[g === 3 ? 'longleaf' : 'slashpine', 0.105], ['longleaf', g === 3 ? 0.03 : 0.035], ['sabal', 0.022 * S], ['oak', 0.012]], s: [['palmetto', g === 3 ? 0.34 : 0.5], ['myrtle', 0.05], ['scruboak', 0.03]], c: [['wiregrass', 0.4], ['fern', 0.05], ['grassstage', 0.012]], w: 0 };
    case H.dryprairie: return { t: [['sabal', 0.004], ['slashpine', 0.002]], s: [['palmetto', 0.26], ['myrtle', 0.02]], c: [['wiregrass', 0.52], ['meadow', 0.16], ['drygrass', 0.06]], w: 0 };
    case H.sandhill: return { t: [['longleaf', 0.085], ['turkeyoak', 0.12], ['oak', 0.015]], s: [['palmetto', 0.04], ['scruboak', 0.05]], c: [['wiregrass', 0.44], ['grassstage', 0.035], ['drygrass', 0.03]], w: 0 };
    case H.scrub: return { t: [['sandpine', 0.2], ['turkeyoak', 0.03]], s: [['scruboak', 0.5], ['palmetto', 0.2], ['myrtle', 0.05]], c: [['wiregrass', 0.09], ['drygrass', 0.03]], w: 0 };
    case H.hammock: return { t: [['liveoak', south ? 0.12 : 0.14], ['sabal', south ? 0.3 : 0.16 * S], ['oak', 0.09], ['magnolia', south ? 0.05 : 0.12], ['maple', 0.02]], s: [['youngsabal', 0.13 * S], ['palmetto', 0.2], ['bay', 0.08], ['liana', 0.05], ['azalea', g > 1 ? 0.025 : 0], ['myrtle', 0.04]], c: [['fern', 0.36], ['herb', 0.12], ['evfern', 0.05], ['grass', 0.1]], w: 0 };
    case H.dune: return { t: [], s: [['scruboak', 0.05], ['myrtle', 0.012]], c: [['seaoats', 0.3], ['drygrass', 0.05]], w: 0 };
    case H.pasture: return { t: [['sabal', 0.007 * S], ['liveoak', 0.004]], s: [['palmetto', 0.006]], c: [['meadow', 0.24], ['grass', 0.5]], w: 0 };
    case H.urban: return { t: [['liveoak', 0.028], ['sabal', 0.03 * S], ['slashpine', 0.03], ['oak', 0.02]], s: [['palmetto', 0.03], ['myrtle', 0.03]], c: [['grass', 0.5], ['herb', 0.03]], w: 0 };
    case H.plantation: return { t: [['slashpine', 0.5]], rows: true, s: [['palmetto', 0.12], ['myrtle', 0.05]], c: [['wiregrass', 0.18], ['fern', 0.06], ['drygrass', 0.05]], w: 0 };
    case H.pondgrass: return { t: [['longleaf', 0.006], ['sandpine', 0.003]], s: [['myrtle', 0.004]], c: [['drygrass', 0.34], ['wiregrass', 0.4], ['meadow', 0.2]], w: 0 };      // the gold ring round an Ocala pond
    case H.shallows: return { t: [], s: [], c: [], w: 0 };
    default: return { t: [], s: [], c: [['cattail', 0.1]], w: 1 };
  }
}
const SANDY = { [H.dune]: 1, [H.scrub]: 0.95, [H.sandhill]: 0.62, [H.flatwoods]: 0.16, [H.dryprairie]: 0.2, [H.urban]: 0.12, [H.plantation]: 0.08, [H.pondgrass]: 0.22 }, STRAW = { [H.pondgrass]: 1,  [H.marsh]: 1, [H.wetprairie]: 0.9, [H.dryprairie]: 0.7, [H.saltmarsh]: 1, [H.wetflat]: 0.4 }, GREEN = { [H.pasture]: 0.9, [H.urban]: 0.75, [H.hammock]: 0.08 }, MOSSY = { [H.swamp]: 0.5, [H.cypress]: 0.4, [H.hammock]: 0.34, [H.shrubwet]: 0.35 }, PINY = new Set([H.flatwoods, H.wetflat, H.sandhill, H.plantation, H.scrub]);
// places where the real trail stands on an open bank: [mile, name, from, to] in compass degrees; the trees between you and the water are left out
const OVERLOOKS = [[432.44, '', 220, 330], [432.52, '', 225, 320], [616.8, '', 240, 325, 48], [616.83, '', 240, 330, 48], [616.86, '', 240, 330, 48], [616.89, '', 240, 335, 48], [616.95, '', 250, 345, 45], [617.02, '', 260, 355, 40], [616.92, '', 245, 340, 46], [616.98, '', 255, 350, 44], [617.05, '', 265, 10, 38], [627.19, '', 95, 190, 55], [655.42, '', 120, 230, 50], [671.3, '', 120, 230, 60], [676.4, '', 200, 330, 50], [740.46, '', 240, 350, 45], [776.44, '', 200, 330, 45]];
const SHRUBBY = { [H.scrub]: 0.85, [H.shrubwet]: 0.8, [H.swamp]: 0.3, [H.hammock]: 0.35, [H.flatwoods]: 0.18, [H.sandhill]: 0.12 };
const SHADY = { [H.swamp]: 0.16, [H.cypress]: 0.42, [H.hammock]: 0.16, [H.shrubwet]: 0.4, [H.wetflat]: 0.5, [H.flatwoods]: 0.5, [H.plantation]: 0.35, [H.mangrove]: 0.3, [H.scrub]: 0.6 };
const springs = (mi) => (sandy(mi) || mi > 1083 ? 1 : Math.abs(mi - 442.1) < 0.8 || Math.abs(mi - 424.3) < 0.6 ? 0.85 : mi > 912 && mi < 925 ? 0.55 : Math.abs(mi - 781.3) < 0.4 ? 0.5 : 0);
const CC = new THREE.PerspectiveCamera(), FR = new THREE.Frustum(), SP = new THREE.Sphere();
// add plant i of a packed group to a level's instance buffers (they double in size when full)
const WILD = 24 / 7, thinAt = (rho) => 170 / Math.pow(Math.max(rho, 0.02), 0.55);                      // how far off a tree of that rank still stands
const OUT = 3, clampN = (v, a, b) => Math.max(a, Math.min(b, v));      // rings of picture-only patches round the grown ones
const WS = 7;                                          // numbers kept per plant: middle x y z, radius, width, height, place in the order
function put(l, g, i) {
  const a0 = l.meshes[0]; if (!a0) return; let cap = a0.instanceMatrix.count;
  if (l.n >= cap) for (const m of l.meshes) { const nm = new Float32Array(cap * 32), nc = new Float32Array(cap * 6); nm.set(m.instanceMatrix.array); nc.set(m.instanceColor.array); m.dispose(); m.instanceMatrix = new THREE.InstancedBufferAttribute(nm, 16); m.instanceColor = new THREE.InstancedBufferAttribute(nc, 3); }
  const M = a0.instanceMatrix.array, C = a0.instanceColor.array, s = g.m, o = l.n * 16, e = i * 16; for (let q = 0; q < 16; q++) M[o + q] = s[e + q];
  C[l.n * 3] = g.t[i * 3]; C[l.n * 3 + 1] = g.t[i * 3 + 1]; C[l.n * 3 + 2] = g.t[i * 3 + 2]; l.n++;
}
function flush(l) {
  const a = l.meshes[0]; if (!a) return;
  l.meshes.forEach((m, j) => { if (j && m.instanceMatrix !== a.instanceMatrix) { m.instanceMatrix = a.instanceMatrix; m.instanceColor = a.instanceColor; } m.count = l.n; m.visible = l.n > 0; });   // bark and leaves share one buffer
  if (l.n) for (const b of [a.instanceMatrix, a.instanceColor]) { b.clearUpdateRanges(); b.addUpdateRange(0, l.n * b.itemSize); b.needsUpdate = true; }
}
const V3 = new THREE.Vector3(), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P3 = new THREE.Vector3(), S3 = new THREE.Vector3();

const TRUNKS = Object.fromEntries(['oak', 'liveoak', 'maple', 'turkeyoak', 'magnolia', 'baldcypress', 'pondcypress', 'longleaf', 'slashpine', 'sandpine', 'sabal'].map((n) => [n, 1]));
function trunkR(v) { const a = []; const P = v.lods[0][0].geo.attributes.position; for (let i = 0; i < P.count; i++) if (P.getY(i) > 0.9 && P.getY(i) < 2.6) a.push(Math.hypot(P.getX(i), P.getZ(i))); a.sort((x, y) => x - y); return a.length > 6 ? a[Math.floor(a.length * 0.3)] : 0; }

// something that never moves: three need not work out its place again every frame
const fixed = (m) => { m.updateMatrix(); m.matrixAutoUpdate = false; m.matrixWorldNeedsUpdate = true; return m; };
const markTint = (x, z) => { const a = hash2(Math.round(x * 7), Math.round(z * 7)), b = hash2(Math.round(x * 7) + 5, Math.round(z * 7)); return [0.78 + a * 0.4, 0.82 + a * 0.2 + b * 0.16, 0.8 + b * 0.22]; };      // a marked tree always has the same color, close by and as a picture far off
export class World {
  constructor(scene, farScene, T, renderer, quality) {
    this.scene = scene; this.farScene = farScene;
    this.M = makeMaterials(T);
    const F = makeFlora(COVERS); this.species = F.S;
    this.samples = {};
    for (const name of TALL) {
      const pts = []; let reach = 0;
      for (const v of this.species[name].v) for (const { geo } of v.lods[0]) {
        const P = geo.attributes.position, step = Math.max(1, Math.floor(P.count / (260 / this.species[name].v.length)));
        for (let i = 0; i < P.count; i++) {
          reach = Math.max(reach, Math.hypot(P.getX(i), P.getZ(i)));
          if (i % step === 0) pts.push(P.getX(i), P.getY(i), P.getZ(i));
        }
      }
      // visit them in a scattered order so an intrusion is found early
      const n = pts.length / 3, mixed = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { const j = (i * 97) % n; mixed.set(pts.slice(j * 3, j * 3 + 3), i * 3); }
      this.samples[name] = { pts: mixed, reach };
    }
    // one instanced mesh per variant, level and material, plus simpler stand-ins that only the sun sees (they cast the shadows)
    this.kinds = []; this.kindOf = {};
    for (const [name, sp] of Object.entries(this.species)) sp.v.forEach((v, vi) => {
      const mk = (parts, shadow) => parts.map((p) => {
        const m = new THREE.InstancedMesh(p.geo, this.M[p.mat], 1); m.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(16 * 32), 16); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3 * 32).fill(1), 3);
        m.frustumCulled = false; m.count = 0; m.visible = false; m.castShadow = shadow; m.receiveShadow = !shadow;
        if (shadow) { m.onBeforeShadow = () => { m.count = m.userData.n; }; m.onBeforeRender = () => { m.count = 0; }; m.userData.broad = BROADLEAF.has(p.mat); }
        scene.add(fixed(m)); return m;
      });
      const k = { name, v: vi, far: sp.far, h: v.h, reach: v.reach, cell: v.cell, cover: COVERS.has(name), lods: v.lods.map((l) => ({ meshes: mk(l, false), n: 0 })), sh: SHADOWLESS.has(name) ? null : { meshes: mk(v.lods[Math.min(v.lods.length - 1, sp.imp || !COVERS.has(name) ? 1 : v.lods.length - 1)], true), n: 0 } };
      this.kinds.push(k); (this.kindOf[name] ||= []).push(k);
    });
    this.chunks = new Map(); this.outer = new Map(); this.queue = []; this.q = QUALITY.med; this.dirty = true; this.vistas = [];
    // mid terrain
    const nb = HALF_B * 2 / CELL_B + 1;
    this.nb = nb;
    const gb = gridGeo(nb);
    gb.setAttribute('aForest', new THREE.BufferAttribute(new Float32Array(nb * nb), 1));
    this.mid = new THREE.Mesh(gb, this.M.mid); this.mid.receiveShadow = false; this.mid.frustumCulled = false; this.mid.renderOrder = 6; scene.add(this.mid);       // after everything near, so hidden hillsides cost nothing
    // far terrain: spacing grows with distance
    this.nf = 221;
    const gf = gridGeo(this.nf);
    gf.setAttribute('aForest', new THREE.BufferAttribute(new Float32Array(this.nf * this.nf), 1));
    this.far = new THREE.Mesh(gf, this.M.far); this.far.frustumCulled = false; farScene.add(this.far);
    // distant trees: baked pictures of the trees above, lit live. near = the grown trees past their last level, wide = the woods beyond
    this.bake = bakeTrees(renderer, F.S, this.M, quality === 'high' || quality === 'ultra' ? 2048 : 1536);
    this.bake.shed = ['baldcypress', 'pondcypress', 'maple', 'turkeyoak', 'cypresstrunk'].flatMap((n) => F.S[n].v.map((v) => v.cell));      // the ones that drop their leaves
    this.M.impostor = impostorMaterial(this.bake);
    const card = (cap) => {
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
      g.setAttribute('iA', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4)); g.setAttribute('iC', new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3)); g.instanceCount = 0;
      const m = new THREE.Mesh(g, this.M.impostor); m.frustumCulled = false; m.receiveShadow = false; m.userData.cap = cap; scene.add(fixed(m)); return m;
    };
    this.imp = card(24000); this.impNear = card(12000); this.impOut = card(26000); this.impOut.renderOrder = 4; this.impNear = card(5000);
    this.imp.renderOrder = 4; this.impNear.renderOrder = 3;
    this.midC = null; this.farC = null; this.camKey = null; this.shKey = null;
  }

  // the ground changed only at these spots (a camp, a creek, a road or a landmark came or went): rebuild just the pieces they touch.
  // The land further out is left alone: rebuilding all of it on every about-face froze the game for a moment
  refresh(list) {
    if (!list?.length) return; let far = false; const L = []; for (const p of list) { if (!isFinite(p.x) || !isFinite(p.z)) continue; if (p.carve) far = true; L.push([p.x, p.z, p.reach ?? (p.carve ? 150 : Math.max(p.r > 0 ? p.r : 0, p.shape && !(p.r > 0) ? 60 : 0) + 9)]); }
    for (const [id, c] of this.chunks) { const x0 = c.cx * CH - 2, z0 = c.cz * CH - 2, w = CH + 4; if (L.some(([x, z, r]) => { const dx = Math.max(x0 - x, 0, x - x0 - w), dz = Math.max(z0 - z, 0, z - z0 - w); return dx * dx + dz * dz < r * r; })) { this.drop(c); this.chunks.delete(id); } }
    for (const [id, c] of this.outer) { const x0 = c.cx * CH - 2, z0 = c.cz * CH - 2, w = CH + 4; if (L.some(([x, z, r]) => { const dx = Math.max(x0 - x, 0, x - x0 - w), dz = Math.max(z0 - z, 0, z - z0 - w); return dx * dx + dz * dz < r * r; })) c.stale = true; }
    if (far) this.midC = null; this.dirty = true;
  }
  reset() {
    for (const c of this.chunks.values()) this.drop(c);
    this.chunks.clear(); this.outer.clear(); this.outDirty = true; this.queue = []; this.midC = this.farC = null; this.dirty = true;
  }
  // keep shrubs out of the spots where someone or something stands beside the trail
  keepClear(metres) {
    this.clear = new Set();
    for (const s of metres) for (let u = -18; u <= 6; u += 3) this.clear.add(Math.floor((s + u) / 6));
  }
  hidden(ps, d) { return d < 5 && !!this.clear?.has(Math.floor(ps / 6)); }
  setBare(bare) {
    const shade = bare < 0.6;
    if (shade === this.leafShade) return;
    this.leafShade = shade; this.shKey = null;
  }
  setQuality(q) { this.q = QUALITY[q]; ATM.uLodK.value = this.q.lod; ATM.uDet.value = this.q.det; ATM.uShR.value = this.q.shadowExt || 32; this.reset(); }
  // Is this piece of drawn ground still what the ground is? (a road, creek or shelter may have come or gone since it was made)
  stale(c) {
    const a = c.mesh.geometry.attributes.position.array, n = Math.round(Math.sqrt(a.length / 3)), h = n >> 1; meshing = true;
    try { for (const k of [0, n - 1, n * (n - 1), n * n - 1, h * n + h, h, h * n, h * n + n - 1, n * (n - 1) + h]) if (Math.abs(groundH(a[k * 3], a[k * 3 + 2]) - a[k * 3 + 1]) > 0.2) return true; } finally { meshing = false; } return false;
  }
  // the pieces round the hiker are checked all the time, the others in turn; a stale one is swapped in one go, so nothing blinks
  verify(px, pz, busy) {
    const all = [...this.chunks.entries()]; if (!all.length) return; this.vi = ((this.vi || 0) + 1) % 1e6;
    const close = all.filter(([, c]) => Math.abs((c.cx + 0.5) * CH - px) < CH * 1.6 && Math.abs((c.cz + 0.5) * CH - pz) < CH * 1.6), pickd = busy ? [] : [all[this.vi % all.length]]; if (close.length) pickd.push(close[this.vi % close.length]);
    for (const [id, c] of pickd) if (this.chunks.get(id) === c && this.stale(c)) { this.drop(c); this.chunks.set(id, this.buildChunk(c.cx, c.cz)); this.dirty = true; this.fixed = (this.fixed || 0) + 1; for (const [id2, c2] of close) if (c2 !== c && this.chunks.get(id2) === c2 && this.stale(c2)) { this.drop(c2); this.chunks.set(id2, this.buildChunk(c2.cx, c2.cz)); } break; }
  }
  drop(c) { if (c.water) { this.scene.remove(c.water); c.water.geometry.dispose(); } if (c.mesh) { this.scene.remove(c.mesh); c.mesh.geometry.dispose(); } }

  // cleared viewpoints at the Park Service's official vistas
  setVistas(s) {
    this.vistas = [];
    const p = {};
    for (const [mi, name, L, R, far = 110] of [...D.META.vistas, ...OVERLOOKS]) {
      const vs = mi * D.MI;
      if (Math.abs(vs - s) > 2500) continue;
      D.pathPos(vs, p);
      this.vistas.push({ x: p.x, z: p.z, L, R, name, far });
    }
  }
  openedByVista(x, z, d) {
    if (d < 2.2) return false;
    for (const v of this.vistas) {
      const dx = x - v.x, dz = z - v.z, r2 = dx * dx + dz * dz;
      if (r2 > v.far * v.far || r2 < 4) continue;
      if (!v.L && !v.R) { if (r2 < 14 * 14) return true; continue; }
      const b = (Math.atan2(dx, -dz) * 180 / Math.PI + 360) % 360, span = (v.R - v.L + 360) % 360 || 360;
      if ((b - v.L + 360) % 360 <= span) return true;
    }
    return false;
  }

  // the height of the ground as drawn (flat triangles between the grid points), for things so small that a few centimetres matter
  drawnH(x, z) {
    const cx = Math.floor(x / CH), cz = Math.floor(z / CH), c = this.chunks.get(cx + ',' + cz); if (!c || onRoad(x, z)) return groundH(x, z); const P = c.mesh.geometry.attributes.position.array, n = Math.round(Math.sqrt(P.length / 3)), u = (x / CH - cx) * (n - 1), v = (z / CH - cz) * (n - 1), i = Math.min(n - 2, Math.floor(u)), j = Math.min(n - 2, Math.floor(v)), a = u - i, b = v - j, y = (q, r) => P[((j + r) * n + i + q) * 3 + 1];
    return a + b < 1 ? y(0, 0) + (y(1, 0) - y(0, 0)) * a + (y(0, 1) - y(0, 0)) * b : y(1, 1) + (y(0, 1) - y(1, 1)) * (1 - a) + (y(1, 0) - y(1, 1)) * (1 - b);
  }
  // a tree trunk within r metres: { x, z, y, r } with r its radius at a squirrel's height
  trunksIn(x, z, r) {                                      // every trunk within r metres: { x, z, r }
    const L = []; for (const c of this.chunks.values()) { if (Math.abs((c.cx + 0.5) * CH - x) > CH + r || Math.abs((c.cz + 0.5) * CH - z) > CH + r) continue; for (const p of c.packed || []) { const k = p.k; if (!TRUNKS[k.name]) continue; k.tr ??= trunkR(this.species[k.name].v[k.v]); if (k.tr) for (let i = 0; i < p.n; i++) { const X = p.w[i * WS], Z = p.w[i * WS + 2]; if (Math.hypot(X - x, Z - z) < r) L.push({ x: X, z: Z, r: Math.max(0.07, k.tr * p.w[i * WS + 4] * (/cypress/.test(k.name) ? 1.7 : 1.15)) }); } } }
    return L;
  }
  // branches a bird could land on within r metres: { x, y, z (on the bark), r (half its thickness), yaw (the way the limb runs), top (the tip of a tree) }. Only trees that are really standing there
  perches(x, z, r) {
    const L = [], p = V3; for (const c of this.chunks.values()) { if (Math.abs((c.cx + 0.5) * CH - x) > CH + r || Math.abs((c.cz + 0.5) * CH - z) > CH + r) continue;
      for (const g of c.packed || []) { const P = this.species[g.k.name].v[g.k.v].perch; if (!P?.length) continue; for (let i = 0; i < g.n; i++) { if (Math.hypot(g.w[i * WS] - x, g.w[i * WS + 2] - z) > r + g.k.reach) continue; M4.fromArray(g.m, i * 16); const s = g.w[i * WS + 4], yaw = Math.atan2(g.m[i * 16 + 8], g.m[i * 16 + 10]); for (const q of P) { p.set(q.x, q.y, q.z).applyMatrix4(M4); if (Math.hypot(p.x - x, p.z - z) < r) L.push({ x: p.x, y: p.y, z: p.z, r: q.r * s, yaw: yaw + q.a, top: q.top || 0 }); } } } }
    return L;
  }
  standing(x, z, r) {                                      // every live trunk within r metres: { x, z, r } (r = its radius at chest height)
    const L = []; for (const c of this.chunks.values()) { if (Math.abs((c.cx + 0.5) * CH - x) > CH + r || Math.abs((c.cz + 0.5) * CH - z) > CH + r) continue; for (const p of c.packed || []) { const k = p.k; if (!TRUNKS[k.name] || k.name === 'snag') continue; k.tr ??= trunkR(this.species[k.name].v[k.v]); if (k.tr) for (let i = 0; i < p.n; i++) { const X = p.w[i * WS], Z = p.w[i * WS + 2]; if (Math.hypot(X - x, Z - z) < r) L.push({ x: X, z: Z, r: k.tr * p.w[i * WS + 4] }); } } }
    return L;
  }
  trunkNear(x, z, r, seed = 0) {
    const L = []; for (const c of this.chunks.values()) { if (Math.abs((c.cx + 0.5) * CH - x) > CH + r || Math.abs((c.cz + 0.5) * CH - z) > CH + r) continue; for (const p of c.packed || []) { const w = TRUNKS[p.k.name]; if (!w) continue; for (let i = 0; i < p.n; i++) { const d = Math.hypot(p.w[i * WS] - x, p.w[i * WS + 2] - z); if (d < r && d > 0.8) L.push([d, p, i]); } } }
    if (!L.length) return null; L.sort((a, b) => a[0] - b[0]); const [d, p, i] = L[Math.min(L.length - 1, seed)], k = p.k; k.tr ??= trunkR(this.species[k.name].v[k.v]); return k.tr ? { x: p.w[i * WS], z: p.w[i * WS + 2], y: p.m[i * 16 + 13], r: k.tr * p.w[i * WS + 4], h: k.h * p.w[i * WS + 5], d } : null;
  }

  // what a place is like, by the nearest mile of trail (kept for each 96 m square, so it never changes while you walk)
  place(x, z) {
    if (this.placeId !== D.frame.id) { this.placeId = D.frame.id; this.places = new Map(); } const a = Math.floor(x / 96), b = Math.floor(z / 96), k = a + ',' + b; let v = this.places.get(k); if (v) return v;
    const t = nearest((a + 0.5) * 96, (b + 0.5) * 96, 1300), mid = t ? t.s / D.MI : this.playerMile, rowA = 0.6 + Math.floor(mid / 3) * 0.7; v = { reg: regionOf(mid), isle: sandy(mid), dike: dikeAt(mid, D.surfaceAt(mid)[1]), ca: Math.cos(rowA), sa: Math.sin(rowA), F: {} }; this.places.set(k, v); return v;
  }
  // One possible tree to every 3.4 m square, always the same one whoever asks: the grown woods round you, the ring of pictures beyond and the far tree
  // line. rho (0..1) = its rank: far off (far = metres), high ranks are left out first
  treeAt(i, j, info, taken, far = 0) {
    const rho = hash2(i + 8, j + 1); if (far && far > thinAt(rho)) return null; let x = (i + hash2(i, j)) * WILD, z = (j + hash2(j, i + 7)) * WILD; const c = this.place(x, z); if (c.isle) return null;
    const R = rng((Math.imul(i, 73856093) ^ Math.imul(j, 19349663)) >>> 0); if (R() > this.q.density + 0.12) return null; const hb = habXZ(x, z), F = c.F[hb] ||= flora(hb, c.reg); let t = R(), n = null; for (const [q, w] of F.t) if ((t -= w) <= 0) { n = q; break; } if (!n) return null;
    let h = groundH(x, z, info); const { d, side, k, sd } = info, ps = info.s, dep = info.w - h, dike = c.dike;
    const room = k === 0 || k === 6 ? d > 1.9 : k === 2 ? (side > 0 ? d > 13.64 : d > 5.9) : k === 5 || dike ? d > (dike ? 34 : 13) + 1.9 : k === 1 ? d > 4.14 : d > 4.74;
    if (!room || dep > 1.15 || sd < -3 || (sd < 1 && !/cypress/.test(n)) || (dep > 0.3 && !/cypress|maple|magnolia|oak$/.test(n)) || (d < 3 && this.hidden(ps, d)) || (n === 'liveoak' && d < 4.5) || this.openedByVista(x, z, d) || onPad(x, z, 6)) return null;
    if (F.rows && n === 'slashpine') { const u = x * c.ca + z * c.sa, v = -x * c.sa + z * c.ca, U = Math.round(u / 3.4) * 3.4, W = Math.round(v / 2.2) * 2.2, id = U.toFixed(1) + W.toFixed(1); if (taken.has(id)) return null; taken.add(id); x = U * c.ca - W * c.sa; z = U * c.sa + W * c.ca; const q = {}; h = groundH(x, z, q); if (q.d < 2.6 || onPad(x, z, 4)) return null; }
    const s = (n === 'liveoak' ? 0.66 + R() * 0.5 : 0.74 + R() * 0.5) * (n === 'pondcypress' && hb !== H.cypress ? 0.75 : 1), yaw = R() * 7, rx = (R() - 0.5) * 0.05, rz = d < 5 ? -side * 0.03 : (R() - 0.5) * 0.06, a = R(), b = R(), e = R(), q = SPTINT[n], jj = 0.9 + a * 0.2;
    return { n, x, z, h, d, s, yaw, rx, rz, rho, tint: q ? [q[0] * jj, q[1] * jj, q[2] * jj] : [0.78 + a * 0.4, 0.82 + a * 0.2 + b * 0.16, 0.78 + e * 0.26] };
  }
  // the same patch as buildChunk would make, but only its trees and shrubs, as pictures
  buildOuter(cx, cz) {
    meshing = true; try { const gi = nearest((cx + 0.5) * CH, (cz + 0.5) * CH, 170), c = { cx, cz, items: {} }; this.plant(c, gi ? gi.s / D.MI : this.playerMile, true); this.pack(c); return this.cards(c); } finally { meshing = false; }
  }
  buildChunk(cx, cz) { meshing = true; try { return this.buildChunk0(cx, cz); } finally { meshing = false; } }
  buildChunk0(cx, cz) {
    const VN = this.q.vn || VN0, x0 = cx * CH, z0 = cz * CH, step = CH / (VN - 1);
    const g = gridGeo(VN), P = g.attributes.position.array, col = g.attributes.color.array;
    const trail = new Float32Array(VN * VN), mix = new Float32Array(VN * VN * 3), fx = new Float32Array(VN * VN * 4), road = new Float32Array(VN * VN * 2), opn = new Float32Array(VN * VN), wy = new Float32Array(VN * VN), wat = new Float32Array(VN * VN * 4), info = {};
    const gi = nearest(x0 + CH / 2, z0 + CH / 2, 170), mid = gi ? gi.s / D.MI : this.playerMile, sBase = gi ? Math.floor(gi.s / 36) * 36 : 0, spring = springs(mid), isle = sandy(mid), dike = dikeAt(mid, D.surfaceAt(mid)[1]); let wet = false;
    for (let j = 0; j < VN; j++) for (let i = 0; i < VN; i++) {
      const k = j * VN + i, x = x0 + i * step, z = z0 + j * step, h = groundH(x, z, info), hb = habXZ(x, z), n = noise2(x * 0.05, z * 0.05);
      P[k * 3] = x; P[k * 3 + 1] = h; P[k * 3 + 2] = z;
      trail[k] = info.d > 50 ? 50 : info.d * info.side; road[k * 2] = info.s - sBase; road[k * 2 + 1] = info.d < 20 ? info.k : 0;
      let sand = isle ? 1 : SANDY[hb] || 0; if (hb === H.scrub && !isle) sand = Math.max(0.22 + 0.62 * smooth(0.52, 0.72, noise2(x * 0.09 + 31, z * 0.09)), 0.95 * (1 - smooth(1.6, 4.5, info.d)));      // white sand on the tread and in the openings, needles and oak litter under the scrub
       const near_ = info.sd < 9 && info.sd > -3 && !(info.dv > 0.05);
      if (near_ && !isle) sand = Math.max(sand, (info.pond ? 0.3 : info.riv ? 0.12 : 0.75) * (1 - smooth(3, 9, info.sd))); if (info.pond) sand = Math.max(sand, info.sand);      // white bars and bluffs along the rivers
      const bank = info.k === 5 || (dike && info.k === 3) ? smooth(2, 5, info.d) * (1 - smooth(30, 40, info.d)) : 0;
      mix[k * 3] = Math.max(0, (MOSSY[hb] || 0.05) + (n - 0.5) * 0.3 - sand * 0.5); mix[k * 3 + 1] = 0; mix[k * 3 + 2] = Math.max(isle ? 0 : GREEN[hb] || 0, bank * 0.9, info.k === 2 ? 0.7 * (1 - smooth(9, 18, info.d)) : 0);
      fx[k * 4] = bank ? 0 : sand; fx[k * 4 + 1] = isle ? 0 : Math.min(1, Math.max(info.dv * 2.4, info.w > h - 0.25 && !near_ ? 0.8 : 0)); fx[k * 4 + 2] = isle || bank ? 0 : (STRAW[hb] || 0) * (info.pond ? 1 - info.sand : 1); fx[k * 4 + 3] = mid < 41 ? 0.9 : 0.1;
      wy[k] = info.w; const dep = info.w - h; if (dep > -0.02) wet = true;
      wat[k * 4] = dep; wat[k * 4 + 1] = isle ? 0 : info.sd < -14 ? 0 : (hb === H.swamp || hb === H.cypress ? 0.45 : info.k === 5 || info.sd < 0 ? 0.35 : 0.2) * (1 - spring); wat[k * 4 + 2] = Math.max(spring, info.clr || 0); if (info.pond || info.riv) wat[k * 4 + 1] = 0; wat[k * 4 + 3] = isle ? 1 : smooth(3, 26, -info.sd) * 0.7 + (hb === H.marsh ? 0.2 : 0.05); if (info.pond) wat[k * 4 + 3] = info.pond === 2 ? 0.01 : Math.min(0.25, wat[k * 4 + 3]);
      opn[k] = info.riv ? 0.3 : isle || info.sd < -10 ? 1 : SHADY[hb] ?? 0.9;
      const t = 0.92 + noise2(x * 0.4, z * 0.4) * 0.16, gold = hb === H.pondgrass && !info.sand ? 1 : 0;
      col[k * 3] = t * (1 + gold * 0.5); col[k * 3 + 1] = t * (1 + gold * 0.12); col[k * 3 + 2] = t * (1 - gold * 0.2);
    }
    g.setAttribute('aRoad', new THREE.BufferAttribute(road, 2));
    g.setAttribute('aTrail', new THREE.BufferAttribute(trail, 1));
    g.setAttribute('aMix', new THREE.BufferAttribute(mix, 3));
    g.setAttribute('aFx', new THREE.BufferAttribute(fx, 4));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(VN * VN * 2), 2));
    // smooth normals from the height field, matching neighbours
    const N = g.attributes.normal.array, HT = (i, j) => (i >= 0 && i < VN && j >= 0 && j < VN) ? P[(j * VN + i) * 3 + 1] : groundH(x0 + i * step, z0 + j * step);
    for (let j = 0; j < VN; j++) for (let i = 0; i < VN; i++) {
      const sx = (HT(i + 1, j) - HT(i - 1, j)) / (2 * step), sz = (HT(i, j + 1) - HT(i, j - 1)) / (2 * step), l = Math.hypot(sx, 1, sz), o = (j * VN + i) * 3;
      N[o] = -sx / l; N[o + 1] = 1 / l; N[o + 2] = -sz / l;
    }
    const mesh = new THREE.Mesh(g, this.M.ground);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    g.computeBoundingSphere();
    this.scene.add(fixed(mesh));
    const c = { cx, cz, mesh, items: {} };
    if (wet) {                                         // one level sheet per chunk; the shader leaves out whatever is dry
      const wg = new THREE.BufferGeometry(), wp = new Float32Array(P), idx = []; for (let k = 0; k < VN * VN; k++) wp[k * 3 + 1] = wy[k];
      const dp = (k) => wat[k * 4]; for (let j = 0; j < VN - 1; j++) for (let i = 0; i < VN - 1; i++) { const a = j * VN + i, b = a + 1, e = a + VN, f = e + 1; if (dp(a) > -0.04 || dp(b) > -0.04 || dp(e) > -0.04 || dp(f) > -0.04) idx.push(a, e, b, b, e, f); }
      const nn = new Float32Array(VN * VN * 3), cc = new Float32Array(VN * VN * 3).fill(1); for (let k = 0; k < VN * VN; k++) nn[k * 3 + 1] = 1;
      wg.setAttribute('position', new THREE.BufferAttribute(wp, 3)); wg.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); wg.setAttribute('color', new THREE.BufferAttribute(cc, 3)); wg.setAttribute('aOpn', new THREE.BufferAttribute(opn, 1)); wg.setAttribute('aWat', new THREE.BufferAttribute(wat, 4)); wg.setIndex(idx); wg.computeBoundingSphere();
      c.water = new THREE.Mesh(wg, this.M.water); c.water.receiveShadow = true; c.water.renderOrder = 1; this.scene.add(c.water);
    }
    this.plant(c, mid); this.pack(c);
    return c;
  }

  plant(c, mid, outer = false) {
    const x0 = c.cx * CH, z0 = c.cz * CH, dens = this.q.density, pk = this.q.pack || 1, lush = pk < 1;
    const R = rng((Math.imul(Math.round(D.latOf(z0) * 4000), 73856093) ^ Math.imul(Math.round(D.lonOf(x0) * 4000), 19349663)) >>> 0);
    const info = {}, items = c.items;
    const add = (name, x, y, z, yaw, s, sy = s, rx = 0, rz = 0, tint) => {
      let a = items[name]; if (!a) a = items[name] = { m: [], c: [], v: [] };
      a.v.push(hash2(Math.round(x * 13), Math.round(z * 13)) * this.species[name].v.length | 0);
      M4.compose(P3.set(x, y, z), Q.setFromEuler(E.set(rx, yaw, rz, 'YXZ')), S3.set(s, sy, s));
      for (let i = 0; i < 16; i++) a.m.push(M4.elements[i]);
      if (!tint && SPTINT[name]) { const t = SPTINT[name], j = 0.9 + R() * 0.2; tint = [t[0] * j, t[1] * j, t[2] * j]; }
      if (tint) a.c.push(tint[0], tint[1], tint[2]);
      else { const h = R(); a.c.push(0.78 + h * 0.4, 0.82 + h * 0.2 + R() * 0.16, 0.78 + R() * 0.26); }
      if (clears.length && clears.some((c) => (c.all ? !(Math.hypot(x - c.keep.x, z - c.keep.z) < 0.5) : !TRUNKS[name]) && (x - c.x) ** 2 + (z - c.z) ** 2 < (COVERS.has(name) ? c.r : c.r + 1.5) ** 2)) { a.m.length -= 16; a.c.length -= 3; a.v.pop(); if (!a.v.length) delete items[name]; }          // after the dice are thrown, so nothing else moves
    };
    // anything whose branches would reach into the walking space is stood further back, or left out
    const stand = (name, x, h, z, d, yaw, s, sy, rx, rz, tint) => {
      const sm = this.samples[name];
      if (!sm) return add(name, x, h, z, yaw, s, sy, rx, rz, tint);
      if (d > sm.reach * s + 1.4) return add(name, x, h, z, yaw, s, sy, rx, rz, tint);
      const t = nearest(x, z, sm.reach * s + 3);
      if (!t) return add(name, x, h, z, yaw, s, sy, rx, rz, tint);
      const cx = t.x, cz = t.z, cs = t.s, len = Math.hypot(x - cx, z - cz) || 1, ox = (x - cx) / len, oz = (z - cz) / len;
      const a = D.pathPos(Math.max(0, cs - 2), {}), b = D.pathPos(cs + 2, {}), L = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const fx = (b.x - a.x) / L, fz = (b.z - a.z) / L, grade = (b.y - a.y) / L, y0 = groundH(cx, cz);
      for (const push of [0, 0.9, 1.9, 3.2]) {
        const px = x + ox * push, pz = z + oz * push, py = push ? groundH(px, pz) + (h - groundH(x, z)) : h;
        M4.compose(P3.set(px, py, pz), Q.setFromEuler(E.set(rx, yaw, rz, 'YXZ')), S3.set(s, sy, s));
        let hits = 0;
        for (let i = 0; i < sm.pts.length && hits < 2; i += 3) {
          V3.set(sm.pts[i], sm.pts[i + 1], sm.pts[i + 2]).applyMatrix4(M4);
          const along = (V3.x - cx) * fx + (V3.z - cz) * fz, across = Math.abs((V3.x - cx) * fz - (V3.z - cz) * fx), up = V3.y - y0 - grade * along;
          if (across < CLEAR.half && up > CLEAR.low && up < CLEAR.high && Math.abs(along) < 6) hits++;
        }
        if (hits < 2) return add(name, px, py, pz, yaw, s, sy, rx, rz, tint);
      }
    };
    const pick = (list) => { let t = R(); for (const [n, w] of list) { if ((t -= w) <= 0) return n; } return null; };
    const scatter = (spacing, fn) => {
      const n = Math.max(1, Math.round(CH / spacing));
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const x = x0 + (i + R()) * CH / n, z = z0 + (j + R()) * CH / n;
        const h = groundH(x, z, info);
        fn(x, h, z, info.d, info.side, info.s, info.w - h, info.sd, info.w, info.k);
      }
    };
    const reg = regionOf(mid), cache = {}, at0 = (x, z) => { const h = habXZ(x, z); return [h, cache[h] ||= flora(h, reg)]; }, isle = sandy(mid), taken = new Set(), burnt = noise2(mid * 0.8, 5) > 0.72, dike = dikeAt(mid, D.surfaceAt(mid)[1]);
    // how far a trunk must stand from whatever you walk on: roads, levees and rail trails are kept clear
    const room = (d, side, k, m) => k === 0 || k === 6 ? d > m : k === 2 ? (side > 0 ? d > 12.5 + m * 0.6 : d > 4 + m) : k === 5 || dike ? d > (dike ? 34 : 13) + m : k === 1 ? d > 3 + m * 0.6 : d > 3.6 + m * 0.6;
    for (let j = 0; j < 7; j++) for (let i = 0; i < 7; i++) { const t = this.treeAt(Math.round(x0 / WILD) + i, Math.round(z0 / WILD) + j, info, taken); if (t) stand(t.n, t.x, t.h - 0.05, t.z, t.d, t.yaw, t.s, t.s, t.rx, t.rz, t.tint); }
    scatter(2.3 * pk, (x, h, z, d, side, ps, dep, sd, wy, k) => {
      if (!room(d, side, k, 1.45) || onPad(x, z, 1) || this.openedByVista(x, z, d) || R() > dens || this.hidden(ps, d) || sd < 0.5) return;
      const [hb, F] = at0(x, z), n = pick(F.s); if (!n || n === 'fern') return;
      if (isle && n !== 'scruboak') return; if (dep > 0.12 && !/knee|titi|bay|mangrove|myrtle/.test(n)) return;
      let s = 0.68 + R() * 0.6; if (d < 2.4) s *= 0.72;
      if (n === 'palmetto') { s *= hb === H.dryprairie ? 0.72 : 1.02; if (burnt) s *= 0.7; }
      stand(n, x, h - 0.03, z, d, R() * 7, s, s * (n === 'knee' ? 0.7 + R() * 0.8 : 1), 0, 0);
    });
    // the marked trees stand in the far patches too (as pictures): before this they shrank into the ground past 30 m and grew out of it as you came near (AT-16)
    const markAt = (p, nx) => { const l = Math.hypot(nx.x - p.x, nx.z - p.z) || 1, fx = (nx.x - p.x) / l, fz = (nx.z - p.z) / l, hb = habXZ(p.x, p.z), i2 = {}, sd = hash2(Math.round(p.s / 4), 9) < 0.5 ? -1 : 1, lat = p.k === 2 ? -2.1 : p.k === 5 ? sd * 3 : p.k ? sd * 2.6 : sd * 1.55, x = p.x + fx * 2 - fz * lat, z = p.z + fz * 2 + fx * lat; if (onPad(x, z, 0.2)) return null;
      const h = groundH(x, z, i2), wood = p.k === 0 && !isle && ![H.marsh, H.wetprairie, H.dryprairie, H.dune, H.saltmarsh, H.pasture, H.water, H.urban, H.pondgrass, H.shallows].includes(hb); return { x, h, z, wood, tr: hb === H.cypress || (hb === H.swamp && i2.w > h) ? 'cypresstrunk' : PINY.has(hb) ? 'pinetrunk' : 'trunk' }; };
    if (outer) { for (let q = 0; q < pts.length - 1; q++) { const p = pts[q]; if (p.k || p.b || Math.round(p.s / 4) % 14 || p.x < x0 || p.x >= x0 + CH || p.z < z0 || p.z >= z0 + CH || onRoad(p.x, p.z)) continue; const m = markAt(p, pts[q + 1]); if (m?.wood) add(m.tr, m.x, m.h - 0.05, m.z, 0, 1, 1, 0, 0, markTint(m.x, m.z)); } return; }
    scatter(0.98 * (lush ? 0.88 : 1), (x, h, z, d, side, ps, dep, sd, wy, k) => {
      if (onPad(x, z, 0) || dep > 0.95) return;
      const [hb, F] = at0(x, z), patch = noise2(x * 0.11 + 40, z * 0.11);
      if (dep > 0.16 || sd < 0) {                                              // floating leaves over the deeper, stiller water
        if (d < 1.4 || isle || sd < -9) return; const f = noise2(x * 0.04 + 60, z * 0.04), r = R(), sun = hb === H.marsh || hb === H.wetprairie || sd < 0 || (hb === H.cypress && noise2(x * 0.025, z * 0.025) > 0.68);
        if (info.riv) return;
        if (info.pond) {                                                        // thin rushes standing in the clear shallows, thickest at the edge
          if (info.sand > 0.35 || sd < -9 || dep > 1.0 || noise2(x * 0.22 + 7, z * 0.22) < 0.33 || R() > 0.95 * (1 - dep * 0.8) * (1 - smooth(2, 9, -sd))) return; const q = 0.6 + R() * 0.45; add('meadow', x, h - 0.02, z, R() * 7, q * 0.75, q * (0.9 + dep * 1.9), 0, 0, [0.42 + R() * 0.3, 0.55 + R() * 0.2, 0.36]); return;
        }
        if (sun && dep > 0.24 && f > 0.56 && r < 0.2) { add(f > 0.72 ? 'lettuce' : 'lily', x, wy + 0.01, z, R() * 7, 0.7 + R() * 0.7, 1, 0, 0, [0.95, 0.95 + R() * 0.15, 0.9]); return; }
        if (sd < 0) return;
      }
      if (info.sand > 0.5 && R() > 0.06) return;
      const clear = k === 0 || k === 6 ? 0.72 : k === 2 ? (side > 0 ? 9.9 : 1.6) : k === 5 ? 2.2 : k === 1 ? 2.1 : 2.0; if (d < clear) { if (!(k === 1 || k === 5) || Math.abs(d) > 0.42 || R() > 0.3) return; }
      if (info.riv && (sd < 2.5 || hb === H.water)) return;
      let n; const verge = (k === 2 && d < 16) || (k === 5 && d < (dike ? 30 : 14)) || (k === 3 && d < (dike ? 30 : 5)) || (k === 4 && d < 5);
      if (verge) n = R() < 0.5 ? (R() < 0.75 ? 'grass' : 'meadow') : null; else if (isle && hb !== H.dune) n = info.d > 7 && R() < 0.16 ? 'seaoats' : null; else n = pick(F.c);
      if (!n || R() > dens * (0.5 + patch * 1.0 + (hb === H.pondgrass ? 0.5 : 0)) + (hb === H.marsh ? 0.4 : 0.05)) return;
      if (isle && (sd < 26 || patch < 0.42)) return;
      const tall = n === 'sawgrass' || n === 'cattail'; if (tall && d < 1.3) return;
      const s = (0.62 + R() * 0.6) * (d < 1.4 ? 0.6 : 1) * (tall ? 0.72 + R() * 0.3 : 1) * (verge ? 0.55 : 1), t = 0.85 + R() * 0.3;
      add(n, x, h - 0.03, z, R() * 7, n === 'fern' ? s * 1.35 : n === 'evfern' ? s * 1.5 : s, n === 'fern' ? s * 1.3 : s, 0, 0, n === 'pitcher' || n === 'iris' || n === 'swamplily' ? [1, 1, 1] : n === 'herb' && R() < 0.12 ? [1.7, 1.4, 0.4] : n === 'wiregrass' ? [t * 1.05, t, t * 0.8] : undefined);
      if (n === 'fern' && d > 1.6 && d < 16) for (let i = 0; i < (lush ? 2 : 1); i++) { const fx = x + (R() - 0.5) * 1.1, fz = z + (R() - 0.5) * 1.1, q = s * (0.55 + R() * 0.5); add('fern', fx, groundH(fx, fz) - 0.03, fz, R() * 7, q, q * (0.8 + R() * 0.4), (R() - 0.5) * 0.3, (R() - 0.5) * 0.3, [0.68 + R() * 0.3, 0.8 + R() * 0.2, 0.62]); }
    });
    // fallen trunks, sticks and, on the Suwannee, Econfina and Aucilla, limestone
    const lime = (mid > 615 && mid < 687) || (mid > 737 && mid < 758) || (mid > 912 && mid < 931) || (mid > 655 && mid < 675);
    scatter(4.6, (x, h, z, d, side, ps, dep, sd, wy, k) => {
      if (!room(d, side, k, 1.8) || onPad(x, z, 1) || isle || sd < 0) return; const [hb] = at0(x, z), r = R();
      if (lime && r < 0.05 + 0.2 * (1 - smooth(3, 14, sd))) { const s = 0.3 + R() * R() * 1.4; add('mossrock', x, h + s * 0.08, z, R() * 7, s, s * (0.5 + R() * 0.5), 0, (R() - 0.5) * 0.3, [1.35, 1.3, 1.15]); }
      else if (r < ((hb === H.swamp || hb === H.hammock || hb === H.cypress) ? 0.13 : PINY.has(hb) ? 0.035 : 0) && d > 3) { const st = R() < 0.25, ls = 0.6 + R() * 0.8; add(st ? 'stump' : 'log', x, h + (st ? 0.3 : 0.15) * ls, z, R() * 7, ls, undefined, 0, (R() - 0.5) * 0.12); }
    });
    scatter(2.2, (x, h, z, d, side, ps, dep, sd, wy, k) => { if (d < 0.9 || d > 15 || dep > 0 || isle || (k && k !== 1) || onPad(x, z, 1)) return; const [hb] = at0(x, z); if (GREEN[hb] > 0.5 || R() > 0.24) return; add('stick', x, h + 0.02, z, R() * 7, 0.35 + R() * 0.6, undefined, (R() - 0.5) * 0.2, (R() - 0.5) * 0.3, [1.5, 1.35, 1.15]); });
    // what belongs to the path itself: roots, orange blazes, utility poles along the roadwalks
    for (let q = 0; q < pts.length - 1; q++) {
      const p = pts[q]; if (p.x < x0 || p.x >= x0 + CH || p.z < z0 || p.z >= z0 + CH || onRoad(p.x, p.z)) continue;
      const nx = pts[q + 1], dx = nx.x - p.x, dz = nx.z - p.z, l = Math.hypot(dx, dz) || 1, fx = dx / l, fz = dz / l, rx = -fz, rz = fx, heading = Math.atan2(-fx, -fz), u = Math.round(p.s / 4), hb = habXZ(p.x, p.z), i2 = {}, at = (along, lat) => { const x = p.x + fx * along + rx * lat, z = p.z + fz * along + rz * lat; return [x, groundH(x, z, i2), z]; };
      if (p.k === 0 && (hb === H.hammock || hb === H.swamp || hb === H.cypress) && R() < 0.2) { const [x, h, z] = at(R() * 4, (R() - 0.5) * 0.8); if (i2.w < h) add('root', x, h - 0.015, z, heading + (R() - 0.5) * 1.2, 0.5 + R() * 0.5, 0.5); }
      if (p.k === 2 && u % 14 === 0 && !p.b) { const [x, h, z] = at(0, -3.4 - (hash2(u >> 7, 2) > 0.5 ? 17 : 0)); if (!onPad(x, z, 1)) add('upole', x, h, z, heading, 1, 1); }
      if (p.b) continue;
      if (u % (p.k ? 40 : 14) === 0) {                                         // two by six inches of orange paint: on a tree in the woods, on a post in the open
        const m = markAt(p, nx); if (!m) continue; const { x, h, z, wood, tr } = m;
        add(wood ? tr : 'post', x, h - 0.05, z, 0, 1, 1, 0, 0, wood ? markTint(x, z) : undefined); const rd = wood ? (tr === 'cypresstrunk' ? 0.2 : 0.172) : 0.085; for (const f of [1, -1]) add('blaze', x + Math.sin(heading) * rd * f, h + (tr === 'cypresstrunk' && wood ? 1.75 : 1.45), z + Math.cos(heading) * rd * f, heading + (f < 0 ? Math.PI : 0), 1, 1, 0, 0, [1, 1, 1]);
      }
    }
  }

  // pack one chunk's plants per kind: matrices, tints and the spheres used for culling
  pack(c) {
    c.packed = []; let lo = 1e9, hi = -1e9;
    for (const [name, a] of Object.entries(c.items)) this.kindOf[name].forEach((k, vi) => {
      const ids = []; for (let i = 0; i < a.v.length; i++) if (a.v[i] === vi) ids.push(i);
      if (!ids.length) return;
      const n = ids.length, m = new Float32Array(n * 16), t = new Float32Array(n * 3), w = new Float32Array(n * WS);
      ids.forEach((i, j) => {
        for (let q = 0; q < 16; q++) m[j * 16 + q] = a.m[i * 16 + q]; for (let q = 0; q < 3; q++) t[j * 3 + q] = a.c[i * 3 + q];
        const o = i * 16, s = Math.hypot(a.m[o], a.m[o + 1], a.m[o + 2]), sy = Math.hypot(a.m[o + 4], a.m[o + 5], a.m[o + 6]), h = k.h * sy, x = a.m[o + 12], y = a.m[o + 13], z = a.m[o + 14];
        w[j * WS] = x; w[j * WS + 1] = y + h * 0.5; w[j * WS + 2] = z; w[j * WS + 3] = Math.hypot(h * 0.5, k.reach * s) + 0.2; w[j * WS + 4] = s; w[j * WS + 5] = sy; w[j * WS + 6] = (Math.abs(a.m[o]) * 7.13 + Math.abs(a.m[o + 2]) * 11.71) % 1; lo = Math.min(lo, y); hi = Math.max(hi, y + h);
      });
      c.packed.push({ k, n, m, t, w });
    });
    c.items = null; if (lo > hi) lo = hi = 0; c.cy = (lo + hi) / 2; c.rad = Math.hypot(CH * 0.72, (hi - lo) / 2) + 5;
  }
  // the pictures of one patch's trees and shrubs. Beyond the grown patches there is a wide ring of patches that are only this: the very same plants you
  // will walk up to later, so nothing changes places on the way
  cards(c) {
    let n = 0; for (const g of c.packed) if (g.k.cell >= 0) n += g.n; const A = new Float32Array(n * 4), B = new Float32Array(n * 4), C = new Float32Array(n * 3); let q = 0;
    for (const g of c.packed) if (g.k.cell >= 0) for (let i = 0; i < g.n; i++) this.card(g, i, A, B, C, q++);
    return { cx: c.cx, cz: c.cz, A, B, C, n };
  }
  card(g, i, A, B, C, q) {
    const k = g.k, D2 = this.bake.dims[k.cell], w = g.w, o = i * WS, m = g.m, e = i * 16, a = q * 4;
    A[a] = w[o]; A[a + 1] = m[e + 13]; A[a + 2] = w[o + 2]; A[a + 3] = Math.atan2(-m[e + 2], m[e]); B[a] = D2[0] * w[o + 4]; B[a + 1] = D2[1] * w[o + 5]; B[a + 2] = k.cell; B[a + 3] = k.far[k.lods.length - 1]; C[q * 3] = g.t[i * 3]; C[q * 3 + 1] = g.t[i * 3 + 1]; C[q * 3 + 2] = g.t[i * 3 + 2];
  }
  setOuter() {
    this.outDirty = false; const G = this.impOut.geometry, cap = this.impOut.userData.cap, [a, b, c] = ['iA', 'iB', 'iC'].map((k) => G.attributes[k]); let n = 0;
    for (const o of this.outer.values()) { const k = Math.min(o.n, cap - n); if (k <= 0) continue; a.array.set(k < o.n ? o.A.subarray(0, k * 4) : o.A, n * 4); b.array.set(k < o.n ? o.B.subarray(0, k * 4) : o.B, n * 4); c.array.set(k < o.n ? o.C.subarray(0, k * 3) : o.C, n * 3); n += k; }
    G.instanceCount = n; for (const x of [a, b, c]) { x.clearUpdateRanges(); x.addUpdateRange(0, n * x.itemSize); x.needsUpdate = true; }
  }
  compose() { this.camKey = null; this.shKey = null; }

  // choose what this view needs: drop everything outside the picture, and pick a level of detail for the rest
  cull(cam, force) {
    const K = this.camKey, p = cam.position, q = cam.quaternion, fov = cam.fov;
    if (!force && K && Math.hypot(p.x - K.x, p.y - K.y, p.z - K.z) < 0.6 && Math.abs(q.x * K.qx + q.y * K.qy + q.z * K.qz + q.w * K.qw) > 0.99985 && K.fov === fov && K.a === cam.aspect) return;
    this.camKey = { x: p.x, y: p.y, z: p.z, qx: q.x, qy: q.y, qz: q.z, qw: q.w, fov, a: cam.aspect };
    CC.fov = Math.min(150, fov + 9); CC.aspect = cam.aspect * 1.06; CC.near = 0.1; CC.far = 400; CC.updateProjectionMatrix(); CC.position.copy(p); CC.quaternion.copy(q); CC.updateMatrixWorld(); CC.matrixWorldInverse.copy(CC.matrixWorld).invert();
    FR.setFromProjectionMatrix(M4.multiplyMatrices(CC.projectionMatrix, CC.matrixWorldInverse));
    const pl = FR.planes, LK = this.q.lod, gR = uGndR.value, eR = uEdgeR.value, iA = this.impNear.geometry.attributes.iA.array, iB = this.impNear.geometry.attributes.iB.array, iC = this.impNear.geometry.attributes.iC.array, icap = this.impNear.userData.cap; let ni = 0;
    for (const k of this.kinds) for (const l of k.lods) l.n = 0;
    const list = []; for (const c of this.chunks.values()) { SP.center.set((c.cx + 0.5) * CH, c.cy, (c.cz + 0.5) * CH); SP.radius = c.rad; if (FR.intersectsSphere(SP)) list.push([(SP.center.x - p.x) ** 2 + (SP.center.z - p.z) ** 2, c]); }
    list.sort((a, b) => a[0] - b[0]);                                            // near first: early depth rejection saves the most work
    for (const [d2, c] of list) for (const g of c.packed) {
      const k = g.k, far = k.far, L = k.lods.length, w = g.w, F = far[L - 1] * LK, last = k.cell >= 0 ? 1e9 : Math.min(F, k.cover ? gR : eR), max = last + 1;
      if (d2 > (max + CH) ** 2) continue;
      for (let i = 0, o = 0; i < g.n; i++, o += WS) {
        const x = w[o], y = w[o + 1], z = w[o + 2], r = w[o + 3], d = Math.hypot(x - p.x, z - p.z); if (d > max || (last < 1e9 && d > last * (k.cover ? 0.4 + 0.6 * w[o + 6] : 0.6 + 0.4 * w[o + 6]) + 0.8)) continue;
        let out = false; for (let j = 0; j < 5; j++) { const P = pl[j]; if (P.normal.x * x + P.normal.y * y + P.normal.z * z + P.constant < -r) { out = true; break; } } if (out) continue;
        for (let l = 0; l < L; l++) {                                            // both levels are drawn while one melts into the other
          if (l && d < far[l - 1] * LK - 2.3) break; if (d > far[l] * LK + 2.3) continue;
          put(k.lods[l], g, i);
        }
        if (k.cell >= 0 && d > F * 0.84 - 1.2 && ni < icap) this.card(g, i, iA, iB, iC, ni++);
      }
    }
    for (const k of this.kinds) for (const l of k.lods) flush(l);
    const ig = this.impNear.geometry; ig.instanceCount = ni; for (const n of ['iA', 'iB', 'iC']) { const a = ig.attributes[n]; a.clearUpdateRanges(); a.addUpdateRange(0, ni * a.itemSize); a.needsUpdate = true; }
  }
  // the plants inside the sun's shadow box, whether or not you are looking at them
  cullShadow(x, z) {
    if (this.shKey && Math.hypot(x - this.shKey[0], z - this.shKey[1]) < 3) return; this.shKey = [x, z];
    const R = (this.q.shadowExt || 32) + 5, low = this.q.det === 0, near = low ? 0 : 14 * this.q.lod;
    for (const k of this.kinds) if (k.sh) k.sh.n = 0;
    for (const c of this.chunks.values()) { if (Math.abs((c.cx + 0.5) * CH - x) > R + CH || Math.abs((c.cz + 0.5) * CH - z) > R + CH) continue;
      for (const g of c.packed) { if (!g.k.sh) continue; const lim = g.k.cover ? near : R + 4; if (!lim) continue; for (let i = 0; i < g.n; i++) if (Math.hypot(g.w[i * WS] - x, g.w[i * WS + 2] - z) < lim + (g.k.cover ? 0 : g.w[i * WS + 3] * 0.5)) put(g.k.sh, g, i); } }
    for (const k of this.kinds) if (k.sh) { flush(k.sh); for (const m of k.sh.meshes) { m.userData.n = m.count; if (m.userData.broad && this.leafShade === false) m.visible = false; m.count = 0; } }
  }
  shadowPass(on) { for (const k of this.kinds) if (k.sh) for (const m of k.sh.meshes) m.visible = on && m.userData.n > 0 && !(m.userData.broad && this.leafShade === false); }

  // ---- the wider land is rebuilt a slice at a time in spare arrays and swapped in whole, so walking never stutters ----
  *midJob(px, pz) {
    const cx = Math.round(px / 120) * 120, cz = Math.round(pz / 120) * 120, n = this.nb, info = {}, P = new Float32Array(n * n * 3), C = new Float32Array(n * n * 3), F = new Float32Array(n * n);
    for (let j = 0; j < n; j++) {
      meshing = true;
      for (let i = 0; i < n; i++) {
        const k = j * n + i, x = cx - HALF_B + i * CELL_B, z = cz - HALF_B + j * CELL_B, h = groundH(x, z, info); P[k * 3] = x; P[k * 3 + 1] = h; P[k * 3 + 2] = z;
        const isle = sandy(this.playerMile); let { c, f } = farColor(COL, x, z, isle); if (info.sd < -4 || (f < -1 && info.w > h)) { P[k * 3 + 1] = info.w; f = -2; isle ? c.setRGB(0.012, 0.13, 0.15) : c.setRGB(0.018, 0.036, 0.04); } else if (f < -1) { f = 0; c.setRGB(0.12, 0.14, 0.05); } else if (isle && info.d < 170) { c.setRGB(0.62, 0.6, 0.54); f = 0; } C[k * 3] = c.r; C[k * 3 + 1] = c.g; C[k * 3 + 2] = c.b; F[k] = f < -1 ? f : f * 0.8;
      }
      meshing = false; if (j % 3 === 2) yield;
    }
    const imp = this.impostorList(cx, cz); let r; while (!(r = imp.next()).done) yield;
    const g = this.mid.geometry; g.attributes.position.array.set(P); g.attributes.color.array.set(C); g.attributes.aForest.array.set(F); gridNormals(g, n); for (const a of Object.values(g.attributes)) a.needsUpdate = true;
    this.midC = [cx, cz]; uHoleB.value.set(cx - HALF_B, cz - HALF_B, cx + HALF_B, cz + HALF_B); this.setImpostors(r.value);
  }
  setImpostors({ A, B, C, n }) { const G = this.imp.geometry; for (const [k, v, w] of [['iA', A, 4], ['iB', B, 4], ['iC', C, 3]]) { const a = G.attributes[k]; a.array.set(v.subarray(0, n * w)); a.clearUpdateRanges(); a.addUpdateRange(0, n * w); a.needsUpdate = true; } G.instanceCount = n; }
  // run what is waiting: a few milliseconds a frame, or all of it when there is nothing to show yet
  work(ms) { const t = performance.now(), j = this.job; if (!j) return; do { if (j.next().done) { this.job = null; return; } } while (ms === 0 || performance.now() - t < ms); }
  // the far tree line: the very same trees as the grown ones
  *impostorList(cx, cz) {
    const half = this.q.impR, cap = this.imp.userData.cap, A = new Float32Array(cap * 4), B = new Float32Array(cap * 4), C = new Float32Array(cap * 3), info = {}, taken = new Set(); let n = 0, work = 0; const list = [];
    const i0 = Math.floor((cx - half) / WILD), i1 = Math.floor((cx + half) / WILD), j0 = Math.floor((cz - half) / WILD), j1 = Math.floor((cz + half) / WILD);
    for (let j = j0; j <= j1; j++) { for (let i = i0; i <= i1; i++) { const x = (i + 0.5) * WILD, z = (j + 0.5) * WILD, d2 = (x - cx) ** 2 + (z - cz) ** 2, far = Math.max(1, Math.sqrt(d2) - 175); if (d2 <= half * half && far <= thinAt(hash2(i + 8, j + 1))) list.push([d2, i, j, far]); } if (j % 12 === 0) yield; }
    list.sort((a, b) => a[0] - b[0]);
    for (const [, i, j, far] of list) {
      if (n >= cap - 2500) break; if (++work % 200 === 0) yield; const t = this.treeAt(i, j, info, taken, far); if (!t) continue; const ks = this.kindOf[t.n], v = ks[hash2(Math.round(t.x * 13), Math.round(t.z * 13)) * ks.length | 0], D2 = this.bake.dims[v.cell]; if (v.cell < 0) continue;
      A[n * 4] = t.x; A[n * 4 + 1] = t.h - 0.35; A[n * 4 + 2] = t.z; A[n * 4 + 3] = Math.atan2(Math.sin(t.yaw), Math.cos(t.yaw)); B[n * 4] = D2[0] * t.s; B[n * 4 + 1] = D2[1] * t.s + 0.3; B[n * 4 + 2] = v.cell; B[n * 4 + 3] = -Math.min(8000, thinAt(t.rho)); C[n * 3] = t.tint[0]; C[n * 3 + 1] = t.tint[1]; C[n * 3 + 2] = t.tint[2]; n++;
    }
    // thickets under and between the distant trees
    const sub = this.kindOf.scruboak?.[0]?.cell ?? -1, S2 = 5.2 / Math.sqrt(this.q.imp), R2 = Math.min(half, 340); if (sub >= 0) for (let j = Math.floor((cz - R2) / S2); j <= (cz + R2) / S2 && n < cap; j++) for (let i = Math.floor((cx - R2) / S2); i <= (cx + R2) / S2 && n < cap; i++) {
      const x = (i + hash2(i + 21, j)) * S2, z = (j + hash2(j + 21, i)) * S2, d2 = (x - cx) ** 2 + (z - cz) ** 2; if (d2 > R2 * R2) continue; const hb = habXZ(x, z), p = SHRUBBY[hb]; if (!p || hash2(i + 4, j + 17) > p) continue;
      if (++work % 300 === 0) yield; const h = groundH(x, z, info); if (info.d < 14 || info.sd < 2 || onPad(x, z, 3)) continue; const s = 0.8 + hash2(i + 6, j + 1) * 0.9, t = 0.84 + hash2(i + 8, j + 2) * 0.26;
      A[n * 4] = x; A[n * 4 + 1] = h - 0.4; A[n * 4 + 2] = z; A[n * 4 + 3] = hash2(i, j + 31) * 6.283; B[n * 4] = 3.2 * s; B[n * 4 + 1] = 2.1 * s + 0.4; B[n * 4 + 2] = sub; B[n * 4 + 3] = -8000; C[n * 3] = t * 1.12; C[n * 3 + 1] = t; C[n * 3 + 2] = t * 0.85; n++;
    }
    return { A, B, C, n };
  }

  buildFar(px, pz) {
    const cx = Math.round(px / 700) * 700, cz = Math.round(pz / 700) * 700, n = this.nf, g = this.far.geometry;
    const P = g.attributes.position.array, C = g.attributes.color.array, F = g.attributes.aForest.array;
    const map = (u) => Math.sign(u) * (3200 * Math.abs(u) + 27000 * Math.pow(Math.abs(u), 2.4));
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, ox = map(i / (n - 1) * 2 - 1), oz = map(j / (n - 1) * 2 - 1), x = cx + ox, z = cz + oz;
      const lat = D.latOf(z), lon = D.lonOf(x), d = Math.hypot(ox, oz);
      let h = D.trueY(d < 2000 ? D.demNear(lat, lon) : D.demFar(lat, lon)); if (farBed.fn) h = farBed.fn(x, z, h);
      P[k * 3] = x; P[k * 3 + 1] = D.rY(Math.max(h, 0)) - d * d / 12.8e6 - 2; P[k * 3 + 2] = z;     // earth curvature
      const { c, f } = farColor(COL, x, z, sandy(this.playerMile), d > 1500);
      C[k * 3] = c.r; C[k * 3 + 1] = c.g; C[k * 3 + 2] = c.b; F[k] = f;
    }
    gridNormals(g, n);
    for (const a of Object.values(g.attributes)) a.needsUpdate = true;
    this.farC = [cx, cz];
  }

  // stream around the player; budget = how many chunks to build this frame
  update(px, pz, s, budget = 1) {
    this.playerMile = s / D.MI;
    if (needsPathIndex(s)) { buildPathIndex(s); this.setVistas(s); }
    const R = this.q.r, k = Math.ceil(R / CH), ko = k + OUT, pcx = Math.floor(px / CH), pcz = Math.floor(pz / CH), all = budget >= 25;
    // nothing was missing last time and you are still on the same patch: look again only every 8th frame
    const spot = pcx + ',' + pcz + ',' + D.frame.id + ',' + this.chunks.size + ',' + this.outer.size, idle = !all && this.still === spot && ++this.nap % 8 !== 0;
    const want = [], out = [];
    if (!idle) for (let j = -ko; j <= ko; j++) for (let i = -ko; i <= ko; i++) {
      const cx = pcx + i, cz = pcz + j, id = cx + ',' + cz, r = Math.max(Math.abs(i), Math.abs(j));
      if (r <= k) { if (!this.chunks.has(id)) want.push([i * i + j * j, id, cx, cz]); continue; }
      const o = this.outer.get(id); if (!this.chunks.has(id) && (!o || o.stale)) out.push([i * i + j * j, id, cx, cz]);
    }
    want.sort((a, b) => a[0] - b[0]);
    const calm = !all && want.length && want[0][0] > 4;                    // only the outer edge is missing: one patch every other frame, the pictures of it are there already
    for (const [, id, cx, cz] of want.slice(0, calm ? ((this.beat = !this.beat) ? 1 : 0) : budget)) { this.chunks.set(id, this.buildChunk(cx, cz)); this.dirty = true; if (this.outer.delete(id)) this.outDirty = true; }
    // the wide ring fills in between, one patch every other frame: there is time, it starts long before anyone gets there
    if (out.length && (all || (!want.length && (this.tick = !this.tick)))) { out.sort((a, b) => a[0] - b[0]); for (const [, id, cx, cz] of out.slice(0, all ? 1e9 : 1)) this.outer.set(id, this.buildOuter(cx, cz)); this.outDirty = true; }
    if (!idle) for (const [id, c] of this.chunks) if (Math.abs(c.cx - pcx) > k + 1 || Math.abs(c.cz - pcz) > k + 1) { this.outer.set(id, this.cards(c)); this.outDirty = true; this.drop(c); this.chunks.delete(id); this.dirty = true; }
    if (!idle) for (const [id, c] of this.outer) if (Math.abs(c.cx - pcx) > ko + 1 || Math.abs(c.cz - pcz) > ko + 1) { this.outer.delete(id); this.outDirty = true; }
    if (this.outDirty) this.setOuter();
    // the hole in the mid terrain = the block of detail chunks that is complete
    if (!idle) {
    let r = 0;
    ring: for (; r <= k; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (!this.chunks.has((pcx + i) + ',' + (pcz + j))) { break ring; }
    r--;
    if (r >= 1) uHole.value.set((pcx - r) * CH, (pcz - r) * CH, (pcx + r + 1) * CH, (pcz + r + 1) * CH); else uHole.value.set(0, 0, 0, 0);
    }
    // how far the real plants reach: fixed numbers, so nothing at the edge ever moves in and out while patches are still being made
    uEdgeR.value = k * CH - 3; { let near = ko * CH; if (out.length) for (const [, , cx, cz] of out) near = Math.min(near, Math.max(Math.abs((cx + 0.5) * CH - px), Math.abs((cz + 0.5) * CH - pz)) - CH / 2); near = Math.max(k * CH, near) - 4; uImp.value = all || near < uImp.value - 60 ? near : uImp.value + clampN(near - uImp.value, -1.5, 0.5); }
    let did = want.length > 0;
    if (this.jobId !== D.frame.id) { this.jobId = D.frame.id; this.job = null; } if (!this.midC) { this.job = this.midJob(px, pz); this.work(0); did = true; } else if (!this.job && Math.hypot(px - this.midC[0], pz - this.midC[1]) > 170) this.job = this.midJob(px, pz);
    this.work(want.length ? 2 : 4);
    if (!this.farC || Math.hypot(px - this.farC[0], pz - this.farC[1]) > 800) { this.buildFar(px, pz); did = true; }
    if (!this.farC) this.buildFar(px, pz);
    uGndR.value = this.q.ground;
    uNorth.value = 0.35;
    this.verify(px, pz, want.length > 0);
    if (!idle) { this.nap = 0; this.still = want.length || out.length ? '' : pcx + ',' + pcz + ',' + D.frame.id + ',' + this.chunks.size + ',' + this.outer.size; }
    if (this.dirty) { this.compose(); this.dirty = false; }
    return Math.max(0, want.length - budget) + (did ? 0 : 0);
  }
}
export function onRoad(x, z, m = 0.5) { for (const p of pads) if (p.road && Math.hypot(x - p.x, z - p.z) < p.r + m) return true; return false; }
function onPad(x, z, m) { for (const p of pads) if (p.avoid ? p.avoid(x, z, m) : Math.hypot(x - p.x, z - p.z) < p.r + m) return true; return false; }
