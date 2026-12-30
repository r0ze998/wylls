// THE WAR's PRIZE BOX, SHARE LINES, LINE BREAK, PRIZE FLOW and FILMING MODE (Pot PR 4, spec ch.6 Pot PR 4 「ポットの箱・取り分の
// 線・線が切れる演出・総取りの流れ。撮影モード」; since owner r0ze 2026-12-15 22:39 the amount is the PRIZE FROM WYLLS — no entry,
// nobody pays in, no winner-takes-all wording). VISUAL ONLY: everything is read from the goal record (prize + pact), nothing
// decides a result. Keyless: the sample world is made with the keyless viewer and signs nothing; the player joins through
// the world's own test instruction. (File name kept: CI lists it.)
//   - potbox.mjs (pure): who is on course (the time-up ranking's first, its split, the standing alliances' shares — the very
//     numbers demopot.mjs applyShares gives), the paid flow (= the record's prize.paid), the box's line and the flow's markup;
//   - the share line's weight (warvisuals.mjs SHARE_WEIGHT), the betrayal moment carrying the voided share;
//   - filming mode (?film=1): "PRIZE", no currency word anywhere in the prize's text, title, prize line, box or flow;
//   - the flow's runner: steps in order, Skip / reduced motion → the end at once;
//   - the page's wiring (goalhud.mjs's hook, warresult-hud.mjs's prize row + Skip) and that the box changes nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { attachPacts } from '../screens/pactworld.mjs';
import * as DP from '../screens/demopot.mjs';
import * as DW from '../screens/demowar.mjs';
import * as B from '../demo/src/potbox.mjs';
import { flowRun, POTBOX_CSS } from '../demo/src/potbox-hud.mjs';
import { filmOn, potLineHtml, potSettleHtml, PRIZE_TEXT, PRIZE_CUR } from '../demo/src/pothud.mjs';
import { SHARE_WEIGHT, shareWeight, warEvents, pactLinks } from '../demo/src/warvisuals.mjs';
import { cardModel, cardHtml, TEXT } from '../demo/src/goalhud.mjs';

const TURN = 12, U = DP.USDC_UNIT;
const src = f => readFileSync(new URL(`../demo/src/${f}`, import.meta.url), 'utf8');
const name = n => ['Aster', 'Borealis', 'Cinder', 'Dune', 'Ember', 'Fjord'][n];
const CRYPTO = /\b(wallet|token|crypto|blockchain|NFT|Solana|USDC|on-chain|lamports?|SOL|connect|sign[- ]?up|gas)\b|ウォレット|トークン|暗号資産|ブロックチェーン/i;
const CURRENCY = /USDC|Demo\s|\$|ドル|円|通貨/;

async function world({ seed = 1, nation = 2 } = {}) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: TURN, delay: 3, landMs: 400, wall: () => real, goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, smallStart: true, seed, war: true, pacts: attachPacts });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000);
  assert.ok(live.testPlay.join(nation, null).ok);
  const post = async body => { const r = await live.relay('POST', '/gw/f/sample/pact', body); return r?.body ?? r; };
  return { live, step, post, turns: n => { for (let k = 0; k < n; k++) step(TURN * 1000); }, toResult: (max = 90) => { for (let k = 0; k < max && !live.goal().result; k++) step(TURN * 1000); return live.goal(); } };
}

// ------------------------------------------------------------------ the pure box
test('potCourse: before the result — the time-up ranking\'s first, its split, the standing alliances\' shares (applyShares\' own numbers)', () => {
  // a record-shaped fixture: nation 0 leads on territory, an alliance 0–1 at 35 %, a 2–3 alliance at 50 % (2/3 not leading)
  const g = { turn: 120, player: 2, paths: ['territory'], need: 4, progress: [{ nation: 0, captured: 2, capturedLong: 2 }, { nation: 3, captured: 1, capturedLong: 0 }],
    prize: DP.prizeRecord(DP.DEMO_PRIZE, null), war: { T: 20 },
    pact: { pacts: [{ kind: 'ally', a: 0, b: 1, share: 35, end: 140 }, { kind: 'ally', a: 2, b: 3, share: 50, end: 140 }, { kind: 'truce', a: 4, b: 5, end: 140 }, { kind: 'ally', a: 0, b: 4, share: 20, end: 110 }] } };
  const c = B.potCourse(g);
  const ranks = DW.timeoutRanks(g, [], 6).filter(r => r.rank === 1);
  assert.deepEqual(c.leaders, ranks.map(r => r.nation), 'the time-up ranking\'s first');
  assert.deepEqual(c.leaders, [0]);
  assert.equal(c.paid, false);
  const shares = B.standingShares(g);
  assert.deepEqual(shares, [{ from: 0, to: 1, pct: 35 }, { from: 1, to: 0, pct: 35 }, { from: 2, to: 3, pct: 50 }, { from: 3, to: 2, pct: 50 }], 'standing alliances only, both ways; no truce, no ended pact');
  assert.deepEqual(c.final, DP.applyShares(DP.splitPrize(DP.prizeTotal(), [0]), shares), 'the very numbers applyShares gives');
  assert.deepEqual(c.moves, [{ from: 0, to: 1, pct: 35, amt: 35 * U }]);
  assert.equal(B.courseText(c, { l: 'en', name, me: 2 }), 'On course: Aster 65 → Borealis 35 (35%)');
  assert.equal(B.courseText(c, { l: 'ja', name, me: 1 }), '賞金に近い国：Aster 65 → あなた 35（35%）');
  // nobody moved yet; a shared first
  const none = B.potCourse({ ...g, progress: [], pact: { pacts: [] } });
  assert.deepEqual(none.leaders, []);
  assert.equal(B.courseText(none, { l: 'en', name }), 'On course: nobody yet');
  // one alone on course, no share promised: "Aster takes 100" — and of the player "you take 100"
  const one = { ...none, leaders: [0], split: [none.total, 0, 0, 0, 0, 0], moves: [] };
  assert.deepEqual([null, 0].map(me => B.courseText(one, { l: 'en', name, me })), ['On course: Aster takes 100', 'On course: you take 100']);
  assert.deepEqual([null, 0].map(me => B.courseText(one, { l: 'ja', name, me })), ['賞金に近い国：Asterが100', '賞金に近い国：あなたが100']);
  assert.equal(B.courseHtml(none, { l: 'en', name }), '', 'no line while nobody is on course (ui-trim-1217, owner r0ze 2026-12-17)');
  const tie = B.potCourse({ ...g, progress: [{ nation: 0, captured: 2, capturedLong: 2 }, { nation: 5, captured: 2, capturedLong: 2 }], pact: { pacts: [] } });
  assert.deepEqual(tie.leaders, [0, 5]);
  assert.equal(B.courseText(tie, { l: 'en', name }), 'On course: Aster and Fjord, 50 each');
  // record only: the same record (or a copy of it) → the same box
  assert.deepEqual(B.potCourse(structuredClone(g)), c);
  assert.equal(B.potCourse({ turn: 1 }), null, 'no prize → no box');
});

test('potCourse / flowModel after the result: the record\'s own payout — final = prize.paid, the flow sums to the prize', () => {
  for (const [winners, shares] of [[[0], []], [[0], [{ from: 0, to: 1, pct: 35 }, { from: 1, to: 0, pct: 35 }]], [[0, 3], [{ from: 0, to: 1, pct: 50 }, { from: 0, to: 2, pct: 35 }, { from: 0, to: 4, pct: 20 }, { from: 3, to: 5, pct: 20 }]], [[2], [{ from: 2, to: 4, pct: 50 }]]]) {
    const pot = DP.prizeRecord(DP.DEMO_PRIZE, { nations: winners }, { shares });
    const c = B.potCourse({ prize: pot });
    assert.equal(c.paid, true);
    assert.deepEqual(c.final, pot.paid);
    assert.match(B.courseText(c, { l: 'en', name }), /^Prize to: /);
    assert.doesNotMatch(B.courseText(c, { l: 'en', name }), /takes/, 'paid: the amounts, not "takes"');
    const m = B.flowModel(pot);
    assert.equal(m.final.reduce((a, x) => a + x.amt, 0), pot.total, 'every unit');
    for (const x of m.final) assert.equal(x.amt, pot.paid[x.nation]);
    const after = DP.splitPrize(pot.total, winners);
    for (const x of m.moves) { after[x.from] -= x.amt; after[x.to] += x.amt; }
    assert.deepEqual(after, pot.paid, 'the flow\'s moves are applyShares\' moves');
    assert.equal(m.steps, 3 + m.moves.length);
  }
  const over = B.flowModel(DP.prizeRecord(DP.DEMO_PRIZE, { nations: [0] }, { shares: [{ from: 0, to: 1, pct: 50 }, { from: 0, to: 2, pct: 35 }, { from: 0, to: 4, pct: 20 }] }));
  assert.deepEqual(over.moves.map(x => x.amt), [Math.floor(100 * U * 50 / 105), Math.floor(100 * U * 35 / 105), Math.floor(100 * U * 20 / 105)], 'over 100 % scaled (Q-POT2-1)');
  assert.equal(B.flowModel(DP.prizeRecord(DP.DEMO_PRIZE, null)), null, 'no flow before the result');
});

test('flowHtml: the prize → the winners → each share → its ally → the final amounts, every step marked, no minus sign; the player as "you"', () => {
  const pot = DP.prizeRecord(DP.DEMO_PRIZE, { nations: [0] }, { shares: [{ from: 0, to: 2, pct: 20 }] });
  const html = B.flowHtml(B.flowModel(pot), { l: 'en', name, me: 2, fill: ['#111', '#222', '#333'] });
  assert.match(html, /^<div class="pf" data-pot="flow" data-pf-steps="4" role="group" aria-label="Where the prize went">/);
  assert.match(html, /<span class="pf-pot" data-pf-step="0">Prize from Wylls: 100 Demo USDC<\/span>/);
  assert.match(html, /data-pf-step="1"[^>]*><i class="pf-line"><\/i><i class="pf-coin"><\/i><em>to the winner<\/em>/);
  assert.match(html, /data-pf-nation="0"><i class="pf-flag" style="background:#111"><\/i>Aster <b>100<\/b>/);
  assert.match(html, /<div class="pf-row pf-share" data-pf-step="2">.*Aster <b>20<\/b>.*<em>20% share<\/em>.*you <b>\+20<\/b>/);
  assert.match(html, /<div class="pf-row pf-final" data-pf-step="3"><span class="pf-label">In the end<\/span>.*Aster <b>80<\/b>.*you <b>20<\/b>/);
  assert.match(html, /data-pf="skip">Skip</);
  assert.match(B.flowHtml(B.flowModel(pot), { l: 'ja', name, me: 2 }), /賞金の流れ.*Wyllsが出す賞金：100 Demo USDC.*勝者へ.*取り分20%.*あなた <b>\+20<\/b>.*最後に/);
  assert.equal(B.flowHtml(null), '');
});

// ------------------------------------------------------------------ filming mode
test('filming mode (?film=1): "PRIZE" and no currency word anywhere — line, title, prize line, box, flow; EN and JA; no pooled-stake word in either mode', () => {
  assert.equal(filmOn('?war=1&film=1'), true);
  assert.equal(filmOn('?film=0'), false);
  assert.equal(filmOn(''), false);
  assert.equal(filmOn('?films=1'), false);
  const recs = [DP.prizeRecord(DP.DEMO_PRIZE, null), DP.prizeRecord(DP.DEMO_PRIZE, { nations: [2] }), DP.prizeRecord(DP.DEMO_PRIZE, { nations: [0] }, { shares: [{ from: 0, to: 2, pct: 35 }] }), DP.prizeRecord(DP.DEMO_PRIZE, { nations: [1, 3] }), DP.prizeRecord(DP.DEMO_PRIZE, { nations: [4], timeout: true })];
  for (const l of ['en', 'ja']) for (const pot of recs) {
    const film = potLineHtml(pot, 2, l, { name, film: true }) + potSettleHtml(pot, 2, l, { name, film: true })
      + B.courseHtml(B.potCourse({ prize: pot }), { l, name, me: 2, film: true }) + B.flowHtml(B.flowModel(pot), { l, name, me: 2, film: true });
    assert.doesNotMatch(film, CURRENCY, `${l}: ${film}`);
    assert.doesNotMatch(film, CRYPTO);
    assert.match(film, /PRIZE 100/);
    const words = h => h.replace(/<[^>]+>/g, ' ');
    for (const h of [film, potLineHtml(pot, 2, l, { name, film: false }) + potSettleHtml(pot, 2, l, { name, film: false }) + B.flowHtml(B.flowModel(pot), { l, name, me: 2 })]) {
      assert.doesNotMatch(words(h), /\b(pot|entry|stake|net)\b|takes all|総取り|参加費|ポット|差し引き/i, `${l}: a pooled-stake word: ${words(h)}`);
      assert.doesNotMatch(words(h), /[−-]\s?\d/, `${l}: no amount below zero`);
    }
    assert.doesNotMatch(film, /practice money|練習用/, 'the currency note is left out');
    // the normal mode: the same numbers, "Demo USDC" (only as that, only in data-pot elements)
    const demo = potLineHtml(pot, 2, l, { name, film: false }) + potSettleHtml(pot, 2, l, { name, film: false }) + B.flowHtml(B.flowModel(pot), { l, name, me: 2 });
    assert.match(demo, /Demo USDC/);
    assert.equal((demo.match(/USDC/g) ?? []).length, (demo.match(/Demo USDC/g) ?? []).length);
    const strip = h => h.replace(/<[^>]+>/g, ' ').replace(/PRIZE|Prize from Wylls:|Wyllsが出す賞金：|Demo USDC/g, '').replace(/\s+/g, '');
    if (pot.state === 'open') assert.equal(strip(film), strip(demo.split('</p>')[0] + '</p>' + B.courseHtml(B.potCourse({ prize: pot }), { l, name, me: 2 }) + B.flowHtml(B.flowModel(pot), { l, name, me: 2 })), 'only the currency word differs');
  }
  // the box's own words carry no currency or crypto word at all (in either mode)
  const all = JSON.stringify(B.BOX_TEXT, (k, v) => (typeof v === 'function' ? v('Aster', '35', 50) : v));
  assert.doesNotMatch(all, CURRENCY);
  assert.doesNotMatch(all, CRYPTO);
  assert.doesNotMatch(JSON.stringify(PRIZE_CUR.en.film.head.toString() + PRIZE_CUR.ja.film.amt.toString()), /USDC/);
  // the default reads the address: no location in node → the normal words
  assert.match(potLineHtml(recs[0], 2, 'en'), />Prize from Wylls: 100 Demo USDC</);
  assert.equal(PRIZE_TEXT.en.note, 'Nobody pays to play. Demo USDC is practice money with no value.');
});

// ------------------------------------------------------------------ the share lines and the break
test('share lines: 20 % thin, 35 % as before, 50 % thick; the betrayal moment carries the voided share', () => {
  assert.deepEqual({ ...SHARE_WEIGHT }, { 20: 0.55, 35: 1, 50: 1.6 });
  assert.ok(shareWeight(20) < shareWeight(35) && shareWeight(35) < shareWeight(50));
  assert.equal(shareWeight(null), 1, 'a truce / an old record: as before');
  assert.equal(shareWeight(25), 1);
  const hud = src('warvisuals-hud.mjs');
  assert.match(hud, /const w = \(l\.own \? 13 : 10\) \* px \* shareWeight\(l\.share\);/, 'the alliance line\'s width');
  assert.match(hud, /if \(e\.share\) \{ ctx\.globalAlpha = o; shareTag\(ctx, mx, my \+ [^;]+, e\.share, px, \{ void: ease > 0\.15 \|\| !full \}\); \}/, 'the share tag snaps in the break');
  // warEvents' betrayal carries the pact log's share
  const prev = { posted: 100, player: 2, turn: 120, pact: { log: [] } };
  const g = { ...prev, turn: 121, pact: { log: [{ kind: 'betray', bell: 121, a: 2, b: 0, share: 50, mark: 10, pact: 7 }] } };
  const [e] = warEvents(prev, g);
  assert.equal(e.kind, 'betray');
  assert.equal(e.share, 50);
});

test('a real war: the box follows the record each turn, the map link and its share agree, and reading it changes nothing', async () => {
  const w = await world({ seed: 3 }), shadow = await world({ seed: 3 });
  w.turns(10);
  shadow.turns(10);
  const r = await w.post({ op: 'offer', to: 0, kind: 'ally', share_pct: 50 });
  await shadow.post({ op: 'offer', to: 0, kind: 'ally', share_pct: 50 });
  assert.ok(r.ok !== false);
  const seen = [];
  for (let k = 0; k < 90 && !w.live.goal().result; k++) {
    w.step(TURN * 1000);
    shadow.step(TURN * 1000);
    const g = w.live.goal(), c = B.potCourse(g);   // (the page's box: read every turn on `w` only)
    seen.push(c.leaders.join(','));
    const links = pactLinks(g).links.filter(l => l.kind === 'ally');
    for (const l of links) assert.ok([20, 35, 50].includes(l.share));
    if (!g.result) assert.deepEqual(c.moves.map(x => x.pct).sort(), B.standingShares(g).filter(s => c.leaders.includes(s.from)).map(s => s.pct).sort());
  }
  const g = w.live.goal(), s = shadow.live.goal();
  assert.ok(g.result, 'the war ended');
  assert.deepEqual(g.result, s.result, 'reading the box every turn changed nothing (the same result as the world nobody looked at)');
  assert.deepEqual(g.prize, s.prize);
  assert.deepEqual(B.potCourse(g).final, g.prize.paid, 'after the result the box is the record\'s payout');
  assert.ok(new Set(seen).size >= 1);
});

// ------------------------------------------------------------------ the runner
test('flowRun: steps light in order; Skip / stop → the end at once; reduced motion → the end at once, no travel', () => {
  const mk = steps => {
    const els = Array.from({ length: steps }, (_, k) => ({ k, cls: new Set(), classList: null }));
    for (const e of els) e.classList = { add: c => e.cls.add(c) };
    // (verify-pot-stack-4-6: the flow's own Skip button, on the page until the flow ends; `focused`: it holds the focus)
    const skip = { removed: 0, remove() { skip.removed++; } }, look = { focused: 0, focus() { look.focused++; } };
    const root = { dataset: { pfSteps: String(steps) }, cls: new Set(), listeners: [], querySelectorAll: sel => els.filter(e => sel === `[data-pf-step="${e.k}"]`), addEventListener: (t, f) => root.listeners.push(f),
      querySelector: sel => (sel === '[data-pf="skip"]' && !skip.removed ? skip : null),
      ownerDocument: { activeElement: null, querySelector: sel => (sel === '#demo-result [data-dr="look"]' ? look : null) } };
    root.classList = { add: c => root.cls.add(c) };
    return { root, els, skip, look, lit: () => els.filter(e => e.cls.has('pf-on')).map(e => e.k) };
  };
  let timers = [];
  const setT = (f, ms) => { timers.push({ f, ms }); return timers.length; }, clearT = id => { timers[id - 1] = null; };
  const a = mk(4), ra = flowRun(a.root, { setT, clearT });
  let ended = 0;
  ra.start(() => { ended++; });
  assert.deepEqual(a.lit(), [0]);
  for (const t of [...timers].sort((x, y) => x.ms - y.ms).slice(0, 2)) t.f();
  assert.deepEqual(a.lit(), [0, 1, 2]);
  assert.equal(a.skip.removed, 0, 'the flow\'s Skip stays while it runs');
  ra.stop();
  assert.deepEqual(a.lit(), [0, 1, 2, 3]);
  assert.equal(a.root.dataset.pfDone, '1');
  assert.equal(ended, 1);
  // (verify-pot-stack-4-6) at the end the Skip is REMOVED, not only hidden: a hidden button stayed in the result screen's Tab
  // ring (goalhud.mjs resultKeys lists every button not disabled) and stopped it; without the focus on it nothing is refocused
  assert.equal(a.skip.removed, 1, 'the flow\'s Skip leaves the page at the end');
  assert.equal(a.look.focused, 0);
  ra.stop();
  assert.equal(ended, 1, 'once');
  assert.equal(a.skip.removed, 1, 'once');
  // Skip inside the flow
  timers = [];
  const b = mk(3), rb = flowRun(b.root, { setT, clearT });
  rb.start();
  b.root.ownerDocument.activeElement = b.skip;   // (pressed by keyboard: the Skip holds the focus)
  b.root.listeners[0]({ target: { closest: s => (s === '[data-pf="skip"]' ? {} : null) }, preventDefault() {} });
  assert.deepEqual(b.lit(), [0, 1, 2]);
  assert.ok(rb.done());
  assert.equal(b.skip.removed, 1);
  assert.equal(b.look.focused, 1, 'the focus the Skip held goes to "Keep looking"');
  // reduced motion
  timers = [];
  const c = mk(5), rc = flowRun(c.root, { still: true, setT, clearT });
  rc.start();
  assert.deepEqual(c.lit(), [0, 1, 2, 3, 4]);
  assert.equal(c.skip.removed, 1, 'reduced motion: the end at once, so no Skip is left');
  assert.ok(c.root.cls.has('pf-still'));
  assert.equal(timers.length, 0, 'no timer, no travel');
  assert.match(POTBOX_CSS, /@media \(prefers-reduced-motion:reduce\)\{[^}]*\.pf \[data-pf-step\]\{transition:none\}\.pf \.pf-arrow\.pf-on \.pf-coin\{animation:none\}/);
  flowRun(null).start();
});

// ------------------------------------------------------------------ the page's wiring
test('the page: goalhud asks the box for its second line; the result screen\'s prize row gets the flow (Skip ends it); lazy only', async () => {
  const w = await world({ seed: 1 });
  w.turns(5);
  const g = w.live.goal(), m = cardModel(g);
  // without the war's chunk: Pot PR 1's line exactly
  assert.match(cardHtml(m, TEXT.en), /<\/header><p class="dg-pot" data-pot="open"[^>]*>[^<]*<\/p><p class="dg-war-top"/);
  // with it: the box's second line right under the prize line — ui-trim-1217, owner r0ze 2026-12-17: only once somebody is on course (at turn 5
  //  nobody is: no line at all), so the line is checked with the course of a later turn
  const c5 = B.potCourse(g);
  if (!c5.leaders.length) { assert.equal(B.courseHtml(c5, { l: 'en', name, me: g.player }), ''); w.turns(30); }
  const g2 = w.live.goal(), c = B.potCourse(g2);
  assert.ok(c.leaders.length > 0, 'somebody is on course by turn 35');
  Object.assign(m, cardModel(g2));
  m.potCourse = B.courseHtml(c, { l: 'en', name, me: g2.player });
  assert.match(cardHtml(m, TEXT.en), /<\/header><p class="dg-pot" data-pot="open"[^>]*>[^<]*<\/p><p class="dg-pot dg-pot-course" data-pot="course"[^>]*>On course: [^<]*<\/p><p class="dg-war-top"/);
  const gh = src('goalhud.mjs');
  assert.match(gh, /const potCourseOf = t => globalThis\.__wyllsPotBox\?\.courseHtml\?\.\(t === TEXT\.en \? 'en' : 'ja'\);/);
  assert.match(gh, /m\.potCourse = potCourseOf\(t\);/);
  assert.match(gh, /course: m\.potCourse \?\? '' \}\) : '';/, 'no pot (the classic card) → no box line');
  assert.doesNotMatch(gh, /from '\.\/potbox/, 'goalhud (first load) imports nothing of the box');
  const wr = src('warresult-hud.mjs');
  assert.match(wr, /const potRow = stand\.querySelector\('\.dr-pot'\), fm = flowModel\(g\.prize\);/);
  assert.match(wr, /potRow\.insertAdjacentHTML\('afterend', flowHtml\(fm, \{ l, name, me, film: filmOn\(/);
  assert.match(wr, /runs = \[reveal, line, lapse, flow\];/, 'the result screen\'s Skip stops the flow too');
  const wv = src('warvisuals-hud.mjs');
  assert.match(wv, /startPotBox\(doc, \{ goal: \(\) => g, name, lang: L \}\);/);
  const pa = src('page-app.mjs');
  assert.doesNotMatch(pa, /potbox/, 'the page starts it only through the war\'s lazy chunks');
});
