//! The keeper's chain port against a public cluster (devnet-readiness B2,
//! runbook G2): `keeper.toml` `feed = "rpc"`.
//!
//! Every [`ChainPort`] call but the feed goes to the wrapped [`RpcPort`].
//! The feed — `frontier_feed` exists only on `frontier-localnet` — comes
//! from [`findex::RpcPoll`], the herald's `--source rpc` poller
//! (`getSignaturesForAddress` + `getTransaction` at `finalized`, with its
//! continuity, origin and witness checks). Its records are numbered in the
//! order they are handed back (1, 2, …) into an in-memory log the keeper
//! reads by cursor exactly as it reads a localnet ledger; a restarted
//! keeper re-reads from cursor 0 (as on localnet). Without a feed store the
//! poller then rebuilds the log from the cluster's history (one
//! `getTransaction` per program transaction: ≈ 110 min for world 3's 4,139).
//!
//! **Feed store (keeper-feed-persist).** With a store ([`Polled::with_store`],
//! `keeper.toml` `feed_store`, by default the directory `<journal>.feed`
//! beside the journal) every polled batch is appended, before any reader
//! sees it, to a [`findex::Archive`] (the herald's crash-safe append-only
//! archive) together with the poller's cursor, so the log and the cursor
//! always move together. A restarted keeper loads the stored log into
//! memory and restores the cursor: its readers still fold the whole
//! history from cursor 0 (the SAME records with the SAME numbers as before
//! the restart, so every derived state is rebuilt exactly as today), but
//! from disk; only the new tail is fetched from the cluster. No restored
//! record is served until the node was asked whether its history goes on
//! from there: the poller's continuity check (findex G2: the node's
//! history must still reach the stored last signature with nothing in
//! between), so a stored tip the node does not hold (pruned, another
//! cluster, a forged or damaged store) is a detected gap. Then — and when
//! the store is damaged or does not check (program, numbering, cursor ↔
//! last record) — the store is moved aside to `<dir>.discarded-<unix ms>`
//! (never deleted) and the keeper does today's full read into a fresh
//! store. A missing store is a first start: today's full read. A store that
//! only cannot be opened now (a full disk, another owner, a second name) is
//! kept and the start fails: that read takes hours, and a node that has
//! dropped old transactions cannot give them again. The check is one listing
//! ([`RpcPoll::check`]); the tail is fetched once a reader has come to the
//! end of what was stored (keeper-marches: before that the keeper reveals
//! the marches the last one left open, `Keeper::left_open`).
//!
//! **A full read in chunks (keeper-firstread-chunk).** One poll fetches at
//! most `feed_pull_max` transactions (default 500; findex
//! `RpcPoll::max_batch`, the herald's `--pull-max`), oldest first; the rest
//! stay listed for the next polls. Each chunk is appended to the store
//! (with the cursor after it, [`PIECE`] by [`PIECE`] as they come) before it
//! is served, so a keeper killed mid-read restarts from its last stored
//! piece (`Restored`, the checked tail read) instead of from 0. Before this
//! a first read was ONE poll of the whole history and nothing was stored
//! until it returned (world 3: ≈ 10 h for 20,970 transactions, all lost on a
//! restart). The records, their numbers and the final cursor are the same as
//! one unchunked poll's.
//! While chunks remain the feed answers `Unavailable` at the head (never an
//! empty page, so game writes stay held), the tick ends there, and the next
//! tick fetches the next chunk: in between every tick runs what it runs
//! before the feed (outcome polls, payer care, seed caches), so those no
//! longer wait for the whole read. The anchors do (keeper-pace): each opens
//! a reveal window, and the marches to reveal are known only from the feed.
//! A progress line is logged at most once per [`PROGRESS_LOG_EVERY`].
//!
//! **Rate limits.** A poll happens only when the keeper reads at the head
//! of the log, at most once per `feed_poll_ms`; a failed poll waits a
//! doubling backoff (up to `feed_max_backoff_ms`) during which the feed
//! answers `Unavailable` (never an empty page: an empty page means "caught
//! up", and a keeper that is caught up may write). Every JSON-RPC call of
//! the keeper (feed, reads, sends) goes through one [`Pacer`]
//! (`rpc_min_gap_ms`), which also backs a method off on HTTP 429 and
//! every method on 503. The feed's own methods ([`FEED_METHODS`]) are also
//! spaced `rpc_feed_gap_ms` per method (default 1,050 ms on `https://`):
//! the public devnet RPC allows ≈ 10 calls of one method per 10 s, and the
//! 400 ms gap alone read ≈ 0.58 tx/s (a 429 + `Retry-After: 10` every
//! ≈ 17 s) where 1,050 ms reads ≈ 0.95 tx/s with none.
//!
//! **Shared archive (keeper-herald-share, `feed_shared_archive`, OFF by
//! default).** The herald on the same host polls the same program on the
//! same node from the same IP, and the node's per-method budget
//! (≈ 10 `getTransaction` per 10 s per IP) is one budget for both
//! (reports/rpc-load-audit.md: the herald starved this feed for hours).
//! With `feed_shared_archive` naming the herald's findex archive, the
//! poller still lists every signature itself (with all the checks above)
//! and takes each listed transaction from that archive when it holds it
//! and it checks (`findex::shared`: canonical signed bytes whose every
//! signature verifies, the program named, slot / failed / block time as
//! the node lists them; about one in `feed_shared_check_every` also
//! fetched from the node and compared field by field); otherwise it asks
//! the node as before. A failed check turns sharing off for the process.
//! The records, their order and the store are the same as an unshared
//! read's; what is trusted from the archive without a check is a
//! record's metadata (logs, error text, units, fee, v0 lookup addresses)
//! on records that were not sampled.
//!
//! **Limits (documented, not hidden).** The log is in memory (one program's
//! history; a long season holds every transaction); finalized commitment
//! lags `confirmed` by ~13 s on devnet; within one slot the order is the
//! node's `getSignaturesForAddress` order reversed. A poll that leaves
//! listed signatures not yet retrievable ([`RpcPoll::held_back`]) does not
//! count as caught up either.

use std::io;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use fclient::ports::{
    Account, ChainPort, ClockSysvar, Cursor, PortError, PortResult, Signature, SimResult, Status,
    TxRecord,
};
use fclient::rpc::{Pacer, RpcClient, RpcPort};
use findex::{Archive, RpcPoll, Source};
use serde_json::{json, Value};
use solana_address::Address;
use solana_hash::Hash;
use tokio::time::Instant;

use crate::config::{FeedSource, KeeperConfig};

/// Records one feed read hands back (as `frontier_feed`'s page).
pub const PAGE: usize = 1_000;

/// When the feed polls and how it backs off.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct FeedPacing {
    pub poll: Duration,
    pub max_backoff: Duration,
}

/// The version of the keeper's own wrapper around the poller's cursor in
/// the feed store (`{"keeper_feed", "program", "poll"}`).
pub const STORE_VERSION: u64 = 1;

/// The persisted feed log ([`Polled::with_store`]; module note).
pub struct FeedStore {
    dir: PathBuf,
    program: Address,
    archive: Archive,
    /// A write failed and the archive was not opened again from disk yet
    /// ([`Polled::mend_store`]).
    stale: bool,
}

/// What [`Polled::with_store`] found.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum StoreOpened {
    /// No stored record: a first start (today's full read).
    Empty,
    /// This many records restored; served after the first poll checks
    /// the stored tip against the node.
    Restored(usize),
    /// The store did not check and was moved aside to `.1`; a full read.
    Discarded(String, PathBuf),
}

/// What is stored does not check, and will not the next time (the kind the
/// archive gives its own damage).
fn unusable(why: String) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, why)
}

impl FeedStore {
    fn open(dir: &Path, program: Address) -> io::Result<FeedStore> {
        let archive = Archive::open(dir, findex::archive::SEGMENT_BYTES)
            .map_err(|e| io::Error::new(e.kind(), format!("cannot open: {e}")))?;
        Ok(FeedStore {
            dir: dir.to_path_buf(),
            program,
            archive,
            stale: false,
        })
    }

    /// Reopens the archive from disk after a failed write (its in-memory
    /// manifest may be ahead of the durable one).
    fn reopen(&mut self) -> Result<(), String> {
        match Archive::open(&self.dir, findex::archive::SEGMENT_BYTES) {
            Ok(a) => {
                self.archive = a;
                self.stale = false;
                Ok(())
            }
            Err(e) => {
                self.stale = true;
                Err(format!("reopening the store failed ({e})"))
            }
        }
    }

    /// Moves the store aside (never deleted) and opens a fresh one.
    fn discard(dir: &Path, program: Address) -> Result<(FeedStore, PathBuf), String> {
        let ms = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        let mut aside = dir.as_os_str().to_owned();
        aside.push(format!(".discarded-{ms}"));
        let aside = PathBuf::from(aside);
        if dir.exists() {
            std::fs::rename(dir, &aside)
                .map_err(|e| format!("feed store: cannot move {} aside: {e}", dir.display()))?;
        }
        let fresh = FeedStore::open(dir, program).map_err(|e| e.to_string())?;
        Ok((fresh, aside))
    }

    fn wrap(&self, poll: &RpcPoll) -> Value {
        json!({
            "keeper_feed": STORE_VERSION,
            "program": self.program.to_string(),
            "poll": poll.cursor(),
        })
    }

    /// The stored records and the poller cursor, checked: this program,
    /// numbered 1..N, and the cursor's last signature is the last record's.
    fn load(&self) -> io::Result<(Vec<TxRecord>, Value)> {
        let c = self.archive.cursor();
        if c.get("keeper_feed").and_then(|x| x.as_u64()) != Some(STORE_VERSION) {
            return Err(unusable(format!(
                "not a keeper feed store (v{STORE_VERSION}) cursor"
            )));
        }
        let prog = self.program.to_string();
        if c.get("program").and_then(|x| x.as_str()) != Some(prog.as_str()) {
            return Err(unusable(format!(
                "the store is of program {}, keeper.toml names {prog}",
                c.get("program").unwrap_or(&Value::Null)
            )));
        }
        let poll = self.poll_cursor();
        if poll.get("rpc_refused").is_some() {
            return Err(unusable("the stored poller cursor is a refused one".into()));
        }
        let recs = self.archive.read_after(0)?;
        for (i, r) in recs.iter().enumerate() {
            if r.seq != i as u64 + 1 {
                return Err(unusable(format!("record {} carries seq {}", i + 1, r.seq)));
            }
        }
        if recs.len() as u64 != self.archive.last_seq() {
            return Err(unusable(format!(
                "{} records read back, the manifest names {}",
                recs.len(),
                self.archive.last_seq()
            )));
        }
        let last = poll.get("rpc_last").and_then(|x| x.as_str());
        let rec_last = recs.last().map(|r| r.signature.to_string());
        if last != rec_last.as_deref() {
            return Err(unusable(format!(
                "the stored cursor ends at {last:?}, the last stored record is {rec_last:?}"
            )));
        }
        Ok((recs, poll))
    }

    /// The poller's cursor stored with the last batch.
    fn poll_cursor(&self) -> Value {
        let c = self.archive.cursor();
        c.get("poll").cloned().unwrap_or(Value::Null)
    }
}

/// One line for the keeper's log.
pub fn describe(o: &StoreOpened) -> String {
    match o {
        StoreOpened::Empty => "empty (first start: the whole history is read)".into(),
        StoreOpened::Restored(n) => format!(
            "{n} records restored; only the new tail is read (served once the first poll checks the stored tip)"
        ),
        StoreOpened::Discarded(why, aside) => format!(
            "did not check ({why}); moved aside to {}, the whole history is read",
            aside.display()
        ),
    }
}

/// keeper-marches: so many transactions of a chunk are stored together. On a
/// public node each takes a second. A keeper that died before a chunk was
/// complete read it all again: one that died every six minutes never got
/// through the history of a stop, and one that died in the middle of a turn
/// read a minute or two again while its reveal windows ran.
pub const PIECE: usize = 25;

/// The polled log behind [`ClusterPort::feed`].
pub struct Polled {
    pub poll: RpcPoll,
    pacing: FeedPacing,
    log: Vec<TxRecord>,
    next: Option<Instant>,
    backoff: Duration,
    last_err: Option<String>,
    held_back: usize,
    store: Option<FeedStore>,
    /// A restored log not yet checked against the node (the first poll
    /// after a restart): nothing of it is served.
    unproven: bool,
    /// How many records were restored.
    kept: usize,
    /// The last poll stopped at `RpcPoll::max_batch` with more listed
    /// (a read in chunks: keeper-firstread-chunk).
    chunked: bool,
    /// When the last chunk progress line was written.
    progress_at: Option<Instant>,
}

/// In the error of a poll that has read only a part of a long history: the
/// next one goes on, nothing is wrong.
pub const IN_CHUNKS: &str = "reading the history in chunks";
/// At most one chunk progress line per this long.
pub const PROGRESS_LOG_EVERY: Duration = Duration::from_secs(60);

impl Polled {
    pub fn new(mut poll: RpcPoll, pacing: FeedPacing) -> Polled {
        poll.piece = PIECE;
        Polled {
            poll,
            pacing,
            log: vec![],
            next: None,
            backoff: Duration::ZERO,
            last_err: None,
            held_back: 0,
            store: None,
            unproven: false,
            kept: 0,
            chunked: false,
            progress_at: None,
        }
    }

    /// Persists the log in `dir` (module note: feed store) and restores
    /// what it holds. A store that is damaged or does not check is moved
    /// aside and a fresh one opened (a full read); `Err` when a store cannot
    /// be opened now, for a reason that says nothing against its records.
    pub fn with_store(
        mut self,
        dir: &Path,
        program: Address,
    ) -> Result<(Polled, StoreOpened), String> {
        let found = FeedStore::open(dir, program).and_then(|st| {
            let loaded = match st.archive.last_seq() {
                0 => None,
                _ => Some(st.load()?),
            };
            Ok((st, loaded))
        });
        let opened = match found {
            Ok((st, None)) => {
                self.store = Some(st);
                StoreOpened::Empty
            }
            Ok((st, Some((recs, cursor)))) => {
                self.poll.restore(&cursor);
                let n = recs.len();
                self.log = recs;
                self.kept = n;
                self.unproven = true;
                self.store = Some(st);
                StoreOpened::Restored(n)
            }
            Err(e) if e.kind() == io::ErrorKind::InvalidData => {
                let (st, aside) = FeedStore::discard(dir, program)?;
                self.store = Some(st);
                StoreOpened::Discarded(e.to_string(), aside)
            }
            Err(e) => return Err(format!("{e} (the store is kept as it is)")),
        };
        Ok((self, opened))
    }

    /// Whether the restored log still waits for its first checked poll.
    pub fn unproven(&self) -> bool {
        self.unproven
    }

    /// The last record an earlier process has stored ([`ChainPort::feed_kept`]).
    pub fn kept(&self) -> Cursor {
        Cursor(self.kept as u64)
    }

    /// Records held (the log's last seq).
    pub fn len(&self) -> usize {
        self.log.len()
    }

    pub fn is_empty(&self) -> bool {
        self.log.is_empty()
    }

    /// The current backoff (zero after a good poll).
    pub fn backoff(&self) -> Duration {
        self.backoff
    }

    fn page(&self, a: usize) -> Vec<TxRecord> {
        self.log[a..(a + PAGE).min(self.log.len())].to_vec()
    }

    fn at_head(&self) -> PortResult<Vec<TxRecord>> {
        if let Some(e) = &self.last_err {
            return Err(PortError::Unavailable(format!(
                "cluster feed backing off {} ms after: {e}",
                self.backoff.as_millis()
            )));
        }
        if self.held_back > 0 && self.chunked {
            return Err(PortError::Unavailable(format!(
                "cluster feed: {IN_CHUNKS} of {}: {} records read, {} listed still to fetch",
                self.poll.max_batch,
                self.log.len(),
                self.held_back
            )));
        }
        if self.held_back > 0 {
            return Err(PortError::Unavailable(format!(
                "cluster feed: {} listed signatures not retrievable yet",
                self.held_back
            )));
        }
        Ok(vec![])
    }

    /// Records with `seq > after` (at most [`PAGE`]); polls the cluster
    /// when `after` is the head of the log and the pacing allows.
    pub async fn read(&mut self, after: Cursor) -> PortResult<Vec<TxRecord>> {
        let a = usize::try_from(after.0).unwrap_or(usize::MAX);
        if a > self.log.len() {
            return Err(PortError::Unavailable(format!(
                "cluster feed: cursor {a} is past the polled log ({} records)",
                self.log.len()
            )));
        }
        if a < self.log.len() && !self.unproven {
            return Ok(self.page(a));
        }
        let now = Instant::now();
        if self.next.is_some_and(|n| now < n) {
            if self.unproven {
                return Err(PortError::Unavailable(format!(
                    "cluster feed: {} restored records wait for a poll that checks them against the node (backing off {} ms)",
                    self.log.len(),
                    self.backoff.as_millis()
                )));
            }
            return self.at_head();
        }
        if self.unproven {
            self.prove().await?;
            if a < self.log.len() {
                return Ok(self.page(a));
            }
        }
        let mut got = 0;
        let pulled = match self.mend_store() {
            Err(why) => Err(PortError::Unavailable(format!(
                "cluster feed: the feed store is not writable: {why}"
            ))),
            Ok(()) => {
                let before = self.store.as_ref().map(|_| self.poll.cursor());
                match self.poll.pull().await {
                    Ok(recs) => {
                        got = recs.len();
                        self.keep(recs, before)
                    }
                    Err(e) => Err(e),
                }
            }
        };
        match pulled {
            Ok(()) => {
                self.backoff = Duration::ZERO;
                self.last_err = None;
                let had = self.log.len();
                let rest = self.pull_rest().await;
                got += self.log.len() - had;
                self.held_back = self.poll.held_back();
                self.chunked = self.held_back > 0 && got >= self.poll.max_batch;
                self.next = Some(Instant::now() + self.pacing.poll);
                // (what was stored before a failure is served all the same)
                if let Err(e) = rest {
                    self.back_off(&e);
                }
                self.note_progress();
                if a < self.log.len() {
                    Ok(self.page(a))
                } else {
                    self.at_head()
                }
            }
            Err(e) => {
                self.back_off(&e);
                Err(e)
            }
        }
    }

    /// Checks the restored log against the node: from then on it is served.
    async fn prove(&mut self) -> PortResult<()> {
        match self.poll.check().await {
            Ok(_) => {
                self.unproven = false;
                self.backoff = Duration::ZERO;
                self.last_err = None;
                Ok(())
            }
            Err(PortError::Unavailable(m)) if m.starts_with("history gap") => {
                // The stored tip is not on the node's history (or not
                // without a gap): nothing of it was served; start over.
                let n = self.log.len();
                let aside = self.discard_store()?;
                Err(PortError::Unavailable(format!(
                    "cluster feed: the {n} restored records do not continue on the node ({m}); store moved aside to {}, re-reading the whole history",
                    aside.display()
                )))
            }
            Err(e) => {
                self.back_off(&e);
                Err(e)
            }
        }
    }

    /// The rest of the chunk whose first piece was just stored: each piece is
    /// stored before the next is fetched.
    async fn pull_rest(&mut self) -> PortResult<()> {
        loop {
            let before = self.store.as_ref().map(|_| self.poll.cursor());
            let recs = self.poll.pull_rest().await?;
            if recs.is_empty() {
                return Ok(());
            }
            self.keep(recs, before)?;
        }
    }

    /// A poll failed: the next one waits, after each failure twice as long.
    fn back_off(&mut self, e: &PortError) {
        self.backoff = (self.backoff * 2)
            .max(self.pacing.poll)
            .min(self.pacing.max_backoff);
        self.next = Some(Instant::now() + self.backoff);
        self.last_err = Some(e.to_string());
    }

    /// One stderr line per [`PROGRESS_LOG_EVERY`] while the history is read
    /// in chunks, and one when the chunked read ends (D-keeper-tick-eta-4:
    /// the log showed no progress during a first read).
    fn note_progress(&mut self) {
        let now = Instant::now();
        if self.chunked {
            if self
                .progress_at
                .is_none_or(|t| now.duration_since(t) >= PROGRESS_LOG_EVERY)
            {
                self.progress_at = Some(now);
                eprintln!(
                    "frontier-keeper: feed: reading the history in chunks of {}: {} records read{}, {} listed still to fetch{}",
                    self.poll.max_batch,
                    self.log.len(),
                    if self.store.is_some() { " and stored" } else { "" },
                    self.held_back,
                    self.shared_note()
                );
            }
        } else if self.progress_at.take().is_some() {
            eprintln!(
                "frontier-keeper: feed: chunked read done: {} records read{}",
                self.log.len(),
                self.shared_note()
            );
        }
    }

    /// `; shared archive: …` for the progress lines (empty without one).
    fn shared_note(&self) -> String {
        match &self.poll.shared {
            None => String::new(),
            Some(sh) => {
                let st = sh.stats();
                format!(
                    "; shared archive: {} taken without getTransaction, {} sampled, {} not held{}",
                    st["used"],
                    st["sampled"],
                    st["missed"],
                    match sh.disabled() {
                        Some(w) => format!(", OFF: {w}"),
                        None => String::new(),
                    }
                )
            }
        }
    }

    /// After a store write that failed: opens the archive again from disk,
    /// and the log goes on from what that holds. Nearly always it is the
    /// state before the batch, which is then pulled again. But a write that
    /// failed at its very end (the manifest in place, the sync of the
    /// directory not confirmed) has stored the batch. Pulled again it was
    /// stored twice, and no later record had the number the log expects: the
    /// feed stood still until a restart, which then served it twice.
    fn mend_store(&mut self) -> Result<(), String> {
        let Some(st) = self.store.as_mut().filter(|s| s.stale) else {
            return Ok(());
        };
        st.reopen()?;
        let kept = match st.archive.read_after(self.log.len() as u64) {
            Ok(kept) => kept,
            Err(e) => {
                st.stale = true;
                return Err(format!("reading the store back failed ({e})"));
            }
        };
        if !kept.is_empty() {
            self.poll.restore(&st.poll_cursor());
            self.log.extend(kept);
        }
        Ok(())
    }

    /// Appends a pulled batch: first to the store (with the poller's new
    /// cursor, durable on return), then to the log. A store write that
    /// fails puts the poller back on `before` (the stored cursor), so the
    /// batch is pulled again and nothing is served that is not stored
    /// (one stored all the same: [`Self::mend_store`]).
    fn keep(&mut self, recs: Vec<TxRecord>, before: Option<Value>) -> PortResult<()> {
        let recs = match self.store.as_mut() {
            None => recs,
            Some(_) if recs.is_empty() => recs,
            Some(st) => {
                let cursor = st.wrap(&self.poll);
                match st.archive.append(&recs, cursor) {
                    Ok(stored) => stored,
                    Err(e) => {
                        // The archive may have advanced in memory (frames
                        // written, the manifest not): never append behind it.
                        st.stale = true;
                        if let Some(b) = &before {
                            self.poll.restore(b);
                        }
                        let had = self.log.len();
                        let again = match self.mend_store() {
                            Ok(()) if self.log.len() > had => "but the batch is stored".into(),
                            Ok(()) => "the batch is pulled again".into(),
                            Err(r) => format!("{r}; retried before the next poll"),
                        };
                        return Err(PortError::Unavailable(format!(
                            "cluster feed: the feed store could not be written ({e}); {again}"
                        )));
                    }
                }
            }
        };
        for mut r in recs {
            let seq = self.log.len() as u64 + 1;
            if self.store.is_some() && r.seq != seq {
                return Err(PortError::Unavailable(format!(
                    "cluster feed: the store numbered a record {} where the log expects {seq}",
                    r.seq
                )));
            }
            r.seq = seq;
            self.log.push(r);
        }
        Ok(())
    }

    /// Moves the store aside, empties the log and resets the poller to a
    /// first pull (its origin and witness kept): today's full read.
    /// A store that cannot be moved aside stays as it is (still
    /// unproven: nothing served; the next poll tries again after a back-off).
    fn discard_store(&mut self) -> PortResult<PathBuf> {
        let Some((dir, program)) = self.store.as_ref().map(|s| (s.dir.clone(), s.program)) else {
            return Err(PortError::Unavailable("cluster feed: no feed store".into()));
        };
        let (st, aside) = match FeedStore::discard(&dir, program) {
            Ok(x) => x,
            Err(e) => {
                self.backoff = (self.backoff * 2)
                    .max(self.pacing.poll)
                    .min(self.pacing.max_backoff);
                self.next = Some(Instant::now() + self.backoff);
                self.last_err = Some(e.clone());
                return Err(PortError::Unavailable(e));
            }
        };
        self.store = Some(st);
        self.log.clear();
        self.poll.restore(&Value::Null);
        self.unproven = false;
        self.kept = 0;
        self.next = None;
        self.backoff = Duration::ZERO;
        self.last_err = None;
        self.held_back = 0;
        self.chunked = false;
        Ok(aside)
    }
}

/// [`RpcPort`] with its feed from [`Polled`] (`feed = "rpc"`) or from the
/// port itself (`feed = "localnet"`).
pub struct ClusterPort {
    pub port: RpcPort,
    pub feed: Option<tokio::sync::Mutex<Polled>>,
}

/// The longest penalty a 429/503 imposes on the keeper's RPC calls.
pub const MAX_PENALTY: Duration = Duration::from_secs(30);

/// The feed's methods that get `rpc_feed_gap_ms` (keeper-firstread-chunk).
pub const FEED_METHODS: [&str; 2] = ["getTransaction", "getSignaturesForAddress"];

/// The one pacer of `cfg`'s RPC calls (`None`: unpaced): `rpc_min_gap_ms`
/// between any two calls, `rpc_feed_gap_ms` between two calls of one of
/// [`FEED_METHODS`], and after a 429 what the node leaves this keeper (the
/// herald and other worlds read through the same address, [`Pacer::learning`]).
pub fn pacer(cfg: &KeeperConfig) -> Option<Arc<Pacer>> {
    pacer_of(cfg.rpc_min_gap(), cfg.rpc_feed_gap())
}

fn pacer_of(gap: Duration, feed_gap: Duration) -> Option<Arc<Pacer>> {
    let gaps: Vec<(&str, Duration)> = FEED_METHODS.iter().map(|m| (*m, feed_gap)).collect();
    (!gap.is_zero() || !feed_gap.is_zero()).then(|| Pacer::learning(gap, MAX_PENALTY, &gaps))
}

fn client(url: &str, p: &Option<Arc<Pacer>>) -> RpcClient {
    let c = RpcClient::new(url);
    match p {
        Some(p) => c.with_pacer(p.clone()),
        None => c,
    }
}

/// The keeper's RPC endpoints (v1-rpc-fallback): `rpc[0]` on the keeper's
/// pacer ([`pacer`]) with the optional `rpc_header_file` header, then, with
/// `feed = "rpc"`, every further `rpc` URL as a fallback on a pacer of its
/// own (same gaps: its own per-IP limit). `feed = "localnet"` uses `rpc[0]`
/// alone, as before (a second `frontier-localnet` is another ledger: its
/// `frontier_feed` cannot stand in for the first's).
#[derive(Clone)]
pub struct Endpoints {
    pub primary: String,
    pub pacer: Option<Arc<Pacer>>,
    pub header: Option<fclient::https::RpcHeader>,
    pub fallbacks: Vec<(String, Option<Arc<Pacer>>)>,
    /// The cluster guard every client carries (G-15, `fclient::cluster`;
    /// `None`: no URL is asked its genesis hash).
    pub gate: Option<Arc<fclient::cluster::GenesisGate>>,
}

impl Endpoints {
    /// `rpc` alone on `pacer`: the keeper before the URL list.
    pub fn single(rpc: &str, pacer: &Option<Arc<Pacer>>) -> Endpoints {
        Endpoints {
            primary: rpc.to_string(),
            pacer: pacer.clone(),
            header: None,
            fallbacks: Vec::new(),
            gate: None,
        }
    }

    /// `cfg`'s endpoints on `pacer` (the primary's) with `header` (read by
    /// the caller from `rpc_header_file`); no I/O here.
    pub fn from_config(
        cfg: &KeeperConfig,
        pacer: &Option<Arc<Pacer>>,
        header: Option<fclient::https::RpcHeader>,
    ) -> Result<Endpoints, String> {
        let primary = cfg.rpc.first().ok_or("`rpc` is empty")?;
        let mut e = Endpoints::single(primary, pacer);
        e.header = header;
        e.gate = Some(Arc::new(cfg.genesis_gate()?));
        if cfg.feed == FeedSource::Rpc {
            e.fallbacks = cfg.rpc[1..]
                .iter()
                .map(|u| (u.clone(), pacer_of(cfg.rpc_min_gap(), cfg.rpc_feed_gap())))
                .collect();
        }
        Ok(e)
    }

    /// One client over every endpoint (each call its own failover state;
    /// the pacers are shared by every client of the same URL).
    pub fn client(&self) -> RpcClient {
        let mut c = client(&self.primary, &self.pacer);
        if let Some(h) = &self.header {
            c = c.with_header(h.clone());
        }
        for (u, p) in &self.fallbacks {
            c = c.with_fallback(u.clone(), p.clone());
        }
        self.gated(c)
    }

    /// `c` behind this keeper's cluster guard (also the feed witness: it
    /// is another endpoint of the same chain).
    fn gated(&self, c: RpcClient) -> RpcClient {
        match &self.gate {
            Some(g) => c.with_genesis_gate(g.clone()),
            None => c,
        }
    }

    /// The start-of-process cluster check (G-15): `Err` when a `rpc` URL
    /// or the `feed_witness` answers another chain's genesis hash (the
    /// keeper must not start); else the lines to log (a URL that did not
    /// answer is asked again before its first use). One `getGenesisHash`
    /// per asked URL; none without a gate or for loopback URLs without an
    /// `expected_genesis_hash`.
    pub async fn check_cluster(&self, cfg: &KeeperConfig) -> Result<Vec<String>, String> {
        let mut lines = self.client().check_genesis_at_start().await?;
        if let (FeedSource::Rpc, Some(w)) = (cfg.feed, &cfg.feed_witness) {
            let wp = pacer_of(cfg.rpc_min_gap(), cfg.rpc_feed_gap());
            let more = self
                .gated(client(w, &wp))
                .check_genesis_at_start()
                .await
                .map_err(|e| format!("`feed_witness`: {e}"))?;
            lines.extend(more.into_iter().map(|l| format!("`feed_witness` {l}")));
        }
        Ok(lines)
    }

    /// Every URL as logs may show it, `a, fallback b, …`.
    pub fn describe(&self) -> String {
        let mut s = fclient::https::redact(&self.primary);
        for (u, _) in &self.fallbacks {
            s.push_str(", fallback ");
            s.push_str(&fclient::https::redact(u));
        }
        s
    }
}

/// A read port of `rpc` on `pacer` (the `/v1/reveal` gate: clock and
/// accounts only, no feed).
pub fn read_port(cfg: &KeeperConfig, rpc: &str, pacer: &Option<Arc<Pacer>>) -> RpcPort {
    read_port_of(cfg, &Endpoints::single(rpc, pacer))
}

/// [`read_port`] over every endpoint of `ep`.
pub fn read_port_of(cfg: &KeeperConfig, ep: &Endpoints) -> RpcPort {
    let rpc = ep.primary.as_str();
    let mut port = match cfg.feed {
        FeedSource::Localnet => RpcPort::localnet(rpc, cfg.program),
        FeedSource::Rpc => RpcPort::new(rpc, cfg.program),
    };
    port.rpc = ep.client();
    port
}

impl ClusterPort {
    /// The port `keeper.toml` asks for, every client of `rpc` on `pacer`
    /// ([`pacer`]; no I/O here).
    pub fn from_config(
        cfg: &KeeperConfig,
        rpc: &str,
        pacer: &Option<Arc<Pacer>>,
    ) -> Result<ClusterPort, String> {
        ClusterPort::from_endpoints(cfg, &Endpoints::single(rpc, pacer))
    }

    /// [`ClusterPort::from_config`] over every endpoint of `ep`
    /// (v1-rpc-fallback; the feed witness keeps its own single client).
    pub fn from_endpoints(cfg: &KeeperConfig, ep: &Endpoints) -> Result<ClusterPort, String> {
        let gap = cfg.rpc_min_gap();
        let rpc = ep.primary.as_str();
        match cfg.feed {
            FeedSource::Localnet => {
                let mut port = RpcPort::localnet(rpc, cfg.program);
                port.rpc = ep.client();
                Ok(ClusterPort { port, feed: None })
            }
            FeedSource::Rpc => {
                let mut port = RpcPort::new(rpc, cfg.program);
                port.rpc = ep.client();
                let mut poll = RpcPoll::new(rpc, cfg.program);
                if cfg.feed_pull_max > 0 {
                    poll = poll.with_max_batch(cfg.feed_pull_max);
                }
                poll.rpc = ep.client();
                if let Some(o) = &cfg.feed_origin {
                    poll = poll.with_origin(
                        o.parse::<Signature>()
                            .map_err(|_| "`feed_origin`: not a signature".to_string())?,
                    );
                }
                if let Some(w) = &cfg.feed_witness {
                    // Another endpoint: its own pacer (its own limit).
                    let wp = pacer_of(gap, cfg.rpc_feed_gap());
                    poll.witness = Some(ep.gated(client(w, &wp)));
                }
                if let Some(d) = &cfg.feed_shared_archive {
                    // keeper-herald-share (module note): off unless set.
                    poll = poll.with_shared(d, cfg.feed_shared_check_every);
                }
                let pacing = FeedPacing {
                    poll: Duration::from_millis(cfg.feed_poll_ms),
                    max_backoff: Duration::from_millis(cfg.feed_max_backoff_ms),
                };
                Ok(ClusterPort::polled(port, poll, pacing))
            }
        }
    }

    /// Persists the polled feed in `dir` ([`Polled::with_store`]); a
    /// `feed = "localnet"` port has nothing to persist (`Empty`).
    pub fn persist_feed(&mut self, dir: &Path, program: Address) -> Result<StoreOpened, String> {
        let Some(m) = self.feed.take() else {
            return Ok(StoreOpened::Empty);
        };
        let (p, opened) = m.into_inner().with_store(dir, program)?;
        self.feed = Some(tokio::sync::Mutex::new(p));
        Ok(opened)
    }

    pub fn polled(port: RpcPort, poll: RpcPoll, pacing: FeedPacing) -> ClusterPort {
        ClusterPort {
            port,
            feed: Some(tokio::sync::Mutex::new(Polled::new(poll, pacing))),
        }
    }
}

impl ChainPort for ClusterPort {
    fn clock(&self) -> impl std::future::Future<Output = PortResult<ClockSysvar>> + Send {
        self.port.clock()
    }
    fn accounts(
        &self,
        keys: &[Address],
        min_slot: u64,
    ) -> impl std::future::Future<Output = PortResult<Vec<Option<Account>>>> + Send {
        self.port.accounts(keys, min_slot)
    }
    fn simulate(
        &self,
        tx: &[u8],
    ) -> impl std::future::Future<Output = PortResult<SimResult>> + Send {
        self.port.simulate(tx)
    }
    fn send(&self, tx: &[u8]) -> impl std::future::Future<Output = PortResult<Signature>> + Send {
        self.port.send(tx)
    }
    fn statuses(
        &self,
        sigs: &[Signature],
    ) -> impl std::future::Future<Output = PortResult<Vec<Option<Status>>>> + Send {
        self.port.statuses(sigs)
    }
    fn statuses_absent(
        &self,
        sigs: &[Signature],
    ) -> impl std::future::Future<Output = PortResult<(Vec<Option<Status>>, Vec<bool>)>> + Send
    {
        self.port.statuses_absent(sigs)
    }
    fn statuses_absent_first(
        &self,
        sigs: &[Signature],
        first: &[bool],
    ) -> impl std::future::Future<Output = PortResult<(Vec<Option<Status>>, Vec<bool>)>> + Send
    {
        self.port.statuses_absent_first(sigs, first)
    }
    async fn feed(&self, after: Cursor) -> PortResult<Vec<TxRecord>> {
        match &self.feed {
            None => self.port.feed(after).await,
            Some(m) => m.lock().await.read(after).await,
        }
    }
    async fn feed_kept(&self) -> Cursor {
        match &self.feed {
            None => Cursor(0),
            Some(m) => m.lock().await.kept(),
        }
    }
    async fn feed_scan(
        &self,
        after: Cursor,
    ) -> PortResult<(Vec<TxRecord>, Option<fclient::ports::FeedScan>)> {
        match &self.feed {
            None => self.port.feed_scan(after).await,
            Some(m) => Ok((m.lock().await.read(after).await?, None)),
        }
    }
    fn blockhash(&self) -> impl std::future::Future<Output = PortResult<(Hash, u64)>> + Send {
        self.port.blockhash()
    }
}

#[cfg(feature = "wide-world-experimental")]
impl fclient::snapshot::SnapshotPort for ClusterPort {
    fn snapshot(
        &self,
        keys: &[Address],
        with_rent: bool,
        min_slot: u64,
    ) -> impl std::future::Future<
        Output = Result<fclient::snapshot::Snapshot, fclient::snapshot::SnapshotError>,
    > + Send {
        fclient::snapshot::SnapshotPort::snapshot(&self.port, keys, with_rent, min_slot)
    }
}
