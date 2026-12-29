// What the page says of an army of the player's that cannot march, that is gone, or that met nobody (lane 6, 2026-12-26).
//   1  after a fight an army rests AND is tired: "can march again from turn 36" was the end of the rest alone, with 28 of
//      the 74 stamina a march takes it could go from turn 81 (hud/keephand.mjs waitOf)
//   2  after the last army had been thrown back the next step stayed "Check your host's readiness" for 4 to 14 turns: the
//      page went on holding the copy of a province the army had left, and listed it there (controller.mjs refresh)
//   3  a march that met nobody, or was not let in, is no fight: no battle music, no place in the lists of battles
//   4  without an army the guide's "Prepare troops in my village" opened the village's drawer, whose head repeats that very
//      button; pressed there it closed the drawer (14 turns of 14 in three matches led nowhere: lane 5, 2026-12-27). The
//      castle's card of a shared world has the same button: it opened the village's drawer too, with no order in sight
//   5  (2026-12-30) while the own flag castle decides a win by science, the host that guards it is not "ready to march": the
//      guide's button opened a march order for it, with five foreign castles to choose from, and nobody was left on guard
// Keyless: the wallet is a name, the herald a stand-in that answers with fixed objects; nothing is signed or sent.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { encode as b58 } from '../../permutation-server/web/sdk/base58.mjs';
import { hostId } from '../../permutation-server/web/frontier/faddr.mjs';
import { baseProduction } from '../../permutation-server/web/frontier/fland.mjs';
import { DEPART_STAMINA } from '../../permutation-server/web/frontier/fmarch.mjs';
import { FS } from '../../permutation-server/web/frontier/fstate.mjs';
import { hostRows } from '../../permutation-server/web/frontier/screens/host.mjs';
import { renderKeep } from '../../permutation-server/web/frontier/screens/conquest.mjs';
import { KEEP_4_M1, keepAt } from '../../permutation-server/web/frontier/hud/handdemo-data.mjs';
import { guideStepNow, marchObjective, renderGuideRepeat } from '../../permutation-server/web/frontier/screens/onboarding.mjs';
import { FLAG, standsGuard } from '../../permutation-server/web/frontier/onboarding.mjs';
import { attentionItems } from '../../permutation-server/web/frontier/hud/hud.mjs';
import { waitModel } from '../../permutation-server/web/frontier/hud/waitpanel.mjs';
import { castleNewHost } from '../../permutation-server/web/frontier/hud/guide.mjs';
import { drawerOf } from '../../permutation-server/web/frontier/hud/drawer.mjs';
import { handModel, renderPop } from '../../permutation-server/web/frontier/hud/hand.mjs';
import { hostWaits, waitOf } from '../../permutation-server/web/frontier/hud/keephand.mjs';
import { marchCheck } from '../../permutation-server/web/frontier/hud/subject.mjs';
import { combatTracker } from '../../permutation-server/web/frontier/fx/musicbed.mjs';
import * as C from '../../permutation-server/web/frontier/controller.mjs';
import { HUD_ACTIONS, recentClashes } from '../../permutation-server/web/frontier/app.mjs';

afterEach(() => setLang('ja'));
const HOME = (extra = {}) => ({ p: 2, q: 0, site: 2, gen: 0, tile: 20, faction: 0, state: 2, order: 1, tier: 0, flags: 0, production: baseProduction(0), upkeep: Array(8).fill(0n), stores: [], reserve: [111, 0, 0, 0, 0, 0, 0, 0], queue: [],
  transit: [{ state: 0 }], explore: { state: 0 }, lastOwnerAction: 1000n, finalTs: 1n, shieldUntil: 0n, ...extra });
const ID = hostId({ p: 2, q: 0, site: 2, gen: 0, seq: 1 });
const entry = (extra = {}) => ({ id: ID, unit: 0, state: 1, tile: 20, troops: 488_000, staminaValue: 120, staminaBell: 10, readyBell: 10, pendOp: 0, fromBell: 10, ...extra });
const page = (bell, e) => ({ mode: 'play', citizen: { faction: 0 }, holdings: [HOME()], nowBell: bell, chain: { now: () => 1000 }, land: { stage: 'final' }, inFlight: 0,
  provinces: new Map([['2,0', { province: { p: 2, q: 0, resolvedNext: bell, entries: [e], ticketCohorts: [] } }]]) });

test('an army that rests and is tired: it can march again from the later of the two turns', () => {
  assert.equal(DEPART_STAMINA, 74);
  const wait = (bell, e) => { const s = page(bell, entry(e)); return waitOf(s, hostRows(s)[0]); };
  // the report: 488 Spearmen after their first fight, turn 35: the rest ends at 36, 28 stamina of 74 — 46 turns
  const e = { readyBell: 36, staminaValue: 28, staminaBell: 35 };
  assert.deepEqual(wait(35, e), { why: 'stamina', turn: 81, stamina: 28 });
  const s = page(35, entry(e)), r = hostRows(s)[0];
  assert.deepEqual(hostWaits(s).map(w => [w.why, w.turn, w.troops]), [['stamina', 81, 488]]);
  // … and the card of the army, which was right, says the same turn
  assert.match(marchCheck(s, { ...r, holding: s.holdings[0] }).text, /81/);
  // a rest that lasts longer than the stamina needs, or as long, is said as the rest
  assert.deepEqual(wait(35, { readyBell: 40, staminaValue: 72, staminaBell: 35 }), { why: 'resting', turn: 40 });
  assert.deepEqual(wait(35, { readyBell: 37, staminaValue: 72, staminaBell: 35 }), { why: 'resting', turn: 37 });
  assert.deepEqual(wait(35, { readyBell: 36, staminaValue: 120, staminaBell: 35 }), { why: 'resting', turn: 36 });
  // tired only; and neither
  assert.deepEqual(wait(37, e), { why: 'stamina', turn: 81, stamina: 30 });
  assert.equal(wait(81, e), null);
});

test('an army that is gone leaves no copy behind: the province it stood in is read once more, once', async () => {
  const saved = { ...FS }, bell = 61, asked = [];
  let seq = 0, named = [], standing = [];
  const answer = (p, q, entries) => ({ ok: true, seq: ++seq, slot: seq, bell, province: { p, q, resolvedNext: bell, entries, ticketCohorts: [], siteMirror: [] } });
  const herald = new Proxy({
    me: async () => ({ ok: true, record: { hosts: named.map(([p, q]) => ({ id: String(ID), province: [p, q] })) }, citizen: null, holdings: [HOME()], slots: [] }),
    province: async (p, q) => { asked.push(`${p},${q}`); return answer(p, q, p === 1 ? standing : []); },
  }, { get: (o, k) => o[k] ?? (typeof k === 'string' && k !== 'then' ? async () => ({ ok: false, code: 'Unavailable' }) : undefined) });
  try {
    C.useHerald(herald);
    Object.assign(FS, { mode: 'play', season: { programVersion: 2 }, clock: { genesisTs: 0 }, chain: { now: () => bell * 600 + 60 }, nowBell: bell, wallet: { address: b58(new Uint8Array(32).fill(0xa1)) }, resident: null, citizen: null, holdings: [HOME()], activeHolding: 0,
      proto: null, conquest: null, marches: [], provinces: new Map([['1,0', answer(1, 0, [entry({ tile: 5, staminaBell: 60, readyBell: 60 })])]]) });
    // the army stood in the next province (a castle it had taken) and was beaten there: the player's record names no army any more
    await C.refresh();
    assert.deepEqual(asked, ['2,0', '1,0'], 'the village\'s province as always, and the one the page still showed the army in');
    assert.deepEqual(hostRows(FS), [], 'no army is listed');
    assert.deepEqual([marchObjective(FS).act, marchObjective(FS).data], ['next-army', { holding: 0 }], 'the next step is to make a new one, not "Check your host\'s readiness"');
    // the new copy lists nobody: nothing is asked for again
    asked.length = 0; await C.refresh();
    assert.deepEqual(asked, ['2,0']);
    // an army that stands there is named by the record: its province is read as before, once a time
    named = [[1, 0]]; standing = [entry({ tile: 5, staminaBell: 60, readyBell: 60 })]; asked.length = 0; await C.refresh();
    assert.deepEqual(asked, ['2,0', '1,0']);
    assert.equal(hostRows(FS).length, 1);
    // its record cannot be read: nothing is concluded from that, and nothing more is asked for
    herald.me = async () => ({ ok: false, code: 'Unavailable' }); asked.length = 0; await C.refresh();
    assert.deepEqual(asked, []); assert.equal(hostRows(FS).length, 1);
  } finally { for (const k of Object.keys(FS)) if (!Object.hasOwn(saved, k)) delete FS[k]; Object.assign(FS, saved); C.useHerald(null); }
});

test('a march that met nobody, or was not let in, is no fight: no battle music, no place among the battles', () => {
  const none = { p: 0, q: 0, tile: 5, bell: 40, engagements: 0 }, fought = { p: 1, q: 0, tile: 5, bell: 40, engagements: 2 }, unread = { p: 1, q: 1, tile: 5, bell: 40 };
  const step = combatTracker();
  assert.equal(step({ ownClashes: [], turn: 40, now: 0 }), null);
  assert.equal(step({ ownClashes: [none], turn: 40, now: 1000 }), null, 'nobody fought');
  assert.equal(step({ ownClashes: [none, fought], turn: 40, now: 2000 }), 'war');
  const two = combatTracker(); two({ ownClashes: [], turn: 40, now: 0 });
  assert.equal(two({ ownClashes: [none], turn: 40, now: 1000 }), null);
  assert.equal(two({ ownClashes: [{ ...none, engagements: 1 }], turn: 41, now: 2000 }), 'war', 'the second of two hosts did fight there');
  const other = combatTracker(); other({ ownClashes: [], turn: 40, now: 0 });
  assert.equal(other({ ownClashes: [unread], turn: 40, now: 1000 }), 'war', 'not known yet whether anybody fought: as before');
  const saved = { ...FS };
  try {
    Object.assign(FS, { marches: [], holdings: [HOME()], chronicle: [], ownClashes: [none, fought, unread] });
    assert.deepEqual(recentClashes(FS).map(c => [c.p, c.q]), [[1, 0], [1, 1]]);
  } finally { for (const k of Object.keys(FS)) if (!Object.hasOwn(saved, k)) delete FS[k]; Object.assign(FS, saved); }
  const app = readFileSync(new URL('../../permutation-server/web/frontier/app.mjs', import.meta.url), 'utf8');
  assert.ok(app.includes('reportScreen.renderLinks(myReports(FS).filter(c => ownEngagements(FS, c.p, c.q, c.bell) !== 0), L`あなたの衝突の報告`, { FS })'), 'the marches drawer\'s list too');
});

// The page's own actions are pressed (app.mjs HUD_ACTIONS), with a button's data as the page reads them: words. Nothing is sent.
test('without an army the guide\'s button opens the troops\' card — training, or forming when a host\'s worth waits — and a second press leaves it open', () => {
  const saved = { ...FS }, store = n => ({ value: BigInt(n) * 1000n, rate: 0n, cap: 100_000_000n, t0: 0n, frac: 0n }), rich = [900, 900, 400, 400, 0, 400, 0, 0], none = Array(8).fill(0), men = n => [n, ...none.slice(1)];
  const press = go => HUD_ACTIONS[go.act](Object.fromEntries(Object.entries(go.data).map(([k, v]) => [k, String(v)])));
  const VILLAGES = { 'no troops': { reserve: none }, 'fewer than a host': { reserve: men(50) }, 'an order under way': { reserve: none, page: { inFlight: 1 } }, 'empty stores': { reserve: none, stores: none }, 'a host\'s worth': { reserve: men(100), card: 'muster' }, 'a host\'s worth, empty stores': { reserve: men(100), stores: none, card: 'muster' } };
  try {
    for (const [what, { reserve, stores = rich, card = 'train', page: more = {} }] of Object.entries(VILLAGES)) for (const step of ['march', 'castle']) for (const tab of ['map', 'holding']) {
      // two villages, the second chosen; its province read, and no army in it; the steps before this one skipped
      Object.assign(FS, { mode: 'play', tab, season: { programVersion: 2 }, clock: { genesisTs: 0 }, chain: { now: () => 60_060 }, nowBell: 100, wallet: { address: 'x' }, citizen: { faction: 0, explores: 0, arrivals: 0 }, land: { stage: 'final' }, homeGrant: null, inFlight: 0, marches: [], orders: [],
        sample: { demo: {}, territory: { mode: 'arrival-control', authority: 'local-preview' }, goal: { kind: 'flag-castles', need: 3, holdBells: 20, castles: [{ nation: 1, p: 0, q: 1, tile: 30, holder: 1 }] } }, demoEnded: null, ui: { dismissed: ['build', 'train', 'muster', ...(step === 'castle' ? ['march'] : [])].map(FLAG.skip) },
        holdings: [HOME({ p: 1, q: 0, reserve: none }), HOME({ reserve, stores: stores.map(store) })], activeHolding: 1, provinces: new Map([['2,0', { province: { p: 2, q: 0, resolvedNext: 100, entries: [], ticketCohorts: [] } }]]), selected: null, hand: null, compose: null, report: null, practice: null, guideOpen: false, inspectOpen: false, ...more });
      const at = `${what}, the ${step} step, pressed ${tab === 'map' ? 'on the map' : 'at the head of the village\'s drawer'}`, o = guideStepNow(FS);
      assert.deepEqual([o.id, o.go.label], [step, '村で兵を準備する'], at);
      if (tab === 'holding') { assert.equal(drawerOf(FS).kind, 'holding'); assert.ok(String(renderGuideRepeat(FS)).includes(`data-act="${o.go.act}"`), at); }
      for (const nth of ['once', 'twice']) {
        press(o.go);
        assert.deepEqual([drawerOf(FS), FS.hand?.pop, FS.activeHolding], [null, card, 1], `${at}, ${nth}: the card of the chosen village is open, no drawer over it`);
        const m = handModel(FS), html = String(renderPop(FS, m));
        assert.ok(html.includes(`data-act="${card}"`), `${at}, ${nth}: the order can be read there`);
        if (stores === none && card === 'train') assert.match(html, /足りない：/, `${at}, ${nth}: and what is missing`);
      }
    }
    // no village at all (every step skipped before one was founded): the village's screen, which says so — not a button that does nothing
    Object.assign(FS, { holdings: [], activeHolding: 0, provinces: new Map() });
    assert.deepEqual([marchObjective(FS).act, marchObjective(FS).data], ['tab', { tab: 'holding' }]);
  } finally { for (const k of Object.keys(FS)) if (!Object.hasOwn(saved, k)) delete FS[k]; Object.assign(FS, saved); }
});

test('a host that guards the own flag castle for a win by science is not idle: the to-do list, the waiting panel and the guide leave it there', () => {
  const saved = { ...FS }, none = Array(8).fill(0), store = n => ({ value: BigInt(n) * 1000n, rate: 0n, cap: 100_000_000n, t0: 0n, frac: 0n }), rich = [900, 900, 400, 400, 0, 400, 0, 0];
  const CASTLE = { p: 1, q: 0, tile: 7 }, id = seq => hostId({ p: 2, q: 0, site: 2, gen: 0, seq }), fit = { staminaValue: 120, staminaBell: 100, readyBell: 100, fromBell: 90 };
  const guard = (x = {}) => entry({ ...fit, id: id(2), tile: CASTLE.tile, ...x }), home = (x = {}) => entry({ ...fit, ...x }), prov = (p, entries) => [`${p},0`, { province: { p, q: 0, resolvedNext: 100, entries, ticketCohorts: [] } }];
  /** The page with these hosts at the castle's province and in the village; `post`: the castle, while it decides the win; `done`: the guide put away. */
  const put = ({ post = CASTLE, there = [guard()], here = [], reserve = none, stores = none, done = false }) => Object.assign(FS, { mode: 'play', tab: 'map', season: { programVersion: 2 }, clock: { genesisTs: 0 }, chain: { now: () => 60_060 }, nowBell: 100, wallet: { address: 'x' }, citizen: { faction: 0, explores: 0, arrivals: 0 }, land: { stage: 'final' }, homeGrant: null, inFlight: 0, marches: [], orders: [],
    sample: { demo: {}, territory: { mode: 'arrival-control', authority: 'local-preview' }, goal: { kind: 'flag-castles', need: 3, holdBells: 20, castles: [{ nation: 0, ...CASTLE, holder: 0 }, { nation: 1, p: 0, q: 1, tile: 30, holder: 1 }] } }, demoEnded: null, demoGuard: post, demoOutlook: null, ui: { dismissed: done ? [FLAG.dismissed] : ['build', 'train', 'muster', 'march'].map(FLAG.skip) },
    holdings: [HOME({ reserve, stores: stores.map(store) })], activeHolding: 0, provinces: new Map([prov(1, there), prov(2, here)]), selected: null, hand: null, compose: null, report: null, practice: null, guideOpen: false, inspectOpen: false });
  const idle = () => attentionItems(FS).filter(x => x.kind === 'idle').map(x => [x.n, x.host]), waits = () => waitModel(FS).timers.map(t => t.kind).filter(k => k === 'hostReady'), ideas = () => waitModel(FS).suggestions.map(s => s.id), go = () => [marchObjective(FS).act, marchObjective(FS).data.host ?? null];
  try {
    // the only host stands guard: nothing calls for a march; more troops are what is left to do
    put({}); assert.deepEqual([idle(), waits(), go()], [[], [], ['next-army', null]]); assert.equal(guideStepNow(FS).go.act, 'next-army', 'the guide\'s castle step');
    put({ done: true }); assert.deepEqual(ideas(), ['train', 'build']); put({ done: true, reserve: [300, ...none.slice(1)] }); assert.deepEqual(ideas(), ['muster', 'build']);
    // a second host: that one, wherever it stands in the list
    for (const more of [{ here: [home()] }, { there: [guard(), guard({ id: ID, tile: 3 })] }]) { put(more); assert.deepEqual([idle(), waits(), go()], [[[1, String(ID)]], ['hostReady'], ['compose', String(ID)]]); }
    // the castle decides nothing (no second tech yet, too late for it, another nation has it, no War): as before
    for (const post of [null, undefined, { ...CASTLE, tile: 8 }, { ...CASTLE, p: 2 }]) { put({ post }); if (post === undefined) delete FS.demoGuard; assert.deepEqual([idle(), waits(), go()], [[[1, String(id(2))]], ['hostReady'], ['compose', String(id(2))]], JSON.stringify(post ?? null)); }
    put({}); const row = hostRows(FS)[0]; assert.equal(standsGuard(FS, row), true); FS.sample = { ...FS.sample, demo: null }; assert.equal(standsGuard(FS, row), false, 'the demo\'s card alone says so'); assert.equal(standsGuard(null, row), false); put({}); assert.equal(standsGuard(FS, null), false);
    // Q-LP36-2 (a): a new host for the castles when the others are tired for long — the guard, fit as it is, is no reason to wait for it
    const tired = { here: [home({ staminaValue: 10 })], stores: rich }; put(tired); assert.equal(castleNewHost(FS)?.kind, 'train'); put({ ...tired, post: null }); assert.equal(castleNewHost(FS), null);
    put({ stores: rich }); assert.equal(castleNewHost(FS), null, 'no other host at all: the troops\' card, by the guide\'s own button');
  } finally { for (const k of Object.keys(FS)) if (!Object.hasOwn(saved, k)) delete FS[k]; Object.assign(FS, saved); }
});

test('the castle\'s card of a shared world: without an army its button opens the troops\' card of the chosen village too, and stays open', () => {
  const saved = { ...FS }, none = Array(8).fill(0), keep = keepAt(KEEP_4_M1, 10);
  // the button as the card draws it, pressed with the page's own action
  const button = () => /<button[^>]*>村で兵を準備する<\/button>/.exec(String(renderKeep(FS, keep)))?.[0], data = tag => Object.fromEntries([...tag.matchAll(/ data-([a-z]+)="([^"]*)"/g)].map(m => [m[1], m[2]]));
  try {
    Object.assign(FS, { mode: 'play', sample: null, season: { programVersion: 3, layoutVersion: 2, endBell: 96, bellSecs: 600, dormantAfterSecs: 86400, releaseAfterSecs: 172800, minLead: 2, maxLead: 72, conquestParams: { keepBells: 72 } }, clock: { genesisTs: 0 }, chain: { now: () => 1000 }, nowBell: 10, wallet: { address: 'x' }, citizen: { faction: 0 },
      land: { stage: 'final' }, inFlight: 0, marches: [], orders: [], conquest: { status: 'ready', keeps: new Map([['4,-1', keep]]), history: new Map(), final: null, events: [] }, provinces: new Map([['2,0', { province: { p: 2, q: 0, resolvedNext: 10, entries: [], ticketCohorts: [] } }]]), selected: null, compose: null, report: null, practice: null, guideOpen: false, inspectOpen: false });
    for (const [n, card] of [[0, 'train'], [50, 'train'], [100, 'muster']]) {
      Object.assign(FS, { tab: 'territory', hand: null, holdings: [HOME({ p: 1, q: 0, reserve: none }), HOME({ reserve: [n, ...none.slice(1)] })], activeHolding: 1 });
      for (const nth of ['once', 'twice']) {
        const d = data(button()); HUD_ACTIONS[d.act](d);
        assert.deepEqual([drawerOf(FS), FS.hand?.pop, FS.activeHolding], [null, card, 1], `${n} troops, pressed ${nth}`);
      }
    }
    // a citizen without a village: the village's screen, which says so — not a button that does nothing
    Object.assign(FS, { tab: 'territory', holdings: [], activeHolding: 0 });
    assert.deepEqual(data(button()), { act: 'tab', tab: 'holding' });
  } finally { for (const k of Object.keys(FS)) if (!Object.hasOwn(saved, k)) delete FS[k]; Object.assign(FS, saved); }
});
