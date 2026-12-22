// Recognisable places along the Florida Trail, modelled from written descriptions and set at their real route miles.
import * as THREE from 'three';
import * as D from './data.js';
import { atmo } from './sky.js';
import { groundH, pads } from './world.js';
import { rng, noise2, smooth } from './util.js';
import { Kit, mats, win, doorway, house } from './build.js';

export const SITES = [
  { m: 0.012, kind: 'oasis', name: 'Oasis Visitor Center' },
  { m: 40.42, kind: 'nobles', name: 'Nobles homesite' },
  { m: 48.35, kind: 'chickee', name: 'Billie Swamp Safari chickees' },
  { m: 220.23, kind: 'lock', name: 'S-65A lock on the Kissimmee' },
  { m: 221.95, kind: 'kicco', name: 'KICCO ghost town' },
  { m: 442.14, kind: 'juniper', name: 'Juniper Springs' },
  { m: 446.4, kind: 'firstblaze', name: 'Ocala, where the trail began in 1966' },
  { m: 487.045, kind: 'lock', name: 'Buckman Lock' },
  { m: 589.4, kind: 'olustee', name: 'Olustee Battlefield' },
  { m: 626.6, kind: 'carillon', name: 'Stephen Foster carillon tower' },
  { m: 627.2, kind: 'gazebo', name: 'Stephen Foster river gazebo' },
  { m: 655.51, kind: 'bigcypress', name: 'Holton Creek champion cypress' },
  { m: 670.65, kind: 'bigoak', name: 'The Big Oak' },
  { m: 676.42, kind: 'ellaville', name: 'Ellaville and the Drew Bridge' },
  ...[744.98, 745.36, 745.77, 746.1, 746.44, 747.02, 747.33].map((m, i) => ({ m, kind: 'sink', name: ['Chocolate Sink', 'Hurry Up Sink', 'Vortex Sink', 'Watts Sink', 'Sunshine Sink', 'Dragon Sink', 'Kitchen Sink'][i] })),
  { m: 776.44, kind: 'landing', name: 'St. Marks River' },
  { m: 920.965, kind: 'spring', name: 'Devil’s Hole Spring' },
  { m: 1088.3, kind: 'beachsign', name: 'Gulf Islands National Seashore' },
  { m: 1103.1, kind: 'watertower', name: 'Pensacola Beach' },
  { m: 1110.35, kind: 'langdon', name: 'Battery Langdon' },
  { m: 1111.852, kind: 'pickens', span: 160, name: 'Fort Pickens' }
];
export const label = (lines, w, h, bg, fg) => {
  const c = document.createElement('canvas'); c.width = 768; c.height = Math.round(768 * h / w); const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); g.strokeStyle = fg; g.lineWidth = 7; g.strokeRect(13, 13, c.width - 26, c.height - 26); g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  lines.forEach((t, i) => { let s = Math.min(88, c.height / lines.length * 0.72); do g.font = `bold ${s--}px Georgia, serif`; while (g.measureText(t).width > 690 && s > 18); g.fillText(t, 384, c.height * (i + 1) / (lines.length + 1)); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), atmo(new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 }), 'sign')); m.userData.text = true; return m;
};
// a board on two posts beside the trail, read by whoever walks up the trail
function board(c, K, lines, x, z, o = {}) { const { w = 1.7, h = 0.95, y = 1.15, bg = '#5b3a20', fg = '#f4e6c4', yaw = Math.PI } = o, g = c.h(x, z); K.at(x, g, z, yaw); for (const s of [-1, 1]) K.box('plank', 0x6b4e33, 0.12, y + h + 0.1, 0.12, s * (w / 2 + 0.02), (y + h) / 2, -0.03); K.box('plank', 0x5b3a20, w, h, 0.06, 0, y + h / 2, 0); const L = label(lines, w - 0.06, h - 0.06, bg, fg); L.position.set(x + Math.sin(yaw) * 0.035, g + y + h / 2, z + Math.cos(yaw) * 0.035); L.rotation.y = yaw; c.G.add(L); return L; }
function chickee(K, x, y, z, w, d, yaw = 0) { K.at(x, y, z, yaw); for (const a of [-1, 0, 1]) for (const b of [-1, 1]) K.cyl('plank', 0x7a6650, 0.09, 0.11, 2.5, a * w / 2, 1.2, b * d / 2, 8); K.box('plank', 0x8f7a5c, w - 0.4, 0.12, d - 0.3, 0, 0.75, 0); K.gable('thatch', 0xffffff, w, d, d * 0.62, 0, 2.35, 0, 0.9); }
const flatRoof = (K, w, h, d, col, x = 0, z = 0) => { K.box('conc', col, w, h, d, x, h / 2, z); K.box('paint', 0xe7e2d3, w + 0.5, 0.35, d + 0.5, x, h + 0.1, z); };

const BUILD = {
  oasis(c, K) {                                                          // the Park Service visitor center on US 41, with its alligator boardwalk
    const y = c.flat(24, 2, 15, c.h(3, 1)); K.at(24, y, 2, -Math.PI / 2); flatRoof(K, 22, 3.6, 11, 0xd8c7a4); K.gable('rib', 0x6f7c74, 23, 12, 2.6, 0, 3.6, 0, 0.9, 'conc', 0xd8c7a4); for (const x of [-8, -5, 5, 8]) win(K, x, 1.9, 5.52, 1.6, 1.4); doorway(K, 0, 0.1, 5.52, 1.8, 2.3, 0x3f5a58, true); for (const x of [-10, -5, 0, 5, 10]) K.box('plank', 0x6b5a45, 0.22, 3, 0.22, x, 1.5, 8.2); K.box('rib', 0x6f7c74, 22.6, 0.12, 3.6, 0, 3.05, 7.0, 0, 0.08);
    board(c, K, ['FLORIDA TRAIL', 'Southern Terminus', 'Big Cypress National Preserve', 'Fort Pickens 1,112 mi →'], 2.4, 5, { w: 2.5, h: 1.5, yaw: Math.PI }); board(c, K, ['EXPECT TO GET WET', 'Water ankle to waist deep', 'Do not feed the alligators'], -2.6, 14, { w: 1.6, h: 0.9, bg: '#3f5a2c' });
    K.at(6, c.h(6, -8), -8, 0); K.cyl('metal', 0xd0d2d0, 0.05, 0.07, 9, 0, 4.5, 0, 8); K.box('cloth', 0xb22234, 1.6, 0.95, 0.02, 0.85, 8.4, 0); K.box('cloth', 0x2b3a67, 0.65, 0.5, 0.03, 0.38, 8.62, 0); },
  nobles(c, K) { const y = c.flat(15, 0, 6, c.h(9, 0)); for (const [x, z] of [[13, -3], [17, -3], [13, 3], [17, 3]]) { K.at(x, y, z, 0); K.box('conc', 0x9d988a, 0.6, 0.7, 0.6, 0, 0.3, 0); } K.at(18, y, 0, 0); K.box('brick', 0x8d5a45, 1.2, 2.2, 0.9, 0, 1.1, 0); board(c, K, ['NOBLES CAMP', 'Big Cypress National Preserve'], 3, 3, { w: 1.3, h: 0.7 }); },
  chickee(c, K) { const y = c.flat(20, 4, 13, c.h(9, 0)); chickee(K, 15, y, -3, 6, 4.4, 0.3); chickee(K, 24, y, 5, 7, 5, -0.4); chickee(K, 14, y, 10, 5, 4, 0.9); board(c, K, ['BILLIE SWAMP SAFARI', 'Big Cypress Seminole', 'Indian Reservation'], 8.6, -4, { w: 1.9, h: 0.9, bg: '#7a2b1d' }); },
  lock(c, K) {                                                           // a navigation lock: two concrete walls, steel gates and a control house
    const x0 = 9, y = c.h(3, 0) + 0.4; for (const s of [0, 1]) { K.at(x0 + s * 9.5, y, 0, 0); K.box('conc', 0xb3aea2, 1.6, 7, 34, 0, -3.1, 0); for (let z = -16; z <= 16; z += 2) K.cyl('metal', 0xd8b531, 0.03, 0.03, 1.1, 0, 0.9, z, 6); K.box('metal', 0xd8b531, 0.05, 0.05, 32, 0, 1.4, 0); K.box('metal', 0xd8b531, 0.05, 0.05, 32, 0, 0.95, 0); } for (const z of [-15, 15]) { K.at(x0 + 4.75, y, z, 0); K.box('metal', 0x5d6b70, 8.2, 6, 0.5, 0, -2.6, 0); } K.at(x0 + 13.5, y + 0.2, 6, -Math.PI / 2); K.box('conc', 0xd9d3c2, 4, 3, 4, 0, 1.5, 0); K.gable('rib', 0x54707a, 4.4, 4.4, 1.2, 0, 3, 0, 0.4); win(K, 0, 1.8, 2.02, 1.4, 1.1); },
  kicco(c, K) { K.at(5.5, c.h(5.5, 0) + 0.04, 0, 0); K.box('conc', 0xa9a294, 1.5, 0.14, 26, 0, 0, 0); board(c, K, ['KICCO', 'Kissimmee Island Cattle Company', 'a cow town, 1915 to the late 1920s'], 2.8, -5, { w: 2, h: 0.95 }); K.at(12, c.h(12, 6), 6, 0.3); for (const [x, z] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) K.box('conc', 0x9a9486, 0.5, 0.9, 0.5, x, 0.4, z); },
  juniper(c, K) {                                                        // the 1935 CCC mill house and its water wheel beside the emerald spring pool, walled in native stone under palms and live oaks
    for (const [x, z, r] of [[9, 0, 7], [9, -8, 6], [9, 8, 6], [18, 14, 9], [25, 0, 17], [34, 12, 9], [30, -14, 7]]) c.clear(x, z, r);
    const y = pool(c, 25, 0, 12, 5.0, false, true), wall = 0xb3a383; for (let i = 0; i < 46; i++) { const a = i / 46 * 6.283, r = 12.9; if (Math.abs(a - Math.PI) < 0.28) continue; K.at(25 + Math.cos(a) * r, y, Math.sin(a) * r, -a); K.box('stone', [wall, 0xa39577, 0xc0b294][i % 3], 0.55, 1.15, 1.95, 0, 0.15, 0); }
    const wood = 0x7b4229, mx = 25, mz = 17.6; K.at(mx, y, mz, Math.PI); K.box('stone', wall, 7.2, 2.4, 5.2, 0, 0.6, 0); K.box('plank', wood, 6.2, 2.9, 5, 0.5, 3.2, 0); K.box('stone', wall, 0.9, 5.4, 5.1, -3.1, 2.9, 0); K.gable('roof', 0x6b5d4c, 7.8, 5.8, 3.1, 0, 4.6, 0, 0.6, 'plank', wood); for (const x of [-1, 2]) win(K, x, 3.2, 2.52, 0.8, 1.0); const W = new THREE.Group(), KW = new Kit(4), ir = 0x23211f; for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; KW.box('metal', ir, 0.8, 0.05, 0.42, 0, Math.sin(a) * 2.0, Math.cos(a) * 2.0, 0, -a); if (i % 2) KW.box('metal', ir, 0.07, 2.0, 0.09, 0.36, Math.sin(a) * 1.0, Math.cos(a) * 1.0, 0, Math.PI / 2 - a); for (const e of [-0.38, 0.38]) KW.box('metal', ir, 0.05, 0.84, 0.3, e, Math.sin(a + 0.2) * 2.0, Math.cos(a + 0.2) * 2.0, 0, -a - 0.2); } KW.build(mats(), W); W.position.set(mx + 4.4, y + 1.5, mz); c.G.add(W); c.ticks.push((t) => { W.rotation.x = t * 0.5; });
    K.at(14.5, y + 1.0, 14, 0.75); K.box('plank', 0x6b5a45, 7, 0.14, 1.7, 0, 0, 0); for (const e of [-0.8, 0.8]) { K.box('plank', 0x4b4136, 7, 0.09, 0.09, 0, 1.0, e); for (const q of [-3.4, -1.1, 1.1, 3.4]) K.box('plank', 0x4b4136, 0.1, 1.05, 0.1, q, 0.5, e); }
    for (const [n, x, z, q] of [['liveoak', 38, -9, 0.95], ['sabal', 20.5, 18.5, 0.95], ['sabal', 33, 17, 1.1], ['sabal', 40, 3, 1], ['sabal', 14, -14, 1.05], ['liveoak', 28, -21, 0.9], ['sabal', 37, 9, 0.85], ['liveoak', 38, 25, 1], ['youngsabal', 18.5, 15.5, 1.1], ['youngsabal', 31.5, 14.6, 1.2], ['youngsabal', 13, -10, 1], ['youngsabal', 34, -13, 1.1]]) tree(c, n, x, z, q);
    board(c, K, ['JUNIPER SPRINGS', '72° all year · built by the CCC, 1930s'], 3, -6, { w: 2, h: 0.8 }); },
  firstblaze(c, K) { board(c, K, ['FLORIDA TRAIL', 'The first orange blaze was painted', 'in this forest in October 1966'], 2.4, 2, { w: 2.0, h: 1.0 }); },
  olustee(c, K) {                                                        // the 1912 monument: a stone tower, with cannon in the pines
    const x = 17, y = c.flat(x, 0, 9, c.h(8, 0)); K.at(x, y, 0, 0); K.box('stone', 0xb9b2a0, 4.4, 1.4, 4.4, 0, 0.7, 0); K.box('stone', 0xc2bba8, 3.4, 7.5, 3.4, 0, 5, 0); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]]) K.box('stone', 0xb9b2a0, 0.85, 0.9, 0.85, a * 1.5, 9.2, b * 1.5); K.box('stone', 0xb9b2a0, 3.9, 0.3, 3.9, 0, 8.6, 0);
    for (const [cx, cz, r] of [[9, -7, 0.5], [9, 7, -0.4], [12, 12, -0.7]]) { K.at(cx, c.h(cx, cz), cz, r - Math.PI / 2); K.cyl('metal', 0x2f3331, 0.1, 0.15, 1.9, 0, 0.95, 0.3, 12, Math.PI / 2 - 0.06); for (const s of [-0.62, 0.62]) { K.add('plank', new THREE.TorusGeometry(0.62, 0.045, 6, 20), 0x5d4a38, s, 0.66, 0, Math.PI / 2); for (let i = 0; i < 6; i++) K.box('plank', 0x5d4a38, 0.04, 1.2, 0.05, s, 0.66, 0, 0, i * 0.524); } K.box('plank', 0x5d4a38, 0.16, 0.16, 2.2, 0, 0.55, -0.9, 0, 0.36); }
    board(c, K, ['OLUSTEE BATTLEFIELD', 'February 20, 1864', 'Florida’s largest Civil War battle'], 3, -5, { w: 2.1, h: 1 }); },
  carillon(c, K) { const x = 60, y = c.h(x, 0) - 0.4; K.at(x, y, 0, -Math.PI / 2); K.box('brick', 0xa9694f, 11, 7, 11, 0, 3.5, 0); K.box('brick', 0xa9694f, 7.6, 44, 7.6, 0, 27, 0); for (let i = 0; i < 7; i++) win(K, 0, 9 + i * 5.2, 3.82, 1.3, 2.4); for (const s of [-1, 1]) for (const q of [-1, 1]) K.box('conc', 0xe6decb, 1.2, 8.4, 1.2, s * 3.2, 53, q * 3.2); K.box('conc', 0xe6decb, 8.4, 0.9, 8.4, 0, 57.4, 0); K.box('conc', 0xe6decb, 8.2, 0.7, 8.2, 0, 49.2, 0); K.cyl('metal', 0x6d8a78, 0.2, 4.2, 5.5, 0, 60.6, 0, 8); board(c, K, ['STEPHEN FOSTER', 'FOLK CULTURE CENTER', 'STATE PARK · White Springs'], 3, 0, { w: 2.1, h: 1 }); },
  gazebo(c, K) { const y = c.h(6.5, 0) + 0.2; K.at(6.5, y, 0, 0); K.cyl('plank', 0x9a8a72, 3, 3, 0.16, 0, 0.1, 0, 8); for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283 + 0.39; K.box('plank', 0xe6dfcd, 0.14, 2.5, 0.14, Math.sin(a) * 2.75, 1.4, Math.cos(a) * 2.75, a); if (i !== 6 && i !== 5) K.box('plank', 0xe6dfcd, 2.1, 0.08, 0.08, Math.sin(a + 0.39) * 2.55, 1.05, Math.cos(a + 0.39) * 2.55, a + 0.39); } K.cyl('roof', 0x6e5c4a, 0.1, 3.6, 1.7, 0, 3.45, 0, 8); },
  bigcypress(c, K) { tree(c, 'baldcypress', 7.5, 0, 1.9); board(c, K, ['CHAMPION BALD CYPRESS', 'among the largest in Florida'], 2.6, -2, { w: 1.4, h: 0.55 }); },
  bigoak(c, K) { tree(c, 'liveoak', 11, 0, 1.75); board(c, K, ['THE BIG OAK TRAIL', 'a live oak centuries old'], 2.6, -2, { w: 1.4, h: 0.55 }); },
  ellaville(c, K) {                                                      // the closed 1925 Hillman bridge and the river
    const y = c.h(3, 0); K.at(24, y + 0.6, 0, 0); K.box('conc', 0x8f8a7e, 5.6, 0.5, 60, 0, 0, 0); for (const s of [-2.8, 2.8]) { for (let z = -27; z < 27; z += 6) { K.box('metal', 0x7a4a34, 0.2, 5, 0.2, s, 2.7, z); K.box('metal', 0x7a4a34, 0.14, 7.6, 0.14, s, 2.7, z + 3, 0, (z / 6 % 2 ? 1 : -1) * 0.88); } K.box('metal', 0x7a4a34, 0.26, 0.26, 54, s, 5.2, 0); K.box('metal', 0x7a4a34, 0.2, 0.2, 54, s, 0.5, 0); } for (let z = -27; z <= 27; z += 6) K.box('metal', 0x7a4a34, 5.6, 0.18, 0.18, 0, 5.2, z); board(c, K, ['ELLAVILLE', 'a sawmill town of 1,000', 'founded 1861 by George F. Drew'], 2.8, -4, { w: 1.8, h: 0.9 }); },
  sink(c, K, site) { for (const [x, z, r] of [[6.5, 0, 4.5], [7, 6, 4], [7, -6, 4], [16, 0, 11]]) c.clear(x, z, r); ledges(c, K, 16, 0, 7.5, pool(c, 16, 0, 7.5, 3.4, true), 3.9); board(c, K, [site.name.toUpperCase()], 2.5, -3, { w: 1.1, h: 0.35 }); },
  spring(c, K) { for (const [x, z, r] of [[6, 0, 4.5], [13, 0, 10]]) c.clear(x, z, r); ledges(c, K, 13, 0, 7, pool(c, 13, 0, 7, 2.4), 0.8); board(c, K, ['DEVIL’S HOLE SPRING'], 2.4, -3, { w: 1.3, h: 0.35 }); },
  landing(c, K) { const z0 = -9; K.at(0.4, c.h(0, z0) + 0.1, z0 + 5, 0); for (let i = 0; i < 26; i++) K.box('plank', [0x8d8272, 0x9a8d7a][i % 2], 1.9, 0.06, 0.27, 0, 0, i * 0.29); board(c, K, ['ST. MARKS RIVER', 'No bridge. Hail a boat', 'or call the marina for a ride'], -2.4, z0 - 1, { w: 1.7, h: 0.95 }); },
  beachsign(c, K) { board(c, K, ['GULF ISLANDS', 'NATIONAL SEASHORE', 'Fort Pickens 24 mi →'], 3.5, 6, { w: 2.2, h: 1.1 }); },
  watertower(c, K) {                                                     // Pensacola Beach's water tower is painted like a beach ball
    const x = -90, y = c.h(x, 40); K.at(x, y, 40, 0); K.cyl('conc', 0xe7e6e0, 2.2, 3.4, 30, 0, 15, 0, 20); for (let i = 0; i < 8; i++) { const g = new THREE.SphereGeometry(9, 8, 20, i / 8 * Math.PI * 2, Math.PI / 4); K.add('paint', g, [0xf3f1ea, 0xd23b2e, 0xf3f1ea, 0xf0b52a, 0xf3f1ea, 0x2d63b4, 0xf3f1ea, 0x3b9a57][i], 0, 36, 0); } const shop = (sx, sz, col, w = 14) => { K.at(sx, c.h(sx, sz), sz, sx > 0 ? -Math.PI / 2 : Math.PI / 2); K.box('siding', col, w, 7.5, 9, 0, 3.9, 0); K.box('paint', 0xf5f2e8, w + 0.8, 0.4, 9.8, 0, 7.8, 0); for (const fx of [-w / 3, 0, w / 3]) { win(K, fx, 5.6, 4.52, 1.8, 1.5); win(K, fx, 2.0, 4.52, 1.9, 1.7); } }; shop(-34, 5, 0xf2c98f); shop(-34, 26, 0x9fd4d2, 18); shop(-34, -20, 0xf5a89a, 16); },
  langdon(c, K) { const x = -26, y = c.h(-10, 0); K.at(x, y - 1, 0, 0); K.box('conc', 0xb0aa9b, 17, 7.5, 60, 0, 3.2, 0); K.box('conc', 0xa39d8f, 24, 5, 44, 0, 2, 0); K.at(-17.4, y, 0, Math.PI / 2); K.box('paint', 0x14120f, 6, 5, 0.3, 0, 2.5, 0); K.box('conc', 0xc2bcab, 8, 1, 1.4, 0, 5.4, 0.3); board(c, K, ['BATTERY LANGDON', 'built 1917–1923 · two 12-inch guns'], -3, -3, { w: 1.9, h: 0.7 }); },
  pickens(c, K) {                                                        // the brick fort finished in 1834: a corner bastion, casemate arches, and the plaque where the trail ends
    const x = -26, y = c.h(-4, 0) - 0.15; c.flat(x - 10, 0, 30, y); const wallz = (z, w, h) => { K.box('brick', 0x9c5f48, 4, h, w, 0, h / 2, z); K.box('stone', 0xb9ac94, 4.5, 0.4, w, 0, h + 0.1, z); };
    K.at(x, y, 0, 0); wallz(0, 84, 7.2); for (let z = -38; z <= 38; z += 6.4) { if (Math.abs(z) < 3) continue; const a = new THREE.Shape(); a.moveTo(-1.5, 0); a.lineTo(-1.5, 2.2); a.absarc(0, 2.2, 1.5, Math.PI, 0, true); a.lineTo(1.5, 0); const g = new THREE.ShapeGeometry(a, 10); K.add('paint', g, 0x15100d, 2.03, 0.4, z, Math.PI / 2); K.box('brick', 0xb87a5e, 0.12, 0.35, 0.5, 2.06, 4.0, z); }
    K.box('paint', 0x120e0b, 0.3, 4.2, 3.6, 2.0, 2.1, 0); K.box('brick', 0xb87a5e, 0.7, 5.4, 0.8, 2.2, 2.7, -2.3); K.box('brick', 0xb87a5e, 0.7, 5.4, 0.8, 2.2, 2.7, 2.3); K.box('stone', 0xc9bda4, 0.9, 0.8, 5.6, 2.2, 5.3, 0); K.at(x - 4, y, 46, 0.78); K.box('brick', 0x9c5f48, 16, 7.2, 16, 0, 3.6, 0); K.at(x - 4, y, -46, 0.78); K.box('brick', 0x9c5f48, 16, 7.2, 16, 0, 3.6, 0);
    const L = board(c, K, ['FLORIDA NATIONAL SCENIC TRAIL', 'NORTHERN TERMINUS', 'Fort Pickens · Gulf Islands National Seashore', '← 1,112 miles from Big Cypress'], 0, 4.4, { w: 2.5, h: 1.35, y: 0.95, bg: '#4a2f1a' }); void L; K.at(-3.4, c.h(-3.4, 3), 3, -0.5); K.cyl('metal', 0x2c2f2e, 0.24, 0.42, 3.1, 0, 0.8, 0, 14, Math.PI / 2 - 0.05); K.box('stone', 0xb9ac94, 1.3, 0.45, 2.2, 0, 0.22, 0); K.at(3.2, c.h(3.2, 6), 6, 0); K.cyl('metal', 0xd0d2d0, 0.05, 0.08, 10, 0, 5, 0, 8); K.box('cloth', 0xb22234, 1.9, 1.1, 0.02, 1, 9.2, 0); K.box('cloth', 0x2b3a67, 0.8, 0.6, 0.03, 0.45, 9.45, 0); }
};
// a round spring or sinkhole: a bowl cut in the ground with still, clear water in the bottom
// shelves of pale limestone stepping up out of a pool, mossy on top, as at the Aucilla sinks
function ledges(c, K, x, z, r, wy, high) {
  const R = (a) => r * (1 + 0.13 * Math.sin(a * 3 + x) + 0.07 * Math.sin(a * 5 + z)), T = Math.max(1, Math.round(high / 0.62)); for (let t = 0; t < T; t++) for (let i = 0; i < 17; i++) { const a = i / 17 * 6.283 + t * 0.7 + c.R() * 0.2; if (c.R() < 0.16 + t * 0.03) continue; const q = R(a) * (0.99 + t * 0.055 + c.R() * 0.05), ic = new THREE.IcosahedronGeometry(1, 2), I = ic.attributes.position, sx = 0.9 + c.R() * 0.8, sz = 1.1 + c.R() * 0.8; for (let j = 0; j < I.count; j++) { const v = 0.74 + noise2(I.getX(j) * 2.6 + i * 3, I.getZ(j) * 2.6 + t * 7) * 0.6, y = I.getY(j); I.setXYZ(j, I.getX(j) * v * sx, Math.sign(y) * Math.pow(Math.abs(y), 0.45) * 0.42 * (0.85 + v * 0.2), I.getZ(j) * v * sz); } ic.computeVertexNormals(); K.frame.identity(); K.add('stone', ic, t === T - 1 ? 0x76805a : [0xb9b09a, 0xa29a86, 0x8f8a74, 0xc6bea9][c.R() * 4 | 0], x + Math.cos(a) * q, wy + 0.12 + t * 0.62, z + Math.sin(a) * q, -a); }
}
function pool(c, x, z, r, deep, dark, walled) {
  const wav = walled ? 0 : 1, [wx, wz] = c.world(x, z), y = c.h(x > 0 ? 4 : -4, z) - (dark ? 1 : 0.35), wy = y - (dark ? deep : 0.25), R = (a) => r * (1 + wav * (0.13 * Math.sin(a * 3 + x) + 0.07 * Math.sin(a * 5 + z))); let on = false;
  const pad = { x: wx, z: wz, y: 0, r: r + 1.5, shape(px, pz, h) { const dx = px - wx, dz = pz - wz, d = Math.hypot(dx, dz); if (d > r * 1.9) return h; const q = d / R(Math.atan2(dz, dx)); return q < 1 ? wy - deep * 1.1 * (1 - q * q) - 0.05 : wy - 0.05 + (h - wy) * smooth(1, dark ? 1.35 : 1.7, q); }, avoid(px, pz, m) { return Math.hypot(px - wx, pz - wz) < r + m; }, lake: true, wy, pool: (px, pz) => { const dx = px - wx, dz = pz - wz, d = Math.hypot(dx, dz); return d < r * 1.25 && d < R(Math.atan2(dz, dx)) * 1.06; } }; c.pad(pad); void on;
  const g = new THREE.CircleGeometry(r * 1.22, 48); g.rotateX(-Math.PI / 2); const n = g.attributes.position.count, aw = new Float32Array(n * 4), P = g.attributes.position; for (let i = 0; i < n; i++) { const q = Math.hypot(P.getX(i), P.getZ(i)) / r; aw[i * 4] = deep * 1.1 * Math.max(0.02, 1 - q * q) + 0.05; aw[i * 4 + 1] = dark ? 0.45 : 0; aw[i * 4 + 2] = dark ? 0.15 : 1; aw[i * 4 + 3] = 0.03; } g.setAttribute('aWat', new THREE.BufferAttribute(aw, 4)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3)); g.setAttribute('aOpn', new THREE.BufferAttribute(new Float32Array(n).fill(dark ? 0.2 : 0.5), 1));
  const m = new THREE.Mesh(g, c.W.M.water); m.position.set(x, wy, z); m.receiveShadow = true; c.G.add(m);
  const K = c.K; for (let i = 0; i < (walled ? 0 : dark ? 26 : 12); i++) { const a = i * 2.4 + x, q = R(a) * (0.98 + c.R() * 0.22), rx = x + Math.cos(a) * q, rz = z + Math.sin(a) * q, s = 0.5 + c.R() * (dark ? 1.6 : 0.8); const ic = new THREE.IcosahedronGeometry(1, 1), I = ic.attributes.position; for (let j = 0; j < I.count; j++) { const v = 0.8 + noise2(I.getX(j) * 3 + i, I.getZ(j) * 3 + I.getY(j)) * 0.5; I.setXYZ(j, I.getX(j) * v * s, I.getY(j) * v * s * 0.62, I.getZ(j) * v * s); } ic.computeVertexNormals(); K.frame.identity(); K.add('stone', ic, 0xb3ac98, rx, wy + 0.2 + c.R() * (dark ? deep * 0.6 : 0.2), rz, a); }
  return wy;
}
function tree(c, name, x, z, s) { const v = c.W.species[name].v[0], g = new THREE.Group(); for (const { geo, mat } of v.lods[0]) { const m = new THREE.InstancedMesh(never(geo), c.W.M[mat], 1); m.setMatrixAt(0, new THREE.Matrix4()); m.setColorAt(0, new THREE.Color(1, 1, 1)); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; g.add(m); } g.position.set(x, c.h(x, z) - 0.1, z); g.scale.setScalar(s); c.G.add(g); c.clear(x, z, 4 * s); }
function never(g) { const q = g.clone(); q.setAttribute('aLod', new THREE.BufferAttribute(new Float32Array(q.attributes.position.count * 2).map((_, i) => (i % 2 ? 9999 : 0)), 2)); return q; }

export function buildSite(scene, W, site) {
  const s = Math.min(Math.max(site.m * D.MI, 4), D.TOTAL_M);
  const p = D.pathPos(s, {}), a = D.pathPos(Math.max(0, s - 6), {}), b = D.pathPos(Math.min(D.TOTAL_M, s + 6), {});
  const L = Math.hypot(b.x - a.x, b.z - a.z) || 1, fx = (b.x - a.x) / L, fz = (b.z - a.z) / L;
  // local +z is up the trail, local +x is whichever side falls away (the group is mirrored to suit)
  const drop = (k) => D.demNear(D.latOf(p.z - fx * k * 60), D.lonOf(p.x + fz * k * 60));
  const side = site.m > 1084 ? 1 : drop(1) <= drop(-1) ? 1 : -1;       // on Santa Rosa Island +x is the Gulf
  const G = new THREE.Group(); G.position.set(p.x, 0, p.z); G.rotation.y = Math.atan2(fx, fz); G.scale.x = side;
  const toWorld = (x, z) => [p.x + fz * side * x + fx * z, p.z - fx * side * x + fz * z];
  const mine = [];
  const ctx = {
    G, s, W, M: W.M, rock: W.M.rock, ticks: [], R: rng(Math.round(site.m * 7) + 99), animals: [], glows: [],
    h: (x, z) => groundH(...toWorld(x, z)), gy: groundH, world: toWorld,
    // a point beside the real tread, `off` metres further up the trail
    trail: (off, lat) => {
      const q = D.pathPos(s + off, {}), r = D.pathPos(s + off + 3, {}), l = Math.hypot(r.x - q.x, r.z - q.z) || 1;
      const wx = q.x - (r.z - q.z) / l * lat - p.x, wz = q.z + (r.x - q.x) / l * lat - p.z;
      return [(wx * fz - wz * fx) * side, wx * fx + wz * fz];
    },
    // cut the ground away beyond local x0, to `depth` metres, for `half` metres either side of zc
    carve: (x0, zc, half, depth) => {
      const carve = (wx, wz) => {
        const dx = wx - p.x, dz = wz - p.z, x = (dx * fz - dz * fx) * side, z = dx * fx + dz * fz;
        if (x < x0 || x > 140 || Math.abs(z - zc) > half + 8) return 0;
        return depth * smooth(x0, x0 + 3.5, x) * (1 - smooth(80, 140, x)) * (1 - smooth(half - 6, half + 8, Math.abs(z - zc)));
      };
      const pad = { x: p.x, z: p.z, y: 0, r: -999, carve }; pads.push(pad); mine.push(pad);
    },
    cleanup: [],
    pad: (pad) => { pads.push(pad); mine.push(pad); },
    flat: (x, z, r, y) => { const [wx, wz] = toWorld(x, z); const pad = { x: wx, z: wz, y, r }; pads.push(pad); mine.push(pad); return y; },
    clear: (x, z, r) => { const [wx, wz] = toWorld(x, z); const pad = { x: wx, z: wz, y: 0, r, clear: true }; pads.push(pad); mine.push(pad); }
  };
  const K = (ctx.K = new Kit(Math.round(site.m * 10) + 3)); BUILD[site.kind](ctx, K, site); K.frame.identity(); K.build(mats(), G); G.traverse((o) => { if (o.isMesh && o.geometry.attributes.normal && !o.material.transparent) o.castShadow = o.receiveShadow = true; });
  G.traverse((o) => { if (o.userData.text) o.scale.x = side; });    // keep lettering readable when mirrored
  scene.add(G);
  if (mine.length) W.refresh(mine);
  return {
    site, s, G,
    tick(t, night) {
      for (const n of ctx.animals) if (n.userData.graze) n.rotation.x = 1.35 + Math.sin(t * 0.55 + n.userData.p) * 0.28; else n.rotation.x = Math.sin(t * 0.4 + n.userData.p) * 0.12;
      for (const m of ctx.glows) m.emissiveIntensity = night * 2;
      for (const f of ctx.ticks) f(t);
    },
    dispose() {
      for (const f of ctx.cleanup) { try { f(); } catch (e) {} }
      scene.remove(G); G.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      for (const q of mine) { const i = pads.indexOf(q); if (i >= 0) pads.splice(i, 1); }
      if (mine.length) W.refresh(mine);                 // the ground shape changed back: rebuild the terrain so it matches groundH
    }
  };
}
