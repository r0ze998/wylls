//! ⑭ R2 on the page (world4-centre): the S1 module's centre-aware exports
//! `generate_province_in`, `plan_path_in` and `path_cost_in`. Their input is
//! the older export's followed by one borsh `bool` (the season's conquest
//! byte 81 = `CENTRE_FREE`). Pinned here, through the frame protocol:
//! - `false` answers the older export byte for byte (a season with the
//!   centre — world 3 — sees nothing new);
//! - `true` answers `terrain::generate_province_in(.., true)`: (0,0) is the
//!   land the program's OpenProvince writes in a centre-free season, every
//!   other province is unchanged;
//! - the planner walks that land: a route over (0,0) is priced by the
//!   centre-free terrain, and `path_cost_in` accepts what `plan_path_in` plans.
#![cfg(feature = "s1")]

use borsh::BorshDeserialize;
use frontier_wasm::api::*;
use frontier_wasm::{call, Answer, BAD_INPUT, OK};
use permutation_rules::frontier::geometry::{self, ProvinceCoord};
use permutation_rules::frontier::terrain;
use permutation_rules::hex::Hex;
use permutation_rules::units::UnitType;

type Export = unsafe extern "C" fn(*const u8, usize) -> *mut u8;

fn seed_of(ring: u32) -> [u8; 32] {
    let mut s = [0u8; 32];
    s[..4].copy_from_slice(&ring.to_le_bytes());
    s[4..8].copy_from_slice(b"PSFW");
    s
}

fn seeds(rings: u32) -> Vec<RingSeed> {
    (0..=rings)
        .map(|ring| RingSeed {
            ring,
            seed: seed_of(ring),
        })
        .collect()
}

fn enc<T: borsh::BorshSerialize>(v: &T) -> Vec<u8> {
    borsh::to_vec(v).expect("encode")
}

fn go(f: Export, input: &[u8]) -> Answer {
    call(f, input)
}

fn ok_of<T: BorshDeserialize>(a: Answer) -> T {
    assert_eq!(a.status, OK, "{:?}", String::from_utf8_lossy(&a.payload));
    T::try_from_slice(&a.payload).expect("answer decodes")
}

/// The older export's input with the centre byte after it.
fn with_flag(input: &[u8], centre_free: bool) -> Vec<u8> {
    let mut v = input.to_vec();
    v.push(u8::from(centre_free));
    v
}

fn same(a: &Answer, b: &Answer) -> bool {
    a.status == b.status && a.payload == b.payload
}

fn passable_tiles(p: ProvinceCoord, centre_free: bool) -> Vec<Hex> {
    let t = terrain::generate_province_in(&seed_of(p.ring()), p, centre_free);
    let c = p.centre();
    (0..61u8)
        .filter(|&i| t.passable(i))
        .map(|i| {
            let o = geometry::tile_offset(i).expect("tile");
            Hex::new(c.q + o.q, c.r + o.r)
        })
        .collect()
}

#[test]
fn the_s1_module_lists_the_centre_exports() {
    assert_eq!(
        frontier_wasm::S1_EXPORTS,
        &["generate_province_in", "plan_path_in", "path_cost_in"]
    );
    for n in frontier_wasm::S1_EXPORTS {
        assert!(!frontier_wasm::EXPORTS.contains(n), "{n} is S1-only");
    }
}

#[test]
fn generate_province_in_is_the_older_export_with_the_centre_and_the_kernel_without() {
    let mut differs = Vec::new();
    for ring in 0..=4i32 {
        for p in -ring..=ring {
            for q in -ring..=ring {
                let pc = ProvinceCoord::new(p, q);
                if pc.ring() != ring as u32 {
                    continue;
                }
                let base = enc(&GenerateArgs {
                    ring_seed: seed_of(pc.ring()),
                    p,
                    q,
                });
                let old = go(frontier_wasm::generate_province, &base);
                let with = go(
                    frontier_wasm::generate_province_in,
                    &with_flag(&base, false),
                );
                assert!(same(&old, &with), "({p},{q}) with the centre");
                let free: GeneratedProvince = ok_of(go(
                    frontier_wasm::generate_province_in,
                    &with_flag(&base, true),
                ));
                assert_eq!(
                    free.terrain,
                    terrain::generate_province_in(&seed_of(pc.ring()), pc, true),
                    "({p},{q}) without the centre is the kernel's"
                );
                let was: GeneratedProvince = ok_of(old);
                if free.terrain != was.terrain {
                    differs.push((p, q));
                }
                assert_eq!(
                    (free.centre, free.ring, free.wedge, free.region),
                    (was.centre, was.ring, was.wedge, was.region)
                );
            }
        }
    }
    assert_eq!(
        differs,
        vec![(0, 0)],
        "only the old Concord province changes"
    );
}

#[test]
fn the_older_input_alone_is_a_bad_input() {
    let base = enc(&GenerateArgs {
        ring_seed: seed_of(0),
        p: 0,
        q: 0,
    });
    assert_eq!(
        go(frontier_wasm::generate_province_in, &base).status,
        BAD_INPUT
    );
    let mut two = with_flag(&base, true);
    two.push(0);
    assert_eq!(
        go(frontier_wasm::generate_province_in, &two).status,
        BAD_INPUT
    );
    // a borsh bool is 0 or 1
    let mut bad = base.clone();
    bad.push(2);
    assert_eq!(
        go(frontier_wasm::generate_province_in, &bad).status,
        BAD_INPUT
    );
}

/// Routes across (0,0): from a passable tile of each ring-1 province to a
/// passable tile of the opposite one.
fn crossings() -> Vec<(Hex, Hex)> {
    let ring1: Vec<ProvinceCoord> = [(1, 0), (0, 1), (-1, 1), (-1, 0), (0, -1), (1, -1)]
        .iter()
        .map(|&(p, q)| ProvinceCoord::new(p, q))
        .collect();
    let mut out = Vec::new();
    for (i, &a) in ring1.iter().enumerate() {
        let b = ring1[(i + 3) % 6];
        let from = passable_tiles(a, true);
        let to = passable_tiles(b, true);
        for (k, &s) in from.iter().enumerate().step_by(7) {
            if let Some(&d) = to.get((k * 3) % to.len().max(1)) {
                out.push((s, d));
            }
        }
    }
    out
}

#[test]
fn plan_and_cost_in_answer_as_the_older_exports_with_the_centre() {
    let s = seeds(3);
    let mut n = 0;
    for (start, dest) in crossings() {
        let plan = enc(&PlanArgs {
            start,
            dest,
            unit: UnitType::Spearman,
            blocked: vec![],
            seeds: s.clone(),
        });
        let old = go(frontier_wasm::plan_path, &plan);
        assert!(same(
            &old,
            &go(frontier_wasm::plan_path_in, &with_flag(&plan, false))
        ));
        if let Some(pp) = ok_of::<Option<PathPlan>>(old) {
            let cost = enc(&PathCostArgs {
                start,
                dirs: pp.dirs,
                unit: UnitType::Spearman,
                seeds: s.clone(),
            });
            assert!(same(
                &go(frontier_wasm::path_cost, &cost),
                &go(frontier_wasm::path_cost_in, &with_flag(&cost, false))
            ));
            n += 1;
        }
    }
    assert!(n > 0, "some route exists with the centre");
}

#[test]
fn without_the_centre_the_planner_walks_the_land_at_0_0() {
    let s = seeds(3);
    let origin = ProvinceCoord::new(0, 0);
    let (mut through, mut changed) = (0, 0);
    for (start, dest) in crossings() {
        let plan = enc(&PlanArgs {
            start,
            dest,
            unit: UnitType::Spearman,
            blocked: vec![],
            seeds: s.clone(),
        });
        let free: Option<PathPlan> =
            ok_of(go(frontier_wasm::plan_path_in, &with_flag(&plan, true)));
        let old: Option<PathPlan> = ok_of(go(frontier_wasm::plan_path, &plan));
        if free != old {
            changed += 1;
        }
        let Some(pp) = free else { continue };
        // the centre-free pricer accepts the centre-free plan at its price
        let cost: PathCostOut = ok_of(go(
            frontier_wasm::path_cost_in,
            &with_flag(
                &enc(&PathCostArgs {
                    start,
                    dirs: pp.dirs.clone(),
                    unit: UnitType::Spearman,
                    seeds: s.clone(),
                }),
                true,
            ),
        ));
        assert_eq!((cost.secs, cost.hexes, cost.end), (pp.secs, pp.hexes, dest));
        if pp.provinces.contains(&origin) {
            through += 1;
            // every step on (0,0) is passable land of the centre-free province
            let land = passable_tiles(origin, true);
            let mut at = start;
            for &d in &pp.dirs {
                let (dq, dr) = permutation_rules::hex::DIRECTIONS[d as usize];
                at = Hex::new(at.q + dq, at.r + dr);
                if geometry::locate(at).0 == origin {
                    assert!(land.contains(&at), "{at:?} is passable at (0,0)");
                }
            }
        }
    }
    assert!(through > 0, "some centre-free route crosses (0,0)");
    assert!(changed > 0, "the flag changes some route over (0,0)");
}
