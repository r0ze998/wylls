//! Fakes for the keeper's unit tests (W6T-2): a chain port over an account
//! map that counts its reads and can play a late tick, a drand port over
//! the test key, and builders for the program accounts the duties read.

use std::collections::HashMap;
use std::sync::atomic::{AtomicI64, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

use solana_address::Address;
use solana_hash::Hash;

use fclient::abi::{layout as l, magic, size};
use fclient::beacon::TestKey;
use fclient::decode::Season;
use fclient::ports::{
    Account, Beacon, ChainInfo, ChainPort, ClockSysvar, Cursor, DrandPort, PortError, PortResult,
    Signature, SimResult, Status, TxRecord,
};
use fclient::tx;

/// A chain port over an account map.
#[derive(Default)]
pub struct FakePort {
    pub accounts: Mutex<HashMap<Address, Account>>,
    pub clock: Mutex<ClockSysvar>,
    /// keeper-silent: what `clock()` answers first, the last one first.
    pub clock_errors: Mutex<Vec<PortError>>,
    /// `accounts()` calls and the keys each asked for.
    pub calls: Mutex<Vec<Vec<Address>>>,
    /// Requested minimum account context slots (care freshness tests).
    pub min_context_slots: Mutex<Vec<u64>>,
    /// If nonzero, reject a read whose minimum context is newer than this.
    pub max_context_slot: AtomicU64,
    pub sent: Mutex<Vec<fclient::Transaction>>,
    /// The chain slot `send` observes (a tick that runs late), when set.
    pub send_slot: AtomicU64,
    pub statuses: Mutex<HashMap<Signature, Status>>,
    /// `accounts()` fails while set (an RPC that does not answer).
    pub fail_reads: std::sync::atomic::AtomicBool,
    /// keeper-marches: each read (the same keys) fails so many times before
    /// it is answered.
    pub fail_first: AtomicU64,
    /// An explicit JSON-RPC error for API error-detail tests.
    pub rpc_error: Mutex<Option<String>>,
    /// `simulate()` calls (the wire bytes go to the RPC there too).
    pub simulated: AtomicU64,
    /// test-gaps-6: `getLatestBlockhash`'s `lastValidBlockHeight` (0 = 150).
    pub valid_height: AtomicU64,
    /// test-gaps-6: a history search answers `null` for every unknown
    /// signature (`statuses_absent`); off = no evidence, as before.
    pub absent_unknown: std::sync::atomic::AtomicBool,
    /// test-gaps-6: `feed()` calls, and the count at each `send` (did the
    /// transaction go out before or after the tick's feed pull?).
    pub feed_calls: AtomicU64,
    pub send_feed_calls: Mutex<Vec<u64>>,
}

impl FakePort {
    pub fn put(&self, k: Address, a: Account) {
        self.accounts.lock().unwrap().insert(k, a);
    }
    pub fn set_clock(&self, slot: u64, now: i64) {
        let mut c = self.clock.lock().unwrap();
        c.slot = slot;
        c.unix_timestamp = now;
    }
    /// `accounts()` calls since the last take.
    pub fn take_calls(&self) -> Vec<Vec<Address>> {
        std::mem::take(&mut *self.calls.lock().unwrap())
    }
    /// How many times `k` was read since the last take (does not take).
    pub fn reads_of(&self, k: &Address) -> usize {
        self.calls
            .lock()
            .unwrap()
            .iter()
            .map(|c| c.iter().filter(|x| *x == k).count())
            .sum()
    }
}

impl ChainPort for FakePort {
    async fn clock(&self) -> PortResult<ClockSysvar> {
        if let Some(e) = self.clock_errors.lock().unwrap().pop() {
            return Err(e);
        }
        let mut c = *self.clock.lock().unwrap();
        let s = self.send_slot.load(Ordering::SeqCst);
        if s > 0 {
            c.slot = s;
        }
        Ok(c)
    }
    async fn accounts(&self, keys: &[Address], min_slot: u64) -> PortResult<Vec<Option<Account>>> {
        self.calls.lock().unwrap().push(keys.to_vec());
        self.min_context_slots.lock().unwrap().push(min_slot);
        let max = self.max_context_slot.load(Ordering::SeqCst);
        if max != 0 && min_slot > max {
            return Err(PortError::Io("account context too old".into()));
        }
        if let Some(message) = self.rpc_error.lock().unwrap().clone() {
            return Err(PortError::Rpc {
                code: -32000,
                message,
            });
        }
        if self.fail_reads.load(Ordering::SeqCst) {
            return Err(PortError::Io("injected: RPC down".into()));
        }
        let fails = self.fail_first.load(Ordering::SeqCst);
        if fails > 0 {
            let calls = self.calls.lock().unwrap();
            if calls.iter().filter(|c| c[..] == *keys).count() as u64 <= fails {
                return Err(PortError::Io("injected: cut off".into()));
            }
        }
        let m = self.accounts.lock().unwrap();
        Ok(keys.iter().map(|k| m.get(k).cloned()).collect())
    }
    async fn simulate(&self, _: &[u8]) -> PortResult<SimResult> {
        self.simulated.fetch_add(1, Ordering::SeqCst);
        Ok(SimResult::default())
    }
    async fn send(&self, w: &[u8]) -> PortResult<Signature> {
        let t = tx::from_wire(w).map_err(|e| PortError::Decode(format!("{e:?}")))?;
        let sig = tx::signature(&t);
        self.sent.lock().unwrap().push(t);
        self.send_feed_calls
            .lock()
            .unwrap()
            .push(self.feed_calls.load(Ordering::SeqCst));
        Ok(sig)
    }
    async fn statuses(&self, sigs: &[Signature]) -> PortResult<Vec<Option<Status>>> {
        let m = self.statuses.lock().unwrap();
        Ok(sigs.iter().map(|s| m.get(s).cloned()).collect())
    }
    async fn statuses_absent(
        &self,
        sigs: &[Signature],
    ) -> PortResult<(Vec<Option<Status>>, Vec<bool>)> {
        let v = self.statuses(sigs).await?;
        let on = self.absent_unknown.load(Ordering::SeqCst);
        let absent = v.iter().map(|s| on && s.is_none()).collect();
        Ok((v, absent))
    }
    async fn feed(&self, _: Cursor) -> PortResult<Vec<TxRecord>> {
        self.feed_calls.fetch_add(1, Ordering::SeqCst);
        Ok(vec![])
    }
    async fn blockhash(&self) -> PortResult<(Hash, u64)> {
        let h = self.valid_height.load(Ordering::SeqCst);
        Ok((Hash::new_from_array([3; 32]), if h == 0 { 150 } else { h }))
    }
}

/// drand's test key, serving a round once `round_time ≤ now`.
#[derive(Clone)]
pub struct FakeDrand {
    pub key: Arc<TestKey>,
    pub now: Arc<AtomicI64>,
    /// Every request fails while set (drand unreachable).
    pub down: Arc<std::sync::atomic::AtomicBool>,
}

impl FakeDrand {
    pub fn new() -> FakeDrand {
        FakeDrand {
            key: Arc::new(TestKey::new()),
            now: Arc::new(AtomicI64::new(0)),
            down: Arc::new(std::sync::atomic::AtomicBool::new(false)),
        }
    }
}

impl DrandPort for FakeDrand {
    fn round(
        &self,
        r: u64,
    ) -> impl std::future::Future<Output = Result<Option<Beacon>, PortError>> + Send {
        let down = self.down.load(Ordering::SeqCst);
        let ok = self.key.info().round_time(r) <= self.now.load(Ordering::SeqCst);
        let b = ok.then(|| self.key.beacon(r));
        async move {
            if down {
                return Err(PortError::Io("injected: drand down".into()));
            }
            Ok(b)
        }
    }
    fn info(&self) -> ChainInfo {
        self.key.info()
    }
}

pub fn put(d: &mut [u8], o: usize, v: &[u8]) {
    d[o..o + v.len()].copy_from_slice(v);
}

/// A BellAnchor of `(season_id, bell, region)` with THE anchor time `a`
/// and the round it carries.
pub fn bell_anchor(season_id: u64, bell: u32, region: u8, a: i64, round: u64) -> Vec<u8> {
    use fclient::abi::layout::bell_anchor as l;
    let mut d = vec![0u8; size::BELL_ANCHOR];
    put(&mut d, 0, magic::BELL_ANCHOR);
    put(
        &mut d,
        fclient::abi::layout::sh::SEASON_ID,
        &season_id.to_le_bytes(),
    );
    put(&mut d, l::BELL, &bell.to_le_bytes());
    put(&mut d, l::REGION, &[region]);
    put(&mut d, l::ROUND, &round.to_le_bytes());
    put(&mut d, l::A, &a.to_le_bytes());
    d
}

/// An AnchorArchive of `(season_id, region, part)` whose tombstone and
/// archived bits name `bells` (keeper-skip-fix; entries zero).
pub fn anchor_archive(season_id: u64, region: u8, part: u32, bells: &[u32]) -> Vec<u8> {
    use fclient::abi::layout::anchor_archive as l;
    let mut d = vec![0u8; size::ANCHOR_ARCHIVE];
    put(&mut d, 0, magic::ANCHOR_ARCHIVE);
    put(
        &mut d,
        fclient::abi::layout::sh::SEASON_ID,
        &season_id.to_le_bytes(),
    );
    put(&mut d, l::REGION, &[region]);
    put(&mut d, l::PART, &part.to_le_bytes());
    for &b in bells {
        for base in [l::TOMBSTONE, l::ARCHIVED] {
            let (o, m) = l::bit(base, b);
            d[o] |= m;
        }
    }
    d
}

/// An account of `program` with `data`.
pub fn acct(program: Address, data: Vec<u8>) -> Account {
    Account {
        lamports: 1_000_000,
        data,
        owner: program,
        executable: false,
    }
}

/// A Running season: genesis at `genesis_ts`, `end_bell`, the drand clock
/// of `info`, W = 600 s, a 60-s seed margin, a 1,008-bell close grace.
pub fn season(genesis_ts: i64, end_bell: u32, info: &ChainInfo) -> Season {
    let mut d = vec![0u8; size::SEASON];
    put(&mut d, 0, magic::SEASON);
    let mut s = Season::decode(&d).expect("season");
    s.h.season_id = 7;
    s.status = fclient::abi::status::RUNNING;
    s.genesis_ts = genesis_ts;
    s.end_bell = end_bell;
    s.drand_genesis = info.genesis_time;
    s.drand_period = info.period;
    s.reveal_window = 600;
    s.window_next = 600;
    s.window_from_bell = u32::MAX;
    s.seed_margin = 60;
    s.archive_after = 48 * 3_600;
    s.clash_close_grace = 1_008;
    s
}

/// A ClashInputs resolved at `resolved_ts` (seconds after genesis) with no
/// arrival present.
pub fn clash_inputs(resolved_ts: u32) -> Vec<u8> {
    use l::clash_inputs as c;
    let mut d = vec![0u8; size::CLASH_INPUTS];
    put(&mut d, 0, magic::CLASH_INPUTS);
    d[c::FLAGS] = 2 | 1;
    d[c::ARRIVALS_MASK..c::ARRIVALS_MASK + 4].copy_from_slice(&0x00FF_FFFFu32.to_le_bytes());
    put(&mut d, c::RESOLVED_TS, &resolved_ts.to_le_bytes());
    d
}

/// A ClashInputs gathered (every position) and not resolved yet.
pub fn clash_inputs_gathered() -> Vec<u8> {
    use l::clash_inputs as c;
    let mut d = clash_inputs(0);
    d[c::FLAGS] = 1;
    d
}

/// A SeedCache (its seed all zero): what `SeedFinder` reads through THE
/// anchor's `cache`.
pub fn seed_cache() -> Vec<u8> {
    let mut d = vec![0u8; size::SEED_CACHE];
    put(&mut d, 0, magic::SEED_CACHE);
    d
}

/// An ArrivalSlot of `host`, settled (`flags & 1`) or not, unclaimed.
pub fn arrival_slot(host: u64, settled: bool) -> Vec<u8> {
    use l::arrival_slot as s;
    let mut d = vec![0u8; size::ARRIVAL_SLOT];
    put(&mut d, 0, magic::ARRIVAL_SLOT);
    put(&mut d, s::HOST_ID, &host.to_le_bytes());
    d[s::FLAGS] = u8::from(settled);
    d
}

/// An ArrivalDay with no bit set.
pub fn arrival_day() -> Vec<u8> {
    let mut d = vec![0u8; size::ARRIVAL_DAY];
    put(&mut d, 0, magic::ARRIVAL_DAY);
    d
}

/// A Province resolved to `resolved_next`, with the sites given as
/// `(tile, state, faction, shield_until_bell)`.
pub fn province(resolved_next: u32, sites: &[(u8, u8, u8, u32)]) -> Vec<u8> {
    use l::province as p;
    use l::site as sm;
    let mut d = vec![0u8; size::PROVINCE];
    put(&mut d, 0, magic::PROVINCE);
    put(&mut d, p::RESOLVED_NEXT, &resolved_next.to_le_bytes());
    d[p::SITE_COUNT] = sites.len() as u8;
    for (k, &(tile, state, faction, shield)) in sites.iter().enumerate() {
        d[p::SITES + k] = tile;
        let o = p::SITE_MIRROR + k * p::SITE_MIRROR_STRIDE;
        d[o + sm::STATE] = state;
        d[o + sm::FACTION] = faction;
        put(&mut d, o + sm::SHIELD_UNTIL_BELL, &shield.to_le_bytes());
    }
    d
}

/// A final Holding of `faction` with one transit in `slot`:
/// `(state, host, depart_bell, arrive_bell, seal_root)`.
pub fn holding(faction: u8, slot: usize, tr: (u8, u64, u32, u32, [u8; 32])) -> Vec<u8> {
    use l::holding as h;
    use l::transit as t;
    let mut d = vec![0u8; size::HOLDING];
    put(&mut d, 0, magic::HOLDING);
    put(&mut d, 8, &7u64.to_le_bytes());
    if let Ok((p, q, site, gen, _)) = fclient::addr::host_parts(tr.1) {
        put(&mut d, h::P, &(p as i16).to_le_bytes());
        put(&mut d, h::Q, &(q as i16).to_le_bytes());
        d[h::SITE] = site;
        d[h::GEN] = gen;
    }
    d[h::STATE] = h::STATE_FINAL;
    d[h::FACTION] = faction;
    let o = h::TRANSIT + slot * h::TRANSIT_STRIDE;
    d[o + t::STATE] = tr.0;
    d[o + t::FACTION] = faction;
    put(&mut d, o + t::HOST_ID, &tr.1.to_le_bytes());
    put(&mut d, o + t::DEPART_BELL, &tr.2.to_le_bytes());
    put(&mut d, o + t::ARRIVE_BELL, &tr.3.to_le_bytes());
    put(&mut d, o + t::SEAL_ROOT, &tr.4);
    d
}

// ------------------------------------------------------------ ABI v2 (CQ2-D)

/// An MC season (ABI v2): [`season`] with `program_version = 2` and the
/// `MC_TEST` conquest block.
pub fn season_v2(genesis_ts: i64, end_bell: u32, info: &ChainInfo) -> Season {
    let mut s = season(genesis_ts, end_bell, info);
    s.program_version = fclient::abi::PROGRAM_VERSION_V2;
    s.conquest = Some(frontier_abi::v2::presets::MC_TEST.cq);
    s
}

/// A v2 Province (4,736 B, `layout_version` 2) at `(p, q)` resolved to
/// `resolved_next`, opened at bell 0, no keep, no sites, no entries.
pub fn province_v2(p: i16, q: i16, resolved_next: u32) -> Vec<u8> {
    use frontier_abi::v2::layout::province::province as p2;
    use frontier_abi::v2::layout::{write_header, AccountKind as K2};
    let mut d = vec![0u8; p2::SIZE];
    assert!(write_header(&mut d, K2::Province, 7));
    put(&mut d, p2::P, &p.to_le_bytes());
    put(&mut d, p2::Q, &q.to_le_bytes());
    put(
        &mut d,
        p2::RING,
        &fclient::ix::ring_of(p as i32, q as i32).to_le_bytes(),
    );
    d[p2::WEDGE] = fclient::ix::wedge_of(p as i32, q as i32);
    d[p2::REGION] = fclient::ix::region_of(p as i32, q as i32);
    put(&mut d, p2::RESOLVED_NEXT, &resolved_next.to_le_bytes());
    put(&mut d, p2::SCORE_NEXT_BELL, &resolved_next.to_le_bytes());
    frontier_abi::conquest_model::write_no_keep(&mut d).expect("4,736 B");
    d
}

/// keeper-marches: a province of the wide land, open and resolved to `next`.
#[cfg(feature = "playable-lane")]
pub fn wide_province(
    season_id: u64,
    at: frontier_abi::world_index::ProvinceKey,
    region: u8,
    next: u32,
) -> Vec<u8> {
    use frontier_abi::world_index::land::{province, readiness, WideProvince};
    let mut d = vec![0; province::SIZE];
    WideProvince {
        season_id,
        world: at.world(),
        coord: at.coord(),
        wedge: at.coord().wedge().unwrap(),
        region,
        opened_bell: 1,
        readiness: readiness::REQUIRED,
        seed_round: 1,
        ring_seed: [7; 32],
        funded_lamports: 0,
    }
    .write_identity(&mut d)
    .unwrap();
    set_resolved_next(&mut d, next);
    d
}

/// Sets `resolved_next` of a v2 (or v1) Province.
pub fn set_resolved_next(d: &mut [u8], rn: u32) {
    put(d, l::province::RESOLVED_NEXT, &rn.to_le_bytes());
}

/// A keep on `tile` held by `holder` (`required` bells to take it).
pub fn set_keep(d: &mut [u8], tile: u8, holder: u8, required: u8) {
    use frontier_abi::v2::kernel::keep::Keep;
    use frontier_abi::v2::layout::province::keep as kp;
    let k = Keep {
        tile,
        holder,
        contender: kp::NONE,
        progress: 0,
        required,
        heartland_safe: false,
        paused: false,
        changes: 0,
        troops: 0,
        since_bell: 0,
        consolidated_until_bell: 0,
        contest_from_bell: 0,
        gen: 0,
        last_taken_from: kp::NONE,
    };
    frontier_abi::conquest_model::write_keep(d, &k).expect("keep");
}

/// A roster entry `i`: host `id` of `faction`, `unit`, on `tile`, with
/// `troops` (MilliTroops), present from bell 0.
pub fn set_entry(d: &mut [u8], i: usize, id: u64, faction: u8, unit: u8, tile: u8, troops: u32) {
    use frontier_abi::layout::province::entry as e;
    use l::province as p;
    let o = p::ENTRIES + i * p::ENTRY_STRIDE;
    put(d, o + e::ID, &id.to_le_bytes());
    d[o + e::FACTION] = faction;
    d[o + e::UNIT] = unit;
    d[o + e::TILE] = tile;
    d[o + e::STATE] = e::STATE_ROSTER;
    put(d, o + e::TROOPS, &troops.to_le_bytes());
    let n = d[p::N_ENTRIES].max(i as u8 + 1);
    d[p::N_ENTRIES] = n;
}

/// Site `i` of a v2 Province: `(tile, state, faction, gen)` (state 1
/// holding, 5 Free City).
pub fn set_site_v2(d: &mut [u8], i: usize, tile: u8, state: u8, faction: u8, gen: u8) {
    use frontier_abi::v2::layout::province::{province as p2, site as s2};
    d[p2::SITES + i] = tile;
    d[p2::SITE_COUNT] = d[p2::SITE_COUNT].max(i as u8 + 1);
    let o = p2::site(i);
    d[o + s2::STATE] = state;
    d[o + s2::FACTION] = faction;
    d[o + s2::GEN] = gen;
}

/// A v2 Holding at `(p, q, site)` of `owner` (Citizen address), generation
/// `gen`, with its rent payer; `capture` = `(prev_owner_tag, prev_gen,
/// prev_home key)` for a captured one.
pub fn holding_v2(
    p: i16,
    q: i16,
    site: u8,
    gen: u8,
    owner: Address,
    rent_payer: Address,
    capture: Option<(u64, u8, u64)>,
) -> Vec<u8> {
    use frontier_abi::v2::layout::player::holding as h2;
    use frontier_abi::v2::layout::{write_header, AccountKind as K2};
    let mut d = vec![0u8; size::HOLDING];
    assert!(write_header(&mut d, K2::Holding, 7));
    put(&mut d, h2::P, &p.to_le_bytes());
    put(&mut d, h2::Q, &q.to_le_bytes());
    d[h2::SITE] = site;
    d[h2::GEN] = gen;
    d[h2::STATE] = h2::STATE_FINAL;
    put(&mut d, h2::OWNER_CITIZEN, owner.as_ref());
    put(&mut d, h2::RENT_PAYER, rent_payer.as_ref());
    if let Some((tag, pg, home)) = capture {
        put(&mut d, h2::PREV_OWNER_TAG, &tag.to_le_bytes());
        d[h2::PREV_GEN] = pg;
        d[h2::CAPTURE_FLAGS] = h2::CAPTURE_FLAG_CAPTURED;
        put(&mut d, h2::PREV_HOME, &home.to_le_bytes());
    }
    d
}

/// A v2 Citizen of `faction` in `shard` with its ticket funder.
pub fn citizen_v2(faction: u8, shard: u8, funder: Address) -> Vec<u8> {
    use frontier_abi::v2::layout::player::citizen as c2;
    use frontier_abi::v2::layout::{write_header, AccountKind as K2};
    let mut d = vec![0u8; size::CITIZEN];
    assert!(write_header(&mut d, K2::Citizen, 7));
    d[c2::FACTION] = faction;
    d[c2::JOIN_SHARD] = shard;
    put(&mut d, c2::TICKET_FUNDER, funder.as_ref());
    d
}

/// A MarchState of `(m, n)` at `next_hour`, rent to `rent_to`.
pub fn march_state(m: i32, n: i32, next_hour: u32, rent_to: Address) -> Vec<u8> {
    use frontier_abi::v2::layout::world::march_state as ms;
    use frontier_abi::v2::layout::{write_header, AccountKind as K2};
    let mut d = vec![0u8; size::MARCH_STATE];
    assert!(write_header(&mut d, K2::MarchState, 7));
    put(&mut d, ms::M, &m.to_le_bytes());
    put(&mut d, ms::N, &n.to_le_bytes());
    put(&mut d, ms::NEXT_HOUR, &next_hour.to_le_bytes());
    put(&mut d, ms::RENT_TO, rent_to.as_ref());
    d
}

/// A v2 Holding (see [`holding_v2`]) with transit slot 0 holding `host`
/// (`state` 1 departed, 2 settled), departed at `depart`, arriving at
/// `arrive`, gathered at `dest` (the destination a GatherClash stamped).
#[allow(clippy::too_many_arguments)]
pub fn holding_v2_transit(
    p: i16,
    q: i16,
    site: u8,
    gen: u8,
    owner: Address,
    rent_payer: Address,
    capture: Option<(u64, u8, u64)>,
    host: u64,
    state: u8,
    depart: u32,
    arrive: u32,
    dest: (i16, i16),
) -> Vec<u8> {
    use l::holding as h;
    use l::transit as t;
    let mut d = holding_v2(p, q, site, gen, owner, rent_payer, capture);
    let o = h::TRANSIT;
    d[o + t::STATE] = state;
    d[o + t::FACTION] = 1;
    put(&mut d, o + t::HOST_ID, &host.to_le_bytes());
    put(&mut d, o + t::DEPART_BELL, &depart.to_le_bytes());
    put(&mut d, o + t::ARRIVE_BELL, &arrive.to_le_bytes());
    d[o + t::FLAGS] = t::FLAG_GATHERED;
    put(&mut d, o + t::DEST_P, &dest.0.to_le_bytes());
    put(&mut d, o + t::DEST_Q, &dest.1.to_le_bytes());
    d
}

/// Entry `i` of a Province made a departed `Leave` (state 3, `pend_op` 5)
/// of `pend_bell`, with its `op_a` / `op_ref` (a retire Leave bound to its
/// home: `op_a = 1`, `op_ref` the home key's high word).
pub fn set_leave(d: &mut [u8], i: usize, pend_bell: u32, op_a: u8, op_ref: u32) {
    use frontier_abi::layout::province::entry as e;
    use l::province as p;
    let o = p::ENTRIES + i * p::ENTRY_STRIDE;
    d[o + e::STATE] = e::STATE_DEPARTED;
    d[o + e::PEND_OP] = e::OP_LEAVE;
    put(d, o + e::PEND_BELL, &pend_bell.to_le_bytes());
    d[o + e::OP_A] = op_a;
    put(d, o + e::OP_REF, &op_ref.to_le_bytes());
}

/// keeper-test-seam: a payer signer that holds **no key**. Its address is a
/// SHA-256 of `(pool, i)` (not an ed25519 public key; nothing is derived or
/// generated), and its "signature" of a message is a deterministic SHA-256
/// expansion of `(address, message)`: distinct per payer and message, the
/// same twice for the same pair (as ed25519 signatures are). Nothing checks
/// signatures in the keeper's fakes, so a send pass runs exactly as with
/// `Keypair`s, with no key file, seed or signing.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct FakeSigner(pub Address);

impl FakeSigner {
    /// Payer `i` of `pool` (the [`crate::pools::Payers::with_budgets_keys`] factory).
    pub fn payer(pool: &str, i: u32) -> FakeSigner {
        use sha2::{Digest, Sha256};
        let a: [u8; 32] = Sha256::new()
            .chain_update(b"keeper-test-seam fake payer")
            .chain_update(pool.as_bytes())
            .chain_update(i.to_le_bytes())
            .finalize()
            .into();
        FakeSigner(Address::new_from_array(a))
    }
}

impl solana_signer::Signer for FakeSigner {
    fn try_pubkey(&self) -> Result<Address, solana_signer::SignerError> {
        Ok(self.0)
    }
    fn try_sign_message(&self, message: &[u8]) -> Result<Signature, solana_signer::SignerError> {
        use sha2::{Digest, Sha256};
        let lo: [u8; 32] = Sha256::new()
            .chain_update(b"keeper-test-seam fake signature")
            .chain_update(self.0.as_ref())
            .chain_update(message)
            .finalize()
            .into();
        let hi: [u8; 32] = Sha256::digest(lo).into();
        let mut s = [0u8; 64];
        s[..32].copy_from_slice(&lo);
        s[32..].copy_from_slice(&hi);
        Ok(Signature::from(s))
    }
    fn is_interactive(&self) -> bool {
        false
    }
}

impl crate::pools::PayerKey for FakeSigner {
    fn insecure_clone(&self) -> Self {
        self.clone()
    }
}

/// keeper-test-seam: key-free payers for a keeper config, as
/// [`crate::pools::Payers::with_budgets`] would build them (same pools, sizes and
/// floors) but with [`FakeSigner`]s.
pub fn fake_payers(
    cfg: &crate::config::KeeperConfig,
    budgets: &fclient::budgets::Budgets,
) -> crate::pools::Payers<FakeSigner> {
    crate::pools::Payers::with_budgets_keys(cfg, budgets, FakeSigner::payer).expect("fake payers")
}

/// keeper-test-seam: a drand port with **no key**: it serves the public
/// quicknet chain info (`fclient::beacon::quicknet_info`, public data) and
/// has no round yet (every round `None`, as [`FakeDrand`] answers before
/// its `now`). For keeper tests that never verify a beacon; [`FakeDrand`]
/// derives the BLS test key.
#[derive(Default)]
pub struct PublicDrand;

impl DrandPort for PublicDrand {
    async fn round(&self, _r: u64) -> Result<Option<Beacon>, PortError> {
        Ok(None)
    }
    fn info(&self) -> ChainInfo {
        fclient::beacon::quicknet_info()
    }
}
