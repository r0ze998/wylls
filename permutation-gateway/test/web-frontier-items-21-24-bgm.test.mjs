// items-21-24 (㉓): the exploration and diplomacy beds follow the demo's own signals. Owner basis: r0ze 2026-11-30 09:44
// 「ガンガン作ってゲームに採用していって」 + the ㉓ brief (inbox 2026-11-30-0951-r0ze-23-24-answers.md, web/frontier/bgm/README.md:
// "Wire states only to signals the demo already has (… diplomacy UI, caravan/traveler, research, exploration …)"). The
// unexplored marker (#386) and the world council (#392) are such signals now; the shape is Q-LP41-5 (a)+(b)'s (owner
// 12-02 12:04): the path's bed while the player is at that path's place / leads it / has just acted.
//   exploration  the player's nation holds the marker
//   diplomacy    chosen at the last council (streak alive), an own aid caravan on the road, or a council act within
//                DIPLOMACY_HOLD_MS (vote named/changed, votes bought or counter-bought, a truce the player mediated)
//   order        trader panel > siege > war > caravan_trade > exploration > diplomacy > research > map_peace
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bedFor, pathCues, musicDriver, WIRED, UNWIRED, DIPLOMACY_HOLD_MS, RESEARCH_HOLD_MS } from '../demo/src/bgmhud.mjs';

const MANIFEST = JSON.parse(readFileSync(new URL('../../permutation-server/web/frontier/bgm/MANIFEST.json', import.meta.url), 'utf8'));
const ME = 3;
const rec = ({ holder = null, marker = true, streak = null, pledge = { vote: null, buy: 0, counter: {} }, caravans = [], recent = [], result = null, known = [0, 0, 0, 0, 0, 0] } = {}) => ({
  posted: 40, player: ME, turn: 80, result, castles: [],
  science: { techs: [], known },
  economy: { onRoad: 0 },
  exploration: { marker: marker ? { p: 4, q: -2, tile: 17, hex: { q: 9, r: -3 } } : null, holder, held: holder === null ? 0 : 3, mine: { planted: 0, lost: 0, best: 0 }, recent: [], legs: [], inbound: [], guard: 0 },
  diplomacy: { streak, pledge, caravans, recent, requests: [], wars: [], truces: [], sessions: [] },
});

test('exploration and diplomacy are wired; night_ambient alone stays in the pack unplayed; every manifest state is listed once', () => {
  assert.ok(WIRED.includes('exploration') && WIRED.includes('diplomacy'));
  assert.deepEqual([...UNWIRED], ['night_ambient']);
  assert.deepEqual([...WIRED, ...UNWIRED].sort(), MANIFEST.tracks.map(t => t.state).sort());
  assert.equal(DIPLOMACY_HOLD_MS, RESEARCH_HOLD_MS);
});

test('bed order: a fight and the trader panel first, then caravan_trade > exploration > diplomacy > research; title and picker unchanged', () => {
  const j = { joined: true };
  assert.equal(bedFor({ ...j, exploration: true }), 'exploration');
  assert.equal(bedFor({ ...j, diplomacy: true }), 'diplomacy');
  assert.equal(bedFor({ ...j, exploration: true, diplomacy: true, research: true }), 'exploration');
  assert.equal(bedFor({ ...j, diplomacy: true, research: true }), 'diplomacy');
  assert.equal(bedFor({ ...j, caravan: true, exploration: true, diplomacy: true }), 'caravan_trade');
  assert.equal(bedFor({ ...j, exploration: true, combat: 'war' }), 'war');
  assert.equal(bedFor({ ...j, diplomacy: true, combat: 'siege' }), 'castle_siege');
  assert.equal(bedFor({ ...j, trader: true, exploration: true }), 'caravan_trade');
  assert.equal(bedFor({ joined: false, exploration: true, diplomacy: true }), 'title_menu');
  assert.equal(bedFor({ titleUp: true, joined: true, diplomacy: true }), 'title');
});

test('exploration cue: only while the player\'s nation holds the marker (a rival holding it, nobody, or no marker: no)', () => {
  const step = pathCues();
  assert.equal(step(rec(), 0).exploration, false);
  assert.equal(step(rec({ holder: 1 }), 500).exploration, false);
  assert.equal(step(rec({ holder: ME }), 1000).exploration, true);
  assert.equal(step(rec({ holder: ME, marker: false }), 1500).exploration, false);
  assert.equal(step(rec({ holder: 0 }), 2000).exploration, false, 'nation 0 is a holder, not "none"');
  assert.equal(step(rec({ holder: ME, result: { state: 'won', bell: 90 } }), 2500).exploration, false);
});

test('diplomacy cue: chosen at the last council, an own aid caravan on the road; a rival\'s streak or caravan: no', () => {
  const step = pathCues();
  assert.equal(step(rec(), 0).diplomacy, false);
  assert.equal(step(rec({ streak: { nation: ME, count: 1 } }), 100).diplomacy, true);
  assert.equal(step(rec({ streak: { nation: 2, count: 1 } }), 200).diplomacy, false);
  assert.equal(step(rec({ caravans: [{ id: 1, from: ME, to: 2, units: 40, mat: 0 }] }), 300).diplomacy, true);
  assert.equal(step(rec({ caravans: [{ id: 2, from: 1, to: ME, units: 40, mat: 0 }] }), 400).diplomacy, false);
});

test('diplomacy cue: a council act holds the bed DIPLOMACY_HOLD_MS; the first look and the session reset are not acts', () => {
  const step = pathCues();
  // first look already has a vote and bought votes (a reload): the baseline, not an act
  assert.equal(step(rec({ pledge: { vote: 1, buy: 2, counter: {} } }), 0).diplomacy, false);
  // the same pledge again: nothing
  assert.equal(step(rec({ pledge: { vote: 1, buy: 2, counter: {} } }), 1000).diplomacy, false);
  // the session resets buy/counter to 0 (vote stays): not an act
  assert.equal(step(rec({ pledge: { vote: 1, buy: 0, counter: {} } }), 2000).diplomacy, false);
  // a vote changed: an act, held for DIPLOMACY_HOLD_MS
  assert.equal(step(rec({ pledge: { vote: 4, buy: 0, counter: {} } }), 3000).diplomacy, true);
  assert.equal(step(rec({ pledge: { vote: 4, buy: 0, counter: {} } }), 3000 + DIPLOMACY_HOLD_MS - 1).diplomacy, true);
  assert.equal(step(rec({ pledge: { vote: 4, buy: 0, counter: {} } }), 3000 + DIPLOMACY_HOLD_MS).diplomacy, false);
  // votes bought, then counter-bought
  let t = 100_000;
  assert.equal(step(rec({ pledge: { vote: 4, buy: 1, counter: {} } }), t).diplomacy, true);
  t += DIPLOMACY_HOLD_MS;
  assert.equal(step(rec({ pledge: { vote: 4, buy: 1, counter: {} } }), t).diplomacy, false);
  assert.equal(step(rec({ pledge: { vote: 4, buy: 1, counter: { 2: 1 } } }), t + 1).diplomacy, true);
  // a truce the player mediated (a new log row of its own); a rival's truce is not the player's act
  const s2 = pathCues();
  assert.equal(s2(rec(), 0).diplomacy, false);
  assert.equal(s2(rec({ recent: [{ bell: 70, kind: 'truce', by: 1, a: 0, b: 2 }] }), 10).diplomacy, false);
  assert.equal(s2(rec({ recent: [{ bell: 71, kind: 'truce', by: ME, a: 0, b: 2 }] }), 20).diplomacy, true);
  assert.equal(s2(rec({ recent: [{ bell: 71, kind: 'truce', by: ME, a: 0, b: 2 }] }), 20 + DIPLOMACY_HOLD_MS).diplomacy, false, 'the same truce row seen again is not a new act');
  // after a result: no diplomacy bed even with a streak
  assert.equal(step(rec({ streak: { nation: ME, count: 2 }, result: { state: 'lost', bell: 90 } }), t + 2).diplomacy, false);
});

test('the page\'s music driver plays exploration and diplomacy from the demo world\'s goal record', async () => {
  const wants = [];
  const music = { stingKey: null, sting: null, state: null, element: null, want: w => wants.push(w.bed) };
  let goal = rec({ holder: ME });
  const demo = () => ({ world: async () => ({ goal: () => goal }), section: { get: () => null, set: () => true } });
  const tick = musicDriver({ FS: { titleUp: false, land: { stage: 'holding' }, ownClashes: [] }, music, doc: null, demo });
  await tick();
  assert.equal(wants.at(-1), 'exploration');
  goal = rec({ streak: { nation: ME, count: 1 } });
  await tick();
  assert.equal(wants.at(-1), 'diplomacy');
  goal = rec({ streak: { nation: 1, count: 1 } });
  await tick();
  assert.equal(wants.at(-1), 'map_peace');
});
