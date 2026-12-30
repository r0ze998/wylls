// demo-design-batch (owner r0ze 2026-11-29 15:03, "all as recommended"): the walletless demo's goal UI.
//   Q-LP32-3 "both"   warnings (a notice in the page's feed AND the goal card's flash) when a rival holds 2/3 or 3/3 of
//                     the castles it needs, and when a castle the player's nation holds is attacked or lost;
//   Q-FL33-2 "yes"    a host pushed off its tile is told with the rest that went home;
//   Q-LP33-1 a+b      "March here" on the player's own nation's castle a rival holds, and on the castles the player holds
//                     (reinforce); the own castle's row says "held by rival X (counts for X)";
//   Q-LP33-2          the march card's nearby destinations list the flag castles above the camps from the castle step on.
// Keyless: the world is driven by its own test hooks (createLive testPlay), nothing is signed.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import * as G from '../screens/demogoal.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { decode } from '../../permutation-server/web/frontier/fcodec.mjs';
import { fromBase64 } from '../../permutation-server/web/sdk/bytes.mjs';
import { battleScene } from '../../permutation-server/web/frontier/people/battle.mjs';
import { ownClashText } from '../../permutation-server/web/frontier/map/ownclash.mjs';
import { tileWhat, tileName } from '../../permutation-server/web/frontier/hud/place.mjs';
import { castleDestinations, castlesFirst, demoCastles } from '../../permutation-server/web/frontier/onboarding.mjs';
import { marchCastles } from '../demo/src/phonelayout.mjs';
import { cardModel, castleRows, goalAlerts, alertNotice, alertsNotice, castleClashTiles, TEXT } from '../demo/src/goalhud.mjs';
import EN from '../../permutation-server/web/lang/en-frontier-play.mjs';

afterEach(() => setLang('ja'));
const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const SEASON = /season|シーズン/i;

// a goal record as liveworld.mjs goalRecord makes it, from castles `[{nation, holder, since}]` (one per nation)
function record({ castles, turn = 100, posted = 40, player = 0, result = null }) {
  const cs = castles.map((c, i) => ({ nation: c.nation ?? i, p: i, q: 1, tile: 7, holder: c.holder, since: c.since ?? 95 }));
  const rules = G.DEMO_GOAL;
  const progress = G.progressOf({ castles: cs.map(c => ({ ...c, holder: c.holder ?? 255 })), bell: turn, postedBell: posted, rules });
  return { v: 1, kind: 'demo-goal', rules: { ...rules }, need: 3, turn, turnSecs: 12, posted, player, castles: cs, progress, nextWave: turn + 4, waveTroops: 200, late: false, leader: (player + 2) % 6, result };
}
const own = (h = {}) => [0, 1, 2, 3, 4, 5].map(n => ({ nation: n, holder: h[n] === undefined ? n : h[n], since: 95 }));

test('Q-LP33-1 the own castle a rival holds counts for it, with its timer and "March here"; held castles offer reinforcing (EN + JA)', () => {
  // player Aster (0); Cinder (2) holds Aster's castle; Aster holds Borealis's (1)
  const g = record({ castles: own({ 0: 2, 1: 0 }) });
  for (const l of ['en', 'ja']) {
    setLang(l);
    const t = TEXT[l], m = cardModel(g), rows = castleRows(m, t, true, new Map(), 0);
    const li = n => rows.split('<li').find(x => x.includes(`data-castle="${n}"`));
    assert.match(li(0), new RegExp(t.heldRival(l === 'en' ? 'Cinder' : 'シンダー').replace(/[()]/g, '\\$&')), `${l}: own castle held by the rival says it counts for it`);
    assert.doesNotMatch(li(0), new RegExp(t.own.replace(/[()]/g, '\\$&')), 'no longer "does not count"');
    assert.match(li(0), /\d+\/20/, 'the rival\'s hold timer on it');
    assert.match(li(0), /data-act="dest-quick"/, '(a) March here on it');
    assert.match(li(1), /data-dg-reinforce="1"/, '(b) March here on a castle the player holds: reinforce');
    assert.match(li(3), /data-act="dest-quick"/, 'a rival\'s own castle');
    for (const n of [0, 1, 2, 3, 4, 5]) assert.match(li(n), /dest-quick/, `castle ${n} has March here while composing`);
    assert.doesNotMatch(castleRows(m, t, false, new Map(), 0), /dest-quick/, 'no March here while nothing is composed');
    assert.doesNotMatch(rows, SEASON);
  }
  // the own castle held by the player's own nation: as before
  setLang('en');
  const r2 = castleRows(cardModel(record({ castles: own() })), TEXT.en, true, new Map(), 0);
  const li0 = r2.split('<li').find(x => x.includes('data-castle="0"'));
  assert.ok(li0.includes(TEXT.en.own.replace(/'/g, '&#39;')) || li0.includes(TEXT.en.own), li0);
  assert.match(li0, /data-dg-reinforce="1"/, 'the own castle the player\'s nation holds can be reinforced');
});

test('Q-LP32-3 warnings: a rival at 2/3 and 3/3, a castle lost, the own castle taken; nothing on a reload or after the result', () => {
  const a = record({ castles: own({ 1: 0 }) });                       // Aster holds Borealis's castle
  const b = record({ castles: own({ 1: 0, 3: 2, 4: 2 }), turn: 101 }); // Cinder takes Dunmar's and Ember's: 2/3
  let w = goalAlerts(a, b);
  assert.deepEqual(w.map(x => [x.kind, x.nation, x.k, x.need]), [['near', 2, 2, 3]]);
  const c = record({ castles: own({ 0: 2, 1: 2, 3: 2, 4: 2 }), turn: 102 }); // Cinder takes Aster's own and Borealis's (from Aster)
  w = goalAlerts(b, c);
  assert.deepEqual(w.map(x => x.kind).sort(), ['full', 'lost', 'lostOwn']);
  const full = w.find(x => x.kind === 'full');
  assert.equal(full.left, c.progress[2].reachAt - c.turn, 'wins in N turns: the rival\'s reachAt');
  assert.equal(w.find(x => x.kind === 'lost').castle.nation, 1);
  assert.equal(w.find(x => x.kind === 'lostOwn').holder, 2);
  assert.deepEqual(goalAlerts(null, c), [], 'the first record of a page (a reload) tells nothing old');
  assert.deepEqual(goalAlerts(b, { ...c, result: { state: 'lost', bell: 102, nations: [2] } }), [], 'after the result: none');
  assert.deepEqual(goalAlerts(c, c), [], 'no change: none');
  assert.deepEqual(goalAlerts({ ...b, posted: 10 }, c), [], 'another game (Play again): none');
  // attacked: only a castle the player's nation still holds
  const att = goalAlerts(a, a, [{ p: 1, q: 1, tile: 7, bell: 99 }, { p: 3, q: 1, tile: 7, bell: 99 }]);
  assert.deepEqual(att.map(x => [x.kind, x.castle.nation]), [['attacked', 1]]);
  // the notices: kind 'goal', the castle's place, both languages, never "season"
  for (const x of [...goalAlerts(a, b), ...goalAlerts(b, c), ...att]) {
    setLang('en');
    const n = alertNotice(x);
    assert.equal(n.kind, 'goal'); assert.ok(n.id.startsWith('dg:'));
    assert.ok(n.words.en && n.words.ja && n.words.en !== n.words.ja);
    assert.doesNotMatch(n.words.en + n.words.ja, SEASON);
    if (x.castle) assert.deepEqual([n.p, n.q, n.tile], [x.castle.p, x.castle.q, x.castle.tile]);
  }
  setLang('en');
  assert.match(alertNotice(full).words.en, /Cinder holds 3 of 3 flag castles and wins in \d+ turns/);
  assert.match(alertNotice(w.find(x => x.kind === 'lostOwn')).words.en, /your nation's castle .*counts for Cinder/);
  assert.match(alertNotice(goalAlerts(a, b)[0]).words.ja, /警告：シンダーが.*3つのうち2つ/);
  // (verify-pr346) a phone shows one notice: a warning leads (before the turn's card), and the warnings of one look are
  // one notice, the most urgent first — the own nation's castle taken was hidden under a rival's 2/3 of the same turn
  assert.equal(alertNotice(full).lead, true);
  const two = [goalAlerts(a, b)[0], w.find(x => x.kind === 'lostOwn')];
  const one = alertsNotice(two);
  assert.equal(one.lead, true); assert.equal(one.kind, 'goal'); assert.ok(one.id.startsWith('dg:lost:'), one.id); assert.equal(one.demoGoal.split('+')[0], 'lostOwn');
  assert.match(one.words.en, /your nation's castle .*counts for Cinder.* Warning: Cinder now holds 2/);
  assert.match(one.words.ja, /自分の国の城.*警告：シンダーが/);
  assert.deepEqual(alertsNotice([two[0]]), alertNotice(two[0]));
});

// the demo's world, an idle player of Cinder (2): the leader takes castles; every turn's record goes through goalAlerts
let made = null;
async function played(turns = 170) {
  if (made) return made;
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true, travelers: true, camps: true, goal: true, turn: 12, delay: 3, landMs: 400, wall: () => real });
  live.seen(); real += 4_000; live.clock();
  assert.equal(live.testPlay.join(2).ok, true);
  real += 6_000;
  const alerts = [];
  let prev = null;
  for (let i = 0; i < turns; i++) {
    real += 12_000; live.clock();
    const g = live.goal();
    alerts.push(...goalAlerts(prev, g));
    prev = g;
    if (g.result) break;
  }
  return (made = { live, alerts, g: prev });
}

test('Q-LP32-3 in the demo\'s own world: an idle player is warned of the rival\'s 2/3 and 3/3 before the loss', async () => {
  const { alerts, g } = await played();
  assert.equal(g.result?.state, 'lost', 'an idle player loses');
  const near = alerts.filter(a => a.kind === 'near'), full = alerts.filter(a => a.kind === 'full');
  assert.ok(near.length >= 1, `near ${near.length}`);
  assert.ok(full.length >= 1, `full ${full.length}`);
  const winner = g.result.nations[0];
  const last = full.filter(a => a.nation === winner).at(-1);
  assert.ok(last, 'the winner was told at 3/3');
  assert.ok(g.result.bell - last.bell >= 1, `told ${g.result.bell - last.bell} turns before the result`);
  assert.equal(last.left, g.result.bell - last.bell, 'the warning\'s "wins in N turns" was right');
  // the player's own nation's castle (Cinder's) was held by its own nation; when a rival took it, it was told
  const ownTaken = alerts.filter(a => a.kind === 'lostOwn');
  for (const a of ownTaken) assert.equal(a.castle.nation, 2);
});

test('Q-LP32-3 attacked: the clash scene\'s tile where two nations met is the castle\'s (real records)', async () => {
  const { live } = await played();
  const castles = live.goal().castles;
  let found = 0;
  for (const r of live.records(-1)) {
    const f = r.fields ?? {};
    if (f.outcome_digest === undefined || !(Number(f.engagements) > 0)) continue;
    const c = castles.find(k => k.p === Number(f.p) && k.q === Number(f.q));
    if (!c) continue;
    const rep = live.herald(`/h/clash/${f.p},${f.q}/${f.bell}`, new URL(`http://x/h/clash/${f.p},${f.q}/${f.bell}`))?.body;
    const scene = battleScene({ p: Number(f.p), q: Number(f.q), bell: Number(f.bell), inputs: decode('ClashInputs', fromBase64(rep.inputs_b64)), before: decode('Province', fromBase64(rep.province_before_b64)), after: null });
    if (castleClashTiles(scene).includes(c.tile)) found++;
  }
  assert.ok(found >= 2, `${found} castle clashes found in the records`);
  assert.deepEqual(castleClashTiles({ tiles: [{ idx: 3, attackers: [{ faction: 1 }], defenders: [{ faction: 1 }] }, { idx: 4, attackers: [{ faction: 1 }], defenders: [{ faction: 2 }] }] }), [4], 'one nation alone is no attack');
});

test('Q-FL33-2 a host pushed off its tile: "the other N went home" (EN + JA); a host that stays as before', () => {
  const part = fate => ({ me: [{ id: 'h', kind: 'resident', faction: 0, before: 142, after: 112, fate }], foes: [{ faction: 2, before: 400, after: 380 }], keep: null });
  for (const l of ['en', 'ja']) {
    setLang(l);
    const t = ownClashText({}, { p: 0, q: 1, bell: 113 }, part('Retreated'));
    assert.match(t, l === 'en' ? /30 troops lost\)\. It was pushed off the tile, and the other 112 went home/ : /30 兵を失いました）。軍勢はマスから押し出され、残りの 112 兵は村へ戻りました/, t);
    // (verify-pr346: Withdrew = fell back to an adjacent friendly hex of the province, not home — rules clash.rs)
    assert.doesNotMatch(ownClashText({}, { p: 0, q: 1, bell: 113 }, part('Withdrew')), /went home|村へ戻りました|残りの 112 兵/);
    const stays = ownClashText({}, { p: 0, q: 1, bell: 113 }, part('Stays'));
    assert.doesNotMatch(stays, /went home|村へ戻りました/);
    assert.match(stays, l === 'en' ? /30 troops lost\)$/ : /30 兵を失いました）$/);
    assert.doesNotMatch(t, SEASON);
  }
  assert.ok(EN['{0}で、あなたの軍勢が戦いました（ターン {1}・{2} 兵を失いました）。軍勢はマスから押し出され、残りの {3} 兵は村へ戻りました']);
});

test('Q-LP33-2 castles in the march card: the castles not held, the own one a rival holds; above the camps from the castle step', () => {
  const castles = [0, 1, 2, 3, 4, 5].map(n => ({ nation: n, p: n, q: 1, tile: 7, holder: n }));
  castles[0].holder = 2; castles[1].holder = 0; castles[4].holder = null;
  const FS = { sample: { demo: true, goal: { kind: 'flag-castles', holdBells: 20, need: 3, castles } }, citizen: { faction: 0 } };
  // (demo-phone-layout2, owner r0ze 2026-11-30 Q-LP37-5 c: the one the player holds too, marked to reinforce)
  assert.deepEqual(castleDestinations(FS).map(d => [d.kind, d.nation, !!d.reinforce]), [['castle', 0, false], ['castle', 1, true], ['castle', 2, false], ['castle', 3, false], ['castle', 4, false], ['castle', 5, false]], 'the own one a rival holds, yes; the one the player holds, to reinforce');
  assert.deepEqual(castleDestinations({ ...FS, citizen: null }), []);
  assert.deepEqual(castleDestinations({ sample: { demo: false, goal: FS.sample.goal }, citizen: { faction: 0 } }), [], 'not outside the demo');
  assert.equal(castlesFirst({ ...FS, ui: { dismissed: ['onboarding'] } }), true, 'the guide put away: castles first');
  assert.equal(castlesFirst({ sample: {} }), false, 'no castles: no change');
  assert.ok(demoCastles(FS));
  // the castle's name, not its terrain (loop-play33 BREAK-7)
  for (const l of ['en', 'ja']) {
    setLang(l);
    assert.equal(tileName(FS, 3, 1, 7), l === 'en' ? "Dunmar's castle" : 'ダンマールの城');
    assert.equal(tileWhat(FS, 3, 1, 7).kind, 'castle');
    assert.notEqual(tileWhat(FS, 3, 1, 8).kind, 'castle');
  }
  // the order: castles first from the castle step on, after the camps before it; a flag icon
  const c = src('../../permutation-server/web/frontier/controller.mjs');
  assert.match(c, /c\.quick = castlesFirst\(FS\) \? \[\.\.\.cs, \.\.\.c\.quick\] : \[\.\.\.c\.quick, \.\.\.cs\]/);
  assert.match(c, /castleDestinations\(FS\)\.filter\(d => campInBounds\(from, d\)\)/);
  assert.match(src('../../permutation-server/web/frontier/hud/marchcard.mjs'), /q\.kind === 'castle' \? 'flag'/);
  assert.match(src('../../permutation-server/web/frontier/onboarding.mjs'), /st\.current === 'castle' \|\| st\.current === 'done'/);
});

test('Q-LP32-3 the card flashes and the warnings go to the page\'s feed (source pins: goalhud.mjs, page-app.mjs)', () => {
  const s = src('../demo/src/goalhud.mjs');
  // (fix-loop35, loop-play35 BREAK-1: warnings are one notice and flash; a capture is its own notice and does not)
  // (lp44-display, Q-LP44-3 (a): the warnings carry what the player can answer with now, `can`)
  assert.match(s, /const notes = \[\.\.\.took\.map\(a => alertNotice\(a\)\), \.\.\.\(warns\.length \? \[alertsNotice\(warns, can\)\] : \[\]\)\];/);
  assert.match(s, /FS\.feed = pushFeed\(FS\.feed \?\? \[\], notes\)/);
  assert.match(s, /if \(warns\.length\) flashUntil = Date\.now\(\) \+ FLASH_MS;/);
  assert.match(s, /card\.classList\.toggle\('dg-flash', Date\.now\(\) < flashUntil\)/);
  assert.match(s, /#demo-goal\.dg-flash\{animation:dg-flash/);
  assert.match(s, /prefers-reduced-motion:reduce/);
  assert.match(src('../demo/src/page-app.mjs'), /startGoalHud\(document, \{ FS: fstate\.FS, invalidate: fstate\.invalidate \}\)/);
  for (const l of ['en', 'ja']) assert.doesNotMatch(Object.values(TEXT[l]).map(v => (typeof v === 'function' ? v('X', 2, 3, 4) : v)).join(' '), SEASON);
});

test('Q-LP32-2 "flavour": the trade panel says the trades are small and promise no army (EN + JA)', async () => {
  const { TEXT: TT } = await import('../demo/src/travelhud.mjs');
  assert.match(TT.en.scale, /Small trades.*will not grow an army/);
  assert.match(TT.ja.scale, /小さな取り引き.*軍勢を大きくするほどの量はありません/);
  assert.match(src('../demo/src/travelhud.mjs'), /<p class="dt-muted" data-dt-scale="1">\$\{esc\(t\.scale\)\}<\/p>/);
  assert.doesNotMatch(TT.en.scale + TT.ja.scale, SEASON);
});

test('Q-LP33-1 on a phone too (#345 Q-LPP-2 b): the March card\'s castle list has every castle the player does not hold', () => {
  assert.match(src('../demo/src/phonelayout.mjs'), /st\.castles = marchCastles\(g\);/);
  // (besides them only the player's own flag castle, while it is held: web-frontier-demo-phone-layout2.test.mjs)
  for (const player of [0, 2, 4]) { const g = { player, castles: [2, 0, 2, 3, 4, 0].map((holder, nation) => ({ nation, holder, p: nation, q: 0, tile: 20 })) }; assert.deepEqual(marchCastles(g).filter(c => c.own !== 'held').map(c => c.nation), g.castles.filter(c => c.holder !== player).map(c => c.nation)); }
  assert.match(src('../demo/src/page-app.mjs'), /startPhoneLayout\(\); startGoalHud\(document, \{ FS: fstate\.FS, invalidate: fstate\.invalidate \}\);/);
});
