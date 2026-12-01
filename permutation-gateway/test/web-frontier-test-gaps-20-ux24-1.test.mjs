// test-gaps-20 (#377 ㉔-1 選択, verify-pr377): the action bar offers only what can be done, and a refused tap's mark is not
// colour alone. #377's own checks live in web-frontier-hand / -land / -next-host-other-village, which the key-free CI did not
// run (node-key-tests.txt "through src/": their import closures reach the page's wallet modules and the vendored BLS code);
// this file is the CI-run copy of the rule, on the small fixture of next-host-other-village, plus what those left open:
//   - every state of the table in verify-pr377 "Every hidden action is illegal in that state", both ways (hidden exactly when
//     the old bar always refused it, offered with no reason otherwise), in JA and EN, and the rendered bar has no trace of it;
//   - a blocked-now order keeps its button and its reason (a tired host away from home: 村へ戻す refused by its stamina);
//   - 昇格 at every tier below the top is offered (the only promote-hiding state is the top tier);
//   - the refusal bar drawn after (over) the ring, at full size whatever the zoom, a pale line over a wider dark underlay,
//     gone with its note; and the map calls the painter for a tapped tile's note (source pin, fmap.mjs).
// KEY-FREE: no key, nothing signed or sent (a `fetch` stub, asserted unused), nothing stored.
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FS } from '../../permutation-server/web/frontier/fstate.mjs';
import { handModel, renderHand } from '../../permutation-server/web/frontier/hud/hand.mjs';
import { promotionOffer } from '../../permutation-server/web/frontier/hud/rulebook.mjs';
import { hostId } from '../../permutation-server/web/frontier/faddr.mjs';
import { baseProduction } from '../../permutation-server/web/frontier/fland.mjs';
import * as ACT from '../../permutation-server/web/frontier/map/actions.mjs';
import { RADIUS, project } from '../../permutation-server/web/map.mjs';
import { tileHex } from '../../permutation-server/web/frontier/fgeo.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';

const village = (tier = 0) => ({ p: 2, q: 0, site: 2, gen: 0, tile: 20, faction: 1, state: 2, order: 1, tier, flags: 0, production: baseProduction(tier), upkeep: Array(8).fill(0n),
  stores: [], reserve: Array(8).fill(0), queue: [], transit: [{ state: 0 }], explore: { state: 0 }, lastOwnerAction: 1000n, finalTs: 1n, shieldUntil: 0n });
const host = (seq, tile, { stamina = 120 } = {}) => ({ id: hostId({ p: 2, q: 0, site: 2, gen: 0, seq }), unit: 0, state: 1, tile, troops: 100000 - seq, staminaValue: stamina, staminaBell: 10, readyBell: 10, pendOp: 0, fromBell: 10 });
const requests = [];
let oldFetch;
before(() => { oldFetch = globalThis.fetch; globalThis.fetch = async u => { requests.push(String(u)); return new Response('{}', { status: 503 }); }; });
after(() => { globalThis.fetch = oldFetch; });
afterEach(() => setLang('ja'));

function scene(entries, sel, { tier = 0, hand = null } = {}) {
  Object.assign(FS, { mode: 'play', season: { programVersion: 3, layoutVersion: 2, endBell: 9999, bellSecs: 600, minLead: 2, maxLead: 72 },
    citizen: { faction: 1 }, holdings: [village(tier)], activeHolding: 0, clock: { genesisTs: 0 }, chain: { now: () => 600 * 10 + 100 }, nowBell: 10, inFlight: 0, compose: null, orders: [], proto: null, sample: false,
    provinces: new Map([['2,0', { province: { p: 2, q: 0, gen: 0, resolvedNext: 10, entries, ticketCohorts: [] } }]]),
    conquest: null, tab: 'map', selected: { kind: 'tile', p: 2, q: 0, idx: sel }, hand: hand ?? (entries.some(e => e.tile === sel) ? { host: String(entries.find(e => e.tile === sel).id), pop: null } : null) });
  return handModel(FS);
}
// ('keeps', the list of other nations' forts in reach, is offered by the season's program version: not part of ㉔-1)
const ids = m => m.buttons.map(b => b.id).filter(id => id !== 'keeps');
const btn = (m, id) => m.buttons.find(b => b.id === id);
const flat = s => String(s ?? '').replace(/\s+/g, ' ');
const REFUSED_WORDS = { ja: /村にいます|ほかに軍勢はいません|いちばん上の段階です/, en: /at the village|no other host|highest tier/i };

for (const lang of ['ja', 'en']) {
  test(`${lang}: a host at its village, alone — the bar is March and Dissolve only; nothing refused is drawn for 村へ戻す / 次の軍勢`, () => {
    setLang(lang);
    const m = scene([host(1, 20)], 20);
    assert.equal(m.kind, 'host');
    assert.deepEqual(ids(m), ['march', 'dissolve']);
    const html = flat(renderHand(m));
    assert.doesNotMatch(html, /hand-return|hand-next/);
    assert.doesNotMatch(html, REFUSED_WORDS[lang]);
    assert.ok(m.buttons.every(b => !b.why), 'nothing on the bar is refused: the two left are legal now');
  });

  test(`${lang}: the same host with a second host — 次の軍勢 is offered, unrefused, with its place; at home 村へ戻す still is not`, () => {
    setLang(lang);
    const m = scene([host(1, 20), host(2, 21)], 20, { hand: { host: String(host(1, 20).id) } });
    assert.deepEqual(ids(m), ['march', 'dissolve', 'next']);
    assert.equal(btn(m, 'next').why, null);
    assert.match(btn(m, 'next').figure, /^[12]\/2$/);
    assert.match(flat(renderHand(m)), /hand-next/);
  });

  test(`${lang}: a rested host away from its village — 村へ戻す is offered and not refused (a legal order never disappears)`, () => {
    setLang(lang);
    const m = scene([host(1, 21)], 21);
    assert.deepEqual(ids(m), ['march', 'return', 'dissolve']);
    assert.equal(btn(m, 'return').why, null);
    assert.match(btn(m, 'return').figure, /\d/, 'how far home is');
  });

  test(`${lang}: a tired host away — 村へ戻す possible in itself, so it stays, refused now with the stamina reason`, () => {
    setLang(lang);
    const m = scene([host(1, 21, { stamina: 30 })], 21);
    assert.deepEqual(ids(m), ['march', 'return', 'dissolve']);
    const ret = btn(m, 'return');
    assert.ok(ret.why, 'refused now');
    assert.equal(ret.why, btn(m, 'march').why, 'the same reason as March (stamina)');
    assert.match(flat(renderHand(m)), /hand-return[^"]*off/, 'drawn off, not removed');
  });

  test(`${lang}: 昇格 is offered at every tier below the top, and only the top tier leaves it out`, () => {
    setLang(lang);
    let top = null;
    for (let tier = 0; tier < 8; tier++) {
      const offer = promotionOffer({ tier, queue: [] });
      const m = scene([], 20, { tier });
      assert.equal(m.kind, 'village');
      if (offer) { assert.ok(ids(m).includes('promote'), `tier ${tier}: promote offered`); assert.notEqual(btn(m, 'promote').why, lang === 'ja' ? 'いちばん上の段階です' : 'This is the highest tier'); }
      else { top ??= tier; assert.ok(!ids(m).includes('promote'), `tier ${tier}: no promotion, no button`); assert.doesNotMatch(flat(renderHand(m)), REFUSED_WORDS[lang]); }
    }
    assert.ok(top !== null && top >= 2, `a top tier exists (${top}), and lower tiers were checked`);
    assert.deepEqual(ids(scene([], 20, { tier: top })), ['build', 'train', 'muster', 'harvest']);
  });
}

/** A context that records what is called on it. */
function recorder() {
  const calls = [];
  return new Proxy({}, { get: (_, k) => (k === 'calls' ? calls : k === 'canvas' ? null : typeof k === 'string' ? (...a) => { calls.push([k, ...a]); } : undefined), set: (_, k, v) => { calls.push(['=', k, v]); return true; } });
}
const near = (a, b) => Math.abs(a - b) < 1e-6;

test('the refusal bar: drawn after the ring (on top), full tile size at any zoom, a pale line over a wider dark underlay', () => {
  const hex = tileHex(2, 0, 20), at = project(hex.q, hex.r);
  for (const zoom of [0.6, 1, 1.3, 2.4]) {
    const g = recorder();
    ACT.paintRefusal(g, hex, { zoom, age: 300 });
    const c = g.calls;
    const strokes = c.map((x, i) => [x, i]).filter(([x]) => x[0] === 'stroke').map(([, i]) => i);
    assert.equal(strokes.length, 4, `zoom ${zoom}: ring (dark, ember) then bar (dark, pale)`);
    const style = i => c.slice(0, i).filter(x => x[0] === '=' && x[1] === 'strokeStyle').at(-1)[2];
    const width = i => c.slice(0, i).filter(x => x[0] === '=' && x[1] === 'lineWidth').at(-1)[2];
    const alpha = i => c.slice(0, i).filter(x => x[0] === '=' && x[1] === 'globalAlpha').at(-1)[2];
    assert.deepEqual(strokes.map(style), ['rgba(14,22,20,.8)', '#ff8a6a', 'rgba(14,22,20,1)', '#ffe9e2']);
    assert.ok(width(strokes[2]) > width(strokes[3]), 'the underlay is wider than the pale line');
    assert.ok(width(strokes[3]) > 0 && alpha(strokes[3]) > 0.9, 'the pale line is drawn, fully');
    // the bar's own path: begun after the ring's strokes, corner to corner of the tile (×RADIUS, not ×zoom)
    const begin = c.findLastIndex((x, i) => x[0] === 'beginPath' && i < strokes[2]);
    assert.ok(begin > strokes[1], 'a path of its own, after the ring');
    const mv = c[begin + 1], ln = c[begin + 2];
    assert.deepEqual([mv[0], ln[0]], ['moveTo', 'lineTo']);
    assert.ok(near(mv[1], at.x + ACT.REFUSAL_BAR.from[0] * RADIUS) && near(mv[2], at.y + ACT.REFUSAL_BAR.from[1] * RADIUS), `zoom ${zoom}: from the upper left`);
    assert.ok(near(ln[1], at.x + ACT.REFUSAL_BAR.to[0] * RADIUS) && near(ln[2], at.y + ACT.REFUSAL_BAR.to[1] * RADIUS), `zoom ${zoom}: to the lower right`);
    assert.ok(Math.hypot(ln[1] - mv[1], ln[2] - mv[2]) > RADIUS * 0.8, 'it crosses the tile, not a dot');
  }
  // still (reduced motion): the same bar at once, at age 0
  const s = recorder(); ACT.paintRefusal(s, hex, { zoom: 1, age: 0, still: true });
  const mv = s.calls.filter(x => x[0] === 'moveTo').at(-1);
  assert.ok(near(mv[1], at.x + ACT.REFUSAL_BAR.from[0] * RADIUS), 'still: full size from the first frame');
  // gone with its note
  const late = recorder(); ACT.paintRefusal(late, hex, { zoom: 1, age: ACT.NOTE_MS + 10 });
  assert.ok(late.calls.filter(x => x[0] === '=' && x[1] === 'globalAlpha').every(x => x[2] === 0));
  assert.deepEqual(Object.keys(ACT.REFUSAL_BAR).sort(), ['from', 'line', 'to', 'under']);
  assert.ok(Object.isFrozen(ACT.REFUSAL_BAR));
});

test('the map paints a tapped tile\'s refusal note with this painter (fmap.mjs, pinned as text)', () => {
  const src = readFileSync(new URL('../../permutation-server/web/frontier/map/fmap.mjs', import.meta.url), 'utf8');
  assert.match(src, /const note = this\.noteOf\(F\);\n\s+if \(note\?\.hex\) \{ paintRefusal\(ctx, note\.hex, \{ zoom: z, age: note\.age, still \}\);/);
});

test('isolation: no request, nothing stored', () => {
  assert.deepEqual(requests, []); assert.equal(globalThis.localStorage, undefined);
});
