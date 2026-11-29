// fix-loop34 (loop-play34 BREAK-1 and BREAK-3; BREAK-2 is in web-frontier-local-muster-wait-controller.test.mjs, where the
// real controller's muster press is driven).
//
// BREAK-1: from a host on the camp at (-2,-1) the guide's "March on the demo keep" and the keep row (Province -1,-3,
// "reachable") opened an order card that could not be sent: the planned route crossed (-2,-2), which has no Province
// (the herald answers NotFound; the program refuses such a path at Reveal), while the open (-1,-2) beside it would do.
// Every page planner now passes the same `closed` test (map/world.mjs closedPlaceOf) to fmarch.mjs planRoute, which
// routes around such provinces: the card, the keep list, the board's lit keeps and the guide cannot disagree.
// BREAK-3: the defender row's 「守りに向かう」 / "Defend" looked like a button and was plain text; it is a button now.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as W from '../../permutation-server/web/frontier/wasm.mjs';
import { planRoute, closedRouteHexes } from '../../permutation-server/web/frontier/fmarch.mjs';
import { reachableKeeps } from '../../permutation-server/web/frontier/fkeepreach.mjs';
import { closedPlaceOf, closedRevOf, worldOf } from '../../permutation-server/web/frontier/map/world.mjs';
import { renderReach } from '../../permutation-server/web/frontier/screens/conquest.mjs';
import { tileHex } from '../../permutation-server/web/frontier/fgeo.mjs';

afterEach(() => setLang('ja'));
const web = rel => readFileSync(new URL(`../../permutation-server/web/frontier/${rel}`, import.meta.url), 'utf8');
const CJK = /[぀-ヿ㐀-鿿]/;

const WASM = new URL('../../permutation-server/web/frontier/wasm/frontier.wasm', import.meta.url);
let kernelPromise = null;
async function realKernel(t) {
  if (!existsSync(WASM)) { t.skip('frontier.wasm is not built'); return null; }
  const bytes = readFileSync(WASM);
  const sha = readFileSync(new URL('frontier.wasm.sha256', WASM), 'utf8').trim().split(/\s+/)[0];
  kernelPromise ??= W.loadKernel({ url: 'x/frontier.wasm', sha256Hex: sha, fetch: async () => ({ ok: true, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) }) });
  return kernelPromise;
}
const SEEDS = Array.from({ length: 12 }, (_, d) => ({ ring: d, seed: d.toString(16).padStart(2, '0').repeat(32) }));
const via = r => r.route.provinces.map(x => `${x.p},${x.q}`);
// world C of loop-play34: the hosts on the camp at (-2,-1), the demo keep at (-1,-3) tile 59, (-2,-2) without a Province
const CAMP = { p: -2, q: -1, tile: 0 }, KEEP = { p: -1, q: -3, tile: 59 };
const shut = (p, q) => p === -2 && q === -2;

test('BREAK-1: the real planner goes around a province with no Province — the same way the keep list measures it', async t => {
  const k = await realKernel(t);
  if (!k) return;
  const before = planRoute(k, { from: CAMP, to: KEEP, unit: 0, seeds: SEEDS });
  assert.ok(before.ok && via(before).includes('-2,-2'), 'without the test, the fastest route crosses (-2,-2) (the loop-play34 card)');
  const after = planRoute(k, { from: CAMP, to: KEEP, unit: 0, seeds: SEEDS, closed: shut });
  assert.ok(after.ok, 'a route through open land exists');
  assert.equal(via(after).includes('-2,-2'), false, 'it does not cross (-2,-2)');
  assert.ok(via(after).includes('-1,-2'), 'it goes through the open (-1,-2) beside it');
  const cost = k.call('path_cost', { start: tileHex(CAMP.p, CAMP.q, CAMP.tile), dirs: after.route.dirs, unit: 0, seeds: SEEDS });
  assert.ok(cost.ok, 'the rules\' own path_cost accepts the new route');
  // the keep list: its row is reachable exactly when the card's planner finds a route, with the same route
  const keeps = new Map([['-1,-3', { p: -1, q: -3, tile: 59, holder: 0, troops: 100 }]]);
  const reach = reachableKeeps({ kernel: k, keeps, origins: [{ ...CAMP, unit: 0 }], seeds: SEEDS, faction: 1, closed: shut });
  assert.equal(reach.rows.length, 1);
  assert.deepEqual(reach.rows[0].route.provinces, after.route.provinces, 'the list and the card plan the same route');
  // a destination walled in by provinces without a Province: no route on the card, and not "reachable" in the list
  const allShut = (p, q) => !(p === CAMP.p && q === CAMP.q) && !(p === KEEP.p && q === KEEP.q);
  const none = planRoute(k, { from: CAMP, to: KEEP, unit: 0, seeds: SEEDS, closed: allShut });
  const r2 = reachableKeeps({ kernel: k, keeps, origins: [{ ...CAMP, unit: 0 }], seeds: SEEDS, faction: 1, closed: allShut });
  if (none.ok) assert.equal(r2.rows.length, 1, 'adjacent: still the same answer');
  else { assert.equal(r2.rows.length, 0, 'no route → not listed as reachable'); assert.deepEqual(r2.unreachable, ['-1,-3']); }
});

test('BREAK-1: closedRouteHexes blocks every tile of a closed province within reach of both ends, never the ends', () => {
  const hx = closedRouteHexes(CAMP, KEEP, shut);
  assert.equal(hx.length, 61, 'the 61 tiles of (-2,-2)');
  assert.deepEqual(closedRouteHexes(CAMP, KEEP, () => false), []);
  const ends = closedRouteHexes(CAMP, KEEP, (p, q) => (p === CAMP.p && q === CAMP.q) || (p === KEEP.p && q === KEEP.q));
  assert.deepEqual(ends, [], 'the origin and the destination provinces are never blocked here');
  assert.deepEqual(closedRouteHexes(CAMP, KEEP, () => { throw new Error('x'); }), [], 'a throwing test blocks nothing');
});

test('BREAK-1: closedPlaceOf — pending in a partly made ring, the herald\'s NotFound, a held record open; closedRevOf moves with them', () => {
  // ring 2 partly on chain: 3 of its 12 provinces, the page holds the list
  const record = { rings: Array.from({ length: 4 }, (_, d) => ({ d, seed: '00' })), ringProvinces: [1, 6, 3, 18], ringsOpened: 4 };
  const fs = { record, world: worldOf(record), worldRings: new Map([[2, new Set(['-2,0', '2,0', '0,2'])]]), provinces: new Map(), missingProvinces: null };
  const closed = closedPlaceOf(fs);
  assert.equal(closed(-2, 0), false, 'on the ring list: open');
  assert.equal(closed(-1, -1), true, 'ring 2, not on its list: no Province yet');
  assert.equal(closed(1, 0), false, 'a whole ring: open');
  assert.equal(closed(5, 0), true, 'past the open rings');
  const rev0 = closedRevOf(fs);
  fs.provinces.set('-1,-1', { province: {} });
  assert.equal(closed(-1, -1), false, 'a province the page holds a record of is open');
  fs.missingProvinces = new Set(['1,1']);
  assert.equal(closed(1, 1), true, 'the herald answered NotFound');
  assert.notEqual(closedRevOf(fs), rev0, 'the caches\' key moves');
  assert.equal(closedPlaceOf({})(3, 3), false, 'no season record: not known, not closed (the herald decides)');
});

test('BREAK-1: every route planner of the page passes the same test (source pins)', () => {
  const ctl = web('controller.mjs');
  assert.match(ctl, /const r = planRoute\(k, \{ from: \{ p: c\.origin\.p, q: c\.origin\.q, tile: c\.host\.tile \}, to: dest, unit: c\.host\.unit, seeds, blocked: palisadeHexes\(FS\), closed: closedPlaceOf\(FS\) \}\);/, 'the order card');
  assert.equal((ctl.match(/blocked: palisadeHexes\(FS\), closed: closedPlaceOf\(FS\), closedRev: closedRevOf\(FS\) \};/g) ?? []).length, 2, 'the nation tab\'s list and the host\'s forts card');
  assert.match(ctl, /planRoute\(FS\.kernel, \{ from, to, unit: c\.host\.unit, seeds, blocked, closed: closedPlaceOf\(FS\) \}\)/, 'nearby destinations');
  assert.match(web('map/keepmount.mjs'), /blocked: palisadeHexesOf\(fs\), closed: closedPlaceOf\(fs\) \}\);/, 'the board\'s lit keeps');
  assert.equal((web('screens/conquestguide.mjs').match(/blocked, closed: closedPlaceOf\(FS\) \}\);/g) ?? []).length, 2, 'the guide\'s camp step');
  assert.match(web('fkeepreach.mjs'), /unit: o\.unit, seeds, blocked, closed \}\);/);
  // nothing else calls the planner from the page without it
  for (const f of ['controller.mjs', 'map/keepmount.mjs', 'screens/conquestguide.mjs', 'fkeepreach.mjs']) {
    const src = web(f);
    for (const m of src.matchAll(/planRoute\((?:k|FS\.kernel|kernel), \{/g)) {
      let i = m.index + 'planRoute('.length, depth = 1;
      while (depth > 0 && i < src.length) { const ch = src[i++]; if (ch === '(') depth++; else if (ch === ')') depth--; }
      const call = src.slice(m.index, i);
      assert.match(call, /closed/, `${f}: ${call}`);
    }
  }
  // the herald's NotFound re-plans around the province; it is this world's only
  assert.ok(ctl.includes("if (!(FS.missingProvinces ??= new Set()).has(key)) { FS.missingProvinces.add(key); invalidate('panel', 'map'); return setDestination(dest); }"));
  assert.ok(ctl.includes('  FS.missingProvinces?.clear?.();'));
});

// ------------------------------------------------------------------ BREAK-3
const fsOf = rows => ({ mode: 'play', season: { programVersion: 3, layoutVersion: 2, endBell: 96, bellSecs: 600, conquestParams: { keepBells: 72 } }, citizen: { faction: 5 },
  holdings: [{ p: 2, q: 0, site: 2, gen: 0, tile: 20, faction: 5, state: 2, order: 1, tier: 0, flags: 0, stores: [], reserve: Array(8).fill(0), queue: [] }], activeHolding: 0, nowBell: 10,
  chain: { now: () => 1000 }, land: { stage: 'final' }, inFlight: 0, provinces: new Map(), marches: [],
  conquest: { status: 'ready', keeps: new Map(), reach: { key: 'k', ok: true, home: false, rows, unreachable: [] } } });
const row = (p, q, origin, extra = {}) => ({ p, q, tile: 30, holder: 5, troops: 0, defend: true, origin, route: { hexes: 12, provinces: [{ p, q }], secs: 1500 }, ...extra });

test('BREAK-3: "Defend" is a button — the reinforce order from the host the row was measured from, else the keep', () => {
  for (const lang of ['en', 'ja']) {
    setLang(lang);
    const out = String(renderReach(fsOf([row(4, -2, { p: 0, q: 0, tile: 30, unit: 0, host: '77', troops: 454 })])));
    const btn = /<button type="button" class="btn small primary kr-defend-go" data-act="cq-march" data-host="77" data-p="4" data-q="-2" data-tile="30" aria-label="([^"]*)">([\s\S]*?)<\/button>/.exec(out);
    assert.ok(btn, `${lang}: the reinforce order's button`);
    assert.match(btn[2], lang === 'en' ? /Defend/ : /守りに向かう/);
    assert.match(btn[1], lang === 'en' ? /^Defend: Province 4,-2$/ : /^守りに向かう: 州 4,-2$/);
    assert.match(out, /data-act="goto" data-p="4" data-q="-2"/, 'Go there is kept');
    assert.doesNotMatch(out, /<strong>(Defend|守りに向かう)<\/strong>/, 'no plain text dressed as the action any more');
    if (lang === 'en') { assert.doesNotMatch(out.replace(/<[^>]*>/g, ' '), CJK, 'English without Japanese'); assert.doesNotMatch(out, /season/i); }
    // measured from the village (no host can depart): the button opens the keep, whose card offers the host to send
    const home = String(renderReach(fsOf([row(4, -2, { p: 0, q: 0, tile: 30, unit: 0 })])));
    assert.match(home, /<button type="button" class="btn small primary kr-defend-go" data-act="goto" data-p="4" data-q="-2" aria-label="[^"]*">/);
  }
  // the action it names is the host forts card's own (reinforce: stance hold for the viewer's own keep)
  assert.match(web('controller.mjs'), /'cq-march': async d => \{[\s\S]*?FS\.compose\.stance = FS\.conquest\?\.keeps\.get\(`\$\{d\.p\},\$\{d\.q\}`\)\?\.holder === FS\.citizen\?\.faction \? 0 : 1;/);
});

// ------------------------------------------------------------------ BREAK-2, the march's side (seen in the verify world)
test('BREAK-2 (march): the march card\'s immediate press is judged by the chain\'s turn now, as its waiting send is', () => {
  const ctl = web('controller.mjs');
  const now = /function marchNow\(c\) \{([\s\S]*?)\n\}/.exec(ctl)[1];
  assert.ok(now.includes("const problems = settleNow(checkMarch(m).filter(p => p !== 'NoDestination'), FS.provinces.get(`${c.origin?.p},${c.origin?.q}`)?.province ?? null, nowBell());"), 'marchNow: what the press and each look judge');
  const arm = /function armMarchWait\(\) \{([\s\S]*?)\n\}/.exec(ctl)[1];
  assert.ok(arm.indexOf('const { problems, intent } = marchNow(c);') < arm.indexOf('if (problems.length === 0 && !marchNearEnd()) { FS.lastAct = MARCH_LAST_ACT(); return sendTheMarch(); }'), 'judged before the send-at-once');
  const mus = /function armMusterWait\(\) \{([\s\S]*?)\n\}/.exec(ctl)[1];
  assert.ok(mus.includes('const press = musterPress({ problems: settleNow(n.problems, province, nowBell()), nearEnd: musterNearEnd(), settleCodes: SETTLE_CODES });'), 'the muster\'s press likewise');
});

test('BREAK-2: a press the runner refused before it ran with NotResident (26) arms the one waiting send; nothing else does', async () => {
  const C = await import('../../permutation-server/web/frontier/controller.mjs');
  assert.equal(C.settleRefused({ ok: false, code: 'LocalActRejected', programCode: 26 }), true);
  assert.equal(C.settleRefused({ ok: false, code: 'LocalActRejected', programCode: 26, sent: true }), false, 'a sent order never');
  assert.equal(C.settleRefused({ ok: false, code: 'LocalActRejected', programCode: 21 }), false, 'another refusal is shown as it is');
  assert.equal(C.settleRefused({ ok: false, code: 'LocalActUnconfirmed', programCode: 26 }), false, 'an unknown outcome never');
  assert.equal(C.settleRefused(null), false);
  const ctl = web('controller.mjs');
  const arm = /function armMusterWait\(\) \{([\s\S]*?)\n\}/.exec(ctl)[1];
  assert.ok(arm.includes('if (press === \'send\') return settleRefusalWaits(() => { FS.lastAct = musterLastAct(n.draft); return musterOrder(n.draft.unit, n.draft.troops, n.draft.tile, n.holding); });'));
  assert.ok(ctl.includes('if (settleRefused(a)) armMusterPending(musterNow(), { refused: true });'));
  assert.ok(ctl.includes("if (!n?.open || !n.intent || !n.identity || musterDriver.armed || musterHeld()) return;"), 'the same guards as a press that waits');
  // the notice, in both languages, without "season"
  const ja = '送るあいだにターンが変わり、州の前のターンの決着がまだでした（編成は送られていません）。決着がつき次第、この編成を1回だけ送ります（ターン {0} まで。取り消せます）。';
  assert.ok(ctl.includes(ja.replace('{0}', '${fmtNum(p.untilBell)}')));
  const { EN } = await import('../../permutation-server/web/lang/en-frontier-play.mjs').then(m => ({ EN: m.default ?? m.EN ?? m }));
  const en = EN[ja] ?? Object.values(EN).find(x => x && typeof x === 'object' && x[ja])?.[ja];
  assert.ok(en, 'English for it'); assert.doesNotMatch(en, CJK); assert.doesNotMatch(en, /season/i); assert.match(en, /\{0\}/);
});
