// phone-goalcard-village (owner r0ze 2026-12-14 22:05, Q-VBOT-2 (a)): on a phone in the war, the folded goal card is its one
// header row — flag, title, Show — so the village the opening frames under it is in sight (390x844: the folded war card was
// 190 px tall over the village). The pot, the race strip and the five seats are one tap away (Show); a line that needs an
// answer now (an offer to the player, an alliance near its end, the exile vote in its last VOTE_SOON turns) and the news of
// the last turns stay in sight. Phones only (≤ 759 px, the page's phone layout); the desktop and the classic card are as before.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { attachPacts } from '../screens/pactworld.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const GOAL = src('../demo/src/goalhud.mjs');

/** The CSS block of goalhud.mjs that holds `rule`, and the @media it stands in ('' at the top level). */
function mediaOf(css, rule) {
  const at = css.indexOf(rule);
  assert.ok(at > 0, `rule present: ${rule}`);
  const open = css.lastIndexOf('@media', at), close = open < 0 ? -1 : css.indexOf('\n}\n', open);
  return open >= 0 && close > at ? css.slice(open, css.indexOf('{', open)).trim() : '';
}

test('phone war fold: the pot, the strip and the seats are hidden in a folded war card — on phones only', () => {
  const hide = '#demo-goal.dg-is-war.folded>:is(.dg-pot,.dg-war-top,ol.dg-war,.dg-war-guards,.wp-row,.wp-line.wp-wait,.wp-vote:not(.wp-soon)){display:none}';
  const title = '#demo-goal.dg-is-war.folded>header>span:not(.dg-pill){display:inline!important}';
  for (const r of [hide, title]) {
    assert.equal(GOAL.split(r).length, 2, `once: ${r}`);
    assert.equal(mediaOf(GOAL, r), '@media (max-width:759px)', 'inside the phone layout\'s @media (the desktop card is as before)');
  }
  // what stays in sight: the header (Show), an offer to the player, an alliance's Extend ask, the news lines
  for (const kept of ['header{', 'data-wp-offer', 'data-wp-ask', 'wp-news', 'wp-vote-pick', '.dg-reopen']) assert.ok(!hide.includes(kept), `not hidden: ${kept}`);
  // no other rule names the class
  assert.equal(GOAL.split('dg-is-war').length - 1, 3, 'the two rules and the toggle');
});

test('phone war fold: the card carries dg-is-war exactly while its record is a war (the classic card never)', () => {
  assert.ok(GOAL.includes("card.classList.toggle('dg-is-war', !!m.war);"));
  // (in render(), right after the card is written — the war's card starts folded, solo-war-p1, so a phone's opening card is
  //  the header row)
  const i = GOAL.indexOf("card.classList.toggle('dg-is-war', !!m.war);"), j = GOAL.indexOf('    if (next !== html || force) { card.innerHTML = next; html = next; }\n');
  assert.ok(GOAL.includes("if (m.war && !warFolded) { warFolded = true; if (!byHand) card.classList.add('folded'); }"));
  assert.ok(j > 0 && j < i && i - j < 100, 'right after the card is written');
});

/** A page-like war world on a hand-moved clock, the player joined as `nation`. */
async function world({ seed = 1, nation = 2 } = {}) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: 12, delay: 3, landMs: 400, wall: () => real, goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, smallStart: true, seed, war: true, pacts: attachPacts });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000);
  assert.ok(live.testPlay.join(nation, null).ok);
  return { live, turns: n => { for (let k = 0; k < n; k++) step(12_000); } };
}

test('phone war fold: the exile vote\'s line is wp-soon in its last VOTE_SOON turns while the player has not voted', async () => {
  const H = await import('../demo/src/warpact-hud.mjs');
  assert.equal(H.VOTE_SOON, 5);
  const name = n => ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'][n];
  const w = await world();
  w.turns(12);
  const g = w.live.goal(), ev = g.pact.exileVote;
  assert.ok(ev && Number.isInteger(ev.at), 'the war has its exile vote');
  const at = k => ({ ...g, turn: ev.at - k, pact: { ...g.pact, exileVote: { ...ev, mine: null, result: null } } });
  const line = h => h.match(/<p class="wp-line wp-vote[^"]*" data-wp-vote-line="1">/)?.[0] ?? null;
  for (const l of ['en', 'ja']) {
    assert.equal(line(H.stripRowHtml(at(20), { name, l })), '<p class="wp-line wp-vote" data-wp-vote-line="1">', `${l}: 20 turns before: not soon`);
    assert.equal(line(H.stripRowHtml(at(6), { name, l })), '<p class="wp-line wp-vote" data-wp-vote-line="1">', `${l}: 6 turns before: not soon`);
    for (const k of [5, 3, 1]) assert.equal(line(H.stripRowHtml(at(k), { name, l })), '<p class="wp-line wp-vote wp-soon" data-wp-vote-line="1">', `${l}: ${k} turns before: soon`);
    const voted = { ...at(2), pact: { ...at(2).pact, exileVote: { ...ev, mine: 4, result: null } } };
    assert.equal(line(H.stripRowHtml(voted, { name, l })), '<p class="wp-line wp-vote" data-wp-vote-line="1">', `${l}: voted already: not soon`);
  }
});
