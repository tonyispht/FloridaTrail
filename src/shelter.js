// Lean-tos and huts, built at the real trail mileage, with sign, fire ring and table.
import * as THREE from 'three';
import * as D from './data.js';
import { atmo } from './sky.js';
import { groundH, waterAt, pads } from './world.js';
import { rng, smooth } from './util.js';
import { bearStore } from './bearstore.js';
import { Kit, mats, win, privy, sleepingBag, backpack, foodBag, poles, makeFire } from './build.js';
import { SHELTER_PRIVY } from './privies.js';
import * as LOG from '../data/logistics.json';

export const isHut = () => false;           // nobody serves dinner on the Florida Trail

// Every piece below is a small function run against a building kit, so a shelter ends up as a handful of meshes. A 'plank' panel is laid from
// single boards along its longest side; a 'log' is one hewn log.
const MAT = { plank: 'wood', bark: 'log', barkFir: 'fir', stonewall: 'stone', rock: 'rock', shingle: 'roof', metal: 'rib', mossrock: 'rock' };
const mtx = (x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));
const WOOD = 0xb09876, HEWN = 0x9b8265;
function box(mat, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  return (K) => {
    const m = mtx(x, y, z, rx, ry, rz).premultiply(K.frame), k = mat.k || mat;
    if (k === 'wood') {
      const D = [w, h, d], o = [0, 1, 2].sort((p, q) => D[q] - D[p]), L = D[o[0]], W = D[o[1]], T = D[o[2]], n = W < 0.3 ? 1 : Math.max(2, Math.round(W / 0.19)), bw = W / n;
      const ax = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)], e = new THREE.Vector3().crossVectors(ax[o[1]], ax[o[0]]);       // local x = length, z = across, y = thickness
      for (let i = 0; i < n; i++) { const f = -W / 2 + (i + 0.5) * bw, j = n > 1 ? (K.R() - 0.5) * 0.008 : 0, q = new THREE.Matrix4().makeBasis(ax[o[0]], e, ax[o[1]]).setPosition(ax[o[1]].clone().multiplyScalar(f).addScaledVector(e, j)); K.board(mat.c || WOOD, L * (n > 1 ? 0.994 + K.R() * 0.006 : 1), n > 1 ? bw - 0.007 : bw, T, q.premultiply(m)); }
      return;
    }
    if (k === 'rock') { const g = new THREE.IcosahedronGeometry(0.62, 1), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const q = 0.85 + 0.3 * Math.abs(Math.sin(P.getX(i) * 9 + x * 3) * Math.cos(P.getZ(i) * 8 + z)); P.setXYZ(i, P.getX(i) * q * w, P.getY(i) * q * h, P.getZ(i) * q * d); } g.computeVertexNormals(); K.addM('stone', g, 0x8d8a82, m); return; }
    const F = K.frame.clone(); K.frame.copy(m); K.box(k === 'log' || k === 'fir' ? 'plank' : k, mat.c || { stone: 0xb0a894, roof: 0x8b8478, rib: 0x7c8a80, plank: HEWN }[k] || 0xffffff, w, h, d, 0, 0, 0);
    if ((k === 'roof' || k === 'rib') && w > 1) { for (const s of [-1, 1]) { K.board(0x8d7a60, w, 0.16, 0.035, mtx(0, -0.02, s * (d / 2 + 0.01), Math.PI / 2).premultiply(m)); K.board(0x8d7a60, d, 0.16, 0.035, mtx(s * (w / 2 + 0.01), -0.02, 0, Math.PI / 2, 0, Math.PI / 2).multiply(mtx(0, 0, 0, 0, 0, 0)).premultiply(m)); } if (k === 'roof') K.box('metal', 0x5a5c5e, w + 0.04, 0.012, 0.06, 0, h / 2, d / 2 + 0.02); }
    K.frame.copy(F);
  };
}
const logM = (mat, len, r, x, y, z, rz = 0, ry = 0, rx = 0) => (K) => K.log((mat.k || mat) === 'fir' ? 0xb59a72 : HEWN, len, r, mtx(x, y, z, rx, ry, rz).premultiply(K.frame));
function sign(lines) {                                    // routed letters, painted cream; the board itself is real wood behind it
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d'); g.scale(2, 2); g.textAlign = 'center';
  lines.forEach(([text, size, y]) => {
    g.font = `bold ${size}px Georgia, serif`; while (g.measureText(text).width > 460 && size > 20) g.font = `bold ${--size}px Georgia, serif`;
    g.fillStyle = 'rgba(20,10,2,.85)'; g.fillText(text, 255, y - 1.6); g.fillStyle = '#f2e5c0'; g.fillText(text, 256, y);
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/* What stands at each camp, from the Florida Trail Association's campsite layer: k = prim (a cleared site with a fire ring), rec (a campground with a picnic
   shelter), pavilion (the open roofs along the Okeechobee dike), lean (a three-sided shelter), cabin (Iron Bridge) and screen (Holton Creek River Camp). */
export const styleOf = (sh) => sh.k || 'prim';
// a wall panel of sawn or stone material, texture scaled by size
const wall = (G, mat, w, h, d, x, y, z, ry = 0) => G.add(box(mat, w, h, d, x, y, z, 0, ry));
function footings(G, M, R, W2, Dp) {
  for (const x of [-W2 / 2 + 0.3, 0, W2 / 2 - 0.3]) for (const z of [-Dp / 2 + 0.3, Dp / 2 - 0.3]) G.add(box(M.rock, 0.55, 0.7, 0.55, x, 0.05, z, 0, R()));
}
function bags(G, R, y, z, xs) {
  const colors = [0x2f6f8f, 0xa8502c, 0x4d6b3a, 0x6c4f80, 0xb98a2a, 0x7a2f2f];
  for (const x of xs) { if (R() > 0.7 && x !== xs[0]) continue; const c = colors[Math.floor(R() * 6)], ry = (R() - 0.5) * 0.12; G.add((K) => { sleepingBag(K, c, x, y - 0.14, z, ry); backpack(K, colors[(c >> 4) % 6], x + 0.42, y - 0.08, z - 0.72, 0.2, -0.12); }); }
}
function logWalls(G, M, W2, Dp, rows, x0 = 0) {
  G.add((K) => { const h = rows * 0.25 - 0.05; K.box('conc', 0x9d9482, W2, h, 0.09, x0, 0.62 + h / 2, -Dp / 2); for (const s of [-1, 1]) K.box('conc', 0x9d9482, 0.09, h, Dp - 0.1, x0 + s * W2 / 2, 0.66 + h / 2, 0); });
  for (let i = 0; i < rows; i++) {
    const y = 0.66 + i * 0.25;
    G.add(logM(M.bark, W2 + 0.3, 0.13, x0, y, -Dp / 2, Math.PI / 2));
    for (const sx of [-1, 1]) G.add(logM(M.bark, Dp + 0.3, 0.13, x0 + sx * W2 / 2, y + 0.12, 0, 0, 0, Math.PI / 2));
  }
}
function shedRoof(G, M, mat, W2, Dp, H, front, x0 = 0) {
  const run = Dp + front + 0.6, z = (front - 0.2) / 2;
  G.add(box(mat, W2 + 0.8, 0.1, run, x0, H + 0.74, z, -0.13));
  for (let x = -W2 / 2; x <= W2 / 2 + 0.01; x += W2 / 4) G.add(logM(M.bark, run, 0.08, x0 + x, H + 0.6, z, 0, 0, Math.PI / 2 - 0.13));
  for (const sx of [-1, 1]) G.add(logM(M.bark, H + 0.4, 0.11, x0 + sx * W2 / 2, 0.48 + H / 2, Dp / 2 + front));
  G.add(logM(M.bark, W2 + 0.4, 0.12, x0, H + 0.62, Dp / 2 + front, Math.PI / 2));
}
const plankOf = (m) => m;
function gableRoof(G, mat, gableMat, W2, Dp, H, lean = 0) {
  const rise = Dp * 0.32;
  for (const sz of [-1, 1]) {
    const run = (Dp / 2 + 0.45) - sz * lean, ang = Math.atan2(rise, Dp / 2 - sz * lean);
    G.add(box(mat, W2 + 0.8, 0.13, Math.hypot(run, run * Math.tan(ang)), 0, H + 0.5 + rise - run * Math.tan(ang) / 2, sz * lean + sz * run / 2, sz * ang));
  }
  for (let i = 0; i < 6; i++) for (const sx of [-1, 1]) {
    const k = (i + 0.5) / 6, d = Dp * (1 - k);
    wall(G, gableMat, 0.22, rise / 6 + 0.02, d, sx * (W2 / 2 - 0.02), H + 0.48 + k * rise, lean * k);
  }
}
/* an enclosed building: walls with a door and windows, gable roof */
function cabin(G, M, R, o) {
  const { W2, Dp, H, mat, roof, windows, lean = 0, chimney = true } = o, glows = [];
  footings(G, M, R, W2, Dp);
  wall(G, M.plank, W2, 0.14, Dp, 0, 0.47, 0);
  const y = 0.5 + H / 2;
  wall(G, mat, W2, H, 0.34, 0, y, -Dp / 2);
  for (const sx of [-1, 1]) wall(G, mat, 0.34, H, Dp, sx * W2 / 2, y, 0);
  const side = (W2 - 1.2) / 2;
  for (const sx of [-1, 1]) wall(G, mat, side, H, 0.34, sx * (0.6 + side / 2), y, Dp / 2);
  wall(G, mat, 1.2, H - 2.05, 0.34, 0, 0.5 + 2.05 + (H - 2.05) / 2, Dp / 2);
  G.add((K) => { for (const q of [-1, 1]) K.board(0x8a7355, 2.1, 0.16, 0.06, mtx(q * 0.62, 1.5, Dp / 2 + 0.18, 0, 0, Math.PI / 2).multiply(mtx(0, 0, 0, Math.PI / 2)).premultiply(K.frame)); K.board(0x8a7355, 1.5, 0.18, 0.06, mtx(0, 2.6, Dp / 2 + 0.18, Math.PI / 2).premultiply(K.frame)); K.box('paint', 0x0d0b09, 1.1, 2.05, 0.02, 0, 1.52, Dp / 2 - 0.12); });
  wall(G, { k: 'wood', c: 0x9a6f48 }, 1.0, 2.0, 0.06, -0.12, 1.5, Dp / 2 + 0.24, -0.45);       // door standing ajar
  for (const x of windows) for (const yy of o.rows || [1.75]) G.add((K) => win(K, x, yy, Dp / 2 + 0.17, 0.85, 0.85, 0x8a7355));
  gableRoof(G, roof, mat, W2, Dp, H, lean);
  if (chimney) wall(G, M.stonewall, 0.85, H + 2.2, 0.85, W2 / 2 + 0.3, (H + 2.2) / 2, -0.6);
  return { W2, Dp, hut: true, glows };
}
const paint = (c, k) => ({ k: k === 'redtrim' ? 'paint' : k === 'rustroof' ? 'rib' : 'roof', c });
const STRUCTURES = {
  lean(G, M, R) {
    const W2 = 5, Dp = 3.2, H = 2.5;
    footings(G, M, R, W2, Dp); wall(G, M.plank, W2, 0.12, Dp, 0, 0.48, 0);
    logWalls(G, M, W2, Dp, 8);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) G.add(logM(M.bark, H + 0.3, 0.16, sx * W2 / 2, 0.48 + H / 2, sz * Dp / 2));
    shedRoof(G, M, R() < 0.5 ? M.metal : M.shingle, W2, Dp, H, 1.0);
    wall(G, M.plank, W2 - 0.3, 0.08, 1.9, 0, 0.82, -Dp / 2 + 1.05);
    bags(G, R, 1.02, -Dp / 2 + 1.05, [-1.4, 0.9]);
    return { W2, Dp, hut: false, glows: [] };
  },
  // a cleared primitive site: log benches round the ring, a bear pole, sometimes a table
  prim(G, M, R) {
    for (const [x, z, r] of [[-2.0, 2.6, 1.45], [2.5, 2.9, 1.7], [0.3, 1.7, 0.08]]) { G.add(logM(M.bark, 1.9, 0.17, x, 0.3, z, Math.PI / 2, r)); for (const s of [-0.6, 0.6]) G.add(logM(M.bark, 0.32, 0.12, x + Math.cos(r) * s, 0.14, z - Math.sin(r) * s)); }
    if (R() < 0.45) { for (const s of [-1, 1]) G.add(logM(M.bark, 4.4, 0.09, 3.6 + s * 1.5, 2.1, -3.4)); G.add(logM(M.bark, 3.3, 0.08, 3.6, 4.15, -3.4, Math.PI / 2)); G.add((K) => { for (const x of [2.9, 3.9]) foodBag(K, [0xb8703a, 0x3f6f96][x > 3 ? 1 : 0], x, 4.1, -3.4, 1.0); }); }
    return { W2: 3.2, Dp: 1.4, hut: false, bare: true };
  },
  // a steel or timber roof on posts over a slab and tables
  pavilion(G, M, R) {
    const W2 = 6.4, Dp = 4.6, H = 2.7; G.add((K) => K.box('conc', 0xb9b3a4, W2 + 0.8, 0.16, Dp + 0.8, 0, 0.06, 0));
    for (const x of [-W2 / 2, 0, W2 / 2]) for (const z of [-Dp / 2, Dp / 2]) G.add(box(M.plank, 0.16, H, 0.16, x, H / 2, z)); for (const z of [-Dp / 2, Dp / 2]) G.add(box(M.plank, W2 + 0.4, 0.24, 0.12, 0, H, z));
    gableRoof(G, M.metal, M.plank, W2, Dp, H - 0.45); G.add((K) => { K.prop('picnic', -1.4, 0.14, -0.3, Math.PI / 2, 0.86, 0, 0, 0, 0xcfc6bb); K.prop('picnic', 1.5, 0.14, -0.3, Math.PI / 2, 0.86, 0, 0, 0, 0xcfc6bb); });
    return { W2, Dp, hut: false, bare: true };
  },
  // a park campground: the same roof, a spigot, a notice board and grills
  rec(G, M, R) {
    const r = STRUCTURES.pavilion(G, M, R); G.add((K) => { K.box('conc', 0xa8a296, 0.5, 0.1, 0.5, 4.8, 0.05, 1.8); K.cyl('metal', 0x7d8590, 0.03, 0.03, 0.95, 4.8, 0.5, 1.8, 8); K.cyl('metal', 0x9a3b2f, 0.05, 0.05, 0.03, 4.8, 0.98, 1.8, 8); K.cyl('metal', 0x7d8590, 0.022, 0.022, 0.16, 4.8, 0.86, 1.9, 6, 1.3); for (const x of [-4.6, 5.9]) { K.cyl('metal', 0x2c2d2f, 0.04, 0.04, 0.8, x, 0.4, -1.2, 6); K.box('metal', 0x242527, 0.55, 0.22, 0.4, x, 0.9, -1.2); } });
    for (const q of [-0.7, 0.7]) G.add(logM(M.bark, 2.3, 0.07, -5.4 + q, 1.1, 2.7)); G.add(box(M.plank, 1.5, 1.0, 0.08, -5.4, 1.65, 2.7)); return r;
  },
  // Holton Creek River Camp: screened sleeping cabins raised on posts, with ceiling fans, ramps and electric light
  screen(G, M, R) {
    const one = (x0, z0, W2, Dp) => { const H = 2.5, fl = 0.75; for (const x of [-1, 0, 1]) for (const z of [-1, 1]) G.add(box(M.plank, 0.18, fl + H, 0.18, x0 + x * W2 / 2, (fl + H) / 2, z0 + z * Dp / 2)); wall(G, M.plank, W2 + 0.3, 0.12, Dp + 0.3, x0, fl, z0);
      wall(G, M.plank, W2, 0.95, 0.07, x0, fl + 0.5, z0 - Dp / 2); for (const s of [-1, 1]) wall(G, M.plank, 0.07, 0.95, Dp, x0 + s * W2 / 2, fl + 0.5, z0); for (const s of [-1, 1]) wall(G, M.plank, W2 / 2 - 0.6, 0.95, 0.07, x0 + s * (W2 / 4 + 0.3), fl + 0.5, z0 + Dp / 2);
      G.add((K) => { const f = (w, x, z, ry) => { const g = new THREE.PlaneGeometry(w, 1.5); K.add('net', g, 0x6d7273, x, fl + 1.72, z, ry); }; if (mats().net) { f(W2, x0, z0 - Dp / 2, Math.PI); f(W2, x0, z0 + Dp / 2, 0); f(Dp, x0 - W2 / 2, z0, -Math.PI / 2); f(Dp, x0 + W2 / 2, z0, Math.PI / 2); } });
      G.add(box(M.metal, W2 + 1.1, 0.1, Dp / 2 + 0.75, x0, fl + H + 0.42, z0 - Dp / 4 - 0.12, -0.34)); G.add(box(M.metal, W2 + 1.1, 0.1, Dp / 2 + 0.75, x0, fl + H + 0.42, z0 + Dp / 4 + 0.12, 0.34)); wall(G, M.plank, W2 - 0.5, 0.08, 0.95, x0, fl + 0.5, z0 - Dp / 2 + 0.65); for (const k of [0, 1, 2]) wall(G, M.plank, 1.3, 0.08, 0.36, x0, fl - 0.12 - k * 0.22, z0 + Dp / 2 + 0.35 + k * 0.33); };
    one(0, 0, 5.2, 3.6); one(-8.4, -2.2, 4.4, 3.4); one(8.4, -2.2, 4.4, 3.4); return { W2: 5.2, Dp: 3.6, hut: false, bare: true };
  },
  // Iron Bridge Shelter: a little screened wooden cabin with a sleeping loft and a porch, on Falling Branch in Etoniah Creek State Forest
  cabin(G, M, R) { const r = cabin(G, M, R, { W2: 5.2, Dp: 4.2, H: 2.6, mat: M.plank, roof: M.metal, windows: [-1.7, 1.7], chimney: false }); wall(G, M.plank, 5.2, 0.12, 1.7, 0, 0.47, 3.0); for (const s of [-1, 1]) G.add(box(M.plank, 0.15, 2.4, 0.15, s * 2.45, 1.65, 3.75)); G.add(box(M.metal, 5.9, 0.09, 2.1, 0, 2.98, 2.95, 0.14)); G.add((K) => win(K, 0, 3.35, 2.32, 0.8, 0.7, 0x8a7355)); return { ...r, hut: false, bare: true }; }
};

// what hikers leave lying about: food bags on mouse hangers, poles in the corner, boots airing, the register box, a broom, names cut in the boards
const CARVED = { lean: 0.105, smokies: 0.26, shenandoah: 0.23, newengland: 0.1, fontana: 0.13, bryant: 0.1, partnership: 0.16, penn: 0.1, quarry: 0.1 };
function furnish(K, R, style, W2, Dp, sh) {
  const fl = style === 'bryant' ? 1.03 : style === 'newengland' ? 0.6 : 0.56, zb = -Dp / 2 + (CARVED[style] || 0.1), log = ['lean', 'newengland', 'quarry', 'partnership'].includes(style), wx = style === 'quarry' ? 3.3 : 0;
  for (const s of wx ? [-wx, wx] : [0]) for (const o of [-1, 1]) { const w = 1.5, g = new THREE.PlaneGeometry(w, 0.75), u = g.attributes.uv, a = R() < 0.5 ? 0 : 0.5, b = R() < 0.5 ? 0 : 0.5; for (let i = 0; i < 4; i++) u.setXY(i, a + u.getX(i) * 0.5, b + u.getY(i) * 0.5); K.add('carve', g, 0xffffff, s + o * (wx ? 0.7 : 1.05), fl + 1.15, zb + (log ? 0.05 : 0.012)); }
  const beam = style === 'smokies' ? 2.5 : 2.35, zh = style === 'smokies' ? Dp / 2 + 0.4 : Dp / 2 - 0.35; [0xb8703a, 0x3f6f96, 0x7f8444].forEach((c, i) => { if (i && R() < 0.35) return; foodBag(K, c, (wx ? -wx : -W2 * 0.22) + i * 0.42, beam + 0.1, zh, 0.55 + R() * 0.2); });
  const X = wx ? wx + 1.2 : W2 / 2 - 0.42; poles(K, X - 0.1, fl, Dp / 2 - 0.35, 0.3); if (R() < 0.8) K.prop('broom', (wx ? -wx - 1.25 : -W2 / 2 + 0.36), fl, Dp / 2 - 0.4, 1.3, 0.95, 0, -0.08); if (R() < 0.55) K.prop('boots', X - 0.6, fl, Dp / 2 - 0.25, 0.4, 0.8, 0, 0, 0, 0xd8b48c); backpack(K, [0x3f6a4a, 0x8a3b2f, 0x35506a][Math.floor(R() * 3)], X - 1.0, fl + 0.12, Dp / 2 - 0.55, 0.3, -0.1);
  const rx = wx ? -wx + 1.42 : -W2 / 2 + (style === 'smokies' ? 0.32 : 0.2); K.box('metal', 0x5f7a5a, 0.1, 0.3, 0.34, rx, fl + 0.95, 0.2); K.box('cloth', 0xd8cfae, 0.05, 0.22, 0.17, rx + 0.07, fl + 0.97, 0.2, 0, 0.1);      // the register
  if (R() < 0.6) K.prop('lantern', wx ? -wx : 0.2, fl + 1.35, Dp / 2 - 0.3, 0.4, 0.9); if (R() < 0.5) K.prop('bucket', -W2 / 2 - 0.5, 0, Dp / 2 + 0.3, 1, 0.8); if (R() < 0.45) K.prop('axe', W2 / 2 + 0.45, 0.02, Dp / 2 + 0.2, 0, 1.1, 0, 0, 0.5);
  for (let i = 0; i < 14; i++) K.log(0x7d6850, 0.5 + R() * 0.25, 0.04 + R() * 0.035, mtx(W2 / 2 + 0.55 + (i % 5) * 0.03, 0.1 + Math.floor(i / 5) * 0.12, -0.7 + (i % 5) * 0.14, 0, 0, Math.PI / 2 + (R() - 0.5) * 0.1).premultiply(K.frame), 7);                                      // split wood along the side wall
}

export function buildShelter(scene, W, sh, dir = 1) {   // dir: -1 when hiking southbound
  const M = MAT, s = sh.m * D.MI;
  let sc = Math.min(Math.max(s, 6), D.TOTAL_M - 6);
  // a road crossing runs 9 m wide across the trail: slide the shelter along the trail until it clears the road and its own yard
  {
    const clear = 22;
    for (let pass = 0; pass < 3; pass++) for (const [tm] of LOG.towns) {
      const ts = tm * D.MI;
      if (Math.abs(sc - ts) < clear) sc = ts + (sc >= ts ? clear : -clear);
    }
    sc = Math.min(Math.max(sc, 6), D.TOTAL_M - 6);
  }
  const p = D.pathPos(sc, {}), a = D.pathPos(sc - 5, {}), b = D.pathPos(sc + 5, {});
  const L = Math.hypot(b.x - a.x, b.z - a.z) || 1, fx = (b.x - a.x) / L, fz = (b.z - a.z) / L;
  // put it on the flatter side of the trail
  const flat = (side) => { const x = p.x - fz * side * 12, z = p.z + fx * side * 12; return Math.abs(D.demNear(D.latOf(z), D.lonOf(x)) - p.y); };
  const side = flat(1) <= flat(-1) ? 1 : -1;
  const style = styleOf(sh), big = style === 'screen', wide = big || style === 'cabin' || style === 'rec';
  const off = (sh.off ? 15 : 9.5) + (big ? 3.5 : wide ? 1 : 0), nx = -fz * side, nz = fx * side;
  const cx = p.x + nx * off, cz = p.z + nz * off, wade = waterAt(cx, cz), y = Math.max(p.y + 0.05, wade.depth > 0 ? wade.y + 0.22 : -9);   // swamp camps are on islands a hand's breadth above the water
  const padR = big ? 15 : wide ? 13 : 12;      // room for a ring of tents
  const myPad = { x: cx, z: cz, y, r: padR }; pads.push(myPad); W.refresh([myPad]);

  const G = new THREE.Group(); G.position.set(cx, y, cz);
  G.rotation.y = Math.atan2(-nx, -nz);             // local +z faces the trail
  const R = rng(Math.round(sh.m * 10) + 5);
  const K = new Kit(Math.round(sh.m * 10) + 9), parts = [], P = { add: (f) => parts.push(f) }, { W2, Dp, hut } = STRUCTURES[style](P, M, R);
  const deep = (v) => (v.y < 0.4 ? 1 : 1 - 0.5 * smooth(Dp / 2 + 0.5, -Dp / 2 + 0.3, v.z) * (Math.abs(v.x) < W2 / 2 - 0.05 && v.z > -Dp / 2 && v.y < 4 ? 1 : 0));      // it is dark at the back of a lean-to
  K.shade = hut ? null : deep; for (const f of parts) f(K); if (!hut && style === 'lean') furnish(K, R, style, W2, Dp, sh); K.shade = null;
  const tx = -W2 / 2 - 1.9, tz = 2.4; K.prop('picnic', tx, 0, tz, Math.PI / 2, 0.86, 0, 0, 0, 0xcfc6bb); K.prop('lantern', tx + 0.3, 0.64, tz - 0.1, 0.6); K.prop('pot', tx - 0.35, 0.64, tz + 0.1, 0, 0.5);
  if (hut) { K.prop('bench', W2 / 2 - 1.3, 0, Dp / 2 + 0.9, 0, 1.1); K.prop('planter', -1.5, 0, Dp / 2 + 0.6, 0, 0.9); K.prop('barrel', -W2 / 2 + 0.6, 0, Dp / 2 + 0.75, 1, 0.9, 0, 0, 0, 0x7a8a94); }
  const hasPrivy = sh.k === 'rec' || SHELTER_PRIVY.has(sh.m);                    // only where the ATC inventory lists one
  if (hasPrivy) { const f = K.frame.clone(); K.frame.multiply(mtx(W2 / 2 + 1.6, -0.05, -2.6, 0, 0.3)); privy(K); K.frame.copy(f); }
  // where the food goes: a steel locker, cables between two tall posts, or a pole with hooks (bearstore.js)
  const store = bearStore(sh.m), bx = -W2 / 2 - 1.9, bz = -1.7;
  if (store === 'box') { const c = 0x4b5a45; for (const q of [-0.5, 0.5]) for (const r of [-0.2, 0.2]) K.box('metal', 0x2c322c, 0.05, 0.2, 0.05, bx + q, 0.1, bz + r); K.box('metal', c, 1.2, 0.72, 0.58, bx, 0.55, bz); K.box('metal', 0x5b6b54, 1.26, 0.04, 0.66, bx, 0.93, bz); for (const q of [-1, 1]) K.box('metal', 0x566650, 0.56, 0.64, 0.02, bx + q * 0.29, 0.55, bz + 0.3); K.box('metal', 0xb9bdb8, 0.16, 0.035, 0.03, bx, 0.6, bz + 0.325); K.box('metal', 0xd9b53a, 0.26, 0.14, 0.006, bx + 0.29, 0.72, bz + 0.313); }
  else if (store) {
    const cab = store === 'cables', tall = cab ? 4.6 : 3.7, L2 = cab ? 1.5 : 0; for (const q of cab ? [-1, 1] : [0]) { K.cyl('metal', 0x6d7470, 0.045, 0.055, tall, bx, tall / 2, bz + q * L2, 10); }
    if (cab) { K.cyl('metal', 0x9aa09c, 0.012, 0.012, 3, bx, tall - 0.12, bz, 5, Math.PI / 2); for (const q of [-0.7, 0.1, 0.8]) { K.cyl('metal', 0x9aa09c, 0.006, 0.006, tall - 1.1, bx + 0.05, tall / 2 + 0.4, bz + q, 4); } foodBag(K, 0xb5522e, bx, tall - 0.35, bz - 0.35, 0.5); foodBag(K, 0x3f6f96, bx, tall - 0.35, bz + 0.45, 0.6); }
    else { for (let i = 0; i < 4; i++) K.box('metal', 0x8b918d, i % 2 ? 0.04 : 0.62, 0.03, i % 2 ? 0.62 : 0.04, bx + (i === 0 ? 0.3 : i === 2 ? -0.3 : 0), tall - 0.1, bz + (i === 1 ? 0.3 : i === 3 ? -0.3 : 0)); foodBag(K, 0xb5522e, bx + 0.55, tall - 0.15, bz, 0.4); foodBag(K, 0x7f8444, bx, tall - 0.15, bz + 0.55, 0.45); }
  }
  K.build(mats(), G);
  const F = makeFire(), fire = F.group; fire.position.set(0.3, 0.02, Dp / 2 + 2.6); G.add(fire); const { flames, light } = F;
  scene.add(G);

  // trailside sign, facing the hiker
  const sp = D.pathPos(Math.min(D.TOTAL_M - 2, Math.max(2, sc - 7 * dir)), {});
  const post = new THREE.Group();
  const sx = sp.x + nx * 1.7, sz = sp.z + nz * 1.7;
  post.position.set(sx, groundH(sx, sz), sz);
  post.rotation.y = Math.atan2(-fx * dir, -fz * dir) - side * dir * 0.35;
  { const Q = new Kit(4); for (const q of [-0.45, 0.45]) Q.log(0x8b7355, 1.9, 0.055, mtx(q, 0.8, 0)); for (let i = 0; i < 3; i++) Q.board(0x7a5230, 1.34, 0.215, 0.045, mtx(0, 1.23 + i * 0.22, 0.075, Math.PI / 2)); Q.build(mats(), post); }
  const face = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 0.62), atmo(new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, map: sign([[sh.n, 46, 86], [`Mile ${sh.m.toFixed(1)}  ·  ${sh.e.toLocaleString()} ft`, 34, 150], [sh.off ? 'side trail →' : /^Partnership/.test(sh.n) ? 'Pizza delivery · call ahead' : 'Florida Trail', 30, 206]]), roughness: 0.8 }), 'sign'));
  face.position.set(0, 1.45, 0.104); post.add(face);
  scene.add(post);

  const world = (x, yy, z) => G.localToWorld(new THREE.Vector3(x, yy, z));
  G.updateMatrixWorld(true);
  return {
    data: sh, style, s: sc, G, post, fire, flames, light, hut, dims: { W2, Dp, off, r: padR },
    privy: hasPrivy ? () => ({ door: world(W2 / 2 + 1.6 + Math.sin(0.3) * 1.1, 0, -2.6 + Math.cos(0.3) * 1.1), box: world(W2 / 2 + 1.6, 0, -2.6) }) : null,
    views: {
      arrive: { at: world(0, 1.4, 0) },
      // enclosed buildings: sit beyond the fire and look back at the lit windows; lean-tos: look out from the bunk
      sleep: hut ? { eye: world(-1.7, 1.7, Dp / 2 + 5.4), at: world(0.3, 1.1, 0) }
        : style === 'quarry' ? { eye: world(-2.9, 1.8, 2.0), at: world(0.2, 0.5, Dp / 2 + 3) }
        : { eye: world(-0.9, 1.75, -0.55), at: world(0.6, 0.6, Dp / 2 + 3.2) },
      eat: { eye: world(tx - 0.2, 1.65, tz + 1.9), at: world(0.2, 0.9, 0.8) }
    },
    tick(t, night) {
      F.tick(t, this.lit);
    },
    dispose(sc_) {
      scene.remove(G, post);
      for (const r of [G, post]) r.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); face.material.map.dispose();
      const i = pads.findIndex((q) => q.x === cx && q.z === cz); if (i >= 0) { W.refresh(pads.splice(i, 1)); }   // keep the terrain mesh in step with groundH
    }
  };
}
