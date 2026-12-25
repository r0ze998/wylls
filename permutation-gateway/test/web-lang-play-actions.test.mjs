// The play screen's build, training and march text in English (first written in 6cf044cf4 and
// 04b0eb43f, brought to main by launch lane 9). Each fixed entry is checked through the real L`` lookup
// with values, the way its screen calls it, and the Japanese key is checked to be still in that screen's source
// (so a changed callsite fails here instead of leaving a dead entry):
//  - s1.mjs NoHostHere / NoFighterHere: 着いて落ち着いた is a host standing on the tile, never "settled" (banned);
//  - host.mjs PENDING_TEXT 5: 決着のあと is after the turn is resolved, not "after the clash" (there may be none);
//  - holding.mjs promotionRow: 建設 N つ is how many builds the tier runs at once, not "{2} under way", and
//    村のまわり N マス is the village's land N tiles out from it.
// Pure: it imports lang.mjs and reads source text only.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { L, EN, setLang } from '../../permutation-server/web/lang.mjs';

afterEach(() => setLang('ja'));

const src = rel => readFileSync(new URL(`../../permutation-server/web/frontier/${rel}`, import.meta.url), 'utf8');
const en = fn => { setLang('en'); return fn(); };

test('the siege and structure blocks say the host is standing on the tile', () => {
  const s1 = src('screens/s1.mjs');
  assert.ok(s1.includes('このマスに、着いて落ち着いたあなたの軍勢がいません（進軍で送り、次のターンを待ってください）'));
  assert.ok(s1.includes('この村のマスに、着いて落ち着いたあなたの戦う軍勢（斥候以外）がいません。進軍で送り、守りに勝ってから包囲を宣言します'));
  assert.equal(en(() => L`このマスに、着いて落ち着いたあなたの軍勢がいません（進軍で送り、次のターンを待ってください）`),
    'No host of yours has arrived and is standing on this tile (march one here and wait for the next turn)');
  assert.equal(en(() => L`この村のマスに、着いて落ち着いたあなたの戦う軍勢（斥候以外）がいません。進軍で送り、守りに勝ってから包囲を宣言します`),
    'No fighting host of yours (not a scout) has arrived and is standing on this village\'s tile. March one here, win against its defence, then declare the siege');
});

test('a dissolving host returns after the turn is resolved', () => {
  assert.ok(src('screens/host.mjs').includes('解散待ち（決着のあと控えに戻る）'));
  assert.equal(en(() => L`解散待ち（決着のあと控えに戻る）`), 'Dissolving (back to the reserve after the turn is resolved)');
});

test('the promotion row names build slots and the village\'s land, with plurals', () => {
  assert.ok(src('screens/holding.mjs').includes('L`産出 +${p.gives.prodPct[1]}% · 蔵 ${fmtNum(p.gives.cap[1])} · 建設 ${p.gives.slots[1]} つ · 村のまわり ${p.gives.radius[1]} マス`'));
  const row = (pct, cap, slots, radius) => L`産出 +${pct}% · 蔵 ${cap} · 建設 ${slots} つ · 村のまわり ${radius} マス`;
  assert.equal(en(() => row(10, '1,200', 2, 3)), 'Production +10% · stores 1,200 · 2 builds at once · village land 3 tiles out');
  assert.equal(en(() => row(5, '800', 1, 1)), 'Production +5% · stores 800 · 1 build at once · village land 1 tile out');
  setLang('ja');
  assert.equal(row(10, '1,200', 2, 3), '産出 +10% · 蔵 1,200 · 建設 2 つ · 村のまわり 3 マス');
});

test('no English for 着いて落ち着いた says "settled", and 決着のあと never becomes "after the clash"', () => {
  const bad = [];
  for (const [ja, e] of Object.entries(EN)) {
    if (typeof e !== 'string') continue;
    if (/落ち着/.test(ja) && /\bsettle[ds]?\b/i.test(e)) bad.push(`${ja} → ${e}`);
    if (/決着のあと/.test(ja) && !/衝突|戦/.test(ja) && /after the clash/i.test(e)) bad.push(`${ja} → ${e}`);
  }
  assert.deepEqual(bad, []);
});

// A structure's or caravan's cost whose amount is 未確定 (statusview.mjs costView 'unsettled', s1.mjs
// the stores left free) is "undecided" — the play screen never says "settle", and the ban's \bsettle misses "unsettled".
test('an undecided cost is "undecided", never "unsettled"', () => {
  assert.ok(src('hud/statusview.mjs').includes('L`未確定（額はまだ決まっていません）` : L`未確定：最大 ${amt}`'));
  assert.ok(src('screens/s1.mjs').includes('L`使える量（未確定の費用を最大で引いた見込み）：${'));
  assert.equal(en(() => L`未確定（額はまだ決まっていません）`), 'Undecided (the amount is not fixed yet)');
  assert.equal(en(() => L`未確定：最大 ${'40 wood'}`), 'Undecided: at most 40 wood');
  assert.equal(en(() => L`使える量（未確定の費用を最大で引いた見込み）：${'120 food'}`), 'Usable (with undecided costs taken at their most, an estimate): 120 food');
  const bad = Object.entries(EN).filter(([, e]) => typeof e === 'string' && /unsettled/i.test(e));
  assert.deepEqual(bad, []);
});

// orderparts.mjs whyText('WallsBusy') (rulebook.mjs wallItemsBusy: both wall-work places are
// waiting). The English ended in a fragment ("Once an earlier one is finished…") that never said what then becomes
// possible; the Japanese says the next work can be ordered after that.
test('the walls block says when another work on the walls can be ordered', () => {
  assert.ok(src('hud/orderparts.mjs').includes("case 'WallsBusy': return L`城壁の工事は 2 つ先までです。前の工事が仕上がり、そのターンが決着してからです`;"));
  assert.equal(en(() => L`城壁の工事は 2 つ先までです。前の工事が仕上がり、そのターンが決着してからです`),
    'At most two works on the walls can wait at once. Another can be ordered once an earlier one is finished and its turn is resolved.');
});

// 守備兵 N and the turns to take a border tile: one of a thing is singular, and a keep whose garrison nobody has read
// (keephand.mjs hands over "—") is "unknown", never "— defenders".
test('counts of one are singular, and an unread garrison is unknown', () => {
  assert.equal(en(() => L`守備兵 ${1}`), '1 defender');
  assert.equal(en(() => L`守備兵 ${40}`), '40 defenders');
  assert.equal(en(() => L`${'P'}の砦へ進軍：${'Q'}が保持、守備兵 ${'—'}、到着はターン ${9}`), 'March on the keep of P: held by Q, defenders unknown, arrival on turn 9');
  assert.equal(en(() => L`${'P'}の砦へ進軍：${'Q'}が保持、守備兵 ${1}、到着はターン ${9}`), 'March on the keep of P: held by Q, 1 defender, arrival on turn 9');
  assert.equal(en(() => L`${'P'}の砦 · あなたの国が保持 · 記録の守備兵 ${1}`), 'Keep of P · held by your nation · 1 recorded defender');
  assert.equal(en(() => L`${'P'}の砦 · 記録の守備兵 ${1} · マスを ${36} ターン保てば州を奪取`), 'Keep of P · 1 recorded defender · hold its tile for 36 turns to take the province');
  assert.equal(en(() => L`国境に触れています：向かいの国には${1}ターンで取られます`), 'Touches the border: the neighbour can take it in 1 turn');
});
