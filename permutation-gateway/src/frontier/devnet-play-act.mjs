// DEVNET PLAY (devnet gap P1, owner decision B7: the PLAYABLE lane on devnet) — the page's own first-village and
// wide-land commands on a devnet season, WALLET-PAID: the player's wallet is fee payer AND actor, signs once, and pays
// its own fees and rent. The gateway sponsors nothing here (no relay pool key signs, no lamport leaves the operator):
// it is a checked forwarder in front of the operator's RPC, because the page's CSP lets it talk to its own origin only
// (the herald, which proxies /gw/* to this gateway).
//
//   POST /f/devnet-play/act/context  {schema: …-info-v1}                    → the lane this gateway serves (a read of config)
//                                    {schema: …-context-v1, wallet}         → {wallet, blockhash} (one getLatestBlockhash)
//                                    {schema: frontier-play-rent-context-v1} → the cluster's rent of one Holding
//                                                                              (rent-live-rest, web/frontier/frent.mjs)
//   POST /f/devnet-play/act/submit   {schema: …-submit-v1, name, subject, fields, transaction_b64}
//   POST /f/devnet-play/act/status   {schema: …-status-v1, signature}       → the chain's word on a signature it sent, or
//                                                                              `expired`: proven that it can never land
//
// The checks are local play's own (local-play-act.mjs, the validator core), with this gateway's pins and the Season's
// real id instead of local play's one wallet and season 11:
//   1. the command is one of DEVNET_ACT_COMMANDS (a closed list; the wide -> wide host acts are NOT here: the devnet
//      build closes wide departures, Q-W2 = local TEST only);
//   2. the stated intent is well formed; the message REBUILT here from it with the game's own builder for the
//      transaction's ONE signer (fee payer = actor = that wallet) is the signed message byte for byte; the signature
//      verifies;
//   3. one read of the real accounts (the Citizen, and the village for a village command) at one slot;
//   4. the replay barrier (these bytes were not submitted before; kept over a restart, play-sent.mjs), then ONE
//      sendTransaction, never again.
//
// devnet-page-war: the ORDINARY sealed march (legacy Depart 0x50) on the same terms, over its own two routes:
//   POST /f/devnet-play/march/submit {schema: …-march-submit-v1, name: 'Depart', subject, fields, transaction_b64}
//   POST /f/devnet-play/march/status {schema: …-march-status-v1, signature} → also `expired`, proven as an act's
// The checks are local play's march validator (local-play-march.mjs `localMarchSubmit` / `localMarchAccountsCheck`):
// the Depart rebuilt for the ONE signer with the game's builder, byte-compared, the signature verified, the seal's
// shape, the host of THIS village; then one read of the Citizen, the legacy village and its province; the replay
// barrier; ONE send. The seal stays opaque here (a drand time-lock): the march is revealed by keeper A from the public
// round, or from the owner's material the page hands to the keeper (`POST /f/reveal`), never by this gateway.
// The march's later steps (SettleDeparture, the reveal, the clash, SettleTransit, the return) are keeper A's play
// roles: nothing else of the war is served here.
// devnet-p15-p9 (devnet gap P15): the BOUNDARY DEPARTURE (ExpeditionDepart, the 0x4804 wrapper kind 0; the page's
// 「境界への道を準備」) on the same terms, over its own two routes:
//   POST /f/devnet-play/expedition/submit {schema: …-expedition-submit-v1, request, blockhash, transaction_b64}
//   POST /f/devnet-play/expedition/status {schema: …-expedition-status-v1, signature} → also `expired`
// `request` is the local relay's canonical preparation request (expedition-depart-prepare.mjs
// `expeditionDepartPrepareRequest`: the nine roles and the 369 inner bytes rebuilt from its public facts), pinned to
// this gateway's program, Season, ruleset hash and the host-only dispatch revision, with the wallet as payer AND actor
// AND the transaction's one signer. The unsigned message is REBUILT here with the page's own builder
// (web/frontier/fexpedition-depart-message.mjs, byte-equal to the keyless Rust CLI's) for the stated blockhash and
// compared byte for byte; the signature verified; one read of the wallet's Citizen, the host's home village and the
// origin province; the replay barrier; ONE send (with preflight). No CLI is spawned and no RPC URL leaves this
// process. The seal stays opaque: keeper A's `expeditions` role opens it from the public round T(arrive) and drives
// every later step; the page never posts the reveal half.
// devnet-page-outpost: the SECOND and THIRD village (FileOutpost) is one of the acts (DEVNET_ACT_COMMANDS), checked by
// the same core with the shared intent/message of web/frontier/fdevnet-outpost.mjs (its anchor the wallet's first home
// of the stated generation, by the chain's own bytes); the submit also reads the target Province and refuses an absent
// one (`LocalActProvinceAbsent`, before any send: the program would answer BadAccount). Its context
// (`…-outpost-context-v1`) adds the cluster's rent of the Holding the ticket escrows, so the page's preview names what
// the wallet pays. Keeper A's `tickets` role settles the ticket, as a rim first village's.
// devnet-p17 (devnet gap P17): a WIDE village's own acts — WideHarvest, WideBuild, WideTrain, WideMuster (0xDA op 3 /
// op 1, the shared builder web/frontier/flocalplay-wide-host.mjs) — are acts too (DEVNET_ACT_COMMANDS), checked by the
// same core; the submit also reads the wide holding and its own wide province in the same call: the holding must be
// this program's wide holding (magic, Season) owned by the wallet's Citizen (`LocalActNotYourVillage`), the province
// present (`LocalActProvinceAbsent`), before any send. WideDepart is NOT here (the devnet build keeps its debit closed:
// NotImplemented). Its context (`…-wide-village-context-v1`, with the village) adds the cluster's rent of the wide
// roster a FIRST WideMuster of the province creates from the payer, and whether that roster is there already.
// devnet-territory-dev (owner NWP-2: territory playable on devnet before world 3): the single-tile claim
// (WideClaimTile 0xDA op 7, TERRITORY_CLAIM, the shared builder web/frontier/flocalplay-territory.mjs) is an act too,
// checked by the same core (its paying first home the subject holding, read as one); the submit also reads the target's
// WIDE province in the same call (absent: `LocalActProvinceAbsent`, before any send). Its context
// (`…-territory-context-v1`, with the target) adds the cluster's rent of the province's territory record (672 bytes)
// and of the player's summary (320 bytes) — each created from the claimer's wallet when absent (owner TQ-12 (a)) — whether
// each is there, and the claimer's tile count (the ore price of the next tile). Upkeep, decay and the conquest transfer
// are keeper A's `territory` role, never this gateway's.
// world4-research-driver (owner r0ze 2026-12-18 01:00 item 5, Q-W4BLD-1 (b): world 4 plays research from the start): the
// two player research acts of world goal ② — ResearchPledge (0xDA op 8: a village's science to its nation's research of
// one tech) and ResearchApply (0xDC op 16: the nation's techs into the village) — are acts too with --devnet-play-research (DEVNET_RESEARCH_ACT_COMMANDS, the
// shared builder web/frontier/flocalplay-research.mjs), checked by the same core: the submit reads the subject village
// in the same call as the Citizen — the first home at its Holding address, a WIDE village at its canonical with-seed
// address (local-play-act.mjs `localActHoldingAt`) — and the core checks it is this Season's and the Citizen's own
// (`LocalActNotYourVillage`). The settle (0xDC op 15) and the per-turn apply are keeper A's `research` role, never this
// gateway's. Its context (`…-research-context-v1`, `{schema, nation}`) is the research card's read: ONE
// getMultipleAccounts of [the Season, the Clock sysvar, the world's research record, the six nations'] → the current bell
// and the view of world-research.mjs `viewOf` for that nation (null: a spectator; the pledged totals are told for the
// asking nation only, Q-RS-9 (1) (b)), `research: null` while the world record is absent (research not started). The read
// is shared by every asker for DEVNET_RESEARCH_CACHE_MS (the public RPC's budget); the per-nation view is computed from it.
// devnet has no research judge or prize: `history` is always [].
// item25-actions (r0ze Q-I25-3-3 (a)): the FEE-PAID act, the one exception to "the gateway pays nothing" — over its own
// route, only with `--sponsor-acts` (and --sponsor-join: same book, same daily SOL cap, join-sponsor.mjs `reserveAct`):
//   POST /f/devnet-play/act/context    {schema: …-act-sponsored-context-v1, wallet} → {wallet, blockhash, fee_payer}
//   POST /f/devnet-play/act/sponsored  {schema: …-act-sponsored-submit-v1, wallet, name, subject, fields, transaction_b64}
// The transaction has TWO signers: a relay pool payer (fee payer and the instruction's payer; its signature slot empty)
// and the Citizen's device SESSION key (the actor). In order, every refusal before the send costing nobody anything:
//   1. the command is one of DEVNET_SPONSORED_ACT_COMMANDS (web/frontier/fsponsored-act.mjs: what the program lets a
//      session key do, minus what makes the payer fund rent) — else SponsorActNotAllowed / SponsorActPaysRent;
//   2. the fee payer is one of this relay's pool payers (SponsorActPayer); the actor is not the wallet (SponsorActNotSession);
//   3. the wallet-paid message REBUILT here for `wallet` (as `submit`), turned into its two-signer form
//      (`sponsoredActMessage`), is the signed message byte for byte; the session key's signature verifies;
//   4. the same one read of the real accounts as `submit`, and the Citizen's own bytes name THIS session key
//      (SponsorActNotSession) unexpired by this gateway's clock (SponsorActSessionExpired; the chain re-checks);
//   5. the replay barrier; the operator's book holds one act (count / SOL / per-wallet / per-address, 429 Sponsor*);
//   6. the pool payer signs; ONE simulation (signatures verified) reads the payer's balance before and after: the payer
//      may lose the fee and nothing more (SponsorActPaysRent: e.g. a first WideMuster's roster); a failed simulation is
//      LocalActRejected with the program's logs;
//   7. the book's commit (durable, before the bytes leave; SponsorActBookUnavailable when it cannot be written); ONE send.
// The pool payer's key never enters this module: `sponsor.payers.cosign(address, message)` is the gateway's (app.mjs).
// item25-depart (r0ze Q-I25-A-4 (a); Q-I25-D-1): the MARCH in the same two-signer form, only with `--sponsor-marches`
// (needs --sponsor-acts):
//   POST /f/devnet-play/march/sponsored {schema: …-march-sponsored-submit-v1, wallet, name: 'Depart', subject, fields, transaction_b64}
//                                       {schema: …-march-sponsored-submit-v1, wallet, name: 'ExpeditionDepart', request, blockhash, transaction_b64}
// The program makes a march's payer fund its escrow (tip + march fee + seal bond; a boundary departure also its transit
// record's rent), so a march cannot be fee-only: the operator funds the whole march. Same order as the act above, with
// the march's own rebuild (local-play-march.mjs / fexpedition-depart-message.mjs for the wallet, then
// `sponsoredActMessage`), the march's account read plus the Season (march fee, seal bond, tip floor), the tip pinned to
// the Season's minimum (SponsorMarchTip), the book holding fee + escrow (+ rent) inside the march limits
// (SponsorMarchDailyCount / SponsorMarchWalletLimit) and the shared daily SOL cap, and a simulation that may move no
// more than that (SponsorMarchOverCost). The status routes are the wallet-paid march's (march/status, expedition/status).
// No key is held, nothing is signed here (but for the fee-paid act above). Off unless the operator starts the gateway with `--devnet-play`
// (config.mjs devnetPlayConfigProblems: cluster devnet, an https RPC; the offline test form only on loopback).
import { createHash, createPublicKey, verify as edVerify } from 'node:crypto';
import { decode, encode } from '../../client/src/base58.mjs';
import { parseTransaction, wireTransaction } from '../../client/src/solana-tx.mjs';
import { seasonAddresses } from '../../../permutation-server/web/frontier/faddr.mjs';
import { WIDE_CLAIM } from '../../../permutation-server/web/frontier/flocalplay-wide.mjs';
import { createPacedRpc, paceOf, rpcOnce } from './rpc-pace.mjs';
import { playSentRecord } from './play-sent.mjs';
import { measureOrder } from './payer-measure.mjs';
import { redactRpcUrl } from './rpc-fallback.mjs';
import { addressBucket } from '../guards.mjs';
import { SPONSOR_VILLAGE_TRIES } from './join-sponsor.mjs';
import { LocalActError, localActAccountOf, localActAccountsCheck, localActHoldingAt, localActIntent, localActMessage, localActSubmit, runnerRejection, sendRefusalDetail } from './local-play-act.mjs';
import { LOCALNET_PLAYABLE_LANE } from './playable-lane-profile.mjs';
import { expeditionDepartPrepareRequest, DEPART_PREPARE_PROGRAM_VERSION } from './expedition-depart-prepare.mjs';
import { departUnsignedMessage, DEVNET_DEPART_CU_LIMIT, DEVNET_DEPART_LOADED_LIMIT } from '../../../permutation-server/web/frontier/fexpedition-depart-message.mjs';
import { singleSigned } from './local-play-relay.mjs';
import { LocalMarchError, localMarchAccountOf, localMarchAccountsCheck, localMarchIntent, localMarchMessage, localMarchSubmit, sealBinding } from './local-play-march.mjs';
import { OUTPOST_ACT, OUTPOST_HOLDING_BYTES } from '../../../permutation-server/web/frontier/fdevnet-outpost.mjs';
import { WIDE_VILLAGE_ACTS, WIDE_ROSTER_BYTES, wideVillageAccounts } from '../../../permutation-server/web/frontier/flocalplay-wide-host.mjs';
import { worldIdOf, ringPosition } from '../../../permutation-server/web/frontier/map/wide.mjs';
import { RENT_CONTEXT_SCHEMA, RENT_HOLDING_BYTES, clusterRentAnswer } from '../../../permutation-server/web/frontier/frent.mjs';
import { TERRITORY_CLAIM, TERRITORY_PROVINCE_BYTES, TERRITORY_PLAYER_BYTES, territoryProvinceAddress, territoryPlayerAddress, decodeTerritoryPlayer, citizenTagOf } from '../../../permutation-server/web/frontier/flocalplay-territory.mjs';
import { wideProvinceAddress } from '../../../permutation-server/web/frontier/flocalplay-wide.mjs';
import { DEVNET_SPONSORED_ACT_COMMANDS, DEVNET_SPONSORED_ACT_CONTEXT_SCHEMA, DEVNET_SPONSORED_ACT_ROUTE, DEVNET_SPONSORED_ACT_SUBMIT_SCHEMA, DEVNET_UNSPONSORED_ACTS,
  SPONSORED_ACT_FEE, sponsoredActMessage, DEVNET_SPONSORED_MARCH_ROUTE, DEVNET_SPONSORED_MARCH_SUBMIT_SCHEMA, DEVNET_SPONSORED_MARCH_COMMANDS,
  sponsoredMarchWorst } from '../../../permutation-server/web/frontier/fsponsored-act.mjs';
import { minTipLamports } from '../../../permutation-server/web/sdk/frontier/fees.mjs';
import { RouteError } from '../routes/errors.mjs';
import { RESEARCH_ACTS, NATIONS, decodeNationResearch, decodeResearchWorld, nationResearchAddress, researchWorldAddress } from '../../../permutation-server/web/frontier/flocalplay-research.mjs';
import { viewOf } from './world-research.mjs';
import { decodePrefix } from '../../../permutation-server/web/frontier/fcodec.mjs';
import { profileForHash } from '../../../permutation-server/web/sdk/frontier/profile.mjs';

/** The commands a devnet page sends itself (the first village, its economy, the wide claim). */
// (devnet-page-outpost: and FileOutpost, the second and third village)
// (devnet-p17: and a wide village's own Harvest, Build, Train and Muster)
// (devnet-territory-dev: and the single-tile claim of a territory world)
export const DEVNET_ACT_COMMANDS = Object.freeze(['Join', 'PlaceHome', 'Harvest', 'Build', 'Train', 'Muster', 'FileTicket', WIDE_CLAIM, OUTPOST_ACT, ...WIDE_VILLAGE_ACTS, TERRITORY_CLAIM]);
/** world4-research-driver: with `--devnet-play-research` (a world whose authority starts research: world 4) world goal ②'s
 * pledge and apply join the acts, and the research card's read is served — the page takes the two only both together,
 * and shows their card only while that read finds a started world. Without the flag (world 3's gateway) neither. */
export const DEVNET_RESEARCH_ACT_COMMANDS = Object.freeze([...DEVNET_ACT_COMMANDS, ...RESEARCH_ACTS]);
/** world4-research-driver: the research card's read — `{schema, nation}` → `{schema, context_slot, bell, research: null | {view, history: []}}`. */
export const DEVNET_RESEARCH_CONTEXT_SCHEMA = 'frontier-devnet-play-research-context-v1';
/** How long one research read is shared by every asker (ms of the injected `now`): the public devnet RPC's budget. */
export const DEVNET_RESEARCH_CACHE_MS = 15_000;
/** p2-w4-console-noise-cleanup: how long the last GOOD research read may still be served when a fresh read fails (the
 * public RPC answered 429). The card's page asks once a minute, so two minutes bridges one or two throttled reads; the
 * answer carries its own `context_slot` and `bell`, and a turn is ten minutes. Past it the read fails as before (503). */
export const DEVNET_RESEARCH_STALE_MS = 120_000;
/** p2-w4-console-noise-cleanup: the same for the page's plain rent preview (`RENT_CONTEXT_SCHEMA`): a cluster constant the
 * page itself keeps for ten minutes (frent.mjs RENT_FRESH_MS). Only that preview; an act's own context is read afresh. */
export const DEVNET_RENT_STALE_MS = 600_000;
/** act-context-rpc-reads: how long one context blockhash read is shared (ms after it arrived). Q-ACR-1 (b), r0ze 2026-12-22
 * 12:04 JST: 1.5 s, inside the approved 1-2 s, so under sustained load the context asks getLatestBlockhash at most about
 * once per 1.5 s (within the public devnet RPC's ~1 request/s per method) and the shared blockhash is at most 1.5 s old,
 * far inside its ~60 s validity (and two same-bytes signs within it were already possible: the replay barrier answers
 * them). Reads in flight are shared by every concurrent asker. */
export const DEVNET_BLOCKHASH_SHARE_MS = 1_500;
/** act-context-rpc-reads: how long one context rent read (per size) is shared: a preview figure of a cluster constant (the
 * page itself keeps its rent answer RENT_FRESH_MS, 10 min); one minute, well inside a turn. */
export const DEVNET_RENT_SHARE_MS = 60_000;
/** The Clock sysvar (unix_timestamp i64 LE at 32) and its owner; the program's bell (clock.mjs BELL_SECS). */
export const CLOCK_SYSVAR = 'SysvarC1ock11111111111111111111111111111111';
const SYSVAR_OWNER = 'Sysvar1111111111111111111111111111111111111';
const BELL_SECS = 600;
/** devnet-territory-dev: the context of a tile claim — the blockhash, the cluster's rent of the two territory records, whether
 * each is there, whether the target's wide province is, and the claimer's tiles (the ore price of the next one). */
export const DEVNET_TERRITORY_CONTEXT_SCHEMA = 'frontier-devnet-play-territory-context-v1';
// (territory-card, owner Q-PDT-1 (a)) the village card's own-land line: {schema, wallet} → the wallet's own territory summary
// as read (tiles, Σ excess distance, unpaid and since which bell); ONE getMultipleAccounts of one address, nothing kept.
export const DEVNET_LAND_SUMMARY_SCHEMA = 'frontier-devnet-play-territory-summary-v1';
/** devnet-p17: the context of a wide village's act — the blockhash, the cluster's rent of the wide roster, and whether it is there. */
export const DEVNET_WIDE_VILLAGE_CONTEXT_SCHEMA = 'frontier-devnet-play-wide-village-context-v1';
/** devnet-p17: a wide holding as the submit checks it (fwide.mjs: size, magic, the Season id at 8, the owner Citizen at 72). */
export const DEVNET_WIDE_HOLDING = Object.freeze({ SIZE: 1344, MAGIC: 'PSFXWHL1', SEASON_ID: 8, OWNER_CITIZEN: 72 });
/** devnet-page-outpost: the context of a FileOutpost — the blockhash, and the cluster's rent of the Holding it escrows. */
export const DEVNET_OUTPOST_CONTEXT_SCHEMA = 'frontier-devnet-play-outpost-context-v1';
export const DEVNET_ACT_ROUTES = Object.freeze({ context: 'POST /f/devnet-play/act/context', submit: 'POST /f/devnet-play/act/submit', status: 'POST /f/devnet-play/act/status' });
// (item25-actions: the fee-paid two-signer act's own route; 403 SponsorActOff without --sponsor-acts)
export { DEVNET_SPONSORED_ACT_ROUTE, DEVNET_SPONSORED_ACT_COMMANDS, DEVNET_SPONSORED_ACT_CONTEXT_SCHEMA, DEVNET_SPONSORED_ACT_SUBMIT_SCHEMA };
// (item25-depart: the operator-paid march's own route; 403 SponsorMarchOff without --sponsor-marches)
export { DEVNET_SPONSORED_MARCH_ROUTE, DEVNET_SPONSORED_MARCH_SUBMIT_SCHEMA, DEVNET_SPONSORED_MARCH_COMMANDS };
/** item25-depart: the Season fields a march's escrow reads (codec layout Season, web/frontier/abi.mjs). */
export const SEASON_MARCH = Object.freeze({ SIZE: 2048, MAGIC: 'PSF1SEAS', MARCH_FEE: 280, SEAL_BOND: 288, MIN_REVEAL_PRIORITY_MILLI: 296, REVEAL_CU_LIMIT: 300, REVEAL_LOADED_LIMIT: 480 });
/** item25-actions: the Citizen's session key and its expiry (codec layout Citizen: SESSION @96, SESSION_EXPIRY i64 @128). */
export const CITIZEN_SESSION = Object.freeze({ SESSION: 96, SESSION_EXPIRY: 128 });
/** devnet-page-war: the ordinary sealed march (Depart) of the devnet page, wallet-paid as the acts. */
export const DEVNET_MARCH_COMMANDS = Object.freeze(['Depart']);
export const DEVNET_MARCH_ROUTES = Object.freeze({ submit: 'POST /f/devnet-play/march/submit', status: 'POST /f/devnet-play/march/status' });
export const DEVNET_MARCH_SUBMIT_SCHEMA = 'frontier-devnet-play-march-submit-v1';
export const DEVNET_MARCH_STATUS_SCHEMA = 'frontier-devnet-play-march-status-v1';
/** devnet-p15-p9 (P15): the boundary departure of the devnet page, wallet-paid as the acts; the rest is keeper A's. */
export const DEVNET_EXPEDITION_COMMANDS = Object.freeze(['ExpeditionDepart']);
export const DEVNET_EXPEDITION_ROUTES = Object.freeze({ submit: 'POST /f/devnet-play/expedition/submit', status: 'POST /f/devnet-play/expedition/status' });
export const DEVNET_EXPEDITION_SUBMIT_SCHEMA = 'frontier-devnet-play-expedition-submit-v1';
export const DEVNET_EXPEDITION_STATUS_SCHEMA = 'frontier-devnet-play-expedition-status-v1';
/** devnet-p15-p9: the context of a boundary departure — the blockhash, and the cluster's rent of the transit record the
 * Depart creates from the wallet (`OWNED_BRIDGE_LEN` 336 bytes, `proc/wide_expedition_exec.rs`), so the page's preview
 * names everything the wallet pays. */
export const DEVNET_EXPEDITION_CONTEXT_SCHEMA = 'frontier-devnet-play-expedition-context-v1';
export const DEVNET_EXPEDITION_TRANSIT_BYTES = 336;
export const DEVNET_ACT_INFO_SCHEMA = 'frontier-devnet-play-act-info-v1';
export const DEVNET_ACT_CONTEXT_SCHEMA = 'frontier-devnet-play-act-context-v1';
export const DEVNET_ACT_SUBMIT_SCHEMA = 'frontier-devnet-play-act-submit-v1';
export const DEVNET_ACT_STATUS_SCHEMA = 'frontier-devnet-play-act-status-v1';
/** Signatures kept for the status route and the replay barrier (oldest forgotten first; a blockhash lives ~1-2 min). */
export const DEVNET_ACT_MAX_HISTORY = 8192;
/** The offline test form's RPC: the in-process localnet on the M1 port range (never 41970), nothing else. */
export const DEVNET_PLAY_OFFLINE_RPC = /^http:\/\/127\.0\.0\.1:(4[1][0-9]{3})$/;
const HARD_REFUSED_HOSTS = ['mainnet', 'testnet'];

/**
 * launch lane 2: the RPC gave no usable answer and nothing was sent: the same 503 code as before, now with when to try again
 * (`Retry-After`, and `retryIn` seconds in the body). `e`: what the read failed with; rpc-pace.mjs RpcBusy knows the time.
 */
const RETRY_IN_MS = 5_000, MAX_RETRY_IN_S = 600;
const noAnswer = (code, e = null) => {
  const known = code.startsWith('LocalMarch') ? new LocalMarchError(code) : new LocalActError(code);
  const retryIn = Math.min(MAX_RETRY_IN_S, Math.max(1, Math.ceil((e?.retryInMs ?? RETRY_IN_MS) / 1000)));
  return Object.assign(new RouteError(known.status, known.message, code, { retryIn }), { headers: { 'Retry-After': String(retryIn) }, comeBackMs: retryIn * 1000 });
};
const fail = code => { throw code === 'LocalActRpcUnavailable' ? noAnswer(code) : new LocalActError(code); };
const mfail = (code, detail) => { throw code === 'LocalMarchRpcUnavailable' ? noAnswer(code) : new LocalMarchError(code, detail); };
/** How long an order waits for a limited RPC: until its place to send (its account read and the line, together), and until its
 *  simulation is done. The page and the residents give an answer 30 s: the send itself must still fit. And any other read. */
export const DEVNET_LINE_WAIT_MS = 12_000;
export const DEVNET_ORDER_WAIT_MS = 18_000;
export const DEVNET_READ_WAIT_MS = 12_000;
/** A blockhash is good for this many blocks after its own. */
const BLOCKHASH_BLOCKS = 150;
/** Side branches are shorter than this while the network is whole: a node whose newest block is that many slots past a final one
 *  stands on it. (Not so for a node cut off with a minority of the network for longer: nothing here notices that.) */
const FINAL_SLOTS = 32;
/** What landed in its last 300 blocks every node knows (Solana's MAX_RECENT_BLOCKHASHES); what is older, only one that keeps it. */
const KNOWN_SLOTS = 300;
/** And once a final block is this many past them, no node has those blocks in that short memory any more: who knows them has them in its history. */
const OLD_BLOCKS = 400;
/** An order older than that which could not be proven lost: how long until `wordOf` tries again (it takes reads that nobody shares). */
const LATE_PROOF_MS = 10_000;
/** How long an order on a blockhash not handed out here is held back for what `lifeOf` needs, at most. */
const LIFE_WAIT_MS = 2_000;
/** A node that answers here is fewer blocks than this behind the others, where no read shows how many (one that is 128 slots behind no longer calls itself healthy). */
const BEHIND_BLOCKS = 400;
/** How long a display read that has a kept good answer waits for a newer one. */
export const DEVNET_DISPLAY_WAIT_MS = 2_500;
const check = (ok, code = 'LocalActInvalid') => { if (!ok) fail(code); };
const exact = (v, keys) => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
const address = s => { try { return typeof s === 'string' && s.length <= 44 && decode(s).length === 32 && encode(decode(s)) === s; } catch { return false; } };
const sha = b => createHash('sha256').update(b).digest('hex');
const SPKI_ED25519 = Buffer.from('302a300506032b6570032100', 'hex');
const edKey = raw => createPublicKey({ key: Buffer.concat([SPKI_ED25519, Buffer.from(raw)]), format: 'der', type: 'spki' });
/** The home `{p, q, site}` of an original host's 56-byte reference (hex): byte 0 = 1, world 32, ring u64 BE, wedge, pos u64 BE, site, gen, seq. */
export function hostHome(hex) {
  const b = Buffer.from(hex, 'hex');
  const ring = b.readBigUInt64BE(33), wedge = b[41], pos = b.readBigUInt64BE(42);
  let p = ring - pos, q = pos;
  for (let i = 0; i < wedge; i++) [p, q] = [-q, p + q];
  return { p: Number(p), q: Number(q), site: b[50] };
}

/**
 * What is wrong with a gateway configuration that asks for the devnet play routes (empty when they may be served):
 * `{cluster, rpc, programId, seasonId, devnetPlay, devnetPlayRulesetHash, devnetPlayOfflineRpc}`.
 * There is no default devnet RPC: the operator names one (https, no credentials in the URL, never a mainnet or
 * testnet host). `devnetPlayOfflineRpc` (TEST ONLY) allows the in-process localnet on loopback instead, so the page
 * can be proven against the exact devnet `.so` offline; it never allows any other http URL.
 */
export function devnetPlayConfigProblems(cfg) {
  // (world4-research-driver: the research acts ride on the devnet play routes only)
  if (!cfg?.devnetPlay) return cfg?.devnetPlayResearch ? ['--devnet-play-research needs --devnet-play'] : [];
  const out = [];
  if (cfg.cluster !== 'devnet') out.push(`--devnet-play: cluster ${cfg.cluster}; the devnet play routes serve a devnet season only`);
  if (!address(cfg.programId)) out.push('--devnet-play needs --program (a base58 address)');
  else if (cfg.programId === LOCALNET_PLAYABLE_LANE.program) out.push('--devnet-play: the program is the localnet lane\'s [0x45; 32] (local play has its own relay)');
  if (!/^[0-9]{1,20}$/.test(String(cfg.seasonId ?? ''))) out.push('--devnet-play needs --season');
  if (!/^[0-9a-f]{64}$/.test(String(cfg.devnetPlayRulesetHash ?? ''))) out.push('--devnet-play needs --devnet-play-ruleset-hash (64 hex, the Season\'s RULESET_HASH)');
  // (G-2) errors name an RPC by scheme and host only (redactRpcUrl): a provider URL may carry an API key.
  const R = redactRpcUrl;
  let u = null; try { u = new URL(cfg.rpc); } catch { out.push('--rpc is not a URL'); }
  if (u) {
    if (cfg.devnetPlayOfflineRpc) {
      const m = DEVNET_PLAY_OFFLINE_RPC.exec(String(cfg.rpc));
      if (!m || Number(m[1]) === 41970) out.push(`--devnet-play-offline-rpc: ${R(cfg.rpc)} is not the in-process localnet (http://127.0.0.1:41000-41999, never 41970)`);
      if (cfg.rpcFallback?.length) out.push('--devnet-play-offline-rpc: no --rpc-fallback (the offline test form has one chain)');
    } else {
      // The primary and every read-only fallback (rpc-fallback.mjs) pass the same devnet-only rule.
      [['--rpc', cfg.rpc], ...(cfg.rpcFallback ?? []).map((f, i) => [`--rpc-fallback #${i + 1}`, f])].forEach(([flag, url], i) => {
        let v = u;
        if (i > 0) { try { v = new URL(url); } catch { return; } } // rpcFallbackProblems names a fallback that is not a URL
        if (v.protocol !== 'https:') out.push(`${flag} ${R(url)}: the devnet play routes send through an https RPC only`);
        if (v.username || v.password) out.push(`${flag} ${R(url)}: no credentials in the URL`);
        const host = v.hostname.toLowerCase();
        for (const bad of HARD_REFUSED_HOSTS) if (host.includes(bad)) out.push(`${flag} ${R(url)}: host ${host} is refused (${bad}); devnet only`);
      });
    }
  }
  return out;
}

/**
 * The flow over `cfg` (devnetPlayConfigProblems must be empty) and `rpc(method, params)` → the JSON-RPC answer.
 * → `{routes, info(), context(body), submit(body), status(body), stats()}`. Constructing it reads and sends nothing.
 */
// (item25-actions) `sponsor`: null (no fee-paid acts), or `{book, payers: {draw() → address, has(address), cosign(address,
//  message) → 64 bytes}}` — the operator's book (join-sponsor.mjs) and the relay pool, wired by app.mjs.
// `store`: the relay's state file `{state, save()}`, where what was sent is kept over a restart (play-sent.mjs).
export function createDevnetPlayAct({ cfg, rpc = createPacedRpc({ call: (m, p, o) => rpcOnce(cfg.rpc, m, p, o), pace: paceOf(cfg.rpc) }), now = () => Date.now(), sponsor = null, store = { state: {}, save() {} }, log = () => {} }) {
  const problems = devnetPlayConfigProblems({ ...cfg, devnetPlay: true });
  if (problems.length) throw new Error('devnet play refused: ' + problems.join('; '));
  const seasonId = String(cfg.seasonId);
  // (world4-research-driver: research only with --devnet-play-research)
  const research = cfg.devnetPlayResearch === true;
  const commands = research ? DEVNET_RESEARCH_ACT_COMMANDS : DEVNET_ACT_COMMANDS;
  const A = seasonAddresses(cfg.programId, seasonId);
  const base = Object.freeze({ program: cfg.programId, season: A.season, seasonId, rulesetHash: cfg.devnetPlayRulesetHash });
  const seen = new Map();   // digest → {signature, name, at}; also the status route's list
  const remember = (digest, e) => { seen.set(digest, e); while (seen.size > DEVNET_ACT_MAX_HISTORY) seen.delete(seen.keys().next().value); };
  const kept = playSentRecord(store, { now, log });
  for (const [digest, e] of kept.entries()) remember(digest, Object.freeze(e));
  // (launch lane 2, rpc-pace.mjs: every call says until when it can wait, and what goes first: 3 the rest of an order that has
  //  its place to send, 2 what a player needs to order at all — a blockhash, the order's own accounts, what became of the
  //  last one —, 1 the line of orders, 0 every preview. `rpc` may be a plain (method, params) function — with
  //  --rpc-fallback, and in tests — which just ignores all of it)
  const clock = rpc.now ?? Date.now;
  const readWait = () => ({ deadline: clock() + DEVNET_READ_WAIT_MS, priority: 0 });   // (a context with several reads takes ONE for all)
  const orderWait = () => { const t = clock(); return { start: { deadline: t + DEVNET_LINE_WAIT_MS, priority: 2, order: true }, line: { deadline: t + DEVNET_LINE_WAIT_MS, priority: 1 }, last: { deadline: t + DEVNET_ORDER_WAIT_MS, priority: 3 } }; };
  const ask = async (method, params, wait = readWait(), code = 'LocalActRpcUnavailable') => {
    let r; try { r = await rpc(method, params, wait); } catch (e) { throw noAnswer(code, e); }
    if (!r || r.error !== undefined) throw noAnswer(code);
    return r;
  };
  /** The place of an order's ONE send, taken before anything is counted: a limited RPC refuses here, never the send. `who`: the
   *  player, whose place in the line is kept when the answer is "come back in N seconds"; `needs`: what else the order asks for it. */
  const sendPlace = async (wait, who, { needs, code = 'LocalActRpcUnavailable' } = {}) => {
    if (!rpc.permit) return { keep: () => {}, send: async (params, before) => { before(); return rpc('sendTransaction', params); } };
    try { return await rpc.permit({ ...wait.line, who, needs }); } catch (e) { throw noAnswer(code, e); }
  };
  /**
   * The ONE send of an order, in its `place`: `tx` (base64) leaves, and in the same instant `entry` is what is known of these
   * bytes (until then: `waiting`), written down first (`commit`: together with the operator's book). → the RPC's answer, or
   * null when it gave none: then nobody can say here whether they arrived. It throws only when nothing left, and leaves
   * nothing behind then; the player's place stays the player's.
   */
  const sendOnce = async (place, { digest, entry, tx, wait, code = 'LocalActRpcUnavailable', commit = null }) => {
    let left = false;
    if (!seen.has(digest)) remember(digest, Object.freeze({ ...entry, waiting: true }));
    try {
      return await place.send([tx, { encoding: 'base64', preflightCommitment: 'confirmed', maxRetries: 5 }],
        () => { kept.note(digest, entry, commit); remember(digest, Object.freeze(entry)); left = true; }, wait.last.deadline);
    } catch (e) {
      if (left) return null;
      seen.delete(digest);
      if (e?.code !== 'RpcBusy') throw e;
      const told = noAnswer(code, e);
      place.keep(told.comeBackMs);
      throw told;
    }
  };
  const world = worldIdOf(A.season, cfg.programId);
  // (act-context-rpc-reads, World 4's 429s on one public RPC: the context routes' READS are shared. A read in flight is
  //  shared by every concurrent asker, and its answer for DEVNET_BLOCKHASH_SHARE_MS (blockhash: 1.5 s, Q-ACR-1 (b)) or
  //  DEVNET_RENT_SHARE_MS (rent: a cluster constant moved only by a feature gate) after it arrived; a failed read is never
  //  kept. Only the PREVIEW reads of the context routes use them: submit's account reads, the sponsor's balance,
  //  simulation and rent figures, the status reads and sendTransaction are each asked afresh, as before — reads that
  //  WAIT together may leave as one call, rpc-pace.mjs, and are still read after each was asked. Two more are shared: for
  //  `wordOf` the newest final block, `finalBlock` (what is final stays so), and for `lifeOf` the latest blockhash, while
  //  it is in flight.)
  const shared = ttlMs => {
    let entry = null;   // {read: Promise, at: null (in flight) | ms of `now` it arrived}
    return readNow => {
      const t = now();
      if (entry !== null && (entry.at === null || (t >= entry.at && t - entry.at < ttlMs))) return entry.read;
      const e = { read: null, at: null };
      e.read = readNow().then(v => { e.at = now(); return v; }, err => { if (entry === e) entry = null; throw err; });
      entry = e;
      return e.read;
    };
  };
  // (p2-w4-console-noise-cleanup, 2026-12-23: World 4's page logged 503s at load with nobody joined — the research card's
  //  read and the rent preview, both DISPLAY reads, failing whenever the public RPC throttled the gateway (429 →
  //  LocalActRpcUnavailable). Such a read now falls back to its last good answer while that is younger than `staleMs`;
  //  only an RPC failure is bridged (every other refusal passes), nothing is kept from a failed read, and with no good
  //  answer young enough the failure is answered as before. NEVER used for a blockhash, an act's account reads, the
  //  sponsor's figures, a status read or a send: an order that is attempted still gets the real error.)
  const lastGood = staleMs => {
    let last = null;   // {value, at}
    return async read => {
      const fresh = read().then(value => { last = { value, at: now() }; return value; });
      const young = () => { const t = now(); return last !== null && t >= last.at && t - last.at < staleMs; };
      if (young()) {
        // (launch lane 2: a limited RPC now makes this read WAIT instead of failing at once; a display that has a good
        //  answer does not wait with it. The read goes on, and the next asker gets what it brings.)
        const kept = last.value; let timer;
        const slow = new Promise(r => { timer = setTimeout(() => r(kept), DEVNET_DISPLAY_WAIT_MS); });
        try { return await Promise.race([fresh, slow]); } catch (e) { if (e?.code === 'LocalActRpcUnavailable' && young()) return last.value; throw e; } finally { clearTimeout(timer); fresh.catch(() => {}); }
      }
      try { return await fresh; } catch (e) {
        if (e?.code === 'LocalActRpcUnavailable' && young()) return last.value;   // (another read brought one meanwhile)
        throw e;
      }
    };
  };
  const blockhashShare = shared(DEVNET_BLOCKHASH_SHARE_MS), lifeShare = shared(0);
  // (the blockhashes handed out → `{lastValid, slot}`, the latest thousand; and the height the chain had at the newest read)
  const handed = new Map(); let height = 0;
  /** The cluster's latest blockhash at `confirmed`, checked → `{hash, lastValid, slot}` (shared: DEVNET_BLOCKHASH_SHARE_MS). */
  const latestBlockhash = (wait = readWait(), share = blockhashShare) => share(async () => {
    const r = await ask('getLatestBlockhash', [{ commitment: 'confirmed' }], { ...wait, priority: 2 });
    const v = r.result?.value, slot = r.result?.context?.slot;
    if (!address(v?.blockhash) || !Number.isSafeInteger(v.lastValidBlockHeight) || v.lastValidBlockHeight < 0 || !Number.isSafeInteger(slot) || slot < 0) fail('LocalActRpcUnavailable');
    height = Math.max(height, v.lastValidBlockHeight - BLOCKHASH_BLOCKS);
    handed.delete(v.blockhash); handed.set(v.blockhash, { lastValid: v.lastValidBlockHeight, slot }); if (handed.size > 1_000) handed.delete(handed.keys().next().value);
    return Object.freeze({ hash: v.blockhash, lastValid: v.lastValidBlockHeight, slot });
  });
  /** An order signed on a blockhash the chain is past can never land: the answer its simulation would give (sign on a new one),
   *  without asking, so an order that came back late keeps its place in the line for the one signed anew. */
  const pastBlockhash = hash => handed.get(hash)?.lastValid < height;
  const freshBlockhash = hash => { if (pastBlockhash(hash)) throw new LocalActError('LocalActRejected', { err: 'BlockhashNotFound', logs: [] }); };
  /** A slot at which a march's blockhash was known: that of the answer it was handed out from, or of the march's own account read. */
  const knownAt = (hash, slot) => handed.get(hash)?.slot ?? slot;
  /**
   * What `wordOf` needs to prove that an order never landed: the slot its blockhash is of, and the height of the last block it is
   * good for. Kept with the order (play-sent.mjs), so the next gateway can prove it too.
   * For a blockhash not handed out here (this gateway was started while the order was being signed): those of a NEWER one, read
   * before the order leaves. The order is good for no longer than that one, so the proof comes a little later, never too soon. It is
   * newer for sure when its node is as far as one that knows the order's own. When not, that node may be behind and call an older one
   * the latest: then the order may land up to `spare` blocks after its end, and `lastValid` says so. So many are they as that node is
   * slots behind the other (the order's own is of no later slot than one at which it is known, and a slot has one block at most), or
   * BEHIND_BLOCKS when nobody says that it is known. When the newer one cannot be read in time: nothing, and the order leaves all the
   * same. (Asked once the order has its place to send, not before: one that is told to come back costs the RPC no more than it did.)
   */
  const lifeOf = async hash => {
    if (handed.has(hash)) return { ...handed.get(hash) };
    const wait = { deadline: clock() + LIFE_WAIT_MS, priority: 2 };
    const newer = async () => {
      const known = await ask('isBlockhashValid', [hash, { commitment: 'confirmed' }], wait).then(r => r.result, () => null);
      const { lastValid, slot } = await latestBlockhash(wait, lifeShare), from = known?.value === true ? known.context?.slot : null;
      const spare = Number.isSafeInteger(from) ? Math.max(0, from - slot) : BEHIND_BLOCKS;
      return { lastValid: lastValid + spare, slot, ...(spare ? { spare } : {}) };
    };
    let timer; const late = new Promise(r => { timer = setTimeout(r, LIFE_WAIT_MS, {}); });
    return Promise.race([newer().catch(() => ({})), late]).finally(() => clearTimeout(timer));
  };
  /** A sent order → how far its proof is (`wordOf`): `{past, old: a slot by which there is a final block past its last one, and one OLD_BLOCKS
   *  past that, before, after: the blocks around those it could be in (`blockAt`), next: not tried again before that, gone: the slot of the answer that proved it}`. */
  const proofs = new WeakMap();
  /** The addresses (`addressBucket`) for which such reads of blocks are under way: one order's at a time for each. They are few, and so everybody has a turn. */
  const proving = new Set();
  const finalShare = shared(DEVNET_BLOCKHASH_SHARE_MS);
  /** The cluster's newest final block → `{slot, height}` (one read for everybody who asks, as `latestBlockhash`). */
  const finalBlock = wait => finalShare(async () => {
    const r = await ask('getLatestBlockhash', [{ commitment: 'finalized' }], wait), slot = r.result?.context?.slot, lastValid = r.result?.value?.lastValidBlockHeight;
    if (!Number.isSafeInteger(slot) || slot < 0 || !Number.isSafeInteger(lastValid)) fail('LocalActRpcUnavailable');
    return Object.freeze({ slot, height: lastValid - BLOCKHASH_BLOCKS });
  });
  /** The final block at `slot` → its height, the slot of the one before it, and up to 20 of its transactions, from all over it. */
  const blockAt = async (slot, wait) => {
    const block = (await ask('getBlock', [slot, { transactionDetails: 'signatures', rewards: false, maxSupportedTransactionVersion: 0, commitment: 'finalized' }], wait)).result, all = block?.signatures;
    if (!Array.isArray(all) || !all.every(x => typeof x === 'string')) fail('LocalActRpcUnavailable');
    return Object.freeze({ slot, height: block.blockHeight, parent: block.parentSlot, some: all.filter((_, i) => i % Math.ceil(all.length / 20) === 0) });
  };
  const rentPreviewLastGood = lastGood(DEVNET_RENT_STALE_MS);
  const blockhashAnswer = bh => ({ hash: bh.hash, last_valid_block_height: String(bh.lastValid), context_slot: String(bh.slot) });
  const rentShares = new Map();   // bytes → shared read (a handful of fixed sizes)
  /** The cluster's rent-exempt minimum of `bytes`, checked (shared per size: DEVNET_RENT_SHARE_MS). Context previews only. */
  const rentFor = (bytes, wait) => {
    if (!rentShares.has(bytes)) rentShares.set(bytes, shared(DEVNET_RENT_SHARE_MS));
    return rentShares.get(bytes)(async () => {
      const x = (await ask('getMinimumBalanceForRentExemption', [bytes, { commitment: 'confirmed' }], wait)).result;
      if (!Number.isSafeInteger(x) || x < 0) fail('LocalActRpcUnavailable');
      return x;
    });
  };
  /** devnet-p17: the wide accounts of `village` `{p, q, site}` (decimal p/q strings, ring 129+), or LocalActInvalid. */
  const wideOf = village => {
    check(exact(village, ['p', 'q', 'site']) && typeof village.p === 'string' && typeof village.q === 'string' && /^-?(0|[1-9][0-9]{0,17})$/.test(village.p)
      && /^-?(0|[1-9][0-9]{0,17})$/.test(village.q) && Number.isInteger(village.site) && village.site >= 0 && village.site <= 11);
    let ring; try { ring = ringPosition(BigInt(village.p), BigInt(village.q)).ring; } catch { fail('LocalActInvalid'); }
    check(ring >= 129n);
    return wideVillageAccounts({ programId: cfg.programId, seasonId, world, village });
  };
  /** devnet-p17: the wide-village context — a blockhash, the roster's rent on this cluster, and whether the roster is there. */
  const wideVillageContext = async body => {
    check(exact(body, ['schema', 'wallet', 'village']) && address(body.wallet));
    const acc = wideOf(body.village);
    const wait = readWait();
    const bh = await latestBlockhash(wait);
    const rent = await rentFor(WIDE_ROSTER_BYTES, wait);
    const got = await ask('getMultipleAccounts', [[acc.roster], { encoding: 'base64', commitment: 'confirmed' }], wait);
    const rows = got.result?.value;
    if (!Array.isArray(rows) || rows.length !== 1) fail('LocalActRpcUnavailable');
    const roster = localActAccountOf(rows[0]);
    return { wallet: body.wallet, blockhash: blockhashAnswer(bh),
      roster_rent: String(rent), roster_present: roster !== null && roster.owner === cfg.programId };
  };
  /** devnet-territory-dev: the target `{p, q}` of a tile claim (decimal strings, a wide ring), or LocalActInvalid. */
  const wideTarget = target => {
    check(exact(target, ['p', 'q']) && typeof target.p === 'string' && typeof target.q === 'string' && /^-?(0|[1-9][0-9]{0,17})$/.test(target.p) && /^-?(0|[1-9][0-9]{0,17})$/.test(target.q));
    let ring; try { ring = ringPosition(BigInt(target.p), BigInt(target.q)).ring; } catch { fail('LocalActInvalid'); }
    check(ring >= 129n);
    return { p: target.p, q: target.q };
  };
  /** devnet-territory-dev: the tile claim's context (DEVNET_TERRITORY_CONTEXT_SCHEMA). Four reads (the blockhash and the two rents shared: latestBlockhash / rentFor). */
  const territoryContext = async body => {
    check(exact(body, ['schema', 'wallet', 'target']) && address(body.wallet));
    const t = wideTarget(body.target);
    const citizen = A.of('Citizen', { wallet: body.wallet });
    const wait = readWait();
    const bh = await latestBlockhash(wait);
    const [provinceRent, playerRent] = await Promise.all([rentFor(TERRITORY_PROVINCE_BYTES, wait), rentFor(TERRITORY_PLAYER_BYTES, wait)]);
    const keys = [territoryProvinceAddress(A.season, cfg.programId, t.p, t.q), territoryPlayerAddress(A.season, cfg.programId, citizen), wideProvinceAddress(A.season, cfg.programId, t.p, t.q)];
    const got = await ask('getMultipleAccounts', [keys, { encoding: 'base64', commitment: 'confirmed' }], wait);
    const rows = got.result?.value;
    if (!Array.isArray(rows) || rows.length !== 3) fail('LocalActRpcUnavailable');
    const [tp, pl, wp] = rows.map(localActAccountOf);
    const ours = a => a !== null && a.owner === cfg.programId;
    const summary = ours(pl) ? decodeTerritoryPlayer(Uint8Array.from(pl.bytes)) : null;
    return { wallet: body.wallet, blockhash: blockhashAnswer(bh),
      province_rent: String(provinceRent), province_present: ours(tp), player_rent: String(playerRent), player_present: summary !== null,
      wide_province_present: ours(wp), tiles: summary === null ? 0 : summary.tiles, unpaid: summary === null ? false : summary.unpaid };
  };
  /** territory-card: the wallet's own territory summary (DEVNET_LAND_SUMMARY_SCHEMA). One read, nothing kept. */
  const landSummary = async body => {
    check(exact(body, ['schema', 'wallet']) && address(body.wallet));
    const citizen = A.of('Citizen', { wallet: body.wallet });
    const got = await ask('getMultipleAccounts', [[territoryPlayerAddress(A.season, cfg.programId, citizen)], { encoding: 'base64', commitment: 'confirmed' }]);
    const rows = got.result?.value, slot = got.result?.context?.slot;
    if (!Array.isArray(rows) || rows.length !== 1 || !Number.isSafeInteger(slot) || slot < 0) fail('LocalActRpcUnavailable');
    const pl = localActAccountOf(rows[0]);
    const s = pl !== null && pl.owner === cfg.programId ? decodeTerritoryPlayer(Uint8Array.from(pl.bytes)) : null;
    // (the record must name this wallet's Citizen: the seed says so; a record of another tag is answered as absent)
    const mine = s !== null && s.citizenTag === citizenTagOf(citizen) ? s : null;
    return { schema: DEVNET_LAND_SUMMARY_SCHEMA, wallet: body.wallet, context_slot: String(slot), player_present: mine !== null, tiles: mine?.tiles ?? 0,
      excess_sum: String(mine?.excessSum ?? 0), unpaid: mine?.unpaid ?? false, unpaid_since: mine?.unpaid ? mine.unpaidSince : null };
  };
  /**
   * world4-research-driver: ONE read of [Season, Clock, research world, six nations] at one slot, checked → `{slot, bell,
   * world, nations}` (`world` null: research not started). Shared by every asker for DEVNET_RESEARCH_CACHE_MS (a failed
   * read is not kept); anything unusable is LocalActRpcUnavailable.
   */
  const researchKeys = Object.freeze([A.season, CLOCK_SYSVAR, researchWorldAddress(A.season, cfg.programId), ...Array.from({ length: NATIONS }, (_, f) => nationResearchAddress(A.season, cfg.programId, f))]);
  const seasonProfile = profileForHash(cfg.devnetPlayRulesetHash) ?? 3;
  let researchCache = null;   // {at, read: Promise}
  const researchReadNow = async () => {
    const got = await ask('getMultipleAccounts', [[...researchKeys], { encoding: 'base64', commitment: 'confirmed' }]);
    const rows = got.result?.value, slot = got.result?.context?.slot;
    if (!Array.isArray(rows) || rows.length !== researchKeys.length || !Number.isSafeInteger(slot) || slot < 0) fail('LocalActRpcUnavailable');
    const [season, clock, w, ...ns] = rows.map(localActAccountOf);
    if (season === null || season.owner !== cfg.programId) fail('LocalActRpcUnavailable');
    let s; try { s = decodePrefix('Season', season.bytes, { profile: seasonProfile }); } catch { fail('LocalActRpcUnavailable'); }
    if (String(s?.seasonId) !== seasonId || typeof s.genesisTs !== 'bigint' || s.genesisTs < 0n || s.genesisTs > BigInt(Number.MAX_SAFE_INTEGER)) fail('LocalActRpcUnavailable');
    if (clock === null || clock.owner !== SYSVAR_OWNER || clock.bytes.length !== 40) fail('LocalActRpcUnavailable');
    const unix = Buffer.from(clock.bytes).readBigInt64LE(32);
    if (unix < 0n || unix > BigInt(Number.MAX_SAFE_INTEGER)) fail('LocalActRpcUnavailable');
    const bell = Math.max(0, Math.floor((Number(unix) - Number(s.genesisTs)) / BELL_SECS));
    // (an address no program account stands at — absent, or lamports sent to it — is "research not started")
    if (w === null || w.owner !== cfg.programId) return Object.freeze({ slot, bell, world: null, nations: null });
    const world = decodeResearchWorld(w.bytes);
    if (world === null || ![1, 2].includes(world.rule) || !Number.isInteger(world.era) || world.era < 1 || world.era > 3 || !Number.isSafeInteger(world.startBell)) fail('LocalActRpcUnavailable');
    const nations = ns.map((n, f) => {
      const d = n !== null && n.owner === cfg.programId ? decodeNationResearch(n.bytes) : null;
      if (d === null || d.nation !== f) fail('LocalActRpcUnavailable');
      return d;
    });
    return Object.freeze({ slot, bell, world, nations });
  };
  const researchRead = () => {
    const t = now();
    if (researchCache !== null && t >= researchCache.at && t - researchCache.at < DEVNET_RESEARCH_CACHE_MS) return researchCache.read;
    const read = researchReadNow();
    const entry = { at: t, read };
    researchCache = entry;
    read.catch(() => { if (researchCache === entry) researchCache = null; });
    return read;
  };
  const researchLastGood = lastGood(DEVNET_RESEARCH_STALE_MS);
  /** world4-research-driver: the research card's context (DEVNET_RESEARCH_CONTEXT_SCHEMA). */
  const researchContext = async body => {
    check(research, 'LocalActNotAllowed');
    check(exact(body, ['schema', 'nation']) && (body.nation === null || (Number.isInteger(body.nation) && body.nation >= 0 && body.nation < NATIONS)));
    const r = await researchLastGood(() => researchRead());
    return { schema: DEVNET_RESEARCH_CONTEXT_SCHEMA, context_slot: String(r.slot), bell: r.bell,
      research: r.world === null ? null : { view: viewOf(r.world, r.nations, body.nation, { bell: r.bell }), history: [] } };
  };
  /** devnet-p17: the wide holding as read — this program's, of this Season, the Citizen's own (refused before the send otherwise). */
  const wideHoldingCheck = (row, citizenAt) => {
    const h = localActAccountOf(row);
    check(h !== null && h.owner === cfg.programId, 'LocalActHolding');
    const b = Buffer.from(h.bytes);
    check(b.length === DEVNET_WIDE_HOLDING.SIZE && b.subarray(0, 8).toString('latin1') === DEVNET_WIDE_HOLDING.MAGIC
      && b.readBigUInt64LE(DEVNET_WIDE_HOLDING.SEASON_ID).toString() === seasonId, 'LocalActHolding');
    check(encode(b.subarray(DEVNET_WIDE_HOLDING.OWNER_CITIZEN, DEVNET_WIDE_HOLDING.OWNER_CITIZEN + 32)) === citizenAt, 'LocalActNotYourVillage');
  };
  /** The one read of the real accounts an act needs, checked (submit's step 3); → the Citizen as read. */
  const readChecked = async (intent, pins, wait) => {
    const citizenAt = A.of('Citizen', { wallet: pins.wallet });
    // (the wide claim's subject holding is its anchor: the first home, a legacy village of this Citizen — checked as one)
    // (world4-research-driver: a research act's village is its first home, or a WIDE village read at its canonical
    //  with-seed address — the local relay's own choice, `localActHoldingAt`; for every other act the same address as before)
    const holdingAt = localActHoldingAt(intent, A, pins);
    // (devnet-page-outpost: a FileOutpost's target Province too, read in the same call — absent: refused before the send)
    const provinceAt = intent.name === OUTPOST_ACT ? A.of('Province', intent.subject.sites[0]) : null;
    // (devnet-p17: a wide village's act — its wide holding and its own wide province, read in the same call)
    const wide = WIDE_VILLAGE_ACTS.includes(intent.name) ? wideOf(intent.subject.wide) : null;
    // (devnet-territory-dev: a tile claim's target wide province, read in the same call — absent: refused before the send)
    const tileAt = intent.name === TERRITORY_CLAIM ? wideProvinceAddress(A.season, cfg.programId, intent.subject.target.p, intent.subject.target.q) : null;
    const asked = [citizenAt, ...(holdingAt === null ? [] : [holdingAt]), ...(provinceAt === null ? [] : [provinceAt]), ...(wide === null ? [] : [wide.holding, wide.province]), ...(tileAt === null ? [] : [tileAt])];
    const got = await ask('getMultipleAccounts', [asked, { encoding: 'base64', commitment: 'confirmed' }], wait);
    const slot = got.result?.context?.slot, rows = got.result?.value;
    if (!Number.isSafeInteger(slot) || slot < 0 || !Array.isArray(rows) || rows.length !== asked.length) fail('LocalActRpcUnavailable');
    localActAccountsCheck(intent, pins, { citizenAt, holdingAt },
      [localActAccountOf(rows[0]), holdingAt === null ? undefined : localActAccountOf(rows[1])]);
    if (provinceAt !== null) { const pv = localActAccountOf(rows[2]); check(pv !== null && pv.owner === pins.program, 'LocalActProvinceAbsent'); }
    if (wide !== null) {
      const at = asked.length - 2;
      wideHoldingCheck(rows[at], citizenAt);
      const pv = localActAccountOf(rows[at + 1]); check(pv !== null && pv.owner === pins.program, 'LocalActProvinceAbsent');
    }
    if (tileAt !== null) { const pv = localActAccountOf(rows[asked.length - 1]); check(pv !== null && pv.owner === pins.program, 'LocalActProvinceAbsent'); }
    return localActAccountOf(rows[0]);
  };
  /** These bytes were posted before: their signature is named, so the sender can follow it. `sent: false`: that post still waits for
   *  its place here; until it is answered nothing was sent, and it may yet be refused. */
  const usedBefore = (digest, refusal) => { const e = seen.get(digest); if (e) throw refusal({ signature: e.signature, ...(e.waiting ? { sent: false } : {}) }); };
  /** item25-actions: the sponsor's refusal (an HTTP one, as the book's own). */
  const sponsorRefusal = (status, code, message, extra = {}) => new RouteError(status, `act refused: ${message}`, code, extra);
  const requireSponsor = () => { if (!sponsor) throw sponsorRefusal(403, 'SponsorActOff', 'this relay does not pay act fees (the operator has not turned on --sponsor-acts)'); };
  /** item25-actions: a blockhash and a pool payer to build the two-signer act on. */
  const sponsoredContext = async body => {
    requireSponsor();
    check(exact(body, ['schema', 'wallet']) && address(body.wallet));
    const feePayer = sponsor.payers.draw();
    const bh = await latestBlockhash();
    return { wallet: body.wallet, blockhash: blockhashAnswer(bh),
      fee_payer: feePayer, fee: String(SPONSORED_ACT_FEE) };
  };
  /** item25-actions: the payer's balance as the chain reads it (a safe integer), or LocalActRpcUnavailable. */
  const balanceOf = async (a, wait) => { const r = (await ask('getBalance', [a, { commitment: 'confirmed' }], wait)).result, x = r?.value; if (!Number.isSafeInteger(x) || x < 0) fail('LocalActRpcUnavailable'); return { lamports: x, slot: r.context?.slot }; };
  /** item25-depart: the operator-paid march's refusal (an HTTP one, as the book's own). */
  const marchRefusal = (status, code, message, extra = {}) => new RouteError(status, `march refused: ${message}`, code, extra);
  /**
   * item25-actions / item25-depart: the shared tail of a fee-paid act and an operator-paid march, synchronous up to the
   * book: hold `worst` lamports in the book (a refusal there leaves nothing claimed), the pool payer co-signs, the
   * replay claim; ONE simulation (signatures verified) reads the payer's balance before and after, and the payer may lose
   * at most `worst` (`over(moved)` is the refusal; it is measured again when something else moved the balance meanwhile);
   * the book's durable commit; ONE send; the book settles at what the simulation moved. Every refusal before the commit
   * gives back the hold and the replay claim.
   */
  const sponsoredSend = async ({ tx, feePayer, digest, wallet, ip, name, worst, march = false, over, entry, answer, wait }) => {
    const ticket = sponsor.book.reserveAct({ wallet, ip, worstLamports: worst, march });
    let signature;
    try { signature = encode(sponsor.payers.cosign(feePayer, tx.message)); } catch (e) { ticket.release(); throw e; }
    const mine = { signature, name, at: now(), sponsored: true, ...entry };
    remember(digest, Object.freeze({ ...mine, waiting: true }));
    let moved, place, sent;
    try {
      const signed = Buffer.from(wireTransaction(tx.message, [decode(signature), tx.signatures[1]])).toString('base64');
      // The payer's balance around ONE simulation (signatures verified): the larger reading, so a top-up landing in
      // between can never hide a drain (it can only refuse).
      // (the place to send comes first, so what the simulation measured is sent at once; from here on this order goes first)
      place = await sendPlace(wait, wallet, { needs: ['simulateTransaction'] });
      freshBlockhash(tx.recentBlockhash);
      Object.assign(mine, await lifeOf(tx.recentBlockhash));
      const last = wait.last;
      const { pre, post } = await measureOrder(async () => {
        const before = await balanceOf(feePayer, last);
        const { value: sim, context } = (await ask('simulateTransaction', [signed, { encoding: 'base64', sigVerify: true, commitment: 'confirmed', accounts: { encoding: 'base64', addresses: [feePayer] } }], last)).result ?? {};
        const after = await balanceOf(feePayer, last);
        if (!sim || typeof sim !== 'object') fail('LocalActRpcUnavailable');
        if (sim.err !== null && sim.err !== undefined) throw new LocalActError('LocalActRejected', { err: sim.err, logs: Array.isArray(sim.logs) ? sim.logs.slice(-12).map(String) : [] });
        const left = sim.accounts?.[0]?.lamports;
        if (!Number.isSafeInteger(left) || left < 0) fail('LocalActRpcUnavailable');
        // (the same balance before and after, read at slots around the simulation's: nothing else moved it)
        return { pre: Math.max(before.lamports, after.lamports), post: left, alone: before.lamports === after.lamports && before.slot <= context?.slot && context.slot <= after.slot };
      }, worst);
      moved = pre - post;
      if (moved > worst) throw over(moved);
      sent = await sendOnce(place, { digest, entry: mine, tx: signed, wait, commit: () => ticket.commit() });
    } catch (e) {
      // (told to come back, or to sign on a new blockhash: its place in the line stays its own)
      if (e?.comeBackMs !== undefined || e?.detail?.err === 'BlockhashNotFound') place?.keep(e.comeBackMs ?? 0);
      ticket.release();
      seen.delete(digest);
      throw e;
    }
    if (sent === null) return { status: 'unknown', name, signature, sponsored: true, ...answer };
    if (sent?.error) throw new LocalActError(runnerRejection(sent.error) ? 'LocalActRejected' : 'LocalActSendRefused', sendRefusalDetail(sent.error, signature));
    ticket.settle(Math.max(0, moved));
    return { status: sent?.result === signature ? 'submitted' : 'unknown', name, signature, sponsored: true, ...answer };
  };

  /**
   * The chain's word on an order this gateway sent. One that nobody knows is `pending` until it is proven that it can never land:
   * then `expired`, and the page lets the player order, and pay, again. Any question may be answered by another node, so the proof is
   * ONE answer that does not know the order although it would have to:
   *   - it is FINAL_SLOTS or more past a final block that is itself past the last block the order was good for: no later block takes
   *     it, and every earlier one is below that answer;
   *   - it has not forgotten what landed back then: up to KNOWN_SLOTS no node has; later it shows that by knowing every transaction
   *     it is asked for beside the order, of the block the order's blockhash is of (`before`) AND of the first block too late for the
   *     order (`after`): what it could be in lies between them. Its short memory shows nothing of that, so not before a final block is
   *     OLD_BLOCKS past the order's last one. (Nor does a block without transactions: then the nearest one further out, four at most.)
   * Whatever leaves this open stays `pending`: a node that is behind or forgets, a read that fails, an order without `lifeOf`.
   * `ip`: the address that asks (null: the operator's own listener). `code`: the refusal when the chain says nothing at all.
   */
  const wordOf = async (entry, { ip, code = 'LocalActRpcUnavailable' }) => {
    const { signature } = entry, who = ip === null ? null : addressBucket(ip), proof = proofs.get(entry) ?? {}, wait = { ...readWait(), priority: 2 };
    const expired = () => ({ signature, status: 'expired', context_slot: proof.gone });
    proofs.set(entry, proof);
    if (proof.gone !== undefined) return expired();
    const look = async (...ends) => {
      const beside = ends.flatMap(b => b.some.map(signature => ({ signature, slot: b.slot })));
      const r = await ask('getSignatureStatuses', [[signature, ...beside.map(o => o.signature)], { searchTransactionHistory: true }], wait, code);
      const value = r.result?.value, slot = r.result?.context?.slot;
      if (!Number.isSafeInteger(slot) || slot < 0 || !Array.isArray(value) || value.length !== 1 + beside.length) throw noAnswer(code);
      const [s, ...rest] = value, goesBack = beside.every((o, i) => rest[i]?.slot === o.slot);
      if (s === null) return { word: { signature, status: 'pending', context_slot: slot }, slot, goesBack };
      if (typeof s !== 'object' || Array.isArray(s) || !Object.hasOwn(s, 'err') || !Number.isSafeInteger(s.slot) || s.slot < 0
          || !['processed', 'confirmed', 'finalized'].includes(s.confirmationStatus)) throw noAnswer(code);
      return { word: { signature, status: s.err !== null ? 'failed' : s.confirmationStatus, err: s.err, slot: s.slot, context_slot: slot }, slot, goesBack };
    };
    let { word, slot } = await look();
    // (an order without `lifeOf` ends here; and so does one that is too young for a proof, without a further read)
    const good = BLOCKHASH_BLOCKS + (entry.spare ?? 0);   // (so many blocks after the one at `entry.slot` may hold it)
    if (word.status !== 'pending' || entry.lastValid === undefined || !(slot >= entry.slot + good)) return word;
    let turn = null;   // (`who`, once the reads of blocks are this question's)
    try {
      const late = slot > entry.slot + KNOWN_SLOTS, past = late ? 'old' : 'past';
      if (proof[past] === undefined) {
        // (by the first such block, not by the newest one, which is `over` blocks and so at least as many slots after it: a block may be
        //  final two slots later, and then the answer to a first question is never FINAL_SLOTS past the newest)
        const final = await finalBlock(wait), need = good + (late ? OLD_BLOCKS : 0) + 1, over = final.height - (entry.lastValid - good) - need;
        if (over < 0) return word;
        proof[past] = Math.max(final.slot - over, entry.slot + need);
      }
      if (late) {
        if (now() < proof.next || proving.has(who)) return word;
        proof.next = now() + LATE_PROOF_MS;
        if (who !== null) proving.add(turn = who);
        for (let at = entry.slot, tries = 4; !proof.before; tries--) {
          const block = await blockAt(at, wait);
          if (block.some.length) proof.before = block;
          else if (tries > 1 && Number.isSafeInteger(block.parent) && block.parent < at) at = block.parent;
          else return word;
        }
        if (!proof.after) {
          // (the blocks from the blockhash's own on. The height shows that none is missing in that list)
          const list = (await ask('getBlocksWithLimit', [entry.slot, good + 5, { commitment: 'finalized' }], wait)).result;
          for (let i = good + 1; !proof.after; i++) {
            if (!Array.isArray(list) || !Number.isSafeInteger(list[i])) return word;
            const block = await blockAt(list[i], wait);
            if (block.height !== entry.lastValid - good + i) return word;
            if (block.some.length) proof.after = block;
          }
        }
        const again = await look(proof.before, proof.after);
        if (again.word.status !== 'pending' || !again.goesBack) return again.word;
        ({ word, slot } = again);
      }
      if (slot < proof[past] + FINAL_SLOTS) return word;
      proof.gone = slot;
      return expired();
    } catch (e) { if (['LocalActRpcUnavailable', code].includes(e?.code)) return word; throw e; } finally { proving.delete(turn); }
  };

  return Object.freeze({
    routes: DEVNET_ACT_ROUTES,
    /** The lane this gateway serves (its own configuration; nothing is read). */
    info: () => ({ schema: DEVNET_ACT_INFO_SCHEMA, cluster: 'devnet', program: base.program, season: base.season, season_id: seasonId, ruleset_hash: base.rulesetHash, commands: [...commands],
      march: { commands: [...DEVNET_MARCH_COMMANDS], reveal: 'keeper' },
      outpost: { commands: [OUTPOST_ACT], settle: 'keeper', holding_bytes: OUTPOST_HOLDING_BYTES },
      wide_village: { commands: [...WIDE_VILLAGE_ACTS], roster_bytes: WIDE_ROSTER_BYTES, resolve: 'keeper' },
      territory: { commands: [TERRITORY_CLAIM], province_bytes: TERRITORY_PROVINCE_BYTES, player_bytes: TERRITORY_PLAYER_BYTES, upkeep: 'keeper' },
      // (world4-research-driver: keeper A's `research` role settles discounted learns and delivers techs every turn)
      ...(research ? { research: { commands: [...RESEARCH_ACTS], settle: 'keeper', apply: 'keeper' } } : {}),
      expedition: { commands: [...DEVNET_EXPEDITION_COMMANDS], reveal: 'keeper', cu_limit: DEVNET_DEPART_CU_LIMIT, loaded_limit: DEVNET_DEPART_LOADED_LIMIT },
      // (item25-1, r0ze Q1 b: with --sponsor-join the page's Join goes to the relay's POST /f/join — a pool payer pays the
      //  fee and the Citizen's rent inside the operator's daily caps — instead of the wallet-paid act; GET /f/sponsor/join)
      join: { sponsored: cfg.sponsorJoin === true, route: cfg.sponsorJoin === true ? 'POST /f/join' : 'act' },
      // (item25-1-village, r0ze Q-I25-1-2 b: with --sponsor-first-village too, the page's FIRST village — PlaceHome, or the
      //  rim FileTicket — goes to the relay's POST /f/relay, in the same daily caps, until the wallet has had one; later
      //  villages stay acts. `tries` (launch lane 2), there only when the operator pays: how many requests for it, in all,
      //  somebody who holds none may send, so that the page can say it before the last of them is gone)
      first_village: { sponsored: cfg.sponsorJoin === true && cfg.sponsorFirstVillage === true, route: cfg.sponsorJoin === true && cfg.sponsorFirstVillage === true ? 'POST /f/relay' : 'act',
        ...(cfg.sponsorJoin === true && cfg.sponsorFirstVillage === true ? { tries: cfg.sponsorVillageTries ?? SPONSOR_VILLAGE_TRIES } : {}) },
      // (item25-actions, r0ze Q-I25-3-3 (a): with --sponsor-acts the operator pays the FEE of these acts when the device
      //  session key signs them; the rest stay wallet-paid)
      actions: sponsor ? { sponsored: true, route: DEVNET_SPONSORED_ACT_ROUTE, commands: [...DEVNET_SPONSORED_ACT_COMMANDS], fee: String(SPONSORED_ACT_FEE) }
        : { sponsored: false, route: 'act', commands: [] },
      // (item25-depart, Q-I25-D-1: with --sponsor-marches the operator funds a march's fee AND escrow when the device
      //  session key signs it; the tip is the Season's minimum)
      marches: sponsor?.book?.limits?.acts?.marches ? { sponsored: true, route: DEVNET_SPONSORED_MARCH_ROUTE, commands: [...DEVNET_SPONSORED_MARCH_COMMANDS], tip: 'minimum' }
        : { sponsored: false, route: 'march', commands: [] },
      // (p2-w4-console-noise-cleanup: the OPTIONAL feeds of this relay, from its own configuration — the page asks an
      //  optional feed only when it is there, instead of learning "not here" from a 404 on every load. `prize`: a prize
      //  pool is configured (GET /f/prize answers; without one it is 404 NoPrizePool). A page that reads no `feeds` — an
      //  older gateway — asks as before.)
      feeds: { prize: !!cfg.prizeProgram } }),

    async context(body) {
      if (exact(body, ['schema']) && body.schema === DEVNET_ACT_INFO_SCHEMA) return this.info();
      if (body?.schema === DEVNET_WIDE_VILLAGE_CONTEXT_SCHEMA) return wideVillageContext(body);
      if (body?.schema === DEVNET_TERRITORY_CONTEXT_SCHEMA) return territoryContext(body);
      if (body?.schema === DEVNET_LAND_SUMMARY_SCHEMA) return landSummary(body);
      if (body?.schema === DEVNET_RESEARCH_CONTEXT_SCHEMA) return researchContext(body);
      if (body?.schema === DEVNET_SPONSORED_ACT_CONTEXT_SCHEMA) return sponsoredContext(body);
      // (rent-live-rest: the cluster's rent of one Holding — the village ticket's escrow — for the page's preview;
      //  one getMinimumBalanceForRentExemption, shared for DEVNET_RENT_SHARE_MS: web/frontier/frent.mjs)
      if (exact(body, ['schema']) && body.schema === RENT_CONTEXT_SCHEMA) return clusterRentAnswer(async () => ({ result: await rentPreviewLastGood(() => rentFor(RENT_HOLDING_BYTES)) }), () => fail('LocalActRpcUnavailable'));
      check(exact(body, ['schema', 'wallet']) && [DEVNET_ACT_CONTEXT_SCHEMA, DEVNET_EXPEDITION_CONTEXT_SCHEMA, DEVNET_OUTPOST_CONTEXT_SCHEMA].includes(body.schema) && address(body.wallet));
      const wait = readWait();
      const bh = await latestBlockhash(wait);
      const out = { wallet: body.wallet, blockhash: blockhashAnswer(bh) };
      if (body.schema === DEVNET_OUTPOST_CONTEXT_SCHEMA) {
        const rent = await rentFor(OUTPOST_HOLDING_BYTES, wait);
        return { ...out, holding_rent: String(rent) };
      }
      if (body.schema !== DEVNET_EXPEDITION_CONTEXT_SCHEMA) return out;
      const rent = await rentFor(DEVNET_EXPEDITION_TRANSIT_BYTES, wait);
      return { ...out, transit_rent: String(rent) };
    },

    async submit(body) {
      check(exact(body, ['schema', 'name', 'subject', 'fields', 'transaction_b64']) && body.schema === DEVNET_ACT_SUBMIT_SCHEMA && typeof body.transaction_b64 === 'string' && body.transaction_b64.length <= 1700);
      check(commands.includes(body.name), 'LocalActNotAllowed');
      // (the transaction's ONE signer is the wallet the message is rebuilt for; anything else is refused by the core)
      let signer = null;
      try { const t = parseTransaction(Buffer.from(body.transaction_b64, 'base64')); if (t.signers.length === 1) signer = t.signers[0]; } catch { fail('LocalActInvalid'); }
      check(address(signer), 'LocalActSigner');
      const pins = Object.freeze({ ...base, wallet: signer });
      const ok = localActSubmit(body, pins, { schema: DEVNET_ACT_SUBMIT_SCHEMA, outpost: true, wideVillage: true }), digest = sha(ok.message);
      check(!seen.has(digest), 'LocalActMessageUsed');
      const { intent } = ok;
      const wait = orderWait();
      await readChecked(intent, pins, wait.start);
      const place = await sendPlace(wait, signer), life = await lifeOf(ok.blockhash);
      check(!seen.has(digest), 'LocalActMessageUsed');   // (re-checked after the await; claimed at once)
      const sent = await sendOnce(place, { digest, wait, tx: body.transaction_b64, entry: { signature: ok.signature, name: intent.name, ...life, at: now() } });
      if (sent === null) return { status: 'unknown', name: intent.name, signature: ok.signature, status_route: DEVNET_ACT_ROUTES.status };
      if (sent?.error) throw new LocalActError(runnerRejection(sent.error) ? 'LocalActRejected' : 'LocalActSendRefused', sendRefusalDetail(sent.error, ok.signature));
      return { status: sent?.result === ok.signature ? 'submitted' : 'unknown', name: intent.name, signature: ok.signature, status_route: DEVNET_ACT_ROUTES.status };
    },

    /**
     * item25-actions: ONE fee-paid act (header comment): the device session key's signature over the two-signer form of
     * the wallet-paid act, a pool payer's fee, inside the operator's book. `meta.ip`: the client address (public listener).
     */
    async sponsoredSubmit(body, meta = {}) {
      requireSponsor();
      check(exact(body, ['schema', 'wallet', 'name', 'subject', 'fields', 'transaction_b64']) && body.schema === DEVNET_SPONSORED_ACT_SUBMIT_SCHEMA && address(body.wallet)
        && typeof body.name === 'string' && typeof body.transaction_b64 === 'string' && body.transaction_b64.length <= 1700);
      if (!DEVNET_SPONSORED_ACT_COMMANDS.includes(body.name)) {
        const u = Object.hasOwn(DEVNET_UNSPONSORED_ACTS, body.name) ? DEVNET_UNSPONSORED_ACTS[body.name] : null;
        throw sponsorRefusal(403, u?.code ?? 'SponsorActNotAllowed', `the operator does not pay the fee of ${u ? body.name : 'this command'} (${u?.why ?? 'not a fee-paid devnet act'}); send it wallet-paid`);
      }
      const wire = Buffer.from(body.transaction_b64, 'base64');
      check(wire.toString('base64') === body.transaction_b64 && wire.length <= 1232);
      let tx; try { tx = parseTransaction(wire); } catch { fail('LocalActInvalid'); }
      check(tx.signers.length === 2 && tx.signatures.length === 2, 'LocalActSigner');
      const [feePayer, session] = tx.signers;
      if (!sponsor.payers.has(feePayer)) throw sponsorRefusal(400, 'SponsorActPayer', 'the fee payer is not one of this relay\'s payers (ask the sponsored context for one)');
      if (session === body.wallet) throw sponsorRefusal(403, 'SponsorActNotSession', 'a fee-paid act is signed by the device session key, not the wallet (the wallet sends wallet-paid acts)');
      const pins = Object.freeze({ ...base, wallet: body.wallet });
      const intent = localActIntent({ name: body.name, subject: body.subject, fields: body.fields }, { wallet: pins.wallet, outpost: false, wideVillage: true });
      const walletMessage = localActMessage(intent, pins, tx.recentBlockhash).message;
      let expected; try { expected = sponsoredActMessage(walletMessage, { programId: pins.program, wallet: pins.wallet, session, feePayer }); } catch { fail('LocalActMessageMismatch'); }
      check(Buffer.from(tx.message).equals(Buffer.from(expected)), 'LocalActMessageMismatch');
      let verified = false;   // (a session "key" that is no curve point is a bad signature, not a crash)
      try { verified = edVerify(null, tx.message, edKey(decode(session)), tx.signatures[1]); } catch { verified = false; }
      check(verified, 'LocalActSigner');
      const digest = sha(tx.message);
      const unused = () => usedBefore(digest, d => new LocalActError('LocalActMessageUsed', d));
      unused();
      freshBlockhash(tx.recentBlockhash);
      const wait = orderWait();
      const citizen = await readChecked(intent, pins, wait.start);
      const cb = Buffer.from(citizen.bytes);
      if (cb.length < CITIZEN_SESSION.SESSION_EXPIRY + 8 || encode(cb.subarray(CITIZEN_SESSION.SESSION, CITIZEN_SESSION.SESSION + 32)) !== session) {
        throw sponsorRefusal(403, 'SponsorActNotSession', 'this key is not the Citizen\'s session key now (another device may have taken the session)');
      }
      if (cb.readBigInt64LE(CITIZEN_SESSION.SESSION_EXPIRY) <= BigInt(Math.floor(now() / 1000))) {
        throw sponsorRefusal(403, 'SponsorActSessionExpired', 'the Citizen\'s session key has expired; set a new one with the wallet');
      }
      unused();   // (re-checked after the await; claimed synchronously below)
      return sponsoredSend({ tx, wait, feePayer, digest, wallet: pins.wallet, ip: meta.ip ?? null, name: intent.name, worst: SPONSORED_ACT_FEE,
        over: moved => sponsorRefusal(403, 'SponsorActPaysRent', `this ${intent.name} would make the operator's payer pay ${moved} lamports (more than the fee ${SPONSORED_ACT_FEE}: an account's rent); send it wallet-paid`, { moved: String(moved) }),
        answer: { status_route: DEVNET_ACT_ROUTES.status } });
    },

    /**
     * item25-depart: ONE operator-paid march (fsponsored-act.mjs, Q-I25-D-1): the device session key's signature over
     * the two-signer form of the wallet-paid Depart / ExpeditionDepart; the pool payer pays the fee AND the escrow
     * (tip pinned to the Season's minimum, + march fee + seal bond; + the transit record's rent for a boundary
     * departure), the whole cost held in the operator's book and measured by one simulation. Only with --sponsor-marches.
     */
    async sponsoredMarchSubmit(body, meta = {}) {
      requireSponsor();
      if (!sponsor.book.limits?.acts?.marches) throw marchRefusal(403, 'SponsorMarchOff', 'this relay does not fund marches (the operator has not turned on --sponsor-marches); send it wallet-paid');
      const expedition = body?.name === 'ExpeditionDepart';
      const keys = expedition ? ['schema', 'wallet', 'name', 'request', 'blockhash', 'transaction_b64'] : ['schema', 'wallet', 'name', 'subject', 'fields', 'transaction_b64'];
      if (!(exact(body, keys) && body.schema === DEVNET_SPONSORED_MARCH_SUBMIT_SCHEMA && address(body.wallet) && typeof body.transaction_b64 === 'string' && body.transaction_b64.length <= 1700)) mfail('LocalMarchInvalid');
      if (!DEVNET_SPONSORED_MARCH_COMMANDS.includes(body.name)) mfail('LocalMarchNotAllowed');
      const wire = Buffer.from(body.transaction_b64, 'base64');
      if (wire.toString('base64') !== body.transaction_b64 || wire.length > 1232) mfail('LocalMarchInvalid');
      let tx; try { tx = parseTransaction(wire); } catch { mfail('LocalMarchInvalid'); }
      if (!(tx.signers.length === 2 && tx.signatures.length === 2)) mfail('LocalMarchSigner');
      const [feePayer, session] = tx.signers;
      if (!sponsor.payers.has(feePayer)) throw sponsorRefusal(400, 'SponsorActPayer', 'the fee payer is not one of this relay\'s payers (ask the sponsored context for one)');
      if (session === body.wallet) throw sponsorRefusal(403, 'SponsorActNotSession', 'an operator-paid march is signed by the device session key, not the wallet (the wallet sends wallet-paid marches)');
      const pins = Object.freeze({ ...base, wallet: body.wallet });
      const citizenAt = A.of('Citizen', { wallet: pins.wallet });
      // The wallet-paid message rebuilt for `wallet` (as marchSubmit / expeditionSubmit), and its two-signer form.
      let walletMessage, tip, holdingAt, provinceAt, accountsIntent;
      if (expedition) {
        let request; try { request = expeditionDepartPrepareRequest(body.request); } catch { mfail('LocalMarchInvalid'); }
        if (!address(body.blockhash) || body.blockhash !== tx.recentBlockhash) mfail('LocalMarchInvalid');
        if (request.cluster !== 'devnet' || request.program !== base.program || request.season !== base.season
            || request.deployment.program_version !== DEPART_PREPARE_PROGRAM_VERSION || request.deployment.ruleset_hash !== base.rulesetHash) mfail('LocalMarchNotAllowed');
        if (request.wallet !== body.wallet || request.payer !== request.wallet) mfail('LocalMarchSigner');
        try { walletMessage = departUnsignedMessage({ request, blockhash: body.blockhash }).message; } catch { mfail('LocalMarchInvalid'); }
        const role = n => request.proposal.roles.find(r => r.name === n).address;
        if (role('citizen') !== citizenAt) mfail('LocalMarchCitizen');
        holdingAt = role('holding'); provinceAt = role('province'); tip = BigInt(request.tip);
        accountsIntent = { subject: { holding: hostHome(request.host), province: { p: Number(request.standing.p), q: Number(request.standing.q) } } };
      } else {
        let intent; try { intent = localMarchIntent({ name: body.name, subject: body.subject, fields: body.fields }); } catch (e) { if (e instanceof LocalMarchError) throw e; mfail('LocalMarchInvalid'); }
        walletMessage = localMarchMessage(intent, pins, tx.recentBlockhash);
        holdingAt = A.of('Holding', intent.subject.holding); provinceAt = A.of('Province', intent.subject.province); tip = BigInt(intent.fields.tip);
        accountsIntent = intent;
      }
      let expected; try { expected = sponsoredActMessage(walletMessage, { programId: pins.program, wallet: pins.wallet, session, feePayer }); } catch { mfail('LocalMarchMessageMismatch'); }
      if (!Buffer.from(tx.message).equals(Buffer.from(expected))) mfail('LocalMarchMessageMismatch');
      let verified = false;   // (a session "key" that is no curve point is a bad signature, not a crash)
      try { verified = edVerify(null, tx.message, edKey(decode(session)), tx.signatures[1]); } catch { verified = false; }
      if (!verified) mfail('LocalMarchSigner');
      const digest = sha(tx.message);
      const unused = () => usedBefore(digest, d => new LocalMarchError('LocalMarchMessageUsed', d));
      unused();
      freshBlockhash(tx.recentBlockhash);
      const wait = orderWait();
      // ONE read: the Citizen, the village, the province, and the Season (its march fee, seal bond and tip floor).
      const got = await ask('getMultipleAccounts', [[citizenAt, holdingAt, provinceAt, base.season], { encoding: 'base64', commitment: 'confirmed' }], wait.start, 'LocalMarchRpcUnavailable');
      const slot = got?.result?.context?.slot, rows = got?.result?.value;
      if (got?.error !== undefined || !Number.isSafeInteger(slot) || slot < 0 || !Array.isArray(rows) || rows.length !== 4) mfail('LocalMarchRpcUnavailable');
      const read = rows.map(localMarchAccountOf);
      localMarchAccountsCheck(accountsIntent, pins, { citizenAt, holdingAt }, read.slice(0, 3));
      const cb = Buffer.from(read[0].bytes);
      if (cb.length < CITIZEN_SESSION.SESSION_EXPIRY + 8 || encode(cb.subarray(CITIZEN_SESSION.SESSION, CITIZEN_SESSION.SESSION + 32)) !== session) {
        throw sponsorRefusal(403, 'SponsorActNotSession', 'this key is not the Citizen\'s session key now (another device may have taken the session)');
      }
      if (cb.readBigInt64LE(CITIZEN_SESSION.SESSION_EXPIRY) <= BigInt(Math.floor(now() / 1000))) {
        throw sponsorRefusal(403, 'SponsorActSessionExpired', 'the Citizen\'s session key has expired; set a new one with the wallet');
      }
      const S = SEASON_MARCH, sb = read[3] ? Buffer.from(read[3].bytes) : null;
      if (!sb || read[3].owner !== base.program || sb.length !== S.SIZE || sb.subarray(0, 8).toString('latin1') !== S.MAGIC) mfail('LocalMarchRpcUnavailable');
      const tipMin = minTipLamports(sb.readUInt32LE(S.MIN_REVEAL_PRIORITY_MILLI), sb.readUInt32LE(S.REVEAL_CU_LIMIT), sb.readUInt32LE(S.REVEAL_LOADED_LIMIT));
      if (tip !== BigInt(tipMin)) {
        throw marchRefusal(403, 'SponsorMarchTip', `the operator funds the Standard tip only (${tipMin} lamports, the Season's minimum); this march states ${tip}`, { tip_min: String(tipMin) });
      }
      let transitRent = 0n;
      if (expedition) {
        const r = (await ask('getMinimumBalanceForRentExemption', [DEVNET_EXPEDITION_TRANSIT_BYTES, { commitment: 'confirmed' }], wait.start)).result;
        if (!Number.isSafeInteger(r) || r < 0) mfail('LocalMarchRpcUnavailable');
        transitRent = BigInt(r);
      }
      const worstBig = sponsoredMarchWorst({ tip, marchFee: sb.readBigUInt64LE(S.MARCH_FEE), sealBond: sb.readBigUInt64LE(S.SEAL_BOND), transitRent });
      if (worstBig > BigInt(Number.MAX_SAFE_INTEGER)) mfail('LocalMarchRpcUnavailable');
      const worst = Number(worstBig);
      unused();   // (re-checked after the awaits; claimed synchronously below)
      const answer = expedition ? { message_digest: digest, status_route: DEVNET_EXPEDITION_ROUTES.status } : { ...sealBinding(accountsIntent), status_route: DEVNET_MARCH_ROUTES.status };
      return sponsoredSend({ tx, wait, feePayer, digest, wallet: pins.wallet, ip: meta.ip ?? null, name: body.name, worst, march: true,
        over: moved => marchRefusal(403, 'SponsorMarchOverCost', `this ${body.name} would make the operator's payer pay ${moved} lamports (more than its fee and escrow ${worst}); send it wallet-paid`, { moved: String(moved), worst: String(worst) }),
        entry: { blockhash: tx.recentBlockhash, slot: knownAt(tx.recentBlockhash, slot) }, answer: { cost: String(worst), ...answer } });
    },

    /** The chain's word on an act this gateway sent: `wordOf`. */
    async status(body, meta) {
      check(exact(body, ['schema', 'signature']) && body.schema === DEVNET_ACT_STATUS_SCHEMA && typeof body.signature === 'string' && body.signature.length <= 100);
      return wordOf([...seen.values()].find(e => e.signature === body.signature) ?? fail('LocalActUnknownSignature'), { ip: meta?.ip ?? null });
    },

    /** ONE page-signed Depart (the wallet the only signer, fee payer AND actor), checked as local play's march. */
    async marchSubmit(body) {
      if (!(exact(body, ['schema', 'name', 'subject', 'fields', 'transaction_b64']) && body.schema === DEVNET_MARCH_SUBMIT_SCHEMA && typeof body.transaction_b64 === 'string' && body.transaction_b64.length <= 1700)) mfail('LocalMarchInvalid');
      if (!DEVNET_MARCH_COMMANDS.includes(body.name)) mfail('LocalMarchNotAllowed');
      let signer = null;
      try { const t = parseTransaction(Buffer.from(body.transaction_b64, 'base64')); if (t.signers.length === 1) signer = t.signers[0]; } catch { mfail('LocalMarchInvalid'); }
      if (!address(signer)) mfail('LocalMarchSigner');
      const pins = Object.freeze({ ...base, wallet: signer });
      const ok = localMarchSubmit(body, pins, { schema: DEVNET_MARCH_SUBMIT_SCHEMA }), digest = sha(ok.message);
      if (seen.has(digest)) mfail('LocalMarchMessageUsed');
      const citizenAt = A.of('Citizen', { wallet: pins.wallet });
      const holdingAt = A.of('Holding', ok.intent.subject.holding), provinceAt = A.of('Province', ok.intent.subject.province);
      const wait = orderWait();
      const got = await ask('getMultipleAccounts', [[citizenAt, holdingAt, provinceAt], { encoding: 'base64', commitment: 'confirmed' }], wait.start, 'LocalMarchRpcUnavailable');
      const slot = got?.result?.context?.slot, rows = got?.result?.value;
      if (got?.error !== undefined || !Number.isSafeInteger(slot) || slot < 0 || !Array.isArray(rows) || rows.length !== 3) mfail('LocalMarchRpcUnavailable');
      localMarchAccountsCheck(ok.intent, pins, { citizenAt, holdingAt }, rows.map(localMarchAccountOf));
      const place = await sendPlace(wait, pins.wallet, { code: 'LocalMarchRpcUnavailable' }), life = await lifeOf(ok.blockhash);
      if (seen.has(digest)) mfail('LocalMarchMessageUsed');   // (re-checked after the await; claimed at once)
      const binding = sealBinding(ok.intent);
      const sent = await sendOnce(place, { digest, wait, code: 'LocalMarchRpcUnavailable', tx: body.transaction_b64, entry: { signature: ok.signature, name: 'Depart', blockhash: ok.blockhash, slot: knownAt(ok.blockhash, slot), ...life, at: now() } });
      if (sent === null) return { status: 'unknown', name: 'Depart', signature: ok.signature, ...binding, status_route: DEVNET_MARCH_ROUTES.status };
      if (sent?.error) throw new LocalMarchError(runnerRejection(sent.error) ? 'LocalMarchRejected' : 'LocalMarchSendRefused', sendRefusalDetail(sent.error, ok.signature));
      return { status: sent?.result === ok.signature ? 'submitted' : 'unknown', name: 'Depart', signature: ok.signature, ...binding, status_route: DEVNET_MARCH_ROUTES.status };
    },

    /**
     * The chain's word on a march this gateway sent: `wordOf`, as on an act. (The routes hand every step a second argument, `{ip}`.)
     * Only a march without `lifeOf` — its reads came to nothing, or an older gateway sent it — keeps the older, weaker rule: `expired`
     * once its own blockhash is no longer valid and it is unknown.
     */
    async marchStatus(body, meta, name = 'Depart') {
      if (!(exact(body, ['schema', 'signature']) && body.schema === DEVNET_MARCH_STATUS_SCHEMA && typeof body.signature === 'string' && body.signature.length <= 100)) mfail('LocalMarchInvalid');
      const entry = [...seen.values()].find(e => e.signature === body.signature && e.name === name), code = 'LocalMarchRpcUnavailable';
      if (!entry) mfail('LocalMarchUnknownSignature');
      const v = entry.lastValid === undefined ? (await ask('isBlockhashValid', [entry.blockhash, { commitment: 'processed' }], { ...readWait(), priority: 2 }, code)).result : null;
      // (a blockhash lives for 150 blocks: "not valid" less than 150 slots after it was known is a node that does not know it yet)
      const gone = v?.value === false && v.context?.slot >= entry.slot + BLOCKHASH_BLOCKS ? v.context.slot : Infinity;
      const word = await wordOf(entry, { ip: meta?.ip ?? null, code });
      // (and "not found" counts only at a node that has seen every block it could be in)
      return word.status === 'pending' && word.context_slot >= gone ? { ...word, status: 'expired' } : word;
    },

    /**
     * ONE page-signed boundary departure (devnet gap P15): the canonical request pinned to this gateway, the message
     * rebuilt with the shared builder and byte-compared, the wallet's one signature verified, one read, one send.
     */
    async expeditionSubmit(body) {
      if (!(exact(body, ['schema', 'request', 'blockhash', 'transaction_b64']) && body.schema === DEVNET_EXPEDITION_SUBMIT_SCHEMA && address(body.blockhash)
          && typeof body.transaction_b64 === 'string' && body.transaction_b64.length <= 1700)) mfail('LocalMarchInvalid');
      let request; try { request = expeditionDepartPrepareRequest(body.request); } catch { mfail('LocalMarchInvalid'); }
      if (request.cluster !== 'devnet' || request.program !== base.program || request.season !== base.season
          || request.deployment.program_version !== DEPART_PREPARE_PROGRAM_VERSION || request.deployment.ruleset_hash !== base.rulesetHash) mfail('LocalMarchNotAllowed');
      if (request.payer !== request.wallet) mfail('LocalMarchSigner');
      const wire = Buffer.from(body.transaction_b64, 'base64');
      if (wire.toString('base64') !== body.transaction_b64 || wire.length > 1232) mfail('LocalMarchInvalid');
      let signed; try { signed = singleSigned(wire); } catch { mfail('LocalMarchSigner'); }
      let built; try { built = departUnsignedMessage({ request, blockhash: body.blockhash }); } catch { mfail('LocalMarchInvalid'); }
      if (!Buffer.from(signed.message).equals(Buffer.from(built.message))) mfail('LocalMarchMessageMismatch');
      if (!edVerify(null, signed.message, edKey(decode(request.wallet)), signed.signature)) mfail('LocalMarchSigner');
      const digest = built.digest;
      if (seen.has(digest)) mfail('LocalMarchMessageUsed');
      const pins = Object.freeze({ ...base, wallet: request.wallet });
      const role = n => request.proposal.roles.find(r => r.name === n).address;
      const citizenAt = A.of('Citizen', { wallet: pins.wallet });
      if (role('citizen') !== citizenAt) mfail('LocalMarchCitizen');
      const home = hostHome(request.host), holdingAt = role('holding'), provinceAt = role('province');
      const wait = orderWait();
      const got = await ask('getMultipleAccounts', [[citizenAt, holdingAt, provinceAt], { encoding: 'base64', commitment: 'confirmed' }], wait.start, 'LocalMarchRpcUnavailable');
      const slot = got?.result?.context?.slot, rows = got?.result?.value;
      if (got?.error !== undefined || !Number.isSafeInteger(slot) || slot < 0 || !Array.isArray(rows) || rows.length !== 3) mfail('LocalMarchRpcUnavailable');
      localMarchAccountsCheck({ subject: { holding: home, province: { p: Number(request.standing.p), q: Number(request.standing.q) } } }, pins,
        { citizenAt, holdingAt }, rows.map(localMarchAccountOf));
      const place = await sendPlace(wait, pins.wallet, { code: 'LocalMarchRpcUnavailable' }), life = await lifeOf(body.blockhash);
      if (seen.has(digest)) mfail('LocalMarchMessageUsed');   // (re-checked after the await; claimed at once)
      const signature = encode(signed.signature);
      const sent = await sendOnce(place, { digest, wait, code: 'LocalMarchRpcUnavailable', tx: body.transaction_b64, entry: { signature, name: 'ExpeditionDepart', blockhash: body.blockhash, slot: knownAt(body.blockhash, slot), ...life, at: now() } });
      if (sent === null) return { status: 'unknown', name: 'ExpeditionDepart', signature, message_digest: digest, status_route: DEVNET_EXPEDITION_ROUTES.status };
      if (sent?.error) throw new LocalMarchError(runnerRejection(sent.error) ? 'LocalMarchRejected' : 'LocalMarchSendRefused', sendRefusalDetail(sent.error, signature));
      return { status: sent?.result === signature ? 'submitted' : 'unknown', name: 'ExpeditionDepart', signature, message_digest: digest, status_route: DEVNET_EXPEDITION_ROUTES.status };
    },

    /** The chain's word on a boundary departure this gateway sent (as marchStatus). */
    async expeditionStatus(body, meta) {
      if (!(exact(body, ['schema', 'signature']) && body.schema === DEVNET_EXPEDITION_STATUS_SCHEMA && typeof body.signature === 'string' && body.signature.length <= 100)) throw new LocalMarchError('LocalMarchInvalid');
      if (![...seen.values()].some(e => e.signature === body.signature && e.name === 'ExpeditionDepart')) throw new LocalMarchError('LocalMarchUnknownSignature');
      return this.marchStatus({ schema: DEVNET_MARCH_STATUS_SCHEMA, signature: body.signature }, meta, 'ExpeditionDepart');
    },

    stats: () => ({ history: seen.size }),
  });
}
