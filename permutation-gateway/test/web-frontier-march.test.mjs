// The Frontier march and play logic of the web page (W3-F; contract §5.10,
// §5.11, §6, §8.3, §9.1, §9.4, I-08, I-27, I-29, I-32, I-44, I-47, I-56):
//  - the rules constants and tables the page pre-checks with, pinned against
//    their Rust definitions; the PS2 kinds it decodes, against logs.json;
//  - the composer: the retreat list ("never" = 0 first), exactly the three
//    tip presets (no zero tip), the arrival window, every pre-send refusal,
//    the plaintext; the WASM planner, earliest bell and `reachable` through
//    the kernel's recorded answers;
//  - the send flow: seal (real IBE, test key) → marchbook saved before
//    Depart is signed → sent → on chain; refusals, lost answers, no storage;
//  - the Depart transaction ≤ 800 B;
//  - the tracker (host locked until settled: HostInTransit), incoming
//    warnings, the holding (stores as the kernel settles them), land states,
//    the site picker, the refile offer, and the UI preferences.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as march from '../../permutation-server/web/frontier/fmarch.mjs';
import * as land from '../../permutation-server/web/frontier/fland.mjs';
import * as flog from '../../permutation-server/web/frontier/flog.mjs';
import * as fui from '../../permutation-server/web/frontier/fui.mjs';
import * as book from '../../permutation-server/web/frontier/marchbook.mjs';
import * as seal from '../../permutation-server/web/frontier/seal.mjs';
import * as W from '../../permutation-server/web/frontier/wasm.mjs';
import * as geo from '../../permutation-server/web/frontier/fgeo.mjs';
import * as io from '../../permutation-server/web/frontier/fchainio.mjs';
import { accountsFor, buildShape, ITEM_WALLS } from '../../permutation-server/web/frontier/fplay.mjs';
import { decode } from '../../permutation-server/web/frontier/fcodec.mjs';
import { hostId } from '../../permutation-server/web/frontier/faddr.mjs';
import { seasonClock } from '../../permutation-server/web/frontier/clock.mjs';
import { decodeOverview } from '../../permutation-server/web/frontier/herald.mjs';
import { TEST_BEACON, ERRORS as ABI_ERRORS } from '../../permutation-server/web/frontier/abi.mjs';
import * as composer from '../../permutation-server/web/frontier/screens/march.mjs';
import { kernel as rulesKernel } from '../screens/kernel.mjs';
import * as order from '../../permutation-server/web/frontier/hud/marchcard.mjs';
import { sealLine, TERMS } from '../../permutation-server/web/frontier/hud/glossary.mjs';
import { renderSurveyHelp } from '../../permutation-server/web/frontier/map/legend.mjs';
import * as trackerScreen from '../../permutation-server/web/frontier/screens/tracker.mjs';
import * as hostScreen from '../../permutation-server/web/frontier/screens/host.mjs';
import * as incomingScreen from '../../permutation-server/web/frontier/screens/incoming.mjs';
import { encodeAccount } from '../../permutation-server/web/sdk/frontier/codec.mjs';
import { minTipLamports, tipPresets } from '../../permutation-server/web/sdk/frontier/fees.mjs';
import { wireTransaction } from '../../permutation-server/web/sdk/solana-tx.mjs';
import { encode as b58 } from '../../permutation-server/web/sdk/base58.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';

const REPO = new URL('../../', import.meta.url);
const read = p => readFileSync(new URL(p, REPO), 'utf8');
const FIX = new URL('fixtures/frontier/', import.meta.url);
const V = JSON.parse(read('frontier-wasm/vectors/wasm-vectors.json'));
const LOGS = JSON.parse(read('frontier-abi/vectors/logs.json'));
const ADDR = JSON.parse(readFileSync(new URL('frontier-vectors.json', import.meta.url), 'utf8')).addresses;
const hex = h => Uint8Array.from(Buffer.from(h, 'hex'));
const toHex = b => Buffer.from(b).toString('hex');
const sha = (...parts) => new Uint8Array(createHash('sha256').update(Buffer.concat(parts.map(p => Buffer.from(p)))).digest());

const SEASON = decode('Season', Buffer.from(JSON.parse(readFileSync(new URL('season.json', FIX), 'utf8')).bytes_b64, 'base64'));
const CLOCK = seasonClock(SEASON);
const acct = (kind, values) => decode(kind, encodeAccount(kind, { SEASON_ID: 1n, ...values }), { seasonId: 1 });

// ------------------------------------------------------------------ pinned against the rules and the ABI
test('the rules constants and tables the page pre-checks with equal their Rust definitions', () => {
  const host = read('permutation-rules/src/frontier/host.rs'), travel = read('permutation-rules/src/frontier/travel.rs'), catalog = read('permutation-rules/src/frontier/catalog.rs');
  const num = (src, re) => { const m = re.exec(src); assert.ok(m, re); return Number(m[1].replace(/_/g, '')); };
  assert.equal(march.RULES.STAMINA_CAP, num(host, /pub const STAMINA_CAP: u16 = ([\d_]+);/));
  assert.equal(march.RULES.MIN_HOST_TROOPS, num(host, /pub const MIN_HOST_TROOPS: MilliTroops = ([\d_]+) \* MILLI/));
  assert.equal(march.RULES.MILLI, num(read('permutation-rules/src/fixed.rs'), /pub const MILLI: i64 = ([\d_]+);/));
  assert.equal(march.RULES.MARCH_STAMINA_BASE, num(travel, /pub const MARCH_STAMINA_BASE: u16 = ([\d_]+);/));
  assert.equal(march.RULES.MARCH_STAMINA_PER_HEX, num(travel, /pub const MARCH_STAMINA_PER_HEX: u16 = ([\d_]+);/));
  assert.equal(march.DEPART_STAMINA, 74, 'travel::march_stamina(32), charged at every Depart (I-32)');
  assert.equal(ITEM_WALLS, num(catalog, /pub const ITEM_WALLS: u8 = (\d+);/));
  // catalog BUILDINGS: resource, per-hour rate and first-copy cost, in item order.
  const block = catalog.slice(catalog.indexOf('pub const BUILDINGS'), catalog.indexOf('];', catalog.indexOf('pub const BUILDINGS')));
  const rows = [...block.matchAll(/resource: Resource::(\w+),\s*per_hour: (\d+),\s*cost: \[([^\]]+)\]/g)].map(m => ({ resource: m[1], perHour: +m[2], cost: m[3].split(',').map(x => +x.trim()) }));
  assert.equal(rows.length, 6);
  assert.deepEqual(land.BUILD_ITEMS.slice(0, 6).map(b => ({ resource: b.resource, perHour: b.perHour, cost: b.cost })), rows);
  assert.deepEqual(land.BUILD_ITEMS.map(b => b.item), [0, 1, 2, 3, 4, 5, 6]);
  assert.equal(land.BUILD_ITEMS[ITEM_WALLS].resource, 'Walls');
  // Units in kernel order; the Scout explores, the Settler never trains nor musters.
  assert.deepEqual(land.UNIT_ORDER, W.UNITS);
  assert.equal(W.UNITS[land.SCOUT], 'Scout');
  assert.equal(W.UNITS[land.SETTLER], 'Settler');
  // The home wedge is the faction's (the simulator's rule; the program's FileTicket checks it).
  assert.match(read('frontier-sim/src/sim.rs'), /let wedges = \[faction, \(faction \+ 1\) % 6, \(faction \+ 5\) % 6\];/);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(land.homeWedge), [0, 1, 2, 3, 4, 5]);
});

test('PS2 records: every kind the page decodes is frontier-abi\'s, field for field, and its vector decodes', () => {
  const byKind = new Map(LOGS.kinds.map(k => [k.kind, k]));
  assert.equal(LOGS.prefix, 'PS2');
  assert.equal(LOGS.version, flog.PS2_VERSION);
  for (const [kind, spec] of Object.entries(flog.KINDS)) {
    const abi = byKind.get(+kind);
    assert.ok(abi, `kind ${kind}`);
    assert.equal(spec.name, abi.name);
    assert.deepEqual(spec.key, abi.key.map(f => [f.name, f.len]), `${abi.name} key`);
    assert.deepEqual(spec.payload, abi.payload.map(f => [f.name, f.len]), `${abi.name} payload`);
    const body = hex(abi.vector.body_without_tail);
    assert.equal(body.length, abi.body_without_tail_len);
    const r = flog.decodeRecord(body);
    assert.equal(r.kind, +kind);
    assert.equal(r.logBell, abi.vector.bell);
    for (const [name] of [...spec.key, ...spec.payload]) assert.ok(name in r, `${abi.name}.${name}`);
    if (abi.vector.body) assert.equal(flog.decodeRecord(hex(abi.vector.body)).name, abi.name, 'the tail is ignored');
  }
  const dep = flog.decodeRecord(hex(byKind.get(30).vector.body_without_tail));
  assert.equal(dep.seal.length, 165);
  assert.equal(dep.commit.length, 32);
  assert.equal(typeof dep.host_id, 'bigint');
  assert.equal(flog.decodeRecord(Uint8Array.of(1, 0xEE, 0, 0, 0, 0)), null, 'a kind the page does not read');
  assert.throws(() => flog.decodeRecord(Uint8Array.of(2, 30, 0, 0, 0, 0)), /version/);
  assert.throws(() => flog.decodeRecord(Uint8Array.of(1, 30, 0, 0, 0, 0, 1)), /short/);
  const page = flog.decodePage([{ seq: '1', body_b64: Buffer.from(hex(byKind.get(41).vector.body_without_tail)).toString('base64') }, { seq: '2', body_b64: 'AQ==' }, { seq: '3', body_b64: 'Ae4AAAAA' }]);
  assert.equal(page.records.length, 1);
  assert.equal(page.records[0].record.name, 'CLASH');
  assert.equal(page.bad, 1);
  assert.equal(flog.TRANSIT_OUTCOMES.length, 8);
});

// ------------------------------------------------------------------ the composer
test('the retreat list: "never" (0) first, the ratios in bps, a custom ratio within 1..60,000 bps (I-27)', () => {
  assert.deepEqual(march.RETREAT_CHOICES.map(c => [c.id, c.bps]), [['never', 0], ['x2', 20_000], ['x1.5', 15_000], ['x1', 10_000], ['x0.5', 5_000], ['custom', null]]);
  assert.equal(march.retreatBps('never'), 0);
  assert.equal(march.retreatBps('custom', 1.25), 12_500);
  assert.equal(march.retreatBps('custom', 6), seal.RETREAT_MAX_BPS);
  assert.equal(march.retreatBps('custom', 6.001), null);
  assert.equal(march.retreatBps('custom', 0), null, 'never is its own choice, not a zero ratio');
  assert.equal(march.retreatBps('custom', 'x'), null);
  assert.equal(march.retreatBps('bogus'), null);
});

test('the tip: exactly the three sponsored presets from the Season, never zero (I-08, I-51)', () => {
  const tipMin = minTipLamports(SEASON.minRevealPriorityMilli, SEASON.revealCuLimit, SEASON.revealLoadedLimit);
  assert.equal(tipMin, 14_671n, '§10.1 at p 0.433, 26.5k CU, L(Reveal) 1,179,648 (current first-home program budget)');
  assert.equal(march.seasonTipMin(SEASON), tipMin);
  const o = march.tipOptions(SEASON);
  assert.deepEqual(o.map(x => x.id), ['standard', 'decisive', 'maximum']);
  assert.deepEqual(o.map(x => x.lamports), tipPresets(tipMin));
  assert.deepEqual(o.map(x => x.lamports), [14_671n, 22_007n, 29_342n]);
  assert.ok(o.every(x => x.lamports > 0n && x.priorityMilli >= 433n));
  const costs = march.marchCosts(SEASON, o[1].lamports);
  assert.deepEqual(costs, { tip: 22_007n, marchFee: 10_000n, sealBond: 20_000n, total: 52_007n });
});

/** A final holding with one host (Spearman, 500 troops) in province (2, 0), a free transit slot. */
// A provisional holding carries its final_ts (round_time(S) + 600) and its ticket bell; default: not yet due.
function world({ state = 2, stamina = 120, ready = 0, pendOp = 0, transit = [], entryState = 1, finalTs = 4_000_000_000, ticketBell = 30, cohorts = [] } = {}) {
  const id = hostId({ p: 2, q: 0, site: 3, gen: 1, seq: 7 });
  const holding = acct('Holding', { P: 2, Q: 0, SITE: 3, GEN: 1, TILE: 30, STATE: state, FACTION: 0, FINAL_TS: finalTs, TICKET_BELL: ticketBell,
    TRANSIT: [0, 1, 2, 3].map(i => transit[i] ?? { STATE: 0 }) });
  const province = acct('Province', { P: 2, Q: 0, RESOLVED_NEXT: 40, SITE_COUNT: 1, SITES: Uint8Array.of(30, ...new Array(11).fill(0)),
    TICKET_COHORTS: [0, 1, 2, 3, 4, 5, 6, 7].map(i => cohorts[i] ?? { BELL: 0, FILED: 0, SETTLED: 0 }),
    ENTRIES: [{ ID: id, FACTION: 0, UNIT: 0, TILE: 30, STATE: entryState, TROOPS: 500_000, STAMINA_VALUE: stamina, STAMINA_BELL: 40, READY_BELL: ready, PEND_OP: pendOp }] });
  return { id, holding, province, host: province.entries[0] };
}
const route = { dirs: [1, 0, 0], pathLen: 3, path: seal.encodePath([1, 0, 0]).path, secs: 360, hexes: 3, provinces: [{ p: 2, q: 0 }] };
const good = (w, patch = {}) => ({ season: SEASON, nowBell: 41, resolvedNext: 40, holding: w.holding, host: w.host, dest: { p: 2, q: 0, tile: 33 }, route,
  earliest: null, arriveBell: 43, stance: 1, retreat: { choice: 'never' }, tip: 14_671n, ...patch });

test('the arrival window: depart + min_lead … depart + max_lead from the Season, raised to the planner\'s earliest bell', () => {
  assert.deepEqual(march.arrivalWindow(SEASON, 41), { min: 43, max: 113 });
  assert.deepEqual(march.arrivalWindow(SEASON, 41, 50), { min: 50, max: 113 });
  assert.deepEqual(march.arrivalWindow(SEASON, 41, 12), { min: 43, max: 113 });
});

test('checkMarch names every refusal before anything is sealed', () => {
  const w = world();
  assert.deepEqual(march.checkMarch(good(w)), []);
  const has = (m, code) => assert.ok(march.checkMarch(m).includes(code), `${code}: ${march.checkMarch(m)}`);
  has(good(world({ state: 1 })), 'NotFinal');
  // (B14, fix-b14-b16: a destination the page knows is not open land — the centre without a Province — is refused;
  //  one it cannot tell about is not)
  has(good(w, { dest: { p: 1, q: -1, tile: 30 }, destOpen: false }), 'DestinationNotOpen');
  assert.deepEqual(march.checkMarch(good(w, { destOpen: true })), []);
  assert.deepEqual(march.checkMarch(good(w, { destOpen: undefined })), []);
  has(good(w, { resolvedNext: 38 }), 'NotResident');
  has(good(world({ pendOp: 5 })), 'HostBusy');
  has(good(world({ entryState: 3 })), 'HostBusy');
  const busy = world({ transit: [{ STATE: 2, HOST_ID: hostId({ p: 2, q: 0, site: 3, gen: 1, seq: 7 }), ARRIVE_BELL: 30 }] });
  has(good(busy), 'HostInTransit');
  has(good(world({ stamina: 72 })), 'Cooldown');
  assert.deepEqual(march.checkMarch(good(world({ stamina: 73 }))), [], 'stamina refills +1 per bell: 73 at bell 40 is the 74 Depart needs at 41');
  has(good(world({ ready: 42 })), 'Cooldown');
  has(good(world({ transit: [0, 1, 2, 3].map(() => ({ STATE: 1, HOST_ID: 9n })) })), 'TransitState');
  has(good(w, { dest: null }), 'NoDestination');
  has(good(w, { dest: { p: 2, q: 0, tile: 61 } }), 'NoDestination');
  has(good(w, { route: null }), 'NoPath');
  has(good(w, { route: { ...route, dirs: new Array(33).fill(0) } }), 'Path');
  has(good(w, { route: { ...route, provinces: [1, 2, 3, 4, 5] } }), 'Path');
  has(good(w, { arriveBell: 42 }), 'ArrivalBell');
  has(good(w, { arriveBell: 114 }), 'ArrivalBell');
  has(good(w, { earliest: 45, arriveBell: 44 }), 'ArrivalBell');
  has(good(w, { stance: 4 }), 'Stance');
  has(good(w, { retreat: { choice: 'custom', ratio: 9 } }), 'Retreat');
  has(good(w, { tip: 0n }), 'TipTooLow');
  has(good(w, { tip: 14_440n }), 'TipTooLow');
  has(good(w, { tip: 20_000n }), 'TipNotPreset');
  has(good(w, { tip: 'abc' }), 'TipTooLow');
});

test('the plaintext is the kernel\'s packing, validated for this host and bell; "never" retreats as 0', () => {
  const w = world();
  const plain = march.plaintextOf(good(w));
  assert.equal(plain.length, 37);
  const p = seal.unpack(plain);
  assert.equal(p.hostId, w.id);
  assert.deepEqual([p.arriveBell, p.destP, p.destQ, p.destTile, p.stance, p.retreatBps, p.pathLen], [43, 2, 0, 33, 1, 0, 3]);
  assert.equal(seal.validate(p, w.id, 43), null);
  assert.equal(seal.unpack(march.plaintextOf(good(w, { retreat: { choice: 'x1.5' } }))).retreatBps, 15_000);
});

/** A kernel answering from the recorded frontier-wasm calls (the real module is PENDING-OWNER, O-M1-12). */
function recordedKernel() {
  const memory = new WebAssembly.Memory({ initial: 4 });
  let top = 1024;
  const alloc = n => { const p = top; top += n + 8; return p; };
  const answers = new Map(V.calls.map(c => [`${c.export}:${c.input}`, c]));
  const x = { memory, alloc, free: () => {} };
  for (const name of W.EXPORTS) {
    x[name] = (ptr, len) => {
      const c = answers.get(`${name}:${toHex(new Uint8Array(memory.buffer, ptr, len))}`);
      const payload = c ? hex(c.output) : new TextEncoder().encode('no vector');
      const out = alloc(5 + payload.length), view = new Uint8Array(memory.buffer, out, 5 + payload.length);
      view[0] = c ? c.status : W.BAD_INPUT;
      new DataView(memory.buffer).setUint32(out + 1, payload.length, true);
      view.set(payload, 5);
      return out;
    };
  }
  return new W.Kernel(x);
}

test('the WASM planner, the earliest bell and `reachable` feed the composer and the warnings', () => {
  const k = recordedKernel();
  const pc = V.calls.find(c => c.export === 'plan_path');
  const from = geo.locate(pc.args.start.q, pc.args.start.r), to = geo.locate(pc.args.dest.q, pc.args.dest.r);
  const r = march.planRoute(k, { from: { p: from.p, q: from.q, tile: from.idx }, to: { p: to.p, q: to.q, tile: to.idx }, unit: pc.args.unit, seeds: pc.args.seeds, blocked: pc.args.blocked });
  assert.equal(r.ok, true, r.code);
  assert.equal(r.route.dirs.length, r.route.hexes);
  assert.ok(r.route.provinces.length <= 4);
  assert.equal(march.planRoute(null, {}).code, 'NoKernel');
  assert.equal(march.planRoute(k, { from: { p: 0, q: 0, tile: 70 }, to: { p: 0, q: 0, tile: 1 }, unit: 0, seeds: [] }).code, 'BadTile');
  assert.equal(march.planRoute(k, { from: { p: from.p, q: from.q, tile: from.idx }, to: { p: to.p, q: to.q, tile: to.idx }, unit: 5, seeds: [] }).code, 'PlannerRefused');
  const ea = V.calls.find(c => c.export === 'earliest_arrival_bell').args;
  const earliest = march.earliestBell(k, { genesisTs: ea.genesis_ts, departTs: ea.depart_ts, secs: ea.secs });
  assert.equal(earliest, 17);
  assert.equal(march.earliestBell(null, ea), null);
  assert.deepEqual(march.arrivalWindow(SEASON, 10, earliest), { min: 17, max: 82 });
  // Incoming: a departure of another faction that can reach the holding by its arrival bell.
  const ra = V.calls.find(c => c.export === 'reachable').args;
  const o = geo.locate(ra.origin.q, ra.origin.r), d = geo.locate(ra.dest.q, ra.dest.r);
  const departBell = (ra.depart_ts - ra.genesis_ts) / 600;
  const dep = { host_id: 1n, origin_p: o.p, origin_q: o.q, origin_tile: o.idx, depart_bell: departBell, arrive_bell: ra.target_bell, dep_mass: 5_000_000, faction: 1 };
  const holdings = [{ p: d.p, q: d.q, site: 2, tile: d.idx }];
  const w = march.incomingWarnings({ kernel: k, departures: [dep, { ...dep, faction: 0 }, { ...dep, arrive_bell: 3 }], holdings, faction: 0, genesisTs: ra.genesis_ts, nowBell: 11 });
  assert.deepEqual(w, [{ holding: { p: d.p, q: d.q, site: 2 }, bell: 16, hosts: 1, troops: 5_000 }]);
  assert.equal(march.incomingWarnings({ kernel: null, departures: [dep], holdings, faction: 0 }), null);
  // (integration of wave 5: a village under its founding shield cannot be marched on, the Reveal is refused `Shielded`
  // while the site's shield bell is later than the arrival bell: no warning for a turn the shield covers; "no bell" is no shield)
  const shieldWarns = shieldUntilBell => march.incomingWarnings({ kernel: k, departures: [dep], holdings: [{ ...holdings[0], shieldUntilBell }], faction: 0, genesisTs: ra.genesis_ts, nowBell: 11 }).length;
  assert.deepEqual([shieldWarns(17), shieldWarns(16), shieldWarns(0), shieldWarns(0xffffffff)], [0, 1, 1, 1]);
  setLang('ja');
  // (hud-4, UX design 11.13: the turn by its number, the village by its name — the province in words when the page
  // does not hold the village — and the destination "sealed", never "unknown" or "secret"; no "rules module")
  const warned = String(incomingScreen.render({ incoming: w }));
  assert.match(warned, /ターン 16 に、[^<]+へ最大 1 の軍勢（5,000 兵）が来るかもしれません。行き先は封印中です。/);
  assert.match(String(incomingScreen.render({ incoming: w, holdings: [{ p: d.p, q: d.q, site: 2, tier: 1 }] })), /ターン 16 に、[^<]+の町へ最大 1 の軍勢/, 'the village by its name');
  assert.doesNotMatch(warned, /第\d+鐘|州 -?\d|秘密|わかりません/);
  assert.match(String(incomingScreen.render({ incoming: null })), /ルールを読み込めていないため、来襲の恐れを調べられません。/);
  assert.match(String(incomingScreen.render({ incoming: [] })), /接近中の敵なし/);   // (ui-trim-1217, owner r0ze 2026-12-17: the no-threat line shortened)
  setLang('en');
  assert.match(String(incomingScreen.render({ incoming: w })), /On turn 16, up to 1 host \(5,000 troops\) may arrive (at|in|on) the [^<]+\. Where they are going is sealed\./);   // (wave 3: a place inside a sentence takes its article and its preposition)
  assert.match(String(incomingScreen.render({ incoming: [{ ...w[0], hosts: 3 }] })), /up to 3 hosts/);
  setLang('ja');
});

// Rewritten with the redesign (UX design sections 1 and 6): the composer was a four-step form on the Marches screen
// (screens/march.mjs render); the order is now one document written on the map (hud/marchcard.mjs render), with the
// stance and the retreat sizes as pictures, the arrival turn as a stepper, and the tip presets behind its fold.
test('the order offers the three tip presets only, "never" first among the retreat choices, and names what blocks sending', () => {
  const w = world();
  const FS = { season: SEASON, nowBell: 41, holdings: [w.holding], provinces: new Map([['2,0', { province: w.province }]]), citizen: { faction: 0 },
    compose: { host: { ...w.host, troops: 500, unit: 0 }, origin: { p: 2, q: 0 }, dest: { p: 2, q: 0, tile: 33 }, route, arriveBell: 43, stance: 0, retreat: 'never', tip: '14671' } };
  const ch = composer.composerChoices(FS);
  assert.deepEqual(ch.tips.map(t => String(t.lamports)), ['14671', '22007', '29342']);
  assert.equal(ch.retreat[0].id, 'never');
  setLang('ja');
  const out = String(order.render(FS));
  assert.match(out, /<section class="order village-read" aria-labelledby="mc-title">/);
  const tips = [...out.matchAll(/name="tip" data-bind="tip" value="(\d+)"/g)].map(m => m[1]);
  assert.deepEqual(tips, ['14671', '22007', '29342'], 'exactly the presets; no zero, no custom tip');
  assert.doesNotMatch(out, /value="0" [^>]*data-bind="tip"|data-bind="tip" value="0"/);
  // the retreat sizes: five pictures, "never" first and chosen
  const retreat = [...out.matchAll(/class="pick" role="radio" aria-checked="(true|false)" aria-label="[^"]*" title="[^"]*" data-act="mc-retreat" data-v="([^"]+)"/g)].map(m => [m[2], m[1]]);
  assert.deepEqual(retreat, [['never', 'true'], ['x2', 'false'], ['x1.5', 'false'], ['x1', 'false'], ['x0.5', 'false']]);
  // the stances: four pictures, each an SVG drawing without a style attribute
  assert.equal((out.match(/data-act="mc-stance" data-v="\d"><svg class="pic"/g) ?? []).length, 4);
  assert.doesNotMatch(out, /\sstyle=/);
  // the arrival turn is a stepper over the window (43 … 113): the earliest cannot go earlier
  assert.match(out, /data-act="mc-bell" data-d="-1" aria-label="1ターン早く" disabled/);
  assert.match(out, /ターン 43 に到着/);
  assert.match(out, /data-act="march-send"\s*data-stable="march-seal">/, 'ready to send');   // (fix-lp85: the seal is data-stable)
  // (wave 2, UX design 11.12) the order's body scrolls by itself and its foot is always whole: one line that sums the
  // order up (where to, the arrival turn, the stance), a press on which shows the whole order, then the seal
  assert.match(out, /^<section class="order village-read" aria-labelledby="mc-title"><div class="order-body" data-scroll="order">/);
  const foot = out.slice(out.indexOf('<footer class="order-foot">'));
  assert.match(foot, /^<footer class="order-foot"><button type="button" class="order-sum" data-act="order-open" aria-label="命令のまとめ：[^"]+へ、ターン 43 に到着、構えは待機の構え">/);
  assert.match(foot, /<strong class="os-dest">[^<]+<\/strong><\/span><span class="os-part"><svg[^>]*><use[^>]*#bell"\/><\/svg>ターン 43<\/span><span class="os-part"><svg[^>]*><use[^>]*#shield"\/><\/svg>待機の構え<\/span>/);
  assert.ok(foot.indexOf('class="order-sum"') < foot.indexOf('data-act="march-send"'), 'the summary stands above the seal');
  assert.doesNotMatch(out.slice(0, out.indexOf('<footer')), /data-act="march-send"|data-act="compose-close"/, 'the seal is in the foot, not in what scrolls');
  // (hud-4, UX design 11.13) the seal in ONE sentence, the same in the order card, the legend and the help
  // (hud/glossary.mjs sealLine). It speaks of who can open the seal, not of "only you see it until the turn ends":
  // the rule locks the seal to the end of the arrival turn, and the sender's own device may reveal from that turn's start.
  assert.equal(sealLine(), '行き先と構えは封印され、到着のターンが終わるまで、ほかの人には開けられません。');
  assert.ok(out.includes(`<span class="mc-sealed">`) && out.includes(`<span>${sealLine()}</span></span>`), 'the order says the seal\'s one sentence');
  assert.ok(TERMS.seal.text().startsWith(sealLine()), 'the help says the same sentence first');
  assert.ok(String(renderSurveyHelp()).includes(`<li><strong>封印した進軍</strong> ${sealLine()}</li>`), 'the legend says the same sentence');
  assert.doesNotMatch(out + TERMS.seal.text() + String(renderSurveyHelp()), /あなたにしか見えません|秘密|ターンが始まるまで/, 'no other boundary and no secrecy wording anywhere');
  // the order's numbers can be reconciled by a new player: the place by its name and how far it is (no coordinates,
  // no minutes there), then the arrival turn, and ONE line that says why a short way still waits for its turn
  assert.match(out, /<strong class="mc-dest-name">[^<]+<\/strong>\s*<span class="mc-route">\d+ マス先<\/span>/, 'where to and how far: no coordinates, no minutes');
  // (rewritten with the fix pass on the second review: the card had three notions of time beside the dial, the
  // arrival turn, a bare clock time and the road's minutes; it keeps the turn and how far off it is)
  assert.match(out, /<p class="muted mc-when">進軍は、ターンの始まりにそろって到着します。いちばん早くてターン 43 です。<\/p>/, 'the earliest turn, in one sentence');
  assert.doesNotMatch(out, /道のりは約|ごろ<\/span>/, 'no road minutes and no bare clock time on the card');
  assert.ok((out.match(/約 \d+ 分/g) ?? []).length <= 1, 'at most one count of minutes on the card: how far off the arrival is');
  assert.match(out, /<h3 id="mc-title">進軍：槍兵 500<\/h3><span class="c-sub">[^<（]+から<\/span>/, 'the host by its unit and troops, from a place by its name');
  assert.doesNotMatch(out.replace(/<details class="fold" data-fold="o-more"[\s\S]*?<\/details>/, ''), /州 -?\d|乱数|鐘|顔ぶれ|中継/, 'no coordinates, no seed, no bell and no relay outside the order\'s details');
  // no tile number and no lamports on the play screen: the place by its name, the costs under "More → details"
  assert.doesNotMatch(out.replace(/<label>[^<]*<input name="tile"/, ''), /マス \d|ランポート|キーパー|frontier\.wasm/);
  const blocked = String(order.render({ ...FS, compose: { ...FS.compose, tip: '0' } }));
  assert.match(blocked, /data-act="march-send" disabled/);
  assert.match(blocked, /チップが最低額に足りません/);
  // (fix-lp85, LP85-10: the first reason also stands in the foot, beside the disabled seal — the list above scrolls away)
  const bfoot = /<footer class="order-foot">[\s\S]*?<\/footer>/.exec(blocked)?.[0] ?? '';
  assert.match(bfoot, /<p class="order-irrev order-blocked" aria-hidden="true">[\s\S]*?<span>[^<]*チップが最低額に足りません[^<]*<\/span><\/p>/, 'the reason beside the seal');
  assert.ok(bfoot.indexOf('order-blocked') < bfoot.indexOf('data-act="march-send"'), 'above the seal');
  assert.doesNotMatch(/<footer class="order-foot">[\s\S]*?<\/footer>/.exec(out)?.[0] ?? '', /order-blocked/, 'a sendable order has no such line');
  // (hud-4: the file's name is an internal word; the error says the rules file is missing)
  const noRules = String(order.render({ ...FS, compose: { ...FS.compose, route: null, routeError: 'NoWasm' } }));
  assert.match(noRules, /このサーバーにはルールのファイルがまだありません/, 'a rules file that failed to load is said in its error');
  assert.doesNotMatch(noRules, /frontier\.wasm|モジュール/);
  // before a destination: the hint, the nearby places by name, the coordinates behind a fold
  const empty = String(order.render({ ...FS, compose: { ...FS.compose, dest: null, route: null, quick: [{ kind: 'camp', p: 2, q: 0, tile: 32 }] } }));
  assert.match(empty, /地図で行き先のマスを選んでください/);
  assert.match(empty, /data-act="dest-quick" data-p="2" data-q="0" data-tile="32"/);
  assert.match(empty, /<details class="fold" data-fold="o-coords"/);
  assert.doesNotMatch(empty, /data-act="march-send"/);
  assert.match(empty, /<footer class="order-foot"><button type="button" class="order-sum order-sum-empty" data-act="order-open">[\s\S]*行き先はまだ決まっていません[\s\S]*data-act="compose-close"/, 'the foot says nothing is chosen yet and offers the way out');
  // the Marches screen leads back to an order in progress
  assert.match(String(composer.render(FS)), /data-act="sel-open"/);
  assert.doesNotMatch(String(composer.render({ ...FS, compose: null })), /data-act="sel-open"/);
  setLang('en');
  const en = String(order.render(FS)).replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]*>/g, ' ');
  assert.doesNotMatch(en, /[぀-ヿ㐀-鿿]/, en);
  assert.match(en, /Arrives on turn 43/);
  assert.match(en, /March: 500 Spearmen/, 'a unit with its count as English says it');
  assert.match(en, /The destination and the stance are sealed: nobody else can open the seal until the arrival turn ends\./);
  assert.match(en, /Marches arrive together as a turn begins\. The earliest for this one is turn 43\./);
  assert.match(en, /\d+ tiles? away/);
  setLang('ja');
});

// ------------------------------------------------------------------ the send flow
function memoryStorage() { const m = new Map(); return { m, get: k => m.get(k) ?? null, set: (k, v) => { m.set(k, v); return true; } }; }

test('an open march follows the current reachable turn in its card, checks, result estimate and sealed order', async () => {
  const w = world(); w.province.resolvedNext = 60;
  let now = CLOCK.genesisTs + 61 * 600 + 100;
  const FS = { season: SEASON, nowBell: 56, clock: CLOCK, chain: { now: () => now }, kernel: rulesKernel(),
    holdings: [w.holding], provinces: new Map([['2,0', { province: w.province }]]), citizen: { faction: 0 },
    compose: { host: { ...w.host, troops: 500 }, origin: { p: 2, q: 0 }, dest: { p: 2, q: 0, tile: 33 },
      route, earliest: 58, arriveBell: 58, stance: 0, retreat: 'never', tip: '14671' } };
  const m = composer.composerMarch(FS);
  assert.deepEqual([m.nowBell, m.arriveBell, order.bellWindow(FS).value], [61, 63, 63]);
  assert.deepEqual(march.checkMarch(m), [], 'waiting leaves a valid order without touching its stepper');
  const html = String(order.render(FS));
  assert.match(html, /ターン 63 に到着/);
  assert.doesNotMatch(html, /そのターンには着けません|結果の目安まで 0:00/);
  // when the result is known: the turn it is drawn in and the wait in whole minutes, from the same time as before
  // (07-HUD-TEXT-FX: no ticking clock, no 「ゲーム内」 note)
  const t = composer.marchTiming(FS, m.arriveBell);
  const turn = Math.floor((t.resultAbout - CLOCK.genesisTs) / 600);
  assert.ok(turn > m.arriveBell, 'the result comes after the arrival turn');
  assert.match(html, new RegExp(`結果はターン ${turn} ごろ（約 ${Math.max(1, Math.round(t.resultIn / 60))} 分後）`));
  assert.doesNotMatch(html, /結果の目安|ゲーム内/);
  assert.match(html, /data-act="march-send"\s*data-stable="march-seal">/, 'the displayed order can depart');
  assert.ok(composer.marchTiming(FS, m.arriveBell).resultIn > 0);
  let submitted;
  const sent = await march.sendMarch({ ...m, holdingAddress: 'H' }, {
    seal: req => { assert.equal(req.arriveBell, 63); assert.equal(seal.unpack(req.plain).arriveBell, 63); return seal.sealMarch(req, { inline: true }); },
    clock: CLOCK, publicKey: TEST_BEACON.publicKey, storage: memoryStorage(), bookKey: 'waiting-order', session: {}, accounts: {},
    submit: async req => { submitted = req; return { ok: true, signature: 'waiting' }; }, track: async () => ({ ok: true, state: 'landed' }),
  });
  assert.equal(sent.ok, true, sent.code); assert.equal(submitted.fields.arrive_bell, 63);

  FS.compose.route = { ...route, secs: 2000 };
  assert.equal(composer.composerArrival(FS).value, 65, 'long routes recompute the rules kernel travel minimum too');
  FS.compose.arriveBell = 68;
  assert.equal(composer.composerArrival(FS).value, 68, 'a later turn the player chose remains selected while valid');
  FS.compose.sendingArrival = composer.composerArrival(FS); FS.compose.sending = true;
  now += 6000;
  assert.equal(composer.composerMarch(FS).arriveBell, 68, 'a sealed or sending order never drifts to another turn');
});

test('sendMarch: seal (T(arrive), self-audited) → marchbook saved before signing → Depart → on chain', async () => {
  const w = world();
  const clock = { ...CLOCK };
  const storage = memoryStorage();
  const key = 'ps-fmarch:localnet:P:1:W';
  const steps = [];
  let submitted = null;
  const r = await march.sendMarch({ ...good(w), holdingAddress: 'HoLdInG1111111111111111111111111111111111111' }, {
    seal: req => seal.sealMarch(req, { inline: true }), clock, publicKey: TEST_BEACON.publicKey, storage, bookKey: key, session: { publicKey: 'S' },
    accounts: { a: 1 },
    submit: async req => {
      // The record is on this device before any key signs (§9.1).
      const saved = book.loadBook(storage, key);
      assert.equal(saved.length, 1);
      assert.equal(saved[0].state, 'sealed');
      assert.ok(!('k' in saved[0]) && !('sigma' in saved[0]));
      submitted = req;
      return { ok: true, signature: 'SIG' };
    },
    track: async sig => { assert.equal(sig, 'SIG'); return { ok: true, state: 'landed', slot: 9 }; },
    onStep: s => steps.push(s),
  });
  assert.equal(r.ok, true, `${r.code} ${r.error ?? ''}`);
  assert.deepEqual(steps, march.SEND_STEPS);
  assert.equal(submitted.name, 'Depart');
  assert.deepEqual(submitted.signer, { session: { publicKey: 'S' } });
  const f = submitted.fields;
  assert.equal(f.transit_slot, 0);
  assert.equal(f.arrive_bell, 43);
  assert.equal(f.tip, 14_671n);
  assert.equal(f.host_id, w.id);
  assert.equal(f.seal.length, 165);
  const e = book.loadBook(storage, key)[0];
  assert.equal(e.state, 'landed');
  assert.equal(e.signature, 'SIG');
  // The stored pair is the one Depart carried, and it names the transit's seal root.
  assert.equal(e.commit_hex, toHex(f.commit));
  assert.equal(e.seal_b64, Buffer.from(f.seal).toString('base64'));
  assert.equal(e.sealRoot_hex, toHex(sha(f.commit, sha(f.seal))));
  assert.equal(e.round, seal.sealRound(clock, 43), 'sealed to T(arrive_bell)');
  assert.equal(e.holding, 'HoLdInG1111111111111111111111111111111111111');
  // The material a self-reveal posts: no key, no signature.
  assert.deepEqual(Object.keys(book.revealMaterial(e)).sort(), ['ct_hash_b64', 'holding', 'plain_b64', 'salt_b64', 'transit_slot']);
});

test('sendMarch: a refusal marks the entry failed (it may be re-sealed); a lost answer keeps it; no storage, no send', async () => {
  const w = world();
  const base = { seal: req => seal.sealMarch(req, { inline: true }), clock: CLOCK, publicKey: TEST_BEACON.publicKey, bookKey: 'k', session: {}, accounts: {}, track: async () => ({ ok: true }) };
  let storage = memoryStorage();
  let r = await march.sendMarch({ ...good(w), holdingAddress: 'h' }, { ...base, storage, submit: async () => ({ ok: false, code: 'TipNotPreset' }) });
  assert.deepEqual([r.ok, r.step, r.code], [false, 'sent', 'TipNotPreset']);
  assert.equal(book.loadBook(storage, 'k')[0].state, 'failed');
  r = await march.sendMarch({ ...good(w), holdingAddress: 'h' }, { ...base, storage, submit: async () => ({ ok: true, signature: 'S2' }) });
  assert.equal(r.ok, true, 'a failed march may be sealed again');
  storage = memoryStorage();
  r = await march.sendMarch({ ...good(w), holdingAddress: 'h' }, { ...base, storage, submit: async () => ({ ok: false, code: 'network' }) });
  assert.equal(book.loadBook(storage, 'k')[0].state, 'sealed', 'a lost answer may still land: kept for reconciliation');
  r = await march.sendMarch({ ...good(w), holdingAddress: 'h' }, { ...base, storage, submit: async () => ({ ok: true, signature: 'S3' }), track: async () => ({ ok: false, state: 'failed', code: 'HostInTransit', programCode: 58 }) });
  assert.deepEqual([r.ok, r.step, r.code, r.programCode], [false, 'onChain', 'HostInTransit', 58]);
  assert.equal(book.loadBook(storage, 'k')[0].state, 'failed');
  let called = false;
  r = await march.sendMarch({ ...good(w), holdingAddress: 'h' }, { ...base, storage: { get: () => null, set: () => false }, submit: async () => { called = true; return { ok: true }; } });
  assert.deepEqual([r.ok, r.code, called], [false, 'NotSaved', false], 'never sent without its record');
  r = await march.sendMarch({ ...good(w, { tip: 0n }), holdingAddress: 'h' }, { ...base, storage: memoryStorage(), submit: async () => { called = true; return { ok: true }; } });
  assert.deepEqual([r.ok, r.step, r.code, called], [false, 'check', 'TipTooLow', false]);
  r = await march.sendMarch({ ...good(w), holdingAddress: 'h' }, { ...base, storage: memoryStorage(), seal: async () => ({ ok: false, code: 'SealAuditFailed' }), submit: async () => { called = true; return { ok: true }; } });
  assert.deepEqual([r.ok, r.step, r.code, called], [false, 'sealing', 'SealAuditFailed', false]);
});

test('(fix-march-held) sendMarch: a refusal carrying the program code (the local runner\'s rejection) keeps it on the answer; the entry is failed, not held', async () => {
  const w = world();
  const base = { seal: req => seal.sealMarch(req, { inline: true }), clock: CLOCK, publicKey: TEST_BEACON.publicKey, bookKey: 'k', session: {}, accounts: {}, track: async () => ({ ok: true }) };
  const storage = memoryStorage();
  const r = await march.sendMarch({ ...good(w), holdingAddress: 'h' }, { ...base, storage, submit: async () => ({ ok: false, code: 'LocalMarchRejected', error: 'LocalMarchRejected', programCode: 26 }) });
  assert.deepEqual([r.ok, r.step, r.code, r.programCode], [false, 'sent', 'LocalMarchRejected', 26]);
  const e = book.loadBook(storage, 'k')[0];
  assert.deepEqual([e.state, e.failure, e.signature ?? null], ['failed', 'LocalMarchRejected', null], 'not `sent`: nothing holds the host');
  // without a program code, none is invented
  const r2 = await march.sendMarch({ ...good(w), holdingAddress: 'h' }, { ...base, storage: memoryStorage(), submit: async () => ({ ok: false, code: 'TipNotPreset' }) });
  assert.equal(Object.hasOwn(r2, 'programCode'), false);
});

test('sendMarch: an earliest bell gone stale by send time refuses ArrivalBell before sealing (wave-3 review)', async () => {
  const w = world();
  let sealed = false, sent = false;
  const storage = memoryStorage();
  const r = await march.sendMarch({ ...good(w), holdingAddress: 'h' }, {
    earliestAtSend: () => 44, // the chosen bell is 43
    seal: async () => { sealed = true; return { ok: false }; }, clock: CLOCK, publicKey: TEST_BEACON.publicKey,
    storage, bookKey: 'k', session: {}, accounts: {}, submit: async () => { sent = true; return { ok: true }; }, track: async () => ({ ok: true }),
  });
  assert.deepEqual([r.ok, r.step, r.code, r.earliest], [false, 'check', 'ArrivalBell', 44]);
  assert.deepEqual([sealed, sent, storage.m.size], [false, false, 0], 'nothing sealed, saved or sent');
  // A fresh earliest bell at or before the chosen one changes nothing.
  const ok = await march.sendMarch({ ...good(w), holdingAddress: 'h' }, {
    earliestAtSend: () => 43, seal: req => seal.sealMarch(req, { inline: true }), clock: CLOCK, publicKey: TEST_BEACON.publicKey,
    storage: memoryStorage(), bookKey: 'k', session: {}, accounts: {}, submit: async () => ({ ok: true, signature: 'S' }), track: async () => ({ ok: true }),
  });
  assert.equal(ok.ok, true, ok.code);
  assert.equal(march.DEPART_MARGIN_SECS, 90);
});

// ------------------------------------------------------------------ a send across a turn rollover
test('the rollover refusals of a Depart are ArrivalBell and NotResident by the program\'s names and numbers; nothing else is sent again', () => {
  const T = march.transientMarchFailure;
  assert.deepEqual(march.TRANSIENT_DEPART, { ArrivalBell: 31, NotResident: 26 });
  // the numbers are the ABI's, and Depart answers exactly these for a stale arrival and a province a turn behind
  for (const [name, code] of Object.entries(march.TRANSIENT_DEPART)) assert.ok(ABI_ERRORS.some(e => e[0] === code && e[1] === name), name);
  const depart = read('permutation-frontier/src/proc/host.rs');
  assert.match(depart, /if x\.arrive_bell < lo \|\| x\.arrive_bell > hi \|\| x\.arrive_bell >= pl\.pc\.season\.end_bell \{\s*return Err\(FrontierError::ArrivalBell\.into\(\)\);/);
  assert.match(depart, /if !ap::resident_ok\(rn, b\) \{\s*return Err\(FrontierError::NotResident\.into\(\)\);/);
  assert.equal(T({ ok: false, step: 'check', code: 'ArrivalBell', earliest: 44 }), 'ArrivalBell');
  assert.equal(T({ ok: false, step: 'check', code: 'NotResident' }), 'NotResident');
  assert.equal(T({ ok: false, step: 'sent', code: 'ArrivalBell', programCode: 31, httpStatus: 400 }), 'ArrivalBell', 'the relay\'s simulation names the program error');
  assert.equal(T({ ok: false, step: 'onChain', code: 'NotResident', programCode: 26 }), 'NotResident');
  assert.equal(T({ ok: false, step: 'onChain', code: 'TransactionFailed', programCode: 31 }), 'ArrivalBell', 'by number when the name is missing');
  assert.equal(T({ ok: false, step: 'onChain', code: 'TransactionFailed' }), null);
  for (const code of ['HostInTransit', 'HostBusy', 'Cooldown', 'TransitState', 'Path', 'NotFinal', 'TipNotPreset', 'TipTooLow', 'NoPath', 'network', 'Unconfirmed', 'Expired', 'QuotaExceeded', 'SealAuditFailed', 'NotSaved', 'AlreadySent', 'BlockhashExpired', 'SimulationFailed'])
    assert.equal(T({ ok: false, code }), null, code);
  assert.equal(T({ ok: false, code: 'HostInTransit', programCode: 31 }), null, 'another name is never read as a rollover');
  assert.equal(T({ ok: true, code: 'ArrivalBell' }), null);
  assert.equal(T(null), null);
  assert.deepEqual([march.MARCH_ATTEMPTS, march.RETRY_WINDOW_MS], [3, 20_000]);
});

/** sendMarchRetrying's deps over a scripted relay and chain: `answers[i]` is attempt i's submit answer (or `{track}`). */
function retryRig(answers, { fresh = () => ({ nowBell: 42, resolvedNext: 41 }), earliest = () => null, submitMs = 0 } = {}) {
  const rig = { storage: memoryStorage(), sent: [], waits: [], retries: [], nudges: 0, refreshes: 0, t: 0 };
  rig.deps = {
    seal: req => seal.sealMarch(req, { inline: true }), clock: CLOCK, publicKey: TEST_BEACON.publicKey, storage: rig.storage, bookKey: 'k', session: {}, accounts: { a: 1 },
    submit: async req => { rig.t += submitMs; rig.sent.push(req); const a = answers[Math.min(rig.sent.length, answers.length) - 1]; return a.track ? { ok: true, signature: `S${rig.sent.length}` } : a; },
    track: async sig => { const a = answers[Math.min(Number(sig.slice(1)), answers.length) - 1]; return a.track ?? { ok: true, state: 'landed', slot: 1 }; },
    earliestAtSend: () => earliest(rig), refresh: async () => fresh(rig.refreshes++), nudge: async () => { rig.nudges++; return { ok: true }; },
    wait: async ms => { rig.waits.push(ms); rig.t += ms; }, nowMs: () => rig.t, onRetry: x => rig.retries.push(x),
  };
  return rig;
}
const sealedOrder = req => { const e = { ...req.fields }; return [e.host_id, e.tip, e.transit_slot]; };
const plainOf = (rig, arriveBell) => seal.unpack(book.materialBytes(book.loadBook(rig.storage, 'k').find(e => e.arriveBell === arriveBell)).plain);

test('a turn that rolls over under a sealed march: sent again once with the arrival moved, the order itself untouched', async () => {
  const w = world();
  const landed = { ok: true, signature: 'S2' };
  const rig = retryRig([{ ok: false, code: 'ArrivalBell', programCode: 31, error: 'the transaction would fail: ArrivalBell (31)' }, landed]);
  const m = { ...good(w, { stance: 2, retreat: { choice: 'x1.5' } }), holdingAddress: 'h' };
  const r = await march.sendMarchRetrying(m, rig.deps);
  assert.equal(r.ok, true, `${r.code} ${r.error ?? ''}`);
  assert.deepEqual([r.attempts, r.arriveFrom, r.arriveBell], [2, 43, 44], 'the answer says the arrival moved from 43 to 44');
  assert.equal(rig.sent.length, 2);
  assert.deepEqual(rig.sent.map(x => x.fields.arrive_bell), [43, 44], 'turn 42 + min_lead 2');
  assert.deepEqual(rig.waits, [march.RETRY_WAIT_MS]);
  assert.deepEqual(rig.retries, [{ attempt: 2, kind: 'ArrivalBell', arriveBell: 44, from: 43, earliest: null }], 'one status line for the player');
  assert.equal(rig.nudges, 0, 'the province was not behind: the keeper is not asked');
  // the same host, tip and transit record, and a new seal bound to the new arrival turn
  assert.deepEqual(sealedOrder(rig.sent[1]), sealedOrder(rig.sent[0]));
  assert.notDeepEqual(rig.sent[1].fields.commit, rig.sent[0].fields.commit);
  const a = plainOf(rig, 43), b = plainOf(rig, 44);
  for (const k of ['hostId', 'destP', 'destQ', 'destTile', 'stance', 'retreatBps', 'pathLen']) assert.equal(b[k], a[k], k);
  assert.deepEqual([b.destP, b.destQ, b.destTile, b.stance, b.retreatBps, b.arriveBell], [2, 0, 33, 2, 15_000, 44]);
  assert.deepEqual(Array.from(b.path), Array.from(a.path));
  assert.deepEqual(book.loadBook(rig.storage, 'k').map(e => [e.arriveBell, e.state]).sort(), [[43, 'failed'], [44, 'landed']]);
  assert.deepEqual([m.arriveBell, m.stance, m.dest], [43, 2, { p: 2, q: 0, tile: 33 }], 'the caller\'s march is not written to');
});

test('the retry recomputes the earliest arrival, and keeps a later arrival turn the player chose', async () => {
  const w = world();
  // the route is longer than the minimum lead: the page's own check refuses the stale arrival before sealing
  let rig = retryRig([{ ok: true, signature: 'S1' }], { earliest: x => (x.waits.length ? 47 : 46) });
  let r = await march.sendMarchRetrying({ ...good(w, { earliest: 45, arriveBell: 45 }), holdingAddress: 'h' }, rig.deps);
  assert.deepEqual([r.ok, r.attempts, r.arriveFrom, r.arriveBell], [true, 2, 45, 47]);
  assert.deepEqual(rig.sent.map(x => x.fields.arrive_bell), [47], 'the first try never left the page');
  assert.equal(rig.retries[0].earliest, 47);
  // a deliberately later turn is still inside the new window: kept
  rig = retryRig([{ ok: false, code: 'ArrivalBell', programCode: 31 }, { ok: true, signature: 'S2' }]);
  r = await march.sendMarchRetrying({ ...good(w, { arriveBell: 50 }), holdingAddress: 'h' }, rig.deps);
  assert.deepEqual([r.ok, r.attempts, r.arriveFrom, r.arriveBell], [true, 2, 50, 50]);
  assert.deepEqual(rig.sent.map(x => x.fields.arrive_bell), [50, 50]);
});

test('a province a turn behind: the keeper is asked once and the send waits for it inside the window', async () => {
  const w = world();
  // the page's check: resolved through 38 at turn 41; the second read shows it caught up
  let rig = retryRig([{ ok: true, signature: 'S1' }], { fresh: i => (i === 0 ? { nowBell: 41, resolvedNext: 38 } : { nowBell: 41, resolvedNext: 40 }) });
  let r = await march.sendMarchRetrying({ ...good(w, { resolvedNext: 38 }), holdingAddress: 'h' }, rig.deps);
  assert.deepEqual([r.ok, r.attempts, r.arriveFrom, r.arriveBell], [true, 2, 43, 43], 'the turn did not change: the arrival stays');
  assert.deepEqual([rig.nudges, rig.refreshes, rig.sent.length], [1, 2, 1]);
  assert.deepEqual(rig.waits, [march.RETRY_WAIT_MS, march.RETRY_WAIT_MS], 'waiting for the province is not an attempt');
  assert.equal(rig.retries[0].kind, 'NotResident');
  // the chain's own answer, with the turn rolled over as well
  rig = retryRig([{ track: { ok: false, state: 'failed', code: 'NotResident', programCode: 26 } }, { ok: true, signature: 'S2' }]);
  r = await march.sendMarchRetrying({ ...good(w), holdingAddress: 'h' }, rig.deps);
  assert.deepEqual([r.ok, r.attempts, r.arriveFrom, r.arriveBell, rig.nudges], [true, 2, 43, 44, 1]);
  // a province that never catches up: the window ends the wait
  rig = retryRig([{ ok: true, signature: 'S1' }], { fresh: () => ({ nowBell: 41, resolvedNext: 38 }) });
  r = await march.sendMarchRetrying({ ...good(w, { resolvedNext: 38 }), holdingAddress: 'h' }, rig.deps);
  assert.deepEqual([r.ok, r.step, r.code, rig.sent.length], [false, 'check', 'NotResident', 0]);
  assert.ok(r.attempts <= march.MARCH_ATTEMPTS && rig.t <= march.RETRY_WINDOW_MS + march.RETRY_WAIT_MS, `${r.attempts} attempts in ${rig.t} ms`);
});

test('the retry gives up after 3 attempts or 20 seconds, and never repeats another refusal or a lost answer', async () => {
  const w = world();
  const stale = { ok: false, code: 'ArrivalBell', programCode: 31 };
  let turn = 41;
  let rig = retryRig([stale], { fresh: () => ({ nowBell: ++turn, resolvedNext: turn - 1 }) });
  let r = await march.sendMarchRetrying({ ...good(w), holdingAddress: 'h' }, rig.deps);
  assert.deepEqual([r.ok, r.step, r.code, r.attempts], [false, 'sent', 'ArrivalBell', 3]);
  assert.equal(rig.sent.length, 3);
  assert.deepEqual(rig.waits, [march.RETRY_WAIT_MS, march.RETRY_WAIT_MS]);
  assert.deepEqual([r.arriveFrom, r.arriveBell], [43, 45], 'the answer carries the last arrival tried');
  // slow sends: no new attempt once 20 s have passed since the first refusal
  rig = retryRig([stale], { submitMs: 20_000 });
  r = await march.sendMarchRetrying({ ...good(w), holdingAddress: 'h' }, rig.deps);
  assert.deepEqual([r.ok, r.attempts, rig.sent.length], [false, 2, 2]);
  // any other refusal is the answer at once
  for (const refusal of [{ ok: false, code: 'HostInTransit', programCode: 58 }, { ok: false, code: 'TipNotPreset' }, { ok: false, code: 'network' }, { ok: false, code: 'QuotaExceeded', httpStatus: 429 },
    { track: { ok: false, state: 'unknown', code: 'Unconfirmed' } }, { track: { ok: false, state: 'expired', code: 'Expired' } }, { track: { ok: false, state: 'failed', code: 'Cooldown', programCode: 29 } }]) {
    rig = retryRig([refusal, { ok: true, signature: 'S2' }]);
    r = await march.sendMarchRetrying({ ...good(w), holdingAddress: 'h' }, rig.deps);
    assert.deepEqual([r.ok, r.attempts, rig.sent.length, rig.waits.length, rig.retries.length, rig.nudges, rig.refreshes], [false, 1, 1, 0, 0, 0, 0], JSON.stringify(refusal));
    assert.equal(r.code, refusal.code ?? refusal.track.code);
  }
  // a refusal of the page's own check that no rollover explains (no arrival chosen; the host is busy)
  rig = retryRig([{ ok: true, signature: 'S1' }]);
  r = await march.sendMarchRetrying({ ...good(w, { arriveBell: 200 }), holdingAddress: 'h' }, rig.deps);
  assert.deepEqual([r.ok, r.code, r.attempts, rig.sent.length, rig.waits.length], [false, 'ArrivalBell', 1, 0, 0], 'an arrival past the window is not moved');
  r = await march.sendMarchRetrying({ ...good(world({ pendOp: 5 })), holdingAddress: 'h' }, rig.deps);
  assert.deepEqual([r.ok, r.code, r.attempts, rig.waits.length], [false, 'HostBusy', 1, 0]);
  // and a plain success is one send
  rig = retryRig([{ ok: true, signature: 'S1' }]);
  r = await march.sendMarchRetrying({ ...good(w), holdingAddress: 'h' }, rig.deps);
  assert.deepEqual([r.ok, r.attempts, r.arriveFrom, r.arriveBell, rig.sent.length, rig.waits.length], [true, 1, 43, 43, 1, 0]);
});

test('the Depart transaction the page builds is at most 800 bytes (§9.4) and within its budget ceiling', () => {
  io.setPin({ programId: ADDR.program, cluster: 'localnet', seasonId: 1 });
  const A = io.pinned().addresses;
  const session = b58(new Uint8Array(32).fill(7)), feePayer = b58(new Uint8Array(32).fill(9)), blockhash = b58(new Uint8Array(32).fill(3));
  const accounts = accountsFor('Depart', { addresses: A, wallet: ADDR.citizen.wallet, actor: session, holding: { p: 2, q: 0, site: 3 }, province: { p: 2, q: 0 } });
  const fields = { host_id: 2n ** 63n, commit: new Uint8Array(32), seal: new Uint8Array(165), arrive_bell: 4_000_000, tip: 29_342n, transit_slot: 3 };
  const { message, budget, signers } = buildShape({ programId: A.programId, name: 'Depart', accounts, fields, feePayer, blockhash });
  assert.deepEqual(signers, [session]);
  const wire = wireTransaction(message, [new Uint8Array(64), new Uint8Array(64)]);
  assert.ok(wire.length <= 800, `Depart is ${wire.length} B`);
  assert.ok(wire.length <= budget.txCeiling);
  assert.deepEqual(io.messageProblems(message, { feePayer, blockhash, tag: 0x50, signers, cuLimit: budget.cuLimit, loadedLimit: budget.loadedLimit, expected: buildShape({ programId: A.programId, name: 'Depart', accounts, fields, feePayer, blockhash }).expected }), []);
  assert.throws(() => accountsFor('Reveal', { addresses: A }), /not a shape this page sends/, 'a Reveal is never a client transaction (I-24)');
});

test('S1 seasons (profile 3) name the ABI v2 accounts, as MC seasons (profile 2) do', () => {
  io.setPin({ programId: ADDR.program, cluster: 'localnet', seasonId: 1 });
  const A = io.pinned().addresses;
  const v = profile => ({ addresses: A, wallet: ADDR.citizen.wallet, actor: ADDR.citizen.wallet, holding: { p: 2, q: 0, site: 3 }, profile });
  for (const name of ['Harvest', 'Train', 'Build']) {
    assert.equal(accountsFor(name, v(1)).province, undefined, `${name}: M1 names no Province`);
    assert.equal(accountsFor(name, v(2)).province, A.of('Province', { p: 2, q: 0 }), `${name}: MC`);
    assert.equal(accountsFor(name, v(3)).province, A.of('Province', { p: 2, q: 0 }), `${name}: S1`);
  }
  for (const name of ['Dissolve', 'Explore', 'Depart']) {
    assert.equal(accountsFor(name, v(1)).holding_province, undefined);
    assert.equal(accountsFor(name, v(3)).holding_province, A.of('Province', { p: 2, q: 0 }), `${name}: S1`);
  }
});

// ------------------------------------------------------------------ the tracker and the lock
test('the tracker: steps from chain facts; the host stays locked until its transit is settled (HostInTransit)', () => {
  const e = { ...book.entryOf({ host: 5n, transitSlot: 1, departBell: 40, arriveBell: 43, holding: 'h', plain: new Uint8Array(37), salt: new Uint8Array(32), commit: new Uint8Array(32), sealRoot: new Uint8Array(32), ctHash: new Uint8Array(32), round: 1, tip: 14472 }), state: 'landed' };
  const live = { state: 1, hostId: 5n, arriveBell: 43 };
  let t = march.tracker({ entry: e, transit: live, nowBell: 41, pipeline: 'open' });
  assert.deepEqual(t.steps.map(s => s.state), ['done', 'now', 'next', 'next', 'next', 'next']);
  assert.equal(t.locked, true);
  t = march.tracker({ entry: e, transit: live, nowBell: 44, pipeline: 'revealing', slotPresent: true });
  assert.deepEqual(t.steps.map(s => s.state), ['done', 'done', 'done', 'done', 'now', 'next']);
  t = march.tracker({ entry: e, transit: { ...live, state: 2 }, nowBell: 46, pipeline: 'resolved' });
  assert.equal(t.closedUnrevealed, true, 'no slot when the window closed: routed or refused at settlement');
  assert.equal(t.locked, true, 'values settled (state 2) is still in transit until SettleTransit');
  t = march.tracker({ entry: e, transit: null, nowBell: 50, pipeline: 'resolved', settled: { outcome: 'Stays' } });
  assert.deepEqual([t.locked, t.steps.every(s => s.state === 'done'), t.outcome], [false, true, 'Stays']);
  t = march.tracker({ entry: null, transit: live, nowBell: 41 });
  assert.equal(t.hint, 'keepersWillReveal');
  const selfE = { ...e, attempts: [{ t: 1, route: 'self', result: 'accepted' }], state: 'revealing' };
  assert.equal(march.tracker({ entry: selfE, transit: live, nowBell: 43 }).route, 'self');
  setLang('ja');
  // (hud-4, UX design 11.13) the card: three things a player follows — set out, arrived, the result — instead of the
  // rules' six steps (those wait behind a fold); the arrival by its TURN; no beacon, no "settle", no coordinates
  const m0 = { entry: e, transit: live, facts: { nowBell: 41, pipeline: 'open' } };
  assert.deepEqual(trackerScreen.phasesOf(march.tracker({ entry: e, transit: live, nowBell: 41, pipeline: 'open' })), [{ id: 'depart', state: 'done' }, { id: 'arrive', state: 'now' }, { id: 'result', state: 'next' }]);
  assert.deepEqual(trackerScreen.phasesOf(march.tracker({ entry: e, transit: live, nowBell: 44, pipeline: 'revealing', slotPresent: true })).map(x => x.state), ['done', 'done', 'now'], 'arrived: the result is awaited');
  assert.deepEqual(trackerScreen.phasesOf(march.tracker({ entry: e, transit: null, nowBell: 50, pipeline: 'resolved', settled: { outcome: 'Stays' } })).map(x => x.state), ['done', 'done', 'done']);
  const card = String(trackerScreen.renderMarch(m0));
  assert.match(card, /ターン 43 に到着/);
  const names = [...card.matchAll(/<span class="track-name">([^<]+)<\/span>/g)].map(x => x[1]);
  assert.deepEqual(names, ['出発', '到着', '結果'], 'three phases in sight');
  assert.match(card, /<ol class="track track-phases" aria-label="進軍の流れ"><li class="done">[\s\S]*?<li class="now">[\s\S]*?<li class="next">/);
  assert.match(card, /<p class="march-now"><strong>到着のターンを待っています<\/strong>/);
  assert.match(card, /<details class="fold" data-fold="m-steps-\d+"\s*><summary><span class="fold-sum">くわしい段階<\/span>/, 'the six steps on demand');
  assert.equal((card.match(/<ol class="list track-steps">[\s\S]*?<\/ol>/)?.[0].match(/<li /g) ?? []).length, 6);
  assert.match(card, /進軍の結果を受け取るまで、この軍勢は出発・解散・探索ができません（ふつうは自動で受け取ります）。/);
  assert.match(card, /（行き先と構えはあなたにだけ見えます）/, 'what this browser sealed is shown to it alone, and says so while the seal is closed');
  assert.match(String(trackerScreen.renderMarch({ entry: e, transit: live, facts: { nowBell: 44, pipeline: 'revealing', slotPresent: true } })), /（封は開けられました）/, 'once the seal is open the card no longer says "only you"');
  assert.doesNotMatch(card.replace(/<svg[\s\S]*?<\/svg>/g, ''), /ビーコン|精算|第\d+鐘|鐘|州 -?\d|キーパー|秘密/);
  // a march this browser did not seal: no destination is known here, and the line says how the seal gets opened
  const other = String(trackerScreen.renderMarch({ entry: null, transit: live, facts: { nowBell: 41, pipeline: 'open' } }));
  assert.match(other, /この端末には封の控えがありません。封は、到着のターンが終わったあと自動で開けられます。/);
  assert.doesNotMatch(other, /march-secret/);
  // the device that sealed it opens it when the arrival turn begins
  assert.match(String(trackerScreen.renderMarch({ entry: selfE, transit: live, facts: { nowBell: 43, pipeline: 'open' } })), /到着のターンが始まると、この端末が封を開けます（ウォレットの操作は要りません）。/);
  assert.match(String(trackerScreen.renderMarch({ entry: e, transit: live, facts: { nowBell: 44, pipeline: 'resolved', settleReady: true }, dest: { p: 2, q: 0 } })), /data-act="settle-transit"[^>]*>結果を受け取る</);
  assert.equal(trackerScreen.privateLine(e), `${trackerScreen.privateLine(e).split(' · ')[0]} · 待機の構え`, 'the private line: the place by its name, then the stance (no coordinates)');
  assert.doesNotMatch(trackerScreen.privateLine(e), /州|（/);
  setLang('en');
  const cardEn = String(trackerScreen.renderMarch(m0)).replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]*>/g, ' ');
  assert.match(cardEn, /Until the result of this march is collected, the host cannot march, dissolve or explore/);
  assert.match(cardEn, /Departure\s+\(done\)\s+Arrival\s+\(now\)\s+Result/);
  assert.match(cardEn, /Waiting for the arrival turn/);
  assert.doesNotMatch(cardEn, /beacon|settle|\bbell\b|Anchored|[぀-ヿ㐀-鿿]/i);
  setLang('ja');
  // The host panel says the same and disables its actions.
  const w = world({ transit: [{ STATE: 1, HOST_ID: hostId({ p: 2, q: 0, site: 3, gen: 1, seq: 7 }), ARRIVE_BELL: 43 }] });
  const FS = { holdings: [w.holding], provinces: new Map([['2,0', { province: w.province }]]), nowBell: 41 };
  const rows = hostScreen.hostRows(FS);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].inTransit, true);
  assert.deepEqual(land.actionBlocks('Depart', { holding: w.holding, province: w.province, nowBell: 41, host: rows[0] }), ['HostInTransit']);
  const html = String(hostScreen.render(FS));
  assert.match(html, /data-act="compose" data-host="\d+" disabled/);
  assert.match(html, /進軍の結果を受け取るまで、この軍勢は出発・解散・探索ができません/);
  assert.doesNotMatch(html, /精算/);
});

// ------------------------------------------------------------------ holdings, land and preferences
test('stores settle as the kernel does (Accrual::value_at), pinned by the recorded accrual_at call', () => {
  const c = V.calls.find(x => x.export === 'accrual_at');
  const a = Object.fromEntries(Object.entries(c.args.accrual).map(([k, v]) => [k, BigInt(v)]));
  assert.equal(land.accrualAt(a, Number(c.args.t)), W.DECODE.accrual_at(hex(c.output)));
  assert.equal(land.accrualAt({ value: 1000n, rate: 3600n, cap: 5000n, t0: 0n, frac: 0n }, 3600), 4600n);
  assert.equal(land.accrualAt({ value: 6000n, rate: 3600n, cap: 5000n, t0: 0n, frac: 0n }, 3600), 6000n, 'above the cap: kept, not raised');
  assert.equal(land.accrualAt({ value: 1000n, rate: -3601n, cap: 5000n, t0: 0n, frac: 0n }, 1), 998n, 'floor division as div_euclid');
  assert.equal(land.accrualAt({ value: 10n, rate: -36_000n, cap: 0n, t0: 0n, frac: 0n }, 7200), 0n, 'never below zero');
  assert.equal(land.accrualAt({ value: 7n, rate: 99n, cap: 9n, t0: 100n, frac: 0n }, 50), 7n, 'before t0');
  const h = acct('Holding', { STORES: [{ VALUE: 250_000n, RATE: 12_000n, CAP: 1_000_000n, T0: 0n, FRAC: 0n }] });
  assert.deepEqual(land.storesAt(h, 3600, ['Food', 'Wood', 'Stone', 'Ore', 'Horses', 'Gold', 'Science', 'Influence'])[0], { resource: 'Food', value: 262, perHour: 12, cap: 1000 }, '250 + 12 per hour after an hour');
});

test('land states, the ticket card, the refile offer and the escrow (I-47)', () => {
  const c = (over = {}) => acct('Citizen', { TICKET_BELL: 0xffffffff, FLAGS: 1, ...over });
  assert.equal(land.landState(null).stage, 'none');
  assert.equal(land.landState(null).escrowNeeded, 7_152_640n, 'rent of a 1,280-B Holding');
  assert.equal(land.landState(c()).stage, 'joined');
  const t = land.landState(c({ TICKET_BELL: 40, TICKET_NEXT: 1, TICKET_SITES: [{ P: 3, Q: 0, SITE: 2 }, { P: 3, Q: 0, SITE: 5 }], TICKET_ESCROW: 7_152_640n }));
  assert.deepEqual([t.stage, t.ticket.bell, t.ticket.next, t.ticket.sites.length, t.escrowNeeded], ['ticket', 40, 1, 2, 0n]);
  assert.equal(land.landState(c({ FLAGS: 9, HOLDING: [{ P: 3, Q: 0, SITE: 2, GEN: 1 }] })).stage, 'provisional');
  assert.equal(land.landState(c({ FLAGS: 5, HOLDING: [{ P: 3, Q: 0, SITE: 2, GEN: 1 }] })).stage, 'final');
  assert.equal(land.landState(c({ FLAGS: 17 })).stage, 'refugee');
  assert.equal(land.landState(c({ TICKET_ESCROW: 1_000n })).escrowNeeded, 7_151_640n);
  const times = land.ticketTimes(CLOCK, 40);
  assert.equal(times.resultAbout, CLOCK.genesisTs + 600 * 41 + CLOCK.window(40) + CLOCK.margin);
  assert.equal(times.cohortEndsBy, CLOCK.genesisTs + 600 * 64, 'the cohort closes by ticket_bell + 24');
});

test('the site picker: free sites of the home wedge in rings ≥ 2, from the overview and then the Province', () => {
  const ov = decodeOverview(readFileSync(new URL('overview-2-40.bin', FIX)));
  const overviews = new Map([[2, ov]]);
  const free = land.freeByWedge(overviews);
  assert.equal(free.length, 6);
  for (const f of [0, 1, 2, 3, 4, 5]) {
    for (const c of land.candidateProvinces(overviews, f)) {
      assert.equal(geo.wedgeOf(c.p, c.q), f);
      assert.ok(c.ring >= 2 && c.free > 0);
    }
  }
  assert.equal(land.candidateProvinces(new Map([[1, { ring: 1, provinces: ov.provinces }]]), 0).length, 0, 'rings 0–1 are reserved (I-30)');
  const pr = acct('Province', { P: 3, Q: -1, SITE_COUNT: 3, SITES: Uint8Array.of(4, 9, 17, 0, 0, 0, 0, 0, 0, 0, 0, 0), SITE_MIRROR: [{ STATE: 0 }, { STATE: 1 }, { STATE: 3 }, { STATE: 0 }] });
  assert.deepEqual(land.freeSitesOf(pr), [{ p: 3, q: -1, site: 0, tile: 4 }, { p: 3, q: -1, site: 2, tile: 17 }], 'a released site is free; none beyond site_count');
  assert.deepEqual(land.freeSitesOf({ ...pr, p: 1, q: 0 }), []);
  assert.equal(land.siteAllowed(geo.wedgeOf(3, -1), { p: 3, q: -1, site: 2 }), true);
  assert.equal(land.siteAllowed((geo.wedgeOf(3, -1) + 1) % 6, { p: 3, q: -1, site: 2 }), false);
});

test('explore targets: passable, unexplored tiles next to the Scout; resident actions wait for finality (I-29)', () => {
  assert.deepEqual(land.tileNeighbours(30).sort((a, b) => a - b), [21, 22, 29, 31, 38, 39]);
  assert.equal(land.tileNeighbours(0).length, 3);
  const pass = [21, 22, 29, 31, 38].reduce((m, i) => m | (1n << BigInt(i)), 0n);
  const pr = { exploredMask: 1n << 22n, passableMask: pass };
  assert.deepEqual(land.exploreTargets(pr, { tile: 30 }).sort((a, b) => a - b), [21, 29, 31, 38]);
  const w = world({ state: 1 });
  assert.deepEqual(land.actionBlocks('Muster', { holding: w.holding, province: w.province, nowBell: 41 }), ['NotFinal']);
  assert.deepEqual(land.actionBlocks('Harvest', { holding: w.holding, province: w.province, nowBell: 41 }), [], 'harvest, build and train run while provisional');
  assert.deepEqual(land.actionBlocks('Garrison', { holding: world().holding, province: w.province, nowBell: 45 }), ['NotResident']);
  const scoutless = { ...land.hostsIn(world().province, world().holding, 41)[0] };
  assert.ok(land.actionBlocks('Explore', { holding: world().holding, province: w.province, nowBell: 41, host: scoutless }).includes('NotScout'));
});

test('lazy finality (W6-D): a provisional holding counts as final once final_ts passed and its cohort is closed, as the program flips it', () => {
  const T = 1_800_000_000;
  const at = (w, now, nowBell = 41) => land.actionBlocks('Muster', { holding: w.holding, province: w.province, nowBell, now });
  // Not yet: final_ts ahead.
  assert.deepEqual(at(world({ state: 1, finalTs: T }), T - 1), ['NotFinal']);
  // final_ts passed, the cohort of bell 30 still open (1 of 2 settled): not yet.
  const open = world({ state: 1, finalTs: T, ticketBell: 30, cohorts: [{ BELL: 30, FILED: 2, SETTLED: 1 }] });
  assert.deepEqual(at(open, T), ['NotFinal']);
  // … unless 24 bells passed since the ticket bell (the cohort expires).
  assert.deepEqual(at(open, T, 54), ['NotResident'], 'bell 54 = 30 + 24: closed (the province now lags, a separate block)');
  // Settled cohort, or no record of that bell at all: the flip is due; Muster is allowed.
  assert.deepEqual(at(world({ state: 1, finalTs: T, ticketBell: 30, cohorts: [{ BELL: 30, FILED: 2, SETTLED: 2 }] }), T), []);
  assert.deepEqual(at(world({ state: 1, finalTs: T, ticketBell: 30, cohorts: [{ BELL: 29, FILED: 3, SETTLED: 0 }] }), T), []);
  // The flip needs the holding's own Province (an action carrying another province does not flip it).
  const w = world({ state: 1, finalTs: T });
  const elsewhere = { ...w.province, p: 3 };
  assert.deepEqual(land.actionBlocks('Muster', { holding: w.holding, province: elsewhere, nowBell: 41, now: T }), ['NotFinal']);
  assert.equal(land.cohortClosed(w.province, 30, 41), true);
  assert.equal(land.finalityDue(world().holding, w.province, T, 41), false, 'a final holding has nothing due');
  assert.equal(land.isFinal(world().holding, null, 0, 0), true);
  // The composer applies the same rule.
  assert.ok(!march.checkMarch(good(w, { province: w.province, now: T })).includes('NotFinal'));
  assert.ok(march.checkMarch(good(w, { province: w.province, now: T - 1 })).includes('NotFinal'));
});

test('TICKET_SEEN_BELLS: a ticket filed but never seen open counts as seen this many bells after its filing bell', () => {
  assert.equal(land.TICKET_SEEN_BELLS, 3);
});

test('ps-fui: season-scoped preferences, defaults for anything damaged, the last ticket for a refile', () => {
  const s = memoryStorage();
  const key = fui.uiKey({ cluster: 'localnet', programId: 'P', seasonId: '1' });
  assert.equal(key, 'ps-fui:localnet:P:1');
  assert.deepEqual(fui.loadUi(s, key), { ...fui.DEFAULTS, dismissed: [] });
  fui.saveUi(s, key, { fog: false, tab: 'marches', lastTicket: [{ p: 3, q: 0, site: 2 }] });
  assert.deepEqual(fui.loadUi(s, key), { v: 1, fog: false, lod: 'world', tab: 'marches', dismissed: [], lastTicket: [{ p: 3, q: 0, site: 2 }], ticketSeen: true, lastTicketBell: null, autoPan: false, battleFx: 'normal', guide: 'all', effects: 'full', waitPanel: 'open', shake: 'on' });
  // the effects level (fx/motion.mjs): a chosen level is kept, anything else reads as 'full'
  assert.equal(fui.saveUi(s, key, { effects: 'reduced' }).effects, 'reduced');
  assert.equal(fui.saveUi(s, key, { effects: 'off' }).effects, 'off');
  s.set(key, JSON.stringify({ v: 1, fog: 'no', tab: 'evil', lod: 'x', lastTicket: [{ p: 1, q: 0, site: 99 }], dismissed: [1, 'a'], ticketSeen: 'x', lastTicketBell: -3, effects: 'loud' }));
  assert.deepEqual(fui.loadUi(s, key), { v: 1, fog: true, lod: 'world', tab: 'map', dismissed: ['a'], lastTicket: null, ticketSeen: true, lastTicketBell: null, autoPan: false, battleFx: 'normal', guide: 'all', effects: 'full', waitPanel: 'open', shake: 'on' });
  // (pt-first-battle, Q-PT-13) the "While you wait" panel's fold: 'open' | 'closed', anything else reads as 'open'
  assert.equal(fui.saveUi(s, key, { waitPanel: 'closed' }).waitPanel, 'closed');
  assert.equal(fui.saveUi(s, key, { waitPanel: 'gone' }).waitPanel, 'open');
  // (wyl16-playback) the screen shake's own switch: 'on' | 'off' (#575's, the one form of the stack), anything else 'on'
  assert.equal(fui.saveUi(s, key, { shake: 'off' }).shake, 'off');
  assert.equal(fui.saveUi(s, key, { shake: 'on' }).shake, 'on');
  assert.equal(fui.saveUi(s, key, { shake: 'x' }).shake, 'on');
  assert.equal(fui.saveUi(s, key, { shake: false }).shake, 'on', 'no boolean form (fix-wyl16-stack: #575\'s one switch)');
  // W6-D: a ticket filed but not yet shown by the herald is not "ended"; the
  // filing bell is kept with it (integ-W6 review).
  fui.saveUi(s, key, { lastTicket: [{ p: 3, q: 0, site: 2 }], ticketSeen: false, lastTicketBell: 40 });
  assert.equal(fui.loadUi(s, key).ticketSeen, false);
  assert.equal(fui.loadUi(s, key).lastTicketBell, 40);
  assert.equal(fui.saveUi(s, key, { lastTicketBell: 7.5 }).lastTicketBell, null, 'a damaged bell reads as none');
  s.set(key, '{not json');
  assert.equal(fui.loadUi(s, key).fog, true);
});
