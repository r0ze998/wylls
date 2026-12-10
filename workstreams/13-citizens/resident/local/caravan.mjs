// ⑬ local resident's OWN CARAVANS in a local `--coexist` world (owner Q4 a, r0ze 2026-12-07 18:55; the re-ask sheet
// inbox/2026-12-07-1516-q4-sheet.md ★(a); Q-I4C-1..3 a): workstream 04's plan store runs a resident's caravan as plan
// steps —
//   BuildVault     its OWN storehouse in its village's province, once, when it has none there (Q-I4C-1 a, below)
//   SendCaravan    from the resident's own village to its own storehouse (Vault) in the same province
//   SettleCaravan  the delivery of that caravan once it has arrived (local play has no keeper that settles S1 caravans:
//                  the sender delivers its own, as the page's 「隊商を届ける」 does — screens/rights.mjs deliveries)
// Only in a world whose Season carries the coexist ruleset hash (flocalplay-lane.mjs COEXIST_LANE — the one lane whose
// relay carries caravans; the resident's relay already takes them there and nowhere else: no relay or program change).
// Every other world: nothing here runs, no plan holds a caravan (workstreams/04-execution src/plans.rs refuses them
// without the spec's `lane: "coexist"`).
//
// WHAT IS HAULED (Q-I4C-2, a default until r0ze says otherwise): what the village would otherwise lose — a resource at
// `fullAt` of its store cap or more is hauled down to `keepShare` of the cap, in whole hundreds, as far as the Vault has
// room (VAULT_CAP 5,000 a resource); nothing else. The Vault keeps it; nothing is hauled back by a plan.
// WHERE (Q-I4C-1 a): the resident's OWN Vault in its village's province only. With none there, a plan builds one first
// (BuildVault, the page's 「貯蔵庫を建てる」: wood 200 / stone 200 / gold 50 from the village) — only when a store of the
// village is at `fullAt` of its cap or more, the village can pay, and the Citizen holds fewer than MAX_VAULTS (3). The
// tile (Q-VPR568-2 (a), chosen by r0ze 12-07 23:33): the passable free tile of the village's own
// province nearest the village (hex distance; equal distance → the lower tile number) that the program takes for a
// storehouse (caravan.rs build_vault: not a site, not the keep, not a standing camp, no storehouse already on it) and
// that a caravan road reaches. The send to it follows in the same plan (a new storehouse is generation 1).
//
// FOG: what a person's page reads about itself — the public S1 feed /h/caravans.json the page's trade card reads, of
// which only the resident's OWN entries (its Citizen's tag) are kept: its Vaults and its moving caravans. Another
// player's Vault or caravan is never kept, counted or used. The road is planned over its own province's record (the
// one it already reads); a road the program refuses (`Path`) is a chain refusal that stops the plan, like any other.
// KEY-FREE and pure except createCaravanEyes (reads only).
import { fastestPath, pack, landOfProvince, CARAVAN_FEE, MAX_VAULTS, VAULT_COST } from '../../../../permutation-server/web/frontier/fcaravan.mjs';
import { tileHex, hexDistance } from '../../../../permutation-server/web/frontier/fgeo.mjs';
import { seasonAddresses, citizenTag } from '../../../../permutation-server/web/frontier/faddr.mjs';
import { laneOfRuleset, COEXIST_LANE } from '../../../../permutation-server/web/frontier/flocalplay-lane.mjs';
// (kept KEY-FREE by its imports too: the page's caravan builder modules — fplay.mjs, flocalplay-rights.mjs — reach the
//  signing code, so the two small facts used from them are written here and pinned by test/local-caravan.test.mjs against
//  the page's own builder and the relay's rebuild)
/** fplay.mjs PLACE_KIND / placeData: a caravan's destination fields. */
const PLACE_KIND = Object.freeze({ holding: 1, vault: 2 });
export const placeData = pl => ({ dst_kind: PLACE_KIND[pl.kind], dst_p: pl.p, dst_q: pl.q, dst_at: pl.kind === 'vault' ? pl.tile : pl.site, dst_gen: pl.gen ?? 0 });
/** flocalplay-rights.mjs issuerTagOf: a Citizen's tag (the first 8 bytes of its address, little-endian) as decimal text. */
export const tagOfCitizen = citizenAddress => citizenTag(citizenAddress).toString();
/** local-play-operator-policy.mjs bellOf (BELL_SECS 600, permutation-rules travel.rs). */
const BELL_SECS = 600;
const bellOf = (genesisTs, secs) => (!Number.isSafeInteger(genesisTs) || genesisTs < 0 || !Number.isSafeInteger(secs) || secs <= 0 || secs < genesisTs ? null : Math.floor((secs - genesisTs) / BELL_SECS));

/** The caravan plan steps (workstreams/04-execution src/plans.rs CARAVAN_ORDERS): the storehouse, the send, the delivery. */
export const CARAVAN_ORDERS = Object.freeze(['BuildVault', 'SendCaravan', 'SettleCaravan']);
/** caravan.rs build_vault: a new storehouse's generation (VA::GEN 1). */
export const NEW_VAULT_GEN = 1;
/** The plan spec's lane word (workstreams/04-execution src/plans.rs COEXIST_LANE). */
export const PLAN_LANE = 'coexist';
export const CARAVAN_LIMITS = Object.freeze({
  /** a resource at this share of the village's store cap (or more) is hauled */
  fullAt: 0.9,
  /** …down to this share of the cap */
  keepShare: 0.5,
  /** loads are whole hundreds; a load smaller than this is not sent */
  minLoad: 100,
  /** caravan.rs VAULT_CAP: whole units a Vault holds of one resource */
  vaultCap: 5000,
  /** the resources a caravan of the resident may carry: the six of a village's stores (never science or influence) */
  resources: 6,
  /** turns after a landed send (or storehouse) in which the herald may still not show it before the plan is remade */
  feedLagBells: 6,
  /** the village's turns between a new storehouse and the send to it (the herald shows the storehouse meanwhile) */
  buildLeadSteps: 2,
});

/**
 * (the page's screens/s1.mjs siteProblem, kept here KEY-FREE — that module draws the card; pinned by
 * test/local-caravan.test.mjs) Why tile `idx` of a province record can take no storehouse: 'Unknown' | 'Impassable' |
 * 'Site' | 'Keep' | 'Camp' | null (it can). The keep is any keep tile the record names (the program reads it whatever
 * its holder). Pure.
 */
export function vaultSiteProblem(prov, idx) {
  if (!prov || !Number.isInteger(idx) || idx < 0 || idx >= 61) return 'Unknown';
  if ((BigInt(prov.passableMask ?? 0) & (1n << BigInt(idx))) === 0n) return 'Impassable';
  const n = Math.min(Number(prov.siteCount ?? 0), 12);
  if (Array.from(prov.sites ?? []).slice(0, n).includes(idx)) return 'Site';
  const k = prov.keep;
  if (Number(prov.layoutVersion) === 2 && k && Number.isInteger(k.tile) && k.tile < 61 && k.tile === idx) return 'Keep';
  if (prov.camp?.state === 1 && prov.camp.tile === idx) return 'Camp';
  return null;
}
/** The tiles of a province record that can take a storehouse (vaultSiteProblem null), ascending. Pure. */
export const vaultSitesOf = prov => Array.from({ length: 61 }, (_, i) => i).filter(i => vaultSiteProblem(prov, i) === null);

/** Whether a Season's ruleset hash is the coexist lane's (the page's own test, flocalplay-act.mjs localLaneFor). */
export const coexistWorld = rulesetHash => laneOfRuleset(rulesetHash) === COEXIST_LANE;

const same = (a, b) => a && b && Number(a.p) === Number(b.p) && Number(a.q) === Number(b.q);

/**
 * The resident's own part of the S1 feed (`parseCaravans` output) for its Citizen tag `myTag` (decimal text):
 * `{vaults: [{p, q, tile, gen, stores|null, cap}], moving: [{seq, dst, arriveTs, provinces|null, raided, cargo}]}` —
 * never another player's entry. A caravan taken from it in a raid (`raided`) stays listed as raided (not deliverable).
 * Pure.
 */
export function ownCaravans(feed, myTag) {
  const tag = String(myTag);
  const vaults = (feed?.vaults ?? []).filter(v => String(v.ownerTag) === tag)
    .map(v => ({ p: v.p, q: v.q, tile: v.tile, gen: v.gen, stores: Array.isArray(v.stores) ? [...v.stores] : null, cap: Number.isFinite(v.cap) && v.cap > 0 ? v.cap : null }));
  const moving = (feed?.moving ?? []).filter(c => String(c.ownerTag) === tag)
    .map(c => ({ seq: Number(c.seq), dst: c.dst ? { ...c.dst } : null, arriveTs: Number(c.arriveTs), provinces: Array.isArray(c.provinces) ? c.provinces.map(x => ({ p: x.p, q: x.q })) : null, raided: c.raided === true, cargo: [...(c.cargo ?? [])] }));
  return { vaults, moving };
}

/** The storehouse tiles (any owner's) standing in the province of `holding` — positions only. Pure. */
export function takenTiles(feed, holding) {
  if (!holding) return [];
  return (feed?.vaults ?? []).filter(v => Number(v.p) === Number(holding.p) && Number(v.q) === Number(holding.q) && Number.isInteger(Number(v.tile))).map(v => Number(v.tile)).sort((a, b) => a - b);
}

/**
 * The reader (a coexist world only): its own Citizen's tag, and its own entries of /h/caravans.json — read at most once
 * a turn, and again each round while a caravan of its own is on the road (its delivery waits on it). → `look(obs)`
 * returning `obs.caravan` = `{tag, seq, vaultsHeld, vaults, moving, taken, read}` (`taken`: storehouse tiles of anyone's in
 * `obs.holding`'s province; `vaultsHeld`: the Citizen's storehouse count) (`read`: 'ok' | 'missing' (no feed written yet: nothing
 * built, nothing moving) | 'failed' (kept from before, or nothing)). `herald`: the page's herald client (its
 * `caravans()`). Reads only.
 */
export function createCaravanEyes({ herald, identity, wallet }) {
  let tagOf = null, last = null;   // (last: {bell, own, read})
  return Object.freeze({
    async look(obs, citizen) {
      if (tagOf === null || tagOf.seasonId !== obs.seasonId) {
        const at = seasonAddresses(identity.programId, String(obs.seasonId)).of('Citizen', { wallet });
        tagOf = { seasonId: obs.seasonId, tag: tagOfCitizen(at) };
      }
      const due = !last || last.bell !== obs.bell || last.own.moving.some(c => !c.raided);
      if (due) {
        let r = null;
        try { r = await herald.caravans(); } catch { r = null; }
        // (Q-I4C-1 a: of another's storehouse only that its tile in MY village's province is taken — the page's tile card
        //  says 「Taken」 for it; never its owner, stores or anything else)
        if (r?.ok) last = { bell: obs.bell, own: { ...ownCaravans(r.caravans, tagOf.tag), taken: takenTiles(r.caravans, obs.holding) }, read: 'ok' };
        else if (r?.code === 'NotFound') last = { bell: obs.bell, own: { vaults: [], moving: [], taken: [] }, read: 'missing' };
        else last = { bell: obs.bell, own: last?.own ?? { vaults: [], moving: [], taken: [] }, read: 'failed' };
      }
      const seq = Number(citizen?.caravans), held = Number(citizen?.vaults);
      return { tag: tagOf.tag, seq: Number.isSafeInteger(seq) && seq >= 0 ? seq : null, vaultsHeld: Number.isSafeInteger(held) && held >= 0 ? held : null, ...last.own, read: last.read };
    },
  });
}

/** The cargo (8 whole amounts) the village would otherwise lose, as far as the Vault has room (see the header). Pure. */
export function surplusCargo(obs, vault, limits = CARAVAN_LIMITS) {
  const cargo = Array(8).fill(0);
  if (!Array.isArray(obs?.stores) || !vault || !Array.isArray(vault.stores)) return cargo;
  for (let r = 0; r < Math.min(limits.resources, obs.stores.length); r++) {
    const s = obs.stores[r], have = Math.floor(Number(s?.value ?? 0)), cap = Number(s?.cap ?? 0);
    if (!(cap > 0) || have < cap * limits.fullAt) continue;
    const room = Math.max(0, limits.vaultCap - Number(vault.stores[r] ?? 0));
    const load = Math.floor(Math.min(have - cap * limits.keepShare, room) / 100) * 100;
    if (load >= limits.minLoad) cargo[r] = load;
  }
  return cargo;
}

const villagePlace = h => ({ kind: 'holding', p: h.p, q: h.q, site: h.site, gen: Number(h.gen ?? 0) });
const vaultPlace = v => ({ kind: 'vault', p: v.p, q: v.q, tile: v.tile, gen: Number(v.gen ?? 0) });
/** A feed place (kind 1 holding, 2 vault; `at` = site or tile) → the intent's place. */
const feedPlace = d => (d?.kind === 2 ? { kind: 'vault', p: d.p, q: d.q, tile: d.at, gen: d.gen } : { kind: 'holding', p: d.p, q: d.q, site: d.at, gen: d.gen });
const RES = ['Food', 'Wood', 'Stone', 'Ore', 'Horses', 'Gold'];
const loadText = cargo => cargo.map((n, r) => (n > 0 ? `${RES[r] ?? r} ${n}` : null)).filter(Boolean).join(', ');

/**
 * The caravan steps that lead a new plan (p04-plan/0.1 steps), in a coexist world with `obs.caravan` read:
 *   a caravan of mine on the road (not raided, not delivered by me yet)   [SettleCaravan of it]
 *   none, my own Vault in my village's province, a load the village would otherwise lose
 *                                                                         [SendCaravan, SettleCaravan]
 * The road is planned now (its directions and provinces are in the step: the send carries them, the delivery names
 * them); the send's `expect.seq` is the caravan number my Citizen gives it (a send whose number moved is remade).
 * → steps, or [] (`why` on the array says why none). Pure.
 */
export function caravanSteps(obs, mem, limits = CARAVAN_LIMITS) {
  const none = why => Object.assign([], { why });
  const c = obs?.caravan;
  if (!obs?.coexist || !c) return none('not a coexist world');
  if (c.read === 'failed' && !c.vaults.length && !c.moving.length) return none('my caravans and storehouses are not read');
  const delivered = new Set(Object.keys(mem?.caravans?.settled ?? {}).map(Number));
  // (an order the chain refused is held by the brain's failure memory, failHeld: while held it is no plan step — a held
  //  step at a plan's head would block the village's own steps behind it)
  const held = name => { const f = mem?.failures?.[name]; return f && Number.isInteger(f.until) && f.until > obs.bell; };
  const owed = c.moving.find(x => !x.raided && !delivered.has(x.seq) && x.dst && Array.isArray(x.provinces) && x.provinces.length);
  if (owed) return held('SettleCaravan') ? none('my last delivery was refused: held') : [settleStep(owed.seq, feedPlace(owed.dst), owed.provinces, 'deliver my caravan on the road')];
  if (held('SendCaravan')) return none('my last caravan was refused: held');
  // (a send of mine landed and the feed does not show it yet: no new caravan until it does — it may be the owed one)
  const sent = mem?.caravans?.sent;
  if (sent && !delivered.has(sent.seq) && !c.moving.some(x => x.seq === sent.seq) && obs.bell - sent.bell <= limits.feedLagBells) return none('my last caravan is not in the feed yet');
  const h = obs.holding;
  if (!h || !Number.isInteger(h.tile) || !Number.isInteger(c.seq) || !obs.province?.land) return none('my village, its tile, my caravan number or my province\'s land is not read');
  const vault = c.vaults.find(v => same(v, h) && Array.isArray(v.stores));
  if (!vault) return c.vaults.some(v => same(v, h)) ? none('my storehouse\'s stores are not read yet') : buildSteps(obs, mem, limits, none);
  const cargo = surplusCargo(obs, vault, limits);
  if (!cargo.some(n => n > 0)) return none('nothing in my village near its store cap');
  const road = fastestPath({ p: h.p, q: h.q, tile: h.tile }, { p: vault.p, q: vault.q, tile: vault.tile }, [obs.province.land]);
  if (!road || !road.dirs.length) return none(`no caravan road from my village to my storehouse (tile ${vault.tile})`);
  const src = villagePlace(h), dst = vaultPlace(vault), provinces = road.provinces.map(x => ({ p: x.p, q: x.q }));
  return [
    { name: 'SendCaravan', fields: { src, dst, provinces, steps: road.dirs.length, path: Array.from(pack(road.dirs)), cargo }, expect: { seq: c.seq }, note: `haul ${loadText(cargo)} to my storehouse (tile ${vault.tile}) before my village's stores overflow` },
    settleStep(c.seq, dst, provinces, `deliver caravan ${c.seq} into my storehouse once it has arrived`),
  ];
}

/** Whether a store of the village is at `fullAt` of its cap or more (the storehouse's condition, Q-I4C-1 a). Pure. */
export const nearCap = (obs, limits = CARAVAN_LIMITS) => (obs?.stores ?? []).slice(0, limits.resources)
  .some(s => Number(s?.cap ?? 0) > 0 && Math.floor(Number(s?.value ?? 0)) >= Number(s.cap) * limits.fullAt);
const shortFor = (obs, cost) => cost.map((n, r) => Math.max(0, n - Math.floor(Number(obs?.stores?.[r]?.value ?? 0))));

/**
 * (Q-I4C-1 a) The tile for my own storehouse: the free tile of my village's province nearest my village (see the
 * header) with a caravan road from the village. → {tile, road} | null. Pure.
 */
export function vaultTile(obs) {
  const h = obs?.holding, land = obs?.province?.land, open = obs?.province?.vaultSites;
  if (!h || !Number.isInteger(h.tile) || !land || !Array.isArray(open)) return null;
  const taken = new Set(obs.caravan?.taken ?? []);
  const at = tileHex(h.p, h.q, h.tile);
  if (!at) return null;
  const byDistance = open.filter(t => t !== h.tile && !taken.has(t)).map(t => { const x = tileHex(h.p, h.q, t); return { t, d: hexDistance(at.q, at.r, x.q, x.r) }; }).sort((a, b) => a.d - b.d || a.t - b.t);
  for (const { t } of byDistance) {
    const road = fastestPath({ p: h.p, q: h.q, tile: h.tile }, { p: h.p, q: h.q, tile: t }, [land]);
    if (road && road.dirs.length) return { tile: t, road };
  }
  return null;
}

/**
 * (Q-I4C-1 a) No storehouse of mine in my village's province: [BuildVault] — and, when the village would still lose
 * goods once it has paid the storehouse, the send to it and its delivery: [BuildVault, SendCaravan, SettleCaravan].
 */
function buildSteps(obs, mem, limits, none) {
  const c = obs.caravan, h = obs.holding;
  // (F1, verify-pr568b: a storehouse of mine that landed here and has never shown in the feed blocks a second one for
  //  as long as the feed lags — not only feedLagBells — or the plan would be BuildVault on the same tile, which the
  //  first-step check answers "built already", every turn. Once the feed has shown it, `seen` lifts this: a storehouse
  //  later lost may be built again)
  const built = unseenBuilt(mem, h);
  if (built) return none(obs.bell - built.bell <= limits.feedLagBells ? 'my new storehouse is not in the feed yet' : `my new storehouse (tile ${built.tile}, built in turn ${built.bell}) is still not in the feed`);
  const held = name => { const f = mem?.failures?.[name]; return f && Number.isInteger(f.until) && f.until > obs.bell; };
  if (held('BuildVault')) return none('my last storehouse was refused: held');
  if (c.read !== 'ok' && c.read !== 'missing') return none('no storehouse of mine is known: the feed is not read');
  if (!Number.isInteger(c.vaultsHeld)) return none('how many storehouses I hold is not read');
  if (c.vaultsHeld >= MAX_VAULTS) return none(`no storehouse of mine in my village's province, and I hold ${MAX_VAULTS} already`);
  if (!nearCap(obs, limits)) return none('no storehouse of mine in my village\'s province, and nothing in my village near its store cap');
  const short = shortFor(obs, VAULT_COST);
  if (short.some(n => n > 0)) return none(`my village cannot pay a storehouse (short ${loadText(short)})`);
  const pick = vaultTile(obs);
  if (!pick) return none('no free tile for a storehouse that a caravan road reaches in my village\'s province');
  const at = { p: h.p, q: h.q, tile: pick.tile };
  const build = { name: 'BuildVault', fields: { holding: { p: h.p, q: h.q, site: h.site, gen: Number(h.gen ?? 0) }, at, tile: pick.tile }, expect: { vaults: c.vaultsHeld }, note: `build my storehouse on tile ${pick.tile}, the free tile nearest my village, before its stores overflow` };
  // (what the village would lose once it has paid the storehouse, into the empty new one)
  const after = { ...obs, stores: obs.stores.map((s, r) => ({ ...s, value: Math.floor(Number(s?.value ?? 0)) - (VAULT_COST[r] ?? 0) })) };
  const cargo = surplusCargo(after, { stores: Array(8).fill(0) }, limits);
  if (!cargo.some(n => n > 0) || !Number.isInteger(c.seq)) return [build];
  const src = villagePlace(h), dst = { kind: 'vault', p: h.p, q: h.q, tile: pick.tile, gen: NEW_VAULT_GEN }, provinces = pick.road.provinces.map(x => ({ p: x.p, q: x.q }));
  return [build,
    { name: 'SendCaravan', fields: { src, dst, provinces, steps: pick.road.dirs.length, path: Array.from(pack(pick.road.dirs)), cargo }, expect: { seq: c.seq }, note: `haul ${loadText(cargo)} to my new storehouse (tile ${pick.tile})` },
    settleStep(c.seq, dst, provinces, `deliver caravan ${c.seq} into my new storehouse once it has arrived`)];
}
/** My landed storehouse in province {p, q} that the feed has not shown yet (noteCaravanFeed sets `seen`), or null. */
function unseenBuilt(mem, at) {
  const b = mem?.caravans?.built;
  return b && !Number.isInteger(b.seen) && at && b.p === at.p && b.q === at.q ? b : null;
}
const settleStep = (seq, dst, provinces, note) => ({ name: 'SettleCaravan', fields: { seq, dst, provinces }, expect: {}, note });

/** (as the page's settledFor) Whether every province of the road is resolved past the arrival's turn: true | false | null (unread). */
function resolvedPast(obs, provinces, arriveTs) {
  const arrive = bellOf(obs.genesisTs, arriveTs);
  if (arrive === null) return null;
  for (const x of provinces) {
    if (!same(x, obs.holding)) return null;   // (only my own province is read: a road beyond it is never planned here)
    const rn = obs.province?.resolvedNext;
    if (!Number.isInteger(rn)) return null;
    if (rn <= arrive) return false;
  }
  return true;
}

/**
 * Whether a caravan step may be sent now (the page's checks: caravanProblem, the delivery list's arrival and resolved
 * turns). → {go: candidate} | {wait: why} | {replan: why}, as plan.mjs checkStep. Pure.
 */
export function checkCaravanStep(step, obs, mem, { patience = 36, limits = CARAVAN_LIMITS } = {}) {
  if (!obs?.coexist) return { replan: 'not a coexist world: a caravan is no step here' };
  const c = obs.caravan;
  if (!c || (c.read === 'failed' && !c.vaults.length && !c.moving.length)) return { wait: 'my caravans and storehouses are not read this turn' };
  const why = `plan step ${step.idx}: ${step.note ?? step.name}`;
  const f = step.fields ?? {};
  if (step.name === 'BuildVault') {
    const h = obs.holding, at = f.at ?? {};
    if (!h || h.p !== f.holding?.p || h.q !== f.holding?.q || h.site !== f.holding?.site) return { replan: 'state changed: the storehouse\'s village is not my village' };
    if (Number(h.gen ?? 0) !== f.holding.gen) return { replan: 'state changed: my village was rebuilt since the plan' };
    const built = unseenBuilt(mem, at);
    if (built && built.tile === at.tile) return { replan: `my storehouse on tile ${at.tile} is built already` };
    if (c.vaults.some(v => same(v, h))) return { replan: 'I have a storehouse in my village\'s province already' };
    if (c.read !== 'ok' && c.read !== 'missing') return { wait: 'the storehouse feed is not read this turn' };
    if ((c.taken ?? []).includes(at.tile)) return { replan: `tile ${at.tile} has a storehouse on it now` };
    if (Array.isArray(obs.province?.vaultSites) && !obs.province.vaultSites.includes(at.tile)) return { replan: `tile ${at.tile} can take no storehouse any more` };
    if (!Number.isInteger(c.vaultsHeld)) return { wait: 'how many storehouses I hold is not read' };
    if (c.vaultsHeld >= MAX_VAULTS) return { replan: `I hold ${MAX_VAULTS} storehouses already` };
    const short = shortFor(obs, VAULT_COST);
    if (short.some(n => n > 0)) return { replan: `my village cannot pay the storehouse (short ${loadText(short)})` };
    const order = { name: 'BuildVault', v: { holding: { p: h.p, q: h.q, site: h.site }, at: { p: at.p, q: at.q, tile: at.tile } }, fields: { tile: at.tile } };
    return { go: { id: `caravan:vault:${at.p},${at.q},${at.tile}`, kind: 'caravan', order, meta: { p: at.p, q: at.q, tile: at.tile }, score: 1, why } };
  }
  if (step.name === 'SendCaravan') {
    if (!Number.isInteger(c.seq)) return { wait: 'my caravan number is not read' };
    if (c.seq !== step.expect?.seq) return { replan: `state changed: my next caravan is number ${c.seq}, the plan has ${step.expect?.seq}` };
    const h = obs.holding;
    if (!h || h.p !== f.src?.p || h.q !== f.src?.q || h.site !== f.src?.site) return { replan: 'state changed: the caravan\'s village is not my village' };
    if (Number(h.gen ?? 0) !== f.src.gen) return { replan: 'state changed: my village was rebuilt since the plan' };
    const vault = c.vaults.find(v => v.p === f.dst?.p && v.q === f.dst?.q && v.tile === f.dst?.tile);
    // (Q-I4C-1 a: a storehouse of mine that landed in this plan — the herald shows it some turns later)
    const built = mem?.caravans?.built;
    if (!vault && built && built.p === f.dst?.p && built.q === f.dst?.q && built.tile === f.dst?.tile && obs.bell - built.bell <= limits.feedLagBells) return { wait: `my new storehouse (tile ${built.tile}, built in turn ${built.bell}) is not in the feed yet` };
    if (!vault) return c.read === 'ok' ? { replan: 'my storehouse is gone' } : { wait: 'my storehouse is not read this turn' };
    if (!Array.isArray(vault.stores)) return { wait: 'my storehouse\'s stores are not read yet' };
    if (vault.gen !== f.dst.gen) return { replan: 'state changed: my storehouse was rebuilt since the plan' };
    const have = (obs.stores ?? []).map(s => Math.floor(Number(s?.value ?? 0)));
    const short = (f.cargo ?? []).map((n, r) => Math.max(0, n - (have[r] ?? 0)));
    if (short.some(n => n > 0)) return { replan: `the load is no longer in my village (short ${loadText(short)})` };
    const room = (f.cargo ?? []).some((n, r) => n > 0 && n > limits.vaultCap - Number(vault.stores?.[r] ?? 0));
    if (room) return { replan: 'my storehouse has no room for the load any more' };
    const target = vaultPlace(f.dst);
    const order = { name: 'SendCaravan', v: { seq: c.seq, src: { ...f.src }, dst: target, provinces: f.provinces.map(x => ({ ...x })) },
      fields: { seq: c.seq, ...placeData(target), steps: f.steps, path: [...f.path], cargo: [...f.cargo], fee: CARAVAN_FEE.toString() } };
    return { go: { id: `caravan:send:${c.seq}`, kind: 'caravan', order, meta: { seq: c.seq }, score: 1, why } };
  }
  if (step.name === 'SettleCaravan') {
    const seq = f.seq;
    if (mem?.caravans?.settled?.[seq] !== undefined) return { replan: `caravan ${seq} is delivered already` };
    const cv = c.moving.find(x => x.seq === seq);
    if (!cv) {
      if (c.read !== 'ok') return { wait: 'the caravan feed is not read this turn' };
      const sent = mem?.caravans?.sent;
      // (the herald trails the chain: a send of mine that landed shows in the feed some turns later)
      if (sent?.seq === seq && obs.bell - sent.bell <= limits.feedLagBells) return { wait: `caravan ${seq} is not in the feed yet (sent in turn ${sent.bell})` };
      // (my Citizen counted it — sent — and I have no landed delivery of it: the herald trails; the executor's patience
      //  (PLAN_LIMITS.maxWaitBells) bounds the wait. Not counted: it was never sent, the plan is remade)
      if (Number.isInteger(c.seq) && c.seq > seq && !sent) return { wait: `caravan ${seq} was sent (my caravan number is ${c.seq}) and is not in the feed yet` };
      return { replan: `caravan ${seq} is not on the road (delivered, or never sent)` };
    }
    if (cv.raided) return { replan: `caravan ${seq} was raided on the road` };
    if (!(cv.arriveTs <= obs.nowSecs)) {
      const at = bellOf(obs.genesisTs, cv.arriveTs), left = at === null ? null : at - obs.bell;
      if (left === null) return { wait: `caravan ${seq} is on the road (its arrival turn is not known)` };
      return left > patience ? { replan: `caravan ${seq} arrives in about ${left} turn(s), past my patience ${patience}` } : { wait: `caravan ${seq} is on the road: it arrives in ${Math.max(1, left)} turn(s) or so` };
    }
    const settled = resolvedPast(obs, f.provinces, cv.arriveTs);
    if (settled !== true) return { wait: settled === false ? 'caravan arrived: my province is not resolved past its arrival yet' : 'caravan arrived: the turn its road resolved is not read' };
    const order = { name: 'SettleCaravan', v: { seq, dst: { ...f.dst }, provinces: f.provinces.map(x => ({ ...x })) }, fields: {} };
    return { go: { id: `caravan:settle:${seq}`, kind: 'caravan', order, meta: { seq }, score: 1, why } };
  }
  return { replan: `${step.name} is not a caravan step` };
}

/**
 * The resident's memory of its caravans (runner: after an order's outcome): a storehouse that landed (where and when:
 * the send waits for the feed, no second one is planned meanwhile), a send that landed (its number and turn: the
 * delivery waits for the feed), a delivery that landed (never asked again). Mutates `mem`.
 */
export function noteCaravan(mem, cand, outcome, { bell }) {
  if (cand?.kind !== 'caravan' || outcome !== 'landed') return mem;
  mem.caravans ??= { sent: null, settled: {} };
  mem.caravans.settled ??= {};
  if (cand.order.name === 'BuildVault') {
    const m = cand.meta ?? {};
    mem.caravans.built = { p: Number(m.p), q: Number(m.q), tile: Number(m.tile), bell };
    return mem;
  }
  const seq = Number(cand.meta?.seq);
  if (cand.order.name === 'SendCaravan') mem.caravans.sent = { seq, bell };
  if (cand.order.name === 'SettleCaravan') {
    mem.caravans.settled[seq] = bell;
    // (a bounded memory: the last 16 deliveries)
    const keys = Object.keys(mem.caravans.settled).map(Number).sort((a, b) => a - b);
    for (const k of keys.slice(0, Math.max(0, keys.length - 16))) delete mem.caravans.settled[k];
  }
  return mem;
}

/**
 * (F1) The feed has shown my landed storehouse: `seen` = this turn (runner: every turn, after the reconcile). From then
 * on it no longer blocks a storehouse in that province (buildSteps, the BuildVault check). Mutates `mem`.
 */
export function noteCaravanFeed(mem, obs) {
  const b = mem?.caravans?.built, c = obs?.caravan;
  if (!b || Number.isInteger(b.seen) || !c || !Array.isArray(c.vaults)) return mem;
  if (c.vaults.some(v => v.p === b.p && v.q === b.q && v.tile === b.tile)) b.seen = obs.bell;
  return mem;
}

export { landOfProvince };
