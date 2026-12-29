// A schematic map of the whole trail: the route, the part you have walked, towns, shelters and where you are now.
import * as D from './data.js';
import { mapZoom, labeller } from './mapzoom.js';
import { COAST, LAKE } from './florida.js';

let cache = null;
function route() {
  if (cache) return cache;
  const n = 700, pts = [];
  let minLat = 99, maxLat = -99, minLon = 99, maxLon = -99;
  for (let i = 0; i <= n; i++) {
    const s = D.TOTAL_M * i / n, lat = D.latAt(s), lon = D.lonAt(s);
    pts.push([s, lat, lon]);
    minLat = Math.min(minLat, lat); maxLat = Math.max(maxLat, lat); minLon = Math.min(minLon, lon); maxLon = Math.max(maxLon, lon);
  }
  return (cache = { pts, minLat, maxLat, minLon, maxLon });
}

const LABELS = [[20, 'Big Cypress', -1], [118, 'Okeechobee', -1], [205, 'Kissimmee Prairie', -1], [286, 'Three Lakes', -1], [381, 'Orlando area', -1], [442, 'Ocala', -1], [525, 'Gold Head', -1], [589, 'Osceola', 1], [655, 'Suwannee', 0], [745, 'Aucilla', 2], [788, 'St. Marks', 3], [824, 'Bradwell Bay', 4], [915, 'Econfina', 0], [1000, 'Eglin', 0]];
// Puts the map in the page with zooming (mapzoom.js): tap, pinch, wheel, drag and the buttons beside it.
export const openTrailMap = (cv, data) => mapZoom(cv, (v) => drawTrailMap(cv, data, v));

export function drawTrailMap(cv, { s, dirN, shelters, towns, landmarks, states, startS, walked = [], section, metric, marks = [] }, v = { z: 1, x: 0, y: 0 }) {
  const dpr = Math.min(2, window.devicePixelRatio || 1), B = { w: -87.7, e: -79.95, n: 31.12, s: 25.02 }, R = route(), kx = Math.cos(28.3 * Math.PI / 180);
  const W = Math.min((cv.closest('.modal')?.clientWidth || 436) - 36, 620, window.innerHeight * 0.62 * (B.e - B.w) * kx / (B.n - B.s)), scale = W / ((B.e - B.w) * kx), H = Math.round((B.n - B.s) * scale);
  const Z = v.z, cw = Math.round(W * dpr), ch = Math.round(H * dpr); if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; } cv.style.width = W + 'px'; cv.style.height = H + 'px'; cv.style.borderRadius = '10px';
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  const X = (lon) => (lon - B.w) * kx * scale * Z - v.x, Y = (lat) => (B.n - lat) * scale * Z - v.y;
  const at = (m) => { const q = m * D.MI; return [X(D.lonAt(q)), Y(D.latAt(q))]; }, shape = (r) => { g.beginPath(); r.forEach(([lo, la], i) => (i ? g.lineTo(X(lo), Y(la)) : g.moveTo(X(lo), Y(la)))); g.closePath(); };
  g.fillStyle = '#16303c'; g.fillRect(0, 0, W, H); g.lineJoin = 'round';
  for (const r of COAST) { shape(r); g.strokeStyle = 'rgba(120,190,205,.16)'; g.lineWidth = 9; g.stroke(); g.fillStyle = '#2c4630'; g.fill(); g.strokeStyle = 'rgba(226,214,170,.55)'; g.lineWidth = 1; g.stroke(); }
  if (LAKE.length) { shape(LAKE); g.fillStyle = '#1d4252'; g.fill(); }
  g.lineJoin = g.lineCap = 'round';
  // close up: pixels per mile, bigger signs, and which names there is room for
  const ppm = scale * Z / 69, big = Math.min(2.6, 1 + Math.log2(Z) * 0.32), close = Z > 1.6, seen = (x, y, m = 12) => x > -m && y > -m && x < W + m && y < H + m, L = labeller(g, W, H);
  const line = (a, b, col, w) => {
    // the real bends are drawn in only where the map is looking
    g.beginPath(); let pen = false; const P = R.pts, edge = 30 + 4 * ppm, put = (q) => { const x = X(D.lonAt(q)), y = Y(D.latAt(q)); pen ? g.lineTo(x, y) : g.moveTo(x, y); pen = true; };
    for (let i = 0; i + 1 < P.length; i++) {
      const q0 = Math.max(a, P[i][0]), q1 = Math.min(b, P[i + 1][0]); if (q1 <= q0) continue;
      const x0 = X(P[i][2]), y0 = Y(P[i][1]), x1 = X(P[i + 1][2]), y1 = Y(P[i + 1][1]);
      if (Math.max(x0, x1) < -edge || Math.max(y0, y1) < -edge || Math.min(x0, x1) > W + edge || Math.min(y0, y1) > H + edge) { pen = false; continue; }
      const n = Math.min(160, Math.ceil((q1 - q0) / D.MI * ppm / 3)) || 1; if (!pen) put(q0); for (let k = 1; k <= n; k++) put(q0 + (q1 - q0) * k / n);
    }
    g.strokeStyle = col; g.lineWidth = w; g.stroke();
  };
  line(0, D.TOTAL_M, 'rgba(240,232,200,.35)', 4);
  if (section) line(section[0] * D.MI, section[1] * D.MI, 'rgba(255,210,122,.8)', 6);      // a section hike: the stretch you are out to walk
  const lo = Math.min(startS, s), hi = Math.max(startS, s);
  g.fillStyle = 'rgba(240,232,200,.4)';
  for (const h of shelters) { const [x, y] = at(h.m), w = close ? 1.6 * big : 1.4; if (seen(x, y)) g.fillRect(x - (close ? w / 2 : 0.6), y - (close ? w / 2 : 0.6), w, w); }
  g.fillStyle = '#9fd0ff';
  for (const t of towns) { const [x, y] = at(t.m); g.beginPath(); if (!seen(x, y)) continue; g.arc(x, y, 1.7 * big, 0, 7); g.fill(); }
  for (const [a, b] of walked) line(Math.min(a, b) * D.MI, Math.max(a, b) * D.MI, '#8fe08a', 4);
  line(lo, hi, '#8fe08a', 4);
  for (const [m] of landmarks) { const [x, y] = at(m); g.fillStyle = '#e8b45a'; g.beginPath(); g.moveTo(x, y - 4 * big); g.lineTo(x - 3 * big, y + 2 * big); g.lineTo(x + 3 * big, y + 2 * big); g.fill(); }
  g.font = '10.5px sans-serif'; g.fillStyle = 'rgba(244,238,214,.86)'; g.strokeStyle = 'rgba(12,24,20,.7)'; g.lineWidth = 2.5;
  const label = (t, x, y) => { g.strokeText(t, x, y); g.fillText(t, x, y); };
  if (!close) for (const [m, t, side] of LABELS) { const [x, y] = at(m); if (W < 360 && side === 4) continue; if (side === 1 || side === -1) { g.textAlign = side > 0 ? 'left' : 'right'; label(t, x + side * 9, y + 4); } else { g.textAlign = 'center'; label(t, x, side ? y + 6 + (side - 1) * 12 : y - 9); } }
  const [sx, sy] = at(0), [ex, ey] = at(D.META.total);
  g.font = 'bold 11px sans-serif'; g.fillStyle = '#f4efdc'; g.textAlign = 'left';
  if (!close) label('Oasis', sx + 8, sy + 10); if (!close) label('Fort Pickens', Math.max(4, ex - 6), ey + 18);
  if (close) {
    const [ux, uy] = [X(D.lonAt(s)), Y(D.latAt(s))]; L.block(ux, uy, 11); L.keep(0, H - 196, 52, H);      // you, and the buttons
    L.put('You are here', ux, uy, { size: 12, bold: true, color: '#fff', gap: 16, any: true });
    for (const q of marks) if (q.kind === 'real' || q.mate) { const x = X(D.lonAt(q.s)), y = Y(D.latAt(q.s)), by = Math.hypot(x - ux, y - uy) < 26; L.put(q.name, x, by ? uy + 26 : y, { size: 12, bold: true, color: q.kind === 'real' ? '#4fc3ff' : '#ffd27a', gap: by ? 4 : 11, any: true });      // beside you: the name goes under your own dot, not behind it
      if (seen(x, y)) L.block(x, y, 7); }
    for (const [m, name] of landmarks) L.put(name, ...at(m), { size: 12, bold: true, color: '#ffd793', gap: 5 + 3 * big });
    if (ppm > 2.5) for (const q of towns) L.put(q.name.replace(/ \(.*/, ''), ...at(q.m), { color: '#bfe0ff', gap: 5 + 2 * big });
    if (ppm > 7) for (const h of shelters) L.put(h.n, ...at(h.m), { size: 10.5, color: 'rgba(240,232,200,.92)' });
    // mile (or km) marks as far apart as reads well
    const u = metric ? 1 / 1.609344 : 1, every = [1, 2, 5, 10, 25, 50, 100, 250, 500].find((q) => q * u * ppm > 62) || 500;
    for (let q = every; q * u < D.META.total; q += every) { const [x, y] = at(q * u); if (!seen(x, y)) continue; g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, 1.5, 0, 7); g.fill(); L.put(`${q.toLocaleString('en-US')} ${metric ? 'km' : 'mi'}`, x, y, { size: 10, color: 'rgba(255,255,255,.72)' }); }
  }
  // real hikers you follow (blue) and players (green, gold for your group; a gold ring = where a friend who is not on now stopped)
  marks.filter((q) => q.kind === 'player' && !q.mate).forEach((q) => { const [x, y] = [X(D.lonAt(q.s)), Y(D.latAt(q.s))]; g.fillStyle = 'rgba(160,240,170,.9)'; g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); });
  marks.filter((q) => q.kind === 'real' || q.mate).forEach((q) => { const [x, y] = [X(D.lonAt(q.s)), Y(D.latAt(q.s))], c = q.kind === 'real' ? '#4fc3ff' : '#ffd27a'; g.fillStyle = q.away ? '#0c1a22' : c; g.strokeStyle = q.away ? c : '#0c1a22'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, q.away ? 4.5 : 5.5, 0, 7); g.fill(); g.stroke(); g.fillStyle = c; g.strokeStyle = '#0c1a22'; if (close) return; g.textAlign = x > W * 0.6 ? 'right' : 'left'; g.font = 'bold 12px sans-serif'; g.lineWidth = 3; g.strokeText(q.name, x + (x > W * 0.6 ? -10 : 10), y + 4); g.fillText(q.name, x + (x > W * 0.6 ? -10 : 10), y + 4); });
  // you are here
  const [px, py] = [X(D.lonAt(s)), Y(D.latAt(s))];
  g.fillStyle = 'rgba(255,90,60,.28)'; g.beginPath(); g.arc(px, py, 12, 0, 7); g.fill();
  g.fillStyle = '#ff5a3c'; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(px, py, 5.5, 0, 7); g.fill(); g.stroke();
  if (!close) { g.textAlign = px > W * 0.6 ? 'right' : 'left'; g.fillStyle = '#fff'; g.font = 'bold 12px sans-serif';
    g.fillText('You are here', px + (px > W * 0.6 ? -12 : 12), py - 10); }
  return { W, H, max: Math.max(8, 60 / (scale / 69)), near: Math.max(6, 9 / (scale / 69)), me: [(px + v.x) / Z, (py + v.y) / Z] };
}
