// (online-match, rebuilt from #761 by the Cursor agent) Several people, one war. Each browser runs the same world and
// calls its own nation "you"; the same orders at the same moments must make the SAME war on every browser, whoever is
// looking — castles, pacts, every person's village, the territory, the result and the prize from Wylls (nobody pays in).
// Until the end the record does not say who is a person; at the end the Mask-Off does. A solo war is unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { attachPacts } from '../screens/pactworld.mjs';
import * as GP from '../demo/src/guesspin.mjs';
import * as WR from '../demo/src/warresult.mjs';
import { createClock } from '../demo/src/save.mjs';
import { openTransport, LIVE_MS } from '../demo/src/matchnet.mjs';
import { assignSeats, lobbyView, onlineCopy, roomCode, validCode, peerCode, validPeer } from '../demo/src/matchroom.mjs';
/** Words that would say who is a person, or that someone connected: the lobby and the order panel must not match. */
const LEAK = /\b(ping|latency|joined the|has left|disconnected|reconnect|humans?|connect(ed|ion)?)\b|\bAI\b|ボット|人間|参加しました|退出し|接続/i;
import { beginMatch, applyOrder, snapshot, sameWorld, presentGoal, orderAllowed, asOrder, cleanOrder, worldDigest } from '../demo/src/matchsync.mjs';

const TURN = 12;
const NAMES = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'];
async function make({ seed = 4, bells = 10 } = {}) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: TURN, delay: 3, landMs: 400, wall: () => real, goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, smallStart: true, seed, war: { matchBells: bells }, pacts: attachPacts });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000);
  return { live, step };
}
/** Everything that must be the same on every browser (no viewer field). */
function deep(live) {
  const g = live.goal();
  return JSON.stringify({ snap: snapshot(g), seats: live.testPlay.seats(), log: live.pactLog(), frames: live.war.frames?.() ?? null,
    exile: g.pact?.exileVote?.result ?? null, rulers: g.pact?.rulers ?? null, personas: g.result ? [0, 1, 2, 3, 4, 5].map(n => live.persona(n)) : null });
}
/** `views` browsers of one war (seed), every person in `humans`, the same orders at the same moments. */
async function room({ seed, humans, views = humans, bells = 12, script = () => [] }) {
  const ws = [];
  for (const view of views) ws.push({ view, ...(await make({ seed, bells })) });
  for (const w of ws) assert.equal((await beginMatch(w.live, { view: w.view, humans })).ok, true);
  const castles = ws[0].live.goal().castles;
  for (let k = 0; k < bells + 6 && !ws[0].live.goal().result; k++) {
    for (const cmd of script(k, castles)) for (const w of ws) await applyOrder(w.live, cmd);
    for (const w of ws) w.step(TURN * 1000);
  }
  return ws;
}

test('seats and words: a free preference is kept, a clash takes the lowest free nation; the lobby shows a count only; no leak word', () => {
  const ids = ['AAAAAA2222', 'BBBBBB2222', 'CCCCCC2222'];
  const seats = assignSeats([{ id: ids[0], pref: 2, at: 1 }, { id: ids[1], pref: 2, at: 2 }, { id: ids[2], pref: null, at: 3 }]);
  assert.deepEqual(seats, [{ id: ids[0], nation: 2 }, { id: ids[1], nation: 0 }, { id: ids[2], nation: 1 }]);
  assert.equal(assignSeats(Array.from({ length: 8 }, (_, i) => ({ id: `PEER${'ABCDEFGH'[i]}22222`, pref: null, at: i }))).length, 6);
  assert.deepEqual(assignSeats([{ id: '<img src=x>', pref: 1, at: 1 }, { id: ids[0], pref: 9, at: NaN }]), [], 'a bad id or arrival is no seat');
  assert.deepEqual(lobbyView({ phase: 'lobby', seated: 2, leftMs: 3500 }), { phase: 'lobby', seated: 2, capacity: 6, leftMs: 4 });
  for (const lang of ['en', 'ja']) {
    const t = onlineCopy(lang);
    const text = [t.title, t.hint, t.seats(2, 6), t.soon(4), t.you('Borealis'), t.open, t.orders, t.gate('K7MQPW'), t.gateJoin, t.gateNote, t.quick, t.fresh, t.copy].join('\n');
    assert.equal(LEAK.test(text), false, text);
    assert.doesNotMatch(text, /wallet|sign.?up|log.?in|account|ウォレット|登録|ログイン/i, 'no wallet / sign-up word');
  }
  // (owner r0ze 2026-12-16 00:53, Q-OM-5 (a)) the one privacy line, word for word, in the menu and on the Join gate
  assert.equal(onlineCopy('en').privacy, 'Finds players through public servers; players in your match can see your IP address.');
  assert.equal(onlineCopy('ja').privacy, '公開のサーバーで相手を探します。同じ戦いの人にはあなたの IP アドレスが見えます。');
  for (const l of ['en', 'ja']) assert.doesNotMatch(onlineCopy(l).privacy, /wallet|connect|sign.?up|log.?in|account|ウォレット|接続|登録|ログイン/i);
  for (let i = 0; i < 50; i++) { assert.equal(validCode(roomCode()), true); assert.equal(validPeer(peerCode()), true); }
  for (const bad of ['', 'abc', 'K7MQP0', 'K7MQPW<', 'A'.repeat(13), null, 7]) assert.equal(validCode(bad), false, String(bad));
});

test('orders: only whitelisted fields pass; a person orders only their own nation; a brought-in ruler only its held seat; one held seat a peer; release is never a peer\'s', () => {
  const nationOf = p => ({ P1: 2, P2: 0 }[p] ?? null), humans = [0, 2], heldBy = new Map([[4, 'P1']]);
  const ok = (cmd, peer) => orderAllowed(cmd, { peer, nationOf, humans, heldBy });
  assert.deepEqual(ok({ op: 'for', nation: 2, do: 'offer', to: 0, kind: 'ally', share_pct: 35, evil: '<script>' }, 'P1'), { op: 'for', nation: 2, do: 'offer', to: 0, kind: 'ally', share_pct: 35 });
  assert.deepEqual(ok({ op: 'live', nation: 2, do: 'build', item: 0 }, 'P1'), { op: 'live', nation: 2, do: 'build', item: 0 });
  assert.equal(ok({ op: 'live', nation: 0, do: 'build', item: 0 }, 'P1'), null, 'another person\'s nation');
  assert.equal(ok({ op: 'for', nation: 2, do: 'offer', to: 0, kind: 'ally', share_pct: '35' }, 'P1'), null, 'a number as text');
  assert.equal(ok({ op: 'for', nation: 2, do: 'say', phrase: 3.5 }, 'P1'), null);
  assert.equal(ok({ op: 'for', nation: 2, do: 'eval' }, 'P1'), null);
  assert.equal(ok({ op: 'for', nation: 2, do: 'offer', to: 1, kind: 'joint<' }, 'P1'), null);
  assert.deepEqual(ok({ op: 'seat', nation: 4, do: 'march', p: 1, q: 2, tile: 3 }, 'P1'), { op: 'seat', nation: 4, do: 'march', p: 1, q: 2, tile: 3 });
  assert.equal(ok({ op: 'seat', nation: 4, do: 'march', p: 1, q: 2, tile: 3 }, 'P2'), null, 'a seat another peer holds');
  assert.equal(ok({ op: 'hold', nation: 5 }, 'P1'), null, 'one held seat a peer');
  assert.deepEqual(ok({ op: 'hold', nation: 4 }, 'P1'), { op: 'hold', nation: 4 }, 'the same peer re-holding its own seat (#768 re-take after a reload)');
  assert.deepEqual(ok({ op: 'hold', nation: 5 }, 'P2'), { op: 'hold', nation: 5 });
  assert.equal(ok({ op: 'hold', nation: 0 }, 'P3'), null, 'a person\'s seat');
  assert.equal(ok({ op: 'hold', nation: 4 }, 'P3'), null, 'a held seat');
  assert.equal(ok({ op: 'release', nation: 4 }, 'P1'), null);
  assert.equal(ok({ op: 'resume' }, 'P1'), null);
  assert.equal(cleanOrder({ op: 'for', nation: 6, do: 'vote', to: 1 }), null);
  assert.equal(cleanOrder([1, 2]), null);
  assert.deepEqual(asOrder({ op: 'offer', to: 3, kind: 'ally', share_pct: 20 }, 2), { op: 'for', nation: 2, do: 'offer', to: 3, kind: 'ally', share_pct: 20 });
  assert.deepEqual(asOrder({ op: 'truce', to: 3 }, 2), { op: 'for', nation: 2, do: 'offer', to: 3, kind: 'truce' });
  assert.equal(asOrder({ op: 'pick', nation: 1 }, 2), null, 'any other door is refused, not passed to this browser\'s world alone');
});

test('B-2: one live link per peer id — a second link claiming a live id is dropped; it may take the id once the first link closed or fell silent', () => {
  let t = 1_000_000;
  const got = [];
  const room = 'HOSTILE' + String(Math.floor(Math.random() * 1e6)).replace(/[01]/g, '7').slice(0, 5);
  const net = openTransport({ room, mode: 'local', now: () => t, onMessage: (m, from) => got.push([m.t, m.peer, from]) });
  let n = 0;
  const say = (via, peer, t2 = 'hello') => net._deliver(JSON.stringify({ t: t2, peer, room, id: `m${++n}` }), via);
  try {
    say('rtc:LINKA', 'VICTIMPEER');
    say('rtc:LINKB', 'VICTIMPEER', 'intent');        // a hostile second link says the victim's id: dropped
    say('rtc:LINKB', 'OTHERPEER2');                   // that link may still be someone (its first id is now bound)
    say('rtc:LINKB', 'VICTIMPEER', 'commit');         // and never another id
    say('bc', 'VICTIMPEER', 'intent');                // this computer's channel cannot take a live link's id either
    assert.deepEqual(got, [['hello', 'VICTIMPEER', 'VICTIMPEER'], ['hello', 'OTHERPEER2', 'OTHERPEER2']]);
    t += LIVE_MS - 1; say('rtc:LINKC', 'VICTIMPEER');
    assert.equal(got.length, 2, 'still live (spoke < 10 s ago)');
    t += 2; say('rtc:LINKC', 'VICTIMPEER');
    assert.deepEqual(got.at(-1), ['hello', 'VICTIMPEER', 'VICTIMPEER'], 'silent ≥ 10 s: a reload takes its id back');
    say('rtc:LINKA', 'VICTIMPEER', 'intent');
    assert.equal(got.length, 3, 'the old link, now displaced, is refused');
    net._gone('rtc:LINKC'); say('rtc:LINKD', 'VICTIMPEER');
    assert.equal(got.length, 4, 'a closed link frees its id at once');
  } finally { net.close(); }
});

test('the lockstep clock: a pinned clock never runs on its own — the save recorder\'s holds (freeze / thaw / release) do not let it go; unpin runs on from there', () => {
  let real = 50_000;
  const c = createClock(() => real);
  c.pin(0); real += 1_000;
  assert.equal(c.wall(), 0, 'pinned at 0 (a room page, before the match starts)');
  c.pin(5_000); c.pin(4_000); real += 9_000;
  assert.equal(c.wall(), 5_000, 'a pin never moves back');
  assert.equal(c.wall(), 5_000);
  c.freeze(); real += 3_000; c.thaw();
  assert.equal(c.wall(), 5_000, '#761: a thaw released the clock and it ran — now it stays pinned');
  c.set(5_000); c.release(); real += 3_000;
  assert.equal(c.wall(), 5_000);
  c.skip(10_000);
  assert.equal(c.wall(), 5_000, 'a skip does not move a pinned clock');
  c.unpin(); real += 2_000;
  assert.equal(c.wall(), 7_000, 'unpinned, it runs on from the pin');
  // a solo clock is the clock it was
  let r2 = 0; const s = createClock(() => r2); r2 += 500; s.freeze(); r2 += 500; s.thaw(); r2 += 250;
  assert.equal(s.wall(), 750);
});

test('two browsers, one war: the same orders make the same war, whoever is looking (seeds × views); villages, pacts, territory, result and prize', async () => {
  const script = humans => (k, castles) => {
    const out = [];
    if (k === 0) for (const n of humans) out.push({ op: 'live', nation: n, do: 'build', item: 0 });
    if (k === 1) for (const n of humans) out.push({ op: 'live', nation: n, do: 'plot', item: 1, best: true }, { op: 'live', nation: n, do: 'build', item: 1 });
    if (k === 2) for (const n of humans) { const c = castles.find(x => x.nation === (n + 1) % 6); out.push({ op: 'for', nation: n, do: 'march', p: c.p, q: c.q, tile: c.tile }); }
    if (k === 3 && humans.length > 1) out.push({ op: 'for', nation: humans[0], do: 'offer', to: humans[1], kind: 'ally', share_pct: 35 }, { op: 'for', nation: humans[1], do: 'gift', to: humans[0], troops: 0, goods: 50 });
    if (k === 5 && humans.length > 1) out.push({ op: 'for', nation: humans[1], do: 'accept', offer: 0 }, { op: 'for', nation: humans[1], do: 'gift', to: humans[0], troops: 100, goods: 0 });
    if (k === 6) for (const n of humans) out.push({ op: 'for', nation: n, do: 'vote', to: (n + 2) % 6 }, { op: 'for', nation: n, do: 'say', phrase: 3, to: (n + 1) % 6 });
    if (k === 8) for (const n of humans) { const c = castles.find(x => x.nation === (n + 3) % 6); out.push({ op: 'for', nation: n, do: 'march', p: c.p, q: c.q, tile: c.tile, troops: 400 }); }
    return out;
  };
  for (const [seed, humans] of [[9, [0, 3]], [4, [1, 2, 5]], [11, [0, 1, 2, 3, 4, 5]], [2, [4]]]) {
    const ws = await room({ seed, humans, bells: 14, script: script(humans) });
    const want = deep(ws[0].live);
    assert.ok(ws[0].live.goal().result, `seed ${seed}: the short war ended`);
    for (const w of ws.slice(1)) assert.equal(deep(w.live), want, `seed ${seed}: the war seen from ${NAMES[w.view]} differs from ${NAMES[ws[0].view]}'s`);
    assert.equal(worldDigest(ws[0].live.goal(), ws[0].live.testPlay.seats()), worldDigest(ws.at(-1).live.goal(), ws.at(-1).live.testPlay.seats()));
    const g = ws[0].live.goal();
    // the prize from Wylls: the same settlement on every browser, every amount ≥ 0, the total = the prize
    for (const w of ws) assert.deepEqual(w.live.goal().prize, g.prize, `seed ${seed}: the same prize on ${NAMES[w.view]}'s browser`);
    assert.equal(g.prize.paid.reduce((a, b) => a + b, 0), g.prize.total);
    assert.ok(g.prize.paid.every(a => a >= 0), 'nobody debited');
    assert.deepEqual(g.pact.rulers.map((k, n) => (humans.includes(n) ? k === 'human' : k === 'builtin')), [true, true, true, true, true, true], `seed ${seed}: the Mask-Off kinds ${g.pact.rulers}`);
    for (const n of humans) {
      const seat = ws[0].live.testPlay.seats().find(s => s.nation === n);
      assert.ok(seat.plots.length + seat.queue.length > 0, `seed ${seed}: ${NAMES[n]} built`);
    }
  }
});

test('a person who leaves goes back to a built-in ruler silently on every browser, and is still a person at the Mask-Off', async () => {
  const humans = [0, 3];
  const ws = await room({ seed: 6, humans, bells: 12, script: (k, castles) => {
    if (k === 0) return humans.map(n => ({ op: 'live', nation: n, do: 'build', item: 0 }));
    if (k === 2) return [{ op: 'release', nation: 3 }];
    if (k === 3) { const c = castles.find(x => x.nation === 1); return [{ op: 'for', nation: 0, do: 'march', p: c.p, q: c.q, tile: c.tile }]; }
    return [];
  } });
  const [a, b] = ws.map(w => w.live);
  assert.equal(deep(a), deep(b));
  const g = a.goal();
  assert.ok(g.result);
  assert.equal(g.pact.rulers[0], 'human');
  assert.equal(g.pact.rulers[3], 'human', 'a person who left is still named a person');
  assert.equal(g.pact.rulers.filter(x => x === 'builtin').length, 4);
  assert.equal(a.persona(3) !== null, true, 'the seat was played by a persona after the person left');
  assert.equal(a.pactLog().some(x => /leave|left|release/i.test(JSON.stringify(x))), false, 'no line is written about it');
});

test('a brought-in ruler (the tab bridge) in an online match: one held seat, its orders queued, the Mask-Off says Outside AI on every browser', async () => {
  const humans = [0, 2];
  const ws = await room({ seed: 5, humans, bells: 12, script: (k, castles) => {
    if (k === 0) return [{ op: 'hold', nation: 4 }];
    if (k === 2) { const c = castles.find(x => x.nation === 1); return [{ op: 'seat', nation: 4, do: 'march', p: c.p, q: c.q, tile: c.tile }]; }
    return [];
  } });
  const [a, b] = ws.map(w => w.live);
  assert.equal(deep(a), deep(b));
  assert.deepEqual(a.goal().pact.rulers, ['human', 'builtin', 'human', 'builtin', 'agent', 'builtin']);
  assert.equal((await applyOrder(a, { op: 'hold', nation: 0 })).ok, false, 'a person\'s seat cannot be held');
});

test('the Mask-Off on each person\'s browser: "You" is their own nation, the others "— Human" / a personality; the timeline title says prize', async () => {
  const humans = [0, 3];
  const ws = await room({ seed: 9, humans, bells: 10, script: () => [] });
  const a = ws[1].live, g = a.goal(), shown = presentGoal(g, 3);
  assert.equal(shown.player, 3);
  assert.equal(shown.pact.rulers, g.pact.rulers);
  const personas = [0, 1, 2, 3, 4, 5].map(n => a.persona(n));
  const model = WR.revealModel({ me: 3, personas, rulers: g.pact.rulers, guess: GP.createGuess(), log: a.pactLog() });
  for (const l of ['en', 'ja']) {
    const html = WR.revealHtml(model, l, { name: n => NAMES[n] });
    assert.match(html, l === 'en' ? /Aster — Human/ : /Aster — 人間/);
    assert.match(html, /data-dw-kind="human"/);
    assert.equal(html.includes('Outside AI'), false);
  }
  const card = model.cards.find(c => c.nation === 0);
  assert.equal(card.kind, 'human');
  assert.equal(card.persona, null);
  assert.deepEqual(model.cards.filter(c => c.nation === 3).map(c => [c.you, c.kind]), [[true, undefined]], 'the person\'s own card is "You", not "Human"');
  assert.equal(snapshot(g).prize.paid.reduce((x, y) => x + y, 0), 100_000_000);
});

test('a solo war is the war it was: no seats, no rulers list, the same record as a world that never heard of online matches', async () => {
  const a = await make({ seed: 3, bells: 10 }), b = await make({ seed: 3, bells: 10 });
  for (const w of [a, b]) assert.ok(w.live.testPlay.join(2, null).ok);
  for (let k = 0; k < 14; k++) { a.step(TURN * 1000); b.step(TURN * 1000); }
  assert.deepEqual(a.live.testPlay.seats(), []);
  assert.equal(a.live.goal().pact.rulers, undefined, 'no held seat, no person list: the record has no rulers');
  assert.equal(JSON.stringify(a.live.goal()), JSON.stringify(b.live.goal()));
});

test('wiring: the online stack is a lazy chunk the page loads only from its button; the solo page opens no connection', async () => {
  const src = f => readFile(new URL(`../demo/src/${f}`, import.meta.url), 'utf8');
  const app = await src('page-app.mjs');
  assert.match(app, /import\('\.\/onlinebtn\.mjs'\)/);
  assert.doesNotMatch(app, /matchplay|matchnet/, 'the page itself never names the online stack');
  const btn = await src('onlinebtn.mjs');
  assert.doesNotMatch(btn.replace(/^\s*\/\/.*$/gm, ''), /WebSocket|RTCPeerConnection|BroadcastChannel|fetch\(|sendBeacon|XMLHttpRequest/, 'the button opens nothing');
  assert.match(btn, /import\('\.\/matchplay\.mjs'\)/);
  const net = await src('matchnet.mjs');
  assert.doesNotMatch(net, /\beval\(|new Function|innerHTML/);
  const play = await src('matchplay.mjs');
  assert.doesNotMatch(play, /\beval\(|new Function/);
});
