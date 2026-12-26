// A march that the world will not let in is refused before its seal (playtest problem 11 of 2026-12-26).
// (written by lane 6) The page's own check is asked about the demo world's own records, and the world is asked what it does
// with the same march. Keyless: the keyless viewer, no server, no browser.
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import { createHeadlessMatch } from '../mcp/headless-match.mjs';
import { decode } from '../../permutation-server/web/frontier/fcodec.mjs';
import { checkMarch, sendMarch } from '../../permutation-server/web/frontier/fmarch.mjs';
import { statusOf } from '../../permutation-server/web/frontier/hud/status.mjs';
import { clientText } from '../../permutation-server/web/frontier/fi18n.mjs';
import { composerMarch, destShieldedOf } from '../../permutation-server/web/frontier/screens/march.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';

const SEASON = decode('Season', Buffer.from(JSON.parse(readFileSync(new URL('fixtures/frontier/season.json', import.meta.url), 'utf8')).bytes_b64, 'base64'));
afterEach(() => setLang('ja'));
let seq = 0;
async function match() {
  const { live, port } = await createHeadlessMatch({ seed: 1, nation: 0 }), wallet = (await W.viewer({ keyless: true })).wallet;
  const step = async (orders = []) => { const r = await port.submit({ requestId: `shielded-march-${String(++seq).padStart(6, '0')}`, turn: port.state().match.turn, orders, commit: true }); assert.deepEqual(r.refused ?? [], [], JSON.stringify(r.refused)); };
  const v = port.state().you.village;
  await step([{ kind: 'train', unit: 0, n: 300 }, { kind: 'muster', unit: 0, troops: 200, tile: v.tile }]);
  await step();
  const read = path => live.herald(path, new URL(`http://x${path}`)).body, holding = decode('Holding', Buffer.from(read(`/h/me/${wallet}`).holdings[0].bytes_b64, 'base64'));
  const province = live.province(v.p, v.q);
  return { live, step, v, holding, province, host: live.summary().me.hosts[0] };
}

test('the page refuses what the world would rout: another nation\'s shielded village; the player\'s own, and open land, are free', async () => {
  const w = await match(), rival = w.province.siteMirror.findIndex(m => m.state === 1 && m.faction !== 0), arrive = w.live.summary().turn + 3;
  assert.ok(rival >= 0, 'a rival nation\'s village stands in the same province');
  const FS = { provinces: new Map([[`${w.v.p},${w.v.q}`, { province: w.province }]]), clock: null, chain: { now: () => w.live.now() } };
  const at = tile => ({ p: w.v.p, q: w.v.q, tile });
  assert.equal(destShieldedOf(FS, at(w.province.sites[rival]), w.holding, arrive), 'theirs');
  assert.equal(destShieldedOf(FS, at(w.v.tile), w.holding, arrive), null, 'the way home');
  assert.equal(destShieldedOf(FS, at(w.province.camp.tile), w.holding, arrive), null, 'a camp');
  assert.equal(destShieldedOf(FS, { p: 9, q: 9, tile: 1 }, w.holding, arrive), null, 'a province the page has not read is not refused');
  assert.equal(destShieldedOf(FS, at(w.province.sites[rival]), w.holding, w.province.siteMirror[rival].shieldUntilBell), null, 'the turn its shield ends');
  // the same march in the world: accepted, never let in, half its troops gone
  const m = w.live.testPlay.march(w.host.id, at(w.province.sites[rival]));
  assert.equal(m.ok, true, 'the world takes the departure');
  for (let k = 0; k < 8; k++) await w.step();
  const end = w.live.records(-1).find(x => x.kind === 34 && String(x.fields.host_id) === String(w.host.id))?.fields;
  assert.deepEqual([end?.outcome, Math.floor(end.troops / 1000)], [6, 100], 'routed: 100 of 200 come home');
});

test('checkMarch names the two reasons, before the seal; the composer hands them over', () => {
  const m = x => checkMarch({ dest: { p: 1, q: 0, tile: 3 }, season: SEASON, ...x });
  assert.ok(m({ destShielded: 'theirs' }).includes('Shielded') && !m({ destShielded: 'theirs' }).includes('OwnShielded'));
  assert.ok(m({ destShielded: 'own' }).includes('OwnShielded'));
  for (const x of [null, undefined, false]) assert.ok(!m({ destShielded: x }).some(c => /Shielded/.test(c)), String(x));
  assert.ok(m({ destOpen: false, destShielded: 'theirs' }).includes('DestinationNotOpen'));
  const site = (faction, shieldUntilBell) => ({ sites: [3], siteCount: 1, siteMirror: [{ state: 1, faction, shieldUntilBell }], resolvedNext: 1 });
  const holding = { p: 0, q: 0, faction: 0, shieldUntil: 90 * 600, lastOwnerAction: 40 * 600 }, dest = { p: 1, q: 0, tile: 3 };
  const FS = { provinces: new Map([['1,0', { province: site(2, 10) }]]), clock: { genesisTs: 0 }, chain: { now: () => 50 * 600 }, nowBell: 50, season: SEASON, compose: { dest, arriveBell: 52, origin: { p: 0, q: 0 } }, holdings: [holding], marches: [] };
  assert.equal(composerMarch(FS, { value: 52, nowBell: 50, now: 50 * 600 }).destShielded, 'own', 'the target\'s shield is over, one\'s own is not');
  assert.equal(destShieldedOf(FS, dest, holding, 90), null, 'the turn one\'s own shield ends');
  assert.equal(destShieldedOf({ ...FS, chain: { now: () => 40 * 600 + 5 * 86400 } }, dest, holding, 52), 'own', 'left alone for days: its own departure wakes it before the seal is opened');
});

test('the words, in both languages', () => {
  assert.equal(clientText('Shielded'), 'その村は保護中です');
  assert.equal(clientText('OwnShielded'), '自分の村が保護中のあいだは、ほかの国の村へ進軍できません');
  setLang('en');
  assert.equal(clientText('Shielded'), 'That village is shielded.');
  assert.equal(clientText('OwnShielded'), 'While your own village is shielded, it cannot march on another nation\'s village');
});

// ------------------------------------------------------------------ a refusal for good (written by lane 6, 2026-12-26)
// The answer of the War's order limit says `retry: false`; every other order passes the world's whole answer on, sendMarch kept only
// its code and words. So the notice of a refused march offered "Try again", which could only be refused again.
const bytes = n => new Uint8Array(n).fill(7);
const march = { season: SEASON, nowBell: 41, resolvedNext: 40, holding: { state: 2, p: 2, q: 0, site: 0, faction: 0, transit: [{ state: 0 }, { state: 0 }] }, host: { id: 7n, tile: 3, troops: 100_000, unit: 0, state: 1, pendOp: 0, stamina: 120, staminaValue: 120, staminaBell: 41 },
  dest: { p: 2, q: 0, tile: 33 }, route: { dirs: [0], provinces: [{ p: 2, q: 0 }], secs: 600 }, earliest: null, arriveBell: 43, stance: 1, retreat: { choice: 'never' }, tip: 14_671n, holdingAddress: 'h' };
const send = (answer, over = {}, m = new Map(), asked = []) => sendMarch({ ...march, ...over }, { seal: async () => ({ ok: true, salt: bytes(16), commit: bytes(32), sealRoot: bytes(32), ctHash: bytes(32), seal: bytes(80), round: 1 }), clock: { genesisTs: 0 }, publicKey: null, bookKey: 'k', session: null, accounts: null,
  storage: { get: k => m.get(k) ?? null, set: (k, v) => { m.set(k, v); return true; } }, submit: async req => { asked.push(req.fields.transit_slot); return answer; }, track: async () => ({ ok: true }) });

test('a refusal for good stays one: the march\'s answer keeps `retry: false`, and the notice has no "Try again"', async () => {
  const problems = checkMarch(march); assert.deepEqual(problems, [], problems.join());
  const r = await send({ ok: false, code: 'QuotaExceeded', error: 'no more', retry: false, turns: 32 });
  assert.deepEqual([r.ok, r.step, r.code, r.retry], [false, 'sent', 'QuotaExceeded', false]);
  assert.equal(statusOf({ notice: { ...r, busy: false, unsent: 'march-send' }, compose: null }, { canRetry: true })?.retry, false);
  // any other refusal is as before: nothing is said about trying again
  assert.equal(Object.hasOwn(await send({ ok: false, code: 'TipNotPreset' }), 'retry'), false);
});

// ------------------------------------------------------------------ two armies, one right after the other
// (found 2026-12-26 by the play of two armies in Safari's engine) A march leaves in one of the village's four transit records, and the page
// named the first one that was free in the village AS IT HAD LAST READ IT: read again 1.5 s after a march has landed, from a herald that is
// a moment behind the chain itself. A second army sent within those seconds named the record the first had just taken: 「進軍の状態が合いません」.
test('a second army sent before the village was read again leaves in another transit record than the first', async () => {
  const army = id => ({ host: { ...march.host, id } }), took = { ok: true, signature: 's' };
  /** Marches one after the other over one book → the transit record each of them named; one is `{id, answer, …what else is so by then}`. */
  const slots = async (...list) => { const kept = new Map(), asked = []; for (const { id, answer = took, ...over } of list) await send(answer, { ...army(id), ...over }, kept, asked); return asked; };
  assert.deepEqual(await slots({ id: 7n }, { id: 8n }), [0, 1], 'the village as it was read before the first left');
  assert.deepEqual(await slots({ id: 7n }, { id: 8n, holding: { ...march.holding, transit: [{ state: 1, hostId: 7n }, { state: 0 }] } }), [0, 1], 'and read again: as before');
  // what never left, what is over, and what left from another village hold nothing
  assert.deepEqual(await slots({ id: 7n, answer: { ok: false, code: 'TipNotPreset' } }, { id: 8n }), [0, 0], 'refused before it left');
  assert.deepEqual(await slots({ id: 7n }, { id: 8n, nowBell: 44, resolvedNext: 43, arriveBell: 46 }), [0, 0], 'the first one\'s arrival turn is over');
  assert.deepEqual(await slots({ id: 7n }, { id: 8n, nowBell: 43, resolvedNext: 42, arriveBell: 46 }), [0, 1], 'within that turn it is not');
  assert.deepEqual(await slots({ id: 7n }, { id: 8n, holdingAddress: 'another' }), [0, 0], 'another village');
  // a march whose answer was lost may have left; and where the village shows no other free record, its word stands as before
  assert.deepEqual(await slots({ id: 7n, answer: { ok: false, code: 'network' } }, { id: 8n }, { id: 9n }), [0, 1, 0]);
  // the same army again is the same march still: the book refuses it, and nothing is asked of anybody
  assert.deepEqual(await slots({ id: 7n }, { id: 7n }), [0]);
});
