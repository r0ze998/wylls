// THE FOUR RULES OF 2026-12-27 (lane 6; r0ze: "as recommended"), in the walletless War. One test per change:
//   1  early wins, F2 — castles held 20 turns and counted from turn 40, the marker counted from turn 20, armies that come back
//      for a taken castle, pikes against strong troops, ruins 20/20/40, a dearer great work, cargo that becomes food — and what
//      the page says of each;
//   2  no limit of about 38 orders a match in the demo (the stand-in of the real world keeps it);
//   4  "cannot win this way" only when it is true: nobody the page says it of wins by that way, at the end of the war neither.
// (3, the pact that holds for its last battle: web-frontier-demo-lane6-lastturn.test.mjs.)
// Keyless: the sample world with the keyless viewer; no server, no browser, nothing signed.
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { createHeadlessMatch, warWorldOptions } from '../mcp/headless-match.mjs';
import { kernel } from '../screens/kernel.mjs';
import { createSeatFacts } from '../demo/src/seatfacts.mjs';
import { PAGE_HOMES } from '../demo/goal-playtest.mjs';
import { DEMO_WAR, mostAtEnd, outOfReach } from '../screens/demowar.mjs';
import { PERSONA_WAR } from '../screens/personaworld.mjs';
import { DEMO_EXPLORATION, countStart } from '../screens/demoexplore.mjs';
import { lootOf } from '../screens/demoeconomy.mjs';
import * as GOAL from '../demo/src/goalhud.mjs';
import { lateWords } from '../demo/src/goalwords-late.mjs';
import * as WV from '../demo/src/warvisuals.mjs';
import { startWarVisuals, stripBadge } from '../demo/src/warvisuals-hud.mjs';
import { adviceOf } from '../demo/src/demoadvice.mjs';
import { nextSteps } from '../demo/src/nextbtn.mjs';
import { startExploreFx } from '../demo/src/pathexplore.mjs';
import { failureText } from '../../permutation-server/web/frontier/fi18n.mjs';
import { setTurnTerms, setWarLeft } from '../../permutation-server/web/frontier/clock.mjs';
import { setMatch } from '../../permutation-server/web/frontier/matchturn.mjs';
import { lang, setLang } from '../../permutation-server/web/lang.mjs';

const EN = GOAL.TEXT.en, JA = GOAL.TEXT.ja, NAMES = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'], name = n => NAMES[n];
const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const plain = html => html.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
const inLang = (l, f) => { const was = lang(); setLang(l); try { return f(); } finally { setLang(was); } };
/** The goal card's rule sentences (the `data-dg-war-rule` lines), by key, in language `l`. */
const rulesOnCard = (g, l) => inLang(l, () => Object.fromEntries([...GOAL.cardHtml(GOAL.cardModel(g), l === 'ja' ? JA : EN).matchAll(/data-dg-war-rule="(\w+)">([^<]*)</g)].map(m => [m[1], m[2]])));
const words = a => GOAL.alertNotice(a).words;
afterEach(() => { setMatch(null); setTurnTerms(false); setWarLeft(null); });

/** A war as the page's own (?war=1), the player's village on nation `nation`'s home. */
async function world({ seed = 1, nation = 0, war = true, ...x } = {}) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), ...warWorldOptions({ seed, wall: () => real }), war, ...x });
  const step = ms => { real += ms; live.clock(); };
  live.seen(); step(4_000);
  assert.ok(live.testPlay.join(nation, PAGE_HOMES[nation]).ok);
  step(6_000);
  if (war) setMatch(GOAL.warMatch(live.goal()));   // (the page's: a turn is said as the match's own)
  return { live, turns: n => { for (let k = 0; k < n; k++) step(12_000); }, end: () => { while (!live.goal().result) step(12_000); return live.goal(); } };
}
const at = g => g.turn - g.posted, over = g => g.result.bell - g.posted;
const place = (w, n) => { const { p, q, tile } = w.live.goal().castles.find(c => c.nation === n); return { p, q, tile }; };
/** An army of the player's standing on `spot` from now on (a test's premise). */
const stand = (w, spot, troops, unit = 0) => assert.ok(w.live.testPlay.standHost({ faction: 0, unit, troops, p: spot.p, q: spot.q, tile: spot.tile }).ok);

// ------------------------------------------------------------------ 1: early wins (F2)

test('three castles taken on turn 3 count from turn 40 and win on turn 60, not before', async () => {
  const w = await world();
  w.turns(3);
  for (const n of [3, 4, 5]) for (let k = 0; k < 3; k++) stand(w, place(w, n), 29_000, 5);
  w.turns(27);
  const g = w.live.goal(), me = g.progress[0];
  assert.deepEqual([at(g), me.captured, me.capturedLong], [30, 3, 0], 'the premise: held since long, and nothing counts yet');
  assert.ok(me.castles.every(c => c.since - g.posted < 8 && c.from - g.posted === 40 && c.longAt - g.posted === 60), JSON.stringify(me.castles));
  const end = w.end();
  assert.deepEqual([over(end), end.result.winners ?? end.result.nations, end.result.paths.map(p => p.path)], [60, [0], ['territory']]);
});

test('a marker planted on turn 3 counts from turn 20 and wins on turn 60, not before; the world and the card count alike', async () => {
  const w = await world();
  w.turns(3);
  for (let k = 0; k < 3; k++) stand(w, w.live.goal().exploration.marker, 29_000, 5);
  w.turns(15);
  let g = w.live.goal(), x = g.exploration;
  assert.deepEqual([at(g), x.holder, x.held], [18, 0, 0], 'the premise: planted, and nothing counts yet');
  assert.ok(x.since - g.posted < 6, `planted at ${x.since - g.posted}`);
  for (const [T, held] of [[25, 5], [59, 39]]) { w.turns(T - at(w.live.goal())); g = w.live.goal(); assert.equal(g.exploration.held, held, `turn ${T}`); assert.deepEqual([GOAL.explorationModel(g).held, GOAL.markerAt(g.exploration, g.turn).held], [held, held], `turn ${T}: the card`); }
  const end = w.end();
  assert.deepEqual([over(end), end.result.winners ?? end.result.nations, end.result.paths.map(p => p.path)], [60, [0], ['exploration']]);
  // (the card has its own copy of the world's rule — it imports no world module —, and an old record without the numbers counts from the planting)
  for (const rec of [x, { ...x, rules: DEMO_EXPLORATION }, { rules: { holdBells: 40 }, since: 5 }]) for (const since of [x.since, x.since + 30]) assert.equal(GOAL.markerAt({ ...rec, holder: 0, since, recent: [] }, since + 33).held, Math.min(rec.rules.holdBells, since + 33 - countStart(rec, since)), JSON.stringify(rec.rules));
});

/** The castles of nations `ns` taken on turn 3 with `troops` each: their marches for them before turn 45 that are larger than any other march may be then (100 + 3 a turn). */
async function large(ns, troops, persona = null) {
  const w = await world(persona ? { war: { persona } } : {});
  w.turns(3);
  for (const n of ns) stand(w, place(w, n), troops);
  const { posted } = w.end();
  return w.live.war.personas().log.filter(m => m.kind === 'march').filter(m => m.ok && m.what === 'retake' && ns.includes(m.nation) && m.bell - posted < 45 && m.troops > 100 + 3 * (m.bell - posted));
}

test('a nation whose castle was taken comes back with up to 400 troops, with up to 600 for a nation that took three; only before turn 45', async () => {
  assert.deepEqual([PERSONA_WAR.homeTroops, PERSONA_WAR.homeTroopsLeader, PERSONA_WAR.homeLeader, PERSONA_WAR.homeUntil], [400, 600, 3, 45]);
  const one = await large([4], 250);
  assert.ok(one.length > 0 && one.every(m => m.troops > 300 && m.troops <= 400), JSON.stringify(one));
  assert.deepEqual(await large([4], 420), [], 'one castle, too well guarded for 400: nobody comes');
  const three = await large([3, 4, 5], 420);
  assert.ok(three.length > 0 && three.every(m => m.troops > 400 && m.troops <= 600), JSON.stringify(three));
});

test('the large army is 400 troops in all for one lost castle: beaten there, it does not come a second time', async () => {
  // rulers who take 65 % of the defenders for enough are beaten at the castle every time
  const weak = { overBps: 6_500, overAdd: 0 }, all = await large([4], 600, { ...weak, homeTroops: 4_000 }), one = await large([4], 600, weak);
  assert.ok(all.length > 1 && all.reduce((a, m) => a + m.troops, 0) > 400, `the premise: it comes as often as it may (${JSON.stringify(all)})`);
  assert.deepEqual(one.map(m => m.troops), [all[0].troops]);
});

test('rival nations come with pikemen against a nation that has pikemen, crossbowmen or knights — never against spearmen', async () => {
  const pikes = async unit => {
    const w = await world();
    w.turns(3); stand(w, place(w, 4), 200, unit);
    let seen = 0;
    for (let k = 0; k < 30; k++) {
      w.turns(1);
      for (let p = -3; p <= 3; p++) for (let q = -3; q <= 3; q++) if (Math.abs(p + q) <= 3) seen += w.live.province(p, q)?.entries.filter(e => e.state === 1 && e.faction !== 0 && e.unit === 3).length ?? 0;
    }
    return seen;
  };
  assert.equal(await pikes(0), 0);
  assert.ok(await pikes(5) > 0);
});

test('what a host takes from a rival caravan becomes food in the village, and the card says so', async () => {
  /** The player's stores and the raid on Fjordal's road, in the same war with the taken goods as food or as they are. */
  const raid = async lootAs => {
    const w = await world({ war: { economy: { lootAs } } }), taken = () => w.live.goal().economy.recent.find(x => x.kind === 'taken' && x.by === 0) ?? null;
    let took = null;
    // (a caravan with wood, stone and gold on it: the first ones carry one or two of them)
    for (let k = 0; k < 40 && !w.live.economyLog().some(x => x.kind === 'send' && x.nation === 5 && x.cargo.every(c => c > 0)); k++) w.turns(1);
    stand(w, w.live.goal().economy.roads.find(r => r.nation === 5).mid, 400);
    for (let k = 0; k < 40 && !(took = taken()); k++) w.turns(1);
    assert.ok(took, 'the premise: a caravan was taken');
    return { took, g: w.live.goal(), T: at(w.live.goal()), stores: w.live.summary().me.stores };
  };
  assert.equal(DEMO_WAR.economy.lootAs, 'food');
  const food = await raid('food'), goods = await raid(null), got = lootOf(food.g.economy.rules, food.took.cargo), all = got.reduce((a, k) => a + k, 0);
  assert.deepEqual([goods.T, goods.took.cargo], [food.T, food.took.cargo], 'the premise: the same raid in both');
  assert.ok(got.every(k => k > 0), `the premise: all three were taken (${got})`);
  const more = food.stores.map((v, i) => Math.round(v - goods.stores[i]));
  assert.deepEqual([more[0], -more.slice(1).reduce((a, k) => a + k, 0)], [all, all], `the same goods, as food: ${more}`);
  const lines = (g, l) => inLang(l, () => plain(GOAL.economyRows(GOAL.economyModel(g), l === 'ja' ? JA : EN)));
  assert.ok(lines(food.g, 'en').includes(`your host took a Fjordal caravan (up to +${all} food to your village).`), lines(food.g, 'en'));
  assert.ok(lines(food.g, 'ja').includes(`あなたの軍勢がフィヨルダルの隊商を奪いました（村に食料 最大 +${all}）。`), lines(food.g, 'ja'));
  assert.ok(lines(goods.g, 'en').includes(`(+${all} to your village).`), 'elsewhere the words are as they were');
});

test('the goal card says each new rule in one sentence, as long as it holds, in both languages; the classic demo has none of them', async () => {
  GOAL.takeLateWords(lateWords);
  const w = await world(), on = { en: {}, ja: {} };
  for (const T of [2, 44, 45, 59, 60]) { w.turns(T - at(w.live.goal())); for (const l of ['en', 'ja']) on[l][T] = rulesOnCard(w.live.goal(), l); }
  assert.deepEqual(on.en[2], {
    castlesFrom: 'Flag castles start counting at turn 40.',
    armies: 'A nation that lost its castle may come back for it with a large army: up to 400 troops, up to 600 against a nation that took 3 castles. Against pikemen, crossbowmen or knights, rival nations come with pikemen too.',
    markerFrom: 'The marker starts counting at turn 20.',
    ruins: 'A ruin near the marker gives 20 wood, 20 stone, 40 gold.',
    loot: 'What your host takes from a rival caravan becomes food in your village.',
  });
  assert.deepEqual(on.ja[2], {
    castlesFrom: '旗の城は、ターン 40 から数え始めます。',
    armies: '城を取られた国は、大きな軍（400兵まで。城を3つ取った国には600兵まで）で取り返しに来ることがあります。強い兵（長槍兵・弩兵・騎士）で守る国には、ほかの国も長槍兵で来ます。',
    markerFrom: '未踏の印は、ターン 20 から数え始めます。',
    ruins: '印の近くの遺跡からは、木材20・石材20・金40が出ます。',
    loot: 'ほかの国の隊商から奪った荷は、村の食料になります。',
  });
  assert.match(on.en[44].armies, /^A nation that lost/);
  for (const T of [45, 59, 60]) assert.equal(on.en[T].armies, 'Against pikemen, crossbowmen or knights, rival nations come with pikemen too.', `turn ${T}: no large army comes any more`);
  assert.ok(on.en[59].castlesFrom && on.en[59].markerFrom, 'as long as a hold that began before it can still be counting');
  assert.ok(!on.en[60].castlesFrom && !on.en[60].markerFrom && on.ja[60].loot);
  // the numbers are the record's; the classic demo's rules are as they were
  assert.equal(rulesOnCard({ ...w.live.goal(), war: undefined }, 'en').loot, undefined);
  const classic = await world({ war: false, pacts: null });
  assert.deepEqual(rulesOnCard(classic.live.goal(), 'en'), {});
});

test('the card\'s "best path at the start" is the War\'s own measurement, nation by nation; the classic demo keeps its own', async () => {
  GOAL.takeLateWords(lateWords);
  // (r0ze 2026-12-29, measured by lane 5: the great work for four nations — and how, since "the great work" alone won a third to two thirds of what this way won —, science for Ember, nothing that stands out for Borealis)
  const work = { en: 'Your best path at the start: the great work. Build a Quarry and a Lumber camp first, then keep sending caravans. The test games it won took about 61 to 67 turns.', ja: 'はじめのおすすめの道：大建造物。先に石切り場と伐採場を建て、隊商を送り続けます。試験対局で勝てたのは、およそ61〜67ターンです。' };
  const said = { 1: { en: 'No path stands out for your nation. One that has won test games is exploration: build a Farm, a Mine and another Farm, train all the troops you can, and send them to hold the unexplored marker. The games it won took about 60 turns.', ja: 'この国には、はっきり良い道がありません。試験対局で勝てた道の1つは探検です。農場、鉱山、農場の順に建て、兵をできるだけ増やし、未踏の印へ送って守ります。勝てたのは、およそ60ターンです。' },
    4: { en: 'Your best path at the start: science. Learn 3 techs, and from turn 30 on keep all your troops in your own flag castle. The test games it won took about 73 turns.', ja: 'はじめのおすすめの道：科学。技術を3つ覚えます。ターン 30 からは、全部の兵で自分の旗の城を守ります。試験対局で勝てたのは、およそ73ターンです。' } };
  const best = (g, l) => inLang(l, () => [...GOAL.cardHtml(GOAL.cardModel(g), l === 'ja' ? JA : EN).matchAll(/data-dg-best="start"([^>]*)>([^<]*)</g)].map(m => [m[1], m[2]]));
  for (let n = 0; n < 6; n++) { const w = await world({ nation: n }); w.turns(2); for (const l of ['en', 'ja']) assert.deepEqual(best(w.live.goal(), l), [['', (said[n] ?? work)[l]]], `${NAMES[n]} ${l}`); }
  // (before a nation is picked no row of it stands; asked without one, the words are the great work's)
  for (const l of ['en', 'ja']) assert.equal(inLang(l, () => (l === 'ja' ? JA : EN).bestWar(null)), work[l]);
  // the older demo, whose rules were measured then: the castles, and Ember's own line
  const old = await world({ war: false, pacts: null }), ember = await world({ war: false, pacts: null, nation: 4 });
  old.turns(2); ember.turns(2);
  assert.deepEqual(best(old.live.goal(), 'en'), [['', EN.bestStart.replace(/'/g, '&#39;')]]); assert.match(best(ember.live.goal(), 'en')[0][0], /data-dg-castle-only="4"/);
});

test('a castle taken before turn 40: the notice and the card say from which turn it counts, and who may come back for it', async () => {
  GOAL.takeLateWords(lateWords);
  const w = await world();
  w.turns(5);
  const before = w.live.goal(), notice = (T, ns = [4], peace = null) => {
    const g = structuredClone(before); g.turn = g.posted + T; g.castles.forEach(c => { if (ns.includes(c.nation)) Object.assign(c, { holder: 0, since: g.turn }); });
    if (peace !== null) g.pact.pacts = [{ id: 1, a: 0, b: peace, kind: 'truce', from: g.turn - 1, end: g.turn + 9 }];
    const [a] = GOAL.goalAlerts({ ...before, turn: g.turn - 1 }, g).filter(x => x.kind === 'captured' && x.castle.nation === ns[0]);
    return words(a);
  };
  assert.equal(notice(12).en, 'You took Ember\'s castle (turn 12). Hold it for 20 turns from turn 40 on and it counts toward your win. Ember may come back for it with a large army (up to 400 troops).');
  assert.equal(notice(12).ja, 'エンバーの城を奪いました（ターン 12）。20ターン守り続けると、あなたの勝ちに数えます（数え始めはターン 40）。エンバーが、大きな軍（400兵まで）で取り返しに来ることがあります。');
  assert.match(notice(39).en, /Hold it for 20 turns from turn 40 on and/);
  assert.match(notice(40).en, /Hold it for 20 turns and it counts toward your win\. Ember may come back/);
  assert.match(notice(45).en, /Hold it for 20 turns and it counts toward your win\.$/, 'no large army comes from turn 45 on');
  assert.match(notice(12, [4, 3, 5]).en, /Ember may come back for it with a large army \(up to 600 troops\)\.$/, 'the third castle');
  assert.match(notice(12, [4], 4).en, /counts toward your win\.$/, 'a partner does not come');
  // the castle's row on the card (and its tag on the map) from the capture on: 0 of 20, and when the count begins
  stand(w, place(w, 4), 29_000, 5);
  w.turns(6);
  const g = w.live.goal(), row = l => inLang(l, () => GOAL.castleRows(GOAL.cardModel(g), l === 'ja' ? JA : EN).split('<li').map(plain).find(x => x.includes(l === 'ja' ? 'エンバー' : 'Ember')));
  assert.equal(g.castles[4].holder, 0, 'the premise');
  assert.match(row('en'), /0\/20.* · counts from turn 40/);
  assert.match(row('ja'), /0\/20.* · ターン 40 から数えます/);
  const tags = () => GOAL.cardModel(w.live.goal()).castles.map(c => GOAL.castleTag(c, 20));
  assert.deepEqual(tags(), ['', '', '', '', '0/20', '']);
  w.turns(38);
  assert.match(tags()[4], /^(8|9|10)\/20$/, `turn ${at(w.live.goal())}`);
});

test('in a room with other people: only the built-in rulers are said to come back and to answer strong troops, and no nation is named with a number', async () => {
  GOAL.takeLateWords(lateWords);
  const w = await world();
  w.turns(5);
  const before = w.live.goal(), g = structuredClone(before);
  g.turn = g.posted + 12; Object.assign(g.castles[4], { holder: 0, since: g.turn });
  const taken = () => words(GOAL.goalAlerts({ ...before, turn: g.turn - 1 }, g).find(x => x.kind === 'captured')), armies = l => rulesOnCard(before, l).armies;
  const alone = [armies('en'), armies('ja'), taken().en, taken().ja];
  globalThis.__wyllsOnlineSeat = 0;
  try {
    assert.equal(armies('en'), 'A built-in ruler whose castle was taken may come back for it with a large army: up to 400 troops, up to 600 against a nation that took 3 castles. Against pikemen, crossbowmen or knights, built-in rulers come with pikemen too.');
    assert.equal(armies('ja'), '組み込みの君主は、城を取られると、大きな軍（400兵まで。城を3つ取った国には600兵まで）で取り返しに来ることがあります。強い兵（長槍兵・弩兵・騎士）で守る国には、組み込みの君主も長槍兵で来ます。');
    assert.match(taken().en, / Ember may come back for it with a large army\.$/);
    assert.match(taken().ja, /。エンバーが、大きな軍で取り返しに来ることがあります。$/);
  } finally { delete globalThis.__wyllsOnlineSeat; }
  assert.deepEqual([armies('en'), armies('ja'), taken().en, taken().ja], alone, 'alone, the words r0ze was asked about');
  assert.match(alone[2], /\(up to 400 troops\)\.$/);
});

test('the marker planted before turn 20: "from turn 20 on" for the player and of a rival, "wins in N turns" from there, and no "held ✓" before turn 60', async () => {
  GOAL.takeLateWords(lateWords);
  const w = await world();
  w.turns(8);
  const base = w.live.goal();
  const held = (T, who, since) => { const g = structuredClone(base), s = g.posted + since; g.turn = g.posted + T; Object.assign(g.exploration, { holder: who, since: s, held: Math.max(0, g.turn - Math.max(s, g.posted + 20)), recent: [] }); return g; };
  const none = T => { const g = held(T, null, 0); Object.assign(g.exploration, { since: null, held: 0 }); return g; };
  const told = (a, b) => GOAL.goalAlerts(a, b).filter(x => x.kind.startsWith('exp') || x.kind === 'held');
  const own = told(none(9), held(10, 0, 10)), rival = told(none(9), held(10, 3, 10));
  assert.deepEqual([own.length, rival.length, rival[0].left], [1, 1, 50]);
  assert.equal(words(own[0]).en, 'Your host planted your claim on the unexplored marker (turn 10). Hold it 40 turns from turn 20 on.');
  assert.equal(words(own[0]).ja, 'あなたの軍勢が未踏の印に旗を立てました（ターン 10）。40ターン守りましょう（数え始めはターン 20）。');
  assert.equal(words(rival[0]).en, 'Warning: Dunmar planted a claim on the unexplored marker. Held 40 turns from turn 20 on, it wins. Take it from them.');
  assert.equal(words(rival[0]).ja, '警告：ダンマールが未踏の印に旗を立てました。40ターン守るとダンマールの勝ちです（数え始めはターン 20）。奪いに行きましょう。');
  assert.match(words(told(none(20), held(21, 0, 21))[0]).en, /Hold it 40 turns\.$/);
  // the strip and the race count from there too
  for (const [T, left] of [[10, 50], [19, 41], [30, 30]]) { assert.equal(WV.turnsToWin(held(T, 3, 10), 3, 'exploration'), left, `turn ${T}`); assert.equal(GOAL.pathsOf(held(T, 3, 10), 3).find(p => p.path === 'exploration').left, left, `turn ${T}`); }
  // planted on turn 10, forty turns later it is not held yet: that is said on turn 60 (it was said on turn 50)
  const card = g => inLang('en', () => plain(GOAL.cardHtml(GOAL.cardModel(g), EN)));
  for (const T of [50, 59]) { assert.doesNotMatch(card(held(T, 0, 10)), /Marker held for 40 turns ✓|Not won yet/, `turn ${T}`); assert.deepEqual(told(held(T - 1, 0, 10), held(T, 0, 10)), []); }
  assert.match(card(held(60, 0, 10)), /Marker held for 40 turns ✓ .*Not won yet/);
  assert.deepEqual(told(held(59, 0, 10), held(60, 0, 10)).map(x => x.kind), ['held']);
  assert.equal(GOAL.reachTurnOf(held(60, 0, 10), 0, 'exploration'), base.posted + 60);
  // … and while its judgement is awaited, the turn after, the count stands at 40 ("held 41 / 40 turns" it said for one turn)
  for (const who of [0, 3]) for (const l of ['en', 'ja']) {
    const g = held(61, who, 10), said = inLang(l, () => plain(GOAL.cardHtml(GOAL.cardModel(g), l === 'ja' ? JA : EN)));
    assert.equal(g.exploration.held, 41, 'the premise: the world counts on'); assert.match(said, /40 ?\/ ?40/, l); assert.doesNotMatch(said, /41/, l);
    assert.deepEqual(WV.progressOf(g, who, 'exploration'), { held: 40, hold: 40 });
  }
});

test('the banner on the map when the player plants the marker says from which turn the hold counts, and nothing of it once it does', async () => {
  const banner = async (T, l) => {
    const w = await world(), shown = [];
    const fx = startExploreFx({ fx: { play: (n, a) => { if (n === 'banner') shown.push(a); return [{}]; }, shake: () => true }, on: () => () => {}, world: async () => w.live, every: 1e9, mode: () => 'full' });
    try {
      w.turns(T); await inLang(l, () => fx.poll(true));
      for (let k = 0; k < 3; k++) stand(w, w.live.goal().exploration.marker, 29_000, 5);
      w.turns(3);
      const was = lang(); setLang(l); try { await fx.poll(true); } finally { setLang(was); }
      const g = w.live.goal(); assert.equal(g.exploration.holder, 0, 'the premise: planted'); assert.equal(g.exploration.since - g.posted < 20, T < 20);
      return shown.map(a => `${a.title}: ${a.sub}`);
    } finally { fx.stop(); }
  };
  assert.deepEqual([await banner(3, 'en'), await banner(3, 'ja')], [['Marker planted: Hold it for 40 turns from turn 20 on'], ['未踏の印を立てた: ターン 20 から40ターン守り切れば勝利']]);
  assert.deepEqual([await banner(22, 'en'), await banner(22, 'ja')], [['Marker planted: Hold it for 40 turns'], ['未踏の印を立てた: 40ターン守り切れば勝利']]);
});

test('what a claim that was lost, or one at a past turn, had counted; and the turns a rival one castle short still needs: from the turn the count begins', async () => {
  const w = await world();
  w.turns(8);
  const g = w.live.goal(), P = g.posted;
  // planted on turn 10, lost on turn 30: it stood for 20 turns and counted 10
  g.turn = P + 32;
  Object.assign(g.exploration, { holder: 3, since: P + 30, held: 2, recent: [{ kind: 'planted', nation: 0, bell: P + 10 }, { kind: 'lost', nation: 0, by: 3, held: 20, bell: P + 30 }, { kind: 'planted', nation: 3, bell: P + 30 }] });
  assert.deepEqual(GOAL.lostOwnPath(g), { path: 'exploration', held: 10, hold: 40, bell: P + 30 });
  assert.deepEqual([15, 25].map(T => GOAL.markerAt(g.exploration, P + T)).map(x => [x.holder, x.held]), [[0, 0], [0, 5]]);
  // two of three castles, and no other way begun: "one more, then N turns" — none of them counts before turn 40
  const short = T => ({ ...g, turn: P + T, judgeNext: P + T, science: null, economy: null, exploration: null, diplomacy: null, progress: g.progress.map(x => (x.nation === 4 ? { ...x, captured: 2, capturedLong: 0, reachAt: null, castles: [0, 1].map(k => ({ p: k, q: 0, tile: 30, since: P + 5, from: P + 40, longAt: P + 60 })) } : x)) });
  assert.deepEqual([10, 40, 50].map(T => GOAL.raceModel(short(T)).rival).map(r => [r.nation, r.oneMore]), [[4, 50], [4, 20], [4, 20]]);
});

test('a castle and the marker, taken before they count: the strip and the race line know them from the capture on, as the card does', async () => {
  const w = await world();
  w.turns(5);
  for (let k = 0; k < 3; k++) { stand(w, w.live.goal().exploration.marker, 29_000, 5); stand(w, place(w, 4), 29_000, 5); }
  w.turns(5);
  const seen = () => { const g = w.live.goal(), rows = GOAL.warStripModel(g).rows, row = p => { const r = rows.find(x => x.path === p); return [r.v[0], r.lead]; }; return { T: at(g), card: GOAL.cardModel(g).captured, castles: row('territory'), marker: row('exploration'), you: GOAL.raceModel(g).you }; };
  const a = seen();
  assert.ok(a.T < 20 && w.live.goal().exploration.holder === 0, 'the premise: both held, neither counting');
  assert.deepEqual([a.card, a.castles, a.marker], [1, [1, 0], [0, 0]], '"Castles 1/3" (it said 0/3), "Marker 0/40", the player in front on both');
  assert.deepEqual([a.you.path, a.you.held, a.you.left], ['exploration', 0, 60 - a.T], 'not "nothing started yet"');
  w.turns(25 - a.T);
  const b = seen();
  assert.deepEqual([b.card, b.castles, b.marker], [1, [1, 0], [5, 0]]);
  assert.deepEqual([b.you.path, b.you.held, b.you.left], ['exploration', 5, 35]);
});

test('an AI that plays from outside is told from which turn a castle and the marker count, by the match server and in the open tab; and of no count of orders', async () => {
  const from = w => [w.territory.countsFrom, w.exploration.countsFrom], { live, port } = await createHeadlessMatch({ seed: 1, nation: 0 }), s = port.state('full');
  assert.deepEqual(from(s.paths), [40, 20]);
  assert.equal('quota' in s.you, false, 'the War counts none');
  assert.deepEqual(from(createSeatFacts({ live, K: kernel(), seat: 1 }).facts().ways), [40, 20]);
});

// ------------------------------------------------------------------ 2: no limit of orders

// (The world counts the SIGNED orders of the relay, and nothing is signed here: that more than 40 of them are taken in one war, and that
//  such a war goes on after a reload, is played in the browser — demo/war-next-check.mjs.)
test('the demo counts no orders: neither the War nor its classic page; the stand-in of the real world still has its 38', async () => {
  const { wallet } = await W.viewer({ keyless: true });
  const get = async (live, path) => (await live.relay('GET', path, null)).body, me = live => live.herald(`/h/me/${wallet}`, new URL(`http://demo.test/h/me/${wallet}`)).body;
  const empty = x => W.viewer({ keyless: true }).then(viewer => createLive({ viewer, ...warWorldOptions({ seed: 1, wall: () => 1_000_000 }), ...x }));
  const classic = { war: false, pacts: null };
  for (const [what, x] of [['the War', {}], ['the classic page', { ...classic, quota: false }]]) {
    const { live } = await world(x);
    assert.equal(live.summary().me.quota, null, what);
    for (const l of [live, await empty(x)]) {   // (before the first village, too: the page reads its record then already)
      assert.ok(!('quota' in me(l)), `${what}: no count in the player's own record`);
      assert.ok(!('left' in await get(l, '/gw/f/quota')) && !('left' in (await get(l, '/gw/f/relay')).quota), `${what}: none in what the relay says`);
    }
  }
  const { live } = await world(classic);
  assert.deepEqual([live.summary().me.quota, (await get(live, '/gw/f/quota')).left, (await get(live, '/gw/f/relay')).quota.left, me(live).quota.left], [38, 38, 38, 38]);
  // the refusal asks the count alone, and there is none in the demo; the page's own world is made without it, and its stand-in of the relay names none
  const sent = src('../screens/liveworld.mjs'), boot = src('../demo/src/boot.mjs');
  assert.match(sent, /const QUOTA = quota && !WAR;/);
  assert.equal(sent.match(/no\('QuotaExceeded'\)/g).length, 1);
  assert.match(sent, /if \(st\.quota\?\.left < 1\) return refuse\(\{ \.\.\.no\('QuotaExceeded'\)/);
  assert.match(boot, /const live = createLive\(\{[^\n]*, quota: false, [^\n]*\}\);/);
  assert.match(boot, /const quota = \{ lamportsLeft: '400000000' \};/);
});

test('no words of a limit in the demo: the advice, the next step and the notices know none; a refusal of the real world keeps its own', async () => {
  const w = await world();
  w.turns(46);
  const g = w.live.goal(), advice = w.live.advice(adviceOf), steps = nextSteps(g, { joined: true, name, advice });
  assert.ok(!('sends' in advice) && !('none' in advice), JSON.stringify(Object.keys(advice)));
  assert.ok(steps.length > 0 && steps.every(s => s.id !== 'wait:orders'), JSON.stringify(steps.map(s => s.id)));
  const demo = ['goalhud', 'goalwords-late', 'nextbtn', 'demoadvice', 'boot'].map(f => src(`../demo/src/${f}.mjs`)).join('\n');
  assert.doesNotMatch(demo, /left to send|送れる操作|wait:orders|orders are used up|もう増えません/);
  assert.equal(inLang('en', () => failureText({ code: 'QuotaExceeded' })), 'You have used up the actions you can send today. You can send more when the game day rolls over.');
});

// ------------------------------------------------------------------ 4: "cannot win this way" is true

/** Every turn of a war nobody plays in: its records, and the result. */
const wars = new Map();
async function idle(seed, nation) {
  const id = `${seed}:${nation}`;
  if (!wars.has(id)) { const w = await world({ seed, nation }), out = [w.live.goal()]; while (!out.at(-1).result) { w.turns(1); out.push(w.live.goal()); } wars.set(id, out); }
  return wars.get(id);
}
const PATHS = ['territory', 'exploration', 'diplomacy'];

test('no nation wins by a way it was out of reach by, neither before the war\'s last turn nor in the ranking then', async () => {
  let said = 0;
  for (const [seed, nation] of [[2, 0], [5, 0], [9, 3], [17, 0]]) {
    const war = await idle(seed, nation), { result } = war.at(-1);
    for (const g of war) for (let n = 0; n < 6; n++) for (const path of PATHS) if (outOfReach(g, n, path)) {
      said++;
      assert.ok(!(result.paths ?? []).some(p => p.path === path && p.nations.includes(n)), `seed ${seed}, turn ${at(g)}: ${NAMES[n]} was out by ${path} and won by it`);
    }
  }
  assert.ok(said > 100, `the premise: it is said (${said})`);
});

test('the marker that won after "cannot win": the page says that it may win in the final ranking, and "cannot win" of nobody who can', async () => {
  GOAL.takeLateWords(lateWords); setTurnTerms(true); setWarLeft(() => 999); globalThis.__wyllsWarFx = { out: outOfReach };
  try {
    // seed 17, Aster: Dunmar's hold is longer than the war, and it is first on time by it (the case of two of 36 matches)
    const war = await idle(17, 0), end = war.at(-1), DU = 3;
    assert.deepEqual([end.result.timeout, end.result.nations, end.result.paths.map(p => p.path)], [true, [DU], ['exploration']], 'the premise');
    let open = 0;
    for (const [i, g] of war.entries()) {
      if (g.result) break;
      const row = WV.threatRows(g).find(r => r.path === 'exploration' && r.nation === DU);
      if (row?.late) { open++; assert.equal(row.out, false, `turn ${at(g)}`); if (row.level === 'check') assert.equal(plain(stripBadge(row, { name, l: 'en' })).replace(/ /g, ''), `‼Dunmar${row.prog ? plain(WV.WAR_TEXT.en.prog(row.prog)).replace(/ /g, '') : ''}·maywininthefinalranking`); }
      for (const a of i ? GOAL.goalAlerts(war[i - 1], g) : []) if (a.nation === DU && (a.kind === 'expRival' || a.kind === 'expHalf')) { const said = words(a); assert.doesNotMatch(said.en + said.ja, /cannot win|勝てません/, `turn ${at(g)}`); if (GOAL.lateWin(a)) assert.match(said.en, /; if nobody wins first, the nation furthest along then wins\./); }
    }
    assert.ok(open > 0, 'the premise: its count was longer than the war');
  } finally { setTurnTerms(false); setWarLeft(null); delete globalThis.__wyllsWarFx; }
});

test('the card gets the calculation from the War\'s visuals and says what it answers; without them it says no more than "may win in the final ranking"', async () => {
  // the page: what the War's visuals leave for the card when they start (every node of this page answers anything)
  const any = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : any), set: () => true, apply: () => any });
  const page = new Proxy({}, { get: (t, k) => (k === 'getElementById' ? () => null : any) }), fx = startWarVisuals(page, { world: () => null, lang: () => 'en', factionName: name });
  try { assert.equal(globalThis.__wyllsWarFx, fx); assert.equal(fx.out, outOfReach); } finally { fx.stop(); delete globalThis.__wyllsWarFx; }
  // … and the card and its notices with it: in this war rivals hold three castles, or the marker, too late, first while the ranking may still name them, then out of reach
  GOAL.takeLateWords(lateWords); setTurnTerms(true); setWarLeft(() => 999);
  const war = await idle(5, 0), seen = { row: { out: 0, open: 0 }, told: { out: 0, open: 0 } };
  const asked = (g, fn) => { globalThis.__wyllsWarFx = { out: outOfReach }; try { return fn(g); } finally { delete globalThis.__wyllsWarFx; } };
  for (const [i, g] of war.entries()) {
    if (g.result) break;
    const rows = asked(g, GOAL.cardModel).rivals, bare = GOAL.cardModel(g).rivals;
    for (const [k, r] of rows.entries()) {
      assert.equal(r.out === true, outOfReach(g, r.nation, 'territory'), `turn ${at(g)}`); assert.equal(bare[k].out, undefined);
      if (r.captured < g.need || !GOAL.cardPastWar(g, r.left)) continue;
      const line = m => inLang('en', () => plain(GOAL.cardHtml(m, GOAL.TEXT.en))), said = [line(asked(g, GOAL.cardModel)), line(GOAL.cardModel(g))];
      assert.ok(said[0].includes(`Rival ${NAMES[r.nation]}: ${r.captured}/${g.need} — ${r.out ? 'cannot win this way' : 'may win in the final ranking'}`), said[0]);
      assert.ok(said[1].includes(`Rival ${NAMES[r.nation]}: ${r.captured}/${g.need} — may win in the final ranking`), said[1]);
      seen.row[r.out ? 'out' : 'open']++;
    }
    for (const a of i ? asked(g, x => GOAL.goalAlerts(war[i - 1], x)) : []) if (GOAL.lateWin(a)) {
      assert.equal(a.out === true, outOfReach(g, a.nation, a.kind === 'full' ? 'territory' : /^sci/.test(a.kind) ? 'science' : 'exploration'), a.key);
      assert.equal(/cannot win this way/.test(words(a).en), a.out === true, words(a).en); assert.equal(/この道では勝てません/.test(words(a).ja), a.out === true, words(a).ja);
      seen.told[a.out ? 'out' : 'open']++;
    }
  }
  assert.ok([...Object.values(seen.row), ...Object.values(seen.told)].every(k => k > 0), `the premise: ${JSON.stringify(seen)}`);
});

test('the most a way can still give: a castle not judged yet counts from its arrival, a hold from the turn it counts from, no council after the last', () => {
  const base = { posted: 100, turn: 156, judgeNext: 154, need: 3, war: { rules: { matchBells: 75 } }, rules: { holdBells: 20, countFrom: 40 }, progress: [], castles: [] };
  const x = { start: 100, rules: { holdBells: 40, countFrom: 20 }, holder: null, since: null };
  // turn 156: a castle taken NOW is held 19 turns by the end; one whose arrival on turn 154 is not judged yet, 21
  assert.equal(mostAtEnd(base, 1, 'territory'), 1);
  assert.equal(mostAtEnd({ ...base, judgeNext: 156 }, 1, 'territory'), 0.5);
  assert.equal(mostAtEnd({ ...base, judgeNext: 156, progress: [{ nation: 1, castles: [{ longAt: 170 }, { longAt: 175 }, { longAt: 176 }] }] }, 1, 'territory'), 2.5 / 3);
  assert.equal(mostAtEnd({ ...base, turn: 110, judgeNext: 110 }, 1, 'territory'), 1, 'before turn 40 everything is open');
  assert.equal(mostAtEnd({ ...base, turn: 110, judgeNext: 110, rules: { holdBells: 20, countFrom: 60 } }, 1, 'territory'), 0.5, 'with castles that count from turn 60 none could be held 20 turns by turn 75');
  assert.equal(mostAtEnd({ ...base, exploration: x }, 1, 'exploration'), 21 / 40);
  assert.equal(mostAtEnd({ ...base, exploration: { ...x, holder: 1, since: 150 } }, 1, 'exploration'), 25 / 40);
  assert.equal(mostAtEnd({ ...base, exploration: { ...x, holder: 1, since: 105 } }, 1, 'exploration'), 1);
  const d = { start: 100, rules: { firstSession: 25, sessionEvery: 20, needStreak: 2 }, nextSession: 185, sessions: [{ bell: 165 }], streak: { nation: 1, count: 1 } };
  assert.deepEqual([1, 2].map(n => mostAtEnd({ ...base, turn: 168, judgeNext: 168, diplomacy: d }, n, 'diplomacy')), [0.5, 0]);
  assert.equal(mostAtEnd({ ...base, diplomacy: { ...d, sessions: [{ bell: 145 }] } }, 2, 'diplomacy'), 1, 'the last council is not judged yet');
  assert.equal(mostAtEnd({ ...base, diplomacy: { ...d, nextSession: 165 } }, 2, 'diplomacy'), 1);
  // two of three techs are for certain: who can have no more than half is out; who can come level is not (land decides then)
  const tech = { ...base, judgeNext: 156, paths: ['territory', 'science'], science: { known: [2, 0, 0, 0, 0, 0], rules: { need: 3 } } }, one = { ...tech, progress: [{ nation: 1, captured: 1, capturedLong: 1, castles: [{ longAt: 170 }] }] };
  assert.deepEqual([mostAtEnd(tech, 1, 'territory'), mostAtEnd(one, 1, 'territory')], [0.5, 2 / 3]);
  assert.deepEqual([outOfReach(tech, 1, 'territory'), outOfReach(one, 1, 'territory')], [true, false]);
});
