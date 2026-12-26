// WHEN A BUILDING ORDERED NOW IS DONE (lane 6, playtest problem 7 of 2026-12-26).
//
// The village's build queue is serial. The card and the fan said only a building's own length: a Library read "2 turns" and
// was done 8 to 17 turns later, behind the others. Now the time is the one until it is done. This test reads the card and
// the fan from the demo world's own record of the village and then plays on until the world has built it.
// Keyless: the keyless viewer, no server, no browser.
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../screens/world.mjs';
import { createHeadlessMatch } from '../mcp/headless-match.mjs';
import { decode } from '../../permutation-server/web/frontier/fcodec.mjs';
import { encodeAccount } from '../../permutation-server/web/sdk/frontier/codec.mjs';
import * as C from '../../permutation-server/web/frontier/clock.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as holdingScreen from '../../permutation-server/web/frontier/screens/holding.mjs';
import * as hand from '../../permutation-server/web/frontier/hud/hand.mjs';
import { snapshot, diffFeed } from '../../permutation-server/web/frontier/hud/feed.mjs';

const flat = x => [x].flat(Infinity).map(String).join('');
const plain = m => flat(m).replace(/<[^>]*>/g, '').replace(/[\u2060]/g, '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
const LIBRARY = 5, WAIT = { ja: '時間は、先の建設が終わるのを待つ分も入れています。', en: 'Times include the wait for what is already being built.' };
afterEach(() => { setLang('ja'); C.setTurnTerms(() => false); C.setWarLeft(() => null); });
const war = left => { C.setTurnTerms(() => true); C.setWarLeft(() => left); };

const SEASON = { genesisTs: 0n, programVersion: 3 };
/** The page's state around one village record, as far as the card and the fan read it. */
function pageOf(holding, now, x = {}) {
  const province = decode('Province', encodeAccount('Province', { SEASON_ID: 1n, P: holding.p, Q: holding.q, RESOLVED_NEXT: 1, SITE_COUNT: 1, SITES: Uint8Array.of(30, ...new Array(11).fill(0)), PASSABLE_MASK: (1n << 61n) - 1n, SITE_MIRROR: Array.from({ length: 12 }, () => ({ STATE: 0 })), ENTRIES: [] }), { seasonId: 1 });
  return { mode: 'play', tab: 'holding', season: SEASON, nowBell: Math.floor(now / 600), chain: { now: () => now }, citizen: { faction: holding.faction, vigilStartMin: 0, exploresFloorLeft: 3 }, land: { stage: 'final' }, holdings: [holding],
    provinces: new Map([[`${holding.p},${holding.q}`, { province }]]), view: { fog: true }, ui: { dismissed: ['onboarding'] }, marches: [], chronicle: [], incoming: [], feed: [], selected: { kind: 'tile', p: holding.p, q: holding.q, idx: holding.tile }, hand: { pop: 'build' }, ...x };
}
/** The card open over the bar, as text. */
const popOf = FS => flat(hand.renderPop(FS, hand.handModel(FS)));
/** What the card says of building `item`: `{time, line}` (`line`: the sentence about the wait, null when not said). */
function cardSays(FS, item) {
  const h = flat(holdingScreen.render(FS)), rows = [...h.matchAll(/<li class="build-row[^"]*">([\s\S]*?)<\/li>/g)].map(m => m[1]), row = rows.find(r => r.includes(`data-act="build" data-item="${item}"`));
  assert.ok(row, `the card has a row for ${item}`);
  return { time: plain(/<span class="br-meta">([\s\S]*?) · /.exec(row)[1]), line: /data-build-wait>([^<]*)</.exec(h)?.[1] ?? null };
}
/** The same of the build fan over the village: `{time, said, line}` (`said`: the button's spoken words). */
function fanSays(FS, item) {
  const h = popOf(FS), tok = [...h.matchAll(/<button type="button" class="fan-tok[\s\S]*?<\/button>/g)].map(m => m[0]).find(r => r.includes(`data-item="${item}"`));
  assert.ok(tok, `the fan has ${item}`);
  return { time: plain(/<span class="fan-time">([\s\S]*?)<\/span>/.exec(tok)[1]), said: /aria-label="([^"]*)"/.exec(tok)[1], line: /data-build-wait>([^<]*)</.exec(h)?.[1] ?? null };
}

test('in the demo world: the turns the card and the fan say are the turns the world takes', async () => {
  war(75);
  const { live, port } = await createHeadlessMatch({ seed: 1, nation: 0 }), wallet = (await W.viewer({ keyless: true })).wallet;
  let seq = 0;
  const step = async (orders = []) => { const r = await port.submit({ requestId: `lane6-buildtime-${String(++seq).padStart(6, '0')}`, turn: port.state().match.turn, orders, commit: true }); assert.deepEqual(r.refused ?? [], [], JSON.stringify(r.refused)); };
  const record = () => decode('Holding', Buffer.from(live.herald(`/h/me/${wallet}`, new URL('http://x/')).body.holdings[0].bytes_b64, 'base64'));
  const page = () => pageOf(record(), live.now());
  const own = cardSays(page(), LIBRARY), first = fanSays(page(), LIBRARY);
  assert.deepEqual([own.line, first.line], [null, null], 'nothing under way: a building\'s own length, no word about a wait');
  // every building says "1 turn" in a new village, and only the first one keeps it: both places say so, with the turns of the next
  const once = h => /data-build-first>([^<]*)</.exec(h)?.[1] ?? null, both = FS => [once(flat(holdingScreen.render(FS))), once(popOf(FS))];
  assert.match(own.time, /^1 ターン /);
  const said = both(page()), later = Number(/^1 ターンで建つのは、初めての1つだけです。次からは(\d+) ターン以上かかります。$/.exec(said[0] ?? '')?.[1]);
  assert.ok(later > 1, JSON.stringify(said));
  assert.equal(said[1], said[0], 'the fan says the same');
  setLang('en');
  assert.deepEqual(both(page()), Array(2).fill(`Only your first building is done in 1 turn. After that, each takes ${later} turns or more.`));
  setLang('ja');
  assert.match(own.time, /^\d+ ターン/);
  assert.doesNotMatch(own.time, /後/);
  // the first building of the village is done at once; the next ones fill the queue
  const done = () => Math.max(0, ...live.testPlay.kernel().queue.filter(q => q && Number(q.doneAt) > 0).map(q => Number(q.doneAt))) - live.now(), t1 = live.now();
  await step([{ kind: 'build', item: 0 }]);
  assert.ok(live.summary().me && done() + (live.now() - t1) <= 600, 'the first: within a turn');
  await step();
  assert.deepEqual(both(page()), [null, null], 'the first one was ordered: the sentence is over');
  const t2 = live.now();
  await step([{ kind: 'build', item: 1 }]);
  assert.equal(Math.ceil((done() + live.now() - t2) / 600), later, 'the second takes the turns that were said');
  const FS = page(), card = cardSays(FS, LIBRARY), fan = fanSays(FS, LIBRARY), n = Number(/^(\d+) ターン後$/.exec(card.time)?.[1]);
  assert.ok(n > 0, `the card says when it is done: ${card.time}`);
  assert.equal(fan.time, card.time, 'the fan says the same');
  assert.ok(fan.said.includes(`、${n} ターン後、`), fan.said);
  assert.deepEqual([card.line, fan.line], [WAIT.ja, WAIT.ja]);
  // what the world does with it
  const before = live.summary().turn, t0 = live.now(), queued = () => live.testPlay.kernel().queue.filter(q => q && Number(q.doneAt) > 0);
  await step([{ kind: 'build', item: LIBRARY }]);
  const last = Math.max(...queued().map(q => Number(q.doneAt)));
  assert.equal(Math.ceil((last - t0) / 600), n, `said ${n} turns; the world's own queue has it done ${last - t0} seconds later`);
  // …and that is when it is done: a harvest settles the village, and the queue is empty from that turn on
  while (queued().length) { assert.ok(live.summary().turn < before + 60, 'it is built some day'); await step([{ kind: 'harvest' }]); }
  assert.ok([n, n + 1].includes(live.summary().turn - before), `said ${n} turns, the world took ${live.summary().turn - before}`);
});

const village = (queue, x = {}) => decode('Holding', encodeAccount('Holding', { SEASON_ID: 1n, P: 2, Q: 0, SITE: 3, GEN: 1, TILE: 30, STATE: 2, FACTION: 0, TIER: 1, FINAL_TS: 0, RESERVE: [0, 0, 0, 0, 0, 0, 0, 0], QUEUE: queue,
  STORES: Array.from({ length: 8 }, () => ({ VALUE: 5_000_000n, RATE: 0n, CAP: 6_000_000n, T0: 0n })), ...x }), { seasonId: 1 });
const NOW = 60_000, under = (...turns) => turns.map(t => ({ DONE_AT: BigInt(NOW + 600 * t), KIND: 1, ARG: 1, DELTA: 10_000n }));

test('the words, in both languages: behind the queue, past the war\'s end, with a full queue, and outside turn terms', () => {
  war(40);
  const FS = pageOf(village(under(8)), NOW);
  const own = Number(/^(\d+) ターン$/.exec(cardSays(pageOf(village([]), NOW), LIBRARY).time)[1]);
  assert.equal(cardSays(FS, LIBRARY).time, `${8 + own} ターン後`);
  setLang('en');
  assert.deepEqual(cardSays(FS, LIBRARY), { time: `in ${8 + own} turns`, line: WAIT.en });
  assert.deepEqual([fanSays(FS, LIBRARY).time, fanSays(FS, LIBRARY).line], [`in ${8 + own} turns`, WAIT.en]);
  // the war ends before it would be done
  war(8);
  assert.equal(cardSays(FS, LIBRARY).time, 'after this war');
  setLang('ja');
  assert.deepEqual([cardSays(FS, LIBRARY).time, fanSays(FS, LIBRARY).time], ['この戦争のあと', 'この戦争のあと']);
  // the queue is full: the card and the fan give that one reason, and the times stay true
  war(60);
  const full = pageOf(village(under(4, 8, 12)), NOW);
  assert.deepEqual([cardSays(full, LIBRARY).line, fanSays(full, LIBRARY).line, cardSays(full, LIBRARY).time], [null, null, `${12 + own} ターン後`]);
  // a world without turns says hours, the same way
  C.setTurnTerms(() => false);
  assert.match(cardSays(FS, LIBRARY).time, /時間.*後$/);
});

test('a promotion waits in the same queue and says it too; one under way says what is left', () => {
  war(75);
  const promo = FS => plain(/<li class="build-row promo-row[^"]*">[\s\S]*?<span class="br-meta">([\s\S]*?)<\/span>\s*(?:<span class="br-short"|<button|<span class="stamp)/.exec(flat(holdingScreen.render(FS)))[1]).split(' · ')[0];
  // (a settlement: two places in its queue, and 36 turns to become a village)
  const small = queue => pageOf(village(queue, { TIER: 0 }), NOW), free = Number(/^(\d+) ターン$/.exec(promo(small([])))[1]);
  assert.equal(promo(small(under(8))), `${8 + free} ターン後`);
  assert.equal(promo(small([{ DONE_AT: BigInt(NOW + 600 * 5), KIND: 3, ARG: 0, DELTA: 0n }])), 'あと 5 ターン');
  const pop = plain(popOf({ ...small(under(8)), hand: { pop: 'promote' } }));
  assert.ok(pop.includes(`${8 + free} ターン後`), pop.slice(0, 200));
});

test('a finished building is told once, also when it has left the queue before the page\'s clock got there', () => {
  // (seen on the built demo page: the world settled the village and took the farm off the queue; the page read the village
  //  with its own clock still a moment before the farm's end, said nothing — and never knew of the farm again)
  const done = NOW + 600, at = (queue, now, x) => snapshot({ ...pageOf(village(queue, x), now), nowBell: Math.floor(now / 600) }, now);
  const told = (a, b) => diffFeed(a, b).filter(x => x.id.startsWith('bd:')).map(x => x.id), farm = under(1), id = [`bd:2,0,3,1,${done}`];
  const start = at(farm, NOW);
  assert.deepEqual(told(start, at(farm, done - 1)), [], 'still under way');
  assert.deepEqual(told(start, at(farm, done)), id, 'finished, still in the queue');
  assert.deepEqual(told(start, at([], done + 5)), id, 'finished and taken off');
  const behind = at([], done - 5);
  assert.deepEqual(told(start, behind), id, 'taken off, the page\'s clock five seconds behind');
  assert.deepEqual(told(behind, at([], done + 5)), [], 'told once');
  assert.deepEqual(told(at(farm, done), at([], done + 5)), [], 'told once');
  // two under way, one finished: only that one
  assert.deepEqual(told(at(under(1, 4), NOW), at(under(4), done - 5)), id);
  // the village is not the viewer's any more: nothing is said of its queue
  assert.deepEqual(told(start, { ...behind, holdings: new Map() }), []);
});
