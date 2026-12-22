// A schematic map of the whole trail: the route, the part you have walked, towns, shelters and where you are now.
import * as D from './data.js';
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
export function drawTrailMap(cv, { s, dirN, shelters, towns, landmarks, states, startS, marks = [] }) {
  const dpr = Math.min(2, window.devicePixelRatio || 1), B = { w: -87.7, e: -79.95, n: 31.12, s: 25.02 }, R = route(), kx = Math.cos(28.3 * Math.PI / 180);
  const W = Math.min(cv.parentElement ? cv.parentElement.clientWidth - 36 : 400, 620, window.innerHeight * 0.62 * (B.e - B.w) * kx / (B.n - B.s)), scale = W / ((B.e - B.w) * kx), H = Math.round((B.n - B.s) * scale);
  cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px'; cv.style.borderRadius = '10px';
  const g = cv.getContext('2d'); g.scale(dpr, dpr);
  const X = (lon) => (lon - B.w) * kx * scale, Y = (lat) => (B.n - lat) * scale;
  const at = (m) => { const q = m * D.MI; return [X(D.lonAt(q)), Y(D.latAt(q))]; }, shape = (r) => { g.beginPath(); r.forEach(([lo, la], i) => (i ? g.lineTo(X(lo), Y(la)) : g.moveTo(X(lo), Y(la)))); g.closePath(); };
  g.fillStyle = '#16303c'; g.fillRect(0, 0, W, H); g.lineJoin = 'round';
  for (const r of COAST) { shape(r); g.strokeStyle = 'rgba(120,190,205,.16)'; g.lineWidth = 9; g.stroke(); g.fillStyle = '#2c4630'; g.fill(); g.strokeStyle = 'rgba(226,214,170,.55)'; g.lineWidth = 1; g.stroke(); }
  if (LAKE.length) { shape(LAKE); g.fillStyle = '#1d4252'; g.fill(); }
  g.lineJoin = g.lineCap = 'round';
  const line = (a, b, col, w) => {
    g.beginPath(); let first = true;
    for (const [q, lat, lon] of R.pts) if (q >= a && q <= b) { first ? g.moveTo(X(lon), Y(lat)) : g.lineTo(X(lon), Y(lat)); first = false; }
    g.strokeStyle = col; g.lineWidth = w; g.stroke();
  };
  line(0, D.TOTAL_M, 'rgba(240,232,200,.35)', 4);
  const lo = Math.min(startS, s), hi = Math.max(startS, s);
  g.fillStyle = 'rgba(240,232,200,.4)';
  for (const h of shelters) { const [x, y] = at(h.m); g.fillRect(x - 0.6, y - 0.6, 1.4, 1.4); }
  g.fillStyle = '#9fd0ff';
  for (const t of towns) { const [x, y] = at(t.m); g.beginPath(); g.arc(x, y, 1.7, 0, 7); g.fill(); }
  line(lo, hi, '#8fe08a', 4);
  for (const [m] of landmarks) { const [x, y] = at(m); g.fillStyle = '#e8b45a'; g.beginPath(); g.moveTo(x, y - 4); g.lineTo(x - 3, y + 2); g.lineTo(x + 3, y + 2); g.fill(); }
  g.font = '10.5px sans-serif'; g.fillStyle = 'rgba(244,238,214,.86)'; g.strokeStyle = 'rgba(12,24,20,.7)'; g.lineWidth = 2.5;
  const label = (t, x, y) => { g.strokeText(t, x, y); g.fillText(t, x, y); };
  for (const [m, t, side] of LABELS) { const [x, y] = at(m); if (W < 360 && side === 4) continue; if (side === 1 || side === -1) { g.textAlign = side > 0 ? 'left' : 'right'; label(t, x + side * 9, y + 4); } else { g.textAlign = 'center'; label(t, x, side ? y + 6 + (side - 1) * 12 : y - 9); } }
  const [sx, sy] = at(0), [ex, ey] = at(D.META.total);
  g.font = 'bold 11px sans-serif'; g.fillStyle = '#f4efdc'; g.textAlign = 'left';
  label('Oasis', sx + 8, sy + 10); label('Fort Pickens', Math.max(4, ex - 6), ey + 18);
  // real hikers you follow (blue) and players (green, gold for your group)
  marks.filter((q) => q.kind === 'player' && !q.mate).forEach((q) => { const [x, y] = [X(D.lonAt(q.s)), Y(D.latAt(q.s))]; g.fillStyle = 'rgba(160,240,170,.9)'; g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); });
  marks.filter((q) => q.kind === 'real' || q.mate).forEach((q) => { const [x, y] = [X(D.lonAt(q.s)), Y(D.latAt(q.s))], c = q.kind === 'real' ? '#4fc3ff' : '#ffd27a'; g.fillStyle = c; g.strokeStyle = '#0c1a22'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 5.5, 0, 7); g.fill(); g.stroke(); g.textAlign = x > W * 0.6 ? 'right' : 'left'; g.font = 'bold 12px sans-serif'; g.lineWidth = 3; g.strokeText(q.name, x + (x > W * 0.6 ? -10 : 10), y + 4); g.fillText(q.name, x + (x > W * 0.6 ? -10 : 10), y + 4); });
  // you are here
  const [px, py] = [X(D.lonAt(s)), Y(D.latAt(s))];
  g.fillStyle = 'rgba(255,90,60,.28)'; g.beginPath(); g.arc(px, py, 12, 0, 7); g.fill();
  g.fillStyle = '#ff5a3c'; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(px, py, 5.5, 0, 7); g.fill(); g.stroke();
  g.textAlign = px > W * 0.6 ? 'right' : 'left'; g.fillStyle = '#fff'; g.font = 'bold 12px sans-serif';
  g.fillText('You are here', px + (px > W * 0.6 ? -12 : 12), py - 10);
}
