// p3-ai-residents-diplomacy-polish (2026-12-24): the AI residents' DIPLOMATIC MEMORY and the chronicle voice that does
// not repeat itself — the pure half (resident/diplomacy.mjs: no import; resident/narrator.mjs: node:fs / node:path only).
//   M  the memory: an incident moves a neighbour's number, the stance is read from it, it fades over peaceful turns
//      (a raider's grudge the longest, a scholar's the shortest), it is bounded, plain JSON, and absent by default;
//   R  the reactions: each archetype weighs its candidates in character — and an order that names a nation by the
//      stance toward it; a hold stays a hold;
//   V  the voice: two lines running never share a template or an opening, in English and in Japanese; the memory's
//      context is told, but not in every line; a restart remembers; the lines on disk keep their shape;
//   G  the war digest's highlights: a streak, a streak broken, a blow answered, a comeback, a feud, a nation spreading;
//   W  no forbidden word anywhere; K  nothing here can reach an npm package.
// (The memory at work in the resident's own step over 60 turns: diplomacy-sim.test.mjs.)
// No process, no port, no network, no key, no paid API.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as D from '../resident/diplomacy.mjs';
import * as N from '../resident/narrator.mjs';
import { ARCHETYPE_NAMES, applyArchetype } from '../resident/personality.mjs';

/** The task's list, and the Japanese for the same words. */
const FORBIDDEN = /wallet|connect|sign-up|sign up|signup|ウォレット|サインアップ|接続/i;
const JAPANESE = /[぀-ヿ一-鿿]/;
const VOICES = [null, ...ARCHETYPE_NAMES];
const raid = (bell, from = 4, to = 0) => ({ bell, kind: 'raid', from, to });
const note = (state, bell, events = [], archetype = null, me = 0) => D.noteEvents(state, { me, bell, archetype, events });
const tmp = () => { const dir = mkdtempSync(path.join(os.tmpdir(), 'wylls-p3-diplomacy-')); return { dir, done: () => rmSync(dir, { recursive: true, force: true }) }; };

// ------------------------------------------------------------------ M: the memory
test('M1 absent by default: no memory is neutral toward everyone, weighs nothing and leaves the goal as it is', () => {
  for (const s of [undefined, null, {}, { schema: 'other' }, 'x', { schema: D.DIPLOMACY_SCHEMA }, { schema: D.DIPLOMACY_SCHEMA, neighbors: [] }]) {
    assert.equal(D.readDiplomacy(s), null);
    assert.equal(D.stanceToward(s, 3, { bell: 10 }), 'neutral');
    assert.equal(D.scoreOf(s, 3, { bell: 10 }), 0);
    assert.deepEqual(D.relations(s, { bell: 10 }), []);
    const list = [{ id: 'train:0', kind: 'train', score: 0.2, why: 'w' }];
    assert.deepEqual(D.applyDiplomacy(list, s, { bell: 10, archetype: 'raider' }), []);
    assert.deepEqual(list, [{ id: 'train:0', kind: 'train', score: 0.2, why: 'w' }]);
    const goal = Object.freeze({ reserve: 120 });
    assert.equal(D.goalUnder(goal, s, { bell: 10, archetype: 'fortifier' }), goal);
    assert.equal(D.diplomaticContext(s, { kind: 'train' }, { bell: 10 }), null);
    assert.equal(D.stanceFocus(s, { bell: 10 }), null);
  }
  const e = { kind: 'train', bell: 3 };
  assert.equal(D.withContext(e, null, { bell: 3 }), e, 'the same event without a memory');
  // a memory with nothing in it is the same as none
  const empty = note(undefined, 10);
  assert.equal(empty.schema, D.DIPLOMACY_SCHEMA);
  assert.deepEqual(empty.neighbors, {});
  assert.deepEqual(D.applyDiplomacy([{ id: 'train:0', kind: 'train', score: 0.2, why: 'w' }], empty, { bell: 10, archetype: 'raider' }), []);
});

test('M2 a raid makes a rival at once; the grudge fades to wary and to neutral over peaceful turns', () => {
  const st = note(null, 20, [raid(20)]);
  assert.equal(D.scoreOf(st, 4, { bell: 20 }), D.EVENT_POINTS.raid);
  assert.equal(D.stanceToward(st, 4, { bell: 20 }), 'rival');
  assert.equal(D.stanceToward(st, 2, { bell: 20 }), 'neutral', 'only the raider is remembered');
  const timeline = Array.from({ length: 40 }, (_, i) => D.stanceToward(st, 4, { bell: 20 + i }));
  assert.deepEqual([...new Set(timeline)], ['rival', 'wary', 'neutral'], 'in this order, and never back');
  const turnsRival = timeline.filter(s => s === 'rival').length, turnsToNeutral = timeline.indexOf('neutral');
  assert.equal(turnsRival, 7, 'a rival for the 7 turns after the raid (260 → above -200 at 10 a turn)');
  assert.equal(turnsToNeutral, 21, 'neutral again 21 peaceful turns later');
  // the number only moves toward 0, a point at a time, and stops there
  const scores = Array.from({ length: 40 }, (_, i) => D.scoreOf(st, 4, { bell: 20 + i }));
  for (let i = 1; i < scores.length; i++) assert.ok(scores[i] >= scores[i - 1] && scores[i] <= 0);
  assert.equal(scores.at(-1), 0);
  // goodwill fades too (slower), and never turns into a grudge
  const friend = note(null, 20, [{ bell: 20, kind: 'aid', from: 2, to: 0 }, { bell: 20, kind: 'trade', from: 2, to: 0 }, { bell: 19, kind: 'trade', from: 2, to: 0 }]);
  assert.equal(D.stanceToward(friend, 2, { bell: 20 }), 'ally');
  assert.equal(D.stanceToward(friend, 2, { bell: 40 }), 'cordial');
  assert.equal(D.stanceToward(friend, 2, { bell: 80 }), 'neutral');
  assert.ok(D.scoreOf(friend, 2, { bell: 500 }) === 0);
});

test('M3 each archetype holds a grudge its own time: a raider the longest, a scholar the shortest', () => {
  const turnsUntilNeutral = a => { const st = note(null, 20, [raid(20)], a); let t = 0; while (D.stanceToward(st, 4, { bell: 20 + t, archetype: a }) !== 'neutral') t++; return t; };
  const by = Object.fromEntries(VOICES.map(a => [a ?? 'none', turnsUntilNeutral(a)]));
  assert.deepEqual(by, { none: 21, expansionist: 17, fortifier: 26, scholar: 14, raider: 34 });
  assert.ok(by.scholar < by.expansionist && by.expansionist < by.none && by.none < by.fortifier && by.fortifier < by.raider);
});

test('M4 incidents add up and are told apart: a siege, a capture, a border pressed, a rival near the need', () => {
  for (const [kind, stance] of [['raid', 'rival'], ['siege', 'rival'], ['capture', 'rival'], ['encroach', 'wary'], ['threat', 'wary'], ['trade', 'cordial'], ['aid', 'cordial']]) {
    assert.equal(D.stanceToward(note(null, 5, [{ bell: 5, kind, from: 1, to: 0 }]), 1, { bell: 5 }), stance, kind);
  }
  // three presses on the border in a row are a rival; three trades an ally
  const pressed = note(null, 8, [6, 7, 8].map(bell => ({ bell, kind: 'encroach', from: 1, to: 0 })));
  assert.equal(D.stanceToward(pressed, 1, { bell: 8 }), 'wary');
  assert.equal(D.stanceToward(note(pressed, 9, [9, 9].map((bell, i) => ({ bell, kind: 'encroach', from: 1, to: 0, id: `e${i}` }))), 1, { bell: 9 }), 'rival');
  // a favour after a grievance mends it part of the way
  const mended = note(note(null, 5, [raid(5, 1)]), 6, [{ bell: 6, kind: 'aid', from: 1, to: 0 }]);
  assert.equal(D.scoreOf(mended, 1, { bell: 6 }), D.EVENT_POINTS.raid + 10 + D.EVENT_POINTS.aid);
  assert.equal(D.stanceToward(mended, 1, { bell: 6 }), 'wary');
  // my own trade counts for the receiver (half); my own raid is not a grievance of mine
  const mine = note(null, 5, [{ bell: 5, kind: 'trade', from: 0, to: 3 }, { bell: 5, kind: 'raid', from: 0, to: 2 }]);
  assert.equal(D.scoreOf(mine, 3, { bell: 5 }), D.EVENT_POINTS.trade / 2);
  assert.equal(D.scoreOf(mine, 2, { bell: 5 }), 0);
  // the number is clamped
  let st = null;
  for (let b = 1; b <= 12; b++) st = note(st, b, [{ bell: b, kind: 'capture', from: 1, to: 0 }]);
  assert.equal(D.scoreOf(st, 1, { bell: 12 }), -D.DIPLOMACY_LIMITS.scoreMax);
});

test('M5 a third party\'s war: the victim of my rival becomes a friend (shared enemy), the one hitting my rival a little too; the victim is weakened', () => {
  let st = note(null, 10, [raid(10, 4, 0)]);
  st = note(st, 12, [{ bell: 12, kind: 'siege', from: 4, to: 2 }, { bell: 12, kind: 'capture', from: 3, to: 4 }, { bell: 12, kind: 'raid', from: 1, to: 5 }]);
  assert.equal(D.scoreOf(st, 2, { bell: 12 }), D.EVENT_POINTS['shared-enemy']);
  assert.equal(D.stanceToward(st, 2, { bell: 12 }), 'cordial');
  assert.equal(D.scoreOf(st, 3, { bell: 12 }), D.EVENT_POINTS['shared-enemy'] / 2, 'the enemy of my enemy, by half');
  assert.equal(D.scoreOf(st, 1, { bell: 12 }), 0, 'a war between two nations I have nothing with changes nothing');
  assert.equal(D.scoreOf(st, 5, { bell: 12 }), 0);
  const P = D.posture(st, { bell: 12 });
  assert.deepEqual(P.rivals, [4]);
  assert.deepEqual(P.friends, [2]);
  assert.deepEqual(P.coalition, { with: 2, against: 4 });
  assert.equal(P.weakenedRival, 4, 'my rival just lost a keep to someone: the one to pile onto');
  assert.deepEqual(P.hurt, { bell: 10, by: 4, kind: 'raid' });
  assert.equal(P.threat, 1);
  const rel = D.relations(st, { bell: 12 });
  assert.deepEqual(rel.map(r => r.nation), [4, 2, 3], 'the strongest feeling first');
  assert.deepEqual(rel[1], { nation: 2, score: 90, stance: 'cordial', grievances: 0, favours: 1, last: 12, weakened: true, sharedEnemy: 4 });
});

test('M6 pure, deterministic and plain JSON: the input is not changed, an incident is counted once, the same story gives the same bytes', () => {
  const a = note(null, 10, [raid(10)]);
  const frozen = JSON.stringify(a);
  const b = note(a, 11, [raid(10), raid(11, 2), { bell: 11, kind: 'trade', from: 3, to: 0 }]);
  assert.equal(JSON.stringify(a), frozen, 'the memory handed in is untouched');
  assert.equal(D.scoreOf(b, 4, { bell: 10 }), D.EVENT_POINTS.raid, 'the raid of turn 10, told again, is not counted again');
  assert.deepEqual(JSON.parse(JSON.stringify(b)), b, 'survives a state file');
  const again = note(note(null, 10, [raid(10)]), 11, [{ bell: 11, kind: 'trade', from: 3, to: 0 }, raid(11, 2), raid(10)]);
  assert.equal(JSON.stringify(again), JSON.stringify(b), 'the order the incidents are told in does not matter');
  // the same id is one incident whatever its turn; without an id the turn, kind and pair are
  const ids = note(null, 12, [{ ...raid(11), id: 'r1' }, { ...raid(12), id: 'r1' }]);
  assert.equal(ids.neighbors[4].events.length, 1);
  // junk is left out
  const junk = note(null, 10, [null, 7, {}, { bell: 10, kind: 'insult', from: 1, to: 0 }, { bell: 10, kind: 'raid', from: 0, to: 0 }, { bell: 10, kind: 'raid', from: -1, to: 0 }, { bell: 11, kind: 'raid', from: 1, to: 0 }, { bell: 'x', kind: 'raid', from: 1, to: 0 }, { bell: 10, kind: 'raid', from: 1.5, to: 0 }]);
  assert.deepEqual(junk.neighbors, {});
  assert.deepEqual(note(null, 10, 'not a list').neighbors, {});
  assert.deepEqual(D.noteEvents(null, { me: 'x', bell: 10, events: [raid(10)] }).neighbors, {});
});

test('M7 bounded: 8 neighbours, 8 incidents each, 32 keys, a 72-turn window; a full memory stays under 4 KiB; another world starts empty', () => {
  let st = D.freshDiplomacy('w1');
  for (let b = 1; b <= 400; b++) {
    const events = [];
    for (let n = 1; n <= 20; n++) events.push({ bell: b, kind: D.EVENT_KINDS[(b + n) % D.EVENT_KINDS.length], from: n, to: 0 }, { bell: b, kind: 'capture', from: n, to: (n % 19) + 1 });
    st = D.noteEvents(st, { me: 0, bell: b, world: 'w1', archetype: 'raider', events });
    assert.ok(Object.keys(st.neighbors).length <= D.DIPLOMACY_LIMITS.neighbors);
    assert.ok(Object.values(st.neighbors).every(n => n.events.length <= D.DIPLOMACY_LIMITS.eventsPerNeighbor && Math.abs(n.score) <= D.DIPLOMACY_LIMITS.scoreMax));
    assert.ok(st.seen.length <= D.DIPLOMACY_LIMITS.seen);
    assert.ok(Buffer.byteLength(JSON.stringify(st)) < 4096, `turn ${b}: ${Buffer.byteLength(JSON.stringify(st))} bytes`);
  }
  // an incident older than the window is not taken in, and one inside it leaves when it ages out
  assert.deepEqual(note(null, 200, [raid(100)]).neighbors, {});
  const old = note(null, 100, [raid(100)]);
  assert.equal(old.neighbors[4].events.length, 1);
  assert.deepEqual(note(old, 100 + D.DIPLOMACY_LIMITS.windowBells + 1).neighbors, {}, 'faded to 0 and out of the window: forgotten');
  assert.equal(note(old, 100 + D.DIPLOMACY_LIMITS.windowBells + 1).hurt, null);
  // a memory of another world is not carried over
  const w1 = D.noteEvents(null, { me: 0, bell: 10, world: 'w1', events: [raid(10)] });
  assert.equal(D.stanceToward(D.noteEvents(w1, { me: 0, bell: 11, world: 'w1' }), 4, { bell: 11 }), 'rival');
  const w2 = D.noteEvents(w1, { me: 0, bell: 11, world: 'w2' });
  assert.deepEqual([w2.world, w2.neighbors, w2.hurt], ['w2', {}, null]);
});

test('M7b a feed longer than the keys remembered, told whole again every turn: each incident still counts once', () => {
  // (found before the first commit: with 40 incidents behind it, the one raid on me was counted again every few turns)
  const feed = [raid(1), ...Array.from({ length: 40 }, (_, i) => ({ bell: 2, kind: 'raid', from: 1, to: 2, id: `x${i}` }))];
  let st = null;
  for (let b = 2; b <= 40; b++) {
    st = note(st, b, feed);
    assert.equal(D.scoreOf(st, 4, { bell: b }), Math.min(0, D.EVENT_POINTS.raid + 10 * (b - 1)), `turn ${b}`);
    assert.equal(st.neighbors[4].events.length, 1);
  }
  // what happens later is still counted
  st = note(st, 41, [...feed, raid(41)]);
  assert.equal(D.scoreOf(st, 4, { bell: 41 }), D.EVENT_POINTS.raid);
});

test('M8 the feeds: the page\'s own warnings and the public keep events become incidents; a standing warning counts once a while', () => {
  const warnings = [{ kind: 'own-flag-contested', p: 1, q: 2, by: 3 }, { kind: 'own-keep-sieged', p: 4, q: 5, by: 3 }, { kind: 'rival-near-need', nation: 5, captured: 2, need: 3 },
    { kind: 'hold-ends-soon', p: 1, q: 1, holder: 2 }, { kind: 'own-keep-sieged', p: 0, q: 0, by: 0 }, { kind: 'own-keep-sieged', p: 0, q: 0, by: null }];
  const evs = D.eventsFromWarnings(warnings, { me: 0, bell: 30 });
  assert.deepEqual(evs.map(e => [e.kind, e.from, e.to]), [['siege', 3, 0], ['siege', 3, 0], ['threat', 5, 0]]);
  assert.deepEqual(D.eventsFromWarnings(null, { me: 0, bell: 30 }), []);
  assert.deepEqual(D.eventsFromWarnings(warnings, { me: 0 }), []);
  // the same warnings every turn: the sieges count once in 12 turns, the threat once in 24
  let st = null; const counts = [];
  for (let b = 24; b < 48; b++) { st = note(st, b, D.eventsFromWarnings(warnings, { me: 0, bell: b })); counts.push((st.neighbors[3]?.events.length ?? 0) + (st.neighbors[5]?.events.length ?? 0)); }
  assert.equal(st.neighbors[3].events.length, 4, 'two keeps, two 12-turn spans');
  assert.equal(st.neighbors[5].events.length, 1);
  assert.equal(counts[0], 3);
  assert.equal(D.stanceToward(st, 3, { bell: 47 }), 'rival');
  // the public keep events: `from` holds and loses, `to` contends and gains — the doer is `to`
  const pub = D.eventsFromConquest([{ kind: 'keep_contest', bell: 7, p: 1, q: 1, from: 0, to: 2 }, { kind: 'taken', bell: 9, p: 1, q: 1, from: 0, to: 2 }, { kind: 'castle', bell: 9, from: 3, to: 4 },
    { kind: 'founded', bell: 9, to: 1 }, { kind: 'clash', bell: 9, from: null, to: null }, { kind: 'taken', bell: 9, from: 2, to: 2 }, null]);
  assert.deepEqual(pub.map(e => [e.kind, e.from, e.to, e.bell]), [['siege', 2, 0, 7], ['capture', 2, 0, 9], ['capture', 4, 3, 9]]);
  const lost = note(null, 9, pub);
  assert.equal(D.stanceToward(lost, 2, { bell: 9 }), 'rival');
  assert.deepEqual(lost.hurt, { bell: 9, by: 2, kind: 'capture' });
  assert.deepEqual(D.eventsFromConquest(undefined), []);
});

// ------------------------------------------------------------------ R: the reactions
const BUILD = ['Food', 'Wood', 'Stone', 'Ore', 'Gold'];
const resourceOf = item => BUILD[item] ?? null;
/** A village's candidates as brain.mjs scores them, and two orders that name a nation (a strike, a trade). */
const candidates = () => [
  { id: 'build:3', kind: 'build', order: { name: 'Build', fields: { item: 3 } }, score: 1.1, why: 'next' },
  { id: 'build:2', kind: 'build', order: { name: 'Build', fields: { item: 2 } }, score: 0.7, why: 'in plan' },
  { id: 'train:0', kind: 'train', order: { name: 'Train', fields: { n: 300 } }, score: 0.23, why: 'idle stock' },
  { id: 'muster:0', kind: 'muster', order: { name: 'Muster', fields: { troops: 200 } }, score: 0.12, why: 'reserve' },
  { id: 'tile:g', kind: 'tile', meta: { purpose: 'growth' }, order: { name: 'TerritoryClaim', fields: {} }, score: 0.45, why: 'growth tile' },
  { id: 'research', kind: 'research', order: { name: 'ResearchPledge', fields: {} }, score: 0.3, why: 'pledge' },
  { id: 'expedition', kind: 'expedition', order: { name: 'Expedition', fields: {} }, score: 1.5, why: 'x', held: ['no host'] },
  { id: 'strike:4', kind: 'strike', meta: { against: 4 }, order: { name: 'March', fields: {} }, score: 0.5, why: 'march on 4' },
  { id: 'strike:2', kind: 'strike', meta: { against: 2 }, order: { name: 'March', fields: {} }, score: 0.5, why: 'march on 2' },
  { id: 'strike:5', kind: 'strike', meta: { against: 5 }, order: { name: 'March', fields: {} }, score: 0.5, why: 'march on 5' },
  { id: 'trade:4', kind: 'trade', meta: { with: 4 }, order: { name: 'Caravan', fields: {} }, score: 0.5, why: 'trade with 4' },
  { id: 'trade:2', kind: 'trade', meta: { with: 2 }, order: { name: 'Caravan', fields: {} }, score: 0.5, why: 'trade with 2' },
];
/** The list as archetype `a` scores it, without and with the memory: `{before, after, applied}` by id. */
function scored(a, state, bell) {
  const base = candidates(); applyArchetype(base, a, { resourceOf });
  const list = candidates(); applyArchetype(list, a, { resourceOf });
  const applied = D.applyDiplomacy(list, state, { bell, archetype: a, resourceOf });
  const by = l => Object.fromEntries(l.map(c => [c.id, c.score]));
  const delta = Object.fromEntries(list.map((c, i) => [c.id, Math.round((c.score - base[i].score) * 100) / 100]).filter(([, d]) => d !== 0));
  // (what the village itself does first: the two kinds of order that name a nation are not offered today)
  const top = l => [...l].filter(c => !c.held && !c.meta?.against && !c.meta?.with && c.meta?.against !== 0 && c.meta?.with !== 0).sort((x, y) => y.score - x.score)[0].id;
  return { before: by(base), after: by(list), delta, applied, list, top: top(list), topBefore: top(base) };
}

test('R1 after a raid every archetype reacts in its own way on the same village: four different sets of weights', () => {
  const st = a => note(null, 20, [raid(20)], a);
  const by = Object.fromEntries(VOICES.map(a => [a ?? 'none', scored(a, st(a), 20)]));
  const village = d => Object.fromEntries(Object.entries(d).filter(([k]) => !/^(strike|trade)/.test(k)));
  assert.deepEqual(village(by.none.delta), { 'train:0': 0.2, 'muster:0': 0.3 });
  assert.deepEqual(village(by.raider.delta), { 'train:0': 0.6, 'muster:0': 1, expedition: 0.4 }, 'a raider arms and forms the host that carries the answer');
  assert.deepEqual(village(by.expansionist.delta), { 'train:0': 1, 'tile:g': 0.3, expedition: 0.3 }, 'an expansionist puts spearmen beside its settlers and presses the land between');
  assert.deepEqual(village(by.fortifier.delta), { 'build:2': 0.4, 'train:0': 0.6, 'muster:0': 0.9 }, 'a fortifier: stone, a trained guard, a host at the gate');
  assert.deepEqual(village(by.scholar.delta), { 'train:0': 0.9, 'muster:0': 1 }, 'a scholar arms, reluctantly — and gives research nothing extra while it is afraid');
  assert.equal(new Set(Object.values(by).map(x => JSON.stringify(village(x.delta)))).size, 5, 'five different reactions');
  // what it does first on THIS village does not change (its first choice was already its own: land, the guard, a pledge,
  // spearmen) — what changes is what comes second, below; over 60 turns of a real village: diplomacy-sim.test.mjs
  assert.deepEqual(Object.fromEntries(Object.entries(by).map(([a, x]) => [a, `${x.topBefore} → ${x.top}`])), {
    none: 'build:3 → build:3', expansionist: 'tile:g → tile:g', fortifier: 'muster:0 → muster:0', scholar: 'research → research', raider: 'train:0 → train:0' });
  assert.ok(by.expansionist.after['train:0'] > by.expansionist.after['build:3'] && by.expansionist.before['train:0'] < by.expansionist.before['build:3'], 'an expansionist now trains before its next building');
  assert.ok(by.scholar.after['muster:0'] > by.scholar.after['build:3'] && by.scholar.before['muster:0'] < by.scholar.before['build:3'], 'a scholar now posts a guard before its next building');
  assert.ok(by.fortifier.after['train:0'] > by.fortifier.after['build:3'] && by.fortifier.before['train:0'] < by.fortifier.before['build:3'], 'a fortifier now trains before its next building');
  assert.ok(by.raider.after['muster:0'] > by.raider.after['build:3'] && by.raider.before['muster:0'] < by.raider.before['build:3'], 'a raider now forms its host before its next building');
  // every weight is named in the candidate's reason and in the list handed back
  assert.deepEqual(by.fortifier.applied, ['threat:build:Stone', 'threat:train', 'threat:muster', 'against:4', 'with:4'], 'nothing for the nations it is neutral toward');
  assert.match(by.fortifier.list.find(c => c.id === 'muster:0').why, /fortifier: \+1\.3 — diplomacy: a rival \(nation 4\) \+0\.9$/);
  // a hold stays a hold
  for (const x of Object.values(by)) assert.deepEqual(x.list.find(c => c.id === 'expedition').held, ['no host']);
});

test('R2 an order that names a nation is weighed by the stance toward it: the raider is struck first, a friend is spared, trade follows friendship', () => {
  // nation 4 raided me; nation 2 is being hit by nation 4 too (a friend); nation 5 is nobody to me
  for (const a of VOICES) {
    const st = note(note(null, 20, [raid(20)], a), 21, [{ bell: 21, kind: 'siege', from: 4, to: 2 }, { bell: 21, kind: 'aid', from: 2, to: 0 }], a);
    const x = scored(a, st, 21);
    assert.equal(x.before['strike:4'], x.before['strike:2'], 'the same before any memory');
    assert.ok(x.after['strike:4'] > x.after['strike:5'], `${a}: the rival before a stranger`);
    assert.ok(x.after['strike:5'] > x.after['strike:2'], `${a}: a stranger before a friend`);
    assert.ok(x.after['trade:2'] > x.after['trade:4'], `${a}: trade with the friend, not the rival`);
    assert.ok(x.delta['strike:2'] < 0 && x.delta['trade:4'] < 0 && x.delta['trade:2'] > 0);
  }
  // how hard: a raider strikes its rival the hardest, a scholar the least; a scholar favours the friend the most
  const d = (a, id) => { const st = note(note(null, 20, [raid(20)], a), 21, [{ bell: 21, kind: 'siege', from: 4, to: 2 }, { bell: 21, kind: 'aid', from: 2, to: 0 }], a); return scored(a, st, 21).delta[id]; };
  assert.ok(d('raider', 'strike:4') > d('expansionist', 'strike:4') && d('expansionist', 'strike:4') > d('fortifier', 'strike:4') && d('scholar', 'strike:4') > 0);
  assert.ok(d('scholar', 'trade:2') > d('raider', 'trade:2'));
  assert.ok(d('scholar', 'strike:4') === 0.6, 'a scholar joins the coalition against the nation that troubles its friend (0.1 + 0.5)');
  // piling on: the same rival, weakened by a third nation, is struck harder by a raider and an expansionist only
  for (const [a, more] of [['raider', 0.6], ['expansionist', 0.5], ['fortifier', 0], ['scholar', 0]]) {
    const fresh = note(null, 20, [raid(20)], a), weak = note(fresh, 21, [{ bell: 21, kind: 'capture', from: 5, to: 4 }], a);
    const delta = Math.round((scored(a, weak, 21).after['strike:4'] - scored(a, fresh, 21).after['strike:4']) * 100) / 100;
    assert.equal(delta, more, `${a} piles on by ${more}`);
  }
});

test('R3 the reaction follows the memory: half as strong while only wary, gone when the grudge is; at peace beside a friend a scholar studies and an expansionist spreads', () => {
  const st = note(null, 20, [raid(20)], 'fortifier');
  const at = bell => scored('fortifier', st, bell);
  assert.equal(D.stanceToward(st, 4, { bell: 20, archetype: 'fortifier' }), 'rival');
  assert.deepEqual([at(20).delta['muster:0'], at(20).delta['train:0']], [0.9, 0.6]);
  assert.equal(D.stanceToward(st, 4, { bell: 32, archetype: 'fortifier' }), 'wary');
  assert.deepEqual([at(32).delta['muster:0'], at(32).delta['train:0']], [0.45, 0.3]);
  assert.equal(D.stanceToward(st, 4, { bell: 50, archetype: 'fortifier' }), 'neutral');
  assert.deepEqual(at(50).delta, {}, 'no grudge left: the village decides as it did before the raid');
  assert.deepEqual(at(50).applied, []);
  assert.deepEqual(at(50).after, at(50).before);
  // a friend and nobody to fear
  const calm = a => scored(a, note(null, 20, [{ bell: 20, kind: 'aid', from: 2, to: 0 }], a), 20).delta;
  assert.deepEqual(calm('scholar'), { research: 0.3, 'strike:2': -0.8, 'trade:2': 0.6 });
  assert.deepEqual(calm('expansionist'), { 'tile:g': 0.2, 'strike:2': -0.4, 'trade:2': 0.3 });
  assert.deepEqual(calm('raider'), { 'strike:2': -0.2, 'trade:2': 0.1 }, 'a raider spares a friend only a little');
  // a fortifier with a rival spends its deep reserve on the guard; nobody else's goal moves, and it comes back with the peace
  const goal = Object.freeze({ growth: 1, use: 0.2, planDepth: 2, reserve: 120 });
  assert.deepEqual(D.goalUnder(goal, st, { bell: 20, archetype: 'fortifier' }), { ...goal, reserve: 60 });
  assert.equal(D.goalUnder(goal, st, { bell: 32, archetype: 'fortifier' }), goal, 'only wary: the reserve is whole again');
  for (const a of [null, 'raider', 'expansionist', 'scholar']) assert.equal(D.goalUnder(goal, note(null, 20, [raid(20)], a), { bell: 20, archetype: a }), goal);
});

// ------------------------------------------------------------------ V: the voice
/** The pools a resident can hit twice running (join and home are said once in a world). */
const REPEATING = ['build', 'train', 'muster', 'harvest', 'research', 'land', 'stance'];

test('V1 every line a resident can say twice running has another way to be said, with another opening — in each voice', () => {
  const index = N.templateIndex();
  const pools = new Map();
  for (const t of index) { const k = t.id.replace(/\.\d+$/, ''); pools.set(k, [...(pools.get(k) ?? []), t]); }
  let checked = 0;
  for (const [k, pool] of pools) {
    const [voice, kind] = k.split('.');
    if (voice === 'ctx') { assert.ok(pool.length >= 2, `${k}: two context sentences`); continue; }
    if (!REPEATING.includes(kind)) continue;
    assert.ok(pool.length >= 2, `${k}: ${pool.length} line(s)`);
    assert.equal(new Set(pool.map(t => t.open)).size, pool.length, `${k}: openings ${pool.map(t => t.open).join(' | ')}`);
    checked++;
  }
  assert.equal(checked, 7 + 4 * (6 + 3), 'plain: 7 pools; each archetype: 6 and its three stances');
  for (const c of N.CONTEXT_NAMES) for (const v of ['plain', ...ARCHETYPE_NAMES]) assert.ok(pools.has(`ctx.${c}.${v}`), `${c} in the ${v} voice`);
  assert.deepEqual(N.CONTEXT_NAMES, Object.keys(D.CONTEXT_KINDS));
  // no two templates read the same, in either language (so a different template is a different sentence)
  assert.equal(new Set(index.map(t => t.id)).size, index.length);
  assert.equal(new Set(index.map(t => t.en)).size, index.length);
  assert.equal(new Set(index.map(t => t.ja)).size, index.length);
  assert.equal(index.length, N.allTemplates().length);
});

/** A line's English opening as shown (its first two words) and its Japanese skeleton (names, numbers and goods taken out). */
const openShown = en => en.toLowerCase().split(/\s+/).slice(0, 2).join(' ');
const NAMES_JA = [...N.NATION_NAMES.map(n => n.ja), '食料', '木材', '鉱石', '科学', '石', '金', '蓄え'];
const skeletonJa = ja => NAMES_JA.reduce((s, n) => s.replaceAll(n, '◯'), ja).replace(/[0-9]+/g, '#');
const NAMES_EN = [...N.NATION_NAMES.map(n => n.en), 'food', 'wood', 'stone', 'ore', 'gold', 'science', 'its stores'];
const skeletonEn = en => NAMES_EN.reduce((s, n) => s.replaceAll(n, '◯'), en).replace(/[0-9]+/g, '#');
/** → the pairs of lines running that repeat: the template, the opening, the sentence or its pattern, in either language. */
function repeats(lines) {
  const bad = [];
  for (let i = 1; i < lines.length; i++) {
    const a = lines[i - 1], b = lines[i];
    if (a.tpl === b.tpl) bad.push(`template ${b.tpl} twice (line ${i})`);
    if (openShown(a.en) === openShown(b.en)) bad.push(`opening "${openShown(b.en)}" twice (line ${i})`);
    if (a.en === b.en || a.ja === b.ja) bad.push(`the same sentence twice (line ${i}): ${b.en}`);
    if (skeletonEn(a.en) === skeletonEn(b.en) || skeletonJa(a.ja) === skeletonJa(b.ja)) bad.push(`the same pattern twice (line ${i}): ${b.en} / ${b.ja}`);
  }
  return bad;
}

test('V2 the hardest case — the same kind of event 40 times in a row, in every voice, for every repeating kind: no two lines running repeat (EN and JA)', async () => {
  let lines = 0;
  for (const a of VOICES) for (const kind of REPEATING) for (const stance of kind === 'stance' ? ['friendly', 'wary', 'hostile'] : [null]) {
    const n = N.createNarrator({ id: `v2-${a}`, nation: 2, archetype: a });
    const said = [];
    for (let bell = 1; bell <= 40; bell++) {
      const line = await n.say({ kind, bell, resource: 'Stone', n: 200, ...(stance ? { other: 4, stance } : {}) });
      said.push({ ...line, tpl: n.recent().at(-1).tpl });
    }
    assert.deepEqual(repeats(said), [], `${a} ${kind} ${stance ?? ''}`);
    assert.ok(new Set(said.map(l => l.en)).size >= 2);
    lines += said.length;
  }
  assert.equal(lines, 5 * 9 * 40);
});

test('V3 a mixed chronicle of 240 events per voice (what a resident does over a day, in a fixed shuffled order): no two lines running repeat; the first line is the seed\'s own choice', async () => {
  for (const a of VOICES) {
    const n = N.createNarrator({ id: `v3-${a}`, nation: 1, archetype: a });
    const said = [];
    for (let bell = 1; bell <= 240; bell++) {
      const h = N.hash32(`mix|${a}|${bell}`);
      const kind = REPEATING[h % REPEATING.length];
      const e = { kind, bell, resource: ['Food', 'Wood', 'Stone', 'Ore', 'Gold'][(h >>> 4) % 5], n: 100 * (1 + ((h >>> 8) % 4)), ...(kind === 'stance' ? { other: [0, 2, 3, 4, 5][(h >>> 12) % 5], stance: ['friendly', 'wary', 'hostile'][(h >>> 16) % 3] } : {}) };
      const line = await n.say(e);
      if (bell === 1) assert.deepEqual({ en: line.en, ja: line.ja }, N.templateLine({ id: `v3-${a}`, nation: 1, archetype: a, event: e }), 'nothing remembered: the line templateLine has always given');
      said.push({ ...line, tpl: n.recent().at(-1).tpl });
    }
    assert.deepEqual(repeats(said), [], String(a));
    assert.ok(n.recent().length <= N.RECENT_MAX);
  }
});

test('V4 the memory is bounded, survives a restart, and the lines on disk keep their shape', async () => {
  const t = tmp();
  try {
    const first = N.createNarrator({ id: 'v4', nation: 3, archetype: 'raider', dir: t.dir, now: () => Date.UTC(2026, 11, 24, 3) });
    for (let bell = 1; bell <= 20; bell++) await first.say({ kind: 'train', bell, n: 100 });
    assert.equal(first.recent().length, N.RECENT_MAX, 'only the last 8 are remembered');
    const last = first.recent().at(-1);
    const kept = JSON.parse(readFileSync(path.join(t.dir, 'voice-recent.json'), 'utf8'));
    assert.deepEqual(kept, { schema: N.RECENT_SCHEMA, recent: first.recent() });
    assert.ok(Buffer.byteLength(JSON.stringify(kept)) < 1024);
    // the lines themselves are as PR #903 wrote them (the supervisor and the page read these)
    const latest = JSON.parse(readFileSync(path.join(t.dir, 'voice-latest.json'), 'utf8'));
    assert.deepEqual(Object.keys(latest), ['schema', 'at', 'bell', 'kind', 'nation', 'archetype', 'by', 'en', 'ja', 'usd', 'why']);
    assert.equal(readFileSync(path.join(t.dir, 'voice.jsonl'), 'utf8').trim().split('\n').length, 20);
    // a restart: the next line is not the one said before the stop
    const again = N.createNarrator({ id: 'v4', nation: 3, archetype: 'raider', dir: t.dir });
    assert.deepEqual(again.recent(), first.recent());
    const peek = again.template({ kind: 'train', bell: 21, n: 100 });
    const line = await again.say({ kind: 'train', bell: 21, n: 100 });
    assert.deepEqual({ en: line.en, ja: line.ja }, peek, 'template() says what say() will, without saying it');
    assert.notEqual(again.recent().at(-1).tpl, last.tpl);
    assert.notEqual(line.en, latest.en);
    // a file that cannot be read: nothing remembered, nothing thrown
    const broken = tmp();
    try {
      (await import('node:fs')).writeFileSync(path.join(broken.dir, 'voice-recent.json'), '{not json');
      assert.deepEqual(N.createNarrator({ id: 'v4', nation: 3, archetype: 'raider', dir: broken.dir }).recent(), []);
    } finally { broken.done(); }
    assert.equal(existsSync(path.join(t.dir, 'inference-budget.json')), false, 'no budget, no budget file');
  } finally { t.done(); }
  // a model's line breaks the run: what came before it is not "the line before" any more
  const model = async () => ({ text: JSON.stringify({ en: 'The banners moved at dawn.', ja: '夜明けに旗が動いた。' }), usage: { inputTokens: 300, outputTokens: 40 } });
  const n = N.createNarrator({ id: 'v4m', nation: 3, archetype: 'raider', budget: N.createInferenceBudget({ maxUsdDay: 5 }), complete: model });
  assert.equal((await n.say({ kind: 'train', bell: 1, n: 100 })).by, 'model');
  assert.deepEqual(n.recent(), []);
});

test('V5 the memory\'s context is woven into the line: retaliation, a standoff, a comeback, a coalition, a thaw — each in every voice, and not in every line', async () => {
  const struck = a => note(null, 20, [raid(20)], a);
  const ctx = (a, st, e, bell) => D.diplomaticContext(st, e, { bell, archetype: a });
  for (const a of VOICES) {
    const st = struck(a);
    assert.deepEqual(ctx(a, st, { kind: 'train' }, 21), { name: 'retaliation', other: 4 });
    assert.deepEqual(ctx(a, st, { kind: 'land' }, 21), { name: 'retaliation', other: 4 });
    assert.deepEqual(ctx(a, st, { kind: 'build' }, 21), { name: 'standoff', other: 4 });
    assert.equal(ctx(a, st, { kind: 'harvest' }, 21), null, 'a harvest has nothing to do with it');
    assert.equal(ctx(a, st, { kind: 'stance', other: 2 }, 21), null, 'a line about another nation does not take it');
    // a keep lost: building again is a comeback; the grudge gone: a thaw
    const lost = note(null, 20, [{ bell: 20, kind: 'capture', from: 4, to: 0 }], a);
    assert.deepEqual(ctx(a, lost, { kind: 'build' }, 22), { name: 'comeback', other: 4 });
    assert.deepEqual(ctx(a, lost, { kind: 'train' }, 22), { name: 'retaliation', other: 4 });
    assert.deepEqual(ctx(a, st, { kind: 'stance', other: 4 }, 60), { name: 'thaw', other: 4 });
    // a friend hit by the same enemy
    const co = note(st, 21, [{ bell: 21, kind: 'siege', from: 4, to: 2 }], a);
    assert.deepEqual(ctx(a, co, { kind: 'stance', other: 2 }, 21), { name: 'coalition', other: 2, foe: 4 });
    assert.deepEqual(ctx(a, co, { kind: 'research' }, 21), { name: 'coalition', other: 2, foe: 4 });
  }
  // told: the line about the order, then the context's sentence — naming the nation it is about
  const st = struck('raider');
  const e = D.withContext({ kind: 'train', bell: 21, n: 200 }, st, { bell: 21, archetype: 'raider' });
  assert.deepEqual(e.context, { name: 'retaliation', other: 4 });
  const p = N.templatePick({ id: 'v5', nation: 0, archetype: 'raider', event: e });
  const plain = N.templatePick({ id: 'v5', nation: 0, archetype: 'raider', event: { kind: 'train', bell: 21, n: 200 } });
  assert.equal(p.context, 'retaliation');
  assert.ok(p.en.startsWith(`${plain.en} `) && p.en.includes('Ember') && p.en.includes('Aster'), p.en);
  assert.ok(p.ja.startsWith(plain.ja) && p.ja.includes('エンバー') && p.ja.includes('アステル'), p.ja);
  // every context, in every voice, with every sentence: both nations named, both languages, short enough
  let n = 0;
  for (const a of VOICES) for (const name of N.CONTEXT_NAMES) for (const kind of D.CONTEXT_KINDS[name]) for (let bell = 0; bell < 12; bell++) {
    const ev = { kind, bell, resource: 'Stone', n: 3000, ...(kind === 'stance' ? { other: 3, stance: 'wary' } : {}), context: { name, other: 3, foe: 5 } };
    const x = N.templatePick({ id: 'v5', nation: 1, archetype: a, event: ev });
    assert.equal(x.context, name, `${a} ${name} ${kind}`);
    assert.ok(x.en.includes('Dunmar') && x.ja.includes('ダンマール') && x.en.includes('Borealis') && x.ja.includes('ボレアリス'), x.en);
    if (name === 'coalition') assert.ok(x.en.includes('Fjordal') && x.ja.includes('フィヨルダル'), x.en);
    assert.ok([...x.en].length <= N.NARRATOR_DEFAULTS.lineMax && [...x.ja].length <= N.NARRATOR_DEFAULTS.lineMax, `${[...x.en].length}: ${x.en}`);
    assert.ok(!/\{\w+\}|undefined|NaN/.test(x.en + x.ja) && !FORBIDDEN.test(x.en) && !FORBIDDEN.test(x.ja) && JAPANESE.test(x.ja) && !JAPANESE.test(x.en));
    n++;
  }
  assert.equal(n, 5 * (3 + 3 + 3 + 5 + 4) * 12);
  // not in every line: 30 trainings under the same grudge — the context comes back, but never in two lines running,
  // and never with the sentence of its last telling
  const nar = N.createNarrator({ id: 'v5n', nation: 0, archetype: 'raider' });
  const said = [];
  for (let bell = 21; bell <= 50; bell++) { const line = await nar.say(D.withContext({ kind: 'train', bell, n: 100 }, st, { bell, archetype: 'raider' })); said.push({ ...line, ...nar.recent().at(-1) }); }
  const withCtx = said.filter(l => l.context);
  assert.ok(withCtx.length >= 6 && withCtx.length <= 12, `${withCtx.length} of 30 lines carry it`);
  assert.deepEqual([...new Set(withCtx.map(l => l.context))], ['retaliation', 'standoff'], 'while a rival: the answer to the raid; once only wary: the border');
  for (let i = 1; i < said.length; i++) assert.ok(!(said[i].context && said[i - 1].context), 'two lines running with a context');
  for (let i = 1; i < withCtx.length; i++) assert.notEqual(withCtx[i].clause, withCtx[i - 1].clause);
  assert.deepEqual(repeats(said), []);
  // a context the event's kind does not fit, an unknown one, one with no nation: the plain line
  for (const context of [{ name: 'thaw', other: 4 }, { name: 'gossip', other: 4 }, { name: 'retaliation' }, 'retaliation', null]) {
    const x = N.templatePick({ id: 'v5', nation: 0, archetype: 'raider', event: { kind: 'train', bell: 21, n: 200, context } });
    assert.deepEqual([x.en, x.context, x.clause], [plain.en, null, null]);
  }
});

test('V6 who it speaks about: the nation on its mind every other time, in the memory\'s stance; without a memory the rotation and the day\'s mood, as before', () => {
  const now = () => Date.UTC(2026, 11, 24, 3);
  const n = N.createNarrator({ id: 'v6', nation: 0, archetype: 'scholar', now });
  const every = N.NARRATOR_DEFAULTS.stanceEveryBells;
  const st = note(null, 70, [raid(70)], 'scholar');
  const before = [0, 1, 2, 3, 4, 5, 6, 7].map(k => n.stanceEvent(72 + k * every));
  const after = [0, 1, 2, 3, 4, 5, 6, 7].map(k => n.stanceEvent(72 + k * every, note(st, 72 + k * every, [raid(72 + k * every)], 'scholar')));
  assert.ok(before.every(e => !('context' in e) && Object.keys(e).join() === 'kind,bell,other,stance'), 'no memory: the event PR #903 made');
  assert.deepEqual(n.stanceEvent(72, null), before[0]);
  assert.deepEqual(n.stanceEvent(72, { schema: 'other' }), before[0], 'a memory that cannot be read is no memory');
  // with the raider on its mind: every other stance line is about nation 4, and hostile whatever the day's mood
  assert.deepEqual(after.map((e, k) => (k % 2 === 0 ? e.other : null)).filter(x => x !== null), [4, 4, 4, 4]);
  assert.deepEqual(after.filter((_, k) => k % 2 === 1).map(e => e.other), before.filter((_, k) => k % 2 === 1).map(e => e.other), 'the other times: the rotation');
  assert.ok(after.filter(e => e.other === 4).every(e => e.stance === 'hostile'));
  assert.ok(after.length > before.filter(e => e.other === 4).length * 2, 'it speaks of nation 4 more than the rotation alone would');
  // a nation it is neutral toward keeps the day's mood
  for (let k = 1; k < 8; k += 2) if (after[k].other !== 4) assert.equal(after[k].stance, before[k].stance);
  assert.deepEqual(N.voiceStance('rival'), 'hostile');
  assert.deepEqual(['wary', 'cordial', 'ally', 'neutral'].map(N.voiceStance), ['wary', 'friendly', 'friendly', null]);
  // the model's prompt carries the context in public words only
  const prompt = N.narratorPrompt({ nation: 0, archetype: 'scholar', event: { kind: 'train', bell: 73, n: 100, context: { name: 'retaliation', other: 4 } } });
  assert.match(prompt, /"context":"retaliation","contextNation":"Ember"/);
  assert.ok(!/-?\d{3}/.test(prompt.replace(/"troops":100/, '')), 'no number of the memory');
});

// ------------------------------------------------------------------ G: the war digest's highlights
const took = (bell, to, from) => ({ bell, kind: 'taken', from, to, nations: [from, to] });
const kinds = evs => N.digestHighlights(evs).map(h => `${h.kind}:${h.a}${h.b === null ? '' : `>${h.b}`}×${h.n}`);

test('G1 the highlights: a streak, a streak broken, a blow answered, a comeback, a feud, a nation spreading', () => {
  assert.deepEqual(kinds([took(1, 0, 1)]), [], 'one capture is no story yet');
  assert.deepEqual(kinds([took(1, 0, 1), took(2, 0, 2)]), ['streak:0×2']);
  assert.deepEqual(kinds([took(1, 0, 1), took(2, 0, 2), took(3, 0, 3)]), ['streak:0×3']);
  // nation 4 ends the run of nation 0
  assert.deepEqual(kinds([took(1, 0, 1), took(2, 0, 2), took(5, 4, 0)]), ['streak-broken:0>4×2']);
  // nation 1 lost a keep to nation 0, then took one back from it: a blow answered
  assert.deepEqual(kinds([took(1, 0, 1), took(4, 1, 0)]), ['revenge:1>0×1']);
  // nation 1 lost to nation 0, then took from nation 2: back on its feet — a turning point
  assert.deepEqual(kinds([took(1, 0, 1), took(4, 1, 2)]), ['comeback:1>2×1']);
  // three meetings of the same two: a feud (clashes and sieges count)
  assert.deepEqual(kinds([{ bell: 1, kind: 'clash', nations: [2, 3] }, { bell: 2, kind: 'contest', from: 3, to: 2, nations: [3, 2] }, { bell: 3, kind: 'clash', nations: [3, 2] }]), ['feud:2>3×3']);
  // three villages founded
  assert.deepEqual(kinds([1, 2, 3].map(bell => ({ bell, kind: 'founded', to: 5, nations: [5] }))), ['spread:5×3']);
  // a castle changing hands is a capture; a castle taken from nobody still counts for the run
  assert.deepEqual(kinds([{ bell: 1, kind: 'castle', from: null, to: 3, nations: [3] }, { bell: 2, kind: 'castle', from: 1, to: 3, nations: [1, 3] }]), ['streak:3×2']);
  // the newest first; junk left out; the same events, the same list
  const story = [took(1, 0, 1), took(2, 0, 2), took(3, 0, 3), took(6, 1, 0), took(7, 1, 2), null, { kind: 'taken' }, { bell: 8, kind: 'taken', from: 1, to: 99 }, ...[4, 5, 9].map(bell => ({ bell, kind: 'founded', to: 5, nations: [5] }))];
  assert.deepEqual(kinds(story), ['spread:5×3', 'streak:1×2', 'streak-broken:0>1×3', 'revenge:1>0×1']);
  assert.deepEqual(N.digestHighlights([...story].reverse().sort((x, y) => (x?.bell ?? 0) - (y?.bell ?? 0))), N.digestHighlights(story));
  assert.deepEqual(N.digestHighlights(null), []);
});

test('G2 the lines: both languages, the nations by name, at most four — and from one digest to the next no template is said twice running', () => {
  const story = [took(1, 0, 1), took(2, 0, 2), took(3, 0, 3), took(6, 1, 0), took(7, 1, 2), ...[4, 5, 9].map(bell => ({ bell, kind: 'founded', to: 5, nations: [5] }))];
  const d = N.digestLines(story, { seed: 'world-4' });
  assert.deepEqual(d.lines.map(l => l.kind), ['spread', 'streak', 'streak-broken', 'revenge']);
  assert.match(d.lines[0].en, /Fjordal/); assert.match(d.lines[0].ja, /フィヨルダル/);
  assert.match(d.lines[2].en, /Aster/); assert.match(d.lines[2].en, /Borealis/); assert.equal(d.lines[2].n, 3);
  assert.deepEqual(d.recent, d.lines.map(l => l.tpl));
  assert.deepEqual(N.digestLines(story, { seed: 'world-4' }), d, 'the same events and seed: the same lines');
  // a world where the same thing keeps happening: nation 0 takes a keep every turn for 30 turns. The streak's line
  // is told 29 times — never with the template of the telling before, and every way of saying it is used.
  let recent = []; const told = [];
  for (let turn = 2; turn <= 30; turn++) {
    const evs = Array.from({ length: turn }, (_, i) => took(i + 1, 0, 1 + (i % 5)));
    const x = N.digestLines(evs, { seed: 'world-4', recent });
    assert.ok(x.lines.length <= N.DIGEST_HIGHLIGHT_LIMITS.lines && x.recent.length <= N.RECENT_MAX);
    const streak = x.lines.find(l => l.kind === 'streak');
    assert.ok(streak && streak.n === turn, `turn ${turn}`);
    told.push(streak); recent = x.recent;
  }
  for (let i = 1; i < told.length; i++) { assert.notEqual(told[i].tpl, told[i - 1].tpl, `digest ${i}`); assert.notEqual(skeletonEn(told[i].en), skeletonEn(told[i - 1].en)); assert.notEqual(skeletonJa(told[i].ja), skeletonJa(told[i - 1].ja)); }
  assert.equal(new Set(told.map(l => l.tpl)).size, 3);
  // inside one digest too: four lines, four templates
  assert.equal(new Set(d.lines.map(l => l.tpl)).size, d.lines.length);
  // every kind has three ways, all different in both languages
  const all = N.allDigestTemplates();
  assert.equal(all.length, N.DIGEST_HIGHLIGHT_KINDS.length * 3);
  assert.equal(new Set(all.map(t => t[0])).size, all.length);
  assert.equal(new Set(all.map(t => t[1])).size, all.length);
});

// ------------------------------------------------------------------ W: no forbidden word; K: no package
test('W1 no forbidden word, control character, markup, link or unfilled place in any template, context sentence or digest line — EN and JA', () => {
  const all = [...N.allTemplates(), ...N.allDigestTemplates()];
  assert.equal(all.length, 146 + 18);
  for (const [en, ja] of all) {
    for (const s of [en, ja]) {
      assert.ok(!FORBIDDEN.test(s), s);
      assert.ok(!N.FORBIDDEN_WORDS.test(s), s);
      // eslint-disable-next-line no-control-regex
      assert.ok(!/[\u0000-\u001f\u007f<>]|https?:|www\./i.test(s), s);
    }
    assert.ok(JAPANESE.test(ja) && !JAPANESE.test(en), `${en} / ${ja}`);
    // the same places in both languages
    const places = s => [...s.matchAll(/\{(\w+?)(?:Ja)?\}/g)].map(m => m[1]).sort().join();
    assert.equal(places(en), places(ja), `${en} / ${ja}`);
  }
  // the words a model's line is refused for now include the Japanese for both
  for (const w of ['Open your wallet', 'connect now', 'Sign-up today', 'ウォレットを開く', 'サインアップする']) assert.ok(N.FORBIDDEN_WORDS.test(w), w);
  assert.equal(N.cleanLine(JSON.stringify({ en: 'A fine day.', ja: 'サインアップの日。' })), null);
  // every digest line, filled for every pair of nations
  for (const k of N.DIGEST_HIGHLIGHT_KINDS) for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) {
    if (a === b) continue;
    const evs = { streak: [took(1, a, b), took(2, a, b)], 'streak-broken': [took(1, a, 6), took(2, a, 6), took(3, b, a)], revenge: [took(1, b, a), took(2, a, b)], comeback: [took(1, b, a), took(2, a, (b + 1) % 6 === a ? (b + 2) % 6 : (b + 1) % 6)],
      feud: [1, 2, 3].map(bell => ({ bell, kind: 'clash', nations: [a, b] })), spread: [1, 2, 3].map(bell => ({ bell, kind: 'founded', to: a, nations: [a] })) }[k];
    for (const seed of ['s1', 's2', 's3']) for (const l of N.digestLines(evs, { seed }).lines) {
      assert.ok(!FORBIDDEN.test(l.en) && !FORBIDDEN.test(l.ja) && !/\{\w+\}|undefined|NaN/.test(l.en + l.ja), l.en);
      assert.ok(l.en.includes(N.NATION_NAMES[l.a].en) && l.ja.includes(N.NATION_NAMES[l.a].ja), l.en);
    }
  }
});

test('K1 the memory imports nothing; the voice only node:fs, node:path, the archetypes and the memory; this test reaches no npm package', () => {
  // (line comments first: a `/*` inside one — a path like /h/overview/* — must not open a block that swallows the imports)
  const code = f => readFileSync(f, 'utf8').replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  const named = src => [...src.matchAll(/(?:^|[;\s])(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]|(?:^|[;\s])import\s*['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]\s*\)/gm)].map(m => m[1] ?? m[2] ?? m[3]);
  const here = path.dirname(fileURLToPath(import.meta.url));
  assert.deepEqual(named(code(path.join(here, '../resident/diplomacy.mjs'))), []);
  assert.deepEqual(named(code(path.join(here, '../resident/personality.mjs'))), []);
  assert.deepEqual(named(code(path.join(here, '../resident/narrator.mjs'))).sort(), ['./diplomacy.mjs', './personality.mjs', 'node:fs', 'node:path']);
  const seen = new Set(), packages = [];
  const walk = f => {
    if (seen.has(f)) return;
    seen.add(f);
    for (const spec of named(code(f))) {
      if (spec.startsWith('node:')) continue;
      if (!spec.startsWith('.')) { packages.push(`${spec} <- ${f}`); continue; }
      const t = path.resolve(path.dirname(f), spec);
      assert.ok(existsSync(t), `${spec} <- ${f}`);
      if (/\.mjs$/.test(t)) walk(t);
    }
  };
  walk(fileURLToPath(import.meta.url));
  assert.deepEqual(packages, []);
  assert.deepEqual([...seen].map(f => path.basename(f)).sort(), ['diplomacy.mjs', 'diplomacy.test.mjs', 'narrator.mjs', 'personality.mjs']);
  // and nothing in the memory reads a clock or rolls a die
  assert.ok(!/Date\.now|new Date|Math\.random|process\.|globalThis|fetch\(/.test(code(path.join(here, '../resident/diplomacy.mjs'))));
});
