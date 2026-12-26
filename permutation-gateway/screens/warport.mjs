// The War's MATCH PORT (MCP PR 7A, handoff "Wylls MCP AIエージェント参戦 開発ハンドオフ" §2 ② / §6 PR 7A; owner r0ze
// 2026-12-13 18:09: per-seat fulfillment_rate + matches_played and the pot / shares in the state, share_pct required on an
// alliance offer, the MCP seat masked too and "MCP agent" at the reveal).
//
// ONE seat's only way into a war match: its fog-correct, MASKED view (no ruler's persona, no human / AI, no seed of a
// prize table, no other seat's pins), its orders applied in order with the Port's guards (per-seat maxOrdersPerTurn, the
// turn's deadline, stale turns, idempotency by requestId), its private deduction pins, its news, and the result.
//
// It wraps only createLive's public face (screens/liveworld.mjs — not edited): live.order / live.testPlay.march /
// live.relay / live.summary / pactLog / diplomacyLog / persona / clock. The Port changes nothing in the world beyond what
// the same calls made directly would (the test plays one match both ways and compares).
//
// Deterministic: no Math.random, no real time. The clock is injected (`clock.now()` = the world's wall in ms; in lockstep
// the Port moves it on by one turn at `commit`, `clock.advance(ms)`). Every world input is logged with its clock reading in
// save.mjs's event form (`{w, k, …, r: digest(answer)}`) so replayPort() makes the same world again, and the result hash is
// demo/src/warhash.mjs's SHA-256 over that log.
//
// Every string it puts out is a closed enum or an identifier (warport-schema.mjs scanOutput): the world's refusal words
// (`why`) are never passed on, only their codes and numbers.
import { createHash } from 'node:crypto';
import * as PA from './demopact.mjs';
import { threatsOf } from './demopersona.mjs';
import { timeoutRanks } from './demowar.mjs';
import { NATION_PATHS } from './demowin.mjs';
import { BUILDINGS, ITEM_TIER_UP, ITEM_WALLS, MILLI, QK, RES } from './rules.mjs';
import { digest, ReplayMismatch } from '../demo/src/save.mjs';
import { canonical, warRecord, warHash } from '../demo/src/warhash.mjs';
import { seatRep } from '../demo/src/warmask.mjs';
import { createGuess, setPin, shouldLock, score, allyOf, schemeOf } from '../demo/src/guesspin.mjs';
import { createNews } from './warport-news.mjs';
import { createOrders } from './warport-orders.mjs';
import { createPaths } from './warport-paths.mjs';
import { validate, safeCode, BUILD_NAMES, EMOJI_IDS, PATH_KEYS, NATION_NAMES, AGENT_LABEL, POT_CURRENCY } from './warport-schema.mjs';

/** The Port's numbers (handoff §3 / §7 D4: maxOrdersPerTurn 12 — reports/mcp-pr7a.md has the measurement). */
export const PORT_CAPS = Object.freeze({
  /** Orders + diplomatic actions a seat may SEND in one turn (attempts, refused ones included; pins do not count). */
  maxOrdersPerTurn: 12,
  /** realtime: the last ms of a turn in which the turn is closed (TurnClosed): the world is about to resolve it. */
  closeMs: 500,
  /** get_match_events' longest page. */
  eventsLimit: 200,
});
const EMOJI = PA.EMOJI;
const RES_NAMES = Object.keys(RES).map(k => k.toLowerCase());
const ROUND = x => Math.round(x * 1000) / 1000;
const isNation = n => Number.isInteger(n) && n >= 0 && n < 6;

/**
 * createWarPort({live, seat, clock, caps, match, log}):
 *   live   createLive's world (war + pacts), the seat already joined (mcp/headless-match.mjs makes both);
 *   seat   the nation the Port plays (the world's viewer: solo has one seat, ME);
 *   clock  {kind: 'lockstep'|'realtime', now() → the world's wall in ms, advance(ms)? (lockstep), and for realtime
 *          real() → the running wall, pin(w), stop(w), stopped(), sleep(ms)? (mcp/headless-match.mjs realtimeClock)};
 *   caps   PORT_CAPS overrides; match {id, mode, seed, world}; log: the setup's input events (seen, join).
 */
export function createWarPort({ live, seat, clock, caps = {}, match = {}, log = [] }) {
  const C = { ...PORT_CAPS, ...caps };
  const lockstep = clock.kind !== 'realtime';
  const M = { id: String(match.id ?? `solo-local-${match.seed ?? 0}-${seat}`), mode: match.mode ?? 'solo-local', seed: Number.isInteger(match.seed) ? match.seed : null, world: String(match.world ?? 'war-port') };
  if (!live?.goal || !live.pact) throw new Error('warport: the world has no war (createLive({war, pacts}))');
  const g0 = live.goal();
  if (g0.player !== seat || g0.posted === null) throw new Error(`warport: seat ${seat} is not the world's joined viewer (${g0.player})`);
  const posted = g0.posted;
  const inputs = [...log];
  const done = new Map();     // requestId → {fp, out}
  const used = new Map();     // T → actions sent
  let guess = createGuess('persona');
  // the news: built as the Port looks at the world (every call; every lockstep turn)
  const news = [];
  const seen = { T: null, pact: 0, holders: null, threat: new Map(), ended: false };

  const T = b => b - posted;
  // where the seat's armies on their way were sent (host → {p, q, tile, arrive}): an order's destination is sealed, only its sender knows it
  const sent = new Map();
  const ways = createPaths({ live, seat, posted }), menu = createOrders({ live, seat, posted, ways, sent }), own = createNews({ live, seat, posted, ways });
  const wall = () => Math.floor(clock.now());
  const summary = () => live.summary();
  // (realtime) The Port drives the world's wall: `clock.now()` is what the world reads, `clock.real()` the running clock.
  const driven = !lockstep && ['real', 'pin', 'stop', 'stopped'].every(k => typeof clock[k] === 'function');
  const real = () => (driven ? clock.real() : clock.now());
  // The points of the wall at which the Port looks for the end: this one (where the Port is made) and every whole turn
  // after it — the very points a lockstep Port stops at (`nextTurn`), so both clocks see a match end at the same point.
  const anchor = clock.now(), turnMs = live.summary().turnSecs * 1000;
  const home = s => ({ p: s.me.village[0], q: s.me.village[1] });

  // ---------------------------------------------------------------- the clock and the turn
  function timing(s = summary()) {
    // (the world's game clock runs `rate` game seconds a wall second: a turn is turnSecs wall seconds = turnSecs × rate game seconds)
    const g = s.goal, t = live.now(), into = s.into + (t - Math.floor(t)), rate = live.rate > 0 ? live.rate : 1;
    const ms = lockstep ? null : Math.max(0, Math.round(((s.turnSecs * rate - into) / rate) * 1000));
    const phase = g.result ? 'ended' : !lockstep && ms < C.closeMs ? 'resolving' : 'open';
    return { turn: T(s.turn), msLeftInTurn: ms, phase };
  }

  /**
   * Realtime: bring the world up to the running clock — and no further than the match's end (Q-VMCP7B-1, owner r0ze
   * 2026-12-13 22:56). The world itself runs on after its result (liveworld.mjs: "the world goes on; the result stays"),
   * so a Port that let it follow the real clock read other ranks, another turn and another stateHash at every call after
   * the end. The Port walks the wall through its turn points instead; at the first one where the result is in, the
   * clock is stopped there for good (every Port on this clock): state, result and events answer the ended match from
   * then on, however long the real clock runs and however long the seat was silent across the end. A result that comes
   * in between two points (a call in the middle of the last turn) takes the world on to the turn's point at once — where
   * a silent seat's Port would have stopped it. Nothing of the world is changed: the same steps, in the same order, as
   * the unpinned clock would have run up to that point. Lockstep: nothing to do (the world moves at `commit` only, and a
   * commit after the end is MatchEnded).
   */
  function sync() {
    if (!driven || clock.stopped()) return;
    const to = clock.real();
    for (let k = Math.floor((clock.now() - anchor) / turnMs) + 1; anchor + k * turnMs <= to; k++) {
      clock.pin(anchor + k * turnMs);
      live.clock();
      if (live.goal().result) { clock.stop(anchor + k * turnMs); return; }
    }
    clock.pin(to);
    live.clock();
    if (live.goal().result) { clock.stop(anchor + (Math.floor((to - anchor) / turnMs) + 1) * turnMs); live.clock(); }
  }

  // ---------------------------------------------------------------- the news
  function push(e) { news.push({ seq: news.length + 1, ...e }); }
  function observe() {
    sync();
    const s = summary(), g = s.goal, nowT = T(s.turn);
    if (seen.T === null) seen.T = nowT;
    for (let k = seen.T + 1; k <= nowT; k++) push({ turn: k, kind: 'turn-resolved' });
    seen.T = Math.max(seen.T, nowT);
    const log = live.pactLog();
    for (; seen.pact < log.length; seen.pact++) { const e = pactNews(log[seen.pact]); if (e) for (const x of [].concat(e)) push(x); }
    for (const e of own.since(s)) push(e);
    const holders = g.castles.map(c => c.holder);
    // (the turn it changed hands, as the page says it, not the turn the Port looked: the world judges a turn two turns later)
    if (seen.holders) g.castles.forEach((c, i) => { if (holders[i] !== seen.holders[i]) push({ turn: Number.isInteger(c.since) && c.since > 0 ? T(c.since) : nowT, kind: 'castle-changed', a: c.nation, ...(isNation(seen.holders[i]) ? { from: seen.holders[i] } : {}), ...(c.holder !== null ? { b: c.holder } : {}), castle: { p: c.p, q: c.q, tile: c.tile } }); });
    seen.holders = holders;
    if (!g.result) for (const t of threatsOf(g, s.turn)) for (const x of t.paths) {
      if (x.level !== 'near' && x.level !== 'check') continue;
      const k = `${t.nation}:${x.path}`;
      if (seen.threat.get(k) === x.level || (seen.threat.get(k) === 'check' && x.level === 'near')) continue;
      seen.threat.set(k, x.level);
      push({ turn: nowT, kind: 'win-threat', a: t.nation, path: x.path, level: x.level });
    }
    if (g.result && !seen.ended) { seen.ended = true; push({ turn: T(g.result.bell), kind: 'match-ended' }); }
    return s;
  }
  /** A pact log entry → the seat's news (public news, and news addressed to it), or null. */
  function pactNews(x) {
    const t = T(x.bell), mine = x.a === seat || x.b === seat;
    const sh = x.share ? { sharePct: x.share } : {};
    switch (x.kind) {
      case 'pact': return { turn: t, kind: 'pact-formed', a: x.a, b: x.b, what: 'ally', pact: String(x.pact), ...sh };
      case 'truce': return { turn: t, kind: 'pact-formed', a: x.a, b: x.b, what: 'truce', pact: String(x.pact) };
      case 'extend': return x.done ? { turn: t, kind: 'pact-extended', a: x.a, b: x.b, pact: String(x.pact) } : null;
      case 'expire': return x.pact !== undefined ? { turn: t, kind: 'pact-expired', a: x.a, b: x.b, what: x.what, pact: String(x.pact), ...sh } : null;
      case 'offer': return x.b === seat ? { turn: t, kind: 'offer-received', a: x.a, b: x.b, what: x.what, offer: String(x.offer), ...sh } : null;
      case 'decline': return x.b === seat ? { turn: t, kind: 'offer-declined', a: x.a, b: x.b, what: x.what, offer: String(x.offer) } : null;
      case 'betray': return [{ turn: t, kind: 'betrayal', a: x.a, b: x.b, what: x.what, pact: String(x.pact), ...sh }, ...(x.mark ? [{ turn: t, kind: 'traitor-marked', a: x.a, until: T(x.until) }] : [])];
      // (the vote is secret: the page says who is voted out and with how many votes, and nothing of the votes for anybody else)
      case 'exile-vote': return { turn: t, kind: 'exile-vote', ...(isNation(x.b) ? { b: x.b, votes: x.counts[x.b] } : {}) };
      case 'exiled': return { turn: t, kind: 'exiled', a: x.a, until: T(x.until) };
      case 'last-bell': return { turn: t, kind: 'last-bell' };
      case 'joint-came': case 'joint-missed': return mine ? { turn: t, kind: x.kind, a: x.a, b: x.b, castle: { nation: x.castle } } : null;
      case 'gift': return x.b === seat ? { turn: t, kind: 'gift-received', a: x.a, b: x.b, troops: x.troops, goods: x.goods } : null;
      case 'say': {
        if (x.a === seat || (x.b !== null && x.b !== seat)) return null;
        const em = EMOJI.indexOf(x.phrase);
        return { turn: t, kind: 'phrase-received', a: x.a, ...(x.b !== null ? { b: x.b } : {}), ...(Number.isInteger(x.phrase) ? { phrase: x.phrase } : em >= 0 ? { emoji: EMOJI_IDS[em] } : {}) };
      }
      default: return null;
    }
  }

  // ---------------------------------------------------------------- the seat's view
  /**
   * The seat's village as it stands NOW. The world writes a village only when an order touches it, and summary() reads what
   * was last written: a finished building stayed in the queue (`doneIn` ever further below zero), its production was missing
   * from the rates and the stores, a finished town was still a hamlet. The page settles what it shows to now
   * (frontier/fland.mjs); this is the world's own settling of a copy (rules.mjs touchHolding). Nothing is written.
   */
  function settled(s) {
    const k = live.testPlay.kernel?.();
    if (!k) return { tier: s.me.tier, stores: s.me.stores, perHour: s.me.perHour, queue: s.me.queue.map(q => ({ kind: q.kind, arg: q.arg, doneIn: q.doneIn })) };
    const t = live.now();
    return { tier: k.tier, stores: k.stores.map(x => Math.floor(x.value / MILLI)), perHour: k.stores.map(x => x.rate / MILLI),
      queue: k.queue.filter(q => q && q.doneAt > t).map(q => ({ kind: q.kind, arg: q.arg, doneIn: Math.round(q.doneAt - t) })) };
  }
  /** The tiles of a province that scouts have looked at, whoever sent them: the world keeps one map for all. (summary().explored is the sample world's own home province, not the seat's.) */
  const exploredAt = ([p, q]) => { const mask = live.province(p, q)?.exploredMask ?? 0n; return Array.from({ length: 61 }, (_, i) => i).filter(i => (mask >> BigInt(i)) & 1n); };
  function view(s, detail) {
    const g = s.goal, b = s.turn, rec = g.pact, full = detail === 'full';
    const me = s.me, tm = timing(s), V = settled(s);
    const stores = Object.fromEntries(RES_NAMES.map((k, i) => [k, V.stores[i] ?? 0]));
    const perHour = Object.fromEntries(RES_NAMES.map((k, i) => [k, ROUND(V.perHour[i] ?? 0)]));
    const tiles = new Array(6).fill(0);
    for (const pv of s.territory ?? []) for (const o of pv.owners ?? []) if (isNation(o)) tiles[o]++;
    const race = [];
    for (const t of threatsOf(g, b)) for (const x of t.paths) if (full || x.frac > 0) race.push({ nation: t.nation, path: x.path, frac: ROUND(x.frac), level: x.level ?? 'none' });
    const nations = [0, 1, 2, 3, 4, 5].map(n => {
      const r = seatRep(g, n);
      return { nation: n, ...(full ? { name: NATION_NAMES[n] } : {}), castles: g.castles.filter(c => c.holder === n).length, tiles: tiles[n],
        traitorUntil: Number.isInteger(rec.traitor?.[n]) ? T(rec.traitor[n]) : null, exiled: rec.exiled?.nation === n,
        fulfillment_rate: r && r.matches > 0 && Number.isInteger(r.rate) ? r.rate : null, matches_played: r ? r.matches : 0 };
    });
    const st = PA.stateFromRecord(rec, { ended: !!g.result });
    const castles = g.castles.map(c => c.nation);
    const allowed = [];
    for (let n = 0; n < 6; n++) {
      if (n === seat) continue;
      const o = PA.playerOptions(st, { me: seat, to: n, bell: b, castles });
      for (const op of ['ally', 'truce', 'joint', 'gift', 'betray']) if (full || o[op].ok) allowed.push({ op, to: n, ok: o[op].ok, ...(o[op].ok ? {} : { reason: safeCode(o[op].code) }) });
    }
    const pacts = rec.pacts.map(p => ({ id: String(p.id), a: p.a, b: p.b, kind: p.kind, from: T(p.from), end: T(p.end), askedExtend: !!p.askedExtend, ...(p.kind === 'ally' && p.share ? { sharePct: p.share } : {}) }));
    const offer = o => ({ id: String(o.id), kind: o.kind, expires: T(o.expires), ...(o.kind === 'ally' ? { sharePct: o.share } : {}), ...(o.kind === 'joint' ? { castle: o.castle, arrive: T(o.arrive) } : {}) });
    /** Whether an offer can be accepted now. (An accept the world refuses uses the offer up all the same.) */
    const answerable = o => {
      const at = { from: o.from, to: o.to, bell: b }, why = PA.offerWhy(st, { ...at, kind: o.kind, accepting: true }) ?? (o.kind === 'joint' ? PA.jointWhy(st, { ...at, castle: o.castle, arrive: o.arrive, bell: Math.min(b, o.arrive - st.rules.jointMinLead) }) : null);
      return why ? { ok: false, reason: safeCode(why.code) } : { ok: true };
    };
    const d = g.diplomacy;
    const prize = g.prize;
    const out = {
      v: 1,
      match: { id: M.id, mode: M.mode, clock: lockstep ? 'lockstep' : 'realtime', parity: !lockstep, ...(M.mode === 'solo-local' && M.seed !== null ? { seed: M.seed } : {}),
        turn: tm.turn, turnsTotal: g.war.rules.matchBells, turnSecs: s.turnSecs, msLeftInTurn: tm.msLeftInTurn, phase: tm.phase, stateHash: '' },
      you: { nation: seat, nationName: NATION_NAMES[seat], favours: NATION_PATHS[seat].path,
        village: { p: me.village[0], q: me.village[1], site: me.village[2], tile: me.tile }, tier: V.tier, stores, perHour,
        reserve: [...me.reserve], garrison: me.garrison, quota: me.quota,
        queue: V.queue.map(q => ({ name: queuedName(q), ...q })).sort((x, y) => x.doneIn - y.doneIn),
        // (`marchFrom`: the first turn it can march on — null while it is on its way or being formed)
        hosts: me.hosts.map(h => ({ id: h.id, unit: h.unit, troops: h.troops, province: [...h.province], tile: h.tile, state: h.state, stamina: h.stamina, readyTurn: T(h.readyBell), marchFrom: menu.marchFrom(h, s) })),
        // (`arrived`: it is there; what became of it is told once the world has judged that turn)
        marches: me.marches.map(x => ({ slot: x.slot, host: x.host, state: x.state, departTurn: T(x.departBell), arriveTurn: T(x.arriveBell), ...(sent.get(x.host)?.arrive === x.arriveBell ? { dest: { p: sent.get(x.host).p, q: sent.get(x.host).q, tile: sent.get(x.host).tile } } : {}), ...(x.arriveBell <= b ? { arrived: true } : {}) })),
        ...(full ? { explored: exploredAt(me.village), land: (s.land?.tiles ?? []).map(x => ({ p: x.p, q: x.q, tile: x.tile })) } : { landTiles: s.land?.tiles?.length ?? 0 }),
        landFoodPerHour: ROUND((s.land?.upkeepMilliPerHour ?? 0) / MILLI),
        orders: { used: used.get(tm.turn) ?? 0, max: C.maxOrdersPerTurn } },
      race,
      castles: ways.castles(s),
      paths: ways.paths(s),
      nations,
      diplomacy: {
        pacts,
        offersToYou: rec.offers.filter(o => o.to === seat).map(o => ({ ...offer(o), from: o.from, ...answerable(o) })),
        offersFromYou: rec.offers.filter(o => o.from === seat).map(o => ({ ...offer(o), to: o.to })),
        jointsPending: rec.joints.filter(j => j.state === 'pending' && (j.a === seat || j.b === seat)).map(j => ({ id: String(j.id), with: j.a === seat ? j.b : j.a, castle: j.castle, arrive: T(j.arrive) })),
        exileVote: { at: Number.isInteger(rec.exileVote?.at) ? T(rec.exileVote.at) : null, mine: rec.exileVote?.mine ?? null },
        council: { nextSession: Number.isInteger(d?.nextSession) ? T(d.nextSession) : null,
          ...ways.council(s),
          requests: (d?.requests ?? []).filter(r => r.lack > 0).map(r => ({ id: String(r.id), nation: r.nation, mat: r.mat, material: ways.aidMaterial(r.mat), lack: r.lack, until: T(r.until) })) },
        allowed,
        ...(full ? { phrases: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], emoji: [...EMOJI_IDS] } : {}),
      },
      // (the prize from Wylls — nobody pays in: no entry, no net. compact: the paid row only once it is paid — all zero while open)
      prize: prize ? { from: 'wylls', currency: POT_CURRENCY, unit: prize.unit, seats: prize.seats, total: prize.total, state: prize.state, winners: [...prize.winners],
        ...(full || prize.state !== 'open' ? { paid: [...prize.paid] } : {}),
        // (the share promises standing now: each alliance with a share, one each way — demopact.mjs liveShares)
        shares: rec.pacts.filter(p => p.kind === 'ally' && p.share).flatMap(p => [{ from: p.a, to: p.b, sharePct: p.share }, { from: p.b, to: p.a, sharePct: p.share }]) } : null,
      pin: { scheme: schemeOf(guess).id, ...(full ? { options: [...schemeOf(guess).options] } : {}), pins: { ...guess.pins }, lockedAtTurn: g.war.rules.pinLock, locked: pinLocked(g) },
      result: g.result ? { outcome: g.result.timeout ? 'timeout' : g.result.state } : null,
    };
    return out;
  }
  const pinLocked = g => guess.lockedAt !== null || shouldLock(g);
  /** The view's hash: SHA-256 of the full view without the clock's ms and the hash itself (the same seed and inputs, the same hash). */
  function hashOf(v) {
    const x = structuredClone(v);
    x.match.msLeftInTurn = null; x.match.stateHash = ''; x.match.phase = x.match.phase === 'ended' ? 'ended' : 'open';
    return createHash('sha256').update(canonical(x)).digest('hex');
  }
  function state(detail = 'compact') {
    const bad = validate('get_match_state', detail && typeof detail === 'object' ? detail : detail === undefined ? {} : { detail });
    if (bad) return { ok: false, isError: true, refused: [bad] };
    const dt = typeof detail === 'object' ? detail.detail ?? 'compact' : detail;
    // (the tier as it stands now for all that is told, not as the world last wrote it)
    const seenNow = observe(), s = { ...seenNow, me: { ...seenNow.me, tier: settled(seenNow).tier } }, v = view(s, dt);
    v.match.stateHash = hashOf(dt === 'full' ? v : view(s, 'full'));
    // (what follows from the state is told beside it and is no part of its hash)
    return { ...v, allowedOrders: menu.orders(s, { all: dt === 'full' }), ...(dt === 'full' ? { rules: menu.rules(s) } : {}) };
  }

  // ---------------------------------------------------------------- the inputs (logged as save.mjs events)
  function record(e, run) {
    const w = wall();
    let r;
    try { r = run(); } catch (err) { inputs.push({ w, ...e, r: `throw:${digest(String(err?.message ?? err))}` }); throw err; }
    inputs.push({ w, ...e, r: digest(r) });
    return r;
  }
  async function recordAsync(e, run) {
    const w = wall();
    let r;
    try { r = await run(); } catch (err) { inputs.push({ w, ...e, r: `throw:${digest(String(err?.message ?? err))}` }); throw err; }
    inputs.push({ w, ...e, r: digest(r) });
    return r;
  }
  const post = (p, body) => recordAsync({ k: 'post', m: 'POST', p, b: JSON.stringify(body) }, () => live.relay('POST', p, body)).then(a => a?.body ?? { ok: false, code: 'NotAvailable' });
  const order = (name, data, pv) => record({ k: 'order', name, b: JSON.stringify(data), pv: pv ? { p: pv.p, q: pv.q } : null }, () => live.order(name, kernelData(data), pv));
  function march(host, dest) {
    const r = record({ k: 'march', host, b: JSON.stringify(dest) }, () => live.testPlay.march(host, dest));
    if (r?.ok) sent.set(host, { ...dest, arrive: r.arrive });
    return r;
  }

  /** One order → the world's answer `{ok, code?, …}`. */
  async function applyOrder(o, s) {
    const hp = s.me ? home(s) : null;
    const hostAt = id => s.me.hosts.find(h => h.id === id);
    switch (o.kind) {
      case 'harvest': return order('Harvest', {}, hp);
      case 'build': return order('Build', { item: o.item }, hp);
      case 'train': return order('Train', { unit: o.unit, n: o.n }, null);
      case 'muster': return order('Muster', { unit: o.unit, troops: o.troops, tile: o.tile }, hp);
      case 'garrison': return order('Garrison', { delta: o.delta }, hp);
      case 'dissolve': case 'explore': {
        const h = hostAt(o.host);
        if (!h) return { ok: false, code: 'NotResident' };
        const pv = { p: h.province[0], q: h.province[1] };
        return o.kind === 'dissolve' ? order('Dissolve', { host_id: o.host }, pv) : order('Explore', { host_id: o.host, n: o.n, tiles: [...o.tiles] }, pv);
      }
      case 'march': {
        // (the headless world departs by its own sealed script at the EARLIEST arrival — a chosen later arrival cannot be
        //  reached without the page's seal worker: D-mcp-pr7a-3 / Q-MCP7A-5)
        if (o.arriveInTurns !== undefined) return { ok: false, code: 'NotAvailable' };
        const h = hostAt(o.host), dest = { p: o.dest.p, q: o.dest.q, tile: o.dest.tile }, why = h ? menu.turnedBack(h, dest, s) : null;
        return why ? { ok: false, code: why } : march(o.host, dest);
      }
      case 'research': return post('/gw/f/sample/research', { tech: o.tech, amount: o.amount });
      case 'territory': return post('/gw/f/sample/territory', { p: o.p, q: o.q, tile: o.tile, ...witnessFor(s, o) });
      case 'plot': return post('/gw/f/sample/plot', { item: o.item, p: o.p, q: o.q, tile: o.tile });
      case 'caravan': return post('/gw/f/sample/caravan', {});
      default: return { ok: false, code: 'BadRequest' };
    }
  }
  /** (territory) The reach witness the page would attach: the seat's own land province nearest the target (none: the home's reach). */
  function witnessFor(s, o) {
    const own = (s.land?.tiles ?? []).filter(x => !(x.p === o.p && x.q === o.q));
    if (!own.length || own.some(x => x.p === o.p && x.q === o.q)) return {};
    const dist = (a, c) => (Math.abs(a.p - c.p) + Math.abs(a.q - c.q) + Math.abs(a.p + a.q - c.p - c.q)) / 2;
    const best = [...own].sort((a, c) => dist(a, o) - dist(c, o) || a.p - c.p || a.q - c.q)[0];
    return dist(best, o) < dist({ p: s.me.village[0], q: s.me.village[1] }, o) ? { witness: { kind: 'own', p: best.p, q: best.q } } : {};
  }
  /** One diplomatic action → the world's answer. */
  async function applyAction(a) {
    switch (a.op) {
      case 'offer': return post('/gw/f/sample/pact', { op: 'offer', to: a.to, kind: a.kind, ...(a.kind === 'ally' ? { share_pct: a.share_pct } : {}) });
      case 'accept': case 'decline': return post('/gw/f/sample/pact', { op: a.op, offer: Number(a.offer) });
      case 'extend': case 'betray': return post('/gw/f/sample/pact', { op: a.op, pact: Number(a.pact) });
      case 'joint': return post('/gw/f/sample/pact', { op: 'joint', to: a.to, castle: a.castle, arrive: posted + a.arrive });
      case 'gift': return post('/gw/f/sample/pact', { op: 'gift', to: a.to, troops: a.troops ?? 0, goods: a.goods ?? 0 });
      case 'say': {
        const r = await post('/gw/f/sample/pact', { op: 'say', ...(a.to !== undefined ? { to: a.to } : {}), phrase: a.phrase });
        if (!r.ok || a.emoji === undefined) return r;
        return post('/gw/f/sample/pact', { op: 'say', ...(a.to !== undefined ? { to: a.to } : {}), phrase: EMOJI[EMOJI_IDS.indexOf(a.emoji)] });
      }
      case 'vote': return post('/gw/f/sample/pact', { op: 'vote', to: a.to });
      case 'council': return post('/gw/f/sample/council', { ...(a.vote !== undefined ? { vote: a.vote } : {}), ...(a.buy !== undefined ? { buy: a.buy } : {}), ...(a.counter !== undefined ? { counter: { [a.counter]: a.counterVotes } } : {}) });
      case 'aid': return post('/gw/f/sample/aid', { request: Number(a.request) });
      case 'mediate': return post('/gw/f/sample/mediate', { a: a.a, b: a.b });
      default: return { ok: false, code: 'BadRequest' };
    }
  }
  /** The world's answer → what the seat is told: the ids it may use next; never the world's words. */
  function resultOf(r) {
    const out = {};
    if (r?.pact?.id !== undefined) out.pact = String(r.pact.id);
    if (r?.offer?.id !== undefined) out.offer = String(r.offer.id);
    if (r?.joint?.id !== undefined) out.joint = String(r.joint.id);
    if (Number.isInteger(r?.arrive)) out.arriveTurn = T(r.arrive);
    if (Number.isInteger(r?.caravan)) out.caravan = String(r.caravan);
    return out;
  }
  // ---------------------------------------------------------------- the guards
  /** Idempotency: the stored answer (replayed), a conflict, or null (new). */
  function again(tool, input) {
    const fp = digest([tool, input]);
    const was = done.get(input.requestId);
    if (!was) return { fp, out: null };
    if (was.fp !== fp) return { fp, out: { ok: false, turn: timing().turn, msLeftInTurn: timing().msLeftInTurn, applied: [], refused: [{ index: -1, code: 'IdempotencyConflict' }] } };
    return { fp, out: { ...structuredClone(was.out), replayed: true } };
  }
  /** The turn's gate for `n` more actions: a whole-request refusal, or null. */
  function gate(input, n, s) {
    const g = s.goal, tm = timing(s);
    const no = code => ({ ok: false, turn: tm.turn, msLeftInTurn: tm.msLeftInTurn, applied: [], refused: [{ index: -1, code }] });
    if (g.result) return no('MatchEnded');
    if (input.turn < tm.turn) return no('StaleTurn');
    if (input.turn > tm.turn) return { ...no('BadRequest'), isError: true, refused: [{ index: -1, code: 'BadRequest', hint: 'turn' }] };
    if (tm.phase === 'resolving') return no('TurnClosed');
    if (n > 0 && (used.get(tm.turn) ?? 0) + n > C.maxOrdersPerTurn) return no('OrderCap');
    return null;
  }
  const badRequest = bad => ({ ok: false, isError: true, turn: timing().turn, msLeftInTurn: timing().msLeftInTurn, applied: [], refused: [bad] });

  /** Lockstep: the seat's turn is over → the world one turn on (the same mid-turn point of the next turn). */
  function nextTurn() {
    clock.advance(summary().turnSecs * 1000);
    live.clock();
    observe();
  }

  async function submit(input) {
    const bad = validate('submit_orders', input);
    if (bad) return badRequest(bad);
    const id = again('submit_orders', input);
    if (id.out) return id.out;
    const s = observe(), stop = gate(input, input.orders.length, s);
    if (stop) return stop;
    const T0 = timing(s).turn;
    used.set(T0, (used.get(T0) ?? 0) + input.orders.length);
    const applied = [], refused = [];
    for (let i = 0; i < input.orders.length; i++) {
      const o = input.orders[i], r = await applyOrder(o, summary());
      if (r?.ok) { applied.push({ index: i, result: { name: o.kind, ...resultOf(r) } }); continue; }
      const short = r?.code === 'Insufficient' ? menu.shortOf(o, summary()) : null;
      refused.push({ ...portRefusal(i, r), ...(short && Object.keys(short).length ? { short } : {}) });
    }
    let next;
    if (input.commit && lockstep) { nextTurn(); next = timing().turn; }
    const tm = timing();
    // (a turn passed with no orders is a turn that went well: `ok` is false only when all that was sent was refused)
    const out = { ok: applied.length > 0 || !refused.length, turn: tm.turn, msLeftInTurn: tm.msLeftInTurn, applied, refused, ...(next !== undefined ? { nextTurn: next } : {}) };
    done.set(input.requestId, { fp: id.fp, out });
    return structuredClone(out);
  }

  async function diplomacy(input) {
    const bad = validate('send_diplomacy', input);
    if (bad) return badRequest(bad);
    const id = again('send_diplomacy', input);
    if (id.out) return id.out;
    const s = observe(), stop = gate(input, 1, s);
    if (stop) return stop;
    const T0 = timing(s).turn;
    used.set(T0, (used.get(T0) ?? 0) + 1);
    const r = await applyAction(input.action);
    observe();
    const tm = timing();
    const out = r?.ok ? { ok: true, turn: tm.turn, msLeftInTurn: tm.msLeftInTurn, applied: [{ index: 0, result: resultOf(r) }], refused: [] }
      : { ok: false, turn: tm.turn, msLeftInTurn: tm.msLeftInTurn, applied: [], refused: [portRefusal(0, r)] };
    done.set(input.requestId, { fp: id.fp, out });
    return structuredClone(out);
  }

  function pin(input) {
    const bad = validate('place_deduction_pin', input);
    const s = observe(), g = s.goal, tm = timing(s);
    const reply = (refused = null) => ({ ok: !refused, pins: { ...guess.pins }, locked: pinLocked(g), lockedAtTurn: g.war.rules.pinLock, ...(refused ? { refused } : {}) });
    if (bad) return { ...reply(bad), isError: true };
    const id = again('place_deduction_pin', input);
    if (id.out) return Array.isArray(id.out.refused) ? reply(id.out.refused[0]) : id.out;
    if (input.turn < tm.turn) return reply({ index: -1, code: 'StaleTurn' });
    if (input.turn > tm.turn) return { ...reply({ index: -1, code: 'BadRequest', hint: 'turn' }), isError: true };
    if (pinLocked(g)) { if (guess.lockedAt === null) guess = { ...guess, lockedAt: s.turn }; return reply({ index: -1, code: 'PinLocked' }); }
    if (input.nation === seat) return reply({ index: -1, code: 'SelfPin' });
    if (!schemeOf(guess).options.includes(input.guess)) return { ...reply({ index: -1, code: 'BadRequest', hint: 'guess' }), isError: true };
    guess = setPin(guess, input.nation, input.guess, s.turn);
    const out = reply();
    done.set(input.requestId, { fp: id.fp, out });
    return structuredClone(out);
  }

  async function events(input = {}) {
    const bad = validate('get_match_events', input);
    if (bad) return badRequest(bad);
    let s = observe();
    const since = input.since ?? 0, limit = Math.min(input.limit ?? C.eventsLimit, C.eventsLimit);
    // (realtime: wait for the next turn's news, by the injected clock's sleep; lockstep: never waits — commit moves the world)
    if (input.waitForTurn && !lockstep && typeof clock.sleep === 'function' && !s.goal.result) {
      const from = timing(s).turn, until = real() + (input.timeoutMs ?? 15_000);
      while (timing().turn === from && real() < until && !live.goal().result) { await clock.sleep(250); if (driven) sync(); else live.clock(); }
      s = observe();
    }
    const list = news.filter(e => e.seq > since).slice(0, limit).map(e => structuredClone(e));
    const tm = timing(s);
    return { events: list, nextSince: list.length ? list.at(-1).seq : since, turn: tm.turn, msLeftInTurn: tm.msLeftInTurn, phase: tm.phase };
  }

  async function result() {
    const s = observe(), g = s.goal;
    if (!g.result) { const tm = timing(s); return { ended: false, turn: tm.turn, turnsLeft: Math.max(0, g.war.rules.matchBells - tm.turn) }; }
    const r = g.result, log = live.pactLog(), rec = g.pact;
    const tiles = new Array(6).fill(0);
    for (const pv of s.territory ?? []) for (const o of pv.owners ?? []) if (isNation(o)) tiles[o]++;
    const ranks = placesOf(g, tiles).map(x => ({ nation: x.nation, rank: x.rank, bestPath: x.path ?? null, frac: ROUND(x.frac ?? 0), tiles: x.tiles ?? tiles[x.nation] }));
    const personas = [0, 1, 2, 3, 4, 5].map(n => (n === seat ? null : live.persona(n)));
    const truth = Object.fromEntries(personas.map((p, n) => [n, p]).filter(([, p]) => p));
    const pins = score(guess.pins, truth, { ally: allyOf(log, seat) });
    // the alliances, each with how it ended (the pact log, full)
    const open = new Map(), pacts = [];
    const end = (id, how, by = null, bell) => { const p = open.get(id); if (!p) return; open.delete(id); pacts.push({ ...p, to: T(bell), endedBy: how, ...(by !== null ? { betrayedBy: by } : {}) }); };
    for (const x of log) {
      if (x.kind === 'pact') open.set(x.pact, { a: x.a, b: x.b, sharePct: x.share ?? null, from: T(x.bell) });
      else if (x.kind === 'betray' && x.what === 'ally') end(x.pact, 'betrayal', x.a, x.bell);
      else if (x.kind === 'expire' && x.what === 'ally' && x.pact !== undefined) end(x.pact, 'expired', null, x.bell);
      else if (x.kind === 'last-bell') for (const e of x.ended ?? []) if (e.what === 'ally') end(e.pact, 'last-bell', null, x.bell);
    }
    for (const id of [...open.keys()]) end(id, 'match-end', null, r.bell);
    const record = warRecord({ world: M.world, seed: M.seed, player: seat, posted, inputs: portLog().events, result: r });
    const prize = g.prize;
    return {
      ended: true, outcome: r.timeout ? 'timeout' : r.state, turn: T(r.bell),
      winners: [...r.nations], paths: (r.paths ?? []).map(p => p.path).filter(p => PATH_KEYS.includes(p)),
      ranks, you: { nation: seat, rank: ranks.find(x => x.nation === seat)?.rank ?? null },
      // (owner D1, 18:09: the Port's seat is unmasked as "MCP agent"; the AI rulers by their persona)
      identities: [0, 1, 2, 3, 4, 5].map(n => (n === seat ? { nation: n, kind: 'agent', label: AGENT_LABEL } : { nation: n, kind: 'ai', persona: personas[n] })),
      pin: { scheme: schemeOf(guess).id, pins: { ...guess.pins }, ...pins },
      betrayals: log.filter(x => x.kind === 'betray').map(x => ({ turn: T(x.bell), by: x.a, on: x.b, what: x.what, ...(x.share ? { sharePct: x.share } : {}) })),
      pacts,
      reputation: [0, 1, 2, 3, 4, 5].map(n => { const m = seatRep(g, n); return { nation: n, fulfillment_rate: m && m.matches > 0 ? m.rate : null, matches_played: m ? m.matches : 0, kept: rec.fulfil[n].fulfilled, broke: rec.fulfil[n].broke, formed: rec.fulfil[n].formed }; }),
      prize: prize ? { from: 'wylls', currency: POT_CURRENCY, unit: prize.unit, total: prize.total, state: prize.state, winners: [...prize.winners], paid: [...prize.paid],
        shares: (prize.shares ?? []).map(x => ({ from: x.from, to: x.to, sharePct: x.pct })) } : null,
      resultHash: await warHash(record),
    };
  }

  /** The input log, save.mjs-shaped (`{v, world, seed, seat, posted, w, events}`): replayPort() makes the same world from it. */
  function portLog() { return { v: 1, world: M.world, seed: M.seed, seat, posted, w: wall(), events: structuredClone(inputs) }; }

  // (verify-mcp-pr7a) ONE act at a time: submit and diplomacy await the world between their guard and their stored answer,
  // so two calls sent without waiting (a client that pipelines, a retry racing its first send) would both pass the
  // idempotency and turn checks — the same requestId applied twice, two commits for one turn. Each act now starts when the
  // one before it has answered: the second of the same requestId is a replay, the second commit of a turn is StaleTurn.
  let line = Promise.resolve();
  const inTurn = act => input => { const p = line.then(() => act(input)); line = p.then(() => {}, () => {}); return p; };

  observe();
  return {
    seat, caps: { ...C }, clock: lockstep ? 'lockstep' : 'realtime',
    state, submit: inTurn(submit), diplomacy: inTurn(diplomacy), pin, events, result,
    /** The input log (save.mjs events + the kernel orders and marches the headless seat sends). */
    inputs: portLog,
    /** The pins as a save section (guesspin.mjs: the page keeps them there too) — never a world input. */
    guessSection: () => structuredClone(guess),
  };
}

/**
 * The places of a match that is over, the first one first: timeoutRanks' rows. On time: the world's own ranking. Won: the
 * winners, each by the path it won by, then the others as the time-up rule puts them (frac, then land; both the same: the
 * same place). The winners stand first as in the page's "Final standings" (goalhud.mjs standingsModel); behind them the two
 * can differ: the page counts at the turn of the win, the Port when it sees the win, two turns later. (By frac alone, a
 * nation that got its last technology in those two turns stood before the winner.)
 */
export function placesOf(g, tiles) {
  const r = g.result;
  if (r.ranks) return r.ranks;
  const rows = timeoutRanks(g, tiles, 6), won = x => r.nations.includes(x.nation);
  const out = rows.filter(won).map(x => ({ ...x, rank: 1, path: r.paths?.find(p => p.nations.includes(x.nation))?.path ?? x.path, frac: 1 }));
  for (const x of rows.filter(y => !won(y))) { const p = out.at(-1); out.push({ ...x, rank: p && p.rank > 1 && p.frac === x.frac && p.tiles === x.tiles ? p.rank : out.length + 1 }); }
  return out;
}

/**
 * A world refusal → what the seat is told: `{index, code, hint?, detail?, left?, lead?, from?}` — the code (an identifier;
 * the world's words are never passed on) and its numbers. An alliance offer the world refused for its share (BadShare)
 * is BadRequest (owner r0ze 2026-12-13 18:09).
 */
export function portRefusal(index, r) {
  const code = r?.code === 'BadShare' ? 'BadRequest' : safeCode(r?.code ?? 'Kernel');
  return { index, code, ...(r?.code === 'BadShare' ? { hint: 'action.share_pct' } : {}), ...(typeof r?.refused === 'string' && r.refused !== r.code ? { detail: safeCode(r.refused) } : {}),
    ...(Number.isInteger(r?.left) ? { left: r.left } : {}), ...(Number.isInteger(r?.lead) ? { lead: r.lead } : {}), ...(Number.isInteger(r?.from) ? { from: r.from } : {}) };
}

/** What stands in the village's queue, by the name of the item it was ordered as (rules.mjs QK: 1 a building, by what it makes; 3 the tier; 4 the walls). */
function queuedName(q) {
  const item = q.kind === QK.TIER_UP ? ITEM_TIER_UP : q.kind === QK.WALLS ? ITEM_WALLS : BUILDINGS.findIndex(b => b.resource === q.arg);
  return BUILD_NAMES[item] ?? null;
}

/** A kernel order's data as the world takes it: host ids as BigInt (the summary gives them as decimal strings). */
function kernelData(d) {
  return d && typeof d.host_id === 'string' ? { ...d, host_id: BigInt(d.host_id) } : d;
}

/**
 * Make the logged world again: `live` a fresh world of the same build and seed whose wall reads `clock` (`set(w)`), the
 * log's events applied at their clock readings, then the clock at the log's end. Throws save.mjs's ReplayMismatch when an
 * answer differs from the logged one.
 */
export async function replayPort(live, log, clock) {
  for (let i = 0; i < log.events.length; i++) {
    const e = log.events[i];
    clock.set(e.w);
    let r;
    try {
      if (e.k === 'seen') { live.seen(); continue; }
      if (e.k === 'join') r = live.testPlay.join(e.nation, e.at ?? null);
      else if (e.k === 'post') r = await live.relay(e.m, e.p, JSON.parse(e.b || '{}'));
      else if (e.k === 'order') r = live.order(e.name, kernelData(JSON.parse(e.b || '{}')), e.pv);
      else if (e.k === 'march') r = live.testPlay.march(e.host, JSON.parse(e.b));
      else throw new Error(`replayPort: unknown event ${e.k}`);
      r = digest(r);
    } catch (err) { if (err instanceof ReplayMismatch) throw err; r = `throw:${digest(String(err?.message ?? err))}`; }
    if (r !== e.r) throw new ReplayMismatch(i, e.r, r);
  }
  clock.set(log.w);
  live.clock();
}
