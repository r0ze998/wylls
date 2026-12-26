//! `findex`: ingest and index (M1 contract §8.1; offchain design §4.3).
//!
//! | module | what |
//! |---|---|
//! | [`ingest`] | sources: [`ingest::LocalnetFeed`] (any `ChainPort`'s ordered feed), [`ingest::RpcPoll`] (`getSignaturesForAddress` + `getTransaction`) and [`ingest::Enriched`] (post-state fetched for a source without it, before archiving) |
//! | [`provenance`] | what an archived post-state proves: the exact bytes, a later version (public RPC), the last committed bytes of a delegated account |
//! | [`archive`] | append-only segment files with a manifest (sha256 per sealed segment, the source cursor) |
//! | [`index`] | the SQLite entity index: transactions, PS2 records, chain links and heads, account snapshots, event numbering; [`index::Reader`] for a second (read-only) connection |
//!
//! [`Findex`] ties them together: every pull is archived first (with the
//! source's cursor), then indexed; on open the index catches up from the
//! archive, and the source resumes from the archived cursor. The herald,
//! keeper and verifier read the archive; only the verifier refuses to trust
//! it (it re-derives every head from on-chain accounts, §8.5).

pub mod archive;
pub mod codec;
#[cfg(feature = "expedition-records-experimental")]
pub mod expedition_records;
pub mod index;
pub mod ingest;
pub mod ledger;
pub mod provenance;
pub mod shared;
#[cfg(feature = "wide-records-experimental")]
pub mod wide_index;
#[cfg(feature = "wide-records-experimental")]
pub mod wide_store;

use std::path::{Path, PathBuf};

use fclient::log::{bodies_from_logs, LogError, Record};
use fclient::ports::TxRecord;
use frontier_abi::addr::AddrCtx;
use solana_address::Address;

pub use archive::{Archive, ObservedSource};
pub use index::{EventRow, Index, Reader};
pub use ingest::{Enriched, IngestError, LocalnetFeed, RpcPoll, Source};

/// The PS2 records of one transaction, in log order, decoded with the
/// canonical per-kind lengths of `frontier-abi::log` (W1-F note 5: without
/// them a payload byte could impersonate a tail).
pub fn records(tx: &TxRecord, program: &Address) -> Result<Vec<Record>, LogError> {
    bodies_from_logs(&tx.logs, program)?
        .iter()
        .map(|b| Record::decode_v2(b))
        .collect()
}

/// The address context of a season (program id and Season PDA).
pub fn addr_ctx(program: &Address, season_id: u64) -> AddrCtx {
    let (season, _) = fclient::addr::season_pda(program, season_id);
    AddrCtx {
        season: season.to_bytes(),
        program: program.to_bytes(),
    }
}

/// In the error of a store whose archive is damaged or not all there: it
/// stays so until somebody does this.
pub const DAMAGED: &str = "Restore that directory from a copy";

/// Records indexed per SQLite transaction while catching up.
pub const CATCH_UP_BATCH: usize = 2_000;

/// Archive + index in one directory (`archive/`, `index.sqlite`).
pub struct Findex {
    pub dir: PathBuf,
    pub archive: Archive,
    pub index: Index,
    /// A failed archive or index write leaves the in-memory archive state
    /// unsuitable for another append. Reopen from the durable manifest.
    poisoned: bool,
    /// verifier-alt-archive: the lookup tables this store snapshotted since
    /// it was opened (a reopened store takes a table's snapshot again at its
    /// next use: a later read, which VT checks like any other).
    tables_seen: std::collections::HashSet<Address>,
}

impl Findex {
    /// Opens (or creates) the store; the index catches up from the archive.
    pub fn open(
        dir: &Path,
        program: Address,
        season_id: Option<u64>,
        segment_bytes: u64,
    ) -> Result<Findex, IngestError> {
        Findex::open_with(dir, program, season_id, segment_bytes, codec::Codec::Plain)
    }

    /// [`Findex::open`] with a storage codec ([`codec`]; TEST-ONLY, a new store only): the archive's frames and the
    /// index's snapshot data. Both record it; a store recording another codec is refused before anything is read.
    pub fn open_with(
        dir: &Path,
        program: Address,
        season_id: Option<u64>,
        segment_bytes: u64,
        codec: codec::Codec,
    ) -> Result<Findex, IngestError> {
        let st = |e: String| IngestError::Store(e);
        std::fs::create_dir_all(dir).map_err(|e| st(e.to_string()))?;
        let archive =
            Archive::open_with(&dir.join("archive"), segment_bytes, codec).map_err(|e| {
                st(match e.kind() {
                    std::io::ErrorKind::InvalidData => format!(
                        "{e}. {DAMAGED}, or move it aside: the history is then read from the chain again, as far back as the node has it"
                    ),
                    _ => e.to_string(),
                })
            })?;
        let ctx = season_id.map(|id| addr_ctx(&program, id));
        let mut index = Index::open(&dir.join("index.sqlite"), program, ctx).map_err(st)?;
        index.use_snapshot_codec(codec).map_err(st)?;
        index.mark_incomplete().map_err(st)?;
        let mut behind = index.last_seq().map_err(st)?;
        if behind > archive.last_seq() {
            // The index is ahead of the durable archive: a crash inside the
            // archive's group commit (the index commits at once, the
            // archive about once a second). Roll the index back to the
            // archive instead of rebuilding the season (wave-5 review of
            // W5-C); the source then re-delivers the lost tail.
            index.truncate_to(archive.last_seq()).map_err(st)?;
            behind = archive.last_seq();
        }
        if behind < archive.last_seq() {
            // Catch up in batches (a season's archive does not fit in memory).
            let mut batch = Vec::with_capacity(CATCH_UP_BATCH);
            archive
                .for_each_after(behind, |r| {
                    batch.push(r);
                    if batch.len() >= CATCH_UP_BATCH {
                        index.add(&batch).map_err(std::io::Error::other)?;
                        batch.clear();
                    }
                    Ok(())
                })
                .map_err(|e| st(e.to_string()))?;
            index.add(&batch).map_err(st)?;
        }
        if index.last_seq().map_err(st)? != archive.last_seq() {
            return Err(st("index did not catch up with archive".into()));
        }
        index.mark_complete().map_err(st)?;
        Ok(Findex {
            dir: dir.into(),
            archive,
            index,
            poisoned: false,
            tables_seen: Default::default(),
        })
    }

    /// Whether a failed store write requires dropping and reopening this
    /// instance before another pull or checkpoint.
    pub fn is_poisoned(&self) -> bool {
        self.poisoned
    }

    /// Makes every archived record durable (group commit, see
    /// [`archive`]); a no-op when nothing is pending.
    pub fn commit(&mut self) -> Result<(), IngestError> {
        if self.poisoned {
            return Err(IngestError::Store(
                "findex store failed; reopen required".into(),
            ));
        }
        self.archive.commit().map_err(|e| {
            self.poisoned = true;
            IngestError::Store(e.to_string())
        })
    }

    /// Resumes `src` from the archived cursor. An archive that holds
    /// records without a cursor hands the source a marker it cannot read
    /// (`RpcPoll` then refuses to pull rather than start over, G2).
    pub fn resume<S: Source>(&self, src: &mut S) {
        let c = self.archive.cursor();
        if c.is_null() && self.archive.last_seq() > 0 {
            src.restore(
                &serde_json::json!({ "cursor_missing_after_seq": self.archive.last_seq() }),
            );
        } else {
            src.restore(c);
        }
    }

    /// One pull: archive, then index. Returns the archived records.
    pub async fn ingest<S: Source>(&mut self, src: &mut S) -> Result<Vec<TxRecord>, IngestError> {
        if self.poisoned {
            return Err(IngestError::Store(
                "findex store failed; reopen required".into(),
            ));
        }
        let indexed = self.index.last_seq().map_err(IngestError::Store)?;
        if indexed != self.archive.last_seq() {
            self.index.mark_incomplete().map_err(IngestError::Store)?;
            return Err(IngestError::Store("index is behind the archive; reopen and resolve the unreadable records before continuing".into()));
        }
        let before = src.cursor();
        let got = src.pull().await.map_err(IngestError::Port)?;
        if got.is_empty() {
            return Ok(vec![]);
        }
        // verifier-alt-archive (F2): each lookup table's first use is
        // archived with a snapshot of the table (read now, before the
        // archive), so the verifier can check the record's
        // `loadedAddresses` after the table is closed. A failed read archives
        // nothing: the cursor goes back and the next pull retries.
        let wants = ingest::first_table_uses(&got, &self.tables_seen);
        let mut tables: Vec<Option<serde_json::Value>> = vec![];
        let mut taken: Vec<Address> = vec![];
        if !wants.is_empty() {
            taken = wants.iter().map(|(t, _, _)| *t).collect();
            match src.lookup_snapshots(wants).await {
                Err(e) => {
                    src.restore(&before);
                    return Err(IngestError::Port(e));
                }
                Ok(None) => {}
                Ok(Some(snaps)) => {
                    tables = vec![None; got.len()];
                    for s in snaps {
                        let i = s
                            .used_by
                            .and_then(|(sig, _)| got.iter().position(|r| r.signature == sig));
                        if let Some(i) = i {
                            let slot = tables[i].get_or_insert_with(|| serde_json::json!([]));
                            if let Some(a) = slot.as_array_mut() {
                                a.push(s.to_json());
                            }
                        }
                    }
                }
            }
        }
        // The archive first (the source a reopen catches the index up
        // from), then the index: its rows, `last_seq` and the complete mark
        // in ONE SQLite transaction (`Index::add_complete`), so a reader on
        // another connection never sees the blocked window that separate
        // incomplete / add / complete commits opened (loop-play B4-D: a
        // concurrent `/h/events` got 503 IndexBusy). This is safe without a
        // durable "incomplete" mark first: a failed or interrupted
        // transaction rolls back to the previous complete state, a prefix
        // of the archive (what a reader racing any ingest sees anyway), and
        // `add` itself persists the blocked mark on failure. A stop between
        // the archive and the index leaves the index behind the archive,
        // which open() (it marks the coverage blocked while catching up)
        // and the check at the top of ingest() see. Every store write stops
        // this ingester on failure (reopen required).
        self.archive.observe_source(src.observed().as_ref());
        let stored = self
            .archive
            .append_with_tables(&got, &tables, src.cursor(), src.ledger_seq())
            .map_err(|e| {
                self.poisoned = true;
                IngestError::Store(e.to_string())
            })?;
        self.tables_seen.extend(taken);
        let through = self.archive.last_seq();
        self.index.add_complete(&stored, through).map_err(|e| {
            self.poisoned = true;
            IngestError::Store(e)
        })?;
        Ok(stored)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use fclient::log;
    use fclient::ports::PortResult;

    fn rpc(program: &Address) -> ObservedSource {
        ObservedSource {
            source: "rpc_poll".into(),
            program_configured: Some(program.to_string()),
            commitment_requested: Some("finalized".into()),
        }
    }

    /// (an RPC URL may carry a key, in any part of it)
    #[test]
    fn a_source_says_its_program_and_commitment_and_never_its_url() {
        let program = Address::new_from_array([7; 32]);
        let url = "https://user:in-user@in-host.example/in-path/?api-key=in-query";
        let poll = RpcPoll::new(url, program).observed().unwrap();
        assert_eq!(poll, rpc(&program));
        let rich = Enriched::new(RpcPoll::new(url, program), url, program)
            .observed()
            .unwrap();
        assert_eq!(rich.source, "rpc_poll+enriched");
        for o in [poll, rich] {
            let said = format!("{o:?}");
            for part in ["in-user", "in-host", "in-path", "in-query", "https"] {
                assert!(!said.contains(part), "{part} in {said}");
            }
        }
    }

    /// One transaction a pull; says of itself what the test puts in `says`.
    struct OneByOne {
        after: u64,
        says: Option<ObservedSource>,
    }
    impl Source for OneByOne {
        async fn pull(&mut self) -> PortResult<Vec<TxRecord>> {
            self.after += 1;
            Ok(vec![archive::tests::rec(self.after)])
        }
        fn cursor(&self) -> serde_json::Value {
            serde_json::json!({ "after": self.after })
        }
        fn restore(&mut self, v: &serde_json::Value) {
            self.after = v["after"].as_u64().unwrap_or(0);
        }
        fn observed(&self) -> Option<ObservedSource> {
            self.says.clone()
        }
    }

    #[test]
    fn a_damaged_archive_says_where_it_is_and_what_to_do() {
        let d = std::env::temp_dir().join(format!("findex-damaged-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        let open = || Findex::open(&d, Address::new_from_array([7; 32]), None, 1 << 20);
        drop(open().unwrap());
        std::fs::write(d.join("archive/manifest.json"), b"{").unwrap();
        let Err(IngestError::Store(e)) = open() else {
            panic!("a damaged archive was opened");
        };
        let place = d.join("archive").display().to_string();
        assert!(e.contains(&place), "{e}");
        assert!(e.contains(DAMAGED), "{e}");
        // Moved aside, as it says: a new one.
        std::fs::rename(d.join("archive"), d.join("aside")).unwrap();
        assert_eq!(open().unwrap().archive.last_seq(), 0);
        let _ = std::fs::remove_dir_all(&d);
    }

    #[tokio::test]
    async fn an_ingest_notes_its_source_with_the_records_it_stored() {
        let d = std::env::temp_dir().join(format!("findex-observed-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        let program = Address::new_from_array([7; 32]);
        let open = || Findex::open(&d, program, None, 1 << 20).unwrap();
        let mut f = open();
        let mut src = OneByOne {
            after: 0,
            says: None,
        };
        f.ingest(&mut src).await.unwrap();
        src.says = Some(rpc(&program));
        f.ingest(&mut src).await.unwrap();
        f.ingest(&mut src).await.unwrap();
        drop(f);
        let f = open();
        assert_eq!(f.archive.last_seq(), 3);
        assert_eq!(f.archive.observed_for(1), None, "never filled in later");
        assert_eq!(f.archive.observed_for(2), Some(&rpc(&program)));
        assert_eq!(f.archive.observed_for(3), Some(&rpc(&program)));
        assert_eq!(f.archive.manifest.observed.len(), 1);
        drop(f);
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn splits_ps2_records_out_of_logs_with_the_abi_lengths() {
        let r = log::Record {
            ver: 1,
            kind: fclient::abi::kind::ANCHOR,
            bell: 7,
            key_payload: (0..61u8)
                .map(|i| i.wrapping_mul(7).wrapping_add(100))
                .collect(),
            links: vec![],
        };
        let tx = TxRecord {
            seq: 1,
            slot: 2,
            signature: Default::default(),
            block_time: 0,
            tx: vec![],
            logs: log::in_frame(
                &Address::new_from_array([3; 32]),
                ["Program log: hi".into(), log::log_line(&r.encode())],
            ),
            err: None,
            code: None,
            units: 0,
            fee: 0,
            post: vec![],
            loaded: Default::default(),
        };
        assert_eq!(
            records(&tx, &Address::new_from_array([3; 32])).unwrap(),
            vec![r]
        );
        // Another program's frame: no record.
        assert!(records(&tx, &Address::new_from_array([4; 32]))
            .unwrap()
            .is_empty());
        assert_eq!(
            frontier_abi::log::Kind::ANCHOR.spec().body_len(),
            6 + 61,
            "ANCHOR: 5-B key, 56-B payload"
        );
    }
}
