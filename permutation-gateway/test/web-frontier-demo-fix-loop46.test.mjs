// fix-loop46: the walletless demo's goal card after the result (loop-play46's non-design findings).
//   nit-1 / D-loop-play46-1  the Exploration part kept counting after any result: "Dunmar holds the marker: 72 / 65
//            turns." (a dg-rival line) after a science Victory, "119 / 65" and "Rivals will try to take it: keep sending
//            troops." on the marker winner's own card, the map label "119/65", and "To march: pick a host on the map, then
//            use the button here." — PLAY-DEMO §2 "After the result": the rival lines and the march advice are gone.
//            The part now stands as it was at the result's turn (markerAt), with no march advice or buttons.
//   nit-2    the last Contribute's line ("You contributed 60 science to Masonry. …") stood through the result to the end.
// Keyless: pure functions of hand-made goal records.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as S from '../screens/demoscience.mjs';
import * as X from '../screens/demoexplore.mjs';
import * as G from '../screens/demogoal.mjs';
import * as WP from '../screens/demowin.mjs';
import * as H from '../demo/src/goalhud.mjs';

const { TEXT, cardModel, cardHtml, explorationModel, explorationRows } = H, markerAt = (...a) => H.markerAt(...a);

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const castles = [0, 1, 2, 3, 4, 5].map(n => ({ nation: n, p: n, q: 1, tile: 7, holder: n, since: 0 }));
const marker = { p: 9, q: 2, tile: 11, hex: { q: 40, r: 3 } };
const legs = [{ p: 5, q: 1, tile: 3, steps: 30, last: false }, { p: 9, q: 2, tile: 11, steps: 20, last: true }];
// `turn` now; the marker held by `holder` since `since`
function record({ turn = 169, result = null, holder = 3, since = 97, recent = null, reach = null, player = 0, science = true } = {}) {
  const g = { posted: 10, player, turn, need: 3, rules: G.DEMO_GOAL, castles, progress: G.progressOf({ castles, bell: turn, postedBell: 10, rules: G.DEMO_GOAL }),
    nextWave: null, waveTroops: 0, late: false, leader: 1, turnSecs: 12, result, favours: WP.NATION_PATHS.map(x => x.path) };
  g.exploration = { rules: X.DEMO_EXPLORATION, start: 10, marker, holder, since, held: holder === null ? 0 : turn - since, reach, legs,
    recent: recent ?? (holder === null ? [] : [{ bell: since, kind: 'planted', nation: holder }]) };
  if (science) g.science = { rules: S.DEMO_SCIENCE, start: 10, village: 25, perHour: 5, known: [1, 0, 0, 0, 0, 0],
    techs: [{ id: 0, key: 'agriculture', cost: 36, pledged: 36, known: true, first: { bell: 30, nations: [0] }, knownBy: [0] }, { id: 1, key: 'masonry', cost: 48, pledged: 10, known: false, first: null, knownBy: [] }] };
  return g;
}
const HOLD = X.DEMO_EXPLORATION.holdBells;
const sciWin = { state: 'won', bell: 131, nations: [0], paths: [{ path: 'science', nations: [0] }] };

test('nit-1: after a science Victory a rival\'s marker count stands at the result\'s turn — no "72 / 65", no rival line (EN + JA)', () => {
  const g = record({ result: sciWin }); // Dunmar (3) since t97, now t169: 72 turns on the record
  assert.equal(g.exploration.held, 72);
  const xm = explorationModel(g);
  assert.equal(xm.held, 131 - 97, 'held at the result: 34');
  assert.equal(xm.holder, 3);
  for (const l of ['en', 'ja']) {
    const t = TEXT[l], rows = explorationRows(xm, t), card = cardHtml(cardModel(g), t);
    assert.doesNotMatch(card, /72 \/ 65|72\/65/, `${l}: no count past the result`);
    // (the nation's name follows the page's language — the module's CIV_NAMES — not the card's table)
    assert.match(rows, l === 'en' ? /At the end, \S+ held the marker: 34 \/ 65 turns\./ : /終わったとき、\S+が印を守っていました：34 \/ 65 ターン。/, `${l}: ${rows}`);
    assert.doesNotMatch(rows, /dg-rival/, `${l}: not a rival line racing to win`);
    assert.ok(!rows.includes(t.expHowto) && !card.includes(t.expHowto), `${l}: no march advice`);
    assert.ok(!card.includes(t.expFar(50, 2)), `${l}: no way-there line`);
    assert.doesNotMatch(explorationRows(xm, t, { composing: true }), /dest-quick/, `${l}: no march buttons after the result`);
  }
  // before the result: unchanged — the live count, the rival line and the buttons ((ui-trim-1217, owner r0ze 2026-12-17: no "To march: …" how-to line)
  const live = explorationModel(record({ turn: 150 }));
  assert.equal(live.held, 53);
  const rows = explorationRows(live, TEXT.en);
  assert.match(rows, /class="dg-rival"[^>]*>\S+ holds the marker: 53 \/ 65 turns\./);
  assert.doesNotMatch(rows, /To march:/);
  assert.match(explorationRows(live, TEXT.en, { composing: true }), /data-dg-exp-go="1"/);
  // (lane 6, 2026-12-27: a finished hold waits a turn for its judgement, and the card said "66 / 65 turns" then: the count stands at the hold)
  const full = explorationModel(record({ turn: 97 + HOLD + 1 }));
  assert.equal(full.held, HOLD);
  assert.match(explorationRows(full, TEXT.en), /class="dg-rival"[^>]*>\S+ holds the marker: 65 \/ 65 turns\./);
});

test('nit-1: the marker winner\'s own card says 65 / 65 at the end — not "119 / 65 · keep sending troops" (EN + JA)', () => {
  const win = { state: 'won', bell: 119, nations: [2], paths: [{ path: 'exploration', nations: [2] }] };
  const g = record({ player: 2, holder: 2, since: 54, turn: 169, result: win, reach: { bell: 119, nations: [2] } });
  assert.equal(g.exploration.held, 115);
  const m = cardModel(g), xm = m.exploration;
  assert.equal(xm.held, HOLD);
  assert.equal(xm.mine, true);
  for (const l of ['en', 'ja']) {
    const t = TEXT[l], card = cardHtml(m, t);
    assert.ok(card.includes(t.expYours(HOLD, HOLD)), `${l}: the claim line frozen at ${HOLD}`);
    assert.ok(card.includes(t.expEnd('', HOLD, HOLD)), l);
    assert.ok(!card.includes(t.expYouHold), `${l}: no "keep sending troops"`);
    assert.doesNotMatch(card, /115 \/ 65|119 \/ 65/);
    assert.match(card, new RegExp(`data-dg-exp="${HOLD}"`));
  }
});

test('nit-1: markerAt — a claim lost or planted after the result is read back to the result\'s turn', () => {
  const rules = X.DEMO_EXPLORATION;
  // Dunmar planted t90, lost to the player's late march at t140 (after the t120 result): Dunmar held 30 at t120
  const x = { rules, holder: 0, since: 140, recent: [{ bell: 90, kind: 'planted', nation: 3 }, { bell: 140, kind: 'lost', nation: 3, by: 0, held: 50 }, { bell: 140, kind: 'planted', nation: 0 }] };
  assert.deepEqual(markerAt(x, 120), { holder: 3, held: 30, recent: [{ bell: 90, kind: 'planted', nation: 3 }] });
  // nobody held it at the result; a claim planted after it does not count
  assert.deepEqual(markerAt({ rules, holder: 0, since: 140, recent: [{ bell: 140, kind: 'planted', nation: 0 }] }, 120), { holder: null, held: 0, recent: [] });
  // held at the result: capped at the hold
  assert.equal(markerAt({ rules, holder: 4, since: 10, recent: [] }, 120).held, rules.holdBells);
  assert.equal(markerAt({ rules, holder: null, since: null, recent: [] }, 120).holder, null);
  const none = explorationRows(explorationModel(record({ holder: null, since: null, result: sciWin })), TEXT.ja);
  assert.ok(none.includes(TEXT.ja.expEnd(null, 0, HOLD)), none);
});

test('nit-1: the map\'s marker label reads the frozen count (the same model)', () => {
  const s = src('../demo/src/goalhud.mjs');
  assert.match(s, /const xm = m\.exploration;/);
  assert.match(s, /\$\{xm\.held\}\/\$\{xm\.hold\}/, 'the label is drawn from the card model, which is frozen at the result');
  assert.match(s, /const at = g\.result && Number\.isInteger\(g\.result\.bell\) \? markerAt\(x, g\.result\.bell\)/);
});

test('nit-2: the last Contribute line goes at the result (EN + JA)', () => {
  for (const l of ['en', 'ja']) {
    const t = TEXT[l], said = `${t.sciDone(60, t.tech[1])} ${t.sciLearned(t.tech[1])}`;
    const before = cardHtml(cardModel(record({ holder: null, since: null })), t, { sciSaid: said });
    assert.ok(before.includes(said), `${l}: told while the game is played`);
    for (const result of [sciWin, { state: 'lost', bell: 121, nations: [4], paths: [{ path: 'territory', nations: [4] }] }]) {
      const after = cardHtml(cardModel(record({ holder: null, since: null, result })), t, { sciSaid: said });
      assert.ok(!after.includes(said), `${l} ${result.state}: gone after the result`);
    }
  }
});
