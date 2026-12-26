//! **TEST-ONLY research duty** in a local wide world (world goal ②, research-impl; owner r0ze 2026-11-25 08:56 JST:
//! every Q-RS recommendation; program `proc/wide_research.rs`). The world starts research during its preparation
//! (`natural_play` sends WideStartResearch with the Season authority right after the wide land's growth, at the bell
//! the chain is on then, before anyone joins), so every nation starts from 0 science at the same bell (Q-RS-3 (b)).
//!
//! The pledges are the players' (page, AI residents). What the program leaves to a class-D crank — on devnet a keeper
//! `research` role (not built yet), here this duty because play-local runs no keeper crate — is, once a bell:
//!
//! 1. **settle**: a nation whose pledged total reaches a cost another nation's learning has since discounted learns it
//!    (WideResearchSettle);
//! 2. **apply**: every final village whose two research bytes are not its nation's knowledge (a new tech, a capture,
//!    the first touch after the start that cuts the banked science) gets them (WideResearchApply).
//!
//! [`keeper_core::widelane::research::plan`] is pure over the program's accounts; nothing is written directly. Every
//! line printed says `test_only: true`.
use std::time::Duration;

use fclient::addr::Addresses;
use fclient::{Instruction, Signer};
use frontier_abi::addr::AddrCtx;
use frontier_abi::v2::layout::player::holding as H2;
use frontier_abi::world_index::holding::WideHolding;
use frontier_abi::world_index::research::{
    self as wre, NationResearch, ResearchWorld, VillageResearch,
};
use keeper_core::widelane::research::{self as kr, Step, View, Village};
use localnet::server::{lock, Shared};
use localnet::Chain;
use serde_json::{json, Value};

pub const RESEARCH_SCHEMA: &str = "frontier-localnet-wide-research-v1";
/// Transactions sent per bell at most (the rest wait for the next bell).
pub const SENDS_PER_BELL: usize = 24;
/// The research rule a local wide world starts with (V1, the owner's 08:56 answers).
pub const RULE: u8 = 1;
/// TEST-ONLY (era23-impl; owner 2026-12-05 12:35, Q-ERA-4 (b) / Q-ERA-6 (c): eras 2/3 built locally, played locally by
/// the owner first): with this variable set to `1` the world's preparation switches research V1 → V2 right after the
/// start (the one-way WideSetResearchRule): eras 2/3 open at 8,000 / 20,000, 2 world firsts per nation per era, the
/// science path. Unset (the default): V1, as before. The walletless demo never reads it (it stays era 1, Q-I21-3 (a)).
pub const RESEARCH_V2_ENV: &str = "FRONTIER_LOCAL_RESEARCH_V2";
/// Rule V2's byte.
pub const RULE_V2: u8 = 2;

/// TEST-ONLY (era23-impl): with this variable set to a whole number of science (1–100,000), the duty tops every final
/// village's science store up to that much (never above the store's cap) once a bell, after the research start — so
/// a local session can climb eras 2/3 (8,000 / 20,000 per tech) in minutes instead of weeks. It writes the store's
/// value directly into the in-process test chain (the itest fixtures' `set_account`), never a rule: every pledge,
/// learn, era step, cap and science path is still the program's own. Unset (the default): nothing is written.
pub const SCIENCE_TOPUP_ENV: &str = "FRONTIER_LOCAL_RESEARCH_SCIENCE";

/// The top-up asked for ([`SCIENCE_TOPUP_ENV`]), in milli science.
pub fn science_topup() -> Option<i64> {
    std::env::var(SCIENCE_TOPUP_ENV)
        .ok()
        .and_then(|v| v.parse::<i64>().ok())
        .filter(|n| (1..=100_000).contains(n))
        .map(|n| n * 1_000)
}

/// Tops the science store of every village of `v` up to `milli` (capped by the store's own cap); → villages written.
fn top_up(c: &mut Chain, v: &View, milli: i64) -> usize {
    use frontier_abi::layout::player::accrual as AC;
    let sci = permutation_rules::frontier::holding::Resource::Science as usize;
    let at = H2::store(sci);
    let mut n = 0;
    for vil in &v.villages {
        let Some(mut acc) = c.account(&vil.address) else {
            continue;
        };
        let rd = |d: &[u8], o: usize| {
            d.get(o..o + 8)
                .and_then(|b| b.try_into().ok())
                .map(i64::from_le_bytes)
        };
        let (Some(value), Some(cap)) = (rd(&acc.data, at + AC::VALUE), rd(&acc.data, at + AC::CAP))
        else {
            continue;
        };
        let want = milli.min(cap);
        if value >= want {
            continue;
        }
        acc.data[at + AC::VALUE..at + AC::VALUE + 8].copy_from_slice(&want.to_le_bytes());
        if c.set_account(vil.address, acc).is_ok() {
            n += 1;
        }
    }
    n
}

/// Whether this process asks for V2 ([`RESEARCH_V2_ENV`] = `1` exactly).
pub fn v2_asked() -> bool {
    std::env::var(RESEARCH_V2_ENV).is_ok_and(|v| v == "1")
}

fn ctx_of(a: &Addresses) -> AddrCtx {
    AddrCtx {
        program: a.program.to_bytes(),
        season: a.season.to_bytes(),
    }
}

/// The research records and the final villages of this season.
fn scan(c: &Chain, a: &Addresses) -> View {
    scan_accounts(
        a,
        c.program_accounts(&a.program)
            .into_iter()
            .map(|(k, acc)| (k, acc.data)),
    )
}

/// [`scan`] over the program's accounts `(address, data)`.
///
/// A village is a first home (the deployed Holding head, magic `PSF1HOLD`) or a wide village (the same Holding v2
/// prefix under the wide magic `PSFXWHL1` with its 64-byte trailer, `world_index::holding::wide_holding`) — the program's
/// WideResearchApply takes both (`proc/wide_research.rs` `village`). (fix-lp507, Q-LP507-4 (a), loop-play-507 B2: the
/// scan took the first-home magic alone, so a wide village never got its nation's techs nor the science top-up.)
fn scan_accounts(
    a: &Addresses,
    accounts: impl IntoIterator<Item = (fclient::Address, Vec<u8>)>,
) -> View {
    let ctx = ctx_of(a);
    let mut v = View {
        nations: vec![None; wre::NATIONS as usize],
        ..View::default()
    };
    let magic = frontier_abi::v2::layout::player::holding::MAGIC;
    let wide_magic = frontier_abi::world_index::holding::wide_holding::MAGIC;
    for (k, data) in accounts {
        let kb = k.to_bytes();
        let d = &data;
        if let Ok(w) = ResearchWorld::read(d) {
            if w.season_id == a.season_id && kb == wre::world_address(&ctx) {
                v.world = Some(w);
            }
        } else if let Ok(n) = NationResearch::read(d) {
            if n.season_id == a.season_id && kb == wre::nation_address(&ctx, n.faction) {
                let f = n.faction as usize;
                v.nations[f] = Some(n);
            }
        } else if d.len() >= H2::SIZE && (d[..8] == magic || d[..8] == wide_magic) {
            // a first home (the deployed Holding head) or a wide village (its own magic, checked whole by
            // WideHolding::read)
            let wide_ok = WideHolding::read(d)
                .map(|w| w.season_id == a.season_id)
                .unwrap_or(false);
            let season_ok = d[..8] == magic
                && u64::from_le_bytes(d[8..16].try_into().unwrap_or_default()) == a.season_id;
            if !(wide_ok || season_ok) || d[H2::STATE] != H2::STATE_FINAL {
                continue;
            }
            let owner: [u8; 32] = d[H2::OWNER_CITIZEN..H2::OWNER_CITIZEN + 32]
                .try_into()
                .unwrap_or([0; 32]);
            if owner == [0; 32] || d[H2::FACTION] >= wre::NATIONS {
                continue;
            }
            // (fortification, Q-ERA-E2-1 (a): the village's own Province, where Apply registers it on the keep)
            let province = match WideHolding::read(d) {
                Ok(w) => frontier_abi::world_index::land::province_address(&ctx, w.coord),
                Err(_) => ctx.province(
                    i16::from_le_bytes([d[H2::P], d[H2::P + 1]]) as i32,
                    i16::from_le_bytes([d[H2::Q], d[H2::Q + 1]]) as i32,
                ),
            };
            v.villages.push(Village {
                address: k,
                owner,
                faction: d[H2::FACTION],
                mask: VillageResearch::from_le([d[H2::RSV_1258], d[H2::RSV_1258 + 1]]),
                province: Some(fclient::Address::new_from_array(province)),
            });
        }
    }
    v
}

fn ixs_of(a: &Addresses, payer: fclient::Address, s: &Step) -> Vec<Instruction> {
    match s {
        Step::Settle { faction, tech } => vec![kr::settle(a, payer, *faction, *tech)],
        Step::Apply {
            holding,
            owner,
            faction,
            province,
        } => vec![kr::apply(a, payer, *faction, *holding, owner, *province)],
    }
}

/// The world's WideStartResearch (the Season authority), sent once at the world's preparation (`start_bell`: the
/// chain's bell then — the program refuses a start bell before the current one).
pub fn start_ix(a: &Addresses, authority: fclient::Address, start_bell: u32) -> Instruction {
    kr::start(a, authority, RULE, start_bell)
}

/// The one-way V1 → V2 switch (the Season authority), sent after [`start_ix`] when [`v2_asked`].
pub fn set_v2_ix(a: &Addresses, authority: fclient::Address) -> Instruction {
    kr::set_rule(a, authority, RULE_V2)
}

/// The duty (module doc), until `stop`.
pub async fn run(
    state: Shared,
    a: Addresses,
    mut stop: tokio::sync::watch::Receiver<bool>,
    out: impl Fn(Value),
) -> Result<(), String> {
    let payer = crate::keeper_loop::fund_fresh(&state, &mut stop).await?;
    out(
        json!({"schema": RESEARCH_SCHEMA, "wide_research_step": "duty", "test_only": true, "per_bell": SENDS_PER_BELL}),
    );
    let mut last_bell = None;
    loop {
        if *stop.borrow() {
            return Ok(());
        }
        let (bell, work) = {
            let mut c = lock(&state);
            let clock = crate::local_keeper::season_clock(&c, &a)?;
            let now = c.unix_timestamp();
            let bell = clock.bell_at(now).unwrap_or(0);
            if last_bell == Some(bell) {
                (bell, vec![])
            } else {
                let view = scan(&c, &a);
                if let (Some(milli), Some(w)) = (science_topup(), view.world.as_ref()) {
                    if bell >= w.start_bell {
                        let n = top_up(&mut c, &view, milli);
                        out(
                            json!({"schema": RESEARCH_SCHEMA, "wide_research_step": "science_topup", "test_only": true,
                            "bell": bell, "villages": n, "milli": milli}),
                        );
                    }
                }
                let mut steps = kr::plan(&view, bell);
                if steps.len() > SENDS_PER_BELL {
                    let k = (bell as usize).wrapping_mul(SENDS_PER_BELL) % steps.len();
                    steps.rotate_left(k);
                }
                steps.truncate(SENDS_PER_BELL);
                (bell, steps)
            }
        };
        if last_bell != Some(bell) {
            last_bell = Some(bell);
            for step in work {
                let what = format!("{step:?}");
                let sent = crate::keeper_loop::submit_ixs_and_wait(
                    &state,
                    &payer,
                    ixs_of(&a, payer.pubkey(), &step),
                    &what,
                    Duration::from_secs(20),
                    &mut stop,
                )
                .await;
                let ok = matches!(sent, crate::keeper_loop::Sent::Landed(_));
                let kind = match step {
                    Step::Settle { .. } => "settle",
                    Step::Apply { .. } => "apply",
                };
                out(
                    json!({"schema": RESEARCH_SCHEMA, "wide_research_step": kind, "test_only": true,
                    "bell": bell, "landed": ok, "what": what, "result": format!("{sent:?}")}),
                );
            }
        }
        tokio::select! {
            _ = tokio::time::sleep(Duration::from_millis(1500)) => {}
            _ = stop.changed() => {}
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use frontier_abi::world_index::land::Decision;
    use frontier_abi::world_index::{WideCoord, WorldId};

    const SEASON: u64 = 11;

    fn addrs() -> Addresses {
        Addresses::new(fclient::Address::new_from_array([7; 32]), SEASON)
    }

    /// A final village record of `faction` owned by `owner` (the Holding v2 prefix only: the scan reads no economy).
    fn final_village(d: &mut [u8], owner: [u8; 32], faction: u8) {
        d[H2::STATE] = H2::STATE_FINAL;
        d[H2::FACTION] = faction;
        d[H2::OWNER_CITIZEN..H2::OWNER_CITIZEN + 32].copy_from_slice(&owner);
    }

    fn wide_village(season_id: u64, owner: [u8; 32], faction: u8) -> Vec<u8> {
        let h = WideHolding::found(
            WorldId::new([0x77; 32]).unwrap(),
            season_id,
            WideCoord::checked(-129, 129).unwrap(),
            5,
            1,
            2,
            owner,
            &Decision::Decided(()),
        )
        .unwrap();
        let mut d = vec![0u8; frontier_abi::world_index::holding::wide_holding::SIZE];
        h.write_identity(&mut d).unwrap();
        final_village(&mut d, owner, faction);
        d
    }

    fn first_home(season_id: u64, owner: [u8; 32], faction: u8) -> Vec<u8> {
        let mut d = vec![0u8; H2::SIZE];
        d[..8].copy_from_slice(&H2::MAGIC);
        d[8..16].copy_from_slice(&season_id.to_le_bytes());
        final_village(&mut d, owner, faction);
        d
    }

    /// loop-play-507 B2: a final wide village of this season is a village of the duty (Apply + top-up), beside the
    /// first home; one of another season, a pending one and one without an owner are not.
    #[test]
    fn the_scan_takes_wide_villages_beside_first_homes() {
        let a = addrs();
        let home = fclient::Address::new_from_array([1; 32]);
        let w2 = fclient::Address::new_from_array([2; 32]);
        let other_season = fclient::Address::new_from_array([3; 32]);
        let pending = fclient::Address::new_from_array([4; 32]);
        let mut p = wide_village(SEASON, [0xc2; 32], 3);
        p[H2::STATE] = H2::STATE_FINAL.wrapping_add(1);
        let v = scan_accounts(
            &a,
            vec![
                (home, first_home(SEASON, [0xc1; 32], 2)),
                (w2, wide_village(SEASON, [0xc1; 32], 2)),
                (other_season, wide_village(SEASON + 1, [0xc1; 32], 2)),
                (pending, p),
            ],
        );
        let got: Vec<_> = v
            .villages
            .iter()
            .map(|x| (x.address, x.owner, x.faction))
            .collect();
        assert_eq!(got, vec![(home, [0xc1; 32], 2), (w2, [0xc1; 32], 2)]);
    }
}
