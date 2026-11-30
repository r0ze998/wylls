//! ⑪(b) slice 3: the fixtures of the verifier's native check VE
//! (`frontier-node/crates/verify/src/ext_effects.rs`), written from real
//! histories of this prototype's host (registry with pause windows, grants
//! with updates, two users, two manifests on one Holding).
//!
//! The conversion uses only what the host recorded: its receipts (entry,
//! args, time, seq, deltas), the instance states it wrote, the Holdings
//! before and after each call, the registry history and the grant log. The
//! kernel step chain is built from those records here, independently of
//! `effects::run`, so VE's replay of them is a real check.
//!
//! `cargo test --test ve_fixtures` fails when the committed file is stale;
//! `WYLLS_VE_WRITE=1 cargo test --test ve_fixtures` rewrites it.

mod common;

use std::collections::BTreeMap;
use std::fmt::Write as _;

use common::*;
use permutation_rules::frontier::effects as k;
use permutation_rules::frontier::holding::{Effect, Holding, Tier};
use wylls_ext_kernel::examples::{self, watch_vow, FULFIL, PLEDGE};
use wylls_ext_kernel::exec::Key;
use wylls_ext_kernel::grant::Grant;
use wylls_ext_kernel::host::Host;
use wylls_ext_kernel::manifest::{Manifest, ManifestId, Op, MAGIC};
use wylls_ext_kernel::receipt::{Call, Receipt};
use wylls_ext_kernel::registry::Status;

const OUT: &str =
    "../../../frontier-node/crates/verify/tests/fixtures/ext-effects/ext-kernel-histories.json";

fn hex(b: &[u8]) -> String {
    b.iter().fold(String::new(), |mut s, x| {
        let _ = write!(s, "{x:02x}");
        s
    })
}

fn nums(v: &[i64]) -> String {
    let s: Vec<String> = v.iter().map(|x| x.to_string()).collect();
    format!("[{}]", s.join(","))
}

fn slice_only(mut m: Manifest) -> Manifest {
    for e in &mut m.entries {
        e.ops.retain(|op| !matches!(op, Op::Emit(_)));
    }
    m.validate().unwrap();
    m
}

fn body_bytes(m: &Manifest) -> Vec<u8> {
    let all = m.encode();
    assert_eq!(all[..4], MAGIC);
    let header = 4 + 1 + 1 + 2 + 32 + 32 + 1 + m.name.len();
    all[header..].to_vec()
}

fn holding_json(h: &Holding) -> String {
    let tier = match h.tier {
        Tier::Hamlet => 0,
        Tier::Town => 1,
        Tier::City => 2,
        Tier::Stronghold => 3,
    };
    let stores: Vec<String> = h
        .stores
        .iter()
        .map(|s| {
            format!(
                "{{\"value\":{},\"rate\":{},\"cap\":{},\"t0\":{},\"frac\":{}}}",
                s.value, s.rate, s.cap, s.t0, s.frac
            )
        })
        .collect();
    let queue: Vec<String> = h
        .queue
        .iter()
        .map(|q| match q {
            None => "null".into(),
            Some(q) => {
                let (e, r, d) = match q.effect {
                    Effect::Production { resource, delta } => ("production", resource as u8, delta),
                    Effect::Upkeep { resource, delta } => ("upkeep", resource as u8, delta),
                    Effect::TierUp => ("tier_up", 0, 0),
                    Effect::Walls { delta } => ("walls", 0, delta as i64),
                };
                format!(
                    "{{\"done_at\":{},\"effect\":\"{e}\",\"resource\":{r},\"delta\":{d}}}",
                    q.done_at
                )
            }
        })
        .collect();
    format!(
        "{{\"tier\":{tier},\"order\":{},\"founded_ts\":{},\"founded_day\":{},\"last_owner_action\":{},\"stores\":[{}],\"production\":{},\"upkeep\":{},\"queue\":[{}],\"walls\":{},\"walls_committed_before\":{},\"food_shortfall\":{},\"lent_workshops\":{}}}",
        h.order,
        h.founded_ts,
        h.founded_day,
        h.last_owner_action,
        stores.join(","),
        nums(&h.production),
        nums(&h.upkeep),
        queue.join(","),
        h.walls,
        h.walls_committed_before,
        h.food_shortfall,
        h.lent_workshops
    )
}

fn inst_json(i: &k::Instance) -> String {
    format!(
        "{{\"seq\":{},\"fields\":{},\"escrow\":{},\"head\":\"{}\"}}",
        i.seq,
        nums(&i.fields),
        nums(&i.escrow),
        hex(&i.head)
    )
}

fn grant_json(g: &Grant) -> String {
    format!(
        "{{\"entries\":{},\"per_call\":{},\"budget\":{},\"calls_left\":{},\"expires_ts\":{},\"revoked\":{}}}",
        g.entries,
        nums(&g.per_call),
        nums(&g.budget),
        g.calls_left,
        g.expires_ts,
        g.revoked
    )
}

/// One accepted call as the host recorded it.
struct Rec {
    receipt: Receipt,
    holding_before: Holding,
    holding_after: Holding,
    /// The instance the host wrote after the call.
    inst_after: wylls_ext_kernel::exec::Instance,
    log_index: usize,
}

/// A host plus what a verifier would archive of it.
struct World {
    host: Host,
    recs: Vec<Rec>,
}

impl World {
    fn new() -> World {
        World {
            host: world(),
            recs: Vec::new(),
        }
    }
    fn publish(&mut self, m: &Manifest, t: i64) -> ManifestId {
        self.host
            .registry
            .publish(&m.author, &m.encode(), None, t)
            .unwrap()
    }
    fn call(&mut self, c: Call) {
        let hb = self.host.holdings[&c.holding].holding.clone();
        let r = self.host.call(&c).unwrap();
        self.recs.push(Rec {
            receipt: r,
            holding_before: hb,
            holding_after: self.host.holdings[&c.holding].holding.clone(),
            inst_after: self.host.instances[&(c.manifest_id, c.citizen)].clone(),
            log_index: self.host.log.len() - 1,
        });
    }
    fn refused(&mut self, c: Call) {
        assert!(self.host.call(&c).is_err());
    }

    /// The VE evidence of everything so far, as JSON.
    fn evidence(&self) -> String {
        let core = |c: &wylls_ext_kernel::manifest::CoreVersion| {
            format!(
                "{{\"program_version\":{},\"ruleset_hash\":\"{}\"}}",
                c.program_version,
                hex(&c.ruleset_hash)
            )
        };
        let mut kid: BTreeMap<ManifestId, k::BodyId> = BTreeMap::new();
        let mut regs = Vec::new();
        for (mid, r) in &self.host.registry.entries {
            let body = body_bytes(&r.manifest);
            let id = k::id_of(&body);
            kid.insert(*mid, id);
            let hist: Vec<String> = r
                .history
                .iter()
                .map(|(t, s)| {
                    let s = match s {
                        Status::Active => "active",
                        Status::Paused => "paused",
                        Status::Revoked => "revoked",
                    };
                    format!("[{t},\"{s}\"]")
                })
                .collect();
            regs.push(format!(
                "{{\"id\":\"{}\",\"effect_set\":{},\"core\":{},\"body\":\"{}\",\"history\":[{}]}}",
                hex(&id),
                r.manifest.effect_set,
                core(&r.manifest.core),
                hex(&body),
                hist.join(",")
            ));
        }
        // One chain per (manifest, citizen), in the order of first use.
        let mut order: Vec<(ManifestId, Key)> = Vec::new();
        for r in &self.recs {
            let key = (r.receipt.manifest_id, r.receipt.citizen);
            if !order.contains(&key) {
                order.push(key);
            }
        }
        let mut chains = Vec::new();
        for (mid, citizen) in order {
            let id = kid[&mid];
            let m = &self.host.registry.entries[&mid].manifest;
            let mine: Vec<&Rec> = self
                .recs
                .iter()
                .filter(|r| r.receipt.manifest_id == mid && r.receipt.citizen == citizen)
                .collect();
            let mut inst = k::Instance {
                seq: 0,
                fields: m.fields.iter().map(|f| f.init).collect(),
                escrow: [0; 8],
                head: k::NO_STEP,
            };
            let mut segs: Vec<String> = Vec::new();
            let mut cur: Option<(String, Vec<String>)> = None;
            let mut last_after: Option<&Holding> = None;
            for r in &mine {
                if last_after != Some(&r.holding_before) {
                    // The Holding moved outside this chain: a new segment.
                    if let Some((start, steps)) = cur.take() {
                        segs.push(format!(
                            "{{\"start\":{start},\"steps\":[{}],\"end\":{{\"instance\":{},\"holding\":{}}}}}",
                            steps.join(","),
                            inst_json(&inst),
                            holding_json(last_after.unwrap())
                        ));
                    }
                    cur = Some((
                        format!(
                            "{{\"instance\":{},\"holding\":{}}}",
                            inst_json(&inst),
                            holding_json(&r.holding_before)
                        ),
                        Vec::new(),
                    ));
                }
                let rc = &r.receipt;
                // What the host wrote after this call (seq, fields, escrow
                // are the prototype's records; the kernel head is chained
                // here).
                let mut after = inst.clone();
                after.seq = r.inst_after.seq;
                after.fields = r.inst_after.fields.clone();
                after.escrow = r.inst_after.escrow;
                let step = k::Step {
                    prev: inst.head,
                    entry: rc.entry,
                    args: rc.args.clone(),
                    now_ts: rc.now_ts,
                    seq: rc.seq,
                    holding_delta: rc.holding_delta,
                    escrow_delta: rc.escrow_delta,
                    post_state: after.content_hash(&id),
                };
                after.head = step.hash();
                cur.as_mut().unwrap().1.push(format!(
                    "{{\"prev\":\"{}\",\"entry\":{},\"args\":{},\"now_ts\":{},\"seq\":{},\"holding_delta\":{},\"escrow_delta\":{},\"post_state\":\"{}\"}}",
                    hex(&step.prev),
                    step.entry,
                    nums(&step.args),
                    step.now_ts,
                    step.seq,
                    nums(&step.holding_delta),
                    nums(&step.escrow_delta),
                    hex(&step.post_state)
                ));
                inst = after;
                last_after = Some(&r.holding_after);
            }
            // The last segment ends in the host's final state.
            let fin = &self.host.instances[&(mid, citizen)];
            assert_eq!(
                (fin.seq, &fin.fields, fin.escrow),
                (inst.seq, &inst.fields, inst.escrow)
            );
            let (start, steps) = cur.unwrap();
            segs.push(format!(
                "{{\"start\":{start},\"steps\":[{}],\"end\":{{\"instance\":{},\"holding\":{}}}}}",
                steps.join(","),
                inst_json(&inst),
                holding_json(last_after.unwrap())
            ));
            // Grants: none before the world; each update applies before the
            // chain's step that came after it in the log.
            let updates: Vec<String> = self
                .host
                .grant_log
                .iter()
                .filter(|(_, g)| g.citizen == citizen && g.manifest_id == mid)
                .map(|(at, g)| {
                    let i = mine.iter().filter(|r| r.log_index < *at).count();
                    format!("[{i},{}]", grant_json(g))
                })
                .collect();
            let after = self
                .host
                .grants
                .get(&(citizen, mid))
                .map_or("null".into(), grant_json);
            chains.push(format!(
                "{{\"id\":\"{}\",\"owner\":\"{}\",\"grants\":{{\"before\":null,\"updates\":[{}],\"after\":{after}}},\"segments\":[{}]}}",
                hex(&id),
                hex(&citizen),
                updates.join(","),
                segs.join(",")
            ));
        }
        format!(
            "{{\"core\":{},\"registrations\":[{}],\"chains\":[{}]}}",
            core(&self.host.core),
            regs.join(","),
            chains.join(",")
        )
    }
}

fn case(name: &str, expect: &str, codes: &[&str], w: &World) -> String {
    let codes: Vec<String> = codes.iter().map(|c| format!("\"{c}\"")).collect();
    format!(
        "{{\"name\":\"{name}\",\"expect\":\"{expect}\",\"codes\":[{}],\"evidence\":{}}}",
        codes.join(","),
        w.evidence()
    )
}

/// B and C keep watch vows (slice ops only); B renews; C's grant is raised
/// mid-history.
fn honest_two_users() -> World {
    let mut w = World::new();
    let t = T0 + 10 * BELL;
    let m = slice_only(watch_vow(AUTHOR_A));
    let id = w.publish(&m, t);
    w.host
        .set_grant(&B_WALLET, grant(B_CITIZEN, id, 10_000, 30_000))
        .unwrap();
    w.host
        .set_grant(&C_WALLET, grant(C_CITIZEN, id, 5_000, 5_000))
        .unwrap();
    w.call(call(id, PLEDGE, &[10_000, 6], 0, t));
    let mut c0 = call(id, PLEDGE, &[5_000, 2], 0, t + BELL);
    c0.citizen = C_CITIZEN;
    c0.holding = C_HOLDING;
    c0.signer = C_WALLET;
    w.call(c0.clone());
    w.call(call(id, FULFIL, &[], 1, t + 6 * BELL));
    w.call(call(id, PLEDGE, &[8_000, 3], 2, t + 7 * BELL));
    let mut c1 = c0.clone();
    c1.entry = FULFIL;
    c1.args = vec![];
    c1.seq = 1;
    c1.now_ts = t + 4 * BELL;
    w.call(c1.clone());
    // C raises the grant and pledges again.
    w.host
        .set_grant(&C_WALLET, grant(C_CITIZEN, id, 12_000, 12_000))
        .unwrap();
    let mut c2 = c0;
    c2.seq = 2;
    c2.args = vec![12_000, 1];
    c2.now_ts = t + 8 * BELL;
    w.call(c2);
    w.call(call(id, FULFIL, &[], 3, t + 10 * BELL));
    w
}

/// The operator pauses the vow while B's wood is locked; calls are refused
/// then; it is resumed and B fulfils.
fn paused_window() -> World {
    let mut w = World::new();
    let t = T0 + 10 * BELL;
    let m = slice_only(watch_vow(AUTHOR_A));
    let id = w.publish(&m, t);
    w.host
        .set_grant(&B_WALLET, grant(B_CITIZEN, id, 10_000, 30_000))
        .unwrap();
    w.call(call(id, PLEDGE, &[10_000, 2], 0, t));
    w.host
        .registry
        .set_status(&OPERATOR, &id, Status::Paused, t + BELL)
        .unwrap();
    w.refused(call(id, FULFIL, &[], 1, t + 3 * BELL));
    w.host
        .registry
        .set_status(&OPERATOR, &id, Status::Active, t + 5 * BELL)
        .unwrap();
    w.call(call(id, FULFIL, &[], 1, t + 5 * BELL));
    w
}

/// B keeps two vows (versions 1 and 2) on one Holding, interleaved: each
/// chain's Holding moves between its calls, so the chains have segments.
fn two_manifests_one_holding() -> World {
    let mut w = World::new();
    let t = T0 + 10 * BELL;
    let m1 = slice_only(watch_vow(AUTHOR_A));
    let m2 = slice_only(examples::watch_vow_v2(AUTHOR_A));
    let a = w.publish(&m1, t);
    let b = w.publish(&m2, t);
    w.host
        .set_grant(&B_WALLET, grant(B_CITIZEN, a, 10_000, 30_000))
        .unwrap();
    w.host
        .set_grant(&B_WALLET, grant(B_CITIZEN, b, 10_000, 30_000))
        .unwrap();
    w.call(call(a, PLEDGE, &[6_000, 2], 0, t));
    w.call(call(b, PLEDGE, &[4_000, 1], 0, t + 60));
    w.call(call(a, FULFIL, &[], 1, t + 2 * BELL));
    w.call(call(b, FULFIL, &[], 1, t + 2 * BELL + 1));
    w.call(call(b, PLEDGE, &[9_000, 0], 2, t + 3 * BELL));
    w.call(call(b, FULFIL, &[], 3, t + 3 * BELL));
    w
}

/// The full watch vow (with its Emit ops): the prototype runs it, but the
/// world-4 v1 vocabulary has no Emit, so VE cannot judge it.
fn emit_vow() -> World {
    let mut w = World::new();
    let t = T0 + 10 * BELL;
    let id = w.publish(&watch_vow(AUTHOR_A), t);
    w.host
        .set_grant(&B_WALLET, grant(B_CITIZEN, id, 10_000, 30_000))
        .unwrap();
    w.call(call(id, PLEDGE, &[10_000, 1], 0, t));
    w.call(call(id, FULFIL, &[], 1, t + BELL));
    w
}

fn all() -> String {
    let cases = [
        case("honest-two-users", "PASS", &[], &honest_two_users()),
        case("paused-window", "PASS", &[], &paused_window()),
        case(
            "two-manifests-one-holding",
            "PASS",
            &[],
            &two_manifests_one_holding(),
        ),
        case(
            "emit-vow",
            "UNVERIFIABLE",
            &["UnknownVocabulary"],
            &emit_vow(),
        ),
    ];
    format!("[\n{}\n]\n", cases.join(",\n"))
}

#[test]
fn ve_fixtures_are_current() {
    let text = all();
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join(OUT);
    if std::env::var("WYLLS_VE_WRITE").as_deref() == Ok("1") {
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, &text).unwrap();
    }
    let have = std::fs::read_to_string(&path).unwrap_or_default();
    assert!(
        have == text,
        "{OUT} is stale: WYLLS_VE_WRITE=1 cargo test --test ve_fixtures"
    );
}

#[test]
fn the_paused_window_history_has_a_refused_call_and_two_windows() {
    let w = paused_window();
    let id = *w.host.registry.entries.keys().next().unwrap();
    assert_eq!(w.host.registry.entries[&id].history.len(), 3);
    assert_eq!(w.recs.len(), 2);
}
