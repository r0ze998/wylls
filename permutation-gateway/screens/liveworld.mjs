// The live mode of the screenshot fixture (UX design 12.4, 14.5): a small
// SAMPLE WORLD that keeps going under the M1 rules, in the shapes the real
// herald and relay use, so the page plays the game after landing against it.
// Nothing touches a chain. Field ownership uses the local arrival-control
// development rule (territory.mjs); military resolution still uses the
// shared rules crate. Other numbers and steps follow the
// program's (rules.mjs names every source), the clash is resolved by the
// rules kernel the page itself loads (kernel.mjs: frontier.wasm,
// `resolve_from_inputs`), and an order is refused exactly where the program
// refuses it, with the program's error name.
//
//   the clock    A turn is 600 game seconds, as in the program; the world's
//                clock runs `600 / turn` times the wall clock (`turn`: wall
//                seconds a turn lasts, 20 by default). Everything follows
//                that one clock: stores, the build queue, shields, stamina,
//                the reveal window, the beacon's rounds. The season record
//                says so: `cluster: "localnet"` and the test beacon's key
//                are what the page already reads as a test world (More >
//                details: "test beacon"; a localnet clock is the only one
//                whose rate the page estimates), and `sample: {world,
//                turnSecs, rate, paused, seed, simpler}` is the hook for
//                the page that wants to say it and to set its clock's rate
//                at once (the page learns a rate only from two samples of
//                /h/season, the second 30 s after load).
//                `advance()` steps to the next turn at once, `pause(on)`
//                stops the clock.
//   the viewer   Stage `holding`: a town with two hosts, a reserve and a
//                march that reached the camp last turn. Stage `provisional`:
//                a hamlet founded a moment ago with the starter kit, which
//                becomes final soon after the first toll (Harvest, Build and
//                Train until then). Other stages: the clock and the
//                neighbours run, the viewer has no village to order.
//   the orders   Harvest, Build (six buildings, walls, the tier-up), Train,
//                Muster, Garrison, Dissolve, Explore, Depart, and the settle
//                shapes SettleExplore and SettleTransit, each checked in the
//                program's order (prologue, action bucket, then the
//                instruction's own checks) and written as the program
//                writes it, with its PS2 record.
//   the keeper   What the keepers do on a chain happens here at the earliest
//                moment the program allows: the anchor two seconds after a
//                bell ends, the reveal window W after it, the seed at round
//                S, then for every province the bell's resolve (the kernel,
//                when anything meets on a tile; a quiet skip otherwise) and
//                the settle of its pending changes, SettleDeparture, the
//                return settle, SettleExplore, and SettleTransit 600 s
//                after the window closed.
//   neighbours   Three villages of other nations with a host each or two,
//                which march now and then by a seeded script through the
//                same Depart and Reveal as the viewer's. Their destinations
//                are sealed until their arrival bell has ended.
//
// Where this world is simpler than the program is listed in SIMPLER below
// (and said in the season record's `sample.simpler`).
//
// THE ONE EXCEPTION to "nothing here is a rule of its own": with the option
// `claims` (off by default) the world also plays a LABELLED PROTOTYPE of the
// banner rule, a design that is not in the program (claims.mjs: the rule's
// pure functions; claimsworld.mjs: what the world keeps, computes and serves
// of it). With the option off nothing of it runs and every record is what it
// was before the prototype was written (claims-golden.mjs pins that).
//
// A refusal is a `{ok: false, code, error}` body with HTTP 200, as the
// fixture always answered (the real relay answers 4xx: the browser suites
// count any HTTP error as a failure of the page).
import * as W from './world.mjs';
import { ACCOUNTS } from '../../permutation-server/web/frontier/abi.mjs';
import * as R from './rules.mjs';
import { createTerritory, resolveTerritory, settleHomeTerritory, territorySnapshot } from './territory.mjs';
import { kernel } from './kernel.mjs';
import { createClaims, SIMPLER_CLAIMS } from './claimsworld.mjs';
import { keyFromSeed, verify } from '../../permutation-server/web/session.mjs';
import { parseTransaction } from '../../permutation-server/web/sdk/solana-tx.mjs';
import { classify } from '../../permutation-server/web/sdk/frontier/shapes.mjs';
import { minTipLamports } from '../../permutation-server/web/sdk/frontier/fees.mjs';
import { encode as toBase58, decode as fromBase58 } from '../../permutation-server/web/sdk/base58.mjs';
import { fromBase64, toBase64, toHex } from '../../permutation-server/web/sdk/bytes.mjs';
import { sha256 } from '../../permutation-server/web/sdk/sha256.mjs';
import { decode as decodeAccount } from '../../permutation-server/web/frontier/fcodec.mjs';
import { decodeOverview } from '../../permutation-server/web/frontier/herald.mjs';
import { seasonClock, seedRound, roundTime, tlockRound } from '../../permutation-server/web/frontier/clock.mjs';
import { ringOf, regionOf, wedgeOf, tileHex, ringProvinces, hexDistance, TILE_OFFSETS, DIRECTIONS, locate } from '../../permutation-server/web/frontier/fgeo.mjs';
import { hostId, hostParts, seasonAddresses } from '../../permutation-server/web/frontier/faddr.mjs';
import { pack, unpack, pathStep, encodePath, commit as sealCommit, ctHash as sealCtHash, sealRoot as sealRootOf } from '../../permutation-server/web/frontier/seal.mjs';
import { buildClashArgs, resolveArgs, decodeClashOut, campId } from '../../permutation-server/web/frontier/screens/report.mjs';
import { settleUpkeep } from '../../permutation-server/web/frontier/landhorizon.mjs';
import { TERRITORY_V1, territoryPlayerAddress, citizenTagOf, claimCostV1 } from '../../permutation-server/web/frontier/flocalplay-territory.mjs';
import * as G from './demogoal.mjs';
import * as S from './demoscience.mjs';
import * as E from './demoeconomy.mjs';
import * as X from './demoexplore.mjs';
import * as D from './demodiplo.mjs';
import { SIGHT } from '../../permutation-server/web/frontier/map/survey.mjs';
import { FOG_RULES, nationAnchors } from '../../permutation-server/web/frontier/map/fog.mjs';
import { inboundOf, stoodOf } from './demodefence.mjs';
import * as WP from './demowin.mjs';
import * as DW from './demowar.mjs';
import * as DP from './demopot.mjs';
import { judgeTileClaim, keepTileOf, nationVillageIn, provinceDistance, tileUpkeepV1 } from '../../permutation-server/web/frontier/sampleland.mjs';
import * as TV from './travelers.mjs';
import * as DC from '../../permutation-server/web/frontier/democamps.mjs';
import * as PL from '../../permutation-server/web/frontier/fplots.mjs';
import * as SS from '../../permutation-server/web/frontier/smallstart.mjs';

const { GENESIS_TS, BELL, LATEST_UNIX, LATEST_SLOT, HOME, CAMP_TILE, HOSTS, PROGRAM, SEASON_ID } = W;
const { ES, OP, TS, TF, QK, FATE, OUTCOME, NO_BELL, NO_TILE, MILLI } = R;

/** The turn the page's clock shows at load, and the constants of the sample world. */
export const LIVE = Object.freeze({
  TURN: Math.floor((LATEST_UNIX - GENESIS_TS) / 600),
  /** Wall seconds a turn lasts (the default; `live(true, {turn})`). */
  TURN_SECS: 20,
  /** Wall seconds from the page's first /h/season to the first toll (the default; `live(true, {delay})`); at most MAX_LEAD game seconds. */
  DELAY: 8,
  MAX_LEAD: 520,
  /** Wall ms a relayed transaction takes to land (GET /f/tx says `unknown` until then). */
  LAND_MS: 1_200,
  /** THE anchor of a bell is posted this many game seconds after the bell ends (the fixture's own figure: world.mjs `bellRegion`). */
  A_OFF: 2,
  /** `advance()` lands this many game seconds into the next turn: after the anchor, the transit settles and the resolve of the turn's opening. */
  ADVANCE_INTO: 80,
  /** The neighbours give their orders this many game seconds into a turn (after the province has caught up). */
  NPC_AT: 150,
  /** Per-bell province files kept for every province (the bells a clash was resolved in are kept for good). */
  KEEP_BELLS: 8,
  /** The seed of the world (the bell seeds, the neighbours' script). */
  SEED: 1,
  /** The viewer's march that reached the camp the turn before the world starts: its departure and arrival bells. */
  MARCH_DEPART: W.MARCH_DEPART, MARCH_ARRIVE: W.MARCH_ARRIVE,
  /** The building in the town's queue is done this many game seconds after the first toll: a woodcutter's (catalog item 1), +10 wood an hour. */
  BUILT_AFTER: 360,
  FEE_SEED: new Uint8Array(32).fill(0x33),
});

/** Where the sample world is simpler than the program (also in the season record: `sample.simpler`). */
export const SIMPLER = Object.freeze([
  'seals are not opened or judged: a seal is taken as valid, and a march of the viewer is revealed by the page\'s own self-reveal (POST /f/reveal) or, where the page left its material (POST /f/sample/keep), by the keeper; a march nobody revealed is routed, as the program routes an unrevealed arrival',
  'the arrival quota fills the first free of a nation\'s four slots; a fifth arrival, or a second of the same citizen, is refused (QuotaRefused) where the program ranks and displaces',
  'no lamports: tips, march fees, bonds, rent and the defence pool are recorded in the transit and the log as the program records them, nothing is paid',
  'one keeper that never lags and never fails: every keeper step lands at the first moment the program allows it',
  'ArrivalDay accounts, GATHER and SKIP records, the event chains (heads and tails) and compute budgets are not written',
  'no joining, tickets, vigil hours, dormancy release or season end; the viewer\'s session key is taken as unexpired',
  'the neighbours have no economy: their villages keep the hosts and garrisons they start with',
  'rings 0 to 2 only, as the still fixture',
]);

const SEASON = decodeAccount('Season', fromBase64(W.seasonRecord().bytes_b64));
const CLOCK = seasonClock(SEASON);
const RINGS = W.seasonRecord().rings.map(r => ({ ring: r.d, seed: r.seed }));
const A = seasonAddresses(PROGRAM, SEASON_ID);
const TIP_MIN = minTipLamports(SEASON.minRevealPriorityMilli, SEASON.revealCuLimit, SEASON.revealLoadedLimit);
const bs = b => GENESIS_TS + 600 * b, be = b => bs(b + 1);
const bellOf = t => Math.floor((t - GENESIS_TS) / 600);
/** THE anchor's time, the window's close, the seed's round and when it is out, for bell b (contract §5.1). */
const anchorAt = b => be(b) + LIVE.A_OFF;
const closeAt = b => anchorAt(b) + CLOCK.window(b);
const seedRoundOf = b => seedRound(CLOCK.drand, closeAt(b), CLOCK.margin);
const seedAt = b => roundTime(CLOCK.drand.genesis, CLOCK.drand.period, seedRoundOf(b));
const resolveAt = b => seedAt(b) + 1;
const transitAt = b => closeAt(b) + 600 + 1;
const hexOf = b => (typeof b === 'string' ? b : toHex(b));
const hexBytes = h => Uint8Array.from(h.match(/../g), x => parseInt(x, 16));
const le32 = v => { const b = new Uint8Array(4); new DataView(b.buffer).setInt32(0, v, true); return b; };
const utf8 = s => new TextEncoder().encode(s);
const key = (p, q) => `${p},${q}`;
const same = (a, b) => BigInt(a) === BigInt(b);
/** Entries, site mirrors, transit records as the accounts store them (plain fields: world.mjs `encode`). */
const entry = o => ({ id: 0n, faction: 0, unit: 0, tile: 0, state: 0, troops: 0, staminaValue: 0, dealtBps: 0, staminaBell: 0, readyBell: 0, fromBell: 0, pendBell: 0, pendOp: 0, opA: 0, opB: 0, opTroops: 0, opRef: 0, ...o });
const mirror = o => ({ state: 0, faction: 6, order: 0, tier: 0, gen: 0, garrison: 0, pend0Bell: NO_BELL, pend0Delta: 0, pend1Bell: NO_BELL, pend1Delta: 0, wallsCommitted: 0, wallItem0Bell: NO_BELL, wallItem0Delta: 0, wallItem1Bell: NO_BELL, wallItem1Delta: 0, shieldUntilBell: 0, ...o });
const FREE_TRANSIT = Object.freeze({ state: 0, unit: 0, faction: 0, originTile: 0, originP: 0, originQ: 0, hostId: 0n, departBell: 0, arriveBell: 0, departTs: 0, depMass: 0, marchStamina: 0, dealtBps: 0, troopsAfter: 0, staminaAfter: 0, readyBellOff: 0, sealRoot: '00'.repeat(32), tip: 0n, flags: 0, destP: 0, destQ: 0 });
const FREE_QUEUE = Object.freeze({ doneAt: 0, kind: 0, arg: 0, delta: 0 });
/** A queue item as the Holding record holds it: the sample world's own extras (slice 2's `also`, the lift a building gives its neighbours) stay off the wire — W.encode refuses unknown fields (hotfix-511). */
const queueItem = ({ doneAt, kind, arg, delta }) => ({ doneAt, kind, arg, delta });
/** `bell_from` (prog/citizen.rs:728-731): the first bell at or after `t`. */
const bellFrom = t => Math.floor((Math.max(0, t - GENESIS_TS) + 599) / 600);
/** (lane6-routs) The goal record carries the player's last routed marches, this many at most. */
const ROUTS_TOLD = 8;
/** (lane6-castle) How many of the nation's hosts that stood in a battle the goal record carries, the newest last. */
const STOOD_TOLD = 12;
/** The fixture roster's tag of a held site (world.mjs `rosterBytes`): the neighbours are people of the roster. */
const rosterTag = (p, q, site) => 0x5eed0000n + BigInt((p + 64) * 4096 + (q + 64) * 16 + site);
const VIEWER_TAG = 0x5eed_0001n;
const REFUSED_TEXT = Object.freeze({
  Bucket: 'the action bucket is empty (30 an hour, 60 stored)', QuotaExceeded: 'the sponsored-transaction quota for this game day is used up',
  QueueFull: 'the build queue is full', Insufficient: 'the stores or the reserve do not hold that much', NotFinal: 'the village is still provisional',
  NotResident: 'the province has not resolved the bells this needs, or the host is not in its roster', HostBusy: 'a change is already pending', HostInTransit: 'the host is on a march that is not settled',
  Cooldown: 'the host fought or lacks the stamina of a march', ArrivalBell: 'the arrival bell is outside what the march allows', TransitState: 'that transit record is in use, or free',
  Explored: 'that tile was explored already', ProvinceFull: 'the province holds as many hosts as it may', BadData: 'the order names something that is not there', NotOwner: 'that is not the caller\'s',
  Kernel: 'the rules kernel refused it', TipTooLow: 'the tip is below the season\'s minimum', SeedNotReady: 'the bell\'s seed is not out yet', AlreadyDone: 'done already', TooEarly: 'not yet',
  DepartureUnsettled: 'the departure is not settled yet', BadAccount: 'an account is not what the instruction names',
});

/**
 * A sample world: `{orders, reveals, seen(), now(), turn(), tollAt, advance(), pause(on), summary(), herald(path, url),
 * relay(method, path, body), clock()}`.
 * `viewer`: the fixture's viewer (world.mjs `viewer()`); `stage`: its stage; `turn`: wall seconds a turn lasts;
 * `delay`: wall seconds to the first toll; `landMs` as LIVE; `wall`: ms clock (tests pass their own); `seed`: the
 * world's seed; `neighbours`: false for a world where nobody else marches; `paused`: start with the clock stopped;
 * `stores`: whole units the viewer's village starts with instead of the stage's own (a premise of the sample, for
 * captures of what the starter kit cannot buy; said in the season record); `claims`: true plays the labelled prototype of
 * the banner rule as well (a design, not a rule of the program: claims.mjs, claimsworld.mjs), or an object of its
 * script's options (`{threat: 'auto' | 'pole' | 'border' | 'none', deadline, afterRaise}`); off by default.
 * `nations`: three more neighbour villages so every one of the six nations has one (the walletless demo); off by default.
 * `landUpkeep` (with `territory`; the walletless demo): the tiles the viewer's own hosts take are the viewer's land, and
 * it costs food — TERRITORY_V1's upkeep, paid from the first village's food once a turn by the page's own mirror of
 * settle_upkeep (landhorizon.mjs), unpaid land returning its farthest tile a turn after 24 unpaid turns — served as the
 * territory player summary (/h/world/wide/territory/player/<citizen>) so the page's land logistics horizon reads it;
 * off by default.
 */
/** (workstream 07) The keyless sample world's fee payer: a 32-byte name made from no key. */
export const KEYLESS_FEE_PAYER = toBase58(new Uint8Array(32).fill(0x5c));

export function createLive({ viewer, stage = 'holding', territory = false, turn = LIVE.TURN_SECS, delay = LIVE.DELAY, landMs = LIVE.LAND_MS, wall = () => Date.now(), seed = LIVE.SEED, neighbours = true, paused = false, stores = null, opening = false, claims = false , keyless = false, nations = false, landUpkeep = false, landClaim = false, quota = true, goal = false, war = false, pacts = false, smallStart = false, camps = false, travelers = false, water = false, plots = false, science = false, economy = false, exploration = false, diplomacy = false, mapChanges = false } = {}) {
  // (`landClaim` plays on the land of `landUpkeep`)
  if (landClaim) landUpkeep = true;
  // (small-start, owner r0ze 2026-12-10 11:15 — the walletless demo: a one-tile start and a free tile for every completed
  //  building and arrived march, web/frontier/smallstart.mjs. Needs `landClaim` and `plots`; off in every other world)
  const SMALL = smallStart && landClaim && plots ? SS.SMALL_START : null;
  // (solo-war-p1, owner r0ze 2026-12-12 18:03, wylls-solo-mvp-handoff.md PR 1: the war mode — a 75-turn match, the five win
  //  paths compressed by demowar.mjs DEMO_WAR's override objects, no bandit camps, no travelers, no castle waves. Needs the
  //  goal; off in every other world, whose rules are what they were. `war`: true, or an object over DEMO_WAR)
  const WAR = war && goal && nations && territory ? DW.warRules(war) : null;
  if (WAR) { camps = false; travelers = false; }
  // (r0ze 2026-12-27, "as recommended") The relay's allowance (40 orders a game day, 38 left after joining) keeps the fees of the
  //  real chain; the walletless demo pays none, and a match of 75 turns never sees the day turn: from T58 on a player could do
  //  nothing any more. The War counts no orders, nor does a world made with `quota: false` (the demo's classic page). Every
  //  other sample world stands for the real relay and keeps it. (The action bucket is a rule of the game and stays.)
  const QUOTA = quota && !WAR;
  // (owner r0ze 2026-12-15 22:39: the war's prize from Wylls — demopot.mjs DEMO_PRIZE, `war.prize` an object over it for a
  //  measurement; no entry, nobody pays in. Read from the result only (goalRecord `prize`): nothing of the world reads it
  //  back, so who wins is untouched)
  const PRIZE = WAR ? DP.prizeRules(WAR.prize) : null;
  /** A path's options: the war's overrides (WAR[key]) under the caller's own object; without war, the caller's option as it was. */
  /** (solo-war-p1, Q-SW1-1 ★) The turns an AI nation's own win path starts late in this match: 0..WAR.paceJitter from the
   *  world seed (each seed another match); 0 without war. */
  function warDelay(n) { return WAR && WAR.paceJitter > 0 ? pick(WAR.paceJitter + 1, 'war-pace', n) : 0; }
  const warOpt = (k, o) => (WAR ? { ...WAR[k], ...(o && typeof o === 'object' ? o : {}) } : o);
  // (solo-war-p2, owner Q-SW1-5 (a): the war's cheaper departure — a Depart charges WAR.departStamina instead of the
  //  32-step march's 74 (cap 120 unchanged, so the kernel's StaminaAboveCap input check holds); the goal record's
  //  war.rules carries it and the page's march buttons read it. Without war: the program's 74)
  const DEPART_ST = WAR ? WAR.departStamina : R.DEPART_STAMINA;
  goal = warOpt('goal', goal); science = science && warOpt('science', science); economy = economy && warOpt('economy', economy);
  exploration = exploration && warOpt('exploration', exploration); diplomacy = diplomacy && warOpt('diplomacy', diplomacy);
  const K = kernel();
  const turnSecs = Math.max(0.2, Number(turn) || LIVE.TURN_SECS), rate = 600 / turnSecs;
  const T1 = bs(LIVE.TURN + 1);   // the first toll: turn 43 begins
  const START = Math.floor(T1 - Math.min(LIVE.MAX_LEAD, Math.max(1, delay * rate)));
  let t0 = null, base = START, frozen = !!paused;
  const now = () => (frozen || t0 === null ? base : base + ((wall() - t0) / 1000) * rate);
  // (workstream 07, with workstream 18's tracing: the relay's fee payer key is made only when a transaction must be
  // signed — sponsor —, never on start. `keyless` (startServer({keyless: true})): the fee payer is named by a constant
  // made from no key, and a transaction to sign is refused instead of making one)
  let feeKey = null;
  const fee = () => (feeKey ??= keyFromSeed(LIVE.FEE_SEED));
  const feePayerName = async () => (keyless ? KEYLESS_FEE_PAYER : (await fee()).publicKey);
  let land = stage === 'holding' || stage === 'provisional';
  let viewerSession = viewer?.session;
  let JOINED = null;
  const myHolding = () => ME ? A.of('Holding', ME) : viewer.holding;
  const seasonRecord = () => {
    const r = W.seasonRecord();
    if (!opening) return r;
    const bytes = fromBase64(r.bytes_b64);
    new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).setUint16(ACCOUNTS.Season.fields.find(f => f[0] === 'PROGRAM_VERSION')[1], 2, true);
    return { ...r, bytes_b64: toBase64(bytes) };
  };
  const orders = [], reveals = [];
  const rng = (...parts) => { const h = sha256(utf8('wylls-sample-world'), le32(seed), ...parts.map(x => (typeof x === 'string' ? utf8(x) : x instanceof Uint8Array ? x : le32(Number(x))))); return h; };
  const pick = (n, ...parts) => (n <= 0 ? 0 : ((rng(...parts)[0] << 8) | rng(...parts)[1]) % n);
  /** The seed of bell b in region r (the sample world's stand-in for the beacon's round S). */
  const seedOf = (b, r) => toHex(rng('seed', b, r));

  // ------------------------------------------------------------------ the land: every province of rings 0-2
  const provinces = new Map(), provinceAt = new Map(), holdings = new Map();
  const territories = new Map();
  const territoryFor = pv => {
    const id = key(pv.p, pv.q);
    if (!territories.has(id)) territories.set(id, createTerritory(pv));
    return territories.get(id);
  };
  // (fix-tg11-since, Q-TG11-1 (a): a read never writes the land. Every province's record is made once when the world is
  //  made — below, before the agenda — and only the world's own steps change it: a resolve (which grants a new village
  //  its tile at that bell) and the orders. Before, the record was made at its first read and a read granted a new home
  //  at once, so a village's `since` depended on when the page read it, and a save's replay — no reads between its
  //  inputs — made a different world: D-test-gaps-11-2. A read shows a home not yet resolved as the record would grant
  //  it now, on a copy)
  const territoryOf = pv => { const t = territoryFor(pv), c = { ...t, owners: [...t.owners], since: [...t.since] }; settleHomeTerritory(c, pv); return territorySnapshot(c); };
  // ------------------------------------------------------------------ the viewer's land and its upkeep (`landUpkeep`, the walletless demo)
  const LAND = { tiles: new Map(), paidTo: null, remainder: 0, unpaidSince: null, lastDecayBell: 0, released: 0, claimed: 0, lastClaimBell: 0, claimsInBell: 0 };
  const LAND_U = TERRITORY_V1.upkeep;
  /** Provinces from the viewer's nearest own village (V1 measures to the first home: the viewer has one village). */
  const landDistance = (p, q) => (ME ? hexDistance(p, q, ME.p, ME.q) : 0);
  const landExcess = () => [...LAND.tiles.values()].reduce((a, x) => a + Math.max(0, x.distance - LAND_U.freeDistance), 0);
  const landRate = () => LAND.tiles.size * LAND_U.flat + LAND_U.perDistance * landExcess();
  /** A field change in province pv at bell b: a tile the viewer's own host took is the viewer's; one taken from it is not. */
  function landNote(pv, changes, b) {
    if (!landUpkeep || !ME) return;
    // (`landClaim`: no field changes hands by arrival — resolveField below — and the viewer's land is its claims)
    if (landClaim) return;
    for (const c of changes) {
      const k = `${pv.p},${pv.q},${c.tile}`;
      if (c.to === ME.faction && c.hostId && holdingOfHost(BigInt(c.hostId)) === ME) {
        if (LAND.tiles.has(k)) continue;
        if (LAND.paidTo === null) LAND.paidTo = bs(b);
        LAND.tiles.set(k, { p: pv.p, q: pv.q, tile: c.tile, bell: b, distance: landDistance(pv.p, pv.q) });
        LAND.claimed++; LAND.lastClaimBell = b;
      } else if (LAND.tiles.has(k)) LAND.tiles.delete(k);
    }
  }
  // (`landClaim` + `goal`, verify-pr316: the flag castles still change hands by conquest — arrival and battle — as the
  //  real flag keeps do; every other tile is claimed. `castleTiles` is filled when the goal is made, below)
  const castleTiles = new Map();
  // (solo-war-p2: an ally's host standing alone on its partner's flag castle defends it, it does not take it — pactworld.mjs held)
  const castleArrival = (pv, state, b) => { const c = castleTiles.get(key(pv.p, pv.q)) ?? false; return c && PACT ? PACT.held(pv, state, c, b) : c; };
  const resolveField = (state, pv, b, opts) => { const r = resolveTerritory(state, pv, b, landClaim ? { ...opts, arrival: castleArrival(pv, state, b) } : opts); landNote(pv, r.changes ?? [], b); return r; };
  /** The land's upkeep settled up to `t` (TerritoryPlayer settle_upkeep from the first village's food): every claim settles first (T-5). */
  function settleLandUpkeep(b, t) {
    // (lane6-stores: the whole village is settled, never its Food alone — rules.mjs settleTiered. Food's clock alone moved
    //  on every turn, so a building finished in between made nothing until the next order touched the village)
    R.settleTiered(ME, Math.floor(t));
    const food = ME.stores[R.RES.Food];
    const r = settleUpkeep({ rate: landRate(), paidTo: LAND.paidTo, nowTs: Math.floor(t), nowBell: b, remainder: LAND.remainder, unpaidSince: LAND.unpaidSince, available: food.value });
    food.value -= r.take;
    LAND.paidTo = r.paidTo; LAND.remainder = r.remainder; LAND.unpaidSince = r.unpaidSince;
  }
  /**
   * (`landClaim`, demo-claim-1) The single-tile claim (0xDA op 7 WideClaimTile as proc/wide_territory.rs claim_tile_as
   * judges it): `{p, q, tile, witness?: {kind: 'own'|'nation', p, q}}` → `{ok: true, tile, cost, tiles, nextOre,
   * upkeepMilliPerHour}` or `{ok: false, code, programCode, refused}`. The judge is sampleland.mjs judgeTileClaim
   * (= frontier-abi judge_claim + permutation-rules may_claim, TERRITORY_V1); nothing is signed or sent.
   */
  function claimTile(body, t) {
    const no = (refused, code, programCode) => ({ ok: false, refused, code, programCode });
    if (!ME) return no('NoVillage', 'NotOwner', 20);
    if (ME.state !== 2) return no('NotFinal', 'NotFinal', 24);
    const p = Number(body?.p), q = Number(body?.q), tile = Number(body?.tile), w = body?.witness ?? null;
    const pv = Number.isInteger(p) && Number.isInteger(q) ? provinces.get(key(p, q)) : null;
    if (!pv) return no('BadData', 'BadData', 1);
    const b = bellOf(t), fs = territoryFor(pv), k = `${p},${q},${tile}`;
    // (the reach witness: a province with a tile of the claimer's, or one with a village of its nation; as the program, a
    //  witness that is not so is refused — OutpostRule for an own-tile witness without a tile, BadAccount for another)
    const nearest = { home: hexDistance(p, q, ME.p, ME.q) };
    if (w) {
      const wp = provinces.get(key(Number(w.p), Number(w.q)));
      if (!wp || !['own', 'nation'].includes(w.kind)) return no('BadAccount', 'BadAccount', 2);
      if (w.kind === 'own') {
        if (![...LAND.tiles.values()].some(x => x.p === wp.p && x.q === wp.q)) return no('Range', 'OutpostRule', 75);
        nearest.own = provinceDistance(wp, pv);
      } else {
        if (!nationVillageIn(wp, ME.faction)) return no('BadAccount', 'BadAccount', 2);
        nearest.nationLand = provinceDistance(wp, pv);
      }
    }
    if (LAND.paidTo !== null) settleLandUpkeep(b, t);
    R.settleTiered(ME, Math.floor(t));   // (lane6-stores: a claim — a refused one too — cost the ore of a Mine finished since the last order)
    const ore = ME.stores[R.RES.Ore];
    // (verify-pr324: the owner as a read shows it — a village placed since the last resolve holds its tile already, as
    //  before fix-tg11-since, so its tile is 'Owned', not free; it depends on the province only, not on the reads)
    const o = Number.isInteger(tile) && tile >= 0 && tile < 61 ? territoryOf(pv).owners[tile] : 255;
    const owner = LAND.tiles.has(k) ? 'claimer' : o === 255 ? 'nobody' : 'other';
    const r = judgeTileClaim({ tile, keepTile: keepTileOf(pv), owner, nearest, owned: LAND.tiles.size, claimsThisTurn: LAND.lastClaimBell === b ? LAND.claimsInBell : 0,
      upkeepUnpaid: LAND.unpaidSince !== null, balance: Math.max(0, Math.floor(ore.value / 1000)) });
    if (!r.ok) return r;
    ore.value -= r.cost * 1000;
    if (LAND.paidTo === null) LAND.paidTo = Math.floor(t);
    LAND.tiles.set(k, { p, q, tile, bell: b, distance: landDistance(p, q) });
    fs.owners[tile] = ME.faction; fs.since[tile] = Math.min(b, fs.bell);
    if (LAND.lastClaimBell === b) LAND.claimsInBell++; else { LAND.lastClaimBell = b; LAND.claimsInBell = 1; }
    LAND.claimed++;
    pv.eventSeq = Number(pv.eventSeq ?? 0) + 1;
    return { ok: true, tile, cost: r.cost, tiles: LAND.tiles.size, nextOre: claimCostV1(LAND.tiles.size), upkeepMilliPerHour: landRate(), bell: b };
  }
  /** (`landClaim`) The other nations' villages claim too, by the same judge: one tile every other turn, the nearest free tile of their reach. */
  const NPC_LAND = new Map();
  function npcClaims(b, t) {
    if (!landClaim) return;
    for (const H of all().filter(x => x.npc)) {
      const id = `${H.p},${H.q},${H.site}`, mine = NPC_LAND.get(id) ?? { tiles: 0, last: -1 };
      if ((b + H.site) % 2 !== 0 || mine.tiles >= 12) continue;
      let best = null;
      for (const pv of provinces.values()) {
        const d = hexDistance(pv.p, pv.q, H.p, H.q);
        if (d > TERRITORY_V1.range || (best && d > best.d)) continue;
        const fs = territoryFor(pv), keep = keepTileOf(pv), sites = new Set(pv.sites.slice(0, pv.siteCount));
        const castle = castleTiles.get(key(pv.p, pv.q)) ?? [], tile = fs.owners.findIndex((o, i) => o === 255 && i !== keep && !sites.has(i) && !castle.includes(i));
        if (tile >= 0 && (!best || d < best.d)) best = { pv, fs, tile, d };
      }
      if (!best) continue;
      R.settleTiered(H, Math.floor(t));
      const ore = H.stores[R.RES.Ore];
      const r = judgeTileClaim({ tile: best.tile, keepTile: keepTileOf(best.pv), owner: 'nobody', nearest: { home: best.d }, owned: mine.tiles, claimsThisTurn: mine.last === b ? 1 : 0, upkeepUnpaid: false, balance: Math.max(0, Math.floor(ore.value / 1000)) });
      if (!r.ok) continue;
      ore.value -= r.cost * 1000;
      best.fs.owners[best.tile] = H.faction; best.fs.since[best.tile] = Math.min(b, best.fs.bell);
      NPC_LAND.set(id, { tiles: mine.tiles + 1, last: b });
    }
  }
  /** Once a turn: the land's upkeep from the first village's food (settle_upkeep), then the unpaid land's decay. */
  function settleLand(b, t) {
    if (!landUpkeep || !ME || LAND.paidTo === null) return;
    settleLandUpkeep(b, t);
    if (LAND.unpaidSince !== null && b - LAND.unpaidSince >= TERRITORY_V1.decayAfterBells && LAND.lastDecayBell < b && LAND.tiles.size) {
      // the farthest tile returns (farthest province first, then the farthest tile from the village)
      const home = TILE_OFFSETS[ME.tile], far = x => x.distance * 100 + (x.p === ME.p && x.q === ME.q ? hexDistance(TILE_OFFSETS[x.tile].q, TILE_OFFSETS[x.tile].r, home.q, home.r) : 0);
      const [k, x] = [...LAND.tiles.entries()].sort((a, c) => far(c[1]) - far(a[1]))[0];
      const pv = provinces.get(key(x.p, x.q)), fs = territoryFor(pv);
      if (fs.owners[x.tile] === ME.faction) { fs.owners[x.tile] = 255; fs.since[x.tile] = b; }
      LAND.tiles.delete(k); LAND.released++; LAND.lastDecayBell = b;
    }
    if (!LAND.tiles.size) { LAND.unpaidSince = null; }
  }
  /** The viewer's territory player summary (frontier-abi territory_player, 320 B 'PSFXWTU1') and the herald's JSON of it. */
  function landSummary(citizen) {
    const address = territoryPlayerAddress(A.season, PROGRAM, citizen);
    const base = { v: 1, experimental: true, readOnly: true, verification: 'captured-unverified', completeness: 'captured', season: String(SEASON_ID), program: PROGRAM, seasonAddress: A.season, citizen, address };
    if (!ME || citizen !== viewer.citizen || LAND.claimed === 0) return { ...base, player: null };
    const b = new Uint8Array(320), v = new DataView(b.buffer), tag = BigInt(citizenTagOf(citizen)), excess = landExcess();
    b.set([...'PSFXWTU1'].map(c => c.charCodeAt(0))); b[18] = 1; b[19] = LAND.unpaidSince === null ? 0 : 1;
    v.setBigUint64(84, tag, true); v.setUint32(92, LAND.tiles.size, true); v.setBigUint64(96, BigInt(excess), true); v.setBigInt64(104, BigInt(LAND.paidTo ?? 0), true);
    v.setBigUint64(112, BigInt(LAND.remainder), true); v.setUint32(120, LAND.unpaidSince ?? 0xffffffff, true); v.setUint32(124, LAND.lastClaimBell, true); b[129] = ME.faction;
    v.setUint32(132, LAND.lastDecayBell, true); v.setUint32(136, LAND.released, true); v.setUint32(140, LAND.claimed, true);
    for (const x of LAND.tiles.values()) { const i = Math.min(63, x.distance); v.setUint16(176 + 2 * i, v.getUint16(176 + 2 * i, true) + 1, true); }
    return { ...base, player: { slot: String(slotNow()), archiveSequence: String(st.log.length), rule: 1, citizenTag: tag.toString(), faction: ME.faction, tiles: LAND.tiles.size, excessSum: String(excess),
      upkeepMilliPerHour: String(landRate()), paidTo: String(LAND.paidTo ?? 0), remainder: String(LAND.remainder), unpaid: LAND.unpaidSince !== null, unpaidSince: LAND.unpaidSince,
      decayAfterBells: TERRITORY_V1.decayAfterBells, nextClaimCost: String(claimCostV1(LAND.tiles.size)), bytes_b64: toBase64(b),
      // (small-start: the tiles themselves — the page's sight of its own land; JSON only, not in the account's bytes)
      ...(SMALL ? { ownTiles: [...LAND.tiles.values()].map(x => `${x.p},${x.q},${x.tile}`).sort() } : {}) } };
  }
  const st = {
    log: [], slots: new Map(), closed: new Map(), reports: new Map(), clashes: new Map(),
    next: { anchor: 0, transit: 0, resolve: 0, npc: 0 }, sent: new Map(), tracks: 0, slotSeq: 0,
    quota: QUOTA ? { left: 38, day: bellOf(START) / R.BELLS_PER_DAY | 0 } : null, npc: [], npcLog: [],
  };
  const held = new Map();
  for (let d = 0; d <= 2; d++) for (const r of decodeOverview(W.overview(d)).provinces) held.set(key(r.p, r.q), r.sites.map((s, i) => (s === 1 ? r.owners[i] : null)));
  const SHIELD_OLD = bellFrom(GENESIS_TS + 1_300 + R.shieldSecs(0));   // the villages of the fixture were founded early on day 0
  for (let d = 0; d <= 2; d++) for (const { p, q } of ringProvinces(d)) {
    const g = K.call('generate_province', { ring_seed: RINGS[d].seed, p, q }).value;
    const terrain = Uint8Array.from(g.terrain.terrain);
    let rough = 0n;
    terrain.forEach((x, i) => { if (x === 2 || x === 3) rough |= 1n << BigInt(i); });
    const home = p === HOME.p && q === HOME.q;
    const pv = { p, q, ring: d, wedge: wedgeOf(p, q) ?? 0xff, region: regionOf(p, q), resolvedNext: BELL + 1, openedBell: 3, relations: 0n, lastDigest: '00'.repeat(32), rosterEpoch: 4, eventSeq: 9,
      terrain, resource: Uint8Array.from(g.terrain.resource, x => (x === null ? 0 : x + 1)), sites: [...g.terrain.sites], siteCount: g.terrain.siteCount, passableMask: g.passableMask, roughMask: rough, roadMask: 0n, exploredMask: 0n,
      siteMirror: Array.from({ length: 12 }, () => mirror()), entries: Array.from({ length: R.STORAGE }, () => entry()),
      resolveSummary: { bell: 0, engagements: 0, arrivals: 0, destroyed: 0, bounced: 0, resolver: new Uint8Array(8) }, camp: { tile: 0, state: 0, troops: 0, nextCheckDay: 1, gen: 0 } };
    (held.get(key(p, q)) ?? []).forEach((f, s) => { if (f !== null && f < 6 && s < pv.siteCount) pv.siteMirror[s] = mirror({ state: 1, faction: f, order: 1, tier: 1, garrison: home ? 120_000 : 90_000, shieldUntilBell: SHIELD_OLD }); });
    // the camp: the home province's is the fixture's; every other province of ring 2 has the one it was opened with (camp.rs: `initial`)
    if (home) pv.camp = { tile: CAMP_TILE, state: 1, troops: 250, nextCheckDay: 1, gen: 1 };
    else if (d >= 2) { const c = initialCamp(pv, RINGS[d].seed); if (c) pv.camp = { tile: c.tile, state: 1, troops: c.troops, nextCheckDay: 1, gen: 1 }; }
    provinces.set(key(p, q), pv);
    provinceAt.set(A.of('Province', { p, q }), pv);
  }
  const passable = (pv, tile) => tile >= 0 && tile < 61 && ((pv.passableMask >> BigInt(tile)) & 1n) === 1n;
  // (water-rules, owner Q-TW-1 (b) r0ze 2026-12-09 00:44: the demo-only water rules of fplots.mjs WATER_RULES — off by default,
  //  the walletless demo's boot turns them on; `water: {farm, …}` overrides numbers for a measurement. Off: nothing runs)
  const WATER = water ? Object.freeze({ ...PL.WATER_RULES, ...(typeof water === 'object' ? water : {}) }) : null;
  const terrainAt = (p, q, tile) => { const x = provinces.get(key(p, q)); return x && tile >= 0 && tile < 61 ? x.terrain[tile] : null; };
  /** (W2) A village's fish `{lakes, food}` (food an hour), or null when the water rules are off. */
  const fishOf = H => (WATER ? PL.villageFish({ p: H.p, q: H.q, tile: H.tile }, terrainAt, WATER) : null);
  /** (W2) The fish rides on the village's food production from its founding (the stores' rates follow). */
  function addFish(k, H) {
    const f = fishOf(H);
    if (!f?.food) return;
    k.production[R.RES.Food] += f.food * MILLI;
    k.stores[R.RES.Food].rate = k.production[R.RES.Food] - Math.max(0, k.upkeep?.[R.RES.Food] ?? 0);
  }
  const siteOfTile = (pv, tile) => { const k = pv.sites.indexOf(tile); return k >= 0 && k < pv.siteCount ? k : -1; };
  /** `camp::place(…, initial = true)` (camp.rs:83-123): the camp a province of ring ≥ 2 is opened with. */
  function initialCamp(pv, ringSeed) {
    const id = new Uint8Array(13);
    id.set(le32(pv.p), 0); id.set(le32(pv.q), 4); id[12] = 1;
    const cands = [];
    for (let t = 1; t < 61; t++) if (((pv.passableMask >> BigInt(t)) & 1n) === 1n && !pv.sites.slice(0, pv.siteCount).includes(t)) cands.push(t);
    if (!cands.length) return null;
    const s = hexBytes(ringSeed);
    return { tile: cands[R.below(R.rand(s, 'frontier/camp/tile', id), cands.length)], troops: 100 + R.below(R.rand(s, 'frontier/camp/troops', id), 301) };
  }
  // ------------------------------------------------------------------ the demo's NPC camps (`camps`, the walletless demo; democamps.mjs)
  // (off by default: every other caller's world is what it was. The camps are the program's own Camp records — the clash,
  //  the camp mask and the Works are untouched —; the demo places them, scales and regrows them, and pays loot)
  const CAMPS = camps && nations ? createCamps(typeof camps === 'object' ? camps : {}) : null;
  function createCamps(over) {
    const rules = Object.freeze({ ...DC.DEMO_CAMPS, ...over });
    const list = new Map();
    for (const pv of provinces.values()) {
      // every province: the day's check never comes (the kernel skips it too: Camp.NEXT_CHECK_DAY), so the demo's rule alone places camps
      const tile = rules.rings.includes(pv.ring) ? DC.campTile(pv, TILE_OFFSETS, rules) : -1;
      if (tile < 0) { pv.camp = { tile: pv.camp.tile, state: 0, troops: 0, nextCheckDay: DC.NEVER, gen: pv.camp.gen }; continue; }
      const troops = DC.campTroops(null, 0, rules);
      pv.camp = { tile, state: 1, troops, nextCheckDay: DC.NEVER, gen: pv.camp.gen + 1 };
      list.set(key(pv.p, pv.q), { p: pv.p, q: pv.q, ring: pv.ring, tile, comebacks: 0, clearedBell: null, backAt: null, spawnedBell: null, troops, cleared: 0 });
    }
    return { rules, list, posted: null, log: [] };
  }
  /** At the start of a province's resolve: the first after the player's village scales every camp by its distance; a cleared camp comes back. */
  function campsBefore(pv, b, t) {
    if (!CAMPS) return;
    if (ME && CAMPS.posted === null) {
      CAMPS.posted = b;
      for (const c of CAMPS.list.values()) {
        const x = provinces.get(key(c.p, c.q));
        if (x.camp.state !== 1) continue;
        c.troops = x.camp.troops = DC.campTroops(hexDistance(c.p, c.q, ME.p, ME.q), 0, CAMPS.rules);
        x.rosterEpoch++;
      }
      CAMPS.log.push({ bell: b, kind: 'scaled', home: [ME.p, ME.q] });
    }
    const c = CAMPS.list.get(key(pv.p, pv.q));
    if (!c || pv.camp.state === 1 || c.backAt === null || b < c.backAt) return;
    // (on its own tile, once nobody stands there and no arrival of this bell or a later one is bound for it)
    const bound = [...st.slots.values()].flat().some(s => s.p === pv.p && s.q === pv.q && s.bell >= b && s.tile === c.tile);
    if (bound || pv.entries.some(e => e.state !== ES.FREE && e.tile === c.tile)) return;
    c.comebacks++;
    c.troops = DC.campTroops(ME ? hexDistance(c.p, c.q, ME.p, ME.q) : null, c.comebacks, CAMPS.rules);
    pv.camp = { tile: c.tile, state: 1, troops: c.troops, nextCheckDay: DC.NEVER, gen: pv.camp.gen + 1 };
    c.backAt = null; c.spawnedBell = b;
    pv.rosterEpoch++;
    emit(43, bellOf(t), { p: pv.p, q: pv.q, tile: c.tile, troops: c.troops, day: Math.floor(b / R.BELLS_PER_DAY) });
    CAMPS.log.push({ bell: b, kind: 'back', p: pv.p, q: pv.q, tile: c.tile, troops: c.troops, comeback: c.comebacks });
  }
  /** After a resolve that cleared a camp: the loot into the winner's village (the camp mask's winner, the one the Works go to), and the report says it. */
  function campsAfter(pv, b, t, ap, ci, before) {
    if (!CAMPS || !ap.campCleared) return;
    const c = CAMPS.list.get(key(pv.p, pv.q));
    if (!c) return;
    c.clearedBell = b; c.cleared++;
    c.backAt = CAMPS.rules.regrowBells > 0 ? b + CAMPS.rules.regrowBells : null;
    const pos = DC.maskWinner(ap.campMask), rec = pos >= 0 ? ci.arrivals[pos] : null, H = rec ? holdingOfHost(BigInt(rec.hostId)) : null;
    const want = DC.lootOf(before.troops, CAMPS.rules), got = { food: 0, ore: 0, gold: 0 };
    if (H) R.settleTiered(H, Math.floor(t));
    if (H) for (const [k, r] of Object.entries(DC.LOOT_RES)) {
      const s = H.stores[r];
      const room = Math.max(0, s.cap - s.value);
      got[k] = Math.floor(Math.min(want[k] * MILLI, room) / MILLI);
      s.value += got[k] * MILLI;
    }
    const rec2 = { v: 1, p: pv.p, q: pv.q, tile: before.tile, bell: b, defenders: before.troops, winner: H ? { nation: H.faction, viewer: H === ME, troops: Math.floor(rec.troops / MILLI), survivors: Math.floor(rec.troopsAfter / MILLI) } : null, loot: got, full: want, backAt: c.backAt };
    CAMPS.log.push({ kind: 'cleared', ...rec2 });
    const rep = st.reports.get(`${pv.p},${pv.q},${b}`);
    if (rep) rep.demoCamp = rec2;
  }
  /** What the season record says of the camps (`sample.camps`: the page says a camp's loot from it). */
  const campsSample = () => ({ v: 1, kind: 'bandit-camps', lootMilli: { ...CAMPS.rules.lootMilli }, regrowBells: CAMPS.rules.regrowBells, regrowBps: CAMPS.rules.regrowBps });
  /** The camps as the world record and the tests read them. */
  const campsRecord = () => ({ v: 1, rules: { ...CAMPS.rules }, posted: CAMPS.posted,
    camps: [...CAMPS.list.values()].map(c => { const x = provinces.get(key(c.p, c.q)).camp; return { p: c.p, q: c.q, ring: c.ring, tile: c.tile, up: x.state === 1, troops: x.state === 1 ? x.troops : 0, loot: x.state === 1 ? DC.lootOf(x.troops, CAMPS.rules) : null, cleared: c.cleared, comebacks: c.comebacks, backAt: c.backAt }; }) });
  const encodeProvince = pv => W.encode('Province', { ...pv, nEntries: pv.entries.filter(e => e.state !== ES.FREE).length, nSitesUsed: pv.siteMirror.filter(m => m.state === 1).length });

  // ------------------------------------------------------------------ the log (PS2 records, as the herald pages them)
  const BASE_SEQ = 800;
  const emit = (kind, bell, fields) => { st.log.push({ seq: BASE_SEQ + st.log.length, slot: slotNow(), kind, bell, fields, body: null }); };
  const slotNow = () => LATEST_SLOT + 1 + Math.floor(Math.max(0, now() - START) * 2.5);

  // ------------------------------------------------------------------ the villages
  /** A village of the world: the rules-side holding (rules.mjs) with what the Holding account and its owner's Citizen keep beside it. */
  function village({ p, q, site, faction, tier = 1, npc = false, k, state = 2, ticketBell = 3, finalTs = GENESIS_TS + 20_000, reserve = [0, 0, 0, 0, 0, 0, 0, 0], hostSeq = 1, garrison = 0, citizen }) {
    const pv = provinces.get(key(p, q)), tile = pv.sites[site];
    const H = { p, q, site, gen: 0, tile, faction, state, npc, ticketBell, finalTs, reserve: [...reserve], hostSeq, transit: [null, null, null, null], explore: null, escrow: 0n, poolOwed: 0n, plans: [],
      ...k, tier: k.tier, citizen: { tag: npc ? rosterTag(p, q, site) : VIEWER_TAG, flags: 1 | (state === 2 ? 4 : 8), exploresFloorLeft: 3, works: 0, explores: 0, arrivals: 0, bucketMilli: SEASON.bucketBurst * 1000, bucketT: 0, lastActionTs: 0, ...citizen } };
    H.shieldUntil = H.foundedTs + R.shieldSecs(H.foundedDay);
    pv.siteMirror[site] = mirror({ state: 1, faction, order: 1, tier, garrison, shieldUntilBell: bellFrom(H.shieldUntil) });
    holdings.set(`${p},${q},${site}`, H);
    return H;
  }
  const holdingOfHost = id => { const h = hostParts(id); return h ? holdings.get(`${h.p},${h.q},${h.site}`) ?? null : null; };
  const oldTown = (extra = {}) => { const k = R.foundHolding(GENESIS_TS + 1_300, 0); k.tier = 1; k.production = R.baseProduction(1); k.stores.forEach((s, r) => { s.cap = R.STORAGE_CAP[1]; s.rate = k.production[r]; s.t0 = START; }); k.lastOwnerAction = START; return { ...k, ...extra }; };
  const put = (pv, e) => { const i = pv.entries.findIndex(x => x.state === ES.FREE); pv.entries[i] = entry(e); return i; };
  const home = provinces.get(key(HOME.p, HOME.q));

  let ME = null;   // the viewer's village
  if (stage === 'holding') {
    // a town with a farm built and a woodcutter under way, as the still fixture shows it
    const k = oldTown();
    k.production[R.RES.Food] += R.BUILDINGS[0].perHour * MILLI;
    const amounts = stores ?? [1_200, 800, 650, 300, 0, 120, 40, 0];
    k.stores.forEach((s, r) => { s.value = amounts[r] * MILLI; s.rate = k.production[r]; s.t0 = START - 1_800; });
    k.lastOwnerAction = START - 1_800;
    k.queue[0] = { doneAt: T1 + LIVE.BUILT_AFTER, kind: QK.PRODUCTION, arg: R.RES.Wood, delta: R.BUILDINGS[1].perHour * MILLI };
    ME = village({ ...HOME, faction: 0, tier: 1, k, reserve: [...W.HOLDING_RESERVE], hostSeq: 10, garrison: 300_000 });
    put(home, { id: HOSTS.free, faction: 0, unit: 0, tile: HOME.tile, state: ES.ROSTER, troops: 600_000, staminaValue: 110, staminaBell: BELL, dealtBps: 10_000, readyBell: 30, fromBell: 30 });
    put(home, { id: HOSTS.scout, faction: 0, unit: 6, tile: HOME.tile, state: ES.ROSTER, troops: 100_000, staminaValue: 120, staminaBell: BELL, dealtBps: 10_000, readyBell: 30, fromBell: 30 });
    // the march that reached the camp last turn: departed and settled at its origin, sealed on this device (world.mjs
    // `liveBook`), revealed by it when its arrival turn began; the turn's clash is still to be resolved
    const m = W.liveMarch();
    ME.transit[1] = { ...FREE_TRANSIT, state: TS.SETTLED, unit: 0, faction: 0, originTile: HOME.tile, originP: HOME.p, originQ: HOME.q, hostId: HOSTS.marching, departBell: LIVE.MARCH_DEPART, arriveBell: LIVE.MARCH_ARRIVE,
      departTs: bs(LIVE.MARCH_DEPART) + 300, depMass: 400_000, marchStamina: R.DEPART_STAMINA, dealtBps: R.dealtBps(0, true), troopsAfter: 400_000, staminaAfter: R.STAMINA_CAP - R.DEPART_STAMINA, readyBellOff: 0,
      sealRoot: toHex(m.sealRoot), tip: TIP_MIN, flags: TF.FEE | TF.BOND };
    ME.citizen.arrivals = 1;
    slotPut({ p: HOME.p, q: HOME.q, bell: LIVE.MARCH_ARRIVE, faction: 0, i: 0, unit: 0, stance: 1, tile: CAMP_TILE, retreatBps: 0, hostId: HOSTS.marching, citizenTag: VIEWER_TAG, depMass: 400_000, dealtBps: R.dealtBps(0, true, 1) });
  } else if (stage === 'provisional') {
    // a hamlet founded when its ticket's seed came out, with the starter kit; final 600 s after that round (contract §5.1)
    const founded = seedAt(BELL) + 5, k = R.foundHolding(founded, 0);
    if (stores) k.stores.forEach((s, r) => { s.value = stores[r] * MILLI; });
    ME = village({ ...HOME, faction: 0, tier: 0, k, state: 1, ticketBell: BELL, finalTs: seedAt(BELL) + 600, hostSeq: 0 });
  }
  // the base of the log: the ring, the province, the viewer's own records (as the still fixture's log has them)
  emit(4, 3, { d: 2, t_open: GENESIS_TS + 1_800 });
  emit(6, 3, { p: HOME.p, q: HOME.q, ring: 2, wedge: wedgeOf(HOME.p, HOME.q), region: regionOf(HOME.p, HOME.q), site_count: 12, camp_tile: CAMP_TILE, camp_troops: 250 });
  if (stage !== 'none') emit(10, 4, {});
  if (stage === 'holding') {
    emit(14, 5, { p: HOME.p, q: HOME.q, site: HOME.site, outcome: 0 });
    emit(16, 29, { p: HOME.p, q: HOME.q, site: HOME.site, final_ts: GENESIS_TS + 20_000 });
    emit(43, 30, { p: HOME.p, q: HOME.q, tile: CAMP_TILE, troops: 250, day: 0 });
    emit(30, LIVE.MARCH_DEPART, { host_id: HOSTS.marching, origin_p: HOME.p, origin_q: HOME.q, origin_tile: HOME.tile, depart_bell: LIVE.MARCH_DEPART, arrive_bell: LIVE.MARCH_ARRIVE, dep_mass: 400_000, march_stamina: R.DEPART_STAMINA, tip: TIP_MIN, seal_root: W.liveMarch().sealRoot });
    emit(21, LIVE.TURN - 1, { p: HOME.p, q: HOME.q, site: HOME.site, item: 1, done_at: T1 + LIVE.BUILT_AFTER });
    emit(31, LIVE.MARCH_ARRIVE, { p: HOME.p, q: HOME.q, arrive: LIVE.MARCH_ARRIVE, faction: 0, i: 0, host_id: HOSTS.marching, tile: CAMP_TILE, stance: 1, retreat: 0 });
  } else {
    emit(43, 30, { p: HOME.p, q: HOME.q, tile: CAMP_TILE, troops: 250, day: 0 });
    if (stage === 'provisional') emit(14, LIVE.TURN, { p: HOME.p, q: HOME.q, site: HOME.site, outcome: 0, final_ts: ME.finalTs, ticket_bell: BELL });
  }

  // ------------------------------------------------------------------ the neighbours (other nations; seeded, deterministic)
  if (neighbours) {
    const lot = [
      { p: HOME.p, q: HOME.q, site: 7, hosts: [[3, 0, 300], [4, 0, 200]] },      // Cinder, in the viewer's own province
      { p: 1, q: 1, site: 2, hosts: [[1, 2, 200]] },                            // the next province inward
      { p: 2, q: -2, site: 1, hosts: [[1, 0, 400]] },                           // two provinces along the ring
    ];
    // (walletless demo, `nations`: a village for each of the other three nations as well, so all six are on the map;
    //  off by default — every other caller's world is what it was)
    if (nations) lot.push(
      { p: 2, q: -1, site: 0, hosts: [[1, 0, 300]] },                            // Aster, the province next door
      { p: 0, q: -1, site: 3, hosts: [[1, 2, 250]] },                            // Dunmar, ring 1
      { p: -1, q: 0, site: 0, hosts: [[1, 0, 350]] },                            // Borealis, ring 1
    );
    lot.forEach((n, ni) => {
      const pv = provinces.get(key(n.p, n.q)), f = pv.siteMirror[n.site].faction;
      if (pv.siteMirror[n.site].state !== 1 || !(f < 6)) return;
      const H = village({ p: n.p, q: n.q, site: n.site, faction: f, tier: 1, npc: true, k: oldTown(), hostSeq: 9, garrison: pv.siteMirror[n.site].garrison });
      addFish(H, H);
      n.hosts.forEach(([seq, unit, troops], hi) => {
        const id = hostId({ p: n.p, q: n.q, site: n.site, gen: 0, seq });
        put(pv, { id, faction: f, unit, tile: H.tile, state: ES.ROSTER, troops: troops * MILLI, staminaValue: R.STAMINA_CAP, staminaBell: BELL, dealtBps: R.dealtBps(f, false), readyBell: 30, fromBell: 30 });
        // when it first marches: the second host of the village next door is on its way from the start
        st.npc.push({ id, H, out: true, at: LIVE.TURN + (ni === 0 && hi === 1 ? -1 : 2 + 2 * ni + pick(3, 'npc', ni, hi)) });
      });
    });
  }

  // ------------------------------------------------------------------ the travelers (`travelers`, the walletless demo; travelers.mjs)
  // (off by default: every other caller's world is what it was. A traveler is no host: it is in no roster, so it never
  //  meets, blocks or is attacked by a march. Where it is is a function of the turn; the world keeps only the trades)
  const TRAVEL = travelers ? createTravel() : null;
  function createTravel() {
    const list = TV.planTravelers({ passable: (p, q, t) => { const pv = provinces.get(key(p, q)); return !!pv && passable(pv, t); }, villages: [...holdings.values()].filter(H => H.npc).map(H => ({ p: H.p, q: H.q, tile: H.tile })) });
    return { list, used: new Map(), log: [] };
  }
  const travelHome = () => (ME && ME.state === 2 ? { p: ME.p, q: ME.q } : null);
  /** What the page's travelers read (GET /h/demo/travelers): every traveler where it is this turn, its visit, rates and lots left. */
  function travelRecord() {
    const t = now(), b = bellOf(t), home = travelHome();
    return { v: 1, kind: 'demo-travelers', rules: { ...TV.TRAVELERS_V1 }, turn: b, into: Math.max(0, Math.min(1, (t - bs(b)) / 600)), turnSecs, home,
      travelers: TRAVEL.list.map(x => { const v = home ? TV.visitAt(x.loop, x.offset, b, home) : null; return TV.travelerView(x, b, home, v === null ? 0 : TRAVEL.used.get(`${x.id}:${v}`) ?? 0, seed); }) };
  }
  /** A trade with a traveler (POST /gw/f/sample/trade `{traveler, side: 'buy'|'sell', lots}`): food ↔ ore at the visit's rates, within its limit. */
  function travelTrade(body, t) {
    const b = bellOf(t), x = TRAVEL.list.find(y => y.id === body?.traveler), home = travelHome();
    const no = code => ({ ok: false, code, turn: b });
    if (!home) return no(ME ? 'NotFinal' : 'NoVillage');
    if (!x) return no('BadData');
    const visit = TV.visitAt(x.loop, x.offset, b, home);
    if (visit === null) return no('Away');
    if (landUpkeep && LAND.paidTo !== null) settleLandUpkeep(b, t);
    R.settleTiered(ME, Math.floor(t));
    const food = ME.stores[R.RES.Food], ore = ME.stores[R.RES.Ore];
    const k = `${x.id}:${visit}`, used = TRAVEL.used.get(k) ?? 0, rates = TV.ratesOf(x, visit, seed);
    const r = TV.judgeTrade({ side: body?.side, lots: body?.lots ?? 1, used, food: Math.floor(food.value / MILLI), ore: Math.floor(ore.value / MILLI), cap: Math.floor(Math.min(food.cap, ore.cap) / MILLI), rates });
    if (!r.ok) return { ...r, turn: b, used, left: TV.TRAVELERS_V1.lotsPerVisit - used };
    food.value += r.food * MILLI; ore.value += r.ore * MILLI;
    TRAVEL.used.set(k, used + (body.lots ?? 1));
    TRAVEL.log.push({ bell: b, traveler: x.id, visit, side: body.side, lots: body.lots ?? 1, food: r.food, ore: r.ore });
    return { ok: true, traveler: x.id, side: body.side, food: r.food, ore: r.ore, rates, used: used + (body.lots ?? 1), left: TV.TRAVELERS_V1.lotsPerVisit - used - (body.lots ?? 1), turn: b,
      stores: { food: Math.floor(food.value / MILLI), ore: Math.floor(ore.value / MILLI) } };
  }

  // ------------------------------------------------------------------ the single-player goal (`goal`, the walletless demo; demogoal.mjs)
  // (off by default: every other caller's world is what it was. Needs `nations` and `territory`: one AI village per
  //  nation stands its castle's guard, and a castle's holder is its tile's arrival-control owner)
  const GOAL = goal && nations && territory ? createGoal(typeof goal === 'object' ? goal : {}) : null;
  /**
   * (lane6-routs, playtest problem 11) The marches that were not let in where they arrived. The program routs such a march
   * (no arrival slot in a resolved turn: half its troops and all its stamina are gone); nobody fought, so there is no
   * battle report, and the page never said a word. `barred`: host → the last refusal of its reveal; `log`: what became of
   * each. The player's own are in the goal record (`routs`). Display only: who is routed is as it was.
   */
  const ROUTS = GOAL ? { barred: new Map(), log: [] } : null;
  /** (lane6-castle) What became of the hosts that stood where a battle was fought (demodefence.mjs stoodOf); the player's nation's are in the goal record (`stood`). Display only. */
  const STOOD = GOAL ? [] : null;
  // Online matches: every person has a village. The set is the same on every browser. Who the page calls "you" is only ME.
  let humans = new Set();
  const homes = new Map();
  const aiNation = n => (humans.size ? !humans.has(n) : n !== GOAL.player);
  const focusNation = () => (humans.size ? [...humans].sort((a, b) => a - b)[0] : GOAL.player);
  // (room-guest-drop, D-verify-pr780-3) A world rule must not read which nation THIS page calls "you" (ME): in a room every
  // browser has another ME, and a rule that walks from ME's village or counts only ME's road plays another war on each
  // browser (seed 7, people 0/1/2: the marker was posted somewhere else on Borealis's page, and at T50 Ember took
  // Borealis's castle there only — the guests' digest differed three times running and they reloaded). `personHome(H)`:
  // H is a person's village (the viewer's, or in a room any person's); `ruleHome()`: the village a solo rule measured
  // from — the viewer's in a solo war, the first person's (focusNation) in a room, the same on every browser.
  const personHome = H => H === ME || (!!H && homes.get(H.faction) === H);
  const ruleHome = () => (humans.size ? homes.get(focusNation()) ?? null : ME);
  function createGoal(over) {
    const rules = Object.freeze({ ...G.DEMO_GOAL, ...over });
    const castles = [];
    for (let n = 0; n < G.NATIONS; n++) {
      const pv = ringProvinces(1).map(({ p, q }) => provinces.get(key(p, q))).find(x => x.wedge === n);
      const tile = pv ? G.castleTile(pv, TILE_OFFSETS) : -1;
      const H = [...holdings.values()].find(X => X.npc && X.faction === n);
      if (!pv || tile < 0 || !H) continue;
      // the castle's guard: a host of the nation's AI village standing on it from the start (the tile is its nation's)
      const id = hostId({ p: H.p, q: H.q, site: H.site, gen: 0, seq: 30 });
      put(pv, { id, faction: n, unit: 0, tile, state: ES.ROSTER, troops: rules.guardTroops * MILLI, staminaValue: R.STAMINA_CAP, staminaBell: BELL, dealtBps: R.dealtBps(n, false), readyBell: 30, fromBell: 30 });
      castles.push({ nation: n, p: pv.p, q: pv.q, tile, guard: String(id) });
      castleTiles.set(key(pv.p, pv.q), [...(castleTiles.get(key(pv.p, pv.q)) ?? []), tile]);
    }
    return { rules, castles, posted: null, player: null, result: null, wave: -1, log: [], hostSeq: new Map(), waveIds: new Set() };
  }
  // (item ㉑ science, demoscience.mjs: a second win path beside the castles — off unless `science` (the demo turns it on);
  //  needs the goal. `SCI.reach`: the earliest learn bell of a need-th tech and the nations whose need-th tech came then
  //  — Q-VP436-1 (b))
  const SCI = GOAL && science ? Object.assign(S.createScience(typeof science === 'object' ? { ...S.DEMO_SCIENCE, ...science } : S.DEMO_SCIENCE), { reach: null }) : null;
  /** Research starts with the round (the player's first village): every village's stored science is cut to 0 (the real
   *  Q-RS-3 (b) cut), and an AI nation that favours science gets its extra Libraries (demowin.mjs NATION_PATHS). */
  function scienceStart(b, t) {
    SCI.start = b;
    for (const H of all()) {
      R.settleTiered(H, Math.floor(t));
      const s = H.stores[R.RES.Science];
      s.value = 0; s.frac = 0;
      const libs = H.npc && aiNation(H.faction) && WP.favours(H.faction, 'science') ? WP.NATION_PATHS[H.faction].libraries ?? 0 : 0;
      // (`plots`, slice 2 Q-BLD-8: the Libraries stand on the village's best tiles, with the same bonus as the player's)
      if (libs > 0 && plots) npcGrant(H, npcPlotBuild(H, 5, libs, t));
      else if (libs > 0) { H.production[R.RES.Science] += libs * R.BUILDINGS[5].perHour * MILLI; s.rate = H.production[R.RES.Science] - Math.max(0, H.upkeep[R.RES.Science]); }
      // (judge-lines Round 3, owner Q-JL-5 (b): the war may set the AI science nations' own pace — `science.aiSciencePerHour`,
      //  whole science an hour more for an AI that favours science; unset (the classic demo, the war before): nothing)
      if (libs > 0 && Number.isInteger(SCI.rules.aiSciencePerHour) && SCI.rules.aiSciencePerHour > 0) npcGrant(H, { [R.RES.Science]: SCI.rules.aiSciencePerHour * MILLI });
    }
    SCI.log.push({ bell: b, kind: 'start', player: GOAL.player });
  }
  /** (slice 2) Add a granted production `{res: milli}` to a settled village, and its stores' rates. */
  function npcGrant(H, add) {
    for (const [r, m] of Object.entries(add)) {
      H.production[r] += m;
      H.stores[r].rate = H.production[r] - Math.max(0, H.upkeep[r]);
    }
  }
  const scienceOf = (H, t) => { R.settleTiered(H, Math.floor(t)); return Math.max(0, Math.floor(H.stores[R.RES.Science].value / MILLI)); };
  /** The AI nations that favour science contribute every turn (the npc step; not the player's own nation's village). */
  function scienceStep(b, t) {
    if (!SCI || SCI.start === null || GOAL.result) return;
    S.settle(SCI, b);
    for (const H of all().filter(X => X.npc && aiNation(X.faction) && WP.favours(X.faction, 'science')).sort((a, c) => a.faction - c.faction)) {
      if (b - GOAL.posted < warDelay(H.faction)) continue;
      const d = S.aiPledgeOf(SCI, H.faction, scienceOf(H, t), b);
      if (!d) continue;
      const r = S.pledge(SCI, { nation: H.faction, tech: d.tech, amount: d.amount, science: scienceOf(H, t), bell: b });
      if (r.ok) H.stores[R.RES.Science].value -= r.accepted * MILLI;
    }
  }
  /** The player's contribution (POST /gw/f/sample/research `{tech, amount}`): the village's whole science to one tech. */
  function sciencePledge(body, t) {
    const no = code => ({ ok: false, code });
    if (!SCI) return no('BadData');
    if (!ME) return no('NoVillage');
    if (ME.state !== 2) return no('NotFinal');
    const b = bellOf(t), tech = Number(body?.tech), amount = Number(body?.amount);
    R.touchHolding(ME, Math.floor(t));
    const science = Math.max(0, Math.floor(ME.stores[R.RES.Science].value / MILLI));
    const r = S.pledge(SCI, { nation: ME.faction, tech, amount: Number.isInteger(amount) ? amount : NaN, science, bell: b });
    if (!r.ok) return { ...r, science, turn: b };
    ME.stores[R.RES.Science].value -= r.accepted * MILLI;
    return { ...r, tech, science: science - r.accepted, turn: b };
  }

  // (item ㉑ economy, demoeconomy.mjs: the great work, a third win path — off unless `economy` (the demo turns it on);
  //  needs the goal. One site a nation, in the province of its flag castle; materials come only by caravan)
  // (econ-escort, owner Q-EL-1/2: the player's caravans travel escorted — E.PLAYER_LEVERS, escort:200 — unless `economy`
  //  names its own `levers` (goal-playtest --levers, the page's ?econ-lever=; `none` = off))
  const ECO = GOAL && economy ? createEcon({ ...E.DEMO_ECONOMY, levers: E.PLAYER_LEVERS, ...(typeof economy === 'object' ? economy : {}) }) : null;
  function createEcon(rules) {
    const sites = [];
    for (const c of GOAL.castles) {
      const pv = provinces.get(key(c.p, c.q)), co = TILE_OFFSETS[c.tile];
      // the site: a free passable tile of the castle's province at least 3 tiles from the castle and more than 3 from any
      // other nation's village, nearest the province's centre (else the free tile farthest from those villages)
      const rivals = [...holdings.values()].filter(H => H.faction !== c.nation).map(H => tileHex(H.p, H.q, H.tile));
      const gap = x => { const h = tileHex(pv.p, pv.q, x); return Math.min(99, ...rivals.map(v => hexDistance(v.q, v.r, h.q, h.r))); };
      const free = [...Array(61).keys()].filter(x => passable(pv, x) && siteOfTile(pv, x) < 0 && x !== c.tile && !(pv.camp.state === 1 && pv.camp.tile === x)
        && hexDistance(TILE_OFFSETS[x].q, TILE_OFFSETS[x].r, co.q, co.r) >= 3)
        .sort((a, b) => (gap(a) > 3 ? 0 : 1) - (gap(b) > 3 ? 0 : 1) || (gap(a) > 3 ? 0 : gap(b) - gap(a)) || hexDistance(TILE_OFFSETS[a].q, TILE_OFFSETS[a].r, 0, 0) - hexDistance(TILE_OFFSETS[b].q, TILE_OFFSETS[b].r, 0, 0) || a - b);
      if (free.length) sites.push({ nation: c.nation, p: pv.p, q: pv.q, tile: free[0], hex: tileHex(pv.p, pv.q, free[0]) });
    }
    const open = TV.passableSet((p, q, t) => { const pv = provinces.get(key(p, q)); return !!pv && passable(pv, t); });
    return Object.assign(E.createEconomy(rules, sites), { reach: null, open, roads: new Map(), ambushSeq: 0, marched: new Map(), budget: new Map(), opening: null });
  }
  /** The standing hosts of the world (not on the march): `[{hex, nation, troops, host}]` — who raids or escorts a caravan. */
  function econHosts() {
    const list = [];
    for (const pv of provinces.values()) for (const e of pv.entries) {
      if (e.state !== ES.ROSTER || e.troops <= 0) continue;
      const H = holdingOfHost(BigInt(e.id));
      if (H && inTransit(H, e.id)) continue;
      list.push({ hex: tileHex(pv.p, pv.q, e.tile), nation: e.faction, troops: Math.floor(e.troops / MILLI), host: String(e.id) });
    }
    return list;
  }
  /**
   * A village's road to its nation's site: the shortest passable path that keeps out of the reach of every OTHER nation's
   * village and flag castle (their standing guards), else the shortest passable path. Fixed for the game and public — every
   * caravan of the village walks it, so a host standing on it is a blockade (Q-ECO-3). Cached; null when unreachable.
   */
  function econRoad(H) {
    const id = `${H.p},${H.q},${H.site}`;
    if (ECO.roads.has(id)) return ECO.roads.get(id);
    const site = ECO.sites.find(s => s.nation === H.faction), from = tileHex(H.p, H.q, H.tile);
    let path = null;
    if (site) {
      const open = new Set(ECO.open); open.add(`${from.q},${from.r}`);
      const keep = [...all().filter(X => X.faction !== H.faction).map(X => tileHex(X.p, X.q, X.tile)), ...GOAL.castles.filter(c => c.nation !== H.faction).map(c => tileHex(c.p, c.q, c.tile))];
      const safe = new Set([...open].filter(k => { const [q, r] = k.split(',').map(Number); return !keep.some(h => hexDistance(h.q, h.r, q, r) <= ECO.rules.reach); }));
      safe.add(`${from.q},${from.r}`); safe.add(`${site.hex.q},${site.hex.r}`);
      path = E.pathOn(safe, from, site.hex) ?? E.pathOn(open, from, site.hex);
    }
    ECO.roads.set(id, path);
    return path;
  }
  /** The rival hosts standing within reach of a road: `[{hex, nation, troops, host}]` (the blockade). */
  // (econ-levers `escort`: nothing blocks the player's road — its caravans cannot be taken)
  const econBlock = (H, road, hosts) => !road ? [] : hosts.filter(h => h.nation !== H.faction && h.troops >= ECO.rules.raidMinTroops && !((H === ME || humans.has(H.faction)) && E.escorted(ECO, H.faction, h.troops)) && road.some(x => hexDistance(h.hex.q, h.hex.r, x.q, x.r) <= ECO.rules.reach));
  const econStores = (H, t) => { R.settleTiered(H, Math.floor(t)); return E.MATERIALS.map(m => Math.max(0, Math.floor(H.stores[m.res].value / MILLI))); };
  const econTake = (H, cargo) => E.MATERIALS.forEach((m, i) => { H.stores[m.res].value -= cargo[i] * MILLI; });
  /** The great works start with the round: an AI nation that favours economy gets its extra Quarries (demowin.mjs NATION_PATHS). */
  function econStart(b, t) {
    ECO.start = b;
    // (econ-levers, Q-FRWP-1 (b): the player-only levers, when the world has any, apply to the player's nation from now)
    if (ECO.levers) ECO.levers.player = GOAL.player;
    for (const H of all()) {
      if (!(H.npc && aiNation(H.faction) && WP.favours(H.faction, 'economy'))) continue;
      R.settleTiered(H, Math.floor(t));
      const k = WP.NATION_PATHS[H.faction].quarries ?? ECO.rules.quarries ?? 0, s = H.stores[R.RES.Stone];
      // (`plots`, slice 2 Q-BLD-8: the Quarries stand on the village's best tiles, with the same bonus as the player's)
      if (k > 0 && plots) npcGrant(H, npcPlotBuild(H, 2, k, t));
      else if (k > 0) { H.production[R.RES.Stone] += k * R.BUILDINGS[2].perHour * MILLI; s.rate = H.production[R.RES.Stone] - Math.max(0, H.upkeep[R.RES.Stone]); }
      // (its budget for the work: the stock it has now, then `aiShareBps` of every turn's production — econStep;
      //  recs-lp41-43, owner Q-LP43-1 (a): at most the stock it had when the page's load turn ended (econOpen) — as
      //  science is cut to 0 here — so a player who reads the nations sheet for N turns gives no rival a head start;
      //  loop-play43 / paths-balance-2 §E: 11 picker turns brought Fjordal's work 101 → 88 turns after the village)
      const open = ECO.opening?.get(H.faction);
      ECO.budget.set(H.faction, econStores(H, t).map((k, i) => (open ? Math.min(k, open[i]) : k)));
    }
    ECO.log.push({ bell: b, kind: 'start', player: GOAL.player });
  }
  /**
   * (recs-lp41-43, owner Q-LP43-1 (a)) The economy AIs' stock at the end of the page's load turn (the first npc step after
   * turn LIVE.TURN, while no village has started the round): what econStart lets them spend at most. A village placed in
   * the load turn finds no record, so its game is as before.
   */
  function econOpen(b, t) {
    if (!ECO || ECO.start !== null || ECO.opening || b <= LIVE.TURN) return;
    ECO.opening = new Map(all().filter(H => H.npc && WP.favours(H.faction, 'economy')).map(H => [H.faction, econStores(H, t)]));
  }
  /** The npc step: the economy AIs send caravans (or, with their road blocked, march to clear it); once the player's work is `raidFrom` done, a rival ambushes its road. */
  function econStep(b, t) {
    if (!ECO || ECO.start === null || GOAL.result) return;
    const hosts = econHosts();
    for (const H of all().filter(X => X.npc && aiNation(X.faction) && WP.favours(X.faction, 'economy')).sort((a, c) => a.faction - c.faction)) {
      if (b - GOAL.posted < warDelay(H.faction)) continue;
      const path = econRoad(H);
      if (!path) continue;
      const block = econBlock(H, path, hosts);
      if (block.length) {
        // (a blockade: no caravan walks into it; every `raidEvery` turns a host marches on the strongest blocker)
        const x = [...block].sort((p, q) => q.troops - p.troops)[0], at = locate(x.hex.q, x.hex.r);
        econMarch(H, `clear:${H.faction}`, { p: at.p, q: at.q, tile: at.idx }, Math.max(ECO.rules.raidTroops, Math.ceil(x.troops * 1.5)), b, t, 'clear');
        continue;
      }
      const budget = ECO.budget.get(H.faction) ?? E.MATERIALS.map(() => 0);
      E.MATERIALS.forEach((m, i) => { budget[i] += (H.stores[m.res].rate * 600 * ECO.rules.aiShareBps) / (3_600 * MILLI * 10_000); });
      ECO.budget.set(H.faction, budget);
      const stores = econStores(H, t).map((k, i) => Math.min(k, Math.floor(budget[i]))), lack = E.lackOf(ECO, H.faction);
      const load = E.loadOf(ECO.rules, lack, stores), n = load.reduce((x, y) => x + y, 0), left = lack.reduce((x, y) => x + y, 0);
      if (!n || (n < ECO.rules.aiMinLoad && n < left)) continue;
      const r = E.send(ECO, { nation: H.faction, from: { p: H.p, q: H.q, tile: H.tile }, path, stores, bell: b });
      if (r.ok) { MC?.roadCosts(r.caravan); econTake(H, r.cargo); r.cargo.forEach((k, i) => { budget[i] -= k; }); }
    }
    const ambush = (who, nation) => {
      if (!who || E.shareOf(ECO, nation) < ECO.rules.raidFrom) return;
      const road = econRoad(who);
      if (!(road && road.length >= 3 && !econBlock(who, road, hosts).length)) return;
      const mid = road[Math.floor(road.length / 2)], at = locate(mid.q, mid.r);
      const d = X => { const h = tileHex(X.p, X.q, X.tile); return hexDistance(h.q, h.r, mid.q, mid.r); };
      const H = all().filter(X => X.npc && aiNation(X.faction)).sort((a, c) => d(a) - d(c) || a.faction - c.faction)[0];
      if (H) econMarch(H, humans.size ? `ambush:${nation}` : 'ambush', { p: at.p, q: at.q, tile: at.idx }, ECO.rules.raidTroops, b, t, 'ambush');
    };
    if (humans.size) { for (const n of [...humans].sort((a, c) => a - c)) ambush(homes.get(n), n); }
    else ambush(ME, GOAL.player);
  }
  /** One host of an AI village marched on `dest` (an ambush of the player's road, or clearing a blockade), at most once every `raidEvery` turns per `slot`. */
  function econMarch(H, slot, dest, troops, b, t, kind) {
    const last = ECO.marched.get(slot);
    if (last !== undefined && b - last < ECO.rules.raidEvery) return;
    if (!provinces.get(key(dest.p, dest.q))) return;
    ECO.marched.set(slot, b);
    const pv = provinces.get(key(H.p, H.q)), roster = pv.entries.filter(e => e.state === ES.ROSTER || e.state === ES.MUSTER_PENDING);
    if (roster.length >= R.PROVINCE_HOST_CAP || roster.filter(e => e.faction === H.faction).length >= R.FACTION_RESIDENT_CAP || !pv.entries.some(e => e.state === ES.FREE) || !H.transit.some(x => !x)) {
      ECO.log.push({ bell: b, kind, nation: H.faction, dest, ok: false, code: 'Full' }); return;
    }
    const id = hostId({ p: H.p, q: H.q, site: H.site, gen: 0, seq: 300 + ECO.ambushSeq++ });
    const i = put(pv, { id, faction: H.faction, unit: 0, tile: H.tile, state: ES.ROSTER, troops: troops * MILLI, staminaValue: R.STAMINA_CAP, staminaBell: b, dealtBps: R.dealtBps(H.faction, false), readyBell: b, fromBell: b });
    pv.rosterEpoch++;
    const r = scriptMarch(H, id, pv, pv.entries[i], dest, b, t);
    ECO.log.push({ bell: b, kind, nation: H.faction, dest, troops, ok: r.ok, code: r.code ?? null, arrive: r.arrive ?? null });
  }
  /** The judgement after the bell's resolve: the caravans walk, are raided (loot to the raider's village) or deliver. */
  function econJudge(b, t) {
    const list = econHosts();
    const r = E.step(ECO, b, E.nearFrom(list));
    MC?.delivered(r.delivered, b);
    for (const x of r.taken) {
      const H = x.host ? holdingOfHost(BigInt(x.host)) : null;
      if (!H) continue;
      R.settleTiered(H, Math.floor(t));
      const loot = E.lootOf(ECO.rules, x.caravan.cargo), store = (res, k) => { const s = H.stores[res]; s.value = Math.min(Math.max(s.value, s.cap), s.value + k * MILLI); };
      // (the War, demowar.mjs `lootAs`: food for the raider's village; nothing of it goes into an AI's great work either)
      if (ECO.rules.lootAs === 'food') store(R.RES.Food, loot.reduce((a, k) => a + k, 0));
      else {
        E.MATERIALS.forEach((m, i) => store(m.res, loot[i]));
        if (ECO.budget.has(H.faction) && H.npc) loot.forEach((k, i) => { ECO.budget.get(H.faction)[i] += k; });
      }
      // (the log says whether the raider was the player's own host — not an AI village of the player's nation)
      const rec = ECO.log.findLast(y => y.kind === 'taken' && y.caravan === x.caravan.id);
      if (rec) rec.mine = H === ME;
    }
    const now = E.reachedOf(ECO);
    if (!ECO.reach && now.length) ECO.reach = { bell: b, nations: now.map(x => x.nation) };
    MC?.done(r.done, b);
  }
  /** The player's caravan (POST /gw/f/sample/caravan `{}`): the village's load to its nation's site. */
  function econSend(body, t) {
    const no = code => ({ ok: false, code });
    if (!ECO) return no('BadData');
    if (!ME) return no('NoVillage');
    if (ME.state !== 2) return no('NotFinal');
    const b = bellOf(t), path = econRoad(ME);
    R.touchHolding(ME, Math.floor(t));
    const stores = E.MATERIALS.map(m => Math.max(0, Math.floor(ME.stores[m.res].value / MILLI)));
    const r = E.send(ECO, { nation: ME.faction, from: { p: ME.p, q: ME.q, tile: ME.tile }, path, stores, bell: b });
    if (!r.ok) return { ...r, turn: b };
    MC?.roadCosts(r.caravan);
    econTake(ME, r.cargo);
    return { ok: true, caravan: r.caravan.id, cargo: r.cargo, arrive: r.caravan.arrive, turn: b };
  }
  /** Every nation's road: where a host stands to raid (or guard) it — its middle tile — and how long it is (the player's own also its `path`, for the page's drawing: path-economy). */
  const econRoads = (hosts = econHosts(), b = null) => all().filter(H => H.npc ? aiNation(H.faction) : personHome(H)).map(H => { const r = econRoad(H); if (!r || r.length < 3) return null; const m = r[Math.floor(r.length / 2)], l = locate(m.q, m.r); return { nation: H.faction, own: H === ME, mid: { p: l.p, q: l.q, tile: l.idx }, length: r.length, turns: E.walkTurns(E.rulesFor(ECO, H.faction), r.length), blocked: econBlock(H, r, hosts).map(h => ({ nation: h.nation, troops: h.troops, ...(() => { const a = locate(h.hex.q, h.hex.r); return { p: a.p, q: a.q, tile: a.idx }; })() })), ...(H === ME && b !== null ? { risk: econRisk(H, r, hosts, b) } : {}), ...(H === ME ? { path: r.map(h => ({ q: h.q, r: h.r })) } : {}) }; }).filter(Boolean);
  /**
   * (recs-lp41-43, owner Q-LP41-3 (a): "risky" before a caravan goes — display only, no rule) The rival hosts that can
   * reach the player's road: an ambush march on its way to it (econMarch 'ambush', with its arrival turn), and the
   * standing rival hosts of `raidMinTroops` or more within `RISK_TILES` of it that do not block it yet.
   */
  const RISK_TILES = 3;
  function econRisk(H, road, hosts, b) {
    const out = ECO.log.filter(x => x.kind === 'ambush' && x.ok && Number.isInteger(x.arrive) && x.arrive >= b).map(x => ({ nation: x.nation, troops: x.troops, arrive: x.arrive })).filter(x => !E.escorted(ECO, H.faction, x.troops));
    const near = h => road.some(x => hexDistance(h.hex.q, h.hex.r, x.q, x.r) <= RISK_TILES), on = h => road.some(x => hexDistance(h.hex.q, h.hex.r, x.q, x.r) <= ECO.rules.reach);
    for (const h of hosts) if (h.nation !== H.faction && h.troops >= ECO.rules.raidMinTroops && !E.escorted(ECO, H.faction, h.troops) && near(h) && !on(h)) out.push({ nation: h.nation, troops: h.troops, arrive: null });
    return out;
  }

  // ------------------------------------------------------------------ (item ㉑ exploration, demoexplore.mjs: the unexplored marker)
  // (a fourth win path — off unless `exploration` (the demo turns it on); needs the goal. ONE marker, posted with the
  //  round at the rim, out of every village's sight; a nation's expedition that holds it `holdBells` turns founds it)
  const EXP = GOAL && exploration ? Object.assign(X.createExploration(typeof exploration === 'object' ? { ...X.DEMO_EXPLORATION, ...exploration } : X.DEMO_EXPLORATION),
    { hosts: new Map(), sent: new Map(), contested: null, seq: 0, legsOf: new Map() }) : null;
  /** The marker is posted with the round: the rim's empty provinces' free tiles, judged by demoexplore.mjs chooseMarker. */
  function exploreStart(b) {
    const villages = all().map(H => ({ nation: H.faction, hex: tileHex(H.p, H.q, H.tile), sight: SIGHT.village(H.tier ?? 0) }));
    // (the walk from the player's village to every tile: one search over the passable tiles)
    EXP.open ??= TV.passableSet((p, q, t) => { const pv = provinces.get(key(p, q)); return !!pv && passable(pv, t); });
    const from = ruleHome(), home = tileHex(from.p, from.q, from.tile), walk = new Map([[`${home.q},${home.r}`, 0]]), queue = [home];
    for (let i = 0; i < queue.length; i++) for (const [dq, dr] of DIRECTIONS) {
      const n = { q: queue[i].q + dq, r: queue[i].r + dr }, k = `${n.q},${n.r}`;
      if (EXP.open.has(k) && !walk.has(k)) { walk.set(k, walk.get(`${queue[i].q},${queue[i].r}`) + 1); queue.push(n); }
    }
    // (nor beside a caravan road: a host holding the marker there would be a blockade every caravan nation clears)
    const roads = ECO ? all().filter(H => H.npc || personHome(H)).flatMap(H => econRoad(H) ?? []) : [];
    const candidates = [];
    for (const { p, q } of ringProvinces(EXP.rules.ring)) {
      const pv = provinces.get(key(p, q));
      if (!pv || all().some(H => H.p === p && H.q === q) || castleTiles.has(key(p, q))) continue;
      for (let x = 0; x < 61; x++) {
        if (!passable(pv, x) || siteOfTile(pv, x) >= 0 || (pv.camp.state === 1 && pv.camp.tile === x)) continue;
        const hex = tileHex(p, q, x);
        if (roads.some(h => hexDistance(h.q, h.r, hex.q, hex.r) <= 2)) continue;
        candidates.push({ p, q, tile: x, hex, centre: hexDistance(TILE_OFFSETS[x].q, TILE_OFFSETS[x].r, 0, 0), walk: walk.get(`${hex.q},${hex.r}`) ?? null });
      }
    }
    // (the first the kernel routes one march to from the village: a march is at most MAX_PATH_STEPS)
    const m = X.rankMarkers(candidates, villages, EXP.rules).find(c => { const plan = K.call('plan_path', { start: home, dest: c.hex, unit: 0, blocked: [], seeds: RINGS }); return plan.ok && plan.value && plan.value.dirs.length <= R.MAX_PATH_STEPS; }) ?? null;
    EXP.marker = m ? { p: m.p, q: m.q, tile: m.tile, hex: m.hex } : null;
    EXP.start = b;
    EXP.log.push({ bell: b, kind: 'posted', marker: EXP.marker, spread: m?.spread ?? null, distances: m?.distances ?? null });
  }
  /** Where a nation's expedition keeps out of the way: near another nation's village or flag castle (3 tiles), beside its caravan road. */
  function exploreAvoid(faction) {
    if (faction === null) return () => false;
    const near = [...all().filter(H => H.faction !== faction).map(H => tileHex(H.p, H.q, H.tile)), ...GOAL.castles.filter(c => c.nation !== faction).map(c => tileHex(c.p, c.q, c.tile))];
    const roads = !ECO ? [] : all().filter(H => H.faction !== faction && (H.npc || personHome(H))).flatMap(H => econRoad(H) ?? []);
    return h => near.some(v => hexDistance(v.q, v.r, h.q, h.r) <= 3) || roads.some(x => hexDistance(x.q, x.r, h.q, h.r) <= ECO.rules.reach);
  }
  /** The hexes of the shortest passable walk from a tile to the marker (both ends included) that keeps out of the way, else the shortest; or null. */
  function explorePath(from, faction = null, target = EXP.marker) {
    if (!target) return null;
    // (a walk over the passable tiles, as the caravans' roads: the kernel's plan_path is one march's, at most 32 steps)
    EXP.open ??= TV.passableSet((p, q, t) => { const pv = provinces.get(key(p, q)); return !!pv && passable(pv, t); });
    const open = new Set(EXP.open); open.add(`${from.q},${from.r}`);
    const avoid = exploreAvoid(faction), m = target.hex;
    const safe = new Set([...open].filter(k => { const [q, r] = k.split(',').map(Number); return !avoid({ q, r }); }));
    safe.add(`${from.q},${from.r}`); safe.add(`${m.q},${m.r}`);
    return E.pathOn(safe, from, m) ?? E.pathOn(open, from, m);
  }
  /** A tile a march from `from` may end on toward the marker: the marker within reach, else a free tile up to `steps` along (a staging tile). */
  function exploreLeg(from, steps = R.MAX_PATH_STEPS - 4, faction = null, target = EXP.marker) {
    if (!target) return null;
    // (the marker itself when one march reaches it; path-map-changes: `target` — a find near it)
    const direct = K.call('plan_path', { start: from, dest: target.hex, unit: 0, blocked: [], seeds: RINGS });
    if (direct.ok && direct.value && direct.value.dirs.length <= Math.min(steps + 4, R.MAX_PATH_STEPS)) return { p: target.p, q: target.q, tile: target.tile, last: true, steps: direct.value.dirs.length, total: direct.value.dirs.length };
    const path = explorePath(from, faction, target);
    if (!path) return null;
    const inWay = exploreAvoid(faction), top = Math.min(path.length - 1, steps);
    // (a staging tile out of the way and at least 9 steps along, else the farthest tile a march may end on)
    for (const strict of [true, false]) for (let k = top; k > (strict ? Math.min(8, Math.floor(top / 2)) : 0); k--) {
      const h = path[k], at = locate(h.q, h.r), pv = provinces.get(key(at.p, at.q));
      if (!pv || !passable(pv, at.idx)) continue;
      if (k < path.length - 1 && (siteOfTile(pv, at.idx) >= 0 || (pv.camp.state === 1 && pv.camp.tile === at.idx) || (strict && inWay(h)))) continue;
      // (a leg is one march: the kernel's own route to it must be within MAX_PATH_STEPS, as scriptMarch and the page check)
      const plan = K.call('plan_path', { start: from, dest: h, unit: 0, blocked: [], seeds: RINGS });
      if (!plan.ok || !plan.value || plan.value.dirs.length > R.MAX_PATH_STEPS) continue;
      return { p: at.p, q: at.q, tile: at.idx, last: k === path.length - 1, steps: k, total: path.length - 1 };
    }
    return null;
  }
  /** The staging tiles from the player's village to the marker (the card's "march here" buttons): one a march. */
  function exploreLegs() {
    if (!ME || !EXP.marker) return [];
    const id = `${ME.p},${ME.q},${ME.tile}`;
    if (EXP.legsOf.has(id)) return EXP.legsOf.get(id);
    const out = [];
    let from = tileHex(ME.p, ME.q, ME.tile);
    for (let i = 0; i < 4; i++) {
      const l = exploreLeg(from, R.MAX_PATH_STEPS - 4, ME.faction);
      if (!l) break;
      out.push(l);
      if (l.last) break;
      from = tileHex(l.p, l.q, l.tile);
    }
    EXP.legsOf.set(id, out);
    return out;
  }
  /** The standing hosts on the marker tile `[{nation, troops}]` (a march's host is on no tile). */
  const exploreStanding = () => { const m = EXP.marker; return !m ? [] : econHosts().filter(h => h.hex.q === m.hex.q && h.hex.r === m.hex.r); };
  function exploreJudge(b) {
    X.judge(EXP, b, exploreStanding());
  }
  /** (the War, demowar.mjs `strong`) Whether nation `f` has strong troops anywhere: in a province, or on a march. */
  const hasStrong = f => { const strong = u => WAR.strong.units.includes(u); return [...provinces.values()].some(pv => pv.entries.some(e => (e.state === ES.ROSTER || e.state === ES.MUSTER_PENDING) && e.troops > 0 && e.faction === f && strong(e.unit))) || all().some(H => H.faction === f && H.transit.some(x => x && strong(x.unit))); };
  /** The unit of an army AI nation `n` sends against the troops standing on `at` = `{p, q, tile}`: the War's answer to a nation with strong troops, else spearmen. `friend(f)`: a nation there it would not fight. */
  function answerUnit(n, at, friend = () => false) {
    if (!WAR || !at) return 0;
    const there = (provinces.get(key(at.p, at.q))?.entries ?? []).filter(e => e.state === ES.ROSTER && e.troops > 0 && e.tile === at.tile && e.faction !== n && !friend(e.faction));
    return [...new Set(there.map(e => e.faction))].some(hasStrong) ? WAR.strong.answer : 0;
  }
  /** A new host of an AI village sent toward the marker (an expedition, or a contest of a rival's claim); it walks its legs in exploreStep. */
  function exploreSend(H, troops, b, t, kind) {
    const pv = provinces.get(key(H.p, H.q)), roster = pv.entries.filter(e => e.state === ES.ROSTER || e.state === ES.MUSTER_PENDING);
    if (roster.length >= R.PROVINCE_HOST_CAP || roster.filter(e => e.faction === H.faction).length >= R.FACTION_RESIDENT_CAP || !pv.entries.some(e => e.state === ES.FREE) || !H.transit.some(x => !x)) {
      EXP.log.push({ bell: b, kind, nation: H.faction, ok: false, code: 'Full' }); return null;
    }
    const id = hostId({ p: H.p, q: H.q, site: H.site, gen: 0, seq: 600 + EXP.seq++ });
    put(pv, { id, faction: H.faction, unit: kind === 'find' ? 0 : answerUnit(H.faction, EXP.marker), tile: H.tile, state: ES.ROSTER, troops: troops * MILLI, staminaValue: R.STAMINA_CAP, staminaBell: b, dealtBps: R.dealtBps(H.faction, false), readyBell: b, fromBell: b });
    pv.rosterEpoch++;
    EXP.hosts.set(String(id), { H, kind, troops, bell: b });
    EXP.log.push({ bell: b, kind, nation: H.faction, troops, ok: true });
    return String(id);
  }
  /** The npc step: AI expeditions set out, walk their legs, and contest a rival's claim. */
  function exploreStep(b, t) {
    if (!EXP || EXP.start === null || !EXP.marker || GOAL.result) return;
    const g = b - EXP.start;
    // the expeditions under way: a host standing anywhere but on the marker walks its next leg (stamina allowing)
    for (const [id, x] of [...EXP.hosts]) {
      const at = [...provinces.values()].find(pv => entryOf(pv, BigInt(id))), e = at && entryOf(at, BigInt(id));
      if (!e || e.state !== ES.ROSTER) { if (!e) EXP.hosts.delete(id); continue; }
      if (inTransit(x.H, e.id)) continue;
      const here = tileHex(at.p, at.q, e.tile), goal = x.dest ?? EXP.marker;
      if (here.q === goal.hex.q && here.r === goal.hex.r) continue;
      if (R.staminaAt(e.staminaValue, e.staminaBell, b) < DEPART_ST || b < e.readyBell) continue;
      // (the kernel's own route may be longer than the walk: a shorter leg when a march of this one is refused)
      for (const steps of [R.MAX_PATH_STEPS - 4, 22, 16, 10]) {
        const leg = exploreLeg(here, steps, x.H.faction, goal);
        if (!leg || scriptMarch(x.H, BigInt(id), at, e, { p: leg.p, q: leg.q, tile: leg.tile }, b, t).ok) break;
      }
    }
    const alive = n => [...EXP.hosts.values()].some(x => x.H.faction === n && !x.dest);
    // (path-map-changes: the AI explorers' parties to the finds — demomapchanges-world.mjs findParties; a party's `dest`)
    MC?.findParties(b, t, EXP);
    // the AI nations that favour exploration send an expedition from `aiFromBells`, again every `aiEvery` while they have none
    for (const H of all().filter(Y => Y.npc && aiNation(Y.faction) && WP.favours(Y.faction, 'exploration')).sort((a, c) => a.faction - c.faction)) {
      if (g < EXP.rules.aiFromBells + warDelay(H.faction) || EXP.holder === H.faction || alive(H.faction)) continue;
      const last = EXP.sent.get(H.faction);
      if (last !== undefined && b - last < EXP.rules.aiEvery) continue;
      EXP.sent.set(H.faction, b);
      exploreSend(H, EXP.rules.aiTroops, b, t, 'expedition');
    }
    // the player's claim is contested (as only the player's caravan road is ambushed — Q-ECO-6): an AI nation that
    // favours exploration (else the AI village nearest the marker) marches on it
    if ((humans.size ? humans.has(EXP.holder) : EXP.holder === GOAL.player) && X.heldOf(EXP, b) >= EXP.rules.contestFrom && (EXP.contested === null || b - EXP.contested >= EXP.rules.contestEvery)) {
      const m = EXP.marker.hex, d = Y => { const h = tileHex(Y.p, Y.q, Y.tile); return hexDistance(h.q, h.r, m.q, m.r); };
      const ais = all().filter(Y => Y.npc && aiNation(Y.faction));
      const by = ais.filter(Y => WP.favours(Y.faction, 'exploration')).sort((a, c) => d(a) - d(c) || a.faction - c.faction)[0] ?? [...ais].sort((a, c) => d(a) - d(c) || a.faction - c.faction)[0];
      if (by) {
        EXP.contested = b;
        const troops = Math.round((G.waveTroops(nextWaveNo(b), GOAL.rules) * EXP.rules.contestBps) / 10_000);
        exploreSend(by, Math.max(EXP.rules.minTroops, troops), b, t, 'contest');
      }
    }
  }
  /**
   * (recs-lp41-43, owner Q-LP43-2 (a): warn before a rival host reaches the marker — display only, no rule) The rival
   * hosts sent toward the marker (expeditions and contests, exploreSend) that are not on it yet: nation, troops, whether
   * it is on the march now (`moving`; a new host stands at its village until its first march), and the turn its march
   * arrives when the march under way ends on the marker (null between legs); and the player's own troops
   * standing on the marker (`guard`).
   */
  function exploreThreat(b) {
    const m = EXP.marker?.hex, inbound = [];
    let guard = 0;
    if (!m) return { inbound, guard };
    for (const pv of provinces.values()) for (const e of pv.entries) {
      if (e.state !== ES.ROSTER || e.troops <= 0 || e.faction !== GOAL.player) continue;
      const h = tileHex(pv.p, pv.q, e.tile);
      if (h.q === m.q && h.r === m.r && !(ME && inTransit(ME, e.id))) guard += Math.floor(e.troops / MILLI);
    }
    for (const [id, x] of EXP.hosts) {
      if (x.H.faction === GOAL.player || x.dest) continue;
      const at = [...provinces.values()].find(pv => entryOf(pv, BigInt(id))), e = at && entryOf(at, BigInt(id));
      if (!e || e.troops <= 0) continue;
      const here = tileHex(at.p, at.q, e.tile), moving = inTransit(x.H, e.id);
      if (!moving && here.q === m.q && here.r === m.r) continue;
      const plan = moving ? [...x.H.plans].reverse().find(p => String(p.host) === String(id) && p.arrive >= b) : null;
      if (plan?.arrive > lastArrival()) continue;   // (lane6: it is never there in this war)
      inbound.push({ nation: x.H.faction, troops: Math.floor(e.troops / MILLI), kind: x.kind, moving, arrive: plan && (d => d.destP === EXP.marker.p && d.destQ === EXP.marker.q && d.destTile === EXP.marker.tile)(unpack(plan.plain)) ? plan.arrive : null, host: id });
    }
    return { inbound, guard };
  }
  // ------------------------------------------------------------------ (item ㉑ diplomacy, demodiplo.mjs: the world council)
  // (a fifth win path — off unless `diplomacy` (the demo turns it on); needs the goal. The AI nations post requests,
  //  aid caravans fill them, mediators end real wars; a council every few turns elects; chosen twice in a row wins)
  const DIP = GOAL && diplomacy ? Object.assign(D.createDiplomacy(typeof diplomacy === 'object' ? { ...D.DEMO_DIPLOMACY, ...diplomacy } : D.DEMO_DIPLOMACY),
    { roads: new Map(), budget: new Map(), aided: new Map(), holders: null }) : null;
  /** The AI villages, one a nation (not the player's nation's): who posts requests, who receives aid. */
  const diploVillages = () => all().filter(H => H.npc && aiNation(H.faction)).sort((a, c) => a.faction - c.faction);
  const diploVillageOf = n => homes.get(n) ?? (n === GOAL.player ? ME : diploVillages().find(H => H.faction === n)) ?? null;
  const diploStores = (H, t) => { R.settleTiered(H, Math.floor(t)); return D.MATERIALS.map(m => Math.max(0, Math.floor(H.stores[m.res].value / MILLI))); };
  /** The council starts with the round; the AI nations that aid get their budget (the stock they have now). */
  function diploStart(b, t) {
    DIP.start = b;
    for (const H of diploVillages()) DIP.budget.set(H.faction, diploStores(H, t).map(k => Math.floor(k / 2)));
    DIP.holders = castlesNow().map(c => c.holder);
    DIP.log.push({ bell: b, kind: 'start', player: GOAL.player });
  }
  /** An aid road: the shortest passable path from one village to another's (cached; null when unreachable). */
  function diploRoad(from, to) {
    if (!from || !to) return null;
    const id = `${from.p},${from.q},${from.site}>${to.p},${to.q},${to.site}`;
    if (DIP.roads.has(id)) return DIP.roads.get(id);
    DIP.open ??= TV.passableSet((p, q, t) => { const pv = provinces.get(key(p, q)); return !!pv && passable(pv, t); });
    const a = tileHex(from.p, from.q, from.tile), z = tileHex(to.p, to.q, to.tile), open = new Set(DIP.open);
    open.add(`${a.q},${a.r}`); open.add(`${z.q},${z.r}`);
    const path = E.pathOn(open, a, z);
    DIP.roads.set(id, path);
    return path;
  }
  /** The clash's losses, nation to nation (after a resolve): on each tile, a nation's loss goes to the other nations engaged there, by their strength. */
  function diploClash(b, residents, arrivals, fighters) {
    const of = (f, arrival) => fighters.find(x => x.arrival === arrival && same(x.id, f.id));
    const list = [...residents.map(f => [f, of(f, false)]), ...arrivals.map(f => [f, of(f, true)])].filter(([f, fr]) => fr && fr.engaged && f.faction < D.NATIONS)
      .map(([f, fr]) => ({ tile: f.tile, nation: f.faction, before: f.troops / MILLI, lost: Math.max(0, (f.troops - (fr.fate.kind === 'Destroyed' ? 0 : fr.troops)) / MILLI) }));
    for (const tile of new Set(list.map(x => x.tile))) {
      const here = list.filter(x => x.tile === tile), by = new Map();
      for (const x of here) { const y = by.get(x.nation) ?? { before: 0, lost: 0 }; y.before += x.before; y.lost += x.lost; by.set(x.nation, y); }
      for (const [v, y] of by) {
        const foes = [...by].filter(([n]) => n !== v), all = foes.reduce((a, [, z]) => a + z.before, 0);
        if (!y.lost || !all) continue;
        for (const [n, z] of foes) D.recordLoss(DIP, b, n, v, (y.lost * z.before) / all);
      }
    }
  }
  /** The AI's choice of a request to aid: the open request of another nation that likes the sender least (it courts the
   *  votes it lacks), then the oldest. The castle leader CONTESTS: only the requests of nations that would vote for the player now. */
  function diploPick(n, b) {
    const contest = n === G.leaderOf(focusNation()) && !WP.favours(n, 'diplomacy');
    return DIP.requests.filter(r => r.state === 'open' && r.nation !== n && aiNation(r.nation) && D.lackOf(DIP, r) > 0 && (!contest || diploVoteOf(r.nation, b) === focusNation()))
      .sort((a, c) => D.opinionOf(DIP, a.nation, n, b) - D.opinionOf(DIP, c.nation, n, b) || a.id - c.id)[0] ?? null;
  }
  /** An AI nation's aid caravan from its budget (the budget grows `aiShareBps` of its production a turn). */
  function diploAiAid(H, b, t) {
    const r = diploPick(H.faction, b);
    if (!r) return;
    const stores = diploStores(H, t), budget = DIP.budget.get(H.faction) ?? D.MATERIALS.map(() => 0);
    const r2 = D.sendAid(DIP, { from: H.faction, request: r.id, path: diploRoad(H, diploVillageOf(r.nation)), stores: stores.map((k, i) => Math.min(k, Math.floor(budget[i]))), bell: b });
    if (r2.ok) { H.stores[D.MATERIALS[r2.mat].res].value -= r2.units * MILLI; budget[r2.mat] -= r2.units; }
  }
  /** The npc step: requests are posted; the nation that favours diplomacy aids every `aiAidEvery` turns, the castle leader every `rivalAidEvery`. */
  function diploStep(b, t) {
    if (!DIP || DIP.start === null || GOAL.result) return;
    D.postRequests(DIP, b, diploVillages().map(H => H.faction));
    const leader = G.leaderOf(focusNation());
    for (const H of diploVillages()) {
      const budget = DIP.budget.get(H.faction) ?? D.MATERIALS.map(() => 0);
      D.MATERIALS.forEach((m, i) => { budget[i] += (Math.max(0, H.stores[m.res].rate) * 600 * DIP.rules.aiShareBps) / (3_600 * MILLI * 10_000); });
      DIP.budget.set(H.faction, budget);
      const every = WP.favours(H.faction, 'diplomacy') ? DIP.rules.aiAidEvery : H.faction === leader ? DIP.rules.rivalAidEvery : null;
      if (every === null || (b - DIP.start) % every !== every - 1 || (every === DIP.rules.aiAidEvery && b - DIP.start < DIP.rules.aiFromBells + warDelay(H.faction))) continue;
      diploAiAid(H, b, t);
    }
  }
  /** Whether an AI nation takes a mediation of its war with `foe` (design §4 D): unless it favours territory and is winning that war. */
  function diploAccepts(n, foe, b) {
    if (!aiNation(n) || !WP.favours(n, 'territory')) return true;
    const w = D.warsOf(DIP, b).find(x => (x.a === n && x.b === foe) || (x.b === n && x.a === foe));
    return !w || (w.a === n ? w.lostA : w.lostB) >= (w.a === n ? w.lostB : w.lostA);
  }
  /** An AI nation's vote now: from its opinions; the castle leader (the player's rival) never names the player (Q-VDIP-1 b, `rivalShunsPlayer`). */
  // (solo-war-p3: in war, a persona in the coalition against the nation near a win does not name it — pactworld vote)
  const diploVoteOf = (n, b, v = D.aiVoteOf(DIP, n, b, { shun: DIP.rules.rivalShunsPlayer && n === G.leaderOf(focusNation()) ? focusNation() : null })) => (PACT ? PACT.vote(n, v) : v);
  /** Every nation's vote if the council met now (the AI's from its opinions; the player's from its pledge). */
  function diploVotes(b) {
    const out = {};
    for (let n = 0; n < D.NATIONS; n++) out[n] = !aiNation(n) ? (DIP.pledges.get(n)?.vote ?? null) : diploVoteOf(n, b);
    return out;
  }
  /** What the AI nations spend at a session: the one that favours diplomacy buys votes for itself once it has one; the castle leader counters whoever is nearest to being elected. */
  function diploSpend(b, votes) {
    const spend = {};
    const spenders = humans.size ? [...humans].sort((a, c) => a - c) : [GOAL.player];
    for (const n of spenders) {
      const p = DIP.pledges.get(n);
      if (p && (p.buy || Object.keys(p.counter).length)) spend[n] = { buy: p.buy, counter: { ...p.counter } };
    }
    const { base } = D.tally(DIP, votes);
    Object.assign(spend, diploBuys(base));
    const c = diploCounter(base, spend);
    if (c) spend[c.by] = { buy: 0, counter: { [c.against]: c.k } };
    return spend;
  }
  /** The votes the AI nations that favour diplomacy buy for themselves (once one votes for them), as the votes stand (`base`). */
  function diploBuys(base) {
    const out = {};
    for (const H of diploVillages()) {
      const n = H.faction;
      if (WP.favours(n, 'diplomacy') && base[n] >= 1 && diploCan(n)) out[n] = { buy: diploCan(n), counter: {} };
    }
    return out;
  }
  /** The votes nation n's favour pays for at one council: at most `maxSpend`, `favourPerVote` each (demodiplo.mjs session's check). */
  const diploCan = n => Math.min(DIP.rules.maxSpend, Math.floor(DIP.favour[n] / DIP.rules.favourPerVote));
  /**
   * The castle leader's counter-votes as the votes stand (`base`: D.tally's; `spend`: what the AI nations that favour
   * diplomacy buy for themselves, diploSpend's loop) → `{by, against, k}` or null. diploSpend spends exactly this at a
   * council; (fix-lp62, owner Q-LP62-1 (b)) the page's race line says it "now" — "3 votes (3 needed; Cinder can vote 2 against)".
   */
  function diploCounter(base, spend) {
    const R0 = DIP.rules, leader = G.leaderOf(focusNation());
    if (leader === focusNation() || humans.has(leader) || !diploCan(leader) || spend[leader]) return null;
    // (the threat: the nation chosen last time, else the one with the most votes now, if it is near the need)
    const streak = DIP.streak && DIP.streak.nation !== leader ? DIP.streak.nation : null;
    const top = base.map((k, n) => ({ k, n })).filter(x => x.n !== leader && x.k >= R0.needVotes - 1).sort((a, c) => c.k - a.k || a.n - c.n)[0]?.n ?? null;
    const threat = streak ?? top;
    return threat === null ? null : { by: leader, against: threat, k: diploCan(leader) };
  }
  /** (fix-lp62) diploCounter for the votes `votes`, the AI nations' buys as diploSpend makes them (the player's pledge never stops the leader: it is never the player). */
  function diploCounterNow(votes) {
    const { base } = D.tally(DIP, votes);
    return diploCounter(base, diploBuys(base));
  }
  /** After the bell's resolve: castles taken (opinion), aid delivered (into the recipient's village), truces settled, the council's session. */
  function diploJudge(b, t) {
    const now = castlesNow().map(c => c.holder);
    (DIP.holders ?? now).forEach((h, i) => { const x = now[i]; if (x !== h && D.NATIONS > x && D.NATIONS > h) D.recordCastle(DIP, b, x, h); });
    DIP.holders = now;
    for (const { caravan: c } of D.deliver(DIP, b)) {
      const H = diploVillageOf(c.to);
      if (!H) continue;
      R.settleTiered(H, Math.floor(t));
      const s = H.stores[D.MATERIALS[c.mat].res];
      s.value = Math.min(Math.max(s.value, s.cap), s.value + c.units * MILLI);
    }
    D.settleTruces(DIP, b);
    if (D.isSession(DIP, b) && !DIP.reach) { D.recheckFavour(DIP, b); const votes = diploVotes(b); D.session(DIP, b, votes, diploSpend(b, votes)); }
  }
  /** The player's aid (POST /gw/f/sample/aid `{request}`): the village's load of the requested material to the requesting nation's village. */
  // (Q-TG34-1 (a), owner 12-04: once ANY result is in — the council's or another path's — the three council routes answer
  //  `Done`, as after an election (demodiplo.mjs st.reach). Before, a pledge and an aid were taken after a castle win and
  //  the caravan never arrived: the world stops judging the council with the result. Nothing leaves the village.)
  const diploOver = t => (GOAL?.result ? { ok: false, code: 'Done', turn: bellOf(t) } : null);
  function diploAid(body, t) {
    const over = diploOver(t); if (over) return over;
    if (!ME) return { ok: false, code: 'NoVillage' };
    if (ME.state !== 2) return { ok: false, code: 'NotFinal' };
    const b = bellOf(t), r = DIP.requests.find(x => x.id === body?.request);
    R.touchHolding(ME, Math.floor(t));
    const stores = D.MATERIALS.map(m => Math.max(0, Math.floor(ME.stores[m.res].value / MILLI)));
    const x = D.sendAid(DIP, { from: ME.faction, request: body?.request, path: r ? diploRoad(ME, diploVillageOf(r.nation)) : null, stores, bell: b });
    if (!x.ok) return { ...x, turn: b };
    ME.stores[D.MATERIALS[x.mat].res].value -= x.units * MILLI;
    return { ok: true, caravan: x.caravan.id, to: x.caravan.to, mat: x.mat, units: x.units, arrive: x.caravan.arrive, turn: b };
  }
  /** The player's mediation (POST /gw/f/sample/mediate `{a, b}`). */
  function diploMediate(body, t) {
    const over = diploOver(t); if (over) return over;
    if (!ME) return { ok: false, code: 'NoVillage' };
    const b = bellOf(t), a = body?.a, c = body?.b;
    const r = D.mediate(DIP, { by: ME.faction, a, b: c, bell: b, accepts: n => diploAccepts(n, n === a ? c : a, b) });
    return r.ok ? { ok: true, a: r.truce.a, b: r.truce.b, end: r.truce.end, turn: b } : { ...r, turn: b };
  }
  /** The player's council pledge (POST /gw/f/sample/council `{vote?, buy?, counter?}`): kept for the next session. */
  function diploPledge(body, t) {
    const over = diploOver(t); if (over) return over;
    if (!ME) return { ok: false, code: 'NoVillage' };
    const b = bellOf(t), r = D.pledge(DIP, ME.faction, { vote: body?.vote, buy: body?.buy, counter: body?.counter });
    return r.ok ? { ...r, next: D.nextSession(DIP, b), turn: b } : { ...r, turn: b };
  }
  /** The card's diplomacy record: the pure record, the AI nations' leanings now, the player's aid roads (turns a request). */
  function diploRecord(b) {
    const votes = DIP.start === null ? {} : diploVotes(b);
    const rec = D.recordOf(DIP, GOAL.player, b, { votes, acceptsOf: (n, foe) => diploAccepts(n, foe, b) });
    // (fix-lp62, owner Q-LP62-1 (b)) the castle leader's counter-votes if the council met now (diploCounter: what diploSpend spends)
    rec.counter = DIP.start === null || DIP.reach ? null : diploCounterNow(votes);
    const mine = ME ? R.settledCopy(ME, Math.floor(now())).stores : null;
    rec.village = mine ? D.MATERIALS.map(m => Math.max(0, Math.floor(mine[m.res].value / MILLI))) : null;
    if (ME) for (const r of rec.requests) { const p = diploRoad(ME, diploVillageOf(r.nation)); r.turns = p ? D.walkTurns(DIP.rules, p.length) : null; }
    for (const c of rec.caravans) { const l = locate(c.at.q, c.at.r); c.at = { p: l.p, q: l.q, tile: l.idx }; }
    return rec;
  }
  // ------------------------------------------------------------------ (path-map-changes: each path's lasting map change)
  // (off unless `mapChanges` = `{attach, rules?}` — screens/demomapchanges-world.mjs attachMapChanges, its own bundle that
  //  the page loads beside the kernel — ON by default since pmc-enable, off with ?mapchanges=0; needs the goal.)
  const MC = GOAL && typeof mapChanges?.attach === 'function' ? mapChanges.attach({
    rules: WAR ? { ruinCache: WAR.ruinCache, ...(mapChanges.rules ?? {}) } : mapChanges.rules, GOAL, SCI, ECO, EXP, DIP, plots, MILLI, RES: R.RES, LIBRARY: PL.LIBRARY, plotDoneAt: PL.plotDoneAt, NATIONS: D.NATIONS,
    all: () => all(), me: () => ME, homeOf: n => homes.get(n) ?? null, aiNation: n => aiNation(n), bellOf: t => bellOf(t), settleHolding: (H, t) => R.settleTiered(H, t), econHosts: () => econHosts(),
    tileOf: (q, r) => { const at = locate(q, r), pv = at && provinces.get(key(at.p, at.q)); return !pv ? null : { p: at.p, q: at.q, tile: at.idx, passable: passable(pv, at.idx), free: siteOfTile(pv, at.idx) < 0 && !(pv.camp.state === 1 && pv.camp.tile === at.idx) && !(castleTiles.get(key(at.p, at.q)) ?? []).includes(at.idx) }; },
    diploRoad: (a, c) => diploRoad(diploVillageOf(a), diploVillageOf(c)), warsOf: b => D.warsOf(DIP, b),
    favours: (n, path) => WP.favours(n, path), exploreSend: (H, troops, b, t, kind) => exploreSend(H, troops, b, t, kind),
  }) : null;
  /** The castles as the judge reads them now: `[{nation, p, q, tile, holder, since}]`. */
  const castlesNow = () => GOAL.castles.map(c => { const fs = territoryFor(provinces.get(key(c.p, c.q))); return { ...c, holder: fs.owners[c.tile], since: fs.since[c.tile] ?? 0 }; });
  const goalProgress = b => G.progressOf({ castles: castlesNow(), bell: b, postedBell: GOAL.posted ?? b, rules: GOAL.rules });
  /** After the bell's resolve: the first achievement is the game's result (the world goes on; the result stays). */
  function goalJudge(b, t) {
    if (!GOAL || GOAL.posted === null || GOAL.result) return;
    // (item ㉑: every live path's first achievement; the earliest bell wins, paths at the same bell tie — demowin.mjs)
    const found = [];
    const terr = G.achievementOf(goalProgress(b), b);
    if (terr) found.push({ path: 'territory', ...terr });
    if (SCI && SCI.start !== null) {
      S.settle(SCI, b);
      // (Q-VP436-1 (b), owner 12-04: the judge compares learn bells — only the nations whose need-th tech came at the
      //  earliest bell win; a learn later than the judged bell b (a pledge or settle of the next turn, landed before this
      //  judgement ran) is not counted here: its own bell's judgement counts it. A true same bell ties, as the castles do.)
      // (r0ze 2026-12-29: in the War the bell that counts is the one that ended the hold after the need-th tech)
      const now = S.wonOf(SCI, castlesNow(), b), first = now.length ? Math.min(...now.map(x => x.at)) : null;
      if (!SCI.reach && now.length) SCI.reach = { bell: first, nations: now.filter(x => x.at === first).map(x => x.nation) };
      if (SCI.reach) found.push({ path: 'science', ...SCI.reach });
    }
    if (ECO && ECO.start !== null) {
      econJudge(b, t);
      if (ECO.reach) found.push({ path: 'economy', ...ECO.reach });
    }
    if (EXP && EXP.start !== null) {
      exploreJudge(b);
      if (EXP.reach) found.push({ path: 'exploration', ...EXP.reach });
    }
    if (DIP && DIP.start !== null) {
      diploJudge(b, t);
      if (DIP.reach) found.push({ path: 'diplomacy', ...DIP.reach });
    }
    MC?.judge(b, t);
    let r = WP.resultOf(WP.firstWin(found), GOAL.player);
    // (solo-war-p1) no first win by the match's last turn: the match is over on time, ranked (demowar.mjs timeoutResult)
    if (!r && WAR && DW.timeUp(b, GOAL.posted, WAR)) r = DW.timeoutResult(DW.timeoutRanks(warFacts(b), warTiles(), G.NATIONS), GOAL.player, b);
    if (r) { GOAL.result = { ...r, judgedBell: b, judgedAt: Math.floor(t) }; GOAL.log.push({ bell: b, kind: 'result', ...r }); }
  }
  // ------------------------------------------------------------------ the war mode's match (`war`, solo-war-p1; demowar.mjs)
  const WAR_ST = { guardsLeft: null };
  /** The facts of the time-up ranking at bell b, in the goal record's shape (demowar.mjs pathFracs): what the result's standings read. */
  function warFacts(b) {
    const castles = castlesNow().map(c => ({ ...c, holder: c.holder === 255 ? null : c.holder }));
    return { paths: WP.WIN_PATHS.filter(p => p.key === 'territory' || (p.key === 'science' && SCI) || (p.key === 'economy' && ECO) || (p.key === 'exploration' && EXP) || (p.key === 'diplomacy' && DIP)).map(p => p.key),
      need: G.needOf(castles.length, GOAL.rules, G.mostOwn(castles)), progress: goalProgress(b),
      ...(SCI ? { science: S.recordOf(SCI, GOAL.player, b, castles) } : {}), ...(ECO ? { economy: E.recordOf(ECO, GOAL.player, b) } : {}),
      ...(EXP ? { exploration: X.recordOf(EXP, GOAL.player, b) } : {}), ...(DIP ? { diplomacy: D.recordOf(DIP, GOAL.player, b, { votes: {}, acceptsOf: () => false }) } : {}) };
  }
  /** Every nation's territory tiles now (the time-up ranking's tie-break): the land's owners, every province. */
  function warTiles() {
    const out = new Array(G.NATIONS).fill(0);
    for (const pv of provinces.values()) for (const o of territoryFor(pv).owners) if (o >= 0 && o < G.NATIONS) out[o]++;
    return out;
  }
  // ------------------------------------------------------------------ the war's pacts (`war` + `pacts`, solo-war-p2)
  // (alliance, truce, joint attack, gift, betrayal — POST /gw/f/sample/pact; screens/pactworld.mjs attachPacts, its own
  //  bundle that the page fetches only with ?war=1 — the classic page's first load carries none of it. Off without both)
  let liveActImpl = () => ({ ok: false, code: 'NoVillage' });
  const PACT = WAR && typeof pacts === 'function' ? pacts({ WAR, GOAL, R, hostId, provinces, castleTiles, pick, put, scriptMarch: (...a) => scriptMarch(...a), inTransit: (H, id) => inTransit(H, id), all: () => all(), me: () => ME, bellOf, rec: goalRecord, announced: b => (SCI ? S.announcedOf(SCI, null, b).map(x => x.nation) : []), xs: exploreSend, answerUnit, land: territories, seats: () => humans, homeOf: n => homes.get(n) ?? null, releaseSeat: n => { humans.delete(n); }, liveAct: (n, o, t, dry = false, sh = null) => liveActImpl(n, o, t, dry, sh), shadowKernel: (H, sh, t) => shadowKernel(H, sh, t) }) : null;
  /** At T = guardsLeaveAt (the first npc step at or after it): every castle's starting guard that still stands on it disbands. */
  function warGuards(b) {
    if (!WAR || !GOAL || GOAL.posted === null || GOAL.result || WAR_ST.guardsLeft !== null || !DW.guardsGone(b, GOAL.posted, WAR)) return;
    WAR_ST.guardsLeft = b;
    for (const c of GOAL.castles) {
      const pv = provinces.get(key(c.p, c.q)), i = pv.entries.findIndex(e => e.state === ES.ROSTER && String(e.id) === c.guard && e.tile === c.tile);
      const troops = i >= 0 ? Math.floor(pv.entries[i].troops / MILLI) : 0;
      if (i >= 0) { pv.entries[i] = entry({}); pv.rosterEpoch++; }
      GOAL.log.push({ bell: b, kind: 'guard-leave', nation: c.nation, troops, ok: i >= 0 });
    }
  }
  /** The AI nations' wave at bell b (the npc step): one new host a nation, marched on the target demogoal.mjs picks. */
  // (Q-RI21-1 (d): a nation in `rules.waveDelay` marches on its own schedule, `waveDelay[n]` turns later: the undelayed
  //  pass skips it, and its own pass marches it alone — as the leader, or when it is that wave's acting nation. GOAL.wave
  //  stays the undelayed schedule's; the card's "next wave" is the leader's own (Q-RB-1 (b): cardWaveBell))
  function goalWave(b, t) {
    if (!GOAL || GOAL.posted === null || GOAL.result) return;
    // (solo-war-p1: no periodic castle waves in war — `war.waves` brings them back for a measurement only)
    if (WAR && !WAR.waves) return;
    const WD = GOAL.rules.waveDelay ?? {};
    goalWaveOf(b, t, 0, null, WD);
    for (const [n, d] of Object.entries(WD)) if (d) goalWaveOf(b, t, d, Number(n), WD);
  }
  function goalWaveOf(b, t, shift, only, WD) {
    const k = G.waveAt(b - GOAL.posted - shift, GOAL.rules);
    if (k === null) return;
    if (only === null) GOAL.wave = k;
    const castles = castlesNow(), progress = goalProgress(b), base = G.waveTroops(k, GOAL.rules);
    // who marches: the leader every wave, and `waveActing` of the other AI nations, taking turns (demogoal.mjs waveTarget)
    const leader = G.leaderOf(GOAL.player), ais = all().filter(H => H.npc && aiNation(H.faction)).sort((a, c) => a.faction - c.faction);
    const others = ais.filter(H => H.faction !== leader), acting = others.length ? Array.from({ length: Math.min(GOAL.rules.waveActing, others.length) }, (_, i) => others[(k * GOAL.rules.waveActing + i) % others.length]) : [];
    for (const H of ais.filter(X => X.faction === leader || acting.includes(X))) {
      if (only !== null ? H.faction !== only : WD[H.faction]) continue;
      const troops = H.faction === leader ? Math.min(GOAL.rules.waveCap, Math.round(base * (10_000 + GOAL.rules.leaderBonusBps) / 10_000)) : base;
      const home = tileHex(H.p, H.q, H.tile), dist = c => { const h = tileHex(c.p, c.q, c.tile); return hexDistance(h.q, h.r, home.q, home.r); };
      const strength = c => provinces.get(key(c.p, c.q)).entries.filter(e => e.state === ES.ROSTER && e.tile === c.tile && e.faction === H.faction).reduce((x, e) => x + e.troops, 0);
      const target = G.waveTarget({ castles, progress, n: H.faction, player: GOAL.player, leader, dist, strength, wave: k, rules: GOAL.rules });
      // (item ㉑ diplomacy: a truce a mediator made holds — a wave passes over the castles the truce partner holds)
      const truce = c => !!DIP && c.holder !== null && c.holder !== 255 && D.truceOn(DIP, H.faction, c.holder, b);
      const dests = target.castles.filter(c => !truce(c)).map(c => ({ p: c.p, q: c.q, tile: c.tile }));
      if (target.kind === 'raid') { const x = raidTile(home); if (x) dests.push(x); }
      if (!dests.length && target.castles.some(truce)) { GOAL.log.push({ bell: b, kind: 'wave', nation: H.faction, wave: k, target: target.kind, ok: false, code: 'Truce' }); continue; }
      if (!dests.length) { GOAL.log.push({ bell: b, kind: 'wave', nation: H.faction, wave: k, target: target.kind, ok: false, code: 'NoTarget' }); continue; }
      const pv = provinces.get(key(H.p, H.q)), roster = pv.entries.filter(e => e.state === ES.ROSTER || e.state === ES.MUSTER_PENDING);
      // a wave host left at home (no destination reached) is the next wave's: it is brought up to the wave's troops and
      // marches again (the home's host slots never fill up with idle waves — Q-DGP-1)
      const idle = pv.entries.findIndex(e => e.state === ES.ROSTER && GOAL.waveIds.has(String(e.id)) && e.tile === H.tile && !inTransit(H, e.id));
      let i = idle, id = idle >= 0 ? pv.entries[idle].id : null;
      if (idle >= 0) {
        const e = pv.entries[idle];
        if (e.troops < troops * MILLI) { e.troops = troops * MILLI; e.staminaValue = R.STAMINA_CAP; e.staminaBell = b; pv.rosterEpoch++; }
      } else {
        if (roster.length >= R.PROVINCE_HOST_CAP || roster.filter(e => e.faction === H.faction).length >= R.FACTION_RESIDENT_CAP || !pv.entries.some(e => e.state === ES.FREE) || !H.transit.some(x => !x)) {
          GOAL.log.push({ bell: b, kind: 'wave', nation: H.faction, wave: k, target: target.kind, dest: dests[0], ok: false, code: 'Full' }); continue;
        }
        const seq = 40 + (GOAL.hostSeq.get(H.faction) ?? 0);
        GOAL.hostSeq.set(H.faction, seq - 39);
        id = hostId({ p: H.p, q: H.q, site: H.site, gen: 0, seq });
        GOAL.waveIds.add(String(id));
        i = put(pv, { id, faction: H.faction, unit: 0, tile: H.tile, state: ES.ROSTER, troops: troops * MILLI, staminaValue: R.STAMINA_CAP, staminaBell: b, dealtBps: R.dealtBps(H.faction, false), readyBell: b, fromBell: b });
        pv.rosterEpoch++;
      }
      // the first destination a march reaches (a castle beyond a march's 32 steps is passed over); none: it stays home
      let r = null, dest = null;
      for (const x of dests) { dest = x; r = scriptMarch(H, id, pv, pv.entries[i], x, b, t); if (r.ok || r.code !== 'Path') break; }
      GOAL.log.push({ bell: b, kind: 'wave', nation: H.faction, wave: k, troops, target: target.kind, dest, ok: r.ok, code: r.code ?? null, arrive: r.arrive ?? null, ...(idle >= 0 ? { reused: true } : {}) });
    }
  }
  /** A raid with no castle of the player's to take: the player's land nearest the raider, else a free tile beside the player's village. */
  function raidTile(from) {
    if (!ME) return null;
    const d = x => { const h = tileHex(x.p, x.q, x.tile); return hexDistance(h.q, h.r, from.q, from.r); };
    const land = [...LAND.tiles.values()].map(x => ({ p: x.p, q: x.q, tile: x.tile })).sort((a, c) => d(a) - d(c));
    if (land.length) return land[0];
    const pv = provinces.get(key(ME.p, ME.q)), o = TILE_OFFSETS[ME.tile];
    const free = [...Array(61).keys()].filter(x => passable(pv, x) && siteOfTile(pv, x) < 0 && !(pv.camp.state === 1 && pv.camp.tile === x) && !pv.entries.some(e => e.state !== ES.FREE && e.tile === x))
      .sort((a, c) => hexDistance(TILE_OFFSETS[a].q, TILE_OFFSETS[a].r, o.q, o.r) - hexDistance(TILE_OFFSETS[c].q, TILE_OFFSETS[c].r, o.q, o.r) || a - c);
    return free.length ? { p: pv.p, q: pv.q, tile: free[0] } : null;
  }
  /** What the page's goal card reads (GET /h/demo/goal): the rules, the castles, every nation's progress, the result. */
  function goalRecord(t = now()) {   // (`t`: the war's personas read the record as of their own step's time — screens/personaworld.mjs step)
    const b = bellOf(t);
    const castles = castlesNow().map(c => ({ nation: c.nation, p: c.p, q: c.q, tile: c.tile, holder: c.holder === 255 ? null : c.holder, since: c.since }));
    // (fix-loop51, loop-play51 BREAK-1) `judgeNext`: the bell the world's next judgement will stamp (the next resolve step's
    //  goalJudge) — display only: the race line reads the turn the judge will give the player's own science learn already in
    //  this record (goalhud.mjs ownReachTurn). Who wins is not touched.
    // (fix-rwp, owner Q-RWP-4 (a)) `judgeTurn`: the dial turn that judgement runs in (its resolve step's time) — display
    //  only: the card's "Confirming… result next turn" (goalhud.mjs confirmIn). Who wins is not touched.
    // (fix-own-sci-remainder, D-verify-pr455-1) `science.villageEnd`: the player's village science at this turn's last
    //  second (be(b) − 1, the last a pledge is still stamped b; the same accrual as `village`, its cap included), to the
    //  milli (not floored: the store carries the fraction into the next turn, and a floor here read ~1 turn long in 1 of
    //  every 3 looks at 11 an hour) — display only: goalhud.mjs ownSciJudged counts what the village still makes in the rest
    //  of this turn. Who wins is not touched.
    // (fix-lp65-2, owner Q-FLP652-1 (a), inbox 2026-12-06-0730) `arriving`: a castle with a revealed arrival of a nation
    //  that does not hold it, whose turn is not resolved yet — the battle (and so the castle's next holder) comes only at
    //  that turn's resolve, two turns after it (the reveal window and the seed, resolveAt). Public as the arrival slots are
    //  (/h/province); display only: the race line shows the player's castle count without a countdown meanwhile. Who wins is
    //  not touched.
    const arriving = [];
    for (const c of castles) {
      const pv = provinces.get(key(c.p, c.q));
      if (!pv) continue;
      for (let ab = pv.resolvedNext; ab <= b; ab++) for (const s of slotsOf(c.p, c.q, ab)) if (s.tile === c.tile && s.faction !== c.holder) arriving.push({ p: c.p, q: c.q, tile: c.tile, bell: ab, nation: s.faction });
    }
    // (fix-bh7, owner Q-BH7-2 (b), r0ze 2026-12-07 18:55) `waveLeaderTroops`: the rival leader's host of the card's wave —
    //  goalWaveOf marches it at min(waveCap, base × (1 + leaderBonusBps)); the other hosts of that wave march `waveTroops`
    // (lane6-routs: the player's own marches that were not let in — the world keeps every village's —, only once there is one)
    const routs = ME ? ROUTS.log.filter(x => x.village === `${ME.p},${ME.q},${ME.site}`).slice(-ROUTS_TOLD).map(({ village, ...x }) => x) : [];
    // (lane6-castle: the nation's hosts that stood in a battle — `mine`: of this person's village, else the castle's own guard —
    //  and the AI hosts on their way to a castle it holds, as far as it may see them; both only once there are some)
    const stood = STOOD.filter(x => x.nation === GOAL.player).slice(-STOOD_TOLD).map(({ village, ...x }) => ({ ...x, mine: !!ME && village === `${ME.p},${ME.q},${ME.site}` }));
    const inbound = GOAL.posted === null || GOAL.result ? [] : castleInbound(b);
    // (lane6-stores: what the cards say the village has is the settled village — a building done since the last order counts)
    const mine = ME && (ECO || SCI) ? R.settledCopy(ME, Math.floor(t)) : null;
    return { v: 1, kind: 'demo-goal', rules: { ...GOAL.rules }, need: G.needOf(castles.length, GOAL.rules, G.mostOwn(castles)), turn: b, turnSecs, posted: GOAL.posted, player: GOAL.player, judgeNext: st.next.resolve, judgeTurn: bellOf(resolveAt(st.next.resolve)),
      castles, arriving, ...(routs.length ? { routs } : {}), ...(stood.length ? { stood } : {}), ...(inbound.length ? { inbound } : {}), progress: GOAL.posted === null ? [] : goalProgress(b).map(x => ({ nation: x.nation, held: x.held, own: x.own, captured: x.captured, capturedLong: x.capturedLong, reachAt: x.reachAt, castles: x.castles })),
      wave: GOAL.wave, nextWave: GOAL.posted === null || GOAL.result || (WAR && !WAR.waves) ? null : cardWaveBell(b), waveTroops: G.waveTroops(cardWaveNo(b), GOAL.rules), waveLeaderTroops: Math.min(GOAL.rules.waveCap, Math.round(G.waveTroops(cardWaveNo(b), GOAL.rules) * (10_000 + GOAL.rules.leaderBonusBps) / 10_000)), late: GOAL.posted !== null && G.lateWave(GOAL.rules) !== null && cardWaveNo(b) > G.lateWave(GOAL.rules), leader: GOAL.player === null ? null : G.leaderOf(GOAL.player), result: GOAL.result,
      paths: WP.WIN_PATHS.filter(p => p.key === 'territory' || (p.key === 'science' && SCI) || (p.key === 'economy' && ECO) || (p.key === 'exploration' && EXP) || (p.key === 'diplomacy' && DIP)).map(p => p.key), favours: WP.NATION_PATHS.map(x => x.path),
      ...(DIP ? { diplomacy: diploRecord(b) } : {}),
      ...(WAR ? { war: DW.warRecord(WAR, b, GOAL.posted, WAR_ST.guardsLeft, GOAL.result) } : {}),
      // (the prize from Wylls — and once judged who received what; display only; nobody pays anything in)
      // (Pot PR 2: the alliances still standing when the result is applied pass their shares — an ending in the turn after the winning turn voids, Q-VPOT2-1 (a); pactworld.mjs shares, demopot.mjs applyShares)
      ...(PRIZE ? { prize: DP.prizeRecord(PRIZE, GOAL.result, { shares: PACT?.shares() ?? [] }) } : {}),
      // (solo-war-p2: the pacts — who is allied, offers, joint attacks, marks; the page's pact buttons read it)
      ...(PACT ? { pact: PACT.record(b) } : {}),
      ...(MC ? { mapChanges: MC.record(t) } : {}),
      // (water-rules: the rules' numbers and the player's own fish, for the card's one line — display only)
      ...(WATER ? { water: { ...WATER, own: ME ? fishOf(ME) : null } } : {}),
      ...(EXP ? { exploration: { ...X.recordOf(EXP, GOAL.player, b), legs: exploreLegs(), ...exploreThreat(b) } } : {}),
      ...(ECO ? { economy: { ...E.recordOf(ECO, GOAL.player, b), reach: ECO.reach, village: mine ? E.MATERIALS.map(m => Math.max(0, Math.floor(mine.stores[m.res].value / MILLI))) : null, roads: econRoads(econHosts(), b) } } : {}),
      ...(SCI ? { science: { ...S.recordOf(SCI, GOAL.player, b, castles), reach: SCI.reach, village: mine ? Math.max(0, Math.floor(mine.stores[R.RES.Science].value / MILLI)) : 0,
        villageEnd: mine ? Math.max(0, R.settledCopy(ME, be(b) - 1).stores[R.RES.Science].value) / MILLI : 0, perHour: mine ? mine.stores[R.RES.Science].rate / MILLI : 0 } } : {}) };
  }
  // the next wave not yet sent: this bell's own until its npc step has run (demo-dgp1-waves: in that part of a wave's
  // bell the card named the wave after it, with this one's troops). The card's "next wave in N turns, about M troops a
  // host" is that wave's bell and troops.
  const nextWaveBell = b => { for (let x = b; x < b + 1 + GOAL.rules.graceBells + 2 * GOAL.rules.waveEvery + 1; x++) { const k = G.waveAt(x - GOAL.posted, GOAL.rules); if (k !== null && k > GOAL.wave) return x; } return null; };
  const nextWaveNo = b => { const x = GOAL.posted === null ? null : nextWaveBell(b); return x === null ? Math.max(0, GOAL.wave + 1) : G.waveAt(x - GOAL.posted, GOAL.rules); };
  // (Q-RB-1 (b), owner r0ze 2026-12-05 11:32, inbox 2026-12-05-1132-r0ze-rb1) The card's "Next rival attack wave in N
  //  turns, about M troops a host" is the rival LEADER's own next wave: a leader in `rules.waveDelay` (Q-RI21-1 (d):
  //  Borealis +1) marches `waveDelay[leader]` turns after the undelayed schedule (goalWaveOf), so its card counts to that
  //  turn and names that wave's troops. Display only: who marches when, and the contest host (nextWaveNo), are unchanged.
  //  A wave of the delayed leader is still to come while its bell's npc step has not run (st.next.npc).
  const leaderDelay = () => (GOAL.player === null ? 0 : Number(GOAL.rules.waveDelay?.[G.leaderOf(GOAL.player)]) || 0);
  const cardWaveBell = b => {
    const d = leaderDelay();
    if (!d) return nextWaveBell(b);
    for (let x = Math.max(b, st.next.npc); x < b + 1 + GOAL.rules.graceBells + 2 * GOAL.rules.waveEvery + 1 + d; x++) if (G.waveAt(x - GOAL.posted - d, GOAL.rules) !== null) return x;
    return null;
  };
  const cardWaveNo = b => {
    const d = leaderDelay();
    if (!d) return nextWaveNo(b);
    const x = GOAL.posted === null ? null : cardWaveBell(b);
    return x === null ? Math.max(0, GOAL.wave + 1) : G.waveAt(x - GOAL.posted - d, GOAL.rules);
  };

  // ------------------------------------------------------------------ arrival slots, per-bell files
  function slotPut(s) {
    const k = `${s.p},${s.q},${s.bell}`, list = st.slots.get(k) ?? [];
    list.push({ ...s, slot: LATEST_SLOT + 1_500 + st.slotSeq++, settled: false });
    st.slots.set(k, list);
  }
  const slotsOf = (p, q, b) => st.slots.get(`${p},${q},${b}`) ?? [];
  const slotBytes = s => W.encode('ArrivalSlot', { p: s.p, q: s.q, bell: s.bell, faction: s.faction, i: s.i, unit: s.unit, stance: s.stance, tile: s.tile, retreatBps: s.retreatBps, hostId: s.hostId, citizenTag: s.citizenTag, depMass: s.depMass, dealtBps: s.dealtBps });
  const slotJson = s => ({ key: `ar:${s.p},${s.q},${s.bell},${s.faction},${s.i}`, slot: s.slot, bytes: toBase64(slotBytes(s)) });

  // ------------------------------------------------------------------ the program's checks and effects, one instruction each
  const no = (code, detail) => ({ ok: false, code, error: `${code}: ${detail ?? REFUSED_TEXT[code] ?? code}` });
  const entryOf = (pv, id) => pv.entries.find(e => e.state !== ES.FREE && same(e.id, id)) ?? null;
  const inTransit = (H, id) => H.transit.some(x => x && x.state >= 1 && x.state <= 3 && same(x.hostId, id));
  /** frontier-abi `prologue::finality_due` (prologue.rs:1160-1164): the fixture's provinces keep no open ticket cohort. */
  const finalNow = (H, pv, t) => H.state === 2 || (H.state === 1 && pv.p === H.p && pv.q === H.q && t >= H.finalTs);
  /**
   * The player prologue's bucket (contract §5.6 step 3), then `run(b)`; the debit, the lazy finality flip and the records stay only when the instruction succeeds.
   * (room-queue-sum) `sh`: a `dry` run's scratch copy (shadowOf): the bucket as this turn's queued orders left it, and a
   * passing dry run leaves its debit there (only there).
   */
  function player(H, t, pv, run, sh = null) {
    const c = { ...(sh?.citizen ?? H.citizen) };
    if (!R.debitBucket(c, t - GENESIS_TS, SEASON.bucketRatePerH, SEASON.bucketBurst)) return no('Bucket');
    const b = bellOf(t);
    if (b >= SEASON.endBell) return no('WrongStatus');
    const flip = pv && H.state === 1 && finalNow(H, pv, t);
    const r = run(b, flip || H.state === 2);
    if (r.ok && r.dry && sh) sh.citizen = c;
    if (!r.ok || r.dry) return r;
    Object.assign(H.citizen, { bucketMilli: c.bucketMilli, bucketT: c.bucketT, lastActionTs: t });
    if (flip) { H.state = 2; H.citizen.flags = (H.citizen.flags | 4) & ~8; st.log.splice(st.log.length - r.records, 0, { seq: 0, slot: slotNow(), kind: 16, bell: b, fields: { p: H.p, q: H.q, site: H.site, final_ts: H.finalTs }, body: null }); st.log.forEach((x, i) => { x.seq = BASE_SEQ + i; }); }
    return r;
  }
  const done = (records = 1, extra = {}) => ({ ok: true, records, ...extra });
  /** (room-order-checks) An order that passed its checks in a `dry` run: nothing was written (player() keeps nothing either). */
  const DRY = () => ({ ok: true, records: 0, dry: true });
  /**
   * (room-queue-sum, owner Q-ROC-1 (a)) A `dry` run's scratch copy of village H's shared budgets, `sh` (one per pre-check,
   * made empty by pactworld check): this turn's queued orders of the nation are judged dry into it first, in the queue's
   * order, as the turn step will apply them; each that passes leaves what it spends there, never in the world. Its fields,
   * filled on first use: `k` the kernel (stores, the build queue), `reserve`, `citizen` (the action bucket), `musters`
   * (roster entries taken), `walls` (wall item slots taken), `plots` + `plotNext` + `placed` (tiles taken), `taken`
   * (troops a gift took from a host, by host id), `pact` (pactworld's copy of the pact state). The kernel, touched at `t`.
   */
  function shadowKernel(H, sh, t) {
    if (!sh.k) { const k = structuredClone(pickKernel(H)); R.touchHolding(k, t); sh.k = k; }
    return sh.k;
  }
  const shadowReserve = (H, sh) => (sh.reserve ??= [...H.reserve]);

  // ------------------------------------------------------------------ buildings on tiles (`plots`, bld-impl-1)
  /**
   * The rule's view of a village (fplots.mjs): its land, the viewer's claimed tiles, its plots, and what stands on a tile;
   * under small start (`edge`) also the free tiles next to its land it may take by building on them at time `t`.
   */
  /**
   * (bug-hunt-1207 BH7-B1) The village's tier as settled at `t`: a promotion whose time has passed counts, as the
   * program's touch would make it (rules.mjs touchHolding on a copy). `H.tier` itself moves only at an owner action:
   * until then the rule kept the old tier's land — every Build on the town's new ring was refused NotYourLand, and a
   * refused Build never touches the village, so only some other order (Harvest) freed it.
   */
  const tierAt = (H, t) => (Array.isArray(H.queue) && H.queue.some(q => q && q.kind === R.QK.TIER_UP && q.doneAt <= t)
    ? (k => { R.touchHolding(k, t); return k.tier; })(structuredClone(pickKernel(H))) : H.tier);
  function plotCtx(H, t = now()) {
    H.plots ??= [];
    const pv = provinces.get(key(H.p, H.q));
    const info = (p, q, tile) => {
      const x = provinces.get(key(p, q));
      if (!x || !(tile >= 0 && tile < 61)) return null;
      // (no building on a village's site — taken or free: a village may still be placed there —, the camp's tile or a flag castle)
      // (fix-bh7, owner Q-BH7-10 (a), r0ze 2026-12-07 18:55) a camp's home tile (CAMPS.list) is never land for buildings, the
      //  camp up or cleared: campsBefore brings a cleared camp back onto that same tile (bug-hunt-1207 Q-BH7-10)
      const blocked = x.sites.slice(0, x.siteCount).includes(tile) || (x.camp.state === 1 && x.camp.tile === tile) || CAMPS?.list.get(key(p, q))?.tile === tile || (castleTiles.get(key(p, q)) ?? []).includes(tile);
      return { terrain: x.terrain[tile], resource: x.resource[tile], blocked };
    };
    // (slice 2, Q-BLD-8: another nation's village builds on its own land by the same rule — its nation's claimed tiles,
    //  `npcClaims`, are its own tiles; plotLand keeps those within 3 of the village)
    const own = H === ME && !humans.size ? [...LAND.tiles.values()] : npcOwnTiles(H);
    // (fix-bh7, owner Q-BH7-8 (a)) a tile another nation's territory owns is not this village's land (fplots.mjs plotLand)
    const foreign = (p, q, tile) => { const o = territories.get(key(p, q))?.owners[tile]; return o !== undefined && o !== null && o !== 255 && o !== H.faction; };
    const edge = autoEdge(H, t);
    return { village: { p: H.p, q: H.q, tile: pv.sites[H.site], tier: tierAt(H, Math.floor(t)), ...(SMALL ? { landRadius: SMALL.landRadius, frontier: true } : {}) }, own, plots: H.plots, info, foreign, ...(WATER ? { water: WATER } : {}), ...(edge ? { edge } : {}) };
  }
  /**
   * (slice 2) The tiles another nation holds in and next to a village's province (the land record's owners); under small
   * start (Q-FSAB-4 (b): the land grows without a reach) in every province.
   */
  function npcOwnTiles(H) {
    const out = [];
    for (const pv of provinces.values()) {
      if ((!SMALL && hexDistance(pv.p, pv.q, H.p, H.q) > 1) || !territories.has(key(pv.p, pv.q))) continue;
      territories.get(key(pv.p, pv.q)).owners.forEach((o, tile) => { if (o === H.faction) out.push({ p: pv.p, q: pv.q, tile }); });
    }
    return out;
  }
  /**
   * (slice 2, Q-BLD-8) Another nation's village gets `n` copies of `item` at time `t` (its path's extra Libraries and
   * Quarries, granted at the round's start): each on its best tile by the player's own rule (`bestPlot`), with the same
   * tile bonus and adjacency. A copy that finds no tile is not built (the rule refuses it, as it would the player's).
   * Returns the production it adds, milli-units an hour, by resource `{res: milli}`.
   */
  function npcPlotBuild(H, item, n, t) {
    const add = {};
    const put = (r, m) => { if (m) add[r] = (add[r] ?? 0) + m; };
    for (let i = 0; i < n; i++) {
      const ctx = plotCtx(H, t), j = PL.bestPlot(item, ctx);
      if (!j) { PLOT_NPC_LOG.push({ nation: H.faction, item, ok: false, t: Math.floor(t) }); continue; }
      const lift = PL.plotAdjacencyLift(H.plots, item, j), res = R.BUILDINGS[item].resource;
      // (its own rate and tile bonus; the adjacency it earns and gives — lift covers its own adjacency too)
      put(res, (R.BUILDINGS[item].perHour + j.parts.terrain + j.parts.resource + (j.parts.water ?? 0)) * MILLI);
      put(R.RES.Gold, lift[PL.MINT] * MILLI); put(R.RES.Science, lift[PL.LIBRARY] * MILLI);
      PL.plotAdd(H.plots, item, j, Math.floor(t));
      // (fix-smallstart-adjacent-build: the same rule as the player's — a building on a free tile next to its land takes it)
      if (j.land === 'edge') autoPlot(H, j, t);
      PLOT_NPC_LOG.push({ nation: H.faction, item, ok: true, p: j.p, q: j.q, tile: j.tile, bonus: j.bonus, t: Math.floor(t) });
    }
    return add;
  }
  const PLOT_NPC_LOG = [];
  // ------------------------------------------------------------------ small-start: the free +1 tile (`smallStart`)
  /** What each village got (and was refused) of the free tiles, in order: `{turn, nation, cause, ok, p, q, tile, why}`. */
  const AUTO_LOG = [];
  /** A village's counts of free tiles by turn, and whether its first building was counted: village id → {counts, first}. */
  const AUTO = new Map();
  const villageId = H => `${H.p},${H.q},${H.site}`;
  /** The tiles a village owns, its own tile first: the viewer's claims, or another nation's tiles near its village (not the viewer's). */
  function ownedOf(H) {
    const home = { p: H.p, q: H.q, tile: provinces.get(key(H.p, H.q)).sites[H.site] };
    // (online-match: in an online match every person's land is kept as the other nations' is, the same on every browser)
    if (H === ME && !humans.size) return [home, ...[...LAND.tiles.values()].map(x => ({ p: x.p, q: x.q, tile: x.tile }))];
    return [home, ...npcOwnTiles(H).filter(x => !LAND.tiles.has(`${x.p},${x.q},${x.tile}`))];
  }
  /**
   * A tile free for the +1: in the map, nobody's, not a village site, a camp's tile or a flag castle, within the claim reach
   * of the village (`ranged` false: any distance — a building's new land, Q-FSAB-4 (b)).
   */
  function autoFree(H, ranged = true) {
    return (p, q, tile) => {
      const pv = provinces.get(key(p, q));
      if (!pv || !(tile >= 0 && tile < 61) || (ranged && hexDistance(p, q, H.p, H.q) > TERRITORY_V1.range)) return false;
      if (territoryFor(pv).owners[tile] !== 255) return false;
      if (pv.sites.slice(0, pv.siteCount).includes(tile) || keepTileOf(pv) === tile || (pv.camp.state === 1 && pv.camp.tile === tile)) return false;
      return CAMPS?.list.get(key(p, q))?.tile !== tile && !(castleTiles.get(key(p, q)) ?? []).includes(tile);
    };
  }
  /**
   * (fix-smallstart-adjacent-build, owner r0ze 2026-12-12 19:00) The free tiles next to village H's land that a building may
   * stand on at time `t` — and take by standing there (`autoPlot`) —, as fplots.mjs plotLand's `edge`; null when none may
   * be taken now: not small start, or the land's upkeep unpaid (★ Q-FSAB-5: as V1's claims and the free tiles, ★ Q-SS-5).
   * (owner r0ze 19:35, Q-FSAB-1 (c): no count a turn — only the Build's cost and queue limit them; Q-FSAB-4 (b): no reach
   *  from the village — any free tile next to the land, so the frontier moves outward turn by turn)
   */
  function autoEdge(H, t) {
    if (!SMALL) return null;
    if (H === ME && !humans.size && LAND.unpaidSince !== null) return null;
    return autoFree(H, false);
  }
  /** A building of village H placed at `t` on a free tile next to its land (`j`: plotJudge's answer, land 'edge'): the tile is the village's now (not counted with the turn's free tiles, Q-FSAB-1 (c)). */
  function autoPlot(H, j, t) {
    return autoGive(H, 'plot', () => ({ p: j.p, q: j.q, tile: j.tile, hq: j.hq, hr: j.hr, why: 'plot' }), t, bellOf(t), false);
  }
  /** Give village H tile `c` (picked by smallstart.mjs) at time t for `cause`: owned, counted, its upkeep and the next claim's cost from now on. */
  function autoGive(H, cause, pick, t, b, capped = true) {
    const id = villageId(H), a = AUTO.get(id) ?? { counts: new Map(), first: false };
    const log = x => { AUTO_LOG.push({ turn: b, nation: H.faction, viewer: H === ME, cause, ...x }); return x.ok; };
    // (★ Q-SS-5: V1's "no claim while the land's upkeep is unpaid" still holds — only the ore and the 1-a-turn limit are waived)
    if (H === ME && !humans.size && LAND.unpaidSince !== null) return log({ ok: false, why: 'UpkeepUnpaid' });
    // (verify-pr695: one count for each turn. A building done in a turn's last seconds is counted at the next turn's first
    //  look, AFTER that turn's marches settled; one {bell, n} started again there and the newer turn could give a 4th tile)
    // (`capped` false: a building's new land, not one of the turn's free tiles — owner Q-FSAB-1 (c))
    const allowed = capped ? SS.autoAllowed(a.counts.get(b) ?? null, b, SMALL) : null;
    if (allowed && !allowed.ok) return log({ ok: false, why: 'TurnCap' });
    const c = pick();
    if (!c) return log({ ok: false, why: 'NoFreeTile' });
    if (allowed) a.counts.set(b, allowed.count);
    AUTO.set(id, a);
    for (const old of [...a.counts.keys()]) if (old < b - 2) a.counts.delete(old);
    const pv = provinces.get(key(c.p, c.q)), fs = territoryFor(pv);
    fs.owners[c.tile] = H.faction; fs.since[c.tile] = Math.min(b, fs.bell);
    pv.eventSeq = Number(pv.eventSeq ?? 0) + 1;
    if (H === ME && !humans.size) {
      if (LAND.paidTo === null) LAND.paidTo = Math.floor(t);
      LAND.tiles.set(`${c.p},${c.q},${c.tile}`, { p: c.p, q: c.q, tile: c.tile, bell: b, distance: landDistance(c.p, c.q), auto: cause });
      LAND.claimed++;
    } else {
      const mine = NPC_LAND.get(id) ?? { tiles: 0, last: -1 };
      NPC_LAND.set(id, { ...mine, tiles: mine.tiles + 1 });
    }
    return log({ ok: true, p: c.p, q: c.q, tile: c.tile, why: c.why });
  }
  /** A completed building of village H (done at `doneAt`): its free tile — the first building's by the best ground for a Farm. */
  function autoBuilding(H, doneAt) {
    const id = villageId(H), a = AUTO.get(id) ?? { counts: new Map(), first: false }, first = !a.first;
    a.first = true; AUTO.set(id, a);
    const ctx = plotCtx(H);
    return autoGive(H, 'building', () => SS.pickBuildingTile({ village: ctx.village, owned: ownedOf(H), free: autoFree(H), first, info: ctx.info }), doneAt, bellOf(doneAt));
  }
  /** An arrived march of village H: its free tile — the destination, a tile of its route, or the nearest. */
  function autoMarch(H, dest, route, t) {
    const v = { p: H.p, q: H.q, tile: provinces.get(key(H.p, H.q)).sites[H.site] };
    return autoGive(H, 'march', () => SS.pickMarchTile({ village: v, owned: ownedOf(H), free: autoFree(H), dest, route }), t, bellOf(t));
  }
  /** Every building copy done by `t` and not yet counted, in the order they were done (each village in the world's order). */
  function autoBuildings(t) {
    for (const H of all()) {
      if (!H.plots?.length) continue;
      H.autoCounted ??= new Set();
      const due = [];
      for (const x of H.plots) x.copies.forEach((d, i) => { const k = `${x.p},${x.q},${x.tile}#${i}`; if (d <= t && !H.autoCounted.has(k)) due.push({ d, k }); });
      due.sort((a, b) => a.d - b.d || (a.k < b.k ? -1 : a.k > b.k ? 1 : 0));
      for (const x of due) { H.autoCounted.add(x.k); autoBuilding(H, x.d); }
    }
  }
  /** The tile one Build of `d.item` goes on: `d.tile` ({p, q, tile}: tests, headless), the page's choice just made, else the best. */
  function plotFor(H, d, t = now(), sh = null) {
    // (room-queue-sum) `sh`: a dry run's scratch copy — the tiles this turn's queued Builds took, the tile a queued plot order chose
    const ctx = sh?.plots ? { ...plotCtx(H, t), plots: sh.plots } : plotCtx(H, t), next = sh && 'plotNext' in sh ? sh.plotNext : H.plotNext;
    const pick = d.tile ?? (next && next.item === d.item ? next : null);
    if (pick) { const j = PL.plotJudge(d.item, pick, ctx); if (j.ok || d.tile) return j; }
    return PL.bestPlot(d.item, ctx) ?? { ok: false, code: 'NoPlot' };
  }
  /** (slice 2, Q-BLD-6) What one more copy of `item` on `j` adds to the gold/science of the Mints and Libraries beside it, beyond its own bonus: `{also: [[res, milli]]}` or {}. */
  function plotAlso(H, item, j) {
    const lift = PL.plotAdjacencyLift(H.plots, item, j), own = item === PL.MINT || item === PL.LIBRARY ? j.parts.adjacency : 0;
    const also = [[R.RES.Gold, lift[PL.MINT] - (item === PL.MINT ? own : 0)], [R.RES.Science, lift[PL.LIBRARY] - (item === PL.LIBRARY ? own : 0)]].filter(([, n]) => n !== 0).map(([r, n]) => [r, n * R.MILLI]);
    return also.length ? { also } : {};
  }
  /** POST /gw/f/sample/plot `{item, p, q, tile}`: the tile the viewer's next Build of `item` stands on (judged now; the signed Build follows). */
  function plotChoose(body) {
    if (!ME) return { ok: false, code: 'NotOwner' };
    // (`best: true`: the quick buttons, Q-BLD-11 — the best tile by the rule, as a Build without a choice would take)
    const item = Number(body?.item), ctx = plotCtx(ME);
    const j = body?.best === true ? PL.bestPlot(item, ctx) ?? { ok: false, code: PL.isPlotItem(item) ? 'NoPlot' : 'NotPlotItem' } : PL.plotJudge(item, { p: Number(body?.p), q: Number(body?.q), tile: Number(body?.tile) }, ctx);
    // (fix-smallstart-adjacent-build: a free tile next to the land that may not be taken NOW — the upkeep unpaid — is said
    //  so, not as "not your land")
    if (!j.ok && j.code === 'NotYourLand' && SMALL && body?.best !== true && LAND.unpaidSince !== null) {
      const any = PL.plotJudge(item, { p: Number(body?.p), q: Number(body?.q), tile: Number(body?.tile) }, { ...ctx, edge: autoFree(ME, false) });
      if (any.ok && any.land === 'edge') return { ok: false, code: 'PlotRule', refused: 'EdgeUpkeep' };
    }
    if (!j.ok) return { ok: false, code: 'PlotRule', refused: j.code };
    ME.plotNext = { item, p: j.p, q: j.q, tile: j.tile };
    return { ok: true, item, p: j.p, q: j.q, tile: j.tile, bonus: j.bonus, level: j.level };
  }
  /** The viewer's plots and every item's options (best first), as /h/me carries them for the page. */
  function plotsRecord(H) {
    // (slice 2, Q-BLD-6: `lift` — what the copy would add to the Mints/Libraries beside it, {Gold, Science} units an hour)
    const lift = (i, j) => { const a = plotAlso(H, i, j).also ?? []; return a.length ? Object.fromEntries(a.map(([r, m]) => [r === R.RES.Gold ? 'Gold' : 'Science', m / R.MILLI])) : null; };
    const ctx = plotCtx(H), slim = (j, i) => ({ p: j.p, q: j.q, tile: j.tile, terrain: j.terrain, resource: j.resource, bonus: j.bonus, parts: j.parts, level: j.level, stack: j.stack, contested: j.contested, cost: j.cost, land: j.land, d: j.d, ...(lift(i, j) ? { lift: lift(i, j) } : {}) });
    return { v: 1, village: ctx.village, plots: H.plots.map(x => ({ p: x.p, q: x.q, tile: x.tile, item: x.item, bonus: x.bonus, terrain: x.terrain, resource: x.resource, copies: [...x.copies] })),
      options: Object.fromEntries(PL.PLOT_ITEMS.map(i => [i, PL.plotOptions(i, ctx).map(j => slim(j, i))])),
      // (fix-lp67, owner r0ze 2026-12-06 15:06 Q-LP67-3 (a): the other nations' buildings, drawn on their tiles and named on
      //  their village's card. The page draws only what is in sight now — the fog rule is the page's, unchanged (Q-BLD3-5
      //  (a)) —, as it does the villages and garrisons this world already serves it)
      others: all().filter(X => X !== H && X.plots?.length).map(X => ({ nation: X.faction, p: X.p, q: X.q, site: X.site, tile: X.tile,
        plots: X.plots.map(x => ({ p: x.p, q: x.q, tile: x.tile, item: x.item, copies: [...x.copies] })) })) };
  }

  const ORDER = {
    /** 0x40 Harvest: the settle and the owner touch (prog/holding.rs:539-562). */
    Harvest(H, d, pv, t) {
      return player(H, t, null, b => { if (d.dry) return DRY(); R.touchHolding(H, t); emit(20, b, { p: H.p, q: H.q, site: H.site }); return done(); }, d.sh);
    },
    /** 0x41 Build(item) (prog/holding.rs:564-618): the cost of the n-th copy, the serial queue of the tier's slots; the walls also write the Province's site mirror. */
    Build(H, d, pv, t) {
      if (!(d.item <= R.ITEM_TIER_UP)) return no('BadData');
      const walls = d.item === R.ITEM_WALLS;
      if (walls && (!pv || pv.p !== H.p || pv.q !== H.q)) return no('BadAccount');
      const sh = d.dry ? d.sh ?? null : null;
      return player(H, t, walls ? pv : null, b => {
        const k = structuredClone(sh?.k ?? pickKernel(H));
        R.touchHolding(k, t);
        // (`plots`, buildings on tiles — bld-impl-1: the copy stands on a tile — the one named, the one the page chose
        //  just before (POST /gw/f/sample/plot), else the best — and the tile's bonus rides on its production)
        const plotItem = plots && PL.isPlotItem(d.item);
        let spot = plotItem ? plotFor(H, d, t, sh) : null;
        // (room-queue-sum) a tile refused only after this turn's queued Builds took tiles: the scratch copy does not grow
        // the land as the step does (autoPlot), so the clock judges it — the Build's cost is still counted below
        if (spot && !spot.ok && sh?.placed) spot = null;
        else if (spot && !spot.ok) return no('PlotRule', spot.code);
        if (spot) k.plots = H.plots;
        if (sh && plotItem) k.plots = (sh.plots ??= structuredClone(H.plots ?? []));
        const o = R.buildOrder(k, d.item, H.faction);
        if (o.error) return no(o.error, o.sub);
        // (slice 2, Q-BLD-6: the copy's own adjacency is in `spot.bonus`; the lift it gives the Mints/Libraries next to it
        //  — or, for a Mint/Library, nothing more — comes with it when it is done, `also`)
        if (spot) o.item = { ...o.item, delta: o.item.delta + spot.bonus * R.MILLI, ...plotAlso(H, d.item, spot) };
        if (!R.pay(k, o.cost)) return no('Insufficient');
        const intro = opening && (H.flags & 2) && d.item < 6;
        const q = R.enqueue(k, t, intro ? 60 : o.secs, o.item);
        if (q.error) return q.error === 'QueueFull' ? no('QueueFull') : no('Kernel', `HoldingError::${q.error}`);
        if (d.dry) {
          // (room-order-checks) the walls' free item slot, read only — the rest below writes
          // (room-queue-sum) less the slots this turn's queued Walls took (`sh.walls`)
          if (walls) {
            const m = pv.siteMirror[H.site];
            const free = [0, 1].filter(i => !(m[`wallItem${i}Delta`] !== 0 && !(m[`wallItem${i}Delta`] > 0 && m[`wallItem${i}Bell`] <= pv.resolvedNext))).length;
            if (free <= (sh?.walls ?? 0)) return no('QueueFull');
          }
          if (sh) {
            delete k.plots;
            sh.k = k;
            if (walls) sh.walls = (sh.walls ?? 0) + 1;
            if (spot) { PL.plotAdd(sh.plots, d.item, spot, q.doneAt); sh.plotNext = null; sh.placed = (sh.placed ?? 0) + 1; }
          }
          return DRY();
        }
        if (walls) {
          // wall_item (prog/holding.rs:650-690): items in force fold into walls_committed; a free item takes this one
          const m = pv.siteMirror[H.site];
          let committed = m.wallsCommitted;
          const items = [0, 1].map(i => ({ bell: m[`wallItem${i}Bell`], delta: m[`wallItem${i}Delta`] })).map(x => (x.delta > 0 && x.bell <= pv.resolvedNext ? (committed = Math.min(R.MAX_WALLS, committed + x.delta), { bell: 0, delta: 0 }) : x));
          const free = items.findIndex(x => x.delta === 0);
          if (free < 0) return no('QueueFull');
          items[free] = { bell: bellOf(q.doneAt) + 1, delta: R.WALL_STEP };
          m.wallsCommitted = committed;
          items.forEach((x, i) => { m[`wallItem${i}Bell`] = x.bell; m[`wallItem${i}Delta`] = x.delta; });
        }
        delete k.plots;
        Object.assign(H, k);
        if (intro) H.flags &= ~2;
        if (spot) { PL.plotAdd(H.plots, d.item, spot, q.doneAt); H.plotNext = null; }
        // (fix-smallstart-adjacent-build: a building on a free tile next to the village's land makes that tile the village's)
        if (spot?.land === 'edge') autoPlot(H, spot, t);
        emit(21, b, { p: H.p, q: H.q, site: H.site, item: d.item, cost_digest: sha256(...o.cost.map(c => { const x = new Uint8Array(8); new DataView(x.buffer).setBigInt64(0, BigInt(c), true); return x; })), done_at: q.doneAt });
        return done(1, { doneAt: q.doneAt });
      }, sh);
    },
    /** 0x42 Train(unit, n) (prog/holding.rs:716-752): paid at once, into the reserve at once. */
    Train(H, d, pv, t) {
      return player(H, t, null, b => {
        const cost = R.trainCost(d.unit, d.n);
        if (!cost) return no('BadData');
        const sh = d.dry ? d.sh ?? null : null;
        const k = structuredClone(sh?.k ?? pickKernel(H));
        R.touchHolding(k, t);
        if (!R.pay(k, cost)) return no('Insufficient');
        // (room-queue-sum) the scratch copy keeps what it paid and the troops it put in the reserve
        if (d.dry) { if (sh) { sh.k = k; shadowReserve(H, sh)[d.unit] += d.n; } return DRY(); }
        Object.assign(H, k);
        H.reserve[d.unit] += d.n;
        emit(22, b, { p: H.p, q: H.q, site: H.site, unit: d.unit, n: d.n, done_at: t });
        return done();
      }, d.dry ? d.sh ?? null : null);
    },
    /** 0x43 Muster(unit, troops, tile) (prog/host.rs:188-296): onto any passable tile of the village's own province, in the roster from the next bell. */
    Muster(H, d, pv, t) {
      if (!pv || pv.p !== H.p || pv.q !== H.q) return no('BadAccount');
      // (room-queue-sum) `sh`: the reserve and the roster entries as this turn's queued orders left them
      const sh = d.dry ? d.sh ?? null : null, reserve = sh?.reserve ?? H.reserve, more = sh?.musters ?? 0;
      return player(H, t, pv, (b, final) => {
        if (!final) return no('NotFinal');
        if (!R.residentOk(pv.resolvedNext, b)) return no('NotResident');
        if (!(d.unit >= 0 && d.unit <= R.SCOUT)) return no('BadData');
        if (reserve[d.unit] < d.troops) return no('Insufficient');
        if (d.troops * MILLI < R.MIN_HOST_TROOPS) return no('Kernel', 'HostError::TooSmall (a host is at least 100 troops)');
        if (d.troops * MILLI > R.MAX_HOST_TROOPS) return no('Kernel', 'HostError::TooLarge (a host is at most 30,000 troops)');
        if (!passable(pv, d.tile)) return no('BadData', 'a host stands on a passable tile of the village\'s province');
        const roster = pv.entries.filter(e => e.state === ES.ROSTER || e.state === ES.MUSTER_PENDING);
        const slot = pv.entries.findIndex(e => e.state === ES.FREE);
        if (roster.length + more >= R.PROVINCE_HOST_CAP || roster.filter(e => e.faction === H.faction).length + more >= R.FACTION_RESIDENT_CAP || slot < 0 || pv.entries.filter(e => e.state === ES.FREE).length <= more) return no('ProvinceFull');
        if (d.dry) { if (sh) { shadowReserve(H, sh)[d.unit] -= d.troops; sh.musters = more + 1; } return DRY(); }
        R.touchHolding(H, t);
        const id = hostId({ p: H.p, q: H.q, site: H.site, gen: H.gen, seq: H.hostSeq });
        pv.entries[slot] = entry({ id, faction: H.faction, unit: d.unit, tile: d.tile, state: ES.MUSTER_PENDING, troops: d.troops * MILLI, staminaValue: R.STAMINA_CAP, staminaBell: b, dealtBps: R.dealtBps(H.faction, false), readyBell: b, fromBell: b + 1 });
        pv.rosterEpoch++;
        H.reserve[d.unit] -= d.troops;
        H.hostSeq++;
        emit(23, b, { host_id: id, unit: d.unit, troops: d.troops, tile: d.tile, entry: slot });
        return done(1, { host: id });
      }, sh);
    },
    /** 0x44 Dissolve(host) (prog/host.rs:298-337): the host leaves after the bell's clash; its troops return to the reserve at the return settle. */
    Dissolve(H, d, pv, t) {
      return resident(H, d.host_id, pv, t, (b, e) => {
        if (e.pendOp !== OP.NONE) return no('HostBusy');
        R.touchHolding(H, t);
        e.pendOp = OP.LEAVE; e.pendBell = b;
        emit(24, b, { host_id: e.id, pending_bell: b, delta: e.troops });
        return done();
      });
    },
    /** 0x45 Garrison(delta) (prog/host.rs:380-446): Spearmen of the reserve into the garrison after the bell's clash; only additions in M1. */
    Garrison(H, d, pv, t) {
      if (!pv || pv.p !== H.p || pv.q !== H.q) return no('BadAccount');
      return player(H, t, pv, (b, final) => {
        if (!final) return no('NotFinal');
        if (!R.residentOk(pv.resolvedNext, b)) return no('NotResident');
        const n = Number(d.delta);
        if (!(n > 0 && n <= 0xffffffff)) return no('BadData', 'a garrison is only added to in M1');
        if (H.reserve[0] < n) return no('Insufficient');
        // GarrisonState::change (host.rs): the room under 30,000, one pending change per bell, two bells at most
        const m = pv.siteMirror[H.site], pend = [0, 1].map(i => ({ bell: m[`pend${i}Bell`], delta: Number(m[`pend${i}Delta`]) })).filter(x => x.bell !== NO_BELL && x.delta !== 0);
        if (n * MILLI > R.MAX_HOST_TROOPS - (m.garrison + pend.reduce((a, x) => a + x.delta, 0))) return no('Kernel', 'HostError::TooLarge (a garrison is at most 30,000 troops)');
        const sameBell = [0, 1].find(i => m[`pend${i}Bell`] === b && Number(m[`pend${i}Delta`]) !== 0);
        const free = sameBell ?? [0, 1].find(i => m[`pend${i}Bell`] === NO_BELL || Number(m[`pend${i}Delta`]) === 0);
        if (free === undefined) return no('HostBusy');
        R.touchHolding(H, t);
        m[`pend${free}Delta`] = (sameBell !== undefined ? Number(m[`pend${free}Delta`]) : 0) + n * MILLI;
        m[`pend${free}Bell`] = b;
        H.reserve[0] -= n;
        emit(25, b, { p: H.p, q: H.q, site: H.site, pending_bell: b, delta: n * MILLI });
        return done();
      });
    },
    /** 0x46 Explore(host, n, tiles) (prog/holding.rs:764-857): a Scout host, up to two tiles within one hex, not yet explored; one exploration pending per village. */
    Explore(H, d, pv, t) {
      return resident(H, d.host_id, pv, t, (b, e) => {
        if (e.unit !== R.SCOUT) return no('BadData', 'only a Scout host explores');
        if (e.pendOp !== OP.NONE) return no('HostBusy');
        if (!(d.n === 1 || d.n === 2)) return no('BadData');
        const rec = d.n === 1 ? [d.tiles[0], NO_TILE] : [d.tiles[0], d.tiles[1]], tiles = rec.slice(0, d.n);
        if (d.n === 2 && tiles[0] === tiles[1]) return no('BadData');
        const o = TILE_OFFSETS[e.tile];
        if (tiles.some(x => !(x < 61) || hexDistance(o.q, o.r, TILE_OFFSETS[x].q, TILE_OFFSETS[x].r) > 1)) return no('BadData', 'a tile to explore is within one hex of the host');
        if (H.explore) return no('HostBusy', 'one exploration at a time');
        if (tiles.some(x => (pv.exploredMask >> BigInt(x)) & 1n)) return no('Explored');
        // (the prototype of the banner rule only: five tiles a player a game day; the order past it is refused and marks nothing)
        const limit = proto?.exploreLimit(H, b, d.n);
        if (limit && !limit.ok) return { ...no('ExploreLimit', `at most ${limit.perDay} tiles a game day are explored (${limit.left} left today)`), need: { left: limit.left, perDay: limit.perDay } };
        R.touchHolding(H, t);
        proto?.exploredNow(H, b, d.n);
        for (const x of tiles) pv.exploredMask |= 1n << BigInt(x);
        H.explore = { bell: b, p: pv.p, q: pv.q, tiles: rec, host: BigInt(e.id), state: 1 };
        emit(26, b, { host_id: e.id, p: pv.p, q: pv.q, n: d.n, tiles: Uint8Array.from(rec) });
        return done();
      });
    },
    /** 0x50 Depart (prog/host.rs:566-700): the checks of contract §5.11 in order; the march's stamina is charged after the bell's clash. */
    Depart(H, d, pv, t) {
      if (!pv) return no('BadAccount');
      return player(H, t, pv, (b, final) => {
        if (!(H.state === 2 || (final && pv.p === H.p && pv.q === H.q))) return no('NotFinal');
        if (!R.residentOk(pv.resolvedNext, b)) return no('NotResident');
        if (!((d.seal[0] & 0x80) !== 0 && (d.seal[0] & 0x40) === 0)) return no('BadData', 'the seal does not begin as a compressed point');
        const hp = hostParts(d.host_id);
        if (!hp || hp.p !== H.p || hp.q !== H.q || hp.site !== H.site || hp.gen !== H.gen) return no('NotOwner');
        const e = entryOf(pv, d.host_id);
        if (!e || e.state !== ES.ROSTER) return no('NotResident');
        if (e.pendOp !== OP.NONE) return no('HostBusy');
        if (inTransit(H, d.host_id)) return no('HostInTransit');
        if (b < e.readyBell) return no('Cooldown', 'the host fought and cannot depart this bell');
        if (R.staminaAt(e.staminaValue, e.staminaBell, b) < DEPART_ST) return no('Cooldown', `a march needs stamina ${DEPART_ST}`);
        if (d.arrive_bell < b + R.MIN_ARRIVAL_LEAD_BELLS || d.arrive_bell > b + R.MAX_ARRIVAL_LEAD_BELLS || d.arrive_bell >= SEASON.endBell) return no('ArrivalBell');
        if (BigInt(d.tip) < TIP_MIN) return no('TipTooLow');
        if (!(d.transit_slot >= 0 && d.transit_slot < R.TRANSIT_SLOTS)) return no('BadData');
        if (H.transit[d.transit_slot]) return no('TransitState', 'that transit record is in use (four marches of a village are out at most)');
        R.touchHolding(H, t);
        const root = toHex(sealRootOf(d.commit, sealCtHash(d.seal)));
        e.pendOp = OP.SPEND; e.pendBell = b; e.opB = DEPART_ST;
        H.transit[d.transit_slot] = { ...FREE_TRANSIT, state: TS.DEPARTED, unit: e.unit, faction: e.faction, originTile: e.tile, originP: pv.p, originQ: pv.q, hostId: BigInt(d.host_id), departBell: b, arriveBell: d.arrive_bell,
          departTs: Math.floor(t), depMass: e.troops, marchStamina: DEPART_ST, dealtBps: R.dealtBps(e.faction, true), sealRoot: root, tip: BigInt(d.tip), flags: TF.FEE | TF.BOND };
        H.escrow += BigInt(d.tip) + BigInt(SEASON.marchFee) + BigInt(SEASON.sealBond);
        H.citizen.arrivals++;
        emit(30, b, { host_id: BigInt(d.host_id), origin_p: pv.p, origin_q: pv.q, origin_tile: e.tile, depart_bell: b, arrive_bell: d.arrive_bell, dep_mass: e.troops, march_stamina: DEPART_ST, tip: BigInt(d.tip),
          seal_root: hexBytes(root), commit: Uint8Array.from(d.commit), seal: Uint8Array.from(d.seal) });
        return done();
      });
    },
  };
  /** The rules-side fields of a village (what `touchHolding` settles), as one object. */
  const pickKernel = H => ({ tier: H.tier, order: H.order, foundedTs: H.foundedTs, foundedDay: H.foundedDay, lastOwnerAction: H.lastOwnerAction, stores: H.stores, production: H.production, upkeep: H.upkeep, queue: H.queue, walls: H.walls, wallsCommittedBefore: H.wallsCommittedBefore, foodShortfall: H.foodShortfall });
  /** The resident checks of Dissolve and Explore (prog/host.rs:117-160 `resident_host`), in their order. */
  function resident(H, id, pv, t, run) {
    if (!pv) return no('BadAccount');
    return player(H, t, pv, (b, final) => {
      const hp = hostParts(id);
      if (!hp || hp.p !== H.p || hp.q !== H.q || hp.site !== H.site || hp.gen !== H.gen) return no('NotOwner');
      if (inTransit(H, id)) return no('HostInTransit');
      if (!(H.state === 2 || (final && pv.p === H.p && pv.q === H.q))) return no('NotFinal');
      if (!R.residentOk(pv.resolvedNext, b)) return no('NotResident');
      const e = entryOf(pv, id);
      if (!e || e.state !== ES.ROSTER) return no('NotResident');
      return run(b, e);
    });
  }

  // ------------------------------------------------------------------ the keeper: Reveal (contract §5.11, prog/reveal.rs)
  /** Reveal: `{ok, i}` or the program's refusal. `plain`, `salt`: bytes; `ctHash`: bytes. */
  function reveal(H, slot, plain, salt, ctHash, t) {
    const tr = H.transit[slot];
    if (!tr || !(tr.state >= 1 && tr.state <= 3)) return no('TransitState');
    if (!K.call('plaintext_validate', { plain, host_id: tr.hostId, arrive_bell: tr.arriveBell }).ok) return no('BadPlaintext', 'the plaintext is not this march\'s order');
    if (toHex(sealRootOf(sealCommit(plain, salt), ctHash)) !== hexOf(tr.sealRoot)) return no('CommitMismatch', 'the material is not what was sealed at departure');
    const p = unpack(plain), arrive = tr.arriveBell, pv = provinces.get(key(p.destP, p.destQ));
    // (lane6-routs: from here on the material is this march's own — a refusal says why it is not let in, and where. A try
    //  after the window closed does not hide why the first one was refused)
    const barred = (code, text, why = code, more = {}) => {
      const id = String(tr.hostId), late = code === 'WindowClosed' || code === 'LatchClosed';
      if (ROUTS && !(late && ROUTS.barred.has(id))) ROUTS.barred.set(id, { why, dest: { p: p.destP, q: p.destQ, tile: p.destTile }, ...more });
      return no(code, text);
    };
    // the window: open until THE anchor's A + W (before the anchor exists nothing closes it)
    if (t >= anchorAt(arrive) && t >= closeAt(arrive)) return barred('WindowClosed', 'the reveal window of the arrival bell has closed');
    if (!pv) return barred('BadAccount', 'the destination is not an opened province');
    if (st.clashes.has(`${pv.p},${pv.q},${arrive}`) || pv.resolvedNext > arrive) return barred('LatchClosed', 'the arrival bell is resolved already');
    // the path: the rules' own walk and price (kernel `path_cost`), its end the destination tile, then the arrival bell
    const dirs = Array.from({ length: p.pathLen }, (_, i) => pathStep(p.path, i));
    const cost = K.call('path_cost', { start: tileHex(tr.originP, tr.originQ, tr.originTile), dirs, unit: tr.unit, seeds: RINGS });
    const dest = tileHex(p.destP, p.destQ, p.destTile);
    if (!cost.ok || !dest || cost.value.end.q !== dest.q || cost.value.end.r !== dest.r) return barred('Path', 'the path does not lead from the host to the destination over passable land');
    if (!K.call('check_arrival_bell', { genesis_ts: GENESIS_TS, depart_ts: tr.departTs, secs: R.travelSecs(tr.faction, cost.value.secs), chosen: arrive }).ok) return barred('ArrivalBell', 'the host cannot be there by that bell');
    const site = siteOfTile(pv, p.destTile), m = site >= 0 ? pv.siteMirror[site] : null;
    if (m && m.state === 1 && m.faction !== tr.faction) {
      if (m.shieldUntilBell > arrive) return barred('Shielded', 'that village is under its founding shield', 'Shielded', { until: m.shieldUntilBell });
      if (H.shieldUntil > bs(arrive) && !(t >= H.lastOwnerAction + R.DORMANT_AFTER)) return barred('Shielded', 'a host of a shielded village may not march on another nation\'s village', 'OwnShield', { until: bellFrom(H.shieldUntil) });
    }
    const mine = slotsOf(pv.p, pv.q, arrive).filter(s => s.faction === tr.faction);
    if (mine.some(s => same(s.hostId, tr.hostId))) return no('AlreadyDone');
    if (mine.some(s => s.citizenTag === H.citizen.tag) || mine.length >= 4) return barred('QuotaRefused', 'the nation\'s arrival slots of that bell are taken (the sample world does not rank and displace)', mine.some(s => s.citizenTag === H.citizen.tag) ? 'SameTurn' : 'NationFull');
    const i = [0, 1, 2, 3].find(x => !mine.some(s => s.i === x));
    slotPut({ p: pv.p, q: pv.q, bell: arrive, faction: tr.faction, i, unit: tr.unit, stance: p.stance, tile: p.destTile, retreatBps: p.retreatBps, hostId: tr.hostId, citizenTag: H.citizen.tag, depMass: tr.depMass, dealtBps: R.dealtBps(tr.faction, true, p.stance),
      ...(proto || SMALL ? { route: routeTiles(tileHex(tr.originP, tr.originQ, tr.originTile), dirs) } : {}) });
    emit(31, bellOf(t), { p: pv.p, q: pv.q, arrive, faction: tr.faction, i, host_id: tr.hostId, tile: p.destTile, stance: p.stance, retreat: p.retreatBps });
    ROUTS?.barred.delete(String(tr.hostId));
    return { ok: true, i };
  }

  // ------------------------------------------------------------------ the keeper: a bell's resolve in one province (contract §5.11, prog/clash.rs, model)
  const RESOLVER = sha256(utf8('wylls-sample-keeper'));
  /** The day's camp check (model: clash_model.rs:291-314), not yet written: `{camp, spawned}` or null when it ran already. */
  function campCheck(pv, b) {
    const day = Math.floor(b / R.BELLS_PER_DAY);
    if (day < pv.camp.nextCheckDay) return null;
    const block = encodeProvince(pv).slice(128, 263);   // TERRAIN ..= SITE_COUNT
    const c = R.campPlace(R.campSeed(block), pv.p, pv.q, { passable: x => passable(pv, x), isSite: x => siteOfTile(pv, x) >= 0 }, day, pv.siteMirror.some((m, s) => s < pv.siteCount && m.state === 1));
    return { camp: c ? { tile: c.tile, state: 1, troops: c.troops, nextCheckDay: day + 1, gen: pv.camp.gen + 1 } : { ...pv.camp, nextCheckDay: day + 1 }, spawned: !!c, day };
  }
  function resolveBell(pv, b, t) {
    campsBefore(pv, b, t);
    const fieldState = territoryFor(pv);
    // GatherClash: each revealed arrival with its host's values after its origin's clash (prog/clash.rs:408-530)
    const recs = new Array(24).fill(null), slots = slotsOf(pv.p, pv.q, b);
    for (const s of slots) {
      const H = holdingOfHost(s.hostId), tr = H?.transit.find(x => x && same(x.hostId, s.hostId) && x.arriveBell === b);
      if (!tr || tr.state === TS.DEPARTED) continue;   // (a departure is always settled by now: its origin resolved the departure bell two bells ago)
      const pos = s.faction * 4 + s.i;
      tr.flags |= TF.GATHERED; tr.destP = pv.p; tr.destQ = pv.q;
      recs[pos] = tr.state === TS.DESTROYED_AT_ORIGIN
        ? { hostId: s.hostId, citizenTag: s.citizenTag, depMass: s.depMass, troops: 0, stamina: 0, retreat: s.retreatBps, dealt: s.dealtBps, faction: s.faction, unit: s.unit, tile: s.tile, stance: s.stance, present: 0, fate: FATE.DESTROYED, troopsAfter: 0 }
        : { hostId: s.hostId, citizenTag: s.citizenTag, depMass: s.depMass, troops: tr.troopsAfter, stamina: R.staminaAt(tr.staminaAfter, tr.departBell + 1, b), retreat: s.retreatBps, dealt: s.dealtBps, faction: s.faction, unit: s.unit, tile: s.tile, stance: s.stance, present: 1, fate: 0, troopsAfter: 0 };
    }
    const present = recs.filter(r => r && r.present === 1).length;
    const check = campCheck(pv, b);
    if (!present && R.triviallyQuiet(check ? { ...pv, camp: check.camp } : pv, b)) {
      // SkipQuiet (contract §5.11): the day's check, the pending changes, nothing else
      if (check) { pv.camp = check.camp; if (check.spawned) emit(43, bellOf(t), { p: pv.p, q: pv.q, tile: check.camp.tile, troops: check.camp.troops, day: check.day }); }
      if (R.settleBell(pv, b) || check?.spawned) pv.rosterEpoch++;
      resolveField(fieldState, pv, b);
      pv.resolvedNext = b + 1;
      return close(pv, b, null);
    }
    // ResolveFromInputs: the kernel builds the clash from the Province before the resolve and the gathered inputs, and resolves it
    const seedHex = seedOf(b, pv.region), seed = hexBytes(seedHex);
    const ci = { p: pv.p, q: pv.q, bell: b, arrivalsMask: 0xffffff, campMask: 0, flags: present ? 0 : 1, nPresent: present, settledMask: 0, arrivals: recs.map(r => (r ? { ...r } : null)), resolver: RESOLVER, resolvedTs: 0 };
    const before = encodeProvince(pv), ciBefore = W.encode('ClashInputs', ci);
    const own = K.call('resolve_from_inputs', { province: before, inputs: ciBefore, bell: b, seed });
    if (!own.ok) throw new Error(`the kernel refused the clash of ${pv.p},${pv.q} at bell ${b}: ${JSON.stringify(own)}`);
    const { outcome, digest } = decodeClashOut(own.value);
    // the write-back is not among the kernel's exports: rules.mjs writes it out from the program's own (frontier-abi
    // clash_model), over the fighters of the page's transcription of the builder, kept only when it resolves to the
    // kernel's very digest
    const campBefore = { ...pv.camp };
    if (check) pv.camp = check.camp;
    const built = buildClashArgs({ province: decodeAccount('Province', encodeProvince(pv)), inputs: decodeAccount('ClashInputs', ciBefore), bell: b, seed });
    const mine = built.ok ? resolveArgs(K, built.args) : null;
    if (!mine?.ok || mine.digest !== digest) throw new Error(`the sample world's reading of the clash of ${pv.p},${pv.q} at bell ${b} differs from the kernel's builder`);
    const arrivals = built.args.arrivals, arrPos = arrivals.map(a => recs.findIndex(r => r && r.present === 1 && same(r.hostId, a.id)));
    const garrisons = built.args.garrisons.map(g => ({ ...g, site: g.faction === R.NEUTRAL && same(g.id, campId(pv.camp.gen)) ? R.CAMP_SITE : hostParts(g.id).site }));
    const camp = { ...pv.camp };
    // (solo-war-p2: a marked nation's defence and the joint attacks' arrivals — pactworld.mjs before / after)
    const pactSnap = PACT?.before(pv, b) ?? null;
    const ap = R.applyOutcome(pv, { bell: b, residents: built.args.residents, arrivals, garrisons, arrPos, camp }, outcome, { withdrawalRestarts: !!proto });
    PACT?.after(pv, b, pactSnap, recs);
    if (DIP && DIP.start !== null) diploClash(b, built.args.residents, built.args.arrivals, outcome.fighters);
    if (STOOD) for (const { tile, ...x } of stoodOf({ residents: built.args.residents, arrivals, fighters: outcome.fighters, foes: (m, n) => m !== n && !atPeace(m, n, b) && !PACT?.state.over.some(x => (x.a === m && x.b === n) || (x.a === n && x.b === m)) })) {   // (nor one whose pact ran out as this turn began: it held for this battle — pactworld.mjs `over`)
      const at = { p: pv.p, q: pv.q, tile }, id = hostParts(BigInt(x.host));
      STOOD.push({ ...x, village: `${id.p},${id.q},${id.site}`, bell: b, told: bellOf(t), at, ...whatAt(at) });
    }
    R.settleBell(pv, b);
    const battleTiles = [...built.args.residents, ...built.args.arrivals].filter(f => outcome.fighters.some(x => same(x.id, f.id) && x.engaged)).map(f => f.tile);
    resolveField(fieldState, pv, b, { battleTiles,
      arrivedHostIds: outcome.fighters.filter(f => f.arrival && f.fate.kind === 'Stays').map(f => f.id),
      withdrawnHostIds: outcome.fighters.filter(f => f.fate.kind !== 'Stays').map(f => f.id) });
    pv.rosterEpoch++;
    pv.resolvedNext = b + 1;
    pv.lastDigest = digest;
    pv.resolveSummary = { bell: b, engagements: outcome.engagements, arrivals: present, destroyed: ap.destroyed, bounced: ap.bounced, resolver: RESOLVER.slice(0, 8) };
    ci.arrivals.forEach((r, k) => { if (r && r.present === 1) { r.fate = ap.fates[k]; r.troopsAfter = ap.troopsAfter[k]; } });
    Object.assign(ci, { flags: ci.flags | 2, campMask: ap.campMask, resolvedTs: Math.floor(t - GENESIS_TS) });
    const lb = bellOf(t);
    if (check?.spawned) emit(43, lb, { p: pv.p, q: pv.q, tile: check.camp.tile, troops: check.camp.troops, day: check.day });
    if (ap.campCleared) emit(43, lb, { p: pv.p, q: pv.q, tile: campBefore.state === 1 && !check?.spawned ? campBefore.tile : camp.tile, troops: 0, day: Math.floor(b / R.BELLS_PER_DAY) });
    const fates = new Uint8Array(9);
    ap.fates.forEach((v, k) => { for (let x = 0; x < 3; x++) if ((v >> x) & 1) { const bit = 3 * k + x; fates[bit >> 3] |= 1 << (bit % 8); } });
    const inputDigest = toHex(sha256(utf8('PSF-CLASH-INPUT-v1'), le32(b), seed, before.slice(296, 3800), ciBefore.slice(96, 1056)));
    emit(41, lb, { p: pv.p, q: pv.q, bell: b, outcome_digest: hexBytes(digest), input_digest: hexBytes(inputDigest), engagements: outcome.engagements, fates });
    const ciAfter = W.encode('ClashInputs', ci), region = pv.region;
    st.clashes.set(`${pv.p},${pv.q},${b}`, ci);
    st.reports.set(`${pv.p},${pv.q},${b}`, { v: 1, key: `ci:${pv.p},${pv.q},${b}`, bell: b, province: [pv.p, pv.q], slot: slotNow(), inputs_b64: toBase64(ciAfter), seed: seedHex, province_before_b64: toBase64(before),
      anchor: { key: `an:${b},${region}`, A: anchorAt(b), round: Number(tlockRound(CLOCK.drand, GENESIS_TS, b)) }, cache: { key: `sd:${b},${region},0`, nonce: 0 }, archive: null, outcomeDigest: digest, inputDigest,
      decoded: { fighters: [], engagements: outcome.engagements, fates: ap.fates }, heraldCheck: 'match', builder: 'kernel', recomputedDigest: digest, checkError: null,
      // (what of this resolve the kernel does not export, said in the record itself)
      sample: 'the clash is the rules kernel\'s (resolve_from_inputs); its write-back into the Province is the sample world\'s transcription of the program\'s (frontier-abi clash_model apply, settle_bell)' });
    campsAfter(pv, b, t, ap, ci, campBefore);
    return close(pv, b, ciAfter);
  }
  /** The bell's own file of the province (immutable from now on, as the herald closes a bell): the Province after it, its arrival slots, its ClashInputs. */
  function close(pv, b, inputs) {
    st.closed.set(`${pv.p},${pv.q},${b}`, { ...(territory ? { sampleTerritory: territoryOf(pv) } : {}), bytes: toBase64(encodeProvince(pv)), slots: slotsOf(pv.p, pv.q, b).map(slotJson), inputs: inputs ? toBase64(inputs) : null });
    const old = `${pv.p},${pv.q},${b - LIVE.KEEP_BELLS}`;
    if (st.closed.get(old) && !st.closed.get(old).inputs) st.closed.delete(old);
  }

  // ------------------------------------------------------------------ the keeper: settles (prog/host.rs, prog/clash.rs, prog/transit.rs, prog/holding.rs)
  const all = () => [...holdings.values()];
  /** SettleDeparture (prog/host.rs:705-790): the departed entry's values after its origin's clash move into the transit record; the entry is freed. */
  function settleDepartures(t) {
    for (const H of all()) H.transit.forEach(tr => {
      if (!tr || tr.state !== TS.DEPARTED) return;
      const pv = provinces.get(key(tr.originP, tr.originQ));
      if (pv.resolvedNext <= tr.departBell) return;
      const e = entryOf(pv, tr.hostId);
      if (!e || e.state !== ES.DEPARTED) return;
      const destroyed = e.troops < R.DESTROYED_BELOW;
      Object.assign(tr, { troopsAfter: destroyed ? 0 : e.troops, staminaAfter: R.staminaAt(e.staminaValue, e.staminaBell, tr.departBell + 1), readyBellOff: Math.max(0, e.readyBell - tr.departBell), state: destroyed ? TS.DESTROYED_AT_ORIGIN : TS.SETTLED });
      R.clearEntry(e);
      pv.rosterEpoch++;
      emit(32, bellOf(t), { host_id: tr.hostId, troops_after: tr.troopsAfter, stamina_after: tr.staminaAfter, destroyed: destroyed ? 1 : 0 });
    });
  }
  /** The return settle (prog/clash.rs:1527-1620): hosts that left a province (Dissolve, a bounced resident) give their troops back to their village's reserve. */
  function settleReturns(t) {
    for (const pv of provinces.values()) for (const e of pv.entries) {
      if (e.state !== ES.DEPARTED || e.pendOp !== OP.LEAVE) continue;
      const H = holdingOfHost(e.id);
      if (H) H.reserve[e.unit] += Math.floor(e.troops / MILLI);
      emit(32, bellOf(t), { host_id: e.id, troops_after: e.troops, stamina_after: e.staminaValue, destroyed: 2 });
      R.clearEntry(e);
      pv.rosterEpoch++;
    }
  }
  /** `return_home` (prog/transit.rs:441-512): a muster-pending entry at the village when an entry and the caps allow, else the reserve. */
  function returnHome(H, tr, troops, stamina, staminaBell, nowBell) {
    if (troops < R.DESTROYED_BELOW) return;
    const pv = provinces.get(key(H.p, H.q)), roster = pv.entries.filter(e => e.state === ES.ROSTER || e.state === ES.MUSTER_PENDING), i = pv.entries.findIndex(e => e.state === ES.FREE);
    if (roster.length >= R.PROVINCE_HOST_CAP || roster.filter(e => e.faction === tr.faction).length >= R.FACTION_RESIDENT_CAP || i < 0) { H.reserve[tr.unit] += Math.floor(troops / MILLI); return; }
    pv.entries[i] = entry({ id: tr.hostId, faction: tr.faction, unit: tr.unit, tile: H.tile, state: ES.MUSTER_PENDING, troops, staminaValue: stamina, staminaBell, dealtBps: R.dealtBps(tr.faction, false),
      readyBell: Math.max(tr.departBell + tr.readyBellOff, nowBell + 1), fromBell: nowBell + 1 });
    pv.rosterEpoch++;
  }
  /** (lane6-castle) The last turn whose arrivals are still fought: the war is judged after that turn's battles (goalJudge). */
  function lastArrival() { return WAR ? GOAL.posted + WAR.matchBells : Infinity; }
  /** (lane6-castle) Two nations with a pact that stands: their hosts do not fight. */
  const atPeace = (m, n, b) => !!PACT?.record(b).pacts.some(x => (x.a === m && x.b === n) || (x.a === n && x.b === m));
  /**
   * (lane6-castle) The AI nations' hosts on their way to a castle the player's nation holds, as far as it may see them
   * (demodefence.mjs inboundOf: the rule of a village's incoming columns). In sight is what the player's map shows, no more: its
   * village, land and standing hosts (map/viewer.mjs surveyInput) and an ALLY's villages as the map draws them (app.mjs allyAnchors:
   * the overviews' sites, at tier 0) — never a truce's, nor a nation-mate's. A person's march (a room) is not listed: sealed.
   */
  function castleInbound(b) {
    // (a host that comes under a pact — a joint attack's, on a castle the player took first — is no enemy; `end`: at its arrival)
    const n = GOAL.player, pacts = PACT?.record(b).pacts ?? [], friend = (m, at) => pacts.some(x => ((x.a === m && x.b === n) || (x.a === n && x.b === m)) && at < x.end);
    const castles = castlesNow().filter(c => c.holder === n), hex = x => tileHex(x.p, x.q, x.tile), last = lastArrival();
    const allies = pacts.filter(x => x.kind === 'ally' && (x.a === n || x.b === n)).map(x => (x.a === n ? x.b : x.a));
    if (n === null || !castles.length) return [];
    const marches = [];
    for (const H of all()) if (H.faction !== n && aiNation(H.faction)) for (const x of H.plans) {
      const tr = H.transit[x.slot];
      if (!tr || !same(tr.hostId, x.host) || x.arrive < b || x.arrive > last || friend(H.faction, x.arrive)) continue;
      const d = unpack(x.plain), m = tr.state === TS.DEPARTED ? tr.depMass : tr.troopsAfter;
      marches.push({ nation: H.faction, host: String(x.host), troops: Math.floor(m / MILLI), arrive: x.arrive, from: { p: tr.originP, q: tr.originQ, tile: tr.originTile }, dest: { p: d.destP, q: d.destQ, tile: d.destTile } });
    }
    if (!marches.length) return [];
    let eyes = null;
    const sees = at => {
      eyes ??= [...(ME ? [[hex(ME), SMALL ? SS.smallSight(ME.tier ?? 0, SMALL) : SIGHT.village(ME.tier ?? 0)]] : []),
        ...nationAnchors({ villages: [...held].flatMap(([k, own]) => own.flatMap((f, s) => (allies.includes(f) ? [{ p: provinces.get(k).p, q: provinces.get(k).q, tile: provinces.get(k).sites[s], tier: 0 }] : []))) }).map(a => [a, a.radius]),
        ...(SMALL && ME ? [...LAND.tiles.values()].map(x => [hex(x), SMALL.ownTileSight]) : []),
        ...[...provinces.values()].flatMap(pv => pv.entries.filter(e => e.state === ES.ROSTER && e.troops > 0 && holdingOfHost(e.id) === ME).map(e => [tileHex(pv.p, pv.q, e.tile), e.unit === R.SCOUT ? SIGHT.scout : SIGHT.host]))];
      const h = hex(at);
      return eyes.some(([x, far]) => hexDistance(x.q, x.r, h.q, h.r) <= far);
    };
    // (a host ordered away stays in the roster until its turn is resolved: it guards nothing any more)
    const leaving = id => { const H = holdingOfHost(id); return !!H && inTransit(H, id); };
    const guard = c => Math.floor(provinces.get(key(c.p, c.q)).entries.filter(e => e.state === ES.ROSTER && e.tile === c.tile && e.faction === n && !leaving(e.id)).reduce((a, e) => a + e.troops, 0) / MILLI);
    return inboundOf({ marches, castles, nation: n, now: b, turns: FOG_RULES.incomingTurns, sees, guard });
  }
  /** (lane6-routs) What stands on a tile, as every player may read it: another nation's flag castle or village (`nation`: whose), the unexplored marker, else land. */
  function whatAt({ p, q, tile }) {
    const c = GOAL?.castles.find(x => x.p === p && x.q === q && x.tile === tile), pv = provinces.get(key(p, q)), k = pv ? siteOfTile(pv, tile) : -1, m = k >= 0 ? pv.siteMirror[k] : null, u = EXP?.marker;
    return c ? { what: 'castle', whose: c.nation } : m && m.state === 1 ? { what: 'village', whose: m.faction } : u && u.p === p && u.q === q && u.tile === tile ? { what: 'marker' } : { what: 'land' };
  }
  /** SettleTransit (contract §5.11, prog/transit.rs): `{ok}` or the program's refusal. The seal is taken as valid (SIMPLER). */
  function settleTransit(H, slot, t) {
    const tr = H.transit[slot];
    if (!tr) return no('TransitState');
    if (tr.state === TS.DEPARTED) return no('DepartureUnsettled');
    const b = tr.arriveBell, nowBell = bellOf(t), gathered = (tr.flags & TF.GATHERED) !== 0;
    if (t < closeAt(b) + 600) return no('TooEarly');
    const pv = gathered ? provinces.get(key(tr.destP, tr.destQ)) : null;
    if (pv && pv.resolvedNext <= b) return no('TooEarly');
    const ci = pv ? st.clashes.get(`${pv.p},${pv.q},${b}`) : null, pos = ci ? ci.arrivals.findIndex(r => r && same(r.hostId, tr.hostId)) : -1, rec = pos >= 0 ? ci.arrivals[pos] : null;
    let outcome, troops = 0;
    if (tr.state === TS.DESTROYED_AT_ORIGIN) outcome = OUTCOME.DESTROYED;
    else if (rec && rec.present === 1) {
      outcome = rec.fate - 1; troops = rec.troopsAfter;
      if (rec.fate === FATE.BOUNCED || rec.fate === FATE.RETREATED) returnHome(H, tr, rec.troopsAfter, rec.stamina, b, nowBell);
      ci.settledMask |= 1 << pos;
      // the camp's Works: the arrival at the lowest position of the camp mask that stays (prog/transit.rs, v1.7)
      const win = [...Array(24).keys()].find(k => (ci.campMask >> k) & 1);
      if (win === pos && rec.fate === FATE.STAYS) H.citizen.works += R.WORKS_CAMP;
      // (the prototype of the banner rule only: the trail of a host that stays, from the route its Reveal carried)
      if (proto && rec.fate === FATE.STAYS) proto.arrived(pv, tr.hostId, slotsOf(pv.p, pv.q, b).find(s => same(s.hostId, tr.hostId))?.route ?? null);
      // (small-start: a march that arrived — it stays at its destination — gives its village a free tile)
      if (SMALL && rec.fate === FATE.STAYS) { const sl = slotsOf(pv.p, pv.q, b).find(s => same(s.hostId, tr.hostId)); autoMarch(H, { p: pv.p, q: pv.q, tile: sl?.tile ?? rec.tile }, sl?.route ?? [], t); }
    } else {
      // no slot in a resolved set: never revealed (or the reveal was refused): routed, half its troops, no stamina
      outcome = OUTCOME.ROUTED; troops = R.routSurvivors(tr.troopsAfter);
      returnHome(H, tr, troops, 0, nowBell, nowBell);
      if (ROUTS) {
        const x = ROUTS.barred.get(String(tr.hostId));
        ROUTS.log.push({ village: `${H.p},${H.q},${H.site}`, host: String(tr.hostId), unit: tr.unit, sent: Math.floor(tr.troopsAfter / MILLI), left: troops < R.DESTROYED_BELOW ? 0 : Math.floor(troops / MILLI),
          bell: b, told: nowBell, why: x?.why ?? 'Unopened', at: x?.dest ?? null, ...(x ? (({ what, whose }) => ({ what, ...(whose !== undefined ? { nation: whose } : {}) }))(whatAt(x.dest)) : {}), ...(x?.until !== undefined ? { until: x.until } : {}) });
        ROUTS.barred.delete(String(tr.hostId));
      }
    }
    H.escrow -= BigInt(tr.tip) + BigInt(SEASON.marchFee) + BigInt(SEASON.sealBond);
    if (H.escrow < 0n) H.escrow = 0n;
    const mine = pv ? slotsOf(pv.p, pv.q, b).find(s => same(s.hostId, tr.hostId)) : null;
    if (mine) mine.settled = true;
    H.transit[slot] = null;
    emit(34, nowBell, { host_id: tr.hostId, outcome, seal_code: 0, troops, tip: BigInt(tr.tip), fee: BigInt(SEASON.marchFee), bond: BigInt(SEASON.sealBond) });
    return { ok: true, outcome };
  }
  /** SettleExplore (prog/holding.rs:905-995): 4 Works a tile while the citizen's floor lasts, then with chance one half by the bell's seed. */
  function settleExplore(H, t) {
    const x = H.explore;
    if (!x) return no('AlreadyDone');
    if (t < seedAt(x.bell)) return no('SeedNotReady');
    const seedBytes = hexBytes(seedOf(x.bell, regionOf(x.p, x.q))), per = [0, 0];
    let total = 0, floorUsed = 0, n = 0;
    x.tiles.forEach((tile, i) => {
      if (tile === NO_TILE) return;
      const floor = H.citizen.exploresFloorLeft > 0;
      if (floor) { H.citizen.exploresFloorLeft--; floorUsed++; }
      per[i] = R.exploreRoll(seedBytes, x.p, x.q, tile, x.host, floor);
      total += per[i]; n++;
    });
    H.citizen.works += total; H.citizen.explores += n;
    H.explore = null;
    const w = new Uint8Array(8), dv = new DataView(w.buffer);
    dv.setUint32(0, per[0], true); dv.setUint32(4, per[1], true);
    emit(27, bellOf(t), { host_id: x.host, works_per_tile: w, works: total, floor_used: floorUsed });
    return { ok: true, works: total };
  }

  // ------------------------------------------------------------------ the neighbours' orders (through the same Depart and Reveal)
  function npcOrders(b, t) {
    for (const n of st.npc) {
      if (n.at > b) continue;
      const H = n.H, at = [...provinces.values()].find(pv => entryOf(pv, n.id));
      const e = at && entryOf(at, n.id);
      if (!e) { if (!inTransit(H, n.id)) n.at = Infinity; continue; }   // lost: it marches no more
      // (a neighbour gives no order the program would refuse: it waits while its host forms, rests or its province lags)
      if (e.state !== ES.ROSTER || e.pendOp !== OP.NONE || inTransit(H, n.id) || b < e.readyBell || R.staminaAt(e.staminaValue, e.staminaBell, b) < DEPART_ST || !R.residentOk(at.resolvedNext, b)) continue;
      // out: an open tile of the viewer's province nobody stands on; home: its own village
      let dest, plan = null;
      // (walletless demo, `nations`: the neighbours march into the viewer's own province once there is one — the one
      //  the guest's first village was placed in —, else, or when it is out of a march's reach, the fixture's home)
      const fields = humans.size ? [home] : (nations && ME && !(ME.p === home.p && ME.q === home.q) ? [provinces.get(key(ME.p, ME.q)), home] : [home]);
      for (const field of n.out ? fields : [null]) {
        if (field) {
          // (nor where another neighbour is already bound: the script stands in for people who would not walk into each other)
          const taken = new Set([...field.entries.filter(x => x.state !== ES.FREE).map(x => x.tile), ...all().flatMap(X => X.plans.map(x => unpack(x.plain))).filter(x => x.destP === field.p && x.destQ === field.q).map(x => x.destTile),
            ...[...st.slots.values()].flat().filter(x => x.p === field.p && x.q === field.q && x.bell >= field.resolvedNext).map(x => x.tile)]);
          const cands = [...Array(61).keys()].filter(x => passable(field, x) && siteOfTile(field, x) < 0 && !(field.camp.state === 1 && field.camp.tile === x) && !taken.has(x));
          dest = cands.length ? { p: field.p, q: field.q, tile: cands[pick(cands.length, 'npc-tile', n.id.toString(), b)] } : null;
        } else dest = { p: H.p, q: H.q, tile: H.tile };
        if (!dest || (dest.p === at.p && dest.q === at.q && dest.tile === e.tile)) { plan = null; continue; }
        plan = K.call('plan_path', { start: tileHex(at.p, at.q, e.tile), dest: tileHex(dest.p, dest.q, dest.tile), unit: e.unit, blocked: [], seeds: RINGS });
        if (plan.ok && plan.value && plan.value.dirs.length <= R.MAX_PATH_STEPS) break;
        plan = null;
      }
      if (!dest || (dest.p === at.p && dest.q === at.q && dest.tile === e.tile)) { n.out = !n.out; n.at = b + 1; continue; }
      if (!plan) { n.at = b + 1; continue; }
      const early = K.call('earliest_arrival_bell', { genesis_ts: GENESIS_TS, depart_ts: Math.floor(t), secs: R.travelSecs(e.faction, plan.value.secs) }).value;
      const arrive = Math.max(b + R.MIN_ARRIVAL_LEAD_BELLS, early) + pick(2, 'npc-late', n.id.toString(), b);
      const slot = H.transit.findIndex(x => !x), path = encodePath(plan.value.dirs);
      const plain = pack({ version: 1, hostId: n.id, arriveBell: arrive, destP: dest.p, destQ: dest.q, destTile: dest.tile, stance: 0, retreatBps: 0, pathLen: path.pathLen, path: path.path });
      const salt = rng('npc-salt', n.id.toString(), b), seal = Uint8Array.from({ length: 165 }, (_, i) => (i === 0 ? 0x80 | (salt[1] & 0x1f) : salt[i % 32] ^ i));
      const r = ORDER.Depart(H, { host_id: n.id, commit: sealCommit(plain, salt), seal, arrive_bell: arrive, tip: TIP_MIN, transit_slot: slot }, at, t);
      st.npcLog.push({ host: n.id, bell: b, ok: r.ok, code: r.code ?? null, arrive, dest });
      if (!r.ok) { n.at = b + 1; continue; }
      H.plans.push({ slot, plain, salt, ctHash: sealCtHash(seal), arrive, host: n.id });
      // it rests where it arrives until its stamina carries another march (74 of 120, one a turn), then goes the other way
      n.out = !n.out;
      n.at = arrive + 30 + pick(6, 'npc-rest', n.id.toString(), b);
    }
  }
  /**
   * (lane6-asleep) What opens the player's own marches, left with the world by the page when each was sent (keepRoute):
   * `[{slot, host, arrive, plain, salt, ctHash}]`. Kept apart from the villages' `plans`, which the other nations' script
   * reads: nothing in the world looks at these before their arrival turn's anchor.
   */
  let KEPT = [];
  /** The keeper opens what the round of the arrival bell's end unlocks: the neighbours' marches (the world wrote their orders, so it can). */
  function npcReveals(b, t) {
    for (const H of all()) {
      for (const x of H.plans.filter(x => x.arrive === b)) { const r = reveal(H, x.slot, x.plain, x.salt, x.ctHash, t); reveals.push({ host: x.host, bell: bellOf(t), ok: r.ok, code: r.code ?? null, by: 'keeper' }); }
      H.plans = H.plans.filter(x => x.arrive !== b);
    }
    // (lane6-asleep) the player's own marches the page did not open itself: hidden in a back tab, or its phone locked
    for (const x of KEPT.filter(x => x.arrive === b)) {
      const tr = ME?.transit[x.slot];
      if (!tr || !same(tr.hostId, x.host) || tr.arriveBell !== b || [...st.slots.values()].some(l => l.some(s => same(s.hostId, x.host) && s.bell === b))) continue;
      const r = reveal(ME, x.slot, x.plain, x.salt, x.ctHash, t);
      reveals.push({ host: x.host, bell: bellOf(t), ok: r.ok, code: r.code ?? null, by: 'keeper' });
    }
    KEPT = KEPT.filter(x => x.arrive > b);
  }
  /** The tiles a march enters before its last, nearest the arrival first: `[{p, q, tile}]` (the prototype's trail is cut from it). */
  function routeTiles(start, dirs) {
    const out = [];
    let h = { q: start.q, r: start.r };
    dirs.forEach((d, i) => { h = { q: h.q + DIRECTIONS[d][0], r: h.r + DIRECTIONS[d][1] }; if (i < dirs.length - 1) { const l = locate(h.q, h.r); out.unshift({ p: l.p, q: l.q, tile: l.idx }); } });
    return out;
  }
  /** One march of a neighbour's host, ordered by a script through the same Depart (the keeper reveals it when its arrival turn has ended): `{ok, arrive}` or why not. */
  function scriptMarch(H, id, at, e, dest, b, t) {
    const plan = K.call('plan_path', { start: tileHex(at.p, at.q, e.tile), dest: tileHex(dest.p, dest.q, dest.tile), unit: e.unit, blocked: [], seeds: RINGS });
    if (!plan.ok || !plan.value || plan.value.dirs.length > R.MAX_PATH_STEPS) return { ok: false, code: 'Path' };
    const early = K.call('earliest_arrival_bell', { genesis_ts: GENESIS_TS, depart_ts: Math.floor(t), secs: R.travelSecs(e.faction, plan.value.secs) }).value;
    const arrive = Math.max(b + R.MIN_ARRIVAL_LEAD_BELLS, early), slot = H.transit.findIndex(x => !x), path = encodePath(plan.value.dirs);
    if (slot < 0) return { ok: false, code: 'TransitState' };
    const plain = pack({ version: 1, hostId: id, arriveBell: arrive, destP: dest.p, destQ: dest.q, destTile: dest.tile, stance: 0, retreatBps: 0, pathLen: path.pathLen, path: path.path });
    const salt = rng('script-salt', id.toString(), b), seal = Uint8Array.from({ length: 165 }, (_, i) => (i === 0 ? 0x80 | (salt[1] & 0x1f) : salt[i % 32] ^ i));
    const r = ORDER.Depart(H, { host_id: id, commit: sealCommit(plain, salt), seal, arrive_bell: arrive, tip: TIP_MIN, transit_slot: slot }, at, t);
    if (r.ok) H.plans.push({ slot, plain, salt, ctHash: sealCtHash(seal), arrive, host: id });
    return r.ok ? { ok: true, arrive } : r;
  }
  // ------------------------------------------------------------------ the prototype of the banner rule (off unless `claims`)
  const proto = claims && land ? createClaims({
    options: typeof claims === 'object' ? claims : {}, provinces, holdings, home, HOME, me: () => ME, st, pick, startTurn: LIVE.TURN, neighbours, viewer, K, RINGS, SEASON, R, quotaReset: () => GENESIS_TS + (st.quota.day + 1) * R.DAY,
    now, bellOf, slotNow, player, done, no, entryOf, inTransit, holdingOfHost, scriptMarch, routeTiles, wall, landMs,
    /** A record of the prototype in the world's log (served by /h/events as `kind: 'PROTO_LAND', proto: true`). */
    log: rec => { st.log.push({ seq: BASE_SEQ + st.log.length, slot: slotNow(), kind: 'PROTO_LAND', bell: rec.turn, fields: rec, proto: true, body: null }); },
    /** One more host standing at a neighbour's village (the script's own). */
    addHost: (H, seq, unit, troops) => { const id = hostId({ p: H.p, q: H.q, site: H.site, gen: 0, seq }); put(provinces.get(key(H.p, H.q)), { id, faction: H.faction, unit, tile: H.tile, state: ES.ROSTER, troops: troops * MILLI, staminaValue: R.STAMINA_CAP, staminaBell: BELL, dealtBps: R.dealtBps(H.faction, false), readyBell: 30, fromBell: 30 }); return id; },
    startRoute: stage === 'holding' ? { host: HOSTS.marching, route: routeTiles(tileHex(HOME.p, HOME.q, HOME.tile), [...W.MARCH_DIRS]) } : null,
  }) : null;
  // the neighbour's march that is on its way when the world starts: ordered during the turn before
  if (st.npc.some(n => n.at < LIVE.TURN)) npcOrders(LIVE.TURN - 1, bs(LIVE.TURN - 1) + LIVE.NPC_AT);

  // ------------------------------------------------------------------ the agenda: what is due, in the order of its time
  const STEPS = [
    ['anchor', anchorAt, (b, t) => npcReveals(b, t)],
    ['transit', transitAt, (b, t) => { for (const H of all()) H.transit.forEach((tr, i) => { if (tr && tr.arriveBell === b && tr.state !== TS.DEPARTED) settleTransit(H, i, t); }); }],
    ['resolve', resolveAt, (b, t) => {
      if (b >= SEASON.endBell) return;   // no bell at or after the season's end is resolved (contract §5.11)
      for (const pv of [...provinces.values()].sort((x, y) => x.p - y.p || x.q - y.q)) if (pv.resolvedNext === b) { resolveBell(pv, b, t); proto?.keeper(pv); }
      settleDepartures(t); settleReturns(t);
      for (const H of all()) if (H.explore && H.explore.bell <= b) settleExplore(H, t);
      goalJudge(b, t); PACT?.frame(b);
    }],
    ['npc', b => bs(b) + LIVE.NPC_AT, (b, t) => { npcOrders(b, t); proto?.script(b, t); goalWave(b, t); warGuards(b); scienceStep(b, t); econOpen(b, t); econStep(b, t); exploreStep(b, t); diploStep(b, t); PACT?.step(b, t); }],
    // (`landUpkeep`: once a turn, after the turn's resolve, as a keeper settles the land's upkeep)
    ...(landUpkeep ? [['land', b => bs(b) + LIVE.NPC_AT + 10, (b, t) => { settleLand(b, t); npcClaims(b, t); }]] : []),
    // (small-start: the buildings done since the last look give their free tiles — ten looks a turn, at fixed world times,
    //  so a read never moves a tile: step n is turn ⌊n/10⌋, 60 game seconds apart)
    ...(SMALL ? [['grow', n => bs(Math.floor(n / 10)) + (n % 10) * 60 + 7, (n, t) => autoBuildings(t)]] : []),
  ];
  // what happened before the world starts has happened: each step begins at the first bell whose time is still to come
  for (const [name, at] of STEPS) { let b = LIVE.TURN - 6; while (at(b) <= START) b++; st.next[name] = b; }
  // (fix-tg11-since: the land of every province is made with the world, not at its first read)
  for (const pv of provinces.values()) territoryFor(pv);
  /** Bring the world up to the clock: every step that is due, in time order; the quota's day. */
  function settle() {
    const t = now();
    for (;;) {
      let best = null;
      for (const [name, at, run] of STEPS) { const b = st.next[name], when = at(b); if (when <= t && (!best || when < best.when)) best = { name, b, when, run }; }
      if (!best) break;
      st.next[best.name] = best.b + 1;
      best.run(best.b, best.when);
    }
    // the relay's quota: 40 a game day, unused allowance carried up to 60 (gateway src/frontier/quota.mjs)
    const day = Math.floor(bellOf(t) / R.BELLS_PER_DAY);
    while (st.quota && st.quota.day < day) { st.quota.day++; st.quota.left = Math.min(60, st.quota.left + 40); }
    return t;
  }

  // A person's build, train, harvest or muster, applied to that nation's own village (the same village on every browser).
  // (room-order-checks) `dry`: the same program checks, nothing written — the order's pre-check on the asker's own world
  // (room-queue-sum, owner Q-ROC-1 (a)) `sh`: a dry run's scratch copy of the nation's budgets (shadowKernel): the order is
  // judged as this turn's queued orders before it left the village, and, when it passes, leaves its own spending there
  liveActImpl = function (nation, order, t, dry = false, sh = null) {
    const H = homes.get(nation);
    if (!H || !order) return { ok: false, code: 'NoVillage' };
    const pv = provinces.get(key(H.p, H.q));
    const D = dry ? { dry: true, ...(sh ? { sh } : {}) } : {};
    if (order.do === 'plot') {
      const item = Number(order.item), ctx = dry && sh?.plots ? { ...plotCtx(H, t), plots: sh.plots } : plotCtx(H, t);
      const j = order.best === true ? (PL.bestPlot(item, ctx) ?? { ok: false, code: 'NoPlot' }) : PL.plotJudge(item, { p: Number(order.p), q: Number(order.q), tile: Number(order.tile) }, ctx);
      if (!j.ok) return { ok: false, code: 'PlotRule', refused: j.code };
      if (dry) { if (sh) sh.plotNext = { item, p: j.p, q: j.q, tile: j.tile }; return { ok: true, dry: true }; }
      H.plotNext = { item, p: j.p, q: j.q, tile: j.tile };
      return { ok: true, item, p: j.p, q: j.q, tile: j.tile };
    }
    if (order.do === 'build') return ORDER.Build(H, { item: Number(order.item), ...D }, pv, t);
    if (order.do === 'train') return ORDER.Train(H, { unit: Number(order.unit), n: Number(order.n), ...D }, pv, t);
    if (order.do === 'harvest') return ORDER.Harvest(H, { ...D }, pv, t);
    if (order.do === 'muster') return ORDER.Muster(H, { unit: Number(order.unit), troops: Number(order.troops), tile: Number(order.tile), ...D }, pv, t);
    return { ok: false, code: 'BadData' };
  };
  // A first-home development world uses the existing signed Join / PlaceHome
  // shapes. One wallet, one grant; the selected nation determines the wedge.
  function startOrder(name, d, acc, t) {
    if (!opening) return null;
    const b = bellOf(t);
    if (name === 'Join') {
      if (JOINED || ME) return no('AlreadyJoined');
      if (acc.wallet !== viewer.wallet || acc.citizen !== viewer.citizen || !(d.faction >= 0 && d.faction < 6) || Number(d.session_expiry) <= t) return no('BadData');
      JOINED = { ...W.citizenValues(viewer, 'joined'), faction: d.faction, session: Uint8Array.from(d.session), sessionExpiry: Number(d.session_expiry), joinBell: b };
      viewerSession = toBase58(d.session);
      emit(10, b, { wallet: fromBase58(viewer.wallet), faction: d.faction, session: d.session, expiry: d.session_expiry });
      return done();
    }
    if (name === 'SetSession') {
      if (!JOINED) return no('NotJoined');
      if (acc.citizen !== viewer.citizen || Number(d.expiry) <= t) return no('BadData');
      JOINED.session = Uint8Array.from(d.session); JOINED.sessionExpiry = Number(d.expiry);
      viewerSession = toBase58(d.session);
      emit(11, b, { session: d.session, expiry: d.expiry });
      return done();
    }
    if (name === 'PlaceHome') {
      if (!JOINED) return no('NotJoined');
      if (ME || (JOINED.flags & 32)) return no('HomeAlreadyGranted');
      const pv = provinces.get(key(d.p, d.q));
      if (!pv || pv.ring < 2 || wedgeOf(d.p, d.q) !== JOINED.faction || acc.province !== A.of('Province', d) || acc.holding !== A.of('Holding', d)) return no('BadAccount');
      if (!(d.site >= 0 && d.site < pv.siteCount) || pv.siteMirror[d.site].state !== 0 || pv.sites[d.site] === pv.camp.tile && pv.camp.state === 1) return no('SiteOccupied');
      const k = R.foundHolding(t, Math.floor((t - GENESIS_TS) / R.DAY));
      ME = village({ p: d.p, q: d.q, site: d.site, faction: JOINED.faction, tier: 0, k, state: 2, ticketBell: b, finalTs: t, hostSeq: 0 });
      addFish(ME, ME);
      ME.flags = 2; ME.citizen.flags |= 32; ME.gen = pv.siteMirror[d.site].gen;
      JOINED.flags = ME.citizen.flags; land = true;
      if (GOAL && GOAL.posted === null) { GOAL.posted = b; GOAL.player = ME.faction; GOAL.log.push({ bell: b, kind: 'posted', player: ME.faction }); if (SCI) scienceStart(b, t); if (ECO) econStart(b, t); if (EXP) exploreStart(b, t); if (DIP) diploStart(b, t); }
      emit(17, b, { p: ME.p, q: ME.q, site: ME.site, citizen_tag: VIEWER_TAG, gen: ME.gen, final_ts: t });
      return done();
    }
    return null;
  }

  // ------------------------------------------------------------------ the relay
  const answer = r => ({ status: 200, body: r });
  /** The relay's allowance as it answers it: `{left, resetsAt}`; `{}` where there is none (QUOTA). */
  const quotaNow = () => (st.quota ? { left: st.quota.left, resetsAt: GENESIS_TS + (st.quota.day + 1) * R.DAY } : {});
  /** POST /f/relay: the checks of the real relay that need no chain, then the instruction as the program runs it. */
  async function sponsor(body) {
    if (keyless) return answer({ ok: false, code: 'RelayRejected', error: 'relay refused: this keyless sample world signs nothing (workstream 07)' });
    const fk = await fee();
    let tx, shape;
    try {
      const wire = fromBase64(String(body?.tx ?? ''));
      tx = parseTransaction(wire);
      shape = classify(tx, { programId: PROGRAM, wireBytes: wire.length });
    } catch (e) {
      return answer({ ok: false, code: 'InvalidTransaction', error: String(e?.message ?? e) });
    }
    if (!shape.ok) return answer({ ok: false, code: shape.code, error: `relay refused: ${shape.problem}` });
    if (shape.feePayer !== fk.publicKey) return answer({ ok: false, code: 'RelayRejected', error: 'relay refused: the fee payer is not a key of this relay' });
    if (shape.authority) {
      const sig = tx.signatures[tx.signers.indexOf(shape.authority)];
      if (shape.authority !== (['Join', 'SetSession'].includes(shape.name) ? viewer?.wallet : viewerSession) || !(await verify(shape.authority, tx.message, sig))) return answer({ ok: false, code: 'BadSignature', error: 'the authority\'s signature is missing or invalid' });
    } else if (body?.requester !== undefined) {
      // a settle shape is charged to its requester, who signed the request (contract §8.3)
      let good = false;
      try { good = body.requester === viewerSession && await verify(body.requester, tx.message, fromBase64(String(body.requesterSig ?? ''))); } catch { good = false; }
      if (!good) return answer({ ok: false, code: 'BadSignature', error: 'the requester\'s signature is missing or invalid' });
    }
    const t = Math.floor(settle()), turnNow = bellOf(t), d = shape.data, acc = shape.accounts;
    const refuse = r => { orders.push({ name: shape.name, ok: false, code: r.code, turn: turnNow }); return answer(r); };
    if (!ME && !(opening && ['Join', 'SetSession', 'PlaceHome'].includes(shape.name))) return refuse(no('NotJoined'));
    if (opening && acc.citizen !== undefined && acc.citizen !== viewer.citizen) return refuse(no('NotOwner'));
    if (opening && JOINED && shape.authority && !['Join', 'SetSession'].includes(shape.name) && Number(JOINED.sessionExpiry) <= t) return refuse(no('SessionExpired'));
    if (shape.name !== 'PlaceHome' && acc.holding !== undefined && acc.holding !== myHolding()) return refuse(no('NotOwner'));
    if (st.quota?.left < 1) return refuse({ ...no('QuotaExceeded'), retryAt: GENESIS_TS + (st.quota.day + 1) * R.DAY });
    const pv = acc.province ? provinceAt.get(acc.province) ?? null : null;
    let r = startOrder(shape.name, d, acc, t);
    if (r) { /* start order already checked */ }
    else if (ORDER[shape.name]) r = ORDER[shape.name](ME, d, pv, t);
    else if (shape.name === 'SettleExplore') r = settleExplore(ME, t);
    else if (shape.name === 'SettleTransit') r = settleTransit(ME, d.transit_slot, t);
    else return null;   // a shape this world does not play (the fixture's old refusal then)
    if (!r.ok) return refuse(r);
    const signature = toBase58(await fk.sign(tx.message));
    st.sent.set(signature, { at: wall() + landMs, slot: slotNow() });
    if (st.quota) st.quota.left--;
    orders.push({ name: shape.name, ok: true, signature, turn: turnNow });
    return answer({ ok: true, signature });
  }
  /** POST /f/reveal: the keeper's answer; the Reveal itself is judged as the program judges it (refused: nothing is written, the march will be routed). */
  function revealRoute(body) {
    let plain, salt, ct;
    try { plain = fromBase64(String(body?.plain_b64 ?? '')); salt = fromBase64(String(body?.salt_b64 ?? '')); ct = fromBase64(String(body?.ct_hash_b64 ?? '')); unpack(plain); } catch { return answer({ ok: false, code: 'BadPlaintext', error: 'plain_b64 must be base64 of 37 bytes' }); }
    const t = Math.floor(settle());
    if (!ME || body?.holding !== myHolding()) return answer({ ok: false, code: 'TransitState', error: REFUSED_TEXT.TransitState });
    const tr = ME.transit[body.transit_slot];
    if (!tr) return answer({ ok: false, code: 'TransitState', error: REFUSED_TEXT.TransitState });
    const r = reveal(ME, body.transit_slot, plain, salt, ct, t);
    reveals.push({ host: tr.hostId, bell: bellOf(t), ok: r.ok, code: r.code ?? null, by: 'self' });
    return { status: 202, body: { accepted: true, track: `live-${++st.tracks}` } };
  }

  /**
   * (lane6-asleep) POST /f/sample/keep: the page leaves the material of a march that is out with the world, which opens it
   * at the arrival turn's anchor if the page has not — as a network's keeper opens a march whose owner is offline. A
   * locked phone runs no code, and an arrival nobody opens is routed: half the troops gone without a fight. Only what
   * opens a march under way is taken; no order, nothing else in the world changes.
   */
  function keepRoute(body) {
    let plain, salt, ct;
    try { plain = fromBase64(String(body?.plain_b64 ?? '')); salt = fromBase64(String(body?.salt_b64 ?? '')); ct = fromBase64(String(body?.ct_hash_b64 ?? '')); unpack(plain); } catch { return answer({ ok: false, code: 'BadPlaintext', error: 'plain_b64 must be base64 of 37 bytes' }); }
    settle();
    const tr = ME && body.holding === myHolding() ? ME.transit[body.transit_slot] : null;
    if (!tr || !(tr.state >= 1 && tr.state <= 3)) return answer({ ok: false, code: 'TransitState', error: REFUSED_TEXT.TransitState });
    if (toHex(sealRootOf(sealCommit(plain, salt), ct)) !== hexOf(tr.sealRoot)) return answer({ ok: false, code: 'CommitMismatch', error: 'the material is not what was sealed at departure' });
    KEPT = [...KEPT.filter(x => x.slot !== body.transit_slot), { slot: body.transit_slot, host: tr.hostId, arrive: tr.arriveBell, plain, salt, ctHash: ct }];
    return answer({ ok: true });
  }

  // ------------------------------------------------------------------ the herald
  const live = pv => ({ v: 1, key: `pv:${pv.p},${pv.q}`, bell: bellOf(now()), slot: slotNow(), seq: String(pv.eventSeq), head: '7e'.repeat(32), bytes: toBase64(encodeProvince(pv)),
    slots: slotsOf(pv.p, pv.q, bellOf(now())).filter(s => !s.settled).map(slotJson), day: null, inputs: null, ...(territory ? { sampleTerritory: territoryOf(pv) } : {}) });
  function holdingBytes(H) {
    return W.encode('Holding', { flags: H.flags ?? 0, p: H.p, q: H.q, site: H.site, gen: H.gen, tile: H.tile, state: H.state, ownerCitizen: fromBase58(viewer.citizen), faction: H.faction, order: H.order, tier: H.tier, ticketBell: H.ticketBell,
      foundedTs: H.foundedTs, foundedDay: H.foundedDay, hostSeq: H.hostSeq, lastOwnerAction: Math.floor(H.lastOwnerAction), shieldUntil: H.shieldUntil,
      stores: H.stores.map(s => ({ ...s, t0: Math.floor(s.t0) })), production: H.production, upkeep: H.upkeep, queue: H.queue.map(q => (q ? queueItem(q) : FREE_QUEUE)), walls: H.walls, wallsCommittedBefore: Math.floor(H.wallsCommittedBefore),
      foodShortfall: H.foodShortfall, reserve: H.reserve, transit: H.transit.map(x => x ?? FREE_TRANSIT), ...(H.explore ? { explore: H.explore } : {}), escrow: H.escrow, finalTs: H.finalTs, poolOwed: H.poolOwed });
  }
  function me() {
    if (!ME) return JOINED ? { v: 1, wallet: viewer.wallet, citizen: { address: viewer.citizen, bytes_b64: toBase64(W.encode('Citizen', JOINED)) }, holdings: [], slots: [] } : st.quota ? W.meRecord(viewer, stage) : (({ quota: none, ...r }) => r)(W.meRecord(viewer, stage));
    const c = ME.citizen;
    const citizen = W.encode('Citizen', { ...W.citizenValues(viewer, stage), ...(JOINED ?? {}), faction: ME.faction, holdingsN: 1, holding: [{ p: ME.p, q: ME.q, site: ME.site, gen: ME.gen }], flags: c.flags, exploresFloorLeft: c.exploresFloorLeft, works: BigInt(c.works), explores: c.explores, arrivals: c.arrivals, bucketMilli: c.bucketMilli, bucketT: Math.floor(c.bucketT), lastActionTs: Math.floor(c.lastActionTs) });
    const hosts = [], slots = [];
    for (const pv of provinces.values()) for (const e of pv.entries) if (e.state !== ES.FREE && holdingOfHost(e.id) === ME) hosts.push({ id: String(e.id), province: [pv.p, pv.q], state: e.state, faction: e.faction, unit: e.unit, tile: e.tile, troops: e.troops, readyBell: e.readyBell, fromBell: e.fromBell });
    for (const list of st.slots.values()) for (const s of list) if (s.citizenTag === VIEWER_TAG && !s.settled) slots.push({ key: slotJson(s).key, slot: s.slot, bytes_b64: slotJson(s).bytes });
    return { v: 1, wallet: viewer.wallet, citizen: { address: viewer.citizen, bytes_b64: toBase64(citizen) }, holdings: [{ address: myHolding(), bytes_b64: toBase64(holdingBytes(ME)) }], hosts,
      transits: ME.transit.map((x, slot) => (x ? { slot, host: String(x.hostId), state: x.state, departBell: x.departBell, arriveBell: x.arriveBell } : null)).filter(Boolean), slots, seals: [],
      ...(st.quota ? { quota: quotaNow() } : {}), latestSlot: slotNow(), ...(plots ? { demoPlots: plotsRecord(ME) } : {}) };
  }
  // (a record of the prototype is no PS2 record and has no body: `{seq, kind: 'PROTO_LAND', proto: true, ...}`; `slot` is its banner's slot)
  const eventJson = x => { if (x.proto) return { seq: String(x.seq), chainSlot: x.slot, kind: 'PROTO_LAND', proto: true, ...x.fields }; x.body ??= toBase64(W.record(x.kind, x.bell, x.fields)); return { seq: String(x.seq), slot: x.slot, sig: String((x.seq % 9) + 1).repeat(64), body_b64: x.body }; };
  function bellRegion(b, region) {
    const t = now();
    if (t < anchorAt(b)) return { v: 1, bell: b, region, anchor: null, S: null, caches: [], tombstoned: false, archived: false, resolved: [] };
    const a = anchorAt(b), S = Number(seedRoundOf(b));
    const anchor = W.encode('BellAnchor', { bell: b, region, net: 2, round: Number(tlockRound(CLOCK.drand, GENESIS_TS, b)), a, slot: 100_000, sig48: '93'.repeat(48) });
    return { v: 1, bell: b, region, anchor: { key: `an:${b},${region}`, bytes_b64: toBase64(anchor) }, S, caches: t >= seedAt(b) ? [{ nonce: 0, round: S, seed: seedOf(b, region), A: a }] : [],
      tombstoned: false, archived: false, resolved: [...st.reports.values()].filter(r => r.bell === b && regionOf(r.province[0], r.province[1]) === region).map(r => r.province) };
  }
  /** What the season record says of the sample world (the hook for the page: the clock's rate, 0 while it stands). */
  // (verify-pr327: the goal's castles carry their holder now — the goal card's own castlesNow — so that the guide's castle
  //  step follows a castle lost where the page no longer reads the province: it has no host left there)
  const sampleNow = () => ({ world: 'sample', ...(territory ? { territory: { mode: 'arrival-control', authority: 'local-preview' } } : {}), turnSecs, rate: frozen ? 0 : rate, paused: frozen, seed, simpler: opening ? SIMPLER.filter(x => !x.startsWith('no joining')).concat(landClaim ? ['first-home is a local development rule; land is claimed one tile at a time by territory rule V1 (every province of this map is territory land, the camp tile is the keep tile); no chain transactions or funds'] : 'first-home and arrival-control are local development rules; no chain transactions or funds') : proto ? [...SIMPLER, ...SIMPLER_CLAIMS] : SIMPLER, ...(stores ? { stores: [...stores] } : {}), ...(proto ? { proto: { claims: proto.season() } } : {}), ...(landUpkeep ? { landUpkeep: true } : {}), ...(landClaim ? { landClaim: true } : {}), ...(plots ? { plots: true } : {}), ...(SMALL ? { smallStart: { v: SMALL.v, landRadius: SMALL.landRadius, sight: [...SMALL.sight], ownTileSight: SMALL.ownTileSight, autoPerTurn: SMALL.autoPerTurn } } : {}), ...(WATER ? { water: { ...WATER } } : {}), ...(GOAL ? { goal: { kind: 'flag-castles', perNation: GOAL.rules.perNation, need: G.needOf(GOAL.castles.length, GOAL.rules, G.mostOwn(GOAL.castles)), holdBells: GOAL.rules.holdBells, castles: castlesNow().map(c => ({ nation: c.nation, p: c.p, q: c.q, tile: c.tile, holder: c.holder === 255 ? null : c.holder })) } } : {}) });

  return {
    orders, reveals,
    /** The page's first /h/season: the clock starts. */
    seen() { if (t0 === null && !frozen) t0 = wall(); },
    now, turn: () => bellOf(now()),
    /** When the first turn ends (chain seconds), and when the world's clock starts. */
    tollAt: T1, startAt: START, turnSecs, rate,
    /** Step to the next turn at once: `into` game seconds after it begins (by default after the turn's opening has resolved). A page that is open learns it at its next season poll. */
    advance({ into = LIVE.ADVANCE_INTO } = {}) {
      const t = now(), next = bs(bellOf(t) + 1) + into;
      base += next - t;
      settle();
      return bellOf(now());
    },
    /** Stop the clock (true) or let it run again (false). */
    pause(on = true) {
      const t = now();
      frozen = !!on; base = t; t0 = frozen ? t0 : wall();
      return frozen;
    },
    /** The clock alone: what the season record says. */
    clock() { const t = settle(); return { headSeq: BASE_SEQ + st.log.length - 1, latestUnix: Math.floor(t), latestSlot: slotNow() }; },
    /** The world in a few lines (the play-through script prints it; tests read it). */
    summary() {
      const t = settle(), b = bellOf(t);
      const hostsOf = H => [...provinces.values()].flatMap(pv => pv.entries.filter(e => e.state !== ES.FREE && holdingOfHost(e.id) === H).map(e => ({ id: String(e.id), unit: e.unit, troops: Math.floor(e.troops / MILLI), province: [pv.p, pv.q], tile: e.tile, state: e.state,
        stamina: R.staminaAt(e.staminaValue, e.staminaBell, b), readyBell: e.readyBell, fromBell: e.fromBell, pending: e.pendOp })));
      const mine = ME ? R.settledCopy(ME, Math.floor(t)) : null;   // (lane6-stores: as the page's own reading of the account, fland.mjs projectedHolding)
      const of = H => ({ village: [H.p, H.q, H.site], tile: H.tile, nation: H.faction, state: H.state, tier: H.tier, reserve: [...H.reserve], hosts: hostsOf(H),
        marches: H.transit.map((x, slot) => (x ? { slot, host: String(x.hostId), state: x.state, departBell: x.departBell, arriveBell: x.arriveBell, revealed: [...st.slots.values()].some(l => l.some(s => same(s.hostId, x.hostId) && s.bell === x.arriveBell)) } : null)).filter(Boolean) });
      return { turn: b, into: Math.floor(t - bs(b)), turnSecs, paused: frozen, resolvedNext: home.resolvedNext, camp: { ...home.camp }, explored: home.exploredMask.toString(2).split('').reverse().map((x, i) => (x === '1' ? i : -1)).filter(i => i >= 0),
        me: ME ? { ...of(ME), tier: mine.tier, stores: mine.stores.map(s => Math.floor(s.value / MILLI)), perHour: mine.stores.map(s => s.rate / MILLI), queue: mine.queue.filter(Boolean).map(q => ({ kind: q.kind, arg: q.arg, doneIn: Math.round(q.doneAt - t) })),
          walls: mine.walls, garrison: Math.floor(provinces.get(key(ME.p, ME.q)).siteMirror[ME.site].garrison / MILLI), explore: ME.explore ? { bell: ME.explore.bell, tiles: ME.explore.tiles.filter(x => x !== NO_TILE) } : null, works: ME.citizen.works, floorLeft: ME.citizen.exploresFloorLeft,
          bucket: Math.floor(ME.citizen.bucketMilli / 1000), quota: st.quota?.left ?? null, shieldUntilBell: bellFrom(ME.shieldUntil), finalAt: ME.state === 1 ? ME.finalTs : null } : null,
        neighbours: all().filter(H => H.npc).map(of), ...(territory ? { territory: [...provinces.values()].map(pv => ({ p: pv.p, q: pv.q, ...territoryOf(pv) })) } : {}), records: st.log.length, ...(proto ? { proto: proto.summary() } : {}),
        ...(landUpkeep ? { land: { tiles: [...LAND.tiles.values()].map(x => ({ ...x })), claimed: LAND.claimed, unpaidSince: LAND.unpaidSince, upkeepMilliPerHour: landRate(), npc: Object.fromEntries(NPC_LAND), ...(SMALL ? { auto: AUTO_LOG.map(x => ({ ...x })) } : {}) } } : {}),
        ...(GOAL ? { goal: goalRecord() } : {}) };
    },
    /** The log's records after `after` (decoded names for tests: `{seq, kind, bell, fields}`). */
    records: (after = -1) => { settle(); return st.log.filter(x => x.seq > after).map(x => ({ seq: x.seq, kind: x.kind, bell: x.bell, fields: x.fields })); },
    /** The fake herald while the world is live: `{status, body}`, or null for what the still fixture answers. */
    herald(path, url) {
      let m;
      if (path === '/h/season') { this.seen(); const c = this.clock(); return answer({ ...seasonRecord(), headSeq: String(c.headSeq), latestUnix: c.latestUnix, latestSlot: c.latestSlot, sample: CAMPS ? { ...sampleNow(), camps: campsSample() } : sampleNow() }); }
      settle();
      if ((m = /^\/h\/province\/(-?\d+),(-?\d+)\/(latest|\d+)$/.exec(path))) {
        const pv = provinces.get(key(Number(m[1]), Number(m[2])));
        if (!pv) return null;
        if (m[3] === 'latest') { const land = proto?.province(pv); return answer(land ? { ...live(pv), proto: { land } } : live(pv)); }
        const b = Number(m[3]), c = st.closed.get(`${pv.p},${pv.q},${b}`);
        // a bell's own file exists once the bell is resolved (the page keeps it for good); until then it is not a
        // file the page can read, and the page takes the latest one (the real herald answers 425 Too Early)
        if (!c) return answer({ v: 0, ok: false, code: 'TooEarly', error: `bell ${b} of province ${pv.p},${pv.q} is not closed (or its file was not kept)` });
        return answer({ v: 1, key: `pv:${pv.p},${pv.q}`, bell: b, slot: slotNow(), seq: String(pv.eventSeq), head: '7e'.repeat(32), bytes: c.bytes, slots: c.slots, day: null, ...(territory ? { sampleTerritory: c.sampleTerritory } : {}),
          inputs: c.inputs ? { key: `ci:${pv.p},${pv.q},${b}`, seq: '1', head: '7e'.repeat(32), bytes: c.inputs } : null });
      }
      if ((m = /^\/h\/bell\/(\d+)\/region\/(\d+)$/.exec(path))) return answer(bellRegion(Number(m[1]), Number(m[2])));
      if ((m = /^\/h\/me\/(\w+)$/.exec(path)) && m[1] === viewer.wallet) return answer(proto && ME ? { ...me(), proto: { land: proto.me() } } : me());
      if (landUpkeep && (m = /^\/h\/world\/wide\/territory\/player\/(\w+)$/.exec(path))) return answer(landSummary(m[1]));
      if (TRAVEL && path === '/h/demo/travelers') return answer(travelRecord());
      if (GOAL && path === '/h/demo/goal') return answer(goalRecord());
      if (proto && path === '/h/proto/standings') return answer(proto.standings());
      if (proto && path === '/h/proto/preview') return answer(proto.preview(url));
      if (path === '/h/events') {
        const after = Number(url.searchParams.get('after') ?? 0) || 0;
        const list = st.log.filter(x => x.seq > after).slice(0, 400).map(eventJson);
        return answer({ v: 1, events: list, next: String(list.length ? list[list.length - 1].seq : after), full: st.log.some(x => x.seq > (list.length ? Number(list[list.length - 1].seq) : after)) });
      }
      if ((m = /^\/h\/clash\/(-?\d+),(-?\d+)\/(\d+)$/.exec(path))) { const r = st.reports.get(`${Number(m[1])},${Number(m[2])},${Number(m[3])}`); return r ? answer(r) : null; }
      return null;
    },
    /** The relay's answer `{status, body}`, or null for what this world does not play (the fixture's old refusal then). */
    async relay(method, path, body) {
      settle();
      const quota = quotaNow();
      if (method === 'GET' && path === '/gw/f/relay') return answer({ feePayer: await feePayerName(), blockhash: '11111111111111111111111111111111', lastValidBlockHeight: 1000, programId: PROGRAM, quota });
      if (method === 'GET' && path === '/gw/f/quota') return answer({ ...quota, lamportsLeft: '400000000' });
      if (proto && method === 'POST' && path === '/gw/f/proto/land') return answer(proto.route(body, Math.floor(now()), orders));
      if (TRAVEL && method === 'POST' && path === '/gw/f/sample/trade') { const r = travelTrade(body, now()); orders.push({ name: 'TravelerTrade', ok: r.ok, code: r.code ?? null, turn: bellOf(now()) }); return answer(r); }
      if (ECO && method === 'POST' && path === '/gw/f/sample/caravan') { const r = econSend(body, now()); orders.push({ name: 'CaravanSend', ok: r.ok, code: r.code ?? null, turn: bellOf(now()) }); return answer(r); }
      // (solo-war-p2: the war's pacts — one route, saved and replayed as every sample order)
      if (PACT && method === 'POST' && path === '/gw/f/sample/pact') { const r = PACT.post(body, now()); orders.push({ name: PACT.orderName(body), ok: r.ok, code: r.code ?? null, turn: bellOf(now()) }); return answer(r); }
      if (DIP && method === 'POST' && path === '/gw/f/sample/aid') { const r = diploAid(body, now()); orders.push({ name: 'AidSend', ok: r.ok, code: r.code ?? null, turn: bellOf(now()) }); return answer(r); }
      if (DIP && method === 'POST' && path === '/gw/f/sample/mediate') { const r = diploMediate(body, now()); orders.push({ name: 'Mediate', ok: r.ok, code: r.code ?? null, turn: bellOf(now()) }); return answer(r); }
      if (DIP && method === 'POST' && path === '/gw/f/sample/council') { const r = diploPledge(body, now()); orders.push({ name: 'CouncilPledge', ok: r.ok, code: r.code ?? null, turn: bellOf(now()) }); return answer(r); }
      if (SCI && method === 'POST' && path === '/gw/f/sample/research') { const r = sciencePledge(body, now()); orders.push({ name: 'ResearchPledge', ok: r.ok, code: r.code ?? null, turn: bellOf(now()) }); return answer(r); }
      if (plots && method === 'POST' && path === '/gw/f/sample/plot') { const r = plotChoose(body); orders.push({ name: 'PlotChoose', ok: r.ok, code: r.refused ?? null, turn: bellOf(now()) }); return answer(r); }
      if (landClaim && method === 'POST' && path === '/gw/f/sample/territory') { const r = claimTile(body, now()); orders.push({ name: 'TerritoryClaim', ok: r.ok, code: r.code ?? null, turn: bellOf(now()) }); return answer(r); }
      if (method === 'GET' && path.startsWith('/gw/f/tx/')) {
        const s = st.sent.get(decodeURIComponent(path.slice('/gw/f/tx/'.length)));
        return answer(s && s.at <= wall() ? { state: 'landed', slot: s.slot } : { state: 'unknown' });
      }
      if (method === 'POST' && (path === '/gw/f/relay' || opening && path === '/gw/f/join')) return land || opening ? sponsor(body) : null;
      if (method === 'POST' && path === '/gw/f/reveal') return land ? revealRoute(body) : null;
      if (method === 'POST' && path === '/gw/f/sample/keep') return land ? keepRoute(body) : null;
      if (method === 'POST' && path === '/gw/f/nudge') return answer({ queued: true, blocking: false });
      return null;
    },
    /** For tests: an order as the program would take it from the viewer, without the relay's envelope (`name`, the instruction's data, the province it names). */
    order(name, data = {}, province = HOME) { const t = Math.floor(settle()); return ME && ORDER[name] ? ORDER[name](ME, data, province ? provinces.get(key(province.p, province.q)) ?? null : null, t) : no('BadData'); },
    /** For tests: the Reveal of one of the viewer's marches, judged as the program judges it. */
    revealNow(slot, plain, salt, ctHash) { const t = Math.floor(settle()); return reveal(ME, slot, plain, salt, ctHash, t); },
    settleExploreNow() { return settleExplore(ME, Math.floor(settle())); },
    settleTransitNow(slot) { return settleTransit(ME, slot, Math.floor(settle())); },
    /** For tests: a province's fields as the world holds them (a copy). */
    /** The travelers (`travelers`): their record (GET /h/demo/travelers) and the trades taken; null when it is off. */
    travelers: TRAVEL ? () => { settle(); return travelRecord(); } : null,
    travelLog: TRAVEL ? () => TRAVEL.log : null,
    province: (p, q) => { settle(); const pv = provinces.get(key(p, q)); return pv ? structuredClone(pv) : null; },
    /** (`plots`, bld-impl-1) The viewer's plots and options (the record /h/me carries), or null when off or before the village. */
    plots: () => { settle(); return plots && ME ? plotsRecord(ME) : null; },
    /**
     * (lane6-advice) What the seat on this page can order now and, for the rest, in how many turns and why; null without a match,
     * before its first village stands and after its result. A read: nothing is written. `adviceOf`: demo/src/demoadvice.mjs's, handed in by
     * who asks — the page fetches it apart, so that it is not in the world's bundle, which every visitor waits for.
     */
    advice: GOAL ? adviceOf => {
      const t = Math.floor(settle()), b = bellOf(t);
      if (!ME || GOAL.posted === null || GOAL.result) return null;
      const at = provinces.get(key(ME.p, ME.q)), hosts = [];
      // (the action bucket: the turns until it holds one more order)
      const takes = s => R.debitBucket({ ...ME.citizen }, Math.floor(s) - GENESIS_TS, SEASON.bucketRatePerH, SEASON.bucketBurst);
      let acts = 0;
      while (acts < 72 && !takes(acts === 0 ? t : bs(b + acts))) acts++;
      for (const pv of provinces.values()) for (const e of pv.entries) if (e.state !== ES.FREE && holdingOfHost(e.id) === ME) hosts.push({ id: String(e.id), unit: e.unit, troops: Math.floor(e.troops / MILLI), forming: e.state === ES.MUSTER_PENDING, busy: e.pendOp !== OP.NONE,
        stamina: R.staminaAt(e.staminaValue, e.staminaBell, b), readyBell: e.readyBell, fromBell: e.fromBell });
      return adviceOf({ R, village: ME, faction: ME.faction, now: t, bell: b, startOf: bs, left: Math.max(0, (WAR ? WAR.matchBells : Infinity) - (b - GOAL.posted)), order: (name, d) => ORDER[name](ME, { ...d, dry: true }, at, t),
        hosts, marches: ME.transit.filter(Boolean).map(x => ({ host: String(x.hostId), unit: x.unit, arriveBell: x.arriveBell, settles: bellOf(transitAt(x.arriveBell)) })), depart: DEPART_ST, free: ME.transit.some(x => !x), acts });
    } : null,
    /** (`plots`, slice 2 Q-BLD-8) The other nations' villages' plots `[{nation, p, q, site, plots}]` and their placement log, or null when off. */
    nationPlots: () => { settle(); return plots ? { villages: all().filter(H => H !== ME && H.plots?.length).map(H => ({ nation: H.faction, p: H.p, q: H.q, site: H.site, tile: H.tile, tier: H.tier, production: [...H.production], plots: structuredClone(H.plots) })), log: [...PLOT_NPC_LOG] } : null; },
    npcLog: st.npcLog,
    // (demo-npc-camps; kept apart from the goal's hooks below `proto`, so the two PRs merge without a conflict here)
    /** The demo's NPC camps (`camps`): their record and log; null when it is off. */
    camps: CAMPS ? () => { settle(); return campsRecord(); } : null,
    campsLog: CAMPS ? () => CAMPS.log : null,
    /**
     * For tests and headless playtests only (never reached by the page, which signs its orders): the viewer joins
     * `faction` and places its first village on the first free site of the nation's ring-2 provinces, by the same
     * startOrder the relay runs after its signature checks; `march(host, dest)` departs one of the viewer's hosts by
     * the neighbours' own script (sealed, revealed by the keeper).
     */
    /** (small-start) A test's premise: one completed building / one arrived march of the viewer's village NOW, by the world's own rule (true: a tile was given). */
    smallStartTest: SMALL ? {
      building() { const t = Math.floor(settle()); return !!ME && autoBuilding(ME, t); },
      march(dest, route) { const t = Math.floor(settle()); return !!ME && autoMarch(ME, dest, route ?? [], t); },
      /**
       * (fix-smallstart-adjacent-build) One copy of `item` placed on `tile` ({p, q, tile}) NOW by the Build's own plot rule and
       * claim (plotFor → plotAdd → autoPlot), without its cost or queue — a Hamlet's 2 slots and the build times keep a real
       * player to a few a turn; a test's premise for more. `{ok, land, claimed}` or `{ok: false, code}`.
       */
      place(item, tile) {
        const t = Math.floor(settle());
        if (!ME) return no('NotOwner');
        const spot = plotFor(ME, { item, tile }, t);
        if (!spot.ok) return { ok: false, code: spot.code };
        PL.plotAdd(ME.plots, item, spot, t);
        const claimed = spot.land === 'edge' ? autoPlot(ME, spot, t) : false;
        return { ok: true, land: spot.land, claimed };
      },
    } : null,
    campsTest: CAMPS ? {
      join(faction, at = null) {
        const t = Math.floor(settle()), acc = { wallet: viewer.wallet, citizen: viewer.citizen };
        const j = startOrder('Join', { faction, session: new Uint8Array(32).fill(0x22), session_expiry: t + 30 * R.DAY }, acc, t);
        if (!j?.ok) return j;
        const spot = at ?? ringProvinces(2).filter(({ p, q }) => wedgeOf(p, q) === faction).map(({ p, q }) => provinces.get(key(p, q)))
          .flatMap(pv => [...Array(pv.siteCount).keys()].filter(s => pv.siteMirror[s].state === 0 && !(pv.camp.state === 1 && pv.sites[s] === pv.camp.tile)).map(site => ({ p: pv.p, q: pv.q, site })))[0];
        return startOrder('PlaceHome', spot, { ...acc, province: A.of('Province', spot), holding: A.of('Holding', spot) }, t);
      },
      march(host, dest) {
        const t = Math.floor(settle()), b = bellOf(t), at = [...provinces.values()].find(pv => entryOf(pv, host)), e = at && entryOf(at, host);
        if (!e) return no('NotResident');
        return scriptMarch(ME, BigInt(host), at, e, dest, b, t);
      },
    } : null,
    /** The prototype of the banner rule in this world (claimsworld.mjs), or null when it is off. */
    proto,
    /** The single-player goal (`goal`): its record (GET /h/demo/goal), its log of waves; null when it is off. */
    goal: GOAL ? () => { settle(); return goalRecord(); } : null,
    goalLog: GOAL ? () => GOAL.log : null,
    /** The science path (`science`): its log of starts and pledges; null when it is off. */
    scienceLog: SCI ? () => SCI.log : null,
    /** The economy path (`economy`): its log of starts, caravans, raids, deliveries and ambushes; null when it is off. */
    economyLog: ECO ? () => ECO.log : null,
    /** The exploration path (`exploration`): its log of the posting, expeditions, contests, plants and losses; null when it is off. */
    explorationLog: EXP ? () => EXP.log : null,
    /** The diplomacy path (`diplomacy`): its log of requests, aid, truces and council sessions; null when it is off. */
    diplomacyLog: DIP ? () => DIP.log : null,
    /** The war's pacts (`war`, solo-war-p2): the record (also the goal record's `pact`) and the log; null without war. */
    pact: PACT ? () => { settle(); return PACT.record(bellOf(now())); } : null,
    pactLog: PACT ? () => PACT.log() : null,
    pactHits: PACT ? () => PACT.hits() : null,
    // (solo-war-p3) a nation's persona AI — null until the match is over (hidden during it: PR 5's guess)
    persona: PACT?.persona ?? null,
    // (seat-pace) a rival seat's march pace for the outside ruler's view (seatview.mjs); the same shape for every rival seat
    seatPace: PACT?.seatPace ? n => { settle(); return PACT.seatPace(n); } : null,
    /**
     * (room-order-checks, owner Q-OF-2 a) A person's own order in an online room (`{op: live|for, nation, do, …}`), checked
     * READ-ONLY on this world now as the solo door would judge it: the refusal (with the solo `why` / code), or null. Writes
     * nothing (pactworld check); the clock's own check at the turn step stays the authority.
     */
    // (room-inflight, D-verify-pr776-2) `more`: the asker's own orders still in flight, judged first (pactworld check)
    orderCheck: PACT ? (body, more = []) => PACT.check(body, settle(), more) : null,
    /** (room-inflight) Nation n's queued orders the turn step refused, `{i, turn, do, code, why?}` (personaworld refusals). */
    orderRefusals: PACT ? n => { settle(); return PACT.refusals(n); } : null,
    /** (room-order-checks) A room refusal with its words (pactworld explain: OrderCap's cap and text), or as it is. */
    explainRefusal: PACT ? r => PACT.explain(r) : null,
    // (solo-war-p5) the war's territory timelapse: per-turn land diffs recorded in the world (null until the match is over)
    // (verify-pot-pr3: `personas` — the playtest's weigh log — also only once the match is over: it names every persona)
    war: PACT && { frames: PACT.frames, personas: () => (GOAL.result ? PACT.personas() : null) },
    /** The path map changes (`mapChanges`, demomapchanges.mjs): the record the map overlay draws, and the log; null when off. */
    mapChanges: MC ? () => { settle(); return MC.record(now()); } : null,
    mapChangesLog: MC ? () => MC.log : null,
    /**
     * For tests and headless playtests only (never reached by the page): the viewer joins `faction` and places its
     * first village on the first free site of its ring-2 provinces, by the same startOrder the relay runs after the
     * signature checks; `march(host, dest)` departs one of the viewer's hosts by the neighbours' own script (sealed
     * and revealed by the keeper, as the neighbours' are).
     */
    testPlay: {
      /**
       * (wyl16-units) A test's premise for the map's art: one host of `faction` (its village's, the viewer's own when it is
       * the viewer's nation) standing on tile (p, q, tile), of `unit` and `troops`. Nothing is paid, nothing is logged: the
       * screenshots of the figures on open ground and beside villages read it. Returns `{ok, id}`.
       */
      standHost({ faction, unit = 0, troops = 200, p, q, tile }) {
        const t = Math.floor(settle()), b = bellOf(t), H = ME?.faction === faction ? ME : all().find(x => x.faction === faction && x !== ME);
        const pv = provinces.get(key(p, q));
        if (!H || !pv || !pv.entries.some(e => e.state === ES.FREE)) return no('BadData');
        st.testHostSeq = (st.testHostSeq ?? 0) + 1;
        const id = hostId({ p: H.p, q: H.q, site: H.site, gen: H.gen ?? 0, seq: 200 + st.testHostSeq });
        put(pv, { id, faction, unit, tile, state: ES.ROSTER, troops: troops * MILLI, staminaValue: R.STAMINA_CAP, staminaBell: b, dealtBps: R.dealtBps(faction, false), readyBell: b, fromBell: b });
        pv.rosterEpoch++;
        return { ok: true, id: String(id) };
      },
      /** (bld-impl-1) The viewer's village's kernel fields settled to now (a copy): production, stores, queue. */
      kernel() { const t = Math.floor(settle()); if (!ME) return null; const k = structuredClone(pickKernel(ME)); R.touchHolding(k, t); return k; },
      /** (water-rules) A village's production an hour by resource (units), any nation's, or null — a test reads the fish there. */
      productionOf(p, q, site) { settle(); const H = holdings.get(`${p},${q},${site}`); return H ? H.production.map(m => m / MILLI) : null; },
      /**
       * (fix-lp66b, `plots`) A test's premise: every tile `item` could stand on now is taken by another kind (one copy, done
       * now; no cost, no production) — the village has no free tile for `item`. Returns the tiles taken.
       */
      plotsFill(item) {
        if (!plots || !ME) return no('BadData');
        const t = Math.floor(settle()), ctx = plotCtx(ME), out = [];
        for (const j of PL.plotOptions(item, ctx)) {
          const other = PL.PLOT_ITEMS.find(k => k !== item && PL.plotJudge(k, j, ctx).ok);
          if (other === undefined) continue;
          PL.plotAdd(ME.plots, other, PL.plotJudge(other, j, ctx), t);
          out.push({ p: j.p, q: j.q, tile: j.tile, item: other });
        }
        return { ok: true, tiles: out, left: PL.plotOptions(item, plotCtx(ME)).length };
      },
      /** (fix-bh7, Q-BH7-8/10) What the building rule sees on a tile for the viewer's village: `{terrain, resource, blocked, foreign}` or null. */
      plotInfo(p, q, tile) { settle(); if (!plots || !ME) return null; const c = plotCtx(ME), x = c.info(p, q, tile); return x && { ...x, foreign: c.foreign(p, q, tile) }; },
      /** (fix-tg11-since) Every province's land record as the world keeps it (not as a read shows it), `p,q` → a copy. */
      land() { settle(); return Object.fromEntries([...territories].map(([k, t]) => [k, structuredClone({ ...t, withdrawn: [...t.withdrawn].sort() })])); },
      join(faction, at = null) {
        const t = Math.floor(settle()), acc = { wallet: viewer.wallet, citizen: viewer.citizen };
        const j = startOrder('Join', { faction, session: new Uint8Array(32).fill(0x22), session_expiry: t + 30 * R.DAY }, acc, t);
        if (!j?.ok) return j;
        const spot = at ?? ringProvinces(2).filter(({ p, q }) => wedgeOf(p, q) === faction).map(({ p, q }) => provinces.get(key(p, q)))
          .flatMap(pv => [...Array(pv.siteCount).keys()].filter(s => pv.siteMirror[s].state === 0 && !(pv.camp.state === 1 && pv.sites[s] === pv.camp.tile)).map(site => ({ p: pv.p, q: pv.q, site })))[0];
        return startOrder('PlaceHome', spot, { ...acc, province: A.of('Province', spot), holding: A.of('Holding', spot) }, t);
      },
      /** One village for every person, in nation order. ME is only which nation this page calls "you". */
      openMatch({ nations: list, view, session = null }) {
        const want = [...new Set(list ?? [])].filter(n => Number.isInteger(n) && n >= 0 && n < 6).sort((a, b) => a - b);
        if (!want.includes(view)) return no('BadData');
        const t = Math.floor(settle()), b = bellOf(t);
        const spotOf = faction => ringProvinces(2).filter(({ p, q }) => wedgeOf(p, q) === faction).map(({ p, q }) => provinces.get(key(p, q)))
          .flatMap(pv => [...Array(pv.siteCount).keys()].filter(s => pv.siteMirror[s].state === 0 && !(pv.camp.state === 1 && pv.sites[s] === pv.camp.tile)).map(site => ({ p: pv.p, q: pv.q, site })))[0];
        humans = new Set(want);
        for (const faction of want) {
          if (homes.has(faction)) continue;
          const spot = spotOf(faction);
          if (!spot) return no('BadData');
          const pv = provinces.get(key(spot.p, spot.q));
          const k = R.foundHolding(t, Math.floor((t - GENESIS_TS) / R.DAY));
          const H = village({ p: spot.p, q: spot.q, site: spot.site, faction, tier: 0, k, state: 2, ticketBell: b, finalTs: t, hostSeq: 0 });
          addFish(H, H);
          H.flags = 2; H.citizen.flags |= 32; H.gen = pv.siteMirror[spot.site].gen; H.plots = [];
          homes.set(faction, H);
        }
        // (online-match) every person's caravans get the player levers (demoeconomy.mjs leverFor), not only the viewer's
        ME = homes.get(view);
        // (online-match B-1: `session` — the 32-byte public key of the page's own in-game key, derived as the page's Join does —
        //  so the page signs its real Build / Train / Harvest / Muster; only the viewer's own record reads it)
        const viewerKey = session instanceof Uint8Array && session.length === 32 ? Uint8Array.from(session) : new Uint8Array(32).fill(0x22);
        if (session instanceof Uint8Array && session.length === 32) viewerSession = toBase58(viewerKey);
        JOINED = { faction: view, flags: ME.citizen.flags, session: viewerKey, sessionExpiry: t + 30 * R.DAY };
        land = true;
        if (GOAL && GOAL.posted === null) {
          GOAL.posted = b; GOAL.player = view;
          GOAL.log.push({ bell: b, kind: 'posted', player: view });
          if (SCI) scienceStart(b, t); if (ECO) econStart(b, t); if (EXP) exploreStart(b, t); if (DIP) diploStart(b, t);
        } else if (GOAL) GOAL.player = view;
        if (ECO?.levers) ECO.levers.people = humans;
        return { ok: true, view };
      },
      /** The tile a build would take, without writing it. */
      previewPlot(nation, body) {
        const H = homes.get(nation);
        if (!H) return { ok: false, code: 'NoVillage' };
        const item = Number(body?.item), ctx = plotCtx(H);
        const j = body?.p === undefined || body?.best === true ? (PL.bestPlot(item, ctx) ?? { ok: false, code: 'NoPlot' }) : PL.plotJudge(item, { p: Number(body.p), q: Number(body.q), tile: Number(body.tile) }, ctx);
        return j.ok ? { ok: true, item, p: j.p, q: j.q, tile: j.tile, bonus: j.bonus, level: j.level } : { ok: false, code: 'PlotRule', refused: j.code };
      },
      /** Each person's village, in nation order. */
      seats() {
        settle();
        return [...homes.entries()].sort((a, b) => a[0] - b[0]).map(([nation, H]) => ({
          nation, village: [H.p, H.q, H.site],
          stores: R.settledCopy(H, Math.floor(now())).stores.map(s => Math.floor(s.value / MILLI)),
          reserve: [...H.reserve],
          plots: (H.plots ?? []).map(p => ({ item: p.item, tile: p.tile, copies: p.copies?.length ?? 0 })),
          queue: (H.queue ?? []).filter(Boolean).map(q => q.arg ?? q.kind),
          marches: (H.transit ?? []).filter(x => x && x.state >= 1 && x.state <= 3).length,
        }));
      },
      /**
       * (online-match B-1) The relay's answer to the page's own signed Build / Train / Harvest / Muster in an online match —
       * the same checks as `sponsor` (shape, this relay's fee payer, the viewer's session signature) and the fee payer's
       * real signature over the page's message, recorded so the page's tracker reads it as landed — WITHOUT running it:
       * the order itself goes into the room's shared list and runs on every browser at the next turn step. → {ok, signature}.
       */
      async relayAck(body) {
        if (keyless) return no('RelayRejected');
        const fk = await fee();
        let tx, shape;
        try { const wire = fromBase64(String(body?.tx ?? '')); tx = parseTransaction(wire); shape = classify(tx, { programId: PROGRAM, wireBytes: wire.length }); } catch { return no('InvalidTransaction'); }
        if (!shape.ok || !['Build', 'Train', 'Harvest', 'Muster'].includes(shape.name)) return no('RelayRejected');
        if (shape.feePayer !== fk.publicKey) return no('RelayRejected');
        const sig = tx.signatures[tx.signers.indexOf(shape.authority)];
        if (!shape.authority || shape.authority !== viewerSession || !(await verify(shape.authority, tx.message, sig))) return no('BadSignature');
        const signature = toBase58(await fk.sign(tx.message));
        st.sent.set(signature, { at: wall() + landMs, slot: slotNow() });
        return { ok: true, signature };
      },
      /** The instruction inside a relay transaction, without running it. */
      peekOrder(body) {
        try {
          const wire = fromBase64(String(body?.tx ?? ''));
          const tx = parseTransaction(wire);
          const shape = classify(tx, { programId: PROGRAM, wireBytes: wire.length });
          if (!shape.ok) return null;
          const d = shape.data ?? {}, num = k => (typeof d[k] === 'bigint' ? Number(d[k]) : d[k]);
          if (shape.name === 'Build') return { do: 'build', item: num('item') };
          if (shape.name === 'Train') return { do: 'train', unit: num('unit'), n: num('n') };
          if (shape.name === 'Harvest') return { do: 'harvest' };
          if (shape.name === 'Muster') return { do: 'muster', unit: num('unit'), troops: num('troops'), tile: num('tile') };
          return null;
        } catch { return null; }
      },
      march(host, dest) {
        const t = Math.floor(settle()), b = bellOf(t), at = [...provinces.values()].find(pv => entryOf(pv, host)), e = at && entryOf(at, host);
        if (!e) return no('NotResident');
        return scriptMarch(ME, BigInt(host), at, e, dest, b, t);
      },
      /** (item ㉑ economy) A host of the viewer's village of `troops` standing on `{p, q, tile}` now (a test's premise: where a march would have brought it). */
      placeHost(dest, troops) {
        const t = Math.floor(settle()), b = bellOf(t), pv = provinces.get(key(dest.p, dest.q));
        if (!ME || !pv || !pv.entries.some(e => e.state === ES.FREE)) return no('BadData');
        const id = hostId({ p: ME.p, q: ME.q, site: ME.site, gen: ME.gen ?? 0, seq: 500 + (ME.placed = (ME.placed ?? 0) + 1) });
        put(pv, { id, faction: ME.faction, unit: 0, tile: dest.tile, state: ES.ROSTER, troops: troops * MILLI, staminaValue: R.STAMINA_CAP, staminaBell: b, dealtBps: R.dealtBps(ME.faction, false), readyBell: b, fromBell: b });
        pv.rosterEpoch++;
        return { ok: true, host: String(id) };
      },
      /** (item ㉑ economy) The viewer's nation's great work set to `share` of its cost (a test's premise). */
      economyShare(share) {
        if (!ECO || !ME) return no('BadData');
        settle();
        ECO.nations[ME.faction].delivered = ECO.rules.cost.map(c => Math.floor(c * share));
        return { ok: true };
      },
    },
  };
}
