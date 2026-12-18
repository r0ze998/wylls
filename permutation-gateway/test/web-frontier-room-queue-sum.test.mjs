// (room-queue-sum, owner r0ze 2026-12-16 13:46: Q-ROC-1 (a)) The room's pre-check (room-order-checks, #774) judged each order
// on this browser's world as it stood, but this turn's orders already in the queue are applied only at the turn step: orders
// that passed one by one but not together (8 × Train 25 with stores for 5) were all queued, and 3 were refused at the step
// where nobody heard it. A solo page spends at the click, so its 6th Train is refused at once. The pre-check now judges this
// turn's queued orders of the nation first, dry, into one scratch copy of what they share (pactworld check, liveworld
// shadowKernel), then the order on that copy — the solo page's answer, at once, nothing sent. Still READ-ONLY.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { attachPacts } from '../screens/pactworld.mjs';
import { ORDER_CAP } from '../screens/personaworld.mjs';
import { beginMatch, applyOrder } from '../demo/src/matchsync.mjs';
import { onlineCopy } from '../demo/src/matchroom.mjs';
import * as FI from '../../permutation-server/web/frontier/fi18n.mjs';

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
/** A room world seen from the guest Borealis (2), Aster (0) the other person; and a solo page playing Borealis, same seed. */
async function pair({ turns = 0, mid = 0, seed = 5 } = {}) {
  const r = await make({ seed }), s = await make({ seed });
  assert.equal((await beginMatch(r.live, { view: 2, humans: [0, 2] })).ok, true);
  assert.ok(s.live.testPlay.join(2, null).ok);
  for (let i = 0; i < turns; i++) { r.step(TURN * 1000); s.step(TURN * 1000); }
  if (mid) { r.step(mid); s.step(mid); }
  return { r, s };
}
const big = (k, v) => (typeof v === 'bigint' ? `${v}n` : v instanceof Map ? [...v] : v instanceof Set ? [...v] : v instanceof Uint8Array ? [...v] : v);
function fingerprint(live) {
  return JSON.stringify({ goal: live.goal(), pact: live.pact(), log: live.pactLog(), records: live.records(), seats: live.testPlay.seats(), land: live.testPlay.land(),
    summary: live.summary(), orders: live.orders, npc: live.npcLog?.length ?? null }, big);
}
const pactPost = async (live, body) => (await live.relay('POST', '/gw/f/sample/pact', body))?.body;
/** The solo page's same click (the solo doors: liveworld order / POST pact). */
async function soloDo(s, x) {
  const [p, q] = s.live.summary().me.village;
  if (x.do === 'train') return s.live.order('Train', { unit: x.unit, n: x.n });
  if (x.do === 'build') return s.live.order('Build', { item: x.item }, { p, q });
  if (x.do === 'harvest') return s.live.order('Harvest', {});
  if (x.do === 'muster') return s.live.order('Muster', { unit: x.unit, troops: x.troops, tile: x.tile }, { p, q });
  const { op, nation, do: d, ...rest } = x;
  return pactPost(s.live, { op: d, ...rest });
}
/**
 * Press `seq` in order on both pages. The room: the pre-check, and only an order it passes is queued (as the page does:
 * a refusal is answered at once and nothing is sent). → per press `{room, solo}` answers, the world unchanged by each check.
 */
async function press({ r, s }, seq) {
  const out = [];
  for (const x of seq) {
    const before = fingerprint(r.live);
    const c = r.live.orderCheck(x);
    assert.equal(fingerprint(r.live), before, `the check wrote nothing: ${JSON.stringify(x)}`);
    let room = c;
    if (!c) { const q = await applyOrder(r.live, x); assert.equal(q.ok, true, `queued: ${JSON.stringify(q)}`); room = { ok: true }; }
    const y = await soloDo(s, x);
    out.push({ room, solo: y });
  }
  return out;
}
const codes = (out, k) => out.map(x => (x[k]?.ok ? 'ok' : x[k]?.code ?? '?')).join(',');
function sameAsSolo(out, label) {
  assert.equal(codes(out, 'room'), codes(out, 'solo'), label);
  for (const { room, solo } of out) {
    if (room.ok) continue;
    // the solo words: the pact rules' {en, ja}, else the program's own text
    if (solo.why) assert.deepEqual(room.why, solo.why, `${label}: ${solo.code}`);
    else assert.equal(room.error, solo.error, `${label}: ${solo.code}`);
  }
}

test('Q-ROC-1 (a): 8 × Train 25 with stores for 5 — 5 pass, the last 3 refused at once in the solo words, nothing queued for them', async () => {
  const w = await pair();
  const train = { op: 'live', nation: 2, do: 'train', unit: 0, n: 25 };
  const out = await press(w, Array(8).fill(train));
  assert.equal(codes(out, 'solo'), 'ok,ok,ok,ok,ok,Insufficient,Insufficient,Insufficient', 'the solo page spends at the click');
  sameAsSolo(out, 'train8');
  assert.match(out[5].room.error, /^Insufficient: /);
  // the 5 queued are the ones that land at the step: nothing is left to be refused there
  w.r.step(TURN * 1000);
  assert.deepEqual(w.r.live.testPlay.seats().find(x => x.nation === 2).reserve.slice(0, 1), [125]);
  // the next turn the queue is empty again: the same Train is judged on the stores as they are
  assert.equal(w.r.live.orderCheck(train)?.code ?? 'pass', w.r.live.testPlay.seats().find(x => x.nation === 2).stores[0] >= 25 ? 'pass' : 'Insufficient');
});

test('every budget the queued orders share, as a solo page answers the same clicks: stores, build queue, reserve, gifts, pacts', async () => {
  const L = (d, x = {}) => ({ op: 'live', nation: 2, do: d, ...x }), F = (d, x = {}) => ({ op: 'for', nation: 2, do: d, ...x });
  const cases = [
    // [label, turns before, ms into the turn, the presses, the solo codes (the case reaches what it means to)]
    ['Farm × 6 (the n-th copy costs more)', 8, 0, Array(6).fill(L('build', { item: 0 })), 'ok,ok,Insufficient,Insufficient,Insufficient,Insufficient'],
    ['five buildings, then a Train (the build queue\'s slots)', 8, 0, [1, 2, 3, 4, 5].map(item => L('build', { item })).concat([L('train', { unit: 0, n: 100 })]), 'ok,ok,QueueFull,QueueFull,QueueFull,ok'],
    ['a gift of food, then Trains (the food store)', 0, 0, [F('gift', { to: 0, goods: 50 }), ...Array(5).fill(L('train', { unit: 0, n: 25 }))], 'ok,ok,ok,ok,ok,Insufficient'],
    ['Train, then Muster × 2 (the reserve the Train filled)', 3, 5_000, [L('train', { unit: 0, n: 100 }), L('muster', { unit: 0, troops: 100, tile: 29 }), L('muster', { unit: 0, troops: 100, tile: 29 })], 'ok,ok,Insufficient'],
    ['Train, then gifts of troops (the reserve; the gift\'s wait)', 3, 5_000, [L('train', { unit: 0, n: 30 }), F('gift', { to: 0, troops: 30 }), F('gift', { to: 4, troops: 1 })], 'ok,ok,GiftWait'],
    ['two gifts (the gift\'s wait)', 0, 0, [F('gift', { to: 0, goods: 10 }), F('gift', { to: 0, goods: 10 })], 'ok,GiftWait'],
    ['the same offer twice, another nation\'s (the pact state)', 11, 0, [F('offer', { to: 0, kind: 'truce' }), F('offer', { to: 0, kind: 'truce' }), F('offer', { to: 4, kind: 'ally', share_pct: 20 })], 'ok,Pending,ok'],
  ];
  for (const [label, turns, mid, seq, want] of cases) {
    const w = await pair({ turns, mid });
    const out = await press(w, seq);
    assert.equal(codes(out, 'solo'), want, `${label}: the solo page`);
    sameAsSolo(out, label);
  }
});

test(`the order cap still counts the queue; only a nation's own queued orders count; an order refused at once is not queued`, async () => {
  const w = await pair({ turns: 1 });
  const say = { op: 'for', nation: 2, do: 'say', phrase: 2 };
  for (let k = 0; k < ORDER_CAP; k++) { assert.equal(w.r.live.orderCheck(say), null); assert.equal((await applyOrder(w.r.live, say)).ok, true); }
  assert.equal(w.r.live.orderCheck({ op: 'live', nation: 2, do: 'train', unit: 0, n: 1 }).code, 'OrderCap');
  // Aster's (0) queued orders spend Aster's stores, not Borealis's
  const r2 = (await pair()).r;
  for (let k = 0; k < 8; k++) await applyOrder(r2.live, { op: 'live', nation: 0, do: 'train', unit: 0, n: 25 });
  assert.equal(r2.live.orderCheck({ op: 'live', nation: 2, do: 'train', unit: 0, n: 25 }), null);
  assert.equal(r2.live.orderCheck({ op: 'live', nation: 0, do: 'train', unit: 0, n: 25 }).code, 'Insufficient');
});

// The READ-ONLY guard with orders in the queue: every check now replays the queue into its scratch copy. Twin room worlds get
// the same real orders each turn (some the step will refuse); world A is checked many times inside every turn, B never.
function fullPrint(live) {
  const land = live.testPlay.land();
  const provinces = Object.keys(land).sort().map(k => { const [p, q] = k.split(',').map(Number); return [k, live.province(p, q)]; });
  return JSON.stringify({ clock: live.clock(), goal: live.goal(), goalLog: live.goalLog?.(), pact: live.pact(), log: live.pactLog(), hits: live.pactHits?.(), records: live.records(),
    seats: live.testPlay.seats(), land, provinces, summary: live.summary(), orders: live.orders, npc: live.npcLog, nationPlots: live.nationPlots(), plots: live.plots(), camps: live.camps?.(),
    map: live.mapChanges?.(), sci: live.scienceLog?.(), eco: live.economyLog?.(), exp: live.explorationLog?.(), dip: live.diplomacyLog?.(), war: live.war?.frames?.() ?? null,
    pace: [0, 1, 2, 3, 4, 5].map(n => live.seatPace?.(n) ?? null) }, big);
}
test('the checks write nothing with orders in the queue: twin worlds identical inside and after every turn to the war\'s end', async () => {
  const a = await room2(), b = await room2();
  async function room2() { const w = await make({ seed: 13, bells: 60 }); assert.equal((await beginMatch(w.live, { view: 2, humans: [0, 2] })).ok, true); return w; }
  const seen = new Set();
  const real = async cmd => { const x = await applyOrder(a.live, cmd), y = await applyOrder(b.live, cmd); assert.deepEqual(x, y, JSON.stringify(cmd)); };
  const burst = () => {
    const me = a.live.summary().me, tile = me?.tile ?? 0;
    const asks = [
      { op: 'live', nation: 2, do: 'train', unit: 0, n: 25 }, { op: 'live', nation: 2, do: 'train', unit: 0, n: 300 }, { op: 'live', nation: 2, do: 'build', item: 0 }, { op: 'live', nation: 2, do: 'build', item: 1 },
      { op: 'live', nation: 2, do: 'build', item: 6 }, { op: 'live', nation: 2, do: 'harvest' }, { op: 'live', nation: 2, do: 'muster', unit: 0, troops: 100, tile },
      { op: 'live', nation: 2, do: 'plot', item: 1, best: true }, { op: 'for', nation: 2, do: 'gift', to: 0, goods: 5 }, { op: 'for', nation: 2, do: 'gift', to: 0, troops: 5 },
      { op: 'for', nation: 2, do: 'offer', to: 0, kind: 'truce' }, { op: 'for', nation: 2, do: 'offer', to: 4, kind: 'ally', share_pct: 35 }, { op: 'for', nation: 2, do: 'offer', to: 4, kind: 'truce' }, { op: 'for', nation: 2, do: 'offer', to: 5, kind: 'truce' }, { op: 'for', nation: 2, do: 'extend', to: 0 },
      { op: 'for', nation: 2, do: 'say', to: 0, phrase: 1 }, { op: 'for', nation: 2, do: 'vote', to: 4 },
    ];
    for (const cmd of asks) { const x = a.live.orderCheck(cmd); seen.add(`${cmd.do}:${x ? x.code : 'pass'}`); }
  };
  for (let turn = 0; turn < 64 && !a.live.goal().result; turn++) {
    // this turn's real orders first (so every check below replays them), a plot choice not the best among them
    const j = (a.live.plots()?.options?.[1] ?? []).at(-1);
    const queue = [
      { op: 'live', nation: 2, do: 'train', unit: 0, n: turn === 1 ? 400 : 25 + (turn % 3) * 50 },
      ...(turn % 4 === 0 ? [{ op: 'for', nation: 2, do: 'gift', to: 0, goods: 3 }] : []),
      ...(j ? [{ op: 'live', nation: 2, do: 'plot', item: 1, p: j.p, q: j.q, tile: j.tile }] : []), { op: 'live', nation: 2, do: 'build', item: turn % 2 },
      ...(turn % 3 === 2 ? [{ op: 'live', nation: 2, do: 'muster', unit: 0, troops: 100, tile: a.live.summary().me?.tile ?? 0 }] : []),
      ...(turn >= 10 && turn % 2 ? [{ op: 'for', nation: 2, do: 'offer', to: turn % 4 === 1 ? 4 : 5, kind: 'truce' }] : []),
      ...(turn === 12 ? [{ op: 'for', nation: 0, do: 'offer', to: 2, kind: 'ally', share_pct: 20 }] : []),
      ...(turn === 14 ? (a.live.pact().offers ?? []).filter(x => x.from === 0 && x.to === 2 && x.kind === 'ally').map(o => ({ op: 'for', nation: 2, do: 'accept', offer: o.id })) : []),
      { op: 'for', nation: 0, do: 'gift', to: 2, goods: 2 },
    ];
    for (const cmd of queue) await real(cmd);
    burst();
    a.step(5_000); b.step(5_000);
    burst();
    assert.equal(fullPrint(a.live), fullPrint(b.live), `inside turn ${turn}`);
    a.step(TURN * 1000 - 5_000); b.step(TURN * 1000 - 5_000);
    assert.equal(fullPrint(a.live), fullPrint(b.live), `after turn ${turn}`);
  }
  assert.ok(a.live.goal().result, 'the war ended');
  for (const k of ['train:pass', 'train:Insufficient', 'build:pass', 'harvest:pass', 'muster:pass', 'plot:pass', 'gift:pass', 'gift:GiftWait', 'offer:pass', 'offer:Pending', 'extend:pass', 'say:pass', 'vote:pass'])
    assert.ok(seen.has(k), `reached ${k}: ${[...seen].sort().join(' ')}`);
});

test('wiring: the panel\'s refusal goes at the next turn, and a bare code is said in the page\'s own words (the toast\'s)', async () => {
  const play = await readFile(new URL('../demo/src/matchplay.mjs', import.meta.url), 'utf8');
  assert.match(play, /export function startRoom\(doc = globalThis\.document, \{ lang = \(\) => 'en', name = null, failText = null, toast = null, room, host = false, waitS = null \} = \{\}\) \{/);
  assert.match(play, /if \(refused && refused\.turn !== turnNow\(g\)\) refused = null;/);
  assert.match(play, /turn: turnNow\(goalNow\(\)\) \} : null;/);
  assert.match(play, /if \(refused\) hold\.querySelector\('\[data-online="said"\]'\)\.textContent = saidText\(refused\);/);
  assert.match(play, /const s = typeof failText === 'function' \? failText\(\{ code: x\.code \}\) : null;/);
  const btn = await readFile(new URL('../demo/src/onlinebtn.mjs', import.meta.url), 'utf8');
  assert.match(btn, /m\.startRoom\(doc, \{ lang, name, failText, toast, room, host: go === 'host' \}\)/);
  const app = await readFile(new URL('../demo/src/page-app.mjs', import.meta.url), 'utf8');
  assert.match(app, /m\.startOnlineButton\(document, \{ lang: pageLang, name: factionName, failText: failureText, toast: roomNotice \}\)/);
  // the queue's order is replayed before the order itself, on one scratch copy
  const pw = await readFile(new URL('../screens/pactworld.mjs', import.meta.url), 'utf8');
  assert.match(pw, /const sh = \{\};\n\s+for \(const x of PS\.queued\(n, b\)\) \{/);
});

// (verify-pr776) D-verify-pr774-3 named NoReply / NotYours / Full / NotStarted; the page's words (fi18n failureText) know none of
// them ("Unknown error (NoReply)"), so the room's copy says them, EN + JA, with no wallet / connect / sign-up word.
test('verify-pr776: the room\'s own answers are said in words under the panel, not as "Unknown error (code)"', async () => {
  const play = await readFile(new URL('../demo/src/matchplay.mjs', import.meta.url), 'utf8');
  assert.match(play, /if \(!x\.code\) return lang\(\) === 'ja' \? x\.ja : x\.en;\n\s+if \(Object\.hasOwn\(L\(\)\.said, x\.code\)\) return L\(\)\.said\[x\.code\];/);
  for (const code of ['NoReply', 'NotYours', 'Full', 'NotStarted']) {
    // (room-polish, D-verify-pr780-2) NoReply is now in the page's words too (a hand-bar order hears it), the same as the room's
    if (code === 'NoReply') assert.equal(FI.failureText({ code }), onlineCopy('ja').said.NoReply);
    else assert.match(FI.failureText({ code }), /Unknown error|不明なエラー/, `${code}: still unknown to the page's words (else drop it from the room's copy)`);
    for (const l of ['en', 'ja']) {
      const s = onlineCopy(l).said[code];
      assert.ok(typeof s === 'string' && s.length > 8 && !s.includes(code), `${l} ${code}`);
      assert.doesNotMatch(s, /wallet|connect|sign.?up|log.?in|account|ウォレット|接続|登録|ログイン/i);
    }
  }
  assert.deepEqual(Object.keys(onlineCopy('en').said), Object.keys(onlineCopy('ja').said));
});

// (verify-pr776) The read-only guard again, from the clock's side: seed 29, the viewer is the creator (Aster, 0), a seeded mix of
// every order kind queued for both persons each turn; world A is pre-checked 40 times a turn (half inside it), B never. Also: a
// pre-check draws nothing from Math.random.
test('verify-pr776: pre-checks with queued orders write nothing and draw no randomness (twin worlds, the creator\'s view)', async () => {
  async function room0() { const w = await make({ seed: 29, bells: 70 }); assert.equal((await beginMatch(w.live, { view: 0, humans: [0, 2] })).ok, true); return w; }
  const a = await room0(), b = await room0();
  let seed = 0x776;
  const rnd = k => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >>> 16) % k; };
  function anyOrder(n) {
    const me = a.live.testPlay.seats().find(x => x.nation === n), tile = a.live.summary().me?.tile ?? 0, other = [0, 1, 2, 3, 4, 5].filter(x => x !== n)[rnd(5)];
    const L = (d, x = {}) => ({ op: 'live', nation: n, do: d, ...x }), F = (d, x = {}) => ({ op: 'for', nation: n, do: d, ...x });
    const all = [L('train', { unit: rnd(3), n: 5 + rnd(60) }), L('build', { item: rnd(2) }), L('harvest'), L('muster', { unit: 0, troops: 100 + rnd(20), tile }), L('plot', { item: rnd(6), best: true }),
      F('gift', { to: other, goods: 1 + rnd(80) }), F('gift', { to: other, troops: 1 + rnd(40) }), F('offer', { to: other, kind: 'truce' }), F('offer', { to: other, kind: 'ally', share_pct: 20 }),
      F('extend', { to: other }), F('betray', { to: other }), F('say', { to: other, phrase: 1 + rnd(3) }), F('vote', { to: other }), F('march', { p: me.village[0] + 1, q: me.village[1], tile: rnd(30) })];
    return all[rnd(all.length)];
  }
  const rand = Math.random, seen = new Set();
  let draws = 0;
  for (let turn = 0; turn < 120 && !a.live.goal().result; turn++) {
    for (let k = 0; k < 6; k++) { const o = anyOrder(rnd(2) ? 0 : 2); assert.deepEqual(await applyOrder(a.live, o), await applyOrder(b.live, o)); }
    for (const ms of [4_000, TURN * 1000 - 4_000]) {
      Math.random = () => { draws++; return rand(); };
      try { for (let k = 0; k < 20; k++) { const o = anyOrder(rnd(2) ? 0 : 2), r = a.live.orderCheck(o); seen.add(`${o.do}:${r ? r.code : 'pass'}`); } } finally { Math.random = rand; }
      assert.equal(fullPrint(a.live), fullPrint(b.live), `turn ${turn}`);
      a.step(ms); b.step(ms);
    }
  }
  assert.equal(draws, 0, 'no Math.random draw inside a pre-check');
  assert.ok(a.live.goal().result, 'the war ended');
  for (const k of ['train:pass', 'train:Insufficient', 'build:pass', 'build:Insufficient', 'plot:pass', 'gift:pass', 'gift:GiftWait', 'offer:pass', 'offer:Pending', 'say:pass', 'vote:pass'])
    assert.ok(seen.has(k), `reached ${k}: ${[...seen].sort().join(' ')}`);
});
