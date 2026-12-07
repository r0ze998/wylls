// Living map (workstream 07): the S1 sample world's own layout, without a browser.
// Run from permutation-gateway/screens, under the key-refusing guard:
//   node --import ./codex/no-key-node.mjs --test livingmap/s1-world.check.mjs
// (Not a CI test: the sample world's module graph names key APIs, though this path calls none — the guard proves it.)
//
// What it holds: the sample's things stand where a thing can stand. Seen 2026-11-19 in the photographs: a storehouse
// stood on a lake (the fixture's Province record says every tile is passable; the page's own terrain has three tiles
// of water there), and its caravan set out across the water. And the viewer's village is a record the program could
// have written: the rules' reading speaks of it from the first look (DISCREPANCIES.ja.md 760 (b), 2026-12-07).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from '../server.mjs';
import { HOME_WATER, KEEPS, NEIGHBOURS, controlRecord, s1World } from './s1-world.mjs';
import { decode } from '../../../permutation-server/web/frontier/fcodec.mjs';
import { decodeControl } from '../../../permutation-server/web/frontier/herald.mjs';
import { locate, tileHex } from '../../../permutation-server/web/frontier/fgeo.mjs';
import { villageMaskOf } from '../../../permutation-server/web/frontier/flocalplay-research.mjs';
import { techsOf, tierBaseOf } from '../../../permutation-server/web/frontier/living/facts.mjs';
import { settleS1, workshopAt } from '../../../permutation-server/web/frontier/living/workshop.mjs';
import * as W from '../world.mjs';

const HOME_KEY = `${W.HOME.p},${W.HOME.q}`;

test('nothing of the sample stands on water, on a site, on the keep, or on another thing', async () => {
  const srv = await startServer({ keyless: true });
  try {
    srv.stage('holding');
    const s = s1World({ fixture: srv, now: () => W.LATEST_UNIX });
    const names = Object.keys(s.places), tiles = names.map(n => s.places[n]);
    for (const n of names) assert.ok(Number.isInteger(s.places[n]) && s.places[n] >= 0 && s.places[n] < 61, `${n} has a tile of the Province (${s.places[n]})`);
    for (const n of names) assert.ok(!HOME_WATER.includes(s.places[n]), `${n} does not stand on water (tile ${s.places[n]})`);
    assert.equal(new Set(tiles).size, tiles.length, `each stands on a tile of its own: ${JSON.stringify(s.places)}`);
    const others = names.filter(n => n !== 'village');
    for (const n of others) assert.ok(!W.HOME_SITES.includes(s.places[n]), `${n} does not stand on a site (tile ${s.places[n]})`);
    assert.equal(s.places.village, W.HOME.tile, 'the village is the fixture\'s own');
    const keep = KEEPS[HOME_KEY];
    assert.ok(keep, 'the home Province has a keep');
    assert.ok(!tiles.includes(keep[0]), `nothing stands on the keep's tile (${keep[0]})`);
    assert.ok(!HOME_WATER.includes(keep[0]) && !W.HOME_SITES.includes(keep[0]), 'the keep stands on open land');
    // nor on the tile two rows behind a keep — of the home Province or of one beside it —, where the keep's standard
    // flies: the board draws a structure over a standard, and a palisade there hid it
    for (const [key, k] of Object.entries(KEEPS)) {
      const [p, q] = key.split(',').map(Number), at = tileHex(p, q, k[0]), o = locate(at.q + 1, at.r - 2);
      if (o.p === W.HOME.p && o.q === W.HOME.q) assert.ok(!others.some(n => s.places[n] === o.idx), `nothing behind the keep of ${key} (tile ${o.idx})`);
    }
  } finally { await srv.close(); }
});

test('a caravan of the sample keeps to the land, and goes round the keep', async () => {
  const srv = await startServer({ keyless: true });
  try {
    srv.stage('holding');
    const s = s1World({ fixture: srv, now: () => W.LATEST_UNIX });
    const keep = KEEPS[HOME_KEY][0];
    // (every caravan is on the road at some time of its cycle: looked at over twelve turns)
    const seen = new Set();
    for (let k = 0; k < 12 * 6; k++) {
      for (const c of s.cartsAt(W.LATEST_UNIX + k * 100)) {
        seen.add(c.feed.ownerTag);
        for (const slot of c.slots) for (let i = 0; i < slot.N; i++) {
          assert.ok(!HOME_WATER.includes(slot.TILES[i]), `a caravan's tile ${slot.TILES[i]} is water`);
          assert.notEqual(slot.TILES[i], keep, 'a caravan drives through the keep\'s tile');
        }
      }
    }
    assert.ok(seen.size >= 2, `both caravans were on the road (${[...seen].join(', ')})`);
  } finally { await srv.close(); }
});

test('the viewer\'s village is a record the program could have written: the rules\' reading reads it from its first second — its workshop at full speed; short of ore with `dry`; cold with `cold` —, through the second its queue\'s item is done, and hours on', async () => {
  // (until 2026-12-07 the sample wrote rates the rules do not give, and the rules' reading — the workshop's fire, its
  // smoke, "no ore" — said nothing of the village for its first 25 minutes: DISCREPANCIES.ja.md 760 (b))
  const srv = await startServer({ keyless: true });
  try {
    srv.stage('holding');
    const fixture = W.meRecord(srv.viewer, 'holding');
    for (const [dry, state, lacking] of [[false, 'full', []], ['dry', 'short', ['Ore']], ['cold', 'cold', ['Ore']]]) {
      const s = s1World({ fixture: srv, now: () => W.LATEST_UNIX, dry });
      const me = await s.answer({ method: 'GET' }, new URL(`http://sample.test/h/me/${srv.viewer.wallet}`), { inner: async () => ({ ok: true, status: 200, type: 'application/json', text: JSON.stringify(fixture) }) });
      // (the village as the page reads it: the page's own decoding, with the research mask beside it — herald.mjs)
      const bytes = Uint8Array.from(Buffer.from(me.body.holdings[0].bytes_b64, 'base64')), h = decode('Holding', bytes);
      Object.defineProperty(h, 'researchMask', { value: villageMaskOf(bytes), enumerable: false });
      const how = { tierBase: tierBaseOf(h), techs: techsOf(h, 0) }, first = Number(h.stores[0].t0);
      const done = Math.min(...h.queue.filter(q => q && Number(q.kind) !== 0).map(q => Number(q.doneAt)));
      assert.ok(Number.isFinite(done) && done > first, `the fixture's queue holds an item still to be done (${done})`);
      for (const t of [first, W.LATEST_UNIX, done, done + 600, W.LATEST_UNIX + 6 * 3600]) {
        assert.ok(settleS1(h, t, how), `${dry || 'at full speed'}: the rules' reading reads it ${t - first} s after its stores' second`);
        const w = workshopAt(h, t, how);
        assert.deepEqual([w?.state, w?.lacking], [state, lacking], `${dry || 'at full speed'}: its workshop ${t - first} s after its stores' second`);
      }
    }
  } finally { await srv.close(); }
});

test('the neighbours are of six nations and four tiers, and the keeps of three Provinces are held as the control record says', () => {
  const all = Object.values(NEIGHBOURS).flatMap(h => Object.values(h));
  // (the viewer's own village is Aster's — nation 0 — and a town: with it, every nation and every tier is on the map)
  assert.deepEqual([...new Set([0, ...all.map(v => v[0])])].sort(), [0, 1, 2, 3, 4, 5], 'six nations');
  assert.deepEqual([...new Set([1, ...all.map(v => v[1])])].sort(), [0, 1, 2, 3], 'four tiers');
  assert.equal(Object.keys(KEEPS).length, 3);
  const ctl = decodeControl(controlRecord({ season: 1n, bell: 10 }));
  assert.ok(ctl, 'the page\'s own reader takes the control record');
});
