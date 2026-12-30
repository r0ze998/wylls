// (launch-lane3 2026-12-25) The village a card shows is the village its order is for. KEY-FREE: plain records, the program's own wallet
// Citizen bytes (frontier-abi vectors/v2/resident-citizen.json), controller.mjs applyMeResult, and app.mjs read as text; the last
// test presses the page's own actions (app.mjs HUD_ACTIONS) with a stand-in for the send.
// The village orders act on the OPEN village (controller.mjs activeHolding, a place in the list); the bar finds its card by
// the selected tile (hud/subject.mjs). Reproduced in the real page on main before the fix: the card said village B, the order
// was village A's — screens/village-orders.screen.mjs plays the presses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ACTIONS, applyMeResult } from '../../permutation-server/web/frontier/controller.mjs';
import { HUD_ACTIONS } from '../../permutation-server/web/frontier/app.mjs';
import { FS, activeHolding } from '../../permutation-server/web/frontier/fstate.mjs';
import { subjectOf } from '../../permutation-server/web/frontier/hud/subject.mjs';
import { handModel } from '../../permutation-server/web/frontier/hud/hand.mjs';
import { hostId } from '../../permutation-server/web/frontier/faddr.mjs';
import { decode } from '../../permutation-server/web/frontier/fcodec.mjs';
import { fromHex } from '../../permutation-server/web/sdk/bytes.mjs';
import { NO_TICKET } from '../../permutation-server/web/frontier/fland.mjs';
import { againTexts } from '../../permutation-server/web/frontier/fagain.mjs';
import { loadAgainTexts } from '../../permutation-server/web/frontier/fagain-load.mjs';
import { drawerOf, closeDrawer, LIFTS, WIDE, STAGE } from '../../permutation-server/web/frontier/hud/drawer.mjs';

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

// ---- (launch-lane3, 2026-12-27) the reading in which a request for a first village is seen to have ended without one
const NONE = { p: 0, q: 0, site: 0, gen: 0 }, ASKED = [{ p: -128, q: 64, site: 3 }, { p: -128, q: 64, site: 8 }, { p: -128, q: 64, site: 9 }];
/** One reading of a player without a village: `ticket`: the turn whose draw decides their request, or none any more. */
const readAsker = (ticket, more = {}) => applyMeResult({ ok: true, holdings: [], slots: [], record: { v: 1, citizen: { slot: 700 }, holdings: [], slots: [], hosts: [] },
  citizen: { ...citizen(), flags: 1, holding: [NONE, NONE, NONE], ticketBell: ticket ?? NO_TICKET, ticketNext: 0, ticketSites: ASKED, ticketEscrow: 7_162_640n, ...more } });
/** The page of such a player, whose operator pays for `tries` requests. */
async function asker(t, tries = 3) {
  await loadAgainTexts(); const pays = againTexts.pays; t.after(() => { againTexts.pays = pays; }); againTexts.pays = () => (FS.holdings?.length ? null : { via: 'relay' });
  page(t, [], 0); Object.assign(FS, { playReady: true, devnetPlay: tries ? { villageTries: tries } : {}, joinShut: false, tab: 'map', guideOpen: false, practice: null, report: null, homeGrant: null, titleUp: false, lift: false, homeChoice: null });
}
// (this world's page makes no in-game key: its drawer's kind is `join`, and what stands in it is the first village's card all the same)
const seen = () => [drawerOf(FS)?.kind ?? null, FS.lift];

test('a draw is seen to be lost: the card that says so comes up at once, also where it was put away or another tab stands; put away after that, it stays away', async t => {
  await asker(t); readAsker(40); assert.equal(FS.land.stage, 'ticket');
  FS.homeChoice = { faction: 0, selected: { ...ASKED[0], faction: 0 }, candidates: [], error: { code: 'RelayPending' }, far: false, busy: false };
  // the player looks at something else meanwhile, and nothing pulls them away while the draw is open
  Object.assign(FS, { joinShut: true, tab: 'more' }); readAsker(40); assert.deepEqual(seen(), ['more', false]);
  readAsker(null); assert.equal(FS.land.stage, 'joined'); assert.deepEqual(seen(), ['join', true]);
  assert.deepEqual([FS.homeChoice.selected, FS.homeChoice.error], [null, null], 'the place asked for is somebody\'s now: a press waits for a new reading of the places, and what was said before is over');
  FS.lift = false; closeDrawer(FS); for (let i = 0; i < 3; i++) readAsker(null); assert.deepEqual(seen(), [null, false], 'said once');
  // the map's card or the guide stands: the same
  readAsker(41); Object.assign(FS, { selected: { kind: 'tile', p: 2, q: 0, idx: 7 }, guideOpen: true }); readAsker(null); assert.deepEqual(seen(), ['join', true]);
  // a place given for the time being that an earlier request takes back (citizen.rs clears FLAG_PROVISIONAL): the same
  readAsker(null, { flags: 1 | 8, holding: [{ ...ASKED[0], gen: 1 }, NONE, NONE] }); assert.equal(FS.land.stage, 'provisional'); FS.lift = false; closeDrawer(FS); readAsker(null); assert.deepEqual(seen(), ['join', true]);
  // the next page of the same player: known from the record alone, and nothing is pulled up
  await asker(t); FS.tab = 'more'; readAsker(null); assert.deepEqual(seen(), ['more', false]); assert.ok(againTexts.drawLost(FS));
});

test('lost while a practice battle or a report stands over the card: it is left alone, and the card comes when it is closed, however it is closed', async t => {
  for (const over of ['practice', 'report']) {
    await asker(t); readAsker(40); FS[over] = { p: 0, q: 0 }; readAsker(null); assert.deepEqual(seen(), [over, false]); readAsker(null); assert.deepEqual(seen(), [over, false]);
    closeDrawer(FS); assert.deepEqual(seen(), [null, false], 'the cross puts the card under it away too'); readAsker(null); assert.deepEqual(seen(), ['join', true]);
    FS.lift = false; closeDrawer(FS); readAsker(null); assert.deepEqual(seen(), [null, false]);
  }
});

test('nothing is pulled up when a village came of it, when a press is under way its place stays its own, and where nobody pays for the next request the page is as it was', async t => {
  await asker(t); readAsker(40); Object.assign(FS, { joinShut: true, tab: 'more' }); FS.homeChoice = { faction: 0, selected: ASKED[0], error: null, busy: true };
  readAsker(null); assert.equal(FS.homeChoice.selected, ASKED[0]);
  await asker(t); readAsker(40); Object.assign(FS, { joinShut: true, tab: 'more' }); const h = { ...village(3, 7), p: -128, q: 64 };
  applyMeResult({ ok: true, citizen: { ...citizen(), flags: 1 | 4 | 32, holding: [{ p: -128, q: 64, site: 3, gen: 1 }, NONE, NONE], ticketBell: NO_TICKET, ticketSites: ASKED, ticketEscrow: 0n }, holdings: [h], slots: [], record: { v: 1, citizen: {}, holdings: [], slots: [], hosts: [] } });
  assert.deepEqual([FS.tab, FS.lift, FS.joinShut], ['more', false, true]);
  // a gateway that pays for one request: a player without a wallet has no other; one with a wallet asks again with it (launch-lane3, 2026-12-27), and the card says so
  const own = Object.getOwnPropertyDescriptor(FS, 'guest'); t.after(() => Object.defineProperty(FS, 'guest', own));
  for (const guest of [true, false]) {
    await asker(t, null); Object.defineProperty(FS, 'guest', { ...own, get: () => guest }); readAsker(40); FS.homeChoice = { faction: 0, selected: ASKED[0], error: { code: 'x' }, busy: false }; Object.assign(FS, { joinShut: true, tab: 'more' }); readAsker(null);
    assert.deepEqual([FS.tab, FS.lift, FS.joinShut, FS.homeChoice.selected, FS.homeChoice.error, !!againTexts.drawLost(FS)], guest ? ['more', false, true, ASKED[0], { code: 'x' }, false] : ['map', true, false, null, null, true]);
  }
});

test('a phone: the lowered sheet comes up once when the card that is there already has something new to say, and stays where the player puts it otherwise', () => {
  const none = () => {}, page = { FS: { departed: null }, sheet: 'peek', sets: [] }, sheetRef = { state: () => page.sheet, set: s => { page.sheet = s; page.sets.push(s); } };
  const use = { FS: page.FS, sheetRef, phone: () => true, sideways: () => false, $: () => null, _G: {}, WIDE, STAGE, LIFTS, lowFirstLook: () => false, nationChatSide: none, nationChatPlace: none, camKeep: { keep: none, back: none, drop: none }, calm: () => true, mapRef: null, publishNoGo: none, openingLowSync: none, setTimeout: none };
  const applyDrawer = new Function(...Object.keys(use), `let drawerKind;\n${fn(app, 'function applyDrawer(d) {')}\n}\nreturn applyDrawer;`)(...Object.values(use)), draw = () => applyDrawer({ kind: 'join' });
  draw(); assert.deepEqual(page.sets, ['half'], 'a card that opens'); page.sheet = 'peek'; draw(); draw(); assert.equal(page.sheet, 'peek');
  page.FS.lift = true; draw(); assert.deepEqual([page.sheet, page.FS.lift], ['half', false]); page.sheet = 'peek'; draw(); assert.equal(page.sheet, 'peek', 'once');
  page.FS.lift = true; applyDrawer({ kind: 'more' }); page.sheet = 'peek'; applyDrawer({ kind: 'more' }); assert.equal(page.sheet, 'peek', 'and not later, when something else has opened');
});

// ---- (launch-lane3, 2026-12-30) a card opened while an army is still being sent
const ARMY = hostId({ p: 2, q: 0, site: 1, gen: 1, seq: 1 });
/** What is open: the drawer; the card of the bar (none is drawn while the order card stands: app.mjs handNow); the place it is about. */
const opened = () => [drawerOf(FS)?.kind ?? null, FS.compose ? null : handModel(FS)?.pop ?? null, FS.selected ? `${FS.selected.p},${FS.selected.q},${FS.selected.idx}` : null];
/** The page with the order of an army of village A on the screen (`under`: what stood below it), its seal just pressed; the page's own actions are pressed, nothing is sent. `ends(ok)`: the army has left, as sendTheMarch puts its card away (its own words, read there), or it was refused. */
function sealing(t, under, reserve = 0) {
  const army = { id: ARMY, unit: 0, state: 1, tile: 7, troops: 300_000, staminaValue: 120, staminaBell: 10, readyBell: 10, pendOp: 0, fromBell: 10 }, none = Array(8).fill(0), h = { ...A(), flags: 0, tier: 0, reserve: [reserve, ...none.slice(1)], upkeep: none.map(BigInt), stores: [], queue: [], transit: [{ state: 0 }], explore: { state: 0 }, shieldUntil: 0n };
  page(t, [h, { ...h, ...C(), reserve: none }], 0);
  Object.assign(FS, { season: { programVersion: 2 }, nowBell: 20, inFlight: 0, marches: [], orders: [], tab: 'map', report: null, practice: null, guideOpen: false, inspectOpen: false, homeGrant: null, titleUp: false, playReady: true, land: { stage: 'final' }, provinces: new Map([['2,0', { province: { p: 2, q: 0, resolvedNext: 20, entries: [army], ticketCohorts: [] } }]]),
    compose: { host: { id: ARMY, unit: 0, troops: 300, tile: 7 }, holding: { p: 2, q: 0, site: 1, gen: 1 }, origin: { p: 2, q: 0 }, dest: { p: 2, q: 0, tile: 30 }, arriveBell: 21, sending: false }, ...under });
  const own = ACTIONS['march-send'], away = new Function('FS', 'here', /if \(here\) \{[^\n}]+\}/.exec(fn(ctl, 'async function sendTheMarch() {'))[0]); let answer = null;
  t.after(() => { ACTIONS['march-send'] = own; });
  ACTIONS['march-send'] = async () => { const c = FS.compose; c.sending = true; if (await new Promise(r => { answer = r; })) away(FS, FS.compose === c); c.sending = false; };
  const sent = HUD_ACTIONS['march-send'](); assert.ok(FS.compose.sending);
  return async ok => { answer(ok); await sent; };
}
/** Where an order comes from: the army in the bar (its own tile selected), a list of armies or places (the place it goes to selected), the village's card that stood open. */
const FROM = { 'the army in the bar': { selected: { kind: 'tile', p: 2, q: 0, idx: 7 }, hand: { host: String(ARMY), pop: null } }, 'a list': { selected: { kind: 'tile', p: 2, q: 0, idx: 30 }, hand: null }, 'the village\'s open card': { selected: { kind: 'tile', p: 2, q: 0, idx: 7 }, hand: { host: null, pop: 'train' } } };
const PRESSED = {
  'the golden button: train troops': [() => HUD_ACTIONS['next-army']({ holding: '0' }), [null, 'train', '2,0,7']],
  'the golden button: form an army': [() => HUD_ACTIONS['next-army']({ holding: '0' }), [null, 'muster', '2,0,7'], 100],
  'the golden button: build': [() => HUD_ACTIONS['village-build']({}), [null, 'build', '2,0,7']],
  'cancel, then a tile of the map': [() => { ACTIONS['compose-close'](); HUD_ACTIONS['turn-see']({ p: '2', q: '0', tile: '44' }); }, ['inspect', null, '2,0,44']],
  'cancel, then the very place the army goes to': [() => { ACTIONS['compose-close'](); HUD_ACTIONS['turn-see']({ p: '2', q: '0', tile: '30' }); }, ['inspect', null, '2,0,30']],
  'cancel, then the other village': [() => { ACTIONS['compose-close'](); HUD_ACTIONS['turn-see']({ p: '2', q: '0', tile: '43' }); HUD_ACTIONS['hand-pop']({ pop: 'build' }); }, [null, 'build', '2,0,43']],
  'cancel, then another card of the same bar': [() => { ACTIONS['compose-close'](); HUD_ACTIONS['hand-pop']({ pop: FS.hand.host ? 'dissolve' : 'build' }); }, () => [null, FS.hand.host ? 'dissolve' : 'build', '2,0,7'], 0, 'a list'],
  'the dock: village': [() => HUD_ACTIONS.tab({ tab: 'holding' }), ['holding']], 'the dock: armies': [() => HUD_ACTIONS.tab({ tab: 'hosts' }), ['hosts']], 'the dock: marches': [() => HUD_ACTIONS.tab({ tab: 'marches' }), ['marches']], 'the dock: more': [() => HUD_ACTIONS.tab({ tab: 'more' }), ['more']],
};

test('a card or a drawer opened while an army is still being sent stays open when the army has left; the order\'s own card goes by itself, as ever', async t => {
  // (what the order leaves behind when nothing else was opened: the place it went to, the army that is gone, the card below it; `gone`: the page has seen the army leave before the send is answered, and let it out of the hand itself, app.mjs renderHand)
  const cancel = ACTIONS['compose-close'], LEFT = { 'nothing pressed': () => {}, 'cancel, and nothing more': cancel, 'cancel, and the army is seen to leave': () => { cancel(); FS.provinces.get('2,0').province.entries = []; FS.hand = null; } };
  for (const [from, under] of Object.entries(FROM)) {
    for (const [what, [press, shows, reserve, not]] of Object.entries(PRESSED)) if (not !== from) await t.test(`${what} (the order came from ${from})`, async u => {
      const ends = sealing(u, under, reserve); press(); const want = typeof shows === 'function' ? shows() : shows, now = () => opened().slice(0, want.length); assert.deepEqual(now(), want, 'it opens at once');
      await ends(true); assert.equal(FS.compose, null); assert.deepEqual(now(), want, 'and stands when the army has left');
    });
    for (const [what, press] of Object.entries(LEFT)) await t.test(`${what} (the order came from ${from})`, async u => {
      const ends = sealing(u, under); press(); await ends(true); assert.deepEqual([FS.compose, FS.hand, ...opened()], [null, null, null, null, null]);
    });
    // refused: the order card stands, with everything under it
    await t.test(`refused (the order came from ${from})`, async u => {
      const ends = sealing(u, under), { compose, selected, hand } = FS; await ends(false); assert.equal(drawerOf(FS).kind, 'march'); assert.ok(FS.compose === compose && FS.selected === selected && FS.hand === hand);
    });
  }
});
