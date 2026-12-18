// test-gaps-56: breaks of #532 (the walletless demo's doctrine table is the program's DOCTRINES_V3; the goal card's
// "Dunmar about 58") and of merge-queue-58's one JS table (screens/rules.mjs DOCTRINES built from fdoctrine.mjs) that
// the suites left green. The two pin tests compare the TABLE with doctrine.rs; nothing checked that the demo WORLD
// uses it where the program does. Found by deliberate breaks (evidence/test-gaps-56/table.md):
//   - a revealed march's arrival written without its stance's drill, or without the arrival bonus (L1 L2 L17): the
//     headless players only ever march at Hold, so no game saw A's Brace, C's Assault or D's Flank;
//   - a host that stands (after a clash, a muster, a wave, a caravan escort, an expedition, a return home) stored with
//     the ARRIVING number or its last stance's (L4–L12, R8 R9): the program stores Hold-not-arriving, × 1.0 for all;
//   - the travel bias (E × 0.75) dropped from the script marches and from the Reveal's arrival check (L13 L15);
//   - the wall price read for nation A whoever builds, or with no doctrine at all (R10 R11);
//   - the card sentence and the guide's quote of it back at "about 67" (G1–G4).
// Keyless: the sample world is made with the keyless viewer and signs nothing (the seal is the neighbours' script's
// stand-in bytes, as liveworld.mjs builds them itself).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import * as R from '../screens/rules.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { kernel } from '../screens/kernel.mjs';
import { game } from '../demo/goal-playtest.mjs';
import { pack, encodePath, commit as sealCommit, ctHash as sealCtHash } from '../../permutation-server/web/frontier/seal.mjs';
import { TILE_OFFSETS, DIRECTIONS, tileHex, ringProvinces } from '../../permutation-server/web/frontier/fgeo.mjs';
import { toBase64, fromBase64 } from '../../permutation-server/web/sdk/bytes.mjs';
import { decode } from '../../permutation-server/web/frontier/fcodec.mjs';
import { DOCTRINES_V3 } from '../../permutation-server/web/frontier/fdoctrine.mjs';

const TURN = 12, URL0 = new URL('http://x/');
const K = kernel();
const RINGS = W.seasonRecord().rings.map(r => ({ ring: r.d, seed: r.seed }));
// doctrine.rs DOCTRINES_V3 through `dealt_bps(Stance(s), true)` (pinned to the Rust source by the two pin tests)
const ARRIVING = [[10_000, 10_000, 10_000, 11_000], [10_000, 10_000, 10_000, 10_000], [10_500, 11_025, 10_500, 10_500], [10_000, 10_000, 10_500, 10_000], [10_000, 10_000, 10_000, 10_000], [10_000, 10_000, 10_000, 10_000]];
const free = (pv, i) => ((BigInt(pv.passableMask) >> BigInt(i)) & 1n) === 1n && !pv.sites.slice(0, pv.siteCount).includes(i) && !pv.entries.some(e => e.state && e.tile === i) && !(pv.camp.state === 1 && pv.camp.tile === i);

/** A demo world joined as `nation`, with one host of 300 formed at the village: `{live, turn, step, me, p, q, host, wallet}`. */
async function world(nation) {
  let real = 1_000_000;
  const viewer = await W.viewer({ keyless: true });
  const live = createLive({ viewer, keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true, turn: TURN, delay: 3, landMs: 400, wall: () => real });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000);
  const turn = () => step(TURN * 1000);
  assert.equal(live.testPlay.join(nation).ok, true);
  turn(); step(TURN * 500);
  const me = () => live.summary().me, [p, q] = me().village;
  assert.equal(live.order('Train', { unit: 0, n: 300 }, null).ok, true);
  assert.equal(live.order('Muster', { unit: 0, troops: 300, tile: me().tile }, { p, q }).ok, true);
  turn(); turn();
  const host = me().hosts.find(h => h.troops === 300);
  assert.ok(host, 'the host is formed');
  return { live, turn, step, me, p, q, host, wallet: viewer.wallet, nation };
}
/**
 * The page's own march: Depart with a sealed order (`stance` in the plaintext), the Reveal posted to /gw/f/reveal once
 * the arrival turn has ended, then the clash. → `{depart, reveal: {ok, code}, arrival, entry}`: the arrival as the
 * turn's ClashInputs carry it, the host's entry where it stands afterwards.
 */
async function sealedMarch(w, { dirs, dest, stance, arrive }) {
  const { live } = w, path = encodePath(dirs), id = BigInt(w.host.id);
  const plain = pack({ version: 1, hostId: id, arriveBell: arrive, destP: dest.p, destQ: dest.q, destTile: dest.tile, stance, retreatBps: 0, pathLen: path.pathLen, path: path.path });
  const salt = new Uint8Array(32).fill(7), seal = Uint8Array.from({ length: 165 }, (_, i) => (i === 0 ? 0x80 | 7 : 7 ^ i));
  const depart = live.order('Depart', { host_id: id, commit: sealCommit(plain, salt), seal, arrive_bell: arrive, tip: 10_000_000n, transit_slot: 0 }, { p: w.p, q: w.q });
  if (!depart.ok) return { depart };
  while (live.turn() <= arrive) w.turn();
  const holding = live.herald(`/h/me/${w.wallet}`, URL0).body.holdings[0].address;
  const post = await live.relay('POST', '/gw/f/reveal', { plain_b64: toBase64(plain), salt_b64: toBase64(salt), ct_hash_b64: toBase64(sealCtHash(seal)), holding, transit_slot: 0 });
  assert.equal(post.status, 202);
  const reveal = live.reveals.filter(x => x.by === 'self' && BigInt(x.host) === id).at(-1);
  w.turn(); w.turn(); w.turn();
  const file = live.herald(`/h/province/${dest.p},${dest.q}/${arrive}`, URL0).body;
  const arrival = file.inputs ? decode('ClashInputs', fromBase64(file.inputs.bytes)).arrivals.find(a => a.present === 1 && BigInt(a.hostId) === id) ?? null : null;
  const entry = live.province(dest.p, dest.q).entries.find(e => e.state && BigInt(e.id) === id) ?? null;
  return { depart, reveal: { ok: reveal.ok, code: reveal.code }, arrival, entry };
}
/** One step from the host's tile onto a free neighbouring tile of its own province: `{dirs, dest}`. */
function oneStep(w) {
  const pv = w.live.province(w.p, w.q), o = TILE_OFFSETS[w.host.tile];
  for (const [d, [dq, dr]] of DIRECTIONS.entries()) {
    const tile = TILE_OFFSETS.findIndex(t => t.q === o.q + dq && t.r === o.r + dr);
    if (tile >= 0 && free(pv, tile)) return { dirs: [d], dest: { p: w.p, q: w.q, tile } };
  }
  throw new Error('no free neighbouring tile');
}

test('a revealed march arrives with its nation\'s number for ITS stance (A Brace × 1.10, C × 1.05 and Assault × 1.1025, D Flank × 1.05), and then stands at × 1.0', async () => {
  for (const [f, s] of [[0, 3], [0, 1], [2, 1], [2, 0], [3, 2], [3, 3], [1, 1], [5, 1]]) {
    const w = await world(f), step = oneStep(w), arrive = w.live.turn() + R.MIN_ARRIVAL_LEAD_BELLS + 1;
    const r = await sealedMarch(w, { ...step, stance: s, arrive });
    assert.equal(r.depart.ok, true, JSON.stringify(r.depart));
    assert.deepEqual(r.reveal, { ok: true, code: null }, `nation ${f} stance ${s}`);
    assert.ok(r.arrival, `nation ${f} stance ${s}: the arrival is in the turn's clash inputs`);
    assert.deepEqual([r.arrival.faction, r.arrival.stance, r.arrival.dealt], [f, s, ARRIVING[f][s]], `nation ${f} stance ${s}`);
    assert.equal(r.arrival.dealt, R.dealtBps(f, true, s));
    // nobody stood there: the host stays, and is stored as the program stores a standing host — Hold, not arriving
    assert.ok(r.entry, 'the host stands on the tile it marched onto');
    assert.equal(r.entry.tile, step.dest.tile);
    assert.equal(r.entry.dealtBps, 10_000, `nation ${f} after stance ${s}: a standing host is × 1.0`);
  }
});

/** The first free tile of province `p,q` and the rules' own walk to it from the host: `{dest, secs, dirs}` or null. */
function farWalk(w, p, q) {
  const pv = w.live.province(p, q), tile = [...Array(61).keys()].find(i => free(pv, i));
  const plan = K.call('plan_path', { start: tileHex(w.p, w.q, w.host.tile), dest: tileHex(p, q, tile), unit: 0, blocked: [], seeds: RINGS });
  return plan.ok && plan.value && plan.value.dirs.length <= R.MAX_PATH_STEPS ? { dest: { p, q, tile }, secs: plan.value.secs, dirs: plan.value.dirs } : null;
}
/** The first turn a walk of `secs` leaving now can arrive, as the kernel counts it, in turns from now. */
function leadOf(w, secs) {
  const s = w.live.summary(), g = w.live.herald('/h/season', new URL('http://x/h/season')).body.genesisTs;
  return Math.max(R.MIN_ARRIVAL_LEAD_BELLS, K.call('earliest_arrival_bell', { genesis_ts: g, depart_ts: g + s.turn * R.BELL_SECS + s.into, secs }).value - s.turn);
}

test('travel: nation E\'s hosts walk at × 0.75 (a turn sooner on a long road), every other nation at × 1.0 — the script march', async () => {
  assert.deepEqual(DOCTRINES_V3.map(d => d.travelBps), [10_000, 10_000, 10_000, 10_000, 7_500, 10_000]);
  for (const f of [4, 1, 3]) {
    let sooner = 0, tried = 0;
    for (const { p, q } of ringProvinces(1)) {
      const w = await world(f), walk = farWalk(w, p, q);
      if (!walk) continue;
      const plain = leadOf(w, walk.secs), biased = leadOf(w, Math.floor(walk.secs * 0.75)), now = w.live.turn();
      const r = w.live.testPlay.march(w.host.id, walk.dest);
      assert.equal(r.ok, true, JSON.stringify(r));
      assert.equal(r.arrive - now, f === 4 ? biased : plain, `nation ${f} to ${p},${q}: ${walk.secs} s`);
      assert.equal(R.travelSecs(f, walk.secs), f === 4 ? Math.floor(walk.secs * 0.75) : walk.secs);
      tried++; if (biased < plain) sooner++;
    }
    assert.ok(tried >= 3 && sooner >= 2, `nation ${f}: ${sooner} of ${tried} roads are long enough to tell × 0.75 from × 1.0`);
  }
});

test('travel: the Reveal\'s arrival check reads the nation\'s bias — E may arrive a turn sooner, B may not', async () => {
  for (const f of [4, 1]) {
    // a road where × 0.75 arrives a turn sooner than × 1.0
    let pick = null;
    for (const { p, q } of ringProvinces(1)) {
      const w = await world(f), walk = farWalk(w, p, q);
      if (walk && leadOf(w, Math.floor(walk.secs * 0.75)) < leadOf(w, walk.secs)) { pick = { w, walk }; break; }
    }
    assert.ok(pick, `nation ${f}: a long enough road`);
    const { w, walk } = pick, arrive = w.live.turn() + leadOf(w, Math.floor(walk.secs * 0.75));
    const r = await sealedMarch(w, { dirs: walk.dirs, dest: walk.dest, stance: 0, arrive });
    assert.equal(r.depart.ok, true, JSON.stringify(r.depart));
    if (f === 4) assert.deepEqual(r.reveal, { ok: true, code: null }, 'E: there by then');
    else assert.deepEqual(r.reveal, { ok: false, code: 'ArrivalBell' }, 'B: the host cannot be there by then');
  }
});

test('whole games: every host that STANDS is stored at × 1.0 whatever its nation — villages, castle guards, waves, escorts, expeditions, musters, returns', { timeout: 300_000 }, async () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(f => R.dealtBps(f, false)), [10_000, 10_000, 10_000, 10_000, 10_000, 10_000], 'Hold, not arriving: × 1.0 for every nation of the S1 table');
  const all = [{ p: 0, q: 0 }, ...ringProvinces(1), ...ringProvinces(2)];
  // (a Borealis castle player; an idle Ember — C itself; an Aster economy player, whose road nation C ambushes and whose
  //  blockade it clears: the one game where C's own script hosts set out)
  for (const [nation, strategy, turns] of [[1, 'active', 70], [2, 'idle', 70], [0, 'economy', 120]]) {
    const seen = new Map(), bad = [];
    let cHosts = 0;
    let seenLog = [];
    await game({ nation, strategy, turns, science: true, economy: true, exploration: true, diplomacy: true, onLook(live, s) {
      seenLog = live.economyLog?.() ?? [];
      for (const { p, q } of all) for (const e of live.province(p, q)?.entries ?? []) {
        if (!e.state) continue;
        seen.set(e.faction, (seen.get(e.faction) ?? 0) + 1);
        if (e.faction === 2) cHosts++;
        if (e.dealtBps !== 10_000 && bad.length < 5) bad.push({ turn: s.turn, p, q, tile: e.tile, nation: e.faction, state: e.state, dealtBps: e.dealtBps });
      }
    } });
    assert.deepEqual(bad, [], `player ${nation} (${strategy})`);
    assert.deepEqual([...seen.keys()].sort(), [0, 1, 2, 3, 4, 5], 'hosts of all six nations were looked at');
    assert.ok(cHosts >= 70, `player ${nation}: nation C's hosts were looked at every turn (the arrival bonus must not stick to them): ${cHosts}`);
    if (strategy === 'economy') assert.ok(seenLog.some(x => (x.kind === 'ambush' || x.kind === 'clear') && x.nation === 2), 'nation C marched on the player\'s road');
  }
  // the player's own muster (C: the host waits at the village, not arriving), and the tests' own placed host
  const w = await world(2), mine = () => [{ p: 0, q: 0 }, ...ringProvinces(1), ...ringProvinces(2)].flatMap(({ p, q }) => w.live.province(p, q).entries.filter(e => e.state && e.faction === 2));
  assert.equal(w.live.order('Train', { unit: 0, n: 200 }, null).ok, true);
  assert.equal(w.live.order('Muster', { unit: 0, troops: 200, tile: w.me().tile }, { p: w.p, q: w.q }).ok, true);
  assert.ok(mine().some(e => e.troops === 200_000), 'the mustering host is on the record at once');
  assert.deepEqual(mine().filter(e => e.dealtBps !== 10_000), []);
  const spot = [...Array(61).keys()].find(i => free(w.live.province(w.p, w.q), i));
  assert.equal(w.live.testPlay.placeHost({ p: w.p, q: w.q, tile: spot }, 150).ok, true);
  assert.ok(mine().some(e => e.troops === 150_000));
  assert.deepEqual(mine().filter(e => e.dealtBps !== 10_000), []);
});

test('walls: nation A pays 285 stone a step (× 0.95), every other nation 300 — the rule and the world\'s Build', async () => {
  assert.deepEqual(DOCTRINES_V3.map(d => d.wallCostBps), [9_500, 10_000, 10_000, 10_000, 10_000, 10_000]);
  assert.ok(Object.isFrozen(R.DOCTRINES) && R.DOCTRINES.every(d => Object.isFrozen(d)), 'the demo world\'s table cannot be edited by a reader');
  const h = R.foundHolding(0, 0);
  for (let f = 0; f < 6; f++) {
    const o = R.buildOrder(h, R.ITEM_WALLS, f);
    assert.deepEqual(o.cost, [0, 0, (f === 0 ? 285 : 300) * R.MILLI, 0, 0, 0, 0, 0], `nation ${f}`);
  }
  for (const f of [0, 1]) {
    const w = await world(f);
    // (a new village holds less stone than a wall step costs: wait for the quarry-less 20 an hour)
    for (let i = 0; i < 200 && w.me().stores[R.RES.Stone] < 300; i++) w.turn();
    const before = w.me().stores[R.RES.Stone], walls = w.me().walls;
    const r = w.live.order('Build', { item: R.ITEM_WALLS }, { p: w.p, q: w.q });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(Math.round(before - w.me().stores[R.RES.Stone]), f === 0 ? 285 : 300, `nation ${f}: stone paid for the walls (${JSON.stringify(walls)})`);
  }
});

test('the goal card says "Dunmar about 58" (EN + JA), and the guide quotes the card\'s sentence word for word', () => {
  // (the card's table is read as text: importing demo/src/goalhud.mjs would pull the whole page into this file's closure)
  const best = [...readFileSync(new URL('../demo/src/goalhud.mjs', import.meta.url), 'utf8').matchAll(/^ {4}bestStart: '([^'\n]+)',$/gm)].map(m => m[1]);
  assert.equal(best.length, 2, 'TEXT.en.bestStart and TEXT.ja.bestStart');
  const TEXT = { en: { bestStart: best[0] }, ja: { bestStart: best[1] } };
  assert.equal(TEXT.en.bestStart, 'Your best path at the start: the flag castles. In test games it is the fastest win for every nation (about 56 turns; Dunmar about 58); science takes about 90.');
  assert.equal(TEXT.ja.bestStart, 'はじめのおすすめの道：旗の城。試験対局では、どの国でもいちばん早く勝てる道です（およそ56ターン、ダンマールはおよそ58）。科学はおよそ90ターンかかります。');
  const doc = f => readFileSync(new URL(`../../docs/frontier/${f}`, import.meta.url), 'utf8');
  // (the guide wraps its lines: EN joins them with a space, JA with nothing)
  assert.ok(doc('PLAY-DEMO.md').replace(/\s*\n\s*/g, ' ').includes(`"${TEXT.en.bestStart}"`), 'PLAY-DEMO.md');
  assert.ok(doc('PLAY-DEMO.ja.md').replace(/\s*\n\s*/g, '').includes(`「${TEXT.ja.bestStart}」`), 'PLAY-DEMO.ja.md');
  for (const f of ['PLAY-DEMO.md', 'PLAY-DEMO.ja.md']) assert.ok(!/Dunmar about 67|ダンマールはおよそ67/.test(doc(f)), `${f}: the number before fix-vpr524`);
});
