// Bridges, boardwalks and puncheons, at the places the trail really has them (data/trail.json bridges: [from mile, to mile, kind, name]).
import * as THREE from 'three';
import * as D from './data.js';
import { groundH, pads } from './world.js';
import { Kit, mats } from './build.js';
import { rng } from './util.js';

const up = new THREE.Vector3(0, 1, 0);
export function makeBridges({ scene, getS }) {
  const live = new Map();
  { const half = { board: 0.51, foot: 0.75, susp: 0.62 }; D.addNarrow(D.META.bridges.filter((b) => half[b[2]]).map((b) => { const ov = b[2] === 'board' ? 0 : (b[1] - b[0]) * D.MI < 30 ? 8 : 2; return [b[0] * D.MI - ov, b[1] * D.MI + ov, half[b[2]]]; })); }
  function build(b) {
    const [m0, m1, kind, name] = b, s0 = m0 * D.MI, s1 = m1 * D.MI, K = new Kit(Math.round(m0 * 100)), R = rng(Math.round(m0 * 977)), G = new THREE.Group(), board = kind === 'board', step = board ? 1.6 : 2, pt = [];
    const ov = board ? 0 : s1 - s0 < 30 ? 8 : 2;                    // a short bridge reaches well past the mapped channel, which is never drawn to the metre
    for (let s = s0 - ov; s < s1 + ov + 0.01; s += step) { const p = D.pathPos(Math.min(D.TOTAL_M, Math.max(0, s)), {}); pt.push(new THREE.Vector3(p.x, p.y + (board ? 0.34 : 0.04), p.z)); }
    const o = pt[0].clone(); G.position.copy(o); for (const p of pt) p.sub(o);
    // lay a box along each stretch of the deck: side = metres to the right, y = above the deck
    const M = new THREE.Matrix4(), mk = (a, c, side, y) => { const f = c.clone().sub(a), L = f.length(); f.normalize(); const r = new THREE.Vector3().crossVectors(f, up).normalize(), u = new THREE.Vector3().crossVectors(r, f), q = a.clone().add(c).multiplyScalar(0.5).addScaledVector(r, side).addScaledVector(u, y); return [M.clone().makeBasis(r, u, f.clone().negate()).setPosition(q), L, r]; };
    const lay = (k, col, w, h, side, y, i, extra = 0.03) => { const [m, L] = mk(pt[i], pt[i + 1], side, y); K.frame.copy(m); K.box(k, col, w, h, L + extra, 0, 0, 0); };
    const down = (x, z, y0) => { const g = groundH(x + o.x, z + o.z) - o.y; return Math.max(0.3, y0 - Math.min(g, y0 - 0.4) + 0.6); };
    const post = (i, side, top, r, k, col) => { const [m, , rt] = mk(pt[i], pt[Math.min(pt.length - 1, i + 1)] === pt[i] ? pt[i - 1] : pt[Math.min(pt.length - 1, i + 1)], 0, 0), x = pt[i].x + rt.x * side, z = pt[i].z + rt.z * side, y = pt[i].y, d = over(x, z, y); K.frame.identity(); K.cyl(k, col, r, r * 1.1, d + top, x, y + top - (d + top) / 2, z, 8); };
    const over = (x, z, y) => { const n = pads.length; void n; let g = -1.5; try { g = D.demNear(D.latOf(z + o.z), D.lonOf(x + o.x)) - o.y; } catch (e) { /* off the map */ } return Math.max(1.2, y - g + 2.4); };
    void down; const N = pt.length - 1;
    if (kind === 'board') {
      for (let i = 0; i < N; i++) { const [m, L] = mk(pt[i], pt[i + 1], 0, -0.03), n = Math.round(L / 0.2); for (let j = 0; j < n; j++) { const q = m.clone().multiply(new THREE.Matrix4().makeTranslation((R() - 0.5) * 0.03, (R() - 0.5) * 0.008, -L / 2 + (j + 0.5) * L / n)).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2 + (R() - 0.5) * 0.03)); K.addM('plank', new THREE.BoxGeometry(L / n - 0.012, 0.045, 1.02), [0x8d8272, 0x9a8d7a, 0x7d7466][j % 3], q.premultiply(new THREE.Matrix4())); } for (const s of [-0.38, 0.38]) lay('plank', 0x6d6253, 0.1, 0.16, s, -0.13, i); if (i % 2 === 0) for (const s of [-0.42, 0.42]) { const [q] = mk(pt[i], pt[i + 1], s, -0.45); K.frame.copy(q); K.cyl('plank', 0x6d6253, 0.05, 0.05, 0.8, 0, 0, -L / 2, 6); } }
    } else if (kind === 'road') {
      const c = 3.75, w = 12.6;
      for (let i = 0; i < N; i++) { lay('conc', 0x9d9a92, w, 0.9, c, -0.49, i, 0.05); lay('asphalt', 0x8a8a8c, 7.1, 0.05, 5.4, 0.0, i, 0.35); for (const s of [c - w / 2 + 0.15, c + w / 2 - 0.15]) { lay('conc', 0xbab6ab, 0.26, 0.62, s, 0.3, i); lay('conc', 0xc6c2b6, 0.34, 0.12, s, 0.68, i); } lay('paint', 0xf2f0e8, 0.12, 0.012, 5.4 - 3.25, 0.034, i); lay('paint', 0xf2f0e8, 0.12, 0.012, 5.4 + 3.25, 0.034, i); lay('paint', 0xe0a624, 0.11, 0.012, 5.27, 0.034, i); if (i % 6 < 3) lay('paint', 0xe0a624, 0.11, 0.012, 5.53, 0.034, i); if (i % 8 === 4 && N > 8) for (const s of [-0.8, 2.4, 5.4, 8.6]) post(i, s, -0.8, 0.42, 'conc', 0x9a978e); }
    } else {
      const w = kind === 'foot' ? 1.5 : kind === 'susp' ? 1.25 : kind === 'i4' ? 4.4 : 2.9, steel = kind === 'rail', sus = kind === 'susp';
      if (sus) for (let i = 0; i <= N; i++) pt[i].y -= 0.55 * Math.sin(Math.PI * i / N);
      for (let i = 0; i < N; i++) {
        if (kind === 'i4') { lay('conc', 0xb8b4aa, w, 0.5, 0, -0.27, i, 0.05); lay('asphalt', 0x9a9995, w - 0.5, 0.02, 0, 0.0, i, 0.02); }
        else { const [m, L] = mk(pt[i], pt[i + 1], 0, -0.02), n = Math.round(L / 0.2); for (let j = 0; j < n; j++) K.addM('plank', new THREE.BoxGeometry(w, 0.045, L / n - 0.012), [0x94836b, 0x86765f, 0x9d8c74][(i + j) % 3], m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, -L / 2 + (j + 0.5) * L / n))); for (const s of [-w * 0.42, w * 0.42]) lay(steel ? 'metal' : 'plank', steel ? 0x5b4a3e : 0x6f614e, 0.14, steel ? 0.5 : 0.26, s, steel ? -0.3 : -0.17, i); }
        for (const s of [-w / 2, w / 2]) {
          if (sus) continue; const H = steel ? 2.6 : 1.1, col = steel ? 0x6b4a38 : kind === 'i4' ? 0x3f5f74 : 0x8a7a63, k = steel || kind === 'i4' ? 'metal' : 'plank';
          lay(k, col, 0.1, 0.09, s, H, i); lay(k, col, 0.05, 0.05, s, 0.55, i); { const [q, L] = mk(pt[i], pt[i + 1], s, H / 2); K.frame.copy(q); K.box(k, col, 0.1, H, 0.1, 0, 0, -L / 2); if (steel) { K.box(k, col, 0.07, Math.hypot(H, L), 0.07, 0, 0, 0, 0, (i % 2 ? 1 : -1) * Math.atan2(L, H)); } }
          if (kind === 'i4') for (let j = 0; j < 8; j++) { const [q, L] = mk(pt[i], pt[i + 1], s, 0.6); K.frame.copy(q); K.box(k, col, 0.03, 1.05, 0.03, 0, 0, -L / 2 + j * L / 8); }
        }
      }
      if (sus) {
        const T = 3.6; for (const [i, d] of [[0, 1], [N, -1]]) for (const s of [-0.75, 0.75]) { post(i, s, T, 0.13, 'plank', 0x6f5f4a); void d; } for (const [i] of [[0], [N]]) { const [q] = mk(pt[Math.min(i, N - 1)], pt[Math.min(i, N - 1) + 1], 0, 0); q.setPosition(pt[i].x, pt[i].y + T - 0.25, pt[i].z); K.frame.copy(q); K.box('plank', 0x6f5f4a, 1.8, 0.22, 0.18, 0, 0, 0); }
        const cab = (s, i) => { const t = i / N, a = pt[Math.min(i, N)], b2 = pt[Math.min(i + 1, N)] === a ? pt[N - 1] : pt[Math.min(i + 1, N)], f = b2.clone().sub(a).multiplyScalar(i === N ? -1 : 1), r = new THREE.Vector3().crossVectors(f, up).normalize(); return a.clone().addScaledVector(r, s * 0.72).setY(pt[0].y * (1 - t) + pt[N].y * t + 1.0 + (T - 1.0) * (2 * t - 1) ** 2); };
        for (const s of [-1, 1]) for (let i = 0; i < N; i++) { const a = cab(s, i), c = cab(s, i + 1), f = c.clone().sub(a), L = f.length(), q = new THREE.Matrix4().compose(a.clone().add(c).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(up, f.normalize()), new THREE.Vector3(1, 1, 1)); K.addM('metal', new THREE.CylinderGeometry(0.028, 0.028, L, 5), 0x7d8286, q); for (const u of [0, 0.5]) { const h = a.clone().lerp(c, u), y = pt[i].y * (1 - u) + pt[i + 1].y * u; K.frame.identity(); K.cyl('metal', 0x8a8f93, 0.012, 0.012, Math.max(0.05, h.y - y), h.x, (h.y + y) / 2, h.z, 4); } }
      }
      if (kind === 'i4') for (const i of [Math.round(N * 0.2), Math.round(N * 0.8)]) { for (const s of [-2.6, 2.6]) post(i, s, 8.5, 0.45, 'conc', 0xc4b48f); const mid = Math.round(N / 2); for (const s of [-2.45, 2.45]) for (const e of [mid, i < mid ? i + 4 : i - 4, i < mid ? 0 : N]) { const [q0, , rt] = mk(pt[i], pt[Math.min(N, i + 1)], 0, 0), a = pt[i].clone().addScaledVector(rt, s).add(new THREE.Vector3(0, 8, 0)), c = pt[e].clone().addScaledVector(rt, s * 0.9), f = c.clone().sub(a), L = f.length(); void q0; K.addM('metal', new THREE.CylinderGeometry(0.045, 0.045, L, 5), 0xd8d4c8, new THREE.Matrix4().compose(a.clone().add(c).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(up, f.normalize()), new THREE.Vector3(1, 1, 1))); } }
      if (!sus && kind !== 'i4') for (const i of [0, Math.round(N / 2), N]) for (const s of [-w * 0.4, w * 0.4]) post(i, s, -0.3, 0.14, steel ? 'conc' : 'plank', steel ? 0x8f8b80 : 0x6a5c49);
    }
    K.frame.identity(); K.build(mats(), G); G.traverse((q) => { if (q.isMesh) { q.castShadow = q.receiveShadow = true; } }); scene.add(G); void name; return G;
  }
  return {
    tick() { const s = getS(); for (const b of D.META.bridges) { const a = b[0] * D.MI - s, e = b[1] * D.MI - s, want = a < 420 && e > -420, G = live.get(b); if (want && !G) { live.set(b, build(b)); return; } if (!want && G) drop(b, G); } },
    all() { for (let i = 0; i < 6; i++) this.tick(); }, reset() { for (const [b, G] of [...live]) drop(b, G); }
  };
  function drop(b, G) { scene.remove(G); G.traverse((o) => o.geometry?.dispose()); live.delete(b); }
}
