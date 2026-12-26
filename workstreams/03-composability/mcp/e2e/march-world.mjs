// (2026-12-26, launch) A MARCH FROM END TO END on this machine: the simulated World 4 and its scripted operator
// (permutation-gateway/screens/w4: World 4's own season numbers, land, keeps and battles, in memory), the REAL public MCP
// server in front of them on a loopback port, and a player's REAL local bridge (src/play-bridge.mjs) that talks to that
// server and reads that world. No chain, no network beyond 127.0.0.1, no installed package.
// KEY-FREE: nobody here has a key. What a player or the operator's payer "signs" is a fixed stand-in that names them and
// the message (screens/w4/operator.mjs `standIn`), and this gateway compares messages byte for byte, never a signature.
//
// What the operator of screens/w4 does not serve is served here: the village acts, as its own march route does it, the fee payer
// for an entry, and a later end of a player's session key. No entry lands here by itself: a player's client accepts only the
// relay's real signature on one (a test lets somebody in with `enter`).
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createW4, GENESIS_TS, FIRST_TURN, TURN_SECS } from '../../../../permutation-gateway/screens/w4/world.mjs';
import { HOST, GATEWAY as OPERATOR, address, standIn, operatorOf } from '../../../../permutation-gateway/screens/w4/operator.mjs';
import { provinceDistance, REACH_PROVINCES } from '../../../../permutation-gateway/src/frontier/local-play-operator-march.mjs';
import { createHerald } from '../../../../permutation-server/web/frontier/herald.mjs';
import { parseTransaction, wireTransaction } from '../../../../permutation-server/web/sdk/solana-tx.mjs';
import { playServer, GATEWAY, HERALD } from '../test/play-fixture.mjs';
import { createRemote } from '../src/play-remote.mjs';
import { createBridge } from '../src/play-bridge.mjs';

/** An address that only sends its visitors on to the world's own, as node's fetch gives it: followed, refused or handed over, as the caller says (`redirect`). */
export const SENDS_ON = 'https://world.example';
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const freeSite = v => Array.from({ length: v.siteCount }, (_, s) => s).find(s => v.siteMirror[s].state === 0);
/** Keeps of other nations within `d` provinces of `x` that can be taken at all (those of the heartland cannot). */
export const keepsNear = (w, x, nation, d = REACH_PROVINCES) => w.provinces().filter(v => v.keep.tile !== null && !(v.keep.flags & 1) && v.keep.holder !== nation && provinceDistance(v, x) <= d);
/** Every keep but those of `keep` is too strong for anybody here. */
export const onlyKeeps = (w, keep) => { for (const v of w.provinces()) v.keep.troops = keep.some(k => k.p === v.p && k.q === v.q) ? Math.min(v.keep.troops, 100) : 5_000; };

/**
 * → `{w, op, clock, server, player, bridge, ask, until, pass, close}`. `clock.t`: the world's time in seconds (nothing moves by
 * itself; half a second is in it from the start on, as no real clock stands at a whole one); `op`: the operator (`op.over`: its switches, `op.seen.marches`: what it was asked); `mode`, `limits`: the server's
 * play settings, `worldUrl`: the world's address as it names it; `keeper()`: seconds after a turn's end until a province is resolved.
 */
export async function marchWorld({ seed = 'w4', turn = FIRST_TURN + 1, into = 400, keeper = null, mode = 'on', limits = {}, worldUrl = HOST } = {}) {
  const real = globalThis.fetch, clock = { t: GENESIS_TS + TURN_SECS * turn + into + 0.5 };
  const w = await createW4({ seed, now: () => clock.t, ...(keeper ? { resolveAfter: keeper } : {}) }), op = operatorOf(w, clock);
  const landed = new Map(), acts = [];
  function act(body) {
    const wire = Buffer.from(body.transaction_b64, 'base64'), tx = parseTransaction(wire), [payer, session] = tx.accountKeys, dry = w.dry(wire);
    if (dry.err) return json(422, { code: 'LocalActRejected', error: 'LocalActRejected', detail: { err: dry.err } });
    const r = w.submit(wireTransaction(tx.message, { [payer]: standIn('payer', tx.message), [session]: tx.signatures[1] }));
    landed.set(r.signature, r.err ? 'failed' : 'landed'); acts.push({ name: body.name, wallet: body.wallet, turn: r.turn });
    return json(200, { status: 'submitted', name: body.name, signature: r.signature, sponsored: true });
  }
  /** The relay, for the wallet's own SetSession alone: it lands. (Its client cannot take the stand-in for the relay's signature: it looks at the world.) */
  function relay(body) {
    const wire = Buffer.from(body.tx, 'base64'), tx = parseTransaction(wire), [payer, wallet] = tx.accountKeys;
    if (w.dry(wire).x.name !== 'SetSession') return null;
    const r = w.submit(wireTransaction(tx.message, { [payer]: standIn('payer', tx.message), [wallet]: tx.signatures[1] }));
    return r.err ? json(422, { code: 'SimulationFailed', error: 'refused' }) : json(200, { signature: r.signature });
  }
  /** The server's one way out: the operator's gateway, and the world's herald. */
  const gw = { fetch: async (url, init = {}) => {
    const u = new URL(String(url)), rest = `${u.pathname}${u.search}`;
    if (u.origin !== GATEWAY) return op.fetch(`${HOST}${rest}`, init);
    if (init.method === 'POST' && !u.pathname.endsWith('/context')) { me.handed.push(u.pathname); const r = await me.says?.(u.pathname); if (r) return r; }
    if (u.pathname === '/f/devnet-play/act/sponsored' && init.method === 'POST') return act(JSON.parse(init.body));
    if (u.pathname === '/f/relay' && init.method !== 'POST') return json(200, { feePayer: op.payer, blockhash: op.nextHash(), lastValidBlockHeight: 1_000_150, programId: w.program, quota: { left: 20 } });
    const renewed = u.pathname === '/f/relay' ? relay(JSON.parse(init.body)) : null;
    if (renewed) return renewed;
    const own = u.pathname.startsWith('/f/tx/') ? landed.get(decodeURIComponent(u.pathname.slice(6))) : null;
    return own ? json(200, me.quiet ? { state: me.quiet === true ? 'pending' : me.quiet, slot: 9 } : { state: own, slot: 9 }) : op.fetch(`${OPERATOR}${rest}`, init);
  } };
  const server = await playServer(gw, { mode, limits, program: w.program, clock: { get t() { return clock.t * 1000; } }, worldUrl, herald: createHerald({ base: HERALD, fetch: gw.fetch }) });
  // (the player's own computer: the world's public address, the server on its port, and nothing else)
  const sendsOn = ({ pathname, search }, init) => { const to = `${HOST}${pathname}${search}`; if (init?.redirect === 'error') throw new TypeError('fetch failed'); return init?.redirect === 'manual' ? new Response(null, { status: 307, headers: { location: to } }) : op.fetch(to, init); };
  globalThis.fetch = async (url, init) => { const u = new URL(String(url)), { origin } = u; if (origin === HOST) return op.fetch(url, init); if (origin === SENDS_ON) return sendsOn(u, init); if (origin === server.origin) return real(url, init); throw new TypeError(`${origin}: nothing else is asked`); };
  const root = mkdtempSync(path.join(tmpdir(), 'mcp-march-'));
  let live = null, who = null;
  const ask = async (name, args = {}) => (await live.callTool(name, args)).structuredContent;
  const keysOf = name => ({ wallet: { address: address(`${name}: its wallet`), signMessage: b => standIn(`${name}: its wallet`, b) }, session: { address: address(`${name}: its session key`), signMessage: b => standIn(name, b) } });
  const me = {
    w, op, clock, server, acts,
    /** true: the gateway names every act's transaction and does not see it land; 'failed': it sees it fail. */
    quiet: false,
    /** The writes that reached the gateway (their paths), and what it says to one instead of its own word (`path => Response | null`, or a promise of it: a slow gateway). */
    handed: [], says: null,
    /** Run at each second (or less, `ms`) that the bridge waits for room at the server; the wait itself takes no time here. */
    waited: null,
    /** Somebody who has not entered. */
    newcomer: (name, nation = 2) => ({ name, nation, dir: path.join(root, name), keys: keysOf(name) }),
    /** `p` is in the world from now on (`keyEnds`: its session key signs for so many seconds more; the world's own 30 days without). */
    enter(p, keyEnds = null) { w.join({ wallet: p.keys.wallet.address, session: p.keys.session.address, nation: p.nation, ...(keyEnds === null ? {} : { sessionExpiry: Math.floor(clock.t) + keyEnds }) }); return p; },
    /** Somebody who has entered and has no village yet. */
    citizen: (name, nation = 2) => me.enter(me.newcomer(name, nation)),
    /** A player with a village of `nation` (its starter army of 500 spearmen) near a keep it could take, or at `home`. */
    player(name, { nation = 2, near = v => keepsNear(w, v, nation).length > 0, home = null, village = {}, keyEnds = null } = {}) {
      const v = home ?? w.provinces().find(x => x.ring >= 2 && x.ring <= 3 && w.nationOf(x.p, x.q) === nation && freeSite(x) !== undefined && near(x));
      if (!v) throw new Error(`no home for nation ${nation}`);
      const at = home ?? { p: v.p, q: v.q, site: freeSite(v) }, p = me.enter(me.newcomer(name, nation), keyEnds);
      return { ...p, home: at, H: w.found({ wallet: p.keys.wallet.address, ...at, ...village }) };
    },
    /** Its bridge, started (again, over the same directory: after a restart; without `p`: the last player's). One at a time. */
    bridge(p = who, { limits: own = {}, deps = {}, herald = null } = {}) {
      live?.close(); who = p;
      mkdirSync(p.dir, { recursive: true });
      const wait = async ms => { await me.waited?.(ms); };
      live = createBridge({ remote: createRemote({ url: server.url, wait }), keys: p.keys, dir: p.dir, herald, nation: p.nation, now: () => clock.t * 1000, limits: own,
        deps: { followTries: 2, relayPendingWaitMs: 0, marches: { tries: 2, every: 0 }, wait, ...deps } });
      return live;
    },
    ask,
    /** Asks `tool` every `every` seconds of the world's time, for `turns` turns at most. → the first answer that is `ok`, or null. */
    async until(ok, { tool = 'play_options', turns = 8, every = 60 } = {}) {
      for (const end = w.turn() + turns; w.turn() < end; clock.t += every) { const r = await ask(tool); if (ok(r)) return r; }
      return null;
    },
    /** Time goes on by `secs` (a turn is TURN_SECS). */
    pass(secs = TURN_SECS) { clock.t += secs; w.settle(); },
    async close() { live?.close(); globalThis.fetch = real; rmSync(root, { recursive: true, force: true }); await server.close(); },
  };
  return me;
}
