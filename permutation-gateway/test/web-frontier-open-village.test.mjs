// (launch-lane3 2026-12-25) The village a card shows is the village its order is for. KEY-FREE: plain records, the program's own wallet
// Citizen bytes (frontier-abi vectors/v2/resident-citizen.json), controller.mjs applyMeResult, and app.mjs read as text.
// The village orders act on the OPEN village (controller.mjs activeHolding, a place in the list); the bar finds its card by
// the selected tile (hud/subject.mjs). Reproduced in the real page on main before the fix: the card said village B, the order
// was village A's — screens/village-orders.screen.mjs plays the presses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applyMeResult } from '../../permutation-server/web/frontier/controller.mjs';
import { FS, activeHolding } from '../../permutation-server/web/frontier/fstate.mjs';
import { subjectOf } from '../../permutation-server/web/frontier/hud/subject.mjs';
import { decode } from '../../permutation-server/web/frontier/fcodec.mjs';
import { fromHex } from '../../permutation-server/web/sdk/bytes.mjs';

const V = JSON.parse(readFileSync(new URL('../../frontier-abi/vectors/v2/resident-citizen.json', import.meta.url), 'utf8'));
const WALLET = V.cases.find(c => c.case === 'wallet');
const citizen = () => decode('Citizen', fromHex(WALLET.bytes), { profile: 2, seasonId: V.season_id });
const village = (site, tile, gen = 1) => ({ p: 2, q: 0, site, gen, tile, faction: 0, state: 2, order: site === 1 ? 1 : 2 });
const A = () => village(1, 7), B = () => village(5, 19), C = () => village(8, 43);
/** One /h/me read with these villages, as refresh() hands it over: new objects every time. */
const read = holdings => applyMeResult({ ok: true, citizen: citizen(), holdings, slots: [], record: { v: 1, citizen: {}, holdings: [], slots: [], hosts: [] } });
const site = () => activeHolding(FS)?.site ?? null;
/** The page with these villages, the one at `open` open and its card in the bar. */
function page(t, list, open) {
  const saved = { ...FS };
  t.after(() => { for (const k of Object.keys(FS)) if (!(k in saved)) delete FS[k]; Object.assign(FS, saved); });
  Object.assign(FS, { mode: 'play', wallet: { address: WALLET.key }, resident: null, session: null, sessionProblem: null, delegation: null, agentWallet: false, clock: null, chain: null, record: null, land: null, landRec: null,
    citizen: citizen(), holdings: list, activeHolding: open, provinces: new Map(), meStatus: 'ready', meError: null, meAnswered: true, wideHoldings: null, wideStatus: 'loading', wideError: null, wideSelect: null, compose: null, hand: null,
    selected: list[open] ? { kind: 'tile', p: 2, q: 0, idx: list[open].tile } : null });
}
/** The village on the card, by the page's own rule. */
const card = () => { const s = subjectOf(FS); return s?.kind === 'village' ? s.holding.site : null; };

test('a village before the open one is lost: the open village stays open, and it is the one on the card', t => {
  page(t, [A(), B(), C()], 2);
  assert.deepEqual([site(), card()], [8, 8]);
  assert.equal(read([A(), C()]), 'found');
  assert.deepEqual([site(), card()], [8, 8], 'the orders went to village A (the first) under the card of village C');
});

test('a village comes before the open one: the open village stays open', t => {
  page(t, [A(), C()], 1);
  read([A(), B(), C()]);
  assert.deepEqual([site(), card()], [8, 8]);
});

test('the open village itself is lost, or its site is held anew: the first village is opened, no card of the lost one is left', t => {
  page(t, [A(), B(), C()], 1);
  read([A(), C()]);
  assert.deepEqual([site(), card()], [1, null]);
  page(t, [A(), B()], 1);
  read([A(), village(5, 19, 2)]);
  assert.equal(site(), 1, 'another generation of the site is another village');
});

test('the same villages read again: nothing moves; the first read opens the first village', t => {
  page(t, [A(), B(), C()], 1);
  read([A(), B(), C()]);
  assert.deepEqual([site(), card(), FS.activeHolding], [5, 5, 1]);
  page(t, [], 0);
  read([A(), B()]);
  assert.equal(site(), 1);
  page(t, [A(), B()], 1);
  read([]);
  assert.equal(site(), null, 'no village left');
  read([B()]);
  assert.equal(site(), 5);
});

// ---- the page's half, as text (app.mjs needs a browser: screens/village-orders.screen.mjs)
const app = readFileSync(new URL('../../permutation-server/web/frontier/app.mjs', import.meta.url), 'utf8');
const ctl = readFileSync(new URL('../../permutation-server/web/frontier/controller.mjs', import.meta.url), 'utf8');
const fn = (s, head, end = '\n}\n') => { const i = s.indexOf(head); assert.ok(i >= 0, head); return s.slice(i, s.indexOf(end, i)); };

test('source: every read of the viewer\'s villages goes through adoptHoldings', () => {
  assert.equal((ctl.match(/FS\.holdings\s*=\s*me\.holdings/g) ?? []).length, 0);
  assert.equal((ctl.match(/adoptHoldings\(me\.holdings\);/g) ?? []).length, 4, 'refresh, both outpost checks and the outpost scan');
});

test('source: the bar opens the village on its card, before anything of the bar is drawn', () => {
  const r = fn(app, 'function renderHand() {'), rule = "if (model?.kind === 'village' && model.subject.holdingIndex !== (FS.activeHolding ?? 0)) { FS.activeHolding = model.subject.holdingIndex;";
  assert.ok(r.includes(rule));
  assert.ok(r.indexOf(rule) > r.indexOf('const model = handNow();') && r.indexOf(rule) < r.indexOf('hand.renderHand(model)'));
});

test('source: a village opened from outside the bar puts another village\'s card away first', () => {
  for (const [head, end] of [["  'hosts-village': d => {", '\n  },\n'], ["  'explore-village': d => {", '\n  },\n'], ["  'holding-go': d => {", '\n  },\n'], ['  home: () => {', '\n  },\n']]) {
    const s = fn(app, head, end), drop = s.indexOf('dropOtherVillageCard(i);'), opens = s.indexOf('FS.activeHolding = i;');
    assert.ok(drop > 0 && opens > drop, head);
  }
  assert.match(fn(app, 'function dropOtherVillageCard(i) {'), /if \(sub\?\.kind === 'village' && sub\.holdingIndex !== i\) putHandAway\(\);/);
  // (the keyboard stays on the button pressed: only 「閉じる」 itself gives it to the map)
  assert.doesNotMatch(fn(app, 'function putHandAway() {', '\n'), /focus/);
  assert.match(app, /'hand-close': \(\) => \{ putHandAway\(\); \$\('frontier-map'\)\?\.focus/);
});
