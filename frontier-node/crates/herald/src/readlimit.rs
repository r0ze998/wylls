//! Per-client-address limit on the `/h/*` reads (v1-load-test, 2026-12-19).
//!
//! Before this, every `/h/*` read was free: one address could ask as fast as
//! its sockets allowed (a 472 KiB `/h/events` page per request in the
//! fixture). The sockets (`WS /h/ws`, [`crate::server::WS_PER_CLIENT`]) and
//! the chat (`crate::chat`) had their own per-address limits; the reads had
//! none (reports/v1-ops-prep.md §2).
//!
//! A token bucket per client address ([`crate::server::client_ip`]: the peer,
//! or behind the TLS proxy on this machine the last `X-Forwarded-For`
//! entry). IPv6 addresses share one bucket per /64 (as the gateway's
//! `addressBucket`), an IPv4-mapped IPv6 address is its IPv4 address.
//! Loopback clients are exempt (the AI residents, the public MCP and the
//! judges read the herald on 127.0.0.1; the chat exempts them too).
//!
//! Over the limit: `429 {"error":"TooManyReads"}` with `Retry-After`
//! (whole seconds until one token is back).
//!
//! The default ([`READ_LIMIT_DEFAULT`], 600 then 60 per second) is far above
//! a player: a page asks ~125 `/h/*` reads when it loads and ~1.3 per second
//! after (reports/herald-load-50.md, 2026-11-23 capture), so one address
//! holds ~45 playing pages behind one NAT. `--read-limit off` turns it off;
//! `--read-limit BURST/PER_SECOND` sets it.
use std::collections::HashMap;
use std::net::{IpAddr, Ipv6Addr};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::Instant;

/// A bucket's size and refill rate.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct ReadLimit {
    pub burst: f64,
    pub per_second: f64,
}

/// The default: 600 reads, then 60 per second, per client address.
pub const READ_LIMIT_DEFAULT: ReadLimit = ReadLimit {
    burst: 600.0,
    per_second: 60.0,
};

/// More addresses than this: the full buckets are dropped; if that is not
/// enough, every bucket is (fail open rather than grow without bound).
pub const READ_BUCKETS_MAX: usize = 100_000;

/// `off` → none; `BURST/PER_SECOND` (both > 0, finite) → that limit.
pub fn parse_read_limit(s: &str) -> Result<Option<ReadLimit>, String> {
    if s == "off" {
        return Ok(None);
    }
    let bad = || format!("--read-limit {s}: BURST/PER_SECOND (e.g. 600/60) or off");
    let (b, r) = s.split_once('/').ok_or_else(bad)?;
    let burst: f64 = b.trim().parse().map_err(|_| bad())?;
    let per_second: f64 = r.trim().parse().map_err(|_| bad())?;
    if !(burst.is_finite() && per_second.is_finite() && burst >= 1.0 && per_second > 0.0) {
        return Err(bad());
    }
    Ok(Some(ReadLimit { burst, per_second }))
}

/// The bucket an address counts against (`None`: exempt).
pub fn bucket_of(ip: IpAddr) -> Option<IpAddr> {
    let ip = match ip {
        IpAddr::V6(v6) => match v6.to_ipv4_mapped() {
            Some(v4) => IpAddr::V4(v4),
            None => IpAddr::V6(v6),
        },
        v4 => v4,
    };
    if ip.is_loopback() {
        return None;
    }
    Some(match ip {
        IpAddr::V6(v6) => {
            let s = v6.segments();
            IpAddr::V6(Ipv6Addr::new(s[0], s[1], s[2], s[3], 0, 0, 0, 0))
        }
        v4 => v4,
    })
}

/// The buckets (one per [`bucket_of`] address) and a refusal counter.
pub struct ReadLimiter {
    limit: Option<ReadLimit>,
    buckets: Mutex<HashMap<IpAddr, (f64, Instant)>>,
    /// Reads refused so far.
    pub refused: AtomicU64,
}

impl ReadLimiter {
    pub fn new(limit: Option<ReadLimit>) -> ReadLimiter {
        ReadLimiter {
            limit,
            buckets: Mutex::new(HashMap::new()),
            refused: AtomicU64::new(0),
        }
    }

    pub fn limit(&self) -> Option<ReadLimit> {
        self.limit
    }

    /// Take one read for `ip` now: `Ok`, or `Err(seconds)` to wait (≥ 1).
    pub fn take(&self, ip: IpAddr) -> Result<(), u64> {
        self.take_at(ip, Instant::now())
    }

    pub fn take_at(&self, ip: IpAddr, now: Instant) -> Result<(), u64> {
        let (Some(l), Some(key)) = (self.limit, bucket_of(ip)) else {
            return Ok(());
        };
        let mut m = self.buckets.lock().unwrap_or_else(|e| e.into_inner());
        let e = m.entry(key).or_insert((l.burst, now));
        let dt = now.saturating_duration_since(e.1).as_secs_f64();
        e.0 = (e.0 + dt * l.per_second).min(l.burst);
        e.1 = now;
        if e.0 < 1.0 {
            let wait = ((1.0 - e.0) / l.per_second).ceil().max(1.0);
            self.refused.fetch_add(1, Ordering::Relaxed);
            return Err(wait as u64);
        }
        e.0 -= 1.0;
        if m.len() > READ_BUCKETS_MAX {
            m.retain(|_, (tokens, at)| {
                *tokens + now.saturating_duration_since(*at).as_secs_f64() * l.per_second < l.burst
            });
            if m.len() > READ_BUCKETS_MAX {
                m.clear();
            }
        }
        Ok(())
    }

    /// Addresses with a bucket now.
    pub fn len(&self) -> usize {
        self.buckets.lock().unwrap_or_else(|e| e.into_inner()).len()
    }

    pub fn is_empty(&self) -> bool {
        self.len() == 0
    }
}

/// Does `path` count against the read limit? Every `/h/*` path except the
/// two sockets (`/h/ws`: per-address socket cap; `/h/chat/*`: the chat's own
/// limits).
pub fn limited_path(path: &str) -> bool {
    path.starts_with("/h/") && path != "/h/ws" && !path.starts_with("/h/chat/")
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    const L: ReadLimit = ReadLimit {
        burst: 3.0,
        per_second: 2.0,
    };

    fn ip(s: &str) -> IpAddr {
        s.parse().unwrap()
    }

    #[test]
    fn burst_then_rate_then_retry_after() {
        let r = ReadLimiter::new(Some(L));
        let t = Instant::now();
        for _ in 0..3 {
            assert_eq!(r.take_at(ip("203.0.113.7"), t), Ok(()));
        }
        assert_eq!(r.take_at(ip("203.0.113.7"), t), Err(1));
        // another address has its own bucket
        assert_eq!(r.take_at(ip("203.0.113.8"), t), Ok(()));
        // 0.5 s at 2/s = one token back
        assert_eq!(
            r.take_at(ip("203.0.113.7"), t + Duration::from_millis(500)),
            Ok(())
        );
        assert_eq!(
            r.take_at(ip("203.0.113.7"), t + Duration::from_millis(500)),
            Err(1)
        );
        assert_eq!(r.refused.load(Ordering::Relaxed), 2);
        // a slow rate says how long to wait
        let slow = ReadLimiter::new(Some(ReadLimit {
            burst: 1.0,
            per_second: 0.1,
        }));
        assert_eq!(slow.take_at(ip("198.51.100.1"), t), Ok(()));
        assert_eq!(slow.take_at(ip("198.51.100.1"), t), Err(10));
    }

    #[test]
    fn loopback_exempt_ipv6_per_64_mapped_is_v4() {
        let r = ReadLimiter::new(Some(ReadLimit {
            burst: 1.0,
            per_second: 0.001,
        }));
        let t = Instant::now();
        for a in ["127.0.0.1", "::1", "::ffff:127.0.0.1", "127.9.9.9"] {
            for _ in 0..5 {
                assert_eq!(r.take_at(ip(a), t), Ok(()), "{a} exempt");
            }
        }
        assert_eq!(r.take_at(ip("2001:db8:1:2::1"), t), Ok(()));
        assert!(
            r.take_at(ip("2001:db8:1:2:ffff::9"), t).is_err(),
            "same /64"
        );
        assert_eq!(r.take_at(ip("2001:db8:1:3::1"), t), Ok(()), "other /64");
        assert_eq!(r.take_at(ip("192.0.2.5"), t), Ok(()));
        assert!(r.take_at(ip("::ffff:192.0.2.5"), t).is_err(), "mapped = v4");
        assert_eq!(r.len(), 3);
    }

    #[test]
    fn off_and_parse() {
        let r = ReadLimiter::new(None);
        let t = Instant::now();
        for _ in 0..10_000 {
            assert_eq!(r.take_at(ip("203.0.113.7"), t), Ok(()));
        }
        assert!(r.is_empty());
        assert_eq!(parse_read_limit("off"), Ok(None));
        assert_eq!(parse_read_limit("600/60"), Ok(Some(READ_LIMIT_DEFAULT)));
        assert_eq!(
            parse_read_limit("5/0.5"),
            Ok(Some(ReadLimit {
                burst: 5.0,
                per_second: 0.5
            }))
        );
        for bad in [
            "", "600", "0/1", "1/0", "a/b", "-1/1", "1/inf", "NaN/1", "1/-2",
        ] {
            assert!(parse_read_limit(bad).is_err(), "{bad:?}");
        }
    }

    #[test]
    fn bounded_buckets() {
        let r = ReadLimiter::new(Some(ReadLimit {
            burst: 2.0,
            per_second: 1.0,
        }));
        let t = Instant::now();
        for i in 0..(READ_BUCKETS_MAX as u32 + 10) {
            let a = IpAddr::V4(std::net::Ipv4Addr::from(0x0A00_0000 + i));
            let _ = r.take_at(a, t);
        }
        assert!(r.len() <= READ_BUCKETS_MAX, "{}", r.len());
    }

    #[test]
    fn which_paths() {
        for p in [
            "/h/season",
            "/h/events",
            "/h/province/1,2/latest",
            "/h/keep/2,0.json",
        ] {
            assert!(limited_path(p), "{p}");
        }
        for p in [
            "/h/ws",
            "/h/chat/post",
            "/h/chat/ws",
            "/frontier/",
            "/gw/f/join",
            "/h",
            "/",
        ] {
            assert!(!limited_path(p), "{p}");
        }
    }
}
