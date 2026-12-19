//! The herald's accept loop: a header-read timeout and a cap on open
//! connections (v1-herald-harden, 2026-12-19).
//!
//! Before, `axum::serve` served every connection with hyper's defaults and no
//! timer, so hyper's header-read timeout never ran: a half-sent header stayed
//! open for good (still open after 75 s) and 3,000 idle connections were all
//! accepted (reports/v1-load-test.md, G-LT-1). This loop is `axum::serve`'s
//! (hyper's HTTP/1 connection with upgrades, the peer as
//! `ConnectInfo<SocketAddr>`) plus two settings:
//!
//! - **Header timeout** (hyper `http1::Builder::header_read_timeout`, as Go's
//!   `http.Server.ReadHeaderTimeout` and nginx's `client_header_timeout`): a
//!   request's head must arrive whole within it, else the connection is
//!   closed. hyper starts the clock whenever it waits for a head, so it is
//!   also the idle keep-alive time between two requests. Two values: a
//!   remote peer gets [`HEADER_TIMEOUT_REMOTE`] (10 s, nginx's suggested
//!   hardening value; a browser sends its whole head in one packet), a
//!   loopback peer gets [`HEADER_TIMEOUT_LOOPBACK`] (120 s). Behind the TLS
//!   proxy every peer is loopback: the proxy (nginx `client_header_timeout`,
//!   cloudflared) already waits out slow clients and keeps its upstream
//!   connections alive for up to 90 s (cloudflared's `keepAliveTimeout`;
//!   nginx's upstream `keepalive_timeout` is 60 s), and closing them sooner
//!   could race a request it is sending on one. The AI supervisor, the
//!   public MCP and the judges also read on 127.0.0.1. An upgraded socket
//!   (`WS /h/ws`, `/h/chat/ws`) is no longer HTTP and is not timed.
//! - **Connection cap** (a semaphore around accept, as Go's
//!   `netutil.LimitListener`): at most [`MAX_CONNECTIONS_DEFAULT`] (16,384)
//!   HTTP connections at once; the next waits in the listen backlog until one
//!   closes. A socket that upgrades leaves the count: the WS caps bound those
//!   (`WsCfg::max_sockets` 8,192, the chat's 4,096). The systemd template
//!   gives the herald `LimitNOFILE=65536`, above 16,384 + 8,192 + 4,096.
//!
//! The cap is total, not per address: behind the proxy every connection comes
//! from loopback, so a per-address count would mean nothing here; the proxy
//! limits per address (`limit_conn`, runbook). `--header-timeout
//! REMOTE[/LOOPBACK] | off` and `--max-connections N | off` change them.
//!
//! - **Body timeout** (v1-herald-gw-body, runbook G-10): hyper times the head
//!   only, so a client could send a whole `/gw` head and then trickle or stall
//!   the body and hold the connection and a task for good. `/gw`
//!   (`server::gw_body`) reads its body (≤ 64 KiB) within
//!   [`BODY_TIMEOUT_REMOTE`] (30 s, the gateway's own whole-request limit,
//!   #819: 64 KiB arrives at ~20 kbit/s) or [`BODY_TIMEOUT_LOOPBACK`] (60 s)
//!   from the moment the head is parsed, else answers `408 RequestTimeout`
//!   (JSON) and closes. One deadline for the whole body, as Go's
//!   `ReadTimeout` and Node's `requestTimeout`, not an idle timer between two
//!   reads (nginx `client_body_timeout`, tower-http `RequestBodyTimeout`),
//!   which a byte every few seconds would keep alive. Loopback gets longer
//!   because behind the tunnel every visitor is loopback and cloudflared may
//!   stream a slow phone's body through (60 s = 64 KiB at ~8.7 kbit/s, what
//!   the gateway let through before #819). `--body-timeout REMOTE[/LOOPBACK]
//!   | off`. Only `/gw` reads a request body; WS upgrades have none.

use std::convert::Infallible;
use std::net::{IpAddr, SocketAddr};
use std::sync::Arc;
use std::time::Duration;

use axum::extract::ConnectInfo;
use axum::Router;
use hyper::body::Incoming;
use hyper_util::rt::{TokioIo, TokioTimer};
use hyper_util::service::TowerToHyperService;
use tokio::sync::Semaphore;

/// A remote peer's time to send a request head (and to stay idle between two).
pub const HEADER_TIMEOUT_REMOTE: Duration = Duration::from_secs(10);
/// A loopback peer's (the TLS proxy, the AI supervisor, the MCP, the judges).
pub const HEADER_TIMEOUT_LOOPBACK: Duration = Duration::from_secs(120);
/// A remote peer's time to send a whole `/gw` body once the head is in (v1-herald-gw-body).
pub const BODY_TIMEOUT_REMOTE: Duration = Duration::from_secs(30);
/// A loopback peer's (behind the TLS proxy every visitor is loopback).
pub const BODY_TIMEOUT_LOOPBACK: Duration = Duration::from_secs(60);
/// Open HTTP connections at most (upgraded sockets not counted).
pub const MAX_CONNECTIONS_DEFAULT: usize = 16_384;
/// Largest value either flag takes.
const HEADER_TIMEOUT_MAX_SECS: u64 = 3_600;
const MAX_CONNECTIONS_MAX: usize = 1_000_000;

/// The accept loop's settings (`None`: off).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct ConnCfg {
    pub header_timeout_remote: Option<Duration>,
    pub header_timeout_loopback: Option<Duration>,
    pub max_connections: Option<usize>,
    pub body_timeout_remote: Option<Duration>,
    pub body_timeout_loopback: Option<Duration>,
}

impl Default for ConnCfg {
    fn default() -> Self {
        ConnCfg {
            header_timeout_remote: Some(HEADER_TIMEOUT_REMOTE),
            header_timeout_loopback: Some(HEADER_TIMEOUT_LOOPBACK),
            max_connections: Some(MAX_CONNECTIONS_DEFAULT),
            body_timeout_remote: Some(BODY_TIMEOUT_REMOTE),
            body_timeout_loopback: Some(BODY_TIMEOUT_LOOPBACK),
        }
    }
}

impl ConnCfg {
    /// The header timeout for a connection from `peer`.
    pub fn header_timeout(&self, peer: IpAddr) -> Option<Duration> {
        if is_loopback(peer) {
            self.header_timeout_loopback
        } else {
            self.header_timeout_remote
        }
    }

    /// The `/gw` body deadline for a connection from `peer` (the TCP peer, never a forwarded address).
    pub fn body_timeout(&self, peer: IpAddr) -> Option<Duration> {
        if is_loopback(peer) {
            self.body_timeout_loopback
        } else {
            self.body_timeout_remote
        }
    }
}

fn is_loopback(peer: IpAddr) -> bool {
    match peer {
        IpAddr::V6(v6) => v6
            .to_ipv4_mapped()
            .map_or(v6.is_loopback(), |v4| v4.is_loopback()),
        IpAddr::V4(v4) => v4.is_loopback(),
    }
}

type Pair = (Option<Duration>, Option<Duration>);

/// `off` → (none, none); `REMOTE` → (REMOTE, the larger of REMOTE and 120);
/// `REMOTE/LOOPBACK` → both. Whole seconds, 1–3600.
pub fn parse_header_timeout(s: &str) -> Result<Pair, String> {
    parse_pair("--header-timeout", "10/120", HEADER_TIMEOUT_LOOPBACK, s)
}

/// `--body-timeout`, as [`parse_header_timeout`]: `REMOTE` alone → (REMOTE, the larger of REMOTE and 60).
pub fn parse_body_timeout(s: &str) -> Result<Pair, String> {
    parse_pair("--body-timeout", "30/60", BODY_TIMEOUT_LOOPBACK, s)
}

fn parse_pair(
    flag: &str,
    example: &str,
    loopback_floor: Duration,
    s: &str,
) -> Result<Pair, String> {
    if s == "off" {
        return Ok((None, None));
    }
    let bad = || {
        format!("{flag} {s}: REMOTE[/LOOPBACK] seconds (e.g. {example}), 1-{HEADER_TIMEOUT_MAX_SECS}, or off")
    };
    let secs = |v: &str| -> Result<u64, String> {
        let n: u64 = v.trim().parse().map_err(|_| bad())?;
        if (1..=HEADER_TIMEOUT_MAX_SECS).contains(&n) {
            Ok(n)
        } else {
            Err(bad())
        }
    };
    let (remote, loopback) = match s.split_once('/') {
        Some((r, l)) => (secs(r)?, secs(l)?),
        None => {
            let r = secs(s)?;
            (r, r.max(loopback_floor.as_secs()))
        }
    };
    Ok((
        Some(Duration::from_secs(remote)),
        Some(Duration::from_secs(loopback)),
    ))
}

/// `off` → none; `N` (1–1,000,000) → at most N open HTTP connections.
pub fn parse_max_connections(s: &str) -> Result<Option<usize>, String> {
    if s == "off" {
        return Ok(None);
    }
    match s.trim().parse::<usize>() {
        Ok(n) if (1..=MAX_CONNECTIONS_MAX).contains(&n) => Ok(Some(n)),
        _ => Err(format!(
            "--max-connections {s}: a number 1-{MAX_CONNECTIONS_MAX} (e.g. {MAX_CONNECTIONS_DEFAULT}) or off"
        )),
    }
}

/// The router with the peer's address, as `into_make_service_with_connect_info` gives it.
#[derive(Clone)]
struct WithPeer {
    inner: TowerToHyperService<Router>,
    peer: SocketAddr,
}

impl hyper::service::Service<hyper::Request<Incoming>> for WithPeer {
    type Response = <TowerToHyperService<Router> as hyper::service::Service<
        hyper::Request<Incoming>,
    >>::Response;
    type Error = Infallible;
    type Future =
        <TowerToHyperService<Router> as hyper::service::Service<hyper::Request<Incoming>>>::Future;

    fn call(&self, mut req: hyper::Request<Incoming>) -> Self::Future {
        req.extensions_mut().insert(ConnectInfo(self.peer));
        self.inner.call(req)
    }
}

/// An accept error that concerns one connection only (as `axum::serve`): go on at once.
fn one_connection(e: &std::io::Error) -> bool {
    matches!(
        e.kind(),
        std::io::ErrorKind::ConnectionRefused
            | std::io::ErrorKind::ConnectionAborted
            | std::io::ErrorKind::ConnectionReset
    )
}

/// Serves `router` on `listener` until the future is dropped (connections
/// already open finish on their own, as with `axum::serve`).
pub async fn serve(
    listener: tokio::net::TcpListener,
    router: Router,
    cfg: ConnCfg,
) -> std::io::Result<()> {
    let slots = cfg.max_connections.map(|n| Arc::new(Semaphore::new(n)));
    loop {
        let slot = match &slots {
            Some(s) => Some(s.clone().acquire_owned().await.expect("never closed")),
            None => None,
        };
        let (tcp, peer) = match listener.accept().await {
            Ok(c) => c,
            Err(e) if one_connection(&e) => continue,
            Err(e) => {
                // (out of file descriptors and the like: as axum::serve, wait a second)
                eprintln!("herald: accept: {e}");
                tokio::time::sleep(Duration::from_secs(1)).await;
                continue;
            }
        };
        let svc = WithPeer {
            inner: TowerToHyperService::new(router.clone()),
            peer,
        };
        let timeout = cfg.header_timeout(peer.ip());
        tokio::spawn(async move {
            let _slot = slot;
            let mut b = hyper::server::conn::http1::Builder::new();
            b.timer(TokioTimer::new()).header_read_timeout(timeout);
            // (an error is the client's: a timeout, a reset, a bad head; nothing to do)
            let _ = b
                .serve_connection(TokioIo::new(tcp), svc)
                .with_upgrades()
                .await;
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn header_timeout_values() {
        let s = |n| Some(Duration::from_secs(n));
        assert_eq!(parse_header_timeout("off"), Ok((None, None)));
        assert_eq!(parse_header_timeout("10/120"), Ok((s(10), s(120))));
        assert_eq!(parse_header_timeout("5"), Ok((s(5), s(120))));
        assert_eq!(parse_header_timeout("300"), Ok((s(300), s(300))));
        assert_eq!(parse_header_timeout("30/5"), Ok((s(30), s(5))));
        for bad in [
            "", "0", "0/10", "10/0", "x", "10/", "/10", "3601", "-1", "1.5",
        ] {
            assert!(parse_header_timeout(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn body_timeout_values() {
        let s = |n| Some(Duration::from_secs(n));
        assert_eq!(parse_body_timeout("off"), Ok((None, None)));
        assert_eq!(parse_body_timeout("30/60"), Ok((s(30), s(60))));
        assert_eq!(parse_body_timeout("5"), Ok((s(5), s(60))));
        assert_eq!(parse_body_timeout("90"), Ok((s(90), s(90))));
        assert_eq!(parse_body_timeout("2/2"), Ok((s(2), s(2))));
        for bad in ["", "0", "0/10", "10/0", "x", "10/", "/10", "3601", "1.5"] {
            let e = parse_body_timeout(bad).unwrap_err();
            assert!(e.starts_with("--body-timeout"), "{bad}: {e}");
        }
        let c = ConnCfg::default();
        let remote: IpAddr = "198.51.100.7".parse().unwrap();
        assert_eq!(c.body_timeout(remote), Some(BODY_TIMEOUT_REMOTE));
        for lo in ["127.0.0.1", "::1", "::ffff:127.0.0.1"] {
            assert_eq!(
                c.body_timeout(lo.parse().unwrap()),
                Some(BODY_TIMEOUT_LOOPBACK)
            );
        }
        assert_eq!(
            c.body_timeout("2001:db8::1".parse().unwrap()),
            Some(BODY_TIMEOUT_REMOTE)
        );
    }

    #[test]
    fn max_connections_values() {
        assert_eq!(parse_max_connections("off"), Ok(None));
        assert_eq!(parse_max_connections("16384"), Ok(Some(16_384)));
        for bad in ["", "0", "-1", "x", "1000001"] {
            assert!(parse_max_connections(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn defaults_and_peer_kinds() {
        let c = ConnCfg::default();
        assert_eq!(c.max_connections, Some(16_384));
        let remote: IpAddr = "198.51.100.7".parse().unwrap();
        let mapped: IpAddr = "::ffff:127.0.0.1".parse().unwrap();
        for lo in ["127.0.0.1", "::1"] {
            assert_eq!(
                c.header_timeout(lo.parse().unwrap()),
                Some(HEADER_TIMEOUT_LOOPBACK)
            );
        }
        assert_eq!(c.header_timeout(mapped), Some(HEADER_TIMEOUT_LOOPBACK));
        assert_eq!(c.header_timeout(remote), Some(HEADER_TIMEOUT_REMOTE));
        assert_eq!(
            c.header_timeout("2001:db8::1".parse().unwrap()),
            Some(HEADER_TIMEOUT_REMOTE)
        );
    }
}
