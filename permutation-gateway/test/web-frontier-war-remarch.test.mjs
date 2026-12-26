// WAR-ONLY CHEAPER RE-MARCH (solo-war-p2, owner r0ze Q-SW1-5 (a ★), Q-SW2-1 ★): in war a departure costs
// DEMO_WAR.departStamina (54) instead of the program's 74 — the cap of 120 unchanged, so the kernel's StaminaAboveCap
// input check holds — and the goal record's war.rules carries it; the page's march buttons and "ready in N turns" read
// it through fmarch.mjs's live DEPART_STAMINA (setDepartStamina, called by the war's lazy chunk). Classic: 74 everywhere.
// Keyless sample worlds on a hand-moved clock; pure page modules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import * as DW from '../screens/demowar.mjs';
import * as R from '../screens/rules.mjs';
import * as FM from '../../permutation-server/web/frontier/fmarch.mjs';
import { canAct, staminaRing } from '../../permutation-server/web/frontier/map/board.mjs';

const TURN = 12;
const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
async function world(war) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: TURN, delay: 3, landMs: 400, wall: () => real, goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, smallStart: true, camps: true, travelers: true,
    ...(war ? { war } : {}) });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000);
  assert.ok(live.testPlay.join(2, null).ok);
  // (`half`: into the turn past its resolve step — a march needs its province resolved through the turn before)
  return { live, turns: n => { for (let k = 0; k < n; k++) step(TURN * 1000); }, half: () => step(TURN * 500) };
}

test('DEMO_WAR.departStamina 54 (a march that fought marches again 2 × 54 − 100 = 8 turns later); warRules keeps it 1..120', () => {
  assert.equal(DW.DEMO_WAR.departStamina, 54);
  assert.equal(2 * DW.DEMO_WAR.departStamina - (R.STAMINA_CAP - R.ENGAGE_STAMINA), 8, 'the fought re-march wait, from a full host');
  assert.equal(2 * R.DEPART_STAMINA - (R.STAMINA_CAP - R.ENGAGE_STAMINA), 48, 'the program\'s: 48');
  assert.equal(R.DEPART_STAMINA, 74, 'the program\'s number is untouched');
  assert.equal(R.STAMINA_CAP, 120, 'the cap the kernel checks is untouched');
  assert.equal(DW.warRules({ departStamina: 30 }).departStamina, 30);
  for (const bad of [0, 121, 2.5, '40', null]) assert.equal(DW.warRules({ departStamina: bad }).departStamina, 54, String(bad));
  assert.equal(DW.warRecord(DW.warRules(true), 50, 43).rules.departStamina, 54, 'the goal record carries it');
});

test('world: a host that marched marches again at once in war (54) and is refused "a march needs stamina 74" in the classic world', async () => {
  const run = async war => {
    const w = await world(war);
    const sum = w.live.summary().me, home = { p: sum.village[0], q: sum.village[1] };
    const placed = w.live.testPlay.placeHost({ p: home.p, q: home.q, tile: sum.tile }, 300);
    assert.ok(placed.ok);
    w.turns(2); w.half();
    const pv = w.live.province(home.p, home.q), sites = pv.sites.slice(0, pv.siteCount);
    const dest = [...Array(61).keys()].find(x => x !== sum.tile && !sites.includes(x) && !(pv.camp.state === 1 && pv.camp.tile === x) && ((BigInt(pv.passableMask) >> BigInt(x)) & 1n) === 1n && !pv.entries.some(e => e.state && e.tile === x));
    const first = w.live.testPlay.march(placed.host, { p: home.p, q: home.q, tile: dest });
    assert.ok(first.ok, JSON.stringify(first));
    w.turns(first.arrive - w.live.turn() + 3);
    const at = w.live.province(home.p, home.q).entries.find(e => String(e.id) === placed.host && e.state === 1);
    assert.ok(at && at.tile === dest, 'it arrived and stays');
    return { w, again: w.live.testPlay.march(placed.host, { p: home.p, q: home.q, tile: sum.tile }), record: w.live.goal() };
  };
  const war = await run(true);
  assert.ok(war.again.ok, `war: ${JSON.stringify(war.again)}`);
  assert.equal(war.record.war.rules.departStamina, 54);
  const classic = await run(undefined);
  assert.equal(classic.again.ok, false);
  assert.equal(classic.again.code, 'Cooldown');
  assert.match(String(classic.again.message ?? classic.again.detail ?? JSON.stringify(classic.again)), /74/);
  assert.equal('war' in classic.record, false);
});

test('page: fmarch DEPART_STAMINA is a live binding set from the record — the march buttons and the stamina ring follow; anything else is the program\'s 74', () => {
  try {
    assert.equal(FM.DEPART_STAMINA, 74);
    assert.equal(FM.DEPART_STAMINA_PROGRAM, 74);
    const row = { state: 1, stamina: 60, readyBell: 0, unit: 0 };
    assert.equal(canAct(row, 5), false, 'classic: 60 < 74');
    assert.equal(FM.setDepartStamina(54), 54);
    assert.equal(FM.DEPART_STAMINA, 54);
    assert.equal(canAct(row, 5), true, 'war: 60 ≥ 54');
    assert.deepEqual(staminaRing(60), staminaRing(60, { need: 54 }), 'the ring\'s mark at the war\'s number');
    assert.equal(FM.arrivalStamina({ staminaValue: 120, staminaBell: 0 }, 10, 14), 120 - 54 + 3, 'the forecast charges the war\'s number');
    for (const bad of [undefined, null, 0, 200, 3.5]) assert.equal(FM.setDepartStamina(bad), 74, String(bad));
  } finally { FM.setDepartStamina(undefined); }
});

test('page: every module that reads the departure cost imports fmarch.mjs DEPART_STAMINA (no copy of 74 of its own)', () => {
  const web = '../../permutation-server/web/frontier/';
  for (const f of ['screens/host.mjs', 'map/board.mjs', 'map/actions.mjs', 'map/legend.mjs', 'hud/hand.mjs', 'hud/keephand.mjs', 'hud/marchcard.mjs', 'hud/subject.mjs', 'hud/waitpanel.mjs', 'hud/calendar.mjs', 'hud/dialcard.mjs', 'hud/hud.mjs', 'app.mjs']) {
    const s = src(web + f);
    assert.match(s, /import \{[^}]*\bDEPART_STAMINA\b[^}]*\} from '\.\.?\/(?:\.\.\/)?fmarch\.mjs'/, f);
    assert.doesNotMatch(s, /(?:const|let) DEPART_STAMINA\s*=/, `${f} keeps no copy`);
  }
  // the war's chunk sets it from the goal record (and page-app hands it the setter)
  assert.match(src('../demo/src/warpact-hud.mjs'), /g\?\.war\?\.rules\?\.departStamina/);
  assert.match(src('../demo/src/page-app.mjs'), /setDepartStamina, invalidate/);
});
