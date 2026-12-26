// A march card that stays open follows its host (playtest problem 2 of 2026-12-26: "Seal and depart" could be pressed and the
// world refused it, Depart:Cooldown and Depart:NotResident): screens/march.mjs draftHostNow, and controller.mjs composeTick,
// whose two lines are taken from its text. (written by lane 6)
// The page's own check is asked about the demo world's own records, and the world is asked, dry, about the same departure.
// Keyless: the keyless viewer, no server, no browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import { createHeadlessMatch } from '../mcp/headless-match.mjs';
import { decode } from '../../permutation-server/web/frontier/fcodec.mjs';
import { checkMarch, setDepartStamina, DEPART_STAMINA } from '../../permutation-server/web/frontier/fmarch.mjs';
import { draftHostNow } from '../../permutation-server/web/frontier/screens/march.mjs';
import { commit as sealCommit, ctHash as sealCtHash } from '../../permutation-server/web/frontier/seal.mjs';
import { drawerOf, closeDrawer } from '../../permutation-server/web/frontier/hud/drawer.mjs';

const SEASON = decode('Season', Buffer.from(JSON.parse(readFileSync(new URL('fixtures/frontier/season.json', import.meta.url), 'utf8')).bytes_b64, 'base64'));
let seq = 0;
test('a card opened before the host marched judges the host by what it is now, as the world does; it ends when the host stands elsewhere', async () => {
  const { live, port } = await createHeadlessMatch({ seed: 1, nation: 0 }), wallet = (await W.viewer({ keyless: true })).wallet;
  const step = async (orders = []) => { const r = await port.submit({ requestId: `open-card-${String(++seq).padStart(6, '0')}`, turn: port.state().match.turn, orders, commit: true }); assert.deepEqual(r.refused ?? [], []); };
  const v = port.state().you.village;
  await step([{ kind: 'train', unit: 0, n: 300 }, { kind: 'muster', unit: 0, troops: 200, tile: v.tile }]);
  await step();
  const read = path => live.herald(path, new URL(`http://x${path}`)).body, holding = () => decode('Holding', Buffer.from(read(`/h/me/${wallet}`).holdings[0].bytes_b64, 'base64'));
  const id = live.summary().me.hosts[0].id, entry = () => live.province(v.p, v.q).entries.find(e => e.state !== 0 && String(e.id) === String(id));
  const first = entry(), compose = { host: { ...first, id: first.id, troops: Math.floor(first.troops / 1000) }, origin: { p: v.p, q: v.q }, dest: { p: v.p, q: v.q, tile: live.province(v.p, v.q).camp.tile } };
  const FS = () => ({ compose, provinces: new Map([[`${v.p},${v.q}`, { province: live.province(v.p, v.q) }]]) });
  // (a real departure each time: a refused one writes nothing, and the first one that is taken ends the test)
  const seal = Uint8Array.from({ length: 165 }, (_, k) => (k === 0 ? 0x83 : (k * 11 + 5) & 0xff)), plain = new Uint8Array(37), salt = new Uint8Array(32).fill(0x5a);
  const send = () => { const b = live.summary().turn; return live.order('Depart', { host_id: BigInt(id), commit: sealCommit(plain, salt), seal, arrive_bell: b + 2, tip: 1_000_000_000n, transit_slot: 3 }, { p: v.p, q: v.q }); };
  const before = DEPART_STAMINA;
  try {
    // (a march that is not let in — another nation's shielded village — always brings the host home, tired)
    const pv = live.province(v.p, v.q), rival = pv.siteMirror.findIndex(m => m.state === 1 && m.faction !== 0);
    assert.equal(live.testPlay.march(id, { p: v.p, q: v.q, tile: pv.sites[rival] }).ok, true);
    let resting = 0, gone = 0, left = false;
    for (let k = 0; k < 60 && !left; k++) {
      await step();
      const e = entry(), h = holding(), b = live.summary().turn, now = draftHostNow(FS());
      if (!e || e.tile !== compose.host.tile) { gone++; assert.deepEqual(now, { gone: true }, `turn ${b}: the host stands elsewhere, the draft is over`); continue; }
      if (e.state !== 1 || e.pendOp !== 0 || live.summary().me.marches.length) { assert.equal(now.host.state, e.state); continue; }   // (on the road: the card's own check says so)
      const w = send();
      if (!w.ok) { assert.equal(w.code, 'Cooldown', `turn ${b}`); const n = Number(/stamina (\d+)/.exec(JSON.stringify(w))?.[1]); if (n > 0) setDepartStamina(n); }
      const page = host => checkMarch({ season: SEASON, holding: h, province: live.province(v.p, v.q), resolvedNext: b, now: live.now(), nowBell: b, host, dest: compose.dest }).filter(c => c === 'Cooldown');
      if (w.ok) { left = true; continue; }
      resting++;
      assert.deepEqual(page(compose.host), [], `turn ${b}: judged by the entry the card was opened with, the seal could be pressed`);
      assert.deepEqual(page(now.host), ['Cooldown'], `turn ${b}: judged by the host as it is now, the card says what the world says`);
      assert.equal(now.host.troops, Math.floor(e.troops / 1000), 'and its troops are those it has now');
    }
    assert.ok(left, 'rested again: the world lets it go');
    assert.ok(resting >= 1, 'the host came home tired: the case of the record');
  } finally { setDepartStamina(before); }
});

test('a draft that is being sent, waits to be sent, or whose province is not read is left as it is', () => {
  const e = { id: 7n, state: 1, tile: 3, troops: 90_000, staminaValue: 5, staminaBell: 9, readyBell: 11, pendOp: 0 }, FS = { provinces: new Map([['0,0', { province: { entries: [e] } }]]) };
  const c = over => ({ host: { ...e, tile: 3, id: 7n, troops: 200, staminaValue: 100 }, origin: { p: 0, q: 0 }, ...over });
  assert.deepEqual([draftHostNow(FS, null), draftHostNow(FS, c({ sending: true })), draftHostNow(FS, c({ pending: {} })), draftHostNow({ provinces: new Map() }, c())], [null, null, null, null]);
  assert.deepEqual([draftHostNow(FS, c()).host.staminaValue, draftHostNow(FS, c()).host.troops], [5, 90]);
  e.tile = 4; assert.deepEqual(draftHostNow(FS, c()), { gone: true });
});

test('the page\'s tick: the card shows the host as it is now, is drawn again only when that changed, and closes when the host stands elsewhere', () => {
  const text = readFileSync(new URL('../../permutation-server/web/frontier/controller.mjs', import.meta.url), 'utf8'), from = text.indexOf('export function composeTick() {'), body = text.slice(from + 'export '.length, text.indexOf('\n}\n', from) + 3);
  const e = { id: 7n, state: 1, tile: 3, troops: 90_000, staminaValue: 5, staminaBell: 9, readyBell: 11, pendOp: 0 }, host = { ...e, troops: 90 };
  const FS = { provinces: new Map([['0,0', { province: { entries: [e] } }]]), compose: { host: { ...host, staminaValue: 100, readyBell: 2 }, origin: { p: 0, q: 0 }, stance: 1 } }, drawn = [];
  const tick = new Function('FS', 'draftHostNow', 'invalidate', `${body}\nreturn composeTick;`)(FS, draftHostNow, (...a) => drawn.push(a.join(' ')));
  tick(); assert.deepEqual([FS.compose.host.staminaValue, FS.compose.host.readyBell, FS.compose.stance, drawn], [5, 11, 1, ['panel']]);
  tick(); assert.deepEqual(drawn, ['panel'], 'nothing new: not drawn again');
  FS.compose.sending = true; e.tile = 4; tick(); assert.ok(FS.compose, 'a march being sent keeps its card'); FS.compose.sending = false;
  assert.equal(tick(), true); assert.deepEqual([FS.compose, drawn], [null, ['panel', 'panel map']]);
  assert.equal(tick(), false, 'no card: nothing to do');
});

// ------------------------------------------------------------------ its × and Escape (written by lane 6, 2026-12-26)
// The card of a march being written is drawn for as long as the order stands (hud/drawer.mjs drawerOf), and closing the drawer left
// the order: the card was back at once, and its × and Escape did nothing, on a phone and on a wide screen. They put the order away
// now, as the card's own 「やめる」 does. app.mjs's OWN code, run from the file's text with the page's real drawerOf / closeDrawer.
const app = readFileSync(new URL('../../permutation-server/web/frontier/app.mjs', import.meta.url), 'utf8');
/** From `start` to the brace that closes the first one after `open`. */
function block(start, open = ') {') {
  const a = app.indexOf(start); assert.ok(a > 0, `app.mjs still has ${start}`);
  let depth = 0;
  for (let i = app.indexOf(open, a) + open.length - 1; i < app.length; i++) if (app[i] === '{') depth++; else if (app[i] === '}' && --depth === 0) return app.slice(a, i + 1);
  throw new Error('unbalanced');
}
function page(FS) {
  const log = [], ACTIONS = { tab: ({ tab }) => { FS.tab = tab; log.push(`tab ${tab}`); }, 'compose-close': () => { FS.compose = null; log.push('compose-close'); } };
  const run = new Function('FS', 'drawerOf', 'closeDrawer', 'ACTIONS', `
    const clearInspection = () => {}, clearOutbound = () => {}, endPick = () => {}, ackHomeGrant = () => {}, invalidate = () => {}, giveBackDrawerFocus = () => {}, hand = { subjectOf: () => null }, handEl = null, phone = () => false, sheetRef = null;
    ${block('function shutDrawer({ focus = false } = {}) {', '} = {}) {')}
    const HUD = { ${block("  tab: d => {\n    if (FS.mode !== 'play') return;", '=> {')} };
    return { shut: shutDrawer, tab: HUD.tab };`)(FS, drawerOf, closeDrawer, ACTIONS);
  return { ...run, log };
}
const world = o => ({ mode: 'play', tab: 'map', selected: null, compose: null, inspectOpen: false, guideOpen: false, holdings: [{ p: 0, q: 0, tile: 1 }], land: { stage: 'final' }, citizen: { faction: 1 }, ...o });
const order = o => ({ host: { id: 'h1' }, origin: { p: 0, q: 0 }, dest: null, ...o });

test('the order card goes with its × (and with Escape, which runs the same), as its own Cancel puts it away', () => {
  for (const o of [order(), order({ dest: { p: 1, q: 0 }, route: [1, 2] })]) {
    const FS = world({ compose: o, selected: { kind: 'tile', p: 0, q: 0, idx: 1 } }), p = page(FS);
    assert.equal(drawerOf(FS).kind, 'march');
    p.shut({ focus: true });
    assert.deepEqual([FS.compose, drawerOf(FS), p.log.filter(x => x === 'compose-close').length], [null, null, 1]);
  }
});

test('an order on its way is left alone, and so is an order under another drawer', () => {
  const FS = world({ compose: order({ sending: true }) }); page(FS).shut();
  assert.ok(FS.compose, 'on its way: the card stays until the answer is there');
  const G = world({ tab: 'hosts', compose: order() }); page(G).shut();
  assert.ok(G.compose, 'the list of hosts was closed, not the order');
  assert.equal(drawerOf(G).kind, 'march', 'the order card stands again');
});

test('the dock\'s "Map" under the order card keeps the order, as before', () => {
  const FS = world({ compose: order() }), p = page(FS);
  p.tab({ tab: 'map' });
  assert.ok(FS.compose); assert.equal(drawerOf(FS).kind, 'march');
  // (under another drawer it closes that one, and the order card stands again)
  const G = world({ tab: 'hosts', compose: order() }); page(G).tab({ tab: 'map' });
  assert.ok(G.compose); assert.equal(drawerOf(G).kind, 'march');
});
