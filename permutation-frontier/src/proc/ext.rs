//! **⑪(b) declarative extensions, slice 5 (feature
//! `ext-lane-experimental`; on SBF only in the isolated localnet lane
//! `localnet-ext-sbf`, program id `[0x45; 32]`, never deployable)**: the
//! six extension instructions on 0xE8–0xED over the rules kernel's ONE
//! interpreter (`permutation_rules::frontier::effects::run`). Bytes:
//! `frontier_abi::ext_lane`; plan: `docs/design/extensions/item11b-plan.md`
//! §6.5; the host model this follows: `workstreams/11-extensions/ext-kernel`
//! (`host.rs`, `registry.rs`, `grant.rs`, `exec.rs`).
//!
//! * **ExtWriteManifest** 0xE8 `[author s,w] [buffer w] [system]`: writes a
//!   part of a manifest into the author's buffer (`xb‖author`, created on
//!   the first write, paid by the author). Offset 0 starts the manifest
//!   over.
//! * **ExtPublish** 0xE9 `[author s,w] [buffer w] [registration w] [system]
//!   ([old registration r])`: the buffer's bytes are a `WXM1` manifest whose
//!   author is the signer and whose body the kernel decodes (closed
//!   vocabulary; Burn/Emit refused `NotInSlice`, Q-11B-2 = A). Creates the
//!   registration `xr‖manifest id` in status **Pending** (Q-11B-4 = A:
//!   anyone registers, the operator activates), closes the buffer.
//! * **ExtSetStatus** 0xEA `[signer s] [registration w] [program r]
//!   [programdata r]`: the operator (the program's upgrade authority, the
//!   key that announces Seasons, I-51) sets Active / Paused / Revoked; the
//!   author may only pause or revoke its own. Revocation is final; nothing
//!   goes back to Pending.
//! * **ExtGrant** 0xEB `[wallet s,w] [season r] [registration r] [grant w]
//!   [system]`: the user's permission `xg‖le64(season id)‖wallet‖id`
//!   (entries, per-call and total caps, calls, expiry, revoked), written
//!   only by the wallet (a session key signs for its own key, which is no
//!   Citizen's wallet). The Season is read at its recomputed PDA in any
//!   status (a revocation is never blocked by the world's state).
//! * **ExtCall** 0xEC `[actor s] [payer s,w] [season r] [citizen w] [holding
//!   w] [registration w] [grant w] [instance w] [system]`: the player
//!   prologue (wallet or live session, Running Season, action bucket), then
//!   ext-kernel `Host::call`'s checks in its order, then `effects::run` on
//!   the caller's own Holding after the tier-aware settle. **Not an owner
//!   action** (Q-11B-3 = A): the dormancy clock is not touched. The
//!   instance `xi‖le64(season id)‖wallet‖id` is created on the first call
//!   (payer pays its rent; `max_instances` caps the count ever created).
//! * **ExtWithdraw** 0xED `[actor s] [citizen r] [holding w] [registration
//!   r] [grant r] [instance w]`: the core-defined exit (ext-kernel
//!   `run_withdraw`, transcribed as the verifier's VE does): open when the
//!   registration is not Active, the grant ended or the core changed; no
//!   Season status is read (an exit is never closed by the world's state,
//!   r4). The whole escrow back to the caller's Holding, the instance's
//!   `closed` byte set (Q-11B2-4 = B: never closed as an account).
//!
//! **One world each (Q-VPR560-1 = A, r0ze 12-07 18:57):** the grant and the
//! instance carry the Season id in their seeds, and ExtCall / ExtWithdraw
//! derive both from the Season of the Citizen and Holding they act on. So an
//! escrow locked from a Holding of Season S is only ever released into a
//! Holding of Season S, and a grant given for Season S authorises nothing in
//! another world on the same program. Registrations stay program-wide (a
//! manifest is content; the operator activates it for the program).
//!
//! Each accepted instruction logs one `PSX1` record (`ext_lane::REC_*`):
//! a local form, not a PS2 record (no entity chain; the PS2 kinds are part
//! of the world-4 build).

extern crate alloc;

use alloc::vec::Vec;

use solana_program::{
    account_info::AccountInfo, log::sol_log_data, program_error::ProgramError, pubkey::Pubkey,
};

use frontier_abi::ext_lane::{
    self as xp, buffer as XB, grant as XG, instance as XI, ix as xix, manifest as XM,
    registration as XR, ExtError,
};
use frontier_abi::v2::layout::player::{citizen as C, holding as HV};
use frontier_abi::v2::layout::AccountKind as K2;
use permutation_rules::frontier::effects::{self as fx, Body, EffectError, Instance, Step};
use permutation_rules::frontier::holding::{Holding as KHolding, Resource, RESOURCES};
use permutation_rules::hash::sha256;

use super::holding::{
    live, owned_holding, player_as, read_holding, settle_tiered, terrain_ore, write_holding,
};
use crate::error::BAD_ACCOUNT;
use crate::init;
use crate::layout::holding as H1;
use crate::prologue::{self, key};
use crate::{FrontierError, R};

fn err(e: ExtError) -> crate::Error {
    ProgramError::Custom(e.code()).into()
}

/// The rules' refusal: `RulesRefuse` with the kernel's code logged as the
/// sub-code (as `error::kernel` does for its own codes).
fn rules(e: EffectError) -> crate::Error {
    solana_program::log::sol_log_64(
        crate::error::SUB_TAG,
        ExtError::RulesRefuse.code() as u64,
        e as u64,
        0,
        0,
    );
    if e == EffectError::NotInSlice {
        return err(ExtError::NotInSlice);
    }
    err(ExtError::RulesRefuse)
}

/// Routes the extension tags.
pub fn dispatch(p: &Pubkey, a: &[AccountInfo], d: &[u8]) -> R<()> {
    match d.first().copied() {
        Some(xp::TAG_WRITE_MANIFEST) => write_manifest(p, a, d),
        Some(xp::TAG_PUBLISH) => publish(p, a, d),
        Some(xp::TAG_SET_STATUS) => set_status(p, a, d),
        Some(xp::TAG_GRANT) => grant(p, a, d),
        Some(xp::TAG_CALL) => call(p, a, d),
        Some(xp::TAG_WITHDRAW) => withdraw(p, a, d),
        _ => Err(FrontierError::BadData.into()),
    }
}

// ------------------------------------------------------------ helpers

fn signer(ai: &AccountInfo) -> R<()> {
    if ai.is_signer {
        Ok(())
    } else {
        Err(err(ExtError::NotSigned))
    }
}

fn writable(ai: &AccountInfo) -> R<()> {
    if ai.is_writable {
        Ok(())
    } else {
        Err(BAD_ACCOUNT)
    }
}

fn pda(seeds: &[&[u8]], p: &Pubkey) -> R<Pubkey> {
    Pubkey::try_find_program_address(seeds, p)
        .map(|x| x.0)
        .ok_or(BAD_ACCOUNT)
}

/// The grant's seeds: `xg‖le64(season id)‖wallet‖manifest id`.
fn grant_seeds<'a>(season: &'a [u8; 8], wallet: &'a [u8; 32], mid: &'a [u8; 32]) -> [&'a [u8]; 4] {
    [xp::SEED_GRANT, season, wallet, mid]
}

/// The instance's seeds: `xi‖le64(season id)‖wallet‖manifest id`.
fn inst_seeds<'a>(season: &'a [u8; 8], wallet: &'a [u8; 32], mid: &'a [u8; 32]) -> [&'a [u8]; 4] {
    [xp::SEED_INSTANCE, season, wallet, mid]
}

fn expect_pda(ai: &AccountInfo, seeds: &[&[u8]], p: &Pubkey) -> R<()> {
    if *ai.key != pda(seeds, p)? {
        return Err(FrontierError::BadAddress.into());
    }
    Ok(())
}

/// A program-owned extension account with `magic` (`None` when absent).
fn present(ai: &AccountInfo, p: &Pubkey, magic: &[u8; 8]) -> R<bool> {
    if init::is_absent(ai) {
        return Ok(false);
    }
    let d = ai.try_borrow_data()?;
    if ai.owner != p || d.get(..8) != Some(&magic[..]) {
        return Err(BAD_ACCOUNT);
    }
    Ok(true)
}

fn put_i64s(d: &mut [u8], at: usize, v: &[i64; RESOURCES]) {
    for (i, x) in v.iter().enumerate() {
        d[at + 8 * i..at + 8 * i + 8].copy_from_slice(&x.to_le_bytes());
    }
}

fn get_i64s(d: &[u8], at: usize) -> R<[i64; RESOURCES]> {
    let mut o = [0i64; RESOURCES];
    for (i, x) in o.iter_mut().enumerate() {
        *x = xp::rd_i64(d, at + 8 * i).ok_or(BAD_ACCOUNT)?;
    }
    Ok(o)
}

fn log(kind: u8, body: &[&[u8]]) {
    let mut b = Vec::with_capacity(1 + body.iter().map(|x| x.len()).sum::<usize>());
    b.push(kind);
    for x in body {
        b.extend_from_slice(x);
    }
    sol_log_data(&[xp::LOG_PREFIX, &b]);
}

/// Moves every lamport of a program-owned account to `to` and leaves the
/// address absent (System-owned, no data).
fn close(acct: &AccountInfo, to: &AccountInfo) -> R<()> {
    let l = acct.lamports();
    **to.try_borrow_mut_lamports()? = to.lamports().checked_add(l).ok_or(crate::error::OVERFLOW)?;
    **acct.try_borrow_mut_lamports()? = 0;
    acct.resize(0)?;
    acct.assign(&init::SYSTEM);
    Ok(())
}

/// What a registration says.
struct Reg {
    manifest_id: [u8; 32],
    author: [u8; 32],
    status: u8,
    created: u32,
    program_version: u16,
    ruleset_hash: [u8; 32],
    body_bytes: Vec<u8>,
    body_id: [u8; 32],
}

fn read_reg(ai: &AccountInfo, p: &Pubkey) -> R<Reg> {
    if !present(ai, p, &XR::MAGIC)? {
        return Err(err(ExtError::NotRegistered));
    }
    let d = ai.try_borrow_data()?;
    let len = xp::rd_u16(&d, XR::LEN).ok_or(BAD_ACCOUNT)? as usize;
    let bytes = d.get(XR::BYTES..XR::BYTES + len).ok_or(BAD_ACCOUNT)?;
    let h = XM::header(bytes).ok_or(BAD_ACCOUNT)?;
    Ok(Reg {
        manifest_id: xp::rd_32(&d, XR::MANIFEST_ID).ok_or(BAD_ACCOUNT)?,
        author: xp::rd_32(&d, XR::AUTHOR).ok_or(BAD_ACCOUNT)?,
        status: d[XR::STATUS],
        created: xp::rd_u32(&d, XR::CREATED).ok_or(BAD_ACCOUNT)?,
        program_version: h.program_version,
        ruleset_hash: h.ruleset_hash,
        body_bytes: bytes[h.body_at..].to_vec(),
        body_id: xp::rd_32(&d, XR::BODY_ID).ok_or(BAD_ACCOUNT)?,
    })
}

/// The manifest pins this program's core (ext-kernel `m.core == self.core`).
fn core_matches(r: &Reg) -> bool {
    r.program_version == crate::PROGRAM_VERSION && r.ruleset_hash == crate::RULESET_HASH
}

#[derive(Clone, Copy)]
struct GrantRec {
    entries: u8,
    revoked: bool,
    calls_left: u32,
    expires_ts: i64,
    per_call: [i64; RESOURCES],
    budget: [i64; RESOURCES],
}

fn read_grant(ai: &AccountInfo, p: &Pubkey) -> R<Option<GrantRec>> {
    if !present(ai, p, &XG::MAGIC)? {
        return Ok(None);
    }
    let d = ai.try_borrow_data()?;
    Ok(Some(GrantRec {
        entries: d[XG::ENTRIES],
        revoked: d[XG::REVOKED] != 0,
        calls_left: xp::rd_u32(&d, XG::CALLS_LEFT).ok_or(BAD_ACCOUNT)?,
        expires_ts: xp::rd_i64(&d, XG::EXPIRES_TS).ok_or(BAD_ACCOUNT)?,
        per_call: get_i64s(&d, XG::PER_CALL)?,
        budget: get_i64s(&d, XG::BUDGET)?,
    }))
}

/// ext-kernel `Grant::authorize` (the grant already names this wallet and
/// manifest by its address).
fn authorize(g: &GrantRec, entry: u8, now: i64) -> R<()> {
    if g.revoked
        || now >= g.expires_ts
        || entry >= 8
        || g.entries & (1 << entry) == 0
        || g.calls_left == 0
    {
        return Err(err(ExtError::GrantRefused));
    }
    Ok(())
}

/// The kernel instance and the account's extra fields.
struct Inst {
    inst: Instance,
    closed: bool,
}

fn read_inst(ai: &AccountInfo, p: &Pubkey, nfields: usize) -> R<Option<Inst>> {
    if !present(ai, p, &XI::MAGIC)? {
        return Ok(None);
    }
    let d = ai.try_borrow_data()?;
    let mut fields = Vec::with_capacity(nfields);
    for i in 0..nfields {
        fields.push(xp::rd_i64(&d, XI::FIELDS + 8 * i).ok_or(BAD_ACCOUNT)?);
    }
    Ok(Some(Inst {
        inst: Instance {
            seq: xp::rd_u64(&d, XI::SEQ).ok_or(BAD_ACCOUNT)?,
            fields,
            escrow: get_i64s(&d, XI::ESCROW)?,
            head: xp::rd_32(&d, XI::HEAD).ok_or(BAD_ACCOUNT)?,
        },
        closed: d[XI::CLOSED] != 0,
    }))
}

fn write_inst(d: &mut [u8], body_id: &[u8; 32], owner: &[u8; 32], s: &Instance, closed: bool) {
    d[..8].copy_from_slice(&XI::MAGIC);
    d[XI::BODY_ID..XI::BODY_ID + 32].copy_from_slice(body_id);
    d[XI::OWNER..XI::OWNER + 32].copy_from_slice(owner);
    d[XI::SEQ..XI::SEQ + 8].copy_from_slice(&s.seq.to_le_bytes());
    d[XI::FIELDS..XI::ESCROW].fill(0);
    for (i, f) in s.fields.iter().enumerate() {
        d[XI::FIELDS + 8 * i..XI::FIELDS + 8 * i + 8].copy_from_slice(&f.to_le_bytes());
    }
    put_i64s(d, XI::ESCROW, &s.escrow);
    d[XI::HEAD..XI::HEAD + 32].copy_from_slice(&s.head);
    d[XI::CLOSED] = closed as u8;
}

/// The caller's Holding as the kernel sees it, settled (tier-aware) at
/// `now` but NOT touched: an extension call is not an owner action
/// (Q-11B-3 = A).
fn settled(holding: &AccountInfo, now: i64) -> R<KHolding> {
    let hd = holding.try_borrow_data()?;
    let mut h = read_holding(&hd)?;
    settle_tiered(&mut h, now, terrain_ore(&hd)?)?;
    Ok(h)
}

fn i64s_bytes(v: &[i64; RESOURCES]) -> [u8; 8 * RESOURCES] {
    let mut b = [0u8; 8 * RESOURCES];
    put_i64s(&mut b, 0, v);
    b
}

/// The receipt record (`REC_RECEIPT`): what was signed and what the core
/// did, enough for the verifier's VE (call record + step).
#[allow(clippy::too_many_arguments)]
fn receipt(
    manifest_id: &[u8; 32],
    wallet: &[u8; 32],
    holding: &[u8; 32],
    actor: &[u8; 32],
    entry: u8,
    args: &[i64],
    seq: u64,
    now: i64,
    o: (&[i64; RESOURCES], &[i64; RESOURCES], &[i64; RESOURCES]),
    post: &Instance,
    body_id: &[u8; 32],
) {
    let mut a = Vec::with_capacity(1 + 8 * args.len());
    a.push(args.len() as u8);
    for x in args {
        a.extend_from_slice(&x.to_le_bytes());
    }
    log(
        xp::REC_RECEIPT,
        &[
            manifest_id,
            wallet,
            holding,
            actor,
            &[entry],
            &a,
            &seq.to_le_bytes(),
            &now.to_le_bytes(),
            &i64s_bytes(o.0),
            &i64s_bytes(o.1),
            &i64s_bytes(o.2),
            &post.head,
            &post.state_hash(body_id),
        ],
    );
}

// ------------------------------------------------------------ 0xE8 ExtWriteManifest

fn write_manifest(p: &Pubkey, a: &[AccountInfo], d: &[u8]) -> R<()> {
    let x = xix::decode_write_manifest(d).ok_or(err(ExtError::BadData))?;
    let [author, buffer, _system] = a else {
        return Err(FrontierError::TooManyAccounts.into());
    };
    signer(author)?;
    writable(author)?;
    writable(buffer)?;
    let ak = key(author);
    let seeds: [&[u8]; 2] = [xp::SEED_BUFFER, &ak];
    expect_pda(buffer, &seeds, p)?;
    let end = x.offset as usize + x.bytes.len();
    if end > XM::MAX_BYTES {
        return Err(err(ExtError::BadData));
    }
    if !present(buffer, p, &XB::MAGIC)? {
        if x.offset != 0 {
            return Err(err(ExtError::BadData));
        }
        init::init_nft_pda(author, buffer, &seeds, XB::SIZE, p)?;
    }
    let mut b = buffer.try_borrow_mut_data()?;
    let len = if x.offset == 0 {
        0
    } else {
        xp::rd_u16(&b, XB::LEN).ok_or(BAD_ACCOUNT)? as usize
    };
    // Parts are written in order: each starts where the last ended.
    if x.offset as usize != len {
        return Err(err(ExtError::BadData));
    }
    b[..8].copy_from_slice(&XB::MAGIC);
    b[XB::AUTHOR..XB::AUTHOR + 32].copy_from_slice(&ak);
    b[XB::BYTES + len..XB::BYTES + end].copy_from_slice(x.bytes);
    b[XB::LEN..XB::LEN + 2].copy_from_slice(&(end as u16).to_le_bytes());
    Ok(())
}

// ------------------------------------------------------------ 0xE9 ExtPublish

fn publish(p: &Pubkey, a: &[AccountInfo], d: &[u8]) -> R<()> {
    let supersedes = xix::decode_publish(d).ok_or(err(ExtError::BadData))?;
    let (author, buffer, reg_ai, old) = match (a, supersedes) {
        ([author, buffer, reg, _system], None) => (author, buffer, reg, None),
        ([author, buffer, reg, _system, old], Some(_)) => (author, buffer, reg, Some(old)),
        _ => return Err(FrontierError::TooManyAccounts.into()),
    };
    signer(author)?;
    writable(author)?;
    writable(buffer)?;
    writable(reg_ai)?;
    let ak = key(author);
    expect_pda(buffer, &[xp::SEED_BUFFER, &ak], p)?;
    if !present(buffer, p, &XB::MAGIC)? {
        return Err(err(ExtError::BadManifest));
    }
    let bytes = {
        let b = buffer.try_borrow_data()?;
        let len = xp::rd_u16(&b, XB::LEN).ok_or(BAD_ACCOUNT)? as usize;
        b.get(XB::BYTES..XB::BYTES + len)
            .ok_or(BAD_ACCOUNT)?
            .to_vec()
    };
    let h = XM::header(&bytes).ok_or(err(ExtError::BadManifest))?;
    if core::str::from_utf8(&bytes[73..h.body_at]).is_err() {
        return Err(err(ExtError::BadManifest));
    }
    if h.author != ak {
        return Err(err(ExtError::NotSigned));
    }
    // The ONE decoder: closed vocabulary, canonical bytes, the static check.
    let body = match Body::decode(&bytes[h.body_at..]) {
        Ok(b) => b,
        Err(EffectError::NotInSlice) => return Err(err(ExtError::NotInSlice)),
        Err(_) => return Err(err(ExtError::BadManifest)),
    };
    let mid = sha256(&[XM::ID_DOMAIN, &bytes]);
    expect_pda(reg_ai, &[xp::SEED_REGISTRATION, &mid], p)?;
    if !init::is_absent(reg_ai) {
        return Err(err(ExtError::AlreadyRegistered));
    }
    let sup = match (supersedes, old) {
        (Some(id), Some(old)) => {
            expect_pda(old, &[xp::SEED_REGISTRATION, &id], p)?;
            if read_reg(old, p)?.author != ak {
                return Err(err(ExtError::NotAuthor));
            }
            id
        }
        _ => [0; 32],
    };
    let now = prologue::now()?.ts;
    init::init_nft_pda(
        author,
        reg_ai,
        &[xp::SEED_REGISTRATION, &mid],
        XR::size(bytes.len()),
        p,
    )?;
    let body_id = body.id();
    {
        let mut r = reg_ai.try_borrow_mut_data()?;
        r[..8].copy_from_slice(&XR::MAGIC);
        r[XR::MANIFEST_ID..XR::MANIFEST_ID + 32].copy_from_slice(&mid);
        r[XR::BODY_ID..XR::BODY_ID + 32].copy_from_slice(&body_id);
        r[XR::AUTHOR..XR::AUTHOR + 32].copy_from_slice(&ak);
        r[XR::SUPERSEDES..XR::SUPERSEDES + 32].copy_from_slice(&sup);
        r[XR::STATUS] = xp::STATUS_PENDING;
        r[XR::CREATED..XR::CREATED + 4].copy_from_slice(&0u32.to_le_bytes());
        r[XR::STATUS_TS..XR::STATUS_TS + 8].copy_from_slice(&now.to_le_bytes());
        r[XR::LEN..XR::LEN + 2].copy_from_slice(&(bytes.len() as u16).to_le_bytes());
        r[XR::BYTES..].copy_from_slice(&bytes);
    }
    close(buffer, author)?;
    log(
        xp::REC_PUBLISHED,
        &[&mid, &body_id, &ak, &sup, &now.to_le_bytes()],
    );
    Ok(())
}

// ------------------------------------------------------------ 0xEA ExtSetStatus

/// The status rule: Revoked is final, nothing returns to Pending, the
/// operator sets any of Active / Paused / Revoked, the author only Paused or
/// Revoked (Q-11B-4 = A: activation is the operator's).
pub fn status_change_ok(
    from: u8,
    to: u8,
    by_operator: bool,
    by_author: bool,
) -> Result<(), ExtError> {
    if from == xp::STATUS_REVOKED {
        return Err(ExtError::Revoked);
    }
    if to == xp::STATUS_PENDING || to > xp::STATUS_REVOKED {
        return Err(ExtError::BadStatus);
    }
    if by_operator {
        return Ok(());
    }
    if !by_author {
        return Err(ExtError::NotSigned);
    }
    if to == xp::STATUS_ACTIVE {
        return Err(ExtError::BadStatus);
    }
    Ok(())
}

fn set_status(p: &Pubkey, a: &[AccountInfo], d: &[u8]) -> R<()> {
    let to = xix::decode_set_status(d).ok_or(err(ExtError::BadData))?;
    let [who, reg_ai, program_ai, pd_ai] = a else {
        return Err(FrontierError::TooManyAccounts.into());
    };
    signer(who)?;
    writable(reg_ai)?;
    let r = read_reg(reg_ai, p)?;
    let wk = key(who);
    let by_operator = super::season::upgrade_authority(p, program_ai, pd_ai)
        .map(|op| op == wk)
        .unwrap_or(false);
    status_change_ok(r.status, to, by_operator, wk == r.author).map_err(err)?;
    let now = prologue::now()?.ts;
    {
        let mut rd = reg_ai.try_borrow_mut_data()?;
        rd[XR::STATUS] = to;
        rd[XR::STATUS_TS..XR::STATUS_TS + 8].copy_from_slice(&now.to_le_bytes());
    }
    log(
        xp::REC_STATUS,
        &[&r.manifest_id, &[to], &now.to_le_bytes(), &wk],
    );
    Ok(())
}

// ------------------------------------------------------------ 0xEB ExtGrant

fn grant(p: &Pubkey, a: &[AccountInfo], d: &[u8]) -> R<()> {
    let g = xix::decode_grant(d).ok_or(err(ExtError::BadData))?;
    if g.per_call.iter().chain(g.budget.iter()).any(|v| *v < 0) {
        return Err(err(ExtError::BadData));
    }
    let [wallet, season_ai, reg_ai, grant_ai, _system] = a else {
        return Err(FrontierError::TooManyAccounts.into());
    };
    signer(wallet)?;
    writable(wallet)?;
    writable(grant_ai)?;
    let now = prologue::now()?.ts;
    // The Season at its recomputed PDA, any status (Q-VPR560-1 = A: the
    // grant is this world's only).
    let sid = prologue::season(season_ai, p, None, &[0, 1, 2, 3, 4, 5, 6], now)?
        .id
        .to_le_bytes();
    let r = read_reg(reg_ai, p)?;
    let wk = key(wallet);
    let seeds = grant_seeds(&sid, &wk, &r.manifest_id);
    expect_pda(grant_ai, &seeds, p)?;
    if !present(grant_ai, p, &XG::MAGIC)? {
        init::init_nft_pda(wallet, grant_ai, &seeds, XG::SIZE, p)?;
    }
    let mut gd = grant_ai.try_borrow_mut_data()?;
    gd[..8].copy_from_slice(&XG::MAGIC);
    gd[XG::WALLET..XG::WALLET + 32].copy_from_slice(&wk);
    gd[XG::MANIFEST_ID..XG::MANIFEST_ID + 32].copy_from_slice(&r.manifest_id);
    gd[XG::ENTRIES] = g.entries;
    gd[XG::REVOKED] = g.revoked as u8;
    gd[XG::CALLS_LEFT..XG::CALLS_LEFT + 4].copy_from_slice(&g.calls.to_le_bytes());
    gd[XG::EXPIRES_TS..XG::EXPIRES_TS + 8].copy_from_slice(&g.expires_ts.to_le_bytes());
    put_i64s(&mut gd, XG::PER_CALL, &g.per_call);
    put_i64s(&mut gd, XG::BUDGET, &g.budget);
    log(
        xp::REC_GRANT,
        &[&r.manifest_id, &wk, &sid, &d[1..], &now.to_le_bytes()],
    );
    Ok(())
}

// ------------------------------------------------------------ 0xEC ExtCall

fn call(p: &Pubkey, a: &[AccountInfo], d: &[u8]) -> R<()> {
    let x = xix::decode_call(d).ok_or(err(ExtError::BadData))?;
    let [actor, payer, _season, citizen, holding, reg_ai, grant_ai, inst_ai, _system] = a else {
        return Err(FrontierError::TooManyAccounts.into());
    };
    writable(payer)?;
    writable(citizen)?;
    writable(holding)?;
    writable(reg_ai)?;
    writable(grant_ai)?;
    writable(inst_ai)?;
    let r = read_reg(reg_ai, p)?;
    // The prologue: Running Season, the Citizen's wallet or its live
    // session, the action bucket (writes the Citizen).
    let pl = player_as(p, a, &super::Auth::Wallet)?;
    let now = pl.now.ts;
    let wallet = xp::rd_32(&citizen.try_borrow_data()?, C::WALLET).ok_or(BAD_ACCOUNT)?;
    // This world's grant and instance only (Q-VPR560-1 = A): the Season the
    // prologue checked, which the Holding must also be in (`owned_holding`).
    let sid = pl.pc.season.id.to_le_bytes();
    let iseeds = inst_seeds(&sid, &wallet, &r.manifest_id);
    expect_pda(inst_ai, &iseeds, p)?;
    expect_pda(grant_ai, &grant_seeds(&sid, &wallet, &r.manifest_id), p)?;
    let body = Body::decode(&r.body_bytes).map_err(rules)?;
    let prev = read_inst(inst_ai, p, body.fields.len())?;
    // ext-kernel `Host::call`, in its order.
    if let Some(i) = &prev {
        if x.seq < i.inst.seq {
            return Err(err(ExtError::SeqMismatch));
        }
    }
    match r.status {
        xp::STATUS_ACTIVE => {}
        xp::STATUS_PAUSED => return Err(err(ExtError::Paused)),
        xp::STATUS_REVOKED => return Err(err(ExtError::Revoked)),
        _ => return Err(err(ExtError::NotActive)),
    }
    if !core_matches(&r) {
        return Err(err(ExtError::CoreVersion));
    }
    if x.entry == xp::WITHDRAW_ENTRY {
        return Err(err(ExtError::RulesRefuse));
    }
    let hh = owned_holding(p, &pl, holding, citizen).map_err(|_| err(ExtError::NotOwner))?;
    live(&hh).map_err(|_| err(ExtError::NotOwner))?;
    let mut g = read_grant(grant_ai, p)?.ok_or(err(ExtError::NoGrant))?;
    authorize(&g, x.entry, now)?;
    let (start, closed, new) = match prev {
        Some(i) => (i.inst, i.closed, false),
        None => {
            if r.created >= body.max_instances {
                return Err(err(ExtError::InstanceCap));
            }
            (Instance::fresh(&body), false, true)
        }
    };
    if closed {
        return Err(err(ExtError::InstanceClosed));
    }
    if x.seq != start.seq {
        return Err(err(ExtError::SeqMismatch));
    }
    let h = settled(holding, now)?;
    let out = fx::run(&body, x.entry, &x.args, now, &start, &h).map_err(rules)?;
    // ext-kernel `Grant::check_spend` then `consume` (on the Locks).
    if (0..RESOURCES).any(|i| out.locked[i] > g.per_call[i] || out.locked[i] > g.budget[i]) {
        return Err(err(ExtError::GrantRefused));
    }
    for i in 0..RESOURCES {
        g.budget[i] -= out.locked[i];
    }
    g.calls_left -= 1;
    // Commit.
    if new {
        init::init_nft_pda(payer, inst_ai, &iseeds, XI::SIZE, p)?;
        let mut rd = reg_ai.try_borrow_mut_data()?;
        let c = r.created.checked_add(1).ok_or(crate::error::OVERFLOW)?;
        rd[XR::CREATED..XR::CREATED + 4].copy_from_slice(&c.to_le_bytes());
    }
    write_inst(
        &mut inst_ai.try_borrow_mut_data()?,
        &r.body_id,
        &wallet,
        &out.instance,
        false,
    );
    {
        let mut gd = grant_ai.try_borrow_mut_data()?;
        put_i64s(&mut gd, XG::BUDGET, &g.budget);
        gd[XG::CALLS_LEFT..XG::CALLS_LEFT + 4].copy_from_slice(&g.calls_left.to_le_bytes());
    }
    write_holding(&mut holding.try_borrow_mut_data()?, &out.holding, now)?;
    receipt(
        &r.manifest_id,
        &wallet,
        &key(holding),
        &key(actor),
        x.entry,
        &x.args,
        x.seq,
        now,
        (&out.holding_delta, &out.escrow_delta, &out.locked),
        &out.instance,
        &r.body_id,
    );
    Ok(())
}

// ------------------------------------------------------------ 0xED ExtWithdraw

/// ext-kernel `exec::exit_reason` (the verifier's VE has the same): the
/// exit opens when the extension is not Active, the grant has ended (none,
/// revoked, expired, no calls left) or the manifest's core is not this one.
pub fn exit_open(
    active: bool,
    grant: Option<(bool, i64, u32)>,
    core_matches: bool,
    now: i64,
) -> bool {
    if !active {
        return true;
    }
    let ended = match grant {
        None => true,
        Some((revoked, expires, calls)) => revoked || now >= expires || calls == 0,
    };
    ended || !core_matches
}

/// ext-kernel `exec::run_withdraw` as the verifier's VE transcribes it:
/// the whole escrow back, settled at `now`, seq + 1, fields kept, the head
/// the exit step's hash (entry 0xFF, no args).
pub fn run_withdraw(
    body_id: &[u8; 32],
    now: i64,
    inst: &Instance,
    holding: &KHolding,
) -> Result<(Instance, KHolding, Step), ExtError> {
    if inst.escrow.iter().all(|e| *e == 0) {
        return Err(ExtError::InstanceClosed);
    }
    holding
        .check_consistent()
        .map_err(|_| ExtError::RulesRefuse)?;
    let before = holding.stock_at(now);
    let mut h = holding.clone();
    let mut st = inst.clone();
    for (r, e) in inst.escrow.iter().enumerate() {
        if *e > 0 {
            h.credit(now, Resource::ALL[r], *e)
                .map_err(|_| ExtError::RulesRefuse)?;
        }
        st.escrow[r] = 0;
    }
    h.settle(now).map_err(|_| ExtError::RulesRefuse)?;
    let after = h.stock_at(now);
    st.seq = inst.seq.checked_add(1).ok_or(ExtError::RulesRefuse)?;
    let step = Step {
        prev: inst.head,
        entry: xp::WITHDRAW_ENTRY,
        args: Vec::new(),
        now_ts: now,
        seq: inst.seq,
        holding_delta: core::array::from_fn(|r| after[r] - before[r]),
        escrow_delta: core::array::from_fn(|r| -inst.escrow[r]),
        post_state: st.content_hash(body_id),
    };
    st.head = step.hash();
    Ok((st, h, step))
}

fn withdraw(p: &Pubkey, a: &[AccountInfo], d: &[u8]) -> R<()> {
    let seq = xix::decode_withdraw(d).ok_or(err(ExtError::BadData))?;
    let [actor, citizen, holding, reg_ai, grant_ai, inst_ai] = a else {
        return Err(FrontierError::TooManyAccounts.into());
    };
    signer(actor)?;
    writable(holding)?;
    writable(inst_ai)?;
    let now = prologue::now()?.ts;
    let r = read_reg(reg_ai, p)?;
    // The Citizen and its signer: the wallet, or the session before its
    // expiry (the prologue's rule). No Season status is read (r4).
    let (wallet, season_id) = {
        if citizen.owner != p {
            return Err(BAD_ACCOUNT);
        }
        let cd = citizen.try_borrow_data()?;
        if cd.len() != C::SIZE || cd[..8] != C::MAGIC {
            return Err(BAD_ACCOUNT);
        }
        let wallet = xp::rd_32(&cd, C::WALLET).ok_or(BAD_ACCOUNT)?;
        let session = xp::rd_32(&cd, C::SESSION).ok_or(BAD_ACCOUNT)?;
        let expiry = xp::rd_i64(&cd, C::SESSION_EXPIRY).ok_or(BAD_ACCOUNT)?;
        let ak = key(actor);
        let ok = ak == wallet || (session != [0; 32] && ak == session && now < expiry);
        if !ok {
            return Err(err(ExtError::NotSigned));
        }
        (wallet, xp::rd_u64(&cd, C::SEASON_ID).ok_or(BAD_ACCOUNT)?)
    };
    // The Holding: a live one of this Citizen (same Season).
    prologue::present_v2(holding, p, K2::Holding, season_id)?;
    {
        let hd = holding.try_borrow_data()?;
        if xp::rd_32(&hd, HV::OWNER_CITIZEN) != Some(key(citizen)) {
            return Err(err(ExtError::NotOwner));
        }
        if hd[HV::STATE] != H1::STATE_PROVISIONAL && hd[HV::STATE] != H1::STATE_FINAL {
            return Err(err(ExtError::NotOwner));
        }
    }
    // This world's instance and grant only (Q-VPR560-1 = A): the Citizen's
    // Season, which the Holding was just checked to be in.
    let sid = season_id.to_le_bytes();
    expect_pda(inst_ai, &inst_seeds(&sid, &wallet, &r.manifest_id), p)?;
    expect_pda(grant_ai, &grant_seeds(&sid, &wallet, &r.manifest_id), p)?;
    let nfields = Body::decode(&r.body_bytes).map_err(rules)?.fields.len();
    let i = read_inst(inst_ai, p, nfields)?.ok_or(err(ExtError::InstanceClosed))?;
    if seq < i.inst.seq {
        return Err(err(ExtError::SeqMismatch));
    }
    let g = read_grant(grant_ai, p)?;
    if !exit_open(
        r.status == xp::STATUS_ACTIVE,
        g.map(|g| (g.revoked, g.expires_ts, g.calls_left)),
        core_matches(&r),
        now,
    ) {
        return Err(err(ExtError::ExitNotOpen));
    }
    if seq != i.inst.seq {
        return Err(err(ExtError::SeqMismatch));
    }
    if i.closed {
        return Err(err(ExtError::InstanceClosed));
    }
    let h = settled(holding, now)?;
    let (post, hout, step) = run_withdraw(&r.body_id, now, &i.inst, &h).map_err(err)?;
    write_inst(
        &mut inst_ai.try_borrow_mut_data()?,
        &r.body_id,
        &wallet,
        &post,
        true,
    );
    write_holding(&mut holding.try_borrow_mut_data()?, &hout, now)?;
    receipt(
        &r.manifest_id,
        &wallet,
        &key(holding),
        &key(actor),
        xp::WITHDRAW_ENTRY,
        &[],
        seq,
        now,
        (&step.holding_delta, &step.escrow_delta, &[0; RESOURCES]),
        &post,
        &r.body_id,
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use frontier_abi::ext_lane as xp;

    #[test]
    fn status_rule_is_q_11b_4_a() {
        use xp::{
            STATUS_ACTIVE as A, STATUS_PAUSED as P, STATUS_PENDING as N, STATUS_REVOKED as R,
        };
        // the operator: any of Active / Paused / Revoked, from anything but Revoked
        for from in [N, A, P] {
            for to in [A, P, R] {
                assert_eq!(status_change_ok(from, to, true, false), Ok(()));
            }
            assert_eq!(
                status_change_ok(from, N, true, false),
                Err(ExtError::BadStatus)
            );
        }
        // the author: pause / revoke only, never activate
        assert_eq!(
            status_change_ok(N, A, false, true),
            Err(ExtError::BadStatus)
        );
        assert_eq!(
            status_change_ok(P, A, false, true),
            Err(ExtError::BadStatus)
        );
        assert_eq!(status_change_ok(A, P, false, true), Ok(()));
        assert_eq!(status_change_ok(A, R, false, true), Ok(()));
        // anyone else: nothing
        assert_eq!(
            status_change_ok(A, P, false, false),
            Err(ExtError::NotSigned)
        );
        // revocation is final, for everyone
        for to in [N, A, P, R] {
            assert_eq!(status_change_ok(R, to, true, true), Err(ExtError::Revoked));
        }
        assert_eq!(
            status_change_ok(A, 4, true, false),
            Err(ExtError::BadStatus)
        );
    }

    #[test]
    fn exit_rule_is_ext_kernel_s() {
        let live = Some((false, 100, 3));
        assert!(!exit_open(true, live, true, 50));
        assert!(exit_open(false, live, true, 50), "stopped");
        assert!(exit_open(true, None, true, 50), "no grant");
        assert!(exit_open(true, Some((true, 100, 3)), true, 50), "revoked");
        assert!(exit_open(true, live, true, 100), "expired");
        assert!(exit_open(true, Some((false, 100, 0)), true, 50), "no calls");
        assert!(exit_open(true, live, false, 50), "core changed");
    }
}
