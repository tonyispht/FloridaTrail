// The true shapes of the ponds, lakes and grass prairies of the Ocala National Forest (data/ponds.json, from the National Hydrography Dataset;
// Hidden Pond traced from USGS aerials). The habitat map is made of 33 m squares, far too coarse for a 60 m pond, so here these outlines take over:
// how far a point is from open water and from the grass, how high that water stands, how clear it is and where its sand lies.
import DATA from '../data/ponds.json';
import { smooth, noise2 } from './util.js';

const KX = 97300, KZ = 110900, LA0 = 29.2, LO0 = -81.7, CELL = 4, N = 33, SPAN = CELL * (N - 1), FAR = 90;       // a flat metre grid of its own, so nothing changes when the world's origin moves
const dec = (r) => { const o = []; let x = r[0], z = r[1]; for (let i = 0; i < r.length; i += 2) { if (i) { x += r[i]; z += r[i + 1]; } o.push((x / 1e6 - LO0) * KX, (LA0 - z / 1e6) * KZ); } return o; };
const load = (L) => L.map((q) => { const r = q.r.map(dec), a = r[0]; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < a.length; i += 2) { x0 = Math.min(x0, a[i]); x1 = Math.max(x1, a[i]); z0 = Math.min(z0, a[i + 1]); z1 = Math.max(z1, a[i + 1]); } return { n: q.n, r, x0, x1, z0, z1, wl: null, wood: null, hid: q.n === 'Hidden Pond' }; });
// Big Shoals: the Suwannee's banks beside the rapids, 20 m either side of its middle line (src/shoals.js lays the whitewater on it)
export const SHOALS = { la: 30.337296, lo: -82.684553, half: 20, line: [[131, -372], [128, -330], [124, -287], [114, -206], [82, -131], [39, -69], [-17, -12], [-49, 12], [-92, 42], [-128, 66]] };
const RIVER = (() => { const L = SHOALS.line, a = [], b = []; L.forEach(([x, z], i) => { const p = L[Math.max(0, i - 1)], q = L[Math.min(L.length - 1, i + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]), nx = (q[1] - p[1]) / l * SHOALS.half, nz = -(q[0] - p[0]) / l * SHOALS.half; a.push([x + nx, z + nz]); b.unshift([x - nx, z - nz]); }); const P = [...a, ...b], c = P.map(([x, z]) => [Math.round((SHOALS.lo + x / 96070) * 1e6), Math.round((SHOALS.la - z / 110850) * 1e6)]); return { n: 'Suwannee', r: [c.flatMap((q, i) => i ? [q[0] - c[i - 1][0], q[1] - c[i - 1][1]] : q)] }; })();
const W = load([...DATA.W, RIVER]), G = load(DATA.G), HID = W.find((q) => q.hid);
export const REGION = { la0: 29.098, la1: 29.452, lo0: -81.86, lo1: -81.62 };                 // where the outlines replace the coarse map altogether
// signed distance to a polygon: negative inside
export function sdf(q, x, z) {
  let d = 1e12, inn = false; for (const p of q.r) for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) { const ax = p[j], az = p[j + 1], bx = p[i], bz = p[i + 1], ex = bx - ax, ez = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1))), u = ax + ex * t - x, v = az + ez * t - z; d = Math.min(d, u * u + v * v); if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) inn = !inn; }
  return inn ? -Math.sqrt(d) : Math.sqrt(d);
}
// one tile of distances to a set of outlines: only the edges near the tile are measured, and inside or outside is read off along each row
function fill(D, I, L, all, x0, z0) {
  const xs = []; for (const q of L) {
    const id = all.indexOf(q), E = []; for (const p of q.r) for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) { const ax = p[j], az = p[j + 1], bx = p[i], bz = p[i + 1]; if (Math.min(ax, bx) < x0 + SPAN + FAR && Math.max(ax, bx) > x0 - FAR && Math.min(az, bz) < z0 + SPAN + FAR && Math.max(az, bz) > z0 - FAR) E.push(ax, az, bx - ax, bz - az, 1 / ((bx - ax) ** 2 + (bz - az) ** 2 || 1)); }
    for (let b = 0; b < N; b++) {
      const z = z0 + b * CELL; xs.length = 0; for (const p of q.r) for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) { const az = p[j + 1], bz = p[i + 1]; if ((az > z) !== (bz > z)) xs.push((p[i] - p[j]) * (z - az) / (bz - az) + p[j]); }
      for (let a = 0; a < N; a++) { const x = x0 + a * CELL, k = b * N + a; let d = FAR * FAR, inn = false; for (let e = 0; e < E.length; e += 5) { const px = x - E[e], pz = z - E[e + 1], u = (px * E[e + 2] + pz * E[e + 3]) * E[e + 4], v = u < 0 ? 0 : u > 1 ? 1 : u, dx = px - E[e + 2] * v, dz = pz - E[e + 3] * v, m = dx * dx + dz * dz; if (m < d) d = m; } for (const c of xs) if (c > x) inn = !inn; const s = inn ? -Math.sqrt(d) : Math.sqrt(d); if (s < D[k]) { D[k] = s; I[k] = id; } }
    }
  }
}
const tiles = new Map(), NONE = { none: true };
function tile(i, j) {
  const id = i * 8192 + j; let t = tiles.get(id); if (t) return t; const x0 = i * SPAN, z0 = j * SPAN, hit = (L) => L.filter((q) => q.x0 < x0 + SPAN + FAR && q.x1 > x0 - FAR && q.z0 < z0 + SPAN + FAR && q.z1 > z0 - FAR), w = hit(W), g = hit(G);
  if (!w.length && !g.length) t = NONE; else {
    t = { w: new Float32Array(N * N).fill(FAR), g: new Float32Array(N * N).fill(FAR), wi: new Int16Array(N * N).fill(-1), gi: new Int16Array(N * N).fill(-1) };
fill(t.w, t.wi, w, W, x0, z0); fill(t.g, t.gi, g, G, x0, z0);
  }
  if (tiles.size > 2500) tiles.clear(); tiles.set(id, t); return t;
}
// how the water level and the kind of a hollow are found out the first time somebody comes near: { dem(lat, lon), hab(lat, lon) }
export const ASK = { dem: null, hab: null };
const la = (z) => LA0 - z / KZ, lo = (x) => LO0 + x / KX;
function inside(q, fn) { const s = Math.max(5, Math.max(q.x1 - q.x0, q.z1 - q.z0) / 14); for (let x = q.x0 + s / 2; x < q.x1; x += s) for (let z = q.z0 + s / 2; z < q.z1; z += s) if (sdf(q, x, z) < -1) fn(la(z), lo(x)); }
function level(q) { if (q.wl === null) { const a = []; inside(q, (A, B) => a.push(ASK.dem(A, B))); if (!a.length) a.push(ASK.dem(la((q.z0 + q.z1) / 2), lo((q.x0 + q.x1) / 2))); a.sort((x, y) => x - y); q.wl = a[Math.floor(a.length * 0.3)] + (q.hid ? 0.55 : 0.05); } return q.wl; }
function wooded(q) { if (q.wood === null) { let n = 0, t = 0; inside(q, (A, B) => { t++; const h = ASK.hab(A, B); if (h === 1 || h === 2) n++; }); q.wood = q.n === 'Billies Bay' || (t > 0 && n / t > 0.45); } return q.wood; }
const P = { sd: 99, gd: 99, wl: 0, on: false, hid: false, sand: 0, clear: 0, wood: false };
// null where the outlines have nothing to say
export function pondAt(lat, lon) {
  const river = lat > 30.3368 && lat < 30.3402 && lon > -82.6858 && lon < -82.6818; if (!river && (lat < REGION.la0 || lat > REGION.la1 || lon < REGION.lo0 || lon > REGION.lo1)) return null;
  const x = (lon - LO0) * KX, z = (LA0 - lat) * KZ, i = Math.floor(x / SPAN), j = Math.floor(z / SPAN), t = tile(i, j); P.sd = P.gd = FAR; P.hid = P.wood = false; P.river = river; P.sand = P.clear = 0; P.wl = NaN; if (t.none) return P;
  const u = (x - i * SPAN) / CELL, v = (z - j * SPAN) / CELL, a = Math.min(N - 2, u | 0), b = Math.min(N - 2, v | 0), f = u - a, g = v - b, k = b * N + a, m = (A) => (A[k] * (1 - f) + A[k + 1] * f) * (1 - g) + (A[k + N] * (1 - f) + A[k + N + 1] * f) * g;
  P.sd = m(t.w); P.gd = m(t.g); if (river) { if (P.sd > 70) return null; P.wl = level(W[W.length - 1]); return P; } const wi = t.wi[k], gi = t.gi[k];
  if (wi >= 0) { const q = W[wi]; P.wl = level(q); if (q.hid) { P.hid = true; P.gd = Math.min(P.gd, P.sd - 13 - 5 * noise2(x * 0.06, z * 0.06)); P.clear = 0.16; } else { P.gd = Math.min(P.gd, P.sd - 7); P.clear = 0.1; } }
  if (gi >= 0 && P.gd < 6 && P.sd > 0 && !P.hid) P.wood = wooded(G[gi]);
  if (P.hid) {                                                       // the white sand walk that runs from the trail straight down into the shallows
    const ex = x - HIDE[0], ez = z - HIDE[1], s = ex * HIDE[2] + ez * HIDE[3], c = Math.abs(ex * HIDE[3] - ez * HIDE[2]) + (noise2(x * 0.5, z * 0.5) - 0.5) * 2.2; P.sand = (1 - smooth(1.8, 4.6 - Math.max(0, s) * 0.03, c)) * smooth(-7, -4, s) * (1 - smooth(20, 27, s)); P.clear += 0.72 * (1 - smooth(3 + Math.max(0, s) * 0.12, 8 + Math.max(0, s) * 0.3, c)) * (1 - smooth(16, 40, s)); if (s < 5) P.sand = Math.max(P.sand, 0.95 * smooth(4, 9, P.sd + noise2(x * 0.2, z * 0.2) * 5));
  } else P.sand = 0.9 * smooth(-7, -3, P.gd) * (1 - smooth(1, 6, P.gd)) * smooth(0.42, 0.6, noise2(x * 0.03 + 11, z * 0.03));
  return P;
}
// where the sand walk starts and which way it runs (from the aerial): the shore below the trail, heading into the pond
const HP = (px, py) => [(-81.6938 + (px - 450) * 320 / 900 / KX - LO0) * KX, (LA0 - (29.2217 - (py - 450) * 320 / 900 / KZ)) * KZ], HIDE = (() => { const a = HP(492, 338), b = HP(510, 400), l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [a[0], a[1], (b[0] - a[0]) / l, (b[1] - a[1]) / l]; })();
export const HIDDEN = HID ? { lat: la((HID.z0 + HID.z1) / 2), lon: lo((HID.x0 + HID.x1) / 2) } : null;
