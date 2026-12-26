//! Discovery of land objects from the program's transaction feed (M1
//! contract §6, §8.1 `feed`).
//!
//! The chain is the state: every duty reads the accounts themselves before
//! it plans a write. The PS2 records of **successful** transactions only
//! tell the keeper *which* accounts exist, since `ChainPort` has no
//! program-account scan:
//!
//! | record | what it adds |
//! |---|---|
//! | `JOIN` | citizen → (wallet, faction) |
//! | `TICKET` | the citizen has an open ticket (`ticket_bell`, n) |
//! | `SETTLE` fresh / displace | the holding `(P, Q, site)` exists |
//! | `EXPLORE` | the host's holding has an explore record to settle |
//! | `RELEASE` | the holding is gone: its hosts may be stranded |
//! | `TRANSIT_SETTLED` with a `pool_owed` delta | the holding owes the pool |
//! | `PROVINCE_OPEN` | the province exists (stranded-host scan) |
//!
//! A restarted keeper re-reads the feed from the start (cursor 0): the
//! index is small and rebuilt, never trusted over the chain.

use fclient::ix::CitizenAt;
use std::collections::{BTreeMap, BTreeSet};

use solana_address::Address;

use fclient::addr::{Addresses, SeedKind};
use fclient::ports::{ChainPort, Cursor, PortResult};
use frontier_abi::log::{self as plog, Kind};

/// Pages read per tick at most (catch-up after a restart spreads over ticks).
/// Feed pages one tick reads (a restart re-reads the feed from cursor 0).
pub const PAGES_PER_TICK: usize = 8;

/// An open ticket as its TICKET record announced it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct TicketRec {
    pub ticket_bell: u32,
    pub n: u8,
    /// Slot of the TICKET record.
    pub slot: u64,
}

#[derive(Default)]
pub struct LandIndex {
    pub cursor: Cursor,
    /// Sticky unsupported/provenance failure; never interpreted as no work.
    pub feed: crate::feedguard::FeedGuard,
    /// citizen address → (wallet, faction) from JOIN; for a ⑳ NFT-resident
    /// Citizen, (Core asset, faction) from RESIDENT_JOINED (kind 130).
    pub citizens: BTreeMap<Address, (Address, u8)>,
    /// Citizens with a ticket filed and not yet seen ended.
    pub tickets: BTreeMap<Address, TicketRec>,
    /// Holdings `(P, Q, site)` founded (fresh or displace).
    pub holdings: BTreeSet<(i16, i16, u8)>,
    /// world4-research-driver: first homes `(P, Q, site)` placed by PlaceHome (HOME_PLACED, kind 17 — no SETTLE
    /// record). Read by the `research` role only (its villages), so every other duty reads what it read before.
    pub homes_placed: BTreeSet<(i16, i16, u8)>,
    /// Holdings with an explore record filed (by host id → holding).
    pub explores: BTreeSet<Address>,
    /// Holdings released (RELEASE) and not yet swept of stranded hosts.
    pub released: BTreeSet<(i16, i16, u8)>,
    /// Holdings with a positive `pool_owed` delta seen.
    pub owes: BTreeSet<Address>,
    /// Provinces opened.
    pub provinces: BTreeSet<(i16, i16)>,
    /// P9: wide provinces `(P, Q)` named by an accounted PSW1 record (the `wide-resolve` role's set).
    pub wide_provinces: BTreeSet<(i64, i64)>,
    /// devnet-territory-dev (`playable-lane`): the wide provinces named by a
    /// SUCCESSFUL WideClaimTile (0xDA op 7) of this program in the feed —
    /// the provinces that may hold a territory record (the `territory`
    /// role's decay and conquest candidates; [`crate::territory::claimed_provinces`]).
    /// A hint only: the role reads each record before it plans.
    pub territory_provinces: BTreeSet<(i64, i64)>,
    /// Records ingested, by kind (status).
    pub counts: BTreeMap<&'static str, u64>,
    /// Records that did not decode.
    pub bad: u64,
}

fn fld<'a>(r: &plog::Record<'a>, name: &str) -> Option<&'a [u8]> {
    if let Some((o, w)) = plog::field(r.kind, name, false) {
        return r.key.get(o..o + w);
    }
    let (o, w) = plog::field(r.kind, name, true)?;
    r.payload.get(o..o + w)
}

fn le_u64(b: &[u8]) -> u64 {
    let mut a = [0u8; 8];
    a[..b.len().min(8)].copy_from_slice(&b[..b.len().min(8)]);
    u64::from_le_bytes(a)
}

fn le_i32(b: &[u8]) -> i32 {
    i32::from_le_bytes(b.try_into().unwrap_or([0; 4]))
}

impl LandIndex {
    /// The wallet and faction of `citizen`, trusted only when the wallet's
    /// canonical Citizen address is `citizen`; otherwise (or when unknown)
    /// read from the Citizen account and checked the same way (wave-3
    /// review, W3-C: a feed record alone never names a displaced holder).
    ///
    /// ⑳: the answer is the Citizen as the program names it
    /// ([`fclient::ix::CitizenAt`]: its address and JoinShard index), so
    /// an NFT-resident Citizen (zero `WALLET`) is named at its resident
    /// ID's address, never at the zero wallet's.
    pub async fn citizen_of<P: ChainPort>(
        &mut self,
        port: &P,
        addrs: &Addresses,
        citizen: &Address,
    ) -> PortResult<Option<(CitizenAt, u8)>> {
        if let Some(&(w, f)) = self.citizens.get(citizen) {
            if addrs.citizen(&w) == *citizen {
                return Ok(Some((CitizenAt::wallet(addrs, &w), f)));
            }
            if addrs.resident_citizen(&w) == *citizen {
                return Ok(Some((CitizenAt::resident(addrs, &w), f)));
            }
        }
        let got = port.accounts(&[*citizen], 0).await?;
        let acct = got
            .first()
            .and_then(|a| a.as_ref())
            .filter(|a| a.owner == addrs.program);
        let hc = acct.and_then(|a| {
            let c = fclient::decode::Citizen::decode(&a.data).ok()?;
            let at = CitizenAt::of_account(addrs, citizen, &a.data)?;
            Some((c, at))
        });
        match hc {
            Some((c, at)) => {
                let key = c.resident_asset.unwrap_or(c.wallet);
                self.citizens.insert(*citizen, (key, c.faction));
                Ok(Some((at, c.faction)))
            }
            None => {
                self.citizens.remove(citizen);
                Ok(None)
            }
        }
    }

    /// Reads new feed records (at most a few pages per tick).
    pub async fn pull<P: ChainPort>(&mut self, port: &P, addrs: &Addresses) -> PortResult<usize> {
        self.feed.check()?;
        self.feed.begin_pull();
        let mut n = 0;
        for _ in 0..PAGES_PER_TICK {
            let page = port.feed(self.cursor).await?;
            if page.is_empty() {
                self.feed.caught_up();
                break;
            }
            n += self.ingest_page(&page, addrs);
            self.feed.check()?;
        }
        Ok(n)
    }

    /// Ingests one feed page read at this index's cursor (the keeper reads
    /// a page once for both indexes when their cursors agree, W6T-2).
    pub fn ingest_page(&mut self, page: &[fclient::ports::TxRecord], addrs: &Addresses) -> usize {
        let mut n = 0;
        if self.feed.blocked().is_some() {
            return 0;
        }
        self.feed.begin_pull();
        let scope = crate::feedguard::WideScope::of(addrs);
        for tx in page {
            if tx.seq <= self.cursor.0 {
                continue;
            }
            if tx.err.is_some() {
                self.cursor = Cursor(tx.seq);
                continue;
            }
            let bodies = match crate::feedguard::bodies_scoped(tx, &addrs.program, scope.as_ref()) {
                Ok(bodies) => bodies,
                Err(reason) => {
                    self.bad += 1;
                    self.feed.block(tx, reason);
                    break;
                }
            };
            // (P8: PSW1 records accounted for, never applied to this index)
            self.feed.account_wide(&bodies.wide);
            self.wide_provinces
                .extend(bodies.wide_provinces.iter().copied());
            #[cfg(feature = "playable-lane")]
            self.territory_provinces
                .extend(crate::territory::claimed_provinces(tx, &addrs.program));
            // (P10: an expedition's settlement may raise its rim Holding's `pool_owed` with no TRANSIT_SETTLED)
            for f in &bodies.expedition {
                if let crate::feedguard::ExpeditionFact::Settled { holding, .. }
                | crate::feedguard::ExpeditionFact::Failure { holding, .. } = f
                {
                    self.owes.insert(*holding);
                }
            }
            for b in bodies.ps2 {
                self.ingest(&b, tx.slot, addrs);
                n += 1;
            }
            self.cursor = Cursor(tx.seq);
        }
        n
    }

    /// Ingests one PS2 body.
    pub fn ingest(&mut self, body: &[u8], slot: u64, addrs: &Addresses) {
        if !self.feed.accept_version(body, self.cursor.0, slot) {
            return;
        }
        // ABI v2 (R-22): MC kinds (80–88) are counted, not refused. The
        // index keeps no owner per Holding (the keeper reads the Holding
        // itself before every write), so a capture's change of owner
        // leaves nothing stale here; only a Free City capture (outcome 2)
        // founds a Holding, which joins `holdings` like a SETTLE does.
        // ⑳ RESIDENT_JOINED (kind 130): an NFT-resident Citizen's start,
        // keyed by its resident ID. Trusted only when the key is the
        // asset's resident ID (§3.3: a reader recomputes every keyed
        // address it trusts).
        if body.get(1) == Some(&(frontier_abi::v2::log::CqKind::RESIDENT_JOINED as u8)) {
            *self.counts.entry("RESIDENT_JOINED").or_default() += 1;
            match resident_joined(body, addrs) {
                Some((c, asset, faction)) => {
                    self.citizens.insert(c, (asset, faction));
                }
                None => self.bad += 1,
            }
            return;
        }
        if body
            .get(1)
            .is_some_and(|k| *k >= fclient::abi::kind::SIEGE_DECLARED)
        {
            *self.counts.entry("MC").or_default() += 1;
            if let Some(fclient::conquest::CqLog {
                event:
                    fclient::conquest::CqEvent::CaptureSettled {
                        p,
                        q,
                        site,
                        outcome,
                        ..
                    },
                ..
            }) = fclient::conquest::parse(body)
            {
                if outcome == 2 {
                    self.holdings.insert((p as i16, q as i16, site));
                }
            }
            return;
        }
        let Ok(r) = plog::decode(body) else {
            self.bad += 1;
            return;
        };
        *self.counts.entry(r.kind.spec().name).or_default() += 1;
        let pqs = |r: &plog::Record| -> Option<(i16, i16, u8)> {
            Some((
                le_i32(fld(r, "p")?) as i16,
                le_i32(fld(r, "q")?) as i16,
                *fld(r, "site")?.first()?,
            ))
        };
        match r.kind {
            Kind::JOIN => {
                let (Some(tag), Some(wallet), Some(f)) = (
                    fld(&r, "citizen_tag15"),
                    fld(&r, "wallet"),
                    fld(&r, "faction"),
                ) else {
                    return;
                };
                let c = addrs.of(SeedKind::Citizen, tag);
                let w = Address::new_from_array(wallet.try_into().unwrap_or([0; 32]));
                // The key must be the wallet's canonical Citizen (§3.3: a
                // reader recomputes every keyed address it trusts).
                if addrs.citizen(&w) != c {
                    self.bad += 1;
                    return;
                }
                self.citizens.insert(c, (w, f[0]));
            }
            Kind::TICKET => {
                let (Some(tag), Some(tb), Some(n)) = (
                    fld(&r, "citizen_tag15"),
                    fld(&r, "ticket_bell"),
                    fld(&r, "n"),
                ) else {
                    return;
                };
                let c = addrs.of(SeedKind::Citizen, tag);
                self.tickets.insert(
                    c,
                    TicketRec {
                        ticket_bell: le_u64(tb) as u32,
                        n: n[0],
                        slot,
                    },
                );
            }
            Kind::SETTLE => {
                let Some(k) = pqs(&r) else { return };
                let outcome = fld(&r, "outcome").and_then(|o| o.first().copied());
                if matches!(
                    outcome,
                    Some(plog::settle_outcome::FRESH) | Some(plog::settle_outcome::DISPLACE)
                ) {
                    self.holdings.insert(k);
                    self.released.remove(&k);
                }
            }
            Kind::EXPLORE => {
                let Some(h) = fld(&r, "host_id") else { return };
                if let Ok(a) = addrs.holding_of_host(le_u64(h)) {
                    self.explores.insert(a);
                }
            }
            Kind::HOME_PLACED => {
                if let Some(k) = pqs(&r) {
                    self.homes_placed.insert(k);
                }
            }
            Kind::RELEASE => {
                if let Some(k) = pqs(&r) {
                    self.holdings.remove(&k);
                    self.released.insert(k);
                }
            }
            Kind::TRANSIT_SETTLED => {
                let (Some(h), Some(d)) = (fld(&r, "host_id"), fld(&r, "pool_owed_delta")) else {
                    return;
                };
                if le_u64(d) > 0 {
                    if let Ok(a) = addrs.holding_of_host(le_u64(h)) {
                        self.owes.insert(a);
                    }
                }
            }
            Kind::PROVINCE_OPEN => {
                if let (Some(p), Some(q)) = (fld(&r, "p"), fld(&r, "q")) {
                    self.provinces.insert((le_i32(p) as i16, le_i32(q) as i16));
                }
            }
            _ => {}
        }
    }
}

/// `(citizen, asset, faction)` of a RESIDENT_JOINED body whose key is its
/// asset's resident ID (`None` otherwise, or when it does not decode).
fn resident_joined(body: &[u8], addrs: &Addresses) -> Option<(Address, Address, u8)> {
    let r = frontier_abi::v2::log::decode(body).ok()?;
    let k = r.kind;
    let field = |name: &str| -> Option<&[u8]> {
        let (o, w) = frontier_abi::v2::log::field(k, name, true)?;
        r.payload.get(o..o + w)
    };
    let asset: [u8; 32] = field("asset")?.try_into().ok()?;
    let faction = *field("faction")?.first()?;
    if r.key != frontier_abi::resident_citizen::resident_tag15(&asset) {
        return None;
    }
    let asset = Address::new_from_array(asset);
    Some((addrs.resident_citizen(&asset), asset, faction))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn body(kind: Kind, key: &[u8], payload: &[u8]) -> Vec<u8> {
        let mut b = vec![0u8; 512];
        let n = plog::write_body(kind, 5, key, payload, &mut b).unwrap();
        b.truncate(n);
        b.push(0); // no links
        b
    }

    /// ⑳: literal addresses only (no key is generated, derived or
    /// signed; the Season address is written in, not derived).
    fn literal_addrs() -> Addresses {
        Addresses {
            program: Address::new_from_array([0x11; 32]),
            season_id: 7,
            season: Address::new_from_array([0x22; 32]),
            bump: 255,
        }
    }

    fn resident_joined(key: &[u8; 15], asset: &[u8; 32], faction: u8) -> Vec<u8> {
        let mut payload = asset.to_vec();
        payload.extend_from_slice(&[faction, 3]);
        payload.extend_from_slice(&2u32.to_le_bytes());
        payload.extend_from_slice(&40u32.to_le_bytes());
        let mut b = vec![0u8; 256];
        let n = frontier_abi::v2::log::write_body(
            frontier_abi::v2::log::AnyKind::Cq(frontier_abi::v2::log::CqKind::RESIDENT_JOINED),
            40,
            key,
            &payload,
            &mut b,
        )
        .unwrap();
        b.truncate(n);
        b.push(0); // no links
        b
    }

    #[test]
    fn resident_joined_feeds_the_index_at_the_resident_address() {
        let a = literal_addrs();
        let asset = [0x5a; 32];
        let tag = frontier_abi::resident_citizen::resident_tag15(&asset);
        let mut ix = LandIndex::default();
        ix.ingest(&resident_joined(&tag, &asset, 4), 1, &a);
        let c = a.resident_citizen(&Address::new_from_array(asset));
        assert_eq!(
            ix.citizens.get(&c),
            Some(&(Address::new_from_array(asset), 4))
        );
        // Never at the zero wallet's or at the asset-as-wallet's address.
        assert!(!ix
            .citizens
            .contains_key(&a.citizen(&Address::new_from_array([0; 32]))));
        assert!(!ix
            .citizens
            .contains_key(&a.citizen(&Address::new_from_array(asset))));
        assert_eq!(ix.bad, 0);
        // A key that is not the asset's resident ID is refused.
        let mut forged = LandIndex::default();
        forged.ingest(&resident_joined(&[9; 15], &asset, 4), 2, &a);
        assert!(forged.citizens.is_empty());
        assert_eq!(forged.bad, 1);
    }

    #[test]
    fn records_feed_the_index() {
        let a = Addresses::new(Address::new_from_array([9; 32]), 3);
        let mut ix = LandIndex::default();
        let wallet = Address::new_from_array([4; 32]);
        let tag = fclient::addr::citizen_tag15(&wallet.to_bytes());
        let mut join = wallet.to_bytes().to_vec();
        join.extend_from_slice(&[2, 1]);
        join.extend_from_slice(&[0; 32]);
        join.extend_from_slice(&0i64.to_le_bytes());
        ix.ingest(&body(Kind::JOIN, &tag, &join), 1, &a);
        let c = a.citizen(&wallet);
        assert_eq!(ix.citizens.get(&c), Some(&(wallet, 2)));
        let mut t = 77u32.to_le_bytes().to_vec();
        t.push(2);
        t.extend_from_slice(&[0; 15 + 8 + 32]);
        ix.ingest(&body(Kind::TICKET, &tag, &t), 9, &a);
        assert_eq!(ix.tickets[&c].ticket_bell, 77);
        assert_eq!(ix.tickets[&c].n, 2);
        let mut key = (-2i32).to_le_bytes().to_vec();
        key.extend_from_slice(&3i32.to_le_bytes());
        key.push(4);
        let mut s = vec![plog::settle_outcome::FRESH];
        s.extend_from_slice(&[0; 8 + 8 + 8 + 1 + 8 + 4]);
        ix.ingest(&body(Kind::SETTLE, &key, &s), 10, &a);
        assert!(ix.holdings.contains(&(-2, 3, 4)));
        ix.ingest(&body(Kind::RELEASE, &key, &[0; 8]), 11, &a);
        assert!(!ix.holdings.contains(&(-2, 3, 4)));
        assert!(ix.released.contains(&(-2, 3, 4)));
        let host = fclient::addr::host_id(-2, 3, 4, 0, 1).unwrap();
        let mut ex = vec![0u8; 4 + 4 + 1 + 2];
        ex[8] = 1;
        ix.ingest(&body(Kind::EXPLORE, &host.to_le_bytes(), &ex), 12, &a);
        assert!(ix.explores.contains(&a.holding(-2, 3, 4)));
        // world4-research-driver: a PlaceHome's HOME_PLACED names the first home for the `research` role only
        let mut hk = 5i32.to_le_bytes().to_vec();
        hk.extend_from_slice(&(-1i32).to_le_bytes());
        hk.push(2);
        let held = ix.holdings.clone();
        ix.ingest(&body(Kind::HOME_PLACED, &hk, &[0; 8 + 1 + 8 + 32]), 12, &a);
        assert!(ix.homes_placed.contains(&(5, -1, 2)));
        assert_eq!(ix.holdings, held, "every other duty's holdings unchanged");
        ix.ingest(&[1, 2, 3], 13, &a);
        assert_eq!(ix.bad, 1);
        // A JOIN whose wallet is not the key's citizen is refused (a forged
        // record must not overwrite the real one).
        let thief = Address::new_from_array([5; 32]);
        let mut forged = thief.to_bytes().to_vec();
        forged.extend_from_slice(&[2, 1]);
        forged.extend_from_slice(&[0; 32]);
        forged.extend_from_slice(&0i64.to_le_bytes());
        ix.ingest(&body(Kind::JOIN, &tag, &forged), 14, &a);
        assert_eq!(ix.citizens.get(&c), Some(&(wallet, 2)));
        assert_eq!(ix.bad, 2);
    }
}
