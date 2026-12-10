// recs-i21-ui: owner r0ze 2026-12-05 08:55 (inbox 2026-12-05-0855-r0ze-all-recommended.md), display only:
//   Q-I21-1 (b)  a nation that wins only by the flag castles in test games (Ember: reports/paths-balance-4.md §B/§C) — the
//                nation picker and the goal card say the flag castles are its fastest path and that Aster (its castle
//                leader, the rule demogoal.mjs leaderOf) races it there, about 73 turns after the first village. Basis:
//                Q-LP41-1 (a) "your best path now" (#427). No rule change.
// Keyless: pure functions of hand-made goal records; the picker's line is read as source (the browser run is in the PR).
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as S from '../screens/demoscience.mjs';
import * as E from '../screens/demoeconomy.mjs';
import * as G from '../screens/demogoal.mjs';
import * as WP from '../screens/demowin.mjs';
import * as H from '../demo/src/goalhud.mjs';

afterEach(() => setLang('ja'));
const BANNED = /season|シーズン|\bAI\b/i;
const castles = [0, 1, 2, 3, 4, 5].map(n => ({ nation: n, p: n, q: 1, tile: 7, holder: n, since: 0 }));
/** A goal record at turn 50, posted at 12, the player `player`; science and economy on, nothing started. */
function record({ player = 4, posted = 12, result = null } = {}) {
  const g = { posted, player, turn: 50, need: 3, rules: G.DEMO_GOAL, castles, progress: posted === null ? [] : G.progressOf({ castles, bell: 50, postedBell: posted, rules: G.DEMO_GOAL }),
    nextWave: null, waveTroops: 0, late: false, leader: G.leaderOf(player), turnSecs: 12, result, favours: WP.NATION_PATHS.map(x => x.path) };
  g.science = { rules: S.DEMO_SCIENCE, start: 12, village: 25, perHour: 5, known: [0, 0, 0, 0, 0, 0],
    techs: [0, 1, 2, 3].map(id => ({ id, key: `t${id}`, cost: 60, pledged: 0, known: false, first: null, knownBy: [] })) };
  g.economy = { rules: E.DEMO_ECONOMY, start: 12, sites: [0, 1, 2, 3, 4, 5].map(n => ({ nation: n, share: 0 })), village: [300, 300, 100], lack: [...E.DEMO_ECONOMY.cost],
    delivered: [0, 0, 0], onRoad: 0, caravans: [], recent: [], roads: [], reach: null };
  return g;
}

test('Q-I21-1 (b): Ember is the castle-only nation; the nation racing it is the rule leaderOf (Aster), not a stored name', () => {
  assert.deepEqual(Object.keys(H.CASTLE_ONLY).map(Number), [4]);
  const c = H.castleOnlyOf(4);
  assert.deepEqual(c, { nation: 4, rival: G.leaderOf(4), own: 56, rivalAt: 73 });
  assert.equal(c.rival, 0, 'Aster');
  for (const n of [0, 1, 2, 3, 5, null, undefined, 9]) assert.equal(H.castleOnlyOf(n), null, `nation ${n}`);
});

test('Q-I21-1 (b): the nation picker\'s line for Ember (EN + JA), none for the other nations', () => {
  setLang('en');
  assert.equal(H.castleOnlyPickLine(4, H.TEXT.en), 'Fastest path for this nation: the flag castles. Aster races you there: in test games it wins by them about 73 turns after your first village, before any other path can finish.');
  setLang('ja');
  assert.equal(H.castleOnlyPickLine(4, H.TEXT.ja), 'この国のいちばん早い道：旗の城。アステルも旗の城で競ってきます。試験対局では、最初の村からおよそ73ターンでアステルが旗の城で勝ち、ほかの道はそれまでに間に合いません。');
  for (const n of [0, 1, 2, 3, 5]) for (const l of ['en', 'ja']) assert.equal(H.castleOnlyPickLine(n, H.TEXT[l]), '', `${l} ${n}`);
});

test('Q-I21-1 (b): the goal card says it in place of "best path at the start", with the world turn (posted + 73)', () => {
  for (const l of ['en', 'ja']) {
    setLang(l);
    const t = H.TEXT[l], m = H.cardModel(record());
    const row = H.bestStartRow(m, t);
    assert.match(row, /data-dg-best="start" data-dg-castle-only="4"/, l);
    const text = row.replace(/<[^>]+>/g, '');
    assert.equal(text, l === 'en'
      ? 'Your fastest path: the flag castles (about 56 turns in test games). Aster races you there: in test games it wins by them about 73 turns after your first village (about turn 85), before any other path can finish.'
      : 'あなたのいちばん早い道：旗の城（試験対局でおよそ56ターン）。アステルも旗の城で競ってきます。試験対局では、最初の村からおよそ73ターン（ターン 85 ごろ）でアステルが旗の城で勝ち、ほかの道はそれまでに間に合いません。');
    assert.ok(!row.includes(H.TEXT[l].bestStart.slice(0, 20)), `${l}: not the every-nation line too`);
    const card = H.cardHtml(m, t);
    assert.ok(card.includes('data-dg-castle-only="4"'), `${l}: in the card's body`);
    // another nation keeps the every-nation line
    const other = H.bestStartRow(H.cardModel(record({ player: 1 })), t);
    assert.ok(other.includes(t.bestStart) && !/castle-only/.test(other), `${l}: Borealis keeps bestStart`);
    // gone at the result, as bestStart (recs-race Q-LP54-2 (b) rules unchanged)
    assert.equal(H.bestStartRow(H.cardModel(record({ result: { state: 'lost', bell: 85, nations: [0], paths: [{ path: 'territory', nations: [0] }] } })), t), '');
    // no posting turn known → no world turn
    assert.equal(H.castleOnlyCardLine(H.castleOnlyOf(4), null, t).includes(l === 'en' ? 'about turn' : 'ごろ'), false);
  }
});

test('Q-I21-1 (b): no "season", no "AI" in the new words', () => {
  for (const l of ['en', 'ja']) {
    setLang(l);
    const t = H.TEXT[l];
    assert.doesNotMatch(H.castleOnlyPickLine(4, t) + H.castleOnlyCardLine(H.castleOnlyOf(4), 12, t), BANNED, l);
  }
});

test('Q-I21-1 (b): the picker line goes into the castle-only nation\'s own line box, before Join only (source)', () => {
  const src = readFileSync(new URL('../demo/src/goalhud.mjs', import.meta.url), 'utf8');
  const fn = src.slice(src.indexOf('  function castlePick(g)'), src.indexOf('  function castlePick(g)') + 1200);
  assert.match(fn, /g\.posted === null \|\| g\.posted === undefined/, 'before Join only');
  assert.match(fn, /#panel \.nc-item\[data-n="\$\{n\}"\] \.nc-text/, 'inside the nation\'s own line (shown when chosen or looked at)');
  assert.match(fn, /castleOnlyPickLine\(n\)/);
  assert.match(src, /function pickLine\(\) \{\n {4}const g = last, head = [^\n]*\n {4}castlePick\(g\);/, 'run on every pickLine (fit and the sheet\'s redraw)');
});

// fix-flp66, owner Q-FLP66-1 (a) (r0ze 2026-12-06 08:04; inbox 2026-12-06-0745-fix-lp66-questions.md): on a phone held
// sideways the picker's line is clamped to two lines (phonelayout.mjs) and the JA line needed three — its key clause was
// cut. Sideways only, the picker line is row A (EN was measured cut as well: row A in English); the goal card after Join
// and the upright picker keep the long line. The browser check (2 lines whole at 667x375 / 667x360 / 740x360) is fix-flp66-check.mjs.
test('Q-FLP66-1 (a): the sideways picker line — row A (JA, and EN as measured cut), the long lines kept elsewhere', () => {
  setLang('ja');
  assert.equal(H.castleOnlyPickLine(4, H.TEXT.ja, true), 'いちばん早い道：旗の城。試験対局ではアステルが約73ターンで旗の城で勝ち、ほかの道は間に合いません。');
  assert.equal(H.castleOnlyPickLine(4, H.TEXT.ja), 'この国のいちばん早い道：旗の城。アステルも旗の城で競ってきます。試験対局では、最初の村からおよそ73ターンでアステルが旗の城で勝ち、ほかの道はそれまでに間に合いません。');
  setLang('en');
  // (EN was measured cut too — 3 lines in the 2-line clamp — so it says row A in English)
  assert.equal(H.castleOnlyPickLine(4, H.TEXT.en, true), 'Fastest path: the flag castles. In test games Aster wins by them in about 73 turns, before any other path can finish.');
  assert.match(H.castleOnlyPickLine(4, H.TEXT.en), /^Fastest path for this nation: the flag castles\. Aster races you there/, 'upright: the long line');
  // every castle-only nation gets its own turn; other nations none
  setLang('ja');
  for (const n of Object.keys(H.CASTLE_ONLY).map(Number)) assert.ok(H.castleOnlyPickLine(n, H.TEXT.ja, true).includes(`約${H.castleOnlyOf(n).rivalAt}ターン`), `nation ${n}`);
  for (const n of [0, 1, 2, 3, 5]) for (const l of ['en', 'ja']) assert.equal(H.castleOnlyPickLine(n, H.TEXT[l], true), '', `${l} ${n}`);
  for (const l of ['en', 'ja']) assert.doesNotMatch(H.castleOnlyPickLine(4, H.TEXT[l], true), BANNED, l);
});

test('Q-FLP66-1 (a): both lines in the picker, the CSS shows the short one only on a phone held sideways (source)', () => {
  const src = readFileSync(new URL('../demo/src/goalhud.mjs', import.meta.url), 'utf8');
  const fn = src.slice(src.indexOf('  function castlePick(g)'), src.indexOf('  function castlePick(g)') + 1600);
  assert.match(fn, /castleOnlyPickLine\(n, T\(\), true\)/);
  assert.match(fn, /a\.className = 'dg-co-full'; a\.textContent = text; b\.className = 'dg-co-side'; b\.textContent = side;/);
  const css = readFileSync(new URL('../demo/src/phonelayout.mjs', import.meta.url), 'utf8');
  assert.match(css, /\n\.dg-castle-only>\.dg-co-side\{display:none\}\n/, 'hidden by default (upright, desktop)');
  const side = css.slice(css.indexOf('@media ${SIDEWAYS}{\nbody.dpl-sideways-ok'), css.indexOf('@media ${SIDE_SHEET}{'));
  assert.match(side, /body\.dpl-sideways-ok \.dg-castle-only>\.dg-co-full\{display:none\}body\.dpl-sideways-ok \.dg-castle-only>\.dg-co-side\{display:inline\}/, 'sideways: the short one');
  assert.match(side, /\.nc-what \.nc-pitch\{[^}]*-webkit-line-clamp:2/, 'the two-line clamp it fits');
});
