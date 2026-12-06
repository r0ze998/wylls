// test-gaps-55 (#525 fix-lp65, owner Q-LP65-1 (a) + Q-LP65-3 (a); #526 fix-lp65-2, owner Q-FLP652-1 (a)): breaks of the
// merged code that left every key-free suite green (reports/test-gaps-55.md, the L / C / A / W breaks):
//   #526  liveworld.mjs goal record `arriving` — an entry for the castle's own holder, an entry kept after its turn was
//         resolved; goalhud.mjs — count-only for a line that is not the castles' line, not count-only once the castles'
//         own hold is full, an arrival matched by province column alone or on another tile, an arrival on a castle the
//         player holds but does not count (its own home castle);
//   #525  count-only skipped when the player's own reached path is the castles, or when the earlier rival is the first
//         or the last nation; the tie note for a `tied` list of one, for a chosen nation outside the list, for a chosen
//         nation below the top.
// The seeded game is fix-lp65-2's (the walletless demo as boot.mjs makes it, the player Fjordal, a 160-troop host on
// every foreign castle at turn 101). Nothing here pins that game's course: the `arriving` checks are properties every
// look of any game must hold, read against the same record's castles and the province's own resolve counter.
// Key-free: no browser, no network, no key.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import * as H from '../demo/src/goalhud.mjs';

const ME = 5;
const own = (g, t = H.TEXT.en) => H.raceLine(H.raceModel(g), t).split(' · ').pop();
const ck = c => `${c.p},${c.q},${c.tile}`;
async function game() {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true, travelers: true, camps: true,
    goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, turn: 12, delay: 3, landMs: 400, wall: () => real });
  live.seen(); real += 4000; live.clock();
  assert.equal(live.testPlay.join(ME).ok, true);
  real += 6000; live.clock();
  const looks = [];
  let placed = false, g;
  for (let i = 0; i < 2000; i++) {
    real += 1200; live.clock();
    g = live.goal();
    // the province's own resolve counter (the next turn it will resolve), for every castle an arrival is listed on
    const resolvedNext = Object.fromEntries((g.arriving ?? []).map(a => [ck(a), live.province(a.p, a.q).resolvedNext]));
    looks.push({ into: live.summary().into, g, resolvedNext });
    if (!placed && g.turn >= 101) { placed = true; for (const c of g.castles.filter(c => c.nation !== ME)) assert.equal(live.testPlay.placeHost({ p: c.p, q: c.q, tile: c.tile }, 160).ok, true); }
    if (g.result) break;
  }
  return { looks };
}
const G = await game();

test('#526 the goal record\'s `arriving`: every entry is an unresolved arrival of a nation that does not hold that castle', () => {
  let entries = 0;
  for (const x of G.looks) {
    assert.ok(Array.isArray(x.g.arriving), `t${x.g.turn}: the record always carries the list`);
    for (const a of x.g.arriving) {
      entries++;
      assert.deepEqual(Object.keys(a).sort(), ['bell', 'nation', 'p', 'q', 'tile']);
      const c = x.g.castles.find(y => ck(y) === ck(a));
      assert.ok(c, `t${x.g.turn}: ${JSON.stringify(a)} is on a castle of the record (province and tile)`);
      assert.ok(Number.isInteger(a.nation) && a.nation >= 0 && a.nation < 6);
      assert.notEqual(a.nation, c.holder, `t${x.g.turn}+${x.into}: the holder's own host reaching its castle is no arrival to wait for (${JSON.stringify(a)})`);
      assert.ok(Number.isInteger(a.bell) && a.bell < x.g.turn, `t${x.g.turn}: a march is revealed after its arrival turn (${a.bell})`);
      assert.ok(a.bell >= x.resolvedNext[ck(a)], `t${x.g.turn}+${x.into}: turn ${a.bell} of province ${a.p},${a.q} is resolved (next ${x.resolvedNext[ck(a)]}) — the entry is gone with it`);
    }
    assert.equal(new Set(x.g.arriving.map(a => `${ck(a)},${a.bell},${a.nation}`)).size, x.g.arriving.length, 'no entry twice');
  }
  assert.ok(entries > 100, `the game has arrivals to read (${entries} entries over its looks)`);
});

test('#526 `arriving` is complete: every castle a march took was listed — its castle, its turn, its nation — until the look before it changed hands', () => {
  let taken = 0;
  for (let i = 1; i < G.looks.length; i++) {
    const prev = G.looks[i - 1].g, cur = G.looks[i].g;
    for (const c of cur.castles) {
      const was = prev.castles.find(y => ck(y) === ck(c));
      if (was.holder === c.holder || c.holder === ME) continue;   // (the player's castles are the test's own placeHost: no march)
      taken++;
      const want = { p: c.p, q: c.q, tile: c.tile, bell: c.since, nation: c.holder };
      assert.ok(prev.arriving.some(a => JSON.stringify(a) === JSON.stringify(want)), `t${cur.turn}+${G.looks[i].into}: ${JSON.stringify(want)} took the castle; the look before listed ${JSON.stringify(prev.arriving)}`);
      assert.ok(!cur.arriving.some(a => ck(a) === ck(c) && a.bell <= c.since), 'resolved: gone from the list in the same look');
      assert.equal(cur.turn, c.since + 2, 'the battle comes two turns after the arrival (the reveal window and the seed)');
    }
  }
  assert.ok(taken >= 8, `castles changed hands by march ${taken} times`);
  // an arrival is listed from the turn after it (its reveal), never in its own turn
  const first = new Map();
  for (const x of G.looks) for (const a of x.g.arriving) { const k = `${ck(a)},${a.bell},${a.nation}`; if (!first.has(k)) first.set(k, x.g.turn); }
  for (const [k, t] of first) assert.equal(t, Number(k.split(',')[3]) + 1, k);
});

test('#526 liveworld reads the arrival slots of the castle\'s own tile, for nations other than its holder (source)', () => {
  // (an arrival on another tile of the castle's province fights nobody on the castle: the seeded games have such
  //  marches — camps, land — and no record field tells them from a beaten assault, so the tile rule is pinned as text)
  const src = readFileSync(new URL('../screens/liveworld.mjs', import.meta.url), 'utf8');
  assert.match(src, /for \(let ab = pv\.resolvedNext; ab <= b; ab\+\+\) for \(const s of slotsOf\(c\.p, c\.q, ab\)\) if \(s\.tile === c\.tile && s\.faction !== c\.holder\) arriving\.push\(\{ p: c\.p, q: c\.q, tile: c\.tile, bell: ab, nation: s\.faction \}\);/);
});

// a look of turn 119: the player holds and counts three foreign castles (hold full at 121); Borealis's arrival of 118 on
// one of them is revealed, not resolved
const g119 = G.looks.find(x => x.g.turn === 119 && x.g.arriving.length).g;
const A = g119.arriving[0], MINE = g119.progress.find(x => x.nation === ME);
const reachAt = (g, at) => ({ ...g, progress: g.progress.map(x => (x.nation === ME ? { ...x, reachAt: at } : x)) });

test('#526 the look: three counted castles, one under a revealed arrival', () => {
  assert.equal(MINE.castles.length, 3);
  assert.ok(MINE.castles.some(c => ck(c) === ck(A)));
  assert.notEqual(A.nation, ME);
  assert.equal(H.castleUnderArrival(g119), true);
  assert.equal(own(g119), 'You: hold 3/3 flag castles');
  assert.equal(own({ ...g119, arriving: [] }), `You: hold 3/3 flag castles, about ${MINE.reachAt - 119} turns`);
});

test('#526 castleUnderArrival matches the whole place — province column, row and tile — against the castles the COUNT holds', () => {
  const other = MINE.castles.find(c => ck(c) !== ck(A));
  // the same column, another row; the same row, another column; the same province, another tile
  for (const [why, a] of [['another row', { ...A, q: A.q + 7 }], ['another column', { ...A, p: A.p + 7 }], ['another tile', { ...A, tile: A.tile + 1 }],
    ['column of one counted castle, row of another', { ...A, p: A.p, q: other.q === A.q ? A.q + 7 : other.q }]]) {
    if (MINE.castles.some(c => ck(c) === ck(a))) continue;
    assert.equal(H.castleUnderArrival({ ...g119, arriving: [a] }), false, why);
    assert.equal(own({ ...g119, arriving: [a] }), own({ ...g119, arriving: [] }), why);
  }
  // each counted castle counts
  for (const c of MINE.castles) assert.equal(H.castleUnderArrival({ ...g119, arriving: [{ p: c.p, q: c.q, tile: c.tile, bell: 118, nation: 0 }] }), true);
  // a castle the player HOLDS but the count does not hold — its own home castle (liveworld: `progress[].castles` are the
  // captured ones): a rival's arrival there does not touch the counted three
  const home = g119.castles.find(c => c.nation === ME);
  assert.ok(home && !MINE.castles.some(c => ck(c) === ck(home)));
  const atHome = { ...g119, castles: g119.castles.map(c => (c === home ? { ...c, holder: ME } : c)), arriving: [{ p: home.p, q: home.q, tile: home.tile, bell: 118, nation: 2 }] };
  assert.equal(H.castleUnderArrival(atHome), false);
  assert.equal(own(atHome), own({ ...g119, arriving: [] }));
  // no progress row for the player (a record before the goal is posted): nothing counted
  assert.equal(H.castleUnderArrival({ ...g119, progress: [] }), false);
});

test('#526 count only also when the castles\' own hold is already full (no "being confirmed" while the arrival stands)', () => {
  const full = reachAt(g119, 119);
  assert.equal(own({ ...full, arriving: [] }), 'You: hold 3/3 flag castles, being confirmed');
  assert.equal(H.raceModel({ ...full, arriving: [] }).you.left, 0);
  assert.equal(own(full), 'You: hold 3/3 flag castles');
  assert.doesNotMatch(own(full, H.TEXT.ja), /確かめています|約/);
  assert.match(own({ ...full, arriving: [] }, H.TEXT.ja), /確かめています/);
});

// a small record: the player held the unexplored marker its whole hold (full at turn 40), one rival's flag castles
// reached at `rivalAt`
const mini = (player, rival, rivalAt, more = {}) => ({ v: 1, kind: 'demo-goal', player, turn: 41, need: 3, posted: 0, result: null, castles: [], rules: { holdBells: 20 }, favours: g119.favours, paths: ['territory', 'exploration'],
  progress: [0, 1, 2, 3, 4, 5].map(n => ({ nation: n, held: n === rival ? 3 : 0, own: 0, captured: n === rival ? 3 : 0, capturedLong: n === rival ? 3 : 0, reachAt: n === rival ? rivalAt : null, castles: [] })),
  exploration: { ...g119.exploration, rules: { ...g119.exploration.rules, holdBells: 10 }, holder: player, since: 30, held: 10, reach: null }, ...more });

test('#526 only the castles\' line: a player on another path keeps its words though a counted castle is under arrival', () => {
  const c = { p: 0, q: 1, tile: 30 };
  const g = mini(3, 5, null, { arriving: [{ ...c, bell: 40, nation: 1 }] });
  g.progress = g.progress.map(x => (x.nation === 3 ? { ...x, held: 1, captured: 1, castles: [{ ...c, since: 35, from: 35, longAt: 55 }] } : x));
  assert.equal(H.castleUnderArrival(g), true);
  const r = H.raceModel(g);
  assert.equal(r.you.path, 'exploration');
  assert.equal(r.you.late, undefined);
  assert.equal(own(g), 'You: marker 10/10, being confirmed');
});

test('#525 a rival that reached earlier is found whichever nation it is — the first, the last — and whoever the player is', () => {
  assert.equal(g119.favours.length, 6);
  for (let player = 0; player < 6; player++) for (let rival = 0; rival < 6; rival++) {
    if (rival === player) continue;
    assert.equal(H.ownReachTurn(mini(player, rival, 39)), 40);
    assert.equal(own(mini(player, rival, 39)), 'You: marker 10/10', `player ${player}, rival ${rival} a turn earlier: count only`);
    assert.equal(own(mini(player, rival, 40)), 'You: marker 10/10, being confirmed', `player ${player}, rival ${rival} the same turn: shared`);
    assert.equal(own(mini(player, rival, 41)), 'You: marker 10/10, being confirmed', `player ${player}, rival ${rival} a turn later`);
  }
});

test('#525 the player\'s own reached path may be the castles: a rival\'s earlier win on another path → count only', () => {
  const full = { ...reachAt(g119, 119), arriving: [] };
  assert.equal(own(full), 'You: hold 3/3 flag castles, being confirmed');
  for (const rival of [0, 1, 4]) {
    const judged = at => ({ bell: at, nations: [rival] });
    for (const [path, withReach] of [['science', at => ({ ...full, science: { ...full.science, reach: judged(at) } })], ['economy', at => ({ ...full, economy: { ...full.economy, reach: judged(at) } })],
      ['exploration', at => ({ ...full, exploration: { ...full.exploration, reach: judged(at) } })], ['diplomacy', at => ({ ...full, diplomacy: { ...full.diplomacy, reach: judged(at) } })]]) {
      assert.equal(H.reachTurnOf(withReach(118), rival, path), 118);
      assert.equal(own(withReach(118)), 'You: hold 3/3 flag castles', `${path} of nation ${rival} at 118`);
      assert.doesNotMatch(own(withReach(118), H.TEXT.ja), /確かめています/, path);
      assert.equal(own(withReach(119)), 'You: hold 3/3 flag castles, being confirmed', `${path} of nation ${rival} at 119: the same turn is shared`);
    }
  }
});

test('#525 councilTie: the record\'s `tied` list decides when it has one — two or more nations, the chosen one among them', () => {
  assert.equal(H.councilTie({ chosen: 3, tied: [0, 3] }), true, 'the list alone (no totals needed)');
  assert.equal(H.councilTie({ chosen: 3, tied: [0, 3], total: [1, 0, 0, 5, 0, 0] }), true, 'the list wins over the totals');
  assert.equal(H.councilTie({ chosen: 0, tied: [0] }), false, 'a list of one is no tie');
  assert.equal(H.councilTie({ chosen: 0, tied: [0], total: [3, 0, 0, 0, 0, 0] }), false);
  assert.equal(H.councilTie({ chosen: 0, tied: [] }), false);
  assert.equal(H.councilTie({ chosen: 0, tied: [], total: [3, 3, 0, 0, 0, 0] }), false, 'an empty list is the record\'s word: no tie');
  assert.equal(H.councilTie({ chosen: 2, tied: [0, 3] }), false, 'the chosen nation was not one of the tied');
  assert.equal(H.councilTie({ chosen: 2, tied: [0, 3], total: [3, 0, 3, 3, 0, 0] }), false);
  // without the list (the sessions list): the chosen nation at the top, with another
  assert.equal(H.councilTie({ chosen: 3, total: [3, 0, 3, 1, 0, 0] }), false, 'two others tie at the top, the chosen one is below them');
  assert.equal(H.councilTie({ chosen: 2, total: [3, 0, 3, 1, 0, 0] }), true);
  assert.equal(H.councilTie({ chosen: 2, tied: null, total: [3, 0, 3, 1, 0, 0] }), true, '`tied: null` (no tie-break noted): read from the totals');
  assert.equal(H.councilTie({ chosen: 1, total: [0, 4, 0, 0, 0, 0] }), false);
  for (const x of [null, undefined, {}, { chosen: null, tied: [0, 3] }, { chosen: undefined, total: [3, 3] }, { chosen: 0 }]) assert.equal(H.councilTie(x), false);
});

test('#525 the tie note is the count line\'s last words, in both languages, only next to a chosen nation', () => {
  for (const [t, note] of [[H.TEXT.en, ' (tie: most aid delivered)'], [H.TEXT.ja, '（同票：援助がいちばん多い）']]) {
    const line = (chosen, tie) => t.dipCountLine(50, 3, 0, [], [['X', 3]], chosen, 1, 2, 3, tie);
    assert.equal(line('you', true), line('you', false) + note);
    assert.equal(line('X', true), line('X', false) + note);
    assert.equal(line(null, true), line(null, false), 'nobody chosen: no note');
    assert.equal(line('you'), line('you', false), 'the note is off unless asked for');
    assert.equal(t.dipCountLine(null, 3, 0, [], [['X', 3]], 'you', 1, 2, 3, true), t.dipCountLine(null, 3, 0, [], [['X', 3]], 'you', 1, 2, 3, false) + note, 'the stamped line (no turn) carries it too');
  }
  // through the model: the stamped line of the result card and the dated line say it alike
  const x = { kind: 'session', bell: 50, chosen: 3, streak: 1, total: [3, 0, 0, 3, 0, 0], tied: [0, 3], buy: [0, 0, 0, 0, 0, 0], against: [] };
  const dated = H.councilCountLine(x, 3, { needStreak: 2, needVotes: 3 }, H.TEXT.en), stamped = H.councilCountLine(x, 3, { needStreak: 2, needVotes: 3 }, H.TEXT.en, { stamped: true });
  assert.ok(dated.endsWith('(tie: most aid delivered)'), dated);
  assert.ok(stamped.endsWith('(tie: most aid delivered)'), stamped);
  assert.ok(!H.councilCountLine({ ...x, tied: null, total: [2, 0, 0, 3, 0, 0] }, 3, { needStreak: 2, needVotes: 3 }, H.TEXT.en).includes('tie'));
});
