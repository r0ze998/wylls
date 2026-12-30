// lp44-display: owner r0ze 2026-12-01 21:54 「Q-LP44は全部おすすめで」 (inbox 2026-12-01-2154-r0ze-lp44-answers.md; options in
// inbox 2026-12-01-1843-loop-play44-questions.md). The walletless demo's middle game, DISPLAY ONLY — no rule, cost or rate
// changes:
//
//   Q-LP44-1 (a)  "While you wait" says what limits the next 200 troops and when they are paid for, the building that makes
//                 it sooner, and what idle wood / stone / gold can pay for (hud/outlook.mjs, hud/waitpanel.mjs)
//   Q-LP44-2 (c)  science grows on its own and nothing is lost by waiting: the goal card's science section and the panel
//   Q-LP44-3 (a)  a rival-race warning says what this player can do now, and asks a player with no host for nothing
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { baseProduction } from '../../permutation-server/web/frontier/fland.mjs';
import { hostId } from '../../permutation-server/web/frontier/faddr.mjs';
import { waitModel, renderWaitPanel } from '../../permutation-server/web/frontier/hud/waitpanel.mjs';
import { troopOutlook, idleStores, idleUses, scienceOutlook, answerOf, demoOutlook, outlookLine, NEXT_TROOPS } from '../../permutation-server/web/frontier/hud/outlook.mjs';
import EN from '../../permutation-server/web/lang/en-frontier-play.mjs';
import { cardModel, cardHtml, alertNotice, alertsNotice, canWords, playerCan, outlookDigest, perTurnOf, TEXT, ASKS } from '../demo/src/goalhud.mjs';

afterEach(() => setLang('ja'));
const read = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');
const BANNED = /season|シーズン|\bAI\b/i;

// ------------------------------------------------------------------ the player's village (the shapes of demo-endgame-notices)
const MILLI = 1000n;
// loop-play44 r1b at t119: food 81, wood 630, stone 420, ore 45, gold 155 — at 40 food and 15 ore an hour (one Farm)
const STORES = [81, 630, 420, 45, 0, 155, 0, 0];
const RATES = [40, 30, 20, 15, 0, 15, 5, 0];
const store = (n, r) => ({ value: BigInt(n) * MILLI, rate: BigInt(r) * MILLI, cap: 100000n * MILLI, t0: 1000n, frac: 0n });
const home = ({ stores = STORES, rates = RATES, reserve = Array(8).fill(0) } = {}) => ({ p: 2, q: 0, site: 1, gen: 0, tile: 20, state: 2, tier: 0, flags: 0, faction: 0,
  production: baseProduction(0).map((v, i) => (i === 0 ? v + 12000n : v)), reserve, queue: [], transit: [{ state: 0 }], stores: stores.map((n, i) => store(n, rates[i])) });
const host = (h, extra = {}) => ({ id: hostId({ ...h, seq: 1 }), unit: 0, state: 1, faction: 0, tile: 20, troops: 226000, readyBell: 10, staminaValue: 120, staminaBell: 10, pendOp: 0, fromBell: 10, ...extra });
const PCASTLES = [{ nation: 0, p: 1, q: 0, tile: 30, holder: 0 }, { nation: 1, p: 0, q: 1, tile: 30, holder: 1 }, { nation: 2, p: -1, q: 1, tile: 30, holder: 2 }];
const world = ({ h = home(), entries = [], nowBell = 119, demo = true, ended = null, digest = null, provinces = true } = {}) => ({
  mode: 'play', sample: { territory: { mode: 'arrival-control', authority: 'local-preview' }, landClaim: true, camps: [], ...(demo ? { demo: {}, goal: { kind: 'flag-castles', need: 3, holdBells: 20, castles: PCASTLES } } : {}) },
  season: { programVersion: 2 }, citizen: { faction: 0, explores: 0, arrivals: 1 }, holdings: [h], land: { stage: 'final' },
  provinces: provinces ? new Map([['2,0', { province: { p: 2, q: 0, entries, resolvedNext: nowBell } }]]) : new Map(),
  nowBell, chain: { now: () => 1000 }, ui: { dismissed: ['onboarding'] /* the guide put away: the panel's own outlook and suggestions (fix-lp85-advice) */ }, ownLand: { player: { tiles: 0 } }, demoOutlook: digest, ...(ended ? { demoEnded: { state: ended, bell: 117 } } : {}),
});

// ------------------------------------------------------------------ the goal record (the card's input) with science
const SCIENCE = { rules: { need: 3, cost: 60 }, start: 40, known: [1, 1, 0, 0, 0, 0], village: 34, perHour: 11,
  techs: [{ id: 0, key: 'agriculture', cost: 60, pledged: 60, known: true, first: null, knownBy: [0] }, { id: 1, key: 'masonry', cost: 48, pledged: 0, known: false, first: null, knownBy: [1] }, { id: 2, key: 'bronze', cost: 60, pledged: 10, known: false, first: null, knownBy: [] }, { id: 3, key: 'roads', cost: 60, pledged: 0, known: false, first: null, knownBy: [] }] };
const goalRec = ({ result = null, science = SCIENCE } = {}) => ({
  v: 1, kind: 'demo-goal', rules: { holdBells: 20, perNation: 1, lateEvery: 5 }, need: 3, turn: 119, turnSecs: 12, posted: 40, player: 0,
  castles: PCASTLES.map(c => ({ ...c, since: 0 })), progress: [{ nation: 3, captured: 2, capturedLong: 1, reachAt: null, castles: [] }],
  leader: 3, nextWave: 125, waveTroops: 400, late: false, result, science, favours: ['science', 'science', 'castles', 'castles', 'castles', 'economy'],
});
const NEAR = { key: 'near:3:119', kind: 'near', nation: 3, k: 2, need: 3, left: null, bell: 119, castle: null };
const FULL = { key: 'full:3:119', kind: 'full', nation: 3, k: 3, need: 3, left: 18, bell: 119, castle: null };
const ECO = { key: 'eco:5:0.75', kind: 'ecoNear', nation: 5, pct: 75, bell: 119, castle: null };

// ================================================================== Q-LP44-1 (a)
test('Q-LP44-1 (a) troopOutlook: what limits the next 200 troops, when they are paid for, and the building that makes it sooner', () => {
  const m = { have: STORES, stores: RATES.map(r => ({ perHour: r })), offers: [{ item: 0, perHour: 12, cost: [0, 120, 60, 0, 0, 0, 0, 0], secs: 5400, doneIn: 5400, blocks: [], short: [] }] };
  const o = troopOutlook(m);
  assert.equal(o.n, NEXT_TROOPS);
  // 200 Spearmen: 120 food, 40 ore, 20 gold (catalog::train)
  assert.deepEqual(o.parts.map(p => [p.r, p.have, p.need]), [[0, 81, 120], [3, 45, 40], [5, 155, 20]]);
  assert.equal(o.parts[0].secs, Math.ceil((39 * 3600) / 40), 'food: 39 short at 40 an hour');
  assert.equal(o.parts[1].secs, 0); assert.equal(o.parts[2].secs, 0);
  assert.equal(o.secs, 3510);
  // a Farm (done in 1.5 h) does not come in time for 39 food at 40/h (58.5 min): no lever
  assert.equal(o.lever, null);
  // short of 100 food at 6.7/turn: a Farm done in 1 h (+12/h) brings it sooner
  const poor = troopOutlook({ ...m, have: [20, 630, 420, 45, 0, 155, 0, 0], offers: [{ ...m.offers[0], doneIn: 3600 }] });
  assert.equal(poor.secs, Math.ceil((100 * 3600) / 40));
  assert.ok(poor.lever && poor.lever.secs < poor.secs, JSON.stringify(poor.lever));
  assert.equal(poor.lever.resource, 'Food');
  // a store that does not grow: never at this output
  assert.equal(troopOutlook({ ...m, stores: RATES.map((r, i) => ({ perHour: i === 0 ? 0 : r })) }).secs, null);
  // idle: wood 630 and stone 420 (gold 155 is under the line), the uses the stores pay for
  assert.deepEqual(idleStores(m, o), [{ r: 1, value: 630 }, { r: 2, value: 420 }]);
  const offers = [{ item: 0, short: [] }, { item: 3, short: [] }, { item: 5, short: [{ resource: 'Gold', need: 5 }] }];
  assert.deepEqual(idleUses({ offers }, { economy: { caravan: true } }), { items: [0, 3], caravan: true, train: null });   // (recs-lp45-46: `train` while food is idle)
});

test('Q-LP44-1 (a) the wait panel in the demo: the next 200 troops and the idle stores, EN + JA; not outside the demo, not after the result', () => {
  const fs = world();
  const wm = waitModel(fs);
  assert.deepEqual(wm.outlook.map(x => x.kind), ['troops', 'idle']);
  setLang('en');
  // (its no-break spaces and joiners read as plain words: web-frontier-outlook-readable.test.mjs)
  const html = String(renderWaitPanel(fs, wm, { open: true })).replace(/\u2060/g, '').replace(/\u00a0/g, ' ');
  assert.match(html, /<h3 class="waitp-sub" id="waitp-ahead">Looking ahead<\/h3>/);
  assert.match(html, /data-wait-outlook="troops">Next 200 Spearmen: Food 81\/120 · Ore 45\/40 ✓ · Gold 155\/20 ✓ — ready about turn 125\./);
  assert.match(html, /data-wait-outlook="idle">Idle in your village: Wood 630 · Stone 420\. It can pay for: Farm, Mine, Library\./);
  assert.doesNotMatch(html, BANNED);
  setLang('ja');
  const ja = String(renderWaitPanel(fs, wm, { open: true })).replace(/\u2060/g, '').replace(/\u00a0/g, ' ');
  assert.match(ja, /この先の見込み/);
  assert.match(ja, /次の 槍兵 200：食料 81\/120 · 鉱石 45\/40 ✓ · 金 155\/20 ✓ — ターン 125 ごろにそろいます。/);
  assert.match(ja, /使われずに貯まっています：木材 630 · 石材 420。使い道：農場・鉱山・書庫。/);
  // with a caravan open on the great work, it is named too
  setLang('en');
  assert.match(String(renderWaitPanel(world({ digest: { economy: { caravan: true } } }), waitModel(world({ digest: { economy: { caravan: true } } })), { open: true })), /Farm, Mine, Library, a caravan to your great work\./);
  // a ready host: no troop line (the panel's own "can march now" stands)
  assert.deepEqual(waitModel(world({ entries: [host(home())] })).outlook.map(x => x.kind), ['idle']);
  // not the demo, a finished game: nothing new
  assert.deepEqual(waitModel(world({ demo: false })).outlook, []);
  assert.deepEqual(waitModel(world({ ended: 'lost' })).outlook, []);
  // every new English entry exists and says no banned word
  for (const k of ['この先の見込み', '次の {0}：{1} — {2}。', 'ターン {0} ごろにそろいます', '使われずに貯まっています：{0}。使い道：{1}。', '{0}をもう1つ建てると、ターン {1} ごろに早まります（{2} +{3}/時）。']) {
    assert.ok(EN[k], k); assert.doesNotMatch(EN[k], BANNED);
  }
});

// ================================================================== Q-LP44-2 (c)
test('Q-LP44-2 (c), ui-trim-1217, owner r0ze 2026-12-17: the science card no longer explains in a sentence that science grows on its own (EN + JA) — never, before or after the result', () => {
  assert.equal(perTurnOf(11), '1.8');
  assert.equal(perTurnOf(5), '0.8');
  for (const [l, t] of [['en', TEXT.en], ['ja', TEXT.ja]]) {
    setLang(l);
    const html = cardHtml(cardModel(goalRec()), t);
    assert.doesNotMatch(html, /data-dg-sci-wait|Nothing is lost by waiting|待っても損はしません/);
    assert.equal(t.sciWait, undefined);
    assert.doesNotMatch(cardHtml(cardModel(goalRec({ science: { ...SCIENCE, start: null } })), t), /data-dg-sci-wait/, `${l}: not before research starts (pre-join: no new line)`);
    assert.doesNotMatch(cardHtml(cardModel(goalRec({ result: { state: 'won', bell: 130, nations: [0] } })), t), /data-dg-sci-wait/, `${l}: not after the result`);
  }
});

test('Q-LP44-2 (c) the wait panel\'s science line: the village, a turn\'s growth, the next tech and when, and nothing is lost by waiting', () => {
  setLang('en');
  const digest = outlookDigest(goalRec());
  assert.deepEqual(digest.science.next, { id: 1, name: 'Masonry', left: 48 }, 'the open tech nearest to learned');
  const so = scienceOutlook(digest);
  assert.equal(so.next.secs, Math.ceil((14 * 3600) / 11));
  const fs = world({ entries: [host(home())], digest });
  const wm = waitModel(fs);
  assert.deepEqual(wm.outlook.map(x => x.kind), ['science', 'idle']);
  const line = outlookLine(wm.outlook[0]).replace(/\u2060/g, '').replace(/\u00a0/g, ' ');
  assert.equal(line, 'Science: 34 in your village (+1.8 a turn). Next tech (Masonry, 48 to go): about turn 127. Science grows on its own; nothing is lost by waiting.');
  setLang('ja');
  assert.equal(outlookLine(waitModel(world({ entries: [host(home())], digest: outlookDigest(goalRec()) })).outlook[0]).replace(/\u2060/g, '').replace(/\u00a0/g, ' '), '科学：村に 34（1ターン +1.8）。次の技術（石工、あと 48）はターン 127 ごろに届きます。科学はひとりでに増え、待っても損はしません。');
  // enough in the village now
  setLang('en');
  const rich = outlookDigest(goalRec({ science: { ...SCIENCE, village: 60 } }));
  assert.match(outlookLine(waitModel(world({ entries: [host(home())], digest: rich })).outlook[0]), /Next tech \(Masonry, 48 to go\): within reach now \(one press of Contribute\)\./);
  // after the result: no science line
  assert.equal(outlookDigest(goalRec({ result: { state: 'won', bell: 130, nations: [0] } })).science, null);
});

// ================================================================== Q-LP44-3 (a)
test('Q-LP44-3 (a) answerOf / playerCan read the player\'s own hosts, reserve and stores; nothing is claimed before its village\'s province is read', () => {
  const none = answerOf(world());
  assert.deepEqual({ hosts: none.hosts, ready: none.ready, reserve: none.reserve, troops: none.troops }, { hosts: 0, ready: false, reserve: 0, troops: { n: 200, now: false, turn: 125 } });
  assert.equal(answerOf(world({ provinces: false })), null, 'the province not read yet: nothing claimed');
  const ready = answerOf(world({ entries: [host(home())] }));
  assert.equal(ready.hosts, 1); assert.equal(ready.ready, true);
  const tired = answerOf(world({ entries: [host(home(), { staminaValue: 46, staminaBell: 119 })] }));
  assert.equal(tired.ready, false); assert.equal(tired.restTurn, 119 + 74 - 46);
  const can = playerCan(world(), goalRec());
  assert.deepEqual(can.own, { sci: { k: 1, need: 3 }, eco: null }, 'its own science race');
  // (r0ze 2026-12-29: announced, its race is the castle it holds)
  const held = { ...SCIENCE, rules: { ...SCIENCE.rules, holdBells: 10 }, known: [3, 1, 0, 0, 0, 0], announced: [{ nation: 0, at: 114, from: 115, held: 4, hold: 10, winAt: 125 }] };
  assert.deepEqual(playerCan(world(), goalRec({ science: held })).own.sci, { k: 3, need: 3, held: 4, hold: 10 });
});

test('Q-LP44-3 (a) a race warning to a player with no host: the fact, what it can do now, and its own race — no ask it cannot answer (EN + JA)', () => {
  const can = { hosts: 0, ready: false, restTurn: null, reserve: 0, troops: { n: 200, now: false, turn: 137 }, own: { sci: { k: 2, need: 3 }, eco: null } };
  const n = alertNotice(NEAR, can);
  assert.equal(n.words.en, 'Warning: Dunmar now holds 2 of the 3 flag castles it needs. You have no host now: 200 troops can be trained by about turn 137. Your own race goes on: science 2/3 techs.');
  assert.equal(n.words.ja, '警告：ダンマールが、勝利に必要な旗の城3つのうち2つを持っています。いまあなたの軍勢はありません。兵200はターン 137 ごろに訓練できます。あなたの道は続いています：科学 技術2/3。');
  const f = alertNotice(FULL, can);
  assert.match(f.words.en, /^Warning: Dunmar holds 3 of 3 flag castles and wins in 18 turns if nothing changes\. You have no host now/);
  assert.doesNotMatch(f.words.en, /unless you take one back/);
  assert.doesNotMatch(f.words.ja, /取り返さないと/);
  const e = alertNotice(ECO, { ...can, troops: { n: 200, now: true, turn: 119 }, own: { sci: null, eco: null } });
  assert.equal(e.words.en, 'Warning: Fjordal\'s great work is 75% built; it will soon win by economy. You have no host now: your village can train 200 troops this turn.');
  assert.doesNotMatch(e.words.en + e.words.ja, /Raid its caravans|隊商を襲わないと/);
  // a reserve to form a host: the ask stands, with how to answer
  const r = alertNotice(NEAR, { ...can, reserve: 300 });
  assert.match(r.words.en, /Take one back or it will soon race to win\. You have 300 troops in reserve: form a host to answer\./);
  // hosts all resting: the ask stands, with when they march again
  const t = alertNotice(NEAR, { hosts: 1, ready: false, restTurn: 147, reserve: 0, troops: null, own: { sci: null, eco: null } });
  assert.equal(t.words.en, 'Warning: Dunmar now holds 2 of the 3 flag castles it needs. Take one back or it will soon race to win. Your hosts can march again from turn 147.');
  // a ready host, or nothing known: as before
  const before = TEXT.en.warnNear('Dunmar', 2, 3);
  assert.equal(alertNotice(NEAR, { hosts: 1, ready: true, restTurn: null, reserve: 0, troops: null, own: {} }).words.en, before);
  assert.equal(alertNotice(NEAR).words.en, before);
  // a success notice and a science warning get no can-do line (recs-lp41-43, owner Q-LP41-7 (a): the science warning ends
  //  with its own "To race it" line instead)
  assert.equal(alertNotice({ key: 'sci:3:2', kind: 'sciNear', nation: 3, k: 2, need: 3, bell: 119, castle: null }, can).words.en, `${TEXT.en.warnSciNear('Dunmar', 2, 3)} ${TEXT.en.sciRace}`);
  // two warnings of one look: the can-do line once, at the end
  const two = alertsNotice([NEAR, ECO], can);
  assert.equal(two.words.en.match(/You have no host now/g)?.length, 1);
  assert.match(two.words.en, /Your own race goes on: science 2\/3 techs\.$/);
  for (const l of ['en', 'ja']) { setLang(l); assert.doesNotMatch(canWords(can) + n.words[l] + f.words[l], BANNED); }
  assert.deepEqual([...ASKS].sort(), ['ecoNear', 'ecoTaken', 'expRival', 'full', 'near', 'sciAgain', 'sciRival']);
});

test('Q-LP44-3 (a) the page passes the player\'s state to the warnings and publishes the outlook digest (source pins: goalhud.mjs)', () => {
  const s = read('../demo/src/goalhud.mjs');
  assert.match(s, /const can = warns\.some\(a => RACES\.has\(a\.kind\)\) && FS \? playerCan\(FS, g\) : null;/);
  assert.match(s, /alertsNotice\(warns, can\)/);
  assert.match(s, /if \(FS\) FS\.demoOutlook = outlookDigest\(last\);/);
});
