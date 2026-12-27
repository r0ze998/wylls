// What ⑬'s local resident reads (2026-11-22): the PUBLIC herald of its own world proxy, with the page's own herald
// client and codec (permutation-server/web/frontier/herald.mjs), and only what a person's page reads about itself:
//   /h/season          the Season (genesis → the turn; program version → training prices), once per world
//   /h/status          the chain's clock
//   /h/me/<own wallet> its own Citizen and Holdings (never another wallet's)
//   /h/province/P,Q    before it has a village: the free home sites of its own nation (the page's homeSites);
//   /h/overview/*      (external-wide: in a local wide-land world only, before it has a village) the public ring
//                      overviews the page reads there for its outward first-village candidates (public.mjs
//                      publicWideHomes = home.mjs planHomes), read once per turn;
//                      with a village: its OWN province only (how far the world has resolved it: a Muster needs
//                      resolvedNext + 1 >= the turn, frontier-abi prologue.rs resident_ok)
// No other village, no world-wide list, no operator route, no event feed: under fog it knows what a person knows.
// S1 (LP9-4): the Season turns the page's S1 rules on (fs1.mjs setS1, as app.mjs loadSeason does), and the village's
// own Holding says its terrain ore (TERRAIN_ORE, `holding.oreExtra`): the rulebook counts mines above it, as the program.
//   /h/caravans.json   (Q4 a, a local --coexist world only) the public S1 feed the page's trade card reads: only the
//                      resident's OWN Vaults and caravans are kept (caravan.mjs ownCaravans), once a turn and while a
//                      caravan of its own is on the road; of anyone else's storehouse only that its tile in the
//                      resident's own province is taken (Q-I4C-1 a: where its own storehouse cannot go)
// KEY-FREE.
import { createHerald } from '../../../../permutation-server/web/frontier/herald.mjs';
import { RESOURCE_ORDER } from '../../../../permutation-server/web/frontier/resources.mjs';
import { registeredKey } from '../../../../permutation-server/web/frontier/fdelegation.mjs';
import { storesAt, landState, hostsIn } from '../../../../permutation-server/web/frontier/fland.mjs';
import { settled } from '../../../../permutation-server/web/frontier/hud/rulebook.mjs';
import { setS1, s1On } from '../../../../permutation-server/web/frontier/fs1.mjs';
import { knowVillageOre, terrainOreExtra } from './brain.mjs';
import { bellOf } from '../../../../permutation-gateway/src/frontier/local-play-operator-policy.mjs';
import { chainSecondsOf, publicHomes, publicWideHomes, getJson } from '../../../03-composability/mcp/examples/external-resident/public.mjs';
import { wideInventory } from './wide.mjs';
import { createCaravanEyes, landOfProvince, vaultSitesOf } from './caravan.mjs';

const ring = (p, q) => Math.max(Math.abs(p), Math.abs(q), Math.abs(p + q));

/**
 * → `observe()` returning `{bell, nowSecs, genesisTs, programVersion, layoutVersion, s1, seasonId, joined, faction,
 * holding: {p, q, site, tile?, oreExtra? (S1)}, settled, stores, homes, reads, wide}` or `{unreadable: why}`. `deps`
 * (tests): `{herald, getJson, publicHomes, publicWideHomes}`.
 * `wide` (external-wide): the launcher said this world is a local wide-land world (its start answer's `wideLand`, as
 * the page is told): the first-village candidates are the page's outward ones there, each `{p, q, site, ticket}`.
 */
// `identity` (external-wide-orders, a wide world): `{programId, seasonAddress}` of its relay — with it a village's
// observation carries `wideInv` (wide.mjs wideInventory: its own wide villages from its own /h/me, the page's parser).
// `coexist` (Q4 a): the world's Season carries the coexist ruleset hash (caravan.mjs coexistWorld) — the observation says
// `coexist: true` and, with a village, carries `caravan` (its own Vaults and caravans, its caravan number), the village's
// generation and its province's land (the road's masks).
// `war` (launch-lane3, the devnet client's `--marches`): a village's observation also carries `me` = {record, holding,
// province}, the same two answers as they came, so the march port (../devnet/march.mjs) reads neither again.
// `orderKey` (launch-lane3, the devnet client): a joined resident's observation also carries `orderKey` = {key, at}: the
// session key its Citizen names and when it ends (unix seconds), null when it names none (../devnet/orderkey.mjs).
// `firstHome` (launch-lane3, the devnet client): `({season, faction, bell, landStage, deposit})` → `{homes, wait}`, where the first villages of
// this world go (../devnet/homes.mjs), asked while the resident has no village, before its Join too (`faction` null); null: a world
// without such a place, its free home sites are read as above. `wait`: why no village may be asked for now: `homeWait` of the observation.
export function createObserver({ base, wallet, wide = false, identity = null, coexist = false, war = false, orderKey = false, firstHome = null, deps = {} }) {
  const h = deps.herald ?? createHerald({ base, fetch: (...a) => globalThis.fetch(...a) });
  const caravanEyes = coexist && identity ? (deps.caravanEyes ?? createCaravanEyes({ herald: h, identity, wallet })) : null;
  const get = deps.getJson ?? getJson;
  const homesOf = deps.publicHomes ?? publicHomes;
  const wideHomesOf = deps.publicWideHomes ?? publicWideHomes;
  let season = null, decoded = null, wideRead = null;   // (decoded: the Season itself, for `firstHome`; wideRead: {bell, homes} — the outward candidates, read once per turn)
  return async function observe() {
    const reads = [];
    if (!season) {
      reads.push('/h/season');
      const s = await h.season();
      if (!s.ok) return { unreadable: `season: ${s.code ?? s.error ?? 'no answer'}`, reads };
      const g = Number(s.season.genesisTs);
      if (!Number.isSafeInteger(g)) return { unreadable: 'season: no genesis', reads };
      setS1(s.season);
      season = { genesisTs: g, programVersion: Number(s.season.programVersion ?? 1), layoutVersion: Number(s.season.layoutVersion ?? 1), seasonId: String(s.season.seasonId), s1: s1On() };
      decoded = s.season;
      h.pin?.(season.seasonId);
    }
    reads.push('/h/status');
    let nowSecs;
    try { nowSecs = chainSecondsOf(await get(`${base}/h/status`)); } catch (e) { return { unreadable: `status: ${e.message}`, reads }; }
    const bell = bellOf(season.genesisTs, nowSecs);
    if (bell === null) return { unreadable: 'no chain clock', reads };
    reads.push('/h/me/<own>');
    const me = await h.me(wallet);
    if (!me.ok) return { unreadable: `me: ${me.code ?? me.error ?? 'no answer'}`, reads };
    const base0 = { bell, nowSecs, ...season, reads, ...(wide ? { wide: true } : {}), ...(coexist ? { coexist: true } : {}) };
    const waits = first => (first?.wait ? { homeWait: first.wait } : {});
    if (!me.citizen) return { ...base0, joined: false, faction: null, holding: null, ...waits(await firstHome?.({ season: decoded, faction: null, bell })) };
    if (orderKey) { const k = registeredKey(me.citizen); base0.orderKey = k ? { key: k, at: Number(me.citizen.sessionExpiry) } : null; }
    const faction = Number(me.citizen.faction);
    // (a wide village, ring 129+, is another family of orders: not this resident's six)
    const raw = me.holdings.find(x => ring(Number(x.p), Number(x.q)) <= 128) ?? null;
    if (!raw) {
      // (LP20-4: the citizen's own land stage — 'ticket' while a rim request is open, 'joined' once it has ended without a
      //  village — read from the same /h/me answer as the holdings, so the two never disagree)
      // (`deposit`: the rent of a request that ended without a village still lies in that record)
      let landStage = null, deposit = false; try { const land = landState(me.citizen); landStage = land.stage; deposit = land.escrow > 0n; } catch { landStage = null; }
      const first = await firstHome?.({ season: decoded, faction, bell, landStage, deposit });
      let homes = first?.homes ?? [];
      if (first) reads.push('/h/season + /h/overview2/128 + /h/province/* (where the newcomers of this world begin)');
      else if (wide) {
        reads.push('/h/overview/* + /h/province/* (outward first-village candidates, once per turn)');
        if (wideRead?.bell !== bell) { try { wideRead = { bell, homes: await wideHomesOf(base, faction, { seed: wallet, nowBell: bell }) }; } catch { wideRead = null; } }
        homes = wideRead?.homes ?? [];
      } else {
        reads.push('/h/province/* (own nation, home sites)');
        try { homes = await homesOf(base, faction); } catch { homes = []; }
      }
      return { ...base0, joined: true, faction, holding: null, homes, landStage, ...(deposit ? { deposit } : {}), ...waits(first) };
    }
    const tile = Number(raw.tile);
    const holding = { p: Number(raw.p), q: Number(raw.q), site: Number(raw.site), ...(Number.isInteger(tile) && tile >= 0 && tile <= 60 ? { tile } : {}) };
    // (Q4 a: a caravan names its village with the village's generation)
    if (coexist && Number.isInteger(Number(raw.gen))) holding.gen = Number(raw.gen);
    // (Q-RECS-5: the village's research mask, Holding RSV_1258 — the herald's decoded holding carries it non-enumerable,
    //  flocalplay-research.mjs villageMaskOf; not read: absent, and no ResearchApply is asked)
    const rm = raw.researchMask;
    if (rm && Number.isInteger(rm.techs)) holding.researchMask = { techs: rm.techs, nation: Number.isInteger(rm.nation) ? rm.nation : null };
    // (S1: the terrain ore is said before the record is projected: a promotion's base change reads it too)
    if (season.s1) { holding.oreExtra = terrainOreExtra(raw); if (holding.oreExtra !== null) knowVillageOre(holding, holding.oreExtra); }
    let stores = null, st = null;
    try { st = settled(raw, nowSecs); stores = storesAt(raw, nowSecs, RESOURCE_ORDER).map(s => ({ resource: s.resource, value: s.value, perHour: s.perHour, cap: s.cap })); } catch { stores = null; }
    reads.push('/h/province/<own>');
    let province = null, hosts = null, own = null;
    try {
      const pv = await h.province(holding.p, holding.q);
      if (pv.ok && pv.province) {
        own = pv.province;
        province = { resolvedNext: Number(pv.province.resolvedNext), passableMask: pv.province.passableMask };
        // (Q4 a: the caravan road's masks of its own province — the page's landOfProvince)
        if (coexist) { try { province.land = landOfProvince(pv.province); } catch { /* no road planned without it */ } }
        // (Q-I4C-1 a: the tiles of its own province a storehouse may stand on — the page's siteProblem, caravan.mjs)
        if (coexist) { try { province.vaultSites = vaultSitesOf(pv.province); } catch { /* no storehouse planned without it */ } }
        // (Q-RES2-1 a: my village's own hosts standing in its own province — its guard, with the reserve; plan.mjs guardOf.
        //  The same province read, the page's own reader; unread stays null: never guessed)
        try { hosts = hostsIn(pv.province, raw, bell).map(x => ({ troops: Number(x.troops), tile: Number(x.tile), state: Number(x.state) })); } catch { hosts = null; }
      }
    } catch { province = null; }
    const wideInv = wide && identity ? wideInventory(me.record, me.citizen, { wallet, programId: identity.programId, seasonAddress: identity.seasonAddress, seasonId: season.seasonId }) : undefined;
    // (external-wide-orders: the page's land stage of its first village — a wide claim needs it final: NotFinal, Custom 24)
    let landStage = null; try { landStage = landState(me.citizen).stage; } catch { landStage = null; }
    let caravan;
    if (caravanEyes) { reads.push('/h/caravans.json (own entries only)'); try { caravan = await caravanEyes.look({ ...base0, holding }, me.citizen); } catch { caravan = undefined; } }
    return { ...base0, joined: true, faction, holding, settled: st, stores, province, ...(hosts ? { hosts } : {}), landStage, ...(wideInv ? { wideInv } : {}), ...(caravan ? { caravan } : {}),
      ...(war ? { me: { record: me.record, holding: raw, province: own } } : {}) };
  };
}
