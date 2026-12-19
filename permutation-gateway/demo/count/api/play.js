// Play counts for the walletless demo. POST {event, id, ref, ts, lang};
// GET a per-day summary plus the cumulative unique browsers. No cookies,
// no browser ids in the response. `players` is the number to read for the
// cumulative player goal: one browser counts once, on any day.
//
// Storage is Upstash Redis over its REST API (Vercel KV sets the same names).
// Set either pair on the Vercel project. If neither pair is set, POST stores
// nothing and GET returns players: null. The game does not depend on this.
//
//   KV_REST_API_URL + KV_REST_API_TOKEN
//   UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN
//
// Add this file to the existing wylls-site project as api/play.js. Do not
// deploy this directory in place of that project: the site is already there.
// The Pages build calls https://wylls-site.vercel.app/api/play

const DAY_SEC = 400 * 24 * 60 * 60;
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
  'cache-control': 'no-store',
};

export function storageEnv() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
  return url && token ? { url: url.replace(/\/$/, ''), token } : null;
}

/** `{event, id, ref}` or null. `ts` and `lang` are accepted and not stored. */
export function sanitize(data) {
  if (!data || (data.event !== 'start' && data.event !== 'finish')) return null;
  if (typeof data.id !== 'string' || !/^[0-9a-f]{16,32}$/.test(data.id)) return null;
  if (data.ts != null && typeof data.ts !== 'number') return null;
  if (data.lang != null && typeof data.lang !== 'string') return null;
  const ref = typeof data.ref === 'string' ? data.ref.replace(/[^A-Za-z0-9._-]/g, '').slice(0, 64) : '';
  return { event: data.event, id: data.id, ref };
}

export function dayOf(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

export function memoryStore() {
  const sets = new Map();
  const bag = key => {
    let s = sets.get(key);
    if (!s) { s = new Set(); sets.set(key, s); }
    return s;
  };
  return {
    async pipeline(commands) {
      return commands.map(([cmd, key, a]) => {
        if (cmd === 'SADD') { const s = bag(key); const n = s.size; s.add(String(a)); return s.size - n; }
        if (cmd === 'SMEMBERS') return [...(sets.get(key) ?? [])];
        if (cmd === 'SCARD') return sets.get(key)?.size ?? 0;
        if (cmd === 'EXPIRE') return 1;
        throw new Error(`unknown ${cmd}`);
      });
    },
  };
}

export function redisStore(fetchImpl = globalThis.fetch, env = storageEnv()) {
  if (!env) return null;
  return {
    async pipeline(commands) {
      const r = await fetchImpl(`${env.url}/pipeline`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.token}`, 'content-type': 'application/json' },
        body: JSON.stringify(commands),
      });
      if (!r.ok) throw new Error('store');
      const rows = await r.json();
      if (!Array.isArray(rows)) throw new Error('store');
      return rows.map(x => x?.result);
    },
  };
}

const ALL_KEYS = Object.freeze({ start: 'wylls:play:players', finish: 'wylls:play:finishers' });

export async function record(store, ev, now = Date.now()) {
  const day = dayOf(now);
  const ref = ev.ref || '-';
  const idKey = `wylls:play:d:${day}:${ev.event}:${ref}`;
  await store.pipeline([
    ['SADD', 'wylls:play:days', day],
    ['SADD', `wylls:play:d:${day}:refs`, ref],
    ['SADD', idKey, ev.id],
    ['SADD', ALL_KEYS[ev.event], ev.id],
    ['EXPIRE', idKey, DAY_SEC],
    ['EXPIRE', `wylls:play:d:${day}:refs`, DAY_SEC],
  ]);
}

/** Last `n` days that have events, newest first, plus all-time unique browsers. Ids are not returned. */
export async function summarize(store, n = 14, now = Date.now()) {
  const want = Math.max(1, Math.min(90, Number(n) || 14));
  const [days, players, finishers] = await store.pipeline([
    ['SMEMBERS', 'wylls:play:days'],
    ['SCARD', ALL_KEYS.start],
    ['SCARD', ALL_KEYS.finish],
  ]);
  const today = dayOf(now);
  const cutoff = dayOf(now - (want - 1) * 86400000);
  const list = (Array.isArray(days) ? days : []).filter(d => typeof d === 'string' && d >= cutoff && d <= today).sort().reverse();
  const out = [];
  for (const day of list) {
    const [refs] = await store.pipeline([['SMEMBERS', `wylls:play:d:${day}:refs`]]);
    const names = (Array.isArray(refs) ? refs : []).filter(r => typeof r === 'string').sort();
    const cmds = [];
    for (const ref of names) {
      cmds.push(['SCARD', `wylls:play:d:${day}:start:${ref}`], ['SCARD', `wylls:play:d:${day}:finish:${ref}`]);
    }
    const cards = cmds.length ? await store.pipeline(cmds) : [];
    const byRef = {};
    let start = 0, finish = 0;
    names.forEach((ref, i) => {
      const s = Number(cards[i * 2]) || 0, f = Number(cards[i * 2 + 1]) || 0;
      byRef[ref] = { start: s, finish: f };
      start += s; finish += f;
    });
    out.push({ day, start, finish, refs: byRef });
  }
  return { ok: true, configured: true, players: Number(players) || 0, finishers: Number(finishers) || 0, days: out };
}

function json(status, body) {
  return { status, headers: { ...CORS, 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify(body) };
}

async function readBody(req) {
  if (typeof req.body === 'string') return req.body;
  if (Buffer.isBuffer(req.body)) return req.body.toString('utf8');
  if (req.body && typeof req.body === 'object') return JSON.stringify(req.body);
  if (req[Symbol.asyncIterator]) {
    const chunks = [];
    for await (const c of req) chunks.push(typeof c === 'string' ? Buffer.from(c) : c);
    return Buffer.concat(chunks).toString('utf8');
  }
  return '';
}

/** `{method, url, body}` → `{status, headers, body}`. `store` null means "read env". */
export async function handle(req, deps = {}) {
  const method = String(req.method || 'GET').toUpperCase();
  if (method === 'OPTIONS') return { status: 204, headers: CORS, body: '' };
  const store = deps.store !== undefined ? deps.store : redisStore(deps.fetch);
  if (method === 'GET') {
    let days = 14;
    try { days = Number(new URL(req.url || '/', 'https://play.local').searchParams.get('days')) || 14; } catch { days = 14; }
    if (!store) return json(200, { ok: true, configured: false, players: null, finishers: null, days: [] });
    try { return json(200, await summarize(store, days, deps.now?.() ?? Date.now())); }
    catch { return json(200, { ok: true, configured: true, players: null, finishers: null, days: [], error: 'store' }); }
  }
  if (method !== 'POST') return json(405, { ok: false, error: 'method' });
  const raw = await readBody(req);
  if (raw.length > 512) return json(400, { ok: false, error: 'too large' });
  let data = null;
  try { data = JSON.parse(raw || 'null'); } catch { return json(400, { ok: false, error: 'bad json' }); }
  const ev = sanitize(data);
  if (!ev) return json(400, { ok: false, error: 'bad event' });
  if (!store) return json(200, { ok: true, stored: false });
  try {
    await record(store, ev, deps.now?.() ?? Date.now());
    return json(200, { ok: true, stored: true });
  } catch { return json(200, { ok: true, stored: false }); }
}

export default async function handler(req, res) {
  const node = typeof res?.setHeader === 'function';
  const out = await handle(node ? { method: req.method, url: req.url, body: await readBody(req) } : { method: req.method, url: req.url, body: await req.text() });
  if (!node) return new Response(out.body, { status: out.status, headers: out.headers });
  for (const [k, v] of Object.entries(out.headers)) res.setHeader(k, v);
  res.status(out.status).send(out.body ?? '');
}
