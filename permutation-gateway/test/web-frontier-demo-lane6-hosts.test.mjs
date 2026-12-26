// What the page says of an army of the player's that cannot march, that is gone, or that met nobody (lane 6, 2026-12-26).
//   1  after a fight an army rests AND is tired: "can march again from turn 36" was the end of the rest alone, with 28 of
//      the 74 stamina a march takes it could go from turn 81 (hud/keephand.mjs waitOf)
//   2  after the last army had been thrown back the next step stayed "Check your host's readiness" for 4 to 14 turns: the
//      page went on holding the copy of a province the army had left, and listed it there (controller.mjs refresh)
//   3  a march that met nobody, or was not let in, is no fight: no battle music, no place in the lists of battles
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
import { marchObjective } from '../../permutation-server/web/frontier/screens/onboarding.mjs';
import { hostWaits, waitOf } from '../../permutation-server/web/frontier/hud/keephand.mjs';
import { marchCheck } from '../../permutation-server/web/frontier/hud/subject.mjs';
import { combatTracker } from '../../permutation-server/web/frontier/fx/musicbed.mjs';
import * as C from '../../permutation-server/web/frontier/controller.mjs';
import { recentClashes } from '../../permutation-server/web/frontier/app.mjs';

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
    assert.deepEqual(marchObjective(FS).data, { tab: 'holding' }, 'the next step is to make a new one, not "Check your host\'s readiness"');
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
