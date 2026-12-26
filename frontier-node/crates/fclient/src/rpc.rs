//! JSON-RPC client and the `ChainPort` over it.
//!
//! `RpcPort::localnet(url, program)` also reads the ordered transaction feed
//! (`frontier_feed`); against a public RPC `feed` needs the
//! `getSignaturesForAddress` + `getTransaction` pager, `findex`'s `RpcPoll`,
//! so it reports `Unsupported` here: the herald (`--source rpc`) and the
//! keeper (`feed = "rpc"`, `keeper::clusterfeed`) wrap this port with it.
//! An `https://` URL is served through `crate::https` (B1).

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::Duration;

use base64::Engine;
use serde_json::{json, Value};
use solana_address::Address;
use solana_hash::Hash;

use crate::ports::{
    Account, ChainPort, ClockSysvar, Cursor, FeedScan, PortError, PortResult, Signature, SimResult,
    Status, TxRecord,
};

const B64: base64::engine::GeneralPurpose = base64::engine::general_purpose::STANDARD;

/// `maxSupportedTransactionVersion` of every transaction read (B5,
/// measured 2026-11-21: devnet carries **version 1** transactions, 15 of
/// the 33 in slot 523,600,000; with 0 the node refuses each one with
/// -32015, so a single v1 transaction that names the program stalled every
/// `getSignaturesForAddress` + `getTransaction` poller on it). The bytes of
/// a v0/v1 transaction are kept as served; `crate::tx::from_wire` decodes
/// legacy ones only, so to the decoders a v1 record is as undecodable as a
/// v0 one already was (it no longer stops the read).
pub const MAX_TX_VERSION: u8 = 1;

/// Carries a client's requests instead of HTTP (keeper-pace): a test's
/// model of a node, with its limits and delays, so the pacer, the retries
/// and the decoders above it run as they do against a real one. No
/// configuration sets it.
pub trait Wire: Send + Sync {
    /// One POST of `req` to `url`: the HTTP response once it has arrived.
    fn post<'a>(&'a self, url: &'a str, req: &'a Value) -> WireResponse<'a>;
}

/// What [`Wire::post`] gives back.
pub type WireResponse<'a> = std::pin::Pin<
    Box<dyn std::future::Future<Output = PortResult<crate::http::Response>> + Send + 'a>,
>;

pub struct RpcClient {
    pub url: String,
    /// Who carries the requests ([`Wire`], tests only); `None` (default):
    /// HTTP POSTs.
    pub wire: Option<Arc<dyn Wire>>,
    id: AtomicU64,
    max_response_bytes: Option<usize>,
    /// Options of an `https://` URL's POSTs (trust anchor, limits).
    pub https: crate::https::PostOpts,
    /// Spacing shared with other clients of the same endpoint (a public
    /// RPC's per-IP limit), `None`: unpaced (loopback).
    pub pacer: Option<Arc<Pacer>>,
    /// How often one call is tried again after an HTTP 429/503 (each try
    /// waits the pacer's penalty, at least the server's `Retry-After`).
    /// 0 (default): the 429 is the caller's error. [`RpcClient::with_pacer`]
    /// sets [`PUBLIC_RETRIES`] for an `https://` URL.
    pub retries: u32,
    /// The URLs after `url`, tried in order (v1-rpc-fallback,
    /// [`RpcClient::with_fallback`]); empty (default): `url` alone, exactly
    /// the client before the list.
    pub fallbacks: Vec<Fallback>,
    /// After calls left `url`, how long until a read tries it again
    /// ([`PRIMARY_RETRY_EVERY`]).
    pub primary_retry_every: Duration,
    /// The cluster guard ([`RpcClient::with_genesis_gate`], G-15); `None`
    /// (default): no URL is asked its genesis hash, the client as before.
    pub genesis: Option<Arc<crate::cluster::GenesisGate>>,
    /// Which URL calls start at, and since when it is not `url`.
    active: std::sync::Mutex<Active>,
}

/// What one URL of an [`RpcClient`] answered at start
/// ([`RpcClient::genesis_checks`]).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum GenesisCheck {
    /// Not asked (no gate, or a loopback URL without an explicit hash).
    NotAsked,
    /// The expected chain.
    Verified,
    /// Another chain: refused for the life of the process.
    Refused(String),
    /// No answer yet (URL-free kind): asked again before its first use.
    Unanswered(String),
}

/// One fallback URL of an [`RpcClient`]: its own pacer (its own per-IP
/// limit) and retries.
pub struct Fallback {
    pub url: String,
    pub pacer: Option<Arc<Pacer>>,
    pub retries: u32,
}

#[derive(Default)]
struct Active {
    /// 0: `url`; k: `fallbacks[k - 1]`.
    index: usize,
    /// When calls left `url` (cleared when it answers again).
    since: Option<std::time::Instant>,
    /// The last failover line (at most one per [`FAILOVER_LOG_EVERY`]).
    logged_at: Option<std::time::Instant>,
    /// Failovers not yet logged.
    unlogged: u64,
    /// The last "answers again" line (also at most one per
    /// [`FAILOVER_LOG_EVERY`], verify-pr813).
    back_logged_at: Option<std::time::Instant>,
}

/// After calls moved off the primary, the first read this long later tries
/// the primary again (v1-rpc-fallback; never a `sendTransaction`).
pub const PRIMARY_RETRY_EVERY: Duration = Duration::from_secs(60);

/// At most one failover log line per client per this long.
pub const FAILOVER_LOG_EVERY: Duration = Duration::from_secs(60);

/// Whether a call answered `e` on one URL goes on to the next
/// (v1-rpc-fallback). A JSON-RPC error is an answer (never). A read goes on
/// after a transport failure: [`PortError::Io`] (connect, timeout, reset),
/// any non-200 HTTP status (5xx, 429/503 once its retries are spent, 401/403
/// of an expired key), an undecodable body, a URL the client refuses.
/// `sendTransaction` goes on only after a 4xx: the endpoint refused the
/// request without passing it on. After an ambiguous failure (Io, 5xx, a
/// garbled answer) the transaction may have landed, and it is never sent
/// to a second URL in the same call; the caller (the keeper journals each
/// signature before sending and reconciles by signature) decides.
pub fn fails_over(method: &str, e: &PortError) -> bool {
    if method == "sendTransaction" {
        return matches!(e, PortError::Http(400..=499));
    }
    no_answer(e)
}

/// Whether `e` says the URL did not answer the call (transport, HTTP
/// status, undecodable body, refused URL), as opposed to a JSON-RPC error.
/// Such a failure never counts as the URL "answering" (verify-pr813), also
/// when the call is not sent on (an ambiguous `sendTransaction`).
fn no_answer(e: &PortError) -> bool {
    matches!(
        e,
        PortError::Io(_) | PortError::Http(_) | PortError::Decode(_) | PortError::Unsupported(_)
    )
}

/// Most fallback URLs [`parse_fallbacks`] accepts (4 URLs in all, as the
/// gateway's `--rpc-fallback`).
pub const MAX_FALLBACKS: usize = 3;

/// A `--rpc-fallback URL[,URL…]` value (herald): 0 ..= [`MAX_FALLBACKS`]
/// `http://` or checked `https://` URLs ([`crate::https::check_post_url`]),
/// none repeating `primary` or another (two pacers on one endpoint would
/// double its per-IP rate). Blank items are skipped (G-16): an empty,
/// whitespace-only or comma-only value is "no fallback" (`Ok(vec![])`, as
/// the gateway's `rpcFallbackList`: a systemd unit passes
/// `--rpc-fallback ${WYLLS_RPC_FALLBACK}` with the variable empty), and a
/// leading, trailing or doubled comma is not an error. Errors name a URL by
/// its position among the non-blank items and [`crate::https::redact`] only.
pub fn parse_fallbacks(primary: &str, list: &str) -> Result<Vec<String>, String> {
    let urls: Vec<String> = list
        .split(',')
        .map(str::trim)
        .filter(|u| !u.is_empty())
        .map(str::to_string)
        .collect();
    if urls.len() > MAX_FALLBACKS {
        return Err(format!(
            "--rpc-fallback: at most {MAX_FALLBACKS} comma-separated URLs ({} given)",
            urls.len()
        ));
    }
    for (i, u) in urls.iter().enumerate() {
        let n = i + 1;
        if u.starts_with("https://") {
            crate::https::check_post_url(u)
                .map_err(|e| format!("--rpc-fallback #{n} {}: {e}", crate::https::redact(u)))?;
        } else if u.starts_with("http://") {
            crate::http::split_url(u).map_err(|e| format!("--rpc-fallback #{n}: {e}"))?;
        } else {
            return Err(format!(
                "--rpc-fallback #{n} {}: not http(s)",
                crate::https::redact(u)
            ));
        }
        if u == primary || urls[..i].contains(u) {
            return Err(format!("--rpc-fallback #{n} repeats an earlier RPC URL"));
        }
    }
    Ok(urls)
}

/// A short, URL-free name of a failure (failover log lines).
fn failure_kind(e: &PortError) -> String {
    match e {
        PortError::Io(_) => "transport error".into(),
        PortError::Http(c) => format!("HTTP {c}"),
        PortError::Decode(_) => "undecodable answer".into(),
        PortError::Unsupported(_) => "refused URL".into(),
        PortError::Unavailable(_) => "another cluster's genesis hash".into(),
        _ => "error".into(),
    }
}

/// Retries of a paced `https://` client (B5, measured 2026-11-21: the
/// public devnet RPC allows about 10 calls of one method per 10 s per IP
/// and answers the 11th with 429 and `Retry-After: 10`; without a retry a
/// one-shot reader such as the verifier stopped at the 11th transaction).
pub const PUBLIC_RETRIES: u32 = 6;

/// Request spacing for one public RPC endpoint, shared by every client that
/// reads it from this process (devnet-readiness B2: the public devnet RPC
/// is rate-limited per IP). Each call waits for its turn (`min_gap` after
/// the previous one, whatever its method: the process's total request rate
/// never exceeds `1 / min_gap`).
///
/// Back-off (rpc-pacer-per-method): the public devnet RPC limits **per
/// method** (B5, measured 2026-11-21: about 10 calls of one method per 10 s
/// per IP, `Retry-After: 10`), so an HTTP 429 on method M pushes back only
/// the next calls of M, by a penalty = max(2 × M's previous, 500 ms,
/// `Retry-After`) capped at `max_penalty`, plus up to a quarter of jitter;
/// it clears on M's next 200. Other methods keep their turns at `min_gap`
/// (a getTransaction storm no longer freezes getAccountInfo /
/// getMultipleAccounts / the Clock read of the same process). A 503 (the
/// whole node is unavailable) and [`Pacer::throttled_for`] still push back
/// every method, as before. [`PacerScope::Process`] (or
/// `FCLIENT_PACER_SCOPE=process` in the environment when the pacer is
/// built) restores the old behaviour: every 429 pushes back every method.
///
/// Per-method minimum gaps (keeper-firstread-chunk, [`Pacer::with_gaps`]):
/// a method given its own gap G is also spaced G from its previous call of
/// the same method (turn start to turn start), waiting outside the turn
/// queue like a penalty so the other methods keep their `min_gap` turns. A
/// public node's per-method budget (devnet ≈ 10 calls per 10 s) is then
/// never exceeded in the first place: one `getTransaction` per 1,050 ms
/// reads ≈ 0.95 tx/s with no 429, where the 400 ms process gap read ≈ 0.58
/// tx/s (a 429 every ≈ 17 s, each costing `Retry-After: 10` + jitter).
///
/// Learned shares (keeper-pace, [`Pacer::learning`]): others behind the same
/// address use up that budget, too, and no fixed gap fits what they leave. A
/// method answered 429 makes for [`SHARE_FOR`] no more calls in
/// [`SHARE_SPAN`] than the endpoint had just taken from it (at least
/// [`SHARE_MIN`]). Then it goes freely until the next 429 says how many they
/// are now. A 429 within that time is a burst of somebody else's and says
/// nothing about the share. Without shares a keeper with a long backlog met
/// a 429 at about every tenth call and waited ten seconds or more each time.
#[derive(Debug)]
pub struct Pacer {
    pub min_gap: Duration,
    pub max_penalty: Duration,
    pub scope: PacerScope,
    /// Methods with their own minimum gap ([`Pacer::with_gaps`]).
    method_gaps: Vec<(String, Duration)>,
    /// Whether a 429 teaches it the method's share ([`Pacer::learning`]).
    learns: bool,
    /// The process-wide turn (FIFO: held across the gap wait).
    gap: tokio::sync::Mutex<Option<tokio::time::Instant>>,
    /// Penalties by method ([`ALL_METHODS`]: every method); never held
    /// across an `.await`.
    penalties: std::sync::Mutex<std::collections::BTreeMap<String, MethodState>>,
    /// HTTP requests made through this pacer (each retry counts).
    pub calls: AtomicU64,
    /// Of those, answered 429/503.
    pub throttles: AtomicU64,
}

/// What a 429 on one method pushes back.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PacerScope {
    /// Only that method (default).
    Method,
    /// Every method of the process (the pacer before rpc-pacer-per-method).
    Process,
}

impl PacerScope {
    /// `FCLIENT_PACER_SCOPE`: `process` → [`PacerScope::Process`], anything
    /// else (or unset) → [`PacerScope::Method`].
    pub fn from_env() -> PacerScope {
        match std::env::var("FCLIENT_PACER_SCOPE").as_deref() {
            Ok("process") => PacerScope::Process,
            _ => PacerScope::Method,
        }
    }
}

/// The penalty key that applies to every method (503, [`Pacer::throttled_for`],
/// any 429 under [`PacerScope::Process`]).
pub const ALL_METHODS: &str = "*";

/// At most one throttle log line per method per this long.
pub const THROTTLE_LOG_EVERY: Duration = Duration::from_secs(60);

/// What a learned share counts a method's calls over: the public devnet
/// RPC's ten seconds and a margin for the way there.
pub const SHARE_SPAN: Duration = Duration::from_millis(10_500);

/// A learned share is never less: half of the public devnet RPC's budget. A
/// neighbour's burst can leave nothing for a moment, and its 429 says that.
pub const SHARE_MIN: usize = 5;

/// A learned share is good for this long.
pub const SHARE_FOR: Duration = Duration::from_secs(120);

#[derive(Debug, Default, Clone)]
struct MethodState {
    penalty: Duration,
    until: Option<tokio::time::Instant>,
    calls: u64,
    throttles: u64,
    /// Throttles not yet logged, and when the last line was written.
    unlogged: u64,
    logged_at: Option<tokio::time::Instant>,
    /// The method's own gap is over at ([`Pacer::with_gaps`]).
    paced_until: Option<tokio::time::Instant>,
    /// Its turns in the last [`SHARE_SPAN`], without the ones answered 429
    /// ([`Pacer::learning`]).
    turns: std::collections::VecDeque<tokio::time::Instant>,
    /// Its learned share and until when it is good.
    share: Option<(usize, tokio::time::Instant)>,
}

impl MethodState {
    /// When the learned share has room for one more turn.
    fn share_until(&self, now: tokio::time::Instant) -> Option<tokio::time::Instant> {
        let (most, _) = self.share.filter(|(_, until)| now < *until)?;
        let over = self.turns.len().checked_sub(most)?;
        self.turns.get(over).map(|t| *t + SHARE_SPAN)
    }
}

/// One method's counters ([`Pacer::methods`]).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MethodStats {
    pub method: String,
    pub calls: u64,
    pub throttles: u64,
    pub penalty: Duration,
}

impl Pacer {
    /// A pacer of `min_gap` whose scope is [`PacerScope::from_env`].
    pub fn new(min_gap: Duration, max_penalty: Duration) -> Arc<Pacer> {
        Pacer::with_scope(min_gap, max_penalty, PacerScope::from_env())
    }

    /// [`Pacer::new`] with per-method gaps ([`Pacer::with_gaps`]) that also
    /// learns each method's share of the endpoint's budget (type note).
    pub fn learning(
        min_gap: Duration,
        max_penalty: Duration,
        gaps: &[(&str, Duration)],
    ) -> Arc<Pacer> {
        Arc::new(Pacer {
            learns: true,
            ..Pacer::build(min_gap, max_penalty, PacerScope::from_env(), gaps)
        })
    }

    pub fn with_scope(min_gap: Duration, max_penalty: Duration, scope: PacerScope) -> Arc<Pacer> {
        Pacer::with_gaps(min_gap, max_penalty, scope, &[])
    }

    /// [`Pacer::with_scope`] where each `(method, gap)` of `gaps` is also
    /// spaced `gap` from its own previous call (type note). A zero gap, or
    /// one not above `min_gap`, changes nothing for that method.
    pub fn with_gaps(
        min_gap: Duration,
        max_penalty: Duration,
        scope: PacerScope,
        gaps: &[(&str, Duration)],
    ) -> Arc<Pacer> {
        Arc::new(Pacer::build(min_gap, max_penalty, scope, gaps))
    }

    fn build(
        min_gap: Duration,
        max_penalty: Duration,
        scope: PacerScope,
        gaps: &[(&str, Duration)],
    ) -> Pacer {
        Pacer {
            min_gap,
            max_penalty: max_penalty.max(Duration::from_millis(1)),
            scope,
            method_gaps: gaps
                .iter()
                .filter(|(m, g)| *m != ALL_METHODS && *g > min_gap)
                .map(|(m, g)| (m.to_string(), *g))
                .collect(),
            learns: false,
            gap: tokio::sync::Mutex::new(None),
            penalties: std::sync::Mutex::new(Default::default()),
            calls: AtomicU64::new(0),
            throttles: AtomicU64::new(0),
        }
    }

    fn map(&self) -> std::sync::MutexGuard<'_, std::collections::BTreeMap<String, MethodState>> {
        self.penalties.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// When `method` may go next because of penalties (its own or the
    /// every-method one), its own gap or its learned share, if that is later
    /// than `now`.
    fn held_until(&self, method: &str, now: tokio::time::Instant) -> Option<tokio::time::Instant> {
        let m = self.map();
        [method, ALL_METHODS]
            .iter()
            .filter_map(|k| m.get(*k).and_then(|s| s.until))
            .chain(m.get(method).and_then(|s| s.paced_until))
            .chain(m.get(method).and_then(|s| s.share_until(now)))
            .filter(|u| *u > now)
            .max()
    }

    /// `method`'s own minimum gap ([`Pacer::with_gaps`]; zero: none).
    pub fn gap_of(&self, method: &str) -> Duration {
        self.method_gaps
            .iter()
            .find(|(m, _)| m == method)
            .map_or(Duration::ZERO, |(_, g)| *g)
    }

    /// Waits for a turn of any method (as [`Pacer::turn_for`] of a method
    /// that is never throttled on its own).
    pub async fn turn(&self) {
        self.turn_for(ALL_METHODS).await
    }

    /// Waits until `method`'s penalty (and the every-method one) is over,
    /// then for the process-wide turn: one `min_gap` after the previous
    /// call of any method, in arrival order. A penalized method waits
    /// outside the turn queue, so it does not hold up the others.
    pub async fn turn_for(&self, method: &str) {
        loop {
            if let Some(u) = self.held_until(method, tokio::time::Instant::now()) {
                tokio::time::sleep_until(u).await;
                continue;
            }
            let mut next = self.gap.lock().await;
            let now = tokio::time::Instant::now();
            if self.held_until(method, now).is_some() {
                // Throttled while queued: wait outside the queue again.
                continue;
            }
            if let Some(n) = next.filter(|n| *n > now) {
                tokio::time::sleep_until(n).await;
                if self
                    .held_until(method, tokio::time::Instant::now())
                    .is_some()
                {
                    // Throttled during the gap: the turn is not used.
                    continue;
                }
            }
            let at = tokio::time::Instant::now();
            *next = Some(at + self.min_gap);
            let own = self.gap_of(method);
            let mut m = self.map();
            let st = m.entry(method.to_string()).or_default();
            st.calls += 1;
            if !own.is_zero() {
                st.paced_until = Some(at + own);
            }
            if self.learns {
                while st.turns.front().is_some_and(|t| at - *t >= SHARE_SPAN) {
                    st.turns.pop_front();
                }
                st.turns.push_back(at);
            }
            return;
        }
    }

    /// The endpoint said "too many requests": every method waits a penalty.
    pub async fn throttled(&self) {
        self.throttled_for(None).await
    }

    /// [`Pacer::throttled`], waiting at least `retry_after` (the server's
    /// `Retry-After`, capped by `max_penalty`). Every method.
    pub async fn throttled_for(&self, retry_after: Option<Duration>) {
        self.penalize(ALL_METHODS, retry_after);
    }

    /// `method` was answered 429: under [`PacerScope::Method`] only its
    /// next calls wait the penalty; under [`PacerScope::Process`] every
    /// method's do.
    pub async fn throttled_method(&self, method: &str, retry_after: Option<Duration>) {
        let key = match self.scope {
            PacerScope::Method => method,
            PacerScope::Process => ALL_METHODS,
        };
        self.penalize(key, retry_after);
        if self.learns {
            // What the endpoint took in the span before the turn it refused.
            let now = tokio::time::Instant::now();
            let mut m = self.map();
            let st = m.entry(method.to_string()).or_default();
            st.turns.pop_back();
            if st.share.is_none_or(|(_, until)| now >= until) {
                st.share = Some((st.turns.len().max(SHARE_MIN), now + SHARE_FOR));
            }
        }
        self.note_throttle(method);
    }

    fn penalize(&self, key: &str, retry_after: Option<Duration>) -> Duration {
        let mut m = self.map();
        let st = m.entry(key.to_string()).or_default();
        st.penalty = (st.penalty * 2)
            .max(Duration::from_millis(500))
            .max(retry_after.unwrap_or_default())
            .min(self.max_penalty);
        // Jittered (verify-pr123): up to a quarter more, so clients of one
        // endpoint in other processes do not retry in lockstep.
        let until = tokio::time::Instant::now() + st.penalty + jitter(st.penalty / 4);
        st.until = Some(st.until.map_or(until, |n| n.max(until)));
        st.penalty
    }

    /// Counts a 429 of `method` and logs it, at most once per
    /// [`THROTTLE_LOG_EVERY`] per method (with how many were not logged).
    fn note_throttle(&self, method: &str) {
        let line = {
            let mut m = self.map();
            let shown = match self.scope {
                PacerScope::Method => m.get(method),
                PacerScope::Process => m.get(ALL_METHODS),
            }
            .map(|s| s.penalty)
            .unwrap_or_default();
            let st = m.entry(method.to_string()).or_default();
            st.throttles += 1;
            st.unlogged += 1;
            let now = tokio::time::Instant::now();
            let due = st
                .logged_at
                .is_none_or(|t| now.duration_since(t) >= THROTTLE_LOG_EVERY);
            due.then(|| {
                let n = std::mem::take(&mut st.unlogged);
                st.logged_at = Some(now);
                let who = match self.scope {
                    PacerScope::Method => "it alone waits",
                    PacerScope::Process => "every method waits",
                };
                let share = st.share.map_or(String::new(), |(most, _)| {
                    let span = SHARE_SPAN.as_secs();
                    format!(", then makes at most {most} calls in {span} s")
                });
                format!(
                    "fclient rpc: {method} throttled (429) x{n} since the last line; {who} {} ms",
                    shown.as_millis()
                ) + &share
            })
        };
        if let Some(l) = line {
            eprintln!("{l}");
        }
    }

    /// A call succeeded: the every-method penalty starts over.
    pub async fn ok(&self) {
        self.ok_for(ALL_METHODS).await
    }

    /// `method` was answered 200: its penalty starts over (and the
    /// every-method one, which a 200 proves over too).
    pub async fn ok_for(&self, method: &str) {
        let mut m = self.map();
        for k in [method, ALL_METHODS] {
            if let Some(s) = m.get_mut(k) {
                s.penalty = Duration::ZERO;
            }
        }
    }

    /// The largest current penalty of any method (tests, status).
    pub async fn penalty(&self) -> Duration {
        self.map()
            .values()
            .map(|s| s.penalty)
            .max()
            .unwrap_or_default()
    }

    /// `method`'s current penalty (the every-method one included).
    pub fn penalty_of(&self, method: &str) -> Duration {
        let m = self.map();
        [method, ALL_METHODS]
            .iter()
            .filter_map(|k| m.get(*k).map(|s| s.penalty))
            .max()
            .unwrap_or_default()
    }

    /// Per-method turns, 429s and current penalty (status pages).
    pub fn methods(&self) -> Vec<MethodStats> {
        self.map()
            .iter()
            .map(|(k, s)| MethodStats {
                method: k.clone(),
                calls: s.calls,
                throttles: s.throttles,
                penalty: s.penalty,
            })
            .collect()
    }
}

/// A random duration in `[0, max]` (no RNG dependency: the std hasher's
/// per-process random keys over the clock).
fn jitter(max: Duration) -> Duration {
    use std::hash::{BuildHasher, Hasher};
    if max.is_zero() {
        return Duration::ZERO;
    }
    let mut h = std::collections::hash_map::RandomState::new().build_hasher();
    h.write_u128(
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_or(0, |d| d.as_nanos()),
    );
    let ns = max.as_nanos().min(u64::MAX as u128) as u64;
    Duration::from_nanos(h.finish() % (ns + 1))
}

impl RpcClient {
    pub fn new(url: impl Into<String>) -> RpcClient {
        RpcClient {
            url: url.into(),
            wire: None,
            id: AtomicU64::new(1),
            max_response_bytes: None,
            https: crate::https::PostOpts::default(),
            pacer: None,
            retries: 0,
            fallbacks: Vec::new(),
            primary_retry_every: PRIMARY_RETRY_EVERY,
            genesis: None,
            active: Default::default(),
        }
    }

    /// Every URL of this client answers `getGenesisHash` as `gate` expects
    /// before its first use (`crate::cluster`, G-15): one extra call per
    /// asked URL per process (the gate is shared), on that URL's own pacer.
    /// A URL of another chain is never used: a read goes on to the next
    /// URL, and so does a `sendTransaction` (nothing was sent to it).
    pub fn with_genesis_gate(mut self, gate: Arc<crate::cluster::GenesisGate>) -> RpcClient {
        self.genesis = Some(gate);
        self
    }

    /// URL `i`'s endpoint (0: the primary; the primary's auth header never
    /// goes to a fallback).
    fn endpoint(&self, i: usize) -> (&str, &Option<Arc<Pacer>>, u32, crate::https::PostOpts) {
        match i {
            0 => (&self.url, &self.pacer, self.retries, self.https.clone()),
            _ => {
                let f = &self.fallbacks[i - 1];
                let opts = crate::https::PostOpts {
                    header: None,
                    ..self.https.clone()
                };
                (&f.url, &f.pacer, f.retries, opts)
            }
        }
    }

    /// URL `i` may be used: it is not asked ([`crate::cluster::Rule::Skip`]),
    /// or it answered the expected genesis hash (now, or before on any
    /// client of the gate). `Unavailable`: another chain, for good. Any
    /// other error: no answer, so nothing is remembered and it is asked
    /// again. Errors name the URL by position and host only.
    async fn gate(&self, i: usize) -> PortResult<()> {
        use crate::cluster::Rule;
        let Some(g) = &self.genesis else {
            return Ok(());
        };
        let (url, pacer, retries, opts) = self.endpoint(i);
        let rule = g.rule_for(url);
        if rule == Rule::Skip {
            return Ok(());
        }
        let refused = |why: String| {
            PortError::Unavailable(format!(
                "RPC #{i} ({}) refused: {why}",
                crate::https::redact(url)
            ))
        };
        if let Some(v) = g.verdict(url) {
            return v.map_err(refused);
        }
        let id = self.id.fetch_add(1, Ordering::Relaxed);
        let req = json!({"jsonrpc": "2.0", "id": id, "method": "getGenesisHash", "params": []});
        match self
            .call_at(url, pacer, retries, &opts, "getGenesisHash", &req, id)
            .await
        {
            Ok(Value::String(h)) => g.record(url, &h).map_err(refused),
            // No expectation: an endpoint without the method is used as
            // before the guard.
            Ok(_) | Err(PortError::Rpc { .. }) if rule == Rule::NotMainnet => {
                g.pass(url);
                Ok(())
            }
            Ok(_) => Err(PortError::Decode("getGenesisHash: not a hash".into())),
            Err(PortError::Rpc { code, .. }) => Err(PortError::Decode(format!(
                "getGenesisHash: JSON-RPC error {code}"
            ))),
            Err(e) => Err(e),
        }
    }

    /// Asks every URL its genesis hash now (the start of a process), in
    /// list order. Without a gate every entry is `NotAsked`.
    pub async fn genesis_checks(&self) -> Vec<GenesisCheck> {
        let mut out = Vec::new();
        for i in 0..=self.fallbacks.len() {
            let url = self.endpoint(i).0;
            let asked = self
                .genesis
                .as_ref()
                .is_some_and(|g| g.rule_for(url) != crate::cluster::Rule::Skip);
            out.push(match self.gate(i).await {
                Ok(()) if asked => GenesisCheck::Verified,
                Ok(()) => GenesisCheck::NotAsked,
                Err(PortError::Unavailable(why)) => GenesisCheck::Refused(why),
                Err(e) => GenesisCheck::Unanswered(failure_kind(&e)),
            });
        }
        out
    }

    /// The start-of-process guard of the herald and the keeper: `Err` (fail
    /// fast, URLs by position and host only) when any URL answers another
    /// chain; else the lines to log, one per URL that did not answer (it is
    /// asked again before its first use, and not used until it answers).
    pub async fn check_genesis_at_start(&self) -> Result<Vec<String>, String> {
        let urls = self.redacted_urls();
        let mut lines = Vec::new();
        for (i, c) in self.genesis_checks().await.into_iter().enumerate() {
            match c {
                GenesisCheck::Refused(why) => return Err(why),
                GenesisCheck::Unanswered(kind) => lines.push(format!(
                    "RPC #{i} ({}): no genesis hash yet ({kind}); it is asked again before its first use and not used until it answers the expected one",
                    urls[i]
                )),
                GenesisCheck::Verified | GenesisCheck::NotAsked => {}
            }
        }
        Ok(lines)
    }

    /// Adds `url` after the URLs already set (v1-rpc-fallback), on its own
    /// `pacer` (`None`: unpaced); an https one paced retries a 429/503
    /// [`PUBLIC_RETRIES`] times, as [`RpcClient::with_pacer`].
    pub fn with_fallback(mut self, url: impl Into<String>, pacer: Option<Arc<Pacer>>) -> RpcClient {
        let url = url.into();
        let retries = if pacer.is_some() && url.starts_with("https://") {
            PUBLIC_RETRIES
        } else {
            0
        };
        self.fallbacks.push(Fallback {
            url,
            pacer,
            retries,
        });
        self
    }

    /// Sends `h` with every request to the primary `url` (never to a
    /// fallback): a dedicated RPC's auth header instead of a key in the URL.
    pub fn with_header(mut self, h: crate::https::RpcHeader) -> RpcClient {
        self.https.header = Some(h);
        self
    }

    /// Every URL, primary first, as logs may show them
    /// ([`crate::https::redact`]).
    pub fn redacted_urls(&self) -> Vec<String> {
        std::iter::once(&self.url)
            .chain(self.fallbacks.iter().map(|f| &f.url))
            .map(|u| crate::https::redact(u))
            .collect()
    }

    /// The URL calls start at now (0: the primary).
    pub fn active_index(&self) -> usize {
        self.active.lock().unwrap_or_else(|e| e.into_inner()).index
    }

    /// Spaces this client's calls through `pacer` (shared per endpoint);
    /// an `https://` client also retries a 429/503 [`PUBLIC_RETRIES`]
    /// times (loopback clients keep 0: their tests see the 429).
    pub fn with_pacer(mut self, pacer: Arc<Pacer>) -> RpcClient {
        self.pacer = Some(pacer);
        if self.url.starts_with("https://") {
            self.retries = PUBLIC_RETRIES;
        }
        self
    }

    /// Sets [`RpcClient::retries`].
    pub fn with_retries(mut self, n: u32) -> RpcClient {
        self.retries = n;
        self
    }

    /// Trusts `ca` (a PEM file) instead of curl's store for `https://`
    /// (loopback tests with their own CA).
    pub fn with_cacert(mut self, ca: impl Into<std::path::PathBuf>) -> RpcClient {
        self.https.cacert = Some(ca.into());
        self
    }

    /// Opt-in cap on each response's HTTP wire bytes (headers and body).
    /// Replies must also have a matching JSON-RPC 2.0 response envelope.
    /// Construction stores configuration only; it performs no I/O.
    pub fn new_with_response_limit(url: impl Into<String>, max_bytes: usize) -> RpcClient {
        RpcClient {
            max_response_bytes: Some(max_bytes),
            ..RpcClient::new(url)
        }
    }

    pub async fn call(&self, method: &str, params: Value) -> PortResult<Value> {
        let id = self.id.fetch_add(1, Ordering::Relaxed);
        let req = json!({"jsonrpc": "2.0", "id": id, "method": method, "params": params});
        if self.fallbacks.is_empty() {
            // One URL: the client before v1-rpc-fallback, unchanged (the
            // cluster guard first, when one is set).
            self.gate(0).await?;
            return self
                .call_at(
                    &self.url,
                    &self.pacer,
                    self.retries,
                    &self.https,
                    method,
                    &req,
                    id,
                )
                .await;
        }
        let n = 1 + self.fallbacks.len();
        let start = self.start_index(method);
        let mut k = 0;
        loop {
            let i = (start + k) % n;
            // A URL the cluster guard does not pass is not sent anything:
            // any method may go on to the next URL.
            let gated = self.gate(i).await;
            let unsent = gated.is_err();
            let r = match gated {
                Err(e) => Err(e),
                Ok(()) => {
                    let (url, pacer, retries, opts) = self.endpoint(i);
                    self.call_at(url, pacer, retries, &opts, method, &req, id)
                        .await
                }
            };
            match r {
                Err(e) if k + 1 < n && (unsent || fails_over(method, &e)) => {
                    self.moved(i, (i + 1) % n, method, &e);
                    k += 1;
                }
                r => {
                    // An ambiguous `sendTransaction` failure is not sent on,
                    // and is no answer either: the state stays as it was.
                    if !unsent && !matches!(&r, Err(e) if no_answer(e)) {
                        self.answered(i);
                    }
                    return r;
                }
            }
        }
    }

    /// Where a call starts: the last URL that answered, or, for one read
    /// per [`PRIMARY_RETRY_EVERY`] since calls left the primary, the primary
    /// again. Only that one call probes it (the others stay where they are
    /// until it answers), and never a `sendTransaction`: a primary still
    /// down would fail it ambiguously, and it could not be sent on
    /// (verify-pr813).
    fn start_index(&self, method: &str) -> usize {
        let mut a = self.active.lock().unwrap_or_else(|e| e.into_inner());
        if a.index != 0
            && method != "sendTransaction"
            && a.since
                .is_some_and(|t| t.elapsed() >= self.primary_retry_every)
        {
            // The next probe waits another full period.
            a.since = Some(std::time::Instant::now());
            return 0;
        }
        a.index
    }

    /// URL `from` failed with `e`: calls go to `to` (one log line per
    /// [`FAILOVER_LOG_EVERY`], URLs redacted).
    fn moved(&self, from: usize, to: usize, method: &str, e: &PortError) {
        let line = {
            let mut a = self.active.lock().unwrap_or_else(|e| e.into_inner());
            a.index = to;
            if from == 0 {
                a.since = Some(std::time::Instant::now());
            }
            a.unlogged += 1;
            let now = std::time::Instant::now();
            let due = a
                .logged_at
                .is_none_or(|t| now.duration_since(t) >= FAILOVER_LOG_EVERY);
            due.then(|| {
                let n = std::mem::take(&mut a.unlogged);
                a.logged_at = Some(now);
                let urls = self.redacted_urls();
                format!(
                    "fclient rpc: {method} on RPC #{from} ({}) failed ({}); calls go to RPC #{to} ({}) [x{n} since the last line]",
                    urls[from],
                    failure_kind(e),
                    urls[to]
                )
            })
        };
        if let Some(l) = line {
            eprintln!("{l}");
        }
    }

    /// URL `i` answered (a result or a JSON-RPC error): calls stay there;
    /// the primary answering again ends the failover.
    fn answered(&self, i: usize) {
        let back = {
            let mut a = self.active.lock().unwrap_or_else(|e| e.into_inner());
            if i != 0 && a.since.is_none() {
                // A call that started on a fallback before the primary
                // answered again: calls stay on the primary (verify-pr813;
                // with `since` cleared nothing would ever leave `i`).
                return;
            }
            let back = i == 0 && a.since.is_some();
            a.index = i;
            if i == 0 {
                a.since = None;
            }
            let now = std::time::Instant::now();
            let due = a
                .back_logged_at
                .is_none_or(|t| now.duration_since(t) >= FAILOVER_LOG_EVERY);
            if back && due {
                a.back_logged_at = Some(now);
            }
            back && due
        };
        if back {
            eprintln!(
                "fclient rpc: RPC #0 ({}) answers again; calls go to it",
                crate::https::redact(&self.url)
            );
        }
    }

    /// One call on one URL (the whole client before v1-rpc-fallback).
    #[allow(clippy::too_many_arguments)]
    async fn call_at(
        &self,
        url: &str,
        pacer: &Option<Arc<Pacer>>,
        retries: u32,
        https: &crate::https::PostOpts,
        method: &str,
        req: &Value,
        id: u64,
    ) -> PortResult<Value> {
        let mut tries = 0u32;
        let resp = loop {
            if let Some(p) = pacer {
                p.turn_for(method).await;
            }
            let resp = match &self.wire {
                Some(w) => w.post(url, req).await?,
                None => {
                    crate::http::post_json_with(url, req, self.max_response_bytes, https).await?
                }
            };
            let busy = matches!(resp.status, 429 | 503);
            let hint = resp
                .header("retry-after")
                .and_then(crate::https::retry_after_secs)
                .map(Duration::from_secs);
            if let Some(p) = pacer {
                p.calls.fetch_add(1, Ordering::Relaxed);
                if busy {
                    p.throttles.fetch_add(1, Ordering::Relaxed);
                }
            }
            match pacer {
                // A 429 is the method's limit (devnet: per method per IP);
                // a 503 is the whole node's: every method backs off.
                Some(p) if resp.status == 429 => p.throttled_method(method, hint).await,
                Some(p) if busy => p.throttled_for(hint).await,
                Some(p) if resp.status == 200 => p.ok_for(method).await,
                _ => {}
            }
            if !busy || tries >= retries {
                break resp;
            }
            tries += 1;
            if pacer.is_none() {
                // Unpaced: wait here (the server's hint, else doubling).
                let back = Duration::from_millis(500 << tries.min(6));
                let wait = hint.unwrap_or(back).min(Duration::from_secs(30));
                tokio::time::sleep(wait + jitter(wait / 4)).await;
            }
        };
        if resp.status != 200 {
            return Err(PortError::Http(resp.status));
        }
        let v: Value =
            serde_json::from_slice(&resp.body).map_err(|e| PortError::Decode(e.to_string()))?;
        if self.max_response_bytes.is_some() {
            return parse_bounded_response(&v, id);
        }
        if let Some(e) = v.get("error") {
            return Err(PortError::Rpc {
                code: e.get("code").and_then(|c| c.as_i64()).unwrap_or(0),
                message: e
                    .get("message")
                    .and_then(|m| m.as_str())
                    .unwrap_or("")
                    .into(),
            });
        }
        v.get("result")
            .cloned()
            .ok_or_else(|| PortError::Decode("no result".into()))
    }

    pub async fn get_slot(&self) -> PortResult<u64> {
        self.call("getSlot", json!([]))
            .await?
            .as_u64()
            .ok_or_else(|| PortError::Decode("slot".into()))
    }

    pub async fn get_balance(&self, k: &Address) -> PortResult<u64> {
        let v = self.call("getBalance", json!([k.to_string()])).await?;
        v.get("value")
            .and_then(|x| x.as_u64())
            .ok_or_else(|| PortError::Decode("balance".into()))
    }

    pub async fn request_airdrop(&self, k: &Address, lamports: u64) -> PortResult<Signature> {
        let v = self
            .call("requestAirdrop", json!([k.to_string(), lamports]))
            .await?;
        parse_sig(&v)
    }

    pub async fn get_multiple_accounts(
        &self,
        keys: &[Address],
        min_slot: u64,
    ) -> PortResult<Vec<Option<Account>>> {
        self.get_multiple_accounts_at(keys, min_slot, "confirmed")
            .await
    }

    /// Account post-state for archival ingestion. Live chain reads continue
    /// to use `confirmed` through `get_multiple_accounts`.
    pub async fn get_finalized_multiple_accounts(
        &self,
        keys: &[Address],
        min_slot: u64,
    ) -> PortResult<Vec<Option<Account>>> {
        self.get_multiple_accounts_at(keys, min_slot, "finalized")
            .await
    }

    async fn get_multiple_accounts_at(
        &self,
        keys: &[Address],
        min_slot: u64,
        commitment: &str,
    ) -> PortResult<Vec<Option<Account>>> {
        let mut out = Vec::with_capacity(keys.len());
        for chunk in keys.chunks(100) {
            let ks: Vec<String> = chunk.iter().map(|k| k.to_string()).collect();
            let mut cfg = json!({"encoding": "base64", "commitment": commitment});
            if min_slot > 0 {
                cfg["minContextSlot"] = json!(min_slot);
            }
            let v = self.call("getMultipleAccounts", json!([ks, cfg])).await?;
            let arr = v
                .get("value")
                .and_then(|x| x.as_array())
                .ok_or_else(|| PortError::Decode("value".into()))?;
            // One entry per key asked, in order: callers index the answer by
            // the key's position, so a short (or long) answer from a hostile
            // or broken RPC is refused here instead of panicking them.
            if arr.len() != chunk.len() {
                return Err(PortError::Decode(format!(
                    "getMultipleAccounts: {} values for {} keys",
                    arr.len(),
                    chunk.len()
                )));
            }
            for a in arr {
                out.push(parse_account(a)?);
            }
        }
        Ok(out)
    }
}

/// Bind an opt-in bounded response to its request before exposing its result.
/// Legacy unlimited clients deliberately keep their existing parsing behavior.
fn parse_bounded_response(v: &Value, expected_id: u64) -> PortResult<Value> {
    let response = v
        .as_object()
        .ok_or_else(|| PortError::Decode("RPC response must be an object".into()))?;
    if response.get("jsonrpc").and_then(Value::as_str) != Some("2.0") {
        return Err(PortError::Decode("RPC response jsonrpc must be 2.0".into()));
    }
    if response.get("id").and_then(Value::as_u64) != Some(expected_id) {
        return Err(PortError::Decode(
            "RPC response id must match request".into(),
        ));
    }
    match (response.get("result"), response.get("error")) {
        (Some(result), None) => Ok(result.clone()),
        (None, Some(error)) => {
            let error = error
                .as_object()
                .ok_or_else(|| PortError::Decode("RPC error must be an object".into()))?;
            let code = error
                .get("code")
                .and_then(Value::as_i64)
                .ok_or_else(|| PortError::Decode("RPC error code must be an i64".into()))?;
            let message = error
                .get("message")
                .and_then(Value::as_str)
                .ok_or_else(|| PortError::Decode("RPC error message must be a string".into()))?;
            Err(PortError::Rpc {
                code,
                message: message.into(),
            })
        }
        _ => Err(PortError::Decode(
            "RPC response must contain exactly one of result or error".into(),
        )),
    }
}

/// One row of `getSignaturesForAddress` (newest first on the wire).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SigInfo {
    pub signature: Signature,
    pub slot: u64,
    pub failed: bool,
    pub block_time: Option<i64>,
}

impl RpcClient {
    /// `getSignaturesForAddress` at confirmed commitment, newest first.
    pub async fn get_signatures_for_address(
        &self,
        address: &Address,
        before: Option<&Signature>,
        until: Option<&Signature>,
        limit: usize,
    ) -> PortResult<Vec<SigInfo>> {
        self.get_signatures_for_address_at(address, before, until, limit, "confirmed")
            .await
    }

    /// Finalized signatures for `findex`'s durable RpcPoll cursor. A
    /// confirmed fork must not enter an append-only archive.
    pub async fn get_finalized_signatures_for_address(
        &self,
        address: &Address,
        before: Option<&Signature>,
        until: Option<&Signature>,
        limit: usize,
    ) -> PortResult<Vec<SigInfo>> {
        self.get_signatures_for_address_at(address, before, until, limit, "finalized")
            .await
    }

    async fn get_signatures_for_address_at(
        &self,
        address: &Address,
        before: Option<&Signature>,
        until: Option<&Signature>,
        limit: usize,
        commitment: &str,
    ) -> PortResult<Vec<SigInfo>> {
        let mut cfg = json!({"limit": limit.clamp(1, 1_000), "commitment": commitment});
        if let Some(b) = before {
            cfg["before"] = json!(b.to_string());
        }
        if let Some(u) = until {
            cfg["until"] = json!(u.to_string());
        }
        let v = self
            .call("getSignaturesForAddress", json!([address.to_string(), cfg]))
            .await?;
        v.as_array()
            .ok_or_else(|| PortError::Decode("signatures".into()))?
            .iter()
            .map(|r| {
                Ok(SigInfo {
                    signature: r
                        .get("signature")
                        .ok_or_else(|| PortError::Decode("signature".into()))
                        .and_then(parse_sig)?,
                    slot: r.get("slot").and_then(|x| x.as_u64()).unwrap_or(0),
                    failed: r.get("err").is_some_and(|e| !e.is_null()),
                    block_time: r.get("blockTime").and_then(|x| x.as_i64()),
                })
            })
            .collect()
    }

    /// `getTransaction(sig, base64)` at confirmed commitment as a [`TxRecord`]
    /// with `seq = 0` (the caller numbers its feed) and no post-state.
    pub async fn get_transaction(&self, sig: &Signature) -> PortResult<Option<TxRecord>> {
        self.get_transaction_at(sig, "confirmed").await
    }

    /// Finalized transaction bytes and logs for `findex`'s archive.
    pub async fn get_finalized_transaction(&self, sig: &Signature) -> PortResult<Option<TxRecord>> {
        self.get_transaction_at(sig, "finalized").await
    }

    async fn get_transaction_at(
        &self,
        sig: &Signature,
        commitment: &str,
    ) -> PortResult<Option<TxRecord>> {
        let v = self
            .call(
                "getTransaction",
                json!([sig.to_string(), {"encoding": "base64", "commitment": commitment, "maxSupportedTransactionVersion": MAX_TX_VERSION}]),
            )
            .await?;
        if v.is_null() {
            return Ok(None);
        }
        parse_transaction(sig, &v).map(Some)
    }
}

/// The balances a `getTransaction` result shows (`meta.preBalances`,
/// `meta.postBalances`: lamports per message key, in message key order),
/// which a public RPC serves although it serves no post-state. `None` when
/// either is absent or not a list of integers of the same length.
pub fn parse_balances(v: &Value) -> Option<(Vec<u64>, Vec<u64>)> {
    let meta = v.get("meta")?;
    let list = |k: &str| -> Option<Vec<u64>> {
        meta.get(k)?
            .as_array()?
            .iter()
            .map(|x| x.as_u64())
            .collect()
    };
    let (pre, post) = (list("preBalances")?, list("postBalances")?);
    (pre.len() == post.len()).then_some((pre, post))
}

impl RpcClient {
    /// `getTransaction(sig)` at `commitment` as its balances only
    /// ([`parse_balances`]); `Ok(None)`: not served, or served without them.
    pub async fn get_transaction_balances(
        &self,
        sig: &Signature,
        commitment: &str,
    ) -> PortResult<Option<(Vec<u64>, Vec<u64>)>> {
        let v = self
            .call(
                "getTransaction",
                json!([sig.to_string(), {"encoding": "base64", "commitment": commitment, "maxSupportedTransactionVersion": MAX_TX_VERSION}]),
            )
            .await?;
        Ok(parse_balances(&v))
    }

    /// verify-local-source: ONE finalized `getTransaction(sig)` read as both
    /// the record ([`parse_transaction`]) and its balances
    /// ([`parse_balances`]; `None` when served without them) — what
    /// [`RpcClient::get_finalized_transaction`] followed by
    /// [`RpcClient::get_transaction_balances`] read with two calls of the
    /// same request. `Ok(None)`: not served (not retrievable yet).
    pub async fn get_finalized_transaction_with_balances(
        &self,
        sig: &Signature,
    ) -> PortResult<Option<TxWithBalances>> {
        let v = self
            .call(
                "getTransaction",
                json!([sig.to_string(), {"encoding": "base64", "commitment": "finalized", "maxSupportedTransactionVersion": MAX_TX_VERSION}]),
            )
            .await?;
        if v.is_null() {
            return Ok(None);
        }
        Ok(Some((parse_transaction(sig, &v)?, parse_balances(&v))))
    }
}

/// A record and its balances read from one `getTransaction`
/// ([`RpcClient::get_finalized_transaction_with_balances`]).
pub type TxWithBalances = (TxRecord, Option<(Vec<u64>, Vec<u64>)>);

/// Parses a `getTransaction` result (base64 encoding).
pub fn parse_transaction(sig: &Signature, v: &Value) -> PortResult<TxRecord> {
    let d = |m: &str| PortError::Decode(format!("transaction {m}"));
    let meta = v.get("meta").ok_or_else(|| d("meta"))?;
    let err = meta.get("err").cloned().unwrap_or(Value::Null);
    let tx = v
        .get("transaction")
        .and_then(|t| t.get(0))
        .and_then(|t| t.as_str())
        .ok_or_else(|| d("bytes"))?;
    Ok(TxRecord {
        seq: 0,
        slot: v
            .get("slot")
            .and_then(|x| x.as_u64())
            .ok_or_else(|| d("slot"))?,
        signature: *sig,
        block_time: v.get("blockTime").and_then(|x| x.as_i64()).unwrap_or(0),
        tx: B64
            .decode(tx)
            .map_err(|e| PortError::Decode(e.to_string()))?,
        logs: meta
            .get("logMessages")
            .and_then(|x| x.as_array())
            .map(|a| {
                a.iter()
                    .filter_map(|l| l.as_str().map(String::from))
                    .collect()
            })
            .unwrap_or_default(),
        code: code_of(&err),
        err: err_string(&err),
        units: meta
            .get("computeUnitsConsumed")
            .and_then(|x| x.as_u64())
            .unwrap_or(0),
        fee: meta.get("fee").and_then(|x| x.as_u64()).unwrap_or(0),
        post: vec![],
        loaded: crate::vtx::loaded_from_meta(meta).map_err(PortError::Decode)?,
    })
}

pub fn parse_sig(v: &Value) -> PortResult<Signature> {
    v.as_str()
        .and_then(|s| s.parse().ok())
        .ok_or_else(|| PortError::Decode("signature".into()))
}

/// `{data: [b64, "base64"], lamports, owner, executable}` or null.
pub fn parse_account(a: &Value) -> PortResult<Option<Account>> {
    if a.is_null() {
        return Ok(None);
    }
    let data = a
        .get("data")
        .and_then(|d| d.get(0))
        .and_then(|d| d.as_str())
        .map(|s| B64.decode(s))
        .transpose()
        .map_err(|e| PortError::Decode(e.to_string()))?
        .unwrap_or_default();
    Ok(Some(Account {
        lamports: a
            .get("lamports")
            .and_then(|x| x.as_u64())
            .ok_or_else(|| PortError::Decode("lamports".into()))?,
        data,
        owner: a
            .get("owner")
            .and_then(|x| x.as_str())
            .and_then(|s| s.parse().ok())
            .ok_or_else(|| PortError::Decode("owner".into()))?,
        executable: a
            .get("executable")
            .and_then(|x| x.as_bool())
            .unwrap_or(false),
    }))
}

/// The account JSON a JSON-RPC server returns.
pub fn account_json(a: &Account) -> Value {
    json!({
        "data": [B64.encode(&a.data), "base64"],
        "executable": a.executable,
        "lamports": a.lamports,
        "owner": a.owner.to_string(),
        "rentEpoch": u64::MAX,
        "space": a.data.len(),
    })
}

/// A custom program error code out of an RPC `err` value
/// (`{"InstructionError":[i,{"Custom":n}]}`) or its string form.
pub fn code_of(err: &Value) -> Option<u32> {
    if let Some(ie) = err.get("InstructionError").and_then(|x| x.as_array()) {
        return ie.get(1)?.get("Custom")?.as_u64().map(|c| c as u32);
    }
    err.as_str().and_then(crate::ports::custom_code)
}

fn err_string(err: &Value) -> Option<String> {
    (!err.is_null()).then(|| err.to_string())
}

/// `ChainPort::statuses` is used to end durable writes. A confirmed fork can
/// still disappear, so only a status explicitly marked finalized is a result.
fn parse_finalized_status(s: &Value) -> Option<Status> {
    if s.get("confirmationStatus").and_then(Value::as_str) != Some("finalized") {
        return None;
    }
    let slot = s.get("slot").and_then(Value::as_u64)?;
    let err = s.get("err")?;
    if !(err.is_null() || err.is_string() || err.is_object()) {
        return None;
    }
    Some(Status {
        slot,
        code: code_of(err),
        err: err_string(err),
    })
}

/// Preserve the block-height expiry bound from `getLatestBlockhash`.
/// A missing bound is not height zero: callers must not journal a signed
/// transaction without knowing the bound needed for later reconciliation.
fn parse_latest_blockhash_result(v: &Value) -> PortResult<(Hash, u64)> {
    let val = v
        .get("value")
        .ok_or_else(|| PortError::Decode("value".into()))?;
    let hash = val
        .get("blockhash")
        .and_then(Value::as_str)
        .and_then(|s| s.parse().ok())
        .ok_or_else(|| PortError::Decode("blockhash".into()))?;
    let last_valid_block_height = val
        .get("lastValidBlockHeight")
        .and_then(Value::as_u64)
        .filter(|height| *height > 0)
        .ok_or_else(|| PortError::Decode("lastValidBlockHeight".into()))?;
    Ok((hash, last_valid_block_height))
}

/// Signatures per `getSignatureStatuses` call that reads only the node's
/// status cache (the RPC's own cap is 256; api.devnet answers 256 in
/// ≈ 0.3 s).
pub const STATUS_CHUNK: usize = 256;
/// Signatures per `getSignatureStatuses` call with
/// `searchTransactionHistory` (keeper-landing-investigate, measured on
/// api.devnet 2026-11-26: ≈ 0.18 s per signature — 16 in 4.4 s, 64 in
/// 13.6 s, 256 in 45 s. One 256-signature history call is past the 20 s
/// POST deadline, so every poll failed and keeper A never saw a landing).
pub const HISTORY_CHUNK: usize = 32;
/// At most this many signatures go to the history search in one
/// [`ChainPort::statuses`] call (≈ 6 s on api.devnet); the rest wait for
/// a later call ([`RpcPort::statuses`] rotates through them).
pub const HISTORY_PER_CALL: usize = 32;
/// A history search runs at most once per this long on a remote RPC
/// ([`RpcPort::history_every`]): re-sends that never landed stay unknown
/// until the keeper proves them absent (verify-pr282: only this search's
/// `null` is proof, [`ChainPort::statuses_absent`]), and the keeper polls
/// every tick (one read for writes and orphans since verify-pr259).
/// 1,000 unknown signatures are all re-read in ≈ 10 min.
pub const HISTORY_EVERY: Duration = Duration::from_secs(20);

/// The signatures (indexes into the call's list) one capped history search
/// asks for: the `unseen` ones flagged in `first` before the others, each
/// group rotating on its own counter so every signature of a long list is
/// reached in turn (fix-keeper-care).
pub fn history_pick(
    unseen: &[usize],
    first: &[bool],
    cap: usize,
    next_first: &std::sync::atomic::AtomicUsize,
    next_rest: &std::sync::atomic::AtomicUsize,
) -> Vec<usize> {
    use std::sync::atomic::Ordering::Relaxed;
    let (prio, rest): (Vec<usize>, Vec<usize>) = unseen
        .iter()
        .partition(|&&i| first.get(i).copied().unwrap_or(false));
    let mut pick = Vec::with_capacity(cap.min(unseen.len()));
    for (group, next) in [(&prio, next_first), (&rest, next_rest)] {
        let n = group.len();
        let take = n.min(cap - pick.len());
        if take == 0 {
            continue;
        }
        let start = next.fetch_add(take, Relaxed) % n;
        pick.extend((0..take).map(|k| group[(start + k) % n]));
    }
    pick
}

/// `ChainPort` over JSON-RPC.
pub struct RpcPort {
    pub rpc: RpcClient,
    pub program: Address,
    /// The server is `frontier-localnet` (has `frontier_feed`).
    pub localnet: bool,
    /// Rotation of the capped history search ([`HISTORY_PER_CALL`]).
    history_next: std::sync::atomic::AtomicUsize,
    /// Rotation among the priority signatures ([`ChainPort::statuses_absent_first`]).
    history_next_first: std::sync::atomic::AtomicUsize,
    /// Least time between two history searches ([`HISTORY_EVERY`] for a
    /// remote URL, zero on loopback: a local node answers at once).
    pub history_every: Duration,
    history_last: std::sync::Mutex<Option<tokio::time::Instant>>,
}

impl RpcPort {
    pub fn new(url: impl Into<String>, program: Address) -> RpcPort {
        RpcPort {
            rpc: RpcClient::new(url),
            program,
            localnet: false,
            history_next: Default::default(),
            history_next_first: Default::default(),
            history_every: Duration::ZERO,
            history_last: Default::default(),
        }
        .remote_history_gate()
    }

    /// An RPC port with a per-response HTTP wire-byte cap and no localnet feed.
    /// Construction stores configuration only; it performs no I/O.
    pub fn new_with_response_limit(
        url: impl Into<String>,
        program: Address,
        max_bytes: usize,
    ) -> RpcPort {
        RpcPort {
            rpc: RpcClient::new_with_response_limit(url, max_bytes),
            program,
            localnet: false,
            history_next: Default::default(),
            history_next_first: Default::default(),
            history_every: Duration::ZERO,
            history_last: Default::default(),
        }
        .remote_history_gate()
    }

    /// [`HISTORY_EVERY`] unless the URL is loopback.
    fn remote_history_gate(mut self) -> RpcPort {
        if !crate::http::is_loopback(&self.rpc.url) {
            self.history_every = HISTORY_EVERY;
        }
        self
    }

    /// Sets [`RpcPort::history_every`].
    pub fn with_history_every(mut self, every: Duration) -> RpcPort {
        self.history_every = every;
        self
    }

    /// Whether a history search may run now (and, if so, marks it run).
    fn history_due(&self) -> bool {
        let mut last = self.history_last.lock().unwrap_or_else(|e| e.into_inner());
        let now = tokio::time::Instant::now();
        if last.is_some_and(|t| now.duration_since(t) < self.history_every) {
            return false;
        }
        *last = Some(now);
        true
    }

    /// One `getSignatureStatuses` call: the raw value per signature asked.
    async fn statuses_call(&self, chunk: &[Signature], history: bool) -> PortResult<Vec<Value>> {
        let ss: Vec<String> = chunk.iter().map(|s| s.to_string()).collect();
        let params = if history {
            json!([ss, {"searchTransactionHistory": true}])
        } else {
            json!([ss])
        };
        let v = self.rpc.call("getSignatureStatuses", params).await?;
        let arr = v
            .get("value")
            .and_then(|x| x.as_array())
            .ok_or_else(|| PortError::Decode("value".into()))?;
        // One status per signature asked (see get_multiple_accounts_at).
        if arr.len() != chunk.len() {
            return Err(PortError::Decode(format!(
                "getSignatureStatuses: {} values for {} signatures",
                arr.len(),
                chunk.len()
            )));
        }
        Ok(arr.clone())
    }

    pub fn localnet(url: impl Into<String>, program: Address) -> RpcPort {
        RpcPort {
            rpc: RpcClient::new(url),
            program,
            localnet: true,
            history_next: Default::default(),
            history_next_first: Default::default(),
            history_every: Duration::ZERO,
            history_last: Default::default(),
        }
        .remote_history_gate()
    }
}

/// Parses a `frontier_feed` record.
pub fn parse_feed_record(r: &Value) -> PortResult<TxRecord> {
    let d = |m: &str| PortError::Decode(format!("feed {m}"));
    let err = r.get("err").cloned().unwrap_or(Value::Null);
    Ok(TxRecord {
        seq: r
            .get("seq")
            .and_then(|x| x.as_u64())
            .ok_or_else(|| d("seq"))?,
        slot: r
            .get("slot")
            .and_then(|x| x.as_u64())
            .ok_or_else(|| d("slot"))?,
        signature: r
            .get("signature")
            .ok_or_else(|| d("signature"))
            .and_then(parse_sig)?,
        block_time: r.get("blockTime").and_then(|x| x.as_i64()).unwrap_or(0),
        tx: B64
            .decode(
                r.get("tx")
                    .and_then(|x| x.as_str())
                    .ok_or_else(|| d("tx"))?,
            )
            .map_err(|e| PortError::Decode(e.to_string()))?,
        logs: r
            .get("logs")
            .and_then(|x| x.as_array())
            .map(|a| {
                a.iter()
                    .filter_map(|l| l.as_str().map(String::from))
                    .collect()
            })
            .unwrap_or_default(),
        code: code_of(&err),
        err: err_string(&err),
        units: r.get("units").and_then(|x| x.as_u64()).unwrap_or(0),
        fee: r.get("fee").and_then(|x| x.as_u64()).unwrap_or(0),
        post: r
            .get("post")
            .and_then(|x| x.as_array())
            .map(|a| {
                a.iter()
                    .filter_map(|p| {
                        let k: Address = p.get("key")?.as_str()?.parse().ok()?;
                        Some((
                            k,
                            parse_account(p.get("account").unwrap_or(&Value::Null)).ok()?,
                        ))
                    })
                    .collect()
            })
            .unwrap_or_default(),
        // herald-v0v1-decode: the node's `loaded` (a v0 transaction's
        // lookup addresses); absent = none.
        loaded: crate::vtx::loaded_from_meta(
            &json!({"loadedAddresses": r.get("loaded").cloned().unwrap_or(Value::Null)}),
        )
        .map_err(PortError::Decode)?,
    })
}

impl ChainPort for RpcPort {
    async fn clock(&self) -> PortResult<ClockSysvar> {
        let v = self
            .rpc
            .call(
                "getAccountInfo",
                json!([crate::addr::clock_sysvar().to_string(), {"encoding": "base64"}]),
            )
            .await?;
        let a = parse_account(v.get("value").unwrap_or(&Value::Null))?
            .ok_or_else(|| PortError::Decode("no clock".into()))?;
        ClockSysvar::decode(&a.data).ok_or_else(|| PortError::Decode("clock bytes".into()))
    }

    async fn accounts(&self, keys: &[Address], min_slot: u64) -> PortResult<Vec<Option<Account>>> {
        self.rpc.get_multiple_accounts(keys, min_slot).await
    }

    async fn simulate(&self, tx: &[u8]) -> PortResult<SimResult> {
        let t = crate::tx::from_wire(tx).map_err(PortError::Decode)?;
        let keys: Vec<String> = t
            .message
            .account_keys
            .iter()
            .map(|k| k.to_string())
            .collect();
        let cfg = json!({
            "encoding": "base64", "sigVerify": true, "replaceRecentBlockhash": false, "commitment": "confirmed",
            "accounts": {"encoding": "base64", "addresses": keys},
        });
        let v = self
            .rpc
            .call("simulateTransaction", json!([B64.encode(tx), cfg]))
            .await?;
        let v = v
            .get("value")
            .ok_or_else(|| PortError::Decode("value".into()))?;
        let err = v.get("err").cloned().unwrap_or(Value::Null);
        let accts = v
            .get("accounts")
            .and_then(|a| a.as_array())
            .cloned()
            .unwrap_or_default();
        Ok(SimResult {
            code: code_of(&err),
            err: err_string(&err),
            logs: v
                .get("logs")
                .and_then(|x| x.as_array())
                .map(|a| {
                    a.iter()
                        .filter_map(|l| l.as_str().map(String::from))
                        .collect()
                })
                .unwrap_or_default(),
            units: v.get("unitsConsumed").and_then(|x| x.as_u64()).unwrap_or(0),
            accounts: t
                .message
                .account_keys
                .iter()
                .enumerate()
                .map(|(i, k)| {
                    (
                        *k,
                        accts.get(i).and_then(|a| parse_account(a).ok()).flatten(),
                    )
                })
                .collect(),
        })
    }

    async fn send(&self, tx: &[u8]) -> PortResult<Signature> {
        let cfg = json!({"encoding": "base64", "skipPreflight": true, "maxRetries": 0});
        let v = self
            .rpc
            .call("sendTransaction", json!([B64.encode(tx), cfg]))
            .await?;
        parse_sig(&v)
    }

    /// Two passes (keeper-landing-investigate). First the status cache for
    /// every signature, [`STATUS_CHUNK`] per call: a version that landed
    /// since the last poll is there. Then `searchTransactionHistory` only
    /// for signatures the cache did not know, at most [`HISTORY_PER_CALL`]
    /// per call in [`HISTORY_CHUNK`]s, rotating, at most once per
    /// [`RpcPort::history_every`], so a long unknown list
    /// (re-sends whose blockhash expired unlanded) cannot push one call past
    /// the POST deadline. A chunk that fails leaves its signatures `None`
    /// (unknown: the caller keeps them pending) instead of discarding the
    /// answers of every other chunk; only when no status-cache chunk was
    /// answered at all is the call an error.
    async fn statuses(&self, sigs: &[Signature]) -> PortResult<Vec<Option<Status>>> {
        Ok(self.statuses_absent(sigs).await?.0)
    }

    /// [`ChainPort::statuses`] (above) with the history search's `null`
    /// answers marked: only a signature the history search itself answered
    /// `null` for is `absent` (verify-pr282). A status-cache `null` is not:
    /// the cache forgets a landed signature ≈ 300 blocks after its blockhash.
    async fn statuses_absent(
        &self,
        sigs: &[Signature],
    ) -> PortResult<(Vec<Option<Status>>, Vec<bool>)> {
        self.statuses_absent_first(sigs, &[]).await
    }

    /// [`ChainPort::statuses_absent`] whose capped history search takes the
    /// `first`-flagged signatures the status cache did not know before any
    /// other (fix-keeper-care: the keeper's payer-care transfers, which gate
    /// every top-up, waited behind thousands of unresolved program writes).
    async fn statuses_absent_first(
        &self,
        sigs: &[Signature],
        first: &[bool],
    ) -> PortResult<(Vec<Option<Status>>, Vec<bool>)> {
        let mut out: Vec<Option<Status>> = vec![None; sigs.len()];
        let mut absent = vec![false; sigs.len()];
        // Signatures the status cache answered `null` for (unknown to it).
        let mut unseen: Vec<usize> = vec![];
        let mut first_err = None;
        let mut answered = false;
        for (c, chunk) in sigs.chunks(STATUS_CHUNK).enumerate() {
            match self.statuses_call(chunk, false).await {
                Ok(arr) => {
                    answered = true;
                    for (i, s) in arr.iter().enumerate() {
                        let at = c * STATUS_CHUNK + i;
                        if s.is_null() {
                            unseen.push(at);
                        } else {
                            out[at] = parse_finalized_status(s);
                        }
                    }
                }
                Err(e) => {
                    first_err.get_or_insert(e);
                }
            }
        }
        if !answered {
            if let Some(e) = first_err {
                return Err(e);
            }
        }
        if !unseen.is_empty() && self.history_due() {
            let pick = history_pick(
                &unseen,
                first,
                HISTORY_PER_CALL,
                &self.history_next_first,
                &self.history_next,
            );
            for chunk in pick.chunks(HISTORY_CHUNK) {
                let ss: Vec<Signature> = chunk.iter().map(|&i| sigs[i]).collect();
                // A failed history chunk stays unknown; the next call tries others.
                if let Ok(arr) = self.statuses_call(&ss, true).await {
                    for (&i, s) in chunk.iter().zip(arr.iter()) {
                        absent[i] = s.is_null();
                        out[i] = parse_finalized_status(s);
                    }
                }
            }
        }
        Ok((out, absent))
    }

    async fn feed(&self, after: Cursor) -> PortResult<Vec<TxRecord>> {
        if !self.localnet {
            return Err(PortError::Unsupported(
                "feed over a public RPC is findex's RpcPoll (W2-F)",
            ));
        }
        let v = self
            .rpc
            .call(
                "frontier_feed",
                json!([after.0, 1_000, self.program.to_string()]),
            )
            .await?;
        v.as_array()
            .ok_or_else(|| PortError::Decode("feed".into()))?
            .iter()
            .map(parse_feed_record)
            .collect()
    }

    async fn feed_scan(&self, after: Cursor) -> PortResult<(Vec<TxRecord>, Option<FeedScan>)> {
        if !self.localnet {
            return Err(PortError::Unsupported(
                "feed over a public RPC is findex's RpcPoll (W2-F)",
            ));
        }
        let v = self
            .rpc
            .call(
                "frontier_feed",
                json!([after.0, 1_000, self.program.to_string(), {"scan": true}]),
            )
            .await?;
        // A node from before the scan answers with the array: no extent.
        if let Some(a) = v.as_array() {
            return Ok((
                a.iter().map(parse_feed_record).collect::<PortResult<_>>()?,
                None,
            ));
        }
        let d = |m: &str| PortError::Decode(format!("feed scan {m}"));
        let txs = v
            .get("txs")
            .and_then(Value::as_array)
            .ok_or_else(|| d("txs"))?
            .iter()
            .map(parse_feed_record)
            .collect::<PortResult<Vec<_>>>()?;
        let u = |k: &str| v.get(k).and_then(Value::as_u64);
        let scan = FeedScan {
            scanned_through: u("scannedThrough").ok_or_else(|| d("scannedThrough"))?,
            ledger_len: u("ledgerLen").ok_or_else(|| d("ledgerLen"))?,
            at_after: match v.get("atAfter") {
                None | Some(Value::Null) => None,
                Some(s) => Some(parse_sig(s)?),
            },
            run_id: v.get("runId").and_then(Value::as_str).map(String::from),
            ledger_bytes: u("ledgerBytes"),
            durable: v.get("durable").and_then(Value::as_bool),
        };
        Ok((txs, Some(scan)))
    }

    async fn blockhash(&self) -> PortResult<(Hash, u64)> {
        let v = self
            .rpc
            .call("getLatestBlockhash", json!([{"commitment": "confirmed"}]))
            .await?;
        parse_latest_blockhash_result(&v)
    }
}

#[cfg(test)]
mod bounded_response_tests {
    use super::*;

    #[test]
    fn accepts_matching_result_including_null() {
        for result in [json!({"value": 9}), Value::Null] {
            let response = json!({"jsonrpc": "2.0", "id": 7, "result": result});
            assert_eq!(parse_bounded_response(&response, 7).unwrap(), result);
        }
    }

    #[test]
    fn rejects_non_object_envelopes() {
        for response in [Value::Null, json!(true), json!(7), json!("2.0"), json!([])] {
            assert!(matches!(
                parse_bounded_response(&response, 7),
                Err(PortError::Decode(_))
            ));
        }
    }

    #[test]
    fn rejects_missing_or_wrong_jsonrpc_version() {
        for response in [
            json!({"id": 7, "result": null}),
            json!({"jsonrpc": "1.0", "id": 7, "result": null}),
            json!({"jsonrpc": 2.0, "id": 7, "result": null}),
            json!({"jsonrpc": null, "id": 7, "result": null}),
        ] {
            assert!(matches!(
                parse_bounded_response(&response, 7),
                Err(PortError::Decode(_))
            ));
        }
    }

    #[test]
    fn rejects_missing_mismatched_or_non_u64_ids() {
        assert!(matches!(
            parse_bounded_response(&json!({"jsonrpc": "2.0", "result": null}), 7),
            Err(PortError::Decode(_))
        ));
        for id in [
            Value::Null,
            json!(8),
            json!("7"),
            json!(-1),
            json!(7.0),
            json!(true),
            json!([]),
            json!({}),
        ] {
            let response = json!({"jsonrpc": "2.0", "id": id, "result": null});
            assert!(matches!(
                parse_bounded_response(&response, 7),
                Err(PortError::Decode(_))
            ));
        }
    }

    #[test]
    fn requires_exactly_one_result_or_error() {
        for response in [
            json!({"jsonrpc": "2.0", "id": 7}),
            json!({"jsonrpc": "2.0", "id": 7, "result": null, "error": null}),
            json!({"jsonrpc": "2.0", "id": 7, "result": 9,
                "error": {"code": -32602, "message": "invalid params"}}),
        ] {
            assert!(matches!(
                parse_bounded_response(&response, 7),
                Err(PortError::Decode(_))
            ));
        }
    }

    #[test]
    fn accepts_well_formed_rpc_error() {
        let response = json!({"jsonrpc": "2.0", "id": 7,
            "error": {"code": -32602, "message": "invalid params", "data": null}});
        assert!(matches!(
            parse_bounded_response(&response, 7),
            Err(PortError::Rpc { code: -32602, message }) if message == "invalid params"
        ));
    }

    #[test]
    fn rejects_malformed_rpc_errors() {
        for error in [
            Value::Null,
            json!([]),
            json!("invalid params"),
            json!(true),
            json!({}),
            json!({"code": -32602}),
            json!({"message": "invalid params"}),
            json!({"code": "-32602", "message": "invalid params"}),
            json!({"code": -32602.5, "message": "invalid params"}),
            json!({"code": -32602, "message": 5}),
        ] {
            let response = json!({"jsonrpc": "2.0", "id": 7, "error": error});
            assert!(matches!(
                parse_bounded_response(&response, 7),
                Err(PortError::Decode(_))
            ));
        }
    }

    #[test]
    fn constructors_only_store_configuration_and_keep_existing_defaults() {
        let url = "configuration-only";
        let client = RpcClient::new(url);
        assert_eq!(client.url, url);
        assert_eq!(client.id.load(Ordering::Relaxed), 1);
        assert_eq!(client.max_response_bytes, None);

        let client = RpcClient::new_with_response_limit(url, 123);
        assert_eq!(client.url, url);
        assert_eq!(client.id.load(Ordering::Relaxed), 1);
        assert_eq!(client.max_response_bytes, Some(123));

        // A literal public program address, not a keypair or derived key.
        let program = Address::new_from_array([7; 32]);
        let port = RpcPort::new(url, program);
        assert_eq!(port.rpc.max_response_bytes, None);
        assert!(!port.localnet);

        let localnet = RpcPort::localnet(url, program);
        assert_eq!(localnet.rpc.max_response_bytes, None);
        assert!(localnet.localnet);

        let port = RpcPort::new_with_response_limit(url, program, 456);
        assert_eq!(port.rpc.url, url);
        assert_eq!(port.rpc.max_response_bytes, Some(456));
        assert_eq!(port.program, program);
        assert!(!port.localnet);
    }
}

#[cfg(test)]
mod tests {
    /// verify-pr123: the backoff jitter stays in `[0, max]` and varies.
    #[test]
    fn backoff_jitter_is_bounded_and_varies() {
        use std::time::Duration;
        assert_eq!(super::jitter(Duration::ZERO), Duration::ZERO);
        let max = Duration::from_millis(250);
        let got: std::collections::BTreeSet<Duration> =
            (0..64).map(|_| super::jitter(max)).collect();
        assert!(got.iter().all(|d| *d <= max));
        assert!(got.len() > 1, "{got:?}");
    }

    #[test]
    fn get_transaction_balances_parse() {
        let v = json!({"slot": 3, "meta": {"err": null, "preBalances": [10, 0, 1], "postBalances": [5, 4, 1]}});
        assert_eq!(
            super::parse_balances(&v),
            Some((vec![10, 0, 1], vec![5, 4, 1]))
        );
        // absent, mismatched or not integers: none
        assert_eq!(super::parse_balances(&json!({"meta": {}})), None);
        assert_eq!(
            super::parse_balances(&json!({"meta": {"preBalances": [1], "postBalances": []}})),
            None
        );
        assert_eq!(
            super::parse_balances(&json!({"meta": {"preBalances": [-1], "postBalances": [1]}})),
            None
        );
    }

    use super::*;

    /// fix-keeper-care: the history search takes the flagged signatures the
    /// status cache did not know first (here 3 care transfers among 100
    /// program writes), then rotates through the rest; a long list of
    /// flagged ones rotates on its own.
    #[test]
    fn history_pick_takes_flagged_signatures_first() {
        use std::sync::atomic::AtomicUsize;
        let unseen: Vec<usize> = (0..103).collect();
        let mut first = vec![false; 103];
        for i in [7, 50, 101] {
            first[i] = true;
        }
        let (a, b) = (AtomicUsize::new(0), AtomicUsize::new(0));
        let p = history_pick(&unseen, &first, 32, &a, &b);
        assert_eq!(p.len(), 32);
        assert_eq!(&p[..3], &[7, 50, 101]);
        assert!(p[3..].iter().all(|i| !first[*i]));
        // The rest rotates: the next call starts after the 29 taken.
        let q = history_pick(&unseen, &first, 32, &a, &b);
        assert_eq!(&q[..3], &[7, 50, 101]);
        assert_eq!(q[3], p[31] + 1);
        // No flags: the plain rotation of every unseen signature.
        let (c, d) = (AtomicUsize::new(0), AtomicUsize::new(0));
        assert_eq!(
            history_pick(&unseen, &[], 32, &c, &d),
            (0..32).collect::<Vec<_>>()
        );
        // 80 flagged: only flagged ones, 32 per call, rotating among them.
        let all = vec![true; 80];
        let u: Vec<usize> = (0..80).collect();
        let (e, f) = (AtomicUsize::new(0), AtomicUsize::new(0));
        let mut seen = std::collections::BTreeSet::new();
        for _ in 0..3 {
            seen.extend(history_pick(&u, &all, 32, &e, &f));
        }
        assert_eq!(seen.len(), 80, "every flagged signature within 3 calls");
    }

    /// security-audit: one loopback JSON-RPC answer per connection (a thread); → the URL.
    /// The server reads the whole request and outlives the client's read
    /// (see `crate::http::serve_one_http`; fix-rpc-flake).
    fn rpc_answer_once(result: Value) -> String {
        let body = json!({"jsonrpc": "2.0", "id": 1, "result": result}).to_string();
        let reply = format!(
            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
            body.len()
        );
        format!("http://{}", crate::http::serve_one_http(reply.into_bytes()))
    }

    fn run<F: std::future::Future>(f: F) -> F::Output {
        tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap()
            .block_on(f)
    }

    /// security-audit: a hostile or broken RPC that answers fewer (or more)
    /// accounts or statuses than asked is refused as a decode error; callers
    /// index the answer by position and used to panic (the keeper's tick is
    /// not isolated, so the whole keeper stopped).
    #[test]
    fn short_or_long_answers_are_refused() {
        let keys = [
            Address::new_from_array([1; 32]),
            Address::new_from_array([2; 32]),
        ];
        for value in [json!([]), json!([null]), json!([null, null, null])] {
            let url = rpc_answer_once(json!({"context": {"slot": 5}, "value": value}));
            let got = run(RpcClient::new(url).get_multiple_accounts(&keys, 0));
            assert!(
                matches!(&got, Err(PortError::Decode(m)) if m.contains("for 2 keys")),
                "{value}: {got:?}"
            );
        }
        let sigs = [Signature::from([7u8; 64]), Signature::from([8u8; 64])];
        let url = rpc_answer_once(json!({"context": {"slot": 5}, "value": [null]}));
        let port = RpcPort::new(url, Address::new_from_array([3; 32]));
        let got = run(port.statuses(&sigs));
        assert!(
            matches!(&got, Err(PortError::Decode(m)) if m.contains("for 2 signatures")),
            "{got:?}"
        );
        // The exact count still parses (absent accounts are None).
        let url = rpc_answer_once(json!({"context": {"slot": 5}, "value": [null, null]}));
        assert_eq!(
            run(RpcClient::new(url).get_multiple_accounts(&keys, 0)).unwrap(),
            vec![None, None]
        );
    }

    #[test]
    fn parses_errors_and_accounts() {
        assert_eq!(
            code_of(&json!({"InstructionError": [3, {"Custom": 35}]})),
            Some(35)
        );
        assert_eq!(code_of(&json!("MaxLoadedAccountsDataSizeExceeded")), None);
        let a = Account {
            lamports: 5,
            data: vec![1, 2, 3],
            owner: Address::new_from_array([3; 32]),
            executable: false,
        };
        assert_eq!(parse_account(&account_json(&a)).unwrap(), Some(a));
        assert_eq!(parse_account(&Value::Null).unwrap(), None);
    }

    #[test]
    fn only_finalized_signature_statuses_end_durable_writes() {
        let failed = json!({"slot": 9, "confirmationStatus": "confirmed", "err": {"InstructionError": [3, {"Custom": 52}]}});
        assert_eq!(parse_finalized_status(&Value::Null), None);
        assert_eq!(parse_finalized_status(&failed), None);
        assert_eq!(
            parse_finalized_status(&json!({"slot": 9, "err": null})),
            None
        );
        let success = json!({"slot": 10, "confirmationStatus": "finalized", "err": null});
        assert_eq!(
            parse_finalized_status(&success),
            Some(Status {
                slot: 10,
                err: None,
                code: None
            })
        );
        assert_eq!(
            parse_finalized_status(&json!({"confirmationStatus": "finalized", "err": null})),
            None,
            "missing slot is not slot zero"
        );
        assert_eq!(
            parse_finalized_status(&json!({"slot": 10, "confirmationStatus": "finalized"})),
            None,
            "missing error field is not proof of success"
        );
        assert_eq!(
            parse_finalized_status(
                &json!({"slot": -1, "confirmationStatus": "finalized", "err": null})
            ),
            None
        );
        assert_eq!(
            parse_finalized_status(
                &json!({"slot": 10, "confirmationStatus": "finalized", "err": 42})
            ),
            None
        );
        let mut finalized_failure = failed;
        finalized_failure["confirmationStatus"] = json!("finalized");
        assert_eq!(
            parse_finalized_status(&finalized_failure),
            Some(Status {
                slot: 9,
                err: Some("{\"InstructionError\":[3,{\"Custom\":52}]}".into()),
                code: Some(52),
            })
        );
    }

    #[test]
    fn latest_blockhash_requires_a_valid_block_height_bound() {
        let hash = Hash::new_from_array([7; 32]);
        let valid = json!({"value": {"blockhash": hash.to_string(), "lastValidBlockHeight": 123}});
        assert_eq!(
            parse_latest_blockhash_result(&valid),
            Ok((Hash::new_from_array([7; 32]), 123))
        );
        for invalid in [
            json!({"value": {"blockhash": hash.to_string()}}),
            json!({"value": {"blockhash": hash.to_string(), "lastValidBlockHeight": null}}),
            json!({"value": {"blockhash": hash.to_string(), "lastValidBlockHeight": "123"}}),
            json!({"value": {"blockhash": hash.to_string(), "lastValidBlockHeight": -1}}),
            json!({"value": {"blockhash": hash.to_string(), "lastValidBlockHeight": 0}}),
        ] {
            assert_eq!(
                parse_latest_blockhash_result(&invalid),
                Err(PortError::Decode("lastValidBlockHeight".into()))
            );
        }
    }

    // ------------------------------------------- rpc-pacer-per-method

    /// A fake transport over the pacer alone: each call takes its turn,
    /// is stamped, and is answered by `answer(method, since start)`
    /// (429 / 503 / 200), which the pacer is told as `RpcClient::call`
    /// tells it.
    /// (method, when its turn came, the status it was answered).
    type Stamp = (String, tokio::time::Instant, u16);
    /// The fake server: (method, time since start) → HTTP status.
    type Answer = Box<dyn Fn(&str, Duration) -> u16 + Send + Sync>;

    struct Fake {
        pacer: Arc<Pacer>,
        t0: tokio::time::Instant,
        stamps: std::sync::Mutex<Vec<Stamp>>,
        answer: Answer,
    }

    impl Fake {
        fn new(
            gap_ms: u64,
            max_ms: u64,
            scope: PacerScope,
            answer: impl Fn(&str, Duration) -> u16 + Send + Sync + 'static,
        ) -> Arc<Fake> {
            Arc::new(Fake {
                pacer: Pacer::with_scope(
                    Duration::from_millis(gap_ms),
                    Duration::from_millis(max_ms),
                    scope,
                ),
                t0: tokio::time::Instant::now(),
                stamps: Default::default(),
                answer: Box::new(answer),
            })
        }

        async fn call(&self, method: &str) -> u16 {
            self.pacer.turn_for(method).await;
            let now = tokio::time::Instant::now();
            let status = (self.answer)(method, now - self.t0);
            self.stamps
                .lock()
                .unwrap()
                .push((method.to_string(), now, status));
            match status {
                429 => self.pacer.throttled_method(method, None).await,
                503 => self.pacer.throttled_for(None).await,
                _ => self.pacer.ok_for(method).await,
            }
            status
        }

        fn stamps(&self) -> Vec<Stamp> {
            let mut v = self.stamps.lock().unwrap().clone();
            v.sort_by_key(|s| s.1);
            v
        }

        /// Every two consecutive calls (any methods) at least `gap` apart.
        fn assert_gap(&self) {
            let gap = self.pacer.min_gap;
            let v = self.stamps();
            for w in v.windows(2) {
                assert!(
                    w[1].1 - w[0].1 >= gap,
                    "{} then {} only {:?} apart (< {gap:?})",
                    w[0].0,
                    w[1].0,
                    w[1].1 - w[0].1
                );
            }
        }
    }

    fn run_mt<F: std::future::Future>(f: F) -> F::Output {
        tokio::runtime::Builder::new_multi_thread()
            .worker_threads(4)
            .enable_all()
            .build()
            .unwrap()
            .block_on(f)
    }

    /// (3a) getTransaction is answered 429 for the first 1.5 s; meanwhile
    /// getAccountInfo keeps flowing one min gap apart and is never held up
    /// by getTransaction's penalty (before: every 429 froze it too).
    #[test]
    fn pm1_a_get_transaction_storm_does_not_freeze_get_account_info() {
        run_mt(async {
            let f = Fake::new(20, 30_000, PacerScope::Method, |m, t| {
                if m == "getTransaction" && t < Duration::from_millis(1500) {
                    429
                } else {
                    200
                }
            });
            let fa = f.clone();
            let storm = tokio::spawn(async move {
                // Retries until answered (as PUBLIC_RETRIES, unbounded here).
                for _ in 0..3 {
                    while fa.call("getTransaction").await == 429 {}
                }
            });
            let t = tokio::time::Instant::now();
            for _ in 0..40 {
                assert_eq!(f.call("getAccountInfo").await, 200);
            }
            let reads = t.elapsed();
            // 40 calls at 20 ms, sharing the turns with getTransaction's
            // few: well under the 1.5 s storm plus its ≥ 500 ms penalties.
            assert!(reads < Duration::from_millis(1400), "{reads:?}");
            assert!(f.pacer.penalty_of("getAccountInfo").is_zero());
            assert!(f.pacer.penalty_of("getTransaction") >= Duration::from_millis(500));
            storm.await.unwrap();
            f.assert_gap();
            let v = f.stamps();
            let tx: Vec<_> = v.iter().filter(|s| s.0 == "getTransaction").collect();
            // 429s at ~0, 0.5, 1.5 s (penalties 500 ms, 1 s, jitter ≤ 25 %),
            // then 3 answered: few calls, not one per gap.
            assert!(tx.len() <= 7, "{}", tx.len());
            for w in tx.windows(2).filter(|w| w[0].2 == 429) {
                assert!(
                    w[1].1 - w[0].1 >= Duration::from_millis(500),
                    "{:?}",
                    w[1].1 - w[0].1
                );
            }
            assert!(
                f.pacer.penalty_of("getTransaction").is_zero(),
                "reset by its 200"
            );
            let st = f.pacer.methods();
            let gai = st.iter().find(|s| s.method == "getAccountInfo").unwrap();
            assert_eq!((gai.calls, gai.throttles), (40, 0));
        });
    }

    /// (4) The old behaviour stays one switch away: under
    /// `PacerScope::Process` the same storm holds getAccountInfo back too.
    #[test]
    fn pm2_process_scope_is_the_old_pacer() {
        run_mt(async {
            let f = Fake::new(20, 30_000, PacerScope::Process, |m, _| {
                if m == "getTransaction" {
                    429
                } else {
                    200
                }
            });
            assert_eq!(f.call("getTransaction").await, 429);
            let t = tokio::time::Instant::now();
            assert_eq!(f.call("getAccountInfo").await, 200);
            assert!(
                t.elapsed() >= Duration::from_millis(500),
                "{:?}",
                t.elapsed()
            );
            assert!(
                f.pacer.penalty_of("getTransaction").is_zero(),
                "any 200 resets it"
            );
            // ...and the method scope does not wait.
            let g = Fake::new(20, 30_000, PacerScope::Method, |m, _| {
                if m == "getTransaction" {
                    429
                } else {
                    200
                }
            });
            assert_eq!(g.call("getTransaction").await, 429);
            let t = tokio::time::Instant::now();
            assert_eq!(g.call("getAccountInfo").await, 200);
            assert!(
                t.elapsed() < Duration::from_millis(300),
                "{:?}",
                t.elapsed()
            );
        });
    }

    /// (3b) Per method: doubling from 500 ms, Retry-After as a floor, the
    /// cap, jitter ≤ 25 %, and a reset by that method's 200 only.
    #[test]
    fn pm3_penalty_cap_jitter_and_reset_are_per_method() {
        run(async {
            let p = Pacer::with_scope(
                Duration::from_millis(1),
                Duration::from_secs(3),
                PacerScope::Method,
            );
            let ms = Duration::from_millis;
            let mut seen = vec![];
            for _ in 0..4 {
                let t = tokio::time::Instant::now();
                p.throttled_method("getTransaction", None).await;
                let pen = p.penalty_of("getTransaction");
                let held = p.held_until("getTransaction", t).unwrap() - t;
                assert!(
                    held >= pen && held <= pen + pen / 4 + ms(5),
                    "{held:?} vs {pen:?}"
                );
                seen.push(pen);
            }
            assert_eq!(
                seen,
                vec![ms(500), ms(1000), ms(2000), ms(3000)],
                "capped at 3 s"
            );
            p.throttled_method("getMultipleAccounts", Some(Duration::from_secs(10)))
                .await;
            assert_eq!(
                p.penalty_of("getMultipleAccounts"),
                ms(3000),
                "Retry-After capped"
            );
            p.throttled_method("getSlot", Some(Duration::from_secs(2)))
                .await;
            assert_eq!(
                p.penalty_of("getSlot"),
                ms(2000),
                "Retry-After as the floor"
            );
            assert!(p.penalty_of("getAccountInfo").is_zero());
            assert!(p
                .held_until("getAccountInfo", tokio::time::Instant::now())
                .is_none());
            p.ok_for("getTransaction").await;
            assert!(p.penalty_of("getTransaction").is_zero());
            assert_eq!(
                p.penalty_of("getMultipleAccounts"),
                ms(3000),
                "not reset by another's 200"
            );
            assert_eq!(p.penalty().await, ms(3000), "the largest");
            // After the reset, the next 429 starts over at 500 ms.
            p.throttled_method("getTransaction", None).await;
            assert_eq!(p.penalty_of("getTransaction"), ms(500));
        });
    }

    /// (3c) Five methods hammering at once, one of them throttled now and
    /// then, one 503: the process never goes faster than one call per gap.
    #[test]
    fn pm4_total_rate_never_exceeds_one_per_min_gap() {
        run_mt(async {
            let n = std::sync::Arc::new(AtomicU64::new(0));
            let n2 = n.clone();
            let f = Fake::new(15, 400, PacerScope::Method, move |m, _| {
                let k = n2.fetch_add(1, Ordering::Relaxed);
                if k == 30 {
                    503
                } else if m == "getTransaction" && k.is_multiple_of(3) {
                    429
                } else {
                    200
                }
            });
            let methods = [
                "getTransaction",
                "getAccountInfo",
                "getMultipleAccounts",
                "getSignaturesForAddress",
                "getSlot",
            ];
            let t = tokio::time::Instant::now();
            let tasks: Vec<_> = methods
                .iter()
                .map(|m| {
                    let f = f.clone();
                    let m = m.to_string();
                    tokio::spawn(async move {
                        for _ in 0..12 {
                            f.call(&m).await;
                        }
                    })
                })
                .collect();
            for t in tasks {
                t.await.unwrap();
            }
            let el = t.elapsed();
            f.assert_gap();
            let v = f.stamps();
            assert_eq!(v.len(), 60);
            // 60 calls ⇒ ≥ 59 gaps.
            assert!(el >= Duration::from_millis(15 * 59), "{el:?}");
            assert_eq!(f.pacer.methods().iter().map(|s| s.calls).sum::<u64>(), 60);
            // The 503 pushed back every method: no call within 500 ms of it.
            let at = v.iter().find(|s| s.2 == 503).unwrap().1;
            let next = v.iter().find(|s| s.1 > at).unwrap().1;
            assert!(next - at >= Duration::from_millis(400), "{:?}", next - at);
        });
    }

    /// (2) The throttle line is written at most once per method per minute
    /// (with the count of the ones not written), per method.
    #[test]
    fn pm5_throttle_log_once_per_minute_per_method() {
        run(async {
            let p = Pacer::with_scope(
                Duration::from_millis(1),
                Duration::from_secs(1),
                PacerScope::Method,
            );
            let unlogged = |m: &str| p.map().get(m).map(|s| (s.unlogged, s.throttles));
            p.throttled_method("getTransaction", None).await;
            assert_eq!(
                unlogged("getTransaction"),
                Some((0, 1)),
                "the first is logged"
            );
            for _ in 0..5 {
                p.throttled_method("getTransaction", None).await;
            }
            assert_eq!(
                unlogged("getTransaction"),
                Some((5, 6)),
                "within a minute: held"
            );
            p.throttled_method("getSlot", None).await;
            assert_eq!(
                unlogged("getSlot"),
                Some((0, 1)),
                "another method has its own minute"
            );
            // A minute later the next one is written with the 5 held back.
            p.map().get_mut("getTransaction").unwrap().logged_at =
                Some(tokio::time::Instant::now() - THROTTLE_LOG_EVERY);
            p.throttled_method("getTransaction", None).await;
            assert_eq!(unlogged("getTransaction"), Some((0, 7)));
        });
    }

    #[test]
    fn pm6_scope_from_env_defaults_to_method() {
        // Read only (no set_var in a threaded test binary): whatever the
        // runner's environment, the parse is total.
        let s = PacerScope::from_env();
        match std::env::var("FCLIENT_PACER_SCOPE").as_deref() {
            Ok("process") => assert_eq!(s, PacerScope::Process),
            _ => assert_eq!(s, PacerScope::Method),
        }
    }
}
