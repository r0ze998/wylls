// What the watch reads off a match, on a small stand-in world: unchanged turns, news, leads, prompts, dead ends; and the
// scripted players' rules (which offers they take, when they betray), without the game's engine.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlayer, HUMAN_STYLES, oneMatch, PACES, STYLE_NAMES } from '../lib/styles.mjs';
import { createWatch, runs, thirdOf, visibleTo } from '../lib/watch.mjs';

const ME = 2;
/** A world of its own: `st` is changed by the test between two looks. */
function world(over = {}) {
  const st = { T: 0, holders: [0, 1, 2, 3, 4, 5], frac: [0, 0, 0, 0, 0, 0], threats: [], step: { id: 'watch', kind: 'watch' }, log: [], hosts: [], marches: [], can: true, last: 60, ...over }, calls = [];
  const X = { WAR: { pathFracs: (g, n) => [{ path: 'science', frac: st.frac[n] }] }, PE: { threatsOf: () => st.threats }, NEXT: { nextSteps: () => [st.step] }, RULES: { STORAGE_CAP: [2000000], MILLI: 1000 } };
  const live = { pactLog: () => st.log, order: (name, d) => { calls.push([name, !!d?.dry]); return st.can ? { ok: true } : { ok: false, code: 'Insufficient' }; }, relay: (m, p, b) => Promise.resolve({ body: { ok: b.op !== 'bad', code: 'NoOffer' } }), testPlay: { march: () => ({ ok: false, code: 'Path' }) } };
  const s = () => ({ turn: 100 + st.T, me: { village: [0, 0], hosts: st.hosts, marches: st.marches, queue: [], tier: 0, reserve: [0], stores: [10, 0, 0, 0] }, neighbours: [],
    goal: { posted: 100, player: ME, castles: st.holders.map((holder, nation) => ({ nation, holder })), pact: { pacts: [], offers: [], lastBell: st.last, allyFrom: 10 }, science: null } });
  return { st, X, live, s, calls };
}
/** Looks at turns 0…n−1, `step(st, T)` before each. */
const watched = (n, step = () => {}, over = {}, opts = {}) => { const w = world(over), v = createWatch(w.X, opts); for (let T = 0; T < n; T++) { w.st.T = T; step(w.st, T); v.look(w.live, w.s()); } return { ...w, v }; };

test('runs of equal neighbours; the thirds of a match', () => {
  assert.deepEqual(runs(['a', 'a', undefined, 'a', 'b', 'b', 'b']), [{ v: 'a', from: 0, n: 2 }, { v: 'a', from: 3, n: 1 }, { v: 'b', from: 4, n: 3 }]);
  assert.deepEqual([1, 25, 26, 50, 51, 75, 76].map(T => thirdOf(T)), [0, 0, 1, 1, 2, 2, 2]);
});
test('who is told what: public breaks, private offers and words', () => {
  const see = x => visibleTo(x, ME);
  for (const kind of ['pact', 'truce', 'betray', 'exile-vote', 'exiled', 'last-bell']) assert.equal(see({ kind, a: 0, b: 1 }), true, kind);
  assert.deepEqual([see({ kind: 'offer', a: 0, b: ME }), see({ kind: 'offer', a: 0, b: 1 }), see({ kind: 'say', a: 0, b: ME }), see({ kind: 'say', a: 0, b: null }), see({ kind: 'say', a: ME, b: 0 }), see({ kind: 'say', a: 0, b: 1 })], [true, false, true, true, false, false]);
  assert.deepEqual([see({ kind: 'extend' }), see({ kind: 'extend', done: true }), see({ kind: 'expire', pact: 3 }), see({ kind: 'expire' }), see({ kind: 'joint-came', a: ME, b: 0 }), see({ kind: 'other' }), visibleTo(null, ME)], [false, true, true, false, true, false, false]);
});
test('a turn on which nothing of the player\'s changed is counted, with and without news', () => {
  const { v } = watched(8, (st, T) => { if (T === 3) st.hosts = [{ troops: 100, province: [0, 0], tile: 1, state: 1 }]; if (T === 5) st.log = [{ kind: 'betray', a: 0, b: 1 }]; });
  const q = v.done(null, 7).quiet;
  // T1, T2 still · T3 the new army · T4 still · T5 news only · T6, T7 still
  assert.deepEqual([q.of, q.unchanged, q.silent, q.longest, q.from], [7, 6, 5, 4, 4]);
});
test('a castle that changes hands is news, and a change of the player\'s own world', () => {
  const r = watched(4, (st, T) => { if (T === 2) st.holders = [0, 1, 4, 3, 4, 5]; }).v.done(4, 3);
  assert.deepEqual([r.quiet.unchanged, r.first.castle, r.first.lostCastle, r.events.taken, r.events.lost, r.events.castle], [2, 2, 2, [0, 0, 0, 0, 1, 0], 1, [1, 0, 0]]);
});
test('since when the winner leads for good, level or alone, and since when the player is far behind', () => {
  const at = [[0, 0, 0], [0.2, 0.2, 0], [0.2, 0.4, 0], [0.6, 0.4, 0.1], [0.8, 0.4, 0.1]];
  const L = watched(5, (st, T) => { st.frac = [...at[T], 0, 0, 0]; }).v.done(0, 4).lead;
  assert.deepEqual(L, { since: 3, sole: 3, changes: 1, behind: 2, margin: 0.4, mine: 0.1 });
  const level = watched(5, st => { st.frac = [0.5, 0.5, 0, 0, 0, 0]; }).v.done(0, 4).lead;
  assert.deepEqual([level.since, level.sole, level.margin], [0, null, 0], 'a level first place never led alone');
});
test('the same first suggestion for five turns is written down; "watch" is not a suggestion', () => {
  const p = watched(20, (st, T) => { st.step = T < 6 ? { id: 'watch', kind: 'watch' } : T < 11 ? { id: 'pact:4', kind: 'pact' } : { id: `urgent:${T}`, kind: 'urgent', sub: 'offer' }; }).v.done(null, 19).prompts;
  assert.deepEqual([p.repeats, p.watch, p.kinds], [[{ id: 'pact:4', from: 6, n: 5 }], 6, { watch: 6, pact: 5, 'urgent:offer': 9 }]);
  assert.equal(watched(8, st => { st.step = { id: 'pact:1', kind: 'pact' }; }, { last: 5 }).v.done(null, 7).prompts.pactAfterLastBell, 3);
});
test('a near win is told once, and once more when it is one step away', () => {
  const near = level => [{ nation: 0, paths: [{ path: 'science', level }] }], r = watched(6, (st, T) => { st.threats = T < 2 ? [] : near(T < 4 ? 'near' : 'check'); }).v.done(0, 5);
  assert.deepEqual([r.first.near, r.first.check, r.first.meNear, r.trace.quiet], [2, 4, undefined, '.21212']);
});
test('a turn without any order the player could give is a dead end; the dry runs are asked as dry runs only', () => {
  const { v, calls } = watched(6, (st, T) => { st.can = T < 2 || T > 4; }), r = v.done(null, 5);
  assert.deepEqual(r.stuck, { turns: 3, longest: 3, from: 2 }); assert.equal(r.could.build, 3);
  assert.ok(calls.length > 0 && calls.every(([, dry]) => dry));
  const off = watched(3, () => {}, {}, { can: false }); assert.equal(off.v.done(null, 2).stuck, null); assert.equal(off.calls.length, 0);
});
test('the player\'s own orders are counted by name and refusal, the watch\'s questions are not', async () => {
  const w = watched(1);
  w.live.order('Build', { item: 0 }); w.st.can = false; w.live.order('Build', { item: 0 }); w.live.order('Build', { item: 0, dry: true }); w.live.testPlay.march(1, {});
  await w.live.relay('POST', '/gw/f/sample/pact', { op: 'offer' }); await w.live.relay('POST', '/gw/f/sample/pact', { op: 'bad' });
  assert.deepEqual(w.v.done(null, 0).orders, { applied: { Build: 1, 'pact.offer': 1 }, refused: { 'Build:Insufficient': 1, 'march:Path': 1, 'pact.bad:NoOffer': 1 } });
});

/** The pacts' side of a world for one scripted player: what it posts, turn by turn. */
function sit(style, { seed = 5, turns = 75, pact = () => ({}), threat = {} } = {}) {
  const sent = [], X = { PE: { threatsOf: () => threat, isNear: l => l === 'near' || l === 'check' } }, p = createPlayer(X, { style, nation: ME, seed }), log = [];
  let T = 0;
  const live = { pactLog: () => log, order: () => ({ ok: false, code: 'Insufficient' }), goal: () => ({ science: null }), relay: (m, path, body) => { sent.push({ T, ...body }); log.push(body); return Promise.resolve({ body: { ok: true } }); } };
  for (T = 0; T < turns; T++) p.look(live, { turn: 100 + T, me: { village: [0, 0] }, goal: { posted: 100, player: ME, pact: { pacts: [], offers: [], allyFrom: 10, lastBell: 60, rules: { extendAsk: 3 }, ...pact(T) } } });
  return { sent, st: p.st };
}
test('the same style, seed and seat play the same; another seed plays otherwise', () => {
  assert.deepEqual(sit('betrayer').sent, sit('betrayer').sent);
  assert.notDeepEqual(sit('betrayer').sent, sit('betrayer', { seed: 6 }).sent);
  assert.deepEqual(STYLE_NAMES.filter(s => !HUMAN_STYLES.includes(s)), ['afk']);
});
test('afk never acts; nobody but the betrayer and the scientist offers; nobody offers before T10 or after the last bell', () => {
  assert.deepEqual(sit('afk').sent, []);
  for (const s of STYLE_NAMES) { const o = sit(s).sent.filter(x => x.op === 'offer'); assert.equal(o.length > 0, s === 'betrayer' || s === 'scientist', s); assert.ok(o.every(x => x.T >= 10 && x.T < 60)); }
});
test('the aggressor takes truces only, the builder everything but a joint attack', () => {
  const offers = [{ id: 1, kind: 'ally', forMe: true }, { id: 2, kind: 'truce', forMe: true }, { id: 3, kind: 'joint', forMe: true }], said = s => Object.fromEntries(sit(s, { turns: 20, pact: () => ({ offers }) }).sent.filter(x => x.offer).map(x => [x.offer, x.op]));
  assert.deepEqual(said('aggressor'), { 1: 'decline', 2: 'accept', 3: 'decline' }); assert.deepEqual(said('builder'), { 1: 'accept', 2: 'accept', 3: 'decline' }); assert.deepEqual(said('betrayer'), { 1: 'accept', 2: 'accept', 3: 'accept' });
});
test('the betrayer betrays once, at T35–55 or as soon as its ally is near a win from T30; the explorer only at one step', () => {
  const pact = () => ({ pacts: [{ id: 9, kind: 'ally', a: ME, b: 4, left: 20, extend: [] }] }), when = (style, level, seed) => sit(style, { seed, pact, threat: { 4: { level, frac: 0.7 } } }).sent.filter(x => x.op === 'betray').map(x => x.T);
  for (let seed = 1; seed < 12; seed++) { const [t, ...more] = when('betrayer', null, seed); assert.ok(t >= 35 && t <= 58, `T${t}`); assert.equal(more.length, 0); const [n] = when('betrayer', 'near', seed); assert.ok(n >= 30 && n <= 33, `T${n}`); }
  assert.equal(when('explorer', 'near', 1).length, 0); assert.ok(when('explorer', 'check', 1).length > 0); assert.equal(when('builder', 'check', 1).length, 0);
});
test('the scientist builds three libraries, one a look, and gives all its science to the technology closest to done', () => {
  const built = [], given = [], techs = [{ id: 0, cost: 60, pledged: 10 }, { id: 1, cost: 60, pledged: 40 }, { id: 2, cost: 60, pledged: 60, known: true }], X = { PE: { threatsOf: () => ({}), isNear: () => false } };
  const run = style => { const p = createPlayer(X, { style, nation: ME, seed: 5 }); for (let T = 0; T < 20; T++) p.look({ pactLog: () => [], order: (name, d) => { built.push([name, d.item]); return { ok: built.length !== 2, code: 'QueueFull' }; }, goal: () => ({ science: { village: 30, techs } }), relay: (m, path, body) => { if (path.endsWith('research')) given.push(body); return Promise.resolve({ body: { ok: true } }); } },
    { turn: 100 + T, me: { village: [0, 0] }, goal: { posted: 100, player: ME, pact: { pacts: [], offers: [], allyFrom: 10, lastBell: 60 } } }); };
  run('scientist');
  assert.deepEqual(built, [['Build', 5], ['Build', 5], ['Build', 5], ['Build', 5]], 'the refused one is asked for again, and three stand'); assert.ok(given.length > 3); assert.deepEqual(given[0], { tech: 1, amount: 20 });
  built.length = given.length = 0; run('builder'); assert.deepEqual([built, given], [[], []]);
});
test('a style is played by goal-playtest\'s own player at a person\'s pace; what throws is kept, not hidden', async () => {
  let asked = null;
  const X = { GP: { PACE: {}, game: async o => { asked = o; o.onLook({}, { goal: null }); throw new Error('the world broke'); } }, pactworld: { attachPacts: 1 }, mapchanges: { attachMapChanges: 2 } };
  const r = await oneMatch(X, { style: 'builder', nation: 3, seed: 8, before: () => { throw new Error('the watch broke'); } });
  assert.deepEqual([asked.strategy, asked.nation, asked.worldSeed, asked.war, asked.pathPace], ['economy', 3, 8, true, 'war']); assert.deepEqual(X.GP.PACE, PACES);
  assert.equal(r.r, null); assert.match(r.errors.join('|'), /the watch broke.*\|.*the world broke/s);
  await assert.rejects(oneMatch(X, { style: 'dreamer', nation: 0, seed: 1 }), /no such style/);
});
