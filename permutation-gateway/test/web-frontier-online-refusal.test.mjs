// (online-followups, D-verify-online-match-15) In an online room an order the world refuses for a GUEST's held seat came
// back as NoReply after the 6-second wait: the clock's browser applied the guest's order, the world refused it (seat-pace
// TooEarly / Cooldown with nextMarchTurn, #764), the refused order was rightly not listed — and nothing was sent back.
// The clock now answers the guest with the refusal itself (matchsync refusalOf: the code and a held seat's next march
// turn, no free text); the guest's page hands its bridge what a solo page hands it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { attachPacts } from '../screens/pactworld.mjs';
import { beginMatch, applyOrder, refusalOf } from '../demo/src/matchsync.mjs';

const TURN = 12;
async function make({ seed = 5, bells = 14 } = {}) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: TURN, delay: 3, landMs: 400, wall: () => real, goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, smallStart: true, seed, war: { matchBells: bells }, pacts: attachPacts });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000);
  return { live, step };
}
/** What the seat bridge hands its ruler from the page's answer (seatbridge.mjs act). */
const bridgeSees = r => ({ ok: !!r?.ok, code: r?.code ?? null, ...(Number.isInteger(r?.nextMarchTurn) ? { nextMarchTurn: r.nextMarchTurn } : {}) });
/** One message over the room's link: JSON there and back (matchnet sends text). */
const wire = m => JSON.parse(JSON.stringify(m));

test('refusalOf: the code and a held seat\'s next march turn cross, nothing else; a code that is not a plain word is BadData', () => {
  assert.deepEqual(refusalOf({ ok: false, code: 'TooEarly', nextMarchTurn: 8, why: { en: '<b>x</b>' }, turn: 3 }), { ok: false, code: 'TooEarly', nextMarchTurn: 8 });
  assert.deepEqual(refusalOf({ ok: false, code: 'OrderCap' }), { ok: false, code: 'OrderCap' });
  assert.deepEqual(refusalOf({ ok: true, code: 'Cooldown', nextMarchTurn: 12 }), { ok: false, code: 'Cooldown', nextMarchTurn: 12 }, 'a refusal is never an ok');
  for (const bad of [undefined, null, {}, { code: '<img src=x>' }, { code: 'A'.repeat(33) }, { code: 7 }, { code: 'Too Early' }]) assert.deepEqual(refusalOf(bad), { ok: false, code: 'BadData' }, JSON.stringify(bad));
  for (const n of [-1, 1.5, '8', 2 ** 60, NaN]) assert.equal('nextMarchTurn' in refusalOf({ code: 'TooEarly', nextMarchTurn: n }), false, String(n));
});

test('a guest\'s held seat refused in a room hears the same refusal as on a solo page (TooEarly then Cooldown, with nextMarchTurn) — not NoReply', async () => {
  // the solo page: its player is Borealis (2), the bridge holds Cinder (4)
  const solo = await make();
  assert.ok(solo.live.testPlay.join(2, null).ok);
  // the room: Aster (0) keeps the clock, Borealis (2) is the guest whose bridge holds Cinder (4); the clock's world applies it
  const clock = await make();
  assert.equal((await beginMatch(clock.live, { view: 0, humans: [0, 2] })).ok, true);
  for (const w of [solo, clock]) assert.equal((await applyOrder(w.live, { op: 'hold', nation: 4 })).ok, true);
  const castle = solo.live.goal().castles.find(c => c.nation === 1);
  const march = { op: 'seat', nation: 4, do: 'march', p: castle.p, q: castle.q, tile: castle.tile };
  const pairs = [];
  for (let k = 0; k < 12; k++) {
    const a = await applyOrder(solo.live, march), b = await applyOrder(clock.live, march);
    // the clock's browser: a refused order is not listed, and the refusal goes back to the guest in the nack
    const guest = b.ok ? { ok: true, nextMarchTurn: b.nextMarchTurn } : refusalOf(wire({ t: 'nack', peer: 'CLOCKPEER2', rid: 'GUESTPEER2:1', to: 'GUESTPEER2', ...refusalOf(b) }));
    pairs.push([bridgeSees(a), bridgeSees(guest)]);
    solo.step(TURN * 1000); clock.step(TURN * 1000);
  }
  for (const [s, g] of pairs) if (!s.ok) assert.deepEqual(g, s);
  const codes = pairs.map(([s]) => s.code);
  assert.ok(codes.includes('TooEarly') && codes.includes('Cooldown'), JSON.stringify(codes));
  assert.ok(pairs.every(([, g]) => g.code !== 'NoReply'));
});

test('wiring: the clock answers a refused guest order with the refusal; the guest reads it (a nack without a code is still NotYours)', async () => {
  const play = await readFile(new URL('../demo/src/matchplay.mjs', import.meta.url), 'utf8');
  const intent = play.slice(play.indexOf("if (m.t === 'intent'"), play.indexOf("if (m.t === 'closed'"));
  assert.match(intent, /r = await commit\(c, sender, id\)/);
  assert.match(intent, /if \(!r\?\.ok && id\) net\.send\(\{ t: 'nack', peer, rid: id, to: sender, \.\.\.refusalOf\(r\) \}, \{ to: \[sender\] \}\)/);
  // (room-polish) through matchsync roomAsks: a nack to a timed-out ask is kept and said then (D-verify-pr780-2)
  assert.match(play, /asks\.answer\(m\.rid, m\.code === undefined \? \{ ok: false, code: 'NotYours' \} : refusalOf\(m\)\)/);
});
