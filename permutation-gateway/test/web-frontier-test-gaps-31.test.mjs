// test-gaps-31: PR-CI gaps for #421 (fix-loop46: after a result the goal card's unexplored-marker part and the science
// "You contributed …" line stand as they were at the result's turn; no march suggestion or march button; "At the end,
// X held the marker: n / 65 turns."). #421's own tests are hand-made records (one rival holder, one winner) and its
// browser check (smoke-exploration --after) joins and signs, so it runs in key-tests only. What PR CI never saw:
//   F1  the card over REAL games of the demo's world, every path (flag castles, science, great work, unexplored marker)
//       × every nation's view (the winners won, the rest lost) × EN + JA, at EVERY turn of 60 turns of "Keep looking"
//       — the player still giving orders, the world's raw marker count running on past 65 (the science game's Dunmar:
//       113 / 65 at the end) — the marker part byte-identical to the result's turn, read against the raw record AT the
//       result's bell, never above 65, no march advice / way-there line / "keep sending troops" / march button, no
//       Contribute line, no castle "wins in N" line, the pill "You won/lost — Play again" (deliberate breaks B1–B6 in
//       reports/test-gaps-31.md: each red here, green before);
//   F2  the same in the BROWSER over the built page (demo/test-gaps-31-frozen.mjs, PR CI walletless-demo) — and a
//       reload; this file pins that CI runs it.
// Not pinned here (blocked on r0ze, Q-VPR389-1 / Q-F389M-1, draft #389): whether the castle rows, the science and the
// great-work parts freeze at the result too — on main the castle hold timers ("16/20 turns" → "held long ✓"), the
// village's science and stores, and the blocked-road line's troop count still change after the result (todo below).
// verify-fl46 F-1 (todo below): the frozen line reads "nobody" once the record's last-6-lines window lost the claim.
// Keyless createLive worlds only (demo/goal-playtest.mjs game()): nothing signs, no socket, no port.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as X from '../screens/demoexplore.mjs';
import { TEXT, cardModel, cardHtml, explorationModel, endCastles, endScience, endEconomy, frozenRecord } from '../demo/src/goalhud.mjs';
import { game } from '../demo/goal-playtest.mjs';

const AFTER = 60, HOLD = X.DEMO_EXPLORATION.holdBells;
// (econ-escort, owner Q-EL-1/2: the worlds without the player's escort:200 lever — the Cinder/Ember tie is what F1 reads;
//  the escorted page is web-frontier-econ-levers.test.mjs)
const ALL = { science: true, economy: { levers: ['none'] }, exploration: true };
// every game plays all four paths; each ends by a different one (the same games as verify-fl46's seeded run)
const GAMES = {
  castles: { nation: 3, strategy: 'active', set: {}, ...ALL, want: 'territory' },
  science: { nation: 0, strategy: 'idle', set: {}, ...ALL, want: 'science' },
  economy: { nation: 2, strategy: 'economy', set: {}, ...ALL, want: 'territory+economy' },
  marker: { nation: 1, strategy: 'explore', ...ALL, expOpts: { reinforce: 1e9 }, want: 'exploration' },  // contested: Dunmar's marker
  markerOwn: { nation: 1, strategy: 'explore', ...ALL, want: 'exploration' },                          // Borealis' own
};
const played = {};
async function play(key) {
  if (played[key]) return played[key];
  const { want, ...a } = GAMES[key], recs = [];
  const r = await game({ ...a, turns: 400, after: AFTER, onLook: live => recs.push(live.goal()) });
  const after = recs.filter(g => g.result), atBell = recs.find(g => g.result && g.turn === g.result.bell) ?? recs.filter(g => g.turn <= after[0].result.bell).at(-1);
  return (played[key] = { r, want, after, atBell, end: after[0].result });
}
/** The record seen from nation P, its result as the world writes it for its player. */
const viewOf = (g, P) => ({ ...g, player: P, result: g.result ? { ...g.result, state: g.result.nations.includes(P) ? 'won' : 'lost' } : null });
const part = (html, k) => html.match(new RegExp(`<section class="dg-${k}"[\\s\\S]*?</section>`))?.[0] ?? null;
const SAID = { en: 'You contributed 60 science to Masonry. Your nation learned Masonry.', ja: '石工術に科学 60 を差し出しました。あなたの国は石工術を覚えました。' };

for (const key of Object.keys(GAMES)) {
  test(`F1 ${key}: ${AFTER} turns of Keep looking after the result — the marker part stands at the result's turn, no march suggestion, every view (EN + JA)`, async () => {
    const G = await play(key);
    assert.equal(G.end.paths.map(p => p.path).join('+'), G.want, `${key} ends by ${G.want}`);
    assert.ok(G.after.length >= 50, `${key}: ${G.after.length} looks after the result (≥ 50)`);
    assert.ok(G.after.at(-1).turn - G.end.bell >= 50, `${key}: the last look ${G.after.at(-1).turn - G.end.bell} turns after the result`);
    // the raw record AT the result's bell (capped at the hold): what the card must say for the rest of the game
    const x0 = G.atBell.exploration, want = { holder: x0.holder ?? null, held: Math.min(HOLD, x0.held ?? 0) };
    assert.ok(G.atBell.turn <= G.end.bell, `${key}: a look at or before the result's bell (t${G.atBell.turn} ≤ t${G.end.bell})`);
    if (G.atBell.turn < G.end.bell && want.holder !== null) want.held = Math.min(HOLD, want.held + (G.end.bell - G.atBell.turn));
    const rawLast = G.after.at(-1).exploration;
    let views = 0;
    for (const P of [0, 1, 2, 3, 4, 5]) for (const l of ['en', 'ja']) {
      const t = TEXT[l], tag = `${key} view ${P} ${l}`;
      const first = viewOf(G.after[0], P), state = first.result.state;
      const frozen = part(cardHtml(cardModel(first), t), 'exp'), frozenGo = part(cardHtml(cardModel(first), t, { composing: true }), 'exp');
      const xm0 = explorationModel(first);
      assert.deepEqual({ holder: xm0.holder, held: xm0.held }, want, `${tag}: the marker as it stood at t${G.end.bell}`);
      // the end line: "nobody" / "your host" exactly; a rival's name follows the page's language (CIV_NAMES), so its shape
      if (want.holder === null || want.holder === P) assert.ok(frozen.includes(t.expEnd(want.holder === null ? null : '', want.held, HOLD)), `${tag}: "${t.expEnd(want.holder === null ? null : '', want.held, HOLD)}" in ${frozen}`);
      else assert.ok(frozen.includes(t.expEnd('\u0001', want.held, HOLD).split('\u0001')[1]), `${tag}: the end line ${frozen}`);
      assert.match(frozen, /<p class="dg-muted" data-dg-exp-holder=/, `${tag}: the end line is muted, not a racing rival line`);
      for (const g0 of G.after) {
        const g = viewOf(g0, P), m = cardModel(g), card = cardHtml(m, t, { sciSaid: SAID[l] }), go = cardHtml(m, t, { composing: true, sciSaid: SAID[l] });
        const at = `${tag} t${g.turn} (+${g.turn - G.end.bell}, raw ${g.exploration.holder ?? '-'}:${g.exploration.held})`;
        assert.equal(part(card, 'exp'), frozen, `${at}: the marker part as at the result`);
        assert.equal(part(go, 'exp'), frozenGo, `${at}: the marker part while a march is drafted, as at the result`);
        assert.equal(m.exploration.held, want.held, `${at}: held`);
        assert.ok(m.exploration.held <= HOLD, `${at}: never past ${HOLD}`);
        assert.match(card, new RegExp(`data-dg-exp="${m.exploration.mine ? want.held : 0}"`), `${at}: data-dg-exp`);
        assert.doesNotMatch(card, new RegExp(`\\b(?:${HOLD + 1}|[7-9]\\d|1\\d\\d) ?/ ?${HOLD}\\b`), `${at}: no count past the hold anywhere on the card`);
        for (const s of [t.expHowto, t.expYouHold, t.howto, SAID[l]]) assert.ok(!card.includes(s) && !go.includes(s), `${at}: no "${s}"`);
        assert.doesNotMatch(part(card, 'exp'), /data-dg-exp-legs|dg-rival/, `${at}: no way-there line, no racing rival line`);
        assert.doesNotMatch(go, /data-dg-exp-go|data-dg-exp-stop/, `${at}: no march button to the marker`);
        assert.doesNotMatch(card, /data-dg="sci"|data-dg="eco"|data-dg-rival-confirming/, `${at}: no Contribute / Send caravan / rival "wins in N"`);
        assert.ok(card.includes(`>${t.result(state)}</button>`), `${at}: the pill "${t.result(state)}"`);
        // (game-over-trim, owner r0ze 2026-12-17 02:05 Q-V785-1 ★: the pill says the result; no "The game is over: …" line)
        assert.doesNotMatch(card, /data-dg-ended=/, `${at}: no ended line`);
        assert.doesNotMatch(card, /season|シーズン|\bAI\b/i, `${at}: no "season" / "AI"`);
        views++;
      }
    }
    assert.ok(views >= 12 * 50, `${key}: ${views} views checked`);
    // the world itself ran on: the card froze, not the record (the science game's Dunmar: 113 / 65 at the end)
    if (key === 'science') assert.ok(rawLast.holder !== null && rawLast.held > HOLD, `the raw marker count ran past the hold (${rawLast.held})`);
  });
}

test('F2 PR CI runs the browser check of the frozen card (walletless-demo, Keep looking + 60 turns + reload, muted)', () => {
  const ci = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8');
  const at = ci.indexOf('\n  walletless-demo:'), next = ci.slice(at + 5).search(/\n  [a-z][\w-]*:\n/);
  assert.ok(at > 0);
  const job = next < 0 ? ci.slice(at) : ci.slice(at, at + 5 + next);
  const step = job.match(/- name: Walletless demo, the goal card stands at the result[^\n]*\n(?:\s{8}[^\n]*\n)+?\s{8}run: ([^\n]+)/);
  assert.ok(step, 'the step is in the walletless-demo job');
  assert.match(step[1], /^node test-gaps-31-frozen\.mjs --dir dist-pages --origin "\$ORIGIN" --prefix "\$BASE"/);
  assert.match(step[0], /NODE_OPTIONS: --import=\$\{\{ github\.workspace \}\}\/scripts\/browser\/mute-belt\.mjs/, 'with the runtime mute belt');
  const h = readFileSync(new URL('../demo/test-gaps-31-frozen.mjs', import.meta.url), 'utf8');
  assert.match(h, /chromium\.launch\(muted\(\)\)/, 'the browser starts muted');
  assert.match(h, /AFTER = 60/);
  assert.match(h, /reload/);
});

// (finish-389: owner r0ze 2026-12-02 decided Q-VPR389-1 (a), Q-V389B-1 yes and Q-F389M-1 (a). The page builds the card
//  from frozenRecord over the castles / science / great work taken from the first record with the result (startGoalHud);
//  the "Since then" line is the one part allowed to grow. Was a TODO against cardModel of the live record.)
const noSince = h => h.replace(/<p class="dg-muted dg-since"[^>]*>[\s\S]*?<\/p>/, '');
test('Q-VPR389-1 (a) / Q-F389M-1 (a): every part of the card stands at the result — castle rows, science, great work, marker; no rival race line', async () => {
  for (const key of ['science', 'marker']) {
    const G = await play(key);
    const at = viewOf(G.after[0], 0), ended = endCastles(at), sci = endScience(at), eco = endEconomy(at);
    const card = g => cardHtml(cardModel(frozenRecord(viewOf(g, 0), endCastles(viewOf(g, 0), at) ?? ended, sci, eco)), TEXT.en);
    const first = card(G.after[0]), last = card(G.after.at(-1));
    assert.equal(noSince(last), noSince(first), `${key}: the whole card at +${G.after.at(-1).turn - G.end.bell} as at the result (but "Since then")`);
    assert.doesNotMatch(first, /class="dg-rival"/, `${key}: no rival race line after the result`);
    assert.doesNotMatch(first, /data-dg-rivalwork=/, `${key}: no rival great-work bar after the result`);
  }
});

test('verify-fl46 F-1: a claim taken and lost 3+ times after the result still reads back to the holder at the result', { todo: 'verify-fl46 F-1: the record keeps the last 6 lines only, so the frozen line flips to "nobody"' }, () => {
  const rules = X.DEMO_EXPLORATION;
  // Dunmar planted t90; the result at t120; the player's 3 take/leave cycles after it: only the last 6 lines remain
  const lines = [{ bell: 90, kind: 'planted', nation: 3 }, { bell: 130, kind: 'lost', nation: 3, by: 0, held: 40 }, { bell: 130, kind: 'planted', nation: 0 }];
  for (let i = 0; i < 3; i++) lines.push({ bell: 140 + 10 * i, kind: 'lost', nation: 0, by: 3, held: 10 }, { bell: 140 + 10 * i, kind: 'planted', nation: 3 }, { bell: 145 + 10 * i, kind: 'lost', nation: 3, by: 0, held: 5 }, { bell: 145 + 10 * i, kind: 'planted', nation: 0 });
  const g = { player: 0, turn: 200, result: { state: 'lost', bell: 120, nations: [4], paths: [{ path: 'science', nations: [4] }] },
    exploration: { rules, marker: { p: 9, q: 2, tile: 11 }, holder: 0, since: 165, held: 35, legs: [], recent: lines.slice(-6) } };
  const xm = explorationModel(g);
  assert.deepEqual({ holder: xm.holder, held: xm.held }, { holder: 3, held: 30 });
});
