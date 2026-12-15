// THE WAR's 1×3 VARIABLE ALLIANCE SHARE (Pot PR 2, owner r0ze 2026-12-13 18:09 JST + Q-1 (a) 18:29; spec ch.3 「1×3設計：可変
// 取り分契約外交と仮面の信用履歴」): an alliance offer carries share_pct ∈ {20, 35, 50} (the fixed 25 % is gone); the pact keeps
// it (an extension does not change it), a betrayal voids it, the T60 last bell ends it; the alliances standing at the
// result pass their shares through demopot.mjs applyShares (a share divides the PRIZE FROM WYLLS — owner 2026-12-15, r0ze 22:48 Q-OM-1 (a):
// the winner shares the Wylls prize with its allies as promised; nobody pays in); each seat's alliance fulfilment is counted (fulfilled ÷ formed)
// and every AI seat shows a simulated past (rate + matches, one config). Keyless: the sample world is made with the keyless
// viewer and signs nothing; the player joins through the world's own test instruction.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { attachPacts } from '../screens/pactworld.mjs';
import * as PA from '../screens/demopact.mjs';
import * as PE from '../screens/demopersona.mjs';
import * as DP from '../screens/demopot.mjs';

const TURN = 12, U = DP.USDC_UNIT;
/** A page-like war world on a hand-moved clock, the player joined as `nation`. `war`: the option (true or overrides). */
async function world({ seed = 1, war = true, nation = 2 } = {}) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: TURN, delay: 3, landMs: 400, wall: () => real, goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, smallStart: true, seed, war, pacts: attachPacts });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000);
  assert.ok(live.testPlay.join(nation, null).ok);
  const post = async body => { const r = await live.relay('POST', '/gw/f/sample/pact', body); return r?.body ?? r; };
  return { live, step, post, turns: n => { for (let k = 0; k < n; k++) step(TURN * 1000); }, toResult: (max = 90) => { for (let k = 0; k < max && !live.goal().result; k++) step(TURN * 1000); return live.goal(); } };
}
/** A fresh pure state posted at bell 100. */
const fresh = () => Object.assign(PA.createPacts(), { posted: 100 });
/** An alliance a–b with `share` made at `bell` (offer + accept). */
const ally = (st, a, b, share, bell) => PA.answer(st, { id: PA.offer(st, { from: a, to: b, kind: 'ally', share, bell }).offer.id, by: b, yes: true, bell }).pact;

// ------------------------------------------------------------------ the pure rule
test('share_pct: an alliance offer needs 20, 35 or 50 (a number); missing / other → BadShare; truce and joint carry none', () => {
  assert.deepEqual([...PA.SHARE_PCTS], [20, 35, 50]);
  assert.equal(PA.SHARE_PCTS, DP.SHARE_PCTS, 'one list (demopot.mjs)');
  const st = fresh();
  for (const bad of [null, undefined, 25, 0, 100, '35', 35.5, -20]) {
    const r = PA.offer(st, { from: 2, to: 0, kind: 'ally', share: bad, bell: 110 });
    assert.equal(r.code, 'BadShare', String(bad));
    assert.equal(r.why.en, 'Pick a share: 20%, 35% or 50%');
    assert.equal(r.why.ja, '取り分を20%・35%・50%から選んでください');
  }
  assert.equal(st.offers.length, 0);
  for (const [to, share] of [[0, 20], [1, 35], [3, 50]]) {
    const r = PA.offer(st, { from: 2, to, kind: 'ally', share, bell: 110 });
    assert.ok(r.ok);
    assert.equal(r.offer.share, share);
  }
  assert.deepEqual(st.log.filter(x => x.kind === 'offer').map(x => x.share), [20, 35, 50]);
  const t = PA.offer(st, { from: 2, to: 4, kind: 'truce', share: 50, bell: 110 });
  assert.ok(t.ok);
  assert.equal('share' in t.offer, false, 'a truce has no share');
  // the earlier gates still come first (the T10 gate before the share)
  assert.equal(PA.offer(fresh(), { from: 2, to: 0, kind: 'ally', bell: 105 }).code, 'TooEarly');
});

test('the pact keeps its share; an extension does not change it (to change it: re-offer after the end)', () => {
  const st = fresh();
  const p = ally(st, 2, 0, 50, 110);
  assert.equal(p.share, 50);
  assert.equal(PA.pactOf(st, 2, 0, 111).share, 50);
  assert.equal(PA.offer(st, { from: 2, to: 0, kind: 'ally', share: 20, bell: 111 }).code, 'Already', 'no new share while allied');
  assert.ok(PA.extend(st, { id: p.id, by: 2, bell: 128 }).ok);
  const e = PA.extend(st, { id: p.id, by: 0, bell: 128 });
  assert.ok(e.extended);
  assert.equal(e.pact.share, 50);
  assert.equal(e.pact.end, 150);
  assert.deepEqual(PA.liveShares(st, 140), [{ from: 0, to: 2, pct: 50, pact: p.id }, { from: 2, to: 0, pct: 50, pact: p.id }]);
  PA.step(st, 150);
  assert.equal(PA.pactOf(st, 2, 0, 150), null, 'ran out');
  assert.deepEqual(PA.liveShares(st, 150), []);
  assert.ok(PA.offer(st, { from: 2, to: 0, kind: 'ally', share: 20, bell: 150 }).ok, 'a new offer with another share after the end');
  // an alliance over a truce carries the alliance's share
  const s2 = fresh();
  PA.answer(s2, { id: PA.offer(s2, { from: 1, to: 3, kind: 'truce', bell: 110 }).offer.id, by: 3, yes: true, bell: 110 });
  assert.equal(ally(s2, 3, 1, 35, 112).share, 35);
});

test('betrayal voids the share; the last bell ends every share (no mark)', () => {
  const st = fresh();
  const p = ally(st, 2, 0, 35, 110), q = ally(st, 1, 3, 50, 110);
  assert.equal(PA.liveShares(st, 112).length, 4);
  const b = PA.betray(st, { id: p.id, by: 0, bell: 112 });
  assert.ok(b.ok);
  assert.equal(st.log.at(-1).share, 35, 'the betrayal\'s log names the voided share');
  assert.deepEqual(PA.liveShares(st, 112).map(x => x.pact), [q.id, q.id]);
  // T60 (q runs out at 130 — kept; an alliance made at T45 is ended by the bell)
  for (let bell = 113; bell < 145; bell++) PA.step(st, bell);
  ally(st, 4, 5, 50, 145);
  for (let bell = 145; bell <= 160; bell++) PA.step(st, bell);
  assert.deepEqual(PA.liveShares(st, 160), []);
  const lb = st.log.find(x => x.kind === 'last-bell');
  assert.ok(lb);
  assert.deepEqual(lb.ended.filter(e => e.what === 'ally').map(e => e.share), [50]);
  // after the match is over a pact can no longer be broken or extended
  const s2 = fresh(), r = ally(s2, 2, 0, 20, 110);
  s2.ended = true;
  assert.equal(PA.betray(s2, { id: r.id, by: 2, bell: 111 }).code, 'Over');
  assert.equal(PA.extend(s2, { id: r.id, by: 2, bell: 128 }).code, 'Over');
});

test('fulfilment counting (spec ch.3): kept unless you betrayed it — betrayal, running out, the last bell, the match\'s end; rate = fulfilled ÷ formed', () => {
  const st = fresh();
  const a = ally(st, 0, 1, 35, 110);          // 1 betrays it
  ally(st, 2, 3, 20, 110);                    // runs out at 130
  ally(st, 4, 5, 50, 111);                    // runs out at 131, extended (one alliance, counted once)
  PA.betray(st, { id: a.id, by: 1, bell: 115 });
  const ext = st.pacts.find(p => p.a === 4);
  PA.extend(st, { id: ext.id, by: 4, bell: 128 }); PA.extend(st, { id: ext.id, by: 5, bell: 128 });
  for (let bell = 116; bell <= 131; bell++) PA.step(st, bell);
  ally(st, 0, 2, 50, 132);                    // standing until the match's end
  let t = PA.tally(st.log);
  assert.deepEqual(t.map(r => [r.formed, r.fulfilled, r.broke, r.open]), [[2, 1, 0, 1], [1, 0, 1, 0], [2, 1, 0, 1], [1, 1, 0, 0], [1, 0, 0, 1], [1, 0, 0, 1]]);
  assert.deepEqual(t.map(r => r.rate), [100, 0, 100, 100, null, null], 'during the match: over the alliances that ended');
  t = PA.tally(st.log, { over: true });
  assert.deepEqual(t.map(r => [r.formed, r.fulfilled, r.broke, r.open]), [[2, 2, 0, 0], [1, 0, 1, 0], [2, 2, 0, 0], [1, 1, 0, 0], [1, 1, 0, 0], [1, 1, 0, 0]]);
  assert.deepEqual(t.map(r => r.rate), [100, 0, 100, 100, 100, 100]);
  for (const r of t) assert.equal(r.fulfilled + r.broke, r.formed, 'at the end every alliance is kept or broken');
  // the last bell ends them as kept
  const s2 = fresh();
  ally(s2, 0, 1, 20, 145); ally(s2, 2, 3, 35, 150);
  for (let bell = 146; bell <= 160; bell++) PA.step(s2, bell);
  assert.deepEqual(PA.tally(s2.log).slice(0, 4).map(r => r.rate), [100, 100, 100, 100]);
  assert.equal(PA.fulfilRate(0, 0), null);
  assert.equal(PA.fulfilRate(2, 3), 67);
  // a truce is not an alliance
  const s3 = fresh();
  PA.answer(s3, { id: PA.offer(s3, { from: 0, to: 1, kind: 'truce', bell: 110 }).offer.id, by: 1, yes: true, bell: 110 });
  assert.equal(PA.tally(s3.log, { over: true })[0].formed, 0);
  // the record carries it
  assert.deepEqual(PA.pactRecord(st, 133).fulfil, PA.tally(st.log));
});

// ------------------------------------------------------------------ the AI's shares and the simulated past
test('the personas\' shares: every offer has one; higher shares are accepted more often; deterministic', () => {
  // (Pot PR 3 replaced Pot PR 2's offer weights with shareOffer — test/web-frontier-war-pot-ai.test.mjs has its rules)
  for (const id of PE.PERSONA_IDS) {
    const w = PE.PERSONA_SHARE[id];
    assert.ok(w, id);
    assert.equal(w.taste.length, 3, id);
    const got = new Set(Array.from({ length: 100 }, (_, r) => PE.shareChoice(id, r)));
    for (const s of got) assert.ok(PA.SHARE_PCTS.includes(s), `${id} ${s}`);
    assert.equal(PE.shareChoice(id, 37), PE.shareChoice(id, 37));
    const base = { kind: 'ally', opinion: 0, roll: 0, from: 1, T: 40 };
    const s20 = PE.acceptScore(id, { ...base, share: 20 }), s35 = PE.acceptScore(id, { ...base, share: 35 }), s50 = PE.acceptScore(id, { ...base, share: 50 });
    assert.ok(s20 < s35 && s35 < s50, `${id}: ${s20} < ${s35} < ${s50}`);
    assert.equal(s35, PE.acceptScore(id, base), '35 % is the standard (no pull with no board and no record known)');
    assert.equal(PE.acceptScore(id, { ...base, kind: 'truce', share: 50 }), PE.acceptScore(id, { ...base, kind: 'truce' }), 'a truce has no share');
  }
  assert.equal(PE.shareChoice('nobody', 5), 35);
});

test('the simulated past (Q-2 (a)): one config, overlapping persona ranges, matches 8–40, seeded; the player 0 matches and no rate', () => {
  assert.deepEqual(PE.PERSONA_REP.rate, { oathkeeper: [85, 98], mediator: [75, 92], avenger: [70, 90], expander: [65, 88], opportunist: [55, 80], backstabber: [45, 75] });
  assert.deepEqual(PE.PERSONA_REP.matches, [8, 40]);
  const ids = Object.keys(PE.PERSONA_REP.rate);
  for (let i = 0; i + 1 < ids.length; i++) assert.ok(PE.PERSONA_REP.rate[ids[i]][0] <= PE.PERSONA_REP.rate[ids[i + 1]][1], `${ids[i]} overlaps ${ids[i + 1]}`);
  for (const id of ids) for (let s = 1; s <= 30; s++) {
    const r = PE.simulatedRep(id, PE.seedRand(s)), [lo, hi] = PE.PERSONA_REP.rate[id];
    assert.ok(r.rate >= lo && r.rate <= hi && r.matches >= 8 && r.matches <= 40, `${id} ${JSON.stringify(r)}`);
  }
  assert.deepEqual(PE.simulatedRep(null, () => 0), { rate: null, matches: 0 });
});

// ------------------------------------------------------------------ the world
test('world: POST /pact share_pct — required for an alliance (BadShare), 20/35/50 accepted; the AI answers and offers with shares', async () => {
  const w = await world({ seed: 1 });
  w.turns(10);
  for (const body of [{ op: 'offer', to: 0, kind: 'ally' }, { op: 'offer', to: 0, kind: 'ally', share_pct: 25 }, { op: 'offer', to: 0, kind: 'ally', share_pct: '35' }, { op: 'offer', to: 0, kind: 'ally', share: 35 }]) {
    const r = await w.post(body);
    assert.equal(r.code, 'BadShare', JSON.stringify(body));
  }
  for (const [to, s] of [[0, 20], [1, 35], [3, 50]]) assert.ok((await w.post({ op: 'offer', to, kind: 'ally', share_pct: s })).ok);
  assert.ok((await w.post({ op: 'offer', to: 4, kind: 'truce' })).ok, 'a truce needs no share');
  assert.deepEqual(w.live.goal().pact.offers.filter(o => o.from === 2).map(o => o.share ?? null), [20, 35, 50, null]);
  w.turns(40);
  const log = w.live.pactLog();
  const aiAlly = log.filter(x => x.kind === 'offer' && x.what === 'ally' && x.a !== 2);
  assert.ok(aiAlly.length > 0, 'the AI offered alliances');
  for (const o of aiAlly) assert.ok(PA.SHARE_PCTS.includes(o.share), JSON.stringify(o));
  assert.ok(log.filter(x => x.kind === 'pact').every(x => PA.SHARE_PCTS.includes(x.share)), 'every alliance has its share');
  const rep = w.live.goal().pact.rep;
  assert.equal(rep.length, 6);
  assert.deepEqual(rep[2], { rate: null, matches: 0 }, 'the player\'s seat');
  for (const n of [0, 1, 3, 4, 5]) assert.ok(Number.isInteger(rep[n].rate) && rep[n].matches >= 8 && rep[n].matches <= 40, JSON.stringify(rep[n]));
});

test('world: the player\'s betrayal voids the share (no promise of that pact at the result)', async () => {
  const run = async betray => {
    const w = await world({ seed: 3, war: { lastBell: 74 } });
    w.turns(10);
    for (const n of [0, 1, 3, 4, 5]) await w.post({ op: 'offer', to: n, kind: 'ally', share_pct: 50 });
    w.turns(3);
    const p = w.live.goal().pact.pacts.find(x => x.kind === 'ally' && (x.a === 2 || x.b === 2));
    assert.ok(p, 'an AI took a 50 % alliance');
    assert.equal(p.share, 50);
    if (betray) {
      assert.ok((await w.post({ op: 'betray', pact: p.id })).ok);
      assert.equal(w.live.pactLog().filter(x => x.kind === 'betray').at(-1).share, 50, 'the betrayal names the voided share');
      assert.ok(!w.live.goal().pact.pacts.some(x => x.id === p.id));
    }
    // (kept: the player says yes to every extension asked, so the alliance can still stand at the result)
    for (let k = 0; k < 90 && !w.live.goal().result; k++) {
      const q = w.live.goal().pact.pacts.find(x => x.id === p.id);
      if (q && q.left <= 3 && !q.extend.includes(2)) await w.post({ op: 'extend', pact: p.id });
      w.turns(1);
    }
    return { p, g: w.live.goal(), log: w.live.pactLog() };
  };
  const kept = await run(false), broken = await run(true);
  const other = x => (x.a === 2 ? x.b : x.a), pair = (g, p) => g.prize.shares.filter(x => (x.from === 2 && x.to === other(p)) || (x.to === 2 && x.from === other(p)));
  // (seed 3: the player's ally Aster wins at T45 — kept, the alliance pays the player its scaled 50 %; broken, nothing)
  assert.deepEqual(kept.g.prize.winners, [0]);
  assert.equal(pair(kept.g, kept.p).length, 2, 'kept: the pact\'s two promises stand at the result');
  assert.ok(kept.g.prize.paid[2] > 0, 'kept: the player receives its share of the prize');
  assert.equal(broken.g.prize.paid[2], 0, 'broken: the player gets nothing');
  const again = broken.log.some(x => x.kind === 'pact' && [x.a, x.b].includes(2) && [x.a, x.b].includes(other(broken.p)) && x.pact !== broken.p.id);
  if (!again) assert.equal(pair(broken.g, broken.p).length, 0, 'broken: void');
  assert.ok(broken.g.pact.fulfil[2].broke >= 1, 'the player broke one');
  assert.ok(broken.g.pact.fulfil[other(broken.p)].fulfilled >= 1, 'the betrayed partner kept it');
});

test('world: the last bell (T60) ends every share; a result after it passes no share (the whole prize to the winner)', async () => {
  const w = await world({ seed: 1 });
  w.turns(10);
  for (const n of [0, 1, 3, 4, 5]) await w.post({ op: 'offer', to: n, kind: 'ally', share_pct: 35 });
  while (w.live.goal().pact.T < 61 && !w.live.goal().result) w.turns(1);
  const mid = w.live.goal();
  if (!mid.result) assert.deepEqual(mid.pact.pacts, []);
  const g = w.toResult();
  if (g.result.judgedBell - g.posted >= 60) {
    assert.deepEqual(g.prize.shares, []);
    assert.deepEqual(g.prize.paid, DP.splitPrize(g.prize.total, g.prize.winners));
  }
  // at the match's end, every alliance formed has been kept or broken
  for (const r of g.pact.fulfil) assert.equal(r.fulfilled + r.broke, r.formed);
});

test('world: the alliances standing at the result pass their shares through applyShares (seed 3, the last bell moved past the end)', async () => {
  const w = await world({ seed: 3, war: { lastBell: 74 } });
  w.turns(10);
  for (const n of [0, 1, 3, 4, 5]) await w.post({ op: 'offer', to: n, kind: 'ally', share_pct: 50 });
  const g = w.toResult();
  const at = g.result.judgedBell;
  const standing = g.pact.pacts.filter(p => p.kind === 'ally' && at < p.end && at >= p.from);
  assert.ok(standing.length > 0, 'alliances stood at the result');
  const want = standing.flatMap(p => [{ from: p.a, to: p.b, pct: p.share }, { from: p.b, to: p.a, pct: p.share }]);
  const key = x => `${x.from}>${x.to}:${x.pct}`;
  assert.deepEqual(g.prize.shares.map(key).sort(), want.map(key).sort());
  assert.deepEqual(g.prize.paid, DP.applyShares(DP.splitPrize(g.prize.total, g.prize.winners), g.prize.shares));
  assert.equal(g.prize.paid.reduce((a, b) => a + b, 0), g.prize.total, 'nothing made or lost');
  // this seed's match (a pinned example): Aster wins at T45, its 35 % and 20 % allies are paid
  assert.deepEqual(g.prize.winners, [0]);
  assert.deepEqual(g.prize.paid, [45 * U, 35 * U, 0, 20 * U, 0, 0]);
  // the match's end ends the standing alliances as kept
  for (const r of g.pact.fulfil) assert.equal(r.fulfilled + r.broke, r.formed);
});

test('world: the same seed, the same match — shares, offers, fulfilment and the prize', async () => {
  const run = async () => {
    const w = await world({ seed: 5 });
    w.turns(10);
    await w.post({ op: 'offer', to: 0, kind: 'ally', share_pct: 20 });
    await w.post({ op: 'offer', to: 4, kind: 'ally', share_pct: 50 });
    const g = w.toResult();
    return JSON.stringify({ log: w.live.pactLog(), prize: g.prize, fulfil: g.pact.fulfil, rep: g.pact.rep, result: g.result });
  };
  assert.equal(await run(), await run());
});

// ------------------------------------------------------------------ the page
test('page: the card — Ally turns the row into 20% / 35% / 50% (each saying what it means); a share\'s press is the offer (EN + JA)', async () => {
  const H = await import('../demo/src/warpact-hud.mjs');
  const name = n => ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'][n];
  const w = await world({ seed: 1 });
  w.turns(10);
  const g = w.live.goal();
  const m = H.pactCardModel(g, 0, { name, l: 'en' });
  const a = m.buttons.find(b => b.key === 'ally');
  assert.equal(a.ok, true);
  assert.equal(a.body, null, 'Ally itself sends nothing');
  assert.equal(m.shares, null);
  const c = H.pactCardModel(g, 0, { name, l: 'en', choosing: true });
  assert.deepEqual(c.shares.map(b => b.pct), [20, 35, 50]);
  assert.deepEqual(c.shares.map(b => b.body), [20, 35, 50].map(s => ({ op: 'offer', to: 0, kind: 'ally', share_pct: s })));
  assert.deepEqual(c.shares.map(b => b.what), ['Cheap: buys them cheaply', 'Standard', 'Real split: half and half']);
  const html = H.pactCardHtml(c, 'en');
  assert.match(html, /data-wp-shares="0"/);
  assert.equal((html.match(/data-wp="share" data-wp-share="/g) ?? []).length, 3);
  assert.match(html, /data-wp-share="50"[^>]*><b>50%<\/b><small>Real split: half and half<\/small>/);
  assert.match(html, /data-wp="share-back"/);
  assert.doesNotMatch(html, /data-wp="truce"/, 'the row is replaced, not added to');
  const ja = H.pactCardHtml(H.pactCardModel(g, 0, { name, l: 'ja', choosing: true }), 'ja');
  assert.match(ja, /<b>20%<\/b><small>安く買う<\/small>/);
  assert.match(ja, /<b>35%<\/b><small>標準<\/small>/);
  assert.match(ja, /<b>50%<\/b><small>本気の折半<\/small>/);
  // the press sends the body
  const r = await w.post(c.shares[1].body);
  assert.ok(r.ok);
  // not choosable when Ally cannot be pressed (an offer waiting)
  assert.equal(H.pactCardModel(w.live.goal(), 0, { name, l: 'en', choosing: true }).shares, null);
  assert.match(H.TEXT.en.done.offer('Aster', 'ally', 35), /Alliance \(share 35%\) offered to Aster/);
});

test('page: an AI\'s offer shows its share and the proposer\'s record; the pact\'s share in the status and news; the map\'s share tag', async () => {
  const H = await import('../demo/src/warpact-hud.mjs');
  const V = await import('../demo/src/warvisuals.mjs');
  const name = n => ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'][n];
  const w = await world({ seed: 1 });
  w.turns(12);
  const g = w.live.goal();
  const withOffer = { ...g, pact: { ...g.pact, offers: [{ id: 99, from: 4, to: 2, kind: 'ally', share: 50, bell: g.turn, expires: g.turn + 3, left: 3 }], rep: g.pact.rep.map((x, n) => (n === 4 ? { rate: 92, matches: 24 } : n === 1 ? { rate: null, matches: 0 } : x)) } };
  const en = H.stripRowHtml(withOffer, { name, l: 'en' });
  // (war-seat-row, owner Q-WSR-1 (c) 12-13 23:32: the line is the offer and its share only; the proposer's record stands under its flag)
  assert.match(en, /data-wp-offer="99" data-wp-share="50">Ember offers an alliance — share 50% <button[^>]*data-wp="accept"[^>]*>Accept<\/button> <button[^>]*data-wp="decline"[^>]*>Decline<\/button><\/p>/);
  assert.match(en, /data-wm-seat="4" data-wm-matches="24" data-wm-rate="92"[^>]*><b>92%<\/b><span>24 matches<\/span>/, 'the record: under the proposer\'s flag');
  const ja = H.stripRowHtml(withOffer, { name, l: 'ja' });
  assert.match(ja, /Emberが同盟を申し込んでいます — 取り分50% <button[^>]*>受ける<\/button> <button[^>]*>断る<\/button><\/p>/);
  assert.match(ja, /data-wm-seat="4" data-wm-matches="24" data-wm-rate="92"[^>]*><b>92%<\/b><span>24戦<\/span>/);
  for (const h of [en, ja]) assert.ok(!/wp-rep|kept 92% of alliances|同盟履行率92%（/.test(h.slice(h.indexOf('</div>'))), 'no record words in the lines under the row');
  const zero = { ...withOffer, pact: { ...withOffer.pact, offers: [{ ...withOffer.pact.offers[0], from: 1 }] } };
  assert.match(H.stripRowHtml(zero, { name, l: 'en' }), /data-wm-seat="1" data-wm-matches="0"[^>]*><span>0 matches<\/span>/);
  assert.match(H.stripRowHtml(zero, { name, l: 'ja' }), /data-wm-seat="1" data-wm-matches="0"[^>]*><span>0戦<\/span>/);
  assert.equal(H.TEXT.en.status.ally(12, 35), 'Allied — 12 turns left · share 35%');
  assert.equal(H.TEXT.ja.status.ally(12, 35), '同盟中 — あと12ターン・取り分35%');
  assert.equal(H.TEXT.en.log.betray('Ember', { share: 50 }), 'Ember broke the pact! The 50% share is void');
  assert.equal(H.TEXT.ja.log.extend('Ember', { share: 20 }), 'Emberとの同盟を延長（取り分は20%のまま）');
  // the map: an alliance's link carries its share; a broken one its voided share
  const rec = { ...g, pact: { ...g.pact, pacts: [{ id: 1, a: 0, b: 1, kind: 'ally', share: 35, from: g.turn - 1, end: g.turn + 10 }, { id: 2, a: 3, b: 5, kind: 'truce', from: g.turn - 1, end: g.turn + 5 }], offers: [],
    log: [{ kind: 'betray', bell: g.turn, a: 2, b: 4, pact: 3, what: 'ally', share: 50, mark: 10 }] } };
  const L = V.pactLinks(rec);
  assert.deepEqual(L.links.map(l => [l.kind, l.share]), [['ally', 35], ['truce', null]]);
  assert.deepEqual(L.broken.map(b => b.share), [50]);
  // no crypto words on these surfaces
  for (const l of ['en', 'ja']) assert.doesNotMatch(JSON.stringify(H.TEXT[l], (k, v) => (typeof v === 'function' ? v.toString() : v)), /wallet|token|crypto|USDC|\bSOL\b|\bgas\b|connect|sign.?up|chain|NFT|ウォレット|トークン/i);
});

test('Q-POT2-1 ★: a winner\'s promises over 100 % are scaled by 100 / their total — never below zero, order-free', () => {
  const paid = DP.splitPrize(DP.prizeTotal(), [0]);
  const sh = [{ from: 0, to: 1, pct: 35 }, { from: 0, to: 2, pct: 50 }, { from: 0, to: 3, pct: 20 }];
  const out = DP.applyShares(paid, sh);
  assert.deepEqual(out, [Math.floor(100 * U * 0 / 1) + 100 * U - Math.floor(100 * U * 35 / 105) - Math.floor(100 * U * 50 / 105) - Math.floor(100 * U * 20 / 105), Math.floor(100 * U * 35 / 105), Math.floor(100 * U * 50 / 105), Math.floor(100 * U * 20 / 105), 0, 0]);
  assert.ok(out.every(x => x >= 0));
  assert.equal(out.reduce((a, b) => a + b, 0), 100 * U);
  assert.deepEqual(DP.applyShares(paid, [...sh].reverse()), out);
  // at or under 100 %: as before
  assert.deepEqual(DP.applyShares(paid, [{ from: 0, to: 1, pct: 50 }, { from: 0, to: 2, pct: 50 }]), [0, 50 * U, 50 * U, 0, 0, 0]);
});

test('page: the prize line and the result\'s prize line name the shares passed on (Demo USDC only inside data-pot); no entry or net', async () => {
  const P = await import('../demo/src/pothud.mjs');
  const name = n => ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'][n];
  const pot = DP.prizeRecord(DP.DEMO_PRIZE, { nations: [0] }, { shares: [{ from: 0, to: 1, pct: 35 }, { from: 1, to: 0, pct: 35 }, { from: 0, to: 2, pct: 20 }, { from: 2, to: 0, pct: 20 }] });
  assert.deepEqual(pot.paid, [45 * U, 35 * U, 20 * U, 0, 0, 0]);
  assert.match(P.potLineHtml(pot, 2, 'en', { name }), /data-pot="paid"[^>]*>Prize from Wylls: 100 Demo USDC → Aster · your ally&#39;s share 20</);
  assert.match(P.potLineHtml(pot, 2, 'ja', { name }), />Wyllsが出す賞金：100 Demo USDC → Aster・同盟の取り分 20</);
  assert.match(P.potLineHtml(pot, 3, 'en', { name }), />Prize from Wylls: 100 Demo USDC → Aster</);
  const s = P.potSettleHtml(pot, 2, 'en', { name });
  assert.match(s, /data-pot-shares="2"/);
  assert.match(s, /Alliance shares: Aster → Borealis 35% \(35\), Aster → You \(Cinder\) 20% \(20\)\./);
  assert.match(P.potSettleHtml(pot, 2, 'ja', { name }), /同盟の取り分：Aster → Borealis 35%（35）、Aster → あなた（Cinder） 20%（20）。/);
  assert.doesNotMatch(P.potSettleHtml(DP.prizeRecord(DP.DEMO_PRIZE, { nations: [0] }), 2, 'en', { name }), /Alliance shares/);
});

test('map drawing: paintPacts writes the alliance\'s share by its handshake and a broken link\'s share struck out in ember', async () => {
  const H = await import('../demo/src/warvisuals-hud.mjs');
  // a canvas stand-in that keeps every fillText and the stroke colour of every line drawn after it
  const texts = [], strokes = [];
  const ctx = new Proxy({}, {
    get: (t, k) => (k in t ? t[k] : k === 'fillText' ? (s, x, y) => texts.push({ s, x, y, fill: t.fillStyle }) : k === 'stroke' ? () => strokes.push(t.strokeStyle) : k === 'measureText' ? s => ({ width: String(s).length * 6 }) : () => {}),
    set: (t, k, v) => { t[k] = v; return true; },
  });
  const m = { offers: [], joints: [], links: [{ a: 0, b: 1, kind: 'ally', left: 10, blink: false, own: true, share: 35, ax: 0, ay: 0, bx: 400, by: 0 }],
    broken: [{ a: 2, b: 4, by: 2, bell: 50, age: 0, own: true, share: 50, ax: 0, ay: 300, bx: 400, by: 300 }] };
  H.paintPacts(ctx, m, { px: 1 });
  const live = texts.find(x => x.s === '35%'), gone = texts.find(x => x.s === '50%');
  assert.ok(live, `the alliance's share is written: ${JSON.stringify(texts.map(x => x.s))}`);
  assert.equal(live.fill, H.WAR_TONE.brassHi);
  assert.ok(gone, 'the voided share is written');
  assert.equal(gone.fill, H.WAR_TONE.ember, 'in ember');
  assert.ok(Math.abs(live.x - 200) < 1 && Math.abs(gone.x - 200) < 1, 'by the link\'s middle');
  assert.ok(strokes.includes(H.WAR_TONE.ember), 'the strike-through line');
  // no share (a truce, or an alliance from before Pot PR 2): no number
  texts.length = 0;
  H.paintPacts(ctx, { offers: [], joints: [], broken: [], links: [{ a: 0, b: 1, kind: 'truce', left: 5, blink: false, own: true, share: null, ax: 0, ay: 0, bx: 400, by: 0 }] }, { px: 1 });
  assert.ok(!texts.some(x => /%$/.test(x.s)));
});
