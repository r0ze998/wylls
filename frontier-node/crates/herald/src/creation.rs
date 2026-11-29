//! ⑥ creation chain link, slice 3 (feature `creation-records`, TEST-ONLY,
//! off by default; plan `docs/design/creation/item6-chainlink-plan.md` §3–§4,
//! Q-6CL-3 = A): the herald's **index** of the two publication records
//! (PS2 120 `CREATION_PUBLISHED`, 121 `CREATION_STATUS`,
//! `frontier_abi::creation::log`) and its **manifest store by hash**.
//!
//! Without the feature none of this is compiled, no route is added (the
//! paths below answer `404 NotFound` like any unknown path) and a 120/121
//! body is a bad record, as before.
//!
//! **Index.** Folded from the records alone (no program emits them yet: the
//! handler is slice 5, which needs a world-4 upgrade and r0ze's OK). The
//! herald is never a trust root, but it mirrors what the program would
//! enforce so a stream out of order is visible instead of indexed:
//! a PUBLISHED opens an entry at sequence 1 or follows its entry's
//! sequence by one with a newer version; a STATUS follows its entry's
//! sequence by one. Anything else is counted in `refused` (the last
//! [`REFUSED_KEPT`] kept with a reason). The same record again (same
//! entry, sequence and bytes) is a no-op, so a feed may resend.
//!
//! **Store.** `PUT /h/creation/manifest/{hash}` keeps the bytes only if
//! they are at most [`MANIFEST_MAX`] bytes, their SHA-256 is `hash`, they are
//! one UTF-8 JSON object, and an indexed version names `hash`. ⑥'s
//! `contentHash` is the SHA-256 of the canonical JSON, so a matching body
//! *is* the canonical text. The page still re-checks `contentHash(JSON)`
//! against the on-chain (stand-in) hash: the herald serves, it does not vouch.
//! Memory only (Q-6S3-4): a restart loses the store and the fed records; the
//! page feeds again.
//!
//! **Local feed.** `POST /h/creation/local-record` `{"slot": n, "body": hex}`
//! folds one body like the ingest would, only when the herald's cluster is
//! `localnet` or `fixture` (else `403 LocalFeedOff`): the stand-in chain of
//! ⑥'s page has no program to log its records (Q-6S3-2).
//!
//! **Writes from a browser** (both `PUT` and `POST`) must carry no `Origin`
//! or an allowed one (`403 OriginNotAllowed`), as the nation chat's POSTs:
//! `/h/*` answers allow any origin to read, and a `text/plain` POST needs no
//! CORS preflight.
//!
//! **Answer** `GET /h/creation` (`frontier-herald-creation-v1`; hashes and
//! keys lowercase hex, slots decimal strings):
//!
//! ```json
//! {"schema": "frontier-herald-creation-v1", "entries": [{"entry": "<30 hex>",
//!   "author": "<64 hex>", "name": "tidy-cart", "status": "listed", "statusSeq": 3,
//!   "statusSlot": "9", "versions": [{"version": "1.0.0", "hash": "<64 hex>",
//!   "derived": false, "slot": "7", "bell": 0, "statusSeq": 1, "signature": "…",
//!   "manifest": "stored" | "missing"}]}],
//!  "bad": 0, "refused": 0, "refusedLast": [{"slot": "…", "reason": "SeqGap", "entry": "…"}],
//!  "manifests": {"count": 1, "bytes": 1834, "max": 16384}}
//! ```

use std::collections::BTreeMap;

use axum::body::Bytes;
use axum::extract::{Path, State};
use axum::http::{header, HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::Router;
use frontier_abi::creation::log::{self as clog, LogRecord, KEY_LEN};
use frontier_abi::creation::{Name, Semver, Status};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use crate::server::Shared;

pub const SCHEMA: &str = "frontier-herald-creation-v1";
/// The largest manifest the store keeps (⑥'s fixtures are 1.5–2.9 KB).
pub const MANIFEST_MAX: usize = 16 * 1024;
/// The store's limits (memory only).
pub const STORE_MAX_COUNT: usize = 1024;
pub const STORE_MAX_BYTES: usize = 4 * 1024 * 1024;
/// Refused records kept for the answer.
pub const REFUSED_KEPT: usize = 32;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct VersionIdx {
    pub version: Semver,
    pub hash: [u8; 32],
    pub derived: bool,
    pub slot: u64,
    pub bell: u32,
    pub status_seq: u32,
    pub signature: String,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct EntryIdx {
    pub author: [u8; 32],
    pub name: Name,
    pub status: Status,
    pub status_seq: u32,
    pub status_slot: u64,
    pub versions: Vec<VersionIdx>,
    /// sha256 of each folded record body by its sequence (a resend is a no-op).
    pub seen: BTreeMap<u32, [u8; 32]>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Refused {
    pub slot: u64,
    pub reason: &'static str,
    pub entry: Option<[u8; KEY_LEN]>,
}

/// The index and the store.
#[derive(Clone, Debug, Default)]
pub struct Creation {
    pub entries: BTreeMap<[u8; KEY_LEN], EntryIdx>,
    pub manifests: BTreeMap<[u8; 32], Vec<u8>>,
    pub manifest_bytes: usize,
    /// Bodies of kind 120/121 that do not decode.
    pub bad: u64,
    pub refused: u64,
    pub refused_last: Vec<Refused>,
}

/// What folding one body did.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Folded {
    Indexed,
    Duplicate,
    Bad(clog::LogError),
    Refused(&'static str),
}

/// Why a manifest was not stored.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PutError {
    TooLarge,
    HashMismatch,
    NotJson,
    NotIndexed,
    StoreFull,
}

impl PutError {
    pub fn code(self) -> (StatusCode, &'static str) {
        match self {
            PutError::TooLarge => (StatusCode::PAYLOAD_TOO_LARGE, "ManifestTooLarge"),
            PutError::HashMismatch => (StatusCode::CONFLICT, "HashMismatch"),
            PutError::NotJson => (StatusCode::UNPROCESSABLE_ENTITY, "NotJson"),
            PutError::NotIndexed => (StatusCode::NOT_FOUND, "ManifestNotIndexed"),
            PutError::StoreFull => (StatusCode::INSUFFICIENT_STORAGE, "StoreFull"),
        }
    }
}

/// Whether a PS2 body is one of the creation kinds (version 1, kind 120/121).
pub fn is_creation(body: &[u8]) -> bool {
    body.len() >= 2
        && body[0] == clog::BODY_VERSION
        && (body[1] == clog::KIND_PUBLISHED || body[1] == clog::KIND_STATUS)
}

fn sha(b: &[u8]) -> [u8; 32] {
    Sha256::digest(b).into()
}

impl Creation {
    fn refuse(&mut self, slot: u64, reason: &'static str, entry: Option<[u8; KEY_LEN]>) -> Folded {
        self.refused += 1;
        self.refused_last.push(Refused {
            slot,
            reason,
            entry,
        });
        if self.refused_last.len() > REFUSED_KEPT {
            self.refused_last.remove(0);
        }
        Folded::Refused(reason)
    }

    /// Folds one record body (ingest or local feed).
    pub fn fold(&mut self, slot: u64, signature: &str, body: &[u8]) -> Folded {
        let rec = match clog::decode(body) {
            Ok(r) => r,
            Err(e) => {
                self.bad += 1;
                return Folded::Bad(e);
            }
        };
        let digest = sha(body);
        match rec {
            LogRecord::Published(p) => {
                let key = p.entry();
                let seq = p.status_seq;
                match self.entries.get_mut(&key) {
                    Some(e) if e.seen.get(&seq) == Some(&digest) => Folded::Duplicate,
                    Some(e) if e.seen.contains_key(&seq) => {
                        self.refuse(slot, "SeqConflict", Some(key))
                    }
                    Some(e) => {
                        if seq != e.status_seq.wrapping_add(1) {
                            return self.refuse(slot, "SeqGap", Some(key));
                        }
                        if e.versions.last().is_some_and(|v| p.version <= v.version) {
                            return self.refuse(slot, "VersionNotNewer", Some(key));
                        }
                        e.status = Status::Listed;
                        e.status_seq = seq;
                        e.status_slot = slot;
                        e.seen.insert(seq, digest);
                        e.versions.push(VersionIdx {
                            version: p.version,
                            hash: p.content_hash,
                            derived: p.derived,
                            slot,
                            bell: p.bell,
                            status_seq: seq,
                            signature: signature.to_string(),
                        });
                        Folded::Indexed
                    }
                    None => {
                        if seq != 1 {
                            return self.refuse(slot, "SeqGap", Some(key));
                        }
                        let mut seen = BTreeMap::new();
                        seen.insert(seq, digest);
                        self.entries.insert(
                            key,
                            EntryIdx {
                                author: p.author,
                                name: p.name,
                                status: Status::Listed,
                                status_seq: seq,
                                status_slot: slot,
                                versions: vec![VersionIdx {
                                    version: p.version,
                                    hash: p.content_hash,
                                    derived: p.derived,
                                    slot,
                                    bell: p.bell,
                                    status_seq: seq,
                                    signature: signature.to_string(),
                                }],
                                seen,
                            },
                        );
                        Folded::Indexed
                    }
                }
            }
            LogRecord::Status(s) => {
                let key = s.entry;
                let Some(e) = self.entries.get_mut(&key) else {
                    return self.refuse(slot, "NoEntry", Some(key));
                };
                if e.seen.get(&s.status_seq) == Some(&digest) {
                    return Folded::Duplicate;
                }
                if e.seen.contains_key(&s.status_seq) {
                    return self.refuse(slot, "SeqConflict", Some(key));
                }
                if s.status_seq != e.status_seq.wrapping_add(1) {
                    return self.refuse(slot, "SeqGap", Some(key));
                }
                e.status = s.status;
                e.status_seq = s.status_seq;
                e.status_slot = slot;
                e.seen.insert(s.status_seq, digest);
                Folded::Indexed
            }
        }
    }

    /// Whether an indexed version names `hash`.
    pub fn indexed(&self, hash: &[u8; 32]) -> bool {
        self.entries
            .values()
            .any(|e| e.versions.iter().any(|v| &v.hash == hash))
    }

    /// Stores a manifest; `Ok(true)` when new, `Ok(false)` when already kept.
    pub fn put_manifest(&mut self, hash: &[u8; 32], body: &[u8]) -> Result<bool, PutError> {
        if body.len() > MANIFEST_MAX {
            return Err(PutError::TooLarge);
        }
        if &sha(body) != hash {
            return Err(PutError::HashMismatch);
        }
        match serde_json::from_slice::<Value>(body) {
            Ok(v) if v.is_object() => {}
            _ => return Err(PutError::NotJson),
        }
        if !self.indexed(hash) {
            return Err(PutError::NotIndexed);
        }
        if self.manifests.contains_key(hash) {
            return Ok(false);
        }
        if self.manifests.len() >= STORE_MAX_COUNT
            || self.manifest_bytes + body.len() > STORE_MAX_BYTES
        {
            return Err(PutError::StoreFull);
        }
        self.manifest_bytes += body.len();
        self.manifests.insert(*hash, body.to_vec());
        Ok(true)
    }

    pub fn to_json(&self) -> Value {
        let entries: Vec<Value> = self
            .entries
            .iter()
            .map(|(k, e)| {
                json!({
                    "entry": hex::encode(k),
                    "author": hex::encode(e.author),
                    "name": e.name.as_str(),
                    "status": e.status.name(),
                    "statusSeq": e.status_seq,
                    "statusSlot": e.status_slot.to_string(),
                    "versions": e.versions.iter().map(|v| json!({
                        "version": format!("{}.{}.{}", v.version.major, v.version.minor, v.version.patch),
                        "hash": hex::encode(v.hash),
                        "derived": v.derived,
                        "slot": v.slot.to_string(),
                        "bell": v.bell,
                        "statusSeq": v.status_seq,
                        "signature": v.signature,
                        "manifest": if self.manifests.contains_key(&v.hash) { "stored" } else { "missing" },
                    })).collect::<Vec<_>>(),
                })
            })
            .collect();
        json!({
            "schema": SCHEMA,
            "entries": entries,
            "bad": self.bad,
            "refused": self.refused,
            "refusedLast": self.refused_last.iter().map(|r| json!({
                "slot": r.slot.to_string(),
                "reason": r.reason,
                "entry": r.entry.map(hex::encode),
            })).collect::<Vec<_>>(),
            "manifests": {"count": self.manifests.len(), "bytes": self.manifest_bytes, "max": MANIFEST_MAX},
        })
    }
}

// ------------------------------------------------------------ routes

/// The creation routes (merged into the herald's router only with the feature).
pub fn mount() -> Router<Shared> {
    Router::new()
        .route("/h/creation", get(index))
        .route(
            "/h/creation/manifest/{hash}",
            get(get_manifest).put(put_manifest),
        )
        .route("/h/creation/local-record", post(local_record))
}

fn answer(status: StatusCode, code: &str) -> Response {
    (
        status,
        [
            (header::CONTENT_TYPE, "application/json"),
            (header::CACHE_CONTROL, "no-store"),
        ],
        serde_json::to_vec(&json!({ "error": code })).unwrap_or_default(),
    )
        .into_response()
}

fn json_ok(status: StatusCode, v: &Value) -> Response {
    (
        status,
        [
            (header::CONTENT_TYPE, "application/json"),
            (header::CACHE_CONTROL, "no-store"),
        ],
        serde_json::to_vec(v).unwrap_or_default(),
    )
        .into_response()
}

fn parse_hash(s: &str) -> Option<[u8; 32]> {
    if s.len() != 64
        || !s
            .bytes()
            .all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c))
    {
        return None;
    }
    hex::decode(s).ok()?.try_into().ok()
}

/// A write (`PUT` manifest, `POST` local-record) from a browser must come from an allowed
/// origin, as the nation chat's POSTs (`chat.rs`): `/h/*` answers carry
/// `Access-Control-Allow-Origin: *` and a `text/plain` POST needs no preflight, so without
/// this any page the player opens could feed the local herald. A client without `Origin`
/// (proto/serve.mjs's proxy, curl, tests) is not a page. (verify-pr364)
fn origin_ok(app: &Shared, h: &HeaderMap) -> bool {
    match h.get(header::ORIGIN) {
        None => true,
        Some(o) => o.to_str().is_ok_and(|o| app.hosts.allows_origin(o)),
    }
}

fn with<R>(app: &Shared, f: impl FnOnce(&mut Creation) -> R) -> R {
    let mut g = app.fold.write().unwrap_or_else(|e| e.into_inner());
    f(&mut g.cq.creation)
}

async fn index(State(app): State<Shared>) -> Response {
    let v = with(&app, |c| c.to_json());
    json_ok(StatusCode::OK, &v)
}

async fn get_manifest(State(app): State<Shared>, Path(hash): Path<String>) -> Response {
    let Some(h) = parse_hash(&hash) else {
        return answer(StatusCode::BAD_REQUEST, "BadHash");
    };
    let got = with(&app, |c| {
        if let Some(b) = c.manifests.get(&h) {
            Ok(b.clone())
        } else if c.indexed(&h) {
            Err("ManifestMissing")
        } else {
            Err("ManifestNotIndexed")
        }
    });
    match got {
        Ok(b) => (
            StatusCode::OK,
            [
                (header::CONTENT_TYPE, "application/json"),
                (header::CACHE_CONTROL, "no-store"),
            ],
            b,
        )
            .into_response(),
        Err(code) => answer(StatusCode::NOT_FOUND, code),
    }
}

async fn put_manifest(
    State(app): State<Shared>,
    Path(hash): Path<String>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    if !origin_ok(&app, &headers) {
        return answer(StatusCode::FORBIDDEN, "OriginNotAllowed");
    }
    let Some(h) = parse_hash(&hash) else {
        return answer(StatusCode::BAD_REQUEST, "BadHash");
    };
    match with(&app, |c| c.put_manifest(&h, &body)) {
        Ok(new) => json_ok(
            if new {
                StatusCode::CREATED
            } else {
                StatusCode::OK
            },
            &json!({ "stored": hash, "new": new }),
        ),
        Err(e) => {
            let (s, code) = e.code();
            answer(s, code)
        }
    }
}

fn local_cluster(app: &Shared) -> bool {
    let c = app.season.cluster.trim();
    c.eq_ignore_ascii_case("localnet") || c.eq_ignore_ascii_case("fixture")
}

async fn local_record(State(app): State<Shared>, headers: HeaderMap, body: Bytes) -> Response {
    if !local_cluster(&app) {
        return answer(StatusCode::FORBIDDEN, "LocalFeedOff");
    }
    if !origin_ok(&app, &headers) {
        return answer(StatusCode::FORBIDDEN, "OriginNotAllowed");
    }
    let Ok(v) = serde_json::from_slice::<Value>(&body) else {
        return answer(StatusCode::BAD_REQUEST, "NotJson");
    };
    let (Some(slot), Some(hexbody)) = (v["slot"].as_u64(), v["body"].as_str()) else {
        return answer(StatusCode::BAD_REQUEST, "BadRecord");
    };
    let Ok(bytes) = hex::decode(hexbody) else {
        return answer(StatusCode::BAD_REQUEST, "BadRecord");
    };
    let sig = format!("local:{slot}");
    match with(&app, |c| c.fold(slot, &sig, &bytes)) {
        Folded::Indexed => json_ok(StatusCode::OK, &json!({ "folded": "indexed" })),
        Folded::Duplicate => json_ok(StatusCode::OK, &json!({ "folded": "duplicate" })),
        Folded::Bad(e) => json_ok(
            StatusCode::UNPROCESSABLE_ENTITY,
            &json!({ "error": "BadRecord", "reason": format!("{e:?}") }),
        ),
        Folded::Refused(r) => json_ok(
            StatusCode::CONFLICT,
            &json!({ "error": "Refused", "reason": r }),
        ),
    }
}
