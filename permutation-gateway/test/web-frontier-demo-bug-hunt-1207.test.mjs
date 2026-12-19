// bug-hunt-1207 (reports/bug-hunt-1207.md). Key-free: no browser, no network, no key.
// BH7-1: the race line named a rival "its win is being confirmed" when its marker hold (exploration) filled one turn AFTER
// the player's own reach. The judge (demowin.mjs firstWin, the earliest turn over all paths) gives the player the win alone.
// Castles and science already took the turn order (fix-436, Q-VP436-1 (b)); the marker's reach turn is also known exactly
// (`since + hold`, reachTurnOf), so exploration takes it too.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as H from '../demo/src/goalhud.mjs';
import { firstWin, resultOf } from '../screens/demowin.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';

afterEach(() => setLang('ja'));
const F = JSON.parse(readFileSync(new URL('./fixtures/fix-lp65-race-fjordal-castles-earlier.json', import.meta.url), 'utf8'));
const G0 = F.look, ME = G0.player, OWN = F.own, X = 3, hold = G0.exploration.rules.holdBells;
/** No castle reach; the player's science reached at OWN; nation X's marker hold fills at OWN + dt. */
const look = dt => ({ ...G0, turn: OWN + 1, progress: G0.progress.map(x => ({ ...x, reachAt: null, captured: Math.min(x.captured, 2) })),
  exploration: { ...G0.exploration, holder: X, since: OWN + dt - hold, held: Math.min(hold, OWN + 1 - (OWN + dt - hold)) } });
const line = (g, l) => { setLang(l); try { return H.raceLine(H.raceModel(g), H.TEXT[l]); } finally { setLang('ja'); } };

test('BH7-1: a marker hold that fills after the player\'s reach is not named as sharing the win (EN + JA)', () => {
  const g = look(1);
  assert.equal(H.ownWinReached(g), true);
  assert.equal(H.ownReachTurn(g), OWN);
  assert.equal(H.reachTurnOf(g, X, 'exploration'), OWN + 1);
  // the judge: science at OWN is the earliest reach — the player alone
  const r = resultOf(firstWin([{ path: 'science', bell: OWN, nations: [ME] }, { path: 'exploration', bell: OWN + 1, nations: [X] }]), ME);
  assert.deepEqual([r.state, r.bell, r.nations], ['won', OWN, [ME]]);
  for (const l of ['en', 'ja']) {
    const s = line(g, l);
    assert.doesNotMatch(s, l === 'en' ? /its win is being confirmed/ : /勝ちを確かめています/u, `${l}: ${s}`);
    assert.doesNotMatch(s, l === 'en' ? /marker/ : /未踏の印/u, `${l}: ${s}`);
  }
});

test('BH7-1: a marker hold that fills at the player\'s own reach turn still shares (the judge\'s tie), so it stays named', () => {
  const g = look(0);
  assert.equal(H.reachTurnOf(g, X, 'exploration'), OWN);
  const r = resultOf(firstWin([{ path: 'science', bell: OWN, nations: [ME] }, { path: 'exploration', bell: OWN, nations: [X] }]), ME);
  assert.deepEqual(r.nations.slice().sort(), [ME, X].sort());
  assert.match(line(g, 'en'), /marker/);
  assert.match(line(g, 'ja'), /未踏の印/u);
});

// ---- BH7-N2 -------------------------------------------------------------------------------------------------------------
// The goal card's focusin reveal (fix-loop60) ran for a MOUSE press too: Chrome, Edge and Firefox focus a button on
// mousedown, the card scrolled it clear of its foot, and the pointer was no longer on it at mouseup — the click was lost
// (muted Chromium repro: evidence/bug-hunt-1207/repro-notice/n2-browser.mjs, a button 321–351 in a card 113–335, pointer at
// 331: main 0 clicks, scrolled 24; fixed 1 click, Tab still reveals). The keyboard's focus only: `:focus-visible`.
const SRC = readFileSync(new URL('../demo/src/goalhud.mjs', import.meta.url), 'utf8');

test('BH7-N2: keyFocus follows :focus-visible (mouse focus → no reveal); a DOM that cannot answer counts as the keyboard', () => {
  assert.equal(typeof H.keyFocus, 'function');
  const el = fv => ({ matches: s => { assert.equal(s, ':focus-visible'); return fv; } });
  assert.equal(H.keyFocus(el(false)), false);
  assert.equal(H.keyFocus(el(true)), true);
  assert.equal(H.keyFocus({}), true);
  assert.equal(H.keyFocus({ matches: () => { throw new SyntaxError('no :focus-visible'); } }), true);
  assert.equal(H.keyFocus(null), true);
});

test('BH7-N2: the card reveals a focused control only when keyFocus says the keyboard put it there', () => {
  assert.match(SRC, /card\.addEventListener\('focusin', e => \{ if \(e\.target !== card && keyFocus\(e\.target\)\) revealInGoal\(card, e\.target\); \}\);/);
  // the result screen's own focus still reveals the button itself (resultClosedFocus calls revealInGoal directly)
  assert.match(SRC, /again\.focus\(\{ preventScroll: true \}\); revealInGoal\(card, again\);/);
});

// ---- BH7-B1 -------------------------------------------------------------------------------------------------------------
// Buildings on tiles (#508/#511): after a promotion's time passed, the plot rule kept the OLD tier's land until an owner
// action touched the village (H.tier moves at a touch; plotCtx read H.tier; the Build judged the tile before its touched
// copy was used, and a refused Build never touches the village). A town's ring-2 tiles: every Build NotYourLand, /h/me's
// options the village's ring 1 only — until a Harvest.
import * as Wd from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';

test('BH7-B1: a finished promotion widens the building land at once — /h/me options and a Build on the new ring', async () => {
  let real = 1_000_000; const wall = () => real, move = ms => { real += ms; };
  const live = createLive({ viewer: await Wd.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: 12, delay: 3, landMs: 400, wall, goal: true, plots: true });
  live.seen(); move(4_000); live.clock(); live.testPlay.join(0); move(6_000); live.clock();
  const turns = n => { for (let i = 0; i < n; i++) { move(12_000); live.clock(); } };
  let up = null;
  for (let i = 0; i < 40 && !up?.ok; i++) { turns(20); up = live.order('Build', { item: 7 }, null); }
  assert.ok(up?.ok, 'the promotion order');
  turns(Math.ceil((up.doneAt - live.clock().latestUnix) / 600) + 3);
  const k = live.testPlay.kernel(), rec = live.plots();
  assert.equal(k.tier, 1, 'settled tier');
  assert.equal(rec.village.tier, 1, '/h/me demoPlots village tier');
  assert.equal(Math.max(...rec.options[0].map(o => o.d)), 2, 'the Farm options reach the town ring');
  // a Build on a ring-2 tile the rule offers (no other order between)
  const far = rec.options[1].find(o => o.d === 2);
  assert.ok(far, 'a ring-2 Lumber camp option');
  const r = live.order('Build', { item: 1, tile: { p: far.p, q: far.q, tile: far.tile } }, null);
  assert.equal(r.ok, true, JSON.stringify(r));
});
