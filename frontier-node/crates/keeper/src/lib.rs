//! `keeper-core` (M1 contract §8.2; offchain design §6).
//!
//! | module | what |
//! |---|---|
//! | [`config`] | `keeper.toml` |
//! | [`pools`] | reveal (≥ 150) and delay (≥ 32) payer pools, ≥ 4 funders, uniform draws, payer care |
//! | [`engine`] | the escalation engine: W/D/N bids ×2 per slot, a new payer per version, the CU and heap retry ladder, contested detection |
//! | [`health`] | what the keeper says about its own money (SOL per pool, unpaid writes, days left) and pace (last settled turn, turns behind): the log, `/v1/status`, `/metrics`, the health file |
//! | [`journal`] | SQLite journal (WAL, `synchronous=FULL`), the process lock |
//! | [`start`] | a start waits for its node and for drand, and says so |
//! | [`rounds`] | verified drand rounds with their hints |
//! | [`beacon`] | anchors (combined + fallbacks), seed caches with the nonce switch, beacon logs |
//! | [`genesis`] | the genesis seed |
//! | [`archive`] | ArchiveAnchors 48 h after the anchor, CloseSeedCache |
//! | [`rings`] | every ring (genesis and crowding), ConsumeRingSeed, OpenProvince (W3-C) |
//! | [`fold`] | FoldOccupancy, three parts per bell while joins are open (W3-C) |
//! | [`tickets`] | SettleTicket in descending score per site, displacement, expiry (W3-C) |
//! | [`explore`] | SettleExplore (W3-C) |
//! | [`holdings`] | ReleaseDormant, DisbandStranded, SweepPoolOwed (W3-C) |
//! | [`landindex`] | the land objects the feed's PS2 records name (W3-C) |
//! | [`seeds`] | where a `(bell, region)` seed is read and its value (W3-C) |
//! | [`reveal_accept`] | the `/v1/reveal` accept path against chain (W3-C) |
//! | [`playindex`] | transits, reveals, gathers, clashes and closes the feed names (W4-C) |
//! | [`play`] | decrypt, the reveal pipeline, SettleDeparture and returns, the gather/resolve/skip scheduler, SettleTransit, closes, claims (W4-C) |
//! | [`conquest`] | MC (CQ2-D): contested bells, fold-driven skips, SettleCapture, SettleSiege, FoldMarch, the horn watcher, the season-end flush, CloseMarch |
//! | [`api`] | the loopback API (`/v1/*`, `/metrics`) |
//! | `wideindex` (feature `wide-world-experimental`) | **read-only** discovery of the wide world from explicitly supplied, authenticated PSW1 bodies: provinces, full holding and host references, transit slots, reveals, settlements, closes; read-account plans only, no duty, no write |
//! | `wideclaim` (feature `wide-world-experimental`) | **read-only, unsigned** WideClaimDefence planning from selected full slot identities and pinned account reads; shared caps, rent shortfall and payment predictions, with a sealed-snapshot entry point; no admission, signing or send |
//! | `wideclaim_preview` (feature `wide-world-experimental`) | bounded, one-shot keyless claim-preview input and JSON facts over one coherent snapshot; separate opt-in executable, no keeper startup, transaction output or send |
//! | `wideproof` (feature `wide-world-experimental`) | **read-only**: the Depart commitment and 264-byte seal of a committed WideDepart, taken from a feed record's wire and bound to the `Departed` record inside the same instruction's log frame; unavailable on any CPI, rollback or mismatch; no signature verified, no key |
//! | `wideduty` (feature `wide-world-experimental`) | **read-only, unsigned**: WideSettleDeparture, WideReturn, WideGather and WideResolve instructions planned from current account reads with the dispatcher's tables and refusals (the gather's arrival evidence is the wide ArrivalDay account, never the absence of feed events; the resolve replays the ABI's `resolve_bell` on scratch bytes; WideSettleTransit is not planned); explicit block reasons; never signed, simulated, sent or queued |
//! | `wideexpedition` (feature `wide-world-experimental`) | **read-only, non-executable** original-host bridge and wide resident next-step inspection; canonical original Holding/home, owned bridge v2, current-generation voluntary Leave and original reserve prediction; same-response snapshot and explicit missing-dispatch/provenance denials, never an instruction |
//! | `widereveal` (feature `wide-world-experimental`) | **read-only, unsigned**: a WideReveal candidate planned from a `wideproof::DepartProof`, a caller-supplied seal opening and current account reads; the handler's timing, latch, path, shield, quota and ArrivalDay rules replayed; a matching commitment is never called a cryptographic verification |
//! | `widesettle` (feature `wide-world-experimental`) | **read-only, unsigned**: the WideSettleTransit candidate of a march whose seal opens under the anchor's own public round signature and whose host is in the resolved final set with a fate that does not come home; the outcome and payments from the shared `frontier_abi::world_index::settle` functions the program calls; bad seals, absent destinations, bounces, routs, returns home and camp loot refused, not planned; no tick wiring yet |
//! | `widereview` (feature `wide-world-experimental`) | **read-only** admission review of a wide candidate against the engine's public state: a typed full-identity key, kind, tag, class and concrete denials; never a `WriteSpec`, never `ensure`/`poll`/`send` |
//! | `widesnapshot` (feature `wide-world-experimental`) | the additive same-response account snapshot (`SnapshotPort`, default `Unsupported`; the JSON-RPC port implements it): all keys + Clock (+ Rent) in one `getMultipleAccounts` response with its context slot; coherence, never currency or permission |
//! | `widefees` (feature `wide-world-experimental`) | what executing a wide candidate requires of its fee payer, calculated only from a same-response Rent sysvar and payer account (ABI sizes), every assumption named, unmet or unknown declared |
//! | `widetick` (feature `wide-world-experimental`) | the bounded per-tick **read-only** review of the observer's candidates for `/v1/status` (`Keeper::enable_wide_review`): plans and reviews, enqueues nothing; over one snapshot response through the keeper's own port when `Keeper::enable_wide_snapshot_via_port` was called; reveal hints only from proofs extracted from the observer-accepted feed prefix, a verified public beacon and the public opening, when the runtime has them |
//! | `widefollow` (feature `wide-world-experimental`) | **read-only, opt-in** (`Keeper::enable_wide_follow`): after the legacy feed gate blocks, bounded pulls from the follower's own cursor shown to the same observer and proof store; never a legacy cursor, gate, signature or completeness claim |
//! | `widereconcile` (feature `wide-world-experimental`) | **read-only** diagnostics: the observer's PSW1 chain head of a province or holding against the account's own `EVENT_SEQ`/`EVENT_HEAD` in one coherent snapshot — agree / lag / behind / mismatch / stale / missing / closed / closed-but-present / identity / scope / unknown; cross-input consistency only (the records' and the snapshot's source relationship unverified), never authenticity, completeness or permission |
//!
//! [`Keeper::tick`] runs once per slot: it reads the Clock, plans every
//! duty from chain reads (the chain is the state), then lets the engine
//! poll, settle and send. Every rule time is the Clock's `unix_timestamp`,
//! never the wall clock, so the same code runs at 1× on a validator and at
//! 20× (or in virtual time) on `localnet`.
//!
//! W3-C added land (rings past genesis, folds, tickets, explore, dormancy,
//! stranded hosts, sweeps, the `/v1/reveal` accept path); W4-C adds the
//! reveal pipeline, gathers, resolves, skips, settlements, closes and claims.

pub mod api;
pub mod api_guard;
pub mod archive;
pub mod beacon;
pub mod caravans;
pub mod care;
pub mod clock;
pub mod clusterfeed;
pub mod config;
pub mod conquest;
pub mod engine;
/// P13: the rim → wide expedition's steps after the Depart (one copy; the
/// `expeditions` role and the local runner's drivers).
#[cfg(feature = "playable-lane")]
pub mod expedition_steps;
/// P13: the `expeditions` role (SettleOrigin, the wide Reveal, Gather, the
/// destination's Resolve, SettleMember).
#[cfg(feature = "playable-lane")]
pub mod expeditions;
/// Bounded one-shot preparation of the wallet-signed wide DeclareSiege (conquest lane).
#[cfg(feature = "expedition-dispatch-experimental")]
pub mod experimental_conquest_prepare;
#[cfg(feature = "expedition-dispatch-experimental")]
pub mod experimental_expedition_depart_prepare;
#[cfg(feature = "expedition-dispatch-experimental")]
pub mod experimental_expedition_prepare;
pub mod explore;
pub mod feedguard;
pub mod fold;
pub mod front;
pub mod genesis;
pub mod health;
pub mod holdings;
pub mod journal;
pub mod landindex;
pub mod nations;
#[cfg(test)]
mod pace;
pub mod payerlist;
pub mod play;
pub mod playindex;
pub mod pools;
mod reads;
pub mod rent;
/// world4-research-driver: the `research` role (WideResearchSettle, WideResearchApply).
#[cfg(feature = "playable-lane")]
pub mod research;
pub mod reveal_accept;
pub mod rings;
pub mod rounds;
pub mod seeds;
pub mod start;
/// devnet-territory-dev: the `territory` role (upkeep settles, decay, conquest transfer).
#[cfg(feature = "playable-lane")]
pub mod territory;
#[cfg(test)]
pub(crate) mod testkit;
pub mod tickets;
#[cfg(feature = "wide-world-experimental")]
pub mod wideclaim;
#[cfg(feature = "wide-world-experimental")]
pub mod wideclaim_preview;
#[cfg(feature = "wide-world-experimental")]
pub mod wideduty;
#[cfg(feature = "wide-world-experimental")]
pub mod wideexpedition;
#[cfg(feature = "wide-world-experimental")]
pub mod wideexpedition_preview;
#[cfg(feature = "wide-world-experimental")]
pub mod widefees;
#[cfg(feature = "wide-world-experimental")]
pub mod widefollow;
#[cfg(feature = "wide-world-experimental")]
pub mod wideindex;
/// The playable lane's wide instructions and plan (P6, P7; one copy).
#[cfg(feature = "playable-lane")]
pub mod widelane;
#[cfg(feature = "wide-world-experimental")]
pub mod wideproof;
#[cfg(feature = "wide-world-experimental")]
pub mod widereconcile;
/// P9: the `wide-resolve` role (every known wide province kept resolved).
#[cfg(feature = "playable-lane")]
pub mod wideresolve;
#[cfg(feature = "wide-world-experimental")]
pub mod widereveal;
#[cfg(feature = "wide-world-experimental")]
pub mod widereview;
#[cfg(feature = "wide-world-experimental")]
pub mod widesettle;
#[cfg(feature = "wide-world-experimental")]
pub mod widesnapshot;
#[cfg(feature = "wide-world-experimental")]
pub mod widetick;
/// P7: the `wide-tickets` role (WideSettleTicket, WideFinalize).
#[cfg(feature = "playable-lane")]
pub mod widetickets;

use std::collections::{BTreeMap, BTreeSet};
use std::sync::{Arc, Mutex};

use serde_json::{json, Value};
use solana_address::Address;

use fclient::abi::{self, status, tag, Class};
use fclient::addr::Addresses;
use fclient::budgets::Budgets;
use fclient::clock::{bell_at, bell_end, SeasonClock};
use fclient::decode::Season;
use fclient::fees;
use fclient::ports::{ChainPort, ClockSysvar, Cursor, DrandPort, PortError, Signature, Status};

use crate::archive::ArchiveDuty;
use crate::beacon::BeaconDuty;
use crate::config::{FeedSource, KeeperConfig};
use crate::engine::{Engine, EngineParams, Outcome, PAYER_CARE_KIND};
use crate::explore::ExploreDuty;
use crate::fold::FoldDuty;
use crate::genesis::GenesisDuty;
use crate::holdings::HoldingDuty;
use crate::journal::{Attempt, Journal};
use crate::landindex::LandIndex;
use crate::play::PlayDuty;
use crate::pools::{PayerKey, Payers};
use crate::rings::RingDuty;
use crate::rounds::Rounds;
use crate::seeds::SeedFinder;
use crate::start::NotYet;
use crate::tickets::TicketDuty;

/// Land roles that need the feed index.
const LAND_ROLES: [&str; 9] = [
    "tickets",
    "explore",
    "dormancy",
    "sweep",
    "fold",
    // (P7: its Citizens come from the feed index; a role only a
    //  `playable-lane` build accepts)
    "wide-tickets",
    // (P9: its provinces come from the feed index's PSW1 records and Citizens)
    "wide-resolve",
    // (devnet-territory-dev: its Citizens and claimed provinces come from the feed index)
    "territory",
    // (world4-research-driver: its villages and wide provinces come from the feed index)
    "research",
];
/// Play roles (W4-C). **MC (W2R2-D3):** the conquest duty (settles, folds,
/// the season-end flush) runs inside the play duty, on the Provinces and
/// MarchStates the play reads. A role set with `fold` (a land role) but none
/// of these folds M1's land only: it never folds a MarchState. The default
/// all-roles keeper is unaffected; a split deployment keeps `fold` with at
/// least `settle` (CQ4-B's runbook).
pub const PLAY_ROLES: [&str; 8] = [
    "reveal",
    "settle-departure",
    "gather",
    "resolve",
    "skip",
    "settle",
    "close",
    "claims",
];

/// Appends what a later step of the same tick reported (the contested
/// follow-up's polls and sends) to the tick's report.
/// fix-devnet-join-wait (herald-load-50 F4): what the API's `feed_paused` is
/// while a feed pass runs — the previous pass's verdict, or paused when a
/// blocker is already known. The pass's own end sets it from
/// `Engine::feed_writes_allowed` as before; the Engine refuses writes during
/// the pass on its own (`set_feed_ready(false)`).
pub(crate) fn api_paused_at_pass_start(was_paused: bool, blocked: bool) -> bool {
    was_paused || blocked
}

fn merge_step(into: &mut crate::engine::StepReport, from: crate::engine::StepReport) {
    into.outcomes.extend(from.outcomes);
    into.cancelled_landed.extend(from.cancelled_landed);
    into.sent += from.sent;
    into.contested.extend(from.contested);
    into.ladder.extend(from.ladder);
    into.send_errors.extend(from.send_errors);
}

/// The role a land write key belongs to (for "the program lacks it"). None
/// for the steps of an expedition: the program answers that for a single
/// march, too, and its duty stops that one. With the role off, no march of
/// anybody was revealed any more until the keeper was started again.
fn role_of_key(key: &str) -> Option<&'static str> {
    match key.split(':').next()? {
        "fold" => Some("fold"),
        "ticket" => Some("tickets"),
        "explore" => Some("explore"),
        "release" | "stranded" => Some("dormancy"),
        "sweep" => Some("sweep"),
        "reveal" => Some("reveal"),
        "sdep" | "return" => Some("settle-departure"),
        "gather" => Some("gather"),
        "resolve" => Some("resolve"),
        "skip" | "ff" => Some("skip"),
        "settle" => Some("settle"),
        "close" => Some("close"),
        "claim" => Some("claims"),
        "wide-settle" | "wide-final" => Some("wide-tickets"),
        "wres" => Some("wide-resolve"),
        "terr-settle" | "terr-decay" | "terr-conquer" => Some("territory"),
        "res-settle" | "res-apply" => Some("research"),
        _ => None,
    }
}

/// The beacon duty's latency-critical write kinds: sent as soon as they
/// are planned, and on the idle ticks of a slot (W6T-2).
const BEACON_KINDS: [&str; 3] = ["anchor", "anchor-multi", "seed"];

/// keeper-pace: sent again once a pass has read the feed: the anchors that
/// waited for it ([`BeaconDuty::plan_late`]).
const ANCHOR_KINDS: [&str; 2] = ["anchor", "anchor-multi"];

/// keeper-pace: a pass sends its anchors for this long, the rest in the next
/// ones. The first of them has opened its window by then, and the reveals
/// come after the last: without a limit a keeper whose wallets were filled
/// after 14 empty turns, or that got through again after a pass of failed
/// sends, sent 228 of them, four minutes' worth.
const ANCHORS_FOR: std::time::Duration = std::time::Duration::from_secs(60);

/// keeper-marches: once an anchor has opened windows that marches wait for,
/// others go out for so long only; then those marches are revealed, and the
/// rest follows in the same pass. The first windows of a portion stood open for
/// up to a minute and a half before the first Reveal went out.
const OPENS_FOR: std::time::Duration = std::time::Duration::from_secs(20);

/// keeper-pace: a pass looks this often, this long apart, whether the anchors
/// it has just sent have landed, before it goes on to the reveals. A march is
/// revealed only once its anchor was seen; the last anchors of a catch-up's
/// pass were still on their way when the pass looked, and the next look came
/// up to eight minutes later, after their window of five.
const LOOKS: u32 = 3;
const LOOK_AFTER: std::time::Duration = std::time::Duration::from_secs(2);

/// keeper-marches: so many seconds after an order landed a public node's feed
/// has it for certain (it lists what is final, after about 13).
const FEED_AFTER: i64 = 30;

/// keeper-marches: so long at most a pass stays with the marches whose windows
/// are open ([`Keeper::marches`]): with the time their anchors took it is the
/// whole window.
const MARCHES_FOR: std::time::Duration = std::time::Duration::from_secs(240);

/// keeper-marches: for so long a pass opens the windows of further turns, each
/// time when the marches of the last ones are revealed. The next pass would
/// come to them after minutes: in a catch-up it reads what this one wrote.
const WINDOWS_FOR: std::time::Duration = std::time::Duration::from_secs(300);
const REVEAL_KINDS: [&str; 2] = ["reveal", "exp-reveal"];

/// keeper-pace: after this long a pass sends nothing more but reveals; what
/// is left waits for the next one. So a march whose anchor landed late is
/// looked at again in time. (Tried: to go on sending for five or fifteen
/// minutes. Every catch-up with orders took longer: what went out in that time
/// could wait, and the provinces came to their next step later.)
const SEND_FOR: std::time::Duration = std::time::Duration::from_secs(90);

/// keeper-marches: so long a part of [`Keeper::look_behind`] may take: up to
/// 20 calls, ten in ten seconds.
const BEHIND_FOR: std::time::Duration = std::time::Duration::from_secs(30);

/// Sent before a tick ends on a feed that is not caught up (a chunked
/// first read: keeper-firstread-chunk); otherwise with the general send.
const BEACON_LOG_KINDS: [&str; 1] = ["beacon-log"];

/// The write kinds of the tick's contested follow-up
/// ([`PlayDuty::contested_round`]).
const CONTESTED_KINDS: [&str; 2] = ["gather", "resolve"];
/// Most rounds of the contested follow-up in one tick: each round plans
/// at most the next write of each contested province (a gather or a
/// resolve), so `n` rounds move a lagging contested province up to about
/// `n / 2` bells besides the tick's own write.
pub const CONTESTED_FOLLOWUP_ROUNDS: u32 = 12;
/// Wall-time budget of the contested follow-up in one tick.
pub const CONTESTED_FOLLOWUP_BUDGET: std::time::Duration = std::time::Duration::from_secs(6);
/// Pause between two polls while a contested write is in flight.
const CONTESTED_FOLLOWUP_WAIT: std::time::Duration = std::time::Duration::from_millis(150);
/// The follow-up stops once nothing landed, was planned or was sent for
/// this long (a chain that does not move: the next tick takes over).
const CONTESTED_FOLLOWUP_IDLE: std::time::Duration = std::time::Duration::from_millis(1_200);

/// P_def = 2.0, P_delay = 0.5 (milli-units, §8.2).
pub const P_DEF_MILLI: u64 = 2_000;
pub const P_DELAY_MILLI: u64 = 500;
/// The fixed low bid of class N writes and the start of D escalation.
pub const P_LOW_MILLI: u64 = 100;

/// The W1 skeleton's bid schedule, kept for its callers: the priority of
/// the version sent `slots` slots after the first (see [`EngineParams::bid`]).
pub fn bid_milli(class: Class, p_start: u64, slots: u32, season_cap_milli: u64) -> u64 {
    EngineParams {
        p_start_milli: p_start,
        d_start_milli: p_start,
        p_def_milli: P_DEF_MILLI.min(season_cap_milli),
        ..EngineParams::default()
    }
    .bid(class, slots as u64)
}

/// The canonical budgets table (`frontier-abi/vectors/budgets.json`, §10.2):
/// per-kind CU limit and `L(kind)`, regenerated by the gates from the
/// measured program; a `budgets_file` in `keeper.toml` overrides it.
pub const CANONICAL_BUDGETS: &str = include_str!("../../../../frontier-abi/vectors/budgets.json");

/// What every duty sees of one tick.
#[derive(Clone, Copy)]
pub struct Tick<'a> {
    pub slot: u64,
    /// The Clock's `unix_timestamp` (game time).
    pub now: i64,
    pub season: &'a Season,
    pub clock: SeasonClock,
    pub addrs: &'a Addresses,
    pub cfg: &'a KeeperConfig,
}

impl Tick<'_> {
    /// Whether the chain is behind a public node: ten calls of a kind in ten
    /// seconds, a pass takes from half a minute to many, and a transaction
    /// lands seconds after it was sent, or not.
    pub fn polled(&self) -> bool {
        self.cfg.feed == FeedSource::Rpc
    }
}

/// State the loopback API reads and writes (updated every tick).
///
/// W6T-2: a tick never takes `status`, `metrics`, `tracks` or
/// `reveal_keys` out of it; the play duty takes only the queued `reveals`
/// and `nudges` and merges its track updates back. Before, the whole
/// struct was taken for the play duty's plan, and `/v1/status` answered
/// `null` for as long as the plan ran (322 of 1,035 bells in w6-s7), a
/// track answered 404 and the same material could be queued twice.
#[derive(Default)]
pub struct Shared {
    /// The status snapshot of the last tick (published after its sends).
    pub status: Value,
    /// Discovery is incomplete or has an unsupported record; do not accept new work.
    pub feed_paused: bool,
    pub metrics: String,
    /// Owner reveal material queued by `/v1/reveal` (W3-C accepts, W4-C sends).
    pub reveals: Vec<(String, Value)>,
    /// `holding:slot:commit` → track id (the same material answers the same track).
    pub reveal_keys: BTreeMap<String, String>,
    pub tracks: BTreeMap<String, Value>,
    pub nudges: Vec<Value>,
    pub next_track: u64,
    /// `/v1/reveal` read the journal's acknowledged tracks (⑱: ids go on
    /// after them, the same material answers its journalled track).
    pub owner_tracks_restored: bool,
    /// `"P,Q"` → what holds the province now (W4-C, `/v1/nudge`).
    pub blocking: BTreeMap<String, Vec<Value>>,
    /// What `/v1/reveal` and `/v1/nudge` may admit without a chain read
    /// (published by the play duty after each feed pull; `None` until then:
    /// the reveal gate's own budget still applies).
    pub admission: Option<crate::api_guard::Admission>,
    /// Admissions and refusals of the API (published in `/v1/status`
    /// `api` and `/metrics`).
    pub api: crate::api_guard::ApiCounters,
}

/// What one tick did.
#[derive(Debug, Default)]
pub struct TickReport {
    pub slot: u64,
    pub now: i64,
    pub idle: bool,
    pub sent: usize,
    pub outcomes: Vec<(String, Outcome)>,
    pub contested: Vec<(Option<u32>, Option<u8>, String)>,
    /// The chain's slot when the first version went out (`None`: nothing
    /// sent), and per phase `(name, wall ms, chain reads)` (W6T-2; logged
    /// with `FRONTIER_KEEPER_TICK_LOG=1`).
    pub chain_at_send: Option<u64>,
    pub phases: Vec<(&'static str, u64, u64)>,
}

impl TickReport {
    /// One line per tick: `TICK slot=… chain_at_send=… sent=… total=…ms
    /// <phase>=<ms>ms/<reads>r …`.
    pub fn line(&self, total_ms: u64) -> String {
        let mut l = format!(
            "TICK slot={} chain_at_send={} sent={} total={total_ms}ms",
            self.slot,
            self.chain_at_send.map_or(-1, |s| s as i64),
            self.sent
        );
        for (n, ms, r) in &self.phases {
            l.push_str(&format!(" {n}={ms}ms/{r}r"));
        }
        l
    }
}

/// `(p99, p50)`-style quantile of a sample (nearest rank).
pub fn quantile(v: &[u64], q: f64) -> Option<u64> {
    if v.is_empty() {
        return None;
    }
    let mut s = v.to_vec();
    s.sort_unstable();
    let i = ((q * s.len() as f64).ceil() as usize).clamp(1, s.len()) - 1;
    Some(s[i])
}

/// keeper-test-seam: `K` is the payers' signer. Production keepers are
/// `Keeper<P, D>` (`K` = `Keypair`, payers derived by [`Keeper::new`]);
/// tests use [`Keeper::with_payer_keys`] with key-free signers.
pub struct Keeper<P: ChainPort, D: DrandPort, K: PayerKey = fclient::Keypair> {
    pub cfg: KeeperConfig,
    pub port: P,
    pub drand: D,
    pub addrs: Addresses,
    pub payers: Payers<K>,
    pub engine: Engine,
    pub journal: Option<Journal>,
    pub rounds: Rounds,
    pub season: Option<Season>,
    pub beacon: BeaconDuty,
    pub genesis: GenesisDuty,
    pub archive: ArchiveDuty,
    pub rings: RingDuty,
    /// The cluster's Rent sysvar, re-read every [`rent::RENT_REFRESH_SLOTS`]
    /// (keeper-rent-floor): the rings duty's fund checks and the reveal floor.
    pub rent: rent::RentCache,
    /// A `rent-unknown` alert is up (raised once, cleared by a good read).
    rent_alerted: bool,
    pub fold: FoldDuty,
    pub tickets: TicketDuty,
    /// P7 (`playable-lane`): the `wide-tickets` role.
    #[cfg(feature = "playable-lane")]
    pub wide_tickets: widetickets::WideTicketDuty,
    /// P13 (`playable-lane`): the `expeditions` role.
    #[cfg(feature = "playable-lane")]
    pub expeditions: expeditions::ExpeditionDuty,
    /// P9 (`playable-lane`): the `wide-resolve` role.
    #[cfg(feature = "playable-lane")]
    pub wide_resolve: wideresolve::WideResolveDuty,
    /// devnet-territory-dev (`playable-lane`): the `territory` role.
    #[cfg(feature = "playable-lane")]
    pub territory: territory::TerritoryDuty,
    /// world4-research-driver (`playable-lane`): the `research` role.
    #[cfg(feature = "playable-lane")]
    pub research: research::ResearchDuty,
    pub explore: ExploreDuty,
    pub holdings: HoldingDuty,
    pub index: LandIndex,
    pub seeds: SeedFinder,
    /// Play (W4-C).
    pub play: PlayDuty,
    /// Land roles the program answered NotImplemented (99) for: off.
    pub unsupported_roles: BTreeSet<&'static str>,
    pub shared: Arc<Mutex<Shared>>,
    pub last_slot: Option<u64>,
    /// keeper-pace: whether the last pass read the feed.
    feed_read: bool,
    /// keeper-marches: when the last whole read of it began (chain time).
    feed_from: Option<i64>,
    /// `(slot, kind, detail)`.
    pub alerts: Vec<(u64, String, String)>,
    /// Per bell: `(bell, effective N reveal, effective N delay)` (E5 criterion 4).
    pub effective_n: Vec<(u32, usize, usize)>,
    /// Fees sent per game day (the daily budget).
    pub spend_by_day: BTreeMap<u32, u64>,
    season_read_slot: Option<u64>,
    wrong_key_alerted: bool,
    /// (devnet-end-season) The Season is CloseSeason's 128-B tombstone: the season is over for good, every duty
    /// stops (no read of it can succeed again) and the keeper only polls its in-flight writes.
    season_closed: bool,
    /// The last payer care: `(slot, Clock now, transfers planned)`.
    care_last: Option<(u64, i64, usize)>,
    /// Older keepers recorded care attempts as "expired" from slot age,
    /// without proving that the transfer never landed. Requires an operator
    /// reconciliation before care can safely resume.
    care_legacy_unknown: bool,
    /// fix-keeper-care: payer care beside the tick's long chain reads.
    pub care_side: care::CareSide,
    /// loud-keeper: the money and the pace, said in the log, the status
    /// and the health file.
    pub health: health::Health,
    /// The season's ABI the engine's budgets follow (R-22: an MC season
    /// takes `frontier-abi/vectors/v2/budgets.json` unless `budgets_file`
    /// overrides it).
    budgets_version: u16,
    /// The read-only wide observer (feature `wide-world-experimental`),
    /// enabled by [`Keeper::enable_wide_observation`]: shown the same feed
    /// pages the legacy discovery pulls, before the legacy guard ingests
    /// them. It never plans, sends, signs or unblocks anything.
    #[cfg(feature = "wide-world-experimental")]
    pub wide_observer: Option<wideindex::WideObserver>,
    /// The bounded read-only review of the observer's candidates
    /// (`widetick`), enabled by [`Keeper::enable_wide_review`]. It plans
    /// and reviews; it enqueues, signs and sends nothing.
    #[cfg(feature = "wide-world-experimental")]
    pub wide_review: Option<widetick::WideReview>,
    /// The review's own verified beacon cache (`widetick::BeaconCache`),
    /// separate from the beacon duty's `rounds` so a review ask never
    /// changes what the beacon duty asks or sends. Set with the review.
    #[cfg(feature = "wide-world-experimental")]
    pub wide_beacon: Option<widetick::BeaconCache>,
    /// How the wide review takes its same-response snapshot: off, through
    /// the keeper's own read port (`enable_wide_snapshot_via_port`, when
    /// `P: SnapshotPort`), or through a separately attached source whose
    /// relation to the read port is not verified (`enable_wide_snapshot`).
    #[cfg(feature = "wide-world-experimental")]
    pub wide_snapshot: widesnapshot::SnapshotMode<P>,
    /// The read-only observation follower (`widefollow`), enabled by
    /// [`Keeper::enable_wide_follow`]: pulls from its own cursor only in
    /// ticks the legacy discovery did not pull.
    #[cfg(feature = "wide-world-experimental")]
    pub wide_follow: Option<widefollow::WideFollow>,
    /// Whether `refresh_discovery` pulled feed pages this tick (the
    /// follower stands aside then).
    #[cfg(feature = "wide-world-experimental")]
    wide_legacy_pulled: bool,
}

/// Slots between two cares while a pool is below its minimum (the top-up
/// of the previous care has had a block to land).
pub const CARE_LOW_GAP_SLOTS: u64 = 2;

/// Whether payer care runs this tick (W6-C, W5-B F1). Care runs at rest,
/// never while care transfers are still pending (that would top the same
/// payer up twice): on the first tick; every `care_every_slots` slots or
/// `care_every_game_secs` game seconds, whichever comes first (a cadence in
/// slots alone ran every 10 bells at 100×); and, when a pool is below its
/// minimum effective N (`low`), `CARE_LOW_GAP_SLOTS` after a care that
/// planned transfers (§8.2: "tops up at once"; a care that found no
/// funder able to pay waits for the cadence).
pub fn care_due(
    cfg: &KeeperConfig,
    last: Option<(u64, i64, usize)>,
    slot: u64,
    now: i64,
    low: bool,
    care_pending: bool,
) -> bool {
    if care_pending {
        return false;
    }
    let Some((s0, n0, planned)) = last else {
        return true;
    };
    slot >= s0 + cfg.care_every_slots.max(1)
        || now >= n0 + cfg.care_every_game_secs.max(1) as i64
        || (low && planned > 0 && slot >= s0 + CARE_LOW_GAP_SLOTS)
}

/// Refuse a logically invalid journal before asking RPC to resolve it. A
/// filtered signature list would shift later responses onto the wrong rows.
fn recovery_signatures(attempts: &[Attempt]) -> Result<Vec<Signature>, String> {
    attempts
        .iter()
        .map(|a| {
            a.sig
                .parse()
                .map_err(|_| "invalid signature in keeper journal; refusing restart".into())
        })
        .collect()
}

/// A partial RPC reply must not drop an undecided attempt from adoption.
fn recovery_statuses(
    attempts: &[Attempt],
    statuses: Vec<Option<Status>>,
) -> Result<impl Iterator<Item = (&Attempt, Option<Status>)>, String> {
    if attempts.len() != statuses.len() {
        return Err("incomplete keeper signature statuses; refusing restart".into());
    }
    Ok(attempts.iter().zip(statuses))
}

impl<P: ChainPort, D: DrandPort> Keeper<P, D> {
    /// A keeper over `port` and `drand` with payers derived from `master`.
    pub fn new(
        cfg: KeeperConfig,
        port: P,
        drand: D,
        master: &[u8; 32],
        journal: Option<Journal>,
    ) -> Result<Keeper<P, D>, String> {
        Keeper::with_payer_keys(cfg, port, drand, journal, |pool, i| {
            fclient::payers::derive(master, pool, i)
        })
    }

    /// Sets the ClaimDefence signer: the beneficiary's key (§5.12: the
    /// keeper that claims is the beneficiary of the slots).
    pub fn set_claim_key(&mut self, kp: fclient::Keypair) -> Result<(), String> {
        use solana_signer::Signer as _;
        if kp.pubkey() != self.cfg.beneficiary {
            return Err(format!(
                "the claim key {} is not the beneficiary {}",
                kp.pubkey(),
                self.cfg.beneficiary
            ));
        }
        self.cfg.claim_key = Some(kp.pubkey());
        self.payers.extra.push(kp);
        Ok(())
    }
}

impl<P: ChainPort, D: DrandPort, K: PayerKey> Keeper<P, D, K> {
    /// [`Keeper::new`] with each payer's signer from `key(pool_id, i)`
    /// instead of the master seed's derivation (keeper-test-seam: tests pass
    /// `testkit::FakeSigner`, which holds no key). Everything else is the
    /// same construction.
    pub fn with_payer_keys(
        cfg: KeeperConfig,
        port: P,
        drand: D,
        journal: Option<Journal>,
        key: impl FnMut(&str, u32) -> K,
    ) -> Result<Keeper<P, D, K>, String> {
        let budgets = match &cfg.budgets_file {
            Some(p) => Budgets::from_json(
                &serde_json::from_slice(&std::fs::read(p).map_err(|e| e.to_string())?)
                    .map_err(|e| e.to_string())?,
            )?,
            None => Budgets::from_json(
                &serde_json::from_str(CANONICAL_BUDGETS).map_err(|e| e.to_string())?,
            )?,
        };
        // The reveal floor is priced at the Reveal this table requests
        // (integ-W6 review, W6-E F1).
        let payers =
            Payers::with_budgets_keys(&cfg, &budgets, key).map_err(|e| format!("{e:?}"))?;
        let params = EngineParams {
            d_start_milli: cfg.p_low_milli,
            p_low_milli: cfg.p_low_milli,
            p_def_milli: cfg.p_def_milli,
            p_delay_milli: cfg.p_delay_milli,
            contested_slots: cfg.contested_slots,
            per_write_cap: cfg.per_write_cap_lamports,
            d_resend_slots: cfg.d_resend_slots,
            cap_resend_slots: cfg.cap_resend_slots,
            // keeper-marches: as long as it takes to see it land
            w_resend_slots: match cfg.feed {
                FeedSource::Rpc => cfg.cap_resend_slots,
                _ => 0,
            },
            max_unknown_w_versions: cfg.max_unknown_w_versions,
            refusal_max_slots: cfg.refusal_max_slots,
            refusal_max_passes: cfg.refusal_max_passes,
            refusal_group_min: cfg.refusal_group_min,
            ..EngineParams::default()
        };
        let pk96 = drand.info().public_key;
        let mut engine = Engine::new(budgets, params);
        engine.restore_feed_block(journal.as_ref())?;
        // Payer care: plain System transfers (tag 0 is no Frontier instruction).
        engine.budgets.set(
            0,
            fclient::budgets::Budget {
                cu_limit: 2_000,
                loaded_limit: fees::PAGE,
            },
        );
        let mut health = health::Health::new(cfg.funding_warn_days);
        if let Some(j) = &journal {
            // The spending seen by earlier processes of this keeper.
            health.money_log =
                health::MoneyLog::decode(&j.cursor(health::SAMPLES_CURSOR)?.unwrap_or_default());
            let judged = j.cursor(health::JUDGED_CURSOR)?;
            health.judged = judged.and_then(|at| at.parse().ok());
        }
        Ok(Keeper {
            addrs: Addresses::new(cfg.program, cfg.season_id),
            beacon: BeaconDuty::new(cfg.regions.clone()),
            engine,
            rounds: Rounds::new(pk96),
            payers,
            journal,
            season: None,
            genesis: GenesisDuty::default(),
            archive: ArchiveDuty::default(),
            rings: RingDuty::default(),
            rent: rent::RentCache::default(),
            rent_alerted: false,
            fold: FoldDuty::default(),
            tickets: TicketDuty::default(),
            #[cfg(feature = "playable-lane")]
            wide_tickets: widetickets::WideTicketDuty::default(),
            #[cfg(feature = "playable-lane")]
            expeditions: expeditions::ExpeditionDuty::default(),
            #[cfg(feature = "playable-lane")]
            wide_resolve: wideresolve::WideResolveDuty::default(),
            #[cfg(feature = "playable-lane")]
            territory: territory::TerritoryDuty::default(),
            #[cfg(feature = "playable-lane")]
            research: research::ResearchDuty::default(),
            explore: ExploreDuty::default(),
            holdings: HoldingDuty::default(),
            index: LandIndex::default(),
            seeds: SeedFinder::default(),
            play: PlayDuty::default(),
            unsupported_roles: BTreeSet::new(),
            // Never `null` (W6T-2): the API answers from the process start.
            shared: Arc::new(Mutex::new(Shared {
                status: json!({"starting": true}),
                feed_paused: true,
                ..Shared::default()
            })),
            last_slot: None,
            feed_read: false,
            feed_from: None,
            alerts: vec![],
            effective_n: vec![],
            spend_by_day: BTreeMap::new(),
            season_read_slot: None,
            wrong_key_alerted: false,
            season_closed: false,
            care_last: None,
            care_legacy_unknown: false,
            care_side: care::CareSide::default(),
            health,
            budgets_version: abi::PROGRAM_VERSION_V1,
            #[cfg(feature = "wide-world-experimental")]
            wide_observer: None,
            #[cfg(feature = "wide-world-experimental")]
            wide_review: None,
            #[cfg(feature = "wide-world-experimental")]
            wide_beacon: None,
            #[cfg(feature = "wide-world-experimental")]
            wide_snapshot: widesnapshot::SnapshotMode::Off,
            #[cfg(feature = "wide-world-experimental")]
            wide_follow: None,
            #[cfg(feature = "wide-world-experimental")]
            wide_legacy_pulled: false,
            cfg,
            port,
            drand,
        })
    }

    /// Enables the bounded read-only review of the wide observer's
    /// candidates under a pinned deployment (`widetick`). Requires the
    /// observer. Adds at most `widetick::CANDIDATES_PER_TICK` plans of
    /// account reads per tick and a `review` entry under `wide` in the
    /// status; no write gate, cursor or signer changes.
    #[cfg(feature = "wide-world-experimental")]
    pub fn enable_wide_review(&mut self, deployment: wideduty::Deployment) -> Result<(), String> {
        if self.wide_observer.is_none() {
            return Err(
                "wide review needs the wide observer (enable_wide_observation first)".into(),
            );
        }
        self.wide_review = Some(widetick::WideReview::new(deployment));
        // The review verifies the rounds it asks for under the drand port's
        // published key; the planner's gate re-checks that key's hash
        // against the Season's pin.
        self.wide_beacon = Some(widetick::BeaconCache::new(self.drand.info().public_key));
        Ok(())
    }

    /// Takes the wide review's same-response snapshot through the keeper's
    /// **own** read port — the preferred form: the same node and client
    /// the keeper already reads through, no second relation to trust.
    /// Callable only where the port's type is known to implement
    /// `SnapshotPort` (the JSON-RPC port does); the runtime keeps a
    /// function pointer and calls it where it only knows `P: ChainPort`.
    /// Requires the review. Read only; no gate, cursor or signer changes.
    #[cfg(feature = "wide-world-experimental")]
    pub fn enable_wide_snapshot_via_port(&mut self) -> Result<(), String>
    where
        P: widesnapshot::SnapshotPort,
    {
        if self.wide_review.is_none() {
            return Err(
                "the wide snapshot needs the wide review (enable_wide_review first)".into(),
            );
        }
        self.wide_snapshot = widesnapshot::SnapshotMode::ViaPort(widesnapshot::snapshot_via::<P>);
        Ok(())
    }

    /// Takes the wide review's snapshot through a **separately attached**
    /// source. Its relation to the keeper's read port (the same node or
    /// not) is the operator's claim and is **not** verified here; every
    /// response is still bound to its own keys, context slot and sysvars.
    /// Prefer [`Keeper::enable_wide_snapshot_via_port`]. Requires the
    /// review. Read only.
    #[cfg(feature = "wide-world-experimental")]
    pub fn enable_wide_snapshot(
        &mut self,
        source: Box<dyn widesnapshot::SnapshotSource>,
    ) -> Result<(), String> {
        if self.wide_review.is_none() {
            return Err(
                "the wide snapshot needs the wide review (enable_wide_review first)".into(),
            );
        }
        self.wide_snapshot = widesnapshot::SnapshotMode::Separate(source);
        Ok(())
    }

    /// Enables the read-only observation follower (`widefollow`): in ticks
    /// the legacy discovery does not pull (its feed gate blocked, or no
    /// gameplay role), at most `widefollow::PAGES_PER_TICK` pages are
    /// pulled from the follower's own cursor — starting after what the
    /// observer has processed — and shown to the observer and the review's
    /// proof store exactly as the legacy pull shows them. Requires the
    /// observer. Touches no legacy cursor, gate or signer; claims no
    /// completeness.
    #[cfg(feature = "wide-world-experimental")]
    pub fn enable_wide_follow(&mut self) -> Result<(), String> {
        match self.wide_observer.as_ref() {
            Some(o) => {
                self.wide_follow = Some(widefollow::WideFollow::from_observer(o));
                Ok(())
            }
            None => {
                Err("wide follow needs the wide observer (enable_wide_observation first)".into())
            }
        }
    }

    /// Enables the read-only wide observer over this Season's one legacy
    /// world (`WorldId::derive_legacy_season` of the public Season PDA and
    /// program id). Observation only: the legacy feed guard, the legacy
    /// cursors and every write gate are untouched; the observer's status
    /// always reports `automatic_writes: false` and `source_complete:
    /// false`. Starts empty on every process start (no journal).
    /// Includes scoped original-expedition and paired resident receipts, plus
    /// lifecycle commitments in an observation-only lane outside discovery.
    /// Original history, semantic replay and completion remain unverified.
    #[cfg(feature = "wide-world-experimental")]
    pub fn enable_wide_observation(&mut self, limits: wideindex::Limits) -> Result<(), String> {
        let world = frontier_abi::world_index::WorldId::derive_legacy_season(
            &self.addrs.season.to_bytes(),
            &self.addrs.program.to_bytes(),
        )
        .map_err(|e| format!("{e:?}"))?;
        self.wide_observer = Some(wideindex::WideObserver::new_with_expedition(
            wideindex::Scope {
                program: self.addrs.program,
                season: self.addrs.season,
                world,
                source: "keeper feed pages shared with the legacy discovery; program invocation frames decoded by fclient::typed_log; source completeness not established"
                    .into(),
            },
            limits,
        )?);
        Ok(())
    }

    fn alert(&mut self, slot: u64, kind: &str, detail: String) {
        if let Some(j) = &self.journal {
            let _ = j.alert(slot, kind, &detail);
        }
        self.alerts.push((slot, kind.into(), detail));
    }

    /// keeper-silent: the first read of a start waits for the node
    /// ([`start::answer_of`]). One that refuses (a wrong key, another
    /// cluster) still ends it.
    async fn first_clock(&mut self) -> Result<ClockSysvar, String> {
        let (port, health) = (&self.port, &mut self.health);
        let ask = || async {
            port.clock().await.map_err(|e| {
                let why = e.to_string();
                match e {
                    PortError::Http(408 | 429) => NotYet::Later(why),
                    PortError::Http(400..=499)
                    | PortError::Unavailable(_)
                    | PortError::Unsupported(_) => NotYet::Refused(why),
                    _ => NotYet::Later(why),
                }
            })
        };
        start::answer_of("the node", 0, |line| health.say(line), ask).await
    }

    /// Start-up (§8.2 crash safety): reconcile every in-flight attempt of
    /// the journal with the chain, adopt the ones still undecided so their
    /// landing ends the write, and read the payers' balances.
    pub async fn start(&mut self) -> Result<usize, String> {
        let clock = self.first_clock().await?;
        self.health.saw_clock(clock.unix_timestamp);
        // A status from the first moment (a restarted keeper answered
        // `null` until its first tick ended; W6T-2, R2).
        self.publish(clock.slot, clock.unix_timestamp, None);
        let mut adopted = 0;
        if let Some(j) = &self.journal {
            let inflight = j.in_flight()?;
            let sigs = recovery_signatures(&inflight)?;
            let sts = self.port.statuses(&sigs).await.map_err(|e| e.to_string())?;
            let mut keep = vec![];
            for (a, st) in recovery_statuses(&inflight, sts)? {
                match st {
                    Some(st) => {
                        let s = if st.err.is_none() {
                            "landed"
                        } else if a
                            .tag
                            .zip(st.code)
                            .is_some_and(|(tag, code)| abi::err::is_done(tag, code))
                        {
                            "done"
                        } else {
                            "failed"
                        };
                        j.record_recovered_finality(a, s, st.slot, st.code)?;
                        self.engine.charge_recovered(a);
                        if a.kind == PAYER_CARE_KIND {
                            self.engine.note_care_settled(st.slot);
                        }
                    }
                    // Slot age is not proof that this signature never landed:
                    // a null status can also mean RPC history is unavailable.
                    None => keep.push(a.clone()),
                }
            }
            adopted = keep.len();
            self.engine.adopt(&keep)?;
            // A restarted process has the signatures but not the original
            // retry ladder, fee cap and duty plan. Never spend another fee
            // against an old write by re-planning it with current settings.
            // Keep observing every unknown signature and unblock this key
            // only after they all have a definitive result. New rows carry
            // a write ID so observations can be matched to their generation;
            // legacy rows remain ungrouped and are held just as strictly.
            let mut checked = BTreeSet::new();
            for a in &keep {
                if checked.insert(a.object_key.clone()) && !self.goes_on(j, a)? {
                    self.engine.hold_adopted_until_known(&a.object_key);
                }
            }
            // Older keepers labelled care attempts "expired" from 151 slots
            // alone. Query their signatures again; only a finalized result
            // may clear that ambiguous status.
            let legacy = j.expired_attempts_of_kind(PAYER_CARE_KIND)?;
            let sigs = recovery_signatures(&legacy)?;
            let statuses = self.port.statuses(&sigs).await.map_err(|e| e.to_string())?;
            for (a, st) in recovery_statuses(&legacy, statuses)? {
                if let Some(st) = st {
                    let s = if st.err.is_none() { "landed" } else { "failed" };
                    j.record_recovered_finality(a, s, st.slot, st.code)?;
                    self.engine.charge_recovered(a);
                    self.engine.note_care_settled(st.slot);
                }
            }
            if let Some(slot) = j.latest_settled_slot(PAYER_CARE_KIND)? {
                self.engine.note_care_settled(slot);
            }
            self.care_legacy_unknown = j.has_expired_attempt(PAYER_CARE_KIND)?;
        }
        if self.care_legacy_unknown {
            self.alert(
                clock.slot,
                "care-unknown-legacy",
                "old payer-care 'expired' attempts need reconciliation before another transfer"
                    .into(),
            );
        }
        self.payers
            .refresh_at_least(
                &self.port,
                clock.slot,
                self.engine.care_settled_slot().unwrap_or(0),
            )
            .await
            .map_err(|e| e.to_string())?;
        // loud-keeper: the first word about the money, before any write. The
        // wallets' floors follow the cluster's rent, so it is read first (a
        // failed read is the tick's to repeat).
        self.follow_rent(clock.slot).await;
        self.set_reserve();
        // keeper-marches: on a public node the world's age, too. The rent of
        // its last two days is out already; as if it still had to be found, a
        // keeper with money for a week said "low" at every restart.
        if self.cfg.feed == FeedSource::Rpc {
            let _ = self.see_season().await;
        }
        self.beat(true);
        for w in self.parked_words() {
            self.health.say(format!("keeper.toml: {w}"));
        }
        self.publish(clock.slot, clock.unix_timestamp, None);
        Ok(adopted)
    }

    /// keeper-marches: whether this process goes on with the write that the
    /// attempt `a` of the last one belongs to, before anybody knows what
    /// became of it. Only a Reveal, on a public node: it has five minutes, and
    /// that one got lost on its way is certain after two. The others of its
    /// nation wait behind it, and a keeper that died late in a window lost
    /// them all. It is the same write as before: the versions on their way
    /// count, so while two are unknown no third goes out, and all of them
    /// together pay no more than one write may. If a version of it has ended
    /// already, its fee is not among them, and the write is held.
    fn goes_on(&self, j: &Journal, a: &Attempt) -> Result<bool, String> {
        Ok(self.cfg.feed == FeedSource::Rpc
            && REVEAL_KINDS.contains(&a.kind.as_str())
            && a.write_id.is_some()
            && !j.has_settled_attempt_in_write(a)?)
    }

    /// loud-keeper: recomputes the money and the pace from what the keeper
    /// last read (no RPC call), says what is new in the log and rewrites the
    /// health file. `fresh`: the balances were just read from the chain.
    fn beat(&mut self, fresh: bool) {
        for closed in std::mem::take(&mut self.play.lost) {
            self.health.march_lost(closed, false);
        }
        #[cfg(feature = "playable-lane")]
        for closed in std::mem::take(&mut self.expeditions.lost) {
            self.health.march_lost(closed, true);
        }
        for why in std::mem::take(&mut self.play.refusals) {
            self.health.march_refused(why);
        }
        #[cfg(feature = "playable-lane")]
        for why in std::mem::take(&mut self.expeditions.refusals) {
            self.health.march_refused(why);
        }
        self.see_world();
        self.health
            .beat_from(fresh, &self.engine, &self.payers, self.journal.as_ref());
    }

    /// [`Self::beat`]'s world, from what the keeper last read.
    fn see_world(&mut self) {
        let now = self.health.now();
        let turn = self
            .season
            .as_ref()
            .and_then(|s| SeasonClock::from_season(s).bell_at(now?));
        // A Province that may rest (`KeeperConfig::rest`, off by default) is
        // left where it is on purpose.
        let rests = |s: &play::ProvState| match turn {
            Some(t) if self.cfg.rest => s.rest_to.min(t.saturating_sub(1)),
            _ => 0,
        };
        let archive_turns = self.season.as_ref().map_or(health::ARCHIVE_TURNS, |s| {
            s.archive_after.div_ceil(abi::BELL_SECS as u32)
        });
        let rings = self
            .play
            .provinces
            .iter()
            .filter(|(_, s)| s.rn > 0 || s.read_slot > 0)
            .map(|((p, q), s)| {
                let at = health::Place {
                    wide: false,
                    p: i64::from(*p),
                    q: i64::from(*q),
                };
                (at, s.rn.max(rests(s)))
            });
        #[cfg(feature = "playable-lane")]
        let wide = self.wide_resolve.at.iter().map(|((p, q), rn)| {
            let at = health::Place {
                wide: true,
                p: *p,
                q: *q,
            };
            (at, *rn)
        });
        #[cfg(not(feature = "playable-lane"))]
        let wide = std::iter::empty();
        let provinces = rings.chain(wide).collect();
        let mut world = health::World {
            genesis: self.season.as_ref().map(|s| s.genesis_ts),
            end: self
                .season
                .as_ref()
                .map(|s| s.end_bell)
                .filter(|b| *b != u32::MAX),
            archive_turns,
            back: BTreeMap::new(),
            unread: self.beacon.unread(turn, archive_turns),
            gave: 0,
            regions: if self.cfg.has_role("beacon") {
                self.cfg.regions.len() as u64
            } else {
                0
            },
            per_byte: self
                .rent
                .last()
                .map_or(frontier_abi::layout::RENT_PER_BYTE, |r| r.per_byte()),
            provinces,
        };
        // (an anchor is archived with its seed cache, and both are closed)
        world.gave = self.archive.archived_bells * world.rent(true);
        let known = self
            .beacon
            .anchors
            .values()
            .chain(self.beacon.late.values());
        for a in known.filter(|a| !a.archived) {
            world.holds(a.a, world.gives_back(a.cache.is_some()));
        }
        self.health.world = world;
    }

    /// The Season as far as the money needs it. (A pass reads it itself, with
    /// all its checks.)
    async fn see_season(&mut self) -> fclient::ports::PortResult<()> {
        let got = self.port.accounts(&[self.addrs.season], 0).await?;
        if let Some(s) = got[0]
            .as_ref()
            .filter(|a| a.owner == self.addrs.program)
            .and_then(|a| Season::decode(&a.data).ok())
        {
            self.follow_abi(&s);
            self.season = Some(s);
        }
        Ok(())
    }

    /// What `--check-funding` has to know of the world besides its money,
    /// in seven reads: how far the first six rings are settled (at most 91
    /// Provinces; the turns behind cost money too), and by the anchors of one
    /// region what the turns hold and when that comes back. (Turns that were
    /// settled after a stop hold it for longer: the four days before the first
    /// unsettled turn are looked at.)
    async fn look_at_world(&mut self, now: i64) -> fclient::ports::PortResult<()> {
        use permutation_rules::frontier::geometry::{ring_provinces, ProvinceCoord};
        let w = &mut self.health.world;
        let (Some(turn), Some(&region)) = (w.turn(now), self.cfg.regions.first()) else {
            return Ok(());
        };
        let ours = |a: Option<fclient::ports::Account>| a.filter(|a| a.owner == self.addrs.program);
        let rings: Vec<_> = (0..=5).flat_map(ring_provinces).collect();
        let place = |c: &ProvinceCoord| self.addrs.province(c.p, c.q);
        let keys: Vec<_> = rings.iter().map(place).collect();
        for (c, a) in rings.iter().zip(self.port.accounts(&keys, 0).await?) {
            let read = ours(a).and_then(|a| fclient::decode::Province::decode(&a.data).ok());
            if let Some(p) = read {
                let at = health::Place {
                    wide: false,
                    p: c.p.into(),
                    q: c.q.into(),
                };
                w.provinces.push((at, p.resolved_next));
            }
        }
        let settled = w.provinces.iter().map(|p| p.1).min().unwrap_or(turn);
        let last = settled.min(turn).saturating_sub(2 * w.archive_turns)..turn;
        let keys: Vec<_> = last.map(|b| self.addrs.anchor(b, region)).collect();
        if !keys.is_empty() {
            let regions = self.cfg.regions.len() as u64;
            let got = self.port.accounts(&keys, 0).await?;
            for a in got.into_iter().filter_map(ours) {
                if let Ok(anchor) = fclient::decode::BellAnchor::decode(&a.data) {
                    // (one that was posted late has no seed cache yet)
                    let cached = w.turn(anchor.a) <= Some(anchor.bell + beacon::SCAN_BELLS);
                    w.holds(anchor.a, regions * w.gives_back(cached));
                }
            }
        }
        w.unread = 0..0; // (these are looked at now)
        Ok(())
    }

    /// `--check-funding`: reads the season, the rent and the wallets once
    /// (nothing is signed, sent or written) and says whether the money is
    /// enough, pool by pool, and what to add for a week and a month.
    pub async fn check_funding(&mut self) -> Result<(health::Level, Vec<String>), String> {
        let clock = self.port.clock().await.map_err(|e| e.to_string())?;
        self.health.saw_clock(clock.unix_timestamp);
        self.see_season().await.map_err(|e| e.to_string())?;
        self.follow_rent(clock.slot).await;
        self.payers
            .refresh(&self.port, clock.slot)
            .await
            .map_err(|e| e.to_string())?;
        self.set_reserve();
        self.see_world();
        self.look_at_world(clock.unix_timestamp)
            .await
            .map_err(|e| e.to_string())?;
        self.health
            .beat_from(true, &self.engine, &self.payers, None);
        let f = self.health.funding.as_ref().ok_or("no reading")?;
        let mut lines = f.table();
        lines.extend(
            self.parked_words()
                .into_iter()
                .map(|w| format!("keeper.toml: {w}")),
        );
        Ok((f.level, lines))
    }

    /// One feed pass shared by both legacy indexes. Never advance past a
    /// blocker, and never plan from a partial restart prefix. Beacon-only
    /// deployments need no gameplay feed and keep their previous behavior.
    ///
    /// `to`: only what the last process has stored, up to this record
    /// ([`Self::left_open`]); the feed counts as not read then.
    async fn refresh_discovery(&mut self, to: Option<Cursor>) -> Result<(), String> {
        #[cfg(feature = "wide-world-experimental")]
        {
            self.wide_legacy_pulled = false;
        }
        if !LAND_ROLES
            .iter()
            .chain(PLAY_ROLES.iter())
            .any(|r| self.cfg.has_role(r))
            && !self.cfg.has_role("rings")
            && !self.cfg.has_role("archive")
        {
            return Ok(());
        }
        self.engine.restore_feed_block(self.journal.as_ref())?;
        if let Some(block) = self.engine.feed_block().cloned() {
            self.index.feed.restore(block.clone());
            self.play.index.feed.restore(block);
        }
        self.engine.set_feed_ready(false);
        // fix-devnet-join-wait (herald-load-50 F4): the Engine refuses game
        // writes for the whole pass (`set_feed_ready(false)` above); the API's
        // flag keeps the LAST finished pass's verdict instead of going up at
        // every pass's start. Raising it here answered every nudge/reveal that
        // arrived during the feed read — each tick, on a remote RPC for most
        // of it — `503 DiscoveryUnavailable` while `/v1/status` said
        // `automatic_writes: true`. A known blocker still pauses at once.
        {
            let blocked = self.engine.feed_block().is_some();
            let mut s = self.shared.lock().unwrap_or_else(|p| p.into_inner());
            s.feed_paused = api_paused_at_pass_start(s.feed_paused, blocked);
        }
        let result = if self.index.feed.blocked().is_some()
            || self.play.index.feed.blocked().is_some()
        {
            Ok(())
        } else if self.index.cursor == self.play.index.cursor {
            #[cfg(feature = "wide-world-experimental")]
            {
                self.wide_legacy_pulled = true;
            }
            self.index.feed.begin_pull();
            self.play.index.feed.begin_pull();
            let mut result = Ok(());
            // (the log of a public node is in memory: a new process does not
            // take a pass for each few days of it)
            let pages = match self.cfg.feed {
                FeedSource::Rpc => usize::MAX,
                _ => crate::landindex::PAGES_PER_TICK,
            };
            for _ in 0..pages {
                if to.is_some_and(|to| self.index.cursor >= to) {
                    break;
                }
                let tick_slot = self.last_slot.unwrap_or(0);
                let page = match (care::CareCtx {
                    port: &self.port,
                    engine: &mut self.engine,
                    payers: &mut self.payers,
                    journal: self.journal.as_ref(),
                    care_last: &mut self.care_last,
                    legacy: self.care_legacy_unknown,
                    side: &mut self.care_side,
                    health: &mut self.health,
                    tick_slot,
                })
                .during(self.port.feed(self.index.cursor))
                .await
                {
                    Ok(page) => page,
                    Err(e) => {
                        result = Err(e.to_string());
                        break;
                    }
                };
                // The read-only wide observer sees the same page before
                // the legacy guard ingests it; it changes nothing below.
                #[cfg(feature = "wide-world-experimental")]
                let accepted = match self.wide_observer.as_mut() {
                    Some(o) => {
                        o.observe_page(&page, &self.addrs.program);
                        o.accepted_prefix
                    }
                    None => 0,
                };
                // The read-only wide review's proof store sees exactly the
                // records the observer processed from this page (its
                // `accepted_prefix`: none when it was blocked already or
                // refused the page's order, the records before the one
                // that blocked it otherwise); the rest are dropped and
                // counted; committed WideDeparts are extracted by
                // `wideproof` (wire and frame bound, signatures
                // unverified), at most `MAX_EXTRACT_PER_PAGE` per page.
                #[cfg(feature = "wide-world-experimental")]
                if let Some(r) = self.wide_review.as_mut() {
                    r.proofs.observe_page(
                        &page,
                        &wideproof::ProofScope {
                            program: self.addrs.program,
                            season: self.addrs.season,
                        },
                        accepted,
                    );
                }
                if page.is_empty() {
                    self.index.feed.caught_up();
                    self.play.index.feed.caught_up();
                    break;
                }
                self.index.ingest_page(&page, &self.addrs);
                self.play.index.ingest_page(&page, &self.addrs);
                if self.index.feed.blocked().is_some() || self.play.index.feed.blocked().is_some() {
                    break;
                }
            }
            result
        } else if to.is_some() {
            Ok(())
        } else {
            #[cfg(feature = "wide-world-experimental")]
            {
                self.wide_legacy_pulled = true;
            }
            let tick_slot = self.last_slot.unwrap_or(0);
            let mut cc = care::CareCtx {
                port: &self.port,
                engine: &mut self.engine,
                payers: &mut self.payers,
                journal: self.journal.as_ref(),
                care_last: &mut self.care_last,
                legacy: self.care_legacy_unknown,
                side: &mut self.care_side,
                health: &mut self.health,
                tick_slot,
            };
            let land = cc.during(self.index.pull(&self.port, &self.addrs)).await;
            let play = cc
                .during(self.play.index.pull(&self.port, &self.addrs))
                .await;
            land.and(play).map(|_| ()).map_err(|e| e.to_string())
        };
        if let Some(block) = self
            .index
            .feed
            .blocked()
            .or(self.play.index.feed.blocked())
            .cloned()
        {
            self.engine.block_feed(block.clone());
            self.index.feed.restore(block.clone());
            self.play.index.feed.restore(block);
        }
        // Latch in memory before the fallible durable write. A storage error
        // cannot accidentally authorize the next tick or direct Engine send.
        self.engine.persist_feed_block(self.journal.as_ref())?;
        self.engine
            .set_feed_ready(self.index.feed.ready() && self.play.index.feed.ready());
        self.play.feed_read = true;
        self.shared
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .feed_paused = !self.engine.feed_writes_allowed();
        if self.engine.feed_block().is_some() {
            Ok(())
        } else {
            result
        }
    }

    /// R-22: an MC season's writes take the v2 budgets table (`L(kind)`
    /// for the new kinds; the changed rows' CU), an M1 season keeps v1's.
    /// A `budgets_file` in `keeper.toml` is the operator's and stays.
    /// An S1 season takes S1's (its own `program_version`).
    fn follow_abi(&mut self, s: &Season) {
        let v = if s.is_v2() {
            s.program_version
        } else {
            abi::PROGRAM_VERSION_V1
        };
        if v == self.budgets_version || self.cfg.budgets_file.is_some() {
            return;
        }
        let care = self.engine.budgets.get(0);
        let mut b = Budgets::canonical_for(v);
        b.set(0, care);
        // (P6/P7: the wide writes' rows, on a playable-lane season only)
        #[cfg(feature = "playable-lane")]
        if v & fclient::budgets::LANE_VERSION_BIT != 0 {
            crate::widelane::fill_budgets(&mut b);
        }
        // The reveal floor follows the Reveal this table requests (and the
        // cluster's rent, once read).
        self.engine.budgets = b;
        self.set_floors();
        self.budgets_version = v;
    }

    /// The pools' bands at the engine's budgets and the cluster's rent, once
    /// read; a ceiling is twice its floor.
    fn set_floors(&mut self) {
        let rent = self.rent.last();
        let fr = crate::pools::reveal_floor_for(&self.cfg, &self.engine.budgets, rent.as_ref());
        let fd = crate::pools::delay_floor_for(&self.cfg, rent.as_ref());
        for (pool, floor) in [(&mut self.payers.reveal, fr), (&mut self.payers.delay, fd)] {
            pool.floor = floor;
            pool.ceiling = floor.saturating_mul(2);
        }
    }

    /// Re-reads the Rent sysvar when due; on a new rate reprices the
    /// reveal floor; raises `rent-unknown` once while no usable rate is
    /// known (rings: no on-demand OpenProvince, no crowding OpenRing).
    async fn follow_rent(&mut self, slot: u64) {
        if let Some((old, new)) = self.rent.refresh(&self.port, slot).await {
            self.set_floors();
            if old.is_some() {
                self.alert(
                    slot,
                    "rent-rate",
                    format!(
                        "the cluster's rent rate changed: {} -> {} lamports/byte",
                        old.map_or(0, |o| o.per_byte()),
                        new.per_byte()
                    ),
                );
            }
        }
        match self.rent.current(slot) {
            Ok(_) => self.rent_alerted = false,
            Err(why)
                if !self.rent_alerted
                    && (self.cfg.has_role("rings") || self.cfg.has_role("beacon")) =>
            {
                self.rent_alerted = true;
                self.alert(
                    slot,
                    "rent-unknown",
                    format!("{why}; the rings duty opens no province on demand and no crowding ring until it is read"),
                );
            }
            Err(_) => {}
        }
    }

    fn expeditions_status(&self) -> Value {
        #[cfg(feature = "playable-lane")]
        {
            self.expeditions.status()
        }
        #[cfg(not(feature = "playable-lane"))]
        {
            Value::Null
        }
    }

    fn wide_resolve_status(&self) -> Value {
        #[cfg(feature = "playable-lane")]
        {
            self.wide_resolve.status(&self.index)
        }
        #[cfg(not(feature = "playable-lane"))]
        {
            Value::Null
        }
    }

    fn territory_status(&self) -> Value {
        #[cfg(feature = "playable-lane")]
        {
            self.territory.status(&self.index)
        }
        #[cfg(not(feature = "playable-lane"))]
        {
            Value::Null
        }
    }

    fn wide_tickets_status(&self) -> Value {
        #[cfg(feature = "playable-lane")]
        {
            self.wide_tickets.status()
        }
        #[cfg(not(feature = "playable-lane"))]
        {
            Value::Null
        }
    }

    fn update_params(&mut self, s: &Season) {
        let cost_reveal = fees::cost(s.reveal_cu_limit, 1, 2, s.reveal_loaded_limit);
        let tip_min = fees::min_tip_lamports(
            s.min_reveal_priority_milli,
            s.reveal_cu_limit,
            s.reveal_loaded_limit,
        );
        let p_tip = fees::p_tip_milli(tip_min, cost_reveal).max(1);
        let p = &mut self.engine.params;
        p.p_tip_milli = p_tip;
        p.p_start_milli = match self.cfg.peace_start {
            Some(f) => ((p_tip as f64) * f).round().max(1.0) as u64,
            None => p_tip,
        };
        p.p_def_milli = self.cfg.p_def_milli.min(s.defence_cap_milli as u64).max(1);
    }

    /// One slot of work. Returns early (idle) when the slot has not moved.
    ///
    /// keeper-silent: a pass that fails is remembered, and said once every
    /// pass has failed for a while: the duties say nothing then. (A long
    /// history is read in parts, and each part ends its pass.)
    pub async fn tick(&mut self) -> Result<TickReport, String> {
        let r = self.pass().await;
        match &r {
            Err(why) if !why.contains(clusterfeed::IN_CHUNKS) => {
                self.health.saw_pass(Some(why));
                self.beat(false);
            }
            Ok(rep) if rep.idle && !self.season_closed => {}
            _ => self.health.saw_pass(None),
        }
        r
    }

    async fn pass(&mut self) -> Result<TickReport, String> {
        let clock = self.port.clock().await.map_err(|e| e.to_string())?;
        let (slot, now) = (clock.slot, clock.unix_timestamp);
        self.health.saw_clock(now);
        let mut rep = TickReport {
            slot,
            now,
            ..Default::default()
        };
        if self.last_slot == Some(slot) {
            // W6T-2 (cause B): a drand round this slot asked for and did
            // not get is asked again within the slot, and its anchor or
            // seed cache goes out at once (beacon duty and send only). The
            // round is public from its time; waiting for the next slot cost
            // one of criterion 3's two slots (W6-A F-A3).
            if let Some(season) = self.season.clone() {
                if self.cfg.has_role("beacon")
                    && season.status >= status::SEEDED
                    && self.rounds.pk_hash() == season.quicknet_pk_hash
                    && self.rounds.take_missed(slot)
                {
                    let t = Tick {
                        slot,
                        now,
                        season: &season,
                        clock: SeasonClock::from_season(&season),
                        addrs: &self.addrs,
                        cfg: &self.cfg,
                    };
                    self.beacon
                        .plan_now(
                            &t,
                            &self.port,
                            &self.drand,
                            &mut self.rounds,
                            &mut self.engine,
                            self.journal.as_ref(),
                        )
                        .await
                        .map_err(|e| e.to_string())?;
                    let mut r = crate::engine::StepReport::default();
                    let beacon = &self.beacon;
                    self.engine
                        .send_some(
                            &self.port,
                            &mut self.payers,
                            self.journal.as_ref(),
                            slot,
                            &mut r,
                            Some(&BEACON_KINDS),
                            |w| beacon.goes_first(w),
                            None,
                        )
                        .await;
                    rep.sent = r.sent;
                    rep.chain_at_send = self.engine.last_send_chain_slot.filter(|_| r.sent > 0);
                    self.note_step(slot, &r);
                    rep.outcomes = r.outcomes;
                    rep.contested = r.contested;
                }
            }
            rep.idle = true;
            return Ok(rep);
        }
        self.last_slot = Some(slot);
        // fix-keeper-backoff: refusal holds count passes too.
        self.engine.begin_pass(slot);
        if self.cfg.feed == FeedSource::Rpc {
            self.play.new_anchors();
        }
        let mut t_phase = crate::clock::now();
        let mut phase = |rep: &mut TickReport, name: &'static str, reads: u64| {
            rep.phases
                .push((name, t_phase.elapsed().as_millis() as u64, reads));
            t_phase = crate::clock::now();
        };
        // The season: every slot until it runs, then every 16 slots.
        let stale = !self.season_closed
            && self.season.as_ref().is_none_or(|s| {
                s.effective_status(now) != status::RUNNING
                    || self.season_read_slot.is_none_or(|r| slot >= r + 16)
            });
        if stale {
            let got = self
                .port
                .accounts(&[self.addrs.season], 0)
                .await
                .map_err(|e| e.to_string())?;
            let tomb = got[0].as_ref().is_some_and(|a| {
                use frontier_abi::layout::world::season as S;
                a.owner == self.addrs.program
                    && a.data.len() == S::TOMBSTONE_SIZE
                    && a.data[..8] == S::MAGIC
                    && a.data[S::STATUS] == S::STATUS_CLOSED
            });
            if tomb {
                self.season_closed = true;
                self.alert(
                    slot,
                    "season-closed",
                    "the Season is CloseSeason's tombstone: the season is over, every duty stops (stop this keeper; \
                     its floats close on the tombstone with CloseArrivalSlot / CloseArrivalDay / CloseClashInputs / \
                     CloseSeedCache)"
                        .into(),
                );
                eprintln!("frontier-keeper: season-closed: the Season is CloseSeason's tombstone; every duty stops");
            }
            if let Some(s) = got[0]
                .as_ref()
                .filter(|a| a.owner == self.addrs.program)
                .and_then(|a| Season::decode(&a.data).ok())
            {
                self.update_params(&s);
                self.follow_abi(&s);
                self.season = Some(s);
                self.season_read_slot = Some(slot);
            }
        }
        // Payer care and the per-bell effective N (at rest, never inside a
        // critical write).
        let bell = self
            .season
            .as_ref()
            .and_then(|s| SeasonClock::from_season(s).bell_at(now));
        let low = self.payers.effective_n(Class::W)
            < fclient::payers::MIN_REVEAL.min(self.payers.reveal.keys.len())
            || self.payers.effective_n(Class::D)
                < fclient::payers::MIN_DELAY.min(self.payers.delay.keys.len());
        if let Some(b) = bell {
            if self.effective_n.last().is_none_or(|x| x.0 != b) {
                let (w, d) = (
                    self.payers.effective_n(Class::W),
                    self.payers.effective_n(Class::D),
                );
                self.effective_n.push((b, w, d));
                let want = fclient::payers::MIN_REVEAL.min(self.payers.reveal.keys.len());
                if w < want {
                    self.alert(
                        slot,
                        "reveal-pool-low",
                        format!(
                            "bell {b}: effective N {w} < {want}; topping up, W writes continue"
                        ),
                    );
                }
            }
        }
        phase(&mut rep, "season+care", 0);
        // Poll first: a write that landed is an outcome before the duties
        // re-read the chain.
        let mut r = self
            .engine
            .poll(&self.port, self.journal.as_ref(), slot)
            .await;
        // fix-keeper-care: care outcomes a side poll saw during the last
        // tick's long reads.
        let mut side = std::mem::take(&mut self.care_side.outcomes);
        side.extend(std::mem::take(&mut r.outcomes));
        r.outcomes = side;
        self.take_outcomes(&r.outcomes, bell.unwrap_or(0));
        phase(&mut rep, "poll", 0);
        // fix-keeper-care: the payers' reserve (the rent-exempt minimum of a
        // data-less account at the cluster's last read rent; fee only until
        // the rent is read) below which no version is signed.
        self.set_reserve();
        // keeper-marches: what a turn needs at its end waits neither for the
        // payers (up to 48 transfers, a minute) nor for the feed.
        self.marches_between(slot, now, &mut r).await?;
        phase(&mut rep, "turn", 0);
        // Payer care after the poll (D-test-gaps-6-1: a care transfer the
        // poll just proved never-landed no longer blocks this tick's care),
        // and its transfers go out at once, before any duty spends from the
        // payers or the feed is read (D-test-gaps-6-2).
        let care_pending = self.care_legacy_unknown || self.engine.care_unresolved();
        if care_due(&self.cfg, self.care_last, slot, now, low, care_pending) {
            self.payers
                .refresh_at_least(
                    &self.port,
                    slot,
                    self.engine.care_settled_slot().unwrap_or(0),
                )
                .await
                .map_err(|e| e.to_string())?;
            let planned = self.plan_care(slot);
            self.care_last = Some((slot, now, planned));
            // A care pass in the tick restarts the side cadence.
            self.care_side.note_tick_care();
        }
        // keeper-reserve: also those an earlier pass planned and one call
        // had no room for.
        if self.engine.care_unsent() {
            self.engine
                .send_kinds(
                    &self.port,
                    &mut self.payers,
                    self.journal.as_ref(),
                    slot,
                    &mut r,
                    Some(&[PAYER_CARE_KIND]),
                )
                .await;
        }
        // keeper-marches: once more before the feed is read. In a catch-up
        // that takes longer than a window stays open.
        phase(&mut rep, "care", 0);
        self.marches_between(slot, now, &mut r).await?;
        if r.sent > 0 {
            rep.chain_at_send = self.engine.last_send_chain_slot;
        }
        self.beat(self.payers.refreshed_slot == Some(slot));
        phase(&mut rep, "reveals", 0);
        // (devnet-end-season) after the tombstone nothing is left to do: no duty plans, no write is sent.
        if self.season_closed {
            rep.idle = true;
            return Ok(rep);
        }
        // Duties.
        if let Some(season) = self.season.clone() {
            let sclock = SeasonClock::from_season(&season);
            let key_ok = self.rounds.pk_hash() == season.quicknet_pk_hash;
            if !key_ok && !self.wrong_key_alerted {
                self.wrong_key_alerted = true;
                self.alert(
                    slot,
                    "beacon-key",
                    "the drand key does not hash to the season's quicknet_pk_hash; beacon duties off"
                        .into(),
                );
            }
            // Roles the program lacks (99) are off for the rest of the run.
            let mut cfg = self.cfg.clone();
            cfg.roles
                .retain(|r| !self.unsupported_roles.contains(r.as_str()));
            let addrs = self.addrs.clone();
            // The cluster's rent (keeper-rent-floor): read before the rings
            // duty decides anything with it; never fails the tick.
            // keeper-reserve: every keeper reads it. One that only reveals
            // marches took a Reveal's rent for 0, sent it from a wallet that
            // could not pay it, and asked no other.
            self.follow_rent(slot).await;
            self.rings.rent = Some(self.rent.current(slot));
            // verify-pr290: the reserve follows the rent just read. A fresh
            // process reads its first rent here, after the care block above:
            // without this its whole first tick (11-27: ≈ 107 min) sent at a
            // 0 reserve, i.e. from payers already at their rent floor.
            self.set_reserve();
            let t = Tick {
                slot,
                now,
                season: &season,
                clock: sclock,
                addrs: &addrs,
                cfg: &cfg,
            };
            // keeper-pace: an anchor opens the reveal window of its bell.
            // How long the read of a public node's feed takes is known only
            // when it is over, so there even the newest anchors wait for
            // it; elsewhere in the first pass and after one without it.
            let polled = t.polled();
            self.beacon.hold = polled || !std::mem::take(&mut self.feed_read);
            if key_ok {
                self.genesis
                    .plan(
                        &t,
                        &self.port,
                        &self.drand,
                        &mut self.rounds,
                        &mut self.engine,
                    )
                    .await
                    .map_err(|e| e.to_string())?;
                self.rings
                    .plan(
                        &t,
                        &self.port,
                        &self.drand,
                        &mut self.rounds,
                        &mut self.engine,
                    )
                    .await
                    .map_err(|e| e.to_string())?;
                if self.cfg.has_role("beacon") && season.status >= status::SEEDED {
                    self.beacon
                        .plan_now(
                            &t,
                            &self.port,
                            &self.drand,
                            &mut self.rounds,
                            &mut self.engine,
                            self.journal.as_ref(),
                        )
                        .await
                        .map_err(|e| e.to_string())?;
                }
            }
            self.archive.to_close.append(&mut self.beacon.float_caches);
            // verify-pr333: batches refused with NoAnchor: which anchors are gone?
            if !self.archive.recheck.is_empty() {
                let ks = std::mem::take(&mut self.archive.recheck);
                let keys: Vec<Address> = ks.iter().map(|&(b, r)| t.addrs.anchor(b, r)).collect();
                match self.port.accounts(&keys, 0).await {
                    Ok(got) => {
                        for (&(b, r), acct) in ks.iter().zip(got) {
                            if acct.is_none_or(|a| a.owner != t.addrs.program || a.lamports == 0) {
                                self.archive.on_gone(b, r, &mut self.beacon.anchors);
                            }
                        }
                    }
                    Err(_) => self.archive.recheck = ks,
                }
            }
            // fix-fkfs2: second seed caches of the bells just archived (a
            // nonce switch whose both versions landed). No request in the
            // one-cache case; a failed read is tried again next pass.
            if let Err(e) = self
                .archive
                .look_for_second_caches(&self.beacon, &self.port, t.addrs, self.journal.as_ref())
                .await
            {
                self.alert(
                    t.slot,
                    "second-caches",
                    format!("read failed, retried: {e}"),
                );
            }
            // keeper-reserve: a failed read is made again next pass; until
            // then those batches keep the price of a new archive.
            let _ = self
                .archive
                .look_for_archives(&t, &self.port, &self.beacon.anchors)
                .await;
            self.archive
                .plan(&t, &self.beacon.anchors, &mut self.engine);
            phase(&mut rep, "beacon", 0);
            // The anchors and seed caches go out at once (W6T-2, R2): the
            // land and play duties first pull the feed (≈ 0.4 s a tick while
            // a restarted keeper re-reads it), and an anchor planned in its
            // publication slot but sent after them landed a slot late.
            let beacon = &self.beacon;
            let mut watch = |e: &Engine, p: &crate::pools::Payers<K>| {
                self.health.beat_from(false, e, p, None);
            };
            self.engine
                .send_some(
                    &self.port,
                    &mut self.payers,
                    self.journal.as_ref(),
                    slot,
                    &mut r,
                    Some(&BEACON_KINDS),
                    |w| beacon.goes_first(w),
                    Some(&mut watch),
                )
                .await;
            if r.sent > 0 {
                rep.chain_at_send = self.engine.last_send_chain_slot;
            }
            phase(&mut rep, "send0", 0);
            // Keep beacon publication ahead of the potentially slow feed
            // catch-up. No game write is sent until this shared gate runs.
            let feed_from = self.health.now();
            let result = self.refresh_discovery(None).await;
            // keeper-stall2: the feed just read names this engine's own
            // landings (finalized); end them now, with no RPC read, so this
            // tick's duties plan on them instead of on a write still "sent".
            let fs = std::mem::take(&mut self.play.index.feed_statuses);
            self.engine.note_feed_statuses(fs);
            if self.engine.feed_known_len() > 0 {
                let polled = self
                    .engine
                    .poll_feed_known(&self.port, self.journal.as_ref(), slot)
                    .await;
                self.take_outcomes(&polled.outcomes, bell.unwrap_or(0));
                merge_step(&mut r, polled);
            }
            // The read-only observation follower (feature
            // `wide-world-experimental`, opt in): in a tick the legacy
            // discovery did not pull, bounded pages from its own cursor
            // to the same observer and proof store. No legacy cursor, no
            // gate, no readiness change; the discovery result stands.
            #[cfg(feature = "wide-world-experimental")]
            if let (Some(o), Some(f)) = (self.wide_observer.as_mut(), self.wide_follow.as_mut()) {
                let scope = wideproof::ProofScope {
                    program: self.addrs.program,
                    season: self.addrs.season,
                };
                let proofs = self.wide_review.as_mut().map(|r| &mut r.proofs);
                let pulled = f
                    .step(&self.port, o, proofs, &scope, self.wide_legacy_pulled)
                    .await;
                phase(&mut rep, "wide-follow", pulled);
            }
            // The bounded read-only wide review (feature
            // `wide-world-experimental`): plans and reviews, enqueues
            // nothing; runs before the status is published, whether or not
            // the discovery pull failed or the legacy guard has fired, and
            // leaves the discovery result and every gate as they were.
            #[cfg(feature = "wide-world-experimental")]
            if let (Some(o), Some(r)) = (self.wide_observer.as_ref(), self.wide_review.as_mut()) {
                // Reveal inputs exist only once the Season has been read
                // (its clock names the beacon round) and the review's own
                // verified beacon cache is set; the beneficiary is the
                // configured public address. Without them no reveal hint
                // is listed and the status names the gap.
                let mut publications =
                    self.wide_beacon
                        .as_mut()
                        .map(|cache| widetick::DrandPublications {
                            drand: &self.drand,
                            cache,
                        });
                let inputs = match (self.season.as_ref(), publications.as_mut()) {
                    (Some(s), Some(p)) => Some(widetick::RevealInputs {
                        season: s,
                        beacon: p,
                        beneficiary: self.cfg.beneficiary,
                    }),
                    _ => None,
                };
                // The snapshot source: the keeper's own read port through
                // the function pointer taken when `P: SnapshotPort` was
                // known, a separately attached source, or none.
                let via = match &self.wide_snapshot {
                    widesnapshot::SnapshotMode::ViaPort(f) => Some(widesnapshot::PortSnapshot {
                        port: &self.port,
                        f: *f,
                    }),
                    _ => None,
                };
                let snapshot: Option<&dyn widesnapshot::SnapshotSource> = match &self.wide_snapshot
                {
                    widesnapshot::SnapshotMode::Off => None,
                    widesnapshot::SnapshotMode::ViaPort(_) => {
                        via.as_ref().map(|v| v as &dyn widesnapshot::SnapshotSource)
                    }
                    widesnapshot::SnapshotMode::Separate(b) => Some(b.as_ref()),
                };
                // The observer is lent read-only for the reconciliation
                // diagnostics (observed chain heads against the snapshot's
                // account chain fields): nothing it holds is moved.
                let plans = r
                    .step_observing(
                        &self.port,
                        &self.engine,
                        &o.model,
                        self.addrs.program,
                        self.addrs.season,
                        slot,
                        snapshot,
                        inputs,
                        Some(o),
                    )
                    .await;
                phase(&mut rep, "wide-review", plans);
            }
            self.publish(slot, now, bell);
            if result.is_err() {
                // keeper-firstread-chunk: the feed is not caught up (a read
                // in chunks, a failed poll). The beacon-log posts are
                // independent publication (`Engine::allows_write_kind`
                // lets them through a paused feed) but went out only with
                // the general send below: during a chunked first read they
                // piled up, one per bell and region, and went out together
                // at the catch-up (or were lost with a restart).
                self.engine
                    .send_kinds(
                        &self.port,
                        &mut self.payers,
                        self.journal.as_ref(),
                        slot,
                        &mut r,
                        Some(&BEACON_LOG_KINDS),
                    )
                    .await;
                if r.sent > 0 {
                    rep.chain_at_send = self.engine.last_send_chain_slot;
                }
                // (a long history takes passes, and the rent of old turns
                // comes back meanwhile)
                self.look_behind(&season, now).await;
            }
            result?;
            // keeper-pace: the feed is read, so the marches in the air are
            // known and this pass reveals them: now the anchors that waited
            // for it. (While the feed cannot be trusted they stay unposted:
            // their marches wait instead of missing the window.)
            // keeper-marches: in a catch-up some turns after the others.
            let posts = key_ok && self.cfg.has_role("beacon") && season.status >= status::SEEDED;
            let began = crate::clock::now();
            let mut late = t; // (this part reads the clock itself)
            loop {
                let mut more = false;
                if self.engine.feed_writes_allowed() {
                    (self.feed_read, self.feed_from) = (true, feed_from);
                    if posts {
                        more = self.late_anchors(&mut late, &mut r).await;
                        if rep.chain_at_send.is_none() && r.sent > 0 {
                            rep.chain_at_send = self.engine.last_send_chain_slot;
                        }
                    }
                    // (a round served later in this slot: the idle ticks post)
                    self.beacon.hold = polled;
                }
                let served = self.marches(&mut late, &mut r).await?;
                if served && std::mem::take(&mut self.beacon.found) > 0 {
                    // (one landed meanwhile: the node takes them after all)
                    let left = self.engine.send_candidates(Some(&ANCHOR_KINDS));
                    more |= self.beacon.more || !left.is_empty();
                }
                if !(polled && more && served) || began.elapsed() >= WINDOWS_FOR {
                    break;
                }
                self.beacon.opening = 0;
                self.play.feed_read = true; // (this pass has read it)
            }
            if rep.chain_at_send.is_none() && r.sent > 0 {
                rep.chain_at_send = self.engine.last_send_chain_slot;
            }
            phase(&mut rep, "marches", 0);
            // Both indexes are gated before the land and play duties.
            if self.engine.feed_writes_allowed() && LAND_ROLES.iter().any(|r| t.cfg.has_role(r)) {
                self.fold
                    .plan(&t, &self.port, &mut self.engine)
                    .await
                    .map_err(|e| e.to_string())?;
                self.tickets
                    .plan(
                        &t,
                        &self.port,
                        &mut self.engine,
                        &mut self.index,
                        &mut self.seeds,
                        &self.beacon.anchors,
                    )
                    .await
                    .map_err(|e| e.to_string())?;
                self.explore
                    .plan(
                        &t,
                        &self.port,
                        &mut self.engine,
                        &mut self.index,
                        &mut self.seeds,
                        &self.beacon.anchors,
                    )
                    .await
                    .map_err(|e| e.to_string())?;
                #[cfg(feature = "playable-lane")]
                self.wide_tickets
                    .plan(
                        &t,
                        &self.port,
                        &mut self.engine,
                        &self.index,
                        &mut self.seeds,
                        &self.beacon.anchors,
                    )
                    .await
                    .map_err(|e| e.to_string())?;
                #[cfg(feature = "playable-lane")]
                self.wide_resolve
                    .plan(
                        &t,
                        &self.port,
                        &mut self.engine,
                        &self.index,
                        &mut self.seeds,
                        &self.beacon.anchors,
                    )
                    .await
                    .map_err(|e| e.to_string())?;
                #[cfg(feature = "playable-lane")]
                self.territory
                    .plan(&t, &self.port, &mut self.engine, &self.index)
                    .await
                    .map_err(|e| e.to_string())?;
                // (world4-research-driver: off unless the role is listed — it returns before any read)
                #[cfg(feature = "playable-lane")]
                if t.cfg.has_role("research") {
                    let wide = self.wide_resolve.provinces(&self.index);
                    self.research
                        .plan(&t, &self.port, &mut self.engine, &self.index, &wide)
                        .await
                        .map_err(|e| e.to_string())?;
                }
                let mut provinces = self.rings.opened.clone();
                provinces.extend(
                    self.index
                        .provinces
                        .iter()
                        .map(|&(p, q)| (p as i32, q as i32)),
                );
                self.holdings
                    .plan(
                        &t,
                        &self.port,
                        &mut self.engine,
                        &mut self.index,
                        &provinces,
                    )
                    .await
                    .map_err(|e| e.to_string())?;
            }
            // (a keeper without a play role has no other place for it)
            self.pass_on_wanted();
            phase(&mut rep, "land", 0);
        }
        // Play (W4-C).
        let play_on = self.play_on();
        // The CU-meter test of a failed version reads the feed's meta,
        // which the play index pulls (W6T-2).
        self.engine.expect_tx_meta = play_on;
        if let Some(season) = self.season.clone() {
            if play_on {
                let cfg_eff;
                let cfg = if self.unsupported_roles.is_empty() {
                    &self.cfg
                } else {
                    let mut c = self.cfg.clone();
                    c.roles
                        .retain(|r| !self.unsupported_roles.contains(r.as_str()));
                    cfg_eff = c;
                    &cfg_eff
                };
                let t = Tick {
                    slot,
                    now,
                    season: &season,
                    clock: SeasonClock::from_season(&season),
                    addrs: &self.addrs,
                    cfg,
                };
                let mut provinces = self.rings.opened.clone();
                provinces.extend(
                    self.index
                        .provinces
                        .iter()
                        .map(|&(p, q)| (p as i32, q as i32)),
                );
                let opened: BTreeSet<(i16, i16)> = provinces
                    .iter()
                    .map(|&(p, q)| (p as i16, q as i16))
                    .collect();
                let r2 = self
                    .play
                    .plan_rest(
                        &t,
                        &self.port,
                        &mut self.engine,
                        &self.beacon.anchors,
                        &mut self.seeds,
                        self.journal.as_ref(),
                        &provinces.into_iter().collect::<Vec<_>>(),
                    )
                    .await;
                // MC (CQ2-D): settles, folds and the season-end flush, on
                // the Provinces the play duty just read.
                let r3 = if r2.is_ok() {
                    self.play
                        .conquest
                        .plan(
                            &t,
                            &self.port,
                            &mut self.engine,
                            &self.index.citizens,
                            &opened,
                        )
                        .await
                } else {
                    Ok(())
                };
                // P13: the rim → wide expeditions, their Reveals apart ([`Self::marches`])
                #[cfg(feature = "playable-lane")]
                let r4 = if r2.is_ok() {
                    self.expeditions
                        .plan(
                            &t,
                            &self.port,
                            &mut self.engine,
                            &self.play,
                            &mut self.seeds,
                            &self.beacon.anchors,
                        )
                        .await
                } else {
                    Ok(())
                };
                #[cfg(not(feature = "playable-lane"))]
                let r4: fclient::ports::PortResult<()> = Ok(());
                self.play.guard_reveals(&t, &mut self.engine);
                let blocking = self.play.blocking(&t, &self.engine);
                self.shared
                    .lock()
                    .unwrap_or_else(|p| p.into_inner())
                    .blocking = blocking;
                for (sig, units, meter) in self.play.index.failed_meta.drain(..) {
                    self.engine.note_tx_meta(sig, units, meter);
                }
                self.pass_on_wanted();
                // keeper-pace: the seeds this pass's duties waited for are
                // posted first.
                self.beacon.seeds_waited = self.seeds.still_waited(&self.beacon.anchors);
                r2.map_err(|e| e.to_string())?;
                r3.map_err(|e| e.to_string())?;
                r4.map_err(|e| e.to_string())?;
                for (s0, d) in std::mem::take(&mut self.play.conquest.alerts) {
                    self.alert(s0, "horn-rate", d);
                }
            }
        }
        // loud-keeper: the provinces were just read: say where they stand
        // before a send pass that may last minutes.
        self.beat(false);
        phase(&mut rep, "play", 0);
        self.marches_between(slot, now, &mut r).await?;
        phase(&mut rep, "reveals2", 0);
        // keeper-marches: a turn that ends meanwhile does not wait for the
        // rest: the next pass begins with its anchors.
        let send_for = self.turn_left().map_or(SEND_FOR, |t| t.min(SEND_FOR));
        // Send the next versions.
        let mut watch = |e: &Engine, p: &crate::pools::Payers<K>| {
            self.health.beat_from(false, e, p, None);
        };
        let began = crate::clock::now();
        // (no anchors: this pass has planned its reveals, and the next one
        // may come to its own only after their window)
        let goes = |w: &engine::WriteSpec| {
            !ANCHOR_KINDS.contains(&w.kind) && (w.class == Class::W || began.elapsed() < send_for)
        };
        self.engine
            .send_some(
                &self.port,
                &mut self.payers,
                self.journal.as_ref(),
                slot,
                &mut r,
                None,
                goes,
                Some(&mut watch),
            )
            .await;
        if rep.chain_at_send.is_none() && r.sent > 0 {
            rep.chain_at_send = self.engine.last_send_chain_slot;
        }
        phase(&mut rep, "send", 0);
        // The contested follow-up (keep-capture-progress): a contested
        // province's gather landed in this send → its resolve now, not a
        // tick later (and so on, bounded).
        if play_on {
            let rounds = self.contested_followup(&mut r).await?;
            if rounds > 0 {
                phase(&mut rep, "contested", rounds);
            }
        }
        // Housekeeping after the send (W6T-2): closes (class N) and claims
        // plan once the latency-critical versions of this slot are out, and
        // go out in a second send.
        if play_on {
            if let Some(season) = self.season.clone() {
                let mut cfg_eff = self.cfg.clone();
                cfg_eff
                    .roles
                    .retain(|r| !self.unsupported_roles.contains(r.as_str()));
                let t = Tick {
                    slot,
                    now,
                    season: &season,
                    clock: SeasonClock::from_season(&season),
                    addrs: &self.addrs,
                    cfg: &cfg_eff,
                };
                let before = self.play.closes_reads;
                self.play
                    .housekeeping(&t, &self.port, &mut self.engine, &self.beacon.anchors)
                    .await
                    .map_err(|e| e.to_string())?;
                self.play
                    .conquest
                    .housekeeping(&t, &self.port, &mut self.engine)
                    .await
                    .map_err(|e| e.to_string())?;
                let reads = self.play.closes_reads - before;
                phase(&mut rep, "closes", reads);
                let sent = r.sent;
                self.engine
                    .send_some(
                        &self.port,
                        &mut self.payers,
                        self.journal.as_ref(),
                        slot,
                        &mut r,
                        None,
                        goes,
                        None,
                    )
                    .await;
                if rep.chain_at_send.is_none() && r.sent > sent {
                    rep.chain_at_send = self.engine.last_send_chain_slot;
                }
                phase(&mut rep, "send2", 0);
            }
        }
        if let Some(season) = self.season.clone() {
            self.look_behind(&season, now).await;
            phase(&mut rep, "behind", 0);
        }
        rep.sent = r.sent;
        let day = bell.map_or(0, |b| b / abi::BELLS_PER_DAY);
        let fees_now: u64 = self.engine.stats.values().map(|s| s.fees_charged).sum();
        self.spend_by_day.insert(day, fees_now);
        self.note_step(slot, &r);
        rep.outcomes = r.outcomes;
        rep.contested = r.contested;
        self.beat(false);
        self.publish(slot, now, bell);
        Ok(rep)
    }

    /// keeper-marches: a part of what a new process has still to find of the
    /// old turns ([`BeaconDuty::look_behind`]), at the end of a pass on a
    /// public node, unless a march waits or the turn is about to end.
    async fn look_behind(&mut self, season: &Season, now: i64) {
        let soon = |left: std::time::Duration| left < BEHIND_FOR;
        if self.to_reveal() > 0 || self.turn_left().is_some_and(soon) {
            return;
        }
        let slot = self.last_slot.unwrap_or(0);
        let t = Tick {
            slot,
            now: self.health.now().unwrap_or(now),
            season,
            clock: SeasonClock::from_season(season),
            addrs: &self.addrs,
            cfg: &self.cfg,
        };
        let looked = self
            .beacon
            .look_behind(&t, &self.port, &mut self.engine, self.journal.as_ref())
            .await;
        if let Err(e) = looked {
            self.alert(slot, "float-scan", format!("read failed, retried: {e}"));
        }
    }

    /// keeper-skip-fix: anchors provinces wait for that no one posted go to
    /// the beacon duty's backfill (next tick). keeper-marches: those of the
    /// wide land, too: where no other province of the region lagged as far
    /// behind, nobody asked for them, and the scan of a new process does not
    /// look so far back ([`beacon::BeaconDuty::plan_ended`]).
    fn pass_on_wanted(&mut self) {
        #[allow(unused_mut)]
        let mut wanted = std::mem::take(&mut self.play.anchor_wanted);
        #[cfg(feature = "playable-lane")]
        {
            wanted.append(&mut self.wide_resolve.anchor_wanted);
            wanted.append(&mut self.expeditions.anchor_wanted);
        }
        for (b, r) in wanted {
            self.beacon.want(b, r);
        }
    }

    /// Whether the play duties work in this pass.
    fn play_on(&self) -> bool {
        self.engine.feed_writes_allowed()
            && PLAY_ROLES.iter().any(|r| self.cfg.has_role(r))
            && !PLAY_ROLES
                .iter()
                .all(|r| self.unsupported_roles.contains(r))
    }

    /// How many marches wait for the anchor of each turn, or for their Reveal.
    fn waiting(&self) -> BTreeMap<u32, usize> {
        #[allow(unused_mut)]
        let mut n = self.play.waiting();
        #[cfg(feature = "playable-lane")]
        for bell in self.expeditions.waiting() {
            *n.entry(bell).or_default() += 1;
        }
        n
    }

    /// keeper-pace: plans and sends the anchors that waited for the feed, and
    /// looks until they have landed. Returns whether others only wait until the
    /// marches of these are revealed.
    async fn late_anchors(&mut self, t: &mut Tick<'_>, r: &mut crate::engine::StepReport) -> bool {
        #[cfg(feature = "playable-lane")]
        if t.polled() {
            let index = &self.play.index;
            if let Err(e) = self.expeditions.read_new(t, &self.port, index).await {
                // (how many windows would open is not known)
                let why = format!("read failed, retried: {e}");
                self.alert(t.slot, "anchors-late", why);
                return false;
            }
        }
        self.beacon.marches = self.waiting();
        let planned = self
            .beacon
            .plan_late(
                t,
                &self.port,
                &self.drand,
                &mut self.rounds,
                &mut self.engine,
            )
            .await;
        // (a failed read ends this pass's anchors, not its reveals)
        if let Err(e) = &planned {
            let why = format!("read failed, retried: {e}");
            self.alert(t.slot, "anchors-late", why);
        }
        // One that landed after the last look: its window is running. Its
        // marches first, then new anchors.
        let running = std::mem::take(&mut self.beacon.found) > 0;
        if running && t.polled() {
            self.play.new_anchors();
        }
        if planned.is_ok() && !running {
            self.post_anchors(t, r, ..).await;
        }
        // (none landed: the node takes nothing now)
        let landed = std::mem::take(&mut self.beacon.found) > 0;
        let left = || !self.engine.send_candidates(Some(&ANCHOR_KINDS)).is_empty();
        planned.is_ok() && ((running || landed) && left() || (landed && self.beacon.more))
    }

    /// Sends the anchors of `turns` that wait, and looks until they have
    /// landed. keeper-marches: on a public node one that got lost on its
    /// way goes out once more. Everything of its turn waits for it, and the
    /// next pass came to it three to four minutes later. Marches whose windows
    /// these have opened do not wait until all are sent ([`OPENS_FOR`]).
    async fn post_anchors(
        &mut self,
        t: &mut Tick<'_>,
        r: &mut crate::engine::StepReport,
        turns: impl std::ops::RangeBounds<u32>,
    ) {
        let marches = self.waiting();
        let opened: std::sync::OnceLock<crate::clock::Instant> = Default::default();
        // (the second time without the fallbacks, one for each region)
        for kinds in [&ANCHOR_KINDS[..], &ANCHOR_KINDS[1..]] {
            let (sent, began) = (r.sent, crate::clock::now());
            let polled = t.polled();
            let goes = |w: &engine::WriteSpec| {
                let Some(bell) = w.bell.filter(|b| turns.contains(b)) else {
                    return false;
                };
                let waits = opened.get().is_some_and(|at| at.elapsed() >= OPENS_FOR);
                if waits || began.elapsed() >= ANCHORS_FOR {
                    return false;
                }
                if polled && marches.contains_key(&bell) {
                    opened.get_or_init(crate::clock::now);
                }
                true
            };
            self.engine
                .send_some(
                    &self.port,
                    &mut self.payers,
                    self.journal.as_ref(),
                    t.slot,
                    r,
                    Some(kinds),
                    goes,
                    None,
                )
                .await;
            if r.sent == sent {
                return;
            }
            if t.polled() {
                self.play.new_anchors();
            }
            for _ in 0..LOOKS {
                tokio::time::sleep(LOOK_AFTER).await;
                // (a look that fails ends the looking, not the pass: the
                // reveals read for themselves)
                let looked = self.beacon.see_landed(t, &self.port, &mut self.engine);
                if !looked.await.unwrap_or(false) {
                    return;
                }
            }
            if !t.polled() {
                return;
            }
            self.read_clock(t).await;
        }
    }

    /// keeper-marches: whether the anchors of `bell` go out as soon as it has
    /// ended: those of all turns before it have landed, and the marches that
    /// arrive in it are known. They left `min_lead` turns before at the latest,
    /// so a feed read since then has them.
    fn opens_at_its_end(&self, season: &Season, bell: u32) -> bool {
        let left = match bell.checked_sub(season.min_lead.into()) {
            Some(b) => bell_end(season.genesis_ts, b),
            None => season.genesis_ts,
        };
        self.cfg.feed == FeedSource::Rpc
            && self.cfg.has_role("beacon")
            && !self.unsupported_roles.contains("beacon")
            && season.status >= status::SEEDED
            && bell < season.end_bell
            && self.engine.feed_writes_allowed()
            && self.beacon.next_bell == Some(bell)
            && self.feed_from.is_some_and(|at| at >= left + FEED_AFTER)
    }

    /// The time left of the running turn, if its anchors go out at its end.
    fn turn_left(&self) -> Option<std::time::Duration> {
        let (season, now) = (self.season.as_ref()?, self.health.now()?);
        let bell = bell_at(season.genesis_ts, now)?;
        let left = bell_end(season.genesis_ts, bell) - now;
        self.opens_at_its_end(season, bell)
            .then(|| std::time::Duration::from_secs(left.max(0) as u64))
    }

    /// keeper-marches: posts the anchors of `bell`, which has just ended, and
    /// reveals its marches. Returns whether none of them is left. (If another
    /// turn ends meanwhile, its anchors wait: its marches may not be known.)
    ///
    /// Everything of a turn waits for its anchors, and the program takes no
    /// order to a host whose province is not settled ten minutes after a turn.
    /// Behind the payers' care and the feed the anchors went out two or three
    /// minutes after its end, and every other turn was settled too late for
    /// that.
    async fn open_turn(
        &mut self,
        t: &mut Tick<'_>,
        r: &mut crate::engine::StepReport,
        bell: u32,
    ) -> Result<bool, String> {
        // (its round is out up to three seconds after its end, and drand
        // gives it out a moment later)
        let out = t.clock.drand.round_time(t.clock.tlock_round(bell)) + 1;
        let wait = (out - t.now).clamp(0, 5) as u64;
        tokio::time::sleep(std::time::Duration::from_secs(wait)).await;
        for _ in 0..LOOKS {
            self.read_clock(t).await;
            (self.beacon.opening, self.beacon.hold) = (0, false);
            let planned = self
                .beacon
                .plan_ended(
                    t,
                    &self.port,
                    &self.drand,
                    &mut self.rounds,
                    &mut self.engine,
                )
                .await;
            self.beacon.hold = true;
            if let Err(e) = planned {
                let why = format!("read failed, retried: {e}");
                self.alert(t.slot, "anchors", why);
                return Ok(false);
            }
            let waits = self.engine.send_candidates(Some(&ANCHOR_KINDS));
            if !waits.is_empty() || self.beacon.next_bell > Some(bell) {
                break;
            }
            tokio::time::sleep(LOOK_AFTER).await;
        }
        let mut served = true;
        for _ in 0..LOOKS {
            let sent = r.sent;
            self.post_anchors(t, r, bell..=bell).await;
            let posted = r.sent > sent;
            if self.waiting().contains_key(&bell) {
                self.play.feed_read = true; // (they are known)
                served = self.marches(t, r).await?;
            }
            // (one may have had to wait until these were revealed)
            let left = self.engine.send_candidates(Some(&ANCHOR_KINDS));
            if !posted || left.is_empty() {
                break;
            }
        }
        Ok(served)
    }

    /// keeper-marches: plans the Reveals that are due and sends them, before
    /// the land and play duties read anything. A march has the minutes of its
    /// reveal window. Behind the other duties its Reveal waited for the 60 to
    /// 100 calls they make to a public node, and one of those that failed
    /// ended the pass without it.
    ///
    /// On a public node the pass stays here until every march whose window is
    /// open stands in its place, [`MARCHES_FOR`] at most: the next pass may
    /// come to it after the window. One that got lost on its way goes out
    /// again, and those of one nation to one place go one after the other
    /// (`reveals` in `play.rs`). On a chain of its own a pass takes less than a
    /// second, and one look is enough. Returns whether none is left; `t` gets
    /// the clock's time then.
    async fn marches(
        &mut self,
        t: &mut Tick<'_>,
        r: &mut crate::engine::StepReport,
    ) -> Result<bool, String> {
        let began = crate::clock::now();
        let mut failed = vec![];
        let mut idle = 0;
        let mut served = true;
        if t.polled() && !t.cfg.has_role("beacon") {
            self.play.new_anchors(); // (another keeper posts them, at any time)
        }
        loop {
            if t.polled() {
                self.follow_reveals(t, r).await;
                if self.engine.on_its_way(&ANCHOR_KINDS) {
                    self.follow_anchors(t).await;
                }
            }
            if !self.play_on() {
                break;
            }
            let sent = r.sent;
            failed = self.plan_reveals(t).await?;
            if failed.is_empty() && !self.play.stale {
                self.health.judged_to = Some(t.now);
                self.health.undecided = self.undecided();
            }
            self.send_reveals(t.slot, r).await;
            served = self.to_reveal() == 0 && failed.is_empty();
            if !t.polled() || served || began.elapsed() >= MARCHES_FOR {
                break;
            }
            // (some wait for more than a landing: a refusal, a wallet)
            let moves = r.sent > sent || self.engine.on_its_way(&REVEAL_KINDS);
            idle = if moves { 0 } else { idle + 1 };
            if idle >= LOOKS {
                break;
            }
            self.beat(false);
            tokio::time::sleep(LOOK_AFTER).await;
            self.play.feed_read = true; // (this pass has read it)
        }
        for why in failed {
            self.alert(t.slot, "marches", format!("not planned, retried: {why}"));
        }
        Ok(served)
    }

    /// [`Self::marches`] for those known already whose turn has ended, between
    /// the parts of a pass that take minutes on a public node: one whose
    /// anchor landed after the pass had looked, one that was refused. Then the
    /// turn that has just ended ([`Self::open_turn`]), once the feed is read.
    async fn marches_between(
        &mut self,
        slot: u64,
        now: i64,
        r: &mut crate::engine::StepReport,
    ) -> Result<(), String> {
        let Some(season) = self.season.clone().filter(|_| !self.season_closed) else {
            return Ok(());
        };
        if self.rounds.pk_hash() != season.quicknet_pk_hash {
            return Ok(());
        }
        let mut cfg = self.cfg.clone();
        cfg.roles
            .retain(|r| !self.unsupported_roles.contains(r.as_str()));
        let addrs = self.addrs.clone();
        let mut t = Tick {
            slot,
            now: self.health.now().unwrap_or(now),
            season: &season,
            clock: SeasonClock::from_season(&season),
            addrs: &addrs,
            cfg: &cfg,
        };
        if !t.polled() {
            return Ok(());
        }
        if self.feed_from.is_none() {
            return self.left_open(&mut t, r).await;
        }
        self.follow_anchors(&t).await;
        let bell = t.clock.bell_at(t.now).unwrap_or(0);
        let ended = bell.checked_sub(1);
        let opens = ended.filter(|&b| self.opens_at_its_end(&season, b));
        let mut served = true;
        // (no turn from the season's end on has an anchor)
        let over = opens.unwrap_or(bell).min(season.end_bell);
        if self.waiting().keys().any(|&b| b < over) {
            served = self.known_marches(&mut t, r).await?;
        }
        if let Some(b) = opens.filter(|_| served) {
            served = self.open_turn(&mut t, r, b).await?;
        }
        if served {
            self.beacon.found = 0; // the open windows are served
        }
        Ok(())
    }

    /// [`Self::marches`] with what this process knows: the feed may not be read
    /// to its end now, or cannot be. Only Reveals go out, so the gate opens for
    /// these: whether a march is still on its way, whether its anchor is posted
    /// and what stands in its place is read from the chain. (A running keeper
    /// whose reads of the feed failed for minutes left the windows alone that
    /// it had opened itself.) A gate that was open stays open: nothing would
    /// open it again for a keeper whose roles need no feed.
    async fn known_marches(
        &mut self,
        t: &mut Tick<'_>,
        r: &mut crate::engine::StepReport,
    ) -> Result<bool, String> {
        let shut = !self.engine.feed_writes_allowed() && self.engine.feed_block().is_none();
        if shut {
            self.index.feed.caught_up();
            self.play.index.feed.caught_up();
            self.engine.set_feed_ready(true);
        }
        self.play.feed_read = true;
        self.known_only(shut);
        let served = self.marches(t, r).await;
        self.known_only(false);
        if shut {
            self.index.feed.begin_pull();
            self.play.index.feed.begin_pull();
            self.engine.set_feed_ready(false);
        }
        served
    }

    /// [`health::Health::undecided`].
    fn undecided(&self) -> Option<i64> {
        #[cfg(feature = "playable-lane")]
        let wide = self.expeditions.undecided;
        #[cfg(not(feature = "playable-lane"))]
        let wide = None;
        self.play.undecided.into_iter().chain(wide).min()
    }

    fn known_only(&mut self, stale: bool) {
        self.play.stale = stale;
        #[cfg(feature = "playable-lane")]
        {
            self.expeditions.stale = stale;
        }
    }

    /// keeper-marches: until this process has read the feed, the marches the
    /// last one left. A keeper that dies in the middle of a turn leaves windows
    /// open. It had opened them when it knew which marches wait for them, and
    /// what it knew is on this disk. So these come first, before the payers'
    /// care, the beacon's reads and what has happened since: on a public node
    /// minutes, and the marches lost half their troops. What is known is as old
    /// as between two reads of a running keeper ([`Self::known_marches`]).
    async fn left_open(
        &mut self,
        t: &mut Tick<'_>,
        r: &mut crate::engine::StepReport,
    ) -> Result<(), String> {
        let kept = self.port.feed_kept().await;
        // (a read that fails is made again in the next part)
        if kept == Cursor(0) || self.refresh_discovery(Some(kept)).await.is_err() {
            return Ok(());
        }
        // (one that the last process sent may have landed since the last look)
        self.play.new_anchors();
        self.known_marches(t, r).await.map(|_| ())
    }

    /// The marches whose window is open and that did not stand in their place
    /// when [`Self::plan_reveals`] looked.
    fn to_reveal(&self) -> usize {
        #[cfg(feature = "playable-lane")]
        let wide = self.expeditions.to_reveal;
        #[cfg(not(feature = "playable-lane"))]
        let wide = 0;
        self.play.to_reveal + wide
    }

    /// Plans the Reveals that are due. Returns the reads that failed: they are
    /// made again. An error is a journal that cannot give back what players
    /// handed over: it ends the pass, and the keeper (`main.rs`).
    async fn plan_reveals(&mut self, t: &Tick<'_>) -> Result<Vec<String>, String> {
        // Only the queued material and nudges leave the API's state (W6T-2):
        // the status, tracks and dedupe keys stay served.
        let mut shared = {
            let mut s = self.shared.lock().unwrap_or_else(|p| p.into_inner());
            Shared {
                reveals: std::mem::take(&mut s.reveals),
                nudges: std::mem::take(&mut s.nudges),
                ..Shared::default()
            }
        };
        let legacy = self
            .play
            .plan_marches(
                t,
                &self.port,
                &self.drand,
                &mut self.rounds,
                &mut self.engine,
                &self.beacon.anchors,
                &mut shared,
                self.journal.as_ref(),
            )
            .await
            .map_err(|e| e.to_string());
        {
            // Merge back: material the play duty could not take yet stays
            // queued ahead of what the API queued since.
            let mut s = self.shared.lock().unwrap_or_else(|p| p.into_inner());
            let newer_reveals = std::mem::replace(&mut s.reveals, shared.reveals);
            let newer_nudges = std::mem::replace(&mut s.nudges, shared.nudges);
            s.reveals.extend(newer_reveals);
            s.nudges.extend(newer_nudges);
            s.tracks.extend(shared.tracks);
            // fix-gw-highs: the admission the play duty published on this
            // tick's copy (the API's zero-RPC checks).
            if shared.admission.is_some() {
                s.admission = shared.admission;
            }
        }
        if let Err(why) = &legacy {
            if why.contains(play::FATAL_JOURNAL_MARKER) {
                return Err(why.clone());
            }
        }
        // (what the play duty just learned of the feed may stop all writes)
        #[cfg(feature = "playable-lane")]
        let wide = if self.play_on() {
            self.expeditions
                .plan_reveals(
                    t,
                    &self.port,
                    &self.drand,
                    &mut self.rounds,
                    &mut self.engine,
                    &mut self.play,
                    &self.beacon.anchors,
                )
                .await
                .map_err(|e| e.to_string())
        } else {
            Ok(())
        };
        #[cfg(not(feature = "playable-lane"))]
        let wide = Ok(());
        self.play.guard_reveals(t, &mut self.engine);
        Ok([legacy, wide].into_iter().filter_map(Result::err).collect())
    }

    /// Sends the next version of every Reveal that needs one.
    async fn send_reveals(&mut self, slot: u64, r: &mut crate::engine::StepReport) {
        self.engine
            .send_some(
                &self.port,
                &mut self.payers,
                self.journal.as_ref(),
                slot,
                r,
                None,
                |w| w.class == Class::W,
                None,
            )
            .await;
    }

    /// The chain's time now: the pass may have begun minutes ago.
    async fn read_clock(&mut self, t: &mut Tick<'_>) {
        if let Ok(clock) = self.port.clock().await {
            (t.slot, t.now) = (clock.slot, clock.unix_timestamp);
            self.health.saw_clock(t.now);
        }
    }

    /// keeper-marches: looks for the anchors that were still on their way when
    /// the pass stopped looking for them. One that has landed has opened its
    /// turn's windows, and the marches in them ask for it again. (A pass stays
    /// with the marches of other turns for up to four minutes, and nobody looked
    /// meanwhile: with every transaction landing twelve seconds late a march was
    /// revealed five seconds before its window closed.)
    async fn follow_anchors(&mut self, t: &Tick<'_>) {
        let before = self.beacon.found;
        let looked = self.beacon.see_landed(t, &self.port, &mut self.engine);
        let _ = looked.await; // (one that fails is made again with the next)
        if self.beacon.found > before {
            self.play.new_anchors();
        }
    }

    /// The chain's time now, and what became of the Reveals sent by then.
    async fn follow_reveals(&mut self, t: &mut Tick<'_>, r: &mut crate::engine::StepReport) {
        self.read_clock(t).await;
        for kind in REVEAL_KINDS {
            if self.engine.unresolved_of_kind(kind) == 0 {
                continue;
            }
            let seen = self
                .engine
                .poll_kind(&self.port, self.journal.as_ref(), t.slot, kind)
                .await;
            let bell = t.clock.bell_at(t.now).unwrap_or(0);
            self.take_outcomes(&seen.outcomes, bell);
            merge_step(r, seen);
        }
    }

    /// The duties' reactions to the outcomes a poll reported.
    fn take_outcomes(&mut self, outcomes: &[(String, Outcome)], now_bell: u32) {
        for (k, o) in outcomes {
            // A retry window ending without a definitive chain status is
            // not a program refusal. Do not trigger duty failure handlers.
            if matches!(o, Outcome::Unresolved { .. }) {
                continue;
            }
            if let Outcome::Failed { code, .. } = o {
                self.archive.on_failed(k, *code);
            }
            if let Outcome::Landed { already_done, .. } = o {
                // (of several closes, "already done" is one cache's answer)
                if !(*already_done && self.archive.split(k)) {
                    self.archive.on_landed(k, &mut self.beacon.anchors);
                }
                self.fold.on_landed(k);
            }
            if k.starts_with("ticket:") {
                self.tickets.on_outcome(k, o);
            }
            #[cfg(feature = "playable-lane")]
            if k.starts_with("wide-") {
                self.wide_tickets.on_outcome(k, o);
            }
            #[cfg(feature = "playable-lane")]
            if expeditions::is_key(k) {
                self.expeditions.on_outcome(k, o);
            }
            #[cfg(feature = "playable-lane")]
            if wideresolve::is_key(k) {
                self.wide_resolve.on_outcome(k, o);
            }
            #[cfg(feature = "playable-lane")]
            if territory::is_key(k) {
                self.territory.on_outcome(k, o);
            }
            #[cfg(feature = "playable-lane")]
            if research::is_key(k) {
                self.research.on_outcome(k, o);
            }
            self.play
                .conquest
                .on_outcome(k, o, now_bell, self.journal.as_ref());
            let tracks = self.play.on_outcome(k, o);
            if !tracks.is_empty() {
                let mut s = self.shared.lock().unwrap_or_else(|p| p.into_inner());
                for (id, v) in tracks {
                    s.tracks.insert(id, v);
                }
            }
        }
    }

    /// The tick's **contested follow-up** (keep-capture-progress; MC §8.2
    /// "Contested bells" and criterion 3's close → resolve latency). The
    /// tick plans one write per province, and a contested bell needs two
    /// in order (GatherClash, then ResolveFromInputs), so a contested
    /// province moved one bell per two ticks: in devnet-page-war's P9 (≈ 80
    /// provinces at the RPC pace, ≈ 42 s a tick, a ×40 clock) its keep
    /// went 1 → 9 of 72 in 48 bells. After the tick's send, while a
    /// contested province has a write in flight or a bell ready, this
    /// polls, and plans and sends only the contested provinces' next
    /// gather or resolve
    /// ([`PlayDuty::contested_round`]), at most
    /// [`CONTESTED_FOLLOWUP_ROUNDS`] rounds within
    /// [`CONTESTED_FOLLOWUP_BUDGET`]. Nothing else is planned or sent here;
    /// outcomes go to the duties as the tick's own poll's do. Returns the
    /// rounds that planned or sent something.
    async fn contested_followup(
        &mut self,
        r: &mut crate::engine::StepReport,
    ) -> Result<u64, String> {
        let Some(season) = self.season.clone() else {
            return Ok(0);
        };
        let sclock = SeasonClock::from_season(&season);
        let mut cfg_eff = self.cfg.clone();
        cfg_eff
            .roles
            .retain(|x| !self.unsupported_roles.contains(x.as_str()));
        let addrs = self.addrs.clone();
        let start = std::time::Instant::now();
        let mut progress_at = start;
        let mut rounds = 0u64;
        let mut tried = 0u32;
        while tried < CONTESTED_FOLLOWUP_ROUNDS && start.elapsed() < CONTESTED_FOLLOWUP_BUDGET {
            let clock = self.port.clock().await.map_err(|e| e.to_string())?;
            let (slot, now) = (clock.slot, clock.unix_timestamp);
            self.health.saw_clock(now);
            let t = Tick {
                slot,
                now,
                season: &season,
                clock: sclock,
                addrs: &addrs,
                cfg: &cfg_eff,
            };
            if !self.play.contested_in_flight(&self.engine)
                && self.play.contested_ready(&t, &self.engine).is_empty()
            {
                break;
            }
            tried += 1;
            let polled = self
                .engine
                .poll(&self.port, self.journal.as_ref(), slot)
                .await;
            let landed = polled.outcomes.len();
            self.take_outcomes(&polled.outcomes, sclock.bell_at(now).unwrap_or(0));
            merge_step(r, polled);
            let planned = self
                .play
                .contested_round(
                    &t,
                    &self.port,
                    &mut self.engine,
                    &self.beacon.anchors,
                    &mut self.seeds,
                )
                .await
                .map_err(|e| e.to_string())?;
            let mut s = crate::engine::StepReport::default();
            self.engine
                .send_kinds(
                    &self.port,
                    &mut self.payers,
                    self.journal.as_ref(),
                    slot,
                    &mut s,
                    Some(&CONTESTED_KINDS),
                )
                .await;
            let sent = s.sent;
            merge_step(r, s);
            if planned > 0 || sent > 0 {
                rounds += 1;
            }
            if planned > 0 || sent > 0 || landed > 0 {
                progress_at = std::time::Instant::now();
                continue;
            }
            // Nothing landed, nothing to plan: a write still in flight
            // gets a short wait (the chain's next slot), then the next
            // tick takes over.
            if !self.play.contested_in_flight(&self.engine)
                || progress_at.elapsed() >= CONTESTED_FOLLOWUP_IDLE
            {
                break;
            }
            tokio::time::sleep(CONTESTED_FOLLOWUP_WAIT).await;
        }
        Ok(rounds)
    }

    /// Alerts and duty reactions for what a step reported: dead and
    /// failed writes, contested bells, retry-ladder rungs.
    fn note_step(&mut self, slot: u64, r: &crate::engine::StepReport) {
        for event in &r.cancelled_landed {
            self.alert(
                slot,
                "cancelled-late-landed",
                format!(
                    "{}: signature {} landed in slot {} after {:?} cancellation; reconcile chain state before re-planning",
                    event.key, event.sig, event.slot, event.reason
                ),
            );
        }
        for (k, o) in &r.outcomes {
            match o {
                Outcome::Dead { code, reason } => {
                    let land_role =
                        role_of_key(k).filter(|_| *code == Some(abi::err::NOT_IMPLEMENTED));
                    if let Some(role) = land_role {
                        if self.unsupported_roles.insert(role) {
                            self.alert(
                                slot,
                                "not-implemented",
                                format!("{k}: {reason}; role `{role}` off (the program lacks it)"),
                            );
                        }
                    } else if self.rings.on_dead(k, *code) || self.archive.on_dead(k, *code) {
                        self.alert(
                            slot,
                            "not-implemented",
                            format!("{k}: {reason}; the program lacks this instruction"),
                        );
                    } else {
                        self.alert(slot, "dead", format!("{k}: {reason}"));
                    }
                }
                Outcome::Landed { .. } => {}
                Outcome::Unresolved { .. } => {}
                Outcome::Failed { code, err, .. } => {
                    // Expected refusals of a re-planned write: an anchor or
                    // seed not there yet, a fold part of an older bell, a
                    // ticket whose preference moved (another settler won).
                    let expected = [
                        abi::err::NO_ANCHOR,
                        abi::err::SEED_NOT_READY,
                        abi::err::FOLD_STALE,
                        abi::err::TICKET_STATE,
                        // Play (W4-C): a skip that meets a contested bell
                        // (gathered and resolved instead), a slot index
                        // another Reveal took, a quota refusal (settled
                        // bounced), a settlement or gather a little early.
                        abi::err::NOT_QUIET,
                        abi::err::SLOT_MOVED,
                        abi::err::QUOTA_REFUSED,
                        abi::err::TOO_EARLY,
                        abi::err::DEPARTURE_UNSETTLED,
                        // MC (CQ2-D): a FoldMarch planned on a member read
                        // a little before its resolve landed (lag waits).
                        abi::err::FOLD_TOO_EARLY,
                    ];
                    if !code.is_some_and(|c| expected.contains(&c)) {
                        self.alert(slot, "failed", format!("{k}: {code:?} {err}"));
                    }
                }
            }
        }
        for (b, rg, k) in &r.contested {
            self.beacon.on_contested(*b);
            self.alert(
                slot,
                "contested",
                format!("{k} (bell {b:?}, region {rg:?})"),
            );
        }
        for (k, cu, heap) in &r.ladder {
            self.alert(slot, "retry-ladder", format!("{k}: cu {cu}, heap {heap:?}"));
        }
    }

    /// fix-keeper-care: the rent-exempt minimum of a data-less account at
    /// the cluster's last read rent (0, fee only, until a rent is read), plus
    /// keeper-send-spare's `send_spare_lamports` (default 0).
    fn payer_reserve_now(&self) -> u64 {
        self.rent
            .last()
            .and_then(|r| r.sysvar.minimum_balance(0))
            .unwrap_or(0)
            .saturating_add(self.cfg.send_spare_lamports)
    }

    /// What the engine's payers must hold: the reserve every write keeps
    /// back and the rent its own accounts cost (keeper-reserve).
    fn set_reserve(&mut self) {
        self.engine.payer_reserve = self.payer_reserve_now();
        self.engine.rent = self.rent.last().map(|r| r.sysvar);
    }

    /// keeper-reserve: the money `keeper.toml` parks ([`pools::parked_words`]).
    fn parked_words(&self) -> Vec<String> {
        self.rent.last().map_or(vec![], |r| {
            pools::parked_words(&self.cfg, &self.engine.budgets, &r)
        })
    }

    /// Top-ups and sweeps as class N transfers signed by their source.
    fn plan_care(&mut self, slot: u64) -> usize {
        care::plan_care(&self.payers, &mut self.engine, slot)
    }

    /// The status JSON (`GET /v1/status`).
    pub fn status_json(&self, slot: u64, now: i64, bell: Option<u32>) -> Value {
        let kinds: BTreeMap<String, Value> = self
            .engine
            .stats
            .iter()
            .map(|(k, s)| {
                (
                    k.clone(),
                    json!({
                        "writes": s.writes, "versions": s.versions, "landed": s.landed, "failed": s.failed,
                        "dead": s.dead, "fees_charged": s.fees_charged,
                        "refused": s.refused, "suppressed": s.suppressed,
                        "latency_slots_p50": quantile(&s.latency_slots, 0.5),
                        "latency_slots_p99": quantile(&s.latency_slots, 0.99),
                    }),
                )
            })
            .collect();
        let pool_sum = |ks: Vec<Address>| ks.iter().map(|k| self.payers.balance(k)).sum::<u64>();
        let mut status = json!({
            "slot": slot, "now": now, "bell": bell,
            "season": self.season.as_ref().map(|s| json!({
                "id": s.h.season_id, "status": s.effective_status(now), "genesis_ts": s.genesis_ts,
                "genesis_round": s.genesis_round,
            })),
            "duties": {
                "next_bell": self.beacon.next_bell,
                "anchor_backfill": {
                    "wanted": self.beacon.wanted.iter().map(|(r, b)| json!([b, r])).collect::<Vec<_>>(),
                    "read": self.beacon.backfill_read,
                    "planned": self.beacon.backfill_planned,
                    "dropped": self.beacon.backfill_dropped,
                },
                "anchors_known": self.beacon.anchors.len(),
                "anchors_late": self.beacon.late.len(),
                "caches_known": self.beacon.anchors.values().filter(|a| a.cache.is_some()).count(),
                "contested_bells": self.beacon.contested_bells.iter().collect::<Vec<_>>(),
                "anchor_latency_slots_p99": quantile(&self.beacon.anchor_latency, 0.99),
                "seed_latency_slots_p99": quantile(&self.beacon.seed_latency, 0.99),
                "rent": self.rent.status(slot),
                "provinces_opened": self.rings.opened.len(),
                "rings_complete": self.rings.complete.iter().collect::<Vec<_>>(),
                "ring_waiting": self.rings.waiting.as_ref().map(|w| format!("{w:?}")),
                "extend_waiting": self.rings.extend_waiting.as_ref().map(|w| format!("{w:?}")),
                "rings_unsupported": self.rings.unsupported,
                "rim_present": self.rings.rim_present,
                "provinces_demand": json!({
                    "settled": self.rings.demand.settled,
                    "wanted": self.rings.demand.wanted,
                    "planned": self.rings.demand.planned.len(),
                    "opened": self.rings.demand.opened,
                    "waiting": self.rings.demand.waiting,
                    "last_scan_slot": self.rings.demand.last_scan,
                }),
                "wide_rings": self.rings.wide.rings.iter().map(|(r, x)| json!({"ring": r, "requested": x.0, "seeded": x.1, "plan_present": x.2, "plan": x.3})).collect::<Vec<_>>(),
                "wide_rings_done": self.rings.wide.done,
                "wide_rings_waiting": self.rings.wide.waiting,
                "wide_rings_unsupported": self.rings.wide.unsupported,
                "wide_tickets": self.wide_tickets_status(),
                "expeditions": self.expeditions_status(),
                "wide_resolve": self.wide_resolve_status(),
                "territory": self.territory_status(),
                "folded_bells": self.fold.folded.len(),
                "tickets_open": self.index.tickets.len(),
                "tickets_settled": self.tickets.settled.len(),
                "tickets_expired": self.tickets.expired,
                "ticket_winner_latency_slots_p99": quantile(&self.tickets.winner_latency(), 0.99),
                "explores_sent": self.explore.sent.len(),
                "releases_sent": self.holdings.releases.len(),
                "sweeps_sent": self.holdings.sweeps.len(),
                "disbands_sent": self.holdings.disbands.len(),
                "land_unsupported": self.unsupported_roles.iter().collect::<Vec<_>>(),
                "archive_unsupported": self.archive.unsupported,
                "archived_bells": self.archive.archived_bells,
            },
            "discovery": {
                "automatic_writes": self.engine.feed_writes_allowed(),
                "blocker": self.engine.feed_block().map(crate::feedguard::FeedBlock::status),
                "land_cursor": self.index.cursor.0, "play_cursor": self.play.index.cursor.0,
                "land": self.index.feed.status(), "play": self.play.index.feed.status(),
            },
            "pending": self.engine.pending_len(),
            "status_reads": {
                "errors": self.engine.status_read_errors.0,
                "errors_in_a_row": self.engine.status_read_errors.1,
                "last_error": self.engine.status_read_errors.2,
                // keeper-stall-investigate: versions settled as never landed
                // (unknown status, chain past their blockhash validity).
                "never_landed": self.engine.never_landed,
                // keeper-stall2: statuses answered by the feed (total) and
                // feed statuses waiting for their write's next poll.
                "from_feed": self.engine.feed_statuses_used,
                "feed_known": self.engine.feed_known_len(),
            },
            // fix-keeper-care: care beside long reads, and sends skipped
            // for want of a payer that can pay.
            "care": {
                "unresolved": self.engine.unresolved_of_kind(PAYER_CARE_KIND),
                "side_steps": self.care_side.steps,
                "side_passes": self.care_side.passes,
                "side_sent": self.care_side.sent,
                "side_last_error": self.care_side.last_error,
                "payer_reserve": self.engine.payer_reserve,
                "unfunded_skips": self.engine.unfunded_skips,
                "march_borrowed": self.engine.march_borrowed,
            },
            // loud-keeper: the money and the pace in one place each.
            "funding": self.health.funding.as_ref().map(health::Funding::json),
            "settling": self.health.settling.as_ref().map(health::settling_json),
            "stuck": self.health.stuck_json(),
            "lost": self.health.lost.json(),
            "refusals": self.refusals_status(slot),
            "kinds": kinds,
            "pools": {
                "reveal": {"n": self.payers.reveal.keys.len(), "effective_n": self.payers.effective_n(Class::W),
                           "floor": self.payers.reveal.floor, "lamports": pool_sum(self.payers.reveal.addresses())},
                "delay": {"n": self.payers.delay.keys.len(), "effective_n": self.payers.effective_n(Class::D),
                          "floor": self.payers.delay.floor, "lamports": pool_sum(self.payers.delay.addresses())},
                "funders": {"n": self.payers.funders.keys.len(),
                            "lamports": self.payers.funders.keys.iter().map(|k| self.payers.balance(&solana_signer::Signer::pubkey(k))).sum::<u64>()},
            },
            "params": {
                "p_tip_milli": self.engine.params.p_tip_milli, "p_start_milli": self.engine.params.p_start_milli,
                "p_def_milli": self.engine.params.p_def_milli, "p_delay_milli": self.engine.params.p_delay_milli,
            },
            "play": self.play.status(),
            "conquest": self.play.conquest.status(bell),
            "spend_by_day": self.spend_by_day,
            "alerts": self.alerts.len(),
        });
        // The read-only wide observation (feature `wide-world-experimental`):
        // counts and the blocker; never a readiness or completeness claim.
        // (world4-research-driver: the `research` role's part, only in a keeper that runs it — world 3's status is
        //  unchanged)
        #[cfg(feature = "playable-lane")]
        if self.cfg.has_role("research") {
            status["duties"]["research"] = self.research.status();
        }
        if let Some(wide) = self.wide_status() {
            status["wide"] = wide;
        }
        status
    }

    /// fix-keeper-backoff: the writes held after a deterministic refusal
    /// (`/v1/status.refusals`): how many, the longest-held keys first, and
    /// the open group breakers.
    pub fn refusals_status(&self, slot: u64) -> Value {
        let e = &self.engine;
        let mut held: Vec<(&String, &crate::engine::Refusal)> = e
            .refusals()
            .iter()
            .filter(|(_, r)| e.refusal_held(r, slot))
            .collect();
        held.sort_by_key(|(k, r)| (std::cmp::Reverse(r.count), (*k).clone()));
        let entry = |k: &String, r: &crate::engine::Refusal| {
            json!({
                "key": k, "kind": r.kind, "code": r.code,
                "error": r.code.and_then(abi::error_name), "detail": r.err,
                "count": r.count, "first_slot": r.first_slot, "last_slot": r.last_slot,
                "held_until_slot": r.until_slot, "held_until_pass": r.until_pass,
                "suppressed": r.suppressed,
            })
        };
        let groups: Vec<Value> = e
            .refusal_groups()
            .iter()
            .filter(|(_, g)| e.group_open(g))
            .map(|((kind, code), g)| {
                json!({
                    "kind": kind, "code": code, "error": code.and_then(abi::error_name),
                    "keys": g.keys.len(), "probes_failed": g.probes_failed,
                    "next_probe_slot": g.next_probe_slot, "next_probe_pass": g.next_probe_pass,
                    "probing": g.probing,
                })
            })
            .collect();
        json!({
            "pass": e.pass(),
            "held": held.len(),
            "tracked": e.refusals().len(),
            "refused_total": e.stats.values().map(|s| s.refused).sum::<u64>(),
            "suppressed_total": e.stats.values().map(|s| s.suppressed).sum::<u64>(),
            "resets_total": e.refusal_resets,
            "groups_open": groups,
            "keys": held.iter().take(crate::engine::REFUSAL_STATUS_KEYS).map(|(k, r)| entry(k, r)).collect::<Vec<_>>(),
            "params": {
                "max_slots": e.params.refusal_max_slots, "max_passes": e.params.refusal_max_passes,
                "group_min": e.params.refusal_group_min,
            },
        })
    }

    /// The `wide` status entry: the observer's status, or the explicit
    /// "disabled" shape; `None` in a build without the feature.
    #[cfg(feature = "wide-world-experimental")]
    fn wide_status(&self) -> Option<Value> {
        Some(match &self.wide_observer {
            Some(o) => {
                let mut v = o.status();
                v["review"] = match &self.wide_review {
                    Some(r) => r.status(),
                    None => json!({"mode": "disabled", "automatic_writes": false}),
                };
                v["snapshot_mode"] = json!(self.wide_snapshot.label());
                v["follow"] = match &self.wide_follow {
                    Some(f) => f.status(),
                    None => {
                        json!({"mode": "disabled", "automatic_writes": false, "source_complete": false})
                    }
                };
                v
            }
            None => {
                json!({"mode": "disabled", "automatic_writes": false, "source_complete": false})
            }
        })
    }

    #[cfg(not(feature = "wide-world-experimental"))]
    fn wide_status(&self) -> Option<Value> {
        None
    }

    /// Prometheus text (`GET /metrics`).
    pub fn metrics_text(&self, slot: u64, bell: Option<u32>) -> String {
        let mut m = String::new();
        let mut line = |k: &str, v: String| {
            m.push_str(k);
            m.push(' ');
            m.push_str(&v);
            m.push('\n');
        };
        line("frontier_keeper_slot", slot.to_string());
        line(
            "frontier_keeper_bell",
            bell.map_or("-1".into(), |b| b.to_string()),
        );
        for (k, s) in &self.engine.stats {
            line(
                &format!("frontier_keeper_writes_total{{kind=\"{k}\"}}"),
                s.writes.to_string(),
            );
            line(
                &format!("frontier_keeper_versions_total{{kind=\"{k}\"}}"),
                s.versions.to_string(),
            );
            line(
                &format!("frontier_keeper_landed_total{{kind=\"{k}\"}}"),
                s.landed.to_string(),
            );
            line(
                &format!("frontier_keeper_failed_total{{kind=\"{k}\"}}"),
                s.failed.to_string(),
            );
            line(
                &format!("frontier_keeper_fees_lamports_total{{kind=\"{k}\"}}"),
                s.fees_charged.to_string(),
            );
            line(
                &format!("frontier_keeper_refused_total{{kind=\"{k}\"}}"),
                s.refused.to_string(),
            );
            line(
                &format!("frontier_keeper_refusal_suppressed_total{{kind=\"{k}\"}}"),
                s.suppressed.to_string(),
            );
            if let Some(p) = quantile(&s.latency_slots, 0.99) {
                line(
                    &format!("frontier_keeper_latency_slots{{kind=\"{k}\",q=\"0.99\"}}"),
                    p.to_string(),
                );
            }
        }
        for (pool, class) in [("reveal", Class::W), ("delay", Class::D)] {
            line(
                &format!("frontier_keeper_pool_effective_n{{pool=\"{pool}\"}}"),
                self.payers.effective_n(class).to_string(),
            );
        }
        if let Some(f) = &self.health.funding {
            let m = &f.money;
            for (pool, p) in [
                ("reveal", &m.reveal),
                ("delay", &m.delay),
                ("funders", &m.funders),
            ] {
                line(
                    &format!("frontier_keeper_pool_lamports{{pool=\"{pool}\"}}"),
                    p.lamports.to_string(),
                );
            }
            line(
                "frontier_keeper_unpaid_writes",
                f.unpaid_total().to_string(),
            );
            line(
                "frontier_keeper_money_days_left",
                format!("{:.2}", f.days_left),
            );
            line("frontier_keeper_money_level", (f.level as u8).to_string());
        }
        if let Some(s) = &self.health.settling {
            line("frontier_keeper_turns_behind", s.lag().to_string());
            line("frontier_keeper_provinces_late", s.late.to_string());
        }
        let stuck = self.health.stuck_json()["secs"].as_u64().unwrap_or(0);
        line("frontier_keeper_stuck_seconds", stuck.to_string());
        let lost = self.health.lost;
        for (kind, n) in [
            ("ordinary", lost.ordinary),
            ("wide", lost.wide),
            ("refused", lost.refused),
        ] {
            let name = format!("frontier_keeper_marches_lost{{kind=\"{kind}\"}}");
            line(&name, n.to_string());
        }
        line(
            "frontier_keeper_contested_bells",
            self.beacon.contested_bells.len().to_string(),
        );
        if let Some(p) = quantile(&self.beacon.anchor_latency, 0.99) {
            line(
                "frontier_keeper_anchor_latency_slots{q=\"0.99\"}",
                p.to_string(),
            );
        }
        if let Some(p) = quantile(&self.beacon.seed_latency, 0.99) {
            line(
                "frontier_keeper_seed_latency_slots{q=\"0.99\"}",
                p.to_string(),
            );
        }
        line(
            "frontier_keeper_refusals_held",
            self.engine
                .refusals()
                .values()
                .filter(|r| self.engine.refusal_held(r, slot))
                .count()
                .to_string(),
        );
        line(
            "frontier_keeper_alerts_total",
            self.alerts.len().to_string(),
        );
        line(
            "frontier_keeper_rounds_bad_total",
            self.rounds.bad.to_string(),
        );
        line(
            "frontier_keeper_discovery_blocked",
            u8::from(self.engine.feed_block().is_some()).to_string(),
        );
        line(
            "frontier_keeper_game_writes_paused",
            u8::from(!self.engine.feed_writes_allowed()).to_string(),
        );
        let ps = &self.play.stats;
        for (k, v) in [
            ("seals_opened", ps.opened),
            ("bad_seals", ps.bad_seals),
            ("reveals_sent", ps.reveals_sent),
            ("reveals_landed", ps.reveals_landed),
            ("reveals_refused", ps.reveals_refused),
            ("reveals_missed", ps.reveals_missed),
            ("slot_moved", ps.slot_moved),
            ("skipped_bells", ps.skipped_bells),
        ] {
            line(&format!("frontier_keeper_play_{k}_total"), v.to_string());
        }
        if let Some(p) = quantile(&ps.resolve_latency, 0.99) {
            line(
                "frontier_keeper_close_to_resolve_slots{q=\"0.99\"}",
                p.to_string(),
            );
        }
        self.play.conquest.metrics(&mut line);
        m
    }

    fn publish(&self, slot: u64, now: i64, bell: Option<u32>) {
        let status = self.status_json(slot, now, bell);
        let metrics = self.metrics_text(slot, bell);
        let mut s = self.shared.lock().unwrap_or_else(|p| p.into_inner());
        s.status = status;
        s.metrics = metrics;
    }
}

/// The land instruction tags W3-C sends, with their §5.5 class.
pub const W3C_TAGS: [(u8, Class); 9] = [
    (tag::OPEN_RING, Class::D),
    (tag::CONSUME_RING_SEED, Class::D),
    (tag::OPEN_PROVINCE, Class::D),
    (tag::FOLD_OCCUPANCY, Class::D),
    (tag::SETTLE_TICKET, Class::D),
    (tag::SETTLE_EXPLORE, Class::N),
    (tag::RELEASE_DORMANT, Class::N),
    (tag::DISBAND_STRANDED, Class::N),
    (tag::SWEEP_POOL_OWED, Class::N),
];

/// The play instruction tags W4-C sends, with their §5.5 class (the §21
/// return settle is SettleDeparture with `transit_slot = 0xFF`).
pub const W4C_TAGS: [(u8, Class); 10] = [
    (tag::REVEAL, Class::W),
    (tag::SETTLE_DEPARTURE, Class::D),
    (tag::GATHER_CLASH, Class::D),
    (tag::RESOLVE_FROM_INPUTS, Class::D),
    (tag::SKIP_QUIET, Class::D),
    (tag::SETTLE_TRANSIT, Class::D),
    (tag::CLAIM_DEFENCE, Class::D),
    (tag::CLOSE_CLASH_INPUTS, Class::N),
    (tag::CLOSE_ARRIVAL_DAY, Class::N),
    (tag::CLOSE_ARRIVAL_SLOT, Class::N),
];

/// The keeper-write instruction tags this unit sends (budget coverage test).
pub const W2F_TAGS: [u8; 9] = [
    tag::CONSUME_GENESIS_SEED,
    tag::POST_ANCHOR,
    tag::POST_ANCHOR_MULTI,
    tag::POST_SEED,
    tag::POST_BEACON,
    tag::OPEN_RING,
    tag::OPEN_PROVINCE,
    tag::ARCHIVE_ANCHORS,
    tag::CLOSE_SEED_CACHE,
];

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engine::WriteSpec;

    #[test]
    fn locally_cancelled_landing_creates_distinct_alert() {
        let cfg = KeeperConfig::new(
            Address::new_from_array([0x5f; 32]),
            7,
            Address::new_from_array([0xbe; 32]),
        );
        let journal = Journal::open(std::path::Path::new(":memory:")).unwrap();
        let mut keeper = Keeper::new(
            cfg,
            crate::testkit::FakePort::default(),
            crate::testkit::FakeDrand::new(),
            &[1; 32],
            Some(journal),
        )
        .unwrap();
        let mut report = crate::engine::StepReport::default();
        report
            .cancelled_landed
            .push(crate::engine::CancelledLanding {
                key: "seed:5:3:42".into(),
                sig: Signature::default(),
                slot: 12,
                reason: crate::engine::CancelReason::SupersededNonce,
            });
        keeper.note_step(13, &report);
        assert_eq!(keeper.alerts.len(), 1);
        assert_eq!(keeper.alerts[0].1, "cancelled-late-landed");
        assert!(keeper
            .journal
            .as_ref()
            .unwrap()
            .alerts("cancelled-late-landed")
            .unwrap()[0]
            .1
            .contains("SupersededNonce"));
        assert!(report.outcomes.is_empty());
    }

    fn recovery_attempt(sig: String) -> Attempt {
        Attempt {
            sig,
            write_id: None,
            tag: None,
            kind: "anchor".into(),
            object_key: "anchor:5:3".into(),
            bell: Some(5),
            region: Some(3),
            class: "D".into(),
            payer: "P".into(),
            bid_milli: 100,
            fee: 5_000,
            cu_limit: 345_000,
            heap: None,
            first_valid_slot: 10,
            sent_slot: 10,
            last_valid_block_height: None,
            landed_slot: None,
            status: "sent".into(),
            code: None,
        }
    }

    #[test]
    fn restart_rejects_invalid_journal_signature_before_status_lookup() {
        let valid = recovery_attempt(Signature::default().to_string());
        let invalid = recovery_attempt("not a signature".into());
        assert!(recovery_signatures(&[valid, invalid]).is_err());
    }

    #[test]
    fn restart_rejects_incomplete_or_excess_status_reply_before_reconciliation() {
        let attempts = [recovery_attempt(Signature::default().to_string())];
        assert!(recovery_statuses(&attempts, vec![]).is_err());
        assert!(recovery_statuses(&attempts, vec![None, None]).is_err());
        let pairs: Vec<_> = recovery_statuses(&attempts, vec![None]).unwrap().collect();
        assert_eq!(pairs.len(), 1);
        assert_eq!(pairs[0].0.sig, attempts[0].sig);
    }

    #[tokio::test]
    async fn restart_accounts_for_an_attempt_that_landed_before_adoption() {
        let program = Address::new_from_array([0x5f; 32]);
        let cfg = KeeperConfig::new(program, 7, Address::new_from_array([0xbe; 32]));
        let journal = Journal::open(std::path::Path::new(":memory:")).unwrap();
        let sig = Signature::default();
        let attempt = recovery_attempt(sig.to_string());
        journal.record_attempt(&attempt).unwrap();
        let port = crate::testkit::FakePort::default();
        port.set_clock(12, 1_000);
        port.statuses.lock().unwrap().insert(
            sig,
            Status {
                slot: 11,
                err: Some("AlreadyDone".into()),
                code: Some(52),
            },
        );
        let mut k = Keeper::new(
            cfg,
            port,
            crate::testkit::FakeDrand::new(),
            &[1; 32],
            Some(journal),
        )
        .unwrap();
        assert_eq!(k.start().await.unwrap(), 0);
        assert_eq!(k.engine.stats["anchor"].fees_charged, attempt.fee);
        assert!(k.journal.as_ref().unwrap().in_flight().unwrap().is_empty());
        // Re-reading startup cannot charge the settled journal row again.
        assert_eq!(k.start().await.unwrap(), 0);
        assert_eq!(k.engine.stats["anchor"].fees_charged, attempt.fee);
    }

    /// fix-keeper-backoff: `/v1/status.refusals` and the metrics carry the
    /// refusal hold's counters and the keeper.toml parameters; every tick
    /// is one pass.
    #[tokio::test]
    async fn status_shows_refusal_backoff() {
        let program = Address::new_from_array([0x5f; 32]);
        let mut cfg = KeeperConfig::new(program, 7, Address::new_from_array([0xbe; 32]));
        cfg.roles.clear();
        let port = crate::testkit::FakePort::default();
        port.set_clock(200, 1_000);
        let mut k =
            Keeper::new(cfg, port, crate::testkit::FakeDrand::new(), &[1; 32], None).unwrap();
        k.tick().await.unwrap();
        k.port.set_clock(201, 1_001);
        k.tick().await.unwrap();
        let st = k.status_json(201, 1_001, None);
        let r = &st["refusals"];
        assert_eq!(r["pass"], 2);
        assert_eq!(r["held"], 0);
        assert_eq!(r["suppressed_total"], 0);
        assert_eq!(r["groups_open"], json!([]));
        assert_eq!(
            r["params"],
            json!({"max_slots": 9_000, "max_passes": 64, "group_min": 4})
        );
        assert!(k
            .metrics_text(201, None)
            .contains("frontier_keeper_refusals_held 0"));
    }

    #[tokio::test]
    async fn restart_records_tag_specific_already_done_as_done_without_replaying_duty() {
        let program = Address::new_from_array([0x5f; 32]);
        let cfg = KeeperConfig::new(program, 7, Address::new_from_array([0xbe; 32]));
        let journal = Journal::open(std::path::Path::new(":memory:")).unwrap();
        let sig = Signature::from([4u8; 64]);
        let mut attempt = recovery_attempt(sig.to_string());
        attempt.write_id = Some(sig.to_string());
        attempt.tag = Some(tag::POST_ANCHOR);
        journal.record_attempt(&attempt).unwrap();
        let port = crate::testkit::FakePort::default();
        port.set_clock(12, 1_000);
        port.statuses.lock().unwrap().insert(
            sig,
            Status {
                slot: 11,
                err: Some("AlreadyDone".into()),
                code: Some(abi::err::ALREADY_DONE),
            },
        );
        let mut keeper = Keeper::new(
            cfg,
            port,
            crate::testkit::FakeDrand::new(),
            &[1; 32],
            Some(journal),
        )
        .unwrap();
        assert_eq!(keeper.start().await.unwrap(), 0);
        let recovered = keeper
            .journal
            .as_ref()
            .unwrap()
            .attempts_of("anchor:5:3")
            .unwrap();
        assert_eq!(recovered[0].status, "done");
        assert_eq!(keeper.engine.stats["anchor"].fees_charged, attempt.fee);
        assert_eq!(keeper.engine.stats["anchor"].landed, 0);
    }

    #[tokio::test]
    async fn restart_holds_unknown_signature_when_sibling_already_settled() {
        let program = Address::new_from_array([0x5f; 32]);
        let cfg = KeeperConfig::new(program, 7, Address::new_from_array([0xbe; 32]));
        let journal = Journal::open(std::path::Path::new(":memory:")).unwrap();
        let mut failed = recovery_attempt(Signature::default().to_string());
        failed.status = "failed".into();
        let sig = Signature::from([2u8; 64]);
        let mut unknown = recovery_attempt(sig.to_string());
        unknown.payer = Address::new_from_array([1; 32]).to_string();
        journal.record_attempt(&failed).unwrap();
        journal.record_attempt(&unknown).unwrap();
        let port = crate::testkit::FakePort::default();
        port.set_clock(12, 1_000);
        let mut keeper = Keeper::new(
            cfg,
            port,
            crate::testkit::FakeDrand::new(),
            &[1; 32],
            Some(journal),
        )
        .unwrap();
        assert_eq!(keeper.start().await.unwrap(), 1);
        let make_spec = |key: &str| WriteSpec {
            key: key.into(),
            kind: "anchor",
            tag: tag::POST_ANCHOR,
            class: Class::D,
            bell: Some(5),
            region: Some(3),
            build: Arc::new(|_| vec![]),
            deadline_slot: None,
            not_before_slot: 0,
            fixed_payer: None,
        };
        assert!(!keeper.engine.ensure(make_spec("anchor:5:3"), 12));
        assert!(keeper.engine.ensure(make_spec("anchor:5:4"), 12));
        keeper.port.statuses.lock().unwrap().insert(
            sig,
            Status {
                slot: 13,
                err: Some("rejected".into()),
                code: Some(8),
            },
        );
        keeper
            .engine
            .poll(&keeper.port, keeper.journal.as_ref(), 13)
            .await;
        assert!(keeper.engine.ensure(make_spec("anchor:5:3"), 14));
        assert!(keeper
            .journal
            .as_ref()
            .unwrap()
            .in_flight()
            .unwrap()
            .is_empty());
    }

    #[tokio::test]
    async fn restart_holds_even_a_single_unknown_signature_until_chain_reconciliation() {
        let program = Address::new_from_array([0x5f; 32]);
        let cfg = KeeperConfig::new(program, 7, Address::new_from_array([0xbe; 32]));
        let journal = Journal::open(std::path::Path::new(":memory:")).unwrap();
        let sig = Signature::from([3u8; 64]);
        let mut unknown = recovery_attempt(sig.to_string());
        unknown.write_id = Some(sig.to_string());
        unknown.payer = Address::new_from_array([1; 32]).to_string();
        journal.record_attempt(&unknown).unwrap();
        let port = crate::testkit::FakePort::default();
        port.set_clock(200, 1_000);
        let mut keeper = Keeper::new(
            cfg,
            port,
            crate::testkit::FakeDrand::new(),
            &[1; 32],
            Some(journal),
        )
        .unwrap();
        assert_eq!(keeper.start().await.unwrap(), 1);
        let spec = || WriteSpec {
            key: "anchor:5:3".into(),
            kind: "anchor",
            tag: tag::POST_ANCHOR,
            class: Class::D,
            bell: Some(5),
            region: Some(3),
            build: Arc::new(|_| vec![]),
            deadline_slot: None,
            not_before_slot: 0,
            fixed_payer: None,
        };
        assert!(!keeper.engine.ensure(spec(), 200));
        keeper.port.statuses.lock().unwrap().insert(
            sig,
            Status {
                slot: 201,
                err: None,
                code: None,
            },
        );
        let report = keeper
            .engine
            .poll(&keeper.port, keeper.journal.as_ref(), 202)
            .await;
        assert!(
            report.outcomes.is_empty(),
            "a recovered signature is observation only"
        );
        assert!(keeper.engine.ensure(spec(), 203));
        let attempts = keeper
            .journal
            .as_ref()
            .unwrap()
            .attempts_of("anchor:5:3")
            .unwrap();
        assert_eq!(
            attempts[0].write_id.as_deref(),
            Some(sig.to_string().as_str())
        );
        assert_eq!(attempts[0].status, "landed");
    }

    #[tokio::test]
    async fn restart_adopts_old_unknown_attempt_and_later_counts_its_fee_once() {
        let program = Address::new_from_array([0x5f; 32]);
        let cfg = KeeperConfig::new(program, 7, Address::new_from_array([0xbe; 32]));
        let journal = Journal::open(std::path::Path::new(":memory:")).unwrap();
        let sig = Signature::default();
        let mut attempt = recovery_attempt(sig.to_string());
        attempt.payer = Address::new_from_array([1; 32]).to_string();
        journal.record_attempt(&attempt).unwrap();
        let port = crate::testkit::FakePort::default();
        let late = attempt.first_valid_slot + crate::engine::EXPIRY_SLOTS + 1;
        port.set_clock(late, 1_000);
        let mut keeper = Keeper::new(
            cfg,
            port,
            crate::testkit::FakeDrand::new(),
            &[1; 32],
            Some(journal),
        )
        .unwrap();

        assert_eq!(keeper.start().await.unwrap(), 1);
        assert_eq!(
            keeper.journal.as_ref().unwrap().in_flight().unwrap().len(),
            1
        );
        assert_eq!(
            keeper.engine.stats.get("anchor").map(|s| s.fees_charged),
            None
        );
        keeper.port.statuses.lock().unwrap().insert(
            sig,
            Status {
                slot: late,
                err: None,
                code: None,
            },
        );
        keeper
            .engine
            .poll(&keeper.port, keeper.journal.as_ref(), late + 1)
            .await;
        keeper
            .engine
            .poll(&keeper.port, keeper.journal.as_ref(), late + 2)
            .await;
        assert!(keeper
            .journal
            .as_ref()
            .unwrap()
            .in_flight()
            .unwrap()
            .is_empty());
        assert_eq!(keeper.engine.stats["anchor"].fees_charged, attempt.fee);
    }

    #[tokio::test]
    async fn restart_keeps_unknown_care_and_blocks_a_new_plan_after_151_slots() {
        let program = Address::new_from_array([0x5f; 32]);
        let mut cfg = KeeperConfig::new(program, 7, Address::new_from_array([0xbe; 32]));
        cfg.roles.clear();
        let journal = Journal::open(std::path::Path::new(":memory:")).unwrap();
        let mut attempt = recovery_attempt(Signature::default().to_string());
        attempt.kind = PAYER_CARE_KIND.into();
        attempt.object_key = "care:old:transfer:1".into();
        attempt.payer = Address::new_from_array([1; 32]).to_string();
        journal.record_attempt(&attempt).unwrap();
        let port = crate::testkit::FakePort::default();
        port.set_clock(200, 1_000);
        let mut k = Keeper::new(
            cfg,
            port,
            crate::testkit::FakeDrand::new(),
            &[1; 32],
            Some(journal),
        )
        .unwrap();
        assert_eq!(k.start().await.unwrap(), 1);
        assert!(k.engine.care_unresolved());
        k.tick().await.unwrap();
        assert!(
            k.care_last.is_none(),
            "adopted unknown care prevents a new plan"
        );
        assert!(k.port.sent.lock().unwrap().is_empty());
        assert_eq!(k.journal.as_ref().unwrap().in_flight().unwrap().len(), 1);
    }

    #[tokio::test]
    async fn legacy_expired_care_requires_finalized_reconciliation() {
        let program = Address::new_from_array([0x5f; 32]);
        let mut cfg = KeeperConfig::new(program, 7, Address::new_from_array([0xbe; 32]));
        cfg.roles.clear();
        let journal = Journal::open(std::path::Path::new(":memory:")).unwrap();
        let sig = Signature::default();
        let mut attempt = recovery_attempt(sig.to_string());
        attempt.kind = PAYER_CARE_KIND.into();
        attempt.object_key = "care:old:transfer:1".into();
        attempt.status = "expired".into();
        journal.record_attempt(&attempt).unwrap();
        let port = crate::testkit::FakePort::default();
        port.set_clock(200, 1_000);
        let mut k = Keeper::new(
            cfg,
            port,
            crate::testkit::FakeDrand::new(),
            &[1; 32],
            Some(journal),
        )
        .unwrap();
        k.start().await.unwrap();
        assert!(k.care_legacy_unknown);
        k.tick().await.unwrap();
        assert!(k.care_last.is_none());
        assert!(k
            .journal
            .as_ref()
            .unwrap()
            .has_expired_attempt(PAYER_CARE_KIND)
            .unwrap());

        // A later finalized result can reconcile the old row. The next
        // balance read must include the transfer's actual landing slot.
        k.port.statuses.lock().unwrap().insert(
            sig,
            Status {
                slot: 199,
                err: None,
                code: None,
            },
        );
        k.start().await.unwrap();
        assert!(!k.care_legacy_unknown);
        assert!(!k
            .journal
            .as_ref()
            .unwrap()
            .has_expired_attempt(PAYER_CARE_KIND)
            .unwrap());
        assert_eq!(k.engine.care_settled_slot(), Some(199));
        assert_eq!(k.port.min_context_slots.lock().unwrap().last(), Some(&199));
    }

    #[tokio::test]
    async fn fkc_probe_reads_of_a_restart() {
        use std::sync::atomic::Ordering;
        for rpc in [false, true] {
            let program = Address::new_from_array([0x5f; 32]);
            let mut cfg = KeeperConfig::new(program, 7, Address::new_from_array([0xbe; 32]));
            if rpc {
                cfg.feed = crate::config::FeedSource::Rpc;
            }
            let journal = Journal::open(std::path::Path::new(":memory:")).unwrap();
            let sig = Signature::default();
            let mut attempt = recovery_attempt(sig.to_string());
            attempt.kind = PAYER_CARE_KIND.into();
            attempt.object_key = "care:old:transfer:1".into();
            journal.record_attempt(&attempt).unwrap();
            let port = crate::testkit::FakePort::default();
            port.set_clock(101, 1_000);
            port.statuses.lock().unwrap().insert(
                sig,
                Status {
                    slot: 95,
                    err: Some("insufficient funds".into()),
                    code: None,
                },
            );
            let mut k = Keeper::with_payer_keys(
                cfg,
                port,
                crate::testkit::PublicDrand,
                Some(journal),
                crate::testkit::FakeSigner::payer,
            )
            .unwrap();
            let rent = "SysvarRent111111111111111111111111111111111";
            for (n, newest) in [(1, 94), (2, 101)] {
                k.port.max_context_slot.store(newest, Ordering::SeqCst);
                let from = k.port.min_context_slots.lock().unwrap().len();
                let r = k.start().await;
                println!("PROBE rpc feed {rpc}, start {n} (the node knows slot {newest}): {r:?}");
                let calls = k.port.calls.lock().unwrap();
                let slots = k.port.min_context_slots.lock().unwrap();
                assert_eq!(calls.len(), slots.len());
                for (keys, slot) in calls.iter().zip(slots.iter()).skip(from) {
                    let what = match keys.len() {
                        1 if keys[0].to_string() == rent => "the rent".to_string(),
                        1 if keys[0] == k.addrs.season => "the season".to_string(),
                        1 => format!("{}", keys[0]),
                        n if n > 100 => format!("the balances of {n} wallets"),
                        n => format!("{n} accounts"),
                    };
                    println!("PROBE   from slot {slot}: {what}");
                }
            }
        }
    }

    #[tokio::test]
    async fn finalized_failed_care_requires_fresh_fee_balance_at_restart() {
        use std::sync::atomic::Ordering;

        let program = Address::new_from_array([0x5f; 32]);
        let cfg = KeeperConfig::new(program, 7, Address::new_from_array([0xbe; 32]));
        let journal = Journal::open(std::path::Path::new(":memory:")).unwrap();
        let sig = Signature::default();
        let mut attempt = recovery_attempt(sig.to_string());
        attempt.kind = PAYER_CARE_KIND.into();
        attempt.object_key = "care:old:transfer:1".into();
        journal.record_attempt(&attempt).unwrap();
        let port = crate::testkit::FakePort::default();
        port.set_clock(101, 1_000);
        port.max_context_slot.store(94, Ordering::SeqCst);
        port.statuses.lock().unwrap().insert(
            sig,
            Status {
                slot: 95,
                err: Some("insufficient funds".into()),
                code: None,
            },
        );
        let mut k = Keeper::new(
            cfg,
            port,
            crate::testkit::FakeDrand::new(),
            &[1; 32],
            Some(journal),
        )
        .unwrap();
        assert!(k
            .start()
            .await
            .unwrap_err()
            .contains("account context too old"));
        assert_eq!(k.engine.care_settled_slot(), Some(95));
        k.port.max_context_slot.store(101, Ordering::SeqCst);
        assert_eq!(k.start().await.unwrap(), 0);
        assert_eq!(k.port.min_context_slots.lock().unwrap().last(), Some(&95));
        assert_eq!(
            k.journal
                .as_ref()
                .unwrap()
                .latest_settled_slot(PAYER_CARE_KIND)
                .unwrap(),
            Some(95)
        );
    }

    /// W6-C (W5-B F1): payer care runs on a game-time cadence as well as a
    /// slot one, at once (after a block) when a pool is below its minimum
    /// and the last care planned top-ups, and never over pending transfers.
    #[test]
    fn payer_care_cadence_follows_game_time_and_low_pools() {
        let c = KeeperConfig::new(
            Address::new_from_array([1; 32]),
            1,
            Address::new_from_array([2; 32]),
        );
        assert_eq!((c.care_every_slots, c.care_every_game_secs), (150, 300));
        assert!(care_due(&c, None, 10, 1_000, false, false), "first tick");
        assert!(
            !care_due(&c, None, 10, 1_000, true, true),
            "never over pending care"
        );
        let last = Some((10, 1_000, 0));
        // At 100× a slot is 40 game s: 300 game s pass after 8 slots, long
        // before 150 slots (the old cadence: 10 bells).
        assert!(!care_due(&c, last, 17, 1_280, false, false));
        assert!(care_due(&c, last, 18, 1_320, false, false));
        // At 1× (0.4 game s a slot) the slot cadence comes first.
        assert!(!care_due(&c, last, 159, 1_060, false, false));
        assert!(care_due(&c, last, 160, 1_060, false, false));
        // A low pool: at once after a care that planned top-ups, but not
        // when the last care found nothing to fund.
        let topped = Some((10, 1_000, 150));
        assert!(!care_due(&c, topped, 11, 1_040, true, false));
        assert!(care_due(&c, topped, 12, 1_080, true, false));
        assert!(!care_due(&c, last, 12, 1_080, true, false));
        assert!(!care_due(&c, topped, 12, 1_080, true, true));
    }

    #[test]
    fn escalation_by_class() {
        assert_eq!(bid_milli(Class::W, 433, 0, 2_000), 433);
        assert_eq!(bid_milli(Class::W, 433, 1, 2_000), 866);
        assert_eq!(bid_milli(Class::W, 433, 3, 2_000), 2_000);
        assert_eq!(bid_milli(Class::W, 433, 9, 1_500), 1_500, "season cap");
        assert_eq!(bid_milli(Class::D, 433, 2, 2_000), 500);
        assert_eq!(bid_milli(Class::N, 433, 9, 2_000), P_LOW_MILLI);
    }

    #[test]
    fn quantiles_and_classes_of_the_w2f_writes() {
        assert_eq!(quantile(&[], 0.99), None);
        assert_eq!(quantile(&[3, 1, 2], 0.5), Some(2));
        assert_eq!(quantile(&(1..=100).collect::<Vec<u64>>(), 0.99), Some(99));
        // §5.5 / I-21: every keeper write of this unit is D except the
        // beacon log and the cache close (N).
        for t in W2F_TAGS {
            let c = abi::ix_info(t).unwrap().class;
            let want = if t == tag::POST_BEACON || t == tag::CLOSE_SEED_CACHE {
                Class::N
            } else {
                Class::D
            };
            assert_eq!(c, want, "tag {t:#x}");
        }
    }

    #[test]
    fn land_writes_have_their_contract_class_and_a_budget() {
        let b = Budgets::from_json(&serde_json::from_str(CANONICAL_BUDGETS).unwrap()).unwrap();
        for (t, class) in W3C_TAGS {
            assert_eq!(abi::ix_info(t).unwrap().class, class, "tag {t:#x}");
            let x = b.get(t);
            assert!(x.cu_limit > 0 && x.loaded_limit >= fees::PAGE, "tag {t:#x}");
        }
        assert_eq!(role_of_key("ticket:x:5:0"), Some("tickets"));
        assert_eq!(role_of_key("stranded:2,0:9"), Some("dormancy"));
        assert_eq!(role_of_key("anchor:1:2"), None);
    }

    /// R-22 (MC §5.1, §5.4): the keeper's budgets follow the season's
    /// ABI. An MC season (program_version 3) takes the v2 table (`L(kind)`
    /// for the new kinds), an M1 season keeps v1's; the status carries the
    /// `conquest` block and `/metrics` the `fk_` lines (§8.2).
    #[tokio::test]
    async fn cq_keeper_follows_the_season_abi() {
        use fclient::abi::layout::{h, season as ls};
        let program = Address::new_from_array([0x5F; 32]);
        let mut cfg = KeeperConfig::new(program, 7, Address::new_from_array([0xBE; 32]));
        cfg.roles = vec![];
        let port = crate::testkit::FakePort::default();
        let mut k =
            Keeper::new(cfg, port, crate::testkit::FakeDrand::new(), &[1; 32], None).unwrap();
        let season_bytes = |version: u16| {
            let mut d = vec![0u8; fclient::abi::size::SEASON];
            crate::testkit::put(&mut d, 0, fclient::abi::magic::SEASON);
            let layout = if version >= abi::PROGRAM_VERSION_V2 {
                abi::LAYOUT_VERSION_V2
            } else {
                1
            };
            crate::testkit::put(&mut d, h::LAYOUT_VERSION, &layout.to_le_bytes());
            d[ls::STATUS] = status::SEEDED;
            crate::testkit::put(&mut d, ls::PROGRAM_VERSION, &version.to_le_bytes());
            crate::testkit::put(&mut d, ls::END_BELL, &1_008u32.to_le_bytes());
            let cq = frontier_abi::v2::presets::MC_TEST.cq.to_bytes();
            let o = frontier_abi::v2::presets::SEASON_CQ_OFFSET;
            d[o..o + cq.len()].copy_from_slice(&cq);
            d
        };
        let v1_fold = k.engine.budgets.get(tag::FOLD_MARCH);
        k.port.put(
            k.addrs.season,
            crate::testkit::acct(program, season_bytes(abi::PROGRAM_VERSION_V2)),
        );
        k.port.set_clock(5, 1_000);
        k.tick().await.unwrap();
        assert!(k.season.as_ref().unwrap().is_v2());
        let v2 = Budgets::canonical_v2();
        assert_eq!(
            k.engine.budgets.get(tag::FOLD_MARCH),
            v2.get(tag::FOLD_MARCH)
        );
        assert_ne!(k.engine.budgets.get(tag::FOLD_MARCH), v1_fold);
        // L(kind) from the v2 table (the placeholder `.so` length moves with
        // the measured release `.so`: integ-W2 A-33), never a literal.
        assert_eq!(
            k.engine.budgets.get(tag::FOLD_MARCH).loaded_limit,
            frontier_abi::v2::budgets::loaded_limit(frontier_abi::v2::tags::Ix::FoldMarch)
        );
        assert_eq!(k.engine.budgets.get(tag::HARVEST), v2.get(tag::HARVEST));
        assert_eq!(k.engine.budgets.get(0).cu_limit, 2_000, "payer care kept");
        let st = k.shared.lock().unwrap().status.clone();
        for f in [
            "sieges_active",
            "keeps_contested",
            "occupations",
            "settle_pending",
            "fold_lag_hours_p99",
            "horns_last_bell",
        ] {
            assert!(st["conquest"].get(f).is_some(), "status conquest.{f}");
        }
        let m = k.shared.lock().unwrap().metrics.clone();
        assert!(m.contains("fk_capture_settle_pending 0"), "{m}");
        // An S1 season takes S1's table (its loaded limits), not MC's: with
        // MC's, ConsumeGenesisSeed exceeds its loaded-data limit.
        k.port.put(
            k.addrs.season,
            crate::testkit::acct(program, season_bytes(abi::PROGRAM_VERSION_S1)),
        );
        // (the keeper re-reads a running Season every 16 slots)
        k.port.set_clock(22, 1_500);
        k.tick().await.unwrap();
        assert_eq!(k.engine.budgets, {
            let mut b = Budgets::canonical_s1();
            b.set(0, k.engine.budgets.get(0));
            b
        });
        assert_ne!(Budgets::canonical_s1(), v2, "the tables differ");
        // An M1 season (another run of the same keeper) goes back to v1's.
        k.port.put(
            k.addrs.season,
            crate::testkit::acct(program, season_bytes(1)),
        );
        k.port.set_clock(40, 2_000);
        k.tick().await.unwrap();
        assert!(!k.season.as_ref().unwrap().is_v2());
        assert_eq!(k.engine.budgets, {
            let mut b = Budgets::canonical();
            b.set(0, k.engine.budgets.get(0));
            b
        });
    }

    #[test]
    fn play_writes_have_their_contract_class_and_a_budget() {
        let b = Budgets::from_json(&serde_json::from_str(CANONICAL_BUDGETS).unwrap()).unwrap();
        for (t, class) in W4C_TAGS {
            assert_eq!(abi::ix_info(t).unwrap().class, class, "tag {t:#x}");
            let x = b.get(t);
            assert!(x.cu_limit > 0 && x.loaded_limit >= fees::PAGE, "tag {t:#x}");
        }
        for (k, role) in [
            ("reveal:1:2", "reveal"),
            ("sdep:1:2:3,4", "settle-departure"),
            ("return:1,2,3:3,4", "settle-departure"),
            ("gather:3,4:9:0", "gather"),
            ("resolve:3,4:9", "resolve"),
            ("skip:3,4:9:24", "skip"),
            ("ff:3,4:9:300", "skip"),
            ("settle:1:2", "settle"),
            ("close:slot:3,4:9:0:1", "close"),
            ("claim:0:x", "claims"),
        ] {
            assert_eq!(role_of_key(k), Some(role), "{k}");
            assert!(PLAY_ROLES.contains(&role));
        }
    }

    #[test]
    fn api_pause_keeps_the_last_pass_verdict_at_a_pass_start() {
        // a keeper whose last pass allowed writes takes nudges/reveals while it reads the next one
        assert!(!super::api_paused_at_pass_start(false, false));
        // a known blocker pauses at once; a pause (first start, catch-up) stays until a pass ends allowed
        assert!(super::api_paused_at_pass_start(false, true));
        assert!(super::api_paused_at_pass_start(true, false));
        assert!(super::api_paused_at_pass_start(true, true));
    }

    // ---- fix-keeper-care: payer care beside a long tick, care rows first in
    // the history search, no version from a payer that cannot pay.
    // keeper-test-seam: key-free (`Keeper::with_payer_keys` with
    // `testkit::FakeSigner`, `testkit::PublicDrand`), so PR CI runs them
    // (`-- fkc_ v290_`; tests/key_free_send_pass.rs pins the set). Time is
    // tokio's paused test clock: a 107-minute tick runs in milliseconds.

    use fclient::Signer as _;
    use std::time::Duration;

    mod fkc {
        use super::*;
        use fclient::ports::{Account, ClockSysvar, Cursor, SimResult, TxRecord};
        use solana_hash::Hash;
        use std::sync::atomic::{AtomicBool, AtomicU64, Ordering::SeqCst};
        use tokio::time::Instant;

        /// keeper A's first tick on 11-27 (feed rebuild from cursor 0).
        pub const FEED_FOR: Duration = Duration::from_secs(107 * 60);
        /// The delay payers' rent-exempt reserve at 5,080 lamports/byte.
        pub const RENT_FLOOR: u64 = 650_240;
        pub const SLOT: u64 = 1_000;
        /// Validity height of the journal rows a previous process left.
        pub const OLD_VALID: u64 = 10_000;

        /// FakePort plus: a feed whose first read takes `feed_for` (and
        /// drains the delay payers `drain_at` into it), a capped and gated
        /// history search like `RpcPort`'s (32 signatures per search, at
        /// most one per 20 s, care first via `history_pick`; a signature
        /// the fake does not know is a history `null`), a settable block
        /// height, and the time and feed progress of every send and call.
        pub struct CarePort {
            pub inner: crate::testkit::FakePort,
            pub t0: Instant,
            pub feed_for: Duration,
            pub drain_at: Option<Duration>,
            pub drained: AtomicBool,
            pub feed_done: AtomicBool,
            pub height: AtomicU64,
            pub delay: Vec<Address>,
            pub history_last: Mutex<Option<Instant>>,
            pub next_first: std::sync::atomic::AtomicUsize,
            pub next_rest: std::sync::atomic::AtomicUsize,
            /// (time since t0, feed finished?) per send.
            pub sends: Mutex<Vec<(Duration, bool)>>,
            /// (time since t0, method) per RPC call a real port would make.
            pub calls: Mutex<Vec<(Duration, &'static str)>>,
            /// Signatures each history search asked for.
            pub searched: Mutex<Vec<Vec<Signature>>>,
            /// loud-keeper: the chain's clock goes on with the test's time.
            pub moving: AtomicBool,
            /// loud-keeper: how long every send takes.
            pub send_for: Mutex<Duration>,
        }

        impl CarePort {
            pub fn new(feed_for: Duration, drain_at: Option<Duration>) -> CarePort {
                CarePort {
                    inner: crate::testkit::FakePort::default(),
                    t0: Instant::now(),
                    feed_for,
                    drain_at,
                    drained: AtomicBool::new(false),
                    feed_done: AtomicBool::new(false),
                    height: AtomicU64::new(150),
                    delay: vec![],
                    history_last: Mutex::new(None),
                    next_first: Default::default(),
                    next_rest: Default::default(),
                    sends: Mutex::new(vec![]),
                    calls: Mutex::new(vec![]),
                    searched: Mutex::new(vec![]),
                    moving: AtomicBool::new(false),
                    send_for: Mutex::new(Duration::ZERO),
                }
            }
            fn note(&self, m: &'static str) {
                self.calls.lock().unwrap().push((self.t0.elapsed(), m));
            }
            pub fn sys(lamports: u64) -> Account {
                Account {
                    lamports,
                    data: vec![],
                    owner: fclient::addr::system_program(),
                    executable: false,
                }
            }
            pub fn drain_delay(&self) {
                for d in &self.delay {
                    self.inner.put(*d, Self::sys(RENT_FLOOR));
                }
            }
        }

        impl ChainPort for CarePort {
            async fn clock(&self) -> fclient::ports::PortResult<ClockSysvar> {
                self.note("clock");
                let mut c = self.inner.clock().await?;
                if self.moving.load(SeqCst) {
                    let ms = self.t0.elapsed().as_millis() as u64;
                    c.slot += ms / 400;
                    c.unix_timestamp += (ms / 1_000) as i64;
                }
                Ok(c)
            }
            async fn accounts(
                &self,
                keys: &[Address],
                min_slot: u64,
            ) -> fclient::ports::PortResult<Vec<Option<Account>>> {
                // getMultipleAccounts takes 100 keys per call.
                for _ in 0..keys.len().div_ceil(100) {
                    self.note("getMultipleAccounts");
                }
                self.inner.accounts(keys, min_slot).await
            }
            async fn simulate(&self, w: &[u8]) -> fclient::ports::PortResult<SimResult> {
                self.inner.simulate(w).await
            }
            async fn send(&self, w: &[u8]) -> fclient::ports::PortResult<Signature> {
                self.note("sendTransaction");
                self.sends
                    .lock()
                    .unwrap()
                    .push((self.t0.elapsed(), self.feed_done.load(SeqCst)));
                let long = *self.send_for.lock().unwrap();
                if !long.is_zero() {
                    tokio::time::sleep(long).await;
                }
                self.inner.send(w).await
            }
            async fn statuses(
                &self,
                sigs: &[Signature],
            ) -> fclient::ports::PortResult<Vec<Option<Status>>> {
                Ok(self.statuses_absent_first(sigs, &[]).await?.0)
            }
            async fn statuses_absent(
                &self,
                sigs: &[Signature],
            ) -> fclient::ports::PortResult<(Vec<Option<Status>>, Vec<bool>)> {
                self.statuses_absent_first(sigs, &[]).await
            }
            async fn statuses_absent_first(
                &self,
                sigs: &[Signature],
                first: &[bool],
            ) -> fclient::ports::PortResult<(Vec<Option<Status>>, Vec<bool>)> {
                for _ in 0..sigs.len().div_ceil(fclient::rpc::STATUS_CHUNK) {
                    self.note("getSignatureStatuses");
                }
                let mut out = self.inner.statuses(sigs).await?;
                let mut absent = vec![false; sigs.len()];
                let unseen: Vec<usize> = (0..sigs.len()).filter(|&i| out[i].is_none()).collect();
                let due = {
                    let mut last = self.history_last.lock().unwrap();
                    let ok = last.is_none_or(|t| t.elapsed() >= fclient::rpc::HISTORY_EVERY);
                    if ok && !unseen.is_empty() {
                        *last = Some(Instant::now());
                    }
                    ok
                };
                if due && !unseen.is_empty() {
                    self.note("getSignatureStatuses(history)");
                    let pick = fclient::rpc::history_pick(
                        &unseen,
                        first,
                        fclient::rpc::HISTORY_PER_CALL,
                        &self.next_first,
                        &self.next_rest,
                    );
                    self.searched
                        .lock()
                        .unwrap()
                        .push(pick.iter().map(|&i| sigs[i]).collect());
                    for i in pick {
                        absent[i] = true;
                        out[i] = None;
                    }
                }
                Ok((out, absent))
            }
            async fn feed(&self, _: Cursor) -> fclient::ports::PortResult<Vec<TxRecord>> {
                self.note("feed");
                if !self.feed_done.load(SeqCst) {
                    let start = self.t0.elapsed();
                    if let Some(at) = self.drain_at.filter(|at| *at > start) {
                        tokio::time::sleep(at - start).await;
                        self.drain_delay();
                        self.drained.store(true, SeqCst);
                    }
                    let end = self.feed_for.saturating_sub(self.t0.elapsed());
                    tokio::time::sleep(end).await;
                    self.feed_done.store(true, SeqCst);
                }
                Ok(vec![])
            }
            async fn blockhash(&self) -> fclient::ports::PortResult<(Hash, u64)> {
                self.note("getLatestBlockhash");
                Ok((Hash::new_from_array([3; 32]), self.height.load(SeqCst)))
            }
        }

        /// keeper-test-seam: key-free (fake payer signers, public drand
        /// info), so these care tests run in PR CI.
        pub type FkcKeeper =
            Keeper<CarePort, crate::testkit::PublicDrand, crate::testkit::FakeSigner>;

        /// An S1 world (status SEEDED), as test-gaps-6 / `cq_keeper_follows_the_season_abi`.
        fn world_bytes() -> Vec<u8> {
            use fclient::abi::layout::{h, season as ls};
            let mut d = vec![0u8; fclient::abi::size::SEASON];
            crate::testkit::put(&mut d, 0, fclient::abi::magic::SEASON);
            crate::testkit::put(
                &mut d,
                h::LAYOUT_VERSION,
                &abi::LAYOUT_VERSION_V2.to_le_bytes(),
            );
            d[ls::STATUS] = status::SEEDED;
            crate::testkit::put(
                &mut d,
                ls::PROGRAM_VERSION,
                &abi::PROGRAM_VERSION_S1.to_le_bytes(),
            );
            crate::testkit::put(&mut d, ls::END_BELL, &1_008u32.to_le_bytes());
            let cq = frontier_abi::v2::presets::MC_TEST.cq.to_bytes();
            let o = frontier_abi::v2::presets::SEASON_CQ_OFFSET;
            d[o..o + cq.len()].copy_from_slice(&cq);
            d
        }

        /// A keeper with the `archive` role (every tick reads the feed),
        /// funders with `funders` lamports each, reveal payers above their
        /// floor, delay payers at `delay` lamports each.
        pub fn keeper(port: CarePort, journal: Journal, funders: u64, delay: u64) -> FkcKeeper {
            let program = Address::new_from_array([0x5f; 32]);
            let mut cfg = KeeperConfig::new(program, 7, Address::new_from_array([0xbe; 32]));
            cfg.roles = vec!["archive".into()];
            let mut k = Keeper::with_payer_keys(
                cfg,
                port,
                crate::testkit::PublicDrand,
                Some(journal),
                crate::testkit::FakeSigner::payer,
            )
            .unwrap();
            k.port.delay = k.payers.delay.keys.iter().map(|x| x.pubkey()).collect();
            k.port
                .inner
                .put(k.addrs.season, crate::testkit::acct(program, world_bytes()));
            for f in &k.payers.funders.keys {
                k.port.inner.put(f.pubkey(), CarePort::sys(funders));
            }
            for r in &k.payers.reveal.keys {
                k.port
                    .inner
                    .put(r.pubkey(), CarePort::sys(k.payers.reveal.floor * 3 / 2));
            }
            for d in &k.payers.delay.keys {
                k.port.inner.put(d.pubkey(), CarePort::sys(delay));
            }
            k.port.inner.set_clock(SLOT, 1_000_000);
            k
        }

        /// (index into `inner.sent`, delay payer) of every System transfer
        /// that tops up a delay payer.
        pub fn delay_top_ups(k: &FkcKeeper) -> Vec<(usize, Address)> {
            let delay: BTreeSet<Address> = k.port.delay.iter().copied().collect();
            let sys = fclient::addr::system_program();
            k.port
                .inner
                .sent
                .lock()
                .unwrap()
                .iter()
                .enumerate()
                .filter_map(|(i, t)| {
                    let keys = &t.message.account_keys;
                    t.message.instructions.iter().find_map(|ix| {
                        let to = keys[*ix.accounts.get(1)? as usize];
                        (keys[ix.program_id_index as usize] == sys
                            && ix.data.first() == Some(&2)
                            && delay.contains(&to))
                        .then_some((i, to))
                    })
                })
                .collect()
        }

        /// A journal holding what a previous process left in flight: `care`
        /// payer-care transfers after `other` anchors (signatures 1, 2, …
        /// in that order), all signed with
        /// hashes valid to `OLD_VALID` and never landed.
        pub fn stuck_journal(care: usize, other: usize) -> Journal {
            let journal = Journal::open(std::path::Path::new(":memory:")).unwrap();
            let payer = Address::new_from_array([0x63; 32]).to_string();
            for i in 0..care + other {
                let mut sig = [0u8; 64];
                sig[..8].copy_from_slice(&(i as u64 + 1).to_le_bytes());
                let mut a = recovery_attempt(Signature::from(sig).to_string());
                a.payer = payer.clone();
                a.sent_slot = 900;
                a.first_valid_slot = 900;
                a.last_valid_block_height = Some(OLD_VALID);
                // The anchors first: on 11-27 the care rows sat behind
                // thousands of older program writes.
                if i >= other {
                    a.kind = PAYER_CARE_KIND.into();
                    a.object_key = format!("care:funder:delay{}:900", i - other);
                    a.class = "N".into();
                } else {
                    a.object_key = format!("anchor:{i}:0");
                }
                journal.record_attempt(&a).unwrap();
            }
            journal
        }

        /// The chain's block height past every old row's validity + margin.
        pub fn past_old_validity() -> u64 {
            OLD_VALID
                + crate::engine::EXPIRED_MARGIN_BLOCKS
                + 1
                + crate::engine::BLOCKHASH_VALID_BLOCKS
        }
    }

    /// fix-keeper-care (brief test 1): a 107-minute first tick (the 11-27
    /// feed rebuild) during which the delay payers fall to their rent
    /// reserve 30 minutes in: the side care tops all 32 up within 2 minutes,
    /// while the tick's feed read is still running, exactly once; and at
    /// rest (no care in flight, payers funded) care makes ≤ 1 RPC call per
    /// 10 s.
    #[tokio::test(start_paused = true)]
    async fn fkc_long_first_tick_tops_up_payers_within_two_minutes() {
        let drain = Duration::from_secs(30 * 60);
        let port = fkc::CarePort::new(fkc::FEED_FOR, Some(drain));
        let mut k = fkc::keeper(
            port,
            Journal::open(std::path::Path::new(":memory:")).unwrap(),
            1_000_000_000_000,
            0,
        );
        // Delay payers start funded (1.5 × floor), so the tick's own care
        // plans nothing for them.
        for d in k.port.delay.clone() {
            k.port
                .inner
                .put(d, fkc::CarePort::sys(k.payers.delay.floor * 3 / 2));
        }
        k.start().await.unwrap();
        k.tick().await.unwrap();
        let took = k.port.t0.elapsed();
        assert!(took >= fkc::FEED_FOR, "the tick ran {took:?}");
        assert!(k.port.drained.load(std::sync::atomic::Ordering::SeqCst));
        let ups = fkc::delay_top_ups(&k);
        assert_eq!(ups.len(), 32, "every drained delay payer, once");
        let to: BTreeSet<Address> = ups.iter().map(|u| u.1).collect();
        assert_eq!(to.len(), 32, "no payer twice");
        let sends = k.port.sends.lock().unwrap().clone();
        for (i, _) in &ups {
            let (at, feed_done) = sends[*i];
            assert!(!feed_done, "top-up {i} waited for the feed read");
            assert!(
                at >= drain && at <= drain + Duration::from_secs(120),
                "top-up {i} at {at:?}, drained at {drain:?}"
            );
        }
        // RPC at rest: the 30 minutes before the drain.
        let rest: Vec<_> = k
            .port
            .calls
            .lock()
            .unwrap()
            .iter()
            .filter(|(t, m)| *t > Duration::from_secs(1) && *t < drain && *m != "feed")
            .cloned()
            .collect();
        assert!(
            rest.len() as u64 <= drain.as_secs() / 10,
            "{} calls in {drain:?} at rest",
            rest.len()
        );
        assert!(!rest.is_empty(), "the side care does read the balances");
        let st = k.status_json(fkc::SLOT, 1_000_000, None);
        assert_eq!(st["care"]["side_sent"], 32);
        assert_eq!(st["care"]["unresolved"], 32);
    }

    /// fix-keeper-care (brief test 2, the 11-27 journal): a previous process
    /// left 84 payer-care transfers and 4,000 anchors in flight, all
    /// dropped. After a restart the care rows are proven never-landed first
    /// (the history search takes them before the anchors) and the delay
    /// payers at the rent reserve are topped up within 2 minutes of the
    /// tick's start, during its 107-minute feed read.
    #[tokio::test(start_paused = true)]
    async fn fkc_stuck_care_rows_from_a_previous_process_settle_after_restart() {
        let port = fkc::CarePort::new(fkc::FEED_FOR, None);
        port.height.store(
            fkc::past_old_validity(),
            std::sync::atomic::Ordering::SeqCst,
        );
        let mut k = fkc::keeper(
            port,
            fkc::stuck_journal(84, 4_000),
            1_000_000_000_000,
            fkc::RENT_FLOOR,
        );
        assert_eq!(k.start().await.unwrap(), 4_084);
        assert!(k.engine.care_unresolved());
        assert_eq!(k.engine.unresolved_of_kind(PAYER_CARE_KIND), 84);
        // The restart's recovery read spent the history turn (20 s gate).
        tokio::time::advance(fclient::rpc::HISTORY_EVERY).await;
        let t_tick = k.port.t0.elapsed();
        let before = k.port.searched.lock().unwrap().len();
        k.tick().await.unwrap();
        let j = k.journal.as_ref().unwrap();
        let care_left = (0..84)
            .filter(|i| {
                j.attempts_of(&format!("care:funder:delay{i}:900")).unwrap()[0].status == "sent"
            })
            .count();
        assert_eq!(care_left, 0, "every old care row settled");
        let ups = fkc::delay_top_ups(&k);
        assert_eq!(ups.len(), 32);
        let sends = k.port.sends.lock().unwrap().clone();
        for (i, _) in &ups {
            let (at, feed_done) = sends[*i];
            assert!(!feed_done);
            assert!(at - t_tick <= Duration::from_secs(120), "top-up at {at:?}");
        }
        // Care went first: the first searches were care only, and no
        // anchor was settled meanwhile (they rotate in later polls).
        let searched = k.port.searched.lock().unwrap().clone();
        let care_sigs: BTreeSet<Signature> = (4_000..4_084u64)
            .map(|i| {
                let mut s = [0u8; 64];
                s[..8].copy_from_slice(&(i + 1).to_le_bytes());
                Signature::from(s)
            })
            .collect();
        let first_care: usize = searched[before..]
            .iter()
            .take_while(|s| s.iter().all(|x| care_sigs.contains(x)))
            .map(|s| s.len())
            .sum();
        assert!(first_care >= 84, "care first: {first_care}");
        assert_eq!(k.engine.never_landed, 84);
    }

    /// The same journal without care priority (every signature unflagged,
    /// the rotation main had): after 6 searches (2 min) most care rows are
    /// still unresolved, which is why care stayed blocked on 11-27.
    #[test]
    fn fkc_plain_rotation_reaches_few_care_rows() {
        use std::sync::atomic::AtomicUsize;
        let unseen: Vec<usize> = (0..4_084).collect();
        // The rotation is wherever earlier reads left it (here 200 in).
        let (a, b) = (AtomicUsize::new(0), AtomicUsize::new(200));
        let mut reached = BTreeSet::new();
        for _ in 0..6 {
            for i in fclient::rpc::history_pick(&unseen, &[], 32, &a, &b) {
                if i < 84 {
                    reached.insert(i);
                }
            }
        }
        assert_eq!(reached.len(), 0, "plain rotation reached {}", reached.len());
        let mut first = vec![false; 4_084];
        first[..84].iter_mut().for_each(|f| *f = true);
        let (c, d) = (AtomicUsize::new(0), AtomicUsize::new(0));
        let mut prio = BTreeSet::new();
        for _ in 0..3 {
            prio.extend(fclient::rpc::history_pick(&unseen, &first, 32, &c, &d));
        }
        assert!((0..84).all(|i| prio.contains(&i)));
    }

    /// fix-keeper-care (brief test 3): with every delay payer at its rent
    /// reserve and the funders empty (care cannot help), a tick's worth of
    /// delay writes produces 0 sends, 0 journal rows and no blockhash read;
    /// once one payer is funded the writes go out, all from it.
    #[tokio::test(start_paused = true)]
    async fn fkc_drained_payer_produces_no_sends() {
        let port = fkc::CarePort::new(Duration::ZERO, None);
        let mut k = fkc::keeper(
            port,
            Journal::open(std::path::Path::new(":memory:")).unwrap(),
            0,
            fkc::RENT_FLOOR,
        );
        k.start().await.unwrap();
        k.engine.payer_reserve = fclient::rent::RentSysvar {
            lamports_per_byte_year: 5_080,
            exemption_threshold: 1.0,
            burn_percent: 0,
        }
        .minimum_balance(0)
        .unwrap();
        assert_eq!(k.engine.payer_reserve, fkc::RENT_FLOOR);
        let memo = Address::new_from_array([0x77; 32]);
        for i in 0..10u8 {
            k.engine.ensure(
                WriteSpec {
                    key: format!("anchor:{i}:0"),
                    kind: "anchor",
                    tag: tag::POST_BEACON,
                    class: Class::D,
                    bell: Some(i as u32),
                    region: Some(0),
                    build: Arc::new(move |_| {
                        vec![solana_instruction::Instruction::new_with_bytes(
                            memo,
                            &[i],
                            vec![],
                        )]
                    }),
                    deadline_slot: None,
                    not_before_slot: 0,
                    fixed_payer: None,
                },
                fkc::SLOT,
            );
        }
        let mut r = crate::engine::StepReport::default();
        k.engine
            .send(
                &k.port,
                &mut k.payers,
                k.journal.as_ref(),
                fkc::SLOT,
                &mut r,
            )
            .await;
        assert_eq!((r.sent, r.unfunded), (0, 10));
        assert!(k.port.inner.sent.lock().unwrap().is_empty());
        assert!(k.journal.as_ref().unwrap().in_flight().unwrap().is_empty());
        assert!(!k
            .port
            .calls
            .lock()
            .unwrap()
            .iter()
            .any(|(_, m)| *m == "getLatestBlockhash"));
        assert_eq!(
            k.engine.pending_len(),
            10,
            "the writes wait, they are not dropped"
        );
        // One payer funded: every write goes out from it.
        let rich = k.payers.delay.keys[5].pubkey();
        k.payers.set_balance(rich, 10_000_000);
        let mut r = crate::engine::StepReport::default();
        k.engine
            .send(
                &k.port,
                &mut k.payers,
                k.journal.as_ref(),
                fkc::SLOT + 1,
                &mut r,
            )
            .await;
        assert_eq!((r.sent, r.unfunded), (10, 0));
        for t in k.port.inner.sent.lock().unwrap().iter() {
            assert_eq!(t.message.account_keys[0], rich);
        }
        assert_eq!(
            k.status_json(fkc::SLOT, 0, None)["care"]["unfunded_skips"],
            10
        );
    }

    /// D-test-gaps-6-1 and -2 (the expected behaviour of test-gaps-6's two
    /// ignored tests): a care transfer the tick's poll proves never-landed
    /// does not cost the tick, and the top-ups go out before the feed read.
    #[tokio::test(start_paused = true)]
    async fn fkc_proven_dropped_care_tops_up_in_the_same_tick_before_the_feed() {
        let port = fkc::CarePort::new(fkc::FEED_FOR, None);
        port.height.store(
            fkc::past_old_validity(),
            std::sync::atomic::Ordering::SeqCst,
        );
        let mut k = fkc::keeper(
            port,
            fkc::stuck_journal(1, 0),
            1_000_000_000_000,
            fkc::RENT_FLOOR,
        );
        k.start().await.unwrap();
        // The restart's recovery read spent the port's history turn; the
        // first tick comes after the gate (20 s), as it does live.
        tokio::time::advance(fclient::rpc::HISTORY_EVERY).await;
        k.tick().await.unwrap();
        assert_eq!(k.engine.never_landed, 1);
        let ups = fkc::delay_top_ups(&k);
        assert_eq!(ups.len(), 32);
        let sends = k.port.sends.lock().unwrap().clone();
        let feed_first = k
            .port
            .calls
            .lock()
            .unwrap()
            .iter()
            .find(|(_, m)| *m == "feed")
            .map(|c| c.0)
            .unwrap();
        for (i, _) in ups {
            assert!(
                sends[i].0 <= feed_first,
                "top-up {i} after the feed read began"
            );
        }
    }

    /// verify-pr290: a fresh process reads its first rent after the tick's
    /// care block; the reserve must still hold for the rest of that first
    /// tick (11-27: the 107-minute one), so drained payers sign nothing.
    #[tokio::test(start_paused = true)]
    async fn v290_first_tick_after_start_keeps_the_rent_reserve() {
        let port = fkc::CarePort::new(Duration::ZERO, None);
        let mut k = fkc::keeper(
            port,
            Journal::open(std::path::Path::new(":memory:")).unwrap(),
            fkc::RENT_FLOOR,
            fkc::RENT_FLOOR,
        );
        k.cfg.roles.push("beacon".into());
        let mut rent = 5_080u64.to_le_bytes().to_vec();
        rent.extend_from_slice(&1.0f64.to_le_bytes());
        rent.push(0);
        k.port.inner.put(
            fclient::rent::rent_sysvar(),
            fclient::ports::Account {
                lamports: 1,
                data: rent,
                owner: fclient::rent::sysvar_owner(),
                executable: false,
            },
        );
        k.start().await.unwrap();
        let memo = Address::new_from_array([0x77; 32]);
        for i in 0..10u8 {
            k.engine.ensure(
                WriteSpec {
                    key: format!("beacon:{i}:0"),
                    // (tried by every send pass; an anchor has its own time)
                    kind: "beacon-log",
                    tag: tag::POST_BEACON,
                    class: Class::D,
                    bell: Some(i as u32),
                    region: Some(0),
                    build: Arc::new(move |_| {
                        vec![solana_instruction::Instruction::new_with_bytes(
                            memo,
                            &[i],
                            vec![],
                        )]
                    }),
                    deadline_slot: None,
                    not_before_slot: 0,
                    fixed_payer: None,
                },
                fkc::SLOT,
            );
        }
        k.tick().await.unwrap();
        assert_eq!(k.engine.payer_reserve, fkc::RENT_FLOOR);
        assert!(
            k.port.inner.sent.lock().unwrap().is_empty(),
            "no write from a payer at its rent floor in the first tick"
        );
        assert_eq!(k.engine.pending_len(), 10, "the writes wait");
        // Once per send pass of the tick (duties, then the final pass).
        assert!(k.engine.unfunded_skips >= 10);
    }

    /// A class-D memo write under the name of another (it creates no account).
    fn ksp_write(k: &mut fkc::FkcKeeper, key: String, kind: &'static str, bell: u8) {
        let memo = Address::new_from_array([0x77; 32]);
        let spec = WriteSpec {
            key,
            kind,
            tag: tag::POST_BEACON,
            class: Class::D,
            bell: Some(bell.into()),
            region: Some(0),
            build: Arc::new(move |_| {
                let data = [bell];
                let ix = solana_instruction::Instruction::new_with_bytes(memo, &data, vec![]);
                vec![ix]
            }),
            deadline_slot: None,
            not_before_slot: 0,
            fixed_payer: None,
        };
        assert!(k.engine.ensure(spec, fkc::SLOT));
    }

    /// keeper-send-spare: ten class-D memo writes for the spare tests.
    fn ksp_writes(k: &mut fkc::FkcKeeper, from: u8, n: u8) {
        for i in from..from + n {
            // (creates no account: the reserve alone decides)
            ksp_write(k, format!("anchor:{i}:0"), "beacon-log", i);
        }
    }

    /// keeper-send-spare: a keeper with the `beacon` role, the devnet rent
    /// (5,080 lamports/byte) served, delay payers at `delay` lamports and
    /// funders that cannot top anyone up (care changes nothing).
    fn ksp_keeper(spare: u64, delay: u64) -> fkc::FkcKeeper {
        let port = fkc::CarePort::new(Duration::ZERO, None);
        let mut k = fkc::keeper(
            port,
            Journal::open(std::path::Path::new(":memory:")).unwrap(),
            fkc::RENT_FLOOR,
            delay,
        );
        k.cfg.roles.push("beacon".into());
        k.cfg.send_spare_lamports = spare;
        let mut rent = 5_080u64.to_le_bytes().to_vec();
        rent.extend_from_slice(&1.0f64.to_le_bytes());
        rent.push(0);
        k.port.inner.put(
            fclient::rent::rent_sysvar(),
            fclient::ports::Account {
                lamports: 1,
                data: rent,
                owner: fclient::rent::sysvar_owner(),
                executable: false,
            },
        );
        k
    }

    /// keeper-send-spare (brief test 3a): spare 0 (the default) keeps the
    /// reserve at the rent-exempt minimum, as on main; a spare X adds X,
    /// and a payer that main would use (min + X/2 + fees) is then skipped
    /// in a real tick.
    #[tokio::test(start_paused = true)]
    async fn ksp_tick_reserve_is_rent_minimum_plus_spare() {
        const X: u64 = 2_000_000;
        let delay = fkc::RENT_FLOOR + X / 2;
        assert_eq!(
            KeeperConfig::new(Address::default(), 1, Address::default()).send_spare_lamports,
            0
        );
        let mut sent = vec![];
        for spare in [0, X] {
            let mut k = ksp_keeper(spare, delay);
            k.start().await.unwrap();
            ksp_writes(&mut k, 0, 10);
            k.tick().await.unwrap();
            assert_eq!(k.engine.payer_reserve, fkc::RENT_FLOOR + spare);
            assert_eq!(
                k.status_json(fkc::SLOT, 0, None)["care"]["payer_reserve"],
                fkc::RENT_FLOOR + spare
            );
            let n = k.port.inner.sent.lock().unwrap().len();
            sent.push((n, k.engine.pending_len(), k.engine.unfunded_skips > 0));
        }
        // spare 0: main's behaviour, every write goes out.
        assert_eq!(sent[0], (10, 10, false), "spare 0 sends like main");
        // spare X: nothing is signed, the writes wait.
        assert_eq!(sent[1], (0, 10, true), "spare X skips payers below min + X");
    }

    /// keeper-send-spare (brief test 3b): with spare X a payer at
    /// fee + min + X − 1 is skipped and one at fee + min + X signs.
    #[tokio::test(start_paused = true)]
    async fn ksp_spare_boundary_is_fee_plus_minimum_plus_spare() {
        const X: u64 = 1_234_567;
        let mut k = ksp_keeper(X, fkc::RENT_FLOOR);
        // Before the first rent read the reserve is the spare alone (main:
        // 0, fee only); the start reads the rent (loud-keeper).
        assert!(k.rent.last().is_none());
        assert_eq!(k.payer_reserve_now(), X);
        k.start().await.unwrap();
        let reserve = k.payer_reserve_now();
        assert_eq!(reserve, fkc::RENT_FLOOR + X);
        k.engine.payer_reserve = reserve;
        // The fee of one memo version: sent once from a rich payer.
        let keys: Vec<Address> = k.payers.delay.keys.iter().map(|p| p.pubkey()).collect();
        for d in &keys {
            k.payers.set_balance(*d, fkc::RENT_FLOOR);
        }
        k.payers.set_balance(keys[0], 100_000_000);
        ksp_writes(&mut k, 0, 1);
        let mut r = crate::engine::StepReport::default();
        k.engine
            .send(
                &k.port,
                &mut k.payers,
                k.journal.as_ref(),
                fkc::SLOT,
                &mut r,
            )
            .await;
        assert_eq!((r.sent, r.unfunded), (1, 0));
        let fee = k.journal.as_ref().unwrap().in_flight().unwrap()[0].fee;
        assert!(fee >= fclient::fees::LAMPORTS_PER_SIGNATURE);
        // One lamport short: skipped, nothing signed.
        k.payers.set_balance(keys[0], fkc::RENT_FLOOR);
        k.payers.set_balance(keys[1], fee + fkc::RENT_FLOOR + X - 1);
        ksp_writes(&mut k, 1, 1);
        let mut r = crate::engine::StepReport::default();
        k.engine
            .send(
                &k.port,
                &mut k.payers,
                k.journal.as_ref(),
                fkc::SLOT,
                &mut r,
            )
            .await;
        assert_eq!((r.sent, r.unfunded), (0, 1), "fee + min + X − 1 is skipped");
        // Exactly fee + min + X: it signs.
        k.payers.set_balance(keys[1], fee + fkc::RENT_FLOOR + X);
        let mut r = crate::engine::StepReport::default();
        k.engine
            .send(
                &k.port,
                &mut k.payers,
                k.journal.as_ref(),
                fkc::SLOT,
                &mut r,
            )
            .await;
        assert_eq!((r.sent, r.unfunded), (1, 0), "fee + min + X sends");
        let sent = k.port.inner.sent.lock().unwrap();
        assert_eq!(sent.last().unwrap().message.account_keys[0], keys[1]);
    }

    // --- loud-keeper: a keeper short of money or behind the clock says so ---

    /// The cluster's Rent sysvar at `per_byte` lamports.
    fn put_rent(k: &fkc::FkcKeeper, per_byte: u64) {
        let mut rent = per_byte.to_le_bytes().to_vec();
        rent.extend_from_slice(&1.0f64.to_le_bytes());
        rent.push(0);
        k.port.inner.put(
            fclient::rent::rent_sysvar(),
            fclient::ports::Account {
                lamports: 1,
                data: rent,
                owner: fclient::rent::sysvar_owner(),
                executable: false,
            },
        );
    }

    /// A keeper with the settings a devnet world was started with (floors
    /// and spare as in its `keeper.toml`, 2,575 lamports a byte), `each`
    /// lamports in every funder and nothing in the other wallets.
    fn devnet_keeper(each: u64) -> fkc::FkcKeeper {
        let mut k = fkc::keeper(
            fkc::CarePort::new(Duration::ZERO, None),
            Journal::open(std::path::Path::new(":memory:")).unwrap(),
            each,
            0,
        );
        k.cfg.roles.push("beacon".into());
        k.cfg.r99_reveals = 150;
        k.cfg.reveal_floor = Some(36_000_000);
        k.cfg.delay_floor = 50_000_000;
        k.cfg.send_spare_lamports = 31_861_760;
        (k.payers.reveal.floor, k.payers.reveal.ceiling) = (36_000_000, 72_000_000);
        (k.payers.delay.floor, k.payers.delay.ceiling) = (50_000_000, 100_000_000);
        for r in &k.payers.reveal.keys {
            k.port.inner.put(r.pubkey(), fkc::CarePort::sys(0));
        }
        put_rent(&k, 2_575);
        k
    }

    fn a_province(rn: u32) -> play::ProvState {
        play::ProvState {
            region: 0,
            rn,
            read_slot: 1,
            pending_bells: BTreeSet::new(),
            settle_bells: BTreeSet::new(),
            active: true,
            leaves: vec![],
            leave_ops: vec![],
            last_digest: [0; 32],
            contested: false,
            rest_to: 0,
        }
    }

    /// A keeper whose wallets' floors ask for a little more than its funders
    /// hold. One like it started without a word and stopped settling days
    /// later. Now the log, the status and the health file say so before the
    /// first write.
    #[tokio::test(start_paused = true)]
    async fn fkc_loud_short_money_is_said_before_the_first_write() {
        let file = std::env::temp_dir().join(format!("fkc-loud-{}.json", std::process::id()));
        let mut k = devnet_keeper(2_500_000_000);
        k.health.file = Some(file.clone());
        k.start().await.unwrap();
        assert!(k.port.inner.sent.lock().unwrap().is_empty());
        let line = k.health.lines.front().unwrap();
        assert!(
            line.starts_with("WARNING: money critical: about 0."),
            "{line}"
        );
        assert!(
            line.ends_with(
                "the wallets below their floor need 10.500 SOL and the funders are 0.501 SOL short"
            ),
            "{line}"
        );
        let status = k.shared.lock().unwrap().status.clone();
        assert_eq!(status["funding"]["level"], "critical");
        assert_eq!(status["funding"]["sol"]["funders"], 10.0);
        assert_eq!(status["funding"]["wallets"]["reveal_can_pay"], 0);
        let v: Value = serde_json::from_slice(&std::fs::read(&file).unwrap()).unwrap();
        assert_eq!(v["funding"], status["funding"]);
        std::fs::remove_file(&file).unwrap();
        // Enough money: no warning.
        let mut k = devnet_keeper(10_000_000_000);
        k.start().await.unwrap();
        let line = k.health.lines.front().unwrap();
        assert!(line.starts_with("money ok: "), "{line}");
    }

    /// Writes no wallet can pay for were a counter behind the API's token.
    /// They are said in the tick that meets them, and again every five
    /// minutes; money ends it without a restart.
    #[tokio::test(start_paused = true)]
    async fn fkc_loud_unpaid_writes_are_said_until_money_comes() {
        let mut k = ksp_keeper(0, fkc::RENT_FLOOR);
        k.start().await.unwrap();
        ksp_writes(&mut k, 0, 10);
        k.tick().await.unwrap();
        let f = k.health.funding.clone().unwrap();
        assert_eq!((f.level, f.unpaid_total()), (health::Level::Empty, 10));
        let line = k.health.lines.back().unwrap().clone();
        assert!(line.starts_with("WARNING: "), "{line}");
        assert!(
            line.contains("UNPAID: 10 writes no wallet could pay for (beacon-log 10)"),
            "{line}"
        );
        let status = k.status_json(fkc::SLOT, 1_000_000, None);
        assert_eq!(status["funding"]["level"], "empty");
        assert_eq!(status["funding"]["unpaid_kinds"]["beacon-log"], 10);
        assert!(k
            .metrics_text(fkc::SLOT, None)
            .contains("frontier_keeper_unpaid_writes 10\n"));
        // Nothing new: silent for five minutes, then said again.
        let said = k.health.lines.len();
        k.port.inner.set_clock(fkc::SLOT + 1, 1_000_001);
        k.tick().await.unwrap();
        assert_eq!(k.health.lines.len(), said);
        tokio::time::advance(health::WARN_EVERY).await;
        k.port.inner.set_clock(fkc::SLOT + 2, 1_000_002);
        k.tick().await.unwrap();
        assert_eq!(k.health.lines.len(), said + 1);
        // The operator pays the funders and the top-ups land.
        for f in &k.payers.funders.keys {
            k.port
                .inner
                .put(f.pubkey(), fkc::CarePort::sys(500_000_000_000));
        }
        for d in &k.payers.delay.keys {
            k.port
                .inner
                .put(d.pubkey(), fkc::CarePort::sys(750_000_000));
        }
        k.port.inner.set_clock(fkc::SLOT + 200, 1_000_080);
        k.tick().await.unwrap();
        assert_eq!(k.port.inner.sent.lock().unwrap().len(), 10);
        let f = k.health.funding.clone().unwrap();
        assert_eq!((f.level, f.unpaid_total()), (health::Level::Ok, 0));
        let line = k.health.lines.back().unwrap();
        assert!(line.contains("money ok: "), "{line}");
        assert!(!line.contains("UNPAID"), "{line}");
    }

    /// keeper-marches: on a public node the anchors of a turn go out at its
    /// end, before the payers' care and the feed, if those of all turns before
    /// it have landed and a feed read has every march that arrives in it.
    #[tokio::test(start_paused = true)]
    async fn fkc_marches_a_turn_opens_at_its_end_if_its_marches_are_known() {
        let mut k = ksp_keeper(0, 750_000_000);
        k.start().await.unwrap();
        let info = fclient::beacon::quicknet_info();
        let mut s = crate::testkit::season(1_000_000, 100, &info);
        (s.min_lead, s.status) = (1, status::SEEDED);
        k.cfg.feed = FeedSource::Rpc;
        k.engine.set_feed_ready(true);
        k.beacon.next_bell = Some(5);
        let fifth = bell_end(s.genesis_ts, 4); // (when turn 5 began)
        for (read, opens) in [
            (None, false),
            // An order of turn 4 may not be in the feed yet.
            (Some(fifth + FEED_AFTER - 1), false),
            (Some(fifth + FEED_AFTER), true),
        ] {
            k.feed_from = read;
            let of = |b| k.opens_at_its_end(&s, b);
            assert_eq!([4, 5, 6].map(of), [false, opens, false], "{read:?}");
        }
        // The send of the pass stops when the turn ends.
        k.season = Some(s.clone());
        k.health.saw_clock(fifth + 590);
        assert_eq!(k.turn_left(), Some(Duration::from_secs(10)));
        // A longer way: they left a turn earlier.
        k.feed_from = Some(fifth - 600 + FEED_AFTER);
        assert_eq!(k.turn_left(), None);
        s.min_lead = 2;
        assert!(k.opens_at_its_end(&s, 5));
        // The season's last turn has no anchor. A feed that cannot be trusted,
        // and a chain of its own, whose passes are short.
        s.end_bell = 5;
        assert!(!k.opens_at_its_end(&s, 5));
        s.end_bell = 6;
        assert!(k.opens_at_its_end(&s, 5));
        k.engine.set_feed_ready(false);
        assert!(!k.opens_at_its_end(&s, 5));
        k.engine.set_feed_ready(true);
        k.cfg.feed = FeedSource::Localnet;
        assert!(!k.opens_at_its_end(&s, 5));
    }

    /// keeper-marches: an anchor that got lost on its way goes out once more
    /// before the pass goes on. Everything of its turn waits for it, and on a
    /// public node the next pass is minutes away; on a chain of its own it
    /// comes with the next slot. One that the look has seen on chain does not.
    #[tokio::test(start_paused = true)]
    async fn fkc_marches_a_lost_anchor_goes_out_again_in_the_same_pass() {
        use std::sync::atomic::Ordering::SeqCst;
        let info = fclient::beacon::quicknet_info();
        let season = crate::testkit::season(1_000_000, 100, &info);
        for (feed, landed, times) in [
            (FeedSource::Rpc, false, 2),
            (FeedSource::Rpc, true, 1),
            (FeedSource::Localnet, false, 1),
        ] {
            let mut k = ksp_keeper(0, 750_000_000);
            k.start().await.unwrap();
            k.port.moving.store(true, SeqCst);
            *k.port.send_for.lock().unwrap() = Duration::from_secs(1);
            k.cfg.feed = feed;
            k.engine.set_feed_ready(true);
            let read = k.payers.refresh_at_least(&k.port, fkc::SLOT, 0);
            read.await.unwrap();
            let key = beacon::backfill_key(5, 0, 1);
            ksp_write(&mut k, key.clone(), "anchor-multi", 5);
            let (cfg, addrs) = (k.cfg.clone(), k.addrs.clone());
            if landed {
                let d = crate::testkit::bell_anchor(addrs.season_id, 5, 0, 0, 1);
                let there = crate::testkit::acct(addrs.program, d);
                k.port.inner.put(addrs.anchor(5, 0), there);
            }
            let mut t = Tick {
                slot: fkc::SLOT,
                now: bell_end(season.genesis_ts, 5),
                season: &season,
                clock: SeasonClock::from_season(&season),
                addrs: &addrs,
                cfg: &cfg,
            };
            let mut r = crate::engine::StepReport::default();
            for other in [4, 6] {
                k.post_anchors(&mut t, &mut r, other..=other).await;
                assert_eq!(r.sent, 0, "{feed:?}");
            }
            k.post_anchors(&mut t, &mut r, 5..=5).await;
            assert_eq!(r.sent, times, "{feed:?} {landed}");
            assert_eq!(k.engine.is_pending(&key), !landed, "{feed:?}");
        }
    }

    /// keeper-marches: an anchor from behind the scan window is not kept when
    /// it is seen: whatever waits for it reads it. So once one has landed, what
    /// was not there before is asked for again.
    #[tokio::test(start_paused = true)]
    async fn fkc_marches_what_waits_for_a_late_anchor_asks_for_it_again() {
        use std::sync::atomic::Ordering::SeqCst;
        let info = fclient::beacon::quicknet_info();
        let season = crate::testkit::season(1_000_000, 100, &info);
        for landed in [false, true] {
            let mut k = ksp_keeper(0, 750_000_000);
            k.start().await.unwrap();
            k.port.moving.store(true, SeqCst);
            *k.port.send_for.lock().unwrap() = Duration::from_secs(1);
            k.cfg.feed = FeedSource::Rpc;
            k.engine.set_feed_ready(true);
            let read = k.payers.refresh_at_least(&k.port, fkc::SLOT, 0);
            read.await.unwrap();
            let key = beacon::backfill_key(5, 0, 1);
            ksp_write(&mut k, key.clone(), "anchor-multi", 5);
            let (cfg, addrs) = (k.cfg.clone(), k.addrs.clone());
            let mut t = Tick {
                slot: fkc::SLOT,
                now: bell_end(season.genesis_ts, 5),
                season: &season,
                clock: SeasonClock::from_season(&season),
                addrs: &addrs,
                cfg: &cfg,
            };
            let mut r = crate::engine::StepReport::default();
            k.post_anchors(&mut t, &mut r, ..).await;
            assert!(r.sent > 0 && k.engine.is_pending(&key));
            k.play.not_there().insert((5, 0), t.slot);
            if landed {
                let d = crate::testkit::bell_anchor(addrs.season_id, 5, 0, 0, 1);
                let there = crate::testkit::acct(addrs.program, d);
                k.port.inner.put(addrs.anchor(5, 0), there);
            }
            k.follow_anchors(&t).await;
            assert_eq!(k.play.not_there().is_empty(), landed);
        }
    }

    /// keeper-marches: the same for a province of the wide land in which no
    /// march arrives ([`wideresolve`]): it asks for the turn it waits for.
    #[cfg(feature = "playable-lane")]
    #[tokio::test(start_paused = true)]
    async fn fkc_marches_the_wide_land_asks_for_the_turn_it_waits_for() {
        use frontier_abi::world_index::{land::province_address, ProvinceKey, WideCoord, WorldId};
        let mut k = devnet_keeper(10_000_000_000);
        k.cfg.roles.push("wide-resolve".into());
        k.port.inner.set_clock(fkc::SLOT, 60_000); // (turn 100)
        let at = WideCoord::checked(129, 0).unwrap();
        let here = ProvinceKey::new(WorldId::new([7; 32]).unwrap(), at);
        let d = crate::testkit::wide_province(k.addrs.season_id, here, 3, 97);
        let key = province_address(&widelane::ctx(&k.addrs), at);
        let province = crate::testkit::acct(k.addrs.program, d);
        k.port.inner.put(Address::new_from_array(key), province);
        k.wide_resolve.claimed.insert((129, 0));
        k.start().await.unwrap();
        k.tick().await.unwrap();
        assert_eq!(k.beacon.wanted, [(3, 97)].into());
    }

    /// keeper-marches: once a pass has opened windows that marches wait for, it
    /// sends other anchors for twenty seconds more, and then reveals those.
    /// Turns in which nobody arrives hold nothing up; without any it is a
    /// minute, twice. (On a chain of its own all of that is over in a moment.)
    #[tokio::test(start_paused = true)]
    async fn fkc_marches_open_windows_do_not_wait_for_other_anchors() {
        let info = fclient::beacon::quicknet_info();
        let season = crate::testkit::season(1_000_000, 100, &info);
        for (feed, marches, sent) in [
            (FeedSource::Rpc, true, 3 + 4),
            (FeedSource::Rpc, false, 12 + 12),
            (FeedSource::Localnet, true, 12),
        ] {
            let mut k = ksp_keeper(0, 750_000_000);
            k.start().await.unwrap();
            *k.port.send_for.lock().unwrap() = Duration::from_secs(5);
            k.cfg.feed = feed;
            k.engine.set_feed_ready(true);
            let read = k.payers.refresh_at_least(&k.port, fkc::SLOT, 0);
            read.await.unwrap();
            for bell in 0..30u8 {
                let key = beacon::backfill_key(bell.into(), 0, 1);
                ksp_write(&mut k, key, "anchor-multi", bell);
            }
            let march = playindex::DepartRec {
                host: 1,
                origin: (0, 0),
                origin_tile: 0,
                depart_bell: 1,
                arrive: 3,
                dep_mass: 1,
                tip: 0,
                seal_root: [0; 32],
                commit: [0; 32],
                seal: [0; 165],
                slot: 1,
            };
            if marches {
                k.play.index.departs.insert((1, 1), march);
            }
            let (cfg, addrs) = (k.cfg.clone(), k.addrs.clone());
            let mut t = Tick {
                slot: fkc::SLOT,
                now: bell_end(season.genesis_ts, 30),
                season: &season,
                clock: SeasonClock::from_season(&season),
                addrs: &addrs,
                cfg: &cfg,
            };
            let mut r = crate::engine::StepReport::default();
            k.post_anchors(&mut t, &mut r, ..).await;
            assert_eq!(r.sent, sent, "{feed:?} {marches}");
        }
    }

    /// keeper-marches: windows are open and what the keeper looks at does not
    /// come. New anchors wait until their marches are served: a failed look
    /// was taken for "nothing left", and twelve more windows opened.
    #[tokio::test(start_paused = true)]
    async fn fkc_marches_a_failed_look_does_not_count_as_served() {
        let info = fclient::beacon::quicknet_info();
        for (fails, found) in [(false, 0), (true, 2)] {
            let mut k = ksp_keeper(0, 750_000_000);
            k.cfg.feed = FeedSource::Rpc;
            k.cfg.roles = vec!["beacon".into(), "reveal".into()];
            let mut season = crate::testkit::season(info.genesis_time + 6_000, 100, &info);
            season.quicknet_pk_hash = k.rounds.pk_hash();
            let now = bell_end(season.genesis_ts, 9);
            k.port.inner.set_clock(fkc::SLOT, now);
            k.start().await.unwrap();
            k.season = Some(season);
            k.feed_from = Some(now);
            k.engine.set_feed_ready(true);
            k.beacon.found = 2;
            // (a march whose turn is over, and drand does not give its round)
            let march = playindex::DepartRec {
                host: fclient::addr::host_id(2, 0, 1, 1, 5).unwrap(),
                origin: (2, 0),
                origin_tile: 0,
                depart_bell: 1,
                arrive: 3,
                dep_mass: 1,
                tip: 0,
                seal_root: [0; 32],
                commit: [0; 32],
                seal: [0; 165],
                slot: 1,
            };
            if fails {
                k.play.index.departs.insert((march.host, 1), march);
            }
            let mut r = crate::engine::StepReport::default();
            k.marches_between(fkc::SLOT, now, &mut r).await.unwrap();
            assert_eq!(k.beacon.found, found);
        }
    }

    /// keeper-marches: nobody knows yet what became of the Reveal that the
    /// last process sent. The new one repeats it as the last one would have:
    /// the version on its way counts. Any other write, one whose fees the
    /// journal cannot give any more, and all of them on a chain of its own,
    /// where that is known in a moment, wait until it is certain.
    #[tokio::test(start_paused = true)]
    async fn fkc_marches_a_reveal_goes_on_after_a_restart() {
        let sig = |n: u8| Signature::from([n; 64]).to_string();
        for (feed, kind, failed_before, goes_on) in [
            (FeedSource::Rpc, "reveal", false, true),
            (FeedSource::Rpc, "exp-reveal", false, true),
            (FeedSource::Rpc, "reveal", true, false),
            (FeedSource::Rpc, "anchor", false, false),
            (FeedSource::Localnet, "reveal", false, false),
        ] {
            let mut k = ksp_keeper(0, 750_000_000);
            k.cfg.feed = feed;
            let mut sent = Attempt {
                kind: kind.into(),
                object_key: "r:7:2".into(),
                class: "W".into(),
                payer: k.payers.reveal.keys[0].pubkey().to_string(),
                write_id: Some("one write".into()),
                first_valid_slot: fkc::SLOT - 4,
                sent_slot: fkc::SLOT - 4,
                ..recovery_attempt(sig(1))
            };
            let j = k.journal.as_ref().unwrap();
            j.record_attempt(&sent).unwrap();
            if failed_before {
                (sent.sig, sent.status) = (sig(2), "failed".into());
                j.record_attempt(&sent).unwrap();
            }
            assert_eq!(k.start().await.unwrap(), 1);
            let of = |slot| WriteSpec {
                key: "r:7:2".into(),
                kind: "reveal",
                tag: tag::REVEAL,
                class: Class::W,
                bell: Some(5),
                region: Some(3),
                build: Arc::new(|_| vec![]),
                deadline_slot: None,
                not_before_slot: slot,
                fixed_payer: None,
            };
            let why = format!("{feed:?} {kind} {failed_before}");
            k.engine.set_feed_ready(true);
            // (the others of its nation do not wait for one that waits)
            assert_eq!(k.engine.holds_back("r:7:2", fkc::SLOT), !goes_on, "{why}");
            assert_eq!(k.engine.ensure(of(0), fkc::SLOT), goes_on, "{why}");
            // (its first version is the one on its way)
            let first = goes_on.then_some(fkc::SLOT - 4);
            assert_eq!(k.engine.first_slot("r:7:2"), first, "{why}");
        }
    }

    /// keeper-pace: the last send of a pass opens no window. Its reveals are
    /// planned, and the next pass may come to them minutes later. An anchor
    /// that waits goes out where its marches are looked after.
    #[tokio::test(start_paused = true)]
    async fn fkc_pace_the_last_send_of_a_pass_posts_no_anchor() {
        let mut k = ksp_keeper(0, 750_000_000);
        // (without this role no other part of the pass posts anchors)
        k.cfg.roles = vec!["archive".into()];
        k.start().await.unwrap();
        ksp_write(&mut k, beacon::backfill_key(5, 0, 1), "anchor-multi", 5);
        ksp_write(&mut k, "anchor:6:0".into(), "anchor", 6);
        ksp_write(&mut k, "log:6:0".into(), "beacon-log", 6);
        k.tick().await.unwrap();
        let waits = k.engine.send_candidates(None);
        let sent = |key: &String| k.engine.first_slot(key).is_some();
        assert_eq!(waits.len(), 3, "{waits:?}");
        assert_eq!(waits.iter().filter(|key| sent(key)).count(), 1);
        assert!(sent(&"log:6:0".into()));
    }

    /// keeper-silent: a node that answers no read: every pass ended with a
    /// bare `tick: …` in the log and nothing in the health file.
    #[tokio::test(start_paused = true)]
    async fn fkc_loud_passes_that_all_fail_are_said() {
        use std::sync::atomic::Ordering::SeqCst;
        let mut k = ksp_keeper(0, 750_000_000);
        k.start().await.unwrap();
        let said = |k: &fkc::FkcKeeper, w: &str| k.health.lines.iter().any(|l| l.contains(w));
        k.port.inner.fail_reads.store(true, SeqCst);
        for i in 0..70 {
            k.port
                .inner
                .set_clock(fkc::SLOT + 1 + i, 1_000_000 + i as i64);
            assert!(k.tick().await.is_err());
            let by = &k.status_json(fkc::SLOT, 1_000_000, None)["stuck"]["by"];
            assert_eq!(by == "pass", i >= 60, "after {i} s: {by}");
            assert_eq!(said(&k, "every pass fails"), i >= 60);
            // (the ticks within a slot do nothing, and end well)
            assert!(k.tick().await.unwrap().idle);
            tokio::time::advance(Duration::from_secs(1)).await;
        }
        assert!(k
            .metrics_text(fkc::SLOT, None)
            .contains("frontier_keeper_stuck_seconds 70\n"));
        k.port.inner.fail_reads.store(false, SeqCst);
        for i in 100..102 {
            k.port.inner.set_clock(fkc::SLOT + i, 1_000_000 + i as i64);
            k.tick().await.unwrap();
        }
        assert!(said(&k, "it works again"));
        assert!(k.health.stuck_json().is_null());
        // The history holds a record this program does not know: from then on
        // it leaves the game alone, for good.
        k.engine.block_feed(feedguard::FeedBlock {
            seq: 9,
            slot: 1,
            signature: "5x".into(),
            reason: "unsupported".into(),
        });
        for secs in [0, 20] {
            tokio::time::advance(Duration::from_secs(secs)).await;
            k.beat(false);
            let want = json!({"by": "feed", "secs": secs, "times": 1});
            assert_eq!(k.health.stuck_json(), want);
        }
    }

    /// keeper-silent: a node that does not answer when the keeper starts. The
    /// process ended, and after five times nobody started it again.
    #[tokio::test(start_paused = true)]
    async fn fkc_loud_a_start_waits_for_its_node() {
        let mut k = ksp_keeper(0, 750_000_000);
        let hangs = || PortError::Io("curl exit 28".into());
        for refused in [
            PortError::Http(403),
            PortError::Unavailable("another cluster".into()),
        ] {
            *k.port.inner.clock_errors.lock().unwrap() = vec![refused.clone()];
            assert_eq!(k.start().await, Err(refused.to_string()));
        }
        assert!(k.health.lines.is_empty(), "{:?}", k.health.lines);
        let began = crate::clock::now();
        for (n, e) in [(40, hangs()), (1, PortError::Http(503))] {
            *k.port.inner.clock_errors.lock().unwrap() = vec![e; n];
            assert_eq!(k.start().await, Ok(0));
        }
        assert_eq!(began.elapsed().as_secs(), 410);
        let lines = k.health.lines.iter().filter(|l| l.contains("the node"));
        let lines: Vec<&str> = lines.map(|l| l.as_str()).collect();
        let waits = "WARNING: the keeper waits for the node before it starts. For";
        assert_eq!(
            lines,
            [
                format!("{waits} 0 s: {}", hangs()),
                format!("{waits} 300 s: {}", hangs()),
                "the node answers, after 400 s".into(),
                format!("{waits} 0 s: {}", PortError::Http(503)),
                "the node answers, after 10 s".into(),
            ]
        );
        // The same for drand. A local one starts beside the keeper: its first
        // tries come at once, and no answer counts in them.
        type Answer = fn(String) -> NotYet;
        let (later, no): (Answer, Answer) = (NotYet::Later, NotYet::Refused);
        for (times, answer, says, end) in [
            (39, no, 0, Ok(7)),
            (71, later, 3, Ok(7)),
            (41, no, 0, Err("away".to_string())),
        ] {
            let (mut left, mut said) = (vec![answer; times], vec![]);
            let ask = || {
                let e = left.pop();
                async move { e.map_or(Ok(7), |e| Err(e("away".into()))) }
            };
            let got = start::answer_of("drand", 40, |l| said.push(l), ask).await;
            assert_eq!((got, said.len()), (end, says), "{said:?}");
        }
    }

    /// keeper-silent: up to when the marches are judged is kept for the next
    /// process: not before a march that has been counted (its window closes a
    /// moment later), and not after one that can still turn out to have landed.
    #[tokio::test(start_paused = true)]
    async fn fkc_loud_a_lost_march_is_counted_by_one_process() {
        for (undecided, want) in [(None, 1_000_002), (Some(999_950), 999_949)] {
            let mut k = ksp_keeper(0, 750_000_000);
            k.start().await.unwrap();
            k.beat(false);
            k.health.judged_to = Some(1_000_000);
            k.health.undecided = undecided;
            k.play.lost.push(Some(1_000_002));
            k.beat(false);
            assert_eq!(k.health.lost.ordinary, 1);
            let kept = k.journal.as_ref().unwrap().cursor(health::JUDGED_CURSOR);
            assert_eq!(kept.unwrap(), Some(want.to_string()));
        }
    }

    /// The last settled turn and the lag: one quiet line a turn while they
    /// are fine, a warning when they are not, in the status and the metrics.
    #[tokio::test(start_paused = true)]
    async fn fkc_loud_settled_turns_and_the_lag_are_said_every_turn() {
        let mut k = devnet_keeper(10_000_000_000);
        k.port.inner.set_clock(fkc::SLOT, 60_000);
        for (q, rn) in [(0, 99), (1, 99), (2, 99)] {
            k.play.provinces.insert((0, q), a_province(rn));
        }
        k.start().await.unwrap();
        k.tick().await.unwrap();
        k.port.inner.set_clock(fkc::SLOT + 1, 60_001);
        k.tick().await.unwrap();
        // The start (no season read yet), then turn 100 once.
        let lines: Vec<String> = k
            .health
            .lines
            .iter()
            .filter(|l| !l.starts_with("keeper.toml: "))
            .cloned()
            .collect();
        assert_eq!(lines.len(), 2, "{lines:?}");
        assert!(
            lines[1].starts_with("turn 100: settled through 98, lag 1, 3 provinces | money ok: "),
            "{lines:?}"
        );
        // Eight turns later nothing has moved.
        k.port.inner.set_clock(fkc::SLOT + 2, 64_800);
        k.tick().await.unwrap();
        let line = k.health.lines.back().unwrap();
        assert!(
            line.starts_with("WARNING: turn 108: settled through 98, lag 9, 3 provinces (3 late, the last (0,0) through 98)"),
            "{line}"
        );
        assert!(line.contains("SETTLING HAS STOPPED"), "{line}");
        let s = &k.status_json(fkc::SLOT, 64_800, None)["settling"];
        assert_eq!(s["state"], "stopped");
        assert_eq!(
            (&s["settled_through"], &s["lag_turns"]),
            (&json!(98), &json!(9))
        );
        assert!(k
            .metrics_text(fkc::SLOT, None)
            .contains("frontier_keeper_turns_behind 9\n"));
        // A Province that rests on purpose is not late.
        k.cfg.rest = true;
        for s in k.play.provinces.values_mut() {
            s.rest_to = 1_008;
        }
        k.port.inner.set_clock(fkc::SLOT + 3, 65_400);
        k.tick().await.unwrap();
        assert_eq!(k.health.settling.as_ref().unwrap().pace, health::Pace::Ok);
    }

    /// A first tick that reads the history for 107 minutes: the log still
    /// has its line every turn, the file is never older than seconds, and
    /// wallets drained meanwhile (with no funder to help) are said within
    /// about a minute, not when the tick ends.
    #[tokio::test(start_paused = true)]
    async fn fkc_loud_during_a_long_first_tick() {
        let file = std::env::temp_dir().join(format!("fkc-long-{}.json", std::process::id()));
        let drain = Duration::from_secs(50 * 60);
        let port = fkc::CarePort::new(fkc::FEED_FOR, Some(drain));
        let mut k = fkc::keeper(
            port,
            Journal::open(std::path::Path::new(":memory:")).unwrap(),
            fkc::RENT_FLOOR,
            1_000_000_000,
        );
        k.port
            .moving
            .store(true, std::sync::atomic::Ordering::SeqCst);
        k.port.inner.set_clock(fkc::SLOT, 60_000);
        k.play.provinces.insert((0, 0), a_province(99));
        k.health.file = Some(file.clone());
        k.start().await.unwrap();
        assert_eq!(k.health.funding.as_ref().unwrap().level, health::Level::Ok);
        let t0 = tokio::time::Instant::now();
        // Watches the file while the one tick runs.
        let watch = async {
            let mut said = None;
            let mut oldest = 0;
            loop {
                tokio::time::sleep(Duration::from_secs(1)).await;
                let v: Value = serde_json::from_slice(&std::fs::read(&file).unwrap()).unwrap();
                oldest =
                    oldest.max(60_000 + t0.elapsed().as_secs() as i64 - v["at"].as_i64().unwrap());
                if said.is_none() && v["funding"]["level"] == "critical" {
                    said = Some(t0.elapsed());
                }
                if t0.elapsed() >= fkc::FEED_FOR - Duration::from_secs(1) {
                    return (said, oldest);
                }
            }
        };
        let (r, (said, oldest)) = tokio::join!(k.tick(), watch);
        r.unwrap();
        let said = said.expect("said while the tick ran");
        assert!(
            said >= drain && said <= drain + Duration::from_secs(70),
            "{said:?}"
        );
        assert!(oldest <= 12, "the file was {oldest} s old");
        let turns = k
            .health
            .lines
            .iter()
            .filter(|l| l.contains("turn 1"))
            .count();
        assert!(turns >= 10, "{:?}", k.health.lines);
        // The tick's last beats do not go back to its beginning.
        let now = k.health.now().unwrap();
        let end = 60_000 + fkc::FEED_FOR.as_secs() as i64;
        assert!(now >= end - 2, "{now} is before {end}");
        let v: Value = serde_json::from_slice(&std::fs::read(&file).unwrap()).unwrap();
        assert!(v["at"].as_i64().unwrap() >= end - 12, "{v}");
        std::fs::remove_file(&file).unwrap();
    }

    /// A tick whose sends take an hour (a backlog on a slow endpoint): the
    /// log has its line every turn and the file stays young, or the herald
    /// would call a keeper that works `silent`.
    #[tokio::test(start_paused = true)]
    async fn fkc_loud_during_a_long_send_pass() {
        let file = std::env::temp_dir().join(format!("fkc-sends-{}.json", std::process::id()));
        let mut k = ksp_keeper(0, 750_000_000);
        k.port
            .moving
            .store(true, std::sync::atomic::Ordering::SeqCst);
        k.port.inner.set_clock(fkc::SLOT, 60_000);
        k.play.provinces.insert((0, 0), a_province(99));
        k.health.file = Some(file.clone());
        k.start().await.unwrap();
        // (keeper-pace: a turn's writes end after SEND_FOR, reveals do not)
        put_writes(&mut k, "reveal", Class::W, 180);
        *k.port.send_for.lock().unwrap() = Duration::from_secs(20);
        let t0 = tokio::time::Instant::now();
        let hour = Duration::from_secs(3_600);
        let watch = async {
            let mut oldest = 0;
            while t0.elapsed() < hour - Duration::from_secs(1) {
                tokio::time::sleep(Duration::from_secs(1)).await;
                let v: Value = serde_json::from_slice(&std::fs::read(&file).unwrap()).unwrap();
                oldest =
                    oldest.max(60_000 + t0.elapsed().as_secs() as i64 - v["at"].as_i64().unwrap());
            }
            oldest
        };
        let (r, oldest) = tokio::join!(k.tick(), watch);
        r.unwrap();
        assert!(t0.elapsed() >= hour, "{:?}", t0.elapsed());
        assert!(oldest <= 60, "the file was {oldest} s old");
        let turns = k
            .health
            .lines
            .iter()
            .filter(|l| l.contains("turn 10"))
            .count();
        assert!(turns >= 6, "{:?}", k.health.lines);
        std::fs::remove_file(&file).unwrap();
    }

    /// The spending is measured from the balances and kept in the journal:
    /// the next process knows it from its first line.
    #[tokio::test(start_paused = true)]
    async fn fkc_loud_the_measured_spending_survives_a_restart() {
        let mut k = devnet_keeper(10_000_000_000);
        k.port.inner.set_clock(fkc::SLOT, 60_000);
        for d in &k.payers.delay.keys {
            k.port.inner.put(d.pubkey(), fkc::CarePort::sys(75_000_000));
        }
        for r in &k.payers.reveal.keys {
            k.port.inner.put(r.pubkey(), fkc::CarePort::sys(54_000_000));
        }
        k.start().await.unwrap();
        assert!(!k.health.funding.as_ref().unwrap().measured);
        // 0.05 SOL a turn (the first one read is where the count begins).
        let first = k.payers.funders.keys[0].pubkey();
        for i in 0..=12u64 {
            k.play.provinces.insert((0, 0), a_province(99 + i as u32));
            k.port
                .inner
                .put(first, fkc::CarePort::sys(10_000_000_000 - i * 50_000_000));
            k.port
                .inner
                .set_clock(fkc::SLOT + (i + 1) * 1_500, 60_600 + i as i64 * 600);
            k.tick().await.unwrap();
        }
        let f = k.health.funding.clone().unwrap();
        assert!(f.measured);
        // (no anchor went out, so none of it comes back)
        let archives = health::turn_cost(16, 1, 2_575).archives;
        assert_eq!(f.per_day, 144 * (50_000_000 + archives));
        let journal = k.journal.take().unwrap();
        let k = fkc::keeper(
            fkc::CarePort::new(Duration::ZERO, None),
            journal,
            1_000_000_000,
            0,
        );
        assert_eq!(k.health.money_log.per_turn(), Some(50_000_000));
    }

    /// `--check-funding` reads and prints; it signs and sends nothing.
    #[tokio::test(start_paused = true)]
    async fn fkc_loud_check_funding_only_reads() {
        for (each, want) in [
            (2_500_000_000, health::Level::Critical),
            (10_000_000_000, health::Level::Ok),
        ] {
            let mut k = devnet_keeper(each);
            let (level, lines) = k.check_funding().await.unwrap();
            assert_eq!(level, want, "{lines:?}");
            assert_eq!(lines.len(), 9, "{lines:?}");
            assert!(lines[3].starts_with("march wallets      150"), "{lines:?}");
            assert!(lines[5].starts_with("for 7 days: "), "{lines:?}");
            assert!(
                lines[7].starts_with("keeper.toml: reveal_floor = 36000000 "),
                "{lines:?}"
            );
            assert!(
                lines[8].starts_with("keeper.toml: send_spare_lamports = 31861760 "),
                "{lines:?}"
            );
            let calls = k.port.calls.lock().unwrap();
            assert!(calls
                .iter()
                .all(|(_, m)| ["clock", "getMultipleAccounts"].contains(m)));
            assert!(calls.len() <= 7, "{calls:?}");
        }
    }

    /// The turns a world is behind cost money too, and what its last two
    /// days hold comes back: `--check-funding` looks at both before it says
    /// what to add.
    #[tokio::test(start_paused = true)]
    async fn fkc_loud_check_funding_counts_the_turns_behind() {
        use fclient::abi::layout::season as ls;
        let mut asked = vec![];
        let turn = health::turn_cost(16, 3, 2_575);
        let comes = turn.held - turn.archives;
        for (next, anchors) in [(761, 288), (761, 0), (1, 0)] {
            let mut k = devnet_keeper(10_000_000_000);
            k.port.inner.set_clock(fkc::SLOT, 762 * 600);
            let mut s = k.port.inner.accounts.lock().unwrap()[&k.addrs.season].clone();
            crate::testkit::put(&mut s.data, ls::ARCHIVE_AFTER, &172_800u32.to_le_bytes());
            k.port.inner.put(k.addrs.season, s);
            let ours = |data| crate::testkit::acct(k.addrs.program, data);
            for (p, q) in [(0, 0), (1, 0), (0, 1)] {
                let data = crate::testkit::province_v2(p, q, next);
                let at = k.addrs.province(p.into(), q.into());
                k.port.inner.put(at, ours(data));
            }
            for b in 762 - anchors..762 {
                let posted = i64::from(b + 1) * 600 + 40;
                let data = crate::testkit::bell_anchor(7, b, 0, posted, 1);
                k.port.inner.put(k.addrs.anchor(b, 0), ours(data));
            }
            let (_, lines) = k.check_funding().await.unwrap();
            let f = k.health.funding.clone().unwrap();
            // (each turn's 16 anchors come back 288 turns after the next one)
            let back = (762 - anchors..762).map(|b| (b + 289, comes));
            assert_eq!(k.health.world.back, back.collect());
            assert_eq!(f.behind, Some(761 - next), "{lines:?}");
            let behind = lines.iter().filter(|l| l.contains("760 turns behind"));
            assert_eq!(behind.count(), usize::from(next == 1), "{lines:?}");
            asked.push(f.to_add(60));
        }
        // Two days of rent, and what 760 turns cost.
        assert_eq!(asked[1] - asked[0], 288 * comes);
        let late = 760 * (1_500_000 + turn.anchors) + 256 * (turn.held - turn.anchors);
        assert_eq!(asked[2] - asked[1], late);
    }

    /// A new process on a public node knows from its first word that the rent
    /// of the last two days is out: money for more than a week is no reason
    /// for a warning at every restart. In a world that has just begun it is.
    #[tokio::test(start_paused = true)]
    async fn fkc_loud_a_restart_is_no_reason_for_a_warning() {
        use fclient::abi::layout::season as ls;
        for (turn, unread, want) in [
            (762, 474..762, health::Level::Ok),
            (1, 0..1, health::Level::Low),
        ] {
            let mut k = reserve_keeper(2_400_000_000);
            k.cfg.feed = FeedSource::Rpc;
            k.port.inner.set_clock(fkc::SLOT, turn * 600);
            let mut s = k.port.inner.accounts.lock().unwrap()[&k.addrs.season].clone();
            crate::testkit::put(&mut s.data, ls::ARCHIVE_AFTER, &172_800u32.to_le_bytes());
            k.port.inner.put(k.addrs.season, s);
            k.start().await.unwrap();
            let f = k.health.funding.as_ref().unwrap();
            let known = k.health.world.unread.clone();
            assert_eq!((known, f.level), (unread, want), "{f:?}");
        }
    }

    /// The rent a keeper's own anchors hold, and the turns it archived.
    #[tokio::test(start_paused = true)]
    async fn fkc_loud_the_rent_of_the_last_two_days_is_known() {
        let mut k = devnet_keeper(1_000_000_000);
        let rent_to = Address::new_from_array([1; 32]);
        for (bell, cached, archived) in [(4, true, true), (5, true, false), (6, false, false)] {
            for region in 0..16 {
                let cache = beacon::CacheInfo {
                    nonce: 5,
                    rent_to,
                    slot: 1,
                };
                let info = beacon::AnchorInfo {
                    a: 0,
                    slot: 1,
                    round: 1,
                    rent_to,
                    cache: cached.then_some(cache),
                    archived,
                };
                k.beacon.anchors.insert((bell, region), info);
                // (keeper-rent: those a catch-up has posted, too)
                if !cached {
                    k.beacon.late.insert((bell + 1, region), info);
                }
            }
        }
        k.archive.archived_bells = 40;
        k.see_world();
        let w = &k.health.world;
        let turn = health::turn_cost(16, 3, w.per_byte);
        let comes = w.back.values().sum::<u64>();
        // (three turns have still to pay for their archives)
        assert_eq!(comes, 2 * turn.held - 3 * turn.archives);
        assert_eq!(w.gave * 2, 5 * turn.held, "two turns and a half");
        assert_eq!(w.archive_turns, health::ARCHIVE_TURNS, "no season read");
    }

    // --- keeper-reserve: a top-up reaches the writes that need it ---

    /// `n` writes of `kind`, each a memo of its own.
    fn put_writes(k: &mut fkc::FkcKeeper, kind: &'static str, class: Class, n: u32) {
        let memo = Address::new_from_array([0x77; 32]);
        for i in 0..n {
            let text = format!("{kind} {i}").into_bytes();
            k.engine.ensure(
                WriteSpec {
                    key: format!("{kind}:{i}:0"),
                    kind,
                    tag: tag::POST_BEACON,
                    class,
                    bell: Some(i),
                    region: Some(0),
                    build: Arc::new(move |_| {
                        vec![solana_instruction::Instruction::new_with_bytes(
                            memo,
                            &text,
                            vec![],
                        )]
                    }),
                    deadline_slot: None,
                    not_before_slot: 0,
                    fixed_payer: None,
                },
                fkc::SLOT,
            );
        }
    }

    /// One send pass: `(sent, unfunded)`, and who paid.
    async fn send_once(k: &mut fkc::FkcKeeper) -> ((usize, usize), Vec<Address>) {
        let before = k.port.inner.sent.lock().unwrap().len();
        let mut r = crate::engine::StepReport::default();
        k.engine
            .send(
                &k.port,
                &mut k.payers,
                k.journal.as_ref(),
                fkc::SLOT,
                &mut r,
            )
            .await;
        assert!(r.send_errors.is_empty(), "{:?}", r.send_errors);
        let paid = k.port.inner.sent.lock().unwrap()[before..]
            .iter()
            .map(|t| t.message.account_keys[0])
            .collect();
        ((r.sent, r.unfunded), paid)
    }

    /// Every System transfer sent so far lands: the money moves and its
    /// status is there.
    fn land_transfers(k: &fkc::FkcKeeper, slot: u64) {
        let mut statuses = k.port.inner.statuses.lock().unwrap();
        let mut accounts = k.port.inner.accounts.lock().unwrap();
        for t in k.port.inner.sent.lock().unwrap().iter() {
            let sig = fclient::tx::signature(t);
            if statuses.contains_key(&sig) {
                continue;
            }
            let keys = &t.message.account_keys;
            for ix in &t.message.instructions {
                if keys[ix.program_id_index as usize] != fclient::addr::system_program() {
                    continue;
                }
                let lamports = u64::from_le_bytes(ix.data[4..12].try_into().unwrap());
                let mut add = |i: usize, by: i64| {
                    let a = accounts.get_mut(&keys[ix.accounts[i] as usize]).unwrap();
                    a.lamports = a.lamports.checked_add_signed(by).expect("enough money");
                };
                add(0, -(lamports as i64) - 5_000);
                add(1, lamports as i64);
            }
            statuses.insert(
                sig,
                Status {
                    slot,
                    err: None,
                    code: None,
                },
            );
        }
    }

    /// A [`devnet_keeper`] without the two lines that park money.
    fn reserve_keeper(each: u64) -> fkc::FkcKeeper {
        let mut k = devnet_keeper(each);
        k.cfg.reveal_floor = None;
        k.cfg.send_spare_lamports = 0;
        k
    }

    /// One funder a little short of a top-up stopped payer care for good:
    /// the planned transfer could not be signed, stayed pending, and while
    /// one is pending no balance is read again. Money sent to the funders
    /// afterwards was not seen until a restart.
    #[tokio::test(start_paused = true)]
    async fn fkc_reserve_money_sent_later_is_seen_without_a_restart() {
        // Each turn wallet needs 26 M lamports; a funder has 26.1 M, less
        // than the 32.2 M the old spare made every signer keep.
        let mut k = devnet_keeper(26_100_000);
        for d in &k.payers.delay.keys {
            k.port.inner.put(d.pubkey(), fkc::CarePort::sys(49_000_000));
        }
        for r in &k.payers.reveal.keys {
            k.port.inner.put(r.pubkey(), fkc::CarePort::sys(54_000_000));
        }
        k.start().await.unwrap();
        k.tick().await.unwrap();
        land_transfers(&k, fkc::SLOT);
        // The operator pays the funders.
        for f in &k.payers.funders.keys {
            k.port
                .inner
                .put(f.pubkey(), fkc::CarePort::sys(1_000_000_000));
        }
        for i in 1..=4u64 {
            let slot = fkc::SLOT + i * 200;
            k.port.inner.set_clock(slot, 1_000_000 + i as i64 * 80);
            k.tick().await.unwrap();
            land_transfers(&k, slot);
        }
        let accounts = k.port.inner.accounts.lock().unwrap();
        let low = k
            .payers
            .delay
            .keys
            .iter()
            .filter(|d| accounts[&d.pubkey()].lamports < 50_000_000)
            .count();
        assert_eq!(low, 0, "turn wallets still below their floor");
    }

    /// The other way into the same stop: the funder's money goes away
    /// between the plan and the send. The top-up is dropped, and the next
    /// care pass plans from what is there.
    #[tokio::test(start_paused = true)]
    async fn fkc_reserve_a_top_up_nobody_can_send_is_planned_again() {
        let mut k = reserve_keeper(1_000_000_000);
        k.start().await.unwrap();
        assert!(k.plan_care(fkc::SLOT) > 0);
        for f in k
            .payers
            .funders
            .keys
            .iter()
            .map(|f| f.pubkey())
            .collect::<Vec<_>>()
        {
            k.payers.set_balance(f, 400_000);
        }
        let ((sent, unfunded), _) = send_once(&mut k).await;
        assert_eq!(sent, 0);
        assert!(unfunded > 0);
        assert!(!k.engine.care_unresolved(), "nothing is in flight");
        assert_eq!(k.engine.unpaid(), BTreeMap::new());
        // The balances on the chain are the old ones: read again, sent.
        k.port.inner.set_clock(fkc::SLOT + 200, 1_000_080);
        k.tick().await.unwrap();
        assert!(!k.port.inner.sent.lock().unwrap().is_empty());
    }

    /// A march is revealed as long as any wallet of the keeper can pay for
    /// it, and a turn's writes never touch the march wallets' money.
    #[tokio::test(start_paused = true)]
    async fn fkc_reserve_a_march_is_revealed_while_any_wallet_can_pay() {
        for only_reveal in [false, true] {
            a_march_is_revealed_while_any_wallet_can_pay(only_reveal).await;
        }
    }

    /// `only_reveal`: a keeper with that role alone, as anybody may run one
    /// beside the world's own. It did not read the rent and sent each Reveal
    /// from a wallet that could pay the fee.
    async fn a_march_is_revealed_while_any_wallet_can_pay(only_reveal: bool) {
        let mut k = reserve_keeper(1_000_000_000);
        if only_reveal {
            k.cfg.roles = vec!["reveal".into()];
        }
        k.start().await.unwrap();
        let march = k.payers.reveal.addresses();
        let turns = k.payers.delay.addresses();
        let funders: Vec<Address> = k.payers.funders.keys.iter().map(|f| f.pubkey()).collect();
        fn set(k: &mut fkc::FkcKeeper, who: &[Address], lamports: u64) {
            for a in who {
                k.payers.set_balance(*a, lamports);
            }
        }
        // Less than a wallet's own minimum and one signature.
        const EMPTY: u64 = 330_000;
        // Pays for a skip, not for the accounts a Reveal creates.
        const SHORT: u64 = 1_000_000;
        // March wallets that can pay do.
        set(&mut k, &march, 5_000_000);
        set(&mut k, &turns, 5_000_000);
        set(&mut k, &funders, 5_000_000);
        put_writes(&mut k, "reveal", Class::W, 3);
        let (n, paid) = send_once(&mut k).await;
        assert_eq!(n, (3, 0));
        assert!(paid.iter().all(|a| march.contains(a)));
        assert_eq!(k.engine.march_borrowed, 0);
        // They cannot: a turn wallet pays.
        set(&mut k, &march, SHORT);
        put_writes(&mut k, "exp-reveal", Class::W, 3);
        let (n, paid) = send_once(&mut k).await;
        assert_eq!(n, (3, 0));
        assert!(paid.iter().all(|a| turns.contains(a)));
        assert_eq!(k.engine.march_borrowed, 3);
        // Nor can those: a funder pays.
        set(&mut k, &turns, SHORT);
        put_writes(&mut k, "wide-reveal", Class::W, 2);
        let (n, paid) = send_once(&mut k).await;
        assert_eq!(n, (2, 0));
        assert!(paid.iter().all(|a| funders.contains(a)));
        // Full march wallets, empty turn wallets: a turn's writes wait and
        // are said; nothing of theirs is taken from the marches.
        set(&mut k, &march, 50_000_000);
        set(&mut k, &turns, EMPTY);
        put_writes(&mut k, "skip", Class::D, 2);
        let (n, paid) = send_once(&mut k).await;
        assert_eq!((n, paid.len()), ((0, 2), 0));
        assert_eq!(k.engine.unpaid(), BTreeMap::from([("skip", 2)]));
    }

    /// A start that cannot read the cluster's rent leaves it to the passes. A
    /// keeper that only reveals marches never read it there, and took a
    /// Reveal's rent for 0 for as long as it ran.
    #[tokio::test(start_paused = true)]
    async fn fkc_reserve_a_keeper_that_only_reveals_reads_the_rent() {
        let mut k = reserve_keeper(1_000_000_000);
        k.cfg.roles = vec!["reveal".into()];
        let sysvar = fclient::rent::rent_sysvar();
        k.port.inner.accounts.lock().unwrap().remove(&sysvar);
        k.start().await.unwrap();
        assert!(k.engine.rent.is_none());
        put_rent(&k, 2_575);
        k.port.inner.set_clock(fkc::SLOT + 1, 1_000_001);
        k.tick().await.unwrap();
        assert!(k.engine.rent.is_some());
    }

    /// Each write keeps back what it creates itself: a wallet with little
    /// money still pays for a turn's skips and seeds, only the archive needs
    /// a full one, and what a version may take counts as taken at once.
    #[tokio::test(start_paused = true)]
    async fn fkc_reserve_each_write_keeps_back_what_it_creates() {
        let mut k = reserve_keeper(1_000_000_000);
        k.start().await.unwrap();
        let turns = k.payers.delay.addresses();
        for a in &turns {
            k.payers.set_balance(*a, 10_000_000);
        }
        put_writes(&mut k, "skip", Class::D, 2);
        put_writes(&mut k, "seed", Class::D, 2);
        put_writes(&mut k, "archive", Class::D, 1);
        let (n, _) = send_once(&mut k).await;
        assert_eq!(n, (4, 1));
        assert_eq!(k.engine.unpaid(), BTreeMap::from([("archive", 1)]));
        k.payers.set_balance(turns[7], 17_500_000);
        let (n, paid) = send_once(&mut k).await;
        assert_eq!((n, paid), ((1, 0), vec![turns[7]]));
        // 17.5 M less the archive's 16.15 M and the fee.
        assert!(k.payers.balance(&turns[7]) < 1_350_000);
    }

    /// Only the first batch of a region's half day creates the archive. The
    /// others bring rent back for a fee, and a keeper short of money needs
    /// exactly those.
    #[tokio::test(start_paused = true)]
    async fn fkc_reserve_only_the_first_archive_of_a_half_day_needs_a_full_wallet() {
        let mut k = reserve_keeper(0);
        for d in &k.payers.delay.keys {
            k.port.inner.put(d.pubkey(), fkc::CarePort::sys(10_000_000));
        }
        // Region 3's archive of the first half day is on the chain.
        let (program, there) = (k.addrs.program, k.addrs.archive(3, 0));
        k.port
            .inner
            .put(there, crate::testkit::acct(program, vec![]));
        let due = |k: &mut fkc::FkcKeeper, bell: u32, region: u8| {
            let rent_to = Address::new_from_array([region; 32]);
            let info = beacon::AnchorInfo {
                a: 0,
                slot: 1,
                round: 1,
                rent_to,
                cache: Some(beacon::CacheInfo {
                    nonce: 7,
                    rent_to,
                    slot: 2,
                }),
                archived: false,
            };
            k.beacon.anchors.insert((bell, region), info);
        };
        due(&mut k, 5, 3);
        due(&mut k, 5, 4);
        k.start().await.unwrap();
        k.tick().await.unwrap();
        assert!(k.engine.first_slot("archive:3:0:5").is_some());
        assert_eq!(k.engine.first_slot("archive:4:0:5"), None);
        assert_eq!(k.engine.unpaid(), BTreeMap::from([("archive", 1)]));
        // One full wallet pays for region 4's archive; the next bells of
        // both regions need none.
        let full = k.payers.delay.keys[0].pubkey();
        k.port.inner.put(full, fkc::CarePort::sys(17_500_000));
        for i in 1..=3u64 {
            land_transfers(&k, fkc::SLOT);
            k.port.inner.put(
                full,
                fkc::CarePort::sys(if i == 1 { 17_500_000 } else { 10_000_000 }),
            );
            if i == 2 {
                due(&mut k, 6, 3);
                due(&mut k, 6, 4);
            }
            let slot = fkc::SLOT + i * 200;
            k.port.inner.set_clock(slot, 1_000_000 + i as i64 * 80);
            k.tick().await.unwrap();
            if i == 1 {
                assert!(k.engine.first_slot("archive:4:0:5").is_some());
            }
        }
        assert_eq!(k.archive.archived_bells, 4);
        assert_eq!(k.engine.unpaid(), BTreeMap::new());
    }

    /// A top-up on its way is not missing from the wallet it goes to, nor
    /// gone from the whole. Counted so, a keeper that had just been refilled
    /// called itself short of money until the last one had landed.
    #[tokio::test(start_paused = true)]
    async fn fkc_reserve_money_on_its_way_is_not_missing() {
        // 4 SOL for wallets that want 3.3.
        let mut k = reserve_keeper(1_000_000_000);
        k.start().await.unwrap();
        let of = |k: &fkc::FkcKeeper| k.health.funding.clone().unwrap();
        let before = of(&k);
        assert_eq!(before.money.short_by(), 0);
        k.tick().await.unwrap();
        assert!(k.engine.care_unresolved(), "nothing has landed");
        let sent = k.port.inner.sent.lock().unwrap().len() as u64;
        assert!(sent >= 48, "{sent}");
        let on_the_way = of(&k);
        assert_eq!(on_the_way.money.short_by(), 0);
        assert_eq!(
            before.money.total() - on_the_way.money.total(),
            5_000 * sent,
            "only the fees are gone"
        );
        // But nobody can pay from money that has not arrived (the march
        // wallets get theirs first).
        assert_eq!(on_the_way.money.reveal.can_pay, 0);
        // Landed and read again: the same sum. (One call sends 48 of the 182
        // transfers, and the balances are read once the last has landed.)
        let mut i = 0;
        while k.engine.care_unresolved() {
            land_transfers(&k, fkc::SLOT + i * 200);
            i += 1;
            assert!(i < 8, "the plan goes out and lands");
            let now = 1_000_000 + i as i64 * 80;
            k.port.inner.set_clock(fkc::SLOT + i * 200, now);
            k.tick().await.unwrap();
        }
        let sent = k.port.inner.sent.lock().unwrap().len() as u64;
        assert_eq!(sent, 182);
        let landed = of(&k);
        assert_eq!(before.money.total() - landed.money.total(), 5_000 * sent);
        assert_eq!(landed.money.reveal.can_pay, 150);
        assert_eq!(landed.money.delay.can_pay, 32);
    }

    /// The first start without the old lines sweeps 150 march wallets, and
    /// one call sends 48. The others go out beside the first reading of the
    /// feed: left to the end of it, they kept anybody from topping up the
    /// turn wallets for hours.
    #[tokio::test(start_paused = true)]
    async fn fkc_reserve_the_sweeps_of_a_restart_do_not_wait_for_the_feed() {
        let mut k = reserve_keeper(0);
        k.port.feed_for = fkc::FEED_FOR;
        for r in &k.payers.reveal.keys {
            k.port.inner.put(r.pubkey(), fkc::CarePort::sys(54_000_000));
        }
        k.start().await.unwrap();
        k.tick().await.unwrap();
        assert!(k.port.t0.elapsed() >= fkc::FEED_FOR);
        let sends = k.port.sends.lock().unwrap().clone();
        let soon = sends.iter().filter(|s| s.0 <= Duration::from_secs(120));
        assert_eq!(soon.count(), 150);
    }

    /// A floor fills a wallet to what one write of its pool needs, also when
    /// `keeper.toml` still has a spare: a march wallet that care leaves alone
    /// must be able to sign a Reveal.
    #[tokio::test(start_paused = true)]
    async fn fkc_reserve_a_wallet_at_its_floor_can_pay() {
        for spare in [0, 31_861_760] {
            let mut k = devnet_keeper(1_000_000_000);
            k.cfg.reveal_floor = None;
            k.cfg.delay_floor = 1;
            k.cfg.send_spare_lamports = spare;
            k.start().await.unwrap();
            let needs = k.engine.wallet_needs();
            let (march, turn) = (k.payers.reveal.floor, k.payers.delay.floor);
            assert!(march >= needs.march, "{spare}: {march} {needs:?}");
            assert!(turn >= needs.turn, "{spare}: {turn} {needs:?}");
        }
    }

    /// The same 10 SOL. With the two old lines most of it goes into march
    /// wallets and the rest is said to last hours; without them it lasts
    /// days, the keeper names the lines, and money parked before comes back
    /// by itself.
    #[tokio::test(start_paused = true)]
    async fn fkc_reserve_the_same_money_lasts_days_without_the_old_lines() {
        let mut old = devnet_keeper(2_500_000_000);
        old.start().await.unwrap();
        let mut new = reserve_keeper(2_500_000_000);
        new.start().await.unwrap();
        let of = |k: &fkc::FkcKeeper| k.health.funding.clone().unwrap();
        let (a, b) = (of(&old), of(&new));
        assert_eq!(a.level, health::Level::Critical);
        assert!(a.days_left < 0.5, "{}", a.days_left);
        assert_eq!(b.level, health::Level::Ok);
        assert!(b.days_left > 3.0, "{}", b.days_left);
        assert_eq!(b.money.short_by(), 0);
        let said = |k: &fkc::FkcKeeper, w: &str| k.health.lines.iter().any(|l| l.contains(w));
        assert!(said(
            &old,
            "keeper.toml: reveal_floor = 36000000 fills each march wallet to 0.054 SOL where 0.006 is enough"
        ));
        assert!(said(&old, "keeper.toml: send_spare_lamports = 31861760 "));
        assert!(!said(&new, "keeper.toml: "));
        // Wallets filled under the old lines: swept down to what a march
        // needs.
        for a in new.payers.reveal.addresses() {
            new.payers.set_balance(a, 54_000_000);
        }
        let march = new.payers.reveal.addresses();
        let back: u64 = new
            .payers
            .care_plan(new.engine.wallet_minimum())
            .iter()
            .filter(|t| march.contains(&t.from))
            .map(|t| t.lamports)
            .sum();
        assert!(back > 7_000_000_000, "{back}");
    }

    /// verify-pr290 (break V4): a care-only poll (`Engine::poll_kind`)
    /// reads and settles only the care orphans; every other restart-adopted
    /// orphan stays tracked for the next full poll.
    #[tokio::test(start_paused = true)]
    async fn v290_care_only_poll_keeps_the_other_orphans() {
        let port = fkc::CarePort::new(Duration::ZERO, None);
        let mut k = fkc::keeper(
            port,
            fkc::stuck_journal(3, 5),
            1_000_000_000_000,
            fkc::RENT_FLOOR,
        );
        k.start().await.unwrap();
        assert_eq!(k.engine.unresolved_of_kind("anchor"), 5);
        assert_eq!(k.engine.unresolved_of_kind(PAYER_CARE_KIND), 3);
        k.engine
            .poll_kind(&k.port, k.journal.as_ref(), fkc::SLOT, PAYER_CARE_KIND)
            .await;
        assert_eq!(k.engine.unresolved_of_kind("anchor"), 5);
        // Past validity, after the history gate: the care rows settle as
        // never landed, the anchors are still tracked.
        k.port.height.store(
            fkc::past_old_validity(),
            std::sync::atomic::Ordering::SeqCst,
        );
        tokio::time::advance(fclient::rpc::HISTORY_EVERY).await;
        k.engine
            .poll_kind(&k.port, k.journal.as_ref(), fkc::SLOT, PAYER_CARE_KIND)
            .await;
        assert_eq!(k.engine.unresolved_of_kind(PAYER_CARE_KIND), 0);
        assert_eq!(k.engine.never_landed, 3);
        assert_eq!(
            k.engine.unresolved_of_kind("anchor"),
            5,
            "the other orphans wait for the next full poll"
        );
        // The next full poll still reads them.
        tokio::time::advance(fclient::rpc::HISTORY_EVERY).await;
        k.engine.poll(&k.port, k.journal.as_ref(), fkc::SLOT).await;
        assert_eq!(k.engine.unresolved_of_kind("anchor"), 0);
        assert_eq!(k.engine.never_landed, 8);
    }

    /// verify-pr290 (break V5): a payer that can pay one signature fee on
    /// top of its reserve but not the version's real (priority) fee is not
    /// asked to sign; the write waits.
    #[tokio::test(start_paused = true)]
    async fn v290_payer_short_of_the_real_fee_signs_nothing() {
        let port = fkc::CarePort::new(Duration::ZERO, None);
        let mut k = fkc::keeper(
            port,
            Journal::open(std::path::Path::new(":memory:")).unwrap(),
            0,
            fkc::RENT_FLOOR,
        );
        k.start().await.unwrap();
        k.engine.payer_reserve = fkc::RENT_FLOOR;
        let marginal = fkc::RENT_FLOOR + fclient::fees::LAMPORTS_PER_SIGNATURE;
        for d in k.port.delay.clone() {
            k.payers.set_balance(d, marginal);
        }
        let memo = Address::new_from_array([0x77; 32]);
        for i in 0..10u8 {
            k.engine.ensure(
                WriteSpec {
                    key: format!("anchor:{i}:0"),
                    kind: "anchor",
                    tag: tag::POST_BEACON,
                    class: Class::D,
                    bell: Some(i as u32),
                    region: Some(0),
                    build: Arc::new(move |_| {
                        vec![solana_instruction::Instruction::new_with_bytes(
                            memo,
                            &[i],
                            vec![],
                        )]
                    }),
                    deadline_slot: None,
                    not_before_slot: 0,
                    fixed_payer: None,
                },
                fkc::SLOT,
            );
        }
        let mut r = crate::engine::StepReport::default();
        k.engine
            .send(
                &k.port,
                &mut k.payers,
                k.journal.as_ref(),
                fkc::SLOT,
                &mut r,
            )
            .await;
        assert_eq!((r.sent, r.unfunded), (0, 10));
        assert!(k.port.inner.sent.lock().unwrap().is_empty());
        assert_eq!(k.engine.pending_len(), 10);
        // One payer with the real fee: every write goes out from it, and
        // each fee was above one signature (the first check alone passes).
        let rich = k.payers.delay.keys[3].pubkey();
        k.payers.set_balance(rich, fkc::RENT_FLOOR + 1_000_000);
        let mut r = crate::engine::StepReport::default();
        k.engine
            .send(
                &k.port,
                &mut k.payers,
                k.journal.as_ref(),
                fkc::SLOT + 1,
                &mut r,
            )
            .await;
        assert_eq!((r.sent, r.unfunded), (10, 0));
        for t in k.port.inner.sent.lock().unwrap().iter() {
            assert_eq!(t.message.account_keys[0], rich);
        }
        for a in k.journal.as_ref().unwrap().in_flight().unwrap() {
            assert!(
                a.fee > fclient::fees::LAMPORTS_PER_SIGNATURE,
                "fee {}",
                a.fee
            );
        }
    }

    // ---- test-gaps-6 (#282): payer care around a restart and a long tick.
    // keeper-test-seam: key-free (fake payer signers, public drand info), so
    // PR CI runs them (`-- test_gaps_6_`).

    /// keeper-test-seam: key-free (fake payer signers, public drand info).
    type Tg6Keeper =
        Keeper<crate::testkit::FakePort, crate::testkit::PublicDrand, crate::testkit::FakeSigner>;

    /// An S1 world account (the ABI's world header, status SEEDED), built as in
    /// `cq_keeper_follows_the_season_abi`.
    fn tg6_world_bytes() -> Vec<u8> {
        use fclient::abi::layout::{h, season as ls};
        let mut d = vec![0u8; fclient::abi::size::SEASON];
        crate::testkit::put(&mut d, 0, fclient::abi::magic::SEASON);
        crate::testkit::put(
            &mut d,
            h::LAYOUT_VERSION,
            &abi::LAYOUT_VERSION_V2.to_le_bytes(),
        );
        d[ls::STATUS] = status::SEEDED;
        crate::testkit::put(
            &mut d,
            ls::PROGRAM_VERSION,
            &abi::PROGRAM_VERSION_S1.to_le_bytes(),
        );
        crate::testkit::put(&mut d, ls::END_BELL, &1_008u32.to_le_bytes());
        let cq = frontier_abi::v2::presets::MC_TEST.cq.to_bytes();
        let o = frontier_abi::v2::presets::SEASON_CQ_OFFSET;
        d[o..o + cq.len()].copy_from_slice(&cq);
        d
    }

    const TG6_SLOT: u64 = 1_000;
    /// The delay payers sit at the rent-exempt minimum (11-26 21:04).
    const TG6_RENT_FLOOR: u64 = 650_240;

    /// A keeper with the `archive` role (so every tick pulls the feed, as
    /// keeper A's first tick re-read the program's history for ≈ 110 min on
    /// 11-27), funders full, reveal payers full, every delay payer at the
    /// rent floor.
    fn tg6_keeper(journal: Journal) -> Tg6Keeper {
        let program = Address::new_from_array([0x5f; 32]);
        let mut cfg = KeeperConfig::new(program, 7, Address::new_from_array([0xbe; 32]));
        cfg.roles = vec!["archive".into()];
        let k = Keeper::with_payer_keys(
            cfg,
            crate::testkit::FakePort::default(),
            crate::testkit::PublicDrand,
            Some(journal),
            crate::testkit::FakeSigner::payer,
        )
        .unwrap();
        k.port.put(
            k.addrs.season,
            crate::testkit::acct(program, tg6_world_bytes()),
        );
        let sys = |lamports| fclient::ports::Account {
            lamports,
            data: vec![],
            owner: fclient::addr::system_program(),
            executable: false,
        };
        for f in &k.payers.funders.keys {
            k.port.put(f.pubkey(), sys(1_000_000_000_000));
        }
        for r in &k.payers.reveal.keys {
            k.port.put(r.pubkey(), sys(k.payers.reveal.floor * 3 / 2));
        }
        for d in &k.payers.delay.keys {
            k.port.put(d.pubkey(), sys(TG6_RENT_FLOOR));
        }
        k.port.set_clock(TG6_SLOT, 1_000_000);
        k
    }

    /// Indexes (into `port.sent`) of the System transfers that top up a
    /// delay payer.
    fn tg6_delay_top_ups(k: &Tg6Keeper) -> Vec<usize> {
        let delay: BTreeSet<Address> = k.payers.delay.keys.iter().map(|x| x.pubkey()).collect();
        let sys = fclient::addr::system_program();
        k.port
            .sent
            .lock()
            .unwrap()
            .iter()
            .enumerate()
            .filter(|(_, t)| {
                let keys = &t.message.account_keys;
                t.message.instructions.iter().any(|ix| {
                    keys[ix.program_id_index as usize] == sys
                        && ix.data.first() == Some(&2)
                        && ix
                            .accounts
                            .get(1)
                            .is_some_and(|a| delay.contains(&keys[*a as usize]))
                })
            })
            .map(|(i, _)| i)
            .collect()
    }

    /// The journal of a keeper whose last care transfer never reached the
    /// chain (signed with a hash now 301 blocks past its validity).
    fn tg6_dropped_care_journal() -> Journal {
        let journal = Journal::open(std::path::Path::new(":memory:")).unwrap();
        let mut a = recovery_attempt(Signature::from([0x62; 64]).to_string());
        a.kind = PAYER_CARE_KIND.into();
        a.object_key = "care:funder:delay:900".into();
        a.payer = Address::new_from_array([0x63; 32]).to_string();
        a.sent_slot = 900;
        a.first_valid_slot = 900;
        a.last_valid_block_height = Some(10_000);
        journal.record_attempt(&a).unwrap();
        journal
    }

    fn tg6_dropped(k: &Tg6Keeper) {
        use std::sync::atomic::Ordering::SeqCst;
        k.port.absent_unknown.store(true, SeqCst);
        k.port.valid_height.store(
            10_000
                + crate::engine::EXPIRED_MARGIN_BLOCKS
                + 1
                + crate::engine::BLOCKHASH_VALID_BLOCKS,
            SeqCst,
        );
    }

    /// #282 end to end at the Keeper: a restart adopts a care transfer that
    /// never landed; the poll proves it (history `null`, chain past validity
    /// + 300), journals it `superseded`, and the delay payers are topped up
    /// again (by the next tick at the latest; since fix-keeper-care in that
    /// same tick, so the new top-ups are what is unresolved after it).
    #[tokio::test]
    async fn test_gaps_6_restart_with_a_dropped_care_transfer_tops_up_again() {
        let mut k = tg6_keeper(tg6_dropped_care_journal());
        tg6_dropped(&k);
        assert_eq!(k.start().await.unwrap(), 1);
        assert!(k.engine.care_unresolved());
        k.tick().await.unwrap();
        assert_eq!(k.engine.never_landed, 1);
        // verify-pr290: the tick's care runs after its poll and sends at
        // once, so the top-ups are already out (and in flight).
        assert_eq!(tg6_delay_top_ups(&k).len(), k.payers.delay.keys.len());
        assert!(k.engine.care_unresolved());
        let row = &k
            .journal
            .as_ref()
            .unwrap()
            .attempts_of("care:funder:delay:900")
            .unwrap()[0];
        assert_eq!(row.status, "superseded");
        k.port.set_clock(TG6_SLOT + 1, 1_000_400);
        k.tick().await.unwrap();
        let ups = tg6_delay_top_ups(&k);
        assert_eq!(
            ups.len(),
            k.payers.delay.keys.len(),
            "every delay payer at the rent floor gets a top-up"
        );
        assert_eq!(k.engine.never_landed, 1);
    }

    /// The first tick's care pass (planned at the tick's start) is sent in
    /// that same tick.
    #[tokio::test]
    async fn test_gaps_6_first_tick_care_is_sent_in_that_tick() {
        let mut k = tg6_keeper(Journal::open(std::path::Path::new(":memory:")).unwrap());
        k.start().await.unwrap();
        k.tick().await.unwrap();
        let planned = k.care_last.expect("care ran on the first tick").2;
        assert!(planned >= k.payers.delay.keys.len());
        assert_eq!(tg6_delay_top_ups(&k).len(), k.payers.delay.keys.len());
    }

    /// test-gaps-6 finding D-test-gaps-6-1 (fixed by fix-keeper-care, #290):
    /// `tick` evaluated the care gate BEFORE its poll, and the poll is where a
    /// dropped care transfer is proven never-landed. So a keeper restarted
    /// onto a provably dropped care transfer cannot top up in its first
    /// tick; on 11-27 that tick ran ≈ 110 min (the feed rebuild). Failed
    /// before #290.
    #[tokio::test]
    async fn test_gaps_6_proven_dropped_care_does_not_cost_a_whole_tick() {
        let mut k = tg6_keeper(tg6_dropped_care_journal());
        tg6_dropped(&k);
        k.start().await.unwrap();
        k.tick().await.unwrap();
        assert_eq!(k.engine.never_landed, 1, "proven in the first tick");
        assert!(
            !tg6_delay_top_ups(&k).is_empty(),
            "the delay payers at the rent floor are topped up in the same tick"
        );
    }

    /// test-gaps-6 finding D-test-gaps-6-2 (fixed by fix-keeper-care, #290):
    /// care was planned at the tick's start, but `payer-care` is not in the early
    /// send (`BEACON_KINDS`: anchor, anchor-multi, seed), so the top-ups go
    /// out only in the tick's final send, after the feed pull. On 11-27 the
    /// first tick planned care at 13:24 and the payers were refilled at
    /// 15:20, while that tick's anchors (paid by the same low delay payers)
    /// went out at once. This test states the expected behaviour (top-ups
    /// sent before the feed is read); failed before #290.
    #[tokio::test]
    async fn test_gaps_6_care_top_ups_go_out_before_the_feed_pull() {
        let mut k = tg6_keeper(Journal::open(std::path::Path::new(":memory:")).unwrap());
        k.start().await.unwrap();
        k.tick().await.unwrap();
        assert!(k.port.feed_calls.load(std::sync::atomic::Ordering::SeqCst) > 0);
        let at = k.port.send_feed_calls.lock().unwrap().clone();
        let ups = tg6_delay_top_ups(&k);
        assert!(!ups.is_empty());
        for i in ups {
            assert_eq!(at[i], 0, "top-up {i} was sent after {} feed reads", at[i]);
        }
    }
}
