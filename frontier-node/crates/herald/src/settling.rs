//! loud-keeper: whether the turns are being settled, for visitors and for
//! the operator.
//!
//! - [`settling`]: from the folded chain alone, so it stays true when the
//!   keeper is dead: every Province's `resolved_next` against the turn the
//!   clock is in (`/h/season` and `/h/status` `settling`). The words *late*,
//!   *behind* and *stopped* are `fclient::settling`'s, the keeper's own. It
//!   is judged at the time up to which the fold has everything (`asOf`): a
//!   herald that is itself behind must not call a healthy world stopped.
//! - [`unread_secs`]: how long that time has stood still, by the herald's own
//!   clock (`/h/season` and `/h/status` `unreadSecs`). When the node behind it
//!   is dead the chain's clock stands still, too, and all else looks as it did
//!   then.
//! - [`keeper_json`]: what the keeper says about its money, from the small
//!   file it writes (`--keeper-health PATH`, the keeper's `health_file`),
//!   `/h/status` `keeper`. The file is read on request and copied field by
//!   field: numbers and known words. Nothing else in it is ever served.
//!
//! A world run with the keeper's `rest = true` (off by default, for local
//! measurements) leaves quiet Provinces unsettled on purpose; they count as
//! behind here.

use std::path::Path;

use fclient::abi::status as st;
use fclient::settling::{Place, Settling};
use serde_json::{json, Value};

use crate::fold::Fold;

/// A health file older than this (chain seconds): the keeper is silent. One
/// tick can take minutes; its report goes on beside its long reads.
pub const SILENT_AFTER: i64 = 900;
/// The health file is about 1 KB; more than this is not read.
const FILE_MAX: u64 = 64 * 1024;

/// The chain time the fold can speak for: when its source last had nothing
/// more for it, not the Clock's own (`None`: the Clock is read, and the fold
/// has not caught up since the start). Without a Clock, the last block folded.
fn known_at(f: &Fold) -> Option<i64> {
    match f.live {
        Some(_) => f.whole_at,
        None => Some(f.st.last_time),
    }
}

/// How the settled turns stand (`None` before the genesis, after the
/// season was closed or aborted, without a Province, and while a herald
/// just started is still reading what it missed).
pub fn settling(f: &Fold) -> Option<Settling> {
    let se = f.season.as_ref()?;
    let now = known_at(f)?;
    if !matches!(se.effective_status(now), st::RUNNING | st::ENDED) {
        return None;
    }
    let turn = fclient::clock::bell_at(se.genesis_ts, now)?;
    let rings = f.provinces.iter().map(|((p, q), m)| {
        let at = Place {
            wide: false,
            p: i64::from(*p),
            q: i64::from(*q),
        };
        (at, m.addr)
    });
    // The wide Provinces are not in `f.provinces`; they settle turns too.
    #[cfg(feature = "wide-world-experimental")]
    let wide = f.wide.iter().flat_map(|w| {
        w.captured_provinces().map(|(at, addr)| {
            let at = Place {
                wide: true,
                p: at.p(),
                q: at.q(),
            };
            (at, addr)
        })
    });
    #[cfg(not(feature = "wide-world-experimental"))]
    let wide = std::iter::empty();
    let provinces: Vec<(Place, u32)> = rings
        .chain(wide)
        .filter_map(|(at, addr)| {
            // (`resolved_next`, at the same place in both records)
            let d = &f.st.accounts.get(&addr)?.data;
            let rn = d.get(72..76)?.try_into().ok()?;
            Some((at, u32::from_le_bytes(rn)))
        })
        .collect();
    let end = (se.end_bell != u32::MAX).then_some(se.end_bell);
    f.settle.settling(now, turn, end, &provinces)
}

/// Seconds since the fold last had everything its source knows, or since the
/// herald began to read; `None` for one that reads no node.
pub fn unread_secs(f: &Fold) -> Option<u64> {
    Some(f.heard?.elapsed().as_secs())
}

/// `settling` of `/h/season` and `/h/status` (`null`: see [`settling`]).
pub fn settling_json(f: &Fold) -> Value {
    settling(f).map_or(Value::Null, |s| {
        json!({
            "state": s.pace.label(),
            "turn": s.turn,
            "settledThrough": s.through(),
            "lagTurns": s.lag(),
            "provinces": s.provinces,
            "lateProvinces": s.late,
            "worst": {
                "province": s.worst.0.to_string(),
                "settledThrough": i64::from(s.worst.1) - 1,
            },
            "turnsPerHour": s.per_hour.map(|h| (h * 10.0).round() / 10.0),
            "lastSettledAt": s.last,
            "asOf": known_at(f),
        })
    })
}

/// The health file's bytes (`None`: absent, unreadable or too large).
pub fn read_file(path: &Path) -> Option<Vec<u8>> {
    use std::io::Read;
    let mut b = vec![];
    let f = std::fs::File::open(path).ok()?;
    f.take(FILE_MAX + 1).read_to_end(&mut b).ok()?;
    (b.len() as u64 <= FILE_MAX).then_some(b)
}

/// `/h/status` `keeper` from the health file's bytes at chain time `now`:
/// `report` is `fresh`, `silent` (older than [`SILENT_AFTER`]) or `none`.
pub fn keeper_json(file: Option<&[u8]>, now: i64) -> Value {
    let v: Option<Value> = file
        .and_then(|b| serde_json::from_slice(b).ok())
        .filter(|v: &Value| v["v"] == 1);
    let Some((v, at)) = v.and_then(|v| v["at"].as_i64().map(|at| (v, at))) else {
        return json!({"report": "none"});
    };
    let num = |v: &Value, k: &str| match v.get(k) {
        Some(x) if x.is_number() => x.clone(),
        _ => Value::Null,
    };
    let word = |v: &Value, k: &str, known: &[&str]| match v.get(k).and_then(Value::as_str) {
        Some(x) if known.contains(&x) => json!(x),
        _ => Value::Null,
    };
    let (f, s) = (&v["funding"], &v["settling"]);
    let (sol, wallets) = (&f["sol"], &f["wallets"]);
    let (stuck, lost) = (&v["stuck"], &v["lost"]);
    let age = (now - at).max(0);
    json!({
        "report": if age > SILENT_AFTER { "silent" } else { "fresh" },
        "ageSecs": age,
        "funding": {
            "level": word(f, "level", &["ok", "low", "critical", "empty"]),
            "unpaidWrites": num(f, "unpaid_writes"),
            "unpaidSince": num(f, "unpaid_since"),
            "daysLeft": num(f, "days_left"),
            "solPerDay": num(f, "sol_per_day"),
            "basis": word(f, "basis", &["measured", "estimate"]),
            "turnsBehind": num(f, "turns_behind"),
            "solTurnsBehind": num(f, "sol_turns_behind"),
            "solUsable": num(f, "sol_usable"),
            "solShort": num(f, "sol_short"),
            "sol": {
                "funders": num(sol, "funders"),
                "delay": num(sol, "delay"),
                "reveal": num(sol, "reveal"),
            },
            "wallets": {
                "funders": num(wallets, "funders"),
                "delay": num(wallets, "delay"),
                "delayCanPay": num(wallets, "delay_can_pay"),
                "reveal": num(wallets, "reveal"),
                "revealCanPay": num(wallets, "reveal_can_pay"),
            },
        },
        "settling": {
            "state": word(s, "state", &["ok", "behind", "stopped"]),
            "turn": num(s, "turn"),
            "settledThrough": num(s, "settled_through"),
            "lagTurns": num(s, "lag_turns"),
            "lateProvinces": num(s, "late_provinces"),
            "turnsPerHour": num(s, "turns_per_hour"),
        },
        "stuck": {
            "by": word(stuck, "by", &["feed", "journal", "node", "write", "pass"]),
            "secs": num(stuck, "secs"),
        },
        "lost": {
            "ordinary": num(lost, "ordinary"),
            "wide": num(lost, "wide"),
            "lastAt": num(lost, "last_at"),
            "refused": num(lost, "refused"),
        },
    })
}

#[cfg(test)]
mod tests {
    //! The synthetic mini-season and a literal health file: no chain, no key.
    use super::*;
    use crate::fixture;
    use crate::fold::FoldCfg;

    /// The keeper writes exactly this file (`keeper::health` tests).
    const FILE: &[u8] = include_bytes!("../../../fixtures/keeper-health.json");

    fn folded(bells: u32) -> Fold {
        let dir =
            std::env::temp_dir().join(format!("herald-settling-{}-{bells}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let mut f = Fold::new(
            FoldCfg {
                program: fixture::program(),
                season_id: fixture::SEASON_ID,
                builder: std::sync::Arc::new(crate::clash::Provisional),
                exact_post: true,
            },
            crate::files::Out::new(&dir),
        );
        for t in &fixture::mini_season(bells) {
            f.apply(t);
        }
        let _ = std::fs::remove_dir_all(&dir);
        f
    }

    /// The herald alone, no keeper to ask: the last settled turn, then the
    /// clock goes on and nothing settles.
    #[test]
    fn a_world_whose_turns_stand_still_says_so() {
        let mut f = folded(4);
        let genesis = f.season.as_ref().unwrap().genesis_ts;
        let at = |f: &mut Fold, turn: i64, secs: i64| {
            f.live = Some((1, genesis + turn * 600 + secs));
            f.whole_at = f.live.map(|l| l.1);
            settling_json(f)
        };
        let last = f.settle.settling(0, 0, None, &[]).is_none();
        assert!(last, "no Province, no answer");
        let v = at(&mut f, 4, 10);
        assert_eq!(v["state"], "ok", "{v}");
        let through = v["settledThrough"].as_i64().unwrap();
        assert!((2..=3).contains(&through), "{v}");
        assert!(v["lastSettledAt"].as_i64().unwrap() > genesis, "{v}");
        let v = at(&mut f, 90, 0);
        assert_eq!(v["state"], "stopped", "{v}");
        assert_eq!(
            (&v["turn"], &v["settledThrough"]),
            (&json!(90), &json!(through))
        );
        assert_eq!(v["lagTurns"], 90 - through - 1);
        assert_eq!(v["lateProvinces"], v["provinces"]);
        assert_eq!(v["turnsPerHour"], 0.0);
        // Before the genesis there is no turn to settle.
        at(&mut f, 0, -1);
        assert!(settling_json(&f).is_null());
        // The same block in the season record every page reads.
        at(&mut f, 90, 0);
        let season = crate::views::season_json(
            &f,
            &crate::views::SeasonStatic {
                cluster: "localnet".into(),
                drand: fclient::beacon::quicknet_info(),
                quotas: json!({}),
            },
        )
        .unwrap();
        assert_eq!(season["settling"], settling_json(&f));
        assert_eq!(season["settling"]["state"], "stopped");
    }

    /// The herald is behind, not the world: its pulls fail for days, or it
    /// was down and reads what it missed. The Clock goes on beside it.
    #[test]
    fn a_herald_that_is_behind_does_not_call_the_world_stopped() {
        let mut f = folded(5);
        let genesis = f.season.as_ref().unwrap().genesis_ts;
        let time = |turn: i64| genesis + turn * 600 + 10;
        // Just started: the Clock is read, the archive is not.
        f.live = Some((1, time(900)));
        assert!(settling_json(&f).is_null());
        // Caught up at turn 4, then every pull fails.
        f.whole_at = Some(time(4));
        let v = settling_json(&f);
        assert_eq!((&v["state"], &v["turn"]), (&json!("ok"), &json!(4)), "{v}");
        assert_eq!(v["asOf"], time(4));
        // It reads everything again, and nothing had been settled.
        f.whole_at = Some(time(900));
        assert_eq!(settling_json(&f)["state"], "stopped");
    }

    /// The node is dead: no pull works and the Clock stands still. Asked twice
    /// through the router, which keeps an answer while nothing new comes.
    #[tokio::test]
    async fn a_herald_whose_node_is_dead_says_for_how_long() {
        use hyper::service::Service as _;
        let f = folded(4);
        assert_eq!(unread_secs(&f), None, "a recorded world: no node");
        let st = crate::views::SeasonStatic {
            cluster: "localnet".into(),
            drand: fclient::beacon::quicknet_info(),
            quotas: json!({}),
        };
        let fold = std::sync::Arc::new(std::sync::RwLock::new(f));
        let (diffs, _) = tokio::sync::broadcast::channel(1);
        let out = crate::files::Out::new("/dev/null/herald-unread");
        let app = std::sync::Arc::new(crate::server::App::new(fold.clone(), out, st, diffs));
        let ask = async |target: &str| -> Value {
            let req = axum::http::Request::builder()
                .uri(target)
                .header("host", "127.0.0.1:41500")
                .body(axum::body::Body::empty())
                .unwrap();
            let routes = crate::server::router(app.clone());
            let routes = hyper_util::service::TowerToHyperService::new(routes);
            let res = routes.call(req).await.unwrap();
            let body = axum::body::to_bytes(res.into_body(), 1 << 20);
            serde_json::from_slice(&body.await.unwrap()).unwrap()
        };
        assert_eq!(ask("/h/season").await["unreadSecs"], Value::Null);
        // The node answers, and its chain stands still: that is no news.
        let long_ago = std::time::Instant::now().checked_sub(std::time::Duration::from_secs(90));
        for (at, news) in [
            (Some(7), true),
            (Some(7), false),
            (Some(8), true),
            (None, true),
        ] {
            let mut f = fold.write().unwrap();
            f.heard = long_ago;
            f.whole(at);
            assert_eq!(unread_secs(&f).unwrap() < 60, news, "{at:?}");
            assert_eq!(f.whole_at, at.or(Some(8)));
        }
        for secs in [0, 2, 4] {
            let ago = std::time::Duration::from_secs(secs);
            fold.write().unwrap().heard = std::time::Instant::now().checked_sub(ago);
            for target in ["/h/season", "/h/status"] {
                let said = ask(target).await["unreadSecs"].as_u64();
                assert!(said >= Some(secs) && said < Some(secs + 60), "{said:?}");
            }
        }
    }

    #[test]
    fn the_keepers_file_is_served_field_by_field() {
        let v = keeper_json(Some(FILE), 6_004);
        assert_eq!((&v["report"], &v["ageSecs"]), (&json!("fresh"), &json!(4)));
        assert_eq!(v["funding"]["level"], "low");
        assert_eq!(v["funding"]["daysLeft"], 1.7);
        assert_eq!(
            v["funding"]["sol"],
            json!({"funders": 4.0, "delay": 2.4, "reveal": 0.9})
        );
        assert_eq!(v["funding"]["unpaidWrites"], 0);
        assert_eq!(v["settling"]["settledThrough"], 8);
        assert_eq!(
            v["lost"],
            json!({"ordinary": 0, "wide": 0, "lastAt": null, "refused": 0})
        );
        // No field of the answer is missing from the keeper's file.
        let mut nulls = vec![];
        fn walk(at: String, v: &Value, nulls: &mut Vec<String>) {
            match v {
                Value::Object(m) => m
                    .iter()
                    .for_each(|(k, x)| walk(format!("{at}.{k}"), x, nulls)),
                Value::Null => nulls.push(at),
                _ => {}
            }
        }
        walk(String::new(), &v, &mut nulls);
        nulls.sort();
        let empty = [
            ".funding.unpaidSince",
            ".lost.lastAt",
            ".settling.turnsPerHour",
            ".stuck.by",
            ".stuck.secs",
        ];
        assert_eq!(nulls, empty);
        // A keeper that cannot send, and one whose word is not known here.
        for (by, want) in [("feed", json!("feed")), ("T0P", Value::Null)] {
            let file = json!({"v": 1, "at": 5, "stuck": {"by": by, "secs": 90}});
            let v = keeper_json(Some(file.to_string().as_bytes()), 5);
            assert_eq!(v["stuck"], json!({"by": want, "secs": 90}));
        }
        // A keeper that stopped writing is silent.
        let v = keeper_json(Some(FILE), 6_000 + SILENT_AFTER + 1);
        assert_eq!(v["report"], "silent");
    }

    #[test]
    fn anything_else_in_the_file_is_never_served() {
        for bad in [&b""[..], b"{", b"[]", b"{\"v\":2,\"at\":1}", b"{\"v\":1}"] {
            assert_eq!(keeper_json(Some(bad), 0), json!({"report": "none"}));
        }
        assert_eq!(keeper_json(None, 0), json!({"report": "none"}));
        let odd = br#"{"v":1,"at":5,"token":"T0P","funding":{"level":"<b>T0P</b>","days_left":"T0P",
            "sol":{"funders":["T0P"]},"note":"T0P"},"settling":{"state":"T0P","turn":{"x":"T0P"}}}"#;
        let v = keeper_json(Some(odd), 5);
        assert_eq!(v["report"], "fresh");
        assert!(!v.to_string().contains("T0P"), "{v}");
        // Too large, or not there: none.
        let p = std::env::temp_dir().join(format!("herald-health-{}", std::process::id()));
        std::fs::write(&p, vec![b' '; FILE_MAX as usize + 1]).unwrap();
        assert!(read_file(&p).is_none());
        std::fs::write(&p, FILE).unwrap();
        assert_eq!(read_file(&p).as_deref(), Some(FILE));
        std::fs::remove_file(&p).unwrap();
        assert!(read_file(&p).is_none());
    }
}
