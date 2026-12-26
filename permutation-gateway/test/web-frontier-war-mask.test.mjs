// THE WAR's MASKED RULERS + MASK-OFF (Pot PR 5, owner r0ze 2026-12-13 18:09 JST + Q-2 (a) 18:29; spec ch.3 「1×3設計」 ③ 仮面の
// 信用履歴 / 「仮面の札」 and ch.6 「12/13追加」 Pot PR 5): during the match every other seat is masked — its card shows ONLY its
// alliance fulfilment rate and its matches played (0 matches: "0 matches" / 「0戦」 and NO rate); the persona and person / AI stay
// hidden until the end. The rate shown = Pot PR 2's seeded simulated past (PERSONA_REP, one config) + this match's ENDED
// alliances (demopact.mjs tally) — screens/demopersona.mjs maskedRep, Q-POT5-2 ★. At the end the masks come off (the pinned
// nations first, the ally last) and the result shows every seat's rate change and the prize's story (shares made / void / passed on).
// Keyless: the sample world is made with the keyless viewer and signs nothing; the player joins through the world's test door.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { attachPacts } from '../screens/pactworld.mjs';
import * as PA from '../screens/demopact.mjs';
import * as PE from '../screens/demopersona.mjs';
import * as GP from '../demo/src/guesspin.mjs';
import * as WR from '../demo/src/warresult.mjs';
import * as WM from '../demo/src/warmask.mjs';
import { stripRowHtml, pactCardModel, pactCardHtml } from '../demo/src/warpact-hud.mjs';

const TURN = 12;
/** A page-like war world on a hand-moved clock, the player joined as `nation`. */
async function world({ seed = 1, nation = 2 } = {}) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: TURN, delay: 3, landMs: 400, wall: () => real, goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, smallStart: true, seed, war: true, pacts: attachPacts });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000);
  assert.ok(live.testPlay.join(nation, null).ok);
  const post = async body => { const r = await live.relay('POST', '/gw/f/sample/pact', body); return r?.body ?? r; };
  return { live, step, post, turn: () => step(TURN * 1000) };
}
const NAMES = Object.values(PE.PERSONA_NAMES.en).concat(Object.values(PE.PERSONA_NAMES.ja));
/** Any persona id or name in `s` ("裏切り者の印", the traitor's mark, is not the persona's name). */
const personaIn = s => {
  const t = String(s).replaceAll('裏切り者の印', '');
  return [...PE.PERSONA_IDS, ...NAMES].filter(w => (/^[a-z]+$/.test(w) ? new RegExp(`\\b${w}\\b`, 'i').test(t) : t.includes(w)));
};

// ------------------------------------------------------------------ the rule (pure)
test('maskedRep: 0 matches → "0 matches" and NO rate; nothing ended → exactly the past rate; ended alliances join the past; +1 match at the end', () => {
  assert.deepEqual(PE.maskedRep({ rate: null, matches: 0 }), { rate: null, matches: 0, ended: 0 });
  assert.deepEqual(PE.maskedRep(null), { rate: null, matches: 0, ended: 0 });
  // the player while the match runs: still 0 matches, no rate, whatever it kept or broke
  assert.equal(PE.maskedRep({ rate: null, matches: 0 }, { fulfilled: 3, broke: 1 }).rate, null);
  for (let r = 45; r <= 98; r++) for (const m of [8, 24, 40]) assert.equal(PE.maskedRep({ rate: r, matches: m }, { fulfilled: 0, broke: 0, open: 2 }).rate, r, 'standing alliances move nothing');
  // 74 % over 12 matches = 24 alliances (formedPerMatch 2): one broken → (17.76 + 0) / 25 = 71 %; one kept → 18.76 / 25 = 75 %
  assert.equal(PE.PERSONA_REP.formedPerMatch, 2);
  assert.deepEqual(PE.maskedRep({ rate: 74, matches: 12 }, { fulfilled: 0, broke: 1 }), { rate: 71, matches: 12, ended: 1 });
  assert.deepEqual(PE.maskedRep({ rate: 74, matches: 12 }, { fulfilled: 1, broke: 0 }), { rate: 75, matches: 12, ended: 1 });
  assert.deepEqual(PE.maskedRep({ rate: 74, matches: 12 }, { fulfilled: 1, broke: 0 }, { over: true }), { rate: 75, matches: 13, ended: 1 });
  // a short past moves more than a long one
  const short = PE.maskedRep({ rate: 80, matches: 8 }, { fulfilled: 0, broke: 1 }).rate, long = PE.maskedRep({ rate: 80, matches: 40 }, { fulfilled: 0, broke: 1 }).rate;
  assert.ok(short < long && long < 80, `${short} < ${long} < 80`);
  // the player at the end: 1 match and this match's rate; no alliance → 1 match, still no rate
  assert.deepEqual(PE.maskedRep({ rate: null, matches: 0 }, { fulfilled: 2, broke: 1 }, { over: true }), { rate: 67, matches: 1, ended: 3 });
  assert.deepEqual(PE.maskedRep({ rate: null, matches: 0 }, { fulfilled: 0, broke: 0 }, { over: true }), { rate: null, matches: 1, ended: 0 });
});

test('the words: "kept 92% of alliances · 24 matches" / 「同盟履行率92%・24戦」; 0 matches: "0 matches" / 「0戦」 and no % anywhere', () => {
  assert.equal(WM.repLong({ rate: 92, matches: 24 }, 'en'), 'kept 92% of alliances · 24 matches');
  assert.equal(WM.repLong({ rate: 92, matches: 24 }, 'ja'), '同盟履行率92%・24戦');
  assert.equal(WM.repLong({ rate: 92, matches: 1 }, 'en'), 'kept 92% of alliances · 1 match');
  for (const r of [{ rate: null, matches: 0 }, { rate: 77, matches: 0 }, null]) {
    assert.equal(WM.repLong(r, 'en'), '0 matches');
    assert.equal(WM.repLong(r, 'ja'), '0戦');
    if (r === null) continue;
    for (const l of ['en', 'ja']) for (const html of [WM.seatMiniHtml(1, r, l), WM.seatCardHtml(1, r, l), WM.seatTagHtml(1, r, l)]) {
      assert.ok(!/data-wm-rate|\d%/.test(html.replace(/title="[^"]*"/g, '')), `0 matches shows no rate: ${html}`);
      assert.match(html, l === 'en' ? /0 matches/ : /0戦/);
    }
  }
  // before the world deals the seats their past (no pact.rep yet): no seat card at all — never a false "0 matches"
  assert.equal(WM.seatRep({ pact: { fulfil: [] } }, 1), null);
  assert.equal(WM.seatMiniHtml(1, null, 'en'), '');
  const card = WM.seatCardHtml(3, { rate: 92, matches: 24 }, 'en');
  assert.match(card, /data-wm-seat="3" data-wm-matches="24" data-wm-rate="92"/);
  assert.match(card, />92%</); assert.match(card, />24 matches</);
  assert.match(card, /<svg class="wm-mask"[^>]*aria-hidden="true"/, 'the ivory half-mask');
  assert.match(WM.maskSvg(), /fill="#f4efe0"/);
  assert.ok(!/style=/.test(WM.maskSvg()), 'attributes only (CSP)');
  for (const l of ['en', 'ja']) assert.deepEqual(personaIn(JSON.stringify(WM.MASK_TEXT[l])), [], 'no persona word in the mask\'s words');
  assert.ok(!/\b(AI|human|person)\b|人間/.test(JSON.stringify(WM.MASK_TEXT)), 'the mask says neither person nor AI');
});

test('the ranges (Q-2 (a)): overlapping, matches 8–40, the same seed = the same numbers, a seat\'s numbers inside its persona\'s range', async () => {
  const ids = Object.keys(PE.PERSONA_REP.rate), R = PE.PERSONA_REP.rate;
  for (const a of ids) assert.ok(ids.some(b => b !== a && R[a][0] <= R[b][1] && R[b][0] <= R[a][1]), `${a} overlaps another`);
  // every persona's range shares most of its values with another persona's
  for (const a of ids) {
    let shared = 0;
    for (let r = R[a][0]; r <= R[a][1]; r++) if (ids.some(b => b !== a && r >= R[b][0] && r <= R[b][1])) shared++;
    assert.ok(shared / (R[a][1] - R[a][0] + 1) >= 0.5, `${a}: ${shared} of its values are another persona's too`);
  }
  const a = await world({ seed: 7 }), b = await world({ seed: 7 }), c = await world({ seed: 8 });
  for (let k = 0; k < 3; k++) { a.turn(); b.turn(); c.turn(); }
  const ra = a.live.goal().pact.rep, rb = b.live.goal().pact.rep, rc = c.live.goal().pact.rep;
  assert.deepEqual(ra, rb, 'the same war seed, the same numbers');
  assert.notDeepEqual(ra, rc, 'another seed, other numbers');
  assert.deepEqual(ra[2], { rate: null, matches: 0 }, 'the player: 0 matches, no rate');
  // the numbers sit inside the dealt persona's range (read after the end)
  for (const w of [a, c]) {
    while (!w.live.goal().result) w.turn();
    const rep = w.live.goal().pact.rep;
    for (const n of [0, 1, 3, 4, 5]) {
      const id = w.live.persona(n), [lo, hi] = R[id];
      assert.ok(rep[n].rate >= lo && rep[n].rate <= hi && rep[n].matches >= 8 && rep[n].matches <= 40, `${n} ${id} ${JSON.stringify(rep[n])}`);
    }
  }
});

test('repHistory: a step where an alliance ended (betray / kept), the end (+1 match); the last step = maskedRep of the end tally', () => {
  const st = Object.assign(PA.createPacts(), { posted: 100 });
  const ally = (a, b, share, bell) => PA.answer(st, { id: PA.offer(st, { from: a, to: b, kind: 'ally', share, bell }).offer.id, by: b, yes: true, bell }).pact;
  const p01 = ally(0, 1, 35, 111), p34 = ally(3, 4, 20, 112);
  ally(2, 5, 50, 113);
  PA.betray(st, { id: p01.id, by: 1, bell: 121 });
  PA.step(st, p34.end);
  const past = [{ rate: 90, matches: 20 }, { rate: 60, matches: 10 }, { rate: null, matches: 0 }, { rate: 80, matches: 30 }, { rate: 70, matches: 8 }, { rate: 75, matches: 16 }];
  const h = PE.repHistory(past, st.log, { posted: 100, end: 175 });
  assert.equal(h.length, 6);
  for (const r of h) { assert.equal(r.steps[0].T, 0); assert.equal(r.steps[0].why, 'start'); assert.equal(r.steps.at(-1).why, 'end'); assert.equal(r.steps.at(-1).T, 75); }
  // 1 betrayed at T21: its rate fell; 0 kept that alliance (the partner's betrayal is not its own)
  const s1 = h[1].steps.find(x => x.why === 'betray');
  assert.equal(s1.T, 21);
  assert.ok(s1.rate < 60, `the betrayer fell: ${s1.rate}`);
  assert.equal(h[0].steps.find(x => x.T === 21).why, 'kept');
  assert.ok(h[0].steps.find(x => x.T === 21).rate >= 90);
  // 3–4 ran out: kept by both
  assert.ok(h[3].steps.some(x => x.why === 'kept') && h[4].steps.some(x => x.why === 'kept'));
  // the player (2): no rate the whole match (0 matches), 1 match at the end with the alliance standing then → kept → 100 %
  assert.ok(h[2].steps.slice(0, -1).every(x => x.rate === null && x.matches === 0));
  assert.deepEqual(h[2].to, { rate: 100, matches: 1 });
  const fin = PA.tally(st.log, { over: true });
  for (let n = 0; n < 6; n++) {
    const want = PE.maskedRep(past[n], fin[n], { over: true });
    assert.deepEqual(h[n].to, { rate: want.rate, matches: want.matches }, `seat ${n}`);
    assert.equal(h[n].from.matches, past[n].matches);
  }
  assert.deepEqual(PE.repHistory(past, st.log, { posted: 100, end: 175 }), h, 'the same log, the same steps');
});

// ------------------------------------------------------------------ the world, during the match
test('during the match: the persona is never readable — not in the goal record, the pact record, the log, the strip, the pact card nor its attributes', async () => {
  const w = await world({ seed: 6 });
  let betrayed = false;
  for (let k = 0; k < 70 && !w.live.goal().result; k++) {
    w.turn();
    const g = w.live.goal();
    if (g.result) break;
    if (k % 6 === 0) {
      assert.deepEqual(personaIn(JSON.stringify(g)), [], `T${g.pact?.T}: the goal record names no persona`);
      assert.deepEqual(personaIn(JSON.stringify(w.live.pact())), [], 'the pact record names no persona');
      assert.deepEqual(personaIn(JSON.stringify(w.live.pactLog())), [], 'the full pact log names no persona');
      assert.equal(JSON.stringify(g).includes('"personas"'), false);
      for (let n = 0; n < 6; n++) assert.equal(w.live.persona(n), null, 'persona(n) null during the match');
      assert.equal(w.live.war.frames(), null);
      for (const l of ['en', 'ja']) {
        const html = stripRowHtml(g, { name: n => `N${n}`, l }) + [0, 1, 3, 4, 5].map(n => pactCardHtml(pactCardModel(g, n, { name: x => `N${x}`, l }), l)).join('');
        assert.deepEqual(personaIn(html.replace(/data-wp-phrase="[^"]*"/g, '')), [], `${l}: the strip and the cards name no persona`);
        assert.ok(!/data-[a-z-]*persona/.test(html), 'no persona attribute');
      }
    }
    // (the masked numbers on the page = maskedRep of the record's past and this match's tally, every seat)
    for (const n of [0, 1, 3, 4, 5]) {
      const want = PE.maskedRep(g.pact.rep[n], g.pact.fulfil[n]), got = WM.seatRep(g, n);
      assert.deepEqual(got, want);
      assert.equal(got.matches, g.pact.rep[n].matches, 'this match is not counted until it is over');
    }
    assert.deepEqual(WM.seatRep(g, 2), { rate: null, matches: 0, ended: WM.seatRep(g, 2).ended }, 'the player: 0 matches, no rate');
    if (!betrayed && g.pact.log.some(x => x.kind === 'betray' && x.what === 'ally')) betrayed = true;
  }
  assert.ok(betrayed, 'a betrayal happened (seed 6)');
});

test('the strip and the pact card: the mask on every rival flag, ONLY the rate and matches; a 0-match seat shows "0 matches" and no rate', async () => {
  const w = await world({ seed: 1 });
  for (let k = 0; k < 14; k++) w.turn();
  const g = w.live.goal();
  g.pact.rep[4] = { rate: null, matches: 0 };       // (a seat with no past — e.g. a newcomer at a real table)
  for (const l of ['en', 'ja']) {
    const html = stripRowHtml(g, { name: n => `N${n}`, l });
    assert.equal((html.match(/class="wp-mask"/g) ?? []).length, 5, 'the five rival flags are masked');
    assert.equal((html.match(/class="wp-seat"/g) ?? []).length, 5);
    for (const n of [0, 1, 3, 5]) {
      const r = WM.seatRep(g, n);
      assert.match(html, new RegExp(`data-wm-seat="${n}" data-wm-matches="${r.matches}" data-wm-rate="${r.rate}"`));
    }
    assert.match(html, /data-wm-seat="4" data-wm-matches="0"(?! data-wm-rate)/);
    assert.match(html, l === 'en' ? /data-wm-seat="4"[^>]*><span>0 matches<\/span>/ : /data-wm-seat="4"[^>]*><span>0戦<\/span>/);
    assert.ok(!/data-pact-nation="2"/.test(html), 'not the player\'s own flag');
    const m = pactCardModel(g, 1, { name: n => `N${n}`, l }), card = pactCardHtml(m, l);
    assert.match(card, /class="wm-card" data-wm-seat="1"/);
    assert.match(card, l === 'en' ? /Masked ruler/ : /仮面の支配者/);
    const seat = card.match(/<div class="wm-card"[\s\S]*?<\/div>/)[0].replace(/<svg[\s\S]*?<\/svg>/, '').replace(/title="[^"]*"/, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const r1 = WM.seatRep(g, 1);
    assert.equal(seat, l === 'en' ? `Masked ruler ${r1.rate}% ${r1.matches} matches` : `仮面の支配者 ${r1.rate}% ${r1.matches}戦`, 'the masked card: only the rate and the matches');
    const zero = pactCardHtml(pactCardModel(g, 4, { name: n => `N${n}`, l }), l).match(/<div class="wm-card"[\s\S]*?<\/div>/)[0];
    assert.ok(!/data-wm-rate|wm-rate/.test(zero));
  }
});

// ------------------------------------------------------------------ the Mask-Off
test('Mask-Off: the pinned nations turn first, the ally last; each front is masked with its rate, each back its persona and rate change', async () => {
  const w = await world({ seed: 6 });
  while (!w.live.goal().result) w.turn();
  const g = w.live.goal(), log = w.live.pactLog(), personas = [0, 1, 2, 3, 4, 5].map(n => w.live.persona(n));
  const hist = PE.repHistory(g.pact.rep, log, { posted: g.posted, end: g.result.bell });
  // the record's end tally agrees with the history's end
  for (let n = 0; n < 6; n++) assert.deepEqual(hist[n].to, (({ rate, matches }) => ({ rate, matches }))(PE.maskedRep(g.pact.rep[n], g.pact.fulfil[n], { over: true })), `seat ${n}`);
  for (let n = 0; n < 6; n++) assert.equal(hist[n].to.matches, (g.pact.rep[n].matches ?? 0) + 1, 'one more match played');
  const ally = GP.allyOf(log, 2), others = [0, 1, 3, 4, 5].filter(n => n !== ally);
  let guess = GP.createGuess();
  guess = GP.setPin(guess, others[3], 'expander');
  guess = GP.setPin(guess, others[1], 'mediator');
  if (ally !== null) guess = GP.setPin(guess, ally, 'oathkeeper');
  const m = WR.revealModel({ me: 2, personas, guess, log, hist });
  const order = m.cards.slice(1).map(c => c.nation);
  assert.deepEqual(order.slice(0, 2), [others[1], others[3]].sort((a, b) => a - b), 'the pinned nations first');
  if (ally !== null) assert.equal(order.at(-1), ally, 'the ally last, pinned or not');
  for (const c of m.cards) assert.deepEqual(c.rep, { from: hist[c.nation].from, to: hist[c.nation].to });
  for (const l of ['en', 'ja']) {
    const html = WR.revealHtml(m, l, { name: n => `N${n}` });
    const fronts = [...html.matchAll(/<div class="dw-face dw-front"[\s\S]*?<\/div>/g)].map(x => x[0]);
    assert.equal(fronts.length, 5);
    for (const f of fronts) {
      assert.match(f, /class="wm-mask"/, 'masked');
      assert.deepEqual(personaIn(f.replace(/<small class="dw-mpin">[^<]*<\/small>/, '')), [], 'the front names no persona (the pin is the player\'s own note)');
    }
    assert.equal((html.match(/class="dw-rep"/g) ?? []).length, 6, 'every card says its rate change (the player\'s too)');
    const you = html.match(/<li class="dw-card dw-you"[\s\S]*?<\/li>/)[0];
    assert.match(you, l === 'en' ? /0 → 1 match/ : /0 → 1戦/);
  }
  const rates = WR.ratesHtml(hist, 'en', { name: n => `N${n}`, me: 2 });
  assert.equal((rates.match(/<li data-dw-rates=/g) ?? []).length, 6);
  for (const h of hist) assert.match(rates, new RegExp(`data-dw-rates="${h.nation}" data-dw-rate-from="${h.from.rate ?? ''}" data-dw-rate-to="${h.to.rate ?? ''}" data-dw-m-from="${h.from.matches}" data-dw-m-to="${h.to.matches}"`));
  const broke = log.filter(x => x.kind === 'betray' && x.what === 'ally');
  for (const n of new Set(broke.map(x => x.a))) assert.ok(hist[n].steps.some(s => s.why === 'betray'), `seat ${n}'s betrayal is a step`);
  assert.match(WR.ratesHtml(hist, 'ja', { name: n => `N${n}`, me: 2 }), /履行率の変化/);
});

test('the prize\'s story on the timeline: shares made, void at a betrayal (with the betrayer\'s rate), ended by run-out / the last bell, the prize from Wylls won and the shares paid', async () => {
  const w = await world({ seed: 6 });
  while (!w.live.goal().result) w.turn();
  const g = w.live.goal(), log = w.live.pactLog();
  const hist = PE.repHistory(g.pact.rep, log, { posted: g.posted, end: g.result.bell });
  const ev = WR.timelineModel({ me: 2, log, frames: w.live.war.frames(), castles: g.castles, result: g.result, posted: g.posted, hist, pot: g.prize });
  assert.equal(ev.at(-1).kind, 'result');
  for (const e of ev.filter(x => x.kind === 'pact')) assert.ok(PA.SHARE_PCTS.includes(e.share), 'every alliance carries its share');
  const bet = ev.filter(e => e.kind === 'betray');
  assert.equal(bet.length, log.filter(x => x.kind === 'betray').length);
  const allyBet = bet.filter(e => e.share);
  assert.ok(allyBet.length > 0);
  for (const e of allyBet) {
    assert.ok(e.rate && e.rate.to.rate <= e.rate.from.rate, `the betrayer's rate fell (${JSON.stringify(e.rate)})`);
    assert.match(WR.eventText(e, 'en', n => `N${n}`), new RegExp(`^N${e.a} betrayed N${e.b} — the ${e.share}% share is void · N${e.a}: \\d+% → \\d+%$`));
    assert.match(WR.eventText(e, 'ja', n => `N${n}`), new RegExp(`取り分${e.share}%は無効・N${e.a}：\\d+% → \\d+%$`));
  }
  // (verify-pot-stack-4-6) a betrayer WITHOUT a rate — the player's own seat, 0 matches until the end — gets no rate words
  // ("N2: — → —" said nothing); with a rate on one side the words stay
  const norate = { kind: 'betray', a: 2, b: 4, share: 50, rate: { from: { rate: null, matches: 0 }, to: { rate: null, matches: 0 } } };
  assert.equal(WR.eventText(norate, 'en', n => `N${n}`), 'N2 betrayed N4 — the 50% share is void');
  assert.equal(WR.eventText(norate, 'ja', n => `N${n}`), 'N2がN4を裏切った。取り分50%は無効');
  assert.match(WR.eventText({ ...norate, rate: { from: { rate: null, matches: 0 }, to: { rate: 67, matches: 1 } } }, 'en', n => `N${n}`), /· N2: — → 67%$/);
  assert.equal(ev.filter(e => e.kind === 'expire').length, log.filter(x => x.kind === 'expire' && x.what === 'ally' && x.pact !== undefined).length, 'every alliance that ran out');
  const lb = log.find(x => x.kind === 'last-bell');
  if (lb) { const e = ev.find(x => x.kind === 'last-bell'), k = lb.ended.filter(x => x.what === 'ally').length; assert.equal(e.shares ?? 0, k); if (k) assert.match(WR.eventText(e, 'en'), new RegExp(`${k} shares? void`)); }
  const res = ev.at(-1);
  assert.deepEqual(res.pot.winners, g.prize.winners);
  const txt = WR.eventText(res, 'en', n => `N${n}`);
  assert.match(txt, new RegExp(` — ${g.prize.winners.map(n => `N${n}`).join(' and ')} won the prize from Wylls \\(100\\)`));
  assert.doesNotMatch(txt, /took the pot|takes all|\bpot\b/);
  assert.ok(!/USDC/.test(WR.timelineHtml(ev, 'en', { name: n => `N${n}` }) + WR.timelineHtml(ev, 'ja', { name: n => `N${n}` })), 'no currency word on the timeline (filming mode too)');
  assert.match(WR.timelineHtml(ev, 'ja', { name: n => `N${n}` }), /賞金の流れの年表/);
  // a synthetic paid prize with a share: the result says the share passed on
  const e2 = { ...res, pot: { winners: [0], total: 100_000_000, moves: [{ from: 0, to: 1, pct: 35, amt: 35_000_000 }] } };
  assert.match(WR.eventText(e2, 'en', n => `N${n}`), /N0 won the prize from Wylls \(100\); shares paid: N0 → N1 35% \(35\)$/);
  assert.match(WR.eventText(e2, 'ja', n => `N${n}`), /N0がWyllsの賞金（100）を獲得。取り分の支払い：N0 → N1 35% \(35\)$/);
});
