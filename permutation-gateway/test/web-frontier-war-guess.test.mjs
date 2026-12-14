// WAR-MODE GUESS PIN + RESULT SCREEN (solo MVP PR 5, owner r0ze 2026-12-12 18:03 JST, wylls-solo-mvp-handoff.md §0-4 and
// §3 "PR 5"): the one-click guess pin and the war's result screen parts. Keyless: the sample world is made with the keyless
// viewer and signs nothing; the player joins through the world's own test instruction.
//   - the pin (demo/src/guesspin.mjs): the two schemes, one click → the next option, the list, the lock at T65, the save
//     section, the read-the-rulers score and the ally its +1 is for; GUESS_SCHEMES.identity turns the same UI into
//     ? / HUMAN / AI (Phase 1);
//   - the world's timelapse frames (screens/pactworld.mjs frames(), liveworld `war.frames()`): null until the match is over,
//     diffs that rebuild the land, the SAME frames for the same inputs — two worlds, a clock called at other steps, and a
//     save's replay;
//   - the result screen's models (demo/src/warresult.mjs): the reveal (the player first, the ally last, the persona no nation
//     was dealt, the truth beside the pins), the timeline (betrayals, castles, near / check, the result, in turn order).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { attachPacts } from '../screens/pactworld.mjs';
import { PERSONA_IDS } from '../screens/demopersona.mjs';
import { createClock, createRecorder, readSave, replay } from '../demo/src/save.mjs';
import * as GP from '../demo/src/guesspin.mjs';
import * as WR from '../demo/src/warresult.mjs';
import { tileHex, locate, ringOf } from '../../permutation-server/web/frontier/fgeo.mjs';

const TURN = 12;
/** A page-like war world (boot.mjs's options) on a hand-moved clock. */
async function world({ nation = 2, seed = undefined, wall = null } = {}) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: TURN, delay: 3, landMs: 400, wall: wall ?? (() => real), goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, smallStart: true,
    ...(seed !== undefined ? { seed } : {}), war: true, pacts: attachPacts });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000);
  assert.ok(live.testPlay.join(nation, null)?.ok);
  const T = () => { const g = live.goal(); return g.posted === null ? null : g.turn - g.posted; };
  return { live, step, T, end: (ms = TURN * 1000) => { while (!live.goal().result) step(ms); } };
}
const chips = (st, n, l = 'en') => GP.pinChipHtml(st, n, { name: `N${n}`, l });
const chipWord = html => html.replace(/<i[^>]*>.*?<\/i>/g, '').match(/>([^<]*)<\/button>$/)[1];

// ------------------------------------------------------------------ the pin (pure)
test('GUESS_SCHEMES: the persona scheme (solo: ? + the six personas, click order) and the identity scheme (Phase 1: ? / human / ai)', () => {
  assert.deepEqual([...GP.GUESS_SCHEMES.persona.options], ['?', 'oathkeeper', 'opportunist', 'backstabber', 'avenger', 'expander', 'mediator']);
  assert.deepEqual([...GP.GUESS_SCHEMES.persona.options.slice(1)], [...PERSONA_IDS]);
  assert.deepEqual([...GP.GUESS_SCHEMES.identity.options], ['?', 'human', 'ai']);
  assert.equal(GP.GUESS_SCHEMES.persona.id, 'persona');
  assert.equal(GP.GUESS_SCHEMES.identity.id, 'identity');
  assert.deepEqual(GP.createGuess(), { v: 1, scheme: 'persona', pins: {}, lockedAt: null, history: [] });
});

test('one click → the next option, round to "?" again; the list sets any option directly; "?" takes the pin off; every change is in the history', () => {
  let s = GP.createGuess();
  const seen = [];
  for (let k = 0; k < 7; k++) { s = GP.cyclePin(s, 3, 50 + k); seen.push(GP.pinOf(s, 3)); }
  assert.deepEqual(seen, ['oathkeeper', 'opportunist', 'backstabber', 'avenger', 'expander', 'mediator', '?']);
  assert.equal(Object.hasOwn(s.pins, 3), false, '"?" is no pin');
  s = GP.setPin(s, 1, 'expander', 60);
  assert.equal(GP.pinOf(s, 1), 'expander');
  assert.equal(GP.setPin(s, 1, 'nobody', 61), s, 'not an option: unchanged');
  assert.equal(GP.setPin(s, 7, 'avenger', 61), s, 'not a nation: unchanged');
  assert.equal(s.history.length, 8);
  assert.deepEqual(s.history.at(-1), { bell: 60, nation: 1, option: 'expander' });
  // (pure: the state before is not changed)
  const before = JSON.stringify(s); GP.cyclePin(s, 1, 62); assert.equal(JSON.stringify(s), before);
});

test('the lock: at T65 (DEMO_WAR pinLock) or the end; a locked pin does not move; the chip says it is locked', () => {
  const g = T => ({ war: { T, rules: { pinLock: 65 } }, posted: 40, turn: 40 + T, player: 2, result: null });
  assert.equal(GP.shouldLock(g(64)), false);
  assert.equal(GP.shouldLock(g(65)), true);
  assert.equal(GP.shouldLock({ ...g(30), result: { bell: 70 } }), true, 'a match over before T65 locks too');
  assert.equal(GP.shouldLock({ ...g(70), posted: null }), false, 'no match yet');
  assert.equal(GP.shouldLock({ posted: 1, turn: 80, result: null }), false, 'not a war');
  let s = GP.setPin(GP.createGuess(), 4, 'mediator', 90);
  s = GP.lockGuess(s, 105);
  assert.equal(s.lockedAt, 105);
  assert.equal(GP.lockGuess(s, 110).lockedAt, 105, 'locked once');
  assert.equal(GP.cyclePin(s, 4, 106), s);
  assert.equal(GP.setPin(s, 0, 'avenger', 106), s);
  const html = chips(s, 4);
  assert.match(html, /data-gp-locked="1"/);
  assert.match(html, /locked/);
});

test('swapping in GUESS_SCHEMES.identity turns the same UI into ? / HUMAN / AI (chip clicks and the list)', () => {
  let s = GP.createGuess(GP.GUESS_SCHEMES.identity);
  assert.equal(s.scheme, 'identity');
  const words = [chipWord(chips(s, 0))];
  for (let k = 0; k < 3; k++) { s = GP.cyclePin(s, 0, k); words.push(chipWord(chips(s, 0))); }
  assert.deepEqual(words, ['?', 'HUMAN', 'AI', '?']);
  const menu = GP.pinMenuHtml(GP.setPin(s, 0, 'ai'), 0, { name: 'N0', l: 'en' });
  assert.deepEqual([...menu.matchAll(/data-gp-pick="([^"]*)"/g)].map(m => m[1]), ['?', 'human', 'ai']);
  assert.deepEqual([...menu.matchAll(/>([^<]+)<\/button>/g)].map(m => m[1]), ['No guess', 'HUMAN', 'AI']);
  assert.match(menu, /data-gp-pick="ai"[^>]*|aria-checked="true" data-gp-pick="ai"/);
  assert.ok(!/Oathkeeper|Mediator/.test(menu + chips(s, 0)), 'no persona word in the identity UI');
  // (the persona scheme's own UI, for the contrast)
  const p = GP.pinMenuHtml(GP.createGuess(), 0, { name: 'N0', l: 'en' });
  assert.deepEqual([...p.matchAll(/>([^<]+)<\/button>/g)].map(m => m[1]), ['No guess', 'The Oathkeeper', 'The Opportunist', 'The Backstabber', 'The Avenger', 'The Expander', 'The Mediator']);
  assert.match(GP.pinMenuHtml(GP.createGuess(), 0, { name: 'ダンマール', l: 'ja' }), /誓約者[\s\S]*調停者/);
  // (the score works the same with identity truths)
  assert.deepEqual(GP.score({ 1: 'ai', 3: 'human' }, { 1: 'ai', 3: 'ai', 4: 'ai' }, { ally: 1 }), { correct: 1, of: 3, allyHit: true, points: 2 });
});

test('the save section: {v: 1, scheme, pins, lockedAt, history} round-trips; a damaged or other-format section is a fresh state; it is no world input', () => {
  const s = GP.lockGuess(GP.setPin(GP.setPin(GP.createGuess(), 1, 'avenger', 50), 5, 'expander', 51), 108);
  assert.deepEqual(GP.fromSection(JSON.parse(JSON.stringify(s))), s);
  assert.deepEqual(GP.fromSection(null), GP.createGuess());
  assert.deepEqual(GP.fromSection({ v: 2, scheme: 'persona', pins: { 1: 'avenger' } }), GP.createGuess());
  assert.deepEqual(GP.fromSection({ v: 1, scheme: 'persona', pins: { 1: 'avenger', 2: 'nobody', 9: 'mediator', 3: '?' }, lockedAt: 'x', history: [null, { nation: 1, option: 'avenger', bell: 50 }] }),
    { v: 1, scheme: 'persona', pins: { 1: 'avenger' }, lockedAt: null, history: [{ nation: 1, option: 'avenger', bell: 50 }] });
  // (save.mjs: the section is written beside the events, read back, and never one of the replayed inputs)
  const m = new Map(), ls = { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
  let t = 0; const clock = createClock(() => t);
  const rec = createRecorder({ storage: ls, worldId: 'g5', clock });
  assert.equal(rec.setSection('guess', s), true);
  const found = readSave(ls, 'g5');
  assert.equal(found.status, 'resume');
  assert.deepEqual(GP.fromSection(found.save.sections.guess), s);
  assert.equal(found.save.events.length, 0, 'no input recorded');
  const again = createRecorder({ storage: ls, worldId: 'g5', clock, from: found.save });
  assert.deepEqual(again.section('guess'), s);
});

test('score: correct of 5, +1 when the ally (allyOf) was guessed right; "?" is never right', () => {
  const truth = { 0: 'mediator', 1: 'expander', 3: 'avenger', 4: 'opportunist', 5: 'backstabber' };
  assert.deepEqual(GP.score({}, truth), { correct: 0, of: 5, allyHit: false, points: 0 });
  assert.deepEqual(GP.score({ 0: 'mediator', 1: 'avenger', 4: 'opportunist' }, truth, { ally: 4 }), { correct: 2, of: 5, allyHit: true, points: 3 });
  assert.deepEqual(GP.score({ 0: 'mediator', 4: 'expander' }, truth, { ally: 4 }), { correct: 1, of: 5, allyHit: false, points: 1 });
  assert.deepEqual(GP.score({ ...truth }, truth, { ally: null }), { correct: 5, of: 5, allyHit: false, points: 5 });
  assert.deepEqual(GP.score({ 2: '?' }, { 2: '?' }), { correct: 0, of: 1, allyHit: false, points: 0 });
});

test('allyOf: the alliance standing at the end; else the longest allied (then the later end, then the lower nation); truces and others\' pacts do not count', () => {
  const me = 2;
  const log = [
    { kind: 'pact', bell: 50, a: 2, b: 4, pact: 1 }, { kind: 'truce', bell: 51, a: 2, b: 0, pact: 2 },
    { kind: 'pact', bell: 52, a: 1, b: 3, pact: 3 }, { kind: 'betray', bell: 60, a: 4, b: 2, pact: 1 },
    { kind: 'pact', bell: 61, a: 5, b: 2, pact: 4 }, { kind: 'expire', bell: 66, a: 5, b: 2, pact: 4 },
  ];
  assert.equal(GP.allyOf(log, me), 4, 'Borealis-4: 10 turns, nation 5: 5 turns');
  assert.equal(GP.allyOf([...log, { kind: 'pact', bell: 70, a: 2, b: 0, pact: 5 }], me), 0, 'standing at the end');
  assert.equal(GP.allyOf([...log, { kind: 'pact', bell: 70, a: 2, b: 0, pact: 5 }, { kind: 'last-bell', bell: 100, ended: [{ pact: 5, a: 2, b: 0 }] }], me), 0, '30 turns until the last bell');
  assert.equal(GP.allyOf([{ kind: 'pact', bell: 10, a: 2, b: 5, pact: 1 }, { kind: 'expire', bell: 20, pact: 1 }, { kind: 'pact', bell: 30, a: 2, b: 3, pact: 2 }, { kind: 'expire', bell: 40, pact: 2 }], me), 3, 'a tie: the later end');
  assert.equal(GP.allyOf([{ kind: 'truce', bell: 50, a: 2, b: 4, pact: 1 }], me), null);
  assert.equal(GP.allyOf([], me), null);
});

// ------------------------------------------------------------------ the world's frames
test('frames: none during the match (no fog to see through); after it, diffs from the first resolve to the result bell that rebuild the castles\' holders', async () => {
  const w = await world({ nation: 2 });
  w.step(30 * TURN * 1000);
  assert.equal(w.live.war.frames(), null, 'during the match');
  assert.equal(w.live.persona(0), null, 'and no persona');
  w.end();
  const g = w.live.goal(), fr = w.live.war.frames();
  assert.ok(fr && fr.v === 1 && fr.posted === g.posted && fr.end === g.result.bell);
  assert.equal(fr.frames[0].T, 0, 'the first frame: the match\'s first resolve');
  assert.ok(fr.frames[0].set.length >= 6, 'the first frame holds every owned tile (each nation\'s home and castle)');
  assert.equal(fr.frames.at(-1).bell, g.result.bell, 'the last frame: the result\'s bell');
  assert.ok(fr.frames.every((f, i) => i === 0 || f.T > fr.frames[i - 1].T), 'one frame a turn at most, in order');
  assert.ok(fr.frames.every(f => f.set.every(([p, q, tile, o]) => Number.isInteger(p) && Number.isInteger(q) && tile >= 0 && tile < 61 && (o === 255 || (o >= 0 && o < 6)))));
  assert.ok(JSON.stringify(fr).length < 20_000, `small (diffs, not maps): ${JSON.stringify(fr).length} chars`);
  const land = WR.landAt(fr, WR.endTurn(fr));
  for (const c of g.castles) assert.equal(land.get(`${c.p},${c.q},${c.tile}`) ?? null, c.holder, `castle of ${c.nation}`);
  const counts = WR.countsOf(land);
  assert.ok(counts.every(k => k >= 1), `every nation holds land at the end (${counts})`);
  assert.ok(fr.frames.some(f => f.th?.length), 'a near / check reached');
  // (the frames the world keeps are its own: a read gives a copy)
  fr.frames.length = 0;
  assert.ok(w.live.war.frames().frames.length > 0);
});

test('frames are deterministic: the same seed and inputs → the same frames, however often the clock is called', async () => {
  const run = async (ms, seed) => { const w = await world({ nation: 3, seed }); w.end(ms); return JSON.stringify(w.live.war.frames()); };
  const a = await run(12_000, 7);
  assert.equal(await run(12_000, 7), a, 'a second world');
  assert.equal(await run(5_000, 7), a, '5 s steps');
  assert.equal(await run(60_000, 7), a, '60 s steps');
  assert.notEqual(await run(12_000, 8), a, 'another seed, another war');
});

test('frames after a save\'s replay are the same frames (pact orders in the save)', async () => {
  const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
  const hand = () => { let t = 0; const c = createClock(() => t); return { c, move: ms => { t += ms; } }; };
  const make = async c => createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: TURN, delay: 3, landMs: 400, wall: c.wall, goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, smallStart: true, war: true, pacts: attachPacts });
  const ls = mem(), A = hand(), one = await make(A.c), rec = createRecorder({ storage: ls, worldId: 'war5', clock: A.c });
  A.move(700); rec.seen(one); A.move(4_000);
  const joinAt = A.c.wall();
  assert.ok(one.testPlay.join(2, null).ok);
  const send = async body => rec.post('POST', '/gw/f/sample/pact', JSON.stringify(body), () => one.relay('POST', '/gw/f/sample/pact', body));
  A.move(12 * TURN * 1000);
  assert.ok((await send({ op: 'offer', to: 4, kind: 'ally', share_pct: 35 })).body.ok);
  assert.ok((await send({ op: 'say', to: 4, phrase: 3 })).body.ok);
  rec.setSection('guess', GP.setPin(GP.createGuess(), 4, 'oathkeeper', one.goal().turn));
  for (let k = 0; k < 90 && !one.goal().result; k++) { A.move(TURN * 1000); one.summary(); }
  assert.ok(one.goal().result, 'the match is over');
  rec.tick(one.turn()); rec.write();
  const want = JSON.stringify(one.war.frames());
  const found = readSave(ls, 'war5');
  assert.equal(found.status, 'resume');
  assert.equal(GP.fromSection(found.save.sections.guess).pins[4], 'oathkeeper', 'the pin came back with the save');
  const B = hand(), two = await make(B.c);
  const ev = found.save.events, seen = ev.findIndex(e => e.k === 'seen');
  await replay(two, { ...found.save, events: ev.slice(0, seen + 1), w: joinAt }, B.c);
  assert.ok(two.testPlay.join(2, null).ok);
  await replay(two, { ...found.save, events: ev.slice(seen + 1) }, B.c);
  two.summary();
  assert.equal(JSON.stringify(two.war.frames()), want);
});

// ------------------------------------------------------------------ the result screen's models
test('reveal: the player first, the five AI cards with their truth (5 distinct personas) beside the pins, the ally LAST, the missing persona, the score', async () => {
  const w = await world({ nation: 2 });
  w.end();
  const personas = [0, 1, 2, 3, 4, 5].map(n => w.live.persona(n)), log = w.live.pactLog();
  assert.equal(personas[2], null);
  const ai = [0, 1, 3, 4, 5];
  let guess = GP.createGuess();
  guess = GP.setPin(guess, 0, personas[0]);                                         // right
  guess = GP.setPin(guess, 1, PERSONA_IDS.find(x => x !== personas[1]));             // wrong
  const m = WR.revealModel({ me: 2, personas, guess, log });
  assert.equal(m.cards.length, 6);
  assert.deepEqual(m.cards[0], { nation: 2, you: true });
  assert.deepEqual(m.cards.slice(1).map(c => c.nation).sort(), ai);
  assert.equal(new Set(m.cards.slice(1).map(c => c.persona)).size, 5);
  assert.deepEqual(m.missing, PERSONA_IDS.filter(x => !personas.includes(x)));
  assert.equal(m.missing.length, 1);
  const c0 = m.cards.find(c => c.nation === 0), c1 = m.cards.find(c => c.nation === 1), c3 = m.cards.find(c => c.nation === 3);
  assert.equal(c0.hit, true); assert.equal(c1.hit, false); assert.equal(c3.hit, null, 'no guess');
  const ally = GP.allyOf(log, 2);
  assert.equal(m.ally, ally);
  if (ally !== null) { assert.equal(m.cards.at(-1).nation, ally, 'the ally last'); assert.equal(m.cards.at(-1).ally, true); }
  assert.equal(m.score.of, 5);
  assert.equal(m.score.correct, 1);
  const html = WR.revealHtml(m, 'en', { name: n => `N${n}` });
  assert.match(html, /N0 — AI “The [A-Z][a-z]+”/);
  assert.match(html, /The masks are off/);
  assert.doesNotMatch(html, /all 5 other nations were AI/);
  assert.match(html, /Not in this war: The /);
  assert.match(html, /data-dw-hit="true"[\s\S]*✓|✓[\s\S]*data-dw-hit/);
  assert.match(html, /✗/);
  const ja = WR.revealHtml(m, 'ja', { name: n => `国${n}` });
  assert.match(ja, /国0 — AI『[^』]+』/);
  assert.match(ja, /仮面が外れました/);
  assert.doesNotMatch(ja, /すべてAIでした/);
  assert.match(ja, /この戦争にいなかった性格：/);
  assert.ok(!/wallet|token|USDC|SOL\b|chain/i.test(html + ja), 'no crypto words');
});

test('timeline: the war\'s pacts, betrayals, exile, last bell, near / check, castle changes and the result — one line by turn', async () => {
  const w = await world({ nation: 2 });
  w.end();
  const g = w.live.goal(), log = w.live.pactLog(), fr = w.live.war.frames();
  const ev = WR.timelineModel({ me: 2, log, frames: fr, castles: g.castles, result: g.result, posted: g.posted });
  assert.ok(ev.every((e, i) => i === 0 || e.T >= ev[i - 1].T), 'in turn order');
  assert.equal(ev.filter(e => e.kind === 'betray').length, log.filter(x => x.kind === 'betray').length, 'every betrayal');
  assert.equal(ev.filter(e => e.kind === 'pact').length, log.filter(x => x.kind === 'pact').length, 'every alliance');
  assert.equal(ev.filter(e => e.kind === 'last-bell').length, log.filter(x => x.kind === 'last-bell').length);
  assert.equal(ev.at(-1).kind, 'result');
  assert.equal(ev.at(-1).T, g.result.bell - g.posted);
  assert.ok(ev.some(e => e.kind === 'near' || e.kind === 'check'), 'a nation neared a win');
  assert.ok(ev.every(e => e.T >= 0 && e.T <= 75));
  const html = WR.timelineHtml(ev, 'en', { name: n => `N${n}`, matchBells: 75 });
  const lanes = [...html.matchAll(/--lane:(\d+)/g)].map(m => Number(m[1])), marks = [...html.matchAll(/data-dw-t="(\d+)"/g)].map(m => Number(m[1]));
  assert.ok(marks.length >= Math.min(ev.length, 20) && lanes.every(x => x < WR.LANES), `marks on ${WR.LANES} lanes at most (${marks.length} of ${ev.length})`);
  const byLane = new Map(); lanes.forEach((x, i) => byLane.set(x, [...(byLane.get(x) ?? []), marks[i]]));
  for (const ts of byLane.values()) assert.ok(ts.every((t, i) => i === 0 || t - ts[i - 1] >= WR.LANE_GAP), 'marks of one lane LANE_GAP turns apart');
  assert.equal((html.match(/<li data-dw-ev=/g) ?? []).length, ev.length, 'every event in the list');
  for (const k of Object.keys(WR.EVENT_MARKS)) assert.equal(typeof WR.eventText({ kind: k, a: 1, b: 2, path: 'science' }, 'ja', n => `国${n}`), 'string');
});

test('timeline: a castle changing hands after the first frame is an event ("took" / "took back"); the first frame is not', () => {
  const castles = [{ nation: 0, p: 1, q: 0, tile: 5 }, { nation: 1, p: 0, q: 1, tile: 7 }];
  const fr = { frames: [{ T: 0, set: [[1, 0, 5, 0], [0, 1, 7, 1]] }, { T: 12, set: [[1, 0, 5, 3]] }, { T: 20, set: [[1, 0, 5, 0], [0, 1, 7, 255]] }, { T: 22, set: [], th: [[4, 'science', 'near']] }] };
  const ev = WR.timelineModel({ me: 3, log: [], frames: fr, castles, result: null, posted: 10 });
  assert.deepEqual(ev.map(e => [e.T, e.kind, e.a, e.b, e.mine]), [[12, 'castle', 3, 0, true], [20, 'retake', 0, 0, false], [22, 'near', 4, null, false]]);
  assert.equal(WR.eventText(ev[0], 'en', n => `N${n}`), "N3 took N0's flag castle");
  assert.equal(WR.eventText(ev[2], 'en', n => `N${n}`), 'N4 neared a win by science');
  assert.deepEqual([...WR.landAt(fr, 12)].sort(), [['0,1,7', 1], ['1,0,5', 3]]);
  assert.deepEqual([...WR.landAt(fr, 20)].sort(), [['1,0,5', 0]]);
});

test('timelapse view: fitted to the land ever owned (no fog), the world\'s tiles of rings 0–2 inside the box', async () => {
  const w = await world({ nation: 2 });
  w.end();
  const g = w.live.goal(), fr = w.live.war.frames();
  const v = WR.lapseView(fr, g.castles, 560, 300, { tileHex, locate, ringOf });
  assert.ok(v.size > 1.5 && v.tiles.length > 50);
  for (const x of v.tiles) {
    const px = v.ox + x.x * v.size, py = v.oy + x.y * v.size;
    assert.ok(px > -v.size * 2 && px < 560 + v.size * 2 && py > -v.size * 2 && py < 300 + v.size * 2, 'inside the canvas');
  }
  const keys = new Set(v.tiles.map(x => x.key));
  for (const k of WR.landAt(fr, WR.endTurn(fr)).keys()) assert.ok(keys.has(k), `owned tile ${k} drawn`);
});

test('a held rival seat is unnamed during the match; the Mask-Off calls it a brought-in ruler, and its persona never marched', async () => {
  const w = await world({ nation: 0, seed: 1 });
  assert.equal(w.live.goal().pact.rulers, undefined, 'no ruler list while the match is open');
  assert.equal(w.live.persona(1), null);
  const self = await w.live.relay('POST', '/gw/f/sample/pact', { op: 'hold', nation: 0 });
  assert.equal(self.body.ok, false, 'the player\'s own seat cannot be claimed');
  const held = await w.live.relay('POST', '/gw/f/sample/pact', { op: 'hold', nation: 1 });
  assert.equal(held.body.ok, true);
  const again = await w.live.relay('POST', '/gw/f/sample/pact', { op: 'hold', nation: 1 });
  assert.equal(again.body.ok, true, 'claiming the same seat again changes nothing');
  const castle = w.live.goal().castles.find(c => c.nation === 3);
  const march = await w.live.relay('POST', '/gw/f/sample/pact', { op: 'seat', nation: 1, do: 'march', p: castle.p, q: castle.q, tile: castle.tile });
  assert.equal(march.body.queued, true);
  const bare = await w.live.relay('POST', '/gw/f/sample/pact', { op: 'seat', nation: 1, do: 'offer', to: 2, kind: 'ally' });
  assert.equal(bare.body.ok, false, 'an alliance offer without a share is refused');
  const offer = await w.live.relay('POST', '/gw/f/sample/pact', { op: 'seat', nation: 1, do: 'offer', to: 2, kind: 'ally', share_pct: 35 });
  assert.equal(offer.body.queued, true);
  assert.equal(w.live.goal().pact.rulers, undefined, 'still unnamed after the orders');
  w.step(12_000);
  w.end();
  const g = w.live.goal();
  assert.equal(g.pact.rulers[0], 'human');
  assert.equal(g.pact.rulers[1], 'agent');
  assert.equal(g.pact.rulers.filter(x => x === 'builtin').length, 4);
  const dbg = w.live.war.personas();
  assert.ok(!dbg.log.some(x => x.nation === 1 && x.what !== 'seat'), 'the dealt persona did not act for the held seat');
  assert.ok(dbg.log.some(x => x.nation === 1 && x.what === 'seat'), 'the held seat\'s own march was applied on a turn step');
  const personas = [0, 1, 2, 3, 4, 5].map(n => w.live.persona(n));
  const m = WR.revealModel({ me: 0, personas, rulers: g.pact.rulers, guess: GP.createGuess(), log: w.live.pactLog() });
  const card = m.cards.find(c => c.nation === 1);
  assert.equal(card.kind, 'agent');
  assert.equal(card.persona, null);
  assert.equal(m.score.of, 4, 'a brought-in seat is not one of the personality pins');
  const html = WR.revealHtml(m, 'en', { name: n => `N${n}` });
  assert.match(html, /N1 — Outside AI/);
  assert.match(html, /data-dw-kind="agent"/);
  assert.match(html, /AI “The /);
  const ja = WR.revealHtml(m, 'ja', { name: n => `国${n}` });
  assert.match(ja, /国1 — 持ち込まれた相手/);
});
