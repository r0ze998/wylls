// A made-up world shaped like world 4's night of 2026-12-20/21. No real balance, wallet, host or signature is in here: only the
// SHAPE is taken from the public turn archive of that night (67 provinces, 600 s a turn, 16 regions):
//   - for 11 hours all is well: a region's public seed is out 2-3 turns after a turn began, no province is over 3 turns behind;
//   - then more province-turns fall due than are settled (a new ring had opened, the money ran out) and the lag grows for hours,
//     the slowest region first: it is 7 turns late 160 minutes before the end, while the fastest still looks healthy;
//   - at minute 881 the last turn is settled and nothing ever lands again;
//   - the herald goes on answering "Running", ingest ok, every alarm 0. That is why nobody noticed.
// `freezeWorld(o)` plays it minute by minute; `heraldFetch(world, clock)` answers the herald's routes from it, in process (no
// socket, no port); `purse(m)` is a made-up wallet total that runs dry at the same minute.
import { Buffer } from 'node:buffer';

export const GENESIS = Date.UTC(2026, 11, 20, 2, 57) / 1000; // 2026-12-20 11:57 JST
export const BELL_SECS = 600;
export const REGIONS = 16;
/** The minute the real world stopped (12-21 02:38 JST), and the minute its trouble began (22:57). */
export const STOP_MINUTE = 881;
export const TROUBLE_MINUTE = 660;
export const PROGRAM = 'Eei9CDjPgNPd7wiKv5egHt48XsUHS5ajGbbzM27KmXes'; // public: scripts/devnet/devnet-world4-profile.json
export const SEASON = '9uW8wKQrdVrUMNgFTCW7Rk6spALbeppocbc3cBBG5nwx'; // public: env/world4/status.env.example
export const DEVNET_GENESIS_HASH = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG'; // public: Solana docs, "Clusters"

/** The first `n` provinces of the axial spiral: [{p, q, d}]. */
function spiral(n) {
  const out = [{ p: 0, q: 0, d: 0 }];
  const dirs = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];
  for (let d = 1; out.length < n; d++) {
    let p = 0, q = -d;
    for (const [dp, dq] of dirs) for (let k = 0; k < d && out.length < n; k++) { out.push({ p, q, d }); p += dp; q += dq; }
  }
  return out;
}

/**
 * Play `minutes`. `lateFrom` = the turn after which the keeper falls behind (Infinity: never), `lateRate` = province-turns it
 * still settles an hour then (the clock needs 67 x 6 = 402). Nothing is posted or settled in the minutes stopAt < m < resumeAt.
 * `repair` = turns an hour that every province makes from `resumeAt` on, the one furthest behind first (Infinity: all are made up at once);
 * the newest turns' seeds are posted as they come, but none in the first `seedsAfter` minutes. It stands still again from the minute
 * `stopAgainAt`; `stuck` = {region, from}: that region's provinces settle nothing from that minute on (its wallet is dry).
 */
export function freezeWorld({ minutes = 24 * 60, provinces = 67, early = 45, lateFrom = 65, lateRate = 230, stopAt = STOP_MINUTE, resumeAt = Infinity, repair = Infinity, seedsAfter = 0, stopAgainAt = Infinity, stuck = null } = {}) {
  const land = spiral(provinces).map((x, i) => ({ ...x, region: i % REGIONS, first: i < early ? 0 : Math.min(lateFrom, 65), prio: (i * 37) % provinces }));
  const next = land.map((x) => x.first);
  const byPrio = land.map((_, i) => i).sort((a, b) => land[a].prio - land[b].prio);
  const posted = Array(REGIONS).fill(-1), out = Array(REGIONS).fill(-1); // the newest turn whose seed is out; the newest that can be settled
  const frames = [];
  let budget = 0;
  for (let m = 0; m <= minutes; m++) {
    const clock = Math.floor((m * 60) / BELL_SECS);
    const late = clock > lateFrom && m < resumeAt;
    if (m <= stopAt || (m >= resumeAt && m < stopAgainAt)) {
      // a region's seed can be out once the turn's window has closed; the slowest regions fall behind ~6 turns in 10
      for (let r = 0; r < REGIONS; r++) {
        const lag = 2 + ((clock + r) % 7 === 0 ? 1 : 0) + (late ? Math.floor(((clock - lateFrom) * (1 + (r * 5) % REGIONS)) / 27) : 0);
        out[r] = Math.max(out[r], clock - lag);
        if (m < resumeAt || m >= resumeAt + seedsAfter) posted[r] = out[r];
      }
      const mended = m >= resumeAt && repair < Infinity;
      if (mended) {
        budget = (Number.isFinite(budget) ? budget : 0) + (repair * land.length) / 60;
        const may = (i) => clock >= land[i].first && next[i] <= out[land[i].region] && !(stuck && m >= stuck.from && land[i].region === stuck.region);
        for (; budget >= 1; budget--) { let i = -1; for (let k = 0; k < next.length; k++) if (may(k) && (i < 0 || next[k] < next[i])) i = k; if (i < 0) { budget = 0; break; } next[i] += 1; }
      } else budget = late ? Math.min(budget + lateRate / 60, 12) : Infinity;
      if (!mended) for (const i of byPrio) {
        const { first, region } = land[i];
        while (clock >= first && next[i] <= out[region] && budget >= 1) { next[i] += 1; budget -= 1; if (late) break; }
      }
    }
    frames.push({ clock, posted: [...posted], next: Uint32Array.from(next) });
  }
  return { land, frames };
}

/** A made-up purse of four wallets: 20 SOL at the start, dry when the world stops. → SOL in each */
export const purse = (m) => Array(4).fill(Math.max(0.02, (20 - (m * 19.92) / STOP_MINUTE) / 4));

export const answer = (status, body, headers = {}) => ({ ok: status >= 200 && status < 300, status, type: 'basic', headers: new Headers({ 'content-type': 'application/json', ...headers }),
  text: async () => (typeof body === 'string' ? body : JSON.stringify(body)), json: async () => body });

/** permutation-gateway/src/frontier/join-sponsor.mjs operatorDay(), at unix seconds: {day, resetsAt}. */
export const operatorDay = (now) => { const n = Math.floor((now + 9 * 3600) / 86400); return { day: new Date(n * 86400_000).toISOString().slice(0, 10), resetsAt: (n + 1) * 86400 - 9 * 3600 }; };

/** The herald's public answers at `clock.now` (unix seconds) as a fetch, the players' door included. `seen` collects the paths. */
export function heraldFetch(world, clock, { status = {}, seen = null } = {}) {
  const rings = new Map();
  for (const x of world.land) { if (!rings.has(x.d)) rings.set(x.d, []); rings.get(x.d).push(x); }
  const at = new Map(world.land.map((x, i) => [`${x.p},${x.q}`, i]));
  const frame = () => world.frames[Math.max(0, Math.min(world.frames.length - 1, Math.floor((clock.now - GENESIS) / 60)))];
  return async (url) => {
    const { pathname: path } = new URL(url);
    seen?.push(path);
    const f = frame();
    const open = (x) => f.clock >= x.first;
    let m;
    if (path === '/h/season') return answer(200, { v: 1, programId: PROGRAM, cluster: 'devnet', season: '4', seasonAddress: SEASON, genesisTs: GENESIS, bellSecs: BELL_SECS, statusName: 'Running', latestUnix: clock.now - 2, ringsOpened: rings.size, rMax: 16 });
    // (this is the point: it says that all is well, all the time)
    if (path === '/h/status') return answer(200, { v: 1, alarms: { rewrites: 0, badRecords: 0, clashMismatch: 0, clashUnchecked: 0, writeErrors: 0 }, ingest: { state: 'ok', error: null, failures: 0, sinceMs: null, backlog: 0 }, ws: { open: 1 }, season: { statusName: 'Running' }, ...status });
    if (path === '/h/world') return answer(200, { v: 1, ringsOpened: rings.size, provinces: world.land.filter(open).length, rings: [...rings].map(([d, l]) => ({ d, provinces: l.filter(open).length, size: l.length })) });
    if ((m = /^\/h\/world\/ring\/(\d+)$/.exec(path))) return rings.has(Number(m[1])) ? answer(200, { v: 1, d: Number(m[1]), provinces: rings.get(Number(m[1])).filter(open).map((x) => ({ p: x.p, q: x.q, region: x.region, openedBell: x.first })) }) : answer(404, { error: 'NoSuchRing' });
    if ((m = /^\/h\/province\/(-?\d+,-?\d+)\/latest$/.exec(path))) return at.has(m[1]) && open(world.land[at.get(m[1])]) ? answer(200, { v: 1, key: `pv:${m[1]}`, bell: f.next[at.get(m[1])], slot: 1 }) : answer(404, { error: 'NoSuchProvince' });
    if ((m = /^\/h\/bell\/(\d+)\/region\/(\d+)$/.exec(path))) return Number(m[2]) < REGIONS && Number(m[1]) <= f.posted[Number(m[2])] ? answer(200, { v: 1, bell: Number(m[1]), region: Number(m[2]) }) : answer(404, { code: 'NotYet' });
    // the gateway behind the herald: the operator's day (it changes at midnight in Japan), and a blockhash that it has just read from the chain
    if (path === '/gw/f/sponsor/join') return answer(200, { on: true, ...operatorDay(clock.now), available: true, requireGuest: true });
    if (path === '/gw/f/relay') return answer(200, { feePayer: 'made-up', blockhash: `made-up-${clock.now}`, lastValidBlockHeight: Math.floor(clock.now * 2.5) + 150, programId: PROGRAM, quota: { left: 40 } });
    return answer(404, { error: 'nope' });
  };
}

/** The chain at `clock.now`: genesis hash, slot, the made-up purse, every province's next turn. `calls` collects the methods. */
export function chainFetch(world, clock, { calls = null, sol = purse } = {}) {
  let n = 0;
  return async (_url, init) => {
    const { method } = JSON.parse(init.body);
    calls?.push(method);
    const minute = Math.max(0, Math.floor((clock.now - GENESIS) / 60)), f = world.frames[Math.min(world.frames.length - 1, minute)];
    const row = (next) => { const b = Buffer.alloc(4); b.writeUInt32LE(next); return { pubkey: 'x', account: { data: [b.toString('base64'), 'base64'] } }; };
    const result = { getGenesisHash: () => DEVNET_GENESIS_HASH, getSlot: () => 1, getBalance: () => ({ value: Math.round(sol(minute)[n++ % 4] * 1e9) }), getProgramAccounts: () => [...f.next].filter((_, i) => f.clock >= world.land[i].first).map(row) }[method]();
    return answer(200, { jsonrpc: '2.0', id: 1, result });
  };
}
