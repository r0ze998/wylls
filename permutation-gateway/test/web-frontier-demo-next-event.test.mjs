// GO ON TO THE NEXT EVENT (lane 6, 2026-12-30; demo/src/nextevent.mjs, and the golden button of nextbtn.mjs that offers it).
//
// What must hold: the match is the same to the last number as if the player had waited; it stops where something happened that the player would
// want to see, and says what in one line; at most six turns a press, and any press ends it; it gives no order; it is offered only when there is nothing
// to order, in a match played alone; a reload, and a second tab, go on from where the clock got to; the turns' bells are not rung in a heap.
//
// The worlds here are the page's own (screens/liveworld.mjs), played by lane 5's styles (scripts/playtest/lib/styles.mjs). Keyless: no key, no server,
// no browser. More matches than the test's own: WYLLS_NEXT_EVENT_MATCHES=20.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import * as PE from '../screens/demopersona.mjs';
import * as pactworld from '../screens/pactworld.mjs';
import * as mapchanges from '../screens/demomapchanges-world.mjs';
import { warWorldOptions } from '../mcp/headless-match.mjs';
import * as GP from '../demo/goal-playtest.mjs';
import { oneMatch } from '../../scripts/playtest/lib/styles.mjs';
import { createClock, createRecorder, readSave, replay } from '../demo/src/save.mjs';
import { warHash, warRecord } from '../demo/src/warhash.mjs';
import { ON_STEP, OPEN_DO, buttonHtml, nextSteps, startNextButton } from '../demo/src/nextbtn.mjs';
import { pathFxChunk } from '../demo/src/pathfx-load.mjs';
import { goalAlerts } from '../demo/src/goalhud.mjs';
import { EVENT_TEXT, MOST_TURNS, READ_MS, WHY, aheadOf, begun, createHush, createRun, lookOf, mayGoOn, mayRun, restOf, sayWhy, skipPlace, whyStop } from '../demo/src/nextevent.mjs';

const X = { GP, PE, pactworld, mapchanges }, T0 = 1_000_000, TURN = 12_000;
const text = x => JSON.stringify(x, (k, v) => (typeof v === 'bigint' ? `${v}n` : v));

/** A page's world on a clock moved by hand, before anybody has looked at it. */
async function fresh(seed, wall) {
  return createLive({ viewer: await W.viewer({ keyless: true }), ...warWorldOptions({ seed, wall }) });
}
/** One match of a style, with every order it gave and the world's clock at that moment. */
async function played({ style, nation, seed }) {
  const orders = [], looks = [];
  let live = null, end = null;
  const keep = (o, k) => { const f = o[k]; o[k] = (...a) => { orders.push({ at: live.now(), k, a: structuredClone(a) }); return f.apply(o, a); }; };
  const m = await oneMatch(X, { style, nation, seed,
    before: l => { if (!live) { live = l; keep(l, 'order'); keep(l, 'relay'); keep(l.testPlay, 'march'); } looks.push(lookOf(l)); },
    end: l => { looks.push(lookOf(l)); end = { goal: text(l.goal()), result: l.goal().result, posted: l.goal().posted, at: l.now() }; } });
  assert.deepEqual(m.errors, []);
  assert.ok(end, `${style} ${nation} ${seed}: the match ended`);
  return { style, nation, seed, orders, looks, end };
}
/** The same match again: every order at the same moment, and in between the clock moved by `go(live, move, until)`. */
async function again(m, go) {
  let w = T0;
  const live = await fresh(m.seed, () => w), move = ms => { w += ms; live.clock(); };
  live.seen(); move(4_000);
  assert.ok(live.testPlay.join(m.nation, GP.PAGE_HOMES[m.nation]).ok);
  const real = at => Math.round(((at - live.now()) / live.rate) * 1000), to = at => { go(live, move, () => real(at)); if (real(at) > 0) move(real(at)); };
  let jumps = 0;
  for (const o of m.orders) { to(o.at); const own = o.k === 'march' ? live.testPlay : live; own[o.k](...structuredClone(o.a)); await null; }
  to(m.end.at);
  const g = live.goal();
  return { goal: text(g), number: await warHash(warRecord({ world: 'w', seed: m.seed, player: m.nation, posted: g.posted, inputs: m.orders.map(o => [Math.round(o.at), o.k]), result: g.result })), jumps };
}
const waits = (live, move, left) => { while (left() > 1_000) move(1_000); };                                // (as a page does that reads the world every second)
const jumps = (live, move, left) => { for (let ms; (ms = restOf(lookOf(live))) <= left();) move(ms); };      // (as the button does: from turn to turn)

const STYLES = ['scientist', 'newcomer', 'betrayer', 'builder', 'aggressor', 'explorer'], MATCHES = Array.from({ length: Number(process.env.WYLLS_NEXT_EVENT_MATCHES) || 6 }, (_, i) => ({ style: STYLES[i % 6], nation: (i * 5 + Math.floor(i / 6)) % 6, seed: 7301 + i }));
const matches = [];
test('the same orders at the same moments: the match ends the same to the last number, waited through or gone on turn by turn', async () => {
  for (const x of MATCHES) {
    const m = await played(x), a = await again(m, waits), b = await again(m, jumps);
    assert.equal(a.goal, m.end.goal, `${x.style} ${x.nation} ${x.seed}: played again it is the same match`);
    assert.equal(b.goal, a.goal, `${x.style} ${x.nation} ${x.seed}: gone on`);
    assert.equal(b.number, a.number);
    matches.push(m);
  }
});

test('a run stops at what these matches really bring: every kind of news is met, and a turn without any is passed', () => {
  const met = new Map(); let quiet = 0;
  for (const m of matches) for (let i = 1; i < m.looks.length; i++) {
    const why = whyStop(m.looks[i - 1], m.looks[i]);
    if (!why.length) quiet++;
    for (const x of why) met.set(x.kind, (met.get(x.kind) ?? 0) + 1);
    assert.deepEqual(why.map(x => WHY.indexOf(x.kind)), [...why.map(x => WHY.indexOf(x.kind))].sort((a, b) => a - b), 'the weightiest first');
  }
  // (`back`, a host turned away at a full Province, is rare; `vote`, `offer` and `incoming` are the player's to answer: below, one by one)
  for (const kind of ['result', 'castle', 'changed', 'marker', 'inbound', 'onmarker', 'battle', 'announced', 'check', 'voted', 'offer', 'answer', 'arrived', 'marched', 'tech', 'built', 'ready']) assert.ok(met.get(kind) > 0, `${kind} is met: ${JSON.stringify(Object.fromEntries(met))}`);
  assert.ok(quiet > 0, 'and there are turns that bring nothing');
});

test('the player\'s own marker: a run stops on the turns, and on no others, on which the goal card says that it is lost or that an army marches on it', () => {
  // (found by the verifier, 2026-12-31: whyStop did not look at the marker. 25 of 35 lost ones and 154 of 402 armies on their way were passed, and the line said "nothing big happened")
  const card = { expLost: 'marker', expInbound: 'onmarker' }, met = { marker: 0, onmarker: 0 };
  for (const m of matches) for (let i = 1; i < m.looks.length; i++) {
    const [a, b] = [m.looks[i - 1], m.looks[i]], want = [...new Set(goalAlerts(a.g, b.g).filter(x => card[x.kind]).map(x => card[x.kind]))], why = whyStop(a, b);
    if (!b.g.result) assert.deepEqual(why.map(x => x.kind).filter(k => k in met).sort(), want.sort(), `${m.style} ${m.nation} ${m.seed}, turn ${b.turn - b.g.posted}`);
    for (const x of why) if (x.kind in met) met[x.kind]++;
  }
  assert.ok(met.marker > 0 && met.onmarker > 0, JSON.stringify(met));
});

// ------------------------------------------------------------------ where it stops, one thing at a time
/** Two looks a turn apart at a War under way in which nothing happened, for `change(was, now, me)` to put one thing in. */
const base = await (async () => {
  let w = T0; const live = await fresh(7300, () => w), move = ms => { w += ms; live.clock(); };
  live.seen(); move(4_000); live.testPlay.join(2, GP.PAGE_HOMES[2]);
  for (let k = 0; k < 12; k++) move(TURN);
  return structuredClone(lookOf(live));
})();
function between(change = () => {}, x = {}) {
  const was = structuredClone(base), now = structuredClone(base);
  for (const s of [was, now]) { Object.assign(s.g, { inbound: [], stood: [], routs: [], result: null }); Object.assign(s.g.exploration, { holder: null, inbound: [] }); s.g.pact.offers = []; s.g.pact.exileVote = null; Object.assign(s.me, { marches: [], queue: [], hosts: [] }); }
  now.turn = was.turn + 1;
  change(was, now, now.g.player);
  return whyStop(was, now, x).map(y => (y.kind === 'castle' ? `${y.kind} ${y.lost ? 'lost' : 'taken'}` : Number.isInteger(y.nation) ? `${y.kind} ${y.nation}` : y.kind));
}
/** The marker at the two looks: who holds it, and the armies the world says are on their way to it. */
const mark = (a, b, from, to, was = [], now = []) => { Object.assign(a.g.exploration, { holder: from, inbound: was }); Object.assign(b.g.exploration, { holder: to, inbound: now }); }, ON = { host: '9', nation: 3, moving: true };
const HOST = { id: '7', state: 1, pending: false, readyBell: 0 }, first = (id, kind = 'village', sub = null) => ({ first: { id, kind, sub } });
for (const [what, want, change, x] of [
  ['nothing', []],
  ['the match is over', ['result'], (a, b) => { b.g.result = { bell: b.turn }; b.g.castles[2].holder = 4; }],
  ['a castle of the player is taken', ['castle lost'], (a, b, me) => { b.g.castles[me].holder = 4; }],
  ['the player takes one', ['castle taken'], (a, b, me) => { b.g.castles[4].holder = me; }],
  ['the player takes one and loses another on the same turn: the lost one is told', ['castle lost'], (a, b, me) => { b.g.castles[0].holder = me; b.g.castles[me].holder = 4; }],
  ['… wherever the two stand in the list', ['castle lost'], (a, b, me) => { b.g.castles[me].holder = 4; b.g.castles[5].holder = me; }],
  ['a rival takes one from a rival', ['changed 5'], (a, b) => { b.g.castles[4].holder = 5; }],
  ['a castle nobody holds any more', [], (a, b) => { b.g.castles[4].holder = null; }],
  ['a rival army sets out for the player\'s castle', ['inbound 3'], (a, b) => { b.g.inbound = [{ host: '9', nation: 3 }]; }],
  ['… and is still on its way', [], (a, b) => { a.g.inbound = [{ host: '9', nation: 3 }]; b.g.inbound = [{ host: '9', nation: 3 }]; }],
  ['… and one more comes', ['inbound 4'], (a, b) => { a.g.inbound = [{ host: '9', nation: 3 }]; b.g.inbound = [{ host: '9', nation: 3 }, { host: '11', nation: 4 }]; }],
  ['the player\'s marker is held by nobody any more', ['marker'], (a, b, me) => mark(a, b, me, null)],
  ['… or by a rival', ['marker'], (a, b, me) => mark(a, b, me, 3, [ON], [])],
  ['… and that was a turn before', [], (a, b) => mark(a, b, null, null)],
  ['a rival\'s marker goes to another rival', [], (a, b) => mark(a, b, 1, 3)],
  ['a rival army sets out for the player\'s marker', ['onmarker 3'], (a, b, me) => mark(a, b, me, me, [], [ON])],
  ['… and is still on its way', [], (a, b, me) => mark(a, b, me, me, [ON], [ON])],
  ['… and one more comes', ['onmarker 4'], (a, b, me) => mark(a, b, me, me, [ON], [ON, { host: '11', nation: 4, moving: true }])],
  ['… one that stands at home and has not set out', [], (a, b, me) => mark(a, b, me, me, [], [{ ...ON, moving: false }])],
  ['… and then does', ['onmarker 3'], (a, b, me) => mark(a, b, me, me, [{ ...ON, moving: false }], [ON])],
  ['… one that marches on a rival\'s marker', [], (a, b) => mark(a, b, 1, 1, [], [ON])],
  ['the player takes the marker while an army is on its way to it', ['onmarker 3'], (a, b, me) => mark(a, b, 1, me, [ON], [ON])],
  ['a castle and the marker lost on one turn, an army on its way to another castle: the castle first', ['castle lost', 'marker', 'inbound 3'], (a, b, me) => { mark(a, b, me, null); b.g.castles[me].holder = 4; b.g.inbound = [{ host: '12', nation: 3 }]; }],
  ['a battle, an army on its way to the castle and one to the marker', ['inbound 4', 'onmarker 3', 'battle'], (a, b, me) => { mark(a, b, me, me, [], [ON]); b.g.stood = [{ told: b.turn }]; b.g.inbound = [{ host: '12', nation: 4 }]; }],
  ['a battle at the player\'s castle', ['battle'], (a, b) => { b.g.stood = [{ told: b.turn }]; }],
  ['… one told before', [], (a, b) => { a.g.stood = b.g.stood = [{ told: a.turn }]; }],
  ['the player\'s army is turned back', ['back'], (a, b) => { b.g.routs = [{ told: b.turn }]; }],
  ['a rival announces its science', ['announced 4'], (a, b) => { b.g.science.announced = [{ nation: 4 }]; }],
  ['… announced before', [], (a, b) => { a.g.science.announced = b.g.science.announced = [{ nation: 4 }]; }],
  ['the exile vote, the turn before it', ['vote'], (a, b) => { b.g.pact.exileVote = { at: b.turn + 1, mine: null, result: null }; }],
  ['… two turns before it', [], (a, b) => { b.g.pact.exileVote = { at: b.turn + 2, mine: null, result: null }; }],
  ['… the player has voted', [], (a, b) => { b.g.pact.exileVote = { at: b.turn + 1, mine: 4, result: null }; }],
  ['the vote is over', ['voted 4'], (a, b) => { b.log.push({ kind: 'exile-vote', b: 4 }); }],
  ['an offer for the player', ['offer 1'], (a, b, me) => { b.g.pact.offers = [{ id: 71, from: 1, to: me }]; }],
  ['… one that waited before', [], (a, b, me) => { a.g.pact.offers = b.g.pact.offers = [{ id: 71, from: 1, to: me }]; }],
  ['… and one between two rivals', [], (a, b) => { b.g.pact.offers = [{ id: 72, from: 1, to: 4 }]; }],
  ['an ally betrays the player', ['betrayed 1'], (a, b, me) => { b.log.push({ kind: 'betray', a: 1, b: me }); }],
  ['the player\'s offer is taken', ['answer 1'], (a, b, me) => { b.log.push({ kind: 'pact', a: me, b: 1 }); }],
  ['… or refused', ['answer 1'], (a, b, me) => { b.log.push({ kind: 'decline', a: 1, b: me }); }],
  ['two rivals agree', [], (a, b) => { b.log.push({ kind: 'pact', a: 0, b: 1 }); }],
  ['an alliance of the player runs out', ['ended 1'], (a, b, me) => { b.log.push({ kind: 'expire', a: me, b: 1, pact: 3, what: 'ally' }); }],
  ['the last turn of all pacts', ['ended 1'], (a, b, me) => { b.log.push({ kind: 'last-bell', ended: [{ a: 0, b: 4, what: 'ally' }, { a: 1, b: me, what: 'truce' }] }); }],
  ['the player\'s army arrives', ['arrived'], (a, b) => { a.me.marches = [{ host: '7', state: 1, arriveBell: b.turn }]; }],
  ['… not yet', [], (a, b) => { a.me.marches = [{ host: '7', state: 1, arriveBell: b.turn + 1 }]; }],
  ['its march is counted and it stands there', ['marched'], (a, b) => { a.me.marches = [{ host: '7', state: 1, arriveBell: a.turn - 1 }]; b.me.hosts = [HOST]; }],
  ['a host is ready to march', ['ready'], (a, b) => { a.me.hosts = [{ ...HOST, readyBell: b.turn }]; b.me.hosts = [{ ...HOST, readyBell: b.turn }]; }],
  ['a technology is known', ['tech'], (a, b) => { b.g.science.techs[1].known = true; }],
  ['a building is done', ['built'], (a, b) => { a.me.queue = [{ doneIn: 40 }, { doneIn: 900 }]; b.me.queue = [{ doneIn: 0 }, { doneIn: 300 }]; }],
  ['something to order', ['step'], undefined, first('order:build')],
  ['… that stood on the list as the run began', [], undefined, { ...first('order:build'), known: new Set(['order:build']) }],
  ['the button is still waiting', [], undefined, first('wait:march', 'watch', 'wait')],
  ['an army on its way to the player\'s village', ['incoming'], undefined, first('incoming:7', 'urgent', 'incoming')],
]) test(`it stops, or goes on: ${what}`, () => assert.deepEqual(between(change, x), want));

test('one step from a win: a rival that comes to it stops the run, once; the player\'s own and one that stood before do not', () => {
  const seen = [];
  for (const m of matches) for (let i = 1; i < m.looks.length; i++) for (const x of whyStop(m.looks[i - 1], m.looks[i])) if (x.kind === 'check') { seen.push(x.nation); assert.notEqual(x.nation, m.looks[i].g.player); assert.ok(!whyStop(m.looks[i], m.looks[i]).some(y => y.kind === 'check')); }
  assert.ok(seen.length > 0);
});

// ------------------------------------------------------------------ the run
/** A stand-in page: turns of 12 s that the clock's `skip` moves, a time of its own, and orders that nobody may give. */
function page({ news = {}, list = () => [{ id: 'wait:march', kind: 'watch', turns: 9 }], held = () => false, reads = () => true, ...over } = {}) {
  const log = { skips: [], woken: 0, drawn: [] }, never = () => { throw new Error('an order'); };
  let t = 0, secs = 10 * 600 + 300, wait = null;
  const turn = () => Math.floor(secs / 600), live = { turn, order: never, relay: never, herald: never, pactLog: () => [], testPlay: new Proxy({}, { get: () => never }),
    summary: () => ({ turn: turn(), into: secs % 600, turnSecs: 12, goal: { ...structuredClone(base.g), inbound: [], stood: [], result: news[turn()] === 'result' ? { bell: turn() } : null, castles: base.g.castles.map((c, i) => ({ ...c, holder: news[turn()] === 'castle' && i === 4 ? 5 : base.g.castles[i].holder })) }, me: { marches: [], queue: [], hosts: [] } }) };
  const at = { t: () => t, turn, into: () => secs % 600, pass: x => { secs += x; }, sleeps: ms => { t += ms; secs += ms / 1000 * 50; }, log, live };
  let run;
  const deps = { demo: () => ({ skip: ms => { if (held(turn())) return; log.skips.push(ms); secs += ms / 1000 * 50; } }), world: async () => live, steps: () => list(turn(), wait === null ? 0 : t - wait), poll: async () => {}, wake: () => { log.woken++; wait = t; },
    seen: () => reads(turn(), t - wait), changed: () => log.drawn.push([run?.going ?? null, run?.left ?? null]), now: () => t, sleep: async ms => { t += ms; at.tick?.(t); }, ...over };
  run = createRun(deps);
  return Object.assign(at, { run });
}
const kinds = x => x?.why.map(y => y.kind);

test('nothing happens: six turns, each about a second, and then it says so; the clock is all it moves', async () => {
  const p = page(), x = await p.run.go();
  assert.deepEqual([kinds(x), x.turns, p.turn()], [['most'], MOST_TURNS, 16]);
  assert.equal(p.log.skips.length, 6);
  assert.equal(p.into(), 170, 'it lands where all that happens at a turn\'s start has happened');
  assert.ok(p.t() >= 6 * 1_100 && p.t() < 6 * 1_600, `${p.t()} ms`);
  assert.equal(p.run.going, false);
});

test('it stops on the turn that brings something, and counts down on the way: the wait the button names, or six', async () => {
  const p = page({ news: { 13: 'castle' } }), x = await p.run.go();
  assert.deepEqual([kinds(x), x.turns, p.turn()], [['changed'], 3, 13]);
  assert.deepEqual(p.log.drawn.filter(y => y[0]).map(y => y[1]), [6, 5, 4]);
  const q = page({ list: t => [t < 12 ? { id: 'wait:march', kind: 'watch', turns: 12 - t } : { id: 'item:idle', kind: 'march' }] }), y = await q.run.go();
  assert.deepEqual([kinds(y), y.turns], [['step'], 2]);
  assert.deepEqual(q.log.drawn.filter(z => z[0]).map(z => z[1]), [2, 1, 1], 'the number does not go up again while the new suggestion is made sure of');
  assert.deepEqual(kinds(await page({ news: { 11: 'result' } }).run.go()), ['result']);
  // (begun past a suggestion left alone; from the second turn on the button names a wait of two turns: so many it is then)
  const compose = { id: 'guide:compose', kind: 'guide' }, r = page({ list: t => [t < 12 ? compose : t < 14 ? { id: 'wait:march', kind: 'watch', turns: 14 - t } : { id: 'item:idle', kind: 'march' }] }), z = await r.run.go();
  assert.deepEqual([kinds(z), z.turns], [['step'], 4]); assert.deepEqual(r.log.drawn.filter(y => y[0]).map(y => y[1]), [6, 5, 2, 1, 1]);
});

test('what the page draws a little later than it reads still stops it on the same turn', async () => {
  const p = page({ list: (t, ms) => [t === 12 && ms > 800 ? { id: 'path:science:sci', kind: 'path' } : { id: 'wait:march', kind: 'watch' }] }), x = await p.run.go();
  assert.deepEqual([kinds(x), x.turns], [['step'], 2]);
});

test('another suggestion that is first for a moment only, while the page has read some of the turn and not yet the rest, does not stop it; one that stands does, on that turn', async () => {
  // (found by the verifier, 2026-12-30: an army at home, "Choose where to go" left alone. At the start of every turn the guide said "Check the army" for 0.1 to 0.2 s, and each run ended after one turn for "something to do")
  const compose = { id: 'guide:compose', kind: 'guide' }, tab = { id: 'guide:tab', kind: 'guide', late: true }, build = { id: 'item:build', kind: 'village' };
  for (const [when, flash, after = 0] of [['as the turn is read', ms => (ms < 160 ? tab : null)], ['any other one', ms => (ms < 160 ? build : null)], ['just as the page is looked at again', ms => (ms >= 1_000 && ms < 1_250 ? build : null)],
    ['one, then another', ms => (ms < 160 ? tab : ms >= 1_000 && ms < 1_250 ? build : null)], ['on a page that is slow to read', ms => (ms < 2_700 ? tab : null), 900], ['… any other one there', ms => (ms < 1_300 ? build : null), 1_200]]) {
    const p = page({ list: (turn, ms) => [(turn > 10 && flash(ms)) || compose], reads: (turn, ms) => ms >= after }), x = await p.run.go();
    assert.deepEqual([kinds(x), x.turns], [['most'], MOST_TURNS], when);
  }
  // (two that change places at every look, and one of them for a moment as the next turn begins: two looks at ONE turn are asked for)
  let last = null; const o = page({ list: (turn, ms) => [last = turn === 11 && ms >= 1_000 ? [build, { id: 'item:idle', kind: 'march' }][Math.floor(ms / 250) % 2] : turn === 12 && ms < 160 ? last : compose] }), u = await o.run.go(); assert.deepEqual([kinds(u), u.turns], [['most'], MOST_TURNS]);
  // (the golden button's run, begun with a wait of three turns: it goes to the end of it, and the number on the button does not jump — a suggestion of that moment has no turns to go)
  const n = page({ list: (turn, ms) => [turn > 10 && ms < 160 ? tab : turn < 13 ? { id: 'wait:march', kind: 'watch', turns: 13 - turn } : compose] }), seen = []; n.tick = () => { if (n.run.going) seen.push(n.run.left); };
  const v = await n.run.go(); assert.deepEqual([kinds(v), v.turns], [['step'], 3]); assert.deepEqual(seen, [...seen].sort((a, b) => b - a), 'never up'); assert.deepEqual([n.log.drawn[0][1], ...new Set(seen)], [3, 2, 1]);
  // (the same flicker, and on the third turn a building can be ordered: that stands)
  const q = page({ list: (turn, ms) => [turn > 10 && ms < 160 ? tab : turn >= 13 ? build : compose] }), y = await q.run.go(); assert.deepEqual([kinds(y), y.turns], [['step'], 3]);
  // ("Check the army" is waited out — but one that stands is the page's own word in the end; and a press ends the waiting at once)
  const l = page({ list: turn => [turn >= 12 ? tab : compose] }), s = await l.run.go(); assert.deepEqual([kinds(s), s.turns], [['step'], 2]); assert.ok(l.t() > READ_MS && l.t() < READ_MS + 2_000, `${l.t()} ms`);
  for (const how of ['stop', 'back']) { let back = false; const h = page({ list: turn => [turn >= 11 ? tab : compose], hidden: () => back }); h.tick = t => { if (t >= 2_000) { if (how === 'stop') h.run.stop(); else back = true; } }; const r = await h.run.go(); assert.deepEqual([kinds(r), r.turns], [[], 1], how); assert.ok(h.t() < 2_100, `${how}: ${h.t()} ms`); }
  // (all else is news at the first look)
  const z = page({ news: { 11: 'castle' }, list: (turn, ms) => [turn > 10 && ms < 160 ? tab : compose] }), w = await z.run.go(); assert.deepEqual([kinds(w), w.turns], [['changed'], 1]); assert.ok(z.t() < 300, `${z.t()} ms`);
});

test('the list says which line of the page has not caught up: "Check the army" while the world says that an army can march, and no other', () => {
  const g = { posted: 95, turn: 100, player: 2, castles: [], war: { T: 5, rules: {} } }, host = ok => ({ ok, turns: ok ? 0 : 4, why: ok ? null : 'stamina' });
  const advice = ok => ({ turn: 100, left: 50, builds: [], queue: { free: false, turns: 5 }, train: { ok: false, n: 0, turns: 7, why: 'stores', res: 3 }, muster: { ok: false, n: 0, unit: 0 }, march: { host: '7', hosts: 1, ...host(ok) }, hosts: { 7: host(ok) } });
  const first = (act, data, a) => { const s = nextSteps(g, { joined: true, items: [], paths: [], guess: null, secsLeft: 7, name: String, guide: { act, data, short: 'x' }, advice: a })[0]; return [s.id.split(':').slice(0, 2).join(':'), s.late]; }, hosts = { tab: 'hosts' };
  assert.deepEqual(first('tab', hosts, advice(true)), ['guide:tab', true]);
  assert.deepEqual(first('tab', hosts, advice(false)), ['wait:march', undefined], 'no army can march: the wait is said, not the line');
  assert.deepEqual(first('tab', hosts, null), ['guide:tab', undefined], 'a world without advice');
  assert.deepEqual(first('compose', { host: '7' }, advice(true)), ['guide:compose', undefined]); assert.deepEqual(first('tab', { tab: 'holding' }, advice(true)), ['guide:tab', undefined]);
});

test('a press stops it on the turn it has reached, and nothing is said of it; so does a page that goes to the back', async () => {
  const p = page(); p.tick = t => { if (t > 2_500) p.run.stop(); };
  const x = await p.run.go();
  assert.ok(x.turns === 2 || x.turns === 3, `${x.turns}`); assert.equal(p.turn(), 10 + x.turns); assert.equal(sayWhy(x.why, x.turns, 'ja'), '');
  assert.equal(p.run.stop(), false, 'none is on');
  let back = false; const q = page({ hidden: () => back }); q.tick = t => { if (t > 2_500) back = true; };
  const y = await q.run.go();
  assert.ok(y.turns < MOST_TURNS); assert.equal(sayWhy(y.why, y.turns, 'en'), '');
  const slow = page({ reads: () => false }); slow.tick = t => { if (t > 300) slow.run.stop(); };
  await slow.run.go(); assert.ok(slow.t() < 600, `at once, also while the page still reads the turn (${slow.t()} ms)`);
});

test('an order on its way holds the clock: the run begins once it has landed, and ends without a turn if it does not. One run at a time. A page that cannot read a turn is not left behind', async () => {
  const stuck = page({ held: () => true }); assert.equal(await stuck.run.go(), null); assert.deepEqual([stuck.turn(), stuck.run.going, stuck.run.said], [10, false, null]); assert.ok(stuck.t() < 3_000);
  const late = page({ held: () => late.t() < 700 }), z = await late.run.go(); assert.deepEqual([z.turns, kinds(z), late.log.skips.length], [MOST_TURNS, ['most'], MOST_TURNS]);
  // (the turn ends by itself while it waits: that turn is looked at too)
  const self = page({ news: { 11: 'castle' }, held: () => self.t() < 500 }); self.tick = t => { if (t === 500) self.pass(300); };
  const w = await self.run.go(); assert.deepEqual([w.turns, kinds(w), self.log.skips.length, self.turn()], [1, ['changed'], 0, 11]);
  const p = page(), a = p.run.go(); assert.equal(await p.run.go(), null); assert.equal((await a).turns, MOST_TURNS);
  const q = page({ reads: t => t < 12 }), y = await q.run.go();
  assert.deepEqual([y.turns, kinds(y)], [2, []]);
});

test('a browser that slept in the middle of a run (a closed lid): the line counts the turns that went by meanwhile too; what stops the run stays as it is, six looks at the most', async () => {
  // (found by the verifier, 2026-12-31: 40 s with the lid closed. Nine turns had gone by since the press, and the line said "6 turns later")
  let told = 0;
  for (const sleep of [40_000, 3_600_000]) for (let when = 0; when <= 7_000; when += 50) {   // (at every moment of a run: as the clock is moved, while the page reads, as the turn is looked at, between two turns)
    const p = page({ reads: (turn, ms) => ms >= 200 }), left = []; let slept = false; p.tick = t => { if (!slept && t >= when) { p.sleeps(sleep); slept = true; } if (p.run.going) left.push(p.run.left); };
    const x = await p.run.go(), by = p.turn() - 10, at = `asleep for ${sleep / 1000} s after ${when} ms`; if (!slept) continue;   // (it was over before)
    assert.equal(x.turns, by, `${at}: so many turns went by`); assert.deepEqual([kinds(x), p.log.woken], [['most'], MOST_TURNS], `${at}: it ends as it does without a sleep, after six looks`);
    told++; assert.equal(sayWhy(x.why, x.turns, 'en'), `${by} turns later: stopping here`);
    assert.deepEqual(left, [...left].sort((a, b) => b - a), `${at}: the number on the button never goes up`); assert.ok(left.every(k => k >= 1));
  }
  assert.ok(told > 100, `${told} times`);
  // (what came while it slept is looked at as ever, and told with the turns that passed)
  const q = page({ news: { 14: 'castle' } }); let done = false; q.tick = t => { if (!done && t >= 1_300) { done = true; q.sleeps(24_000); } };
  const y = await q.run.go(); assert.deepEqual([q.turn(), y.turns, sayWhy(y.why, y.turns, 'en', { name: () => 'Fjordal' })], [14, 4, '4 turns later: Fjordal took a castle']);
});

// ------------------------------------------------------------------ when it is offered
test('it is offered with nothing to order, in a match under way, alone, with the clock running; not in a room, nor beside somebody\'s own AI', () => {
  const g = { posted: 3, result: null }, demo = { skip() {} }, wait = { kind: 'watch' };
  assert.equal(mayGoOn({ g, first: wait, demo }), true);
  for (const [why, x] of Object.entries({ 'something to order': { first: { kind: 'village' } }, 'no list yet': { first: null }, 'a room': { demo: { skip() {}, online: { seat: 1 } } }, 'no clock to move (World 3 and 4)': { demo: null }, 'before the first village': { g: { posted: null, result: null } },
    'the match is over': { g: { posted: 3, result: { bell: 60 } } }, 'the clock stands': { paused: true }, 'a seat lent to an outside AI': { orders: [{ name: 'Seat:hold', ok: true }] } })) {
    assert.equal(mayGoOn({ g, first: wait, demo, ...x }), false, why);
    // (the "»" at the turn dial: the same, but for what stands on the golden button)
    assert.equal(mayRun({ g, demo, ...x }), 'first' in x, why);
  }
  assert.equal(mayGoOn({ g, first: wait, demo, orders: [{ name: 'Seat:hold', ok: false }] }), true, 'a seat that was refused is not lent');
  // (every wait of the button's own list, in a real world)
  const steps = nextSteps(base.g, { joined: true, items: [], paths: [], secsLeft: 7 });
  assert.ok(steps.length && steps.at(-1).kind === 'watch');
  // World 3, World 4 and the spectator's pages do not load it
  const web = new URL('../../permutation-server/web/', import.meta.url), files = readdirSync(web, { recursive: true }).filter(f => /\.(mjs|js|html)$/.test(f));
  assert.ok(files.length > 100);
  for (const f of files) assert.doesNotMatch(readFileSync(new URL(f, web), 'utf8'), /(?:import|from|src=)[^;\n]*next(?:btn|event)\.mjs/, f);
});

test('the golden button has it as a face of its own, and in its list; the module gives no order', () => {
  assert.ok(OPEN_DO.includes('on')); assert.equal(ON_STEP.open.do, 'on'); assert.deepEqual(ON_STEP.label, { en: EVENT_TEXT.en.go, ja: '次の出来事まで進む' });
  const wait = { id: 'wait:march', kind: 'watch', label: { en: 'Next march in 4 turns (resting)', ja: '次の進軍まであと4ターン（休息中）' } };
  const html = buttonHtml([wait], 'ja', { mark: '»', main: EVENT_TEXT.ja.go, sub: wait.label.ja, short: EVENT_TEXT.ja.wait('march', 4) });
  assert.match(html, /<span class="nb-t">次の出来事まで進む<\/span><span class="nb-s">次の進軍まであと4ターン<span class="nb-p">（休息中）<\/span><\/span><span class="nb-s nb-short">進軍まであと4ターン<\/span>/);
  assert.doesNotMatch(buttonHtml([wait], 'ja'), /nb-two|nb-s\b/, 'without it the button is what it was');
  const src = readFileSync(new URL('../demo/src/nextevent.mjs', import.meta.url), 'utf8').replace(/^\s*(\/\/|\*|\/\*).*$/gm, '');
  assert.doesNotMatch(src, /fetch\(|\/gw\/|\/coop\/|\.relay\(|\.order\(|\.post\(|testPlay|localStorage/);
});

test('the "»" at the turn dial: beside it on a wide screen, under the top bar on a phone, never on the house key', () => {
  assert.deepEqual(skipPlace(768, { left: 1282, top: 8, bottom: 52 }, 81, 36), { left: 775, top: 12 });
  assert.deepEqual(skipPlace(279, { left: 283, top: 6, bottom: 50 }, 44, 44), { left: 286, top: 60 });   // (390 px wide; the house key begins at 338)
  assert.deepEqual(skipPlace(209, { left: 213, top: 6, bottom: 50 }, 44, 44), { left: 216, top: 60 });   // (320 px wide: 268)
  assert.deepEqual(skipPlace(470, null, 81, 36), { left: 477, top: 12 });
});

test('begun there, past suggestions the player leaves alone: they stop nothing, a new one does', async () => {
  const stand = [{ id: 'guide:ob-go', kind: 'guide' }, { id: 'item:build', kind: 'village' }, { id: 'wait:march', kind: 'watch', turns: 2 }];
  const p = page({ list: t => (t % 2 ? stand.slice(1) : stand) }), x = await p.run.go();
  assert.deepEqual([kinds(x), x.turns], [['most'], MOST_TURNS]); assert.deepEqual(p.log.drawn[0], [true, MOST_TURNS], 'and no wait of the list cuts it short');
  // (one that was gone when it was pressed, and comes back: gone past before, or not)
  const back = () => page({ list: t => (t < 12 ? stand.slice(1) : stand) }), old = await back().run.go(new Set(['guide:ob-go'])), fresh = await back().run.go();
  assert.deepEqual([old.turns, kinds(fresh), fresh.turns], [MOST_TURNS, ['step'], 2]);
  const q = page({ list: t => (t < 13 ? stand : [{ id: 'offer:5', kind: 'urgent', sub: 'offer' }, ...stand]) }), y = await q.run.go();
  assert.deepEqual([kinds(y), y.turns], [['step'], 3]);
});

/**
 * startNextButton on a stand-in page of a phone's size, with a real world just begun (nation 2). `at`: what the page shows — `says` its own suggestion (or a function that gives it), `over` what
 * lies over the map (or what does at a point), `card` a card over the golden button, `room`, `result` the result's screen, `dial` the turn dial, `pill` where "Relations" stands. `down(on)`: a finger on it; `press(on, ms)`: `ms` later (a second) down, and the click once a run it stopped is
 * over; `key(on)`: a key on it, as a browser gives it; `turns(n)`, `rest()`: until so many turns have passed, until no run is on; `hear(k, e)`: the window or the document hears it. The page's time is made up: nothing is waited for.
 */
async function onPage() {
  await pathFxChunk();   // (the late part that knows what may be ordered: come in the middle of a test it gave the button other suggestions, and a run stopped for them. By chance, 2026-12-31; always, with that file 0.1 s late)
  let wall = 5_000_000, time = 5_000_000, begun = null;
  const live = await fresh(7300, () => wall), at = { says: 'Open the build list', over: null, card: false, room: null, result: false, dial: true, pill: null, focus: true, inputs: [] }, says = () => (typeof at.says === 'function' ? at.says() : at.says), byId = new Map(), heardBy = {}, every = [], had = {}, listen = (k, f) => { (heardBy[k] ??= []).push(f); };
  live.seen(); wall += 4_000; live.clock(); assert.ok(live.testPlay.join(2, GP.PAGE_HOMES[2]).ok); live.orders.push({ name: 'Build', ok: true, turn: 0 });   // (the player's first order, as the world's log has it)
  const FS = { citizen: { faction: 2 }, holdings: [{ p: 0, q: 0, tile: 1 }], marches: [], activeHolding: 0, compose: null, chain: { seen: () => live.turn() * 600 + 1 }, clock: { genesisTs: 0 } };
  const make = (own = {}) => { const heard = {}, e = { hidden: false, style: {}, dataset: {}, title: '', innerHTML: '', textContent: '', offsetWidth: 44, offsetHeight: 44, offsetLeft: 0, offsetParent: null, classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    setAttribute() {}, addEventListener: (k, f) => { (heard[k] ??= []).push(f); }, focus() {}, remove() {}, appendChild: x => { if (x.id) byId.set(x.id, x); }, contains: x => x === e, closest: () => null, querySelector: () => null,
    getClientRects: () => (e.hidden ? [] : [1]), getBoundingClientRect: () => ({ left: 150, right: 370, top: 500, bottom: 544, width: 220, height: 44 }),
    click: () => { if (e.dataset.act === 'state-reread') FS.holdings = [...FS.holdings]; else for (const f of heard.click ?? []) f({ target: e, isTrusted: true, preventDefault() {}, stopPropagation() {} }); }, ...own }; return e; };
  const parts = { '#bell-pill': make({ offsetWidth: 90, offsetLeft: 189 }), '#topbar .strip-r': make({ getBoundingClientRect: () => ({ left: 283, right: 384, top: 6, bottom: 50, width: 101, height: 44 }) }) };
  const doc = { hidden: false, hasFocus: () => at.focus, head: make(), body: make(), createElement: () => make(), getElementById: () => null, querySelectorAll: () => [], addEventListener: listen,
    querySelector: s => (s === '#bell-pill' && !at.dial ? null : parts[s]) ?? (s === '#demo-result' && at.result ? make() : null) ?? (s === '#demo-rel-btn.placed' && at.pill ? make({ getBoundingClientRect: () => at.pill }) : null) ?? (s === '#attn-pill' && says() ? make({ dataset: { key: says(), next: 'guide', act: 'ob-go' }, querySelector: () => ({ textContent: says() }) }) : null),
    elementFromPoint: () => (at.card ? { closest: s => (s === '#hand-pop' ? {} : null) } : null), elementsFromPoint: (x, y) => [...(y >= 500 && y <= 544 ? [byId.get('nb-skip')] : []), ...((typeof at.over === 'function' ? at.over(x, y) : at.over) ?? []), { id: 'frontier-map' }],
    defaultView: { innerWidth: 390, innerHeight: 844, addEventListener: listen, getComputedStyle: () => ({ translate: 'none' }) } };
  const put = (k, v) => { had[k] = globalThis[k]; globalThis[k] = v; }, now = Date.now;
  put('setInterval', (f, ms) => { every.push([f, ms]); return 0; }); put('setTimeout', (f, ms = 0) => { setImmediate(() => { time += ms; wall += ms; f(); }); return 0; }); Date.now = () => time;
  put('__wyllsDemo', { world: async () => live, skip: ms => { wall += ms; live.clock(); }, get online() { return at.room; }, save: () => ({ key: 'k', world: 'w' }), inputs: () => at.inputs }); put('__wyllsNext', undefined);
  const beat = () => new Promise(r => setImmediate(r)), T = () => live.turn() - live.goal().posted;
  let hooks;
  const self = { at, doc, FS, live, T, golden: () => byId.get('war-next'), skip: () => byId.get('nb-skip'), said: () => byId.get('nb-said'), css: () => byId.get('war-next-style').textContent, on: () => hooks.on(), hooks: () => hooks,
    async look() { await hooks.poll(); every.find(x => x[1] === 250)[0](); await beat(); return !byId.get('nb-skip').hidden; },
    hear: (k, e = {}) => { for (const f of heardBy[k] ?? []) f({ isTrusted: true, ...e }); }, down: (on, x = {}) => self.hear('pointerdown', { target: on, ...x }),
    key(on, x = {}) { let no = false; const was = hooks.on().going; self.hear('keydown', { key: 'Enter', repeat: false, target: on, preventDefault: () => { no = true; }, stopPropagation() {}, ...x }); if (!no && (x.key ?? 'Enter') === 'Enter') on.click?.(); if (!was && hooks.on().going) begun = T(); }, later(ms) { time += ms; }, async rest() { for (let k = 0; k < 2_000 && hooks.on().going; k++) await beat(); assert.equal(hooks.on().going, false, 'the run is over'); return T(); },
    async press(on, ms = 1_000) { self.later(ms); self.down(on); await self.rest(); on.click(); begun = T(); return hooks.on().going; }, async turns(n) { for (let k = 0; k < 2_000 && hooks.on().going && T() < begun + n; k++) await beat(); assert.equal(T(), begun + n); },
    async done() { self.down(doc.body); await beat(); await beat(); await beat(); Date.now = now; for (const [k, v] of Object.entries(had)) if (v === undefined) delete globalThis[k]; else globalThis[k] = v; } };
  hooks = startNextButton(doc, { lang: () => 'ja', FS, items: () => [] });
  for (let k = 0; k < 40 && !Number.isInteger(live.goal().posted); k++) { wall += 1_000; live.clock(); } assert.equal(T(), 0);
  await self.look();
  return self;
}

test('the "»" comes with the first order that the world takes: founding the village, its plot and a seat lent out are none', () => {
  const start = ['Join', 'SetSession', 'PlaceHome', 'PlotChoose', 'Seat:hold', 'Seat:release'].map(name => ({ name, ok: true }));
  assert.equal(begun(undefined), false); assert.equal(begun(start), false); assert.equal(begun([...start, { name: 'Build', ok: false }]), false, 'one that was refused');
  for (const name of ['Build', 'Train', 'Depart', 'Pact:answer', 'ResearchPledge']) assert.equal(begun([...start, { name, ok: true }]), true, name);
  // (these are the names the world writes)
  const said = ['liveworld', 'pactworld'].map(f => readFileSync(new URL(`../screens/${f}.mjs`, import.meta.url), 'utf8')).join('\n'); for (const { name } of start) assert.ok(said.includes(name.startsWith('Seat:') ? '`Seat:${' : `'${name}'`), name);
});

test('in the page: the "»" stands there whatever the golden button suggests; not before the first order, in a room, under a card or a notice, nor while a march is being written', async () => {
  const p = await onPage();
  try {
    assert.deepEqual([p.golden().dataset.nbKind, p.on().offered, p.on().beside], ['guide', false, true]);
    assert.match(p.skip().innerHTML, />早送り</); assert.equal(p.skip().title, '早送り：次の出来事まで進む'); assert.deepEqual([p.skip().style.left, p.skip().style.top], ['286px', '60px']);
    for (const [why, on, off] of [['a room', () => { p.at.room = {}; }, () => { p.at.room = null; }], ['a notice lies there', () => { p.at.over = [{ id: 'war-news' }]; }, () => { p.at.over = null; }],
      ['a march is being written', () => { p.FS.compose = { host: { id: 7 } }; }, () => { p.FS.compose = null; }],
      ['nothing ordered yet', () => { p.live.orders[0].name = 'PlaceHome'; }, () => { p.live.orders[0].name = 'Build'; }], ['the result is told', () => { p.at.result = true; }, () => { p.at.result = false; }], ['no dial (a page that hides it)', () => { p.at.dial = false; }, () => { p.at.dial = true; }]]) { on(); assert.equal(await p.look(), false, why); off(); assert.equal(await p.look(), true, `${why}: no more`); }
    // (the load cover is looked through: the "»" does not pop in once that lifts; what lies under the cover still counts)
    const cover = { id: 'demo-cover', closest: s => (s === '#demo-cover' ? cover : null) };
    p.at.over = [cover]; assert.equal(await p.look(), true, 'under the load cover'); p.at.over = [cover, { id: 'war-news' }]; assert.equal(await p.look(), false, 'a notice under the load cover');
  } finally { await p.done(); }
});

test('in the page: a press begins it, the next one ends it on the turn it has reached and begins nothing; so does a press elsewhere; the line says why it stopped', async () => {
  const p = await onPage(), { live } = p, orders = live.orders.length;
  try {
    assert.equal(await p.press(p.skip()), true); assert.match(p.skip().innerHTML, />止める</); assert.equal(p.skip().title, '止める：進めています（あと6ターン）'); assert.equal(p.said().textContent, '押すと止まります');
    await p.turns(2); assert.equal(await p.press(p.skip()), false, 'the second press'); assert.equal(p.T(), 2); assert.equal(p.said().textContent, '', 'stopped by hand: no line'); assert.match(p.skip().innerHTML, />早送り</);
    assert.equal(await p.press(p.skip()), true); await p.turns(1); p.down({}); assert.equal(await p.rest(), 3, 'a press elsewhere'); assert.equal(await p.press(p.skip()), true, 'and the one after it begins again');
    // (behind a card the golden button is gone: the line then stands under the "»")
    p.at.card = true; await p.rest(); await p.look();
    assert.equal(p.golden().hidden, true); assert.equal(p.said().textContent, '6ターン後：ここで一度止まります'); assert.equal(p.said().style.maxWidth, '200px'); assert.equal(p.T(), 9);
    assert.equal(live.orders.length, orders, 'no order was given');
  } finally { await p.done(); }
});

test('in the page: a press that comes just as a run has ended by itself begins no other, however late the page hears it; and a double press is one press', async () => {
  // (2026-12-30, a newcomer's match on the page: 7 of 17 presses meant to stop a run came a moment after it had stopped for an event of its own, and up to six turns went by)
  const p = await onPage(), six = '6ターン後：ここで一度止まります';
  try {
    assert.equal(await p.press(p.skip()), true); assert.equal(await p.rest(), 6); assert.equal(await p.press(p.skip(), 200), false, 'meant to stop the run that is over'); assert.deepEqual([p.T(), p.said().textContent], [6, six], 'and the line stays');
    // (a slow phone: pressed 100 ms after the end, heard 700 ms after it)
    assert.equal(await p.press(p.skip()), true); assert.equal(await p.rest(), 12); p.later(700); p.down(p.skip(), { timeStamp: performance.now() - 600 }); p.skip().click(); assert.deepEqual([p.on().going, p.T()], [false, 12]);
    p.later(1_000); p.down(p.skip(), { timeStamp: -1e9 }); p.skip().click(); assert.equal(p.on().going, true, 'a clock of the press that is far off does not silence the button'); assert.equal(await p.rest(), 18);
    // (a double press: its second half neither stops the run nor begins another; one somewhere else stops it at once)
    assert.equal(await p.press(p.skip()), true, 'half a second on, it is a press of its own'); p.later(150); p.down(p.skip()); p.skip().click(); assert.equal(p.on().going, true); assert.equal(await p.rest(), 24);
    assert.equal(await p.press(p.skip()), true); p.later(150); p.down({}); assert.ok(await p.rest() <= 25, 'a press elsewhere');
    // (in the middle of a run a press is heard at any moment, also just as the button has been drawn for the next turn)
    const from = p.T(); assert.equal(await p.press(p.skip()), true); while (!p.skip().title.includes('あと4')) await new Promise(r => setImmediate(r)); assert.equal(await p.press(p.skip(), 0), false); assert.equal(p.T(), from + 2);
    // (the same on the golden button: what it suggests once the run is over is not pressed by it — a press there puts the line away)
    assert.equal(await p.press(p.skip()), true); await p.rest(); await p.press(p.golden(), 200); assert.ok(p.on().said, 'not heard'); await p.press(p.golden()); assert.equal(p.on().said, null, 'a second later it is');
  } finally { await p.done(); }
});

test('in the page: a key held down is one press: it begins one run and lets it go on to its end, or ends one and begins none', async () => {
  // (a keyboard says Enter again, 30 times a second, for as long as it is held, and every one of them pressed the button: 0.7 s of it ended the run after one turn, 3 s began three runs)
  const p = await onPage(); let runs = 0, going = false; const count = () => { const on = p.on().going; if (on && !going) runs++; going = on; };
  /** Held for so long (`ms` of the page's time). → how many runs that began. */
  const hold = async (on, ms, key = 'Enter') => { runs = 0; going = p.on().going; p.later(1_000); p.key(on, { key }); count(); for (const t0 = Date.now(); Date.now() - t0 < ms;) { p.later(33); await new Promise(r => setImmediate(r)); p.key(on, { key, repeat: true }); count(); } return runs; };
  try {
    p.at.says = null; p.live.advice = null; await p.look(); assert.equal(p.on().offered, true, 'nothing to order: the golden button goes on too');
    for (const on of [p.golden(), p.skip()]) {
      const from = p.T(); assert.equal(await hold(on, 12_000), 1, 'one run'); assert.equal(p.on().going, false); assert.equal(p.T() - from, p.on().said.turns, 'and no turn after its end');
      assert.equal(await hold(on, 700), 1); assert.equal(p.on().going, true, 'let go after a moment: it goes on'); await p.turns(1);
      const T = p.T(); assert.equal(await hold(on, 3_000), 0, 'pressed to end it: none begins'); assert.equal(p.on().going, false); assert.ok(p.T() <= T + 1); await p.look();
    }
    // (Space presses as it is let go)
    p.later(1_000); p.key(p.skip()); await p.turns(1); assert.equal(await hold(p.skip(), 2_000, ' '), 0); p.skip().click(); assert.equal(p.on().going, false, 'held to end it, and let go'); await hold(p.skip(), 2_000, ' '); p.skip().click(); assert.equal(p.on().going, true, 'and held to begin one'); await p.rest();
    // (any other key ends it, as ever)
    p.later(1_000); p.key(p.skip()); await p.turns(1); p.key(p.doc.body, { key: 'ArrowLeft' }); await p.rest(); assert.ok(p.on().said === null || p.on().said.turns < MOST_TURNS);
  } finally { await p.done(); }
});

test('in the page: the line lies over "Relations" only where it has no free place: over the button (and over "Relations", where that stands above it), else under the "»"; and it keeps its place while it is read', async () => {
  // (the golden button and the "»" stand at 150-370, 500-544 of 390 x 844 here, the line is 44 x 44)
  const p = await onPage(), at = () => { const s = p.said().style; return [s.right, s.bottom, s.maxWidth]; }, box = (left, right, top, bottom) => ({ left, right, top, bottom, width: right - left, height: bottom - top }), note = [{ id: 'war-news' }];
  const beside = ['246px', '300px', '136px'], over = ['20px', '350px', '320px'], below = ['40px', '250px', '200px'], look = async (pill, on = null) => { p.at.pill = pill; p.at.over = on; await p.look(); return at(); }, row = box(8, 142, 506, 538);
  /** A run begun anew: another text stands there. */
  const anew = async () => { p.at.pill = p.at.over = null; await p.look(); if (p.on().going) await p.rest(); await p.look(); assert.equal(await p.press(p.skip()), true); };
  try {
    p.at.says = null; p.live.advice = null; await anew(); await p.look(); assert.equal(p.said().textContent, '押すと止まります'); assert.deepEqual(at(), beside); assert.deepEqual(await look(box(8, 142, 460, 492)), beside, 'it stands above that row'); assert.deepEqual(await look(box(145, 389, 506, 538)), beside, 'or to its right');
    assert.deepEqual(await look(row), over, 'a phone: "Relations" stands to the left of the button');
    assert.deepEqual(await look(row, (x, y) => (y < 500 ? note : [])), below, 'a notice lies over the button'); assert.deepEqual(await look(row), below, 'and goes: the line stays where it is'); assert.deepEqual(await look(null), below);
    assert.deepEqual(await look(row, (x, y) => (y < 544 ? [] : note)), over, 'only for something that comes there'); assert.deepEqual(await look(row, note), beside, 'no free place at all: as ever'); assert.deepEqual(await look(row, [{ id: '', closest: s => (s.includes('#demo-castles') ? {} : null) }]), over, 'a castle\'s mark is the map');
    p.down({}); await p.rest(); await p.look(); assert.equal(p.said().textContent, ''); p.at.pill = null; await p.press(p.skip()); assert.deepEqual(await look(null), beside, 'stopped by hand and begun again: the same words, but a new line'); await look(row);
    await anew(); assert.deepEqual(await look(box(8, 142, 480, 512)), ['20px', '370px', '320px'], 'partly above it: over both');
    await anew(); assert.deepEqual(await look(null), beside, 'without "Relations": beside the button'); assert.equal(p.said().style.pointerEvents, undefined); assert.match(p.css(), /#nb-said\{[^}]*pointer-events:none/, 'and a press goes through the line');
  } finally { await p.done(); }
});

test('in the page: the "»" goes on past a suggestion left alone also while the page\'s own line flickers at every turn', async () => {
  const p = await onPage(); let turn = null, since = 0;
  try {
    p.at.says = () => { const t = p.live.turn(); if (t !== turn) { turn = t; since = Date.now(); } return p.T() > 0 && Date.now() - since < 160 ? 'Check the army' : 'Choose where to go'; };
    await p.look(); assert.match(p.golden().innerHTML, /Choose where to go/);
    assert.equal(await p.press(p.skip()), true); assert.equal(await p.rest(), MOST_TURNS); await p.look();
    assert.equal(p.said().textContent, '6ターン後：ここで一度止まります'); assert.match(p.golden().innerHTML, /Choose where to go/);
  } finally { await p.done(); }
});

test('in the page: a suggestion the player went past stops no later run when it comes back, until they have pressed it', async () => {
  const p = await onPage();
  try {
    assert.equal(await p.press(p.skip()), true); await p.turns(1); p.down({}); await p.rest();
    p.at.says = null; await p.look(); assert.ok(!p.hooks().steps().some(s => s.kind === 'guide'));
    assert.equal(await p.press(p.skip()), true); await p.turns(1); p.at.says = 'Open the build list'; await p.turns(3); p.down({}); await p.rest();
    await p.look(); const i = p.hooks().steps().findIndex(s => s.kind === 'guide'); assert.ok(i >= 0); p.hooks().press(i);
    p.at.says = null; await p.look(); assert.equal(await p.press(p.skip()), true); await p.turns(1); p.at.says = 'Open the build list'; await p.rest();
    assert.deepEqual(kinds(p.on().said), ['step']); assert.equal(p.said().textContent, '1ターン後：次にやることができました', 'seen on the turn on which it is there again');
  } finally { await p.done(); }
});

// ------------------------------------------------------------------ words
test('every stop has its line in both languages, with the turns that passed; no word the page does not use', () => {
  const EN = /\bbell \d|\bsecret|beacon|\bsettle[ds]?\b|settlement|\bseed\b|site ticket|keeper|lamport/i, JA = /第[\d,]+鐘|秘密|ビーコン|精算|乱数|入植希望|キーパー|ランポート|区画|M1/;
  assert.deepEqual(Object.keys(EVENT_TEXT.en).sort(), Object.keys(EVENT_TEXT.ja).sort());
  const name = n => ['Aster', 'Borealis'][n], NAMED = ['betrayed', 'changed', 'inbound', 'onmarker', 'announced', 'check', 'offer', 'answer', 'ended'];   // (these always come with a nation)
  for (const l of ['en', 'ja']) for (const kind of WHY) for (const x of [{ lost: true, yes: true, mine: true, what: 'ally' }, { lost: false, yes: false, mine: false, what: 'truce' }]) for (const nation of [1, null]) {
    if (nation === null && NAMED.includes(kind)) continue;
    const s = sayWhy([{ kind, nation, ...x }], 3, l, { name });
    if (kind === 'result') { assert.equal(s, ''); continue; }   // (the result has a screen of its own)
    assert.ok(s.startsWith(l === 'ja' ? '3ターン後：' : '3 turns later: ') && s.length > 12, `${l} ${kind}: ${s}`);
    assert.doesNotMatch(s, l === 'ja' ? JA : EN); assert.doesNotMatch(s, /undefined|\[object|NaN|null/);
    if (l === 'ja') assert.doesNotMatch(s.replace('Borealis', ''), /[A-Za-z]/, s); else assert.doesNotMatch(s, /[^\x20-\x7e]/, s);
  }
  assert.equal(sayWhy([{ kind: 'inbound', nation: 1 }, { kind: 'built' }, { kind: 'step' }], 1, 'ja', { name }), '1ターン後：Borealisの軍が城へ向かっています（ほか1）');
  assert.equal(sayWhy([{ kind: 'inbound', nation: 1 }, { kind: 'built' }], 2, 'en', { name }), '2 turns later: Borealis marches on your castle (+1)');
  assert.equal(sayWhy([{ kind: 'arrived' }, { kind: 'step' }], 1, 'en'), '1 turn later: your host has arrived', 'what the button itself says is not one more');
  assert.equal(sayWhy([], 3, 'ja'), '');
  assert.deepEqual([sayWhy([{ kind: 'marker' }], 2, 'ja', { name }), sayWhy([{ kind: 'marker' }], 2, 'en', { name })], ['2ターン後：未踏の印を失いました', '2 turns later: you lost the marker']);
  assert.deepEqual([sayWhy([{ kind: 'onmarker', nation: 1 }], 2, 'ja', { name }), sayWhy([{ kind: 'onmarker', nation: 1 }], 2, 'en', { name })], ['2ターン後：Borealisの軍が未踏の印へ向かっています', '2 turns later: Borealis marches on your marker']);
  // (six turns without a stop are not six turns without anything: a council may have met, the castles or the marker may have begun to count. It says that it stops, and nothing of what there was)
  assert.deepEqual([sayWhy([{ kind: 'most' }], 6, 'ja'), sayWhy([{ kind: 'most' }], 6, 'en')], ['6ターン後：ここで一度止まります', '6 turns later: stopping here']);
  assert.deepEqual([EVENT_TEXT.ja.skip, EVENT_TEXT.ja.halt, EVENT_TEXT.en.skip, EVENT_TEXT.en.halt], ['早送り', '止める', 'Skip', 'Stop']);
  for (const l of ['en', 'ja']) for (const what of ['road', 'march', 'build', 'train', 'guard']) for (const k of [1, 4]) assert.doesNotMatch(EVENT_TEXT[l].wait(what, k), /undefined|NaN|1 turns|4 turn\b/, `${l} ${what}`);
});

// ------------------------------------------------------------------ sound, a reload, two tabs
test('the bells of the turns it passes are kept back, and the last one rings once; every other sound plays', () => {
  const rung = [], audio = { play: (n, o) => { rung.push([n, o]); return true; } }, own = audio.play, hush = createHush(() => audio);
  audio.play('bell', 1); hush(true); hush(true);
  assert.equal(audio.play('bell', 2), false); audio.play('tap', 0); audio.play('bell', 3);
  assert.deepEqual(rung, [['bell', 1], ['tap', 0]]);
  hush(false); hush(false);
  assert.deepEqual(rung, [['bell', 1], ['tap', 0], ['bell', 3]]);
  assert.equal(audio.play, own, 'the player of sounds is as it was');
  hush(true); hush(false); assert.equal(rung.length, 3, 'no bell, none rung');
  createHush(() => undefined)(true);   // (a page without sound)
});

/** A page that saves: its world on the save's own clock, its player joined by an order that the save keeps. */
async function saving(storage, now, from = null) {
  const clock = createClock(now), inner = await fresh(7300, clock.wall);
  const live = { ...inner, relay: async (m, p, b) => (p === '/gw/t/join' ? { status: 200, body: { ok: inner.testPlay.join(2, GP.PAGE_HOMES[2]).ok } } : inner.relay(m, p, b)) };
  if (from) await replay(live, from, clock);
  const saver = createRecorder({ storage, worldId: 'w', clock, from, game: 'g', now, later: () => {} }), demo = { skip: clock.skip };
  if (!from) { saver.seen(live); clock.skip(4_000); live.clock(); await saver.post('POST', '/gw/t/join', '{}', () => live.relay('POST', '/gw/t/join', {})); }
  return { live: inner, clock, saver, demo, on(turns) { for (let k = 0; k < turns; k++) { demo.skip(restOf(lookOf(inner))); inner.clock(); saver.tick(inner.turn()); } } };
}
const bag = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); } }; };

test('a reload in the middle goes on from the turn the clock had got to, in the same world', async () => {
  const storage = bag(), a = await saving(storage, () => 5_000);
  a.on(9); a.saver.write();
  const s = readSave(storage, 'w'); assert.equal(s.status, 'resume');
  const b = await saving(storage, () => 9_000_000, s.save);
  assert.equal(b.live.turn(), a.live.turn()); assert.equal(text(b.live.goal()), text(a.live.goal()));
  a.on(6); b.on(6);
  assert.equal(text(b.live.goal()), text(a.live.goal()), 'and on from there');
});

test('two tabs: the one that is come back to goes on to where the other has got; another game, or other orders, are not its affair', async () => {
  const storage = bag(), a = await saving(storage, () => 5_000);
  a.saver.write();
  const b = await saving(storage, () => 5_000, readSave(storage, 'w').save);
  a.on(5); a.saver.write();
  const s = readSave(storage, 'w').save, at = { world: 'w', at: s.savedAt }, ahead = aheadOf(s, b.live, b.saver.events, at);
  assert.ok(ahead > 4 * TURN, `${ahead}`);
  b.demo.skip(ahead); assert.equal(b.live.turn(), a.live.turn()); assert.ok(Math.abs(aheadOf(s, b.live, b.saver.events, at)) <= 1, 'there already');
  assert.equal(aheadOf(s, b.live, b.saver.events, { ...at, world: 'x' }), null);
  assert.equal(aheadOf({ ...s, events: s.events.slice(0, 1) }, b.live, b.saver.events, at), null);
  assert.equal(aheadOf({ ...s, events: s.events.map((e, i) => (i ? { ...e, w: e.w + 1 } : e)) }, b.live, b.saver.events, at), null, 'as many orders, but not the same');
  assert.equal(aheadOf(null, b.live, b.saver.events, at), null);
});

test('in the page: a War gone on in another tab is caught up with as the player comes back to this one, however the browser says so; not in the back, not in a room', async () => {
  const p = await onPage(), { live } = p, seen = { k: 'seen', w: 0 }; let to = 0;
  /** The other tab has written the War down, `turns` ahead of this page. */
  const wrote = (turns, x = {}) => { to = live.now() + turns * 600; p.hear('storage', { key: 'k', newValue: JSON.stringify({ world: 'w', w: ((to - live.startAt) / live.rate) * 1_000, savedAt: Date.now(), events: [seen], ...x }) }); };
  const left = async () => { for (let k = 0; k < 20; k++) await new Promise(r => setImmediate(r)); return Math.round((to - live.now()) / 600) + 0; };   // (how many turns the other is ahead now)
  try {
    p.at.inputs = [seen]; p.at.focus = false;
    for (const back of ['focus', 'pageshow', 'visibilitychange']) {
      wrote(3); assert.equal(await left(), 3, 'the other tab is in front: this one stays where it is'); const T = p.T(), held = p.FS.holdings;
      p.hear(back); assert.equal(await left(), 0, `${back}: it goes on to where the other has got`); assert.ok(p.T() - T >= 3); assert.notEqual(p.FS.holdings, held, 'and the page reads the world anew'); p.hear(back); assert.equal(await left(), 0, 'once');
    }
    wrote(2); p.doc.hidden = true; p.hear('visibilitychange'); assert.equal(await left(), 2, 'gone to the back'); p.doc.hidden = false; p.at.room = { seat: 1 }; p.hear('focus'); assert.equal(await left(), 2, 'a room keeps its own time'); p.at.room = null; p.hear('focus'); assert.equal(await left(), 0);
    wrote(4, { world: 'x' }); p.hear('focus'); assert.equal(await left(), 4, 'another game'); p.at.focus = true; wrote(2); assert.equal(await left(), 0, 'two windows side by side: the one in front at once');
  } finally { await p.done(); }
});
