//! ⑪(b) declarative extensions, **slice 5** (docs/design/extensions/item11b-plan.md §6.5): the six extension
//! instructions on 0xE8–0xED, run as the real SBF artefact of the isolated localnet lane `localnet-ext-sbf`
//! (`scripts/build-frontier-localnet-ext-sbf.sh`, program id `[0x45; 32]`, never deployable) in LiteSVM.
//!
//! A real version-0x4804 season (AnnounceSeason … ConsumeGenesisSeed with the real quicknet genesis round, as
//! `devnet_playable.rs`), then crafted estates (`World::craft_estate`, as `rights.rs`/`caravan.rs`), then every
//! extension instruction through the program:
//!
//! - the manifest goes in two ExtWriteManifest parts, ExtPublish registers it **Pending** (Q-11B-4 = A) and closes
//!   the buffer; a Burn body is refused `NotInSlice` (Q-11B-2 = A); a manifest naming another author is refused;
//! - only the operator (the program's upgrade authority) activates; the author can pause or revoke but not
//!   activate; revocation is final;
//! - ExtCall: NotActive / NoGrant / GrantRefused / SeqMismatch / InstanceCap / rules refusals; the Holding and the
//!   instance account after a call are exactly what the kernel's `effects::run` computes on the pre-state
//!   (step-chain head included); the Holding's dormancy clock is not touched (Q-11B-3 = A);
//! - ExtWithdraw: refused while the extension is active and the grant live (`ExitNotOpen`); after a pause the
//!   user's session key takes the whole escrow back, the instance keeps its account with `closed = 1`
//!   (Q-11B2-4 = B) and its head equals the verifier VE's transcription of the exit step; no second exit, no call
//!   after it;
//! - Holding + escrow is conserved at every step.
//!
//! Input: `PSF_SO_LOCALNET_EXT` (else `permutation-frontier/target/deploy-localnet-ext-sbf/`). CU per instruction
//! is printed as `ext-cu …` lines (run with `--nocapture`). No key file: derived test keys in memory.

#![cfg(feature = "ext-lane")]

use frontier_abi::ext_lane::{self as xp, instance as XI, ix as xix, registration as XR, ExtError};
use frontier_abi::v2::layout::player::{citizen as C, holding as HV};
use permutation_frontier_svm_tests::chain::{
    assert_code, contains, expect_lands, program_id, repo_root, Build, Chain, Landed, Profile,
    SendResult,
};
use permutation_frontier_svm_tests::world::holding::{read_kholding, Estate};
use permutation_frontier_svm_tests::world::{params_for, World};
use permutation_frontier_svm_tests::FrontierError as E;
use permutation_frontier_svm_tests::{AccountMeta, Address, Instruction, Keypair, Signer};
use permutation_rules::frontier::effects::{
    self as fx, ArgSpec, Body, Cmp, Entry, Field, Instance, Op, Operand, Step,
};
use permutation_rules::frontier::holding::{Resource, RESOURCES};

const LANE_VERSION: u16 = 0x4804;
const WOOD: usize = Resource::Wood as usize;
const ORE: usize = Resource::Ore as usize;
const SYSTEM: [u8; 32] = [0; 32];

fn ext_so() -> Vec<u8> {
    let path = std::env::var("PSF_SO_LOCALNET_EXT")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|_| {
            repo_root()
                .join("permutation-frontier/target/deploy-localnet-ext-sbf/permutation_frontier.so")
        });
    std::fs::read(&path).unwrap_or_else(|e| {
        panic!(
            "{}: {e} (set PSF_SO_LOCALNET_EXT, or build it: scripts/build-frontier-localnet-ext-sbf.sh)",
            path.display()
        )
    })
}

fn lane_id() -> Address {
    Address::new_from_array([0x45; 32])
}

fn pda(c: &Chain, seeds: &[&[u8]]) -> Address {
    Address::find_program_address(seeds, &c.program).0
}

// ------------------------------------------------------------ the extension under test

/// A deposit box: entry 0 `deposit(x)` locks `x` wood (x ≥ 1) and counts it; entry 1 `take(x)` releases `x` wood
/// of the caller's own escrow; entry 2 `ore(x)` locks ore (the grant does not allow it).
fn box_body(max_instances: u32) -> Body {
    let mut pay_cap = [0i64; RESOURCES];
    pay_cap[WOOD] = 50_000;
    pay_cap[ORE] = 50_000;
    Body {
        fields: vec![Field {
            min: 0,
            max: 1_000,
            init: 0,
        }],
        max_instances,
        pay_cap,
        entries: vec![
            Entry {
                id: 0,
                args: vec![ArgSpec {
                    min: 0,
                    max: 1_000_000,
                }],
                ops: vec![
                    Op::Require(Cmp::Ge, Operand::Arg(0), Operand::Const(1)),
                    Op::Lock(WOOD as u8, Operand::Arg(0)),
                    Op::Add(0, Operand::Const(1)),
                ],
            },
            Entry {
                id: 1,
                args: vec![ArgSpec {
                    min: 0,
                    max: 1_000_000,
                }],
                ops: vec![Op::Release(WOOD as u8, Operand::Arg(0))],
            },
            Entry {
                id: 2,
                args: vec![ArgSpec {
                    min: 0,
                    max: 1_000_000,
                }],
                ops: vec![Op::Lock(ORE as u8, Operand::Arg(0))],
            },
        ],
    }
}

/// `WXM1` header (ext-kernel `Manifest::encode`) + body bytes.
fn manifest(author: &Address, name: &str, core_version: u16, body: &[u8]) -> Vec<u8> {
    let mut m = Vec::new();
    m.extend_from_slice(b"WXM1");
    m.push(1);
    m.push(1);
    m.extend_from_slice(&core_version.to_le_bytes());
    m.extend_from_slice(&frontier_abi::v2::presets::RULESET_HASH_V3);
    m.extend_from_slice(author.as_ref());
    m.push(name.len() as u8);
    m.extend_from_slice(name.as_bytes());
    m.extend_from_slice(body);
    m
}

fn manifest_id(bytes: &[u8]) -> [u8; 32] {
    permutation_rules::hash::sha256(&[xp::manifest::ID_DOMAIN, bytes])
}

// ------------------------------------------------------------ instructions

fn ix(c: &Chain, metas: &[(Address, bool, bool)], data: Vec<u8>) -> Instruction {
    Instruction {
        program_id: c.program,
        accounts: metas
            .iter()
            .map(|(k, s, w)| {
                if *w {
                    AccountMeta::new(*k, *s)
                } else {
                    AccountMeta::new_readonly(*k, *s)
                }
            })
            .collect(),
        data,
    }
}

fn send(c: &mut Chain, what: &str, i: Instruction, signers: &[&Keypair]) -> SendResult {
    c.next_slot();
    let loaded =
        permutation_rules::frontier::fees::loaded_limit(c.programdata_len(), 64 * 1024, 12)
            .max(frontier_abi::budgets::LOADED_LIMIT_WORKING_DEFAULT);
    let p = Profile::NONE
        .with_cu(frontier_abi::budgets::CU_LADDER_MAX)
        .with_loaded(loaded);
    let r = c.send_with(&p, &[i], signers);
    if let Ok(l) = &r {
        cu(what, l);
    }
    r
}

fn cu(what: &str, l: &Landed) {
    eprintln!("ext-cu {what} {} tx_bytes {}", l.cu, l.tx_bytes);
}

#[track_caller]
fn assert_ext(r: SendResult, e: ExtError) {
    match r {
        Ok(l) => panic!("expected {e:?}, landed:\n{}", l.logs.join("\n")),
        Err(f) => assert_eq!(
            f.code,
            Some(e.code()),
            "{e:?}: {}\n{}",
            f.err,
            f.logs.join("\n")
        ),
    }
}

fn sys() -> Address {
    Address::new_from_array(SYSTEM)
}

fn buffer_of(c: &Chain, author: &Address) -> Address {
    pda(c, &[xp::SEED_BUFFER, author.as_ref()])
}
fn reg_of(c: &Chain, mid: &[u8; 32]) -> Address {
    pda(c, &[xp::SEED_REGISTRATION, mid])
}
fn grant_of(c: &Chain, wallet: &Address, mid: &[u8; 32]) -> Address {
    pda(c, &[xp::SEED_GRANT, wallet.as_ref(), mid])
}
fn inst_of(c: &Chain, wallet: &Address, mid: &[u8; 32]) -> Address {
    pda(c, &[xp::SEED_INSTANCE, wallet.as_ref(), mid])
}

fn write(c: &mut Chain, author: &Keypair, offset: u16, part: &[u8]) -> SendResult {
    let a = author.pubkey();
    let i = ix(
        c,
        &[
            (a, true, true),
            (buffer_of(c, &a), false, true),
            (sys(), false, false),
        ],
        xix::write_manifest(offset, part),
    );
    send(c, "ExtWriteManifest", i, &[author])
}

fn publish(c: &mut Chain, author: &Keypair, mid: &[u8; 32], sup: Option<[u8; 32]>) -> SendResult {
    let a = author.pubkey();
    let mut metas = vec![
        (a, true, true),
        (buffer_of(c, &a), false, true),
        (reg_of(c, mid), false, true),
        (sys(), false, false),
    ];
    if let Some(s) = sup {
        metas.push((reg_of(c, &s), false, false));
    }
    let i = ix(c, &metas, xix::publish(sup));
    send(c, "ExtPublish", i, &[author])
}

/// Writes (in two parts when longer than 600 B... or always two parts) and publishes.
fn register(c: &mut Chain, author: &Keypair, bytes: &[u8]) -> ([u8; 32], SendResult) {
    let cut = bytes.len() / 2;
    expect_lands(
        write(c, author, 0, &bytes[..cut]),
        "ExtWriteManifest part 1",
    );
    expect_lands(
        write(c, author, cut as u16, &bytes[cut..]),
        "ExtWriteManifest part 2",
    );
    let mid = manifest_id(bytes);
    let r = publish(c, author, &mid, None);
    (mid, r)
}

fn set_status(c: &mut Chain, who: &Keypair, mid: &[u8; 32], to: u8) -> SendResult {
    let i = ix(
        c,
        &[
            (who.pubkey(), true, false),
            (reg_of(c, mid), false, true),
            (c.program, false, false),
            (c.programdata, false, false),
        ],
        xix::set_status(to),
    );
    send(c, "ExtSetStatus", i, &[who])
}

fn grant(c: &mut Chain, wallet: &Keypair, mid: &[u8; 32], g: &xix::Grant) -> SendResult {
    let w = wallet.pubkey();
    let i = ix(
        c,
        &[
            (w, true, true),
            (reg_of(c, mid), false, false),
            (grant_of(c, &w, mid), false, true),
            (sys(), false, false),
        ],
        xix::grant(g),
    );
    send(c, "ExtGrant", i, &[wallet])
}

#[allow(clippy::too_many_arguments)]
fn call(
    c: &mut Chain,
    w: &World,
    e: &Estate,
    actor: &Keypair,
    mid: &[u8; 32],
    entry: u8,
    args: &[i64],
    seq: u64,
) -> SendResult {
    let wallet = e.wallet.pubkey();
    let i = ix(
        c,
        &[
            (actor.pubkey(), true, false),
            (actor.pubkey(), true, true),
            (w.a.season, false, false),
            (e.citizen, false, true),
            (e.holding, false, true),
            (reg_of(c, mid), false, true),
            (grant_of(c, &wallet, mid), false, true),
            (inst_of(c, &wallet, mid), false, true),
            (sys(), false, false),
        ],
        xix::call(entry, args, seq),
    );
    send(c, "ExtCall", i, &[actor])
}

fn withdraw(c: &mut Chain, e: &Estate, actor: &Keypair, mid: &[u8; 32], seq: u64) -> SendResult {
    let wallet = e.wallet.pubkey();
    let i = ix(
        c,
        &[
            (actor.pubkey(), true, false),
            (e.citizen, false, false),
            (e.holding, false, true),
            (reg_of(c, mid), false, false),
            (grant_of(c, &wallet, mid), false, false),
            (inst_of(c, &wallet, mid), false, true),
        ],
        xix::withdraw(seq),
    );
    send(c, "ExtWithdraw", i, &[actor])
}

// ------------------------------------------------------------ reading state

fn stock(c: &Chain, e: &Estate, r: usize) -> i64 {
    read_kholding(&c.data(&e.holding)).stock_at(c.now)[r]
}

fn read_instance(c: &Chain, a: &Address, nfields: usize) -> (Instance, bool) {
    let d = c.data(a);
    assert_eq!(d.len(), XI::SIZE);
    assert_eq!(&d[..8], &XI::MAGIC);
    let i64_at = |o: usize| i64::from_le_bytes(d[o..o + 8].try_into().unwrap());
    (
        Instance {
            seq: u64::from_le_bytes(d[XI::SEQ..XI::SEQ + 8].try_into().unwrap()),
            fields: (0..nfields).map(|i| i64_at(XI::FIELDS + 8 * i)).collect(),
            escrow: core::array::from_fn(|r| i64_at(XI::ESCROW + 8 * r)),
            head: d[XI::HEAD..XI::HEAD + 32].try_into().unwrap(),
        },
        d[XI::CLOSED] != 0,
    )
}

fn status(c: &Chain, mid: &[u8; 32]) -> u8 {
    c.data(&reg_of(c, mid))[XR::STATUS]
}

fn last_owner_action(c: &Chain, e: &Estate) -> i64 {
    let d = c.data(&e.holding);
    i64::from_le_bytes(
        d[HV::LAST_OWNER_ACTION..HV::LAST_OWNER_ACTION + 8]
            .try_into()
            .unwrap(),
    )
}

/// The `PSX1` record of `kind` in the logs (base64 `Program data:` lines).
fn record(l: &Landed, kind: u8) -> Option<Vec<u8>> {
    use base64::Engine;
    let prefix = base64::engine::general_purpose::STANDARD.encode(xp::LOG_PREFIX);
    l.logs.iter().find_map(|line| {
        let rest = line.strip_prefix("Program data: ")?;
        let mut parts = rest.split(' ');
        if parts.next()? != prefix {
            return None;
        }
        let body = base64::engine::general_purpose::STANDARD
            .decode(parts.next()?)
            .ok()?;
        (body.first() == Some(&kind)).then_some(body)
    })
}

// ------------------------------------------------------------ the world

/// A running version-0x4804 season at the lane's id, with two crafted estates.
fn world() -> (Chain, World, Estate, Estate) {
    let so = ext_so();
    let mut c = Chain::with_program(Build::Release, &so, lane_id());
    let mut p = params_for(&c);
    p.program_version = LANE_VERSION;
    let w = World::with_params(&mut c, 11, p);
    expect_lands(w.announce(&mut c), "AnnounceSeason");
    expect_lands(w.create(&mut c), "CreateSeason");
    expect_lands(w.init_logs(&mut c), "InitBeaconLogs");
    for f in 0..6 {
        expect_lands(w.init_shards(&mut c, f), "InitShards");
    }
    expect_lands(w.consume_genesis(&mut c), "ConsumeGenesisSeed");
    let g = w.genesis_ts();
    if c.now < g {
        c.set_time(g);
    }
    c.advance(3_600);
    let a = w.craft_estate(&mut c, "ext-a", 0, (2, 0), 0);
    let b = w.craft_estate(&mut c, "ext-b", 2, (2, 0), 2);
    w.enrich(&mut c, &a, 200);
    w.enrich(&mut c, &b, 200);
    (c, w, a, b)
}

fn open_grant(c: &Chain) -> xix::Grant {
    let mut per_call = [0i64; RESOURCES];
    per_call[WOOD] = 30_000;
    per_call[ORE] = 30_000;
    let mut budget = [0i64; RESOURCES];
    budget[WOOD] = 40_000;
    budget[ORE] = 40_000;
    xix::Grant {
        entries: 0b011,
        revoked: false,
        calls: 10,
        expires_ts: c.now + 86_400,
        per_call,
        budget,
    }
}

// ------------------------------------------------------------ tests

#[test]
fn the_ext_artefact_carries_its_marker_and_runs_only_at_the_lane_id() {
    let so = ext_so();
    for m in [
        &b"PSF_LOCALNET_EXT_SBF_BUILD"[..],
        b"PSF_LOCALNET_EXPEDITION_SBF_BUILD",
        b"PSF_LOCALNET_CONQUEST_SBF_BUILD",
    ] {
        assert!(contains(&so, m), "{}", String::from_utf8_lossy(m));
    }
    for m in [
        &b"PSF_DEVNET_PLAYABLE_BUILD"[..],
        b"PSF_TEST_BEACON_BUILD",
        b"PSF_ORACLE_BUILD",
        b"PSF_TRACE_BUILD",
        b"PSF_NFT_EXPERIMENTAL_BUILD",
        b"PSF_LOCALNET_COEXIST_SBF_BUILD",
    ] {
        assert!(!contains(&so, m), "{}", String::from_utf8_lossy(m));
    }
    // At an ordinary program id every byte string is refused before routing, the extension tags included.
    let mut c = Chain::with_program(Build::Release, &so, program_id());
    let author = c.funded(b"ext-author-ordinary", 10);
    for t in 0xE8..=0xEDu8 {
        let i = ix(&c, &[(author.pubkey(), true, true)], vec![t, 0, 0]);
        assert_code(send(&mut c, "refused", i, &[&author]), E::BadAddress);
    }
}

#[test]
fn publish_registers_pending_and_refuses_burn_strangers_and_duplicates() {
    let (mut c, _w, _a, _b) = world();
    let author = c.funded(b"ext-author-1", 10);
    let body = box_body(4).encode();
    let bytes = manifest(&author.pubkey(), "deposit box", LANE_VERSION, &body);
    let (mid, r) = register(&mut c, &author, &bytes);
    let l = expect_lands(r, "ExtPublish");
    assert_eq!(
        status(&c, &mid),
        xp::STATUS_PENDING,
        "Q-11B-4 = A: registered, not active"
    );
    assert!(
        c.is_absent(&buffer_of(&c, &author.pubkey())),
        "the buffer is closed"
    );
    let rd = c.data(&reg_of(&c, &mid));
    assert_eq!(rd.len(), XR::size(bytes.len()));
    assert_eq!(&rd[XR::BYTES..], &bytes[..]);
    assert_eq!(&rd[XR::BODY_ID..XR::BODY_ID + 32], &box_body(4).id());
    let rec = record(&l, xp::REC_PUBLISHED).expect("EXT_PUBLISHED record");
    assert_eq!(&rec[1..33], &mid);

    // The same bytes again: AlreadyRegistered.
    let (_, r) = register(&mut c, &author, &bytes);
    assert_ext(r, ExtError::AlreadyRegistered);

    // Burn (0x06) is not in v1 (Q-11B-2 = A): refused at publication, whatever else the body says.
    let mut burn = body.clone();
    // entry 1's Release op code (0x05) → 0x06: find the last op byte 0x05 followed by the wood index.
    let at = (0..burn.len() - 1)
        .rev()
        .find(|&i| burn[i] == 0x05 && burn[i + 1] == WOOD as u8)
        .unwrap();
    burn[at] = 0x06;
    let (_, r) = register(
        &mut c,
        &author,
        &manifest(&author.pubkey(), "burner", LANE_VERSION, &burn),
    );
    assert_ext(r, ExtError::NotInSlice);

    // A manifest naming another author cannot be published by this signer.
    let other = c.funded(b"ext-author-2", 10);
    let (_, r) = register(
        &mut c,
        &author,
        &manifest(&other.pubkey(), "forged", LANE_VERSION, &body),
    );
    assert_ext(r, ExtError::NotSigned);

    // An update names the old id; only its author may (NotAuthor otherwise).
    let v2 = manifest(&other.pubkey(), "box v2", LANE_VERSION, &body);
    let cut = v2.len() / 2;
    expect_lands(write(&mut c, &other, 0, &v2[..cut]), "write");
    expect_lands(write(&mut c, &other, cut as u16, &v2[cut..]), "write");
    assert_ext(
        publish(&mut c, &other, &manifest_id(&v2), Some(mid)),
        ExtError::NotAuthor,
    );
    let v2a = manifest(&author.pubkey(), "box v2", LANE_VERSION, &body);
    let cut = v2a.len() / 2;
    expect_lands(write(&mut c, &author, 0, &v2a[..cut]), "write");
    expect_lands(write(&mut c, &author, cut as u16, &v2a[cut..]), "write");
    let mid2 = manifest_id(&v2a);
    expect_lands(
        publish(&mut c, &author, &mid2, Some(mid)),
        "ExtPublish supersedes",
    );
    let rd = c.data(&reg_of(&c, &mid2));
    assert_eq!(&rd[XR::SUPERSEDES..XR::SUPERSEDES + 32], &mid);

    // Parts must follow each other: a gap is refused.
    expect_lands(write(&mut c, &other, 0, &[1, 2, 3]), "write");
    assert_ext(write(&mut c, &other, 5, &[4]), ExtError::BadData);
}

#[test]
fn only_the_operator_activates_and_revocation_is_final() {
    let (mut c, _w, _a, _b) = world();
    let author = c.funded(b"ext-author-3", 10);
    let bytes = manifest(&author.pubkey(), "box", LANE_VERSION, &box_body(4).encode());
    let (mid, r) = register(&mut c, &author, &bytes);
    expect_lands(r, "ExtPublish");
    let stranger = c.funded(b"ext-stranger", 10);
    let operator = c.upgrade_authority.insecure_clone();
    c.airdrop(&operator.pubkey(), 1_000_000_000);
    assert_ext(
        set_status(&mut c, &author, &mid, xp::STATUS_ACTIVE),
        ExtError::BadStatus,
    );
    assert_ext(
        set_status(&mut c, &stranger, &mid, xp::STATUS_PAUSED),
        ExtError::NotSigned,
    );
    assert_ext(
        set_status(&mut c, &operator, &mid, xp::STATUS_PENDING),
        ExtError::BadStatus,
    );
    let l = expect_lands(
        set_status(&mut c, &operator, &mid, xp::STATUS_ACTIVE),
        "operator activates",
    );
    assert_eq!(status(&c, &mid), xp::STATUS_ACTIVE);
    let rec = record(&l, xp::REC_STATUS).expect("EXT_STATUS record");
    assert_eq!((&rec[1..33], rec[33]), (&mid[..], xp::STATUS_ACTIVE));
    expect_lands(
        set_status(&mut c, &author, &mid, xp::STATUS_PAUSED),
        "author pauses",
    );
    assert_ext(
        set_status(&mut c, &author, &mid, xp::STATUS_ACTIVE),
        ExtError::BadStatus,
    );
    expect_lands(
        set_status(&mut c, &operator, &mid, xp::STATUS_ACTIVE),
        "operator re-activates",
    );
    expect_lands(
        set_status(&mut c, &author, &mid, xp::STATUS_REVOKED),
        "author revokes",
    );
    for to in [xp::STATUS_ACTIVE, xp::STATUS_PAUSED, xp::STATUS_REVOKED] {
        assert_ext(set_status(&mut c, &operator, &mid, to), ExtError::Revoked);
    }
}

#[test]
fn call_and_withdraw_end_to_end() {
    let (mut c, w, a, _b) = world();
    let author = c.funded(b"ext-author-4", 10);
    let body = box_body(4);
    let bytes = manifest(
        &author.pubkey(),
        "deposit box",
        LANE_VERSION,
        &body.encode(),
    );
    let (mid, r) = register(&mut c, &author, &bytes);
    expect_lands(r, "ExtPublish");
    let operator = c.upgrade_authority.insecure_clone();
    c.airdrop(&operator.pubkey(), 1_000_000_000);
    let inst = inst_of(&c, &a.wallet.pubkey(), &mid);

    // Pending: no call.
    assert_ext(
        call(&mut c, &w, &a, &a.wallet, &mid, 0, &[20_000], 0),
        ExtError::NotActive,
    );
    expect_lands(
        set_status(&mut c, &operator, &mid, xp::STATUS_ACTIVE),
        "activate",
    );
    // Active, no grant.
    assert_ext(
        call(&mut c, &w, &a, &a.wallet, &mid, 0, &[20_000], 0),
        ExtError::NoGrant,
    );
    let g = open_grant(&c);
    let l = expect_lands(grant(&mut c, &a.wallet, &mid, &g), "ExtGrant");
    assert!(record(&l, xp::REC_GRANT).is_some());
    // The grant does not allow entry 2.
    assert_ext(
        call(&mut c, &w, &a, &a.wallet, &mid, 2, &[1_000], 0),
        ExtError::GrantRefused,
    );
    // The rules refuse (Require x ≥ 1): nothing written, no instance.
    assert_ext(
        call(&mut c, &w, &a, &a.wallet, &mid, 0, &[0], 0),
        ExtError::RulesRefuse,
    );
    assert!(c.is_absent(&inst));

    // deposit(20 wood): the program writes exactly what the kernel computes on the pre-state.
    let pre = read_kholding(&c.data(&a.holding));
    let dormancy = last_owner_action(&c, &a);
    let want = fx::run(&body, 0, &[20_000], c.now, &Instance::fresh(&body), &pre).unwrap();
    let wood0 = stock(&c, &a, WOOD);
    let l = expect_lands(
        call(&mut c, &w, &a, &a.wallet, &mid, 0, &[20_000], 0),
        "ExtCall deposit",
    );
    let (got, closed) = read_instance(&c, &inst, 1);
    assert_eq!(
        got, want.instance,
        "instance (head included) = effects::run"
    );
    assert!(!closed);
    assert_eq!(got.escrow[WOOD], 20_000);
    assert_eq!(got.fields, vec![1]);
    assert_eq!(stock(&c, &a, WOOD), wood0 - 20_000);
    assert_eq!(
        read_kholding(&c.data(&a.holding)).stock_at(c.now),
        want.holding.stock_at(c.now)
    );
    assert_eq!(
        last_owner_action(&c, &a),
        dormancy,
        "Q-11B-3 = A: not an owner action"
    );
    assert_eq!(
        &c.data(&inst)[XI::BODY_ID..XI::BODY_ID + 32],
        &body.id(),
        "the instance names the kernel body id"
    );
    let rec = record(&l, xp::REC_RECEIPT).expect("EXT_RECEIPT record");
    assert_eq!(&rec[1..33], &mid);
    assert_eq!(&rec[rec.len() - 64..rec.len() - 32], &want.instance.head);
    assert_eq!(
        &rec[rec.len() - 32..],
        &want.instance.state_hash(&body.id())
    );
    let rd = c.data(&reg_of(&c, &mid));
    assert_eq!(
        u32::from_le_bytes(rd[XR::CREATED..XR::CREATED + 4].try_into().unwrap()),
        1
    );
    // Conservation: Holding + escrow.
    assert_eq!(stock(&c, &a, WOOD) + got.escrow[WOOD], wood0);

    // The same seq again: SeqMismatch (applied before).
    assert_ext(
        call(&mut c, &w, &a, &a.wallet, &mid, 0, &[1_000], 0),
        ExtError::SeqMismatch,
    );
    // A seq ahead: SeqMismatch too.
    assert_ext(
        call(&mut c, &w, &a, &a.wallet, &mid, 0, &[1_000], 5),
        ExtError::SeqMismatch,
    );
    // 25 wood > the 20 left of the 40 budget: GrantRefused (per call 30 would allow it).
    assert_ext(
        call(&mut c, &w, &a, &a.wallet, &mid, 0, &[25_000], 1),
        ExtError::GrantRefused,
    );
    // Above the manifest's pay cap: the rules refuse before the grant is asked.
    assert_ext(
        call(&mut c, &w, &a, &a.wallet, &mid, 0, &[60_000], 1),
        ExtError::RulesRefuse,
    );
    // take(5 wood) back through the manifest's own entry.
    expect_lands(
        call(&mut c, &w, &a, &a.wallet, &mid, 1, &[5_000], 1),
        "ExtCall take",
    );
    let (got, _) = read_instance(&c, &inst, 1);
    assert_eq!((got.seq, got.escrow[WOOD]), (2, 15_000));
    assert_eq!(stock(&c, &a, WOOD) + got.escrow[WOOD], wood0);

    // The exit is closed while the extension is active and the grant live.
    assert_ext(
        withdraw(&mut c, &a, &a.wallet, &mid, 2),
        ExtError::ExitNotOpen,
    );
    // The operator pauses: calls stop, the exit opens.
    expect_lands(
        set_status(&mut c, &operator, &mid, xp::STATUS_PAUSED),
        "pause",
    );
    assert_ext(
        call(&mut c, &w, &a, &a.wallet, &mid, 1, &[1_000], 2),
        ExtError::Paused,
    );

    // The user's session key (live) withdraws; a stranger cannot.
    let session = c.funded(b"ext-session-a", 1);
    let exp = c.now + 3_600;
    c.edit(&a.citizen, |d| {
        d[C::SESSION..C::SESSION + 32].copy_from_slice(session.pubkey().as_ref());
        d[C::SESSION_EXPIRY..C::SESSION_EXPIRY + 8].copy_from_slice(&exp.to_le_bytes());
    });
    let stranger = c.funded(b"ext-stranger-w", 1);
    assert_ext(
        withdraw(&mut c, &a, &stranger, &mid, 2),
        ExtError::NotSigned,
    );
    let pre = read_kholding(&c.data(&a.holding));
    let (start, _) = read_instance(&c, &inst, 1);
    let (want_inst, want_hold, step) = ve_withdraw(&body.id(), c.now, &start, &pre);
    let l = expect_lands(
        withdraw(&mut c, &a, &session, &mid, 2),
        "ExtWithdraw by session",
    );
    let (got, closed) = read_instance(&c, &inst, 1);
    assert!(closed, "Q-11B2-4 = B: the account stays, closed = 1");
    assert_eq!(
        got, want_inst,
        "the exit = VE's transcription (head = the exit step's hash)"
    );
    assert_eq!(got.head, step.hash());
    assert_eq!(got.escrow, [0; RESOURCES]);
    assert_eq!(stock(&c, &a, WOOD), wood0, "the whole escrow is back");
    assert_eq!(
        read_kholding(&c.data(&a.holding)).stock_at(c.now),
        want_hold.stock_at(c.now)
    );
    let rec = record(&l, xp::REC_RECEIPT).expect("exit receipt");
    assert_eq!(rec[1 + 32 * 4], xp::WITHDRAW_ENTRY);
    assert_eq!(last_owner_action(&c, &a), dormancy);

    // No second exit; no call after it, even once active again.
    assert_ext(
        withdraw(&mut c, &a, &a.wallet, &mid, 3),
        ExtError::InstanceClosed,
    );
    assert_ext(
        withdraw(&mut c, &a, &a.wallet, &mid, 2),
        ExtError::SeqMismatch,
    );
    expect_lands(
        set_status(&mut c, &operator, &mid, xp::STATUS_ACTIVE),
        "re-activate",
    );
    assert_ext(
        call(&mut c, &w, &a, &a.wallet, &mid, 0, &[1_000], 3),
        ExtError::InstanceClosed,
    );
}

/// The verifier VE's exit (`frontier-node/crates/verify/src/ext_effects.rs` `run_withdraw`), on the kernel types.
fn ve_withdraw(
    id: &[u8; 32],
    now: i64,
    inst: &Instance,
    holding: &permutation_rules::frontier::holding::Holding,
) -> (
    Instance,
    permutation_rules::frontier::holding::Holding,
    Step,
) {
    let before = holding.stock_at(now);
    let mut h = holding.clone();
    let mut st = inst.clone();
    for (r, e) in inst.escrow.iter().enumerate() {
        if *e > 0 {
            h.credit(now, Resource::ALL[r], *e).unwrap();
        }
        st.escrow[r] = 0;
    }
    h.settle(now).unwrap();
    let after = h.stock_at(now);
    st.seq = inst.seq + 1;
    let step = Step {
        prev: inst.head,
        entry: xp::WITHDRAW_ENTRY,
        args: Vec::new(),
        now_ts: now,
        seq: inst.seq,
        holding_delta: core::array::from_fn(|r| after[r] - before[r]),
        escrow_delta: core::array::from_fn(|r| -inst.escrow[r]),
        post_state: st.content_hash(id),
    };
    st.head = step.hash();
    (st, h, step)
}

#[test]
fn the_exit_opens_when_the_grant_ends_and_the_cap_counts_instances() {
    let (mut c, w, a, b) = world();
    let author = c.funded(b"ext-author-5", 10);
    let body = box_body(1);
    let bytes = manifest(&author.pubkey(), "one box", LANE_VERSION, &body.encode());
    let (mid, r) = register(&mut c, &author, &bytes);
    expect_lands(r, "ExtPublish");
    let operator = c.upgrade_authority.insecure_clone();
    c.airdrop(&operator.pubkey(), 1_000_000_000);
    expect_lands(
        set_status(&mut c, &operator, &mid, xp::STATUS_ACTIVE),
        "activate",
    );
    let g = open_grant(&c);
    expect_lands(grant(&mut c, &a.wallet, &mid, &g), "grant a");
    expect_lands(grant(&mut c, &b.wallet, &mid, &g), "grant b");
    let wood0 = stock(&c, &a, WOOD);
    expect_lands(
        call(&mut c, &w, &a, &a.wallet, &mid, 0, &[10_000], 0),
        "a deposits",
    );
    // max_instances = 1: b's first call would create a second instance.
    assert_ext(
        call(&mut c, &w, &b, &b.wallet, &mid, 0, &[10_000], 0),
        ExtError::InstanceCap,
    );
    // a cannot use b's holding.
    let i = ix(
        &c,
        &[
            (a.wallet.pubkey(), true, false),
            (a.wallet.pubkey(), true, true),
            (w.a.season, false, false),
            (a.citizen, false, true),
            (b.holding, false, true),
            (reg_of(&c, &mid), false, true),
            (grant_of(&c, &a.wallet.pubkey(), &mid), false, true),
            (inst_of(&c, &a.wallet.pubkey(), &mid), false, true),
            (sys(), false, false),
        ],
        xix::call(0, &[1_000], 1),
    );
    assert_ext(
        send(&mut c, "ExtCall foreign holding", i, &[&a.wallet]),
        ExtError::NotOwner,
    );
    // The user revokes the grant (wallet only): calls stop and the exit opens although the extension is active.
    let mut revoked = g;
    revoked.revoked = true;
    expect_lands(grant(&mut c, &a.wallet, &mid, &revoked), "revoke grant");
    assert_ext(
        call(&mut c, &w, &a, &a.wallet, &mid, 0, &[1_000], 1),
        ExtError::GrantRefused,
    );
    expect_lands(
        withdraw(&mut c, &a, &a.wallet, &mid, 1),
        "ExtWithdraw after the grant ended",
    );
    assert_eq!(stock(&c, &a, WOOD), wood0);
    // A session key cannot write the wallet's grant (it would only write a grant of its own key).
    let session = c.funded(b"ext-session-b", 1);
    expect_lands(grant(&mut c, &session, &mid, &g), "a session's own grant");
    assert!(c.is_absent(&inst_of(&c, &session.pubkey(), &mid)));
    let gd = c.data(&grant_of(&c, &a.wallet.pubkey(), &mid));
    assert_eq!(gd[xp::grant::REVOKED], 1, "the wallet's grant is untouched");
}

#[test]
fn a_manifest_pinned_to_another_core_never_runs_and_its_escrow_is_never_stuck() {
    let (mut c, w, a, _b) = world();
    let author = c.funded(b"ext-author-6", 10);
    let body = box_body(4);
    // Pinned to the S1 program (version 4), not this lane (0x4804).
    let bytes = manifest(&author.pubkey(), "old core", 4, &body.encode());
    let (mid, r) = register(&mut c, &author, &bytes);
    expect_lands(r, "ExtPublish");
    let operator = c.upgrade_authority.insecure_clone();
    c.airdrop(&operator.pubkey(), 1_000_000_000);
    expect_lands(
        set_status(&mut c, &operator, &mid, xp::STATUS_ACTIVE),
        "activate",
    );
    let g = open_grant(&c);
    expect_lands(grant(&mut c, &a.wallet, &mid, &g), "grant");
    assert_ext(
        call(&mut c, &w, &a, &a.wallet, &mid, 0, &[1_000], 0),
        ExtError::CoreVersion,
    );
    // Nothing to withdraw (no instance was ever created).
    assert_ext(
        withdraw(&mut c, &a, &a.wallet, &mid, 0),
        ExtError::InstanceClosed,
    );
}
