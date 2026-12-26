//! Keeper payer pools (M1 contract §8.2, I-49; DESIGN §6.4).
//!
//! `payer_i = ed25519(sha256("PS-FRONTIER-PAYER-v1" ‖ master_seed ‖ pool_id ‖ le32(i)))`.
//! Two pools per keeper fleet: `reveal` (class W, N ≥ 150) and `delay`
//! (classes D and N, N ≥ 32); both refuse smaller sizes unless `dev`. Each
//! transaction version draws a payer **uniformly at random** from the pool's
//! payers above the floor (OS CSPRNG, no round-robin). The payer pays rent
//! and gets it back when the account closes, so a pool refills itself;
//! **≥ 4 funders** top payers up at rest and sweep the excess, never inside
//! a critical transaction.

use rand::Rng;
use sha2::{Digest, Sha256};
use solana_address::Address;
use solana_instruction::Instruction;
use solana_keypair::Keypair;
use solana_signer::Signer;

use crate::abi::{rent, size};
use crate::fees;

pub const DOMAIN: &[u8] = b"PS-FRONTIER-PAYER-v1";
pub const REVEAL_POOL: &str = "reveal";
pub const DELAY_POOL: &str = "delay";
pub const RELAY_POOL: &str = "relay";
pub const FUNDER_POOL: &str = "funder";
pub const MIN_REVEAL: usize = 150;
pub const MIN_DELAY: usize = 32;
pub const MIN_FUNDERS: usize = 4;
/// c4 v3 p99 reveals per bell for one fleet (CL-26 default until W1-D's run).
pub const R99_DEFAULT: u64 = 4_000;
/// Delay-pool floor default (§8.2).
pub const DELAY_FLOOR_DEFAULT: u64 = 500_000_000;
/// P_def = 2.0 in milli.
pub const P_DEF_MILLI: u64 = 2_000;
/// P_delay = 0.5 in milli.
pub const P_DELAY_MILLI: u64 = 500;

/// Derives payer `i` of `pool_id`.
pub fn derive(master_seed: &[u8; 32], pool_id: &str, i: u32) -> Keypair {
    let sk: [u8; 32] = Sha256::new()
        .chain_update(DOMAIN)
        .chain_update(master_seed)
        .chain_update(pool_id.as_bytes())
        .chain_update(i.to_le_bytes())
        .finalize()
        .into();
    Keypair::new_from_array(sk)
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum PoolError {
    TooSmall { pool: String, n: usize, min: usize },
    FloorAboveCeiling,
}

/// The reveal floor `F_r = 3 × ⌈R99 / N⌉ × (rent(slot) + rent(day) + fee(P_def, reveal))`
/// (≈ 0.215 SOL at R99 = 4,000, N = 150).
/// At the compile-time 5,080 lamports/byte; [`reveal_floor_at`] takes the
/// cluster's rents.
pub fn reveal_floor(r99: u64, n: usize, reveal_cost: u64) -> u64 {
    reveal_floor_at(
        r99,
        n,
        reveal_cost,
        rent(size::ARRIVAL_SLOT) + rent(size::ARRIVAL_DAY),
    )
}

/// `F_r` with `arrival_rents` = rent(slot) + rent(day) at the cluster's rate.
pub fn reveal_floor_at(r99: u64, n: usize, reveal_cost: u64, arrival_rents: u64) -> u64 {
    let per = arrival_rents + fees::fee_for(P_DEF_MILLI, reveal_cost);
    3 * r99.div_ceil(n.max(1) as u64) * per
}

/// A pool of derived payers with its balance band.
///
/// keeper-test-seam: generic over the payer's [`Signer`] so tests can run
/// the pool's draws and care with signers that hold no key. Production
/// pools are `Pool<Keypair>` (the default), built only by [`Pool::new`].
pub struct Pool<K = Keypair> {
    pub id: String,
    pub keys: Vec<K>,
    pub floor: u64,
    pub ceiling: u64,
}

impl Pool<Keypair> {
    /// `n` payers; refuses fewer than the pool's minimum unless `dev`.
    pub fn new(
        master_seed: &[u8; 32],
        id: &str,
        n: usize,
        floor: u64,
        ceiling: u64,
        dev: bool,
    ) -> Result<Pool, PoolError> {
        Pool::new_with(id, n, floor, ceiling, dev, |i| derive(master_seed, id, i))
    }
}

impl<K: Signer> Pool<K> {
    /// [`Pool::new`] with payer `i`'s signer from `key(i)` instead of
    /// [`derive`] (keeper-test-seam: tests pass signers that hold no key).
    /// The same size and band checks, then `key(0) … key(n − 1)` in order.
    pub fn new_with(
        id: &str,
        n: usize,
        floor: u64,
        ceiling: u64,
        dev: bool,
        key: impl FnMut(u32) -> K,
    ) -> Result<Pool<K>, PoolError> {
        let min = match id {
            REVEAL_POOL | RELAY_POOL => MIN_REVEAL,
            DELAY_POOL => MIN_DELAY,
            FUNDER_POOL => MIN_FUNDERS,
            _ => 1,
        };
        if n < min && !dev {
            return Err(PoolError::TooSmall {
                pool: id.into(),
                n,
                min,
            });
        }
        if floor > ceiling {
            return Err(PoolError::FloorAboveCeiling);
        }
        let keys = (0..n as u32).map(key).collect();
        Ok(Pool {
            id: id.into(),
            keys,
            floor,
            ceiling,
        })
    }

    pub fn addresses(&self) -> Vec<Address> {
        self.keys.iter().map(|k| k.pubkey()).collect()
    }

    /// The balance payer care fills a payer up to, and sweeps one down to.
    pub fn middle(&self) -> u64 {
        self.floor / 2 + self.ceiling / 2
    }

    /// Payers above the floor.
    pub fn eligible(&self, balance: &dyn Fn(&Address) -> u64) -> Vec<usize> {
        (0..self.keys.len())
            .filter(|&i| balance(&self.keys[i].pubkey()) >= self.floor)
            .collect()
    }

    /// Effective N (payers above the floor), reported per bell (E5 criterion 4).
    pub fn effective_n(&self, balance: &dyn Fn(&Address) -> u64) -> usize {
        self.eligible(balance).len()
    }

    /// One uniform draw among the payers above the floor. When none is
    /// above it the draw is over all payers: the keeper alerts but never
    /// stops sending W writes (I-49).
    pub fn draw<R: Rng + ?Sized>(&self, balance: &dyn Fn(&Address) -> u64, rng: &mut R) -> &K {
        let el = self.eligible(balance);
        if el.is_empty() {
            &self.keys[rng.gen_range(0..self.keys.len())]
        } else {
            &self.keys[el[rng.gen_range(0..el.len())]]
        }
    }

    /// Draw with the OS CSPRNG.
    pub fn draw_os(&self, balance: &dyn Fn(&Address) -> u64) -> &K {
        self.draw(balance, &mut rand::rngs::OsRng)
    }
}

/// A transfer the payer-care loop wants to send (class N, at rest).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Transfer {
    pub from: Address,
    pub to: Address,
    pub lamports: u64,
}

impl Transfer {
    pub fn instruction(&self) -> Instruction {
        crate::tx::transfer(self.from, self.to, self.lamports)
    }
}

/// Funders (≥ 4) that top up and receive sweeps, drawn at random.
pub struct Funders<K = Keypair> {
    pub keys: Vec<K>,
}

impl Funders<Keypair> {
    pub fn new(master_seed: &[u8; 32], n: usize, dev: bool) -> Result<Funders, PoolError> {
        Funders::new_with(n, dev, |i| derive(master_seed, FUNDER_POOL, i))
    }
}

impl<K: Signer> Funders<K> {
    /// [`Funders::new`] with funder `i`'s signer from `key(i)` (keeper-test-seam;
    /// see [`Pool::new_with`]).
    pub fn new_with(
        n: usize,
        dev: bool,
        key: impl FnMut(u32) -> K,
    ) -> Result<Funders<K>, PoolError> {
        if n < MIN_FUNDERS && !dev {
            return Err(PoolError::TooSmall {
                pool: FUNDER_POOL.into(),
                n,
                min: MIN_FUNDERS,
            });
        }
        Ok(Funders {
            keys: (0..n as u32).map(key).collect(),
        })
    }
}

/// A funder that cannot pay a whole top-up gives what it has left, but not
/// less than this (0.001 SOL).
pub const LEAST_PART_TOP_UP: u64 = 1_000_000;

/// Payer care for all pools at once: every payer below its pool's floor is
/// topped up to the band's middle from a random funder that can afford it;
/// every payer above its ceiling sweeps down to the middle into a random
/// funder.
///
/// keeper-reserve: when the funders cannot fill everybody,
/// - the next top-up goes to the pool with the smaller share of its payers
///   filled (the first of `pools` on a tie). One pool after the other let
///   150 march wallets empty the funders before the 32 wallets that pay for
///   every turn got their first lamport;
/// - a funder that cannot pay a whole top-up gives what it has left instead
///   of keeping it;
/// - a funder keeps `keep` lamports, its own rent-exempt minimum: the
///   runtime refuses a transfer that leaves it less.
pub fn plan_care<K: Signer, R: Rng + ?Sized>(
    pools: &[&Pool<K>],
    funders: &Funders<K>,
    keep: u64,
    balance: &dyn Fn(&Address) -> u64,
    rng: &mut R,
) -> Vec<Transfer> {
    const FEE: u64 = fees::LAMPORTS_PER_SIGNATURE;
    let mut left: Vec<u64> = funders
        .keys
        .iter()
        .map(|k| balance(&k.pubkey()).saturating_sub(keep))
        .collect();
    let mut out = vec![];
    // Per pool: the payers below the floor (the last one first) and how many
    // are at or above it.
    let mut low: Vec<Vec<(Address, u64)>> = vec![];
    let mut filled: Vec<usize> = vec![];
    for pool in pools {
        let (mut l, mut n) = (vec![], 0);
        for k in pool.keys.iter().rev() {
            let a = k.pubkey();
            let b = balance(&a);
            if b < pool.floor {
                l.push((a, b));
                continue;
            }
            n += 1;
            if b > pool.ceiling && !funders.keys.is_empty() {
                let f = funders.keys[rng.gen_range(0..funders.keys.len())].pubkey();
                out.push(Transfer {
                    from: a,
                    to: f,
                    lamports: b - pool.middle(),
                });
            }
        }
        low.push(l);
        filled.push(n);
    }
    while let Some(i) = (0..pools.len())
        .filter(|&i| !low[i].is_empty())
        .min_by_key(|&i| (filled[i] as u64 * 1_000_000) / pools[i].keys.len() as u64)
    {
        let (to, b) = low[i].pop().expect("not empty");
        let need = pools[i].middle() - b;
        let start = rng.gen_range(0..left.len().max(1));
        let whole = (0..left.len())
            .map(|off| (start + off) % left.len())
            .find(|&fi| left[fi] >= need.saturating_add(FEE));
        let (fi, lamports) = match whole {
            Some(fi) => (fi, need),
            None => {
                let Some(fi) = (0..left.len()).max_by_key(|&fi| left[fi]) else {
                    break; // no funder at all
                };
                let part = left[fi].saturating_sub(FEE);
                if part < LEAST_PART_TOP_UP {
                    continue; // (a payer further on may need less)
                }
                (fi, part)
            }
        };
        left[fi] -= lamports + FEE;
        if b + lamports >= pools[i].floor {
            filled[i] += 1;
        }
        out.push(Transfer {
            from: funders.keys[fi].pubkey(),
            to,
            lamports,
        });
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use rand::SeedableRng;

    #[test]
    fn derivation_is_stable_and_pool_sizes_enforced() {
        let m = [7u8; 32];
        assert_eq!(
            derive(&m, REVEAL_POOL, 3).pubkey(),
            derive(&m, REVEAL_POOL, 3).pubkey()
        );
        assert_ne!(
            derive(&m, REVEAL_POOL, 3).pubkey(),
            derive(&m, DELAY_POOL, 3).pubkey()
        );
        assert!(matches!(
            Pool::new(&m, REVEAL_POOL, 149, 1, 2, false),
            Err(PoolError::TooSmall { .. })
        ));
        assert!(Pool::new(&m, REVEAL_POOL, 10, 1, 2, true).is_ok());
        assert!(matches!(
            Pool::new(&m, DELAY_POOL, 31, 1, 2, false),
            Err(PoolError::TooSmall { .. })
        ));
        assert!(Funders::new(&m, 3, false).is_err());
    }

    #[test]
    fn reveal_floor_matches_the_contract() {
        // §8.2: F_r ≈ 0.215 SOL at R99 = 4,000, N = 150, Reveal at 26k and 1 MiB.
        let f = reveal_floor(
            R99_DEFAULT,
            150,
            fees::cost(26_000, 1, 2, fees::DEFAULT_LOADED_LIMIT),
        );
        assert_eq!(f, 214_942_572);
    }

    #[test]
    fn draws_are_uniform_over_eligible_payers() {
        let m = [1u8; 32];
        let pool = Pool::new(&m, REVEAL_POOL, 150, 100, 1_000, false).unwrap();
        let broke = pool.keys[0].pubkey();
        let bal = |a: &Address| if *a == broke { 0 } else { 500 };
        let mut rng = rand::rngs::StdRng::seed_from_u64(42);
        let mut hits = vec![0u32; 150];
        let n = 149 * 200;
        for _ in 0..n {
            let k = pool.draw(&bal, &mut rng).pubkey();
            let i = pool.keys.iter().position(|x| x.pubkey() == k).unwrap();
            hits[i] += 1;
        }
        assert_eq!(hits[0], 0, "a payer below the floor is never drawn");
        // χ² over 149 cells, 148 dof: p = 0.001 critical value ≈ 209.
        let e = n as f64 / 149.0;
        let chi2: f64 = hits[1..].iter().map(|&h| (h as f64 - e).powi(2) / e).sum();
        assert!(chi2 < 209.0, "χ² {chi2}");
        assert_eq!(pool.effective_n(&bal), 149);
    }

    #[test]
    fn care_tops_up_and_sweeps() {
        let m = [2u8; 32];
        let pool = Pool::new(&m, DELAY_POOL, 32, 100, 300, false).unwrap();
        let fund = Funders::new(&m, 4, false).unwrap();
        let low = pool.keys[0].pubkey();
        let high = pool.keys[1].pubkey();
        let funders: Vec<Address> = fund.keys.iter().map(|k| k.pubkey()).collect();
        let bal = |a: &Address| {
            if *a == low {
                10
            } else if *a == high {
                1_000
            } else if funders.contains(a) {
                1_000_000
            } else {
                200
            }
        };
        let plan = plan_care(
            &[&pool],
            &fund,
            0,
            &bal,
            &mut rand::rngs::StdRng::seed_from_u64(1),
        );
        assert_eq!(plan.len(), 2);
        assert!(plan
            .iter()
            .any(|t| t.to == low && t.lamports == 190 && funders.contains(&t.from)));
        assert!(plan
            .iter()
            .any(|t| t.from == high && t.lamports == 800 && funders.contains(&t.to)));
    }

    /// A signer that holds no key (PR CI runs this crate's lib tests).
    struct Named(Address);
    impl Signer for Named {
        fn try_pubkey(&self) -> Result<Address, solana_signer::SignerError> {
            Ok(self.0)
        }
        fn try_sign_message(
            &self,
            _: &[u8],
        ) -> Result<solana_signature::Signature, solana_signer::SignerError> {
            unreachable!("the planner signs nothing")
        }
        fn is_interactive(&self) -> bool {
            false
        }
    }

    fn named(pool: u8) -> impl FnMut(u32) -> Named {
        move |i| {
            let mut a = [pool; 32];
            a[..4].copy_from_slice(&i.to_le_bytes());
            Named(Address::new_from_array(a))
        }
    }

    /// Money for part of the wallets: both pools get the same share, a
    /// funder's last money is used, and it keeps its own rent minimum.
    #[test]
    fn short_care_fills_every_pool_alike_and_uses_the_last_money() {
        const SOL: u64 = 1_000_000_000;
        const KEEP: u64 = 329_600;
        let march =
            Pool::new_with(REVEAL_POOL, 150, SOL / 25, 2 * SOL / 25, false, named(1)).unwrap();
        let turns =
            Pool::new_with(DELAY_POOL, 32, SOL / 20, 2 * SOL / 20, false, named(2)).unwrap();
        let fund = Funders::new_with(4, false, named(3)).unwrap();
        // 150 × 0.06 + 32 × 0.075 = 11.4 SOL wanted, 6 SOL there.
        let each = 3 * SOL / 2;
        let bal = |a: &Address| {
            if fund.keys.iter().any(|k| k.0 == *a) {
                each
            } else {
                0
            }
        };
        let mut rng = rand::rngs::StdRng::seed_from_u64(7);
        let plan = plan_care(&[&march, &turns], &fund, KEEP, &bal, &mut rng);
        let filled = |p: &Pool<Named>| {
            plan.iter()
                .filter(|t| t.lamports >= p.floor && p.keys.iter().any(|k| k.0 == t.to))
                .count()
        };
        let (m, t) = (filled(&march), filled(&turns));
        assert!(
            (m as f64 / 150.0 - t as f64 / 32.0).abs() < 0.05,
            "march {m} of 150, turns {t} of 32"
        );
        assert!(t >= 15, "{t}");
        // Every funder gave all but its minimum and less than one part.
        for f in &fund.keys {
            let gave: u64 = plan
                .iter()
                .filter(|t| t.from == f.0)
                .map(|t| t.lamports + fees::LAMPORTS_PER_SIGNATURE)
                .sum();
            assert!(gave <= each - KEEP);
            assert!(each - KEEP - gave < LEAST_PART_TOP_UP + fees::LAMPORTS_PER_SIGNATURE);
        }
        // Nobody is topped up twice in one plan.
        let mut to: Vec<Address> = plan.iter().map(|t| t.to).collect();
        to.sort();
        to.dedup();
        assert_eq!(to.len(), plan.len());
        // No money: no transfer.
        let none = |_: &Address| KEEP;
        assert!(plan_care(&[&march, &turns], &fund, KEEP, &none, &mut rng).is_empty());
    }
}
