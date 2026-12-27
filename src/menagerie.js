// The owner's animal mode: every animal you can become, how it stands, moves and sounds. Used for your own body (main.js) and for what other players see (others.js).
import * as THREE from 'three';
import * as B from './beast.js';
import { DOGS } from './dog.js';
import { small } from './small.js';
import { BIRDS, prepareBird, takeBird } from './birds.js';
/** true when this animal can come without a hitch; ask again every frame until then */
export const readyBeast = (kind) => !BIRDS.includes(kind) || prepareBird(kind);
import { SURF } from './surf.js';
import { gator, gatorLegs, armadillo, tortoise } from './fauna.js';

const wild = (o) => ({ snout: 1, size: 1, fluff: 1, ear: 'erect', nose: 0x1a1512, bare: true, ...o });
const COYOTE = wild({ body: 0x9a8468, chest: 0xd9cbb0, legs: 0xa98a60, head: 0x94795a, muzzle: 0xc9b797, ears: 0x8c6a48, tail: 0x7d6a54, size: 0.86, snout: 1.05, fluff: 0.95 }), FOX = wild({ body: 0xc0602a, chest: 0xf0e6d8, legs: 0x2a1f1a, head: 0xc4652e, muzzle: 0xf0e6d8, ears: 0x2a1f1a, tail: 0xc96a34, size: 0.6, snout: 0.95, fluff: 1.5 }), BOBCAT = wild({ cat: true, body: 0xa9835a, stripe: 0x5a4028, soft: 0.55, chest: 0xe8dcc4, legs: 0xa9835a, paws: 0xb89468, muzzle: 0xeee3cf, nose: 0xb87a6a, eye: 0xc2a83a, size: 1.9, fluff: 1.0 });
// h: eye height the camera looks over; far: how much further back the camera sits; poses it can hold (beside standing); snd: [recording, speed, loudness]
// alligators, armadillos and tortoises come from fauna.js; this gives them the same handles as the furry animals
function shellBeast(g, len) {
  const group = new THREE.Group(), body = new THREE.Group(); body.add(g); group.add(body); const u = g.userData.gator?.u, sh = g.userData.shell; let ph = 0, amp = 0.02, low = 0;
  return { group, body, info: { kind: 'shell' }, groundH: null, update(dt, st) {
    const v = st.speed || 0; ph += dt * (u ? 0.6 + v * 5.5 : v * 16); low += ((st.pose === 'lie' ? 1 : 0) - low) * Math.min(1, dt * 4);
    if (u) { gatorLegs(g, v, dt, this.swim); amp += ((st.wag ? 0.03 + st.wag * 0.08 : 0.02) + Math.min(0.1, v * 0.07) - amp) * Math.min(1, dt * 4); u.uPhs.value = ph; u.uAmp.value = amp; g.position.y = len * 0.035 * (1 - low) * Math.min(1, v * 2 + 0.3); g.rotation.x = -0.22 * (st.rear || 0) - 0.1 * (st.call || 0); g.rotation.y = (st.lookY || 0) * 0.12; if (st.call > 0.1) g.position.x = Math.sin(ph * 40) * 0.004; }
    else if (sh) { for (const [q, o] of sh.legs) q.rotation.x = Math.sin(ph + o) * 0.6 * Math.min(1, v * 3); sh.h.rotation.x = 0.35 * (st.graze || 0) - 0.3 * (st.rear || 0); sh.h.rotation.y = (st.lookY || 0) * 0.7; g.position.y = -0.03 * low; g.rotation.x = -0.35 * (st.rear || 0); }
  }, dispose() { group.removeFromParent(); } };
}
const W = {
  gator: { n: 'Alligator', e: '🐊', make: () => shellBeast(gator(3.1), 3), h: 0.62, far: 1.25, float: 0.315, poses: ['lie', 'rear'], snd: ['gator', 1, 1], howl: 5, say: { lie: ['☀️', 'Bask'], rear: ['🐊', 'Raise your head'] } }, babygator: { n: 'Young alligator', e: '🐊', make: () => shellBeast(gator(1.1), 1), h: 0.24, far: 0.7, float: 0.11, poses: ['lie', 'rear'], snd: ['gator', 1.9, 0.5], howl: 2.6, say: { lie: ['☀️', 'Bask'], rear: ['🐊', 'Raise your head'] } },
  panther: { n: 'Florida panther', e: '🐆', make: () => B.panther(), h: 0.85, far: 1.05, poses: ['sit', 'lie', 'eat'], snd: ['acat', 0.48, 1] }, hog: { n: 'Wild hog', e: '🐗', make: () => B.hog(), h: 0.75, far: 1, poses: ['lie', 'eat'], snd: ['asnort', 0.62, 1] }, piglet: { n: 'Piglet', e: '🐖', make: () => B.hog(true), h: 0.35, far: 0.7, poses: ['lie', 'eat'], snd: ['asnort', 1.35, 0.6] },
  bear: { n: 'Black bear', e: '🐻', make: () => B.bear(), h: 1.0, far: 1.25, poses: ['sit', 'lie', 'eat', 'rear'], snd: ['abear', 1, 1] }, cub: { n: 'Bear cub', e: '🧸', make: () => B.bear(true), h: 0.55, far: 0.85, poses: ['sit', 'lie', 'eat', 'rear'], snd: ['abear', 1.75, 0.55] },
  buck: { n: 'Buck', e: '🦌', make: () => B.deer(true), h: 1.35, far: 1.2, poses: ['lie', 'eat'], snd: ['asnort', 1.1, 0.9] }, doe: { n: 'Doe', e: '🦌', make: () => B.deer(false), h: 1.3, far: 1.15, poses: ['lie', 'eat'], snd: ['ableat', 1, 0.7] }, fawn: { n: 'Fawn', e: '🦌', make: () => B.deer(false, true), h: 0.8, far: 0.9, poses: ['lie', 'eat'], snd: ['ableat', 1.4, 0.5] },
  turkey: { n: 'Wild turkey', e: '🦃', make: () => B.turkey(), h: 0.7, far: 0.9, poses: ['eat'], snd: ['aturkey', 1, 0.85] },
  coyote: { n: 'Coyote', e: '🐺', make: () => B.pet('coyote', COYOTE), h: 0.75, far: 0.95, poses: ['sit', 'lie', 'eat'], snd: ['acoyote', 1, 0.9], howl: 3.4 }, fox: { n: 'Red fox', e: '🦊', make: () => B.pet('fox', FOX), h: 0.5, far: 0.8, poses: ['sit', 'lie', 'eat'], snd: ['afox', 1, 0.75] }, bobcat: { n: 'Bobcat', e: '🐆', make: () => B.pet('bobcat', BOBCAT), h: 0.6, far: 0.85, poses: ['sit', 'lie', 'eat'], snd: ['acat', 0.62, 0.8] },
  rabbit: { n: 'Cottontail rabbit', e: '🐇', make: () => B.rabbit(), h: 0.24, far: 0.55, poses: ['sit', 'lie', 'eat', 'rear'], snd: ['athump', 1, 0.9] }, 
  armadillo: { n: 'Armadillo', e: '🦔', make: () => shellBeast(armadillo(), 0.4), h: 0.26, far: 0.56, poses: ['lie', 'eat', 'rear'], snd: ['arustle', 0.9, 0.7] }, tortoise: { n: 'Gopher tortoise', e: '🐢', make: () => shellBeast(tortoise(), 0.3), h: 0.24, far: 0.52, poses: ['lie', 'eat'], snd: ['arustle', 0.75, 0.5] },
  squirrel: { n: 'Gray squirrel', e: '🐿️', make: () => B.squirrel(), h: 0.17, far: 0.46, poses: ['sit', 'lie', 'eat', 'rear'], snd: ['asquirrel', 1, 0.8] }
};
const cold = (kind, n, e, g, h, far, snd, o = {}) => { W[kind] = { n, e, g, make: () => small(kind), h, far, snd, ...o }; }, SN = { poses: ['lie', 'rear'], say: { lie: ['🌀', 'Coil up'], rear: ['🐍', 'Raise your head'], jump: ['⚡', 'Strike'], call: 'hiss' } }, FR = { poses: ['lie'], say: { lie: ['⬇️', 'Crouch low'], jump: ['⤴️', 'Hop'] } }, LZ = { poses: ['lie', 'rear'], say: { lie: ['☀️', 'Bask'], rear: ['💪', 'Push-ups'] } };
cold('rattler', 'Eastern diamondback', '🐍', 'snake', 0.22, 0.68, ['arattle', 0.92, 1], { ...SN, howl: 1.4 }); cold('cottonmouth', 'Cottonmouth', '🐍', 'snake', 0.18, 0.56, ['ahiss', 0.95, 0.9], SN); cold('ratsnake', 'Yellow ratsnake', '🐍', 'snake', 0.24, 0.72, ['ahiss', 0.9, 0.8], SN); cold('garter', 'Garter snake', '🐍', 'snake', 0.14, 0.48, ['ahiss', 1.3, 0.5], SN); cold('coral', 'Coral snake', '🐍', 'snake', 0.15, 0.5, ['ahiss', 1.2, 0.5], SN); cold('greensnake', 'Rough green snake', '🐍', 'snake', 0.12, 0.44, ['ahiss', 1.4, 0.4], SN);
cold('bullfrog', 'Bullfrog', '🐸', 'cold', 0.13, 0.36, ['abull', 1, 1], FR); cold('treefrog', 'Green treefrog', '🐸', 'cold', 0.09, 0.3, ['atfrog', 1, 0.8], { ...FR, howl: 1.2 }); cold('toad', 'Toad', '🐸', 'cold', 0.1, 0.3, ['atoad', 1, 0.7], { ...FR, howl: 2.6 });
cold('anole', 'Green anole', '🦎', 'cold', 0.07, 0.28, ['arustle', 1.35, 0.45], LZ); cold('fencelizard', 'Fence lizard', '🦎', 'cold', 0.09, 0.32, ['arustle', 1.1, 0.5], LZ); cold('skink', 'Blue-tailed skink', '🦎', 'cold', 0.08, 0.3, ['arustle', 1.25, 0.5], LZ); cold('redskink', 'Red-headed skink', '🦎', 'cold', 0.1, 0.34, ['arustle', 1, 0.55], LZ);
for (const [k, D] of Object.entries(DOGS)) W[k] = { n: `${D.name} (${D.desc})`, e: D.cat ? '🐈' : '🐕', make: () => B.pet(k, D), h: (D.cat ? 0.35 : 0.8) * D.size, far: D.cat ? 0.7 : 0.95, poses: ['sit', 'lie', 'eat'], snd: D.cat ? ['acat', k === 'midnight' ? 1.12 : 1, 0.6] : D.size < 0.92 ? ['asmalldog', 1, 0.7] : ['adog', 1, 0.9], pet: true };
// birds: they can fly (flight.js). h: where the camera looks; howl: how long the call lasts
const bird = (kind, n, e, h, far, snd, howl, o = {}) => { W[kind] = { n, e, g: 'bird', make: () => takeBird(kind), h, far, poses: ['sit', 'eat', 'rear'], snd, howl, say: { rear: ['🪽', 'Spread your wings'], sit: ['😌', 'Rest'] }, ...o }; };
bird('eagle', 'Bald eagle', '🦅', 0.62, 0.95, ['aeagle', 1, 0.8], 2); bird('golden', 'Golden eagle', '🦅', 0.62, 0.95, ['aeagle', 0.82, 0.75], 2.2); bird('redtail', 'Red-tailed hawk', '🦅', 0.46, 0.72, ['aredtail', 1, 0.8], 2.2); bird('peregrine', 'Peregrine falcon', '🦅', 0.38, 0.62, ['aperegrine', 1, 0.7], 2); bird('vulture', 'Turkey vulture', '🦅', 0.45, 0.85, ['ahiss', 0.8, 0.7], 1.5);
bird('barred', 'Barred owl', '🦉', 0.46, 0.7, ['barredowl', 1, 1], 4, { owl: 1 }); bird('greathorn', 'Great horned owl', '🦉', 0.5, 0.75, ['agreathorn', 1, 0.9], 3.4, { owl: 1 }); bird('barnowl', 'Barn owl', '🦉', 0.38, 0.62, ['abarnowl', 1, 0.6], 1.6, { owl: 1 });
bird('raven', 'Raven', '🐦‍⬛', 0.36, 0.66, ['raven', 1, 0.9], 2.4); bird('bluejay', 'Blue jay', '🐦', 0.16, 0.4, ['bluejay', 1, 0.8], 1.6); bird('cardinal', 'Cardinal', '🐦', 0.14, 0.38, ['acardinal', 1, 0.6], 2);
export const KINDS = W, POSES = ['stand', 'sit', 'lie', 'eat', 'rear', 'fly', 'soar', 'perch'], ACTS = ['call', 'shake', 'jump', 'wag'];

export class Critter {
  constructor(kind, look = '') { this.kind = W[kind] ? kind : 'bear'; this.k = W[this.kind]; this.beast = this.k.make(look); this.group = new THREE.Group(); this.group.add(this.beast.group); this.t = Math.random() * 9; this.a = {}; this.pose = 'stand'; this.h = this.k.h; this.scale = this.beast.group.scale.x; this.pitch = 0; this.beast.update(0.01, {}, 5); }
  act(name) { this.a[name] = name === 'call' ? this.k.howl || 1.5 : name === 'jump' ? 0.62 : name === 'wag' ? 3 : 0.9; }
  // place it: feet on the ground, body tilted with the slope
  put(x, z, yaw, ground) {
    const lift = this.beast.snake ? 0.004 : this.h < 0.15 ? 0.02 : this.k.float ?? this.h * 0.5, W = SURF.at?.(x, z), wy = W?.y, groundH = W && W.depth > lift + 0.03 ? (X, Z) => { const q = SURF.at(X, Z); return q.depth > lift ? Math.max(ground(X, Z), q.y - lift) : ground(X, Z); } : ground; this.beast.swim = groundH !== ground;
    this.beast.groundH = groundH; if (this.beast.bird) { this.pitch = 0; this.group.position.set(x, this.fly ? this.fly.y : groundH(x, z), z); this.group.rotation.set(0, yaw, 0, 'YXZ'); return; } const L = this.beast.snake ? 0.3 : Math.max(this.h < 0.3 ? 0.12 : 0.3, this.h * 0.45), fx = Math.sin(yaw) * L, fz = Math.cos(yaw) * L, to = Math.atan2(groundH(x - fx, z - fz) - groundH(x + fx, z + fz), 2 * L); this.pitch += (to - this.pitch) * 0.25; this.group.position.set(x, groundH(x, z), z); this.group.rotation.set(this.beast.snake ? 0 : this.pitch * (this.pose === 'rear' && this.h > 0.12 ? 0.2 : 1), yaw, 0, 'YXZ'); }
  update(dt, speed, camD, lookY = null) {
    this.t += dt; const a = this.a, b = this.beast, still = speed < 0.12, on = (n) => (a[n] || 0) > 0, p = still ? this.pose : 'stand'; for (const n in a) a[n] = Math.max(0, a[n] - dt);
    const bell = (n, d) => (on(n) ? Math.sin(Math.min(1, a[n] / d) * Math.PI) : 0), D = this.k.howl || 1.5;
    b.update(dt, { air: this.fly?.air, speed: speed / this.scale, pose: p === 'sit' || p === 'lie' ? p : 'stand', graze: p === 'eat' ? 0.95 : 0, rear: p === 'rear' ? 1 : 0, call: on('call') ? Math.min(1, bell('call', D) * 1.6) : 0, alert: on('call') ? 1 : 0.15, lookY: lookY ?? (this.beast.bird ? 0 : still ? Math.sin(this.t * 0.6) * 0.55 * (Math.sin(this.t * 0.19) > -0.2 ? 1 : 0) : 0), wag: on('wag') ? 1 : this.k.pet && speed > 0.2 ? 0.4 : 0.06, happy: on('wag') ? 1 : 0, jump: bell('jump', 0.62), strike: this.beast.snake ? bell('jump', 0.62) ** 3 : 0, tailUp: this.k.pet ? 0.3 : 0 }, camD);
    b.body.rotation.z = on('shake') ? Math.sin(this.t * 34) * 0.16 * bell('shake', 0.9) : 0; b.body.position.y = on('jump') && !b.snake ? bell('jump', 0.62) * (0.35 + this.h * 0.35) / this.scale : 0;
    if (b.tongue) b.tongue.visible = speed > 1.8 || p === 'sit' || p === 'lie';
  }
  dispose() { this.group.removeFromParent(); this.beast.dispose(); }
}
