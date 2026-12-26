// The walletless demo's DIPLOMACY win path (item ㉑, owner r0ze 2026-11-30 17:17 "全部おすすめ" = Q-DIP-1..8 recommended;
// design reports/item21-diplomacy-design.md §4 B with A and D as the favour sources). PURE: no world, no clock, no DOM —
// liveworld.mjs (option `diplomacy`) owns the state object, walks the aid caravans' roads, pays the villages, says who
// lost troops to whom and asks the AI nations; these functions judge.
//
// Prior art followed (r0ze 09:45 rule): Civ VI Gathering Storm's World Congress (Diplomatic Favour earned by deeds —
// aid competitions, emergencies — and spent on extra votes for or against a proposal; Diplomatic Victory Points from
// sessions), Civ V Brave New World's United Nations (a nation wins when it is elected by a majority of the OTHERS'
// delegates — it cannot vote itself in), Twilight Imperium 4's agenda phase (votes cost a resource you could spend
// elsewhere). Diplomacy (the board game) has no diplomatic win; design §1 explains why this one does not reverse the
// reasons of Q8 ("cooperation is not a win path").
//
// The rule (demo only; nothing of it is in the program):
//   one winner   EXACTLY ONE nation wins by diplomacy. It wins because OTHER nations chose it: a council session every
//                `sessionEvery` turns (the first `firstSession` turns after the round starts) where every nation casts
//                ONE vote for ANOTHER nation (never itself) or abstains. A nation is CHOSEN at a session when at least
//                `needVotes` of the other five nations' votes name it AND its total (votes + votes bought with favour −
//                counter-votes) is the highest of all, alone (an equal top total chooses nobody). Chosen at
//                `needStreak` sessions in a row, it wins (Q-DIP-4 (a)). Voters gain nothing from it: there is no shared
//                win, so a bloc that elects one nation leaves the others with nothing (design §4 B b1).
//   favour       Earned only by deeds that cost the nation something and help ANOTHER nation (Q-DIP-3 (a)):
//                  aid      an aid caravan that fills another nation's posted REQUEST (the ① board's cross-nation request,
//                           in the demo posted by the AI nations): `aidPerFavour` units = 1 favour, counted NET per pair
//                           over the last `opinionWindow` turns (what B gave A there is taken off what A gave B) and at
//                           most `favourCap` a recipient per session window; at every council the favour a pair's aid
//                           earned in that window is checked against the window's net again and the rest taken back
//                           (Q-VDIP-2 a, `favourRecheck`: washing goods to and fro, even turns apart, keeps nothing).
//                           With `favourRecheck` off (as first built): net over the last `sessionEvery` turns, never taken back.
//                  peace    mediation of a REAL war (both nations lost ≥ `warLoss` troops to each other in the last
//                           `warWindow` turns; staged wars cost real troops): both accept, a truce of `truceBells` turns
//                           follows (the AI nations' waves leave each other alone); kept to its end it gives the
//                           mediator `mediationFavour`. One mediation of a pair every `pairGap` turns.
//                Favour buys at most `maxSpend` votes a session, for itself or AGAINST another nation (a counter-vote),
//                `favourPerVote` each; spent favour is gone (Q-DIP-5 (a)). Not "a while without attacking" (Q-DIP-3 (c)).
//   opinion      How an AI nation votes (Q-DIP-6 (a)): its opinion of each other nation over the last `opinionWindow`
//                turns = aid received from it (`aidPerOpinion` units = 1) + kept mediations of its wars − damage taken
//                from it (troops lost to it, `lossPerOpinion` = 1; a flag castle taken, `castleOpinion`). It votes for
//                the nation it likes most if it likes it at least `minOpinion` (`chosenAgainX` × that for a nation the
//                council chose before, Q-VDIP-1 b), else abstains; the castle leader never votes for the player
//                (`rivalShunsPlayer`, Q-VDIP-1 b). So the nations a warmonger raids vote against it — wars stay
//                meaningful (design §4 B Fit).
//   the AI       A nation that favours diplomacy (demowin.mjs NATION_PATHS) sends aid to the open requests every
//                `aiAidEvery` turns and buys votes for itself; the castle LEADER (the player's rival) contests requests
//                every `rivalAidEvery` turns and spends its favour on counter-votes against whoever is nearest to being
//                elected (liveworld.mjs diploStep).
// Numbers: DEMO_DIPLOMACY below (demo/goal-playtest.mjs --strategy diplomacy). [numbers provisional: Q-DIP2-9 (a), tuned after play]

export const NATIONS = 6;

// verify-dip's findings F-1..3 (fix-dip, 2026-11-30) and r0ze's answers (2026-12-02 12:04 「おまかせ」: every open
// question's RECOMMENDED option — Q-DIP2-1..10 (a), Q-VDIP-1 (b), Q-VDIP-2 (a), Q-VDIP-3 (b) read through Q-FDIP-1 (c)
// "both", Q-FDIP-2 (a), Q-FDIP-3 (a)). Q-FDIP-1 (c) supersedes Q-DIP2-2 (a) and Q-DIP2-4 (a): it was asked later, about
// exactly those two numbers. Each answer is one line here (the value for "as built" is in each comment).
/** Q-VDIP-1 (b): the castle leader (the player's rival, demogoal.mjs leaderOf) never votes for the player. As built (a): false. */
export const RIVAL_NEVER_VOTES_PLAYER = true;
/** Q-VDIP-1 (b): an AI nation votes for a nation the council already chose at an earlier session only if it likes it at
 *  least this many times `minOpinion`. As built (a): 1. */
export const CHOSEN_AGAIN_OPINION_X = 2;
/** Q-VDIP-2 (a): aid favour is net a pair over the opinion window (`opinionWindow`, 60 turns), and re-checked at every
 *  council (favour from aid the recipient sent back is taken off again). As built (b): false (net over the last
 *  `sessionEvery` turns only, credit never taken back). */
export const FAVOUR_NET_OVER_OPINION_WINDOW = true;
/** Q-FDIP-2 (a): opinion does not net aid (world 4 decides it with Q-DIP2-10). Opinion counts aid NET a pair too (a wash leaves both at 0, so they do not vote for each other). As built: false. */
export const OPINION_NET_AID = false;
/** Q-VDIP-3 (b) → Q-FDIP-1 (c), its Q-DIP2-4 (b) half: the nation that favours diplomacy (Aster) aids from this many turns after the start. As built (Q-DIP2-4 a): 75. */
export const AI_AID_FROM_BELLS = 50;
/** Q-I21-2 (b), owner r0ze 2026-12-05 10:03 (measure-i21-2 variant (b)): a tie of the top total goes to the tied nation
 *  that delivered the most aid units since the start (to anyone), if that is one nation — still chosen only with
 *  `needVotes` real votes. 'none': an equal top chooses nobody (as built before). */
export const COUNCIL_TIE_BREAK = 'aid';
/** Q-VDIP-3 (b) → Q-FDIP-1 (c), its Q-DIP2-2 (c) half: the first council and the turns between councils; then Q-V392B-1 (b) (owner omakase 12-02, verify-pr392b): first council at 50, then every 30 (was [40, 30]: earliest win 70, aid-only wins 39 %). As built (Q-DIP2-2 a): [50, 25]. */
export const COUNCIL_TURNS = Object.freeze([50, 30]);
/** The materials a request asks for, as rules.mjs RES indices (Food, Wood, Stone) and keys. */
export const MATERIALS = Object.freeze([Object.freeze({ res: 0, key: 'food' }), Object.freeze({ res: 1, key: 'wood' }), Object.freeze({ res: 2, key: 'stone' })]);

/** The demo's numbers (a change here changes every save: the world bundle's id changes with it). [provisional] */
export const DEMO_DIPLOMACY = Object.freeze({
  /** The council: the first session this many turns after the round starts, then every `sessionEvery`. */
  firstSession: COUNCIL_TURNS[0], sessionEvery: COUNCIL_TURNS[1],
  /** Chosen: at least `needVotes` of the other nations' votes; won: chosen at `needStreak` sessions in a row. */
  needVotes: 3, needStreak: 2,
  /** A tie of the top total (Q-I21-2 b): 'aid' → the tied nation with the most aid delivered, if one; 'none' → nobody. */
  tieBreak: COUNCIL_TIE_BREAK,
  /** Favour a bought vote or counter-vote costs; at most `maxSpend` of them a nation a session. */
  favourPerVote: 20, maxSpend: 2,
  /** Requests: an AI nation posts one every `requestEvery` turns while it has none open; open `requestLife` turns. */
  requestEvery: 8, requestLife: 30, requestMin: 60, requestMax: 120,
  /** Aid caravans: units a caravan carries, tiles a turn, caravans of a nation on the road at once. */
  capacity: 120, speed: 3, maxOnRoad: 2,
  /** Favour: `aidPerFavour` units of aid = 1, at most `favourCap` from one recipient a session window. */
  aidPerFavour: 6, favourCap: 15,
  /** Opinion: over the last `opinionWindow` turns; `aidPerOpinion` units = 1; `lossPerOpinion` troops lost = −1; a castle taken −`castleOpinion`; a vote needs `minOpinion`. */
  opinionWindow: 60, aidPerOpinion: 10, lossPerOpinion: 25, castleOpinion: 12, minOpinion: 6,
  /** Who votes how (Q-VDIP-1, Q-FDIP-2): the castle leader never for the player; a nation chosen before needs `chosenAgainX` × minOpinion; opinion nets aid a pair. */
  rivalShunsPlayer: RIVAL_NEVER_VOTES_PLAYER, chosenAgainX: CHOSEN_AGAIN_OPINION_X, opinionNet: OPINION_NET_AID,
  /** Aid favour (Q-VDIP-2): net a pair over `opinionWindow` and re-checked at every council (true), or over `sessionEvery` and final (false). */
  favourRecheck: FAVOUR_NET_OVER_OPINION_WINDOW,
  /** Mediation: a war is both sides losing `warLoss` troops (or a flag castle) to each other in `warWindow` turns; a truce of `truceBells`; kept, +`mediationFavour` (and +`mediationOpinion` with both). */
  warLoss: 80, warWindow: 40, truceBells: 20, mediationFavour: 25, mediationOpinion: 8, pairGap: 40,
  /** The AI: the diplomacy nation aids every `aiAidEvery` turns from `aiFromBells` after the start, from `aiShareBps` of its production; the castle leader every `rivalAidEvery`. */
  aiFromBells: AI_AID_FROM_BELLS, aiAidEvery: 5, rivalAidEvery: 6, aiShareBps: 6_000,
});

const isNation = n => Number.isInteger(n) && n >= 0 && n < NATIONS;
const pairKey = (a, b) => (a < b ? `${a}:${b}` : `${b}:${a}`);

/** A fresh state (nothing started). */
export function createDiplomacy(rules = DEMO_DIPLOMACY) {
  return { rules: { ...rules }, start: null, seq: 0, requests: [], caravans: [], aid: [], damage: [], truces: [], favour: Array(NATIONS).fill(0), earned: Array(NATIONS).fill(0),
    credited: new Map(), credits: [], sessions: [], streak: null, pledges: new Map(), reach: null, log: [] };
}

/** The session bells: the first `firstSession` turns after the start, then every `sessionEvery`. Is b one? */
export const isSession = (st, b) => st.start !== null && b - st.start >= st.rules.firstSession && (b - st.start - st.rules.firstSession) % st.rules.sessionEvery === 0;
/** The next session's bell at or after b (null before the start). */
export const nextSession = (st, b) => { if (st.start === null) return null; const k = Math.max(0, Math.ceil((b - st.start - st.rules.firstSession) / st.rules.sessionEvery)); return st.start + st.rules.firstSession + k * st.rules.sessionEvery; };
/** The session window a bell is in (favour caps): 0 before the first session, then one a session. */
const windowOf = (st, b) => (st.start === null ? 0 : Math.max(0, Math.floor((b - st.start - st.rules.firstSession) / st.rules.sessionEvery) + 1));

/**
 * The AI nations post requests (pure, deterministic): every nation of `nations` with no open request, whose last one
 * closed `requestEvery` turns ago (or never posted, from the start + its index), posts one: a material in turn and an
 * amount between requestMin and requestMax (steps of 10). Expired requests close. → the new requests.
 */
export function postRequests(st, b, nations) {
  if (st.start === null || st.reach) return [];
  for (const r of st.requests) if (r.state === 'open' && b >= r.until) { r.state = 'expired'; st.log.push({ bell: b, kind: 'expired', request: r.id, nation: r.nation }); }
  const out = [];
  for (const n of [...nations].filter(isNation).sort((a, c) => a - c)) {
    const mine = st.requests.filter(r => r.nation === n);
    if (mine.some(r => r.state === 'open')) continue;
    const last = mine.at(-1);
    const due = last ? Math.max(last.closed ?? last.until, last.posted + st.rules.requestEvery) : st.start + 1 + n;
    if (b < due) continue;
    const k = mine.length, span = Math.floor((st.rules.requestMax - st.rules.requestMin) / 10) + 1;
    const r = { id: ++st.seq, nation: n, mat: (n + k) % MATERIALS.length, amount: st.rules.requestMin + 10 * ((n * 7 + k * 3) % span), filled: 0, posted: b, until: b + st.rules.requestLife, state: 'open', closed: null };
    st.requests.push(r); out.push(r);
    st.log.push({ bell: b, kind: 'request', request: r.id, nation: n, mat: r.mat, amount: r.amount });
  }
  return out;
}

/** What a request still lacks after what is delivered and what is on the road to it. */
export function lackOf(st, r) {
  const road = st.caravans.filter(c => c.state === 'road' && c.request === r.id).reduce((a, c) => a + c.units, 0);
  return Math.max(0, r.amount - r.filled - road);
}

/** Turns an aid caravan takes on a path of `n` hexes (both ends included). */
export const walkTurns = (rules, n) => Math.max(1, Math.ceil((n - 1) / rules.speed));

/**
 * Send aid: `{from, request, path, stores, bell}` (`stores` = the sender's whole units by MATERIALS index) → `{ok: true,
 * caravan, units, mat}` or `{ok: false, code}` (NotStarted, BadData, Done, NoRequest, Self, NoPath, OnRoad, Empty). The
 * caller takes `units` of the material from the sender's village.
 */
export function sendAid(st, { from, request, path, stores, bell }) {
  if (st.start === null) return { ok: false, code: 'NotStarted' };
  if (!isNation(from) || !Number.isInteger(bell)) return { ok: false, code: 'BadData' };
  if (st.reach) return { ok: false, code: 'Done' };
  const r = st.requests.find(x => x.id === request);
  if (!r || r.state !== 'open') return { ok: false, code: 'NoRequest' };
  if (r.nation === from) return { ok: false, code: 'Self' };
  if (!Array.isArray(path) || path.length < 2) return { ok: false, code: 'NoPath' };
  if (st.caravans.filter(c => c.from === from && c.state === 'road').length >= st.rules.maxOnRoad) return { ok: false, code: 'OnRoad' };
  const units = Math.max(0, Math.min(st.rules.capacity, lackOf(st, r), Math.floor(stores?.[r.mat] ?? 0)));
  if (!units) return { ok: false, code: 'Empty' };
  const c = { id: ++st.seq, from, to: r.nation, request: r.id, mat: r.mat, units, path: path.map(h => ({ q: h.q, r: h.r })), depart: bell, arrive: bell + walkTurns(st.rules, path.length), state: 'road' };
  st.caravans.push(c);
  st.log.push({ bell, kind: 'aid', caravan: c.id, from, to: r.nation, request: r.id, mat: r.mat, units, arrive: c.arrive });
  return { ok: true, caravan: c, units, mat: r.mat };
}

/** Where an aid caravan stands at bell b (a hex of its path). */
export const caravanAt = (st, c, b) => c.path[Math.max(0, Math.min(c.path.length - 1, (b - c.depart) * st.rules.speed))];

/** The favour a delivery earns (pure): net of what the recipient gave the sender in the window, capped a recipient a window. */
function creditOf(st, from, to, units, b) {
  const w = windowOf(st, b), k = `${from}>${to}:${w}`;
  if (st.rules.favourRecheck) {
    // (Q-VDIP-2 a: net over the opinion window, minus the favour this pair's aid already earned in it; the cap a recipient a council window holds)
    const lo = b - st.rules.opinionWindow, sofar = creditedIn(st, from, to, lo);
    const due = Math.max(0, Math.floor(netAid(st, from, to, lo) / st.rules.aidPerFavour) - sofar), had = st.credited.get(k) ?? 0;
    const add = Math.max(0, Math.min(due, st.rules.favourCap - had));
    st.credited.set(k, had + add);
    if (add) (st.credits ??= []).push({ bell: b, from, to, favour: add });
    return add;
  }
  const lo = b - st.rules.sessionEvery;
  const given = (a, c) => st.aid.filter(x => x.from === a && x.to === c && x.bell > lo).reduce((s, x) => s + x.units, 0);
  // (the delivery is already in st.aid: the net is what this pair's aid in the window says after it)
  const net = Math.max(0, given(from, to) - given(to, from));
  const due = Math.floor(net / st.rules.aidPerFavour), had = st.credited.get(k) ?? 0;
  const add = Math.max(0, Math.min(st.rules.favourCap, due) - had);
  st.credited.set(k, had + add);
  return add;
}

/** Aid `from` gave `to` after bell lo (units), and the same net of what `to` gave `from` (≥ 0). */
const aidIn = (st, from, to, lo) => st.aid.filter(x => x.from === from && x.to === to && x.bell > lo).reduce((s, x) => s + x.units, 0);
const netAid = (st, from, to, lo) => Math.max(0, aidIn(st, from, to, lo) - aidIn(st, to, from, lo));
/** The favour `from`'s aid to `to` earned after bell lo (what was taken back counted off). */
const creditedIn = (st, from, to, lo) => (st.credits ?? []).filter(x => x.from === from && x.to === to && x.bell > lo).reduce((s, x) => s + x.favour, 0);

/**
 * Q-VDIP-2 (a) — at a council: for every pair, the favour its aid earned in the opinion window is at most what the NET
 * aid of the window is worth; the rest is taken back (a wash: both sent, so neither keeps it). Favour already spent is
 * not owed. Idempotent within a bell. → `[{from, to, favour}]` (favour taken).
 */
export function recheckFavour(st, b) {
  if (!st.rules.favourRecheck || st.start === null) return [];
  const lo = b - st.rules.opinionWindow, out = [];
  const pairs = new Set((st.credits ?? []).filter(x => x.bell > lo).map(x => `${x.from}>${x.to}`));
  for (const k of [...pairs].sort()) {
    const [from, to] = k.split('>').map(Number);
    const over = creditedIn(st, from, to, lo) - Math.floor(netAid(st, from, to, lo) / st.rules.aidPerFavour);
    if (over <= 0) continue;
    const take = Math.min(over, st.favour[from]);
    st.credits.push({ bell: b, from, to, favour: -over });
    st.favour[from] -= take; st.earned[from] -= take;
    st.log.push({ bell: b, kind: 'favour-back', from, to, favour: take });
    out.push({ from, to, favour: take });
  }
  return out;
}

/**
 * The turn's aid deliveries (pure; after the bell's resolve): every caravan whose arrival is due delivers its units to
 * its request (and the recipient's village — the caller adds them), records the aid and credits favour. → `[{caravan,
 * favour}]`.
 */
export function deliver(st, b) {
  const out = [];
  for (const c of st.caravans) {
    if (c.state !== 'road' || b < c.arrive) continue;
    c.state = 'arrived';
    const r = st.requests.find(x => x.id === c.request);
    if (r) { r.filled += c.units; if (r.state === 'open' && r.filled >= r.amount) { r.state = 'filled'; r.closed = b; } }
    st.aid.push({ bell: b, from: c.from, to: c.to, units: c.units, mat: c.mat });
    const favour = creditOf(st, c.from, c.to, c.units, b);
    st.favour[c.from] += favour; st.earned[c.from] += favour;
    st.log.push({ bell: b, kind: 'delivered', caravan: c.id, from: c.from, to: c.to, units: c.units, mat: c.mat, favour });
    out.push({ caravan: c, favour });
  }
  return out;
}

/** A clash's losses: `victim` lost `troops` to `attacker` (both nations). Recorded for opinion and wars; breaks a truce between them. */
export function recordLoss(st, b, attacker, victim, troops) {
  if (st.start === null || !isNation(attacker) || !isNation(victim) || attacker === victim || !(troops > 0)) return;
  st.damage.push({ bell: b, from: attacker, to: victim, troops: Math.round(troops), castle: 0 });
  for (const t of st.truces) if (t.state === 'on' && pairKey(t.a, t.b) === pairKey(attacker, victim)) { t.state = 'broken'; t.end = b; st.log.push({ bell: b, kind: 'truce-broken', by: t.by, a: t.a, b: t.b }); }
}
/** A flag castle held by `victim` taken by `attacker`. */
export function recordCastle(st, b, attacker, victim) {
  if (st.start === null || !isNation(attacker) || !isNation(victim) || attacker === victim) return;
  st.damage.push({ bell: b, from: attacker, to: victim, troops: 0, castle: 1 });
}

/** The opinion `voter` has of `cand` at bell b (pure). */
export function opinionOf(st, voter, cand, b) {
  const lo = b - st.rules.opinionWindow, R = st.rules;
  const aid = R.opinionNet ? netAid(st, cand, voter, lo) : aidIn(st, cand, voter, lo);
  const lost = st.damage.filter(x => x.from === cand && x.to === voter && x.bell > lo);
  const peace = st.truces.filter(t => t.by === cand && t.state === 'kept' && (t.a === voter || t.b === voter) && t.end > lo).length;
  return Math.floor(aid / R.aidPerOpinion) + peace * R.mediationOpinion - Math.floor(lost.reduce((s, x) => s + x.troops, 0) / R.lossPerOpinion) - lost.reduce((s, x) => s + x.castle, 0) * R.castleOpinion;
}

/** Whether the council chose nation c at any session so far. */
export const chosenBefore = (st, c) => st.sessions.some(s => s.chosen === c);
/** The opinion a voter needs of `cand` to vote for it: `minOpinion`, × `chosenAgainX` when the council chose `cand` before (Q-VDIP-1 b). */
export const needOpinion = (st, cand) => st.rules.minOpinion * (chosenBefore(st, cand) ? st.rules.chosenAgainX ?? 1 : 1);
/**
 * An AI nation's vote now (pure): of the nations it likes at least `needOpinion`, the one it likes most; never itself,
 * never `shun` (the world passes the player when the voter is the player's castle rival and `rivalShunsPlayer`, Q-VDIP-1 b).
 * Ties → the lower index (not "more aid given": D-verify-dip-1). Null = abstain.
 */
export function aiVoteOf(st, voter, b, { shun = null } = {}) {
  let best = null, bo = -Infinity;
  for (let c = 0; c < NATIONS; c++) {
    if (c === voter || c === shun) continue;
    const o = opinionOf(st, voter, c, b);
    if (o >= needOpinion(st, c) && o > bo) { best = c; bo = o; }
  }
  return best;
}

/** The wars a mediator may end (pure): pairs of nations that both lost `warLoss` to each other in the last `warWindow` turns. → `[{a, b, lostA, lostB}]`. */
export function warsOf(st, b) {
  const lo = b - st.rules.warWindow, by = new Map();
  for (const x of st.damage) {
    if (x.bell <= lo) continue;
    // (a flag castle taken counts as a whole war's loss: `warLoss`)
    const k = pairKey(x.from, x.to), v = by.get(k) ?? { a: Math.min(x.from, x.to), b: Math.max(x.from, x.to), lostA: 0, lostB: 0 }, lost = x.troops + x.castle * st.rules.warLoss;
    if (x.to === v.a) v.lostA += lost; else v.lostB += lost;
    by.set(k, v);
  }
  return [...by.values()].filter(v => v.lostA >= st.rules.warLoss && v.lostB >= st.rules.warLoss && !truceOn(st, v.a, v.b, b)).sort((x, y) => x.a - y.a || x.b - y.b);
}
/** Whether a truce between a and b holds at bell b. */
export const truceOn = (st, a, c, b) => isNation(a) && isNation(c) && st.truces.some(t => t.state === 'on' && pairKey(t.a, t.b) === pairKey(a, c) && b < t.end);

/**
 * Mediate (pure): `{by, a, b, bell, accepts}` (`accepts(n)` = whether nation n takes the mediation; the world asks its AI)
 * → `{ok: true, truce}` or `{ok: false, code}` (NotStarted, BadData, Done, Party, NoWar, Busy, Recent, Refused).
 */
export function mediate(st, { by, a, b: c, bell, accepts = () => true }) {
  const why = mediateWhy(st, { by, a, b: c, bell, accepts });
  if (why === 'Refused') st.log.push({ bell, kind: 'mediation-refused', by, a: Math.min(a, c), b: Math.max(a, c) });
  if (why) return { ok: false, code: why };
  const t = { by, a: Math.min(a, c), b: Math.max(a, c), bell, end: bell + st.rules.truceBells, state: 'on' };
  st.truces.push(t);
  st.log.push({ bell, kind: 'truce', by, a: t.a, b: t.b, end: t.end });
  return { ok: true, truce: { ...t } };
}

/**
 * Why mediate() would refuse `{by, a, b, bell, accepts}` now — its codes in its own order — or null when a press would make
 * the truce. Pure: no log, nothing changed (fix-loop49, loop-play49 BREAK-2: the card asks it before it offers the button).
 */
export function mediateWhy(st, { by, a, b: c, bell, accepts = () => true }) {
  if (st.start === null) return 'NotStarted';
  if (![by, a, c].every(isNation) || a === c || !Number.isInteger(bell)) return 'BadData';
  if (st.reach) return 'Done';
  if (by === a || by === c) return 'Party';
  if (!warsOf(st, bell).some(w => pairKey(w.a, w.b) === pairKey(a, c))) return 'NoWar';
  // (a truce at its end stays 'on' until settleTruces runs in that turn's npc step: still the mediator's one truce)
  if (st.truces.some(t => t.state === 'on' && t.by === by)) return 'Busy';
  if (st.truces.some(t => pairKey(t.a, t.b) === pairKey(a, c) && bell - t.bell < st.rules.pairGap)) return 'Recent';
  if (!accepts(a) || !accepts(c)) return 'Refused';
  return null;
}
/** The first bell the pair a–c may be mediated again (`pairGap` after its last truce), or null when no truce stops it. */
export function pairAgainAt(st, a, c) {
  const last = st.truces.filter(t => pairKey(t.a, t.b) === pairKey(a, c)).reduce((m, t) => Math.max(m, t.bell), -Infinity);
  return Number.isFinite(last) ? last + st.rules.pairGap : null;
}

/** Truces that reached their end unbroken are KEPT: the mediator's favour. → the kept truces. */
export function settleTruces(st, b) {
  const out = [];
  for (const t of st.truces) {
    if (t.state !== 'on' || b < t.end) continue;
    t.state = 'kept';
    st.favour[t.by] += st.rules.mediationFavour; st.earned[t.by] += st.rules.mediationFavour;
    st.log.push({ bell: b, kind: 'truce-kept', by: t.by, a: t.a, b: t.b, favour: st.rules.mediationFavour });
    out.push(t);
  }
  return out;
}

/** A nation's pledge for the next session: `{vote, buy, counter}` (vote: a nation or null; buy: votes for itself; counter: `{nation: k}`). */
export function pledge(st, n, { vote, buy, counter } = {}) {
  if (st.start === null) return { ok: false, code: 'NotStarted' };
  if (!isNation(n)) return { ok: false, code: 'BadData' };
  if (st.reach) return { ok: false, code: 'Done' };
  const p = { ...(st.pledges.get(n) ?? { vote: null, buy: 0, counter: {} }) };
  if (vote !== undefined) { if (vote !== null && (!isNation(vote) || vote === n)) return { ok: false, code: vote === n ? 'Self' : 'BadData' }; p.vote = vote; }
  if (buy !== undefined) { if (!Number.isInteger(buy) || buy < 0) return { ok: false, code: 'BadData' }; p.buy = buy; }
  if (counter !== undefined) {
    if (!counter || typeof counter !== 'object') return { ok: false, code: 'BadData' };
    const c = {};
    for (const [k, v] of Object.entries(counter)) { const x = Number(k); if (!isNation(x) || x === n || !Number.isInteger(v) || v < 0) return { ok: false, code: 'BadData' }; if (v) c[x] = v; }
    p.counter = c;
  }
  const spend = p.buy + Object.values(p.counter).reduce((a, v) => a + v, 0);
  if (spend > st.rules.maxSpend) return { ok: false, code: 'TooMany' };
  if (spend * st.rules.favourPerVote > st.favour[n]) return { ok: false, code: 'Favour' };
  st.pledges.set(n, p);
  return { ok: true, pledge: { ...p, counter: { ...p.counter } } };
}

/**
 * The council's count (pure, no change): `votes` = `{voter: cand|null}`, `spend` = `{nation: {buy, counter}}` →
 * `{base, total, chosen, tied, aidGiven}` (base[c]: how many OTHER nations voted c; chosen: the lone highest total — on a
 * tie, with `rules.tieBreak` 'aid' (Q-I21-2 b), the tied nation with the most aid delivered if that is one nation — with
 * ≥ needVotes base, or null; tied: the nations of a top tie, else null; aidGiven[n]: aid units n delivered since the start).
 */
export function tally(st, votes, spend = {}) {
  const base = Array(NATIONS).fill(0), total = Array(NATIONS).fill(0);
  for (const [v, c] of Object.entries(votes)) if (isNation(c) && Number(v) !== c) base[c]++;
  for (let n = 0; n < NATIONS; n++) total[n] = base[n];
  for (const [n, s] of Object.entries(spend)) {
    total[Number(n)] += s.buy ?? 0;
    for (const [c, k] of Object.entries(s.counter ?? {})) total[Number(c)] -= k;
  }
  const top = Math.max(...total), at = total.map((x, n) => (x === top ? n : -1)).filter(n => n >= 0);
  const aidGiven = Array.from({ length: NATIONS }, (_, n) => aidGivenOf(st, n));
  const cand = at.length === 1 ? at : st.rules.tieBreak === 'aid' ? mostAid(at, aidGiven) : at;
  const chosen = cand.length === 1 && base[cand[0]] >= st.rules.needVotes ? cand[0] : null;
  return { base, total, chosen, tied: at.length > 1 ? at : null, aidGiven };
}
/**
 * (solo-war-p3, wylls-solo-mvp-handoff.md PR 3: the war's T45 EXILE VOTE, held with the second council) The exile count
 * (pure, the council's own manners: every nation one vote for ANOTHER nation, `need` votes at least): `votes` =
 * `{voter: nation|null}` → `{counts, top, exiled, tied}` — `exiled`: the lone most-voted nation with ≥ need votes, else
 * null (a tie at the top exiles nobody); `tied`: the nations of a top tie, else null. A vote for oneself is not counted.
 * The war's world (screens/personaworld.mjs) holds the vote; demopact.mjs exile() applies it.
 */
export function exileTally(votes, { need = 3 } = {}) {
  const counts = Array(NATIONS).fill(0);
  for (const [v, c] of Object.entries(votes ?? {})) if (isNation(c) && Number(v) !== c && isNation(Number(v))) counts[c]++;
  const top = Math.max(...counts), at = counts.map((x, n) => (x === top ? n : -1)).filter(n => n >= 0);
  return { counts, top, exiled: at.length === 1 && top >= need ? at[0] : null, tied: at.length > 1 && top > 0 ? at : null };
}
/** The aid units nation n delivered since the start, to any nation (Q-I21-2 b's tie-break). */
export const aidGivenOf = (st, n) => st.aid.filter(x => x.from === n).reduce((s, x) => s + x.units, 0);
/** Of the tied nations `at`, the one(s) with the most aid delivered (`aidGiven` by nation). Pure. */
export function mostAid(at, aidGiven) {
  const most = Math.max(...at.map(n => aidGiven[n] ?? 0));
  return at.filter(n => (aidGiven[n] ?? 0) === most);
}

/**
 * A council session at bell b (pure): `votes` (every nation's vote; the world fills the AI nations' from aiVoteOf and
 * the player's from its pledge), `spend` (what each nation spends; checked against its favour and maxSpend, then taken).
 * Records the session, keeps the streak, and when a nation is chosen `needStreak` sessions in a row it wins: `st.reach`.
 * → the session.
 */
export function session(st, b, votes, spend = {}) {
  recheckFavour(st, b);
  const ok = {};
  for (const [n, s] of Object.entries(spend)) {
    const x = Number(n);
    if (!isNation(x)) continue;
    const buy = Math.max(0, s.buy | 0), counter = Object.fromEntries(Object.entries(s.counter ?? {}).filter(([c, k]) => isNation(Number(c)) && Number(c) !== x && k > 0).map(([c, k]) => [Number(c), k | 0]));
    let k = buy + Object.values(counter).reduce((a, v) => a + v, 0);
    if (k > st.rules.maxSpend || k * st.rules.favourPerVote > st.favour[x]) continue;   // (not affordable: nothing spent)
    if (!k) continue;
    st.favour[x] -= k * st.rules.favourPerVote;
    ok[x] = { buy, counter };
  }
  const t = tally(st, votes, ok);
  const prev = st.streak;
  st.streak = t.chosen === null ? null : { nation: t.chosen, count: prev && prev.nation === t.chosen ? prev.count + 1 : 1 };
  const s = { bell: b, no: st.sessions.length + 1, votes: { ...votes }, spend: ok, base: t.base, total: t.total, chosen: t.chosen, streak: st.streak?.count ?? 0 };
  st.sessions.push(s);
  st.log.push({ bell: b, kind: 'session', chosen: t.chosen, base: [...t.base], total: [...t.total], tied: t.tied, aidGiven: t.aidGiven, streak: s.streak, votes: { ...votes }, spend: spendCopy(ok) });
  if (st.streak && st.streak.count >= st.rules.needStreak && !st.reach) { st.reach = { bell: b, nations: [st.streak.nation] }; st.log.push({ bell: b, kind: 'elected', nation: st.streak.nation }); }
  for (const n of Object.keys(ok)) { const p = st.pledges.get(Number(n)); if (p) st.pledges.set(Number(n), { ...p, buy: 0, counter: {} }); }
  return s;
}

/** (recs-race, owner Q-LP49-1 (a)) A session's favour spend as the card shows it: `{nation: {buy, counter: {nation: k}}}`. */
const spendCopy = sp => Object.fromEntries(Object.entries(sp ?? {}).map(([n, x]) => [n, { buy: x.buy ?? 0, counter: { ...(x.counter ?? {}) } }]));

/** What the page's goal card reads (inside GET /h/demo/goal): favour, opinions of the player, requests, wars, the next session, the last sessions. */
export function recordOf(st, player, b, { votes = null, acceptsOf = () => true } = {}) {
  const others = Array.from({ length: NATIONS }, (_, n) => n).filter(n => n !== player);
  return { rules: { ...st.rules }, start: st.start, reach: st.reach, nextSession: st.reach ? null : nextSession(st, b), streak: st.streak ? { ...st.streak } : null,
    favour: [...st.favour], earned: [...st.earned], aidGiven: Array.from({ length: NATIONS }, (_, n) => aidGivenOf(st, n)),
    opinions: isNation(player) ? Object.fromEntries(others.map(n => [n, opinionOf(st, n, player, b)])) : {},
    leaning: votes ?? {}, pledge: isNation(player) ? { ...(st.pledges.get(player) ?? { vote: null, buy: 0, counter: {} }) } : null,
    requests: st.requests.filter(r => r.state === 'open').map(r => ({ id: r.id, nation: r.nation, mat: r.mat, amount: r.amount, filled: r.filled, lack: lackOf(st, r), until: r.until })),
    caravans: st.caravans.filter(c => c.state === 'road').map(c => ({ id: c.id, from: c.from, to: c.to, units: c.units, mat: c.mat, arrive: c.arrive, at: caravanAt(st, c, b) })),
    // (fix-loop49, loop-play49 BREAK-2) each war carries why the player's press would be refused now (null: it would make
    //  the truce; `acceptsOf(n, foe)` = the world's AI answer), and for 'Recent' the turn the pair may be mediated again
    wars: warsOf(st, b).map(w => {
      if (!isNation(player)) return w;
      const why = mediateWhy(st, { by: player, a: w.a, b: w.b, bell: b, accepts: n => acceptsOf(n, n === w.a ? w.b : w.a) });
      return { ...w, why, ...(why === 'Recent' ? { again: pairAgainAt(st, w.a, w.b) } : {}) };
    }), truces: st.truces.filter(t => t.state === 'on').map(t => ({ ...t })),
    sessions: st.sessions.slice(-3).map(s => ({ bell: s.bell, no: s.no, base: [...s.base], total: [...s.total], chosen: s.chosen, streak: s.streak, votes: { ...s.votes }, spend: spendCopy(s.spend) })),
    recent: st.log.filter(x => ['delivered', 'truce', 'truce-kept', 'truce-broken', 'mediation-refused', 'session'].includes(x.kind) && (x.kind === 'session' || x.from === player || x.by === player)).slice(-6).map(x => ({ ...x })) };
}
