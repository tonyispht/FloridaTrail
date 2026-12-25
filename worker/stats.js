// Visitor counts, play stats, the owner dashboard and the leaderboard of the Florida Trail game (database: D1 "florida-trail-db").
// The same routes and answers as the AI Showcase worker gives the Appalachian Trail game, kept in a database of their own:
//   POST /api/visit  /api/ping  /api/event  /api/board      GET /api/board
//   owner key only:  GET /api/admin/pulse  /stats  /dashboard  /board     POST /api/admin/board/remove
// Only salted hashes of random browser IDs are kept: no addresses, no location.
const DAY = 86_400_000, SITE = 'florida', TRAIL = 1111.9;
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
async function sha(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const ipHash = (req, env) => sha(env.SALT + (req.headers.get('CF-Connecting-IP') || 'local'));

// Records the attempt and rejects it if this visitor is over the daily limit. Entries older than two days are cleared as new days begin.
async function limit(env, kind, ip, max) {
  const now = Date.now(), row = await env.DB.prepare('SELECT COUNT(*) AS n FROM events WHERE kind=? AND ip_hash=? AND created_at>?').bind(kind, ip, now - DAY).first();
  if (row.n >= max) throw new HttpError(429, 'Daily limit reached. Try again tomorrow.');
  await env.DB.prepare('INSERT INTO events VALUES (?,?,?)').bind(kind, ip, now).run();
  if (Math.random() < 0.01) await env.DB.prepare('DELETE FROM events WHERE created_at<?').bind(now - 2 * DAY).run();
}
let baseReady = null;
function ensureBase(env) {
  return (baseReady ||= env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS events (kind TEXT NOT NULL, ip_hash TEXT NOT NULL, created_at INTEGER NOT NULL)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_events ON events(kind, ip_hash, created_at)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS visitors (id TEXT PRIMARY KEY, first_at INTEGER NOT NULL, last_at INTEGER NOT NULL)'),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS visits (n INTEGER PRIMARY KEY AUTOINCREMENT, visitor TEXT NOT NULL, at INTEGER NOT NULL, is_new INTEGER NOT NULL, source TEXT NOT NULL DEFAULT '', site TEXT NOT NULL)"),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_visits_at ON visits(at)'),
  ]).catch((e) => { baseReady = null; throw e; }));
}
const VISIT_GAP = 30 * 60_000;
const BOTS = /bot|crawl|spider|preview|facebookexternalhit|headless|lighthouse/i;

// One visit = one browser opening the site after at least 30 minutes away.
// Only a salted hash of the browser's random ID and the referring site's name are kept.
async function recordVisit(req, env, body) {
  const raw = typeof body.visitor === 'string' && /^[A-Za-z0-9-]{16,64}$/.test(body.visitor) ? body.visitor : null;
  if (!raw || BOTS.test(req.headers.get('User-Agent') || '')) return;
  const site = SITE;
  const tag = `visit:${site}`;
  const id = await sha(env.SALT + tag + ':' + raw);
  const now = Date.now();
  const known = await env.DB.prepare('SELECT last_at FROM visitors WHERE id=?').bind(id).first();
  if (known && now - known.last_at < VISIT_GAP) {
    await env.DB.prepare('UPDATE visitors SET last_at=? WHERE id=?').bind(now, id).run();
    return;
  }
  try { await limit(env, tag, await ipHash(req, env), 60); } catch (e) { if (e instanceof HttpError) return; throw e; }
  const source = typeof body.source === 'string' && /^[a-z0-9.-]{1,80}$/i.test(body.source) ? body.source.toLowerCase() : '';
  await env.DB.batch([
    env.DB.prepare('INSERT INTO visitors VALUES (?1,?2,?2) ON CONFLICT(id) DO UPDATE SET last_at=?2').bind(id, now),
    env.DB.prepare('INSERT INTO visits (visitor,at,is_new,source,site) VALUES (?,?,?,?,?)').bind(id, now, known ? 0 : 1, source, site),
  ]);
}

// Cheap check the owner page repeats: what has arrived since visit number `after`?
async function pulse(env, after) {
  const site = SITE;
  const row = await env.DB.prepare("SELECT COUNT(*) AS visits, COALESCE(SUM(is_new),0) AS fresh, MAX(n) AS latest FROM visits WHERE n>?1 AND (?2='' OR site=?2)").bind(after, site).first();
  let online = 0;
  {
    try { await ensureStats(env); online = (await env.DB.prepare('SELECT COUNT(*) AS n FROM gp_sessions WHERE site=? AND last_at>?').bind(site, Date.now() - ONLINE_MS).first()).n; } catch {}
  }
  return { visits: row.visits, fresh: row.fresh, latest: row.latest ?? after, online };
}

// `tz` is the browser's getTimezoneOffset(), so days start at the owner's midnight.
async function stats(env, tz) {
  const site = SITE;
  const shift = Math.min(Math.max(parseInt(tz, 10) || 0, -900), 900) * 60_000;
  const today = Math.floor((Date.now() - shift) / DAY) * DAY + shift;
  const first = today - 13 * DAY;
  const q = (sql, ...args) => env.DB.prepare(sql).bind(...args);
  const span = (since) => q("SELECT COUNT(*) AS visits, COUNT(DISTINCT visitor) AS visitors FROM visits WHERE at>=?1 AND (?2='' OR site=?2)", since, site);
  const [day, week, month, all, daily, sources, recent] = (await env.DB.batch([
    span(today), span(today - 6 * DAY), span(today - 29 * DAY), span(0),
    q("SELECT CAST((at-?1)/86400000 AS INTEGER) AS day, COUNT(*) AS visits, SUM(is_new) AS fresh FROM visits WHERE at>=?1 AND (?2='' OR site=?2) GROUP BY day", first, site),
    q("SELECT source AS name, COUNT(*) AS n FROM visits WHERE at>=?1 AND (?2='' OR site=?2) GROUP BY source ORDER BY n DESC LIMIT 8", today - 29 * DAY, site),
    q("SELECT at, is_new, source, site FROM visits WHERE ?1='' OR site=?1 ORDER BY n DESC LIMIT 10", site),
  ])).map((r) => r.results);
  const byDay = new Map(daily.map((d) => [d.day, d]));
  return {
    today: day[0], week: week[0], month: month[0], all: all[0],
    days: Array.from({ length: 14 }, (_, i) => ({ at: first + i * DAY, visits: byDay.get(i)?.visits || 0, fresh: byDay.get(i)?.fresh || 0 })),
    sources, sites: { florida: 'Florida Trail' },
    recent: recent.map((v) => ({ ...v, site_name: 'Florida Trail' })),
  };
}

// ---------- game play stats (owner dashboard) ----------
// Games send a small ping every ~30 s while open (/api/ping) and a few named events (/api/event).
// Only a salted hash of a random browser ID is kept: no IP address, no name, no location.
const GAME_SITES = new Set([SITE]);
const ONLINE_MS = 2 * 60_000;
const EVENT_KINDS = new Set(['start', 'resume', 'char', 'preset', 'finish', 'hospital', 'fall', 'lowfps']);
const pick = (v, list) => (list.includes(v) ? v : '');
let statsReady = null;
// The tables create themselves the first time they are needed, so no SQL has to be run by hand.
function ensureStats(env) {
  if (!statsReady) {
    statsReady = env.DB.batch([
      env.DB.prepare("CREATE TABLE IF NOT EXISTS gp_sessions (sid TEXT PRIMARY KEY, site TEXT NOT NULL, vid TEXT NOT NULL, first_at INTEGER NOT NULL, last_at INTEGER NOT NULL, device TEXT NOT NULL DEFAULT '', q TEXT NOT NULL DEFAULT '', mode TEXT NOT NULL DEFAULT '', mile REAL NOT NULL DEFAULT 0, pings INTEGER NOT NULL DEFAULT 1)"),
      env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_gp_sessions_last ON gp_sessions(site, last_at)'),
      env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_gp_sessions_first ON gp_sessions(site, first_at)'),
      env.DB.prepare("CREATE TABLE IF NOT EXISTS gp_events (n INTEGER PRIMARY KEY AUTOINCREMENT, site TEXT NOT NULL, at INTEGER NOT NULL, sid TEXT NOT NULL, kind TEXT NOT NULL, data TEXT NOT NULL DEFAULT '{}')"),
      env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_gp_events ON gp_events(site, kind, at)'),
    ]).catch((e) => { statsReady = null; throw e; });
  }
  return statsReady;
}

async function recordPing(req, env, b) {
  const site = GAME_SITES.has(b.site) ? b.site : '';
  const sid = typeof b.sid === 'string' && /^[A-Za-z0-9-]{16,64}$/.test(b.sid) ? b.sid : '';
  const raw = typeof b.visitor === 'string' && /^[A-Za-z0-9-]{16,64}$/.test(b.visitor) ? b.visitor : '';
  if (!site || !sid || !raw || BOTS.test(req.headers.get('User-Agent') || '')) return;
  await ensureStats(env);
  const now = Date.now();
  const known = await env.DB.prepare('SELECT 1 AS x FROM gp_sessions WHERE sid=?').bind(sid).first();
  if (!known) { try { await limit(env, 'gp:new', await ipHash(req, env), 60); } catch (e) { if (e instanceof HttpError) return; throw e; } }
  const vid = await sha(env.SALT + 'gp:' + site + ':' + raw);
  const device = pick(b.device, ['phone', 'tablet', 'desktop']), q = pick(b.q, ['low', 'med', 'high', 'ultra']), mode = pick(b.mode, ['peaceful', 'challenge']);
  const mile = Math.min(Math.max(Number(b.mile) || 0, 0), TRAIL);
  await env.DB.prepare(
    'INSERT INTO gp_sessions (sid,site,vid,first_at,last_at,device,q,mode,mile) VALUES (?1,?2,?3,?4,?4,?5,?6,?7,?8) ' +
    'ON CONFLICT(sid) DO UPDATE SET last_at=?4, q=?6, mode=?7, mile=MAX(mile,?8), pings=pings+1 WHERE ?4-last_at>=5000'
  ).bind(sid, site, vid, now, device, q, mode, mile).run();
}

// Keeps a handful of short, plain fields so nothing odd can be stored.
function cleanData(d) {
  const out = {};
  if (!d || typeof d !== 'object' || Array.isArray(d)) return out;
  for (const [k, v] of Object.entries(d).slice(0, 14)) {
    if (!/^[a-z][A-Za-z0-9_]{0,15}$/.test(k)) continue;
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.round(v * 100) / 100;
    else if (typeof v === 'boolean') out[k] = v;
    else if (typeof v === 'string') out[k] = v.replace(/[^\w .:/+'-]/g, '').slice(0, 40);
  }
  return out;
}

// Which hiker an event belongs to: trail name (same filter as the leaderboard) and where they were.
function cleanWho(w) {
  const out = {};
  if (!w || typeof w !== 'object') return out;
  if (typeof w.name === 'string' && w.name.trim()) out.name = cleanName(w.name);
  if (typeof w.cid === 'string' && /^[A-Za-z0-9-]{12,64}$/.test(w.cid)) out.cid = w.cid;
  for (const [k, max] of [['day', 3000], ['hiked', 1e5], ['at', TRAIL]]) { const v = Number(w[k]); if (Number.isFinite(v) && v >= 0) out[k] = Math.round(Math.min(v, max) * 10) / 10; }
  if (typeof w.from === 'string' && /^[a-z0-9.-]{1,60}$/i.test(w.from)) out.from = w.from.toLowerCase();
  return out;
}

// Adds the hiker (name and current totals from the leaderboard) to dashboard rows. Both tables use the same hashed browser ID.
async function withHikers(env, rows) {
  await ensureBoard(env);
  const vids = [...new Set(rows.map((r) => r.vid).filter(Boolean))], byVid = new Map();
  for (let i = 0; i < vids.length; i += 90) {
    const part = vids.slice(i, i + 90);
    const found = await env.DB.prepare(`SELECT cid,vid,name,mile,days,hrs,mode,route,type,finished,stats FROM gp_board WHERE site='florida' AND vid IN (${part.map(() => '?').join(',')}) ORDER BY updated_at DESC`).bind(...part).all();
    for (const b of found.results) (byVid.get(b.vid) || byVid.set(b.vid, []).get(b.vid)).push(b);
  }
  return rows.map(({ vid, ...r }) => {
    let d = {}; try { d = JSON.parse(r.data || '{}'); } catch {}
    const mine = byVid.get(vid) || [], row = d.cid ? mine.find((b) => b.cid === d.cid) : mine[0];
    let hiker = null;
    if (row) { const { cid, vid: _, stats, ...rest } = row; let s = {}; try { s = JSON.parse(stats); } catch {} hiker = { ...rest, stats: s, guess: !d.cid && mine.length > 1 }; }
    return { ...r, tag: String(vid || '').slice(0, 4), hiker };
  });
}

async function recordEvent(req, env, b) {
  const site = GAME_SITES.has(b.site) ? b.site : '';
  const sid = typeof b.sid === 'string' && /^[A-Za-z0-9-]{16,64}$/.test(b.sid) ? b.sid : '';
  if (!site || !sid || !EVENT_KINDS.has(b.kind) || BOTS.test(req.headers.get('User-Agent') || '')) return;
  await ensureStats(env);
  if (!(await env.DB.prepare('SELECT 1 AS x FROM gp_sessions WHERE sid=? AND site=?').bind(sid, site).first())) return;   // events only count after a ping
  try { await limit(env, 'gp:ev', await ipHash(req, env), 400); } catch (e) { if (e instanceof HttpError) return; throw e; }
  const data = JSON.stringify({ ...cleanData(b.data), ...cleanWho(b.who) });
  await env.DB.prepare('INSERT INTO gp_events (site,at,sid,kind,data) VALUES (?,?,?,?,?)').bind(site, Date.now(), sid, b.kind, data).run();
}

async function dashboard(env, tz, only) {
  const site = GAME_SITES.has(only) ? only : SITE;
  await ensureStats(env);
  const now = Date.now();
  const shift = Math.min(Math.max(parseInt(tz, 10) || 0, -900), 900) * 60_000;
  const today = Math.floor((now - shift) / DAY) * DAY + shift;
  const first = today - 13 * DAY, week = today - 6 * DAY, month = today - 29 * DAY;
  const q = (sql, ...args) => env.DB.prepare(sql).bind(...args);
  const span = (since) => q('SELECT COUNT(*) AS sessions, COUNT(DISTINCT vid) AS players, COALESCE(AVG(CASE WHEN last_at>first_at THEN last_at-first_at END),0) AS avg_ms, COALESCE(MAX(last_at-first_at),0) AS max_ms FROM gp_sessions WHERE site=?1 AND first_at>=?2', site, since);
  const [onlineRows, tDay, tWeek, tMonth, tAll, todaySessions, daily, evDaily, evKinds, progress, devices, qualities, modes, recent, chars, starts, visits] = await Promise.all([
    q('SELECT sid, vid, device, q, mode, mile, first_at, last_at FROM gp_sessions WHERE site=?1 AND last_at>?2 ORDER BY first_at DESC LIMIT 60', site, now - ONLINE_MS).all(),
    span(today).first(), span(week).first(), span(month).first(), span(0).first(),
    q('SELECT first_at, last_at FROM gp_sessions WHERE site=?1 AND last_at>=?2 LIMIT 6000', site, today).all(),
    q('SELECT CAST((first_at-?2)/86400000 AS INTEGER) AS d, COUNT(*) AS sessions, COUNT(DISTINCT vid) AS players FROM gp_sessions WHERE site=?1 AND first_at>=?2 GROUP BY d', site, first).all(),
    q('SELECT kind, CAST((at-?2)/86400000 AS INTEGER) AS d, COUNT(*) AS n FROM gp_events WHERE site=?1 AND at>=?2 GROUP BY kind, d', site, first).all(),
    q('SELECT kind, COUNT(*) AS total, COALESCE(SUM(at>=?2),0) AS today, COALESCE(SUM(at>=?3),0) AS week, COALESCE(SUM(at>=?4),0) AS month FROM gp_events WHERE site=?1 GROUP BY kind', site, today, week, month).all(),
    q('SELECT CAST(mile/100 AS INTEGER) AS b, COUNT(*) AS n FROM gp_sessions WHERE site=?1 AND mile>0.5 GROUP BY b', site).all(),
    q("SELECT device AS name, COUNT(*) AS n FROM gp_sessions WHERE site=?1 AND first_at>=?2 AND device<>'' GROUP BY device ORDER BY n DESC", site, month).all(),
    q("SELECT q AS name, COUNT(*) AS n FROM gp_sessions WHERE site=?1 AND first_at>=?2 AND q<>'' GROUP BY q ORDER BY n DESC", site, month).all(),
    q("SELECT mode AS name, COUNT(*) AS n FROM gp_sessions WHERE site=?1 AND first_at>=?2 AND mode<>'' GROUP BY mode ORDER BY n DESC", site, month).all(),
    q('SELECT e.at, e.kind, e.data, s.vid, s.device, s.q, s.mode, s.mile, s.first_at, s.last_at FROM gp_events e LEFT JOIN gp_sessions s ON s.sid=e.sid WHERE e.site=?1 ORDER BY e.n DESC LIMIT 60', site).all(),
    q("SELECT data FROM gp_events WHERE site=?1 AND kind='char' AND at>=?2 ORDER BY n DESC LIMIT 1500", site, month).all(),
    q("SELECT data FROM gp_events WHERE site=?1 AND kind='start' AND at>=?2 ORDER BY n DESC LIMIT 1500", site, month).all(),
    stats(env, tz, site),
  ]);
  // people on at the same moment, in 10-minute steps since the owner's midnight
  const STEP = 10 * 60_000, buckets = Math.max(1, Math.ceil((now - today) / STEP));
  const series = new Array(buckets).fill(0);
  for (const s of todaySessions.results) {
    const a = Math.max(0, Math.floor((s.first_at - today) / STEP)), z = Math.min(buckets - 1, Math.floor((s.last_at + 60_000 - today) / STEP));
    for (let i = a; i <= z; i++) series[i]++;
  }
  const count = (rows, key) => {
    const m = new Map();
    for (const r of rows) { let d; try { d = JSON.parse(r.data); } catch { continue; } const v = d[key]; if (v === undefined || v === '') continue; m.set(String(v), (m.get(String(v)) || 0) + 1); }
    return [...m].map(([name, n]) => ({ name, n })).sort((x, y) => y.n - x.n).slice(0, 8);
  };
  const kinds = Object.fromEntries(evKinds.results.map((k) => [k.kind, k]));
  const evByDay = {};
  for (const e of evDaily.results) (evByDay[e.kind] ||= {})[e.d] = e.n;
  const byDay = new Map(daily.results.map((d) => [d.d, d]));
  const days = Array.from({ length: 14 }, (_, i) => ({
    at: first + i * DAY, sessions: byDay.get(i)?.sessions || 0, players: byDay.get(i)?.players || 0,
    chars: evByDay.char?.[i] || 0, starts: evByDay.start?.[i] || 0, finished: evByDay.finish?.[i] || 0,
  }));
  const buckets100 = Array.from({ length: 12 }, (_, i) => ({ from: i * 100, n: progress.results.find((p) => p.b === i)?.n || 0 }));
  const [onlineHikers, recentHikers] = [await withHikers(env, onlineRows.results), await withHikers(env, recent.results)];
  return {
    now, today: today, online: onlineHikers.map((s) => ({ ...s, mins: Math.max(0, Math.round((now - s.first_at) / 60_000)) })),
    peak: Math.max(0, ...series), series, step: STEP,
    spans: { today: tDay, week: tWeek, month: tMonth, all: tAll }, kinds, days, progress: buckets100,
    devices: devices.results, quality: qualities.results, modes: modes.results,
    chars: { total: kinds.char?.total || 0, sex: count(chars.results, 'sex'), age: count(chars.results, 'age'), size: count(chars.results, 'size'), hair: count(chars.results, 'hair'), beard: count(chars.results, 'beard'), top: count(chars.results, 'top'), hat: count(chars.results, 'hat') },
    starts: { mode: count(starts.results, 'mode'), type: count(starts.results, 'type'), route: count(starts.results, 'route'), preset: count(starts.results, 'preset'), dog: count(starts.results, 'dog') },
    recent: recentHikers, visits,
  };
}

// ---------- leaderboard (public) ----------
// Every hiker who has walked a little is listed automatically, one row per character.
// Only a name, trail progress and play counters are stored. A player can hide their rows; the owner can remove any row.
let boardReady = null;
function ensureBoard(env) {
  if (!boardReady) {
    boardReady = env.DB.batch([
      env.DB.prepare("CREATE TABLE IF NOT EXISTS gp_board (cid TEXT PRIMARY KEY, site TEXT NOT NULL, vid TEXT NOT NULL, name TEXT NOT NULL, mile REAL NOT NULL DEFAULT 0, days INTEGER NOT NULL DEFAULT 0, hrs REAL NOT NULL DEFAULT 0, mode TEXT NOT NULL DEFAULT '', route TEXT NOT NULL DEFAULT '', type TEXT NOT NULL DEFAULT '', finished INTEGER NOT NULL DEFAULT 0, stats TEXT NOT NULL DEFAULT '{}', hidden INTEGER NOT NULL DEFAULT 0, removed INTEGER NOT NULL DEFAULT 0, first_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)"),
      env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_gp_board_mile ON gp_board(site, removed, hidden, mile)'),
      env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_gp_board_vid ON gp_board(site, vid)'),
    ]).catch((e) => { boardReady = null; throw e; });
  }
  return boardReady;
}

// Blocks rude names. Letters are lower-cased, look-alike digits and symbols are mapped back, and repeats are squeezed
// before checking, so "f.u.c.k" and "sh1t" are caught. A blocked name becomes "Anonymous Hiker".
const BAD_STRONG = ['fuck', 'shit', 'nigg', 'nigr', 'bitch', 'whore', 'asshole', 'bastard', 'retard', 'pussy', 'hitler', 'faggot', 'motherf'];   // blocked anywhere inside a name
const BAD_WORD = ['cum', 'cunt', 'anal', 'kill', 'tits', 'coon', 'fag', 'boob', 'boobs', 'rape', 'rapist', 'dick', 'cock', 'spic', 'penis', 'vagina', 'porn', 'pedo', 'paedo', 'kike', 'chink', 'twat', 'wank', 'dildo', 'kkk', 'jihad', 'suicide', 'molest', 'tranny', 'nazi', 'slut', 'sex', 'sexy', 'nsfw', 'ass', 'arse', 'piss'];   // blocked only as a whole word, so Cumberland and Killington are fine
function rudeName(name) {
  const map = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '@': 'a', '$': 's', '!': 'i', '|': 'i', '+': 't' };
  const fold = (t) => [...t.toLowerCase()].map((c) => map[c] || c).join('').replace(/[^a-z]/g, '');
  const squeeze = (t) => t.replace(/(.)\1+/g, '$1');
  const toks = name.split(/\s+/).map(fold).filter(Boolean), whole = toks.join('');
  const strong = (t) => BAD_STRONG.some((w) => t.includes(w) || squeeze(t).includes(squeeze(w)));
  const weak = (t) => BAD_WORD.some((w) => t === w || squeeze(t) === squeeze(w) || t === w + 's');
  return strong(whole) || toks.some((t) => strong(t) || weak(t)) || /https?:|www\.|\.com|\.net|@\w+\.\w+/i.test(name) || /\d{6,}/.test(name.replace(/[\s.-]/g, ''));
}
function cleanName(raw) {
  let n = String(raw || '').normalize('NFKC').replace(/[^\p{L}\p{N} .'_-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 20).trim();
  if (n.length < 1 || rudeName(n)) n = 'Anonymous Hiker';
  return n;
}
const STAT_KEYS = ['hiked', 'up', 'down', 'nights', 'meals', 'shelters', 'falls', 'hospital', 'drinks', 'noRush', 'privies', 'catholes', 'offMi', 'yellow', 'aqua', 'walkH'];
function cleanStats(s) {
  const out = {};
  if (!s || typeof s !== 'object') return out;
  for (const k of STAT_KEYS) { const v = Number(s[k]); if (Number.isFinite(v)) out[k] = Math.round(Math.min(Math.max(v, 0), 1e6) * 10) / 10; }
  return out;
}

async function submitBoard(req, env, b) {
  const site = GAME_SITES.has(b.site) ? b.site : '';
  const raw = typeof b.visitor === 'string' && /^[A-Za-z0-9-]{16,64}$/.test(b.visitor) ? b.visitor : '';
  const cid = typeof b.cid === 'string' && /^[A-Za-z0-9-]{12,64}$/.test(b.cid) ? b.cid : '';
  if (!site || !raw || !cid || BOTS.test(req.headers.get('User-Agent') || '')) return { ok: true };
  await ensureBoard(env);
  try { await limit(env, 'gp:board', await ipHash(req, env), 600); } catch (e) { if (e instanceof HttpError) return { ok: true }; throw e; }
  const now = Date.now(), vid = await sha(env.SALT + 'gp:' + site + ':' + raw);
  if (b.hide === true || b.hide === false) {                      // the player's own "hide me" switch covers all of their characters
    await env.DB.prepare('UPDATE gp_board SET hidden=? WHERE site=? AND vid=?').bind(b.hide ? 1 : 0, site, vid).run();
    if (b.hide) return { ok: true };
  }
  const mile = Math.min(Math.max(Number(b.mile) || 0, 0), TRAIL);
  if (mile < 0.5) return { ok: true };
  const prev = await env.DB.prepare('SELECT vid, mile, hidden, removed, updated_at FROM gp_board WHERE cid=?').bind(cid).first();
  if (prev && prev.vid !== vid) return { ok: true };             // someone else's character
  if (prev && prev.removed) return { ok: true };
  // plausibility: nobody walks 1,000 miles in a minute. Allow rides and shuttles, but cap how fast the mile can climb.
  if (prev && mile > prev.mile + 150 + ((now - prev.updated_at) / 60000) * 6) return { ok: true };
  if (!prev) {
    const mine = await env.DB.prepare('SELECT COUNT(*) AS n FROM gp_board WHERE site=? AND vid=?').bind(site, vid).first();
    if (mine.n >= 5) await env.DB.prepare('DELETE FROM gp_board WHERE cid IN (SELECT cid FROM gp_board WHERE site=? AND vid=? ORDER BY mile ASC LIMIT ?)').bind(site, vid, mine.n - 4).run();
  }
  const name = cleanName(b.name), stats = cleanStats(b.stats);
  if (mile > ((stats.hiked || 0) + (stats.yellow || 0)) * 1.15 + 80) return { ok: true };   // the mile has to be backed by miles walked or ridden
  const days = Math.min(Math.max(Math.round(Number(b.days) || 0), 0), 3000);
  const hrs = Math.min(Math.max(Number(b.hrs) || 0, 0), 72000);
  const finished = b.finished === true && mile >= TRAIL - 8 && hrs >= 18 * 24 ? 1 : 0;   // nobody finishes in 18 days; the real record is 19.5
  const mode = pick(b.mode, ['peaceful', 'challenge']), route = pick(b.route, ['nobo', 'sobo', 'flip']), type = pick(b.type, ['hiker', 'fkt']);
  const hidden = prev ? prev.hidden : 0;
  await env.DB.prepare(
    'INSERT INTO gp_board (cid,site,vid,name,mile,days,hrs,mode,route,type,finished,stats,hidden,first_at,updated_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?14) ' +
    'ON CONFLICT(cid) DO UPDATE SET name=?4, mile=MAX(mile,?5), days=?6, hrs=?7, mode=?8, route=?9, type=?10, finished=MAX(finished,?11), stats=?12, updated_at=?14'
  ).bind(cid, site, vid, name, mile, days, hrs, mode, route, type, finished, JSON.stringify(stats), hidden, now).run();
  return { ok: true };
}

async function readBoard(env, p) {
  const site = GAME_SITES.has(p.get('site')) ? p.get('site') : SITE;
  await ensureBoard(env);
  const tab = pick(p.get('tab'), ['furthest', 'fastest', 'falls']) || 'furthest';
  const mode = pick(p.get('mode'), ['peaceful', 'challenge']);
  const me = /^[A-Za-z0-9-]{12,64}$/.test(p.get('me') || '') ? p.get('me') : '';
  const limitN = Math.min(Math.max(parseInt(p.get('limit') || '50', 10) || 50, 1), 100);
  const where = "site=?1 AND removed=0 AND hidden=0" + (mode ? ' AND mode=?2' : '') + (tab === 'fastest' ? ' AND finished=1' : '');
  const order = tab === 'fastest' ? 'hrs ASC, updated_at ASC' : tab === 'falls' ? "CAST(json_extract(stats,'$.falls') AS REAL) DESC, mile DESC" : 'mile DESC, finished DESC, days ASC, first_at ASC';
  const bind = mode ? [site, mode] : [site];
  const cols = 'cid,name,mile,days,hrs,mode,route,type,finished,stats,updated_at';
  const rows = (await env.DB.prepare(`SELECT ${cols} FROM gp_board WHERE ${where} ORDER BY ${order} LIMIT ${limitN}`).bind(...bind).all()).results;
  const total = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM gp_board WHERE ${where}`).bind(...bind).first()).n;
  const shape = (r, rank) => { let s = {}; try { s = JSON.parse(r.stats); } catch {} return { rank, id: r.cid === me ? me : '', name: r.name, mile: r.mile, days: r.days, hrs: r.hrs, mode: r.mode, route: r.route, type: r.type, finished: !!r.finished, falls: s.falls || 0, hospital: s.hospital || 0, nights: s.nights || 0, updated: r.updated_at }; };
  const list = rows.map((r, i) => shape(r, i + 1));
  let mine = null;
  if (me) {
    const r = await env.DB.prepare(`SELECT ${cols} FROM gp_board WHERE cid=?1 AND site=?2 AND removed=0 AND hidden=0`).bind(me, site).first();
    if (r && (!mode || r.mode === mode) && (tab !== 'fastest' || r.finished)) {
      let ahead;
      if (tab === 'fastest') ahead = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM gp_board WHERE ${where} AND hrs<?${bind.length + 1}`).bind(...bind, r.hrs).first()).n;
      else if (tab === 'falls') ahead = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM gp_board WHERE ${where} AND CAST(json_extract(stats,'$.falls') AS REAL)>?${bind.length + 1}`).bind(...bind, JSON.parse(r.stats).falls || 0).first()).n;
      else ahead = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM gp_board WHERE ${where} AND mile>?${bind.length + 1}`).bind(...bind, r.mile).first()).n;
      mine = shape(r, ahead + 1);
    }
  }
  return { tab, mode, total, list, mine };
}


// ---------- problem reports from players (owner's inbox; the same block in all four games' servers) ----------
// POST /api/report = { key, kind, text, contact, img (data URL), info }. Pictures are in a table of their own so the list stays quick.
// Owner key only: GET /api/admin/reports, GET /api/admin/reports/image?id=, POST /api/admin/reports/set { id, state: open | fixed | delete }.
const REPORT_KINDS = ['stuck', 'looks', 'controls', 'lost', 'slow', 'idea', 'other'];
let reportsReady = null;
function ensureReports(env) {
  return (reportsReady ||= env.DB.batch([
    env.DB.prepare("CREATE TABLE IF NOT EXISTS gp_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT NOT NULL UNIQUE, site TEXT NOT NULL, at INTEGER NOT NULL, vid TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL, text TEXT NOT NULL, contact TEXT NOT NULL DEFAULT '', info TEXT NOT NULL DEFAULT '{}', pic INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'open')"),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS gp_report_img (id INTEGER PRIMARY KEY, img TEXT NOT NULL)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_gp_reports ON gp_reports(site, at)'),
  ]).catch((e) => { reportsReady = null; throw e; }));
}
const reportText = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, ' ').trim().slice(0, n) : '');
function reportInfo(d) {
  const out = {};
  if (!d || typeof d !== 'object' || Array.isArray(d)) return out;
  for (const [k, v] of Object.entries(d).slice(0, 30)) {
    if (!/^[a-z][A-Za-z0-9]{0,15}$/.test(k)) continue;
    if ((typeof v === 'number' && Number.isFinite(v)) || typeof v === 'boolean') out[k] = v;
    else if (typeof v === 'string') out[k] = reportText(v, 220);
    else if (Array.isArray(v)) out[k] = v.slice(0, 6).map((x) => reportText(x, 340));
  }
  return out;
}
async function submitReport(req, env, site, short, b, tell) {
  const key = typeof b.key === 'string' && /^[A-Za-z0-9-]{16,64}$/.test(b.key) ? b.key : '', text = reportText(b.text, 1000), kind = REPORT_KINDS.includes(b.kind) ? b.kind : 'other';
  if (!key || (text.length < 3 && kind !== 'slow')) throw new HttpError(400, 'Add a few words so we know what to look for.');
  const img = typeof b.img === 'string' && b.img.length < 420000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(b.img) ? b.img : '';
  await ensureReports(env);
  const find = () => env.DB.prepare('SELECT id FROM gp_reports WHERE key=?').bind(key).first(), known = await find();
  if (known) return { ok: true, id: short + '-' + known.id };          // the same report sent twice (a lost answer, or the waiting copy)
  const now = Date.now(), ip = await ipHash(req, env);
  if ((await env.DB.prepare('SELECT COUNT(*) AS n FROM gp_reports WHERE site=? AND at>?').bind(site, now - 86400000).first()).n >= 200) throw new HttpError(429, 'The inbox is full for today. Please try again tomorrow.');
  await limit(env, 'gp:report', ip, 10);
  const raw = typeof b.visitor === 'string' && /^[A-Za-z0-9-]{16,64}$/.test(b.visitor) ? b.visitor : '', vid = raw ? await sha(env.SALT + 'gp:' + site + ':' + raw) : '', info = reportInfo(b.info);
  const todo = [env.DB.prepare('INSERT OR IGNORE INTO gp_reports (key,site,at,vid,kind,text,contact,info,pic) VALUES (?,?,?,?,?,?,?,?,?)').bind(key, site, now, vid, kind, text, reportText(b.contact, 80), JSON.stringify(info), img ? 1 : 0)];
  if (img) todo.push(env.DB.prepare('INSERT OR IGNORE INTO gp_report_img (id,img) SELECT id,?2 FROM gp_reports WHERE key=?1').bind(key, img));
  await env.DB.batch(todo);
  const { id } = await find();
  if (id % 20 === 0) await env.DB.batch([                               // only the newest 400 pictures are kept
    env.DB.prepare('DELETE FROM gp_report_img WHERE id<=?').bind(id - 400), env.DB.prepare('UPDATE gp_reports SET pic=0 WHERE id<=?').bind(id - 400)]);
  if ((await env.DB.prepare('SELECT COUNT(*) AS n FROM gp_reports WHERE site=? AND at>?').bind(site, now - 3600000).first()).n <= 10) tell(`${short}-${id} ${kind}${info.mile ? ` at mile ${info.mile}` : ''}: ${text.slice(0, 160) || 'no words'}${img ? ' (with picture)' : ''}`);
  return { ok: true, id: short + '-' + id };
}
async function ownerReports(req, env, site, short, what, p, readBody) {
  await ensureReports(env);
  if (req.method === 'GET' && what === '') {
    const [rows, open] = await env.DB.batch([
      env.DB.prepare('SELECT id,at,vid,kind,text,contact,info,pic,state FROM gp_reports WHERE site=? ORDER BY id DESC LIMIT 200').bind(site),
      env.DB.prepare("SELECT COUNT(*) AS n FROM gp_reports WHERE site=? AND state='open'").bind(site)]);
    return { open: open.results[0].n, rows: rows.results.map(({ vid, ...r }) => ({ ...r, tag: vid.slice(0, 4), label: short + '-' + r.id })) };
  }
  if (req.method === 'GET' && what === 'image') { const r = await env.DB.prepare('SELECT i.img FROM gp_report_img i JOIN gp_reports r ON r.id=i.id WHERE i.id=? AND r.site=?').bind(parseInt(p.get('id'), 10) || 0, site).first(); return { img: r ? r.img : '' }; }
  if (req.method === 'POST' && what === 'set') {
    const b = await readBody(), id = Number.isInteger(b.id) ? b.id : 0;
    if (!['open', 'fixed', 'delete'].includes(b.state)) throw new HttpError(400, 'What should happen to it?');
    if (b.state === 'delete') await env.DB.batch([env.DB.prepare('DELETE FROM gp_report_img WHERE id IN (SELECT id FROM gp_reports WHERE id=? AND site=?)').bind(id, site), env.DB.prepare('DELETE FROM gp_reports WHERE id=? AND site=?').bind(id, site)]);
    else await env.DB.prepare('UPDATE gp_reports SET state=? WHERE id=? AND site=?').bind(b.state, id, site).run();
    return { ok: true };
  }
  throw new HttpError(404, 'Not found.');
}

// Handles everything under /api/. X = { json(data, status), isOwner(), tell(message) }
export async function api(req, env, u, X) {
  const parts = u.pathname.split('/').filter(Boolean).slice(1), p = u.searchParams, area = parts[0];
  try {
    await ensureBase(env);
    if (area === 'board' && req.method === 'GET') return X.json(await readBoard(env, p));
    if (area === 'admin') {
      const ip = await ipHash(req, env);
      if (!(await X.isOwner())) { await limit(env, 'badkey', ip, 30); throw new HttpError(401, 'That admin key is not right.'); }
      const what = parts.slice(1).join('/');
      if (req.method === 'GET' && what === 'pulse') return X.json(await pulse(env, Math.max(0, parseInt(p.get('after'), 10) || 0)));
      if (req.method === 'GET' && what === 'stats') return X.json(await stats(env, p.get('tz')));
      if (req.method === 'GET' && what === 'dashboard') return X.json(await dashboard(env, p.get('tz')));
      if (req.method === 'GET' && what === 'board') { await ensureBoard(env); return X.json({ rows: (await env.DB.prepare('SELECT cid,name,mile,days,hrs,mode,route,type,finished,stats,hidden,removed,first_at,updated_at FROM gp_board WHERE site=? ORDER BY updated_at DESC LIMIT 100').bind(SITE).all()).results }); }
      if (req.method === 'POST' && what === 'board/remove') { const b = await body(req); if (typeof b.cid !== 'string') throw new HttpError(400, 'Which entry?'); await ensureBoard(env); await env.DB.prepare('UPDATE gp_board SET removed=? WHERE cid=?').bind(b.undo ? 0 : 1, b.cid).run(); return X.json({ ok: true }); }
      if (parts[1] === 'reports' && parts.length <= 3) return X.json(await ownerReports(req, env, SITE, 'FT', parts[2] || '', p, () => body(req)));
      throw new HttpError(404, 'Not found.');
    }
    if (req.method === 'POST' && parts.length === 1) {
      if (area === 'report') return X.json(await submitReport(req, env, SITE, 'FT', await body(req, 500000), X.tell));
      if (area === 'visit') { await recordVisit(req, env, await body(req)); return X.json({ ok: true }); }
      if (area === 'ping') { await recordPing(req, env, await body(req)); return X.json({ ok: true }); }
      if (area === 'event') { await recordEvent(req, env, await body(req)); return X.json({ ok: true }); }
      if (area === 'board') return X.json(await submitBoard(req, env, await body(req)));
    }
    throw new HttpError(404, 'Not found.');
  } catch (e) { if (e instanceof HttpError) return X.json({ error: e.message }, e.status); console.error(e); return X.json({ error: 'Something went wrong.' }, 500); }
}
async function body(req, max = 20000) { const t = await req.text(); if (t.length > max) throw new HttpError(413, 'Too large.'); try { const b = JSON.parse(t); if (b && typeof b === 'object') return b; } catch {} throw new HttpError(400, 'The request was not valid JSON.'); }
