// launch-lane3 (2026-12-25): an AI resident's MARCH, played in the simulated World 4 (screens/w4/world.mjs: World 4's own
// season numbers, land, castles and battles, in memory). What runs is the devnet resident's own code — observer, rule
// brain, runner, transport, march port (workstreams/13-citizens/resident) — and the page's sealed march under it, against
// a scripted gateway that asks of a march what the operator's gateway asks and a herald that answers in the real one's
// bytes. KEY-FREE: no key is made and nothing signs. A resident's and the payer's signatures are fixed stand-ins, so the
// gateway here compares the message byte for byte and no signature (the real gateway's flow, with real vectors, is
// web-frontier-guest-march.test.mjs's). No network: `fetch` is the simulated world's own.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, statSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createW4, GENESIS_TS, FIRST_TURN, TURN_SECS, STARTER_HOST, KEEP_TURNS, TIP } from '../screens/w4/world.mjs';
import { createResident } from '../screens/w4/resident.mjs';
import { HOST, GATEWAY, address, standIn, noKey, operatorOf, actsOf, renewalOf } from '../screens/w4/operator.mjs';
import { createObserver } from '../../workstreams/13-citizens/resident/local/observe.mjs';
import { LOCAL_LIMITS, SESSION_SECONDS } from '../../workstreams/13-citizens/resident/local/brain.mjs';
import { devnetLimits } from '../../workstreams/13-citizens/resident/devnet/limits.mjs';
import { sha256 } from '../../permutation-server/web/sdk/sha256.mjs';
import { TILE_OFFSETS, tileHex } from '../../permutation-server/web/frontier/fgeo.mjs';
import { sponsoredMarchWorst } from '../../permutation-server/web/frontier/fsponsored-act.mjs';
import { provinceDistance, REACH_PROVINCES } from '../src/frontier/local-play-operator-march.mjs';
import { MUSTER_MIN } from '../src/frontier/local-play-operator-war.mjs';
import { MARCH_WORST_LAMPORTS, SWITCH_EVERY_MS } from '../../workstreams/13-citizens/resident/devnet/march.mjs';
import { createBudget, createDevnetTransport, createSigMap, discoverDevnet, worstOf } from '../../workstreams/13-citizens/resident/devnet/transport.mjs';
import { encode } from '../../permutation-server/web/sdk/base58.mjs';
import { fromBase64 } from '../../permutation-server/web/sdk/bytes.mjs';
import { MARCH_LIMITS, SETTLE_WAIT_SECS, WAR_SCORES, marchHolds, turnKeptFor, wakesForMarch, warCandidates } from '../../workstreams/13-citizens/resident/local/war.mjs';
import { localCandidates } from '../../workstreams/13-citizens/resident/local/brain.mjs';
import { ARCHETYPE_NAMES } from '../../workstreams/13-citizens/resident/personality.mjs';
import { noteEvents } from '../../workstreams/13-citizens/resident/diplomacy.mjs';
import { WAITS, beginsAtEdge } from '../../workstreams/13-citizens/resident/devnet/homes.mjs';
import { world4Answer } from '../src/frontier/devnet-world4-judges.mjs';
import { decodeAccount } from '../client/src/frontier/codec.mjs';
import { initialState } from '../src/frontier/wide-flags.mjs';
import { LOCAL_MARKER_DEFAULTS, markerAnswerOf, markerStep, provinceFacts } from '../src/frontier/local-play-marker.mjs';
import { requestSites } from '../../permutation-server/web/frontier/home.mjs';
import { accountsFor, buildShape } from '../../permutation-server/web/frontier/fplay.mjs';
import { relayLoadedLimit } from '../../permutation-server/web/sdk/frontier/budgets.mjs';
import { parseTransaction } from '../../permutation-server/web/sdk/solana-tx.mjs';

// ------------------------------------------------------------------ a world with residents
let realFetch, dir, made = 0;
before(() => { realFetch = globalThis.fetch; dir = mkdtempSync(join(tmpdir(), 'w4-march-')); });
after(() => { globalThis.fetch = realFetch; rmSync(dir, { recursive: true, force: true }); });

/** A simulated World 4 at `turn`, its operator and its clock; `globalThis.fetch` is theirs until the next one is made. */
async function start({ seed = 'w4', turn = FIRST_TURN + 1, into = 400, keeper = undefined } = {}) {
  const clock = { t: GENESIS_TS + TURN_SECS * turn + into }, w = await createW4({ seed, now: () => clock.t, ...(keeper ? { resolveAfter: keeper } : {}) }), op = operatorOf(w, clock);
  globalThis.fetch = op.fetch;
  w.settle();
  return { w, op, clock };
}
const free = pv => Array.from({ length: pv.siteCount }, (_, s) => s).find(s => pv.siteMirror[s].state === 0);
/** Castles of other nations around a province that can be taken at all (the heartland's cannot), and their distance. */
const castles = (w, h, nation, d = REACH_PROVINCES) => w.provinces().filter(x => x.keep.tile !== null && !(x.keep.flags & 1) && x.keep.holder !== nation && provinceDistance(x, h) <= d);
/** A province of the heartland where `nation` may found, that satisfies `ok`. */
const homeFor = (w, nation, ok = () => true) => { const x = w.provinces().find(v => v.ring >= 2 && v.ring <= 3 && w.nationOf(v.p, v.q) === nation && free(v) !== undefined && ok(v)); assert.ok(x, `no home for nation ${nation}`); return { p: x.p, q: x.q, site: free(x) }; };

/** One AI resident with a village of World 4 (its starter army of 500 spearmen), acting through `act` where the transport would need a real signature. */
async function settle(g, { nation = 0, home = homeFor(g.w, nation), perDay = MARCH_LIMITS.perDay, archetype = null, goal = 'village-first', village = {}, name = `r${++made}`, keyEnds = null, renew = null } = {}) {
  const { w, op, clock } = g, wallet = { address: address(`${name}: its wallet`) }, session = { address: address(`${name}: its session key`) }, folder = join(dir, name), log = [], acts = [];
  w.join({ wallet: wallet.address, session: session.address, nation, sessionExpiry: keyEnds });
  const H = w.found({ wallet: wallet.address, ...home, ...village });
  const act = actsOf({ w, op, name, wallet, session, acts }), asked = [], renewed = renewalOf({ w, op, name, wallet, session, asked });
  const again = (more = {}) => createResident({ name, wallet, session, base: HOST, gateway: GATEWAY, dir: folder, now: () => clock.t * 1000, bellNow: async () => w.turn(), nation, goal, archetype, perDay, sign: bytes => standIn(name, bytes), act, renew: renew ? end => renew(end, renewed) : renewed, log, ...more });
  const r = { name, H, home, nation, log, acts, asked, folder, wallet: wallet.address, parts: await again(), again: async more => { r.parts = await again(more); return r; }, step: () => r.parts.step(),
    posts: () => op.seen.marches.filter(m => m.wallet === wallet.address), said: what => log.filter(l => l.step === 'march' && l.what === what) };
  return r;
}
/** The residents live on, one look each every `every` seconds of the world's time, until `until()` or turn `turn`. → whether `until()` came. */
async function live(g, residents, { turn, every = 60, until = () => false, seen = () => {} }) {
  while (g.w.turn() < turn) {
    // (as the client's loop does: while its budget waits, a resident does nothing)
    for (const r of residents) if (!r.parts.budget.check(10_000)) seen(await r.step(), r);
    if (until()) return true;
    g.clock.t += every;
  }
  return until();
}
const into = g => (g.clock.t - GENESIS_TS) % TURN_SECS;
/** Where a resident's marches went, as only its own file knows it before they arrive. */
const memoryOf = r => JSON.parse(readFileSync(join(r.folder, 'devnet-marches.json'), 'utf8'));
/** Whether a text names the province (or the tile) `to`: as `p,q`, or as two fields. */
const names = (s, to) => new RegExp(`(^|[^-\\d])${to.p},${to.q}(?!\\d)|"p":${to.p},"q":${to.q}\\b`).test(s);
const provinceOf = (w, x) => w.provinces().find(v => v.p === x.p && v.q === x.q);
/** Whether a castle lies in the sight of a province `nation` holds (its middle and six tiles round it: map/survey.mjs), wherever the village stands. */
const shownTo = (w, nation, k) => { const at = tileHex(k.p, k.q, k.keep.tile); return w.provinces().some(y => y !== k && y.keep.holder === nation && (c => Math.max(Math.abs(c.q - at.q), Math.abs(c.r - at.r), Math.abs(c.q + c.r - at.q - at.r)) <= 6)(tileHex(y.p, y.q, 30))); };
/** Every castle but the ones of `keep` too strong for anybody here. */
const onlyCastles = (w, keep) => { for (const v of w.provinces()) if (!keep.some(k => k.p === v.p && k.q === v.q)) v.keep.troops = 5_000; };

// ------------------------------------------------------------------ the whole way
test('a new resident with the starter army marches, fights, holds the castle and takes it: sealed, paid by the operator, one POST, nothing sent twice', async () => {
  const g = await start(), { w, op } = g, home = homeFor(w, 2, x => castles(w, x, 2).length > 0), r = await settle(g, { nation: 2, home });
  assert.ok(await live(g, [r], { turn: w.turn() + 8, until: () => r.posts().length > 0 }), 'it marches within a few turns');
  // what was sent
  const [post] = r.posts(), sent = w.sent.filter(x => x.name === 'Depart');
  assert.deepEqual([r.posts().length, sent.length, sent[0].err], [1, 1, null]);
  assert.deepEqual(sent[0].signers, [op.payer, r.parts.session], 'the operator\'s payer and the session key: the wallet signs nothing');
  assert.equal(sent[0].payer, op.payer, 'the fee, the tip, the march fee and the bond are the operator\'s');
  assert.equal(post.body.fields.tip, String(TIP)); assert.ok(sponsoredMarchWorst({ tip: BigInt(TIP), marchFee: 10_000n, sealBond: 20_000n }) <= BigInt(MARCH_WORST_LAMPORTS));
  // where it goes: a castle of another nation that can be taken, near enough, guarded weakly enough
  const [m] = memoryOf(r).marches, aim = provinceOf(w, m.to);
  assert.equal(statSync(join(r.folder, 'devnet-marches.json')).mode & 0o777, 0o600);
  assert.deepEqual([aim.keep.tile, aim.keep.holder !== 2, aim.keep.flags & 1, aim.keep.troops], [m.to.tile, true, 0, 100]);
  assert.ok(provinceDistance(aim, home) <= REACH_PROVINCES);
  // on its way: said that it marches, never where to — not in the log, not in the journal
  assert.ok(await live(g, [r], { turn: m.arriveBell + 2, until: () => r.said('ended').length > 0 }), 'it sees how the march ended');
  const before = r.log.filter(l => l.at < GENESIS_TS + TURN_SECS * (m.arriveBell + 1));
  assert.ok(before.some(l => l.step === 'act' && l.order === 'Depart' && l.outcome === 'landed'));
  for (const l of before) assert.ok(!names(JSON.stringify(l), m.to), `said before it arrived: ${JSON.stringify(l).slice(0, 300)}`);
  // the battle, by the world's own record
  const x = w.battles.get(`${m.to.p},${m.to.q},${m.arriveBell}`), army = w.army(m.host), [end] = r.said('ended');
  assert.ok(x.outcome.engagements > 0 && x.guard.before === 100 && x.guard.after < 100, 'its army fought the castle\'s guard');
  assert.deepEqual([army.p, army.q, army.tile], [m.to.p, m.to.q, m.to.tile]); assert.ok(army.troops < STARTER_HOST && army.troops > 400);
  assert.deepEqual([end.end, end.to, end.stands, end.sent, end.left], ['Stays', `${m.to.p},${m.to.q},${m.to.tile}`, `${m.to.p},${m.to.q},${m.to.tile}`, STARTER_HOST, Math.floor(army.troops)]);
  assert.deepEqual([end.castle.contender, end.castle.of, end.castle.guard], [2, KEEP_TURNS, x.guard.after]);
  // it stands there until the castle is its nation's, and says so once; half of it stays as the guard, the rest comes home
  const reserve = r.H.reserve[0], stood = w.castle(m.to.p, m.to.q);
  let last = army.troops, home0 = reserve;
  assert.equal(stood.contender, 2);
  assert.ok(await live(g, [r], { turn: w.turn() + KEEP_TURNS + 2, every: 150, until: () => r.said('taken').length > 0, seen: () => { const a = w.army(m.host); if (a?.ready) { last = a.troops; home0 = r.H.reserve[0]; } } }), 'the castle is taken');
  const now = w.castle(m.to.p, m.to.q);
  assert.deepEqual([now.holder, now.lastTakenFrom, now.troops], [2, stood.holder, Math.floor(last / 2)]);
  g.clock.t += 2 * TURN_SECS; w.settle();   // (the other half walks home)
  assert.ok(last > 400 && r.H.reserve[0] >= home0 + Math.floor(last / 2) - 1, `${home0} → ${r.H.reserve[0]}`);
  assert.deepEqual([r.said('taken').length, r.said('not-taken').length, w.sent.filter(y => y.name === 'Depart' && y.d.host_id === BigInt(m.host)).length], [1, 0, 1]);
});

/** A resident beside a castle of its nation that another nation's army of 300 is taking, and a castle of another nation it could take instead. */
async function underAttack(g, more = {}) {
  const { w } = g, own = (v, n) => w.provinces().find(x => x.keep.tile !== null && !(x.keep.flags & 1) && x.keep.holder === n && provinceDistance(x, v) <= 2);
  const nation = [0, 1, 2, 3, 4, 5].find(n => w.provinces().some(v => v.ring >= 2 && v.ring <= 3 && w.nationOf(v.p, v.q) === n && own(v, n) && castles(w, v, n).length)), home = homeFor(w, nation, v => own(v, nation) && castles(w, v, nation).length), k = own(home, nation);
  const enemy = { wallet: address('an enemy\'s wallet'), session: address('an enemy\'s session'), nation: (nation + 1) % 6 }, r = await settle(g, { nation, home, ...more });
  w.join(enemy); w.found({ wallet: enemy.wallet, ...homeFor(w, enemy.nation), army: 0 });
  return { r, k, nation, enemy, id: w.stand({ wallet: enemy.wallet, troops: 300, p: k.p, q: k.q, tile: k.keep.tile }) };
}

test('a castle of its nation under attack comes first: the army goes there and the attackers\' count is broken', async () => {
  const g = await start(), { w } = g, { r, k, nation, enemy, id } = await underAttack(g);
  assert.ok(await live(g, [r], { turn: w.turn() + 8, until: () => r.posts().length > 0 }));
  const [m] = memoryOf(r).marches, seen = r.log.filter(l => l.step === 'war').at(-1);
  assert.deepEqual([m.kind, m.to], ['defend', { p: k.p, q: k.q, tile: k.keep.tile }]); assert.equal(r.log.filter(l => l.step === 'decide').at(-1).choice, `defend:${m.host}`);
  assert.ok(r.log.some(l => l.step === 'war' && l.underAttack), JSON.stringify(seen)); assert.equal(w.castle(k.p, k.q).contender, enemy.nation);
  assert.ok(await live(g, [r], { turn: m.arriveBell + 2, until: () => r.said('ended').length > 0 }));
  assert.equal(r.said('ended')[0].kind, 'defend');
  g.clock.t += TURN_SECS; assert.equal(w.army(id), null, 'the attackers are gone (what was left of them went home)');
  assert.deepEqual([w.castle(k.p, k.q).holder, w.castle(k.p, k.q).contender, w.castle(k.p, k.q).progress], [nation, null, 0]);
});

// ------------------------------------------------------------------ never too often
test('its own limits: three turns apart, the day\'s last march kept for a defence, a restart forgets nothing, the operator\'s next day begins again', async () => {
  // (turn 90 begins the operator's next day: 00:00 in Japan)
  const g = await start({ turn: 60 }), { w } = g, home = homeFor(w, 2, x => castles(w, x, 2, 2).length > 2), r = await settle(g, { nation: 2, home, perDay: 3, village: { reserve: [1_500, 0, 0, 0, 0, 0, 0, 0] } });
  await live(g, [r], { turn: 75 });
  w.stand({ wallet: r.wallet, p: home.p, q: home.q, tile: r.H.tile });   // (a third army, with a third castle to go to)
  const turns = r.posts().map(p => p.turn);
  assert.equal(turns.length, 2, `two of three: the last one is for a defence (${turns})`); assert.ok(turns[1] - turns[0] >= 3, `three turns apart (${turns})`); assert.deepEqual({ ...MARCH_LIMITS }, { perDay: 4, perDayMax: 10, gapTurns: 3 });
  assert.notDeepEqual(memoryOf(r).marches[0].to, memoryOf(r).marches[1].to, 'never two armies to one castle');
  await r.again();
  assert.equal(r.parts.marches.view().sentToday, 2);
  await live(g, [r], { turn: 90, every: 150 });
  assert.equal(r.posts().length, 2);
  assert.ok(r.log.some(l => l.step === 'decide' && l.candidates.some(c => c.id.startsWith('march:') && c.held?.includes('the last march of the day is kept for a defence'))));
  await live(g, [r], { turn: 100, every: 150, until: () => r.posts().length > 2 });
  assert.equal(r.posts().length, 3); assert.notEqual(r.posts()[2].day, r.posts()[0].day);
});

test('two armies and one castle: one goes; the other stays while the first is on its way, and while it stands there', async () => {
  const g = await start(), { w } = g, seen = x => castles(w, x, 2, 2).filter(k => shownTo(w, 2, k)), home = homeFor(w, 2, x => seen(x).length > 0), k = seen(home)[0], r = await settle(g, { nation: 2, home });
  onlyCastles(w, [k]);
  w.stand({ wallet: r.wallet, p: home.p, q: home.q, tile: r.H.tile });
  const both = w.provinces().flatMap(x => x.entries).filter(e => e.troops > 0 && e.faction === 2).map(e => String(e.id));
  assert.equal(both.length, 2);
  assert.ok(await live(g, [r], { turn: w.turn() + 8, every: 120, until: () => r.posts().length > 0 }));
  const [m] = memoryOf(r).marches;
  await live(g, [r], { turn: m.arriveBell + 6, every: 120 });
  assert.equal(r.posts().length, 1); assert.deepEqual([w.army(m.host).p, w.army(m.host).q], [k.p, k.q]);
  const other = w.army(both.find(id => id !== m.host));
  assert.deepEqual([other.p, other.q], [home.p, home.q], 'the other army is at home');
});

test('the operator\'s limit on marches stops the marches until its next day, and nothing else the resident does', async () => {
  const g = await start({ turn: 84 }), { w, op } = g, r = await settle(g, { nation: 2, home: homeFor(w, 2, x => castles(w, x, 2).length > 0) });
  op.over.perDay = 0;
  assert.ok(await live(g, [r], { turn: 89, until: () => r.posts().length > 0 }));
  const paused = r.log.find(l => l.step === 'budget' && l.what === 'marches-paused'), acted = r.acts.length;
  assert.equal(paused.code, 'SponsorMarchDailyCount'); assert.equal(paused.until, '2026-12-20T15:00:00.000Z');
  assert.deepEqual([r.parts.budget.check(10_000), r.parts.marches.view().sentToday], [null, 0], 'its other orders are not stopped, and the march is given back');
  r.H.stores.forEach(s => { s.value = Math.max(s.value, 900_000); });
  await live(g, [r], { turn: 90 });
  assert.equal(r.posts().length, 1, 'not asked again today'); assert.ok(r.acts.length > acted, 'the village goes on');
  op.over.perDay = 200;
  assert.ok(await live(g, [r], { turn: 94, until: () => r.posts().length > 1 }), 'the next day it marches'); assert.equal(r.posts()[1].taken, true);
});

test('a march the program refuses for good is asked for less and less; one whose turn had changed is asked again next turn', async () => {
  const g = await start(), { w, op } = g, r = await settle(g, { nation: 2, home: homeFor(w, 2, x => castles(w, x, 2).length > 0) });
  const refuse = code => () => ({ status: 422, code: 'LocalActRejected', detail: { err: { InstructionError: [2, { Custom: code }] } } });
  op.over.refuse = refuse(22);   // (HostInTransit: no word on the turn)
  await live(g, [r], { turn: w.turn() + 26, every: 120 });
  const n = r.posts().length;
  assert.ok(n >= 2 && n <= 6, `${n} asked in 26 turns`); assert.equal(r.parts.marches.view().sentToday, 0, 'nothing was sent, nothing is counted'); assert.equal(w.sent.filter(x => x.name === 'Depart').length, 0);
  op.over.refuse = refuse(26);   // (NotResident: the province had not finished the turn after all)
  assert.ok(await live(g, [r], { turn: w.turn() + 16, every: 120, until: () => r.posts().length > n }));
  const at = w.turn(); op.over.refuse = () => ({ status: 422, code: 'LocalActRejected', detail: { err: 'BlockhashNotFound', logs: [] } });   // (it waited longer than its blockhash lives: no word on the march either)
  assert.ok(await live(g, [r], { turn: at + 2, every: 120, until: () => r.posts().length > n + 1 }), 'the next turn'); assert.equal(r.posts().at(-1).taken, false);
  const again = w.turn(); op.over.refuse = null;
  assert.ok(await live(g, [r], { turn: again + 2, every: 120, until: () => r.posts().length > n + 2 }), 'the next turn again'); assert.equal(r.posts().at(-1).taken, true);
});

test('the gateway\'s own node is busy and it names the wait: nothing was sent, nothing is counted or held against the march, everything waits that long, and it is asked again in the next turn', async () => {
  for (const [where, wait] of [['refuse', { retryIn: 40 }], ['refuse', { headers: { 'Retry-After': '40' } }], ['context', { retryIn: 40 }], ['refuse', {}]]) {
    const g = await start(), { w, op, clock } = g, r = await settle(g, { nation: 2, home: homeFor(w, 2, x => castles(w, x, 2).length > 0) }), sends = () => r.parts.budget.view().sends;
    let asked = 0; op.over[where] = () => { asked++; return { status: 503, code: 'LocalActRpcUnavailable', ...wait }; };
    assert.ok(await live(g, [r], { turn: w.turn() + 8, until: () => asked > 0 }));
    const at = clock.t, turn = w.turn(), paused = r.log.find(l => l.step === 'budget' && l.code === 'LocalActRpcUnavailable');
    assert.deepEqual([r.parts.budget.check(10_000)?.untilMs, paused?.what, sends(), r.parts.marches.view().sentToday], [(at + (Object.keys(wait).length ? 40 : 10)) * 1000, 'paused', 0, 0], where);
    op.over[where] = null;
    const n = r.posts().length;
    assert.ok(await live(g, [r], { turn: turn + 2, every: 30, until: () => r.posts().length > n }), `${where}: the next turn`);
    assert.deepEqual([asked, r.posts().at(-1).taken, r.posts().at(-1).turn], [1, true, turn + 1]);
  }
});

test('the 30 days of the key its orders are signed with: from a week before the end it gives the same key a later one, once, and plays on; back after the end nothing is signed until that has gone through; a refusal is kept to its time; a village that another key moves is left alone', async () => {
  const g = await start({ into: 60 }), { w, clock } = g, DAY = 86_400, look = r => createObserver({ base: HOST, wallet: r.wallet, orderKey: true, deps: { getJson: async u => (await fetch(u)).json() } })();
  // in time: not before a week is left; the end is the Join's own length from now, and the world takes it
  const r = await settle(g, { keyEnds: clock.t + 7 * DAY + 90 });
  await r.step(); assert.deepEqual(r.asked, [], 'more than a week: nothing'); const acted = r.acts.length; assert.equal(acted, 1);
  clock.t += 120; await r.step(); clock.t += 15; const seen = clock.t - 15; assert.deepEqual(await r.step(), { did: 'key' }, 'the look after the one that saw it'); assert.deepEqual(r.asked, [{ turn: w.turn(), end: seen + SESSION_SECONDS, code: null }]);
  const { orderKey } = await look(r); assert.deepEqual(orderKey, { key: r.parts.session, at: r.asked[0].end }); assert.deepEqual(r.log.filter(l => l.step === 'key').map(l => l.what), ['renewed']);
  assert.ok(await live(g, [r], { turn: w.turn() + 3, until: () => r.acts.length > acted }), 'it plays on'); assert.equal(r.asked.length, 1, 'and asks no more');
  // back after the end (stopped for a month): the first order meets the ended key and is not signed; then the key, then the same order, all in one turn
  const late = await settle(g, { nation: 1, keyEnds: clock.t - 3_600 }), turn = w.turn();
  await late.step(); assert.deepEqual([late.acts, late.asked], [[], []]); assert.equal(late.log.filter(l => l.step === 'send').at(-1).code, 'ResidentKeyEnded');
  assert.deepEqual(await late.step(), { did: 'key' }); assert.equal(late.asked.length, 1); await late.step(); assert.deepEqual([late.acts.length, late.acts[0].code, late.acts[0].turn, turn], [1, null, turn, w.turn()]);
  const chosen = late.log.filter(l => l.step === 'decide').map(l => l.choice); assert.equal(chosen.length, 2); assert.equal(chosen[0], chosen[1], 'the order it had chosen: nothing is held against it');
  // refused until a time: it waits, signs nothing, and asks at that time, not before
  let no = { outcome: 'refused', code: 'SponsorActDailyCount', retryAt: clock.t + 700, passing: true, notSent: true }, tries = 0;
  const shut = await settle(g, { nation: 2, keyEnds: clock.t - 5, renew: (end, really) => { tries++; return no ?? really(end); } });
  await shut.step(); for (let i = 0; i < 11; i++) { assert.deepEqual(await shut.step(), { did: 'key' }); clock.t += 60; } assert.deepEqual([tries, shut.acts], [1, []]);
  no = null; clock.t += 60; await shut.step(); assert.equal(tries, 2); await shut.step(); assert.equal(shut.acts.length, 1); assert.deepEqual(shut.log.filter(l => l.step === 'key').map(l => [l.what, l.code ?? null]), [['not-renewed', 'SponsorActDailyCount'], ['renewed', null]]);
  // sent, and no word of what became of it: not taken for done, asked again ten minutes later; once its record shows the later end it plays on, and asks no more
  let lands = false, sent = 0; const lost = await settle(g, { nation: 4, keyEnds: clock.t - 5, renew: async (end, really) => { sent++; if (lands) await really(end); return { outcome: 'unknown', code: 'RelayNoAnswer' }; } });
  await lost.step(); for (let i = 0; i < 10; i++) { assert.deepEqual(await lost.step(), { did: 'key' }); clock.t += 60; } assert.deepEqual([sent, lost.acts], [1, []]);
  lands = true; assert.deepEqual(await lost.step(), { did: 'key' }); assert.equal(sent, 2); await lost.step(); assert.deepEqual([sent, lost.acts.length], [2, 1]);
  // its Citizen names another key by now (whoever holds the wallet gave it away): never taken back
  const given = await settle(g, { nation: 3, keyEnds: clock.t + DAY }); w.player(given.wallet).session = address('somebody else\'s key'); for (let i = 0; i < 3; i++) { await given.step(); clock.t += 60; } assert.deepEqual(given.asked, []);
  // the client puts it together as the look above does (it reads key files, so it is read here and not run)
  const client = readFileSync(new URL('../../workstreams/13-citizens/resident/devnet/client.mjs', import.meta.url), 'utf8');
  for (const line of ['  const limits = devnetLimits(o.maxSendsDay);\n', ', limits, war: marches }); } catch (e) {', 'orderKey: true, deps: { getJson } });', 'renew: transport.renewKey, log: out, now: deps.now }), guarded = orderKey.guard(transport.send);', 'const r = await guarded(order, opts);', '\n    if (!await orderKey.keep()) { if (orderKey.over()) await delay(ENDED_LOOK_MS, stop.signal); continue; }\n    let r;\n    try { r = await localStep('])
    assert.equal(client.split(line).length, 2, line);
});

test('an order of the village: the gateway\'s wait is kept, the longest or the shortest; bytes that were posted before are followed by the name the gateway gives them, never called refused', async () => {
  const g = await start(), { w, op, clock } = g, r = await settle(g), session = noKey(r.parts.session, r.name), wallet = noKey(r.wallet);   // (the wallet signs no act)
  let answer = null, relayInfo = null, posted = null, n = 0; const asked = op.fetch, landed = [];
  globalThis.fetch = async (url, init) => {
    const p = new URL(String(url)).pathname;
    if (relayInfo && p.endsWith('/f/relay') && (init?.method ?? 'GET') === 'GET') return new Response(JSON.stringify(relayInfo), { status: 200, headers: { 'content-type': 'application/json' } });
    if (p.endsWith('/f/relay') && init?.method === 'POST') posted = fromBase64(JSON.parse(init.body).tx);
    if (p.endsWith('/act/sponsored') || p.endsWith('/f/relay') || p.endsWith('/f/join')) { const { status, headers = {}, html = null, ...body } = answer; return new Response(html ?? JSON.stringify(body), { status, headers: { 'content-type': html ? 'text/html' : 'application/json', ...headers } }); }
    if (p.includes('/f/tx/')) { landed.push(decodeURIComponent(p.split('/').at(-1))); return new Response(JSON.stringify({ state: 'landed', slot: 9 }), { status: 200, headers: { 'content-type': 'application/json' } }); }
    return asked(url, init);
  };
  const HARVEST = { name: 'Harvest', v: { holding: r.home }, fields: {} }, JOIN = { name: 'Join', v: { faction: 0 }, fields: { faction: 0, session_expiry: BigInt(clock.t + 86_400) } };
  const send = async (a, order = HARVEST, o = {}) => {
    answer = a; relayInfo = o.relayInfo ?? null; const folder = join(dir, `act-${++n}`); mkdirSync(folder);
    const now = () => clock.t * 1000, budget = createBudget({ dir: folder, minGapMs: 0, now }), world = await discoverDevnet({ gateway: GATEWAY, wallet: r.wallet });
    const t = createDevnetTransport({ gateway: GATEWAY, world, wallet: o.wallet ?? wallet, session, budget, sigs: createSigMap(folder), hasHolding: () => !['PlaceHome', 'FileTicket'].includes(order.name), marches: o.marches ?? null, now, followTries: 1, followEveryMs: 0 });
    const x = o.renew ? await t.renewKey(o.renew) : await t.send(order, { onSigned: async () => {} });
    return { x, wait: ((budget.check(10_000)?.untilMs ?? now()) - now()) / 1000, sends: budget.view().sends, lamports: budget.view().lamports, follow: () => t.follow(x.signature) };
  };
  const busy = { status: 503, code: 'LocalActRpcUnavailable' }, fast = { status: 429, code: 'RateLimited' };
  for (const [a, wait] of [[{ ...busy, retryIn: 300 }, 300], [{ ...busy, headers: { 'Retry-After': '45' } }, 45], [busy, 10], [{ ...fast, headers: { 'Retry-After': '2' } }, 2], [fast, 1_800], [{ status: 429, code: 'SponsorActIpLimit', retryAt: clock.t + 700 }, 700]]) {
    const s = await send(a); assert.deepEqual([s.x.outcome, s.x.passing, s.x.holdNotSent ?? false, s.wait, s.sends], ['refused', true, false, wait, 0], JSON.stringify(a));
  }
  // (what the gateway checks before its one send — whose village it is, whether the province is there —: nothing has left, and it is held as any refusal)
  for (const code of ['LocalActCitizen', 'LocalActHolding', 'LocalActWideHolding', 'LocalActNotYourVillage', 'LocalActProvinceAbsent']) {
    const s = await send({ status: 409, code }); assert.deepEqual([s.x.outcome, s.x.code, s.x.notSent, s.x.passing ?? false, s.sends], ['refused', code, true, false, 0]);
  }
  // (an order that waited longer than its blockhash lives is refused before the send too, and that is no word on the order: made anew in the same turn)
  const late = await send({ status: 422, code: 'LocalActRejected', detail: { err: 'BlockhashNotFound', logs: [] } }), wrong = await send({ status: 422, code: 'LocalActRejected', detail: { err: { InstructionError: [2, { Custom: 22 }] }, logs: [] } });
  assert.deepEqual([late, wrong].map(s => [s.x.outcome, s.x.notSent, s.x.passing ?? false, s.wait, s.sends]), [['refused', true, true, 0, 0], ['refused', true, false, 0, 0]]);
  // (refused before anything was signed — the read before a send, the relay's word before a Join —: no hold either)
  op.over.context = () => ({ ...busy, retryIn: 20 });
  const read = await send(null); assert.deepEqual([read.x.outcome, read.x.signature, read.x.passing, read.x.holdNotSent, read.wait, read.sends], ['refused', null, true, false, 20, 0]);
  op.over.context = null;
  // (the relay itself: signed, and then its own word that the outcome is not known, or a server in between that gave up —
  //  the bytes may be on the chain, so it is no refusal and is not asked again as a new order; a coded 503 of the relay came
  //  before its send)
  const signing = noKey(r.wallet, r.name), info = { feePayer: address('the operator\'s pool payer'), blockhash: address('a blockhash'), lastValidBlockHeight: 100, program: w.program, programId: w.program };
  for (const [a, outcome, sends] of [[{ status: 500 }, 'unknown', 1], [{ status: 502, html: '<html>bad gateway</html>' }, 'unknown', 1], [{ status: 503, html: 'no backend' }, 'unknown', 1], [{ status: 504, code: 'RelayOutcomeUnknown', signature: encode(standIn('payer', new Uint8Array(4))) }, 'unknown', 1],
    [{ status: 503, code: 'OperatorLowFunds' }, 'refused', 0], [{ status: 503, code: 'GateUnavailable' }, 'refused', 0], [{ status: 422, code: 'SimulationFailed' }, 'refused', 0]]) {
    const s = await send(a, JOIN, { wallet: signing, relayInfo: info });
    assert.deepEqual([s.x.outcome, s.x.notSent ?? false, s.sends, typeof s.x.signature, s.x.code], [outcome, outcome === 'refused', sends, 'string', a.code ?? (a.status === 503 ? 'Unavailable' : `HTTP${a.status}`)], JSON.stringify(a));
    if (outcome === 'unknown') assert.deepEqual([s.x.txSignature, await s.follow()], [undefined, null], 'a name that is not the payer\'s signature of this very message is not followed');
  }
  // (… an entry or a first village on an old blockhash; and the first village asked for before the gateway's node has seen the Join: it says when to come back)
  // (a first village at the edge: one request that names three places of a Province; what is posted is the very message the page builds)
  const sites = requestSites({ p: -128, q: 65, site: 4 }, [2, 4, 9, 11].map(site => ({ p: -128, q: 65, site })), true), FILE = { name: 'FileTicket', v: { sites }, fields: { sites } };
  assert.equal((await send({ status: 422, code: 'SimulationFailed' }, FILE, { wallet: signing, relayInfo: info })).x.code, 'SimulationFailed'); assert.deepEqual(sites.map(s => s.site), [4, 2, 9]);
  assert.deepEqual(Buffer.from(parseTransaction(posted).message), Buffer.from(buildShape({ programId: w.program, name: 'FileTicket', accounts: accountsFor('FileTicket', { addresses: w.A, wallet: r.wallet, actor: r.wallet, sites, profile: 2 }), fields: { sites }, feePayer: info.feePayer, blockhash: info.blockhash, profile: 2, loadedLimit: relayLoadedLimit('devnet') }).message));
  const HOME = { name: 'PlaceHome', v: { holding: r.home, faction: 0 }, fields: {} }, own = { wallet: signing, relayInfo: info }, soon = { status: 503, code: 'Unavailable', error: 'the player\'s record is not there yet (a village comes after the Join); nothing was sent, try again shortly', retryIn: 5 };
  // (… and what became of its own request before is not known for good yet: the wait that the answer names)
  for (const [a, order, wait] of [[{ status: 409, code: 'BlockhashExpired' }, JOIN, 0], [{ status: 409, code: 'BlockhashExpired' }, HOME, 0], [soon, HOME, 5], [{ status: 503, code: 'RelayPending', retryIn: 15 }, FILE, 15]]) {
    const s = await send(a, order, own); assert.deepEqual([s.x.outcome, s.x.code, s.x.notSent, s.x.passing ?? false, s.wait, s.sends], ['refused', a.code, true, true, wait, 0], order.name);
  }
  // (a pending send that names neither itself nor a wait is a refusal, as before; "ask for it" is for the chooser of the place, devnet/homes.mjs `heard`; the operator's last word ends the resident, with its reason)
  const told = [], ends = more => `the operator does not pay this for my wallet (SponsorVillageUsed${more}); a devnet resident never pays from its own wallet`;
  for (const a of [{ status: 503, code: 'RelayPending' }, { status: 409, code: 'UseFileTicket' }, { status: 429, code: 'SponsorVillageUsed', tries: 3 }, { status: 429, code: 'SponsorVillageUsed' }]) { const { x, wait, sends } = await send(a, FILE, own); told.push([x.code, x.outcome, x.passing ?? false, wait, sends, x.stop ?? null]); }
  assert.deepEqual(told, [['RelayPending', 'refused', false, 0, 0, null], ['UseFileTicket', 'refused', false, 0, 0, null], ['SponsorVillageUsed', 'refused', false, 0, 0, ends(', all 3 requests for a first village are used')], ['SponsorVillageUsed', 'refused', false, 0, 0, ends('')]]);
  // (what the operator pays of the next request while that rent lies in the record: the fee)
  assert.deepEqual(['FileTicket', 'PlaceHome'].map(name => [worstOf({ name }), worstOf({ name }, { rent: true }), worstOf({ name }, { rent: true, holding: true })]), [[7_162_640, 10_000, null], [7_162_640, 7_162_640, null]]);
  // (a server in between that names a wait of its own knows nothing of the order)
  const between = await send({ status: 503, html: 'no backend', headers: { 'Retry-After': '5' } }, HOME, own); assert.deepEqual([between.x.outcome, between.sends], ['unknown', 1]);
  // (the later end of its key: the wallet's SetSession for the resident's own session key, its fee the pool payer's — the
  //  simulated world takes the posted bytes —, one send of the resident's day, refused and followed as the others; never as an order)
  const end = clock.t + SESSION_SECONDS; own.renew = end;
  const cap = await send({ status: 429, code: 'SponsorActDailyCount', retryAt: clock.t + 700 }, null, own); assert.deepEqual([cap.x.outcome, cap.x.passing, cap.wait, cap.sends], ['refused', true, 700, 0]);
  const went = w.submit(posted); assert.deepEqual([went.name, went.err, went.wallet, went.payer, went.signers], ['SetSession', null, r.wallet, info.feePayer, [info.feePayer, r.wallet]]);
  assert.deepEqual([w.player(r.wallet).session, w.player(r.wallet).sessionExpiry], [r.parts.session, end]);
  const lost = await send({ status: 504 }, null, own); assert.deepEqual([lost.x.outcome, lost.sends, lost.lamports], ['unknown', 1, 10_000]);
  posted = null; const asOrder = await send(null, { name: 'SetSession', v: {}, fields: { expiry: end } }, { ...own, renew: null }); assert.deepEqual([asOrder.x.code, asOrder.x.signature, posted], ['ResidentNotOperatorPaid', null, null]);
  // (a march keeps to its own port's limits beside the resident's day)
  const apart = await send(null, { name: 'Depart', v: {}, fields: {} }, { marches: { worst: () => 10_000, check: () => ({ untilMs: 9, why: 'three turns apart' }), send: () => assert.fail('sent') } });
  assert.deepEqual([apart.x.code, apart.x.untilMs, apart.x.detail, apart.sends], ['ResidentBudget', 9, 'three turns apart', 0]);
  const joins = await send({ ...fast, headers: { 'Retry-After': '5' } }, JOIN); assert.deepEqual([joins.x.outcome, joins.x.signature, joins.x.passing, joins.x.holdNotSent, joins.wait, joins.sends], ['refused', null, true, false, 5, 0]);
  const name = encode(standIn('payer', new Uint8Array(4)));
  for (const a of [{ status: 409, code: 'LocalActMessageUsed', detail: { signature: name } }, { status: 409, code: 'LocalActMessageUsed', detail: { signature: name, sent: false } }, { status: 502, code: 'LocalActSendRefused', detail: { signature: name } }]) {
    const s = await send(a); assert.deepEqual([s.x.outcome, s.x.txSignature, s.sends], ['unknown', name, 1], JSON.stringify(a)); assert.equal(await s.follow(), 'landed'); assert.equal(landed.pop(), name);
  }
  const s = await send({ status: 409, code: 'LocalActMessageUsed' }); assert.deepEqual([s.x.outcome, s.x.txSignature, await s.follow()], ['unknown', undefined, null], 'no name: not known');
});

// ------------------------------------------------------------------ what a player's bridge may show its own player
test('places(): the player itself is told where the march on offer goes and where its marches went; the look, view() and the log never say it', async () => {
  const g = await start(), { w } = g, r = await settle(g, { nation: 2, home: homeFor(w, 2, x => castles(w, x, 2).length > 0) }), { marches } = r.parts;
  assert.deepEqual(marches.places(), { next: null, marches: [] });
  let war = null;
  for (let i = 0; i < 40 && !war?.march; i++) { g.clock.t += 60; war = await marches.look(await r.parts.observe()); }
  const { next } = marches.places(), aim = provinceOf(w, next.to);
  assert.deepEqual([next.id, next.to.tile, aim.keep.holder !== 2], [war.march.id, aim.keep.tile, true]);
  for (const x of [war, marches.view(), r.log]) assert.ok(!names(JSON.stringify(x), next.to), 'only places() says it');
  next.to.p = 99; assert.notEqual(marches.places().next.to.p, 99, 'a copy');
  assert.ok(await live(g, [r], { turn: w.turn() + 8, until: () => r.posts().length > 0 }));
  const [m] = memoryOf(r).marches, [p] = marches.places().marches;
  assert.deepEqual(p, { host: m.host, kind: m.kind, to: m.to, troops: m.troops, turn: m.turn, arriveBell: m.arriveBell, end: null }); assert.equal(marches.places().next, null);
  assert.ok(await live(g, [r], { turn: m.arriveBell + 2, until: () => r.said('ended').length > 0 })); assert.equal(marches.places().marches[0].end, 'Stays');
  await r.again(); assert.deepEqual(r.parts.marches.places().marches.map(x => [x.to, x.end]), [[m.to, 'Stays']], 'after a restart too');
});

// ------------------------------------------------------------------ the answer that is lost
test('the answer is lost after the march left: never sent again, found by what the world shows, told to its end', async () => {
  const g = await start(), { w, op } = g, r = await settle(g, { nation: 2, home: homeFor(w, 2, x => castles(w, x, 2).length > 0) });
  op.over.lose = 'after';
  assert.ok(await live(g, [r], { turn: w.turn() + 8, until: () => r.posts().length > 0 }));
  op.over.lose = null;
  assert.equal(r.log.filter(l => l.step === 'act').at(-1).outcome, 'unknown');
  await r.again();   // (even after a restart)
  assert.ok(await live(g, [r], { turn: w.turn() + 14, until: () => r.said('ended').length > 0 }));
  assert.deepEqual([r.posts().length, w.sent.filter(x => x.name === 'Depart').length], [1, 1]);
  assert.deepEqual(r.said('answered').map(x => x.state), ['landed']); assert.ok(r.log.some(l => l.step === 'reconcile' && l.order === 'Depart' && l.outcome === 'landed'));
});

test('the answer is lost and the march never left: the army waits until it can no longer land, then marches once', async () => {
  const g = await start(), { w, op, clock } = g, r = await settle(g, { nation: 2, home: homeFor(w, 2, x => castles(w, x, 2).length > 0) });
  op.over.lose = 'before';
  assert.ok(await live(g, [r], { turn: w.turn() + 8, until: () => r.posts().length > 0 }));
  const at = clock.t; op.over.lose = null;
  assert.ok(await live(g, [r], { turn: w.turn() + 12, every: 20, until: () => r.posts().length > 1 }), 'and it marches after all');
  const told = r.said('answered')[0];
  assert.equal(told.state, 'never'); assert.ok(told.at - at >= 60, `not before its blockhash was over (${told.at - at} s)`);
  assert.notDeepEqual(Buffer.from(r.posts()[0].tx.message), Buffer.from(r.posts()[1].tx.message)); assert.equal(w.sent.filter(x => x.name === 'Depart').length, 1);
  assert.equal(memoryOf(r).marches.length, 1, 'the march that never was is forgotten');
});

// ------------------------------------------------------------------ closed, or not asked for
test('while the operator pays no march: the castles are not even looked at, the switch is asked twice an hour, and it marches once it opens', async () => {
  const g = await start(), { w, op } = g, home = homeFor(w, 2, x => castles(w, x, 2).length > 0);
  op.over.marches = false;
  const r = await settle(g, { nation: 2, home }), asked = op.seen.info, from = w.turn();
  await live(g, [r], { turn: from + 12 });
  assert.equal(r.posts().length, 0); assert.deepEqual([...new Set(op.seen.herald.map(p => p.replace(/\/-?\d+,-?\d+\//, '/P,Q/').replace(r.wallet, 'ME')))].sort(), ['/h/me/ME', '/h/province/P,Q/latest', '/h/season', '/h/status'], 'only what a resident reads anyway');
  assert.ok(op.seen.info - asked <= Math.ceil(12 * TURN_SECS * 1000 / SWITCH_EVERY_MS), `${op.seen.info - asked} times in two hours`);
  assert.deepEqual(r.log.filter(l => l.step === 'war').map(l => [l.on, l.why]), [[false, 'the operator pays no march in this world now']]);
  op.over.marches = true;
  assert.ok(await live(g, [r], { turn: w.turn() + 8, until: () => r.posts().length > 0 })); assert.equal(r.said('open').length, 1);
  // closed again while the army is on its way: no other march, and this one is still told to its end
  op.over.marches = false;
  assert.ok(await live(g, [r], { turn: w.turn() + 12, until: () => r.said('ended').length > 0 })); assert.equal(r.posts().length, 1);
});

test('without --marches nothing changes: the same orders turn for turn as while the switch is closed, no word of a war, and a march is refused before anything is signed', async () => {
  const run = async perDay => { const g = await start(), r = await settle(g, { nation: 2, home: homeFor(g.w, 2, x => castles(g.w, x, 2).length > 0), perDay, name: `same-${perDay}` }); await live(g, [r], { turn: g.w.turn() + 20, every: 120 }); return { g, r }; };
  const off = await run(null);
  assert.ok(!off.r.log.some(l => ['war', 'march'].includes(l.step) || JSON.stringify(l).includes('"war"'))); assert.equal(off.g.op.seen.marches.length, 0);
  const no = await off.r.parts.transport.send({ name: 'Depart', v: { plan: 'm1' }, fields: {} }, { onSigned: () => assert.fail('signed') });
  assert.deepEqual([no.outcome, no.code, no.signature, off.g.op.seen.contexts], ['refused', 'ResidentNotOperatorPaid', null, 0]);
  // (a resident that may march, in a world whose operator pays none: its other orders are the same)
  const g = await start(); g.op.over.marches = false;
  const r = await settle(g, { nation: 2, home: homeFor(g.w, 2, x => castles(g.w, x, 2).length > 0) }); await live(g, [r], { turn: g.w.turn() + 20, every: 120 });
  assert.deepEqual(r.acts, off.r.acts); assert.ok(off.r.acts.length > 2);
});

// ------------------------------------------------------------------ when it goes, and where it does not
test('a keeper that is late: the turn is kept for the march until the province lets the army leave, and it is not refused once', async () => {
  let late = 375;
  // (stores for more than one order: in every turn it could do something else, and that is what the turn is kept from)
  const g = await start({ keeper: () => late }), { w, op } = g, r = await settle(g, { nation: 2, home: homeFor(w, 2, x => castles(w, x, 2).length > 0), village: { stores: [900, 900, 900, 900, 0, 900, 0, 0] } }), did = [];
  await live(g, [r], { turn: w.turn() + 1 });
  late = 800;   // (a turn is finished 200 s into the next but one)
  assert.ok(await live(g, [r], { turn: w.turn() + 8, every: 40, until: () => r.posts().length > 0, seen: x => did.push([w.turn(), into(g), x.did]) }));
  const [p] = r.posts(), waited = did.filter(x => x[2] === 'war-wait');
  assert.equal(p.taken, true); assert.ok(waited.length > 0 && waited.every(x => x[1] < SETTLE_WAIT_SECS), JSON.stringify(did.slice(-12)));
  assert.ok((p.at - GENESIS_TS) % TURN_SECS >= 200, `${(p.at - GENESIS_TS) % TURN_SECS} s into the turn`); assert.ok(!r.log.some(l => l.step === 'send'), 'no refusal');
});

test('a sleeping resident wakes for a march it can order', async () => {
  const g = await start(), { w } = g, home = homeFor(w, 2, x => castles(w, x, 2).length > 0), r = await settle(g, { nation: 2, home, village: { army: 0, stores: [0, 0, 0, 0, 0, 0, 0, 0] } });
  r.H.production.fill(0); r.H.stores.forEach(s => { s.rate = 0; });
  let last = null;
  assert.ok(await live(g, [r], { turn: w.turn() + 20, until: () => last?.did === 'asleep' && last.until - w.turn() > 2, seen: x => { last = x; } }), 'nothing to do: it sleeps for turns');
  const at = w.turn(), until = last.until;
  w.stand({ wallet: r.wallet, p: home.p, q: home.q, tile: r.H.tile });
  assert.ok(await live(g, [r], { turn: until, until: () => r.posts().length > 0 }), `before turn ${until}`); assert.ok(r.posts()[0].turn <= at + 1);
});

test('a resident whose orders of the day are used up is woken by a march once a turn, and not at every look', async () => {
  const g = await start(), { w } = g, r = await settle(g, { nation: 2, home: homeFor(w, 2, x => castles(w, x, 2).length > 0) }), thought = new Map(), sent = () => r.posts().length + r.acts.length;
  await r.step(); r.parts.store.state.day.acts = 10_000; const before = sent();
  await live(g, [r], { turn: w.turn() + 12, seen: x => { if (x.did === 'wait') thought.set(w.turn(), (thought.get(w.turn()) ?? 0) + 1); } });
  assert.equal(sent(), before, 'nothing is sent any more today'); assert.equal(r.log.filter(l => l.step === 'war').at(-1).ready, 1, 'but its army could go');
  assert.ok(thought.size >= 8, `woken in ${thought.size} of twelve turns: it does not sleep them away`); assert.ok(Math.max(...thought.values()) <= 2, 'ten looks a turn: one decision of its own, and one for the march');
});

// (World 4's six had stopped after some days: the local resident's allowance of 500 decisions was theirs too, and nobody can
//  extend it there. The count is in the folder, so a new start ended at once. A local world's resident keeps it: local-resident.test.mjs LR14)
test('no number of decisions ends a resident: past the 500th it lives and marches on, also when it is started again over its folder; what is counted by the day stays', async () => {
  const g = await start(), { w } = g, r = await settle(g, { nation: 2, home: homeFor(w, 2, x => castles(w, x, 2).length > 0) }), decided = () => r.parts.store.state.decisions;
  for (const before of [498, 60_000]) {
    r.parts.store.state.decisions = before; r.parts.store.save(); await r.again(); assert.equal(decided(), before);
    const orders = r.acts.length + r.posts().length;
    assert.ok(await live(g, [r], { turn: w.turn() + 40, every: 120, until: () => decided() >= before + 8 }), `${before}: ${decided()} ${JSON.stringify(r.log.at(-1))}`);
    assert.ok(r.acts.length + r.posts().length > orders, 'it gives orders');
  }
  assert.ok(r.posts().some(p => p.taken)); assert.ok(!r.log.some(l => l.step === 'stop'));
  const { maxTurns, actionsPerDay, ...rest } = devnetLimits(1_000), { maxTurns: _, actionsPerDay: aDay, ...local } = LOCAL_LIMITS;
  assert.deepEqual([rest, actionsPerDay, devnetLimits(3).actionsPerDay], [local, aDay, 3]);
});

test('it does not go where it is too weak: 1.5 times the guard, and an army of another nation on the castle counts beside it', async () => {
  const g = await start(), { w } = g, seen = x => castles(w, x, 2, 2).filter(k => shownTo(w, 2, k)), home = homeFor(w, 2, x => seen(x).length > 0), k = seen(home)[0], r = await settle(g, { nation: 2, home });
  onlyCastles(w, [k]); k.keep.troops = 334;   // (500 is less than 1.5 times that)
  await live(g, [r], { turn: w.turn() + 5, every: 120 });
  assert.equal(r.posts().length, 0);
  k.keep.troops = 100;
  const other = { wallet: address('a third player\'s wallet'), session: address('a third player\'s session'), nation: k.keep.holder };
  w.join(other); w.found({ wallet: other.wallet, ...homeFor(w, other.nation), army: 0 });
  const id = w.stand({ wallet: other.wallet, troops: 300, p: k.p, q: k.q, tile: k.keep.tile });
  await live(g, [r], { turn: w.turn() + 5, every: 120 });
  assert.equal(r.posts().length, 0, '100 guards and an army of 300');
  w.remove(id);
  assert.ok(await live(g, [r], { turn: w.turn() + 10, every: 120, until: () => r.posts().length > 0 }), 'the army is gone: now it goes');
  assert.deepEqual(memoryOf(r).marches[0].to, { p: k.p, q: k.q, tile: k.keep.tile });
});

test('it goes only to a castle its own page would show: one in reach but out of sight stays unknown', async () => {
  // (nothing of its nation within two provinces of the castle, and the village three away: no page of its nation shows it)
  let found = null;
  for (const seed of ['w4', 'a', 'b', 'c', 'd', 'e', 'f']) {
    const g = await start({ seed }), { w } = g;
    for (const n of [0, 1, 2, 3, 4, 5]) for (const v of w.provinces().filter(x => x.ring >= 2 && x.ring <= 3 && w.nationOf(x.p, x.q) === n)) {
      const k = castles(w, v, n).find(x => provinceDistance(x, v) === 3 && !w.provinces().some(y => y.keep.holder === n && provinceDistance(x, y) < 2));
      if (k) { found = { g, n, home: { p: v.p, q: v.q, site: free(v) }, k }; break; }
    }
    if (found) break;
  }
  assert.ok(found, 'a castle out of sight');
  const { g, n, home, k } = found, { w } = g; globalThis.fetch = g.op.fetch;
  const r = await settle(g, { nation: n, home });
  onlyCastles(w, [k]);
  await live(g, [r], { turn: w.turn() + 6, every: 120 });
  assert.equal(r.posts().length, 0); assert.equal(r.log.filter(l => l.step === 'war').at(-1).castlesToTake, 0);
  // (an army of its own beside the castle sees it)
  const id = w.stand({ wallet: r.wallet, p: k.p, q: k.q, tile: TILE_BESIDE(w, k) });
  assert.ok(await live(g, [r], { turn: w.turn() + 6, every: 120, until: () => r.posts().length > 0 })); assert.ok(id !== null);
  assert.deepEqual(memoryOf(r).marches[0].to, { p: k.p, q: k.q, tile: k.keep.tile });
});
/** A passable tile next to a province's castle. */
const TILE_BESIDE = (w, k) => { const at = TILE_OFFSETS[k.keep.tile]; return TILE_OFFSETS.findIndex((o, i) => Math.max(Math.abs(o.q - at.q), Math.abs(o.r - at.r), Math.abs(o.q + o.r - at.q - at.r)) === 1 && ((k.passableMask >> BigInt(i)) & 1n) === 1n); };

// ------------------------------------------------------------------ what it weighs
test('a defence is worth more than every other order: every character and goal, stores full, a rival at the door', async () => {
  const g = await start(), { w } = g, { r, nation, enemy } = await underAttack(g);
  g.clock.t += 2 * TURN_SECS; w.settle();   // (the starter army stands, and the castle's count runs)
  r.H.stores.forEach(s => { s.value = 9_000_000; });
  const obs = await r.parts.observe(), bell = obs.bell, seen = {};
  obs.war = await r.parts.marches.look(obs);
  assert.equal(obs.war.march.kind, 'defend');
  const events = [1, 2, 3].flatMap(n => ['siege', 'raid', 'capture'].map(kind => ({ bell: bell - n, kind, from: enemy.nation, to: nation })));
  for (const archetype of [null, ...ARCHETYPE_NAMES]) for (const goal of ['village-first', 'surplus-use']) {
    const diplomacy = noteEvents(null, { me: nation, bell, archetype, events }), { candidates } = localCandidates(obs, { ...r.parts.store.state, archetype, goal, diplomacy });
    const defend = candidates.find(c => c.kind === 'defend'), rest = Math.max(...candidates.filter(c => c !== defend).map(c => c.score));
    assert.ok(!defend.held && defend.score > rest, `${archetype}, ${goal}: ${defend.score} against ${rest}`);
    seen[archetype] = Math.max(seen[archetype] ?? 0, rest);
  }
  assert.ok(seen.raider > 3, `(the closest: ${JSON.stringify(seen)})`);
});

const MARCH = { id: 'm1', kind: 'march', host: '9', troops: 500, guard: 100, holder: 3, arriveBell: 40, turns: 6, lag: 0 };
const WAR = (over = {}) => ({ on: true, hosts: 1, ready: 1, reserve: 0, targets: 1, threatened: false, muster: null, marching: 0, march: { ...MARCH, ...over.march }, perDay: 4, left: 4, nextBell: null, unanswered: 0, fullTransit: false, ...over, ...(over.march === null ? { march: null } : over.march ? { march: { ...MARCH, ...over.march } } : {}) });
const OBS = (war, { into = 30, resolvedNext = 33 } = {}) => ({ bell: 34, genesisTs: 1_000, nowSecs: 1_000 + 34 * TURN_SECS + into, province: { resolvedNext }, war });
const build = score => ({ id: 'build:0', kind: 'build', order: { name: 'Build', v: {}, fields: { item: 0 } }, score, why: 'the next of my plan' });
const muster = more => ({ id: 'muster:0', kind: 'muster', order: { name: 'Muster', v: {}, fields: { unit: 0, troops: 300 } }, score: 0.12, why: 'form a host', ...more });

test('pure: what holds a march, and that a defence may use the day\'s last one', () => {
  const holds = (over, bell = 34) => marchHolds(WAR(over), bell);
  assert.deepEqual(holds(), []); assert.deepEqual(holds({ march: null }), ['no castle to march to']);
  assert.match(holds({ unanswered: 1 }).join(), /not known yet/); assert.match(holds({ nextBell: 35 }).join(), /from turn 35/); assert.deepEqual(holds({ nextBell: 34 }), []);
  assert.match(holds({ left: 0 }).join(), /4 marches of the day are used/); assert.match(holds({ left: 0, march: { kind: 'defend' } }).join(), /are used/);
  assert.match(holds({ left: 1 }).join(), /kept for a defence/); assert.deepEqual(holds({ left: 1, march: { kind: 'defend' } }), []); assert.deepEqual(holds({ left: 1, perDay: 1 }), [], 'one a day: it may be an attack');
  assert.match(holds({ fullTransit: true }).join(), /slot/);
});

test('pure: an order names the army and what it is worth, never the castle', () => {
  const [c] = warCandidates(OBS(WAR()), [], { bell: 34 }), [d] = warCandidates(OBS(WAR({ march: { kind: 'defend' } })), [], { bell: 34 });
  assert.deepEqual([c.id, c.score, c.meta, c.held, c.order.fields], ['march:9', WAR_SCORES.march, { against: 3 }, undefined, { host: '9', troops: 500, arrive_bell: 40 }]);
  assert.deepEqual([d.id, d.score, d.meta], ['defend:9', WAR_SCORES.defend, undefined]);
  assert.deepEqual(warCandidates(OBS({ on: false, why: 'closed' }), [build(1.1)], { bell: 34 }), [build(1.1)]);
  assert.match(warCandidates(OBS(WAR()), [], { bell: 34, hold: k => (k === 'Depart' ? 'refused: not before turn 40' : null) })[0].held.join(), /turn 40/, 'a refused march is held like every refused order');
});

test('pure: a turn is kept for a march only while its province is one turn late, minutes into the turn, and nothing better can be done', () => {
  const kept = (war, best, o) => { const obs = OBS(war, o); return turnKeptFor(warCandidates(obs, [build(best)], { bell: 34 }), obs); }, late = WAR({ march: { lag: 1 } });
  assert.match(kept(late, 1.1), /kept for my march/);
  assert.equal(kept(late, 1.55), null, 'a building its character prefers is worth more'); assert.equal(kept(late, 1.1, { into: SETTLE_WAIT_SECS }), null, 'not longer');
  assert.equal(kept(WAR(), 1.1), null, 'it can go now'); assert.equal(kept(WAR({ march: { lag: 2 } }), 1.1), null, 'too far behind'); assert.equal(kept(WAR({ march: { lag: 1 }, left: 0 }), 1.1), null, 'nothing is waited for that may not go anyway');
});

test('pure: an army is formed for the war from 300 on, at most three, and only when it would have a castle to go to', () => {
  const of = (over, o, more) => warCandidates(OBS(WAR({ march: null, reserve: 300, ...over }), o), [muster(more)], { bell: 34 })[0];
  assert.equal(of({ muster: 'attack' }).score, WAR_SCORES.muster); assert.equal(of({ muster: 'defend' }).score, WAR_SCORES.musterThreatened); assert.equal(of({}).score, 0.12);
  assert.match(of({ muster: 'attack', reserve: MUSTER_MIN - 1 }).held.join(), /starts at 300/); assert.match(of({ muster: 'attack', hosts: 3 }).held.join(), /3 armies: enough/);
  assert.equal(of({ muster: 'attack' }, { resolvedNext: 32 }, { held: ['the page says NotResident'] }).soon, 'the page says NotResident'); assert.equal(of({ muster: 'attack' }, { resolvedNext: 32 }, { held: ['a', 'b'] }).soon, undefined);
});

test('pure: a resident that sleeps wakes for a march it can order now or in a moment, and for no other', () => {
  const wakes = (over, o, mem = {}) => wakesForMarch(OBS(WAR(over), o), mem, 34);
  assert.equal(wakes(), true); assert.equal(wakes({ march: { lag: 1 } }), true); assert.equal(wakes({ march: { lag: 1 } }, { into: SETTLE_WAIT_SECS }), false); assert.equal(wakes({ march: { lag: 2 } }), false);
  assert.equal(wakes({ march: null }), false); assert.equal(wakes({ left: 0 }), false); assert.equal(wakes({}, {}, { failures: { Depart: { until: 40 } } }), false); assert.equal(wakesForMarch(OBS({ on: false }), {}, 34), false);
});

test('a new resident, put together as the client puts it together: outside the world until the judge\'s own answer says the marker is posted, then until the edge is open; nothing is sent and nothing counted', async () => {
  const g = await start(), { w, op, clock } = g, name = `r${++made}`, wallet = { address: address(`${name}: its wallet`) }, session = { address: address(`${name}: its session key`) }, sent = [];
  assert.equal(beginsAtEdge(w.SEASON), true, 'World 4\'s own season');
  const make = () => createResident({ name, wallet, session, base: HOST, gateway: GATEWAY, dir: join(dir, name), now: () => clock.t * 1000, bellNow: async () => w.turn(), nation: 1, act: async order => { sent.push(order.name); return { outcome: 'refused', code: 'x', signature: null }; } });
  const says = marker => world4Answer(initialState(), { seasonId: w.seasonId, programId: w.program, seasonAddress: w.address }, { research: null, marker }), looks = async (r, n) => { const did = []; for (let i = 0; i < n; i++) { did.push((await r.step()).did); clock.t += 60; } return [...new Set(did)]; };
  let r = await make(), waits = () => r.log.filter(l => l.step === 'home').map(l => [l.what, l.why]);
  assert.deepEqual(await looks(r, 12), ['home-wait']); op.over.goals = says(null); assert.deepEqual(await looks(r, 12), ['home-wait']); assert.deepEqual(waits(), [['waits', WAITS.judge]]);
  const answer = st => ({ rules: LOCAL_MARKER_DEFAULTS, ...JSON.parse(JSON.stringify(markerAnswerOf(st))) }); op.over.goals = says(answer(null)); await looks(r, 12);
  assert.deepEqual(waits(), [['waits', WAITS.judge], ['waits', WAITS.marker]]);
  // (the judge posts it when a first village stands on its land: here the outermost ring of the simulated land)
  const home = homeFor(w, 0); w.join({ wallet: address('a person'), session: address('its browser key'), nation: 0 }); w.found({ wallet: address('a person'), ...home });
  const { state } = markerStep(null, { facts: w.provinces().map(v => provinceFacts(decodeAccount('Province', fromBase64(w.account(w.A.of('Province', v)).data[0]), { profile: 2 }))), rings: 5, flags: [], seed: '07'.repeat(32), postedBell: w.turn() }); assert.ok(state.posted); op.over.goals = says(answer(state)); await looks(r, 12);
  assert.deepEqual(waits().at(-1), ['waits', WAITS.closed]); const asked = op.seen.goals; await looks(r, 12); assert.equal(op.seen.goals, asked, 'posted once: not asked for again'); assert.equal(waits().length, 3);
  assert.deepEqual([sent, r.store.state.decisions, r.store.state.acted, r.budget.view().sends, w.player(wallet.address)], [[], 0, 0, 0, null]); assert.ok(!op.seen.herald.some(p => p.startsWith('/h/overview')));
  // started again: it says once more why it waits
  r = await make(); await looks(r, 3); assert.deepEqual(waits(), [['waits', WAITS.closed]]);
  // the client's own lines (it reads key files, so it is read here and not run)
  const client = readFileSync(new URL('../../workstreams/13-citizens/resident/devnet/client.mjs', import.meta.url), 'utf8');
  for (const line of ['  const firstHome = createDevnetHomes({ herald: o.herald, gateway: o.gateway, world, wallet: wallet.address, nation: o.nation, log: out, now: deps.now, fetch: deps.fetch });\n', 'war: marches !== null, firstHome, orderKey: true, deps: { getJson } });\n', "import { createDevnetHomes } from './homes.mjs';\n",
    // (the gateway's answers: its last word ends the resident with one line, the others go to the chooser of the place)
    'if (r.stop) stopWhy = r.stop;', 'return firstHome.heard(r); };\n', "    if (stopWhy) { out('stop', { why: stopWhy }); break; }\n", 'hasHolding: () => !!lastObs?.holding, hasRent: () => lastObs?.deposit === true,']) assert.equal(client.split(line).length, 2, line);
  assert.ok(!client.includes("'home-wait'"), 'no line of its own for each look or turn that it waits');
});
