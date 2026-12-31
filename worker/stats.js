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

// ---------- keeping inside Cloudflare's free daily allowance (5 million rows read; the same block in all four games' servers) ----------
// Every row a query looks at counts, so nothing that repeats may recount old rows: limits keep one counter each, and the owner's numbers are
// worked out once in a while and kept in gp_cache. Each saved number may spend SPEND rows a day; past that it is refreshed every half hour only,
// so a dashboard left open all day cannot use the allowance up.
const MIN = 60_000, SPEND = 150_000;
let saverReady = null;
function ensureSaver(env) {
  return (saverReady ||= env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS gp_limits (k TEXT PRIMARY KEY, day INTEGER NOT NULL, n INTEGER NOT NULL) WITHOUT ROWID'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS gp_cache (k TEXT PRIMARY KEY, at INTEGER NOT NULL, day INTEGER NOT NULL, spent INTEGER NOT NULL, v TEXT NOT NULL) WITHOUT ROWID'),
  ]).catch((e) => { saverReady = null; throw e; }));
}
// Counts the attempt and rejects it if this visitor is over the limit for the day (days start at midnight UTC).
async function limit(env, kind, ip, max) {
  await ensureSaver(env);
  const day = Math.floor(Date.now() / DAY);
  const row = await env.DB.prepare(
    'INSERT INTO gp_limits VALUES (?1,?2,1) ON CONFLICT(k) DO UPDATE SET n=CASE WHEN day=?2 THEN n+1 ELSE 1 END, day=?2 WHERE day<>?2 OR n<?3 RETURNING n'
  ).bind(`${kind}|${ip}`, day, max).first();
  if (!row) throw new HttpError(429, 'Daily limit reached. Try again tomorrow.');
  if (Math.random() < 0.002) await env.DB.prepare('DELETE FROM gp_limits WHERE day<?').bind(day - 1).run();
}
// `today` (the owner's midnight) must match; `stamp` may change to ask for fresh numbers sooner. make(all) runs its queries through all(), which counts the rows.
async function remember(env, name, ms, today, stamp, make) {
  await ensureSaver(env);
  const now = Date.now(), day = Math.floor(now / DAY), row = await env.DB.prepare('SELECT * FROM gp_cache WHERE k=?').bind(name).first();
  const spent = row && row.day === day ? row.spent : 0;
  if (row) { try { const c = JSON.parse(row.v), age = now - row.at; if (c.today === today && (spent > SPEND ? age < 30 * MIN : age < ms && c.stamp === stamp)) return c.data; } catch {} }
  let rows = 0;
  const data = await make(async (...list) => { const r = await env.DB.batch(list); for (const x of r) rows += x.meta?.rows_read || 0; return r.map((x) => x.results); });
  await env.DB.prepare('INSERT INTO gp_cache VALUES (?1,?2,?3,?4,?5) ON CONFLICT(k) DO UPDATE SET at=?2, day=?3, spent=?4, v=?5').bind(name, now, day, spent + rows, JSON.stringify({ today, stamp, data })).run();
  return data;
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
  // the first check (after=0) only needs to know where the list ends, not to count it all
  const row = after ? await env.DB.prepare("SELECT COUNT(*) AS visits, COALESCE(SUM(is_new),0) AS fresh, (SELECT MAX(n) FROM visits) AS latest FROM visits WHERE n>?1 AND (?2='' OR site=?2)").bind(after, site).first()
    : { visits: 0, fresh: 0, latest: (await env.DB.prepare('SELECT MAX(n) AS n FROM visits').first()).n };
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
  const month0 = today - 29 * DAY, [last] = (await q('SELECT MAX(n) AS n FROM visits').all()).results;
  const long = await remember(env, `visits:${site}`, 10 * MIN, today, 0, async (all) => {
    const [[t], daily, sources] = await all(
      q("SELECT COUNT(CASE WHEN at>=?2 THEN 1 END) AS wn, COUNT(DISTINCT CASE WHEN at>=?2 THEN visitor END) AS wp, COUNT(CASE WHEN at>=?3 THEN 1 END) AS mn, COUNT(DISTINCT CASE WHEN at>=?3 THEN visitor END) AS mp, COUNT(*) AS an, COUNT(DISTINCT visitor) AS ap FROM visits WHERE (?1='' OR site=?1)", site, today - 6 * DAY, month0),
      q("SELECT CAST((at-?1)/86400000 AS INTEGER) AS day, COUNT(*) AS visits, SUM(is_new) AS fresh FROM visits WHERE at>=?1 AND (?2='' OR site=?2) GROUP BY day", first, site),
      q("SELECT source AS name, COUNT(*) AS n FROM visits WHERE at>=?1 AND (?2='' OR site=?2) GROUP BY source ORDER BY n DESC LIMIT 8", month0, site));
    return { week: { visits: t.wn, visitors: t.wp }, month: { visits: t.mn, visitors: t.mp }, all: { visits: t.an, visitors: t.ap }, daily, sources };
  });
  // counted again only when somebody new has come in
  const [day, recent] = await remember(env, `visits-today:${site}`, 10 * MIN, today, last.n || 0, (all) => all(
    q("SELECT COUNT(*) AS visits, COUNT(DISTINCT visitor) AS visitors, COALESCE(SUM(is_new),0) AS fresh FROM visits WHERE at>=?1 AND (?2='' OR site=?2)", today, site),
    q("SELECT at, is_new, source, site FROM visits WHERE ?1='' OR site=?1 ORDER BY n DESC LIMIT 10", site)));
  const { week, month, all, daily, sources } = long, { fresh: freshToday, ...dayRow } = day[0];
  const byDay = new Map(daily.map((d) => [d.day, d])).set(13, { visits: dayRow.visits, fresh: freshToday });
  return {
    today: dayRow, week, month, all,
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
const EVENT_KINDS = new Set(['start', 'resume', 'char', 'preset', 'finish', 'hospital', 'fall', 'lowfps', 'milestone']);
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
  const known = await env.DB.prepare('SELECT last_at, q, mode FROM gp_sessions WHERE sid=?').bind(sid).first();
  if (!known) { try { await limit(env, 'gp:new', await ipHash(req, env), 60); } catch (e) { if (e instanceof HttpError) return; throw e; } }
  const vid = await sha(env.SALT + 'gp:' + site + ':' + raw);
  const device = pick(b.device, ['phone', 'tablet', 'desktop']), q = pick(b.q, ['low', 'med', 'high', 'ultra']), mode = pick(b.mode, ['peaceful', 'challenge']);
  // The games say hello every 30 s. Writing every second one is enough: a player counts as online for 2 minutes.
  if (known && now - known.last_at < 45_000 && known.q === q && known.mode === mode) return;
  const mile = Math.min(Math.max(Number(b.mile) || 0, 0), TRAIL);
  await env.DB.prepare(
    'INSERT INTO gp_sessions (sid,site,vid,first_at,last_at,device,q,mode,mile) VALUES (?1,?2,?3,?4,?4,?5,?6,?7,?8) ' +
    'ON CONFLICT(sid) DO UPDATE SET last_at=?4, q=?6, mode=?7, mile=CASE WHEN ?8>0 THEN ?8 ELSE mile END, pings=pings+1 WHERE ?4-last_at>=5000'
  ).bind(sid, site, vid, now, device, q, mode, mile).run();
}

// Keeps a handful of short, plain fields so nothing odd can be stored.
function cleanData(d) {
  const out = {};
  if (!d || typeof d !== 'object' || Array.isArray(d)) return out;
  for (const [k, v] of Object.entries(d).slice(0, 22)) {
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

// Time really played: a stored ping is about a minute of play, so a phone tab that slept overnight does not count as a day of play.
const PLAY = 'MIN(last_at-first_at, pings*75000)', playMs = (r) => Math.min(r.last_at - r.first_at, (r.pings || 1) * 75_000);
async function dashboard(env, tz, only) {
  const site = GAME_SITES.has(only) ? only : SITE;
  await ensureStats(env);
  const now = Date.now();
  const shift = Math.min(Math.max(parseInt(tz, 10) || 0, -900), 900) * 60_000;
  const today = Math.floor((now - shift) / DAY) * DAY + shift;
  const STEP = 10 * MIN, first = today - 13 * DAY, week = today - 6 * DAY, month = today - 29 * DAY;
  const q = (sql, ...args) => env.DB.prepare(sql).bind(...args);
  const count = (rows, key) => {
    const m = new Map();
    for (const r of rows) { let d; try { d = JSON.parse(r.data); } catch { continue; } const v = d[key]; if (v === undefined || v === '') continue; m.set(String(v), (m.get(String(v)) || 0) + 1); }
    return [...m].map(([name, n]) => ({ name, n })).sort((x, y) => y.n - x.n).slice(0, 12);
  };
  const [onlineRows, last] = await Promise.all([
    q('SELECT sid, vid, device, q, mode, mile, first_at, last_at, pings FROM gp_sessions WHERE site=?1 AND last_at>?2 ORDER BY first_at DESC LIMIT 60', site, now - ONLINE_MS).all(),
    q('SELECT MAX(n) AS n FROM gp_events').first(),
  ]);
  // Who is on is read every time. The rest comes from remember(): today's play every 2 minutes, the activity list when something happened, history every 10.
  const [todayPlay, recentHikers, long, visits] = await Promise.all([
    remember(env, `today:${site}`, 2 * MIN, today, 0, async (all) => {
      const [rows] = await all(q('SELECT vid, first_at, last_at, pings FROM gp_sessions WHERE site=?1 AND last_at>=?2 LIMIT 20000', site, today));
      const mine = rows.filter((r) => r.first_at >= today), long = mine.map(playMs).filter((ms) => ms > 0);
      // people on at the same moment, in 10-minute steps since the owner's midnight
      const steps = Math.max(1, Math.ceil((now - today) / STEP)), series = new Array(steps).fill(0);
      for (const s of rows) {
        const a = Math.max(0, Math.floor((Math.max(s.first_at, s.last_at - playMs(s)) - today) / STEP)), z = Math.min(steps - 1, Math.floor((s.last_at + 60_000 - today) / STEP));
        for (let i = a; i <= z; i++) series[i]++;
      }
      return { series, day: { sessions: mine.length, players: new Set(mine.map((r) => r.vid)).size, avg_ms: long.length ? long.reduce((a, b) => a + b, 0) / long.length : 0, max_ms: long.reduce((a, b) => Math.max(a, b), 0) } };
    }),
    // the + keeps SQLite on the newest-first order, so it stops after 60 rows instead of sorting them all
    remember(env, `feed:${site}`, 2 * MIN, today, last.n || 0, async (all) => withHikers(env, (await all(q('SELECT e.at, e.kind, e.data, s.vid, s.device, s.q, s.mode, s.mile, s.first_at, s.last_at FROM gp_events e LEFT JOIN gp_sessions s ON s.sid=e.sid WHERE +e.site=?1 ORDER BY e.n DESC LIMIT 60', site)))[0])),
    // one pass over the sessions and one over the events, added up here, instead of a pass for every table on the page
    remember(env, `play2:${site}`, 10 * MIN, today, 0, async (all) => {
      await ensureBoard(env);
      const [[t], daily, mix, evs, chars, starts, marks, far] = await all(
        q(`SELECT ${[['w', 'first_at>=?2'], ['m', 'first_at>=?3'], ['e', '1']].map(([k, c]) => `COUNT(CASE WHEN ${c} THEN 1 END) AS ${k}s, COUNT(DISTINCT CASE WHEN ${c} THEN vid END) AS ${k}p, COALESCE(AVG(CASE WHEN ${c} AND last_at>first_at THEN ${PLAY} END),0) AS ${k}v, COALESCE(MAX(CASE WHEN ${c} THEN ${PLAY} END),0) AS ${k}x`).join(', ')} FROM gp_sessions WHERE site=?1`, site, week, month),
        q('SELECT CAST((first_at-?2)/86400000 AS INTEGER) AS d, COUNT(*) AS sessions, COUNT(DISTINCT vid) AS players FROM gp_sessions WHERE site=?1 AND first_at>=?2 GROUP BY d', site, first),
        q('SELECT device, q, mode, first_at>=?2 AS lately, COUNT(*) AS n FROM gp_sessions WHERE site=?1 GROUP BY 1,2,3,4', site, month),
        q('SELECT kind, CASE WHEN at>=?2 THEN CAST((at-?2)/86400000 AS INTEGER) ELSE -1 END AS d, COUNT(*) AS n FROM gp_events WHERE site=?1 GROUP BY kind, d', site, month),
        q("SELECT data FROM gp_events WHERE site=?1 AND kind='char' AND at>=?2 ORDER BY n DESC LIMIT 1500", site, month),
        q("SELECT data FROM gp_events WHERE site=?1 AND kind='start' AND at>=?2 ORDER BY n DESC LIMIT 1500", site, month),
        q("SELECT data FROM gp_events WHERE site=?1 AND kind='milestone' AND at>=?2 ORDER BY n DESC LIMIT 1500", site, month),
        // how far people get: one count per hiker, by the miles they have made on foot
        q('SELECT CAST(mile/100 AS INTEGER) AS b, COUNT(*) AS n FROM gp_board WHERE site=?1 AND removed=0 GROUP BY 1', site));
      const span3 = (k) => ({ sessions: t[k + 's'], players: t[k + 'p'], avg_ms: t[k + 'v'], max_ms: t[k + 'x'] });
      const add = (rows, key) => { const m = new Map(); for (const r of rows) if (r[key] !== '') m.set(r[key], (m.get(r[key]) || 0) + r.n); return [...m].map(([name, n]) => ({ name, n })).sort((x, y) => y.n - x.n || (x.name < y.name ? -1 : 1)); };
      const lately = mix.filter((r) => r.lately), kinds = {}, evByDay = {};
      for (const e of evs) {
        const k = (kinds[e.kind] ||= { kind: e.kind, total: 0, today: 0, week: 0, month: 0 });
        k.total += e.n; if (e.d >= 0) k.month += e.n; if (e.d >= 23) k.week += e.n; if (e.d >= 29) k.today += e.n;      // day 29 is today
        if (e.d >= 16) (evByDay[e.kind] ||= {})[e.d - 16] = e.n;
      }
      const tally = (rows, keys) => Object.fromEntries(keys.map((k) => [k, count(rows, k)]));
      return { week: span3('w'), month: span3('m'), all: span3('e'), daily, kinds, evByDay, progress: add(far, 'b'),
        devices: add(lately, 'device'), quality: add(lately, 'q'), modes: add(lately, 'mode'),
        chars: tally(chars, ['sex', 'age', 'size', 'hair', 'beard', 'top', 'hat']), starts: tally(starts, ['mode', 'type', 'route', 'preset', 'dog', 'pack', 'tent', 'sec']), marks: tally(marks, ['what', 'to']) };
    }),
    stats(env, tz, site),
  ]);
  const { series } = todayPlay, { kinds, evByDay } = long;
  const byDay = new Map(long.daily.map((d) => [d.d, d])).set(13, todayPlay.day);
  const days = Array.from({ length: 14 }, (_, i) => ({
    at: first + i * DAY, sessions: byDay.get(i)?.sessions || 0, players: byDay.get(i)?.players || 0,
    chars: evByDay.char?.[i] || 0, starts: evByDay.start?.[i] || 0, finished: evByDay.finish?.[i] || 0,
  }));
  const buckets100 = Array.from({ length: 12 }, (_, i) => ({ from: i * 100, n: long.progress.find((p) => p.name === i)?.n || 0 }));
  const onlineHikers = await withHikers(env, onlineRows.results);
  return {
    now, today: today, online: onlineHikers.map((s) => ({ ...s, mins: Math.max(0, Math.round((now - Math.max(s.first_at, s.last_at - playMs(s))) / 60_000)) })),
    peak: Math.max(0, ...series), series, step: STEP,
    spans: { today: todayPlay.day, week: long.week, month: long.month, all: long.all }, kinds, days, progress: buckets100,
    devices: long.devices, quality: long.quality, modes: long.modes,
    chars: { total: kinds.char?.total || 0, ...long.chars },
    starts: long.starts, marks: long.marks,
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
const STAT_KEYS = ['hiked', 'up', 'down', 'nights', 'meals', 'shelters', 'falls', 'hospital', 'drinks', 'noRush', 'privies', 'catholes', 'offMi', 'yellow', 'aqua', 'walkH', 'pos', 'sec', 'selfies', 'tunes', 'noro', 'zero', 'raids', 'hangs', 'bw', 'bw0', 'bwLo', 'bwHi'];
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
  const finished = b.finished === true && mile >= TRAIL - 8 && hrs >= mile / 25 ? 1 : 0;   // nobody averages 25 mph: a record runner at full speed reaches about 20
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
  const tab = pick(p.get('tab'), ['furthest', 'fastest', 'thru', 'fkt', 'falls']) || 'furthest';
  const race = tab === 'fastest' || tab === 'thru' || tab === 'fkt';   // finishers by time: thru = ordinary hikers, fkt = record attempts, fastest = both (games not refreshed yet)
  const mode = pick(p.get('mode'), ['peaceful', 'challenge']);
  const me = /^[A-Za-z0-9-]{12,64}$/.test(p.get('me') || '') ? p.get('me') : '';
  const limitN = Math.min(Math.max(parseInt(p.get('limit') || '50', 10) || 50, 1), 100);
  const where = "site=?1 AND removed=0 AND hidden=0" + (mode ? ' AND mode=?2' : '') + (race ? ' AND finished=1' : '') + (tab === 'fkt' ? " AND type='fkt'" : tab === 'thru' ? " AND type<>'fkt'" : '');
  const order = race ? 'hrs ASC, updated_at ASC' : tab === 'falls' ? "CAST(json_extract(stats,'$.falls') AS REAL) DESC, mile DESC" : 'mile DESC, finished DESC, days ASC, first_at ASC';
  const bind = mode ? [site, mode] : [site];
  const cols = 'cid,name,mile,days,hrs,mode,route,type,finished,stats,updated_at';
  const rows = (await env.DB.prepare(`SELECT ${cols} FROM gp_board WHERE ${where} ORDER BY ${order} LIMIT ${limitN}`).bind(...bind).all()).results;
  const total = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM gp_board WHERE ${where}`).bind(...bind).first()).n;
  const shape = (r, rank) => { let s = {}; try { s = JSON.parse(r.stats); } catch {} return { rank, id: r.cid === me ? me : '', name: r.name, mile: r.mile, days: r.days, hrs: r.hrs, mode: r.mode, route: r.route, type: r.type, finished: !!r.finished, falls: s.falls || 0, hospital: s.hospital || 0, nights: s.nights || 0, updated: r.updated_at }; };
  const list = rows.map((r, i) => shape(r, i + 1));
  let mine = null;
  if (me) {
    const r = await env.DB.prepare(`SELECT ${cols} FROM gp_board WHERE cid=?1 AND site=?2 AND removed=0 AND hidden=0`).bind(me, site).first();
    if (r && (!mode || r.mode === mode) && (!race || (r.finished && (tab === 'fastest' || (r.type === 'fkt') === (tab === 'fkt'))))) {
      let ahead;
      if (race) ahead = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM gp_board WHERE ${where} AND hrs<?${bind.length + 1}`).bind(...bind, r.hrs).first()).n;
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
    env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_gp_reports_vid ON gp_reports(vid)'),
  ]).then(async () => {                                                  // the owner's answer (2026-12-29)
    const has = new Set((await env.DB.prepare('PRAGMA table_info(gp_reports)').all()).results.map((c) => c.name));
    for (const [c, t] of [['reply', "TEXT NOT NULL DEFAULT ''"], ['reply_at', 'INTEGER NOT NULL DEFAULT 0'], ['seen_at', 'INTEGER NOT NULL DEFAULT 0']]) if (!has.has(c)) await env.DB.prepare(`ALTER TABLE gp_reports ADD COLUMN ${c} ${t}`).run().catch((e) => { if (!/duplicate column/i.test(String(e))) throw e; });
  }).catch((e) => { reportsReady = null; throw e; }));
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
// POST /api/report/answers { visitor, seen: [ids] } = this browser's own reports with the owner's answers; `seen` = answers the player has read
async function reportAnswers(env, site, short, b) {
  if (typeof b.visitor !== 'string' || !/^[A-Za-z0-9-]{16,64}$/.test(b.visitor)) return { rows: [] };
  await ensureReports(env); const vid = await sha(env.SALT + 'gp:' + site + ':' + b.visitor), seen = Array.isArray(b.seen) ? b.seen.filter(Number.isInteger).slice(0, 10) : [];
  if (seen.length) await env.DB.batch(seen.map((id) => env.DB.prepare("UPDATE gp_reports SET seen_at=? WHERE id=? AND vid=? AND site=? AND reply!='' AND seen_at=0").bind(Date.now(), id, vid, site)));
  const { results } = await env.DB.prepare('SELECT id,at,text,state,reply,reply_at,seen_at FROM gp_reports WHERE vid=? AND site=? ORDER BY id DESC LIMIT 10').bind(vid, site).all();
  const mine = await env.DB.prepare('SELECT COUNT(*) AS n FROM gp_reports WHERE vid=? AND site=?').bind(vid, site).first();          // for the badge of honor
  return { total: mine.n, rows: results.map((r) => ({ id: r.id, label: short + '-' + r.id, at: r.at, text: r.text.slice(0, 400), state: r.state, reply: r.reply, seen: r.seen_at ? 1 : 0 })) };
}
async function ownerReports(req, env, site, short, what, p, readBody) {
  await ensureReports(env);
  if (req.method === 'GET' && what === '') {
    const [rows, open] = await env.DB.batch([
      env.DB.prepare('SELECT id,at,vid,kind,text,contact,info,pic,state,reply,reply_at,seen_at,(SELECT COUNT(*) FROM gp_reports q WHERE q.vid=gp_reports.vid AND q.site=gp_reports.site AND LENGTH(q.vid)>0) AS sent FROM gp_reports WHERE site=? ORDER BY id DESC LIMIT 200').bind(site),
      env.DB.prepare("SELECT COUNT(*) AS n FROM gp_reports WHERE site=? AND state='open'").bind(site)]);
    return { open: open.results[0].n, rows: rows.results.map(({ vid, ...r }) => ({ ...r, tag: vid.slice(0, 4), label: short + '-' + r.id })) };
  }
  if (req.method === 'GET' && what === 'image') { const r = await env.DB.prepare('SELECT i.img FROM gp_report_img i JOIN gp_reports r ON r.id=i.id WHERE i.id=? AND r.site=?').bind(parseInt(p.get('id'), 10) || 0, site).first(); return { img: r ? r.img : '' }; }
  if (req.method === 'POST' && what === 'reply') {                      // { id, text, fixed }: the player reads it in the game. An empty text takes it back
    const b = await readBody(), id = Number.isInteger(b.id) ? b.id : 0, text = reportText(b.text, 1500), row = await env.DB.prepare('SELECT vid FROM gp_reports WHERE id=? AND site=?').bind(id, site).first();
    if (!row) throw new HttpError(404, 'That report is gone.'); if (text && !row.vid) throw new HttpError(400, 'This report came without a browser number, so an answer cannot find its way. Use their email if they left one.');
    await env.DB.prepare("UPDATE gp_reports SET reply=?, reply_at=?, seen_at=0, state=CASE WHEN ? THEN 'fixed' ELSE state END WHERE id=? AND site=?").bind(text, text ? Date.now() : 0, b.fixed === true ? 1 : 0, id, site).run();
    return { ok: true };
  }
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
    if (req.method === 'POST' && area === 'report' && parts[1] === 'answers' && parts.length === 2) return X.json(await reportAnswers(env, SITE, 'FT', await body(req)));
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
