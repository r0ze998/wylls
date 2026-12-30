// test-gaps-51: deliberate breaks of code merged 12-06 early that every existing test let through —
//   #515 fix-lp63 (owner Q-LP63-1 (a)): the player's own science 3/3 reached a turn AFTER a rival's shows the count only
//        (raceModel `you.late`, LATE_PATHS);
//   #502 recs-i21-ui (owner Q-I21-1 (b)): Ember's castle-only line on the card (bestStartRow) and in the nation picker
//        (castlePick, run from pickLine) — of the classic demo; the War has its own line for every nation; (owner Q-BHG-2 (a)) "Your council streak ended" stays a warning.
// Breaks and results: ~/Projects/wylls-grok-state/reports/test-gaps-51.md (evidence/test-gaps-51/scripts/muts.mjs).
// Same-path science only. NOT asserted here: the player's own half after a rival reached ANOTHER path earlier (open owner
// question Q-LP65-1), any race-line wording other than the merged count-only / "being confirmed" forms.
// Key-free: no browser, no network, no key. castlePick is run from its own source text against a tiny fake document.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang, lang } from '../../permutation-server/web/lang.mjs';
import * as S from '../screens/demoscience.mjs';
import * as E from '../screens/demoeconomy.mjs';
import * as GL from '../screens/demogoal.mjs';
import * as WP from '../screens/demowin.mjs';
import * as DD from '../screens/demodiplo.mjs';
import * as H from '../demo/src/goalhud.mjs';
import { lateWords } from '../demo/src/goalwords-late.mjs';

afterEach(() => setLang('ja'));
const { raceModel, raceLine, ownReachTurn, TEXT } = H;

// ---- #515 -------------------------------------------------------------------------------------------------------------
// The fix-lp63 fixture (seeded game #618: Aster the player, its 3rd tech at 146; Borealis + Ember at 145), with the learn
// bells moved to other nations / another player / a later turn. `known` follows the bells.
const F = JSON.parse(readFileSync(new URL('./fixtures/fix-lp63-race-g618-aster-t146.json', import.meta.url), 'utf8'));
const N = [null, null, null, null], EARLY = [79, 111, 145, null], MINE = [80, 110, 146, null];
function look(at, { player = F.look.player, turn = F.look.turn } = {}) {
  const known = at.map(x => x.filter(b => Number.isInteger(b) && b <= turn).length);
  return { ...F.look, player, turn, science: { ...F.look.science, at, known } };
}
const COUNT_ONLY = { en: 'You: science 3/3', ja: 'あなた：科学 3/3' };
const CONFIRMING = { en: 'You: science 3/3, being confirmed', ja: 'あなた：科学 3/3（確かめています）' };
const youHalf = (g, l) => raceLine(raceModel(g), TEXT[l]).split(' · ').at(-1);

test('#515: a rival at ANY nation index that reached science a turn earlier makes the player\'s half count only', () => {
  // the player is Aster (0): every other nation alone in turn, incl. the last one (Fjordal 5)
  for (let n = 1; n < 6; n++) {
    const g = look([MINE, N, N, N, N, N].map((x, i) => (i === n ? EARLY : x)));
    assert.equal(ownReachTurn(g), 146, `rival ${n}`);
    assert.equal(raceModel(g).you.late, true, `rival ${n}`);
    for (const l of ['en', 'ja']) assert.equal(youHalf(g, l), COUNT_ONLY[l], `${l} rival ${n}`);
  }
  // the player is another nation and the earlier rival is Aster (0), the first index
  for (const p of [3, 5]) {
    const g = look([EARLY, N, N, N, N, N].map((x, i) => (i === p ? MINE : x)), { player: p });
    assert.equal(ownReachTurn(g), 146, `player ${p}`);
    assert.equal(raceModel(g).you.late, true, `player ${p}`);
    for (const l of ['en', 'ja']) assert.equal(youHalf(g, l), COUNT_ONLY[l], `${l} player ${p}`);
  }
});

test('#515: "earlier" is against the player\'s own reach turn, not the record\'s turn (a rival after the player, read later)', () => {
  // the player's 3rd tech at 146, Borealis's at 147, the record read at 148 with no result yet: Borealis does not share
  // (fix-loop49 drops it), the player's win stays "being confirmed"
  const after = look([MINE, [79, 111, 147, null], N, N, N, N], { turn: 148 });
  assert.equal(ownReachTurn(after), 146);
  const r = raceModel(after);
  assert.equal(r.you.late, undefined);
  assert.equal(r.rival, null);
  for (const l of ['en', 'ja']) assert.equal(raceLine(r, TEXT[l]), CONFIRMING[l], l);
  // the same read at 148 with Borealis at 145: count only
  const before = look([MINE, EARLY, N, N, N, N], { turn: 148 });
  for (const l of ['en', 'ja']) assert.equal(youHalf(before, l), COUNT_ONLY[l], l);
});

// ---- #502 -------------------------------------------------------------------------------------------------------------
const castles = [0, 1, 2, 3, 4, 5].map(n => ({ nation: n, p: n, q: 1, tile: 7, holder: n, since: 0 }));
/** A goal record at turn 50 (as web-frontier-recs-i21-ui): the player `player`; science and economy on unless `castlesOnly`. */
function record({ player = 4, posted = 12, castlesOnly = false } = {}) {
  const g = { posted, player, turn: 50, need: 3, rules: GL.DEMO_GOAL, castles, progress: posted === null ? [] : GL.progressOf({ castles, bell: 50, postedBell: posted, rules: GL.DEMO_GOAL }),
    nextWave: null, waveTroops: 0, late: false, leader: GL.leaderOf(player), turnSecs: 12, result: null, favours: WP.NATION_PATHS.map(x => x.path) };
  if (castlesOnly) return g;
  g.science = { rules: S.DEMO_SCIENCE, start: 12, village: 25, perHour: 5, known: [0, 0, 0, 0, 0, 0],
    techs: [0, 1, 2, 3].map(id => ({ id, key: `t${id}`, cost: 60, pledged: 0, known: false, first: null, knownBy: [] })) };
  g.economy = { rules: E.DEMO_ECONOMY, start: 12, sites: [0, 1, 2, 3, 4, 5].map(n => ({ nation: n, share: 0 })), village: [300, 300, 100], lack: [...E.DEMO_ECONOMY.cost],
    delivered: [0, 0, 0], onRoad: 0, caravans: [], recent: [], roads: [], reach: null };
  return g;
}

test('#502: Ember\'s card row follows bestStart\'s hide rules (a path begun, a path lost, a castles-only world)', () => {
  for (const l of ['en', 'ja']) {
    setLang(l);
    const t = TEXT[l], m = H.cardModel(record());
    assert.match(H.bestStartRow(m, t), /data-dg-castle-only="4"/, `${l}: shown while nothing is begun`);
    // (recs-race Q-LP54-2 (b)) gone once the player has begun a path, or lost one
    assert.equal(H.bestStartRow({ ...m, race: { rival: null, you: { path: 'science', k: 1, need: 3, left: null, frac: 0.3 } } }, t), '', `${l}: a path begun`);
    assert.equal(H.bestStartRow({ ...m, race: { rival: null, you: null, lost: { path: 'exploration', held: 4, hold: 20 } } }, t), '', `${l}: a path lost`);
    // a world with the flag castles only: no "fastest path" line (there is no other path)
    const only = H.cardModel(record({ castlesOnly: true }));
    assert.equal(H.anyRuleOf(only, t), '');
    assert.equal(H.bestStartRow(only, t), '', `${l}: castles-only world`);
  }
});

// castlePick, as written in goalhud.mjs, against a fake document with the nation picker's line boxes
const SRC = readFileSync(new URL('../demo/src/goalhud.mjs', import.meta.url), 'utf8');
const at0 = SRC.indexOf('  function castlePick(g) {');
// (fix-522t) `T` as goalhud.mjs's own (module-private): the text table of the page's language
const T = () => H.TEXT[lang() === 'en' ? 'en' : 'ja'];
const castlePickOf = doc => new Function('doc', 'CASTLE_ONLY', 'castleOnlyPickLine', 'anyRuleOf', 'cardModel', 'T',
  `${SRC.slice(at0, SRC.indexOf('\n  }\n', at0) + 4)}\nreturn castlePick;`)(doc, H.CASTLE_ONLY, H.castleOnlyPickLine, H.anyRuleOf, H.cardModel, T);
function fakeDoc() {
  // (fix-522t, fix-flp66 Q-FLP66-1 (a)) the line is two child spans (.dg-co-full / .dg-co-side): `:scope > .cls` looks at
  // direct children only, plus childElementCount and replaceChildren
  const hasCls = (k, cls) => k.className.split(' ').includes(cls);
  const mk = tag => ({ tag, className: '', dataset: {}, textContent: '', kids: [], parent: null,
    get childElementCount() { return this.kids.length; },
    appendChild(c) { c.remove?.(); c.parent = this; this.kids.push(c); return c; },
    replaceChildren(...cs) { for (const k of this.kids) k.parent = null; this.kids = []; for (const c of cs) this.appendChild(c); },
    remove() { if (this.parent) this.parent.kids = this.parent.kids.filter(k => k !== this); this.parent = null; },
    querySelector(sel) {
      const m = /^(:scope > )?\.([\w-]+)$/.exec(sel);
      if (!m) throw new Error(`fakeDoc: selector not modelled: ${sel}`);
      if (m[1]) return this.kids.find(k => hasCls(k, m[2])) ?? null;
      const walk = ks => { for (const k of ks) { if (hasCls(k, m[2])) return k; const d = walk(k.kids); if (d) return d; } return null; };
      return walk(this.kids);
    } });
  const boxes = Object.fromEntries([0, 1, 2, 3, 4, 5].map(n => [n, mk('div')]));
  return { boxes, createElement: mk,
    querySelector(sel) { const m = /^#panel \.nc-item\[data-n="(\d+)"\] \.nc-text$/.exec(sel); return m ? boxes[m[1]] ?? null : null; } };
}

// (r0ze 2026-12-29: science is announced and then held; by lane 5's test games of that rule the great work is the best start of four nations, science Ember's, and none stands out for Borealis)
test('in a War no nation is castle-only: its own best path on the card, for every nation, and the castle-only line under no nation in the picker', () => {
  const war = { rules: { matchBells: 75 }, left: 70, T: 5 }, row = (player, l) => { const m = H.cardModel({ ...record(), player, war }); assert.ok(m.war, 'the card knows the war'); return H.bestStartRow(m, TEXT[l]); };
  const each = f => { for (const l of ['en', 'ja']) { setLang(l); for (let n = 0; n < 6; n++) f(n, l); } };
  each((n, l) => assert.equal(row(n, l), '', `${l} ${n}: before the page's late words are here, not the classic demo's advice`));
  H.takeLateWords(lateWords);
  const says = { en: n => (n === 4 ? 'Your best path at the start: science.' : n === 1 ? 'No path stands out for your nation.' : 'Your best path at the start: the great work.'), ja: n => (n === 4 ? 'はじめのおすすめの道：科学。' : n === 1 ? 'この国には、はっきり良い道がありません。' : 'はじめのおすすめの道：大建造物。') };
  each((n, l) => { assert.ok(row(n, l).includes(`data-dg-best="start">${says[l](n)}`), `${l} ${n}: ${row(n, l)}`); assert.doesNotMatch(row(n, l), /data-dg-castle-only|56|58|90/, `${l} ${n}`); });
  for (const l of ['en', 'ja']) { setLang(l); const doc = fakeDoc(), pick = castlePickOf(doc); pick({ ...record({ posted: null }), war }); for (let n = 0; n < 6; n++) assert.equal(doc.boxes[n].kids.length, 0, `${l} ${n}`); }
});

// bestPick, as written in goalhud.mjs, on the item the page shows: the pressed nation's, or "choose a banner" (no nation in it)
const best0 = SRC.indexOf('  function bestPick(g) {'), bestPickOf = doc => new Function('doc', 'bestPickLine', `${SRC.slice(best0, SRC.indexOf('\n  }\n', best0) + 4)}\nreturn bestPick;`)(doc, H.bestPickLine);
function pickerDoc() {
  const mk = () => { const e = { className: '', dataset: {}, textContent: '', kids: [], up: null, appendChild(c) { c.up = e; e.kids.push(c); return c; }, remove() { if (e.up) e.up.kids = e.up.kids.filter(k => k !== e); e.up = null; }, querySelector: sel => e.kids.find(k => k.className.split(' ').includes(sel.slice(1))) ?? null }; return e; };
  const doc = { item: null, made: 0, show(n) { doc.item = mk(); if (n !== null) doc.item.dataset.n = String(n); const t = mk(); t.className = 'nc-text'; doc.item.appendChild(t); return doc.box; }, get box() { return doc.item.kids[0]; }, createElement() { doc.made++; return mk(); }, querySelector: sel => { assert.equal(sel, '#panel .nc-item.nc-def'); return doc.item; } };
  return doc;
}
test('the picker in a War: the pressed nation\'s measured path in one line, before a press what holds for most; gone after Join, never in the classic demo or an online match', () => {
  const war = { rules: { matchBells: 75 }, left: 75, T: 0 }, g = { ...record({ posted: null }), war }, says = { en: { none: 'Best path for most nations: the great work', work: 'Best path: great work (Quarry, Lumber camp)', 1: 'No clear best path (unexplored marker won)', 4: 'Best path: science (guard your own castle)' }, ja: { none: '多くの国のおすすめ：大建造物', work: 'おすすめ：大建造物（石切り場と伐採場が先）', 1: 'とくに良い道はなし（勝てた例：未踏の印）', 4: 'おすすめ：科学（自分の旗の城も守る）' } };
  H.takeLateWords(lateWords); const doc = pickerDoc(), pick = bestPickOf(doc), shown = () => doc.box.kids.map(k => [k.className, k.textContent]);
  for (const l of ['en', 'ja']) { setLang(l); for (const n of [null, 0, 1, 2, 3, 4, 5]) {
    doc.show(n); const want = says[l][n === null ? 'none' : n] ?? says[l].work; pick(g); assert.deepEqual(shown(), [['nc-pitch dg-best-pick', want]], `${l} ${n}`);
    // the same path as the card's own advice after Join, by the name it has in the sheet's list of the paths
    const list = TEXT[l].anyRule5; if (n !== null) { const card = H.bestStartRow(H.cardModel({ ...record(), player: n, war: { ...war, left: 70, T: 5 } }), TEXT[l]); for (const w of l === 'ja' ? ['大建造物', '科学', '未踏の印'] : ['great work', 'science', 'unexplored marker']) { assert.ok(list.includes(w), w); assert.equal(card.includes(w), want.includes(w), `${l} ${n} ${w}`); } }
    assert.doesNotMatch(want, /探検|explor(?!ed)/i);
    // drawn again: not made again; another language's words are written over; joined: gone
    const made = doc.made; doc.box.kids[0].textContent = 'stale'; pick(g); assert.deepEqual([shown(), doc.made], [[['nc-pitch dg-best-pick', want]], made]); pick({ ...g, posted: 12 }); assert.deepEqual(shown(), []);
  } }
  doc.show(0); for (const x of [null, record({ posted: null }), { ...g, posted: 0 }]) { pick(x); assert.deepEqual(shown(), []); }
  globalThis.__wyllsOnlineSeat = 0; pick(g); assert.deepEqual(shown(), []); delete globalThis.__wyllsOnlineSeat; pick(g); assert.equal(shown().length, 1);
  doc.item = null; pick(g);   // no picker on the page
  assert.match(SRC, /castlePick\(g\); bestPick\(g\);/); assert.match(SRC, /@media \(orientation:landscape\) and \(max-height:500px\)\{#panel \.dg-best-pick\{display:none\}\}/, 'no room for it in a low window held sideways');
});

test('#502: the picker line — in Ember\'s own line box with the pitch style, before Join, never in a castles-only world, gone after Join', () => {
  assert.ok(at0 > 0, 'castlePick is in goalhud.mjs');
  for (const l of ['en', 'ja']) {
    setLang(l);
    const doc = fakeDoc(), pick = castlePickOf(doc);
    pick(record({ posted: null }));
    const el = doc.boxes[4].kids.find(k => k.className.split(' ').includes('dg-castle-only'));
    assert.ok(el, `${l}: in Ember's line box`);
    assert.deepEqual(el.className.split(' ').sort(), ['dg-castle-only', 'nc-pitch'], `${l}: styled as the nation's pitch`);
    assert.equal(el.dataset.dgCastleOnly, '4');
    // (fix-flp66, owner Q-FLP66-1 (a) / Q-FFLP66-1 (a)) two lines, the full one and the sideways one, in this order
    assert.deepEqual(el.kids.map(k => k.className), ['dg-co-full', 'dg-co-side'], `${l}: the full line and the sideways line`);
    assert.equal(el.querySelector(':scope > .dg-co-full').textContent, H.castleOnlyPickLine(4, TEXT[l]), `${l}: full line`);
    assert.equal(el.querySelector(':scope > .dg-co-side').textContent, H.castleOnlyPickLine(4, TEXT[l], true), `${l}: sideways line`);
    assert.notEqual(H.castleOnlyPickLine(4, TEXT[l], true), H.castleOnlyPickLine(4, TEXT[l]), `${l}: the sideways line is its own`);
    for (const n of [0, 1, 2, 3, 5]) assert.equal(doc.boxes[n].kids.length, 0, `${l}: none for nation ${n}`);
    const [full0, side0] = el.kids;
    pick(record({ posted: null }));
    assert.equal(doc.boxes[4].kids.length, 1, `${l}: put once, not again at every redraw`);
    assert.equal(el.kids.length, 2, `${l}: still two lines`);
    assert.ok(el.kids[0] === full0 && el.kids[1] === side0, `${l}: the lines are not rewritten at every redraw`);
    // a stale line (another language's) is rewritten
    full0.textContent = 'stale';
    pick(record({ posted: null }));
    assert.equal(el.querySelector(':scope > .dg-co-full').textContent, H.castleOnlyPickLine(4, TEXT[l]), `${l}: stale full line fixed`);
    assert.equal(el.kids.length, 2, `${l}: two lines after a rewrite`);
    // joined (the goal posted): gone
    pick(record({ posted: 12 }));
    assert.equal(doc.boxes[4].kids.length, 0, `${l}: gone after Join`);
    // a castles-only world: never
    const only = fakeDoc(), pickOnly = castlePickOf(only);
    pickOnly(record({ posted: null, castlesOnly: true }));
    assert.equal(only.boxes[4].kids.length, 0, `${l}: none in a castles-only world`);
    // no record yet
    pickOnly(null);
    assert.equal(only.boxes[4].kids.length, 0, `${l}: none without a record`);
  }
});

// ---- #502 Q-BHG-2 (a): the broken council streak ------------------------------------------------------------------------
const dipRec = (sessions, needStreak) => ({ player: 1, turn: 130, need: 3, posted: 0, result: null, castles: [], progress: [], rules: { holdBells: 20 },
  diplomacy: { rules: { ...DD.DEMO_DIPLOMACY, needStreak }, sessions, streak: null, recent: [] } });
const chosen = (bell, streak) => ({ bell, chosen: 1, streak, total: [0, 3, 0, 0, 0, 0], spend: {} });
const rivalChosen = bell => ({ bell, chosen: 4, streak: 1, total: [0, 0, 0, 0, 3, 0], spend: {} });

test('#502 Q-BHG-2 (a): "Your council streak ended" says the world\'s own need, is a warning, and each break is its own notice', () => {
  // a world needing 3 councils in a row: chosen twice (2/3), then a rival chosen
  const two = [chosen(25, 1), chosen(50, 2)], broken = [...two, rivalChosen(75)];
  const a = H.goalAlerts(dipRec(two, 3), dipRec(broken, 3)).find(x => x.kind === 'dipEnded');
  assert.ok(a, 'a streak of 2 broken is told');
  assert.equal(H.WARNING(a), true);
  assert.deepEqual(H.alertNotice(a).words, { en: 'Your council streak ended (0/3).', ja: '世界会議に続けて選ばれていたのが途切れました（0/3）。' });
  // chosen again later and broken again: a second notice with its own id (not the first one's)
  const again = [...broken, chosen(100, 1)], again2 = [...again, rivalChosen(125)];
  const b = H.goalAlerts(dipRec(again, 3), dipRec(again2, 3)).find(x => x.kind === 'dipEnded');
  assert.ok(b);
  // (the card tells an alert once per key: goalhud.mjs mount, `told`)
  assert.notEqual(b.key, a.key);
  assert.notEqual(H.alertNotice(b).id, H.alertNotice(a).id);
});
