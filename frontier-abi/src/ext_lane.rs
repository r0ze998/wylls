//! **⑪(b) declarative extensions, slice 5 (opt-in feature `ext-lane`,
//! LOCALNET ONLY)**: the bytes of the six extension instructions on the
//! band workstream 4 reserved for ⑪ (`feature_registry`: tags 0xE8–0xED,
//! account kinds 27–30, record kinds 135–144, error codes 150–169), their
//! four accounts and their log records. Plan:
//! `docs/design/extensions/item11b-plan.md` §6.5.
//!
//! Off by default: with the feature off nothing here is compiled, so the
//! program, the verifier, the vectors and every hash are built exactly as
//! before. The only program build that reads it is the isolated localnet
//! lane `permutation-frontier` `localnet-ext-sbf` (program id `[0x45; 32]`,
//! marker `PSF_LOCALNET_EXT_SBF_BUILD`, never deployable).
//!
//! | tag | instruction | data after the tag |
//! |---|---|---|
//! | 0xE8 | ExtWriteManifest | `offset u16, n u16, bytes[n]` |
//! | 0xE9 | ExtPublish | `has_supersedes u8, supersedes [32]` |
//! | 0xEA | ExtSetStatus | `status u8` |
//! | 0xEB | ExtGrant | `entries u8, revoked u8, calls u32, expires i64, per_call [i64; 8], budget [i64; 8]` |
//! | 0xEC | ExtCall | `entry u8, n u8, args [i64; n], seq u64` |
//! | 0xED | ExtWithdraw | `seq u64` |
//!
//! Owner decisions implemented: Q-11B-2 = A (no Burn: the body decoder
//! refuses it `NotInSlice` at publication), Q-11B-3 = A (a call is not an
//! owner action: the Holding's dormancy clock is not reset), Q-11B-4 = A
//! (anyone registers; a registration starts **Pending** and only the
//! operator, the program's upgrade authority, activates it; the operator can
//! pause or revoke; the user's own escrow can always be withdrawn once the
//! extension stops, the grant ends or the core changes), Q-11B2-4 = B (the
//! instance account is never closed; the exit sets a 1-byte `closed` flag),
//! Q-VPR560-1 = A (an escrow and a grant never cross worlds: both carry the
//! Season id in their seeds).

/// The six instruction tags.
pub const TAG_WRITE_MANIFEST: u8 = 0xE8;
pub const TAG_PUBLISH: u8 = 0xE9;
pub const TAG_SET_STATUS: u8 = 0xEA;
pub const TAG_GRANT: u8 = 0xEB;
pub const TAG_CALL: u8 = 0xEC;
pub const TAG_WITHDRAW: u8 = 0xED;

/// Whether `t` is one of the extension tags.
pub const fn is_ext_tag(t: u8) -> bool {
    t >= TAG_WRITE_MANIFEST && t <= TAG_WITHDRAW
}

/// The exit's entry id in a step (ext-kernel `receipt::WITHDRAW`; the
/// verifier's VE uses the same value).
pub const WITHDRAW_ENTRY: u8 = 0xFF;

/// Account kinds (workstream 4's ⑪ band 27–30).
pub const KIND_REGISTRATION: u8 = 27;
pub const KIND_GRANT: u8 = 28;
pub const KIND_INSTANCE: u8 = 29;
pub const KIND_BUFFER: u8 = 30;

/// PDA seed prefixes. The registration (`xr‖manifest id`) and the buffer
/// (`xb‖author`) are program-wide. The grant and the instance are one
/// world's each (Q-VPR560-1 = A, r0ze 12-07 18:57): `xg‖le64(season
/// id)‖wallet‖manifest id` and `xi‖le64(season id)‖wallet‖manifest id`, so
/// an escrow locked from a Holding of Season S is only ever released into a
/// Holding of Season S. (In the continuous world a Season is the world, not
/// a period; `workstreams/11-extensions/09-continuing-world.ja.md` r4 wrote
/// "not Season-rooted" when a Season was still a period.)
pub const SEED_REGISTRATION: &[u8] = b"xr";
pub const SEED_GRANT: &[u8] = b"xg";
pub const SEED_INSTANCE: &[u8] = b"xi";
pub const SEED_BUFFER: &[u8] = b"xb";

/// Registration statuses. A new registration is `PENDING` (Q-11B-4 = A).
pub const STATUS_PENDING: u8 = 0;
pub const STATUS_ACTIVE: u8 = 1;
pub const STATUS_PAUSED: u8 = 2;
pub const STATUS_REVOKED: u8 = 3;

/// Record kinds, logged as `sol_log_data(["PSX1", kind, body])` (a local
/// form only: not a PS2 record, no entity chain; the PS2 form is part of
/// the world-4 build).
pub const LOG_PREFIX: &[u8] = b"PSX1";
pub const REC_PUBLISHED: u8 = 135;
pub const REC_STATUS: u8 = 136;
pub const REC_RECEIPT: u8 = 137;
pub const REC_GRANT: u8 = 138;

/// The program's extension refusals (workstream 4's ⑪ error band 150–169).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u32)]
pub enum ExtError {
    /// Bad instruction data (length, a field out of range).
    BadData = 150,
    /// The manifest does not decode (header or body) or fails the static check.
    BadManifest = 151,
    /// The manifest's body names Burn or Emit (not in v1; Q-11B-2 = A).
    NotInSlice = 152,
    /// The signer is not who the rule needs (author, operator, wallet,
    /// session before its expiry).
    NotSigned = 153,
    /// The id is already registered.
    AlreadyRegistered = 154,
    /// No such registration / the account is not one.
    NotRegistered = 155,
    /// The registration is Pending (not yet activated by the operator).
    NotActive = 156,
    Paused = 157,
    Revoked = 158,
    /// The manifest pins another core (program version, ruleset hash).
    CoreVersion = 159,
    /// No grant, or a grant for another manifest.
    NoGrant = 160,
    /// The grant is revoked, expired, does not allow the entry, has no calls
    /// left, or the call's locks exceed its caps.
    GrantRefused = 161,
    /// `max_instances` instances were already created.
    InstanceCap = 162,
    /// The call's `seq` is not the instance's.
    SeqMismatch = 163,
    /// The rules refused the run (`effects::EffectError`; the sub-code is logged).
    RulesRefuse = 164,
    /// The exit is not open (the extension is active, the grant live, the core unchanged).
    ExitNotOpen = 165,
    /// The instance is closed (after its exit) or has nothing to withdraw.
    InstanceClosed = 166,
    /// The holding is not the citizen's, not live, or the citizen is not a plain wallet citizen.
    NotOwner = 167,
    /// A status change the rule does not allow (back to Pending, after a
    /// revocation, an author activating).
    BadStatus = 168,
    /// The supersedes link names a registration of another author.
    NotAuthor = 169,
}

impl ExtError {
    pub const fn code(self) -> u32 {
        self as u32
    }
}

/// The manifest header (`WXM1`, ext-kernel `manifest.rs`): what precedes the
/// kernel body.
pub mod manifest {
    pub const MAGIC: [u8; 4] = *b"WXM1";
    pub const SCHEMA: u8 = 1;
    pub const EFFECT_SET: u8 = 1;
    pub const MAX_BYTES: usize = 1_024;
    pub const MAX_NAME: usize = 32;
    /// Domain of the manifest id (ext-kernel `manifest::id_of`).
    pub const ID_DOMAIN: &[u8] = b"WYLLS-EXT-MANIFEST\0";

    /// The header fields and where the body begins.
    #[derive(Clone, Copy, Debug, PartialEq, Eq)]
    pub struct Header {
        pub program_version: u16,
        pub ruleset_hash: [u8; 32],
        pub author: [u8; 32],
        pub name_len: u8,
        pub body_at: usize,
    }

    /// Parses the header (magic, schema, effect set, core pin, author,
    /// name ≤ 32 bytes). The body is not read here.
    pub fn header(b: &[u8]) -> Option<Header> {
        if b.len() > MAX_BYTES || b.len() < 73 {
            return None;
        }
        if b[0..4] != MAGIC || b[4] != SCHEMA || b[5] != EFFECT_SET {
            return None;
        }
        let program_version = u16::from_le_bytes([b[6], b[7]]);
        let ruleset_hash: [u8; 32] = b[8..40].try_into().ok()?;
        let author: [u8; 32] = b[40..72].try_into().ok()?;
        let name_len = b[72];
        if name_len as usize > MAX_NAME {
            return None;
        }
        let body_at = 73 + name_len as usize;
        if body_at > b.len() {
            return None;
        }
        Some(Header {
            program_version,
            ruleset_hash,
            author,
            name_len,
            body_at,
        })
    }
}

/// ExtBuffer (kind 30, `xb‖author`): the manifest written in parts.
pub mod buffer {
    pub const MAGIC: [u8; 8] = *b"PSF1XBUF";
    pub const AUTHOR: usize = 8;
    pub const LEN: usize = 40;
    pub const BYTES: usize = 48;
    pub const SIZE: usize = BYTES + super::manifest::MAX_BYTES; // 1,072
}

/// ExtRegistration (kind 27, `xr‖manifest id`): 160 B + the manifest bytes.
pub mod registration {
    pub const MAGIC: [u8; 8] = *b"PSF1XREG";
    pub const MANIFEST_ID: usize = 8;
    pub const BODY_ID: usize = 40;
    pub const AUTHOR: usize = 72;
    pub const SUPERSEDES: usize = 104;
    pub const STATUS: usize = 136;
    pub const CREATED: usize = 140;
    pub const STATUS_TS: usize = 144;
    pub const LEN: usize = 152;
    pub const BYTES: usize = 160;
    pub const fn size(len: usize) -> usize {
        BYTES + len
    }
}

/// ExtGrant (kind 28, `xg‖le64(season id)‖wallet‖manifest id`): 216 B (ext-kernel `grant.rs`).
pub mod grant {
    pub const MAGIC: [u8; 8] = *b"PSF1XGRT";
    pub const WALLET: usize = 8;
    pub const MANIFEST_ID: usize = 40;
    pub const ENTRIES: usize = 72;
    pub const REVOKED: usize = 73;
    pub const CALLS_LEFT: usize = 76;
    pub const EXPIRES_TS: usize = 80;
    pub const PER_CALL: usize = 88;
    pub const BUDGET: usize = 152;
    pub const SIZE: usize = 216;
}

/// ExtInstance (kind 29, `xi‖le64(season id)‖wallet‖manifest id`): the plan's §6.2 layout
/// (240 B with the step-chain head, Q-FTG13-1 = A) plus the exit's `closed`
/// byte (Q-11B2-4 = B): 241 B.
pub mod instance {
    pub const MAGIC: [u8; 8] = *b"PSF1XINS";
    /// The kernel body id (`effects::Body::id`, what the step chain hashes).
    pub const BODY_ID: usize = 8;
    /// The owner's stable identity: the Citizen's wallet.
    pub const OWNER: usize = 40;
    pub const SEQ: usize = 72;
    pub const FIELDS: usize = 80;
    pub const ESCROW: usize = 144;
    pub const HEAD: usize = 208;
    pub const CLOSED: usize = 240;
    pub const SIZE: usize = 241;
}

/// Little-endian readers over a byte slice (`None` past the end).
pub fn rd_i64(d: &[u8], o: usize) -> Option<i64> {
    Some(i64::from_le_bytes(d.get(o..o + 8)?.try_into().ok()?))
}
pub fn rd_u64(d: &[u8], o: usize) -> Option<u64> {
    Some(u64::from_le_bytes(d.get(o..o + 8)?.try_into().ok()?))
}
pub fn rd_u32(d: &[u8], o: usize) -> Option<u32> {
    Some(u32::from_le_bytes(d.get(o..o + 4)?.try_into().ok()?))
}
pub fn rd_u16(d: &[u8], o: usize) -> Option<u16> {
    Some(u16::from_le_bytes(d.get(o..o + 2)?.try_into().ok()?))
}
pub fn rd_32(d: &[u8], o: usize) -> Option<[u8; 32]> {
    d.get(o..o + 32)?.try_into().ok()
}

/// Instruction data.
pub mod ix {
    use alloc::vec::Vec;

    pub const RESOURCES: usize = 8;
    pub const MAX_ARGS: usize = 4;
    /// The largest part one ExtWriteManifest carries (fits a 1,232 B transaction).
    pub const MAX_PART: usize = 900;

    #[derive(Clone, Debug, PartialEq, Eq)]
    pub struct WriteManifest<'a> {
        pub offset: u16,
        pub bytes: &'a [u8],
    }

    #[derive(Clone, Copy, Debug, PartialEq, Eq)]
    pub struct Grant {
        pub entries: u8,
        pub revoked: bool,
        pub calls: u32,
        pub expires_ts: i64,
        pub per_call: [i64; RESOURCES],
        pub budget: [i64; RESOURCES],
    }

    #[derive(Clone, Debug, PartialEq, Eq)]
    pub struct Call {
        pub entry: u8,
        pub args: Vec<i64>,
        pub seq: u64,
    }

    fn i64s(d: &[u8]) -> [i64; RESOURCES] {
        core::array::from_fn(|i| i64::from_le_bytes(d[8 * i..8 * i + 8].try_into().unwrap()))
    }

    pub fn write_manifest(offset: u16, bytes: &[u8]) -> Vec<u8> {
        let mut d = Vec::with_capacity(5 + bytes.len());
        d.push(super::TAG_WRITE_MANIFEST);
        d.extend_from_slice(&offset.to_le_bytes());
        d.extend_from_slice(&(bytes.len() as u16).to_le_bytes());
        d.extend_from_slice(bytes);
        d
    }
    pub fn decode_write_manifest(d: &[u8]) -> Option<WriteManifest<'_>> {
        if d.first() != Some(&super::TAG_WRITE_MANIFEST) || d.len() < 5 {
            return None;
        }
        let offset = u16::from_le_bytes([d[1], d[2]]);
        let n = u16::from_le_bytes([d[3], d[4]]) as usize;
        if d.len() != 5 + n || n == 0 || n > MAX_PART {
            return None;
        }
        Some(WriteManifest {
            offset,
            bytes: &d[5..],
        })
    }

    pub fn publish(supersedes: Option<[u8; 32]>) -> Vec<u8> {
        let mut d = Vec::with_capacity(34);
        d.push(super::TAG_PUBLISH);
        d.push(supersedes.is_some() as u8);
        d.extend_from_slice(&supersedes.unwrap_or([0; 32]));
        d
    }
    pub fn decode_publish(d: &[u8]) -> Option<Option<[u8; 32]>> {
        if d.len() != 34 || d[0] != super::TAG_PUBLISH {
            return None;
        }
        let id: [u8; 32] = d[2..34].try_into().ok()?;
        match d[1] {
            0 if id == [0; 32] => Some(None),
            1 => Some(Some(id)),
            _ => None,
        }
    }

    pub fn set_status(status: u8) -> Vec<u8> {
        alloc::vec![super::TAG_SET_STATUS, status]
    }
    pub fn decode_set_status(d: &[u8]) -> Option<u8> {
        match d {
            [super::TAG_SET_STATUS, s] if *s <= super::STATUS_REVOKED => Some(*s),
            _ => None,
        }
    }

    pub const GRANT_LEN: usize = 1 + 1 + 1 + 4 + 8 + 64 + 64;
    pub fn grant(g: &Grant) -> Vec<u8> {
        let mut d = Vec::with_capacity(GRANT_LEN);
        d.push(super::TAG_GRANT);
        d.push(g.entries);
        d.push(g.revoked as u8);
        d.extend_from_slice(&g.calls.to_le_bytes());
        d.extend_from_slice(&g.expires_ts.to_le_bytes());
        for v in g.per_call.iter().chain(g.budget.iter()) {
            d.extend_from_slice(&v.to_le_bytes());
        }
        d
    }
    pub fn decode_grant(d: &[u8]) -> Option<Grant> {
        if d.len() != GRANT_LEN || d[0] != super::TAG_GRANT || d[2] > 1 {
            return None;
        }
        Some(Grant {
            entries: d[1],
            revoked: d[2] == 1,
            calls: u32::from_le_bytes(d[3..7].try_into().ok()?),
            expires_ts: i64::from_le_bytes(d[7..15].try_into().ok()?),
            per_call: i64s(&d[15..79]),
            budget: i64s(&d[79..143]),
        })
    }

    pub fn call(entry: u8, args: &[i64], seq: u64) -> Vec<u8> {
        let mut d = Vec::with_capacity(11 + 8 * args.len());
        d.push(super::TAG_CALL);
        d.push(entry);
        d.push(args.len() as u8);
        for a in args {
            d.extend_from_slice(&a.to_le_bytes());
        }
        d.extend_from_slice(&seq.to_le_bytes());
        d
    }
    pub fn decode_call(d: &[u8]) -> Option<Call> {
        if d.len() < 3 || d[0] != super::TAG_CALL {
            return None;
        }
        let n = d[2] as usize;
        if n > MAX_ARGS || d.len() != 3 + 8 * n + 8 {
            return None;
        }
        let args = (0..n)
            .map(|i| i64::from_le_bytes(d[3 + 8 * i..11 + 8 * i].try_into().unwrap()))
            .collect();
        let seq = u64::from_le_bytes(d[3 + 8 * n..].try_into().ok()?);
        Some(Call {
            entry: d[1],
            args,
            seq,
        })
    }

    pub fn withdraw(seq: u64) -> Vec<u8> {
        let mut d = alloc::vec![super::TAG_WITHDRAW];
        d.extend_from_slice(&seq.to_le_bytes());
        d
    }
    pub fn decode_withdraw(d: &[u8]) -> Option<u64> {
        if d.len() != 9 || d[0] != super::TAG_WITHDRAW {
            return None;
        }
        Some(u64::from_le_bytes(d[1..9].try_into().ok()?))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_band_and_numbers_are_the_registry_s() {
        use crate::feature_registry::{
            Owner, ACCOUNT_KIND_BANDS, ERROR_BANDS, RECORD_KIND_BANDS, TAG_BANDS,
        };
        let owns = |bands: &[crate::feature_registry::Band], v: u32| {
            bands.iter().any(|b| b.owner == Owner::Ext && b.contains(v))
        };
        for t in 0..=255u8 {
            assert_eq!(is_ext_tag(t), owns(TAG_BANDS, t as u32), "tag {t:#x}");
        }
        for k in [KIND_REGISTRATION, KIND_GRANT, KIND_INSTANCE, KIND_BUFFER] {
            assert!(owns(ACCOUNT_KIND_BANDS, k as u32));
        }
        for k in [REC_PUBLISHED, REC_STATUS, REC_RECEIPT, REC_GRANT] {
            assert!(owns(RECORD_KIND_BANDS, k as u32));
        }
        for c in 150..=169u32 {
            assert!(owns(ERROR_BANDS, c));
        }
        assert_eq!(ExtError::BadData.code(), 150);
        assert_eq!(ExtError::NotAuthor.code(), 169);
    }

    #[test]
    fn instruction_data_round_trips_and_refuses_noise() {
        let w = ix::write_manifest(7, &[1, 2, 3]);
        assert_eq!(
            ix::decode_write_manifest(&w),
            Some(ix::WriteManifest {
                offset: 7,
                bytes: &[1, 2, 3]
            })
        );
        assert_eq!(ix::decode_write_manifest(&w[..w.len() - 1]), None);
        assert_eq!(ix::decode_publish(&ix::publish(None)), Some(None));
        assert_eq!(
            ix::decode_publish(&ix::publish(Some([9; 32]))),
            Some(Some([9; 32]))
        );
        let mut bad = ix::publish(None);
        bad[5] = 1;
        assert_eq!(ix::decode_publish(&bad), None);
        assert_eq!(ix::decode_set_status(&ix::set_status(2)), Some(2));
        assert_eq!(ix::decode_set_status(&[TAG_SET_STATUS, 4]), None);
        let g = ix::Grant {
            entries: 0b11,
            revoked: false,
            calls: 5,
            expires_ts: 77,
            per_call: [1, 2, 3, 4, 5, 6, 7, 8],
            budget: [9; 8],
        };
        assert_eq!(ix::decode_grant(&ix::grant(&g)), Some(g));
        let c = ix::call(1, &[5, -6], 3);
        assert_eq!(
            ix::decode_call(&c),
            Some(ix::Call {
                entry: 1,
                args: alloc::vec![5, -6],
                seq: 3
            })
        );
        assert_eq!(ix::decode_call(&ix::call(1, &[0; 5], 0)), None);
        assert_eq!(ix::decode_withdraw(&ix::withdraw(9)), Some(9));
        assert_eq!(ix::decode_withdraw(&[TAG_WITHDRAW]), None);
    }

    #[test]
    fn manifest_header_bounds() {
        let mut m = alloc::vec::Vec::new();
        m.extend_from_slice(b"WXM1");
        m.extend_from_slice(&[1, 1]);
        m.extend_from_slice(&0x4804u16.to_le_bytes());
        m.extend_from_slice(&[3; 32]);
        m.extend_from_slice(&[4; 32]);
        m.push(2);
        m.extend_from_slice(b"ab");
        m.push(0); // body: no fields
        let h = manifest::header(&m).unwrap();
        assert_eq!(
            (h.program_version, h.author, h.body_at),
            (0x4804, [4; 32], 75)
        );
        let mut long = m.clone();
        long[72] = 33;
        assert_eq!(manifest::header(&long), None);
        let mut schema = m.clone();
        schema[4] = 2;
        assert_eq!(manifest::header(&schema), None);
        let mut set = m;
        set[5] = 2;
        assert_eq!(manifest::header(&set), None);
    }

    #[test]
    fn layout_sizes() {
        assert_eq!(instance::SIZE, 241);
        assert_eq!(instance::HEAD + 32, instance::CLOSED);
        assert_eq!(grant::BUDGET + 64, grant::SIZE);
        assert_eq!(buffer::SIZE, 1_072);
        assert_eq!(registration::size(0), 160);
    }
}
