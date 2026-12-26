// fix-desktop-judged (D-verify-pr463-1 / D-fix-loop55-1, the desktop variant of loop-play55 nit-1): on a desktop the goal
// card ends above the rail's top item ("While you wait", the to-do tab, the plate); with a march drafted (#mc-title) and
// under 420px of room fit() marks it `dg-tight`, and the tight trim hid .dg-me / .dg-ended / .dg-rule / .dg-rival /
// .dg-muted with no look at the result: at 1440x900 with "While you wait" standing, a march drafted at the result or
// after Keep looking showed no "The game is over…" line and no "at the end (turn N)" row, against PLAY-DEMO "After the
// result" (the card stands as judged). As #463 did for the phone's `composing`, the trim is now
// `.dg-tight:not(.dg-judged)`: once judged the card keeps those lines and scrolls inside its room (its max-height is
// the room, overflow:auto) instead of hiding them. Before the result the tight trim is unchanged. The browser check is
// demo/fix-desktop-judged-card.mjs (1440x900 EN/JA, the rail standing at two heights and absent, CI); this file pins
// the parts a later edit could silently drop. Keyless: the module's source as text and its pure functions.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as H from '../demo/src/goalhud.mjs';

afterEach(() => setLang('ja'));
const SRC = readFileSync(new URL('../demo/src/goalhud.mjs', import.meta.url), 'utf8');
const CI = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8');
const TRIMMED = ['dg-me', 'dg-ended', 'dg-rule', 'dg-rival', 'dg-muted'];

test('the tight-rail trim stops at the result: every trimmed class is hidden only on a card not marked dg-judged', () => {
  const rule = SRC.match(/#demo-goal\.dg-tight[^{]*\{display:none\}/g) ?? [];
  assert.equal(rule.length, 1, 'one tight trim rule');
  assert.deepEqual(rule[0].replace(/\{display:none\}$/, '').split(','), TRIMMED.map(c => `#demo-goal.dg-tight:not(.dg-judged) .${c}`), rule[0]);
  assert.doesNotMatch(SRC, /#demo-goal\.dg-tight \.dg-/, 'no tight selector without :not(.dg-judged)');
  // the phone's composing trim (#463) the same way, and the mark set in render() from the shown record's result
  assert.equal((SRC.match(/#demo-goal\.composing:not\(\.dg-judged\) \.dg-/g) ?? []).length, 5);
  assert.match(SRC, /card\.classList\.toggle\('dg-judged', !!m\.result\);/);
});

test('the tight card is the room-bounded scrolling card: fit() still sets dg-tight from the room and caps the card to it, overflow:auto', () => {
  // (corner-hud) the cap is the corner span (floor − 88), at most 360 px. Tight still reads the drafted-march
  // room the browser check prints (floor − 112 − 8) and marks it under 420, so a six-row rail stays tight.
  assert.match(SRC, /const capPx = Math\.min\(360, span\);/);
  assert.match(SRC, /tight = composing && room < 420;/);
  assert.match(SRC, /card\.classList\.toggle\('dg-tight', tight\);/);
  assert.match(SRC, /#demo-goal\{position:fixed;[^}]*max-height:calc\(100vh - 260px\);overflow:auto;/);
  // the short card (room < 110: header only, "Show" opens it) is a separate rule, not this change's
  assert.match(SRC, /#demo-goal\.dg-short:not\(\.dg-forced\) \.dg-body\{display:none\}/);
});

test('the judged card HTML holds its claim line while drafted (what the tight rule may no longer hide); no ended line since game-over-trim', () => {
  const g = {
    v: 1, kind: 'demo-goal', rules: { holdBells: 20, perNation: 1, lateEvery: 5 }, need: 3, turn: 120, turnSecs: 12, posted: 43, player: 3,
    castles: [{ nation: 0, p: 2, q: -2, tile: 0, holder: 3, since: 60 }, { nation: 1, p: 0, q: 2, tile: 0, holder: 3, since: 70 }, { nation: 3, p: -2, q: 0, tile: 0, holder: 3, since: 43 }],
    progress: [], leader: null, nextWave: null, waveTroops: 0, late: false,
    result: { state: 'won', bell: 110, nations: [3], paths: [{ path: 'territory', nations: [3] }] },
  };
  for (const l of ['en', 'ja']) {
    setLang(l);
    const html = H.cardHtml(H.cardModel(g), H.TEXT[l], { composing: true });
    // (game-over-trim, owner r0ze 2026-12-17 02:05 Q-V785-1 ★: no "The game is over: …" line on a won card)
    assert.doesNotMatch(html, /data-dg-ended=/, `${l}: no ended line`);
    assert.match(html, /class="dg-me" data-dg-me=/, `${l}: the claim line stands`);
  }
});

test('the browser check runs in CI over the Pages build, muted, 1440x900 EN/JA, with the rail standing and not', () => {
  assert.match(CI, /run: node fix-desktop-judged-card\.mjs --dir dist-pages --origin "\$ORIGIN" --prefix "\$BASE"/);
  const demo = readFileSync(new URL('../demo/fix-desktop-judged-card.mjs', import.meta.url), 'utf8');
  assert.match(demo, /chromium\.launch\(muted\(\)\)/, 'muted');
  for (const s of ['w: 1440, h: 900', "for (const lang of ['en', 'ja'])", "for (const when of ['before', 'after'])", 'for (const rows of [6, 16])', 'rows: 0']) assert.ok(demo.includes(s), s);
});

// fix-503e (owner Q-MQ54-1 (a), r0ze 2026-12-07 18:55; merge-queue-54: #503's 14 px type × #489's sticky header): the CI
// run 47608078177 failed this file's browser half on Linux fonts — EN 1440x900, "While you wait" 16 rows: room 229 px,
// the judged card's sticky header 99 px (no race line once judged), the ended line 105 px on macOS and a line more on
// Linux, so with scroll-padding 99 + 8 it could never stand whole. When the room is less than the sticky part + the ended
// line + 8, the judged card marks itself `dg-unstick` and its header scrolls with the body (the type stays 14 px: Q-TP-*).
/** A judged card: header `hh`, ended line `eh`, room `ch`, content `sh`; `cls` its classes. */
function judgedCard({ hh = 99, eh = 105, ch = 229, sh = 1725, race = 0, cls = ['dg-judged'] } = {}) {
  const set = new Set(cls);
  const box = h => ({ getBoundingClientRect: () => ({ top: 0, bottom: h, height: h }), closest: () => null });
  const parts = { ':scope > header': box(hh), ':scope > .dg-race': race ? box(race) : null, '.dg-ended': eh === null ? null : box(eh) };
  return { clientHeight: ch, scrollHeight: sh, classList: { contains: c => set.has(c), toggle: (c, on) => (on ? set.add(c) : set.delete(c)) }, querySelector: s => parts[s] ?? null, set };
}

test('fix-503e: goalUnstick — the header scrolls too only when the ended line cannot stand whole under it', () => {
  assert.equal(H.goalUnstick(judgedCard()), false, 'macOS 1440x900: 99 + 105 + 8 = 212 ≤ 229, the header stays sticky');
  assert.equal(H.goalUnstick(judgedCard({ eh: 126 })), true, 'Linux fonts, one more line: 99 + 126 + 8 = 233 > 229');
  assert.equal(H.goalUnstick(judgedCard({ eh: 122 })), false, 'exactly 229: still fits');
  assert.equal(H.goalUnstick(judgedCard({ eh: 123 })), true);
  assert.equal(H.goalUnstick(judgedCard({ eh: 126, cls: [] })), false, 'not judged: never (the race line is Q-LP46-1 (a)\'s, always in sight)');
  assert.equal(H.goalUnstick(judgedCard({ eh: 126, cls: ['dg-judged', 'dg-short'] })), false, 'a short card is its header by design (Q-TG33-2 (a))');
  assert.equal(H.goalUnstick(judgedCard({ eh: 126, cls: ['dg-judged', 'folded'] })), false, 'a folded card');
  assert.equal(H.goalUnstick(judgedCard({ eh: 126, sh: 229 })), false, 'nothing to scroll');
  assert.equal(H.goalUnstick(judgedCard({ eh: null })), false, 'no ended line');
  assert.equal(H.goalUnstick(null), false);
  // read whatever the mark is now: the boxes' heights do not change with position, so it does not flip back
  const c = judgedCard({ eh: 126, cls: ['dg-judged', 'dg-unstick'] });
  assert.equal(H.goalUnstick(c), true);
  // marked: nothing is stuck, so the focus needs no inset (stuckOf) and the header's own controls are scrolled to
  assert.deepEqual(H.stuckOf(c), { hh: 0, stuck: 0 });
  assert.deepEqual(H.stuckOf(judgedCard({ eh: 126 })), { hh: 99, stuck: 99 });
});

test('fix-503e: the CSS and the frame loop — the header static under dg-unstick, the mark set before the heights are written', () => {
  assert.ok(SRC.includes('#demo-goal.dg-unstick > header{position:static}'));
  assert.ok(SRC.includes('#demo-goal > header{position:sticky;top:0;z-index:2;background:#122622}'), 'sticky otherwise (fix-loop60)');
  assert.match(SRC, /const un = goalUnstick\(card\);\n\s+if \(card\.classList\?\.contains\?\.\('dg-unstick'\) !== un\) card\.classList\?\.toggle\?\.\('dg-unstick', un\);\n\s+const so = stuckOf\(card\)/);
  // (lane-d-catchup-2) only the header's controls move under dg-unstick; the race line and fix-lp77's reopen line stay stuck
  assert.ok(SRC.includes("if (el.closest?.('#demo-goal > header') ? !card.classList?.contains?.('dg-unstick') : el.closest?.('#demo-goal > .dg-race, .dg-reopen')) return 0;"));
  // the type is not what gave way (owner Q-TP-* / Q-VTP*): no smaller ended line on a tight or judged card
  assert.doesNotMatch(SRC, /\.dg-(tight|judged|unstick)[^{]*\.dg-ended[^{]*\{[^}]*font-size/);
});

test('lane-d-catchup-2: under dg-unstick the reopen line (fix-lp77) still sticks — its button never scrolls, its height is the inset', () => {
  const reopen = { getBoundingClientRect: () => ({ height: 23.2 }) };
  const card = { scrollTop: 400, clientTop: 0, clientHeight: 229, getBoundingClientRect: () => ({ top: 112, bottom: 341 }), classList: { contains: c => c === 'dg-unstick' } };
  card.querySelector = q => (q.includes('dg-reopen') ? reopen : null); card.contains = () => true;
  const btn = { closest: q => (q.includes('dg-reopen') ? reopen : null), getBoundingClientRect: () => ({ top: -300, bottom: -280 }) };
  assert.equal(H.revealInGoal(card, btn), 0, 'the reopen button is in sight: nothing moves');
  assert.deepEqual(H.stuckOf(card), { hh: 0, stuck: 24 });
});

test('fix-503e: revealInGoal scrolls to a header control once the header scrolls with the body', () => {
  const card = { scrollTop: 400, clientTop: 0, clientHeight: 229, getBoundingClientRect: () => ({ top: 112, bottom: 341 }), classList: { contains: c => c === 'dg-unstick' } };
  const again = { closest: () => ({}), getBoundingClientRect: () => ({ top: 112 + 40 - card.scrollTop, bottom: 112 + 70 - card.scrollTop }) };
  card.querySelector = () => null; card.contains = x => x === again;
  const d = H.revealInGoal(card, again);
  assert.ok(d < 0, `scrolled back up to "Play again" (${d})`);
  card.classList = { contains: () => false }; card.scrollTop = 400;
  assert.equal(H.revealInGoal(card, again), 0, 'a sticky header\'s controls are always in sight: nothing moves');
});
