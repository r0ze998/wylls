// Living map (workstream 07): a CROWDED sample world for measuring the map, in the screens fixture.
//
// `fixture.openRings(4); fixture.heraldWith(denseWorld({ keep: [HOME] }))` answers, for every province of rings 2 and 3
// (30 provinces, the home rings of all six nations) except the ones in `keep`:
//   /h/province/{P},{Q}/…   the fixture's own Province with every site held by the nation of its wedge
//   /h/overview/{d}/…       the fixture's overview with those provinces' site codes and owners saying the same
//   /h/roster/{d}/…         the fixture's roster with a villager on each of those sites (what the map draws)
// It is ws08/full-heartland.mjs (one nation's wedge) widened to all six wedges; nothing here is a rule, it is
// occupancy as a herald would show it. A kept province (the viewer's home) is the fixture's own, village and hosts.
// 29 provinces × 12 sites = 348 villages with the home kept.
import { ringProvinces, wedgeOf } from '../../../permutation-server/web/frontier/fgeo.mjs';
import { homeWedge } from '../../../permutation-server/web/frontier/fland.mjs';
import { decode } from '../../../permutation-server/web/frontier/fcodec.mjs';
import * as W from '../world.mjs';

export const DENSE_RINGS = Object.freeze([2, 3]);
const SITES = 12;
const NATIONS = [0, 1, 2, 3, 4, 5];
/** The nation whose home wedge a province lies in (null: no nation's). */
export const nationAt = (p, q) => { const w = wedgeOf(p, q); const f = NATIONS.find(n => homeWedge(n) === w); return f === undefined ? null : f; };

/** `fixture.heraldWith(denseWorld({keep}))`: see the head of this file. `keep`: provinces `{p, q}` left as the fixture has them. */
export function denseWorld({ keep = [] } = {}) {
  const kept = new Set(keep.map(k => `${k.p},${k.q}`));
  const filled = new Map();   // "p,q" → nation
  for (const d of DENSE_RINGS) for (const pr of ringProvinces(d)) { const f = nationAt(pr.p, pr.q); if (f !== null && !kept.has(`${pr.p},${pr.q}`)) filled.set(`${pr.p},${pr.q}`, f); }
  const sorted = d => ringProvinces(d).sort((a, b) => a.p - b.p || a.q - b.q);   // the order world.mjs writes a ring in
  return (path, stage) => {
    let m;
    if ((m = /^\/h\/province\/(-?\d+),(-?\d+)\/(latest|\d+)$/.exec(path))) {
      const p = Number(m[1]), q = Number(m[2]), faction = filled.get(`${p},${q}`);
      if (faction === undefined) return null;
      const env = W.provinceEnvelope(p, q, m[3] === 'latest' ? W.BELL : Number(m[3]), stage);
      const { kind, ...pv } = decode('Province', Buffer.from(env.bytes, 'base64'));
      pv.siteMirror = pv.siteMirror.map(site => ({ ...site, state: 1, faction, order: 1, tier: 1, gen: 0, garrison: 90_000 }));
      pv.nSitesUsed = pv.siteMirror.filter(x => x.state === 1).length;
      pv.entries = []; pv.nEntries = 0;
      return { json: { ...env, bytes: Buffer.from(W.encode('Province', pv)).toString('base64') } };
    }
    if ((m = /^\/h\/overview\/(\d+)\/(?:latest|\d+)\.bin$/.exec(path)) && DENSE_RINGS.includes(Number(m[1]))) {
      const d = Number(m[1]), out = Buffer.from(W.overview(d));
      sorted(d).forEach((pr, i) => {
        const faction = filled.get(`${pr.p},${pr.q}`);
        if (faction === undefined) return;
        const o = 32 + 24 * i;
        let owners = 0n, sites = 0;
        for (let s = 0; s < SITES; s++) { owners |= BigInt(faction) << BigInt(3 * s); sites |= 1 << (2 * s); }
        for (let j = 0; j < 5; j++) out[o + 4 + j] = Number((owners >> BigInt(8 * j)) & 0xffn);
        out[o + 9] = sites & 0xff; out[o + 10] = (sites >> 8) & 0xff; out[o + 11] = (sites >> 16) & 0xff;
        for (let f = 0; f < 7; f++) out[o + 12 + f] = f === faction ? SITES : 0;
        out[o + 19] = 0;
      });
      return { bytes: out };
    }
    if ((m = /^\/h\/roster\/(\d+)\/latest\.bin$/.exec(path)) && DENSE_RINGS.includes(Number(m[1]))) {
      const d = Number(m[1]), out = Buffer.from(W.roster(d)), dv = new DataView(out.buffer, out.byteOffset, out.byteLength);
      sorted(d).forEach((pr, i) => {
        if (!filled.has(`${pr.p},${pr.q}`)) return;
        const o = 32 + 196 * i;
        for (let s = 0; s < SITES; s++) {
          dv.setBigUint64(o + 4 + s * 16, 0x5eed0000n + BigInt((pr.p + 64) * 4096 + (pr.q + 64) * 16 + s), true);
          dv.setUint32(o + 12 + s * 16, 1, true);
          out[o + 16 + s * 16] = (s + i) % 4;
        }
      });
      return { bytes: out };
    }
    return null;
  };
}
