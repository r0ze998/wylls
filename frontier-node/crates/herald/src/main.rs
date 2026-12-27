//! `frontier-herald` (M1 contract §8.4): ingest → fold → files, and the
//! origin serving `/h/*`, `WS /h/ws`, `/frontier/*` and `/gw/*`.
//!
//! ```text
//! frontier-herald --data DIR --program B58 --season ID --rpc http://127.0.0.1:41010
//!     [--listen 127.0.0.1:41040] [--source localnet|rpc] [--cluster localnet]
//!     (--source rpc requires --cluster: the name /h/season gives the chain)
//!     [--rpc-fallback URL[,URL]] [--rpc-header-file FILE]  (--source rpc; an empty --rpc-fallback = none)
//!     [--expected-genesis-hash B58]  (--source rpc: every --rpc / --rpc-fallback / --witness URL must
//!      answer this to getGenesisHash before it is used, or the herald stops. Without it `--cluster
//!      devnet|testnet|mainnet-beta` expects that cluster's hash from every non-loopback URL, and any
//!      other name refuses only mainnet-beta's. fclient::cluster)
//!     [--origin SIG] [--witness URL]   (rpc source: history coverage checks)
//!     [--rpc-min-gap-ms 150]  (rpc source: least time between two calls to --rpc; 0 = unpaced)
//!     [--web DIR] [--relay 127.0.0.1:41033] [--test-key | --drand-info FILE]
//!     [--checkpoint-slots 150] [--poll-ms 200] [--quotas JSON]
//!     [--clock-ms N]  (how often the Clock (live slot) is read, beside the pulls; default = --poll-ms)
//!     [--pull-max 50]  (rpc source: the most transactions one pull fetches; the rest follow in
//!      the next pulls, each chunk archived, folded and published on its own)
//!     [--wide-index PATH]  (feature wide-index-read-experimental, read-only)
//!     [--public-host NAME[,NAME…]]  (B13: the names the TLS proxy serves;
//!      every request's Host, and a WS Origin, must name loopback or one of them)
//!     [--chat-dir DIR [--chat-admin-token-file FILE]]  (nation chat `/h/chat/*`, src/chat.rs; off
//!      without it. DIR holds the messages and reports and is never served; FILE the operator's token)
//!     [--read-limit 600/60 | off]  (v1-load-test: per client address, the `/h/*` reads a burst may
//!      take, then per second; loopback exempt; over it 429 TooManyReads + Retry-After. src/readlimit.rs)
//!     [--header-timeout 10/120 | off]  (v1-herald-harden: seconds a remote / loopback peer has to send a
//!      request head, also the idle keep-alive time; one number = remote, loopback 120. src/conn.rs)
//!     [--max-connections 16384 | off]  (open HTTP connections at most; upgraded WS not counted)
//!     [--body-timeout 30/60 | off]  (v1-herald-gw-body: seconds a remote / loopback peer has to send a
//!      whole `/gw` body once its head is in, else 408 RequestTimeout + close; one number = remote, loopback 60)
//!     [--keeper-health FILE]  (loud-keeper: the keeper's `health_file`, `<journal>.health.json` by default: its
//!      SOL per pool, days left and unpaid writes in `/h/status` `keeper`. src/settling.rs; an empty value = not given)
//! --source read-only requires a matching herald.ckpt and --wide-index; no RPC/ingest/write.
//! frontier-herald --fixture conquest --data DIR --listen 127.0.0.1:PORT [--web DIR]
//!     [--relay HOST:PORT] [--chat-dir DIR] [--public-host NAME] [--read-limit …]
//!     [--header-timeout …] [--max-connections …] [--body-timeout …]
//!     (v1-load-test: the relay, chat and read limit as above, for a local load test)
//! ```
//! `--fixture conquest` (MC contract §8.4, CQ2-E) folds the synthetic
//! conquest mini-season (`herald_fold::cqfixture`) into `DIR` and serves it
//! read-only (no ingest, no chain); CQ3-E's recorded mini-season replaces
//! the synthetic one. `--listen` is required in this mode: the fixture's
//! well-known port (41900) is assigned at Gate CQ3 and is held by another
//! service until then (use a port in 41400–41599).
//! The listen port must be 41000–41999 (or 0) and never a reserved port
//! (§10.3). Stop with Ctrl-C: the fold is checkpointed on the way out.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, RwLock};
use std::time::Duration;

use fclient::rpc::RpcPort;
use findex::{Enriched, LocalnetFeed, RpcPoll};
use herald_fold::fold::Fold;
use herald_fold::runner::{self, Ingest, IngestCfg};
use herald_fold::server::{self, App};
use herald_fold::views::SeasonStatic;
use solana_address::Address;
use tokio::sync::{broadcast, watch};

/// `--public-host a.example,b.example` → the herald's host policy (B13).
fn hosts(a: &HashMap<String, String>) -> Result<herald_fold::server::HostPolicy, String> {
    let names: Vec<&str> = a
        .get("public-host")
        .map(|v| v.split(',').collect())
        .unwrap_or_default();
    herald_fold::server::HostPolicy::with_public(&names)
}

/// `--read-limit BURST/PER_SECOND | off` → the `/h/*` read limiter (default 600/60).
fn reads_of(a: &HashMap<String, String>) -> Result<herald_fold::readlimit::ReadLimiter, String> {
    let limit = match a.get("read-limit") {
        Some(v) => herald_fold::readlimit::parse_read_limit(v)?,
        None => Some(herald_fold::readlimit::READ_LIMIT_DEFAULT),
    };
    match limit {
        Some(l) => eprintln!(
            "frontier-herald: /h/* reads per client address: {} then {}/s (loopback exempt)",
            l.burst, l.per_second
        ),
        None => eprintln!("frontier-herald: /h/* read limit off"),
    }
    Ok(herald_fold::readlimit::ReadLimiter::new(limit))
}

/// `--header-timeout REMOTE[/LOOPBACK] | off`, `--max-connections N | off` → the accept loop (src/conn.rs);
/// `--body-timeout REMOTE[/LOOPBACK] | off` → the `/gw` body deadline (v1-herald-gw-body).
fn conn_of(a: &HashMap<String, String>) -> Result<herald_fold::conn::ConnCfg, String> {
    let mut c = herald_fold::conn::ConnCfg::default();
    if let Some(v) = a.get("header-timeout") {
        (c.header_timeout_remote, c.header_timeout_loopback) =
            herald_fold::conn::parse_header_timeout(v)?;
    }
    if let Some(v) = a.get("max-connections") {
        c.max_connections = herald_fold::conn::parse_max_connections(v)?;
    }
    if let Some(v) = a.get("body-timeout") {
        (c.body_timeout_remote, c.body_timeout_loopback) =
            herald_fold::conn::parse_body_timeout(v)?;
    }
    let secs = |d: Option<Duration>| d.map_or("off".into(), |d| format!("{} s", d.as_secs()));
    eprintln!(
        "frontier-herald: header timeout {} (remote) / {} (loopback); connections at most {}; /gw body {} (remote) / {} (loopback)",
        secs(c.header_timeout_remote),
        secs(c.header_timeout_loopback),
        c.max_connections.map_or("off".into(), |n| n.to_string()),
        secs(c.body_timeout_remote),
        secs(c.body_timeout_loopback)
    );
    Ok(c)
}

/// `--chat-dir DIR [--chat-admin-token-file FILE]` → the nation chat, or none (src/chat.rs).
fn chat_of(a: &HashMap<String, String>) -> Result<Option<Arc<herald_fold::chat::Chat>>, String> {
    let Some(dir) = a.get("chat-dir") else {
        if a.contains_key("chat-admin-token-file") {
            return Err("--chat-admin-token-file needs --chat-dir".into());
        }
        return Ok(None);
    };
    let token = match a.get("chat-admin-token-file") {
        Some(p) => Some(
            std::fs::read_to_string(p)
                .map_err(|e| format!("--chat-admin-token-file {p}: {e}"))?
                .trim()
                .to_string(),
        ),
        None => None,
    };
    let c = herald_fold::chat::Chat::open(PathBuf::from(dir), token)?;
    eprintln!("frontier-herald: nation chat on (/h/chat/*), store {dir}");
    Ok(Some(Arc::new(c)))
}

/// Flags whose value may be missing (G-16): a systemd unit passes
/// `--rpc-fallback ${WYLLS_RPC_FALLBACK}`; with the variable empty that is
/// one empty argument, and written `$WYLLS_RPC_FALLBACK` it is no argument
/// at all, so the next `--flag` (or the end) follows directly. Both mean
/// "not configured" (an empty value), never the next flag taken as a URL.
const BLANK_OK: [&str; 3] = ["rpc-fallback", "expected-genesis-hash", "keeper-health"];

fn args() -> Result<HashMap<String, String>, String> {
    parse_args(std::env::args().skip(1))
}

/// `--key value …` → a map (`--test-key` takes no value; [`BLANK_OK`]).
fn parse_args(it: impl Iterator<Item = String>) -> Result<HashMap<String, String>, String> {
    let mut m = HashMap::new();
    let mut it = it.peekable();
    while let Some(a) = it.next() {
        let k = a
            .strip_prefix("--")
            .ok_or(format!("unexpected argument {a}"))?
            .to_string();
        if k == "test-key" {
            m.insert(k, "1".into());
            continue;
        }
        if BLANK_OK.contains(&k.as_str()) && it.peek().is_none_or(|n| n.starts_with("--")) {
            m.insert(k, String::new());
            continue;
        }
        let v = it.next().ok_or(format!("--{k} needs a value"))?;
        m.insert(k, v);
    }
    Ok(m)
}

/// The herald's RPC flags beside `--rpc`, checked before anything is opened
/// or bound (no I/O but reading the header file).
struct RpcFlags {
    /// `--rpc-fallback URL[,URL]` (v1-rpc-fallback), each on its own pacer.
    fallbacks: Vec<String>,
    /// `--rpc-header-file` (`Name: value`, sent to `--rpc` only).
    header: Option<fclient::https::RpcHeader>,
    /// The cluster guard of `--source rpc` (G-15, `fclient::cluster`):
    /// `--cluster devnet` (testnet, mainnet-beta) expects that cluster's
    /// genesis hash, `--expected-genesis-hash H` exactly `H`. `None` for
    /// every other source (no public RPC is read).
    gate: Option<Arc<fclient::cluster::GenesisGate>>,
}

/// A blank value (an empty systemd variable) is the flag not given (G-16).
fn given<'a>(a: &'a HashMap<String, String>, k: &str) -> Option<&'a str> {
    a.get(k).map(|v| v.trim()).filter(|v| !v.is_empty())
}

fn rpc_flags(a: &HashMap<String, String>, rpc: &str, cluster: &str) -> Result<RpcFlags, String> {
    let (fallback, header, hash) = (
        given(a, "rpc-fallback"),
        a.get("rpc-header-file"),
        given(a, "expected-genesis-hash"),
    );
    if a.get("source").map(String::as_str) != Some("rpc") {
        if fallback.is_some() || header.is_some() {
            return Err("--rpc-fallback / --rpc-header-file need --source rpc".into());
        }
        if hash.is_some() {
            return Err("--expected-genesis-hash needs --source rpc".into());
        }
        return Ok(RpcFlags {
            fallbacks: vec![],
            header: None,
            gate: None,
        });
    }
    Ok(RpcFlags {
        fallbacks: fallback
            .map(|v| fclient::rpc::parse_fallbacks(rpc, v))
            .transpose()?
            .unwrap_or_default(),
        header: header
            .map(|f| fclient::https::RpcHeader::from_file(f.as_ref()))
            .transpose()?,
        gate: Some(Arc::new(
            fclient::cluster::GenesisGate::new(Some(cluster), hash)
                .map_err(|e| format!("--expected-genesis-hash / --cluster: {e}"))?,
        )),
    })
}

/// `--fixture conquest`: fold the synthetic conquest season, then serve it.
async fn fixture_conquest(a: &HashMap<String, String>) -> Result<(), String> {
    let data = PathBuf::from(a.get("data").ok_or("--data is required")?);
    let listen = a
        .get("listen")
        .cloned()
        .ok_or("--listen is required with --fixture (41400-41599 until Gate CQ3 assigns 41900)")?;
    let port: u16 = listen
        .rsplit(':')
        .next()
        .and_then(|p| p.parse().ok())
        .ok_or("--listen: host:port")?;
    if !herald_fold::port_allowed(port) {
        return Err(format!(
            "--listen port {port}: services use 41000-41999 and never a reserved port"
        ));
    }
    let host_policy = hosts(a)?;
    use herald_fold::cqfixture;
    let txs = cqfixture::mini_season();
    let cfg = IngestCfg::new(&data, cqfixture::program(), cqfixture::SEASON_ID);
    let (diffs, _) = broadcast::channel(4_096);
    let _lock = runner::lock(&data)?;
    let mut ing = Ingest::open(cfg.clone(), diffs.clone())?;
    let mut src = cqfixture::VecSource {
        txs,
        pos: 0,
        batch: 500,
    };
    ing.findex.resume(&mut src);
    while ing.step(&mut src).await? > 0 {}
    ing.checkpoint()?;
    let mut app = App::new(
        ing.fold.clone(),
        herald_fold::files::Out::new(cfg.files_dir()),
        SeasonStatic {
            cluster: "fixture".into(),
            drand: fclient::beacon::TestKey::new().info(),
            quotas: serde_json::json!({"perDay": 40, "burst": 60}),
        },
        diffs,
    );
    app.web = a.get("web").map(PathBuf::from);
    app.index = Some(cfg.index_path());
    app.hosts = host_policy;
    // v1-load-test: a local load test proxies /gw to a relay and may open the chat
    app.relay = a.get("relay").cloned();
    app.chat = chat_of(a)?;
    app.reads = reads_of(a)?;
    app.conn = conn_of(a)?;
    let listener = tokio::net::TcpListener::bind(&listen)
        .await
        .map_err(|e| format!("{listen}: {e}"))?;
    eprintln!(
        "frontier-herald: --fixture conquest (season {}) on http://{}",
        cqfixture::SEASON_ID,
        listener.local_addr().map_err(|e| e.to_string())?
    );
    tokio::select! {
        r = server::serve(listener, Arc::new(app)) => r.map_err(|e| e.to_string()),
        _ = tokio::signal::ctrl_c() => Ok(()),
    }
}

/// The cluster `/h/season` names (2026-11-17). Clients act on it: the web
/// client turns on the localnet clock, the localnet sample world and the dev
/// wallet, and picks the wallet's chain, from `cluster == "localnet"`
/// (permutation-server/web/frontier app.mjs `FS.chain.setAccelerated`,
/// `FS.sample`; controller.mjs `enableDevWallet`, `wallet.chainOf`). The
/// localnet source reads `frontier-localnet` (its `frontier_*` methods), so
/// its default "localnet" is what it reads. `--source rpc` reads any
/// Solana RPC, and the herald cannot tell which chain that is: without
/// `--cluster` it said "localnet" for a public chain. It is now required
/// there (blank refused); the public playtest runbook already passes it
/// (docs/frontier/m1/PLAYTEST-RUNBOOK.md, `--cluster devnet`). Every other
/// source keeps its value exactly as before.
fn season_cluster(source: Option<&str>, cluster: Option<&str>) -> Result<String, String> {
    if source == Some("rpc") {
        return match cluster {
            Some(c) if !c.trim().is_empty() => Ok(c.to_string()),
            _ => Err(
                "--source rpc requires --cluster NAME (the cluster /h/season names; \
                      the herald cannot tell which chain an RPC serves)"
                    .into(),
            ),
        };
    }
    Ok(cluster
        .map(str::to_string)
        .unwrap_or_else(|| "localnet".into()))
}

async fn main_inner() -> Result<(), String> {
    let a = args()?;
    #[cfg(not(feature = "wide-index-read-experimental"))]
    if a.contains_key("wide-index") || a.get("source").is_some_and(|s| s == "read-only") {
        return Err("--wide-index / read-only require feature wide-index-read-experimental".into());
    }
    #[cfg(not(feature = "local-play-bootstrap"))]
    if a.contains_key("local-play-metadata") {
        return Err("--local-play-metadata requires feature local-play-bootstrap".into());
    }
    match a.get("fixture").map(String::as_str) {
        Some("conquest") => return fixture_conquest(&a).await,
        Some(x) => return Err(format!("--fixture {x}: only `conquest`")),
        None => {}
    }
    let need = |k: &str| a.get(k).cloned().ok_or(format!("--{k} is required"));
    let data = PathBuf::from(need("data")?);
    let program: Address = need("program")?
        .parse()
        .map_err(|_| "--program: not base58")?;
    let season: u64 = need("season")?
        .parse()
        .map_err(|_| "--season: not a number")?;
    let read_only = a.get("source").is_some_and(|s| s == "read-only");
    if read_only && !a.contains_key("wide-index") {
        return Err("--source read-only requires --wide-index PATH".into());
    }
    // Before anything is opened or bound: the cluster /h/season will name.
    let cluster = season_cluster(
        a.get("source").map(String::as_str),
        a.get("cluster").map(String::as_str),
    )?;
    let rpc = if read_only {
        String::new()
    } else {
        need("rpc")?
    };
    // v1-rpc-fallback and the cluster guard, checked before anything is
    // opened or bound.
    let RpcFlags {
        fallbacks: rpc_fallbacks,
        header: rpc_header,
        gate: rpc_gate,
    } = rpc_flags(&a, &rpc, &cluster)?;
    let host_policy = hosts(&a)?;
    let listen = a.get("listen").cloned().unwrap_or("127.0.0.1:41040".into());
    let port: u16 = listen
        .rsplit(':')
        .next()
        .and_then(|p| p.parse().ok())
        .ok_or("--listen: host:port")?;
    if !herald_fold::port_allowed(port) {
        return Err(format!(
            "--listen port {port}: M1 services use 41000-41999 and never a reserved port"
        ));
    }
    let drand = if a.contains_key("test-key") {
        fclient::beacon::TestKey::new().info()
    } else if let Some(p) = a.get("drand-info") {
        let v: serde_json::Value =
            serde_json::from_slice(&std::fs::read(p).map_err(|e| e.to_string())?)
                .map_err(|e| e.to_string())?;
        fclient::beacon::parse_info_json(&v).ok_or("--drand-info: not a drand info JSON")?
    } else {
        fclient::beacon::quicknet_info()
    };
    let quotas = match a.get("quotas") {
        Some(q) => serde_json::from_str(q).map_err(|e| format!("--quotas: {e}"))?,
        None => serde_json::json!({"perDay": 40, "burst": 60}),
    };
    let mut cfg = IngestCfg::new(&data, program, season);
    cfg.exact_post = a.get("source").map(String::as_str).unwrap_or("localnet") == "localnet";
    if let Some(n) = a.get("checkpoint-slots") {
        cfg.checkpoint_slots = n.parse().map_err(|_| "--checkpoint-slots")?;
    }
    // (`--output compact-v1`: a NEW world's data directory keeps only the `.gz` of each output file; files.rs, runner.rs.
    //  `--output compact-v2` (TEST-ONLY): the same, and its findex store gzip-compressed — findex::codec)
    match a.get("output").map(String::as_str) {
        None => {}
        Some("compact-v1") if !read_only => cfg.compact_output = true,
        Some("compact-v2") if !read_only => {
            cfg.compact_output = true;
            cfg.store_codec = findex::codec::Codec::GzipV1;
        }
        Some(x) => {
            return Err(format!(
                "--output {x}: only `compact-v1` or `compact-v2`, and not with --source read-only"
            ))
        }
    }
    let poll = Duration::from_millis(
        a.get("poll-ms")
            .map(|v| v.parse().unwrap_or(200))
            .unwrap_or(200),
    );
    // herald-pull-chunk: the Clock on its own timer (default: as often as an idle poll, as before).
    let clock_every = match a.get("clock-ms") {
        Some(v) => Duration::from_millis(
            v.parse::<u64>()
                .ok()
                .filter(|&n| n > 0)
                .ok_or("--clock-ms: a number > 0")?,
        ),
        None => poll,
    };
    // Opt-in local-play bootstrap: checked before the data directory is
    // created or any archive opened (a new/empty directory, the localnet
    // source, a loopback RPC, the runner's own program/season/RPC).
    #[cfg(feature = "local-play-bootstrap")]
    let local_play = match a.get("local-play-metadata") {
        None => None,
        Some(path) => {
            use herald_fold::local_play;
            if read_only || a.get("source").map(String::as_str).unwrap_or("localnet") != "localnet"
            {
                return Err("--local-play-metadata needs --source localnet".into());
            }
            local_play::loopback_rpc(&rpc)?;
            local_play::loopback_listen(&listen)?;
            local_play::fresh_data_dir(&data)?;
            let text =
                std::fs::read_to_string(path).map_err(|e| format!("--local-play-metadata: {e}"))?;
            let e = local_play::expected(&text, &program, season, &rpc)?;
            let snap = local_play::read(&rpc, &e).await?;
            local_play::check(&e, &snap)?;
            Some((e, snap))
        }
    };
    let (diffs, _) = broadcast::channel(4_096);
    let _lock = (!read_only).then(|| runner::lock(&data)).transpose()?;
    let mut refused = None;
    let ing = if read_only {
        None
    } else {
        match Ingest::open(cfg.clone(), diffs.clone()) {
            Ok(ing) => Some(ing),
            // The page comes from here, too: without this process its
            // address is dead, and nobody tells the visitor why.
            Err(e) if a.contains_key("web") && e.contains(findex::DAMAGED) => {
                refused = Some(e);
                None
            }
            Err(e) => return Err(e),
        }
    };
    #[cfg(feature = "local-play-bootstrap")]
    let local_play_status = match (&local_play, &ing) {
        (Some((e, snap)), Some(ing)) => {
            let mut f = ing.fold.write().map_err(|_| "fold lock poisoned")?;
            Some(herald_fold::local_play::seed(&mut f, e, snap)?)
        }
        _ => None,
    };
    let fold = match &ing {
        Some(ing) => ing.fold.clone(),
        None if refused.is_some() => Arc::new(RwLock::new(Fold::new(cfg.fold_cfg(), cfg.out()))),
        None => {
            #[cfg(feature = "wide-index-read-experimental")]
            {
                herald_fold::wide_read::load_read_only_fold(&cfg)?
            }
            #[cfg(not(feature = "wide-index-read-experimental"))]
            {
                return Err("read-only feature unavailable".into());
            }
        }
    };
    let mut app = App::new(
        fold,
        cfg.out(),
        SeasonStatic {
            cluster,
            drand,
            quotas,
        },
        diffs,
    );
    app.web = a.get("web").map(PathBuf::from);
    #[cfg(feature = "local-play-bootstrap")]
    {
        app.local_play = local_play_status;
    }
    app.relay = if read_only {
        None
    } else {
        a.get("relay").cloned()
    };
    app.index = (!read_only).then(|| cfg.index_path());
    app.wide_index = a.get("wide-index").map(PathBuf::from);
    app.keeper_health = given(&a, "keeper-health").map(PathBuf::from);
    eprintln!(
        "frontier-herald: Host allow-list {}",
        host_policy.names().join(", ")
    );
    app.hosts = host_policy;
    app.chat = chat_of(&a)?;
    app.reads = reads_of(&a)?;
    app.conn = conn_of(&a)?;
    app.down = refused.is_some().then_some("ArchiveRefused");
    if let Some(c) = app.chat.clone() {
        // (messages and reports are dropped 7 days after they were posted, also while nobody asks)
        tokio::spawn(async move {
            let mut t = tokio::time::interval(Duration::from_secs(600));
            loop {
                t.tick().await;
                c.prune_and_save();
            }
        });
    }
    let listener = tokio::net::TcpListener::bind(&listen)
        .await
        .map_err(|e| format!("{listen}: {e}"))?;
    eprintln!(
        "frontier-herald: {} season {season} on http://{}",
        program,
        listener.local_addr().map_err(|e| e.to_string())?
    );
    let only_page = refused.is_some();
    if let Some(why) = refused {
        // (the archive is left alone from here on: somebody is about to
        // repair it, and to open a directory that was moved aside makes a
        // new one in its place)
        tokio::spawn(async move {
            let mut t = tokio::time::interval(Duration::from_secs(60));
            loop {
                t.tick().await;
                eprintln!("frontier-herald: only the page is served, not the world: {why}. Then start the herald again");
            }
        });
    }
    if read_only || only_page {
        return tokio::select! {
            r = server::serve(listener, Arc::new(app)) => r.map_err(|e| e.to_string()),
            _ = tokio::signal::ctrl_c() => Ok(()),
        };
    }
    let ing = ing.ok_or("missing ingest")?;
    let srv = tokio::spawn(server::serve(listener, Arc::new(app)));
    let (stop_tx, stop) = watch::channel(false);
    tokio::spawn(async move {
        let _ = tokio::signal::ctrl_c().await;
        let _ = stop_tx.send(true);
    });
    let res = match a.get("source").map(String::as_str).unwrap_or("localnet") {
        "localnet" => {
            // The ledger's id (`frontier_status.runId`): an archive of another
            // ledger is refused instead of resumed (findex `LocalnetFeed`).
            // (verifier-alt-archive: each lookup table's first use archived
            // with a snapshot of the table, read from the same node.)
            let mut feed = LocalnetFeed::new(RpcPort::localnet(rpc.clone(), program))
                .with_program(program)
                .with_table_reads(fclient::rpc::RpcClient::new(rpc.clone()));
            if let Ok(v) = fclient::rpc::RpcClient::new(rpc.clone())
                .call("frontier_status", serde_json::json!([]))
                .await
            {
                if let Some(id) = v.get("runId").and_then(|x| x.as_str()) {
                    feed = feed.with_ledger(id);
                }
                // The ledger size now: a later check sees a ledger that shrank.
                if let Some(b) = v.get("ledgerBytes").and_then(|x| x.as_u64()) {
                    feed = feed.with_ledger_bytes(b);
                }
            }
            let clock = RpcPort::localnet(rpc.clone(), program);
            runner::run_with(ing, feed, Some(clock), poll, clock_every, stop).await
        }
        "rpc" => {
            // G1/G3 checks (findex `RpcPoll::coverage`): without them the
            // archived range is reported unverifiable, not complete.
            // One pacer for every call to `--rpc` (the public devnet RPC is
            // rate-limited per IP; a 429 backs off its method, a 503 all): 150 ms
            // unless `--rpc-min-gap-ms` says otherwise (0: unpaced).
            let gap: u64 = match a.get("rpc-min-gap-ms") {
                Some(v) => v.parse().map_err(|_| "--rpc-min-gap-ms: a number")?,
                None => 150,
            };
            let pacer = (gap > 0).then(|| {
                fclient::rpc::Pacer::new(Duration::from_millis(gap), Duration::from_secs(30))
            });
            // v1-rpc-fallback: each fallback on a pacer of its own (same gap).
            let fallbacks: Vec<_> = rpc_fallbacks
                .iter()
                .map(|u| {
                    let p = (gap > 0).then(|| {
                        fclient::rpc::Pacer::new(
                            Duration::from_millis(gap),
                            Duration::from_secs(30),
                        )
                    });
                    (u.clone(), p)
                })
                .collect();
            let paced = |url: &str| {
                let mut c = fclient::rpc::RpcClient::new(url);
                if let Some(p) = &pacer {
                    c = c.with_pacer(p.clone());
                }
                if let Some(h) = &rpc_header {
                    c = c.with_header(h.clone());
                }
                for (u, p) in &fallbacks {
                    c = c.with_fallback(u.clone(), p.clone());
                }
                if let Some(g) = &rpc_gate {
                    c = c.with_genesis_gate(g.clone());
                }
                c
            };
            // G-15: every URL answers its genesis hash before anything is
            // read from it. Another chain stops the herald here; a URL that
            // does not answer yet is asked again before its first use.
            if let Some(g) = &rpc_gate {
                eprintln!("frontier-herald: cluster guard: {}", g.describe());
                for l in paced(&rpc).check_genesis_at_start().await? {
                    eprintln!("frontier-herald: cluster guard: {l}");
                }
            }
            if !fallbacks.is_empty() {
                eprintln!(
                    "frontier-herald: rpc {}",
                    paced(&rpc).redacted_urls().join(", fallback ")
                );
            }
            // herald-pull-chunk: one pull fetches at most this many transactions (default 50).
            let pull_max: usize = match a.get("pull-max") {
                Some(v) => v
                    .parse()
                    .ok()
                    .filter(|&n| n > 0)
                    .ok_or("--pull-max: a number > 0")?,
                None => DEFAULT_PULL_MAX,
            };
            let mut rpc_poll = RpcPoll::new(rpc.clone(), program).with_max_batch(pull_max);
            rpc_poll.rpc = paced(&rpc);
            if let Some(o) = a.get("origin") {
                rpc_poll = rpc_poll.with_origin(
                    o.parse()
                        .map_err(|_| format!("--origin {o}: a signature"))?,
                );
            }
            if let Some(w) = a.get("witness") {
                // Another endpoint: its own pacer (its own limit), as the
                // keeper's `feed_witness`; an https one retries its 429s.
                let mut c = fclient::rpc::RpcClient::new(w.clone());
                if let Some(g) = &rpc_gate {
                    // The witness is another endpoint of the same chain.
                    c = c.with_genesis_gate(g.clone());
                    if let Err(e) = c.check_genesis_at_start().await {
                        return Err(format!("--witness: {e}"));
                    }
                }
                rpc_poll.witness = Some(if gap > 0 {
                    c.with_pacer(fclient::rpc::Pacer::new(
                        Duration::from_millis(gap),
                        Duration::from_secs(30),
                    ))
                } else {
                    c
                });
            }
            let mut src = Enriched::new(rpc_poll, rpc.clone(), program);
            src.rpc = paced(&rpc);
            let mut port = RpcPort::new(rpc.clone(), program);
            port.rpc = paced(&rpc);
            runner::run_with(ing, src, Some(port), poll, clock_every, stop).await
        }
        s => Err(format!("--source {s}: localnet or rpc")),
    };
    srv.abort();
    res
}

/// `--pull-max` default (herald-pull-chunk): ≈ 1–3 min of devnet's shared
/// getTransaction budget per chunk.
const DEFAULT_PULL_MAX: usize = 50;

#[tokio::main]
async fn main() {
    if let Err(e) = main_inner().await {
        eprintln!("frontier-herald: {e}");
        std::process::exit(2);
    }
}

#[cfg(test)]
mod season_cluster_tests {
    //! WRITTEN, NOT RUN (2026-11-17, under an execution pause): not compiled
    //! or run. Run it only with its own approval. Pure: no key, no file, no
    //! network, no process.
    //!   C1 --source rpc without --cluster, or with a blank one: refused
    //!   C2 --source rpc --cluster devnet (or localnet, as given): that name
    //!   C3 the localnet source (default or explicit) and read-only: as
    //!      before ("localnet" unless --cluster names another)
    use super::season_cluster;

    #[test]
    fn c1_rpc_needs_a_cluster() {
        for c in [None, Some(""), Some("  ")] {
            let e = season_cluster(Some("rpc"), c).expect_err("refused");
            assert!(e.contains("--source rpc requires --cluster"), "{e}");
        }
    }

    #[test]
    fn c2_rpc_takes_the_named_cluster() {
        assert_eq!(
            season_cluster(Some("rpc"), Some("devnet")),
            Ok("devnet".to_string())
        );
        assert_eq!(
            season_cluster(Some("rpc"), Some("localnet")),
            Ok("localnet".to_string())
        );
    }

    #[test]
    fn c3_other_sources_unchanged() {
        for s in [None, Some("localnet"), Some("read-only")] {
            assert_eq!(season_cluster(s, None), Ok("localnet".to_string()));
            assert_eq!(season_cluster(s, Some("devnet")), Ok("devnet".to_string()));
        }
        assert_eq!(
            season_cluster(None, Some("")),
            Ok(String::new()),
            "as before: given as is"
        );
    }
}

#[cfg(test)]
mod rpc_flag_tests {
    //! G-16 / G-15, the herald's flags (no socket, no file):
    //!   F1 an empty, whitespace-only or comma-only --rpc-fallback is "no
    //!      fallback" (also without --source rpc); stray commas are skipped
    //!   F2 --rpc-fallback with no value at all (an unquoted empty systemd
    //!      variable) never swallows the next flag
    //!   F3 a real list still parses; a bad URL is still refused
    //!   F4 the cluster guard: on for --source rpc only, devnet by name, an
    //!      explicit hash checked, a contradiction refused
    use super::{parse_args, rpc_flags};
    use fclient::cluster::{Rule, DEVNET_GENESIS, MAINNET_GENESIS};
    use std::collections::HashMap;

    const P: &str = "https://primary.example/";

    fn flags(v: &[&str]) -> HashMap<String, String> {
        parse_args(v.iter().map(|s| s.to_string())).expect("args")
    }

    #[test]
    fn f1_blank_fallback_is_no_fallback() {
        for blank in ["", " ", "\t ", ",", " , ,, "] {
            let a = flags(&["--source", "rpc", "--rpc-fallback", blank]);
            let f = rpc_flags(&a, P, "devnet").unwrap_or_else(|e| panic!("{blank:?}: {e}"));
            assert!(f.fallbacks.is_empty(), "{blank:?}");
        }
        // A blank value is the flag not given: no `--source rpc` needed.
        let a = flags(&["--rpc-fallback", "", "--expected-genesis-hash", " "]);
        let f = rpc_flags(&a, "http://127.0.0.1:41010", "localnet").expect("blank = absent");
        assert!(f.fallbacks.is_empty() && f.gate.is_none());
        for list in [
            ",https://a.example/",
            "https://a.example/,",
            " https://a.example/ ,, ",
        ] {
            let a = flags(&["--source", "rpc", "--rpc-fallback", list]);
            assert_eq!(
                rpc_flags(&a, P, "devnet").expect(list).fallbacks,
                vec!["https://a.example/"],
                "{list:?}"
            );
        }
    }

    #[test]
    fn f2_a_missing_value_never_takes_the_next_flag() {
        let a = flags(&["--rpc-fallback", "--source", "rpc", "--cluster", "devnet"]);
        assert_eq!(a.get("rpc-fallback").map(String::as_str), Some(""));
        assert_eq!(a.get("source").map(String::as_str), Some("rpc"));
        assert_eq!(a.get("cluster").map(String::as_str), Some("devnet"));
        assert!(rpc_flags(&a, P, "devnet").unwrap().fallbacks.is_empty());
        // Last on the line.
        let a = flags(&["--source", "rpc", "--rpc-fallback"]);
        assert!(rpc_flags(&a, P, "devnet").unwrap().fallbacks.is_empty());
        // Every other flag still needs its value.
        let e = parse_args(["--rpc".to_string()].into_iter()).unwrap_err();
        assert_eq!(e, "--rpc needs a value");
    }

    #[test]
    fn f3_lists_and_refusals_as_before() {
        let a = flags(&[
            "--source",
            "rpc",
            "--rpc-fallback",
            "https://a.example/, http://127.0.0.1:41010",
        ]);
        assert_eq!(
            rpc_flags(&a, P, "devnet").unwrap().fallbacks,
            vec!["https://a.example/", "http://127.0.0.1:41010"]
        );
        for (bad, why) in [
            ("ftp://x.example/", "not http(s)"),
            (P, "repeats an earlier RPC URL"),
            ("https://a/,https://b/,https://c/,https://d/", "at most 3"),
        ] {
            let a = flags(&["--source", "rpc", "--rpc-fallback", bad]);
            let e = rpc_flags(&a, P, "devnet").err().expect(bad);
            assert!(e.contains(why), "{bad}: {e}");
        }
        let a = flags(&["--rpc-fallback", "https://a.example/"]);
        let e = rpc_flags(&a, P, "localnet")
            .err()
            .expect("needs --source rpc");
        assert!(e.contains("need --source rpc"), "{e}");
    }

    #[test]
    fn f4_cluster_guard_flags() {
        let rule = |v: &[&str], cluster: &str| {
            rpc_flags(&flags(v), P, cluster)
                .map(|f| f.gate.map(|g| g.rule_for(P)))
                .map_err(|e| e.to_string())
        };
        assert_eq!(
            rule(&["--source", "rpc"], "devnet"),
            Ok(Some(Rule::Exactly(DEVNET_GENESIS.into())))
        );
        assert_eq!(
            rule(&["--source", "rpc"], "localnet"),
            Ok(Some(Rule::NotMainnet))
        );
        assert_eq!(rule(&["--source", "localnet"], "localnet"), Ok(None));
        assert_eq!(rule(&[], "localnet"), Ok(None));
        assert_eq!(
            rule(
                &[
                    "--source",
                    "rpc",
                    "--expected-genesis-hash",
                    MAINNET_GENESIS
                ],
                "localnet"
            ),
            Ok(Some(Rule::Exactly(MAINNET_GENESIS.into())))
        );
        let e = rule(
            &[
                "--source",
                "rpc",
                "--expected-genesis-hash",
                MAINNET_GENESIS,
            ],
            "devnet",
        )
        .unwrap_err();
        assert!(e.contains("is not cluster `devnet`'s"), "{e}");
        let e = rule(
            &["--source", "rpc", "--expected-genesis-hash", "zz"],
            "devnet",
        )
        .unwrap_err();
        assert!(e.contains("not a base58 32-byte hash"), "{e}");
        let e = rule(&["--expected-genesis-hash", DEVNET_GENESIS], "localnet").unwrap_err();
        assert!(e.contains("needs --source rpc"), "{e}");
    }
}
