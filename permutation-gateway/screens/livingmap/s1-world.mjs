// Living map (workstream 07): an S1 SAMPLE WORLD over the keyless fixture, for looking at the S1 things on the map
// (a workshop at work or short of ore, storehouses, caravans on the road, a watchtower, a palisade, the nations'
// stances). SAMPLE VALUES: nothing here was written by a program or read from a chain.
//
// The fixture (server.mjs, still or live) is an M1 world: layout 1, no S1 account, no S1 feed. `s1World` answers, in
// its place (through serve.mjs `answer`):
//   /h/season            the fixture's own record with its Season re-encoded at layout 2, program_version 4 (S1) — as
//                        ws07-s1-pure.screen.mjs does; the clock and everything else of the record are the fixture's
//   /h/me/{wallet}       the viewer's Citizen and Holding re-encoded at layout 2 by the SDK's own encoder, with a
//                        WORKSHOP in the village: arms production of one workshop, and the ore, wood and arms stores
//                        as a workshop at full speed leaves them — or, with `dry`, an ore store that stands at 0 and
//                        arms made at the share the village's own ore sustains (holding.rs: the conversion rule)
//   /h/province/…        every Province re-encoded at layout 2; the viewer's home Province also carries the caravans'
//                        slots (the tile each stands on at the start of each turn: caravan.rs `schedule`) and the
//                        structures' entries
//   /h/caravans.json     two storehouses and the caravans on the road now: one of the viewer's (ore, from its
//                        storehouse to its village) and one of another nation's (wood, between that nation's two
//                        storehouses). Each caravan's `path` is the fastest path the page's own planner finds
//                        (frontier/fcaravan.mjs), its `runs` the schedule of that walk, its `arriveTs` the walk's end
//   /h/structures.json   a watchtower of the viewer's and a watchtower and a palisade of the other nation's
//   /h/nations.json      the stances: the viewer's nation at war with that nation, passage with the rest
// Everything else is the fixture's own answer.
//
// The caravans keep going: each leaves again every `cycle` turns, by the world's clock (`now()`), so a live world
// (serve.mjs --live) always has carts on the road and a still one (its clock stands) has them where they were.
import { decodeAccount, encodeAccount } from '../../../permutation-server/web/sdk/frontier/codec.mjs';
import { fastestPath, pack, stepSecsOf } from '../../../permutation-server/web/frontier/fcaravan.mjs';
import { DIRECTIONS, TILE_OFFSETS, locate, tileHex } from '../../../permutation-server/web/frontier/fgeo.mjs';
import { decode as fromBase58 } from '../../../permutation-server/web/sdk/base58.mjs';
import * as W from '../world.mjs';

const { HOME, GENESIS_TS } = W;
/** The other nation's owner's tag (a sample). */
export const OTHER_TAG = 0x5eed_00c2n;
export const VIEWER_NATION = 0, OTHER_NATION = 2;
const BELL = 600, MILLI = 1000n;
/** arms.rs: a workshop makes 4 arms an hour from 8 ore and 4 wood. */
const WORKSHOP = Object.freeze({ arms: 4n * MILLI, ore: 8n * MILLI, wood: 4n * MILLI });
/** caravan.rs: a slot of a Province holds the tiles of at most 8 turns; no raid. */
const SLOT_TILES = 8, RAID_NONE = 0xff;
/** map/s1marks.mjs caravanId (caravan.rs `caravan_id`). */
export const caravanId = (ownerTag, seq) => (1n << 63n) | ((BigInt(ownerTag) & 0x7fffffffffffn) << 16n) | (BigInt(seq) & 0xffffn);

const b64 = bytes => Buffer.from(bytes).toString('base64');
/** An account of the fixture (base64, layout 1) at layout 2, its values passed through `patch`. */
const v2 = (kind, base64, patch = x => x) => b64(encodeAccount(kind, patch({ ...decodeAccount(kind, Buffer.from(base64, 'base64'), { profile: 1 }), LAYOUT_VERSION: 2 }), { profile: 2 }));
const dist = (a, b) => { const A = TILE_OFFSETS[a], B = TILE_OFFSETS[b], dq = A.q - B.q, dr = A.r - B.r; return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2; };

/** caravan.rs `schedule`: the tile a caravan that left at `departTs` stands on at the start of each turn, one run a Province. `steps`: `[{p, q, tile, at}]` (seconds from departure). */
export function scheduleOf(departTs, origin, steps) {
  const total = steps.length ? steps[steps.length - 1].at : 0, runs = [];
  let b = Math.floor((departTs - GENESIS_TS) / BELL) + 1, k = 0;
  for (;;) {
    const t = GENESIS_TS + BELL * b - departTs;
    if (t <= 0) { b++; continue; }
    if (t >= total) break;
    while (k < steps.length && steps[k].at <= t) k++;
    const at = k === 0 ? origin : steps[k - 1], last = runs[runs.length - 1];
    if (last && last.p === at.p && last.q === at.q) last.tiles.push(at.tile);
    else runs.push({ p: at.p, q: at.q, firstBell: b, tiles: [at.tile] });
    b++;
  }
  return runs;
}

/**
 * A ring's overview as an S1 herald serves it (herald.mjs decodeOverviewV2: PSFOV2, 40 B a Province), made from the
 * fixture's own (PSFOV1, 24 B a Province): the same header under the other magic, each record followed by what an S1
 * world adds — nobody occupies a site (7), no siege, a site with a village is a holding (1) and any other is free
 * (3), no keep (0xff, no troops), nothing immune. The page of an S1 season asks for this file and says on the map
 * that a ring's villages were not read when it does not come.
 */
export function overviewV2(v1) {
  const HEADER = 32, V1 = 24, V2 = 40, b = Uint8Array.from(v1);
  if (b.length < HEADER || Buffer.from(b.subarray(0, 8)).toString('latin1') !== 'PSFOV1\0\0') return null;
  const n = b[18] | (b[19] << 8);
  if (b.length !== HEADER + n * V1) return null;
  const out = new Uint8Array(HEADER + n * V2);
  out.set(b.subarray(0, HEADER));
  out.set(Buffer.from('PSFOV2\0\0', 'latin1'));
  for (let i = 0; i < n; i++) {
    const from = HEADER + i * V1, o = HEADER + i * V2;
    out.set(b.subarray(from, from + V1), o);
    out.set([0xff, 0xff, 0xff, 0xff, 0x0f], o + 24);                       // occupiers: 12 × 3 bits, all "none"
    const sites = b[from + 9] | (b[from + 10] << 8) | (b[from + 11] << 16);
    let kinds = 0;
    for (let s = 0; s < 12; s++) kinds |= (((sites >> (2 * s)) & 3) === 1 ? 1 : 3) << (2 * s);
    out.set([kinds & 255, (kinds >> 8) & 255, (kinds >> 16) & 255], o + 32);   // (the siege states before them stay 0)
    out[o + 35] = 0xff;                                                    // no keep
  }
  return out;
}

/**
 * The S1 sample world over `fixture` (a keyless fixture server): `{answer(req, url, {inner}), places, cartsAt(now)}`.
 * `now()`: the world's clock in chain seconds (a live world's, or a still one's fixed time). `dry`: the village's
 * workshop is short of ore.
 */
export function s1World({ fixture, now = () => W.LATEST_UNIX, dry = false } = {}) {
  // (the page knows its own things by the tag it reads from its Citizen's ADDRESS: the first 8 bytes, little-endian —
  // people/identity.mjs tagOf, people/ui.mjs ownTag; the feeds name the viewer by that tag)
  const VIEWER_TAG = (() => { const a = fromBase58(fixture.viewer.citizen); let t = 0n; for (let i = 7; i >= 0; i--) t = (t << 8n) | BigInt(a[i]); return t; })();
  // ---- the home Province as the fixture has it: where its sites, its camp and its hosts are, and what is passable
  const home = decodeAccount('Province', Buffer.from(W.provinceEnvelope(HOME.p, HOME.q, W.BELL, 'holding').bytes, 'base64'), { profile: 1 });
  const land = { p: HOME.p, q: HOME.q, passable: home.PASSABLE_MASK, rough: home.ROUGH_MASK, road: home.ROAD_MASK };
  const taken = new Set([...Array.from(home.SITES ?? []).slice(0, home.SITE_COUNT ?? 12), ...(home.CAMP ?? []).filter(c => c.STATE === 1).map(c => c.TILE), ...(home.ENTRIES ?? []).filter(e => e.STATE !== 0).map(e => e.TILE)]);
  const free = t => ((BigInt(land.passable) >> BigInt(t)) & 1n) === 1n && !taken.has(t);
  const all = [...Array(61).keys()].filter(free);
  // (chosen by geometry, so a fixture whose village moved still gets a sensible layout: the storehouses far from the
  // village and from each other, the towers where they see the roads)
  const pick = (score, not = []) => all.filter(t => !not.includes(t)).sort((a, b) => score(b) - score(a) || a - b)[0];
  const ownVault = pick(t => Math.min(dist(t, HOME.tile), 6) * 3 + TILE_OFFSETS[t].q);
  const otherVaultA = pick(t => (dist(t, HOME.tile) >= 3 ? 10 : 0) + dist(t, ownVault) - TILE_OFFSETS[t].q, [ownVault]);
  const otherVaultB = pick(t => (dist(t, HOME.tile) >= 3 ? 10 : 0) + Math.min(dist(t, otherVaultA), 5) * 2 + Math.min(dist(t, ownVault), 3), [ownVault, otherVaultA]);
  const ownTower = pick(t => (dist(t, HOME.tile) === 2 ? 10 : 0) + (dist(t, ownVault) <= 3 ? 3 : 0), [ownVault, otherVaultA, otherVaultB]);
  const otherTower = pick(t => (dist(t, otherVaultA) === 2 ? 10 : 0) + dist(t, HOME.tile), [ownVault, otherVaultA, otherVaultB, ownTower]);
  const otherPalisade = pick(t => (dist(t, otherTower) === 1 ? 10 : 0) + dist(t, HOME.tile), [ownVault, otherVaultA, otherVaultB, ownTower, otherTower]);
  const places = { village: HOME.tile, ownVault, otherVaultA, otherVaultB, ownTower, otherTower, otherPalisade };
  const cover = tile => all.concat([...taken]).filter(t => dist(t, tile) <= 2).sort((a, b) => a - b);

  // ---- the caravans: the page's own planner finds each road; the schedule is the rules' own
  const place = (kind, tile, at = 0) => ({ kind, p: HOME.p, q: HOME.q, at, gen: 1, tile });
  const road = (from, to) => {
    const origin = { p: HOME.p, q: HOME.q, tile: from }, found = fastestPath(origin, { p: HOME.p, q: HOME.q, tile: to }, [land]);
    if (!found) return null;
    const secs = stepSecsOf(origin, found.dirs, [land]);
    let h = tileHex(HOME.p, HOME.q, from);
    const steps = found.dirs.map((d, i) => { h = { q: h.q + DIRECTIONS[d][0], r: h.r + DIRECTIONS[d][1] }; const at = locate(h.q, h.r); return { p: at.p, q: at.q, tile: at.idx, at: secs[i] }; });
    return { origin, dirs: found.dirs, steps, total: secs[secs.length - 1] };
  };
  const t0 = now();
  const carts = [
    { owner: VIEWER_TAG, faction: VIEWER_NATION, src: place(2, ownVault), dst: place(1, HOME.tile, HOME.site), cargo: [0, 0, 0, 200, 0, 0, 0, 0], cycle: 5, lead: 0.3, road: road(ownVault, HOME.tile) },
    { owner: OTHER_TAG, faction: OTHER_NATION, src: place(2, otherVaultA), dst: place(2, otherVaultB), cargo: [0, 300, 0, 0, 0, 0, 0, 0], cycle: 6, lead: 0.55, road: road(otherVaultA, otherVaultB) },
  ].filter(c => c.road && c.road.steps.length > 0);
  // (each cart is `lead` of its way along when this world starts, and leaves again every `cycle` turns)
  for (const c of carts) c.phase = Math.floor(t0 - c.lead * c.road.total);
  /** The caravans on the road at chain time `t`: `[{…feed fields, slots: [{…Province slot}]}]`. */
  function cartsAt(t) {
    const out = [];
    for (const c of carts) {
      const period = c.cycle * BELL, n = Math.floor((t - c.phase) / period), depart = c.phase + n * period;
      if (!(t - depart < c.road.total)) continue;
      const seq = 1 + (((n % 60000) + 60000) % 60000), runs = scheduleOf(depart, c.road.origin, c.road.steps);
      out.push({
        feed: { ownerTag: String(c.owner), seq, faction: c.faction, src: c.src, dst: c.dst, steps: c.road.dirs.length, cargo: c.cargo, arriveTs: depart + c.road.total,
          runs: runs.map(r => ({ p: r.p, q: r.q, firstBell: r.firstBell, n: r.tiles.length })), raided: false, path: [...pack(c.road.dirs)], provinces: [[HOME.p, HOME.q]] },
        slots: runs.filter(r => r.p === HOME.p && r.q === HOME.q && r.tiles.length <= SLOT_TILES).map(r => ({ ID: caravanId(c.owner, seq), FACTION: c.faction, N: r.tiles.length, RAID_OFF: RAID_NONE, RAID_POS: 0, FIRST_BELL: r.firstBell,
          TILES: Uint8Array.from({ length: SLOT_TILES }, (_, i) => r.tiles[i] ?? 0), RAIDER: 0n })),
        depart, total: c.road.total,
      });
    }
    return out;
  }
  const structures = [
    { tile: ownTower, kind: 1, faction: VIEWER_NATION, ownerTag: String(VIEWER_TAG), sent: 2 },
    { tile: otherTower, kind: 1, faction: OTHER_NATION, ownerTag: String(OTHER_TAG), sent: 0 },
    { tile: otherPalisade, kind: 2, faction: OTHER_NATION, ownerTag: String(OTHER_TAG), sent: 0 },
  ];

  // ---- the accounts at layout 2
  const season = bytes => v2('Season', bytes, s => ({ ...s, PROGRAM_VERSION: 4 }));
  function holding(bytes) {
    return v2('Holding', bytes, h => {
      const big = x => BigInt(x ?? 0);
      // what the village makes an hour (thousandths): the fixture's own where it says, else a town's; one workshop
      const prod = Array.from(h.PRODUCTION ?? [], big), base = [72_000n, 55_000n, 30_000n, 21_000n, 0n, 22_000n, 7_000n, 0n];
      const production = prod.map((p, i) => (p > 0n ? p : base[i]));
      // (`dry`: the village's own ore is 6 an hour — the least the S1 rules give — against the 8 a workshop uses;
      // 'cold': it makes no ore at all, which S1 gives no village: only for looking at the cold forge)
      if (dry) production[3] = dry === 'cold' ? 0n : 6_000n;
      production[4] = WORKSHOP.arms;
      const share = production[3] >= WORKSHOP.ore ? 1000n : (production[3] * 1000n) / WORKSHOP.ore;   // thousandths of full speed when the ore store is empty
      const stores = (h.STORES ?? []).map((a, i) => {
        const s = { ...a };
        // (short of ore the workshop uses its inputs at the same share it runs at: holding.rs limited_rates)
        if (i === 1) s.RATE = big(a.RATE) - (dry ? (WORKSHOP.wood * share) / 1000n : WORKSHOP.wood);
        if (i === 3) { if (dry) { s.VALUE = 0n; s.RATE = production[3] - (WORKSHOP.ore * share) / 1000n; s.FRAC = 0n; } else s.RATE = production[3] - WORKSHOP.ore; }
        if (i === 4) { s.VALUE = 60_000n; s.CAP = 2_000_000n; s.RATE = dry ? (WORKSHOP.arms * share) / 1000n : WORKSHOP.arms; }
        return s;
      });
      return { ...h, PRODUCTION: production, STORES: stores, TERRAIN_ORE: dry ? 4_000n : 14_000n };
    });
  }
  const citizen = bytes => v2('Citizen', bytes, c => ({ ...c, VAULTS: 1, TOWERS: 1, CARAVANS: 1 }));
  function province(bytes, p, q) {
    const plain = v2('Province', bytes);
    if (p !== HOME.p || q !== HOME.q) return plain;
    // (the layout-2 Province as the SDK decodes it has its S1 tables at their full lengths, all empty: the home
    // Province's are filled from the caravans on the road now and from the structures)
    const pv = decodeAccount('Province', Buffer.from(plain, 'base64'), { profile: 2 });
    const slots = cartsAt(now()).flatMap(c => c.slots);
    const CARAVANS = (pv.CARAVANS ?? []).map((s, i) => slots[i] ?? s);
    const STRUCTURES = (pv.STRUCTURES ?? []).map((s, i) => (structures[i] ? { KIND: structures[i].kind, TILE: structures[i].tile, FACTION: structures[i].faction, GEN: 1 } : s));
    return b64(encodeAccount('Province', { ...pv, CARAVANS, STRUCTURES }, { profile: 2 }));
  }
  const feeds = () => {
    const stances = Array.from({ length: 6 }, (_, a) => Array.from({ length: 6 }, (_, b) => (a === b ? 2 : 1)));
    stances[VIEWER_NATION][OTHER_NATION] = 0; stances[OTHER_NATION][VIEWER_NATION] = 0;
    return {
      caravans: { v: 1,
        vaults: [
          { p: HOME.p, q: HOME.q, tile: ownVault, ownerTag: String(VIEWER_TAG), faction: VIEWER_NATION, gen: 1, stores: [0, 120, 0, dry ? 0 : 400, 0, 0, 0, 0], cap: 5000 },
          { p: HOME.p, q: HOME.q, tile: otherVaultA, ownerTag: String(OTHER_TAG), faction: OTHER_NATION, gen: 1 },
          { p: HOME.p, q: HOME.q, tile: otherVaultB, ownerTag: String(OTHER_TAG), faction: OTHER_NATION, gen: 1 },
        ],
        moving: cartsAt(now()).map(c => c.feed) },
      structures: { v: 1, structures: structures.map(s => ({ p: HOME.p, q: HOME.q, tile: s.tile, kind: s.kind, faction: s.faction, ownerTag: s.ownerTag, gen: 1, notify: s.kind === 1 ? 1 : 0, cover: s.kind === 1 ? cover(s.tile) : [], sent: s.sent })), sightings: [] },
      nations: { v: 1, stances, proposals: [], expelled: [], domesticRaids: [] },
    };
  };

  /** serve.mjs `answer`: the S1 answers, or null for the fixture's own. `inner(path)` fetches the fixture's answer. */
  async function answer(req, url, { inner }) {
    if (req.method !== 'GET') return null;
    const path = url.pathname;
    let m;
    if ((m = /^\/h\/(caravans|structures|nations)\.json$/.exec(path))) return { body: feeds()[m[1]] };
    // (a ring's villages as an S1 herald lists them: the fixture's own list in the S1 file's form)
    if ((m = /^\/h\/overview2\/(\d+)\/([\w-]+)\.bin$/.exec(path))) {
      const r = await inner(`/h/overview/${m[1]}/${m[2]}.bin${url.search}`), made = r.ok ? overviewV2(r.bytes) : null;
      return made ? { body: made, type: 'application/octet-stream' } : { status: r.ok ? 502 : r.status, body: r.ok ? JSON.stringify({ ok: false, code: 'BadOverview' }) : r.text, type: r.type };
    }
    if (path !== '/h/season' && !/^\/h\/(me|province)\//.test(path)) return null;
    const r = await inner(path + url.search);
    let j = null;
    try { j = JSON.parse(r.text); } catch { j = null; }
    if (!r.ok || !j || typeof j !== 'object') return { status: r.status, body: r.text, type: r.type };
    if (path === '/h/season') return { body: typeof j.bytes_b64 === 'string' ? { ...j, bytes_b64: season(j.bytes_b64) } : j };
    if (path.startsWith('/h/me/')) {
      return { body: { ...j, citizen: j.citizen?.bytes_b64 ? { ...j.citizen, bytes_b64: citizen(j.citizen.bytes_b64) } : j.citizen, holdings: (j.holdings ?? []).map(h => (h?.bytes_b64 ? { ...h, bytes_b64: holding(h.bytes_b64) } : h)) } };
    }
    if ((m = /^\/h\/province\/(-?\d+),(-?\d+)\//.exec(path))) return { body: typeof j.bytes === 'string' ? { ...j, bytes: province(j.bytes, Number(m[1]), Number(m[2])) } : j };
    return null;
  }
  return { answer, places, cartsAt, feeds };
}
