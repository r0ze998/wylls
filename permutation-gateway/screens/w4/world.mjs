// A SIMULATED WORLD 4 (launch-lane3, 2026-12-25): a small conquest world in memory with World 4's own season numbers
// (frontier-abi/vectors/v2/presets.json `S1_DEVNET_WORLD4`, written by the Rust code), five rings of land and castles,
// any number of players, and what the live world's program, keeper and herald do with a march: Depart, the seal opened by
// the beacon at the arrival turn, the battle, the return, the siege. For tests and for playing the page and the AI
// residents against each other on this machine. No key, no network, no chain; nothing here is World 4 itself.
//
// What is REAL in it: the land, the routes and every battle are the rules kernel's (frontier-v3.wasm, the file World 4's
// page loads; the battle's builder and outcome are checked against each other by digest); the accounts are written by the
// v2 layout table and the map files by the herald's formats, and the page's own decoders read them; the seals are opened
// with quicknet's published round signatures (beacon.json).
// What is WRITTEN OUT here from the Rust sources: the write-back of a battle, departures and returns (../rules.mjs, the
// sample world's transcription), the castle rule (permutation-rules/src/frontier/keep.rs `advance_by`, `take_by`; a tie
// between equal donors goes to the lowest id, not to the beacon's), the program's checks of Depart, Muster and Train.
// What is SIMPLER: no bandit camps, no S1 buildings or caravans, a village's economy is the M1 rules', one settle pass
// brings the whole world to `now`.
import { readFileSync } from 'node:fs';
import { sha256 } from '../../../permutation-server/web/sdk/sha256.mjs';
import { fromHex, toHex, toBase64, u32le } from '../../../permutation-server/web/sdk/bytes.mjs';
import { decode as unb58, encode as b58 } from '../../../permutation-server/web/sdk/base58.mjs';
import { encodeAccount, decodeIxData } from '../../../permutation-server/web/sdk/frontier/codec.mjs';
import { minTipLamports } from '../../../permutation-server/web/sdk/frontier/fees.mjs';
import { parseTransaction } from '../../../permutation-server/web/sdk/solana-tx.mjs';
import { ERRORS } from '../../../permutation-server/web/sdk/frontier/abi-v2-errors.mjs';
import { QUICKNET } from '../../../permutation-server/web/frontier/abi.mjs';
import { decode as decodeAccount } from '../../../permutation-server/web/frontier/fcodec.mjs';
import { seasonAddresses, hostId, hostParts } from '../../../permutation-server/web/frontier/faddr.mjs';
import { ringOf, wedgeOf, regionOf, ringProvinces, homeNation, provinceIndex, provincesWithin, provinceFromIndex, TILE_OFFSETS } from '../../../permutation-server/web/frontier/fgeo.mjs';
import { marchOrder, CONTROL_MAGIC, CONTROL_HEADER, CONTROL_PROVINCE, CONTROL_MARCH, OVERVIEW_MAGIC, OVERVIEW2_MAGIC, OVERVIEW_HEADER, OVERVIEW_RECORD, OVERVIEW2_RECORD, KEEP_TILE_NONE } from '../../../permutation-server/web/frontier/herald.mjs';
import { loadKernel, centreKernel } from '../../../permutation-server/web/frontier/wasm.mjs';
import { KINDS } from '../../../permutation-server/web/frontier/flog.mjs';
import { pathStep, unpack, ctHash as sealCtHash, sealRoot as sealRootOf } from '../../../permutation-server/web/frontier/seal.mjs';
import { openSeal } from '../../../permutation-server/web/frontier/seal-worker.mjs';
import { buildClashArgs, resolveArgs, decodeClashOut } from '../../../permutation-server/web/frontier/screens/report.mjs';
import * as R from '../rules.mjs';

const { ES, OP, TS, TF, FATE, MILLI } = R;
const read = p => readFileSync(new URL(p, import.meta.url));
const PRESETS = JSON.parse(read('../../../frontier-abi/vectors/v2/presets.json')), W4 = PRESETS.presets_s1.find(x => x.name === 'S1_DEVNET_WORLD4').fields;
const BEACON = JSON.parse(read('./beacon.json'));
/** The rules' hash World 4's Season names, and the season's own numbers. */
export const RULESET_HASH = PRESETS.ruleset_hash_v3, PRESET = W4;
/** When turn 0 began; the beacon's values are kept for turns FIRST_TURN … LAST_TURN. */
export const GENESIS_TS = BEACON.genesisTs, FIRST_TURN = BEACON.firstTurn, LAST_TURN = BEACON.firstTurn + BEACON.signatures.length - 1;
export const TURN_SECS = W4.base.bell_secs, DEPART_STAMINA = W4.conquest.depart_stamina, STARTER_HOST = W4.conquest.starter_host, KEEP_TURNS = W4.conquest.keep_bells;
/** After a turn's end: its beacon value is out and the seals are opened; then the reveal window, the seed's margin, and the province is resolved. */
export const OPEN_AFTER = 10, RESOLVE_AFTER = W4.base.reveal_window + W4.base.seed_margin + 15;
export const TIP = Number(minTipLamports(W4.base.min_reveal_priority_milli, W4.base.reveal_cu_limit, W4.base.reveal_loaded_limit));
const NO_BELL = 0xffffffff, NONE = 0xff, KEEP_ID_BASE = 0xffffffffffffffffn - 0x10000n, STARTS_AT = 100_000;
const CODE = Object.fromEntries(ERRORS.errors.filter(e => e.program).map(e => [e.name, e.code]));

const same = (a, b) => BigInt(a) === BigInt(b);
const key = (p, q) => `${p},${q}`;
const up = v => (Array.isArray(v) ? v.map(up) : v && typeof v === 'object' && !(v instanceof Uint8Array) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k.replace(/[A-Z]/g, c => `_${c}`).toUpperCase(), up(x)])) : v);
const mirror = (o = {}) => ({ state: 0, faction: 0, order: 0, tier: 0, gen: 0, tierNext: 0, heldSinceHour: 0, garrison: 0, pend0Bell: NO_BELL, pend0Delta: 0, pend1Bell: NO_BELL, pend1Delta: 0, tierNextBell: NO_BELL, wallsCommitted: 0,
  wallItem0Bell: NO_BELL, wallItem0Delta: 0, wallItem1Bell: NO_BELL, wallItem1Delta: 0, shieldUntilBell: 0, ...o });
const entry = (o = {}) => ({ id: 0n, faction: 0, unit: 0, tile: 0, state: ES.FREE, troops: 0, staminaValue: 0, dealtBps: 0, staminaBell: 0, readyBell: 0, fromBell: 0, pendBell: 0, pendOp: 0, opA: 0, opB: 0, opTroops: 0, opRef: 0, ...o });
const rotate = ([q, r], k) => { for (let i = 0; i < k; i++) [q, r] = [-r, q + r]; return [q, r]; };
const tileAt = new Map(TILE_OFFSETS.map((o, i) => [`${o.q},${o.r}`, i]));
/** keep.rs `keep_tile_symmetric`: the first passable tile that is no village site, in wedge 0's order turned into the province's wedge. */
export function keepTile(terrain, sites, siteCount, wedge) {
  const taken = new Set(sites.slice(0, siteCount));
  for (const o of TILE_OFFSETS) { const i = tileAt.get(rotate([o.q, o.r], wedge % 6).join(',')); if (terrain[i] <= 3 && !taken.has(i)) return i; }
  return null;
}
/** One event's body (PS2), field for field from flog.mjs's table. */
function ps2(kind, bell, fields) {
  const parts = [Uint8Array.of(1, kind), u32le(bell)];
  for (const [name, len] of [...KINDS[kind].key, ...KINDS[kind].payload]) {
    const v = fields[name] ?? 0, b = new Uint8Array(len);
    if (v instanceof Uint8Array) b.set(v.slice(0, len));
    else { let x = BigInt(v); if (x < 0n) x += 1n << BigInt(8 * len); for (let i = 0; i < len; i++) { b[i] = Number(x & 0xffn); x >>= 8n; } }
    parts.push(b);
  }
  return Buffer.concat([...parts, Uint8Array.of(0)]);
}

/**
 * The world: `{program, seasonId, address, identity, K, now, turn, settle, join, found, village, submit, dry, account, herald, sent, battles, castle, …}`.
 * `now()`: the world's clock in unix seconds (the caller moves it; it never goes back). `rings`: rings 0 … rings are open.
 * `seed`: another land. `resolveAfter()`: seconds from a turn's end to its resolution (a keeper that is late).
 */
export async function createW4({ program = b58(sha256(new TextEncoder().encode('wylls-simulated-world-4'))), seasonId = '4', rings = 4, seed = 'w4', now = () => GENESIS_TS + TURN_SECS * FIRST_TURN, resolveAfter = () => RESOLVE_AFTER } = {}) {
  const A = seasonAddresses(program, seasonId), rnd = (...x) => sha256(new TextEncoder().encode(['wylls-simulated-world-4', seed, ...x].join('|')));
  const raw = await loadKernel({ url: new URL('../../../permutation-server/web/frontier/wasm/frontier-v3.wasm', import.meta.url), ruleset: RULESET_HASH,
    fetch: async u => new Response(readFileSync(u instanceof URL ? u : new URL(String(u)))) });
  const K = centreKernel(raw, true), RINGS = Array.from({ length: rings + 1 }, (_, d) => ({ ring: d, seed: toHex(rnd('ring', d)) })), genesisSeed = rnd('genesis');
  const nationOf = (p, q) => homeNation(p, q, { placement: W4.conquest.placement, heartlandMaxRing: W4.conquest.heartland_max_ring, genesisSeed, centreFree: true });
  const encode = (kind, v) => encodeAccount(kind, { SEASON_ID: BigInt(seasonId), LAYOUT_VERSION: 2, ...up(v) }, { profile: 2 });
  const bs = b => GENESIS_TS + TURN_SECS * b, bellOf = t => Math.max(0, Math.floor((t - GENESIS_TS) / TURN_SECS)), slotOf = t => 200_000_000 + Math.floor((t - GENESIS_TS) * 2.5);

  // ---------------------------------------------------------------- the season
  const upper = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.toUpperCase(), typeof v === 'string' && /^[0-9a-f]{64}$/.test(v) ? fromHex(v) : v]));
  const seasonBytes = encodeAccount('Season', { SEASON_ID: BigInt(seasonId), LAYOUT_VERSION: 2, ...upper(W4.base), STATUS: 2, BUMP: A.bump, RULESET_HASH: fromHex(RULESET_HASH), RULES_VERSION: PRESETS.rules_version_s1, GENESIS_TS, CREATED_TS: GENESIS_TS - 900,
    WINDOW_NEXT: W4.base.reveal_window, WINDOW_FROM_BELL: NO_BELL, GENESIS_ROUND: 1n, GENESIS_SEED: genesisSeed, CONQUEST_PARAMS: [upper(W4.conquest)] }, { profile: 2 });
  const SEASON = decodeAccount('Season', seasonBytes);

  // ---------------------------------------------------------------- the land
  const provinces = new Map();
  const conquest = Array.from({ length: 12 }, () => ({ kind: 0, faction: NONE }));
  for (let d = 0; d <= rings; d++) for (const { p, q } of ringProvinces(d)) {
    const g = K.call('generate_province', { ring_seed: RINGS[d].seed, p, q }).value, terrain = Uint8Array.from(g.terrain.terrain), wedge = wedgeOf(p, q) ?? 0, nation = nationOf(p, q);
    let rough = 0n;
    terrain.forEach((x, i) => { if (x === 2 || x === 3) rough |= 1n << BigInt(i); });
    provinces.set(key(p, q), { p, q, ring: d, wedge, region: regionOf(p, q), resolvedNext: FIRST_TURN - 1, openedBell: 0, relations: 0n, lastDigest: new Uint8Array(32), rosterEpoch: 1, eventSeq: 1n, terrain,
      resource: Uint8Array.from(g.terrain.resource, x => (x === null ? 0 : x + 1)), sites: [...g.terrain.sites], siteCount: g.terrain.siteCount, passableMask: g.passableMask, roughMask: rough, roadMask: 0n, exploredMask: 0n,
      siteMirror: Array.from({ length: 12 }, () => mirror()), entries: Array.from({ length: R.STORAGE }, () => entry()), resolveSummary: {}, camp: { tile: 0, state: 0, troops: 0, nextCheckDay: STARTS_AT, gen: 0 }, conquest,
      keep: { tile: keepTile(terrain, g.terrain.sites, g.terrain.siteCount, wedge), holder: nation, contender: NONE, progress: 0, required: W4.conquest.keep_bells, flags: d >= 2 && d <= W4.conquest.heartland_max_ring ? 1 : 0, changes: 0,
        troops: W4.conquest.keep_home_guard, sinceBell: 0, consolidatedUntilBell: 0, contestFromBell: 0, gen: 0, lastTakenFrom: NONE }, keepsTakenBy: [0, 0, 0, 0, 0, 0] });
  }
  const single = ['resolveSummary', 'camp', 'keep'];
  const provinceBytes = pv => encode('Province', { ...pv, eventHead: rnd('head', pv.p, pv.q, pv.eventSeq), nEntries: pv.entries.filter(e => e.state !== ES.FREE).length, nSitesUsed: pv.siteMirror.filter(m => m.state === 1).length, ...Object.fromEntries(single.map(k => [k, [pv[k]]])) });

  // ---------------------------------------------------------------- the players
  const players = new Map(), holdings = new Map(), slots = new Map(), battles = new Map(), log = [], sent = [];
  const emit = (kind, bell, fields) => { log.push({ seq: 100 + log.length, slot: slotOf(at), kind, bell, body: toBase64(ps2(kind, bell, fields)) }); };
  let at = now();
  const ownerOf = id => { const h = hostParts(id); return h ? holdings.get(`${h.p},${h.q},${h.site}`) ?? null : null; };
  /** A Citizen: `session` signs its orders until `sessionExpiry`; `granted`: its first village is the one World 4 gives at the start (home.mjs HOME_GRANTED), so that the page welcomes it with its first card. */
  function join({ wallet, session, nation, sessionExpiry = null, granted = false }) {
    if (players.has(wallet)) throw new Error('this wallet has joined');
    const c = { wallet, session, granted, sessionExpiry: sessionExpiry ?? Math.floor(at) + 30 * R.DAY, faction: nation, tag: new DataView(unb58(A.of('Citizen', { wallet })).slice(0, 8).buffer).getBigUint64(0, true), joinBell: bellOf(at), bucketMilli: W4.base.bucket_burst * 1000, bucketT: Math.floor(at - GENESIS_TS), lastActionTs: Math.floor(at), arrivals: 0, seals: [] };
    players.set(wallet, c);
    return c;
  }
  /** A village's own ore, thousandths an hour (permutation-rules arms.rs `terrain_ore_per_hour`): 4, and what the hills, mountains and iron within two tiles of its province add. */
  const oreOf = (pv, tile) => { const at = TILE_OFFSETS[tile]; return (4 + Math.min(30, TILE_OFFSETS.reduce((n, o, i) => { const q = o.q - at.q, r = o.r - at.r; return i === tile || Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) > 2 ? n : n + ({ 3: 2, 4: 3 }[pv.terrain[i]] ?? 0) + (pv.resource[i] === 2 ? 4 : 0); }, 0))) * MILLI; };
  /** Its first village at `site` of its nation's province, with World 4's starter army; `stores`, `reserve`: over the starter kit. */
  function found({ wallet, p, q, site, stores = null, reserve = null, army = STARTER_HOST }) {
    const c = players.get(wallet), pv = provinces.get(key(p, q)), t = Math.floor(at), b = bellOf(t);
    if (!c || !pv || pv.siteMirror[site].state === 1 || site >= pv.siteCount) throw new Error(`no village for ${wallet} at ${p},${q},${site}`);
    const H = { ...R.foundHolding(t, 0), wallet, citizen: c, p, q, site, gen: 0, tile: pv.sites[site], state: 2, faction: c.faction, flags: 0, hostSeq: army ? 1 : 0, shieldUntil: t + W4.conquest.shield_secs, reserve: [0, 0, 0, 0, 0, 0, 0, 0], transit: [null, null, null, null], escrow: 0n, finalTs: t };
    H.terrainOre = H.production[3] = H.stores[3].rate = oreOf(pv, H.tile);
    if (stores) stores.forEach((v, i) => { H.stores[i].value = v * MILLI; H.stores[i].cap = Math.max(H.stores[i].cap, v * MILLI); });
    if (reserve) H.reserve = [...reserve];
    holdings.set(`${p},${q},${site}`, H);
    pv.siteMirror[site] = mirror({ state: 1, faction: c.faction, order: 1, tier: 0, shieldUntilBell: Math.ceil((H.shieldUntil - GENESIS_TS) / TURN_SECS) });   // (citizen.rs `bell_from`)
    if (army) put(pv, { id: hostId({ p, q, site, gen: 0, seq: 0 }), faction: c.faction, unit: 0, tile: H.tile, state: ES.MUSTER_PENDING, troops: army * MILLI, staminaValue: R.STAMINA_CAP, staminaBell: b, dealtBps: R.dealtBps(c.faction, false), readyBell: b, fromBell: b + 1 });
    emit(17, b, { p, q, site, citizen_tag: c.tag, final_ts: t });
    return H;
  }
  const put = (pv, e) => { const i = pv.entries.findIndex(x => x.state === ES.FREE); if (i < 0) return null; pv.entries[i] = entry(e); pv.rosterEpoch++; pv.eventSeq++; return i; };

  // ---------------------------------------------------------------- the program: one transaction
  const no = code => { throw Object.assign(new Error(code), { refusal: code }); };
  function prologue(name, wallet, session, t) {
    const c = players.get(wallet) ?? no('BadAccount');
    // (a player's orders are signed by the session key; only the wallet itself names that key and its end, also after the end)
    if (name === 'SetSession' ? session !== wallet : session !== c.session || t >= c.sessionExpiry) no('Auth');
    const k = { ...c };
    if (!R.debitBucket(k, t - GENESIS_TS, W4.base.bucket_rate_per_h, W4.base.bucket_burst)) no('Bucket');
    return { c, keep: () => Object.assign(c, { bucketMilli: k.bucketMilli, bucketT: k.bucketT, lastActionTs: t }) };
  }
  const ORDERS = {
    Harvest: (H, d, pv, t) => { R.touchHolding(H, t); },
    Build: (H, d, pv, t) => {
      if (d.item >= 6) no('BadData');   // (walls and the next tier: not played here)
      const k = structuredClone({ ...H, citizen: null }), o = R.buildOrder((R.touchHolding(k, t), k), d.item, H.faction);
      if (o.error || !R.pay(k, o.cost)) no('Insufficient');
      const q = R.enqueue(k, t, o.secs, o.item);
      if (q.error) no('QueueFull');
      Object.assign(H, k, { citizen: H.citizen, transit: H.transit });
      emit(21, bellOf(t), { p: H.p, q: H.q, site: H.site, item: d.item, done_at: q.doneAt });
    },
    Train: (H, d, pv, t) => {
      const cost = R.trainCost(d.unit, d.n) ?? no('BadData'), k = structuredClone({ ...H, citizen: null });
      R.touchHolding(k, t);
      if (!R.pay(k, cost)) no('Insufficient');
      Object.assign(H, k, { citizen: H.citizen, transit: H.transit });
      H.reserve[d.unit] += d.n;
      emit(22, bellOf(t), { p: H.p, q: H.q, site: H.site, unit: d.unit, n: d.n, done_at: t });
    },
    Muster: (H, d, pv, t) => {
      const b = bellOf(t);
      if (pv.p !== H.p || pv.q !== H.q) no('BadAccount');
      if (!R.residentOk(pv.resolvedNext, b)) no('NotResident');
      if (H.reserve[d.unit] < d.troops) no('Insufficient');
      if (d.troops * MILLI < R.MIN_HOST_TROOPS || d.troops * MILLI > R.MAX_HOST_TROOPS) no('Kernel');
      if (((pv.passableMask >> BigInt(d.tile)) & 1n) === 0n) no('BadData');
      const id = hostId({ p: H.p, q: H.q, site: H.site, gen: H.gen, seq: H.hostSeq });
      if (put(pv, { id, faction: H.faction, unit: d.unit, tile: d.tile, state: ES.MUSTER_PENDING, troops: d.troops * MILLI, staminaValue: R.STAMINA_CAP, staminaBell: b, dealtBps: R.dealtBps(H.faction, false), readyBell: b, fromBell: b + 1 }) === null) no('ProvinceFull');
      R.touchHolding(H, t);
      H.reserve[d.unit] -= d.troops; H.hostSeq++;
      emit(23, b, { host_id: id, unit: d.unit, troops: d.troops, tile: d.tile });
    },
    // prog/host.rs `depart_as`, its checks in order
    Depart: (H, d, pv, t) => {
      const b = bellOf(t), hp = hostParts(d.host_id);
      if (!R.residentOk(pv.resolvedNext, b)) no('NotResident');
      if (!((d.seal[0] & 0x80) !== 0 && (d.seal[0] & 0x40) === 0)) no('BadData');
      if (!hp || hp.p !== H.p || hp.q !== H.q || hp.site !== H.site || hp.gen !== H.gen) no('NotOwner');
      const e = pv.entries.find(x => x.state !== ES.FREE && same(x.id, d.host_id));
      if (!e || e.state !== ES.ROSTER) no('NotResident');
      if (e.pendOp !== OP.NONE) no('HostBusy');
      if (H.transit.some(x => x && same(x.hostId, d.host_id))) no('HostInTransit');
      if (b < e.readyBell || R.staminaAt(e.staminaValue, e.staminaBell, b) < DEPART_STAMINA) no('Cooldown');
      if (d.arrive_bell < b + W4.base.min_lead || d.arrive_bell > b + W4.base.max_lead) no('ArrivalBell');
      if (BigInt(d.tip) < BigInt(TIP)) no('TipTooLow');
      if (!(d.transit_slot >= 0 && d.transit_slot < 4) || H.transit[d.transit_slot]) no('TransitState');
      R.touchHolding(H, t);
      e.pendOp = OP.SPEND; e.pendBell = b; e.opB = DEPART_STAMINA;
      const root = sealRootOf(d.commit, sealCtHash(d.seal));
      H.transit[d.transit_slot] = { state: TS.DEPARTED, unit: e.unit, faction: e.faction, originTile: e.tile, originP: pv.p, originQ: pv.q, hostId: BigInt(d.host_id), departBell: b, arriveBell: d.arrive_bell, departTs: Math.floor(t), depMass: e.troops, marchStamina: DEPART_STAMINA,
        dealtBps: R.dealtBps(e.faction, true), troopsAfter: 0, staminaAfter: 0, readyBellOff: 0, sealRoot: root, tip: BigInt(d.tip), flags: TF.FEE | TF.BOND, destP: 0, destQ: 0, seal: Uint8Array.from(d.seal), open: null };
      H.escrow += BigInt(d.tip) + BigInt(W4.base.march_fee) + BigInt(W4.base.seal_bond);
      H.citizen.arrivals++; pv.eventSeq++;
      emit(30, b, { host_id: BigInt(d.host_id), origin_p: pv.p, origin_q: pv.q, origin_tile: e.tile, depart_bell: b, arrive_bell: d.arrive_bell, dep_mass: e.troops, march_stamina: DEPART_STAMINA, tip: BigInt(d.tip), seal_root: root, commit: Uint8Array.from(d.commit), seal: Uint8Array.from(d.seal) });
    },
  };
  /** The one instruction of the program in a transaction → `{name, d, payer, wallet, session, H, pv}`. */
  function readTx(wire) {
    const tx = parseTransaction(Uint8Array.from(wire)), i = tx.instructions.findIndex(x => x.programId === program), ix = tx.instructions[i];
    if (!ix) throw new Error('no instruction of the program');
    const { name, tag: _tag, ...fields } = decodeIxData(ix.data, 2), acc = ix.accounts.map(n => tx.accountKeys[n]);
    const c = [...players.values()].find(x => A.of('Citizen', { wallet: x.wallet }) === acc[3]) ?? null;
    const H = [...holdings.values()].find(x => acc.slice(4).includes(A.of('Holding', x))) ?? null;
    // (a Depart names two provinces: the one its army stands in, account 5, and its village's, account 7)
    const lands = [...provinces.values()].filter(x => acc.slice(4).includes(A.of('Province', x))), pv = lands.find(x => A.of('Province', x) === acc[5]) ?? lands[0] ?? null;
    return { tx, index: i, name, d: fields, actor: acc[0], payer: acc[1], wallet: c?.wallet ?? null, H, pv };
  }
  /** Runs a transaction on the world as it stands now, or (`dry`) on copies that are thrown away → `{x, err, code}`, `err` null or the program's `{InstructionError: [i, {Custom}]}`. */
  function run(wire, dry) {
    settle();
    const x = readTx(wire), t = Math.floor(at), said = log.length;
    try {
      const { c, keep } = prologue(x.name, x.wallet, x.actor, t);
      if (x.name === 'SetSession') {   // (prog/citizen.rs `set_session_as`)
        if (BigInt(x.d.expiry) > BigInt(t + 30 * R.DAY)) no('BadData');
        if (!dry) { keep(); Object.assign(c, { session: b58(x.d.session), sessionExpiry: Number(x.d.expiry) }); }
        return { x, err: null, code: null };
      }
      if (!x.H || x.H.citizen !== c || !x.pv || !ORDERS[x.name]) no('BadAccount');
      if (dry) ORDERS[x.name]({ ...structuredClone({ ...x.H, citizen: null }), citizen: { ...c } }, x.d, structuredClone(x.pv), t);
      else { ORDERS[x.name](x.H, x.d, x.pv, t); keep(); }
      return { x, err: null, code: null };
    } catch (e) {
      if (!e.refusal) throw e;
      return { x, err: { InstructionError: [x.index, { Custom: CODE[e.refusal] ?? no2(e.refusal) }] }, code: e.refusal };
    } finally { if (dry) log.length = said; }
  }
  const no2 = c => { throw new Error(`no program code for ${c}`); };
  const dry = wire => run(wire, true);
  /** Sends a transaction: `{signature, name, err, code}` (kept in `sent`, a failed one too). */
  function submit(wire) {
    const r = run(wire, false), row = { signature: b58(r.x.tx.signatures[0]), name: r.x.name, wallet: r.x.wallet, payer: r.x.payer, signers: r.x.tx.accountKeys.slice(0, r.x.tx.header.numRequiredSignatures), turn: bellOf(at), slot: slotOf(at), err: r.err, code: r.code, d: r.x.d };
    sent.push(row);
    return row;
  }

  // ---------------------------------------------------------------- the keeper: seals, battles, returns, castles
  const slotsAt = (p, q, b) => slots.get(`${p},${q},${b}`) ?? [];
  /** T(b)'s value opens the seals of turn b's arrivals (prog/reveal.rs): the plaintext, then the path it names. */
  function openSeals(b, t) {
    for (const H of holdings.values()) for (const tr of H.transit) {
      if (!tr || tr.open || tr.arriveBell !== b) continue;
      const signature = BEACON.signatures[b - FIRST_TURN];
      if (!signature) throw new Error(`no beacon value is kept for turn ${b} (${FIRST_TURN}–${LAST_TURN})`);
      let o;
      try { o = openSeal(tr.seal, signature); } catch { tr.open = { bad: true }; continue; }
      if (toHex(sealRootOf(o.commit, sealCtHash(tr.seal))) !== toHex(tr.sealRoot) || !K.call('plaintext_validate', { plain: o.plain, host_id: tr.hostId, arrive_bell: b }).ok) { tr.open = { bad: true }; continue; }
      const p = unpack(o.plain), pv = provinces.get(key(p.destP, p.destQ)), dirs = Array.from({ length: p.pathLen }, (_, i) => pathStep(p.path, i));
      const hex = (pp, qq, tile) => { const c = K.call('province_centre', { p: pp, q: qq }).value, o2 = TILE_OFFSETS[tile]; return { q: c.q + o2.q, r: c.r + o2.r }; };
      const cost = K.call('path_cost', { start: hex(tr.originP, tr.originQ, tr.originTile), dirs, unit: tr.unit, seeds: RINGS }), dest = hex(p.destP, p.destQ, p.destTile);
      // (reveal.rs step 6: a shielded village of another nation, or any while the host's own is shielded, is not marched on)
      const site = pv ? pv.sites.indexOf(p.destTile) : -1, m = site >= 0 && site < pv.siteCount ? pv.siteMirror[site] : null;
      const shut = m?.state === 1 && m.faction !== tr.faction && (m.shieldUntilBell > b || H.shieldUntil > bs(b));
      const mine = pv ? slotsAt(pv.p, pv.q, b).filter(s => s.faction === tr.faction) : [], i = [0, 1, 2, 3].find(n => !mine.some(s => s.i === n));
      const late = cost.ok && Math.ceil((tr.departTs + R.travelSecs(tr.faction, cost.value.secs) - GENESIS_TS) / TURN_SECS) > b;
      if (!pv || !cost.ok || cost.value.end.q !== dest.q || cost.value.end.r !== dest.r || late || shut || i === undefined || mine.some(s => s.citizenTag === H.citizen.tag)) { tr.open = { refused: true }; continue; }
      tr.open = { p: pv.p, q: pv.q, tile: p.destTile };
      const list = slots.get(`${pv.p},${pv.q},${b}`) ?? [];
      list.push({ p: pv.p, q: pv.q, bell: b, faction: tr.faction, i, unit: tr.unit, stance: p.stance, tile: p.destTile, retreatBps: p.retreatBps, hostId: tr.hostId, citizenTag: H.citizen.tag, depMass: tr.depMass, dealtBps: R.dealtBps(tr.faction, true, p.stance), slot: slotOf(t), H, tr });
      slots.set(`${pv.p},${pv.q},${b}`, list);
      emit(31, bellOf(t), { p: pv.p, q: pv.q, arrive: b, faction: tr.faction, i, host_id: tr.hostId, tile: p.destTile, stance: p.stance, retreat: p.retreatBps });
    }
  }
  const slotBytes = s => encode('ArrivalSlot', { p: s.p, q: s.q, bell: s.bell, faction: s.faction, i: s.i, unit: s.unit, stance: s.stance, tile: s.tile, retreatBps: s.retreatBps, hostId: s.hostId, citizenTag: s.citizenTag, depMass: s.depMass, dealtBps: s.dealtBps });
  const slotJson = s => ({ key: `ar:${s.p},${s.q},${s.bell},${s.faction},${s.i}`, slot: s.slot, bytes: toBase64(slotBytes(s)) });
  const clearContest = k => { k.contender = NONE; k.progress = 0; };
  /** keep.rs `advance_by`, one turn; `holders`: the other nations' bits on the tile after the battle, `defended`: one of the holder's stands there. */
  function castleTurn(pv, b, { holders, defended }) {
    const k = pv.keep, hostile = holders & 0x3f & ~(1 << k.holder), one = hostile !== 0 && (hostile & (hostile - 1)) === 0;
    if (k.flags & 1 || b < k.consolidatedUntilBell) return clearContest(k);
    if (defended || !hostile) return clearContest(k);
    if (!one) return;                                                          // two or more hostile nations: it stands still
    const f = Math.log2(hostile);
    if (k.contender === f) k.progress = Math.min(255, k.progress + 1);
    else Object.assign(k, { contender: f, progress: 1, contestFromBell: b });
    if (k.progress < k.required) return;
    // taken: half of the strongest army stays as its guard, the rest goes home (into its village's reserve)
    const c = pv.entries.filter(e => e.state === ES.ROSTER && e.faction === f && e.tile === k.tile && e.unit < 6 && e.pendOp === OP.NONE && e.fromBell <= b + 1).sort((x, y) => y.troops - x.troops || (x.id < y.id ? -1 : 1))[0] ?? null;
    let guard = 0;
    if (c) {
      guard = Math.floor((c.troops * W4.conquest.keep_garrison_bps) / 10_000 / MILLI);
      let rest = c.troops - guard * MILLI;
      if (rest < R.MIN_HOST_TROOPS) { guard += Math.floor(rest / MILLI); rest = 0; }
      if (rest) Object.assign(c, { troops: rest, pendOp: OP.LEAVE, opA: 1, pendBell: b, state: ES.DEPARTED }); else R.clearEntry(c);
    }
    Object.assign(k, { lastTakenFrom: k.holder, holder: f, troops: guard, consolidatedUntilBell: b + 1 + W4.conquest.keep_consolidate_bells, gen: k.gen + 1, changes: k.changes + 1, sinceBell: b + 1 });
    clearContest(k);
    pv.keepsTakenBy[f]++;
  }
  /** ResolveFromInputs / SkipQuiet of one province's turn b (prog/clash.rs, frontier-abi clash_model `build_v2`, `apply_v2`, conquest_model `step`). */
  function resolveTurn(pv, b, t) {
    const recs = new Array(24).fill(null);
    for (const s of slotsAt(pv.p, pv.q, b)) {
      const tr = s.tr;
      tr.flags |= TF.GATHERED; tr.destP = pv.p; tr.destQ = pv.q;
      recs[s.faction * 4 + s.i] = { hostId: s.hostId, citizenTag: s.citizenTag, depMass: s.depMass, troops: tr.troopsAfter, stamina: R.staminaAt(tr.staminaAfter, tr.departBell + 1, b), retreat: s.retreatBps, dealt: s.dealtBps, faction: s.faction, unit: s.unit, tile: s.tile, stance: s.stance,
        present: tr.state === TS.DESTROYED_AT_ORIGIN ? 0 : 1, fate: tr.state === TS.DESTROYED_AT_ORIGIN ? FATE.DESTROYED : 0, troopsAfter: 0 };
    }
    const present = recs.filter(r => r?.present === 1).length, here = pv.entries.filter(e => e.state === ES.ROSTER && e.fromBell <= b);
    let report = { holders: 0, defended: false };
    if (present || here.length) {
      const seed = rnd('seed', b, pv.region), ci = { p: pv.p, q: pv.q, bell: b, arrivalsMask: 0xffffff, campMask: 0, flags: present ? 0 : 1, nPresent: present, settledMask: 0, arrivals: recs.map(r => r ?? {}), resolver: rnd('keeper'), resolvedTs: 0 };
      const before = provinceBytes(pv), inputs = encode('ClashInputs', ci), own = K.call('resolve_from_inputs', { province: before, inputs, bell: b, seed });
      if (!own.ok) throw new Error(`the kernel refused the battle of ${pv.p},${pv.q} at turn ${b}: ${JSON.stringify(own)}`);
      const { outcome, digest } = decodeClashOut(own.value), built = buildClashArgs({ province: decodeAccount('Province', before), inputs: decodeAccount('ClashInputs', inputs), bell: b, seed });
      if (!built.ok) throw new Error(`the battle of ${pv.p},${pv.q} at turn ${b}: ${JSON.stringify(built)}`);
      const wall = { id: KEEP_ID_BASE - BigInt(pv.keep.gen), faction: pv.keep.holder, tile: pv.keep.tile, troops: pv.keep.troops * MILLI, walls: true, posture: 0 }, args = { ...built.args, garrisons: [...built.args.garrisons, wall] }, mine = resolveArgs(raw, args);
      if (!mine.ok || mine.digest !== digest) throw new Error(`the simulated world's reading of the battle of ${pv.p},${pv.q} at turn ${b} is not the kernel's`);
      const ap = R.applyOutcome(pv, { bell: b, residents: args.residents, arrivals: args.arrivals, garrisons: built.args.garrisons.map(g => ({ ...g, site: hostParts(g.id).site })), arrPos: args.arrivals.map(a => recs.findIndex(r => r?.present === 1 && same(r.hostId, a.id))), camp: { ...pv.camp } }, outcome);
      const g = outcome.garrisons.find(x => same(x.id, wall.id));
      pv.keep.troops = Math.floor(g.troops / MILLI);
      report = { holders: g.holders, defended: g.defenderPresent };
      recs.forEach((r, i) => { if (r?.present === 1) { r.fate = ap.fates[i]; r.troopsAfter = ap.troopsAfter[i]; } });
      if (outcome.engagements || present) {
        const after = encode('ClashInputs', { ...ci, arrivals: recs.map(r => r ?? {}), flags: ci.flags | 2, resolvedTs: Math.floor(t - GENESIS_TS) });
        battles.set(`${pv.p},${pv.q},${b}`, { p: pv.p, q: pv.q, bell: b, before, inputs: after, seed, digest, outcome, recs, guard: { before: wall.troops / MILLI, after: pv.keep.troops, nation: wall.faction }, residents: args.residents, arrivals: args.arrivals });
        const fates = new Uint8Array(9);
        ap.fates.forEach((v, k) => { for (let x = 0; x < 3; x++) if ((v >> x) & 1) { const bit = 3 * k + x; fates[bit >> 3] |= 1 << (bit % 8); } });
        emit(41, bellOf(t), { p: pv.p, q: pv.q, bell: b, outcome_digest: fromHex(digest), engagements: outcome.engagements, fates });
      }
      pv.lastDigest = fromHex(digest);
      pv.resolveSummary = { bell: b, engagements: outcome.engagements, arrivals: present, destroyed: ap.destroyed, bounced: ap.bounced, resolver: rnd('keeper').slice(0, 8) };
      pv.rosterEpoch++;
    }
    R.settleBell(pv, b);
    castleTurn(pv, b, report);
    pv.resolvedNext = b + 1; pv.eventSeq++;
  }
  function settleDepartures(t) {
    for (const H of holdings.values()) for (const tr of H.transit) {
      if (tr?.state !== TS.DEPARTED) continue;
      const pv = provinces.get(key(tr.originP, tr.originQ)), e = pv.resolvedNext > tr.departBell ? pv.entries.find(x => x.state === ES.DEPARTED && same(x.id, tr.hostId)) : null;
      if (!e) continue;
      const destroyed = e.troops < R.DESTROYED_BELOW;
      Object.assign(tr, { troopsAfter: destroyed ? 0 : e.troops, staminaAfter: R.staminaAt(e.staminaValue, e.staminaBell, tr.departBell + 1), readyBellOff: Math.max(0, e.readyBell - tr.departBell), state: destroyed ? TS.DESTROYED_AT_ORIGIN : TS.SETTLED });
      R.clearEntry(e); pv.rosterEpoch++;
      emit(32, bellOf(t), { host_id: tr.hostId, troops_after: tr.troopsAfter, stamina_after: tr.staminaAfter, destroyed: destroyed ? 1 : 0 });
    }
  }
  /** What left a province by itself: its troops go into their village's reserve (prog/host.rs `settle_return`). */
  function settleReturns() {
    for (const pv of provinces.values()) for (const e of pv.entries) if (e.state === ES.DEPARTED && e.pendOp === OP.LEAVE) { const H = ownerOf(e.id); if (H) H.reserve[e.unit] += Math.floor(e.troops / MILLI); R.clearEntry(e); pv.rosterEpoch++; }
  }
  function settleTransits(b, t) {
    for (const H of holdings.values()) H.transit.forEach((tr, slot) => {
      if (!tr || tr.state === TS.DEPARTED || tr.arriveBell > b) return;
      const rec = tr.open?.tile === undefined ? null : slotsAt(tr.open.p, tr.open.q, tr.arriveBell).find(s => s.tr === tr), battle = rec ? battles.get(`${rec.p},${rec.q},${tr.arriveBell}`) : null, r = battle?.recs.find(x => x && same(x.hostId, tr.hostId)) ?? null;
      let outcome, troops = 0;
      const home = (n, stamina, since) => { if (n >= R.DESTROYED_BELOW) put(provinces.get(key(H.p, H.q)), { id: tr.hostId, faction: tr.faction, unit: tr.unit, tile: H.tile, state: ES.MUSTER_PENDING, troops: n, staminaValue: stamina, staminaBell: since, dealtBps: R.dealtBps(tr.faction, false), readyBell: bellOf(t) + 1, fromBell: bellOf(t) + 1 }); };
      if (tr.state === TS.DESTROYED_AT_ORIGIN) outcome = 5;
      else if (r) { outcome = r.fate; troops = r.troopsAfter; if (r.fate === FATE.BOUNCED || r.fate === FATE.RETREATED) home(troops, r.stamina, tr.arriveBell); }
      else { outcome = tr.open?.bad ? 8 : 7; troops = R.routSurvivors(tr.troopsAfter); home(troops, 0, bellOf(t)); }
      H.escrow -= tr.tip + BigInt(W4.base.march_fee) + BigInt(W4.base.seal_bond);
      H.transit[slot] = null;
      H.citizen.seals.unshift({ host: String(tr.hostId), outcome, code: 0, bell: bellOf(t) });
      emit(34, bellOf(t), { host_id: tr.hostId, outcome, seal_code: 0, troops, tip: tr.tip, fee: BigInt(W4.base.march_fee), bond: BigInt(W4.base.seal_bond) });
    });
  }
  let opened = FIRST_TURN - 1, resolved = FIRST_TURN - 2, openAfter = OPEN_AFTER;
  /** Brings the world to `now`: every seal whose beacon value is out, every province's turns in order, every return. */
  function settle() {
    const t = Math.max(at, now());
    for (;;) {
      const o = bs(opened + 2) + openAfter, r = bs(resolved + 2) + resolveAfter();
      if (Math.min(o, r) > t) break;
      if (o <= r) { at = Math.max(at, o); openSeals(++opened, at); continue; }
      at = Math.max(at, r); resolved++;
      settleReturns();
      for (const pv of provinces.values()) resolveTurn(pv, resolved, at);
      settleDepartures(at);
      settleTransits(resolved, at);
    }
    at = t;
    for (const H of holdings.values()) R.settleHolding(H, Math.floor(at));
    return at;
  }

  // ---------------------------------------------------------------- what the chain and the herald show
  const citizenBytes = c => encode('Citizen', { wallet: unb58(c.wallet), session: unb58(c.session), sessionExpiry: c.sessionExpiry, faction: c.faction, flags: 1 | (c.refugee ? 16 : 4) | (c.granted ? 32 : 0), holdingsN: [...holdings.values()].filter(H => H.citizen === c).length, joinBell: c.joinBell, bucketMilli: c.bucketMilli, bucketT: c.bucketT,
    holding: [...holdings.values()].filter(H => H.citizen === c).map(H => ({ p: H.p, q: H.q, site: H.site, gen: H.gen })), ticketBell: NO_BELL, citizenTag: c.tag, lastActionTs: c.lastActionTs, arrivals: c.arrivals });
  const holdingBytes = H => encode('Holding', { p: H.p, q: H.q, site: H.site, gen: H.gen, tile: H.tile, state: H.state, ownerCitizen: unb58(A.of('Citizen', { wallet: H.wallet })), faction: H.faction, order: H.order, tier: H.tier, flags: H.flags, ticketBell: NO_BELL, foundedTs: H.foundedTs, foundedDay: 0, hostSeq: H.hostSeq,
    lastOwnerAction: Math.floor(H.lastOwnerAction), shieldUntil: H.shieldUntil, stores: H.stores.map(s => ({ ...s, t0: Math.floor(s.t0) })), production: H.production, upkeep: H.upkeep, queue: H.queue.map(q => (q ? { doneAt: q.doneAt, kind: q.kind, arg: q.arg, delta: q.delta } : {})), walls: H.walls, reserve: H.reserve,
    transit: H.transit.map(x => { if (!x) return {}; const { seal: _s, open: _o, ...tr } = x; return tr; }), escrow: H.escrow, finalTs: H.finalTs, terrainOre: H.terrainOre });
  const hostsOf = H => [...provinces.values()].flatMap(pv => pv.entries.filter(e => e.state !== ES.FREE && ownerOf(e.id) === H).map(e => ({ pv, e })));
  /** The account at `address` as an RPC row, or null. */
  function account(address) {
    settle();
    const row = b => ({ owner: program, executable: false, lamports: 5_000_000, rentEpoch: 0, data: [toBase64(b), 'base64'] });
    if (address === A.season) return row(seasonBytes);
    for (const c of players.values()) if (A.of('Citizen', { wallet: c.wallet }) === address) return row(citizenBytes(c));
    for (const H of holdings.values()) if (A.of('Holding', H) === address) return row(holdingBytes(H));
    for (const pv of provinces.values()) if (A.of('Province', pv) === address) return row(provinceBytes(pv));
    return null;
  }
  const pack = (vals, width, n) => { let v = 0n; vals.forEach((x, i) => { v |= BigInt(x) << BigInt(width * i); }); return Uint8Array.from({ length: n }, (_, j) => Number((v >> BigInt(8 * j)) & 0xffn)); };
  function overview(d, v2) {
    const list = ringProvinces(d).map(x => provinces.get(key(x.p, x.q))).sort((a, b) => a.p - b.p || a.q - b.q), size = v2 ? OVERVIEW2_RECORD : OVERVIEW_RECORD, out = new Uint8Array(OVERVIEW_HEADER + size * list.length), dv = new DataView(out.buffer);
    out.set(Buffer.from(v2 ? OVERVIEW2_MAGIC : OVERVIEW_MAGIC, 'latin1'), 0);
    dv.setBigUint64(8, BigInt(seasonId), true); dv.setUint16(16, d, true); dv.setUint16(18, list.length, true); dv.setUint32(20, bellOf(at), true); dv.setBigUint64(24, BigInt(slotOf(at)), true);
    list.forEach((pv, i) => {
      const o = OVERVIEW_HEADER + size * i, m = pv.siteMirror, open = s => s < pv.siteCount;
      dv.setInt16(o, pv.p, true); dv.setInt16(o + 2, pv.q, true);
      out.set(pack(m.map(x => (x.state === 1 ? x.faction : 7)), 3, 5), o + 4);
      out.set(pack(m.map((x, s) => (x.state === 1 ? 1 : open(s) ? 0 : 3)), 2, 3), o + 9);
      for (const e of pv.entries) if (e.state === ES.ROSTER) out[o + 12 + e.faction]++;
      out[o + 19] = (pv.resolveSummary.engagements && pv.resolveSummary.bell + 1 === pv.resolvedNext ? 1 : 0) | 4;
      dv.setUint32(o + 20, pv.resolvedNext, true);
      if (!v2) return;
      out.set(pack(m.map(() => 7), 3, 5), o + 24);
      out.set(pack(m.map((x, s) => (x.state === 1 ? 0 : open(s) ? 3 : 3)), 2, 3), o + 32);
      out[o + 35] = pv.keep.tile ?? KEEP_TILE_NONE; dv.setUint16(o + 36, pv.keep.troops, true);
    });
    return out;
  }
  function control() {
    const n = provincesWithin(rings), order = marchOrder(rings), out = new Uint8Array(CONTROL_HEADER + n * CONTROL_PROVINCE + order.length * CONTROL_MARCH), dv = new DataView(out.buffer), b = bellOf(at);
    out.set(Buffer.from(CONTROL_MAGIC, 'latin1'), 0);
    dv.setBigUint64(8, BigInt(seasonId), true); dv.setUint32(16, b, true); dv.setUint16(20, n, true); dv.setUint16(22, order.length, true);
    for (let i = 0; i < n; i++) {
      const { p, q } = provinceFromIndex(i), k = provinces.get(key(p, q)).keep;
      out.set([k.holder, k.contender === NONE ? 7 : k.contender, k.progress, k.required, (b < k.consolidatedUntilBell ? 2 : 0) | (k.flags & 1 ? 4 : 0) | (k.changes && k.sinceBell + 6 > b ? 16 : 0), 0, 7, 0], CONTROL_HEADER + i * CONTROL_PROVINCE);
    }
    order.forEach((_, i) => out.set([7, 7, 0, 0], CONTROL_HEADER + n * CONTROL_PROVINCE + i * CONTROL_MARCH));
    return out;
  }
  const seasonRecord = () => ({ v: 1, programId: program, cluster: 'devnet', season: seasonId, seasonAddress: A.season, genesisTs: GENESIS_TS, bellSecs: TURN_SECS, W: W4.base.reveal_window, delta: W4.base.seed_margin,
    drand: { chainHash: QUICKNET.chainHash, publicKey: QUICKNET.publicKey, period: QUICKNET.period, genesis: QUICKNET.genesis }, rulesetHash: RULESET_HASH, rMax: W4.base.r_max, rings: RINGS.map(r => ({ d: r.ring, seed: r.seed })), tipPriorityMilli: W4.base.min_reveal_priority_milli,
    revealCuLimit: W4.base.reveal_cu_limit, marchFee: Number(W4.base.march_fee), sealBond: Number(W4.base.seal_bond), quotas: { perDay: 40, burst: 60 }, headSeq: String(100 + log.length - 1), latestSlot: slotOf(at), latestUnix: Math.floor(at), bytes_b64: toBase64(seasonBytes) });
  function me(wallet) {
    const c = players.get(wallet);
    if (!c) return { v: 1, wallet, citizen: null, holdings: [], hosts: [], transits: [], slots: [], seals: [], latestSlot: slotOf(at) };
    const own = [...holdings.values()].filter(H => H.citizen === c);
    return { v: 1, wallet, citizen: { address: A.of('Citizen', { wallet }), bytes_b64: toBase64(citizenBytes(c)) }, holdings: own.map(H => ({ address: A.of('Holding', H), bytes_b64: toBase64(holdingBytes(H)) })),
      hosts: own.flatMap(H => hostsOf(H).map(({ pv, e }) => ({ id: String(e.id), province: [pv.p, pv.q], state: e.state, faction: e.faction, unit: e.unit, tile: e.tile, troops: e.troops, readyBell: e.readyBell, fromBell: e.fromBell }))),
      transits: own.flatMap(H => H.transit.map((x, i) => (x ? { holding: [H.p, H.q, H.site], transitSlot: i, slot: i, state: x.state, host: String(x.hostId), departBell: x.departBell, arriveBell: x.arriveBell, sealRoot: toHex(x.sealRoot), tip: String(x.tip) } : null)).filter(Boolean)),
      slots: [...slots.values()].flat().filter(s => s.citizenTag === c.tag && s.H.transit.includes(s.tr)).map(s => ({ key: slotJson(s).key, slot: s.slot, bytes_b64: slotJson(s).bytes })), seals: c.seals.slice(0, 16), quota: { left: 40, resetsAt: GENESIS_TS + R.DAY }, latestSlot: slotOf(at) };
  }
  function clash(p, q, b) {
    const x = battles.get(`${p},${q},${b}`);
    return x ? { v: 1, key: `ci:${p},${q},${b}`, bell: b, province: [p, q], slot: slotOf(bs(b + 1) + RESOLVE_AFTER), inputs_b64: toBase64(x.inputs), seed: toHex(x.seed), province_before_b64: toBase64(x.before), archive: null, outcomeDigest: x.digest,
      decoded: { fighters: [], engagements: x.outcome.engagements, fates: x.recs.map(r => r?.fate ?? 0) }, heraldCheck: 'match', builder: 'kernel', recomputedDigest: x.digest, checkError: null } : null;
  }
  /** One GET of the herald's: `{json}` | `{bytes}` | null (no such file). */
  function herald(path, search = '') {
    settle();
    let m;
    if (path === '/h/season') return { json: seasonRecord() };
    if (path === '/h/status') return { json: { v: 1, live: [slotOf(at), Math.floor(at)], finalized: [slotOf(at) - 32, Math.floor(at) - 13] } };
    if ((m = /^\/h\/me\/(\w+)$/.exec(path))) return { json: me(m[1]) };
    if ((m = /^\/h\/province\/(-?\d+),(-?\d+)\/latest$/.exec(path))) { const pv = provinces.get(key(+m[1], +m[2])); return pv ? { json: { v: 1, key: `pv:${pv.p},${pv.q}`, bell: bellOf(at), slot: slotOf(at), seq: String(pv.eventSeq), head: '7e'.repeat(32), bytes: toBase64(provinceBytes(pv)),
      slots: slotsAt(pv.p, pv.q, pv.resolvedNext).map(slotJson), day: null, inputs: null } } : null; }
    if ((m = /^\/h\/overview(2?)\/(\d+)\/latest\.bin$/.exec(path))) return +m[2] <= rings ? { bytes: overview(+m[2], m[1] === '2') } : null;
    if (path === '/h/control/latest.bin') return { bytes: control() };
    if ((m = /^\/h\/clash\/(-?\d+),(-?\d+)\/(\d+)$/.exec(path))) { const j = clash(+m[1], +m[2], +m[3]); return j ? { json: j } : null; }
    if ((m = /^\/h\/bell\/(\d+)\/region\/(\d+)$/.exec(path))) {
      // (the turn's seed once it is resolved, as the archive states it: without it a page can recompute no battle)
      const open = +m[1] <= resolved;
      return { json: { v: 1, bell: +m[1], region: +m[2], anchor: null, S: null, caches: [], tombstoned: false, archived: open, archive: open ? { aOff: 0, seed: toHex(rnd('seed', +m[1], +m[2])) } : null, resolved: [...battles.values()].filter(x => x.bell === +m[1] && regionOf(x.p, x.q) === +m[2]).map(x => [x.p, x.q]) } };
    }
    if (path === '/h/events') { const after = Number(new URLSearchParams(search).get('after') ?? 0), list = log.filter(e => e.seq > after).slice(0, 200); return { json: { v: 1, events: list.map(e => ({ seq: String(e.seq), slot: e.slot, sig: 'S'.repeat(64), body_b64: e.body })), next: String(list.at(-1)?.seq ?? after), full: list.length === 200 } }; }
    return null;
  }
  const castle = (p, q) => { settle(); const k = provinces.get(key(p, q)).keep; return { p, q, ...k, contender: k.contender === NONE ? null : k.contender }; };
  return { program, seasonId, address: A.season, A, K, RINGS, SEASON, tip: TIP, identity: Object.freeze({ address: program, programId: program, seasonAddress: A.season, cluster: 'devnet' }), now: () => at, turn: () => bellOf(Math.max(at, now())), settle, nationOf, join, found, submit, dry, account, herald, castle, sent, battles, log,
    seasonRecord, ringsOpen: rings, provinces: () => [...provinces.values()], player: w => players.get(w) ?? null, villages: () => [...holdings.values()],
    /** An army where it stands: `{province, tile, troops, nation}`, or null (on its way, or gone). */
    army(id) { settle(); for (const pv of provinces.values()) for (const e of pv.entries) if (e.state !== ES.FREE && same(e.id, id)) return { p: pv.p, q: pv.q, tile: e.tile, troops: e.troops / MILLI, nation: e.faction, state: e.state, ready: e.state === ES.ROSTER && e.fromBell <= bellOf(at) }; return null; },
    transits: wallet => [...holdings.values()].filter(H => H.wallet === wallet).flatMap(H => H.transit.filter(Boolean)),
    /** A test's shortcuts past the rules: an army of a village's own put on a tile (`id` null: a new one of `troops`) → its id; and an army taken off the map. */
    stand({ id = null, wallet, troops = STARTER_HOST, p, q, tile }) {
      settle();
      const H = [...holdings.values()].find(x => x.wallet === wallet), to = provinces.get(key(p, q)), b = bellOf(at);
      const was = id === null ? null : [...provinces.values()].flatMap(x => x.entries).find(x => x.state === ES.ROSTER && same(x.id, id));
      const e = was ? { ...was } : { id: hostId({ p: H.p, q: H.q, site: H.site, gen: H.gen, seq: H.hostSeq++ }), faction: H.faction, unit: 0, state: ES.ROSTER, troops: troops * MILLI, staminaValue: R.STAMINA_CAP, staminaBell: b, dealtBps: R.dealtBps(H.faction, false), readyBell: b, fromBell: b };
      if (was) R.clearEntry(was);
      put(to, { ...e, tile });
      return e.id;
    },
    remove(id) { for (const pv of provinces.values()) for (const e of pv.entries) if (e.state !== ES.FREE && same(e.id, id)) R.clearEntry(e); },
    /** … a player who has lost the only village (prog/citizen.rs: a refugee, who keeps the player's record); and a keeper that comes `secs` after a turn's end from now on, inside the time it has for it. */
    lose(wallet) { for (const [k, H] of holdings) if (H.wallet === wallet) { for (const pv of provinces.values()) for (const e of pv.entries) if (e.state !== ES.FREE && ownerOf(e.id) === H) R.clearEntry(e); const pv = provinces.get(key(H.p, H.q)); pv.siteMirror[H.site] = mirror(); pv.eventSeq++; holdings.delete(k); H.citizen.refugee = true; } },
    late(secs) { openAfter = secs; } };
}
