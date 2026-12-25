//! The append-only transaction archive (offchain design §4.3).
//!
//! Every program transaction the ingest sees — failed ones included — is
//! appended, in feed order, to **segment files** of about 64 MiB. A segment
//! is a sequence of frames `len u32 LE ‖ sha256(payload)[0..8] ‖ payload`,
//! where `payload` is the JSON form of one [`TxRecord`] with the archive's
//! own sequence number. The **manifest** (`manifest.json`, replaced
//! atomically by write-to-temp + rename after every append) lists each
//! segment with its first and last sequence, record count, byte length and,
//! once the segment is sealed, the sha256 of the whole file; it also holds
//! the ingest source's cursor, so the archive and the cursor move together.
//!
//! **Crash safety.** Frames are written and synced before the manifest names
//! them. A crash between the two leaves unnamed bytes at the end of the open
//! segment, and — when the batch rolled — segment files the manifest does
//! not name at all; [`Archive::open`] truncates the first and deletes the
//! second (their transactions are re-ingested, because the manifest's
//! cursor is still before them), and a new segment is always created empty
//! (truncate), so a re-used name never keeps an earlier attempt's frames
//! (integ-W2 review of W2-F). A segment shorter than its manifest entry is
//! corruption and refuses to open.
//!
//! **What `open` refuses.** Opening recovers: it truncates the open segment, removes segment files the manifest does
//! not name and rewrites the manifest. A manifest this writer never wrote could aim those writes at anything, so it is
//! checked first, and a refused archive is left exactly as it was:
//! - names: segment k is `seg-{k:06}.log` and nothing else (no other number, no path, none twice);
//! - numbers: the sequences run from 1 without a gap, each segment's `records` and `bytes` fit its range, `next_seq` is
//!   one past the end, every segment but the last is sealed, and a `sha256` is a string, null or absent;
//! - files: a named segment that is there is a regular file, and so is a leftover `manifest.json.tmp`. That one and the
//!   open segment are written into, so neither may have a second name (a hard link; the count is read on Unix only).
//!   A second name for a sealed segment is fine: it is only read;
//! - segments with no `manifest.json` beside them. The writer writes the manifest first, so these are an archive that
//!   lost it, not a new one: every segment would be removed as a file the manifest does not name.
//!
//! This is checked once, at open. Frames are not read there: damage inside one is found by the reads and by
//! [`Archive::verify`].
//!
//! **Damage or trouble.** An error of the kind [`io::ErrorKind::InvalidData`] says that what is on disk is damaged or
//! not all there: trying again changes nothing. Any other kind (the file system's own errors, a link, a second name,
//! another codec) says nothing against the records: nobody may give the archive up for it.
//!
//! **Codec (round 13, TEST-ONLY, a new archive only).** [`Archive::open_with`] with [`Codec::GzipV1`] stores each
//! frame's payload gzip-compressed (the frame's length and sha256 prefix are those of the STORED bytes, so the frame
//! check, the torn-tail truncation and the sealed segments' sha256 work as before) and records `"codec": "gzip-v1"` in
//! the manifest. Every read decodes, bounded by [`crate::codec::FRAME_DECODE_MAX`], before the record and its sequence are
//! checked as before. An archive is never reopened with another codec than it records ([`Archive::open_with`] refuses).
//! [`Archive::open`] is [`Codec::Plain`]: no `codec` key, the same bytes as before.
//!
//! **Observed sources.** What an ingest source says of ITSELF is kept with the records that came from it, as `observed`
//! epochs: `{from_seq, source, program_configured, commitment_requested, genesis_hash: null, endpoint: null}`, each for
//! the records from its `from_seq` up to the next one's. It is what the producer says, not evidence:
//! - `program_configured` is the program the source was given (its filter), `commitment_requested` what it asks for;
//! - `genesis_hash` is null: the RPC client checks the cluster ([`fclient::cluster`]), the source does not report it;
//! - `endpoint` is null: an RPC URL may carry a key, so no form of it is stored. The same values from another endpoint
//!   continue the same epoch: equal epochs never mean one verified source.
//!
//! Nothing is filled in backwards. Records from before the first epoch have no observation, and a source that says
//! nothing after one that did starts an `unstated` epoch, so no record is credited to a source it did not come from. An
//! epoch without a record is never written. An archive whose sources say nothing has no `observed` key: the same bytes
//! as before. A reader from before this ignores the key, a writer from before it drops it.
//!
//! **Group commit (W5-C).** With [`Archive::commit_every`] = 0 (the
//! default) every [`Archive::append`] is durable when it returns: the
//! batch's frames are synced once, then the manifest. With an interval
//! (the herald: 1 s) an append writes its frames and updates the manifest
//! in memory only, and the syncs and the manifest land at most once per
//! interval ([`Archive::commit`]; the herald also commits before each fold
//! checkpoint). The crash rule is unchanged: the durable manifest names
//! only synced frames and holds the cursor before the rest, so a crash
//! loses at most one interval of records, which the source re-delivers.
//! (The first smoke run: one `F_FULLFSYNC` per record — macOS's
//! `sync_data` — held the herald's ingest minutes behind a busy chain.)
//!
//! **The directory sync.** A manifest write ends with a sync of the archive directory: only then do the rename and the
//! name of a new segment survive a power loss. When it fails the append or commit is an error like any other, never
//! reported durable; nothing is undone, and [`crate::Findex`] and [`crate::wide_store`] stop until they are reopened.

use std::fs::{self, File, OpenOptions};
use std::io::{self, BufReader, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};

use base64::Engine;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use crate::codec::{Codec, FRAME_DECODE_MAX};
use fclient::ports::{Account, TxRecord};
use fclient::rpc::{account_json, parse_account};

const B64: base64::engine::GeneralPurpose = base64::engine::general_purpose::STANDARD;

/// Default segment size (offchain design §4.3).
pub const SEGMENT_BYTES: u64 = 64 * 1024 * 1024;
/// Manifest format version.
pub const MANIFEST_VERSION: u64 = 1;
const FRAME_HEAD: usize = 12;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SegmentMeta {
    pub name: String,
    pub first_seq: u64,
    pub last_seq: u64,
    pub records: u64,
    pub bytes: u64,
    /// sha256 of the whole file, once sealed.
    pub sha256: Option<String>,
}

/// What an ingest source says of itself (module note): its kind and its settings, never which endpoint answered.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ObservedSource {
    /// `rpc_poll`, `localnet_feed`, `rpc_poll+enriched`, …; `unstated` for a source that says nothing.
    pub source: String,
    /// The program it was given, not checked on chain.
    pub program_configured: Option<String>,
    /// The commitment it asks for, not a proof of the answer's.
    pub commitment_requested: Option<String>,
}

impl ObservedSource {
    pub fn unstated() -> ObservedSource {
        ObservedSource {
            source: "unstated".into(),
            program_configured: None,
            commitment_requested: None,
        }
    }
}

/// Records from `from_seq` on came from `observed` (until the next epoch).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ObservedEpoch {
    pub from_seq: u64,
    pub observed: ObservedSource,
}

impl ObservedEpoch {
    fn to_json(&self) -> Value {
        json!({
            "from_seq": self.from_seq,
            "source": self.observed.source,
            "program_configured": self.observed.program_configured,
            "commitment_requested": self.observed.commitment_requested,
            "genesis_hash": Value::Null,
            "endpoint": Value::Null,
        })
    }

    fn from_json(v: &Value) -> Result<ObservedEpoch, String> {
        let opt = |k: &str| match v.get(k) {
            None | Some(Value::Null) => Ok(None),
            Some(Value::String(s)) => Ok(Some(s.clone())),
            Some(_) => Err(format!("manifest: observed {k}")),
        };
        Ok(ObservedEpoch {
            from_seq: v
                .get("from_seq")
                .and_then(|x| x.as_u64())
                .ok_or("manifest: observed from_seq")?,
            observed: ObservedSource {
                source: v
                    .get("source")
                    .and_then(|x| x.as_str())
                    .ok_or("manifest: observed source")?
                    .into(),
                program_configured: opt("program_configured")?,
                commitment_requested: opt("commitment_requested")?,
            },
        })
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Manifest {
    pub version: u64,
    pub segment_bytes: u64,
    pub segments: Vec<SegmentMeta>,
    /// Sequence number the next record gets (1 for an empty archive).
    pub next_seq: u64,
    /// The ingest source's cursor after the last appended batch.
    pub cursor: Value,
    /// What the sources said of themselves (module note).
    pub observed: Vec<ObservedEpoch>,
}

impl Manifest {
    fn to_json(&self) -> Value {
        let mut v = json!({
            "version": self.version,
            "segment_bytes": self.segment_bytes,
            "next_seq": self.next_seq,
            "cursor": self.cursor,
            "segments": self.segments.iter().map(|s| json!({
                "name": s.name, "first_seq": s.first_seq, "last_seq": s.last_seq,
                "records": s.records, "bytes": s.bytes, "sha256": s.sha256,
            })).collect::<Vec<_>>(),
        });
        // (an epoch that has no record yet stays in memory: a later writer must not inherit it)
        let covering: Vec<Value> = self
            .observed
            .iter()
            .filter(|e| e.from_seq < self.next_seq)
            .map(ObservedEpoch::to_json)
            .collect();
        if !covering.is_empty() {
            v["observed"] = json!(covering);
        }
        v
    }

    fn from_json(v: &Value) -> Result<Manifest, String> {
        let u = |x: &Value, k: &str| {
            x.get(k)
                .and_then(|y| y.as_u64())
                .ok_or(format!("manifest: {k}"))
        };
        let version = u(v, "version")?;
        if version != MANIFEST_VERSION {
            return Err(format!("manifest version {version}"));
        }
        let mut segments = vec![];
        for (i, s) in v
            .get("segments")
            .and_then(|x| x.as_array())
            .ok_or("manifest: segments")?
            .iter()
            .enumerate()
        {
            // (never joined to a path before it is known to be the writer's own)
            let name = s
                .get("name")
                .and_then(|x| x.as_str())
                .ok_or("manifest: name")?;
            let want = segment_name(i as u64 + 1);
            if name != want {
                let shown: String = name.chars().take(80).collect();
                return Err(refused(format!(
                    "segment {} is named {shown:?}, not {want}",
                    i + 1
                )));
            }
            segments.push(SegmentMeta {
                name: want,
                first_seq: u(s, "first_seq")?,
                last_seq: u(s, "last_seq")?,
                records: u(s, "records")?,
                bytes: u(s, "bytes")?,
                // (another type must not read as "not sealed": that segment would be truncated)
                sha256: match s.get("sha256") {
                    None | Some(Value::Null) => None,
                    Some(Value::String(h)) => Some(h.clone()),
                    Some(_) => {
                        return Err(refused(format!(
                            "segment {}: its sha256 is neither null nor a string",
                            i + 1
                        )))
                    }
                },
            });
        }
        let segment_bytes = u(v, "segment_bytes")?;
        let next_seq = u(v, "next_seq")?;
        check_structure(segment_bytes, &segments, next_seq)?;
        let observed = match v.get("observed") {
            None => vec![],
            Some(Value::Array(a)) => a
                .iter()
                .map(ObservedEpoch::from_json)
                .collect::<Result<Vec<_>, _>>()?,
            Some(_) => return Err(refused("observed is not a list".into())),
        };
        // (out of order, twice or past the end: records would be credited to the wrong source)
        let mut before = 0u64;
        for e in &observed {
            if e.from_seq <= before || e.from_seq >= next_seq {
                return Err(refused(format!(
                    "an observed epoch starts at {}, after {before} of {next_seq}",
                    e.from_seq
                )));
            }
            before = e.from_seq;
        }
        Ok(Manifest {
            version,
            segment_bytes,
            segments,
            next_seq,
            cursor: v.get("cursor").cloned().unwrap_or(Value::Null),
            observed,
        })
    }
}

fn refused(why: String) -> String {
    format!("manifest: {why}: refused, nothing changed")
}

/// The numbers of a manifest this writer wrote (module note).
fn check_structure(
    segment_bytes: u64,
    segments: &[SegmentMeta],
    next_seq: u64,
) -> Result<(), String> {
    if segment_bytes == 0 {
        return Err(refused("segment_bytes is 0".into()));
    }
    // The sequence the next segment starts at.
    let mut expect: u64 = 1;
    for (i, s) in segments.iter().enumerate() {
        if s.first_seq != expect {
            return Err(refused(format!(
                "{} starts at sequence {}, not {expect}",
                s.name, s.first_seq
            )));
        }
        // (an empty segment, as a roll makes it: last_seq = first_seq - 1)
        let end = s.first_seq.checked_add(s.records);
        if end.is_none() || s.last_seq.checked_add(1) != end {
            return Err(refused(format!(
                "{} names sequences {} to {} and {} records",
                s.name, s.first_seq, s.last_seq, s.records
            )));
        }
        let least = s.records.checked_mul(FRAME_HEAD as u64);
        if (s.records == 0) != (s.bytes == 0) || least.is_none_or(|l| s.bytes < l) {
            return Err(refused(format!(
                "{} has {} records in {} B",
                s.name, s.records, s.bytes
            )));
        }
        if s.sha256.is_none() && i + 1 < segments.len() {
            return Err(refused(format!(
                "{} is not the last segment and has no sha256",
                s.name
            )));
        }
        expect = s.last_seq + 1;
    }
    if next_seq != expect {
        return Err(refused(format!(
            "next_seq is {next_seq}, the segments end before {expect}"
        )));
    }
    Ok(())
}

/// Whether the file has a second name (Unix; not read elsewhere).
#[cfg(unix)]
fn has_other_name(m: &fs::Metadata) -> bool {
    use std::os::unix::fs::MetadataExt;
    m.nlink() > 1
}
#[cfg(not(unix))]
fn has_other_name(_: &fs::Metadata) -> bool {
    false
}

/// The file at `p`, when there is one, is a regular file; with `alone`, one without a second name (module note).
fn check_file(p: &Path, alone: bool) -> io::Result<()> {
    let m = match fs::symlink_metadata(p) {
        Ok(m) => m,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(()),
        Err(e) => return Err(e),
    };
    let why = if !m.file_type().is_file() {
        "is not a regular file"
    } else if alone && has_other_name(&m) {
        "has another name (a hard link), which would be written through"
    } else {
        return Ok(());
    };
    Err(io_err(format!(
        "{} {why}: refused, nothing changed",
        p.display()
    )))
}

/// The file name of the `k`-th segment, from 1.
fn segment_name(k: u64) -> String {
    format!("seg-{k:06}.log")
}

/// The names of the segment files in `dir`.
fn segment_files(dir: &Path) -> io::Result<Vec<String>> {
    let mut out = vec![];
    for e in fs::read_dir(dir)? {
        // (a name that is not text is not the writer's)
        let Ok(name) = e?.file_name().into_string() else {
            continue;
        };
        if name.starts_with("seg-") && name.ends_with(".log") {
            out.push(name);
        }
    }
    out.sort();
    Ok(out)
}

/// The JSON payload of one archived transaction.
pub fn record_to_json(r: &TxRecord) -> Value {
    let mut v = json!({
        "seq": r.seq, "slot": r.slot, "signature": r.signature.to_string(), "block_time": r.block_time,
        "tx": B64.encode(&r.tx), "logs": r.logs, "err": r.err, "code": r.code, "units": r.units, "fee": r.fee,
        "post": r.post.iter().map(|(k, a)| json!([k.to_string(), a.as_ref().map(account_json)])).collect::<Vec<_>>(),
    });
    // herald-v0v1-decode: a v0 transaction's lookup addresses, only when
    // there are any (every legacy / v1 record stays byte-identical).
    if !r.loaded.writable.is_empty() || !r.loaded.readonly.is_empty() {
        v["loaded"] = fclient::vtx::loaded_json(&r.loaded);
    }
    v
}

pub fn record_from_json(v: &Value) -> Result<TxRecord, String> {
    let d = |m: &str| format!("record: {m}");
    let post = v
        .get("post")
        .and_then(|x| x.as_array())
        .ok_or(d("post"))?
        .iter()
        .map(|p| {
            let k = p
                .get(0)
                .and_then(|x| x.as_str())
                .and_then(|s| s.parse().ok())
                .ok_or(d("post key"))?;
            let a: Option<Account> =
                parse_account(p.get(1).unwrap_or(&Value::Null)).map_err(|e| e.to_string())?;
            Ok((k, a))
        })
        .collect::<Result<Vec<_>, String>>()?;
    Ok(TxRecord {
        seq: v.get("seq").and_then(|x| x.as_u64()).ok_or(d("seq"))?,
        slot: v.get("slot").and_then(|x| x.as_u64()).ok_or(d("slot"))?,
        signature: v
            .get("signature")
            .and_then(|x| x.as_str())
            .and_then(|s| s.parse().ok())
            .ok_or(d("signature"))?,
        block_time: v.get("block_time").and_then(|x| x.as_i64()).unwrap_or(0),
        tx: B64
            .decode(v.get("tx").and_then(|x| x.as_str()).ok_or(d("tx"))?)
            .map_err(|e| e.to_string())?,
        logs: v
            .get("logs")
            .and_then(|x| x.as_array())
            .map(|a| {
                a.iter()
                    .filter_map(|l| l.as_str().map(String::from))
                    .collect()
            })
            .unwrap_or_default(),
        err: v.get("err").and_then(|x| x.as_str()).map(String::from),
        code: v.get("code").and_then(|x| x.as_u64()).map(|c| c as u32),
        units: v.get("units").and_then(|x| x.as_u64()).unwrap_or(0),
        fee: v.get("fee").and_then(|x| x.as_u64()).unwrap_or(0),
        post,
        loaded: fclient::vtx::loaded_from_meta(
            &json!({"loadedAddresses": v.get("loaded").cloned().unwrap_or(Value::Null)}),
        )?,
    })
}

fn frame(payload: &[u8]) -> Vec<u8> {
    let mut f = Vec::with_capacity(FRAME_HEAD + payload.len());
    f.extend_from_slice(&(payload.len() as u32).to_le_bytes());
    f.extend_from_slice(&Sha256::digest(payload)[..8]);
    f.extend_from_slice(payload);
    f
}

/// Reads the frames of a segment up to `limit` bytes; stops at the first
/// incomplete or corrupt frame and reports how many bytes were good.
fn read_frames(path: &Path, limit: u64) -> io::Result<(Vec<Vec<u8>>, u64)> {
    let mut r = BufReader::new(File::open(path)?.take(limit));
    let mut out = vec![];
    let mut good = 0u64;
    loop {
        let mut head = [0u8; FRAME_HEAD];
        if !read_full(&mut r, &mut head)? {
            break;
        }
        let len = u32::from_le_bytes(head[..4].try_into().expect("4")) as usize;
        let mut p = vec![0u8; len];
        if !read_full(&mut r, &mut p)? || Sha256::digest(&p)[..8] != head[4..12] {
            break;
        }
        good += (FRAME_HEAD + len) as u64;
        out.push(p);
    }
    Ok((out, good))
}

fn file_sha256(path: &Path) -> io::Result<String> {
    let mut h = Sha256::new();
    let mut f = File::open(path)?;
    let mut buf = vec![0u8; 1 << 20];
    loop {
        let n = f.read(&mut buf)?;
        if n == 0 {
            break;
        }
        h.update(&buf[..n]);
    }
    Ok(hex::encode(h.finalize()))
}

fn io_err(m: impl std::fmt::Display) -> io::Error {
    io::Error::other(m.to_string())
}

/// What is on disk is damaged or not all there (module note).
fn damaged(m: impl std::fmt::Display) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, m.to_string())
}

/// Fills `buf`; `false` when the file ends before that. A failing disk is an error, not an early end.
fn read_full(r: &mut impl Read, buf: &mut [u8]) -> io::Result<bool> {
    match r.read_exact(buf) {
        Ok(()) => Ok(true),
        Err(e) if e.kind() == io::ErrorKind::UnexpectedEof => Ok(false),
        Err(e) => Err(e),
    }
}

/// The archive directory.
pub struct Archive {
    pub dir: PathBuf,
    pub manifest: Manifest,
    /// Group-commit interval (module note); `ZERO`: every append commits.
    pub commit_every: std::time::Duration,
    last_commit: std::time::Instant,
    /// The open segment's handle while it holds frames not synced yet.
    unsynced: Option<File>,
    /// The in-memory manifest differs from the durable one.
    dirty: bool,
    /// How frame payloads are stored (module note); recorded in the manifest unless the default.
    codec: Codec,
    /// The most one frame's payload may decode to (with a codec, enforced on write and on read).
    frame_max: usize,
    /// [`sync_dir`]; a test puts a failing one here.
    sync_dir: fn(&Path) -> io::Result<()>,
}

/// Syncs a directory: a rename or a new file in it reaches the disk (module note).
#[cfg(unix)]
fn sync_dir(dir: &Path) -> io::Result<()> {
    match File::open(dir)?.sync_all() {
        // (EINVAL: a file system that syncs no directory, as some network mounts; nothing failed)
        Err(e) if e.kind() == io::ErrorKind::InvalidInput => Ok(()),
        r => r,
    }
}
/// (a directory cannot be opened as a file here)
#[cfg(not(unix))]
fn sync_dir(_: &Path) -> io::Result<()> {
    Ok(())
}

impl Archive {
    /// Opens (or creates) the archive in `dir`; segments roll at `segment_bytes`.
    pub fn open(dir: &Path, segment_bytes: u64) -> io::Result<Archive> {
        Archive::open_with(dir, segment_bytes, Codec::Plain)
    }

    /// [`Archive::open`] with a frame codec (module note). A new archive records it; an existing one must record the
    /// same codec, or nothing is opened (never a mixed archive).
    pub fn open_with(dir: &Path, segment_bytes: u64, codec: Codec) -> io::Result<Archive> {
        Archive::open_dir(dir, segment_bytes, codec)
            .map_err(|e| io::Error::new(e.kind(), format!("archive {}: {e}", dir.display())))
    }

    fn open_dir(dir: &Path, segment_bytes: u64, codec: Codec) -> io::Result<Archive> {
        fs::create_dir_all(dir)?;
        let mp = dir.join("manifest.json");
        let manifest = if mp.try_exists()? {
            let v: Value = serde_json::from_slice(&fs::read(&mp)?)
                .map_err(|e| damaged(refused(e.to_string())))?;
            let recorded = match v.get("codec") {
                None => Codec::Plain,
                Some(Value::String(w)) => Codec::from_word(Some(w)).map_err(io_err)?,
                Some(_) => return Err(damaged(refused("its codec is not a word".into()))),
            };
            if recorded != codec {
                return Err(io_err(format!(
                    "the archive records codec {:?}, it was opened with {:?}: a store is never reopened in another codec",
                    recorded.word().unwrap_or("plain"),
                    codec.word().unwrap_or("plain")
                )));
            }
            Manifest::from_json(&v).map_err(damaged)?
        } else {
            if let Some(name) = segment_files(dir)?.first() {
                return Err(damaged(format!(
                    "{name} is there and manifest.json is not: refused, nothing changed"
                )));
            }
            Manifest {
                version: MANIFEST_VERSION,
                segment_bytes: segment_bytes.max(1),
                segments: vec![],
                next_seq: 1,
                cursor: Value::Null,
                observed: vec![],
            }
        };
        // Before any write (module note). A segment that is missing is left to the rules below and to the reads.
        for m in &manifest.segments {
            check_file(&dir.join(&m.name), m.sha256.is_none())?;
        }
        check_file(&dir.join("manifest.json.tmp"), true)?;
        // Recover the open segment: drop bytes the manifest does not name.
        if let Some(last) = manifest.segments.last() {
            if last.sha256.is_none() {
                let p = dir.join(&last.name);
                let len = match fs::metadata(&p) {
                    Ok(m) => m.len(),
                    Err(e) if e.kind() == io::ErrorKind::NotFound => 0,
                    Err(e) => return Err(e),
                };
                if len < last.bytes {
                    return Err(damaged(format!(
                        "segment {} is {len} B, the manifest names {} B",
                        last.name, last.bytes
                    )));
                }
                if len > last.bytes {
                    OpenOptions::new()
                        .write(true)
                        .open(&p)?
                        .set_len(last.bytes)?;
                }
            }
        }
        // Segment files of a batch that rolled and crashed before its
        // manifest: not named, so not ours; their records are re-ingested.
        for name in segment_files(dir)? {
            if !manifest.segments.iter().any(|s| s.name == name) {
                fs::remove_file(dir.join(name))?;
            }
        }
        let a = Archive {
            dir: dir.into(),
            manifest,
            commit_every: std::time::Duration::ZERO,
            last_commit: std::time::Instant::now(),
            unsynced: None,
            dirty: false,
            codec,
            frame_max: FRAME_DECODE_MAX,
            sync_dir,
        };
        a.write_manifest()?;
        Ok(a)
    }

    fn write_manifest(&self) -> io::Result<()> {
        let tmp = self.dir.join("manifest.json.tmp");
        let mut f = File::create(&tmp)?;
        let mut m = self.manifest.to_json();
        if let Some(w) = self.codec.word() {
            m["codec"] = json!(w);
        }
        f.write_all(&serde_json::to_vec_pretty(&m).map_err(io_err)?)?;
        f.sync_all()?;
        fs::rename(&tmp, self.dir.join("manifest.json"))?;
        (self.sync_dir)(&self.dir).map_err(|e| {
            io::Error::new(
                e.kind(),
                format!("the manifest is in place, but the directory sync was not confirmed: {e}"),
            )
        })
    }

    /// Notes what the source of the NEXT appended records says of itself (module note); call it just before the append.
    /// The same source goes on with its epoch, another one starts its own.
    pub fn observe_source(&mut self, s: Option<&ObservedSource>) {
        let unstated = ObservedSource::unstated();
        let s = s.unwrap_or(&unstated);
        let next = self.manifest.next_seq;
        let obs = &mut self.manifest.observed;
        // One noted for an append that did not happen.
        if obs.last().is_some_and(|e| e.from_seq == next) {
            obs.pop();
        }
        if obs.last().map_or(&unstated, |e| &e.observed) != s {
            obs.push(ObservedEpoch {
                from_seq: next,
                observed: s.clone(),
            });
        }
    }

    /// What the source of record `seq` said of itself; `None` when nothing was noted or there is no such record.
    pub fn observed_for(&self, seq: u64) -> Option<&ObservedSource> {
        if seq == 0 || seq >= self.manifest.next_seq {
            return None;
        }
        self.manifest
            .observed
            .iter()
            .rev()
            .find(|e| e.from_seq <= seq)
            .map(|e| &e.observed)
    }

    /// The ingest cursor stored with the last batch.
    pub fn cursor(&self) -> &Value {
        &self.manifest.cursor
    }

    /// The last sequence number appended (0 = empty).
    pub fn last_seq(&self) -> u64 {
        self.manifest.next_seq - 1
    }

    /// Appends `recs` in order (renumbering them with the archive's
    /// sequence), then records `cursor`; returns the renumbered records.
    /// Durable on return when a commit is due (module note: group commit);
    /// the frames of one segment are written through one handle and synced
    /// once, before the segment is sealed or a manifest names them.
    pub fn append(&mut self, recs: &[TxRecord], cursor: Value) -> io::Result<Vec<TxRecord>> {
        self.append_inner(recs, &[], cursor, false)
    }

    /// [`Archive::append`] / [`Archive::append_feed`] (`feed`) where record
    /// `i`'s frame also carries `tables[i]` as `"tables"` when it is `Some`
    /// (verifier-alt-archive: the lookup table snapshots taken for the
    /// first record that uses each table, [`Archive::lookup_snapshots`]).
    /// In the record's own frame, so the frame check and the sealed
    /// segment's sha256 cover it and it is durable exactly with its record.
    /// Records without one are byte-identical to [`Archive::append`]'s.
    pub fn append_with_tables(
        &mut self,
        recs: &[TxRecord],
        tables: &[Option<Value>],
        cursor: Value,
        feed: bool,
    ) -> io::Result<Vec<TxRecord>> {
        self.append_inner(recs, tables, cursor, feed)
    }

    /// [`Archive::append`] for an ordered feed whose `seq` is the node's
    /// ledger number (`LocalnetFeed`): each frame also keeps that number as
    /// `feed_seq` ([`Archive::for_each_after_feed`]), since the archive
    /// renumbers `seq` with its own sequence.
    pub fn append_feed(&mut self, recs: &[TxRecord], cursor: Value) -> io::Result<Vec<TxRecord>> {
        self.append_inner(recs, &[], cursor, true)
    }

    fn append_inner(
        &mut self,
        recs: &[TxRecord],
        tables: &[Option<Value>],
        cursor: Value,
        keep_feed_seq: bool,
    ) -> io::Result<Vec<TxRecord>> {
        let mut out = Vec::with_capacity(recs.len());
        // (round 13 review: every frame of the batch is built and checked BEFORE any is written. With a codec, a record
        //  whose JSON is longer than a frame may decode to is refused and nothing of the batch is written — never a record
        //  this archive could not read back. The default is unchanged: no limit, the same bytes.)
        let mut staged = Vec::with_capacity(recs.len());
        for (i, r) in recs.iter().enumerate() {
            let mut r = r.clone();
            let feed_seq = r.seq;
            r.seq = self.manifest.next_seq + i as u64;
            let mut v = record_to_json(&r);
            if keep_feed_seq {
                v["feed_seq"] = json!(feed_seq);
            }
            if let Some(Some(t)) = tables.get(i) {
                v["tables"] = t.clone();
            }
            let raw = serde_json::to_vec(&v).map_err(io_err)?;
            if self.codec != Codec::Plain && raw.len() > self.frame_max {
                return Err(io_err(format!(
                    "record {} is {} B as JSON, over the {} B a {} frame may decode to: refused, nothing of this batch written",
                    r.seq,
                    raw.len(),
                    self.frame_max,
                    self.codec.word().unwrap_or("plain")
                )));
            }
            staged.push((r, self.codec.encode(&raw)));
        }
        for (r, payload) in staged {
            let fr = frame(&payload);
            let roll = match self.manifest.segments.last() {
                None => true,
                Some(s) => {
                    s.sha256.is_some()
                        || (s.records > 0
                            && s.bytes + fr.len() as u64 > self.manifest.segment_bytes)
                }
            };
            if roll {
                // The frames written so far reach the disk before the
                // segment is hashed and sealed.
                if let Some(f) = self.unsynced.take() {
                    f.sync_data()?;
                }
                self.seal_open()?;
                let n = self.manifest.segments.len() + 1;
                self.manifest.segments.push(SegmentMeta {
                    name: segment_name(n as u64),
                    first_seq: r.seq,
                    last_seq: r.seq - 1,
                    records: 0,
                    bytes: 0,
                    sha256: None,
                });
                // Created empty: never append behind an earlier attempt's
                // unnamed frames under the same name.
                let s = self.manifest.segments.last().expect("new segment");
                File::create(self.dir.join(&s.name))?.sync_all()?;
            }
            let s = self.manifest.segments.last_mut().expect("open segment");
            if self.unsynced.is_none() {
                let p = self.dir.join(&s.name);
                self.unsynced = Some(OpenOptions::new().create(true).append(true).open(&p)?);
            }
            if let Some(f) = self.unsynced.as_mut() {
                f.write_all(&fr)?;
            }
            s.bytes += fr.len() as u64;
            s.records += 1;
            s.last_seq = r.seq;
            self.manifest.next_seq += 1;
            out.push(r);
        }
        self.manifest.cursor = cursor;
        self.dirty = true;
        if self.last_commit.elapsed() >= self.commit_every {
            self.commit()?;
        }
        Ok(out)
    }

    /// Makes every append so far durable: the open segment's frames are
    /// synced, then the manifest (with the cursor) replaces the old one.
    pub fn commit(&mut self) -> io::Result<()> {
        if let Some(f) = self.unsynced.take() {
            f.sync_data()?;
        }
        if self.dirty {
            self.write_manifest()?;
            self.dirty = false;
        }
        self.last_commit = std::time::Instant::now();
        Ok(())
    }

    /// Appends not yet durable (group commit pending).
    pub fn uncommitted(&self) -> bool {
        self.dirty
    }

    /// Seals the open segment (records its sha256).
    fn seal_open(&mut self) -> io::Result<()> {
        if let Some(s) = self.manifest.segments.last_mut() {
            if s.sha256.is_none() {
                s.sha256 = Some(file_sha256(&self.dir.join(&s.name))?);
            }
        }
        Ok(())
    }

    /// Every record with `seq > after` and its `feed_seq`, in order.
    pub fn read_after_feed(&self, after: u64) -> io::Result<Vec<(TxRecord, Option<u64>)>> {
        let mut out = vec![];
        self.for_each_after_feed(after, |r, f| {
            out.push((r, f));
            Ok(())
        })?;
        Ok(out)
    }

    /// Every record with `seq > after`, in order.
    pub fn read_after(&self, after: u64) -> io::Result<Vec<TxRecord>> {
        let mut out = vec![];
        self.for_each_after(after, |r| {
            out.push(r);
            Ok(())
        })?;
        Ok(out)
    }

    /// Streams every record with `seq > after`, in order, one segment in
    /// memory at a time (a season's archive does not fit in memory as
    /// records; the herald's catch-up reads it this way). Returns the
    /// number of records given to `f`; an error of `f` stops the walk.
    ///
    /// A segment that does not read back as its manifest entry says (bytes,
    /// record count, contiguous sequence from `first_seq`) is an error
    /// naming it: a damaged or rewritten part of the archive must never read
    /// as a shorter one (the herald's fold and the index would be short
    /// with no sign of it). Sealing, compaction or checkpoints added later
    /// keep this: a reader gets every record of its range or an error.
    ///
    /// This checks what the archive holds against its own manifest, nothing
    /// more. Passing it does not make the history complete: transactions the
    /// archive never received (a first pull, a missing or older cursor, a
    /// range a node lacks in the middle) leave no damaged segment, so the
    /// walk succeeds without them.
    pub fn for_each_after(
        &self,
        after: u64,
        mut f: impl FnMut(TxRecord) -> io::Result<()>,
    ) -> io::Result<u64> {
        self.for_each_after_feed(after, |r, _| f(r))
    }

    /// [`Archive::for_each_after`] with each record's `feed_seq` (the
    /// node's ledger number, kept by [`Archive::append_feed`]; `None` for a
    /// record appended without it, e.g. archived before it was kept).
    pub fn for_each_after_feed(
        &self,
        after: u64,
        mut f: impl FnMut(TxRecord, Option<u64>) -> io::Result<()>,
    ) -> io::Result<u64> {
        self.for_each_payload_after(after, |r, v| {
            f(r, v.get("feed_seq").and_then(|x| x.as_u64()))
        })
    }

    /// Every lookup table snapshot the archive holds (`"tables"` of a
    /// record's frame, [`Archive::append_with_tables`]), in archive order,
    /// each with the `seq` of the record it was archived with. A `tables`
    /// value that does not read is an error (never silently dropped).
    pub fn lookup_snapshots(&self) -> io::Result<Vec<(u64, fclient::alt::Snapshot)>> {
        let mut out = vec![];
        self.for_each_payload_after(0, |r, v| {
            if let Some(t) = v.get("tables").filter(|t| !t.is_null()) {
                let list = t
                    .as_array()
                    .ok_or_else(|| damaged(format!("seq {}: tables is not a list", r.seq)))?;
                for s in list {
                    out.push((
                        r.seq,
                        fclient::alt::Snapshot::from_json(s)
                            .map_err(|e| damaged(format!("seq {}: {e}", r.seq)))?,
                    ));
                }
            }
            Ok(())
        })?;
        Ok(out)
    }

    /// [`Archive::for_each_after`] with each record's whole frame payload.
    pub fn for_each_payload_after(
        &self,
        after: u64,
        mut f: impl FnMut(TxRecord, &Value) -> io::Result<()>,
    ) -> io::Result<u64> {
        let mut n = 0;
        for s in &self.manifest.segments {
            if s.records == 0 || s.last_seq <= after {
                continue;
            }
            let (frames, good) = match read_frames(&self.dir.join(&s.name), s.bytes) {
                Ok(x) => x,
                Err(e) if e.kind() == io::ErrorKind::NotFound => {
                    return Err(damaged(format!(
                        "{} is not there: the archive is damaged",
                        s.name
                    )))
                }
                Err(e) => return Err(io::Error::new(e.kind(), format!("{}: {e}", s.name))),
            };
            if good != s.bytes || frames.len() as u64 != s.records {
                return Err(damaged(format!(
                    "{}: {good} of {} B and {} of {} records readable: the archive is damaged",
                    s.name,
                    s.bytes,
                    frames.len(),
                    s.records
                )));
            }
            for (expect, p) in (s.first_seq..).zip(frames) {
                let p = self
                    .codec
                    .decode(&p, self.frame_max)
                    .map_err(|e| damaged(format!("{}: {e}", s.name)))?;
                let v: Value = serde_json::from_slice(&p).map_err(damaged)?;
                let r = record_from_json(&v).map_err(damaged)?;
                if r.seq != expect {
                    return Err(damaged(format!(
                        "{}: seq {}, expected {expect}: the archive is damaged",
                        s.name, r.seq
                    )));
                }
                if r.seq > after {
                    f(r, &v)?;
                    n += 1;
                }
            }
        }
        Ok(n)
    }

    /// Checks every segment against the manifest: sealed segments by their
    /// sha256, the open one frame by frame; sequence numbers contiguous.
    pub fn verify(&self) -> Result<u64, String> {
        let mut expect = 1u64;
        for s in &self.manifest.segments {
            let p = self.dir.join(&s.name);
            let len = fs::metadata(&p)
                .map_err(|e| format!("{}: {e}", s.name))?
                .len();
            if len != s.bytes {
                return Err(format!("{}: {len} B, manifest {} B", s.name, s.bytes));
            }
            if let Some(h) = &s.sha256 {
                let got = file_sha256(&p).map_err(|e| e.to_string())?;
                if &got != h {
                    return Err(format!("{}: sha256 {got}, manifest {h}", s.name));
                }
            }
            let (frames, good) = read_frames(&p, s.bytes).map_err(|e| e.to_string())?;
            if good != s.bytes || frames.len() as u64 != s.records {
                return Err(format!("{}: corrupt frame after {good} B", s.name));
            }
            for f in frames {
                let f = self
                    .codec
                    .decode(&f, self.frame_max)
                    .map_err(|e| format!("{}: {e}", s.name))?;
                let v: Value = serde_json::from_slice(&f).map_err(|e| e.to_string())?;
                let seq = v.get("seq").and_then(|x| x.as_u64()).unwrap_or(0);
                if seq != expect {
                    return Err(format!("{}: seq {seq}, expected {expect}", s.name));
                }
                expect += 1;
            }
        }
        if expect != self.manifest.next_seq {
            return Err(format!(
                "manifest next_seq {}, records end at {}",
                self.manifest.next_seq,
                expect - 1
            ));
        }
        Ok(expect - 1)
    }

    /// The codec this archive stores frames with.
    pub fn codec(&self) -> Codec {
        self.codec
    }

    /// Byte size of the open segment on disk (tests).
    pub fn open_segment_len(&self) -> io::Result<u64> {
        match self.manifest.segments.last() {
            None => Ok(0),
            Some(s) => {
                let mut f = File::open(self.dir.join(&s.name))?;
                f.seek(SeekFrom::End(0))
            }
        }
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use solana_address::Address;

    pub(crate) fn rec(i: u64) -> TxRecord {
        TxRecord {
            seq: 900 + i,
            slot: 10 + i,
            signature: fclient::ports::Signature::from([i as u8; 64]),
            block_time: 1_800_000_000 + i as i64,
            tx: vec![i as u8; 40],
            logs: vec![format!("Program log: {i}")],
            err: i
                .is_multiple_of(3)
                .then(|| "InstructionError(0, Custom(52))".into()),
            code: i.is_multiple_of(3).then_some(52),
            units: 1_000 * i,
            fee: 5_000,
            post: vec![(
                Address::new_from_array([i as u8; 32]),
                Some(Account {
                    lamports: i,
                    data: vec![1, 2, i as u8],
                    owner: Address::new_from_array([9; 32]),
                    executable: false,
                }),
            )],
            loaded: Default::default(),
        }
    }

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!(
            "findex-{name}-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let _ = fs::remove_dir_all(&d);
        d
    }

    // ---- what `open` refuses (module note)

    /// A new directory, removed with its owner, also when a test fails.
    struct Root(PathBuf);
    impl Drop for Root {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }
    fn root(name: &str) -> Root {
        let d = tmp(name);
        fs::create_dir(&d).unwrap();
        Root(d)
    }
    /// Every entry of `dir`, links not followed: name, kind, length, a file's bytes.
    fn snapshot(dir: &Path) -> Vec<(String, &'static str, u64, Vec<u8>)> {
        let mut out = vec![];
        for e in fs::read_dir(dir).unwrap() {
            let e = e.unwrap();
            let m = fs::symlink_metadata(e.path()).unwrap();
            let t = m.file_type();
            let kind = if t.is_symlink() {
                "link"
            } else if t.is_dir() {
                "dir"
            } else if t.is_file() {
                "file"
            } else {
                "other"
            };
            let bytes = if t.is_file() {
                fs::read(e.path()).unwrap()
            } else {
                vec![]
            };
            out.push((
                e.file_name().to_string_lossy().into_owned(),
                kind,
                m.len(),
                bytes,
            ));
        }
        out.sort();
        out
    }
    /// An archive with one open segment inside `root`, and a file beside it that a wrong path would reach.
    fn one_segment(root: &Path) -> (PathBuf, PathBuf, Vec<u8>) {
        let d = root.join("archive");
        let mut a = Archive::open(&d, 600_000).unwrap();
        a.append(&[rec(1), rec(2)], json!({"after": 2})).unwrap();
        drop(a);
        let outside = root.join("outside.txt");
        let bytes = vec![7u8; 4096];
        fs::write(&outside, &bytes).unwrap();
        (d, outside, bytes)
    }
    fn set_names(d: &Path, names: &[&str]) {
        let mp = d.join("manifest.json");
        let mut m: Value = serde_json::from_slice(&fs::read(&mp).unwrap()).unwrap();
        let segs = m["segments"].as_array_mut().unwrap();
        if names.len() > segs.len() {
            let extra = segs[0].clone();
            segs.push(extra); // a second entry, for the duplicate case
        }
        for (s, n) in segs.iter_mut().zip(names) {
            s["name"] = json!(n);
        }
        fs::write(&mp, serde_json::to_vec_pretty(&m).unwrap()).unwrap();
    }

    #[test]
    fn the_writers_own_names_still_open_and_large_numbers_keep_their_digits() {
        assert_eq!(segment_name(1), "seg-000001.log");
        assert_eq!(segment_name(999_999), "seg-999999.log");
        assert_eq!(
            segment_name(1_000_000),
            "seg-1000000.log",
            "six digits at least, not at most"
        );
        let r = root("ok");
        let d = r.0.join("archive");
        let mut a = Archive::open(&d, 600).unwrap();
        let recs: Vec<TxRecord> = (1..=9).map(rec).collect();
        a.append(&recs, json!({"after": 9})).unwrap();
        let names: Vec<String> = a.manifest.segments.iter().map(|s| s.name.clone()).collect();
        assert!(names.len() >= 3, "600-B segments roll");
        drop(a);
        let b = Archive::open(&d, 600).unwrap();
        assert_eq!(
            b.manifest
                .segments
                .iter()
                .map(|s| s.name.clone())
                .collect::<Vec<_>>(),
            names
        );
        assert_eq!(b.verify(), Ok(9));
    }

    #[test]
    fn a_name_the_writer_never_gives_is_refused_and_nothing_inside_or_outside_changes() {
        let r = root("names");
        let (d, outside, bytes) = one_segment(&r.0);
        let abs = outside.to_string_lossy().into_owned();
        for names in [
            vec!["../outside.txt"],
            vec![abs.as_str()],
            vec!["./seg-000001.log"],
            vec!["seg-1.log"],
            vec!["seg-000002.log"],
            vec!["seg-000001.log", "seg-000001.log"],
            vec!["SEG-000001.LOG"],
        ] {
            let before_manifest = fs::read(d.join("manifest.json")).unwrap();
            set_names(&d, &names);
            let before = snapshot(&d);
            let e = Archive::open(&d, 600_000)
                .err()
                .unwrap_or_else(|| panic!("{names:?} was opened"));
            assert!(e.to_string().contains("refused"), "{names:?}: {e}");
            assert_eq!(e.kind(), io::ErrorKind::InvalidData, "{names:?}");
            assert_eq!(snapshot(&d), before, "{names:?}: nothing in the archive changed (no truncation, removal or manifest write)");
            assert_eq!(
                fs::read(&outside).unwrap(),
                bytes,
                "{names:?}: the file outside is untouched"
            );
            fs::write(d.join("manifest.json"), &before_manifest).unwrap(); // the test's own fixture, restored for the next case
        }
        // and the archive itself is still as the writer left it
        assert_eq!(Archive::open(&d, 600_000).unwrap().verify(), Ok(2));
    }

    #[cfg(unix)]
    #[test]
    fn a_named_segment_that_is_a_link_or_a_directory_is_refused_and_nothing_is_written_through_it()
    {
        let r = root("links");
        let (d, outside, bytes) = one_segment(&r.0);
        let seg = d.join("seg-000001.log");
        let kept = fs::read(&seg).unwrap();
        // the open segment replaced by a link to the bigger file outside: a recovery would truncate through it
        fs::remove_file(&seg).unwrap();
        std::os::unix::fs::symlink(&outside, &seg).unwrap();
        let before = snapshot(&d);
        let e = Archive::open(&d, 600_000)
            .err()
            .expect("a linked segment was opened");
        assert!(e.to_string().contains("not a regular file"), "{e}");
        assert_eq!(snapshot(&d), before);
        assert_eq!(
            fs::read(&outside).unwrap(),
            bytes,
            "nothing truncated through the link"
        );
        // a directory in its place
        fs::remove_file(&seg).unwrap();
        fs::create_dir(&seg).unwrap();
        let before = snapshot(&d);
        assert!(Archive::open(&d, 600_000)
            .err()
            .unwrap()
            .to_string()
            .contains("not a regular file"));
        assert_eq!(snapshot(&d), before);
        // the real segment back: it opens again
        fs::remove_dir(&seg).unwrap();
        fs::write(&seg, &kept).unwrap();
        assert_eq!(Archive::open(&d, 600_000).unwrap().verify(), Ok(2));
    }

    fn edit_manifest(d: &Path, f: impl FnOnce(&mut Value)) {
        let mp = d.join("manifest.json");
        let mut m: Value = serde_json::from_slice(&fs::read(&mp).unwrap()).unwrap();
        f(&mut m);
        fs::write(&mp, serde_json::to_vec_pretty(&m).unwrap()).unwrap();
    }

    type Edit = Box<dyn Fn(&mut Value)>;
    fn case(f: impl Fn(&mut Value) + 'static) -> Edit {
        Box::new(f)
    }

    #[test]
    fn every_state_the_writer_leaves_still_opens() {
        let r = root("structure-ok");
        // empty: opened and reopened with no record
        let e = r.0.join("empty");
        drop(Archive::open(&e, 600).unwrap());
        assert_eq!(Archive::open(&e, 600).unwrap().last_seq(), 0);
        // rolled into several segments, plus an empty batch (cursor only)
        let d = r.0.join("rolled");
        let mut a = Archive::open(&d, 600).unwrap();
        let recs: Vec<TxRecord> = (1..=12).map(rec).collect();
        a.append(&recs[..9], json!({"after": 9})).unwrap();
        a.append(&[], json!({"after": 9, "empty": true})).unwrap();
        assert!(a.manifest.segments.len() >= 3);
        drop(a);
        // group commit pending, then a "crash": the durable manifest is the last committed one
        let mut b = Archive::open(&d, 600).unwrap();
        b.commit_every = std::time::Duration::from_secs(3_600);
        b.append(&recs[9..], json!({"after": 12})).unwrap();
        assert!(b.uncommitted());
        drop(b);
        let c = Archive::open(&d, 600).unwrap();
        assert_eq!(c.verify(), Ok(9));
        assert_eq!(c.manifest.next_seq, 10);
    }

    #[test]
    fn a_manifest_whose_numbers_contradict_each_other_is_refused_and_nothing_changes() {
        let r = root("structure-bad");
        let d = r.0.join("archive");
        let mut a = Archive::open(&d, 600).unwrap();
        let recs: Vec<TxRecord> = (1..=9).map(rec).collect();
        a.append(&recs, json!({"after": 9})).unwrap();
        let n = a.manifest.segments.len();
        assert!(n >= 3, "600-B segments roll");
        drop(a);
        let good = fs::read(d.join("manifest.json")).unwrap();
        let last = n - 1;
        let cases: Vec<(&str, Edit)> = vec![
            // the open segment says it has records but no bytes: open would have truncated it to 0
            (
                "records without bytes",
                case(move |m: &mut Value| m["segments"][last]["bytes"] = json!(0)),
            ),
            (
                "bytes without records",
                case(move |m: &mut Value| {
                    m["segments"][last]["records"] = json!(0);
                    m["segments"][last]["last_seq"] = m["segments"][last]["first_seq"]
                        .as_u64()
                        .map(|f| json!(f - 1))
                        .unwrap();
                }),
            ),
            (
                "fewer bytes than frame heads",
                case(move |m: &mut Value| m["segments"][last]["bytes"] = json!(1)),
            ),
            (
                "sequence 0",
                case(|m: &mut Value| {
                    m["segments"][0]["first_seq"] = json!(0);
                }),
            ),
            (
                "a range longer than its records",
                case(|m: &mut Value| {
                    let (f, r) = (
                        m["segments"][0]["first_seq"].as_u64().unwrap(),
                        m["segments"][0]["records"].as_u64().unwrap(),
                    );
                    m["segments"][0]["last_seq"] = json!(f + r + 3);
                }),
            ),
            (
                "a range turned round",
                case(|m: &mut Value| m["segments"][0]["last_seq"] = json!(0)),
            ),
            (
                "a gap between segments",
                case(|m: &mut Value| {
                    let f = m["segments"][1]["first_seq"].as_u64().unwrap();
                    m["segments"][1]["first_seq"] = json!(f + 1);
                }),
            ),
            (
                "an overlap between segments",
                case(|m: &mut Value| {
                    let f = m["segments"][1]["first_seq"].as_u64().unwrap();
                    m["segments"][1]["first_seq"] = json!(f - 1);
                }),
            ),
            (
                "next_seq behind",
                case(|m: &mut Value| m["next_seq"] = json!(m["next_seq"].as_u64().unwrap() - 1)),
            ),
            (
                "next_seq ahead",
                case(|m: &mut Value| m["next_seq"] = json!(m["next_seq"].as_u64().unwrap() + 1)),
            ),
            (
                "segment_bytes 0",
                case(|m: &mut Value| m["segment_bytes"] = json!(0)),
            ),
            (
                "an overflowing range",
                case(move |m: &mut Value| {
                    m["segments"][last]["records"] = json!(u64::MAX);
                    m["segments"][last]["last_seq"] = json!(u64::MAX);
                }),
            ),
        ];
        for (what, f) in cases {
            fs::write(d.join("manifest.json"), &good).unwrap();
            edit_manifest(&d, |m| f(m));
            let before = snapshot(&d);
            let e = Archive::open(&d, 600)
                .err()
                .unwrap_or_else(|| panic!("{what}: opened"));
            assert!(e.to_string().contains("refused"), "{what}: {e}");
            assert_eq!(e.kind(), io::ErrorKind::InvalidData, "{what}");
            assert_eq!(
                snapshot(&d),
                before,
                "{what}: nothing truncated, removed or rewritten"
            );
        }
        // the writer's own manifest back (the test's own fixture): it opens and verifies
        fs::write(d.join("manifest.json"), &good).unwrap();
        assert_eq!(Archive::open(&d, 600).unwrap().verify(), Ok(9));
    }

    #[test]
    fn a_seal_of_another_type_or_an_unsealed_middle_segment_is_refused_and_nothing_changes() {
        let r = root("seal-shape");
        let d = r.0.join("archive");
        let mut a = Archive::open(&d, 600).unwrap();
        let recs: Vec<TxRecord> = (1..=9).map(rec).collect();
        a.append(&recs, json!({"after": 9})).unwrap();
        let n = a.manifest.segments.len();
        assert!(n >= 3, "600-B segments roll");
        assert!(
            a.manifest.segments[..n - 1]
                .iter()
                .all(|s| s.sha256.is_some()),
            "the writer sealed every segment but the last"
        );
        drop(a);
        let good = fs::read(d.join("manifest.json")).unwrap();
        let last = n - 1;
        let cases: Vec<(&str, Edit)> = vec![
            (
                "a number for a sealed segment's sha256",
                case(|m: &mut Value| m["segments"][0]["sha256"] = json!(7)),
            ),
            (
                "an object for a sealed segment's sha256",
                case(|m: &mut Value| m["segments"][0]["sha256"] = json!({"hex": "00"})),
            ),
            (
                "a bool for the open segment's sha256",
                case(move |m: &mut Value| m["segments"][last]["sha256"] = json!(true)),
            ),
            (
                "an unsealed segment before the last",
                case(|m: &mut Value| m["segments"][1]["sha256"] = Value::Null),
            ),
            (
                "a middle segment without the key",
                case(|m: &mut Value| {
                    m["segments"][0].as_object_mut().unwrap().remove("sha256");
                }),
            ),
        ];
        for (what, f) in cases {
            fs::write(d.join("manifest.json"), &good).unwrap();
            edit_manifest(&d, |m| f(m));
            let before = snapshot(&d);
            let e = Archive::open(&d, 600)
                .err()
                .unwrap_or_else(|| panic!("{what}: opened"));
            assert!(e.to_string().contains("refused"), "{what}: {e}");
            assert_eq!(e.kind(), io::ErrorKind::InvalidData, "{what}");
            assert_eq!(
                snapshot(&d),
                before,
                "{what}: nothing truncated, removed or rewritten"
            );
        }
        // what the writer writes, or an older manifest without the key on the open segment, still opens
        fs::write(d.join("manifest.json"), &good).unwrap();
        edit_manifest(&d, |m| {
            m["segments"][last]
                .as_object_mut()
                .unwrap()
                .remove("sha256");
        });
        assert_eq!(Archive::open(&d, 600).unwrap().verify(), Ok(9));
        fs::write(d.join("manifest.json"), &good).unwrap();
        assert_eq!(Archive::open(&d, 600).unwrap().verify(), Ok(9));
    }

    #[cfg(unix)]
    #[test]
    fn a_hard_linked_open_segment_is_refused_and_neither_name_changes() {
        let r = root("hardlink-open");
        let (d, _outside, _) = one_segment(&r.0);
        let seg = d.join("seg-000001.log");
        let other = r.0.join("other-name.log"); // a second name for the open segment's inode, outside the archive
        fs::hard_link(&seg, &other).unwrap();
        // longer than the manifest names, so a recovery would truncate it (through both names)
        let mut f = OpenOptions::new().append(true).open(&seg).unwrap();
        f.write_all(b"unnamed tail").unwrap();
        drop(f);
        let (before, other_bytes) = (snapshot(&d), fs::read(&other).unwrap());
        let e = Archive::open(&d, 600_000)
            .err()
            .expect("a hard-linked open segment was opened");
        assert!(e.to_string().contains("hard link"), "{e}");
        assert_ne!(e.kind(), io::ErrorKind::InvalidData, "the records are fine");
        assert_eq!(snapshot(&d), before, "nothing in the archive changed");
        assert_eq!(
            fs::read(&other).unwrap(),
            other_bytes,
            "nothing written through the other name"
        );
        // the other name removed (the test's own fixture): the archive opens, and recovers its tail as before
        fs::remove_file(&other).unwrap();
        let b = Archive::open(&d, 600_000).unwrap();
        assert_eq!(b.verify(), Ok(2));
    }

    #[cfg(unix)]
    #[test]
    fn a_hard_link_to_a_sealed_segment_is_allowed_and_never_written() {
        let r = root("hardlink-sealed");
        let d = r.0.join("archive");
        let mut a = Archive::open(&d, 600).unwrap();
        let recs: Vec<TxRecord> = (1..=12).map(rec).collect();
        a.append(&recs[..9], json!({"after": 9})).unwrap();
        assert!(
            a.manifest.segments[0].sha256.is_some(),
            "the first segment is sealed"
        );
        drop(a);
        let other = r.0.join("sealed-copy.log");
        fs::hard_link(d.join("seg-000001.log"), &other).unwrap();
        let kept = fs::read(&other).unwrap();
        let mut b = Archive::open(&d, 600).unwrap();
        b.append(&recs[9..], json!({"after": 12})).unwrap();
        assert_eq!(b.verify(), Ok(12));
        assert_eq!(
            fs::read(&other).unwrap(),
            kept,
            "a sealed segment is only read"
        );
    }

    #[cfg(unix)]
    #[test]
    fn a_leftover_temporary_manifest_with_another_name_or_a_link_is_refused() {
        let r = root("tmp-manifest");
        let (d, outside, bytes) = one_segment(&r.0);
        let tmp = d.join("manifest.json.tmp");
        // a hard link: the next manifest write would truncate the file outside
        fs::hard_link(&outside, &tmp).unwrap();
        let before = snapshot(&d);
        assert!(Archive::open(&d, 600_000)
            .err()
            .expect("opened")
            .to_string()
            .contains("hard link"));
        assert_eq!(snapshot(&d), before);
        assert_eq!(fs::read(&outside).unwrap(), bytes);
        // a symbolic link: the same, refused as not a regular file
        fs::remove_file(&tmp).unwrap();
        std::os::unix::fs::symlink(&outside, &tmp).unwrap();
        let before = snapshot(&d);
        assert!(Archive::open(&d, 600_000)
            .err()
            .expect("opened")
            .to_string()
            .contains("not a regular file"));
        assert_eq!(snapshot(&d), before);
        assert_eq!(fs::read(&outside).unwrap(), bytes);
        // an ordinary leftover (a crash before the rename) still opens, as before
        fs::remove_file(&tmp).unwrap();
        fs::write(&tmp, b"{ partial").unwrap();
        assert_eq!(Archive::open(&d, 600_000).unwrap().verify(), Ok(2));
    }

    #[cfg(unix)]
    #[test]
    fn a_sealed_segment_that_is_a_link_is_refused_too() {
        let r = root("sealed");
        let d = r.0.join("archive");
        let mut a = Archive::open(&d, 600).unwrap();
        let recs: Vec<TxRecord> = (1..=9).map(rec).collect();
        a.append(&recs, json!({"after": 9})).unwrap();
        assert!(
            a.manifest.segments[0].sha256.is_some(),
            "the first segment is sealed"
        );
        drop(a);
        let outside = r.0.join("outside.txt");
        let first = d.join("seg-000001.log");
        fs::rename(&first, &outside).unwrap();
        std::os::unix::fs::symlink(&outside, &first).unwrap();
        let bytes = fs::read(&outside).unwrap();
        let before = snapshot(&d);
        assert!(Archive::open(&d, 600)
            .err()
            .unwrap()
            .to_string()
            .contains("not a regular file"));
        assert_eq!(snapshot(&d), before);
        assert_eq!(fs::read(&outside).unwrap(), bytes);
    }

    #[test]
    fn segments_that_lost_their_manifest_are_refused_and_kept() {
        let r = root("lost-manifest");
        let d = r.0.join("archive");
        let mut a = Archive::open(&d, 600).unwrap();
        let recs: Vec<TxRecord> = (1..=9).map(rec).collect();
        a.append(&recs, json!({"after": 9})).unwrap();
        drop(a);
        let kept = r.0.join("manifest.kept");
        fs::rename(d.join("manifest.json"), &kept).unwrap();
        let before = snapshot(&d);
        assert!(before.len() >= 3, "600-B segments roll");
        let e = Archive::open(&d, 600).err().expect("opened");
        assert!(e.to_string().contains("manifest.json is not"), "{e}");
        assert!(e.to_string().contains(&d.display().to_string()), "{e}");
        assert_eq!(e.kind(), io::ErrorKind::InvalidData);
        assert_eq!(snapshot(&d), before, "every segment is still there");
        fs::rename(&kept, d.join("manifest.json")).unwrap();
        assert_eq!(Archive::open(&d, 600).unwrap().verify(), Ok(9));
        // No segment, no manifest (a crash of the very first open): a new archive, as before.
        let e = r.0.join("new");
        fs::create_dir(&e).unwrap();
        fs::write(e.join("manifest.json.tmp"), b"{ partial").unwrap();
        assert_eq!(Archive::open(&e, 600).unwrap().last_seq(), 0);
    }

    /// The keeper reads a season's history again for an archive that is damaged (module note), hours of work: a file
    /// that cannot be read now is no reason.
    #[cfg(unix)]
    #[test]
    fn what_cannot_be_read_now_is_not_called_damaged() {
        use std::os::unix::fs::PermissionsExt;
        let r = root("trouble");
        let d = r.0.join("archive");
        let mut a = Archive::open(&d, 600).unwrap();
        let recs: Vec<TxRecord> = (1..=9).map(rec).collect();
        a.append(&recs, json!({"after": 9})).unwrap();
        let mode =
            |p: &Path, bits: u32| fs::set_permissions(p, fs::Permissions::from_mode(bits)).unwrap();
        // (a directory that may not be entered: its manifest is not "not there")
        for (p, closed, usual) in [
            (d.join("manifest.json"), 0o000, 0o600),
            (d.clone(), 0o600, 0o700),
        ] {
            mode(&p, closed);
            let e = Archive::open(&d, 600).err().expect("opened");
            mode(&p, usual);
            assert_eq!(e.kind(), io::ErrorKind::PermissionDenied, "{e}");
            assert!(e.to_string().contains(&d.display().to_string()), "{e}");
        }
        let first = d.join("seg-000001.log");
        mode(&first, 0o000);
        let e = a.read_after(0).unwrap_err();
        mode(&first, 0o600);
        assert_eq!(e.kind(), io::ErrorKind::PermissionDenied, "{e}");
        assert!(e.to_string().contains("seg-000001.log"), "{e}");
        assert_eq!(a.read_after(0).unwrap().len(), 9);
        // Gone, or a byte of it changed: damage.
        let kept = fs::read(&first).unwrap();
        fs::remove_file(&first).unwrap();
        assert_eq!(
            a.read_after(0).unwrap_err().kind(),
            io::ErrorKind::InvalidData
        );
        let mut bad = kept.clone();
        bad[kept.len() / 2] ^= 0x55;
        fs::write(&first, bad).unwrap();
        assert_eq!(
            a.read_after(0).unwrap_err().kind(),
            io::ErrorKind::InvalidData
        );
    }

    #[test]
    fn appends_rolls_seals_and_verifies() {
        let d = tmp("roll");
        let mut a = Archive::open(&d, 600).unwrap();
        let recs: Vec<TxRecord> = (1..=9).map(rec).collect();
        let got = a.append(&recs[..4], json!({"after": 4})).unwrap();
        assert_eq!(
            got.iter().map(|r| r.seq).collect::<Vec<_>>(),
            vec![1, 2, 3, 4]
        );
        a.append(&recs[4..], json!({"after": 9})).unwrap();
        assert!(a.manifest.segments.len() >= 3, "600-B segments roll");
        assert!(a.manifest.segments[..a.manifest.segments.len() - 1]
            .iter()
            .all(|s| s.sha256.is_some()));
        assert_eq!(a.verify(), Ok(9));
        let back = a.read_after(0).unwrap();
        assert_eq!(back.len(), 9);
        for (i, r) in back.iter().enumerate() {
            let mut want = recs[i].clone();
            want.seq = i as u64 + 1;
            assert_eq!(r, &want);
        }
        assert_eq!(a.read_after(7).unwrap().len(), 2);
        // Reopen: the same manifest and cursor.
        let b = Archive::open(&d, 600).unwrap();
        assert_eq!(b.manifest, a.manifest);
        assert_eq!(b.cursor(), &json!({"after": 9}));
        let _ = fs::remove_dir_all(&d);
    }

    /// Group commit (W5-C): appends inside the interval are readable at
    /// once but not durable; a crash (no commit) reopens at the last
    /// committed manifest and cursor, dropping the uncommitted frames and
    /// rolled segments, and a commit makes everything durable.
    #[test]
    fn group_commit_is_durable_only_at_commits() {
        let d = tmp("group");
        let mut a = Archive::open(&d, 600).unwrap();
        a.commit_every = std::time::Duration::from_secs(3_600);
        let recs: Vec<TxRecord> = (1..=12).map(rec).collect();
        a.append(&recs[..3], json!({"after": 3})).unwrap();
        a.commit().unwrap();
        assert!(!a.uncommitted());
        a.append(&recs[3..9], json!({"after": 9})).unwrap();
        assert!(a.uncommitted());
        assert_eq!(
            a.read_after(0).unwrap().len(),
            9,
            "readable before the commit"
        );
        // Crash: dropped without a commit.
        drop(a);
        let mut b = Archive::open(&d, 600).unwrap();
        assert_eq!(b.last_seq(), 3);
        assert_eq!(b.cursor(), &json!({"after": 3}));
        assert_eq!(b.verify(), Ok(3));
        b.commit_every = std::time::Duration::from_secs(3_600);
        b.append(&recs[3..12], json!({"after": 12})).unwrap();
        b.commit().unwrap();
        drop(b);
        let c = Archive::open(&d, 600).unwrap();
        assert_eq!(c.verify(), Ok(12));
        assert_eq!(c.cursor(), &json!({"after": 12}));
        let _ = fs::remove_dir_all(&d);
    }

    /// A crash after a batch rolled into a new segment but before the
    /// manifest was written: the manifest names neither the new segment nor
    /// the old segment's new bytes. Reopening drops both, and later appends
    /// (which re-use the new segment's name) verify and read back.
    #[test]
    fn a_crash_across_a_segment_roll_reopens_clean() {
        let d = tmp("rollcrash");
        let mut a = Archive::open(&d, 600).unwrap();
        let recs: Vec<TxRecord> = (1..=12).map(rec).collect();
        a.append(&recs[..3], json!({"after": 3})).unwrap();
        let before = fs::read(d.join("manifest.json")).unwrap();
        let segs_before = a.manifest.segments.len();
        a.append(&recs[3..9], json!({"after": 9})).unwrap();
        assert!(a.manifest.segments.len() > segs_before, "the batch rolled");
        // Crash: the manifest of the rolled batch never reached disk.
        fs::write(d.join("manifest.json"), &before).unwrap();
        drop(a);
        let mut b = Archive::open(&d, 600).unwrap();
        assert_eq!(b.verify(), Ok(3));
        assert_eq!(b.cursor(), &json!({"after": 3}));
        assert_eq!(b.read_after(0).unwrap().len(), 3);
        // The source re-sends 4..=12: they land under the same names.
        b.append(&recs[3..], json!({"after": 12})).unwrap();
        assert_eq!(b.verify(), Ok(12));
        let back = b.read_after(0).unwrap();
        assert_eq!(
            back.iter().map(|r| r.seq).collect::<Vec<_>>(),
            (1..=12).collect::<Vec<_>>()
        );
        assert_eq!(Archive::open(&d, 600).unwrap().verify(), Ok(12));
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn with_a_codec_a_record_it_could_not_read_back_is_refused_before_anything_is_written() {
        let d = tmp("frame-limit");
        let mut a = Archive::open_with(&d, 600_000, Codec::GzipV1).unwrap();
        a.append(&[rec(1)], json!(1)).unwrap();
        a.commit().unwrap();
        let (seq, len, m) = (
            a.manifest.next_seq,
            a.open_segment_len().unwrap(),
            fs::read(d.join("manifest.json")).unwrap(),
        );
        // the limit just under the second record's JSON: the batch is refused, the record before it in the batch too
        let big = {
            let mut r = rec(3);
            r.post[0].1.as_mut().unwrap().data = vec![7; 4096];
            r
        };
        a.frame_max = serde_json::to_vec(&record_to_json(&TxRecord {
            seq: seq + 1,
            ..big.clone()
        }))
        .unwrap()
        .len()
            - 1;
        let e = a
            .append(&[rec(2), big.clone()], json!(2))
            .unwrap_err()
            .to_string();
        assert!(e.contains("refused, nothing of this batch written"), "{e}");
        assert_eq!(a.manifest.next_seq, seq, "no sequence taken");
        assert_eq!(a.open_segment_len().unwrap(), len, "no byte written");
        a.commit().unwrap();
        assert_eq!(
            fs::read(d.join("manifest.json")).unwrap(),
            m,
            "the manifest is as it was"
        );
        // the archive goes on: a record within the limit is appended and every record reads back
        a.append(&[rec(2)], json!(3)).unwrap();
        a.commit().unwrap();
        assert_eq!(a.read_after(0).unwrap().len(), 2);
        assert_eq!(a.verify().unwrap(), 2);
        // the default has no such limit: the same record is stored as before
        let p = tmp("frame-limit-plain");
        let mut b = Archive::open(&p, 600_000).unwrap();
        b.frame_max = 10;
        b.append(&[big], json!(1)).unwrap();
        assert_eq!(b.read_after(0).unwrap().len(), 1);
        let _ = fs::remove_dir_all(d);
        let _ = fs::remove_dir_all(p);
    }

    #[test]
    fn a_torn_tail_is_truncated_and_tampering_is_caught() {
        let d = tmp("torn");
        let mut a = Archive::open(&d, SEGMENT_BYTES).unwrap();
        a.append(&[rec(1), rec(2)], json!(2)).unwrap();
        let seg = d.join(&a.manifest.segments[0].name);
        let named = a.manifest.segments[0].bytes;
        // A crash after writing a frame but before the manifest named it.
        OpenOptions::new()
            .append(true)
            .open(&seg)
            .unwrap()
            .write_all(&frame(b"{\"half\":"))
            .unwrap();
        let b = Archive::open(&d, SEGMENT_BYTES).unwrap();
        assert_eq!(fs::metadata(&seg).unwrap().len(), named, "truncated");
        assert_eq!(b.verify(), Ok(2));
        // A flipped byte inside a frame is caught.
        let mut bytes = fs::read(&seg).unwrap();
        let n = bytes.len();
        bytes[n - 5] ^= 1;
        fs::write(&seg, &bytes).unwrap();
        assert!(b.verify().is_err());
        // A segment shorter than the manifest refuses to open.
        fs::write(&seg, &bytes[..10]).unwrap();
        assert!(Archive::open(&d, SEGMENT_BYTES).is_err());
        let _ = fs::remove_dir_all(&d);
    }

    fn dir_sync_fails(_: &Path) -> io::Result<()> {
        Err(io::Error::other(
            "injected: the directory could not be synced",
        ))
    }

    /// Every append commits: the frames are synced and the manifest renamed, but the directory sync fails. The append is
    /// an error and stays uncommitted; nothing is deleted, and a reopen reads what is on disk.
    #[test]
    fn a_failed_directory_sync_makes_the_append_an_error_and_deletes_nothing() {
        let r = root("sync-append");
        let d = r.0.join("archive");
        let recs: Vec<TxRecord> = (1..=4).map(rec).collect();
        let mut a = Archive::open(&d, 600_000).unwrap();
        a.append(&recs[..2], json!({"after": 2})).unwrap();
        assert!(!a.uncommitted());
        a.sync_dir = dir_sync_fails;
        let e = a.append(&recs[2..], json!({"after": 4})).unwrap_err();
        assert!(
            e.to_string().contains("directory sync was not confirmed"),
            "{e}"
        );
        assert!(e.to_string().contains("injected"), "the cause is kept: {e}");
        assert!(a.uncommitted(), "not reported durable");
        drop(a);
        let b = Archive::open(&d, 600_000).unwrap();
        assert_eq!(b.verify(), Ok(b.last_seq()));
        assert!(b.last_seq() >= 2, "the committed batch is still there");
        assert_eq!(b.read_after(0).unwrap().len() as u64, b.last_seq());
    }

    /// Group commit: the same, and a later commit completes it.
    #[test]
    fn a_failed_directory_sync_makes_the_commit_an_error_and_keeps_it_pending() {
        let r = root("sync-commit");
        let d = r.0.join("archive");
        let recs: Vec<TxRecord> = (1..=3).map(rec).collect();
        let mut a = Archive::open(&d, 600_000).unwrap();
        a.commit_every = std::time::Duration::from_secs(3_600);
        a.append(&recs, json!({"after": 3})).unwrap();
        assert!(a.uncommitted());
        a.sync_dir = dir_sync_fails;
        let e = a.commit().unwrap_err();
        assert!(
            e.to_string().contains("directory sync was not confirmed"),
            "{e}"
        );
        assert!(a.uncommitted(), "still pending after the failed commit");
        a.sync_dir = sync_dir;
        a.commit().unwrap();
        assert!(!a.uncommitted());
        drop(a);
        let b = Archive::open(&d, 600_000).unwrap();
        assert_eq!(b.verify(), Ok(3));
        assert_eq!(b.cursor(), &json!({"after": 3}));
    }

    #[test]
    fn observed_sources_are_epochs_never_filled_backwards() {
        let d = tmp("observed");
        let mut a = Archive::open(&d, 1 << 20).unwrap();
        // a source that says nothing: no `observed` key at all (the manifest as before)
        a.observe_source(None);
        a.append(&[rec(1), rec(2)], json!(2)).unwrap();
        let m: Value = serde_json::from_slice(&fs::read(d.join("manifest.json")).unwrap()).unwrap();
        assert!(m.get("observed").is_none());
        // an RPC source from record 3 on; the same source continues its epoch
        let rpc = ObservedSource {
            source: "rpc_poll".into(),
            program_configured: Some("P".into()),
            commitment_requested: Some("finalized".into()),
        };
        a.observe_source(Some(&rpc));
        a.append(&[rec(3)], json!(3)).unwrap();
        a.observe_source(Some(&rpc));
        a.append(&[rec(4)], json!(4)).unwrap();
        assert_eq!(
            a.manifest.observed,
            vec![ObservedEpoch {
                from_seq: 3,
                observed: rpc.clone()
            }]
        );
        assert_eq!(
            a.observed_for(2),
            None,
            "records before the first epoch are never filled in"
        );
        assert_eq!(a.observed_for(4), Some(&rpc));
        // a source that says nothing after an observed one gets its own epoch: not credited to the RPC
        a.observe_source(None);
        a.append(&[rec(5)], json!(5)).unwrap();
        assert_eq!(a.observed_for(5), Some(&ObservedSource::unstated()));
        // an epoch no record was appended under is replaced, not left behind
        let feed = ObservedSource {
            source: "localnet_feed".into(),
            program_configured: None,
            commitment_requested: None,
        };
        a.observe_source(Some(&rpc));
        a.observe_source(Some(&feed));
        a.append(&[rec(6)], json!(6)).unwrap();
        assert_eq!(
            a.manifest
                .observed
                .iter()
                .map(|e| e.from_seq)
                .collect::<Vec<_>>(),
            vec![3, 5, 6]
        );
        assert_eq!(a.observed_for(6), Some(&feed));
        // reopened: read back as written; nothing unobserved is written as known
        drop(a);
        let b = Archive::open(&d, 1 << 20).unwrap();
        assert_eq!(b.manifest.observed.len(), 3);
        assert_eq!(b.observed_for(1), None);
        let m: Value = serde_json::from_slice(&fs::read(d.join("manifest.json")).unwrap()).unwrap();
        for e in m["observed"].as_array().unwrap() {
            assert!(
                e["genesis_hash"].is_null() && e["endpoint"].is_null(),
                "{e}"
            );
        }
        assert_eq!(m["observed"][1]["source"], json!("unstated"));
        assert!(
            m["observed"][1]["program_configured"].is_null()
                && m["observed"][1]["commitment_requested"].is_null()
        );
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn a_malformed_observed_list_is_refused_and_an_old_manifest_reads_without_one() {
        let d = tmp("observed-bad");
        let mut a = Archive::open(&d, 1 << 20).unwrap();
        a.append(&[rec(1)], json!(1)).unwrap();
        drop(a);
        let mp = d.join("manifest.json");
        let old: Value = serde_json::from_slice(&fs::read(&mp).unwrap()).unwrap();
        assert!(Manifest::from_json(&old).unwrap().observed.is_empty());
        for bad in [
            json!("x"),
            json!([{"from_seq": 1}]),
            json!([{"from_seq": "1", "source": "s"}]),
            json!([{"from_seq": 1, "source": "s", "program_configured": 5}]),
        ] {
            let mut v = old.clone();
            v["observed"] = bad.clone();
            fs::write(&mp, serde_json::to_vec(&v).unwrap()).unwrap();
            assert!(Archive::open(&d, 1 << 20).is_err(), "{bad}");
        }
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn epochs_out_of_order_repeated_or_past_the_end_are_refused_whole() {
        let d = tmp("observed-order");
        let mut a = Archive::open(&d, 1 << 20).unwrap();
        a.append(&(1..=6).map(rec).collect::<Vec<_>>(), json!(6))
            .unwrap();
        drop(a);
        let mp = d.join("manifest.json");
        let base: Value = serde_json::from_slice(&fs::read(&mp).unwrap()).unwrap();
        assert_eq!(base["next_seq"], json!(7));
        let e = |from: u64| json!({"from_seq": from, "source": "s"});
        for bad in [
            json!([e(5), e(3)]), // reversed: record 6 would be credited to the epoch from 3
            json!([e(3), e(3)]), // repeated
            json!([e(0)]),       // before the first record
            json!([e(3), e(7)]), // past the end (covers no record)
            json!([e(9)]),
        ] {
            let mut v = base.clone();
            v["observed"] = bad.clone();
            fs::write(&mp, serde_json::to_vec(&v).unwrap()).unwrap();
            assert!(Archive::open(&d, 1 << 20).is_err(), "{bad}");
        }
        let mut v = base.clone();
        v["observed"] = json!([e(1), e(4)]);
        fs::write(&mp, serde_json::to_vec(&v).unwrap()).unwrap();
        let b = Archive::open(&d, 1 << 20).unwrap();
        assert_eq!(b.observed_for(3).map(|o| o.source.as_str()), Some("s"));
        // no answer for a record the archive does not hold
        assert_eq!(b.observed_for(0), None);
        assert_eq!(b.observed_for(7), None);
        assert_eq!(b.observed_for(u64::MAX), None);
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn a_pending_epoch_is_never_made_durable_nor_inherited() {
        let d = tmp("observed-pending");
        let mut a = Archive::open(&d, 1 << 20).unwrap();
        a.append(&[rec(1)], json!(1)).unwrap();
        let rpc = ObservedSource {
            source: "rpc_poll".into(),
            program_configured: Some("P".into()),
            commitment_requested: Some("finalized".into()),
        };
        // noted for an append that then did not happen (a failed append, a pull with nothing), and committed anyway
        a.observe_source(Some(&rpc));
        a.commit().unwrap();
        assert_eq!(
            a.observed_for(2),
            None,
            "no record 2 yet: nothing to describe"
        );
        let m: Value = serde_json::from_slice(&fs::read(d.join("manifest.json")).unwrap()).unwrap();
        assert!(
            m.get("observed").is_none(),
            "the pending epoch was not written: {m}"
        );
        drop(a);
        // the next writer (here one whose source says nothing) does not inherit it
        let mut b = Archive::open(&d, 1 << 20).unwrap();
        assert!(b.manifest.observed.is_empty());
        b.observe_source(None);
        b.append(&[rec(2)], json!(2)).unwrap();
        assert_eq!(b.observed_for(2), None);
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn equal_observations_do_not_identify_the_endpoint() {
        let d = tmp("observed-endpoint");
        let mut a = Archive::open(&d, 1 << 20).unwrap();
        let rpc = ObservedSource {
            source: "rpc_poll".into(),
            program_configured: Some("P".into()),
            commitment_requested: Some("finalized".into()),
        };
        a.observe_source(Some(&rpc)); // (endpoint A)
        a.append(&[rec(1)], json!(1)).unwrap();
        a.observe_source(Some(&rpc)); // (endpoint B: not visible here, by design)
        a.append(&[rec(2)], json!(2)).unwrap();
        assert_eq!(a.manifest.observed.len(), 1);
        let m: Value = serde_json::from_slice(&fs::read(d.join("manifest.json")).unwrap()).unwrap();
        assert!(m["observed"][0]["endpoint"].is_null());
        let _ = fs::remove_dir_all(&d);
    }
}
