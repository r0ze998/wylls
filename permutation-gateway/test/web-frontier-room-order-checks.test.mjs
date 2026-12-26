// (room-order-checks, owner r0ze 2026-12-16 12:40: Q-OF-2 (a) = Q-VPR771-1 (b), Q-OF-1 (a)) In an online room a person's own
// pact / village order was queued at once ("Offer sent to …") and judged only at the next turn step, where a refusal reached
// nobody (D-online-followups-1, D-verify-pr771-772-2). The asker's page now runs the solo door's check, READ-ONLY, on its own
// copy of the world before anything is sent (liveworld orderCheck → pactworld check), and answers the solo refusal at once.
// An order past this turn's cap (personaworld ORDER_CAP) has words now, EN + JA, the cap taken from the constant.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { attachPacts } from '../screens/pactworld.mjs';
import { ORDER_CAP } from '../screens/personaworld.mjs';
import { beginMatch, applyOrder, refusalOf } from '../demo/src/matchsync.mjs';

const TURN = 12;
async function make({ seed = 5, bells = 75 } = {}) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: TURN, delay: 3, landMs: 400, wall: () => real, goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, smallStart: true, seed, war: { matchBells: bells }, pacts: attachPacts });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000);
  return { live, step };
}
/** A room world seen from the guest Borealis (2); Aster (0) is the other person. */
async function room(opts) {
  const w = await make(opts);
  assert.equal((await beginMatch(w.live, { view: 2, humans: [0, 2] })).ok, true);
  return w;
}
const big = (k, v) => (typeof v === 'bigint' ? `${v}n` : v instanceof Map ? [...v] : v instanceof Set ? [...v] : v instanceof Uint8Array ? [...v] : v);
/** Everything a read of the world shows: the goal, the pacts and their log, the event records, every person's village, the land, the orders. */
function fingerprint(live) {
  return JSON.stringify({ goal: live.goal(), pact: live.pact(), log: live.pactLog(), records: live.records(), seats: live.testPlay.seats(), land: live.testPlay.land(),
    summary: live.summary(), orders: live.orders, npc: live.npcLog?.length ?? null }, big);
}
const solo = () => make().then(async w => { assert.ok(w.live.testPlay.join(2, null).ok); return w; });
const pactPost = async (live, body) => (await live.relay('POST', '/gw/f/sample/pact', body))?.body;

test('a person\'s early ally offer, an offer to itself, a Build / Train the stores cannot pay: the solo refusal at once, and the world unchanged', async () => {
  const r = await room(), s = await solo();
  assert.ok(r.live.goal().war.T < 10, 'before turn 10');
  const cases = [
    // [the room order, the solo page's same click]
    [{ op: 'for', nation: 2, do: 'offer', to: 0, kind: 'ally', share_pct: 20 }, () => pactPost(s.live, { op: 'offer', to: 0, kind: 'ally', share_pct: 20 })],
    [{ op: 'for', nation: 2, do: 'offer', to: 2, kind: 'truce' }, () => pactPost(s.live, { op: 'offer', to: 2, kind: 'truce' })],
    // (the walls: the solo order names the village's own province)
    [{ op: 'live', nation: 2, do: 'build', item: 6 }, () => { const [p, q] = s.live.summary().me.village; return s.live.order('Build', { item: 6 }, { p, q }); }],
    [{ op: 'live', nation: 2, do: 'train', unit: 0, n: 5000 }, () => s.live.order('Train', { unit: 0, n: 5000 })],
  ];
  for (const [cmd, soloSays] of cases) {
    const before = fingerprint(r.live);
    const got = r.live.orderCheck(cmd);
    assert.equal(fingerprint(r.live), before, `the check wrote nothing: ${cmd.do}`);
    const want = await soloSays();
    assert.equal(want.ok, false, `the solo page refuses it too: ${cmd.do}`);
    assert.equal(got?.ok, false, `refused at once: ${cmd.do}`);
    assert.equal(got.code, want.code, cmd.do);
    if (want.why) assert.deepEqual(got.why, want.why, `the solo words, EN + JA: ${cmd.do}`);
    else assert.equal(got.error, want.error, `the solo program text: ${cmd.do}`);
  }
  assert.deepEqual(r.live.orderCheck(cases[0][0]).why, { en: 'Alliances open at turn 10', ja: '同盟は10ターン目から' });
  assert.equal(r.live.orderCheck(cases[1][0]).code, 'Self');
  assert.equal(r.live.orderCheck(cases[2][0]).code, 'Insufficient');
});

test('an order that passes the check is not refused, and still goes in the queue for the turn step (the clock decides)', async () => {
  const r = await room();
  const ok = [{ op: 'for', nation: 2, do: 'say', phrase: 1 }, { op: 'live', nation: 2, do: 'build', item: 0 }, { op: 'live', nation: 2, do: 'harvest' }, { op: 'live', nation: 2, do: 'train', unit: 0, n: 1 }];
  for (const cmd of ok) {
    const before = fingerprint(r.live);
    assert.equal(r.live.orderCheck(cmd), null, JSON.stringify(cmd));
    assert.equal(fingerprint(r.live), before);
    const q = await applyOrder(r.live, cmd);
    assert.equal(q.ok, true);
    assert.equal(q.queued, true);
  }
  // not a person's order, or another person's nation: the queue's own refusal (the page never asks that, but it writes nothing either)
  const before = fingerprint(r.live);
  assert.equal(r.live.orderCheck({ op: 'for', nation: 4, do: 'say', phrase: 1 }).code, 'BadData');
  assert.equal(r.live.orderCheck({ op: 'hold', nation: 4 }), null);
  assert.equal(fingerprint(r.live), before);
});

test(`the ${ORDER_CAP + 1}th order of a turn: OrderCap at once with the cap and its words (EN + JA, from ORDER_CAP); the queue unchanged`, async () => {
  assert.equal(ORDER_CAP, 12);
  const r = await room();
  const say = { op: 'for', nation: 2, do: 'say', phrase: 2 };
  for (let k = 0; k < ORDER_CAP; k++) { assert.equal(r.live.orderCheck(say), null, `order ${k + 1}`); assert.equal((await applyOrder(r.live, say)).ok, true); }
  const before = fingerprint(r.live);
  const got = r.live.orderCheck(say);
  assert.equal(fingerprint(r.live), before);
  assert.deepEqual({ code: got.code, cap: got.cap, why: got.why }, { code: 'OrderCap', cap: ORDER_CAP,
    why: { en: `This turn's orders are full (${ORDER_CAP}). Send it next turn.`, ja: `このターンの命令は上限（${ORDER_CAP}）です。次のターンに送ってください。` } });
  // the queue itself answers the same (the clock's door), and a village order too
  const q = await applyOrder(r.live, say);
  assert.equal(q.code, 'OrderCap');
  assert.deepEqual(q.why, got.why);
  assert.equal(r.live.orderCheck({ op: 'live', nation: 2, do: 'harvest' }).code, 'OrderCap');
  // across the room's link only the code and the cap cross (no free text); the asker's page puts the words back
  const wire = JSON.parse(JSON.stringify({ t: 'nack', ...refusalOf(q) }));
  assert.deepEqual(refusalOf(wire), { ok: false, code: 'OrderCap', cap: ORDER_CAP });
  assert.deepEqual(r.live.explainRefusal(refusalOf(wire)).why, got.why);
  assert.deepEqual(r.live.explainRefusal({ ok: false, code: 'OrderCap' }).cap, ORDER_CAP);
  assert.deepEqual(r.live.explainRefusal({ ok: false, code: 'TooEarly', nextMarchTurn: 8 }), { ok: false, code: 'TooEarly', nextMarchTurn: 8 }, 'other codes as they are');
  for (const cap of [0, -1, 1.5, '12', 2 ** 60]) assert.equal('cap' in refusalOf({ code: 'OrderCap', cap }), false, String(cap));
  assert.equal('cap' in refusalOf({ code: 'BadData', cap: 12 }), false);
  // next turn: open again
  r.step(TURN * 1000);
  assert.equal(r.live.orderCheck(say), null);
});

test('the checks change nothing that follows: a room world checked many times plays the same war as its twin never checked', async () => {
  const a = await room({ seed: 9 }), b = await room({ seed: 9 });
  const asks = [
    { op: 'for', nation: 2, do: 'offer', to: 0, kind: 'ally', share_pct: 35 }, { op: 'for', nation: 2, do: 'offer', to: 2, kind: 'truce' },
    { op: 'for', nation: 2, do: 'gift', to: 0, goods: 10 }, { op: 'for', nation: 2, do: 'vote', to: 0 }, { op: 'for', nation: 2, do: 'extend', to: 0 },
    { op: 'live', nation: 2, do: 'build', item: 0 }, { op: 'live', nation: 2, do: 'build', item: 6 }, { op: 'live', nation: 2, do: 'train', unit: 0, n: 3 },
    { op: 'live', nation: 2, do: 'muster', unit: 0, troops: 100, tile: 0 }, { op: 'live', nation: 2, do: 'plot', item: 1, best: true }, { op: 'live', nation: 2, do: 'harvest' },
  ];
  const seen = new Set();
  for (let turn = 0; turn < 30; turn++) {
    for (const cmd of asks) { const x = a.live.orderCheck(cmd); seen.add(x ? x.code : 'pass'); }
    // the same real orders on both
    if (turn === 11) for (const w of [a, b]) assert.equal((await applyOrder(w.live, { op: 'for', nation: 2, do: 'offer', to: 0, kind: 'truce' })).ok, true);
    if (turn === 3) for (const w of [a, b]) assert.equal((await applyOrder(w.live, { op: 'live', nation: 2, do: 'build', item: 0 })).ok, true);
    a.step(TURN * 1000); b.step(TURN * 1000);
    assert.equal(fingerprint(a.live), fingerprint(b.live), `turn ${turn}`);
  }
  assert.ok(seen.has('pass') && seen.has('TooEarly') && seen.has('Self') && seen.has('Insufficient'), JSON.stringify([...seen]));
});

test('wiring: the page checks a person\'s order on its own world before it sends anything (ask, and the relay before its signature)', async () => {
  const play = await readFile(new URL('../demo/src/matchplay.mjs', import.meta.url), 'utf8');
  // (room-inflight: the ask goes through matchsync askOrder — the pre-check, with this page's orders in flight, before send)
  const ask = play.slice(play.indexOf('  async function ask(cmd)'), play.indexOf('  function send(cmd, answered'));
  assert.match(ask, /return explain\(await askOrder\(cmd, \{ world: \(\) => demo\.world\(\), inflight, send,/);
  assert.match(play, /return precheckOrder\(await demo\.world\(\), cmd, inflight\);/);
  const sync = await readFile(new URL('../demo/src/matchsync.mjs', import.meta.url), 'utf8');
  assert.match(sync, /try \{ no = precheckOrder\(await world\(\), cmd, inflight\); \} catch \(e\) \{ onError\(e\); no = null; \}\n\s+if \(no\) return no;\n\s+const answered = inflight\.add\(cmd\);\n\s+try \{ return await send\(cmd, answered\); \}/);
  assert.match(sync, /return live\?\.orderCheck\?\.\(cmd, inflight \? inflight\.list\(\) : \[\]\) \?\? null;/);
  const relay = play.slice(play.indexOf("if (/\\/gw\\/f\\/relay$/.test(path))"), play.indexOf("return J(200, { ok: false, code: 'OnlineOnly', error: onlineCopy('en').onlineOnly });\n  }"));
  assert.ok(relay.indexOf('await precheck(cmd)') > 0 && relay.indexOf('await precheck(cmd)') < relay.indexOf('await live.testPlay.relayAck'), 'checked before the relay signs');
  // the room's own "Your orders" panel says a refusal in the solo words (D-online-followups-2: it dropped every answer)
  assert.match(play, /await panelAsk\(\{ op: 'for', nation: myNation, \.\.\.cmd \}\)/);
  // (room-queue-sum: said through saidText — the words, else the page's own words for the code)
  assert.match(play, /if \(refused\) hold\.querySelector\('\[data-online="said"\]'\)\.textContent = saidText\(refused\);/);
  // the clock's own check and #771's nack stay
  assert.match(play, /if \(!r\?\.ok && id\) net\.send\(\{ t: 'nack', peer, rid: id, to: sender, \.\.\.refusalOf\(r\) \}, \{ to: \[sender\] \}\)/);
  // the village order's words: the page's failure table has OrderCap with the cap the refusal carries
  const i18n = await readFile(new URL('../../permutation-server/web/frontier/fi18n.mjs', import.meta.url), 'utf8');
  assert.match(i18n, /OrderCap: r => L`このターンの命令は上限（\$\{r\?\.cap \?\? '\?'\}）です。次のターンに送ってください。`/);
  assert.match(i18n, /if \(code && CLIENT_TEXT\[code\]\) return CLIENT_TEXT\[code\]\(r\);/);
  const en = await readFile(new URL('../../permutation-server/web/lang/en-frontier.mjs', import.meta.url), 'utf8');
  assert.ok(en.includes(`'このターンの命令は上限（{0}）です。次のターンに送ってください。': "This turn's orders are full ({0}). Send it next turn.",`));
});

// (verify-pr774) The read-only guard, made sharper: checks that PASS (where a write would hide) made within turns as well as
// at their ends, and a fingerprint of every province (entries, site mirror, relations, roster epoch), every log the world
// serves and the plots / camps / land. Each `dry` return in pactworld / personaworld / liveworld (the vote, the pact judges'
// tail — peace bits, joint march —, the gift's food settle and move, a phrase heard, Train / Muster / Harvest / plot, and
// the bucket debit in player()) makes this test fail when it is removed. The world's RNG is stateless (sha256 of the seed
// and the roll's parts): there is no RNG state to move.
function fullPrint(live) {
  const land = live.testPlay.land();
  const provinces = Object.keys(land).sort().map(k => { const [p, q] = k.split(',').map(Number); return [k, live.province(p, q)]; });
  return JSON.stringify({ clock: live.clock(), goal: live.goal(), goalLog: live.goalLog?.(), pact: live.pact(), log: live.pactLog(), hits: live.pactHits?.(), records: live.records(),
    seats: live.testPlay.seats(), land, provinces, summary: live.summary(), orders: live.orders, npc: live.npcLog, nationPlots: live.nationPlots(), plots: live.plots(), camps: live.camps?.(),
    map: live.mapChanges?.(), sci: live.scienceLog?.(), eco: live.economyLog?.(), exp: live.explorationLog?.(), dip: live.diplomacyLog?.(), war: live.war?.frames?.() ?? null,
    pace: [0, 1, 2, 3, 4, 5].map(n => live.seatPace?.(n) ?? null) }, big);
}
test('the checks write nothing anywhere: passing checks inside turns, twin worlds identical every half turn to the war\'s end', async () => {
  const a = await room({ seed: 11, bells: 60 }), b = await room({ seed: 11, bells: 60 });
  const seen = new Set();
  const real = async cmd => { const x = await applyOrder(a.live, cmd), y = await applyOrder(b.live, cmd); assert.deepEqual(x, y, JSON.stringify(cmd)); };
  const burst = () => {
    const P = a.live.pact(), me = a.live.summary().me, [vp, vq] = me?.village ?? [0, 0];
    const asks = [
      { op: 'for', nation: 2, do: 'offer', to: 0, kind: 'ally', share_pct: 35 }, { op: 'for', nation: 2, do: 'offer', to: 0, kind: 'truce' }, { op: 'for', nation: 2, do: 'offer', to: 2, kind: 'truce' },
      { op: 'for', nation: 2, do: 'gift', to: 0, goods: 5 }, { op: 'for', nation: 2, do: 'gift', to: 0, troops: 5 }, { op: 'for', nation: 2, do: 'vote', to: 4 },
      { op: 'for', nation: 2, do: 'extend', to: 0 }, { op: 'for', nation: 2, do: 'betray', to: 0 }, { op: 'for', nation: 2, do: 'say', phrase: 1 },
      ...[1, 3, 4, 5].flatMap(to => [0, 1, 2, 3, 4].map(phrase => ({ op: 'for', nation: 2, do: 'say', to, phrase }))),
      ...(P.offers ?? []).filter(o => o.to === 2).flatMap(o => [{ op: 'for', nation: 2, do: 'accept', offer: o.id }, { op: 'for', nation: 2, do: 'decline', offer: o.id }]),
      { op: 'for', nation: 2, do: 'march', p: vp, q: vq, tile: 3 },
      { op: 'live', nation: 2, do: 'build', item: 0 }, { op: 'live', nation: 2, do: 'build', item: 6 }, { op: 'live', nation: 2, do: 'train', unit: 0, n: 1 }, { op: 'live', nation: 2, do: 'harvest' },
      { op: 'live', nation: 2, do: 'muster', unit: 0, troops: 100, tile: me?.tile ?? 0 },
      // last: a passing plot choice on a tile that is NOT the best (a written choice would move the next real Build)
      ...(() => { const j = (a.live.plots()?.options?.[1] ?? []).at(-1); return j ? [{ op: 'live', nation: 2, do: 'plot', item: 1, p: j.p, q: j.q, tile: j.tile }] : []; })(),
    ];
    for (const cmd of asks) { const x = a.live.orderCheck(cmd); seen.add(`${cmd.do}:${x ? x.code : 'pass'}`); }
  };
  for (let turn = 0; turn < 64 && !a.live.goal().result; turn++) {
    burst();
    // the same real orders on both, so the checks have something to pass on (a reserve to muster, a pact to extend / betray)
    if (turn === 1) { await real({ op: 'live', nation: 2, do: 'train', unit: 0, n: 300 }); await real({ op: 'live', nation: 2, do: 'build', item: 0 }); }
    if (turn === 2 || turn === 5) await real({ op: 'live', nation: 2, do: 'build', item: 1 });
    if (turn === 12) await real({ op: 'for', nation: 0, do: 'offer', to: 2, kind: 'ally', share_pct: 20 });
    if (turn === 14) { const o = (a.live.pact().offers ?? []).find(x => x.from === 0 && x.to === 2 && x.kind === 'ally'); assert.ok(o, 'the ally offer stands'); await real({ op: 'for', nation: 2, do: 'accept', offer: o.id }); }
    a.step(5_000); b.step(5_000);
    burst();
    assert.equal(fullPrint(a.live), fullPrint(b.live), `inside turn ${turn}`);
    a.step(TURN * 1000 - 5_000); b.step(TURN * 1000 - 5_000);
    assert.equal(fullPrint(a.live), fullPrint(b.live), `after turn ${turn}`);
  }
  assert.ok(a.live.goal().result, 'the war ended');
  for (const k of ['offer:pass', 'gift:pass', 'vote:pass', 'extend:pass', 'betray:pass', 'say:pass', 'accept:pass', 'build:pass', 'train:pass', 'harvest:pass', 'muster:pass', 'plot:pass', 'offer:TooEarly', 'offer:Self', 'build:Insufficient'])
    assert.ok(seen.has(k), `reached ${k}: ${[...seen].sort().join(' ')}`);
});
