//! The ingest loop: findex (archive, then index) → fold → files and WS
//! diffs → checkpoint (offchain design §8.2–§8.3).
//!
//! Data directory layout:
//!
//! | path | what |
//! |---|---|
//! | `findex/archive/`, `findex/index.sqlite` | the transaction archive and its index (`findex`) |
//! | `files/h/…` | the fold's files, served under `/h/` |
//! | `herald.ckpt` | the fold checkpoint |
//! | `<data>.lock` | beside the directory: one herald at a time ([`lock`]) |
//!
//! **Restart.** [`Ingest::open`] opens findex (the index catches up from
//! the archive), loads the checkpoint (a checkpoint ahead of the archive
//! is discarded), and folds the archived records after it, streaming one
//! segment at a time; then the source resumes from the archived cursor.
//! Rewrites of files the crashed run had already written are byte-identical
//! no-ops.

use std::path::{Path, PathBuf};
use std::sync::{Arc, RwLock};
use std::time::Duration;

use solana_address::Address;
use tokio::sync::{broadcast, watch};

use findex::{Findex, Source};

use crate::checkpoint;
use crate::clash::ClashBuilder;
use crate::files::Out;
use crate::fold::{Diff, Fold, FoldCfg};

#[derive(Clone)]
pub struct IngestCfg {
    pub data: PathBuf,
    pub program: Address,
    pub season_id: u64,
    pub builder: Arc<dyn ClashBuilder>,
    /// See [`FoldCfg::exact_post`] (false for `--source rpc`).
    pub exact_post: bool,
    /// Checkpoint when the folded slot has advanced this far (≈ 1 min of
    /// 400-ms slots by default).
    pub checkpoint_slots: u64,
    pub segment_bytes: u64,
    /// The findex archive's group-commit interval (W5-C: its per-batch
    /// `F_FULLFSYNC`s held the ingest behind a busy chain); every fold
    /// checkpoint commits first, so a checkpoint never covers records the
    /// archive could lose.
    pub archive_commit: Duration,
    /// Test hook: a pause inside every checkpoint save (integ-W6t review:
    /// proves the ingest does not wait for the save). Zero in service.
    pub checkpoint_pause: Duration,
    /// Compact output (files.rs: the `.gz` alone), for a new world's data
    /// directory only ([`crate::files::output_mode`]). Off by default.
    pub compact_output: bool,
    /// The findex store codec (round 14, TEST-ONLY): `GzipV1` only with compact output (`--output compact-v2`), for a
    /// new world's data directory only. The default stores as before.
    pub store_codec: findex::codec::Codec,
}

impl IngestCfg {
    pub fn new(data: impl Into<PathBuf>, program: Address, season_id: u64) -> IngestCfg {
        IngestCfg {
            data: data.into(),
            program,
            season_id,
            builder: Arc::new(crate::clash::Provisional),
            exact_post: true,
            checkpoint_slots: 150,
            segment_bytes: findex::archive::SEGMENT_BYTES,
            archive_commit: Duration::from_secs(1),
            checkpoint_pause: Duration::ZERO,
            compact_output: false,
            store_codec: findex::codec::Codec::Plain,
        }
    }
    /// The output word this configuration records ([`crate::files::output_mode_word`]); a compressed store without
    /// compact output is not a mode (refused).
    pub fn output_word(&self) -> Result<Option<&'static [u8]>, String> {
        use findex::codec::Codec;
        match (self.compact_output, self.store_codec) {
            (false, Codec::Plain) => Ok(None),
            (true, Codec::Plain) => Ok(Some(crate::files::OUTPUT_COMPACT_V1)),
            (true, Codec::GzipV1) => Ok(Some(crate::files::OUTPUT_COMPACT_V2)),
            (false, Codec::GzipV1) => Err(
                "a compressed findex store is only with compact output (--output compact-v2)"
                    .into(),
            ),
        }
    }
    /// The output writer/reader of this data directory (compact or default),
    /// for the fold and for the server alike.
    pub fn out(&self) -> Out {
        let o = Out::new(self.files_dir());
        if self.compact_output {
            o.compact()
        } else {
            o
        }
    }
    pub fn findex_dir(&self) -> PathBuf {
        self.data.join("findex")
    }
    pub fn files_dir(&self) -> PathBuf {
        self.data.join("files")
    }
    pub fn checkpoint_path(&self) -> PathBuf {
        self.data.join("herald.ckpt")
    }
    pub fn index_path(&self) -> PathBuf {
        self.findex_dir().join("index.sqlite")
    }
    /// How the archived records of this configuration are folded.
    pub fn fold_cfg(&self) -> FoldCfg {
        FoldCfg {
            program: self.program,
            season_id: self.season_id,
            builder: self.builder.clone(),
            exact_post: self.exact_post,
        }
    }
}

pub struct Ingest {
    pub cfg: IngestCfg,
    pub findex: Findex,
    pub fold: Arc<RwLock<Fold>>,
    pub diffs: broadcast::Sender<Arc<Diff>>,
    last_ckpt_slot: u64,
    /// The checkpoint saving in the background (integ-W6t review: the
    /// awaited save every 150 slots held the fold 20–25 s three times in
    /// R5, `Ingest::step`).
    ckpt: Option<tokio::task::JoinHandle<Result<(), String>>>,
}

/// A checkpoint's content: the fold state, the conquest section (MC) and
/// the files it covers.
type Snap = (crate::fold::State, Option<Vec<u8>>, Vec<PathBuf>);

/// Unix milliseconds now (the ingest stamp of the WS diffs).
pub fn unix_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn send(diffs: &broadcast::Sender<Arc<Diff>>, fold: &mut Fold, t_ms: u64) {
    for mut d in fold.take_diffs() {
        d.t_ms = t_ms;
        // No receiver is not an error (no socket open yet).
        let _ = diffs.send(Arc::new(d));
    }
}

impl Ingest {
    /// Opens the store, restores the fold and catches it up with the archive.
    pub fn open(cfg: IngestCfg, diffs: broadcast::Sender<Arc<Diff>>) -> Result<Ingest, String> {
        std::fs::create_dir_all(&cfg.data).map_err(|e| e.to_string())?;
        // (before anything is written: a compact world only in a new data directory, never reopened in the other mode)
        crate::files::output_mode_word(&cfg.data, &cfg.files_dir(), cfg.output_word()?)?;
        let findex = Findex::open_with(
            &cfg.findex_dir(),
            cfg.program,
            Some(cfg.season_id),
            cfg.segment_bytes,
            cfg.store_codec,
        )
        .map_err(|e| e.to_string())?;
        let mut findex = findex;
        findex.archive.commit_every = cfg.archive_commit;
        let fcfg = cfg.fold_cfg();
        let out = cfg.out();
        let st = checkpoint::load_full(
            &cfg.checkpoint_path(),
            &cfg.program.to_bytes(),
            cfg.season_id,
        )
        .filter(|s| s.0.folded_through <= findex.archive.last_seq());
        let mut fold = match st {
            Some((st, cq)) => {
                let mut f = Fold::with_state(fcfg, out.clone(), st);
                // MC (CQ2-E): the conquest state; a damaged section refolds
                // from the start (the files' rewrites are no-ops).
                match cq.map(|c| {
                    serde_json::from_slice(&c)
                        .ok()
                        .and_then(|v| crate::conquest::Cq::from_json(&v))
                }) {
                    Some(Some(c)) => f.cq = c,
                    Some(None) => f = Fold::new(f.cfg.clone(), out),
                    None => {}
                }
                f
            }
            None => Fold::new(fcfg, out),
        };
        let from = fold.st.folded_through;
        findex
            .archive
            .for_each_after(from, |r| {
                fold.apply(&r);
                // Catch-up diffs go nowhere: no socket is open yet.
                fold.diffs.clear();
                Ok(())
            })
            .map_err(|e| e.to_string())?;
        let last = fold.st.last_slot;
        if findex.archive.last_seq() > 0 {
            fold.ingest.last_archived_slot = Some(last);
        }
        let mut ing = Ingest {
            cfg,
            findex,
            fold: Arc::new(RwLock::new(fold)),
            diffs,
            last_ckpt_slot: last,
            ckpt: None,
        };
        ing.checkpoint()?;
        Ok(ing)
    }

    /// The state to save and the files it covers (taken together, under
    /// the lock), after the archive's pending group commit: the checkpoint
    /// never covers a record the archive could still lose.
    fn snapshot(&mut self) -> Result<Snap, String> {
        self.findex.commit().map_err(|e| e.to_string())?;
        let f = self.fold.read().map_err(|_| "fold lock poisoned")?;
        // MC (CQ2-E): the conquest state rides along (none for M1).
        let cq =
            f.cq.on
                .then(|| serde_json::to_vec(&f.cq.to_json()).unwrap_or_default());
        Ok((f.st.clone(), cq, f.out.take_dirty()))
    }

    fn save(cfg: &IngestCfg, snap: &Snap) -> Result<(), String> {
        let (st, cq, dirty) = snap;
        if !cfg.checkpoint_pause.is_zero() {
            std::thread::sleep(cfg.checkpoint_pause);
        }
        // Files first: the checkpoint may only cover durable files.
        crate::files::sync_paths(dirty).map_err(|e| e.to_string())?;
        checkpoint::save_full(
            &cfg.checkpoint_path(),
            &cfg.program.to_bytes(),
            cfg.season_id,
            st,
            cq.as_deref(),
        )
        .map_err(|e| e.to_string())
    }

    /// Syncs the files written since the last checkpoint, then saves the
    /// fold's state (blocking; use [`Ingest::checkpoint_async`] on a
    /// runtime worker).
    pub fn checkpoint(&mut self) -> Result<(), String> {
        let snap = self.snapshot()?;
        Self::save(&self.cfg, &snap)
    }

    /// [`Ingest::checkpoint`] off the runtime's workers (the syncs take
    /// ≈ 10 ms per file on APFS), without holding the fold lock.
    pub async fn checkpoint_async(&mut self) -> Result<(), String> {
        self.checkpoint_settled().await;
        let snap = self.snapshot()?;
        let cfg = self.cfg.clone();
        tokio::task::spawn_blocking(move || Self::save(&cfg, &snap))
            .await
            .map_err(|e| e.to_string())?
    }

    /// Waits for the background checkpoint, if one is saving.
    pub async fn checkpoint_settled(&mut self) {
        if let Some(h) = self.ckpt.take() {
            if let Ok(Err(e)) = h.await {
                eprintln!("herald: checkpoint: {e}");
            }
        }
    }

    /// Whether a background checkpoint is still saving.
    pub fn checkpoint_in_flight(&self) -> bool {
        self.ckpt.as_ref().is_some_and(|h| !h.is_finished())
    }

    /// Starts a checkpoint on a blocking worker and returns at once
    /// (integ-W6t review); `false` while the previous one still saves (the
    /// next step tries again). The state and its dirty files are taken
    /// together under the lock, as before; the fold goes on meanwhile.
    fn checkpoint_background(&mut self) -> Result<bool, String> {
        if self.checkpoint_in_flight() {
            return Ok(false);
        }
        if let Some(h) = self.ckpt.take() {
            // Finished: a failed save was already reported by the worker.
            drop(h);
        }
        let snap = self.snapshot()?;
        let cfg = self.cfg.clone();
        self.ckpt = Some(tokio::task::spawn_blocking(move || {
            let r = Self::save(&cfg, &snap);
            if let Err(e) = &r {
                eprintln!("herald: checkpoint: {e}");
            }
            r
        }));
        Ok(true)
    }

    /// One pull of `src`: archive, index, fold, publish; returns the number
    /// of transactions folded.
    pub async fn step<S: Source>(&mut self, src: &mut S) -> Result<usize, String> {
        // The stamp is taken before the pull, so `t` covers the pull, the
        // archive's sync, the index, the fold and the fan-out.
        let t_ms = unix_ms();
        let got = self.findex.ingest(src).await.map_err(|e| e.to_string())?;
        if got.is_empty() {
            return Ok(0);
        }
        let slot = {
            let mut f = self.fold.write().map_err(|_| "fold lock poisoned")?;
            for r in &got {
                f.apply(r);
            }
            let newest = got.iter().map(|r| r.slot).max();
            f.ingest.last_archived_slot = f.ingest.last_archived_slot.max(newest);
            send(&self.diffs, &mut f, t_ms);
            f.st.last_slot
        };
        if slot
            >= self
                .last_ckpt_slot
                .saturating_add(self.cfg.checkpoint_slots)
            && self.checkpoint_background()?
        {
            self.last_ckpt_slot = slot;
        }
        Ok(got.len())
    }

    /// Records the last pull's outcome for `/h/status` (`None`: it
    /// succeeded; `Some((error, store failed))`: it failed).
    pub fn note_ingest(&self, failed: Option<(&str, bool)>) {
        if let Ok(mut f) = self.fold.write() {
            match failed {
                None if f.ingest.failures > 0 => f.ingest.ok(),
                None => {}
                Some((e, stopped)) => f.ingest.failed(e, unix_ms(), stopped),
            }
        }
    }

    /// Records the source's coverage report for `/h/status`.
    pub fn note_coverage(&self, c: Option<serde_json::Value>) {
        if let Ok(mut f) = self.fold.write() {
            if f.ingest.coverage != c {
                f.ingest.coverage = c;
            }
        }
    }

    /// Records the source's backlog ([`findex::Source::backlog`]) for
    /// `/h/status`.
    pub fn note_backlog(&self, b: Option<u64>) {
        if let Ok(mut f) = self.fold.write() {
            f.ingest.backlog = b;
        }
    }

    /// The chain's time as last observed (`None`: no Clock read yet).
    fn chain_time(&self) -> Option<i64> {
        self.fold.read().ok()?.live.map(|l| l.1)
    }

    /// loud-keeper: a pull begun at chain time `at` left nothing behind
    /// ([`nothing_left`]).
    pub fn note_whole(&self, at: Option<i64>) {
        if let Ok(mut f) = self.fold.write() {
            f.whole(at);
        }
    }

    /// Records the chain's latest slot and Clock for the live views.
    pub fn observe_clock(&self, slot: u64, unix: i64) {
        observe_clock_on(&self.fold, slot, unix);
    }
}

/// Whether a pull that worked left nothing the source knows of: its own
/// count when it has one ([`findex::Source::backlog`]), else (an ordered
/// feed) that it had nothing more to give.
fn nothing_left(backlog: Option<u64>, folded: usize) -> bool {
    backlog.map_or(folded == 0, |b| b == 0)
}

fn observe_clock_on(fold: &RwLock<Fold>, slot: u64, unix: i64) {
    if let Ok(mut f) = fold.write() {
        f.live = Some((slot, unix));
        f.settle.watching(unix);
    }
}

/// A failed Clock read is logged at most once a minute.
const CLOCK_LOG_EVERY: Duration = Duration::from_secs(60);

/// herald-pull-chunk: reads the Clock every `every`, on its own, so the
/// live slot (`/h/status` `live`, the live views) keeps moving while a pull
/// is in progress. A failed read leaves the last one; it is logged at most
/// once per [`CLOCK_LOG_EVERY`] (with the count of failures since). Never
/// returns.
async fn clock_loop<P: fclient::ports::ChainPort>(clock: &P, fold: &RwLock<Fold>, every: Duration) {
    let mut failed: u64 = 0;
    let mut logged: Option<std::time::Instant> = None;
    loop {
        match clock.clock().await {
            Ok(ck) => observe_clock_on(fold, ck.slot, ck.unix_timestamp),
            Err(e) => {
                failed += 1;
                if logged.is_none_or(|t| t.elapsed() >= CLOCK_LOG_EVERY) {
                    eprintln!("herald: clock read failed ({failed} since the last log line): {e}");
                    logged = Some(std::time::Instant::now());
                    failed = 0;
                }
            }
        }
        tokio::time::sleep(every).await;
    }
}

/// Runs the loop until `stop` turns true: pull, fold, publish; sleep `poll`
/// when nothing new arrived; checkpoint on the way out. The Clock is read
/// every `poll` on its own ([`run_with`]).
pub async fn run<S: Source, P: fclient::ports::ChainPort>(
    ing: Ingest,
    src: S,
    clock: Option<P>,
    poll: Duration,
    stop: watch::Receiver<bool>,
) -> Result<(), String> {
    run_with(ing, src, clock, poll, poll, stop).await
}

/// [`run`] with the Clock read every `clock_every` (herald-pull-chunk:
/// beside the pulls, not after each one, so a long pull never freezes the
/// live slot).
pub async fn run_with<S: Source, P: fclient::ports::ChainPort>(
    ing: Ingest,
    src: S,
    clock: Option<P>,
    poll: Duration,
    clock_every: Duration,
    stop: watch::Receiver<bool>,
) -> Result<(), String> {
    let fold = ing.fold.clone();
    let ticks = async {
        match &clock {
            Some(c) => clock_loop(c, &fold, clock_every.max(Duration::from_millis(1))).await,
            None => std::future::pending::<()>().await,
        }
    };
    tokio::select! {
        r = ingest_loop(ing, src, poll, stop) => r,
        _ = ticks => unreachable!("the clock loop never returns"),
    }
}

async fn ingest_loop<S: Source>(
    mut ing: Ingest,
    mut src: S,
    poll: Duration,
    mut stop: watch::Receiver<bool>,
) -> Result<(), String> {
    ing.findex.resume(&mut src);
    if let Ok(mut f) = ing.fold.write() {
        f.heard = Some(std::time::Instant::now()); // (from now on it should)
    }
    loop {
        if *stop.borrow() {
            break;
        }
        let asked_at = ing.chain_time();
        let step = ing.step(&mut src).await;
        ing.note_coverage(src.coverage());
        ing.note_backlog(src.backlog());
        let n = match step {
            Ok(n) => {
                ing.note_ingest(None);
                if nothing_left(src.backlog(), n) {
                    ing.note_whole(asked_at);
                }
                n
            }
            Err(e) => {
                let poisoned = ing.findex.is_poisoned();
                ing.note_ingest(Some((&e, poisoned)));
                if poisoned {
                    // The in-memory archive may contain an incomplete batch.
                    // Checkpointing or pulling again could make a gap durable;
                    // only reopening from its durable manifest is safe.
                    return Err(format!("herald: ingest store failed; reopen required: {e}"));
                }
                eprintln!("herald: ingest: {e}");
                0
            }
        };
        if n == 0 {
            tokio::select! {
                _ = tokio::time::sleep(poll) => {}
                _ = stop.changed() => {}
            }
        }
    }
    ing.checkpoint_async().await
}

/// One herald per data directory: the `flock` on `<data>.lock`, as the keeper has it for its journal. Take it before
/// [`Ingest::open`], which cuts what a running herald wrote last, and keep the file while the process runs: the OS lets
/// go of it at its end, `kill -9` too. (Beside the directory: `--output compact-v1` starts only in an empty one.)
pub fn lock(data: &Path) -> Result<std::fs::File, String> {
    let at = |e: std::io::Error| format!("{}: {e}", data.display());
    std::fs::create_dir_all(data).map_err(at)?;
    let mut p = data.canonicalize().map_err(at)?.into_os_string(); // (one name, however it was given)
    p.push(".lock");
    let p = Path::new(&p);
    let f = std::fs::File::options().append(true).create(true).open(p);
    let f = f.map_err(|e| format!("{}: {e}", p.display()))?;
    match f.try_lock() {
        Ok(()) => Ok(f),
        Err(std::fs::TryLockError::WouldBlock) => Err(format!(
            "another herald runs on this directory and holds {} (do not delete it): this one ends, \
             nothing was changed",
            p.display()
        )),
        Err(std::fs::TryLockError::Error(e)) => Err(format!("{}: {e}", p.display())),
    }
}

/// Whether a data directory holds a herald store.
pub fn has_store(data: &Path) -> bool {
    data.join("findex").exists()
}

#[cfg(test)]
mod tests {
    use super::nothing_left;

    #[test]
    fn a_pull_is_whole_when_the_source_has_nothing_more() {
        assert!(nothing_left(Some(0), 50));
        assert!(nothing_left(Some(0), 0));
        assert!(!nothing_left(Some(1), 50));
        assert!(!nothing_left(Some(1), 0), "listed, not fetched yet");
        // An ordered feed does not count: the pull that brings nothing.
        assert!(nothing_left(None, 0));
        assert!(!nothing_left(None, 3));
    }
}
