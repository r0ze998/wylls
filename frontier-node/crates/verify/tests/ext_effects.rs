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
    evidence_from_json, history_well_formed, judge, judge_json, Call, Chain, Citizen, CorePin,
    Evidence, Grant, Grants, HoldingRef, Keys, Registration, Segment, Status, Verdict,
    RECEIPT_VERSION,
};

const FIXTURES: &str = include_str!("fixtures/ext-effects/ext-kernel-histories.json");
const T0: i64 = 1_800_000_000;
const W: usize = Resource::Wood as usize;
const OWNER: [u8; 32] = [0xB0; 32];
const HOLDING_KEY: [u8; 32] = [0xB3; 32];

/// The wallet of a test owner (its first byte + 1, as ext-kernel's tests).
fn wallet_of(owner: &[u8; 32]) -> [u8; 32] {
    let mut w = *owner;
    w[0] = w[0].wrapping_add(1);
    w
}

fn seg(start: (Instance, Holding), steps: Vec<Step>, end: Option<(Instance, Holding)>) -> Segment {
    Segment {
        start,
        steps,
        end,
        start_closed: false,
        end_closed: false,
        holding: None,
        calls: None,
    }
}

/// The call record an honest core writes for `st` (signed by the wallet).
fn call_for(owner: [u8; 32], st: &Step) -> Call {
    Call {
        receipt_version: RECEIPT_VERSION,
        effect_set: 1,
        citizen: owner,
        holding: HOLDING_KEY,
        signer: wallet_of(&owner),
        entry: st.entry,
        args: st.args.clone(),
        seq: st.seq,
        now_ts: st.now_ts,
        burned: [0; RESOURCES],
        events: vec![],
    }
}

/// Adds the slice-3b records an honest core keeps (call records, the
/// Holding's address and owner, the created count, the owners' wallets)
/// where they are absent.
fn seal(ev: &mut Evidence) {
    for r in &mut ev.registrations {
        r.created_before.get_or_insert(0);
    }
    for c in &mut ev.chains {
        for s in &mut c.segments {
            s.holding.get_or_insert(HoldingRef {
                address: HOLDING_KEY,
                owner: c.owner,
            });
            if s.calls.is_none() {
                s.calls = Some(s.steps.iter().map(|st| call_for(c.owner, st)).collect());
            }
        }
        if !ev.citizens.iter().any(|x| x.owner == c.owner) {
            ev.citizens.push(Citizen {
                owner: c.owner,
                keys: Some(vec![(
                    0,
                    Keys {
                        wallet: wallet_of(&c.owner),
                        session: [0; 32],
                        session_expiry: 0,
                    },
                )]),
            });
        }
    }
}

/// Re-derives every call record from its step (a forger who rewrites the
/// signed calls along with the steps).
fn reseal(ev: &mut Evidence) {
    for c in &mut ev.chains {
        for s in &mut c.segments {
            if let Some(cs) = &mut s.calls {
                for (call, st) in cs.iter_mut().zip(&s.steps) {
                    call.entry = st.entry;
                    call.args = st.args.clone();
                    call.seq = st.seq;
                    call.now_ts = st.now_ts;
                }
            }
        }
    }
}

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
    assert_eq!(all.len(), 6);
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
    let mut ev = Evidence {
        core: Some(core()),
        registrations: vec![Registration {
            id,
            effect_set: 1,
            core: Some(core()),
            body: Some(bytes),
            history: Some(vec![(T0, Status::Active)]),
            created_before: Some(0),
        }],
        chains: vec![Chain {
            id,
            owner: OWNER,
            segments: vec![seg((inst, h), steps, Some((end, end_h)))],
            grants: Some(Grants {
                before: Some(open_grant()),
                updates: vec![],
                after: Some(after),
            }),
        }],
        citizens: vec![],
    };
    seal(&mut ev);
    ev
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
    let mut segments: Vec<Segment> = vec![seg((inst.clone(), h.clone()), vec![], None)];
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
            segments.push(seg((inst.clone(), h.clone()), vec![], None));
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
    for s in &mut ev.chains[0].segments {
        s.holding = None;
        s.calls = None;
    }
    seal(&mut ev);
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
    c.segments[0].calls.as_mut().unwrap().drain(..2);
    // The grant as it stood then: two calls and 10,000 wood used.
    let g = c.grants.as_mut().unwrap();
    let mut then = g.updates[0].1.clone();
    then.calls_left -= 2;
    then.budget[W] -= 10_000;
    g.updates.clear();
    g.before = Some(then);
    // Both of the archive's instances existed before it (3b's count).
    e.registrations[0].created_before = Some(2);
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

// ============================================================ slice 3b

use std::collections::BTreeMap;
use verify_core::ext_effects::{judge_windows, judge_windows_json, WITHDRAW};

fn exit_case() -> Evidence {
    case("exit-after-grant-ended")
}

/// The chain's first segment that holds the exit, and the exit's index.
fn exit_at(e: &Evidence) -> (usize, usize) {
    for (j, s) in e.chains[0].segments.iter().enumerate() {
        if let Some(i) = s.steps.iter().position(|s| s.entry == WITHDRAW) {
            return (j, i);
        }
    }
    panic!("no exit");
}

fn call_mut(e: &mut Evidence, c: usize, s: usize, i: usize) -> &mut Call {
    &mut e.chains[c].segments[s].calls.as_mut().unwrap()[i]
}

#[test]
fn the_3b_fixtures_carry_exits_sessions_and_owners() {
    for name in ["exit-after-grant-ended", "exit-while-paused"] {
        let e = case(name);
        let r = judge(&e);
        assert_eq!(r.verdict, Verdict::Pass, "{name}: {:?}", r.findings);
        let (j, i) = exit_at(&e);
        let s = &e.chains[0].segments[j];
        assert!(s.end_closed && !s.start_closed, "{name}");
        assert_eq!(s.end.as_ref().unwrap().0.escrow, [0; RESOURCES], "{name}");
        assert_eq!(s.steps[i].args, Vec::<i64>::new());
        // The exit's one event is its reason (ext-kernel ExitReason).
        let why = s.calls.as_ref().unwrap()[i].events.clone();
        assert_eq!(
            why,
            vec![if name == "exit-while-paused" { 1 } else { 2 }],
            "{name}"
        );
        assert_eq!(r.steps_replayed, 2, "{name}");
    }
    // B's pledge was signed by the live session key, not the wallet.
    let e = exit_case();
    let call = &e.chains[0].segments[0].calls.as_ref().unwrap()[0];
    assert_eq!(call.signer, [0xB2; 32]);
    // Every fixture names the Holding's owner and address.
    for (name, _, _, ev) in cases() {
        for c in &ev.chains {
            for s in &c.segments {
                let h = s.holding.unwrap_or_else(|| panic!("{name}"));
                assert_eq!(h.owner, c.owner, "{name}");
                assert_eq!(s.calls.as_ref().unwrap().len(), s.steps.len(), "{name}");
            }
        }
    }
}

#[test]
fn every_3b_fail_class() {
    let ev = honest();
    let ex = exit_case();
    // NotSigned: a key that is neither the wallet nor the session.
    let mut e = ev.clone();
    call_mut(&mut e, 0, 0, 0).signer = [0x77; 32];
    fails(&e, "NotSigned");
    // NotSigned: the session key after its expiry.
    let mut e = ex.clone();
    let t = e.chains[0].segments[0].steps[0].now_ts;
    for c in &mut e.citizens {
        for (_, k) in c.keys.as_mut().unwrap() {
            k.session_expiry = t;
        }
    }
    fails(&e, "NotSigned");
    // ...and one second before it, the session still signs.
    let mut e = ex.clone();
    for c in &mut e.citizens {
        for (_, k) in c.keys.as_mut().unwrap() {
            k.session_expiry = t + 1;
        }
    }
    assert_eq!(judge(&e).verdict, Verdict::Pass);
    // NotSigned: a rotated key record in force at the step's time.
    let mut e = ex.clone();
    let b = e.chains[0].owner;
    let cit = e.citizens.iter_mut().find(|c| c.owner == b).unwrap();
    let mut rotated = cit.keys.as_ref().unwrap()[0].1;
    rotated.session = [0x55; 32];
    cit.keys.as_mut().unwrap().push((t, rotated));
    fails(&e, "NotSigned");
    // NotOwner: the Holding is another citizen's.
    let mut e = ev.clone();
    e.chains[0].segments[0].holding.as_mut().unwrap().owner = [0xC0; 32];
    fails(&e, "NotOwner");
    // CallReceiptMismatch: each signed field differs from the step.
    for f in [
        (|c: &mut Call| c.citizen[0] ^= 1) as fn(&mut Call),
        |c| c.holding[0] ^= 1,
        |c| c.entry ^= 1,
        |c| c.args[0] += 1,
        |c| c.seq += 1,
        |c| c.now_ts += 1,
    ] {
        let mut e = ev.clone();
        f(call_mut(&mut e, 0, 0, 0));
        fails(&e, "CallReceiptMismatch");
    }
    // ReceiptMismatch: a burn, an event on an entry, a wrong exit reason.
    let mut e = ev.clone();
    call_mut(&mut e, 0, 0, 0).burned[W] = 1;
    fails(&e, "ReceiptMismatch");
    let mut e = ev.clone();
    call_mut(&mut e, 0, 0, 0).events = vec![1];
    fails(&e, "ReceiptMismatch");
    let (j, i) = exit_at(&ex);
    for why in [vec![], vec![1], vec![3], vec![2, 2]] {
        let mut e = ex.clone();
        call_mut(&mut e, 0, j, i).events = why;
        fails(&e, "ReceiptMismatch");
    }
    // InstanceCap: the vow allows 3 instances; two exist before, so the
    // second fresh chain of the two is one too many.
    let mut e = ev.clone();
    e.registrations[0].created_before = Some(2);
    fails(&e, "InstanceCap");
    let r = judge(&e);
    assert_eq!(
        r.findings
            .iter()
            .filter(|f| f.code == "InstanceCap")
            .count(),
        1
    );
    let mut e = ev.clone();
    e.registrations[0].created_before = Some(1);
    assert_eq!(judge(&e).verdict, Verdict::Pass);
    // ExitNotOpen: the vow active, the grant live, the core the same.
    let mut e = case("exit-while-paused");
    e.registrations[0].history = Some(vec![(0, Status::Active)]);
    fails(&e, "ExitNotOpen");
    let mut e = ex.clone();
    let g = e.chains[0].grants.as_mut().unwrap();
    for (_, u) in &mut g.updates {
        u.revoked = false;
    }
    g.after.as_mut().unwrap().revoked = false;
    fails(&e, "ExitNotOpen");
    // ...but under another core version the exit is open (CoreChanged).
    let mut e2 = e.clone();
    e2.core.as_mut().unwrap().program_version ^= 1;
    for c in &mut e2.chains {
        for s in &mut c.segments {
            for call in s.calls.as_mut().unwrap() {
                if call.entry == WITHDRAW {
                    call.events = vec![3];
                }
            }
        }
    }
    let r = judge(&e2);
    assert!(!r.has(Verdict::Fail, "ExitNotOpen"), "{:?}", r.findings);
    assert!(r.has(Verdict::Fail, "CoreVersion"));
    // InstanceClosed: any step after the exit, or a second exit.
    let mut e = ex.clone();
    let s = e.chains[0].segments[j].steps[i].clone();
    e.chains[0].segments[j].steps.push(s.clone());
    let cc = e.chains[0].segments[j].calls.as_ref().unwrap()[i].clone();
    e.chains[0].segments[j].calls.as_mut().unwrap().push(cc);
    fails(&e, "InstanceClosed");
    // InstanceClosed: a window that starts on the closed instance and
    // runs an entry on it.
    let mut e = ex.clone();
    let s = e.chains[0].segments[j].clone();
    let (ci, ch) = s.end.clone().unwrap();
    let mut st = s.steps[0].clone();
    st.seq = ci.seq;
    st.prev = ci.head;
    st.now_ts = s.steps[i].now_ts + 60;
    e.chains[0].segments = vec![Segment {
        start: (ci.clone(), ch.clone()),
        start_closed: true,
        steps: vec![st.clone()],
        calls: Some(vec![call_for(e.chains[0].owner, &st)]),
        end: Some((ci, ch)),
        end_closed: true,
        ..s
    }];
    e.chains[0].grants.as_mut().unwrap().updates.clear();
    e.chains[0].grants.as_mut().unwrap().before =
        e.chains[0].grants.as_ref().unwrap().after.clone();
    e.registrations[0].created_before = Some(1);
    let r = judge(&e);
    assert!(r.has(Verdict::Fail, "InstanceClosed"), "{:?}", r.findings);
    // The exit replayed by VE: deltas, seq, a refused exit.
    let mut e = ex.clone();
    e.chains[0].segments[j].steps[i].holding_delta[W] += 1;
    reseal(&mut e);
    fails(&e, "StepMismatch");
    let mut e = ex.clone();
    e.chains[0].segments[j].steps[i].seq += 1;
    reseal(&mut e);
    fails(&e, "SeqReplay");
    // An exit with nothing in escrow: refused by the core's rule.
    let mut e = ex.clone();
    let seg0 = e.chains[0].segments[0].clone();
    let fresh = seg0.start.clone();
    let exit = e.chains[0].segments[j].steps[i].clone();
    let mut w = exit.clone();
    w.prev = fresh.0.head;
    w.seq = 0;
    e.chains[0].segments = vec![Segment {
        steps: vec![w.clone()],
        calls: Some(vec![{
            let mut c = call_for(e.chains[0].owner, &w);
            c.events = vec![2];
            c
        }]),
        ..seg0
    }];
    let r = judge(&e);
    assert!(r.has(Verdict::Fail, "RulesRefuse"), "{:?}", r.findings);
    // FinalStateMismatch: the end of an exit not archived closed, or a
    // closed end with no exit.
    let mut e = ex.clone();
    e.chains[0].segments[j].end_closed = false;
    fails(&e, "FinalStateMismatch");
    let mut e = ev.clone();
    e.chains[0].segments[0].end_closed = true;
    fails(&e, "FinalStateMismatch");
    // ForgedFreshStart: a seq-0 start archived closed.
    let mut e = ev.clone();
    e.chains[0].segments[0].start_closed = true;
    fails(&e, "ForgedFreshStart");
    // InstanceGap: the closed flag changes between two segments.
    let mut e = case("two-manifests-one-holding");
    let c = e.chains.iter().position(|c| c.segments.len() >= 2).unwrap();
    e.chains[c].segments[1].start_closed = true;
    fails(&e, "InstanceGap");
    // The exit's time going back is still TimeReversed.
    let mut e = ex.clone();
    e.chains[0].segments[j].steps[i].now_ts = e.chains[0].segments[0].steps[0].now_ts - 1;
    reseal(&mut e);
    fails(&e, "TimeReversed");
}

#[test]
fn every_3b_unverifiable_class() {
    let ev = honest();
    let ex = exit_case();
    let mut e = ev.clone();
    e.chains[0].segments[0].calls = None;
    unverifiable(&e, "MissingCalls");
    let mut e = ev.clone();
    e.chains[0].segments[0].calls.as_mut().unwrap().pop();
    unverifiable(&e, "MalformedCalls");
    let mut e = ev.clone();
    call_mut(&mut e, 0, 0, 0).receipt_version = 2;
    unverifiable(&e, "UnknownReceiptVersion");
    let mut e = ev.clone();
    call_mut(&mut e, 0, 0, 0).effect_set = 2;
    unverifiable(&e, "UnknownEffectSet");
    let mut e = ev.clone();
    e.citizens.clear();
    unverifiable(&e, "MissingCitizen");
    let mut e = ev.clone();
    for c in &mut e.citizens {
        c.keys = None;
    }
    unverifiable(&e, "MissingCitizen");
    // A key record that starts after the step: not archived for its time.
    let mut e = ev.clone();
    for c in &mut e.citizens {
        c.keys.as_mut().unwrap()[0].0 = i64::MAX;
    }
    unverifiable(&e, "MissingCitizen");
    let mut e = ex.clone();
    for c in &mut e.citizens {
        let k0 = c.keys.as_ref().unwrap()[0];
        c.keys = Some(vec![(T0 + 5, k0.1), (T0, k0.1)]);
    }
    unverifiable(&e, "MalformedKeyHistory");
    let mut e = ev.clone();
    let mut other = e.citizens[0].clone();
    other.keys.as_mut().unwrap()[0].1.wallet = [0x99; 32];
    e.citizens.push(other);
    let r = judge(&e);
    assert!(
        r.has(Verdict::Unverifiable, "AmbiguousCitizen"),
        "{:?}",
        r.findings
    );
    assert_ne!(r.verdict, Verdict::Pass);
    let mut e = ev.clone();
    e.chains[0].segments[0].holding = None;
    unverifiable(&e, "MissingHoldingOwner");
    let mut e = ev.clone();
    e.registrations[0].created_before = None;
    unverifiable(&e, "MissingCreatedCount");
    // An exit whose end is not archived.
    let mut e = ex.clone();
    let (j, _) = exit_at(&e);
    e.chains[0].segments[j].end = None;
    unverifiable(&e, "NoFinalState");
    // An exit whose open-ness cannot be told: no grant record and the vow
    // active (the grant could have ended): never PASS.
    let mut e = ex.clone();
    e.chains[0].grants = None;
    unverifiable(&e, "MissingGrants");
    // A missing record never hides a FAIL.
    let mut e = ev.clone();
    e.chains[0].segments[0].holding = None;
    call_mut(&mut e, 0, 0, 0).signer = [0x77; 32];
    fails(&e, "NotSigned");
    // Unreadable 3b JSON: a state without its closed flag, a bad call.
    let v: serde_json::Value = serde_json::from_str(FIXTURES).unwrap();
    let mut x = v[0]["evidence"].clone();
    x["chains"][0]["segments"][0]["start"]
        .as_object_mut()
        .unwrap()
        .remove("closed");
    assert_eq!(
        judge_json(&x.to_string()).codes(),
        vec!["UnreadableEvidence"]
    );
    let mut x = v[0]["evidence"].clone();
    x["chains"][0]["segments"][0]["calls"][0]["events"] = serde_json::json!([256]);
    assert_eq!(
        judge_json(&x.to_string()).codes(),
        vec!["UnreadableEvidence"]
    );
    let mut x = v[0]["evidence"].clone();
    x["citizens"][0]["keys"] = serde_json::json!([[0, {"wallet": "00"}]]);
    assert_eq!(
        judge_json(&x.to_string()).codes(),
        vec!["UnreadableEvidence"]
    );
    // The JSON's absent records are the struct's `None`s.
    let mut x = v[0]["evidence"].clone();
    x["chains"][0]["segments"][0]
        .as_object_mut()
        .unwrap()
        .remove("calls");
    x["registrations"][0]
        .as_object_mut()
        .unwrap()
        .remove("created_before");
    let r = judge_json(&x.to_string());
    assert!(r.has(Verdict::Unverifiable, "MissingCalls"));
    assert!(r.has(Verdict::Unverifiable, "MissingCreatedCount"));
    // The owner of a Holding given in fields form but without `owner`.
    let mut x = v[0]["evidence"].clone();
    x["chains"][0]["segments"][0]["start"]["holding"]
        .as_object_mut()
        .unwrap()
        .remove("owner");
    assert!(judge_json(&x.to_string()).has(Verdict::Unverifiable, "MissingHoldingOwner"));
}

#[test]
fn a_holding_given_as_account_bytes_names_its_owner() {
    use frontier_abi::layout::player::holding as H;
    let v: serde_json::Value = serde_json::from_str(FIXTURES).unwrap();
    let ev = honest();
    let h = &ev.chains[0].segments[0].start.1;
    let mut d = vec![0u8; H::SIZE];
    d[..8].copy_from_slice(&H::MAGIC);
    verify_core::holding::write(&mut d, h, T0).unwrap();
    // Only an account whose bytes read back as this Holding stands in.
    if verify_core::holding::read(&d).as_ref() != Ok(h) {
        panic!("account form does not round-trip: D-item11b-slice3b");
    }
    let put = |owner: [u8; 32]| {
        let mut d = d.clone();
        d[H::OWNER_CITIZEN..H::OWNER_CITIZEN + 32].copy_from_slice(&owner);
        let mut x = v[0]["evidence"].clone();
        x["chains"][0]["segments"][0]["start"]["holding"] =
            serde_json::json!({"account": hex::encode(&d)});
        judge_json(&x.to_string())
    };
    assert_eq!(put(ev.chains[0].owner).verdict, Verdict::Pass);
    let r = put([0xC0; 32]);
    assert!(r.has(Verdict::Fail, "NotOwner"), "{:?}", r.findings);
    let mut x = v[0]["evidence"].clone();
    x["chains"][0]["segments"][0]["start"]["holding"] =
        serde_json::json!({"account": hex::encode(&d[..80])});
    assert_eq!(
        judge_json(&x.to_string()).codes(),
        vec!["UnreadableEvidence"]
    );
}

/// The test's own transcription of ext-kernel `exec::run_withdraw` (not
/// VE's): the escrow back to the Holding, settled, seq + 1, chained.
fn exit_of(id: &k::BodyId, inst: &Instance, h: &Holding, t: i64) -> (Step, Instance, Holding) {
    let mut nh = h.clone();
    let before = nh.stock_at(t);
    for r in 0..RESOURCES {
        if inst.escrow[r] > 0 {
            nh.credit(t, Resource::ALL[r], inst.escrow[r]).unwrap();
        }
    }
    nh.settle(t).unwrap();
    let after = nh.stock_at(t);
    let mut ni = inst.clone();
    ni.escrow = [0; RESOURCES];
    ni.seq += 1;
    let mut hd = [0; RESOURCES];
    let mut ed = [0; RESOURCES];
    for r in 0..RESOURCES {
        hd[r] = after[r] - before[r];
        ed[r] = -inst.escrow[r];
    }
    let st = Step {
        prev: inst.head,
        entry: WITHDRAW,
        args: vec![],
        now_ts: t,
        seq: inst.seq,
        holding_delta: hd,
        escrow_delta: ed,
        post_state: ni.content_hash(id),
    };
    ni.head = st.hash();
    (st, ni, nh)
}

const SESSION: [u8; 32] = [0xB2; 32];

/// A random honest 3b history: `random_history` with some calls signed by
/// a session key (live until `expiry`), and, when escrow is left, the
/// vow paused and the user leaving through the exit.
fn random_3b(r: &mut Rng) -> Option<(Evidence, Option<i64>)> {
    let mut ev = random_history(r)?;
    let steps: Vec<i64> = ev.chains[0]
        .segments
        .iter()
        .flat_map(|s| s.steps.iter().map(|x| x.now_ts))
        .collect();
    let expiry = steps[r.below(steps.len() as u64) as usize];
    ev.citizens[0].keys = Some(vec![(
        0,
        Keys {
            wallet: wallet_of(&OWNER),
            session: SESSION,
            session_expiry: expiry,
        },
    )]);
    for s in &mut ev.chains[0].segments {
        let ts: Vec<i64> = s.steps.iter().map(|x| x.now_ts).collect();
        for (c, t) in s.calls.as_mut().unwrap().iter_mut().zip(ts) {
            if t < expiry && r.below(2) == 0 {
                c.signer = SESSION;
            }
        }
    }
    let mut exit_ts = None;
    let id = ev.chains[0].id;
    let last = ev.chains[0].segments.last_mut().unwrap();
    let (ei, eh) = last.end.clone().unwrap();
    if ei.escrow.iter().any(|x| *x > 0) && r.below(2) == 0 {
        // After the last step and after any core credit the Holding took.
        let held = eh.stores.iter().map(|s| s.t0).max().unwrap();
        let t = (*steps.last().unwrap()).max(held) + 1 + r.range(0, 3 * BELL_SECS);
        let (st, ni, nh) = exit_of(&id, &ei, &eh, t + 1);
        let mut c = call_for(OWNER, &st);
        c.events = vec![1];
        last.steps.push(st);
        last.calls.as_mut().unwrap().push(c);
        last.end = Some((ni, nh));
        last.end_closed = true;
        ev.registrations[0]
            .history
            .as_mut()
            .unwrap()
            .push((t, Status::Paused));
        exit_ts = Some(t + 1);
    }
    Some((ev, exit_ts))
}

/// Splits a one-chain archive into two windows at segment `j`: the first
/// ends where the second starts (instance, grant, created count).
fn split(ev: &Evidence, j: usize) -> (Evidence, Evidence) {
    let body = Body::decode(ev.registrations[0].body.as_ref().unwrap()).unwrap();
    let c = &ev.chains[0];
    let mut g = c.grants.as_ref().unwrap().before.clone().unwrap();
    for s in &c.segments[..j] {
        let (mut i, mut h) = s.start.clone();
        for st in &s.steps {
            if st.entry == WITHDRAW {
                continue;
            }
            let o = k::run(&body, st.entry, &st.args, st.now_ts, &i, &h).unwrap();
            for x in 0..RESOURCES {
                g.budget[x] -= o.locked[x];
            }
            g.calls_left -= 1;
            i = o.instance;
            h = o.holding;
        }
    }
    let mut a = ev.clone();
    a.chains[0].segments.truncate(j);
    a.chains[0].grants.as_mut().unwrap().after = Some(g.clone());
    let mut b = ev.clone();
    b.chains[0].segments.drain(..j);
    b.chains[0].grants.as_mut().unwrap().before = Some(g);
    b.registrations[0].created_before = Some(1);
    (a, b)
}

#[test]
fn windows_chain_and_every_join_edit_is_caught() {
    let mut r = Rng(0x3b3b_0001);
    let mut honest_n = 0;
    let mut by_code: BTreeMap<&str, usize> = BTreeMap::new();
    while honest_n < 300 {
        let Some((ev, _)) = random_3b(&mut r) else {
            continue;
        };
        let n = ev.chains[0].segments.len();
        if n < 2 {
            continue;
        }
        let j = 1 + r.below(n as u64 - 1) as usize;
        let (a, b) = split(&ev, j);
        let ok = judge_windows(&[a.clone(), b.clone()]);
        assert_eq!(ok.verdict, Verdict::Pass, "{:?} {:?}", ok.joins, ok.windows);
        honest_n += 1;
        // Join edits: each must be its exact class, never PASS.
        let mut want = |name: &'static str, ws: Vec<Evidence>, v: Verdict, code: &'static str| {
            let rep = judge_windows(&ws);
            assert_eq!(rep.verdict, v, "{name}: {:?}", rep.joins);
            assert!(
                rep.joins
                    .iter()
                    .any(|f| f.finding.code == code && f.finding.verdict == v),
                "{name}: {:?}",
                rep.joins
            );
            *by_code.entry(code).or_default() += 1;
        };
        let mut b1 = b.clone();
        b1.chains[0].segments[0].start.0.escrow[RES[0] as usize] += 1;
        want(
            "start-escrow",
            vec![a.clone(), b1],
            Verdict::Fail,
            "WindowGap",
        );
        let mut b1 = b.clone();
        b1.chains[0].segments[0].start.0.head[0] ^= 1;
        want(
            "start-head",
            vec![a.clone(), b1],
            Verdict::Fail,
            "WindowGap",
        );
        let mut b1 = b.clone();
        b1.registrations[0].created_before = Some(0);
        want("created", vec![a.clone(), b1], Verdict::Fail, "WindowGap");
        let mut b1 = b.clone();
        b1.chains[0]
            .grants
            .as_mut()
            .unwrap()
            .before
            .as_mut()
            .unwrap()
            .calls_left += 1;
        b1.chains[0]
            .grants
            .as_mut()
            .unwrap()
            .after
            .as_mut()
            .unwrap()
            .calls_left += 1;
        want("grant", vec![a.clone(), b1], Verdict::Fail, "WindowGap");
        let mut a1 = a.clone();
        a1.chains[0].segments.last_mut().unwrap().end = None;
        want(
            "no-end",
            vec![a1, b.clone()],
            Verdict::Unverifiable,
            "MissingFinalState",
        );
        let mut a1 = a.clone();
        a1.registrations[0].history.as_mut().unwrap()[0].0 -= 1;
        want(
            "registry",
            vec![a1, b.clone()],
            Verdict::Unverifiable,
            "RegistrationDiverges",
        );
        let mut b1 = b.clone();
        b1.citizens[0].keys.as_mut().unwrap()[0].1.session_expiry += 1;
        let rep = judge_windows(&[a.clone(), b1]);
        assert!(rep.joins.iter().any(|f| f.finding.code == "KeysDiverge"));
        assert_ne!(rep.verdict, Verdict::Pass);
        // The second window alone, after an empty first one: its start is
        // bound by nothing.
        let mut a0 = a.clone();
        a0.chains.clear();
        a0.registrations[0].created_before = Some(1);
        want(
            "unchained",
            vec![a0, b.clone()],
            Verdict::Unverifiable,
            "UnchainedStart",
        );
        // A third window that re-creates the instance at seq 0.
        let mut c = a.clone();
        c.registrations[0].created_before = Some(1);
        c.chains[0].grants.as_mut().unwrap().before =
            b.chains[0].grants.as_ref().unwrap().after.clone();
        want(
            "recreate",
            vec![a.clone(), b.clone(), c.clone()],
            Verdict::Fail,
            "WindowGap",
        );
        // ...also after a window without it (seq 0 again, the count right).
        let mut gap = a.clone();
        gap.chains.clear();
        gap.registrations[0].created_before = Some(1);
        let mut c2 = c;
        c2.registrations[0].created_before = Some(1);
        want(
            "recreate-after-gap",
            vec![a.clone(), b.clone(), gap, c2],
            Verdict::Fail,
            "WindowGap",
        );
        // A window that skips one: the instance reappears unbound.
        let mut mid = a.clone();
        mid.chains.clear();
        mid.registrations[0].created_before = Some(1);
        want(
            "skipped",
            vec![a.clone(), mid, b.clone()],
            Verdict::Unverifiable,
            "UnchainedStart",
        );
    }
    assert!(honest_n == 300);
    assert_eq!(by_code.len(), 4, "{by_code:?}");
    // An unreadable window makes the whole UNVERIFIABLE.
    let rep = judge_windows_json("[{}]");
    assert_eq!(rep.verdict, Verdict::Unverifiable);
    let rep = judge_windows_json("{}");
    assert_eq!(rep.verdict, Verdict::Unverifiable);
    assert_eq!(judge_windows(&[]).verdict, Verdict::Pass);
    // The fixtures as one window each in a row.
    let f: serde_json::Value = serde_json::from_str(FIXTURES).unwrap();
    let ws = serde_json::Value::Array(vec![f[0]["evidence"].clone()]);
    assert_eq!(judge_windows_json(&ws.to_string()).verdict, Verdict::Pass);
}

/// What the oracle expects of one 3b edit, worked out from ext-kernel's
/// rules on the edited values (not from VE's code).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Expect {
    Pass,
    Fail,
    Unver,
}

fn mutate_3b(r: &mut Rng, ev: &Evidence, exit_ts: Option<i64>) -> (Evidence, &'static str, Expect) {
    let mut e = ev.clone();
    let keys = ev.citizens[0].keys.as_ref().unwrap()[0].1;
    let ns = e.chains[0].segments.len();
    let si = r.below(ns as u64) as usize;
    let seg = &mut e.chains[0].segments[si];
    let n = seg.steps.len();
    let i = if n > 0 { r.below(n as u64) as usize } else { 0 };
    let is_exit = n > 0 && seg.steps[i].entry == WITHDRAW;
    let t = if n > 0 { seg.steps[i].now_ts } else { 0 };
    let w = if n == 0 { 9 + r.below(5) } else { r.below(16) };
    let body = Body::decode(ev.registrations[0].body.as_ref().unwrap()).unwrap();
    match w {
        0 => {
            let pick = [[0x77; 32], keys.wallet, SESSION][r.below(3) as usize];
            seg.calls.as_mut().unwrap()[i].signer = pick;
            let signs = pick == keys.wallet || (pick == SESSION && t < keys.session_expiry);
            (e, "signer", if signs { Expect::Pass } else { Expect::Fail })
        }
        1 => {
            seg.holding.as_mut().unwrap().owner[r.below(32) as usize] ^= 1;
            (e, "owner", if n > 0 { Expect::Fail } else { Expect::Pass })
        }
        2 => {
            let c = &mut seg.calls.as_mut().unwrap()[i];
            match r.below(5) {
                0 => c.citizen[0] ^= 1,
                1 => c.holding[1] ^= 1,
                2 => c.entry ^= 1,
                3 => c.seq ^= 1,
                _ => c.now_ts += 1,
            }
            (e, "call", Expect::Fail)
        }
        3 => {
            seg.calls.as_mut().unwrap()[i].burned[r.below(8) as usize] = 1 + r.below(9) as i64;
            (e, "burned", Expect::Fail)
        }
        4 => {
            let ev2 = [vec![], vec![1], vec![2], vec![3], vec![1, 1]][r.below(5) as usize].clone();
            let ok = if is_exit { ev2 == [1] } else { ev2.is_empty() };
            seg.calls.as_mut().unwrap()[i].events = ev2;
            (e, "events", if ok { Expect::Pass } else { Expect::Fail })
        }
        5 => {
            let v = r.below(4) as u8;
            seg.calls.as_mut().unwrap()[i].receipt_version = v;
            (
                e,
                "receipt_version",
                if v == 1 { Expect::Pass } else { Expect::Unver },
            )
        }
        6 => {
            seg.calls = None;
            (e, "calls_gone", Expect::Unver)
        }
        7 => {
            seg.holding = None;
            (e, "holding_gone", Expect::Unver)
        }
        8 => {
            // The session expiry moved: the oracle re-judges every call.
            let new_exp = keys.session_expiry + [-1, 1, -BELL_SECS, BELL_SECS][r.below(4) as usize];
            e.citizens[0].keys.as_mut().unwrap()[0].1.session_expiry = new_exp;
            let bad = e.chains[0]
                .segments
                .iter()
                .flat_map(|s| s.steps.iter().zip(s.calls.as_ref().unwrap()))
                .any(|(s, c)| c.signer == SESSION && s.now_ts >= new_exp);
            (e, "expiry", if bad { Expect::Fail } else { Expect::Pass })
        }
        9 => {
            let c = [
                0,
                1,
                body.max_instances - 1,
                body.max_instances,
                body.max_instances + 3,
            ][r.below(5) as usize];
            e.registrations[0].created_before = Some(c);
            // One instance is created here.
            (
                e,
                "created",
                if c < body.max_instances {
                    Expect::Pass
                } else {
                    Expect::Fail
                },
            )
        }
        10 => {
            e.registrations[0].created_before = None;
            (e, "created_gone", Expect::Unver)
        }
        11 => {
            let last = si + 1 == ns;
            let flip = seg.end.is_some();
            seg.end_closed = !seg.end_closed;
            // A segment's end closed flag must be what its exit made it;
            // the next segment's start then differs too (FAIL either way).
            let _ = last;
            (
                e,
                "end_closed",
                if flip { Expect::Fail } else { Expect::Pass },
            )
        }
        12 => {
            seg.start_closed = !seg.start_closed;
            (e, "start_closed", Expect::Fail)
        }
        13 => {
            e.citizens[0].keys = None;
            (e, "keys_gone", Expect::Unver)
        }
        14 => {
            // The exit moved before the pause, or ran while the vow is
            // active with the grant live: not open.
            match exit_ts {
                Some(x) => {
                    let h = e.registrations[0].history.as_mut().unwrap();
                    h.last_mut().unwrap().0 = x + 1;
                    (e, "exit_closed", Expect::Fail)
                }
                None => {
                    e.citizens[0].keys.as_mut().unwrap()[0].0 = i64::MAX;
                    (e, "keys_late", Expect::Unver)
                }
            }
        }
        _ => {
            // A FAIL under a missing record stays FAIL.
            seg.calls.as_mut().unwrap()[i].signer = [0x66; 32];
            e.chains[0].segments[0].holding = None;
            (e, "fail_under_missing", Expect::Fail)
        }
    }
}

#[test]
fn random_3b_histories_agree_with_the_oracle() {
    let mut r = Rng(0x3b3b_0002);
    let (mut honest_n, mut exits, mut edits) = (0, 0, 0);
    let mut seen: BTreeMap<(&str, &str), usize> = BTreeMap::new();
    while honest_n < 1_500 {
        let Some((ev, exit_ts)) = random_3b(&mut r) else {
            continue;
        };
        let rep = judge(&ev);
        assert_eq!(rep.verdict, Verdict::Pass, "{:?}", rep.findings);
        honest_n += 1;
        exits += exit_ts.is_some() as usize;
        for _ in 0..12 {
            let (e, what, want) = mutate_3b(&mut r, &ev, exit_ts);
            let got = match judge(&e).verdict {
                Verdict::Pass => Expect::Pass,
                Verdict::Fail => Expect::Fail,
                Verdict::Unverifiable => Expect::Unver,
            };
            assert_eq!(got, want, "{what}: {:?}", judge(&e).findings);
            *seen
                .entry((
                    what,
                    match got {
                        Expect::Pass => "PASS",
                        Expect::Fail => "FAIL",
                        Expect::Unver => "UNVERIFIABLE",
                    },
                ))
                .or_default() += 1;
            edits += 1;
        }
    }
    eprintln!("3b random: {honest_n} honest ({exits} with an exit), {edits} edits: {seen:?}");
    assert!(exits > 200, "{exits}");
    assert!(seen.len() >= 18, "{seen:?}");
}

#[test]
fn the_3b_boundaries_the_breaks_found() {
    let ex = exit_case();
    let (j, i) = exit_at(&ex);
    let t_exit = ex.chains[0].segments[j].steps[i].now_ts;
    // A zero session is no key: C has none, and a zero signer is refused.
    let mut e = case("exit-while-paused");
    assert!(e
        .citizens
        .iter()
        .any(|c| c.keys.as_ref().unwrap()[0].1.session == [0; 32]));
    let c_owner = e.chains[0].owner;
    for c in &mut e.citizens {
        if c.owner == c_owner {
            c.keys.as_mut().unwrap()[0].1.session_expiry = i64::MAX;
        }
    }
    call_mut(&mut e, 0, 0, 0).signer = [0; 32];
    fails(&e, "NotSigned");
    // The exit opens at the grant's expiry exactly (ext-kernel
    // `now_ts >= expires_ts`), not one second before.
    for (exp, open) in [(t_exit, true), (t_exit + 1, false)] {
        let mut e = ex.clone();
        let g = e.chains[0].grants.as_mut().unwrap();
        for (_, u) in &mut g.updates {
            u.revoked = false;
            u.expires_ts = exp;
        }
        let a = g.after.as_mut().unwrap();
        a.revoked = false;
        a.expires_ts = exp;
        let r = judge(&e);
        assert_eq!(
            r.has(Verdict::Fail, "ExitNotOpen"),
            !open,
            "{exp}: {:?}",
            r.findings
        );
        if open {
            assert_eq!(r.verdict, Verdict::Pass, "{:?}", r.findings);
        }
    }
    // A closed start runs nothing even when the body is unknown.
    let mut e = ex.clone();
    e.registrations[0].body = None;
    let s = &mut e.chains[0].segments[0];
    s.start_closed = true;
    s.start.0.seq = 5;
    e.registrations[0].created_before = Some(1);
    let r = judge(&e);
    assert!(r.has(Verdict::Fail, "InstanceClosed"), "{:?}", r.findings);
    // A created count below the instances the archive shows existing.
    let mut e = ex.clone();
    e.chains[0].segments[0].start.0.seq = 1;
    e.registrations[0].created_before = Some(0);
    let r = judge(&e);
    assert!(
        r.has(Verdict::Unverifiable, "MalformedCreatedCount"),
        "{:?}",
        r.findings
    );
    let mut e2 = e.clone();
    e2.registrations[0].created_before = Some(1);
    assert!(!judge(&e2).has(Verdict::Unverifiable, "MalformedCreatedCount"));
}

/// verify-pr378: a window that lists a registration without its created
/// count must not let the next window lower the count past the cap.
#[test]
fn a_window_without_the_created_count_breaks_the_count_chain() {
    // Window 0: two users create instances (count 0 -> 2, max 3).
    let w0 = honest();
    // A fresh chain of a third user (exit-while-paused re-owned to D).
    const D: [u8; 32] = [0xD0; 32];
    let mut fresh = case("exit-while-paused");
    let c0 = fresh.chains[0].owner;
    let keys = fresh
        .citizens
        .iter()
        .find(|x| x.owner == c0)
        .unwrap()
        .keys
        .clone();
    fresh.citizens = vec![Citizen { owner: D, keys }];
    let ch = &mut fresh.chains[0];
    ch.owner = D;
    for s in &mut ch.segments {
        if let Some(h) = &mut s.holding {
            h.owner = D;
        }
        for c in s.calls.as_mut().unwrap() {
            c.citizen = D;
        }
    }
    let with = |n: Option<u32>, chains: bool| {
        let mut e = w0.clone();
        e.registrations[0].created_before = n;
        if !chains {
            e.chains.clear();
        }
        e
    };
    let at = |n: u32| {
        let mut e = fresh.clone();
        e.registrations[0].created_before = Some(n);
        e
    };
    // Honest: the count carried straight, or through a count-less window
    // that creates nothing.
    assert_eq!(judge_windows(&[w0.clone(), at(2)]).verdict, Verdict::Pass);
    assert_eq!(
        judge_windows(&[w0.clone(), with(None, false), at(2)]).verdict,
        Verdict::Pass
    );
    // Lowered after the count-less window: caught as before.
    let r = judge_windows(&[w0.clone(), with(None, false), at(0)]);
    assert_eq!(r.verdict, Verdict::Fail, "{:?}", r.joins);
    // A count-less window that creates (already UNVERIFIABLE itself): the
    // next count is bound to nothing, never PASS.
    let mut mid = fresh.clone();
    mid.registrations[0].created_before = None;
    let mut late = case("exit-while-paused");
    late.registrations[0].created_before = Some(0);
    late.chains.clear();
    let r = judge_windows(&[w0.clone(), mid, late]);
    assert_eq!(r.verdict, Verdict::Unverifiable, "{:?}", r.joins);
    assert!(r
        .joins
        .iter()
        .any(|j| j.finding.code == "MissingCreatedCount"));
}

/// verify-pr378: an instance closed at a window's end cannot start the
/// next window open (the join compares the `closed` flag too).
#[test]
fn a_closed_instance_cannot_reopen_at_the_next_window() {
    let a = exit_case();
    let c = &a.chains[0];
    let last = c.segments.last().unwrap();
    let (ei, eh) = last.end.clone().unwrap();
    assert!(last.end_closed);
    let mut b = a.clone();
    b.registrations[0].created_before = Some(1);
    let after = c.grants.as_ref().unwrap().after.clone();
    let mut carry = last.clone();
    carry.start = (ei.clone(), eh.clone());
    carry.start_closed = true;
    carry.steps.clear();
    carry.calls = Some(vec![]);
    carry.end = Some((ei, eh));
    carry.end_closed = true;
    b.chains[0].segments = vec![carry];
    b.chains[0].grants = Some(Grants {
        before: after.clone(),
        updates: vec![],
        after,
    });
    assert_eq!(
        judge_windows(&[a.clone(), b.clone()]).verdict,
        Verdict::Pass
    );
    let mut open = b.clone();
    open.chains[0].segments[0].start_closed = false;
    open.chains[0].segments[0].end_closed = false;
    let r = judge_windows(&[a, open]);
    assert_eq!(r.verdict, Verdict::Fail, "{:?}", r.joins);
    assert!(r.joins.iter().any(|j| j.finding.code == "WindowGap"));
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
