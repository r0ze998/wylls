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
import { ON_STEP, OPEN_DO, buttonHtml, nextSteps } from '../demo/src/nextbtn.mjs';
import { EVENT_TEXT, MOST_TURNS, WHY, aheadOf, createHush, createRun, lookOf, mayGoOn, restOf, sayWhy, whyStop } from '../demo/src/nextevent.mjs';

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
  for (const kind of ['result', 'castle', 'changed', 'inbound', 'battle', 'announced', 'check', 'voted', 'offer', 'answer', 'arrived', 'marched', 'tech', 'built', 'ready']) assert.ok(met.get(kind) > 0, `${kind} is met: ${JSON.stringify(Object.fromEntries(met))}`);
  assert.ok(quiet > 0, 'and there are turns that bring nothing');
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
  for (const s of [was, now]) { Object.assign(s.g, { inbound: [], stood: [], routs: [], result: null }); s.g.pact.offers = []; s.g.pact.exileVote = null; Object.assign(s.me, { marches: [], queue: [], hosts: [] }); }
  now.turn = was.turn + 1;
  change(was, now, now.g.player);
  return whyStop(was, now, x).map(y => (y.kind === 'castle' ? `${y.kind} ${y.lost ? 'lost' : 'taken'}` : Number.isInteger(y.nation) ? `${y.kind} ${y.nation}` : y.kind));
}
const HOST = { id: '7', state: 1, pending: false, readyBell: 0 }, first = (id, kind = 'village', sub = null) => ({ first: { id, kind, sub } });
for (const [what, want, change, x] of [
  ['nothing', []],
  ['the match is over', ['result'], (a, b) => { b.g.result = { bell: b.turn }; b.g.castles[2].holder = 4; }],
  ['a castle of the player is taken', ['castle lost'], (a, b, me) => { b.g.castles[me].holder = 4; }],
  ['the player takes one', ['castle taken'], (a, b, me) => { b.g.castles[4].holder = me; }],
  ['a rival takes one from a rival', ['changed 5'], (a, b) => { b.g.castles[4].holder = 5; }],
  ['a castle nobody holds any more', [], (a, b) => { b.g.castles[4].holder = null; }],
  ['a rival army sets out for the player\'s castle', ['inbound 3'], (a, b) => { b.g.inbound = [{ host: '9', nation: 3 }]; }],
  ['… and is still on its way', [], (a, b) => { a.g.inbound = [{ host: '9', nation: 3 }]; b.g.inbound = [{ host: '9', nation: 3 }]; }],
  ['… and one more comes', ['inbound 4'], (a, b) => { a.g.inbound = [{ host: '9', nation: 3 }]; b.g.inbound = [{ host: '9', nation: 3 }, { host: '11', nation: 4 }]; }],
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
  const at = { t: () => t, turn, into: () => secs % 600, pass: x => { secs += x; }, log, live };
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
  assert.deepEqual(q.log.drawn.filter(z => z[0]).map(z => z[1]), [2, 1]);
  assert.deepEqual(kinds(await page({ news: { 11: 'result' } }).run.go()), ['result']);
});

test('what the page draws a little later than it reads still stops it on the same turn', async () => {
  const p = page({ list: (t, ms) => [t === 12 && ms > 800 ? { id: 'path:science:sci', kind: 'path' } : { id: 'wait:march', kind: 'watch' }] }), x = await p.run.go();
  assert.deepEqual([kinds(x), x.turns], [['step'], 2]);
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

// ------------------------------------------------------------------ when it is offered
test('it is offered with nothing to order, in a match under way, alone, with the clock running; not in a room, nor beside somebody\'s own AI', () => {
  const g = { posted: 3, result: null }, demo = { skip() {} }, wait = { kind: 'watch' };
  assert.equal(mayGoOn({ g, first: wait, demo }), true);
  for (const [why, x] of Object.entries({ 'something to order': { first: { kind: 'village' } }, 'no list yet': { first: null }, 'a room': { demo: { skip() {}, online: { seat: 1 } } }, 'no clock to move (World 3 and 4)': { demo: null }, 'before the first village': { g: { posted: null, result: null } },
    'the match is over': { g: { posted: 3, result: { bell: 60 } } }, 'the clock stands': { paused: true }, 'a seat lent to an outside AI': { orders: [{ name: 'Seat:hold', ok: true }] } })) assert.equal(mayGoOn({ g, first: wait, demo, ...x }), false, why);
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

// ------------------------------------------------------------------ words
test('every stop has its line in both languages, with the turns that passed; no word the page does not use', () => {
  const EN = /\bbell \d|\bsecret|beacon|\bsettle[ds]?\b|settlement|\bseed\b|site ticket|keeper|lamport/i, JA = /第[\d,]+鐘|秘密|ビーコン|精算|乱数|入植希望|キーパー|ランポート|区画|M1/;
  assert.deepEqual(Object.keys(EVENT_TEXT.en).sort(), Object.keys(EVENT_TEXT.ja).sort());
  const name = n => ['Aster', 'Borealis'][n], NAMED = ['betrayed', 'changed', 'inbound', 'announced', 'check', 'offer', 'answer', 'ended'];   // (these always come with a nation)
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
