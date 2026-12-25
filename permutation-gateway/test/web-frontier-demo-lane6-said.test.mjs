// THE RULES THAT DECIDE A MATCH ARE SAID WHILE THEY STILL MATTER (lane 6, playtest problems 6 and 7 of 2026-12-26).
//   - a hold that reads complete is not won yet: what can still undo it is said, and the battle that decides it (14 of 120
//     attacking matches lost a castle after "Victory is being confirmed");
//   - how a war nobody has won ends, and the turn from which a castle can no longer be held long enough;
//   - no council is announced that would meet after the war's end;
//   - an alliance goes on only with both yeses (one side's was told as "extended"), what exile does stands with the vote,
//     and the turn on which every pact ends is on the pact card;
//   - the goods an excavated ruin gives are told, as the village really received them.
// Words only: the same world with and without (the ruin's `got` is a note beside the find). Keyless: no server, no browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { createHeadlessMatch } from '../mcp/headless-match.mjs';
import { attachMapChanges } from '../screens/demomapchanges-world.mjs';
import * as PA from '../screens/demopact.mjs';
import { readFileSync } from 'node:fs';
import * as GOAL from '../demo/src/goalhud.mjs';
import { lateWords } from '../demo/src/goalwords-late.mjs';
import * as PACT from '../demo/src/warpact-hud.mjs';
import { stripBadge } from '../demo/src/warvisuals-hud.mjs';
import * as WAR from '../demo/src/warvisuals.mjs';
import { nextSteps } from '../demo/src/nextbtn.mjs';
import { lang, setLang } from '../../permutation-server/web/lang.mjs';

await GOAL.loadLateWords();   // (most of the words below come in a chunk of their own; without it: the last tests)
const EN = GOAL.TEXT.en, JA = GOAL.TEXT.ja;
const NAMES = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'], name = n => NAMES[n];
const plain = html => html.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
/** The goal card's words in the language of `t` (the nations' names follow the page's language). */
const card = (g, t = EN) => { const was = lang(); setLang(t === JA ? 'ja' : 'en'); try { return plain(GOAL.cardHtml(GOAL.cardModel(g), t)); } finally { setLang(was); } };
const told = (prev, g) => GOAL.goalAlerts(prev, g).map(a => ({ kind: a.kind, a, ...GOAL.alertNotice(a).words, warns: GOAL.WARNING(a), lead: GOAL.alertNotice(a).lead }));
let seq = 0;
const step = async (port, orders = []) => { const r = await port.submit({ requestId: `lane6-said-${String(++seq).padStart(6, '0')}`, turn: port.state().match.turn, orders, commit: true }); assert.deepEqual(r.refused ?? [], []); return r; };

/** One idle war on `nation`'s seat that nobody wins before its last turn: its goal record at every turn, kept for the tests below. */
const wars = new Map();
async function idleWar(seed = 2, nation = 2) {
  const id = `${seed}:${nation}`;
  if (!wars.has(id)) {
    const { live, port } = await createHeadlessMatch({ seed, nation }), out = [live.goal()];
    while (!live.goal().result && out.length < 90) { await step(port); out.push(live.goal()); }
    wars.set(id, out);
  }
  return wars.get(id);
}
const at = (records, T) => records.find(g => g.turn - g.posted === T);

// ------------------------------------------------------------------ 100 %: not won yet

/** Record `g` with nation `n` holding three castles of others long since turn `reach` of the match, `x` on top. */
function holding(g, n, reach, x = {}) {
  const r = structuredClone(g), others = r.castles.filter(c => c.nation !== n).slice(0, 3), hold = r.rules.holdBells, longAt = r.posted + reach;
  for (const c of others) { c.holder = n; c.since = longAt - hold; }
  const p = r.progress.find(y => y.nation === n);
  Object.assign(p, { captured: 3, capturedLong: r.turn >= longAt ? 3 : 0, reachAt: longAt, castles: others.map(c => ({ ...c, from: c.since, longAt, held: Math.min(hold, r.turn - c.since), long: r.turn >= longAt })) });
  return Object.assign(r, { arriving: [], ...x });
}

test('three castles held long: the card and one notice say it is not won yet, and what can still undo it', async () => {
  const war = await idleWar(), me = 2, reach = 50;
  const g49 = holding(at(war, 49), me, reach), g50 = holding(at(war, 50), me, reach), g51 = holding(at(war, 51), me, reach);
  assert.doesNotMatch(card(g49), /Not won yet/);
  assert.match(card(g50), /Victory is being confirmed: the result comes in 2 turns\. Not won yet: an army that arrives this turn can still take a castle back\./);
  assert.match(card(g51), /the result comes next turn\. Not won yet: an army that has already arrived can still take a castle back\./);
  assert.match(card(g50, JA), /まだ勝ちは決まっていません。このターンに着く敵に、城を奪い返されることがあります。/);
  const held = told(g49, g50).filter(x => x.kind === 'held');
  assert.equal(held.length, 1);
  assert.equal(held[0].en, 'All 3 flag castles held long ✓ Not won yet: an army that arrives this turn can still take a castle back. The result comes in 2 turns.');
  assert.equal(held[0].ja, '旗の城を3つとも守り切りました ✓ まだ勝ちは決まっていません。このターンに着く敵に、城を奪い返されることがあります。2ターン後に結果が出ます。');
  assert.equal(held[0].warns, false, 'it does not flash as an attack does');
  assert.equal(held[0].lead, true, 'but on a phone, which shows one notice, it is the one shown');
  assert.deepEqual(told(g50, g51).filter(x => x.kind === 'held' || x.kind === 'decides'), [], 'once');
  // a reload between the two turns tells it no second time
  assert.deepEqual(GOAL.goalAlerts(GOAL.restoredPrev(GOAL.toldRecord(g50), g51), g51).filter(a => a.kind === 'held'), []);
  // the war is over: neither line stands
  assert.doesNotMatch(card({ ...g51, result: { state: 'won', bell: g51.turn, nations: [me], winners: [me] } }), /Not won yet/);
});

test('an army before one of those castles, its battle not fought yet: named, with the castle — not an ally\'s, nor one before a castle that does not count', async () => {
  const war = await idleWar(), me = 2, reach = 50, g50 = holding(at(war, 50), me, reach), [c0] = g50.progress[me].castles, foe = 4;
  const there = { p: c0.p, q: c0.q, tile: c0.tile, bell: g50.posted + reach, nation: foe };
  const g51 = holding(at(war, 51), me, reach, { arriving: [there] }), place = `${NAMES[c0.nation]}'s castle`;
  assert.ok(card(g51).includes(`Not won yet: ${NAMES[foe]} has reached ${place}, and that battle decides.`), card(g51).slice(0, 900));
  const [d] = told(g50, g51).filter(x => x.kind === 'decides');
  assert.equal(d.en, `Not won yet: ${NAMES[foe]} has reached ${place}, and that battle decides.`);
  assert.match(d.ja, /^まだ勝ちは決まっていません。エンバーが.+の城に着きました。この戦いで決まります。$/);
  assert.equal(d.warns, true, 'a warning: the castle\'s own row');
  const quiet = x => told(g50, holding(at(war, 51), me, reach, x)).filter(y => y.kind === 'decides');
  assert.deepEqual(quiet({ arriving: [{ ...there, nation: me }] }), [], 'the player\'s own reinforcement');
  assert.deepEqual(quiet({ arriving: [{ ...there, bell: g50.posted + reach + 1 }] }), [], 'one that arrived after the turn the judge reads');
  assert.deepEqual(quiet({ arriving: [{ ...there, tile: there.tile + 1 }] }), [], 'one beside the castle');
  const pact = { ...(g51.pact ?? {}), pacts: [{ id: 9, a: Math.min(me, foe), b: Math.max(me, foe), kind: 'truce', from: g51.turn - 5, end: g51.turn + 5 }] };
  assert.deepEqual(quiet({ arriving: [there], pact }), [], 'a nation at peace with the player does not fight there');
});

test('a rival at 100 %: only an army already on its way can stop it; the marker\'s holder is told the same of its marker', async () => {
  const war = await idleWar(), me = 2, rival = 3;
  assert.match(card(holding(at(war, 50), rival, 50)), /Dunmar.*Only an army that arrives this turn can still take one back\./);
  assert.match(card(holding(at(war, 51), rival, 50)), /Dunmar.*Only an army that has already arrived can still take one back\./);
  assert.match(card(holding(at(war, 51), rival, 50), JA), /奪い返せるのは、すでに着いている軍勢だけです。/);
  const marker = (T, held) => { const g = structuredClone(at(war, T)), e = g.exploration; Object.assign(e, { holder: me, since: g.turn - held, held }); return g; };
  const hold = at(war, 50).exploration.rules.holdBells, a = marker(50, hold - 1), b = marker(51, hold);
  assert.doesNotMatch(card(a), /Not won yet/);
  assert.match(card(b), new RegExp(`Marker held for ${hold} turns ✓ Victory is being confirmed: the result comes in 2 turns\\. ?Not won yet: an army that arrives this turn can still take it\\.`));
  assert.match(card(b, JA), new RegExp(`印を${hold}ターン守り切りました ✓ 勝利を確かめています。2ターン後に結果が出ます。 ?まだ勝ちは決まっていません。このターンに着く敵に、印を奪われることがあります。`));
  const [h] = told(a, b).filter(x => x.kind === 'held');
  assert.equal(h.en, `Marker held for ${hold} turns ✓ Not won yet: an army that arrives this turn can still take it. The result comes in 2 turns.`);
});

test('a countdown at zero says that the result is awaited, not "0 turns left"', () => {
  const row = { nation: 2, path: 'territory', level: 'check', left: 0, frac: 1 };
  assert.match(plain(stripBadge(row, { name, l: 'en' })), /awaiting the result/);
  assert.match(plain(stripBadge(row, { name, l: 'ja' })), /結果待ち/);
  assert.doesNotMatch(plain(stripBadge(row, { name, l: 'en' })), /0 turns/);
  assert.match(plain(stripBadge({ ...row, left: 3 }, { name, l: 'en' })), /3 turns/);
  const t = WAR.WAR_TEXT;
  assert.equal(t.en.checkNowYou('castles'), 'You are about to win by castles: not won until the result comes');
  assert.equal(t.ja.checkNow('ダンマー', '城'), 'ダンマーが城で勝利目前：まもなく結果が出ます');
});

// ------------------------------------------------------------------ how the war ends

test('how a war nobody has won ends stands on the card from the first turn to the last', async () => {
  const war = await idleWar();
  for (const g of war.filter(x => !x.result)) {
    assert.match(card(g), /If nobody has won by turn 75, the nation furthest along one path wins\./, `turn ${g.turn - g.posted}`);
    assert.match(card(g, JA), /ターン 75 までにだれも勝たなければ、どれか一つの道でいちばん進んだ国の勝ちです。/);
  }
  assert.ok(war.at(-1).result, 'the idle war ran to its end');
  assert.doesNotMatch(card(war.at(-1)), /If nobody has won by turn/);
});

test('from turn 52 on a castle taken cannot be held for 24 turns: said once, on the card, and when one is taken', async () => {
  const war = await idleWar(), said = [];
  for (let i = 1; i < war.length; i++) for (const x of told(war[i - 1], war[i])) if (x.kind === 'endgame') said.push({ T: war[i].turn - war[i].posted, ...x });
  assert.deepEqual(said.map(x => x.T), [52]);
  assert.equal(said[0].en, '23 turns left: a flag castle taken from now on cannot be held for 24 turns before the war ends. If nobody has won by turn 75, the nation furthest along one path wins.');
  assert.equal(said[0].ja, '残り23ターン：いまから取る旗の城は、戦争が終わるまでに24ターン守れません。ターン 75 までにだれも勝たなければ、どれか一つの道でいちばん進んだ国の勝ちです。');
  assert.equal(said[0].warns, false);
  const late = /A castle taken from now on cannot be held for 24 turns before the war ends\. Held to the end, it counts half in the final ranking\./;
  assert.doesNotMatch(card(at(war, 51)), late);
  for (const T of [52, 60, 74]) assert.match(card(at(war, T)), late);
  // the notice of a castle just taken: the last turn it can still count long, and the first it cannot
  const took = T => { const prev = structuredClone(at(war, T - 1)), g = structuredClone(at(war, T)), c = g.castles.find(x => x.nation === 5); prev.castles.find(x => x.nation === 5).holder = 5; Object.assign(c, { holder: 2, since: g.posted + T }); return told(prev, g).find(x => x.kind === 'captured'); };
  assert.match(took(51).en, /Hold it for 24 turns and it counts toward your win\.$/);
  assert.match(took(52).en, /The war ends before it can be held for 24 turns\. Held to the end, it counts half in the final ranking\.$/);
  assert.match(took(52).ja, /戦争が終わるまでに24ターンは守れません。終わりまで持っていれば、最後の順位で半分に数えます。$/);
});

// ------------------------------------------------------------------ the world council

test('no council is announced after the last one of the war, and nothing is offered for it', async () => {
  const war = await idleWar(), sessions = new Set();
  for (const g of war.filter(x => !x.result)) {
    const T = g.turn - g.posted, m = GOAL.diplomacyModel(g);
    if (m.next !== null) { sessions.add(T + m.next); assert.ok(T + m.next <= 75, `turn ${T}: a council on turn ${T + m.next}`); }
    assert.equal(m.closed, m.next === null && g.diplomacy.sessions.length === 3, `turn ${T}`);
  }
  assert.deepEqual([...sessions].sort((a, b) => a - b), [25, 45, 65]);
  const g = at(war, 70), html = GOAL.cardHtml(GOAL.cardModel(g), EN);
  assert.match(plain(html), /No council meets again before the war ends: aid, votes and favour no longer change anything\./);
  assert.match(card(g, JA), /戦争が終わるまで、会議はもう開かれません。援助も票も名声も、もう勝敗を変えません。/);
  assert.doesNotMatch(html, /data-dg="(aid|buy|counter|med|vote)"/);
  assert.doesNotMatch(plain(html), /Next council in/);
});

test('the choice of the last council, short of a win, is not told as "chosen once more, it wins"', async () => {
  const war = await idleWar(), rules = at(war, 60).diplomacy.rules, before = at(war, 65);
  const chose = (n, T, streak = 1) => { const g = structuredClone(at(war, T + 2)), s = { bell: g.posted + T, chosen: n, streak, total: [0, 0, 0, 0, 0, 0], votes: [] }; g.diplomacy.sessions = [...g.diplomacy.sessions.filter(x => x.bell < s.bell), s]; g.diplomacy.streak = { nation: n, count: streak }; return g; };
  const prevOf = T => { const g = structuredClone(at(war, T)); g.diplomacy.sessions = g.diplomacy.sessions.filter(x => x.bell < g.posted + T); return g; };
  assert.equal(rules.needStreak, 2); assert.ok(before);
  const last = chose(3, 65), [r] = told(prevOf(65), last).filter(x => x.kind === 'dipRival');
  assert.equal(r.en, 'The last council chose Dunmar (1/2). No council meets again before the war ends.');
  assert.match(r.ja, /^最後の会議では.+が選ばれました（1\/2）。戦争が終わるまで、会議はもう開かれません。$/);
  assert.equal(r.warns, false);
  const [b] = GOAL.councilBanners(prevOf(65), last);
  assert.match(plain(GOAL.councilBannerHtml(b, EN)), /No council meets again before the war ends\./);
  const [mid] = told(prevOf(45), chose(3, 45)).filter(x => x.kind === 'dipRival');
  assert.match(mid.en, /Chosen once more, it wins\./, 'a council that is not the last: as before');
  assert.equal(mid.warns, true);
});

// ------------------------------------------------------------------ pacts

/** The war strip's lines for the player (0) at match turn T over pact state `st` (posted at 100). */
const strip = (st, T, l = 'en', x = {}) => { const html = PACT.stripRowHtml({ player: 0, turn: 100 + T, posted: 100, result: null, pact: PA.pactRecord(st, 100 + T, 0) }, { l, name, ...x }); return plain(html.replace(/^[\s\S]*?<\/div>/, '')); };
const pacts = () => Object.assign(PA.createPacts(), { posted: 100 });

test('an alliance goes on only when both say yes: said with the question, while the answer is out, and when it ends', () => {
  const run = who => { const st = pacts(), p = PA.makePact(st, 0, 1, 'ally', 115, { share: 35 }), said = {}; for (let T = 32; T <= 36; T++) { PA.step(st, 100 + T); if (T === 33) for (const n of who) assert.equal(PA.extend(st, { id: p.id, by: n, bell: 133 }).ok, true); said[T] = { en: strip(st, T), ja: strip(st, T, 'ja') }; } return said; };
  const mine = run([0]), theirs = run([1]), both = run([0, 1]), none = run([]);
  assert.match(none[32].en, /ends in 3 turns Extend It goes on only if both of you say yes\./);
  assert.match(none[32].ja, /延長する 両方が賛成したときだけ延びます。/);
  assert.match(mine[33].en, /You said yes to extending the alliance\. It goes on only if Borealis says yes too \(2 turns left\)\./);
  for (const T of [33, 34, 35, 36]) assert.doesNotMatch(mine[T].en, /extended/, `turn ${T}: one yes is no extension`);
  assert.match(mine[35].en, /The alliance with Borealis has ended: Borealis did not say yes to extending it/);
  assert.match(mine[35].ja, /Borealisとの同盟が終わりました。Borealisが延長に賛成しませんでした/);
  assert.match(theirs[33].en, /Borealis has said yes: your yes extends it\./);
  assert.match(theirs[35].en, /has ended: you did not say yes to extending it/);
  assert.match(both[33].en, /Alliance with Borealis extended \(share stays 35%\)/);
  assert.match(none[35].en, /The pact with Borealis ran out/);
});

test('an offer nobody answered is not a pact that ran out', () => {
  const run = (from, to) => { const st = pacts(); assert.equal(PA.offer(st, { from, to, kind: 'ally', bell: 115, share: 35 }).ok, true); for (let b = 116; b <= 118; b++) PA.step(st, b); return [strip(st, 18), strip(st, 18, 'ja')]; };
  assert.match(run(0, 2)[0], /Cinder did not answer your offer/);
  assert.match(run(2, 0)[0], /The offer from Cinder has run out/);
  assert.match(run(0, 2)[1], /Cinderは申し込みに答えませんでした/);
  for (const [a, b] of [[0, 2], [2, 0]]) assert.doesNotMatch(run(a, b)[0], /pact with/);
});

test('what exile does stands with the vote, by the rules\' own numbers', () => {
  const st = pacts(), r = PA.pactRecord(st, 143, 0).rules;
  const strip = (s, T, l = 'en', x = {}) => plain(PACT.stripRowHtml({ player: 0, turn: 100 + T, posted: 100, result: null, pact: { ...PA.pactRecord(s, 100 + T, 0), exileVote: { at: 145, mine: null, result: null } } }, { l, name, ...x }));
  assert.deepEqual([r.exileBells, r.exileDefBps], [10, 8000]);
  assert.match(strip(st, 43, 'en', { voting: true }), /Exiled, a nation defends at ×0\.8 for 10 turns, and an alliance with it can be broken without the traitor's mark\./);
  assert.match(strip(st, 43, 'ja', { voting: true }), /追放された国は10ターンのあいだ守りが×0\.8になり、その国との同盟は裏切り者の印なしで破れます。/);
  assert.doesNotMatch(strip(st, 43), /Exiled, a nation/, 'only while the vote is being cast');
});

test('the turn on which every pact ends is on the pact card before a pact is made, and on the strip when it is near', () => {
  const st = pacts(), of = (T, l = 'en') => { const g = { player: 0, turn: 100 + T, posted: 100, result: null, pact: PA.pactRecord(st, 100 + T, 0) }; return plain(PACT.pactCardHtml(PACT.pactCardModel(g, 1, { name, l }), l)); };
  assert.match(of(12), /Every pact ends at turn 60 \(in 48 turns\)\./);
  assert.match(of(59), /Every pact ends at turn 60 \(in 1 turn\)\./);
  assert.match(of(12, 'ja'), /協定はすべて60ターン目に終わります（あと48ターン）。/);
  assert.doesNotMatch(of(60), /Every pact ends/);
  PA.makePact(st, 0, 1, 'ally', 145, { share: 35 });
  for (let b = 146; b <= 158; b++) PA.step(st, b);
  assert.match(strip(st, 58), /Alliance with Borealis ends in 2 turns: every pact ends at turn 60/);
  assert.doesNotMatch(strip(st, 58), /Extend/, 'and it is not asked about: no yes can carry it further');
});

test('an alliance just refused is not recommended to the same nation again', async () => {
  const g = structuredClone(at(await idleWar(), 20)), me = g.player;
  Object.assign(g.pact, { pacts: [], offers: [], log: [] });
  const first = x => nextSteps({ ...g, pact: { ...g.pact, log: x } }, { joined: true, name }).filter(s => s.kind === 'pact').map(s => s.nation);
  const [a] = first([]);
  assert.ok(Number.isInteger(a) && a !== me);
  const no = (n, ago) => ({ kind: 'decline', bell: g.turn - ago, a: n, b: me, offer: 7, what: 'ally' });
  const [b] = first([no(a, 1)]);
  assert.ok(Number.isInteger(b) && b !== a, 'the next nation');
  assert.deepEqual(first([no(a, 10)]), [a], 'ten turns later it may be asked again');
  assert.deepEqual(first([{ kind: 'expire', bell: g.turn - 1, a: me, b: a, offer: 7, what: 'ally' }]), [b], 'an offer that lapsed');
  assert.deepEqual(first([0, 1, 2, 3, 4, 5].filter(n => n !== me).map(n => no(n, 2))), [], 'everybody said no');
});

// ------------------------------------------------------------------ ruins, caravans

test('a ruin dug up is told with what the village really received, those of one turn together, once', async () => {
  const { live, port } = await createHeadlessMatch({ seed: 1, nation: 0 }), v = port.state().you.village, said = [];
  await step(port, [{ kind: 'train', unit: 0, n: 300 }, { kind: 'muster', unit: 0, troops: 200, tile: v.tile }]);
  await step(port);
  const m = live.goal().exploration.marker;
  assert.equal(live.testPlay.march(live.summary().me.hosts[0].id, { p: m.p, q: m.q, tile: m.tile }).ok, true);
  let prev = live.goal(), stores = live.summary().me.stores;
  for (let k = 0; k < 16; k++) {
    await step(port);
    const g = live.goal(), now = live.summary().me.stores;
    for (const x of told(prev, g)) if (x.kind === 'ruin') said.push({ ...x, g, before: stores, after: now });
    prev = g; stores = now;
  }
  assert.equal(said.length, 1);
  const [x] = said, cache = x.g.mapChanges.rules.ruinCache, k = x.a.k;
  assert.equal(k, 2, 'the marker\'s holder reaches both ruins at once');
  assert.deepEqual(x.a.got, Object.fromEntries(Object.entries(cache).map(([r, n]) => [r, n * k])));
  assert.equal(x.en, `Your host dug up 2 ruins near the marker (turn ${x.a.bell}): your village received ${cache.wood * k} wood, ${cache.stone * k} stone, ${cache.gold * k} gold, ${cache.science * k} science.`);
  assert.match(x.ja, new RegExp(`遺跡を2つ掘り当てました（ターン ${x.a.bell}）。村に木材${cache.wood * k}・石材${cache.stone * k}・金${cache.gold * k}・科学${cache.science * k}が入りました。$`));
  const grown = Math.max(...x.after.map((n, i) => n - x.before[i]));
  assert.ok(grown >= cache.wood * k, `the stores grew by ${grown} on the turn it is told`);
  assert.equal(x.warns, false);
  assert.deepEqual(GOAL.goalAlerts(GOAL.restoredPrev(GOAL.toldRecord(x.g), x.g), x.g).filter(a => a.kind === 'ruin'), [], 'a reload does not tell it again');
});

test('a full store takes only its room, and the notice says so; what another nation\'s ruin gave stays its own', async () => {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true, turn: 12, delay: 3, landMs: 400, wall: () => real,
    goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, camps: true, travelers: true, mapChanges: { attach: attachMapChanges, rules: { ruinCache: { wood: 10_000_000, stone: 5, gold: 0, science: 0 } } } });
  live.seen(); real += 4_000; live.clock();
  assert.equal(live.testPlay.join(1).ok, true);
  const turn = () => { real += 12_000; live.clock(); }, me = () => live.summary().me;
  turn();
  real += 6_000; live.clock();   // (mid-turn: the province has resolved the turns before)
  const [p, q] = me().village;
  assert.equal(live.order('Train', { unit: 0, n: 200 }, null).ok, true);
  assert.equal(live.order('Muster', { unit: 0, troops: 200, tile: me().tile }, { p, q }).ok, true);
  turn(); turn();
  const m = live.goal().exploration.marker;
  assert.equal(live.testPlay.march(me().hosts[0].id, { p: m.p, q: m.q, tile: m.tile }).ok, true);
  const told1 = [];
  for (let k = 0, prev = live.goal(); k < 20 && !told1.length; k++) { turn(); const g = live.goal(); told1.push(...told(prev, g).filter(y => y.kind === 'ruin')); prev = g; }
  const [x] = told1, wood = me().stores[1];
  assert.ok(x.a.full && x.a.got.wood > 0 && x.a.got.wood < 10_000_000, JSON.stringify(x.a.got));
  assert.ok(x.a.got.wood <= wood, `${x.a.got.wood} wood told, ${wood} in store`);
  assert.equal(x.a.got.stone, 5 * x.a.k);
  assert.match(x.en, /your village received [\d,]+ wood, 10 stone\. Its stores are full: the rest was lost\.$/);
  assert.match(x.ja, /村に木材[\d,]+・石材10が入りました。蔵がいっぱいで、残りは失われました。$/);
  // a ruin another nation dug up: told to nobody here, and how full its stores are is not in the record
  const st = structuredClone(live.goal()), f = st.mapChanges.finds.find(y => y.kind === 'ruin');
  Object.assign(f, { by: 3 });
  assert.deepEqual(told({ ...st, mapChanges: { ...st.mapChanges, finds: [] } }, st).filter(y => y.kind === 'ruin').map(y => y.a.k), [1], 'only the player\'s own');
  const other = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true, turn: 12, delay: 3, landMs: 400, wall: () => real,
    goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, camps: true, travelers: true, mapChanges: { attach: attachMapChanges } });
  other.seen(); real += 4_000; other.clock();
  assert.equal(other.testPlay.join(1).ok, true);
  let theirs = [];
  for (let k = 0; k < 260 && !theirs.length; k++) { real += 12_000; other.clock(); theirs = other.goal().mapChanges.finds.filter(y => y.kind === 'ruin' && y.taken !== null); }
  assert.ok(theirs.length && theirs.every(y => y.by !== 1 && y.got === undefined), JSON.stringify(theirs));
});

test('every caravan on the road: the card says when the next one can leave', async () => {
  const g = structuredClone(at(await idleWar(), 20)), e = g.economy, me = g.player, max = e.rules.maxOnRoad;
  const cart = (k, arrive, nation = me) => ({ id: 900 + k, nation, hex: { q: 0, r: 0 }, load: 50, cargo: [50, 0, 0], arrive: g.turn + arrive, route: [] });
  const on = list => ({ ...g, economy: { ...e, caravans: list, onRoad: list.filter(c => c.nation === me).length } });
  const full = Array.from({ length: max }, (_, k) => cart(k, 3 + k));
  assert.match(card(on(full)), new RegExp(`Your caravans on the road: ${max} / ${max} Another can leave in 3 turns, when the first of them arrives\\.`));
  assert.match(card(on(full), JA), /いちばん早い隊商が3ターン後に着きます。着くと、次を送れます。/);
  assert.doesNotMatch(card(on([...full.slice(1), cart(9, 1, (me + 1) % 6)])), /Another can leave/, 'one can leave now');
});

// ------------------------------------------------------------------ the words that come later (goalwords-late.mjs, a chunk of its own)

/** The records the tests above are made of: a whole war, with a hold that is complete, a rival's, the marker's, a full road, armies on their way and what they left. */
async function moments() {
  const war = await idleWar(), me = 2, out = war.filter((g, k) => k % 3 === 0 || g.turn - g.posted > 48);
  for (const T of [49, 50, 51]) out.push(holding(at(war, T), me, 50), holding(at(war, T), 4, 50), holding(at(war, T), me, 50, { arriving: [] }));
  const g = at(war, 50), e = g.exploration, c = g.castles[me];
  if (e) out.push({ ...g, exploration: { ...e, holder: me, since: g.turn - e.rules.holdBells } });
  out.push({ ...g, economy: { ...g.economy, onRoad: g.economy.rules.maxOnRoad, caravans: Array.from({ length: g.economy.rules.maxOnRoad }, (_, k) => ({ id: k, nation: me, hex: { q: 0, r: 0 }, load: 50, cargo: [50, 0, 0], arrive: g.turn + 2 + k, route: [] })) } });
  out.push({ ...g, castles: g.castles.map(x => (x === c ? { ...x, holder: me } : x)), inbound: [{ castle: { nation: me, p: c.p, q: c.q, tile: c.tile }, nation: 0, troops: 183, arrive: g.turn + 2, guard: 110 }],
    stood: [{ host: '9', nation: me, unit: 0, mine: true, what: 'castle', whose: me, at: { p: c.p, q: c.q, tile: c.tile }, had: 200, left: 40, end: 'home', by: [0], bell: g.turn - 1 }],
    routs: [{ host: '7', unit: 0, bell: g.turn - 1, told: g.turn, what: 'village', nation: 4, at: { p: 1, q: 1, tile: 3 }, sent: 300, left: 150, why: 'Shielded', until: null }] });
  return out;
}

test('before the late words are here, or without them: the card is whole, says nothing of them and nothing false; a notice made of them is not told', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const BARE = await import('../demo/src/goalhud.mjs?without-the-late-words'), words = { en: BARE.TEXT.en, ja: BARE.TEXT.ja };
  assert.equal(await BARE.loadLateWords(() => Promise.reject(new Error('offline'))), false);
  assert.equal(words.en.warnInbound, undefined);
  const records = await moments(), was = lang(), broken = /undefined|NaN|\[object|null/;
  let more = 0, held = 0, seen = new Set();
  try {
    for (const l of ['en', 'ja']) {
      setLang(l);
      for (const [i, g] of records.entries()) {
        const bare = plain(BARE.cardHtml(BARE.cardModel(g), words[l])), full = plain(GOAL.cardHtml(GOAL.cardModel(g), GOAL.TEXT[l]));
        assert.doesNotMatch(bare, broken); assert.doesNotMatch(full, broken);
        assert.doesNotMatch(bare, /Not won yet|まだ勝ちは|No council meets again|会議はもう開かれません/);
        if (/No council meets again|会議はもう開かれません/.test(full)) { held++; assert.doesNotMatch(bare, /Next council|次の会議/, 'and no council that never comes'); }
        if (full.length > bare.length) more++;
        for (const prev of [records[i - 1], { ...g, inbound: [], stood: [], routs: [] }].filter(Boolean)) for (const a of BARE.goalAlerts(prev, g)) {
          if (!BARE.tellable(a)) { seen.add(a.kind); assert.ok(GOAL.tellable(a)); assert.doesNotMatch(GOAL.alertNotice(a).words[l], broken); continue; }
          for (const w of Object.values(BARE.alertNotice(a).words)) assert.doesNotMatch(w, broken, a.kind);
        }
      }
    }
  } finally { setLang(was); }
  assert.ok(more > 10 && held > 0, `the late words are in ${more} cards, ${held} of them after the last council`);
  assert.ok(['held', 'castleIn', 'stoodLost', 'routed'].every(k => seen.has(k)), [...seen].join(' '));
  // the chunk can be had again half a minute later: from then on everything is said
  assert.equal(await BARE.loadLateWords(async () => ({ lateWords })), false, 'not asked for again at once');
  t.mock.timers.tick(30_000);
  assert.equal(await BARE.loadLateWords(async () => ({ lateWords })), true);
  assert.equal(words.en.warnInbound('X', 'Y', 0), GOAL.TEXT.en.warnInbound('X', 'Y', 0));
});

test('the late words: the same entries in both languages, no word the player never sees; the page fetches them by import() only', () => {
  const say = n => `${n} turns`, w = lateWords({ turnsEn: say, whenEn: say, whenJa: say, manyEn: () => false, num: String, nationName: String }).words, shape = x => (x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map(k => [k, shape(x[k])])) : typeof x);
  assert.deepEqual(shape(w.en), shape(w.ja));
  assert.equal(Object.keys(w.en).filter(k => k in (GOAL.TEXT.en)).length, Object.keys(w.en).length);
  const src = f => readFileSync(new URL(`../demo/src/${f}`, import.meta.url), 'utf8'), late = src('goalwords-late.mjs'), [en, ja] = [late.slice(late.indexOf('\n  en: {'), late.indexOf('\n  ja: {')), late.slice(late.indexOf('\n  ja: {'))].map(x => x.replace(/^\s*\/\/.*$/gm, ''));
  assert.doesNotMatch(en, /\bbell \d|\bsecret|beacon|\bsettle[ds]?\b|settlement|\bseed\b|site ticket|keeper|lamport|[\u3040-\u30ff\u4e00-\u9fff]/i);
  assert.doesNotMatch(ja, /第[\d,]+鐘|秘密|ビーコン|精算|乱数|入植希望|キーパー|ランポート|区画|M1/);
  assert.match(src('goalhud.mjs'), /import\('\.\/goalwords-late\.mjs'\)/);
  assert.doesNotMatch(src('goalhud.mjs') + src('page-app.mjs'), /from '\.\/goalwords-late\.mjs'/);
});
