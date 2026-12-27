//! v1-rpc-fallback: the herald's `--rpc-fallback` / `--rpc-header-file`
//! (runbook §14 G-1), through the real `frontier-herald` binary.
//!
//!   H1 `--source rpc`, `--rpc` dead: every transaction is archived from the
//!      fallback; the failover log line names RPCs by position and host only
//!   H2 refused before anything is opened: the flags without `--source rpc`,
//!      a bad / repeated fallback URL, a header file that does not parse
//!      (the error never quotes the file's contents)
//!
//!   H3 (G-16) an empty / whitespace / comma-only `--rpc-fallback` (an empty
//!      systemd variable) is "no fallback": the herald starts and reads
//!      `--rpc` alone; also when the value is missing altogether
//!   H4 (G-15) `--expected-genesis-hash` / `--cluster devnet`: an `--rpc`,
//!      `--rpc-fallback` or `--witness` URL that answers another chain's
//!      genesis hash stops the herald (exit 2) before anything is read from
//!      it; the message names the RPC by position and host only
//!
//! Loopback only (127.0.0.1:0 mocks, `--listen 127.0.0.1:0`); 0 devnet calls.

#[path = "../../findex/tests/support/chunk_rpc.rs"]
mod chunk_rpc;
mod common;
#[path = "../../fclient/tests/support/genesis_mock.rs"]
mod genesis_mock;

use std::time::{Duration, Instant};

use chunk_rpc::{recipient, Chain};
use common::tmp;

fn herald(data: &std::path::Path, extra: &[&str]) -> std::process::Command {
    let mut c = std::process::Command::new(env!("CARGO_BIN_EXE_frontier-herald"));
    c.arg("--data")
        .arg(data)
        .args(["--program", &recipient().to_string(), "--season", "1"])
        .args(["--listen", "127.0.0.1:0", "--cluster", "localnet"])
        .args(extra)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::piped());
    c
}

async fn dead_url() -> String {
    let l = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    format!("http://{}/", l.local_addr().unwrap())
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn h1_dead_primary_archives_everything_from_the_fallback() {
    const TOTAL: u64 = 60;
    let chain = Chain::with_transfers(TOTAL, 4_000);
    let fb = chunk_rpc::start(chain.clone()).await;
    let dead = format!("{}?api-key=h1-secret", dead_url().await);
    let data = tmp("rpcfb-h1");
    let hdr = data.with_extension("hdr");
    std::fs::write(&hdr, "X-Api-Key: h1-header-secret\n").unwrap();
    let mut child = herald(
        &data,
        &[
            "--rpc",
            &dead,
            "--source",
            "rpc",
            "--rpc-fallback",
            &fb,
            "--rpc-header-file",
            hdr.to_str().unwrap(),
            "--poll-ms",
            "20",
            "--rpc-min-gap-ms",
            "0",
        ],
    )
    .spawn()
    .unwrap();
    let mut err = child.stderr.take().unwrap();
    let reader = std::thread::spawn(move || {
        let mut s = String::new();
        let _ = std::io::Read::read_to_string(&mut err, &mut s);
        s
    });
    let t0 = Instant::now();
    while chain.count("getTransaction") < TOTAL {
        assert!(
            t0.elapsed() < Duration::from_secs(60),
            "{} getTransaction on the fallback",
            chain.count("getTransaction")
        );
        assert!(child.try_wait().unwrap().is_none(), "the herald exited");
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    let st = std::process::Command::new("kill")
        .args(["-INT", &child.id().to_string()])
        .status()
        .unwrap();
    assert!(st.success());
    let code = tokio::task::spawn_blocking(move || child.wait().unwrap())
        .await
        .unwrap();
    let log = reader.join().unwrap();
    assert!(code.success(), "clean stop on SIGINT: {code:?}\n{log}");
    assert_eq!(chain.count("getTransaction"), TOTAL, "each archived once");
    assert!(!log.contains("h1-secret"), "{log}");
    assert!(!log.contains("h1-header-secret"), "{log}");
    let host = dead.split('/').nth(2).unwrap();
    assert!(
        log.contains(&format!("frontier-herald: rpc http://{host}, fallback ")),
        "{log}"
    );
    let moved: Vec<&str> = log
        .lines()
        .filter(|l| l.contains("calls go to RPC #1"))
        .collect();
    assert!(!moved.is_empty(), "{log}");
    assert!(moved[0].contains("on RPC #0 (http://") && moved[0].contains("(transport error)"));
    let _ = std::fs::remove_file(&hdr);
    let _ = std::fs::remove_dir_all(&data);
    let _ = std::fs::remove_file(data.with_extension("lock"));
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn h2_bad_flags_are_refused_before_start() {
    let data = tmp("rpcfb-h2");
    let hdr = data.with_extension("hdr");
    std::fs::write(&hdr, "X-Api-Key h2-secret-no-colon\n").unwrap();
    let p = "http://127.0.0.1:9/";
    let cases: Vec<(Vec<&str>, &str)> = vec![
        (
            vec!["--rpc", p, "--rpc-fallback", "http://127.0.0.1:8/"],
            "need --source rpc",
        ),
        (
            vec![
                "--rpc",
                p,
                "--source",
                "localnet",
                "--rpc-header-file",
                "/nonexistent",
            ],
            "need --source rpc",
        ),
        (
            vec!["--rpc", p, "--source", "rpc", "--rpc-fallback", p],
            "repeats",
        ),
        (
            vec![
                "--rpc",
                p,
                "--source",
                "rpc",
                "--rpc-fallback",
                "ftp://u:k@x/",
            ],
            "not http",
        ),
        (
            vec![
                "--rpc",
                p,
                "--source",
                "rpc",
                "--rpc-header-file",
                hdr.to_str().unwrap(),
            ],
            "no `:`",
        ),
    ];
    for (args, why) in cases {
        let out = herald(&data, &args).output().unwrap();
        let e = String::from_utf8_lossy(&out.stderr);
        assert!(!out.status.success(), "{args:?}");
        assert!(e.contains(why), "{args:?}: {e}");
        assert!(!e.contains("h2-secret") && !e.contains("u:k"), "{e}");
        assert!(!data.exists(), "nothing opened: {args:?}");
    }
    let _ = std::fs::remove_file(&hdr);
}

/// Runs the herald until `done` or it exits; returns (exit status if it
/// exited by itself, stderr).
async fn run_until(
    mut child: std::process::Child,
    mut done: impl FnMut() -> bool,
) -> (Option<std::process::ExitStatus>, String) {
    let mut err = child.stderr.take().unwrap();
    let reader = std::thread::spawn(move || {
        let mut s = String::new();
        let _ = std::io::Read::read_to_string(&mut err, &mut s);
        s
    });
    let t0 = Instant::now();
    let mut exited = None;
    while !done() {
        if let Some(st) = child.try_wait().unwrap() {
            exited = Some(st);
            break;
        }
        if t0.elapsed() > Duration::from_secs(60) {
            break;
        }
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    if exited.is_none() {
        let _ = std::process::Command::new("kill")
            .args(["-INT", &child.id().to_string()])
            .status();
        let _ = tokio::task::spawn_blocking(move || child.wait()).await;
    }
    (exited, reader.join().unwrap())
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn h3_blank_fallback_is_no_fallback() {
    const TOTAL: u64 = 5;
    let cases: [&[&str]; 4] = [
        &["--source", "rpc", "--rpc-fallback", ""],
        &["--source", "rpc", "--rpc-fallback", " "],
        &["--source", "rpc", "--rpc-fallback", " , ,"],
        // `$WYLLS_RPC_FALLBACK` unquoted and empty: no value at all.
        &["--rpc-fallback", "--source", "rpc"],
    ];
    for (i, case) in cases.iter().enumerate() {
        let chain = Chain::with_transfers(TOTAL, 4_000);
        let rpc = chunk_rpc::start(chain.clone()).await;
        let data = tmp(&format!("rpcfb-h3-{i}"));
        let mut args = vec![
            "--rpc",
            rpc.as_str(),
            "--poll-ms",
            "20",
            "--rpc-min-gap-ms",
            "0",
        ];
        args.extend_from_slice(case);
        let child = herald(&data, &args).spawn().unwrap();
        let (exited, log) = run_until(child, || chain.count("getTransaction") >= TOTAL).await;
        assert!(
            exited.is_none(),
            "{case:?}: the herald exited: {exited:?}\n{log}"
        );
        assert_eq!(chain.count("getTransaction"), TOTAL, "{case:?}\n{log}");
        assert!(!log.contains(", fallback "), "{case:?}: {log}");
        let _ = std::fs::remove_dir_all(&data);
        let _ = std::fs::remove_file(data.with_extension("lock"));
    }
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn h4_another_chain_stops_the_herald() {
    use fclient::cluster::{DEVNET_GENESIS, MAINNET_GENESIS};
    use genesis_mock::{mock, Genesis};
    let dev = mock(&[Genesis::Hash(DEVNET_GENESIS)]).await;
    let main = mock(&[Genesis::Hash(MAINNET_GENESIS)]).await;
    let main_url = format!("{}v1/h4-secret", main.url);
    let herald_dev = |data: &std::path::Path, extra: &[&str]| {
        // `--cluster` last wins over the helper's `localnet`.
        let mut c = herald(data, &["--source", "rpc", "--cluster", "devnet"]);
        c.args([
            "--expected-genesis-hash",
            DEVNET_GENESIS,
            "--rpc-min-gap-ms",
            "0",
        ]);
        c.args(extra);
        c
    };
    let cases: Vec<(Vec<&str>, &str)> = vec![
        (vec!["--rpc", &main_url], "RPC #0 (http://127.0.0.1:"),
        (
            vec!["--rpc", &dev.url, "--rpc-fallback", &main_url],
            "RPC #1 (http://127.0.0.1:",
        ),
        (
            vec!["--rpc", &dev.url, "--witness", &main_url],
            "--witness: RPC #0 (http://127.0.0.1:",
        ),
    ];
    for (i, (args, at)) in cases.iter().enumerate() {
        let data = tmp(&format!("rpcfb-h4-{i}"));
        let (exited, log) = run_until(herald_dev(&data, args).spawn().unwrap(), || false).await;
        assert_eq!(exited.and_then(|s| s.code()), Some(2), "{args:?}\n{log}");
        assert!(log.contains(at), "{args:?}: {log}");
        assert!(
            log.contains("its genesis hash is mainnet-beta's") && log.contains("not devnet's"),
            "{log}"
        );
        assert!(!log.contains("h4-secret"), "{log}");
        let _ = std::fs::remove_dir_all(&data);
        let _ = std::fs::remove_file(data.with_extension("lock"));
    }
    assert!(main.used().is_empty(), "{:?}", main.methods());
    // A hash that is not `--cluster devnet`'s is refused before anything opens.
    let data = tmp("rpcfb-h4-flag");
    let out = herald(
        &data,
        &[
            "--rpc",
            &dev.url,
            "--source",
            "rpc",
            "--cluster",
            "devnet",
            "--expected-genesis-hash",
            MAINNET_GENESIS,
        ],
    )
    .output()
    .unwrap();
    let e = String::from_utf8_lossy(&out.stderr);
    assert_eq!(out.status.code(), Some(2), "{e}");
    assert!(e.contains("is not cluster `devnet`'s"), "{e}");
    assert!(!data.exists(), "nothing opened");
}
