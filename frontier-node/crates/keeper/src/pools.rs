//! The keeper's payers (M1 contract §8.2, I-49; DESIGN §6.4).
//!
//! Two pools per keeper fleet, both derived from one master seed
//! (`fclient::payers::derive`): **reveal** (class W, N ≥ 150) and **delay**
//! (classes D and N, N ≥ 32), plus **≥ 4 funders**. Every transaction
//! version draws its fee payer uniformly at random (OS CSPRNG) among the
//! pool's payers above the floor — no round-robin, so no payer is
//! predictable for a critical write. The fee payer also pays any rent the
//! write creates and is the account's `rent_to`, so the pool refills as
//! anchors, caches, slots and inputs close (I-49). Balances are a cache,
//! refreshed at rest and debited optimistically by each version's fee.
//! Below an effective N of 150 the keeper alerts and tops up; it never
//! stops sending W writes (the exclusion C4 guards against).

use std::collections::HashMap;

use rand::Rng;
use solana_address::Address;
use solana_keypair::Keypair;
use solana_signer::Signer;

use fclient::abi::Class;
use fclient::budgets::Budgets;
use fclient::payers::{self, Funders, Pool, PoolError, Transfer, DELAY_POOL, REVEAL_POOL};
use fclient::ports::{ChainPort, PortResult};

use crate::config::KeeperConfig;
use crate::health::{Money, PoolMoney};

/// keeper-test-seam: the keeper's payers are generic over their signer
/// `K`. Production payers are `Payers<Keypair>` (the default), derived from
/// the master seed by [`Payers::new`] / [`Payers::with_budgets`]; tests use
/// [`Payers::from_pools`] with signers that hold no key
/// (`testkit::FakeSigner`), so a send pass runs key-free. Every method below
/// is the same code for both.
pub struct Payers<K = Keypair> {
    pub reveal: Pool<K>,
    pub delay: Pool<K>,
    pub funders: Funders<K>,
    balances: HashMap<Address, u64>,
    /// keeper-reserve: lamports on their way to a wallet, by transfers sent
    /// since the last balance read. Nothing is paid from them; the report
    /// counts them ([`Self::money`]).
    incoming: HashMap<Address, u64>,
    pub refreshed_slot: Option<u64>,
    /// Keys that sign as fixed payers besides the pools (the claim key of
    /// ClaimDefence: the beneficiary, W4-C).
    pub extra: Vec<K>,
}

/// keeper-test-seam: what the keeper needs of a payer's signer beyond
/// [`Signer`]: a copy it can hold while the payers are borrowed mutably
/// (the engine's send pass). For `Keypair` this is `Keypair::insecure_clone`.
pub trait PayerKey: Signer {
    fn insecure_clone(&self) -> Self;
}

impl PayerKey for Keypair {
    fn insecure_clone(&self) -> Self {
        Keypair::insecure_clone(self)
    }
}

/// keeper-reserve: what the keeper's wallets must hold
/// ([`crate::engine::Engine::wallet_needs`]).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct WalletNeeds {
    /// What a funder keeps: its own rent-exempt minimum.
    pub funder_keeps: u64,
    /// What a march or turn wallet always keeps (its minimum, or the
    /// configured spare on top of it).
    pub keeps: u64,
    /// What a march wallet must hold to pay for any Reveal …
    pub march: u64,
    /// … and a turn wallet for any other write (the anchor archive).
    pub turn: u64,
}

/// loud-keeper: what a pool of wallets holding `balances` can pay, wants and
/// has too much of. A wallet always keeps `keeps` and can pay for its pool's
/// writes from `need` on ([`WalletNeeds`]); `levels` is the pool's `(floor,
/// ceiling)` (`None`: the funders) and the top-up level `plan_care`'s, half
/// way between them.
pub fn pool_money(
    balances: &[u64],
    levels: Option<(u64, u64)>,
    keeps: u64,
    need: u64,
) -> PoolMoney {
    let (floor, ceiling) = levels.unwrap_or((0, u64::MAX));
    let filled = floor / 2 + ceiling / 2;
    let sum = |f: &dyn Fn(u64) -> u64| balances.iter().map(|&b| f(b)).sum::<u64>();
    PoolMoney {
        wallets: balances.len(),
        can_pay: balances.iter().filter(|&&b| b >= need).count(),
        lamports: sum(&|b| b),
        spendable: sum(&|b| b.saturating_sub(keeps)),
        wants: sum(&|b| if b < floor { filled - b } else { 0 }),
        surplus: sum(&|b| if b > ceiling { b - filled } else { 0 }),
        filled: levels.map(|_| filled),
    }
}

/// Write locks of the Reveal the floor is priced at: the first reveal of a
/// province-bell writes the ArrivalSlot, the ArrivalDay and the payer (the
/// larger cost; every in-play Reveal of the M1 runs so far was one).
pub const REVEAL_FLOOR_WRITE_LOCKS: u8 = 3;

/// keeper-reserve: room for one version's fee in a floor that a single
/// write decides (0.001 SOL; an anchor of a devnet world costs 0.0003).
const FEE_ROOM: u64 = 1_000_000;

/// keeper-reserve: the least a pool's floor can be: what a wallet needs to
/// pay for one `kind` write (0 until the rent is read). Below it a wallet
/// that payer care leaves alone could not do its pool's work. A `spare`
/// (`send_spare_lamports`) no write touches, so the floor stands on it.
fn least_floor(kind: &str, rent: Option<&crate::rent::KeeperRent>, spare: u64) -> u64 {
    rent.map_or(0, |r| {
        crate::front::front(kind, Some(&r.sysvar)).max(spare)
            + r.sysvar.minimum_balance(0).unwrap_or(0)
            + FEE_ROOM
    })
}

/// The delay pool's floor: `keeper.toml`'s `delay_floor`, and at least what
/// one anchor archive takes from its payer.
pub fn delay_floor_for(cfg: &KeeperConfig, rent: Option<&crate::rent::KeeperRent>) -> u64 {
    let dearest = crate::front::DEAREST_TURN_KIND;
    cfg.delay_floor
        .max(least_floor(dearest, rent, cfg.send_spare_lamports))
}

/// The Reveal a keeper of `cfg` may have to pay for: a wide world's slot and
/// day are larger.
fn dearest_reveal(cfg: &KeeperConfig) -> &'static str {
    let wide = cfg.wide_rings > 0
        || ["expeditions", "wide-resolve", "wide-tickets"]
            .iter()
            .any(|r| cfg.has_role(r));
    if wide {
        "exp-reveal"
    } else {
        "reveal"
    }
}

/// The reveal pool's floor (`keeper.toml`'s `reveal_floor`, else
/// [`reveal_floor_priced`]), and at least what one Reveal takes.
pub fn reveal_floor_for(
    cfg: &KeeperConfig,
    budgets: &Budgets,
    rent: Option<&crate::rent::KeeperRent>,
) -> u64 {
    cfg.reveal_floor
        .unwrap_or_else(|| reveal_floor_priced(cfg, budgets, rent))
        .max(least_floor(
            dearest_reveal(cfg),
            rent,
            cfg.send_spare_lamports,
        ))
}

/// The reveal pool's floor `F_r` priced at the Reveal `budgets` requests.
/// CQ2-D: an MC season reprices it with
/// the v2 table (its larger `L(kind)`) when the keeper follows the ABI.
/// keeper-rent-floor: the ArrivalSlot and ArrivalDay rents at the
/// cluster's rate once the keeper has read it (`rent`), else at the
/// compile-time 5,080 lamports/byte (start-up, before the first read).
pub fn reveal_floor_priced(
    cfg: &KeeperConfig,
    budgets: &Budgets,
    rent: Option<&crate::rent::KeeperRent>,
) -> u64 {
    let reveal = budgets.get(fclient::abi::tag::REVEAL);
    let reveal_cost = fclient::fees::cost(
        reveal.cu_limit,
        1,
        REVEAL_FLOOR_WRITE_LOCKS,
        reveal.loaded_limit,
    );
    match rent {
        Some(r) => payers::reveal_floor_at(
            cfg.r99_reveals,
            cfg.reveal_pool.max(1),
            reveal_cost,
            crate::front::front(dearest_reveal(cfg), Some(&r.sysvar)),
        ),
        None => payers::reveal_floor(cfg.r99_reveals, cfg.reveal_pool.max(1), reveal_cost),
    }
}

/// keeper-reserve: what `keeper.toml` makes the wallets hold that no write
/// needs, one sentence per line of it (none: nothing is parked).
pub fn parked_words(
    cfg: &KeeperConfig,
    budgets: &Budgets,
    rent: &crate::rent::KeeperRent,
) -> Vec<String> {
    let sol = crate::health::sol;
    let mut v = vec![];
    // (a floor is topped up to one and a half times itself)
    let filled = |floor: u64| floor / 2 * 3;
    if let Some(floor) = cfg.reveal_floor {
        let enough = reveal_floor_priced(cfg, budgets, Some(rent));
        if floor > enough {
            v.push(format!(
                "reveal_floor = {floor} fills each march wallet to {} SOL where {} is enough for every march; without that line about {} SOL would pay for turns instead",
                sol(filled(floor)),
                sol(filled(enough)),
                sol((filled(floor) - filled(enough)) * cfg.reveal_pool as u64),
            ));
        }
    }
    if cfg.send_spare_lamports > 0 {
        v.push(format!(
            "send_spare_lamports = {} keeps {} SOL in every wallet that no write can use; each write now keeps back what it needs itself, so the line can go",
            cfg.send_spare_lamports,
            sol(cfg.send_spare_lamports),
        ));
    }
    v
}

impl Payers<Keypair> {
    /// Derives the pools of `cfg` from `master` with the canonical budgets
    /// table (`frontier-abi/vectors/budgets.json`). The reveal floor is
    /// `F_r` from R99 (§8.2) unless configured; ceilings are 2 × floor.
    pub fn new(master: &[u8; 32], cfg: &KeeperConfig) -> Result<Payers, PoolError> {
        Payers::with_budgets(master, cfg, &Budgets::canonical())
    }

    /// [`Payers::new`] with the budgets table the keeper sends with: the
    /// reveal floor's `fee(P_def, reveal)` is priced at the Reveal the
    /// keeper requests — its CU limit and `L(reveal)` from `budgets`
    /// (26,500 and 1,146,880 B on the canonical table) with
    /// [`REVEAL_FLOOR_WRITE_LOCKS`] — not at the §5.5 gate and the 1-MiB
    /// placeholder (integ-W6 review, W6-E F1: that floor ran ≈ 4,900
    /// lamports per payer low at R99 ≤ 150).
    pub fn with_budgets(
        master: &[u8; 32],
        cfg: &KeeperConfig,
        budgets: &Budgets,
    ) -> Result<Payers, PoolError> {
        Payers::with_budgets_keys(cfg, budgets, |pool, i| payers::derive(master, pool, i))
    }
}

impl<K: Signer> Payers<K> {
    /// [`Payers::with_budgets`] with each payer's signer from
    /// `key(pool_id, i)` instead of `fclient::payers::derive` (keeper-test-seam:
    /// tests pass `testkit::FakeSigner`, which holds no key). The same pools,
    /// sizes, floors and checks, built in the same order.
    pub fn with_budgets_keys(
        cfg: &KeeperConfig,
        budgets: &Budgets,
        mut key: impl FnMut(&str, u32) -> K,
    ) -> Result<Payers<K>, PoolError> {
        let fr = reveal_floor_for(cfg, budgets, None);
        Ok(Payers {
            reveal: Pool::new_with(
                REVEAL_POOL,
                cfg.reveal_pool,
                fr,
                fr.saturating_mul(2),
                cfg.dev,
                |i| key(REVEAL_POOL, i),
            )?,
            delay: Pool::new_with(
                DELAY_POOL,
                cfg.delay_pool,
                cfg.delay_floor,
                cfg.delay_floor.saturating_mul(2),
                cfg.dev,
                |i| key(DELAY_POOL, i),
            )?,
            funders: Funders::new_with(cfg.funders, cfg.dev, |i| key(payers::FUNDER_POOL, i))?,
            balances: HashMap::new(),
            incoming: HashMap::new(),
            refreshed_slot: None,
            extra: vec![],
        })
    }

    /// The pool a class draws from: W → reveal; D, N (and O in tests) → delay.
    pub fn pool(&self, class: Class) -> &Pool<K> {
        match class {
            Class::W => &self.reveal,
            _ => &self.delay,
        }
    }

    pub fn balance(&self, a: &Address) -> u64 {
        self.balances.get(a).copied().unwrap_or(0)
    }

    /// Every address a version can be paid from: the payers, the funders and
    /// the fixed payers ([`Self::extra`]).
    pub fn all_addresses(&self) -> Vec<Address> {
        let mut v = self.reveal.addresses();
        v.extend(self.delay.addresses());
        v.extend(self.funders.keys.iter().map(|k| k.pubkey()));
        v.extend(self.extra.iter().map(|k| k.pubkey()));
        v
    }

    /// Re-reads every balance.
    pub async fn refresh<P: ChainPort>(&mut self, port: &P, slot: u64) -> PortResult<()> {
        self.refresh_at_least(port, slot, 0).await
    }

    /// Re-reads balances from a context that includes a finalized care
    /// transfer. This is required before planning the next System transfer;
    /// a stale confirmed snapshot could otherwise repeat the same top-up.
    pub async fn refresh_at_least<P: ChainPort>(
        &mut self,
        port: &P,
        slot: u64,
        min_context_slot: u64,
    ) -> PortResult<()> {
        let keys = self.all_addresses();
        let got = port.accounts(&keys, min_context_slot).await?;
        for (k, a) in keys.iter().zip(got) {
            self.balances.insert(*k, a.map(|a| a.lamports).unwrap_or(0));
        }
        self.incoming.clear();
        self.refreshed_slot = Some(slot);
        Ok(())
    }

    /// One uniform draw for a version of a `class` write (OS CSPRNG).
    pub fn draw(&self, class: Class) -> &K {
        self.draw_with(class, &mut rand::rngs::OsRng)
    }

    pub fn draw_with<R: Rng + ?Sized>(&self, class: Class, rng: &mut R) -> &K {
        let bal = |a: &Address| self.balance(a);
        self.pool(class).draw(&bal, rng)
    }

    /// loud-keeper: each pool's money by the last read balances.
    ///
    /// keeper-reserve: a transfer counts in the wallet it goes to from the
    /// moment it is sent (it left the other one, [`Self::note_spend`]).
    /// Missing from both, a refill made the keeper `critical` until the last
    /// top-up had landed. Only a wallet that holds the money can pay.
    pub fn money(&self, needs: &WalletNeeds) -> Money {
        let of = |ks: &[K], levels, keeps, need| {
            let held: Vec<u64> = ks.iter().map(|k| self.balance(&k.pubkey())).collect();
            let coming = |k: &K| self.incoming.get(&k.pubkey()).copied().unwrap_or(0);
            let with: Vec<u64> = ks
                .iter()
                .zip(&held)
                .map(|(k, b)| b.saturating_add(coming(k)))
                .collect();
            PoolMoney {
                can_pay: held.iter().filter(|&&b| b >= need).count(),
                ..pool_money(&with, levels, keeps, need)
            }
        };
        let pool = |p: &Pool<K>, need| {
            let levels = Some((p.floor, p.ceiling));
            of(&p.keys, levels, needs.keeps, need)
        };
        let keeps = needs.funder_keeps;
        let need = keeps.saturating_add(fclient::fees::LAMPORTS_PER_SIGNATURE);
        Money {
            reveal: pool(&self.reveal, needs.march),
            delay: pool(&self.delay, needs.turn),
            funders: of(&self.funders.keys, None, keeps, need),
        }
    }

    /// Whether `a` is a wallet of the pool a class draws from.
    pub fn in_pool(&self, class: Class, a: &Address) -> bool {
        self.pool(class).keys.iter().any(|k| k.pubkey() == *a)
    }

    /// Payers above the floor (reported per bell; E5 criterion 4 for the reveal pool).
    pub fn effective_n(&self, class: Class) -> usize {
        let bal = |a: &Address| self.balance(a);
        self.pool(class).effective_n(&bal)
    }

    /// fix-keeper-care: whether `a` can pay `need` lamports by its last
    /// read balance (a payer never read yet is assumed able: the first care
    /// pass reads every balance).
    pub fn can_pay(&self, a: &Address, need: u64) -> bool {
        self.balances.get(a).is_none_or(|b| *b >= need)
    }

    /// One uniform draw (OS CSPRNG) among the `class` pool's payers that
    /// can pay `need` ([`Self::can_pay`]), those above the floor first;
    /// `None` when no payer can.
    ///
    /// keeper-reserve: a march is revealed as long as any wallet of the
    /// keeper can pay for it (§8.2: a keeper short of march wallets never
    /// stops sending W writes): when no march wallet can, a turn wallet
    /// does, then a funder. Never the other way round: a turn's writes do
    /// not touch the march wallets' money.
    pub fn draw_funded(&self, class: Class, need: u64) -> Option<&K> {
        let pool = self.pool(class);
        self.draw_from(&pool.keys, pool.floor, need).or_else(|| {
            if class != Class::W {
                return None;
            }
            self.draw_from(&self.delay.keys, self.delay.floor, need)
                .or_else(|| self.draw_from(&self.funders.keys, 0, need))
        })
    }

    fn draw_from<'k>(&self, keys: &'k [K], floor: u64, need: u64) -> Option<&'k K> {
        use rand::Rng as _;
        let able: Vec<&K> = keys
            .iter()
            .filter(|k| self.can_pay(&k.pubkey(), need))
            .collect();
        let above: Vec<&K> = able
            .iter()
            .copied()
            .filter(|k| self.balance(&k.pubkey()) >= floor)
            .collect();
        let from = if above.is_empty() { able } else { above };
        if from.is_empty() {
            return None;
        }
        Some(from[rand::rngs::OsRng.gen_range(0..from.len())])
    }

    /// Sets a cached balance (tests; the next refresh overwrites it).
    pub fn set_balance(&mut self, a: Address, lamports: u64) {
        self.balances.insert(a, lamports);
    }

    /// Debits a version's fee and the rent it may take until the next
    /// refresh. A balance never read stays unknown: taken for 0, the claim
    /// key could not pay for a second claim as long as the process ran.
    pub fn note_spend(&mut self, payer: &Address, lamports: u64) {
        if let Some(b) = self.balances.get_mut(payer) {
            *b = b.saturating_sub(lamports);
        }
    }

    /// keeper-reserve: `lamports` were sent to `to` (until the next refresh).
    pub fn note_incoming(&mut self, to: &Address, lamports: u64) {
        let b = self.incoming.entry(*to).or_default();
        *b = b.saturating_add(lamports);
    }

    /// The keypair of a payer or funder.
    pub fn keypair(&self, a: &Address) -> Option<&K> {
        self.reveal
            .keys
            .iter()
            .chain(self.delay.keys.iter())
            .chain(self.funders.keys.iter())
            .chain(self.extra.iter())
            .find(|k| k.pubkey() == *a)
    }

    /// Top-ups and sweeps for both pools (class N, at rest); a funder keeps
    /// `keep` lamports (its own rent-exempt minimum).
    pub fn care_plan(&self, keep: u64) -> Vec<Transfer> {
        payers::plan_care(
            &[&self.reveal, &self.delay],
            &self.funders,
            keep,
            &|a: &Address| self.balance(a),
            &mut rand::rngs::OsRng,
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rand::SeedableRng;

    fn cfg(dev: bool, reveal: usize, delay: usize) -> KeeperConfig {
        let mut c = KeeperConfig::new(
            Address::new_from_array([1; 32]),
            1,
            Address::new_from_array([2; 32]),
        );
        c.reveal_pool = reveal;
        c.delay_pool = delay;
        c.dev = dev;
        c
    }

    #[test]
    fn pool_minimums_hold_unless_dev() {
        let m = [3u8; 32];
        assert!(Payers::new(&m, &cfg(false, 150, 32)).is_ok());
        assert!(Payers::new(&m, &cfg(false, 149, 32)).is_err());
        assert!(Payers::new(&m, &cfg(false, 150, 31)).is_err());
        let mut c = cfg(false, 150, 32);
        c.funders = 3;
        assert!(Payers::new(&m, &c).is_err(), "≥ 4 funders");
        assert!(Payers::new(&m, &cfg(true, 4, 2)).is_ok());
        let p = Payers::new(&m, &cfg(false, 150, 32)).unwrap();
        // F_r = 3 × ⌈4,000 / 150⌉ × (rent(slot) 1,463,040 + rent(day) 1,137,920
        // + fee(2.0, cost(26,500, 1 sig, 3 locks, 1,146,880 B) = 28,400) 54,300)
        // = 81 × 2,655,260 (DESIGN §22.4's per-reveal front).
        let row = Budgets::canonical().get(fclient::abi::tag::REVEAL);
        assert_eq!(
            p.reveal.floor,
            fclient::payers::reveal_floor(
                4000,
                150,
                fclient::fees::cost(row.cu_limit, 1, 3, row.loaded_limit)
            ),
            "F_r prices the current executable's loaded bytes"
        );
        assert_eq!(p.reveal.ceiling, 2 * p.reveal.floor);
        assert_eq!(p.all_addresses().len(), 150 + 32 + 4);
    }

    /// keeper-rent-floor: once the cluster's rent is read, `F_r` prices the
    /// ArrivalSlot and ArrivalDay at that rate (5,080: unchanged; 6,960:
    /// higher); a configured `reveal_floor` is never repriced.
    #[test]
    fn reveal_floor_follows_the_cluster_rent() {
        use crate::rent::KeeperRent;
        let c = cfg(false, 150, 32);
        let b = Budgets::canonical();
        let none = reveal_floor_for(&c, &b, None);
        assert_eq!(
            reveal_floor_for(&c, &b, Some(&KeeperRent::at_rate(5_080))),
            none
        );
        let at6960 = reveal_floor_for(&c, &b, Some(&KeeperRent::at_rate(6_960)));
        // 3 × ⌈4,000 / 150⌉ = 81 fronts, each (1,463,040 + 1,137,920) × 6,960 / 5,080 higher in rent.
        assert_eq!(at6960 - none, 81 * (2_600_960 / 5_080 * (6_960 - 5_080)));
        let mut fixed = c.clone();
        fixed.reveal_floor = Some(8_000_000);
        assert_eq!(
            reveal_floor_for(&fixed, &b, Some(&KeeperRent::at_rate(6_960))),
            8_000_000
        );
    }

    /// keeper-reserve: a wallet at its floor can pay for one of the dearest
    /// writes of its pool, whatever `keeper.toml` says; a wide world's
    /// reveals are dearer.
    #[test]
    fn a_floor_covers_one_write_of_its_pool() {
        use crate::rent::KeeperRent;
        let r = KeeperRent::at_rate(5_080);
        let b = Budgets::canonical();
        let mut c = cfg(false, 150, 32);
        c.delay_floor = 10_000_000;
        assert_eq!(delay_floor_for(&c, None), 10_000_000);
        assert_eq!(
            delay_floor_for(&c, Some(&r)),
            31_861_760 + 650_240 + FEE_ROOM
        );
        c.delay_floor = 50_000_000;
        assert_eq!(delay_floor_for(&c, Some(&r)), 50_000_000);
        c.reveal_floor = Some(1);
        assert_eq!(
            reveal_floor_for(&c, &b, Some(&r)),
            2_600_960 + 650_240 + FEE_ROOM
        );
        c.reveal_floor = None;
        c.r99_reveals = 150;
        let ring = reveal_floor_for(&c, &b, Some(&r));
        c.wide_rings = 3;
        // Three reveals of the wide slot and day instead.
        assert_eq!(
            reveal_floor_for(&c, &b, Some(&r)) - ring,
            3 * (3_495_040 - 2_600_960)
        );
    }

    /// The floor follows the budgets table the keeper sends with (W6-E F1):
    /// the canonical Reveal row (26,500 CU, `L` 1,146,880 B), not the §5.5
    /// gate at the 1-MiB placeholder, and a `budgets_file` moves it.
    #[test]
    fn reveal_floor_is_priced_at_the_requested_reveal() {
        use fclient::budgets::Budget;
        use fclient::fees;
        use fclient::payers::{reveal_floor, R99_DEFAULT};
        let m = [3u8; 32];
        let canonical = Budgets::canonical().get(fclient::abi::tag::REVEAL);
        assert_eq!(canonical.cu_limit, 26_500);
        assert!(canonical.loaded_limit >= 1_146_880);
        let p = Payers::new(&m, &cfg(false, 150, 32)).unwrap();
        assert_eq!(
            p.reveal.floor,
            reveal_floor(
                R99_DEFAULT,
                150,
                fees::cost(canonical.cu_limit, 1, 3, canonical.loaded_limit)
            )
        );
        let placeholder = reveal_floor(
            R99_DEFAULT,
            150,
            fees::cost(26_000, 1, 2, fees::DEFAULT_LOADED_LIMIT),
        );
        assert_eq!(placeholder, 214_942_572, "the pre-fix floor");
        assert!(
            p.reveal.floor > placeholder,
            "canonical loaded data must be fully priced"
        );
        let mut b = Budgets::placeholder();
        b.set(
            fclient::abi::tag::REVEAL,
            Budget {
                cu_limit: 30_000,
                loaded_limit: 1_146_880,
            },
        );
        let q = Payers::with_budgets(&m, &cfg(false, 150, 32), &b).unwrap();
        assert_eq!(
            q.reveal.floor,
            reveal_floor(R99_DEFAULT, 150, fees::cost(30_000, 1, 3, 1_146_880))
        );
        assert!(q.reveal.floor > p.reveal.floor);
    }

    /// χ² over the delay pool: 32 payers, 32,000 draws, one below the floor.
    #[test]
    fn delay_pool_draws_are_uniform_and_skip_the_broke() {
        let m = [4u8; 32];
        let mut p = Payers::new(&m, &cfg(false, 150, 32)).unwrap();
        for k in p.all_addresses() {
            p.balances.insert(k, 1_000_000_000);
        }
        let broke = p.delay.keys[5].pubkey();
        p.balances.insert(broke, 0);
        let mut rng = rand::rngs::StdRng::seed_from_u64(7);
        let mut hits: HashMap<Address, u32> = HashMap::new();
        let n = 31 * 1_000;
        for _ in 0..n {
            *hits
                .entry(p.draw_with(Class::D, &mut rng).pubkey())
                .or_default() += 1;
        }
        assert!(!hits.contains_key(&broke));
        assert_eq!(hits.len(), 31);
        assert!(hits.keys().all(|k| p.delay.addresses().contains(k)));
        let e = n as f64 / 31.0;
        let chi2: f64 = hits.values().map(|&h| (h as f64 - e).powi(2) / e).sum();
        // 30 dof, p = 0.001 critical value 59.70.
        assert!(chi2 < 59.70, "χ² {chi2}");
        assert_eq!(p.effective_n(Class::D), 31);
        // W draws never come from the delay pool.
        for _ in 0..100 {
            let k = p.draw_with(Class::W, &mut rng).pubkey();
            assert!(p.reveal.addresses().contains(&k));
        }
    }
}
