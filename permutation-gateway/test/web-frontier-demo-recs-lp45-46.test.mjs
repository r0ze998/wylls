// recs-lp45-46: owner r0ze 2026-12-02 12:04 「おまかせでがっつり」 (inbox 2026-12-02-1204-r0ze-omakase.md) — every open
// question decided as its RECOMMENDED option. The walletless demo, DISPLAY ONLY (no rule, cost, rate or world change):
//
//   Q-LP45-1 (a)  the "While you wait" outlook lines act: "Another Farm …" → Build: Farm; idle stores → one press a use;
//                 science within reach → Contribute; on a phone the guide row stuck on "Open the build list" carries the
//                 first outlook line that can act (hud/outlook.mjs outlookActs / outlookNext, hud/waitpanel.mjs, app.mjs)
//   Q-LP45-2 (a)  food counts as idle (≥ 300, not needed by the next troops); no Farm while food is idle; what food buys
//   Q-LP46-1 (a)  one race line under the goal card's header: the closest nation, its path, about N turns; your best path
//   Q-LP46-2 (a)  the result screen's "Final standings": every nation's best path at the result
//   Q-LP46-3 (a)  after the result "the rival nations have stopped" and every count stands as at the result
//   Q-FL46-1 (b)  exploration says "hold the unexplored marker" in its title and its result lines
// Keyless: pure functions over hand-made records, and the panel's markup.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { baseProduction } from '../../permutation-server/web/frontier/fland.mjs';
import { hostId } from '../../permutation-server/web/frontier/faddr.mjs';
import { waitModel, renderWaitPanel } from '../../permutation-server/web/frontier/hud/waitpanel.mjs';
import * as O from '../../permutation-server/web/frontier/hud/outlook.mjs';
import EN from '../../permutation-server/web/lang/en-frontier-play.mjs';
import * as H from '../demo/src/goalhud.mjs';

// (namespace imports: on main, before this change, each behaviour's test fails on its own — a missing export is undefined)
const { idleStores, idleUses, outlookLine, troopOutlook } = O, outlookActs = (...a) => O.outlookActs(...a), outlookNext = (...a) => O.outlookNext(...a);
const { TEXT, cardModel, cardHtml, outlookDigest, resultWords } = H, raceModel = (...a) => H.raceModel(...a), raceLine = (...a) => H.raceLine(...a), standingsModel = (...a) => H.standingsModel(...a), standingsHtml = (...a) => H.standingsHtml(...a), pathsOf = (...a) => H.pathsOf(...a), racePace = (...a) => H.racePace(...a);
afterEach(() => setLang('ja'));
const src = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');
const BANNED = /season|シーズン|\bAI\b/i;

// ------------------------------------------------------------------ the player's village (the shapes of lp44-display)
const MILLI = 1000n;
const store = (n, r) => ({ value: BigInt(n) * MILLI, rate: BigInt(r) * MILLI, cap: 100000n * MILLI, t0: 1000n, frac: 0n });
// a science player at t120 (loop-play45 games a/g/m): food 816, wood 120, stone 90, ore 45, gold 155
const SCI_STORES = [816, 120, 90, 45, 0, 155, 0, 0];
const RATES = [40, 30, 20, 15, 0, 15, 5, 0];
const home = ({ stores = SCI_STORES, rates = RATES } = {}) => ({ p: 2, q: 0, site: 1, gen: 0, tile: 20, state: 2, tier: 0, flags: 0, faction: 0,
  production: baseProduction(0).map((v, i) => (i === 0 ? v + 12000n : v)), reserve: Array(8).fill(0), queue: [], transit: [{ state: 0 }], stores: stores.map((n, i) => store(n, rates[i])) });
const host = (h, extra = {}) => ({ id: hostId({ ...h, seq: 1 }), unit: 0, state: 1, faction: 0, tile: 20, troops: 226000, readyBell: 10, staminaValue: 120, staminaBell: 10, pendOp: 0, fromBell: 10, ...extra });
const PCASTLES = [{ nation: 0, p: 1, q: 0, tile: 30, holder: 0 }, { nation: 1, p: 0, q: 1, tile: 30, holder: 1 }, { nation: 2, p: -1, q: 1, tile: 30, holder: 2 }];
const world = ({ h = home(), entries = [], nowBell = 119, digest = null } = {}) => ({
  mode: 'play', sample: { territory: { mode: 'arrival-control', authority: 'local-preview' }, landClaim: true, camps: [], demo: {}, goal: { kind: 'flag-castles', need: 3, holdBells: 20, castles: PCASTLES } },
  season: { programVersion: 2 }, citizen: { faction: 0, explores: 0, arrivals: 1 }, holdings: [h], land: { stage: 'final' },
  provinces: new Map([['2,0', { province: { p: 2, q: 0, entries, resolvedNext: nowBell } }]]),
  nowBell, chain: { now: () => 1000 }, ui: { dismissed: ['onboarding'] /* the guide put away: the panel's own outlook and suggestions (fix-lp85-advice) */ }, ownLand: { player: { tiles: 0 } }, demoOutlook: digest,
});

// ------------------------------------------------------------------ goal records
const SCIENCE = { rules: { need: 3, cost: 60 }, start: 40, known: [1, 1, 0, 0, 0, 0], village: 60, perHour: 12,
  techs: [{ id: 0, key: 'agriculture', cost: 60, pledged: 60, known: true, first: null, knownBy: [0] }, { id: 1, key: 'masonry', cost: 48, pledged: 0, known: false, first: null, knownBy: [1] },
    { id: 2, key: 'bronze', cost: 60, pledged: 10, known: false, first: null, knownBy: [] }, { id: 3, key: 'roads', cost: 60, pledged: 0, known: false, first: null, knownBy: [] }] };
const site = (nation, share) => ({ nation, p: nation, q: 2, tile: 9, share, done: null });
const ECONOMY = { rules: { cost: [3500, 2625, 875], maxOnRoad: 2 }, start: 40, sites: [site(0, 0), site(2, 0.1), site(5, 0.6)], village: [100, 50, 20], lack: [3500, 2625, 875], onRoad: 0, roads: [], caravans: [], recent: [] };
const castle = (p, from, longAt) => ({ p, q: 0, tile: 30, since: from, from, longAt });
const goalRec = ({ turn = 120, result = null, progress = null, science = SCIENCE, economy = ECONOMY, exploration = null } = {}) => ({
  v: 1, kind: 'demo-goal', rules: { holdBells: 20, perNation: 1, lateEvery: 5 }, need: 3, turn, turnSecs: 12, posted: 40, player: 0,
  castles: PCASTLES.map(c => ({ ...c, since: 0 })), progress: progress ?? [{ nation: 3, captured: 2, capturedLong: 1, reachAt: null, castles: [castle(1, 80, 100), castle(2, 110, 130)] }],
  leader: 3, nextWave: result ? null : 125, waveTroops: 400, late: false, result, science, economy, ...(exploration ? { exploration } : {}),
  paths: ['territory', 'science', 'economy', ...(exploration ? ['exploration'] : [])], favours: ['territory', 'science', 'economy', 'exploration', 'science', 'economy'],
});

// ================================================================== Q-LP45-1 (a)
test('Q-LP45-1 (a) outlookActs: the lever line builds its building, idle stores one press a use, science within reach Contributes', () => {
  setLang('en');
  const lever = { kind: 'troops', unit: 0, n: 200, parts: [], secs: 9000, lever: { item: 0, resource: 'Food', perHour: 12, secs: 5000 }, turn: 135, leverTurn: 128 };
  assert.deepEqual(outlookActs(lever), [{ act: 'build', data: { item: 0, best: 1 }, label: 'Build: Farm' }]);
  assert.deepEqual(outlookActs({ ...lever, lever: null }), [], 'no lever: no press');
  const idle = { kind: 'idle', idle: [{ r: 1, value: 640 }], items: [0, 3, 5], caravan: true, train: null };
  assert.deepEqual(outlookActs(idle).map(a => [a.act ?? `dg:${a.dg}`, a.data.item ?? '', a.label]), [['build', 0, 'Build: Farm'], ['build', 3, 'Build: Mine'], ['build', 5, 'Build: Library'], ['dg:eco', '', 'Send a caravan']]);
  const sci = { kind: 'science', village: 60, perTurn: 2, next: { id: 1, name: 'Masonry', left: 48, secs: 0 }, turn: 120 };
  assert.deepEqual(outlookActs(sci), [{ dg: 'sci', data: { tech: 1, amount: 48 }, label: 'Contribute 48' }]);
  assert.deepEqual(outlookActs({ ...sci, next: { ...sci.next, secs: 600 } }), [], 'not within reach: no press');
  setLang('ja');
  assert.deepEqual(outlookActs(sci).map(a => a.label), ['48 を差し出す']);
  assert.deepEqual(outlookActs(idle).map(a => a.label), ['農場を建てる', '鉱山を建てる', '書庫を建てる', '隊商を送る']);
  for (const k of ['{0} を差し出す', 'ライバルの城の勝ちに備える {0}']) { assert.ok(EN[k], k); assert.doesNotMatch(EN[k], BANNED); }
});

test('Q-LP45-1 (a) the wait panel renders the presses: page orders as data-act (build), the goal card\'s as data-dg-act (Contribute) — EN + JA', () => {
  const digest = outlookDigest(goalRec());
  const fs = world({ entries: [host(home())], digest });
  const wm = waitModel(fs);
  assert.deepEqual(wm.outlook.map(x => x.kind), ['science', 'idle']);
  for (const l of ['en', 'ja']) {
    setLang(l);
    const html = String(renderWaitPanel(fs, wm, { open: true }));
    assert.match(html, /<button type="button" class="btn small waitp-do-b waitp-go" data-dg-act="sci" data-tech="1" data-amount="48" data-wait-do="science" data-wait-key="science-sci-1">/, `${l}: Contribute 48 on the science line`);
    // (bld-impl-1, owner Q-BLD-11 (a): the quick buttons carry `best` — in a world with buildings on tiles they build on the best tile)
    assert.match(html, /data-act="build" data-item="3" data-best="1" data-wait-do="idle" data-wait-key="idle-build-3">/, `${l}: Build: Mine on the idle line`);
    assert.doesNotMatch(html, /data-act="build" data-item="0"/, `${l}: no Farm while food is the idle store (Q-LP45-2 (a))`);
    assert.doesNotMatch(html, BANNED);
  }
  // a keyboard user's focus on a press survives the panel's redraw (app.mjs waitFocusSel: by its data-wait-key)
  assert.match(src('../../permutation-server/web/frontier/app.mjs'), /if \(a\.dataset\?\.waitKey\) return `\[data-wait-key="\$\{String\(a\.dataset\.waitKey\)\.replace\(\/\[\^\\w-\]\/g, ''\)\}"\]`;/);
  // the goal card answers data-dg-act presses from outside it (the panel lives in the page's rail / sheet)
  const g = src('../demo/src/goalhud.mjs');
  assert.match(g, /e\.target\.closest\?\.\('\[data-dg-act\]'\)/);
  assert.match(g, /if \(b\.dataset\.dgAct === 'sci'\) contribute\(Number\(b\.dataset\.tech\), Number\(b\.dataset\.amount\)\);/);
  assert.match(g, /if \(b\.dataset\.dgAct === 'eco'\) sendCaravan\(\);/);
});

test('Q-LP45-1 (a) on a phone the guide row stuck on "Open the build list" carries the first outlook line that can act', () => {
  setLang('en');
  const next = { kind: 'guide', icon: 'compass', kicker: 'Guide 5/6', title: 'Hold flag castles', label: 'Open the build list', short: 'Open the build list', text: '', act: 'cg-go', data: { pop: 'build' }, more: 0 };
  const sci = { kind: 'science', village: 60, perTurn: 2, next: { id: 1, name: 'Masonry', left: 48, secs: 0 }, turn: 120 };
  const idle = { kind: 'idle', idle: [{ r: 1, value: 640 }], items: [3], caravan: false, train: null };
  const n = outlookNext(next, [sci, idle]);
  // (the science press is the goal card's own — not a page action — so the row takes the first PAGE action: Build: Mine)
  assert.equal(n.act, 'build'); assert.deepEqual(n.data, { item: 3, best: 1 }); assert.equal(n.label, 'Build: Mine'); assert.equal(n.kicker, 'Guide 5/6');
  assert.equal(n.outlook, 'idle');
  assert.match(n.title, /^Idle in your village: Wood 640\./);
  // other guide steps, a to-do item, nothing to act on: as it was
  assert.equal(outlookNext({ ...next, data: { pop: 'train' } }, [idle]).act, 'cg-go');
  assert.equal(outlookNext({ ...next, kind: 'todo' }, [idle]).act, 'cg-go');
  assert.equal(outlookNext(next, [sci]), next);
  assert.equal(outlookNext(null, [idle]), null);
  // the map guide's own press (the demo, live: 「ガイド 1/6 · 建設をひらく」 is `ob-go` whose target is the village's build)
  const ob = { ...next, kicker: 'Guide 1/6', act: 'ob-go', data: {} };
  assert.equal(outlookNext(ob, [idle], { buildTarget: true }).act, 'build');
  assert.equal(outlookNext(ob, [idle], { buildTarget: false }).act, 'ob-go', 'another target (a march, a camp): as it was');
  // the page wires it into the phone row only, in the demo
  const app = src('../../permutation-server/web/frontier/app.mjs');
  assert.match(app, /hud\.renderNextRow\(restNext\(\)\)/);
  assert.match(app, /if \(!FS\.sample\?\.demo \|\| next\?\.kind !== 'guide'\) return next;/);
  assert.match(app, /outlookNext\(next, demoOutlook\(FS\), \{ buildTarget: guideNow\(\)\?\.kind === 'build' \}\)/);
});

// ================================================================== Q-LP45-2 (a)
test('Q-LP45-2 (a) food ≥ 300 not needed by the next troops is idle; no Farm then; food buys a guard of 200 (EN + JA)', () => {
  const m = { have: SCI_STORES, stores: RATES.map(r => ({ perHour: r })), offers: [0, 3, 5].map(item => ({ item, short: [], blocks: [] })) };
  const t = troopOutlook(m);
  assert.equal(t.secs, 0, 'the next 200 can be trained now');
  const idle = idleStores(m, t);
  assert.deepEqual(idle, [{ r: 0, value: 816 }], 'food is idle (it was not counted: IDLE_RES wood/stone/gold)');
  assert.deepEqual(idleUses(m, null, { idle, out: t }), { items: [3, 5], caravan: false, train: { unit: 0, n: 200 } });
  // food short for the next troops: not idle
  const poor = { ...m, have: [100, 640, 90, 45, 0, 155, 0, 0] };
  assert.deepEqual(idleStores(poor, troopOutlook(poor)).map(s => s.r), [1]);
  // food under the line: not idle, the Farm stays a use of idle wood
  const castle = { ...m, have: [250, 640, 90, 45, 0, 155, 0, 0] };
  const ct = troopOutlook(castle), ci = idleStores(castle, ct);
  assert.deepEqual(ci.map(s => s.r), [1]);
  assert.deepEqual(idleUses(castle, null, { idle: ci, out: ct }).items, [0, 3, 5]);
  // the panel's line, a science player (no host)
  const fs = world({ digest: outlookDigest(goalRec()) });
  const x = waitModel(fs).outlook.find(o => o.kind === 'idle');
  setLang('en');
  assert.equal(String(outlookLine(x)).replace(/\u2060/g, '').replace(/\u00a0/g, ' '), 'Idle in your village: Food 816. It can pay for: Mine, Library, 200 Spearmen as a guard against a rival\'s castle win.');
  assert.deepEqual(outlookActs(x).map(a => [a.act, a.label]), [['build', 'Build: Mine'], ['build', 'Build: Library'], ['train', 'Train 200 Spearmen']]);
  assert.deepEqual(outlookActs(x)[2].data, { unit: 0, n: 200 });
  setLang('ja');
  assert.equal(String(outlookLine(x)).replace(/\u2060/g, '').replace(/\u00a0/g, ' '), '使われずに貯まっています：食料 816。使い道：鉱山・書庫・ライバルの城の勝ちに備える 槍兵 200。');
});

// ================================================================== Q-LP46-1 (a)
test('Q-LP46-1 (a) raceModel: the rival that wins soonest — science by sciLeft, castles by the world\'s reachAt, a great work with no turns (fix-429) — and your best path', () => {
  // Fjordal's great work 60 % has no turns (fix-429, verify-pr429 F1); Dunmar 2/3 castles has none; Borealis science 1/3
  // without learn bells (`at`) has none: no timed rival → the furthest along is the "closest rival" (recs-lp48 Q-LP48-2 (a))
  const g = goalRec();
  const r = raceModel(g);
  // (recs-race, owner Q-LP51-1 (a)) no timed rival within the hold (20 turns): Dunmar, one capture from a castle
  //  countdown (2/3), is named with the rule's floor instead of the great work
  assert.deepEqual([r.rival.nation, r.rival.path, r.rival.left, r.rival.oneMore], [3, 'territory', null, 20]);
  const noCastle = raceModel({ ...g, progress: g.progress.filter(x => x.nation !== 3) });
  assert.deepEqual([noCastle.rival.nation, noCastle.rival.path, noCastle.rival.left], [5, 'economy', null]);
  // your best path: science 1/3, the techs' cost left over the village's rate (48 + 50 − 60 = 38 at 2 a turn = 19: the
  // learn at 139) — counted to the turn the judge posts (fix-loop52, loop-play52 nit-1: goalhud ownSciJudged), the learn's
  // own since Q-VP436-1 (b) (owner 12-04: the judge compares learn bells; was one before: 18)
  assert.equal(r.you.path, 'science'); assert.equal(r.you.left, 19);
  setLang('en');
  assert.equal(raceLine(r, TEXT.en), 'Race: Dunmar (captured 2/3 flag castles) — one more, then 20 turns · You: science 1/3, about 19 turns');
  setLang('ja');
  assert.equal(raceLine(r, TEXT.ja), '競争：ダンマール（旗の城 2/3 を取った）あと1つで、そこから20ターン · あなた：科学 1/3（約19ターン）');
  assert.equal(raceLine(noCastle, TEXT.ja), 'いちばん近いライバル：フィヨルダル（大建造物 60%） · あなた：科学 1/3（約19ターン）');
  // Borealis learned its first tech at 76 (36 turns after research opened at 40: 10 science an hour): sciLeft (fix-race-sci, a
  // replay of the world's research) — its next two techs at 112 and 148: at turn 100, 48 turns to the stamp, and the judge posts
  // it on that turn (Q-VP436-1 (b); one turn before under fix-sci-estimate's old judge: 47); a timed rival comes
  // before an untimed great work. (#427's pace said 28 at turn 120 — a turn by which this rival would already have had its
  // second tech: that record gives no count now.) Here the player has not begun research (no tech, nothing given).
  // (its first tech is agriculture, id 0: the world's AI takes the open tech with the least left, the lowest id on a tie)
  const at = [[null, null, null, null], [76, null, null, null], ...Array.from({ length: 4 }, () => [null, null, null, null])];
  const idle = { ...SCIENCE, at, known: [0, 1, 0, 0, 0, 0], techs: SCIENCE.techs.map(x => ({ ...x, known: false, pledged: 0 })) };
  // (recs-race, owner Q-LP51-1 (a): at turn 100 Dunmar holds 1/3 castles — its second came at 110 — so the one-more rule
  //  does not name it; at turn 120 (2/3) it would, so the last case below leaves Dunmar out)
  const noDunmar = rec => ({ ...rec, progress: rec.progress.filter(x => x.nation !== 3) });
  const timed = goalRec({ turn: 100, science: idle });
  assert.deepEqual([raceModel(timed).rival.nation, raceModel(timed).rival.path, raceModel(timed).rival.left], [1, 'science', 48]);
  setLang('en');
  assert.match(raceLine(raceModel(timed), TEXT.en), /^Race: Borealis \(science 1\/3\) — about 48 turns to win · /);
  // the player researching (agriculture known) could learn a tech Borealis lacks first (20 % cheaper for it): no count —
  // it is named by the soonest it may win (sciRange lo), still before the untimed great work (fix-race-sci)
  const cut = goalRec({ turn: 100, science: { ...SCIENCE, at: [[70, null, null, null], ...at.slice(1)] } });
  assert.deepEqual([raceModel(cut).rival.nation, raceModel(cut).rival.path, raceModel(cut).rival.left], [1, 'science', null]);
  assert.match(raceLine(raceModel(cut), TEXT.en), /^Closest rival: Borealis \(science 1\/3\) · /);
  assert.equal(raceModel(noDunmar(goalRec({ science: idle }))).rival.path, 'economy', 'turn 120: no replay fits (no second tech by 112) — no count, no soonest');
  // a castle rival at the need wins at its reachAt: sooner than the science
  const full = goalRec({ science: { ...SCIENCE, at }, progress: [{ nation: 3, captured: 3, capturedLong: 1, reachAt: 138, castles: [castle(1, 80, 100), castle(2, 110, 130), castle(4, 118, 138)] }] });
  assert.deepEqual([raceModel(full).rival.nation, raceModel(full).rival.path, raceModel(full).rival.left], [3, 'territory', 18]);
  // the marker held by a rival
  const exp = goalRec({ economy: null, progress: [], exploration: { rules: { holdBells: 65, minTroops: 300 }, start: 40, marker: { p: 9, q: 2, tile: 11 }, holder: 3, since: 90, held: 30, recent: [] } });
  assert.deepEqual([raceModel(exp).rival.path, raceModel(exp).rival.left], ['exploration', 35]);
  // a complete great work: 0 — its win is being confirmed
  const done = goalRec({ economy: { ...ECONOMY, sites: [site(0, 0), site(2, 0.1), site(5, 1)] } });
  assert.deepEqual([raceModel(done).rival.path, raceModel(done).rival.left], ['economy', 0]);
  // nothing begun by the player
  const none = goalRec({ science: { ...SCIENCE, known: [0, 1, 0, 0, 0, 0], techs: SCIENCE.techs.map(x => ({ ...x, known: false, pledged: 0 })) } });
  assert.equal(raceModel(none).you, null);
  assert.match(raceLine(raceModel(none), TEXT.en), / · You: nothing started yet$/);
  // no rival on any path yet, the player begun: the line is the player's own (fix-429)
  const alone = goalRec({ progress: [], economy: { ...ECONOMY, sites: [site(0, 0)] }, science: { ...SCIENCE, known: [1, 0, 0, 0, 0, 0] } });
  assert.equal(raceModel(alone).rival, null);
  assert.equal(raceLine(raceModel(alone), TEXT.en), 'You: science 1/3, about 19 turns');   // (18 under the old judge: Q-VP436-1 (b))
  // not before the goal is posted, not after the result
  assert.equal(raceModel({ ...g, posted: null }), null);
  assert.equal(raceModel(goalRec({ result: { state: 'lost', bell: 120, nations: [5], paths: [{ path: 'economy', nations: [5] }] } })), null);
});

test('Q-LP46-1 (a) the race line stands under the card\'s header, outside its folding body; none after the result (EN + JA)', () => {
  for (const l of ['en', 'ja']) {
    setLang(l);
    const t = TEXT[l], html = cardHtml(cardModel(goalRec()), t, { folded: true });
    const i = html.indexOf('class="dg-race"'), h = html.indexOf('</header>'), b = html.indexOf('<div class="dg-body">');
    assert.ok(h > 0 && i > h && i < b, `${l}: header < race < body`);
    assert.match(html, /data-dg-race="3" data-dg-race-path="territory"/);   // (Q-LP51-1 (a): Dunmar 2/3)
    assert.doesNotMatch(html.slice(i, b), BANNED);
    assert.doesNotMatch(cardHtml(cardModel(goalRec({ result: { state: 'won', bell: 120, nations: [0] } })), t), /dg-race/);
  }
  assert.match(src('../demo/src/goalhud.mjs'), /#demo-goal \.dg-race\{/);
});

// ================================================================== Q-LP46-2 (a)
test('Q-LP46-2 (a) Final standings: every nation\'s best path at the result, winners first (EN + JA)', () => {
  const result = { state: 'lost', bell: 148, nations: [5], paths: [{ path: 'economy', nations: [5] }] };
  // read at t170: castle counts stand at 148 (the castle Dunmar took at 160 does not count)
  const g = goalRec({ turn: 170, result, economy: { ...ECONOMY, sites: [site(0, 0), site(2, 0.3), site(5, 1)] },
    progress: [{ nation: 3, captured: 3, capturedLong: 3, reachAt: 180, castles: [castle(1, 80, 100), castle(2, 110, 130), castle(4, 160, 180)] }] });
  const rows = standingsModel(g);
  assert.equal(rows.length, 6);
  assert.deepEqual(rows.map(r => r.nation), [5, 3, 0, 1, 2, 4]);
  assert.deepEqual([rows[0].won, rows[0].best.path, rows[0].best.pct], [true, 'economy', 100]);
  assert.deepEqual([rows[1].best.path, rows[1].best.long, rows[1].best.k], ['territory', 2, 2], 'counted at the result\'s turn');
  assert.equal(rows[2].you, true); assert.equal(rows[2].best.path, 'science');
  assert.equal(rows.find(r => r.nation === 4).best, null);
  setLang('en');
  const en = standingsHtml(rows, TEXT.en);
  assert.match(en, /<h3 id="dr-stand-h">Final standings<\/h3>/);
  assert.match(en, /data-dr-stand="5" data-dr-won="1">.*?Fjordal<\/span><span class="dr-what">Great work: 100% built · <b>won<\/b>/);
  assert.match(en, /Dunmar<\/span><span class="dr-what">Flag castles: 2\/3 held long</);
  assert.match(en, /class="dr-you">.*?Aster \(you\)<\/span><span class="dr-what">Science: 1\/3 techs</);
  assert.match(en, /Ember<\/span><span class="dr-what">no progress</);
  setLang('ja');
  const ja = standingsHtml(rows, TEXT.ja);
  assert.match(ja, /最終順位/); assert.match(ja, /大建造物：100% 完成 · <b>勝ち<\/b>/); assert.match(ja, /旗の城：2\/3 守り切った/);
  assert.doesNotMatch(en + ja, BANNED);
  assert.deepEqual(standingsModel(goalRec()), [], 'no result: no standings');
  // the result screen shows them; (ui-trim-1217, owner r0ze 2026-12-17: no Keep-looking note under them — the button says it)
  const s = src('../demo/src/goalhud.mjs');
  assert.match(s, /\$\{standingsHtml\(standingsModel\(g\), t\)\}<div class="dr-acts">/);
  assert.doesNotMatch(s, /data-dr-note|lookNote/);
});

// ================================================================== Q-LP46-3 (a)
test('Q-LP46-3 (a) after the result the card\'s counts stand at the result\'s turn; no "the game is over … the rival nations have stopped" line since game-over-trim (EN + JA)', () => {
  const result = { state: 'won', bell: 130, nations: [0] };
  const progress = [{ nation: 0, captured: 2, capturedLong: 2, reachAt: null, castles: [{ p: 0, q: 1, tile: 30, since: 100, from: 100, longAt: 120 }, { p: -1, q: 1, tile: 30, since: 115, from: 115, longAt: 135 }] }];
  const castles = PCASTLES.map(c => ({ ...c, since: c.nation === 0 ? 0 : 100, holder: c.nation === 0 ? 0 : 0 }));
  const g = { ...goalRec({ turn: 170, result, progress }), castles };
  const m = cardModel(g);
  // Borealis' castle held 100..130 = 20 (capped) long; Cinder's 115..130 = 15, not long — at t170 it read 20/20 ✓
  const c2 = m.castles.find(c => c.nation === 2);
  assert.deepEqual([c2.held, c2.long], [15, false]);
  assert.deepEqual([m.captured, m.capturedLong], [2, 1]);
  // live (no result): timers at the record's turn and the record's own counts, as before
  const live = cardModel({ ...g, result: null, turn: 125 });
  assert.deepEqual([live.castles.find(c => c.nation === 2).held, live.capturedLong], [10, 2]);
  for (const l of ['en', 'ja']) {
    setLang(l);
    const t = TEXT[l], html = cardHtml(m, t);
    // (game-over-trim, owner r0ze 2026-12-17 02:05 Q-V785-1 ★: the card's "The game is over: … The rival nations have
    //  stopped … Orders still go through, but they no longer change the result." line is gone; the counts above still stand)
    assert.doesNotMatch(html, /data-dg-ended=/, `${l}: no ended line`);
    assert.doesNotMatch(html, l === 'en' ? /rival nations have stopped|Orders still go through/ : /ライバルの国々は止まり|命令はまだ通ります/, `${l}: none of its words`);
    assert.equal(t.ended, undefined); assert.equal(t.stopped, undefined);
  }
});

// ================================================================== Q-FL46-1 (b)
test('Q-FL46-1 (b) exploration says "hold the unexplored marker" in its title and its result lines (EN + JA)', () => {
  assert.equal(TEXT.en.expTitle, 'Exploration: hold the unexplored marker');
  assert.equal(TEXT.ja.expTitle, '探検：未踏の印を守り切る');
  const exploration = { rules: { holdBells: 65, minTroops: 300 }, start: 40, marker: { p: 9, q: 2, tile: 11 }, holder: 3, since: 90, held: 65, recent: [] };
  const lost = { ...goalRec({ exploration }), result: { state: 'lost', bell: 155, nations: [3], paths: [{ path: 'exploration', nations: [3] }] } };
  const won = { ...lost, result: { state: 'won', bell: 155, nations: [0], paths: [{ path: 'exploration', nations: [0] }] } };
  const tie = { ...lost, result: { state: 'won', bell: 155, nations: [0, 3], paths: [{ path: 'exploration', nations: [0, 3] }] } };
  setLang('en');
  assert.equal(resultWords(cardModel(lost), TEXT.en).text, 'Dunmar held the unexplored marker for 65 turns before you did.');
  assert.equal(resultWords(cardModel(won), TEXT.en).text, 'Your nation was the first to hold the unexplored marker for 65 turns.');
  assert.equal(resultWords(cardModel(tie), TEXT.en).text, 'Your nation held the unexplored marker for 65 turns on the same turn as Dunmar: a shared win.');
  setLang('ja');
  assert.equal(resultWords(cardModel(lost), TEXT.ja).text, 'ダンマールが先に、未踏の印を65ターン守り切りました。');
  assert.equal(resultWords(cardModel(won), TEXT.ja).text, 'あなたの国が、世界で最初に未踏の印を65ターン守り切りました。');
  for (const l of ['en', 'ja']) assert.doesNotMatch(TEXT[l].expTitle + TEXT[l].wonExp(65), /found|村を開/);
});

test('recs-lp45-46 pathsOf: an estimate only from what the page may see — a rival\'s stores are never read', () => {
  const ps = pathsOf(goalRec(), 2);
  assert.deepEqual(ps.map(p => [p.path, p.left]), [['territory', null], ['science', null], ['economy', null]]);
  assert.deepEqual(pathsOf(goalRec(), 1).find(p => p.path === 'science'), { path: 'science', frac: 1 / 3, left: null, k: 1, need: 3 });
});

// (fix-429, verify-pr429 F2: after a reload the line never named the science winner again — the page's own memory of when
//  each tech came was lost. The line now reads the goal record alone: the learn bells ride in it (fix-427 `at`), and the
//  demo's save replays the world's inputs, so a reloaded page reads the same record and the same line.)
test('fix-429: the race line is a function of the goal record alone — a reload (a fresh page, the same record) reads the same line', () => {
  const at = [[70, null, null, null], [null, 76, null, null], ...Array.from({ length: 4 }, () => [null, null, null, null])];
  const g = goalRec({ science: { ...SCIENCE, at } });
  assert.deepEqual(raceModel(JSON.parse(JSON.stringify(g))), raceModel(g));
  assert.equal(H.raceModel.length, 1, 'raceModel(g): no page memory');
  assert.equal(H.racePace, undefined, 'the page-side race memory is gone');
  const s = src('../demo/src/goalhud.mjs');
  assert.match(s, /const t = T\(\), m = cardModel\(g\);/);
  assert.doesNotMatch(s, /pace\.see\(|ecoSeen/);
  // a great work never gets turns before it is complete, whatever its share
  for (const sh of [0.05, 0.343, 0.6, 0.91, 0.95, 0.999]) assert.equal(pathsOf(goalRec({ economy: { ...ECONOMY, sites: [site(0, 0), site(5, sh)] } }), 5).find(p => p.path === 'economy').left, null, `share ${sh}`);
});
