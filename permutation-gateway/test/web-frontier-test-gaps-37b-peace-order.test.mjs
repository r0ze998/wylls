// test-gaps-37b (reports/test-gaps-37b.md): breaks of #436 (fix-loop49: the peace button only when a press can succeed,
// else the reason and the turns left; a rival hidden after the player's own win by turn order — castles only) and of #440
// (fix-council-text: the council's end sentence and the card's "first council … then every …") that no test caught.
// Each test names the deliberate breaks it catches ([M..] demodiplo.mjs, [C..] the card's peace rows, [R..] the race line's
// turn order, [T..] the council text, [L..] liveworld.mjs; evidence/test-gaps-37b/scripts/muts.py). Hand-made states and
// records; one test (L1) plays the keyless in-memory demo world as fix-loop49's does. No network, no process. Key-free.
// Not pinned on purpose: the player's OWN science reach turn before the judge stamps it (open PR #448 changes it — every
// record here has the stamp, or the player's win is by another path), any rival science turn count (#435 #444 #450), whom
// the line names among several rivals that can all win (Q-LP50-1), a tech learned a turn after another win (Q-VP436-1).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import * as D from '../screens/demodiplo.mjs';
import * as WP from '../screens/demowin.mjs';
import * as G from '../screens/demogoal.mjs';
import { TEXT, diplomacyModel, diplomacyRows, raceModel, reachTurnOf, ownReachTurn, ownWinReached, goalEvents } from '../demo/src/goalhud.mjs';

const R = D.DEMO_DIPLOMACY;
const started = () => { const st = D.createDiplomacy({ ...R }); st.start = 0; return st; };
const war = (st, bell, a, b) => { D.recordLoss(st, bell, a, b, st.rules.warLoss); D.recordLoss(st, bell, b, a, st.rules.warLoss); };
const truce = (st, by, a, b, bell, state) => st.truces.push({ by, a, b, bell, end: bell + st.rules.truceBells, state });
const snap = st => JSON.stringify([st.truces, st.log, st.damage, st.favour, st.earned]);

test('P1 [M2 M9 M18–M23]: mediateWhy says mediate\'s codes in mediate\'s order, changes nothing, and only a Refused press is logged', () => {
  const fresh = D.createDiplomacy({ ...R });
  assert.equal(D.mediateWhy(fresh, { by: 0, a: 1, b: 2, bell: 5 }), 'NotStarted');
  assert.equal(D.mediateWhy(fresh, { by: 0, a: 1, b: 1, bell: 5 }), 'NotStarted', 'before the round starts nothing else is said');
  const st = started();
  war(st, 1, 1, 2); war(st, 1, 3, 4); war(st, 1, 0, 5);
  for (const bad of [{ by: 0, a: 1, b: 1, bell: 5 }, { by: 9, a: 1, b: 2, bell: 5 }, { by: 0, a: 1, b: 2, bell: 1.5 }, { by: 0, a: 1, b: null, bell: 5 }]) assert.equal(D.mediateWhy(st, bad), 'BadData', JSON.stringify(bad));
  // the council has chosen its winner: Done — before Party, before NoWar
  const done = started(); war(done, 1, 1, 2); done.reach = { bell: 3, nations: [4] };
  assert.equal(D.mediateWhy(done, { by: 0, a: 1, b: 2, bell: 5 }), 'Done');
  assert.equal(D.mediateWhy(done, { by: 1, a: 1, b: 3, bell: 5 }), 'Done');
  // the mediator's own war: Party — before NoWar (0–3 is no war) and for a real war of its own (0–5)
  assert.equal(D.mediateWhy(st, { by: 0, a: 0, b: 3, bell: 5 }), 'Party');
  assert.equal(D.mediateWhy(st, { by: 5, a: 0, b: 5, bell: 5 }), 'Party');
  assert.equal(D.mediateWhy(st, { by: 0, a: 1, b: 3, bell: 5 }), 'NoWar');
  assert.equal(D.mediateWhy(st, { by: 0, a: 2, b: 1, bell: 5 }), null, 'a real war of two others, either order');
  // another mediator's truce is not the player's: nation 5 keeps 1–2, the player may still end 3–4; nation 5 may not
  assert.equal(D.mediate(st, { by: 5, a: 1, b: 2, bell: 5 }).ok, true);
  assert.equal(D.mediateWhy(st, { by: 0, a: 3, b: 4, bell: 6 }), null, '[M2] Busy is the mediator\'s own truce only');
  assert.equal(D.mediateWhy(st, { by: 5, a: 3, b: 4, bell: 6 }), 'Busy');
  assert.equal(D.mediateWhy(st, { by: 5, a: 1, b: 3, bell: 6 }), 'NoWar', 'NoWar before Busy');
  // Busy before Recent: the player keeps 3–4 (from 10) while 1–2, whose kept truce (from 8) is 21 turns old, fight again
  const both = started(); war(both, 1, 1, 2); war(both, 1, 3, 4);
  truce(both, 5, 1, 2, 8, 'kept'); truce(both, 0, 3, 4, 10, 'on');
  assert.equal(D.mediateWhy(both, { by: 0, a: 1, b: 2, bell: 29 }), 'Busy', '[M18] mediate\'s order: Busy, then Recent');
  assert.equal(D.mediateWhy(both, { by: 4, a: 1, b: 2, bell: 29 }), 'Recent', 'for a free mediator the pair\'s gap');
  // asking changes nothing; a press refused for any reason but Refused writes no log line
  for (const [s, q] of [[st, { by: 5, a: 3, b: 4, bell: 6 }], [st, { by: 0, a: 1, b: 3, bell: 6 }], [st, { by: 0, a: 0, b: 5, bell: 6 }], [both, { by: 4, a: 1, b: 2, bell: 29 }], [done, { by: 0, a: 1, b: 2, bell: 5 }], [st, { by: 0, a: 1, b: 1, bell: 6 }]]) {
    const before = snap(s), why = D.mediateWhy(s, q);
    assert.equal(snap(s), before, `asking ${why} changes nothing`);
    assert.deepEqual(D.mediate(s, q), { ok: false, code: why });
    assert.equal(snap(s), before, `[M9] a press refused as ${why} leaves no log line`);
  }
});

test('P2 [M10 M12 M15 M16]: the pair\'s gap is counted from the pair\'s own LAST truce; Recent on the gap\'s last turn, the button on the next; `again` only with Recent', () => {
  const st = started();
  war(st, 60, 1, 2); war(st, 60, 3, 4);
  truce(st, 0, 1, 2, 2, 'kept'); truce(st, 5, 1, 2, 50, 'kept'); truce(st, 5, 3, 4, 70, 'kept');
  assert.equal(D.pairAgainAt(st, 1, 2), 50 + R.pairGap, '[M10] the last truce of the pair, [M12] not another pair\'s later one');
  assert.equal(D.pairAgainAt(st, 2, 1), 50 + R.pairGap, 'either order');
  assert.equal(D.pairAgainAt(st, 3, 4), 70 + R.pairGap);
  assert.equal(D.pairAgainAt(st, 0, 5), null, 'a pair that never had a truce');
  const last = 50 + R.pairGap - 1;
  let w = D.recordOf(st, 0, last).wars;
  assert.deepEqual(w.map(x => [x.a, x.b, x.why, x.again]), [[1, 2, 'Recent', last + 1], [3, 4, 'Recent', 70 + R.pairGap]], '[M16] the last turn of the gap is still Recent: one turn to go');
  assert.equal(D.mediate(st, { by: 0, a: 1, b: 2, bell: last }).code, 'Recent');
  w = D.recordOf(st, 0, last + 1).wars;
  assert.equal(w[0].why, null, 'the turn `again` names: the button');
  assert.equal('again' in w[0], false, '[M15] no `again` on a war the player may end');
  assert.equal(w[1].why, 'Recent');
  // Busy on a pair whose gap is also running: the reason is Busy and carries no turn
  truce(st, 0, 4, 5, last - 3, 'on');
  w = D.recordOf(st, 0, last).wars;
  assert.deepEqual(w.map(x => [x.why, 'again' in x]), [['Busy', false], ['Busy', false]]);
});

const card = (wars, truces = []) => ({ posted: 10, player: 1, turn: 70, need: 3, rules: G.DEMO_GOAL, castles: [], progress: [], favours: WP.NATION_PATHS.map(x => x.path),
  diplomacy: { rules: R, start: 10, nextSession: 85, streak: null, favour: [0, 45, 0, 0, 20, 0], opinions: {}, leaning: {}, pledge: { vote: null, buy: 0, counter: {} }, village: [10, 200, 50],
    requests: [], caravans: [], wars, truces, sessions: [], recent: [], reach: null } });
const rows = (g, l, opts) => diplomacyRows(diplomacyModel(g), TEXT[l], opts);
const whyText = (html, a, b) => html.match(new RegExp(`<p data-dg-dip-war="${a}:${b}">[^<]*<span class="dg-muted" data-dg-dip-medwhy="[^"]*">([^<]*)</span></p>`))?.[1];

test('P3 [C3 C5–C9 C11]: the card\'s reason — one turn left, the last turn, a record without `again`, the other refusal codes; every war stays listed', () => {
  const g = card([{ a: 0, b: 2, lostA: 90, lostB: 90, why: 'Recent', again: 71 }, { a: 0, b: 3, lostA: 90, lostB: 90, why: 'Recent', again: 70 }, { a: 0, b: 4, lostA: 90, lostB: 90, why: 'Recent', again: 61 },
    { a: 0, b: 5, lostA: 90, lostB: 90, why: 'Recent' }, { a: 2, b: 3, lostA: 90, lostB: 90, why: 'Done' }, { a: 2, b: 4, lostA: 90, lostB: 90, why: 'NoWar' }, { a: 2, b: 5, lostA: 90, lostB: 90, why: 'NotARealCode' }, { a: 3, b: 4, lostA: 90, lostB: 90, why: null }]);
  const en = rows(g, 'en'), ja = rows(g, 'ja');
  assert.equal(whyText(en, 0, 2), 'They made a truce not long ago: you can make peace here again in 1 turn.', '[C6] one turn left is a count');
  assert.equal(whyText(ja, 0, 2), 'この2国は少し前に休戦しました。あと1ターンで、また和平を取り持てます。', '[C7]');
  for (const b of [3, 4, 5]) {
    assert.equal(whyText(en, 0, b), 'They made a truce not long ago: you can make peace here again next turn.', `[C5 C8] 0–${b}: no turns left to count`);
    assert.equal(whyText(ja, 0, b), 'この2国は少し前に休戦しました。次のターンから、また和平を取り持てます。', `[C9] 0–${b}`);
  }
  // a code the card has no peace words for reads as the press's own refusal; one it does not know at all as "cannot be done"
  assert.equal(whyText(en, 2, 3), TEXT.en.dipRefused.Done, '[C3]');
  assert.equal(whyText(ja, 2, 3), TEXT.ja.dipRefused.Done);
  assert.equal(whyText(en, 2, 4), TEXT.en.dipRefused.NoWar);
  assert.equal(whyText(en, 2, 5), TEXT.en.dipRefused.BadData);
  assert.equal(whyText(ja, 2, 5), TEXT.ja.dipRefused.BadData);
  // every war is still on the card, in the record's order, with its "at war" words; exactly one button
  for (const html of [en, ja]) {
    assert.deepEqual([...html.matchAll(/data-dg-dip-war="(\d):(\d)"/g)].map(m => `${m[1]}:${m[2]}`), ['0:2', '0:3', '0:4', '0:5', '2:3', '2:4', '2:5', '3:4'], '[C11] a war that cannot be ended now is not dropped');
    assert.deepEqual([...html.matchAll(/data-dg="med" data-a="(\d)" data-b="(\d)"/g)].map(m => `${m[1]}:${m[2]}`), ['3:4']);
    assert.equal((html.match(/data-dg-dip-medwhy=/g) ?? []).length, 7);
  }
  assert.match(en, /<p data-dg-dip-war="0:2">\S+ and \S+ are at war\. <span class="dg-muted" data-dg-dip-medwhy="Recent">/, 'the war\'s own line stands before its reason');
});

test('P4 [C10 C12]: the peace button is disabled while the card is busy; a truce is listed even when no war is', () => {
  const g = card([{ a: 3, b: 4, lostA: 90, lostB: 90, why: null }, { a: 0, b: 2, lostA: 90, lostB: 90, why: 'Busy' }]);
  for (const l of ['en', 'ja']) {
    assert.match(rows(g, l, { busy: true }), /<button type="button" data-dg="med" data-a="3" data-b="4" disabled>/, `${l}: [C10] no second press while one is on its way (or after the result)`);
    assert.match(rows(g, l), /<button type="button" data-dg="med" data-a="3" data-b="4">/, `${l}: and live otherwise`);
  }
  const only = card([], [{ by: 1, a: 3, b: 4, bell: 60, end: 80, state: 'on' }]);
  const en = rows(only, 'en'), ja = rows(only, 'ja');
  assert.ok(en.includes(`>${TEXT.en.dipWars}</h4><p class="dg-muted" data-dg-dip-truce="3:4">Truce `), '[C12] the player\'s truce with every war ended: under the wars\' heading');
  assert.match(en, /data-dg-dip-truce="3:4">Truce \S+ – \S+: 10 turns to go\.<\/p>/);
  assert.ok(ja.includes(`>${TEXT.ja.dipWars}</h4><p class="dg-muted" data-dg-dip-truce="3:4">`), 'JA');
  assert.match(ja, /data-dg-dip-truce="3:4">[^<]*の休戦：あと10ターン。<\/p>/);
  assert.doesNotMatch(rows(card([], []), 'en'), /dg-dip-truce|dg-dip-war/, 'neither: no section');
});

// A record at turn 136 with every path's part; `over` sets the parts a case needs. Nation 2 is the player.
const prog = over => [0, 1, 2, 3, 4, 5].map(n => ({ nation: n, held: 0, own: 1, captured: 0, capturedLong: 0, reachAt: null, castles: [], ...(over[n] ?? {}) }));
const reached = at => ({ captured: 3, capturedLong: 3, reachAt: at, castles: [{ from: at - 60, longAt: at - 40 }, { from: at - 40, longAt: at - 20 }, { from: at - 20, longAt: at }] });
const sci = (at, reach = null) => ({ rules: { need: 3, cost: 60 }, start: 43, known: at.map(x => x.filter(Number.isInteger).length), at, techs: [], reach });
const NONE = [null, null, null, null];
const rec = (over = {}) => ({ posted: 43, player: 2, turn: 136, need: 3, rules: G.DEMO_GOAL, castles: [], result: null, favours: WP.NATION_PATHS.map(x => x.path), progress: prog({}), ...over });

test('R1 [R1–R8]: reachTurnOf — the need-th learn turn whatever the techs\' order, the judge\'s stamp first and only for the nations it names, each path\'s own part', () => {
  // (learn bells are listed by tech, not by time: nation 2 learned tech 0 last)
  const s = sci([NONE, [100, 120, null, null], [134, 110, null, 125], [100, 130, 140, 120], NONE, [90, null, null, null]]);
  const g = rec({ science: s });
  assert.equal(reachTurnOf(g, 2, 'science'), 134, '[R2] the third in time, not the third in the list');
  assert.equal(reachTurnOf(g, 3, 'science'), 130, '[R1] with four techs, the turn of the third');
  assert.equal(reachTurnOf(g, 1, 'science'), null, 'two techs: not reached');
  assert.equal(reachTurnOf(g, 4, 'science'), null);
  const judged = rec({ science: { ...s, reach: { bell: 129, nations: [3] } } });
  assert.equal(reachTurnOf(judged, 3, 'science'), 129, '[R3] the judge\'s own turn when it named the nation');
  assert.equal(reachTurnOf(judged, 2, 'science'), 134, '[R4] a stamp that does not name the nation is not its turn');
  assert.equal(reachTurnOf(judged, 1, 'science'), null);
  // the great work: `done`, or the judge's stamp; the marker and the council: the stamp alone
  const e = { rules: {}, sites: [{ nation: 5, share: 1, done: 120 }, { nation: 1, share: 0.6, done: null }], reach: null };
  assert.equal(reachTurnOf(rec({ economy: e }), 5, 'economy'), 120, '[R6]');
  assert.equal(reachTurnOf(rec({ economy: e }), 1, 'economy'), null);
  assert.equal(reachTurnOf(rec({ economy: { ...e, reach: { bell: 119, nations: [5] } } }), 5, 'economy'), 119, '[R5]');
  assert.equal(reachTurnOf(rec({ economy: { ...e, reach: { bell: 119, nations: [5] } } }), 1, 'economy'), null);
  const x = { exploration: { reach: { bell: 90, nations: [3] } }, diplomacy: { reach: { bell: 110, nations: [0] } } };
  assert.deepEqual([reachTurnOf(rec(x), 3, 'exploration'), reachTurnOf(rec(x), 2, 'exploration'), reachTurnOf(rec(x), 0, 'diplomacy'), reachTurnOf(rec(x), 3, 'diplomacy')], [90, null, 110, null], '[R7 R8]');
  assert.equal(reachTurnOf(rec({ progress: prog({ 4: reached(135) }) }), 4, 'territory'), 135);
  assert.equal(reachTurnOf(rec(), 4, 'territory'), null);
  assert.equal(reachTurnOf(rec(x), 3, 'no-such-path'), null);
  assert.equal(reachTurnOf(null, 3, 'science'), null);
});

// the player's own win by a path whose turn the record tells for sure (never its unjudged science: open PR #448)
const WORK = at => ({ economy: { rules: {}, sites: [{ nation: 2, share: 1, done: at }], reach: null } });
const MARKER = at => ({ exploration: { rules: { holdBells: 65, minTroops: 10 }, start: 43, holder: 2, held: 65, legs: [], recent: [], reach: at === null ? null : { bell: at, nations: [2] } } });
const COUNCIL = at => ({ diplomacy: { rules: R, start: 43, nextSession: null, streak: { nation: 2, count: R.needStreak }, favour: [0, 0, 0, 0, 0, 0], leaning: {}, sessions: [], reach: { bell: at, nations: [2] } } });

test('R2 [R7–R10 R20]: the player\'s own reach turn is the EARLIEST path reached by now — great work, marker, council — and a rival\'s castles after it are not "being confirmed"', () => {
  for (const [name, own, at] of [['great work', WORK(130), 130], ['marker', MARKER(130), 130], ['council', COUNCIL(130), 130]]) {
    const after = rec({ ...own, progress: prog({ 4: reached(131) }) });
    assert.equal(ownWinReached(after), true, name);
    assert.equal(ownReachTurn(after), at, `${name}: [R20/R7/R8] its turn is read`);
    assert.equal(raceModel(after).rival, null, `${name}: castles reached a turn later cannot win`);
    const same = rec({ ...own, progress: prog({ 4: reached(130) }) });
    assert.equal(raceModel(same).rival?.nation, 4, `${name}: the same turn ties — still named`);
    assert.equal(raceModel(same).rival.left, 0);
  }
  // two of the player's own paths reached: the earlier one decides (great work 130, its castles 134; the rival's 132)
  const two = rec({ ...WORK(130), progress: prog({ 2: reached(134), 4: reached(132) }) });
  assert.equal(ownReachTurn(two), 130, '[R10] the earliest');
  assert.equal(raceModel(two).rival, null, 'the rival\'s 132 is after the player\'s 130');
  // a countdown still running is not a reach: the player's castles at 140 (turn 136) alone
  const future = rec({ progress: prog({ 2: reached(140) }) });
  assert.equal(ownWinReached(future), false);
  assert.equal(ownReachTurn(future), null, '[R9] a reach turn after the record\'s turn is not counted');
  assert.equal(ownReachTurn(rec({ ...WORK(130), progress: prog({ 2: reached(140) }) })), 130);
  assert.equal(ownReachTurn(rec()), null);
  assert.equal(ownReachTurn({ ...rec(WORK(130)), player: null }), null, 'the keyless viewer before Join');
});

test('R3 [R15]: the player\'s win reached but its turn not told (marker held, no stamp yet) — a rival\'s reached castles stay named', () => {
  const g = rec({ ...MARKER(null), progress: prog({ 4: reached(135) }) });
  assert.equal(ownWinReached(g), true);
  assert.equal(ownReachTurn(g), null);
  const r = raceModel(g);
  assert.equal(r.rival?.nation, 4, 'nothing says the rival was later: not hidden');
  assert.equal(r.rival.left, 0);
  // and a rival still on its way is dropped as before (#432)
  assert.equal(raceModel(rec({ ...MARKER(null), progress: prog({ 4: { captured: 2, capturedLong: 2 } }) })).rival, null);
});

test('R4 [R17]: a rival whose castles came too late does not hide another rival that shares the win', () => {
  // the judge stamped science at 134 for the player (2) AND Ember (4); Borealis' (1) castles reached 135
  const s = sci([NONE, NONE, [110, 125, 134, null], NONE, [100, 120, 134, null], NONE], { bell: 134, nations: [2, 4] });
  const g = rec({ science: s, progress: prog({ 1: reached(135) }) });
  assert.equal(ownWinReached(g), true);
  assert.equal(ownReachTurn(g), 134);
  const r = raceModel(g);
  assert.ok(r.rival, 'the co-winner is named');
  assert.deepEqual([r.rival.nation, r.rival.path, r.rival.left], [4, 'science', 0], 'Ember by science, not Borealis\' late castles and not nobody');
  // with the late castles alone, nobody; with castles in time alone, their holder
  assert.equal(raceModel(rec({ science: { ...s, at: s.at.map((x, n) => (n === 4 ? NONE : x)), known: [0, 0, 3, 0, 0, 0], reach: { bell: 134, nations: [2] } }, progress: prog({ 1: reached(135) }) })).rival, null);
  assert.equal(raceModel(rec({ science: { ...s, at: s.at.map((x, n) => (n === 4 ? NONE : x)), known: [0, 0, 3, 0, 0, 0], reach: { bell: 134, nations: [2] } }, progress: prog({ 1: reached(134) }) })).rival?.nation, 1);
});

test('T1 [T4 T5 T8–T12]: the council rule\'s numbers each stand in their own place (EN + JA); a call without the first council reads "every N"; a shared win\'s end line is the player\'s whichever winner it is', () => {
  // distinct numbers: 4 votes needed, 3 councils in a row, every 30, first after 50
  assert.equal(TEXT.en.dipRule(4, 3, 30, 50), 'The world council first meets 50 turns after you found your village, then every 30 turns. Each nation votes for ANOTHER nation, never itself. A nation named by at least 4 of the other five nations, with the most votes of all, is chosen (on a tie, the one that delivered the most aid). Chosen at 3 councils in a row, it wins. Only one nation can win.');
  assert.equal(TEXT.ja.dipRule(4, 3, 30, 50), '世界会議は、あなたが村を開いてから50ターン後に初めて開かれ、そのあとは30ターンごとに開かれます。どの国も、自分以外の国に1票を入れます。自分以外の5国のうち4国以上に選ばれ、票がいちばん多い国が「盟主」に選ばれます（同票なら、援助をいちばん多く届けた国）。3回続けて選ばれた国の勝ちです。勝つのは1国だけです。');
  // [T4 T5] three arguments (a caller that knows no first council): the plain line, never "first meets 0 turns" / "undefined"
  assert.ok(TEXT.en.dipRule(4, 3, 30).startsWith('Every 30 turns the world council meets. Each nation votes'));
  assert.ok(TEXT.ja.dipRule(4, 3, 30).startsWith('30ターンごとに世界会議が開かれます。どの国も'));
  for (const l of ['en', 'ja']) assert.doesNotMatch(TEXT[l].dipRule(4, 3, 30), /undefined|NaN|\b0 turns|0ターン後/);
  // [T12] a win shared by the castles (Borealis) and the council (Ember): the end line is `mine` for either winner, not for a third nation
  const base = { posted: 10, turn: 92, need: 3, rules: G.DEMO_GOAL, castles: [], progress: [], diplomacy: { rules: R } };
  const result = state => ({ state, bell: 90, nations: [1, 4], paths: [{ path: 'territory', nations: [1] }, { path: 'diplomacy', nations: [4] }] });
  const end = (player, state) => goalEvents({ ...base, player, result: result(state) }).find(x => x.key === 'end:90');
  assert.deepEqual([end(1, 'won').mine, end(4, 'won').mine, end(3, 'lost').mine], [true, true, false]);
  assert.equal(end(4, 'won').words.ja, `ボレアリスの勝利：ほかの国の旗の城を3つ、それぞれ${G.DEMO_GOAL.holdBells}ターン守り切りました。エンバーの勝利：世界会議に${R.needStreak}回続けて選ばれました。ゲームは終わりました。`, 'JA: both sentences, the castles\' then the council\'s (bug-hunt-goalhud-2: "the game is over" once, no space)');
});

test('L1 [L8 L9]: the world\'s peace route — "found your village first" before Join; a press that makes a truce answers with its own turn and the truce\'s end', async () => {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: 12, delay: 3, landMs: 400, wall: () => real, goal: true, science: true, economy: true, exploration: true, diplomacy: true });
  const step = ms => { real += ms; live.clock(); };
  live.seen(); step(4_000);
  const early = (await live.relay('POST', '/gw/f/sample/mediate', { a: 1, b: 2 })).body;
  assert.deepEqual([early.ok, early.code], [false, 'NoVillage'], '[L9] before the player has a village');
  assert.equal(live.testPlay.join(0).ok, true);
  step(6_000);
  let made = null;
  for (let k = 0; k < 200 && !made; k++) {
    step(12_000);
    const g = live.summary().goal;
    if (g.result) break;
    const w = (g.diplomacy?.wars ?? []).find(x => x.a !== g.player && x.b !== g.player && x.why === null);
    if (!w) continue;
    const r = (await live.relay('POST', '/gw/f/sample/mediate', { a: w.b, b: w.a })).body;
    made = { r, turn: g.turn, w, truce: live.summary().goal.diplomacy.truces.find(x => x.a === w.a && x.b === w.b) };
  }
  assert.ok(made, 'a war the player could end came up');
  assert.deepEqual(made.r, { ok: true, a: made.w.a, b: made.w.b, end: made.turn + R.truceBells, turn: made.turn }, '[L8] the answer the card counts "if it holds N turns" from');
  assert.deepEqual([made.truce?.by, made.truce?.bell, made.truce?.end, made.truce?.state], [0, made.turn, made.turn + R.truceBells, 'on']);
});
