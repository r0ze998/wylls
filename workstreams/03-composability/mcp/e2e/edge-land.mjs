// (2026-12-27, launch) THE EDGE OF WORLD 4, for tests on this machine: ring 128 over the simulated World 4 (permutation-gateway/screens/w4,
// whose own land ends at ring 4), in the world's public files: the season's rings, the ring's overview, its provinces, and what a
// player's own record says of a village there or of a request for one. Nobody lives there but whom a test puts there.
// KEY-FREE, no network; every byte is written by the page's own codec, from a province and a record of that simulated world.
import { HOST } from '../../../../permutation-gateway/screens/w4/operator.mjs';
import { decodeAccount, encodeAccount } from '../../../../permutation-server/web/sdk/frontier/codec.mjs';
import { decode } from '../../../../permutation-server/web/sdk/base58.mjs';
import { ringProvinces, ringOf } from '../../../../permutation-server/web/frontier/fgeo.mjs';
import { OVERVIEW_HEADER, OVERVIEW2_MAGIC, OVERVIEW2_RECORD, KEEP_TILE_NONE } from '../../../../permutation-server/web/frontier/herald.mjs';

export const EDGE = 128;
/** A village's rent (1,280 bytes, at devnet's 5,080 lamports a byte). A request puts it into its player's record; the village takes it from there, and after a request that others won it stays. */
export const RENT = (1280 + 128) * 5_080;
const PROFILE = { profile: 2 }, SITES = 12, at = x => `${x.p},${x.q}`;
const bytesOf = b64 => Uint8Array.from(Buffer.from(b64, 'base64')), b64 = b => Buffer.from(b).toString('base64');
const pack = (vals, width, n) => { let v = 0n; vals.forEach((x, i) => { v |= BigInt(x) << BigInt(width * i); }); return Uint8Array.from({ length: n }, (_, j) => Number((v >> BigInt(8 * j)) & 0xffn)); };

/** The file `/h/overview2/<ring>/latest.bin` of `provinces`: `[{p, q, states, owners}]`, for each place its state (herald.mjs SITE_STATE) and whose village it is (7: nobody's). */
export function overviewFile({ seasonId, ring, turn, provinces }) {
  const list = [...provinces].sort((a, b) => a.p - b.p || a.q - b.q), out = new Uint8Array(OVERVIEW_HEADER + OVERVIEW2_RECORD * list.length), dv = new DataView(out.buffer);
  out.set(Buffer.from(OVERVIEW2_MAGIC, 'latin1'), 0);
  dv.setBigUint64(8, BigInt(seasonId), true); dv.setUint16(16, ring, true); dv.setUint16(18, list.length, true); dv.setUint32(20, turn, true); dv.setBigUint64(24, 1n, true);
  list.forEach((x, i) => {
    const o = OVERVIEW_HEADER + OVERVIEW2_RECORD * i;
    dv.setInt16(o, x.p, true); dv.setInt16(o + 2, x.q, true);
    out.set(pack(x.owners, 3, 5), o + 4); out.set(pack(x.states, 2, 3), o + 9); out[o + 19] = 4; dv.setUint32(o + 20, turn, true);
    out.set(pack(Array(SITES).fill(7), 3, 5), o + 24); out.set(pack(x.states.map(s => (s === 1 ? 0 : 3)), 2, 3), o + 32); out[o + 35] = KEEP_TILE_NONE;
  });
  return out;
}

/**
 * Opens the edge of the world of `g` (march-world.mjs marchWorld). → `{open, down, asked, settle, ask, draw, lands}`:
 *   `open` false: the ring is not open yet; `down(path)`: whether a public file does not answer now; `reads`: the files of the edge that were read;
 *   `settle({p, q, site, nation, wallet})`: a village stands there (of `wallet`, who is in the world; without one: of somebody);
 *   `taken({p, q, site})`: whether one does; `ask({wallet, sites, turn, funder})`: a request that is not decided (`funder`: the address that paid its rent); `draw(wallet)`: it is decided: the
 *   first of its places that is free, or none; `rents`: the players in whose record a rent lies → who paid it (null: not said).
 */
export function openEdge(g) {
  const { w, op } = g, lands = new Map(), requests = [], rents = new Map(), reads = [], inner = op.fetch;   // (lands: province → its villages by place)
  const like = w.provinces().find(v => v.ring === 3 && v.siteCount === SITES), base = decodeAccount('Province', bytesOf(w.herald(`/h/province/${at(like)}/latest`).json.bytes), PROFILE), free = base.SITE_MIRROR[0];
  const here = x => [...(lands.get(at(x))?.values() ?? [])], taken = s => lands.get(at(s))?.has(s.site) === true;
  const json = body => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

  function province(x) {
    const own = here(x), asked = new Map();
    for (const r of requests) if (r.sites.some(s => at(s) === at(x))) asked.set(r.turn, (asked.get(r.turn) ?? 0) + 1);
    return encodeAccount('Province', { ...base, P: x.p, Q: x.q, RING: EDGE, RESOLVED_NEXT: w.turn(), N_SITES_USED: own.length,
      SITE_MIRROR: base.SITE_MIRROR.map((m, s) => { const v = own.find(o => o.site === s); return v ? { ...free, STATE: 1, FACTION: v.nation } : m; }),
      TICKET_COHORTS: base.TICKET_COHORTS.map((c, i) => { const r = [...asked][i]; return r ? { BELL: r[0], FILED: r[1], SETTLED: 0 } : c; }) }, PROFILE);
  }
  const overview = () => overviewFile({ seasonId: w.seasonId, ring: EDGE, turn: w.turn(), provinces: ringProvinces(EDGE).map(x => { const own = here(x), of = site => own.find(v => v.site === site); return { ...x, states: Array.from({ length: SITES }, (_, n) => (of(n) ? 1 : 0)), owners: Array.from({ length: SITES }, (_, n) => of(n)?.nation ?? 7) }; }) });
  /** A player's own record, with its request, with the rent that this or an earlier one left there, or with its village at the edge instead of the one that stands for it in the simulated world. */
  function me(record) {
    const mine = requests.find(r => r.wallet === record.wallet), home = [...lands.values()].flatMap(x => [...x.values()]).find(v => v.wallet === record.wallet);
    if (!record.citizen || (!mine && !home && !rents.has(record.wallet))) return record;
    const c = decodeAccount('Citizen', bytesOf(record.citizen.bytes_b64), PROFILE), site = s => ({ P: s?.p ?? 0, Q: s?.q ?? 0, SITE: s?.site ?? 0 });
    if (mine) Object.assign(c, { TICKET_BELL: mine.turn, TICKET_NEXT: 0, TICKET_SITES: [0, 1, 2].map(i => site(mine.sites[i])) });
    if (rents.has(record.wallet)) Object.assign(c, { TICKET_ESCROW: BigInt(RENT), TICKET_FUNDER: rents.get(record.wallet) ? decode(rents.get(record.wallet)) : new Uint8Array(32) });
    const holdings = !home ? record.holdings : record.holdings.map(h => ({ address: w.A.of('Holding', home), bytes_b64: b64(encodeAccount('Holding', { ...decodeAccount('Holding', bytesOf(h.bytes_b64), PROFILE), ...site(home) }, PROFILE)) }));
    if (home) c.HOLDING = c.HOLDING.map((h, i) => (i === 0 ? { ...h, ...site(home) } : h));
    return { ...record, citizen: { ...record.citizen, bytes_b64: b64(encodeAccount('Citizen', c, PROFILE)) }, holdings };
  }

  const edge = {
    open: true, down: () => false, reads, requests, rents, taken,
    lands: nation => ringProvinces(EDGE).filter(x => w.nationOf(x.p, x.q) === nation),
    settle(v) {
      if (v.wallet) { const n = w.player(v.wallet).faction, land = w.provinces().find(x => x.ring === 2 && w.nationOf(x.p, x.q) === n); w.found({ wallet: v.wallet, p: land.p, q: land.q, site: land.siteMirror.findIndex(m => m.state === 0) }); }
      if (!lands.has(at(v))) lands.set(at(v), new Map());
      lands.get(at(v)).set(v.site, { ...v });
    },
    ask({ funder = null, ...r }) { requests.push({ turn: w.turn(), ...r }); if (!rents.has(r.wallet)) rents.set(r.wallet, funder); },
    draw(wallet) {
      const i = requests.findIndex(r => r.wallet === wallet), [r] = requests.splice(i, 1), won = r.sites.find(s => !taken(s)) ?? null;
      if (won) rents.delete(wallet);
      if (won && w.player(wallet)) edge.settle({ ...won, nation: w.player(wallet).faction, wallet }); else if (won) edge.settle({ ...won, nation: r.nation });
      return won;
    },
  };
  op.fetch = async (url, init) => {
    const u = new URL(String(url)), path = u.pathname;
    if (u.origin !== HOST || (init?.method ?? 'GET') !== 'GET') return inner(url, init);
    if (edge.down(path)) return new Response('busy', { status: 503 });
    const pv = /^\/h\/province\/(-?\d+),(-?\d+)\/latest$/.exec(path), x = pv ? { p: Number(pv[1]), q: Number(pv[2]) } : null;
    if (edge.open && path === `/h/overview2/${EDGE}/latest.bin`) { reads.push(path); return new Response(overview(), { status: 200 }); }
    if (edge.open && x && ringOf(x.p, x.q) === EDGE) { reads.push(path); return json({ v: 1, key: `pv:${at(x)}`, bell: w.turn(), slot: 1, seq: '2', head: '7e'.repeat(32), bytes: b64(province(x)), slots: [], day: null, inputs: null }); }
    const r = await inner(url, init);
    if (r.status !== 200 || !/^\/h\/(season|me\/\w+)$/.test(path)) return r;
    const body = await r.json();
    if (path !== '/h/season') return json(me(body));
    return json({ ...body, rMaxCeiling: EDGE, ...(edge.open ? { rMax: EDGE, ringsOpened: EDGE + 1, rings: [...body.rings, { d: EDGE, seed: body.rings[0].seed }] } : {}) });
  };
  return edge;
}
