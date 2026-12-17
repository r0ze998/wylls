//! P18 on WORLD 4 with research (world4-research-driver; owner r0ze 2026-12-18 01:00 item 5, Q-W4BLD-1 (b): world 4 plays
//! research from the start). With `OPERATOR_TERRITORY_WORLD4=1` P18 runs on world 4's committed profile, whose `research`
//! block makes the OPERATOR send WideStartResearch (V1) and the one-way WideSetResearchRule V2 after WideSetRules; keeper
//! A runs `research` (keeper/src/research.rs) and the gateway `--devnet-play-research`. After P7's run (the page's rim
//! village and its wide village on its own tile) and AFTER the territory phase (so the tech it delivers — agriculture,
//! +10 % food — cannot touch that phase's declared food shortage and decay):
//!
//! 1. REAL, keeper A's `research` role: WideResearchApply of the page's first home AND its wide village (their first
//!    touch after the start: no tech, the nation, touched), from keeper A's payers.
//! 2. **Declared** science (a rim village makes little in this short run): the first home's science store set to
//!    [`SCIENCE_MILLI`] (the run's only patch here, recorded for the verifier as every declared state).
//! 3. REAL, the page, at the start of a fresh bell (keeper A's research scan of that bell already done, so the page's own
//!    apply below is not raced): the village card's research part (read from the gateway's research context) —
//!    「差し出す（N）」 on the first open tech, the warning (JA and EN), 「署名して差し出す」 → ONE wallet-signed
//!    ResearchPledge; the nation learns the tech (the pledge reaches its V2 cost).
//! 4. REAL, the page: the card offers 「効果を村に届ける」 → ONE wallet-signed ResearchApply; the first home carries the tech.
//! 5. REAL, keeper A, the next bell: the tech reaches the WIDE village (WideResearchApply from keeper A's payer).
//! 6. The page: nothing pending; the card (JA, EN) and the goals card's research part.
//!
//! Asserted on chain: the world and nations read V2; each page transaction one signature, the page wallet fee payer;
//! keeper A's applies paid by keeper A; the nation record's known bit and pledged total; both villages' research bytes.
use super::*;
use frontier_abi::layout::player::accrual as AC;
use frontier_abi::v2::layout::player::holding as H2;
use frontier_abi::world_index::research::{
    self as wre, NationResearch, ResearchRule, ResearchWorld, VillageResearch,
};

/// Keeper A's API (its `/v1/status`).
#[derive(Clone)]
pub struct Input {
    pub keeper_api: u16,
    pub token: String,
}

/// The declared science of the first home (milli): more than one era-1 tech under V2.
pub const SCIENCE_MILLI: i64 = 2_000_000;

fn world_of(r: &Run<'_>) -> ResearchWorld {
    let k = adr(wre::world_address(&r.ctx()));
    ResearchWorld::read(&r.data(&k).expect("the research world")).expect("a research world record")
}

fn nation_of(r: &Run<'_>, f: u8) -> NationResearch {
    let k = adr(wre::nation_address(&r.ctx(), f));
    NationResearch::read(&r.data(&k).expect("a nation record")).expect("a nation research record")
}

fn mask_of(r: &Run<'_>, h: &Address) -> VillageResearch {
    let d = r.data(h).expect("the village");
    VillageResearch::from_le([d[H2::RSV_1258], d[H2::RSV_1258 + 1]])
}

fn research_scans(port: u16, token: &str) -> u64 {
    super::territory_page::keeper_status(port, token)["duties"]["research"]["scans"]
        .as_u64()
        .unwrap_or(0)
}

/// The research writes (0xDC op 15/16, 0xDA op 8) after `since`: `{op, payer, ok, cu, slot}`.
fn research_rows(r: &Run<'_>, since: u64) -> Vec<Value> {
    use frontier_abi::world_index::wide_ix as w;
    r.lock()
        .feed(0, 1_000_000, Some(&r.c.program))
        .into_iter()
        .filter(|l| l.slot > since)
        .filter_map(|l| {
            let t = fclient::tx::from_wire(&l.wire).ok()?;
            let ix = t.message.instructions.iter().find(|i| {
                t.message.account_keys.get(i.program_id_index as usize) == Some(&r.c.program)
            })?;
            let (tag, op) = (*ix.data.first()?, *ix.data.get(3)?);
            let what = match (tag, op) {
                (0xDC, w::OP_RESEARCH_SETTLE) => "settle",
                (0xDC, w::OP_RESEARCH_APPLY) => "apply",
                (0xDA, w::OP_PLEDGE) => "pledge",
                _ => return None,
            };
            let holding = match what {
                "apply" => ix.accounts.get(4).and_then(|i| t.message.account_keys.get(*i as usize)).map(|k| k.to_string()),
                _ => None,
            };
            Some(json!({"op": what, "payer": t.message.account_keys[0].to_string(), "signatures": t.signatures.len(),
                "ok": l.err.is_none(), "err": l.err, "compute_units": l.units, "fee": l.fee, "slot": l.slot, "holding": holding}))
        })
        .collect()
}

async fn driver_step(
    sync: &std::path::Path,
    alive: &mut dyn FnMut() -> bool,
    step: &str,
    body: Value,
    secs: u64,
) -> Value {
    std::fs::write(sync.join(format!("go-{step}")), body.to_string()).unwrap();
    let t0 = Instant::now();
    loop {
        if let Ok(t) = std::fs::read_to_string(sync.join(format!("done-{step}.json"))) {
            return serde_json::from_str::<Value>(&t).unwrap_or(json!({"raw": t}));
        }
        if let Ok(f) = std::fs::read_to_string(sync.join("failed.txt")) {
            panic!("the page driver failed at {step}: {f}");
        }
        assert!(alive(), "the page driver exited before {step}");
        assert!(
            t0.elapsed() < Duration::from_secs(secs),
            "the page driver did not finish {step} in {secs} s"
        );
        tokio::time::sleep(Duration::from_millis(500)).await;
    }
}

#[allow(clippy::too_many_arguments)]
pub(super) async fn phase(
    r: &mut Run<'_>,
    ri: &Input,
    sync: &std::path::Path,
    alive: &mut dyn FnMut() -> bool,
    w: Address,
    home: Address,
    nation: u8,
    village: WideCoord,
    village_site: u8,
) -> Value {
    let wide = adr(wh::holding_address(&r.ctx(), village, village_site));
    let since0 = r.lock().slot();
    let run = |r: &Run<'_>| {
        let mut c = r.lock();
        c.set_scale(1.0);
        c.set_paused(false);
    };
    // 0. The operator's research: started, V2 (world 4's profile)
    let w0 = world_of(r);
    assert_eq!(w0.rule, ResearchRule::V2);
    for f in 0..wre::NATIONS {
        assert_eq!(nation_of(r, f).rule, ResearchRule::V2, "nation {f}");
    }
    // 1. keeper A's first touch of both villages
    let touched = VillageResearch::new(0, nation, true);
    r.run_until(
        2.0,
        240,
        "keeper A's research role touches the first home",
        |r| mask_of(r, &home) == touched,
    )
    .await;
    r.run_until(
        2.0,
        240,
        "keeper A's research role touches the wide village",
        |r| mask_of(r, &wide) == touched,
    )
    .await;
    let first_touch = research_rows(r, 0);
    for x in first_touch.iter().filter(|x| x["op"] == "apply") {
        assert_ne!(
            x["payer"],
            json!(w.to_string()),
            "keeper A pays its applies: {x}"
        );
    }
    assert!(
        [home, wide]
            .iter()
            .all(|h| first_touch.iter().any(|x| x["op"] == "apply"
                && x["ok"] == true
                && x["holding"] == json!(h.to_string()))),
        "keeper A's applies of both villages: {first_touch:#?}"
    );
    // 2. declared science on the first home
    {
        let sci = permutation_rules::frontier::holding::Resource::Science as usize;
        let so = H::store(sci);
        let mut acc = r.lock().account(&home).expect("the first home");
        acc.data[so + AC::VALUE..so + AC::VALUE + 8].copy_from_slice(&SCIENCE_MILLI.to_le_bytes());
        if le_i64(&acc.data, so + AC::CAP) < SCIENCE_MILLI {
            acc.data[so + AC::CAP..so + AC::CAP + 8].copy_from_slice(&SCIENCE_MILLI.to_le_bytes());
        }
        r.patch(
            home,
            acc,
            "the first home's science (a rim village makes little in this short run)",
        );
    }
    // 3. a fresh bell; keeper A's research scan of it first; then the page's pledge
    let g = r.clock().3;
    let next = g + 600 * (i64::from(r.bell()) + 1) + 5;
    let scans0 = research_scans(ri.keeper_api, &ri.token);
    r.advance_exact(next);
    r.run_until(
        1.0,
        120,
        "keeper A's research scan of the fresh bell",
        |_| research_scans(ri.keeper_api, &ri.token) > scans0,
    )
    .await;
    let bell_of_pledge = r.bell();
    run(r);
    let before = nation_of(r, nation);
    let d = driver_step(
        sync,
        alive,
        "research-pledge",
        json!({"en": true, "minScience": 300}),
        420,
    )
    .await;
    let tech = d["pledge"]["tech"].as_u64().expect("the pledged tech") as u8;
    let amount = d["pledge"]["amount"].as_u64().expect("the pledged amount");
    r.run_until(
        1.0,
        120,
        "the pledge on chain (the nation learns the tech)",
        |r| nation_of(r, nation).known & (1 << tech) != 0,
    )
    .await;
    let after = nation_of(r, nation);
    assert_eq!(before.known & (1 << tech), 0, "not known before");
    // 4. the page's apply of the new tech to its first home (still the pledge's bell: keeper A plans the next bell)
    let d2 = driver_step(sync, alive, "research-apply", json!({}), 420).await;
    let want_home = VillageResearch::new(after.known, nation, true);
    r.run_until(1.0, 120, "the page's apply on chain", |r| {
        mask_of(r, &home) == want_home
    })
    .await;
    let rows = research_rows(r, since0);
    let page_pledge = rows
        .iter()
        .find(|x| x["op"] == "pledge" && x["ok"] == true)
        .cloned()
        .expect("the page's pledge on chain");
    assert_eq!(
        page_pledge["payer"],
        json!(w.to_string()),
        "the page wallet pays its pledge"
    );
    assert_eq!(page_pledge["signatures"], 1);
    let page_apply = rows
        .iter()
        .find(|x| x["op"] == "apply" && x["ok"] == true && x["payer"] == json!(w.to_string()))
        .cloned()
        .unwrap_or_else(|| {
            panic!("the page's apply on chain (keeper A did not race it: {rows:#?})")
        });
    assert_eq!(page_apply["holding"], json!(home.to_string()));
    assert_eq!(page_apply["signatures"], 1);
    assert_eq!(r.bell(), bell_of_pledge, "pledge and apply in one bell");
    // 5. keeper A delivers the tech to the WIDE village the next bell
    let since5 = r.lock().slot();
    r.advance_exact(g + 600 * (i64::from(r.bell()) + 1) + 5);
    r.run_until(
        1.0,
        240,
        "keeper A delivers the new tech to the wide village",
        |r| mask_of(r, &wide) == want_home,
    )
    .await;
    let keeper_apply = research_rows(r, since5)
        .into_iter()
        .find(|x| x["op"] == "apply" && x["ok"] == true && x["holding"] == json!(wide.to_string()))
        .expect("keeper A's apply of the wide village");
    assert_ne!(keeper_apply["payer"], json!(w.to_string()));
    // 6. the page: nothing pending; the card and the goals card
    run(r);
    let d3 = driver_step(sync, alive, "research-after", json!({}), 300).await;
    let status = super::territory_page::keeper_status(ri.keeper_api, &ri.token)["duties"]
        ["research"]
        .clone();
    // (verify-pr799) the verifier over the whole season AGAIN, after research: P18's judge ran at the end of the territory
    //  phase, before the page's pledge and apply and keeper A's wide-village apply; this one covers them. No FAIL (the
    //  research ops are outside ABI v2: UNVERIFIABLE, as V0 and V7 rule; the declared science is a declared patch).
    let (so, so_sha256, _, _) = crate::territory_so().expect("OPERATOR_TERRITORY_SO");
    let verifier = r.judge_season_so("p18r", so, so_sha256);
    assert_eq!(
        verifier["fails"], 0,
        "the verifier after research: {verifier:#}"
    );
    json!({
        "verifier_after_research": verifier,
        "world": {"rule": format!("{:?}", w0.rule), "start_bell": w0.start_bell, "era": w0.era},
        "first_touch": first_touch,
        "declared_science_milli": SCIENCE_MILLI,
        "pledge": {"bell": bell_of_pledge, "tech": tech, "amount": amount, "known_after": after.known,
                   "pledged_after": after.pledged[tech as usize], "tx": page_pledge, "page": d["pledge"]},
        "page_apply": {"tx": page_apply, "page": d2["apply"], "pending_shown": d2["pending"]},
        "keeper_apply_wide": keeper_apply,
        "page_text": {"armed": d["armed"], "after": d3["after"], "goals": d3["goals"]},
        "keeper_status": status,
    })
}
