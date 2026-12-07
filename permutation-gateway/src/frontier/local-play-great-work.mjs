// LOCAL PLAY, TEST-ONLY — the GREAT WORK (the economy win path, item ㉑) in a local (chain) world, judged OFF CHAIN by the
// launcher's world-goals judge (local-play-world-goals.mjs) with `--great-work local-v1` (play-local.sh `--great-work`).
// DEFAULT OFF: without the flag nothing here runs and the judge's answer and state file are exactly main's.
//
// Owner decision: Q-I21-4 (a) (r0ze 2026-12-05 08:55, inbox 2026-12-05-0855-r0ze-all-recommended.md): the real world's
// order is marker → economy → council; the marker landed (#478/#482); this is the economy, local only, flag off.
//
// The walletless demo's rule (permutation-gateway/screens/demoeconomy.mjs, #382, Q-ECO-1..7 answered "as recommended"):
// every nation has ONE great-work site; the work needs wood, stone and gold; materials reach the site ONLY by caravan;
// a caravan passing a rival host is taken; the first nation whose site holds the whole cost completes it (one completion
// ends the race for everyone, as a world wonder); the completion is honour only (Q-ECO-7 a). What differs is the world:
// in a local chain world the caravans, the raids and the site's store are the program's OWN ② / S1 pieces — nothing of
// the haul is simulated here:
//
//   the site      a Vault (S1 0xB0 BuildVault, `PSF1VALT`) on the nation's POSTED site tile. The judge posts one site
//                 per nation, at the first reading that shows a village of that nation (the demo places the sites with
//                 the world, in each nation's castle province; a local world has no castle of a nation, so: the province
//                 holding the most villages of that nation — its heartland — then sha256(seed ‖ "wylls-great-work" ‖
//                 nation ‖ p ‖ q)). The tile: a passable tile of that province that is neither its keep tile, nor a site
//                 slot, nor a present camp — the ones BuildVault accepts (caravan.rs build_vault_as) — nearest the
//                 province's centre, then the lower index (the marker's own tile rule, local-play-marker.mjs).
//                 Posted once; never moved.
//   the work      the wood, stone and gold IN that Vault, read at each reading, counted only while the Vault is live and
//                 of the site's nation (Vault FACTION: a citizen of that nation built it, or seized it back). The haul is
//                 the ② caravan: SendCaravan 0xB1 from a village (or another storehouse) into the Vault, SettleCaravan
//                 0xB2 on arrival — the page's own "send caravan" / "deliver" of the --coexist lane.
//   the raid      the program's: a caravan standing where a rival host stands at a resolved turn is raided by the clash
//                 (RaidCaravan 0xB3; S1-1B-CONTRACT §3.5); a rival host standing on the site takes the whole Vault
//                 (SeizeVault 0xB4: owner and faction change — "the captor takes all"), and a seized site counts for
//                 nobody until its nation seizes it back. Nothing of this is judged here: the judge only reads stores.
//   completion    a reading where the site's Vault holds at least the cost of all three: the nation COMPLETES the work at
//                 that reading's bell; nations completing in the same reading tie. One completion ends the race (the
//                 demo's reachedOf, Civ VI/Unciv `WonderAlreadyBuilt`). Recorded only: no money, no chain effect, the
//                 goods stay in the Vault (the judge cannot spend them).
//   the numbers   cost 2,000 wood · 1,500 stone · 500 gold [provisional — Q-GW-2]: design 01 §4.3's 20,000 : 15,000 : 5,000
//                 (4 : 3 : 1) at a tenth, inside one Vault's cap (VAULT_CAP 5,000 of each); a Hamlet's whole wood store
//                 (storage_cap 2,000). The launcher's TEST flag `--great-work-cost W,S,G` overrides it for a test world.
//
// PURE: no clock, no network, no key. KEY-FREE.
import { createHash } from 'node:crypto';
import { tileHex } from '../../../permutation-server/web/frontier/fgeo.mjs';
import { villagesOf, markerTileOf } from './local-play-marker.mjs';

export const GREAT_WORK_RULESET = 'great-work-local-v1';
/** The launcher's option word: `--great-work local-v1`. */
export const GREAT_WORK_MODE = 'local-v1';
export const GREAT_WORK_NATIONS = 6;
/** The materials, as Holding/Vault resource indices (rules.mjs RES: 1 wood, 2 stone, 5 gold) — demoeconomy.mjs MATERIALS. */
export const GREAT_WORK_MATERIALS = Object.freeze([Object.freeze({ res: 1, key: 'wood' }), Object.freeze({ res: 2, key: 'stone' }), Object.freeze({ res: 5, key: 'gold' })]);
/** One Vault's capacity of each resource, whole units (permutation-rules caravan.rs VAULT_CAP = 5,000 × 1,000 milli). */
export const VAULT_CAP_UNITS = 5_000;
/** The local numbers [provisional, Q-GW-2]. */
export const LOCAL_GREAT_WORK_DEFAULTS = Object.freeze({ cost: Object.freeze([2_000, 1_500, 500]) });
/** Vault STATE live (frontier-abi v2 layout s1 vault STATE_LIVE). */
export const VAULT_LIVE = 1;
export const MILLI = 1000;

const isNation = n => Number.isInteger(n) && n >= 0 && n < GREAT_WORK_NATIONS;
const i32le = n => { const b = Buffer.alloc(4); b.writeInt32LE(n | 0); return b; };
const sum = a => a.reduce((x, y) => x + y, 0);

/**
 * `--great-work-cost W,S,G` (TEST only) → the rules; undefined → the defaults. Each 1..VAULT_CAP_UNITS (one Vault must be
 * able to hold the whole work). Throws `InvalidGreatWorkCost`.
 */
export function greatWorkRulesOf(costText) {
  if (costText === undefined) return LOCAL_GREAT_WORK_DEFAULTS;
  const parts = String(costText).split(',');
  const bad = () => Object.assign(new Error('InvalidGreatWorkCost'), { code: 'InvalidGreatWorkCost' });
  if (parts.length !== 3 || parts.some(x => !/^\d{1,5}$/.test(x))) throw bad();
  const cost = parts.map(Number);
  if (cost.some(x => x < 1 || x > VAULT_CAP_UNITS)) throw bad();
  return Object.freeze({ cost: Object.freeze(cost) });
}

/** The draw order of a candidate province for a nation's site: sha256(seed ‖ domain ‖ nation ‖ p ‖ q), hex. */
export const siteRank = (seedHex, nation, p, q) => createHash('sha256').update(Buffer.concat([Buffer.from(seedHex, 'hex'), Buffer.from('wylls-great-work'), Buffer.from([nation & 0xff]), i32le(p), i32le(q)])).digest('hex');

/** The site tile of a province: as the marker's tile, also never a present camp's tile (BuildVault refuses it). */
export function siteTileOf(f) {
  return markerTileOf(Number.isInteger(f.campTile) ? { ...f, passable: f.passable.filter(t => t !== f.campTile) } : f);
}

/**
 * Choose nation `n`'s site (pure): `facts` = provinceFacts of every open Province (with `campTile` when a camp is
 * present), `seed` = hex. → `{nation, p, q, tile, hex, villages, rank}` or null (no village of the nation, or no free tile).
 */
export function chooseSite({ facts, seed }, n) {
  const mine = villagesOf(facts).filter(v => v.nation === n);
  if (!mine.length) return null;
  const count = new Map();
  for (const v of mine) count.set(`${v.p},${v.q}`, (count.get(`${v.p},${v.q}`) ?? 0) + 1);
  const out = [];
  for (const [key, villages] of count) {
    const [p, q] = key.split(',').map(Number);
    const f = facts.find(x => x.p === p && x.q === q);
    const tile = f ? siteTileOf(f) : null;
    if (tile === null) continue;
    out.push({ nation: n, p, q, tile, hex: tileHex(p, q, tile), villages, rank: siteRank(seed, n, p, q) });
  }
  out.sort((a, b) => b.villages - a.villages || (a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : 0));
  return out[0] ?? null;
}

/** The facts of one decoded Vault account the judge needs → `{p, q, tile, state, faction, gen, stock: [wood, stone, gold] whole units}`. */
export function vaultFacts(v) {
  const stores = Array.from(v.STORES ?? []).map(x => Number(x));
  return { p: Number(v.P), q: Number(v.Q), tile: Number(v.TILE), state: Number(v.STATE), faction: Number(v.FACTION), gen: Number(v.GEN),
    stock: GREAT_WORK_MATERIALS.map(m => Math.max(0, Math.floor((stores[m.res] ?? 0) / MILLI))) };
}

/** What a site's Vault counts for its nation: `{built, counted, stock, faction}` (stock only while counted). */
export function siteReading(site, vault) {
  if (!vault || vault.state !== VAULT_LIVE || vault.p !== site.p || vault.q !== site.q || vault.tile !== site.tile) return { built: false, counted: false, faction: null, stock: [0, 0, 0] };
  const counted = vault.faction === site.nation;
  return { built: true, counted, faction: isNation(vault.faction) ? vault.faction : null, stock: counted ? [...vault.stock] : [0, 0, 0] };
}

/** A nation's share of the work, 0..1 (each material counted up to its cost). */
export const shareOfStock = (cost, stock) => sum(cost.map((c, i) => Math.min(c, stock[i] ?? 0))) / sum(cost);

/**
 * One step of the great-work judge over its kept state `st` (null at first) and a reading `r` = `{facts, vaults, seed,
 * bell}` (`vaults`: `Map("p,q,tile" → vaultFacts)` of the posted sites' Vault addresses, absent ones missing). Posts each
 * nation's site at its first reading with a village, then reads every posted site's Vault. → `{state, completed: null |
 * {bell, nations}}` (`completed` only on the reading that completes). `state` is plain JSON (kept in world-goals.json).
 */
export function greatWorkStep(st, r, rules = LOCAL_GREAT_WORK_DEFAULTS) {
  let state = st ?? { cost: [...rules.cost], sites: [], progress: [], completed: null, log: [], readBell: null };
  // (a posted work is judged by ITS posting's cost, as a posted flag-keeps round — a restart with another TEST cost changes nothing)
  const cost = state.cost;
  const sites = [...state.sites];
  for (let n = 0; n < GREAT_WORK_NATIONS; n++) {
    if (sites.some(s => s.nation === n)) continue;
    const s = chooseSite(r, n);
    if (s) sites.push({ ...s, postedBell: r.bell });
  }
  sites.sort((a, b) => a.nation - b.nation);
  const log = [...state.log];
  for (const s of sites) if (!state.sites.some(x => x.nation === s.nation)) log.push({ bell: r.bell, kind: 'posted', nation: s.nation, p: s.p, q: s.q, tile: s.tile });
  if (state.completed) return { state: { ...state, sites, log: log.slice(-24) }, completed: null };
  const before = new Map(state.progress.map(x => [x.nation, x]));
  const progress = sites.map(s => {
    const v = siteReading(s, r.vaults?.get(`${s.p},${s.q},${s.tile}`) ?? null);
    const was = before.get(s.nation);
    if (was && was.counted && !v.counted) log.push({ bell: r.bell, kind: v.built ? 'seized' : 'lost', nation: s.nation, by: v.faction, share: was.share });
    if ((!was || !was.built) && v.built && v.counted) log.push({ bell: r.bell, kind: 'built', nation: s.nation });
    return { nation: s.nation, built: v.built, counted: v.counted, holder: v.faction, stock: v.stock, share: Math.round(shareOfStock(cost, v.stock) * 1000) / 1000, done: v.counted && cost.every((c, i) => v.stock[i] >= c) };
  });
  const done = progress.filter(x => x.done).map(x => x.nation);
  const completed = done.length ? { bell: r.bell, nations: done } : null;
  if (completed) log.push({ bell: r.bell, kind: 'completed', nations: [...done] });
  return { state: { cost, sites, progress, completed, log: log.slice(-24), readBell: r.bell }, completed };
}

/** What the judge's answer says of the great work (public: the sites, each nation's share and store, the completion). */
export function greatWorkAnswerOf(st, rules = LOCAL_GREAT_WORK_DEFAULTS) {
  const cost = st?.cost ?? [...rules.cost];
  if (!st || !st.sites.length) return { ruleset: GREAT_WORK_RULESET, cost: [...cost], materials: GREAT_WORK_MATERIALS.map(m => m.key), sites: [], completed: null, why: 'no village yet' };
  const prog = new Map((st.progress ?? []).map(x => [x.nation, x]));
  return {
    ruleset: GREAT_WORK_RULESET, cost: [...cost], materials: GREAT_WORK_MATERIALS.map(m => m.key), readBell: st.readBell,
    sites: st.sites.map(s => { const x = prog.get(s.nation); return { nation: s.nation, p: s.p, q: s.q, tile: s.tile, hex: { ...s.hex }, postedBell: s.postedBell, built: !!x?.built, counted: !!x?.counted, holder: x?.holder ?? null, stock: x ? [...x.stock] : [0, 0, 0], lack: cost.map((c, i) => Math.max(0, c - (x?.stock[i] ?? 0))), share: x?.share ?? 0 }; }),
    completed: st.completed ? { bell: st.completed.bell, nations: [...st.completed.nations] } : null,
    recent: st.log.slice(-6).map(x => ({ ...x })),
  };
}
