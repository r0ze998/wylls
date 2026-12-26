//! **⑥ creation chain link, slice 2 (TEST-ONLY, feature
//! `creation-experimental`, off by default; nothing routes it).** The Rust
//! mirror of the two account layouts that slice 1 pinned in JS
//! (`workstreams/06-creation/src/chainlink/record.mjs`): one *entry* per
//! (author, name) and one immutable *version* account per published version,
//! their seeds, their with-seed addresses under the world's Season PDA and
//! their rent. Plan: `docs/design/creation/item6-chainlink-plan.md` §3 (owner
//! decisions Q-6CL-1..7, 2026-11-29 15:03 JST: hashes only, wallet-only,
//! per world, tag `0xEF` with a sub-op byte).
//!
//! What it is not: no instruction handler, no allocation. The numbers in
//! [`proposed`] are the plan's proposal and stay out of
//! [`crate::v2::tags`], [`crate::v2::layout::AccountKind`], the error and
//! log tables and `feature_registry` until the world-4 build allocates them
//! (that build, and any deploy, needs r0ze's OK at the time). No program,
//! verifier, keeper or herald build enables this feature; the default build
//! does not compile this file (`scripts/ci/flag-off.py` poisons it in every
//! job that builds what ships).
//!
//! Parity: `frontier-abi/tests/creation_parity.rs` replays the JS-written
//! vectors (`workstreams/06-creation/fixtures/chainlink/parity-js.txt`) and
//! writes the Rust side's (`frontier-abi/vectors/creation-rust.txt`), which
//! the JS test `test/chainlink-parity.test.mjs` replays: the same bytes,
//! seeds and addresses both ways.
//!
//! One deliberate difference from the JS reader: the JS decoder refuses a
//! u64 field (season id, slots) beyond 2^53 because it returns JS numbers;
//! the layout is u64, so this decoder takes the whole range
//! (D-item6-slice2-1, Q-6S2-1).

use crate::addr::{AddrCtx, Seed};
use crate::bytes::{rd_arr, rd_u16, rd_u32, rd_u64, rd_u8, wr_arr, wr_u16, wr_u32, wr_u64, wr_u8};
use permutation_rules::hash::sha256;

/// The layout version of both accounts (offset 16, u16 LE).
pub const LAYOUT_VERSION_1: u16 = 1;
/// ⑥'s names are `[a-z0-9][a-z0-9-]{2,39}`.
pub const NAME_MIN: usize = 3;
pub const NAME_MAX: usize = 40;
/// The largest version part ⑥'s grammar writes (`semver.mjs`: at most six digits).
pub const VERSION_PART_MAX: u32 = 999_999;

/// Rent-exempt minimum at the cluster's default rent (3,480 lamports per
/// byte-year, two years), as `record.mjs` `rentExempt`. (`crate::layout::rent`
/// is the M1 contract's 5,080 per byte: D-item6-slice2-2.)
pub const fn rent_exempt(size: usize) -> u64 {
    (128 + size as u64) * 3_480 * 2
}

/// The plan's proposed numbers (§3), NOT allocated: `feature_registry` rev 8
/// still shows them free (the parity test checks that they are).
pub mod proposed {
    /// The one free instruction tag (Q-6CL-2 = A): `CreationRecord`.
    pub const TAG_CREATION_RECORD: u8 = 0xEF;
    /// Its sub-op byte (the first data byte after the tag).
    pub const SUB_PUBLISH: u8 = 0;
    pub const SUB_SET_STATUS: u8 = 1;
    /// PS2 record kinds (free band 120–129).
    pub const RECORD_CREATION_PUBLISHED: u8 = 120;
    pub const RECORD_CREATION_STATUS: u8 = 121;
    /// v2 `AccountKind` numbers (after Nft 31–32).
    pub const ACCOUNT_KIND_ENTRY: u8 = 33;
    pub const ACCOUNT_KIND_VERSION: u8 = 34;
    /// Program errors 180–185 (free band 180–199), in the order of the
    /// local stand-in's `CHAIN_ERRORS` (Q-6S2-4).
    pub const ERR_NOT_AUTHOR: u32 = 180;
    pub const ERR_VERSION_EXISTS: u32 = 181;
    pub const ERR_VERSION_NOT_NEWER: u32 = 182;
    pub const ERR_NO_ENTRY: u32 = 183;
    pub const ERR_STALE_SEQ: u32 = 184;
    pub const ERR_BAD_STATUS: u32 = 185;
    /// The program-version bit (⑪ proposed 0x0200).
    pub const VERSION_BIT: u16 = 0x0100;
}

/// Why bytes are not a valid account (the JS `RECORD_CORRUPT` details).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CreationError {
    /// Not exactly the account's size.
    Size,
    /// Not the account's magic (or, for [`decode_record`], no known magic).
    Magic,
    /// `layout_version` ≠ 1.
    LayoutVersion,
    /// Status byte ≥ 3.
    StatusByte,
    /// `name_len` outside 3..=40.
    NameLength,
    /// A non-zero byte after the name.
    NamePadding,
    /// The name is not `[a-z0-9][a-z0-9-]{2,39}`.
    NameGrammar,
    /// A non-zero reserved byte.
    Reserved,
    /// A version flag other than bit 0.
    Flags,
    /// `derived_from` bytes without flag bit 0.
    DerivedWithoutFlag,
    /// A version part over 999999.
    VersionPart,
}

/// Publication status (the registry's STATUSES, in order).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Status {
    Listed = 0,
    Suspended = 1,
    Withdrawn = 2,
}

impl Status {
    pub const fn from_u8(b: u8) -> Option<Status> {
        match b {
            0 => Some(Status::Listed),
            1 => Some(Status::Suspended),
            2 => Some(Status::Withdrawn),
            _ => None,
        }
    }
    pub const fn name(self) -> &'static str {
        match self {
            Status::Listed => "listed",
            Status::Suspended => "suspended",
            Status::Withdrawn => "withdrawn",
        }
    }
    pub fn from_name(s: &str) -> Option<Status> {
        [Status::Listed, Status::Suspended, Status::Withdrawn]
            .into_iter()
            .find(|x| x.name() == s)
    }
}

/// A checked ⑥ name (`[a-z0-9][a-z0-9-]{2,39}`), zero padded to 40 bytes.
#[derive(Clone, Copy, PartialEq, Eq)]
pub struct Name {
    len: u8,
    buf: [u8; NAME_MAX],
}

impl core::fmt::Debug for Name {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        write!(f, "Name({})", self.as_str())
    }
}

fn name_grammar(s: &[u8]) -> bool {
    let first = |c: u8| c.is_ascii_lowercase() || c.is_ascii_digit();
    (NAME_MIN..=NAME_MAX).contains(&s.len())
        && first(s[0])
        && s[1..].iter().all(|&c| first(c) || c == b'-')
}

impl Name {
    pub fn new(s: &[u8]) -> Option<Name> {
        if !name_grammar(s) {
            return None;
        }
        let mut buf = [0u8; NAME_MAX];
        buf[..s.len()].copy_from_slice(s);
        Some(Name {
            len: s.len() as u8,
            buf,
        })
    }
    pub fn as_bytes(&self) -> &[u8] {
        &self.buf[..self.len as usize]
    }
    pub fn as_str(&self) -> &str {
        // only ASCII gets in (Name::new, read_name)
        core::str::from_utf8(self.as_bytes()).unwrap_or("")
    }
    pub fn len(&self) -> usize {
        self.len as usize
    }
    pub fn is_empty(&self) -> bool {
        self.len == 0
    }
}

/// `MAJOR.MINOR.PATCH`, each part ≤ 999999. Ordered as ⑥'s `semver.mjs`
/// `compare` orders plain numeric triples (no pre-release part exists).
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct Semver {
    pub major: u32,
    pub minor: u32,
    pub patch: u32,
}

impl Semver {
    pub const fn new(major: u32, minor: u32, patch: u32) -> Option<Semver> {
        if major > VERSION_PART_MAX || minor > VERSION_PART_MAX || patch > VERSION_PART_MAX {
            return None;
        }
        Some(Semver {
            major,
            minor,
            patch,
        })
    }

    /// The text grammar of `record.mjs` `versionTriple`: three parts, each
    /// `0` or 1–6 digits without a leading zero.
    pub fn parse(text: &[u8]) -> Option<Semver> {
        let mut parts = [0u32; 3];
        let mut it = text.split(|&c| c == b'.');
        for p in parts.iter_mut() {
            let s = it.next()?;
            if s.is_empty()
                || s.len() > 6
                || (s.len() > 1 && s[0] == b'0')
                || !s.iter().all(u8::is_ascii_digit)
            {
                return None;
            }
            *p = s.iter().fold(0u32, |n, &c| n * 10 + (c - b'0') as u32);
        }
        if it.next().is_some() {
            return None;
        }
        Semver::new(parts[0], parts[1], parts[2])
    }
}

fn read_part(d: &[u8], off: usize) -> Result<u32, CreationError> {
    let n = rd_u32(d, off).ok_or(CreationError::Size)?;
    if n > VERSION_PART_MAX {
        return Err(CreationError::VersionPart);
    }
    Ok(n)
}

fn read_semver(d: &[u8], off: usize) -> Result<Semver, CreationError> {
    Ok(Semver {
        major: read_part(d, off)?,
        minor: read_part(d, off + 4)?,
        patch: read_part(d, off + 8)?,
    })
}

fn write_semver(d: &mut [u8], off: usize, v: Semver) {
    wr_u32(d, off, v.major);
    wr_u32(d, off + 4, v.minor);
    wr_u32(d, off + 8, v.patch);
}

fn read_name(d: &[u8], len_off: usize, name_off: usize) -> Result<Name, CreationError> {
    let n = rd_u8(d, len_off).ok_or(CreationError::Size)? as usize;
    if !(NAME_MIN..=NAME_MAX).contains(&n) {
        return Err(CreationError::NameLength);
    }
    let buf: [u8; NAME_MAX] = rd_arr(d, name_off).ok_or(CreationError::Size)?;
    if buf[n..].iter().any(|&b| b != 0) {
        return Err(CreationError::NamePadding);
    }
    Name::new(&buf[..n]).ok_or(CreationError::NameGrammar)
}

fn header(d: &[u8], magic: &[u8; 8], size: usize) -> Result<(), CreationError> {
    if d.len() != size {
        return Err(CreationError::Size);
    }
    if &d[..8] != magic {
        return Err(CreationError::Magic);
    }
    if rd_u16(d, 16) != Some(LAYOUT_VERSION_1) {
        return Err(CreationError::LayoutVersion);
    }
    Ok(())
}

fn reserved_zero(d: &[u8], from: usize) -> Result<(), CreationError> {
    if d[from..].iter().any(|&b| b != 0) {
        return Err(CreationError::Reserved);
    }
    Ok(())
}

fn key(d: &[u8], off: usize) -> Result<[u8; 32], CreationError> {
    rd_arr(d, off).ok_or(CreationError::Size)
}

fn u64_at(d: &[u8], off: usize) -> Result<u64, CreationError> {
    rd_u64(d, off).ok_or(CreationError::Size)
}

fn u32_at(d: &[u8], off: usize) -> Result<u32, CreationError> {
    rd_u32(d, off).ok_or(CreationError::Size)
}

// ------------------------------------------------------------ entry

/// `CreationEntry`: one per (author, name), 176 bytes.
pub mod entry {
    pub const MAGIC: [u8; 8] = *b"PSF6CENT";
    pub const SEED_TAG: [u8; 2] = *b"ce";
    pub const SEASON_ID: usize = 8;
    pub const VERSION: usize = 16;
    pub const STATUS: usize = 18;
    pub const NAME_LEN: usize = 19;
    pub const NAME: usize = 20;
    pub const STATUS_SEQ: usize = 60;
    pub const AUTHOR: usize = 64;
    pub const VERSION_COUNT: usize = 96;
    pub const NEWEST_MAJOR: usize = 100;
    pub const NEWEST_MINOR: usize = 104;
    pub const NEWEST_PATCH: usize = 108;
    pub const NEWEST_HASH: usize = 112;
    pub const CREATED_SLOT: usize = 144;
    pub const STATUS_SLOT: usize = 152;
    pub const STATUS_DAY: usize = 160;
    pub const RESERVED: usize = 164;
    pub const SIZE: usize = 176;
    /// `(offset, width, name)` of every field, in order (tiling test).
    pub const FIELDS: &[(usize, usize, &str)] = &[
        (0, 8, "magic"),
        (SEASON_ID, 8, "season_id"),
        (VERSION, 2, "layout_version"),
        (STATUS, 1, "status"),
        (NAME_LEN, 1, "name_len"),
        (NAME, 40, "name"),
        (STATUS_SEQ, 4, "status_seq"),
        (AUTHOR, 32, "author"),
        (VERSION_COUNT, 4, "version_count"),
        (NEWEST_MAJOR, 4, "newest_major"),
        (NEWEST_MINOR, 4, "newest_minor"),
        (NEWEST_PATCH, 4, "newest_patch"),
        (NEWEST_HASH, 32, "newest_hash"),
        (CREATED_SLOT, 8, "created_slot"),
        (STATUS_SLOT, 8, "status_slot"),
        (STATUS_DAY, 4, "status_day"),
        (RESERVED, 12, "reserved"),
    ];
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Entry {
    pub season_id: u64,
    pub status: Status,
    pub name: Name,
    /// = the registry's `statusLog.length` (publishes + status changes).
    pub status_seq: u32,
    /// The wallet that must sign (Q-6CL-4 = A: wallet only).
    pub author: [u8; 32],
    pub version_count: u32,
    pub newest: Semver,
    pub newest_hash: [u8; 32],
    pub created_slot: u64,
    pub status_slot: u64,
    /// The chain bell-day of the last change (Q6-3 = A).
    pub status_day: u32,
}

impl Entry {
    pub fn encode(&self) -> [u8; entry::SIZE] {
        let mut d = [0u8; entry::SIZE];
        wr_arr(&mut d, 0, &entry::MAGIC);
        wr_u64(&mut d, entry::SEASON_ID, self.season_id);
        wr_u16(&mut d, entry::VERSION, LAYOUT_VERSION_1);
        wr_u8(&mut d, entry::STATUS, self.status as u8);
        wr_u8(&mut d, entry::NAME_LEN, self.name.len);
        wr_arr(&mut d, entry::NAME, &self.name.buf);
        wr_u32(&mut d, entry::STATUS_SEQ, self.status_seq);
        wr_arr(&mut d, entry::AUTHOR, &self.author);
        wr_u32(&mut d, entry::VERSION_COUNT, self.version_count);
        write_semver(&mut d, entry::NEWEST_MAJOR, self.newest);
        wr_arr(&mut d, entry::NEWEST_HASH, &self.newest_hash);
        wr_u64(&mut d, entry::CREATED_SLOT, self.created_slot);
        wr_u64(&mut d, entry::STATUS_SLOT, self.status_slot);
        wr_u32(&mut d, entry::STATUS_DAY, self.status_day);
        d
    }

    pub fn decode(d: &[u8]) -> Result<Entry, CreationError> {
        header(d, &entry::MAGIC, entry::SIZE)?;
        let status = Status::from_u8(d[entry::STATUS]).ok_or(CreationError::StatusByte)?;
        reserved_zero(d, entry::RESERVED)?;
        Ok(Entry {
            season_id: u64_at(d, entry::SEASON_ID)?,
            status,
            name: read_name(d, entry::NAME_LEN, entry::NAME)?,
            status_seq: u32_at(d, entry::STATUS_SEQ)?,
            author: key(d, entry::AUTHOR)?,
            version_count: u32_at(d, entry::VERSION_COUNT)?,
            newest: read_semver(d, entry::NEWEST_MAJOR)?,
            newest_hash: key(d, entry::NEWEST_HASH)?,
            created_slot: u64_at(d, entry::CREATED_SLOT)?,
            status_slot: u64_at(d, entry::STATUS_SLOT)?,
            status_day: u32_at(d, entry::STATUS_DAY)?,
        })
    }
}

// ------------------------------------------------------------ version

/// `CreationVersion`: one per published version, written once, 192 bytes.
pub mod version {
    pub const MAGIC: [u8; 8] = *b"PSF6CVER";
    pub const SEED_TAG: [u8; 2] = *b"cv";
    pub const SEASON_ID: usize = 8;
    pub const VERSION: usize = 16;
    pub const NAME_LEN: usize = 18;
    pub const FLAGS: usize = 19;
    pub const MAJOR: usize = 20;
    pub const MINOR: usize = 24;
    pub const PATCH: usize = 28;
    pub const AUTHOR: usize = 32;
    pub const NAME: usize = 64;
    pub const CONTENT_HASH: usize = 104;
    pub const DERIVED_FROM_HASH: usize = 136;
    pub const PUBLISHED_SLOT: usize = 168;
    pub const PUBLISHED_DAY: usize = 176;
    pub const RESERVED: usize = 180;
    pub const SIZE: usize = 192;
    /// Flag bit 0: `derived_from` is set. No other bit is defined.
    pub const FLAG_DERIVED: u8 = 1;
    pub const FIELDS: &[(usize, usize, &str)] = &[
        (0, 8, "magic"),
        (SEASON_ID, 8, "season_id"),
        (VERSION, 2, "layout_version"),
        (NAME_LEN, 1, "name_len"),
        (FLAGS, 1, "flags"),
        (MAJOR, 4, "major"),
        (MINOR, 4, "minor"),
        (PATCH, 4, "patch"),
        (AUTHOR, 32, "author"),
        (NAME, 40, "name"),
        (CONTENT_HASH, 32, "content_hash"),
        (DERIVED_FROM_HASH, 32, "derived_from_hash"),
        (PUBLISHED_SLOT, 8, "published_slot"),
        (PUBLISHED_DAY, 4, "published_day"),
        (RESERVED, 12, "reserved"),
    ];
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct VersionRecord {
    pub season_id: u64,
    pub name: Name,
    pub version: Semver,
    pub author: [u8; 32],
    /// SHA-256 of ⑥'s canonical JSON (`src/canonical.mjs` `contentHash`).
    pub content_hash: [u8; 32],
    /// The source version's content hash (`fork.mjs` `derivedFrom.hash`).
    pub derived_from: Option<[u8; 32]>,
    pub published_slot: u64,
    /// The chain bell-day (Q6-3 = A).
    pub published_day: u32,
}

impl VersionRecord {
    pub fn encode(&self) -> [u8; version::SIZE] {
        let mut d = [0u8; version::SIZE];
        wr_arr(&mut d, 0, &version::MAGIC);
        wr_u64(&mut d, version::SEASON_ID, self.season_id);
        wr_u16(&mut d, version::VERSION, LAYOUT_VERSION_1);
        wr_u8(&mut d, version::NAME_LEN, self.name.len);
        wr_u8(
            &mut d,
            version::FLAGS,
            if self.derived_from.is_some() {
                version::FLAG_DERIVED
            } else {
                0
            },
        );
        write_semver(&mut d, version::MAJOR, self.version);
        wr_arr(&mut d, version::AUTHOR, &self.author);
        wr_arr(&mut d, version::NAME, &self.name.buf);
        wr_arr(&mut d, version::CONTENT_HASH, &self.content_hash);
        if let Some(h) = &self.derived_from {
            wr_arr(&mut d, version::DERIVED_FROM_HASH, h);
        }
        wr_u64(&mut d, version::PUBLISHED_SLOT, self.published_slot);
        wr_u32(&mut d, version::PUBLISHED_DAY, self.published_day);
        d
    }

    pub fn decode(d: &[u8]) -> Result<VersionRecord, CreationError> {
        header(d, &version::MAGIC, version::SIZE)?;
        let flags = d[version::FLAGS];
        if flags & !version::FLAG_DERIVED != 0 {
            return Err(CreationError::Flags);
        }
        let derived = key(d, version::DERIVED_FROM_HASH)?;
        if flags & version::FLAG_DERIVED == 0 && derived != [0u8; 32] {
            return Err(CreationError::DerivedWithoutFlag);
        }
        reserved_zero(d, version::RESERVED)?;
        Ok(VersionRecord {
            season_id: u64_at(d, version::SEASON_ID)?,
            name: read_name(d, version::NAME_LEN, version::NAME)?,
            version: read_semver(d, version::MAJOR)?,
            author: key(d, version::AUTHOR)?,
            content_hash: key(d, version::CONTENT_HASH)?,
            derived_from: (flags & version::FLAG_DERIVED != 0).then_some(derived),
            published_slot: u64_at(d, version::PUBLISHED_SLOT)?,
            published_day: u32_at(d, version::PUBLISHED_DAY)?,
        })
    }
}

/// Either account, by its magic (`record.mjs` `decodeRecord`).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Record {
    Entry(Entry),
    Version(VersionRecord),
}

pub fn decode_record(d: &[u8]) -> Result<Record, CreationError> {
    match d.get(..8) {
        Some(m) if m == entry::MAGIC => Entry::decode(d).map(Record::Entry),
        Some(m) if m == version::MAGIC => VersionRecord::decode(d).map(Record::Version),
        _ => Err(CreationError::Magic),
    }
}

// ------------------------------------------------------------ seeds and addresses

const ENTRY_DOMAIN: &[u8] = b"wylls.creation.entry/1";
const VERSION_DOMAIN: &[u8] = b"wylls.creation.version/1";

/// `sha256("wylls.creation.entry/1" ‖ author ‖ name)`: the entry's whole key.
pub fn entry_key(author: &[u8; 32], name: &Name) -> [u8; 32] {
    sha256(&[ENTRY_DOMAIN, author, name.as_bytes()])
}

/// `ce ‖ hex(entry_key[0..15])`.
pub fn entry_seed(author: &[u8; 32], name: &Name) -> Seed {
    Seed::new(entry::SEED_TAG, &entry_key(author, name)[..15])
}

/// `cv ‖ hex(sha256("wylls.creation.version/1" ‖ entry_key (32 B) ‖ major ‖
/// minor ‖ patch as u32 LE)[0..15])` (verify-pr329: the whole entry key, so
/// no one can grind a name onto a victim's version accounts).
pub fn version_seed(author: &[u8; 32], name: &Name, v: Semver) -> Seed {
    let k = entry_key(author, name);
    let h = sha256(&[
        VERSION_DOMAIN,
        &k,
        &v.major.to_le_bytes(),
        &v.minor.to_le_bytes(),
        &v.patch.to_le_bytes(),
    ]);
    Seed::new(version::SEED_TAG, &h[..15])
}

/// The entry's address: `create_with_seed(Season PDA, seed, program)`
/// (Q-6CL-5 = A: per world).
pub fn entry_address(ctx: &AddrCtx, author: &[u8; 32], name: &Name) -> [u8; 32] {
    ctx.of(&entry_seed(author, name))
}

pub fn version_address(ctx: &AddrCtx, author: &[u8; 32], name: &Name, v: Semver) -> [u8; 32] {
    ctx.of(&version_seed(author, name, v))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tiles(size: usize, fields: &[(usize, usize, &str)]) {
        let mut at = 0;
        for &(off, w, name) in fields {
            assert_eq!(off, at, "{name} starts at {off}, expected {at}");
            at += w;
        }
        assert_eq!(at, size);
    }

    #[test]
    fn fields_tile_both_accounts() {
        tiles(entry::SIZE, entry::FIELDS);
        tiles(version::SIZE, version::FIELDS);
    }

    #[test]
    fn rents_are_the_plans() {
        assert_eq!(rent_exempt(entry::SIZE), 2_115_840);
        assert_eq!(rent_exempt(version::SIZE), 2_227_200);
    }

    #[test]
    fn proposed_numbers_are_still_free_in_rev_8() {
        use crate::feature_registry::{self as fr, Owner};
        assert_eq!(
            fr::owner_of(fr::TAG_BANDS, proposed::TAG_CREATION_RECORD as u32),
            Some(Owner::Free)
        );
        for k in [
            proposed::RECORD_CREATION_PUBLISHED,
            proposed::RECORD_CREATION_STATUS,
        ] {
            assert_eq!(
                fr::owner_of(fr::RECORD_KIND_BANDS, k as u32),
                Some(Owner::Free),
                "record {k}"
            );
        }
        for e in proposed::ERR_NOT_AUTHOR..=proposed::ERR_BAD_STATUS {
            assert_eq!(
                fr::owner_of(fr::ERROR_BANDS, e),
                Some(Owner::Free),
                "error {e}"
            );
        }
        for k in [proposed::ACCOUNT_KIND_ENTRY, proposed::ACCOUNT_KIND_VERSION] {
            assert_eq!(
                fr::owner_of(fr::ACCOUNT_KIND_BANDS, k as u32),
                None,
                "account kind {k}"
            );
        }
        assert!(fr::VERSION_BITS
            .iter()
            .all(|b| b.bit & proposed::VERSION_BIT == 0));
        // the magics are no allocated account's
        for k in crate::v2::layout::AccountKind::ALL {
            assert_ne!(k.magic(), entry::MAGIC);
            assert_ne!(k.magic(), version::MAGIC);
        }
    }

    #[test]
    fn seeds_fit_a_with_seed_address() {
        let n = Name::new(b"a-name-of-forty-characters-0123456789abc").unwrap();
        assert_eq!(n.len(), 40);
        let s = entry_seed(&[7; 32], &n);
        assert_eq!(s.len(), 32);
        assert_eq!(&s.as_bytes()[..2], b"ce");
        let v = version_seed(&[7; 32], &n, Semver::new(999_999, 0, 1).unwrap());
        assert_eq!(v.len(), 32);
        assert_eq!(&v.as_bytes()[..2], b"cv");
    }

    #[test]
    fn grammar_edges() {
        assert!(Name::new(b"ab").is_none());
        assert!(Name::new(b"-ab").is_none());
        assert!(Name::new(b"Abc").is_none());
        assert!(Name::new(b"a_c").is_none());
        assert!(Name::new(b"0--").is_some());
        assert!(Semver::parse(b"1.2.3") == Semver::new(1, 2, 3));
        for bad in [
            &b"01.2.3"[..],
            b"1.2",
            b"1.2.3.4",
            b"1000000.0.0",
            b"1.-2.3",
            b"",
            b"1..3",
            b"1.2.3 ",
        ] {
            assert!(
                Semver::parse(bad).is_none(),
                "{:?}",
                core::str::from_utf8(bad)
            );
        }
        assert!(Semver::parse(b"999999.0.0").is_some());
        assert!(Semver::new(1_000_000, 0, 0).is_none());
        assert!(Semver::new(1, 10, 0) > Semver::new(1, 9, 99));
    }
}

// ------------------------------------------------------------ PS2 records (slice 3)

/// **Slice 3 (TEST-ONLY, same feature): the PS2 log bodies of records 120
/// `CREATION_PUBLISHED` and 121 `CREATION_STATUS`** (Q-6S2-2 → pinned here
/// and in `workstreams/06-creation/src/chainlink/logrec.mjs` together;
/// choices Q-6S3-1..3 of `reports/item6-slice3.md`).
///
/// The body is the v2 PS2 body (`crate::v2::log`): `version u8 (= 1) ‖
/// kind u8 ‖ bell u32 ‖ key ‖ payload ‖ n_links u8`. Both kinds chain no
/// entity (`n_links = 0`, like `RESIDENT_JOINED` and `GRANT_CLOSED`): they
/// move no resource. The kinds stay out of `CqKind` (not allocated), so a
/// default reader refuses them as an unknown kind.
///
/// - **120 `CREATION_PUBLISHED`** (144 B with the tail; a listed soft-size
///   exception like CONQUEST, Q-6S3-1): key `entry` (15) = `entry_key[0..15]`
///   (the seed's raw bytes); payload `author` 32, `name_len` 1, `name` 40,
///   `major`/`minor`/`patch` u32 ×3, `flags` 1 (bit 0 = derived_from set),
///   `content_hash` 32, `status_seq` u32 (the entry's sequence **after**
///   this record). The derived-from hash is not repeated: the version
///   account and the content-hashed manifest both carry it.
/// - **121 `CREATION_STATUS`** (27 B): key `entry` (15); payload `status`
///   1, `status_seq` u32 (after the change).
///
/// A reader checks that a PUBLISHED key is the author's and name's
/// (`Key`), so a record cannot name one entry and file under another.
pub mod log {
    use super::{entry_key, Name, Semver, Status, NAME_MAX, NAME_MIN, VERSION_PART_MAX};
    use crate::bytes::{rd_arr, rd_u32, wr_arr, wr_u32};

    /// The PS2 body version byte (`crate::log::VERSION`).
    pub const BODY_VERSION: u8 = crate::log::VERSION;
    pub const KIND_PUBLISHED: u8 = super::proposed::RECORD_CREATION_PUBLISHED;
    pub const KIND_STATUS: u8 = super::proposed::RECORD_CREATION_STATUS;
    /// `version ‖ kind ‖ bell`.
    pub const HEAD: usize = 6;
    pub const KEY_LEN: usize = 15;

    /// Offsets of CREATION_PUBLISHED (whole body).
    pub mod published {
        pub const BELL: usize = 2;
        pub const KEY: usize = 6;
        pub const AUTHOR: usize = 21;
        pub const NAME_LEN: usize = 53;
        pub const NAME: usize = 54;
        pub const MAJOR: usize = 94;
        pub const MINOR: usize = 98;
        pub const PATCH: usize = 102;
        pub const FLAGS: usize = 106;
        pub const CONTENT_HASH: usize = 107;
        pub const STATUS_SEQ: usize = 139;
        pub const N_LINKS: usize = 143;
        /// With the (empty) tail.
        pub const SIZE: usize = 144;
        /// `(offset, width, name)` of the whole body, in order.
        pub const FIELDS: &[(usize, usize, &str)] = &[
            (0, 1, "version"),
            (1, 1, "kind"),
            (BELL, 4, "bell"),
            (KEY, 15, "entry"),
            (AUTHOR, 32, "author"),
            (NAME_LEN, 1, "name_len"),
            (NAME, 40, "name"),
            (MAJOR, 4, "major"),
            (MINOR, 4, "minor"),
            (PATCH, 4, "patch"),
            (FLAGS, 1, "flags"),
            (CONTENT_HASH, 32, "content_hash"),
            (STATUS_SEQ, 4, "status_seq"),
            (N_LINKS, 1, "n_links"),
        ];
    }

    /// Offsets of CREATION_STATUS (whole body).
    pub mod status {
        pub const BELL: usize = 2;
        pub const KEY: usize = 6;
        pub const STATUS: usize = 21;
        pub const STATUS_SEQ: usize = 22;
        pub const N_LINKS: usize = 26;
        pub const SIZE: usize = 27;
        pub const FIELDS: &[(usize, usize, &str)] = &[
            (0, 1, "version"),
            (1, 1, "kind"),
            (BELL, 4, "bell"),
            (KEY, 15, "entry"),
            (STATUS, 1, "status"),
            (STATUS_SEQ, 4, "status_seq"),
            (N_LINKS, 1, "n_links"),
        ];
    }

    /// Why bytes are not a creation record (the JS `LOG_CORRUPT` details).
    #[derive(Clone, Copy, Debug, PartialEq, Eq)]
    pub enum LogError {
        /// Not exactly the kind's size (or shorter than a head).
        Size,
        /// Body version ≠ 1.
        Version,
        /// Neither 120 nor 121.
        Kind,
        /// A non-empty tail.
        Links,
        /// A PUBLISHED key that is not `entry_key(author, name)[0..15]`.
        Key,
        NameLength,
        NamePadding,
        NameGrammar,
        VersionPart,
        Flags,
        StatusByte,
        /// `status_seq` 0 (every record leaves the entry at ≥ 1).
        StatusSeq,
    }

    #[derive(Clone, Copy, Debug, PartialEq, Eq)]
    pub struct Published {
        pub bell: u32,
        pub author: [u8; 32],
        pub name: Name,
        pub version: Semver,
        pub derived: bool,
        pub content_hash: [u8; 32],
        pub status_seq: u32,
    }

    #[derive(Clone, Copy, Debug, PartialEq, Eq)]
    pub struct StatusChanged {
        pub bell: u32,
        pub entry: [u8; KEY_LEN],
        pub status: Status,
        pub status_seq: u32,
    }

    #[derive(Clone, Copy, Debug, PartialEq, Eq)]
    pub enum LogRecord {
        Published(Published),
        Status(StatusChanged),
    }

    /// The record key of an entry: `entry_key(author, name)[0..15]`.
    pub fn entry_of(author: &[u8; 32], name: &Name) -> [u8; KEY_LEN] {
        let mut k = [0u8; KEY_LEN];
        k.copy_from_slice(&entry_key(author, name)[..KEY_LEN]);
        k
    }

    impl Published {
        pub fn entry(&self) -> [u8; KEY_LEN] {
            entry_of(&self.author, &self.name)
        }
        pub fn encode(&self) -> [u8; published::SIZE] {
            use published as o;
            let mut d = [0u8; o::SIZE];
            d[0] = BODY_VERSION;
            d[1] = KIND_PUBLISHED;
            wr_u32(&mut d, o::BELL, self.bell);
            wr_arr(&mut d, o::KEY, &self.entry());
            wr_arr(&mut d, o::AUTHOR, &self.author);
            d[o::NAME_LEN] = self.name.len() as u8;
            wr_arr(&mut d, o::NAME, self.name.as_bytes());
            wr_u32(&mut d, o::MAJOR, self.version.major);
            wr_u32(&mut d, o::MINOR, self.version.minor);
            wr_u32(&mut d, o::PATCH, self.version.patch);
            d[o::FLAGS] = self.derived as u8;
            wr_arr(&mut d, o::CONTENT_HASH, &self.content_hash);
            wr_u32(&mut d, o::STATUS_SEQ, self.status_seq);
            d[o::N_LINKS] = 0;
            d
        }
    }

    impl StatusChanged {
        pub fn encode(&self) -> [u8; status::SIZE] {
            use status as o;
            let mut d = [0u8; o::SIZE];
            d[0] = BODY_VERSION;
            d[1] = KIND_STATUS;
            wr_u32(&mut d, o::BELL, self.bell);
            wr_arr(&mut d, o::KEY, &self.entry);
            d[o::STATUS] = self.status as u8;
            wr_u32(&mut d, o::STATUS_SEQ, self.status_seq);
            d[o::N_LINKS] = 0;
            d
        }
    }

    fn part(d: &[u8], off: usize) -> Result<u32, LogError> {
        let n = rd_u32(d, off).ok_or(LogError::Size)?;
        if n > VERSION_PART_MAX {
            return Err(LogError::VersionPart);
        }
        Ok(n)
    }

    fn seq(d: &[u8], off: usize) -> Result<u32, LogError> {
        match rd_u32(d, off).ok_or(LogError::Size)? {
            0 => Err(LogError::StatusSeq),
            n => Ok(n),
        }
    }

    /// Decodes a whole PS2 body (with its tail) of kind 120 or 121. The
    /// checks run in a fixed order (head, size, tail, then the fields in
    /// offset order) so JS and Rust name the same reason.
    pub fn decode(d: &[u8]) -> Result<LogRecord, LogError> {
        if d.len() < HEAD {
            return Err(LogError::Size);
        }
        if d[0] != BODY_VERSION {
            return Err(LogError::Version);
        }
        let bell = rd_u32(d, 2).ok_or(LogError::Size)?;
        match d[1] {
            KIND_PUBLISHED => {
                use published as o;
                if d.len() != o::SIZE {
                    return Err(LogError::Size);
                }
                if d[o::N_LINKS] != 0 {
                    return Err(LogError::Links);
                }
                let author: [u8; 32] = rd_arr(d, o::AUTHOR).ok_or(LogError::Size)?;
                let n = d[o::NAME_LEN] as usize;
                if !(NAME_MIN..=NAME_MAX).contains(&n) {
                    return Err(LogError::NameLength);
                }
                if d[o::NAME + n..o::NAME + NAME_MAX].iter().any(|&b| b != 0) {
                    return Err(LogError::NamePadding);
                }
                let name = Name::new(&d[o::NAME..o::NAME + n]).ok_or(LogError::NameGrammar)?;
                let version = Semver {
                    major: part(d, o::MAJOR)?,
                    minor: part(d, o::MINOR)?,
                    patch: part(d, o::PATCH)?,
                };
                let flags = d[o::FLAGS];
                if flags & !1 != 0 {
                    return Err(LogError::Flags);
                }
                let content_hash = rd_arr(d, o::CONTENT_HASH).ok_or(LogError::Size)?;
                let status_seq = seq(d, o::STATUS_SEQ)?;
                let p = Published {
                    bell,
                    author,
                    name,
                    version,
                    derived: flags & 1 == 1,
                    content_hash,
                    status_seq,
                };
                if d[o::KEY..o::KEY + KEY_LEN] != p.entry() {
                    return Err(LogError::Key);
                }
                Ok(LogRecord::Published(p))
            }
            KIND_STATUS => {
                use status as o;
                if d.len() != o::SIZE {
                    return Err(LogError::Size);
                }
                if d[o::N_LINKS] != 0 {
                    return Err(LogError::Links);
                }
                let status = Status::from_u8(d[o::STATUS]).ok_or(LogError::StatusByte)?;
                Ok(LogRecord::Status(StatusChanged {
                    bell,
                    entry: rd_arr(d, o::KEY).ok_or(LogError::Size)?,
                    status,
                    status_seq: seq(d, o::STATUS_SEQ)?,
                }))
            }
            _ => Err(LogError::Kind),
        }
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn fields_tile_both_records() {
            for (size, fields) in [
                (published::SIZE, published::FIELDS),
                (status::SIZE, status::FIELDS),
            ] {
                let mut at = 0;
                for &(off, w, name) in fields {
                    assert_eq!(off, at, "{name}");
                    at += w;
                }
                assert_eq!(at, size);
            }
        }

        #[test]
        fn kinds_are_still_unknown_to_the_v2_decoder() {
            let p = Published {
                bell: 7,
                author: [3; 32],
                name: Name::new(b"tidy-cart").unwrap(),
                version: Semver::new(1, 2, 3).unwrap(),
                derived: true,
                content_hash: [9; 32],
                status_seq: 2,
            };
            let b = p.encode();
            assert_eq!(decode(&b), Ok(LogRecord::Published(p)));
            assert!(crate::v2::log::decode(&b).is_err());
            let s = StatusChanged {
                bell: 8,
                entry: p.entry(),
                status: Status::Withdrawn,
                status_seq: 3,
            };
            assert_eq!(decode(&s.encode()), Ok(LogRecord::Status(s)));
            assert!(crate::v2::log::decode(&s.encode()).is_err());
        }
    }
}
