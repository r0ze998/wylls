// leader-countdown-words (owner r0ze 2026-12-16 18:31 Q-V775-1 (a), inbox 2026-12-16-1831-r0ze-osusume-v775-rqs-dm1216.md;
// evidence reports/verify-pr775.md): #775 made the goal card's rival countdowns that are longer than the war say words.
// The same War screen still counted past the war in four more places — the goal card's leader strip badge ("‼ Dunmar
// about to win · 21 turns left" with 15 left), the top banner ("Dunmar wins by the flag castles in 21 turns / Stop the
// leader — every nation can see it"), the next-step button ("Dunmar is close to winning") and the map's turns-left disc
// over the rival's castle. They now read one flag, warvisuals.mjs lateToWin = #773's rule (clock.mjs pastWarTurns: = turns
// left → number, +1 → words) against #775's source (the goal record's own war.left). Counts that fit stay numbers and keep
// the push; outside the War (no turn terms) nothing changes.
// (r0ze 2026-12-27: "cannot win this way" / 「この道では勝てません」, and only when it is true. A count longer than the war says
// that the way cannot be completed; the ranking at the war's end may still make the same nation the winner by the same way — two
// of 36 matches did after "cannot win". Then the page says "may win in the final ranking" / 「最後の順位で勝つかも」: the war can still be won before.)
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { attachPacts } from '../screens/pactworld.mjs';
import * as C from '../../permutation-server/web/frontier/clock.mjs';
import * as WV from '../demo/src/warvisuals.mjs';
import { stripBadge, threatObjects, paintThreats } from '../demo/src/warvisuals-hud.mjs';
import * as N from '../demo/src/nextbtn.mjs';
import { createGuess } from '../demo/src/guesspin.mjs';

const NAMES = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'];
const JA = ['アスター', 'ボレアリス', 'シンダー', 'ダンマール', 'エンバー', 'フィヨルダル'];
const name = n => NAMES[n] ?? String(n);
const TURN = 12;
afterEach(() => { C.setTurnTerms(false); C.setWarLeft(null); });
const warOn = () => { C.setTurnTerms(true); C.setWarLeft(() => 999); };   // (the page's clock says something else: the record's left wins)

/** A page-like War (the war-visuals / war-next tests' world), seed 5, played to its end; the records of every turn. */
let M = null;
async function played() {
  if (M) return M;
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: TURN, delay: 3, landMs: 400, wall: () => real, goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, smallStart: true,
    seed: 5, war: true, pacts: ctx => attachPacts(ctx) });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000);
  assert.ok(live.testPlay.join(2, null)?.ok);
  const recs = [];
  for (let k = 0; k < 100; k++) { step(TURN * 1000); const g = JSON.parse(JSON.stringify(live.goal())); recs.push(g); if (g.result) break; }
  return (M = recs);
}
/** The first record where a rival is in check on the flag castles with a countdown, and that row. */
async function checkRec() {
  for (const g of await played()) {
    const r = WV.threatRows(g).find(x => x.level === 'check' && x.path === 'territory' && Number.isInteger(x.left) && x.left > 0 && !x.you);
    if (r) return { g, r };
  }
  assert.fail('a rival came into check on the flag castles in this match');
}
/** Record `g` with `left` turns still to play: the war's own count (the goal record's war.left, #775's source), and the match's length with it. */
const atLeft = (g, left) => ({ ...g, war: { ...g.war, left, rules: { ...g.war.rules, matchBells: g.turn - g.posted + left } } });
/** … in which the only thing nobody can lose any more is `share` of nation `by`'s great work: a way that gives less at the war's end cannot win on time either (demowar.mjs outOfReach). */
const withWork = (g, share, by) => ({ ...g, science: { ...g.science, known: g.science.known.map(() => 0) }, economy: { ...g.economy, sites: g.economy.sites.map(s => ({ ...s, share: s.nation === by ? share : 0 })) } });
const other = r => (r.nation === 0 ? 1 : 0);

test('lateToWin / threatRows: = the war\'s left → a number (late false), +1 → late; the record\'s war.left, not the page clock; off outside the War', async () => {
  const { g, r } = await checkRec();
  const L = r.left;
  warOn();
  for (const left of [L, L + 3]) assert.equal(WV.threatRows(atLeft(g, left)).find(x => x.path === 'territory').late, false, `${L} to win, ${left} left`);
  for (const left of [L - 1, 0]) assert.equal(WV.threatRows(atLeft(g, left)).find(x => x.path === 'territory').late, true, `${L} to win, ${left} left`);
  assert.equal(WV.lateToWin(atLeft(g, L), L), false);
  assert.equal(WV.lateToWin(atLeft(g, L - 1), L), true);
  assert.equal(WV.lateToWin(atLeft(g, 5), 0), false, '0 turns to a win is never late');
  assert.equal(WV.lateToWin(atLeft(g, 5), null), false, 'no countdown (science, the great work): never late');
  C.setTurnTerms(false);
  assert.equal(WV.threatRows(atLeft(g, 0)).find(x => x.path === 'territory').late, false, 'outside the War: numbers');
  // the stages carry the same flag (the map's objects and the banner's moments read them)
  warOn();
  const st = WV.livingStages(atLeft(g, L - 1));
  assert.equal(st.late.territory[r.nation], true);
  assert.equal(WV.livingStages(atLeft(g, L)).late.territory[r.nation], false);
});

test('the strip badge: = left → "about to win · N turns left"; +1 → "‼ Dunmar 3/3 · cannot win this way", or "may win in the final ranking" while that can still make it win (EN + JA), no count', async () => {
  const { g, r } = await checkRec();
  const L = r.left, who = name(r.nation);
  warOn();
  const row = a => WV.threatRows(a).find(x => x.path === 'territory');
  const fit = row(atLeft(g, L)), late = row(withWork(atLeft(g, L - 1), 0.95, other(r))), open = row(withWork(atLeft(g, L - 1), 0, other(r)));
  assert.deepEqual([fit.late, fit.out, late.late, late.out, open.late, open.out], [false, false, true, true, true, false]);
  const txt = h => h.replace(/<[^>]+>/g, '');
  assert.equal(txt(stripBadge(fit, { name, l: 'en' })), `‼${who} about to win · ${L} turn${L === 1 ? '' : 's'} left`);
  assert.equal(txt(stripBadge(fit, { name: n => JA[n], l: 'ja' })), `‼${JA[r.nation]} 勝利目前 · あと${L}ターン`);
  assert.doesNotMatch(stripBadge(fit, { name, l: 'en' }), /data-wf-late/);
  // (2026-12-30: the player's own in English was "You about to win", "You near a win"; a count or a place alone needs no colon)
  const own = (x, l = 'en') => txt(stripBadge({ ...x, you: true }, { name: n => (l === 'en' ? name(n) : JA[n]), l }));
  assert.deepEqual([own(fit), own({ ...fit, level: 'near' }), own({ ...fit, level: 'rising' }), own(late), own(fit, 'ja')],
    [`‼You: about to win · ${L} turn${L === 1 ? '' : 's'} left`, '◆You: near a win', '▲You: rising', '‼You 3/3 · cannot win this way', `‼あなた 勝利目前 · あと${L}ターン`]);
  const en = stripBadge(late, { name, l: 'en' }), ja = stripBadge(late, { name: n => JA[n], l: 'ja' });
  assert.equal(txt(en), `‼${who} 3/3 · cannot win this way`);
  assert.equal(txt(ja), `‼${JA[r.nation]} 3/3 · この道では勝てません`);
  assert.match(en, /data-wf="check" data-wf-late="1"/);
  const en2 = stripBadge(open, { name, l: 'en' }), ja2 = stripBadge(open, { name: n => JA[n], l: 'ja' });
  assert.equal(txt(en2), `‼${who} 3/3 · may win in the final ranking`);
  assert.equal(txt(ja2), `‼${JA[r.nation]} 3/3 · 最後の順位で勝つかも`);
  assert.doesNotMatch(en2, /data-wf-late/, 'a nation that may still win is not dimmed');
  for (const h of [en, ja, en2, ja2]) { assert.doesNotMatch(h, new RegExp(`\\b${L}\\b`)); assert.doesNotMatch(h, /about to win|勝利目前|turns? left|あと/); }
});

test('the top banner: = left → "wins … in N turns / Stop the leader"; +1 → words, the progress, no "Stop the leader", ranked as near (EN + JA)', async () => {
  const { g, r } = await checkRec();
  const L = r.left, who = name(r.nation);
  warOn();
  // the moment of crossing into check, as warEvents tells it from two looks' stages
  const before = { ...g, war: { ...g.war } }, ev = (left, share = null) => {
    const a = share === null ? atLeft(before, left) : withWork(atLeft(before, left), share, other(r)), s1 = WV.livingStages(a);
    const s0 = { ...s1, level: { ...s1.level, territory: s1.level.territory.map((x, n) => (n === r.nation ? 'near' : x)) } };
    return WV.warEvents({ ...a, pact: a.pact ?? { log: [] } }, { ...a, pact: a.pact ?? { log: [] } }, s0, s1).find(e => e.kind === 'check' && e.nation === r.nation);
  };
  const fitE = ev(L), lateE = ev(L - 1, 0.95), openE = ev(L - 1, 0);
  assert.deepEqual([fitE.late, fitE.out, lateE.late, lateE.out, openE.late, openE.out], [false, false, true, true, true, false]);
  const fit = WV.bannerWords(fitE, { name, l: 'en' }), late = WV.bannerWords(lateE, { name, l: 'en' }), lateJa = WV.bannerWords(lateE, { name: n => JA[n], l: 'ja' });
  assert.equal(fit.title, `${who} wins by the flag castles in ${L} turn${L === 1 ? '' : 's'}`);
  assert.equal(fit.sub, WV.WAR_TEXT.en.stop); assert.equal(fit.tone, 'check');
  assert.match(WV.bannerWords(fitE, { name: n => JA[n], l: 'ja' }).title, new RegExp(`${JA[r.nation]}が旗城で勝利まであと${L}ターン`));
  assert.equal(late.title, `${who} cannot win by the flag castles`);
  assert.equal(lateJa.title, `${JA[r.nation]}は、旗城の道では勝てません`);
  assert.equal(late.sub, '3/3'); assert.equal(lateJa.sub, '3/3');
  assert.equal(late.tone, 'near'); assert.equal(lateJa.tone, 'near');
  // … and while the final ranking can still make it the winner: what it is, and what decides — no "cannot win"
  const open = WV.bannerWords(openE, { name, l: 'en' }), openJa = WV.bannerWords(openE, { name: n => JA[n], l: 'ja' });
  assert.deepEqual([open.title, open.sub, open.tone], [`${who} is closing in on a win by the flag castles (3/3)`, 'may win in the final ranking', 'near']);
  assert.deepEqual([openJa.title, openJa.sub, openJa.tone], [`${JA[r.nation]}が旗城で勝利に近づいている（3/3）`, '最後の順位で勝つかも', 'near']);
  assert.equal(WV.bannerWords({ ...openE, own: true }, { name, l: 'en' }).title, 'You are closing in on a win by the flag castles (3/3)');
  for (const w of [late, lateJa, open, openJa]) assert.doesNotMatch(`${w.title} ${w.sub}`, /Stop the leader|首位を止めよう|\d+ turns?|あと\d/);
  // the player's own countdown past the war says words too
  assert.equal(WV.bannerWords({ ...lateE, own: true }, { name, l: 'en' }).title, 'You cannot win by the flag castles');
  assert.equal(WV.bannerWords({ ...lateE, own: true }, { name: n => JA[n], l: 'ja' }).title, 'あなたは、旗城の道では勝てません');
  // order: a check that fits outranks a betrayal; a late one does not (it is news, not the alarm)
  const betray = { kind: 'betray', bell: 1, a: 1, b: 4, own: false };
  assert.equal(WV.pickBanner([betray, fitE]).kind, 'check');
  assert.equal(WV.pickBanner([betray, lateE]).kind, 'betray');
  assert.equal(WV.pickBanner([lateE]).kind, 'check', 'alone it is still told');
});

// (lane6, the check of the branch, 2026-12-26) One castle short of the need no count has begun: a whole hold is still to come
test('a nation one castle short: "near a win" while a hold can still end before the war does; then the badge says the progress alone, and no banner is shown', async () => {
  const { g, r } = await checkRec(), hold = g.rules.holdBells, who = name(r.nation);
  warOn();
  const short = structuredClone(g);
  Object.assign(short.progress.find(x => x.nation === r.nation), { captured: 2, capturedLong: 2, reachAt: null });
  const row = left => WV.threatRows(atLeft(short, left)).find(x => x.path === 'territory'), txt = h => h.replace(/<[^>]+>/g, '');
  const banner = left => { const a = { ...atLeft(short, left), pact: { log: [] } }, s1 = WV.livingStages(a), s0 = { ...s1, level: { ...s1.level, territory: s1.level.territory.map((x, n) => (n === r.nation ? 'rising' : x)) } }; return WV.warEvents(a, a, s0, s1).filter(e => e.nation === r.nation && e.path === 'territory'); };
  assert.deepEqual([row(hold).level, row(hold).nation, row(hold).late, row(hold).left], ['near', r.nation, false, null]);
  assert.equal(txt(stripBadge(row(hold), { name, l: 'en' })), `◆${who} near a win`);
  assert.equal(WV.bannerWords(banner(hold)[0], { name, l: 'en' }).title, `${who} is closing in on a win by the flag castles (2/3)`);
  assert.equal(row(hold - 1).late, true);
  assert.equal(txt(stripBadge(row(hold - 1), { name, l: 'en' })), `◆${who} 2/3`, 'no "near a win"; and no "cannot win": the last ranking may still name it');
  assert.equal(txt(stripBadge(row(hold - 1), { name: n => JA[n], l: 'ja' })), `◆${JA[r.nation]} 2/3`);
  assert.match(stripBadge(row(hold - 1), { name, l: 'en' }), /data-wf="near" data-wf-late="1"/);
  assert.deepEqual(banner(hold - 1), []);
  C.setTurnTerms(false);
  assert.equal(row(0).late, false, 'outside the War: as it was');
});

test('the map disc: = left → the number over the castle; +1 → no disc (the toothed ring stays, no "!" either)', async () => {
  const { g, r } = await checkRec();
  const L = r.left;
  warOn();
  const drawnTexts = g2 => {
    const st = WV.livingStages(g2), objs = threatObjects(g2, st, WV.threatsNow(g2), 'en').filter(o => o.nation === r.nation && o.path === 'territory' && o.level === 'check');
    assert.ok(objs.length, 'the rival\'s held castles are marked');
    const texts = [];
    const ctx = new Proxy({ fillText: s => texts.push(String(s)), strokeText: () => {}, measureText: s => ({ width: String(s).length * 8 }) }, { get: (o, k) => (k in o ? o[k] : () => {}), set: () => true });
    paintThreats(ctx, objs, { px: 1 });
    return { objs, texts };
  };
  const fit = drawnTexts(atLeft(g, L)), late = drawnTexts(atLeft(g, L - 1));
  assert.ok(fit.objs.every(o => o.late === false) && late.objs.every(o => o.late === true));
  assert.ok(fit.texts.includes(String(L)), `the disc says ${L}: ${fit.texts}`);
  assert.deepEqual(late.texts.filter(s => s === String(L) || s === '!'), [], `no count and no "!": ${late.texts}`);
});

test('the next-step button: a rival in check is urgent at = left ("close to winning" / 「勝利目前」); not at +1 (EN + JA)', async () => {
  const { g, r } = await checkRec();
  const L = r.left;
  warOn();
  const page = { joined: true, items: [], paths: [], guess: createGuess('persona'), secsLeft: 7, name };
  const threat = left => N.nextSteps(atLeft(g, left), page).filter(s => s.sub === 'threat' && s.nation === r.nation);
  const fit = threat(L);
  assert.equal(fit.length, 1);
  assert.match(fit[0].label.en, new RegExp(`^${name(r.nation)} is close to winning`));
  assert.match(fit[0].label.ja, /勝利目前/);
  assert.deepEqual(threat(L - 1), []);
  assert.deepEqual(threat(0), []);
  // outside the War (no turn terms): as before
  C.setTurnTerms(false);
  assert.equal(threat(0).length, 1);
});
