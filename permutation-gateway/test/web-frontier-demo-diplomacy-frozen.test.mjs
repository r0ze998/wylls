// finish-392b: PR #392 (item ㉑ diplomacy) after #389 — Q-V392B-2 (a), owner r0ze 12-02 12:04 omakase (relayed 18:25):
// after a result the world council's part of the goal card stands as it was judged, like the castle rows, science, the
// great work and the marker (#389 Q-LP40-5 (a) / Q-F389M-1 (a)); a council after the result that chooses a nation goes on
// the card's "Since then" line (sinceCouncils). What this file pins, over REAL games of the demo's world (every path on,
// the council 50/30 of Q-V392B-1 (b)):
//   F1  diplomacy won (Aster's diplomat) and lost (Ember's diplomat to Aster's castles; idle Dunmar to Fjordal's castles
//       with Aster chosen once) × every nation's view × EN + JA × 60 turns of Keep looking: the council part byte-identical
//       to the result's turn, no aid / peace / vote / favour button, "at the end (turn N)" line, no "if the council met now";
//   F2  the later councils that chose a nation are on the "Since then" line (and only those after the result's turn);
//   F3  reload: the council-as-judged rides the save's goal section (toldRecord end.diplomacy → restoredEndDiplomacy);
//   F4  endDiplomacy drops a council the first record with the result saw after the result's turn (streak from the last kept).
// Keyless createLive worlds only (demo/goal-playtest.mjs game()): nothing signs, no socket, no port.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../screens/demodiplo.mjs';
import { TEXT, cardModel, cardHtml, endCastles, endScience, endEconomy, endDiplomacy, frozenRecord, toldRecord, restoredEndDiplomacy, sinceCouncils, diplomacyModel } from '../demo/src/goalhud.mjs';
import { game } from '../demo/goal-playtest.mjs';

const AFTER = 60;
const ALL = { science: true, economy: true, exploration: true, diplomacy: true };
const GAMES = {
  dipWon: { nation: 0, strategy: 'diplomacy', ...ALL, want: 'diplomacy', winner: 0 },
  dipLost: { nation: 4, strategy: 'diplomacy', ...ALL, want: 'territory', winner: 0 },
  idleLost: { nation: 3, strategy: 'idle', ...ALL, want: 'territory', winner: 5 },
};
const played = {};
async function play(key) {
  if (played[key]) return played[key];
  const { want, winner, ...a } = GAMES[key], recs = [];
  const r = await game({ ...a, turns: 400, after: AFTER, onLook: live => recs.push(live.goal()) });
  const after = recs.filter(g => g.result);
  return (played[key] = { r, want, winner, after, end: after[0].result });
}
const viewOf = (g, P) => ({ ...g, player: P, result: g.result ? { ...g.result, state: g.result.nations.includes(P) ? 'won' : 'lost' } : null });
const part = (html, k) => html.match(new RegExp(`<section class="dg-${k}"[\\s\\S]*?</section>`))?.[0] ?? null;
const sinceOf = html => html.match(/<p class="dg-muted dg-since"[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? '';
/** The card the page builds after the result (startGoalHud render): frozenRecord over what the first record with the result had. */
function frozenCard(g, first, t, opts = {}) {
  const ended = endCastles(g, first) ?? endCastles(first);
  return cardHtml(cardModel(frozenRecord(g, ended, endScience(first), endEconomy(first), endDiplomacy(first))), t, opts);
}
const BUTTONS = /data-dg="(?:aid|med|vote|buy|counter|nospend)"/;

for (const key of Object.keys(GAMES)) {
  test(`F1/F2 ${key}: ${AFTER} turns of Keep looking — the council part stands at the result; later choices on "Since then"; every view, EN + JA`, async () => {
    const G = await play(key);
    assert.equal(G.end.paths.map(p => p.path).join('+'), G.want, `${key} ends by ${G.want}`);
    assert.deepEqual(G.end.nations, [G.winner], `${key}: the winner`);
    assert.ok(G.after.length >= 50 && G.after.at(-1).turn - G.end.bell >= 50, `${key}: ${G.after.length} looks after the result`);
    const laterChosen = (G.after.at(-1).diplomacy.sessions ?? []).filter(s => s.bell > G.end.bell && Number.isInteger(s.chosen));
    let views = 0;
    for (const P of [0, 1, 2, 3, 4, 5]) for (const l of ['en', 'ja']) {
      const t = TEXT[l], tag = `${key} view ${P} ${l}`;
      const first = viewOf(G.after[0], P), dip0 = part(frozenCard(first, first, t), 'dip');
      assert.ok(dip0, `${tag}: the council part is on the card`);
      assert.match(dip0, new RegExp(`data-dg-dip-frozen="${G.end.bell}"`), `${tag}: frozen at the result's turn`);
      const dm = diplomacyModel(frozenRecord(first, endCastles(first), null, null, endDiplomacy(first)));
      const k = dm.streak?.nation === P ? dm.streak.count : 0;
      assert.ok(dip0.includes(t.dipYoursAt(k, dm.streakNeed, dm.favour, G.end.bell).replace(/&/g, '&amp;')), `${tag}: "${t.dipYoursAt(k, dm.streakNeed, dm.favour, G.end.bell)}" in ${dip0}`);
      if (key === 'dipWon') assert.equal(k, P === 0 ? 2 : 0, `${tag}: the winner's card says 2 / 2`);
      for (const g0 of G.after) {
        const g = viewOf(g0, P), card = frozenCard(g, first, t), go = frozenCard(g, first, t, { composing: true, dipSaid: 'said' });
        const at = `${tag} t${g.turn} (+${g.turn - G.end.bell})`;
        assert.equal(part(card, 'dip'), dip0, `${at}: the council part as at the result`);
        assert.equal(part(go, 'dip'), dip0, `${at}: also while a march is drafted, and no said-line after the result`);
        assert.doesNotMatch(card, BUTTONS, `${at}: no aid / peace / vote / favour button`);
        for (const s of [t.dipLean(0, 3).split('0')[0], t.dipRequests, t.dipVoteTitle, t.dipNoRequests]) assert.ok(!part(card, 'dip').includes(s), `${at}: no "${s}"`);
        assert.doesNotMatch(card, /season|シーズン|\bAI\b/i, `${at}: no "season" / "AI"`);
        // F2: exactly the councils after the result that chose a nation, oldest first
        const want = (g.diplomacy.sessions ?? []).filter(s => s.bell > G.end.bell && Number.isInteger(s.chosen)).sort((a, b) => a.bell - b.bell);
        const since = sinceOf(card);
        const lines = sinceCouncils(g.diplomacy, G.end.bell, t);
        assert.equal(lines.length, want.length, `${at}: one line a later choice`);
        lines.forEach((w, i) => { assert.ok(w.includes(String(want[i].bell)), `${at}: ${w}`); assert.ok(since.includes(w), `${at}: "Since then" has "${w}": ${since}`); });
        views++;
      }
    }
    assert.ok(views >= 12 * 50, `${key}: ${views} views`);
    // (the world holds no council after the result — liveworld goalJudge returns once the result is in, as the rivals'
    //  research and caravans stop — so in a real game the council's "Since then" line stays empty; F4 pins the line itself)
    assert.equal(laterChosen.length, 0, `${key}: no council after the result`);
  });
}

test('F3 reload: the council as judged rides the save\'s goal section — the card after a reload is the card before it', async () => {
  for (const key of ['dipWon', 'dipLost']) {
    const G = await play(key);
    const first = viewOf(G.after[0], 0), last = viewOf(G.after.at(-1), 0);
    const ended = endCastles(first), sci = endScience(first), eco = endEconomy(first), dip = endDiplomacy(first);
    const sec = JSON.parse(JSON.stringify(toldRecord(first, ended, sci, eco, dip)));
    assert.ok(sec.end.diplomacy && sec.end.diplomacy.rules, `${key}: end.diplomacy saved`);
    const back = restoredEndDiplomacy(sec, last);
    assert.deepEqual(back, dip, `${key}: read back as saved`);
    for (const l of ['en', 'ja']) {
      const before = cardHtml(cardModel(frozenRecord(last, ended, sci, eco, dip)), TEXT[l]);
      const after = cardHtml(cardModel(frozenRecord(last, ended, sci, eco, back)), TEXT[l]);
      assert.equal(part(after, 'dip'), part(before, 'dip'), `${key} ${l}: the council part after the reload`);
    }
    // a save from another game / result is not used
    assert.equal(restoredEndDiplomacy({ ...sec, posted: sec.posted + 1 }, last), null);
    assert.equal(restoredEndDiplomacy({ ...sec, end: { ...sec.end, bell: sec.end.bell + 1 } }, last), null);
    assert.equal(restoredEndDiplomacy({ ...sec, end: { ...sec.end, diplomacy: undefined } }, last), null, 'an older save without it: made again from the record');
  }
});

test('F4 endDiplomacy: a council the first record saw after the result\'s turn is dropped, its streak read from the last kept council', () => {
  const rules = { ...D.DEMO_DIPLOMACY };
  const g = { player: 2, turn: 112, result: { state: 'lost', bell: 105, nations: [5], paths: [{ path: 'territory', nations: [5] }] },
    diplomacy: { rules, streak: { nation: 0, count: 2 }, favour: [0, 0, 7, 0, 0, 0], sessions: [{ bell: 80, chosen: 0, streak: 1 }, { bell: 110, chosen: 0, streak: 2 }],
      recent: [{ kind: 'session', bell: 80, chosen: 0 }, { kind: 'session', bell: 110, chosen: 0 }] } };
  const d = endDiplomacy(g);
  assert.deepEqual(d.sessions.map(s => s.bell), [80]);
  assert.deepEqual(d.streak, { nation: 0, count: 1 });
  assert.deepEqual(d.recent.map(x => x.bell), [80]);
  assert.equal(g.diplomacy.sessions.length, 2, 'a copy: the record is untouched');
  const since = sinceCouncils(g.diplomacy, 105, TEXT.en);
  assert.equal(since.length, 1, 'the dropped council is the "Since then" line');
  assert.match(since[0], /^the world council chose \S+ \(turn 110\)$/);
  assert.match(sinceCouncils(g.diplomacy, 105, TEXT.ja)[0], /^世界会議が\S+を選んだ（ターン 110）$/);
  assert.deepEqual(sinceCouncils({ ...g.diplomacy, sessions: [...g.diplomacy.sessions, { bell: 140, chosen: null, streak: 0 }] }, 105, TEXT.en).length, 1, 'a council that chose nobody adds no line');
  assert.deepEqual(sinceCouncils(g.diplomacy, 110, TEXT.en), [], 'only councils after the result\'s turn');
  const card = cardHtml(cardModel(frozenRecord({ ...g, castles: [], progress: [], rules: { holdBells: 20 }, need: 3, posted: 0 }, [], null, null, endDiplomacy(g))), TEXT.en);
  // (cardModel words "Since then" in the page's language, T(), as sinceLines / sinceTechs / sinceMarker do)
  assert.ok(sinceOf(card).includes(sinceCouncils(g.diplomacy, 105)[0]), `the card's "Since then" line: ${sinceOf(card)}`);
  assert.equal(endDiplomacy({ ...g, result: null }), null);
  assert.equal(endDiplomacy({ ...g, diplomacy: null }), null);
});
