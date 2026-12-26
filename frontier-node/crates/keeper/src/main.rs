//! `frontier-keeper --config keeper.toml [--dev] [--peace-start f] [--init-seed] [--require-existing-journal] [--observe-wide]`
//!
//! Loads `keeper.toml` (M1 contract §8.2), takes the process lock of its
//! journal, reconciles in-flight attempts, then ticks once per slot against
//! the first RPC URL (the local chain node or a validator) and the drand
//! URLs (`drand-replay` on loopback over http, or live drand over https
//! through fclient's verified curl GET; the chain is pinned, see below). The loopback API serves when `api` is set, with the
//! `/v1/reveal` accept path reading the same RPC (W3-C).
//! `--init-seed` writes a fresh 32-byte master seed (mode 0600) and exits.
//! `--print-addresses` prints the public keys of the configured payers,
//! funders and claim key and exits; `--print-relay-addresses <seed file>
//! [--relay-pool-size N]` (no `--config`) prints the relay pool's
//! (`keeper_core::payerlist`; public keys only, no network).
//! `--check-funding` reads the season, the rent, the wallets, how far the
//! inner Provinces are settled and the last days' anchors once, prints
//! the money pool by pool with the days it lasts after the turns that are
//! behind and what to add, and exits
//! 0 when it is enough, 3 when it is not. It signs, sends and writes nothing
//! and takes no journal lock, so it can run before the first start and
//! beside a running keeper. A keeper that starts short of money does start
//! (a top-up revives it without a restart) and says so: a `WARNING: … money
//! critical` line at once, every turn and every five minutes, the same in
//! `/v1/status` (`funding`, `settling`) and in the health file.
//! With `FRONTIER_KEEPER_TICK_LOG=1` every tick prints one `TICK` line to
//! stderr (slot, the chain's slot at the first send, versions sent, wall
//! ms per phase; W6T-2), and an idle tick that sent (the in-slot drand
//! retry) an `IDLE` line.

use std::path::PathBuf;
use std::time::Duration;

use fclient::beacon::HttpDrand;
use keeper_core::clusterfeed::{self, ClusterPort};
use keeper_core::config::KeeperConfig;
use keeper_core::journal::{self, Journal};
use keeper_core::start::{self, NotYet};
use keeper_core::{api, Keeper};

fn usage() -> ! {
    eprintln!(
        "usage: frontier-keeper --config <keeper.toml> [--dev] [--peace-start <fraction>] [--init-seed] [--print-addresses] [--check-funding] [--require-existing-journal] [--observe-wide] [--follow-wide] [--review-wide <version_hex>:<ruleset_hash_hex>]\n       frontier-keeper --print-relay-addresses <relay-master.seed> [--relay-pool-size N]"
    );
    std::process::exit(2);
}

fn fatal_tick_error(error: &str) -> bool {
    error.contains(keeper_core::play::FATAL_JOURNAL_MARKER)
}

fn read_seed(p: &PathBuf) -> Result<[u8; 32], String> {
    let raw = std::fs::read(p).map_err(|e| format!("{}: {e}", p.display()))?;
    let text = String::from_utf8_lossy(&raw);
    let hexed = hex::decode(text.trim()).ok();
    let b = hexed.as_deref().unwrap_or(&raw);
    b.try_into()
        .map_err(|_| format!("{}: a master seed is 32 bytes (raw or hex)", p.display()))
}

fn write_seed(p: &PathBuf) -> Result<(), String> {
    use std::io::Write;
    #[cfg(unix)]
    use std::os::unix::fs::OpenOptionsExt;
    if p.exists() {
        return Err(format!("{} exists; not overwritten", p.display()));
    }
    let mut seed = [0u8; 32];
    rand::RngCore::fill_bytes(&mut rand::rngs::OsRng, &mut seed);
    let mut o = std::fs::OpenOptions::new();
    o.write(true).create_new(true);
    #[cfg(unix)]
    o.mode(0o600);
    let mut f = o.open(p).map_err(|e| e.to_string())?;
    f.write_all(hex::encode(seed).as_bytes())
        .map_err(|e| e.to_string())
}

/// `--check-funding`: the exit code (0: enough, 3: not).
async fn check_funding(cfg: KeeperConfig, master: &[u8; 32]) -> Result<i32, String> {
    let pacer = clusterfeed::pacer(&cfg);
    let header = cfg
        .rpc_header_file
        .as_ref()
        .map(|f| fclient::https::RpcHeader::from_file(f))
        .transpose()
        .map_err(|e| format!("keeper.toml `rpc_header_file`: {e}"))?;
    let endpoints = clusterfeed::Endpoints::from_config(&cfg, &pacer, header)
        .map_err(|e| format!("keeper.toml: {e}"))?;
    endpoints
        .check_cluster(&cfg)
        .await
        .map_err(|e| format!("keeper.toml: {e}"))?;
    let port =
        ClusterPort::from_endpoints(&cfg, &endpoints).map_err(|e| format!("keeper.toml: {e}"))?;
    // No round is asked for: the pinned chain's public info is enough.
    let info = fclient::beacon::pins_for(&cfg.drand).swap_remove(0);
    let drand = HttpDrand::new(cfg.drand.clone(), info);
    let mut k = Keeper::new(cfg, port, drand, master, None)?;
    let (level, lines) = k.check_funding().await?;
    for l in lines {
        println!("{l}");
    }
    Ok(match level {
        keeper_core::health::Level::Ok => 0,
        _ => 3,
    })
}

#[tokio::main]
async fn main() {
    let args: Vec<String> = std::env::args().collect();
    let mut cfg_path = None;
    let (mut dev, mut init, mut require_existing_journal) = (false, false, false);
    let mut print_addresses = false;
    let mut check = false;
    let mut relay_seed: Option<PathBuf> = None;
    let mut relay_pool_size = keeper_core::payerlist::RELAY_POOL_DEFAULT;
    #[cfg(feature = "wide-world-experimental")]
    let mut observe_wide = false;
    // `--follow-wide`: the read-only observation follower after the legacy
    // feed gate (needs `--observe-wide`). Off unless named.
    #[cfg(feature = "wide-world-experimental")]
    let mut follow_wide = false;
    // `--review-wide <program_version_hex>:<ruleset_hash_hex>`: the pinned
    // deployment of the read-only wide review (needs `--observe-wide`).
    #[cfg(feature = "wide-world-experimental")]
    let mut review_wide: Option<keeper_core::wideduty::Deployment> = None;
    let mut peace: Option<f64> = None;
    let mut i = 1;
    while i < args.len() {
        match args[i].as_str() {
            "--config" => {
                cfg_path = args.get(i + 1).cloned();
                i += 1;
            }
            "--dev" => dev = true,
            #[cfg(feature = "wide-world-experimental")]
            "--observe-wide" => observe_wide = true,
            #[cfg(feature = "wide-world-experimental")]
            "--follow-wide" => follow_wide = true,
            #[cfg(feature = "wide-world-experimental")]
            "--review-wide" => {
                let spec = args.get(i + 1).cloned().unwrap_or_else(|| usage());
                let (v, h) = spec.split_once(':').unwrap_or_else(|| usage());
                let program_version =
                    u16::from_str_radix(v.trim_start_matches("0x"), 16).unwrap_or_else(|_| usage());
                let ruleset_hash: [u8; 32] = hex::decode(h)
                    .ok()
                    .and_then(|b| b.try_into().ok())
                    .unwrap_or_else(|| usage());
                review_wide = Some(keeper_core::wideduty::Deployment {
                    program_version,
                    ruleset_hash,
                });
                i += 1;
            }
            "--peace-start" => {
                let f: f64 = args
                    .get(i + 1)
                    .and_then(|x| x.parse().ok())
                    .filter(|f| (0.0..=1.0).contains(f))
                    .unwrap_or_else(|| usage());
                peace = Some(f);
                i += 1;
            }
            "--init-seed" => init = true,
            "--print-addresses" => print_addresses = true,
            "--check-funding" => check = true,
            "--print-relay-addresses" => {
                relay_seed = Some(
                    args.get(i + 1)
                        .map(PathBuf::from)
                        .unwrap_or_else(|| usage()),
                );
                i += 1;
            }
            "--relay-pool-size" => {
                relay_pool_size = args
                    .get(i + 1)
                    .and_then(|x| x.parse().ok())
                    .filter(|n| (1..=10_000).contains(n))
                    .unwrap_or_else(|| usage());
                i += 1;
            }
            "--require-existing-journal" => require_existing_journal = true,
            _ => usage(),
        }
        i += 1;
    }
    if let Some(p) = relay_seed {
        // Offline: the relay's seed file → its pool's public keys.
        if cfg_path.is_some() || init || print_addresses || check {
            usage();
        }
        let seed = std::fs::read_to_string(&p)
            .map_err(|e| e.to_string())
            .and_then(|t| keeper_core::payerlist::relay_seed(&t))
            .unwrap_or_else(|e| {
                eprintln!("{}: {e}", p.display());
                std::process::exit(2)
            });
        for l in keeper_core::payerlist::relay(&seed, relay_pool_size) {
            println!("{l}");
        }
        return;
    }
    let Some(cfg_path) = cfg_path else { usage() };
    if init && (require_existing_journal || print_addresses || check) || (check && print_addresses)
    {
        usage();
    }
    #[cfg(feature = "wide-world-experimental")]
    if follow_wide && !observe_wide {
        eprintln!("--follow-wide needs --observe-wide");
        usage();
    }
    let text = std::fs::read_to_string(&cfg_path).unwrap_or_else(|e| {
        eprintln!("{cfg_path}: {e}");
        std::process::exit(2)
    });
    let mut cfg = KeeperConfig::from_toml(&text).unwrap_or_else(|e| {
        eprintln!("{cfg_path}: {e}");
        std::process::exit(2)
    });
    cfg.dev |= dev;
    if peace.is_some() {
        cfg.peace_start = peace;
    }
    let seed_path = cfg
        .master_seed_file
        .clone()
        .unwrap_or_else(|| PathBuf::from("keeper.seed"));
    if init {
        match write_seed(&seed_path) {
            Ok(()) => {
                eprintln!("wrote {}", seed_path.display());
                return;
            }
            Err(e) => {
                eprintln!("{e}");
                std::process::exit(1)
            }
        }
    }
    let master = read_seed(&seed_path).unwrap_or_else(|e| {
        eprintln!("{e} (run with --init-seed once)");
        std::process::exit(2)
    });
    if print_addresses {
        // Offline: no journal lock, no RPC, no drand; public keys only.
        let claim = cfg.beneficiary_key_file.as_ref().map(|p| {
            read_seed(p).unwrap_or_else(|e| {
                eprintln!("beneficiary_key_file: {e}");
                std::process::exit(2)
            })
        });
        match keeper_core::payerlist::keeper(&master, &cfg, claim.as_ref()) {
            Ok(list) => {
                for l in list {
                    println!("{l}");
                }
                return;
            }
            Err(e) => {
                eprintln!("{e}");
                std::process::exit(2)
            }
        }
    }
    if check {
        match check_funding(cfg, &master).await {
            Ok(code) => std::process::exit(code),
            Err(e) => {
                eprintln!("{e}");
                std::process::exit(2)
            }
        }
    }
    let jpath = cfg
        .journal
        .clone()
        .unwrap_or_else(|| PathBuf::from("keeper.journal.sqlite"));
    let _lock = journal::lock(&jpath).unwrap_or_else(|e| {
        eprintln!("{e}");
        std::process::exit(1)
    });
    let journal = (if require_existing_journal {
        Journal::open_existing(&jpath)
    } else {
        Journal::open(&jpath)
    })
    .unwrap_or_else(|e| {
        eprintln!("{}: {e}", jpath.display());
        std::process::exit(1)
    });
    if cfg.rpc.is_empty() {
        eprintln!("keeper.toml: `rpc` is empty");
        std::process::exit(2)
    }
    // v1-rpc-fallback: `rpc[0]`'s auth header (never printed: errors name
    // the file only).
    let rpc_header = cfg.rpc_header_file.as_ref().map(|f| {
        fclient::https::RpcHeader::from_file(f).unwrap_or_else(|e| {
            eprintln!("keeper.toml `rpc_header_file`: {e}");
            std::process::exit(2)
        })
    });
    if cfg.drand.is_empty() {
        eprintln!("keeper.toml: `drand` is empty");
        std::process::exit(2)
    }
    // The pinned chain the drand URLs serve: quicknet, or the I-53 test key
    // when every URL is loopback (drand-replay --test-key). Served info that
    // differs from the pin in any field is refused (live drand over https
    // goes through fclient's verified curl GET).
    // keeper-silent: endpoints that do not answer are waited for.
    let pins = fclient::beacon::pins_for(&cfg.drand);
    let ask = || async {
        let found = fclient::beacon::find_pinned(&cfg.drand, &pins).await;
        found.map_err(|e| match e.later {
            true => NotYet::Later(e.why),
            false => NotYet::Refused(e.why),
        })
    };
    let say = |line| eprintln!("frontier-keeper: {line}");
    let info = start::answer_of("drand", 40, say, ask)
        .await
        .unwrap_or_else(|why| {
            eprintln!("no drand URL served a pinned chain: {why}");
            std::process::exit(1)
        });
    eprintln!(
        "frontier-keeper: drand chain {} ({})",
        hex::encode(info.chain_hash),
        info.beacon_id
    );
    // `feed = "localnet"`: the local node's `frontier_feed`; `feed = "rpc"`:
    // a public cluster polled through findex's RpcPoll (B2). One pacer for
    // every client of the RPC (`rpc_min_gap_ms`).
    let pacer = clusterfeed::pacer(&cfg);
    // `feed = "rpc"`: `rpc[1..]` are fallbacks, each on its own pacer.
    let endpoints =
        clusterfeed::Endpoints::from_config(&cfg, &pacer, rpc_header).unwrap_or_else(|e| {
            eprintln!("keeper.toml: {e}");
            std::process::exit(2)
        });
    // G-15: the chain the URLs serve, before anything is read from them
    // or the journal is replayed against them. Another chain stops here.
    if let Some(g) = &endpoints.gate {
        eprintln!("frontier-keeper: cluster guard: {}", g.describe());
    }
    match endpoints.check_cluster(&cfg).await {
        Ok(lines) => lines
            .iter()
            .for_each(|l| eprintln!("frontier-keeper: cluster guard: {l}")),
        Err(e) => {
            eprintln!("keeper.toml: {e}");
            std::process::exit(2)
        }
    }
    let mut port = ClusterPort::from_endpoints(&cfg, &endpoints).unwrap_or_else(|e| {
        eprintln!("keeper.toml: {e}");
        std::process::exit(2)
    });
    // keeper-feed-persist: `feed = "rpc"` keeps its polled log beside the
    // journal (`feed_store`), so a restart reads only the new tail.
    if let Some(dir) = cfg.feed_store_dir(&jpath) {
        match port.persist_feed(&dir, cfg.program) {
            Ok(opened) => eprintln!(
                "frontier-keeper: feed store {}: {}",
                dir.display(),
                clusterfeed::describe(&opened)
            ),
            Err(e) => {
                eprintln!("feed store {}: {e}", dir.display());
                std::process::exit(1)
            }
        }
    }
    eprintln!(
        "frontier-keeper: rpc {} feed {:?}, {} ms between calls",
        endpoints.describe(),
        cfg.feed,
        cfg.rpc_min_gap().as_millis()
    );
    // The `/v1/reveal` accept path reads the chain through its own client,
    // on the shared pacer (one endpoint, one per-IP limit) but behind a
    // budget of its own (fix-gw-highs, audit H-1: anonymous reveals reach
    // this gate; it may take at most a fifth of the pacer by default).
    let budget = std::sync::Arc::new(keeper_core::api_guard::ExternalBudget::for_config(&cfg));
    eprintln!(
        "frontier-keeper: external (API) chain reads at most {:.2}/s, burst {}",
        budget.per_sec, budget.burst
    );
    let gate: std::sync::Arc<dyn keeper_core::reveal_accept::RevealGate> =
        std::sync::Arc::new(keeper_core::api_guard::BudgetedGate {
            inner: std::sync::Arc::new(keeper_core::reveal_accept::ChainGate {
                port: clusterfeed::read_port_of(&cfg, &endpoints),
                addrs: fclient::addr::Addresses::new(cfg.program, cfg.season_id),
            }),
            budget,
        });
    let drand = HttpDrand::new(cfg.drand.clone(), info);
    let api_addr = cfg.api;
    let token = match &cfg.token_file {
        Some(p) => std::fs::read_to_string(p)
            .map(|s| s.trim().to_string())
            .unwrap_or_else(|e| {
                eprintln!("{}: {e}", p.display());
                std::process::exit(2)
            }),
        None => String::new(),
    };
    let claim_seed = cfg.beneficiary_key_file.clone().map(|p| {
        read_seed(&p).unwrap_or_else(|e| {
            eprintln!("beneficiary_key_file: {e}");
            std::process::exit(2)
        })
    });
    let mut k = Keeper::new(cfg, port, drand, &master, Some(journal)).unwrap_or_else(|e| {
        eprintln!("{e}");
        std::process::exit(2)
    });
    // loud-keeper: the money and the pace for the herald (no secret in it).
    k.health.file = k.cfg.health_path(&jpath);
    if let Some(p) = &k.health.file {
        eprintln!("frontier-keeper: health file {}", p.display());
    }
    // Explicit read-only observation; this never relaxes the feed/write guards.
    #[cfg(feature = "wide-world-experimental")]
    if observe_wide {
        k.enable_wide_observation(keeper_core::wideindex::Limits::default())
            .unwrap_or_else(|e| {
                eprintln!("wide observation: {e}");
                std::process::exit(2)
            });
    }
    // Read-only observation after the legacy feed gate blocks: the
    // follower's own cursor, the same observer; no legacy cursor, gate,
    // signature or completeness claim.
    #[cfg(feature = "wide-world-experimental")]
    if follow_wide {
        k.enable_wide_follow().unwrap_or_else(|e| {
            eprintln!("wide follow: {e}");
            std::process::exit(2)
        });
    }
    // Read-only review of the observer's candidates under the pinned
    // deployment; plans and reviews only, never enqueues.
    #[cfg(feature = "wide-world-experimental")]
    if let Some(dep) = review_wide {
        k.enable_wide_review(dep).unwrap_or_else(|e| {
            eprintln!("wide review: {e}");
            std::process::exit(2)
        });
        // The same-response snapshot through the keeper's own read port
        // (the JSON-RPC port implements `SnapshotPort`): one
        // getMultipleAccounts per reviewed plan, no second client.
        k.enable_wide_snapshot_via_port().unwrap_or_else(|e| {
            eprintln!("wide snapshot: {e}");
            std::process::exit(2)
        });
    }
    if let Some(seed) = claim_seed {
        let kp = fclient::Keypair::new_from_array(seed);
        if let Err(e) = k.set_claim_key(kp) {
            eprintln!("{e}");
            std::process::exit(2)
        }
    }
    let running = match api_addr {
        Some(a) => Some(
            api::serve_full(a, k.shared.clone(), token, Some(gate), Some(jpath.clone()))
                .await
                .unwrap_or_else(|e| {
                    eprintln!("api: {e}");
                    std::process::exit(1)
                }),
        ),
        None => None,
    };
    match k.start().await {
        Ok(n) => eprintln!("frontier-keeper: started; {n} in-flight attempts adopted"),
        Err(e) => {
            eprintln!("start: {e}");
            std::process::exit(1)
        }
    }
    let tick_log = std::env::var("FRONTIER_KEEPER_TICK_LOG").is_ok_and(|v| v == "1");
    let mut iv = tokio::time::interval(Duration::from_millis(100));
    iv.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
    loop {
        tokio::select! {
            _ = iv.tick() => {
                let t0 = std::time::Instant::now();
                match k.tick().await {
                    Ok(r) if tick_log && !r.idle => {
                        eprintln!("{}", r.line(t0.elapsed().as_millis() as u64));
                    }
                    Ok(r) if tick_log && r.sent > 0 => {
                        eprintln!("IDLE{}", &r.line(t0.elapsed().as_millis() as u64)[4..]);
                    }
                    Ok(_) => {}
                    Err(e) if fatal_tick_error(&e) => {
                        eprintln!("tick: {e}; stopping keeper to preserve accepted Reveal material");
                        std::process::exit(1);
                    }
                    Err(e) => eprintln!("tick: {e}"),
                }
            }
            _ = tokio::signal::ctrl_c() => break,
        }
    }
    if let Some(r) = running {
        r.stop();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reveal_journal_failure_stops_keeper_but_transient_tick_error_does_not() {
        assert!(fatal_tick_error(&format!(
            "Io(\"{} owner material read failed\")",
            keeper_core::play::FATAL_JOURNAL_MARKER
        )));
        assert!(!fatal_tick_error("Io(\"temporary RPC timeout\")"));
    }
}
