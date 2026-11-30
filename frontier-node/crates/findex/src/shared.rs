//! keeper-herald-share: transactions another process on this host already
//! fetched, read from its [`crate::Archive`] directory instead of asking the
//! RPC node again (`getTransaction`).
//!
//! The keeper and the herald poll the same program on the same public node
//! from the same IP. The node allows ≈ 10 calls of ONE method per 10 s per
//! IP, so the two compete for the one `getTransaction` budget, and on
//! 2026-11-30 the herald's faster pacer starved the keeper's feed for hours
//! (reports/rpc-load-audit.md). With [`SharedTxs`] on [`crate::RpcPoll::shared`]
//! the poller still LISTS every signature itself (`getSignaturesForAddress`
//! with its continuity / origin / witness checks: what exists, in which
//! order, is never taken from the other archive), and only the per-signature
//! fetch looks in the archive first.
//!
//! **What is checked, per record taken from the archive (no RPC call):**
//! - the frame's sha256 prefix and the manifest's sequence numbering (as
//!   [`crate::Archive`] reads it), the record's signature = the listed one;
//! - the wire bytes decode as exactly one canonical transaction
//!   ([`fclient::vtx::decode`] + re-encode = the bytes), its first
//!   signature is the listed one and EVERY signature verifies (ed25519)
//!   over its message: the bytes are the signed transaction, i.e. the
//!   bytes the node would serve;
//! - it names the program (static keys or its record's lookup addresses);
//!   a v0 record's lookup address counts fit its lookups;
//! - slot, failed-or-not and block time equal what the node's OWN listing
//!   says for that signature ([`fclient::rpc::SigInfo`]); block time only
//!   when the listing carries one (a `null` `blockTime` leaves the record's
//!   block time trusted, i.e. sampled like the metadata below).
//!
//! **What is NOT checked per record and therefore trusted from the archive
//! (the signature does not cover a transaction's metadata):** the log
//! lines, the error text and code beyond failed-or-not, compute units, fee
//! and a v0 transaction's lookup ADDRESSES (only their counts). These are
//! cross-checked by sampling: the first record taken from the archive and
//! then about one in `check_every` (chosen by a keyed hash of the signature
//! with a per-process random key, so the archive's writer cannot tell which
//! ones) are also fetched from the node and must equal it field for field
//! (`post` / `seq` aside: an RPC record has neither). `check_every = 1`
//! samples every record (nothing saved, everything checked). Any failed check — per record or sampled — turns sharing off
//! for the rest of the process ([`SharedTxs::disabled`]): every later fetch
//! goes to the node, as without sharing (records taken before that stay as
//! taken: turning off does not re-fetch them). A record the archive does not hold
//! (it is behind, its directory is missing, unreadable, rebuilt) is simply
//! fetched from the node; that is not a failure.
//!
//! So a corrupted archive, one of another program or cluster, or one whose
//! bytes were altered is never served (it fails the per-record checks). An
//! archive whose METADATA alone was altered consistently is caught with
//! probability ≈ 1 − (1 − 1/`check_every`)^k after k altered records (and
//! for sure if the first one is): sharing trusts the archive's writer, a
//! process of the same operator on the same host that read the same node at
//! the same (finalized) commitment, for what the sampled checks did not see.
//!
//! The reader never writes: it reads `manifest.json` and the segment bytes
//! the manifest names (frames are synced before a manifest names them, the
//! manifest is replaced atomically), so it is safe beside a live writer.

use std::collections::HashMap;
use std::fs::File;
use std::io::{BufReader, Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use solana_address::Address;

use crate::archive::{record_from_json, record_to_json, MANIFEST_VERSION};
use crate::codec::{Codec, FRAME_DECODE_MAX};
use fclient::ports::{Signature, TxRecord};
use fclient::rpc::SigInfo;

const FRAME_HEAD: u64 = 12;

/// `check_every`'s default: about one sampled node fetch per 16 records
/// taken from the archive (≈ 6 % of the `getTransaction` calls of an
/// unshared read).
pub const CHECK_EVERY_DEFAULT: u64 = 16;

#[derive(Clone, Debug)]
struct Seg {
    name: String,
    first_seq: u64,
    /// Bytes of the segment indexed so far.
    scanned: u64,
    /// The sequence the next indexed frame must carry.
    next_seq: u64,
}

#[derive(Clone, Copy, Debug)]
struct Loc {
    seg: usize,
    off: u64,
    len: u32,
}

/// A read-only view of an archive directory another process writes:
/// signature → where its frame is.
pub struct ArchiveView {
    dir: PathBuf,
    codec: Option<Codec>,
    segs: Vec<Seg>,
    index: HashMap<Signature, Loc>,
}

impl ArchiveView {
    /// No I/O: [`ArchiveView::refresh`] reads.
    pub fn new(dir: impl Into<PathBuf>) -> ArchiveView {
        ArchiveView {
            dir: dir.into(),
            codec: None,
            segs: vec![],
            index: HashMap::new(),
        }
    }

    pub fn dir(&self) -> &Path {
        &self.dir
    }

    /// Signatures indexed.
    pub fn len(&self) -> usize {
        self.index.len()
    }

    pub fn is_empty(&self) -> bool {
        self.index.is_empty()
    }

    fn reset(&mut self) {
        self.codec = None;
        self.segs.clear();
        self.index.clear();
    }

    /// Reads the manifest and indexes the frames it names that are not
    /// indexed yet. A missing manifest is an empty archive. A manifest that
    /// no longer extends what was indexed (rebuilt, rewound) starts over;
    /// a frame that does not check empties the index (every lookup then
    /// misses) and is an error.
    pub fn refresh(&mut self) -> Result<usize, String> {
        let r = self.refresh_inner();
        if r.is_err() {
            self.reset();
        }
        r
    }

    fn refresh_inner(&mut self) -> Result<usize, String> {
        let mp = self.dir.join("manifest.json");
        let raw = match open_regular(&mp).and_then(|mut f| {
            let mut b = vec![];
            f.read_to_end(&mut b).map(|_| b)
        }) {
            Ok(b) => b,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                self.reset();
                return Ok(0);
            }
            Err(e) => return Err(format!("{}: {e}", mp.display())),
        };
        let v: Value = serde_json::from_slice(&raw).map_err(|e| format!("manifest: {e}"))?;
        if v.get("version").and_then(|x| x.as_u64()) != Some(MANIFEST_VERSION) {
            return Err("manifest: version".into());
        }
        let codec = match v.get("codec") {
            None => Codec::Plain,
            Some(Value::String(w)) => Codec::from_word(Some(w))?,
            Some(_) => return Err("manifest: codec".into()),
        };
        let mut listed = vec![];
        for s in v
            .get("segments")
            .and_then(|x| x.as_array())
            .ok_or("manifest: segments")?
        {
            let name = s
                .get("name")
                .and_then(|x| x.as_str())
                .ok_or("manifest: name")?;
            // Only the archive's own file names (never a path elsewhere).
            if !(name.starts_with("seg-")
                && name.ends_with(".log")
                && !name.contains('/')
                && !name.contains('\\')
                && !name.contains(".."))
            {
                return Err(format!("manifest: segment name {name:?}"));
            }
            let u = |k: &str| {
                s.get(k)
                    .and_then(|x| x.as_u64())
                    .ok_or(format!("manifest: {k}"))
            };
            listed.push((name.to_string(), u("first_seq")?, u("bytes")?));
        }
        // Still the archive indexed so far?
        let same = self.codec.is_none_or(|c| c == codec)
            && self.segs.len() <= listed.len()
            && self
                .segs
                .iter()
                .zip(&listed)
                .all(|(a, (n, f, b))| &a.name == n && a.first_seq == *f && a.scanned <= *b);
        if !same {
            self.reset();
        }
        self.codec = Some(codec);
        let before = self.index.len();
        for (i, (name, first_seq, bytes)) in listed.into_iter().enumerate() {
            if i == self.segs.len() {
                if let Some(prev) = self.segs.last() {
                    if prev.next_seq != first_seq {
                        return Err(format!(
                            "{name}: starts at seq {first_seq}, the previous segment ends before {}",
                            prev.next_seq
                        ));
                    }
                }
                self.segs.push(Seg {
                    name,
                    first_seq,
                    scanned: 0,
                    next_seq: first_seq,
                });
            }
            let seg = &self.segs[i];
            if seg.scanned == bytes {
                continue;
            }
            let path = self.dir.join(&seg.name);
            let mut f = open_regular(&path).map_err(|e| format!("{}: {e}", seg.name))?;
            f.seek(SeekFrom::Start(seg.scanned))
                .map_err(|e| format!("{}: {e}", seg.name))?;
            let mut r = BufReader::new(f.take(bytes - seg.scanned));
            let (mut off, mut next) = (seg.scanned, seg.next_seq);
            while off < bytes {
                let p = read_frame(&mut r).map_err(|e| format!("{} at {off}: {e}", seg.name))?;
                let len = p.len() as u64;
                let v = decode_payload(codec, &p).map_err(|e| format!("{}: {e}", seg.name))?;
                let seq = v.get("seq").and_then(|x| x.as_u64());
                if seq != Some(next) {
                    return Err(format!("{}: seq {seq:?}, expected {next}", seg.name));
                }
                let sig: Signature = v
                    .get("signature")
                    .and_then(|x| x.as_str())
                    .and_then(|s| s.parse().ok())
                    .ok_or(format!("{}: seq {next}: signature", seg.name))?;
                self.index.insert(
                    sig,
                    Loc {
                        seg: i,
                        off,
                        len: len as u32,
                    },
                );
                off += FRAME_HEAD + len;
                next += 1;
            }
            let seg = &mut self.segs[i];
            seg.scanned = off;
            seg.next_seq = next;
        }
        Ok(self.index.len() - before)
    }

    /// The archived record of `sig` (`seq` as archived), read back and
    /// checked (frame, signature); `Ok(None)`: not indexed.
    pub fn get(&self, sig: &Signature) -> Result<Option<TxRecord>, String> {
        let Some(loc) = self.index.get(sig) else {
            return Ok(None);
        };
        let seg = &self.segs[loc.seg];
        let mut f = open_regular(&self.dir.join(&seg.name)).map_err(|e| e.to_string())?;
        f.seek(SeekFrom::Start(loc.off))
            .map_err(|e| e.to_string())?;
        let p = read_frame(&mut f)?;
        if p.len() != loc.len as usize {
            return Err(format!("{}: the frame at {} changed", seg.name, loc.off));
        }
        let v = decode_payload(self.codec.unwrap_or(Codec::Plain), &p)?;
        let r = record_from_json(&v)?;
        if r.signature != *sig {
            return Err(format!(
                "{}: the frame at {} is of {}",
                seg.name, loc.off, r.signature
            ));
        }
        Ok(Some(r))
    }
}

/// Opens an archive file (a segment or the manifest) only if it is a
/// regular file (after symlinks): a FIFO or a device under an archive name
/// would block `open` or `read` forever, stalling the keeper's tick
/// (verify-pr368 O9). The open itself never waits (`O_NONBLOCK`: a FIFO
/// opens at once, a socket refuses) and the check is on the opened handle
/// (`fstat`), so a file swapped for a FIFO between a check and the open
/// cannot hang it (verify-pr368b). `O_NONBLOCK` does nothing to reads of a
/// regular file.
fn open_regular(path: &Path) -> std::io::Result<File> {
    let mut o = std::fs::OpenOptions::new();
    o.read(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        o.custom_flags(libc::O_NONBLOCK);
    }
    let f = o.open(path)?;
    if !f.metadata()?.is_file() {
        return Err(std::io::Error::other("not a regular file"));
    }
    Ok(f)
}

fn read_frame(r: &mut impl Read) -> Result<Vec<u8>, String> {
    let mut head = [0u8; FRAME_HEAD as usize];
    r.read_exact(&mut head)
        .map_err(|e| format!("frame head: {e}"))?;
    let len = u32::from_le_bytes(head[..4].try_into().expect("4")) as usize;
    if len > FRAME_DECODE_MAX {
        return Err(format!("frame of {len} B"));
    }
    let mut p = vec![0u8; len];
    r.read_exact(&mut p).map_err(|e| format!("frame: {e}"))?;
    if Sha256::digest(&p)[..8] != head[4..12] {
        return Err("frame checksum".into());
    }
    Ok(p)
}

fn decode_payload(codec: Codec, p: &[u8]) -> Result<Value, String> {
    let p = codec.decode(p, FRAME_DECODE_MAX)?;
    serde_json::from_slice(&p).map_err(|e| e.to_string())
}

/// The record as an RPC poller would have made it: `seq` 0, no post-state
/// (an archive of a local feed carries post-state an RPC node never serves).
pub fn as_rpc_record(mut r: TxRecord) -> TxRecord {
    r.seq = 0;
    r.post.clear();
    r
}

/// The per-record checks (module note) of `r` against the node's listing
/// `s` of the signature for `program`.
pub fn check_record(r: &TxRecord, s: &SigInfo, program: &Address) -> Result<(), String> {
    if r.signature != s.signature {
        return Err(format!("record of {}, listed {}", r.signature, s.signature));
    }
    let d = fclient::vtx::decode(&r.tx).map_err(|e| format!("bytes: {e}"))?;
    if d.signature() != s.signature {
        return Err(format!("the bytes are of {}", d.signature()));
    }
    if fclient::vtx::wire(&d.tx)? != r.tx {
        return Err("the bytes are not canonical".into());
    }
    let ok = d.tx.verify_with_results();
    if ok.len() != d.signatures.len() || !ok.iter().all(|x| *x) {
        return Err("a signature does not verify".into());
    }
    d.check_loaded(&r.loaded)?;
    if !d.mentions(program, &r.loaded) {
        return Err(format!("does not name the program {program}"));
    }
    if r.slot != s.slot {
        return Err(format!("slot {}, the node lists {}", r.slot, s.slot));
    }
    if r.err.is_some() != s.failed {
        return Err(format!(
            "{}, the node lists it {}",
            if r.err.is_some() {
                "failed"
            } else {
                "succeeded"
            },
            if s.failed { "failed" } else { "succeeded" }
        ));
    }
    if let Some(bt) = s.block_time {
        if r.block_time != bt {
            return Err(format!("block time {}, the node lists {bt}", r.block_time));
        }
    }
    Ok(())
}

/// What [`SharedTxs::take`] found for a listed signature.
pub enum Shared {
    /// Use this record (checked) without asking the node.
    Use(TxRecord),
    /// Fetch from the node, then compare with this record
    /// ([`SharedTxs::compare`]).
    Sample(TxRecord),
    /// Fetch from the node (not held, or sharing is off).
    Fetch,
}

/// The sharing policy around an [`ArchiveView`] (module note).
pub struct SharedTxs {
    pub view: ArchiveView,
    /// About one in this many records taken is sampled (≥ 1; 1 = every one,
    /// which saves nothing but checks everything).
    pub check_every: u64,
    taken: u64,
    used: u64,
    sampled: u64,
    missed: u64,
    disabled: Option<String>,
    refresh_err: Option<String>,
    /// The sampling key (random per process; [`SharedTxs::with_seed`]).
    seed: u64,
}

impl SharedTxs {
    pub fn new(dir: impl Into<PathBuf>, check_every: u64) -> SharedTxs {
        use std::hash::BuildHasher;
        SharedTxs {
            view: ArchiveView::new(dir),
            check_every: check_every.max(1),
            seed: std::collections::hash_map::RandomState::new().hash_one(0x6b68_7321u64),
            taken: 0,
            used: 0,
            sampled: 0,
            missed: 0,
            disabled: None,
            refresh_err: None,
        }
    }

    /// A fixed sampling key (tests: which records are sampled repeats).
    pub fn with_seed(mut self, seed: u64) -> SharedTxs {
        self.seed = seed;
        self
    }

    /// Whether the record of `sig` is sampled ([`SharedTxs::take`]).
    fn sampled(&self, sig: &Signature) -> bool {
        use std::hash::Hasher;
        if self.taken == 0 || self.check_every == 1 {
            return true;
        }
        let mut h = std::collections::hash_map::DefaultHasher::new();
        h.write_u64(self.seed);
        h.write(sig.as_ref());
        h.finish().is_multiple_of(self.check_every)
    }

    /// Why sharing is off for the rest of the process (`None`: on).
    pub fn disabled(&self) -> Option<&str> {
        self.disabled.as_deref()
    }

    fn disable(&mut self, why: String) {
        if self.disabled.is_none() {
            eprintln!(
                "findex: shared archive {}: OFF for the rest of the process, every transaction is fetched from the node: {why}",
                self.view.dir().display()
            );
            self.disabled = Some(why);
            self.view.reset();
        }
    }

    /// Indexes what the archive gained (once per pull). A read error only
    /// empties the index (lookups miss: the node is asked).
    pub fn refresh(&mut self) {
        if self.disabled.is_some() {
            return;
        }
        match self.view.refresh() {
            Ok(_) => self.refresh_err = None,
            Err(e) => {
                if self.refresh_err.as_deref() != Some(e.as_str()) {
                    eprintln!(
                        "findex: shared archive {}: not readable, the node is asked instead: {e}",
                        self.view.dir().display()
                    );
                }
                self.refresh_err = Some(e);
            }
        }
    }

    /// The archive's record of the listed `s`, checked ([`check_record`]).
    pub fn take(&mut self, s: &SigInfo, program: &Address) -> Shared {
        if self.disabled.is_some() {
            return Shared::Fetch;
        }
        let r = match self.view.get(&s.signature) {
            Ok(Some(r)) => as_rpc_record(r),
            Ok(None) => {
                self.missed += 1;
                return Shared::Fetch;
            }
            Err(e) => {
                self.disable(format!("{}: {e}", s.signature));
                return Shared::Fetch;
            }
        };
        if let Err(e) = check_record(&r, s, program) {
            self.disable(format!("{}: {e}", s.signature));
            return Shared::Fetch;
        }
        let sample = self.sampled(&s.signature);
        self.taken += 1;
        if sample {
            self.sampled += 1;
            Shared::Sample(r)
        } else {
            self.used += 1;
            Shared::Use(r)
        }
    }

    /// A sampled record against the node's own: any difference turns
    /// sharing off. The node's record is the one archived either way.
    pub fn compare(&mut self, shared: &TxRecord, node: &TxRecord) {
        let (a, b) = (
            record_to_json(&as_rpc_record(shared.clone())),
            record_to_json(&as_rpc_record(node.clone())),
        );
        if a != b {
            let fields: Vec<&str> = [
                "slot",
                "block_time",
                "tx",
                "logs",
                "err",
                "code",
                "units",
                "fee",
                "loaded",
            ]
            .into_iter()
            .filter(|k| a.get(*k) != b.get(*k))
            .collect();
            self.disable(format!(
                "{}: the sampled record differs from the node's ({})",
                node.signature,
                fields.join(", ")
            ));
        }
    }

    /// Counters for a status line: records used without a node call,
    /// sampled (fetched from the node too), not held (fetched).
    pub fn stats(&self) -> Value {
        json!({
            "dir": self.view.dir().display().to_string(),
            "indexed": self.view.len(),
            "used": self.used,
            "sampled": self.sampled,
            "missed": self.missed,
            "checkEvery": self.check_every,
            "off": self.disabled,
            "readError": self.refresh_err,
        })
    }
}
