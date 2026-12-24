// test-gaps-58: breaks of #557 (item 25-2, the demo → real world bridge) that the PR's own test file let through
// (evidence/test-gaps-58/table.md). The address reader's length cap and credential rule, the relay answer's `left`,
// the guest entry's closed state while the walletless Join is not wired, the nation screen for a joined resident, the
// guest Join's words, which nation the bridge carries once the guest has joined, and the page's arrival pick (the demo's
// nation chosen once, the guest's own later pick kept, no relay ask until the walletless Join is wired). Keyless.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as RW from '../../permutation-server/web/frontier/realworld.mjs';
import { renderNations, guestJoin, guestOf } from '../../permutation-server/web/frontier/screens/join.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';

const LIVE = 'https://play.example.org/frontier/frontier/';
const APP = readFileSync(new URL('../../permutation-server/web/frontier/app.mjs', import.meta.url), 'utf8');

test('realWorldUrl: a password alone is a credential too; "https:" without its two slashes is not taken (URL would read it)', () => {
  for (const loose of ['https:a.example/x', 'https:/a.example/x']) {
    assert.equal(new URL(loose).protocol, 'https:', 'the URL parser accepts it');
    assert.equal(RW.realWorldUrl(loose), null, loose);
  }
  assert.equal(RW.realWorldUrl('https://:secret@a.example/'), null);
  assert.equal(RW.bridgeHref('https://:secret@a.example/', { nation: 1, lang: 'en' }), null);
});

test('readArrival: the 120-character cap holds even for a fragment URLSearchParams would read as a valid arrival', () => {
  // empty pairs are dropped by URLSearchParams, so only the cap refuses this padded (but otherwise valid) arrival
  const padded = `#wylls-from=demo&nation=2${'&'.repeat(200)}`;
  assert.deepEqual([...new URLSearchParams(padded.slice(1)).keys()], ['wylls-from', 'nation'], 'URLSearchParams alone would accept it');
  assert.equal(RW.readArrival(padded), null);
  const atCap = `#wylls-from=demo&nation=2${'&'.repeat(120 - 'wylls-from=demo&nation=2'.length)}`;
  assert.equal(atCap.length - 1, 120);
  assert.deepEqual(RW.readArrival(atCap), { from: 'demo', nation: 2, lang: null }, 'exactly 120 still reads');
  assert.equal(RW.readArrival(`${atCap}&`), null, '121 does not');
});

test('withoutArrival: an address that is not a URL is given back as it is (never emptied)', () => {
  assert.equal(RW.withoutArrival('not a url'), 'not a url');
  assert.equal(RW.withoutArrival('/frontier/#wylls-from=demo'), '/frontier/#wylls-from=demo');
  assert.equal(RW.withoutArrival(null), '');
  assert.equal(RW.withoutArrival(undefined), '');
});

test('sponsorStatus: no count is made up from the relay\'s answer (it gives none); a stray `left` or `open` field opens nothing', async () => {
  const req = answer => async () => answer;
  const on = { ok: true, on: true, available: true, requireGuest: false, firstVillage: { on: true, available: true } };
  assert.deepEqual(await RW.sponsorStatus(req({ ...on, left: -1 })), { open: true, left: null, code: null });
  assert.deepEqual(await RW.sponsorStatus(req({ ...on, left: 2.5, open: false })), { open: true, left: null, code: null });
  assert.deepEqual(await RW.sponsorStatus(req({ ok: true, open: true, left: 5 })), { open: false, left: null, code: 'SponsorClosed' });
  assert.deepEqual(await RW.sponsorStatus(req({ ...on, on: 'yes' })), { open: false, left: null, code: 'SponsorClosed' });
});

test('guestEntry: on a world whose gateway does not pay the Join, an "open" relay answer opens nothing; a nation out of range is no nation', () => {
  const arrival = { from: 'demo', nation: 3, lang: 'en' };
  const e = RW.guestEntry({ arrival, sponsor: { open: true, left: 5, code: null } });
  assert.equal(e.open, false, 'not sponsored: closed whatever the relay says');
  assert.equal(e.asking, false);
  assert.equal(e.why, 'NotYet');
  assert.equal(RW.guestEntry({ arrival, ready: false, sponsor: { open: true } }).open, false);
  for (const nation of [6, -1, 1.5, '2', undefined]) assert.equal(RW.guestEntry({ arrival: { from: 'demo', nation } }).nation, null, String(nation));
});

const base = { mode: 'play', clock: { genesisTs: 1000 }, chain: { now: () => 2000 }, season: { programVersion: 3 }, overviews: new Map(), walletList: [{ name: 'Phantom' }] };
test('the nation screen: a guest who has already joined — as a citizen or as a resident — gets no guest entry', () => {
  const arrival = { from: 'demo', nation: 1, lang: 'ja' };
  assert.equal(guestOf({ ...base, arrival }).show, true);
  assert.equal(guestOf({ ...base, arrival, citizen: { faction: 1 } }).show, false, 'citizen');
  assert.equal(guestOf({ ...base, arrival, resident: { faction: 1 } }).show, false, 'resident');
  assert.equal(guestOf({ ...base, arrival, guestWallet: true }).walletShown, true);
  setLang('ja');
  assert.doesNotMatch(String(renderNations({ ...base, arrival, resident: { faction: 1 }, joinDraft: { faction: 1 } })), /data-guest-entry/);
});

test('guestJoin: the button names the picked nation, the status line is a live status, and "asking" says so in words', () => {
  setLang('en');
  const pick = { faction: 2, name: 'Cinder' };
  const closed = String(guestJoin({}, { show: true, nation: 2, open: false, why: 'NotYet' }, pick));
  assert.match(closed, /data-act="guest-join" disabled>[\s\S]*Join Cinder<\/button>/);
  assert.match(closed, /<p class="nc-early" role="status">The walletless|<p class="nc-early" role="status">[^<]+<\/p>/);
  assert.match(String(guestJoin({}, { show: true, nation: 2, open: false, why: 'NotYet' }, null)), /Choose a nation to begin<\/button>/);
  const asking = String(guestJoin({}, { show: true, nation: 2, asking: true, open: false, why: null }, pick));
  assert.match(asking, /<p class="nc-early" role="status">Checking whether you can join without any setup…<\/p>/);
  setLang('ja');
  assert.match(String(guestJoin({}, { show: true, nation: 2, asking: true }, pick)), /role="status">準備なしで参加できるか確かめています…</);
});

test('the bridge carries the nation the guest joined, before the one only drafted on the nation screen', async () => {
  const { demoBridge } = await import('../../permutation-server/web/frontier/app.mjs');
  const hud = await import('../demo/src/goalhud.mjs');
  setLang('en');
  const FS = { sample: { demo: { live: LIVE } }, citizen: { faction: 1 }, joinDraft: { faction: 4 } };
  assert.equal(demoBridge(FS), `${LIVE}#wylls-from=demo&nation=1&lang=en`);
  assert.equal(hud.realHref(FS), `${LIVE}#wylls-from=demo&nation=1&lang=en`);
  assert.equal(hud.realHref(FS, 3), `${LIVE}#wylls-from=demo&nation=3&lang=en`, 'the result\'s player first');
  setLang('ja');
});

// app.mjs arrivalPick is the page's own (not exported): run its exact source text with stand-ins for what it reads.
const PICK_SRC = (() => {
  const i = APP.indexOf('let arrivalPicking = false');
  const j = APP.indexOf('\n}\n', APP.indexOf('function arrivalPick()', i));
  assert.ok(i > 0 && j > i, 'arrivalPick found in app.mjs');
  return APP.slice(i, j + 3);
})();
function pickWorld({ ready = false, FS = {} } = {}) {
  const picks = [], asks = [], invalidated = [], micro = [], then = [];
  const ACTIONS = { 'pick-faction': d => { picks.push(d.f); FS.joinDraft = { ...(FS.joinDraft ?? {}), faction: Number(d.f) }; } };
  const sponsorStatus = req => { asks.push(req); return { then: f => { then.push(f); } }; };
  const make = new Function('FS', 'GUEST_JOIN_READY', 'sponsorStatus', 'relayRequest', 'invalidate', 'ACTIONS', 'queueMicrotask', `${PICK_SRC}\nreturn arrivalPick;`);
  const pick = make(FS, ready, sponsorStatus, 'relay', k => invalidated.push(k), ACTIONS, f => micro.push(f));
  const flush = () => { while (micro.length) micro.shift()(); };
  return { FS, pick, picks, asks, then, invalidated, flush };
}

test('arrivalPick: the demo\'s nation is chosen once, on a real world\'s play page, for a viewer not yet in a nation', () => {
  const arrival = { from: 'demo', nation: 3, lang: 'en' };
  const w = pickWorld({ FS: { mode: 'play', arrival } });
  w.pick(); w.pick();
  assert.deepEqual(w.picks, [], 'in a microtask, not during the render');
  w.flush();
  assert.deepEqual(w.picks, ['3'], 'one pick for two renders in the same turn');
  for (const FS of [{ mode: 'spectate', arrival }, { mode: 'play', arrival, sample: { demo: {} } }, { mode: 'play', arrival, citizen: { faction: 0 } }, { mode: 'play', arrival, resident: {} }, { mode: 'play' }, { mode: 'play', arrival: { ...arrival, nation: null } }]) {
    const x = pickWorld({ FS }); x.pick(); x.flush();
    assert.deepEqual(x.picks, [], JSON.stringify(FS));
  }
});

test('arrivalPick: a nation the viewer chose meanwhile is not overwritten; after a reset the guest\'s own last pick comes back, not the demo\'s', () => {
  const arrival = { from: 'demo', nation: 3, lang: 'en' };
  const w = pickWorld({ FS: { mode: 'play', arrival } });
  w.pick();
  w.FS.joinDraft = { faction: 5 };   // the guest pressed another banner before the microtask
  w.flush();
  assert.deepEqual(w.picks, [], 'the guest\'s own pick stands');
  w.pick();                           // a render with the guest's pick: remembered
  w.FS.joinDraft = {};                // a wallet connected: controller resetViewer clears the choice
  w.pick(); w.flush();
  assert.deepEqual(w.picks, ['5'], 'the guest\'s last pick, not the demo\'s 3');
});

test('arrivalPick: no relay ask while the walletless Join is not wired; once wired, one ask, and its answer re-renders the panel', () => {
  const arrival = { from: 'demo', nation: 1, lang: 'en' };
  const off = pickWorld({ FS: { mode: 'play', arrival } });
  off.pick(); off.flush();
  assert.equal(off.asks.length, 0);
  assert.equal(off.FS.sponsor, undefined);
  const on = pickWorld({ ready: true, FS: { mode: 'play', arrival } });
  on.pick(); on.pick();
  assert.deepEqual(on.asks, ['relay'], 'asked once (FS.sponsor = null while asking)');
  assert.equal(on.FS.sponsor, null);
  on.then[0]({ open: true, left: 4, code: null });
  assert.deepEqual(on.FS.sponsor, { open: true, left: 4, code: null });
  assert.deepEqual(on.invalidated, ['panel']);
  const wallet = pickWorld({ ready: true, FS: { mode: 'play', arrival, wallet: { address: 'w' } } });
  wallet.pick();
  assert.equal(wallet.asks.length, 0, 'a viewer with a wallet is not asked about');
});

test('renderPlay runs the arrival pick when the nation screen is the drawer', () => {
  const i = APP.indexOf('function renderPlay()');
  const body = APP.slice(i, APP.indexOf('\nfunction ', i + 10));
  assert.match(body, /const d = renderDrawer\(dd => panelMarkup\(FS, dd\)\);\n\s+if \(d\?\.kind === 'nation'\) arrivalPick\(\);/);
});
