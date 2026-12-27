// A PACT HOLDS FOR ITS LAST TURN TOO (lane 6 of the launch work, problem 12 of lane 5's play test). The page says "Truce — 1 turn left" and
// that turn's battles were fought as if there were none: a turn's battles are resolved after its reveal window, early in the turn after the
// next one, and the next turn's pact step had already taken the pact away. Keyless: the sample world with the keyless viewer; orders go
// through POST /gw/f/sample/pact as the page's do.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { attachPacts } from '../screens/pactworld.mjs';
import * as PA from '../screens/demopact.mjs';

const TURN = 12, ME = 2;
// (nobody wins early: the match must still be on when the pacts end)
const LONG = { science: { cost: 100_000 }, economy: { cost: [100_000, 100_000, 100_000] }, exploration: { aiFromBells: 999 }, diplomacy: { firstSession: 999 }, goal: { holdBells: 999 } };
async function world() {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: TURN, delay: 3, landMs: 400, wall: () => real, goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, smallStart: true, camps: true, travelers: true,
    war: LONG, pacts: attachPacts });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000);
  assert.ok(live.testPlay.join(ME, null).ok);
  return { live, turns: n => { for (let k = 0; k < n; k++) step(TURN * 1000); }, post: async body => { const r = await live.relay('POST', '/gw/f/sample/pact', body); return r?.body ?? r; } };
}
const mineOf = (g, kind) => g.pact.pacts.find(p => p.kind === kind && (p.a === ME || p.b === ME));
/** A pact of `kind` with whoever says yes first, offered from turn `from` on. */
async function pactFrom(w, kind, from) {
  w.turns(from);
  for (let k = 0; k < 12; k++) {
    const p = mineOf(w.live.goal(), kind);
    if (p) return p;
    for (const n of [0, 1, 3, 4, 5]) await w.post({ op: 'offer', to: n, kind, ...(kind === 'ally' ? { share_pct: 50 } : {}) });
    w.turns(1);
  }
  assert.fail(`no ${kind} was accepted`);
}
/** One army of each side by side on a free tile of the player's province. → the two armies' troops, whenever asked. */
function sideBySide(w, other) {
  const pv = w.live.province(-2, 2), sites = pv.sites.slice(0, pv.siteCount);
  const tile = [...Array(61).keys()].find(x => x > 0 && !sites.includes(x) && !(pv.camp.state === 1 && pv.camp.tile === x) && !pv.entries.some(e => e.state && e.tile === x));
  const mine = w.live.testPlay.placeHost({ p: -2, q: 2, tile }, 300), theirs = w.live.testPlay.standHost({ faction: other, unit: 0, troops: 300, p: -2, q: 2, tile });
  assert.ok(mine.ok && theirs.ok);
  return () => { const x = w.live.province(-2, 2), of = id => x.entries.find(e => String(e.id) === id && e.state === 1)?.troops ?? 0; return [of(mine.host), of(theirs.id)]; };
}
const left = (w, id) => w.live.goal().pact.pacts.find(p => p.id === id)?.left ?? 0;
/** On to the moment when the battles of turn `bell` are resolved in the armies' province. */
const resolved = (w, bell) => { while (w.live.province(-2, 2).resolvedNext <= bell) w.turns(1); };

for (const [name, kind, from] of [['a truce', 'truce', 10], ['an alliance nobody extends', 'ally', 10], ['an alliance the last bell ends', 'ally', 45]]) {
  test(`${name}: no battle on the turn the page calls "1 turn left", a battle on the turn after it`, async () => {
    const w = await world(), p = await pactFrom(w, kind, from), troops = sideBySide(w, p.a === ME ? p.b : p.a);
    while (left(w, p.id) > 1) w.turns(1);
    const g = w.live.goal();
    assert.deepEqual([left(w, p.id), g.turn], [1, p.end - 1], 'the pact ran to its end (nobody broke it)');
    if (from === 45) assert.equal(p.end - g.posted, 60, 'it ends with the last bell');
    resolved(w, p.end - 1);
    assert.equal(left(w, p.id), 0, 'the pact is over by then');
    assert.deepEqual(troops(), [300_000, 300_000], 'its last turn was still kept');
    resolved(w, p.end);
    const [a, b] = troops();
    assert.ok(a < 300_000 && b < 300_000, `the first turn without it is fought: ${a} / ${b}`);
    w.turns(2);
    assert.equal(BigInt(w.live.province(-2, 2).relations) & (1n << BigInt(p.a * 8 + p.b)), 0n, 'and nothing of the pact is left on the land');
  });
}

test('a third nation on the same tile that turn: the notice of the battle names it alone, not the partner whose pact held', async () => {
  const w = await world(), p = await pactFrom(w, 'truce', 10), partner = p.a === ME ? p.b : p.a;
  const troops = sideBySide(w, partner), at = w.live.province(-2, 2).entries.find(e => e.state === 1 && e.faction === partner && e.troops === 300_000);
  while (left(w, p.id) > 1) w.turns(1);
  const paired = w.live.goal().pact.pacts.filter(x => [x.a, x.b].some(n => n === ME || n === partner)).flatMap(x => [x.a, x.b]), foe = [0, 1, 3, 4, 5].find(n => n !== partner && !paired.includes(n));
  assert.notEqual(foe, undefined, 'the premise: a third nation without a pact with either');
  assert.deepEqual(troops(), [300_000, 300_000], 'the premise: nothing was fought until then');
  assert.ok(w.live.testPlay.standHost({ faction: foe, unit: 0, troops: 300, p: -2, q: 2, tile: at.tile }).ok);
  resolved(w, p.end - 1);
  const said = w.live.goal().stood.filter(x => x.bell === p.end - 1 && x.at.tile === at.tile);
  assert.deepEqual(said.map(x => x.by), [[foe]], JSON.stringify(said));
});

test('a betrayal on the last turn still counts for that turn', async () => {
  const w = await world(), p = await pactFrom(w, 'truce', 10), troops = sideBySide(w, p.a === ME ? p.b : p.a);
  while (left(w, p.id) > 1) w.turns(1);
  assert.ok((await w.post({ op: 'betray', pact: p.id })).ok);
  resolved(w, p.end - 1);
  const [a, b] = troops();
  assert.ok(a < 300_000 && b < 300_000, `fought: ${a} / ${b}`);
});

test('peaceBits: the pacts that stand at the turn, and those that ran out as it began', () => {
  const st = Object.assign(PA.createPacts(), { posted: 100 }), bit = (a, b) => (1n << BigInt(a * 8 + b)) | (1n << BigInt(b * 8 + a));
  st.pacts.push({ id: 1, kind: 'truce', a: 0, b: 2, from: 110, end: 120, extend: [] });
  assert.equal(PA.peaceBits(st, 119), bit(0, 2));
  assert.equal(PA.peaceBits(st, 120), 0n);
  assert.equal(PA.peaceBits(st, 120, [{ a: 1, b: 3 }]), bit(1, 3));
  assert.equal(PA.peaceBits(st, 119, [{ a: 1, b: 3 }]), bit(0, 2) | bit(1, 3));
});
