// Big Shoals: a quarter mile of real whitewater on the Suwannee. Limestone ledges, tea-brown water and tan foam that runs downstream,
// laid along the river's true course (traced from USGS aerials).
import * as THREE from 'three';
import * as D from './data.js';
import { atmo } from './sky.js';
import { Kit, mats } from './build.js';
import { SHOALS } from './ponds.js';
import { rng, noise2 } from './util.js';

const LA = 30.337296, LO = -82.684553, LINE = SHOALS.line.slice(1, -1), HALF = 19.5;       // metres east and south of that point, upstream to downstream
const LEDGE = [38, 74, 101, 132, 170, 214, 262, 301];                                             // where the river steps down, metres along
export function buildShoals(scene, waterAt) {
  const C = LINE.map(([e, s]) => new THREE.Vector3((LO - D.frame.lon0) * D.frame.kx + e, 0, (D.frame.lat0 - LA) * D.frame.kz + s)), crv = new THREE.CatmullRomCurve3(C), L = crv.getLength(), NU = Math.round(L / 1.6), NV = 24, P = [], U = [], I = [], G = new THREE.Group(), mid = crv.getPointAt(0.5), wy = 0, lev = []; G.position.set(mid.x, wy, mid.z);
  { let last = null; for (let i = 0; i <= NU; i++) { const q = crv.getPointAt(i / NU), w = waterAt(q.x, q.z); if (w.sd < -2 && w.depth > 0.1) last = w.y; lev.push(last); } const f = lev.find((y) => y !== null) ?? D.eleAt(616.95 * D.MI) - 6; for (let i = 0; i <= NU; i++) lev[i] ??= f; for (let k = 0; k < 6; k++) for (let i = 1; i < NU; i++) lev[i] = (lev[i - 1] + lev[i] * 2 + lev[i + 1]) / 4; }      // the river drops as it goes
  const led = (u, v) => LEDGE.reduce((a, l, i) => { const d = u - l - (noise2(v * 0.16 + i * 9, i) - 0.5) * 17; return a + (d > 0 ? Math.exp(-d / 9) : Math.exp(d / 0.9)) * (0.55 + 0.6 * noise2(v * 0.3 + i * 5, 3)); }, 0), pt = new THREE.Vector3(), tg = new THREE.Vector3();
  for (let i = 0; i <= NU; i++) { crv.getPointAt(i / NU, pt); crv.getTangentAt(i / NU, tg); for (let j = 0; j <= NV; j++) { const v = (j / NV * 2 - 1) * HALF, u = i / NU * L, x = pt.x + tg.z * v, z = pt.z - tg.x * v, f = Math.min(1, led(u, v)), end = Math.min(1, i / 14, (NU - i) / 14); P.push(x - mid.x, lev[i] + 0.05 + 0.16 * f * end, z - mid.z); U.push(u, v, f * end, Math.abs(v) / HALF); } }
  for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const a = i * (NV + 1) + j, b = a + NV + 1; I.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute(U, 4)); g.setIndex(I); g.computeVertexNormals(); { const n = g.attributes.normal.array; if (n[1] < 0) { for (let i = 0; i < I.length; i += 3) { const t = I[i]; I[i] = I[i + 1]; I[i + 1] = t; } g.setIndex(I); g.computeVertexNormals(); } }
  const m = atmo(new THREE.MeshStandardMaterial({ roughness: 0.4, transparent: true, depthWrite: false }), 'shoals', (sh) => {
    sh.vertexShader = 'attribute vec4 aS; varying vec4 vS;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vS = aS; transformed.y += (sin(aS.x*1.9 - uTime*5.0 + aS.y)*0.5 + sin(aS.x*0.8 - uTime*3.1 - aS.y*1.7)*0.5)*(0.02 + 0.07*aS.z);');
    if (!/uniform float uTime/.test(sh.vertexShader)) sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader;
    sh.fragmentShader = 'varying vec4 vS;\n' + sh.fragmentShader.replace('#include <color_fragment>', `
      { vec2 f = vec2(vS.x - uTime*2.6, vS.y); float n = cs_n(f*vec2(0.55,1.5))*0.55 + cs_n(f*vec2(1.6,4.2) + 7.0)*0.45, n2 = cs_n(vec2(vS.x*0.9 - uTime*4.2, vS.y*2.6));
        float w = smoothstep(0.72 - vS.z*0.60, 0.92 - vS.z*0.50, n*0.7 + n2*0.3), streak = smoothstep(0.6, 0.95, cs_n(f*vec2(0.30,1.5)+3.0))*smoothstep(0.45,0.75,cs_n(f*vec2(1.3,2.2)))*0.30, a = max(w*(0.12+0.88*vS.z), streak)*(1.0 - smoothstep(0.86, 1.0, vS.w));
        diffuseColor.rgb = mix(vec3(0.20,0.115,0.045), vec3(0.60,0.50,0.36), smoothstep(0.35, 0.95, w*0.75 + n2*0.35)); a *= 0.12 + 0.88*smoothstep(0.34, 0.62, cs_n(f*vec2(4.5,8.0))*0.55 + cs_n(f*vec2(13.0,19.0)+5.0)*0.45); diffuseColor.rgb *= 0.72 + 0.4*cs_n(f*vec2(9.0,14.0)); diffuseColor.a = clamp(a, 0.0, 0.92); if (diffuseColor.a < 0.02) discard; }`);
  });
  const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 3; mesh.receiveShadow = true; G.add(mesh);
  const K = new Kit(617), R = rng(617); for (const l of LEDGE) for (let k = 0; k < 9; k++) {                                // the shelves themselves, dark and wet, breaking the surface
    const v = (R() * 2 - 1) * HALF * 0.98, u = l - 1.5 + (R() - 0.5) * 9, t = Math.min(0.999, Math.max(0, u / L)); crv.getPointAt(t, pt); crv.getTangentAt(t, tg); const s = 0.7 + R() * 1.9, ic = new THREE.IcosahedronGeometry(1, 1), q = ic.attributes.position; for (let j = 0; j < q.count; j++) { const n = 0.75 + noise2(q.getX(j) * 2 + k, q.getZ(j) * 2 + q.getY(j) + l) * 0.55; q.setXYZ(j, q.getX(j) * n * s * 1.35, q.getY(j) * n * s * 0.3, q.getZ(j) * n * s); } ic.computeVertexNormals();
    K.frame.identity(); K.add('stone', ic, [0x6d6353, 0x857a66, 0x9a907b][R() * 3 | 0], pt.x + tg.z * v - mid.x, lev[Math.round(t * NU)] - 0.05 + R() * 0.24, pt.z - tg.x * v - mid.z, R() * 6);
  }
  K.frame.identity(); K.build(mats(), G); scene.add(G);
  return { G, s: 616.95 * D.MI, dispose() { scene.remove(G); G.traverse((o) => o.geometry?.dispose()); m.dispose(); } };
}
