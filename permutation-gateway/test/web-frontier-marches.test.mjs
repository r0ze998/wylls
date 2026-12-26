// The page's reading of its own marches (controller.mjs `refreshMarches`,
// `composeTick`) against the sample world, in node: the page's own controller
// and herald client, the world's own Depart and Reveal. Each case below was
// first seen in the browser suite on a fast clock (interaction.screen.mjs:
// "a march to an empty tile…", one full run in four) and found by logging
// every reveal the world received:
//   1. two readings side by side each sent the self-reveal (the second was
//      answered AlreadyDone) and the later one wrote its older copy of the
//      book over the first one's record of the attempt;
//   2. a march whose slot the destination's envelope does not show (the
//      turn after the arrival turn, until that turn is closed) was revealed
//      a second time 60 s on, although the viewer's own record lists the slot;
//   3. a reading that held a Holding older than the book (asked for before the
//      march landed, or from a herald a moment behind the relay) wrote a march
//      that had just landed off as settled, and this device never revealed it;
//   4. a reading wrote the copy of the book it began with over an order that
//      was sealed meanwhile;
//   5. an order card left open across a toll kept the turn it was opened with.
// The rule of the self-reveal (marchbook.mjs `revealStep`, contract §9.1) is
// what it was, with ⑱'s floor: never before T(arrive)'s round time +
// REVEAL_PUBLISH_MARGIN, judged on the chain time the herald observed (the
// page's season poll; here `o.observe()`). The material therefore leaves in
// the turn after the arrival turn. These tests pin how the page feeds it.
// Keyless (screens: startServer({keyless})): no key is derived or signed with.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from '../screens/server.mjs';
import * as W from '../screens/world.mjs';
import { kernel } from '../screens/kernel.mjs';
import { FS } from '../../permutation-server/web/frontier/fstate.mjs';
import * as C from '../../permutation-server/web/frontier/controller.mjs';
import * as book from '../../permutation-server/web/frontier/marchbook.mjs';
import { createHerald } from '../../permutation-server/web/frontier/herald.mjs';
import * as io from '../../permutation-server/web/frontier/fchainio.mjs';
import { ChainClock, seasonClock, bellAt, roundTime, tlockRound } from '../../permutation-server/web/frontier/clock.mjs';
import { seasonTipMin, departMargin, DEPART_MARGIN_SECS } from '../../permutation-server/web/frontier/fmarch.mjs';
import { pack, encodePath, commit as sealCommit, ctHash as sealCtHash, sealRoot as sealRootOf } from '../../permutation-server/web/frontier/seal.mjs';
import { tileHex, TILE_OFFSETS, hexDistance } from '../../permutation-server/web/frontier/fgeo.mjs';
import { toHex } from '../../permutation-server/web/sdk/bytes.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';

const RATE = 30;   // the sample world's default: a turn every 20 s
const RINGS = W.seasonRecord().rings.map(r => ({ ring: r.d, seed: r.seed }));

/** The page's controller on a sample world whose clock the test moves: `{srv, world, clock, h, stored, key, to(turn, into), close()}`. */
async function open({ herald: wrap = h => h } = {}) {
  // (⑱: keyless — the viewer and the relay's fee payer are named by constants, no key is derived or signed with:
  // this suite connects no wallet and sends no transaction for the relay to sign)
  const srv = await startServer({ keyless: true });
  const saved = { ...FS }, storageWas = globalThis.localStorage, relayWas = io.relay();
  // (the page's own later reads, tolled(): 0.25 s and 3 s after a toll, end with the test that started them: one left over
  //  began a refresh in the middle of a later test's, which then gave way to it and never came to its read)
  const timeoutWas = globalThis.setTimeout, timers = new Set();
  globalThis.setTimeout = (...a) => { const t = timeoutWas(...a); timers.add(t); return t; };
  const clock = { t: 1_700_000_000_000 };
  setLang('ja');
  srv.stage('holding');
  const world = srv.live(true, { wall: () => clock.t, neighbours: false });
  const stored = new Map(Object.entries(W.storageFor(srv.viewer, { stage: 'holding', lang: 'ja' })));
  globalThis.localStorage = { getItem: k => stored.get(k) ?? null, setItem: (k, v) => { stored.set(k, String(v)); }, removeItem: k => { stored.delete(k); } };
  const h = createHerald({ base: srv.url });
  const s = await h.season();
  const pin = io.setPin({ programId: s.record.programId, cluster: s.record.cluster, seasonId: s.record.season, seasonAddress: s.record.seasonAddress, rulesetHash: toHex(s.season.rulesetHash) });
  h.pin(s.record.season, pin.addresses);
  io.setRelay(`${srv.url}/gw`);
  const chain = new ChainClock({ wall: () => clock.t });
  chain.setAccelerated(true);
  chain.observe(s.record.latestUnix, s.record.latestSlot);
  clock.t += 2_100;
  const s2 = await h.season();
  chain.observe(s2.record.latestUnix, s2.record.latestSlot);
  assert.equal(chain.rate, RATE);
  Object.assign(FS, { mode: 'play', pin, record: s.record, season: s.season, clock: seasonClock(s.season), chain, wallet: { address: srv.viewer.wallet }, session: null, kernel: kernel(),
    citizen: null, holdings: [], provinces: new Map(), overviews: new Map(), chronicle: [], marches: [], book: [], life: new Map(), incoming: [], compose: null });
  C.useHerald(wrap(h));
  const key = book.bookKey({ cluster: s.record.cluster, programId: s.record.programId, seasonId: s.record.season }, srv.viewer.wallet);
  return {
    srv, world, clock, h, stored, key,
    /** Move the clock to `into` game seconds into turn `b` (the world's and the page's: one wall clock). */
    to(b, into = 0) { const at = world.tollAt + 600 * (b - 43) + into; assert.ok(at >= world.now(), 'the clock only moves on'); clock.t += Math.ceil(((at - world.now()) / RATE) * 1000) + 1; assert.equal(bellAt(FS.clock.genesisTs, chain.now()), b); },
    book: () => book.loadBook(book.browserStorage, key),
    /** The page's season poll (app.mjs): the chain time the herald has observed, which the self-reveal is judged on (⑱). */
    async observe() { const r = await h.season(); chain.observe(r.record.latestUnix, r.record.latestSlot); },
    /** T(arrive)'s round time + REVEAL_PUBLISH_MARGIN, in game seconds into turn `arrive + 1` (⑱). */
    publishedInto(arrive) { const be = FS.clock.genesisTs + 600 * (arrive + 1); return roundTime(FS.clock.drand.genesis, FS.clock.drand.period, tlockRound(FS.clock.drand, FS.clock.genesisTs, arrive)) + book.REVEAL_PUBLISH_MARGIN - be; },
    async close() {
      Object.assign(FS, saved);
      for (const k of Object.keys(FS)) if (!(k in saved)) delete FS[k];
      if (storageWas === undefined) delete globalThis.localStorage; else globalThis.localStorage = storageWas;
      io.setRelay(relayWas);
      srv.live(false);
      await srv.close();
      globalThis.setTimeout = timeoutWas; for (const t of timers) clearTimeout(t);
    },
  };
}

/** An open tile two hexes from the village, and the way there. */
function destination(world) {
  const pv = world.province(W.HOME.p, W.HOME.q), o = TILE_OFFSETS[W.HOME.tile];
  const tile = [...Array(61).keys()].find(i => ((pv.passableMask >> BigInt(i)) & 1n) && !pv.sites.includes(i) && i !== W.CAMP_TILE && !pv.entries.some(e => e.state && e.tile === i) && hexDistance(o.q, o.r, TILE_OFFSETS[i].q, TILE_OFFSETS[i].r) === 2);
  const plan = kernel().call('plan_path', { start: tileHex(W.HOME.p, W.HOME.q, W.HOME.tile), dest: tileHex(W.HOME.p, W.HOME.q, tile), unit: 0, blocked: [], seeds: RINGS });
  assert.ok(plan.ok && plan.value, 'a way to the tile');
  return { tile, dirs: plan.value.dirs, secs: plan.value.secs };
}

/**
 * The free host departs for `dest`, sealed as the page seals (the same commit, seal root and plaintext; the seal's
 * bytes are a stand-in, as the world does not open seals): the world takes the Depart, and the entry this device
 * would hold is returned (`state` as asked; not yet in the book).
 */
function depart(o, dest, { arrive, slot = 0, state = 'landed' }) {
  const path = encodePath(dest.dirs);
  const plain = pack({ version: 1, hostId: BigInt(W.HOSTS.free), arriveBell: arrive, destP: W.HOME.p, destQ: W.HOME.q, destTile: dest.tile, stance: 0, retreatBps: 0, pathLen: path.pathLen, path: path.path });
  const salt = new Uint8Array(32).fill(7), seal = Uint8Array.from({ length: 165 }, (_, i) => (i === 0 ? 0x80 : (i * 7) & 0xff));
  const commit = sealCommit(plain, salt), ct = sealCtHash(seal), tip = seasonTipMin(FS.season);
  const r = o.world.order('Depart', { host_id: BigInt(W.HOSTS.free), commit, seal, arrive_bell: arrive, tip, transit_slot: slot });
  assert.equal(r.ok, true, `the world takes the Depart: ${JSON.stringify(r)}`);
  const e = book.entryOf({ host: BigInt(W.HOSTS.free), transitSlot: slot, departBell: o.world.turn(), arriveBell: arrive, holding: o.srv.viewer.holding, plain, salt, commit, sealRoot: sealRootOf(commit, ct), ctHash: ct, seal, round: 1, tip,
    route: { dirs: dest.dirs }, origin: { p: W.HOME.p, q: W.HOME.q, tile: W.HOME.tile } }, () => 0);
  return { ...e, state };
}
const put = (o, entry) => assert.equal(book.saveBook(book.browserStorage, o.key, book.addSealed(o.book(), entry)), true);
const mine = o => o.book().find(e => e.host === String(W.HOSTS.free));
const selfReveals = o => o.world.reveals.filter(r => r.by === 'self').map(r => [r.ok, r.code]);

test('the self-reveal goes out once, after T(arrive) is published: three readings side by side send one, the book keeps its attempt, and a slot the viewer\'s own record lists is not revealed again', async () => {
  const o = await open();
  try {
    await C.refresh();
    assert.equal(FS.nowBell, 42);
    const dest = destination(o.world), arrive = 44, pub = o.publishedInto(arrive);
    put(o, depart(o, dest, { arrive }));
    await C.refresh();
    assert.deepEqual([mine(o).state, mine(o).attempts.length], ['landed', 0]);
    assert.deepEqual(selfReveals(o), [], 'nothing before the arrival turn');
    // ---- the arrival turn (⑱): T(arrive), the round that opens the seal, is the first one at or after the turn's end;
    // until it is published (+ REVEAL_PUBLISH_MARGIN) the material stays in this browser
    for (const into of [30, 590]) {
      o.to(arrive, into); await o.observe();
      await Promise.all([C.refresh(), C.refresh()]);
      assert.deepEqual(selfReveals(o), [], `not in the arrival turn (${into} s in): T(arrive) is not published`);
    }
    o.to(arrive + 1, pub - 4); await o.observe();
    await C.refresh();
    assert.deepEqual(selfReveals(o), [], 'not before its round time + the margin');
    // ---- the page's own clock is past it, the herald's last sample is not: still nothing (judged on the observed time)
    o.to(arrive + 1, 30);
    await C.refresh();
    assert.deepEqual(selfReveals(o), [], 'judged on the chain time the herald observed, not the extrapolated clock');
    // ---- the herald's sample is past it (the delay drawn for this entry is 0): the poll, the toll's read and an
    // order's answer ask for a reading in the same moment
    await o.observe();
    await Promise.all([C.refresh(), C.refresh(), C.refresh()]);
    assert.deepEqual(selfReveals(o), [[true, null]], 'one self-reveal, taken');
    assert.deepEqual(mine(o).attempts.map(a => [a.route, a.result]), [['self', 'accepted']], 'the book holds the one attempt (the reading that came after did not write an older book over it)');
    // ---- two minutes on, the turn after the arrival turn: the destination's envelope does not show the slot (the
    // arrival turn's own file comes when that turn is resolved; `latest` carries another turn's slots), the window is
    // open, the attempt is more than 60 s old. The viewer's own record lists the slot, and that is "seen"
    o.to(arrive + 1, 150); await o.observe();
    await Promise.all([C.refresh(), C.refresh()]);
    const m = FS.marches.find(x => x.entry?.host === String(W.HOSTS.free));
    assert.deepEqual([m.facts.slotPresent, m.facts.pipeline], [false, 'revealing'], 'the envelope does not show it and the window is open');
    assert.deepEqual(selfReveals(o), [[true, null]], 'no second reveal for a slot the herald lists');
    assert.deepEqual([mine(o).state, mine(o).attempts.length], ['revealing', 1], 'what the page says of the march still follows the envelope');
    // ---- the arrival turn resolved: its own file shows the slot
    o.to(arrive + 2, 300); await o.observe();
    await C.refresh();
    assert.deepEqual(selfReveals(o), [[true, null]]);
    assert.equal(mine(o).state, 'revealed', 'the envelope of the arrival turn shows the slot');
    assert.deepEqual(o.srv.requests.filter(r => r.code >= 400), []);
  } finally { await o.close(); }
});

test('the rule\'s own retry still goes out: no slot anywhere 60 s after the first attempt, the window open: once more, and never a third time', async () => {
  const o = await open();
  try {
    await C.refresh();
    const dest = destination(o.world), arrive = 44, pub = o.publishedInto(arrive);
    // (the first attempt is one the keeper never took: written into the book as sent when T(arrive) was published
    // (⑱), the world has no slot)
    const e = depart(o, dest, { arrive, state: 'revealing' });
    put(o, { ...e, attempts: [{ t: o.world.tollAt + 600 * (arrive + 1 - 43) + pub, route: 'self', result: 'accepted' }] });
    o.to(arrive + 1, pub + 35); await o.observe();
    await C.refresh();
    assert.deepEqual(selfReveals(o), [], 'not within 60 s of the first attempt');
    o.to(arrive + 1, pub + 65); await o.observe();
    await Promise.all([C.refresh(), C.refresh()]);
    assert.deepEqual(selfReveals(o), [[true, null]], 'the retry, once');
    assert.equal(mine(o).attempts.length, 2);
    o.to(arrive + 1, 300); await o.observe();
    await C.refresh();
    assert.deepEqual(selfReveals(o), [[true, null]]);
  } finally { await o.close(); }
});

test('a march that landed after the Holding was read is not written off as settled: the next reading sees its transit, and this device reveals it', async () => {
  let afterMe = null;
  const o = await open({ herald: h => ({ ...h, me: async w => { const r = await h.me(w); const f = afterMe; afterMe = null; f?.(); return r; } }) });
  try {
    await C.refresh();
    const dest = destination(o.world), arrive = 44;
    // the Depart lands, and this device's send flow marks its entry `landed`, in the moment after a reading asked
    // for the viewer's record: that reading holds a Holding whose transit record is still free
    afterMe = () => put(o, depart(o, dest, { arrive }));
    await C.refresh();
    assert.equal(FS.holdings[0].transit[0].state, 0, 'the Holding this reading held is the older one');
    assert.equal(mine(o).state, 'landed', 'not settled: the book did not hold the march as on chain when that Holding was read');
    await C.refresh();
    assert.equal(FS.holdings[0].transit[0].state, 1);
    assert.equal(mine(o).state, 'landed');
    assert.equal(FS.marches.filter(x => x.entry?.host === String(W.HOSTS.free)).length, 1, 'the march has its card');
    // (⑱: once T(arrive) is published, in the turn after the arrival turn)
    o.to(arrive + 1, 30); await o.observe();
    await C.refresh();
    assert.deepEqual(selfReveals(o), [[true, null]], 'revealed by this device once T(arrive) is published');
  } finally { await o.close(); }
});

test('a herald that is a moment behind the relay: the march is landed in the book, the Holding still shows its record free: not settled, and revealed once T(arrive) is published (⑱)', async () => {
  // (the viewer's record one answer old: what a herald that folds the chain a moment after the relay confirmed shows)
  let last = null;
  const o = await open({ herald: h => ({ ...h, me: async w => { const r = await h.me(w), was = last ?? r; last = r; return was; } }) });
  try {
    await C.refresh();
    const dest = destination(o.world), arrive = 44;
    put(o, depart(o, dest, { arrive }));
    await C.refresh();
    assert.equal(FS.holdings[0].transit[0].state, 0, 'the Holding the page was shown is the one before the Depart');
    assert.equal(mine(o).state, 'landed', 'a free record before the arrival turn has ended is not "settled"');
    await C.refresh();
    assert.deepEqual([FS.holdings[0].transit[0].state, mine(o).state], [1, 'landed']);
    o.to(arrive + 1, 30); await o.observe();
    await C.refresh(); await C.refresh();
    assert.deepEqual(selfReveals(o), [[true, null]]);
  } finally { await o.close(); }
});

test('an order sealed while the marches are being read stays in the book (the reading writes the book as it stands, not the copy it began with)', async () => {
  let duringRead = null;
  // (the hook runs while a reading waits for the arrival turn's own file of the destination)
  const o = await open({ herald: h => ({ ...h, province: async (p, q, bell) => { const r = await h.province(p, q, bell); if (Number.isInteger(bell)) { const f = duringRead; duringRead = null; f?.(); } return r; } }) });
  try {
    await C.refresh();
    assert.equal(FS.marches.length, 1, 'the march that reached the camp is being followed: a reading waits on the herald for it');
    const dest = destination(o.world);
    // this device's send flow saves a sealed order (before Depart is signed) in the middle of that reading
    const sealed = { ...depart(o, dest, { arrive: 44 }), state: 'sealed' };
    duringRead = () => put(o, sealed);
    await C.refresh();
    assert.equal(duringRead, null, 'the reading did wait on the herald');
    assert.equal(mine(o)?.commit_hex, sealed.commit_hex, 'the sealed order is still in the book');
    await C.refresh();
    assert.equal(mine(o).state, 'landed', 'and is followed from the next reading on');
  } finally { await o.close(); }
});

test('... and one sealed while the reading waits for the turn a host of theirs forms in, its last wait, stays too', async () => {
  let duringRead = null, formsIn = null;
  // (the hook runs while the reading waits for the record of the turn the new host forms in: asked last, after the marches)
  const o = await open({ herald: h => ({ ...h, bellRegion: async (b, region) => { const r = await h.bellRegion(b, region); if (b === formsIn) { const f = duringRead; duringRead = null; f?.(); } return r; } }) });
  try {
    await C.refresh();
    const dest = destination(o.world), bell = o.world.turn();
    const m = o.world.order('Muster', { unit: 0, troops: 200, tile: W.HOME.tile });
    assert.equal(m.ok, true, `the world takes the Muster: ${m.code} ${m.error}`);
    const sealed = { ...depart(o, dest, { arrive: bell + 3 }), state: 'sealed' };
    o.to(bell + 1, 4);   // (that turn is over, its province not resolved yet: the host still forms)
    formsIn = bell; duringRead = () => put(o, sealed);
    await C.refresh();
    assert.equal(duringRead, null, 'the reading did wait for that turn\'s record');
    assert.equal(FS.formingBells.length, 1, 'for the host that forms');
    assert.equal(mine(o)?.commit_hex, sealed.commit_hex, 'the sealed order is still in the book');
  } finally { await o.close(); }
});

test('the order card follows the clock: its arrival turn moves on at the toll and in a turn\'s last seconds, and it says that it moved', async () => {
  const o = await open();
  try {
    await C.refresh();
    const dest = destination(o.world);
    const row = FS.provinces.get(`${W.HOME.p},${W.HOME.q}`).province.entries.find(e => BigInt(e.id) === BigInt(W.HOSTS.free));
    FS.compose = { host: { ...row, id: W.HOSTS.free, troops: 600, tile: W.HOME.tile, unit: 0 }, origin: { p: W.HOME.p, q: W.HOME.q }, stance: 0, retreat: 'never', ratio: null, tip: String(seasonTipMin(FS.season)), quick: [], dest: null, route: null, arriveBell: 44 };
    assert.equal(C.composeTick(), false, 'nothing without a destination');
    o.to(42, 450);
    await C.ACTIONS['dest-quick']({ p: String(W.HOME.p), q: String(W.HOME.q), tile: String(dest.tile) });
    const c = FS.compose;
    assert.ok(c.route && c.route.secs === dest.secs, 'the route is planned');
    assert.deepEqual([c.earliest, c.arriveBell, c.moved ?? null], [44, 44, null], 'two turns at the least');
    assert.equal(C.composeTick(), false, 'nothing to move');
    // ---- the last seconds of the turn: a departure planned now counts as the next turn's (the margin: 90 game
    // seconds on this clock, as on the chain's)
    assert.equal(departMargin(FS.chain.rate), DEPART_MARGIN_SECS);
    o.to(42, 600 - DEPART_MARGIN_SECS - 5);
    assert.equal(C.composeTick(), false, 'not yet');
    o.to(42, 600 - DEPART_MARGIN_SECS + 5);
    assert.equal(C.composeTick(), true);
    assert.deepEqual([c.earliest, c.arriveBell, c.moved], [45, 45, { from: 44, to: 45 }], 'the card names the next turn and says where it came from');
    assert.equal(C.composeTick(), false, 'once');
    // ---- the toll: nothing more to move (the card is already where the new turn's earliest is)
    o.to(43, 10);
    C.tolled();
    assert.deepEqual([FS.nowBell, c.arriveBell, c.moved], [43, 45, { from: 44, to: 45 }]);
    // ---- (the merge's play of 2026-10-11) the card says so in its foot as well: on a phone the page's own cards open
    // as the low sheet, which shows the foot only, and there the summary's turn changed with nothing said
    {
      const { render } = await import('../../permutation-server/web/frontier/hud/marchcard.mjs');
      const card = String(render(FS)), line = '時間が進んだので、到着はターン 45 になりました（さきほどまではターン 44）。';
      const body = card.slice(0, card.indexOf('<footer class="order-foot">')), foot = card.slice(card.indexOf('<footer class="order-foot">'));
      assert.ok(card.includes('<footer class="order-foot">'));
      assert.match(body, new RegExp(`<p class="mc-moved" role="status">.*${line}`), 'where the turn is named');
      assert.match(foot, new RegExp(`<p class="mc-moved mc-moved-foot" aria-hidden="true">.*${line}`), 'and in the foot, before the summary and the seal');
      assert.ok(foot.indexOf('mc-moved-foot') < foot.indexOf('class="order-sum"') && foot.indexOf('class="order-sum"') < foot.indexOf('data-act="march-send"'));
      const css = (await import('node:fs')).readFileSync(new URL('../../permutation-server/web/frontier/frontier.css', import.meta.url), 'utf8');
      assert.match(css, /\n\.mc-moved-foot \{ display: none; \}\n@media \(max-width: 759px\) \{ \.panel\[data-sheet="peek"\] \.order-foot \.mc-moved-foot \{ display: flex; margin: 0; \} \}/, 'shown only while the sheet is folded on a phone: said once on any screen');
    }
    // ---- a card left open for two more turns moves with each, and keeps saying the turn it first named
    o.to(45, 10);
    C.tolled();
    assert.deepEqual([c.earliest, c.arriveBell, c.moved], [47, 47, { from: 44, to: 47 }]);
    // ---- the player's own choice of a later turn stays, and ends the note
    C.ACTIONS['mc-bell']({ d: '2' });
    assert.deepEqual([c.arriveBell, c.moved], [49, null]);
    o.to(46, 10);
    C.tolled();
    assert.deepEqual([c.earliest, c.arriveBell, c.moved], [48, 49, null], 'a chosen turn that can still be reached is not touched');
    // ---- while an order is being sealed and sent the card is left alone
    c.sending = true;
    o.to(48, 10);
    assert.equal(C.composeTick(), false);
    assert.equal(c.arriveBell, 49);
  } finally { await o.close(); }
});

test('the departure margin by the clock\'s rate: 90 game seconds on the chain\'s clock and on a slow sample clock; at least two seconds of the player\'s time on a fast one; never over half a turn', () => {
  assert.deepEqual([undefined, 1, 0, 30, 45, 50, 75, 120, 600].map(r => departMargin(r)), [90, 90, 90, 90, 90, 100, 150, 240, 300]);
  assert.equal(departMargin(NaN), 90);
});

// Round 29: a live march this device's book has no entry for (local play: the page seals, the relay sends, no book
// entry is written) — its card read no turn facts and stood at "waiting for the key" for good. Its stage is now read
// once its arrival turn has come, from this page's own order record bound to the same identity (book key, local-play
// instance, village), transit slot, host and arrival turn; anything else leaves it as before. Reads only.
const scopeOf = o => { const h = FS.holdings[0]; return `${o.key}||${h.p},${h.q},${h.site},${h.gen ?? 0}`; };
const ownOrder = (o, dest, arrive, extra = {}) => ({ id: 'o1', kind: 'march', name: 'Depart', host: String(W.HOSTS.free), dest: { p: W.HOME.p, q: W.HOME.q, tile: dest.tile }, arriveBell: arrive, state: 'accepted', scope: scopeOf(o), transitSlot: 0, ...extra });
const looseCard = () => FS.marches.find(x => x.entry === null && String(x.transit?.hostId) === String(W.HOSTS.free)) ?? null;
/** Readings until the entry-less card is there (the herald may be a moment behind the Depart: see the test above). */
async function untilLoose(n = 6) { for (let i = 0; i < n && !looseCard(); i++) await C.refresh(); assert.ok(looseCard(), 'the march has an entry-less card'); }

test('round 29: an entry-less live march reads its stage from the page\'s own order record of the same identity, slot, host and arrival turn; any other record, or none, leaves it as before; nothing is revealed', async () => {
  const o = await open();
  try {
    await C.refresh();
    const dest = destination(o.world), arrive = 44;
    depart(o, dest, { arrive });   // on chain only: no book entry on this device
    await untilLoose();
    FS.orders = [ownOrder(o, dest, arrive)];
    await C.refresh();
    assert.equal(looseCard().facts.pipeline, null, 'before its arrival turn: no stage read');
    o.to(arrive + 1, 30); await o.observe();
    FS.orders = [];
    await C.refresh();
    assert.equal(looseCard().facts.pipeline, null, 'no record: as before');
    for (const [why, extra] of [['another wallet / program / Season (book key)', { scope: scopeOf(o).replace(o.key, `${o.key}x`) }],
      ['another local-play instance', { scope: scopeOf(o).replace('||', '|inst-2|') }], ['another village', { scope: scopeOf(o).replace(/[^|]*$/, '9,9,9,0') }],
      ['another transit slot', { transitSlot: 1 }], ['no transit slot', { transitSlot: null }], ['another host', { host: '1' }], ['another arrival turn', { arriveBell: arrive + 1 }], ['refused', { state: 'refused' }]]) {
      FS.orders = [ownOrder(o, dest, arrive, extra)];
      await C.refresh();
      assert.equal(looseCard().facts.pipeline, null, `${why}: not used`);
    }
    // two matching records naming different destinations (an old unconfirmed send beside a later one): ambiguous, not used
    FS.orders = [ownOrder(o, dest, arrive, { id: 'o0', state: 'unconfirmed', dest: { p: W.HOME.p, q: W.HOME.q, tile: (dest.tile + 1) % 61 } }), ownOrder(o, dest, arrive)];
    await C.refresh();
    assert.equal(looseCard().facts.pipeline, null, 'ambiguous records: not used');
    FS.orders = [ownOrder(o, dest, arrive)];
    await C.refresh();
    assert.notEqual(looseCard().facts.pipeline, null, `the stage is read: ${looseCard().facts.pipeline}`);
    assert.deepEqual(looseCard().dest, { p: W.HOME.p, q: W.HOME.q, tile: dest.tile });
    assert.deepEqual(selfReveals(o), [], 'nothing revealed from this device (it holds no seal)');
  } finally { await o.close(); }
});

test('round 29: a turn record that cannot be read leaves the stage unconfirmed (no stage from the clock alone)', async () => {
  let fail = false;
  const o = await open({ herald: h => ({ ...h, bellRegion: async (...a) => (fail ? { ok: false, code: 'Unavailable' } : h.bellRegion(...a)) }) });
  try {
    await C.refresh();
    const dest = destination(o.world), arrive = 44;
    depart(o, dest, { arrive });
    await untilLoose();
    FS.orders = [ownOrder(o, dest, arrive)];
    o.to(arrive + 1, 30); await o.observe();
    fail = true; await C.refresh();
    assert.equal(looseCard().facts.pipeline, null, 'read failed: unconfirmed');
    fail = false; await C.refresh();
    assert.notEqual(looseCard().facts.pipeline, null, 'read again: the stage');
  } finally { await o.close(); }
});

test('round 29: a reading during which the village, the herald or the wallet changes — while it waits on the destination or on the turn record — writes nothing (no old transits with new facts)', async () => {
  let during = null, on = null, arriveAt = null;
  const fire = (kind, b) => { if (on === kind && b === arriveAt && during) { const f = during; during = null; f(); } };
  const wrap = h => ({ ...h,
    province: async (p, q, b) => { const r = await h.province(p, q, b); fire('province', b); return r; },
    bellRegion: async (b, region) => { const r = await h.bellRegion(b, region); fire('bellRegion', b); return r; } });
  const o = await open({ herald: wrap });
  try {
    await C.refresh();
    const dest = destination(o.world), arrive = 44;
    arriveAt = arrive;
    depart(o, dest, { arrive });
    await untilLoose();
    FS.orders = [ownOrder(o, dest, arrive)];
    o.to(arrive + 1, 30); await o.observe();
    await C.refresh();
    const before = FS.marches;
    assert.notEqual(looseCard().facts.pipeline, null);
    const homes = FS.holdings, wallet = FS.wallet;
    const cases = [
      ['the village', () => { FS.holdings = [{ ...homes[0], site: homes[0].site + 1 }, ...homes.slice(1)]; }, () => { FS.holdings = homes; }],
      ['the herald', () => { C.useHerald(wrap(o.h)); }, () => {}],
      ['the wallet (the book key)', () => { FS.wallet = { address: 'Other1111111111111111111111111111111111111' }; }, () => { FS.wallet = wallet; }],
    ];
    for (const kind of ['province', 'bellRegion']) for (const [what, change, undo] of cases) {
      on = kind; during = change;
      FS.marches = before; await C.refresh().catch(() => {});
      assert.equal(during, null, `${what} changed while the reading waited on ${kind}`);
      assert.equal(FS.marches, before, `${what} changed during ${kind}: nothing written`);
      undo(); on = null;
    }
  } finally { await o.close(); }
});
