// fix-loop40 (owner r0ze 2026-11-30 18:14, "all recommended": inbox 2026-11-30-1814-r0ze-1800-all-recommended.md) — the
// walletless demo after loop-play40. Display only: no rule, no world id, the save's own goal section gains one field.
//   Q-LP40-1 (a)  pressing a character standing by its village (the big figure on the gold ring) is a press on its
//                 village — it selected the bare tile under its feet, "Plains" (BREAK-1)
//   Q-LP40-2 (a)  a phone's March card from the host bar: the host bar steps aside, the card folds to its title + castle
//                 row at the foot, the goal card folds to its header (BREAK-2: the two covered the map)
//   Q-LP40-3 (a)  castle alarms name the attacker
//   Q-LP40-4 (b)  the chronicle tells castles held long and how the game ended
//   Q-LP40-5 (a)  after the result the goal card stands as it was judged, with a "Since then" line
//   nit-2         a clash report's side of the player's whole nation says so, with the player's own hosts' part
//   nit-4         after the result no to-do advises a march ("Hosts ready to march")
//   merge #375    (Q-VPR389-1 (a), provisional) the end line names the winning path; the science rows freeze at the result too
// The browser check is the playtest in the PR (headless Chrome, EN + JA, phone + PC).
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { FrontierMap } from '../../permutation-server/web/frontier/map/fmap.mjs';
import { tileHex } from '../../permutation-server/web/frontier/fgeo.mjs';
import { hostId } from '../../permutation-server/web/frontier/faddr.mjs';
import { attentionItems } from '../../permutation-server/web/frontier/hud/hud.mjs';
import { sidesOf, renderVersus, renderSides } from '../../permutation-server/web/frontier/screens/report.mjs';
import { chronicleRows } from '../../permutation-server/web/frontier/screens/chronicle.mjs';
import * as GH from '../demo/src/goalhud.mjs';
import * as PL from '../demo/src/phonelayout.mjs';
import * as E from '../screens/demoeconomy.mjs';
import { DEMO_EXPLORATION } from '../screens/demoexplore.mjs';

afterEach(() => setLang('ja'));
const src = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');
const flat = h => [h].flat(Infinity).map(String).join('');
const AI = /\bAI\b/;

// ------------------------------------------------------------------ Q-LP40-1
/** A map that drew one character by its village at screen (200, 300), and maybe a host's figure elsewhere. */
function fakeMap({ place = { at: 'home' }, host = null, alpha = 1, own = true } = {}) {
  const m = Object.create(FrontierMap.prototype);
  Object.assign(m, {
    drawnLod: 'tile', lod: 'tile', pick: null, keeps: { on: false }, source: () => ({}), cam: { drawn: { zoom: 1.4 } },
    art: { tokens: [{ x: 10, y: 20, p: 1, q: -1, tile: 4, faction: 2, kind: 'character', alpha, hosts: [],
      character: { key: 'cinder', own, id: 'me', at: '1,-1,9', home: true, share: 1, place: { ...place, p: 1, q: -1, tile: 9 }, host } }] },
    standAt: () => ({ k: 1 }), project: (x, y) => (x === 10 && y === 20 ? { x: 200, y: 300 } : { x: -999, y: -999 }),
  });
  return m;
}
test('Q-LP40-1 (a): a press on the character standing by its village selects its VILLAGE\'s tile, not the tile under its feet', () => {
  const m = fakeMap(), got = [];
  m.onSelect = h => got.push(h);
  const under = tileHex(1, -1, 4);
  // the press is on the figure (a little above its feet); the board's own hit is the tile under it (4)
  m.tap({ tileQ: under.q, tileR: under.r, p: 1, q: -1, idx: 4 }, { clientX: 203, clientY: 280 });
  assert.equal(got.length, 1);
  assert.equal(got[0].idx, 9, 'the village\'s tile');
  assert.deepEqual([got[0].p, got[0].q], [1, -1]);
  const v = tileHex(1, -1, 9);
  assert.deepEqual([got[0].tileQ, got[0].tileR], [v.q, v.r]);
  assert.deepEqual(got[0].lord, { p: 1, q: -1, tile: 9, own: true, faction: 2 });
  assert.equal(m.hostTap, null, 'no host is ringed');
  // a press away from it: the board's own hit, as before
  got.length = 0;
  m.tap({ tileQ: 0, tileR: 0, p: 1, q: -1, idx: 30 }, { clientX: 20, clientY: 20 });
  assert.equal(got[0].idx, 30);
  assert.equal(got[0].lord, undefined);
});
test('Q-LP40-1 (a): a character at the head of a host afield is hostAt\'s (the host), a veiled one nobody\'s; a host\'s figure still wins', () => {
  assert.equal(fakeMap({ place: { at: 'host' }, host: '77' }).lordAt(203, 280), null);
  assert.equal(fakeMap({ alpha: 0 }).lordAt(203, 280), null, 'given way to a scene: unseen, not pressable');
  assert.ok(fakeMap({ place: { at: 'away' } }).lordAt(203, 280), 'its host on a march this browser holds no order of: it stands by its village');
  const m = fakeMap(), got = [];
  m.onSelect = h => got.push(h);
  m.hostAt = () => ({ id: '5', p: 1, q: -1, tile: 3 });
  m.tap({ tileQ: 0, tileR: 0, p: 1, q: -1, idx: 4 }, { clientX: 203, clientY: 280 });
  assert.equal(got[0].idx, 3, 'the host pressed');
  assert.equal(got[0].host.id, '5');
  // a host's reach lit over the tile under the press: the press is a destination, as before (the figure does not take it)
  const lit = fakeMap(), got2 = [], under = tileHex(1, -1, 4);
  lit.onSelect = h => got2.push(h);
  lit.source = () => ({ actions: { byHex: new Map([[`${under.q},${under.r}`, { kind: 'move' }]]) } });
  lit.tap({ tileQ: under.q, tileR: under.r, p: 1, q: -1, idx: 4 }, { clientX: 203, clientY: 280 });
  assert.equal(got2[0].idx, 4, 'the lit tile under the figure');
  assert.equal(got2[0].lord, undefined);
  // the page asks hostAt first: the village press comes only when no host is under the press
  assert.match(src('../../permutation-server/web/frontier/map/fmap.mjs'), /if \(!host && e && Number\.isFinite\(e\.clientX\) && this\.lod === 'tile' && !litHere\(\)\) \{\n\s+const lord = this\.lordAt\(e\.clientX, e\.clientY\)/);
});

test('Q-FL40-1 (a): a press on a RIVAL\'s figure by its village selects that village\'s tile (its card), not the bare tile', () => {
  const m = fakeMap({ own: false }), got = [];
  m.onSelect = h => got.push(h);
  const under = tileHex(1, -1, 4);
  m.tap({ tileQ: under.q, tileR: under.r, p: 1, q: -1, idx: 4 }, { clientX: 203, clientY: 280 });
  assert.equal(got[0].idx, 9, 'the rival village\'s tile');
  assert.deepEqual(got[0].lord, { p: 1, q: -1, tile: 9, own: false, faction: 2 });
  // the same exceptions as the viewer's own figure: veiled, leading a host afield, a lit destination
  assert.equal(fakeMap({ own: false, alpha: 0 }).lordAt(203, 280), null);
  assert.equal(fakeMap({ own: false, place: { at: 'host' }, host: '77' }).lordAt(203, 280), null);
  // the viewer's own figure wins over a rival's standing at the same spot
  const both = fakeMap({ own: false });
  const mine = { ...both.art.tokens[0], faction: 1, character: { ...both.art.tokens[0].character, own: true, at: '2,0,5', place: { at: 'home', p: 2, q: 0, tile: 5 } } };
  both.art.tokens.unshift(mine);
  assert.deepEqual(both.lordAt(203, 280), { p: 2, q: 0, tile: 5, own: true, faction: 1 });
  both.art.tokens.reverse();
  assert.deepEqual(both.lordAt(203, 280), { p: 2, q: 0, tile: 5, own: true, faction: 1 }, 'whatever the drawing order');
});

// ------------------------------------------------------------------ Q-LP40-2
test('Q-LP40-2 (a): a phone\'s March card hides the host bar, folds to its title + castle row at the foot; the goal card folds', () => {
  assert.equal(PL.marchUp('b', true), true);
  assert.equal(PL.marchUp('b', false), false, 'no March card');
  assert.equal(PL.marchUp('a', true), false, 'another layout choice keeps its own');
  const s = src('../demo/src/phonelayout.mjs');
  assert.match(s, /body\.dpl-marchup \.hand\{visibility:hidden!important\}/);
  assert.match(s, /body\.dpl-marchup \.hand-pop\.dpl-march>:not\(\.pop-head\):not\(\.dpl-castles\)\{display:none!important\}/, 'title row (with its ×) and the castle row only');
  assert.match(s, /body\.dpl-marchup \.hand-pop\.dpl-march\[data-mode="card"\]\{bottom:calc\(var\(--tabs, 56px\)/, 'at the foot, over the tabs');
  assert.match(s, /const up = marchUp\(choice, !!far\);\n\s+if \(doc\.body\.classList\.contains\('dpl-marchup'\) !== up\) doc\.body\.classList\.toggle\('dpl-marchup', up\);/);
  assert.equal(PL.PHONE_LAYOUT.march, 'b', 'the castle row stays (Q-LPP-2 b)');
  const g = src('../demo/src/goalhud.mjs');
  assert.match(g, /card\.classList\.toggle\('dg-march-fold', narrow\(\) && doc\.body\.classList\.contains\('dpl-marchup'\)\);/);
  assert.match(g, /#demo-goal\.dg-march-fold \.dg-body\{display:none\}/);
});

// ------------------------------------------------------------------ the goal records
const RULES = { holdBells: 20, lateEvery: 6 };
const castle = (nation, holder, since) => ({ nation, p: nation, q: 1, tile: 12, holder, since });
const rec = (turn, castles, extra = {}) => {
  const progress = [0, 1, 2, 3, 4, 5].map(n => {
    const mine = castles.filter(c => c.holder === n && c.nation !== n).map(c => ({ p: c.p, q: c.q, tile: c.tile, since: c.since, from: Math.max(c.since, 10), longAt: Math.max(c.since, 10) + 20 })).sort((a, b) => a.longAt - b.longAt);
    return { nation: n, held: mine.length, own: 0, captured: mine.length, capturedLong: mine.filter(c => c.longAt <= turn).length, reachAt: mine.length >= 3 ? mine[2].longAt : null, castles: mine };
  });
  return { v: 1, kind: 'demo-goal', rules: RULES, need: 3, turn, turnSecs: 12, posted: 10, player: 1, castles, progress, nextWave: null, waveTroops: 100, leader: 3, result: null, ...extra };
};

// ------------------------------------------------------------------ Q-LP40-3
test('Q-LP40-3 (a): the castle alarm names who attacked (EN + JA); without a known attacker it reads as before', () => {
  const cs = [castle(0, 1, 50), castle(2, 3, 40), castle(3, 3, 0)];
  const prev = rec(85, cs), g = rec(87, cs);
  const [a] = GH.goalAlerts(prev, g, [{ p: 0, q: 1, tile: 12, bell: 86, left: 123, by: [1, 0, 0] }]);
  assert.equal(a.kind, 'attacked');
  assert.deepEqual(a.by, [0], 'the player\'s own nation left out, once each');
  const n = GH.alertNotice(a);
  assert.equal(n.words.en, 'Aster attacked your flag castle: Aster\'s castle (turn 86): it held, 123 left.');
  assert.equal(n.words.ja, 'アステルがあなたの旗の城（アステルの城）を攻めました（ターン 86）。守り切りました（残り 123）。');
  const [b] = GH.goalAlerts(prev, g, [{ p: 0, q: 1, tile: 12, bell: 86, left: null }]);
  assert.equal(GH.alertNotice(b).words.en, 'Your flag castle is under attack: Aster\'s castle (turn 86): it held.');
  // two attacks of one look: one sentence, each with its attacker
  const cs2 = [castle(0, 1, 50), castle(2, 1, 40), castle(3, 3, 0)];
  const two = GH.goalAlerts(rec(85, cs2), rec(87, cs2), [{ p: 0, q: 1, tile: 12, bell: 86, left: 5, by: [0] }, { p: 2, q: 1, tile: 12, bell: 86, left: 9, by: [2, 3] }]);
  const w = GH.alertsNotice(two).words;
  assert.equal(w.en, 'Your flag castles are under attack: Aster\'s castle by Aster (turn 86: it held, 5 left), Cinder\'s castle by Cinder + Dunmar (turn 86: it held, 9 left).');
  assert.match(w.ja, /アステルの城をアステルが攻撃（ターン 86、守り切りました、残り 5）、シンダーの城をシンダー \+ ダンマールが攻撃/);
  // the attackers come from the clash scene's own tile
  const scene = { tiles: [{ idx: 12, attackers: [{ faction: 0 }, { faction: 4 }], defenders: [{ faction: 1 }] }, { idx: 3, attackers: [{ faction: 5 }], defenders: [] }] };
  assert.deepEqual(GH.tileFactions(scene, 12).sort(), [0, 1, 4]);
  assert.deepEqual(GH.attackersOf({ by: GH.tileFactions(scene, 12) }, 1), [0, 4]);
  assert.deepEqual(GH.tileFactions(scene, 7), []);
});

// ------------------------------------------------------------------ Q-LP40-4
test('Q-LP40-4 (b): the chronicle has a "held long ✓" line per castle and the game\'s end line (EN + JA), placed in turn order', () => {
  const cs = [castle(0, 1, 50), castle(2, 1, 60), castle(4, 1, 70), castle(3, 3, 0), castle(5, 3, 95)];
  const g = { ...rec(93, cs), result: { state: 'won', bell: 90, nations: [1], judgedBell: 90 } };
  const ev = GH.goalEvents(g);
  const longs = ev.filter(e => e.key.startsWith('long:'));
  assert.deepEqual(longs.map(e => e.bell), [70, 80, 90], 'each at its own longAt');
  assert.ok(longs.every(e => e.mine && e.p !== null));
  assert.equal(longs[0].words.en, 'Borealis held Aster\'s castle for 20 turns ✓ (it counts toward Borealis\'s win)');
  assert.equal(longs[0].words.ja, 'ボレアリスがアステルの城を20ターン守り切った ✓（ボレアリスの勝ちに数える）');
  const end = ev.find(e => e.key === 'end:90');
  assert.equal(end.bell, 90);
  assert.equal(end.mine, true);
  assert.equal(end.words.en, 'Borealis won: it held 3 rival flag castles for 20 turns each. The game is over.');
  assert.equal(end.words.ja, 'ボレアリスの勝利：ほかの国の旗の城を3つ、それぞれ20ターン守り切りました。ゲームは終わりました。');
  // a castle held long only after the end is not told (it counts for nothing): Fjordal's, held by Dunmar from 95
  const late = { ...rec(140, cs), result: g.result };
  assert.ok(!GH.goalEvents(late).some(e => e.holder === 3 && e.nation === 5), 'after the result');
  assert.ok(!GH.goalEvents(rec(93, cs)).some(e => e.key.startsWith('end:')), 'no end line before a result');
  // in the chronicle: the end line first at its turn, with the nation's mark; no "AI"
  setLang('en');
  const rows = chronicleRows([], () => false, 60, null, [], 1, ev.map(e => ({ ...e, seq: `dg-${e.key}` })));
  assert.equal(rows[0].text, end.words.en);
  assert.equal(rows[0].at, null, 'no place: plain text');
  assert.deepEqual(rows.map(r => r.bell), [90, 90, 80, 70]);
  assert.doesNotMatch(rows.map(r => r.text).join(' '), AI);
  // wired: the card's poll adds them to the chronicle's lines with the castles' changes of hands
  assert.match(src('../demo/src/goalhud.mjs'), /const moved = \[\.\.\.castleEvents\(prevRec, g\), (?:\.\.\.pathEvents\(prevRec, g\), )?\.\.\.goalEvents\(g\)\]\.filter\(e => !chron\.has\(e\.key\)\);/);
});

// ------------------------------------------------------------------ Q-LP40-5
test('Q-LP40-5 (a): after a win judged at turn 133 and a castle lost at 134, the card stands at 3 / 3 "at the end", with a "Since then" line', () => {
  const judged = [castle(0, 1, 100), castle(2, 1, 105), castle(3, 1, 113), castle(4, 4, 0)];
  const result = { state: 'won', bell: 133, nations: [1], judgedBell: 133 };
  const before = rec(133, judged, { result });
  const now = rec(147, [castle(0, 1, 100), castle(2, 1, 105), castle(3, 3, 134), castle(4, 4, 0)], { result });
  // the live card (the page before this fix): "2 / 3"
  setLang('en');
  assert.match(GH.cardHtml(GH.cardModel(now)), /Castles held long: 2 \/ 3/);
  const ended = GH.endCastles(now, before);
  assert.deepEqual(ended.map(c => c.holder), [1, 1, 1, 4], 'Dunmar\'s castle as it was judged, from the earlier record');
  const m = GH.cardModel(GH.frozenRecord(now, ended));
  assert.equal(m.capturedLong, 3);
  assert.equal(m.frozenAt, 133);
  assert.deepEqual(m.since, ['Dunmar took back Dunmar\'s castle (turn 134)']);
  const h = GH.cardHtml(m);
  assert.match(h, /Castles held long at the end \(turn 133\): 3 \/ 3 \(captured then: 3\)/);
  assert.match(h, /data-dg-frozen="133"/);
  assert.match(h, /Since then: Dunmar took back Dunmar&#39;s castle \(turn 134\)\./);
  // (game-over-trim, owner r0ze 2026-12-17 02:05 Q-V785-1 ★: no "The game is over: you won. …" line on the card any more)
  assert.doesNotMatch(h, /The game is over: you won|data-dg-ended=/);
  assert.ok(!/Rival /.test(h), 'no rival race after the result');
  setLang('ja');
  const hj = GH.cardHtml(GH.cardModel(GH.frozenRecord(now, ended)));
  assert.match(hj, /終わったとき（ターン 133）に守り切った城：3 \/ 3（そのとき取っていた城：3）/);
  assert.match(hj, /その後：ダンマールがダンマールの城を取り返した（ターン 134）。/);
  // no earlier record: a castle taken after the end is unknown — held by nobody, never the later holder
  assert.equal(GH.endCastles(now)[2].holder, null);
  // before a result nothing is frozen
  assert.equal(GH.endCastles(rec(120, judged)), null);
  assert.equal(GH.frozenRecord(rec(120, judged), null).frozen, undefined);
});
test('Q-LP40-5 (a): the castles as judged ride the save\'s goal section, so a reload after the end shows the same card', () => {
  const judged = [castle(0, 1, 100), castle(2, 1, 105), castle(3, 1, 113), castle(4, 4, 0)];
  const result = { state: 'won', bell: 133, nations: [1], judgedBell: 133 };
  const now = rec(147, [castle(0, 1, 100), castle(2, 1, 105), castle(3, 3, 134), castle(4, 4, 0)], { result });
  const ended = GH.endCastles(now, rec(133, judged, { result }));
  const sec = JSON.parse(JSON.stringify(GH.toldRecord(now, ended)));
  assert.deepEqual(sec.end, { bell: 133, castles: ended });
  assert.deepEqual(GH.restoredEnd(sec, rec(160, now.castles, { result })), ended);
  assert.equal(GH.restoredEnd(sec, rec(160, now.castles, { result: { ...result, bell: 140 } })), null, 'another result');
  assert.equal(GH.restoredEnd({ ...sec, posted: 11 }, now), null, 'another game');
  assert.equal(GH.restoredEnd({ ...sec, end: undefined }, now), null, 'an older save: made at the result instead');
  assert.equal(GH.toldRecord(rec(120, judged)).end, undefined, 'no result: the section as before');
  assert.deepEqual(GH.restoredPrev(sec, now)?.castles, sec.castles, 'the warnings\' baseline reads the section as before');
  const s = src('../demo/src/goalhud.mjs');
  assert.match(s, /const g = last\?\.result && ended \? frozenRecord\(last, ended, endedSci, endedEco, endedDip\) : last;/);
  assert.match(s, /if \(g\.result && !ended\) \{ ended = restoredEnd\(saved, g\) \?\? endCastles\(g, prevRec, saved\?\.posted === g\.posted \? saved : null\); endedSci = restoredEndScience\(saved, g\) \?\? endScience\(g\); endedEco = restoredEndEconomy\(saved, g\) \?\? endEconomy\(g\); endedDip = restoredEndDiplomacy\(saved, g\) \?\? endDiplomacy\(g\); \}/);
  assert.match(s, /const rec = toldRecord\(g, ended, endedSci, endedEco, endedDip\)/);
});

// ------------------------------------------------------------------ merge with item ㉑ (#375): Q-VPR389-1 (a), provisional
/** A science record: `known` techs per nation, Masonry/agriculture rows with their knowers. */
const sci = (known, knowers) => ({ rules: { need: 3, cost: 60 }, start: 10, village: 40, perHour: 5, known,
  techs: [0, 1, 2, 3].map(id => ({ id, key: ['agriculture', 'masonry', 'bronze', 'roads'][id], cost: 60, pledged: (knowers[id] ?? []).includes(1) ? 60 : 10,
    known: (knowers[id] ?? []).includes(1), first: knowers[id]?.length ? { bell: 40 + id, nations: [knowers[id][0]] } : null, knownBy: knowers[id] ?? [] })) });
test('Q-VPR389-1 (a): a science win\'s chronicle end line names the science path (EN + JA); a castles win reads as before', () => {
  const cs = [castle(0, 1, 50), castle(2, 3, 40), castle(4, 4, 0)];
  const result = { state: 'lost', bell: 90, nations: [3], judgedBell: 90, paths: [{ path: 'science', nations: [3] }] };
  const end = GH.goalEvents(rec(92, cs, { result, science: sci([0, 1, 0, 3, 0, 0], [[3], [3, 1], [3]]) })).find(e => e.key === 'end:90');
  assert.equal(end.words.en, 'Dunmar won: it learned 3 techs first. The game is over.');
  assert.equal(end.words.ja, 'ダンマールの勝利：技術を3つ、世界で最初に覚えました。ゲームは終わりました。');
  assert.equal(end.mine, false);
  assert.doesNotMatch(end.words.en, /flag castles/);
  // the castles' path, and a result without paths (older): the castles' line
  const terr = { ...result, paths: [{ path: 'territory', nations: [3] }] };
  for (const r of [terr, { state: 'lost', bell: 90, nations: [3] }]) assert.match(GH.goalEvents(rec(92, cs, { result: r })).find(e => e.key === 'end:90').words.en, /^Dunmar won: it held 3 rival flag castles/);
  // a tie on both paths: both lines
  const both = GH.goalEvents(rec(92, cs, { result: { ...result, nations: [1, 3], state: 'won', paths: [{ path: 'territory', nations: [1] }, { path: 'science', nations: [3] }] } })).find(e => e.key === 'end:90');
  assert.match(both.words.en, /^Borealis won: it held 3 rival flag castles .* Dunmar won: it learned 3 techs first\./);
});
test('Q-VPR389-1 (a): after the result the science rows stand as judged too, techs learned since go on the "Since then" line, no Contribute', () => {
  const cs = [castle(0, 1, 50), castle(2, 3, 40), castle(4, 4, 0)];
  const result = { state: 'lost', bell: 90, nations: [3], judgedBell: 90, paths: [{ path: 'science', nations: [3] }] };
  const atEnd = rec(90, cs, { result, science: sci([0, 1, 0, 3, 0, 0], [[3], [3, 1], [3]]) });
  const later = rec(97, [castle(0, 1, 50), castle(2, 2, 95), castle(4, 4, 0)], { result, science: sci([0, 2, 0, 3, 0, 0], [[3, 1], [3, 1], [3]]) });
  const ended = GH.endCastles(later, atEnd), es = GH.endScience(atEnd);
  assert.equal(GH.endScience(rec(80, cs, { science: atEnd.science })), null, 'no result: nothing frozen');
  setLang('en');
  const m = GH.cardModel(GH.frozenRecord(later, ended, es));
  assert.equal(m.science.known, 1, 'the player\'s techs at the result, not the live 2');
  assert.equal(m.science.frozen, true);
  assert.deepEqual(m.since, ['Cinder took back Cinder\'s castle (turn 95)', 'Borealis learned Agriculture']);
  const h = GH.cardHtml(m);
  assert.match(h, /Techs your nation knew at the end \(turn 90\): 1 \/ 3/);
  assert.match(h, /data-dg-sci-frozen="90"/);
  assert.doesNotMatch(h, /data-dg="sci"/, 'no Contribute button on a card that stands as judged');
  // Q-F389M-1 (a), 12-02: no rival science race line after the result (the live card has one)
  assert.doesNotMatch(h, /Rival Dunmar \(science\)/);
  assert.match(GH.cardHtml(GH.cardModel({ ...later, result: null })), /Rival Dunmar \(science\)/);
  assert.match(h, /Since then: Cinder took back Cinder&#39;s castle \(turn 95\); Borealis learned Agriculture\./);
  setLang('ja');
  const hj = GH.cardHtml(GH.cardModel(GH.frozenRecord(later, ended, es)));
  assert.match(hj, /終わったとき（ターン 90）にあなたの国が覚えていた技術：1 \/ 3/);
  assert.match(hj, /ボレアリスが「農耕」を覚えた/);
  // the live card (no freeze): the live count and the button
  setLang('en');
  const live = GH.cardHtml(GH.cardModel({ ...later, result: null }));
  assert.match(live, /Techs your nation knows: 2 \/ 3/);
  assert.match(live, /data-dg="sci"/);
  // the science as judged rides the save's goal section with the castles
  const sec = JSON.parse(JSON.stringify(GH.toldRecord(later, ended, es)));
  assert.deepEqual(sec.end.science, es);
  assert.deepEqual(GH.restoredEndScience(sec, later), es);
  assert.equal(GH.restoredEndScience({ ...sec, posted: 11 }, later), null, 'another game');
  assert.equal(GH.restoredEndScience(JSON.parse(JSON.stringify(GH.toldRecord(later, ended))), later), null, 'a save without it');
  // a world without the science path: frozen as before, no science key added
  assert.equal(GH.frozenRecord(rec(97, later.castles, { result }), ended, es).science, undefined);
});

// ------------------------------------------------------------------ nit-2
test('nit-2: a report side of the player\'s whole nation says so, with the player\'s own hosts\' part (EN + JA)', () => {
  const rows = [
    { id: 'a', kind: 'arrival', faction: 5, before: 300, after: 236, mine: true },
    { id: 'b', kind: 'arrival', faction: 5, before: 380, after: 380, mine: false },
    { id: 'camp', kind: 'camp', faction: 6, before: 500, after: 436, mine: false },
  ];
  const [me] = sidesOf(rows);
  assert.deepEqual([me.before, me.after, me.own], [680, 616, { before: 300, after: 236 }]);
  setLang('en');
  const v = flat(renderVersus(rows)), s = flat(renderSides(rows));
  for (const h of [v, s]) {
    assert.match(h, /\(your nation, all its hosts\)/);
    assert.match(h, /of which your hosts: 300 → 236/);
    assert.doesNotMatch(h, /\(you\)/);
  }
  setLang('ja');
  assert.match(flat(renderVersus(rows)), /（あなたの国の全軍勢）[\s\S]*うちあなたの軍勢 300 → 236/);
  // the player's hosts alone: "(you)", no part line, as before
  const alone = [rows[0], rows[2]];
  assert.equal(sidesOf(alone)[0].own, undefined);
  setLang('en');
  assert.match(flat(renderVersus(alone)), /\(you\)/);
  assert.doesNotMatch(flat(renderVersus(alone)), /of which your hosts/);
});

// ------------------------------------------------------------------ nit-4
test('nit-4: once the demo game has a result, "Hosts ready to march" is no longer a to-do (it opened March behind the result)', () => {
  const store = (value, perHour, cap) => ({ value: value * 1000, frac: 0, rate: perHour * 1000, cap: cap * 1000, t0: 0 });
  const holding = { p: 0, q: 1, site: 2, gen: 0, tier: 1, tile: 20, queue: [], transit: [], stores: [store(100, 0, 200), store(0, 0, 100), store(50, 0, 50)] };
  const id = String(hostId({ p: 0, q: 1, site: 2, gen: 0, seq: 1 }));
  const province = { p: 0, q: 1, entries: [{ id, state: 1, unit: 0, tile: 21, troops: 300_000, staminaValue: 120, staminaBell: 0, readyBell: 0, fromBell: 0, pendOp: 0 }] };
  const FS = { mode: 'play', holdings: [holding], provinces: new Map([['0,1', { province }]]), nowBell: 50, chain: { now: () => 0 }, sample: { demo: { live: null } } };
  assert.deepEqual(attentionItems(FS).filter(x => x.kind === 'idle').map(x => x.n), [1], 'while it is played');
  for (const state of ['won', 'lost']) assert.deepEqual(attentionItems({ ...FS, demoEnded: { state, bell: 49 } }).filter(x => x.kind === 'idle'), [], state);
  // outside the demo the flag means nothing
  assert.equal(attentionItems({ ...FS, sample: null, demoEnded: { state: 'won', bell: 49 } }).filter(x => x.kind === 'idle').length, 1);
});

// ------------------------------------------------------------------ merge with item ㉑ economy (#382): the same provisional rule
test('Q-VPR389-1 (a) with ㉑ economy: an economy win\'s end line names the great work; the work freezes at the result, no caravan button', () => {
  const cs = [castle(0, 1, 50), castle(2, 3, 40), castle(4, 4, 0)];
  const site = (n, share) => ({ nation: n, p: 1, q: 0, tile: 6, share, done: null });
  const eco = shares => ({ rules: E.DEMO_ECONOMY, start: 10, sites: shares.map((x, n) => site(n, x)), delivered: [300, 100, 0], lack: [400, 425, 175], onRoad: 1, village: [50, 90, 30], caravans: [], recent: [],
    roads: [{ nation: 1, own: true, mid: { p: 1, q: 0, tile: 3 }, length: 12, turns: 4, blocked: [] }], reach: null });
  const result = { state: 'lost', bell: 90, nations: [5], judgedBell: 90, paths: [{ path: 'economy', nations: [5] }] };
  const atEnd = rec(90, cs, { result, economy: eco([0, 0.25, 0, 0.5, 0, 1]) });
  const end = GH.goalEvents(atEnd).find(e => e.key === 'end:90');
  assert.equal(end.words.en, 'Fjordal won: it completed its great work first. The game is over.');
  assert.equal(end.words.ja, 'フィヨルダルの勝利：大建造物を世界で最初に完成させました。ゲームは終わりました。');
  const later = rec(97, cs, { result, economy: eco([0, 0.25, 0, 0.6, 0, 1]) });
  setLang('en');
  const m = GH.cardModel(GH.frozenRecord(later, GH.endCastles(later, atEnd), null, GH.endEconomy(atEnd)));
  assert.equal(m.economy.frozen, true);
  assert.deepEqual(m.since, ['Dunmar\'s great work reached 60%']);
  const h = GH.cardHtml(m);
  assert.match(h, /Your great work at the end \(turn 90\): 25% built/);
  assert.doesNotMatch(h, /data-dg="eco"/, 'no caravan button on a card that stands as judged');
  // Q-F389M-1 (a): no rival great-work bar after the result; the live card has them
  assert.doesNotMatch(h, /data-dg-rivalwork=/);
  assert.match(GH.cardHtml(GH.cardModel({ ...later, result: null })), /data-dg-rivalwork=/);
  assert.doesNotMatch(h, /data-dg-village=/);
  // the live card: its button
  assert.match(GH.cardHtml(GH.cardModel({ ...later, result: null })), /data-dg="eco"/);
  // saved with the castles
  const sec = JSON.parse(JSON.stringify(GH.toldRecord(later, GH.endCastles(later, atEnd), null, GH.endEconomy(atEnd))));
  assert.deepEqual(GH.restoredEndEconomy(sec, later), GH.endEconomy(atEnd));
  assert.equal(GH.restoredEndEconomy({ ...sec, posted: 11 }, later), null);
});

test('Q-V389B-1 yes: an exploration win\'s end line names the marker (EN + JA); the claim stands "at the end", plants since go on "Since then"', () => {
  const cs = [castle(0, 1, 50), castle(2, 3, 40), castle(4, 4, 0)];
  const exp = (holder, since, recent) => ({ rules: DEMO_EXPLORATION, start: 12, marker: { p: 2, q: 2, tile: 20 }, holder, since, held: 0, legs: [], recent, reach: null });
  const result = { state: 'lost', bell: 120, nations: [3], judgedBell: 120, paths: [{ path: 'exploration', nations: [3] }] };
  const atEnd = rec(120, cs, { result, exploration: exp(3, 55, [{ bell: 40, kind: 'planted', nation: 1 }, { bell: 55, kind: 'lost', nation: 1, by: 3, held: 15 }, { bell: 55, kind: 'planted', nation: 3 }]) });
  const end = GH.goalEvents(atEnd).find(e => e.key === 'end:120');
  assert.equal(end.words.en, 'Dunmar won: it held the unexplored marker for 65 turns first. The game is over.');
  assert.equal(end.words.ja, 'ダンマールの勝利：未踏の印を世界で最初に65ターン守り切りました。ゲームは終わりました。');
  assert.doesNotMatch(end.words.en, /flag castles/);
  // a tie of castles and the marker: both sentences
  const tie = GH.goalEvents(rec(120, cs, { ...atEnd, result: { ...result, nations: [1, 3], state: 'won', paths: [{ path: 'territory', nations: [1] }, { path: 'exploration', nations: [3] }] } })).find(e => e.key === 'end:120');
  assert.match(tie.words.en, /^Borealis won: it held 3 rival flag castles .* Dunmar won: it held the unexplored marker for 65 turns first\./);
  // later: Ember took the marker from Dunmar at 130 (the loss and the plant of one turn are one line)
  const later = rec(134, cs, { result, exploration: exp(4, 130, [...atEnd.exploration.recent, { bell: 130, kind: 'lost', nation: 3, by: 4, held: 75 }, { bell: 130, kind: 'planted', nation: 4 }]) });
  setLang('en');
  const m = GH.cardModel(GH.frozenRecord(later, GH.endCastles(later, atEnd)));
  assert.equal(m.exploration.holder, 3, 'the marker as judged');
  assert.deepEqual(m.since, ['Ember took the marker (turn 130)']);
  const h = GH.cardHtml(m);
  assert.match(h, /At the end, Dunmar held the marker: 65 \/ 65 turns\./);
  assert.match(h, /Your claim: held 0 \/ 65 turns/, 'the claim line as judged (markerAt, fix-loop46)');
  assert.match(h, /data-dg-exp-frozen="120"/);
  assert.match(h, /Since then: Ember took the marker \(turn 130\)\./);
  assert.doesNotMatch(h, /data-dg-exp-go/);
  setLang('ja');
  const hj = GH.cardHtml(GH.cardModel(GH.frozenRecord(later, GH.endCastles(later, atEnd))));
  assert.match(hj, /終わったとき、ダンマールが印を守っていました：65 \/ 65 ターン。/);
  assert.match(hj, /その後：エンバーが印を取った（ターン 130）。/);
  // a loss with no plant after it: its own line; lines at or before the result: none
  assert.deepEqual(GH.sinceMarker({ recent: [{ bell: 120, kind: 'planted', nation: 2 }, { bell: 125, kind: 'lost', nation: 3, held: 70 }] }, 120, GH.TEXT.ja), ['ダンマールが印を失った（ターン 125）']);
  // before the result: the live line, no "at the end"
  setLang('en');
  const live = GH.cardHtml(GH.cardModel({ ...later, result: null }));
  assert.doesNotMatch(live, /At the end|data-dg-exp-frozen/);
});
