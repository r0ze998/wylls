// recs-lp41-43 (owner r0ze 2026-12-02 12:04 「おまかせでがっつり」 → every open question's RECOMMENDED option; inbox
// 2026-12-01-0118-loop-play41-questions.md, 2026-12-01-1231-loop-play43-questions.md). The walletless demo's cues:
//   Q-LP41-4 (a)  the chronicle tells the science and economy paths under "Growth": techs learned (first in the world),
//                 the player's caravans delivered or taken, a rival's caravan the player's host took (demo pathchron.mjs)
//   Q-LP41-5 (a)  the research bed while the player leads in science, or for a while after a Contribute
//   Q-LP41-5 (b)  caravan_trade while the player's own caravan is on the road
//   Q-LP43-3 (a)  before Join, the bell's toll writes no "Turn N / A new turn" banner (the bell and the dial only)
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { pathEvents, PATH_CHRON_TEXT } from '../demo/src/pathchron.mjs';
import { chronicleRows, inChronFilter } from '../../permutation-server/web/frontier/screens/chronicle.mjs';
import { bedFor, pathCues, musicDriver, WIRED, UNWIRED, RESEARCH_HOLD_MS } from '../demo/src/bgmhud.mjs';
import { playToll, tollBanner } from '../../permutation-server/web/frontier/fx/stage.mjs';

afterEach(() => setLang('ja'));
const read = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');
const BANNED = /season|シーズン|\bAI\b/i;

// ------------------------------------------------------------------ goal records (the shapes of liveworld goal())
const techs = (rows) => [0, 1, 2, 3].map(id => ({ id, key: ['agriculture', 'masonry', 'bronze', 'roads'][id], cost: 60, pledged: rows[id]?.pledged ?? 0, known: !!rows[id]?.known,
  first: rows[id]?.first ?? null, knownBy: rows[id]?.knownBy ?? [] }));
const rec = ({ turn = 80, sci = {}, known = [0, 0, 0, 0, 0, 0], recent = [], onRoad = 0, result = null } = {}) => ({
  posted: 43, player: 1, turn, result, castles: [], progress: [],
  science: { rules: { need: 3 }, start: 43, techs: techs(sci), known },
  economy: { rules: { cost: [600, 600, 600] }, start: 43, sites: [{ nation: 1, p: 2, q: -1, tile: 30, share: 0.2 }, { nation: 2, p: 0, q: 3, tile: 11, share: 0.1 }], recent, onRoad },
});

test('Q-LP41-4 (a): techs learned are chronicle lines, "first in the world" with the first turn; later learners at the record\'s turn (EN + JA)', () => {
  const prev = rec({ turn: 70 });
  const g = rec({ turn: 72, sci: { 1: { first: { bell: 71, nations: [4] }, knownBy: [4] } }, known: [0, 0, 0, 0, 1, 0] });
  let ev = pathEvents(prev, g);
  assert.equal(ev.length, 1);
  assert.deepEqual({ key: ev[0].key, bell: ev[0].bell, kind: ev[0].kind, mine: ev[0].mine }, { key: 'tech:1:4', bell: 71, kind: 'growth', mine: false });
  assert.equal(ev[0].words.en, 'Ember learned Masonry, first in the world');
  assert.equal(ev[0].words.ja, 'エンバーが石工を世界で最初に覚えた');
  // the player learns it later: not first, at the record's turn, the player's own
  const g2 = rec({ turn: 76, sci: { 1: { known: true, first: { bell: 71, nations: [4] }, knownBy: [4, 1] } }, known: [0, 1, 0, 0, 1, 0] });
  ev = pathEvents(g, g2);
  assert.equal(ev.length, 1);
  assert.equal(ev[0].bell, 76);
  assert.equal(ev[0].mine, true);
  assert.equal(ev[0].words.en, 'Borealis learned Masonry');
  assert.equal(ev[0].words.ja, 'ボレアリスが石工を覚えた');
  // the same record twice adds nothing; a reload (no prev) tells only the firsts, whose turn is known
  assert.deepEqual(pathEvents(g2, g2), []);
  const re = pathEvents(null, g2);
  assert.deepEqual(re.map(e => e.key), ['tech:1:4']);
  // before the goal is posted: nothing
  assert.deepEqual(pathEvents(null, { ...g2, posted: null }), []);
});

test('Q-LP41-4 (a): the player\'s caravans delivered (at its great work) or taken, and a rival\'s caravan it took, are chronicle lines (EN + JA)', () => {
  const recent = [
    { bell: 60, kind: 'delivered', nation: 1, caravan: 3, cargo: [120, 120, 0] },
    { bell: 64, kind: 'taken', nation: 1, caravan: 4, by: 2, cargo: [200, 40, 0] },
    { bell: 66, kind: 'taken', nation: 2, caravan: 9, by: 1, mine: true, cargo: [100, 0, 50] },
    { bell: 67, kind: 'taken', nation: 5, caravan: 11, by: 2, cargo: [100, 0, 0] },   // not the player's: no line
  ];
  const ev = pathEvents(rec({ turn: 60 }), rec({ turn: 68, recent }));
  assert.deepEqual(ev.map(e => [e.key, e.bell, e.kind, e.mine]), [['eco:d:3', 60, 'growth', true], ['eco:t:4', 64, 'growth', true], ['eco:t:9', 66, 'growth', true]]);
  assert.deepEqual({ p: ev[0].p, q: ev[0].q, tile: ev[0].tile }, { p: 2, q: -1, tile: 30 }, 'a delivery is placed at the player\'s great work');
  assert.equal(ev[0].words.en, 'Borealis\'s caravan delivered 240 to the great work');
  assert.equal(ev[0].words.ja, 'ボレアリスの隊商が大建造物に240を届けた');
  assert.equal(ev[1].words.en, 'Cinder took Borealis\'s caravan (240)');
  assert.equal(ev[1].words.ja, 'シンダーがボレアリスの隊商（240）を奪った');
  assert.equal(ev[2].words.en, 'Borealis took Cinder\'s caravan (150)');
  for (const e of ev) for (const w of Object.values(e.words)) assert.doesNotMatch(w, BANNED);
  for (const l of ['en', 'ja']) for (const [k, v] of Object.entries(PATH_CHRON_TEXT[l])) assert.doesNotMatch(typeof v === 'function' ? v('X', 'Y', 1) : v.join(' '), BANNED, k);
});

test('Q-LP41-4 (a): the lines reach the chronicle under "Growth" (screens/chronicle.mjs), and the page feeds them (goalhud startGoalHud)', () => {
  const ev = pathEvents(rec({ turn: 60 }), rec({ turn: 68, recent: [{ bell: 60, kind: 'delivered', nation: 1, caravan: 3, cargo: [120, 120, 0] }], sci: { 0: { first: { bell: 65, nations: [3] }, knownBy: [3] } } }));
  const FS = { demoCastles: ev.map(e => ({ ...e, seq: `dg-${e.key}` })) };
  setLang('en');
  const rows = chronicleRows([], () => false, 60, FS, [], null);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map(r => r.kind), ['growth', 'growth']);
  assert.equal(rows.filter(r => inChronFilter(r, 'growth')).length, 2);
  assert.equal(rows.filter(r => inChronFilter(r, 'war')).length, 0);
  assert.equal(rows[0].text, 'Dunmar learned Agriculture, first in the world');
  assert.deepEqual(rows[1].at, { p: 2, q: -1, tile: 30 });
  // castle lines stay 'war'
  const war = chronicleRows([], () => false, 60, { demoCastles: [{ seq: 'c', bell: 50, words: { en: 'X took Y', ja: 'X' }, mine: false }] }, [], null);
  assert.equal(war[0].kind, 'war');
  assert.match(read('../demo/src/goalhud.mjs'), /\.\.\.castleEvents\(prevRec, g\), \.\.\.pathEvents\(prevRec, g\)/);
});

test('Q-LP41-5 (a)+(b): caravan_trade while the own caravan is on the road, research while leading or after a Contribute; a fight and the trader panel come first', () => {
  assert.ok(WIRED.includes('research') && !UNWIRED.includes('research'));
  assert.equal(bedFor({ joined: true, caravan: true }), 'caravan_trade');
  assert.equal(bedFor({ joined: true, research: true }), 'research');
  assert.equal(bedFor({ joined: true, caravan: true, research: true }), 'caravan_trade');
  assert.equal(bedFor({ joined: true, research: true, combat: 'war' }), 'war');
  assert.equal(bedFor({ joined: true, caravan: true, combat: 'siege' }), 'castle_siege');
  assert.equal(bedFor({ joined: false, research: true, caravan: true }), 'title_menu');
  assert.equal(bedFor({ titleUp: true, joined: true, research: true }), 'title');
  const step = pathCues();
  assert.deepEqual(step(rec(), 0), { caravan: false, exploration: false, diplomacy: false, research: false });
  assert.deepEqual(step(rec({ onRoad: 1 }), 500), { caravan: true, exploration: false, diplomacy: false, research: false });
  // leading: the most techs of any nation, at least one (a shared lead counts); behind: no
  assert.equal(step(rec({ known: [0, 1, 0, 0, 1, 0] }), 1000).research, true);
  assert.equal(step(rec({ known: [0, 1, 0, 0, 2, 0] }), 1500).research, false);
  // a Contribute (the player's pledged science went up): research for RESEARCH_HOLD_MS
  assert.equal(step(rec({ known: [0, 1, 0, 0, 2, 0], sci: { 2: { pledged: 30 } } }), 2000).research, true);
  assert.equal(step(rec({ known: [0, 1, 0, 0, 2, 0], sci: { 2: { pledged: 30 } } }), 2000 + RESEARCH_HOLD_MS - 1).research, true);
  assert.equal(step(rec({ known: [0, 1, 0, 0, 2, 0], sci: { 2: { pledged: 30 } } }), 2000 + RESEARCH_HOLD_MS).research, false);
  // after a result: neither
  assert.deepEqual(step(rec({ onRoad: 1, known: [0, 3, 0, 0, 0, 0], result: { state: 'won', bell: 90 } }), 99_999), { caravan: false, exploration: false, diplomacy: false, research: false });
  // a reload whose first look already has pledged science: not a Contribute now
  const fresh = pathCues();
  assert.equal(fresh(rec({ sci: { 0: { pledged: 50 } } }), 0).research, false);
});

test('Q-LP41-5: the page\'s music driver plays them from the demo world\'s goal record', async () => {
  const wants = [];
  const music = { stingKey: null, sting: null, state: null, element: null, want: w => wants.push(w.bed) };
  let goal = rec({ onRoad: 1 });
  const demo = () => ({ world: async () => ({ goal: () => goal }), section: { get: () => null, set: () => true } });
  const tick = musicDriver({ FS: { titleUp: false, land: { stage: 'holding' }, ownClashes: [] }, music, doc: null, demo });
  await tick();
  assert.equal(wants.at(-1), 'caravan_trade');
  goal = rec({ known: [0, 2, 1, 0, 0, 0] });
  await tick();
  assert.equal(wants.at(-1), 'research');
  goal = rec({ known: [0, 0, 1, 0, 0, 0] });
  await tick();
  assert.equal(wants.at(-1), 'map_peace');
});

test('Q-LP43-3 (a): before Join the toll writes no banner (the ripple, the chip and the bell stay); after Join it does', () => {
  const run = banner => {
    const plays = [], sounds = [];
    const fx = { onStage: () => false, view: () => ({ x: 0, y: 0 }), play: n => plays.push(n), sound: n => sounds.push(n), doc: null };
    playToll(fx, { turn: 50, home: null, ...(banner === undefined ? {} : { banner }) });
    return { plays, sounds };
  };
  assert.deepEqual(run(false).plays, ['toll', 'chip']);
  assert.deepEqual(run(false).sounds, ['bell']);
  assert.deepEqual(run(true).plays, ['toll', 'chip', 'banner']);
  assert.deepEqual(run(undefined).plays, ['toll', 'chip', 'banner'], 'the demo reel and other callers keep the banner');
  assert.equal(tollBanner({ land: { stage: 'none' } }), false);
  assert.equal(tollBanner({ land: { stage: 'holding' } }), true);
  assert.equal(tollBanner({ land: { stage: 'ticket' } }), true);
  assert.equal(tollBanner({}), true);
  // (fix-vpr604, Q-VPR604-1 (a): after the demo's result the toll is quiet as well — no banner then either)
  assert.match(read('../../permutation-server/web/frontier/app.mjs'), /fxEmit\('bell', \{ turn: bell, .*, banner: tollBanner\(FS\) && !quiet, quiet, ended: \(\) => !tollBanner\(FS\) \|\| !!demoEnded\(FS\) \}\);/); // (fix-lp86 LP86-5: + ended)
});
