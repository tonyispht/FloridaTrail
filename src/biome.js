// Which kind of country the trail is in: Florida's land cover map, read under the hiker's feet.
import * as D from './data.js';
const NICE = { none: 'Woods', cypress: 'Cypress strand', swamp: 'Hardwood swamp', marsh: 'Sawgrass marsh', wetprairie: 'Wet prairie', wetflat: 'Wet flatwoods', flatwoods: 'Pine flatwoods', dryprairie: 'Dry prairie', sandhill: 'Longleaf sandhill', scrub: 'Sand pine scrub', hammock: 'Oak and palm hammock', dune: 'Beach dunes', saltmarsh: 'Salt marsh', water: 'Open water', pasture: 'Cattle pasture', urban: 'Town', plantation: 'Pine plantation', shrubwet: 'Titi thicket', mangrove: 'Mangroves' };
export const BIOME_NAME = NICE, OPEN = new Set(['marsh', 'wetprairie', 'dryprairie', 'dune', 'saltmarsh', 'water', 'pasture', 'urban']), WET = new Set(['cypress', 'swamp', 'marsh', 'wetprairie', 'shrubwet', 'mangrove', 'saltmarsh']);
let memo = -1, val = 'flatwoods';
export function biomeAt(mi) {                 // the commonest habitat within about 40 m of the tread here
  const k = Math.round(mi * D.MI / 25); if (k === memo) return val; memo = k; const n = {}; let best = 0;
  for (let u = -40; u <= 40; u += 20) for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const s = Math.min(D.TOTAL_M, Math.max(0, k * 25 + u)), h = D.HNAME[D.habAt(D.latAt(s) + a * 0.0003, D.lonAt(s) + b * 0.00034)]; if (h === 'water') continue; n[h] = (n[h] || 0) + (a || b ? 1 : 1.5); if (n[h] > best) { best = n[h]; val = h; } }
  return val;
}
export const isBald = () => false, rockiness = () => 0;
