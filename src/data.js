// Real trail data: the Florida Trail Association's official route, camps, public elevation tiles and Florida's land cover map.
import META from '../data/trail.json';
import { pondAt, ASK } from './ponds.js';
import { file } from './util.js';
export { META };
export const MI = 1609.344;
export const TOTAL_M = META.total * MI;

async function gunzip(b64) {
  const bin = atob(b64), u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  const s = new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

let LAT, LON, ELE, NEAR, FAR;

class Dem {
  constructor(cfg, head, raw) {
    Object.assign(this, cfg);
    const h = new Int32Array(head.buffer, 0, head.length >> 2), n = h[0], T = cfg.T, total = n * T * T;
    const data = new Int16Array(total);
    for (let i = 0; i < total; i++) { const z = raw[i] | (raw[total + i] << 8); data[i] = (z >>> 1) ^ -(z & 1); }
    this.map = new Map();
    for (let k = 0; k < n; k++) {
      const a = data.subarray(k * T * T, (k + 1) * T * T);
      for (let x = 1; x < T; x++) a[x] += a[x - 1];
      for (let y = 1; y < T; y++) {
        a[y * T] += a[(y - 1) * T];
        for (let x = 1; x < T; x++) a[y * T + x] += a[y * T + x - 1] + a[(y - 1) * T + x] - a[(y - 1) * T + x - 1];
      }
      this.map.set(h[1 + k * 2] * 100000 + h[2 + k * 2], a);
    }
  }
  cell(ix, iy) {
    const T = this.T, tx = Math.floor(ix / T), ty = Math.floor(iy / T);
    const a = this.map.get(tx * 100000 + ty);
    return a === undefined ? NaN : a[(iy - ty * T) * T + ix - tx * T] * this.q;
  }
  at(lat, lon) {
    const gx = lon / this.dlon, gy = lat / this.dlat, x = Math.floor(gx), y = Math.floor(gy), fx = gx - x, fy = gy - y;
    const a = this.cell(x, y), b = this.cell(x + 1, y), c = this.cell(x, y + 1), d = this.cell(x + 1, y + 1);
    return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
  }
}

export async function loadData(B) {
  const [path, nh, nd, fh, fd] = await Promise.all([B.path, B.nearHead, B.near, B.farHead, B.far].map(gunzip));
  const n = META.n, d = new Int16Array(path.buffer);
  LAT = new Float64Array(n); LON = new Float64Array(n); ELE = new Float32Array(n);
  let [a, o, e] = META.base;
  for (let i = 0; i < n; i++) {
    a += d[i]; o += d[n + i]; e += d[2 * n + i];
    LAT[i] = a / 1e6; LON[i] = o / 1e6; ELE[i] = e / 100;
  }
  NEAR = new Dem(META.near, nh, nd);
  FAR = new Dem(META.far, fh, fd);
  const [hh, fb] = await Promise.all([gunzip(B.habHead), gunzip(B.farHab)]), res = await fetch(file('data/hab.dat')); if (!res.ok) throw new Error('Could not load the habitat map');
  const hb = new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  HAB = new Habitat(META.hab, hh, hb); FARHAB = new Habitat(META.far, fh, fb, true);
}
// what grows where (Florida land cover map, 33 m cells), how far it is to open water, and how high that water stands
export const H = { none: 0, cypress: 1, swamp: 2, marsh: 3, wetprairie: 4, wetflat: 5, flatwoods: 6, dryprairie: 7, sandhill: 8, scrub: 9, hammock: 10, dune: 11, saltmarsh: 12, water: 13, pasture: 14, urban: 15, plantation: 16, shrubwet: 17, mangrove: 18, pondgrass: 19, shallows: 20 };
export const HNAME = Object.keys(H);
let HAB, FARHAB;
class Habitat {
  constructor(cfg, head, raw, only) {
    Object.assign(this, cfg); const h = new Int32Array(head.buffer, head.byteOffset, head.length >> 2), n = h[0], T2 = cfg.T * cfg.T, N = n * T2; this.c = raw.subarray(0, N); this.map = new Map(); this.only = only;
    for (let k = 0; k < n; k++) this.map.set(h[1 + k * 2] * 100000 + h[2 + k * 2], k * T2);
    if (only) return; this.sd = new Int8Array(raw.buffer, raw.byteOffset + N, N); this.wl = raw.subarray(2 * N, 3 * N);
    for (const A of [this.sd, this.wl]) for (let o = 0; o < N; o += cfg.T) for (let x = 1; x < cfg.T; x++) A[o + x] += A[o + x - 1];
  }
  i(x, y) { const T = this.T, tx = Math.floor(x / T), ty = Math.floor(y / T), o = this.map.get(tx * 100000 + ty); return o === undefined ? -1 : o + (y - ty * T) * T + x - tx * T; }
}
export function habAt(lat, lon) {      // what the map says, corrected near the true pond and prairie outlines (ponds.js); told in the names the rest of the game knows
  const h = habFine(lat, lon); return h === 19 ? 7 : h === 20 ? 13 : h;
}
export function habFine(lat, lon) {
  const p = pondAt(lat, lon); if (!p) return habRaw(lat, lon); if (p.river) return p.sd < 0 ? 13 : 10; if (p.sd < 0) return p.sd > (p.hid ? -9 : -7) ? 20 : 13; if (p.gd < 0 && !p.wood) return 19;
  const h = habRaw(lat, lon); return !p.wood && (h === 3 || h === 4 || (h === 13 && p.sd < 60)) ? 9 : h;
}
export function habRaw(lat, lon) {
  let i = HAB.i(Math.floor(lon / HAB.dlon), Math.floor(lat / HAB.dlat)); if (i >= 0) return HAB.c[i];
  i = FARHAB.i(Math.floor(lon / FARHAB.dlon), Math.floor(lat / FARHAB.dlat)); return i >= 0 ? FARHAB.c[i] : 13;
}
// metres to the nearest open water (negative on the water) and its level; and a blend of any per-habitat table, smooth between cells
const LK = { sd: 999, wl: 0, v: 0 };
export function shoreAt(lat, lon, table) {
  const gx = lon / HAB.dlon - 0.5, gy = lat / HAB.dlat - 0.5, x = Math.floor(gx), y = Math.floor(gy), fx = gx - x, fy = gy - y; let sd = 0, w = 0, wl = 0, ww = 0, v = 0;
  for (let k = 0; k < 4; k++) {
    const i = HAB.i(x + (k & 1), y + (k >> 1)), f = (k & 1 ? fx : 1 - fx) * (k >> 1 ? fy : 1 - fy);
    if (i < 0) { sd += 250 * f; w += f; continue; }
    sd += HAB.sd[i] * 2 * f; w += f; v += table[HAB.c[i]] * f; const l = HAB.wl[i]; if (l < 255) { wl += l * 0.3 * (f + 0.001); ww += f + 0.001; }
  }
  LK.sd = sd / w; LK.wl = ww ? wl / ww : NaN; LK.v = v; return LK;
}
// what is underfoot: 0 footpath 1 dirt road 2 road 3 paved path 4 rail trail 5 levee 6 beach; and the land it runs through
export function surfaceAt(mi) { const S = META.surface; let a = 0, b = S.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (S[m][0] <= mi) a = m; else b = m - 1; } return bridgeAt(mi)?.[2] === 'board' ? [mi, 0, S[a][2]] : S[a]; }
export function bridgeAt(mi) { const S = META.bridges; let a = 0, b = S.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (S[m][0] <= mi) a = m; else b = m - 1; } return S[a][0] <= mi && mi <= S[a][1] ? S[a] : null; }

const idx = (s) => Math.max(0, Math.min(META.n - 1.001, s / META.step));
function cr(A, s) { // Catmull-Rom
  const x = idx(s), i = Math.floor(x), t = x - i, n = META.n - 1;
  const p0 = A[Math.max(0, i - 1)], p1 = A[i], p2 = A[Math.min(n, i + 1)], p3 = A[Math.min(n, i + 2)];
  return p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
}
export const latAt = (s) => cr(LAT, s);
export const lonAt = (s) => cr(LON, s);
export const eleAt = (s) => cr(ELE, s);
// metres of real ground per metre of `s`, over s-r .. s+r. The line was smoothed after its points were laid, so they are not evenly spaced: in bends 10-60% too
// close, and at Springer 2.5 times too far apart. Anything that moves a body along the trail must divide by this, or it speeds up and slows down by itself.
export function stretchAt(s, r = 6) {
  const a = Math.max(0, s - r), b = Math.min((META.n - 1.001) * META.step, s + r), n = Math.max(2, Math.ceil((b - a) / 3)), ky = 110950, kx = 111320 * Math.cos(latAt(s) * Math.PI / 180);
  let L = 0, y = latAt(a), x = lonAt(a); for (let i = 1; i <= n; i++) { const q = a + (b - a) * i / n, y1 = latAt(q), x1 = lonAt(q); L += Math.hypot((y1 - y) * ky, (x1 - x) * kx); y = y1; x = x1; }
  return b - a < 1 ? 1 : Math.max(0.12, Math.min(3, L / (b - a)));
}
export const gradeAt = (s) => { const a = Math.max(0, s - 15), b = Math.min((META.n - 1.001) * META.step, s + 15); return (eleAt(b) - eleAt(a)) / Math.max(10, (b - a) * stretchAt((a + b) / 2, (b - a) / 2)); };

// Florida is drawn at its true height: scene height = metres above the sea.
export const VEX = 1;
let datum = 0;
export const rY = (e) => datum + (e - datum) * VEX;        // true elevation -> scene height
export const trueY = (y) => datum + (y - datum) / VEX;     // scene height -> true elevation
const farRaw = (lat, lon) => { const h = FAR.at(lat, lon); return Number.isNaN(h) ? 0 : h; };
export function demNear(lat, lon) {
  const h = NEAR.at(lat, lon);
  return rY(Number.isNaN(h) ? farRaw(lat, lon) : h);
}
export const known = (lat, lon) => { const h = FAR.at(lat, lon); return h === h; };        // is this inside the map at all? (for a bird)
export function demFar(lat, lon) { return rY(farRaw(lat, lon)); }

// Local flat frame in metres: x east, z south, y elevation
export const frame = { lat0: 25.86, lon0: -81.03, kx: 100000, kz: 110950, id: 0 };
export function setFrame(s) {
  frame.lat0 = latAt(s); frame.lon0 = lonAt(s);
  frame.kx = 111320 * Math.cos(frame.lat0 * Math.PI / 180);
  datum = eleAt(s);
  frame.id++;
}
// a frame round a spot away from the trail (a bird that has flown off)
export function setFrameAt(s, lat, lon) { setFrame(s); frame.lat0 = lat; frame.lon0 = lon; frame.kx = 111320 * Math.cos(lat * Math.PI / 180); }
// the nearest point of the whole trail to any place on the map: [metres along it, metres away]
export function nearestS(lat, lon) {
  const kx = 111320 * Math.cos(lat * Math.PI / 180), kz = 110950, d2 = (i) => ((LON[i] - lon) * kx) ** 2 + ((LAT[i] - lat) * kz) ** 2; let b = 0, bd = 1e18; for (let i = 0; i < META.n; i += 40) { const d = d2(i); if (d < bd) { bd = d; b = i; } }
  for (let i = Math.max(0, b - 40), e = Math.min(META.n - 1, b + 40); i <= e; i++) { const d = d2(i); if (d < bd) { bd = d; b = i; } } return [b * META.step, Math.sqrt(bd)];
}
export const latOf = (z) => frame.lat0 - z / frame.kz;
export const lonOf = (x) => frame.lon0 + x / frame.kx;
// where the way is only as wide as its boards (a boardwalk, a footbridge): [from, to, half the width], metres along the trail, filled by bridges.js.
// lane(s, off): how far to the side of the path somebody may really walk there. Everybody but you used to walk beside the boards, in the bog (AT-51)
export const narrow = [];
export function addNarrow(list) { narrow.length = 0; narrow.push(...list.filter((q) => q[2] < 1.3).sort((a, b) => a[0] - b[0])); }
export function lane(s, off) {
  let a = 0, b = narrow.length; while (a < b) { const c = (a + b) >> 1; if (narrow[c][0] < s + 4) a = c + 1; else b = c; }
  let room = Math.abs(off); for (let i = a - 1; i >= 0 && i > a - 5; i--) { const [s0, s1, half] = narrow[i]; room = Math.min(room, Math.max(0, half - 0.16) + Math.max(0, s0 - s - 1, s - s1 - 1) * 0.35); }
  return Math.sign(off) * room;
}
export function pathPos(s, out) {
  out.x = (lonAt(s) - frame.lon0) * frame.kx;
  out.z = -(latAt(s) - frame.lat0) * frame.kz;
  out.y = rY(eleAt(s));
  return out;
}

export function stateAt(mi) {
  let s = META.states[0][1];
  for (const [m, st] of META.states) if (mi >= m) s = st; else break;
  return s;
}

ASK.hab = habRaw; ASK.dem = (lat, lon) => demNear(lat, lon);
