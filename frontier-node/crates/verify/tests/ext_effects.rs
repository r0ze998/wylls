//! ⑪(b) slice 3: the native check VE (`src/ext_effects.rs`).
//!
//! * the ext-kernel host histories (`tests/fixtures/ext-effects/`, written
//!   by `workstreams/11-extensions/ext-kernel/tests/ve_fixtures.rs`) PASS,
//!   and the Emit one is UNVERIFIABLE;
//! * every FAIL class and every UNVERIFIABLE class, from those histories;
//! * the hash format of owner Q-11B2-1 = A, pinned by known answers
//!   (computed independently with Python hashlib);
//! * random bodies and histories straight from `effects::run`: honest ones
//!   PASS, a single edit never PASSes;
//! * all 251 op codes outside the slice: UNVERIFIABLE, never PASS.

#![cfg(feature = "ext-effects")]

use permutation_rules::frontier::effects::{self as k, Body, Instance, Step};
use permutation_rules::frontier::holding::{Holding, Resource, RESOURCES};
use permutation_rules::frontier::travel::BELL_SECS;
use verify_core::ext_effects::{
    evidence_from_json, history_well_formed, judge, judge_json, Chain, CorePin, Evidence, Grant,
    Grants, Registration, Segment, Status, Verdict,
};

const FIXTURES: &str = include_str!("fixtures/ext-effects/ext-kernel-histories.json");
const T0: i64 = 1_800_000_000;
const W: usize = Resource::Wood as usize;

fn cases() -> Vec<(String, String, Vec<String>, Evidence)> {
    let v: serde_json::Value = serde_json::from_str(FIXTURES).unwrap();
    v.as_array()
        .unwrap()
        .iter()
        .map(|c| {
            (
                c["name"].as_str().unwrap().to_string(),
                c["expect"].as_str().unwrap().to_string(),
                c["codes"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .map(|x| x.as_str().unwrap().to_string())
                    .collect(),
                evidence_from_json(&c["evidence"]).unwrap(),
            )
        })
        .collect()
}

fn case(name: &str) -> Evidence {
    cases().into_iter().find(|c| c.0 == name).unwrap().3
}

fn honest() -> Evidence {
    case("honest-two-users")
}

#[track_caller]
fn fails(ev: &Evidence, code: &str) {
    let r = judge(ev);
    assert_eq!(r.verdict, Verdict::Fail, "{code}: {:?}", r.findings);
    assert!(r.has(Verdict::Fail, code), "{code}: {:?}", r.findings);
}

#[track_caller]
fn unverifiable(ev: &Evidence, code: &str) {
    let r = judge(ev);
    assert_eq!(r.verdict, Verdict::Unverifiable, "{code}: {:?}", r.findings);
    assert!(
        r.has(Verdict::Unverifiable, code),
        "{code}: {:?}",
        r.findings
    );
}

// ------------------------------------------------------------ fixtures

#[test]
fn the_ext_kernel_histories_get_their_verdicts() {
    let all = cases();
    assert_eq!(all.len(), 4);
    for (name, expect, codes, ev) in all {
        let r = judge(&ev);
        let want = match expect.as_str() {
            "PASS" => Verdict::Pass,
            "FAIL" => Verdict::Fail,
            _ => Verdict::Unverifiable,
        };
        assert_eq!(r.verdict, want, "{name}: {:?}", r.findings);
        let got: Vec<&str> = r.codes();
        assert_eq!(got, codes, "{name}");
        if want == Verdict::Pass {
            let steps: usize = ev
                .chains
                .iter()
                .flat_map(|c| &c.segments)
                .map(|s| s.steps.len())
                .sum();
            assert!(steps > 0 && r.steps_replayed == steps, "{name}");
        }
    }
    // The shapes the fixtures are meant to have.
    let h = honest();
    assert_eq!(h.chains.len(), 2);
    assert!(h.chains[1].grants.as_ref().unwrap().updates.len() == 2);
    let p = case("paused-window");
    assert_eq!(p.registrations[0].history.as_ref().unwrap().len(), 3);
    let two = case("two-manifests-one-holding");
    assert!(two.chains.iter().all(|c| c.segments.len() >= 2));
}

// ------------------------------------------------------------ Q-11B2-1 = A

#[test]
fn the_hash_format_is_q_11b2_1_a() {
    let id = [0x11; 32];
    let mut escrow = [0; RESOURCES];
    escrow[0] = 1_000;
    let inst = Instance {
        seq: 2,
        fields: vec![5, -1],
        escrow,
        head: [0x22; 32],
    };
    // Python hashlib, independently.
    let content = "2da03deb2a43d8e3fd96ca917dbad888e817467160ea5aee799f91209b8bee7b";
    let state = "c63b84686694450db47d4d38bdf818750de239ea0383fee39ae5a1a4c716186e";
    let state_no_head = "a2f101a07c631a524fee5d5ef15120d95bc5959a23a52c81be516d170103ed5d";
    assert_eq!(hex::encode(inst.content_hash(&id)), content);
    assert_eq!(hex::encode(inst.state_hash(&id)), state);
    let mut fresh_head = inst.clone();
    fresh_head.head = k::NO_STEP;
    // post_state (content_hash) leaves the head out; state_hash covers it.
    assert_eq!(hex::encode(fresh_head.content_hash(&id)), content);
    assert_eq!(hex::encode(fresh_head.state_hash(&id)), state_no_head);

    // In VE: every recorded post_state is the content hash, and a final
    // state that differs only in its head is FAIL.
    let ev = honest();
    for c in &ev.chains {
        let seg = c.segments.last().unwrap();
        let end = &seg.end.as_ref().unwrap().0;
        assert_eq!(
            seg.steps.last().unwrap().post_state,
            end.content_hash(&c.id)
        );
        assert_eq!(end.head, seg.steps.last().unwrap().hash());
    }
    let mut e = ev.clone();
    e.chains[0].segments[0].end.as_mut().unwrap().0.head[0] ^= 1;
    fails(&e, "FinalStateMismatch");
    // A record that named the head-covering hash as post_state is not the
    // format: StepMismatch.
    let mut e = ev.clone();
    let c = &mut e.chains[0];
    let s0 = &mut c.segments[0];
    let mut after = s0.end.as_ref().unwrap().0.clone();
    if s0.steps.len() == 1 {
        s0.steps[0].post_state = after.state_hash(&c.id);
    } else {
        after.head = k::NO_STEP;
        s0.steps[0].post_state = after.state_hash(&c.id);
    }
    fails(&e, "StepMismatch");
}

// ------------------------------------------------------------ FAIL classes

fn step1(e: &mut Evidence) -> &mut Step {
    &mut e.chains[0].segments[0].steps[1]
}

fn grants0(e: &mut Evidence) -> &mut Grants {
    e.chains[0].grants.as_mut().unwrap()
}

#[test]
fn every_fail_class() {
    let ev = honest();
    assert_eq!(judge(&ev).verdict, Verdict::Pass);

    // Hash mismatch: the bytes are not the id's.
    let mut e = ev.clone();
    e.registrations[0].body.as_mut().unwrap()[3] ^= 0x40;
    fails(&e, "BodyHashMismatch");
    // Bytes that hash to the id but are no body.
    let mut e = ev.clone();
    let junk = vec![9u8; 40];
    let id = k::id_of(&junk);
    e.registrations[0].id = id;
    e.registrations[0].body = Some(junk);
    for c in &mut e.chains {
        c.id = id;
    }
    fails(&e, "BodyInvalid");
    // Seq replay.
    let mut e = ev.clone();
    step1(&mut e).seq = 0;
    fails(&e, "SeqReplay");
    // The rules refuse (an argument out of its declared range).
    let mut e = ev.clone();
    e.chains[0].segments[0].steps[0].args[0] = 50_000;
    fails(&e, "RulesRefuse");
    // Deltas: a Holding delta, an escrow delta, a time, a post state, a prev.
    for (what, f) in [
        (
            "holding_delta",
            (|s: &mut Step| s.holding_delta[W] -= 1) as fn(&mut Step),
        ),
        ("escrow_delta", |s| s.escrow_delta[W] += 1),
        ("now_ts", |s| s.now_ts += 1),
        ("post_state", |s| s.post_state[5] ^= 1),
        ("prev", |s| s.prev[0] ^= 1),
    ] {
        let mut e = ev.clone();
        f(step1(&mut e));
        let r = judge(&e);
        assert_eq!(r.verdict, Verdict::Fail, "{what}: {:?}", r.findings);
        assert!(
            r.has(Verdict::Fail, "StepMismatch"),
            "{what}: {:?}",
            r.findings
        );
    }
    // Final state: escrow, a field, the Holding.
    let mut e = ev.clone();
    e.chains[0]
        .segments
        .last_mut()
        .unwrap()
        .end
        .as_mut()
        .unwrap()
        .0
        .escrow[W] += 1;
    fails(&e, "FinalStateMismatch");
    let mut e = ev.clone();
    e.chains[1]
        .segments
        .last_mut()
        .unwrap()
        .end
        .as_mut()
        .unwrap()
        .0
        .fields[2] += 1;
    fails(&e, "FinalStateMismatch");
    let mut e = ev.clone();
    e.chains[0]
        .segments
        .last_mut()
        .unwrap()
        .end
        .as_mut()
        .unwrap()
        .1
        .stores[W]
        .value += 1;
    fails(&e, "FinalStateMismatch");
    // A dropped last step, the final state kept.
    let mut e = ev.clone();
    e.chains[0].segments.last_mut().unwrap().steps.pop();
    fails(&e, "FinalStateMismatch");
    // A forged fresh start (escrow from nowhere, or a head before step 0).
    let mut e = ev.clone();
    e.chains[0].segments[0].start.0.fields[1] = 7;
    fails(&e, "ForgedFreshStart");
    let mut e = ev.clone();
    e.chains[0].segments[0].start.0.head[0] = 1;
    fails(&e, "ForgedFreshStart");

    // Registry: a call before the registration, inside a pause, after a
    // revocation.
    let t1 = ev.chains[0].segments[0].steps[1].now_ts;
    let t0 = ev.registrations[0].history.as_ref().unwrap()[0].0;
    let mut e = ev.clone();
    e.registrations[0].history = Some(vec![(t1 + 1, Status::Active)]);
    fails(&e, "NotRegisteredAtTime");
    let mut e = ev.clone();
    e.registrations[0].history = Some(vec![
        (t0, Status::Active),
        (t1, Status::Paused),
        (t1 + 1, Status::Active),
    ]);
    fails(&e, "CalledWhileStopped");
    let mut e = ev.clone();
    e.registrations[0].history = Some(vec![(t0, Status::Active), (t1 - 1, Status::Revoked)]);
    fails(&e, "CalledWhileStopped");
    // Core version: the manifest names another one.
    let mut e = ev.clone();
    e.registrations[0].core.as_mut().unwrap().program_version ^= 0x4000;
    fails(&e, "CoreVersion");

    // Grants.
    let mut e = ev.clone();
    grants0(&mut e).updates.clear();
    fails(&e, "NoGrant");
    for (code, f) in [
        (
            "GrantRevoked",
            (|x: &mut Grant| x.revoked = true) as fn(&mut Grant),
        ),
        ("GrantExpired", |x| x.expires_ts = T0),
        ("GrantEntry", |x| x.entries = 0b01),
        ("GrantCalls", |x| x.calls_left = 1),
        ("GrantCap", |x| x.per_call[W] = 9_000),
        ("GrantCap", |x| x.budget[W] = 17_000),
    ] {
        let mut e = ev.clone();
        f(&mut grants0(&mut e).updates[0].1);
        fails(&e, code);
    }
    // The grant's final state: budget and calls are the replay's.
    let mut e = ev.clone();
    grants0(&mut e).after.as_mut().unwrap().budget[W] += 1;
    fails(&e, "GrantStateMismatch");
    let mut e = ev.clone();
    grants0(&mut e).after.as_mut().unwrap().calls_left += 1;
    fails(&e, "GrantStateMismatch");
    // verify-pr372: the expiry is exclusive (ext-kernel `authorize`): a call
    // at `expires_ts` is refused, one a second before it is not.
    let last_t = ev.chains[0]
        .segments
        .iter()
        .flat_map(|s| &s.steps)
        .map(|s| s.now_ts)
        .max()
        .unwrap();
    for (exp, pass) in [(last_t, false), (last_t + 1, true)] {
        let mut e = ev.clone();
        let g = grants0(&mut e);
        for u in &mut g.updates {
            u.1.expires_ts = exp;
        }
        g.after.as_mut().unwrap().expires_ts = exp;
        if pass {
            assert_eq!(judge(&e).verdict, Verdict::Pass, "{:?}", judge(&e).findings);
        } else {
            fails(&e, "GrantExpired");
        }
    }

    // Time going back between segments of one chain.
    let mut e = case("two-manifests-one-holding");
    let c = &mut e.chains[1];
    let last = c.segments.len() - 1;
    let t = c.segments[0].steps[0].now_ts;
    for s in &mut c.segments[last].steps {
        s.now_ts = t - 1;
    }
    fails(&e, "TimeReversed");
}

#[test]
fn an_instance_that_changed_between_segments_is_fail() {
    let ev = case("two-manifests-one-holding");
    assert_eq!(judge(&ev).verdict, Verdict::Pass);
    let c = ev
        .chains
        .iter()
        .position(|c| c.segments.len() >= 2)
        .unwrap();
    // The second segment starts from another instance than the first ended
    // in: escrow, a field, the seq, the head.
    for f in [
        (|i: &mut Instance| i.escrow[W] += 1) as fn(&mut Instance),
        |i| i.fields[0] += 1,
        |i| i.head[3] ^= 1,
    ] {
        let mut e = ev.clone();
        f(&mut e.chains[c].segments[1].start.0);
        fails(&e, "InstanceGap");
    }
    // The Holding between segments may change (core actions, V7's): only
    // the steps' deltas must still be the rules'.
    let mut e = ev.clone();
    for s in &mut e.chains[c].segments[1..] {
        s.start.1.stores[W].value += 1_000;
        s.end.as_mut().unwrap().1.stores[W].value += 1_000;
    }
    assert_eq!(judge(&e).verdict, Verdict::Pass, "{:?}", judge(&e).findings);
    // ... but a Holding too poor for a recorded Lock is a refusal.
    let mut e = ev.clone();
    for s in &mut e.chains[c].segments {
        let t = s.start.1.stores[0].t0;
        s.start.1 = Holding::found(t, 1, 1);
    }
    fails(&e, "RulesRefuse");
}

// ------------------------------------------------------------ UNVERIFIABLE

#[test]
fn every_unverifiable_class_and_never_pass_on_unknown() {
    let ev = honest();
    let mut e = ev.clone();
    e.registrations.clear();
    unverifiable(&e, "MissingRegistration");
    let mut e = ev.clone();
    e.registrations[0].effect_set = 2;
    unverifiable(&e, "UnknownEffectSet");
    let mut e = ev.clone();
    e.registrations[0].body = None;
    unverifiable(&e, "NoBody");
    let mut e = ev.clone();
    e.chains[0].segments.last_mut().unwrap().end = None;
    unverifiable(&e, "NoFinalState");
    let mut e = ev.clone();
    e.core = None;
    unverifiable(&e, "MissingCoreVersion");
    let mut e = ev.clone();
    e.registrations[0].core = None;
    unverifiable(&e, "MissingCoreVersion");
    let mut e = ev.clone();
    e.registrations[0].history = None;
    unverifiable(&e, "MissingRegistryHistory");
    let mut e = ev.clone();
    e.chains[0].grants = None;
    unverifiable(&e, "MissingGrants");
    let mut e = ev.clone();
    e.chains[0].grants.as_mut().unwrap().after = None;
    unverifiable(&e, "MissingGrantFinal");
    let mut e = ev.clone();
    let c = e.chains[0].clone();
    e.chains.push(c);
    unverifiable(&e, "DuplicateChain");
    let mut e = ev.clone();
    let mut r = e.registrations[0].clone();
    r.history = Some(vec![]);
    e.registrations.push(r);
    unverifiable(&e, "AmbiguousRegistration");
    // verify-pr372: a registry history the registry cannot write hides a
    // pause from `status_at`: out of time order, or a status after a final
    // revocation. Each would PASS a call made in the pause.
    let t = ev.chains[0].segments[0].steps[0].now_ts;
    let h0 = ev.registrations[0].history.clone().unwrap();
    for bad in [
        vec![(t - 1, Status::Paused), (h0[0].0 - 10, Status::Active)],
        vec![
            (h0[0].0 - 10, Status::Active),
            (h0[0].0 - 5, Status::Revoked),
            (h0[0].0 - 1, Status::Active),
        ],
    ] {
        let mut e = ev.clone();
        e.registrations[0].history = Some(bad);
        unverifiable(&e, "MalformedRegistryHistory");
    }
    // Same time twice is a history the registry writes (no finding).
    let mut e = ev.clone();
    e.registrations[0].history = Some(vec![(h0[0].0, Status::Paused), (h0[0].0, Status::Active)]);
    assert_eq!(judge(&e).verdict, Verdict::Pass, "{:?}", judge(&e).findings);
    // Grant updates out of step order.
    let mut e = ev.clone();
    let g = e.chains[0].grants.as_mut().unwrap();
    assert!(!g.updates.is_empty());
    let mut u = g.updates[0].clone();
    u.0 = 0;
    g.updates.insert(0, (g.updates[0].0 + 1, u.1.clone()));
    let r = judge(&e);
    assert_ne!(r.verdict, Verdict::Pass, "{:?}", r.findings);
    assert!(
        r.has(Verdict::Unverifiable, "MalformedGrantUpdates"),
        "{:?}",
        r.findings
    );
    // An unreadable archive.
    for bad in [
        "",
        "{",
        "[]",
        &FIXTURES[..FIXTURES.len() / 2],
        r#"{"registrations":[],"chains":[{"id":"zz"}]}"#,
        r#"{"registrations":[{"id":"00","effect_set":1}],"chains":[]}"#,
    ] {
        let r = judge_json(bad);
        assert_eq!(r.verdict, Verdict::Unverifiable);
        assert_eq!(r.codes(), vec!["UnreadableEvidence"]);
    }
    // The honest file itself reads (one case at a time).
    let v: serde_json::Value = serde_json::from_str(FIXTURES).unwrap();
    assert_eq!(
        judge_json(&v[0]["evidence"].to_string()).verdict,
        Verdict::Pass
    );

    // An unknown body hides nothing VE can still see: a call in a pause is
    // FAIL even then.
    let mut e = ev.clone();
    e.registrations[0].effect_set = 7;
    let t = e.chains[0].segments[0].steps[0].now_ts;
    e.registrations[0].history = Some(vec![(t - 1, Status::Paused)]);
    fails(&e, "CalledWhileStopped");
    // verify-pr372: under an unknown body, a seq-0 start that is not fresh
    // (its head names a step) is still FAIL, and a missing final state is
    // still named.
    let mut e = ev.clone();
    e.registrations[0].effect_set = 7;
    e.chains[0].segments[0].start.0.head[0] ^= 1;
    fails(&e, "ForgedFreshStart");
    let mut e = ev.clone();
    e.registrations[0].effect_set = 7;
    e.chains[0].segments.last_mut().unwrap().end = None;
    unverifiable(&e, "NoFinalState");
    // A broken body and a missing grant record: FAIL wins.
    let mut e = ev.clone();
    e.registrations[0].body.as_mut().unwrap()[0] ^= 1;
    e.chains[0].grants = None;
    fails(&e, "BodyHashMismatch");
}

/// The honest one-step chain over a one-op body whose op byte is `op`.
fn chain_with_op(op: u8) -> Evidence {
    let body = Body {
        fields: vec![k::Field {
            min: 0,
            max: 100,
            init: 0,
        }],
        max_instances: 1,
        pay_cap: [0; RESOURCES],
        entries: vec![k::Entry {
            id: 0,
            args: vec![],
            ops: vec![k::Op::Set(0, k::Operand::Const(1))],
        }],
    };
    let mut bytes = body.encode();
    let at = bytes.len() - 11;
    assert_eq!(bytes[at], k::OP_SET);
    bytes[at] = op;
    let (inst, h) = (Instance::fresh(&body), Holding::found(T0, 1, 1));
    let o = k::run(&body, 0, &[], T0 + 5, &inst, &h).unwrap();
    let st = Step::of(k::NO_STEP, 0, &[], T0 + 5, 0, &o, &body.id());
    let id = k::id_of(&bytes);
    // Re-chain under this id (the post state names it).
    let mut step = st;
    let mut end = o.instance.clone();
    step.post_state = end.content_hash(&id);
    end.head = step.hash();
    one_chain(id, bytes, inst, h, vec![step], end, o.holding)
}

fn core() -> CorePin {
    CorePin {
        program_version: 0x4804,
        ruleset_hash: [7; 32],
    }
}

fn open_grant() -> Grant {
    Grant {
        entries: 0xff,
        per_call: [i64::MAX / 4; RESOURCES],
        budget: [i64::MAX / 4; RESOURCES],
        calls_left: u32::MAX,
        expires_ts: i64::MAX,
        revoked: false,
    }
}

fn one_chain(
    id: k::BodyId,
    bytes: Vec<u8>,
    inst: Instance,
    h: Holding,
    steps: Vec<Step>,
    end: Instance,
    end_h: Holding,
) -> Evidence {
    let mut after = open_grant();
    after.calls_left -= steps.len() as u32;
    Evidence {
        core: Some(core()),
        registrations: vec![Registration {
            id,
            effect_set: 1,
            core: Some(core()),
            body: Some(bytes),
            history: Some(vec![(T0, Status::Active)]),
        }],
        chains: vec![Chain {
            id,
            owner: [0xB0; 32],
            segments: vec![Segment {
                start: (inst, h),
                steps,
                end: Some((end, end_h)),
            }],
            grants: Some(Grants {
                before: Some(open_grant()),
                updates: vec![],
                after: Some(after),
            }),
        }],
    }
}

#[test]
fn every_op_code_outside_the_slice_is_unverifiable() {
    assert_eq!(judge(&chain_with_op(k::OP_SET)).verdict, Verdict::Pass);
    let mut n = 0;
    for op in 0u8..=255 {
        if (k::OP_REQUIRE..=k::OP_RELEASE).contains(&op) {
            continue;
        }
        let r = judge(&chain_with_op(op));
        assert_eq!(
            r.verdict,
            Verdict::Unverifiable,
            "op {op:#x}: {:?}",
            r.findings
        );
        assert!(
            r.has(Verdict::Unverifiable, "UnknownVocabulary"),
            "op {op:#x}"
        );
        n += 1;
    }
    assert_eq!(n, 251);
}

// ------------------------------------------------------------ random

struct Rng(u64);
impl Rng {
    // splitmix64
    fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        z ^ (z >> 31)
    }
    fn below(&mut self, n: u64) -> u64 {
        self.next() % n
    }
    fn range(&mut self, lo: i64, hi: i64) -> i64 {
        lo + (self.next() % ((hi - lo + 1) as u64)) as i64
    }
}

const RES: [u8; 3] = [Resource::Wood as u8, 1, 2];

fn operand(r: &mut Rng, nargs: usize, nfields: usize) -> k::Operand {
    loop {
        match r.below(5) {
            0 => return k::Operand::Const(r.range(0, 6_000)),
            1 if nargs > 0 => return k::Operand::Arg(r.below(nargs as u64) as u8),
            2 if nfields > 0 => return k::Operand::Field(r.below(nfields as u64) as u8),
            3 => return k::Operand::NowBell,
            4 => return k::Operand::Escrow(RES[r.below(3) as usize]),
            _ => {}
        }
    }
}

fn random_body(r: &mut Rng) -> Body {
    let nfields = r.range(0, 3) as usize;
    let mut pay_cap = [0; RESOURCES];
    for x in RES {
        pay_cap[x as usize] = r.range(0, 12_000);
    }
    let entries = (0..r.range(1, 3))
        .map(|id| {
            let nargs = r.range(0, 2) as usize;
            let ops = (0..r.range(1, 6))
                .map(|_| match r.below(if nfields > 0 { 5 } else { 3 }) {
                    0 => k::Op::Require(
                        [k::Cmp::Le, k::Cmp::Ge, k::Cmp::Ne][r.below(3) as usize],
                        operand(r, nargs, nfields),
                        operand(r, nargs, nfields),
                    ),
                    1 => k::Op::Lock(RES[r.below(3) as usize], operand(r, nargs, nfields)),
                    2 => k::Op::Release(RES[r.below(3) as usize], operand(r, nargs, nfields)),
                    3 => k::Op::Set(r.below(nfields as u64) as u8, operand(r, nargs, nfields)),
                    _ => k::Op::Add(r.below(nfields as u64) as u8, operand(r, nargs, nfields)),
                })
                .collect();
            k::Entry {
                id: id as u8,
                args: (0..nargs)
                    .map(|_| k::ArgSpec { min: 0, max: 8_000 })
                    .collect(),
                ops,
            }
        })
        .collect();
    Body {
        fields: (0..nfields)
            .map(|_| k::Field {
                min: -50_000,
                max: i64::MAX / 4,
                init: r.range(0, 10),
            })
            .collect(),
        max_instances: 10,
        pay_cap,
        entries,
    }
}

/// An honest history straight from `effects::run`: accepted calls only,
/// split into segments where the Holding gets a core credit in between.
fn random_history(r: &mut Rng) -> Option<Evidence> {
    let body = random_body(r);
    if body.validate().is_err() {
        return None;
    }
    let bytes = body.encode();
    let id = body.id();
    let mut h = Holding::found(T0, 1, 1);
    for x in RES {
        h.credit(T0, Resource::ALL[x as usize], 30_000).unwrap();
    }
    let mut inst = Instance::fresh(&body);
    let mut t = T0 + 30;
    let mut segments: Vec<Segment> = vec![Segment {
        start: (inst.clone(), h.clone()),
        steps: vec![],
        end: None,
    }];
    let mut total = 0;
    for _ in 0..40 {
        t += r.range(0, 3) * BELL_SECS + r.range(0, 59);
        if total > 0 && r.below(6) == 0 {
            // A core action on the Holding between two calls.
            let last = segments.last_mut().unwrap();
            last.end = Some((inst.clone(), h.clone()));
            h.credit(
                t,
                Resource::ALL[RES[r.below(3) as usize] as usize],
                r.range(1, 4_000),
            )
            .unwrap();
            segments.push(Segment {
                start: (inst.clone(), h.clone()),
                steps: vec![],
                end: None,
            });
        }
        let e = &body.entries[r.below(body.entries.len() as u64) as usize];
        let args: Vec<i64> = e.args.iter().map(|a| r.range(a.min, a.max)).collect();
        if let Ok(o) = k::run(&body, e.id, &args, t, &inst, &h) {
            let st = Step::of(inst.head, e.id, &args, t, inst.seq, &o, &id);
            segments.last_mut().unwrap().steps.push(st);
            inst = o.instance;
            h = o.holding;
            total += 1;
        }
    }
    if total < 2 {
        return None;
    }
    segments.last_mut().unwrap().end = Some((inst.clone(), h.clone()));
    let mut ev = one_chain(
        id,
        bytes,
        Instance::fresh(&body),
        Holding::found(T0, 1, 1),
        vec![],
        inst,
        h,
    );
    ev.chains[0].segments = segments;
    // A grant exactly as tight as the history: every lock fits, none left.
    let mut locked_sum = [0i64; RESOURCES];
    let mut per_call = [0i64; RESOURCES];
    {
        let mut i = Instance::fresh(&body);
        for s in &ev.chains[0].segments {
            let mut hh = s.start.1.clone();
            for st in &s.steps {
                let o = k::run(&body, st.entry, &st.args, st.now_ts, &i, &hh).unwrap();
                for x in 0..RESOURCES {
                    locked_sum[x] += o.locked[x];
                    per_call[x] = per_call[x].max(o.locked[x]);
                }
                i = o.instance;
                hh = o.holding;
            }
        }
    }
    let before = Grant {
        entries: 0b111,
        per_call,
        budget: locked_sum,
        calls_left: total as u32,
        expires_ts: t + 1,
        revoked: false,
    };
    let mut after = before.clone();
    after.budget = [0; RESOURCES];
    after.calls_left = 0;
    ev.chains[0].grants = Some(Grants {
        before: Some(before),
        updates: vec![],
        after: Some(after),
    });
    ev.registrations[0].history = Some(vec![(T0, Status::Active)]);
    Some(ev)
}

/// One random edit of the record (never of a start Holding: that is the
/// core's state, V7's to judge). `None`: the edit changed nothing.
fn mutate(r: &mut Rng, ev: &Evidence) -> Option<(Evidence, &'static str)> {
    let mut e = ev.clone();
    let c = &mut e.chains[0];
    let nseg = c.segments.len();
    let si = r.below(nseg as u64) as usize;
    let what = loop {
        let w = r.below(16);
        let seg = &mut c.segments[si];
        let n = seg.steps.len();
        if n == 0 && w < 9 {
            continue;
        }
        let i = if n > 0 { r.below(n as u64) as usize } else { 0 };
        let d = [-1i64, 1, 1000, -1000][r.below(4) as usize];
        match w {
            0 => seg.steps[i].entry ^= 1 + r.below(3) as u8,
            1 if !seg.steps[i].args.is_empty() => {
                let a = r.below(seg.steps[i].args.len() as u64) as usize;
                seg.steps[i].args[a] += d
            }
            2 => seg.steps[i].now_ts += d,
            3 => seg.steps[i].seq = seg.steps[i].seq.wrapping_add(d as u64),
            4 => seg.steps[i].holding_delta[RES[r.below(3) as usize] as usize] += d,
            5 => seg.steps[i].escrow_delta[RES[r.below(3) as usize] as usize] += d,
            6 => seg.steps[i].post_state[r.below(32) as usize] ^= 1 << r.below(8),
            7 => seg.steps[i].prev[r.below(32) as usize] ^= 1 << r.below(8),
            8 => {
                // Drop a step.
                seg.steps.remove(i);
            }
            9 => {
                let end = &mut seg.end.as_mut().unwrap().0;
                end.head[r.below(32) as usize] ^= 1;
            }
            10 => seg.end.as_mut().unwrap().0.escrow[RES[r.below(3) as usize] as usize] += d,
            11 => seg.end.as_mut().unwrap().1.stores[RES[r.below(3) as usize] as usize].value += d,
            12 if si > 0 => seg.start.0.escrow[RES[r.below(3) as usize] as usize] += d,
            13 => {
                let g = c.grants.as_mut().unwrap();
                g.before.as_mut().unwrap().budget[RES[r.below(3) as usize] as usize] -=
                    1.max(d.abs());
            }
            14 => {
                let g = c.grants.as_mut().unwrap();
                g.after.as_mut().unwrap().calls_left += 1;
            }
            15 if n > 1 => seg.steps.swap(i, (i + 1) % n),
            _ => continue,
        }
        break w;
    };
    let names = [
        "entry",
        "args",
        "now_ts",
        "seq",
        "holding_delta",
        "escrow_delta",
        "post_state",
        "prev",
        "drop",
        "end_head",
        "end_escrow",
        "end_holding",
        "start_escrow",
        "grant_budget",
        "grant_calls",
        "swap",
    ];
    if e == *ev {
        return None;
    }
    Some((e, names[what as usize]))
}

#[test]
fn random_histories_pass_and_no_edit_ever_passes() {
    let mut r = Rng(0x11b3_5eed);
    let (mut honest, mut segs, mut steps, mut edits, mut fail, mut unver) = (0, 0, 0, 0, 0, 0);
    let mut seen = std::collections::BTreeSet::new();
    while honest < 1_500 {
        let Some(ev) = random_history(&mut r) else {
            continue;
        };
        let rep = judge(&ev);
        assert_eq!(rep.verdict, Verdict::Pass, "{:?}", rep.findings);
        honest += 1;
        segs += ev.chains[0].segments.len();
        steps += rep.steps_replayed;
        for _ in 0..12 {
            let Some((e, what)) = mutate(&mut r, &ev) else {
                continue;
            };
            let rep = judge(&e);
            assert_ne!(rep.verdict, Verdict::Pass, "edit {what} passed");
            edits += 1;
            match rep.verdict {
                Verdict::Fail => fail += 1,
                _ => unver += 1,
            }
            for f in &rep.findings {
                seen.insert(f.code);
            }
        }
    }
    println!(
        "random: {honest} honest histories ({segs} segments, {steps} steps) PASS; {edits} edits: {fail} FAIL, {unver} UNVERIFIABLE, 0 PASS; codes {seen:?}"
    );
    assert!(segs > honest, "the histories have segments");
    // The random edits reach the main FAIL classes.
    for code in [
        "SeqReplay",
        "RulesRefuse",
        "StepMismatch",
        "FinalStateMismatch",
        "InstanceGap",
        "GrantStateMismatch",
    ] {
        assert!(seen.contains(code), "{code} never reached: {seen:?}");
    }
    // An edit of a recorded step is never UNVERIFIABLE (the archive is
    // complete): it is FAIL.
    assert_eq!(unver, 0);
}

#[test]
fn a_window_that_starts_mid_history_passes_and_its_start_is_bound() {
    // B's chain from its archived state after two steps (a later window):
    // the first step's `prev` is that state's head.
    let ev = honest();
    let body = Body::decode(ev.registrations[0].body.as_ref().unwrap()).unwrap();
    let seg = &ev.chains[0].segments[0];
    let (mut inst, mut h) = seg.start.clone();
    for s in &seg.steps[..2] {
        let o = k::run(&body, s.entry, &s.args, s.now_ts, &inst, &h).unwrap();
        inst = o.instance;
        h = o.holding;
    }
    assert_ne!(inst.head, k::NO_STEP);
    let mut e = ev.clone();
    let c = &mut e.chains[0];
    c.segments[0].start = (inst.clone(), h);
    c.segments[0].steps.drain(..2);
    // The grant as it stood then: two calls and 10,000 wood used.
    let g = c.grants.as_mut().unwrap();
    let mut then = g.updates[0].1.clone();
    then.calls_left -= 2;
    then.budget[W] -= 10_000;
    g.updates.clear();
    g.before = Some(then);
    let r = judge(&e);
    assert_eq!(r.verdict, Verdict::Pass, "{:?}", r.findings);
    // The start's head is what the window's first step must name.
    let mut x = e.clone();
    x.chains[0].segments[0].start.0.head = k::NO_STEP;
    fails(&x, "StepMismatch");
    // A mid-history start at seq 0 is a forged fresh start.
    let mut x = e.clone();
    x.chains[0].segments[0].start.0.seq = 0;
    fails(&x, "ForgedFreshStart");
}

#[test]
fn the_first_wrong_point_is_the_finding() {
    // A segment whose archived end is wrong is FAIL there; the next
    // segment, which starts from that wrong end, is not judged again (no
    // second finding that follows from the first).
    let ev = case("two-manifests-one-holding");
    let c = ev
        .chains
        .iter()
        .position(|c| c.segments.len() >= 2)
        .unwrap();
    let mut e = ev.clone();
    e.chains[c].segments[0].end.as_mut().unwrap().0.escrow[W] += 1;
    e.chains[c].segments[1].start.0.escrow[W] += 1;
    let r = judge(&e);
    assert_eq!(r.codes(), vec!["FinalStateMismatch"], "{:?}", r.findings);
    let n0 = ev.chains[c].segments[0].steps.len();
    assert_eq!(r.findings[0].step, Some(n0));
    assert_eq!(r.findings[0].chain, Some(c));
    // One edited step: one finding, at that step.
    let mut e = ev.clone();
    e.chains[c].segments[0].steps[0].holding_delta[W] += 1;
    let r = judge(&e);
    assert_eq!(r.codes(), vec!["StepMismatch"], "{:?}", r.findings);
    assert_eq!(r.findings[0].step, Some(0));
}

/// test-gaps-19 (#372, verify-pr372's fix): a malformed registry history or
/// grant log is UNVERIFIABLE, but the steps are still judged against it, so
/// a tampered step under it stays FAIL (FAIL dominates) and its own finding
/// is still named. An early return at the malformed check would turn every
/// such FAIL into UNVERIFIABLE; no other test combines the two.
#[test]
fn a_malformed_history_never_hides_a_tampered_step() {
    let ev = honest();
    let t = ev.chains[0].segments[0].steps[0].now_ts;
    let h0 = ev.registrations[0].history.clone().unwrap();
    let bad_history = |e: &mut Evidence| {
        e.registrations[0].history = Some(vec![
            (t - 1, Status::Paused),
            (h0[0].0 - 10, Status::Active),
        ]);
    };
    let bad_updates = |e: &mut Evidence| {
        // out of step order, past every step, both = the archived final
        // grant: whatever order they apply in (VE applies leftovers after
        // the last step), the replayed grant is the same, so alone it
        // changes no result (the clean control below)
        let g = e.chains[0].grants.as_mut().unwrap();
        let a = g.after.clone().unwrap();
        g.updates.push((1_000_001, a.clone()));
        g.updates.push((1_000_000, a));
    };
    for (what, malformed, code) in [
        (
            "registry history",
            &bad_history as &dyn Fn(&mut Evidence),
            "MalformedRegistryHistory",
        ),
        ("grant updates", &bad_updates, "MalformedGrantUpdates"),
    ] {
        // the control: malformed alone is UNVERIFIABLE with its code
        let mut e = ev.clone();
        malformed(&mut e);
        let r = judge(&e);
        assert_eq!(r.verdict, Verdict::Unverifiable, "{what}: {:?}", r.findings);
        assert!(
            r.has(Verdict::Unverifiable, code),
            "{what}: {:?}",
            r.findings
        );
        // + a tampered step: FAIL, both findings named
        for (tamper, fail) in [
            ((|s: &mut Step| s.seq = 0) as fn(&mut Step), "SeqReplay"),
            (|s| s.holding_delta[W] -= 1, "StepMismatch"),
            (|s| s.post_state[3] ^= 1, "StepMismatch"),
        ] {
            let mut e = ev.clone();
            malformed(&mut e);
            tamper(step1(&mut e));
            let r = judge(&e);
            assert_eq!(
                r.verdict,
                Verdict::Fail,
                "{what} + {fail}: {:?}",
                r.findings
            );
            assert!(
                r.has(Verdict::Fail, fail),
                "{what} + {fail}: {:?}",
                r.findings
            );
            assert!(
                r.has(Verdict::Unverifiable, code),
                "{what} + {fail}: {:?}",
                r.findings
            );
        }
    }
}

/// test-gaps-19: `history_well_formed` = what ext-kernel's
/// `Registry::set_status` can write (times never go back, the same time
/// twice is fine, nothing after `Revoked`, which may end a history).
#[test]
fn history_well_formed_is_the_registry_rule() {
    use Status::*;
    let ok: &[&[(i64, Status)]] = &[
        &[],
        &[(5, Active)],
        &[(5, Revoked)],
        &[(5, Active), (5, Paused), (6, Active), (9, Revoked)],
        &[(1, Paused), (1, Paused)],
    ];
    for h in ok {
        assert!(history_well_formed(h), "{h:?}");
    }
    let bad: &[&[(i64, Status)]] = &[
        &[(6, Active), (5, Paused)],
        &[(5, Revoked), (6, Active)],
        &[(5, Revoked), (5, Revoked)],
        &[(5, Revoked), (6, Paused)],
        &[(1, Active), (3, Paused), (2, Active)],
    ];
    for h in bad {
        assert!(!history_well_formed(h), "{h:?}");
    }
}
