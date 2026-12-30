// test-gaps-32: PR-CI gaps for #389 (fix-loop40: after the result the WHOLE goal card stands as the game was judged, every
// path, exploration included — Q-VPR389-1 (a), Q-V389B-1; no rival race line — Q-F389M-1 (a); a press on a figure selects
// its village — Q-LP40-1 / Q-FL40-1 (a); LP40-2..5) and #426 (fix-loop47: loop-play47 nit-1..3).
// What was there: #389's and #426's own tests are hand-made records (one castle lost at 134, one tech, …) and a fake map
// with one token; test-gaps-31 reads the whole card of 2 real games from one view in English, first look against last.
// verify-pr389c / merge-queue-20 checked the rest by hand (vfreeze, endlines, blocked-after: evidence only, in no job).
// What PR CI never saw, pinned here over REAL games of the demo's world (keyless createLive, demo/goal-playtest.mjs):
//   G1  the card as THE PAGE builds it (startGoalHud's own steps: the castles / science / great work taken once at the
//       first record with the result, frozenRecord after) for all five games — a result by each path — × every nation's
//       view × EN + JA × EVERY look of 60 turns of Keep looking, with and without a march drafted: byte-identical to the
//       result's but "Since then", every part's frozen mark at the result's turn, no rival line / bar, no button that
//       orders anything, no blocked-road line (the #426 × #389 join) — and before the result nothing frozen, rival lines
//       and the blocked line with its button there;
//   G2  a reload at any later turn: the save's goal section (toldRecord → JSON → restoredEnd*) gives the same card; a
//       section of another view or another result gives none;
//   G3  what changes after the result (a castle, a tech, a great work, the marker) goes on "Since then" only (EN + JA);
//   G4  the chronicle's goal lines (goalEvents) of each real game: one end line at the result's turn naming the path(s)
//       that won and the winners, EN + JA, `mine` for the winners only; the held-long lines never after the result's
//       turn; nothing new 60 turns later;
//   G5  #426 nit-2 on real games: ownWinReached is never true for a nation that did not win (a false "reached" would hide
//       every rival warning from a player still racing) and is true for the castles / science / marker winners in the
//       looks before the result; the rival-race warnings a loser gets over the same two records are not told to the winner;
//   G6  PR CI runs the two browser checks (demo/test-gaps-32-card.mjs over the goal card's own poll with a reload;
//       demo/test-gaps-32-real.mjs on the built page joined by the world's keyless test join: real presses on the own and
//       a rival figure, the result on the real page) — walletless-demo, muted.
// Each assertion fails on a deliberate break (reports/test-gaps-32.md). Nothing signs, no socket, no port.
import { test, after as afterAll } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as GH from '../demo/src/goalhud.mjs';
import { game } from '../demo/goal-playtest.mjs';

afterAll(() => setLang('ja'));
const AFTER = 60, NAMES = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'], LANGS = ['en', 'ja'], ALL6 = [0, 1, 2, 3, 4, 5];
// (econ-escort, owner Q-EL-1/2: these games are the worlds without the player's escort:200 lever — their blocked roads and
//  the Cinder/Ember tie are what G1–G5 read; the escorted page is web-frontier-econ-levers.test.mjs)
const ALL = { science: true, economy: { levers: ['none'] }, exploration: true };
// the five games of test-gaps-31 (the same seeded world): each ends by a different path
const GAMES = {
  castles: { nation: 3, strategy: 'active', set: {}, ...ALL, want: 'territory' },
  science: { nation: 0, strategy: 'idle', set: {}, ...ALL, want: 'science' },
  economy: { nation: 2, strategy: 'economy', set: {}, ...ALL, want: 'territory+economy' },
  marker: { nation: 1, strategy: 'explore', ...ALL, expOpts: { reinforce: 1e9 }, want: 'exploration' },
  markerOwn: { nation: 1, strategy: 'explore', ...ALL, want: 'exploration' },
};
const played = {};
async function play(key) {
  if (played[key]) return played[key];
  const { want, ...a } = GAMES[key], recs = [];
  await game({ ...a, turns: 400, after: AFTER, onLook: live => recs.push(structuredClone(live.goal())) });
  const before = recs.filter(g => !g.result), after = recs.filter(g => g.result);
  assert.ok(after.length >= 50, `${key}: ${after.length} looks after the result`);
  assert.equal(after[0].result.paths.map(p => p.path).join('+'), want, `${key} ends by ${want}`);
  return (played[key] = { before, after, end: after[0].result, want });
}
/** The record seen from nation P, its result as the world writes it for its player. */
const viewOf = (g, P) => ({ ...g, player: P, result: g.result ? { ...g.result, state: g.result.nations.includes(P) ? 'won' : 'lost' } : null });
const noSince = h => h.replace(/<p class="dg-muted dg-since"[^>]*>[\s\S]*?<\/p>/, '');
const sinceOf = h => { const m = h.match(/<p class="dg-muted dg-since" data-dg-since="(\d+)">([\s\S]*?)<\/p>/); return m ? [m[0], m[1], m[2].replace(/&#39;/g, "'")] : null; };
// every button of the card that orders something (March here / clear / raid, Contribute, Send caravan, march to the marker)
const ORDERS = /data-act="dest-quick"|data-dg="sci"|data-dg="eco"|dg-eco-send|data-dg-exp-go|data-dg-exp-stop|data-dg-raid=|data-dg-clear=/;
const CASTLE_GO = /(<li class="[^"]*" data-castle="\d">(?:(?!<\/li>)[\s\S])*?)<button type="button" data-act="dest-quick"[^>]*>[^<]*<\/button>(<\/li>)/g;
const RIVAL = /class="dg-rival"|data-dg-rivalwork=|data-dg-rival-confirming|data-dg-blocked=/;

/**
 * The goal card as the page builds it, look after look — startGoalHud's own steps (warn() then render()): the castles,
 * the science and the great work as judged are taken ONCE, at the first record with the result (from the save's section
 * `saved` after a reload, else from the record and the look before it), and every later record is shown through
 * frozenRecord. → what each look shows, and the section the page would have written to the save at that look.
 */
function pageLooks(looks, t, { saved = null } = {}) {
  let ended = null, sci = null, eco = null, prev = null;
  return looks.map(g => {
    if (!g.result || (ended && ended.length !== g.castles.length)) { ended = null; sci = null; eco = null; }
    if (g.result && !ended) {
      ended = GH.restoredEnd(saved, g) ?? GH.endCastles(g, prev, saved?.posted === g.posted ? saved : null);
      sci = GH.restoredEndScience(saved, g) ?? GH.endScience(g);
      eco = GH.restoredEndEconomy(saved, g) ?? GH.endEconomy(g);
    }
    prev = g;
    const shown = g.result && ended ? GH.frozenRecord(g, ended, sci, eco) : g, m = GH.cardModel(shown);
    return { g, card: GH.cardHtml(m, t), go: GH.cardHtml(m, t, { composing: true }), section: GH.toldRecord(g, ended, sci, eco) };
  });
}
const frozenMarks = h => ({ castles: h.match(/data-dg-frozen="(\d+)"/)?.[1] ?? null, sci: h.match(/data-dg-sci-frozen="(\d+)"/)?.[1] ?? null, eco: h.match(/data-dg-eco-frozen="(\d+)"/)?.[1] ?? null, exp: h.match(/data-dg-exp-frozen="(\d+)"/)?.[1] ?? null });

for (const key of Object.keys(GAMES)) {
  test(`G1 + G2 ${key}: the whole card as the page builds it stands at the result — every view, EN + JA, every look of ${AFTER} turns, and after a reload`, async () => {
    const G = await play(key), bell = String(G.end.bell);
    let views = 0, rivalBefore = 0, blockedBefore = 0, blockedAfter = 0, reloads = 0, villageBefore = 0, roadsBefore = 0;
    for (const P of ALL6) for (const l of LANGS) {
      setLang(l);
      const t = GH.TEXT[l], tag = `${key} view ${P} ${l}`;
      const looks = [...G.before.slice(-30), ...G.after].map(g => viewOf(g, P)), seen = pageLooks(looks, t);
      // ---- before the result: nothing frozen; the race is on (rival lines; the blocked-road line with its clear button)
      for (const s of seen.filter(s => !s.g.result)) {
        assert.deepEqual(frozenMarks(s.card), { castles: null, sci: null, eco: null, exp: null }, `${tag} t${s.g.turn}: nothing frozen before the result`);
        assert.equal(s.section.end, undefined, `${tag} t${s.g.turn}: the save has no end before the result`);
        if (RIVAL.test(s.card)) rivalBefore++;
        if (/data-dg-village=/.test(s.card)) villageBefore++;
        if (ROADS.test(s.card)) roadsBefore++;
        if (GH.economyModel(s.g).blocked.length) {
          blockedBefore++;
          assert.match(s.card, /data-dg-blocked=/, `${tag} t${s.g.turn}: before the result the blocked-road line stands`);
          assert.match(s.go, /data-dg-clear=/, `${tag} t${s.g.turn}: … with its clear button while a march is drafted`);
        }
      }
      // ---- at the result and every look after it
      const after = seen.filter(s => s.g.result), first = after[0];
      assert.deepEqual(frozenMarks(first.card), { castles: bell, sci: bell, eco: bell, exp: bell }, `${tag}: every part marked frozen at the result's turn ${bell}`);
      assert.ok(first.card.includes(t.yoursAt(...first.card.match(/data-dg-me="(\d+)" data-dg-long="(\d+)"/).slice(1, 3).reverse().map(Number).flatMap((x, i) => (i ? [G.after[0].need, x] : [x])), Number(bell))), `${tag}: the castles line says "at the end (turn ${bell})"`);
      for (const s of after) {
        const at = `${tag} t${s.g.turn} (+${s.g.turn - G.end.bell})`;
        assert.equal(noSince(s.card), noSince(first.card), `${at}: the whole card as at the result (but "Since then")`);
        assert.equal(noSince(s.go), noSince(first.go), `${at}: the whole card with a march drafted, as at the result`);
        // (the castle rows keep "March here" while a march is drafted, after the result too — Q-LP33-1 a+b, "orders still
        //  go through"; whether they should go as the marker's / clear / raid buttons did is Q-TG32-1, blocked on r0ze)
        assert.equal((s.go.match(CASTLE_GO) ?? []).length, s.g.castles.length, `${at}: one "March here" a castle row while a march is drafted`);
        for (const [h, what] of [[s.card, 'card'], [s.go.replace(CASTLE_GO, '$1$2'), 'card with a march drafted (castle rows aside)']]) {
          assert.doesNotMatch(h, RIVAL, `${at}: no rival race line, no rival bar, no blocked-road line on the ${what}`);
          assert.doesNotMatch(h, ORDERS, `${at}: no button that orders anything on the ${what}`);
        }
        // the live village lines (its science, its stores, caravans on the road) and the "rival roads" advice are not on the frozen card
        assert.doesNotMatch(s.card, /data-dg-village=/, `${at}: no live village line (science / stores) on the frozen card`);
        assert.ok(!ROADS.test(s.card) && !s.card.includes(t.ecoOnRoad(0, 2).slice(0, 8)), `${at}: no "rival roads" advice, no caravans-on-the-road line`);
        if (GH.economyModel(s.g).blocked.length) blockedAfter++;
        views++;
      }
      // ---- G2: the page loaded again at a later turn, over the section it wrote (a JSON round trip, as the save)
      for (const k of [1, 17, after.length - 1]) {
        const sec = JSON.parse(JSON.stringify(after[k].section)), g = after[k].g;
        assert.equal(sec.end.bell, G.end.bell, `${tag}: the save's end section is the result's`);
        const again = pageLooks([g, after.at(-1).g], t, { saved: sec });
        for (const s of again) assert.equal(noSince(s.card), noSince(first.card), `${tag}: reloaded at t${g.turn}, read at t${s.g.turn}: the card as judged`);
        // …and not from a section that is not this view's or this result's
        assert.equal(GH.restoredEnd(sec, viewOf(g, (P + 1) % 6)), null, `${tag}: another nation's view takes no saved end`);
        assert.equal(GH.restoredEnd(sec, { ...g, result: { ...g.result, bell: g.result.bell + 1 } }), null, `${tag}: another result takes no saved end`);
        assert.equal(GH.restoredEnd(sec, { ...g, posted: g.posted + 1 }), null, `${tag}: another game takes no saved end`);
        reloads++;
      }
    }
    assert.ok(views >= 12 * 50, `${key}: ${views} looks after the result checked`);
    assert.ok(rivalBefore > 0, `${key}: rival lines were on the card before the result (${rivalBefore})`);
    assert.equal(reloads, 36);
    assert.ok(villageBefore > 0, `${key}: the live village lines were on the card before the result (${villageBefore})`);
    // (ui-trim-1217, owner r0ze 2026-12-17: the caravan rule is said once — ecoRaidRule —; the "rival roads" advice is not on the card, before the result either)
    assert.equal(roadsBefore, 0, `${key}: no "rival roads" advice on the card (${roadsBefore})`);
    // the #426 × #389 join (merge-queue-20 D-finish-389b-1): real views whose road is blocked after the result
    if (key !== 'castles') assert.ok(blockedAfter > 100, `${key}: the road was blocked in ${blockedAfter} views after the result`);
    if (key === 'science' || key === 'marker') assert.ok(blockedBefore > 0, `${key}: and in ${blockedBefore} views before it, where the line and its button stood`);
  });
}

// the old "rival roads" advice (goalhud ecoRoads, gone since ui-trim-1217), in both languages
const ROADS = /Rival caravans walk fixed roads|ライバルの隊商は決まった道を通ります/;
test('G3: what happens after the result — a castle taken, a tech learned, a great work grown, the marker taken — is on "Since then" only (EN + JA)', async () => {
  const G = await play('science'), P = 0;
  const at = viewOf(G.after[0], P), base = viewOf(G.after[5], P);
  // the world 5 turns on, with four changes made after the result (the scripted games make none: the world's rivals stop)
  const later = structuredClone(base), turn = G.end.bell + 4;
  const ci = later.castles.findIndex(c => c.holder !== null && c.holder !== undefined), was = later.castles[ci].holder, by = (was + 1) % 6;
  later.castles[ci] = { ...later.castles[ci], holder: by, since: turn };
  const ti = later.science.techs.findIndex(x => !(x.knownBy ?? []).includes(2));
  later.science.techs[ti] = { ...later.science.techs[ti], knownBy: [...(later.science.techs[ti].knownBy ?? []), 2] };
  const si = later.economy.sites.findIndex(s => s.share < 0.9);
  later.economy.sites[si] = { ...later.economy.sites[si], share: later.economy.sites[si].share + 0.1 };
  // (the marker: its holder at the end — Dunmar, 51 turns — loses it to Fjordal at `turn`, after the turns it really held it)
  const e = later.exploration;
  assert.ok(e.holder === 3 && e.since <= G.end.bell, 'Dunmar held the marker at the end');
  later.exploration = { ...e, holder: 5, since: turn, held: later.turn - turn, recent: [...(e.recent ?? []), { bell: turn, kind: 'lost', nation: 3, by: 5, held: turn - e.since }, { bell: turn, kind: 'planted', nation: 5 }].slice(-6) };
  for (const l of LANGS) {
    setLang(l);
    const t = GH.TEXT[l], seen = pageLooks([viewOf(G.before.at(-1), P), at, base, later, { ...later, turn: later.turn + 1 }], t);
    const first = seen[1], last = seen.at(-1);
    assert.equal(sinceOf(first.card), null, `${l}: no "Since then" at the result`);
    assert.equal(sinceOf(seen[2].card), null, `${l}: none while nothing changed`);
    for (const s of seen.slice(3)) {
      assert.equal(noSince(s.card), noSince(first.card), `${l} t${s.g.turn}: the card but "Since then" as at the result`);
      const since = sinceOf(s.card);
      assert.ok(since, `${l}: a "Since then" line`);
      assert.equal(since[1], '4', `${l}: four changes on it (${since[2]})`);
      const want = [t.sinceMove(NAMES[by], '\u0001', turn).split('\u0001')[1], `${turn}`, t.sinceWork('\u0001', Math.floor(100 * later.economy.sites[si].share)).split('\u0001')[1], t.sinceExpPlanted('\u0001', turn).split('\u0001')[1]];
      for (const w of want) assert.ok(since[2].includes(w), `${l}: "${w}" in ${since[2]}`);
      assert.ok(!since[2].includes(t.sinceExpLost('\u0001', turn).split('\u0001')[1]), `${l}: a loss in the turn of a plant is the take itself, one line`);
    }
    // a reload after those changes: the same card and the same line
    const again = pageLooks([last.g], t, { saved: JSON.parse(JSON.stringify(last.section)) })[0];
    assert.equal(again.card, last.card, `${l}: reloaded after the changes: the same card, the same "Since then"`);
  }
});

test('G4: the chronicle\'s goal lines of every real game — one end line naming the path that won (EN + JA), held-long lines up to the result only, nothing new later', async () => {
  const END = { territory: (t, who, g) => t.chronEnd(who, g.need, g.rules.holdBells), science: (t, who, g) => t.chronEndSci(who, g.science.rules.need), economy: (t, who) => t.chronEndEco(who), exploration: (t, who, g) => t.chronEndExp(who, g.exploration.rules.holdBells) };
  const said = new Set();
  for (const key of Object.keys(GAMES)) {
    const G = await play(key);
    for (const P of ALL6) {
      const g = viewOf(G.after[0], P), ev = GH.goalEvents(g), ends = ev.filter(e => e.key.startsWith('end:')), longs = ev.filter(e => e.key.startsWith('long:'));
      const tag = `${key} view ${P}`;
      assert.equal(ends.length, 1, `${tag}: one end line`);
      const e = ends[0];
      assert.equal(e.key, `end:${G.end.bell}`);
      assert.equal(e.bell, G.end.bell, `${tag}: at the result's turn`);
      assert.equal(e.mine, G.end.nations.includes(P), `${tag}: the winners' own line only`);
      assert.equal(e.end, g.result.state);
      // English names every winner and the path; Japanese the same sentence (the nation's name follows the language)
      // (bug-hunt-goalhud-2: a result on two paths says "The game is over." once, at the end of the line)
      const once = (xs, t) => xs.map((x, i) => (i < xs.length - 1 ? x.slice(0, -t.chronOver.length).trimEnd() : x));
      assert.equal(e.words.en, once(G.end.paths.map(p => END[p.path](GH.TEXT.en, p.nations.map(n => NAMES[n]).join(' + '), g)), GH.TEXT.en).join(' '), `${tag}: the English end line`);
      for (const p of G.end.paths) assert.ok(e.words.ja.includes(END[p.path](GH.TEXT.ja, '\u0001', g).split('\u0001')[1].replace(GH.TEXT.ja.chronOver, '')), `${tag}: the Japanese end line names ${p.path}: ${e.words.ja}`);
      assert.equal(e.words.ja.split(GH.TEXT.ja.chronOver).length, 2, `${tag}: the Japanese line says the game is over once: ${e.words.ja}`);
      assert.doesNotMatch(e.words.ja, /[A-Za-z]{3,}/, `${tag}: no English in the Japanese line`);
      assert.doesNotMatch(`${e.words.en}${e.words.ja}`, /season|シーズン|\bAI\b/i);
      said.add(e.words.en);
      // the held-long lines: every castle held long by the result's turn, none after it, each once
      const want = g.progress.flatMap(x => (x.castles ?? []).filter(k => k.longAt <= G.end.bell).map(k => `${x.nation}:${k.p},${k.q},${k.tile}@${k.longAt}`)).sort();
      assert.deepEqual(longs.map(x => `${x.holder}:${x.p},${x.q},${x.tile}@${x.bell}`).sort(), want, `${tag}: the held-long lines`);
      assert.ok(longs.every(x => x.bell <= G.end.bell && x.mine === (x.holder === P)), `${tag}: none after the result's turn; mine = the viewer's nation's`);
      assert.equal(new Set(ev.map(x => x.key)).size, ev.length, `${tag}: every key once`);
      // 60 turns on, and at every look between: the same lines (a castle held long after the end counts for nothing)
      for (const g1 of G.after) assert.deepEqual(GH.goalEvents(viewOf(g1, P)).map(x => x.key).sort(), ev.map(x => x.key).sort(), `${tag} t${g1.turn}: no line added after the result`);
      // before the result: no end line
      assert.ok(!GH.goalEvents(viewOf(G.before.at(-1), P)).some(x => x.key.startsWith('end:')), `${tag}: no end line before the result`);
    }
    assert.ok(GH.goalEvents(viewOf(G.after[0], 0)).some(x => x.key.startsWith('long:')), `${key}: the game has held-long lines`);
  }
  assert.equal(said.size, 5, 'five different end lines: the castles, science (two winners), castles + great work, the marker twice');
  // a castle whose hold ran out only AFTER the result gets no line (the world's castles keep their holders; on a record
  // 60 turns on, every castle taken shortly before the end is "held long" by then)
  const late = Object.keys(GAMES).map(k => played[k]).flatMap(G => G.after.at(-1).progress.flatMap(x => (x.castles ?? []).filter(k => k.longAt > G.end.bell && k.longAt <= G.after.at(-1).turn)));
  assert.ok(late.length > 0, `real castles reached their hold after the result (${late.length}) and got no line`);
});

test('G5 (#426 nit-2): ownWinReached on real games — never for a nation that did not win, the winners\' before the result; no rival warning to a winner', async () => {
  // the warnings that are a rival's race (told by goalAlerts' own words: a rival near / at the castles' need, near / at
  // the techs' need, a great work nearly built, a rival on the marker / half its hold; and, since #392 (item21 diplomacy,
  // merged after this test: merge-queue-22), a rival chosen by the world council) — every one of them, no other
  // (… and, since 2026-12-29, a rival that announced its win by science or took its castle back after it: the War only)
  const RACE_KINDS = ['near', 'full', 'sciNear', 'sciFull', 'sciRival', 'sciAgain', 'ecoNear', 'expRival', 'expHalf', 'dipRival'];
  assert.deepEqual([...GH.RIVAL_RACES].sort(), [...RACE_KINDS].sort(), 'the rival-race warnings hidden from a winner in waiting');
  const isRace = k => RACE_KINDS.includes(k);
  let reached = 0, hidden = 0, toldLosers = 0, ownTold = 0;
  const toldKinds = new Set();
  for (const key of Object.keys(GAMES)) {
    const G = await play(key), winners = new Set(G.end.nations);
    for (const P of ALL6) {
      const looks = G.before.map(g => viewOf(g, P)), on = looks.filter(g => GH.ownWinReached(g));
      if (!winners.has(P)) { assert.equal(on.length, 0, `${key} view ${P}: lost, yet "reached" at t${on[0]?.turn}`); continue; }
      // a winner: only in the last turns before the result (the judge runs after the reached turn's resolve)
      assert.ok(on.every(g => g.turn >= G.end.bell), `${key} view ${P}: "reached" not before the result's turn ${G.end.bell} (t${on[0]?.turn})`);
      const path = G.end.paths.find(p => p.nations.includes(P)).path;
      // (a great work's completion reaches the record together with the result in these games: no window to see)
      if (path !== 'economy') assert.ok(GH.ownWinReached(looks.at(-1)), `${key} view ${P} (${path}): reached in the last look before the result (t${looks.at(-1).turn})`);
      assert.equal(GH.ownWinReached(viewOf(G.after[0], P)), false, `${key} view ${P}: not once the result is given`);
      reached += on.length;
    }
    // the same two records — 25 turns apart, as a reload's baseline against the page's first look — seen by every nation:
    // the losers are told the rival races; a winner whose path is reached is told none of them
    const now = G.before.at(-1), then = G.before.find(g => g.turn >= now.turn - 25);
    for (const P of ALL6) {
      const kinds = GH.goalAlerts(viewOf(then, P), viewOf(now, P), []).map(a => a.kind), races = kinds.filter(isRace);
      if (GH.ownWinReached(viewOf(now, P))) { assert.deepEqual(races, [], `${key} view ${P}: a winner in waiting is told no rival race`); hidden++; ownTold += kinds.length; }
      else if (!winners.has(P)) { toldLosers += races.length; for (const k of races) toldKinds.add(k); }
    }
    // …and one look earlier, when its path was not yet reached, the same winner was still told them
  }
  assert.ok(reached >= 6, `the window was seen in real games (${reached} looks)`);
  assert.ok(hidden >= 5, `${hidden} winners' views in the window`);
  assert.ok(toldLosers >= 10, `the losers of the same games were told ${toldLosers} rival-race warnings over the same records`);
  assert.ok(toldKinds.size >= 4, `… of ${toldKinds.size} kinds (${[...toldKinds].sort()})`);
  // a winner still racing (one look before its path is reached) is told the rival races over the same span
  let before = 0;
  for (const key of ['science', 'marker', 'markerOwn', 'castles']) {
    const G = played[key];
    for (const P of G.end.nations) {
      const i = G.before.findIndex(g => GH.ownWinReached(viewOf(g, P)));
      const now = G.before[i - 1], then = G.before.find(g => g.turn >= now.turn - 40);
      before += GH.goalAlerts(viewOf(then, P), viewOf(now, P), []).filter(a => isRace(a.kind)).length;
    }
  }
  assert.ok(before >= 3, `one look before their path was reached the winners were still told rival races (${before})`);
  assert.ok(ownTold >= 1, `a winner in waiting is still told what is its own (${ownTold} notices: captures, its claim)`);
});

test('G6: PR CI runs the two browser checks of test-gaps-32 (walletless-demo, muted, the runtime mute belt)', () => {
  const ci = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8');
  const at = ci.indexOf('\n  walletless-demo:'), next = ci.slice(at + 5).search(/\n  [a-z][\w-]*:\n/);
  assert.ok(at > 0);
  const job = next < 0 ? ci.slice(at) : ci.slice(at, at + 5 + next);
  for (const [name, run, pins] of [
    ['Walletless demo, the whole goal card stands as judged', /^node test-gaps-32-card\.mjs --dir dist-pages --origin "\$ORIGIN" --prefix "\$BASE"$/, [/chromium\.launch\(muted\(/, /reload\(/, /data-dg-sci-frozen|dgSciFrozen/, /demoCastles/]],
    ['Walletless demo, a press on a figure selects its village', /^node test-gaps-32-real\.mjs --dir dist-pages --origin "\$ORIGIN" --prefix "\$BASE"/, [/chromium\.launch\(muted\(/, /testPlay\.join/, /touch \? board\.tap\(how\) : board\.click\(how\)/, /lordAt/, /testPlay\.economyShare/]],
  ]) {
    const step = job.match(new RegExp(`- name: ${name}[^\\n]*\\n(?:\\s{8}[^\\n]*\\n)+?\\s{8}run: ([^\\n]+)`));
    assert.ok(step, `the step "${name} …" is in the walletless-demo job`);
    assert.match(step[1], run);
    assert.match(step[0], /NODE_OPTIONS: --import=\$\{\{ github\.workspace \}\}\/scripts\/browser\/mute-belt\.mjs/, 'with the runtime mute belt');
    assert.match(step[0], /timeout-minutes: \d+/);
    const h = readFileSync(new URL(`../demo/${step[1].match(/test-gaps-32-\w+\.mjs/)[0]}`, import.meta.url), 'utf8');
    for (const p of pins) assert.match(h, p);
    // (its presses are a player's own, made through the board's locator. A raw one is lost when a press with a time limit gave
    //  up just before it and left Playwright's guard in the page: red by chance, nothing wrong with the page)
    if (name.includes('a press on a figure')) assert.doesNotMatch(h, /page\.(mouse|touchscreen)\.\w+\(/, 'no raw press');
  }
});
