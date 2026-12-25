//! loud-keeper: whether the turns are being settled, for visitors and for
//! the operator.
//!
//! - [`settling`]: from the folded chain alone, so it stays true when the
//!   keeper is dead: every Province's `resolved_next` against the turn the
//!   clock is in (`/h/season` and `/h/status` `settling`). The words *late*,
//!   *behind* and *stopped* are `fclient::settling`'s, the keeper's own.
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

/// The chain's time as last observed.
fn now_of(f: &Fold) -> i64 {
    f.live.map_or(f.st.last_time, |l| l.1)
}

/// How the settled turns stand (`None` before the genesis, after the
/// season was closed or aborted, and without a Province).
pub fn settling(f: &Fold) -> Option<Settling> {
    let se = f.season.as_ref()?;
    let now = now_of(f);
    if !matches!(se.effective_status(now), st::RUNNING | st::ENDED) {
        return None;
    }
    let turn = fclient::clock::bell_at(se.genesis_ts, now)?;
    let provinces: Vec<(Place, u32)> = f
        .provinces
        .iter()
        .filter_map(|((p, q), m)| {
            let at = Place {
                wide: false,
                p: i64::from(*p),
                q: i64::from(*q),
            };
            let d = &f.st.accounts.get(&m.addr)?.data;
            let rn = d.get(72..76)?.try_into().ok()?;
            Some((at, u32::from_le_bytes(rn)))
        })
        .collect();
    let end = (se.end_bell != u32::MAX).then_some(se.end_bell);
    f.settle.settling(now, turn, end, &provinces)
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
        f.live = Some((1, genesis - 1));
        assert!(settling_json(&f).is_null());
        // The same block in the season record every page reads.
        f.live = Some((1, genesis + 90 * 600));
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
    }

    #[test]
    fn the_keepers_file_is_served_field_by_field() {
        let v = keeper_json(Some(FILE), 6_004);
        assert_eq!((&v["report"], &v["ageSecs"]), (&json!("fresh"), &json!(4)));
        assert_eq!(v["funding"]["level"], "low");
        assert_eq!(v["funding"]["daysLeft"], 1.5);
        assert_eq!(
            v["funding"]["sol"],
            json!({"funders": 4.0, "delay": 2.4, "reveal": 0.9})
        );
        assert_eq!(v["funding"]["unpaidWrites"], 0);
        assert_eq!(v["settling"]["settledThrough"], 8);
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
        assert_eq!(nulls, [".funding.unpaidSince", ".settling.turnsPerHour"]);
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
