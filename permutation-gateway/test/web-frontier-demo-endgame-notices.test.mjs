// demo-endgame-notices: the walletless demo's end of a game and its castle notices (owner r0ze 2026-11-30 09:04, all
// recommendations: inbox 2026-11-30-0904-r0ze-0900-answers.md). Display and guidance only: no rule changes, and orders
// are not refused in a finished world.
//
//   Q-LP38-1 (a)  after "Keep looking" the goal card keeps the result (the pill "You lost — Play again", a result line);
//                 no rival "wins in N" line and no march advice on the card, in the guide or in "Things you can do"
//   Q-LP38-3 (a)  a rival whose castles are all held long: "Rival X has held 3 — the result comes in a few turns"
//   Q-LP36-2 (a)  the castle step with only tired hosts (> 5 turns) and stores for >= 200 troops: "Train a new host for
//                 the castle" (the village's Train card set to what the stores pay for), then "Form the new host"
//   Q-V365-1 (b)  the last told goal record is kept in the save's own section `goal`: after a reload a castle lost since
//                 then is told once; a save without the section (older) gives the old baseline (nothing told)
//   Q-LP37-2 (c)  "under attack" says it held (and the defenders left when the page has read them); the castle rows of
//                 the castles the player holds say "305 on guard"
//   Q-FL37-1 (a)  the rival line keeps counting captured castles (nothing changed; pinned here)
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { demoEnded, factsOf, onboardingState } from '../../permutation-server/web/frontier/onboarding.mjs';
import { objectiveModel, render } from '../../permutation-server/web/frontier/screens/onboarding.mjs';
import { guideTarget, castleNewHost, CASTLE_SOON_TURNS } from '../../permutation-server/web/frontier/hud/guide.mjs';
import { waitModel } from '../../permutation-server/web/frontier/hud/waitpanel.mjs';
import { baseProduction } from '../../permutation-server/web/frontier/fland.mjs';
import { hostId } from '../../permutation-server/web/frontier/faddr.mjs';
import { DEPART_STAMINA } from '../../permutation-server/web/frontier/fmarch.mjs';
import EN from '../../permutation-server/web/lang/en-frontier-play.mjs';
import { cardModel, cardHtml, goalAlerts, alertNotice, alertsNotice, castleGuards, toldRecord, restoredPrev, TEXT, TOLD_SECTION } from '../demo/src/goalhud.mjs';

afterEach(() => setLang('ja'));
const read = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');
const SEASON = /season|シーズン/i;

// ------------------------------------------------------------------ the goal record (the card's input)
const CASTLES = [
  { nation: 0, p: 1, q: 0, tile: 30, holder: 0, since: 0 },
  { nation: 1, p: 0, q: 1, tile: 30, holder: 0, since: 80 },
  { nation: 2, p: -1, q: 1, tile: 30, holder: 3, since: 70 },
  { nation: 3, p: -1, q: 0, tile: 30, holder: 3, since: 0 },
  { nation: 4, p: 0, q: -1, tile: 30, holder: 3, since: 60 },
];
const goalRec = ({ turn = 120, result = null, castles = CASTLES, progress = null } = {}) => ({
  v: 1, kind: 'demo-goal', rules: { holdBells: 20, perNation: 1, lateEvery: 5 }, need: 3, turn, turnSecs: 12, posted: 40, player: 0,
  castles,
  progress: progress ?? [
    { nation: 0, captured: 1, capturedLong: 1, reachAt: null, castles: [{ p: 0, q: 1, tile: 30, from: 80, longAt: 100 }] },
    { nation: 3, captured: 2, capturedLong: 2, reachAt: null, castles: [{ p: -1, q: 1, tile: 30, from: 70, longAt: 90 }, { p: 0, q: -1, tile: 30, from: 60, longAt: 80 }] },
  ],
  leader: 3, nextWave: 125, waveTroops: 400, late: false, result,
});
const LOST = { state: 'lost', bell: 117, nations: [3] };

test('Q-LP38-1 (a) after the result: the pill is "You lost — Play again" (the demo\'s Play again), a result line; no rival "wins in N", no march advice (EN + JA)', () => {
  for (const [l, t] of [['en', TEXT.en], ['ja', TEXT.ja]]) {
    setLang(l);
    const before = cardHtml(cardModel(goalRec({ progress: [goalRec().progress[0], { ...goalRec().progress[1], captured: 3, reachAt: 120 }] })), t);
    assert.match(before, /class="dg-rival"/, `${l}: before the result the rival line stands`);
    // (ui-trim-1217, owner r0ze 2026-12-17: no "To attack: …" march how-to on the card at all — before the result either)
    assert.doesNotMatch(before, l === 'en' ? /To attack:/ : /攻めるには/, `${l}: no march how-to`);
    for (const result of [LOST, { state: 'won', bell: 117, nations: [0] }]) {
      const g = goalRec({ result, progress: [goalRec().progress[0], { ...goalRec().progress[1], captured: 3, reachAt: 117 }] });
      const html = cardHtml(cardModel(g), t);
      assert.match(html, /<button type="button" class="dg-pill dg-again" data-demo-reset="now">/, `${l} ${result.state}: the pill is the Play again button`);
      assert.ok(html.includes(t.result(result.state)), `${l} ${result.state}: "${t.result(result.state)}"`);
      // (game-over-trim, owner r0ze 2026-12-17 02:05 Q-V785-1 ★: no "The game is over: … Orders still go through …" line on
      //  the card — the pill above and the result dialog say the result)
      assert.doesNotMatch(html, /data-dg-ended=/, `${l} ${result.state}: no ended line`);
      assert.doesNotMatch(html, l === 'en' ? /The game is over:|Orders still go through|no longer change the result|rival nations have stopped/ : /ゲームは終わりました：|命令はまだ通ります|結果は変わりません|ライバルの国々は止まり/, `${l} ${result.state}: none of its words`);
      assert.doesNotMatch(html, /class="dg-rival"/, `${l}: no rival line ("wins in 0 turns")`);
      assert.doesNotMatch(html, l === 'en' ? /To attack:/ : /攻めるには/, `${l}: no march advice`);
      assert.doesNotMatch(html, l === 'en' ? /wins in/ : /後に勝利/);
      assert.doesNotMatch(html, SEASON);
    }
  }
  setLang('en');
  // (game-over-trim, Q-V785-1 ★: the card's ended line and its "the rival nations have stopped" part are gone from both tables)
  for (const l of ['en', 'ja']) assert.equal(TEXT[l].ended, undefined, `${l}: no ended line`), assert.equal(TEXT[l].stopped, undefined, `${l}: no stopped line`);
  assert.equal(TEXT.en.result('lost'), 'You lost — Play again');
});

// ------------------------------------------------------------------ the page's guide (the castle step) in the demo's goal world
const TERRITORY = { territory: { mode: 'arrival-control', authority: 'local-preview' } };
const MILLI = 1000n;
const store = n => ({ value: BigInt(n) * MILLI, rate: 0n, cap: 100000n * MILLI, t0: 0n, frac: 0n });
const home = (stores = [900, 0, 0, 400, 0, 400, 0, 0], reserve = Array(8).fill(0)) => ({ p: 2, q: 0, site: 1, gen: 0, tile: 20, state: 2, tier: 0, flags: 0, faction: 0,
  production: baseProduction(0).map((v, i) => (i === 0 ? v + 12000n : v)), reserve, queue: [], transit: [{ state: 4, hostId: '1' }], stores: stores.map(store) });
const PCASTLES = [{ nation: 0, p: 1, q: 0, tile: 30, holder: 0 }, { nation: 1, p: 0, q: 1, tile: 30, holder: 1 }, { nation: 2, p: -1, q: 1, tile: 30, holder: 2 }];
const host = (h, extra = {}) => ({ id: hostId({ ...h, seq: 1 }), unit: 0, state: 1, faction: 0, tile: 20, troops: 226000, readyBell: 10, staminaValue: 32, staminaBell: 100, pendOp: 0, fromBell: 10, ...extra });
const world = ({ h = home(), entries = null, nowBell = 100, ended = null } = {}) => ({
  mode: 'play', sample: { ...TERRITORY, landClaim: true, camps: [], demo: {}, goal: { kind: 'flag-castles', need: 3, holdBells: 20, castles: PCASTLES } },
  season: { programVersion: 2 }, citizen: { faction: 0, explores: 0, arrivals: 1 }, holdings: [h], land: { stage: 'final' },
  provinces: new Map([['2,0', { province: { p: 2, q: 0, entries: entries ?? [host(h)], resolvedNext: nowBell } }]]),
  nowBell, chain: { now: () => 1000 }, ui: { dismissed: [] }, ownLand: { player: { tiles: 0 } }, ...(ended ? { demoEnded: { state: ended, bell: 117 } } : {}),
});

test('Q-LP36-2 (a) the castle step, the only host tired for more than 5 turns and stores for >= 200: "Train a new host for the castle", set to what the stores pay for', () => {
  const fs = world();
  assert.equal(onboardingState(factsOf(fs)).current, 'castle');
  const x = castleNewHost(fs);
  assert.ok(100 + DEPART_STAMINA - 32 > 100 + CASTLE_SOON_TURNS, 'the fixture\'s host waits longer than 5 turns');
  assert.equal(x?.kind, 'train', JSON.stringify(x));
  assert.ok(x.n >= 200, `the stores pay for ${x.n}`);
  setLang('en');
  let o = objectiveModel(fs);
  assert.equal(o.id, 'castle');
  assert.equal(o.go.label, 'Train a new host for the castle');
  assert.equal(o.go.act, 'ob-go');
  const g = guideTarget(fs);
  assert.deepEqual({ step: g.step, kind: g.kind, n: g.n }, { step: 'castle', kind: 'train', n: x.n }, 'the press: the village\'s Train card with that amount');
  setLang('ja');
  assert.equal(objectiveModel(fs).go.label, '城へ向かう新しい軍勢を訓練する');
  // trained: the reserve holds them — the host is formed next
  const formed = world({ h: home(undefined, [400, 0, 0, 0, 0, 0, 0, 0]) });
  assert.deepEqual(castleNewHost(formed), { kind: 'muster', n: 400 });
  setLang('en');
  assert.equal(objectiveModel(formed).go.label, 'Form the new host for the castle');
  for (const ja of ['城へ向かう新しい軍勢を訓練する', '城へ向かう新しい軍勢を編成する']) { assert.ok(EN[ja], ja); assert.doesNotMatch(EN[ja], SEASON); }
  // as before: a host that marches within ~5 turns, stores for < 200, the step before the castle, or no host at all
  const soon = world({ entries: [host(home(), { staminaValue: DEPART_STAMINA - CASTLE_SOON_TURNS, staminaBell: 100 })] });
  assert.equal(castleNewHost(soon), null, 'ready within 5 turns: the readiness');
  assert.equal(castleNewHost(world({ entries: [host(home(), { staminaValue: DEPART_STAMINA - CASTLE_SOON_TURNS - 1, staminaBell: 100 })] }))?.kind, 'train', '6 turns: a new host');
  const poor = world({ h: home([100, 0, 0, 30, 0, 30, 0, 0]) });
  assert.equal(castleNewHost(poor), null, 'stores for less than 200: the readiness');
  assert.notEqual(objectiveModel(poor).go.label, 'Train a new host for the castle');
  assert.equal(castleNewHost(world({ entries: [] })), null, 'no host: the step\'s own "prepare troops"');
  assert.equal(castleNewHost(world({ ended: 'lost' })), null, 'a finished game: no advice');
  assert.equal(castleNewHost({ ...fs, sample: { ...fs.sample, goal: null } }), null, 'not the demo\'s goal world');
  // the press uses the target's amount (app.mjs guideGo)
  assert.match(read('../../permutation-server/web/frontier/app.mjs'), /const n = Number\.isInteger\(g\.n\) && g\.n > 0 \? g\.n : guide\.guideTroops\(/);
});

test('Q-LP38-1 (a) the page: a finished game\'s guide says so and offers Play again, "Things you can do" offers no march; orders are not refused', () => {
  const ready = h => host(h, { staminaValue: 120, staminaBell: 10 });
  const h = home();
  const open = world({ entries: [ready(h)] });
  setLang('en');
  assert.equal(demoEnded(open), null);
  assert.notEqual(objectiveModel(open).go.act, 'demo-again', 'the game goes on: the march');
  const wm0 = waitModel(open);
  // (fix-lp85-advice, Q-LP85-2 ★a: while the guide runs the panel repeats its castle step — the march to a castle —; put
  //  away, the panel suggests the march itself)
  assert.equal(wm0.guide?.id, 'castle', 'the game goes on: the guide\'s castle step');
  const away = world({ entries: [ready(h)] }); away.ui.dismissed = ['onboarding'];
  assert.ok(waitModel(away).suggestions.some(s => s.id === 'march'), 'the game goes on, the guide put away: "Send a host on a march"');
  assert.ok(wm0.timers.some(t => t.kind === 'hostReady'), 'and "The host … can march now"');
  for (const state of ['lost', 'won']) {
    const fs = world({ entries: [ready(h)], ended: state });
    assert.equal(demoEnded(fs), state);
    const o = objectiveModel(fs);
    assert.equal(o.id, 'castle');
    assert.equal(o.title, state === 'won' ? 'Victory: the game is over' : 'Defeat: the game is over');
    // (game-over-trim, Q-V785-1 ★: the heading and Play again only — no "This world's game is over. Orders still go through …")
    assert.equal(o.text, '', 'no explanation under the heading');
    assert.deepEqual({ act: o.go.act, data: o.go.data, label: o.go.label }, { act: 'demo-again', data: {}, label: 'Play again' });
    const panel = String(render(fs));
    assert.match(panel, /data-act="demo-again"/);
    assert.doesNotMatch(panel, /Choose land to march to|Check your host's readiness|March a host/);
    assert.doesNotMatch(panel, /Orders still go through|no longer change the result|<p>\s*<\/p>/, 'no explanation, no empty paragraph');
    const wm = waitModel(fs);
    assert.ok(!wm || !wm.suggestions.some(s => s.id === 'march'), 'no march suggestion');
    assert.ok(!wm || !wm.timers.some(t => t.kind === 'hostReady' || t.kind === 'nextReport'), 'no "can march now", no "seal and depart this turn"');
    assert.doesNotMatch(panel + o.text + o.title, SEASON);
  }
  // the guide's six steps done: the "next is the goal" card says the game is over instead
  const done = world({ entries: [ready(h)], ended: 'lost' });
  done.sample.goal.castles = PCASTLES.map(c => (c.nation === 2 ? { ...c, holder: 0 } : c));
  assert.equal(onboardingState(factsOf(done)).complete, true);
  assert.match(String(render(done)), /data-demo-ended="lost"[^]*Defeat: the game is over[^]*data-act="demo-again"/);
  assert.match(String(render(done)), /<h3>Defeat: the game is over<\/h3>\s*<div class="actions">/, 'the heading, then Play again: no paragraph between');
  // the chip of the top strip writes a press's data into `dataset`: every key of the go's data must be a valid name
  assert.deepEqual(Object.keys(objectiveModel(world({ entries: [ready(h)], ended: 'lost' })).go.data), []);
  // the demo turns that press into its own Play again (data-demo-reset="now", demo/src/boot.mjs)
  assert.match(read('../demo/src/goalhud.mjs'), /closest\?\.\('\[data-act="demo-again"\]'\)[^]*setAttribute\('data-demo-reset', 'now'\)/);
  setLang('ja');
  assert.equal(objectiveModel(world({ entries: [ready(h)], ended: 'lost' })).title, '敗北：ゲームは終わりました');
  for (const ja of ['勝利：ゲームは終わりました', '敗北：ゲームは終わりました', 'もう一度遊ぶ']) assert.ok(EN[ja], ja);
  assert.equal(EN['この世界のゲームは終わりました。命令はまだ通りますが、結果は変わりません。「もう一度遊ぶ」で新しいゲームを始めます。'], undefined, 'game-over-trim: the removed line has no English left');
  // outside the demo FS.demoEnded is nothing (only the demo's goal card sets it)
  assert.equal(demoEnded({ demoEnded: { state: 'lost' }, sample: {} }), null);
  // the card sets it from the goal record and redraws the page once; nothing refuses an order
  const src = read('../demo/src/goalhud.mjs');
  assert.match(src, /FS\.demoEnded = end; invalidate\?\.\('all'\);/);
  for (const f of ['../../permutation-server/web/frontier/controller.mjs', '../../permutation-server/web/frontier/hud/marchcard.mjs']) assert.doesNotMatch(read(f), /demoEnded/, `${f}: no order is refused`);
});

test('Q-LP38-3 (a) a rival whose castles are all held long is being judged: "Rival X has held 3 — the result comes in a few turns" (EN + JA), not "wins in 0 turns"', () => {
  const g = goalRec({ progress: [goalRec().progress[0], { ...goalRec().progress[1], captured: 3, capturedLong: 3, reachAt: 118 }] });
  setLang('en');
  let html = cardHtml(cardModel(g), TEXT.en);
  assert.ok(html.includes("Rival Dunmar has held 3 — the result comes in a few turns."), html);
  assert.match(html, /data-dg-rival-confirming="1"/);
  assert.doesNotMatch(html, /wins in 0 turns/);
  setLang('ja');
  html = cardHtml(cardModel(g), TEXT.ja);
  assert.ok(html.includes('ライバル ダンマールが3つ守り切りました。数ターンで結果が出ます。'));
  // two held long of three: the rival line as before (Q-FL37-1 (a): it counts the captured castles)
  setLang('en');
  const two = cardHtml(cardModel(goalRec({ progress: [goalRec().progress[0], { ...goalRec().progress[1], captured: 3, capturedLong: 2, reachAt: 130 }] })), TEXT.en);
  assert.ok(two.includes('Rival Dunmar: 3/3 — wins in 10 turns if nothing changes'), two);
  // the words themselves at 0 turns left (test-gaps-18 Q-TG18-1 reads TEXT.rival directly)
  assert.equal(TEXT.en.rival('Dunmar', 3, 3, 0), 'Rival Dunmar has held 3 — the result comes in a few turns.');
  assert.equal(TEXT.ja.rival('ダンマール', 3, 3, 0), 'ライバル ダンマールが3つ守り切りました。数ターンで結果が出ます。');
  assert.equal(TEXT.en.rival('Dunmar', 3, 3, 1), 'Rival Dunmar: 3/3 — wins in 1 turn if nothing changes');
});

test('Q-LP37-2 (c) "under attack" says it held, with the defenders left once the page has read them; the held castle\'s row says "305 on guard"', () => {
  const g = goalRec();
  const att = goalAlerts(g, g, [{ p: 0, q: 1, tile: 30, bell: 117, left: 305 }]);
  assert.equal(att.length, 1);
  assert.equal(att[0].left, 305);
  setLang('en');
  assert.equal(alertNotice(att[0]).words.en, "Your flag castle is under attack: Borealis's castle (turn 117): it held, 305 left.");
  assert.equal(alertNotice(att[0]).words.ja, 'あなたの旗の城が攻められています：ボレアリスの城（ターン 117）。守り切りました（残り 305）。');
  const unread = goalAlerts(g, g, [{ p: 0, q: 1, tile: 30, bell: 117 }]);
  assert.equal(alertNotice(unread[0]).words.en, "Your flag castle is under attack: Borealis's castle (turn 117): it held.");
  // a fall is the loss notice (as before)
  const fell = goalAlerts(g, goalRec({ turn: 121, castles: CASTLES.map(c => (c.nation === 1 ? { ...c, holder: 3, since: 119 } : c)) }));
  assert.deepEqual(fell.map(a => a.kind), ['lost']);
  assert.match(alertNotice(fell[0]).words.en, /^You lost Borealis's castle to Dunmar \(turn 119\)/);
  // two at once: one sentence, each with its result
  const two = alertsNotice(goalAlerts(g, { ...g, castles: CASTLES.map(c => (c.nation === 4 ? { ...c, holder: 0, since: 90 } : c)) }, [{ p: 0, q: 1, tile: 30, bell: 117, left: 305 }, { p: 0, q: -1, tile: 30, bell: 117, left: null }]).filter(a => a.kind === 'attacked'));
  assert.equal(two.words.en, "Your flag castles are under attack: Borealis's castle (turn 117: it held, 305 left), Ember's castle (turn 117: it held).");
  // the defenders: the player's hosts on the castle's tile in the page's copy of its province, read after the attack
  const FS = { provinces: new Map([['0,1', { bell: 118, province: { entries: [{ state: 1, tile: 30, faction: 0, troops: 305000 }, { state: 1, tile: 30, faction: 3, troops: 99000 }, { state: 1, tile: 29, faction: 0, troops: 1000 }] } }]]) };
  assert.deepEqual([...castleGuards(FS, g)], [[1, 305]]);
  assert.equal(castleGuards(FS, g, 118).size, 0, 'a copy not newer than the attack\'s turn says nothing');
  assert.deepEqual([...castleGuards(FS, g, 117)], [[1, 305]]);
  const html = cardHtml(cardModel(g), TEXT.en, { guards: castleGuards(FS, g) });
  assert.match(html, /Borealis&#39;s castle<span class="dg-sub">held by Aster \(you\) · held long ✓ · 305 on guard<\/span>/);
  setLang('ja');
  assert.match(cardHtml(cardModel(g), TEXT.ja, { guards: castleGuards(FS, g) }), /守り手 305/);
  // the page passes the read defenders to the attack (goalhud attackedNow)
  assert.match(read('../demo/src/goalhud.mjs'), /out\.push\(\{ p, q, tile: c\.tile, bell, left: castleGuards\(FS, g, bell\)\.get\(c\.nation\) \?\? null, by: tileFactions\(scene, c\.tile\) \}\)/);
});

test('Q-V365-1 (b) the last told record in the save\'s section: after a reload a castle lost since is told once; an older save (no section) tells nothing old', () => {
  const told = goalRec({ turn: 92 });
  const sec = toldRecord(told);
  assert.equal(TOLD_SECTION, 'goal');
  assert.equal(sec.v, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(sec)), sec, 'plain JSON (the save writes it as text)');
  // the reload's first record: Borealis's castle changed hands at 93, the page looked again at 95
  const now = goalRec({ turn: 95, castles: CASTLES.map(c => (c.nation === 1 ? { ...c, holder: 3, since: 93 } : c)) });
  assert.deepEqual(goalAlerts(null, now), [], 'without the section: the baseline (as before #365)');
  const prev = restoredPrev(sec, now);
  const a = goalAlerts(prev, now);
  assert.deepEqual(a.map(x => x.key), ['lost:1:93'], 'told once, with the turn it changed hands');
  // what was told is the next baseline: the same record again tells nothing
  assert.deepEqual(goalAlerts(restoredPrev(toldRecord(now), now), now), []);
  // another game or nation, a damaged or newer section: nothing restored
  assert.equal(restoredPrev({ ...sec, posted: 41 }, now), null);
  assert.equal(restoredPrev({ ...sec, player: 2 }, now), null);
  assert.equal(restoredPrev({ ...sec, v: 2 }, now), null);
  assert.equal(restoredPrev({ ...sec, castles: 'x' }, now), null);
  assert.equal(restoredPrev({ ...sec, turn: 99 }, now), null);
  assert.equal(restoredPrev(null, now), null);
  // the page: the section read once at start, the first comparison against it, written only when what it holds changed
  const src = read('../demo/src/goalhud.mjs');
  assert.match(src, /restored = section\?\.get\?\.\(TOLD_SECTION\)/);
  assert.match(src, /const base = prevRec \?\? restoredPrev\(restored, g\);\s+restored = null;/);
  // (lane6: not while a notice still waits for its words — the reload looks for it again)
  assert.match(src, /if \(rec && k !== toldKey && \(!owed \|\| g\.result\)\) \{ toldKey = k; try \{ section\?\.set\?\.\(TOLD_SECTION, rec\);/);
  // the save's format is unchanged: sections are its own (save.mjs: a reader takes only the sections it knows)
  const save = read('../demo/src/save.mjs');
  assert.match(save, /export const SAVE_V = 1;/);
});
