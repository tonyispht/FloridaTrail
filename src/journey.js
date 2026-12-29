// Which way you're hiking, what day it is on the trail, and what that does to sun, weather, leaves and water levels in Florida.
// Pure functions: no rendering, no DOM.
import { dayNow } from './days.js';
import { secOf } from './section.js';
export const ROUTES = { nobo: 'Northbound: Big Cypress to Fort Pickens', sobo: 'Southbound: Fort Pickens to Big Cypress' };
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const CENTRAL = 881.45;                    // the Apalachicola River: Central Time to the west

// the way you are walking: the route's direction, reversed if you have turned around (S.back)
export const dirOf = (S) => (S.route === 'sobo' ? -1 : 1) * (S.back ? -1 : 1);
export const HF = 0;                              // no flip-flop here (anymile.js asks)
export const startMile = (route, total, sec) => (sec ? (route === 'sobo' ? sec.b : sec.a) : route === 'sobo' ? total : 0);
export const progress = (S, mile, total) => (S.sec ? Math.max(0, S.route === 'sobo' ? S.sec.b - mile : mile - S.sec.a) : S.route === 'sobo' ? total - mile : mile);                 // miles of trail completed
export const doneSpan = (S, mile, total) => (secOf(S) ? (S.route === 'sobo' ? [Math.min(mile, S.sec.b), S.sec.b] : [S.sec.a, Math.max(mile, S.sec.a)]) : S.route === 'sobo' ? [mile, total] : [0, mile]);           // the completed stretch, for the progress bar
export const mileAtProgress = (route, p, total) => (route === 'sobo' ? total - p : p);

/* ---------- calendar ---------- */
export const DEFAULT_START = { nobo: '2027-01-05', sobo: '2027-01-12' };       // most thru-hikers set out in early January
export function dateFor(start, trailDay) {
  const [y, m, d] = (start || DEFAULT_START.nobo).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + trailDay - 1, 12));
}
export const trailDay = (S, mile, total) => dayNow(S, milesDay(S, mile, total));      // nights and midnights, see days.js
export const milesDay = (S, mile, total) => Math.floor(Math.max(0, progress(S, mile, total) + (S.retraced || 0) - (S.yellow || 0) - (S.tp || 0)) / (S.mpd || 16) + 1e-6) + 1 + (S.zeros || 0);
export const dayOfYear = (date) => Math.floor((date - Date.UTC(date.getUTCFullYear(), 0, 0)) / 864e5);
export const fmtDate = (date) => date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

// sunrise and sunset by the local clock (daylight saving from mid-March to early November; Central Time in the western Panhandle)
export function sun(date, lat, lon = -81.5) {
  const n = dayOfYear(date), dec = 23.44 * Math.sin((n - 81) / 365 * 2 * Math.PI), r = Math.PI / 180, west = lon < -84.985;
  const w = Math.acos(clamp(-Math.tan(lat * r) * Math.tan(dec * r) - 0.0145 / (Math.cos(lat * r) * Math.cos(dec * r)), -1, 1)) / r / 15;
  const eq = (9.87 * Math.sin(2 * (n - 81) * 0.01721) - 7.53 * Math.cos((n - 81) * 0.01721) - 1.5 * Math.sin((n - 81) * 0.01721)) / 60;
  const noon = 12 + (-(west ? 90 : 75) - lon) / 15 - eq + (n > 72 && n < 310 ? 1 : 0);
  return { rise: noon - w, set: noon + w, high: Math.sin((90 - lat + dec) * r) };
}

/* ---------- weather and season ---------- */
const HIGHS = [71, 74, 78, 83, 88, 90, 91, 91, 89, 84, 78, 73], NORTH = [3.3, 3.1, 2.3, 1.4, 0.7, 0, 0, 0, 0.3, 1.3, 2.4, 3.1];      // normal highs near Orlando, °F, and how many degrees cooler each degree of latitude north is
const month = (A, date) => { const x = (dayOfYear(date) - 15) / 30.44, i = Math.floor(x + 12) % 12, t = x - Math.floor(x); return A[i] * (1 - t) + A[(i + 1) % 12] * t; };
export function temperature(date, lat, eleM, hour = 12, rain = 0) {
  return month(HIGHS, date) - (lat - 28.5) * month(NORTH, date) - 10.5 + 10.5 * Math.cos((hour - 15) / 24 * 2 * Math.PI) - rain * 5;      // cold fronts: weather.js (air)
}
// 0..1 amounts. Only the cypress, red maple and turkey oak drop their leaves here; pines, palms, live oaks and bays stay green all year
export function season(date, lat) {
  const n = dayOfYear(date), N = clamp((lat - 25.8) / 4.6), out = 46 + N * 22, off = 338 - N * 12;
  const bare = n < 200 ? 1 - clamp((n - out) / 20) : clamp((n - off) / 16), fresh = clamp((n - out - 4) / 12) * clamp((out + 55 - n) / 25), autumn = clamp((n - off + 45) / 25) * clamp((off + 12 - n) / 14);
  return { bare, fresh, autumn, snow: 0, bloom: n > 45 && n < 110 ? 1 : 0, winter: n > 334 || n < 60 };
}
export const seasonName = (s) => (s.winter ? 'Dry season' : s.fresh > 0.2 ? 'Spring' : s.autumn > 0.3 ? 'Autumn' : s.bare > 0.5 ? 'Winter' : 'Wet season');
// how high the swamps stand (1 = an ordinary January). South Florida fills June to October and dries out until May; the Panhandle's swamps fill with late-winter rain
const SOUTH = [0.95, 0.8, 0.6, 0.42, 0.34, 0.7, 1.0, 1.1, 1.2, 1.2, 1.1, 1.0], NORTHW = [0.95, 1.05, 1.0, 0.75, 0.5, 0.55, 0.8, 0.9, 0.85, 0.7, 0.65, 0.8];
export const swampLevel = (date, lat) => { const k = clamp((lat - 28.5) / 1.8); return month(SOUTH, date) * (1 - k) + month(NORTHW, date) * k; };

export function warnings(route, start, mpd, total, days = Math.ceil(total / mpd)) {
  const out = [], a = dateFor(start, 1), b = dateFor(start, days), m = (d) => d.getUTCMonth() + 1;
  const hot = [a, b].some((d) => m(d) >= 5 && m(d) <= 10);
  if (hot) out.push('May to October means heat in the 90s, daily thunderstorms, hurricanes from June, and clouds of mosquitoes. Most thru-hikers start in early January and finish by the end of April.');
  if (route === 'nobo' && m(a) >= 7 && m(a) <= 11) out.push('Big Cypress will be at its deepest at the start.');
  if (m(a) >= 11 || m(a) <= 2) out.push('Fall and winter are hunting season on much of this land: wear orange. Nights can drop near freezing behind a cold front, above all in the north.');
  return out;
}
