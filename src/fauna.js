// Florida's reptiles and birds, modelled ring by ring: alligators, snakes, tortoises and turtles, armadillos, wading birds, vultures, pelicans, manatees.
// makeFauna() keeps the country round the hiker alive: each animal is chosen by the habitat map, so it turns up where it would live.
import * as THREE from 'three';
import { atmo } from './sky.js';
import * as D from './data.js';
import { SURF } from './surf.js';
import { habXZ, waterAt, nearest } from './world.js';
import { deer, turkey, hog, cow, panther } from './beast.js';
import { clamp, lerp, smooth, noise2 } from './util.js';

const H = D.H, C = (h) => new THREE.Color(h), T = new THREE.Color(), mix = (a, b, t) => T.copy(a).lerp(b, clamp(t, 0, 1)), sm = smooth, n3 = (x, y, z) => noise2(x * 7 + z * 3.1 + 50, y * 7 + z * 9 + 50);
// a creature's skin: vertex colours, and an optional travelling wave for slithering and swimming
function skin(rough = 0.55) {
  const u = { uAmp: { value: 0 }, uK: { value: 3 }, uPhs: { value: 0 }, uFrom: { value: 0 }, uTo: { value: -1 } };
  const m = atmo(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, side: THREE.DoubleSide }), 'fauna' , (sh) => {
    Object.assign(sh.uniforms, u); sh.vertexShader = 'uniform float uAmp, uK, uPhs, uFrom, uTo;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n { float bw = clamp((position.z - uFrom)/(uTo - uFrom), 0.0, 1.0); transformed.x += uAmp*bw*sin(uK*position.z + uPhs); }');
  }); m.userData.u = u; return m;
}
const PLAIN = {}; const plain = (r = 0.6) => (PLAIN[r] ||= skin(r));
// rings: [z, y centre, half width, height above, height below]; col(t, a, x, y, z) gives a THREE.Color, bump(t, a) a radial factor
function loft(rings, n, col, bump, seg = 1) {
  const P = [], K = [], I = [], R = []; for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < seg; k++) { const f = k / seg, s = f * f * (3 - 2 * f); R.push(rings[i].map((v, j) => (j ? lerp(v, rings[i + 1][j], s) : lerp(v, rings[i + 1][0], f)))); } R.push(rings[rings.length - 1]);
  R.forEach(([z, y, w, h, b], i) => { const t = i / (R.length - 1); for (let j = 0; j <= n; j++) { const a = j / n * 6.28319, s = Math.sin(a), c = Math.cos(a), q = bump ? bump(t, a, z) : 1, x = w * Math.sign(c) * Math.pow(Math.abs(c), 0.85) * q, yy = y + (s > 0 ? h : b) * s * q; P.push(x, yy, z); const o = col(t, a, x, yy, z); K.push(o.r, o.g, o.b); } });
  for (let i = 0; i < R.length - 1; i++) for (let j = 0; j < n; j++) { const a = i * (n + 1) + j; I.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}
const paint = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3), q = C(c); for (let i = 0; i < n; i++) { a[i * 3] = q.r; a[i * 3 + 1] = q.g; a[i * 3 + 2] = q.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const SPH = new THREE.SphereGeometry(1, 12, 9);
function put(G, geo, c, m, x, y, z, s = [1, 1, 1], r = [0, 0, 0]) { const q = new THREE.Mesh(c === null ? geo : paint(geo.clone(), c), m); q.position.set(x, y, z); q.scale.set(...s); q.rotation.set(...r); q.castShadow = q.receiveShadow = true; G.add(q); return q; }
const rod = (G, c, m, pts, r0, r1, n = 7) => { const cv = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), g = new THREE.TubeGeometry(cv, Math.max(4, pts.length * 4), 1, n), A = g.attributes.position, q = new THREE.Vector3(), v = new THREE.Vector3(), S = Math.max(4, pts.length * 4); for (let i = 0; i <= S; i++) { cv.getPointAt(i / S, q); const r = lerp(r0, r1, i / S); for (let j = 0; j <= n; j++) { v.fromBufferAttribute(A, i * (n + 1) + j).sub(q).multiplyScalar(r).add(q); A.setXYZ(i * (n + 1) + j, v.x, v.y, v.z); } } g.computeVertexNormals(); return put(G, g, c, m, 0, 0, 0); };
const GEO = {}, once = (k, f) => (GEO[k] ||= f());

// an alligator's legs: diagonal pairs stride and lift on land (v metres a second), and fold back along the body when it swims
export function gatorLegs(g, v, dt, swim = false) {
  const q = g.userData.gator, on = Math.min(1, v * 3); q.ph += dt * v * 7.5 / Math.max(0.35, q.k || 1); q.sw += ((swim ? 1 : 0) - q.sw) * Math.min(1, dt * 3); const a = q.sw;
  for (const [L, s, o, f] of q.legs) { const p = q.ph + o; L.rotation.y = s * lerp(-Math.sin(p) * 0.62 * on, 1.15 + 0.12 * Math.sin(q.ph * 0.4 + o), a); L.rotation.z = s * lerp(Math.max(0, Math.cos(p)) * 0.42 * on, 0.12, a); }
}
/* ---------- alligator: unit size is a 3 metre animal, facing +z ---------- */
export function gator(len = 2.6, gape = false) {
  const g = new THREE.Group(), body = new THREE.Group(), m = skin(0.38), dark = C(0x20231c), olive = C(0x3d4030), pale = C(0xb7ab85), band = C(0x6a6138), k = len / 3; g.add(body);
  const col = (t, a, x, y, z) => { const up = Math.sin(a); let c = mix(dark, olive, 0.25 + 0.6 * n3(x * 2, y, z * 2)).clone(); c = mix(c, band, (Math.sin(z * 15) > 0.72 && Math.abs(up) < 0.65 && len < 2 ? 0.75 : 0.08) * (z < 0.75 ? 1 : 0)).clone(); return mix(c, pale, sm(-0.25, -0.75, up) * (z > 1.34 ? 0.2 : 1)).clone(); };
  const scute = (t, a, z) => { const up = Math.sin(a); if (up < 0.18) return 1 + 0.02 * Math.sin(z * 55) * Math.sin(a * 11); const rows = Math.max(0, Math.cos(a * 11)), al = Math.max(0, Math.sin(z * 34)); return 1 + (z < 0.78 ? 0.16 : 0.02) * rows * al * sm(0.18, 0.5, up); };
  body.add(new THREE.Mesh(once('gator' + (len < 2 ? 'y' : 'o') + (gape ? 'g' : ''), () => loft([[-1.62, 0.1, 0.006, 0.02, 0.01], [-1.3, 0.1, 0.03, 0.055, 0.035], [-0.9, 0.12, 0.062, 0.085, 0.06], [-0.5, 0.14, 0.105, 0.1, 0.085], [-0.15, 0.16, 0.185, 0.115, 0.115], [0.2, 0.17, 0.235, 0.12, 0.13], [0.5, 0.17, 0.2, 0.115, 0.115], [0.74, 0.17, 0.135, 0.095, 0.085], [0.86, 0.175, 0.145, 0.085, gape ? 0.03 : 0.07], [0.97, 0.18, 0.14, 0.085, gape ? 0.02 : 0.06], [1.05, 0.175, 0.108, 0.052, gape ? 0.018 : 0.05], [1.2, 0.17, 0.092, 0.038, gape ? 0.016 : 0.045], [1.33, 0.17, 0.088, 0.042, gape ? 0.015 : 0.04], [1.375, 0.168, 0.05, 0.03, 0.025]], 26, col, scute, 5)), m));
  if (gape) { const jaw = put(body, once('gjaw', () => loft([[0, 0, 0.12, 0.012, 0.05], [0.25, 0, 0.09, 0.012, 0.035], [0.46, 0, 0.075, 0.012, 0.025], [0.5, 0, 0.03, 0.01, 0.01]], 14, (t, a) => (Math.sin(a) > 0 ? C(0xc99a86) : pale.clone()), null, 3)), null, plain(0.4), 0, 0.13, 0.87); jaw.rotation.x = 0.5; const roof = put(body, new THREE.PlaneGeometry(0.17, 0.46), 0xc08a78, plain(0.4), 0, 0.148, 1.12, [1, 1, 1], [Math.PI / 2, 0, 0]); roof.castShadow = false; }
  const legs = []; for (const s of [-1, 1]) {
    put(body, SPH, 0x2a2b20, plain(0.5), s * 0.075, 0.262, 0.985, [0.036, 0.032, 0.045]); put(body, SPH, 0xb09a3a, plain(0.15), s * 0.092, 0.268, 1.0, [0.02, 0.02, 0.022]); put(body, SPH, 0x080806, plain(0.15), s * 0.106, 0.269, 1.002, [0.008, 0.016, 0.009]); put(body, SPH, 0x22231b, plain(0.5), s * 0.028, 0.208, 1.33, [0.02, 0.014, 0.022]);
    for (let i = 0; i < 9; i++) put(body, once('tooth', () => new THREE.ConeGeometry(1, 1, 5)), 0xe8e0c8, plain(0.4), s * (0.098 - 0.0012 * i), gape ? 0.158 : 0.142, 0.98 + i * 0.043, [0.006, i % 3 === 1 ? 0.03 : 0.018, 0.006], [Math.PI, 0, 0]);
    for (const [z, f] of [[0.55, 1], [-0.12, 0]]) {                                // each leg hangs from its own shoulder or hip, so it can stride
      const w = 0.17, L = new THREE.Group(); L.position.set(s * w, 0.16, z); body.add(L); rod(L, 0x33362a, plain(0.5), [[-s * 0.03, 0, 0], [s * 0.12, -0.02, f ? -0.06 : 0.1], [s * 0.17, -0.13, f ? 0.05 : 0]], f ? 0.05 : 0.065, 0.028); for (const q of [-0.5, 0, 0.5]) put(L, SPH, 0x2b2d22, plain(0.5), s * (0.19 + 0.02 * Math.cos(q)), -0.146, (f ? 0.09 : 0.04) + q * 0.05, [0.016, 0.012, 0.05], [0, s * q * 0.8, 0]); legs.push([L, s, (s > 0) === !!f ? 0 : Math.PI, f]);
    }
  }
  // the double crest down the tail that joins into one
  const crest = once('crest', () => { const P = [], I = [], K = []; for (let i = 0; i < 34; i++) { const z = 0.05 - i * 0.049, two = z > -0.75, top = 0.26 - Math.max(0, -z) * 0.082, h = 0.035 + 0.025 * Math.sin(Math.min(1, i / 20) * 3.1); for (const s of two ? [-1, 1] : [0]) { const x = s * 0.055 * (1 + Math.max(-0.7, z * 0.75)), b = P.length / 3; P.push(x, top - 0.02, z + 0.024, x, top - 0.02, z - 0.03, x * 1.08, top + h, z - 0.026); I.push(b, b + 1, b + 2); for (let q = 0; q < 3; q++) K.push(0.02, 0.022, 0.016); } } const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); q.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); q.setIndex(I); q.computeVertexNormals(); return q; }); body.add(new THREE.Mesh(crest, m));
  body.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); body.scale.setScalar(k); const u = m.userData.u; u.uFrom.value = 0.1; u.uTo.value = -1.5; u.uK.value = 3.2;
  g.userData.gator = { legs, ph: 0, sw: 0, u, k, float: 0.17 * k + 0.035 }; return g;
}

/* ---------- snakes ---------- */
const SNAKES = {
  cottonmouth: { len: 1.0, r: 0.034, a: 0x2a231b, b: 0x15110d, pat: (s, a) => (Math.sin(s * 38) > 0.1 ? 1 : 0) * 0.8, belly: 0x6f6350 },
  diamondback: { len: 1.5, r: 0.045, a: 0x9c8a62, b: 0x2b2318, belly: 0xd8c9a2, rattle: true, pat: (s, a) => { const u = Math.abs(((s * 17) % 1) - 0.5) * 2, v = Math.abs(a - Math.PI / 2) / 1.25, d = u + v; return d < 0.62 ? 0.72 : d < 0.86 ? 1 : d < 0.98 ? -0.8 : 0; } },
  pygmy: { len: 0.45, r: 0.017, a: 0x8c8a84, b: 0x24211e, belly: 0xb8b4aa, rattle: true, pat: (s, a) => (Math.sin(s * 90) > 0.35 && Math.abs(a - 1.57) < 0.9 ? 1 : Math.abs(a - 1.57) < 0.14 ? -0.6 : 0) },
  coral: { len: 0.65, r: 0.014, a: 0xb3231a, b: 0x0c0b0a, belly: 0xb3231a, ring: true, small: true },
  racer: { len: 1.3, r: 0.02, a: 0x17181b, b: 0x0e0f11, belly: 0x55585e, pat: () => 0, small: true },
  water: { len: 0.95, r: 0.03, a: 0x6a4630, b: 0x2c1c14, belly: 0xc49a72, pat: (s) => (Math.sin(s * 60) > -0.1 ? 0.9 : 0), small: true },
  python: { len: 3.6, r: 0.075, a: 0xb39662, b: 0x3e2a18, belly: 0xe0d2b0, pat: (s, a) => (noise2(s * 34, Math.abs(a - 1.57) * 1.7) > 0.42 && a > 0 && a < 3.2 ? 0.95 : 0) }
};
function snakeColor(q, s, a) {
  const A = C(q.a), B = C(q.b); if (q.ring) { const u = (s * 15) % 1; return u < 0.4 ? A : u < 0.5 ? C(0xe3c22e) : u < 0.86 ? B : C(0xe3c22e); }
  if (Math.sin(a) < -0.45) return mix(A, C(q.belly), 0.75).clone(); const p = q.pat(s, a); return p >= 0 ? mix(A, B, p).clone() : mix(A, C(0xe0d6b4), -p).clone();
}
function snakeHead(G, q, x, y, z, yaw = 0, open = false, pitch = 0) {
  const h = new THREE.Group(), w = q.r * (q.small ? 1.0 : 1.55), m = plain(0.45); h.position.set(x, y, z); h.rotation.set(pitch, yaw, 0, 'YXZ'); const hc = q.ring ? 0x0c0b0a : new THREE.Color(q.a).multiplyScalar(0.8).getHex();
  const top = new THREE.Group(); h.add(top); put(top, SPH, hc, m, 0, 0.006, w * 1.3, [w, w * 0.5, w * 1.9]); for (const s of [-1, 1]) { put(top, SPH, 0xc9a83a, plain(0.15), s * w * 0.62, w * 0.28, w * 1.95, [w * 0.18, w * 0.18, w * 0.2]); put(top, SPH, 0x050505, plain(0.15), s * w * 0.72, w * 0.29, w * 1.98, [w * 0.07, w * 0.15, w * 0.1]); }
  if (open) { top.rotation.x = -0.62; put(top, SPH, 0xf2ecec, m, 0, -w * 0.12, w * 1.35, [w * 0.85, w * 0.28, w * 1.6]); put(h, SPH, 0xf4eeee, m, 0, -w * 0.18, w * 1.15, [w * 0.85, w * 0.22, w * 1.5]); put(h, SPH, hc, m, 0, -w * 0.36, w * 1.1, [w * 0.9, w * 0.2, w * 1.5]); for (const s of [-1, 1]) put(top, once('fang', () => new THREE.ConeGeometry(1, 1, 5)), 0xffffff, m, s * w * 0.4, -w * 0.55, w * 2.4, [w * 0.05, w * 0.7, w * 0.05], [Math.PI, 0, 0]); }
  const tg = put(h, new THREE.BoxGeometry(w * 0.1, w * 0.04, w * 1.5), 0x1a0a0c, m, 0, 0, w * 3.6); tg.castShadow = false; G.add(h); G.userData.head = h; G.userData.tongue = tg; return h;
}
// a snake stretched out and sliding along (its wave runs in the shader)
export function slither(kind) {
  const q = SNAKES[kind], g = new THREE.Group(), L = q.len, R = [], m = skin(0.4); for (let i = 0; i <= 46; i++) { const t = i / 46, r = q.r * Math.min(1, t * 3.4) * (1 - 0.45 * sm(0.86, 1, t)); R.push([(t - 0.5) * L, q.r * 0.9, Math.max(0.002, r), Math.max(0.002, r * 0.95), Math.max(0.002, r * 0.8)]); }
  const b = new THREE.Mesh(once('sl' + kind, () => loft(R, 12, (t, a) => snakeColor(q, 1 - t, a), null, 1)), m); b.castShadow = b.receiveShadow = true; g.add(b); const u = m.userData.u; u.uFrom.value = L; u.uTo.value = -L * 0.2; u.uAmp.value = L * 0.075; u.uK.value = 9 / L; g.userData.snake = { u, L, kind }; snakeHead(g, q, 0, q.r * 0.9, L * 0.49); return g;
}
// coiled beside the trail with its head up; the cottonmouth shows the white of its mouth
export function coiled(kind) {
  const q = SNAKES[kind], g = new THREE.Group(), pts = [], turns = kind === 'python' ? 2.6 : 2.4, R0 = q.len * 0.17; for (let i = 0; i <= 70; i++) { const t = i / 70, a = t * Math.PI * 2 * turns, r = R0 * (1 - 0.62 * t); pts.push(new THREE.Vector3(Math.cos(a) * r, q.r * (0.95 + t * 2.1), Math.sin(a) * r)); }
  const up = q.r * 6.5, e = pts[70]; pts.push(new THREE.Vector3(e.x * 0.4, e.y + up * 0.45, e.z * 0.4 - q.r), new THREE.Vector3(0, e.y + up * 0.85, q.r * 0.6), new THREE.Vector3(0, e.y + up, q.r * 3.4));
  const cv = new THREE.CatmullRomCurve3(pts), N = 190, n = 11, F = cv.computeFrenetFrames(N, false), P = [], K = [], I = [], p = new THREE.Vector3(); for (let i = 0; i <= N; i++) { const t = i / N; cv.getPointAt(t, p); const tan = F.tangents[i], rt = new THREE.Vector3(tan.z, 0, -tan.x).normalize(), u2 = new THREE.Vector3().crossVectors(tan, rt).multiplyScalar(-1), r = q.r * Math.min(1, t * 6 + 0.1) * (1 - 0.35 * sm(0.9, 1, t)); if (u2.y < 0) u2.negate(); for (let j = 0; j <= n; j++) { const a = j / n * 6.28319; P.push(p.x + (rt.x * Math.cos(a) + u2.x * Math.sin(a)) * r, p.y + (rt.y * Math.cos(a) + u2.y * Math.sin(a)) * r * 0.9, p.z + (rt.z * Math.cos(a) + u2.z * Math.sin(a)) * r); const c = snakeColor(q, t, a); K.push(c.r, c.g, c.b); } }
  for (let i = 0; i < N; i++) for (let j = 0; j < n; j++) { const a = i * (n + 1) + j; I.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1); } const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); geo.setIndex(I); geo.computeVertexNormals(); const b = new THREE.Mesh(geo, plain(0.45)); b.castShadow = b.receiveShadow = true; g.add(b);
  const l = pts[pts.length - 1]; snakeHead(g, q, l.x, l.y, l.z, 0, kind === 'cottonmouth', 0.05); if (q.rattle) { const tail = new THREE.Group(); tail.position.set(R0 * 1.02, q.r, 0.02); for (let i = 0; i < 6; i++) put(tail, SPH, 0xc8b078, plain(0.6), 0, i * q.r * 0.62, 0, [q.r * (0.5 - i * 0.045), q.r * 0.36, q.r * (0.5 - i * 0.045)]); g.add(tail); g.userData.tail = tail; } return g;
}

/* ---------- shells ---------- */
export function tortoise(kind = 'gopher') {
  const g = new THREE.Group(), wet = kind !== 'gopher', L = wet ? 0.15 : 0.145, shell = wet ? C(0x2a2c20) : C(0x6a5b42), line = wet ? C(0xa8963c) : C(0x3f3526), m = plain(wet ? 0.35 : 0.75), sk = wet ? 0x3a3f28 : 0x57504a;
  put(g, once('shell' + kind, () => loft([[-L, 0.06, 0.02, 0.015, 0.02], [-L * 0.85, 0.06, L * 0.55, 0.05, 0.03], [-L * 0.4, 0.06, L * 0.82, wet ? 0.075 : 0.1, 0.035], [L * 0.2, 0.06, L * 0.84, wet ? 0.078 : 0.105, 0.035], [L * 0.75, 0.06, L * 0.6, 0.06, 0.03], [L, 0.062, 0.03, 0.015, 0.02]], 24, (t, a, x, y, z) => { if (Math.sin(a) < 0) return C(0xb59c5e); const u = Math.abs(((z / L * 2.4 + 9) % 1) - 0.5) * 2, v = Math.abs(((a * 1.6 + 0.3) % 1) - 0.5) * 2; return mix(shell, line, Math.max(sm(0.78, 0.95, u), sm(0.82, 0.96, v)) * 0.8 + n3(x * 9, y, z * 9) * 0.15).clone(); }, null, 5)), null, m, 0, 0, 0);
  const legs = []; for (const s of [-1, 1]) for (const z of [0.6, -0.6]) { const q = new THREE.Group(); q.position.set(s * L * 0.62, 0.055, z * L); put(q, SPH, sk, plain(0.8), s * 0.022, -0.025, 0, [0.022, 0.034, 0.026]); g.add(q); legs.push([q, s * z > 0 ? 0 : Math.PI]); }
  const h = new THREE.Group(); h.position.set(0, 0.07, L * 0.9); rod(h, sk, plain(0.8), [[0, 0, 0], [0, 0.012, 0.035], [0, 0.028, 0.06]], 0.017, 0.015); put(h, SPH, sk, plain(0.7), 0, 0.033, 0.075, [0.019, 0.017, 0.026]); for (const s of [-1, 1]) put(h, SPH, 0x050505, plain(0.1), s * 0.016, 0.038, 0.084, [0.004, 0.004, 0.004]); g.add(h); g.userData.shell = { legs, h }; if (!wet) g.scale.setScalar(1.05); return g;
}
export function armadillo() {
  const g = new THREE.Group(), a0 = C(0x8d8072), b0 = C(0x5f5449), m = plain(0.55), pink = 0xb08d80;
  put(g, once('dillo', () => loft([[-0.2, 0.09, 0.015, 0.02, 0.02], [-0.17, 0.105, 0.075, 0.07, 0.05], [-0.08, 0.115, 0.1, 0.095, 0.06], [0.04, 0.115, 0.1, 0.09, 0.06], [0.13, 0.105, 0.075, 0.065, 0.05], [0.18, 0.1, 0.04, 0.035, 0.03]], 20, (t, a, x, y, z) => (Math.sin(a) < -0.2 ? C(pink) : mix(a0, b0, (Math.sin(z * 150) > 0.4 ? 0.7 : 0) + n3(x * 20, y * 20, z * 20) * 0.3).clone()), (t, a, z) => 1 + (Math.abs(z + 0.02) < 0.07 && Math.sin(a) > 0 ? 0.025 * Math.sin(z * 150) : 0), 5)), null, m, 0, 0, 0);
  rod(g, 0x7a6d60, m, [[0, 0.1, -0.18], [0, 0.05, -0.28], [0, 0.015, -0.4], [0.03, 0.01, -0.5]], 0.018, 0.004); const h = new THREE.Group(); h.position.set(0, 0.1, 0.17); put(h, once('dhead', () => loft([[0, 0, 0.034, 0.03, 0.028], [0.05, -0.012, 0.024, 0.022, 0.02], [0.11, -0.03, 0.01, 0.01, 0.01], [0.13, -0.036, 0.006, 0.006, 0.006]], 12, () => C(0x8a7568), null, 3)), null, m, 0, 0, 0); for (const s of [-1, 1]) { put(h, SPH, 0x9c8272, m, s * 0.018, 0.05, -0.002, [0.012, 0.03, 0.006], [0, 0, -s * 0.2]); put(h, SPH, 0x060606, plain(0.1), s * 0.023, 0.006, 0.04, [0.005, 0.005, 0.005]); } g.add(h);
  const legs = []; for (const s of [-1, 1]) for (const z of [0.1, -0.12]) { const q = new THREE.Group(); q.position.set(s * 0.055, 0.07, z); put(q, SPH, pink, m, 0, -0.035, 0.005, [0.018, 0.038, 0.02]); g.add(q); legs.push([q, s * z > 0 ? 0 : Math.PI]); } g.userData.shell = { legs, h, root: true }; g.scale.setScalar(1.35); return g;
}
export function manatee() { const g = new THREE.Group(), A = C(0x6f6d64), B2 = C(0x4a4a43), m = skin(0.6); const b = new THREE.Mesh(once('manatee', () => loft([[-1.5, 0, 0.42, 0.03, 0.03], [-1.25, 0, 0.48, 0.045, 0.045], [-1.0, 0, 0.24, 0.12, 0.12], [-0.5, 0, 0.38, 0.33, 0.3], [0.2, 0, 0.48, 0.4, 0.38], [0.8, 0, 0.36, 0.3, 0.3], [1.15, -0.03, 0.24, 0.2, 0.2], [1.4, -0.07, 0.18, 0.15, 0.13], [1.48, -0.09, 0.1, 0.08, 0.07]], 22, (t, a, x, y, z) => mix(A, B2, n3(x, y, z)).clone(), (t, a, z) => 1 + 0.012 * Math.sin(z * 40), 5)), m); g.add(b); m.userData.u.uAmp.value = 0; for (const s of [-1, 1]) put(g, SPH, 0x5e5d55, plain(0.6), s * 0.42, -0.2, 0.75, [0.08, 0.28, 0.12], [0.5, 0, s * 0.7]); return g; }

/* ---------- birds: s = standing pose, f = in flight ---------- */
const BIRDS = {
  egret: { h: 0.95, body: 0xf6f5f0, wing: 0xffffff, neck: 0.44, bill: 0.12, billC: 0xe2a72c, leg: 0x15140f, legL: 0.42, thin: 1 },
  heron: { h: 1.15, body: 0x7c8794, wing: 0x65717f, neck: 0.5, neckC: 0x9a9390, bill: 0.15, billC: 0xc99a4a, leg: 0x5c5a45, legL: 0.5, cap: 0x15171c, thin: 1.05 },
  snowy: { h: 0.6, body: 0xfbfbf8, wing: 0xffffff, neck: 0.26, bill: 0.08, billC: 0x15140f, leg: 0x15140f, legL: 0.26, feet: 0xe0b52a, thin: 0.9 },
  littleblue: { h: 0.6, body: 0x3b4a66, wing: 0x35435e, neck: 0.26, neckC: 0x5c3f55, bill: 0.08, billC: 0x7d8ba0, leg: 0x3d4a3a, legL: 0.26, thin: 0.9 },
  ibis: { h: 0.62, body: 0xf7f5f0, wing: 0xffffff, tip: 0x15161a, neck: 0.2, bill: 0.15, curve: 0.6, billC: 0xd2664a, leg: 0xc9705a, legL: 0.22, face: 0xd2664a, thin: 1.05 },
  spoonbill: { h: 0.78, body: 0xf0a3ae, wing: 0xec8496, neck: 0.26, neckC: 0xf5ece8, bill: 0.17, spoon: true, billC: 0xb6b49a, leg: 0xa8434a, legL: 0.3, thin: 1.1 },
  stork: { h: 1.0, body: 0xf1efe8, wing: 0xf6f4ee, tip: 0x15161a, neck: 0.3, neckC: 0x4b4743, bill: 0.21, curve: 0.18, thickBill: 2, billC: 0x5f584a, leg: 0x3a3733, legL: 0.45, thin: 1.25 },
  crane: { h: 1.15, body: 0x9a9b98, wing: 0x8b8a84, neck: 0.42, bill: 0.12, billC: 0x3d3b34, leg: 0x1c1b18, legL: 0.52, cap: 0xb3201c, thin: 1.35 },
  limpkin: { h: 0.62, body: 0x4a3a2c, wing: 0x43352a, neck: 0.22, bill: 0.1, curve: 0.15, billC: 0x9a7a44, leg: 0x3a3a32, legL: 0.26, thin: 1 },
  anhinga: { h: 0.62, body: 0x14171a, wing: 0x1c2126, silver: true, neck: 0.32, bill: 0.09, billC: 0xc9a02e, leg: 0x57502e, legL: 0.06, tail: 0.32, thin: 0.95, dry: true },
  vulture: { h: 0.55, body: 0x17150f, wing: 0x1d1a15, neck: 0.08, neckC: 0x4a4744, bill: 0.05, billC: 0x8a8478, leg: 0x8a857a, legL: 0.13, thin: 1.5, tail: 0.14 },
  pelican: { h: 0.85, body: 0x8a857a, wing: 0x6f675a, neck: 0.3, neckC: 0xf0ead8, bill: 0.3, thickBill: 2.2, billC: 0xb89a74, leg: 0x3a3a38, legL: 0.1, thin: 1.7 },
  sanderling: { h: 0.17, body: 0xe9e6de, wing: 0x9a958a, neck: 0.03, bill: 0.03, billC: 0x111111, leg: 0x111111, legL: 0.07, thin: 0.8 }
};
export function bird(kind) {
  const q = BIRDS[kind], g = new THREE.Group(), m = plain(0.8), bl = q.h * 0.3 * (q.legL < 0.2 ? 1.5 : 1), w = q.h * 0.085 * q.thin, by = q.legL + w * 1.1, A = C(q.body), B2 = C(q.wing), S = (v) => v;
  const stand = new THREE.Group(), fly = new THREE.Group(); g.add(stand, fly); fly.visible = false;
  const bodyG = once('b' + kind, () => loft([[-bl * 1.05, -w * 0.6, w * 0.12, w * 0.12, w * 0.08], [-bl * 0.6, -w * 0.15, w * 0.7, w * 0.62, w * 0.5], [0, 0, w, w * 0.95, w * 0.95], [bl * 0.45, w * 0.32, w * 0.78, w * 0.7, w * 0.85], [bl * 0.72, w * 0.85, w * 0.3, w * 0.35, w * 0.4]], 16, (t, a, x, y, z) => { if (q.silver && Math.abs(Math.cos(a)) > 0.3 && z < bl * 0.2 && Math.sin(z * 90) > 0.2) return C(0x9aa3aa); if (q.tip && z < -bl * 0.75) return C(q.tip); return mix(A, B2, Math.abs(Math.cos(a)) > 0.35 && z < bl * 0.3 ? 0.8 : 0).clone(); }, null, 5));
  const nc = q.neckC ?? q.body, neckHead = (G, pts, bw) => { rod(G, nc, m, pts, w * 0.42, w * 0.2, 8); const e = pts[pts.length - 1], hd = new THREE.Group(); hd.position.set(...e); const hs = Math.max(0.011, w * 0.36); put(hd, SPH, q.face ?? nc, m, 0, 0, hs * 0.3, [hs * 0.85, hs * 0.85, hs * 1.35]); if (q.cap) put(hd, SPH, q.cap, m, 0, hs * 0.42, hs * (kind === 'crane' ? 0.7 : -0.1), [hs * 0.7, hs * 0.5, hs * (kind === 'crane' ? 0.9 : 1.9)]); const L = q.bill, tk = 0.16 * (q.thickBill || 1) * hs * 2, cv = q.curve || 0; rod(hd, q.billC, m, [[0, 0, hs], [0, -cv * L * 0.18, hs + L * 0.5], [0, -cv * L * 0.62, hs + L]], tk, tk * 0.35, 6); if (q.spoon) put(hd, SPH, q.billC, m, 0, 0, hs + L * 0.98, [hs * 0.72, hs * 0.16, hs * 1.0]); for (const s of [-1, 1]) put(hd, SPH, 0x0a0a08, plain(0.1), s * hs * 0.72, hs * 0.18, hs * 0.75, [hs * 0.16, hs * 0.16, hs * 0.16]); if (bw) hd.rotation.x = bw; G.add(hd); return hd; };
  { const b = put(stand, bodyG, null, m, 0, by, 0, [1, 1, 1], [q.legL < 0.2 ? -0.75 : -0.32, 0, 0]); void b; const N = q.neck, z0 = bl * (q.legL < 0.2 ? 0.38 : 0.62), y0 = by + w * (q.legL < 0.2 ? 2.2 : 1.5); const neck = new THREE.Group(); neck.position.set(0, y0, z0); stand.add(neck); const hd = neckHead(neck, N < 0.1 ? [[0, 0, 0], [0, N * 0.7, N * 0.2], [0, N, N * 0.5]] : [[0, -w * 0.4, -w * 0.2], [0, N * 0.28, N * 0.24], [0, N * 0.58, N * 0.05], [0, N * 0.86, N * 0.05], [0, N, N * 0.16]], 0.12); g.userData.neck = neck; void hd;
    for (const s of [-1, 1]) { rod(stand, q.leg, m, [[s * w * 0.42, by - w * 0.5, -bl * 0.05], [s * w * 0.42, q.legL * 0.5, -q.legL * 0.07], [s * w * 0.42, 0.01, 0]], Math.max(0.004, q.h * 0.0085), Math.max(0.003, q.h * 0.006), 5); for (const r of [-0.45, 0, 0.45]) put(stand, SPH, q.feet ?? q.leg, m, s * w * 0.42 + Math.sin(r) * q.h * 0.03, 0.006, Math.cos(r) * q.h * 0.03, [q.h * 0.006, q.h * 0.005, q.h * 0.035], [0, r, 0]); }
    if (q.tail) put(stand, SPH, q.wing, m, 0, by - bl * 0.75, -bl * 0.75, [w * 0.7, q.tail * 0.6, w * 0.16], [0.7, 0, 0]); if (q.dry) for (const s of [-1, 1]) { const wg = wing(q, s, m, 0.42); wg.position.set(s * w * 0.6, by + w * 1.4, bl * 0.2); wg.rotation.set(0.95, s * -0.35, s * -0.15); stand.add(wg); } }
  { put(fly, bodyG, null, m, 0, 0, 0); const tuck = ['egret', 'heron', 'snowy', 'littleblue', 'pelican', 'vulture'].includes(kind), N = q.neck * (tuck ? 0.45 : 1); neckHead(fly, tuck ? [[0, w * 0.4, bl * 0.55], [0, w * 1.0, bl * 0.55 + N * 0.6], [0, w * 0.6, bl * 0.6 + N * 0.7]] : [[0, w * 0.5, bl * 0.6], [0, w * 0.5, bl * 0.6 + N * 0.5], [0, w * 0.55, bl * 0.6 + N]]); if (q.legL > 0.15) for (const s of [-1, 1]) rod(fly, q.leg, m, [[s * w * 0.3, -w * 0.3, -bl * 0.6], [s * w * 0.25, -w * 0.3, -bl * 0.6 - q.legL * 1.05]], q.h * 0.007, q.h * 0.005, 5); const W = []; for (const s of [-1, 1]) { const wg = wing(q, s, m, 1); wg.position.set(s * w * 0.55, w * 0.55, bl * 0.12); fly.add(wg); W.push(wg); } g.userData.wings = W; }
  void S; g.userData.bird = { q, stand, fly }; return g;
}
function wing(q, s, m, k) {                       // inner and outer panels with fingered tips, hinged at the wrist
  const span = q.h * (q.thin > 1.3 ? 0.98 : 0.78) * (k < 1 ? 0.9 : 1), ch = q.h * 0.27, mk = (x0, x1, c0, c1, tip) => { const P = [], K = [], I = [], n = 7, A = C(q.wing), B2 = C(q.tip ?? q.wing); for (let i = 0; i <= n; i++) { const t = i / n, x = lerp(x0, x1, t) * s, c = lerp(c0, c1, t); P.push(x, 0, ch * 0.3 * (1 - (tip ? t * t * 0.6 : 0)), x, 0.02 * q.h, ch * 0.05, x, 0, -c * (1 + (i % 2 ? 0.05 : 0))); const e = mix(A, B2, q.tip ? (tip ? 0.9 : 0.5) : 0).clone().multiplyScalar(q.tip ? 1 : 0.86); if (q.silver) e.lerp(C(0x9aa3aa), 0.25); K.push(A.r, A.g, A.b, A.r * 0.95, A.g * 0.95, A.b * 0.95, e.r, e.g, e.b); } for (let i = 0; i < n; i++) for (const j of [0, 1]) { const a = i * 3 + j; I.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); } if (tip) for (let i = 0; i < 5; i++) { const b = P.length / 3, y = -c1 * 0.95 * (i / 4) + ch * 0.1, l = span * 0.2 * (1 - i * 0.12); P.push(x1 * s, 0, y, x1 * s, 0, y - ch * 0.12, (x1 + l) * s, 0.01, y - ch * 0.07 - i * 0.03 * q.h); for (let v = 0; v < 3; v++) K.push(B2.r, B2.g, B2.b); I.push(b, b + 1, b + 2); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g.setIndex(I); g.computeVertexNormals(); return g; };
  const G = new THREE.Group(), a = new THREE.Mesh(mk(0, span * 0.5, ch * 0.95, ch * 0.95, false), m), o = new THREE.Group(), b = new THREE.Mesh(mk(0, span * 0.38, ch * 0.95, ch * 0.6, true), m); a.castShadow = b.castShadow = true; o.position.x = s * span * 0.5; o.add(b); G.add(a, o); G.userData.outer = o; return G;
}

/* ---------- who lives where ---------- */
const WADERS = ['egret', 'egret', 'heron', 'snowy', 'littleblue', 'ibis', 'ibis', 'limpkin'], pick = (a) => a[Math.random() * a.length | 0];
export function makeFauna({ scene, camera, groundH }) {
  const live = []; let next = 0.5, clock = 0; const max = 15;
  const at = (heading, d, side) => { const c = camera.position; return [c.x - Math.sin(heading) * d + Math.cos(heading) * side, c.z - Math.cos(heading) * d - Math.sin(heading) * side]; };
  const add = (kind, o, x, z, extra = {}) => { const g = o.group || o; g.position.set(x, groundH(x, z), z); g.rotation.y = Math.random() * 6.28; scene.add(g); const a = { kind, g, o, t: Math.random() * 20, yaw: g.rotation.y, v: 0, state: 'idle', home: [x, z], ...extra }; live.push(a); return a; };
  const count = (k) => live.reduce((n, a) => n + (a.kind === k ? 1 : 0), 0);
  function spawn(heading, c, dMin = 34, dMax = 74) {
    const [x, z] = at(heading, dMin + Math.random() * (dMax - dMin), (Math.random() - 0.5) * 78), hb = habXZ(x, z), n = nearest(x, z, 120), mi = c.mi, day = c.night < 0.45, W = waterAt(x, z), warm = c.temp > 56, r = Math.random(), south = mi < 480, off = n ? n.d : 50, wet = W.depth > 0.05, open = W.sd < -3;
    if (mi > 1084) { if (off < 3) return; if (open) { if (r < 0.5 && day) add('fly', bird('pelican'), x, z, { alt: 3 + Math.random() * 5, line: Math.random() }); return; } if (W.sd < 14 && r < 0.6 && day) { for (let i = 0; i < 4 + r * 9; i++) add('bird', bird('sanderling'), x + Math.random() * 4, z + Math.random() * 4, { sp: 'sanderling', shy: 6 }); return; } if (r < 0.75) add('bird', bird(pick(['snowy', 'heron', 'pelican'])), x, z, { sp: 'shore', shy: 9 }); return; }
    if (wet || open) {
      if (W.sd < 1 && W.sd > -28 && (mi > 780.5 && mi < 782 || mi > 392 && mi < 393.4 || mi > 774 && mi < 777) && count('manatee') < 2) return add('manatee', manatee(), x, z);
      const gat = (open ? 0.55 : W.depth > 0.3 ? 0.22 : 0.05) * (mi < 830 ? 1 : 0.4);
      if (warm && r < gat && count('gator') < 5 && off > 3.5 && (open || W.depth > 0.26)) return add('gator', gator(1.3 + Math.random() * Math.random() * 2.3), x, z, { mode: 'swim' });
      if (day && W.depth < 0.6 && !open && r < 0.72 && off > 5) { const sp = hb === H.marsh && Math.random() < 0.3 ? 'spoonbill' : south && Math.random() < 0.16 ? 'stork' : pick(WADERS), k = sp === 'ibis' ? 3 + (Math.random() * 6 | 0) : sp === 'spoonbill' ? 3 : 1; for (let i = 0; i < k && live.length < max + 6; i++) { const X = x + (Math.random() - 0.5) * 7 * (k > 1), Z = z + (Math.random() - 0.5) * 7 * (k > 1); add('bird', bird(sp), X, Z, { sp, shy: 11 + Math.random() * 7 }); } return; }
      if (r > 0.93 && warm) return add('snake', slither(mi < 60 && Math.random() < 0.15 ? 'python' : pick(['water', 'water', 'cottonmouth'])), x, z, { swim: true }); return;
    }
    if (W.sd < 7 && W.sd > 1.2 || (W.sd > 2 && waterAt(x + 5, z).depth > 0.35)) {       // banks and levee sides: basking alligators, turtles, drying anhingas
      if (warm && day && r < 0.42 && count('gator') < 5 && off > 4.5) return add('gator', gator(1.6 + Math.random() * 2.0, Math.random() < 0.35), x, z, { mode: 'bask' });
      if (day && r < 0.6) return add('turtle', tortoise('cooter'), x, z, {}); if (day && r < 0.72) return add('bird', bird('anhinga'), x, z, { sp: 'anhinga', shy: 9 });
    }
    if (off < 6) return;
    if ((hb === H.sandhill || hb === H.scrub || hb === H.flatwoods || hb === H.dune) && day && warm && r < (hb === H.sandhill || hb === H.scrub ? 0.3 : 0.1) && count('tortoise') < 2) return add('tortoise', tortoise(), x, z);
    if ((hb === H.pasture || hb === H.dryprairie || hb === H.wetprairie) && day && r < 0.24 && mi < 640) { for (let i = 0; i < 2; i++) add('bird', bird('crane'), x + i * 2.2, z + i, { sp: 'crane', shy: 10, calls: true }); return; }
    if (hb === H.pasture && r < 0.62 && off > 16 && count('cow') < 7) { for (let i = 0; i < 2 + Math.random() * 4; i++) add('cow', cow(Math.random() * 4 | 0), x + (Math.random() - 0.5) * 16, z + (Math.random() - 0.5) * 16); if (Math.random() < 0.7) add('bird', bird('snowy'), x + 2, z + 2, { sp: 'snowy', shy: 9 }); return; }
    if ((hb === H.hammock || hb === H.flatwoods || hb === H.swamp || hb === H.plantation) && r < (day ? 0.1 : 0.34)) return add('dillo', armadillo(), x, z);
    if ((hb === H.hammock || hb === H.swamp || hb === H.flatwoods) && r > 0.955 && count('hog') < 1) { add('hog', hog(), x, z); for (let i = 0; i < 3; i++) add('hog', hog(true), x + 1.5 + i * 0.7, z + Math.random() * 2); return; }
    if (mi < 98 && (c.night > 0.3 || c.hour < 8.5) && r > 0.9 && off > 22 && !count('panther')) return add('panther', panther(), x, z);
    if (day && r > 0.86 && r < 0.9 && warm) return add('snake', slither(pick(['racer', 'racer', 'diamondback', 'pygmy', 'coral'])), x, z);
    if (day && (hb === H.pasture || hb === H.urban || n?.k === 2) && r > 0.8) return add('fly', bird('vulture'), x, z, { alt: 22 + Math.random() * 25, soar: true });
  }
  const drop = (i) => { const a = live[i]; a.o.dispose ? a.o.dispose() : scene.remove(a.g); live.splice(i, 1); };
  const turn = (a, y, k) => { a.yaw += Math.atan2(Math.sin(y - a.yaw), Math.cos(y - a.yaw)) * Math.min(1, k); a.g.rotation.y = a.yaw; };
  function animate(a, dt, t, c) {
    const g = a.g, p = g.position, cam = camera.position, dx = p.x - cam.x, dz = p.z - cam.z, d = Math.hypot(dx, dz), away = Math.atan2(dx, dz); a.t += dt; const step = (v) => { p.x += Math.sin(a.yaw) * v * dt; p.z += Math.cos(a.yaw) * v * dt; };
    if (a.kind === 'gator') {
      const u = g.userData.gator; if (a.mode === 'bask' && d < 7.5 && !a.slide) { a.slide = 1; const best = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => i * 0.785).map((y) => [waterAt(p.x + Math.sin(y) * 6, p.z + Math.cos(y) * 6).depth + (Math.cos(y - away) * 0.05), y]).sort((q, r) => r[0] - q[0])[0]; a.go = best[1]; c.onSlide?.(a, d); }
      const W = waterAt(p.x, p.z), wet = W.depth > 0.22 * u.k; let v = 0;
      if (a.slide && !wet) { turn(a, a.go, dt * 5); v = 2.6; } else if (wet) { if (a.t > (a.tt || 0)) { a.tt = a.t + 5 + Math.random() * 9; const y = a.yaw + (Math.random() - 0.5) * 1.6; a.go = waterAt(p.x + Math.sin(y) * 5, p.z + Math.cos(y) * 5).depth > 0.25 * u.k ? y : a.yaw + Math.PI * 0.7; a.cr = Math.random() < 0.55 ? 0.35 + Math.random() * 0.3 : 0; } if (d < 6) { a.go = away; a.cr = 0.8; a.under = Math.min(1, (a.under || 0) + dt * 0.7); } else a.under = Math.max(0, (a.under || 0) - dt * 0.1); if (a.go != null) turn(a, a.go, dt * 0.6); v = a.cr || 0; if (waterAt(p.x + Math.sin(a.yaw) * 2.2, p.z + Math.cos(a.yaw) * 2.2).depth < 0.2 * u.k) { v = 0; a.go = a.yaw + 1.8; } }
      a.v = lerp(a.v, v, Math.min(1, dt * 2.5)); step(a.v); gatorLegs(g, a.v, dt, wet); u.u.uPhs.value += dt * (0.6 + a.v * 5.5); u.u.uAmp.value = 0.03 + Math.min(0.16, a.v * 0.16); const gy = groundH(p.x, p.z), W2 = waterAt(p.x, p.z), fy = W2.depth > 0.22 * u.k ? Math.max(gy, W2.y - u.float * 1.5 - (a.under || 0) * 0.45) : gy; p.y = lerp(p.y, fy, Math.min(1, dt * 5)); g.children[0].rotation.x = 0;
      if (a.mode === 'bask' && !a.slide) { const e = 0.5; const s1 = groundH(p.x + Math.sin(a.yaw) * e, p.z + Math.cos(a.yaw) * e), s0 = groundH(p.x - Math.sin(a.yaw) * e, p.z - Math.cos(a.yaw) * e); g.children[0].rotation.x = -Math.atan2(s1 - s0, 2 * e); }
    } else if (a.kind === 'snake') { const u = g.userData.snake, v = a.swim ? 0.5 : d < 6 ? 1.1 : 0.25 + 0.25 * Math.sin(a.t * 0.3); if (d < 5) turn(a, away, dt * 2); else turn(a, a.yaw + Math.sin(a.t * 0.5) * 0.4 * dt, 1); step(v); u.u.uPhs.value += dt * v * 9 / u.L * 1.05; const W = waterAt(p.x, p.z), gy = groundH(p.x, p.z); p.y = W.depth > 0.03 ? (SURF.at?.(p.x, p.z).y ?? W.y) + 0.004 : gy; const hz = u.L * 0.49; g.userData.head.position.x = u.u.uAmp.value * clamp((hz - u.L) / (-u.L * 1.2), 0, 1) * Math.sin(u.u.uK.value * hz + u.u.uPhs.value); g.userData.tongue.visible = Math.sin(a.t * 9) > 0.55; }
    else if (a.kind === 'bird') {
      const q = g.userData.bird; if (a.state !== 'fly' && d < a.shy * (c.walking ? 1 : 0.55)) { a.state = 'fly'; a.yaw = away + (Math.random() - 0.5) * 1.1; a.vy = 1.6; a.v = 2.5; q.stand.visible = false; q.fly.visible = true; p.y += q.q.legL; }
      if (a.state === 'fly') flap(a, dt, 6.5 + q.q.thin); else { const W = waterAt(p.x, p.z), gy = groundH(p.x, p.z); p.y = gy; if (a.t > (a.tt || 0)) { a.tt = a.t + 2 + Math.random() * 6; a.go = Math.random() < 0.5 ? a.yaw + (Math.random() - 0.5) * 2 : null; if (a.sp === 'sanderling') a.go = a.yaw + (Math.random() - 0.5) * 3; } const v = a.go != null ? (a.sp === 'sanderling' ? 0.7 : 0.22) : 0; if (a.go != null) { turn(a, a.go, dt * 2); const nx = p.x + Math.sin(a.yaw) * 0.6, nz = p.z + Math.cos(a.yaw) * 0.6; if (waterAt(nx, nz).depth < q.q.legL * 0.8 || W.depth > 0.4) step(v); else a.go = a.yaw + 2; } if (g.userData.neck) { const peck = Math.max(0, Math.sin(a.t * 0.55 + a.home[0]) - 0.72) / 0.28; g.userData.neck.rotation.x = v ? 0.12 + 0.1 * Math.sin(a.t * 6) : 0.05 * Math.sin(a.t * 0.7) + peck * 1.35; g.userData.neck.rotation.y = 0.5 * Math.sin(a.t * 0.37); } }
    } else if (a.kind === 'fly') { const q = g.userData.bird; q.stand.visible = false; q.fly.visible = true; if (!a.up) { a.up = 1; p.y += a.alt; a.v = 7; a.vy = 0; } if (a.soar) { a.yaw += dt * 0.32; g.rotation.y = a.yaw; g.rotation.z = -0.32; step(7); wingPose(g, 0.16 + 0.03 * Math.sin(t), 0.1); } else { step(8); g.rotation.y = a.yaw; const w = Math.sin(a.t * 0.5) > 0.2 ? Math.sin(a.t * 11) * 0.5 : 0.08; wingPose(g, w, w * 0.6); } }
    else if (a.kind === 'tortoise' || a.kind === 'dillo' || a.kind === 'turtle') { const s = g.userData.shell; let v = a.kind === 'dillo' ? 0.28 : a.kind === 'tortoise' ? 0.11 : 0; if (a.kind === 'dillo' && d < 6) { v = 2.8; turn(a, away, dt * 4); } else if (a.kind === 'turtle' && d < 7) { a.g.visible = false; } else if (a.kind === 'tortoise' && d < 2.6) v = 0; else if (Math.sin(a.t * 0.3) < -0.2) v = 0; turn(a, a.yaw + Math.sin(a.t * 0.23) * 0.5 * dt, 1); a.v = lerp(a.v, v, Math.min(1, dt * 4)); step(a.v); p.y = groundH(p.x, p.z); s.legs.forEach(([l, f]) => { l.rotation.x = Math.sin(a.t * (a.kind === 'dillo' ? 6 + a.v * 6 : 4) + f) * Math.min(0.6, a.v * 4); }); s.h.rotation.x = s.root && a.v < 0.1 ? 0.5 + 0.2 * Math.sin(a.t * 7) : 0; s.h.position.z += ((a.kind === 'tortoise' && d < 2.6 ? 0.05 : a.kind === 'tortoise' ? 0.13 : s.h.position.z) - s.h.position.z) * Math.min(1, dt * 4); }
    else if (a.kind === 'manatee') { const W = waterAt(p.x, p.z); step(0.25); a.yaw += Math.sin(a.t * 0.1) * dt * 0.1; g.rotation.y = a.yaw; p.y = W.y - 0.42 + 0.08 * Math.sin(a.t * 0.4); if (waterAt(p.x + Math.sin(a.yaw) * 3, p.z + Math.cos(a.yaw) * 3).sd > -2) a.yaw += dt; }
    else { const an = a.o, f = an.info, scared = f.kind !== 'cow' && d < f.alert * 0.75; if (scared && a.state !== 'flee') { a.state = 'flee'; a.go = away; } let v = 0; if (a.state === 'flee') { v = f.speed; a.go = away; } else if (Math.sin(a.t * 0.21 + a.home[0]) > 0.45) { v = f.kind === 'panther' ? 1.1 : 0.45; if (Math.random() < dt * 0.2) a.go = a.yaw + (Math.random() - 0.5) * 2; } if (a.go != null) turn(a, a.go, dt * (a.state === 'flee' ? 6 : 1)); a.v = lerp(a.v, v, Math.min(1, dt * 3)); step(a.v); p.y = lerp(p.y, groundH(p.x, p.z), Math.min(1, dt * 9)); const cy = Math.atan2(-dx, -dz) - a.yaw; an.update(dt, { speed: a.v / g.scale.x, graze: a.v < 0.15 && f.kind !== 'panther' ? 0.95 : 0, alert: d < f.alert ? 1 : 0, lookY: d < f.alert ? Math.atan2(Math.sin(cy), Math.cos(cy)) : 0, swish: 0.2 }, d); }
    return d;
  }
  const wingPose = (g, a, b) => { g.userData.wings.forEach((w, i) => { const s = i ? 1 : -1; w.rotation.z = s * a; w.userData.outer.rotation.z = s * b; }); };
  function flap(a, dt, v) { const g = a.g, p = g.position; a.v = lerp(a.v, v, dt * 1.5); a.vy = lerp(a.vy, a.t % 60 > 0 && p.y < groundH(p.x, p.z) + 9 ? 1.7 : 0.2, dt); p.x += Math.sin(a.yaw) * a.v * dt; p.z += Math.cos(a.yaw) * a.v * dt; p.y += a.vy * dt; g.rotation.y = a.yaw; const w = Math.sin(a.t * (a.sp === 'sanderling' ? 26 : 9)); wingPose(g, w * 0.62 + 0.1, w * 0.4 - Math.cos(a.t * 9) * 0.35); }
  return {
    live, clear() { while (live.length) drop(live.length - 1); next = 0.3; }, spawnAt(kind, x, z, extra) { const mk = { gator: () => gator(extra?.len || 2.8, extra?.gape), heron: () => bird('heron'), cow: () => cow(1), hog: () => hog(), panther: () => panther(), tortoise: () => tortoise(), dillo: () => armadillo(), manatee: () => manatee() }[kind] || (BIRDS[kind] ? () => bird(kind) : () => slither(kind)); return add(BIRDS[kind] ? 'bird' : SNAKES[kind] ? 'snake' : kind, mk(), x, z, { shy: 8, sp: kind, ...extra }); },
    update(dt, t, c) {
      clock += dt; if ((next -= dt) <= 0) { const few = live.length < 6; next = few ? 0.12 : 0.9; if (live.length < max) for (let i = 0; i < (few ? 3 : 1); i++) spawn(c.heading, c, clock < 2 ? 14 : 36, clock < 2 ? 60 : 76); }
      for (let i = live.length - 1; i >= 0; i--) { const d = animate(live[i], dt, t, c), a = live[i]; if (d > 105 || (a.kind === 'turtle' && !a.g.visible) || (a.state === 'fly' && a.g.position.y > camera.position.y + 40)) drop(i); }
    }, restart() { this.clear(); clock = 0; next = 0; }
  };
}
